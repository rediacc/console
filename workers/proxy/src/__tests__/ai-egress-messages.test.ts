/**
 * `AiEgress` on the Anthropic Messages format, which the premium model takes: what may be asked for,
 * where the call goes and with which headers, and how its answer is booked. The OpenAI chat format is in
 * ai-egress.test.ts and ai-egress-commit.test.ts.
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

import { WK_CF_AI_GATEWAY_BASE } from '../../../../packages/shared/src/config/well-known.generated.js';
import { AI_COMPAT_PATH, AI_MESSAGES_PATH } from '../ai-egress';
import { CUT_MARGIN_TOKENS } from '../ai-egress-answer';
import {
  ACCOUNT,
  ANTHROPIC_KEY,
  chat,
  codeOf,
  GATEWAY,
  messages,
  ORG,
  PREMIUM,
  setup,
  TOKEN,
  valid,
} from './helpers/ai-egress-harness';

const FIVE_MINUTES = { type: 'ephemeral' };
const ONE_HOUR = { type: 'ephemeral', ttl: '1h' };
const TOOL = { name: 'read', description: 'reads', input_schema: { type: 'object' } };

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a Messages call with deferred tools', () => {
  it('is reserved without them and sent with them', async () => {
    const later = { ...TOOL, name: 'later', defer_loading: true };
    const { egress, calls } = setup();
    await egress.fetch(messages({ tools: [TOOL] }));
    await egress.fetch(messages({ tools: [TOOL, later] }));
    const [without, withLater] = calls.reserves;
    expect(withLater?.request.bodyBytes).toBe(without?.request.bodyBytes);
    expect(withLater?.request.toolBytes).toBe(JSON.stringify([TOOL]).length);
    expect(calls.upstream[1]?.body.tools).toEqual([TOOL, later]);
  });

  it.each(['tool_search_tool_regex_20251119', 'tool_search_tool_bm25_20251119'])(
    'may not bring the search the provider runs (%s), which finds tools the ledger held nothing for',
    async (type) => {
      const { egress, calls } = setup();
      const response = await egress.fetch(messages({ tools: [TOOL, { type, name: 'search' }] }));
      expect(response.status).toBe(400);
      expect(calls.reserves).toHaveLength(0);
    }
  );
});

describe('a Messages call leaving the egress', () => {
  it('goes to the Anthropic address of the gateway with its token, our key and no fallback billing', async () => {
    const { egress, calls } = setup();
    await egress.fetch(
      messages(
        { stream: true, system: [{ type: 'text', text: 's', cache_control: FIVE_MINUTES }] },
        {
          authorization: 'Bearer container-secret',
          'x-api-key': 'container-key',
          'anthropic-beta': 'fast-mode-2026-02-01, thinking-binding-controls-2026-08-01',
        }
      )
    );
    const sent = calls.upstream[0];
    expect(sent?.url).toBe(`${WK_CF_AI_GATEWAY_BASE}/${ACCOUNT}/${GATEWAY}/anthropic/v1/messages`);
    expect(sent?.body).toEqual({
      ...valid(),
      model: 'claude-sonnet-5-6',
      stream: true,
      max_tokens: 512,
      system: [{ type: 'text', text: 's', cache_control: FIVE_MINUTES }],
    });
    const header = (name: string) => sent?.headers.get(name);
    expect(header('cf-aig-authorization')).toBe(`Bearer ${TOKEN}`);
    expect(header('cf-aig-no-wholesale')).toBe('true');
    expect(header('cf-aig-request-timeout')).toBe('300000');
    expect(header('authorization')).toBeNull();
    expect(header('cf-aig-collect-log-payload')).toBe('false');
    expect(header('anthropic-version')).toBe('2023-06-01');
    expect(header('anthropic-beta')).toBe('thinking-binding-controls-2026-08-01');
    // The Worker's key, never the one the container sent.
    expect(header('x-api-key')).toBe(ANTHROPIC_KEY);
    expect(JSON.parse(header('cf-aig-metadata') ?? '{}')).toMatchObject({ org_id: ORG });
    // Who asks, and in which conversation, is for our ledger alone.
    expect(JSON.stringify([...(sent?.headers ?? [])])).not.toMatch(/user-1|conv-1/);
    // The ledger keeps the id of the price row.
    expect(calls.reserves[0]?.request.model).toBe(PREMIUM);
  });

  it('is refused before any reservation on a Worker without the key, which Standard does not need', async () => {
    const { egress, calls } = setup({ env: { AI_ANTHROPIC_KEY: undefined } });
    const response = await egress.fetch(messages());
    expect(response.status).toBe(503);
    expect(await codeOf(response)).toBe('ai-unavailable');
    expect(calls.reserves).toHaveLength(0);
    expect(calls.upstream).toHaveLength(0);
    expect((await egress.fetch(chat(valid()))).status).toBe(200);
    // And Standard never carries it.
    expect(calls.upstream[0]?.headers.get('x-api-key')).toBeNull();
  });

  it('keeps the key out of every answer and log line, also when the upstream repeats it in a header', async () => {
    const said: unknown[] = [];
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation((...args) => void said.push(...args));
    }
    for (const status of [200, 400, 401, 429, 500]) {
      const { egress } = setup({
        upstream: (request) =>
          Response.json(
            { type: 'error', error: { type: 'x', message: 'refused' } },
            { status, headers: { 'x-echo': request.headers.get('x-api-key') ?? '' } }
          ),
      });
      const response = await egress.fetch(messages());
      const seen = JSON.stringify([[...response.headers], await response.text(), said]);
      expect(seen).not.toContain(ANTHROPIC_KEY);
      expect(seen).not.toContain(TOKEN);
    }
  });

  it('takes a model only in the format of its price row', async () => {
    const { egress, calls } = setup();
    for (const request of [
      chat(valid({ model: PREMIUM }), {}, AI_COMPAT_PATH),
      chat(valid(), {}, AI_MESSAGES_PATH),
    ]) {
      expect(await codeOf(await egress.fetch(request))).toBe('model-not-allowed');
    }
    expect(calls.reserves).toHaveLength(0);
  });

  it('refuses what the price row does not cover before any reservation', async () => {
    const { egress, calls } = setup();
    const result = { type: 'tool_result', tool_use_id: 't' };
    for (const extra of [
      { speed: 'fast' },
      { inference_geo: 'us' },
      { fallbacks: 'default' },
      { tools: [{ type: 'web_search_20260209', name: 'web_search' }] },
      { cache_control: ONE_HOUR },
      { tools: [{ ...TOOL, cache_control: ONE_HOUR }] },
      { system: [{ type: 'text', text: 's', cache_control: ONE_HOUR }] },
      { messages: [{ role: 'user', content: [{ ...result, cache_control: ONE_HOUR }] }] },
      {
        messages: [
          {
            role: 'user',
            content: [
              { ...result, content: [{ type: 'text', text: 'x', cache_control: ONE_HOUR }] },
            ],
          },
        ],
      },
    ]) {
      expect(await codeOf(await egress.fetch(messages(extra)))).toBe('invalid-request');
    }
    expect(calls.reserves).toHaveLength(0);
    // Control: the same tool with a five-minute marker is served.
    const served = await egress.fetch(
      messages({ tools: [{ ...TOOL, cache_control: FIVE_MINUTES }] })
    );
    expect(served.status).toBe(200);
  });
});

/** The usage committed for a Messages stream of `events`. */
async function booked(events: Record<string, unknown>[]) {
  const { egress, calls, settle } = setup({
    upstream: () =>
      new Response(
        events.map((e) => `event: ${String(e.type)}\ndata: ${JSON.stringify(e)}\n\n`).join(''),
        { headers: { 'content-type': 'text/event-stream' } }
      ),
  });
  await (await egress.fetch(messages({ stream: true }))).text();
  await settle();
  expect(calls.commits).toHaveLength(1);
  return calls.commits[0]?.usage;
}

const START = {
  type: 'message_start',
  message: {
    type: 'message',
    usage: {
      input_tokens: 50,
      cache_creation_input_tokens: 1200,
      cache_read_input_tokens: 20_000,
      output_tokens: 1,
    },
  },
};
const BLOCK = { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } };
const stop = (reason: string, usage: Record<string, unknown>) => ({
  type: 'message_delta',
  delta: { stop_reason: reason },
  usage,
});
const PROMPT = { promptTokens: 21_250, cacheReadTokens: 20_000, cacheWriteTokens: 1200 };

describe('booking a Messages answer', () => {
  it('adds the cached tokens to the prompt and takes the last output count', async () => {
    const usage = await booked([
      START,
      BLOCK,
      { type: 'ping' },
      stop('end_turn', { output_tokens: 340 }),
      { type: 'message_stop' },
    ]);
    expect(usage).toEqual({ ...PROMPT, completionTokens: 340 });
  });

  it('takes prompt counts repeated in the last event as totals, not as more', async () => {
    const usage = await booked([
      START,
      BLOCK,
      stop('tool_use', { ...START.message.usage, output_tokens: 340 }),
    ]);
    expect(usage).toEqual({ ...PROMPT, completionTokens: 340 });
  });

  it('reads the usage of an answer that is not streamed', async () => {
    const { egress, calls, settle } = setup({
      upstream: () =>
        Response.json({
          type: 'message',
          stop_reason: 'end_turn',
          content: [{ type: 'text', text: 'hi' }],
          usage: { ...START.message.usage, output_tokens: 7 },
        }),
    });
    await (await egress.fetch(messages())).text();
    await settle();
    expect(calls.commits[0]?.usage).toEqual({ ...PROMPT, completionTokens: 7 });
  });

  it('charges nothing for a refusal before any output, and a refusal partway as reported', async () => {
    const refusal = stop('refusal', { output_tokens: 1 });
    const declined = { promptTokens: 0, completionTokens: 0, declined: true };
    expect(await booked([START, refusal])).toEqual(declined);
    // Without usage the outcome is the same: nothing was put out.
    expect(await booked([{ type: 'message_delta', delta: { stop_reason: 'refusal' } }])).toEqual(
      declined
    );
    expect(await booked([START, BLOCK, refusal])).toEqual({ ...PROMPT, completionTokens: 1 });
  });

  it('books a stream cut before its final counts with its prompt and what it had streamed', async () => {
    const error = { type: 'error', error: { type: 'overloaded_error', message: 'x' } };
    expect(await booked([START, BLOCK, error])).toEqual({
      ...PROMPT,
      completionTokens: START.message.usage.output_tokens,
      stopped: 'broken',
    });
    // With no usage and nothing passed on it is its input part.
    expect(await booked([error])).toMatchObject({ completionTokens: 0, stopped: 'broken' });
  });
});

const anthropicError = (status: number, type: string, message: string) => () =>
  Response.json({ type: 'error', error: { type, message } }, { status });
const gatewayError = (status: number, code: number) => () =>
  Response.json(
    { success: false, error: [{ code, message: 'SECRET-WORDS' }], internalCode: code },
    { status }
  );

/** The gateway's answer when a policy's budget is spent, as seen on the bench gateway on 2026-12-24. */
const spentBudget = (status: number) => () =>
  Response.json(
    {
      success: false,
      error: { message: 'Spending limit exceeded', bucket: 'SECRET-WORDS', spent: 2, limit: 2 },
    },
    { status }
  );

/** What became of a call the upstream answered with `upstream`. */
async function refusedWith(upstream: () => Response | Promise<Response>) {
  const { egress, calls, settle } = setup({ upstream });
  const response = await egress.fetch(messages({ stream: true }));
  const text = await response.text();
  await settle();
  expect(calls.commits).toHaveLength(0);
  expect(calls.releases).toHaveLength(1);
  return { status: response.status, text };
}

describe('a Messages call that fails', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it.each([
    ['a policy of our gateway', () => spentBudget(429)()],
    ['an older limit of our gateway', gatewayError(429, 2045)],
  ])('says so, in words of its own, when the budget of %s is spent', async (_name, upstream) => {
    const { status, text } = await refusedWith(upstream);
    expect(status).toBe(503);
    expect(JSON.parse(text)).toMatchObject({ code: 'ai-limit-reached' });
    expect(text).not.toContain('SECRET-WORDS');
  });

  it.each([
    ['the rate limit of the gateway', gatewayError(429, 2003)],
    ['a 429 with no body', () => new Response(null, { status: 429 })],
    ['a 429 that is not JSON', () => new Response('Spending limit exceeded', { status: 429 })],
    [
      'a provider whose error uses the same words',
      anthropicError(429, 'rate_limit_error', 'Rate: Spending limit exceeded'),
    ],
  ])('takes %s for busy, never for a spent budget', async (_name, upstream) => {
    const { status, text } = await refusedWith(upstream);
    expect(status).toBe(429);
    expect(JSON.parse(text)).toMatchObject({ code: 'ai-busy' });
  });

  it.each([
    ['an empty provider balance', gatewayError(402, 2021)],
    ['an empty Cloudflare balance', gatewayError(402, 2052)],
    ['the words of a spent budget in a status of another kind', spentBudget(400)],
    ['no stored key', gatewayError(400, 2044)],
    ['no gateway of that name', gatewayError(400, 2001)],
    ['a rejected key', gatewayError(401, 2009)],
    ['billing that is not allowed', gatewayError(403, 2049)],
    ['a billing error', anthropicError(402, 'billing_error', 'SECRET-WORDS')],
    [
      'our own spend limit',
      anthropicError(
        400,
        'invalid_request_error',
        'You have reached your specified API usage limits. SECRET-WORDS'
      ),
    ],
    [
      'the monthly cap of our tier',
      anthropicError(
        429,
        'rate_limit_error',
        'You have reached your API usage limits: SECRET-WORDS'
      ),
    ],
  ])('charges nothing and names none of our account for %s', async (_name, upstream) => {
    const { status, text } = await refusedWith(upstream);
    expect(status).toBe(503);
    expect(JSON.parse(text)).toMatchObject({ code: 'ai-unavailable' });
    expect(text).not.toContain('SECRET-WORDS');
  });

  it.each([
    ['a request the provider cannot read', 400, 'invalid_request_error'],
    ['a provider failure', 500, 'api_error'],
    ['a gateway timeout before the first part', 504, 'timeout_error'],
    ['an overloaded provider', 529, 'overloaded_error'],
  ])('control: charges nothing for %s and passes it on', async (_name, status, type) => {
    const answer = await refusedWith(anthropicError(status, type, 'as sent'));
    expect(answer.status).toBe(status);
    expect(answer.text).toContain('as sent');
  });

  it('answers our rate limit in our words, with the status and the wait the provider named', async () => {
    const limited = (headers: Record<string, string>) => () =>
      Response.json(
        {
          type: 'error',
          error: { type: 'rate_limit_error', message: 'Your organization SECRET-WORDS' },
        },
        { status: 429, headers: { 'anthropic-organization-id': 'SECRET-WORDS', ...headers } }
      );
    for (const [headers, wait] of [
      [{ 'retry-after': '17' }, '17'],
      [{}, null],
    ] as const) {
      const { egress, calls, settle } = setup({ upstream: limited(headers) });
      const response = await egress.fetch(messages());
      expect(response.status).toBe(429);
      expect(response.headers.get('retry-after')).toBe(wait);
      expect(await response.clone().text()).not.toContain('SECRET-WORDS');
      expect(await codeOf(response)).toBe('ai-busy');
      await settle();
      expect(calls.releases).toHaveLength(1);
      expect(calls.commits).toHaveLength(0);
    }
  });

  it.each([
    [400, 'In order to access this model, your organization or workspace must have data retention'],
    [404, 'The model is not enabled for this organization'],
    [529, 'Overloaded for org-a1b2c3d4'],
  ])('hides an error %i that names our organization', async (status, message) => {
    const answer = await refusedWith(anthropicError(status, 'any_error', message));
    expect(answer.status).toBe(503);
    expect(answer.text).not.toContain(message);
  });

  it('keeps our organization and its limits out of the headers, on an answer and on an error', async () => {
    const headers = {
      'anthropic-organization-id': 'org',
      'anthropic-ratelimit-requests-limit': '50',
      'request-id': 'req_1',
    };
    for (const status of [200, 500]) {
      const { egress } = setup({ upstream: () => Response.json({}, { status, headers }) });
      const response = await egress.fetch(messages());
      expect(response.status).toBe(status);
      expect([...response.headers.keys()].sort((a, b) => a.localeCompare(b))).toEqual([
        'content-type',
        'request-id',
      ]);
    }
  });

  /** A stream that sends the prompt's usage and one block, and then does what `then` says. */
  const started =
    (then: (controller: ReadableStreamDefaultController<Uint8Array>) => void) => () => {
      let sent = false;
      return new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            if (sent) return then(controller);
            sent = true;
            controller.enqueue(
              new TextEncoder().encode(
                [START, BLOCK].map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')
              )
            );
          },
        }),
        { headers: { 'content-type': 'text/event-stream' } }
      );
    };

  it('books a stream that breaks once, with its prompt and what it had streamed', async () => {
    const { egress, calls, settle } = setup({
      upstream: started((controller) => controller.error(new Error('connection lost'))),
    });
    const response = await egress.fetch(messages({ stream: true }));
    await expect(response.text()).rejects.toThrow('connection lost');
    await settle();
    expect(calls.commits.map((c) => c.usage)).toEqual([
      { ...PROMPT, completionTokens: START.message.usage.output_tokens, stopped: 'broken' },
    ]);
    expect(calls.releases).toHaveLength(0);
  });

  it('books a stream that stalls and is given up once, the same way', async () => {
    const { egress, calls, settle } = setup({ upstream: started(() => undefined) });
    const response = await egress.fetch(messages({ stream: true }));
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    await reader.read();
    await reader.cancel();
    await settle();
    expect(calls.commits.map((c) => c.usage)).toEqual([
      { ...PROMPT, completionTokens: CUT_MARGIN_TOKENS, stopped: 'counted' },
    ]);
    expect(calls.releases).toHaveLength(0);
  });
});
