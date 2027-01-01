/**
 * The values inside a list or an object that stands under the name of a secret: `"tokens": ["x"]`, `"password":
 * {"value": "x"}`. The names, ids and modes in a list of secrets are no secrets and stay.
 */
import { describesSecret, isKeptValue, keyNamesSecret } from './rules.js';

/** The keys that hold the secret itself in an entry that also has a name. */
export const HOLDS_VALUE = /^(?:value|default|data|content|plain(?:text)?|raw)$/i;
/** The keys that say which secret an entry is about. */
export const SAYS_NAME = /^(?:name|key|variable)$/i;

/** A number under a password is one; under `tokens` it is a count. */
export const isInnerNumber = (text: string, key: string | undefined, below: string): boolean =>
  /^\d{4,}$/.test(text) && !/token/i.test(below) && (key === undefined || HOLDS_VALUE.test(key));

/** The name for a text without a key of its own: it is judged as strictly as a secret. */
const UNNAMED = 'secret';

/** Whether the text under `key`, somewhere below the name of a secret, is a secret; `named`: its object has a name. */
export function isInnerSecret(
  value: string,
  key: string | undefined,
  named: boolean,
  secretNames: ReadonlySet<string>
): boolean {
  if (value.trim() === '' || isKeptValue(value, secretNames, key ?? UNNAMED)) return false;
  if (key === undefined) return true;
  if (describesSecret(key)) return false;
  return !named || HOLDS_VALUE.test(key) || keyNamesSecret(key, value, secretNames);
}

interface Text {
  start: number;
  end: number;
  /** It stands without quotes. */
  bare?: true;
}

interface Frame {
  entries: { key: string | undefined; at: Text }[];
  key?: string;
  last?: Text;
}

// Line breaks inside quotes are a part that is hidden already (redactor.ts, blankOut): JSON has none there.
const TOKEN = /"(?:\\[^\n]|[^"\\])*"|'(?:\\[^\n]|[^'\\])*'|[[\]{}:,]|[^\s"'[\]{}:,]+|\s+|["']/y;
/** A container larger than this is no list of secrets. */
const TOKENS_MAX = 4000;

/** Files what stands before a comma or a closing bracket as a value of its frame. */
function settle(frame: Frame): void {
  if (frame.last) frame.entries.push({ key: frame.key, at: frame.last });
  frame.last = undefined;
  frame.key = undefined;
}

/** The quoted texts of a closed frame that are secrets. */
function secretsOf(
  text: string,
  { entries }: Frame,
  below: string,
  secretNames: ReadonlySet<string>
): Text[] {
  const named = entries.some(({ key }) => key?.toLowerCase() === 'name');
  return entries
    .filter(({ key, at }) => {
      const value = text.slice(at.start, at.end);
      return at.bare
        ? isInnerNumber(value, key, below)
        : isInnerSecret(value, key, named, secretNames);
    })
    .map(({ at }) => at);
}

/** The secret texts in the container that opens at `start` of `text` under the name `below`, and where it ends. */
export function innerSecrets(
  text: string,
  start: number,
  below: string,
  secretNames: ReadonlySet<string>
): { found: Text[]; end: number } {
  const found: Text[] = [];
  const open: Frame[] = [];
  const close = () => {
    const frame = open.pop();
    if (!frame) return;
    settle(frame);
    found.push(...secretsOf(text, frame, below, secretNames));
  };
  const take = (token: string, at: number) => {
    if (/^[[{]$/.test(token)) open.push({ entries: [] });
    else if (/^[\]}]$/.test(token)) close();
    else readInto(open.at(-1), token, at, text);
  };
  const reader = new RegExp(TOKEN.source, TOKEN.flags);
  reader.lastIndex = start;
  let end = start;
  for (let read = 0; read < TOKENS_MAX; read++) {
    const token = reader.exec(text)?.[0];
    if (token === undefined) break;
    take(token, end);
    end = reader.lastIndex;
    if (open.length === 0) break;
  }
  // It was cut off: what is open is judged as it stands.
  while (open.length > 0) close();
  return { found, end: Math.max(end, start + 1) };
}

function readInto(frame: Frame | undefined, token: string, at: number, text: string): void {
  if (!frame) return;
  if (token === ',') settle(frame);
  else if (token === ':') {
    frame.key = frame.last ? text.slice(frame.last.start, frame.last.end) : undefined;
    frame.last = undefined;
  } else if (/^["']./.test(token)) {
    frame.last = { start: at + 1, end: at + token.length - 1 };
  } else if (/^\d+$/.test(token)) {
    frame.last = { start: at, end: at + token.length, bare: true };
  }
}

/** JSON as it stands in any text: an apostrophe is no quote here, since it is one in a sentence. */
const JSON_TOKEN = /"(?:\\.|[^"\\\n])*"|[[\]{}:,]|[^\s"[\]{}:,]+|\s+|"/y;
/** Deeper than this nobody nests settings. */
const DEPTH_MAX = 200;

/** The values of an object that a name in the same object announces, whatever stands between them and in any order. */
function announced(text: string, { entries }: Frame, isPair: IsPair): Text[] {
  // What stood before an escaped quote is blank by now (atDepth).
  const textOf = ({ start, end }: Text) => text.slice(start, end).trimEnd();
  const names = entries.flatMap(({ key, at }) =>
    key !== undefined && SAYS_NAME.test(key.trimEnd()) && !at.bare ? [textOf(at)] : []
  );
  if (names.length === 0) return [];
  return entries.flatMap(({ key, at }) =>
    key !== undefined &&
    HOLDS_VALUE.test(key.trimEnd()) &&
    names.some((name) => isPair(name, textOf(at)))
      ? [{ start: at.start, end: at.start + textOf(at).length }]
      : []
  );
}

type IsPair = (name: string, value: string) => boolean;

/**
 * The secrets of a text that stand in a JSON object beside their name: `{"name": "DB_PASSWORD", "value": "x"}`. The
 * text is read by its places and not parsed, so two equal keys, long numbers and JSON in the middle of a log change
 * nothing.
 */
export function announcedSecrets(text: string, isPair: IsPair): Text[] {
  if (!text.includes('{')) return [];
  return [
    ...announcedIn(text, isPair),
    ...ESCAPES.filter((depth) => text.includes(`${'\\'.repeat(depth)}"`)).flatMap((depth) =>
      announcedIn(atDepth(text, depth), isPair)
    ),
    ...afterStrayQuote(text, isPair),
  ];
}

/** How many backslashes stand before a quote of JSON that is a text in JSON, once, twice and three times over. */
const ESCAPES = [1, 3, 7] as const;

/** `text` as the JSON at one depth of escaping reads it, every sign at its place: the quotes of other depths are blanks. */
const atDepth = (text: string, depth: number): string =>
  text.replace(/(\\*)"/g, (all: string, before: string) =>
    before.length === depth ? `${' '.repeat(depth)}"` : ' '.repeat(all.length)
  );

/** A single quote mark in a sentence turns inside and outside around, so its line is read again from its first object. */
function afterStrayQuote(text: string, isPair: IsPair): Text[] {
  const found: Text[] = [];
  let at = 0;
  for (const line of text.split('\n')) {
    const first = line.indexOf('{');
    const quotes = first > 0 ? line.slice(0, first).split('"').length - 1 : 0;
    if (quotes % 2 === 1) {
      const from = at + first;
      for (const { start, end } of announcedIn(line.slice(first), isPair)) {
        found.push({ start: from + start, end: from + end });
      }
    }
    at += line.length + 1;
  }
  return found;
}

function announcedIn(text: string, isPair: IsPair): Text[] {
  const found: Text[] = [];
  const open: Frame[] = [];
  const close = () => {
    const frame = open.pop();
    if (!frame) return;
    settle(frame);
    found.push(...announced(text, frame, isPair));
  };
  const take = (token: string, at: number) => {
    if (/^[[{]$/.test(token)) {
      if (open.length === DEPTH_MAX) open.shift();
      open.push({ entries: [] });
    } else if (/^[\]}]$/.test(token)) close();
    else readInto(open.at(-1), token, at, text);
  };
  const reader = new RegExp(JSON_TOKEN.source, JSON_TOKEN.flags);
  let at = 0;
  for (let token = reader.exec(text); token; token = reader.exec(text)) {
    take(token[0], at);
    at = reader.lastIndex;
  }
  return found;
}
