import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// i18n stub, return key + interpolated params for assertable error strings
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

// configService used by the command handlers. `resolveRepoRefLocal` (the config-local ref resolver the secret verbs use) reads `getCurrent()`; the mutation gate reads the decrypted config (aliased to the same mock).
const mockGetRepository = vi.hoisted(() => vi.fn());
const mockGetCurrent = vi.hoisted(() => vi.fn());
const mockAddRepository = vi.hoisted(() => vi.fn());
const mockGetResourceState = vi.hoisted(() => vi.fn());

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: mockGetRepository,
    getCurrent: mockGetCurrent,
    // v3: the precondition gate reads the decrypted config; alias it to the same mock so `mockGetCurrent.mockResolvedValue(...)` drives both.
    getDecryptedConfig: mockGetCurrent,
    getResourceState: mockGetResourceState,
    addRepository: mockAddRepository,
    allocateNetworkId: vi.fn().mockResolvedValue(7),
  },
}));

// Storage primitives are mocked separately so individual tests can spy on the actual write/delete calls without going through the resource-state plumbing.
const mockReadRepositorySecret = vi.hoisted(() => vi.fn());
const mockListRepositorySecretKeyModes = vi.hoisted(() => vi.fn());
const mockWriteRepositorySecret = vi.hoisted(() => vi.fn());
const mockDeleteRepositorySecret = vi.hoisted(() => vi.fn());

vi.mock('../../services/repo/repo-secrets-store.js', () => ({
  readRepositorySecret: mockReadRepositorySecret,
  listRepositorySecretKeyModes: mockListRepositorySecretKeyModes,
  writeRepositorySecret: mockWriteRepositorySecret,
  deleteRepositorySecret: mockDeleteRepositorySecret,
}));

// Capture outputService.print and success calls for assertion
const mockPrint = vi.hoisted(() => vi.fn());
const mockSuccess = vi.hoisted(() => vi.fn());
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    print: mockPrint,
    info: vi.fn(),
    warn: vi.fn(),
    success: mockSuccess,
  },
}));

vi.mock('../../services/config/network-id-discovery.js', () => ({
  targetFloor: vi.fn().mockResolvedValue([]),
}));
vi.mock('../../utils/ssh-keygen.js', () => ({
  generateSSHKeyPair: () => ({ privateKey: 'priv', publicKey: 'pub' }),
}));

// Audit log: silence
vi.mock('../../services/core/audit-log.js', () => ({
  auditLog: vi.fn(),
}));

// stdin TTY: a --rotate-secret acknowledgement counts only for a human at an interactive terminal (mutation-gate.ts).
const stdinTty = vi.hoisted(() => ({ value: true }));
vi.mock('node:tty', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:tty')>()),
  isatty: (fd: number) => fd === 0 && stdinTty.value,
}));

// `-` on --value or --current reads stdin (utils/stdin.ts); the tests hand it a value instead of a pipe.
const readStdinValue = vi.hoisted(() => vi.fn());
vi.mock('../../utils/stdin.js', () => ({ readStdinValue }));

const mockIsAgentByAncestry = vi.hoisted(() => vi.fn(() => false));
vi.mock('../../utils/process-ancestry.js', () => ({
  isAgentByAncestry: mockIsAgentByAncestry,
  isOverrideLegitimate: vi.fn(() => true),
  isAncestryVerificationAvailable: vi.fn(() => true),
  _resetAncestryCache: vi.fn(),
  OVERRIDE_VAR_GRAND: 'REDIACC_ALLOW_GRAND_REPO',
}));

vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return {
    ...actual,
    handleError: (e: unknown) => {
      throw e;
    },
  };
});

import { _resetCache } from '../../utils/agent-guard.js';

const { registerRepoSecretCommands } = await import('../repo-secret.js');
const { registerFork } = await import('../repo-fork-registration.js');
const { Command } = await import('commander');

const GUID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const repoRow = { repositoryGuid: GUID };
const config = {
  resources: {
    repositories: { app: { grand: 'latest', tags: { latest: repoRow } } },
  },
};

async function run(args: string[]): Promise<void> {
  const program = new Command();
  registerRepoSecretCommands(program.command('repo'));
  const exitOverride = (cmd: InstanceType<typeof Command>): void => {
    cmd.exitOverride();
    for (const sub of cmd.commands) exitOverride(sub);
  };
  exitOverride(program);
  await program.parseAsync(['node', 'rdc', ...args]);
}

const SET = [
  'repo',
  'secret',
  'set',
  'app',
  '--key',
  'API_KEY',
  '--value',
  'live-value',
  '--current',
  '',
] as const;

describe('repo secret set: the per-key fork policy (PLAN-fu-secrets FK4)', () => {
  beforeEach(() => {
    _resetCache();
    vi.clearAllMocks();
    process.env.REDIACC_AGENT = '1';
    mockGetResourceState.mockResolvedValue({});
    mockGetRepository.mockResolvedValue(repoRow);
    mockGetCurrent.mockResolvedValue(config);
    mockReadRepositorySecret.mockReturnValue(undefined);
  });

  afterEach(() => {
    delete process.env.REDIACC_AGENT;
  });

  it('writes no policy by default, so the key is not carried into a fork', async () => {
    await run([...SET]);
    expect(mockWriteRepositorySecret).toHaveBeenCalledWith(
      expect.anything(),
      'app:latest',
      'API_KEY',
      {
        mode: 'file',
        value: 'live-value',
      }
    );
  });

  it('--fork placeholder is recorded on the entry', async () => {
    await run([...SET, '--fork', 'placeholder']);
    expect(mockWriteRepositorySecret.mock.calls[0]?.[3]).toEqual({
      mode: 'file',
      value: 'live-value',
      fork: 'placeholder',
    });
  });

  it('--fork test-value records the test value beside the policy', async () => {
    await run([...SET, '--fork', 'test-value', '--test-value', 'fake']);
    expect(mockWriteRepositorySecret.mock.calls[0]?.[3]).toEqual({
      mode: 'file',
      value: 'live-value',
      fork: 'test-value',
      testValue: 'fake',
    });
  });

  it('refuses test-value without --test-value, and --test-value under another policy', async () => {
    await expect(run([...SET, '--fork', 'test-value'])).rejects.toThrow(/testValue|test-value/);
    await expect(run([...SET, '--test-value', 'fake'])).rejects.toThrow(/test-value/);
    expect(mockWriteRepositorySecret).not.toHaveBeenCalled();
  });

  it('--test-value - reads the test value from stdin, off argv', async () => {
    readStdinValue.mockResolvedValueOnce('fake-from-stdin');
    await run([...SET, '--fork', 'test-value', '--test-value', '-']);
    expect(mockWriteRepositorySecret.mock.calls[0]?.[3]).toMatchObject({
      fork: 'test-value',
      testValue: 'fake-from-stdin',
    });
  });

  it('refuses --test-value - under another policy before reading stdin (ff9781c5.1)', async () => {
    readStdinValue.mockResolvedValue('fake-from-stdin');
    await expect(run([...SET, '--fork', 'placeholder', '--test-value', '-'])).rejects.toThrow(
      /test-value/
    );
    await expect(run([...SET, '--test-value', '-'])).rejects.toThrow(/test-value/);
    expect(readStdinValue).not.toHaveBeenCalled();
    expect(mockWriteRepositorySecret).not.toHaveBeenCalled();
  });

  it('refuses stdin on both --value and --test-value', async () => {
    const args = SET.map((a) => (a === 'live-value' ? '-' : a));
    await expect(run([...args, '--fork', 'test-value', '--test-value', '-'])).rejects.toThrow(
      /stdinTwice/
    );
    expect(mockWriteRepositorySecret).not.toHaveBeenCalled();
  });

  it('declares none as the --fork default and still stores no policy for it', async () => {
    const program = new Command();
    registerRepoSecretCommands(program.command('repo'));
    const set = program.commands[0]?.commands[0]?.commands.find((c) => c.name() === 'set');
    expect(set?.options.find((o) => o.long === '--fork')?.defaultValue).toBe('none');
    await run([...SET]);
    expect(mockWriteRepositorySecret.mock.calls[0]?.[3]).not.toHaveProperty('fork');
  });

  it('refuses a policy outside none, placeholder and test-value', async () => {
    await expect(run([...SET, '--fork', 'copy'])).rejects.toThrow();
  });

  it('get names the policy only when one is set, and never prints the test value', async () => {
    mockReadRepositorySecret.mockReturnValue({
      mode: 'env',
      value: 'live-value',
      fork: 'test-value',
      testValue: 'fake',
    });
    await run(['repo', 'secret', 'get', 'app', '--key', 'API_KEY']);
    const view = mockPrint.mock.calls[0]?.[0][0];
    expect(view).toMatchObject({
      key: 'API_KEY',
      mode: 'env',
      fork: 'test-value',
    });
    expect(JSON.stringify(view)).not.toMatch(/fake|live-value/);
  });
});

describe('registerFork applies the per-key fork policy', () => {
  it('registers the fork with nothing for none, a marker for placeholder and the test value for test-value', async () => {
    mockGetRepository.mockResolvedValue(undefined);
    const parent = {
      repositoryGuid: GUID,
      tag: 'latest',
      credential: 'c',
      networkId: 1,
      secrets: {
        KEPT_OUT: { mode: 'env' as const, value: 'parent-none' },
        MARKED: {
          mode: 'env' as const,
          value: 'parent-marked',
          fork: 'placeholder' as const,
        },
        TESTED: {
          mode: 'file' as const,
          value: 'parent-tested',
          fork: 'test-value' as const,
          testValue: 'fake',
        },
      },
    };
    await registerFork('app', 'app:dev', 'dev', 'box', parent, false, []);
    const row = mockAddRepository.mock.calls[0]?.[1];
    expect(Object.keys(row.secrets).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'MARKED',
      'TESTED',
    ]);
    expect(row.secrets.TESTED).toEqual({ mode: 'file', value: 'fake' });
    expect(JSON.stringify(row)).not.toMatch(/parent-/);
  });
});
