/**
 * Every repository has an SSH key of its own: an older record gets one where the config is written anyway, and a session under its name is refused when none can be made.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Record_ = Record<string, unknown>;
const h = vi.hoisted(() => ({
  repos: {} as Record<string, Record<string, unknown>>,
  config: {} as Record<string, unknown>,
  stored: [] as string[],
  refuse: '',
  onRefuse: () => {},
}));
vi.mock('../../config/config-resources.js', () => {
  const keyOf = (ref: string) => (ref in h.repos ? ref : `${ref}:latest`);
  return {
    configService: {
      getCurrent: () => Promise.resolve(h.config),
      getRepositoryKey: (ref: string) =>
        Promise.resolve(keyOf(ref) in h.repos ? keyOf(ref) : undefined),
      getRepository: (ref: string) => Promise.resolve(h.repos[keyOf(ref)]),
      getResourceState: () =>
        Promise.resolve({
          getRepositories: () => h.repos,
          setRepositories: (repos: Record<string, Record_>) => {
            if (h.refuse) {
              h.onRefuse();
              return Promise.reject(new Error(h.refuse));
            }
            h.stored.push(JSON.stringify(repos));
            return Promise.resolve();
          },
        }),
    },
  };
});

import { type RunSlice, runSlicePointers } from '@rediacc/shared/config-crypto';
import { leafPointersOf, wireSections } from '@rediacc/shared/config-slices';
import { bindConfigSave } from '../../config/save-before-machine.js';
import {
  createOutputState,
  type RequestConfigScope,
  runInRequestContext,
} from '../../core/request-context.js';
import { giveKeysToReposOn, giveRepoKey, newRepoKey, requireRepoKey } from '../repo-key.js';

const withKey = { repositoryGuid: 'g2', sshPrivateKey: 'mine', sshPublicKey: 'my pub' };
beforeEach(() => {
  h.repos = {
    'old:latest': { repositoryGuid: 'g1', credential: 'c' },
    'new:latest': { ...withKey },
  };
  h.config = {
    resources: {
      datastores: { fast: {}, pods: { cluster: 'k1' } },
      repositories: {
        old: { placement: { machine: 'm1' }, tags: { latest: {} } },
        new: { placement: { machine: 'm1' }, tags: { latest: {} } },
        named: { placement: { datastore: 'fast' }, tags: { latest: {} } },
        kube: { placement: { datastore: 'pods' }, tags: { latest: {} } },
        other: { placement: { machine: 'm2' }, tags: { latest: {} } },
      },
    },
    state: { datastores: { fast: { attachedTo: 'm1' }, pods: { attachedTo: 'm1' } } },
  };
  h.stored = [];
  h.refuse = '';
});

describe('a key for a repository without one', () => {
  it('is made, stored, and leaves the rest of the record', async () => {
    await giveRepoKey('old');
    expect(h.repos['old:latest']).toMatchObject({
      repositoryGuid: 'g1',
      credential: 'c',
      sshPrivateKey: expect.stringContaining('PRIVATE KEY'),
      sshPublicKey: expect.stringMatching(/^ssh-ed25519 /),
    });
    expect(h.stored).toHaveLength(1);
  });

  it('is not made for one that has it: nothing is written', async () => {
    await giveRepoKey('new');
    expect(h.repos['new:latest']).toEqual(withKey);
    expect(h.stored).toEqual([]);
  });

  it('is not kept when the config cannot be written', async () => {
    h.refuse = 'offline';
    await expect(giveRepoKey('old')).rejects.toThrow('offline');
    expect(h.repos['old:latest']).toEqual({ repositoryGuid: 'g1', credential: 'c' });
  });

  it('is not made where one half is known: the other one exists somewhere', async () => {
    h.repos['old:latest'].sshPublicKey = 'their pub';
    await giveRepoKey('old');
    expect(h.stored).toEqual([]);
    await expect(requireRepoKey('old', 'm1')).rejects.toThrow(/only its public key/);
  });

  describe('in a served run', () => {
    const scope = (pointers?: string[]): RequestConfigScope => ({
      config: h.config as never,
      readCopy: h.config as never,
      ...(pointers && {
        writeback: {
          pointers: runSlicePointers({
            slice: { leaves: pointers.map((pointer) => ({ pointer })) },
          } as RunSlice),
          write: () => Promise.reject(new Error('unused')),
        },
      }),
    });
    const within = (config: RequestConfigScope, run: () => Promise<void>) =>
      runInRequestContext({ output: createOutputState(), stdout: [], stderr: [], config }, run);
    /** The pointers a slice really has: one for each entry of the config as it is stored. */
    const leaves = () => leafPointersOf(wireSections(h.config as never));

    it('is not made when the slice was not handed the app: it can have a key', async () => {
      const others = scope(leaves().filter((pointer) => pointer !== '/repositories/old'));
      const save = vi.fn(() => Promise.resolve());
      bindConfigSave(others, save);
      await within(others, () => giveRepoKey('old'));
      expect(h.stored).toEqual([]);
      expect(save).not.toHaveBeenCalled();
    });

    it('is made when the slice holds the app without one, and is saved before anything goes on', async () => {
      expect(leaves()).toContain('/repositories/old');
      const served = scope(leaves());
      const save = vi.fn(() => {
        expect(h.stored).toHaveLength(1);
        return Promise.resolve();
      });
      bindConfigSave(served, save);
      await within(served, () => giveRepoKey('old'));
      expect(save).toHaveBeenCalledTimes(1);
      expect(h.repos['old:latest'].sshPrivateKey).toBeDefined();
    });

    it('is taken back when it was not saved', async () => {
      const served = scope(leaves());
      bindConfigSave(served, () => Promise.reject(new Error('the page was closed')));
      await expect(within(served, () => giveRepoKey('old'))).rejects.toThrow(
        /the new key was not saved.*not put on the machine/
      );
      expect(JSON.parse(h.stored.at(-1) ?? '')['old:latest']).toEqual({
        repositoryGuid: 'g1',
        credential: 'c',
      });
    });

    it('is not made where nothing can say that it was saved', async () => {
      await expect(within(scope(leaves()), () => giveRepoKey('old'))).rejects.toThrow(
        /no new key is made/
      );
      expect(h.stored).toEqual([]);
    });

    it('is never made in a run that nobody watches: its slice names nothing', async () => {
      const unattended = scope([]);
      bindConfigSave(unattended, () => Promise.resolve());
      await within(unattended, () => giveRepoKey('old'));
      expect(h.stored).toEqual([]);
    });

    it('a refused write leaves the run as it was: the command decides', async () => {
      const served = scope();
      h.refuse = 'no store';
      h.onRefuse = () => {
        served.writeFailure = 'CONFIG_WRITE_UNAVAILABLE';
      };
      await within(served, async () => {
        await expect(giveRepoKey('old')).rejects.toThrow('no store');
      });
      expect(served.writeFailure).toBeUndefined();
    });
  });

  it('for a whole machine: one write, and none for a cluster or another machine', async () => {
    for (const name of ['named', 'kube', 'other']) h.repos[`${name}:latest`] = {};
    await giveKeysToReposOn('m1');
    const has = Object.keys(h.repos).filter((key) => h.repos[key].sshPrivateKey);
    expect(new Set(has)).toEqual(new Set(['named:latest', 'new:latest', 'old:latest']));
    expect(h.stored).toHaveLength(1);
  });

  it('is not made for one in a cluster, asked for by its name', async () => {
    h.repos['kube:latest'] = {};
    await giveRepoKey('kube');
    expect(h.stored).toEqual([]);
  });

  it('two keys are never the same', () => {
    expect(newRepoKey().sshPrivateKey).not.toBe(newRepoKey().sshPrivateKey);
  });
});

describe('requireRepoKey', () => {
  it('makes the key first', async () => {
    await requireRepoKey('old', 'm1');
    expect(h.repos['old:latest'].sshPrivateKey).toBeDefined();
  });

  it('refuses when none can be stored, with the reason and the way to the shell of the machine', async () => {
    h.refuse = 'the config store is offline';
    await expect(requireRepoKey('old', 'm1')).rejects.toThrow(
      /config store is offline.*rdc term connect m1/
    );
  });

  it('refuses a name that the config does not have', async () => {
    await expect(requireRepoKey('nobody', 'm1')).rejects.toThrow(/no such repository/);
  });

  it('asks nothing of one that has its key, offline too', async () => {
    h.refuse = 'offline';
    await expect(requireRepoKey('new', 'm1')).resolves.toBeUndefined();
  });
});
