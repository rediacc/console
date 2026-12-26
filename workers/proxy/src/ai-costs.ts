/**
 * `ai-costs-<region>` and `ai-costs-bench-<region>`: what the AI calls of ONE company cost, read from the region's AI Gateway log for the nightly check of that company's own account server.
 *
 * WHY A WORKER. The log holds the calls of every company of the region, and the token that reads it cannot be narrowed to one. So the token stays here, and a company's account Worker reaches this one by a service binding.
 *
 * WHO ASKS is the binding's deploy-time props, `{ companyId }`, read from `ctx.props` and never from an argument: a company's code can neither set nor change them, and a request that names a company has nowhere to put it. Without a company id there is no answer.
 *
 * WHAT IT ANSWERS is one page of one whole UTC day of the last ten: reservation id, org id, cost and failure of each call. The user, the conversation and the model stay here; prompts and answers are not in the log at all (`cf-aig-collect-log-payload: false`, ai-egress-upstream.ts).
 *
 * THE FILTER IS CHECKED AGAIN. Cloudflare filters a metadata key and a metadata value each on its own, so an entry that holds the company's id under another key passes it. Every entry is therefore compared here once more, on `company_id` alone.
 *
 * THE CRON. Once a night the Worker also deletes old entries of that log (ai-log-cleanup.ts), with a second token that nothing here knows.
 *
 * NO PUBLIC ADDRESS. There is no route, no workers.dev host and no preview URL (`rediacc_ci.deploy.deploy_ai_costs` refuses a config with one), and the default export answers 404.
 */

import { WorkerEntrypoint } from 'cloudflare:workers';
import {
  COST_LOG_PAGE_SIZE,
  type CostLog,
  type CostLogPage,
  type CostLogRefusal,
  type CostLogRow,
} from '../../../packages/shared/src/ai-credits/index.js';
import { WK_CF_API_BASE } from '../../../packages/shared/src/config/well-known.generated.js';
import { isRecord } from './ai-egress-answer';
import { type CleanUpEnv, cleanUp } from './ai-log-cleanup';
import { DAY_MS, READ_BACK_DAYS } from './ai-log-days';

interface AiCostsEnv {
  /** Secret: a Cloudflare token that reads AI Gateway logs. */
  AI_GATEWAY_LOGS_TOKEN?: string;
  /** Var: the gateway whose log is read, the one the company's proxy calls. */
  AI_GATEWAY_ID?: string;
  AI_GATEWAY_ACCOUNT_ID?: string;
}

/** A company's id, never `shared` or `bench` (enterprise/configs.py `COMPANY_ID_RE`). */
const COMPANY_ID_RE = /^c[0-9a-f]{6,}$/;
/** As many pages as the check reads of one day (ai-reconcile.service.ts `MAX_LOG_PAGES`). */
const MAX_PAGE = 1000;
/** Cloudflare refuses a token over its limit for up to five minutes. */
const RATE_LIMIT_WAIT_S = 300;

/** Whether `day` is a UTC day that is over and at most `READ_BACK_DAYS` days ago. */
function isReadableDay(day: unknown, nowMs: number): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const start = Date.parse(`${day}T00:00:00.000Z`);
  if (Number.isNaN(start) || new Date(start).toISOString().slice(0, 10) !== day) return false;
  const today = Math.floor(nowMs / DAY_MS) * DAY_MS;
  return start < today && start >= today - READ_BACK_DAYS * DAY_MS;
}

function metadataOf(raw: unknown): Record<string, unknown> {
  if (isRecord(raw)) return raw;
  if (typeof raw !== 'string') return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

const text = (value: unknown) => (typeof value === 'string' && value !== '' ? value : null);

/** The entry as the company may see it, or null when it is not the company's. */
function rowFor(companyId: string, entry: unknown): CostLogRow | null {
  if (!isRecord(entry)) return null;
  const metadata = metadataOf(entry.metadata);
  if (metadata.company_id !== companyId) return null;
  const { cost } = entry;
  return {
    reservationId: text(metadata.reservation_id),
    orgId: text(metadata.org_id),
    cost: typeof cost === 'number' && Number.isFinite(cost) ? cost : null,
    failed: entry.success === false,
  };
}

function logUrl(
  accountId: string,
  gatewayId: string,
  companyId: string,
  day: string,
  page: number
) {
  const url = new URL(
    `${WK_CF_API_BASE}/accounts/${encodeURIComponent(accountId)}/ai-gateway/gateways/${encodeURIComponent(gatewayId)}/logs`
  );
  const eq = (key: string, value: string) => ({ key, operator: 'eq', value: [value] });
  url.searchParams.set('start_date', `${day}T00:00:00.000Z`);
  url.searchParams.set('end_date', `${day}T23:59:59.999Z`);
  url.searchParams.set('per_page', String(COST_LOG_PAGE_SIZE));
  url.searchParams.set('page', String(page));
  url.searchParams.set(
    'filters',
    JSON.stringify([eq('metadata.key', 'company_id'), eq('metadata.value', companyId)])
  );
  return url;
}

/** Why a call cannot be answered as asked, or null. */
function refusalOf(companyId: unknown, day: unknown, page: unknown): CostLogRefusal | null {
  if (typeof companyId !== 'string' || !COMPANY_ID_RE.test(companyId)) return 'NO_COMPANY';
  if (!isReadableDay(day, Date.now())) return 'BAD_DAY';
  const known = typeof page === 'number' && Number.isInteger(page) && page >= 1;
  return known && page <= MAX_PAGE ? null : 'BAD_PAGE';
}

const UNAVAILABLE: CostLogPage = { ok: false, reason: 'LOG_UNAVAILABLE' };

export class AiCosts extends WorkerEntrypoint<AiCostsEnv, unknown> implements CostLog {
  async page(day: string, page: number): Promise<CostLogPage> {
    const props: unknown = this.ctx.props;
    const companyId = isRecord(props) ? props.companyId : undefined;
    const reason = refusalOf(companyId, day, page);
    if (reason !== null) return { ok: false, reason };
    const { AI_GATEWAY_LOGS_TOKEN: token, AI_GATEWAY_ID, AI_GATEWAY_ACCOUNT_ID } = this.env;
    if (!(token && AI_GATEWAY_ID && AI_GATEWAY_ACCOUNT_ID)) {
      console.error('ai-costs: a setting of this Worker is missing');
      return UNAVAILABLE;
    }
    const own = String(companyId);
    try {
      const url = logUrl(AI_GATEWAY_ACCOUNT_ID, AI_GATEWAY_ID, own, day, page);
      return await answerOf(own, page, await fetch(url, { headers: bearer(token) }));
    } catch (error) {
      console.error(
        `ai-costs: the gateway log could not be read: ${error instanceof Error ? error.name : 'unknown'}`
      );
      return UNAVAILABLE;
    }
  }
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** What the company learns of Cloudflare's answer. */
async function answerOf(companyId: string, page: number, answer: Response): Promise<CostLogPage> {
  if (answer.status === 429) {
    const wait = Number(answer.headers.get('retry-after'));
    const retryAfterS = wait > 0 ? wait : RATE_LIMIT_WAIT_S;
    return { ok: false, reason: 'RATE_LIMITED', retryAfterS };
  }
  if (!answer.ok) {
    console.error(`ai-costs: the gateway log answered ${answer.status}`);
    return UNAVAILABLE;
  }
  return pageOf(companyId, page, await answer.json());
}

/** One page of Cloudflare's answer, cut down to the company's own rows. */
function pageOf(companyId: string, page: number, body: unknown): CostLogPage {
  // An answer without a list is no proof of a day without calls.
  if (!isRecord(body) || !Array.isArray(body.result)) return UNAVAILABLE;
  const info = isRecord(body.result_info) ? body.result_info : {};
  const entries: unknown[] = body.result;
  const full = entries.length >= COST_LOG_PAGE_SIZE;
  return {
    ok: true,
    rows: entries.map((entry) => rowFor(companyId, entry)).filter((row) => row !== null),
    // Without a total the only end of the day is a page that is not full.
    more:
      entries.length > 0 &&
      (typeof info.total_count === 'number' ? page * COST_LOG_PAGE_SIZE < info.total_count : full),
    truncated: info.truncated === true,
  };
}

export default {
  fetch(): Response {
    return new Response('Not Found', { status: 404 });
  },
  scheduled(_controller: ScheduledController, env: CleanUpEnv, ctx: ExecutionContext): void {
    ctx.waitUntil(cleanUp(env));
  },
};
