/**
 * Counting and deleting entries in the logs of our Cloudflare AI gateways: the one implementation behind the nightly clean-up
 * (ai-log-cleanup.ts) and the run by hand (scripts/ops/ai-gateway-logs.ts).
 *
 * WHY. Cloudflare keeps the log until somebody deletes it (Legacy Logs,
 * https://developers.cloudflare.com/ai-gateway/observability/logging/legacy-logs/, read 2026-12-25). Its own automatic deletion goes
 * by the number of entries, not by their age, and no binding of a Worker deletes a log entry. So it takes a token, and the narrowest
 * right that deletes is AI Gateway Write.
 *
 * NOTHING IS TAKEN ON TRUST. A refusal and an answer without a list or a count are errors, never "nothing to delete".
 * Cloudflare's page does not say what a call with a filter it does not understand does, so before the first delete the newest
 * matching entry must be older than the limit, and the first delete takes ONE entry: when the entries inside the limit became
 * fewer by it, the run stops there. No call asks for more entries than a read just counted as old; they go oldest first, so a
 * delete that keeps to the order and not to the filter still takes no newer one.
 */

import { WK_CF_API_BASE } from '../../../packages/shared/src/config/well-known.generated.js';
import { isRecord } from './ai-egress-answer';
import { DAY_MS, READ_BACK_DAYS } from './ai-log-days';

/** The most entries one call deletes (https://developers.cloudflare.com/api/resources/ai_gateway/subresources/logs/methods/delete/, read 2026-12-25). */
const BATCH = 10_000;
/** A million entries a night, far under what a Worker may ask in one run. */
const MAX_CALLS = 100;
/** How often, and how long apart, a read is repeated after a delete whose effect it does not show yet. */
const RECHECKS = 6;
const RECHECK_MS = 5000;
const TIMEOUT_MS = 30_000;
/** A gateway of our config keeps at least this much, whoever runs the command: the check of the costs reads it. */
const MIN_KEEP_DAYS = READ_BACK_DAYS + 4;

/** An answer that cannot be trusted, or a step that failed. Its text never carries the token. */
export class LogError extends Error {}

export type Sleep = (ms: number) => Promise<void>;
const sleepFor: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export interface Found {
  entries: number;
  /** The time of the first entry in the order asked for, null when there is none. */
  first: string | null;
}

/** The oldest time that stays, as the log writes its times. Throws for a limit that would take what is still read. */
export function limitFor(gateway: string, days: number, known: readonly string[], nowMs: number) {
  const least = known.includes(gateway) ? MIN_KEEP_DAYS : 0;
  if (!(Number.isInteger(days) && days >= least)) {
    throw new LogError(`${gateway} keeps at least ${least} days`);
  }
  return new Date(nowMs - days * DAY_MS).toISOString();
}

/** The AI gateways of the account, by one token. */
export class AiGateways {
  private readonly base: string;

  constructor(
    accountId: string,
    private readonly token: string,
    readonly sleep: Sleep = sleepFor
  ) {
    this.base = `${WK_CF_API_BASE}/accounts/${encodeURIComponent(accountId)}/ai-gateway/gateways`;
  }

  async send(method: 'GET' | 'DELETE', path: string, query: Record<string, string>) {
    const answer = await fetch(`${this.base}${path}?${new URLSearchParams(query)}`, {
      method,
      headers: { authorization: `Bearer ${this.token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((error: unknown) => {
      throw new LogError(`no answer (${error instanceof Error ? error.name : 'unknown'})`);
    });
    const body: unknown = await answer.json().catch(() => null);
    if (!isRecord(body) || body.success !== true) {
      throw new LogError(`Cloudflare refused a ${method} (HTTP ${answer.status}${words(body)})`);
    }
    return body;
  }

  async names(): Promise<string[]> {
    const names: string[] = [];
    let pages = 1;
    for (let page = 1; page <= pages; page++) {
      const query = { per_page: '100', page: String(page) };
      const { result, result_info: info } = await this.send('GET', '', query);
      if (!Array.isArray(result)) throw new LogError('Cloudflare answered no list of gateways');
      names.push(...result.filter(isRecord).map((one) => String(one.id)));
      if (isRecord(info) && typeof info.total_pages === 'number') pages = info.total_pages;
    }
    return names;
  }

  log(gateway: string, limit: string): GatewayLog {
    return new GatewayLog(this, gateway, limit);
  }
}

function words(body: unknown): string {
  const errors = isRecord(body) && Array.isArray(body.errors) ? body.errors : [];
  const said = errors.flatMap((e) => (isRecord(e) && e.message ? [String(e.message)] : []));
  return said.length > 0 ? `: ${said.join('; ')}` : '';
}

/** The log of one gateway, seen from one limit in time. */
export class GatewayLog {
  constructor(
    private readonly gateways: AiGateways,
    private readonly gateway: string,
    private readonly limit: string
  ) {}

  private query(operator: 'lt' | 'gt', direction: 'asc' | 'desc') {
    return {
      filters: JSON.stringify([{ key: 'created_at', operator, value: [this.limit] }]),
      order_by: 'created_at',
      order_by_direction: direction,
    };
  }

  private get path(): string {
    return `/${encodeURIComponent(this.gateway)}/logs`;
  }

  private async find(operator: 'lt' | 'gt', direction: 'asc' | 'desc'): Promise<Found> {
    const query = { ...this.query(operator, direction), per_page: '1' };
    const { result, result_info: info } = await this.gateways.send('GET', this.path, query);
    if (!Array.isArray(result)) throw new LogError('the log answered no list');
    const count = isRecord(info) ? info.total_count : undefined;
    if (typeof count !== 'number') throw new LogError('the log answered no count');
    if (count > 0 !== result.length > 0) {
      throw new LogError(`the log counts ${count} entries and shows none, or the reverse`);
    }
    if (count === 0) return { entries: 0, first: null };
    const [entry]: unknown[] = result;
    const first = isRecord(entry) ? entry.created_at : undefined;
    if (typeof first !== 'string') throw new LogError('a log entry has no time');
    return { entries: count, first };
  }

  /** The entries before the limit, with the oldest one. */
  old(): Promise<Found> {
    return this.find('lt', 'asc');
  }

  /** The entries inside the limit, with the newest one. */
  kept(): Promise<Found> {
    return this.find('gt', 'desc');
  }

  /** The newest entry a delete would take. Throws when it is not before the limit. */
  async newestOld(): Promise<string | null> {
    const { first } = await this.find('lt', 'desc');
    if (first !== null && first >= this.limit) {
      throw new LogError('the filter for old entries also finds one newer than the limit');
    }
    return first;
  }

  /** Deletes the entries before the limit and answers how many went. */
  async clean(): Promise<number> {
    const { entries } = await this.old();
    await this.newestOld();
    const kept = (await this.kept()).entries;
    let left = entries;
    for (let call = 0; left > 0; call++) {
      if (call === MAX_CALLS) throw new LogError(`${left} entries are left after ${call} calls`);
      const limit = String(call === 0 ? 1 : Math.min(BATCH, left));
      await this.gateways.send('DELETE', this.path, { ...this.query('lt', 'asc'), limit });
      const before = left;
      left = await this.after(before);
      if ((await this.kept()).entries < kept) {
        throw new LogError('a delete took a newer entry than the limit allows; stopped after it');
      }
      if (left >= before) throw new LogError(`a delete was accepted and ${left} are still there`);
    }
    return entries;
  }

  /** How many old entries are left, asked again while the delete does not show yet. */
  private async after(before: number): Promise<number> {
    let { entries } = await this.old();
    for (let i = 0; i < RECHECKS && entries >= before; i++) {
      await this.gateways.sleep(RECHECK_MS);
      ({ entries } = await this.old());
    }
    return entries;
  }
}
