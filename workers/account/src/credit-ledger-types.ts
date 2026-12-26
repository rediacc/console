import type { AiPriceTier } from '../../../packages/shared/src/ai-credits/index.js';

/**
 * Types, defaults, schema and small value checks of the per-org AI credit
 * ledger, split out of credit-ledger.ts to stay under the max-lines budget.
 * credit-ledger.ts re-exports the public names, so importers keep one path.
 */

export const DEFAULT_MAX_STREAMS = 3;
/** What one conversation may cost in credits, on any model: what 200,000 fresh input tokens of Claude Sonnet 5.6 cost. */
export const DEFAULT_CONVERSATION_CREDIT_CAP = 548;
/**
 * Model calls one conversation may make. The cap above is what ends a chat: a call that carries a tool list
 * of 20,000 tokens costs at least 3 credits, on Premium read from the cache and on Standard as fresh input, so
 * 200 of them reach it. This count stops what the cap does not see: calls that cost next to nothing, such as a
 * short loop or refused calls.
 */
export const DEFAULT_LOOP_DEPTH = 200;
/**
 * Calls the model may decline in one conversation before it takes no more. A declined call is charged
 * nothing while the provider may bill its prompt, about 0.05 USD for a tool list of 20,000 tokens
 * written to the cache. Five leave a person room to put a question another way and keep that near 0.25 USD.
 */
export const DEFAULT_DECLINED_CALLS = 5;
/** 20 USD of credit per org per UTC day; D5 names the cap without a number. */
export const DEFAULT_DAILY_CREDIT_CAP = 20_000;
/** A reservation uncommitted after this long is committed in full by the alarm (D6). */
export const RESERVATION_TTL_MS = 10 * 60 * 1000;
/** How long after a failed history write the alarm retries the rows still waiting (the outbox). */
export const HISTORY_RETRY_MS = 60 * 1000;
/** Outbox rows retried per flush, so one flush stays inside an invocation's subrequest budget. */
export const HISTORY_FLUSH_BATCH = 25;
export const HISTORY_FLUSH_MAX_MISSES = 3;
/** How long a read of the global pause (D10) is trusted. */
export const PAUSE_CACHE_MS = 30 * 1000;

export interface LedgerLimits {
  maxStreams: number;
  conversationCreditCap: number;
  loopDepth: number;
  declinedCalls: number;
  dailyCreditCap: number;
}

export const DEFAULT_LIMITS: LedgerLimits = {
  maxStreams: DEFAULT_MAX_STREAMS,
  conversationCreditCap: DEFAULT_CONVERSATION_CREDIT_CAP,
  loopDepth: DEFAULT_LOOP_DEPTH,
  declinedCalls: DEFAULT_DECLINED_CALLS,
  dailyCreditCap: DEFAULT_DAILY_CREDIT_CAP,
};

/** The slice of the Durable Object `SqlStorage` the core uses. */
export interface LedgerSql {
  exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] };
}

export type RefusalCode =
  | 'SWITCHED_OFF'
  | 'PLAN_NOT_ENTITLED'
  | 'ORG_BLOCKED'
  | 'GLOBAL_PAUSED'
  | 'CONSENT_REQUIRED'
  | 'COUNTRY_UNKNOWN'
  | 'COUNTRY_NOT_SUPPORTED'
  | 'MODEL_NOT_ALLOWED'
  | 'INSUFFICIENT_CREDITS'
  | 'DAILY_CAP'
  | 'TOO_MANY_STREAMS'
  | 'CONVERSATION_TOKEN_CAP'
  | 'LOOP_DEPTH'
  | 'DECLINED_CALLS';

/** What the account server knows of an org's right to call Rediacc AI beside its plan, as of one reading of its records. */
export interface AccessFacts {
  /** The version of the consent text the org has accepted and not withdrawn, or null. */
  consentVersion: number | null;
  /** The country of its billing address, ISO 3166-1 alpha-2 in capitals, or null. Whether it is supported is decided here. */
  country: string | null;
  /** When the records were read, in ms. A push older than the last one changes nothing, so a slow one never undoes a withdrawal. */
  asOf: number;
}

export interface ReserveRequest {
  reservationId: string;
  userId: string;
  conversationId: string;
  model: string;
  bodyBytes: number;
  /** Of `bodyBytes`, what the tool definitions take; a proxy from before does not say. */
  toolBytes?: number;
  maxTokens?: number;
}

export type ReserveAnswer =
  | { ok: true; reservationId: string; credits: number; maxTokens: number; priceVersion: number }
  /** With INSUFFICIENT_CREDITS alone `needed`, what this call would hold, and `balance`, what was left for it beside the calls still open. */
  | { ok: false; code: RefusalCode; needed?: number; balance?: number };

export interface TokenCounts {
  promptTokens: number;
  completionTokens: number;
  /** Prompt tokens read from the provider's prompt cache, priced at the row's cache read rate. */
  cacheReadTokens?: number;
  /** Prompt tokens written to the provider's prompt cache, priced at the row's cache write rate. */
  cacheWriteTokens?: number;
  /** The answer ended before its final counts: its reader left, and the output was `counted` by what had streamed or `capped`, or it broke off, the same two as `broken` and `broken-capped` (workers/proxy/src/ai-egress-answer.ts). */
  stopped?: 'counted' | 'capped' | 'broken' | 'broken-capped';
  /** The model declined the call before any output, so it is charged nothing and counts as declined. */
  declined?: boolean;
}

/** One committed change, as `ai_credit_ledger` takes it (private/account/src/db/schema.ts). */
export interface HistoryRow {
  kind: 'commit';
  credits: number;
  lotId: string | null;
  reservationId: string;
  /** Null, as the conversation, once the person was deleted (credit-ledger-people.ts) and in a row D1 has not taken for 400 days (credit-ledger-retention.ts). */
  userId: string | null;
  conversationId: string | null;
  model: string;
  tier: AiPriceTier;
  inputTokens: number;
  outputTokens: number;
  priceVersion: number;
  createdAt: string;
  /** How a call was booked that ended before its final counts; absent for every other call, and in a row queued before there was the word. */
  stopped?: 'counted' | 'capped' | 'broken' | 'broken-capped';
}

export type CommitAnswer =
  | { ok: true; charged: number; balance: number; history: HistoryRow }
  | { ok: false; code: 'RESERVATION_UNKNOWN' };

export interface GrantLot {
  id: string;
  credits: number;
  expiresAt: string;
  paymentReference: string;
}

/**
 * `reservations.est_tokens` and `conversations.tokens` held a conversation's use while its cap was counted in
 * tokens. Nothing reads them; they stay, at 0, so that a ledger made before still takes a row and the Worker can
 * be rolled back. A Worker rolled back to that time reads the 0 of every call made since, so its own cap no longer
 * ends those chats; the call count and the org's daily cap still do.
 */
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS lots (id TEXT PRIMARY KEY, credits_granted INTEGER NOT NULL, credits_remaining INTEGER NOT NULL, expires_at TEXT NOT NULL, payment_reference TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS reservations (id TEXT PRIMARY KEY, credits INTEGER NOT NULL, user_id TEXT NOT NULL, conversation_id TEXT NOT NULL, model TEXT NOT NULL, tier TEXT NOT NULL, est_tokens INTEGER NOT NULL, price_version INTEGER NOT NULL, created_ms INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS daily (day TEXT PRIMARY KEY, credits INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY, tokens INTEGER NOT NULL, calls INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS conversation_costs (conversation_id TEXT PRIMARY KEY, credits INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS declines (conversation_id TEXT PRIMARY KEY, calls INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS history_outbox (id TEXT PRIMARY KEY, org_id TEXT NOT NULL, row_json TEXT NOT NULL)`,
] as const;

export function wholeCount(value: unknown): boolean {
  return Number.isInteger(value) && (value as number) >= 0;
}

export function validUsage(usage: TokenCounts | undefined): usage is TokenCounts {
  return (
    usage !== undefined &&
    wholeCount(usage.promptTokens) &&
    wholeCount(usage.completionTokens) &&
    (usage.cacheReadTokens === undefined || wholeCount(usage.cacheReadTokens)) &&
    (usage.cacheWriteTokens === undefined || wholeCount(usage.cacheWriteTokens))
  );
}

export function num(value: unknown): number {
  return typeof value === 'number' ? value : Number(value ?? 0);
}
