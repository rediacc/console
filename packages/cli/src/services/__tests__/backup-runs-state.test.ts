import type { RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockUpdateState = vi.hoisted(() => vi.fn());
vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: { updateState: mockUpdateState },
}));

const mockGetEffectiveConfigName = vi.hoisted(() => vi.fn(() => 'rediacc'));
vi.mock('../config/config-resources.js', () => ({
  configService: { getEffectiveConfigName: mockGetEffectiveConfigName },
}));

const { recordBackupRun } = await import('../backup/backup-runs-state.js');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('recordBackupRun', () => {
  it('writes a per-repo record into state.backupRuns via updateState', async () => {
    let written: RdcConfig | undefined;
    mockUpdateState.mockImplementation((_name: string, fn: (c: RdcConfig) => RdcConfig) => {
      written = fn({ schemaVersion: 3, id: 'x', version: 1 });
    });

    await recordBackupRun('shop', { kind: 'verify', status: 'verified', lastRunAt: 'T0' });

    expect(mockGetEffectiveConfigName).toHaveBeenCalled();
    expect(written?.state?.backupRuns?.shop).toEqual({
      kind: 'verify',
      status: 'verified',
      lastRunAt: 'T0',
    });
  });

  it('preserves other repos already recorded', async () => {
    let written: RdcConfig | undefined;
    mockUpdateState.mockImplementation((_name: string, fn: (c: RdcConfig) => RdcConfig) => {
      written = fn({
        schemaVersion: 3,
        id: 'x',
        version: 1,
        // 'backup' is a retired destination kind on purpose: a record written before the cutover must survive a post-cutover write untouched.
        state: { backupRuns: { other: { kind: 'backup', status: 'ok', lastRunAt: 'T-1' } } },
      });
    });

    await recordBackupRun('shop', { kind: 'restore', status: 'ok', lastRunAt: 'T0' });

    expect(
      Object.keys(written?.state?.backupRuns ?? {}).sort((a, b) => Number(a > b) - Number(a < b))
    ).toEqual(['other', 'shop']);
  });

  it.each([
    ['a step that runs late keeps a newer run', '2026-12-20T10:00:00Z', true, 'failed'],
    ['a step that runs late still replaces an older one', '2026-12-24T10:00:00Z', true, 'ok'],
    [
      'the command itself always writes, whatever the clocks say',
      '2026-12-20T10:00:00Z',
      false,
      'ok',
    ],
  ])('%s', async (_name, lastRunAt, late, status) => {
    let written: RdcConfig | undefined;
    const known = { kind: 'snapshot', status: 'failed', lastRunAt: '2026-12-22T10:00:00Z' };
    mockUpdateState.mockImplementation((_config: string, fn: (c: RdcConfig) => RdcConfig) => {
      const state = { backupRuns: { shop: known } } as RdcConfig['state'];
      written = fn({ schemaVersion: 3, id: 'x', version: 1, state });
    });
    await recordBackupRun('shop', { kind: 'snapshot', status: 'ok', lastRunAt }, late);
    expect(written?.state?.backupRuns?.shop.status).toBe(status);
  });

  it('is best-effort: a storage failure never throws', async () => {
    mockUpdateState.mockRejectedValue(new Error('disk full'));
    await expect(
      recordBackupRun('shop', { kind: 'backup', status: 'ok' })
    ).resolves.toBeUndefined();
  });
});
