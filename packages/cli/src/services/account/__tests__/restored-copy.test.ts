/**
 * An image uploaded with `backup upload` is own data coming back. Its record names the repository it was copied from
 * until the first licence is issued, on every path that can ask for that licence, and on none after it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const COPY = '11111111-1111-4111-8111-111111111111';
const SOURCE = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';

const h = vi.hoisted(() => ({
  fetch: vi.fn(),
  scan: vi.fn(),
  write: vi.fn(),
  add: vi.fn(),
  track: vi.fn(),
  repos: [] as { name: string; config: Record<string, unknown> }[],
}));

vi.mock('../account-client.js', () => ({ accountServerFetch: h.fetch }));
vi.mock('../license-machine.js', () => ({
  DEFAULT_DATASTORE: 'default',
  readRemoteMachineId: () => Promise.resolve('machine'),
  scanRemoteLicenseStatuses: () => Promise.resolve([]),
  scanRemoteRepoLicenses: h.scan,
  writeRepoLicense: h.write,
}));
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => false }));
vi.mock('../machine-codes.js', () => ({ rememberMachineCode: vi.fn() }));
vi.mock('../../core/output.js', () => ({ outputService: { warn: vi.fn() } }));
vi.mock('../../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    listRepositories: () => Promise.resolve(h.repos),
    addRepository: (name: string, config: Record<string, unknown>) => {
      h.add(name, config);
      h.repos = h.repos.map((entry) => (entry.name === name ? { name, config } : entry));
      return Promise.resolve();
    },
  },
}));
vi.mock('../../machine/machine-connection.js', () => ({
  sftpConfigForMachine: () => ({}),
  withSharedOrPooledSftp: (sftp: unknown, _c: unknown, fn: (s: unknown) => unknown) => fn(sftp),
}));
vi.mock('../../telemetry/telemetry.js', () => ({ telemetryService: { trackError: h.track } }));
vi.mock('../subscription-auth.js', () => ({
  getSubscriptionServerUrl: () => 'https://account.example.org',
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));

import { issueRepoLicense } from '../license.js';
import { refreshRepoLicensesBatch } from '../license-batch.js';

const issue = (repositoryGuid: string) =>
  issueRepoLicense(
    'm1',
    {} as never,
    'key',
    { repositoryGuid, grandGuid: SOURCE, kind: 'fork', requestedSizeGb: 1 },
    undefined,
    {} as never
  );
const batch = () => refreshRepoLicensesBatch('m1', {} as never, 'key', undefined, {} as never);
const sent = (call = 0) => h.fetch.mock.calls[call][1].body;
const sentRepo = (guid: string, call = 0) =>
  sent(call).repos.find((r: { repositoryGuid: string }) => r.repositoryGuid === guid);
const recorded = () => h.repos.find((entry) => entry.config.repositoryGuid === COPY)?.config;

beforeEach(() => {
  vi.clearAllMocks();
  h.repos = [
    { name: 'shop:latest', config: { repositoryGuid: SOURCE } },
    {
      name: 'shop-back:latest',
      config: { repositoryGuid: COPY, grandGuid: SOURCE, restoredFrom: SOURCE, credential: 'c' },
    },
    { name: 'shop:test', config: { repositoryGuid: OTHER, grandGuid: SOURCE } },
  ];
  h.fetch.mockImplementation(
    (path: string, init: { body: { repos?: { repositoryGuid: string }[] } }) =>
      Promise.resolve(
        path.endsWith('batch')
          ? {
              results: init.body.repos?.map(({ repositoryGuid }) => ({
                repositoryGuid,
                status: 'issued',
                license: {},
              })),
            }
          : { license: {} }
      )
  );
  h.scan.mockResolvedValue(
    [COPY, OTHER].map((repositoryGuid) => ({ repositoryGuid, requestedSizeGb: 1 }))
  );
});

describe('the first licence of an uploaded image', () => {
  it('is asked for as a restore of its origin, and the record then forgets the origin', async () => {
    await issue(COPY);
    expect(sent()).toMatchObject({ purpose: 'restore', restoredFrom: SOURCE });
    expect(h.add).toHaveBeenCalledTimes(1);
    expect(recorded()).toEqual({ repositoryGuid: COPY, grandGuid: SOURCE, credential: 'c' });
  });

  it('is new work from the second time on: a later move is no restore', async () => {
    await issue(COPY);
    await issue(COPY);
    expect(sent(1).purpose).toBe('new');
    expect(sent(1).restoredFrom).toBeUndefined();
    expect(h.add).toHaveBeenCalledTimes(1);
  });

  it('is a restore in the batch too, beside a copy that is none', async () => {
    await batch();
    expect(sentRepo(COPY)).toMatchObject({ purpose: 'restore', restoredFrom: SOURCE });
    expect(sentRepo(OTHER).purpose).toBeUndefined();
    expect(recorded()?.restoredFrom).toBeUndefined();
    await batch();
    expect(sentRepo(COPY, 1).purpose).toBeUndefined();
  });

  it('leaves the origin in the record when the licence is refused', async () => {
    h.fetch.mockRejectedValueOnce(new Error('refused'));
    await expect(issue(COPY)).rejects.toThrow('refused');
    h.fetch.mockResolvedValueOnce({
      results: [{ repositoryGuid: COPY, status: 'failed', error: 'refused' }],
    });
    await batch();
    expect(h.add).not.toHaveBeenCalled();
    expect(recorded()?.restoredFrom).toBe(SOURCE);
  });

  it('counts as issued when the record cannot be written', async () => {
    h.add.mockImplementationOnce(() => {
      throw new Error('read-only');
    });
    await expect(issue(COPY)).resolves.toBe(true);
    expect(h.track).toHaveBeenCalled();
  });
});
