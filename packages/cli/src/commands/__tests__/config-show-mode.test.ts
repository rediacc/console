/**
 * `rdc config show` prints the encryption mode in its `encrypted` column (review 1121-1 49a70f64.2):
 * the mode of the config's encryption block, and `plaintext` when it carries none.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ getCurrent: vi.fn(), print: vi.fn() }));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: m.getCurrent,
    getCurrentName: () => 'default',
    getResourceState: () => Promise.reject(new Error('no state in this test')),
  },
}));
vi.mock('../../services/core/output.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/core/output.js')>()),
  outputService: {
    print: m.print,
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
  },
}));
vi.mock('../../services/core/audit-log.js', () => ({ auditLog: vi.fn() }));

const { Command } = await import('commander');
const { registerConfigCommands } = await import('../config.js');

const BASE = { schemaVersion: 3, id: 'cfg-1', version: 2, resources: { machines: {} } };

async function show(config: unknown): Promise<Record<string, unknown>> {
  m.getCurrent.mockResolvedValue(structuredClone(config));
  const program = new Command();
  program.option('-o, --output <format>', 'format', 'json');
  registerConfigCommands(program);
  await program.parseAsync(['node', 'rdc', 'config', 'show']);
  return m.print.mock.calls[0][0] as Record<string, unknown>;
}

describe('config show mode column', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('prints the encryption mode of the config', async () => {
    const out = await show({ ...BASE, encryption: { mode: 'keyring+master-password' } });
    expect(out.encrypted).toBe('keyring+master-password');
  });

  it('control: a config with no encryption block prints plaintext', async () => {
    const out = await show(BASE);
    expect(out.encrypted).toBe('plaintext');
  });
});
