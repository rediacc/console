import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import {
  AI_CONSENT_VERSION,
  PRICE_TABLE,
  PRICE_TABLE_VERSION,
} from '../../../../packages/shared/src/ai-credits/index.js';
import { ACCESS, funded, ledger, NOW, opened } from './helpers/credit-core.js';
import { FUTURE, request } from './helpers/credit-requests.js';

vi.mock('cloudflare:workers', () => import('./helpers/cloudflare-workers.js'));

const { CreditLedgerCore, DEFAULT_LIMITS, RESERVATION_TTL_MS } = await import(
  '../credit-ledger.js'
);

/**
 * The ledger decisions of agent/plans/PLAN-console-ai-credits.md D4 to D6 and D9, run over a real
 * SQLite database (the Durable Object's storage is SQLite too). Every core method is synchronous,
 * which is what keeps concurrent reservations from overdrawing: each decides against the balance
 * the one before it left. The Durable Object around them is in credit-ledger-object.test.ts.
 */

describe('reserve refusals', () => {
  it('refuses an org whose plan is not entitled', () => {
    const core = funded();
    core.setEntitled(false);
    expect(core.reserve(request('r1'), NOW, false)).toEqual({
      ok: false,
      code: 'PLAN_NOT_ENTITLED',
    });
  });

  it('refuses a blocked org and a globally paused tier', () => {
    const core = funded();
    core.setBlocked(true);
    expect(core.reserve(request('r1'), NOW, false)).toEqual({ ok: false, code: 'ORG_BLOCKED' });
    core.setBlocked(false);
    expect(core.reserve(request('r1'), NOW, true)).toEqual({ ok: false, code: 'GLOBAL_PAUSED' });
  });

  it.each([
    ['an older text', AI_CONSENT_VERSION - 1],
    ['a text this server does not know yet', AI_CONSENT_VERSION + 1],
    ['nothing', null],
  ])(
    'refuses an org that accepted %s, holds no credit, and goes on once it accepts',
    (_name, consentVersion) => {
      const core = funded();
      const before = core.balance(new Date(NOW).toISOString());
      expect(core.setAccess({ ...ACCESS, consentVersion, asOf: 2 })).toBe(true);
      expect(core.reserve(request('r1'), NOW, false)).toEqual({
        ok: false,
        code: 'CONSENT_REQUIRED',
      });
      expect(core.balance(new Date(NOW).toISOString())).toBe(before);
      core.setAccess({ ...ACCESS, asOf: 3 });
      expect(core.reserve(request('r1'), NOW, false).ok).toBe(true);
    }
  );

  it.each([
    ['no country', null, 'COUNTRY_UNKNOWN'],
    ['an empty one', '', 'COUNTRY_UNKNOWN'],
    ['Russia', 'RU', 'COUNTRY_NOT_SUPPORTED'],
    ['Hong Kong, whose country is not listed', 'HK', 'COUNTRY_NOT_SUPPORTED'],
    ['a code that is none', 'XX', 'COUNTRY_NOT_SUPPORTED'],
  ])('refuses an org with %s, on every model, and holds no credit', (_name, country, code) => {
    const core = funded();
    const before = core.balance(new Date(NOW).toISOString());
    core.setAccess({ ...ACCESS, country, asOf: 2 });
    for (const { model } of PRICE_TABLE) {
      expect(core.reserve(request('r1', { model }), NOW, false)).toEqual({ ok: false, code });
    }
    expect(core.balance(new Date(NOW).toISOString())).toBe(before);
  });

  it('serves an org in a territory of a listed country', () => {
    const core = funded();
    core.setAccess({ ...ACCESS, country: 'PR', asOf: 2 });
    expect(core.reserve(request('r1'), NOW, false).ok).toBe(true);
  });

  it('refuses an org the account server never told about, entitled and funded as it is', () => {
    const db = new DatabaseSync(':memory:');
    const core = new CreditLedgerCore({
      exec: (query, ...bindings) => {
        const rows = db.prepare(query).all(...bindings);
        return { toArray: () => rows };
      },
    });
    core.setEntitled(true);
    core.grant({ id: 'lot1', credits: 100_000, expiresAt: FUTURE, paymentReference: 'pay1' });
    expect(core.reserve(request('r1'), NOW, false)).toEqual({
      ok: false,
      code: 'CONSENT_REQUIRED',
    });
  });

  it('a push read before a withdrawal arrives after it and changes nothing', () => {
    const core = funded();
    core.setAccess({ ...ACCESS, consentVersion: null, asOf: 20 });
    expect(core.setAccess({ ...ACCESS, asOf: 10 })).toBe(false);
    expect(core.reserve(request('r1'), NOW, false)).toMatchObject({ code: 'CONSENT_REQUIRED' });
  });

  it('refuses a model absent from the price table', () => {
    expect(funded().reserve(request('r1', { model: 'x/unknown' }), NOW, false)).toEqual({
      ok: false,
      code: 'MODEL_NOT_ALLOWED',
    });
  });

  it('refuses when the balance is below the worst case', () => {
    const core = funded(1);
    expect(core.reserve(request('r1', { maxTokens: 8000 }), NOW, false)).toMatchObject({
      ok: false,
      code: 'INSUFFICIENT_CREDITS',
    });
  });

  it('refuses past the daily cap', () => {
    const core = funded(100_000, { ...DEFAULT_LIMITS, dailyCreditCap: 1 });
    expect(core.reserve(request('r1', { maxTokens: 8000 }), NOW, false)).toEqual({
      ok: false,
      code: 'DAILY_CAP',
    });
  });

  it('refuses a fourth concurrent stream', () => {
    const core = funded();
    for (const id of ['a', 'b', 'c']) expect(core.reserve(request(id), NOW, false).ok).toBe(true);
    expect(core.reserve(request('d'), NOW, false)).toEqual({ ok: false, code: 'TOO_MANY_STREAMS' });
  });

  it.each(PRICE_TABLE)(
    'ends a conversation on $model at the same cap in credits, and leaves another one alone',
    ({ model, creditsPerMTokIn }) => {
      const core = funded();
      const ask = (id: string, conversationId = 'c1') =>
        core.reserve(request(id, { model, conversationId }), NOW, false);
      const spend = (id: string, credits: number) =>
        core.commit(
          id,
          {
            promptTokens: Math.floor((credits * 1_000_000) / creditsPerMTokIn),
            completionTokens: 0,
          },
          NOW
        );
      expect(ask('r1').ok).toBe(true);
      expect(spend('r1', 547)).toMatchObject({ charged: 547 });
      expect(ask('r2').ok).toBe(true);
      expect(spend('r2', 1)).toMatchObject({ charged: 1 });
      expect(ask('r3')).toEqual({ ok: false, code: 'CONVERSATION_TOKEN_CAP' });
      expect(ask('r4', 'c2').ok).toBe(true);
    }
  );

  it('counts a call still open at its worst case, and refuses one that alone passes the cap', () => {
    const one = funded().reserve(request('r1'), NOW, false);
    const worst = one.ok ? one.credits : 0;
    const limits = { ...DEFAULT_LIMITS, conversationCreditCap: 2 * worst };
    const core = funded(100_000, limits);
    expect(core.reserve(request('r1'), NOW, false).ok).toBe(true);
    expect(core.reserve(request('r2'), NOW, false).ok).toBe(true);
    const ended = { ok: false, code: 'CONVERSATION_TOKEN_CAP' };
    expect(core.reserve(request('r3'), NOW, false)).toEqual(ended);
    expect(funded(100_000, limits).reserve(request('r1', { maxTokens: 8192 }), NOW, false)).toEqual(
      ended
    );
  });

  it('works on a ledger made while the cap was counted in tokens, whose old count no longer ends a chat', () => {
    const { core, db } = opened();
    core.grant({ id: 'lot1', credits: 1000, expiresAt: FUTURE, paymentReference: 'pay1' });
    db.prepare("INSERT INTO conversations (id, tokens, calls) VALUES ('c1', 200000, 3)").all();
    db.prepare(
      `INSERT INTO reservations (id, credits, user_id, conversation_id, model, tier, est_tokens, price_version, created_ms) VALUES ('old', 9, 'u1', 'c1', 'gone/model', 'standard', 24000, 3, ${NOW})`
    ).all();
    expect(core.reserve(request('r1'), NOW, false).ok).toBe(true);
    expect(core.commit('old', { promptTokens: 1, completionTokens: 1 }, NOW)).toMatchObject({
      charged: 9,
    });
  });

  it('refuses past the loop depth of a conversation', () => {
    const core = funded(100_000, { ...DEFAULT_LIMITS, loopDepth: 2 });
    for (const id of ['a', 'b']) {
      expect(core.reserve(request(id), NOW, false).ok).toBe(true);
      core.commit(id, { promptTokens: 1, completionTokens: 1 }, NOW);
    }
    expect(core.reserve(request('c'), NOW, false)).toEqual({ ok: false, code: 'LOOP_DEPTH' });
    expect(core.reserve(request('d', { conversationId: 'other' }), NOW, false).ok).toBe(true);
  });

  it('holds an answer on Standard to 2048 tokens, in the reservation too', () => {
    const standard = PRICE_TABLE.find((row) => row.tier === 'standard');
    if (!standard) throw new Error('no standard row');
    const ask = request('r1', { model: standard.model, maxTokens: 8192 });
    expect(funded().reserve(ask, NOW, false)).toMatchObject({
      maxTokens: 2048,
      credits: Math.ceil(
        (1579 * standard.creditsPerMTokIn + 2048 * standard.creditsPerMTokOut) / 1_000_000
      ),
    });
  });

  it('clamps max_tokens to the cap of the model', () => {
    const answer = funded().reserve(request('r1', { maxTokens: 50_000 }), NOW, false);
    expect(answer.ok && answer.maxTokens).toBe(4096);
  });
});

describe('commit', () => {
  it('charges the reported usage and frees the rest of the reservation', () => {
    const core = funded(10_000);
    const reserved = core.reserve(request('r1'), NOW, false);
    expect(reserved.ok).toBe(true);
    if (!reserved.ok) return;
    expect(core.balance(new Date(NOW).toISOString())).toBe(10_000 - reserved.credits);
    const done = core.commit('r1', { promptTokens: 100, completionTokens: 10 }, NOW);
    expect(done.ok && done.charged).toBeLessThan(reserved.credits);
    expect(done.ok && done.balance).toBe(10_000 - (done.ok ? done.charged : 0));
    expect(done.ok && done.history).toMatchObject({
      kind: 'commit',
      reservationId: 'r1',
      inputTokens: 100,
    });
  });

  it('commits a reservation without usage in full, and only once', () => {
    const core = funded(10_000);
    const reserved = core.reserve(request('r1'), NOW, false);
    const done = core.commit('r1', undefined, NOW);
    expect(done.ok && done.charged).toBe(reserved.ok ? reserved.credits : -1);
    expect(core.commit('r1', undefined, NOW)).toEqual({ ok: false, code: 'RESERVATION_UNKNOWN' });
  });

  it('consumes the lot that expires first, and never drives a balance below zero', () => {
    const core = ledger();
    core.grant({
      id: 'late',
      credits: 50,
      expiresAt: '2028-01-01T00:00:00.000Z',
      paymentReference: 'p2',
    });
    core.grant({
      id: 'soon',
      credits: 50,
      expiresAt: '2027-01-01T00:00:00.000Z',
      paymentReference: 'p1',
    });
    expect(core.reserve(request('r1', { bodyBytes: 3, maxTokens: 1 }), NOW, false).ok).toBe(true);
    const first = core.commit('r1', { promptTokens: 1_000_000, completionTokens: 100_000 }, NOW);
    expect(first.ok && first.history.lotId).toBe('soon');
    expect(first.ok && first.charged).toBe(100);
    expect(first.ok && first.balance).toBe(0);
  });

  it('counts an expired lot as no balance', () => {
    const core = ledger();
    core.grant({
      id: 'old',
      credits: 10_000,
      expiresAt: '2026-11-01T00:00:00.000Z',
      paymentReference: 'p',
    });
    expect(core.reserve(request('r1'), NOW, false)).toMatchObject({
      ok: false,
      code: 'INSUFFICIENT_CREDITS',
    });
  });
});

describe('the 10-minute alarm', () => {
  it('commits a stale reservation in full and leaves a fresh one', () => {
    const core = funded(10_000);
    core.reserve(request('old'), NOW, false);
    core.reserve(request('fresh'), NOW + RESERVATION_TTL_MS - 1000, false);
    expect(core.nextExpiryMs()).toBe(NOW + RESERVATION_TTL_MS);
    const rows = core.expireReservations(NOW + RESERVATION_TTL_MS);
    expect(rows.map((row) => row.reservationId)).toEqual(['old']);
    expect(core.nextExpiryMs()).toBe(NOW + 2 * RESERVATION_TTL_MS - 1000);
  });
});

describe('reservations decided one after another', () => {
  it('never overdraw the balance when many are asked for in a row', () => {
    const core = funded(100, { ...DEFAULT_LIMITS, maxStreams: 100 });
    const one = core.reserve(request('probe'), NOW, false);
    expect(one.ok).toBe(true);
    if (!one.ok) return;
    core.release('probe');
    const attempts = Array.from({ length: 50 }, (_, i) =>
      core.reserve(request(`r${i}`, { conversationId: `c${i}` }), NOW, false)
    );
    const granted = attempts.filter((a) => a.ok).length;
    expect(granted).toBe(Math.floor(100 / one.credits));
    expect(granted).toBeLessThan(50);
    expect(core.balance(new Date(NOW).toISOString())).toBe(100 - granted * one.credits);
    expect(
      attempts.filter((a) => !a.ok).every((a) => !a.ok && a.code === 'INSUFFICIENT_CREDITS')
    ).toBe(true);
  });
});

describe('refund', () => {
  it('returns only the unused part of an unexpired lot and refuses an expired one', () => {
    const core = funded(1_000);
    core.reserve(request('r1', { bodyBytes: 3, maxTokens: 1 }), NOW, false);
    core.commit('r1', { promptTokens: 100_000, completionTokens: 0 }, NOW);
    const used = 1_000 - core.balance(new Date(NOW).toISOString());
    expect(core.refundLot('lot1', new Date(NOW).toISOString())).toBe(1_000 - used);
    expect(core.balance(new Date(NOW).toISOString())).toBe(0);
    expect(core.refundLot('unknown', new Date(NOW).toISOString())).toBeNull();
    expect(funded(1_000).refundLot('lot1', '2030-01-01T00:00:00.000Z')).toBeNull();
  });

  it('answers a repeated refund with what the first one took, also once the lot has expired', () => {
    const core = funded(1_000);
    const nowIso = new Date(NOW).toISOString();
    expect(core.refundLot('lot1', nowIso)).toBe(1_000);
    expect(core.refundLot('lot1', nowIso)).toBe(1_000);
    expect(core.refundLot('lot1', '2030-01-01T00:00:00.000Z')).toBe(1_000);
    // A lot with nothing left was not refunded: a later correction can still be.
    const spent = funded(1_000);
    spent.reserve(request('r1', { bodyBytes: 3, maxTokens: 1 }), NOW, false);
    spent.commit('r1', { promptTokens: 50_000_000, completionTokens: 0 }, NOW);
    expect(spent.refundLot('lot1', nowIso)).toBe(0);
    spent.adjustLot('lot1', 40, nowIso, 'r1');
    expect(spent.refundLot('lot1', nowIso)).toBe(40);
  });

  it('a correction after the refund stays with the org and is neither refunded twice nor lost', () => {
    const core = funded(1_000);
    const nowIso = new Date(NOW).toISOString();
    core.refundLot('lot1', nowIso);
    expect(core.adjustLot('lot1', 25, nowIso, 'res-a')).toBe(25);
    expect(core.refundLot('lot1', nowIso)).toBe(1_000);
    expect(core.balance(nowIso)).toBe(25);
  });
});

describe('reconcile adjustments', () => {
  const nowIso = new Date(NOW).toISOString();
  const AFTER_EXPIRY = '2028-01-01T00:00:00.000Z';

  it('adjustLot adds credit back to an unexpired lot and reports the amount applied', () => {
    const core = funded(1_000);
    expect(core.adjustLot('lot1', 250, nowIso, 'r1')).toBe(250);
    expect(core.balance(nowIso)).toBe(1_250);
  });

  it('adjustLot adjusts a reservation once and answers a repeated call with what it applied', () => {
    const core = funded(1_000);
    expect(core.adjustLot('lot1', 250, nowIso, 'res-a')).toBe(250);
    // The repeat may come after the lot expired, or name another amount.
    expect(core.adjustLot('lot1', 250, nowIso, 'res-a')).toBe(250);
    expect(core.adjustLot('lot1', 9, AFTER_EXPIRY, 'res-a')).toBe(250);
    expect(core.balance(nowIso)).toBe(1_250);
    // Another reservation has its own, and one that applied nothing can still be adjusted.
    expect(core.adjustLot('lot1', 5, AFTER_EXPIRY, 'res-b')).toBe(0);
    expect(core.adjustLot('lot1', 5, nowIso, 'res-b')).toBe(5);
    expect(core.balance(nowIso)).toBe(1_255);
  });

  it('adjustLot refuses a call that names no reservation, which would share one answer with every other', () => {
    const core = funded(1_000);
    expect(() => core.adjustLot('lot1', 5, nowIso, '')).toThrow(/reservation/);
    expect(core.balance(nowIso)).toBe(1_000);
  });

  it('adjustLot applies nothing to an unknown or expired lot or to a bad amount', () => {
    const core = funded(1_000);
    expect(core.adjustLot('nope', 5, nowIso, 'r2')).toBe(0);
    expect(core.adjustLot('lot1', 5, AFTER_EXPIRY, 'r3')).toBe(0);
    expect(core.adjustLot('lot1', 0, nowIso, 'r4')).toBe(0);
    expect(core.adjustLot('lot1', -3, nowIso, 'r5')).toBe(0);
    expect(core.adjustLot('lot1', 1.5, nowIso, 'r6')).toBe(0);
    expect(core.balance(nowIso)).toBe(1_000);
  });

  it('lapseLot zeroes an expired lot, returns what it held, and finds nothing the second time', () => {
    const core = funded(1_000);
    expect(core.lapseLot('lot1', AFTER_EXPIRY)).toBe(1_000);
    expect(core.lapseLot('lot1', AFTER_EXPIRY)).toBe(0);
    expect(core.balance(nowIso)).toBe(0);
  });

  it('lapseLot leaves an unexpired or unknown lot alone', () => {
    const core = funded(1_000);
    expect(core.lapseLot('lot1', nowIso)).toBe(0);
    expect(core.lapseLot('nope', AFTER_EXPIRY)).toBe(0);
    expect(core.balance(nowIso)).toBe(1_000);
  });
});

describe('grant', () => {
  it('a repeated id changes nothing, so a retried grant never doubles', () => {
    const core = funded(1_000);
    core.grant({ id: 'lot1', credits: 1_000, expiresAt: FUTURE, paymentReference: 'pay1' });
    expect(core.balance(new Date(NOW).toISOString())).toBe(1_000);
  });

  it('refuses a credit count that is not a whole number of at least 1', () => {
    const core = ledger();
    for (const credits of [0, -5, 1.5, Number.NaN]) {
      expect(() =>
        core.grant({ id: 'bad', credits, expiresAt: FUTURE, paymentReference: 'p' })
      ).toThrow(RangeError);
    }
    expect(core.balance(new Date(NOW).toISOString())).toBe(0);
  });

  it('stores the expiry in toISOString form, so a value without milliseconds is not read as unexpired', () => {
    const core = ledger();
    // 09:59:59.500 + a same-second expiry '10:00:00Z' sorts AFTER now (10:00:00.000Z) as a raw string, though it is not later.
    core.grant({
      id: 'edge',
      credits: 500,
      expiresAt: '2026-11-25T10:00:00Z',
      paymentReference: 'p',
    });
    expect(core.balance(new Date(NOW).toISOString())).toBe(0);
    expect(core.balance(new Date(NOW - 1000).toISOString())).toBe(500);
  });

  it('rewrites a lot stored with a raw expiry when the ledger opens', () => {
    const sqlite = new DatabaseSync(':memory:');
    const sql = {
      exec: (query: string, ...bindings: unknown[]) => {
        const rows = sqlite.prepare(query).all(...bindings);
        return { toArray: () => rows };
      },
    };
    const first = new CreditLedgerCore(sql);
    sql.exec(
      "INSERT INTO lots (id, credits_granted, credits_remaining, expires_at, payment_reference) VALUES ('old', 500, 500, '2026-11-25T10:00:00Z', 'p')"
    );
    expect(first.balance(new Date(NOW).toISOString())).toBe(500);
    const reopened = new CreditLedgerCore(sql);
    expect(reopened.balance(new Date(NOW).toISOString())).toBe(0);
    // Control: a lot already in the milliseconds form is left as it was.
    sql.exec(
      "INSERT INTO lots (id, credits_granted, credits_remaining, expires_at, payment_reference) VALUES ('ok', 7, 7, '2099-01-01T00:00:00.000Z', 'p')"
    );
    new CreditLedgerCore(sql);
    expect(sql.exec("SELECT expires_at e FROM lots WHERE id='ok'").toArray()).toEqual([
      { e: '2099-01-01T00:00:00.000Z' },
    ]);
  });

  it('refuses an expiry that is not a timestamp', () => {
    expect(() =>
      ledger().grant({ id: 'x', credits: 5, expiresAt: 'soon', paymentReference: 'p' })
    ).toThrow(RangeError);
  });
});

describe('commit with reported usage that is not whole and non-negative', () => {
  it('charges the whole reservation instead of a negative amount', () => {
    const core = funded(10_000);
    const reserved = core.reserve(request('r1'), NOW, false);
    const done = core.commit('r1', { promptTokens: -1_000_000, completionTokens: 5 }, NOW);
    expect(reserved.ok && done.ok && done.charged).toBe(reserved.ok ? reserved.credits : -1);
    expect(done.ok && done.history.credits).toBeLessThan(0);
    expect(core.balance(new Date(NOW).toISOString())).toBe(
      10_000 - (reserved.ok ? reserved.credits : 0)
    );
  });

  it('control: honest usage is still charged by what was used', () => {
    const core = funded(10_000);
    core.reserve(request('r1'), NOW, false);
    const done = core.commit('r1', { promptTokens: 10, completionTokens: 10 }, NOW);
    expect(done.ok && done.history.inputTokens).toBe(10);
  });

  it('charges a fractional cache count as no report, in full', () => {
    const core = funded(10_000);
    const reserved = core.reserve(request('r1'), NOW, false);
    const done = core.commit(
      'r1',
      { promptTokens: 10, completionTokens: 10, cacheReadTokens: 0.5 },
      NOW
    );
    expect(reserved.ok && done.ok && done.charged).toBe(reserved.ok ? reserved.credits : -1);
  });
});

describe('commit with prompt cache counts', () => {
  it('charges cache reads below and cache writes at their own row rates', () => {
    const cachedModel = PRICE_TABLE.find(
      (r) =>
        r.creditsPerMTokCacheRead < r.creditsPerMTokIn &&
        r.creditsPerMTokCacheWrite > r.creditsPerMTokIn
    );
    if (!cachedModel) throw new Error('no price row with a cheaper cache read and a dearer write');
    const usage = { promptTokens: 10_000, completionTokens: 0 };
    const charge = (extra: Record<string, number>) => {
      const core = funded(1_000_000);
      const reserved = core.reserve(
        request('r1', { bodyBytes: 30_000, model: cachedModel.model }),
        NOW,
        false
      );
      if (!reserved.ok) throw new Error(`reserve refused: ${reserved.code}`);
      const done = core.commit('r1', { ...usage, ...extra }, NOW);
      return done.ok ? done.charged : -1;
    };
    const uncached = charge({});
    const read = charge({ cacheReadTokens: 10_000 });
    expect(read).toBeGreaterThan(0);
    expect(read).toBeLessThan(uncached);
    expect(charge({ cacheWriteTokens: 10_000 })).toBeGreaterThan(uncached);
  });
});

describe('a premium call on Sonnet 5.6', () => {
  const premium = { model: 'anthropic/claude-sonnet-5.6', bodyBytes: 30_000, maxTokens: 8192 };
  // The estimated input tokens at the cache write rate, and the whole output cap.
  const RESERVED = Math.ceil((Math.ceil(30_000 / 1.9) * 3425 + 4096 * 13_700) / 1_000_000);

  it('reserves the whole output cap, thinking included, and books the usage reported', () => {
    const core = funded(1000);
    expect(core.reserve(request('r1', premium), NOW, false)).toMatchObject({
      ok: true,
      credits: RESERVED,
      priceVersion: PRICE_TABLE_VERSION,
    });
    // The provider counts thinking in the completion tokens, so 6,000 of these may be thinking.
    const done = core.commit(
      'r1',
      { promptTokens: 9000, completionTokens: 7000, cacheReadTokens: 6000, cacheWriteTokens: 2000 },
      NOW
    );
    const booked = Math.ceil((1000 * 2740 + 6000 * 137 + 2000 * 3425 + 7000 * 13_700) / 1_000_000);
    expect(done).toMatchObject({
      ok: true,
      charged: booked,
      balance: 1000 - booked,
      history: {
        inputTokens: 9000,
        outputTokens: 7000,
        priceVersion: PRICE_TABLE_VERSION,
        tier: 'premium',
      },
    });
  });

  it('refuses a balance one credit short of the worst case, and takes the exact amount', () => {
    expect(funded(RESERVED - 1).reserve(request('r1', premium), NOW, false)).toMatchObject({
      ok: false,
      code: 'INSUFFICIENT_CREDITS',
    });
    expect(funded(RESERVED).reserve(request('r1', premium), NOW, false)).toMatchObject({
      ok: true,
    });
  });

  it('charges nothing for a declined call, and still counts it against the loop depth', () => {
    const core = funded(1000, { ...DEFAULT_LIMITS, loopDepth: 1 });
    core.reserve(request('r1', premium), NOW, false);
    expect(core.commit('r1', { promptTokens: 0, completionTokens: 0 }, NOW)).toMatchObject({
      charged: 0,
      balance: 1000,
    });
    expect(core.reserve(request('r2', premium), NOW, false)).toEqual({
      ok: false,
      code: 'LOOP_DEPTH',
    });
  });
});
