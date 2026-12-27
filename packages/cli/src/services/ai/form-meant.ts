/**
 * A form as a small model meant it, where the way it wrote it leaves no doubt. It joins the fields of its one command by
 * `links`, which join fields of several commands, or it writes one install twice, once with fewer answers. Both would be
 * refused and cost a round. Nothing is guessed: two installs that differ in any answer stay two.
 */
import { INSTALL_PATH } from '@rediacc/shared/ai/form-asks';

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isLeftOpen = (value: unknown): boolean => value === undefined || value === '';

/** The answers of two installs together, or undefined when they name different things. */
function together(one: Json, other: Json): Json | undefined {
  const joined = { ...one };
  for (const [field, value] of Object.entries(other)) {
    if (isLeftOpen(value) && field in joined) continue;
    if (!isLeftOpen(joined[field]) && joined[field] !== value) return undefined;
    joined[field] = value;
  }
  return joined;
}

function oneInstall(commands: unknown[]): unknown[] {
  const [first, second, ...more] = commands;
  if (more.length > 0 || !isObject(first) || !isObject(second)) return commands;
  if (first.pathKey !== INSTALL_PATH || second.pathKey !== INSTALL_PATH) return commands;
  const values = together(
    isObject(first.values) ? first.values : {},
    isObject(second.values) ? second.values : {}
  );
  return values ? [{ ...first, values }] : commands;
}

/** `input` as it was meant; anything that is no form comes back as it is. */
export function meantForm(input: unknown): unknown {
  if (!isObject(input) || !Array.isArray(input.commands)) return input;
  const commands = oneInstall(input.commands);
  const { links, ...form } = input;
  return links === undefined || commands.length === 1
    ? { ...form, commands }
    : { ...form, commands, links };
}
