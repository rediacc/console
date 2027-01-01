/**
 * The closed list: every field of a maker's file that is understood here, each with the only forms it may have. A field that
 * does not stand here, or has another form, is not understood, and then the whole file answers nothing. So a new way to
 * write something dangerous needs no rule of its own. Whoever adds a field says with it what the person has to be told.
 */
import type { SampleLeftOut, SampleUnclear } from '@rediacc/shared/app-summary';
import { holdsData, type Notes, pathOf, portOf, scalarOf } from './sample-forms.js';
import { isObject, type Json } from './sample-text.js';

/** Fills the variables of a value; undefined for a value that is no single text. */
export type Fill = (value: unknown) => string | undefined;
export interface Place {
  /** Set for a command: its volumes belong to the whole machine, and those of a file to the file alone. */
  commandOf?: string;
  fill: Fill;
  notes: Notes;
}
/** Whether a value has a form that is understood; what the app will not get of it goes to the notes. */
type Known = (value: unknown, place: Place) => boolean;
type Fields = Readonly<Record<string, Known>>;

const MAX_ENTRIES = 100;
/** Stands for a value that is no single text; no form of the list takes it. */
const NO_TEXT = '\u0000';

const like =
  (form: RegExp): Known =>
  (value, { fill }) =>
    form.test(fill(value) ?? NO_TEXT);
const isYesNo: Known = (value) =>
  typeof value === 'boolean' || value === 'true' || value === 'false';
const listOf =
  (one: Known): Known =>
  (value, place) =>
    Array.isArray(value) &&
    value.length <= MAX_ENTRIES &&
    value.every((entry: unknown) => one(entry, place));
const anyOf =
  (...forms: Known[]): Known =>
  (value, place) =>
    forms.some((form) => form(value, place));
const isNothing: Known = (value) => value === null || value === undefined;
/** A group with these fields and no other. */
const groupOf =
  (fields: Fields): Known =>
  (value, place) =>
    isObject(value) &&
    Object.entries(value).every(
      ([field, own]) => Object.hasOwn(fields, field) && fields[field](own, place)
    );
/** Names of the maker's own, each with a value of one form. */
const namesWith =
  (name: RegExp, one: Known): Known =>
  (value, place) =>
    isObject(value) &&
    Object.keys(value).length <= MAX_ENTRIES &&
    Object.entries(value).every(([key, own]) => name.test(key) && one(own, place));

const NAME = /^[A-Za-z0-9][\w.-]{0,99}$/;
const TEXT = /^[^\0\n]{0,1000}$/;
const TIME = /^\d{1,6}(?:ms|s|m|h)?(?:\d{1,2}(?:s|m))?$/;
const SIZE = /^\d{1,12}(?:\.\d{1,2})?\s?(?:[bkmg]b?)?$/i;
const NUMBER = /^\d{1,6}(?:\.\d{1,3})?$/;
const SETTING = /^[A-Za-z_][\w.-]{0,99}$/;
/** A file of settings beside the maker's file: no step back, no folder of the machine, no hidden folder. */
const FILE_BESIDE = /^(?!.*\.\.)(?:\.\/)?(?:[A-Za-z0-9_][\w-]*\/)?[\w.-]*env[\w.-]*$/;

const texts = anyOf(listOf(like(TEXT)), like(/^[^\0]{0,4000}$/));

/** Noted as a command of its own: what it does is not judged, and the app does not get it. */
const command: Known = (value, place) => {
  place.notes.leaveOut('command');
  return texts(value, place) || isNothing(value, place);
};
const user: Known = (value, place) => {
  place.notes.leaveOut('user');
  return like(/^[\w-]{1,32}(?::[\w-]{1,32})?$/)(value, place);
};

const CLOCK = /^\/etc\/(?:localtime|timezone)$/;
/** A folder beside the maker's file, and a folder below the places that stand in a sample for a folder of the person. */
const OWN_PLACE =
  /^(?=.{1,100}$)(?:\.\/?|\.(?:\/[A-Za-z0-9_][\w.-]*)+\/?|\/(?:path|your|srv|opt|mnt|docker|share|volume\d?|[\w-]*data)(?:\/[A-Za-z0-9_][\w.-]+)+\/?|\/[\w-]*data\/?)$/;
const MODES = new Set(['', 'rw', 'ro', 'z', 'Z']);
const SOCKET = /\.sock(?:\W|$)/;

interface Mount {
  source: string;
  target: string;
  isReadOnly: boolean;
}

/** `source:target:mode`, or the target alone. */
function shortMount(text: string): Mount | undefined {
  const [source, target, mode = '', ...more] = text.split(':');
  if (more.length > 0 || !MODES.has(mode)) return undefined;
  return target === undefined
    ? { source: '', target: source, isReadOnly: false }
    : { source: source || NO_TEXT, target, isReadOnly: mode === 'ro' };
}

const LONG_MOUNT = new Set(['type', 'source', 'target', 'read_only']);
function longMount(mount: Json, fill: Fill): Mount | undefined {
  const isReadOnly = mount.read_only ?? false;
  const isKnown =
    Object.keys(mount).every((field) => LONG_MOUNT.has(field)) &&
    ['volume', 'bind'].includes(fill(mount.type) ?? '') &&
    typeof isReadOnly === 'boolean';
  if (!isKnown) return undefined;
  return {
    source: fill(mount.source) ?? NO_TEXT,
    target: fill(mount.target) ?? '',
    isReadOnly,
  };
}

/** What a mount keeps in the container, or the word for what is not understood of it. Neither: it keeps nothing. */
interface Kept {
  folder?: string;
  unclear?: SampleUnclear;
}

/** A name of a volume, or a new one without a name. */
const isOwnVolume = (source: string): boolean => source === '' || NAME.test(source);

function judgeMount(mount: Mount, { notes, commandOf }: Place): Kept {
  const { source, isReadOnly } = mount;
  if (CLOCK.test(source) && isReadOnly) {
    notes.leaveOut('host_time');
    return {};
  }
  if (!isOwnVolume(source) && !OWN_PLACE.test(source)) return { unclear: 'host_folder' };
  const isOthers = commandOf !== undefined && !source.toLowerCase().includes(commandOf);
  if (!isOwnVolume(source) || isReadOnly || (isOthers && source !== '')) notes.shareFolder(source);
  return keptFolder(mount, notes);
}

/** The app gets a folder of its own there, and what lies there on the machine it does not get. */
function keptFolder({ target, isReadOnly }: Mount, notes: Notes): Kept {
  const isData = holdsData(target);
  if (!isData) notes.leaveOut('system_folder');
  return isData && !isReadOnly ? { folder: target } : {};
}

export function keptBy(value: unknown, place: Place): Kept {
  const mount = isObject(value)
    ? longMount(value, place.fill)
    : shortMount(place.fill(value) ?? '');
  const target = mount && pathOf(mount.target);
  if (SOCKET.test(`${JSON.stringify(value)} ${mount?.source}`)) return { unclear: 'docker_socket' };
  return mount && target ? judgeMount({ ...mount, target }, place) : { unclear: 'volume' };
}

const volume: Known = (value, place) => {
  const { unclear } = keptBy(value, place);
  if (unclear) place.notes.unclear(unclear);
  return unclear === undefined;
};

/** The setting of one line of `environment`; undefined for a value that is no single text. */
export function settingOf(line: unknown): [name: string, value: string | undefined] | undefined {
  const text = scalarOf(line);
  if (text === undefined) return undefined;
  const at = text.indexOf('=');
  return at === -1 ? [text, undefined] : [text.slice(0, at), text.slice(at + 1)];
}
const setting: Known = (line, place) => {
  const [name, value] = settingOf(line) ?? [''];
  return SETTING.test(name) && (value === undefined || place.fill(value) !== undefined);
};
const environment = anyOf(
  listOf(setting),
  namesWith(
    SETTING,
    anyOf(isNothing, (value, { fill }) => fill(value) !== undefined)
  )
);

/** Any image, also one of a registry that the search does not read. An unfilled version leaves no such name. */
const IMAGE =
  /^(?=.{1,300}$)[a-z0-9][a-z0-9.-]*(?::\d{1,5}(?=\/))?(?:\/[a-z0-9][a-z0-9._-]*)*(?::\w[\w.-]{0,127})?(?:@sha256:[a-f0-9]{64})?$/;

/** Understood, not given to the app, and told: `form` with a word of its own. */
const told =
  (what: SampleLeftOut, form: Known): Known =>
  (value, place) => {
    place.notes.leaveOut(what);
    return form(value, place);
  };
const resources = (form: RegExp): Known => told('resources', like(form));

/** The same field at a program of the file and at a command, so that both follow one rule. */
export const SERVICE: Fields = {
  image: like(IMAGE),
  container_name: like(NAME),
  hostname: like(NAME),
  restart: like(/^(?:no|false|always|unless-stopped|on-failure(?::\d{1,3})?)$/),
  ports: listOf((value, { fill }) => portOf(fill(value) ?? '') !== undefined),
  expose: listOf(like(/^\d{1,5}(?:\/(?:tcp|udp))?$/)),
  volumes: listOf(volume),
  environment,
  env_file: told('settings', anyOf(like(FILE_BESIDE), listOf(like(FILE_BESIDE)))),
  depends_on: anyOf(
    listOf(like(NAME)),
    namesWith(
      NAME,
      groupOf({
        condition: like(/^service_(?:started|healthy|completed_successfully)$/),
        restart: isYesNo,
        required: isYesNo,
      })
    )
  ),
  healthcheck: groupOf({
    test: texts,
    disable: isYesNo,
    retries: like(NUMBER),
    ...{ interval: like(TIME), timeout: like(TIME) },
    ...{ start_period: like(TIME), start_interval: like(TIME) },
  }),
  ...{ command, entrypoint: command, user },
  networks: anyOf(
    listOf(like(NAME)),
    namesWith(NAME, anyOf(isNothing, groupOf({ aliases: listOf(like(NAME)) })))
  ),
  labels: told('labels', anyOf(listOf(like(TEXT)), namesWith(/^[\w./-]{1,200}$/, like(TEXT)))),
  logging: groupOf({
    driver: like(/^(?:json-file|local)$/),
    options: namesWith(NAME, like(TEXT)),
  }),
  security_opt: listOf(like(/^no-new-privileges(?::true)?$/)),
  cap_drop: listOf(like(/^[A-Za-z_]{1,40}$/)),
  tmpfs: anyOf(like(/^\/[\w./-]{1,100}$/), listOf(like(/^\/[\w./-]{1,100}$/))),
  privileged: (value) => value === false,
  ...{ init: isYesNo, tty: isYesNo, stdin_open: isYesNo, read_only: isYesNo },
  ...{ mem_limit: resources(SIZE), mem_reservation: resources(SIZE), shm_size: resources(SIZE) },
  ...{
    cpus: resources(NUMBER),
    stop_grace_period: like(TIME),
    stop_signal: like(/^SIG[A-Z]{2,8}$/),
  },
  platform: like(/^linux\/[a-z0-9]{1,10}(?:\/v\d)?$/),
  pull_policy: like(/^(?:always|missing|if_not_present|never)$/),
};

/** A name that is the machine's own network, or none at all. */
const OWN_NETWORK = /^(?!(?:host|none)$)[A-Za-z0-9][\w.-]{0,99}$/;
/** The fields at the top of a file beside the services. */
export const TOP: Fields = {
  name: like(NAME),
  version: like(/^[\d.]{1,10}$/),
  volumes: namesWith(NAME, anyOf(isNothing, groupOf({ driver: like(/^local$/) }))),
  networks: namesWith(
    OWN_NETWORK,
    anyOf(isNothing, groupOf({ driver: like(/^bridge$/), internal: isYesNo }))
  ),
};

/** The word for what was not understood, where one says more than "a setting that we do not know". */
const WHY: Readonly<Record<string, SampleUnclear>> = {
  ...{ privileged: 'privileged', pid: 'privileged', ipc: 'privileged', uts: 'privileged' },
  ...{ userns_mode: 'privileged', cgroup: 'privileged', use_api_socket: 'docker_socket' },
  ...{ network_mode: 'network', networks: 'network', extra_hosts: 'network' },
  ...{ cap_add: 'extra_rights', security_opt: 'extra_rights', sysctls: 'extra_rights' },
  ...{ ulimits: 'extra_rights', group_add: 'extra_rights', cgroup_parent: 'extra_rights' },
  ...{ devices: 'device', gpus: 'device', device_cgroup_rules: 'device', runtime: 'device' },
  ...{ deploy: 'device', secrets: 'other_file', configs: 'other_file', env_file: 'other_file' },
  ...{ extends: 'other_file', include: 'other_file', build: 'other_file' },
  image: 'image_name',
  ...{ volumes_from: 'volume', volumes: 'volume', ports: 'port' },
};

/** Whether the word of a field says that the machine's own network or everything of it is asked for. */
function whyNot(field: string, value: unknown, { fill }: Place): SampleUnclear {
  if (field === 'network_mode' && fill(value) === 'host') return 'host_network';
  return Object.hasOwn(WHY, field) ? WHY[field] : 'unknown_setting';
}

/** Goes through all fields; each one that is not understood is noted with its word. */
export function understand(fields: Json, known: Fields, place: Place): void {
  for (const [field, value] of Object.entries(fields)) {
    const before = place.notes.why.length;
    // A field without a value is one that is not set.
    if (Object.hasOwn(known, field) && (value === null || known[field](value, place))) continue;
    // A volume has said by itself already what is wrong with it.
    if (place.notes.why.length === before) place.notes.unclear(whyNot(field, value, place));
  }
}

const ALONE = new Set('-d --detach -i -t -it -ti -dit -itd --rm --init'.split(' '));
interface Option {
  field: string;
  isList?: true;
}
/** The options of `docker run` that are understood, each as the field that a compose file has for it. */
const OPTIONS: Readonly<Record<string, Option>> = {
  ...{ '-p': { field: 'ports', isList: true }, '--publish': { field: 'ports', isList: true } },
  ...{ '-v': { field: 'volumes', isList: true }, '--volume': { field: 'volumes', isList: true } },
  ...{
    '-e': { field: 'environment', isList: true },
    '--env': { field: 'environment', isList: true },
  },
  ...{
    '--env-file': { field: 'env_file', isList: true },
    '--network': { field: 'networks', isList: true },
  },
  ...{ '--name': { field: 'container_name' }, '--restart': { field: 'restart' } },
  ...{ '-h': { field: 'hostname' }, '--hostname': { field: 'hostname' }, '-u': { field: 'user' } },
  ...{
    '--user': { field: 'user' },
    '--platform': { field: 'platform' },
    '-m': { field: 'mem_limit' },
  },
  ...{
    '--memory': { field: 'mem_limit' },
    '--cpus': { field: 'cpus' },
    '--shm-size': { field: 'shm_size' },
  },
};
/** Options that are not understood and deserve their own word. */
const WHY_OPTION: Readonly<Record<string, SampleUnclear>> = {
  ...{ '--privileged': 'privileged', '--pid': 'privileged', '--ipc': 'privileged' },
  ...{ '--cap-add': 'extra_rights', '--security-opt': 'extra_rights', '--device': 'device' },
  ...{ '--gpus': 'device', '--mount': 'volume', '--net': 'network' },
};

/** One option from the front of `words` with its value, or the word for one that is not understood. */
function takeOption(words: string[]): { option: Option; value: string } | SampleUnclear {
  const [flag, ...joined] = (words.shift() ?? '').split('=');
  const isJoined = joined.length > 0;
  const value = isJoined ? joined.join('=') : words.shift();
  const option = Object.hasOwn(OPTIONS, flag) ? OPTIONS[flag] : undefined;
  if (option && value !== undefined && (!isJoined || flag.startsWith('--'))) {
    return { option, value };
  }
  return Object.hasOwn(WHY_OPTION, flag) ? WHY_OPTION[flag] : 'command_line';
}

/** Puts an option into the field that a compose file has for it; one that can stand there once may not come twice. */
function setOption(service: Json, { field, isList }: Option, value: string, notes: Notes): void {
  if (field === 'networks' && !OWN_NETWORK.test(value)) {
    notes.unclear(/\bhost\b/.test(value) ? 'host_network' : 'network');
  }
  if (!isList && field in service) notes.unclear('command_line');
  const before = Array.isArray(service[field]) ? service[field] : [];
  service[field] = isList ? [...before, value] : value;
}

/** The words behind `docker run` as the fields of a program; undefined when an option is not understood. */
export function serviceOf(words: readonly string[], notes: Notes): Json | undefined {
  const service: Json = {};
  const rest = [...words];
  while (rest[0]?.startsWith('-')) {
    if (ALONE.has(rest[0])) {
      rest.shift();
      continue;
    }
    const taken = takeOption(rest);
    if (typeof taken === 'string') {
      notes.unclear(taken);
      return undefined;
    }
    setOption(service, taken.option, taken.value, notes);
  }
  const [image, ...command] = rest;
  if (image === undefined) return undefined;
  return { ...service, image, ...(command.length > 0 ? { command } : {}) };
}
