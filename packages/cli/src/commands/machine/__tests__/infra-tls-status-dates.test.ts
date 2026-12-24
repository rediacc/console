/** `machine infra tls status` prints its dates as ISO times in UTC, never in the form of the system language. */
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const lines: string[] = [];
const rows: unknown[] = [];

vi.mock('../../../services/account/cert-cache.js', () => ({
  getCertStatus: () =>
    Promise.resolve([
      {
        baseDomain: 'example.com',
        updatedAt: '2026-12-24T16:05:09.000Z',
        sourceMachine: 'm1',
        certCount: 1,
        compressedSize: '1 KB',
        rawSize: '2 KB',
        certs: { 'a.example.com': '2027-02-01T23:30:00.000Z' },
      },
    ]),
}));
vi.mock('../../../services/core/output.js', () => ({
  outputService: {
    info: (line: string) => lines.push(line),
    print: () => {},
    format: (data: unknown[]) => {
      rows.push(...data);
      return '';
    },
  },
}));

const { registerInfraCommands } = await import('../infra.js');

beforeEach(() => {
  vi.stubEnv('TZ', 'Asia/Tokyo');
  lines.length = 0;
  rows.length = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe('machine infra tls status', () => {
  it('prints the update time and every expiry in UTC', async () => {
    const program = new Command('rdc').option('-o, --output <format>', '', 'table');
    const machine = program.command('machine');
    registerInfraCommands(machine, program);
    await program.parseAsync(['node', 'rdc', 'machine', 'infra', 'tls', 'status']);
    expect(lines).toContain('Last updated: 2026-12-24T16:05:09Z (from m1)');
    expect(rows).toEqual([{ domain: 'a.example.com', expires: '2027-02-01T23:30:00Z' }]);
  });
});
