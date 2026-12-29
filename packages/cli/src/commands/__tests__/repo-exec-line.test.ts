/**
 * What a person reads of a `repo exec` and what the shell in the container gets are the same line, character by
 * character: typed in a terminal, through the executor and through the local MCP server.
 */
import { execFileSync } from 'node:child_process';
import { cliLineOf } from '@rediacc/shared/ai/suggestion';
import { getCommand } from '@rediacc/shared/cli-contract';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecuteOptions } from '../../services/executor/types.js';

const execute = vi.fn((_options: ExecuteOptions) =>
  Promise.resolve({ success: true, exitCode: 0, allSteps: [] })
);
const child = vi.hoisted(() => ({ argv: [] as string[] }));
const refused = vi.hoisted(() => ({ by: undefined as unknown }));

vi.mock('node:child_process', async (original) => ({
  ...(await original<object>()),
  execFile: (
    _file: string,
    argv: string[],
    _options: unknown,
    done: (...all: unknown[]) => void
  ) => {
    child.argv = argv;
    done(null, { stdout: '{"success":true,"data":null}', stderr: '' });
  },
}));
vi.mock('../../services/executor/executor-factory.js', async (original) => ({
  ...(await original<object>()),
  getExecutor: () => ({ execute }),
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  handleError: (error: unknown) => {
    refused.by = error;
  },
}));
vi.mock('../../utils/repo-target.js', async (original) => ({
  ...(await original<object>()),
  resolveRepoRef: (ref: string) =>
    Promise.resolve({ repoKey: ref, machineName: 'm1', kubeCluster: undefined }),
}));
vi.mock('../../utils/command-policy.js', async (original) => ({
  ...(await original<object>()),
  enforceResolvedTarget: () => Promise.resolve(),
}));

const { buildArgv } = await import('../../services/serve/command-dispatch.js');
const { executeRdcCommand, resolveRdcBinary } = await import('../mcp/executor.js');
const { buildAllTools } = await import('../mcp/tools.js');
const { registerRepoContainerCommands } = await import('../repo-container.js');
const { ValidationError } = await import('../../utils/errors.js');

/** Run the words of a line through the real command, and hand back what the shell in the container would get. */
async function sentBy(words: readonly string[]): Promise<unknown> {
  execute.mockClear();
  refused.by = undefined;
  const rdc = new Command('rdc')
    .exitOverride()
    .option('-o, --output <format>')
    .option('--lang <code>')
    .option('-q, --quiet')
    .option('-y, --yes')
    .option('-b, --background')
    .option('--confirm-grand <name>');
  const repo = rdc.command('repo').exitOverride();
  registerRepoContainerCommands(repo);
  for (const command of repo.commands) command.exitOverride();
  await rdc.parseAsync(['node', 'rdc', ...words]);
  return execute.mock.calls.at(-1)?.[0].params?.command;
}

/** The words of a shown line as a shell reads them. */
const readAsShell = (line: string): string[] =>
  execFileSync('bash', ['-c', `printf '%s\\0' ${line}`], {
    encoding: 'utf8',
    env: { ...process.env, LC_ALL: 'C.UTF-8' },
  })
    .split('\0')
    .slice(0, -1);

const shownOf = (cmd: unknown, params: Record<string, unknown> = {}): string =>
  cliLineOf({ pathKey: 'repo exec', params, positionals: { ref: 'shop', cmd } });

const entry = getCommand('repo exec');
if (!entry) throw new Error('repo exec is missing from the contract');
const tool = buildAllTools().find((one) => one.name === 'repo_exec');
if (!tool) throw new Error('repo_exec is missing from the tools');

/** The argv the child of the local MCP server gets for one call of the tool. */
async function childArgvOf(args: Record<string, unknown>): Promise<string[]> {
  const options = { defaultTimeoutMs: 1000, background: true, confirm: 'shop' };
  await executeRdcCommand(tool?.command(args) ?? [], options);
  return child.argv.slice(resolveRdcBinary().prefixArgs.length);
}

const LINES: [string, string][] = [
  ['several commands', 'printf a; printf b && printf c | cat'],
  ['both kinds of quotes', `printf '%s' "a 'b' c" 'd "e" f'`],
  ['a variable and a substitution', 'printf %s "$HOME" $(printf id) `printf x`'],
  ['a backslash', String.raw`printf 'a\n\\' \"b\"`],
  ['a line break', 'printf a\nprintf b\n'],
  ['a tab', 'printf\ta'],
  ['a dash at the beginning', '-n a'],
  ['an option of the command itself', '-c'],
  ['an option of rdc', '--output'],
  ['two dashes', '--'],
  ['two spaces in a row', 'printf  a   b '],
  ['characters outside ASCII', 'printf "żółć € 漢字 😀"'],
  ['control characters', "printf '\u001b[31mred\u0007\u007f' \\ a"],
  ['characters that are not seen', 'printf a\u200bb\u202ec\u0085'],
  ['one program', 'whoami'],
];

beforeEach(() => {
  child.argv = [];
});
afterEach(() => {
  process.exitCode = undefined;
});

describe.each(LINES)('a line with %s', (_, line) => {
  it('is on the card as the shell in the container gets it', async () => {
    const words = readAsShell(shownOf(line));
    expect(words.at(-1)).toBe(line);
    expect(await sentBy(words.slice(1))).toBe(line);
  });

  it('arrives with an option beside it, from the card and through the executor', async () => {
    const params = { container: 'web' };
    expect(await sentBy(readAsShell(shownOf(line, params)).slice(1))).toBe(line);
    expect(await sentBy(buildArgv(entry, params, { ref: 'shop', cmd: line }))).toBe(line);
  });

  it('arrives through the local MCP server, whose own options are read as options', async () => {
    const argv = await childArgvOf({ ref: 'shop', cmd: line, container: 'web' });
    expect(await sentBy(argv)).toBe(line);
  });
});

it('shows a character that nobody sees as its number', () => {
  expect(shownOf("a\u001b[31m'\\")).toBe(String.raw`rdc repo exec shop $'a\x1b[31m\'\\'`);
  expect(shownOf('a\u202eb')).toBe(String.raw`rdc repo exec shop $'a\u202eb'`);
  expect(shownOf('ż 😀')).toBe("rdc repo exec shop 'ż 😀'");
});

describe.each([
  ['no character', ''],
  ['blanks alone', '   '],
  ['line breaks and tabs alone', '\n\t\n'],
])('a line of %s', (_, line) => {
  it.each([
    ['in a terminal', () => ['repo', 'exec', 'shop', '--', line]],
    ['from the card', () => readAsShell(shownOf(line)).slice(1)],
    ['through the executor', () => buildArgv(entry, {}, { ref: 'shop', cmd: line })],
    ['through the local MCP server', () => childArgvOf({ ref: 'shop', cmd: line })],
  ])('is refused before anything is sent, %s', async (_name, words) => {
    expect(await sentBy(await words())).toBeUndefined();
    expect(execute).not.toHaveBeenCalled();
    expect(refused.by).toBeInstanceOf(ValidationError);
    expect(String(refused.by)).toContain('The command for the container is empty.');
  });
});

it('takes several words of which one is empty, or all of them', async () => {
  expect(await sentBy(['repo', 'exec', 'shop', '--', 'printf', '%s', ''])).toBe("'printf' '%s' ''");
  expect(await sentBy(['repo', 'exec', 'shop', '--', '', ''])).toBe("'' ''");
  expect(refused.by).toBeUndefined();
});

it.each([
  ['a sign of the Khmer script', 'printf \u17b4', '17b4'],
  ['an emoji with the sign for its form', 'printf \u2764\ufe0f', 'fe0f'],
])('shows %s as its number, and what is sent is unchanged', async (_, line, code) => {
  const shown = shownOf(line);
  expect(shown).toContain(`\\u${code}`);
  expect(await sentBy(readAsShell(shown).slice(1))).toBe(line);
});

const SEVERAL: [string, string[]][] = [
  ['quotes', ['printf', '%s', `it's "so"`]],
  ['a variable, spaces and a line break', ['printf', '%s', '$HOME  $(printf id)\na']],
  ['a dash at the beginning', ['-n', 'a']],
  ['characters that are not seen', ['printf', '%s', '\u001b[0m\u200b']],
];

describe.each(SEVERAL)('several words with %s', (_, cmd) => {
  it('are on the card as the shell in the container reads them', async () => {
    const words = readAsShell(shownOf(cmd));
    expect(words.slice(-cmd.length)).toEqual(cmd);
    const sent = await sentBy(words.slice(1));
    expect(readAsShell(String(sent))).toEqual(cmd);
    expect(await sentBy(buildArgv(entry, {}, { ref: 'shop', cmd }))).toBe(sent);
  });
});

describe('the shell in the container', () => {
  const inShell = async (...cmd: string[]) =>
    execFileSync('/bin/sh', ['-c', String(await sentBy(['repo', 'exec', 'shop', '--', ...cmd]))], {
      encoding: 'utf8',
    });

  it('runs a line given as one word', async () => {
    expect(await inShell("printf '%s-%s' a b")).toBe('a-b');
    expect(await inShell("printf '%s' \"it's\"; printf .")).toBe("it's.");
  });

  it('runs several words as one command, none of them split', async () => {
    expect(await inShell('printf', '%s-%s', 'a b', '; printf c')).toBe('a b-; printf c');
  });
});
