/**
 * The words of a call behind its command path, so that a value that begins with a dash stays a value. The executor, the
 * local MCP server and the lines shown to a person all build them here.
 */
import type { ContractCommand } from './types.js';

type Bag = Readonly<Record<string, unknown>>;

const beginsWithDash = (word: unknown): boolean => typeof word === 'string' && word.startsWith('-');

/** The arguments that take any text. Every other one is a name or an id, and none of these begins with a dash. */
const ANY_TEXT: Readonly<Record<string, readonly string[]>> = {
  'config set': ['value'],
  'repo exec': ['cmd'],
};

/** Why a call is refused that has a dash at the beginning of a name, or undefined. */
export function dashProblem(
  entry: Pick<ContractCommand, 'pathKey' | 'positionals' | 'options'>,
  positionals: Bag,
  params: Bag
): string | undefined {
  const anyText = ANY_TEXT[entry.pathKey] ?? [];
  const names: [string, unknown][] = [
    ...entry.positionals
      .filter(({ name }) => !anyText.includes(name))
      .map(({ name }): [string, unknown] => [`<${name}>`, positionals[name]]),
    ...entry.options
      .filter(({ kinds }) => (kinds ?? []).length > 0)
      .map(({ long }): [string, unknown] => [`--${long}`, params[long]]),
  ];
  const wrong = names.find(([, value]) => [value].flat().some(beginsWithDash));
  return wrong && `${wrong[0]} of "rdc ${entry.pathKey}" cannot begin with a dash.`;
}

/** The arguments in the order in which the command declares them, which is the order they run in. */
export function inDeclaredOrder(
  entry: Pick<ContractCommand, 'positionals'> | undefined,
  positionals: Bag
): Record<string, unknown> {
  const declared = (entry?.positionals ?? [])
    .filter(({ name }) => Object.hasOwn(positionals, name))
    .map(({ name }) => [name, positionals[name]]);
  return { ...Object.fromEntries(declared), ...positionals };
}

/** An option with its values. An empty value, or one that begins with a dash, stands in one word with its option. */
export function flagWords(name: string, values: readonly string[]): string[] {
  return values.some((value) => value === '' || beginsWithDash(value))
    ? values.map((value) => `--${name}=${value}`)
    : [`--${name}`, ...values];
}

/**
 * The positionals, then the flags. When a positional begins with a dash, the flags stand first and the positionals
 * last, behind `--`, where nothing is an option.
 */
export function callWords(positionals: readonly string[], flags: readonly string[]): string[] {
  return positionals.some(beginsWithDash)
    ? [...flags, '--', ...positionals]
    : [...positionals, ...flags];
}

/**
 * A character that nobody sees on a card or in a terminal, or that looks like the plain blank: the control characters,
 * every other blank and line end, those that Unicode lets a reader leave out, and the empty Braille sign. A line break
 * and a tab are not among them. A few signs that a script or an emoji uses are: they stand as their number too, since a
 * sign that nobody sees can also carry something. The line that runs is the same.
 */
const UNSEEN = /[^\P{C}\n\t]|[^\P{Z} ]|\p{Default_Ignorable_Code_Point}|\u2800/u;

/** How `$'...'` writes a character that is not seen, a quote or a backslash. */
function seenForm(character: string): string {
  if (character === "'" || character === '\\') return `\\${character}`;
  if (!UNSEEN.test(character)) return character;
  const code = (character.codePointAt(0) ?? 0).toString(16);
  if (code.length <= 2 && code < '80') return `\\x${code.padStart(2, '0')}`;
  return code.length <= 4 ? `\\u${code.padStart(4, '0')}` : `\\U${code.padStart(8, '0')}`;
}

/** A text as it stands inside `$'...'` on a shown line. */
export const asSeen = (text: string): string => Array.from(text, seenForm).join('');

/** An option whose value is the empty text. */
const EMPTY_VALUE = /^--[\w-]+=$/;

/** A word on a shown line: as it is when it is `plain`, else quoted for a shell, with every character to be seen. */
export function shownWord(word: string, plain: RegExp): string {
  if (EMPTY_VALUE.test(word)) return `${word}''`;
  if (plain.test(word)) return word;
  return UNSEEN.test(word) ? `$'${asSeen(word)}'` : `'${word.replaceAll("'", `'\\''`)}'`;
}
