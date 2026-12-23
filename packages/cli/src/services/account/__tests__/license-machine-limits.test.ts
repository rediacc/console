/**
 * The machine limits on the licence paths (operator rulings 2026-12-21): the batch forwards the licence the machine
 * holds as proof of a renewal, prints the notice of a renewal that went over the machine limit, and answers a machine
 * past the monthly limit of different machines from the refusal's details.
 */
import {
  WK_ACCOUNT_EGRESS_HOST,
  WK_BENCH_ORIGIN,
  WK_SITE_ORIGIN,
} from '@rediacc/shared/config/well-known.generated';
import { MACHINE_AUTO_RELEASE_HOURS } from '@rediacc/shared/subscription';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());
const scanMock = vi.hoisted(() => vi.fn());
const heldMock = vi.hoisted(() => vi.fn());
const writeMock = vi.hoisted(() => vi.fn());
const warnMock = vi.hoisted(() => vi.fn());
const serverUrlMock = vi.hoisted(() => vi.fn(() => 'https://account.example.org'));
const GUID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const HELD = { payload: 'cGF5bG9hZA==', signature: 'c2ln', publicKeyId: 'fc6a12b178711e65' };

vi.mock('../account-client.js', () => ({ accountServerFetch: fetchMock }));
vi.mock('../license-machine.js', () => ({
  DEFAULT_DATASTORE: 'default',
  clusterIdFor: () => undefined,
  readHeldLicenses: heldMock,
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
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `[${key} ${JSON.stringify(vars)}]` : `[${key}]`,
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    listRepositories: () =>
      Promise.resolve([
        { name: 'repo0', config: { repositoryGuid: GUID, grandGuid: GUID } },
        { name: 'repo1', config: { repositoryGuid: OTHER, grandGuid: OTHER } },
      ]),
  },
}));
vi.mock('../../machine/machine-connection.js', () => ({
  sftpConfigForMachine: () => ({}),
  withSharedOrPooledSftp: (sftp: unknown, _c: unknown, fn: (s: unknown) => unknown) => fn(sftp),
}));
vi.mock('../../telemetry/telemetry.js', () => ({ telemetryService: { trackError: vi.fn() } }));
vi.mock('../subscription-auth.js', () => ({
  getSubscriptionServerUrl: serverUrlMock,
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));

import { issueRepoLicense } from '../license.js';
import { refreshRepoLicensesBatch } from '../license-batch.js';
import { MONTHLY_MACHINES_REACHED, monthlyMachinesRefusal } from '../license-machine-limit.js';

const refresh = () =>
  refreshRepoLicensesBatch(
    'hostinger',
    {} as never,
    'key',
    undefined,
    {} as never,
    undefined,
    undefined,
    { adoptOrigin: true }
  );

/** The repos of the last batch request. */
function sentRepos(): { repositoryGuid: string; currentLicense?: unknown }[] {
  return fetchMock.mock.calls.at(-1)?.[1].body.repos;
}

const MONTHLY_DETAILS = {
  count: 10,
  limit: 10,
  perLicense: 5,
  licenses: 2,
  resetsAt: '2027-02-01T00:00:00.000Z',
  addLicensesUrl: `${WK_SITE_ORIGIN}/account/subscription`,
};

describe('the batch and the licence the machine holds', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    writeMock.mockReset().mockResolvedValue(undefined);
    warnMock.mockReset();
  });

  it('sends currentLicense for each repository whose licence the machine holds, and only for those', async () => {
    scanMock.mockResolvedValue([
      {
        repositoryGuid: GUID,
        requestedSizeGb: 1,
        currentRefreshRecommendedAt: '2000-01-01T00:00:00.000Z',
        currentHardExpiresAt: '2099-01-01T00:00:00.000Z',
      },
      { repositoryGuid: OTHER, requestedSizeGb: 1 },
    ]);
    heldMock.mockResolvedValue([{ repositoryGuid: GUID, currentLicense: HELD }]);
    fetchMock.mockResolvedValue({ results: [] });
    await refresh();
    const repos = sentRepos();
    expect(repos.find((r) => r.repositoryGuid === GUID)?.currentLicense).toEqual(HELD);
    expect(repos.find((r) => r.repositoryGuid === OTHER)?.currentLicense).toBeUndefined();
  });

  it('sends the licence of the datastore the repository was scanned in, not of a fork with the same guid', async () => {
    const expiry = '2099-01-01T00:00:00.000Z';
    scanMock.mockResolvedValue([
      {
        repositoryGuid: GUID,
        datastoreId: 'aaaaaaaa-01',
        requestedSizeGb: 1,
        currentHardExpiresAt: expiry,
      },
      { repositoryGuid: OTHER, datastoreId: 'aaaaaaaa-01', requestedSizeGb: 1 },
    ]);
    heldMock.mockResolvedValue([
      { repositoryGuid: GUID, datastoreId: 'aaaaaaaa-01', currentLicense: HELD },
      { repositoryGuid: OTHER, datastoreId: 'bbbbbbbb-02', currentLicense: HELD },
    ]);
    fetchMock.mockResolvedValue({ results: [] });
    await refresh();
    const repos = sentRepos();
    expect(repos.find((r) => r.repositoryGuid === GUID)?.currentLicense).toEqual(HELD);
    expect(repos.find((r) => r.repositoryGuid === OTHER)?.currentLicense).toBeUndefined();
  });

  it('never prints the blob it forwards', async () => {
    scanMock.mockResolvedValue([
      {
        repositoryGuid: GUID,
        requestedSizeGb: 1,
        currentHardExpiresAt: '2099-01-01T00:00:00.000Z',
      },
    ]);
    heldMock.mockResolvedValue([{ repositoryGuid: GUID, currentLicense: HELD }]);
    fetchMock.mockResolvedValue({
      results: [],
      overLimit: { machineId: 'machine', activeMachines: 4, maxMachines: 3 },
    });
    await refresh();
    for (const call of warnMock.mock.calls) {
      expect(String(call[0])).not.toContain(HELD.signature);
      expect(String(call[0])).not.toContain(HELD.payload);
    }
  });
});

describe('the over-limit notice', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    writeMock.mockReset().mockResolvedValue(undefined);
    warnMock.mockReset();
    scanMock.mockResolvedValue([{ repositoryGuid: GUID, requestedSizeGb: 1 }]);
  });

  it('prints the notice with the active and allowed machines and the add-licenses link, and reports overLimit', async () => {
    const overLimit = { machineId: 'machine', activeMachines: 4, maxMachines: 3 };
    fetchMock.mockResolvedValue({
      results: [{ repositoryGuid: GUID, status: 'refreshed', license: { blob: GUID } }],
      overLimit,
    });
    const result = await refresh();
    expect(warnMock).toHaveBeenCalledTimes(1);
    expect(String(warnMock.mock.calls[0][0])).toBe(
      `[warnings.machinesOverLimitNotice ${JSON.stringify({
        active: 4,
        max: 3,
        slotHoldHours: MACHINE_AUTO_RELEASE_HOURS,
        url: 'https://account.example.org/account/subscription',
      })}]`
    );
    expect(result.overLimit).toEqual(overLimit);
    expect(result.refreshed).toBe(1);
  });

  it('control: no notice and no overLimit when the response carries none', async () => {
    fetchMock.mockResolvedValue({
      results: [{ repositoryGuid: GUID, status: 'refreshed', license: { blob: GUID } }],
    });
    const result = await refresh();
    expect(warnMock).not.toHaveBeenCalled();
    expect(result.overLimit).toBeUndefined();
  });
});

describe('the monthly machine limit refusal', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    writeMock.mockReset().mockResolvedValue(undefined);
    warnMock.mockReset();
  });

  it('answers the refusal from its details: the count, the limit and the add-licenses link', () => {
    expect(monthlyMachinesRefusal(MONTHLY_MACHINES_REACHED, MONTHLY_DETAILS)).toBe(
      `[errors.subscription.monthlyMachineLimit ${JSON.stringify({
        used: 10,
        max: 10,
        url: MONTHLY_DETAILS.addLicensesUrl,
      })}]`
    );
  });

  it("falls back to the config's portal page when the details carry no link", () => {
    expect(monthlyMachinesRefusal(MONTHLY_MACHINES_REACHED, { count: 3, limit: 3 })).toContain(
      'https://account.example.org/account/subscription'
    );
  });

  it('control: no text for another code', () => {
    expect(monthlyMachinesRefusal('MAX_MACHINES_REACHED', MONTHLY_DETAILS)).toBeNull();
    expect(monthlyMachinesRefusal(undefined, undefined)).toBeNull();
  });

  it('replaces the message of a single issuance refused for the monthly limit', async () => {
    fetchMock.mockRejectedValue(
      Object.assign(new Error('server text'), {
        code: MONTHLY_MACHINES_REACHED,
        details: MONTHLY_DETAILS,
      })
    );
    const issued = issueRepoLicense(
      'hostinger',
      {} as never,
      'key',
      { repositoryGuid: GUID, kind: 'grand', requestedSizeGb: 1 },
      undefined,
      {} as never
    );
    await expect(issued).rejects.toThrow(/^\[errors\.subscription\.monthlyMachineLimit /);
    await expect(issued).rejects.not.toThrow(/server text/);
  });

  it('reports a batch repository refused for the monthly limit with the same text', async () => {
    scanMock.mockResolvedValue([{ repositoryGuid: GUID, requestedSizeGb: 1 }]);
    fetchMock.mockResolvedValue({
      results: [
        {
          repositoryGuid: GUID,
          status: 'failed',
          error: 'server text',
          code: MONTHLY_MACHINES_REACHED,
          details: MONTHLY_DETAILS,
        },
      ],
    });
    const result = await refresh();
    expect(result.failures).toEqual([
      {
        repositoryGuid: GUID,
        error: monthlyMachinesRefusal(MONTHLY_MACHINES_REACHED, MONTHLY_DETAILS),
      },
    ]);
  });
});

describe('the add-licenses link inside the hosted executor', () => {
  const link = () => monthlyMachinesRefusal(MONTHLY_MACHINES_REACHED, { count: 3, limit: 3 });

  beforeEach(() => {
    serverUrlMock.mockReturnValue(`http://${WK_ACCOUNT_EGRESS_HOST}`);
  });

  afterEach(() => {
    serverUrlMock.mockReturnValue('https://account.example.org');
    vi.unstubAllEnvs();
  });

  it('names the public account server the executor was started with', () => {
    vi.stubEnv('REDIACC_ACCOUNT_PUBLIC_URL', WK_BENCH_ORIGIN);
    expect(link()).toContain(`"${WK_BENCH_ORIGIN}/account/subscription"`);
  });

  it('names the page alone, never the internal host, when no public address is known', () => {
    vi.stubEnv('REDIACC_ACCOUNT_PUBLIC_URL', '');
    expect(link()).not.toContain(WK_ACCOUNT_EGRESS_HOST);
    expect(link()).toContain('"/account/subscription"');
  });

  it('control: on a computer the variable changes nothing', () => {
    serverUrlMock.mockReturnValue('https://account.example.org');
    vi.stubEnv('REDIACC_ACCOUNT_PUBLIC_URL', WK_BENCH_ORIGIN);
    expect(link()).toContain('"https://account.example.org/account/subscription"');
  });
});
