/**
 * WB2 (agent/plans/PLAN-rmcp-writeback.md Design 5), on the sliced path (PLAN-config-modes D1):
 * concurrent dispatched runs of one session share the container's one token chain.
 *
 * Ten `repo delete` runs of one session go at once, each archiving a different repo. The chain
 * serializes their pulls, so it is never presented a spent token and mints once; the executor
 * pushes nothing, and the client saves each run's write intents on its newest copy, so the store
 * ends ten versions on with every repo gone.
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
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-writeback-concurrency-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import {
  bootContainerExecutor,
  CONFIG_ID,
  type ContainerExecutor,
  createFakeConfigStore,
  fakeRenet,
  OPEN_POLICY,
} from './writeback-harness.js';

const NAMES = Array.from({ length: 10 }, (_, i) => `r${i}`);

function storedConfig(): RdcConfig {
  const repositories: Record<string, unknown> = {};
  NAMES.forEach((name, i) => {
    repositories[name] = {
      grand: 'latest',
      // Placed on a machine the config no longer has: each delete is config-only.
      placement: { machine: 'gone-host' },
      tags: {
        latest: {
          repositoryGuid: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          credential: `cred-${name}`,
        },
      },
    };
  });
  return {
    schemaVersion: 3,
    id: CONFIG_ID,
    version: 1,
    resources: { machines: {}, repositories },
    state: {},
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

describe('WB2: one session runs on one chain', () => {
  let executor: ContainerExecutor | undefined;

  afterEach(async () => {
    await executor?.close();
    executor = undefined;
  });

  it('ten parallel dispatched deletes share one chain: one mint, no spent token, no executor push', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    executor = await bootContainerExecutor(store, fakeRenet().executor);
    await executor.grantKey();

    const results = await Promise.all(
      NAMES.map((name) => executor!.command('repo delete', { yes: true }, { ref: name }))
    );

    expect(results.map((r) => r.result.success)).toEqual(NAMES.map(() => true));
    expect(store.puts).toEqual([]);
    expect(store.exhausted).toBe(0);
    // One mint: the session's. No run needed a fresh chain.
    expect(store.mints).toHaveLength(1);
    // The client saved each run's change once.
    expect(store.version()).toBe(1 + NAMES.length);
    expect((await store.current()).resources?.repositories).toEqual({});
  });
});
