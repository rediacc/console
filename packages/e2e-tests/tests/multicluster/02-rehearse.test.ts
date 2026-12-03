import { expect, test } from '@playwright/test';
import type { CliRunner } from '../../src/utils/CliRunner';
import {
  bothChannels,
  CONTROL_DS,
  CTRL,
  DS_MOUNT,
  datastores,
  FORK_DEST,
  kubectlCmd,
  makeRunner,
  SITE_A,
  sh,
  sleep,
} from './support';

/**
 * Suite multicluster 02: `cluster rehearse` (agent/plans/PLAN-multicluster-local-suite.md D3, box M3).
 *
 * `rdc cluster rehearse mc-a --on mc-d --tag r1` boots an ephemeral secretless fork, gates its
 * health, and discards it. The five legs of PLAN-cluster-live-proofs.md B1, each ASSERTED from the
 * cluster's own state rather than recorded from a transcript:
 *   fork      the group snapshot and clone lines the verb printed;
 *   PKI       the fork's `server-ca.crt` fingerprint, read from the fork's mount WHILE the rehearsal
 *             runs (it is gone after the discard), differs from the parent's;
 *   health    the verb's own `passed the health gate` line;
 *   discard   the verb exits 0, prints the no-residue line, and `datastore list` holds no `:r1`;
 *   #43       `rbd showmapped` on the fork destination names no fork image afterwards.
 *
 * LOCAL ONLY. RED-UNTIL-LIVE-RUN: the body runs in box M6.
 */
const TAG = 'r1';
const PARENT_DS = CONTROL_DS(SITE_A);
const FORK_DS = `${PARENT_DS}-${TAG}`;
const CA_LOG = '/tmp/mc-ca.log';

test.describe
  .serial('cluster rehearse (mc-a on mc-d) @multicluster', () => {
    test.setTimeout(1_800_000);
    let runner: CliRunner;
    let parentCa = '';
    let loggerPid = '';

    test.beforeAll(() => {
      runner = makeRunner();
    });

    test('1. the parent CA fingerprint is read, and a poller watches for the fork CA', async () => {
      const parent = await sh(
        runner,
        CTRL(SITE_A),
        `sudo find ${DS_MOUNT(PARENT_DS)}/.rediacc/k3s -name server-ca.crt | head -1 | xargs sudo sha256sum | cut -d' ' -f1`
      );
      parentCa = parent.out.trim();
      expect(parentCa).toMatch(/^[0-9a-f]{64}$/);
      const started = await sh(
        runner,
        CTRL(FORK_DEST),
        `nohup bash -c 'while :; do f=$(sudo find ${DS_MOUNT(FORK_DS)}/.rediacc/k3s -name server-ca.crt 2>/dev/null | head -1); [ -n "$f" ] && sudo sha256sum "$f" | cut -d" " -f1; sleep 2; done' >${CA_LOG} 2>&1 & echo $!`
      );
      loggerPid = started.out.trim().split('\n').pop() ?? '';
      expect(loggerPid).toMatch(/^\d+$/);
    });

    let verbOutput = '';

    test('2. rehearse exits 0 and prints the fork and health legs', async () => {
      const res = await runner.run([
        'cluster',
        'rehearse',
        SITE_A,
        '--on',
        FORK_DEST,
        '--tag',
        TAG,
        '--debug',
      ]);
      verbOutput = bothChannels(res);
      expect(res.code, verbOutput).toBe(0);
      expect(verbOutput, 'fork leg: the group snapshot line').toMatch(/group snapshot/i);
      expect(verbOutput, 'fork leg: the clone of the control datastore').toContain(
        `${PARENT_DS}:${TAG}`
      );
      expect(verbOutput, 'health leg').toContain('passed the health gate');
    });

    test('3. the fork CA differed from the parent CA while it ran', async () => {
      await sleep(1000);
      const log = await sh(runner, CTRL(FORK_DEST), `kill ${loggerPid}; cat ${CA_LOG}`);
      const forkCas = new Set(
        log.out
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => /^[0-9a-f]{64}$/.test(l))
      );
      expect(
        forkCas.size,
        'the poller caught the fork CA at least once before the discard'
      ).toBeGreaterThan(0);
      expect(forkCas.has(parentCa), 'the fork re-minted its CA').toBe(false);
    });

    test('4. discard leg: the no-residue line, and no :<tag> record', async () => {
      expect(verbOutput).toContain('discarded with no residue');
      const left = (await datastores(runner)).filter((r) => r.name.endsWith(`:${TAG}`));
      expect(left.map((r) => r.name)).toEqual([]);
    });

    test('5. #43 leg: no fork image stays mapped on the destination, and the parent is untouched', async () => {
      const mapped = await sh(runner, CTRL(FORK_DEST), 'sudo rbd showmapped');
      expect(mapped.out, 'rbd showmapped names no fork image').not.toContain(`-${TAG}`);
      const parent = await sh(runner, CTRL(SITE_A), kubectlCmd(PARENT_DS, 'get --raw /readyz'));
      expect(parent.code, parent.out).toBe(0);
    });
  });
