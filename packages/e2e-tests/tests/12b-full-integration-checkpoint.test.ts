import { expect, test } from '@playwright/test';
import { DEFAULT_DATASTORE_PATH, DEFAULT_NETWORK_ID, TEST_PASSWORD } from '../src/constants';
import { assertLandlockSelected } from '../src/utils/landlock';
import { e2eRepoGuid } from '../src/utils/licence';
import { RenetFunctionsTestRunner } from '../src/utils/renet-functions/RenetFunctionsTestRunner';
import {
  CounterApp,
  expectMemoryRefused,
  savedMemoryDirs,
  savedMemoryOf,
} from '../src/utils/savedMemory';

/**
 * Checkpoint Workflow
 *
 * The memory of an app is neither saved nor put back in this version. This suite takes one app through its whole life, from its creation to its deletion, and asks at each step for what is refused: nothing is stopped, started or saved by it, and the app goes on from its disk.
 * It needs no CRIU, so nothing here is skipped without it.
 */
test.describe
  .serial('Checkpoint Workflow @bridge @integration @landlock', () => {
    let runner: RenetFunctionsTestRunner;
    let app: CounterApp;
    const repositoryName = e2eRepoGuid();
    const checkpointName = 'initial-state';
    const datastorePath = DEFAULT_DATASTORE_PATH;
    let stoppedAt = 0;

    /** The refused calls, and what must be the same after each of them. */
    const expectUntouched = async (before: string): Promise<void> => {
      expect(await app.state()).toBe(before);
      expect(await savedMemoryOf(runner, datastorePath, repositoryName)).toEqual([]);
    };

    test.beforeAll(async () => {
      runner = RenetFunctionsTestRunner.forWorker();
      app = new CounterApp(
        runner,
        datastorePath,
        repositoryName,
        `cp-workflow-${Date.now()}`,
        DEFAULT_NETWORK_ID
      );
      await assertLandlockSelected(runner);
      // This suite does not call resetWorkerState itself, so it depends on whichever suite ran before it (project order is fixed by playwright.config.ts, not by shard/grep order -- console worklist ea76a8c5) not having wiped the shared worker's datastore. Cheap when already ready; re-runs `renet setup` only after a wipe.
      await runner.ensureDatastoreReady(datastorePath);
    });

    test.afterAll(async () => {
      // Cleanup: ensure repository is unmounted and deleted even if tests fail
      try {
        await runner.repositoryUnmount(repositoryName, datastorePath, DEFAULT_NETWORK_ID);
      } catch {
        /* ignore */
      }
      try {
        await runner.repositoryRm(repositoryName, datastorePath);
      } catch {
        /* ignore */
      }
    });

    // Setup
    test('1. create repository', async () => {
      const result = await runner.repositoryNew(
        repositoryName,
        '500M',
        TEST_PASSWORD,
        datastorePath
      );
      expect(runner.isSuccess(result)).toBe(true);
    });

    test('2. mount repository and write its app', async () => {
      const result = await runner.repositoryMount(repositoryName, TEST_PASSWORD, datastorePath);
      expect(runner.isSuccess(result)).toBe(true);
      await app.write();
    });

    // No daemonSetup/daemonStart pre-start here: repositoryNew (step 1) already brought up the per-network daemon that the calls and repositoryUp below reuse, since network isolation defaults ON and repository create starts Docker for it. A bare, repo-less pre-start on the SAME id took that daemon over out from under the repo's own claim -- "network ID ... already in use (holder: daemon)" -- (netid_guard.go). Same fix as private/renet commit 2a1f641.

    test('3. start services', async () => {
      const result = await app.up();
      expect(runner.isSuccess(result), runner.getCombinedOutput(result)).toBe(true);
      expect(await app.isRunning()).toBe(true);
      await app.waitFor(3);
    });

    test('4. create checkpoint is refused, and the app runs on', async () => {
      const before = await app.state();
      const count = await app.onDisk();
      const result = await runner.checkpointCreate(
        repositoryName,
        checkpointName,
        datastorePath,
        DEFAULT_NETWORK_ID
      );
      expectMemoryRefused(runner, result, 'checkpoint');
      await expectUntouched(before);
      await app.waitFor(count + 1);
    });

    test('5. restore checkpoint is refused while the app runs', async () => {
      const before = await app.state();
      const result = await runner.checkpointRestore(
        repositoryName,
        checkpointName,
        datastorePath,
        DEFAULT_NETWORK_ID
      );
      expectMemoryRefused(runner, result, 'checkpoint');
      await expectUntouched(before);
    });

    test('6. stopping with a checkpoint is refused, and stops nothing', async () => {
      const before = await app.state();
      const result = await runner.executeViaBridge(
        `sudo renet repository down --name "${repositoryName}" --datastore "${datastorePath}" --network-id ${DEFAULT_NETWORK_ID} --checkpoint`
      );
      expectMemoryRefused(runner, result, 'down');
      await expectUntouched(before);
    });

    test('7. stop services', async () => {
      const result = await app.down();
      expect(runner.isSuccess(result), runner.getCombinedOutput(result)).toBe(true);
      expect(await app.isRunning()).toBe(false);
      stoppedAt = await app.onDisk();
      expect(stoppedAt).toBeGreaterThan(0);
    });

    test('8. restore checkpoint is refused, and starts nothing', async () => {
      const result = await runner.checkpointRestore(
        repositoryName,
        checkpointName,
        datastorePath,
        DEFAULT_NETWORK_ID
      );
      expectMemoryRefused(runner, result, 'checkpoint');
      expect(await app.isRunning()).toBe(false);
      expect(await app.onDisk()).toBe(stoppedAt);
    });

    // Any version up to 4.0.1 can have left memory in the volume of an app.
    test('9. a start lays old memory aside, and the app goes on from its disk', async () => {
      const { valid, aside } = savedMemoryDirs(datastorePath, repositoryName);
      const written = await runner.writeFileToRepository(
        repositoryName,
        '.rediacc/checkpoint/default/manifest.json',
        JSON.stringify({
          version: '1.0',
          created_at: '2026-01-01T00:00:00Z',
          containers: [{ name: app.container }],
        }),
        datastorePath
      );
      expect(written.code).toBe(0);
      expect(await savedMemoryOf(runner, datastorePath, repositoryName)).toEqual([valid]);

      const result = await app.up();
      expect(runner.isSuccess(result), runner.getCombinedOutput(result)).toBe(true);
      expect(await app.lastStart()).toBe(stoppedAt);
      expect(await savedMemoryOf(runner, datastorePath, repositoryName)).toEqual([aside]);
    });

    test('10. stop services again', async () => {
      const result = await app.down();
      expect(runner.isSuccess(result), runner.getCombinedOutput(result)).toBe(true);
    });

    // Cleanup
    test('11. unmount repository', async () => {
      const result = await runner.repositoryUnmount(
        repositoryName,
        datastorePath,
        DEFAULT_NETWORK_ID
      );
      expect(runner.isSuccess(result)).toBe(true);
    });

    test('12. delete repository', async () => {
      const result = await runner.repositoryRm(repositoryName, datastorePath);
      expect(runner.isSuccess(result)).toBe(true);
    });
  });
