import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { rediaccAiOn } from '../../../packages/shared/src/ai-credits/index.js';
import {
  type AiProvider,
  type ProviderReport,
  parseProviderReport,
} from '../../../packages/shared/src/ai-credits/provider-report.js';
import type { HeartbeatEnv } from '../../../private/account/src/services/cron-heartbeat.js';
import { CreditLedgerCore } from './credit-ledger-core.js';
import {
  creditsLeft,
  eraseLedger,
  forgetPerson,
  type LotEnd,
  NOBODY,
} from './credit-ledger-people.js';
import {
  type AccessFacts,
  type CommitAnswer,
  type GrantLot,
  HISTORY_FLUSH_BATCH,
  HISTORY_FLUSH_MAX_MISSES,
  HISTORY_RETRY_MS,
  type HistoryRow,
  type LedgerSql,
  PAUSE_CACHE_MS,
  RESERVATION_TTL_MS,
  type ReserveAnswer,
  type ReserveRequest,
  type TokenCounts,
} from './credit-ledger-types.js';
import { ProviderHealth, providerObjectName } from './provider-health.js';

export { CreditLedgerCore } from './credit-ledger-core.js';
export {
  type CommitAnswer,
  DEFAULT_LIMITS,
  type GrantLot,
  HISTORY_RETRY_MS,
  type HistoryRow,
  RESERVATION_TTL_MS,
  type ReserveAnswer,
  type ReserveRequest,
  type TokenCounts,
} from './credit-ledger-types.js';

/**
 * The per-org AI credit ledger (agent/plans/PLAN-console-ai-credits.md D4 to D6, D9, D10).
 *
 * `CreditLedgerCore` (credit-ledger-core.ts) is the whole decision logic over a SQLite-shaped store, with every
 * method synchronous: a Durable Object runs one synchronous stretch without interleaving, so
 * concurrent reservations are decided one after the other against the same balance and can
 * never overdraw it. The class `CreditLedger` binds the core to Durable Object storage and D1
 * (the history rows and the global pause), and `CreditLedgerGate` is the only entrypoint the
 * proxy reaches: `reserve`, `commit`, `release` and `reportProvider`. Grants, refunds and switches are methods
 * of the Durable Object that only the account Worker's own routes call.
 */

export interface CreditLedgerEnv extends HeartbeatEnv {
  DB: D1Database;
  REGION?: string;
  /** Var: `on` lets calls of Rediacc AI through; anything else, or no var, refuses them all (`rediaccAiOn`). */
  REDIACC_AI?: string;
  CREDIT_LEDGER?: DurableObjectNamespace<CreditLedger>;
}

/** The Durable Object of one org (`idFromName(orgId)`), SQLite-backed. */
export class CreditLedger extends DurableObject<CreditLedgerEnv> {
  private readonly sql: LedgerSql;
  private readonly core: CreditLedgerCore;
  private pauseCache: { at: number; paused: boolean } | undefined;
  private providerHealth: ProviderHealth | undefined;
  /** The people deleted while this object is awake: a pass over the waiting rows can still hold one that names them. */
  private readonly gone = new Set<string>();
  /** When the org was deleted, if it was while this object is awake. */
  private erasedMs: number | undefined;
  private readonly writes = new Set<Promise<boolean>>();

  constructor(ctx: DurableObjectState, env: CreditLedgerEnv) {
    super(ctx, env);
    this.sql = ctx.storage.sql as unknown as LedgerSql;
    this.core = new CreditLedgerCore(this.sql);
  }

  /** The global pause (D10), read from D1 with a 30 second cache. A failed read refuses: the ledger is the hard stop. */
  private async paused(nowMs: number): Promise<boolean> {
    if (this.pauseCache && nowMs - this.pauseCache.at < PAUSE_CACHE_MS)
      return this.pauseCache.paused;
    let paused = true;
    try {
      const row = await this.env.DB.prepare(
        'SELECT paused_at AS p FROM ai_credit_control WHERE id = 1'
      ).first<{
        p: string | null;
      }>();
      paused = row?.p != null;
    } catch (error) {
      console.error(`[credit-ledger] the pause lookup failed, calls refused: ${String(error)}`);
    }
    this.pauseCache = { at: nowMs, paused };
    return paused;
  }

  /** Writes one history row, unless the ledger was erased meanwhile, and without a person who was deleted meanwhile. */
  private async insertHistory(id: string, orgId: string, row: HistoryRow): Promise<boolean> {
    if (this.erasedMs !== undefined) return true;
    const write = this.writeHistory(id, orgId, this.withoutGone(row));
    this.writes.add(write);
    try {
      return await write;
    } finally {
      this.writes.delete(write);
    }
  }

  private withoutGone(row: HistoryRow): HistoryRow {
    return row.userId !== null && this.gone.has(row.userId) ? { ...row, ...NOBODY } : row;
  }

  /** Keeps a row for the next try. */
  private keepHistory(id: string, orgId: string, row: HistoryRow): void {
    if (this.erasedMs === undefined) this.core.queueHistory(id, orgId, this.withoutGone(row));
  }

  /** One history row into D1; false when the write failed. It names its person only while they are a user: a charge can wait here longer than they exist, and a deletion is told only to the ledgers whose rows show the person (ai-ledger-end.ts of the account server). The id is the row's own, and an id already there is left alone, so a retry after an unseen success never doubles. */
  private async writeHistory(id: string, orgId: string, row: HistoryRow): Promise<boolean> {
    try {
      await this.env.DB.prepare(
        'INSERT OR IGNORE INTO ai_credit_ledger (id, org_id, kind, credits, lot_id, reservation_id, user_id, conversation_id, model, tier, input_tokens, output_tokens, price_version, created_at, stopped) VALUES (?, ?, ?, ?, ?, ?, (SELECT id FROM users WHERE id = ?), (SELECT ? FROM users WHERE id = ?), ?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(
          id,
          orgId,
          row.kind,
          row.credits,
          row.lotId,
          row.reservationId,
          row.userId,
          row.conversationId,
          row.userId,
          row.model,
          row.tier,
          row.inputTokens,
          row.outputTokens,
          row.priceVersion,
          row.createdAt,
          row.stopped ?? null
        )
        .run();
      return true;
    } catch (error) {
      console.error(
        `[credit-ledger] history row for ${row.reservationId} not written, kept for retry: ${String(error)}`
      );
      return false;
    }
  }

  /**
   * Retries the rows a failed write left in the outbox, oldest first. A row that fails again goes to the back of the queue, so one row D1 rejects for good cannot hold the rows behind it; the pass stops after HISTORY_FLUSH_MAX_MISSES failures in a row, which is an outage rather than a bad row.
   */
  private async flushHistory(): Promise<void> {
    let misses = 0;
    for (const { id, orgId, row } of this.core.pendingHistory(HISTORY_FLUSH_BATCH)) {
      if (await this.insertHistory(id, orgId, row)) {
        misses = 0;
        this.core.dropHistory(id);
        continue;
      }
      this.keepHistory(id, orgId, row);
      if (++misses >= HISTORY_FLUSH_MAX_MISSES) return;
    }
  }

  /** A charge is already applied when its row is written, so a failed write is kept in the outbox and the alarm retries it. */
  private async record(orgId: string, rows: HistoryRow[]): Promise<void> {
    await this.flushHistory();
    for (const row of rows) {
      const id = crypto.randomUUID();
      if (!(await this.insertHistory(id, orgId, row))) this.keepHistory(id, orgId, row);
    }
    if (this.core.hasPendingHistory()) await this.wakeBy(Date.now() + HISTORY_RETRY_MS);
  }

  /** Has the alarm fire at `at` or before it. */
  private async wakeBy(at: number): Promise<void> {
    const armed = await this.ctx.storage.getAlarm();
    if (armed === null || armed > at) await this.ctx.storage.setAlarm(at);
  }

  async reserve(req: ReserveRequest): Promise<ReserveAnswer> {
    if (!rediaccAiOn(this.env.REDIACC_AI)) return { ok: false, code: 'SWITCHED_OFF' };
    const paused = await this.paused(Date.now());
    // Synchronous from here: no other call interleaves between the checks and the insert.
    const answer = this.core.reserve(req, Date.now(), paused);
    // An alarm that only waits to forget something can stand a day ahead.
    if (answer.ok) await this.wakeBy(Date.now() + RESERVATION_TTL_MS);
    return answer;
  }

  async commit(orgId: string, reservationId: string, usage?: TokenCounts): Promise<CommitAnswer> {
    const answer = this.core.commit(reservationId, usage, Date.now());
    if (answer.ok) await this.record(orgId, [answer.history]);
    return answer;
  }

  release(reservationId: string): boolean {
    return this.core.release(reservationId);
  }

  grant(lot: GrantLot): void {
    this.core.grant(lot);
  }

  refundLot(lotId: string): number | null {
    return this.core.refundLot(lotId, new Date().toISOString());
  }

  adjustLot(lotId: string, credits: number, reservationId: string): number {
    return this.core.adjustLot(lotId, credits, new Date().toISOString(), reservationId);
  }

  lapseLot(lotId: string): number {
    return this.core.lapseLot(lotId, new Date().toISOString());
  }

  setEntitled(on: boolean): void {
    this.core.setEntitled(on);
  }

  /**
   * Pushed by the account server when the org accepts or withdraws, and again every night. That nightly call is also
   * what starts the forgetting in an object from before it, which has no alarm; from then on the alarm keeps it going.
   */
  async setAccess(facts: AccessFacts): Promise<boolean> {
    const taken = this.core.setAccess(facts);
    try {
      const next = this.core.forget(Date.now());
      if (next !== null) await this.wakeBy(next);
    } catch (error) {
      // A withdrawal stands whatever becomes of old rows.
      console.error(`[credit-ledger] old rows were not looked through: ${String(error)}`);
    }
    return taken;
  }

  /** Pushed at once by the account routes when the org switch changes (D10). */
  setBlocked(on: boolean): void {
    this.core.setBlocked(on);
  }

  balance(): number {
    return this.core.balance(new Date().toISOString());
  }

  /** A person was deleted. When this has answered, no row that names them is on its way to D1 any more. */
  async forgetPerson(userId: string): Promise<void> {
    this.gone.add(userId);
    forgetPerson(this.sql, userId);
    await Promise.allSettled([...this.writes]);
  }

  /**
   * What became of each lot, for the account server to write down before `erase`. A charge that still waits for D1 is used
   * here already, so nothing has to be written first.
   */
  creditsLeft(): LotEnd[] {
    return creditsLeft(this.sql);
  }

  /**
   * The time of the oldest charge that is still to be written, or null. A charge stays in the outbox until D1 said that it has
   * it, so after a null none comes that is older than this moment (private/account/src/services/ai-ledger-history.ts).
   */
  oldestWaiting(): string | null {
    return this.core.oldestWaiting();
  }

  /** The org was deleted. Asked again it does nothing more. */
  async erase(): Promise<void> {
    this.erasedMs = Date.now();
    eraseLedger(this.sql);
    await this.ctx.storage.deleteAlarm();
    await Promise.allSettled([...this.writes]);
  }

  /** The state of the provider this object is for instead of an org's credits (provider-health.ts), or null. */
  private health(first?: AiProvider): ProviderHealth | null {
    const provider = first ?? (this.core.meta('provider') as AiProvider | undefined);
    if (!provider) return null;
    this.providerHealth ??= new ProviderHealth(
      provider,
      {
        read: () => this.core.meta('provider_health'),
        write: (value) => this.core.setMeta('provider_health', value),
        setAlarm: (at) => this.ctx.storage.setAlarm(at),
      },
      this.env
    );
    return this.providerHealth;
  }

  async takeProviderReport(report: ProviderReport): Promise<void> {
    this.core.setMeta('provider', report.provider);
    await this.health(report.provider)?.take(report);
  }

  override async alarm(): Promise<void> {
    const health = this.health();
    if (health) return health.tell();
    const orgId = this.ctx.id.name;
    const rows = this.core.expireReservations(Date.now());
    if (orgId) await this.record(orgId, rows);
    else await this.flushHistory();
    const times = [
      this.core.nextExpiryMs(),
      this.core.hasPendingHistory() ? Date.now() + HISTORY_RETRY_MS : null,
      this.core.forget(Date.now()),
    ].filter((at) => at !== null);
    if (times.length > 0) await this.ctx.storage.setAlarm(Math.min(...times));
  }
}

/** The stub of one org's ledger. An EU region keeps the object inside the EU jurisdiction, as its D1 is. */
function creditLedgerStub(env: CreditLedgerEnv, orgId: string): DurableObjectStub<CreditLedger> {
  const namespace = env.CREDIT_LEDGER;
  if (!namespace) throw new Error('CREDIT_LEDGER is not bound on this Worker');
  const scoped = env.REGION === 'eu' ? namespace.jurisdiction('eu') : namespace;
  return scoped.get(scoped.idFromName(orgId));
}

/**
 * The credit ledger as the proxy Worker reaches it, through a service binding that names
 * `entrypoint = "CreditLedgerGate"`: `reserve`, `commit` and `release`, what became of a call at its provider
 * (`reportProvider`), and nothing that grants, refunds or switches. The org id is the caller's pinned one (the proxy's `AiEgress` props), never
 * a request value.
 */
export class CreditLedgerGate extends WorkerEntrypoint<CreditLedgerEnv> {
  reserve(orgId: string, req: ReserveRequest): Promise<ReserveAnswer> {
    return creditLedgerStub(this.env, orgId).reserve(req);
  }

  commit(orgId: string, reservationId: string, usage?: TokenCounts): Promise<CommitAnswer> {
    return creditLedgerStub(this.env, orgId).commit(orgId, reservationId, usage);
  }

  release(orgId: string, reservationId: string): Promise<boolean> {
    return creditLedgerStub(this.env, orgId).release(reservationId);
  }

  /** How a provider answered one call. Whatever is not one of the known words is dropped, so nothing else can reach a report. */
  async reportProvider(report: ProviderReport): Promise<void> {
    const parsed = parseProviderReport(report);
    if (!parsed) return;
    const name = providerObjectName(parsed.provider);
    await creditLedgerStub(this.env, name).takeProviderReport(parsed);
  }
}
