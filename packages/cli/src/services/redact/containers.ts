/**
 * The values inside a list or an object that stands under the name of a secret: `"tokens": ["x"]`, `"password":
 * {"value": "x"}`. The names, ids and modes in a list of secrets are no secrets and stay.
 */
import { describesSecret, isKeptValue, keyNamesSecret } from './rules.js';

/** The keys that hold the secret itself in an entry that also has a name. */
const HOLDS_VALUE = /^(?:value|data|content|plain(?:text)?|raw)$/i;

/** Whether the text under `key`, somewhere below the name of a secret, is a secret; `named`: its object has a name. */
export function isInnerSecret(
  value: string,
  key: string | undefined,
  named: boolean,
  secretNames: ReadonlySet<string>
): boolean {
  if (value.trim() === '' || isKeptValue(value, secretNames, key ?? 'secret')) return false;
  if (key === undefined) return true;
  if (describesSecret(key)) return false;
  return !named || HOLDS_VALUE.test(key) || keyNamesSecret(key, value, secretNames);
}

interface Text {
  start: number;
  end: number;
}

interface Frame {
  entries: { key: string | undefined; at: Text }[];
  key?: string;
  last?: Text;
}

const TOKEN = /"(?:\\.|[^"\\\n])*"|[[\]{}:,]|[^\s"[\]{}:,]+|\s+/y;
/** A container larger than this is no list of secrets. */
const TOKENS_MAX = 4000;

/** Files what stands before a comma or a closing bracket as a value of its frame. */
function settle(frame: Frame): void {
  if (frame.last) frame.entries.push({ key: frame.key, at: frame.last });
  frame.last = undefined;
  frame.key = undefined;
}

/** The quoted texts of a closed frame that are secrets. */
function secretsOf(text: string, { entries }: Frame, secretNames: ReadonlySet<string>): Text[] {
  const named = entries.some(({ key }) => key?.toLowerCase() === 'name');
  return entries
    .filter(({ key, at }) => isInnerSecret(text.slice(at.start, at.end), key, named, secretNames))
    .map(({ at }) => at);
}

/** The secret texts in the container that opens at `start` of `text`. */
export function innerSecrets(
  text: string,
  start: number,
  secretNames: ReadonlySet<string>
): Text[] {
  const found: Text[] = [];
  const open: Frame[] = [];
  const close = () => {
    const frame = open.pop();
    if (!frame) return;
    settle(frame);
    found.push(...secretsOf(text, frame, secretNames));
  };
  const reader = new RegExp(TOKEN.source, TOKEN.flags);
  reader.lastIndex = start;
  for (let read = 0; read < TOKENS_MAX; read++) {
    const at = reader.lastIndex;
    const token = reader.exec(text)?.[0];
    if (token === undefined) break;
    if (/^[[{]$/.test(token)) open.push({ entries: [] });
    else if (/^[\]}]$/.test(token)) close();
    else readInto(open.at(-1), token, at, text);
    if (open.length === 0) return found;
  }
  // It was cut off: what is open is judged as it stands.
  while (open.length > 0) close();
  return found;
}

function readInto(frame: Frame | undefined, token: string, at: number, text: string): void {
  if (!frame) return;
  if (token === ',') settle(frame);
  else if (token === ':') {
    frame.key = frame.last ? text.slice(frame.last.start, frame.last.end) : undefined;
    frame.last = undefined;
  } else if (token.startsWith('"')) {
    frame.last = { start: at + 1, end: at + token.length - 1 };
  }
}
