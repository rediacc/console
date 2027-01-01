import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';

/**
 * The free daily budget (agent/plans/PLAN-sma-executor-cost.md Design 5, EC10).
 *
 * `FreeBudgetCore` holds one row per UTC day for one customer key (the HMAC the issuer's route answer names, never an email) and hands out 60-second slices of the 15-minute day. Every method is synchronous over a SQLite seam, so concurrent callers are decided one after the other. An org holds at most one open slice per day, which bounds an overdraft to one slice per awake container, and a report is charged against the open slice only, so a report larger than the slice is clamped and logged. The class `FreeBudget` binds the core to Durable Object storage and `FreeBudgetGate` is the only entrypoint the proxy reaches: `slice`, `report` and `release`. The account Worker's own usage route reads `usage` through `freeBudgetStub`.
 */

export const DAY_SECONDS = 15 * 60;
export const SLICE_SECONDS = 60;

const DAY_MS = 86_400_000;
const KEY_PATTERN = /^[0-9a-f]{64}$/;

export interface BudgetSql {
  exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] };
}

export interface BudgetRow {
  usedSeconds: number;
  remainingSeconds: number;
  /** ISO time of the next UTC midnight, when a fresh row starts. */
  resetAt: string;
}

export type SliceAnswer = BudgetRow & { grantedSeconds: number };

export type ReportAnswer = BudgetRow & { chargedSeconds: number; clamped: boolean };

export type FreeBudgetRefusal = { refused: 'bad-key' | 'bad-org' | 'bad-seconds' | 'no-slice' };

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, granted INTEGER NOT NULL, used INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS slices (org_id TEXT NOT NULL, day TEXT NOT NULL, open INTEGER NOT NULL, PRIMARY KEY (org_id, day))',
] as const;

function utcDay(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function resetAt(nowMs: number): string {
  return new Date(Math.floor(nowMs / DAY_MS) * DAY_MS + DAY_MS).toISOString();
}

function num(value: unknown): number {
  return typeof value === 'number' ? value : 0;
}

export class FreeBudgetCore {
  constructor(
    private readonly sql: BudgetSql,
    private readonly daySeconds: number = DAY_SECONDS,
    private readonly sliceSeconds: number = SLICE_SECONDS
  ) {
    for (const statement of SCHEMA) this.sql.exec(statement);
  }

  private row(day: string): { granted: number; used: number } {
    const found = this.sql.exec('SELECT granted, used FROM days WHERE day = ?', day).toArray()[0];
    return { granted: num(found?.granted), used: num(found?.used) };
  }

  private view(day: string, nowMs: number): BudgetRow {
    const { used } = this.row(day);
    return {
      usedSeconds: used,
      remainingSeconds: Math.max(0, this.daySeconds - used),
      resetAt: resetAt(nowMs),
    };
  }

  private openOf(orgId: string, day: string): number | undefined {
    const found = this.sql
      .exec('SELECT open FROM slices WHERE org_id = ? AND day = ?', orgId, day)
      .toArray()[0];
    return found === undefined ? undefined : num(found.open);
  }

  /** The state of today's row, written nowhere. */
  usage(nowMs: number): BudgetRow {
    return this.view(utcDay(nowMs), nowMs);
  }

  /** Tops the org's open slice of today up to one slice, from what the day still has ungranted. */
  slice(orgId: string, nowMs: number): SliceAnswer | FreeBudgetRefusal {
    if (!orgId) return { refused: 'bad-org' };
    const day = utcDay(nowMs);
    const { granted } = this.row(day);
    const open = this.openOf(orgId, day) ?? 0;
    const grant = Math.max(0, Math.min(this.sliceSeconds - open, this.daySeconds - granted));
    if (grant > 0) {
      this.sql.exec(
        'INSERT INTO days (day, granted, used) VALUES (?, ?, 0) ON CONFLICT(day) DO UPDATE SET granted = granted + ?',
        day,
        grant,
        grant
      );
      this.sql.exec(
        'INSERT INTO slices (org_id, day, open) VALUES (?, ?, ?) ON CONFLICT(org_id, day) DO UPDATE SET open = open + ?',
        orgId,
        day,
        grant,
        grant
      );
    }
    return { ...this.view(day, nowMs), grantedSeconds: grant };
  }

  /**
   * Charges used seconds against the org's open slice of the day it was granted in (a slice open across midnight charges the old row). More than the open slice is clamped. With `final`, what is left of the slice returns to the day, so the customer is never charged for a slice that went unused.
   */
  report(
    orgId: string,
    seconds: number,
    nowMs: number,
    final = false
  ): ReportAnswer | FreeBudgetRefusal {
    if (!orgId) return { refused: 'bad-org' };
    if (!Number.isInteger(seconds) || seconds < 0) return { refused: 'bad-seconds' };
    const found = this.sql
      .exec('SELECT day, open FROM slices WHERE org_id = ? ORDER BY day DESC LIMIT 1', orgId)
      .toArray()[0];
    if (found === undefined) return { refused: 'no-slice' };
    const day = String(found.day);
    const open = num(found.open);
    const charged = Math.min(seconds, open);
    const clamped = seconds > open;
    if (clamped) {
      console.warn(
        `[free-budget] report of ${seconds}s for org ${orgId} clamped to the ${open}s open slice`
      );
    }
    const left = open - charged;
    const give = final ? left : 0;
    this.sql.exec(
      'UPDATE days SET used = used + ?, granted = granted - ? WHERE day = ?',
      charged,
      give,
      day
    );
    if (final) {
      this.sql.exec('DELETE FROM slices WHERE org_id = ? AND day = ?', orgId, day);
    } else {
      this.sql.exec('UPDATE slices SET open = ? WHERE org_id = ? AND day = ?', left, orgId, day);
    }
    return {
      ...this.view(day === utcDay(nowMs) ? day : utcDay(nowMs), nowMs),
      chargedSeconds: charged,
      clamped,
    };
  }
}

export interface FreeBudgetEnv {
  FREE_BUDGET?: DurableObjectNamespace<FreeBudget>;
  [key: string]: unknown;
}

export class FreeBudget extends DurableObject<FreeBudgetEnv> {
  private readonly core: FreeBudgetCore;

  constructor(ctx: DurableObjectState, env: FreeBudgetEnv) {
    super(ctx, env);
    this.core = new FreeBudgetCore(ctx.storage.sql as unknown as BudgetSql);
  }

  slice(orgId: string): SliceAnswer | FreeBudgetRefusal {
    return this.core.slice(orgId, Date.now());
  }

  report(orgId: string, seconds: number, final?: boolean): ReportAnswer | FreeBudgetRefusal {
    return this.core.report(orgId, seconds, Date.now(), final === true);
  }

  usage(): BudgetRow {
    return this.core.usage(Date.now());
  }
}

/** The object of one customer key; null for anything but the 64 hex characters of the issuer's HMAC. */
export function freeBudgetStub(env: FreeBudgetEnv, customerKey: string) {
  if (!env.FREE_BUDGET || typeof customerKey !== 'string' || !KEY_PATTERN.test(customerKey)) {
    return null;
  }
  return env.FREE_BUDGET.get(env.FREE_BUDGET.idFromName(customerKey));
}

/**
 * The proxy's FREE_BUDGET service binding (`entrypoint = "FreeBudgetGate"`), RPC only and no `fetch`. The org and key come from the issuer's route answer in the proxy, never from a request body. A key the caller was not issued has no open slice, so its report is refused.
 */
export class FreeBudgetGate extends WorkerEntrypoint<FreeBudgetEnv> {
  slice(customerKey: string, orgId: string): Promise<SliceAnswer | FreeBudgetRefusal> {
    const stub = freeBudgetStub(this.env, customerKey);
    return stub ? stub.slice(orgId) : Promise.resolve({ refused: 'bad-key' as const });
  }

  report(
    customerKey: string,
    orgId: string,
    seconds: number,
    final?: boolean
  ): Promise<ReportAnswer | FreeBudgetRefusal> {
    const stub = freeBudgetStub(this.env, customerKey);
    return stub
      ? stub.report(orgId, seconds, final)
      : Promise.resolve({ refused: 'bad-key' as const });
  }
}
