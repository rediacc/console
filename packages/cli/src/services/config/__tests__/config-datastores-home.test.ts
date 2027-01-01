import { beforeEach, describe, expect, it, vi } from 'vitest';

const config = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock('../config-resources.js', () => ({
  configService: { getCurrent: () => Promise.resolve(config.current) },
}));

const { requireDatastoreHome } = await import('../config-datastores.js');

const local = { backend: { kind: 'local', machine: 'home', path: '/mnt/rediacc-ds/tier1' } };
const rbd = { backend: { kind: 'rbd', pool: 'rbd', image: 'tier1' } };

function given(record: object, state?: object): void {
  config.current = {
    resources: { datastores: { tier1: record } },
    state: { datastores: state ? { tier1: state } : {} },
  };
}

describe('requireDatastoreHome', () => {
  beforeEach(() => {
    config.current = {};
  });

  it('is the holder, then the last holder, then the home of a local pool', async () => {
    given(local, { attachedTo: 'holder', lastHolder: 'before' });
    await expect(requireDatastoreHome('tier1')).resolves.toBe('holder');
    given(local, { lastHolder: 'before' });
    await expect(requireDatastoreHome('tier1')).resolves.toBe('before');
    given(local);
    await expect(requireDatastoreHome('tier1')).resolves.toBe('home');
  });

  it('refuses a name that is not in the config, and a Ceph one no machine ever held', async () => {
    given(rbd);
    await expect(requireDatastoreHome('tier1')).rejects.toThrow(/not attached/);
    await expect(requireDatastoreHome('other')).rejects.toThrow(/not in this config/);
  });
});
