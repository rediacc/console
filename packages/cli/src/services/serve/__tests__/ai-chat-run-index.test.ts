/**
 * The run index row of an AI chat tool call (bench verification 2026-11-30): the dispatcher both the
 * chat tools and the hosted MCP call run through records each dispatch under its request id, the id
 * `toolRequestId` gives, as `/v1/command` records its runs. Without the row the "Used in this
 * session" panel reads no line, a reopened reply has no output to show, and the context note's trace
 * is empty, so the leave card never appears.
 */

import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../config/network-id-discovery.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../config/network-id-discovery.js')>()),
  ensureRepositoryNetworkId: vi.fn(() => Promise.resolve(7)),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    resetResourceView: vi.fn(),
    getRepository: vi.fn((name: string) =>
      Promise.resolve({ repositoryGuid: `guid-${name}`, credential: 'set', networkId: 7 })
    ),
    getRepositoryKey: vi.fn((name: string) => Promise.resolve(name)),
    getLanguage: vi.fn(() => Promise.resolve('en')),
    applyDefaults: vi.fn((options: Record<string, unknown>) => Promise.resolve(options)),
    setRuntimeConfig: vi.fn(),
    getLocalConfig: vi.fn(() => Promise.resolve({ machines: {}, repositories: {} })),
    getLocalMachine: vi.fn((name: string) =>
      Promise.resolve({ ip: '10.0.0.1', user: 'root', name })
    ),
    getUserEmail: vi.fn(() => Promise.resolve('executor@rediacc.test')),
    getTeam: vi.fn(() => Promise.resolve('executor-team')),
    getCurrent: vi.fn(() =>
      Promise.resolve({
        state: {},
        resources: {
          repositories: {
            alpha: { grand: 'base', tags: { base: {} }, placement: { machine: 'm1' } },
          },
        },
      })
    ),
  },
}));

const TELEMETRY_BEFORE = process.env.REDIACC_TELEMETRY_DISABLED;
process.env.REDIACC_TELEMETRY_DISABLED = '1';

import { runTailKeyGrant } from '@rediacc/shared/config-crypto';
import type { ExecuteOptions, ExecuteResult, Executor } from '../../executor/types.js';
import { toolRequestId } from '../ai-chat-tools.js';
import { prepareCommand } from '../command-dispatch.js';
import { dispatcher } from '../mcp-call-dispatch.js';
import { type RequestTiming, requestTimingOf } from '../request-timing.js';
import { createRunIndex, type JobFollow, RunStream } from '../run-index.js';
import { setSealedContext } from '../sealed-channel.js';

// Set for the tests below (the telemetry check reads it when it runs, not when imported), put back when the file is done.
afterAll(() => {
  if (TELEMETRY_BEFORE === undefined) delete process.env.REDIACC_TELEMETRY_DISABLED;
  else process.env.REDIACC_TELEMETRY_DISABLED = TELEMETRY_BEFORE;
});

const principal = { userId: 'u1', orgId: 'o1', userEmail: 'u1@customer.test' };
const TAIL_KEY = new Uint8Array(32).fill(7);

/** A turn request whose sealed keys carry the conversation's tail scope key. */
function turnRequest(scope = 'conversation:conv-1'): Request {
  const request = new Request('http://executor/v1/ai/chat', { method: 'POST' });
  setSealedContext(request, {
    sessionId: 'console-session',
    n: 1,
    keys: { v: 1, tail: runTailKeyGrant(scope, TAIL_KEY) },
  });
  return request;
}

function fakeIndex() {
  const handle = {
    runId: '',
    step: vi.fn(),
    stepDone: vi.fn(),
    job: vi.fn(),
    observe: vi.fn(),
    stream: new RunStream(),
    end: vi.fn((_result: unknown) => Promise.resolve()),
  };
  const begin = vi.fn((run: { runId?: string }) => {
    handle.runId = run.runId ?? 'minted';
    return handle;
  });
  return {
    index: {
      begin,
      jobEvents: vi.fn(),
      stampPolled: vi.fn((_id: string, e: unknown[]) => [...e]),
      endJob: vi.fn(),
    },
    begin,
    handle,
  };
}

function call(
  executor: Executor,
  index: ReturnType<typeof fakeIndex>['index'] | ReturnType<typeof createRunIndex>,
  extra: {
    grantId?: string;
    configSessionId?: string;
    request?: Request;
    followJob?: (jobId: string, machine: string | undefined) => Promise<JobFollow>;
    timing?: RequestTiming;
    onEvent?: (event: unknown) => void;
  } = {}
) {
  const sessions = {
    sessionForExec: vi.fn((_p: unknown, id?: string) => id ?? 'latest-session'),
    isSealed: vi.fn(() => true),
  };
  const run = dispatcher(
    {
      deps: {
        executor,
        auth: { canWriteAudit: () => Promise.resolve({ ok: true }) },
        runIndex: index,
        sessions,
      },
      busy: { track: <T>(fn: () => Promise<T>) => fn() },
      handle: { grantId: extra.grantId ?? '', config: {}, principal, scope: { readOnly: false } },
      requestId: toolRequestId('conv-1', 'call-1'),
      windowMs: 10_000,
      ...(extra.configSessionId ? { configSessionId: extra.configSessionId } : {}),
      ...(extra.request
        ? {
            keySource: {
              request: extra.request,
              sessions,
              principal,
              configSessionId: extra.configSessionId,
            },
          }
        : {}),
      ...(extra.followJob ? { followJob: extra.followJob } : {}),
      ...(extra.timing ? { timing: extra.timing } : {}),
    } as never,
    { params: {}, positionals: { ref: 'alpha' } } as never
  );
  return {
    done: run({
      prepared: prepareCommand('repo status', {}, { ref: 'alpha' }),
      onEvent: extra.onEvent ?? (() => {}),
      background: false,
    } as never),
  };
}

const ok: Executor = {
  execute: (_options: ExecuteOptions): Promise<ExecuteResult> =>
    Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'alpha is up' }),
};

describe('the run index row of a chat tool call', () => {
  it('begins under the tool call request id and ends with the outcome and output', async () => {
    const { index, begin, handle } = fakeIndex();
    const { done } = call(ok, index, {
      configSessionId: 'console-session',
      request: turnRequest(),
    });
    await done;
    await vi.waitFor(() => expect(handle.end).toHaveBeenCalledTimes(1));
    expect(begin).toHaveBeenCalledTimes(1);
    expect(begin.mock.calls[0]?.[0]).toMatchObject({
      principal,
      runId: 'conv-1:call-1',
      pathKey: 'repo status',
      repo: 'alpha',
    });
    expect(handle.end.mock.calls[0]?.[0]).toMatchObject({ state: 'succeeded', exitCode: 0 });
    // The tail is sealed under the conversation's tail scope key the turn request carried, never a session key.
    const tailKey = (begin.mock.calls[0]?.[0] as { tailKey: () => Promise<Uint8Array | undefined> })
      .tailKey;
    expect(Array.from((await tailKey()) ?? [])).toEqual(Array.from(TAIL_KEY));
  });

  it('control: a carried tail key of another scope seals nothing', async () => {
    const { index, begin } = fakeIndex();
    const { done } = call(ok, index, {
      configSessionId: 'console-session',
      request: turnRequest('conversation:other'),
    });
    await done;
    const tailKey = (begin.mock.calls[0]?.[0] as { tailKey: () => Promise<Uint8Array | undefined> })
      .tailKey;
    expect(await tailKey()).toBeUndefined();
  });

  it('passes each finished step to the run, start and done alike (PLAN-console-run-timings RT2)', async () => {
    const { index, handle } = fakeIndex();
    const stepping: Executor = {
      execute: (options: ExecuteOptions): Promise<ExecuteResult> => {
        options.onEvent?.({ type: 'step_start', name: 'mount' });
        options.onEvent?.({ type: 'step_done', name: 'mount', duration_ms: 42, detail: '/mnt/x' });
        options.onEvent?.({ type: 'log', msg: 'not a step' });
        return Promise.resolve({ success: true, exitCode: 0, durationMs: 1 });
      },
    };
    await call(stepping, index).done;
    await vi.waitFor(() => expect(handle.end).toHaveBeenCalledTimes(1));
    expect(handle.step).toHaveBeenCalledWith('mount');
    expect(handle.stepDone).toHaveBeenCalledTimes(1);
    expect(handle.stepDone.mock.calls[0]?.[0]).toMatchObject({ name: 'mount', duration_ms: 42 });
  });

  it('does not let a row that cannot be ended become an unhandled rejection', async () => {
    const { index, handle } = fakeIndex();
    handle.end.mockRejectedValue(new Error('index down'));
    await call(ok, index).done;
    await vi.waitFor(() => expect(handle.end).toHaveBeenCalledTimes(1));
    // Vitest fails the file on an unhandled rejection; give the chain a turn to surface one.
    await new Promise((resolve) => setTimeout(resolve, 10));
  });

  it('opens only the first call of a turn with the request legs, the later ones with their wait alone', async () => {
    const timing = requestTimingOf(
      {
        get: (name: string) =>
          ({
            'x-rediacc-leg-account-ms': '5',
            'x-rediacc-leg-routing-ms': '900',
            'x-rediacc-leg-start-ms': '800',
          })[name] ?? null,
      },
      Date.now()
    );
    const opened = async () => {
      const { index } = fakeIndex();
      const events: { name?: string }[] = [];
      await call(ok, index, { timing, onEvent: (e) => events.push(e as { name?: string }) }).done;
      await vi.waitFor(() => expect(events.length).toBeGreaterThan(0));
      return events.map((e) => e.name);
    };
    const first = await opened();
    const second = await opened();
    expect(first).toContain('executor_start');
    expect(first).toContain('ai_turn');
    expect(second).toEqual(['ai_turn']);
  });

  it('ends a dispatch that threw as failed', async () => {
    const { index, handle } = fakeIndex();
    const broken: Executor = { execute: () => Promise.reject(new Error('ssh refused')) };
    await call(broken, index).done.catch(() => undefined);
    await vi.waitFor(() => expect(handle.end).toHaveBeenCalledTimes(1));
    expect(handle.end.mock.calls[0]?.[0]).toMatchObject({ state: 'failed', exitCode: 1 });
  });

  it('control: a grant-bound call is indexed with no key to seal its tail', async () => {
    const { index, begin } = fakeIndex();
    const { done } = call(ok, index, { grantId: 'grant-1', request: turnRequest() });
    await done;
    expect(begin.mock.calls[0]?.[0]).not.toHaveProperty('tailKey');
  });

  describe('a run handed back as a detached job', () => {
    /** An executor whose job outlives the call: it announces the job and answers `running`. */
    const detaching: Executor = {
      execute: (options: ExecuteOptions): Promise<ExecuteResult> => {
        options.onJobStarted?.('job-1', 'm1');
        return Promise.resolve({
          success: true,
          exitCode: 0,
          durationMs: 1,
          jobId: 'job-1',
          state: 'running',
        });
      },
    };

    /** A real run index posting to a recording account; returns the states it posted, in order. */
    function recordingIndex() {
      const posted: { runId: string; state: string; exitCode?: number }[] = [];
      const index = createRunIndex({
        accountUrl: 'https://account.test',
        executorToken: 'rdt_executor',
        followIntervalMs: 5,
        heartbeatMs: 60_000,
        fetchImpl: (_url, init) => {
          posted.push(JSON.parse(String(init?.body)) as (typeof posted)[number]);
          return Promise.resolve(Response.json({ ok: true }));
        },
      });
      return { index, posted };
    }

    it('is followed to its end through the injected follow, so the row ends succeeded instead of lost', async () => {
      const { index, posted } = recordingIndex();
      const followJob = vi.fn(() =>
        Promise.resolve<JobFollow>({ state: 'succeeded', exitCode: 0 })
      );
      await call(detaching, index, { configSessionId: 'console-session', followJob }).done;
      await vi.waitFor(() =>
        expect(posted.at(-1)).toMatchObject({ runId: 'conv-1:call-1', state: 'succeeded' })
      );
      expect(followJob).toHaveBeenCalledWith('job-1', 'm1');
      expect(posted.map((e) => e.state)).toContain('detached');
    });

    it('control: with no follow injected the row stays detached until a poll ends it', async () => {
      const { index, posted } = recordingIndex();
      await call(detaching, index, { configSessionId: 'console-session' }).done;
      await vi.waitFor(() => expect(posted.at(-1)?.state).toBe('detached'));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(posted.at(-1)?.state).toBe('detached');
    });
  });
});
