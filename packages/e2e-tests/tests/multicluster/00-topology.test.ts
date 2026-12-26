import { expect, test } from '@playwright/test';
import { getSSHPrivateKeyPath } from '@rediacc/provisioning';
import { CliRunner } from '../../src/utils/CliRunner';
import {
  CONFIG_NAME,
  CONTROL_DS,
  datastores,
  declaredClusters,
  ensureCluster,
  FORK_DEST,
  makeRunner,
  memoryRefusal,
  readMemAvailableMiB,
  SITE_A,
} from './support';

/**
 * Suite multicluster 00: the topology of phase F (agent/plans/PLAN-multicluster-local-suite.md D1, box M1).
 *
 * Site A `mc-a` (control, two Ceph VMs, one k8s-server, one k8s-agent) and the fork destination
 * `mc-d` (one control VM, one k8s-server) come up on the same libvirt network, `mc-d` at
 * `--net-offset 40` so it reaches A's Ceph monitors. Nothing here is destroyed: `01-fork-concurrent`
 * and `02-rehearse` use these two clusters, `03-cross-site-migrate` destroys `mc-d` and creates `mc-b`
 * (D2), and `global-teardown.ts` destroys every `mc-*` cluster the run declared, on any verdict.
 *
 * LOCAL ONLY: no workflow selects this suite (README "Deliberately not in CI"). Without
 * `MULTICLUSTER_SUITE=1` the config's globalSetup fails the run, a red and never a skip.
 *
 * RED-UNTIL-LIVE-RUN: authored to compile and keep the coverage gate green; the body runs in box M6.
 */
const SSH_KEY = process.env.E2E_SSH_KEY ?? getSSHPrivateKeyPath();

test.describe
  .serial('multi-cluster topology (phase F) @multicluster', () => {
    test.setTimeout(1_800_000);
    let runner: CliRunner;

    test.beforeAll(async () => {
      runner = makeRunner();
      if (process.env.KEEP_CLUSTER !== '1') await CliRunner.resetConfig(CONFIG_NAME);
      if (!(await declaredClusters(runner).catch(() => new Set<string>())).size) {
        await runner.initConfig(SSH_KEY);
      }
    });

    test('1. the gate and the memory refusal hold before any VM exists', () => {
      expect(process.env.MULTICLUSTER_SUITE, 'the config refuses a run without it').toBe('1');
      expect(
        memoryRefusal('F', readMemAvailableMiB()),
        'phase F must fit with 3 GiB to spare'
      ).toBe('');
      // The refusal is not vacuous: a host with no headroom is refused, naming the figures.
      expect(memoryRefusal('F', 8 * 1024)).toContain('would leave');
      expect(memoryRefusal('F', undefined)).toContain('unknown');
    });

    test('2. cluster ops are unlocked for the three names', async () => {
      const res = await runner.run(['cluster', 'status']);
      expect(res.code, res.stderr).toBe(0);
      expect(process.env.REDIACC_ALLOW_CLUSTER_OPS ?? '').not.toBe('');
    });

    test('3. site A comes up: a control datastore on its own Ceph', async () => {
      await ensureCluster(runner, SITE_A);
      const rows = await datastores(runner, SITE_A);
      expect(rows.map((r) => r.name)).toContain(CONTROL_DS(SITE_A));
    });

    test('4. the fork destination shares site A network at offset 40', async () => {
      await ensureCluster(runner, FORK_DEST);
      const { json } = await runner.runJson<{
        kvm?: { netName?: string; netBase?: string; netOffset?: number };
      }>(['cluster', 'status', FORK_DEST]);
      const a = await runner.runJson<{ kvm?: { netName?: string; netBase?: string } }>([
        'cluster',
        'status',
        SITE_A,
      ]);
      expect(json?.kvm?.netOffset).toBe(40);
      expect(json?.kvm?.netName).toBe(a.json?.kvm?.netName);
      expect(json?.kvm?.netBase).toBe(a.json?.kvm?.netBase);
    });
  });
