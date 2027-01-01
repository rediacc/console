import { describe, expect, it } from 'vitest';
import type { RepositoryConfig } from '../../../types/index.js';
import { decomposeRepositories, flattenRepositories } from '../flat-repositories.js';

describe('a repository read from the config and written back', () => {
  it.each(['fork', 'original'] as const)('is still what a person called it: %s', (lineage) => {
    const repo = { repositoryGuid: 'g1', lineage } as RepositoryConfig;
    const { families, stateRepos } = decomposeRepositories({ 'shop:old': repo }, {});
    expect(families.shop.tags.old).toEqual(repo);
    expect(flattenRepositories(families, stateRepos)['shop:old']).toEqual({ ...repo, tag: 'old' });
  });
});
