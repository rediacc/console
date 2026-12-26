/**
 * WB3 (agent/plans/PLAN-rmcp-writeback.md Design 5), on the sliced path (PLAN-config-modes D1): the
 * token-chain failure paths of a dispatched run.
 *
 * The executor holds no CEK and pushes nothing, so the compare-and-swap replay of a push is the
 * client's, not the executor's. What stays the executor's is the read chain every run pulls
 * through: a token the store calls spent is replaced by one fresh mint, and a second refusal fails
 * the run before the machine is called.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-writeback-conflict-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import {
  bootContainerExecutor,
  type ContainerExecutor,
  createFakeConfigStore,
  fakeRenet,
  OPEN_POLICY,
} from './writeback-harness.js';

function storedConfig(): RdcConfig {
  const repo = (i: number, machine: string) => ({
    grand: 'latest',
    placement: { machine },
    tags: {
      latest: {
        repositoryGuid: `00000000-0000-4000-8000-00000000000${i}`,
        credential: `cred-${i}`,
      },
    },
  });
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000c3',
    version: 2,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
      // Placed on a machine the config no longer has: their deletes are config-only.
      repositories: { a: repo(1, 'gone-host'), b: repo(2, 'gone-host') },
    },
    state: {},
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

describe('WB3: chain exhaustion on a sliced run', () => {
  let executor: ContainerExecutor | undefined;

  afterEach(async () => {
    await executor?.close();
    executor = undefined;
  });

  it('a spent token is replaced by one fresh mint, and the run goes through', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    // No rotation: the executor keeps presenting one token until the store calls it spent.
    store.rotate = false;
    executor = await bootContainerExecutor(store, fakeRenet().executor);
    await executor.grantKey();

    // Each run's pull and policy reads spend the token's uses; the run that meets it spent re-mints once.
    for (const ref of ['a', 'b', 'a', 'b']) {
      const ran = await executor.command('repo list', { machine: 'm1' }, {});
      expect(ran.result.success, ref).toBe(true);
      if (store.exhausted > 0) break;
    }
    expect(store.exhausted).toBe(1);
    expect(store.mints).toHaveLength(2);
    expect(store.mints.every((mint) => mint.write !== true)).toBe(true);
  });

  it('a second exhaustion fails the run before any host call', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    // Every minted token is born spent: the re-mint cannot cure the refusal.
    store.mintSpent = true;
    const renet = fakeRenet();
    executor = await bootContainerExecutor(store, renet.executor);
    await executor.grantKey();

    await expect(
      executor.command('repo create', { machine: 'm1', size: '1G' }, { name: 'fresh' })
    ).rejects.toThrow(/command refused \(502\).*token_exhausted.*again after a fresh mint/);
    expect(renet.calls).toEqual([]);
    // The spent token, then the spent re-mint: two refusals, one re-mint, no third try.
    expect(store.exhausted).toBe(2);
    expect(store.mints).toHaveLength(2);
    expect(store.version()).toBe(2);
  });
});
