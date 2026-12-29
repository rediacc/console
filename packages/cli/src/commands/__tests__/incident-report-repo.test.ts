import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  resolveRepoRefLocal: vi.fn(),
  getRepository: vi.fn(),
  listRepositories: vi.fn(),
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key} ${JSON.stringify(vars)}` : key,
}));
vi.mock('../../utils/repo-ref-local.js', () => ({ resolveRepoRefLocal: m.resolveRepoRefLocal }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getRepository: m.getRepository, listRepositories: m.listRepositories },
}));
vi.mock('../../services/config/short-name.js', () => ({
  shortName: (key: string) => key.replace(/:latest$/, ''),
}));
vi.mock('../../services/backup/backup-lines.js', () => ({
  machineOf: (placement?: { machine: string }) => Promise.resolve(placement?.machine),
}));

import { configRepo, configRunNames } from '../incident.js';

beforeEach(() => vi.resetAllMocks());

describe('incident declare repository lookup', () => {
  it('resolves through resolveRepoRefLocal and keys a tagged ref by name:tag', async () => {
    m.resolveRepoRefLocal.mockResolvedValue({ name: 'mail', repoKey: 'mail:t1', tag: 't1' });
    m.getRepository.mockResolvedValue({ repositoryGuid: 'guid-1' });
    await expect(configRepo('mail:t1')).resolves.toEqual({ guid: 'guid-1', name: 'mail' });
    expect(m.resolveRepoRefLocal).toHaveBeenCalledWith('mail:t1');
    expect(m.getRepository).toHaveBeenCalledWith('mail:t1');
  });

  it('passes the not-in-config refusal of resolveRepoRefLocal through unchanged', async () => {
    const refusal = new Error('repository "mail" is not in this config.');
    m.resolveRepoRefLocal.mockRejectedValue(refusal);
    await expect(configRepo('mail')).rejects.toBe(refusal);
    expect(m.getRepository).not.toHaveBeenCalled();
  });

  it('refuses a repository without a GUID', async () => {
    m.resolveRepoRefLocal.mockResolvedValue({ name: 'mail', repoKey: 'mail' });
    m.getRepository.mockResolvedValue({});
    await expect(configRepo('mail')).rejects.toThrow('forensics.noRepoGuid');
  });
});

describe('the names that a command on an app can have been given', () => {
  const placement = { machine: 'web1' };
  beforeEach(() => {
    m.listRepositories.mockResolvedValue([
      { name: 'mail:latest', config: { repositoryGuid: 'guid-1', placement } },
      { name: 'mail:t1', config: { repositoryGuid: 'guid-2' } },
    ]);
  });

  it.each([
    ['guid-1', ['mail:latest', 'mail', 'mail:latest@web1', 'mail@web1']],
    ['guid-2', ['mail:t1']],
    ['guid-3', []],
  ])('%s has %o', async (guid, names) => {
    await expect(configRunNames(guid)).resolves.toEqual(names);
  });
});
