/**
 * Everything a license request of `rdc` carries, as closed lists. The website's table "What the license check sends"
 * promises to be complete, so a field added here must be added there too, with its reason. No name a customer typed is
 * among them: the machine, its cluster, the app and the company below have names, and none leaves.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { sent, scan, exec } = vi.hoisted(() => ({
  sent: [] as { path: string; body: Record<string, unknown> }[],
  scan: { entries: [] as Record<string, unknown>[] },
  exec: vi.fn(),
}));
const GUID = '11111111-1111-4111-8111-111111111111';
const MACHINE_ID = 'a'.repeat(64);
const LICENSE = { payload: 'cA==', signature: 'cw==', publicKeyId: 'fc6a12b178711e65' };

vi.mock('../account-client.js', () => ({
  accountServerFetch: (path: string, options: { body: unknown }) => {
    sent.push({ path, body: JSON.parse(JSON.stringify(options.body)) as Record<string, unknown> });
    return Promise.resolve({
      license: LICENSE,
      results: [{ repositoryGuid: GUID, status: 'refreshed', license: LICENSE }],
    });
  },
}));
vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (options: { commandKind?: { name: string } }) =>
      Promise.resolve({
        success: true,
        exitCode: 0,
        durationMs: 1,
        stdout: options.commandKind?.name === 'license-scan' ? JSON.stringify(scan.entries) : '[]',
        stderr: '',
      }),
  }),
}));
vi.mock('../machine-codes.js', () => ({ rememberMachineCode: vi.fn() }));
vi.mock('../terms.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ensureTermsAcceptance: () => Promise.resolve({ version: '2026-11-30' }),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    listRepositories: () =>
      Promise.resolve([{ name: 'SHOP-NAME', config: { repositoryGuid: GUID, grandGuid: GUID } }]),
  },
}));
vi.mock('../../machine/machine-connection.js', () => ({
  sftpConfigForMachine: () => ({}),
  withSharedOrPooledSftp: (_s: unknown, _c: unknown, fn: (s: unknown) => unknown) => fn({ exec }),
}));
vi.mock('../subscription-auth.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSubscriptionServerUrl: () => 'https://account.example.org',
  getSubscriptionTokenState: () => ({ kind: 'ready', token: { token: 't', orgId: 'o' } }),
}));

import { withExecutorPrincipal } from '../executor-principal.js';
import { issueFreeRepoLicense } from '../free-license.js';
import { issueRepoLicense } from '../license.js';
import { refreshRepoLicensesBatch } from '../license-batch.js';

const NAMES = [
  'MACHINE-NAME',
  'CLUSTER-NAME',
  'SHOP-NAME',
  'COMPANY-NAME',
  'root@',
  '10.1.2.3',
] as const;
const MACHINE = {
  ip: '10.1.2.3',
  user: 'root',
  cluster: { cluster: 'CLUSTER-NAME', pool: 'CLUSTER-NAME' },
} as never;
const APP = {
  repositoryGuid: GUID,
  grandGuid: GUID,
  kind: 'fork' as const,
  requestedSizeGb: 4,
  luksUuid: '22222222-2222-4222-8222-222222222222',
  storageFingerprint: 'dir:4096:1700000000:2147484141',
  datastoreId: 'd1',
  cpuCount: 8,
};
/** What one app's license needs: which app and copy, its size, and the proofs that are signed into the license. */
const APP_FIELDS = [
  'datastoreId',
  'grandGuid',
  'kind',
  'luksUuid',
  'machineId',
  'repositoryGuid',
  'requestedSizeGb',
  'storageFingerprint',
] as const;

const byName = (a: string, b: string) => a.localeCompare(b);
const fields = (body: Record<string, unknown>) => Object.keys(body).sort(byName);
const asAgent = <T>(act: () => Promise<T>) =>
  withExecutorPrincipal({ tokenId: 't', agent: true }, act);

beforeEach(() => {
  sent.length = 0;
  exec.mockReset().mockResolvedValue(`${MACHINE_ID}\n`);
  const signed = { ...LICENSE, payload: btoa('{"companyName":"COMPANY-NAME"}') };
  scan.entries = [
    {
      ...APP,
      currentRefreshRecommendedAt: '2000-01-01T00:00:00.000Z',
      currentHardExpiresAt: '2099-01-01T00:00:00.000Z',
      currentLicense: signed,
    },
  ];
});

describe('what a license request carries', () => {
  it('a new license', async () => {
    const params = { ...APP, purpose: 'restore' as const, restoredFrom: GUID };
    await asAgent(() => issueRepoLicense('MACHINE-NAME', MACHINE, 'key', params));
    expect(sent.map((s) => s.path)).toEqual(['/account/api/v1/licenses/activate-repo']);
    expect(fields(sent[0].body)).toEqual(
      [...APP_FIELDS, 'agent', 'cpuCount', 'purpose', 'restoredFrom'].sort(byName)
    );
  });

  it('a refresh of the licenses on a machine', async () => {
    await asAgent(() =>
      refreshRepoLicensesBatch('MACHINE-NAME', MACHINE, 'key', undefined, {} as never)
    );
    expect(sent.map((s) => s.path)).toEqual(['/account/api/v1/licenses/activate-repo-batch']);
    expect(fields(sent[0].body)).toEqual(['agent', 'cpuCount', 'machineId', 'repos']);
    const [app] = sent[0].body.repos as Record<string, unknown>[];
    expect(fields(app)).toEqual(
      [...APP_FIELDS, 'currentHardExpiresAt', 'currentRefreshRecommendedAt'].sort(byName)
    );
    // The installed license itself is a credential: it is not read from the machine at all.
    expect(exec.mock.calls.map(([command]) => String(command))).toEqual([
      "sudo -n 'renet' machine-id",
    ]);
  });

  it('a Free License', async () => {
    await issueFreeRepoLicense('MACHINE-NAME', MACHINE, 'key', APP);
    expect(fields(sent[0].body)).toEqual([
      'datastoreId',
      'grandGuid',
      'kind',
      'machineId',
      'placeStatement',
      'repositoryGuid',
      'requestedSizeGb',
      'termsAcceptance',
    ]);
  });

  it('no name and no address the customer uses', async () => {
    await issueRepoLicense('MACHINE-NAME', MACHINE, 'key', APP);
    await refreshRepoLicensesBatch('MACHINE-NAME', MACHINE, 'key', undefined, {} as never);
    await issueFreeRepoLicense('MACHINE-NAME', MACHINE, 'key', APP);
    expect(sent).toHaveLength(3);
    const all = JSON.stringify(sent);
    for (const name of NAMES) expect(all, name).not.toContain(name);
    expect(all).not.toContain(btoa('COMPANY'));
  });
});
