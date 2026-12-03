/**
 * The run recorder inside the real serve app (agent/plans/PLAN-console-run-index.md D4): a client that
 * disconnects mid-dispatch still produces the end event, an unreachable account route leaves the
 * command's result unchanged, and the sealed tail (under a key derived from the v2 session's CEK) opens
 * with that CEK in the browser.
 */

import {
  deriveRunTailScopeKey,
  exportAesKey,
  type RequestKeys,
  runTailKeyGrant,
  runTailScopeOf,
} from '@rediacc/shared/config-crypto';
import { openRunTailWithCek } from '@rediacc/shared/config-crypto/run-tail';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-run-index-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import type { ExecuteResult, Executor } from '../../executor/types.js';
import { createRunIndex, type RunIndex, RunStream } from '../run-index.js';
import {
  bootContainerExecutor,
  type ContainerExecutor,
  createFakeConfigStore,
  OPEN_POLICY,
} from './writeback-harness.js';

const RUN_ID = 'run-gone.1';

function storedConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000d1',
    version: 1,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: { machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } }, repositories: {} },
    state: {},
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

interface Posted {
  runId: string;
  seq: number;
  state: string;
  tail?: string;
}

describe('the run recorder inside the serve app', () => {
  let executor: ContainerExecutor | undefined;

  afterEach(async () => {
    await executor?.close();
    executor = undefined;
  });

  async function boot(
    execute: Executor['execute'],
    deliver: () => Promise<Response> = () => Promise.resolve(Response.json({ ok: true }))
  ) {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    const posted: Posted[] = [];
    const runIndex = createRunIndex({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      fetchImpl: ((_url: string | URL, init?: RequestInit) => {
        posted.push(JSON.parse(init?.body as string) as Posted);
        return deliver();
      }) as typeof fetch,
    });
    executor = await bootContainerExecutor(store, { execute }, { runIndex });
    await executor.grantKey();
    return { posted, store };
  }

  const request = (signal?: AbortSignal, keys?: RequestKeys) =>
    executor!.post(
      {
        pathKey: 'repo list',
        params: { machine: 'm1' },
        positionals: {},
        requestId: RUN_ID,
      },
      { ...(signal ? { signal } : {}), ...(keys ? { keys } : {}) }
    );

  it('a client that disconnects mid-dispatch still produces the end event', async () => {
    let release: (result: ExecuteResult) => void = () => undefined;
    let started: () => void = () => undefined;
    const dispatching = new Promise<void>((resolve) => {
      started = resolve;
    });
    const { posted } = await boot(
      () =>
        new Promise<ExecuteResult>((resolve) => {
          release = resolve;
          started();
        })
    );

    const controller = new AbortController();
    const pending = request(controller.signal).catch(() => undefined);
    await dispatching;
    controller.abort();
    await pending;
    // The client is gone and the dispatch still runs: only the start was posted.
    expect(posted.map((event) => event.state)).toEqual(['running']);

    release({ success: true, exitCode: 0, durationMs: 5, stdout: 'done' });
    await vi.waitFor(() =>
      expect(posted.map((event) => event.state)).toEqual(['running', 'succeeded'])
    );
    expect(posted.map((event) => event.seq)).toEqual([0, 1]);
    expect(posted.every((event) => event.runId === RUN_ID)).toBe(true);
  });

  it('control: a command that fails posts a failed end, not a success', async () => {
    const { posted } = await boot(() =>
      Promise.resolve({ success: false, exitCode: 3, durationMs: 1, stdout: '', stderr: 'bad' })
    );
    await (await request()).text();
    await vi.waitFor(() => expect(posted.at(-1)?.state).toBe('failed'));
  });

  it('closes the response at the result line while the end report is still being delivered', async () => {
    let calls = 0;
    let releaseEnd: () => void = () => undefined;
    const endHeld = new Promise<void>((resolve) => {
      releaseEnd = resolve;
    });
    const { posted } = await boot(
      () => Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'fine' }),
      async () => {
        calls += 1;
        // The start report answers; the end report hangs, as a slow account server would.
        if (calls > 1) await endHeld;
        return Response.json({ ok: true });
      }
    );
    const body = await Promise.race([
      (await request()).text(),
      new Promise<string>((_, reject) =>
        setTimeout(() => reject(new Error('the response waited for the end report')), 3000)
      ),
    ]);
    expect(body).toContain('"kind":"result"');
    // The response is closed, but the held end report keeps the container counted busy, so it is not stopped mid-delivery.
    const busyNow = async () =>
      ((await (await fetch(`${executor?.baseUrl}${PROXY_ROUTES.busy}`)).json()) as { busy: number })
        .busy;
    expect(await busyNow()).toBeGreaterThanOrEqual(1);
    releaseEnd();
    // The end report is delivered once the account answers, and the count falls back.
    await vi.waitFor(() => expect(posted.at(-1)?.state).toBe('succeeded'));
    await vi.waitFor(async () => expect(await busyNow()).toBe(0));
  });

  it('an unreachable account route leaves the command result unchanged', async () => {
    const answer = () =>
      Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'fine' });
    const resultOf = async () => {
      const body = await (await request()).text();
      const line = body
        .split('\n')
        .filter(Boolean)
        .map((text) => JSON.parse(text) as { kind: string; result?: object; stdout?: string })
        .find((entry) => entry.kind === 'result');
      return { success: line?.result, stdout: line?.stdout };
    };

    await boot(answer);
    const reachable = await resultOf();
    await executor?.close();

    const { posted } = await boot(answer, () => Promise.reject(new Error('ECONNREFUSED')));
    const unreachable = await resultOf();

    expect(posted.length).toBeGreaterThan(0);
    expect(JSON.stringify(unreachable)).toBe(JSON.stringify(reachable));
  });

  it('seals the tail under the tail key the run carries, so it opens with the CEK and not without it', async () => {
    const { posted, store } = await boot(() =>
      Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'visible only sealed' })
    );
    // The console cuts the run's tail scope key from the CEK and seals it beside the run.
    const scope = runTailScopeOf(RUN_ID);
    const tailKey = await deriveRunTailScopeKey(await exportAesKey(store.cek), 'org-1', scope);
    await (await request(undefined, { v: 1, tail: runTailKeyGrant(scope, tailKey) })).text();
    await vi.waitFor(() => expect(posted.at(-1)?.state).toBe('succeeded'));

    const tail = posted.at(-1)?.tail;
    expect(tail).toBeDefined();
    expect(tail).not.toContain('visible');
    const cek = await exportAesKey(store.cek);
    expect(await openRunTailWithCek(cek, 'org-1', RUN_ID, tail as string)).toContain(
      'visible only sealed'
    );
    await expect(
      openRunTailWithCek(new Uint8Array(32), 'org-1', RUN_ID, tail as string)
    ).rejects.toThrow();
  });

  it('control: a run that carries no tail key stores no tail', async () => {
    const { posted } = await boot(() =>
      Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'never stored' })
    );
    await (await request()).text();
    await vi.waitFor(() => expect(posted.at(-1)?.state).toBe('succeeded'));
    expect(posted.at(-1)?.tail).toBeUndefined();
  });

  it('hands the recorder a follow that reads the live session and stops once the session is gone (operator report 2026-11-30)', async () => {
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
    executor = await bootContainerExecutor(
      store,
      { execute: () => Promise.resolve({ success: true, exitCode: 0, durationMs: 1 }) },
      { runIndex }
    );
    const sessionId = await executor.grantKey();
    const response = await executor.post(
      { pathKey: 'repo list', params: { machine: 'm1' }, positionals: {}, requestId: RUN_ID },
      { sessionId }
    );
    await response.text();
    const followJob = begun[0]?.followJob;
    expect(followJob).toBeTypeOf('function');
    // A job with no machine cannot be read.
    await expect(followJob?.('j1', undefined)).resolves.toBe('unfollowable');
    // The session closes (its TTL, a redeploy): the follow ends instead of holding the config.
    executor.sessions.close(sessionId);
    await expect(followJob?.('j1', 'm1')).resolves.toBe('unfollowable');
  });

  it('passes each finished step of a direct run to its row', async () => {
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    const stepDone = vi.fn();
    const step = vi.fn();
    const runIndex: RunIndex = {
      begin: (run) => ({
        runId: run.runId ?? 'r',
        step,
        stepDone,
        job: () => undefined,
        observe: () => undefined,
        stream: new RunStream(),
        end: () => Promise.resolve(),
      }),
      jobEvents: () => undefined,
      stampPolled: (_jobId, entries) => [...entries],
      endJob: () => Promise.resolve(),
    };
    executor = await bootContainerExecutor(
      store,
      {
        execute: (options) => {
          options.onEvent?.({ type: 'step_start', name: 'mount' });
          options.onEvent?.({ type: 'step_done', name: 'mount', duration_ms: 42 });
          return Promise.resolve({ success: true, exitCode: 0, durationMs: 1 });
        },
      },
      { runIndex }
    );
    await executor.grantKey();
    await (await request()).text();
    expect(step).toHaveBeenCalledWith('mount');
    // The opening wait step is reported too; the executor's own finished step is the one with its duration.
    expect(stepDone.mock.calls.map((c) => c[0])).toContainEqual(
      expect.objectContaining({ name: 'mount', duration_ms: 42 })
    );
  });
});
