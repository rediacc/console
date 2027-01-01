/** Read the records of the collect script into `SourceFacts`, and run the script on a source. */

import { spawn } from 'node:child_process';
import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';
import { machineConnections } from '../machine/machine-connection.js';
import { COLLECT_SCRIPT } from './collect-script.js';
import type { ContainerFact, ImageFact, SourceFacts } from './types.js';

const decode = (field: string | undefined): string =>
  Buffer.from(field ?? '', 'base64').toString('utf8');

const lines = (text: string): string[] => text.split('\n').filter((line) => line !== '');

/** The template closes its lists with a null, since a Go range cannot leave out the last comma. */
const dropNull = (list: (string | null)[]): string[] =>
  list.filter((item): item is string => item !== null);

/** Docker's label lookup answers "" on some versions and null on others. */
const orNull = (label: string | null): string | null => (label === '' ? null : label);

function parseContainer(json: string): ContainerFact | undefined {
  if (json === '') return undefined; // Removed between the list and the read.
  const raw = JSON.parse(json) as Omit<ContainerFact, 'env' | 'mounts' | 'ports'> & {
    networks: (string | null)[];
    mounts: ContainerFact['mounts'] | null;
    ports: ContainerFact['ports'] | null;
  };
  return {
    ...raw,
    name: raw.name.replace(/^\//, ''),
    env: [],
    networks: dropNull(raw.networks),
    mounts: raw.mounts ?? [],
    ports: raw.ports ?? {},
    project: orNull(raw.project),
    service: orNull(raw.service),
    workingDir: orNull(raw.workingDir),
    configFiles: orNull(raw.configFiles),
    stack: orNull(raw.stack),
    pod: orNull(raw.pod),
  };
}

function emptyFacts(): SourceFacts {
  return {
    os: '',
    architecture: '',
    distribution: '',
    root: false,
    docker: { status: 'missing', version: '', os: '', swarm: false },
    others: [],
    containers: [],
    images: new Map(),
    sizes: new Map(),
    files: new Set(),
    compose: new Map(),
    systemd: false,
    units: [],
    listenersRead: true,
    listeners: [],
  };
}

type Reader = (facts: SourceFacts, fields: string[]) => void;

const READERS: Record<string, Reader> = {
  system: (facts, [os, architecture, distribution, root]) =>
    Object.assign(facts, { os, architecture, distribution, root: root === 'yes' }),
  docker: (facts, [status, version, os, swarm]) => {
    facts.docker = {
      status: status === 'ok' || status === 'refused' ? status : 'missing',
      version,
      os,
      swarm: swarm === 'active',
    };
  },
  other: (facts, [name]) => facts.others.push(name),
  container: (facts, [json]) => {
    const container = parseContainer(json);
    if (container) facts.containers.push(container);
  },
  env: (facts, [id, names]) => {
    const container = facts.containers.find((c) => c.id === id);
    if (container) container.env = lines(names);
  },
  command: (facts, [id, verdict]) => {
    const container = facts.containers.find((c) => c.id === id);
    if (container) container.commandChanged = verdict === 'changed';
  },
  image: (facts, [json]) => {
    if (json === '') return;
    const raw = JSON.parse(json) as Omit<ImageFact, 'user'>;
    facts.images.set(raw.id, { ...raw, user: '' });
  },
  imageuser: (facts, [id, user]) => {
    const image = facts.images.get(id);
    if (image) image.user = user;
  },
  size: (facts, [path, kib]) => {
    if (/^\d+$/.test(kib)) facts.sizes.set(path, Number(kib) * 1024);
  },
  path: (facts, [path, kind]) => {
    if (kind === 'file') facts.files.add(path);
  },
  compose: (facts, [path, text]) => facts.compose.set(path, text),
  systemd: (facts, [answer]) => {
    facts.systemd = answer === 'yes';
  },
  unit: (facts, [name, fragment, workingDirectory, binary]) =>
    facts.units.push({ name, fragment, workingDirectory, binary }),
  listener: (facts, [address, process, cgroup]) =>
    facts.listeners.push({
      address: address.slice(0, address.lastIndexOf(':')),
      port: Number(address.slice(address.lastIndexOf(':') + 1)),
      process,
      cgroup,
    }),
  listeners: (facts) => {
    facts.listenersRead = false;
  },
};

/** Parse the script's output; undefined when it did not reach its last record. */
export function parseFacts(output: string): SourceFacts | undefined {
  const facts = emptyFacts();
  let ended = false;
  for (const line of output.split('\n')) {
    const [type, ...fields] = line.split('\t');
    if (type === 'end') ended = true;
    if (type in READERS) READERS[type](facts, fields.map(decode));
  }
  return ended ? facts : undefined;
}

/** Run the script with a local `sh`; undefined when this computer has none (Windows). */
function runLocal(): Promise<string | undefined> {
  return new Promise((resolve) => {
    const child = spawn('sh', ['-s'], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
    const chunks: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stdin.on('error', () => undefined); // A shell that is not there: `error` below answers.
    child.on('error', () => resolve(undefined));
    child.on('close', () => resolve(Buffer.concat(chunks).toString('utf8')));
    child.stdin.end(COLLECT_SCRIPT);
  });
}

async function runRemote(machine: string): Promise<string> {
  const lease = await machineConnections.acquire(machine);
  try {
    const chunks: Buffer[] = [];
    await lease.sftp.execStreaming('sh -s', {
      stdin: COLLECT_SCRIPT,
      onStdout: (chunk) => chunks.push(chunk),
    });
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    lease.release();
  }
}

/**
 * The facts of a machine, or of this computer when `machine` is undefined. `null` means the source
 * has no POSIX shell to run the script, which is what a Windows source answers.
 */
export async function collectFacts(machine: string | undefined): Promise<SourceFacts | null> {
  if (machine === undefined && process.platform === 'win32') return null;
  const output = machine === undefined ? await runLocal() : await runRemote(machine);
  if (output === undefined || !/^system\t/m.test(output)) return null;
  const facts = parseFacts(output);
  if (!facts) {
    throw new ValidationError(t('commands.repo.importCheck.interrupted'));
  }
  return facts;
}
