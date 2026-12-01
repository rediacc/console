/**
 * The steps a run keeps (agent/plans/PLAN-console-run-timings.md RT2): the event that ends a run
 * carries its bounded step names and durations, a detached run gains the steps its client polls
 * read and posts them with its poll end, no extra event is posted for them, and a step's detail
 * text never reaches the wire.
 */

import { describe, expect, it } from 'vitest';
import { createRunIndex } from '../run-index.js';
import type { SessionPrincipal } from '../sessions.js';

const PRINCIPAL = {
  userId: 'user-1',
  orgId: 'org-1',
  teamId: 'team-1',
  userEmail: 'u@example.com',
  orgRole: 'owner',
  tokenId: 'tok-1',
} as unknown as SessionPrincipal;

interface Posted {
  state: string;
  seq: number;
  steps?: { name: string; durationMs: number; detail?: true }[];
}

function recorder() {
  const posted: Posted[] = [];
  const bodies: string[] = [];
  const fetchImpl = ((_url: string | URL, init?: RequestInit) => {
    bodies.push(init?.body as string);
    posted.push(JSON.parse(init?.body as string) as Posted);
    return Promise.resolve(Response.json({ ok: true }));
  }) as typeof fetch;
  const index = createRunIndex({
    accountUrl: 'https://account.test',
    executorToken: 't',
    fetchImpl,
    heartbeatMs: 3_600_000,
    followIntervalMs: 3_600_000,
  });
  return { index, posted, bodies };
}

describe('run steps', () => {
  it('the terminal end carries the steps in run order, and nothing else is posted for them', async () => {
    const { index, posted, bodies } = recorder();
    const run = index.begin({ principal: PRINCIPAL, runId: 'run-1', pathKey: 'repo up' });
    run.stepDone({ name: 'mount', duration_ms: 120, detail: '/mnt/rediacc/mounts/secret' });
    run.stepDone({ name: 'compose up', duration_ms: 3400 });
    await run.end({ state: 'succeeded', exitCode: 0 });

    expect(posted.map((event) => event.state)).toEqual(['running', 'succeeded']);
    expect(posted[0]?.steps).toBeUndefined();
    expect(posted[1]?.steps).toEqual([
      { name: 'mount', durationMs: 120, detail: true },
      { name: 'compose up', durationMs: 3400 },
    ]);
    expect(bodies.join('\n')).not.toContain('/mnt/rediacc/mounts/secret');
  });

  it('control: a run with no finished step posts no steps field', async () => {
    const { index, posted } = recorder();
    const run = index.begin({ principal: PRINCIPAL, runId: 'run-0', pathKey: 'repo list' });
    run.stepDone({ name: 'open' });
    await run.end({ state: 'failed', exitCode: 1 });
    expect(posted.every((event) => !('steps' in event))).toBe(true);
  });

  it('a detached run posts the hand-off steps and later the poll-read ones with its poll end', async () => {
    const { index, posted } = recorder();
    const run = index.begin({ principal: PRINCIPAL, runId: 'run-2', pathKey: 'repo up' });
    run.stepDone({ name: 'prepare', duration_ms: 10 });
    run.job('job-1', 'm1');
    await run.end({ state: 'detached' });
    index.jobEvents('job-1', [
      { type: 'log', name: 'ignored', duration_ms: 1 },
      { type: 'step_start', name: 'pull' },
      { type: 'step_done', name: 'pull', duration_ms: 900 },
    ]);
    // Events of a job no run remembers change nothing.
    index.jobEvents('job-unknown', [{ type: 'step_done', name: 'x', duration_ms: 1 }]);
    await index.endJob('job-1', { state: 'succeeded', exitCode: 0 });

    const detached = posted.find((event) => event.state === 'detached');
    expect(detached?.steps).toEqual([{ name: 'prepare', durationMs: 10 }]);
    const ended = posted.at(-1);
    expect(ended?.state).toBe('succeeded');
    expect(ended?.steps).toEqual([
      { name: 'prepare', durationMs: 10 },
      { name: 'pull', durationMs: 900 },
    ]);
    // start, job, detached, end: the steps rode the events the run posts anyway.
    expect(posted.map((event) => event.state)).toEqual([
      'running',
      'running',
      'detached',
      'succeeded',
    ]);
  });

  it('a step after the run ended is not recorded', async () => {
    const { index, posted } = recorder();
    const run = index.begin({ principal: PRINCIPAL, runId: 'run-3', pathKey: 'repo up' });
    await run.end({ state: 'succeeded', exitCode: 0 });
    run.stepDone({ name: 'late', duration_ms: 5 });
    expect(posted).toHaveLength(2);
    expect(posted[1]?.steps).toBeUndefined();
  });
});
