/**
 * The per-key audit event of `rdc repo secret set|unset` (PLAN-fu-secrets FK3, ruling F11): the key name and a change
 * counter, never the value or a digest, in the printed event and in every row of the real hash-chained audit log.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { consoleSecretChangedData } from '@rediacc/shared';
import { canonicalJson } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const mockGetRepository = vi.hoisted(() => vi.fn());
const mockGetCurrent = vi.hoisted(() => vi.fn());
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: mockGetRepository,
    getCurrent: mockGetCurrent,
    getDecryptedConfig: mockGetCurrent,
    getResourceState: vi.fn(async () => ({})),
  },
}));

const mockReadRepositorySecret = vi.hoisted(() => vi.fn());
const mockWriteRepositorySecret = vi.hoisted(() => vi.fn());
const mockDeleteRepositorySecret = vi.hoisted(() => vi.fn());
const mockListRepositorySecretKeyModes = vi.hoisted(() => vi.fn(() => [] as unknown[]));
vi.mock('../../services/repo/repo-secrets-store.js', () => ({
  readRepositorySecret: mockReadRepositorySecret,
  listRepositorySecretKeyModes: mockListRepositorySecretKeyModes,
  writeRepositorySecret: mockWriteRepositorySecret,
  deleteRepositorySecret: mockDeleteRepositorySecret,
}));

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

// A --rotate-secret acknowledgement counts only for a human at an interactive terminal.
vi.mock('node:tty', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:tty')>()),
  isatty: (fd: number) => fd === 0,
}));

vi.mock('../../utils/process-ancestry.js', () => ({
  isAgentByAncestry: vi.fn(() => false),
  isOverrideLegitimate: vi.fn(() => true),
  isAncestryVerificationAvailable: vi.fn(() => true),
  _resetAncestryCache: vi.fn(),
  OVERRIDE_VAR_GRAND: 'REDIACC_ALLOW_GRAND_REPO',
}));

const format = vi.hoisted(() => ({ value: 'json' as string }));
vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return {
    ...actual,
    getOutputFormat: () => format.value,
    handleError: (e: unknown) => {
      throw e;
    },
  };
});

import { shortFingerprint } from '../../schema/fingerprint.js';
import { _resetCache } from '../../utils/agent-guard.js';

/** The mutation gate's digest of a value (mutation-gate.ts digestForPointer). */
const sha256 = (value: string) => createHash('sha256').update(canonicalJson(value)).digest('hex');

const { registerRepoSecretCommands } = await import('../repo-secret.js');
const { Command } = await import('commander');

const AGENT_KEYS = [
  'REDIACC_AGENT',
  'CLAUDECODE',
  'GEMINI_CLI',
  'COPILOT_CLI',
  'CURSOR_TRACE_ID',
] as const;
const CONFIG_ID = '00000000-0000-0000-0000-0000000000a1';
const OLD_VALUE = 'old-SECRET-7d1e-value';
const NEW_VALUE = 'new-SECRET-4b2a-value';

function config(secrets: Record<string, { mode: string; value: string }>) {
  return {
    schemaVersion: 3,
    id: CONFIG_ID,
    version: 4,
    resources: {
      repositories: {
        app: {
          grand: 'latest',
          tags: { latest: { repositoryGuid: 'g-1', secrets } },
        },
      },
    },
  };
}

async function run(args: string[]): Promise<void> {
  const program = new Command();
  registerRepoSecretCommands(program.command('repo'));
  const exit = (cmd: InstanceType<typeof Command>): void => {
    cmd.exitOverride();
    for (const sub of cmd.commands) exit(sub);
  };
  exit(program);
  await program.parseAsync(['node', 'rdc', ...args]);
}

/** Every printed secret event, in call order. */
function printedEvents(): { type: string; data: Record<string, unknown> }[] {
  return mockPrint.mock.calls
    .map((c) => c[0] as { type?: string; data?: Record<string, unknown> })
    .filter((p) => p?.type === 'console.secret.changed') as {
    type: string;
    data: Record<string, unknown>;
  }[];
}

describe('rdc repo secret per-key audit event', () => {
  const envBackup: Record<string, string | undefined> = {};
  let xdg: string;

  beforeEach(() => {
    _resetCache();
    vi.clearAllMocks();
    format.value = 'json';
    for (const k of [...AGENT_KEYS, 'XDG_CONFIG_HOME']) envBackup[k] = process.env[k];
    for (const k of AGENT_KEYS) delete process.env[k];
    xdg = mkdtempSync(join(tmpdir(), 'rdc-secret-audit-'));
    process.env.XDG_CONFIG_HOME = xdg;
  });

  afterEach(() => {
    for (const [k, v] of Object.entries(envBackup)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(xdg, { recursive: true, force: true });
  });

  const auditText = () => readFileSync(join(xdg, 'rediacc', 'audit.log.jsonl'), 'utf8');

  it('set, rotate and unset each print one event naming the key with a rising change counter', async () => {
    mockGetRepository.mockResolvedValue({});
    mockReadRepositorySecret.mockReturnValue(undefined);
    mockGetCurrent.mockResolvedValue(config({}));
    await run([
      'repo',
      'secret',
      'set',
      'app',
      '--key',
      'DB_PASSWORD',
      '--value',
      OLD_VALUE,
      '--mode',
      'env',
      '--current',
      '',
    ]);

    mockReadRepositorySecret.mockReturnValue({ mode: 'env', value: OLD_VALUE });
    mockGetCurrent.mockResolvedValue(config({ DB_PASSWORD: { mode: 'env', value: OLD_VALUE } }));
    await run([
      'repo',
      'secret',
      'set',
      'app',
      '--key',
      'DB_PASSWORD',
      '--value',
      NEW_VALUE,
      '--mode',
      'env',
      '--rotate-secret',
    ]);

    mockReadRepositorySecret.mockReturnValue({ mode: 'env', value: NEW_VALUE });
    mockGetCurrent.mockResolvedValue(config({ DB_PASSWORD: { mode: 'env', value: NEW_VALUE } }));
    await run(['repo', 'secret', 'unset', 'app', '--key', 'DB_PASSWORD', '--current', NEW_VALUE]);

    const events = printedEvents();
    expect(events.map((e) => e.data)).toEqual([
      {
        repository: 'app',
        tag: 'latest',
        key: 'DB_PASSWORD',
        action: 'set',
        mode: 'env',
        change: 1,
      },
      {
        repository: 'app',
        tag: 'latest',
        key: 'DB_PASSWORD',
        action: 'rotate',
        mode: 'env',
        change: 2,
      },
      {
        repository: 'app',
        tag: 'latest',
        key: 'DB_PASSWORD',
        action: 'unset',
        mode: null,
        change: 3,
      },
    ]);
    for (const e of events) expect(consoleSecretChangedData.safeParse(e.data).success).toBe(true);
  });

  it('counts each key on its own', async () => {
    mockGetRepository.mockResolvedValue({});
    mockReadRepositorySecret.mockReturnValue(undefined);
    mockGetCurrent.mockResolvedValue(config({}));
    await run([
      'repo',
      'secret',
      'set',
      'app',
      '--key',
      'A_KEY',
      '--value',
      OLD_VALUE,
      '--current',
      '',
    ]);
    await run([
      'repo',
      'secret',
      'set',
      'app',
      '--key',
      'B_KEY',
      '--value',
      OLD_VALUE,
      '--current',
      '',
    ]);
    expect(printedEvents().map((e) => [e.data.key, e.data.change])).toEqual([
      ['A_KEY', 1],
      ['B_KEY', 1],
    ]);
  });

  it('a refused change prints no event and does not advance the counter', async () => {
    mockGetRepository.mockResolvedValue({});
    mockReadRepositorySecret.mockReturnValue({ mode: 'env', value: OLD_VALUE });
    mockGetCurrent.mockResolvedValue(config({ DB_PASSWORD: { mode: 'env', value: OLD_VALUE } }));
    await expect(
      run([
        'repo',
        'secret',
        'set',
        'app',
        '--key',
        'DB_PASSWORD',
        '--value',
        NEW_VALUE,
        '--current',
        'wrong',
      ])
    ).rejects.toThrow();
    expect(printedEvents()).toHaveLength(0);
    await run([
      'repo',
      'secret',
      'set',
      'app',
      '--key',
      'DB_PASSWORD',
      '--value',
      NEW_VALUE,
      '--current',
      OLD_VALUE,
    ]);
    expect(printedEvents().map((e) => e.data.change)).toEqual([1]);
  });

  it('no value and no digest reaches the output, the success line or any audit row', async () => {
    mockGetRepository.mockResolvedValue({});
    mockReadRepositorySecret.mockReturnValue({ mode: 'env', value: OLD_VALUE });
    mockGetCurrent.mockResolvedValue(config({ DB_PASSWORD: { mode: 'env', value: OLD_VALUE } }));
    await expect(
      run([
        'repo',
        'secret',
        'set',
        'app',
        '--key',
        'DB_PASSWORD',
        '--value',
        NEW_VALUE,
        '--current',
        'wrong',
      ])
    ).rejects.toThrow();
    await run([
      'repo',
      'secret',
      'set',
      'app',
      '--key',
      'DB_PASSWORD',
      '--value',
      NEW_VALUE,
      '--current',
      OLD_VALUE,
    ]);
    format.value = 'table';
    await run([
      'repo',
      'secret',
      'set',
      'app',
      '--key',
      'DB_PASSWORD',
      '--value',
      NEW_VALUE,
      '--rotate-secret',
    ]);

    const outputs = JSON.stringify([mockPrint.mock.calls, mockSuccess.mock.calls]);
    const audit = auditText();
    for (const text of [outputs, audit]) {
      expect(text).not.toContain(OLD_VALUE);
      expect(text).not.toContain(NEW_VALUE);
      expect(text).not.toContain('wrong');
      for (const value of [OLD_VALUE, NEW_VALUE, 'wrong']) {
        expect(text).not.toContain(sha256(value).slice(0, 8));
        expect(text).not.toContain(shortFingerprint(value));
      }
      expect(text).not.toMatch(/"(digest|fingerprint)"/);
    }
    // Three rows: the refusal and the two changes, each naming the key's pointer.
    const rows = audit
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l) as { paths: string[]; outcome: string });
    expect(rows.map((r) => r.outcome)).toEqual([
      'precondition_failed',
      'ok',
      'rotate_no_knowledge',
    ]);
    for (const r of rows) {
      expect(r.paths).toEqual([
        '/resources/repositories/app/tags/latest/secrets/DB_PASSWORD/value',
      ]);
    }
    // The table run prints the success line only, never the event object.
    expect(printedEvents()).toHaveLength(1);
  });

  it('list names the fork policy and the last change of each key from the audit log, never usedBy or a value', async () => {
    mockGetRepository.mockResolvedValue({});
    mockReadRepositorySecret.mockReturnValue(undefined);
    mockGetCurrent.mockResolvedValue(config({}));
    await run([
      'repo',
      'secret',
      'set',
      'app',
      '--key',
      'DB_PASSWORD',
      '--value',
      OLD_VALUE,
      '--current',
      '',
    ]);
    const logged = JSON.parse(auditText().trim().split('\n')[0] ?? '{}') as {
      ts: string;
    };

    mockListRepositorySecretKeyModes.mockReturnValue([
      { key: 'DB_PASSWORD', mode: 'file', fork: 'placeholder' },
      { key: 'NEVER_CHANGED', mode: 'env', fork: 'none' },
    ]);
    mockPrint.mockClear();
    await run(['repo', 'secret', 'list', 'app']);
    expect(mockPrint.mock.calls[0]?.[0]).toEqual({
      repository: 'app:latest',
      secrets: [
        {
          key: 'DB_PASSWORD',
          mode: 'file',
          fork: 'placeholder',
          lastChanged: logged.ts,
        },
        { key: 'NEVER_CHANGED', mode: 'env', fork: 'none' },
      ],
    });
    expect(JSON.stringify(mockPrint.mock.calls)).not.toContain(OLD_VALUE);
  });
});
