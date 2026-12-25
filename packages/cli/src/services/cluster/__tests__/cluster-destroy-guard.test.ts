/**
 * `cluster destroy` deletes whole servers (finding #dc29a962): every machine of the cluster is listed before the first
 * one is touched, and an image this config does not name, or a machine nobody can list, stops the run.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const OWN = '11111111-1111-4111-8111-111111111111';
const FOREIGN = '33333333-3333-4333-8333-333333333333';

const h = vi.hoisted(() => ({
  provider: 'kvm',
  poolRole: 'k8s-agent',
  machines: {} as Record<string, { ip: string; cluster?: { cluster: string; pool: string } }>,
  ids: {} as Record<string, number[]>,
  /** Machine -> the images on it; a missing machine does not answer. */
  images: {} as Record<string, string[]>,
  datastores: {} as Record<string, unknown[]>,
  outputs: () => Promise.resolve({} as Record<string, { value: unknown }>),
  folder: true,
  listed: [] as string[],
  touched: [] as string[],
  warn: [] as string[],
}));

const touch = vi.hoisted(() => (what: string) => (name?: unknown): Promise<void> => {
  h.touched.push(typeof name === 'string' ? `${what} ${name}` : what);
  return Promise.resolve();
});

vi.mock('node:fs', async (original) => ({
  ...(await original<typeof import('node:fs')>()),
  existsSync: () => h.folder,
}));
vi.mock('../kvm-provisioner.js', () => ({ teardownKvmCluster: () => touch('servers')() }));
vi.mock('../cluster-cleanup.js', () => ({
  cleanClusterMachines: async (_c: string, names: string[]) => {
    for (const name of names) await touch('clean')(name);
    return [];
  },
}));
vi.mock('../cluster-ceph-install.js', () => ({}));
vi.mock('../cluster-kube.js', () => ({}));
vi.mock('../cluster-membership.js', () => ({}));
vi.mock('../../account/licensed-machines.js', () => ({ removeMachineAndPlace: touch('record') }));
vi.mock('../../account/license-retire.js', () => ({}));
vi.mock('../../provision/infra-provision.js', () => ({}));
vi.mock('../../renet/machine-bootstrap.js', () => ({}));
vi.mock('../../core/audit.js', () => ({ auditService: { recordOperation: () => undefined } }));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: (line: string) => h.warn.push(line) },
}));
vi.mock('../../config/config-cluster-ops.js', () => ({
  getCluster: () =>
    Promise.resolve({
      provider: h.provider,
      kvm: { netName: 'n', netBase: '10.0.0', controlId: 1 },
      pools: [{ name: 'w', role: h.poolRole, count: 2 }],
    }),
  resolveControlNode: () => Promise.reject(new Error('none')),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve({ state: { clusters: { prod: { memberIds: h.ids } } } }),
    getLocalConfig: () => Promise.resolve({ machines: h.machines }),
    listMachines: () =>
      Promise.resolve(Object.entries(h.machines).map(([name, config]) => ({ name, config }))),
    listRepositories: () =>
      Promise.resolve([{ name: 'app:latest', config: { repositoryGuid: OWN } }]),
    removeCluster: touch('record'),
  },
}));
vi.mock('../../tofu/executor.js', () => ({
  TofuExecutor: class {
    getOutputs = () => h.outputs();
    destroy = () => touch('servers')();
    cleanup = () => touch('folder')();
  },
}));
vi.mock('../../executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: ({ functionName, machineName }: { functionName: string; machineName: string }) => {
      if (functionName === 'datastore_list') {
        return Promise.resolve({
          success: true,
          stdout: JSON.stringify([
            { name: 'default', implicit: true, mountPath: '/mnt/rediacc', mounted: true },
            ...(h.datastores[machineName] ?? []),
          ]),
        });
      }
      h.listed.push(machineName);
      if (!(machineName in h.images)) {
        return Promise.resolve({ success: false, exitCode: 255, error: 'no route to host' });
      }
      return Promise.resolve({
        success: true,
        stdout: JSON.stringify({
          repositories: h.images[machineName].map((name) => ({ name })),
        }),
      });
    },
  }),
}));

import { destroyCluster } from '../cluster-provision.js';

const member = (ip: string) => ({ ip, cluster: { cluster: 'prod', pool: 'w' } });
const ceph = (state: string) => ({
  name: 'pg',
  backend: 'ceph',
  state,
  mounted: state === 'attached',
  mountPath: '/mnt/pg',
});

beforeEach(() => {
  Object.assign(h, {
    provider: 'kvm',
    poolRole: 'k8s-agent',
    machines: {
      'prod-w-1': member('10.0.0.11'),
      'prod-w-2': member('10.0.0.12'),
      joined: member('10.0.1.1'),
      single: { ip: '10.0.2.2' },
    },
    ids: { w: [11, 12] },
    images: { 'prod-w-1': [OWN], 'prod-w-2': [], joined: [] },
    datastores: {},
    outputs: () =>
      Promise.resolve({
        ipv4_w_1: { value: '10.0.0.11' },
        ipv4_w_2: { value: '10.0.0.12' },
        private_ipv4_w_1: { value: '10.9.0.1' },
      }),
    folder: true,
    listed: [],
    touched: [],
    warn: [],
  });
});

/** Refused with --force too, before any server, machine, record or folder was touched. */
async function refused(reason: RegExp): Promise<void> {
  for (const force of [false, true]) {
    await expect(destroyCluster('prod', { force })).rejects.toMatchObject({
      exitCode: 12,
      message: expect.stringMatching(reason),
    });
  }
  expect(h.touched).toEqual([]);
}

describe.each(['kvm', 'cloud'])('cluster destroy on %s is refused', (provider) => {
  beforeEach(() => {
    h.provider = provider;
  });

  it('for a foreign image on the last machine, before the first one is touched', async () => {
    h.images['prod-w-2'] = [FOREIGN];
    await refused(new RegExp(`"prod-w-2".*1 repository image.*${FOREIGN}.*Nothing was destroyed`));
  });

  it('for one on a machine that joined by hand, and when that machine does not answer', async () => {
    h.images.joined = [FOREIGN];
    await refused(new RegExp(FOREIGN));
    delete h.images.joined;
    await refused(/no route to host.*rdc cluster evict joined --force/);
  });

  it('when a machine cannot be listed', async () => {
    delete h.images['prod-w-2'];
    await refused(/"prod-w-2".*no route to host/);
  });

  it('when the server under a name is another one, or is not in this config', async () => {
    h.machines['prod-w-1'].ip = '10.0.0.99';
    await refused(/at 10\.0\.0\.99.*server at 10\.0\.0\.11/);
    delete h.machines['prod-w-1'];
    await refused(/10\.0\.0\.11 \("prod-w-1"\).*not in this config/);
  });
});

describe('cluster destroy is refused', () => {
  it('when the state of a cloud cluster cannot be read', async () => {
    h.provider = 'cloud';
    h.outputs = () => Promise.reject(new Error('locked'));
    await refused(/locked.*Nothing was destroyed/);
  });

  it('while its own Ceph holds a datastore mounted on none of its machines', async () => {
    h.poolRole = 'ceph';
    h.ids = { w: [21, 22] };
    h.machines['prod-w-1'].ip = '10.0.0.21';
    h.machines['prod-w-2'].ip = '10.0.0.22';
    h.datastores = { joined: [ceph('detached')] };
    await refused(/attached to none of its machines.*pg/);
    // Control: mounted on another machine of the cluster, where it was listed.
    h.datastores['prod-w-1'] = [ceph('attached')];
    await destroyCluster('prod');
    expect(h.touched).toContain('servers');
  });
});

describe('control: cluster destroy goes through', () => {
  it.each([
    ['kvm', ['clean joined', 'servers']],
    ['cloud', ['clean joined', 'servers', 'folder']],
  ])('%s, with only repositories of this config', async (provider, first) => {
    h.provider = provider;
    await destroyCluster('prod');
    expect(h.touched).toEqual([...first, 'record prod-w-1', 'record prod-w-2', 'record prod']);
    // A machine outside the cluster is none of its business.
    expect(h.listed).not.toContain('single');
  });

  it.each(['kvm', 'cloud'])(
    '%s that was only declared: the records go, no server does, and it says so',
    async (provider) => {
      Object.assign(h, { provider, machines: {}, ids: {}, folder: false });
      await destroyCluster('prod');
      expect(h.touched).not.toContain('servers');
      expect(h.touched).toContain('record prod');
      expect(h.warn.join()).toContain('no server of cluster "prod"');
    }
  );
});
