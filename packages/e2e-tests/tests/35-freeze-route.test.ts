import { expect, test } from '@playwright/test';
import {
  DEFAULT_DATASTORE_PATH,
  DEFAULT_NETWORK_ID,
  FORK_NETWORK_ID_A,
  TEST_PASSWORD,
} from '../src/constants';
import { e2eRepoGuid } from '../src/utils/licence';
import { RenetFunctionsTestRunner } from '../src/utils/renet-functions/RenetFunctionsTestRunner';
import type { ExecResult } from '../src/utils/renet-functions/types';

/**
 * Suite 35: the write freeze and the blue-green route switch
 * (PLAN-ai-security-fixes-mobile RV3, RV4), driven through `renet functions once` on a worker VM.
 *
 * A grand repository runs the nginx fixture and a writable fork of it runs the same compose file on
 * its own network. repository_freeze on the fork must answer a frozen record that repository_status
 * then carries, and repository_thaw must report it was frozen; a second thaw is the control that
 * shows the first one cleared the record. repository_route_switch is refused for a target that is
 * not a fork of the parent and for a fork named as the parent, which shows the verb checks the
 * lineage rather than recording any pair. The switch to the real fork either records the switch
 * (repository_status then names it on the parent and repository_route_reset reports the reset) or,
 * when the router serves no route for the fixture's service, is refused as having nothing to switch;
 * either answer is the verb's own, and a recorded switch is always reset before the suite ends.
 *
 * Expected substrings are lowercase: `getCombinedOutput` lowercases (`TestHelpers.ts`).
 */

const DS = DEFAULT_DATASTORE_PATH;
const PARENT_NET = String(DEFAULT_NETWORK_ID);
const FORK_NET = String(FORK_NETWORK_ID_A);

test.describe
  .serial('Write freeze and route switch @bridge', () => {
    let runner: RenetFunctionsTestRunner;
    const parent = e2eRepoGuid();
    const fork = e2eRepoGuid();
    let switched = false;

    const once = (fn: string, repo: string, net: string, extra = '') =>
      `sudo renet functions once --test-mode --function ${fn} --repository ${repo} --network-id ${net} --datastore-path ${DS}${extra}`;

    /**
     * True when the verb's JSON answer holds `"key": value`. `renet functions once` re-emits the verb's
     * stdout through the logger with escaped quotes (suite 30's verbText), so a backslash may sit before
     * each quote; the combined output is lowercased, so key and value are too.
     */
    function answered(result: ExecResult, key: string, value: string): boolean {
      const q = '\\\\?"';
      return new RegExp(`${q}${key}${q}\\s*:\\s*${value.replaceAll('"', q)}`).test(
        runner.getCombinedOutput(result)
      );
    }

    function must(step: string, result: ExecResult): void {
      if (!runner.isSuccess(result)) {
        throw new Error(`${step} failed: ${runner.getCombinedOutput(result)}`);
      }
    }

    async function writeNginx(name: string): Promise<void> {
      must(
        `writing ${name}'s Rediaccfile`,
        await runner.writeFileToRepository(
          name,
          'Rediaccfile',
          runner.readFixture('bridge/Rediaccfile.nginx'),
          DS
        )
      );
      must(
        `writing ${name}'s compose file`,
        await runner.writeFileToRepository(
          name,
          'docker-compose.yaml',
          runner
            .readFixture('bridge/docker-compose.nginx.yaml')
            .replaceAll('${CONTAINER_NAME}', `nginx-${name}`),
          DS
        )
      );
    }

    test.beforeAll(async () => {
      runner = RenetFunctionsTestRunner.forWorker();
      await runner.resetWorkerState();
      must('datastore init', await runner.datastoreInitPool('10G', DS, true));
      // The order suite 28 uses: a fork is taken of an unmounted parent, and each side is mounted on its own network before its up.
      must('parent create', await runner.repositoryNew(parent, '1G', TEST_PASSWORD, DS));
      await writeNginx(parent);
      must('parent unmount', await runner.repositoryUnmount(parent, DS, PARENT_NET));
      must('fork create', await runner.createRepositoryFork(parent, fork, DS, FORK_NET));
      must('parent mount', await runner.repositoryMount(parent, TEST_PASSWORD, DS, PARENT_NET));
      must('parent up', await runner.repositoryUp(parent, DS, PARENT_NET));
      must('fork mount', await runner.repositoryMount(fork, TEST_PASSWORD, DS, FORK_NET));
      await writeNginx(fork);
      must('fork up', await runner.repositoryUp(fork, DS, FORK_NET));
    });

    test.afterAll(async () => {
      if (switched)
        await runner
          .executeOnWorker(once('repository_route_reset', parent, PARENT_NET))
          .catch(() => {});
      await runner.executeOnWorker(once('repository_thaw', fork, FORK_NET)).catch(() => {});
      await runner.repositoryDown(fork, DS, FORK_NET).catch(() => {});
      await runner.repositoryDown(parent, DS, PARENT_NET).catch(() => {});
      await runner.repositoryRm(fork, DS).catch(() => {});
      await runner.repositoryRm(parent, DS).catch(() => {});
    });

    test('repository_freeze answers a frozen record that repository_status carries', async () => {
      const frozen = await runner.executeOnWorker(
        once('repository_freeze', fork, FORK_NET, ' --max 10m')
      );
      expect(runner.isSuccess(frozen), runner.getCombinedOutput(frozen)).toBe(true);
      expect(answered(frozen, 'frozen', 'true'), runner.getCombinedOutput(frozen)).toBe(true);

      const status = await runner.repositoryStatus(fork, DS);
      expect(runner.isSuccess(status), runner.getCombinedOutput(status)).toBe(true);
      expect(answered(status, 'frozen', 'true'), runner.getCombinedOutput(status)).toBe(true);
    });

    test('repository_thaw reports the freeze it cleared, and a second thaw finds none', async () => {
      const thawed = await runner.executeOnWorker(once('repository_thaw', fork, FORK_NET));
      expect(runner.isSuccess(thawed), runner.getCombinedOutput(thawed)).toBe(true);
      expect(answered(thawed, 'wasfrozen', 'true'), runner.getCombinedOutput(thawed)).toBe(true);

      const again = await runner.executeOnWorker(once('repository_thaw', fork, FORK_NET));
      expect(runner.isSuccess(again), runner.getCombinedOutput(again)).toBe(true);
      expect(answered(again, 'wasfrozen', 'false'), runner.getCombinedOutput(again)).toBe(true);
    });

    test('repository_route_switch refuses a target that is not a fork of the parent', async () => {
      const toSelf = await runner.executeOnWorker(
        once('repository_route_switch', parent, PARENT_NET, ` --to ${parent}`)
      );
      expect(runner.isSuccess(toSelf)).toBe(false);
      expect(runner.getCombinedOutput(toSelf)).toContain('is not a fork of');

      const forkAsParent = await runner.executeOnWorker(
        once('repository_route_switch', fork, FORK_NET, ` --to ${parent}`)
      );
      expect(runner.isSuccess(forkAsParent)).toBe(false);
      expect(runner.getCombinedOutput(forkAsParent)).toContain('is a fork');
    });

    test('repository_route_switch to the fork records the switch or names nothing to switch', async () => {
      const result = await runner.executeOnWorker(
        once(
          'repository_route_switch',
          parent,
          PARENT_NET,
          ` --to ${fork} --fork-network-id ${FORK_NET}`
        )
      );
      const out = runner.getCombinedOutput(result);
      if (!runner.isSuccess(result)) {
        expect(out).toContain('runs none of the services');
        // A refused switch records nothing: the parent carries no switch role.
        const parentStatus = await runner.repositoryStatus(parent, DS);
        expect(runner.isSuccess(parentStatus), runner.getCombinedOutput(parentStatus)).toBe(true);
        expect(
          answered(parentStatus, 'role', '"parent"'),
          runner.getCombinedOutput(parentStatus)
        ).toBe(false);
        return;
      }
      switched = true;
      expect(answered(result, 'action', '"switched"'), out).toBe(true);
      const status = await runner.repositoryStatus(parent, DS);
      expect(runner.isSuccess(status), runner.getCombinedOutput(status)).toBe(true);
      expect(answered(status, 'role', '"parent"'), runner.getCombinedOutput(status)).toBe(true);
    });

    test('repository_route_reset points the routes back, and with no switch changes nothing', async () => {
      const reset = await runner.executeOnWorker(
        once('repository_route_reset', parent, PARENT_NET)
      );
      expect(runner.isSuccess(reset), runner.getCombinedOutput(reset)).toBe(true);
      expect(
        answered(reset, 'action', switched ? '"reset"' : '"none"'),
        runner.getCombinedOutput(reset)
      ).toBe(true);
      switched = false;

      const again = await runner.executeOnWorker(
        once('repository_route_reset', parent, PARENT_NET)
      );
      expect(runner.isSuccess(again), runner.getCombinedOutput(again)).toBe(true);
      expect(answered(again, 'action', '"none"'), runner.getCombinedOutput(again)).toBe(true);
    });
  });
