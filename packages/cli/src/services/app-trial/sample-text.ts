/** The compose files and `docker run` lines in the text of a project, as services. The text is parsed and never run. */
import { parse } from 'yaml';

export interface Json {
  [field: string]: unknown;
}

export const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

const MAX_TEXT = 128 * 1024;
const MAX_ALIASES = 50;
const MAX_LINE = 4000;
const FENCED = /```ya?ml[^\n]*\n([\s\S]*?)```/g;
/** Blanks of one line only: over line ends the time would grow with the square of a text. */
const HAS_SERVICES = /^[ \t]*services:/m;

/** The pieces of a README that hold a compose file, or the whole text when it is one. */
function composeTexts(text: string): string[] {
  const fenced = [...text.matchAll(FENCED)].map((hit) => hit[1]);
  const pieces = text.includes('```') ? fenced : [text];
  return pieces.filter((piece) => HAS_SERVICES.test(piece));
}

function servicesIn(text: string): Record<string, Json> | undefined {
  try {
    const file: unknown = parse(text, {
      maxAliasCount: MAX_ALIASES,
      merge: true,
      logLevel: 'error',
    });
    if (!isObject(file) || !isObject(file.services)) return undefined;
    const services = Object.entries(file.services).filter((entry): entry is [string, Json] =>
      isObject(entry[1])
    );
    return services.some(([, { image, build }]) => image || build)
      ? Object.fromEntries(services)
      : undefined;
  } catch {
    return undefined;
  }
}

/** The first whole compose file of a text: a page shows pieces too, and a piece names no image. */
export function composeServices(text: string): Record<string, Json> | undefined {
  if (text.length > MAX_TEXT) return undefined;
  for (const piece of composeTexts(text)) {
    const services = servicesIn(piece);
    if (services) return services;
  }
  return undefined;
}

const RUN = /(?:^|[$#`>]\s*|sudo\s+)docker (?:container )?run\s([^\n`]*)/gm;
const ALONE = new Set([
  '-d',
  '--detach',
  '-it',
  '-i',
  '-t',
  '-ti',
  '--rm',
  '--init',
  '--interactive',
  '--tty',
]);
/** Options with a value that says nothing about our questions. */
const IGNORED = new Set([
  ...['--name', '--restart', '--network', '--net', '--hostname', '-h', '--memory', '-m'],
  ...['--pull', '--label', '-l', '--log-opt', '--stop-timeout'],
]);
const FIELDS: Readonly<Record<string, 'ports' | 'volumes' | 'environment' | 'mount'>> = {
  '-p': 'ports',
  '--publish': 'ports',
  '-v': 'volumes',
  '--volume': 'volumes',
  '-e': 'environment',
  '--env': 'environment',
  '--mount': 'mount',
};

/** The words of a command line; undefined for an open quote and for a line without end. Nothing in it is replaced or run. */
function wordsOf(line: string): string[] | undefined {
  if (line.length > MAX_LINE) return undefined;
  const words = line.match(/(?:[^\s"']|"[^"]*"|'[^']*')+/g) ?? [];
  const plain = words.map((word) => word.replaceAll(/"([^"]*)"|'([^']*)'/g, '$1$2'));
  return /["']/.test(line.replaceAll(/"[^"]*"|'[^']*'/g, '')) ? undefined : plain;
}

function mountOf(value: string): string {
  const parts = new Map(value.split(',').map((part) => part.split('=', 2) as [string, string]));
  const pick = (...names: string[]) => names.map((name) => parts.get(name)).find(Boolean) ?? '';
  const mode = parts.has('readonly') ? ':ro' : '';
  return `${pick('source', 'src')}:${pick('target', 'destination', 'dst')}${mode}`;
}

interface RunLine {
  service: Json;
  unknown: string[];
}

/** An option in its three spellings: `-p 80:80`, `-p80:80` and `--publish=80:80`. */
function optionOf(word: string): { flag: string; value?: string } {
  const joined = /^(-[pve])(.+)$/.exec(word);
  if (joined) return { flag: joined[1], value: joined[2] };
  const at = word.indexOf('=');
  return at === -1 ? { flag: word } : { flag: word.slice(0, at), value: word.slice(at + 1) };
}

/** Takes one option with its value from the front of `words`, and answers its name when it is not known. */
function takeOption(words: string[], service: Record<string, string[]>): string | undefined {
  const { flag, value: joined } = optionOf(words.shift() ?? '');
  if (ALONE.has(flag)) return undefined;
  const value = joined ?? words.shift() ?? '';
  const field = FIELDS[flag];
  if (field === 'mount') service.volumes.push(mountOf(value));
  else if (field) service[field].push(value);
  return field || IGNORED.has(flag) ? undefined : flag;
}

function runLine(line: string): RunLine | undefined {
  const words = wordsOf(line);
  if (!words) return undefined;
  const service = { ports: [], volumes: [], environment: [] };
  const unknown: string[] = [];
  while (words[0]?.startsWith('-')) {
    const flag = takeOption(words, service);
    if (flag) unknown.push(flag);
  }
  return words[0] ? { service: { ...service, image: words[0] }, unknown } : undefined;
}

/** The first whole `docker run` line of a text. */
export function runService(text: string): RunLine | undefined {
  if (text.length > MAX_TEXT) return undefined;
  const lines = text.replaceAll(/\\\s*\n\s*/g, ' ').matchAll(RUN);
  for (const [, line] of lines) {
    const read = runLine(line);
    if (read) return read;
  }
  return undefined;
}
