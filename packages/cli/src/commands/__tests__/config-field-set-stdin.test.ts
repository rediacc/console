import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// `config field set --new -` reads the value from stdin (keeps a secret off argv); any other `--new` value is taken literally and never touches stdin. All values here are synthetic.

const { state } = vi.hoisted(() => ({
  state: {
    stdin: '' as string,
    agent: false,
    applied: [] as unknown[],
    config: {
      schemaVersion: 3,
      id: 'cfg-id',
      version: 1,
      defaults: { language: 'en' },
      credentials: { cfDnsApiToken: 'old-token' },
    },
  },
}));

const readStdinValue = vi.hoisted(() => vi.fn());
const isatty = vi.hoisted(() => vi.fn((_fd: number) => false));
vi.mock('node:tty', async (original) => ({
  ...(await original<typeof import('node:tty')>()),
  isatty,
}));
const askPassword = vi.hoisted(() => vi.fn());
vi.mock('../../utils/prompt.js', () => ({ askPassword }));
vi.mock('../../utils/stdin.js', () => ({ readStdinValue }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getCurrent: vi.fn(async () => state.config), getCurrentName: () => 'test' },
}));
vi.mock('../../services/config/synced-write.js', () => ({
  updateConfigAtPointer: vi.fn((_name: string, _pointer: string, fn: (c: unknown) => unknown) => {
    state.applied.push(fn(state.config));
    return Promise.resolve();
  }),
}));
vi.mock('../../services/core/audit-log.js', () => ({ auditLog: vi.fn() }));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => state.agent }));
vi.mock('../../utils/errors.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/errors.js')>();
  return {
    ...actual,
    handleError: vi.fn((e: unknown) => {
      throw e instanceof Error ? e : new Error(String(e));
    }),
  };
});

const { Command } = await import('commander');
const { registerFieldCommands } = await import('../config/field.js');
const { createOutputState, runInRequestContext } = await import(
  '../../services/core/request-context.js'
);

async function field(argv: string[]): Promise<void> {
  const program = new Command();
  const config = program.command('config');
  registerFieldCommands(config, program);
  await program.parseAsync(['config', 'field', ...argv], { from: 'user' });
}

async function fieldSet(newValue: string): Promise<void> {
  await field(['set', '--pointer', '/defaults/language', '--new', newValue]);
}

const TOKEN = '/credentials/cfDnsApiToken';

const languageOf = (applied: unknown): unknown =>
  (applied as { defaults: { language: unknown } }).defaults.language;

describe('config field set --new', () => {
  beforeEach(() => {
    state.applied.length = 0;
    readStdinValue.mockReset();
  });

  it('`-` takes the value from stdin', async () => {
    readStdinValue.mockResolvedValue('from-stdin');
    await fieldSet('-');
    expect(readStdinValue).toHaveBeenCalledTimes(1);
    expect(languageOf(state.applied[0])).toBe('from-stdin');
  });

  it('a literal value is used as given and stdin is never read', async () => {
    await fieldSet('de');
    expect(readStdinValue).not.toHaveBeenCalled();
    expect(languageOf(state.applied[0])).toBe('de');
  });

  it('only a lone `-` selects stdin: `--` and `-x` stay literal', async () => {
    await fieldSet('-x');
    expect(readStdinValue).not.toHaveBeenCalled();
    expect(languageOf(state.applied[0])).toBe('-x');
    await fieldSet('--');
    expect(readStdinValue).not.toHaveBeenCalled();
    expect(languageOf(state.applied[1])).toBe('--');
  });
});

describe('config field rotate --new, by a person', () => {
  const tty = [process.stdin, process.stderr].map(
    (stream) => [stream, Object.getOwnPropertyDescriptor(stream, 'isTTY')] as const
  );
  /** Which of the two is a terminal. A pipe is one that is not. */
  const terminal = (stdin: boolean, stderr = stdin) => {
    Object.defineProperty(process.stdin, 'isTTY', { value: stdin, configurable: true });
    Object.defineProperty(process.stderr, 'isTTY', { value: stderr, configurable: true });
    isatty.mockImplementation((fd: number) => (fd === process.stderr.fd ? stderr : stdin));
  };
  const tokenOf = (applied: unknown): unknown =>
    (applied as { credentials: { cfDnsApiToken: unknown } }).credentials.cfDnsApiToken;
  beforeEach(() => {
    state.applied.length = 0;
    readStdinValue.mockReset();
    askPassword.mockReset();
    state.agent = false;
    terminal(true);
  });
  afterEach(() => {
    state.agent = false;
    isatty.mockReset();
    isatty.mockReturnValue(false);
    for (const [stream, was] of tty) {
      if (was) Object.defineProperty(stream, 'isTTY', was);
      else Reflect.deleteProperty(stream, 'isTTY');
    }
  });

  it('`-` at a terminal asks without showing the value, and never becomes the secret itself', async () => {
    askPassword.mockResolvedValue('typed-token');
    await field(['rotate', '--pointer', TOKEN, '--new', '-']);
    expect(askPassword).toHaveBeenCalledWith(expect.stringContaining(TOKEN));
    expect(readStdinValue).not.toHaveBeenCalled();
    expect(state.applied.map(tokenOf)).toEqual(['typed-token']);
  });

  it('`-` reads a pipe and asks nothing, with the terminal of the person on stderr', async () => {
    terminal(false, true);
    readStdinValue.mockResolvedValue('piped-token');
    await field(['rotate', '--pointer', TOKEN, '--new', '-']);
    expect(askPassword).not.toHaveBeenCalled();
    expect(state.applied.map(tokenOf)).toEqual(['piped-token']);
  });

  it('a value on the command line is refused when stdin is no terminal', async () => {
    terminal(false, true);
    await expect(field(['rotate', '--pointer', TOKEN, '--new', 'given-token'])).rejects.toThrow(
      /for a person/
    );
    expect(state.applied).toHaveLength(0);
  });

  it('a pipe without any terminal is refused before it is read', async () => {
    terminal(false);
    await expect(field(['rotate', '--pointer', TOKEN, '--new', '-'])).rejects.toThrow(
      /for a person/
    );
    expect(readStdinValue).not.toHaveBeenCalled();
    expect(state.applied).toHaveLength(0);
  });

  it('an AI is refused with a pipe and at a terminal, before anything is read', async () => {
    state.agent = true;
    for (const stdin of [false, true]) {
      terminal(stdin, true);
      await expect(field(['rotate', '--pointer', TOKEN, '--new', '-'])).rejects.toThrow(
        /for a person/
      );
    }
    expect(readStdinValue).not.toHaveBeenCalled();
    expect(askPassword).not.toHaveBeenCalled();
    expect(state.applied).toHaveLength(0);
  });

  it('a served request is refused with a pipe too', async () => {
    terminal(false, true);
    const request = { output: createOutputState(), stdout: [], stderr: [] };
    await expect(
      runInRequestContext(request, () => field(['rotate', '--pointer', TOKEN, '--new', '-']))
    ).rejects.toThrow(/for a person/);
    expect(readStdinValue).not.toHaveBeenCalled();
    expect(state.applied).toHaveLength(0);
  });

  it('an empty answer and an empty pipe change nothing', async () => {
    askPassword.mockResolvedValue('');
    await expect(field(['rotate', '--pointer', TOKEN, '--new', '-'])).rejects.toThrow(/empty/);
    terminal(false, true);
    readStdinValue.mockResolvedValue('');
    await expect(field(['rotate', '--pointer', TOKEN, '--new', '-'])).rejects.toThrow(/empty/);
    expect(state.applied).toHaveLength(0);
  });

  it('a literal value is used as given (control)', async () => {
    await field(['rotate', '--pointer', TOKEN, '--new', 'given-token']);
    expect(readStdinValue).not.toHaveBeenCalled();
    expect(state.applied.map(tokenOf)).toEqual(['given-token']);
  });
});

describe('config field set|unset --current', () => {
  beforeEach(() => {
    state.applied.length = 0;
    readStdinValue.mockReset();
  });

  it('`--current -` takes the knowledge proof from stdin', async () => {
    readStdinValue.mockResolvedValue('old-token');
    await field(['set', '--pointer', TOKEN, '--new', 'new-token', '--current', '-']);
    expect(readStdinValue).toHaveBeenCalledTimes(1);
    expect(state.applied).toHaveLength(1);
  });

  it('a wrong value on stdin fails the knowledge gate (control)', async () => {
    readStdinValue.mockResolvedValue('not-the-token');
    await expect(
      field(['set', '--pointer', TOKEN, '--new', 'new-token', '--current', '-'])
    ).rejects.toThrow();
    expect(state.applied).toHaveLength(0);
  });

  it('a literal --current never reads stdin', async () => {
    await field(['set', '--pointer', TOKEN, '--new', 'new-token', '--current', 'old-token']);
    expect(readStdinValue).not.toHaveBeenCalled();
    expect(state.applied).toHaveLength(1);
  });

  it('refuses `-` on both --new and --current, before reading stdin', async () => {
    await expect(
      field(['set', '--pointer', TOKEN, '--new', '-', '--current', '-'])
    ).rejects.toThrow(/stdin/);
    expect(readStdinValue).not.toHaveBeenCalled();
    expect(state.applied).toHaveLength(0);
  });

  it('`unset --current -` takes the proof from stdin', async () => {
    readStdinValue.mockResolvedValue('old-token');
    await field(['unset', '--pointer', TOKEN, '--current', '-']);
    expect(readStdinValue).toHaveBeenCalledTimes(1);
    expect(state.applied).toHaveLength(1);
  });
});
