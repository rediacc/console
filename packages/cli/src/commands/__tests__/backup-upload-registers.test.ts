/**
 * What `rdc backup upload` writes into the config for the image it has brought to a machine.
 */
import { expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ added: [] as [string, Record<string, unknown>][] }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    listRepositories: () => Promise.resolve([]),
    allocateNetworkId: () => Promise.resolve(2816),
    addRepository: (key: string, record: Record<string, unknown>) => {
      h.added.push([key, record]);
      return Promise.resolve();
    },
  },
}));
vi.mock('../../services/config/network-id-discovery.js', () => ({
  targetFloor: () => Promise.resolve(undefined),
}));
vi.mock('../../services/backup/dr-nudge.js', () => ({
  warnIfConfigStorageUnenrolled: () => Promise.resolve(),
}));
vi.mock('../../services/backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: () => Promise.resolve(),
}));

import { realUploadDeps } from '../backup-image-deps.js';

it('an uploaded repository is registered with an SSH key of its own, never that of its source', async () => {
  const deps = await realUploadDeps(new AbortController().signal, { json: true });
  const entry = {
    name: 'shop',
    machine: 'm1',
    guid: 'aaaaaaaa-0000-4000-8000-000000000001',
    credential: 'disk password',
  };
  await deps.register({ ...entry, tag: 'one' } as never);
  await deps.register({ ...entry, tag: 'two' } as never);
  const [first, second] = h.added;
  expect(first).toEqual([
    'shop:one',
    expect.objectContaining({
      repositoryGuid: entry.guid,
      credential: 'disk password',
      sshPrivateKey: expect.stringContaining('PRIVATE KEY'),
      sshPublicKey: expect.stringMatching(/^ssh-ed25519 /),
    }),
  ]);
  expect(second[1].sshPublicKey).not.toBe(first[1].sshPublicKey);
});
