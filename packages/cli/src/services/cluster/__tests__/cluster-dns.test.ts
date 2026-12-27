/** What a refusal of Cloudflare does to a cluster: its creation goes on, and its teardown says what may be left. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClusterConfig } from '../../../types/index.js';

const h = vi.hoisted(() => ({ push: vi.fn(), remove: vi.fn(), ensure: vi.fn(), warn: vi.fn() }));

vi.mock('../../config/config-cluster-ops.js', () => ({
  resolveControlNode: () => Promise.resolve('n1'),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getLocalMachine: () =>
      Promise.resolve({ ip: '192.0.2.7', infra: { baseDomain: 'example.com' } }),
    setMachineInfra: () => Promise.resolve(),
    getLocalConfig: () => Promise.resolve({}),
  },
}));
vi.mock('../../core/output.js', () => ({ outputService: { info: vi.fn(), warn: h.warn } }));
vi.mock('../../provision/infra-provision.js', () => ({
  pushInfraConfig: h.push,
  removeClusterDnsRecords: h.remove,
  ensureClusterDnsRecords: h.ensure,
}));
vi.mock('../../tofu/provider-resolver.js', () => ({ isKvmProvider: () => false }));

import { configureControlNodeDns, removeControlNodeDns } from '../cluster-dns.js';

const cluster = { provider: 'p' } as unknown as ClusterConfig;

describe('the DNS records of a cluster', () => {
  beforeEach(() => vi.resetAllMocks());

  it('a refusal is no reason to leave the control node without its configuration', async () => {
    await configureControlNodeDns('c1', cluster, { baseDomain: 'example.com' });
    expect(h.push).toHaveBeenCalledExactlyOnceWith(
      'n1',
      expect.objectContaining({ onRefusal: 'warn' })
    );
  });

  it('a push that fails is said with its command, and the records of the cluster are still written', async () => {
    h.push.mockRejectedValue(new Error('the proxy does not run'));
    await configureControlNodeDns('c1', cluster, { baseDomain: 'example.com' });
    expect(h.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/rdc machine infra push n1.*the proxy does not run/s)
    );
    expect(h.ensure).toHaveBeenCalledOnce();
  });

  it('a removal that fails is said', async () => {
    h.remove.mockRejectedValue(new Error('Cloudflare refused the search'));
    await removeControlNodeDns('c1', cluster);
    expect(h.warn).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/may still exist: Cloudflare refused the search/)
    );
  });
});
