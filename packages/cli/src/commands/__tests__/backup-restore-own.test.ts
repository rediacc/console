import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  fetch: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  refresh: vi.fn(),
  token: { kind: 'ready' },
}));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars: Record<string, string>) =>
    `${key.split('.').at(-1)} ${Object.values(vars).join(' ')}`,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: m.info, warn: m.warn },
}));
vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: m.fetch }));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => m.token,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getRepository: async () => ({ repositoryGuid: 'own' }) },
}));
vi.mock('../subscription-repo-refresh.js', () => ({ executeRepoLicenseRefresh: m.refresh }));

const { announceFirstBackup } = await import('../backup-restore-own.js');
const { resolveStepHandler } = await import('../../services/jobs/steps.js');

const GB = 1024 ** 3;
const served = (quotaGb: number, usedGb: number, liveGb: number, imageGb: number) =>
  m.fetch.mockImplementation((path: string) =>
    Promise.resolve(
      path.endsWith('/usage')
        ? {
            quotaBytes: quotaGb * GB,
            usedBytes: usedGb * GB,
            lineages: [{ lineageGuid: 'l', liveBytes: liveGb * GB }],
          }
        : { totalBytes: imageGb * GB }
    )
  );

beforeEach(() => {
  vi.clearAllMocks();
  m.token.kind = 'ready';
});

describe('the first backup of a restored app', () => {
  it('says that 60 GB do not fit beside 60 GB on a plan of 100, before the restore', async () => {
    served(100, 60, 60, 80);
    const first = await announceFirstBackup('back', 'l', 's');
    expect(first).toEqual({ name: 'back', bytes: 60 * GB, freeBytes: 40 * GB });
    expect(String(m.warn.mock.calls[0][0])).toContain('firstBackupTooLarge back');
  });

  it('is an information when it fits, and the image bounds a lineage of many snapshots', async () => {
    served(1000, 300, 300, 80);
    expect((await announceFirstBackup('back', 'l', 's'))?.bytes).toBe(80 * GB);
    expect(m.info).toHaveBeenCalledTimes(1);
    expect(m.warn).not.toHaveBeenCalled();
  });

  it('stops no restore when the size cannot be read, and asks nothing without a login', async () => {
    m.fetch.mockRejectedValue(new Error('down'));
    expect(await announceFirstBackup('back', 'l', 's')).toBeUndefined();
    expect(String(m.warn.mock.calls[0][0])).toContain('firstBackupUnknown');
    m.fetch.mockClear();
    m.token.kind = 'missing';
    expect(await announceFirstBackup('back', 'l', 's')).toBeUndefined();
    expect(m.fetch).not.toHaveBeenCalled();
  });
});

describe('the licence after a restore', () => {
  const step = async () => {
    const handler = await resolveStepHandler('ownRestoredLicence');
    await handler({ machine: 'm1', params: { repo: 'back' } } as never);
  };

  it('is issued again for the app itself', async () => {
    await step();
    expect(m.refresh).toHaveBeenCalledWith('back');
    expect(m.warn).not.toHaveBeenCalled();
  });

  it('a failure is a warning, and the restore stands', async () => {
    m.refresh.mockRejectedValue(new Error('offline'));
    await step();
    expect(String(m.warn.mock.calls[0][0])).toContain('ownLicenceFailed back offline');
  });
});

describe('the rules of the source', () => {
  const step = async () => {
    const handler = await resolveStepHandler('sayRulesLeftBehind');
    await handler({ params: { repo: 'back', machine: 'm1', lineage: 'src' } } as never);
    return m.warn.mock.calls.map((call) => String(call[0]));
  };
  const policy = (lineageGuid: string, streamId: string | null = null) => ({
    lineageGuid,
    streamId,
    keepLast: 7,
    keepDaily: null,
    keepMonthly: 12,
    keepWithinSeconds: 3600,
  });
  const rule = (lineageGuid: string, targetStoreId: string) => ({ lineageGuid, targetStoreId });
  const has = (policies: object[], rules: object[] | Error) =>
    m.fetch.mockImplementation((path: string) => {
      if (path.endsWith('/retention')) return Promise.resolve({ policies });
      return rules instanceof Error ? Promise.reject(rules) : Promise.resolve({ rules });
    });

  it('are named with the command that sets them for the app', async () => {
    has([policy('src')], [rule('src', 'office'), rule('src', 'eu'), rule('own', 'eu')]);
    expect(await step()).toEqual([
      'retentionLeftBehind back --keep-last 7 --keep-monthly 12 --keep-within 1h',
      'copiesLeftBehind back office m1',
    ]);
  });

  it('are not mentioned when there are none, or the app has them', async () => {
    has([policy('other'), policy('src', 'one-stream')], [rule('other', 'office')]);
    expect(await step()).toEqual([]);
    has([policy('src'), policy('own')], [rule('src', 'eu'), rule('own', 'eu')]);
    expect(await step()).toEqual([]);
    m.token.kind = 'missing';
    has([policy('src')], []);
    expect(await step()).toEqual([]);
  });

  it('a server without rules for copies has none, and another failure stops no restore', async () => {
    has([policy('src')], Object.assign(new Error('no route'), { status: 404 }));
    expect(await step()).toHaveLength(1);
    m.warn.mockClear();
    has([], new Error('down'));
    expect(await step()).toEqual(['rulesUnknown back down']);
  });
});
