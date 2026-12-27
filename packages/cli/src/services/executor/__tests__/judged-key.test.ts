/** The repository a policy judges and the one the vault is built for are the same, whatever the family's pointer says. */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { grandTagsOf, resolveRepoKey } from '../../config/config-resources-resolve.js';
import { buildLocalVault } from '../../renet/renet-execution.js';
import { buildRepositories } from '../../renet/renet-vault-sections.js';

const m = vi.hoisted(() => ({ grand: 'latest', key: vi.fn() }));
vi.mock('../../config/config-resources.js', () => ({
  configService: { getRepositoryKey: m.key },
}));

const { judgedKeyOf } = await import('../vault-inputs.js');

const TAGS = {
  latest: { repositoryGuid: 'guid-original' },
  copy: { repositoryGuid: 'guid-copy', grandGuid: 'guid-original' },
};
const configs = Object.fromEntries(
  Object.entries(TAGS).map(([tag, { repositoryGuid, ...rest }]) => [
    `shop:${tag}`,
    { guid: repositoryGuid, name: `shop:${tag}`, ...rest },
  ])
);

/** What services/policy/target.ts reads for a ref. */
function judged(ref: string): string | undefined {
  const flat = Object.fromEntries(Object.entries(TAGS).map(([tag, r]) => [`shop:${tag}`, r]));
  const tags = grandTagsOf({ shop: { grand: m.grand, tags: TAGS } });
  return resolveRepoKey(flat as never, ref, tags);
}

beforeEach(() => {
  m.key.mockReset().mockImplementation(async (ref: string) => judged(ref));
});

describe('the repository that runs', () => {
  it.each(['latest', 'copy'])('is the judged one with the pointer on %s', async (grand) => {
    m.grand = grand;
    for (const repository of ['shop', 'shop:latest', 'shop:copy']) {
      const params = { repository };
      const built = buildRepositories(params, configs, await judgedKeyOf(params, configs));
      expect(built.repoGuid, repository).toBe(configs[judged(repository) ?? ''].guid);
    }
  });

  it.each([
    ['repository_up', 'desk:live'],
    ['repository_up', 'desk:latest'],
    ['repository_mount', 'desk:live'],
  ])('%s of "desk" states the lineage of the one that starts: %s', (functionName, judgedKey) => {
    const desk = {
      'desk:latest': { guid: 'other', name: 'desk:latest', lineage: 'original' as const },
      'desk:live': { guid: 'app', name: 'desk:live' },
    };
    const vault = JSON.parse(
      buildLocalVault({
        functionName,
        machineName: 'm1',
        machine: { ip: '192.0.2.1', user: 'u' },
        sshPrivateKey: 'K',
        sshPublicKey: '',
        sshKnownHosts: '',
        params: { repository: 'desk' },
        repositoryConfigs: desk,
        judgedKey,
      } as Parameters<typeof buildLocalVault>[0])
    ) as { task: { repository: string }; params: Record<string, unknown> };
    const starts = desk[judgedKey as keyof typeof desk].guid;
    expect(vault.task.repository).toBe(starts);
    expect(vault.params.grand).toBe(starts);
    // The word of a person about the other one is not said about this one.
    expect(vault.params.lineage_by).toBe(starts === 'other' ? 'person' : undefined);
  });

  it('is looked up for a bare name with several members only', async () => {
    await judgedKeyOf({ repository: 'shop:copy' }, configs);
    await judgedKeyOf({}, configs);
    await judgedKeyOf({ repository: 'shop' }, { 'shop:latest': configs['shop:latest'] });
    expect(m.key).not.toHaveBeenCalled();
  });
});
