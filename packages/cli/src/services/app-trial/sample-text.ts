/** The compose file or the `docker run` lines in the text of a project, parsed and never run. */
import { parse } from 'yaml';
import { Wishes } from './sample-forms.js';

export interface Json {
  [field: string]: unknown;
}

export const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** No sample of a maker comes near these, and the time to parse YAML grows faster than its length. */
const MAX_TEXT = 32 * 1024;
const MAX_LINES = 1000;
const MAX_ALIASES = 50;
export const isShort = (text: string): boolean =>
  text.length <= MAX_TEXT && text.split('\n', MAX_LINES + 1).length <= MAX_LINES;

const FENCED = /```ya?ml[^\n]*\n([\s\S]*?)```/g;
/** Blanks of one line only: over line ends the time would grow with the square of a text. */
const HAS_SERVICES = /^[ \t]*services:/m;
/** `%YAML 1.1` gives the same words another meaning. */
const DIRECTIVE = /^%/m;

/** A text that speaks of services and cannot be read answers nothing, also not by a harmless line behind it. */
export const UNREADABLE = 'unreadable';

/** The pieces of a README that hold a compose file, or the whole text when it is one. */
function composeTexts(text: string): string[] {
  const fenced = [...text.matchAll(FENCED)].map((hit) => hit[1]);
  const pieces = text.includes('```') ? fenced : [text];
  return pieces.filter((piece) => HAS_SERVICES.test(piece));
}

export interface ComposeFile {
  services: [name: string, service: Json][];
  /** The other fields at the top of the file. */
  top: Json;
}

function composeFile(text: string): ComposeFile | typeof UNREADABLE | undefined {
  if (DIRECTIVE.test(text)) return UNREADABLE;
  try {
    const file: unknown = parse(text, {
      maxAliasCount: MAX_ALIASES,
      merge: true,
      logLevel: 'error',
    });
    if (!isObject(file)) return UNREADABLE;
    if (!isObject(file.services)) return undefined;
    const top = Object.fromEntries(Object.entries(file).filter(([field]) => field !== 'services'));
    const services = Object.entries(file.services).filter((entry): entry is [string, Json] =>
      isObject(entry[1])
    );
    return services.some(([, { image }]) => image) ? { services, top } : undefined;
  } catch {
    return UNREADABLE;
  }
}

/** The first whole compose file of a text: a page shows pieces too, and a piece names no image. */
export function composeOf(text: string): ComposeFile | typeof UNREADABLE | undefined {
  if (!isShort(text)) return UNREADABLE;
  for (const piece of composeTexts(text)) {
    const file = composeFile(piece);
    if (file) return file;
  }
  return undefined;
}

const RUN = /(?:^|[$#`>]\s*|sudo\s+)docker (?:container )?run\s([^\n`]*)/gm;
const MAX_LINE = 4000;
const ALONE = new Set(
  `-d --detach -it -i -t -ti --rm --init --interactive --tty --read-only --no-healthcheck --sig-proxy
  --disable-content-trust -q --quiet`.split(/\s+/)
);
/** Options with a value that says nothing about our questions. */
const IGNORED = new Set(
  `--name --restart --hostname -h --memory -m --memory-swap --memory-reservation --cpus --shm-size --pull --platform --label
  -l --log-opt --log-driver --stop-timeout --stop-signal --health-cmd --health-interval --health-retries --health-timeout
  --health-start-period --network-alias --ip --ip6 --add-host --dns --expose --pids-limit --tmpfs`.split(
    /\s+/
  )
);
/** Options as the fields that compose has for them, so that both are judged by one rule. */
const FIELDS: Readonly<Record<string, string>> = {
  ...{ '-p': 'ports', '--publish': 'ports', '-v': 'volumes', '--volume': 'volumes' },
  ...{
    '-e': 'environment',
    '--env': 'environment',
    '--mount': 'volumes',
    '--env-file': 'env_file',
  },
  ...{ '--network': 'network_mode', '--net': 'network_mode', '--pid': 'pid', '--ipc': 'ipc' },
  ...{ '--device': 'devices', '--gpus': 'gpus', '--cap-add': 'cap_add', '--user': 'user' },
  ...{ '-u': 'user', '--entrypoint': 'entrypoint', '--security-opt': 'security_opt' },
  ...{ '--sysctl': 'sysctls', '--ulimit': 'ulimits', '--group-add': 'group_add', '--uts': 'uts' },
  ...{ '--userns': 'userns_mode', '--volumes-from': 'volumes_from', '--cap-drop': 'cap_drop' },
};
const SINGLE = new Set(['network_mode', 'pid', 'ipc', 'uts', 'userns_mode']);

/** The words of a command line; undefined for an open quote and for a line without end. Nothing in it is replaced or run. */
function wordsOf(line: string): string[] | undefined {
  if (line.length > MAX_LINE) return undefined;
  const words = line.match(/(?:[^\s"']|"[^"]*"|'[^']*')+/g) ?? [];
  const plain = words.map((word) => word.replaceAll(/"([^"]*)"|'([^']*)'/g, '$1$2'));
  return /["']/.test(line.replaceAll(/"[^"]*"|'[^']*'/g, '')) ? undefined : plain;
}

function mountOf(value: string): Json {
  const parts = Object.fromEntries(value.split(',').map((part) => part.split('=', 2)));
  return {
    type: parts.type,
    source: parts.source ?? parts.src,
    target: parts.target ?? parts.destination ?? parts.dst,
    read_only: 'readonly' in parts || 'ro' in parts,
  };
}

/** An option in its three spellings: `-p 80:80`, `-p80:80` and `--publish=80:80`. */
function optionOf(word: string): { flag: string; value?: string } {
  const joined = /^(-[pveu])(.+)$/.exec(word);
  if (joined) return { flag: joined[1], value: joined[2] };
  const at = word.indexOf('=');
  return at === -1 ? { flag: word } : { flag: word.slice(0, at), value: word.slice(at + 1) };
}

function setField(service: Json, flag: string, value: string): void {
  const field = FIELDS[flag];
  if (SINGLE.has(field)) service[field] = value;
  else service[field] = [...listOf(service[field]), flag === '--mount' ? mountOf(value) : value];
}

/** Takes one option from the front of `words` into `service`; false for one that is not known. */
function takeOption(words: string[], service: Json): boolean {
  const { flag, value: joined } = optionOf(words.shift() ?? '');
  if (flag === '--privileged') service.privileged = joined !== 'false';
  if (flag === '--privileged' || ALONE.has(flag)) return true;
  if (!FIELDS[flag] && !IGNORED.has(flag)) return false;
  const value = joined ?? words.shift() ?? '';
  if (FIELDS[flag]) setField(service, flag, value);
  return true;
}

/** Takes all options; false at one that is not known, since what follows it could be anything. */
function takeOptions(words: string[], service: Json): boolean {
  while (words[0]?.startsWith('-')) if (!takeOption(words, service)) return false;
  return true;
}

/** Every `docker run` line of a text as a service, up to the first one that cannot be read; that one refuses the text. */
export function runServices(text: string, wishes: Wishes): Json[] {
  if (!isShort(text)) return [];
  const services: Json[] = [];
  for (const [, line] of text.replaceAll(/\\[ \t]*\n[ \t]*/g, ' ').matchAll(RUN)) {
    const words = wordsOf(line);
    const service: Json = {};
    if (!words || !takeOptions(words, service)) {
      wishes.refuse('unknown_option');
      return services;
    }
    const [image, ...command] = words;
    if (image) services.push({ ...service, image, ...(command.length > 0 ? { command } : {}) });
  }
  return services;
}
