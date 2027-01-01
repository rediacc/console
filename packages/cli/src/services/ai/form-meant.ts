/**
 * A form as a small model meant it, where the way it wrote it leaves no doubt. Each of these would be refused and cost a
 * round, or leave a form that cannot run:
 *   - the fields of its one command joined by `links`, which join fields of several commands
 *   - one install in several parts, each with some of the answers
 *   - a command by the name of its tool (`repo_create`), or with the app behind it (`blueprint install wordpress`)
 *   - an answer with the wrong stroke (`answer_domain`)
 *   - an answer in a wrapping, `{ value: "mail" }`, or a machine in place of the description of its field
 *   - the description of a field, or `{}`, where its answer belongs, which leaves the field open
 *   - a `repo create` beside the install that makes the same repository
 *   - an install without its app, which its own title or heading names
 *   - an install without a name for the new repository: it gets the app's own, or the next free one, for the person to change
 * Nothing else is guessed: two installs that differ in any answer stay two, and a word that is no command stays what it is.
 */
import { ANSWER_PREFIX, APP_FIELD, INSTALL_PATH } from '@rediacc/shared/ai/form-asks';
import { getCommand } from '@rediacc/shared/cli-contract';

type Json = Record<string, unknown>;

/** What the form cannot know by itself: the apps on offer, and the names of the machines and repositories there are. */
export interface KnownNames {
  apps: readonly string[];
  machines: ReadonlySet<string>;
  repositories: ReadonlySet<string>;
}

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

const isInstall = (command: unknown): command is Json =>
  isObject(command) && command.pathKey === INSTALL_PATH;
const valuesOf = ({ values }: Json): Json => (isObject(values) ? values : {});

/** The parts of one install as one command; commands that are more than that come back as they are. */
function oneInstall(commands: unknown[]): unknown[] {
  if (commands.length < 2 || !commands.every(isInstall)) return commands;
  const [first, ...more] = commands;
  let values: Json | undefined = valuesOf(first);
  for (const part of more) values = values && together(values, valuesOf(part));
  return values ? [{ ...first, values }] : commands;
}

/** Whether a `repo create` makes what the install makes itself. */
function isMadeBy(install: Json, command: unknown): boolean {
  if (!isObject(command) || command.pathKey !== 'repo create') return false;
  const { repo, machine } = valuesOf(install);
  const made = valuesOf(command);
  return !isLeftOpen(repo) && made.name === repo && made.machine === machine;
}

/** An install alone, where all that stands beside it is the making of its own repository. */
function installAlone(commands: unknown[]): unknown[] {
  const [install, ...more] = commands.filter(isInstall);
  if (!install || more.length > 0) return commands;
  const isRest = (command: unknown) => command === install || isMadeBy(install, command);
  return commands.every(isRest) ? [install] : commands;
}

const WRONG_STROKE = ANSWER_PREFIX.replace('-', '_');

/** `blueprint install wordpress` names the app where the command stands. */
function appInName(pathKey: string): string | undefined {
  const [app, ...more] = pathKey.startsWith(`${INSTALL_PATH} `)
    ? pathKey.slice(INSTALL_PATH.length + 1).split(' ')
    : [];
  return more.length === 0 && app ? app : undefined;
}

/**
 * The answer in the schema of a field, `{ description, type }`, that stands where the answer belongs: what it wraps as
 * `value`, or a machine that there is. Undefined for a schema that holds none; every other value stays as it is.
 */
function unwrapped(given: unknown, { machines }: KnownNames): unknown {
  if (!isObject(given)) return given;
  const { value, description } = given;
  if (typeof value === 'string' || typeof value === 'number') return value;
  if (typeof description === 'string') return machines.has(description) ? description : undefined;
  return Object.keys(given).length === 0 ? undefined : given;
}

function withoutSchemas(command: Json, known: KnownNames): Json {
  if (!isObject(command.values)) return command;
  const answers = Object.entries(command.values)
    .map(([field, given]) => [field, unwrapped(given, known)] as const)
    .filter(
      ([field, answer]) => answer !== undefined || isLeftOpen((command.values as Json)[field])
    );
  return { ...command, values: Object.fromEntries(answers) };
}

/** A command under its own name, and its answers under the names of their fields. */
function named(given: unknown, known: KnownNames): unknown {
  if (!isObject(given) || typeof given.pathKey !== 'string') return given;
  const command = { ...withoutSchemas(given, known), pathKey: given.pathKey };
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

/** The one app that words name; undefined for none, and for two. */
function appInWords(words: readonly unknown[], apps: readonly string[]): string | undefined {
  const text = words.filter((word) => typeof word === 'string').join(' | ');
  const said = `-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-`;
  const [app, ...more] = apps.filter((one) => said.includes(`-${one}-`));
  return more.length === 0 ? app : undefined;
}

/** `app`, or `app-2` and so on, whichever no repository has. */
function freeName(app: string, taken: ReadonlySet<string>): string {
  let name = app;
  for (let next = 2; taken.has(name); next++) name = `${app}-${next}`;
  return name;
}

/** The install with its app and a name for the new repository, where the form or the config leaves no doubt. */
function completed(command: unknown, said: readonly unknown[], known: KnownNames): unknown {
  if (!isInstall(command)) return command;
  const values = { ...valuesOf(command) };
  if (isLeftOpen(values[APP_FIELD])) {
    const app = appInWords(said, known.apps);
    if (app !== undefined) values[APP_FIELD] = app;
  }
  const app = values[APP_FIELD];
  if (isLeftOpen(values.repo) && typeof app === 'string' && known.apps.includes(app)) {
    values.repo = freeName(app, known.repositories);
  }
  return { ...command, values };
}

/** `input` as it was meant; anything that is no form comes back as it is. */
export function meantForm(input: unknown, known: KnownNames): unknown {
  if (!isObject(input) || !Array.isArray(input.commands)) return input;
  const parts = input.commands.map((command) => named(command, known));
  const said = [input.title, ...parts.map((part) => (isObject(part) ? part.heading : undefined))];
  const joined = oneInstall(installAlone(parts));
  const commands = joined.length === 1 ? [completed(joined[0], said, known)] : joined;
  const { links, ...form } = input;
  return links === undefined || commands.length === 1
    ? { ...form, commands }
    : { ...form, commands, links };
}
