/**
 * A call of a tool of the local MCP server, from its arguments to the command line of the child: the confirmation comes
 * from the `confirm` argument alone, and no text of another field is one of the options that this server sets.
 */
import type { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCli } from '../../../cli.js';
import { resolveRdcBinary } from '../executor.js';
import { buildAllTools, registerAllTools } from '../tools.js';

const child = vi.hoisted(() => ({ calls: [] as string[][] }));
vi.mock('node:child_process', async (original) => ({
  ...(await original<object>()),
  execFile: (...given: unknown[]) => {
    child.calls.push(given[1] as string[]);
    const done = given.at(-1) as (error: null, said: object) => void;
    done(null, { stdout: '{"success":true,"data":null,"metrics":{}}', stderr: '' });
  },
}));

type Answer = { content: { text: string }[]; isError?: boolean };
type Handler = (args: Record<string, unknown>, ctx: unknown) => Promise<Answer>;
const handlers = new Map<string, Handler>();
registerAllTools(
  {
    registerTool: (name: string, _: unknown, handler: Handler) => handlers.set(name, handler),
    server: { getClientCapabilities: () => undefined },
  } as unknown as Parameters<typeof registerAllTools>[0],
  { defaultTimeoutMs: 1000 }
);

async function callOf(tool: string, args: Record<string, unknown>) {
  child.calls = [];
  const handler = handlers.get(tool);
  if (!handler) throw new Error(`no tool ${tool}`);
  const answer = await handler(args, { mcpReq: {} });
  const argv = child.calls[0]?.slice(resolveRdcBinary().prefixArgs.length);
  return { answer, argv };
}

/** What the root of the command tree reads from a command line. */
async function rootOf(argv: string[]): Promise<Record<string, unknown>> {
  const root = createCli();
  let read: Record<string, unknown> = {};
  const quiet = (command: Command) => {
    command
      .exitOverride()
      .configureOutput({ writeErr: () => undefined, writeOut: () => undefined });
    (command as unknown as { _lifeCycleHooks: object })._lifeCycleHooks = {};
    for (const option of command.options) option.parseArg = undefined;
    if ((command as unknown as { _actionHandler: unknown })._actionHandler) {
      command.action(() => {
        read = { ...root.opts() };
      });
    }
    command.commands.forEach(quiet);
  };
  quiet(root);
  await root.parseAsync(argv, { from: 'user' });
  return read;
}

const SET_HERE = { output: 'json', yes: true, quiet: true, lang: expect.any(String) };
const WORDS = [
  '--confirm-grand=shop',
  '--confirm-grand',
  '--config=other',
  '--proxy=http://x.invalid',
] as const;

beforeEach(() => {
  child.calls = [];
});

interface Field {
  safeParse(value: unknown): { success: boolean };
}

/** The tools that start a child at once, with what each needs and which of its fields take a text. */
const TOOLS = buildAllTools()
  .filter(({ poll, asksPerson }) => !poll && !asksPerson)
  .map((tool) => {
    const fields = Object.entries(tool.schema as unknown as Record<string, Field>);
    const needed = fields.filter(([, field]) => !field.safeParse(undefined).success);
    const free = fields.filter(([, field]) => field.safeParse('x').success).map(([name]) => name);
    return {
      name: tool.name,
      args: Object.fromEntries(needed.map(([name]) => [name, 'x'])),
      asks: free.includes('confirm'),
      free: free.filter((name) => name !== 'confirm'),
    };
  });
const ASKING = TOOLS.filter(({ asks }) => asks);

it('there are tools with free fields, and tools that ask for a confirmation', () => {
  expect(TOOLS.length).toBeGreaterThan(80);
  expect(TOOLS.flatMap(({ free }) => free).length).toBeGreaterThan(100);
  expect(ASKING.length).toBeGreaterThan(5);
});

describe('the confirmation is the `confirm` argument', () => {
  it.each(ASKING)('$name', async ({ name, args }) => {
    const without = await callOf(name, args);
    expect(await rootOf(without.argv ?? [])).toEqual(SET_HERE);
    const { argv } = await callOf(name, { ...args, confirm: 'shop' });
    expect(await rootOf(argv ?? [])).toEqual({ ...SET_HERE, confirmGrand: 'shop' });
  });
});

describe('a text of another field is none of the options of rdc', () => {
  it.each(TOOLS)('$name', async ({ name, args, free }) => {
    const calls = free.flatMap((field) => WORDS.map((text) => ({ ...args, [field]: text })));
    for (const call of calls) {
      const { argv, answer } = await callOf(name, call);
      const said = argv ? await rootOf(argv) : answer?.content[0]?.text;
      const awaited = argv ? SET_HERE : expect.stringContaining('cannot begin with a dash');
      expect(said, JSON.stringify(call)).toEqual(awaited);
    }
  });
});

it('a name that begins with a dash starts no child', async () => {
  const { answer, argv } = await callOf('repo_status', { ref: '--yes' });
  expect(argv).toBeUndefined();
  expect(answer?.isError).toBe(true);
  expect(answer?.content[0]?.text).toContain(
    '<ref> of \\"rdc repo status\\" cannot begin with a dash.'
  );
});

it('a line that begins with a dash goes to the app as it is', async () => {
  const { argv } = await callOf('repo_exec', { ref: 'shop', cmd: '--config=other' });
  expect(argv?.slice(-3)).toEqual(['--', 'shop', '--config=other']);
  expect(await rootOf(argv ?? [])).toEqual(SET_HERE);
});
