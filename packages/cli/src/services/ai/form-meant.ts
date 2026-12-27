/**
 * A form as a small model meant it, where the way it wrote it leaves no doubt. It joins the fields of its one command by
 * `links`, which join fields of several commands, it writes one install twice, once with fewer answers, or it writes a
 * command by the name of its tool (`repo_create`) or with the app behind it (`blueprint install wordpress`) and an answer with the wrong stroke (`answer_domain`). Each would be
 * refused and cost a round. Nothing is guessed: two installs that differ in any answer stay two, and a word that is no
 * command stays what it is.
 */
import { ANSWER_PREFIX, APP_FIELD, INSTALL_PATH } from '@rediacc/shared/ai/form-asks';
import { getCommand } from '@rediacc/shared/cli-contract';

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

const WRONG_STROKE = ANSWER_PREFIX.replace('-', '_');

/** `blueprint install wordpress` names the app where the command stands. */
function appInName(pathKey: string): string | undefined {
  const [app, ...more] = pathKey.startsWith(`${INSTALL_PATH} `)
    ? pathKey.slice(INSTALL_PATH.length + 1).split(' ')
    : [];
  return more.length === 0 && app ? app : undefined;
}

/** A command under its own name, and its answers under the names of their fields. */
function named(command: unknown): unknown {
  if (!isObject(command) || typeof command.pathKey !== 'string') return command;
  const spaced = command.pathKey.replaceAll('_', ' ');
  const isKnown = getCommand(command.pathKey) !== undefined || getCommand(spaced) === undefined;
  const app = appInName(spaced);
  if (app !== undefined) return installOf({ ...command, pathKey: INSTALL_PATH }, app);
  const pathKey = isKnown ? command.pathKey : spaced;
  return pathKey === INSTALL_PATH ? installOf({ ...command, pathKey }) : { ...command, pathKey };
}

function installOf(command: Json, app?: string): Json {
  if (command.values !== undefined && !isObject(command.values)) return command;
  const values = Object.fromEntries(
    Object.entries(command.values ?? {}).map(([field, value]) => [
      field.startsWith(WRONG_STROKE) ? ANSWER_PREFIX + field.slice(WRONG_STROKE.length) : field,
      value,
    ])
  );
  return {
    ...command,
    values: app && isLeftOpen(values[APP_FIELD]) ? { ...values, [APP_FIELD]: app } : values,
  };
}

/** `input` as it was meant; anything that is no form comes back as it is. */
export function meantForm(input: unknown): unknown {
  if (!isObject(input) || !Array.isArray(input.commands)) return input;
  const commands = oneInstall(input.commands.map(named));
  const { links, ...form } = input;
  return links === undefined || commands.length === 1
    ? { ...form, commands }
    : { ...form, commands, links };
}
