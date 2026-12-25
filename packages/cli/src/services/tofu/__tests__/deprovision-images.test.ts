/**
 * `machine deprovision` destroys a whole server (finding #dc29a962): it is refused while the machine holds an image
 * the current config does not name, or when nobody can tell.
 */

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
  destroyed: 0,
  removed: [] as string[],
  cleaned: 0,
}));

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
    execute: (call: { functionName: string; commandKind?: { args: { datastore: string } } }) => {
      if (call.functionName === 'datastore_list') {
        const all = [{ name: 'default', implicit: true, state: 'detached' }, ...h.datastores];
        return Promise.resolve({
          success: true,
          stdout: `[datastore_list] ${JSON.stringify(all)}`,
        });
      }
      const listing = h.listings[call.commandKind?.args.datastore ?? ''];
      return Promise.resolve(
        listing === undefined
          ? { success: false, exitCode: 255, error: 'ssh: no route to host' }
          : { success: true, exitCode: 0, stdout: JSON.stringify(listing) }
      );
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

const listing = (guids: string[], datastore: unknown = { total: '95G', available: '90G' }) => ({
  repositories: guids.map((name) => ({ name, repo_name: name === FOREIGN ? 'shop' : undefined })),
  system: { datastore, disk: DISK },
});

beforeEach(() => {
  h.machines = { box: { ip: '1.2.3.4', user: 'u' } };
  h.outputs = () => Promise.resolve({ ipv4: { value: '1.2.3.4' } });
  h.listings = { '/mnt/rediacc': listing([OWN]) };
  h.datastores = [];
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
  mountPath: '/mnt/rediacc-ds/pg',
});

describe('machine deprovision is refused', () => {
  it('for an image this config does not name, with its name, GUID and what to do', async () => {
    h.listings = { '/mnt/rediacc': listing([OWN, FOREIGN]) };
    await refused(new RegExp(`1 repository image.*${FOREIGN} \\(shop\\).*orphan delete`));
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
    ['unmounted: it reads as the disk below', DISK],
    ['missing', { total: 'unknown', available: 'unknown' }],
  ])('when its datastore is %s, since an empty list then proves nothing', async (_what, disk) => {
    h.listings = { '/mnt/rediacc': listing([], disk) };
    await refused(/not mounted or cannot be read/);
  });

  it('when the listing carries no repositories section', async () => {
    h.listings = { '/mnt/rediacc': { system: listing([]).system } };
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
    h.listings = { '/mnt/rediacc': listing([FOREIGN]) };
    const context = { output: createOutputState(), stdout: [], stderr: [] };
    await runInRequestContext(context, () => refused(new RegExp(FOREIGN)));
  });
});

describe('control: machine deprovision goes through', () => {
  it.each([
    ['an empty machine', () => (h.listings = { '/mnt/rediacc': listing([]) })],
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
