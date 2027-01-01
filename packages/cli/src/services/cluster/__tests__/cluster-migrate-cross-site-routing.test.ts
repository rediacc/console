import { createEmptyRdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installJobDeps } from '../../../commands/__tests__/job-deps.js';
import type { ClusterConfig, MachineConfig } from '../../../types/index.js';
import { configService } from '../../config/config-resources.js';
import { auditService } from '../../core/audit.js';
import { outputService } from '../../core/output.js';
import { localExecutorService } from '../../executor/local-executor.js';
import { __setHealthGateClock, __setHealthGateDelay, migrateCluster } from '../cluster-fork.js';

const fsids = vi.hoisted(() => ({ byMachine: {} as Record<string, string | Error> }));
const crossSite = vi.hoisted(() => ({ run: vi.fn() }));

vi.mock('../../machine/machine-connection.js', () => ({
  machineConnections: {
    acquire: (name: string) => {
      const v = fsids.byMachine[name];
      return Promise.resolve({
        sftp: {
          exec: () => (v instanceof Error ? Promise.reject(v) : Promise.resolve(`${v}\n`)),
        },
        release: () => undefined,
      });
    },
  },
}));

vi.mock('../cluster-migrate-cross-site.js', async (importActual) => ({
  ...(await importActual<typeof import('../cluster-migrate-cross-site.js')>()),
  runCrossSite: crossSite.run,
}));

const FSID_A = '11111111-1111-1111-1111-111111111111';
const FSID_B = '22222222-2222-2222-2222-222222222222';

const cephPools = [
  { name: 'cp', role: 'k8s-server' as const, count: 1 },
  { name: 'storage', role: 'ceph' as const, count: 1 },
];
const prod: ClusterConfig = { provider: 'kvm', pools: cephPools, ceph: { pool: 'rbd' } };
const siteb: ClusterConfig = { provider: 'kvm', pools: cephPools, ceph: { pool: 'rbdb' } };
const noCeph: ClusterConfig = {
  provider: 'kvm',
  pools: [{ name: 'cp', role: 'k8s-server' as const, count: 1 }],
};

function stub(clusters: Record<string, ClusterConfig>, destCluster: string | undefined): void {
  vi.spyOn(outputService, 'info').mockReturnValue(undefined);
  vi.spyOn(outputService, 'success').mockReturnValue(undefined);
  vi.spyOn(outputService, 'warn').mockReturnValue(undefined);
  const cfg = createEmptyRdcConfig();
  cfg.resources = { machines: {}, clusters };
  vi.spyOn(configService, 'getCurrent').mockResolvedValue(cfg);
  vi.spyOn(configService, 'getLocalMachine').mockImplementation((name: string) =>
    Promise.resolve({
      ip: '10.0.0.1',
      user: 'root',
      ...(name === 'dest-cp' && destCluster
        ? { cluster: { cluster: destCluster, pool: 'cp' } }
        : {}),
    } as MachineConfig)
  );
  vi.spyOn(auditService, 'recordOperation').mockReturnValue(undefined);
}

function execSpy() {
  return vi.spyOn(localExecutorService, 'execute').mockImplementation((opts) => {
    if (opts.functionName === 'datastore_list') {
      const arr = JSON.stringify([{ name: 'ds-control-prod', backend: 'ceph', cluster: 'prod' }]);
      return Promise.resolve({ success: true, stdout: `[datastore_list] ${arr}` } as never);
    }
    if (opts.functionName === 'ceph_client_config_export') {
      const out = JSON.stringify({ conf: 'Y29uZg==', keyring: 'a2V5' });
      return Promise.resolve({
        success: true,
        stdout: `[ceph_client_config_export] ${out}`,
      } as never);
    }
    return Promise.resolve({ success: true } as never);
  });
}

let restoreJobDeps: () => void;
beforeEach(() => {
  __setHealthGateDelay(() => Promise.resolve());
  restoreJobDeps = installJobDeps((options) => localExecutorService.execute(options));
  crossSite.run.mockReset();
  crossSite.run.mockResolvedValue(undefined);
  fsids.byMachine = { 'prod-storage-1': FSID_A, 'siteb-storage-1': FSID_B };
});
afterEach(() => {
  restoreJobDeps();
  vi.restoreAllMocks();
  __setHealthGateClock(() => Date.now());
  // The zero-delay seam is set for this file's tests only (review e73c462a.4).
  __setHealthGateDelay((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
});

describe('migrateCluster fsid routing', () => {
  it('hands a dest on a different fsid to the cross-site arm and never seeds the source ceph config', async () => {
    stub({ prod, siteb }, 'siteb');
    const exec = execSpy();
    await migrateCluster('prod', { to: 'dest-cp' });
    expect(crossSite.run).toHaveBeenCalledTimes(1);
    const arg = crossSite.run.mock.calls[0][0];
    expect(arg.crossSite).toEqual({ destClusterName: 'siteb', destPool: 'rbdb' });
    const names = exec.mock.calls.map((c) => c[0].functionName);
    expect(names).not.toContain('ceph_client_config_export');
    expect(names).not.toContain('ceph_client_config_install');
    expect(names).not.toContain('datastore_attach');
  });

  it('keeps the in-Ceph path when both clusters share one fsid', async () => {
    fsids.byMachine['siteb-storage-1'] = FSID_A;
    stub({ prod, siteb }, 'siteb');
    const exec = execSpy();
    await migrateCluster('prod', { to: 'dest-cp' });
    expect(crossSite.run).not.toHaveBeenCalled();
    const names = exec.mock.calls.map((c) => c[0].functionName);
    expect(names).toContain('ceph_client_config_install');
    expect(names).toContain('datastore_attach');
  });

  it('keeps the in-Ceph path for a dest machine that is in no cluster', async () => {
    stub({ prod }, undefined);
    const exec = execSpy();
    await migrateCluster('prod', { to: 'dest-cp' });
    expect(crossSite.run).not.toHaveBeenCalled();
    expect(exec.mock.calls.map((c) => c[0].functionName)).toContain('datastore_attach');
  });

  it('refuses a dest cluster with no Ceph pool instead of falling back', async () => {
    stub({ prod, siteb: noCeph }, 'siteb');
    const exec = execSpy();
    await expect(migrateCluster('prod', { to: 'dest-cp' })).rejects.toThrow(/has no Ceph pool/);
    expect(crossSite.run).not.toHaveBeenCalled();
    expect(exec).not.toHaveBeenCalled();
  });

  it('refuses when a monitor fsid cannot be read instead of falling back', async () => {
    fsids.byMachine['siteb-storage-1'] = new Error('timed out');
    stub({ prod, siteb }, 'siteb');
    const exec = execSpy();
    await expect(migrateCluster('prod', { to: 'dest-cp' })).rejects.toThrow(
      /Cannot read the Ceph fsid on "siteb-storage-1".*timed out/
    );
    expect(crossSite.run).not.toHaveBeenCalled();
    expect(exec).not.toHaveBeenCalled();
  });
});
