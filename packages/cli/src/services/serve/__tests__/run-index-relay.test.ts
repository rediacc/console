/**
 * The CLI relay of the run event contract (agent/plans/PLAN-run-animations.md RA8): `seq` stamping that
 * stays strictly increasing across a job poll resume, `run_cancellable` at the job start, the
 * overlay-based `run_planned` fallback, and the new event types folded into the run index within bounds.
 */

import { MASKED } from '@rediacc/shared/cli-contract/mask';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { MAX_LEFT_BEHIND_ITEMS, MAX_RUN_DATA_KEYS } from '@rediacc/shared/cli-contract/wire';
import { describe, expect, it } from 'vitest';
import { createRunIndex, RunStream } from '../run-index.js';
import type { SessionPrincipal } from '../sessions.js';

const PRINCIPAL = {
  userId: 'user-1',
  orgId: 'org-1',
  teamId: 'team-1',
  userEmail: 'u@example.com',
  orgRole: 'owner',
} as unknown as SessionPrincipal;

interface Posted {
  state: string;
  seq: number;
  steps?: Record<string, unknown>[];
  data?: Record<string, string>;
  leftBehind?: { checked: boolean; items: unknown[] };
}

function recorder(extra: Partial<Parameters<typeof createRunIndex>[0]> = {}) {
  const posted: Posted[] = [];
  const fetchImpl = ((_url: string | URL, init?: RequestInit) => {
    posted.push(JSON.parse(init?.body as string) as Posted);
    return Promise.resolve(Response.json({ ok: true }));
  }) as typeof fetch;
  const index = createRunIndex({
    accountUrl: 'https://account.test',
    executorToken: 't',
    fetchImpl,
    heartbeatMs: 3_600_000,
    followIntervalMs: 3_600_000,
    ...extra,
  });
  return { index, posted };
}

const seqs = (events: WireEvent[]) => events.map((event) => event.seq);

describe('the relayed stream stamps seq', () => {
  it('strictly increases across a job poll resume', () => {
    const stream = new RunStream();
    const live = [
      ...stream.relay({ type: 'step_start', name: 'a' }),
      ...stream.relay({ type: 'step_done', name: 'a', duration_ms: 1 }),
      stream.jobStarted('job-1'),
    ];
    const polled = stream.polled<{ line: number; event: WireEvent }>([
      { line: 4, event: { type: 'step_start', name: 'b' } },
      { line: 5, event: { type: 'step_done', name: 'b', duration_ms: 2 } },
    ]);
    const all = [...live, ...polled.map((entry) => entry.event)].map(
      (event) => event.seq as number
    );
    expect(all.every((seq, i) => i === 0 || seq > all[i - 1])).toBe(true);
    // A replayed poll stamps the same lines the same way.
    const replayed = stream.polled([{ line: 5, event: { type: 'step_done', name: 'b' } }]);
    expect(seqs(replayed.map((entry) => entry.event))).toEqual([polled[1]?.event.seq]);
  });

  it('control: an unstamped relay fails the strictly-increasing check', () => {
    const events: WireEvent[] = [
      { type: 'step_start', name: 'a' },
      { type: 'step_done', name: 'a', duration_ms: 1 },
    ];
    expect(events.every((event) => typeof event.seq === 'number')).toBe(false);
    const stream = new RunStream();
    expect(
      events.flatMap((event) => stream.relay(event)).every((e) => typeof e.seq === 'number')
    ).toBe(true);
  });
});

describe('run_cancellable and run_planned', () => {
  it('the job start emits run_cancellable naming the job', () => {
    const event = new RunStream().jobStarted('job-9');
    expect(event).toMatchObject({
      type: 'run_cancellable',
      cancellable: true,
      job_id: 'job-9',
      seq: 0,
    });
  });

  it('sends the overlay fallback before the first step when renet sent no plan', () => {
    const stream = new RunStream(['cow_sync', 'cow_reflink']);
    const out = [
      ...stream.relay({ type: 'log', msg: 'hello' }),
      ...stream.relay({ type: 'step_start', name: 'cow_sync' }),
      ...stream.relay({ type: 'step_done', name: 'cow_sync', duration_ms: 1 }),
    ];
    expect(out.map((event) => event.type)).toEqual([
      'log',
      'run_planned',
      'step_start',
      'step_done',
    ]);
    expect(out[1]).toMatchObject({ steps: ['cow_sync', 'cow_reflink'] });
  });

  it('renet`s own plan wins: no fallback follows it', () => {
    const stream = new RunStream(['x']);
    const out = [
      ...stream.relay({ type: 'run_planned', steps: ['a', 'b'] } as WireEvent),
      ...stream.relay({ type: 'step_start', name: 'a' }),
    ];
    expect(out.filter((event) => event.type === 'run_planned')).toHaveLength(1);
    expect(out[0]).toMatchObject({ steps: ['a', 'b'] });
  });

  it('control: with no overlay steps nothing is invented', () => {
    const out = new RunStream().relay({ type: 'step_start', name: 'a' });
    expect(out.map((event) => event.type)).toEqual(['step_start']);
  });
});

describe('the run index folds the new event types', () => {
  it('keeps retries, bytes and the error code on their step', async () => {
    const { index, posted } = recorder();
    const run = index.begin({ principal: PRINCIPAL, runId: 'r1', pathKey: 'backup push' });
    run.observe({ type: 'step_progress', name: 'transfer', bytes_done: 5, bytes_total: 900 });
    run.observe({ type: 'step_retry', name: 'transfer', attempt: 2, max_attempts: 3 });
    run.observe({ type: 'step_retry', name: 'transfer', attempt: 3, max_attempts: 3 });
    run.stepDone({ name: 'transfer', duration_ms: 50, error_code: 'E_NET' });
    run.stepDone({ name: 'verify', duration_ms: 5 });
    await run.end({ state: 'failed', exitCode: 1 });
    const steps = posted.at(-1)?.steps;
    expect(steps?.[0]).toMatchObject({
      name: 'transfer',
      errorCode: 'E_NET',
      retries: 2,
      bytesTotal: 900,
    });
    expect(steps?.[1]).toMatchObject({ name: 'verify' });
  });

  it('keeps only allowlisted run_data, cut to 16 keys, and masks a sensitive one', async () => {
    const keys = Array.from({ length: 20 }, (_, i) => `k${i}`);
    const { index, posted } = recorder();
    const run = index.begin({
      principal: PRINCIPAL,
      runId: 'r2',
      pathKey: 'repo fork',
      dataPolicy: { allow: [...keys, 'secretToken'], sensitive: ['secretToken'] },
    });
    run.observe({ type: 'run_data', key: 'secretToken', value: 'hunter2' });
    for (const key of keys) run.observe({ type: 'run_data', key, value: key });
    run.observe({ type: 'run_data', key: 'unlisted', value: 'x' });
    await run.end({ state: 'succeeded', exitCode: 0 });
    const data = posted.at(-1)?.data ?? {};
    expect(Object.keys(data)).toHaveLength(MAX_RUN_DATA_KEYS);
    expect(JSON.stringify(posted)).not.toContain('hunter2');
    expect(data.secretToken).toBe(MASKED);
    expect(data.unlisted).toBeUndefined();
  });

  it('control: with no data policy no run_data is kept', async () => {
    const { index, posted } = recorder();
    const run = index.begin({ principal: PRINCIPAL, runId: 'r3', pathKey: 'repo fork' });
    run.observe({ type: 'run_data', key: 'ipRange', value: '127.0.0.1' });
    await run.end({ state: 'succeeded', exitCode: 0 });
    expect(posted.every((event) => !('data' in event))).toBe(true);
  });

  it('keeps left_behind within the item bound', async () => {
    const { index, posted } = recorder();
    const run = index.begin({ principal: PRINCIPAL, runId: 'r4', pathKey: 'repo fork' });
    run.observe({
      type: 'left_behind',
      checked: true,
      items: Array.from({ length: MAX_LEFT_BEHIND_ITEMS }, (_, i) => ({ object: `o${i}` })),
      cleanup: 'rdc repo delete x',
    });
    await run.end({ state: 'failed', exitCode: 1 });
    expect(posted.at(-1)?.leftBehind?.items).toHaveLength(MAX_LEFT_BEHIND_ITEMS);
  });

  it('a detached run folds the new events its poll reads', async () => {
    const { index, posted } = recorder();
    const run = index.begin({ principal: PRINCIPAL, runId: 'r5', pathKey: 'backup push' });
    run.job('job-1', 'm1');
    await run.end({ state: 'detached' });
    index.jobEvents('job-1', [
      { type: 'step_progress', name: 'transfer', bytes_total: 7 },
      { type: 'step_done', name: 'transfer', duration_ms: 9 },
    ]);
    await index.endJob('job-1', { state: 'succeeded', exitCode: 0 });
    expect(posted.at(-1)?.steps?.[0]).toMatchObject({ name: 'transfer', bytesTotal: 7 });
  });

  it('progress and end carry data, and no extra event is posted for it', async () => {
    const { index, posted } = recorder();
    const run = index.begin({
      principal: PRINCIPAL,
      runId: 'r6',
      pathKey: 'repo fork',
      dataPolicy: { allow: ['ipRange'] },
    });
    run.observe({ type: 'run_data', key: 'ipRange', value: '127.0.0.0/26' });
    await run.end({ state: 'succeeded', exitCode: 0 });
    expect(posted.map((event) => event.state)).toEqual(['running', 'succeeded']);
    expect(posted[1]?.data).toEqual({ ipRange: '127.0.0.0/26' });
  });

  it('stamps a poll of a job no run remembers, and a terminal poll after its run ended', async () => {
    const { index } = recorder();
    const entries = [
      { line: 0, event: { type: 'step_progress', name: 'a' } as WireEvent },
      { line: 1, event: { type: 'step_progress', name: 'b' } as WireEvent },
    ];
    const unknown = index.stampPolled('job-never', entries);
    expect(unknown.map((e) => e.event.seq)).toEqual([1, 2]);

    // Control: a remembered run keeps stamping past what it streamed, before and after its end.
    const run = index.begin({ principal: PRINCIPAL, runId: 'r7', pathKey: 'backup push' });
    run.stream.stamp({ type: 'run_cancellable', cancellable: true } as WireEvent);
    run.stream.stamp({ type: 'run_cancellable', cancellable: true } as WireEvent);
    run.job('job-7', 'm1');
    await run.end({ state: 'detached' });
    const first = index.stampPolled('job-7', entries);
    expect(first.map((e) => e.event.seq)).toEqual([3, 4]);
    await index.endJob('job-7', { state: 'succeeded', exitCode: 0 });
    const terminal = index.stampPolled('job-7', entries);
    expect(terminal.map((e) => e.event.seq)).toEqual([3, 4]);
  });
});
