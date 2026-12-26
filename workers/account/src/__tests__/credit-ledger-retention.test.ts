import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FORGET_AFTER_MS } from '../credit-ledger-retention.js';
import type { HistoryRow } from '../credit-ledger-types.js';
import { ACCESS, NOW, opened } from './helpers/credit-core.js';
import { request } from './helpers/credit-requests.js';

vi.mock('cloudflare:workers', () => import('./helpers/cloudflare-workers.js'));

const { CreditLedger, DEFAULT_LIMITS, RESERVATION_TTL_MS } = await import('../credit-ledger.js');

/** What names a conversation or a person leaves the ledger 400 days after its last use, and nothing else does. */

const DAY = 86_400_000;
const LATE = '2099-01-01T00:00:00.000Z';
const USAGE = { promptTokens: 100, completionTokens: 10 };
const lot = (id = 'lot1') => ({
  id,
  credits: 100_000,
  expiresAt: LATE,
  paymentReference: 'pay',
});

type Db = ReturnType<typeof opened>['db'];
const count = (db: Db, table: string) =>
  Number(db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).all()[0]?.c);
/** Whether `name` stands anywhere in the database. */
const mentions = (db: Db, name: string) =>
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
    .some((t) => JSON.stringify(db.prepare(`SELECT * FROM ${t.name}`).all()).includes(name));

function used() {
  const made = opened({ ...DEFAULT_LIMITS, declinedCalls: 1 });
  made.core.grant(lot());
  const call = (id: string, conversationId: string, at: number, declined = false) => {
    const answer = made.core.reserve(request(id, { conversationId }), at, false);
    if (answer.ok) made.core.commit(id, { ...USAGE, ...(declined && { declined }) }, at);
    return answer;
  };
  return { ...made, call };
}

describe('a conversation in the ledger', () => {
  it('is gone from every table 400 days after its last call, and not before', () => {
    const { core, db, call } = used();
    call('r1', 'old', NOW);
    call('r2', 'old', NOW + DAY, true);
    call('r3', 'young', NOW + 2 * DAY);
    const balance = core.balance(new Date(NOW).toISOString());
    core.forget(NOW + DAY + FORGET_AFTER_MS - 1);
    expect(mentions(db, 'old')).toBe(true);
    // Still over: it ended after a declined call, and nothing of that was lost.
    expect(call('r4', 'old', NOW + DAY + FORGET_AFTER_MS - 1)).toMatchObject({
      code: 'DECLINED_CALLS',
    });
    core.forget(NOW + DAY + FORGET_AFTER_MS);
    expect(mentions(db, 'old')).toBe(false);
    expect(mentions(db, 'young')).toBe(true);
    expect([count(db, 'lots'), core.balance(new Date(NOW).toISOString())]).toEqual([1, balance]);
  });

  it('whose only call never reached a provider goes like any other', () => {
    const { core, db } = used();
    core.forget(NOW);
    core.reserve(request('r1', { conversationId: 'let-go' }), NOW + 1, false);
    core.release('r1');
    core.forget(NOW + FORGET_AFTER_MS);
    expect(mentions(db, 'let-go')).toBe(true);
    core.forget(NOW + 1 + FORGET_AFTER_MS);
    expect(mentions(db, 'let-go')).toBe(false);
  });

  it('with an open call is in use, whatever its time says', () => {
    const { core, db } = used();
    core.reserve(request('r1', { conversationId: 'open' }), NOW, false);
    core.forget(NOW + FORGET_AFTER_MS);
    expect(count(db, 'conversations')).toBe(1);
    core.commit('r1', USAGE, NOW + FORGET_AFTER_MS);
    core.forget(NOW + FORGET_AFTER_MS);
    expect(mentions(db, 'open')).toBe(true);
  });

  it('from before the times were kept is counted from the day the ledger first looks', () => {
    const { core, db, call } = used();
    for (const id of ['a', 'b']) call(id, `c-${id}`, NOW, true);
    core.adjustLot('lot1', 5, new Date(NOW).toISOString(), 'a');
    db.prepare('DROP TABLE last_use').all();
    db.prepare("DELETE FROM meta WHERE key = 'adopted_on'").all();
    const { core: later } = opened(DEFAULT_LIMITS, db);
    const first = NOW + 100 * DAY;
    later.forget(first);
    later.forget(first + FORGET_AFTER_MS - 1);
    expect([count(db, 'conversations'), count(db, 'declines'), count(db, 'last_use')]).toEqual([
      2, 2, 3,
    ]);
    later.forget(first + FORGET_AFTER_MS);
    for (const table of ['conversations', 'conversation_costs', 'declines', 'last_use']) {
      expect(count(db, table), table).toBe(0);
    }
    expect(mentions(db, 'adjusted:a')).toBe(false);
  });
});

describe('the memory of corrections and refunds', () => {
  it('answers a repeated correction for 400 days, and a repeated refund for ever', () => {
    const { core, db, call } = used();
    core.grant(lot('lot2'));
    call('r1', 'c', NOW);
    const at = (ms: number) => new Date(ms).toISOString();
    expect(core.adjustLot('lot1', 5, at(NOW), 'r1')).toBe(5);
    expect(core.refundLot('lot2', at(NOW))).toBe(100_000);
    core.forget(NOW + FORGET_AFTER_MS - 1);
    expect(core.adjustLot('lot1', 5, at(NOW + FORGET_AFTER_MS - 1), 'r1')).toBe(5);
    core.forget(NOW + FORGET_AFTER_MS);
    expect(mentions(db, 'adjusted:r1')).toBe(false);
    core.forget(NOW + 10 * FORGET_AFTER_MS);
    expect(core.refundLot('lot2', at(NOW + 10 * FORGET_AFTER_MS))).toBe(100_000);
  });
});

describe('a charge D1 never took', () => {
  it('keeps its amounts and loses the person and the conversation', () => {
    const { core, db, call } = used();
    const row = (createdAt: number): HistoryRow => ({
      kind: 'commit',
      credits: -7,
      lotId: 'lot1',
      reservationId: 'r1',
      userId: 'person',
      conversationId: 'chat',
      model: 'm',
      tier: 'premium',
      inputTokens: 1,
      outputTokens: 1,
      priceVersion: 6,
      createdAt: new Date(createdAt).toISOString(),
    });
    core.queueHistory('x', 'org1', row(NOW));
    core.queueHistory('y', 'org1', { ...row(NOW + DAY), userId: 'other' });
    call('r9', 'c', NOW);
    core.forget(NOW + FORGET_AFTER_MS);
    expect(core.pendingHistory(9).map((p) => p.row)).toEqual([
      { ...row(NOW), userId: null, conversationId: null },
      { ...row(NOW + DAY), userId: 'other' },
    ]);
    expect(mentions(db, 'person')).toBe(false);
  });
});

describe('the object that nobody uses any more', () => {
  let now = NOW;
  beforeEach(() => {
    now = NOW;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function object(db = new DatabaseSync(':memory:')) {
    let alarm: number | null = null;
    const storage = {
      sql: {
        exec: (query: string, ...bindings: never[]) => {
          const rows = db.prepare(query).all(...bindings);
          return { toArray: () => rows };
        },
      },
      getAlarm: () => Promise.resolve(alarm),
      setAlarm: (at: number) => {
        alarm = at;
        return Promise.resolve();
      },
    };
    const statement = { first: async () => ({ p: null }), run: async () => undefined };
    const env = {
      REDIACC_AI: 'on',
      DB: { prepare: () => ({ ...statement, bind: () => statement }) },
    };
    const ledger = new CreditLedger({ id: { name: 'org1' }, storage } as never, env as never);
    return {
      db,
      it: ledger,
      alarmAt: () => alarm,
      ring: async () => {
        if (alarm === null) throw new Error('no alarm is set');
        now = alarm;
        alarm = null;
        await ledger.alarm();
      },
    };
  }

  it('wakes by itself until all is forgotten, and then sleeps for good', async () => {
    const o = object();
    o.it.setEntitled(true);
    await o.it.setAccess(ACCESS);
    // Nothing to forget, nothing to wake for.
    expect(o.alarmAt()).toBeNull();
    o.it.grant(lot());
    await o.it.reserve(request('r1', { conversationId: 'chat' }));
    await o.it.commit('org1', 'r1', USAGE);
    let rings = 0;
    while (o.alarmAt() !== null) {
      // Never far ahead, so a Worker rolled back ends dead calls within a day.
      expect((o.alarmAt() ?? 0) - now).toBeLessThanOrEqual(DAY);
      await o.ring();
      if (++rings > 500) throw new Error('it never ends');
    }
    expect(mentions(o.db, 'chat')).toBe(false);
    expect(now - NOW).toBeGreaterThanOrEqual(FORGET_AFTER_MS);
    expect(now - NOW).toBeLessThanOrEqual(FORGET_AFTER_MS + DAY / 24);
  });

  it('still ends a dead call after ten minutes while an alarm waits to forget', async () => {
    const o = object();
    o.it.setEntitled(true);
    o.it.grant(lot());
    await o.it.setAccess(ACCESS);
    await o.it.reserve(request('r1'));
    await o.it.commit('org1', 'r1', USAGE);
    await o.ring();
    expect((o.alarmAt() ?? 0) - now).toBe(DAY);
    await o.it.reserve(request('r2'));
    expect((o.alarmAt() ?? 0) - now).toBe(RESERVATION_TTL_MS);
    const before = o.it.balance();
    await o.ring();
    expect(count(o.db, 'reservations')).toBe(0);
    expect(o.it.balance()).toBe(before);
  });

  it('from before the alarm is started by the nightly push, and a push stands when that fails', async () => {
    const old = object();
    old.it.setEntitled(true);
    old.it.grant(lot());
    await old.it.setAccess(ACCESS);
    await old.it.reserve(request('r1'));
    await old.it.commit('org1', 'r1', USAGE);
    old.db.prepare('DELETE FROM last_use').all();
    old.db.prepare("DELETE FROM meta WHERE key = 'adopted_on'").all();
    const woken = object(old.db);
    expect(woken.alarmAt()).toBeNull();
    expect(await woken.it.setAccess({ ...ACCESS, asOf: 2 })).toBe(true);
    expect(woken.alarmAt()).toBe(now + DAY);

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    old.db.prepare('DROP TABLE last_use').all();
    expect(await woken.it.setAccess({ ...ACCESS, consentVersion: null, asOf: 3 })).toBe(true);
    expect(await woken.it.reserve(request('r2'))).toMatchObject({ code: 'CONSENT_REQUIRED' });
  });
});
