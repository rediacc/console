/**
 * What a maker's own sample file answers of the fixed questions about an app (PLAN-unknown-apps.md, Design 8): code reads
 * the fields it knows, a field it does not know is named, and nothing is guessed. The text itself goes to nobody, to a model
 * least of all.
 */
import { parseImageRef } from '@rediacc/shared/app-lookup';
import { composeServices, isObject, type Json, listOf, runService } from './sample-text.js';

const DATABASES = [
  [/postgres|pgvector|timescale/, 'postgresql'],
  [/mariadb|mysql|percona/, 'mariadb_mysql'],
  [/mongo/, 'mongodb'],
] as const;
const REDIS = /redis|valkey|dragonfly/;
const PROXY = /nginx|caddy|traefik|haproxy|certbot/;
/** Folders of the machine or of the system, which are no data of the app. */
const SYSTEM = /^\/(?:etc|run|var\/run|proc|sys|dev)(?:\/|$)/;
/** Read here, or known to say nothing about the questions; the last three only make an app stricter. */
const KNOWN = new Set([
  ...['image', 'ports', 'volumes', 'environment', 'env_file', 'depends_on', 'command', 'restart'],
  ...['container_name', 'networks', 'healthcheck', 'expose', 'stop_grace_period', 'tty'],
  ...['stdin_open', 'logging', 'labels', 'init', 'hostname', 'pids_limit'],
  ...['mem_limit', 'read_only', 'tmpfs'],
]);

type Database = (typeof DATABASES)[number][1];
export type NameOf = 'db_host' | 'db_user' | 'db_password' | 'db_name' | 'public_address';

export interface SampleAnswers {
  /** The image as the file names it, without version. */
  image?: string;
  /** Left out for a `docker run` line, which says nothing of what runs beside it. */
  database?: Database[] | ['none'];
  helpers?: 'redis'[];
  data: string[];
  ports: string[];
  /** Which setting takes which value; only as a whole, since half of the names is no answer. */
  names?: Partial<Record<NameOf, string>>;
}

export type SampleReading =
  | { state: 'read'; answers: SampleAnswers; needsSettings: string[] }
  /** The file asks for something this reader does not know, so its answers may miss what matters. */
  | { state: 'unknown_fields'; fields: string[]; answers: SampleAnswers }
  | { state: 'unclear_program'; programs: string[] }
  | { state: 'none' };

const isText = (value: string | undefined): value is string => value !== undefined;
const unquoted = (value: string): string =>
  /^(?:"(.*)"|'(.*)')$/.exec(value)?.slice(1).find(isText) ?? value;

/** The settings of the maker's example, `NAME=value` a line. */
export function settingsOf(text: string): Record<string, string> {
  const lines = text.matchAll(/^[ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)=(.*)$/gm);
  return Object.fromEntries([...lines].map(([, name, value]) => [name, unquoted(value.trim())]));
}

/** Fills `${NAME}` and `${NAME:-text}` from the maker's settings, and notes a name that has no value there. */
class Settings {
  readonly missing = new Set<string>();

  constructor(private readonly known: Readonly<Record<string, string>>) {}

  fill(value: unknown): string {
    let text = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    // A default can hold a name itself, and three levels are more than any sample has.
    for (let level = 0; level < 3; level++) {
      text = text.replaceAll(/\$\{?([A-Za-z_]\w*)(?::?-([^}]*))?\}?/g, (_all, name, other) => {
        if (Object.hasOwn(this.known, name)) return this.known[name];
        if (other !== undefined) return other;
        this.missing.add(name);
        return `<${name}>`;
      });
    }
    return text;
  }

  /** The environment of a program; `- NAME` alone hands the value of the settings on. */
  environment({ environment, env_file }: Json): Record<string, string> {
    const pairs = isObject(environment)
      ? Object.entries(environment)
      : listOf(environment).map((line): [string, unknown] => {
          const [name, ...value] = String(line).split('=');
          return [name, value.length > 0 ? value.join('=') : this.known[name]];
        });
    const own = pairs.map(([name, value]) => [name, this.fill(value ?? '')]);
    return { ...(env_file ? this.known : {}), ...Object.fromEntries(own) };
  }
}

const lastPart = (image: string): string => image.split('@')[0].split('/').at(-1) ?? '';
const databaseOf = (image: string): Database | undefined =>
  DATABASES.find(([pattern]) => pattern.test(lastPart(image)))?.[1];

/** The folder of the container that a volume keeps; undefined for a read-only one and for the system's own. */
function keptFolder(volume: unknown, settings: Settings): string | undefined {
  const [source, target, mode] = isObject(volume)
    ? [volume.source, volume.target, volume.read_only ? 'ro' : '']
    : settings.fill(volume).split(':');
  const folder = String(target || source || '');
  const isReadOnly = String(mode ?? '')
    .split(',')
    .includes('ro');
  return isReadOnly || !folder.startsWith('/') || SYSTEM.test(folder) ? undefined : folder;
}

/** What compose takes for a port without one. */
const DEFAULT_PROTOCOL = 'tcp';

/** The port inside the container, as `80/tcp`. */
function innerPort(port: unknown, settings: Settings): string | undefined {
  if (isObject(port)) return `${port.target}/${port.protocol ?? DEFAULT_PROTOCOL}`;
  const read = /^(?:.*:)?([\d-]+)(?:\/(\w+))?$/.exec(settings.fill(port));
  return read ? `${read[1]}/${read[2] ?? DEFAULT_PROTOCOL}` : undefined;
}

/** The settings of a database's image that hold the value, and how an app calls the same in its own settings. */
const PARTS = [
  ['db_user', /^(?:POSTGRES|MARIADB|MYSQL)_USER$/, /user/i],
  ['db_password', /^(?:POSTGRES|MARIADB|MYSQL)(?:_ROOT)?_PASSWORD$/, /pass/i],
  ['db_name', /^(?:POSTGRES|MARIADB|MYSQL)_(?:DB|DATABASE)$/, /name|database$|db$/i],
] as const;

type Names = Partial<Record<NameOf, string>>;

/** The names of the app's settings for its database, by the values that both sides share. */
function databaseNames(
  app: Record<string, string>,
  database: Record<string, string>,
  host: string
): Names | undefined {
  const all = Object.entries(app);
  const line = all.find(([, value]) => value.includes('://') && value.includes(`@${host}`))?.[0];
  if (line) return { db_host: line, db_user: line, db_password: line, db_name: line };
  const hosts = all.filter(([, value]) => value === host || value.startsWith(`${host}:`));
  if (hosts.length !== 1) return undefined;
  const [hostName] = hosts[0];
  const stem = hostName.replace(/host.*$/i, '');
  const names: Names = { db_host: hostName };
  for (const [part, held, called] of PARTS) {
    const values = Object.entries(database).filter(([name]) => held.test(name));
    const isShared = (value: string) => values.some(([, one]) => one === value);
    const hits = all.filter(
      ([name, value]) =>
        name !== hostName &&
        name.startsWith(stem) &&
        !Object.values(names).includes(name) &&
        called.test(name.slice(stem.length) || name) &&
        (part !== 'db_password' || isShared(value))
    );
    const exact = hits.filter(([, value]) => isShared(value));
    const pick = exact.length === 1 ? exact : hits;
    if (pick.length !== 1) return undefined;
    names[part] = pick[0][0];
  }
  return names;
}

/** The one setting named like an address, by its name only: a value that is a link can be anything. */
function addressName(app: Record<string, string>, taken: Names, beside: string[]): Names {
  const names = Object.entries(app)
    .filter(([name]) => /(?:url|domain)$/i.test(name) && !Object.values(taken).includes(name))
    .filter(([, value]) => !beside.some((one) => value.includes(one)))
    .map(([name]) => name);
  return names.length === 1 ? { public_address: names[0] } : {};
}

interface Parts {
  app: Json;
  image: string;
  databases: [name: string, kind: Database][];
  helpers: string[];
}

function answersOf(
  parts: Parts,
  services: Record<string, Json>,
  settings: Settings
): SampleAnswers {
  const { app, databases, helpers } = parts;
  const ref = parseImageRef(parts.image);
  const environment = settings.environment(app);
  const [database] = databases;
  const found =
    database &&
    databaseNames(environment, settings.environment(services[database[0]]), database[0]);
  const beside = [...databases.map(([name]) => name), ...helpers];
  const kinds = [...new Set(databases.map(([, kind]) => kind))];
  return {
    ...(ref ? { image: parts.image.split('@')[0].replace(/:[^/:]*$/, '') } : {}),
    database: kinds.length > 0 ? kinds : ['none'],
    helpers: helpers.length > 0 ? ['redis'] : [],
    data: listOf(app.volumes)
      .map((volume) => keptFolder(volume, settings))
      .filter(isText),
    ports: listOf(app.ports)
      .map((port) => innerPort(port, settings))
      .filter(isText),
    ...(found ? { names: { ...found, ...addressName(environment, found, beside) } } : {}),
  };
}

/** The one program that is the app, and what stands beside it; the names of all that it could be when it is not one. */
function partsOf(services: Record<string, Json>, settings: Settings): Parts | string[] {
  const images = Object.entries(services).map(
    ([name, { image }]) => [name, settings.fill(image)] as const
  );
  const databases: Parts['databases'] = [];
  const helpers: string[] = [];
  const rest: (readonly [string, string])[] = [];
  for (const [name, image] of images) {
    const kind = databaseOf(image);
    if (kind) databases.push([name, kind]);
    else if (REDIS.test(image)) helpers.push(name);
    else if (!PROXY.test(image)) rest.push([name, image]);
  }
  if (rest.length !== 1) return rest.map(([name]) => name);
  const [name, image] = rest[0];
  return { app: services[name], image, databases, helpers };
}

function readCompose(services: Record<string, Json>, known: Record<string, string>): SampleReading {
  const settings = new Settings(known);
  const parts = partsOf(services, settings);
  if (Array.isArray(parts)) return { state: 'unclear_program', programs: parts };
  const answers = answersOf(parts, services, settings);
  const fields = Object.entries(services).flatMap(([name, service]) =>
    Object.keys(service)
      .filter((field) => !KNOWN.has(field))
      .map((field) => `${name}.${field}`)
  );
  if (fields.length > 0) return { state: 'unknown_fields', fields, answers };
  return { state: 'read', answers, needsSettings: [...settings.missing] };
}

/** One command says nothing of a database or a helper beside it. */
function readRun(text: string): SampleReading {
  const run = runService(text);
  if (!run) return { state: 'none' };
  const reading = readCompose({ app: run.service }, {});
  if (!('answers' in reading)) return reading;
  const { image, data, ports } = reading.answers;
  const answers = { ...(image ? { image } : {}), data, ports };
  if (run.unknown.length > 0) return { state: 'unknown_fields', fields: run.unknown, answers };
  return { ...reading, answers };
}

/** Reads the text of a compose file, or of a README with one or with a `docker run` line, and the maker's settings beside it. */
export function readSample(text: string, settingsText = ''): SampleReading {
  const services = composeServices(text);
  return services ? readCompose(services, settingsOf(settingsText)) : readRun(text);
}
