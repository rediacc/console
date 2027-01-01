import { writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { CliRunner } from '../../src/utils/CliRunner';
import {
  bothChannels,
  CONTROL_DS,
  CTRL,
  concurrentMode,
  cutoverDowntimeSeconds,
  datastores,
  destroyCluster,
  ensureCluster,
  FORK_DEST,
  kubectlCmd,
  makeRunner,
  memoryRefusal,
  readMemAvailableMiB,
  SITE_A,
  SITE_B,
  sh,
} from './support';

/**
 * Suite multicluster 03: the cross-site `cluster migrate`, there and back (agent/plans/PLAN-multicluster-local-suite.md D3, box M4).
 *
 * Site A `mc-a` and site B `mc-b` are two independent Ceph clusters (own fsid and monitors) on two
 * libvirt networks. `rdc cluster migrate mc-a --to <machine of site B>` routes by fact to the
 * cross-site arm of PLAN-cluster-crosssite-transport.md: every Ceph datastore crosses as a
 * host-relayed rbd stream. This suite is that transport's live proof. Ground truth:
 *  - a marker row written on `mc-a` before the first leg survives both legs;
 *  - the verb's `Cutover downtime` line is parsed and written beside the report (`downtime.json`);
 *  - after each leg the old site holds no attached datastore of the cluster.
 *
 * `mc-d` (phase F) is destroyed first unless `MULTICLUSTER_CONCURRENT=1`, which keeps it through this
 * phase on a host with the shared fleet down (about 28 GiB). Phase X is judged against the host's
 * memory again here, after `mc-d` is gone.
 *
 * LOCAL ONLY. RED-UNTIL-LIVE-RUN: the body runs in box M6, after the transport boxes land.
 */
const CTRL_DS = CONTROL_DS(SITE_A);
const MARKER = 'marker-before-migrate';

test.describe
  .serial('cross-site cluster migrate (mc-a to mc-b and back) @multicluster', () => {
    test.setTimeout(3_600_000);
    let runner: CliRunner;
    const downtimes: Record<string, number | undefined> = {};

    /** Datastores of cluster mc-a that a machine of the given site holds attached. */
    const heldBy = async (machine: string) =>
      (await datastores(runner, SITE_A)).filter((r) => r.attachedTo === machine).map((r) => r.name);

    test.beforeAll(() => {
      runner = makeRunner();
    });

    test('1. mc-d is destroyed, phase X fits, and site B comes up', async () => {
      if (!concurrentMode()) await destroyCluster(runner, FORK_DEST);
      expect(
        memoryRefusal('X', readMemAvailableMiB(), concurrentMode()),
        'phase X must fit with 3 GiB to spare'
      ).toBe('');
      await ensureCluster(runner, SITE_B);
      const rows = await datastores(runner, SITE_B);
      expect(
        rows.map((r) => r.name),
        'site B has its own control datastore, not site A'
      ).not.toContain(CTRL_DS);
    });

    test('2. a marker row is written on site A before the first leg', async () => {
      const res = await sh(
        runner,
        CTRL(SITE_A),
        kubectlCmd(CTRL_DS, `create configmap ${MARKER} --from-literal=v=survives`)
      );
      expect(res.code, res.out).toBe(0);
    });

    test('3. migrate to site B: the marker is there and site A holds nothing', async () => {
      const res = await runner.run(['cluster', 'migrate', SITE_A, '--to', CTRL(SITE_B)]);
      const text = bothChannels(res);
      expect(res.code, text).toBe(0);
      expect(text, 'the cross-site arm answered, not the in-Ceph remap').toContain('cross-site');
      downtimes.there = cutoverDowntimeSeconds(text);
      expect(downtimes.there, 'the verb printed its Cutover downtime line').toBeDefined();
      const marker = await sh(
        runner,
        CTRL(SITE_B),
        kubectlCmd(CTRL_DS, `get configmap ${MARKER} -o jsonpath={.data.v}`)
      );
      expect(marker.out.trim().endsWith('survives'), marker.out).toBe(true);
      expect(
        await heldBy(CTRL(SITE_A)),
        'the old site holds no attached datastore of the cluster'
      ).toEqual([]);
    });

    test('4. migrate back to site A: the marker is there and site B holds nothing', async () => {
      const res = await runner.run(['cluster', 'migrate', SITE_A, '--to', CTRL(SITE_A)]);
      const text = bothChannels(res);
      expect(res.code, text).toBe(0);
      downtimes.back = cutoverDowntimeSeconds(text);
      expect(downtimes.back, 'the verb printed its Cutover downtime line').toBeDefined();
      const marker = await sh(
        runner,
        CTRL(SITE_A),
        kubectlCmd(CTRL_DS, `get configmap ${MARKER} -o jsonpath={.data.v}`)
      );
      expect(marker.out.trim().endsWith('survives'), marker.out).toBe(true);
      expect(
        await heldBy(CTRL(SITE_B)),
        'site B holds no attached datastore of the cluster'
      ).toEqual([]);
    });

    test('5. both Cutover downtime figures and the memory low-water mark are recorded', () => {
      const report = {
        downtimeThereSeconds: downtimes.there,
        downtimeBackSeconds: downtimes.back,
        memAvailableMiBAtEnd: readMemAvailableMiB(),
      };
      writeFileSync(
        test.info().outputPath('downtime.json'),
        `${JSON.stringify(report, null, 2)}\n`
      );
      expect(report.downtimeThereSeconds).toBeGreaterThanOrEqual(0);
      expect(report.downtimeBackSeconds).toBeGreaterThanOrEqual(0);
    });
  });
