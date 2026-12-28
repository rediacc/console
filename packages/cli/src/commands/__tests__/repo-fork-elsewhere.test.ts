/** `repo fork --to <machine>`: a fork of an app on another machine, in one command. */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COMMAND_METADATA } from '../../config/command-metadata.js';
import en from '../../i18n/locales/en/cli.json' with { type: 'json' };

const w = vi.hoisted(() => ({
  repos: {} as Record<string, object>,
  /** The network IDs that each machine uses. One without an entry does not answer. */
  floors: {} as Record<string, number[]>,
  allocate: vi.fn(() => Promise.resolve(64)),
}));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: (key: string) => Promise.resolve(w.repos[key]),
    listRepositories: () =>
      Promise.resolve(Object.entries(w.repos).map(([name, config]) => ({ name, config }))),
    addRepository: (key: string, record: object) => {
      w.repos[key] = record;
      return Promise.resolve();
    },
    removeRepository: (key: string) => {
      delete w.repos[key];
      return Promise.resolve();
    },
    allocateNetworkId: w.allocate,
  },
}));
vi.mock('../../services/config/network-id-discovery.js', async (original) => ({
  ...(await original<object>()),
  targetFloor: ({ machine }: { machine: string }) =>
    machine in w.floors
      ? Promise.resolve(w.floors[machine])
      : Promise.reject(new Error('no answer')),
}));

const { earlierRun, elsewhereKey } = await import('../repo-fork-elsewhere.js');
const { registerFork } = await import('../repo-fork-registration.js');

describe('the texts that lead to a fork on another machine', () => {
  const { fork, push } = en.commands.repo;
  const toolText = (path: string) => COMMAND_METADATA[path].mcp?.descriptionOverride ?? '';

  it.each([
    ['the help of repo fork', fork.description],
    ['the result of repo fork', fork.completed],
    ['the help of repo push', push.description],
    ['the tool repo_fork', toolText('repo fork')],
    ['the tool repo_push', toolText('repo push')],
  ])('%s names the one command and no restore of a fork', (_where, text) => {
    expect(text).toMatch(/fork .*--to <machine>|`to`/);
    expect(text).not.toMatch(/then (boot the artifact|backup_restore|push\b|transfer)/);
  });

  it('says that a restored copy is an app of its own', () => {
    expect(push.description).toContain('app of its own');
    expect(toolText('repo push')).toContain('app of its own');
  });
});

const APP = { repositoryGuid: 'app', credential: 'c', placement: { machine: 'src' } };
const FORK = {
  repositoryGuid: 'f1',
  grandGuid: 'app',
  parentGuid: 'app',
  tag: 'try',
  networkId: 7,
  placement: { machine: 'dst' },
};
const meant = { parent: 'shop:latest', config: APP as never, tag: 'try', to: 'dst' };

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(w, { repos: { 'shop:latest': APP }, floors: { src: [1], dst: [9] } });
});

describe('the name and the record of a fork on another machine', () => {
  it('names it after the app, the machine and the tag', () => {
    expect(elsewhereKey(meant)).toBe('shop-dst:try');
    expect(() => elsewhereKey({ ...meant, to: 'm'.repeat(60) })).toThrow(/63 characters/);
  });

  it('records the parent, the grand and the new place, above the numbers of both machines', async () => {
    const made = await registerFork(
      ...(['shop:latest', 'shop-dst:try', 'try', 'src', APP as never, false, []] as const),
      'dst'
    );
    expect(w.repos['shop-dst:try']).toMatchObject({
      repositoryGuid: made.repositoryGuid,
      parentGuid: 'app',
      grandGuid: 'app',
      placement: { machine: 'dst' },
    });
    expect(w.allocate).toHaveBeenCalledWith({ floor: [1, 9] });
  });

  it('writes nothing when one of the machines does not say its numbers', async () => {
    w.floors = { src: [1] };
    await expect(
      registerFork(
        ...(['shop:latest', 'shop-dst:try', 'try', 'src', APP as never, false, []] as const),
        'dst'
      )
    ).rejects.toThrow('no answer');
    expect(Object.keys(w.repos)).toEqual(['shop:latest']);
  });

  it('finds what an earlier run has registered, and nothing under a free name', async () => {
    expect(await earlierRun(meant)).toBeUndefined();
    w.repos['shop-dst:try'] = FORK;
    expect(await earlierRun(meant)).toMatchObject({ repositoryGuid: 'f1' });
    expect(await earlierRun({ ...meant, tag: 'other' })).toBeUndefined();
  });

  it.each([
    ['an original', 'shop-dst:latest', { repositoryGuid: 'x', placement: { machine: 'dst' } }],
    ['a fork of another app', 'shop-dst:a', { ...FORK, grandGuid: 'y', parentGuid: 'y' }],
    ['a fork at another place', 'shop-dst:a', { ...FORK, placement: { machine: 'm3' } }],
    ['a restored copy', 'shop-dst:a', { ...FORK, parentGuid: undefined }],
  ])('refuses a family that holds %s', async (_what, key, record) => {
    w.repos[key] = record;
    await expect(earlierRun(meant)).rejects.toThrow(/not a set of forks of "shop" on dst/);
  });

  it('refuses the name of a fork that has another parent', async () => {
    w.repos['shop-dst:try'] = { ...FORK, parentGuid: 'other' };
    await expect(earlierRun(meant)).rejects.toThrow(/another fork/);
  });
});
