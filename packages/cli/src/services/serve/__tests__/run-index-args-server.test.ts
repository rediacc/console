/**
 * The serve app hands each request's arguments to the run recorder (PLAN-ui-findings-docs-proof D11,
 * box U6; review 0460a1b5.4): `begin` receives the request's params and positionals, and through the
 * real recorder the first event carries them masked and sealed under the run's tail key.
 */

import {
  deriveRunResultScopeKey,
  deriveRunTailScopeKey,
  exportAesKey,
  runResultKeyGrant,
  runTailKeyGrant,
  runTailScopeOf,
} from '@rediacc/shared/config-crypto';
import { openRunArgsWithCek } from '@rediacc/shared/config-crypto/run-tail';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-run-index-args-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import { createRunIndex, type RunIndex, RunStream } from '../run-index.js';
import {
  bootContainerExecutor,
  type ContainerExecutor,
  createFakeConfigStore,
  OPEN_POLICY,
} from './writeback-harness.js';

const RUN_ID = 'run-args.1';
const REQUEST = {
  pathKey: 'repo list',
  params: { machine: 'm1' },
  positionals: {},
  requestId: RUN_ID,
};

function storedConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000d2',
    version: 1,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: { machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } }, repositories: {} },
    state: {},
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

const succeed = () => Promise.resolve({ success: true, exitCode: 0, durationMs: 1 });

describe('the serve app passes request arguments to the run recorder', () => {
  let executor: ContainerExecutor | undefined;

  afterEach(async () => {
    await executor?.close();
    executor = undefined;
  });

  it('hands begin the request params and positionals', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    const begun: Parameters<RunIndex['begin']>[0][] = [];
    const runIndex: RunIndex = {
      begin(run) {
        begun.push(run);
        return {
          runId: run.runId ?? 'r',
          step: () => undefined,
          stepDone: () => undefined,
          job: () => undefined,
          observe: () => undefined,
          stream: new RunStream(),
          end: () => Promise.resolve(),
        };
      },
      jobEvents: () => undefined,
      stampPolled: (_jobId, entries) => [...entries],
      endJob: () => Promise.resolve(),
    };
    executor = await bootContainerExecutor(store, { execute: succeed }, { runIndex });
    await executor.grantKey();
    await (await executor.post(REQUEST)).text();
    expect(begun).toHaveLength(1);
    expect(begun[0]?.args).toEqual({ params: { machine: 'm1' }, positionals: {} });
  });

  it('seals them into the first event under the tail key the run carries, opening with the CEK', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    const posted: { seq: number; state: string; argsSealed?: string }[] = [];
    const runIndex = createRunIndex({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      fetchImpl: ((_url: string | URL, init?: RequestInit) => {
        posted.push(JSON.parse(init?.body as string) as (typeof posted)[number]);
        return Promise.resolve(Response.json({ ok: true }));
      }) as typeof fetch,
    });
    executor = await bootContainerExecutor(store, { execute: succeed }, { runIndex });
    await executor.grantKey();
    const cek = await exportAesKey(store.cek);
    const scope = runTailScopeOf(RUN_ID);
    const tailKey = await deriveRunTailScopeKey(cek, 'org-1', scope);
    await (
      await executor.post(REQUEST, { keys: { v: 1, tail: runTailKeyGrant(scope, tailKey) } })
    ).text();
    await vi.waitFor(() => expect(posted.at(-1)?.state).toBe('succeeded'));

    expect(posted[0]?.seq).toBe(0);
    const sealed = posted[0]?.argsSealed;
    expect(sealed).toBeDefined();
    expect(posted.slice(1).every((event) => event.argsSealed === undefined)).toBe(true);
    const args = await openRunArgsWithCek(cek, 'org-1', RUN_ID, sealed as string);
    expect(args.params).toEqual({ machine: 'm1' });
  });
  it('hands begin the result key the request carries, at its CEK generation, for its own run only', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    const begun: Parameters<RunIndex['begin']>[0][] = [];
    const runIndex: RunIndex = {
      begin(run) {
        begun.push(run);
        return {
          runId: run.runId ?? 'x',
          step: () => undefined,
          stepDone: () => undefined,
          job: () => undefined,
          observe: () => undefined,
          stream: new RunStream(),
          end: () => Promise.resolve(),
        };
      },
      jobEvents: () => undefined,
      stampPolled: (_jobId, entries) => [...entries],
      endJob: () => Promise.resolve(),
    };
    executor = await bootContainerExecutor(store, { execute: succeed }, { runIndex });
    await executor.grantKey();
    const cek = await exportAesKey(store.cek);
    const scope = runTailScopeOf(RUN_ID);
    const resultKey = await deriveRunResultScopeKey(cek, 'org-1', scope);
    await (
      await executor.post(REQUEST, {
        keys: { v: 1, result: runResultKeyGrant(scope, resultKey, 7) },
      })
    ).text();
    const granted = await begun[0]?.resultKey?.();
    expect(granted?.cekGeneration).toBe(7);
    expect(Array.from(granted?.key ?? [])).toEqual(Array.from(resultKey));

    await (
      await executor.post(
        { ...REQUEST, requestId: 'run-other.1' },
        {
          keys: { v: 1, result: runResultKeyGrant(scope, resultKey, 7) },
        }
      )
    ).text();
    expect(await begun[1]?.resultKey?.()).toBeUndefined();
  });
});
