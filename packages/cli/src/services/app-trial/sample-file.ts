/**
 * What a maker's own sample file answers of the fixed questions about an app (PLAN-unknown-apps.md, Design 8). The image is
 * the one that was looked up before; a file for another one answers nothing. What comes out has one of our own forms
 * (sample-forms.ts): the text itself goes to nobody, to a model least of all, and what the file wanted beyond the questions
 * is told by a fixed word.
 */
import { type ImageRef, isSameImage, parseImageRef } from '@rediacc/shared/app-lookup';
import type { SampleLeftOut } from '@rediacc/shared/app-summary';
import { isSettingName, portOf, type RefusedWhat, textOf, Wishes } from './sample-forms.js';
import {
  type ComposeFile,
  composeOf,
  isObject,
  isShort,
  type Json,
  listOf,
  runServices,
  UNREADABLE,
} from './sample-text.js';
import { judgeFields, judgeTop, keptFolders } from './sample-wishes.js';

const DATABASES: Readonly<Record<string, Database>> = {
  ...{ postgres: 'postgresql', postgresql: 'postgresql', pgvector: 'postgresql' },
  ...{ timescaledb: 'postgresql', mariadb: 'mariadb_mysql', mysql: 'mariadb_mysql' },
  ...{ percona: 'mariadb_mysql', mongo: 'mongodb', mongodb: 'mongodb' },
};
const REDIS = new Set(['redis', 'valkey', 'dragonfly', 'keydb']);

export type Database = 'postgresql' | 'mariadb_mysql' | 'mongodb';
export type NameOf = 'db_host' | 'db_user' | 'db_password' | 'db_name' | 'public_address';
type Names = Partial<Record<NameOf, string>>;

export interface SampleAnswers {
  /** Left out for a `docker run` line, which says nothing of what runs beside it. */
  database?: Database[] | ['none'];
  helpers?: 'redis'[];
  data: string[];
  ports: string[];
  /** Which setting takes which value; only as a whole, since half of the names is no answer. */
  names?: Names;
  /** Settings of the app that hold a password or a key, by name alone. */
  secretNames: string[];
  /** The version of the image that the file is for, when it names one. */
  version?: string;
}

export type SampleReading =
  /** `partly`: the file wanted more than it gets, and the app may not work without it. */
  | {
      state: 'read' | 'partly';
      answers: SampleAnswers;
      needsSettings: string[];
      leftOut: SampleLeftOut[];
    }
  | { state: 'refused'; why: RefusedWhat[] }
  | { state: 'other_image' | 'unclear_program' | 'none' };

/** The settings of the maker's example, `NAME=value` a line. */
export function settingsOf(text: string): Record<string, string> {
  if (!isShort(text)) return {};
  const lines = text.matchAll(/^[ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)=(.*)$/gm);
  const bare = (value: string) =>
    /^(?:"(.*)"|'(.*)')$/
      .exec(value)
      ?.slice(1)
      .find((inner) => inner !== undefined) ?? value;
  return Object.fromEntries([...lines].map(([, name, value]) => [name, bare(value.trim())]));
}

const byName = (one: string, other: string) => one.localeCompare(other, 'en');
const VARIABLE = /\$\$|\$([A-Za-z_]\w*)|\$\{([A-Za-z_]\w*)(?:(:?[-?+])([^{}]*))?\}/g;
/** Stands for `$$` until every variable is filled, so that nothing takes the sign for the start of a name. */
const DOLLAR = '\u0000';
const MAX_VALUE = 4000;
const MAX_LEVELS = 3;

class TooLong extends Error {}

/** Fills the variables of a value as compose does, and notes a name that has no value in the maker's settings. */
class Settings {
  readonly missing = new Set<string>();

  constructor(private readonly known: Readonly<Record<string, string>>) {}

  /** The filled value; an empty text for one that grows beyond every use. */
  readonly fill = (value: unknown): string => {
    try {
      return this.filled(textOf(value));
    } catch (error) {
      if (error instanceof TooLong) return '';
      throw error;
    }
  };

  private filled(value: string): string {
    let text = value.replaceAll(DOLLAR, '');
    // A default can hold a name itself, and three levels are more than any sample has.
    for (let level = 0; level < MAX_LEVELS && text.includes('$'); level++) {
      let length = text.length;
      text = text.replaceAll(VARIABLE, (whole, plain, braced, sign, word) => {
        const put = whole === '$$' ? DOLLAR : this.valueOf(plain ?? braced, sign, word);
        length += put.length;
        if (length > MAX_VALUE) throw new TooLong();
        return put;
      });
    }
    return text.replaceAll(DOLLAR, '$');
  }

  /** A colon in the sign makes an empty value count as none. */
  private valueOf(name: string, sign = '', word = ''): string {
    const known = Object.hasOwn(this.known, name) ? this.known[name] : undefined;
    const isSet = sign.startsWith(':') ? Boolean(known) : known !== undefined;
    if (sign.endsWith('+')) return isSet ? word : '';
    if (isSet) return known ?? '';
    if (sign.endsWith('-')) return word;
    this.missing.add(name);
    return '';
  }

  /** The settings of a program with plain names; `- NAME` alone hands the value of the file beside it on. */
  environment({ environment, env_file }: Json): Record<string, string> {
    const pairs = isObject(environment)
      ? Object.entries(environment)
      : listOf(environment).map((line): [string, unknown] => {
          const [name, ...value] = textOf(line).split('=');
          return [name, value.length > 0 ? value.join('=') : this.known[name]];
        });
    const own = pairs.map(([name, value]): [string, string] => [name, this.fill(value)]);
    const beside = env_file ? Object.entries(this.known) : [];
    return Object.fromEntries([...beside, ...own].filter(([name]) => isSettingName(name)));
  }
}

/** The settings of a database's image that hold the value, and how an app calls the same in its own settings. */
const PARTS = [
  ['db_user', /^(?:POSTGRES|MARIADB|MYSQL)_USER$/, /user/i],
  ['db_password', /^(?:POSTGRES|MARIADB|MYSQL)(?:_ROOT)?_PASSWORD$/, /pass/i],
  ['db_name', /^(?:POSTGRES|MARIADB|MYSQL)_(?:DB|DATABASE)$/, /name|database$|db$/i],
] as const;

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

type Service = [name: string, service: Json];

/** The kind of a program beside the app, by the exact last name of its image; undefined for every other program. */
function kindOf(image: string): Database | 'redis' | undefined {
  const last = parseImageRef(image)?.repository.split('/').at(-1) ?? '';
  if (REDIS.has(last)) return 'redis';
  return Object.hasOwn(DATABASES, last) ? DATABASES[last] : undefined;
}

function portsOf(app: Json, { fill }: Settings, wishes: Wishes): string[] {
  const ports = listOf(app.ports).map((port) =>
    isObject(port)
      ? portOf(fill(port.target), fill(port.protocol) || undefined)
      : portOf(fill(port).split(':').at(-1) ?? '')
  );
  if (ports.includes(undefined)) wishes.leaveOut('port');
  return [...new Set(ports.filter((port) => port !== undefined))];
}

/** What stands beside the app: databases and helpers of a known kind, which our own code sets up from images of ours. */
function besideOf(others: readonly Service[], { fill }: Settings, wishes: Wishes) {
  const databases: [string, Json, Database][] = [];
  const helpers: string[] = [];
  for (const [name, service] of others) {
    const kind = kindOf(fill(service.image));
    if (kind === 'redis') helpers.push(name);
    else if (kind) databases.push([name, service, kind]);
    else wishes.leaveOut('other_program');
  }
  return { databases, helpers };
}

function answersOf(app: Json, others: readonly Service[], settings: Settings, wishes: Wishes) {
  const { databases, helpers } = besideOf(others, settings, wishes);
  const environment = settings.environment(app);
  const [database] = databases;
  const names =
    database && databaseNames(environment, settings.environment(database[1]), database[0]);
  const beside = [...databases.map(([name]) => name), ...helpers];
  const kinds = [...new Set(databases.map(([, , kind]) => kind))];
  const secretNames = Object.keys(environment).filter((name) =>
    /pass|secret|token|key$/i.test(name)
  );
  const answered = { ...names, ...(names ? addressName(environment, names, beside) : {}) };
  const isAnswered = (name: string) =>
    secretNames.includes(name) || Object.values(answered).includes(name);
  if (!Object.keys(environment).every(isAnswered)) wishes.leaveOut('settings');
  const version = parseImageRef(settings.fill(app.image))?.tag;
  const answers: SampleAnswers = {
    database: kinds.length > 0 ? kinds : ['none'],
    helpers: helpers.length > 0 ? ['redis'] : [],
    data: keptFolders(app.volumes, settings.fill, wishes),
    ports: portsOf(app, settings, wishes),
    ...(names ? { names: answered } : {}),
    secretNames,
    ...(version ? { version } : {}),
  };
  return answers;
}

function readServices(
  { services, top }: ComposeFile,
  image: ImageRef,
  known: Record<string, string>
): SampleReading {
  const settings = new Settings(known);
  const isApp = ([, service]: Service) => {
    const ref = parseImageRef(settings.fill(service.image));
    return ref !== undefined && isSameImage(ref, image);
  };
  const [app, ...more] = services.filter(isApp);
  if (!app) return { state: 'other_image' };
  if (more.length > 0) return { state: 'unclear_program' };
  settings.missing.clear();
  const wishes = new Wishes();
  judgeTop(top, settings.fill, wishes);
  judgeFields(app[1], settings.fill, wishes);
  const others = services.filter((service) => service !== app);
  const answers = answersOf(app[1], others, settings, wishes);
  const { leftOut, refused } = wishes;
  if (refused.length > 0) return { state: 'refused', why: refused };
  const needsSettings = [...settings.missing].filter(isSettingName);
  return { state: leftOut.length > 0 ? 'partly' : 'read', answers, needsSettings, leftOut };
}

/** One command says nothing of a database or a helper beside it. */
function readRun(text: string, image: ImageRef): SampleReading {
  const wishes = new Wishes();
  const services = runServices(text, wishes);
  if (wishes.refused.length > 0) return { state: 'refused', why: wishes.refused };
  if (services.length === 0) return { state: 'none' };
  const own = services.filter((service) => {
    const ref = parseImageRef(textOf(service.image));
    return ref !== undefined && isSameImage(ref, image);
  });
  const readings = own.map((app) => readServices({ services: [['app', app]], top: {} }, image, {}));
  const without = readings.find((reading) => !('answers' in reading));
  if (without) return without;
  const read = readings.filter((reading) => 'answers' in reading);
  const [first] = read;
  if (!first) return { state: 'other_image' };
  // The first line answers, and what any of them wants is told.
  const leftOut = [...new Set(read.flatMap((reading) => reading.leftOut))].sort(byName);
  const needsSettings = [...new Set(read.flatMap((reading) => reading.needsSettings))];
  const { data, ports, secretNames, version } = first.answers;
  const answers = { data, ports, secretNames, ...(version ? { version } : {}) };
  return { state: leftOut.length > 0 ? 'partly' : 'read', answers, needsSettings, leftOut };
}

/**
 * Reads the text of a compose file, or of a README with one or with a `docker run` line, for the image that was looked up,
 * with the maker's settings beside it.
 */
export function readSample(
  text: string,
  { image, settings = '' }: { image: ImageRef; settings?: string }
): SampleReading {
  const file = composeOf(text);
  if (file === UNREADABLE) return { state: 'none' };
  return file ? readServices(file, image, settingsOf(settings)) : readRun(text, image);
}
