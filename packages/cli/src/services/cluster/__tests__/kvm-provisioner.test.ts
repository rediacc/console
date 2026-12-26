import { userInfo } from 'node:os';
import { describe, expect, it } from 'vitest';
import type { ClusterConfig } from '../../../types/index.js';
import { clusterCephPool, kvmVmUser } from '../kvm-provisioner.js';

// #17: the ops phase must create the SAME pool the cluster/datastore path uses (default `rbd`), threaded via CEPH_POOL_NAME, so ops + install converge ONE pool instead of a `rediacc_rbd_pool` + `rbd` double-pool.
describe('clusterCephPool (#17 single-pool ops env)', () => {
  it('returns the cluster ceph pool for a ceph cluster (default rbd)', () => {
    const cfg: ClusterConfig = {
      provider: 'kvm',
      pools: [
        { name: 'cp', role: 'k8s-server', count: 1 },
        { name: 'storage', role: 'ceph', count: 2 },
      ],
    };
    expect(clusterCephPool(cfg)).toBe('rbd');
  });

  it('honors an explicit cluster.ceph.pool', () => {
    const cfg: ClusterConfig = {
      provider: 'kvm',
      pools: [
        { name: 'cp', role: 'k8s-server', count: 1 },
        { name: 'storage', role: 'ceph', count: 2 },
      ],
      ceph: { pool: 'app-pool' },
    };
    expect(clusterCephPool(cfg)).toBe('app-pool');
  });

  it('returns undefined for a cluster with no ceph pool (nothing to name)', () => {
    const cfg: ClusterConfig = {
      provider: 'kvm',
      pools: [{ name: 'cp', role: 'k8s-server', count: 1 }],
    };
    expect(clusterCephPool(cfg)).toBeUndefined();
  });
});

// `cluster create` on the dev lab failed "192.168.115.11:22 rejected the SSH credentials": the machines were materialized as root, while renet's cloud-init creates the host's own account on a KVM VM.
describe('kvmVmUser (the account a KVM VM is created for)', () => {
  it('follows renet VMUser: SUDO_USER first, then USER', () => {
    expect(kvmVmUser({ SUDO_USER: 'alice', USER: 'root' })).toBe('alice');
    expect(kvmVmUser({ USER: 'bob' })).toBe('bob');
  });

  it('falls back to the OS account when neither variable is set', () => {
    expect(kvmVmUser({})).toBe(userInfo().username);
  });

  it('matches renet VMUser for a root run: USER=root stays root', () => {
    expect(kvmVmUser({ USER: 'root' })).toBe('root');
  });
});
