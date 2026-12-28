/**
 * The parts of a maker's text that say how a program is run: every compose file and every command that starts a container.
 * They are parsed and never run. Nothing here decides what is harmless; it only takes care that no part is passed over.
 */
import { parseAllDocuments } from 'yaml';

export interface Json {
  [field: string]: unknown;
}
export const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** No sample of a maker comes near these, and the time to parse YAML grows faster than its length. */
const MAX_TEXT = 32 * 1024;
const MAX_LINES = 1000;
const MAX_ALIASES = 50;
/** Signs that end a line for one reader of a file and not for another, and every other one that nobody sees. */
const UNSEEN = /(?![\t\n\r])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
/** A text of a common length, in which all readers see the same lines. */
export const isReadable = (text: string): boolean =>
  !UNSEEN.test(text) &&
  text.length <= MAX_TEXT &&
  text.split('\n', MAX_LINES + 1).length <= MAX_LINES;

/** Line ends of one kind, and a command over several lines as one. */
export const linesOf = (text: string): string[] =>
  text
    .replaceAll(/\r\n?/g, '\n')
    .replaceAll(/\\[ \t]*\n[ \t]*/g, ' ')
    .split('\n');

const FENCE = /^([ \t>]*)(`{3,}|~{3,})[ \t]*([^`\s]*)/;
const YAML_KIND = /^(?:ya?ml|compose|docker-?compose)\b/i;
/** Services in block form, in quotes and in the form of JSON. */
const SERVICES = /(?:^|[{,\s])["']?services["']?\s*:/;
const SERVICES_AT_START = /^[ \t>]*[{"']*services["']?[ \t]*:/;

interface Block {
  kind: string;
  lines: string[];
}

/** The code blocks of a page and the lines around them. A block without an end goes on to the end of the page. */
function blocksOf(lines: readonly string[]): { blocks: Block[]; around: string[] } {
  const blocks: Block[] = [];
  const around: string[] = [];
  let open: { lines: string[]; mark: string; indent: string } | undefined;
  for (const line of lines) {
    const [, indent = '', mark = '', kind = ''] = FENCE.exec(line) ?? [];
    if (open && mark.startsWith(open.mark) && kind === '') open = undefined;
    else if (open) open.lines.push(withoutIndent(line, open.indent));
    else if (mark) {
      open = { lines: [], mark, indent };
      blocks.push({ kind, lines: open.lines });
    } else around.push(line);
  }
  return { blocks, around };
}
/** A block in a list stands to the right with all its lines. */
const withoutIndent = (line: string, indent: string): string =>
  line.startsWith(indent) ? line.slice(indent.length) : line;

/** The compose files of a page as text, and undefined where services are named in a place that no compose file has. */
export function composeTexts(text: string): (string | undefined)[] {
  const lines = text.replaceAll(/\r\n?/g, '\n').split('\n');
  const { blocks, around } = blocksOf(lines);
  const found = blocks
    .map((block) => ({ kind: block.kind, body: block.lines.join('\n') }))
    .filter(({ kind, body }) => YAML_KIND.test(kind) || SERVICES.test(body))
    .map(({ body }) => body);
  return around.some((line) => SERVICES_AT_START.test(line)) ? [...found, undefined] : found;
}

/** One document without a tag, a directive or a doubled name; undefined for every other text. */
export function yamlOf(text: string): Json | undefined {
  if (/^%/m.test(text)) return undefined;
  try {
    const documents = parseAllDocuments(text, { merge: true, logLevel: 'error' });
    const [document, ...more] = Array.isArray(documents) ? documents : [];
    if (!document || more.length > 0) return undefined;
    if (document.errors.length > 0 || document.warnings.length > 0) return undefined;
    const file: unknown = document.toJS({ maxAliasCount: MAX_ALIASES });
    return isObject(file) ? file : undefined;
  } catch {
    return undefined;
  }
}

const ENGINES = new Set(['docker', 'podman', 'nerdctl']);
const STARTS = new Set(['run', 'create']);
/** What can stand before a command in a list, at a prompt and in a remark. */
const BEFORE = /^[ \t]*(?:(?:\d{1,3}[.)]|[-*])[ \t]+)?(?:[$#>][ \t]*)?(?:sudo[ \t]+)?$/;
const MAX_LINE = 4000;
const MAX_OPTIONS = 8;

/** The words behind `run`, or undefined when the word at `at` starts no container. */
function startAt(words: readonly { word: string; end: number }[], at: number): number | undefined {
  const rest = words.slice(at + 1, at + 2 + MAX_OPTIONS).map(({ word }) => word);
  const isOption = rest[0]?.startsWith('-') === true;
  const run = rest.findIndex((word) => STARTS.has(word));
  const isDirect = run === 0 || (run === 1 && rest[0] === 'container');
  return run !== -1 && (isDirect || isOption) ? words[at + 1 + run].end : undefined;
}

export interface Command {
  /** What stands behind `docker run`; undefined for a command in a form that is not read here. */
  rest?: string;
}

/** The command from the engine at `start` to `run` at `end`, as far as its form is read here. */
function commandAt(line: string, start: number, end: number): Command {
  const before = line.slice(0, start);
  const isPlain = /^docker\s+(?:container\s+)?run$/.test(line.slice(start, end));
  if (!isPlain || line.length > MAX_LINE) return {};
  const behind = line.slice(end);
  const isInQuotes = /`(?:[$#][ \t]*)?(?:sudo[ \t]+)?$/.test(before);
  if (isInQuotes) return { rest: behind.split('`', 1)[0] };
  return BEFORE.test(before) ? { rest: behind } : {};
}

const isEngine = (word: string): boolean => ENGINES.has(word.split('/').at(-1) ?? '');

/** Every command of a line that starts a container, a stray one in the middle of a sentence too. */
function commandsOf(line: string): Command[] {
  const words = [...line.matchAll(/[^\s`"'()]+/g)].map(({ 0: word, index: start }) => ({
    ...{ word, start },
    end: start + word.length,
  }));
  return words.flatMap(({ word, start }, at) => {
    const end = isEngine(word) ? startAt(words, at) : undefined;
    return end === undefined ? [] : [commandAt(line, start, end)];
  });
}

export const commandsIn = (text: string): Command[] => linesOf(text).flatMap(commandsOf);

/** The words of a command; undefined for an open quote and for any sign that a shell gives a meaning. */
export function wordsOf(line: string): string[] | undefined {
  const inFolder = line.replaceAll(/(?<=^|[\s"'])(?:\$PWD|\$\{PWD\}|\$\(pwd\))(?=\/)/g, '.');
  const words = inFolder.match(/(?:[^\s"']|"[^"]*"|'[^']*')+/g) ?? [];
  const isOpen = /["']/.test(inFolder.replaceAll(/"[^"]*"|'[^']*'/g, ''));
  if (isOpen || /[$;&|<>()`\\]/.test(inFolder)) return undefined;
  return words.map((word) => word.replaceAll(/"([^"]*)"|'([^']*)'/g, '$1$2'));
}
