/**
 * `machine deprovision` destroys a whole server (finding #dc29a962): it is refused while the machine holds an image
 * the current config does not name, or when nobody can tell.
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const OWN = '11111111-1111-4111-8111-111111111111';
const FOREIGN = '33333333-3333-4333-8333-333333333333';
const DISK = { total: '100G', available: '80G' };

const h = vi.hoisted(() => ({
  machines: {} as Record<string, unknown>,
  outputs: () => Promise.resolve({} as Record<string, unknown>),
  /** Mount -> the listing renet answers for it; a missing mount fails the listing. */
  listings: {} as Record<string, unknown>,
  datastores: [] as unknown[],
  /** What renet says about the default datastore, and about the one at a path of its own. */
  standard: {} as Record<string, unknown>,
  status: undefined as unknown,
  /** Mount -> what renet says is aside there; or how the question fails. */
  aside: {} as Record<string, unknown> | string | Error,
  asked: [] as string[],
  destroyed: 0,
  removed: [] as string[],
  cleaned: 0,
}));

/** What `datastore_list` answers: the default datastore, and the named ones. */
const listed = () => {
  const standard = {
    name: 'default',
    implicit: true,
    state: 'detached',
    mountPath: WK_DATASTORE_PATH,
    ...h.standard,
  };
  const stdout = `[datastore_list] ${JSON.stringify([standard, ...h.datastores])}`;
  return Promise.resolve({ success: true, stdout });
};

/** The images in the datastore at `mount`, or a machine that does not answer. */
const imagesAt = (mount: string) =>
  Promise.resolve(
    h.listings[mount] === undefined
      ? { success: false, exitCode: 255, error: 'ssh: no route to host' }
      : { success: true, exitCode: 0, stdout: JSON.stringify(h.listings[mount]) }
  );

const askedAside = vi.hoisted(() => (mount: string) => {
  h.asked.push(mount);
  if (h.aside instanceof Error) return Promise.reject(h.aside);
  if (typeof h.aside === 'string') {
    return Promise.resolve({ success: false, exitCode: 1, error: h.aside });
  }
  const answer = h.aside[mount] ?? { put_aside: [], push_refused: [] };
  return Promise.resolve({
    success: true,
    stdout: `[repository_put_aside_list] ${JSON.stringify(answer)}`,
  });
});

vi.mock('node:fs', () => ({ existsSync: () => true }));
vi.mock('../../account/licensed-machines.js', () => ({
  removeMachineAndPlace: (name: string) => {
    h.removed.push(name);
    return Promise.resolve();
  },
}));
vi.mock('../../account/license-retire.js', () => ({}));
vi.mock('../../account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: 'none' }),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getLocalConfig: () => Promise.resolve({ ssh: {}, machines: h.machines }),
    listRepositories: () =>
      Promise.resolve([{ name: 'app:latest', config: { repositoryGuid: OWN.toUpperCase() } }]),
  },
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), warn: vi.fn(), success: vi.fn() },
}));
vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: {
      functionName: string;
      datastore?: string;
      commandKind?: { args: { datastore: string } };
    }) => {
      if (call.functionName === 'datastore_list') return listed();
      if (call.functionName === 'datastore_status') {
        return Promise.resolve({
          success: h.status !== undefined,
          error: 'datastore not initialized',
          stdout: `[datastore_status] ${JSON.stringify(h.status)}`,
        });
      }
      return call.commandKind
        ? imagesAt(call.commandKind.args.datastore)
        : askedAside(call.datastore ?? '');
    },
  }),
}));
vi.mock('../../provision/infra-provision.js', () => ({}));
vi.mock('../../renet/machine-bootstrap.js', () => ({}));
vi.mock('../../renet/renet-execution.js', () => ({}));
vi.mock('../executor.js', () => ({
  TofuExecutor: class {
    getOutputs = () => h.outputs();
    destroy = () => {
      h.destroyed += 1;
      return Promise.resolve();
    };
    cleanup = () => {
      h.cleaned += 1;
      return Promise.resolve();
    };
  },
}));

import { createOutputState, runInRequestContext } from '../../core/request-context.js';
import { destroyCloudMachine } from '../provision.js';

const listing = (guids: string[]) => ({
  repositories: guids.map((name) => ({ name, repo_name: name === FOREIGN ? 'shop' : undefined })),
  // The sizes of the disk below, as for a datastore on a partition of its own: they prove nothing.
  system: { datastore: DISK, disk: DISK },
});

beforeEach(() => {
  h.machines = { box: { ip: '1.2.3.4', user: 'u' } };
  h.outputs = () => Promise.resolve({ ipv4: { value: '1.2.3.4' } });
  h.listings = { [WK_DATASTORE_PATH]: listing([OWN]) };
  h.datastores = [];
  h.standard = { mounted: true };
  h.status = undefined;
  h.aside = {};
  h.asked = [];
  h.destroyed = 0;
  h.removed = [];
  h.cleaned = 0;
});

/** Both forms are refused, `--force` too, and nothing is touched: not the server, the config or the state folder. */
async function refused(reason: RegExp): Promise<void> {
  for (const force of [false, true]) {
    const error = await destroyCloudMachine('box', { force }).catch((e: unknown) => e);
    expect(error).toMatchObject({ exitCode: 12, message: expect.stringMatching(reason) });
    expect((error as Error).message).toMatch(/[Nn]othing was destroyed/);
  }
  expect([h.destroyed, h.removed, h.cleaned]).toEqual([0, [], 0]);
}

const pool = (state: string, backend = 'local') => ({
  name: 'pg',
  backend,
  state,
  mounted: state === 'attached',
  mountPath: '/mnt/rediacc-ds/pg',
});

describe('machine deprovision is refused', () => {
  it('for an image this config does not name, with its name, GUID and what to do', async () => {
    h.listings = { [WK_DATASTORE_PATH]: listing([OWN, FOREIGN]) };
    await refused(
      new RegExp(
        `1 repository image.*${FOREIGN} \\(shop\\).*orphan delete.*machine prune box --orphaned-repos --force`
      )
    );
  });

  it('for such an image in a named datastore', async () => {
    h.datastores = [pool('attached')];
    h.listings['/mnt/rediacc-ds/pg'] = listing([FOREIGN]);
    await refused(new RegExp(FOREIGN));
  });

  it('when the machine does not answer, and names the way that destroys nothing', async () => {
    h.listings = {};
    await refused(/no route to host.*rdc machine remove box/);
  });

  it.each([
    ['is not mounted', { mounted: false }, /\/mnt\/rediacc is not mounted/],
    ['cannot be read', { mounted: true, repositoriesError: 'EIO' }, /cannot be read: EIO/],
    ['has an unreadable mount table', { mounted: false, mountError: 'EACCES' }, /EACCES/],
    ['is not known to a renet from before the field', {}, /too old.*rdc machine setup box/],
  ])(
    'when its datastore %s, since an empty list then proves nothing',
    async (_what, state, why) => {
      h.listings = { [WK_DATASTORE_PATH]: listing([]) };
      h.standard = state;
      await refused(why);
    }
  );

  describe('with a datastore at a path of its own', () => {
    beforeEach(() => {
      h.machines = { box: { ip: '1.2.3.4', user: 'u', datastore: '/data/' } };
      h.listings['/data'] = listing([OWN]);
      h.status = { path: '/data', mounted: true };
    });

    it('for a foreign image in the default one beside it', async () => {
      h.listings[WK_DATASTORE_PATH] = listing([FOREIGN]);
      await refused(new RegExp(FOREIGN));
    });

    it('for one in it, or when it is not mounted or unknown to renet', async () => {
      h.listings['/data'] = listing([FOREIGN]);
      await refused(new RegExp(FOREIGN));
      h.listings['/data'] = listing([]);
      h.status = { path: '/data', mounted: false };
      await refused(/\/data is not mounted/);
      h.status = undefined;
      await refused(/not initialized/);
    });

    it('control: goes through, with the default one mounted or not', async () => {
      await destroyCloudMachine('box');
      h.standard = { mounted: false };
      h.listings = { '/data': listing([OWN]) };
      await destroyCloudMachine('box');
      expect(h.destroyed).toBe(2);
    });
  });

  describe('for a copy that a transfer put aside, which no listing of images has', () => {
    const copy = {
      name: OWN,
      path: 'x',
      written: '2026-12-24T22:10:00.123Z',
      allocated: 41 * 1024 ** 3,
    };

    it('with its name, size and last write, and what a person can do', async () => {
      h.aside = { [WK_DATASTORE_PATH]: { put_aside: [copy], push_refused: [] } };
      await refused(
        new RegExp(
          `1 copy/copies.*app:latest \\(${OWN}\\): 41\\.0 GB, last written 2026-12-24T22:10:00Z, ${WK_DATASTORE_PATH}.*sudo renet repository put-aside --list --datastore ${WK_DATASTORE_PATH}'`
        )
      );
    });

    it('in any datastore of the machine', async () => {
      h.datastores = [pool('attached')];
      h.listings['/mnt/rediacc-ds/pg'] = listing([OWN]);
      h.aside = {
        ['/mnt/rediacc-ds/pg']: { put_aside: [{ ...copy, name: FOREIGN }], push_refused: [] },
      };
      await refused(new RegExp(`${FOREIGN}: 41.*--datastore /mnt/rediacc-ds/pg'`));
      expect(new Set(h.asked)).toEqual(new Set([WK_DATASTORE_PATH, '/mnt/rediacc-ds/pg']));
    });

    it.each([
      [
        'the renet there does not know the question',
        () => (h.aside = 'unknown function'),
        /unknown function/,
      ],
      ['no renet can be put there', () => (h.aside = new Error('upload failed')), /upload failed/],
      [
        'they cannot be read',
        () => (h.aside = { [WK_DATASTORE_PATH]: { error: 'EACCES' } }),
        /EACCES/,
      ],
      [
        'the answer has no list',
        () => (h.aside = { [WK_DATASTORE_PATH]: { put_aside: null } }),
        /no list/,
      ],
    ])('or when %s, with the way for a machine that is gone', async (_what, prepare, why) => {
      prepare();
      await refused(why);
      await refused(/rdc machine setup box/);
      await refused(
        /a person can delete it at the provider.*rdc machine remove box.*Nobody can look/
      );
    });

    it('is asked last, since the question brings the current renet to the machine', async () => {
      h.listings = { [WK_DATASTORE_PATH]: listing([FOREIGN]) };
      await refused(new RegExp(FOREIGN));
      expect(h.asked).toEqual([]);
    });
  });

  it('when the listing carries no repositories section', async () => {
    h.listings = { [WK_DATASTORE_PATH]: { system: listing([]).system } };
    await refused(/could not be listed/);
  });

  it('while a detached local datastore cannot be read', async () => {
    h.datastores = [pool('detached')];
    await refused(/detached datastore\(s\) pg/);
  });

  it('when the state under that name is the server of another config', async () => {
    h.outputs = () => Promise.resolve({ ipv4: { value: '9.9.9.9' } });
    await refused(/at 1\.2\.3\.4.*belongs to 9\.9\.9\.9/);
  });

  it('when this config does not have the machine, or the state cannot be read', async () => {
    h.outputs = () => Promise.reject(new Error('state is locked'));
    await refused(/state is locked/);
    h.machines = {};
    await refused(/not in this config/);
  });

  it('inside the hosted service too', async () => {
    h.listings = { [WK_DATASTORE_PATH]: listing([FOREIGN]) };
    const context = { output: createOutputState(), stdout: [], stderr: [] };
    await runInRequestContext(context, () => refused(new RegExp(FOREIGN)));
  });
});

describe('control: machine deprovision goes through', () => {
  it.each([
    ['an empty machine', () => (h.listings = { [WK_DATASTORE_PATH]: listing([]) })],
    ['only repositories of this config', () => undefined],
    [
      'the same in a named datastore',
      () => {
        h.datastores = [pool('attached')];
        h.listings['/mnt/rediacc-ds/pg'] = listing([OWN]);
      },
    ],
    // Its bytes are on the Ceph cluster, not on this machine.
    ['a detached Ceph datastore', () => (h.datastores = [pool('detached', 'ceph')])],
  ])('%s', async (_what, prepare) => {
    prepare();
    await destroyCloudMachine('box');
    expect([h.destroyed, h.removed, h.cleaned]).toEqual([1, ['box'], 1]);
  });
});
