/**
 * The machine rule, judged in one place (PLAN-license-machines.md): a license covers MACHINES_PER_LICENSE machines at
 * the same time, and a machine is free for its first NEW_MACHINE_FREE_DAYS days. The account server, the portal and an
 * on-premise server ask here; nothing else compares machine numbers.
 *
 * Only NEW work is ever judged. What runs, renewals, backups and restoring one's own data never ask this file.
 * Every period is a number of 24-hour days on the server's clock: no calendar month and no time zone takes part.
 */
import {
  FREE_ACCOUNT_MACHINES,
  FREE_PROFESSIONAL_MACHINES,
  FREE_PROFESSIONAL_PROVISIONAL_MACHINES,
  isValidPlanCode,
  MACHINES_PER_LICENSE,
  NEW_MACHINE_FREE_DAYS,
  NEW_MACHINES_AT_ONCE_MAX,
  OVER_LIMIT_ALL_MACHINES_DAYS,
  REMOVED_MACHINE_RETURN_DAYS,
} from './constants.js';
import type { PricingBasis } from './types.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * A renewal that comes this much late (a nightly job) does not end the time a subscription is over its number. The
 * machine itself stops counting on the day its license was due.
 */
const RENEWAL_LATENESS_MS = DAY_MS;

const iso = (ms: number): string => new Date(ms).toISOString();

/** How many machines a subscription covers, and how many new ones it may have at once. */
export interface MachineLimits {
  covered: number;
  newAtOnce: number;
}

export interface MachineLimitsSubject {
  planCode: string;
  pricingBasis: PricingBasis;
  /** The licenses of a paid plan. */
  licenses: number;
  /** Free Professional before its application is decided. */
  provisional?: boolean;
  /** The machines and the new machines at once an order names; null or absent follows the plan. */
  orderMachines?: number | null;
  orderNewMachines?: number | null;
}

function machinesOfPlan(subject: MachineLimitsSubject): number {
  if (subject.pricingBasis === 'free-eligible') {
    return subject.provisional
      ? FREE_PROFESSIONAL_PROVISIONAL_MACHINES
      : FREE_PROFESSIONAL_MACHINES;
  }
  if (!isValidPlanCode(subject.planCode) || subject.planCode === 'COMMUNITY') {
    return FREE_ACCOUNT_MACHINES;
  }
  const { licenses } = subject;
  return MACHINES_PER_LICENSE * (Number.isInteger(licenses) && licenses > 0 ? licenses : 1);
}

/** The machine limits of a subscription, or null for the Free License without an account, which counts no machines. */
export function machineLimitsOf(subject: MachineLimitsSubject): MachineLimits | null {
  if (subject.planCode === 'FREE') return null;
  const covered = subject.orderMachines ?? machinesOfPlan(subject);
  return {
    covered,
    newAtOnce: subject.orderNewMachines ?? Math.min(covered, NEW_MACHINES_AT_ONCE_MAX),
  };
}

/** What the server knows of a machine. Times are ISO strings. */
export interface MachineFacts {
  id: number;
  addedAt: string;
  /** The end of its free days; null for a machine that never had any (a return, a renewal without a record). */
  newUntil: string | null;
  /** When the last of its licenses was due for renewal. */
  licensedUntil: string;
  removedAt: string | null;
  /** The customer chose this one to be the extra machine. */
  chosenExtra: boolean;
}

/**
 * - `new`: in its free days, not counted
 * - `covered`, `extra`: counted, within or beyond the plan's number
 * - `removed`: taken out by a person; may return after REMOVED_MACHINE_RETURN_DAYS
 * - `lapsed`: no current license, so not in use as far as the server knows
 */
export type MachineState = 'new' | 'covered' | 'extra' | 'removed' | 'lapsed';

export interface MachineRuleInput {
  machines: readonly MachineFacts[];
  limits: MachineLimits;
  /** The server's clock, in milliseconds. */
  now: number;
  /** Since when the subscription is over its number, as last stored. */
  overSince: string | null;
  /** When the owner's first mail about it was sent, moved on by every day a dispute was open; null before it is sent. */
  notifiedAt: string | null;
  /** The reminder before the last day was sent. */
  reminded: boolean;
  /** Since when the customer disputes the count, until a person has answered: nothing waits and no day passes. */
  disputedAt: string | null;
}

export interface MachineJudgement {
  machines: { id: number; state: MachineState }[];
  /** Covered and extra machines together. */
  counted: number;
  extra: number;
  newMachines: number;
  over: boolean;
  /** To be stored: the start of being over. Kept for a day when only a late renewal brought the count down. */
  overSince: string | null;
  /**
   * When new work starts to wait on every machine: OVER_LIMIT_ALL_MACHINES_DAYS after the owner's first mail. Null
   * within the plan, before that mail is sent, and while the count is disputed.
   */
  allWaitFrom: string | null;
  allWait: boolean;
}

/** The state of a machine before the plan's number is applied. */
function phaseOf(machine: MachineFacts, now: number): 'removed' | 'lapsed' | 'new' | 'counted' {
  if (machine.removedAt !== null) return 'removed';
  if (now >= Date.parse(machine.licensedUntil)) return 'lapsed';
  if (machine.newUntil !== null && now < Date.parse(machine.newUntil)) return 'new';
  return 'counted';
}

/** The order places are given in: machines chosen as extra last, then by the time added, then by record number. */
function byPlace(a: MachineFacts, b: MachineFacts): number {
  return (
    Number(a.chosenExtra) - Number(b.chosenExtra) ||
    Date.parse(a.addedAt) - Date.parse(b.addedAt) ||
    a.id - b.id
  );
}

/** The stored start while a late renewal alone keeps the subscription within its number, else null. */
function keptSince(input: MachineRuleInput): string | null {
  const recently = input.now - RENEWAL_LATENESS_MS;
  const inUse = input.machines.filter(
    (m) =>
      recently < Date.parse(m.licensedUntil) &&
      phaseOf({ ...m, licensedUntil: iso(input.now + DAY_MS) }, input.now) === 'counted'
  );
  return inUse.length > input.limits.covered ? input.overSince : null;
}

/** Judge every machine of a subscription at `now`. */
export function judgeMachines(input: MachineRuleInput): MachineJudgement {
  const { now, limits } = input;
  const uses = input.machines.map((machine) => ({ machine, use: phaseOf(machine, now) }));
  const counted = uses
    .filter((u) => u.use === 'counted')
    .map((u) => u.machine)
    .sort(byPlace);
  const covered = new Set(counted.slice(0, limits.covered).map((m) => m.id));
  const placeOf = (m: MachineFacts) => (covered.has(m.id) ? 'covered' : 'extra');
  const over = counted.length > limits.covered;
  const overSince = over ? (input.overSince ?? iso(now)) : keptSince(input);
  const allWaitFrom =
    !over || input.notifiedAt === null || input.disputedAt !== null
      ? null
      : iso(Date.parse(input.notifiedAt) + OVER_LIMIT_ALL_MACHINES_DAYS * DAY_MS);
  return {
    machines: uses.map(({ machine, use }) => ({
      id: machine.id,
      state: use === 'counted' ? placeOf(machine) : use,
    })),
    counted: counted.length,
    extra: counted.length - covered.size,
    newMachines: uses.filter((u) => u.use === 'new').length,
    over,
    overSince,
    allWaitFrom,
    allWait: allWaitFrom !== null && input.reminded && now >= Date.parse(allWaitFrom),
  };
}

export type NewWorkRefusalReason = 'removed' | 'account-over' | 'extra' | 'too-many-new';

/**
 * Why new work waits. `from`: when a removed machine may return, since when all machines wait, or when the oldest new
 * machine stops being new; null for an extra machine, which waits until the account is within its plan.
 */
export interface NewWorkRefusal {
  reason: NewWorkRefusalReason;
  from: string | null;
}

const UNKNOWN_MACHINE_ID = Number.MAX_SAFE_INTEGER;

/** The machine as it would stand once licensed now: a first license opens its free days, a return opens none. */
function onceLicensed(machine: MachineFacts | undefined, now: number): MachineFacts {
  const licensedUntil = iso(now + DAY_MS);
  if (!machine) {
    return {
      id: UNKNOWN_MACHINE_ID,
      addedAt: iso(now),
      newUntil: iso(now + NEW_MACHINE_FREE_DAYS * DAY_MS),
      licensedUntil,
      removedAt: null,
      chosenExtra: false,
    };
  }
  if (machine.removedAt === null) return { ...machine, licensedUntil };
  return {
    id: machine.id,
    addedAt: iso(now),
    newUntil: null,
    licensedUntil,
    removedAt: null,
    chosenExtra: false,
  };
}

/** When the oldest of the new machines stops being new. */
function firstNewUntil(machines: readonly MachineFacts[], now: number): string | null {
  const ends = machines.filter((m) => phaseOf(m, now) === 'new').map((m) => m.newUntil ?? '');
  return ends.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}

/** Still barred after its removal: until when. */
function barredUntil(machine: MachineFacts | undefined, now: number): string | null {
  if (!machine?.removedAt) return null;
  const returns = Date.parse(machine.removedAt) + REMOVED_MACHINE_RETURN_DAYS * DAY_MS;
  return now < returns ? iso(returns) : null;
}

/**
 * Whether a create, copy, move or test restore must wait on a machine: null when it may start. `machineId` is the
 * record's id, or null for a machine the subscription has no record of. The first reason that applies is the answer.
 * `move`: an app of this subscription changes machines. Onto a covered machine that always passes, since it can only
 * bring the count down.
 */
export function judgeNewWork(
  input: MachineRuleInput,
  machineId: number | null,
  move = false
): NewWorkRefusal | null {
  const { now } = input;
  const known = input.machines.find((m) => m.id === machineId);
  const barred = barredUntil(known, now);
  if (barred !== null) return { reason: 'removed', from: barred };
  const target = onceLicensed(known, now);
  const others = input.machines.filter((m) => m !== known);
  const judged = judgeMachines({ ...input, machines: [...others, target] });
  const state = judged.machines.find((m) => m.id === target.id)?.state;
  if (judged.allWait && !(move && state === 'covered')) {
    return { reason: 'account-over', from: judged.allWaitFrom };
  }
  if (state === 'extra' && input.disputedAt === null) return { reason: 'extra', from: null };
  const addsNew = state === 'new' && (!known || phaseOf(known, now) !== 'new');
  if (addsNew && judged.newMachines > input.limits.newAtOnce) {
    return { reason: 'too-many-new', from: firstNewUntil(others, now) };
  }
  return null;
}
