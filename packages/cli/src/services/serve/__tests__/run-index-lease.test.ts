/**
 * The run recorder's lease side (operator report 2026-11-30): three `machine status` runs on bench
 * stayed `detached` for five days. A `machine status` on that host takes 23 to 67 s, past the 20 s
 * attach window, so its dispatch hands back a job ticket; before this, only a client poll in the
 * same process could end such a run, so a client that left or an executor restart stranded it.
 * Now the executor follows the job itself and renews every live row, and a row whose renewals stop
 * lapses to `lost` on the account server.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRunIndex, type JobFollow, type RunIndexOptions } from '../run-index.js';
import type { SessionPrincipal } from '../sessions.js';

const PRINCIPAL = {
  userId: 'user-1',
  orgId: 'org-1',
  userEmail: 'u@example.com',
  tokenId: 'tok-1',
} as unknown as SessionPrincipal;

interface Posted {
  runId: string;
  seq: number;
  state: string;
  jobId?: string;
  exitCode?: number;
  endedAt?: string;
}

function recorder(over: Partial<RunIndexOptions>) {
  const posted: Posted[] = [];
  const index = createRunIndex({
    accountUrl: 'https://account.test',
    executorToken: 't',
    fetchImpl: ((_url: string | URL, init?: RequestInit) => {
      posted.push(JSON.parse(init?.body as string) as Posted);
      return Promise.resolve(Response.json({ ok: true }));
    }) as typeof fetch,
    heartbeatMs: 60_000,
    followIntervalMs: 15_000,
    ...over,
  });
  return { posted, index };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('run recorder lease', () => {
  it('follows a handed-back job to its end with no client poll', async () => {
    vi.useFakeTimers();
    const reads: JobFollow[] = [{ state: 'running' }, { state: 'succeeded', exitCode: 0 }];
    const followJob = vi.fn(() => Promise.resolve(reads.shift() ?? { state: 'running' as const }));
    const { posted, index } = recorder({});
    const run = index.begin({
      principal: PRINCIPAL,
      runId: 'ms-1',
      pathKey: 'machine status',
      machine: 'hostinger',
      followJob,
    });
    run.job('j18eb4c5b6eb', 'hostinger');
    await run.end({ state: 'detached', exitCode: 0 });
    expect(posted.at(-1)).toMatchObject({ state: 'detached', jobId: 'j18eb4c5b6eb' });

    await vi.advanceTimersByTimeAsync(15_000);
    expect(followJob).toHaveBeenLastCalledWith('j18eb4c5b6eb', 'hostinger');
    expect(posted.at(-1)?.state).toBe('detached');
    await vi.advanceTimersByTimeAsync(15_000);
    expect(posted.at(-1)).toMatchObject({ state: 'succeeded', exitCode: 0 });
    expect(posted.at(-1)?.endedAt).toBeDefined();

    // Ended once: a late client poll and more time post nothing.
    const count = posted.length;
    await index.endJob('j18eb4c5b6eb', { state: 'succeeded', exitCode: 0 });
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(posted).toHaveLength(count);
    expect(followJob).toHaveBeenCalledTimes(2);
  });

  it('renews a live run every heartbeat and stops once it ends', async () => {
    vi.useFakeTimers();
    const { posted, index } = recorder({});
    const run = index.begin({ principal: PRINCIPAL, runId: 'long', pathKey: 'repo up' });
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(posted.map((e) => e.state)).toEqual(['running', 'running', 'running', 'running']);
    expect(posted.map((e) => e.seq)).toEqual([0, 1, 2, 3]);
    await run.end({ state: 'succeeded', exitCode: 0 });
    const count = posted.length;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(posted).toHaveLength(count);
  });

  it('a detached run keeps renewing while followed, and a transient read failure does not end it', async () => {
    vi.useFakeTimers();
    const followJob = vi.fn(
      (): Promise<JobFollow> => Promise.reject(new Error('ssh: connection reset'))
    );
    const { posted, index } = recorder({});
    const run = index.begin({
      principal: PRINCIPAL,
      runId: 'r',
      pathKey: 'backup push',
      followJob,
    });
    run.job('j1', 'm1');
    await run.end({ state: 'detached' });
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(posted.slice(-2).map((e) => e.state)).toEqual(['detached', 'detached']);
    expect(followJob.mock.calls.length).toBeGreaterThanOrEqual(7);
  });

  it('stops renewing a run it can no longer follow, so its lease lapses', async () => {
    vi.useFakeTimers();
    const { posted, index } = recorder({});
    const run = index.begin({
      principal: PRINCIPAL,
      runId: 'gone',
      pathKey: 'machine status',
      followJob: () => Promise.resolve('unfollowable' as const),
    });
    run.job('j1', 'm1');
    await run.end({ state: 'detached' });
    await vi.advanceTimersByTimeAsync(15_000);
    const count = posted.length;
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(posted).toHaveLength(count);
    expect(posted.at(-1)?.state).toBe('detached');
  });

  it('stops following and renewing past the follow budget', async () => {
    vi.useFakeTimers();
    let clock = 0;
    const { posted, index } = recorder({ now: () => clock, maxFollowMs: 60 * 60_000 });
    const run = index.begin({
      principal: PRINCIPAL,
      runId: 'budget',
      pathKey: 'backup push',
      followJob: () => Promise.resolve({ state: 'running' as const }),
    });
    run.job('j1', 'm1');
    await run.end({ state: 'detached' });
    clock = 61 * 60_000;
    await vi.advanceTimersByTimeAsync(15_000);
    const count = posted.length;
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(posted).toHaveLength(count);
  });

  it('control: without followJob a detached run still renews and a client poll ends it', async () => {
    vi.useFakeTimers();
    const { posted, index } = recorder({});
    const run = index.begin({ principal: PRINCIPAL, runId: 'poll', pathKey: 'repo up' });
    run.job('j2', 'm1');
    await run.end({ state: 'detached' });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(posted.at(-1)?.state).toBe('detached');
    await index.endJob('j2', { state: 'failed', exitCode: 2 });
    expect(posted.at(-1)).toMatchObject({ state: 'failed', exitCode: 2 });
    const count = posted.length;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(posted).toHaveLength(count);
  });
});
