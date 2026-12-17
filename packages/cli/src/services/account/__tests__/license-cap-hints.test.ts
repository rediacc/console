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
import {
  abuseRefusalHint,
  FREE_LIMITS_SUSPENDED,
  LICENSE_SUPERSEDED,
  RENEWAL_OVER_MACHINE_LIMIT,
  REPOSITORY_BOUND_ELSEWHERE,
  REPOSITORY_LINEAGE_MISMATCH,
} from '../license-refusal.js';

function refusal(code: string, details?: Record<string, unknown>): Error {
  return Object.assign(new Error(`refused: ${code}`), { code, details });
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

  it('appends the transfer hint when a paid org meets a repository bound elsewhere', async () => {
    fetchMock.mockRejectedValue(refusal(REPOSITORY_BOUND_ELSEWHERE, { transfer: true }));
    await expect(issue()).rejects.toThrow(
      `refused: ${REPOSITORY_BOUND_ELSEWHERE}\n[errors.subscription.boundElsewhereTransferHint]`
    );
  });

  it('appends the no-transfer hint when a free org meets a repository bound elsewhere', async () => {
    fetchMock.mockRejectedValue(refusal(REPOSITORY_BOUND_ELSEWHERE, { transfer: false }));
    await expect(issue()).rejects.toThrow(
      `refused: ${REPOSITORY_BOUND_ELSEWHERE}\n[errors.subscription.boundElsewhereHint]`
    );
  });

  it('appends the lineage hint to a fork whose lineage is bound elsewhere', async () => {
    fetchMock.mockRejectedValue(refusal(REPOSITORY_LINEAGE_MISMATCH));
    await expect(issue()).rejects.toThrow(
      `refused: ${REPOSITORY_LINEAGE_MISMATCH}\n[errors.subscription.lineageMismatchHint]`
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

describe('abuseRefusalHint', () => {
  it('names a hint for every abuse-control refusal code', () => {
    expect(abuseRefusalHint(FREE_LIMITS_SUSPENDED)).toBe(
      '[errors.subscription.freeLimitsSuspendedHint]'
    );
    expect(abuseRefusalHint(RENEWAL_OVER_MACHINE_LIMIT)).toBe(
      '[errors.subscription.renewalOverMachineLimitHint]'
    );
    expect(abuseRefusalHint(LICENSE_SUPERSEDED)).toBe(
      '[errors.subscription.licenseSupersededHint]'
    );
    expect(abuseRefusalHint(REPOSITORY_BOUND_ELSEWHERE)).toBe(
      '[errors.subscription.boundElsewhereHint]'
    );
  });

  it('control: no hint for an unknown code or none', () => {
    expect(abuseRefusalHint('SOMETHING_ELSE')).toBeNull();
    expect(abuseRefusalHint(undefined)).toBeNull();
  });
});

describe('refreshRepoLicensesBatch and an abuse-control refusal', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    writeMock.mockReset().mockResolvedValue(undefined);
    warnMock.mockReset();
  });

  it('appends the hint to a failed repository whose result carries the code', async () => {
    scanMock.mockResolvedValue([{ repositoryGuid: GUID, requestedSizeGb: 1 }]);
    fetchMock.mockResolvedValue({
      results: [
        {
          repositoryGuid: GUID,
          status: 'failed',
          error: 'bound elsewhere',
          code: REPOSITORY_BOUND_ELSEWHERE,
          details: { transfer: true },
        },
      ],
    });
    const result = await refreshRepoLicensesBatch(
      'hostinger',
      {} as never,
      'key',
      undefined,
      {} as never,
      undefined,
      undefined,
      { adoptOrigin: true }
    );
    expect(JSON.stringify(result)).toContain(
      'bound elsewhere [errors.subscription.boundElsewhereTransferHint]'
    );
  });
});
