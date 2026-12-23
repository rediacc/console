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

import { WK_CF_API_BASE } from '../../../../packages/shared/src/config/well-known.generated.js';
import { AI_COMPAT_PATH, AI_MESSAGES_PATH } from '../ai-egress';
import {
  ACCOUNT,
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

describe('a Messages call leaving the egress', () => {
  it('goes to the REST API with the gateway token, one provider and the checked protocol headers', async () => {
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
    expect(sent?.url).toBe(`${WK_CF_API_BASE}/accounts/${ACCOUNT}/ai/v1/messages`);
    expect(sent?.body).toEqual({
      ...valid(),
      model: PREMIUM,
      stream: true,
      max_tokens: 512,
      system: [{ type: 'text', text: 's', cache_control: FIVE_MINUTES }],
    });
    const header = (name: string) => sent?.headers.get(name);
    expect(header('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(header('cf-aig-gateway-id')).toBe(GATEWAY);
    expect(header('cf-aig-allowed-providers')).toBe('anthropic');
    expect(header('cf-aig-collect-log-payload')).toBe('false');
    expect(header('anthropic-version')).toBe('2023-06-01');
    expect(header('anthropic-beta')).toBe('thinking-binding-controls-2026-08-01');
    expect(header('x-api-key')).toBeNull();
    expect(JSON.parse(header('cf-aig-metadata') ?? '{}')).toMatchObject({ org_id: ORG });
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

  it('books a stream cut before its final counts with its prompt and the whole output cap', async () => {
    const error = { type: 'error', error: { type: 'overloaded_error', message: 'x' } };
    expect(await booked([START, BLOCK, error])).toEqual({ ...PROMPT, completionTokens: 512 });
    // Control: with no usage at all the reservation is booked in full.
    expect(await booked([error])).toBeUndefined();
  });
});
