/**
 * Shared fixtures of the AiEgress tests (ai-egress.test.ts and
 * ai-egress-commit.test.ts): the fake credit ledger, the stubbed upstream fetch
 * and the request builders. Each test file mocks `cloudflare:workers` itself.
 */

import { vi } from 'vitest';
import { PRICE_TABLE_VERSION } from '../../../../../packages/shared/src/ai-credits/index.js';
import type { ProviderReport } from '../../../../../packages/shared/src/ai-credits/provider-report.js';
import {
  AI_COMPAT_PATH,
  AI_CONVERSATION_HEADER,
  AI_MESSAGES_PATH,
  AI_USER_HEADER,
  AiEgress,
  type CreditReserveAnswer,
  type CreditReserveRequest,
} from '../../ai-egress';
import type { CreditTokenCounts } from '../../ai-egress-answer';
import { executorName } from '../../placement';

export const ORG = 'org-a';
export const MODEL = 'workers-ai/@cf/google/gemma-4-26b-a4b-it';
export const PREMIUM = 'anthropic/claude-sonnet-5.6';
export const ACCOUNT = 'acct1';
export const GATEWAY = 'rediacc-bench';
export const COMPANY = 'c0123456789abcdef';
export const TOKEN = 'aig-secret';
export const ANTHROPIC_KEY = 'anthropic-secret';

const NAMES = { idFromName: (name: string) => ({ toString: () => `id:${name}` }) };

interface Calls {
  reserves: { orgId: string; request: CreditReserveRequest }[];
  commits: { orgId: string; reservationId: string; usage?: CreditTokenCounts }[];
  releases: { orgId: string; reservationId: string }[];
  upstream: { url: string; headers: Headers; body: Record<string, unknown> }[];
  reports: ProviderReport[];
}

interface Options {
  reserve?: (request: CreditReserveRequest) => CreditReserveAnswer | Promise<CreditReserveAnswer>;
  upstream?: (request: Request) => Response | Promise<Response>;
  props?: Record<string, unknown> | undefined;
  env?: Record<string, unknown>;
  report?: (report: ProviderReport) => Promise<void>;
}

export function setup(options: Options = {}) {
  const calls: Calls = { reserves: [], commits: [], releases: [], upstream: [], reports: [] };
  const pending: Promise<unknown>[] = [];
  const credits = {
    reserve: async (orgId: string, request: CreditReserveRequest) => {
      calls.reserves.push({ orgId, request });
      return (
        (await options.reserve?.(request)) ?? {
          ok: true as const,
          reservationId: request.reservationId,
          credits: 100,
          maxTokens: 512,
          priceVersion: PRICE_TABLE_VERSION,
        }
      );
    },
    commit: (orgId: string, reservationId: string, usage?: CreditTokenCounts) => {
      calls.commits.push({ orgId, reservationId, ...(usage ? { usage } : {}) });
      return Promise.resolve({ ok: true });
    },
    release: (orgId: string, reservationId: string) => {
      calls.releases.push({ orgId, reservationId });
      return Promise.resolve(true);
    },
    reportProvider: (report: ProviderReport) => {
      calls.reports.push(report);
      return options.report?.(report) ?? Promise.resolve();
    },
  };
  vi.stubGlobal('fetch', async (input: string | Request, init?: RequestInit) => {
    const request = new Request(input, init);
    calls.upstream.push({
      url: request.url,
      headers: request.headers,
      body: JSON.parse(await request.clone().text()) as Record<string, unknown>,
    });
    return (
      (await options.upstream?.(request)) ??
      Response.json({
        choices: [],
        usage: { prompt_tokens: 12, completion_tokens: 34 },
      })
    );
  });
  const ctx = {
    props:
      'props' in options
        ? options.props
        : { orgId: ORG, placement: 0, containerId: `id:${executorName(ORG, 0)}` },
    waitUntil: (promise: Promise<unknown>) => {
      pending.push(promise);
    },
  };
  const env = {
    ORG_EXECUTOR: NAMES,
    CREDITS: credits,
    AI_GATEWAY_TOKEN: TOKEN,
    AI_ANTHROPIC_KEY: ANTHROPIC_KEY,
    AI_GATEWAY_ID: GATEWAY,
    AI_GATEWAY_ACCOUNT_ID: ACCOUNT,
    AI_COMPANY_ID: COMPANY,
    AI_BENCH_TIERS: 'standard',
    ...options.env,
  };
  const egress = new AiEgress(ctx as never, env as never);
  const settle = async () => {
    // A piece of work can add another one.
    for (let done = 0; done < pending.length; ) {
      done = pending.length;
      await Promise.all(pending);
    }
  };
  return { egress, calls, settle };
}

export function chat(
  body: unknown,
  headers: Record<string, string | undefined> = {},
  path = AI_COMPAT_PATH
) {
  return new Request(`http://ai.internal${path}`, {
    method: 'POST',
    headers: {
      [AI_USER_HEADER]: 'user-1',
      [AI_CONVERSATION_HEADER]: 'conv-1',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

export const valid = (extra: Record<string, unknown> = {}) => ({
  model: MODEL,
  messages: [{ role: 'user', content: 'hi' }],
  ...extra,
});

/** A Messages call on the premium model, as the CLI sends it. */
export const messages = (
  extra: Record<string, unknown> = {},
  headers: Record<string, string | undefined> = {}
) =>
  chat(
    { ...valid(), model: PREMIUM, max_tokens: 900, ...extra },
    { 'anthropic-version': '2023-06-01', ...headers },
    AI_MESSAGES_PATH
  );

export async function codeOf(response: Response): Promise<unknown> {
  return ((await response.json()) as { code?: unknown }).code;
}
