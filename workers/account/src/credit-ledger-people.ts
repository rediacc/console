/**
 * What an org's credit ledger does when a person or the org itself is deleted. The account server asks for both in its nightly
 * deletion of closed accounts (private/account/src/services/account-lifecycle/ai-ledger-end.ts), before it touches its own rows.
 *
 * A person: an open call and a charge that waits for D1 carry the user id, and would write it into the history again after
 * the person is gone. Both lose it, and the conversation with it. Credits, caps and order do not change. The counters of a
 * conversation stay: they hold its random id and a number, and no row says any more whose conversation it was.
 *
 * An org: what is left of each lot is read first and written down by the account server, then everything goes.
 */
import { type LedgerSql, num } from './credit-ledger-types.js';

/** Every table of the object (SCHEMA in credit-ledger-types.ts and in credit-ledger-retention.ts); the test compares the two. */
export const LEDGER_TABLES = [
  'lots',
  'reservations',
  'daily',
  'conversations',
  'conversation_costs',
  'declines',
  'meta',
  'history_outbox',
  'last_use',
] as const;

/** Who a history row names once the person is gone. */
export const NOBODY = { userId: null, conversationId: null } as const;

/** Takes the person out of every row that is still to be written. */
export function forgetPerson(sql: LedgerSql, userId: string): void {
  // The empty name, since the column takes no null; `commit` writes neither it nor the conversation into the history.
  sql.exec("UPDATE reservations SET user_id = '' WHERE user_id = ?", userId);
  sql.exec(
    "UPDATE history_outbox SET row_json = json_set(row_json, '$.userId', NULL, '$.conversationId', NULL) WHERE json_extract(row_json, '$.userId') = ?",
    userId
  );
}

/** The keys of `meta` under which the ledger remembers what a refund and an expiry of a lot took. */
export const REFUNDED = 'refunded:';
export const LAPSED = 'lapsed:';

/** What became of a lot, but for what was used of it. */
export interface LotEnd {
  id: string;
  /** Nobody has used it. */
  left: number;
  /** Taken by a refund and by the expiry. The ledger takes them first, so the database can still miss them. */
  refunded: number;
  lapsed: number;
}

export function creditsLeft(sql: LedgerSql): LotEnd[] {
  return sql
    .exec(
      `SELECT id, credits_remaining AS r,
        coalesce((SELECT value FROM meta WHERE key = ? || lots.id), 0) AS refunded,
        coalesce((SELECT value FROM meta WHERE key = ? || lots.id), 0) AS lapsed
      FROM lots ORDER BY id`,
      REFUNDED,
      LAPSED
    )
    .toArray()
    .map((lot) => ({
      id: String(lot.id),
      left: num(lot.r),
      refunded: num(lot.refunded),
      lapsed: num(lot.lapsed),
    }));
}

/** Empties the ledger. Without its switches it refuses every call, as one that was never told of a plan. */
export function eraseLedger(sql: LedgerSql): void {
  for (const table of LEDGER_TABLES) sql.exec(`DELETE FROM ${table}`);
}
