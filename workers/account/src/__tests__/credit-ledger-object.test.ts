import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { AI_CONSENT_VERSION } from '../../../../packages/shared/src/ai-credits/index.js';
import { FUTURE, request } from './helpers/credit-requests.js';

vi.mock('cloudflare:workers', () => import('./helpers/cloudflare-workers.js'));

const { CreditLedger, HISTORY_RETRY_MS } = await import('../credit-ledger.js');

/**
 * The Durable Object around the ledger decisions of credit-ledger.test.ts: the pause read from D1, reserve calls in flight at once, and the history row of a charge with its retry.
 */

/** The Durable Object class over real SQLite storage and a scripted D1, as the Worker runs it. */
function durableObject(
  db: { first: () => unknown; run: (args: unknown[]) => unknown },
  vars: { REDIACC_AI?: unknown } = { REDIACC_AI: 'on' }
) {
  const sqlite = new DatabaseSync(':memory:');
  let alarm: number | null = null;
  const ctx = {
    id: { name: 'org1' },
    storage: {
      sql: {
        exec: (query: string, ...bindings: unknown[]) => {
          const rows = sqlite.prepare(query).all(...bindings);
          return { toArray: () => rows };
        },
      },
      getAlarm: () => Promise.resolve(alarm),
      setAlarm: (at: number) => {
        alarm = at;
        return Promise.resolve();
      },
    },
  };
  const inserted: unknown[][] = [];
  const env = {
    ...vars,
    DB: {
      prepare: () => ({
        first: () => Promise.resolve(db.first()),
        bind: (...args: unknown[]) => ({
          run: () => {
            inserted.push(args);
            db.run(args);
            return Promise.resolve();
          },
        }),
      }),
    },
  };
  const object = new CreditLedger(ctx as never, env as never);
  object.setEntitled(true);
  object.setAccess({ consentVersion: AI_CONSENT_VERSION, country: 'DE', asOf: 1 });
  object.grant({ id: 'lot1', credits: 100_000, expiresAt: FUTURE, paymentReference: 'pay1' });
  return { object, inserted, alarm: () => alarm };
}

describe('the pause read fails closed', () => {
  it('refuses every reserve with GLOBAL_PAUSED when the D1 read fails', async () => {
    const { object } = durableObject({
      first: () => {
        throw new Error('D1 is down');
      },
      run: () => undefined,
    });
    expect(await object.reserve(request('r1'))).toEqual({ ok: false, code: 'GLOBAL_PAUSED' });
  });

  it('control: an unpaused control row lets the reserve through', async () => {
    const { object } = durableObject({ first: () => ({ p: null }), run: () => undefined });
    expect((await object.reserve(request('r1'))).ok).toBe(true);
  });
});

describe('the switch of this server', () => {
  const db = { first: () => ({ p: null }), run: () => undefined };

  it.each([
    ['missing', {}],
    ['empty', { REDIACC_AI: '' }],
    ['off', { REDIACC_AI: 'off' }],
    ['misspelled', { REDIACC_AI: 'On ' }],
    ['a boolean', { REDIACC_AI: true }],
  ])('refuses every reserve and holds no credit while it is %s', async (_name, vars) => {
    const { object, alarm } = durableObject(db, vars);
    const before = object.balance();
    expect(await object.reserve(request('r1'))).toEqual({ ok: false, code: 'SWITCHED_OFF' });
    expect(object.balance()).toBe(before);
    expect(alarm()).toBeNull();
  });

  it('takes grants while it is off', () => {
    expect(durableObject(db, {}).object.balance()).toBe(100_000);
  });

  it("leaves root's pause in force while it is on", async () => {
    const { object } = durableObject({ ...db, first: () => ({ p: '2026-12-24T00:00:00.000Z' }) });
    expect(await object.reserve(request('r1'))).toEqual({ ok: false, code: 'GLOBAL_PAUSED' });
  });
});

describe('reservations that interleave at the Durable Object boundary', () => {
  it('never overdraw when many reserve calls are in flight at once', async () => {
    const { object } = durableObject({ first: () => ({ p: null }), run: () => undefined });
    const one = await object.reserve(request('probe'));
    if (!one.ok) throw new Error('probe refused');
    object.release('probe');
    // Fund for exactly two reservations, then ask for ten at once (stream limit 3 is above two).
    const fresh = durableObject({ first: () => ({ p: null }), run: () => undefined });
    const small = fresh.object;
    small.refundLot('lot1');
    small.grant({
      id: 'lot2',
      credits: one.credits * 2 + 1,
      expiresAt: FUTURE,
      paymentReference: 'p2',
    });
    const answers = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        small.reserve(request(`r${i}`, { conversationId: `c${i}` }))
      )
    );
    expect(answers.filter((a) => a.ok)).toHaveLength(2);
    expect(small.balance()).toBe(1);
  });
});

describe('the history row of a charge', () => {
  it.each([
    ['counted', 'counted'],
    ['capped', 'capped'],
    ['broken', 'broken'],
    ['broken-capped', 'broken-capped'],
    [undefined, null],
    ['free', null],
  ])(
    'says how a call was booked that ended before its final counts (%s)',
    async (stopped, written) => {
      const { object, inserted } = durableObject({
        first: () => ({ p: null }),
        run: () => undefined,
      });
      await object.reserve(request('r1'));
      const usage = { promptTokens: 40, completionTokens: 100, ...(stopped ? { stopped } : {}) };
      await object.commit('org-a', 'r1', usage as never);
      expect(inserted).toHaveLength(1);
      expect(inserted[0]?.at(-1)).toBe(written);
    }
  );

  it('survives a failed D1 write and is written once by the retry', async () => {
    const d1 = { failing: true as boolean };
    const { object, inserted, alarm } = durableObject({
      first: () => ({ p: null }),
      run: () => {
        if (d1.failing) throw new Error('D1 write failed');
      },
    });
    const first = await object.reserve(request('r1'));
    expect(first.ok).toBe(true);
    const done = await object.commit('org1', 'r1');
    // The charge stands and the answer is ok; the failed row is kept and a retry is armed.
    expect(done.ok).toBe(true);
    expect(inserted).toHaveLength(1);
    expect(alarm()).not.toBeNull();
    expect((alarm() ?? 0) - Date.now()).toBeLessThanOrEqual(HISTORY_RETRY_MS);

    d1.failing = false;
    await object.alarm();
    expect(inserted).toHaveLength(2);
    // The retry carries the id of the first attempt, so a write that had landed unseen is not doubled.
    expect(inserted[1]?.[0]).toBe(inserted[0]?.[0]);
    // Nothing is left to retry.
    await object.alarm();
    expect(inserted).toHaveLength(2);
  });

  it('a row D1 rejects for good does not hold the rows behind it', async () => {
    const d1 = { failing: true as boolean, poison: 'r1' };
    const { object, inserted } = durableObject({
      first: () => ({ p: null }),
      run: (args) => {
        if (d1.failing || args[5] === d1.poison) throw new Error('D1 write failed');
      },
    });
    for (const id of ['r1', 'r2']) {
      expect((await object.reserve(request(id))).ok).toBe(true);
      await object.commit('org1', id);
    }
    d1.failing = false;
    inserted.length = 0;
    await object.alarm();
    // r1 fails again, r2 behind it still lands.
    expect(inserted.map((a) => a[5])).toEqual(['r1', 'r2']);
    // The poisoned row is retried, behind the rest, and nothing else is left.
    inserted.length = 0;
    await object.alarm();
    expect(inserted.map((a) => a[5])).toEqual(['r1']);
  });

  it('control: a write that succeeds leaves nothing queued and no retry armed', async () => {
    const { object, inserted, alarm } = durableObject({
      first: () => ({ p: null }),
      run: () => undefined,
    });
    await object.reserve(request('r1'));
    await object.commit('org1', 'r1');
    expect(inserted).toHaveLength(1);
    await object.alarm();
    expect(inserted).toHaveLength(1);
    // Only the reservation's own 10-minute alarm stands, not a retry.
    expect((alarm() ?? 0) - Date.now()).toBeGreaterThan(HISTORY_RETRY_MS);
  });
});
