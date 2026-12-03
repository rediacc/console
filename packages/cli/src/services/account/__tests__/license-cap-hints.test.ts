/**
 * The two licence paths that meet an account cap (PLAN-pricing-seat-repo-caps SR3, PLAN-pricing-cpu-ceiling CC4):
 * a single issue appends the hint line to a repository-limit or CPU-ceiling refusal, and the batch refresh forwards the
 * scanned CPU count and prints the warning the response carries.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());
const scanMock = vi.hoisted(() => vi.fn());
const writeMock = vi.hoisted(() => vi.fn());
const warnMock = vi.hoisted(() => vi.fn());
const GUID = '11111111-1111-4111-8111-111111111111';

vi.mock('../account-client.js', () => ({ accountServerFetch: fetchMock }));
vi.mock('../license-machine.js', () => ({
  DEFAULT_DATASTORE: 'default',
  clusterIdFor: () => undefined,
  readRemoteMachineId: () => Promise.resolve('machine'),
  scanRemoteLicenseStatuses: () => Promise.resolve([]),
  scanRemoteRepoLicenses: scanMock,
  writeRepoLicense: writeMock,
}));
vi.mock('../client-machine-id.js', () => ({
  readLocalMachineId: () => Promise.resolve('client'),
}));
vi.mock('../../core/output.js', () => ({ outputService: { warn: warnMock } }));
vi.mock('../../../i18n/index.js', () => ({
  t: (key: string) => `[${key}]`,
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    listRepositories: () =>
      Promise.resolve([{ name: 'repo0', config: { repositoryGuid: GUID, grandGuid: GUID } }]),
  },
}));
vi.mock('../../machine/machine-connection.js', () => ({
  sftpConfigForMachine: () => ({}),
  withSharedOrPooledSftp: (sftp: unknown, _c: unknown, fn: (s: unknown) => unknown) => fn(sftp),
}));
vi.mock('../../telemetry/telemetry.js', () => ({ telemetryService: { trackError: vi.fn() } }));
vi.mock('../subscription-auth.js', () => ({
  getSubscriptionServerUrl: () => 'https://account.example.org',
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));

import { issueRepoLicense } from '../license.js';
import { refreshRepoLicensesBatch } from '../license-batch.js';
import { CPU_CEILING_EXCEEDED, REPOSITORY_LIMIT_REACHED } from '../license-cpu.js';

function refusal(code: string): Error {
  return Object.assign(new Error(`refused: ${code}`), { code });
}

const ISSUE = { repositoryGuid: GUID, kind: 'grand' as const, requestedSizeGb: 1 };
const issue = () =>
  issueRepoLicense('hostinger', {} as never, 'key', ISSUE, undefined, {} as never);

describe('issueRepoLicense and an account cap', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    writeMock.mockReset().mockResolvedValue(undefined);
    warnMock.mockReset();
  });

  it('appends the repository hint to a repository-limit refusal', async () => {
    fetchMock.mockRejectedValue(refusal(REPOSITORY_LIMIT_REACHED));
    await expect(issue()).rejects.toThrow(
      `refused: ${REPOSITORY_LIMIT_REACHED}\n[errors.subscription.repositoryLimitHint]`
    );
  });

  it('appends the CPU hint to a CPU-ceiling refusal', async () => {
    fetchMock.mockRejectedValue(refusal(CPU_CEILING_EXCEEDED));
    await expect(issue()).rejects.toThrow(
      `refused: ${CPU_CEILING_EXCEEDED}\n[errors.subscription.cpuCeilingExceededHint]`
    );
  });

  it('control: any other refusal reaches the caller unchanged', async () => {
    fetchMock.mockRejectedValue(refusal('SOMETHING_ELSE'));
    await expect(issue()).rejects.toThrow(/^refused: SOMETHING_ELSE$/);
  });
});

describe('refreshRepoLicensesBatch and the CPU ceiling', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    writeMock.mockReset().mockResolvedValue(undefined);
    warnMock.mockReset();
  });

  it('forwards the scanned CPU count and prints the warning the response carries', async () => {
    scanMock.mockResolvedValue([
      {
        repositoryGuid: GUID,
        requestedSizeGb: 1,
        cpuCount: 40,
        currentRefreshRecommendedAt: '2099-01-01',
        currentHardExpiresAt: '2099-02-01',
      },
    ]);
    const now = Date.now();
    fetchMock.mockResolvedValue({
      results: [{ repositoryGuid: GUID, status: 'refreshed', license: { blob: GUID } }],
      cpuCeiling: {
        machineId: 'm1',
        cpuCount: 40,
        ceiling: 16,
        firstOverAt: new Date(now - 5 * 86_400_000).toISOString(),
        graceEndsAt: new Date(now + 25 * 86_400_000).toISOString(),
        graceEnded: false,
      },
    });
    await refreshRepoLicensesBatch(
      'hostinger',
      {} as never,
      'key',
      undefined,
      {} as never,
      undefined,
      undefined,
      { adoptOrigin: true }
    );
    expect(fetchMock.mock.calls.at(-1)?.[1].body.cpuCount).toBe(40);
    expect(warnMock).toHaveBeenCalledTimes(1);
    expect(String(warnMock.mock.calls[0][0])).toContain('[errors.subscription.cpuCeilingWarning]');
  });
});
