import { expect, test } from '@playwright/test';
import { repoDockerHost } from '@rediacc/shared/config/runtime-paths';
import {
  DEFAULT_DATASTORE_PATH,
  DEFAULT_NETWORK_ID,
  FORK_NETWORK_ID_A,
  TEST_PASSWORD,
} from '../src/constants';
import { assertLandlockSelected } from '../src/utils/landlock';
import { e2eRepoGuid } from '../src/utils/licence';
import { RenetFunctionsTestRunner } from '../src/utils/renet-functions/RenetFunctionsTestRunner';
import { CounterApp, expectMemoryRefused, savedMemoryOf } from '../src/utils/savedMemory';

/**
 * Live Fork, with and without the memory of the app (console#440)
 *
 * A fork of a RUNNING repository cannot get the memory of its containers in this version: they would start from the disk first, and write in that time what the older memory does not know of. `repository fork --checkpoint` is refused, and makes nothing.
 * The same fork without the option comes up from its disk while the parent keeps running, with what the parent had written until then.
 *
 * What stays guarded of the console#440 fix is the cow_sync parent-mount flush: the parent counts on its disk, and the number it had right before the fork must be in the image of the fork. Without the flush the last writes of the parent do not reach the clone, and the fork goes on from an older number.
 * Its other half, the eBPF alias-subnet remap, served only sockets that CRIU brought back. No start brings any back, so nothing here can show it; the tests of renet's pkg/ebpf keep it.
 */

/** Run a teardown step, ignoring a failure so the remaining steps still run. */
async function ignoreFailure(action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch {
    /* ignore */
  }
}

test.describe
  .serial('Live Fork, From Its Disk Only @bridge @integration @landlock', () => {
    let runner: RenetFunctionsTestRunner;
    let parent: CounterApp;
    let fork: CounterApp;
    const parentRepoName = e2eRepoGuid();
    // In raw renet, `repository fork --tag` takes the fork's FULL image name — "--tag IS its image name; the rdc `name:tag` compositing is a config concern" (suite 17's ledger; the bridge ParamDef describes `tag` as "Fork repository name", and rdc passes the fork's GUID here). The fork's storage therefore lives at repositories/<forkRepoName>, NOT at repositories/<parent>:<tag> —
    // mounting the latter was this suite's original bug: fork exit 0, then "repository storage not found".
    const forkRepoName = e2eRepoGuid();
    const datastorePath = DEFAULT_DATASTORE_PATH;
    const parentNetworkId = DEFAULT_NETWORK_ID;
    const forkNetworkId = FORK_NETWORK_ID_A;
    let parentState = '';
    let countBeforeFork = 0;

    test.beforeAll(async () => {
      runner = RenetFunctionsTestRunner.forWorker();
      parent = new CounterApp(
        runner,
        datastorePath,
        parentRepoName,
        `cp-counter-${Date.now()}`,
        parentNetworkId
      );
      fork = parent.in(forkRepoName, forkNetworkId);
      await assertLandlockSelected(runner);
      await runner.ensureDatastoreReady(datastorePath);
      // Prove-the-instrument: `renet setup` installs CRIU, and on the FULL_INTEGRATION CI legs (ct-tests.yml sets CRIU_EXPECTED=1) a machine without it is a failure of the setup. Nothing below needs it, so nothing is skipped where it is missing.
      if (process.env.CRIU_EXPECTED === '1') {
        const criuCheck = await runner.checkCriu();
        if (!runner.isSuccess(criuCheck)) {
          throw new Error(
            `CRIU_EXPECTED=1 but CRIU is unavailable on the worker: ${runner.getCombinedOutput(criuCheck)}`
          );
        }
      }

      await runner.resetWorkerState();
      await runner.datastoreInitPool('10G', datastorePath, true);
      for (const netId of [parentNetworkId, forkNetworkId]) {
        const setupResult = await runner.daemonSetup(netId);
        if (!runner.isSuccess(setupResult)) {
          throw new Error(
            `daemon_setup(${netId}) failed: ${runner.getCombinedOutput(setupResult)}`
          );
        }
      }
    });

    test.afterAll(async () => {
      for (const [name, netId] of [
        [forkRepoName, forkNetworkId],
        [parentRepoName, parentNetworkId],
      ] as const) {
        await ignoreFailure(() => runner.repositoryDown(name, datastorePath, String(netId)));
        await ignoreFailure(() => runner.repositoryUnmount(name, datastorePath, String(netId)));
        await ignoreFailure(() => runner.repositoryRm(name, datastorePath));
      }
      await ignoreFailure(() => runner.daemonTeardown(forkNetworkId));
      await ignoreFailure(() => runner.daemonTeardown(parentNetworkId));
    });

    test('1. create and mount parent repository', async () => {
      const result = await runner.repositoryNew(parentRepoName, '1G', TEST_PASSWORD, datastorePath);
      expect(runner.isSuccess(result)).toBe(true);
      const mountResult = await runner.repositoryMount(
        parentRepoName,
        TEST_PASSWORD,
        datastorePath
      );
      expect(runner.isSuccess(mountResult)).toBe(true);
    });

    test('2. write counter compose + Rediaccfile', async () => {
      await parent.write();
      expect(await parent.onDisk()).toBe(0);
    });

    test('3. start parent counter: its label gives it no privileges', async () => {
      const result = await parent.up();
      expect(runner.isSuccess(result), runner.getCombinedOutput(result)).toBe(true);
      expect(await parent.isRunning()).toBe(true);
      // Up to 4.0.1 the label rediacc.checkpoint=true gave CHECKPOINT_RESTORE, SYS_PTRACE and NET_ADMIN, and took AppArmor away.
      const granted = await runner.executeViaBridge(
        `sudo docker -H ${repoDockerHost(parentNetworkId)} inspect --format "caps={{.HostConfig.CapAdd}} security={{.HostConfig.SecurityOpt}}" ${parent.container}`
      );
      expect(granted.stdout).toContain('caps=');
      expect(granted.stdout).not.toMatch(
        /checkpoint_restore|sys_ptrace|net_admin|apparmor=unconfined/i
      );
    });

    test('4. wait for parent counter to accumulate state', async () => {
      // 15 ticks give a margin: a fork whose disk lacks the last writes, or that counts from nothing, cannot be taken for one that has them.
      expect(await parent.waitFor(15)).toBeGreaterThanOrEqual(15);
      parentState = await parent.state();
    });

    test('5. a fork of the RUNNING parent with --checkpoint is refused, and makes nothing', async () => {
      const result = await runner.executeViaBridge(
        `sudo renet repository fork --name "${parentRepoName}" --tag "${forkRepoName}" --datastore "${datastorePath}" --checkpoint --network-id ${parentNetworkId}`
      );
      expectMemoryRefused(runner, result, 'fork');
      const left = await runner.executeViaBridge(
        `sudo find "${datastorePath}/" -maxdepth 2 -name "${forkRepoName}*"`
      );
      expect(left.code, runner.getCombinedOutput(left)).toBe(0);
      expect(left.stdout.trim()).toBe('');
      expect(await savedMemoryOf(runner, datastorePath, parentRepoName)).toEqual([]);
      expect(await parent.state()).toBe(parentState);
    });

    test('6. the fork without it holds what the parent had written', async () => {
      countBeforeFork = await parent.onDisk();
      expect(countBeforeFork).toBeGreaterThanOrEqual(15);
      const result = await runner.createRepositoryFork(parentRepoName, forkRepoName, datastorePath);
      expect(result.code, runner.getCombinedOutput(result)).toBe(0);
      // Mount on the FORK's network: the harness otherwise injects its default network-id (the parent's), and a fork daemon started on the parent's network wedges the parent.
      const mountResult = await runner.repositoryMount(
        forkRepoName,
        TEST_PASSWORD,
        datastorePath,
        String(forkNetworkId)
      );
      expect(runner.isSuccess(mountResult)).toBe(true);
      expect(
        await fork.onDisk(),
        `the last writes of the parent (${countBeforeFork}) are not in the image of the fork`
      ).toBeGreaterThanOrEqual(countBeforeFork);
    });

    test('7. fork up starts it from its disk (parent still running)', async () => {
      const onDisk = await fork.onDisk();
      const result = await fork.up();
      expect(runner.isSuccess(result), runner.getCombinedOutput(result)).toBe(true);
      expect(await fork.isRunning()).toBe(true);
      expect(await fork.lastStart()).toBe(onDisk);
      await fork.waitFor(onDisk + 1);
      expect(await savedMemoryOf(runner, datastorePath, forkRepoName)).toEqual([]);
    });

    test('8. parent kept running through the refusal and the fork', async () => {
      const before = await parent.onDisk();
      await parent.waitFor(before + 1);
      expect(await parent.state()).toBe(parentState);
    });
  });
