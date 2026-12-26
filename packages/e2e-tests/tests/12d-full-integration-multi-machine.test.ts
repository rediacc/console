import { expect, test } from '@playwright/test';
import { DEFAULT_DATASTORE_PATH, DEFAULT_NETWORK_ID, TEST_PASSWORD } from '../src/constants';
import { e2eRepoGuid } from '../src/utils/licence';
import { log } from '../src/utils/log';
import { RenetFunctionsTestRunner } from '../src/utils/renet-functions/RenetFunctionsTestRunner';

/**
 * Check that the datastore on a VM is initialized, laying it down when it is not.
 * Returns whether the datastore is usable on that VM.
 */
async function ensureDatastoreInitialized(
  runner: RenetFunctionsTestRunner,
  vm: string
): Promise<boolean> {
  const result = await runner.testFunctionOnMachine(vm, {
    function: 'datastore_status',
    name: 'default',
    datastorePath: DEFAULT_DATASTORE_PATH,
  });
  if (runner.isSuccess(result)) {
    return true;
  }

  log(`Datastore not initialized on ${vm}, attempting to initialize...`);
  // The datastore_init BRIDGE verb was deleted by the datastore-centric
  // redesign; laying down the base pool is a root CLI step now.
  const initResult = await runner.executeOnVM(
    vm,
    `sudo renet datastore init --path ${DEFAULT_DATASTORE_PATH} --size 5G --force`
  );
  if (!runner.isSuccess(initResult)) {
    console.warn(`Failed to initialize datastore on ${vm}, skipping this VM`);
    return false;
  }
  log(`Datastore initialized on ${vm}`);
  return true;
}

/**
 * Multi-Machine Integration Workflow
 *
 * Tests operations across multiple VMs.
 * VMs are automatically started via global-setup.ts.
 */
test.describe
  .serial('Multi-Machine Integration @bridge @multi-machine @integration', () => {
    let runner: RenetFunctionsTestRunner;
    const repositoryName = e2eRepoGuid();
    const datastorePath = DEFAULT_DATASTORE_PATH;
    const initializedVMs: string[] = [];
    let crossVMSSHAvailable = false;

    test.beforeAll(async () => {
      runner = RenetFunctionsTestRunner.forWorker();
      // This suite does not call resetWorkerState itself, so it depends on whichever suite ran before it (project order is fixed by playwright.config.ts, not by shard/grep order -- console worklist ea76a8c5) not having wiped the shared worker's datastore. Cheap when already ready; re-runs `renet setup` only after a wipe.
      await runner.ensureDatastoreReady(datastorePath);
      // Create the repository before attempting to deploy/push
      await runner.repositoryNew(repositoryName, '500M', TEST_PASSWORD, datastorePath);

      // Check if SSH from VM1 to VM2 is working (required for deploy/push)
      try {
        const sshCheck = await runner.executeOnWorker(
          `ssh -o BatchMode=yes -o ConnectTimeout=5 ${runner.getWorkerVM2()} echo ok 2>/dev/null`
        );
        crossVMSSHAvailable = runner.isSuccess(sshCheck) && sshCheck.stdout.includes('ok');
      } catch {
        crossVMSSHAvailable = false;
      }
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

    test('1. verify all machines reachable', async () => {
      const workers = runner.getWorkerVMs();

      for (const vm of workers) {
        const reachable = await runner.isVMReachable(vm);
        expect(reachable).toBe(true);
      }
    });

    test('2. check setup on all machines', async () => {
      const results = await runner.executeOnAllWorkers(
        'renet functions once --test-mode --function machine_check_setup'
      );

      for (const [, result] of results) {
        expect(runner.isSuccess(result)).toBe(true);
      }
    });

    test('3. check datastores on all machines', async () => {
      const workers = runner.getWorkerVMs();

      for (const vm of workers) {
        if (await ensureDatastoreInitialized(runner, vm)) {
          initializedVMs.push(vm);
        }
      }

      // At least one VM must have initialized datastore for tests to continue
      expect(initializedVMs.length).toBeGreaterThan(0);
    });

    test('4. deploy repository to all machines', async () => {
      test.skip(!crossVMSSHAvailable, 'Cross-VM SSH not available - skipping deploy test');
      const workers = runner.getWorkerVMs();

      for (const vm of workers) {
        const result = await runner.pushWithOptions(repositoryName, {
          destinationType: 'machine',
          destMachine: vm,
          datastorePath: DEFAULT_DATASTORE_PATH,
        });
        expect(runner.isSuccess(result)).toBe(true);
      }
    });

    test('5. push from VM1 to VM2', async () => {
      test.skip(!crossVMSSHAvailable, 'Cross-VM SSH not available - skipping push test');
      const result = await runner.push(
        repositoryName,
        runner.getWorkerVM2(),
        DEFAULT_DATASTORE_PATH
      );
      expect(runner.isSuccess(result)).toBe(true);
    });
  });
