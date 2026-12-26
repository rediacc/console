/**
 * What a company's account server learns of its own AI calls from the gateway log (docs/agent-reference/cloudflare-spend.md,
 * "The nightly check of a company"). The Worker `ai-costs-<region>` (workers/proxy/src/ai-costs.ts) answers it and
 * holds the token that reads the log, which carries the calls of every company; a company holds only a binding to that
 * Worker, whose deploy-time props name the company.
 */

/** The most log entries one page covers, Cloudflare's own bound. */
export const COST_LOG_PAGE_SIZE = 50;

/** One logged call of the company, reduced to what the nightly check joins on: no user, conversation, model or text. */
export interface CostLogRow {
  reservationId: string | null;
  orgId: string | null;
  /** The provider's cost in USD as the gateway logged it, or null when the entry names none. */
  cost: number | null;
  /** The gateway logged the call as failed. */
  failed: boolean;
}

export type CostLogRefusal =
  /** The binding names no company: a shared server, or a config that was not generated. */
  | 'NO_COMPANY'
  /** Not a whole UTC day of the last ten. */
  | 'BAD_DAY'
  | 'BAD_PAGE'
  /** Cloudflare refuses the token's calls for `retryAfterS` seconds. */
  | 'RATE_LIMITED'
  /** The Worker lacks its settings, or Cloudflare answered with an error. */
  | 'LOG_UNAVAILABLE';

export type CostLogPage =
  | {
      ok: true;
      rows: CostLogRow[];
      /** Another page follows, whatever the number of rows on this one. */
      more: boolean;
      /** Cloudflare says its listing leaves logs out. */
      truncated: boolean;
    }
  | { ok: false; reason: CostLogRefusal; retryAfterS?: number };

/** The `AiCosts` entrypoint as a service binding exposes it. No argument names a company. */
export interface CostLog {
  /** Page `page`, from 1, of the calls of UTC day `day` (`YYYY-MM-DD`). */
  page(day: string, page: number): Promise<CostLogPage>;
}
