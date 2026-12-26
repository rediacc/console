import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// `config field set --new -` reads the value from stdin (keeps a secret off argv); any other `--new` value is taken literally and never touches stdin. All values here are synthetic.

const { state } = vi.hoisted(() => ({
  state: {
    stdin: '' as string,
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
const isatty = vi.hoisted(() => vi.fn(() => false));
vi.mock('node:tty', async (original) => ({
  ...(await original<typeof import('node:tty')>()),
  isatty,
}));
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
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => false }));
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

describe('config field rotate --new, by a person at a terminal', () => {
  const tty = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
  const tokenOf = (applied: unknown): unknown =>
    (applied as { credentials: { cfDnsApiToken: unknown } }).credentials.cfDnsApiToken;
  beforeEach(() => {
    state.applied.length = 0;
    readStdinValue.mockReset();
    Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
    isatty.mockReturnValue(true);
  });
  afterEach(() => {
    isatty.mockReturnValue(false);
    if (tty) Object.defineProperty(process.stdin, 'isTTY', tty);
    else Reflect.deleteProperty(process.stdin, 'isTTY');
  });

  it('`-` takes the value from stdin and never becomes the secret itself', async () => {
    readStdinValue.mockResolvedValue('typed-token');
    await field(['rotate', '--pointer', TOKEN, '--new', '-']);
    expect(readStdinValue).toHaveBeenCalledTimes(1);
    expect(state.applied.map(tokenOf)).toEqual(['typed-token']);
  });

  it('an empty stdin changes nothing', async () => {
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
