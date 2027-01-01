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
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());
const scanMock = vi.hoisted(() => vi.fn());
const writeMock = vi.hoisted(() => vi.fn());
const warnMock = vi.hoisted(() => vi.fn());
const serverUrlMock = vi.hoisted(() => vi.fn(() => 'https://account.example.org'));
const GUID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

vi.mock('../account-client.js', () => ({ accountServerFetch: fetchMock }));
vi.mock('../license-machine.js', () => ({
  DEFAULT_DATASTORE: 'default',
  readRemoteMachineId: () => Promise.resolve('machine'),
  scanRemoteLicenseStatuses: () => Promise.resolve([]),
  scanRemoteRepoLicenses: scanMock,
  writeRepoLicense: writeMock,
}));
const agentMock = vi.hoisted(() => vi.fn(() => false));
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: agentMock }));
const rememberMock = vi.hoisted(() => vi.fn());
vi.mock('../machine-codes.js', () => ({ rememberMachineCode: rememberMock }));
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

import { withExecutorPrincipal } from '../executor-principal.js';
import { issueRepoLicense } from '../license.js';
import { refreshRepoLicensesBatch } from '../license-batch.js';
import { machineRefusal } from '../licensed-machines.js';

const refresh = (machine = 'hostinger') =>
  refreshRepoLicensesBatch(
    machine,
    {} as never,
    'key',
    undefined,
    {} as never,
    undefined,
    undefined,
    { adoptOrigin: true }
  );

const url = `${WK_SITE_ORIGIN}/account/subscription`;
const DETAILS = {
  counted: 6,
  covered: 5,
  newMachines: 5,
  from: '2026-12-28T08:00:00.000Z',
  removedAt: '2026-12-21T08:00:00.000Z',
  undoUntil: '2026-12-22T08:00:00.000Z',
  addLicensesUrl: url,
};
const from = '2026-12-28 08:00 UTC';

describe('the notice of a license given while over the plan', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    writeMock.mockReset().mockResolvedValue(undefined);
    warnMock.mockReset();
    scanMock.mockResolvedValue([{ repositoryGuid: GUID, requestedSizeGb: 1 }]);
  });
  const results = [{ repositoryGuid: GUID, status: 'refreshed', license: { blob: GUID } }];
  const numbers = {
    counted: 6,
    covered: 5,
    url: 'https://account.example.org/account/subscription',
  };

  it.each([
    [null, 'machinesOverPlan', numbers],
    [DETAILS.from, 'machinesOverPlanFrom', { ...numbers, from }],
  ])(
    'names the numbers and, once it is known, the last day (%s)',
    async (allWaitFrom, key, vars) => {
      const overPlan = { counted: 6, covered: 5, allWaitFrom };
      fetchMock.mockResolvedValue({ results, overPlan });
      const result = await refresh();
      expect(warnMock.mock.calls).toEqual([[`[warnings.${key} ${JSON.stringify(vars)}]`]]);
      expect(result).toMatchObject({ overPlan, refreshed: 1 });
    }
  );

  it('control: no notice within the plan', async () => {
    fetchMock.mockResolvedValue({ results });
    expect((await refresh()).overPlan).toBeUndefined();
    expect(warnMock).not.toHaveBeenCalled();
  });
});

describe('the refusals of the machine rule', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    writeMock.mockReset().mockResolvedValue(undefined);
    warnMock.mockReset();
  });
  const issue = (over: { purpose?: 'new' | 'restore' } = {}) =>
    issueRepoLicense(
      'hostinger',
      {} as never,
      'key',
      { repositoryGuid: GUID, kind: 'grand', requestedSizeGb: 1, ...over },
      undefined,
      {} as never
    );

  it.each([
    ['NEW_MACHINES_REACHED', 'newMachinesReached', { count: 5, days: 7, from, url }],
    ['MACHINE_OVER_PLAN', 'machineOverPlan', { name: 'hostinger', counted: 6, covered: 5, url }],
    ['ACCOUNT_OVER_PLAN', 'accountOverPlan', { from, counted: 6, covered: 5, url }],
    [
      'MACHINE_REMOVED',
      'machineRemoved',
      {
        name: 'hostinger',
        removed: '2026-12-21 08:00 UTC',
        undo: '2026-12-22 08:00 UTC',
        from,
      },
    ],
  ])('%s is said with the name of the machine, alone and in a batch', async (code, key, vars) => {
    const text = `[errors.license.${key} ${JSON.stringify(vars)}]`;
    fetchMock.mockRejectedValue(
      Object.assign(new Error('server text'), { code, details: DETAILS })
    );
    await expect(issue()).rejects.toMatchObject({ message: text, code });

    scanMock.mockResolvedValue([{ repositoryGuid: GUID, requestedSizeGb: 1 }]);
    fetchMock.mockReset().mockResolvedValue({
      results: [
        { repositoryGuid: GUID, status: 'failed', error: 'server text', code, details: DETAILS },
      ],
    });
    expect((await refresh()).failures).toEqual([{ repositoryGuid: GUID, error: text, code }]);
  });

  it('gives a recovery the whole sentence with its code, and cuts only the text of the server', async () => {
    const long = `${'x'.repeat(190)} ends here, after its limit`;
    scanMock.mockResolvedValue([{ repositoryGuid: GUID, requestedSizeGb: 1 }]);
    const machine = 'm'.repeat(200); // so that the sentence of rdc is longer than what is kept of a text of the server
    const sampleOf = async (code: string) => {
      fetchMock.mockReset().mockResolvedValue({
        results: [{ repositoryGuid: GUID, status: 'failed', error: long, code, details: DETAILS }],
      });
      const { serverErrorSample, serverErrorCode } = await refresh(machine);
      return { serverErrorSample, serverErrorCode };
    };
    const rule = await sampleOf('MACHINE_OVER_PLAN');
    expect(rule.serverErrorCode).toBe('MACHINE_OVER_PLAN');
    expect(rule.serverErrorSample).toMatch(/^\[errors\.license\.machineOverPlan .*m{200}.*\]$/);
    expect(await sampleOf('OTHER')).toEqual({
      serverErrorSample: `${'x'.repeat(190)} ends…`,
      serverErrorCode: 'OTHER',
    });
  });

  it('control: another refusal keeps the text of the server', async () => {
    expect(machineRefusal('SUBSCRIPTION_LAPSED', DETAILS, 'hostinger')).toBeNull();
    fetchMock.mockRejectedValue(Object.assign(new Error('server text'), { code: 'OTHER' }));
    await expect(issue()).rejects.toThrow(/^server text$/);
  });

  it('says what a license is for, new work unless it is called a restore', async () => {
    fetchMock.mockResolvedValue({ license: { blob: GUID } });
    await issue();
    await issue({ purpose: 'restore' });
    expect(fetchMock.mock.calls.map(([, request]) => request.body.purpose)).toEqual([
      'new',
      'restore',
    ]);
  });

  it('marks what it asks for an AI agent, and only that', async () => {
    fetchMock.mockResolvedValue({ license: { blob: GUID }, results: [] });
    scanMock.mockResolvedValue([{ repositoryGuid: GUID, requestedSizeGb: 1 }]);
    for (const agent of [true, false]) {
      agentMock.mockReturnValue(agent);
      await issue();
      expect(fetchMock.mock.calls.at(-1)?.[1].body.agent).toBe(agent ? true : undefined);
      await refresh();
      expect(fetchMock.mock.calls.at(-1)?.[1].body.agent).toBe(agent ? true : undefined);
    }
  });

  it('takes the mark of the caller inside the hosted executor, not that of the executor itself', async () => {
    fetchMock.mockResolvedValue({ license: { blob: GUID } });
    agentMock.mockReturnValue(true);
    for (const agent of [true, false]) {
      await withExecutorPrincipal({ tokenId: 't', agent }, () => issue());
      expect(fetchMock.mock.calls.at(-1)?.[1].body.agent).toBe(agent ? true : undefined);
    }
    agentMock.mockReturnValue(false);
  });

  it('says that the plan is exceeded with a single license too', async () => {
    fetchMock.mockResolvedValue({
      license: { blob: GUID },
      overPlan: { counted: 6, covered: 5, allWaitFrom: null },
    });
    await issue({ purpose: 'restore' });
    expect(String(warnMock.mock.calls[0]?.[0])).toContain('warnings.machinesOverPlan');
  });

  it('remembers the code of the machine it licensed', async () => {
    fetchMock.mockResolvedValue({ license: { blob: GUID } });
    await issue();
    expect(rememberMock).toHaveBeenCalledWith('hostinger', 'machine');
  });
});

describe('the add-licenses link inside the hosted executor', () => {
  const link = () => machineRefusal('MACHINE_OVER_PLAN', { counted: 3, covered: 2 }, 'web');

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
