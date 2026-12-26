import { expect, test } from '@playwright/test';
import {
  DEFAULT_DATASTORE_PATH,
  DEFAULT_WORKER_1_IP,
  DEFAULT_WORKER_2_IP,
  TEST_REPOSITORY_NAME,
  TEST_TEAM,
  TEST_USER,
} from '../src/constants';
import { e2eRepoGuid } from '../src/utils/licence';
import { RenetFunctionsTestRunner } from '../src/utils/renet-functions/RenetFunctionsTestRunner';
import type { ExecResult } from '../src/utils/renet-functions/types';
import { expectMemoryRefused } from '../src/utils/savedMemory';
import { VaultBuilder } from '../src/utils/vault/VaultBuilder';

/**
 * VaultBuilder Integration Tests
 *
 * Tests the VaultBuilder utility for constructing vault JSON for E2E testing.
 * These tests verify:
 * - VaultBuilder produces valid vault JSON structure
 * - Vaults can be loaded via renet --vault-file flag
 * - All backup_push/pull parameters are testable
 *
 * VMs are automatically started via global-setup.ts.
 */
test.describe('VaultBuilder Structure @bridge @vault', () => {
  test('should create valid vault JSON with minimal config', () => {
    const vault = new VaultBuilder()
      .withFunction('backup_push')
      .withTeam(TEST_TEAM)
      .withMachine(DEFAULT_WORKER_1_IP, TEST_USER, DEFAULT_DATASTORE_PATH)
      .build();

    expect(vault.$schema).toBe('queue-vault-v2');
    expect(vault.version).toBe('2.0');
    expect(vault.task.function).toBe('backup_push');
    expect(vault.task.team).toBe(TEST_TEAM);
    expect(vault.machine.ip).toBe(DEFAULT_WORKER_1_IP);
    expect(vault.machine.user).toBe(TEST_USER);
    expect(vault.machine.datastore).toBe(DEFAULT_DATASTORE_PATH);
  });

  test('should create vault with repository config', () => {
    const vault = new VaultBuilder()
      .withFunction('backup_push')
      .withTeam(TEST_TEAM)
      .withRepository('repo-guid-123', TEST_REPOSITORY_NAME, 2816)
      .build();

    expect(vault.task.repository).toBe(TEST_REPOSITORY_NAME);
    expect(vault.repositories).toBeDefined();
    expect(vault.repositories![TEST_REPOSITORY_NAME]).toEqual({
      guid: 'repo-guid-123',
      name: TEST_REPOSITORY_NAME,
      network_id: 2816,
    });
    expect(vault.params?.repository).toBe('repo-guid-123');
    expect(vault.params?.repositoryName).toBe(TEST_REPOSITORY_NAME);
  });

  test('should create vault with push params', () => {
    const vault = new VaultBuilder()
      .withFunction('backup_push')
      .withPushParams({
        destinationType: 'machine',
        to: 'dest-machine',
        tag: 'v1.0.0',
        state: 'online',
        checkpoint: true,
        override: false,
      })
      .build();

    expect(vault.params?.destinationType).toBe('machine');
    expect(vault.params?.to).toBe('dest-machine');
    expect(vault.params?.tag).toBe('v1.0.0');
    expect(vault.params?.state).toBe('online');
    expect(vault.params?.checkpoint).toBe(true);
    expect(vault.params?.override).toBe(false);
  });

  test('should create vault with pull params', () => {
    const vault = new VaultBuilder()
      .withFunction('backup_pull')
      .withPullParams({
        sourceType: 'machine',
        from: DEFAULT_WORKER_2_IP,
        grand: 'grand-repo-guid',
      })
      .build();

    expect(vault.params?.sourceType).toBe('machine');
    expect(vault.params?.from).toBe(DEFAULT_WORKER_2_IP);
    expect(vault.params?.grand).toBe('grand-repo-guid');
  });

  test('should create vault with destination machine', () => {
    const vault = new VaultBuilder()
      .withFunction('backup_push')
      .withMachine(DEFAULT_WORKER_1_IP, TEST_USER, DEFAULT_DATASTORE_PATH)
      .withDestinationMachine(DEFAULT_WORKER_2_IP, TEST_USER, DEFAULT_DATASTORE_PATH)
      .build();

    expect(vault.extra_machines).toBeDefined();
    expect(vault.extra_machines!.destination).toEqual({
      ip: DEFAULT_WORKER_2_IP,
      user: TEST_USER,
      port: 22,
      datastore: DEFAULT_DATASTORE_PATH,
    });
    expect(vault.params?.dest_machine).toBe(DEFAULT_WORKER_2_IP);
  });

  test('should create vault with source machine', () => {
    const vault = new VaultBuilder()
      .withFunction('backup_pull')
      .withMachine(DEFAULT_WORKER_1_IP, TEST_USER, DEFAULT_DATASTORE_PATH)
      .withSourceMachine(DEFAULT_WORKER_2_IP, TEST_USER)
      .build();

    expect(vault.extra_machines).toBeDefined();
    expect(vault.extra_machines!.source).toEqual({
      ip: DEFAULT_WORKER_2_IP,
      user: TEST_USER,
      port: 22,
    });
    expect(vault.params?.source_machine).toBe(DEFAULT_WORKER_2_IP);
  });

  test('should serialize to JSON', () => {
    const vault = new VaultBuilder().withFunction('backup_push').withTeam(TEST_TEAM);

    const json = vault.toJSON();
    expect(typeof json).toBe('string');
    expect(() => JSON.parse(json)).not.toThrow();

    const parsed = JSON.parse(json);
    expect(parsed.$schema).toBe('queue-vault-v2');
  });

  test('static forPush creates backup_push vault', () => {
    const vault = VaultBuilder.forPush().build();
    expect(vault.task.function).toBe('backup_push');
  });

  test('static forPull creates backup_pull vault', () => {
    const vault = VaultBuilder.forPull().build();
    expect(vault.task.function).toBe('backup_pull');
  });
});

/**
 * A repository with no licence is refused with exit 10 (LICENSE_REQUIRED) before any command is built, and that refusal passes a syntax check while running nothing.
 * Every repository here is licensed first, so a refusal is a failure of the test, and the syntax check then judges a command that really ran.
 */
function expectRan(runner: RenetFunctionsTestRunner, result: ExecResult): void {
  expect(result.code, runner.getCombinedOutput(result)).not.toBe(10);
  expect(runner.hasValidCommandSyntax(result), runner.getCombinedOutput(result)).toBe(true);
}

/** License a fresh repository on the runner's target, so the calls below reach the function itself. */
async function licensedRepository(runner: RenetFunctionsTestRunner): Promise<string> {
  const guid = e2eRepoGuid();
  const licensed = await runner.licenseRepository(guid);
  expect(runner.isSuccess(licensed), runner.getCombinedOutput(licensed)).toBe(true);
  return guid;
}

test.describe('VaultBuilder with Renet @bridge @vault', () => {
  let runner: RenetFunctionsTestRunner;

  let guid: string;

  test.beforeAll(async () => {
    runner = RenetFunctionsTestRunner.forWorker();
    guid = await licensedRepository(runner);
  });

  test('push with vault should generate valid command', async () => {
    const vault = new VaultBuilder()
      .withFunction('backup_push')
      .withTeam(TEST_TEAM)
      .withRepository(guid, TEST_REPOSITORY_NAME)
      .withMachine(DEFAULT_WORKER_1_IP, TEST_USER, DEFAULT_DATASTORE_PATH)
      .withPushParams({
        destinationType: 'machine',
        to: DEFAULT_WORKER_2_IP,
        tag: 'v1.0.0',
      });

    const result = await runner.pushWithVault(vault);
    expectRan(runner, result);
  });

  test('pull with vault should generate valid command', async () => {
    const vault = new VaultBuilder()
      .withFunction('backup_pull')
      .withTeam(TEST_TEAM)
      .withRepository(guid, TEST_REPOSITORY_NAME)
      .withMachine(DEFAULT_WORKER_1_IP, TEST_USER, DEFAULT_DATASTORE_PATH)
      .withPullParams({
        sourceType: 'machine',
        from: DEFAULT_WORKER_2_IP,
      });

    const result = await runner.pullWithVault(vault);
    expectRan(runner, result);
  });

  test('push with checkpoint flag should be refused, and send nothing', async () => {
    // A repository of its own: the pushes above may have left the other one on the second worker.
    const own = await licensedRepository(runner);
    const vault = new VaultBuilder()
      .withFunction('backup_push')
      .withTeam(TEST_TEAM)
      .withRepository(own, TEST_REPOSITORY_NAME)
      .withMachine(DEFAULT_WORKER_1_IP, TEST_USER, DEFAULT_DATASTORE_PATH)
      .withPushParams({
        destinationType: 'machine',
        to: DEFAULT_WORKER_2_IP,
        checkpoint: true,
      });

    const result = await runner.pushWithVault(vault);
    // The flag has come from the vault to the command, which is what refuses it.
    expectMemoryRefused(runner, result, 'push');
    const arrived = await runner.executeOnWorker2(
      `sudo find ${DEFAULT_DATASTORE_PATH}/ -maxdepth 2 -name "${own}*" 2>/dev/null; true`
    );
    expect(arrived.code, runner.getCombinedOutput(arrived)).toBe(0);
    expect(arrived.stdout.trim()).toBe('');
  });

  test('pull with grand param should work', async () => {
    const vault = new VaultBuilder()
      .withFunction('backup_pull')
      .withTeam(TEST_TEAM)
      .withRepository(guid, TEST_REPOSITORY_NAME)
      .withMachine(DEFAULT_WORKER_1_IP, TEST_USER, DEFAULT_DATASTORE_PATH)
      .withPullParams({
        sourceType: 'machine',
        from: DEFAULT_WORKER_2_IP,
        grand: 'grand-repo-guid',
      });

    const result = await runner.pullWithVault(vault);
    expectRan(runner, result);
  });
});

test.describe('VaultBuilder Push Destination Types @bridge @vault', () => {
  let runner: RenetFunctionsTestRunner;

  let guid: string;

  test.beforeAll(async () => {
    runner = RenetFunctionsTestRunner.forWorker();
    guid = await licensedRepository(runner);
  });

  test('push with destinationType=machine should work', async () => {
    const vault = VaultBuilder.forPush()
      .withTeam(TEST_TEAM)
      .withRepository(guid, TEST_REPOSITORY_NAME)
      .withMachine(DEFAULT_WORKER_1_IP, TEST_USER, DEFAULT_DATASTORE_PATH)
      .withDestinationMachine(DEFAULT_WORKER_2_IP, TEST_USER, DEFAULT_DATASTORE_PATH)
      .withPushParams({
        destinationType: 'machine',
        machines: [DEFAULT_WORKER_2_IP],
      });

    const result = await runner.pushWithVault(vault);
    expectRan(runner, result);
  });
});

test.describe('VaultBuilder Pull Source Types @bridge @vault', () => {
  let runner: RenetFunctionsTestRunner;

  let guid: string;

  test.beforeAll(async () => {
    runner = RenetFunctionsTestRunner.forWorker();
    guid = await licensedRepository(runner);
  });

  test('pull with sourceType=machine should work', async () => {
    const vault = VaultBuilder.forPull()
      .withTeam(TEST_TEAM)
      .withRepository(guid, TEST_REPOSITORY_NAME)
      .withMachine(DEFAULT_WORKER_1_IP, TEST_USER, DEFAULT_DATASTORE_PATH)
      .withSourceMachine(DEFAULT_WORKER_2_IP, TEST_USER)
      .withPullParams({
        sourceType: 'machine',
        from: DEFAULT_WORKER_2_IP,
      });

    const result = await runner.pullWithVault(vault);
    expectRan(runner, result);
  });
});
