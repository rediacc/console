/**
 * WB1 (agent/plans/PLAN-rmcp-writeback.md Design 4), on the sliced path (PLAN-config-modes D1): a
 * command the container executor dispatches returns its config change to the client, which saves it.
 *
 * `repo delete` of a repo whose machine left the config is config-only: it archives the entry.
 * Dispatched through the real serve app in container mode as a sealed run on its slice, the
 * executor pushes nothing and mints no writable chain; the archive comes back as write intents,
 * the client saves them as one new version, and the next run, cut from that version, sees the
 * repo gone.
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
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-writeback-push-`);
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

const SHOP_GUID = '11111111-1111-4111-8111-111111111111';

function storedConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000c1',
    version: 5,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
      repositories: {
        // Placed on a machine the config no longer has: its delete is config-only.
        shop: {
          grand: 'latest',
          placement: { machine: 'gone-host' },
          tags: { latest: { repositoryGuid: SHOP_GUID, credential: 'shop-credential' } },
        },
        keep: {
          grand: 'latest',
          placement: { machine: 'm1' },
          tags: {
            latest: {
              repositoryGuid: '22222222-2222-4222-8222-222222222222',
              credential: 'keep-credential',
            },
          },
        },
      },
    },
    state: {},
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

describe('WB1: a dispatched write comes back to the client, which saves it', () => {
  let executor: ContainerExecutor | undefined;

  afterEach(async () => {
    await executor?.close();
    executor = undefined;
  });

  it('one dispatched delete pushes nothing from the executor; the client saves its intents once, and the next run sees them', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    const renet = fakeRenet();
    executor = await bootContainerExecutor(store, renet.executor);
    await executor.grantKey();

    const deleted = await executor.command('repo delete', { yes: true }, { ref: 'shop' });

    expect(deleted.result.success).toBe(true);
    // Config-only: the machine is gone, so renet is never called.
    expect(renet.calls).toEqual([]);
    // The executor holds no key that seals a push: its chain is read-only and it never PUTs.
    expect(store.mints.every((mint) => mint.write !== true)).toBe(true);
    expect(store.puts).toEqual([]);
    expect(deleted.configIntents?.baseVersion).toBe(5);

    // What the store now holds after the client's one save: the repo archived with its GUID and credential, gone from the live map, the other repo untouched.
    const stored = await store.current();
    expect(store.version()).toBe(6);
    expect(Object.keys(stored.resources?.repositories ?? {})).toEqual(['keep']);
    expect(stored.resources?.deletedRepositories?.[0]).toMatchObject({
      repositoryGuid: SHOP_GUID,
      credential: 'shop-credential',
    });

    // The next run is cut from the saved version: the deleted repo is not found, and nothing changes.
    const again = await executor.command('repo delete', { yes: true }, { ref: 'shop' });
    expect(again.result.success).toBe(false);
    expect(`${again.stdout ?? ''}${again.stderr ?? ''}${again.result.error ?? ''}`).toMatch(/shop/);
    expect(store.version()).toBe(6);
    expect(store.puts).toEqual([]);
  });

  it('refuses an unconfirmed delete at its question and changes nothing, right after a confirmed one', async () => {
    const config = storedConfig();
    const repositories = config.resources?.repositories as Record<string, unknown>;
    repositories.old = {
      grand: 'latest',
      placement: { machine: 'gone-host' },
      tags: {
        latest: {
          repositoryGuid: '33333333-3333-4333-8333-333333333333',
          credential: 'old-credential',
        },
      },
    };
    const store = await createFakeConfigStore(config, OPEN_POLICY);
    const renet = fakeRenet();
    executor = await bootContainerExecutor(store, renet.executor);
    await executor.grantKey();
    // The yes of one request must not reach the next: both run in this one process.
    const confirmed = await executor.command('repo delete', { yes: true }, { ref: 'old' });
    expect(confirmed.result.success).toBe(true);
    const version = store.version();

    const refused = await executor.command('repo delete', {}, { ref: 'shop' });

    expect(refused.result).toMatchObject({
      success: false,
      exitCode: 2,
      errorCode: 'UNCONFIRMED',
      error: expect.stringContaining('Use --yes to auto-confirm'),
      confirmQuestion: expect.stringContaining('shop'),
    });
    expect(refused.configIntents).toBeUndefined();
    expect(renet.calls).toEqual([]);
    expect(store.version()).toBe(version);
    expect(Object.keys((await store.current()).resources?.repositories ?? {})).toContain('shop');
  });
});
