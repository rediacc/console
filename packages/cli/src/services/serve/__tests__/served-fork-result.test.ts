/**
 * Bench-eu 2026-11-30 (conversation cda596ca): an AI chat ran `repo fork mail@hostinger --tag anim3` and then
 * `repo list --machine hostinger` in one turn. The fork succeeded, but the tool output the model read was a
 * table of every repository licence on the machine, and the list that followed named the earlier forks but
 * not the new one.
 *
 * Two causes, each pinned here against the real dispatch, the real fork orchestration and a real sliced
 * run document (sliced-config.ts; fake account server, fake renet):
 *   1. The licence identity refresh after the fork runs a `license-scan` probe through the same executor,
 *      and the dispatch took the LAST machine call as the command's result, while the fork printed nothing
 *      on stdout under `--output json`. The model read the scan's stdout.
 *   2. A chat turn loads its config once and hands that object to every tool call of the turn. The fork's
 *      registration landed in the run's document, but the next call still ran on the turn's snapshot.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

vi.mock('../../machine/machine-connection.js', () => ({
  machineConnections: {
    acquire: vi.fn(() =>
      Promise.resolve({
        sftp: {},
        machine: { ip: '10.1.1.1', user: 'root' },
        sshPrivateKey: 'team-key',
        ensure: vi.fn(() => Promise.resolve({})),
        release: vi.fn(),
      })
    ),
  },
}));

vi.mock('../../repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: vi.fn(() => Promise.resolve()),
  removeRepoKeyIfDeployed: vi.fn(() => Promise.resolve()),
}));

// The identity refresh's licence context needs a subscription token; the refresh itself is what matters here, so it reads the machine's licences the way the real one does (a `license-scan` probe through the executor) and stops there.
vi.mock('../../executor/license-recovery.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../executor/license-recovery.js')>();
  const { scanRemoteRepoLicenses } = await import('../../account/license-machine.js');
  return {
    ...actual,
    refreshRepoIdentityFor: async (_fn: string, machineName: string) => {
      await scanRemoteRepoLicenses(machineName, '');
    },
  };
});

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-served-fork-result-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import { memoryPolicyHighWater } from '../../config/policy-record.js';
import type { ExecuteOptions, ExecuteResult } from '../../executor/types.js';
import { type DispatchOutcome, dispatchCommand, prepareCommand } from '../command-dispatch.js';
import { ConfigChain } from '../config-writeback.js';
import { openSlicedConfig, type SliceIntentRecorder, sliceRecorderOf } from '../sliced-config.js';
import {
  CONFIG_ID,
  createFakeConfigStore,
  cutDocumentSlice,
  EXECUTOR_TOKEN,
  FAKE_CEK_GENERATION,
  type FakeConfigStore,
  fakeRenet,
  OPEN_POLICY,
  OWNER_TOKEN,
  STORE_ID,
} from './writeback-harness.js';

const PARENT_GUID = '11111111-1111-4111-8111-111111111111';
const LICENCE_ROW_MARKER = 'licence-row-guid';

function storedConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: CONFIG_ID,
    version: 1,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
      repositories: {
        mail: {
          grand: 'latest',
          placement: { machine: 'm1' },
          tags: { latest: { repositoryGuid: PARENT_GUID, credential: 'mail-credential' } },
        },
      },
    },
    state: { repos: { mail: { latest: { networkId: 2816 } } } },
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

/** A turn's document on a slice of every leaf, opened straight through the chain as the container loader opens one. */
async function openSession(store: FakeConfigStore): Promise<SliceIntentRecorder> {
  const sessionId = 'session-chat';
  await store.fetch('https://account.test/account/api/v1/configs/executor-grant', {
    method: 'POST',
    headers: { authorization: `Bearer ${EXECUTOR_TOKEN}` },
    body: JSON.stringify({ sessionId, token: OWNER_TOKEN }),
  });
  const chain = new ConfigChain({
    accountUrl: 'https://account.test',
    executorToken: EXECUTOR_TOKEN,
    userId: 'user-owner',
    fetchImpl: store.fetch,
  });
  await chain.mint(sessionId);
  return openSlicedConfig({
    chain,
    sessionId,
    target: { storeId: STORE_ID, configId: CONFIG_ID, teamId: null },
    orgConfigId: CONFIG_ID,
    policyHighWater: memoryPolicyHighWater(),
    slice: await cutDocumentSlice({
      cek: store.cek,
      envelope: store.storedEnvelope(),
      document: await store.current(),
      storeId: STORE_ID,
      configId: CONFIG_ID,
      teamId: null,
      cekGeneration: FAKE_CEK_GENERATION,
      baseVersion: store.version(),
    }),
  });
}

/**
 * The machine: a fork answers success, a licence scan answers twenty licence rows, and a repository listing
 * answers every image the machine holds (the parent and each image a fork made).
 */
function machine() {
  const images = [PARENT_GUID];
  return fakeRenet((options: ExecuteOptions): ExecuteResult => {
    if (options.functionName === 'repository_fork') {
      const guid = options.params?.tag;
      if (typeof guid === 'string') images.push(guid);
      return { success: true, exitCode: 0, durationMs: 1, stdout: '' };
    }
    if (options.functionName === 'license-scan') {
      const rows = Array.from({ length: 20 }, (_, i) => ({
        repositoryGuid: `${LICENCE_ROW_MARKER}-${i}`,
        sizeGb: 4,
        renewAt: '2026-12-30T00:00:00Z',
      }));
      return { success: true, exitCode: 0, durationMs: 1, stdout: JSON.stringify(rows) };
    }
    if (options.functionName === 'repository_list') {
      const listed = images.map((guid) => ({ name: guid, size_human: '1G', mounted: true }));
      return { success: true, exitCode: 0, durationMs: 1, stdout: JSON.stringify(listed) };
    }
    return { success: true, exitCode: 0, durationMs: 1, stdout: '' };
  });
}

/** The text an AI chat hands the model for a run (services/ai/tools.ts printedOutput): the command's stdout, else renet's. */
function modelText(outcome: DispatchOutcome): string {
  return [outcome.stdout, outcome.result.stdout].find((text) => text) ?? '';
}

interface Envelope<T> {
  success: boolean;
  data: T;
}

describe('a fork served to an AI chat', () => {
  it('answers with its own result, not the licence scan the identity refresh ran after it', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    const session = await openSession(store);
    const renet = machine();

    const outcome = await dispatchCommand({
      prepared: prepareCommand('repo fork', { tag: 'anim3' }, { ref: 'mail' }),
      executor: renet.executor,
      onEvent: () => undefined,
      config: session.config,
    });

    expect(outcome.result.success).toBe(true);
    const names = renet.calls.map((call) => call.functionName);
    // The scenario holds: the refresh's licence scan ran after the fork.
    expect(names.indexOf('license-scan')).toBeGreaterThan(names.indexOf('repository_fork'));
    const forkGuid = renet.calls.find((call) => call.functionName === 'repository_fork')?.params
      ?.tag;

    const text = modelText(outcome);
    expect(text).not.toContain(LICENCE_ROW_MARKER);
    const parsed = JSON.parse(text) as Envelope<Record<string, unknown>>;
    expect(parsed.data).toEqual({
      repository: 'mail:anim3',
      repositoryGuid: forkGuid,
      machine: 'm1',
      parent: 'mail',
    });
    // The served result is the fork's own call, not the probe after it, and so is the audited function.
    expect(outcome.result.stdout ?? '').not.toContain(LICENCE_ROW_MARKER);
    expect(outcome.functionName).toBe('repository_fork');
  });

  it('a repo list later in the same turn, on the turn snapshot, names the fork', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    const session = await openSession(store);
    const renet = machine();
    // The chat turn takes its config once (ai-routes.ts openChat) and passes it to every tool call.
    const turnConfig = session.config;

    const fork = await dispatchCommand({
      prepared: prepareCommand('repo fork', { tag: 'anim3' }, { ref: 'mail' }),
      executor: renet.executor,
      onEvent: () => undefined,
      config: turnConfig,
    });
    expect(fork.result.success).toBe(true);
    // The registration is in the run's newest document and leaves as its write intents; the turn's snapshot is still the first document.
    const newest = sliceRecorderOf(turnConfig)?.config.resources?.repositories?.mail as
      | { tags?: Record<string, unknown> }
      | undefined;
    expect(Object.keys(newest?.tags ?? {})).toContain('anim3');
    expect(sliceRecorderOf(turnConfig)?.intents()).toBeDefined();
    expect(turnConfig).not.toBe(sliceRecorderOf(turnConfig)?.config);

    const list = await dispatchCommand({
      prepared: prepareCommand('repo list', { machine: 'm1' }),
      executor: renet.executor,
      onEvent: () => undefined,
      config: turnConfig,
    });
    expect(list.result.success).toBe(true);
    const rows = (JSON.parse(list.stdout) as Envelope<{ name: string }[]>).data;
    expect(rows.map((row) => row.name)).toEqual(['mail', 'mail:anim3']);
  });
});
