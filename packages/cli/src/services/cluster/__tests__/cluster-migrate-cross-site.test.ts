import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MachineConfig } from '../../../types/index.js';
import { auditService } from '../../core/audit.js';
import { outputService } from '../../core/output.js';
import { ClusterPhasePendingError } from '../cluster-job.js';
import {
  type CrossSiteContext,
  type CrossSiteDeps,
  migrateCrossSite,
  repointRecord,
} from '../cluster-migrate-cross-site.js';

const MIB = 1024 * 1024;
const sourceRecord = (name: string) => ({
  name,
  backend: 'ceph',
  mountPath: `/mnt/rediacc-ds/${name}`,
  cluster: 'prod',
  ceph: { pool: 'rbd', image: `${name}-img`, clusterName: 'ceph' },
});

const control = {
  name: 'prod-cp-1',
  ip: '10.0.0.11',
  pool: 'cp',
  index: 1,
  role: 'k8s-server',
};
const ctx: CrossSiteContext = {
  clusterName: 'prod',
  control,
  destMachineName: 'site-b-cp-1',
  destMachine: { ip: '10.9.0.21', user: 'root' } as MachineConfig,
  target: { destClusterName: 'siteb', destPool: 'rbdb' },
  datastores: ['ds-control-prod', 'shop'],
  controlDs: 'ds-control-prod',
  controlDsMount: '/mnt/rediacc-ds/ds-control-prod',
};

interface Harness {
  log: string[];
  calls: { fn: string; machine: string; params: Record<string, unknown> }[];
  pipes: { src: string; dst: string; srcMachine: string; dstMachine: string }[];
  deps: CrossSiteDeps;
}

function harness(opts: { pipeBytes?: number[]; failOn?: string } = {}): Harness {
  const log: string[] = [];
  const calls: Harness['calls'] = [];
  const pipes: Harness['pipes'] = [];
  const bytes = [...(opts.pipeBytes ?? [])];
  const deps: CrossSiteDeps = {
    dispatch: (fn, machine, params) => {
      log.push(`${fn}@${machine}`);
      calls.push({ fn, machine, params });
      if (opts.failOn === `${fn}@${machine}`) return Promise.reject(new Error(`${fn} boom`));
      if (fn === 'kube_join_token') {
        return Promise.resolve({ stdout: '{"token":"K10abc::server:1"}' });
      }
      return Promise.resolve({});
    },
    pipe: (srcMachine, src, dstMachine, dst) => {
      const diff = src.includes('--from-snap');
      log.push(diff ? 'pipe-diff' : 'pipe-full');
      pipes.push({ srcMachine, src, dstMachine, dst });
      // Full copies ship a lot; diff rounds ship the queued byte counts (default: a big round).
      return Promise.resolve({
        bytes: diff ? (bytes.shift() ?? 200 * MIB) : 5000 * MIB,
      });
    },
    captureRecord: (_m, name) => Promise.resolve(sourceRecord(name)),
    verifyRegistered: (m, name) => {
      log.push(`verify:${name}@${m}`);
      return Promise.resolve();
    },
    healthGate: (m) => {
      log.push(`gate@${m}`);
      return Promise.resolve();
    },
    listDestAgents: () =>
      Promise.resolve([
        {
          name: 'siteb-w-1',
          ip: '10.9.0.22',
          pool: 'w',
          index: 1,
          role: 'k8s-agent',
        },
      ]),
    allocateAgentNetworkId: () => Promise.resolve(4096),
    clusterMount: (c) => `${WK_DATASTORE_PATH}/${c}`,
    serverUrl: (ip) => `https://${ip}:6443`,
  };
  return { log, calls, pipes, deps };
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(outputService, 'info').mockReturnValue(undefined);
  vi.spyOn(outputService, 'warn').mockReturnValue(undefined);
  vi.spyOn(outputService, 'success').mockReturnValue(undefined);
  vi.spyOn(auditService, 'recordOperation').mockReturnValue(undefined);
});

describe('migrateCrossSite', () => {
  it('a node that does not say its network numbers stops nothing: the source is not touched', async () => {
    const h = harness();
    h.deps.allocateAgentNetworkId = () => Promise.reject(new Error('no numbers'));
    await expect(migrateCrossSite(ctx, h.deps)).rejects.toThrow('no numbers');
    expect(h.calls).toEqual([]);
    expect(h.pipes).toEqual([]);
  });

  it('runs snap, full, diff rounds, adopt and verify, down, final diff, attach, rewrite, join, gate, detach in order', async () => {
    const h = harness();
    await migrateCrossSite(ctx, h.deps);
    const snap = 'datastore_snapshot_create@prod-cp-1';
    expect(h.log).toEqual([
      snap, // S1
      'pipe-full',
      'pipe-full',
      snap, // diff round 1
      'pipe-diff',
      'pipe-diff',
      snap, // diff round 2
      'pipe-diff',
      'pipe-diff',
      snap, // diff round 3, the cap
      'pipe-diff',
      'pipe-diff',
      'datastore_adopt@site-b-cp-1',
      'verify:ds-control-prod@site-b-cp-1',
      'datastore_adopt@site-b-cp-1',
      'verify:shop@site-b-cp-1',
      'kube_prep_fork@prod-cp-1', // down
      snap, // final snapshot
      'pipe-diff',
      'pipe-diff',
      'datastore_attach@site-b-cp-1',
      'datastore_attach@site-b-cp-1',
      'kube_identity_rewrite@site-b-cp-1',
      'kube_join_token@site-b-cp-1',
      'kube_join@siteb-w-1',
      'gate@site-b-cp-1',
      'datastore_detach@prod-cp-1',
      'datastore_detach@prod-cp-1',
    ]);
    const full = h.pipes[0];
    expect(full.srcMachine).toBe('prod-cp-1');
    expect(full.dstMachine).toBe('site-b-cp-1');
    expect(full.src).toContain("'datastore' 'send' '--name' 'ds-control-prod'");
    expect(full.dst).toContain("'--pool' 'rbdb' '--image' 'ds-control-prod-img'");
  });

  it('words the success line by the detaches that failed (review e73c462a.3)', async () => {
    const ok = harness();
    await migrateCrossSite(ctx, ok.deps);
    expect(vi.mocked(outputService.success).mock.calls.at(-1)?.[0]).toContain(
      'The source datastores are detached and kept'
    );
    vi.mocked(outputService.success).mockClear();
    const failing = harness({ failOn: 'datastore_detach@prod-cp-1' });
    await migrateCrossSite(ctx, failing.deps);
    const line = String(vi.mocked(outputService.success).mock.calls.at(-1)?.[0]);
    expect(line).toContain('could not be detached and stay attached');
    expect(line).not.toContain('are detached and kept');
  });

  it('stops the diff rounds early when one ships under 64 MiB', async () => {
    const h = harness({ pipeBytes: [10 * MIB, 10 * MIB] });
    await migrateCrossSite(ctx, h.deps);
    // S1, one diff round (20 MiB across both datastores), then the final snapshot.
    expect(h.calls.filter((c) => c.fn === 'datastore_snapshot_create')).toHaveLength(3);
    // One round plus the final diff, two datastores each.
    expect(h.pipes.filter((p) => p.src.includes('--from-snap'))).toHaveLength(4);
  });

  it('adopts a record re-pointed at site B with the mount path unchanged across the leg', async () => {
    const h = harness();
    await migrateCrossSite(ctx, h.deps);
    const adopt = h.calls.find((c) => c.fn === 'datastore_adopt' && c.params.name === 'shop');
    const rec = JSON.parse(Buffer.from(String(adopt?.params.record_b64), 'base64').toString());
    expect(rec.ceph).toEqual({
      pool: 'rbdb',
      image: 'shop-img',
      clusterName: 'ceph',
    });
    expect(rec.mountPath).toBe(sourceRecord('shop').mountPath);
    expect(adopt?.params.plain).toBe(true);
    const rewrite = h.calls.find((c) => c.fn === 'kube_identity_rewrite');
    expect(rewrite?.params).toMatchObject({
      mount_path: ctx.controlDsMount,
      operation: 'migrate',
      new_node_ip: '10.9.0.21',
    });
    expect(repointRecord(sourceRecord('x'), 'p').mountPath).toBe('/mnt/rediacc-ds/x');
  });

  it('forgets the adopted records and leaves the source alone when a step before the down fails', async () => {
    const h = harness({ failOn: 'datastore_adopt@site-b-cp-1' });
    await expect(migrateCrossSite(ctx, h.deps)).rejects.toThrow(/datastore_adopt boom/);
    expect(h.log).not.toContain('kube_prep_fork@prod-cp-1');
    const forgets = h.calls.filter((c) => c.fn === 'datastore_forget');
    expect(forgets.map((c) => [c.machine, c.params.name])).toEqual([
      ['site-b-cp-1', 'ds-control-prod'],
    ]);
    expect(h.calls.some((c) => c.fn === 'kube_identity_rewrite')).toBe(false);
  });

  it('restarts the source control plane when the down itself fails (review e73c462a.2)', async () => {
    const h = harness({ failOn: 'kube_prep_fork@prod-cp-1' });
    await expect(migrateCrossSite(ctx, h.deps)).rejects.toThrow(/down of the source control plane/);
    const reattach = h.calls.filter(
      (c) => c.fn === 'datastore_attach' && c.machine === 'prod-cp-1'
    );
    expect(reattach).toHaveLength(1);
    expect(reattach[0]?.params).not.toHaveProperty('force');
    expect(h.calls.filter((c) => c.fn === 'kube_identity_rewrite')).toHaveLength(1);
    // The destination copies are undone as well (review 03dbba79.1): the adopted records are forgotten.
    expect(h.calls.filter((c) => c.fn === 'datastore_forget')).toHaveLength(2);
  });

  it('rolls back to the source when the attach fails', async () => {
    const h = harness({ failOn: 'datastore_attach@site-b-cp-1' });
    await expect(migrateCrossSite(ctx, h.deps)).rejects.toThrow(/ROLLED BACK/);
    const rewrite = h.calls.filter((c) => c.fn === 'kube_identity_rewrite');
    expect(rewrite).toHaveLength(1);
    expect(rewrite[0]).toMatchObject({
      machine: 'prod-cp-1',
      params: { new_node_ip: '10.0.0.11', operation: 'migrate' },
    });
    expect(h.calls.filter((c) => c.fn === 'datastore_forget')).toHaveLength(2);
    expect(h.log).not.toContain('gate@site-b-cp-1');
  });

  it('re-attaches the source control datastore, then rewrites, when a failure comes after the source went down', async () => {
    const h = harness({ failOn: 'datastore_attach@site-b-cp-1' });
    await expect(migrateCrossSite(ctx, h.deps)).rejects.toThrow(/ROLLED BACK/);
    const down = h.log.indexOf('kube_prep_fork@prod-cp-1');
    const reattach = h.log.indexOf('datastore_attach@prod-cp-1');
    const rewrite = h.log.indexOf('kube_identity_rewrite@prod-cp-1');
    expect(down).toBeGreaterThan(-1);
    expect(reattach).toBeGreaterThan(down);
    expect(rewrite).toBeGreaterThan(reattach);
    const call = h.calls.find((c) => c.fn === 'datastore_attach' && c.machine === 'prod-cp-1');
    expect(call?.params).toEqual({ name: 'ds-control-prod' });
  });

  it('restarts the source when the down itself fails partway (review e73c462a.2)', async () => {
    const h = harness({ failOn: 'kube_prep_fork@prod-cp-1' });
    await expect(migrateCrossSite(ctx, h.deps)).rejects.toThrow(
      /ROLLED BACK[\s\S]*kube_prep_fork boom/
    );
    const down = h.log.indexOf('kube_prep_fork@prod-cp-1');
    const reattach = h.log.indexOf('datastore_attach@prod-cp-1');
    const rewrite = h.log.indexOf('kube_identity_rewrite@prod-cp-1');
    expect(reattach).toBeGreaterThan(down);
    expect(rewrite).toBeGreaterThan(reattach);
    // Site B is undone too, and nothing went on to the cutover.
    expect(h.calls.filter((c) => c.fn === 'datastore_forget')).toHaveLength(2);
    expect(h.log).not.toContain('gate@site-b-cp-1');
  });

  it('control: a failure before the down never touches the source datastore', async () => {
    const h = harness({ failOn: 'datastore_adopt@site-b-cp-1' });
    await expect(migrateCrossSite(ctx, h.deps)).rejects.toThrow(/datastore_adopt boom/);
    expect(h.log).not.toContain('datastore_attach@prod-cp-1');
    expect(h.log).not.toContain('kube_identity_rewrite@prod-cp-1');
  });

  it('reports the rollback as failed when the source re-attach fails, and still tries the rewrite', async () => {
    const h = harness({ failOn: 'datastore_attach@prod-cp-1' });
    // The dest attach succeeds here, so make the final diff fail to reach the rollback.
    const pipe = h.deps.pipe;
    h.deps.pipe = (a, src, b, dst) =>
      src.includes('-final') ? Promise.reject(new Error('pipe boom')) : pipe(a, src, b, dst);
    await expect(migrateCrossSite(ctx, h.deps)).rejects.toThrow(/did NOT finish/);
    expect(h.log).toContain('kube_identity_rewrite@prod-cp-1');
  });

  it('reports the rollback as running, without the rewrite, when the source re-attach is still running', async () => {
    const h = harness({ failOn: 'datastore_attach@site-b-cp-1' });
    const dispatch = h.deps.dispatch;
    h.deps.dispatch = (fn, machine, params) =>
      fn === 'datastore_attach' && machine === 'prod-cp-1'
        ? Promise.reject(new ClusterPhasePendingError(fn, machine, 'job-1'))
        : dispatch(fn, machine, params);
    await expect(migrateCrossSite(ctx, h.deps)).rejects.toThrow(
      /rollback to "prod-cp-1" is STILL RUNNING/
    );
    expect(h.log).not.toContain('kube_identity_rewrite@prod-cp-1');
  });
});
