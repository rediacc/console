/**
 * The harness sends the sealed requests of one session in counter order even when the network
 * delivers the first one late. The executor opens requests strictly in order and refuses a request
 * that overtakes another as a gap, so a harness that sealed concurrently and fetched concurrently
 * failed about one run in three (worklist #18617da9). The first fetch to the executor is held
 * back here, which made the unserialized harness fail every run.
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

function storedConfig(): RdcConfig {
  const repositories: Record<string, unknown> = {};
  ['a', 'b', 'c'].forEach((name, i) => {
    repositories[name] = {
      grand: 'latest',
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

function urlOf(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

describe('sealed sends of one session', () => {
  let executor: ContainerExecutor | undefined;

  afterEach(async () => {
    vi.restoreAllMocks();
    await executor?.close();
    executor = undefined;
  });

  it('arrive in counter order when the first one is delayed on the wire', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    executor = await bootContainerExecutor(store, fakeRenet().executor);
    await executor.grantKey();

    const realFetch = globalThis.fetch;
    let delayed = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = urlOf(input);
      if (!delayed && url.startsWith(executor!.baseUrl) && url.endsWith('/v1/command')) {
        delayed = true;
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      return realFetch(input, init);
    });

    const results = await Promise.all(
      ['a', 'b', 'c'].map((name) => executor!.command('repo delete', { yes: true }, { ref: name }))
    );
    expect(delayed).toBe(true);
    expect(results.map((r) => r.result.success)).toEqual([true, true, true]);
  });
});
