/**
 * The text of a call reaches the command as that text, whatever it looks like: every free field of every tool of the
 * local MCP server and of every command the executor serves, read by the real command tree.
 */
import { CLI_CONTRACT, type ContractCommand } from '@rediacc/shared/cli-contract';
import type { Command } from 'commander';
import { afterEach, describe, expect, it } from 'vitest';
import { createCli } from '../../../cli.js';
import { buildArgv, CommandRejected } from '../../../services/serve/command-dispatch.js';
import { buildAllTools } from '../tools.js';

const PLAIN = 'plainword';
const TEXTS = [
  '--confirm-grand',
  '--confirm-grand=shop',
  '--yes',
  '-y',
  '--config',
  '--config=other',
  '--proxy=http://127.0.0.1:1',
  '--background',
  '--help',
  '--',
] as const;

interface Read {
  path: string;
  words: unknown;
  options: unknown;
  ofRdc: unknown;
}

const said: { read?: Read } = {};
const tree = createCli();

/** The tree as it is, with every value taken as it comes and nothing run. */
function onlyReads(command: Command, path: string[]): void {
  command.exitOverride().configureOutput({ writeOut: () => undefined, writeErr: () => undefined });
  (command as unknown as { _lifeCycleHooks: object })._lifeCycleHooks = {};
  for (const option of command.options) option.parseArg = undefined;
  if ((command as unknown as { _actionHandler: unknown })._actionHandler) {
    command.action(() => {
      said.read = {
        path: path.join(' '),
        words: command.processedArgs,
        options: { ...command.opts() },
        ofRdc: { ...tree.opts() },
      };
    });
  }
  for (const child of command.commands) onlyReads(child, [...path, child.name()]);
}
onlyReads(tree, []);

async function readOf(argv: readonly string[]): Promise<Read | undefined> {
  said.read = undefined;
  await tree.parseAsync(['node', 'rdc', ...argv]);
  return JSON.parse(JSON.stringify(said.read)) as Read | undefined;
}

/** What was read with the plain word, with the text in its place. */
const withText = (read: Read | undefined, text: string): unknown =>
  JSON.parse(JSON.stringify(read).replaceAll(PLAIN, text));

const taken = (schema: unknown, value: unknown): boolean =>
  (schema as { safeParse: (value: unknown) => { success: boolean } }).safeParse(value).success;

const TOOLS = buildAllTools().map((tool) => {
  const fields = Object.entries(tool.schema);
  const needed = Object.fromEntries(
    fields.filter(([, schema]) => !taken(schema, undefined)).map(([name]) => [name, 'x'])
  );
  // `confirm` is no text for the command: the server itself reads it (field-is-no-option.test.ts).
  const free = fields
    .filter(([name, schema]) => name !== 'confirm' && taken(schema, PLAIN))
    .map(([name]) => name);
  return [tool.name, { tool, needed, free }] as const;
});

const optionsOf = (entry: ContractCommand) =>
  entry.options.filter((one) => one.valueTaking && one.choices === undefined);

const SERVED = CLI_CONTRACT.commands
  .filter((entry) => entry.proxyCapable)
  .map((entry) => [entry.pathKey, entry] as const);

afterEach(() => {
  process.exitCode = undefined;
});

it('there are tools, fields and commands to look at', () => {
  expect(TOOLS.flatMap(([, { free }]) => free).length).toBeGreaterThan(100);
  expect(SERVED.length).toBeGreaterThan(50);
});

describe('a text in a field of a tool', () => {
  it.each(TOOLS)('%s', async (_, { tool, needed, free }) => {
    for (const field of free) {
      const plain = await readOf(tool.command({ ...needed, [field]: PLAIN }));
      expect(JSON.stringify(plain), field).toContain(PLAIN);
      for (const text of TEXTS) {
        const read = await readOf(tool.command({ ...needed, [field]: text }));
        expect(read, `${field}: ${text}`).toEqual(withText(plain, text));
      }
    }
  });
});

/** The argv of a served call, or undefined where the executor refuses the value itself. */
function served(entry: ContractCommand, field: string, value: string): string[] | undefined {
  const bag = (all: { name: string }[]) => all.map(({ name }) => name);
  const positionals = Object.fromEntries(
    bag(entry.positionals.filter((one) => one.required)).map((name) => [name, 'x'])
  );
  const params = Object.fromEntries(
    bag(entry.options.filter((one) => one.mandatory).map((one) => ({ name: one.long }))).map(
      (name) => [name, 'x']
    )
  );
  const isPositional = entry.positionals.some((one) => one.name === field);
  Object.assign(isPositional ? positionals : params, { [field]: value });
  try {
    return buildArgv(entry, params, positionals);
  } catch (error) {
    if (error instanceof CommandRejected) return undefined;
    throw error;
  }
}

describe('a text in a field of a served command', () => {
  it.each(SERVED)('%s', async (_, entry) => {
    const fields = [
      ...entry.positionals.map(({ name }) => name),
      ...optionsOf(entry).map(({ long }) => long),
    ];
    for (const field of fields.filter((name) => served(entry, name, PLAIN))) {
      const plain = await readOf(served(entry, field, PLAIN) ?? []);
      for (const text of TEXTS.filter((one) => served(entry, field, one))) {
        const read = await readOf(served(entry, field, text) ?? []);
        expect(read, `${field}: ${text}`).toEqual(withText(plain, text));
      }
    }
  });
});
