/**
 * SC9 (R22): Cloudflare's AI Gateway logging page (https://developers.cloudflare.com/ai-gateway/observability/logging/) names the per-request header `cf-aig-collect-log-payload` and says of `false`: "Payload storage is skipped. Metadata-only log entries are still saved." The test below pins that exact header name and value, so a renamed header shows up as a doc change.
 *
 * `AiEgress` (agent/plans/PLAN-console-ai-credits.md AC5, D1 and D5 to D7): the props and route, the model allowlist, the reserve before any forward, the `max_tokens` clamp and the forward. The commit, release and `ai.internal` intercept cases are in ai-egress-commit.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  WorkerEntrypoint: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
}));

import { PRICE_TABLE_VERSION } from '../../../../packages/shared/src/ai-credits/index.js';
import { WK_CF_AI_GATEWAY_BASE } from '../../../../packages/shared/src/config/well-known.generated.js';
import {
  AI_COMPAT_PATH,
  AI_CONVERSATION_HEADER,
  AI_USER_HEADER,
  type CreditReserveRequest,
  MAX_AI_BODY_BYTES,
} from '../ai-egress';
import { gatewayUrl } from '../ai-egress-upstream';
import {
  ACCOUNT,
  COMPANY,
  chat,
  codeOf,
  GATEWAY,
  MODEL,
  messages,
  ORG,
  setup,
  TOKEN,
  valid,
} from './helpers/ai-egress-harness';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AiEgress props and route', () => {
  it('refuses a call whose props are missing, and one whose container is not this org instance', async () => {
    const none = setup({ props: undefined });
    const missing = await none.egress.fetch(chat(valid()));
    expect(missing.status).toBe(403);
    expect(await codeOf(missing)).toBe('org-param-missing');

    const other = setup({ props: { orgId: ORG, placement: 0, containerId: 'id:someone-else' } });
    const mismatch = await other.egress.fetch(chat(valid()));
    expect(mismatch.status).toBe(403);
    expect(await codeOf(mismatch)).toBe('container-org-mismatch');
    expect(other.calls.reserves).toHaveLength(0);
  });

  it.each([
    ['GET', AI_COMPAT_PATH],
    ['POST', '/compat/embeddings'],
    ['POST', `${AI_COMPAT_PATH}/extra`],
    ['POST', `${AI_COMPAT_PATH}?x=1`],
  ])('admits only POST %s: %s is refused before any reservation', async (method, path) => {
    const { egress, calls } = setup();
    const response = await egress.fetch(
      new Request(`http://ai.internal${path}`, {
        method,
        ...(method === 'POST' ? { body: '{}' } : {}),
      })
    );
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('route-not-allowed');
    expect(calls.reserves).toHaveLength(0);
    expect(calls.upstream).toHaveLength(0);
  });

  it.each(['', 'acme', 'c12', 'C0123456789ABCDEF', 'shared '])(
    'refuses every call, before any reservation, when the company id reads %j',
    async (id) => {
      const { egress, calls } = setup({ env: { AI_COMPANY_ID: id } });
      const response = await egress.fetch(chat(valid()));
      expect(response.status).toBe(503);
      expect(await codeOf(response)).toBe('ai-unconfigured');
      expect(calls.reserves).toHaveLength(0);
      expect(calls.upstream).toHaveLength(0);
    }
  );

  it.each([COMPANY, 'shared', 'bench'])('names the company %s to the gateway', async (id) => {
    const { egress, calls } = setup({ env: { AI_COMPANY_ID: id } });
    // What the container sends of its own is never read for it.
    await egress.fetch(chat(valid(), { 'cf-aig-metadata': '{"company_id":"cfedcba9876543210"}' }));
    const sent = calls.upstream[0]?.headers.get('cf-aig-metadata') ?? '{}';
    expect(JSON.parse(sent)).toMatchObject({ company_id: id });
  });

  it('answers 503 ai-unconfigured without the binding or any gateway setting', async () => {
    for (const missing of [
      'CREDITS',
      'AI_GATEWAY_TOKEN',
      'AI_GATEWAY_ID',
      'AI_GATEWAY_ACCOUNT_ID',
      'AI_COMPANY_ID',
    ]) {
      const { egress, calls } = setup({ env: { [missing]: undefined } });
      const response = await egress.fetch(chat(valid()));
      expect(response.status, missing).toBe(503);
      expect(await codeOf(response), missing).toBe('ai-unconfigured');
      expect(calls.upstream).toHaveLength(0);
    }
  });
});

describe('AiEgress admission', () => {
  it('refuses a model absent from the price table before any reservation', async () => {
    const { egress, calls } = setup();
    const response = await egress.fetch(chat(valid({ model: 'openai/gpt-2' })));
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('model-not-allowed');
    expect(calls.reserves).toHaveLength(0);
    expect(calls.upstream).toHaveLength(0);
  });

  it.each([
    ['not JSON', '{nope'],
    ['an array', '[]'],
    ['no model', JSON.stringify({ messages: [] })],
    ['no messages', JSON.stringify({ model: MODEL })],
    ['max_tokens 0', JSON.stringify(valid({ max_tokens: 0 }))],
    ['max_tokens a string', JSON.stringify(valid({ max_tokens: '5' }))],
  ])('refuses a body that is %s as invalid-request', async (_name, body) => {
    const { egress, calls } = setup();
    const response = await egress.fetch(chat(body));
    expect(response.status).toBe(400);
    expect(await codeOf(response)).toBe('invalid-request');
    expect(calls.reserves).toHaveLength(0);
  });

  it('refuses a call without a valid user and conversation header', async () => {
    const { egress, calls } = setup();
    for (const headers of [
      { [AI_USER_HEADER]: '' },
      { [AI_CONVERSATION_HEADER]: 'bad id with spaces' },
    ]) {
      const response = await egress.fetch(chat(valid(), headers));
      expect(response.status).toBe(400);
    }
    expect(calls.reserves).toHaveLength(0);
  });

  it('refuses a body past the cap with 413 and reserves nothing', async () => {
    const { egress, calls } = setup();
    const big = valid({ pad: 'x'.repeat(MAX_AI_BODY_BYTES) });
    const response = await egress.fetch(chat(big));
    expect(response.status).toBe(413);
    expect(await codeOf(response)).toBe('body-too-large');
    expect(calls.reserves).toHaveLength(0);
  });
});

describe('AiEgress reserve', () => {
  it('reserves for the pinned org with the body size and the requested cap, never an org from the request', async () => {
    const { egress, calls } = setup();
    const body = valid({ max_tokens: 100, org_id: 'org-evil' });
    const request = chat(body, { 'x-org-id': 'org-evil' });
    await egress.fetch(request);
    const [reserve] = calls.reserves;
    expect(reserve?.orgId).toBe(ORG);
    expect(reserve?.request).toMatchObject({
      userId: 'user-1',
      conversationId: 'conv-1',
      model: MODEL,
      maxTokens: 100,
      bodyBytes: new TextEncoder().encode(JSON.stringify(body)).byteLength,
    });
  });

  it.each([
    ['PLAN_NOT_ENTITLED', 403],
    ['ORG_BLOCKED', 403],
    ['SWITCHED_OFF', 403],
    ['GLOBAL_PAUSED', 403],
    ['CONSENT_REQUIRED', 403],
    ['COUNTRY_UNKNOWN', 403],
    ['COUNTRY_NOT_SUPPORTED', 403],
    ['INSUFFICIENT_CREDITS', 402],
    ['DAILY_CAP', 429],
    ['TOO_MANY_STREAMS', 429],
    ['CONVERSATION_TOKEN_CAP', 429],
    ['LOOP_DEPTH', 429],
    ['DECLINED_CALLS', 429],
  ] as const)(
    'answers the ledger refusal %s with %i and never reaches the gateway',
    async (code, status) => {
      const { egress, calls } = setup({ reserve: () => ({ ok: false, code }) });
      const response = await egress.fetch(chat(valid()));
      expect(response.status).toBe(status);
      expect(await codeOf(response)).toBe(code);
      expect(calls.upstream).toHaveLength(0);
      expect(calls.commits).toHaveLength(0);
    }
  );

  it('says how many credits a call needed and how many were left', async () => {
    const { egress } = setup({
      reserve: () => ({ ok: false, code: 'INSUFFICIENT_CREDITS', needed: 157, balance: 80 }),
    });
    const response = await egress.fetch(chat(valid()));
    expect(response.status).toBe(402);
    expect(await response.json()).toEqual({
      error: { code: 'INSUFFICIENT_CREDITS', message: 'INSUFFICIENT_CREDITS' },
      code: 'INSUFFICIENT_CREDITS',
      needed: 157,
      balance: 80,
    });
  });

  it.each([
    { code: 'INSUFFICIENT_CREDITS' },
    { code: 'INSUFFICIENT_CREDITS', needed: 157 },
    { code: 'INSUFFICIENT_CREDITS', needed: 157.5, balance: 80 },
    { code: 'INSUFFICIENT_CREDITS', needed: 157, balance: -1 },
    { code: 'DAILY_CAP', needed: 157, balance: 80 },
  ] as const)('sends no number with %j', async (refusal) => {
    const { egress } = setup({ reserve: () => ({ ok: false, ...refusal }) });
    const { code } = refusal;
    expect(await (await egress.fetch(chat(valid()))).json()).toEqual({
      error: { code, message: code },
      code,
    });
  });

  it('fails closed with 503 when the ledger cannot answer', async () => {
    const { egress, calls } = setup({
      reserve: () => Promise.reject(new Error('ledger down')),
    });
    const response = await egress.fetch(chat(valid()));
    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe('ledger-unavailable');
    expect(calls.upstream).toHaveLength(0);
  });
});

describe('AiEgress forward', () => {
  it('sends the clamped max_tokens the ledger granted, whatever the request asked for', async () => {
    const { egress, calls } = setup({
      reserve: (request) => ({
        ok: true,
        reservationId: request.reservationId,
        credits: 5,
        maxTokens: 8192,
        priceVersion: PRICE_TABLE_VERSION,
      }),
    });
    await egress.fetch(chat(valid({ max_tokens: 1_000_000 })));
    expect(calls.upstream[0]?.body.max_tokens).toBe(8192);
  });

  it('adds the clamp when the request names none, and clamps max_completion_tokens in place', async () => {
    const one = setup();
    await one.egress.fetch(chat(valid()));
    expect(one.calls.upstream[0]?.body.max_tokens).toBe(512);
    expect(one.calls.upstream[0]?.body).not.toHaveProperty('max_completion_tokens');

    const two = setup();
    await two.egress.fetch(chat(valid({ max_completion_tokens: 999_999 })));
    expect(two.calls.upstream[0]?.body.max_completion_tokens).toBe(512);
    expect(two.calls.upstream[0]?.body).not.toHaveProperty('max_tokens');
  });

  it('forces usage reporting on for a stream, keeping other stream options', async () => {
    const { egress, calls } = setup();
    await egress.fetch(
      chat(valid({ stream: true, stream_options: { include_usage: false, other: 1 } }))
    );
    expect(calls.upstream[0]?.body.stream_options).toEqual({ include_usage: true, other: 1 });
  });

  it('sends the gateway URL, the secret and the six metadata entries, and none of the container headers', async () => {
    const { egress, calls } = setup();
    await egress.fetch(
      chat(valid(), { authorization: 'Bearer container-secret', cookie: 'a=b', 'x-extra': '1' })
    );
    const sent = calls.upstream[0];
    expect(sent?.url).toBe(gatewayUrl('compat', { accountId: ACCOUNT, gatewayId: GATEWAY }));
    expect(sent?.url).toBe(
      `${WK_CF_AI_GATEWAY_BASE}/${ACCOUNT}/${GATEWAY}/compat/chat/completions`
    );
    expect(sent?.headers.get('cf-aig-authorization')).toBe(`Bearer ${TOKEN}`);
    expect(sent?.headers.get('cf-aig-collect-log-payload')).toBe('false');
    expect(sent?.headers.get('cf-aig-collect-log')).toBeNull();
    expect(sent?.headers.get('authorization')).toBeNull();
    expect(sent?.headers.get('cookie')).toBeNull();
    expect(sent?.headers.get('x-extra')).toBeNull();
    const metadata = JSON.parse(sent?.headers.get('cf-aig-metadata') ?? '{}') as Record<
      string,
      unknown
    >;
    // Exactly these: the gateway keeps them until somebody deletes them, so none may name or lead to a person.
    expect(Object.keys(metadata).sort((a, b) => a.localeCompare(b))).toEqual([
      'company_id',
      'org_id',
      'price_version',
      'reservation_id',
    ]);
    expect(metadata).toMatchObject({
      company_id: COMPANY,
      org_id: ORG,
      price_version: PRICE_TABLE_VERSION,
    });
    expect(metadata.reservation_id).toBe(
      (calls.reserves[0] as { request: CreditReserveRequest }).request.reservationId
    );
  });

  it.each([
    ['a region, whatever its var says', { AI_GATEWAY_ID: 'rediacc-eu' }],
    ['a company outside bench, whatever its var says', { AI_GATEWAY_ID: 'rediacc-us' }],
    ['a bench without the var', { AI_BENCH_TIERS: undefined }],
  ])('refuses the tier held back before any reservation on %s', async (_name, env) => {
    const { egress, calls } = setup({ env });
    const response = await egress.fetch(chat(valid()));
    expect(response.status).toBe(403);
    expect(await codeOf(response)).toBe('model-not-allowed');
    expect(calls.reserves).toHaveLength(0);
    expect(calls.upstream).toHaveLength(0);
    expect((await egress.fetch(messages())).status).toBe(200);
  });

  it('asks once more, with the longer limit, when the answer does not start in time, on one reservation', async () => {
    const slow = () =>
      Response.json(
        { success: false, error: [{ code: 2014 }], internalCode: 2014 },
        { status: 504 }
      );
    let asked = 0;
    const { egress, calls, settle } = setup({
      upstream: () => {
        asked += 1;
        return asked === 1
          ? slow()
          : Response.json({ choices: [], usage: { prompt_tokens: 1, completion_tokens: 1 } });
      },
    });
    const response = await egress.fetch(chat(valid()));
    expect(response.status).toBe(200);
    await response.text();
    await settle();
    const limits = calls.upstream.map((sent) => sent.headers.get('cf-aig-request-timeout'));
    expect(limits).toEqual(['10000', '300000']);
    expect(calls.upstream[1]?.body).toEqual(calls.upstream[0]?.body);
    expect(calls.reserves).toHaveLength(1);
    expect(calls.commits).toHaveLength(1);
    expect(calls.releases).toHaveLength(0);
  });

  it('gives up after the second wait and frees the reservation', async () => {
    const { egress, calls, settle } = setup({
      upstream: () => Response.json({ success: false, internalCode: 2014 }, { status: 504 }),
    });
    expect((await egress.fetch(chat(valid()))).status).toBe(504);
    await settle();
    expect(calls.upstream).toHaveLength(2);
    // Both waits together end before the ten minutes the ledger holds a reservation (RESERVATION_TTL_MS).
    const waits = calls.upstream.map((sent) =>
      Number(sent.headers.get('cf-aig-request-timeout') ?? Number.NaN)
    );
    expect((waits[0] ?? 0) + (waits[1] ?? 0)).toBeLessThan(10 * 60 * 1000);
    expect(calls.releases).toHaveLength(1);
    expect(calls.commits).toHaveLength(0);
  });

  it('does not repeat a call that failed for another reason, nor a Premium call', async () => {
    const other = setup({ upstream: () => new Response('no', { status: 504 }) });
    expect((await other.egress.fetch(chat(valid()))).status).toBe(504);
    expect(other.calls.upstream).toHaveLength(1);
    const premium = setup({
      upstream: () => Response.json({ internalCode: 2014 }, { status: 504 }),
    });
    await premium.egress.fetch(messages());
    expect(premium.calls.upstream).toHaveLength(1);
  });

  it('refuses the retired Sonnet 4.5 before any reservation', async () => {
    const { egress, calls } = setup();
    const response = await egress.fetch(chat(valid({ model: 'anthropic/claude-sonnet-4-5' })));
    expect(await codeOf(response)).toBe('model-not-allowed');
    expect(calls.reserves).toHaveLength(0);
  });
});
