/**
 * What a maker's own sample file answers of the fixed questions about an app (PLAN-unknown-apps.md, Design 8). A file answers
 * only when every part of it that starts a program is understood whole, by the closed list of sample-known.ts; else it says
 * by a fixed word what was not. The image is the one that was looked up before. What comes out has one of our own forms; the
 * text itself goes to nobody, to a model least of all.
 */
import { type ImageRef, isSameImage, parseImageRef } from '@rediacc/shared/app-lookup';
import type { SampleLeftOut, SampleUnclear } from '@rediacc/shared/app-summary';
import { isSettingName, Notes, portOf, scalarOf } from './sample-forms.js';
import {
  keptBy,
  type Place,
  SERVICE,
  serviceOf,
  settingOf,
  TOP,
  understand,
} from './sample-known.js';
import { type StartSettings, startNames, startSettings } from './sample-start.js';
import {
  commandsIn,
  composeTexts,
  isObject,
  isReadable,
  type Json,
  wordsOf,
  yamlOf,
} from './sample-text.js';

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
  /** What else the app needs to start beside its database. */
  start?: StartSettings;
  /** Settings of the app that hold a password or a key, by name alone. */
  secretNames: string[];
  /** The version of the image that the file is for, when it names one. */
  version?: string;
  /** The image as the file names it, without version. */
  image: string;
  /** Names of images beside the app that it does not get. */
  otherPrograms: string[];
  /** Folders of the machine and storage of others that it wants to share. */
  hostFolders: string[];
}

export type SampleReading =
  /** `partly`: the app does not get all of it, or it is a page: prose has no form that could be understood whole. */
  | {
      state: 'read' | 'partly';
      answers: SampleAnswers;
      needsSettings: string[];
      leftOut: SampleLeftOut[];
    }
  /** Something in the text is not understood, so nothing of it is used and no other file may stand in for it. */
  | { state: 'unclear'; why: SampleUnclear[] }
  /** Understood, and it starts another image. */
  | { state: 'other_image' }
  /** The text starts no program at all. */
  | { state: 'none' };

/** The settings of the maker's example, `NAME=value` a line. */
export function settingsOf(text: string): Record<string, string> {
  if (!isReadable(text)) return {};
  const lines = text.matchAll(/^[ \t]*(?:export[ \t]+)?([A-Za-z_]\w*)=(.*)$/gm);
  const bare = (value: string) =>
    /^(?:"(.*)"|'(.*)')$/
      .exec(value)
      ?.slice(1)
      .find((inner) => inner !== undefined) ?? value;
  return Object.fromEntries([...lines].map(([, name, value]) => [name, bare(value.trim())]));
}

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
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

  /** The filled value; undefined for what is no single text and for one that grows beyond every use. */
  readonly fill = (value: unknown): string | undefined => {
    const text = scalarOf(value);
    try {
      return text === undefined ? undefined : this.filled(text);
    } catch (error) {
      if (error instanceof TooLong) return undefined;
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

  /** Every name that a program sets, one of an odd form too. */
  namesOf({ environment }: Json): string[] {
    if (isObject(environment)) return Object.keys(environment);
    return listOf(environment).map((line) => settingOf(line)?.[0] ?? '');
  }

  /** The settings of a program with plain names; `- NAME` alone hands the value of the file beside it on. */
  environment({ environment, env_file }: Json): Record<string, string> {
    const pairs = isObject(environment)
      ? Object.entries(environment)
      : listOf(environment).map((line): [string, unknown] => {
          const [name, value] = settingOf(line) ?? [''];
          return [name, value ?? this.known[name]];
        });
    const own = pairs.map(([name, value]): [string, string] => [name, this.fill(value) ?? '']);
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

/** The name of an image without version and digest. */
const plainImage = (image: string): string => image.replace(/@.*$/, '').replace(/:[^/:]*$/, '');

/** The kind of a program beside the app, by the exact last name of its image; undefined for every other program. */
function kindOf(image: string): Database | 'redis' | undefined {
  const last = plainImage(image).split('/').at(-1) ?? '';
  if (REDIS.has(last)) return 'redis';
  return Object.hasOwn(DATABASES, last) ? DATABASES[last] : undefined;
}

const isKept = (value: string | undefined): value is string => value !== undefined;

/** A name whose last word means a secret, and that is no switch such as `ALLOW_EMPTY_PASSWORD`. */
const SECRET = new Set('pass password passwd passphrase secret token key'.split(' '));
const NO_SECRET = new Set(
  'allow disable enable skip no empty require use min max public license licence'.split(' ')
);
function isSecret([name, value]: [string, string]): boolean {
  const words = name
    .replaceAll(/([a-z])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/_+/);
  const isSwitch = /^(?:true|false|yes|no|on|off|0|1)$/i.test(value);
  return SECRET.has(words.at(-1) ?? '') && !words.some((word) => NO_SECRET.has(word)) && !isSwitch;
}

/** What stands beside the app: databases and helpers of a known kind, which our own code sets up from images of ours. */
function besideOf(others: readonly Service[], { fill }: Place) {
  const databases: [string, Json, Database][] = [];
  const helpers: string[] = [];
  const programs: string[] = [];
  for (const [name, service] of others) {
    const image = fill(service.image) ?? '';
    const kind = kindOf(image);
    if (kind === 'redis') helpers.push(name);
    else if (kind) databases.push([name, service, kind]);
    else programs.push(plainImage(image));
  }
  return { databases, helpers, programs };
}

/** The app's settings for its database, and what else it needs to start beside it. */
function databaseSettings(
  environment: Record<string, string>,
  databases: readonly [string, Json, Database][],
  beside: string[],
  settings: Settings
): { names?: Names; start: StartSettings } {
  const [database] = databases;
  if (!database) return { start: {} };
  const [host, service, kind] = database;
  const names = databaseNames(environment, settings.environment(service), host);
  if (!names) return { start: startSettings(environment, kind) };
  const line = names.db_host === names.db_name ? names.db_host : undefined;
  return {
    names: { ...names, ...addressName(environment, names, beside) },
    start: startSettings(environment, kind, line),
  };
}

function answersOf(
  app: Json,
  others: readonly Service[],
  settings: Settings,
  place: Place
): SampleAnswers {
  const { notes } = place;
  const { databases, helpers, programs } = besideOf(others, place);
  const environment = settings.environment(app);
  const beside = [...databases.map(([name]) => name), ...helpers];
  const kinds = [...new Set(databases.map(([, , kind]) => kind))];
  const { names, start } = databaseSettings(environment, databases, beside, settings);
  const secretNames = Object.entries(environment)
    .filter(isSecret)
    .map(([name]) => name);
  const given = new Set([...secretNames, ...Object.values(names ?? {}), ...startNames(start)]);
  if (!settings.namesOf(app).every((name) => given.has(name))) notes.leaveOut('settings');
  const version = parseImageRef(settings.fill(app.image) ?? '')?.tag;
  const folders = listOf(app.volumes).map((volume) => keptBy(volume, place).folder);
  const ports = listOf(app.ports).map((port) => portOf(settings.fill(port) ?? ''));
  return {
    database: kinds.length > 0 ? kinds : ['none'],
    helpers: helpers.length > 0 ? ['redis'] : [],
    data: [...new Set(folders.filter(isKept))],
    ports: [...new Set(ports.filter(isKept))],
    ...(names ? { names } : {}),
    ...(startNames(start).length > 0 ? { start } : {}),
    secretNames,
    ...(version ? { version } : {}),
    image: plainImage(settings.fill(app.image) ?? '').replace(/^docker\.io\//, ''),
    otherPrograms: [...new Set(programs)],
    hostFolders: notes.hostFolders,
  };
}

/** The programs of one compose file, or undefined when it is none that is understood; its other fields go to the notes. */
function servicesOf(text: string | undefined, place: Place): Service[] | undefined {
  const { services, ...top } = (text === undefined ? undefined : yamlOf(text)) ?? {};
  understand(top, TOP, place);
  if (!isObject(services)) {
    place.notes.unclear('text');
    return undefined;
  }
  // A program without fields has no image, and that is told as what is not understood.
  return Object.entries(services).map(([name, service]) => [
    name,
    isObject(service) ? service : {},
  ]);
}

/** One command says nothing of a database or a helper beside it. */
function commandService(rest: string | undefined, notes: Notes): Service[] | undefined {
  const words = rest === undefined ? undefined : wordsOf(rest);
  if (!words) {
    notes.unclear('command_line');
    return undefined;
  }
  // "Use `docker run` for that" names the command and starts nothing.
  if (words.length === 0) return undefined;
  const service = serviceOf(words, notes);
  if (!service && notes.why.length === 0) notes.unclear('command_line');
  return service && [['app', service]];
}

/** The programs of one part of the text, and those among them that are the app. */
interface Part {
  isFile: boolean;
  services: Service[];
  apps: Service[];
}

function partsOf(text: string, isPage: boolean, images: readonly ImageRef[], place: Place): Part[] {
  const isApp = ([, service]: Service) => {
    const ref = parseImageRef(place.fill(service.image) ?? '');
    return ref !== undefined && images.some((image) => isSameImage(ref, image));
  };
  const files = (isPage ? composeTexts(text) : [text]).map((one) => servicesOf(one, place));
  const commands = commandsIn(text).map(({ rest }) => commandService(rest, place.notes));
  const parts = [
    ...files.map((services) => ({ isFile: true, services })),
    ...commands.map((services) => ({ isFile: false, services })),
  ];
  return parts.flatMap(({ isFile, services }) =>
    services ? [{ isFile, services, apps: services.filter(isApp) }] : []
  );
}

const isLess = ({ otherPrograms, hostFolders }: SampleAnswers): boolean =>
  otherPrograms.length > 0 || hostFolders.length > 0;

/** What all parts together say: the first one about the app answers, and what any of them wants is told. */
function together(
  parts: readonly Part[],
  isPage: boolean,
  settings: Settings,
  place: Place
): SampleReading {
  const { notes } = place;
  const about = parts.filter(({ apps }) => apps.length > 0);
  if (about.some(({ apps }) => apps.length > 1)) notes.unclear('several_programs');
  if (notes.why.length > 0) return { state: 'unclear', why: notes.why };
  if (parts.length === 0) return { state: 'none' };
  const [first] = about;
  if (!first) return { state: 'other_image' };
  const [answers] = about.map(({ apps: [app], services }) =>
    answersOf(
      app[1],
      services.filter((service) => service !== app),
      settings,
      place
    )
  );
  const { leftOut } = notes;
  const { database, helpers, ...ofCommand } = answers;
  return {
    state: isPage || leftOut.length > 0 || isLess(answers) ? 'partly' : 'read',
    answers: first.isFile ? answers : ofCommand,
    needsSettings: [...settings.missing].filter(isSettingName),
    leftOut,
  };
}

/** Whether a file is a compose file itself, and no page that shows one. */
export const isPageName = (file: string): boolean => !/\.ya?ml$/i.test(file);

export interface SampleOf {
  image: ImageRef;
  /** The same app in the other registry, as the search named it. Makers write one of the two into their files. */
  also?: ImageRef;
  file: string;
  settings?: string;
}

/**
 * Reads a file of the makers for the image that was looked up, with their example of the settings beside it. A page can show
 * several files and commands; all of them have to be understood.
 */
export function readSample(
  text: string,
  { image, also, file, settings: beside = '' }: SampleOf
): SampleReading {
  if (!isReadable(text) || !isReadable(beside)) return { state: 'unclear', why: ['text'] };
  const isPage = isPageName(file);
  const settings = new Settings(settingsOf(beside));
  const notes = new Notes();
  const place = { fill: settings.fill, notes };
  const parts = partsOf(text, isPage, also ? [image, also] : [image], place);
  const appName = image.repository.split('/').at(-1);
  const judge = (part: Part, isApp: boolean) => {
    const own = part.isFile ? place : { ...place, commandOf: appName };
    for (const service of part.services.filter((one) => part.apps.includes(one) === isApp)) {
      understand('image' in service[1] ? service[1] : { ...service[1], image: '' }, SERVICE, own);
    }
  };
  for (const part of parts) judge(part, false);
  // What has no value counts for the app alone.
  settings.missing.clear();
  for (const part of parts) judge(part, true);
  return together(parts, isPage, settings, place);
}
