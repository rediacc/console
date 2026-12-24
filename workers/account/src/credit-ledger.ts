import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import {
  AI_CONSENT_VERSION,
  type AiPriceTier,
  actualCredits,
  clampMaxTokens,
  findPriceRow,
  isSupportedCountry,
  PRICE_TABLE_VERSION,
  rediaccAiOn,
  worstCaseCredits,
} from '../../../packages/shared/src/ai-credits/index.js';
import {
  type AiProvider,
  type ProviderReport,
  parseProviderReport,
} from '../../../packages/shared/src/ai-credits/provider-report.js';
import type { HeartbeatEnv } from '../../../private/account/src/services/cron-heartbeat.js';
import {
  type AccessFacts,
  type CommitAnswer,
  DEFAULT_LIMITS,
  type GrantLot,
  HISTORY_FLUSH_BATCH,
  HISTORY_FLUSH_MAX_MISSES,
  HISTORY_RETRY_MS,
  type HistoryRow,
  type LedgerLimits,
  type LedgerSql,
  num,
  PAUSE_CACHE_MS,
  RESERVATION_TTL_MS,
  type RefusalCode,
  type ReserveAnswer,
  type ReserveRequest,
  SCHEMA,
  type TokenCounts,
  validUsage,
} from './credit-ledger-types.js';
import { ProviderHealth, providerObjectName } from './provider-health.js';

export {
  type CommitAnswer,
  DEFAULT_LIMITS,
  type GrantLot,
  HISTORY_RETRY_MS,
  type HistoryRow,
  type LedgerLimits,
  type LedgerSql,
  RESERVATION_TTL_MS,
  type ReserveAnswer,
  type ReserveRequest,
  type TokenCounts,
} from './credit-ledger-types.js';

/**
 * The per-org AI credit ledger (agent/plans/PLAN-console-ai-credits.md D4 to D6, D9, D10).
 *
 * `CreditLedgerCore` is the whole decision logic over a SQLite-shaped store, with every
 * method synchronous: a Durable Object runs one synchronous stretch without interleaving, so
 * concurrent reservations are decided one after the other against the same balance and can
 * never overdraw it. The class `CreditLedger` binds the core to Durable Object storage and D1
 * (the history rows and the global pause), and `CreditLedgerGate` is the only entrypoint the
 * proxy reaches: `reserve`, `commit`, `release` and `reportProvider`. Grants, refunds and switches are methods
 * of the Durable Object that only the account Worker's own routes call.
 */

/** The ledger's decision core over a SQL seam: reserve, commit and release, serialized by the caller. */
export class CreditLedgerCore {
  constructor(
    private readonly sql: LedgerSql,
    private readonly limits: LedgerLimits = DEFAULT_LIMITS
  ) {
    for (const statement of SCHEMA) this.sql.exec(statement);
    // Lots written before grant() normalised expiry may hold a raw '...:00Z'; rewrite them to the toISOString form the string comparison needs.
    this.sql.exec(
      "UPDATE lots SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', expires_at) WHERE expires_at NOT GLOB '*.[0-9][0-9][0-9]Z' AND strftime('%Y-%m-%dT%H:%M:%fZ', expires_at) IS NOT NULL"
    );
  }

  private one(query: string, ...bindings: unknown[]): Record<string, unknown> | undefined {
    return this.sql.exec(query, ...bindings).toArray()[0];
  }

  private flag(key: string): boolean {
    return this.one('SELECT value FROM meta WHERE key = ?', key)?.value === '1';
  }

  private setFlag(key: string, on: boolean): void {
    this.sql.exec('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, on ? '1' : '0');
  }

  setEntitled(on: boolean): void {
    this.setFlag('entitled', on);
  }

  setBlocked(on: boolean): void {
    this.setFlag('blocked', on);
  }

  meta(key: string): string | undefined {
    const value = this.one('SELECT value FROM meta WHERE key = ?', key)?.value;
    return value === undefined || value === null ? undefined : String(value);
  }

  setMeta(key: string, value: string): void {
    this.sql.exec('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)', key, value);
  }

  /** Takes what the account server read, unless a later reading came first. False when it was too old. */
  setAccess(facts: AccessFacts): boolean {
    if (facts.asOf < num(this.meta('access_as_of'))) return false;
    this.setMeta('access_as_of', String(facts.asOf));
    this.setMeta('country', facts.country ?? '');
    this.setMeta(
      'consent_version',
      facts.consentVersion === null ? '' : String(facts.consentVersion)
    );
    return true;
  }

  /** Credits of unexpired lots, before open reservations. */
  private lotCredits(nowIso: string): number {
    return num(
      this.one(
        'SELECT COALESCE(SUM(credits_remaining), 0) AS c FROM lots WHERE expires_at > ?',
        nowIso
      )?.c
    );
  }

  private reservedCredits(): number {
    return num(this.one('SELECT COALESCE(SUM(credits), 0) AS c FROM reservations')?.c);
  }

  /** Available balance: unexpired lots minus open reservations. */
  balance(nowIso: string): number {
    return Math.max(0, this.lotCredits(nowIso) - this.reservedCredits());
  }

  /** Adds a lot; a repeated id changes nothing, so a retried grant never doubles. */
  grant(lot: GrantLot): void {
    if (!Number.isInteger(lot.credits) || lot.credits < 1) {
      throw new RangeError(
        `a lot grants a whole number of credits of at least 1, got ${lot.credits}`
      );
    }
    // Expiry is compared as a string against toISOString() output, so it is stored in that one form: '...:00Z' without milliseconds would sort after the same-second now.
    const expires = new Date(lot.expiresAt);
    if (Number.isNaN(expires.getTime())) {
      throw new RangeError(`a lot expires at a valid timestamp, got ${lot.expiresAt}`);
    }
    this.sql.exec(
      'INSERT OR IGNORE INTO lots (id, credits_granted, credits_remaining, expires_at, payment_reference) VALUES (?, ?, ?, ?, ?)',
      lot.id,
      lot.credits,
      lot.credits,
      expires.toISOString(),
      lot.paymentReference
    );
  }

  /**
   * Zeroes the unused part of an unexpired lot and returns it. Refused with null when the lot is
   * unknown or expired, or when open reservations hold part of the balance it would take.
   */
  refundLot(lotId: string, nowIso: string): number | null {
    const lot = this.one(
      'SELECT credits_remaining AS r, expires_at AS e FROM lots WHERE id = ?',
      lotId
    );
    if (!lot || String(lot.e) <= nowIso) return null;
    const unused = num(lot.r);
    if (this.balance(nowIso) < unused) return null;
    this.sql.exec('UPDATE lots SET credits_remaining = 0 WHERE id = ?', lotId);
    return unused;
  }

  /**
   * Adds `credits` back to an unexpired lot (the reconcile's correction toward the gateway's real
   * cost) and returns the credits applied: 0 for an unknown or expired lot or a non-positive or
   * fractional amount, which the reconcile reads as definitive. A reservation is adjusted once: a
   * repeated call for it changes nothing and returns what the first one applied, so a caller that
   * never saw the answer can ask again. That memory is one small row per corrected reservation and
   * is kept, since the reconcile may ask again at any later time.
   * A call that names no reservation throws: it would share its stored answer with every other.
   */
  adjustLot(lotId: string, credits: number, nowIso: string, reservationId: string): number {
    if (!reservationId) throw new Error('adjustLot needs the id of the reservation it adjusts');
    const key = `adjusted:${reservationId}`;
    const before = this.one('SELECT value FROM meta WHERE key = ?', key);
    if (before) return num(before.value);
    if (!Number.isInteger(credits) || credits < 1) return 0;
    const lot = this.one('SELECT expires_at AS e FROM lots WHERE id = ?', lotId);
    if (!lot || String(lot.e) <= nowIso) return 0;
    this.sql.exec(
      'UPDATE lots SET credits_remaining = credits_remaining + ? WHERE id = ?',
      credits,
      lotId
    );
    this.sql.exec('INSERT INTO meta (key, value) VALUES (?, ?)', key, String(credits));
    return credits;
  }

  /**
   * Zeroes the unused credits of a lapsed (expired) lot and returns what it held. Idempotent: a
   * second call finds nothing and returns 0, and an unknown lot or one still unexpired returns 0
   * and changes nothing.
   */
  lapseLot(lotId: string, nowIso: string): number {
    const lot = this.one(
      'SELECT credits_remaining AS r, expires_at AS e FROM lots WHERE id = ?',
      lotId
    );
    if (!lot || String(lot.e) > nowIso) return 0;
    const held = num(lot.r);
    if (held > 0) this.sql.exec('UPDATE lots SET credits_remaining = 0 WHERE id = ?', lotId);
    return held;
  }

  /**
   * Why a conversation takes no further call that can cost `credits` (worstCaseCredits), if it does not.
   * It ends once its calls have cost the cap, a call still open counted at its worst case; the last call
   * let in can pass the cap, by no more than its own worst case. It ends too after a few declined calls,
   * which are charged nothing.
   */
  private conversationRefusal(conversationId: string, credits: number): RefusalCode | undefined {
    const known = this.one('SELECT calls FROM conversations WHERE id = ?', conversationId);
    if (num(known?.calls) >= this.limits.loopDepth) return 'LOOP_DEPTH';
    const declines = this.one(
      'SELECT calls FROM declines WHERE conversation_id = ?',
      conversationId
    );
    if (num(declines?.calls) >= this.limits.declinedCalls) return 'DECLINED_CALLS';
    const spent = this.one(
      'SELECT credits FROM conversation_costs WHERE conversation_id = ?',
      conversationId
    );
    const open = this.one(
      'SELECT COALESCE(SUM(credits), 0) AS c FROM reservations WHERE conversation_id = ?',
      conversationId
    );
    const cap = this.limits.conversationCreditCap;
    return credits > cap || num(spent?.credits) + num(open?.c) >= cap
      ? 'CONVERSATION_TOKEN_CAP'
      : undefined;
  }

  /** Why the org may make no call at all, whatever it asks for. */
  private orgRefusal(globalPaused: boolean): RefusalCode | undefined {
    if (!this.flag('entitled')) return 'PLAN_NOT_ENTITLED';
    if (this.flag('blocked')) return 'ORG_BLOCKED';
    if (globalPaused) return 'GLOBAL_PAUSED';
    // An org the account server never told us about has no version here, and neither has one that accepted an older text.
    if (this.meta('consent_version') !== String(AI_CONSENT_VERSION)) return 'CONSENT_REQUIRED';
    const country = this.meta('country');
    if (!country) return 'COUNTRY_UNKNOWN';
    return isSupportedCountry(country) ? undefined : 'COUNTRY_NOT_SUPPORTED';
  }

  reserve(req: ReserveRequest, nowMs: number, globalPaused: boolean): ReserveAnswer {
    const nowIso = new Date(nowMs).toISOString();
    const refused = this.orgRefusal(globalPaused);
    if (refused) return { ok: false, code: refused };
    const row = findPriceRow(req.model);
    if (!row) return { ok: false, code: 'MODEL_NOT_ALLOWED' };

    const maxTokens = clampMaxTokens(row, req.maxTokens);
    const credits = worstCaseCredits(row, req.bodyBytes, req.maxTokens);

    const ended = this.conversationRefusal(req.conversationId, credits);
    if (ended) return { ok: false, code: ended };
    const open = num(this.one('SELECT COUNT(*) AS c FROM reservations')?.c);
    if (open >= this.limits.maxStreams) return { ok: false, code: 'TOO_MANY_STREAMS' };
    const today = num(
      this.one('SELECT credits FROM daily WHERE day = ?', nowIso.slice(0, 10))?.credits
    );
    if (today + this.reservedCredits() + credits > this.limits.dailyCreditCap) {
      return { ok: false, code: 'DAILY_CAP' };
    }
    if (this.balance(nowIso) < credits) return { ok: false, code: 'INSUFFICIENT_CREDITS' };

    this.sql.exec(
      'INSERT INTO reservations (id, credits, user_id, conversation_id, model, tier, est_tokens, price_version, created_ms) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)',
      req.reservationId,
      credits,
      req.userId,
      req.conversationId,
      req.model,
      row.tier,
      PRICE_TABLE_VERSION,
      nowMs
    );
    this.sql.exec(
      'INSERT INTO conversations (id, tokens, calls) VALUES (?, 0, 1) ON CONFLICT(id) DO UPDATE SET calls = calls + 1',
      req.conversationId
    );
    return {
      ok: true,
      reservationId: req.reservationId,
      credits,
      maxTokens,
      priceVersion: PRICE_TABLE_VERSION,
    };
  }

  /** Counts a call the model declined against its conversation. */
  private countDecline(conversationId: string, usage: TokenCounts | undefined): void {
    if (usage?.declined !== true) return;
    this.sql.exec(
      'INSERT INTO declines (conversation_id, calls) VALUES (?, 1) ON CONFLICT(conversation_id) DO UPDATE SET calls = calls + 1',
      conversationId
    );
  }

  /** Frees a reservation without charging, for a call that never reached the provider. */
  release(reservationId: string): boolean {
    const found = this.one(
      'SELECT id, conversation_id AS c FROM reservations WHERE id = ?',
      reservationId
    );
    if (!found) return false;
    this.sql.exec('DELETE FROM reservations WHERE id = ?', reservationId);
    this.sql.exec(
      'UPDATE conversations SET calls = MAX(calls - 1, 0) WHERE id = ?',
      String(found.c)
    );
    return true;
  }

  /**
   * Charges the usage the stream reported, or the whole reservation when it reported none, and
   * frees the rest. Lots are consumed earliest expiry first and never below zero: what the
   * unexpired lots cannot cover is not charged.
   */
  commit(reservationId: string, usage: TokenCounts | undefined, nowMs: number): CommitAnswer {
    const nowIso = new Date(nowMs).toISOString();
    const res = this.one('SELECT * FROM reservations WHERE id = ?', reservationId);
    if (!res) return { ok: false, code: 'RESERVATION_UNKNOWN' };
    const model = String(res.model);
    const row = findPriceRow(model);
    // Usage the stream reported is trusted only as whole non-negative counts: a negative or fractional count would charge a negative amount and credit the daily counter back, so such a report is charged as no report, in full.
    const reported = validUsage(usage) ? usage : undefined;
    const want = reported && row ? actualCredits(row, reported) : num(res.credits);
    this.sql.exec('DELETE FROM reservations WHERE id = ?', reservationId);

    let left = Math.min(want, this.lotCredits(nowIso));
    const charged = left;
    let firstLot: string | null = null;
    const lots = this.sql
      .exec(
        'SELECT id, credits_remaining AS r FROM lots WHERE expires_at > ? AND credits_remaining > 0 ORDER BY expires_at ASC, id ASC',
        nowIso
      )
      .toArray();
    for (const lot of lots) {
      if (left <= 0) break;
      const take = Math.min(left, num(lot.r));
      this.sql.exec(
        'UPDATE lots SET credits_remaining = credits_remaining - ? WHERE id = ?',
        take,
        String(lot.id)
      );
      firstLot ??= String(lot.id);
      left -= take;
    }

    const inputTokens = reported?.promptTokens ?? 0;
    const outputTokens = reported?.completionTokens ?? 0;
    this.sql.exec(
      'INSERT INTO daily (day, credits) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET credits = credits + ?',
      nowIso.slice(0, 10),
      charged,
      charged
    );
    this.sql.exec(
      'INSERT INTO conversation_costs (conversation_id, credits) VALUES (?, ?) ON CONFLICT(conversation_id) DO UPDATE SET credits = credits + excluded.credits',
      String(res.conversation_id),
      want
    );
    this.countDecline(String(res.conversation_id), reported);
    return {
      ok: true,
      charged,
      balance: this.balance(nowIso),
      history: {
        kind: 'commit',
        credits: -charged,
        lotId: firstLot,
        reservationId,
        userId: String(res.user_id),
        conversationId: String(res.conversation_id),
        model,
        tier: String(res.tier) as AiPriceTier,
        inputTokens,
        outputTokens,
        priceVersion: num(res.price_version),
        createdAt: nowIso,
      },
    };
  }

  /** Commits in full every reservation older than the TTL (D6) and returns their history rows. */
  expireReservations(nowMs: number): HistoryRow[] {
    const stale = this.sql
      .exec('SELECT id FROM reservations WHERE created_ms <= ?', nowMs - RESERVATION_TTL_MS)
      .toArray();
    const rows: HistoryRow[] = [];
    for (const { id } of stale) {
      const answer = this.commit(String(id), undefined, nowMs);
      if (answer.ok) rows.push(answer.history);
    }
    return rows;
  }

  /** Keeps a history row whose D1 write failed, under the id it will be written with, until a retry lands it. */
  queueHistory(id: string, orgId: string, row: HistoryRow): void {
    this.sql.exec(
      'INSERT OR REPLACE INTO history_outbox (id, org_id, row_json) VALUES (?, ?, ?)',
      id,
      orgId,
      JSON.stringify(row)
    );
  }

  /** The oldest rows still waiting for their D1 write. */
  pendingHistory(limit: number): { id: string; orgId: string; row: HistoryRow }[] {
    return this.sql
      .exec('SELECT id, org_id, row_json FROM history_outbox ORDER BY rowid ASC LIMIT ?', limit)
      .toArray()
      .map((r) => ({
        id: String(r.id),
        orgId: String(r.org_id),
        row: JSON.parse(String(r.row_json)) as HistoryRow,
      }));
  }

  hasPendingHistory(): boolean {
    return this.one('SELECT 1 AS x FROM history_outbox LIMIT 1') !== undefined;
  }

  dropHistory(id: string): void {
    this.sql.exec('DELETE FROM history_outbox WHERE id = ?', id);
  }

  /** When the alarm should next fire: the oldest open reservation's expiry, or null with none open. */
  nextExpiryMs(): number | null {
    const oldest = this.one('SELECT MIN(created_ms) AS m FROM reservations')?.m;
    return oldest === null || oldest === undefined ? null : num(oldest) + RESERVATION_TTL_MS;
  }
}

export interface CreditLedgerEnv extends HeartbeatEnv {
  DB: D1Database;
  REGION?: string;
  /** Var: `on` lets calls of Rediacc AI through; anything else, or no var, refuses them all (`rediaccAiOn`). */
  REDIACC_AI?: string;
  CREDIT_LEDGER?: DurableObjectNamespace<CreditLedger>;
}

/** The Durable Object of one org (`idFromName(orgId)`), SQLite-backed. */
export class CreditLedger extends DurableObject<CreditLedgerEnv> {
  private readonly core: CreditLedgerCore;
  private pauseCache: { at: number; paused: boolean } | undefined;
  private providerHealth: ProviderHealth | undefined;

  constructor(ctx: DurableObjectState, env: CreditLedgerEnv) {
    super(ctx, env);
    this.core = new CreditLedgerCore(ctx.storage.sql as unknown as LedgerSql);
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

  /** One history row into D1; false when the write failed. The id is the row's own, and an id already there is left alone, so a retry after an unseen success never doubles. */
  private async insertHistory(id: string, orgId: string, row: HistoryRow): Promise<boolean> {
    try {
      await this.env.DB.prepare(
        'INSERT OR IGNORE INTO ai_credit_ledger (id, org_id, kind, credits, lot_id, reservation_id, user_id, conversation_id, model, tier, input_tokens, output_tokens, price_version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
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
          row.model,
          row.tier,
          row.inputTokens,
          row.outputTokens,
          row.priceVersion,
          row.createdAt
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
      this.core.queueHistory(id, orgId, row);
      if (++misses >= HISTORY_FLUSH_MAX_MISSES) return;
    }
  }

  /** A charge is already applied when its row is written, so a failed write is kept in the outbox and the alarm retries it. */
  private async record(orgId: string, rows: HistoryRow[]): Promise<void> {
    await this.flushHistory();
    for (const row of rows) {
      const id = crypto.randomUUID();
      if (!(await this.insertHistory(id, orgId, row))) this.core.queueHistory(id, orgId, row);
    }
    if (this.core.hasPendingHistory()) {
      const at = Date.now() + HISTORY_RETRY_MS;
      const armed = await this.ctx.storage.getAlarm();
      if (armed === null || armed > at) await this.ctx.storage.setAlarm(at);
    }
  }

  async reserve(req: ReserveRequest): Promise<ReserveAnswer> {
    if (!rediaccAiOn(this.env.REDIACC_AI)) return { ok: false, code: 'SWITCHED_OFF' };
    const paused = await this.paused(Date.now());
    // Synchronous from here: no other call interleaves between the checks and the insert.
    const answer = this.core.reserve(req, Date.now(), paused);
    if (answer.ok && (await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(Date.now() + RESERVATION_TTL_MS);
    }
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

  /** Pushed by the account server when the org accepts or withdraws, and again every night. */
  setAccess(facts: AccessFacts): boolean {
    return this.core.setAccess(facts);
  }

  /** Pushed at once by the account routes when the org switch changes (D10). */
  setBlocked(on: boolean): void {
    this.core.setBlocked(on);
  }

  balance(): number {
    return this.core.balance(new Date().toISOString());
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
    const expiry = this.core.nextExpiryMs();
    const retry = this.core.hasPendingHistory() ? Date.now() + HISTORY_RETRY_MS : null;
    const next = expiry !== null && retry !== null ? Math.min(expiry, retry) : (expiry ?? retry);
    if (next !== null) await this.ctx.storage.setAlarm(next);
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
