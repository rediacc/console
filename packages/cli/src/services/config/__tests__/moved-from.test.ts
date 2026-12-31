/** The machine that a family is on its way from: it comes with the new place, and each member keeps it until its own move is through. */

import { describe, expect, it, vi } from 'vitest';
import { ConfigServiceBase } from '../config-base.js';
import { decomposeRepositories, flattenRepositories } from '../flat-repositories.js';

const guid = (last: string) => `33333333-3333-4333-8333-33333333333${last}`;
type Repos = Record<string, Record<string, unknown>>;

function serviceWith(repos: Repos) {
  const service = new ConfigServiceBase();
  const setRepositories = vi.fn(() => Promise.resolve());
  vi.spyOn(service, 'getResourceState').mockResolvedValue({
    getRepositories: () => repos,
    setRepositories,
  } as never);
  return { service, setRepositories };
}
const family = (): Repos => ({
  'shop:latest': { repositoryGuid: guid('1'), placement: { machine: 'box1' } },
  'shop:test': { repositoryGuid: guid('2'), placement: { machine: 'box1' } },
  'blog:latest': { repositoryGuid: guid('3'), placement: { machine: 'box1' } },
});

describe('the machine that a family comes from', () => {
  it('is written with the new place, for its members alone, and goes one by one', async () => {
    const repos = family();
    const { service, setRepositories } = serviceWith(repos);
    await service.setRepositoryPlacement('shop', { machine: 'box2' }, 'box1');
    const from = { machine: 'box1', at: expect.any(String) as string };
    expect([repos['shop:latest'].movedFrom, repos['shop:test'].movedFrom]).toEqual([from, from]);
    expect(repos['blog:latest']).not.toHaveProperty('movedFrom');
    await service.forgetMovedFrom([guid('1').toUpperCase()]);
    expect(repos['shop:latest'].movedFrom).toBeUndefined();
    expect(repos['shop:test'].movedFrom).toEqual(from);
    setRepositories.mockClear();
    await service.forgetMovedFrom([guid('1'), guid('3')]);
    expect(setRepositories).not.toHaveBeenCalled();
  });

  it('keeps the time of the first attempt, and goes when the family is back there', async () => {
    const repos = family();
    const first = { machine: 'box1', at: '2027-01-01T14:17:00Z' };
    repos['shop:test'].movedFrom = first;
    const { service } = serviceWith(repos);
    await service.setRepositoryPlacement('shop', { machine: 'box2' }, 'box1');
    expect(repos['shop:test'].movedFrom).toEqual(first);
    await service.setRepositoryPlacement('shop', { machine: 'box3' });
    expect(repos['shop:test'].movedFrom).toEqual(first);
    await service.setRepositoryPlacement('shop', { machine: 'box1' });
    expect(repos['shop:test'].movedFrom).toBeUndefined();
  });

  it('survives the way into the file and back', () => {
    const from = { machine: 'box1', at: '2027-01-01T14:17:00Z' };
    const flat = { 'shop:test': { repositoryGuid: guid('2'), movedFrom: from } };
    const { families, stateRepos } = decomposeRepositories(flat, {});
    expect(stateRepos).toEqual({ shop: { test: { movedFrom: from } } });
    expect(flattenRepositories(families, stateRepos)['shop:test'].movedFrom).toEqual(from);
  });
});
