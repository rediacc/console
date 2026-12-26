import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ execute: vi.fn(), current: vi.fn() }));

const MACHINE = 'ops-worker-2';
const NAMED = '/mnt/rediacc-ds/ds-a';

vi.mock('../config/config-resources.js', () => ({
  configService: {
    getCurrent: m.current,
    getLocalConfig: vi.fn(async () => ({
      machines: { [MACHINE]: { ip: '1.2.3.4', user: 'root', knownHosts: 'kh' } },
      ssh: { privateKeyPath: '/k' },
      sshPrivateKey: 'FAKE_PRIVATE_KEY',
    })),
    getRepository: vi.fn(async (name: string) => ({
      repositoryGuid: `guid-${name}`,
      networkId: 2880,
    })),
    listRepositories: vi.fn(async () => []),
  },
}));
vi.mock('../executor/executor-factory.js', () => ({ getExecutor: () => ({ execute: m.execute }) }));

const { assertRepoMountedOnMachine } = await import('../repo/repo-mount-check.js');
const { machineNamedDatastores, repoDatastorePath } = await import('../repo/repo-location.js');
const { getSSHConnectionDetails } = await import('../machine/ssh-connection.js');

const config = {
  resources: {
    repositories: {
      shop: { placement: { datastore: 'ds-a' } },
      copy: { placement: { datastore: 'ds-a:test' } },
      blog: { placement: { machine: MACHINE } },
    },
    datastores: {
      'ds-b': { backend: { kind: 'local', machine: MACHINE, path: '/mnt/rediacc-ds/ds-b' } },
      'ds-a': { backend: { kind: 'local', machine: MACHINE, path: NAMED } },
      'ds-ceph': { backend: { kind: 'rbd', pool: 'rbd', image: 'ds-ceph' } },
      'ds-elsewhere': { backend: { kind: 'local', machine: 'other', path: '/x' } },
      'ds-control-k': { backend: { kind: 'rbd', pool: 'rbd', image: 'c' }, cluster: 'k' },
    },
  },
  state: {
    datastores: {
      'ds-a': { attachedTo: MACHINE },
      'ds-ceph': { attachedTo: MACHINE },
      'ds-elsewhere': { attachedTo: 'other' },
      'ds-control-k': { attachedTo: MACHINE },
    },
  },
};

/** A machine that lists `guid-shop` on ds-a and `guid-blog` on its default datastore. */
function listing(options: { datastore?: string }) {
  const name = options.datastore === NAMED ? 'guid-shop' : 'guid-blog';
  return { success: true, exitCode: 0, stdout: JSON.stringify([{ name, mounted: true }]) };
}

beforeEach(() => {
  vi.clearAllMocks();
  m.current.mockResolvedValue(config);
  m.execute.mockImplementation(async (options: { datastore?: string }) => listing(options));
});

describe('an app on a named datastore', () => {
  it('is found deployed there', async () => {
    await expect(assertRepoMountedOnMachine('shop', 'guid-shop', MACHINE)).resolves.toBeUndefined();
    expect(m.execute.mock.calls[0][0]).toMatchObject({ datastore: NAMED });
  });

  it('is still refused when it is not mounted there', async () => {
    await expect(assertRepoMountedOnMachine('shop', 'guid-gone', MACHINE)).rejects.toThrow(/shop/);
  });

  it('opens its session in the folder on that datastore', async () => {
    const details = await getSSHConnectionDetails('', MACHINE, 'shop');
    expect(details.workingDirectory).toBe(`${NAMED}/mounts/guid-shop`);
    expect(details.datastore).toBe(NAMED);
    expect(details.environment?.REDIACC_DATASTORE_PATH).toBe(NAMED);
    expect(details.environment?.REDIACC_WORKING_DIR).toBe(`${NAMED}/mounts/guid-shop`);
  });

  it('lives under the mount of the datastore copy when it is placed on one', async () => {
    expect(await repoDatastorePath('copy:x', undefined)).toBe('/mnt/rediacc-ds/ds-a-test');
  });
});

describe('control: an app on the default datastore', () => {
  it('is looked up without a named datastore', async () => {
    await expect(assertRepoMountedOnMachine('blog', 'guid-blog', MACHINE)).resolves.toBeUndefined();
    expect(m.execute.mock.calls[0][0].datastore).toBeUndefined();
  });

  it('keeps its folder, and a machine session keeps the default datastore', async () => {
    const details = await getSSHConnectionDetails('', MACHINE, 'blog');
    expect(details.workingDirectory).toBe(`${WK_DATASTORE_PATH}/mounts/guid-blog`);
    expect((await getSSHConnectionDetails('', MACHINE)).datastore).toBe(WK_DATASTORE_PATH);
    expect(await repoDatastorePath('blog', '/data')).toBe('/data');
  });
});

describe('machineNamedDatastores', () => {
  it('names the attached and the detached docker datastores of the machine', async () => {
    expect(await machineNamedDatastores(MACHINE)).toEqual({
      attached: [
        { name: 'ds-a', path: NAMED },
        { name: 'ds-ceph', path: '/mnt/rediacc-ds/ds-ceph' },
      ],
      detached: ['ds-b'],
    });
  });

  it('is empty without a config', async () => {
    m.current.mockResolvedValue(null);
    expect(await machineNamedDatastores(MACHINE)).toEqual({ attached: [], detached: [] });
  });
});
