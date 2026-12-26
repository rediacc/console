/**
 * The machine rule (PLAN-license-machines.md): the numbers, each stated once more here by hand, and the judgement at
 * every boundary, one second to each side. The case numbers are the plan's.
 */
import { describe, expect, it } from 'vitest';
import * as constants from '../constants.js';
import * as subscriptionIndex from '../index.js';
import {
  judgeMachines,
  judgeNewWork,
  type MachineFacts,
  type MachineRuleInput,
  machineLimitsOf,
} from '../machine-rule.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2027-01-20T12:00:00.000Z');
const at = (ms: number) => new Date(ms).toISOString();

/** A machine added `days` ago, licensed for a month to come. */
function machine(id: number, days: number, over: Partial<MachineFacts> = {}): MachineFacts {
  const added = NOW - days * DAY;
  return {
    id,
    addedAt: at(added),
    newUntil: at(added + 7 * DAY),
    licensedUntil: at(NOW + 30 * DAY),
    removedAt: null,
    chosenExtra: false,
    ...over,
  };
}

/** `count` machines, the oldest first, all long past their free days. */
const old = (count: number, from = 1) =>
  Array.from({ length: count }, (_, i) => machine(from + i, 100 - i));
/** `count` machines added within the last days. */
const fresh = (count: number, from = 1001) =>
  Array.from({ length: count }, (_, i) => machine(from + i, 3));

function input(machines: MachineFacts[], over: Partial<MachineRuleInput> = {}): MachineRuleInput {
  return {
    machines,
    limits: { covered: 5, newAtOnce: 5 },
    now: NOW,
    overSince: null,
    notifiedAt: null,
    reminded: true,
    disputedAt: null,
    ...over,
  };
}

const states = (i: MachineRuleInput) =>
  Object.fromEntries(judgeMachines(i).machines.map((m) => [m.id, m.state]));
const refusal = (i: MachineRuleInput, id: number | null) => judgeNewWork(i, id)?.reason ?? null;

describe('the numbers', () => {
  it.each([
    ['MACHINES_PER_LICENSE', 5],
    ['NEW_MACHINE_FREE_DAYS', 7],
    ['NEW_MACHINES_AT_ONCE_MAX', 100],
    ['OVER_LIMIT_ALL_MACHINES_DAYS', 30],
    ['REMOVED_MACHINE_RETURN_DAYS', 7],
    ['REMOVED_MACHINE_UNDO_HOURS', 24],
    ['FREE_ACCOUNT_MACHINES', 2],
    ['FREE_PROFESSIONAL_MACHINES', 3],
    ['FREE_PROFESSIONAL_PROVISIONAL_MACHINES', 1],
    ['OVER_LIMIT_NOTICE_DAYS', [0, 7, 23]],
    ['NEW_MACHINE_NOTICE_DAY', 5],
    ['MACHINE_RECORD_RETENTION_MONTHS', 13],
  ] as const)('%s is %j, in the constants and in the index', (name, value) => {
    expect((constants as Record<string, unknown>)[name]).toEqual(value);
    expect((subscriptionIndex as Record<string, unknown>)[name]).toEqual(value);
  });
});

describe('machineLimitsOf', () => {
  const paid = (planCode: string, licenses: number, order = {}) =>
    machineLimitsOf({ planCode, pricingBasis: 'paid', licenses, ...order });

  it('covers 5 per license, and as many new ones at once, never more than 100', () => {
    expect(paid('PROFESSIONAL', 1)).toEqual({ covered: 5, newAtOnce: 5 });
    expect(paid('PROFESSIONAL', 5)).toEqual({ covered: 25, newAtOnce: 25 });
    expect(paid('BUSINESS', 20)).toEqual({ covered: 100, newAtOnce: 100 });
    expect(paid('BUSINESS', 39)).toEqual({ covered: 195, newAtOnce: 100 });
    expect(paid('ENTERPRISE', 40)).toEqual({ covered: 200, newAtOnce: 100 });
  });

  it('takes the numbers of an order as they stand (B13)', () => {
    expect(paid('ENTERPRISE', 40, { orderMachines: 600, orderNewMachines: 300 })).toEqual({
      covered: 600,
      newAtOnce: 300,
    });
    expect(paid('ENTERPRISE', 40, { orderMachines: 60 })).toEqual({ covered: 60, newAtOnce: 60 });
    expect(paid('ENTERPRISE', 40, { orderMachines: null, orderNewMachines: null })).toEqual({
      covered: 200,
      newAtOnce: 100,
    });
  });

  it('gives a Free account 2, free Professional 3, and 1 while provisional (B32)', () => {
    expect(paid('COMMUNITY', 1)).toEqual({ covered: 2, newAtOnce: 2 });
    const free = { planCode: 'PROFESSIONAL', pricingBasis: 'free-eligible', licenses: 3 } as const;
    expect(machineLimitsOf(free)).toEqual({ covered: 3, newAtOnce: 3 });
    expect(machineLimitsOf({ ...free, provisional: true })).toEqual({ covered: 1, newAtOnce: 1 });
  });

  it('counts nothing on the Free License without an account (B33), and an unknown plan as a Free account', () => {
    expect(paid('FREE', 1)).toBeNull();
    expect(paid('nonsense', 9)).toEqual({ covered: 2, newAtOnce: 2 });
  });

  it('a broken license count is one license', () => {
    for (const licenses of [0, -3, 1.5, Number.NaN]) {
      expect(paid('BUSINESS', licenses)).toEqual({ covered: 5, newAtOnce: 5 });
    }
  });
});

describe('judgeMachines', () => {
  it('S1 S4 B1: every machine up to the number is covered, and nothing is over', () => {
    expect(states(input(old(1)))).toEqual({ 1: 'covered' });
    const j = judgeMachines(input(old(5)));
    expect(j).toMatchObject({ counted: 5, extra: 0, over: false, overSince: null });
    expect(j.machines.every((m) => m.state === 'covered')).toBe(true);
  });

  it('B2 B3: new until one second before 7 days, counted at 7 days exactly', () => {
    const sixth = (newUntil: number) => [...old(5), machine(6, 7, { newUntil: at(newUntil) })];
    expect(states(input(sixth(NOW + 1000)))[6]).toBe('new');
    expect(judgeMachines(input(sixth(NOW + 1000))).over).toBe(false);
    expect(states(input(sixth(NOW)))[6]).toBe('extra');
    expect(judgeMachines(input(sixth(NOW)))).toMatchObject({
      counted: 6,
      extra: 1,
      over: true,
      overSince: at(NOW),
    });
  });

  it('S3: the third machine of a Free account is the extra one from day 8', () => {
    const limits = { covered: 2, newAtOnce: 2 };
    expect(states(input([...old(2), machine(3, 6)], { limits }))[3]).toBe('new');
    expect(states(input([...old(2), machine(3, 8)], { limits }))[3]).toBe('extra');
  });

  it('S11: a dead test machine leaves when its license is due, and is never counted', () => {
    const due = at(NOW);
    const dead = machine(6, 7, { newUntil: due, licensedUntil: due });
    expect(states(input([...old(5), dead], { now: NOW - 1000 }))[6]).toBe('new');
    expect(states(input([...old(5), dead]))[6]).toBe('lapsed');
    expect(judgeMachines(input([...old(5), dead])).over).toBe(false);
  });

  it('N20: a machine stops counting when its license is due; a renewal a day late does not restart the 30 days', () => {
    const late = machine(6, 40, { licensedUntil: at(NOW) });
    const since = at(NOW - 20 * DAY);
    const judged = (now: number) =>
      judgeMachines(input([...old(5), late], { now, overSince: since, notifiedAt: since }));
    expect(judged(NOW - 1000)).toMatchObject({ over: true, overSince: since });
    // At the due date nothing waits any more, and the start is remembered for a day.
    expect(judged(NOW)).toMatchObject({
      over: false,
      extra: 0,
      overSince: since,
      allWaitFrom: null,
    });
    expect(judged(NOW + DAY - 1000).overSince).toBe(since);
    expect(judged(NOW + DAY).overSince).toBeNull();
    // Only lateness is forgiven: a removal ends it at once, and nothing starts by it.
    const removed = { ...late, licensedUntil: at(NOW + DAY), removedAt: at(NOW) };
    expect(judgeMachines(input([...old(5), removed], { overSince: since })).overSince).toBeNull();
    expect(judgeMachines(input([...old(5), late])).overSince).toBeNull();
  });

  it('B15: of two machines the one added first is covered; at the same moment the lower number', () => {
    const [a, b] = [machine(8, 20), machine(7, 21)];
    expect(states(input([...old(4), a, b]))).toMatchObject({ 7: 'covered', 8: 'extra' });
    const same = [machine(9, 20), machine(8, 20)];
    expect(states(input([...old(4), ...same]))).toMatchObject({ 8: 'covered', 9: 'extra' });
  });

  it('N10: the chosen machine is the extra one; of several chosen those added last', () => {
    const six = old(6).map((m) => ({ ...m, chosenExtra: m.id === 2 }));
    expect(states(input(six))).toMatchObject({ 2: 'extra', 6: 'covered' });
    const three = old(6).map((m) => ({ ...m, chosenExtra: [1, 2, 3].includes(m.id) }));
    expect(states(input(three))).toMatchObject({ 1: 'covered', 2: 'covered', 3: 'extra' });
    const within = old(5).map((m) => ({ ...m, chosenExtra: m.id === 2 }));
    expect(states(input(within))[2]).toBe('covered');
  });

  it('a removed machine is neither counted nor new', () => {
    const gone = { removedAt: at(NOW - HOUR) };
    const j = judgeMachines(input([...old(5), machine(6, 50, gone), machine(7, 1, gone)]));
    expect(j).toMatchObject({ counted: 5, newMachines: 0, over: false });
    expect(j.machines.filter((m) => m.state === 'removed')).toHaveLength(2);
  });

  it('C6: a node pool larger than the plan: the first five stay covered, the rest are extra', () => {
    const j = judgeMachines(input(old(8)));
    expect(j).toMatchObject({ counted: 8, extra: 3 });
    expect(j.machines.filter((m) => m.state === 'extra').map((m) => m.id)).toEqual([6, 7, 8]);
  });

  it('keeps the start of being over, and forgets it once back within the plan', () => {
    const since = at(NOW - 12 * DAY);
    expect(judgeMachines(input(old(6), { overSince: since, notifiedAt: since }))).toMatchObject({
      overSince: since,
      allWaitFrom: at(NOW + 18 * DAY),
      allWait: false,
    });
    expect(judgeMachines(input(old(5), { overSince: since, notifiedAt: since }))).toMatchObject({
      overSince: null,
      allWaitFrom: null,
      allWait: false,
    });
  });

  it('N53: the 30 days run from the mail, not from the overrun, and never without it', () => {
    const overSince = at(NOW - 90 * DAY);
    const judged = (notifiedAt: string | null, reminded = true) =>
      judgeMachines(input(old(6), { overSince, notifiedAt, reminded }));
    expect(judged(null)).toMatchObject({ over: true, allWaitFrom: null, allWait: false });
    expect(judged(at(NOW - 30 * DAY + 1000)).allWait).toBe(false);
    expect(judged(at(NOW - 30 * DAY)).allWait).toBe(true);
    // N54: without the reminder the day does not come.
    expect(judged(at(NOW - 40 * DAY), false).allWait).toBe(false);
  });

  it('B22: neither a new month, a new year nor daylight saving changes a day of 24 hours', () => {
    for (const start of ['2026-12-28T23:59:59.000Z', '2027-03-26T01:30:00.000Z']) {
      const added = Date.parse(start);
      const m = machine(6, 0, { addedAt: start, newUntil: at(added + 7 * DAY) });
      const six = [...old(5), { ...m, licensedUntil: at(added + 60 * DAY) }];
      const long = six.map((x) => ({ ...x, licensedUntil: at(added + 60 * DAY) }));
      expect(states(input(long, { now: added + 7 * DAY - 1000 }))[6]).toBe('new');
      expect(states(input(long, { now: added + 7 * DAY }))[6]).toBe('extra');
    }
  });
});

describe('judgeNewWork', () => {
  it('passes on covered and on new machines, and for a machine not seen before', () => {
    expect(refusal(input(old(5)), 1)).toBeNull();
    expect(refusal(input([...old(5), ...fresh(4)]), 1001)).toBeNull();
    expect(refusal(input([...old(5), ...fresh(4)]), null)).toBeNull();
  });

  it('B4: waits on the extra machine at once, and only there', () => {
    const six = input(old(6), { overSince: at(NOW - DAY) });
    expect(refusal(six, 6)).toBe('extra');
    expect(refusal(six, 1)).toBeNull();
    expect(refusal(six, null)).toBeNull();
  });

  it('B6 B7: waits everywhere at 30 days exactly, not a second earlier', () => {
    const since = (ms: number) =>
      input([...old(6), ...fresh(1)], { overSince: at(NOW - ms), notifiedAt: at(NOW - ms) });
    expect(refusal(since(30 * DAY - 1000), 1)).toBeNull();
    for (const id of [1, 6, 1001, null]) {
      expect(judgeNewWork(since(30 * DAY), id)).toEqual({ reason: 'account-over', from: at(NOW) });
    }
  });

  it('B10: back within the plan it passes at once', () => {
    const since = at(NOW - 90 * DAY);
    const over = { overSince: since, notifiedAt: since };
    expect(refusal(input(old(6), over), 1)).toBe('account-over');
    const ten = { covered: 10, newAtOnce: 10 };
    expect(refusal(input(old(6), { ...over, limits: ten }), 6)).toBeNull();
  });

  it('B11: one new machine too many is refused with the date the oldest stops being new', () => {
    const five = [machine(1001, 6), ...fresh(4, 1002)];
    expect(judgeNewWork(input(five), null)).toEqual({
      reason: 'too-many-new',
      from: at(NOW + DAY),
    });
    expect(refusal(input(five), 1001)).toBeNull();
    expect(refusal(input(five.slice(1)), null)).toBeNull();
  });

  it('B12 B13: the hundredth new machine passes, the next only with an order', () => {
    const limits = machineLimitsOf({ planCode: 'BUSINESS', pricingBasis: 'paid', licenses: 39 });
    if (!limits) throw new Error('Business has limits');
    expect(refusal(input(fresh(99), { limits }), null)).toBeNull();
    expect(refusal(input(fresh(100), { limits }), null)).toBe('too-many-new');
    const order = { covered: 600, newAtOnce: 300 };
    expect(refusal(input(fresh(299), { limits: order }), null)).toBeNull();
    expect(refusal(input(fresh(300), { limits: order }), null)).toBe('too-many-new');
  });

  it('a removed machine waits 7 days, then counts at once as the last one added', () => {
    const removed = (ms: number) => machine(6, 3, { removedAt: at(NOW - ms) });
    expect(judgeNewWork(input([...old(4), removed(7 * DAY - 1000)]), 6)).toEqual({
      reason: 'removed',
      from: at(NOW + 1000),
    });
    expect(refusal(input([...old(4), removed(7 * DAY)]), 6)).toBeNull();
    // Not new again: with the plan full it is the extra one, though it was added only 3 days ago.
    expect(refusal(input([...old(5), removed(7 * DAY)]), 6)).toBe('extra');
  });

  it('a lapsed machine that starts new work counts again in its old order', () => {
    const lapsed = { licensedUntil: at(NOW - 20 * DAY) };
    const back = [{ ...machine(1, 200), ...lapsed }, ...old(5, 2)];
    expect(refusal(input(back), 1)).toBeNull();
    const last = [...old(5), { ...machine(6, 60), ...lapsed }];
    expect(refusal(input(last), 6)).toBe('extra');
  });

  it('N55 N56: after day 30 an app may move onto a covered machine, and onto no other', () => {
    const since = at(NOW - 40 * DAY);
    const over = input([...old(6), ...fresh(1)], { overSince: since, notifiedAt: since });
    expect(judgeNewWork(over, 1, true)).toBeNull();
    for (const id of [6, 1001, null]) {
      expect(judgeNewWork(over, id, true)?.reason, String(id)).toBe('account-over');
    }
    // Before day 30 a move is new work like any other.
    const early = { ...over, notifiedAt: at(NOW - DAY) };
    expect(judgeNewWork(early, 6, true)?.reason).toBe('extra');
    expect(judgeNewWork(early, 1001, true)).toBeNull();
  });

  it('N21: while the count is disputed nothing waits', () => {
    const since = at(NOW - 40 * DAY);
    const disputedAt = at(NOW - 15 * DAY);
    const paused = input(old(6), { overSince: since, notifiedAt: since, disputedAt });
    expect(judgeMachines(paused)).toMatchObject({ allWait: false, allWaitFrom: null, over: true });
    expect(refusal(paused, 6)).toBeNull();
    expect(refusal(paused, 1)).toBeNull();
    // The cap on new machines and the bar on a removed one are no part of the disputed count.
    expect(refusal({ ...paused, machines: [...old(6), ...fresh(5)] }, null)).toBe('too-many-new');
  });
});
