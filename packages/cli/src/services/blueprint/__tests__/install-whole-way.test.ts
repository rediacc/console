/**
 * The whole way of an install: the flow, the job runner with its tickets, the executor and the licenses are the real ones. The machine is a fake engine behind the SSH connection, and the config and the account server are small worlds in memory.
 */

import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SECRET = 'planted-mail-password';
const NOISE = 'planted words of a program';
/** Longer than the lines that a failure keeps of a log. */
const LONG = NOISE.repeat(15);

interface Start {
  function: string;
  requestId: string;
  vault: {
    task: { function: string; repository: string };
    params: Record<string, string>;
    repositories: Record<string, Record<string, unknown>>;
    repository_credentials: Record<string, string>;
  };
  command: string;
}

const world = vi.hoisted(() => ({
  repos: new Map<string, Record<string, unknown>>(),
  /** What was issued, in its order, as GUID, original and kind. */
  licenses: [] as Record<string, unknown>[],
  retired: [] as string[],
  /** The free places of the account. A copy takes none once its original has one. */
  places: 1,
  issueFails: undefined as undefined | (() => void),
  starts: [] as unknown[],
  /** How each `repository_install` ends, one after the other; the last one stays. */
  ends: [] as unknown[],
  disk: 'gone' as string,
  statusFails: false,
  functions: [] as string[],
  said: [] as string[],
  printed: [] as string[],
  identity: 0,
  schedules: 0,
}));

vi.mock('@rediacc/shared/blueprint', () => import('../../../../../shared/src/blueprint/index.js'));
vi.mock('@rediacc/shared/renet-contract', async (original) => ({
  ...(await original<typeof import('@rediacc/shared/renet-contract')>()),
  isRenetFunction: () => true,
}));

type Stream = { stdin?: string; onStdout?: (data: Buffer) => void };
const execStreaming = vi.hoisted(() => vi.fn());
vi.mock('../../machine/machine-connection.js', () => {
  const sftp = { exec: () => Promise.resolve(''), execStreaming };
  const lease = { sftp, ensure: () => Promise.resolve(sftp), release: () => undefined };
  return {
    machineConnections: {
      acquire: () => Promise.resolve(lease),
      acquireFor: () => Promise.resolve(lease),
    },
    withSharedOrPooledSftp: vi.fn(),
  };
});
vi.mock('../../machine/machine-status.js', () => ({
  fetchMachineStatus: () => Promise.resolve({ containers: { containers: [] } }),
}));
vi.mock('../../renet/renet-execution.js', async (original) => ({
  ...(await original<object>()),
  acquireRemoteRenet: () =>
    Promise.resolve({ remotePath: '/usr/bin/renet', uploaded: false, routerRefreshDue: false }),
  verifyMachineSetup: () => Promise.resolve(),
}));
vi.mock('../../executor/session-converge.js', () => ({
  sessionConvergeDeps: () => ({}),
  prepareSessionVault: (_s: unknown, _d: unknown, _o: unknown, vault: string) =>
    Promise.resolve(vault),
}));
vi.mock('../../executor/daemon/client.js', async (original) => ({
  ...(await original<object>()),
  getDaemonBackedExecutor: () => ({
    execute: async (options: never) =>
      (await import('../../executor/local-executor.js')).localExecutorService.execute(options),
  }),
}));
vi.mock('../../account/free-license.js', () => ({
  resolveLicenseAuthority: () => Promise.resolve('token'),
  issueFreeRepoLicense: vi.fn(),
  renewInstalledLicenses: vi.fn(),
}));
vi.mock('../../account/license.js', async (original) => ({
  ...(await original<object>()),
  refreshRepoLicensesBatch: vi.fn(),
  refreshRepoLicenseIdentity: () => {
    world.identity += 1;
    return Promise.resolve();
  },
  issueRepoLicense: (
    _m: string,
    _machine: unknown,
    _key: string,
    asked: Record<string, unknown>
  ) => {
    world.issueFails?.();
    const isCopy = asked.kind === 'fork';
    const isKnown = (guid: unknown) => world.licenses.some((one) => one.repositoryGuid === guid);
    const isFree = isKnown(asked.repositoryGuid) || (isCopy && isKnown(asked.grandGuid));
    if (!isFree && world.places === 0) return Promise.reject(new Error('no place is free'));
    if (!isFree) world.places -= 1;
    world.licenses.push(asked);
    return Promise.resolve(true);
  },
}));
vi.mock('../../account/license-refresh-state.js', () => ({
  isRefreshDue: () => Promise.resolve(false),
  markRefreshAttempted: vi.fn(),
}));
vi.mock('../../account/license-retire.js', () => ({
  settleDeletedRepoLicense: (_name: string, guid: string) => {
    world.retired.push(guid);
    world.places += 1;
    return Promise.resolve();
  },
}));
vi.mock('../../backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: () => {
    world.schedules += 1;
    return Promise.resolve();
  },
}));
vi.mock('../../backup/backup-store-universe.js', async (original) => ({
  ...(await original<object>()),
  assertBackupStoreUniverse: () => Promise.resolve(),
}));
vi.mock('../../backup/backup-rpo-plan.js', () => ({
  defaultRpoDeps: { planCode: () => Promise.resolve(undefined) },
}));
vi.mock('../../telemetry/otlp-credentials.js', () => ({
  agentTelemetry: () => Promise.resolve(null),
  fetchOtlpCredentials: vi.fn(),
}));
vi.mock('../../config/config-resources.js', async (original) => {
  const nameOf = (ref: string) => ref.replace(/:latest$/, '');
  const service: Record<string, unknown> = {
    getLocalConfig: () =>
      Promise.resolve({
        machines: { m1: { ip: '192.0.2.1', user: 'root' } },
        sshPrivateKey: 'KEY',
        sshPublicKey: 'PUB',
        ssh: { privateKeyPath: '/k', publicKeyPath: '/k.pub' },
      }),
    getLocalMachine: () =>
      Promise.resolve({ ip: '192.0.2.1', user: 'root', port: 22, knownHosts: 'kh' }),
    getCurrent: () => Promise.resolve({ resources: { machines: { m1: {} } } }),
    getCurrentName: () => 'test',
    getRepository: (ref: string) => Promise.resolve(world.repos.get(nameOf(ref))),
    getLiveGrand: (ref: string) => Promise.resolve(world.repos.get(nameOf(ref))),
    getRepositoryKey: (ref: string) => Promise.resolve(`${nameOf(ref)}:latest`),
    addRepository: (ref: string, entry: Record<string, unknown>) => {
      world.repos.set(nameOf(ref), entry);
      return Promise.resolve();
    },
    removeRepository: (ref: string) => {
      world.repos.delete(nameOf(ref));
      return Promise.resolve();
    },
    listRepositories: () =>
      Promise.resolve(
        [...world.repos].map(([name, config]) => ({ name: `${name}:latest`, config }))
      ),
    listStorages: () => Promise.resolve([]),
  };
  return { ...(await original<object>()), configService: service };
});
vi.mock('../../config/network-id-discovery.js', async (original) => ({
  ...(await original<object>()),
  recordNetworkId: (ref: string, networkId: number) => {
    const name = ref.replace(/:latest$/, '');
    world.repos.set(name, { ...world.repos.get(name), networkId });
    return Promise.resolve();
  },
}));

import { ERROR_CODES } from '../../../types/errors.js';
import { CliExitError } from '../../../utils/cli-exit-error.js';
import { outputService } from '../../core/output.js';
import { setBackgroundRequested } from '../../executor/executor-factory.js';
import { setCommandJobDeps } from '../../jobs/command-job.js';
import { runTicketSteps } from '../../jobs/run-job.js';
import { TicketStore } from '../../jobs/ticket-store.js';
import { type CatalogueEntry, readPackages } from '../catalogue.js';
import { installBlueprint } from '../install.js';

type End =
  | { kind: 'good'; answer?: object }
  | { kind: 'failed'; code: string; disk: string }
  | { kind: 'license' }
  | { kind: 'cut' }
  | { kind: 'ctrl-c' };

/** WordPress on offer, with a hidden question. */
function app(): CatalogueEntry {
  const dir = path.resolve(import.meta.dirname, '../../../../blueprints/wordpress');
  const source = JSON.parse(readFileSync(path.join(dir, 'blueprint.json'), 'utf8'));
  delete source.notOffered;
  source.testedOn = { version: '5.0.0', date: '2026-12-27' };
  source.asks.push({ id: 'mail_password', label: 'The password of the mailbox?', secret: true });
  for (const block of source.blocks) {
    if (block.use === 'web') block.env = { ...block.env, MAIL_PASSWORD: '{{ask:mail_password}}' };
  }
  return readPackages({ wordpress: { manifest: JSON.stringify(source), files: {} } })[0];
}

const JOB = 'j18c1994eaa33d30d-3d9813b2';
const line = (value: object) => `${JSON.stringify(value)}\n`;
const handle = { type: 'job_handle', job_id: JOB, unit: 'u', log_path: 'p', network_id: 2816 };
const output = (value: object) => line({ type: 'output', msg: JSON.stringify(value) });
/** The engine hands on what its command wrote to standard error as lines of the log, at the level `info`. */
const problem = (value: object) => line({ type: 'log', level: 'info', msg: JSON.stringify(value) });
const status = (fn: string, state: string, exitCode: number, error?: string) =>
  line({
    type: 'job_status',
    job_id: JOB,
    function: fn,
    state,
    exit_code: exitCode,
    started_at: '2026-12-27T10:00:00Z',
    finished_at: '2026-12-27T10:00:09Z',
    ...(error ? { error } : {}),
  });

/** What the engine does with an install: the lines of its log, and its state at the end. */
function endOf(end: Exclude<End, { kind: 'ctrl-c' }>, vault: Start['vault']): [string, string] {
  const fn = 'repository_install';
  const guid = vault.task.repository;
  switch (end.kind) {
    case 'good': {
      const answer = { installed: true, guid, network_id: 2816, copy_network_id: 2880, held: true };
      return [output({ ...answer, ...end.answer }), status(fn, 'succeeded', 0)];
    }
    case 'failed': {
      const { code, disk } = end;
      const answer = { code, message: LONG, undone: disk === 'gone', left: [], app_disk: disk };
      return [problem(answer), status(fn, 'failed', 1, NOISE)];
    }
    case 'license': {
      const { repository, copy_guid } = vault.params;
      const answer = { code: 'LICENSE_REQUIRED', reason: 'missing', message: LONG };
      const about = { repository: copy_guid ?? repository, part: 'copy' };
      return [problem({ ...answer, ...about }), status(fn, 'failed', 10, NOISE)];
    }
    case 'cut':
      return ['', status(fn, 'cancelled', 143, NOISE)];
  }
}

let following = { log: '', status: '', isInterrupted: false };

const starts = () => world.starts as Start[];
const installs = () => starts().filter((start) => start.function === 'repository_install');

/** The log and the state of the last install, as a terminal follows them. */
function follow(command: string, say: (text: string) => void): Promise<number> {
  const isLog = command.includes('job logs');
  if (isLog && following.isInterrupted) {
    process.listeners('SIGINT').at(-1)?.('SIGINT');
    return new Promise(() => undefined);
  }
  say(isLog ? following.log : following.status);
  return Promise.resolve(0);
}

function begin(command: string, stdin: string, say: (text: string) => void): Promise<number> {
  const vault = JSON.parse(stdin.slice(stdin.indexOf('{"$schema"'))) as Start['vault'];
  const fn = vault.task.function;
  const requestId = /--request-id '?([^\s']+)/.exec(command)?.[1] ?? '';
  world.starts.push({ function: fn, requestId, vault, command });
  if (fn === 'repository_install') {
    const ends = world.ends as End[];
    const end = (ends.length > 1 ? ends.shift() : ends[0]) as End;
    const [log, state] = end.kind === 'ctrl-c' ? ['', ''] : endOf(end, vault);
    following = { log, status: state, isInterrupted: end.kind === 'ctrl-c' };
    // A terminal starts the job and then follows its log.
    say(line(handle));
    return Promise.resolve(0);
  }
  if (world.statusFails && fn === 'repository_install_status') {
    say(line(handle) + status(fn, 'failed', 1, NOISE));
    return Promise.resolve(1);
  }
  const answer = { guid: vault.task.repository, app_disk: world.disk, held: true };
  say(line(handle) + output(answer) + status(fn, 'succeeded', 0));
  return Promise.resolve(0);
}

function serve(command: string, { stdin = '', onStdout }: Stream): Promise<number> {
  const say = (text: string) => onStdout?.(Buffer.from(text));
  if (command.includes('job start')) return begin(command, stdin, say);
  if (/job (?:logs|status)/.test(command)) return follow(command, say);
  say(
    command.includes('list-functions')
      ? JSON.stringify({ functions: world.functions })
      : ['memory\t99999999999', 'disk\t99999999999', 'end'].join('\n')
  );
  return Promise.resolve(0);
}

let dir: string;
let store: TicketStore;
const stepDeps = {
  observer: { configName: 'test' },
  warn: (text: string) => void world.said.push(text),
  claim: ({ steps }: { steps: string[] }) =>
    Promise.resolve(steps.map((name) => ({ name, result: 'claimed' as const }))),
};

beforeEach(() => {
  Object.assign(world, {
    licenses: [],
    retired: [],
    places: 1,
    issueFails: undefined,
    starts: [],
    ends: [{ kind: 'good' }],
    disk: 'gone',
    statusFails: false,
    functions: ['repository_route_hold', 'repository_install', 'repository_install_status'],
    said: [],
    printed: [],
    identity: 0,
    schedules: 0,
  });
  world.repos.clear();
  dir = mkdtempSync(path.join(tmpdir(), 'install-whole-way-'));
  store = new TicketStore('test', dir);
  setCommandJobDeps({ store: () => store, stepDeps: () => Promise.resolve(stepDeps) });
  execStreaming.mockReset().mockImplementation(serve);
  const keep = (chunk: unknown) => {
    world.printed.push(String(chunk));
    return true;
  };
  vi.spyOn(process.stdout, 'write').mockImplementation(keep);
  vi.spyOn(process.stderr, 'write').mockImplementation(keep);
});
afterEach(() => {
  setBackgroundRequested(false);
  // Everything that is left behind on this side: what was printed, the tickets, and each command line.
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => readFileSync(path.join(entry.parentPath, entry.name), 'utf8'));
  const commands = execStreaming.mock.calls.map(([command]) => String(command));
  const seen = [...world.printed, ...world.said, ...files, ...commands].join('\n');
  vi.restoreAllMocks();
  setCommandJobDeps();
  rmSync(dir, { recursive: true, force: true });
  process.exitCode = 0;
  expect(seen).not.toContain(SECRET);
});

const install = () =>
  installBlueprint(app(), {
    machine: 'm1',
    repo: 'web',
    answers: { admin_email: 'me@example.com' },
    secrets: { mail_password: SECRET },
  });

async function failed() {
  const error = await install().then(
    () => undefined,
    (caught: unknown) => caught as Error & { code: string; data: Record<string, unknown> }
  );
  if (!error) throw new Error('nothing failed');
  const all = JSON.stringify([error.message, error, { ...error }]);
  for (const planted of [SECRET, NOISE]) expect(all).not.toContain(planted);
  return error;
}
const entry = () => world.repos.get('web');
const isCleared = () => entry() === undefined && world.retired.length === 1;

describe('a good install', () => {
  it('is one job with its own input, and one entry in the config', async () => {
    await expect(install()).resolves.toMatchObject({ repository: 'web', public: false });
    expect(installs()).toHaveLength(1);
    const [{ vault }] = installs();
    const { params, task } = vault;
    expect(entry()).toMatchObject({ repositoryGuid: task.repository, networkId: 2816 });
    expect(params).toMatchObject({ size: '5G', copy_network_id: 'auto' });
    expect(params.copy_guid).not.toBe(task.repository);
    expect(params.settings).toContain(SECRET);
    expect(params.plan).not.toContain(SECRET);
    expect(JSON.parse(params.plan)).toMatchObject({ version: 1, kept: expect.any(Array) });
    expect(vault.repositories[task.repository]).toMatchObject({ network_id: 'auto' });
    expect(vault.repository_credentials[task.repository]).toBe(entry()?.credential);
    expect([world.identity, world.schedules, world.retired]).toEqual([1, 1, []]);
  });

  it('needs one free place: the app is licensed first, and then the copy as its fork', async () => {
    await install();
    const [{ vault }] = installs();
    const guid = vault.task.repository;
    expect(world.licenses).toEqual([
      expect.objectContaining({ repositoryGuid: guid, grandGuid: guid, kind: 'grand' }),
      expect.objectContaining({
        repositoryGuid: vault.params.copy_guid,
        grandGuid: guid,
        kind: 'fork',
      }),
    ]);
    for (const one of world.licenses) {
      expect(one).toMatchObject({ requestedSizeGb: 5, purpose: 'new' });
    }
    expect(world.places).toBe(0);
  });

  it('hands on the services of no app, and closes an app that the engine does not call closed', async () => {
    world.ends = [{ kind: 'good', answer: { unowned_units: 2, held: false } }];
    await expect(install()).resolves.toMatchObject({ unownedUnits: 2 });
    expect(starts().map((start) => start.function)).toContain('repository_route_hold');
  });
});

describe('an install that fails', () => {
  const STEPS = ['create', 'files', 'settings', 'hold', 'up', 'health', 'writes', 'copy'] as const;
  const CODES = [...STEPS, 'restart', 'data', 'end'].map((step) => `install_${step}_failed`);
  CODES.push('install_plan_refused', 'install_exists', 'install_cluster', 'install_cancelled');
  const DISKS = ['gone', 'there', 'unknown'] as const;

  it.each(CODES.flatMap((code) => DISKS.map((disk) => [code, disk] as const)))(
    'with %s and a disk that is %s gives back only what is certainly gone',
    async (code, disk) => {
      world.ends = [{ kind: 'failed', code, disk }];
      world.disk = disk;
      const { data } = await failed();
      expect(data).toMatchObject({ disk });
      expect(isCleared()).toBe(disk === 'gone');
      if (disk !== 'gone') {
        expect(entry()).toMatchObject({ credential: expect.any(String) });
        expect(world.retired).toEqual([]);
      }
      expect(installs()).toHaveLength(1);
    }
  );

  it('keeps the entry when the machine does not answer about the disk', async () => {
    world.ends = [{ kind: 'failed', code: 'install_up_failed', disk: 'unknown' }];
    world.statusFails = true;
    expect((await failed()).data).toMatchObject({ step: 'start', disk: 'unknown' });
    expect(entry()).toBeDefined();
    expect(world.retired).toEqual([]);
  });

  it('gives the place back, so the next install finds it', async () => {
    world.ends = [
      { kind: 'failed', code: 'install_health_failed', disk: 'gone' },
      { kind: 'good' },
    ];
    await failed();
    expect(world.places).toBe(1);
    await expect(install()).resolves.toMatchObject({ repository: 'web' });
  });

  it.each(DISKS)('and was cut off asks what became of the disk: %s', async (disk) => {
    world.ends = [{ kind: 'cut' }];
    world.disk = disk;
    const { code, data } = await failed();
    expect(code).toBe('BLUEPRINT_LOST_FAILED');
    expect(data).toMatchObject({ disk });
    expect(isCleared()).toBe(disk === 'gone');
    const order = starts().map((start) => start.function);
    expect(order.indexOf('repository_install_status')).toBeGreaterThan(
      order.indexOf('repository_install')
    );
  });
});

describe('a license that the machine misses', () => {
  it('is fetched again for both, and the install starts once more', async () => {
    world.ends = [{ kind: 'license' }, { kind: 'good' }];
    await expect(install()).resolves.toMatchObject({ repository: 'web' });
    expect(installs()).toHaveLength(2);
    const [first, second] = installs();
    expect(second.requestId).not.toBe(first.requestId);
    expect(second.vault.params.copy_guid).toBe(first.vault.params.copy_guid);
    expect(world.licenses.map((one) => one.kind)).toEqual(['grand', 'fork', 'grand', 'fork']);
    expect(world.places).toBe(0);
  });

  it('twice ends the install', async () => {
    world.ends = [{ kind: 'license' }];
    const { code, data } = await failed();
    expect(code).toBe('BLUEPRINT_LICENSE_FAILED');
    expect(data).toMatchObject({ disk: 'gone' });
    expect(installs()).toHaveLength(2);
    expect(isCleared()).toBe(true);
  });

  it('and cannot be had starts no job and leaves no entry', async () => {
    world.places = 0;
    const error = await failed();
    expect(error.code).toBe('BLUEPRINT_BEGIN_FAILED');
    expect(JSON.stringify(error)).toContain('rdc auth status');
    expect(installs()).toHaveLength(0);
    expect(entry()).toBeUndefined();
  });
});

describe('an install that nobody waits for any more', () => {
  it('after Ctrl-C or in the background goes on: nothing is taken back, and the answer names the job', async () => {
    for (const isInBackground of [false, true]) {
      setBackgroundRequested(isInBackground);
      world.repos.clear();
      world.places = 1;
      world.ends = [{ kind: isInBackground ? 'good' : 'ctrl-c' }];
      await expect(install()).resolves.toMatchObject({
        running: { job: JOB, command: `rdc job wait ${JOB}` },
      });
      expect(entry()).toBeDefined();
      expect(world.retired).toEqual([]);
      expect(starts().map((start) => start.function)).not.toContain('repository_install_status');
      // Ctrl-C is no success of the command, and a start in the background is one.
      expect(Boolean(process.exitCode)).toBe(!isInBackground);
      process.exitCode = 0;
    }
  });

  it.each([
    ['failed', 'gone', true],
    ['cancelled', 'gone', true],
    ['failed', 'there', false],
    ['succeeded', 'there', false],
  ] as const)(
    'and later %s with a disk that is %s is settled by whoever sees it',
    async (state, disk, isBack) => {
      world.ends = [{ kind: 'ctrl-c' }];
      await install();
      world.disk = disk;
      const warn = vi.spyOn(outputService, 'warn').mockImplementation(() => undefined);
      await runTicketSteps(store, store.tickets()[0], { state }, stepDeps);
      expect(isCleared()).toBe(isBack);
      expect(warn).toHaveBeenCalledTimes(state === 'succeeded' ? 0 : 1);
      expect(world.schedules).toBe(state === 'succeeded' ? 1 : 0);
    }
  );

  it('never settles another app that has the name by then', async () => {
    world.ends = [{ kind: 'ctrl-c' }];
    await install();
    world.repos.set('web', { repositoryGuid: 'another', placement: { machine: 'm1' } });
    vi.spyOn(outputService, 'warn').mockImplementation(() => undefined);
    await runTicketSteps(store, store.tickets()[0], { state: 'failed' }, stepDeps);
    expect(entry()).toMatchObject({ repositoryGuid: 'another' });
    expect(world.retired).toEqual([]);
  });

  it('keeps the entry when nobody knows whether the job began', async () => {
    const isLost = () => {
      throw new CliExitError(ERROR_CODES.NETWORK_ERROR, NOISE, { exitCode: 1, retryable: true });
    };
    world.issueFails = isLost;
    const { code, data } = await failed();
    expect(code).toBe('BLUEPRINT_LOST_FAILED');
    expect(data).toMatchObject({ disk: 'unknown', cause: 'NETWORK_ERROR' });
    expect(entry()).toBeDefined();
  });
});

describe('an older engine', () => {
  it('starts nothing, takes no license and names the way to update', async () => {
    world.functions = ['repository_route_hold', 'repository_writes'];
    const error = await failed();
    expect(error.code).toBe('BLUEPRINT_NOT_SUPPORTED');
    expect(JSON.stringify(error)).toContain('rdc machine setup m1');
    expect(installs()).toEqual([]);
    expect([world.licenses, world.repos.size]).toEqual([[], 0]);
  });
});
