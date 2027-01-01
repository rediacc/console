/**
 * Licence issuance carries the repository proof key (PLAN-free-tier-org-binding FB10): the single issue and the batch
 * send `proofPublicKey` derived from the repository credential and its lineage, and send no such field for a
 * repository the config holds no credential for. The credential itself never reaches a request body.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGINAL = '11111111-1111-4111-8111-111111111111';
const FORK = '22222222-2222-4222-8222-222222222222';
const BARE = '33333333-3333-4333-8333-333333333333';
const CREDENTIAL = 'luks-passphrase-for-proof-key-test';
const MACHINE_ID = vi.hoisted(() => 'ab'.repeat(32));
const sent = vi.hoisted(() => ({ calls: [] as { path: string; body: unknown }[] }));

vi.mock('../account-client.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../account-client.js')>()),
  accountServerFetch: (path: string, init?: { body?: unknown }) => {
    sent.calls.push({ path, body: init?.body });
    if (path.endsWith('/activate-repo-batch')) return Promise.resolve({ results: [] });
    return Promise.resolve({ license: {} });
  },
}));
vi.mock('../subscription-auth.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../subscription-auth.js')>()),
  getSubscriptionTokenState: () => ({
    kind: 'ready',
    serverUrl: 'http://account.test',
    token: { token: 'T' },
  }),
}));
vi.mock('../license-machine.js', () => ({
  DEFAULT_DATASTORE: 'default',
  clusterIdFor: () => undefined,
  isDatastoreScopedId: () => false,
  measureRepoSizeGb: () => Promise.resolve(1),
  readRemoteMachineId: () => Promise.resolve(MACHINE_ID),
  scanRemoteLicenseStatuses: () => Promise.resolve([]),
  scanRemoteRepoLicenses: () => Promise.resolve([]),
  writeRepoLicense: () => Promise.resolve(undefined),
}));
vi.mock('../client-machine-id.js', () => ({
  readLocalMachineId: () => Promise.resolve('client'),
}));
vi.mock('../../machine/machine-connection.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../machine/machine-connection.js')>()),
  sftpConfigForMachine: () => ({}),
  withSharedOrPooledSftp: (sftp: unknown, _c: unknown, fn: (s: unknown) => unknown) => fn(sftp),
}));
vi.mock('../../config/config-resources.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../config/config-resources.js')>();
  return {
    ...actual,
    configService: Object.assign(Object.create(actual.configService), {
      listRepositories: () =>
        Promise.resolve([
          { name: 'app', config: { repositoryGuid: ORIGINAL, credential: CREDENTIAL } },
          {
            name: 'app:fork',
            config: { repositoryGuid: FORK, grandGuid: ORIGINAL, credential: CREDENTIAL },
          },
          { name: 'bare', config: { repositoryGuid: BARE } },
        ]),
    }),
  };
});

import { issueRepoLicense } from '../license.js';
import { refreshRepoLicensesBatch } from '../license-batch.js';
import { deriveRepoProofKey } from '../repo-proof-key.js';

const EXPECTED = deriveRepoProofKey(CREDENTIAL, ORIGINAL).publicKey;

beforeEach(() => {
  sent.calls = [];
});
afterEach(() => vi.clearAllMocks());

function lastBody(): Record<string, unknown> {
  const call = sent.calls.at(-1);
  if (!call) throw new Error('no request was sent');
  return call.body as Record<string, unknown>;
}

describe('licence issuance and the repository proof key', () => {
  it('the single issue sends the fork the lineage key, and never the credential', async () => {
    await issueRepoLicense('m', {} as never, 'key', {
      repositoryGuid: FORK,
      grandGuid: ORIGINAL,
      kind: 'fork',
      requestedSizeGb: 1,
    });
    const body = lastBody();
    expect(sent.calls.at(-1)?.path).toBe('/account/api/v1/licenses/activate-repo');
    expect(body.proofPublicKey).toBe(EXPECTED);
    expect(JSON.stringify(body)).not.toContain(CREDENTIAL);
  });

  it('the single issue sends no proof key for a repository with no credential', async () => {
    await issueRepoLicense('m', {} as never, 'key', {
      repositoryGuid: BARE,
      kind: 'grand',
      requestedSizeGb: 1,
    });
    expect(lastBody()).not.toHaveProperty('proofPublicKey');
  });

  it('the batch sends each repository its key, and none where the config holds no credential', async () => {
    await refreshRepoLicensesBatch('m', {} as never, 'key', undefined, {} as never, undefined, [
      { repositoryGuid: ORIGINAL, requestedSizeGb: 1 } as never,
      { repositoryGuid: FORK, requestedSizeGb: 1 } as never,
      { repositoryGuid: BARE, requestedSizeGb: 1 } as never,
    ]);
    const body = lastBody() as { repos: Record<string, unknown>[] };
    const byGuid = new Map(body.repos.map((r) => [r.repositoryGuid, r]));
    expect(byGuid.get(ORIGINAL)?.proofPublicKey).toBe(EXPECTED);
    expect(byGuid.get(FORK)?.proofPublicKey).toBe(EXPECTED);
    expect(byGuid.get(BARE)).not.toHaveProperty('proofPublicKey');
    expect(JSON.stringify(body)).not.toContain(CREDENTIAL);
  });
});
