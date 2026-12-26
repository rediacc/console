import { expect, test } from '@playwright/test';
import type { CliRunner } from '../../src/utils/CliRunner';
import {
  apiProbe,
  bothChannels,
  CONTROL_DS,
  CTRL,
  DS_MOUNT,
  datastores,
  FORK_DEST,
  kubectlCmd,
  makeRunner,
  maxGapSeconds,
  poll,
  SITE_A,
  sh,
  shWithInput,
  sleep,
  windowStamp,
} from './support';

/**
 * Suite multicluster 01: a concurrent `cluster fork` (agent/plans/PLAN-multicluster-local-suite.md D3, box M2).
 *
 * The parent `mc-a` and the fork on `mc-d` run together, which is the only way "the parent never
 * stops" and bidirectional isolation mean anything. Ground truth, not the verb's own words:
 *  - a 0.5 s `readyz` loop on the parent runs from before the snapshot to after the fork is up and
 *    shows no gap over 2 s;
 *  - the parent admin client certificate gets 401 from the fork API and 200 from the parent, and the
 *    fork's certificate the reverse (the fork re-minted its whole PKI);
 *  - a Secret created on the parent before the fork is absent from the fork (the secret scrub), a
 *    ConfigMap row written before it is present (a fork carries what was just written), and a row
 *    written on each side afterwards is absent on the other;
 *  - the fork's teardown, `kube uninstall` then `datastore detach --discard`, leaves no `:<tag>` record.
 *
 * LOCAL ONLY (README "Deliberately not in CI"). RED-UNTIL-LIVE-RUN: the body runs in box M6; argv
 * marked TRANSCRIPT-CONFIRM in support.ts is confirmed there.
 */
const TAG = 'f1';
const PARENT_DS = CONTROL_DS(SITE_A);
const FORK_DS = `${PARENT_DS}-${TAG}`; // the fork clone's mount name: /mnt/rediacc-ds/<parent>-<tag>
const FORK_RECORD = `${PARENT_DS}:${TAG}`;
const READYZ_LOG = '/tmp/mc-readyz.log';
const MAX_PARENT_GAP_S = 2;

test.describe
  .serial('concurrent cluster fork (mc-a parent, mc-d fork) @multicluster', () => {
    test.setTimeout(1_800_000);
    let runner: CliRunner;
    let loggerPid = '';
    let windowStart = Number.NaN;

    const onParent = (args: string) => sh(runner, CTRL(SITE_A), kubectlCmd(PARENT_DS, args));
    const onFork = (args: string) => sh(runner, CTRL(FORK_DEST), kubectlCmd(FORK_DS, args));

    /** The admin client certificate and key of a kubeconfig, base64, and its API server URL. */
    const credentials = async (machine: string, datastore: string) => {
      const kc = `${DS_MOUNT(datastore)}/.rediacc/k3s/kubeconfig.yaml`;
      const field = async (name: string) =>
        (await sh(runner, machine, `sudo awk '/${name}:/ {print $2; exit}' ${kc}`)).out.trim();
      return {
        cert: await field('client-certificate-data'),
        key: await field('client-key-data'),
        server: await field('server'),
      };
    };

    /** HTTP status of `/api` on `server` from `machine`, presenting the given base64 client certificate; the key rides stdin, never argv. */
    const apiStatus = async (
      machine: string,
      server: string,
      cred: { cert: string; key: string }
    ): Promise<string> => {
      const probe = apiProbe(server, cred);
      return (await shWithInput(runner, machine, probe.cmd, probe.input)).out.trim().slice(-3);
    };

    test.beforeAll(() => {
      runner = makeRunner();
    });

    test('1. the parent holds a Secret and a row, and a 0.5 s readyz logger starts on it', async () => {
      const secret = await onParent(
        'create secret generic parent-secret --from-literal=k=parent-only'
      );
      expect(secret.code, secret.out).toBe(0);
      const row = await onParent('create configmap row-before --from-literal=v=before-fork');
      expect(row.code, row.out).toBe(0);
      const started = await sh(
        runner,
        CTRL(SITE_A),
        `echo START $(date +%s.%N); nohup bash -c 'while :; do if ${kubectlCmd(PARENT_DS, 'get --raw /readyz')} >/dev/null 2>&1; then date +%s.%N; fi; sleep 0.5; done' >${READYZ_LOG} 2>&1 & echo $!`
      );
      loggerPid = started.out.trim().split('\n').pop() ?? '';
      expect(loggerPid).toMatch(/^\d+$/);
      windowStart = windowStamp(started.out, 'START') ?? Number.NaN;
      expect(Number.isFinite(windowStart), started.out).toBe(true);
      await sleep(3000);
    });

    test('2. cluster fork lands on mc-d while the parent keeps answering', async () => {
      const res = await runner.run([
        'cluster',
        'fork',
        SITE_A,
        '--tag',
        TAG,
        '--to',
        FORK_DEST,
        '--writes',
        'local',
        '--up',
      ]);
      expect(res.code, bothChannels(res)).toBe(0);
      await sleep(3000);
      const log = await sh(
        runner,
        CTRL(SITE_A),
        `end=$(date +%s.%N); kill ${loggerPid}; cat ${READYZ_LOG}; echo END $end`
      );
      const windowEnd = windowStamp(log.out, 'END');
      expect(windowEnd, log.out).toBeDefined();
      const samples = log.out.split('\n').filter((l) => /^\d+\.\d+$/.test(l.trim()));
      expect(samples.length, 'the logger sampled the parent across the whole fork').toBeGreaterThan(
        20
      );
      expect(
        maxGapSeconds(log.out, { start: windowStart, end: windowEnd }),
        `the parent API answered with no gap over ${MAX_PARENT_GAP_S}s from before the snapshot to after the fork`
      ).toBeLessThanOrEqual(MAX_PARENT_GAP_S);
    });

    test('3. the fork is up on its own control plane', async () => {
      const ready = await poll(async () => {
        const r = await onFork('get nodes --no-headers');
        return r.code === 0 && /\sReady\b/.test(r.out);
      });
      expect(ready, 'the fork control plane reports a Ready node').toBe(true);
    });

    test('4. the parent certificate is refused by the fork and the fork certificate by the parent', async () => {
      const parent = await credentials(CTRL(SITE_A), PARENT_DS);
      const fork = await credentials(CTRL(FORK_DEST), FORK_DS);
      expect(parent.cert).not.toBe('');
      expect(fork.cert).not.toBe('');
      expect(parent.cert, 'the fork re-minted its PKI').not.toBe(fork.cert);
      // Each side's own certificate is the control: 200 on its own API proves the 401 below is the CA, not a dead API.
      expect(await apiStatus(CTRL(SITE_A), parent.server, parent)).toBe('200');
      expect(await apiStatus(CTRL(FORK_DEST), fork.server, fork)).toBe('200');
      expect(await apiStatus(CTRL(FORK_DEST), fork.server, parent)).toBe('401');
      expect(await apiStatus(CTRL(SITE_A), parent.server, fork)).toBe('401');
    });

    test('5. the Secret did not cross, the row before the fork did', async () => {
      const secret = await onFork('get secret parent-secret');
      expect(secret.code, 'the parent-only Secret is absent from the fork').not.toBe(0);
      const row = await onFork('get configmap row-before -o jsonpath={.data.v}');
      expect(row.out.trim().endsWith('before-fork'), row.out).toBe(true);
    });

    test('6. a row written on each side after the fork is absent on the other', async () => {
      expect((await onParent('create configmap parent-after --from-literal=v=p')).code).toBe(0);
      expect((await onFork('create configmap fork-after --from-literal=v=f')).code).toBe(0);
      expect((await onFork('get configmap parent-after')).code, 'parent row on the fork').not.toBe(
        0
      );
      expect((await onParent('get configmap fork-after')).code, 'fork row on the parent').not.toBe(
        0
      );
      expect((await onParent('get configmap parent-after')).code, 'parent row on the parent').toBe(
        0
      );
      expect((await onFork('get configmap fork-after')).code, 'fork row on the fork').toBe(0);
    });

    test('7. the fork is torn down through kube uninstall and datastore detach --discard', async () => {
      const forkMount = DS_MOUNT(FORK_DS);
      const down = await sh(
        runner,
        CTRL(FORK_DEST),
        `sudo renet kube uninstall --mount-path ${forkMount}`
      );
      expect(down.code, down.out).toBe(0);
      const detach = await runner.run(['datastore', 'detach', FORK_RECORD, '--discard', '-y']);
      expect(detach.code, bothChannels(detach)).toBe(0);
      const left = (await datastores(runner)).filter((r) => r.name.endsWith(`:${TAG}`));
      expect(
        left.map((r) => r.name),
        'no :<tag> record survives the teardown'
      ).toEqual([]);
      // The parent never noticed: its API still answers.
      const alive = await onParent('get --raw /readyz');
      expect(alive.code, alive.out).toBe(0);
    });
  });
