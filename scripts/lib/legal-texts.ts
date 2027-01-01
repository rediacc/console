/**
 * The legal texts, their originals and the readings that say which translation was made from which original.
 *
 * WHY. `.translation-hashes.json` holds one hash for each English key, so writing it again marks every translation as
 * fresh, and the documents outside the catalogs have no hash at all. A contract needs more: which original each language
 * was made from, part by part, and who said so.
 *
 * TWO FILES ON EACH SIDE. The list (`legal-texts.json`) names each text, its original and its languages, and a person
 * edits it. The register (`legal-translations.json`) is written by scripts/gen/legal-translations.ts alone. The website's
 * pair stands in .ci/config; the pair of private/account stands there, because the names of its texts are private.
 *
 * A PART is one string of a catalog, one paragraph, heading, list item or table row of an HTML file, or one block of a
 * Markdown file. A part is fresh when its PAIR (hash of the original, hash of the translation) stands in a reading of its
 * text and language. The pair counts and not the key, so a paragraph that only moved stays fresh.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  DIGEST_LENGTH,
  HTML_BLOCK,
  type LegalTranslationState,
  MARK_LENGTH,
  pairText,
  plainWords,
} from '../../packages/shared/src/locale/legal-translations.js';

export type Format = 'json' | 'html' | 'md';

export interface LegalText {
  id: string;
  title: string;
  /** With `{lang}`, or `{.lang}` for a file whose original has no language in its name. */
  file: string;
  /** The place inside a JSON file, with `{lang}` where one file holds every language. */
  at?: string;
  /** Keys under `at` that belong to the text; without it, all. */
  only?: string[];
  /**
   * Paths under `at` that are no text for a reader, or that one language alone has; `*` stands for one step. `=Words`
   * leaves out a paragraph that begins with these words.
   */
  skip?: string[];
  /** A Markdown file: the headings (`## A`) whose blocks are the text; without it, the whole file. */
  sections?: string[];
  original: string;
  languages: string[];
  /** Where the version of the original stands: `file#pointer`. `none`: the text is versioned when it is published. */
  version: string;
  /** How a running program learns that a translation is stale (packages/shared/src/locale/legal-translations.ts). */
  runtime?: 'digest' | 'flag' | 'paragraphs';
  note?: string;
}

export interface LegalTextList {
  $comment?: string[];
  /** The file that the programs read at run time, relative to the side. */
  state?: string;
  /** Folders in which every file with a language in its name is a text of this list, or stands in `copies`. */
  watch?: string[];
  /** Files in these folders that are no text of their own, by the start of their path, with the reason. */
  copies?: Record<string, string>;
  /** JSON files of which each top-level key belongs to a text. */
  complete?: string[];
  texts: LegalText[];
}

export const READING_KINDS = ['start', 'translated', 'read'] as const;
export interface Reading {
  day: string;
  reader: string;
  /**
   * `start`: taken over from the history on the first day. `translated`: the text of the translation changed. `read`:
   * somebody compared an unchanged translation, a difference in numbers or an equal text, and wrote why it stands.
   */
  kind: (typeof READING_KINDS)[number];
  reason?: string;
  /** The version of the original that was read. */
  version: string;
  /** Part -> `<hash of the original> <hash of the translation>`. */
  parts: Record<string, string>;
  /** Over everything above: an edit by hand breaks it. */
  seal: string;
}
/** Text -> language -> its readings, oldest first. */
export interface Register {
  $comment: string[];
  texts: Record<string, Record<string, Reading[]>>;
}

export interface Side {
  name: 'website' | 'private';
  root: string;
  list: string;
  register: string;
}
export const WEBSITE_LIST = '.ci/config/legal-texts.json';
export const WEBSITE_REGISTER = '.ci/config/legal-translations.json';
export const PRIVATE_LIST = 'docs/legal/legal-texts.json';
export const PRIVATE_REGISTER = 'docs/legal/legal-translations.json';
export const websiteSide = (root: string): Side => ({
  name: 'website',
  root,
  list: WEBSITE_LIST,
  register: WEBSITE_REGISTER,
});
export const privateSide = (root: string): Side => ({
  name: 'private',
  root,
  list: PRIVATE_LIST,
  register: PRIVATE_REGISTER,
});

/** Reads a file of a side; null when it does not exist. The history of the tool passes one that reads a commit. */
export type Read = (file: string) => string | null;
export const readFrom =
  (root: string): Read =>
  (file) => {
    const full = path.join(root, file);
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : null;
  };

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
export const hashOf = (text: string): string => sha256(text).slice(0, 12);
export const pairOf = (original: string, translation: string): string =>
  `${hashOf(original)} ${hashOf(translation)}`;

const byText = (a: string, b: string): number => Number(a > b) - Number(a < b);
const sortedEntries = <T>(record: Record<string, T>): [string, T][] =>
  Object.entries(record).sort(([a], [b]) => byText(a, b));

export const sealOf = ({
  seal: _,
  parts,
  ...rest
}: Omit<Reading, 'seal'> & { seal?: string }): string =>
  sha256(
    JSON.stringify([
      rest.day,
      rest.reader,
      rest.kind,
      rest.reason ?? '',
      rest.version,
      sortedEntries(parts),
    ])
  ).slice(0, 16);

// ─── Parts ────────────────────────────────────────────────────────────

export function grouped<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}

/** The parts of a text by key, in the order of the file. */
export interface Parts extends Map<string, string> {}

export const fileOf = (text: LegalText, language: string): string =>
  text.file
    .replaceAll('{.lang}', language === text.original ? '' : `.${language}`)
    .replaceAll('{lang}', language);
const pointerOf = (text: LegalText, language: string): string =>
  (text.at ?? '').replaceAll('{lang}', language);

const PLURALS = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;
const PLURAL_KEY = /^(.+)_(zero|one|two|few|many|other)$/;
/** `{one, other}`: the forms of one sentence. Each language has its own forms, so they are one part. */
const isForms = (value: object): value is Record<string, string> => {
  const keys = Object.keys(value);
  return (
    keys.includes('other') &&
    keys.every((key) => (PLURALS as readonly string[]).includes(key)) &&
    Object.values(value).every((form) => typeof form === 'string')
  );
};
const FORM_LINE = /^(zero|one|two|few|many|other): /;
export const formsText = (forms: Record<string, string>): string =>
  PLURALS.filter((form) => forms[form] !== undefined)
    .map((form) => `${form}: ${forms[form]}`)
    .join('\n');
export function formsOf(text: string): Record<string, string> {
  const forms: Record<string, string> = {};
  let last = '';
  for (const line of text.split('\n')) {
    const form = FORM_LINE.exec(line)?.[1];
    if (form) {
      last = form;
      forms[form] = line.slice(form.length + 2);
    } else if (last) forms[last] += `\n${line}`;
    else throw new Error(`a line without its form: ${line}`);
  }
  if (!('other' in forms)) throw new Error('the form `other` is missing');
  return forms;
}
/** The form every language has, for a comparison of values. */
export const mainForm = (text: string): string =>
  FORM_LINE.test(text) ? formsOf(text).other : text;

export function jsonAt(root: unknown, pointer: string): unknown {
  if (pointer === '') return root;
  let node = root;
  for (const key of pointer.split('/')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return node;
}

/** The strings of a JSON value. A path is joined with `/`, because a key may hold a point (a version, a date). */
export function jsonParts(value: unknown, prefix = '', out: Parts = new Map()): Parts {
  const at = (key: string) => (prefix ? `${prefix}/${key}` : key);
  if (typeof value === 'string') out.set(prefix, value);
  else if (Array.isArray(value)) value.forEach((item, i) => jsonParts(item, at(String(i)), out));
  else if (typeof value === 'object' && value !== null) {
    if (isForms(value)) {
      out.set(prefix, formsText(value));
      return out;
    }
    const plural = new Map<string, Record<string, string>>();
    for (const [key, inner] of Object.entries(value)) {
      const [, stem, form] = PLURAL_KEY.exec(key) ?? [];
      if (stem && form && typeof inner === 'string' && `${stem}_other` in value) {
        const forms = plural.get(stem) ?? {};
        forms[form] = inner;
        plural.set(stem, forms);
      } else jsonParts(inner, at(key), out);
    }
    for (const [stem, forms] of plural) out.set(`${at(stem)}_`, formsText(forms));
  }
  return out;
}

export interface Block {
  key: string;
  heading: boolean;
  text: string;
  start: number;
  end: number;
}
const CLAUSE = /^\s*(?:<[^>]+>)*(\d+(?:\.\d+)+)\.?(?=\s)/;
/**
 * `7.2`: the clause with this number, and `7.2/1` the block after it. Without numbers, `3/2` is the second block after the
 * third heading: the words of a heading differ by language, its place does not.
 */
function keyed(blocks: Omit<Block, 'key'>[]): Block[] {
  const used = new Set<string>();
  let section = 0;
  let anchor = '0';
  let place = 0;
  return blocks.map((block) => {
    const clause = CLAUSE.exec(block.text)?.[1];
    if (block.heading) anchor = String(++section);
    else if (clause && !used.has(clause)) anchor = clause;
    else return { ...block, key: `${anchor}/${++place}` };
    place = 0;
    used.add(anchor);
    return { ...block, key: anchor };
  });
}
export function htmlBlocks(source: string): Block[] {
  return keyed(
    [...source.matchAll(HTML_BLOCK)].map((match) => {
      const raw = match[2] ?? '';
      const lead = raw.length - raw.trimStart().length;
      const start = match.index + (match[1] ?? '').length + 2 + lead;
      return {
        heading: /^h/.test(match[1] ?? ''),
        text: raw.trim(),
        start,
        end: start + raw.trim().length,
      };
    })
  );
}
const QUOTED_LINE = /^>[ \t]?/;
/** Blocks stand between empty lines; a quoted empty line (`>`) is one. */
export function mdBlocks(source: string, sections?: readonly string[]): Block[] {
  const blocks: Omit<Block, 'key'>[] = [];
  let open: { start: number; end: number } | null = null;
  let inside = sections === undefined;
  const close = () => {
    if (!open) return;
    const text = source.slice(open.start, open.end);
    const heading = /^#{1,6} /.test(text);
    if (sections && heading && /^## /.test(text)) {
      inside = sections.some(
        (name) => text === name || text.startsWith(`${name}.`) || text.startsWith(`${name} `)
      );
    }
    if (inside) blocks.push({ heading, text, start: open.start, end: open.end });
    open = null;
  };
  let at = 0;
  for (const line of source.split('\n')) {
    const words = line.replace(QUOTED_LINE, '').trim();
    if (words === '' || words === '>') close();
    else {
      // A heading, a list item and a table row are each a block of their own.
      if (/^(?:#{1,6} |[-*] |\d+\. |\|)/.test(words)) close();
      open ??= { start: at, end: at };
      open.end = at + line.length;
      if (/^#{1,6} /.test(words)) close();
    }
    at += line.length + 1;
  }
  close();
  return keyed(blocks);
}

export const formatOf = (text: LegalText): Format =>
  text.file.endsWith('.json') ? 'json' : text.file.endsWith('.html') ? 'html' : 'md';
const wanted = (text: LegalText, key: string, words: string): boolean => {
  const steps = key.split('/');
  // `*` stands for one step of a path.
  const under = (rule: string) =>
    rule.startsWith('=')
      ? words.startsWith(rule.slice(1))
      : rule
          .split('/')
          .every((step, i) => steps[i] !== undefined && (step === '*' || step === steps[i]));
  return (text.only === undefined || text.only.some(under)) && !(text.skip ?? []).some(under);
};

/** The blocks of an HTML or a Markdown file that belong to the text, numbered without the others. */
export function blocksOf(text: LegalText, source: string): Block[] {
  const all = formatOf(text) === 'html' ? htmlBlocks(source) : mdBlocks(source, text.sections);
  return keyed(all.filter((block) => wanted(text, block.key, block.text)));
}

/** The parts of a text in one language; null when the file or the place in it does not exist. */
export function partsOf(text: LegalText, language: string, read: Read): Parts | null {
  const source = read(fileOf(text, language));
  if (source === null) return null;
  if (formatOf(text) !== 'json') {
    const blocks = blocksOf(text, source);
    return blocks.length > 0 ? new Map(blocks.map((block) => [block.key, block.text])) : null;
  }
  const value = jsonAt(JSON.parse(source), pointerOf(text, language));
  if (value === undefined) return null;
  const parts = new Map([...jsonParts(value)].filter(([key, words]) => wanted(text, key, words)));
  return parts.size > 0 ? parts : null;
}

/** The version of the original today, `<date>` as its own file names it. */
export function versionOf(text: LegalText, read: Read): string {
  if (text.version === 'none') return 'unpublished';
  const [file = '', pointer = ''] = text.version.split('#');
  const source = read(file);
  if (source === null) throw new Error(`${text.id}: ${file} does not exist`);
  if (file.endsWith('.json')) {
    const value = jsonAt(JSON.parse(source), pointer);
    const last = Array.isArray(value)
      ? (value.at(-1) as { version?: unknown } | undefined)?.version
      : value;
    if (typeof last === 'string') return last;
  } else {
    // A constant of a TypeScript file: `name: 'value'` or `NAME = 'value'`.
    const found = new RegExp(`\\b${pointer}\\b\\s*[:=]\\s*'([^']+)'`).exec(source)?.[1];
    if (found) return found;
  }
  throw new Error(`${text.id}: no version at ${text.version}`);
}

// ─── What a translation must keep ─────────────────────────────────────

const PLACEHOLDER = /\{\{[^{}]+\}\}|\{\w+\}/g;
/** `[COMPANY ADDRESS]`: a blank for a person, whose words follow the language. */
const BLANK = /\[\p{Lu}[\p{Lu}\d ,'/-]+\]/gu;
const TAG = /<\/?([a-z][a-z0-9]*)\b[^>]*>/gi;
const LINK =
  /href="([^"]*)"|\]\(([^)\s]+)\)|(https?:\/\/[^\s<>"')\]]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;
const MONTH =
  /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/;
const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' '
  );
const NUMBER_WORDS: Record<string, string> = Object.fromEntries(
  (
    'zero:0 one:1 once:1 first:1 a:1 an:1 per:1 each:1 every:1 another:1 next:1 year:1 single:1 only:1 two:2 twice:2 second:2 both:2 half:2 three:3 third:3 four:4 fourth:4 ' +
    'five:5 fifth:5 six:6 sixth:6 seven:7 seventh:7 eight:8 eighth:8 nine:9 ninth:9 ten:10 tenth:10 eleven:11 twelve:12 ' +
    'twelfth:12 fourteen:14 fifteen:15 twenty:20 thirty:30 sixty:60 ninety:90 hundred:100'
  )
    .split(' ')
    .map((pair) => pair.split(':') as [string, string])
);

/** German writes a number up to twelve as a word, also inside a longer one (`zwölfmonatig`). */
const GERMAN_NUMBERS = [
  ...[
    'null',
    'ein',
    'zwei',
    'drei',
    'vier',
    'fünf',
    'sechs',
    'sieben',
    'acht',
    'neun',
    'zehn',
    'elf',
    'zwölf',
  ],
  ...['dreizehn', 'vierzehn'],
].map((word) => new RegExp(`(?<!\\p{L})${word}`, 'iu'));
const writtenOut = (number: string, text: string, language: string): boolean =>
  language === 'de' && GERMAN_NUMBERS[Number(number)]?.test(text) === true;

/** ASCII digits for every script: a decimal digit is its distance from the zero of its own block. */
const plainDigits = (text: string): string =>
  text.replace(/[^\d\P{Nd}]/gu, (digit) => {
    const code = digit.codePointAt(0) ?? 0;
    let zero = code;
    while (/\p{Nd}/u.test(String.fromCodePoint(zero - 1)) && code - zero < 9) zero--;
    return String(code - zero);
  });
/** `9:00`, `9.00` and `9 h` are one time. */
const FULL_HOUR = /(?<![\d.,:])(\d{1,2})[:.,]00(?!\d)/g;
const GROUPED = /^\d{1,3}(?:[.,'’\u066c\u00a0\u202f ]\d{3})+$/;
export function numbersIn(raw: string): string[] {
  const text = plainDigits(
    raw.replace(PLACEHOLDER, ' ').replace(BLANK, ' ').replace(LINK, ' ').replace(TAG, ' ')
  ).replace(FULL_HOUR, '$1');
  // A point, a comma or a space between digits belongs to a number, and to nothing else at its end.
  const found = text.match(/\d+(?:[.,'’\u066b\u066c]\d+|[\u00a0\u202f ]\d{3}(?!\d))*/g) ?? [];
  return found.map((number) =>
    GROUPED.test(number) ? number.replace(/\D/g, '') : number.replace(/[,\u066b]/g, '.')
  );
}

const listed = (
  text: string,
  pattern: RegExp,
  pick: (match: RegExpMatchArray) => string
): string[] => [...text.matchAll(pattern)].map(pick).sort(byText);
const placeholdersIn = (text: string) => [...new Set(listed(text, PLACEHOLDER, (m) => m[0]))];
const tagsIn = (text: string) =>
  listed(text, TAG, (m) => (m[0].startsWith('</') ? `/${m[1]}` : (m[1] ?? '')).toLowerCase());
const linksIn = (text: string, languages: readonly string[]) => [
  ...new Set(
    listed(text, LINK, (m) => {
      const link = (m[1] ?? m[2] ?? m[3] ?? '').replace(/[.,;:]+$/, '');
      // Our own pages stand in the language of the reader; a page of somebody else stays what it is.
      return /^\/|rediacc\.com|\{\{/.test(link)
        ? link.replace(new RegExp(`(^|/)(?:${languages.join('|')})(?=/|$)`), '$1{lang}')
        : link;
    })
  ),
];

/** Values that stand in one text and not in the other; empty when the translation keeps them all. */
export function differences(
  original: string,
  translation: string,
  languages: { original: string; translation: string }
): string[] {
  const [from, to] = [mainForm(original), mainForm(translation)];
  const out: string[] = [];
  const compare = (what: string, a: readonly string[], b: readonly string[]) => {
    const rest = [...b];
    const missing = a.filter((value) => {
      const i = rest.indexOf(value);
      if (i >= 0) rest.splice(i, 1);
      return i < 0;
    });
    if (missing.length > 0) out.push(`${what} missing: ${missing.join(' ')}`);
    if (rest.length > 0) out.push(`${what} added: ${rest.join(' ')}`);
  };
  compare('placeholder', placeholdersIn(from), placeholdersIn(to));
  compare('tag', tagsIn(from), tagsIn(to));
  const both = [languages.original, languages.translation];
  compare('link', linksIn(from, both), linksIn(to, both));
  const blanks = (text: string) => (text.match(BLANK) ?? []).length;
  if (blanks(from) !== blanks(to)) out.push(`blanks: ${blanks(from)} before, ${blanks(to)} now`);
  const [a, b] = [new Set(numbersIn(from)), new Set(numbersIn(to))];
  const missing = [...a].filter((n) => !b.has(n) && !writtenOut(n, to, languages.translation));
  // Another language may write a month or a small number as digits where English has a word.
  const words = from.toLowerCase().match(/[a-z]+/g) ?? [];
  const spoken = new Set(words.flatMap((word) => NUMBER_WORDS[word] ?? []));
  const months = MONTH.test(from)
    ? new Set(
        MONTHS.flatMap((month, i) =>
          from.includes(month) ? [String(i + 1), String(i + 1).padStart(2, '0')] : []
        )
      )
    : new Set<string>();
  const added = [...b].filter((n) => !a.has(n) && !spoken.has(n) && !months.has(n));
  if (missing.length > 0) out.push(`number missing: ${missing.join(' ')}`);
  if (added.length > 0) out.push(`number added: ${added.join(' ')}`);
  return out;
}

/** A key whose value a program reads: the same in every language. */
const isCode = (key: string, value: string): boolean =>
  /(?:^|\/)(?:id|when|slug|key)$/.test(key) && /^[a-z][A-Za-z0-9_-]*$/.test(value);
const MIN_COPIED_WORDS = 4;
/** English words left in a translation. A name, an address or a line of values has too few small words to be one. */
export function isCopied(original: string, translation: string): boolean {
  if (original.trim() !== translation.trim()) return false;
  const plain = original.replace(PLACEHOLDER, ' ').replace(LINK, ' ').replace(TAG, ' ');
  return (plain.match(/(?<![\p{L}\d])\p{Ll}{2,}(?![\p{L}\d])/gu) ?? []).length >= MIN_COPIED_WORDS;
}

// ─── The state of a translation ───────────────────────────────────────

export type FaultKind =
  | 'no-file'
  /** The original changed after the translation was made. */
  | 'stale'
  | 'missing'
  | 'extra'
  /** The translation changed and nobody recorded it. */
  | 'unrecorded'
  | 'differs'
  | 'copied';
export interface Fault {
  text: string;
  language: string;
  part: string;
  kind: FaultKind;
  detail: string;
}

interface Known {
  pairs: Map<string, Reading>;
  /** Hash of a translation -> the pairs it stands in, for the words of a finding. */
  byTranslation: Map<string, { original: string; reading: Reading }>;
}
export function knownPairs(readings: readonly Reading[]): Known {
  const pairs = new Map<string, Reading>();
  const byTranslation = new Map<string, { original: string; reading: Reading }>();
  for (const reading of readings) {
    for (const pair of Object.values(reading.parts)) {
      pairs.set(pair, reading);
      const [original = '', translation = ''] = pair.split(' ');
      byTranslation.set(translation, { original, reading });
    }
  }
  return { pairs, byTranslation };
}

/** Every fault of one translation, part by part. */
export function faultsOf(
  text: LegalText,
  language: string,
  original: Parts,
  translation: Parts | null,
  readings: readonly Reading[]
): Fault[] {
  const fault = (part: string, kind: FaultKind, detail: string): Fault => ({
    text: text.id,
    language,
    part,
    kind,
    detail,
  });
  if (translation === null) return [fault('', 'no-file', `${fileOf(text, language)} has no text`)];
  const { pairs, byTranslation } = knownPairs(readings);
  // The same short words can translate two parts; only a pair whose original is gone says that a part went stale.
  const today = new Set([...original.values()].map(hashOf));
  const out: Fault[] = [];
  const languages = { original: text.original, translation: language };
  for (const [part, from] of original) {
    const to = translation.get(part);
    if (to === undefined || (to.trim() === '' && from.trim() !== '')) {
      out.push(fault(part, 'missing', 'the translation has no such part'));
      continue;
    }
    if (isCode(part, from)) {
      if (from !== to)
        out.push(fault(part, 'differs', `"${from}" is read by a program and must stay`));
      continue;
    }
    const reading = pairs.get(pairOf(from, to));
    if (!reading) {
      const before = byTranslation.get(hashOf(to));
      out.push(
        before && !today.has(before.original)
          ? fault(
              part,
              'stale',
              `the original changed; the translation is from version ${before.reading.version} (${before.original}, ${before.reading.day}, ${before.reading.reader})`
            )
          : fault(part, 'unrecorded', 'the translation changed and nobody recorded it')
      );
    }
    // A reader who wrote a reason saw this very pair.
    if (reading?.kind === 'read') continue;
    if (isCopied(from, to))
      out.push(fault(part, 'copied', 'the words of the original stand in the translation'));
    const differs = differences(from, to, languages);
    if (differs.length > 0) out.push(fault(part, 'differs', differs.join('; ')));
  }
  for (const part of translation.keys()) {
    if (!original.has(part)) out.push(fault(part, 'extra', 'the original has no such part'));
  }
  return out;
}

// ─── Reading and writing the two files ────────────────────────────────

const REGISTER_COMMENT = [
  'Written by `npm run legal:translations`, never by hand: each reading carries a seal over its content, and check:ci-legal-translations refuses a broken one.',
  'text -> language -> readings. A part holds `<hash of the original> <hash of the translation>`: SHA-256, 12 digits. How it works: scripts/lib/legal-texts.ts.',
];
export function loadList(side: Side): LegalTextList {
  const list = JSON.parse(
    fs.readFileSync(path.join(side.root, side.list), 'utf8')
  ) as LegalTextList;
  if (!Array.isArray(list.texts) || list.texts.length === 0) {
    throw new Error(`${side.list} names no text`);
  }
  return list;
}
export function loadRegister(side: Side, read: Read = readFrom(side.root)): Register {
  const source = read(side.register);
  return source === null
    ? { $comment: REGISTER_COMMENT, texts: {} }
    : (JSON.parse(source) as Register);
}
export function renderRegister(register: Register): string {
  const texts = Object.fromEntries(
    sortedEntries(register.texts).map(([id, languages]) => [
      id,
      Object.fromEntries(
        sortedEntries(languages).map(([language, readings]) => [
          language,
          readings.map((reading) => ({
            ...reading,
            parts: Object.fromEntries(sortedEntries(reading.parts)),
          })),
        ])
      ),
    ])
  );
  return `${JSON.stringify({ $comment: REGISTER_COMMENT, texts }, null, 1)}\n`;
}

// ─── What a running program knows ─────────────────────────────────────

/** The value of a JSON text as a program holds it, for the digest. */
export function valueOf(text: LegalText, language: string, read: Read): unknown {
  const source = read(fileOf(text, language));
  if (source === null || formatOf(text) !== 'json') return undefined;
  const value = jsonAt(JSON.parse(source), pointerOf(text, language));
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  // Whole keys of the first level, as a program picks them; a finer rule would have to stand in both places.
  return Object.fromEntries(Object.entries(value).filter(([key]) => wanted(text, key, '')));
}

/** The state that the programs of a side read, from the texts and the register of today. */
export function stateOf(
  list: LegalTextList,
  register: Register,
  read: Read
): LegalTranslationState {
  const state: Record<string, LegalTranslationState[string]> = {};
  for (const text of list.texts) {
    if (!text.runtime) continue;
    const original = partsOf(text, text.original, read);
    if (original === null) continue;
    const said = (language: string): string | boolean | string[] => {
      const translation = partsOf(text, language, read);
      const readings = register.texts[text.id]?.[language] ?? [];
      const faults = faultsOf(text, language, original, translation, readings);
      if (text.runtime === 'paragraphs') {
        const words = faults.flatMap(({ part }) => translation?.get(part) ?? []);
        return [
          ...new Set(words.map((word) => sha256(plainWords(word)).slice(0, MARK_LENGTH))),
        ].sort(byText);
      }
      if (text.runtime === 'flag') return faults.length === 0;
      if (faults.length > 0) return '';
      const pair = pairText(valueOf(text, text.original, read), valueOf(text, language, read));
      return sha256(pair).slice(0, DIGEST_LENGTH);
    };
    state[text.id] = {
      title: text.title,
      languages: Object.fromEntries(
        [...text.languages].sort(byText).map((language) => [language, said(language)])
      ),
    };
  }
  return state;
}
export const renderState = (state: LegalTranslationState): string =>
  `${JSON.stringify(state, null, 2)}\n`;
