import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// FD4 (PLAN-fu-foundation.md): every config output an agent can read prints stubs without the 8-hex fingerprint suffix, a stable digest of the secret. A human terminal keeps the suffix (it is how an untouched stub round-trips through `config edit`). All values here are synthetic.

const { state } = vi.hoisted(() => ({
  state: { agent: false, config: {} as unknown, printed: [] as unknown[], stdout: '' },
}));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: vi.fn(async () => structuredClone(state.config)),
    getCurrentName: () => 'test',
    getResourceState: vi.fn(() => Promise.reject(new Error('no resource state in this test'))),
  },
}));
vi.mock('../../services/core/audit-log.js', () => ({ auditLog: vi.fn() }));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => state.agent }));
vi.mock('../../services/core/request-context.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  currentRequestContext: () => undefined,
  writeStdout: (text: string) => {
    state.stdout += text;
  },
}));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  handleError: vi.fn((e: unknown) => {
    throw e instanceof Error ? e : new Error(String(e));
  }),
}));

const { Command } = await import('commander');
const { registerConfigCommands } = await import('../config.js');
const { outputService } = await import('../../services/core/output.js');

const CONFIG = {
  schemaVersion: 3,
  id: '11111111-1111-4111-8111-111111111111',
  version: 1,
  defaults: { language: 'en' },
  credentials: { cfDnsApiToken: 'SYNTHETIC-cf-dns-token-0000000000000000' },
  resources: { machines: { m1: { ip: '10.0.0.1', user: 'root', port: 2222 } } },
};

const SUFFIXED = /<redacted:[^>]+>:[0-9a-f]{8}/;
const STUB = /<redacted:[^>]+>/;

async function rdc(args: string[]): Promise<void> {
  const program = new Command();
  program.option('-o, --output <format>', '', 'json');
  registerConfigCommands(program);
  await program.parseAsync(['config', ...args], { from: 'user' });
}

const seen = () => JSON.stringify(state.printed) + state.stdout;

beforeEach(() => {
  state.config = structuredClone(CONFIG);
  state.printed = [];
  state.stdout = '';
  vi.spyOn(outputService, 'print').mockImplementation((data) => {
    state.printed.push(data);
  });
  vi.spyOn(outputService, 'success').mockImplementation(() => undefined);
  vi.spyOn(outputService, 'info').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('config show prints a summary row, never a stub', () => {
  // config.ts redacts with redactClone, but buildSelfHostedDisplay keeps only counts and names, so no stub reaches stdout for an agent or a human. This pins the absence: if show ever prints config values, the agent case below fails until it strips the suffix.
  for (const agent of [true, false]) {
    it(`${agent ? 'an agent' : 'a human'} reads no stub and no secret value`, async () => {
      state.agent = agent;
      await rdc(['show']);
      expect(seen()).not.toMatch(STUB);
      expect(seen()).not.toContain('SYNTHETIC-cf-dns-token');
    });
  }
});

describe('config edit --dump', () => {
  it('an agent reads stubs with no fingerprint suffix', async () => {
    state.agent = true;
    await rdc(['edit', '--dump']);
    expect(seen()).toMatch(STUB);
    expect(seen()).not.toMatch(SUFFIXED);
  });

  it('a human keeps the suffix', async () => {
    state.agent = false;
    await rdc(['edit', '--dump']);
    expect(seen()).toMatch(SUFFIXED);
  });

  it('the interactive editor and --reveal refuse an agent before any stub is produced (edit-stubs.ts only compares)', async () => {
    state.agent = true;
    await expect(rdc(['edit'])).rejects.toThrow();
    await expect(rdc(['edit', '--dump', '--reveal'])).rejects.toThrow();
    expect(seen()).not.toMatch(STUB);
  });
});
