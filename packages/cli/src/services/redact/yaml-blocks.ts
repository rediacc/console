/**
 * The secrets in an indented block under the name of one: a list of tokens, a map of passwords, a text over several
 * lines. Read line by line, each line once.
 */
import { isInnerSecret } from './containers.js';
import { type Candidate, holdsSecrets, PRIORITY_CONTEXT } from './rules.js';

const OPENS =
  /^([ \t]*)((?:- )?)["']?([A-Za-z_][A-Za-z0-9_.-]{0,127})["']?:[ \t]*([|>][+-]?\d?)?[ \t]*\r?$/;
const ENTRY = /^([ \t]*(?:- +)?)(?:["']?([A-Za-z_][A-Za-z0-9_.-]{0,127})["']?:[ \t]+)?(.*)$/;
/** A name as compose files list them under `secrets`: they say which secret, not what it is. */
const SECRET_NAME = /^[a-z][a-z0-9]*(?:[_-][a-z0-9]+)*$/;

interface Block {
  indent: number;
  /** The names of the block's lines are of no interest: every line belongs to one text. */
  isText: boolean;
  name: string;
}

const indentOf = (line: string): number => /^[ \t]*/.exec(line)?.[0].length ?? 0;

/** Whether `line` still belongs to `block`: it is empty, stands further in, or is an item of its list. */
function belongs(line: string, { indent }: Block): boolean {
  if (line.trim() === '') return true;
  const at = indentOf(line);
  return at > indent || (at === indent && /^[ \t]*- /.test(line));
}

/** What stands at a line's value and is none: a name in a list of secrets, or the opening of a further block. */
const isNoValue = (value: string, key: string | undefined, { name }: Block): boolean =>
  (key === undefined && name.toLowerCase() === 'secrets' && SECRET_NAME.test(value)) ||
  // Counts, as an AI service reports them under `tokens`.
  (/token/i.test(name) && /^\d+$/.test(value)) ||
  /^["'\w.-]+:$|^[[{|>]/.test(value);

/** The secret part of one line of a block, as offsets in the line; undefined where there is none. */
function secretIn(
  line: string,
  block: Block,
  secretNames: ReadonlySet<string>
): { from: number; to: number } | undefined {
  if (block.isText) {
    const text = line.trim();
    return text === '' ? undefined : { from: indentOf(line), to: indentOf(line) + text.length };
  }
  const [, lead = '', key, rest = ''] = ENTRY.exec(line.trimEnd()) ?? [];
  const value = rest.replace(/^(["'])(.*)\1$/, '$2');
  if (isNoValue(value, key, block) || !isInnerSecret(value, key, false, secretNames)) {
    return undefined;
  }
  const from = Math.max(line.lastIndexOf(value), lead.length);
  return { from, to: from + value.length };
}

export function blockCandidates(text: string, secretNames: ReadonlySet<string>): Candidate[] {
  const out: Candidate[] = [];
  let block: Block | undefined;
  let at = 0;
  for (const line of text.split('\n')) {
    if (block && !belongs(line, block)) block = undefined;
    const found = block && secretIn(line, block, secretNames);
    if (found) {
      const { from, to } = found;
      out.push({ start: at + from, end: at + to, label: 'key-value', priority: PRIORITY_CONTEXT });
    }
    block ??= blockAt(line);
    at += line.length + 1;
  }
  return out;
}

/** The block that `line` opens, when its name is that of a secret. */
function blockAt(line: string): Block | undefined {
  const [, pad = '', dash = '', name = '', style] = OPENS.exec(line) ?? [];
  if (name === '' || !holdsSecrets(name)) return undefined;
  return { indent: pad.length + dash.length, isText: style !== undefined, name };
}
