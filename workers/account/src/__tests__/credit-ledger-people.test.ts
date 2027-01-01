/** What the ledger's object does when a person or the org is deleted (credit-ledger-people.ts). */
import { DatabaseSync } from 'node:sqlite';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_CONSENT_VERSION } from '../../../../packages/shared/src/ai-credits/index.js';
import { LEDGER_TABLES } from '../credit-ledger-people.js';
import { FUTURE, request } from './helpers/credit-requests.js';

vi.mock('cloudflare:workers', () => import('./helpers/cloudflare-workers.js'));

const { CreditLedger } = await import('../credit-ledger.js');

const USAGE = { promptTokens: 100, completionTokens: 20 };
const [USER, CONVERSATION] = [6, 7];

/** The object over a real database; `d1` answers each write when the test lets it. */
function ledger() {
  const sqlite = new DatabaseSync(':memory:');
  let alarm: number | null = null;
  const d1 = { write: (_row: unknown[]): Promise<void> => Promise.resolve() };
  const written: unknown[][] = [];
  const storage = {
    sql: {
      exec: (query: string, ...bindings: never[]) => {
        const rows = sqlite.prepare(query).all(...bindings);
        return { toArray: () => rows };
      },
    },
    getAlarm: () => Promise.resolve(alarm),
    setAlarm: (at: number) => Promise.resolve(void (alarm = at)),
    deleteAlarm: () => Promise.resolve(void (alarm = null)),
  };
  const bind = (...row: unknown[]) => ({
    run: () => d1.write(row).then(() => void written.push(row)),
  });
  const DB = { prepare: () => ({ first: () => Promise.resolve({ p: null }), bind }) };
  const object = new CreditLedger(
    { id: { name: 'org1' }, storage } as never,
    { DB, REDIACC_AI: 'on' } as never
  );
  object.setEntitled(true);
  object.setAccess({ consentVersion: AI_CONSENT_VERSION, country: 'DE', asOf: 1 });
  object.grant({ id: 'lot1', credits: 1000, expiresAt: FUTURE, paymentReference: 'pay1' });
  const all = (table: string) => sqlite.prepare(`SELECT * FROM ${table}`).all();
  const call = async (id: string, userId: string) =>
    expect(
      (await object.reserve({ ...request(id), userId, conversationId: `of-${userId}` })).ok
    ).toBe(true);
  return { object, all, sqlite, written, d1, call, alarm: () => alarm };
}
/** A promise that the test ends. */
function later() {
  let resolve = (): void => undefined;
  let reject = (_error: Error): void => undefined;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const down = () => Promise.reject(new Error('D1 is down'));

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('a deleted person', () => {
  it('is in no charge that is written later, and the one beside them is', async () => {
    const { object, written, d1, call } = ledger();
    await call('open', 'mona');
    await call('waiting', 'mona');
    await call('other', 'cleo');
    d1.write = down;
    await object.commit('org1', 'waiting', USAGE);
    await object.commit('org1', 'other', USAGE);
    await object.forgetPerson('mona');
    d1.write = () => Promise.resolve();
    await object.commit('org1', 'open', USAGE);
    const names = written.map((row) => [row[5], row[USER], row[CONVERSATION]]);
    expect(new Map(names.map(([id, ...who]) => [id, who]))).toEqual(
      new Map([
        ['open', [null, null]],
        ['other', ['cleo', 'of-cleo']],
        ['waiting', [null, null]],
      ])
    );
  });

  it('is in none that was on its way: the answer waits for it, and a failed one is kept without the name', async () => {
    const { object, written, d1, call, all } = ledger();
    await call('slow', 'mona');
    const sent = later();
    const answer = later();
    d1.write = () => {
      sent.resolve();
      return answer.promise;
    };
    const commit = object.commit('org1', 'slow', USAGE);
    await sent.promise;
    let told = false;
    const forgotten = object.forgetPerson('mona').then(() => {
      told = true;
    });
    await new Promise((resolve) => setImmediate(resolve));
    expect(told).toBe(false);
    answer.reject(new Error('D1 is down'));
    await Promise.all([forgotten, commit]);
    expect(JSON.stringify(all('history_outbox'))).not.toContain('mona');
    d1.write = () => Promise.resolve();
    await object.alarm();
    expect(written.map((row) => row[USER])).toEqual([null]);
  });

  it('changes no number: neither the balance nor what an open call holds', async () => {
    const { object, call, all } = ledger();
    await call('open', 'mona');
    const before = [object.balance(), all('conversations'), all('lots')];
    await object.forgetPerson('mona');
    expect([object.balance(), all('conversations'), all('lots')]).toEqual(before);
    expect(await object.commit('org1', 'open', USAGE)).toMatchObject({ ok: true });
  });
});

describe('a deleted org', () => {
  it('says what is left of each lot, and then holds nothing and refuses every call', async () => {
    const { object, all, call, written, alarm } = ledger();
    object.grant({
      id: 'lot2',
      credits: 50,
      expiresAt: '2028-01-01T00:00:00.000Z',
      paymentReference: 'p',
    });
    await call('open', 'mona');
    await call('done', 'mona');
    const done = await object.commit('org1', 'done', USAGE);
    const used = done.ok ? done.charged : 0;
    expect(used).toBeGreaterThan(0);
    expect(object.creditsLeft()).toEqual([
      { id: 'lot1', left: 1000 - used, refunded: 0, lapsed: 0 },
      { id: 'lot2', left: 50, refunded: 0, lapsed: 0 },
    ]);
    await object.erase();
    for (const table of LEDGER_TABLES) expect(all(table), table).toEqual([]);
    expect(alarm()).toBeNull();
    expect(await object.reserve(request('late'))).toMatchObject({ ok: false });
    expect(await object.commit('org1', 'open', USAGE)).toMatchObject({ ok: false });
    expect(written).toHaveLength(1);
    await object.erase();
    expect(object.creditsLeft()).toEqual([]);
  });

  it('writes nothing of a charge whose write failed while it was erased', async () => {
    const { object, all, call, d1 } = ledger();
    await call('slow', 'mona');
    const answer = later();
    d1.write = () => answer.promise;
    const commit = object.commit('org1', 'slow', USAGE);
    await new Promise((resolve) => setImmediate(resolve));
    const erased = object.erase();
    answer.reject(new Error('D1 is down'));
    await Promise.all([erased, commit]);
    expect(all('history_outbox')).toEqual([]);
  });

  it('says what a refund and an expiry took, and counts a charge that waits for D1 as used', async () => {
    const { object, call, d1 } = ledger();
    const lot = { expiresAt: '2028-01-01T00:00:00.000Z', paymentReference: 'p' };
    object.grant({ ...lot, id: 'back', credits: 50 });
    object.grant({ ...lot, id: 'over', credits: 70 });
    await call('waiting', 'mona');
    d1.write = down;
    const done = await object.commit('org1', 'waiting', USAGE);
    expect(object.refundLot('back')).toBe(50);
    vi.useFakeTimers({ now: Date.parse('2028-02-01T00:00:00.000Z'), toFake: ['Date'] });
    expect(object.lapseLot('over')).toBe(70);
    vi.useRealTimers();
    expect(object.creditsLeft()).toEqual([
      { id: 'back', left: 0, refunded: 50, lapsed: 0 },
      { id: 'lot1', left: 1000 - (done.ok ? done.charged : 0), refunded: 0, lapsed: 0 },
      { id: 'over', left: 0, refunded: 0, lapsed: 70 },
    ]);
  });

  it('empties every table the object has', () => {
    const { sqlite } = ledger();
    const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
    expect(new Set(tables.map((row) => String(row.name)))).toEqual(new Set(LEDGER_TABLES));
  });
});
