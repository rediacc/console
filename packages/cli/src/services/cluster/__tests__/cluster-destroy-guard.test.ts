/**
 * `cluster destroy` deletes whole servers (finding #dc29a962): every machine of the cluster is listed before the first
 * one is touched, and an image this config does not name, or a machine nobody can list, stops the run.
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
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
  /** Machine -> the copies put aside there. */
  aside: {} as Record<string, unknown[]>,
  /** Machine -> what renet says of everything that lies there. */
  all: {} as Record<string, unknown>,
  outputs: () => Promise.resolve({} as Record<string, { value: unknown }>),
  /** The resources of the OpenTofu state, or undefined without one. */
  state: [] as string[] | undefined,
  /** The VMs on the hypervisor, by id; undefined when it does not answer. */
  vms: undefined as Record<number, string> | undefined,
  proven: true,
  snapshots: {} as Record<number, string[]>,
  neverRecorded: false,
  owner: undefined as string | undefined,
  answer: false,
  asked: [] as string[],
  listed: [] as string[],
  touched: [] as string[],
  warn: [] as string[],
}));

const asideOn = vi.hoisted(() => (machine: string) => {
  const answer = { put_aside: h.aside[machine] ?? [], push_refused: [] };
  return Promise.resolve({ success: true, stdout: JSON.stringify(answer) });
});

/** The `all-repositories` section. */
const everythingOn = vi.hoisted(() => (machine: string) => {
  const all = h.all[machine] ?? { repositories: [] };
  const stdout = JSON.stringify({ repositories: null, all_repositories: all });
  return Promise.resolve({ success: true, stdout });
});

/** The images on a machine, or one that does not answer. */
const imagesOn = vi.hoisted(() => (machine: string) => {
  h.listed.push(machine);
  if (!(machine in h.images)) {
    return Promise.resolve({ success: false, exitCode: 255, error: 'no route to host' });
  }
  const repositories = h.images[machine].map((name) => ({ name }));
  return Promise.resolve({ success: true, stdout: JSON.stringify({ repositories }) });
});

const touch = vi.hoisted(() => (what: string) => (name?: unknown): Promise<void> => {
  h.touched.push(typeof name === 'string' ? `${what} ${name}` : what);
  return Promise.resolve();
});

vi.mock('../../tofu/state-owner.js', () => ({
  stateResources: () => Promise.resolve(h.state),
  stateOwner: () => Promise.resolve(h.owner),
}));
vi.mock('../kvm-group.js', async (original) => ({
  kvmDomain: (await original<typeof import('../kvm-group.js')>()).kvmDomain,
  foreignVms: (await original<typeof import('../kvm-group.js')>()).foreignVms,
  neverRecorded: () => Promise.resolve(h.neverRecorded),
  kvmGroup: () =>
    h.vms === undefined
      ? Promise.reject(new Error('failed to connect to the hypervisor'))
      : Promise.resolve({
          vms: new Map(
            Object.entries(h.vms).map(([id, network]) => [
              Number(id),
              { running: true, network, snapshots: h.snapshots[Number(id)] },
            ])
          ),
          proven: h.proven,
        }),
}));
vi.mock('../../../utils/prompt.js', () => ({
  askInPerson: (question: string) => {
    h.asked.push(question);
    return Promise.resolve(h.answer);
  },
}));
vi.mock('../kvm-provisioner.js', () => ({
  teardownKvmCluster: () => touch('servers')(),
  forgetKvmCluster: () => touch('mark')(),
}));
vi.mock('../cluster-cleanup.js', () => ({
  leftoverError: (message: string, left: { machine: string }[]) =>
    new Error(`${message} [${left.map((l) => l.machine).join()}]`),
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
    getCurrent: () =>
      Promise.resolve({ id: 'mine', state: { clusters: { prod: { memberIds: h.ids } } } }),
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
    execute: ({
      functionName,
      machineName,
      commandKind,
    }: {
      functionName: string;
      machineName: string;
      commandKind?: { args: { sections: string } };
    }) => {
      if (functionName === 'datastore_list') {
        return Promise.resolve({
          success: true,
          stdout: JSON.stringify([
            { name: 'default', implicit: true, mountPath: WK_DATASTORE_PATH, mounted: true },
            ...(h.datastores[machineName] ?? []),
          ]),
        });
      }
      if (functionName === 'repository_put_aside_list') {
        return asideOn(machineName);
      }
      return commandKind?.args.sections === 'all-repositories'
        ? everythingOn(machineName)
        : imagesOn(machineName);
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
    aside: {},
    all: {},
    outputs: () =>
      Promise.resolve({
        ipv4_w_1: { value: '10.0.0.11' },
        ipv4_w_2: { value: '10.0.0.12' },
        private_ipv4_w_1: { value: '10.9.0.1' },
      }),
    state: ['prod-w-1', 'prod-w-2', 'cluster'],
    vms: { 1: 'n', 11: 'n', 12: 'n' },
    proven: true,
    snapshots: {},
    neverRecorded: false,
    owner: undefined,
    answer: false,
    asked: [],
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

  it('for a copy that a transfer put aside on one of its machines', async () => {
    const copy = { name: OWN, written: '2026-12-24T22:10:00Z', allocated: 2048 };
    h.aside['prod-w-2'] = [copy];
    await refused(/"prod-w-2".*1 copy\/copies.*app:latest.*2\.0 KB.*Nothing was destroyed/);
  });

  it('for a Kubernetes repository on one of its machines that this config does not name', async () => {
    const app = { guid: FOREIGN, repo_name: 'shop', kubernetes: true, cluster: 'prod' };
    h.all['prod-w-2'] = { repositories: [{ guid: OWN, kubernetes: true }, app] };
    await refused(
      new RegExp(
        `"prod-w-2".*1 Kubernetes.*: ${FOREIGN} \\(shop, cluster prod\\).*Nothing was destroyed`
      )
    );
    const gone = { guid: OWN, repo_name: 'old', kubernetes: false, deleted: true };
    h.all['prod-w-2'] = { repositories: [gone] };
    await refused(/"prod-w-2".*1 app\(s\) that were deleted.*\(old\).*Nothing was destroyed/);
    h.all['prod-w-2'] = { repositories: [], error: 'repos: EACCES' };
    await refused(/"prod-w-2".*repos: EACCES/);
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
    h.vms = { 1: 'n', 21: 'n', 22: 'n' };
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

describe('cluster destroy on cloud is refused before anything changes', () => {
  beforeEach(() => {
    h.provider = 'cloud';
  });

  it('when the state holds servers without an address', async () => {
    h.outputs = () => Promise.resolve({});
    await refused(/holds prod-w-1, prod-w-2 without an address.*rdc cluster create prod/);
    h.state = ['cluster'];
    await refused(/holds cluster without an address/);
    h.outputs = () => Promise.resolve({ ipv4_w_1: { value: '10.0.0.11' } });
    h.state = ['prod-w-1', 'prod-w-2'];
    await refused(/holds prod-w-2 without an address/);
  });

  it('when the state is missing; the way its text names removes the records', async () => {
    h.state = undefined;
    await refused(/no OpenTofu state.*rdc machine remove <machine>': prod-w-1, prod-w-2/);
    delete h.machines['prod-w-1'];
    delete h.machines['prod-w-2'];
    await destroyCluster('prod');
    expect(h.touched).not.toContain('servers');
    expect(h.touched).toContain('record prod');
  });

  it('for a server a scale-down left; added again it is checked and goes with the cluster', async () => {
    const outputs = {
      ipv4_w_1: { value: '10.0.0.11' },
      ipv4_w_2: { value: '10.0.0.12' },
      ipv4_w_3: { value: '10.0.0.13' },
    };
    h.outputs = () => Promise.resolve(outputs);
    await refused(/rdc machine add prod-w-3 --ip 10\.0\.0\.13 --user/);
    h.machines['prod-w-3'] = { ip: '10.0.0.13' };
    h.images['prod-w-3'] = [FOREIGN];
    await refused(new RegExp(FOREIGN));
    h.images['prod-w-3'] = [];
    await destroyCluster('prod');
    expect(h.touched).toEqual(expect.arrayContaining(['servers', 'record prod-w-3']));
  });
});

describe('cluster destroy on kvm is refused', () => {
  it("when a VM of that name is another config's: on another network, or noted as created by it", async () => {
    h.vms = { 1: 'other', 11: 'n', 12: 'n' };
    await refused(/rediacc-prod-1 carry.*another config/);
    h.vms = { 11: 'n', 12: 'n' };
    h.owner = 'theirs';
    await refused(/rediacc-prod-11, rediacc-prod-12/);
    h.owner = 'mine';
    await destroyCluster('prod');
    expect(h.touched).toContain('servers');
  });

  it('when the hypervisor does not answer: unreachable is not gone', async () => {
    h.vms = undefined;
    await refused(/failed to connect/);
    // renet's own status cannot tell a missing VM from a silent hypervisor.
    Object.assign(h, { vms: {}, proven: false, images: {} });
    await refused(/no route to host/);
    expect(h.asked).toEqual([]);
  });

  it('while a VM of it has snapshots, before a machine is cleaned', async () => {
    h.snapshots = { 12: ['before-upgrade'] };
    await refused(/rediacc-prod-12 \(before-upgrade\).*snapshot-delete/);
  });

  it('while a Ceph VM is left that may hold the images of a lost machine', async () => {
    Object.assign(h, { poolRole: 'ceph', ids: { w: [21, 22] }, vms: { 21: 'n' } });
    h.machines['prod-w-1'].ip = '10.0.0.21';
    h.machines['prod-w-2'].ip = '10.0.0.22';
    delete h.images['prod-w-2'];
    await refused(/"prod-w-2".*no route to host.*rediacc-prod-21\. If nobody needs/);
    // The way the text names: without its Ceph VMs, the records can go.
    Object.assign(h, { vms: {}, answer: true });
    delete h.machines.joined;
    await destroyCluster('prod');
    expect(h.touched).toContain('record prod');
  });
});

describe('cluster destroy on kvm of a create that never finished', () => {
  // `cluster create` refuses a Ceph of which only some VMs exist, and names this command.
  const unfinished = { vms: { 1: 'n', 11: 'n' }, machines: {}, images: {}, neverRecorded: true };

  it('removes the VMs, which no config has and nothing was placed on', async () => {
    Object.assign(h, unfinished, { answer: true });
    await destroyCluster('prod');
    expect(h.touched).toContain('servers');
    expect(h.listed).toEqual([]);
  });

  it('is refused once a machine of it was recorded, or when another config made them', async () => {
    Object.assign(h, unfinished, { neverRecorded: false });
    await refused(/not in this config/);
    Object.assign(h, { neverRecorded: true, owner: 'theirs' });
    await refused(/another config/);
    // A recorded member is checked like any other.
    Object.assign(h, { owner: 'mine', machines: { 'prod-w-1': { ip: '10.0.0.11' } } });
    await refused(/no route to host/);
  });
});

describe('cluster destroy on kvm once VMs are gone', () => {
  it('asks, with --force too, and changes nothing without a yes', async () => {
    h.vms = {};
    await destroyCluster('prod', { force: true });
    expect(h.asked[0]).toMatch(/no VM of cluster "prod".*another computer/);
    expect(h.touched).toEqual([]);
  });

  it('removes only the records after a yes, and names the joined machine it left alone', async () => {
    Object.assign(h, { vms: {}, answer: true, images: {} });
    await expect(destroyCluster('prod')).rejects.toThrow(/\[joined\]/);
    expect(h.touched).toEqual(['mark', 'record prod-w-1', 'record prod-w-2', 'record prod']);
    expect(h.listed).toEqual([]);
  });

  it('with some left: those are checked, and all of it goes after a yes', async () => {
    Object.assign(h, { vms: { 1: 'n', 11: 'n' }, answer: true });
    delete h.images['prod-w-2'];
    h.images['prod-w-1'] = [FOREIGN];
    await refused(new RegExp(FOREIGN));
    h.images['prod-w-1'] = [OWN];
    await destroyCluster('prod');
    expect(h.asked.at(-1)).toMatch(/prod-w-2/);
    expect(h.touched).toEqual(expect.arrayContaining(['servers', 'record prod-w-2']));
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
      Object.assign(h, { provider, machines: {}, ids: {}, state: undefined });
      await destroyCluster('prod');
      expect(h.touched).not.toContain('servers');
      expect(h.touched).toContain('record prod');
      expect(h.warn.join()).toContain('no server of cluster "prod"');
    }
  );
});
