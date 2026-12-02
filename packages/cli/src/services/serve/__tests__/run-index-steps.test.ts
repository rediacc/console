/**
 * The steps a run keeps (agent/plans/PLAN-console-run-timings.md RT2): the event that ends a run
 * carries its bounded step names and durations, a detached run gains the steps its client polls
 * read and posts them with its poll end, no extra event is posted for them, and a step's detail
 * text never reaches the wire.
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import type { RenetEvent } from '../../executor/types.js';
import { openingSteps, requestTimingOf, stampedStep } from '../request-timing.js';
import { createRunIndex } from '../run-index.js';
import type { SessionPrincipal } from '../sessions.js';

const SECRET_MOUNT = `${WK_DATASTORE_PATH}/mounts/secret`;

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
    run.stepDone({ name: 'mount', duration_ms: 120, detail: SECRET_MOUNT });
    run.stepDone({ name: 'compose up', duration_ms: 3400 });
    await run.end({ state: 'succeeded', exitCode: 0 });

    expect(posted.map((event) => event.state)).toEqual(['running', 'succeeded']);
    expect(posted[0]?.steps).toBeUndefined();
    expect(
      posted[1]?.steps?.map(({ name, durationMs, detail }) => ({ name, durationMs, detail }))
    ).toEqual([
      { name: 'mount', durationMs: 120, detail: true },
      { name: 'compose up', durationMs: 3400, detail: undefined },
    ]);
    expect(bodies.join('\n')).not.toContain(SECRET_MOUNT);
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
    const named = (steps?: Posted['steps']) =>
      steps?.map(({ name, durationMs }) => ({ name, durationMs }));
    expect(named(detached?.steps)).toEqual([{ name: 'prepare', durationMs: 10 }]);
    const ended = posted.at(-1);
    expect(ended?.state).toBe('succeeded');
    expect(named(ended?.steps)).toEqual([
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

describe('step timing (operator report 2026-12-01)', () => {
  it('measures every step from the origin, keeps its place, and holds the legs before the run', async () => {
    let now = 10_000;
    const posted: Posted[] = [];
    const index = createRunIndex({
      accountUrl: 'https://account.test',
      executorToken: 't',
      fetchImpl: ((_url: string | URL, init?: RequestInit) => {
        posted.push(JSON.parse(init?.body as string) as Posted);
        return Promise.resolve(Response.json({ ok: true }));
      }) as typeof fetch,
      now: () => now,
      heartbeatMs: 3_600_000,
      followIntervalMs: 3_600_000,
    });
    const timing = requestTimingOf(
      new Headers({
        'x-rediacc-leg-account-ms': '40',
        'x-rediacc-leg-routing-ms': '1500',
        'x-rediacc-leg-start-ms': '1200',
      }),
      9_000
    );
    const run = index.begin({
      principal: PRINCIPAL,
      runId: 'run-t',
      pathKey: 'repo up',
      originMs: timing.originMs,
    });
    for (const step of openingSteps(timing, 'executor_admit', 9_100)) run.stepDone(step);
    run.stepDone({ name: 'ssh_connect', duration_ms: 300, started_at_ms: 9_200, place: 'network' });
    now = 12_000;
    // A renet step the executor never stamped is placed at its end less its duration.
    run.stepDone({ name: 'compose_up', duration_ms: 2_000 });
    await run.end({ state: 'succeeded', exitCode: 0 });
    const steps = (posted.at(-1)?.steps ?? []) as {
      name: string;
      durationMs: number;
      startedAtMs?: number;
      place?: string;
    }[];
    expect(steps.map((s) => [s.name, s.startedAtMs, s.durationMs, s.place])).toEqual([
      ['account', 0, 40, 'account'],
      ['routing', 40, 300, 'routing'],
      ['executor_start', 340, 1200, 'routing'],
      ['executor_admit', 1540, 100, 'executor'],
      ['ssh_connect', 1740, 300, 'network'],
      ['compose_up', 2540, 2000, 'machine'],
    ]);
  });

  it('control: a request without leg headers measures from its receipt and adds no legs', () => {
    const timing = requestTimingOf(new Headers(), 5_000);
    expect(timing.originMs).toBe(5_000);
    expect(timing.legs).toEqual([]);
    // A malformed or oversized value counts as absent, never as a leg.
    const bad = requestTimingOf(
      new Headers({ 'x-rediacc-leg-account-ms': '-3', 'x-rediacc-leg-routing-ms': '9999999999' }),
      5_000
    );
    expect(bad.legs).toEqual([]);
  });

  it('stamps a relayed renet step with its start on the executor clock and the machine place', () => {
    expect(stampedStep({ type: 'step_done', name: 'x', duration_ms: 50 }, 1_000)).toMatchObject({
      started_at_ms: 950,
      place: 'machine',
    });
    expect(stampedStep<RenetEvent>({ type: 'step_start', name: 'x' }, 1_000).started_at_ms).toBe(
      1_000
    );
    const own = {
      type: 'step_done' as const,
      name: 'c',
      started_at_ms: 10,
      place: 'executor' as const,
    };
    expect(stampedStep(own, 1_000)).toEqual(own);
    expect(stampedStep({ type: 'log', msg: 'm' }, 1_000)).toEqual({ type: 'log', msg: 'm' });
  });
});
