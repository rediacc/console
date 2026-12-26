/**
 * What a compose file needs before a repository accepts it. The changes are applied to a copy in
 * memory, so renet judges the changed file, and they are reported as text. The changed file itself
 * is never printed: it can hold secret values.
 */

import path from 'node:path';
import { WK_RUNTIME_DIR } from '@rediacc/shared/config/well-known.generated';
import { parse } from 'yaml';
import type { AcceptanceCheck } from './accept.js';
import { slug, uniqueNames } from './names.js';
import { change } from './notes.js';
import type { Change, ContainerFact, DataItem } from './types.js';

type Doc = Record<string, unknown>;
type Service = Record<string, unknown>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** One volume entry of a service, in either compose syntax. */
interface VolumeEntry {
  source: string | null;
  target: string;
  /** The entry with another source, in its own syntax. */
  withSource: (source: string) => unknown;
  readOnly: boolean;
}

/** Split `source:target[:mode]` on the colons outside `${...}`. */
function splitSpec(spec: string): string[] {
  // Colons inside a variable are masked for the split, one level deep, as compose nests defaults.
  const masked = spec.replace(/\$\{(?:[^{}]|\$\{[^{}]*\})*\}/g, (v) => '_'.repeat(v.length));
  let at = 0;
  return masked.split(':').map((part) => {
    const text = spec.slice(at, at + part.length);
    at += part.length + 1;
    return text;
  });
}

function volumeEntry(raw: unknown): VolumeEntry | undefined {
  if (typeof raw === 'string') {
    const parts = splitSpec(raw);
    if (parts.length === 1) {
      return {
        source: null,
        target: raw,
        readOnly: false,
        withSource: (source) => `${source}:${raw}`,
      };
    }
    const [source, target, ...mode] = parts;
    return {
      source,
      target,
      readOnly: mode.join(':').split(',').includes('ro'),
      withSource: (next) => [next, target, ...mode].join(':'),
    };
  }
  if (!isRecord(raw) || typeof raw.target !== 'string' || raw.type === 'tmpfs') return undefined;
  const { target } = raw;
  const rest = Object.fromEntries(Object.entries(raw).filter(([key]) => key !== 'volume'));
  return {
    source: typeof raw.source === 'string' ? raw.source : null,
    target,
    readOnly: raw.read_only === true,
    withSource: (source) => ({ ...rest, type: 'bind', source }),
  };
}

const isPath = (source: string): boolean => /^(\/|\.|~)/.test(source);

/** Why a compose file cannot be judged from its text alone. */
export function structureProblems(doc: Doc): string[] {
  const problems: string[] = [];
  if ('include' in doc) problems.push('include');
  const services = isRecord(doc.services) ? Object.values(doc.services) : [];
  if (services.some((s) => isRecord(s) && 'extends' in s)) problems.push('extends');
  return problems;
}

/** The document of a compose file, or undefined when it is not one. */
export function parseCompose(text: string): Doc | undefined {
  try {
    const doc: unknown = parse(text, { merge: true });
    return isRecord(doc) && isRecord(doc.services) ? doc : undefined;
  } catch {
    return undefined; // The parser's message quotes the file, so it is dropped here.
  }
}

/** One path or volume to copy into the project directory. */
export interface Copy {
  from: string;
  to: string;
}

export interface ComposeChanges {
  doc: Doc;
  changes: Change[];
  data: DataItem[];
  copies: Copy[];
  /** Secret files that become repository secrets. */
  secretFiles: { key: string; file: string }[];
  /** Bind sources that hold a variable nothing on the source resolved. */
  unresolved: string[];
  /** Named volumes no container mounts, so neither their place nor their size is known. */
  unmounted: string[];
}

interface Context {
  projectDir: string;
  containers: ContainerFact[];
  sizes: Map<string, number>;
  accept: AcceptanceCheck;
}

const RUNTIME_PATH = /^\/(proc|sys|dev|run|var\/run)(\/|$)/;

/**
 * Which host paths a repository would refuse and a copy would cure, asked of renet with one probe
 * service per path. A path refused even read-only at the hard tier (a daemon socket, /proc, a
 * credential file) is no data to copy: it stays, and the app is refused with renet's own reason.
 */
async function curablePaths(
  binds: { source: string; readOnly: boolean }[],
  accept: AcceptanceCheck
): Promise<Set<string>> {
  if (binds.length === 0) return new Set();
  const services: Doc = {};
  binds.forEach(({ source, readOnly }, i) => {
    services[`asis${i}`] = { image: 'x', volumes: [`${source}:/x${readOnly ? ':ro' : ''}`] };
    services[`ro${i}`] = { image: 'x', volumes: [`${source}:/x:ro`] };
  });
  const answer = await accept(JSON.stringify({ services }));
  const curable = new Set<string>();
  if (!answer) return curable;
  binds.forEach(({ source }, i) => {
    const refused = answer.denials.some((d) => d.service === `asis${i}`);
    const hard = answer.denials.some((d) => d.service === `ro${i}` && d.tier === 'hard');
    if (refused && !hard && !RUNTIME_PATH.test(source)) curable.add(source);
  });
  return curable;
}

/** The mount docker reports for a compose entry: it names the real path of a volume or a variable. */
function mountFor(context: Context, service: string, target: string) {
  for (const container of context.containers) {
    if (container.service !== service) continue;
    const mount = container.mounts.find(
      (m) => path.posix.normalize(m.Destination ?? '') === path.posix.normalize(target)
    );
    if (mount) return mount;
  }
  return undefined;
}

class Rewriter {
  readonly out: ComposeChanges;
  private readonly localName = uniqueNames();
  private readonly byOrigin = new Map<string, string>();
  private curable = new Set<string>();
  private readonly dataDir: string;
  private readonly declaredVolumes: unknown;

  constructor(
    doc: Doc,
    private readonly context: Context
  ) {
    this.out = {
      doc: structuredClone(doc),
      changes: [],
      data: [],
      copies: [],
      secretFiles: [],
      unresolved: [],
      unmounted: [],
    };
    this.declaredVolumes = doc.volumes;
    // A project that already mounts something under ./data keeps it to itself.
    const taken = this.services.some(([, service]) =>
      listOf(service.volumes).some((raw) =>
        /^(\.\/)?data(\/|$)/.test(volumeEntry(raw)?.source ?? '')
      )
    );
    this.dataDir = taken ? './data-moved' : './data';
  }

  private get services(): [string, Service][] {
    return Object.entries(this.out.doc.services as Doc).filter(
      (entry): entry is [string, Service] => isRecord(entry[1])
    );
  }

  private relative(absolute: string): string | undefined {
    const rel = path.posix.relative(this.context.projectDir, absolute);
    if (rel === '') return '.';
    return rel.startsWith('..') ? undefined : `./${rel}`;
  }

  /** The place in the project a copied path gets; two services that share a source share the copy. */
  private place(origin: string, wanted: string, from: string | undefined): string {
    const known = this.byOrigin.get(origin);
    if (known) return known;
    const to = `${this.dataDir}/${this.localName(wanted)}`;
    this.byOrigin.set(origin, to);
    if (from !== undefined) this.out.copies.push({ from, to });
    return to;
  }

  private addData(
    kind: DataItem['kind'],
    service: string,
    source: string,
    target: string,
    sizePath?: string
  ) {
    const insideProject = sizePath !== undefined && this.relative(sizePath) !== undefined;
    const sizeBytes = sizePath === undefined ? null : (this.context.sizes.get(sizePath) ?? null);
    this.out.data.push({ kind, service, source, target, sizeBytes, insideProject });
  }

  private resolve(source: string): string {
    if (source.startsWith('~')) return source; // Another user's home: docker's own mount answers instead.
    return path.posix.resolve(this.context.projectDir, source);
  }

  async run(): Promise<ComposeChanges> {
    await this.findCurable();
    for (const [name, service] of this.services) {
      this.volumes(name, service);
      this.network(name, service);
      this.outsideFiles(name, service);
    }
    this.topLevel();
    return this.out;
  }

  private bindPath(name: string, entry: VolumeEntry): string | undefined {
    if (entry.source === null) return undefined;
    const mount = mountFor(this.context, name, entry.target);
    const dynamic = entry.source.includes('$') || entry.source.startsWith('~');
    if (dynamic) return mount?.Type === 'bind' ? mount.Source : undefined;
    return isPath(entry.source) ? this.resolve(entry.source) : undefined;
  }

  private async findCurable(): Promise<void> {
    const binds: { source: string; readOnly: boolean }[] = [];
    for (const [name, service] of this.services) {
      for (const raw of listOf(service.volumes)) {
        const entry = volumeEntry(raw);
        const source = entry && this.bindPath(name, entry);
        if (source && this.relative(source) === undefined) {
          binds.push({ source, readOnly: entry.readOnly });
        }
      }
    }
    this.curable = await curablePaths(binds, this.context.accept);
  }

  private volumes(name: string, service: Service): void {
    const targets = new Set<string>();
    if (Array.isArray(service.volumes)) {
      service.volumes = service.volumes.map((raw: unknown) => {
        const entry = volumeEntry(raw);
        if (!entry) return raw;
        targets.add(path.posix.normalize(entry.target));
        return this.volume(name, entry) ?? raw;
      });
    }
    this.undeclaredVolumes(name, service, targets);
  }

  /** An image can declare a volume the compose file never mentions, and docker keeps its data under a random name. */
  private undeclaredVolumes(name: string, service: Service, known: Set<string>): void {
    const mounts = this.context.containers
      .filter((c) => c.service === name)
      .flatMap((c) => c.mounts)
      .filter((m) => m.Type === 'volume');
    for (const { Source: source = '', Destination: target = '' } of mounts) {
      const key = path.posix.normalize(target);
      if (known.has(key)) continue;
      known.add(key);
      const to = this.place(source, slug(`${name}-${path.posix.basename(target)}`), source);
      this.addData('volume', name, source, target, source);
      this.out.changes.push(change('undeclaredVolume', name, { target, to }));
      service.volumes = [...listOf(service.volumes), `${to}:${target}`];
    }
  }

  /** The changed entry, or undefined to leave it. */
  private volume(name: string, entry: VolumeEntry): unknown {
    const source = entry.source;
    const mount = mountFor(this.context, name, entry.target);
    const isVolume =
      source === null || (!isPath(source) && (!source.includes('$') || mount?.Type === 'volume'));
    if (isVolume) return this.namedVolume(name, entry, mount?.Source);

    const absolute = this.bindPath(name, entry);
    if (absolute === undefined) {
      if (source.startsWith(REPOSITORY_ROOT) || source === OWN_SOCKET) return undefined;
      this.out.unresolved.push(source.replace(/:?-[^}]*\}/, '}'));
      return undefined;
    }
    return this.boundPath(name, entry, source, absolute);
  }

  private boundPath(name: string, entry: VolumeEntry, source: string, absolute: string): unknown {
    if (/^(\/var)?\/run\/docker\.sock$/.test(absolute)) {
      this.out.changes.push(change('dockerSocket', name));
      return entry.withSource(OWN_SOCKET);
    }
    const inside = this.relative(absolute);
    if (inside !== undefined) {
      this.addData('bind', name, absolute, entry.target, absolute);
      if (source.startsWith('.')) return undefined;
      this.out.changes.push(change('absolutePath', name, { source: absolute, to: inside }));
      return entry.withSource(inside);
    }
    if (!this.curable.has(absolute)) {
      // Accepted as it is (/etc/localtime), or refused for good. A resolved variable is written out so renet judges the real path.
      return source === absolute ? undefined : entry.withSource(absolute);
    }
    this.addData('bind', name, absolute, entry.target, absolute);
    const to = this.place(absolute, slugFile(path.posix.basename(absolute)), absolute);
    this.out.changes.push(change('hostPath', name, { source: absolute, to }));
    return entry.withSource(to);
  }

  /** A volume with driver options or another driver: its data sits on a network share or in a plugin, which this check does not read. */
  private isForeignVolume(volume: string): boolean {
    const declared = isRecord(this.declaredVolumes) ? this.declaredVolumes[volume] : undefined;
    if (!isRecord(declared)) return false;
    return (
      isRecord(declared.driver_opts) ||
      ![undefined, null, 'local'].includes(declared.driver as string | null | undefined)
    );
  }

  private namedVolume(name: string, entry: VolumeEntry, from: string | undefined): unknown {
    if (this.isForeignVolume(entry.source ?? '')) {
      this.out.unresolved.push(entry.source ?? '');
      return undefined;
    }
    if (from === undefined && entry.source !== null) this.out.unmounted.push(entry.source);
    const label = entry.source ?? slug(`${name}-${path.posix.basename(entry.target)}`);
    const to = this.place(from ?? `volume:${label}`, slugFile(label), from);
    this.addData('volume', name, entry.source ?? from ?? label, entry.target, from);
    this.out.changes.push(change('volume', name, { volume: label, to }));
    return entry.withSource(to);
  }

  private network(name: string, service: Service): void {
    this.networkMode(name, service.network_mode);
    if (isRecord(service.networks)) {
      const fixed = Object.values(service.networks).some(
        (n) => isRecord(n) && ('ipv4_address' in n || 'ipv6_address' in n)
      );
      if (fixed) this.out.changes.push(change('fixedAddress', name));
    }
    delete service.network_mode;
    delete service.networks;
    const published = listOf(service.ports)
      .map(containerPort)
      .filter((p) => p !== undefined);
    if (published.length > 0) {
      this.out.changes.push(change('ports', name, { ports: published.join(', ') }));
    }
    delete service.ports;
  }

  private networkMode(name: string, mode: unknown): void {
    if (typeof mode === 'string' && /^(service|container):/.test(mode)) {
      this.out.changes.push(change('sharedNetwork', name, { mode }));
    } else if (mode === 'none') {
      this.out.changes.push(change('noNetwork', name));
    } else if (mode !== undefined && mode !== 'host') {
      this.out.changes.push(change('networkMode', name));
    }
  }

  /** `env_file` and `build` paths outside the project directory. */
  private outsideFiles(name: string, service: Service): void {
    const entries = Array.isArray(service.env_file) ? service.env_file : [service.env_file];
    const build = isRecord(service.build) ? service.build.context : service.build;
    const paths = [...entries.map((e: unknown) => (isRecord(e) ? e.path : e)), build];
    for (const file of paths) {
      if (typeof file !== 'string' || file.includes('$') || /^\w+:\/\//.test(file)) continue;
      const absolute = this.resolve(file);
      if (this.relative(absolute) === undefined) {
        this.out.changes.push(change('outsideFile', name, { source: absolute }));
      }
    }
  }

  private topLevel(): void {
    const { doc } = this.out;
    if (isRecord(doc.networks) && Object.keys(doc.networks).length > 0) {
      this.out.changes.push(change('networks', null));
    }
    delete doc.networks;
    delete doc.volumes; // Every named volume is a directory now.
    if (!isRecord(doc.secrets)) return;
    for (const [name, secret] of Object.entries(doc.secrets)) {
      if (!isRecord(secret) || typeof secret.file !== 'string') continue;
      if (secret.file.startsWith(SECRETS_DIR)) continue;
      const key = name.toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      this.out.secretFiles.push({ key, file: secret.file });
      const file = `${SECRETS_DIR}${key}`;
      secret.file = file;
      this.out.changes.push(change('secretFile', null, { name, file }));
    }
  }
}

/** The repository's own secrets directory as a compose file writes it (docs: repositories-secrets). */
const SECRETS_DIR = `${WK_RUNTIME_DIR}/net-\${REDIACC_NETWORK_ID}/secrets/`;

/** The socket of the repository's own Docker daemon, the one socket a repository may mount. */
const OWN_SOCKET = '${DOCKER_SOCKET}';

const REPOSITORY_ROOT = '${REDIACC_WORKING_DIR}';

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** A directory or file name kept readable: `nginx.conf` keeps its dot. */
function slugFile(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+/, '');
  return cleaned === '' ? 'data' : cleaned;
}

/** The container side of one `ports:` entry, with `/udp` kept. */
function containerPort(raw: unknown): string | undefined {
  if (isRecord(raw)) {
    const udp = raw.protocol === 'udp' ? '/udp' : '';
    return raw.target === undefined ? undefined : `${String(raw.target)}${udp}`;
  }
  if (typeof raw !== 'string' && typeof raw !== 'number') return undefined;
  return splitSpec(String(raw)).pop();
}

export function changeCompose(doc: Doc, context: Context): Promise<ComposeChanges> {
  return new Rewriter(doc, context).run();
}
