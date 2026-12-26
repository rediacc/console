/**
 * `rdc repo canary status` through `rdc serve`'s executor (PLAN-canary-on-clusters C7). The read is
 * dispatched through the real serve app in container mode, as a sealed run on its slice, against the
 * fake config store, the same path the in-product AI and the proxy surfaces take. It must answer from
 * the session config's canary record, call no machine and push nothing, as its sibling
 * `repo replicate status` does.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-canary-executor-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import { CLI_CONTRACT } from '@rediacc/shared/cli-contract';
import { EXECUTOR_SERVED } from '@rediacc/shared/cli-contract/executor-served';
import {
  bootContainerExecutor,
  type ContainerExecutor,
  createFakeConfigStore,
  type FakeConfigStore,
  fakeRenet,
  OPEN_POLICY,
} from '../../services/serve/__tests__/writeback-harness.js';

const CANARY = {
  repo: 'shop',
  cluster: 'lab',
  service: 'shop',
  image: 'traefik/whoami:v1.10',
  port: 80,
  replicas: 1,
  weight: 25,
  undoSnapshot: 'release-undo-1764979200000',
  createdAt: '2026-12-01T00:00:00.000Z',
};

function storedConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000c7',
    version: 3,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
      repositories: {
        shop: {
          grand: 'latest',
          placement: { machine: 'm1' },
          tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-1111111111c7' } },
        },
      },
    },
    state: { canaries: { 'shop-canary': CANARY } },
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

describe('repo canary status through the executor', () => {
  let executor: ContainerExecutor | undefined;
  let store: FakeConfigStore;
  let renet: ReturnType<typeof fakeRenet>;

  beforeEach(async () => {
    store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    renet = fakeRenet();
    executor = await bootContainerExecutor(store, renet.executor);
    await executor.grantKey();
  });

  afterEach(async () => {
    await executor?.close();
    executor = undefined;
  });

  it('is served and proxyCapable in the contract, like repo replicate status', () => {
    for (const pathKey of ['repo replicate status', 'repo canary status']) {
      expect(EXECUTOR_SERVED[pathKey], pathKey).toBeTruthy();
      const entry = CLI_CONTRACT.commands.find((c) => c.pathKey === pathKey);
      expect(entry?.proxyCapable, pathKey).toBe(true);
    }
  });

  it('answers from the session config canary record, with no machine call and no write', async () => {
    const before = store.version();
    const ran = await executor!.command('repo canary status', {}, { ref: 'shop' });

    expect(ran.result.success, `${ran.stdout ?? ''}${ran.stderr ?? ''}`).toBe(true);
    expect(ran.stdout).toMatch(/shop-canary/);
    expect(ran.stdout).toMatch(/traefik\/whoami:v1\.10/);
    expect(ran.stdout).toMatch(/25/);
    expect(renet.calls).toEqual([]);
    // The write proof is the store: this harness returns no configIntents field at all (measured: undefined), so an assertion on it could not fail.
    expect(store.puts).toEqual([]);
    expect(store.version()).toBe(before);
  });

  it('refuses a repo with no canary as not found', async () => {
    await store.externalPush((config) => ({ ...config, state: {} }) as RdcConfig);
    const ran = await executor!.command('repo canary status', {}, { ref: 'shop' });
    expect(ran.result.success).toBe(false);
    expect(`${ran.stdout ?? ''}${ran.stderr ?? ''}`).toMatch(/has no canary/);
  });
});
