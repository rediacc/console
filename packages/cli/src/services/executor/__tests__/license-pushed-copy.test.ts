/**
 * A machine that only stores a pushed copy, never started, does not count (PLAN-license-machines B28, and the public
 * page subscription-licensing-slots). Every command that touches a machine refreshes its licenses in the background, so
 * that refresh must not ask for a first license for a copy nobody started.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const [HELD, PUSHED, STRANGER] = ['1', '2', '3'].map(
  (c) => `${c.repeat(8)}-1111-4111-8111-111111111111`
);
const h = vi.hoisted(() => ({ fetch: vi.fn(), scan: vi.fn(), remember: vi.fn(), warn: vi.fn() }));

vi.mock('../../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => false }));
vi.mock('../../account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
  getSubscriptionServerUrl: () => 'https://account.example.org',
}));
vi.mock('../../account/account-client.js', () => ({ accountServerFetch: h.fetch }));
vi.mock('../../account/license-machine.js', () => ({
  DEFAULT_DATASTORE: 'default',
  readRemoteMachineId: () => Promise.resolve('machine'),
  scanRemoteLicenseStatuses: () => Promise.resolve([]),
  scanRemoteRepoLicenses: h.scan,
  writeRepoLicense: vi.fn(),
}));
vi.mock('../../account/machine-codes.js', () => ({ rememberMachineCode: h.remember }));
vi.mock('../../account/license-refresh-state.js', () => ({
  isRefreshDue: () => Promise.resolve(true),
  markRefreshAttempted: vi.fn(),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    listRepositories: () =>
      Promise.resolve([
        { name: 'web', config: { repositoryGuid: HELD } },
        { name: 'shop', config: { repositoryGuid: PUSHED } },
      ]),
  },
}));
vi.mock('../../core/output.js', () => ({ outputService: { info: vi.fn(), warn: h.warn } }));
vi.mock('../../machine/machine-connection.js', () => ({
  machineConnections: { acquire: vi.fn() },
  sftpConfigForMachine: () => ({}),
  withSharedOrPooledSftp: (sftp: unknown, _c: unknown, fn: (s: unknown) => unknown) => fn(sftp),
}));
vi.mock('../../telemetry/telemetry.js', () => ({
  telemetryService: { trackEvent: vi.fn(), trackError: vi.fn() },
}));

import { refreshRepoLicensesBatch } from '../../account/license-batch.js';
import { maybeRefreshRepoLicenses } from '../license-recovery.js';

const held = {
  repositoryGuid: HELD,
  requestedSizeGb: 1,
  currentRefreshRecommendedAt: '2000-01-01',
  currentHardExpiresAt: '2100-01-01',
  currentRenewalUrl: 'https://account.example.org/account/api/v1/licenses/renew',
};
const pushed = { repositoryGuid: PUSHED, requestedSizeGb: 1 };
const asked = () =>
  h.fetch.mock.calls.flatMap(([, request]) =>
    request.body.repos.map((repo: { repositoryGuid: string }) => repo.repositoryGuid)
  );
const refresh = () =>
  maybeRefreshRepoLicenses({ ip: '10.0.0.1', user: 'root' } as never, 'backup', 'key', 'renet', {
    exec: vi.fn(),
  } as never);

describe('the background refresh and a copy nobody started', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.fetch.mockImplementation((_path, { body }) =>
      Promise.resolve({
        results: body.repos.map(({ repositoryGuid }: { repositoryGuid: string }) => ({
          repositoryGuid,
          status: 'issued',
          license: {},
        })),
      })
    );
  });

  it('control: an app that holds a license here is refreshed', async () => {
    h.scan.mockResolvedValue([held]);
    await refresh();
    expect(asked()).toEqual([HELD]);
  });

  it('B28: asks for nothing on a machine that holds only a pushed copy', async () => {
    h.scan.mockResolvedValue([pushed]);
    await refresh();
    expect(asked()).toEqual([]);
  });

  it('B28: leaves the pushed copy out beside an app that runs there', async () => {
    h.scan.mockResolvedValue([held, pushed]);
    await refresh();
    expect(asked()).toEqual([HELD]);
  });

  it('an app that runs here without a license gets one, so it is never left alone', async () => {
    h.scan.mockResolvedValue([held, { ...pushed, mounted: true }]);
    await refresh();
    expect(asked()).toEqual([HELD, PUSHED]);
  });

  it('an autostart app that is stopped and has no license gets one: it is meant to run here', async () => {
    h.scan.mockResolvedValue([held, { ...pushed, autostart: true }]);
    await refresh();
    expect(asked()).toEqual([HELD, PUSHED]);
    expect(h.warn).not.toHaveBeenCalled();
  });

  it('an app whose use the machine cannot tell is not asked for, and is named with what to do', async () => {
    h.scan.mockResolvedValue([held, { ...pushed, useUnknown: 'findmnt is missing' }]);
    await refresh();
    expect(asked()).toEqual([HELD]);
    expect(h.warn.mock.calls).toEqual([
      [
        expect.stringMatching(
          /^shop has no license on backup.*findmnt is missing.*plan refresh -m backup$/
        ),
      ],
    ]);
  });

  it.each([
    ['holds a license', { ...held, useUnknown: 'x' }],
    ['is not in this config', { ...pushed, repositoryGuid: STRANGER, useUnknown: 'x' }],
    ['is a stored copy the machine could tell', pushed],
  ])('control: nothing is said about one that %s', async (_name, entry) => {
    h.scan.mockResolvedValue([entry]);
    await refresh();
    expect(h.warn).not.toHaveBeenCalled();
  });

  it('a stopped app whose license has ended is still renewed', async () => {
    h.scan.mockResolvedValue([{ ...held, currentHardExpiresAt: '2000-02-01' }]);
    await refresh();
    expect(asked()).toEqual([HELD]);
  });

  it.each([
    ['plan refresh', undefined],
    ['the recovery of a command the machine refused', PUSHED],
  ])('control: %s asks for a first license', async (_name, requiredGuid) => {
    h.scan.mockResolvedValue([held, pushed]);
    await refreshRepoLicensesBatch(
      'backup',
      { ip: '10.0.0.1', user: 'root' } as never,
      'key',
      'renet',
      {} as never,
      requiredGuid
    );
    expect(asked()).toEqual([HELD, PUSHED]);
  });
});
