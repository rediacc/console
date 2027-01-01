import type { LedgerSql } from './credit-ledger-types.js';
import { num } from './credit-ledger-types.js';

/**
 * What the ledger forgets, and when (Privacy Policy: 400 days). Everything here that names a conversation or a person:
 *
 * - `conversations`, `conversation_costs` and `declines`, one row per conversation: gone FORGET_AFTER_MS after the
 *   conversation's last call. A refused call is none. The limits of a conversation count from nothing after that.
 * - `adjusted:<reservation>` in `meta`, the memory that a call was corrected: the same time after the correction. The
 *   reconcile asks again for two weeks at most (CATCH_UP_DAYS, LAST_WORD_NIGHTS), so no repeat comes later.
 * - `history_outbox`, a charge D1 has not taken: it normally leaves within minutes. One D1 never takes keeps its
 *   amounts and loses the person and the conversation after the same time.
 * - `reservations` name both and live ten minutes; the alarm ends them.
 *
 * Kept: `refunded:<lot>`, since a refund may be asked again at any time and a lot names nobody; `daily` and the switches
 * in `meta`, which are about the organization; and every row of `lots`, spent and expired ones too. The nightly run
 * hands the open lots over again, also beside a grant that is being made, and `grant` takes a lot once only because its
 * row is still here.
 *
 * THE TIME of each is a row of its own in `last_use`, a new table: no other table changes, and a Worker rolled back
 * does not see it. Rows without a time, from before or from a rolled back Worker, get the time of the pass that finds
 * them, so they are kept 400 days from then and never go too early.
 */
const DAY_MS = 86_400_000;
export const FORGET_AFTER_MS = 400 * DAY_MS;
/** The object wakes at least this often while it has something to forget, so an alarm never lies far ahead: a Worker rolled back to before this pass takes an armed alarm for the one that ends a dead call. */
const WAKE_WITHIN_MS = DAY_MS;
/** And no more often than this, however many conversations end one after the other. */
const WAKE_APART_MS = 3_600_000;
const FORGET_BATCH = 1000;

const CONVERSATION = 'conversation:';
export const ADJUSTED = 'adjusted:';

/** The tables with one row per conversation, and the column that names it. */
const PER_CONVERSATION = [
  ['conversations', 'id'],
  ['conversation_costs', 'conversation_id'],
  ['declines', 'conversation_id'],
] as const;

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS last_use (key TEXT PRIMARY KEY, at_ms INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS idx_last_use_at ON last_use (at_ms)',
] as const;

export class LedgerRetention {
  constructor(private readonly sql: LedgerSql) {
    for (const statement of SCHEMA) this.sql.exec(statement);
  }

  private used(key: string, nowMs: number): void {
    this.sql.exec(
      'INSERT INTO last_use (key, at_ms) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET at_ms = MAX(at_ms, excluded.at_ms)',
      key,
      nowMs
    );
  }

  /** A call of the conversation was let through or ended. */
  called(conversationId: string, nowMs: number): void {
    this.used(CONVERSATION + conversationId, nowMs);
  }

  /** The correction under this key of `meta` was applied. */
  corrected(key: string, nowMs: number): void {
    this.used(key, nowMs);
  }

  /** Gives a time to every row that has none. Reads them all, so once a UTC day. */
  private adopt(nowMs: number): void {
    const day = new Date(nowMs).toISOString().slice(0, 10);
    const [last] = this.sql.exec("SELECT value FROM meta WHERE key = 'adopted_on'").toArray();
    if (last?.value === day) return;
    const add = 'INSERT OR IGNORE INTO last_use (key, at_ms)';
    for (const [table, id] of PER_CONVERSATION) {
      this.sql.exec(`${add} SELECT ? || ${id}, ? FROM ${table}`, CONVERSATION, nowMs);
    }
    this.sql.exec(
      `${add} SELECT key, ? FROM meta WHERE substr(key, 1, ?) = ?`,
      nowMs,
      ADJUSTED.length,
      ADJUSTED
    );
    this.sql.exec("INSERT OR REPLACE INTO meta (key, value) VALUES ('adopted_on', ?)", day);
  }

  private drop(key: string): void {
    if (key.startsWith(CONVERSATION)) {
      const id = key.slice(CONVERSATION.length);
      for (const [table, column] of PER_CONVERSATION) {
        this.sql.exec(`DELETE FROM ${table} WHERE ${column} = ?`, id);
      }
    } else {
      this.sql.exec('DELETE FROM meta WHERE key = ?', key);
    }
    this.sql.exec('DELETE FROM last_use WHERE key = ?', key);
  }

  /** Forgets what is due, FORGET_BATCH a pass. A conversation with an open call is in use, whatever its time says. */
  forget(nowMs: number): void {
    this.adopt(nowMs);
    const due = nowMs - FORGET_AFTER_MS;
    const keys = this.sql
      .exec(
        'SELECT key FROM last_use WHERE at_ms <= ? AND key NOT IN (SELECT ? || conversation_id FROM reservations) ORDER BY at_ms LIMIT ?',
        due,
        CONVERSATION,
        FORGET_BATCH
      )
      .toArray();
    for (const { key } of keys) this.drop(String(key));
    this.sql.exec(
      "UPDATE history_outbox SET row_json = json_set(row_json, '$.userId', NULL, '$.conversationId', NULL) WHERE json_extract(row_json, '$.createdAt') <= ? AND json_extract(row_json, '$.userId') IS NOT NULL",
      new Date(due).toISOString()
    );
  }

  /** When the object has to wake for the next `forget`, or null while there is nothing to forget. */
  nextMs(nowMs: number): number | null {
    const [oldest] = this.sql.exec('SELECT MIN(at_ms) AS m FROM last_use').toArray();
    if (oldest?.m === null || oldest?.m === undefined) return null;
    const due = num(oldest.m) + FORGET_AFTER_MS;
    return Math.min(Math.max(due, nowMs + WAKE_APART_MS), nowMs + WAKE_WITHIN_MS);
  }
}
