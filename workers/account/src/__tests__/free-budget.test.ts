import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  WorkerEntrypoint: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
  DurableObject: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
}));

const { FreeBudgetCore, FreeBudgetGate, DAY_SECONDS, SLICE_SECONDS, freeBudgetStub } = await import(
  '../free-budget.js'
);

/** The free daily budget of PLAN-sma-executor-cost.md Design 5, run over a real SQLite database with an injected clock. */

const T0 = Date.parse('2026-12-06T10:00:00.000Z');
const KEY = 'a'.repeat(64);

function budget() {
  const db = new DatabaseSync(':memory:');
  return new FreeBudgetCore({
    exec: (query, ...bindings) => {
      const rows = db.prepare(query).all(...(bindings as never[]));
      return { toArray: () => rows };
    },
  });
}

describe('FreeBudgetCore', () => {
  it('hands out a 60 s slice and reports the used and remaining seconds', () => {
    const core = budget();
    expect(core.slice('org-a', T0)).toMatchObject({
      grantedSeconds: SLICE_SECONDS,
      usedSeconds: 0,
      remainingSeconds: DAY_SECONDS,
    });
    expect(core.report('org-a', 25, T0)).toMatchObject({
      chargedSeconds: 25,
      usedSeconds: 25,
      remainingSeconds: DAY_SECONDS - 25,
      clamped: false,
    });
  });

  it('refuses a report for an org that was never given a slice', () => {
    const core = budget();
    core.slice('org-a', T0);
    expect(core.report('org-b', 10, T0)).toEqual({ refused: 'no-slice' });
    expect(core.usage(T0).usedSeconds).toBe(0);
  });

  it('refuses a negative or fractional report', () => {
    const core = budget();
    core.slice('org-a', T0);
    expect(core.report('org-a', -5, T0)).toEqual({ refused: 'bad-seconds' });
    expect(core.report('org-a', 1.5, T0)).toEqual({ refused: 'bad-seconds' });
  });

  it('clamps a report larger than the open slice and logs it', () => {
    const core = budget();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    core.slice('org-a', T0);
    const answer = core.report('org-a', 500, T0);
    expect(answer).toMatchObject({ chargedSeconds: SLICE_SECONDS, clamped: true });
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('draws two orgs of one customer from one total', () => {
    const core = budget();
    for (let i = 0; i < 20; i++) {
      for (const org of ['org-a', 'org-b']) {
        const slice = core.slice(org, T0);
        if ('grantedSeconds' in slice && slice.grantedSeconds > 0) {
          core.report(org, slice.grantedSeconds, T0);
        }
      }
    }
    expect(core.usage(T0)).toMatchObject({ usedSeconds: DAY_SECONDS, remainingSeconds: 0 });
    expect(core.slice('org-a', T0)).toMatchObject({ grantedSeconds: 0, remainingSeconds: 0 });
    expect(core.slice('org-b', T0)).toMatchObject({ grantedSeconds: 0 });
  });

  it('keeps an overdraft within one slice per awake container', () => {
    const core = budget();
    const orgs = ['org-a', 'org-b', 'org-c'];
    for (const org of orgs) core.slice(org, T0);
    let charged = 0;
    for (const org of orgs) {
      const answer = core.report(org, 10_000, T0);
      if ('chargedSeconds' in answer) charged += answer.chargedSeconds;
    }
    expect(charged).toBeLessThanOrEqual(orgs.length * SLICE_SECONDS);
    expect(core.usage(T0).usedSeconds).toBe(charged);
    expect(core.usage(T0).usedSeconds).toBeLessThanOrEqual(DAY_SECONDS);
  });

  it('returns the unused part of a slice on a final report', () => {
    const core = budget();
    core.slice('org-a', T0);
    core.report('org-a', 12, T0, true);
    expect(core.report('org-a', 1, T0)).toEqual({ refused: 'no-slice' });
    expect(core.slice('org-b', T0)).toMatchObject({ grantedSeconds: SLICE_SECONDS });
    expect(core.usage(T0).usedSeconds).toBe(12);
  });

  it('starts a fresh row at midnight UTC', () => {
    const core = budget();
    const lateEvening = Date.parse('2026-12-06T23:59:30.000Z');
    for (let i = 0; i < 20; i++) {
      const slice = core.slice('org-a', lateEvening);
      if ('grantedSeconds' in slice && slice.grantedSeconds > 0) {
        core.report('org-a', slice.grantedSeconds, lateEvening);
      }
    }
    expect(core.usage(lateEvening).remainingSeconds).toBe(0);
    const morning = Date.parse('2026-12-07T00:00:01.000Z');
    expect(core.usage(morning)).toMatchObject({
      usedSeconds: 0,
      remainingSeconds: DAY_SECONDS,
      resetAt: '2026-12-08T00:00:00.000Z',
    });
    expect(core.slice('org-a', morning)).toMatchObject({ grantedSeconds: SLICE_SECONDS });
  });

  it('charges a slice open across midnight to the day it was granted in', () => {
    const core = budget();
    core.slice('org-a', Date.parse('2026-12-06T23:59:50.000Z'));
    const next = Date.parse('2026-12-07T00:00:10.000Z');
    core.report('org-a', 20, next);
    expect(core.usage(Date.parse('2026-12-06T23:59:59.000Z')).usedSeconds).toBe(20);
    expect(core.usage(next).usedSeconds).toBe(0);
  });
});

describe('FreeBudgetGate', () => {
  it('refuses a key that is not the 64 hex characters of the issuer HMAC without touching the namespace', async () => {
    const get = vi.fn();
    const env = { FREE_BUDGET: { get, idFromName: vi.fn() } };
    const gate = new FreeBudgetGate({} as never, env as never);
    expect(await gate.slice('someone@example.com', 'org-a')).toEqual({ refused: 'bad-key' });
    expect(await gate.report('short', 'org-a', 5)).toEqual({ refused: 'bad-key' });
    expect(get).not.toHaveBeenCalled();
    expect(freeBudgetStub(env as never, KEY)).not.toBeNull();
  });

  it('exposes no fetch handler', () => {
    expect((FreeBudgetGate.prototype as unknown as { fetch?: unknown }).fetch).toBeUndefined();
  });
});
