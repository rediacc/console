import { beforeEach, describe, expect, it, vi } from 'vitest';

// What happens to the cloud backups is said by the settlement, which knows it. A general line after it said that they age out under the retention policy, which is true of neither a marked app nor one that nobody approved.

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    applyDefaults: () => Promise.resolve({ team: 't' }),
    listRepositories: () => Promise.resolve([]),
    listArchivedRepositories: () => Promise.resolve([]),
  },
}));
vi.mock('../../remote/vscode/index.js', () => ({
  generateConnectionName: () => 'c',
  removePersistedKeys: vi.fn(),
  removeSSHConfigEntry: vi.fn(),
}));
vi.mock('../../services/backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: vi.fn(() => Promise.resolve()),
}));
vi.mock('../repo-delete-settle.js', () => ({
  isFork: () => false,
  settleCloudBackups: vi.fn(() => Promise.resolve()),
  settleConfigEntry: vi.fn(() => Promise.resolve()),
  settleRepoLicense: vi.fn(() => Promise.resolve()),
}));

const infos = vi.hoisted(() => [] as string[]);
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: (m: string) => infos.push(m),
    success: vi.fn(),
    warn: vi.fn(),
    setTimelineRendered: vi.fn(),
  },
}));

import { handleDeleteSuccess } from '../repo-create-delete.js';
import { settleCloudBackups } from '../repo-delete-settle.js';

const ok = { success: true, allSteps: [] } as never;

describe('repo delete says of the cloud backups what the settlement says, and nothing else', () => {
  beforeEach(() => {
    infos.length = 0;
    vi.mocked(settleCloudBackups).mockClear();
  });

  it.each([
    ['without --purge-backups', false],
    ['with --purge-backups', true],
  ])('%s', async (_what, purge) => {
    await handleDeleteSuccess('lva', 'vm1', { repositoryGuid: 'g1' }, false, ok, 'lva', purge);
    expect(settleCloudBackups).toHaveBeenCalledTimes(1);
    expect(infos).toEqual([]);
  });
});
