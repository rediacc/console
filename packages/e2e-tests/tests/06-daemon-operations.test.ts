import { expect, test } from '@playwright/test';
import { DEFAULT_DATASTORE_PATH, DEFAULT_NETWORK_ID } from '../src/constants';
import { RenetFunctionsTestRunner } from '../src/utils/renet-functions/RenetFunctionsTestRunner';

/**
 * Daemon Operations Tests (5 functions)
 *
 * Tests daemon management functions for the services of one network.
 *
 * Functions tested:
 * - daemon_start
 * - daemon_stop
 * - daemon_status
 * - daemon_restart
 * - daemon_logs
 *
 * The network here belongs to no app, so no call names one.
 */
test.describe('Daemon Operations @bridge', () => {
  let runner: RenetFunctionsTestRunner;

  test.beforeAll(async () => {
    runner = RenetFunctionsTestRunner.forWorker();
    await runner.resetWorkerState();
    // Setup daemon before all tests (required for start/stop/restart operations)
    const result = await runner.daemonSetup(DEFAULT_NETWORK_ID);
    if (!runner.isSuccess(result)) {
      throw new Error(`daemon_setup failed: ${runner.getCombinedOutput(result)}`);
    }
  });

  test.afterAll(async () => {
    // Teardown daemon after all tests
    await runner.daemonTeardown(DEFAULT_NETWORK_ID);
  });

  test('daemon_start should not have shell syntax errors', async () => {
    const result = await runner.daemonStart(DEFAULT_NETWORK_ID);
    expect(runner.isSuccess(result)).toBe(true);
  });

  test('daemon_stop should not have shell syntax errors', async () => {
    const result = await runner.daemonStop(DEFAULT_NETWORK_ID);
    expect(runner.isSuccess(result)).toBe(true);
  });

  test('daemon_status should not have shell syntax errors', async () => {
    const result = await runner.daemonStatus(DEFAULT_NETWORK_ID);
    expect(runner.isSuccess(result)).toBe(true);
  });

  test('daemon_restart should not have shell syntax errors', async () => {
    const result = await runner.daemonRestart(DEFAULT_NETWORK_ID);
    expect(runner.isSuccess(result)).toBe(true);
  });

  test('daemon_logs should not have shell syntax errors', async () => {
    const result = await runner.daemonLogs(DEFAULT_NETWORK_ID);
    expect(runner.isSuccess(result)).toBe(true);
  });
});

/**
 * Daemon Lifecycle Tests
 *
 * Tests daemon start/stop lifecycle in order.
 */
test.describe
  .serial('Daemon Lifecycle @bridge @lifecycle', () => {
    let runner: RenetFunctionsTestRunner;
    const networkId = DEFAULT_NETWORK_ID;

    test.beforeAll(async () => {
      runner = RenetFunctionsTestRunner.forWorker();
      await runner.resetWorkerState();
    });

    test('1. daemon_status: check initial status', async () => {
      const result = await runner.daemonStatus(networkId);
      expect(runner.isSuccess(result)).toBe(true);
    });

    test('2. daemon_setup: set up daemon service', async () => {
      const result = await runner.daemonSetup(networkId);
      expect(runner.isSuccess(result)).toBe(true);
    });

    test('3. daemon_start: start daemon', async () => {
      const result = await runner.daemonStart(networkId);
      expect(runner.isSuccess(result)).toBe(true);
    });

    test('4. daemon_status: verify daemon started', async () => {
      const result = await runner.daemonStatus(networkId);
      expect(runner.isSuccess(result)).toBe(true);
    });

    test('5. daemon_logs: check daemon logs', async () => {
      const result = await runner.daemonLogs(networkId);
      expect(runner.isSuccess(result)).toBe(true);
    });

    test('6. daemon_restart: restart daemon', async () => {
      const result = await runner.daemonRestart(networkId);
      expect(runner.isSuccess(result)).toBe(true);
    });

    test('7. daemon_stop: stop daemon', async () => {
      const result = await runner.daemonStop(networkId);
      expect(runner.isSuccess(result)).toBe(true);
    });

    test('8. daemon_status: verify daemon stopped', async () => {
      const result = await runner.daemonStatus(networkId);
      expect(runner.isSuccess(result)).toBe(true);
    });

    test('9. daemon_teardown: tear down daemon service', async () => {
      const result = await runner.daemonTeardown(networkId);
      expect(runner.isSuccess(result)).toBe(true);
    });
  });

/**
 * Daemon Error Handling Tests
 *
 * Tests error handling for daemon operations.
 */
test.describe('Daemon Error Handling @bridge', () => {
  let runner: RenetFunctionsTestRunner;
  const networkId = DEFAULT_NETWORK_ID;

  test.beforeAll(async () => {
    runner = RenetFunctionsTestRunner.forWorker();
    await runner.resetWorkerState();
    // Setup daemon before all error handling tests
    const result = await runner.daemonSetup(networkId);
    if (!runner.isSuccess(result)) {
      throw new Error(`daemon_setup failed: ${runner.getCombinedOutput(result)}`);
    }
  });

  test.afterAll(async () => {
    // Teardown daemon after all tests
    await runner.daemonTeardown(networkId);
  });

  test('the daemon of a network is not that of an app that is not there', async () => {
    const startResult = await runner.daemonStart(networkId);
    expect(runner.isSuccess(startResult)).toBe(true);

    const statusResult = await runner.testFunction({
      function: 'daemon_status',
      repository: 'nonexistent-daemon-xyz',
      datastorePath: DEFAULT_DATASTORE_PATH,
      networkId,
    });
    expect(runner.isSuccess(statusResult)).toBe(false);
    expect(runner.getCombinedOutput(statusResult)).toContain('is not that of this app');

    const stopResult = await runner.daemonStop(networkId);
    expect(runner.isSuccess(stopResult)).toBe(true);
  });

  test('daemon_stop when not running should handle gracefully', async () => {
    const result = await runner.daemonStop(networkId);
    expect(runner.isSuccess(result)).toBe(true);
  });

  test('daemon_restart when not running should handle gracefully', async () => {
    const result = await runner.daemonRestart(networkId);
    expect(runner.isSuccess(result)).toBe(true);
  });

  test('daemon_logs when no logs exist should handle gracefully', async () => {
    const result = await runner.daemonLogs(networkId);
    expect(runner.isSuccess(result)).toBe(true);
  });
});

/**
 * Multiple Daemon Cycles Tests
 *
 * Tests multiple start/stop cycles.
 */
test.describe('Daemon Multiple Cycles @bridge', () => {
  let runner: RenetFunctionsTestRunner;
  const networkId = DEFAULT_NETWORK_ID;

  test.beforeAll(async () => {
    runner = RenetFunctionsTestRunner.forWorker();
    await runner.resetWorkerState();
    // Setup daemon before all cycle tests
    const result = await runner.daemonSetup(networkId);
    if (!runner.isSuccess(result)) {
      throw new Error(`daemon_setup failed: ${runner.getCombinedOutput(result)}`);
    }
  });

  test.afterAll(async () => {
    // Teardown daemon after all tests
    await runner.daemonTeardown(networkId);
  });

  test('multiple daemon start/stop cycles should work', async () => {
    for (let i = 0; i < 3; i++) {
      const startResult = await runner.daemonStart(networkId);
      expect(runner.isSuccess(startResult)).toBe(true);

      const stopResult = await runner.daemonStop(networkId);
      expect(runner.isSuccess(stopResult)).toBe(true);
    }
  });

  test('multiple restart cycles should work', async () => {
    for (let i = 0; i < 3; i++) {
      const result = await runner.daemonRestart(networkId);
      expect(runner.isSuccess(result)).toBe(true);
    }
  });
});
