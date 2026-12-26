import { buildRediaccProfile, CREDIT_REFUSAL_MESSAGES } from '@rediacc/shared/ai';
import { WK_OPENAI_API_BASE } from '@rediacc/shared/config/well-known.generated';
import { generateText, jsonSchema, RetryError, streamText, tool } from 'ai';
import { describe, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import { runAiTurn } from '../loop.js';
import { createProviderModel, ProviderProfileError, shortAnswerOptions } from '../provider.js';
import {
  AI_CONVERSATION_HEADER,
  AI_USER_HEADER,
  RediaccRefusalError,
  rediaccErrorEvent,
  rediaccFetch,
} from '../rediacc-provider.js';

const IDS = { userId: 'user-1', conversationId: 'conv-1' };

interface Seen {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
  redirect: RequestRedirect | undefined;
}

function recordingFetch(answer: () => Response): { fetch: typeof globalThis.fetch; seen: Seen[] } {
  const seen: Seen[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    seen.push({
      url: String(input),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
      redirect: init?.redirect,
    });
    return Promise.resolve(answer());
  };
  return { fetch, seen };
}

function sseAnswer(): Response {
  const frames = [
    { choices: [{ index: 0, delta: { role: 'assistant', content: 'hi' }, finish_reason: null }] },
    { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
    { choices: [], usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 } },
  ];
  const text = `${frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join('')}data: [DONE]\n\n`;
  return new Response(text, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

/** An answer that is not streamed. */
function sseless(): Response {
  return Response.json({
    choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 },
  });
}

describe('rediacc tier model', () => {
  it('sends a chat to ai.internal with the id headers, no auth and no redirects', async () => {
    const { fetch, seen } = recordingFetch(sseAnswer);
    const model = createProviderModel(buildRediaccProfile('standard'), {
      fetch,
      rediacc: IDS,
      secretNet: createRedactor(),
    });
    const result = streamText({ model, prompt: 'hello' });
    expect(await result.text).toBe('hi');
    expect(seen).toHaveLength(1);
    expect(seen[0]?.url).toBe('http://ai.internal/compat/chat/completions');
    expect(seen[0]?.headers.get(AI_USER_HEADER)).toBe('user-1');
    expect(seen[0]?.headers.get(AI_CONVERSATION_HEADER)).toBe('conv-1');
    expect(seen[0]?.headers.get('authorization')).toBeNull();
    expect(seen[0]?.headers.get('x-api-key')).toBeNull();
    expect(seen[0]?.redirect).toBe('error');
    expect(seen[0]?.body).toMatchObject({
      model: 'workers-ai/@cf/google/gemma-4-26b-a4b-it',
      stream: true,
    });
  });

  it('sends no null content for a reply that only called a tool', async () => {
    const { fetch, seen } = recordingFetch(sseAnswer);
    const model = createProviderModel(buildRediaccProfile('standard'), {
      fetch,
      rediacc: IDS,
      secretNet: createRedactor(),
    });
    const call = { toolCallId: 'c1', toolName: 'x' };
    const result = streamText({
      model,
      messages: [
        { role: 'user', content: 'go' },
        { role: 'assistant', content: [{ type: 'tool-call', ...call, input: {} }] },
        {
          role: 'tool',
          content: [{ type: 'tool-result', ...call, output: { type: 'text', value: 'n' } }],
        },
      ],
    });
    await result.consumeStream();
    expect(JSON.stringify(seen[0]?.body)).not.toContain('"content":null');
  });

  it('needs the user and conversation ids', () => {
    expect(() =>
      createProviderModel(buildRediaccProfile('premium'), { secretNet: createRedactor() })
    ).toThrow(ProviderProfileError);
    expect(() =>
      createProviderModel(buildRediaccProfile('premium'), {
        rediacc: { userId: 'bad id', conversationId: 'c' },
        secretNet: createRedactor(),
      })
    ).toThrow(TypeError);
  });

  it('refuses a request outside the intercept base URL', async () => {
    const { fetch } = recordingFetch(sseAnswer);
    const guarded = rediaccFetch({ ...IDS, fetch });
    await expect(guarded(`${WK_OPENAI_API_BASE}/chat/completions`, {})).rejects.toThrow(
      /only reaches/
    );
    await expect(guarded('http://ai.internal.evil.example/compat/x', {})).rejects.toThrow(
      /only reaches/
    );
  });

  it('turns every known refusal code into a named error event', async () => {
    for (const code of Object.keys(CREDIT_REFUSAL_MESSAGES).filter((c) => c !== 'ai-busy')) {
      const { fetch } = recordingFetch(() =>
        Response.json({ error: { code, message: code }, code }, { status: 402 })
      );
      const guarded = rediaccFetch({ ...IDS, fetch });
      const error = await guarded('http://ai.internal/compat/chat/completions', {
        method: 'POST',
        body: '{}',
      }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(RediaccRefusalError);
      expect(rediaccErrorEvent(error)).toEqual({
        type: 'error',
        message: CREDIT_REFUSAL_MESSAGES[code as keyof typeof CREDIT_REFUSAL_MESSAGES],
        code: `AI_CREDITS_${code}`,
      });
    }
  });

  it('passes a body with only a top-level refusal code through as the gateway answer', async () => {
    const code = Object.keys(CREDIT_REFUSAL_MESSAGES)[0];
    const { fetch } = recordingFetch(() => Response.json({ code }, { status: 402 }));
    const answer = await rediaccFetch({ ...IDS, fetch })(
      'http://ai.internal/compat/chat/completions',
      { method: 'POST', body: '{}' }
    );
    expect(answer.status).toBe(402);
  });

  it('passes a gateway error through untouched', async () => {
    const gateway = recordingFetch(() =>
      Response.json({ error: { message: 'upstream down' } }, { status: 502 })
    );
    const answer = await rediaccFetch({ ...IDS, fetch: gateway.fetch })(
      'http://ai.internal/compat/chat/completions',
      { method: 'POST', body: '{}' }
    );
    expect(answer.status).toBe(502);
    expect(rediaccErrorEvent(new Error('x'))).toBeUndefined();
  });
});

/** A Messages stream: a signed thinking block, then a call of the `machines` tool or a text. */
function messagesAnswer(kind: 'tool' | 'text'): Response {
  const usage = { input_tokens: 10, output_tokens: 1 };
  const block =
    kind === 'tool'
      ? { type: 'tool_use', id: 'toolu_1', name: 'machines', input: {} }
      : { type: 'text', text: 'Two.' };
  const events = [
    {
      type: 'message_start',
      message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], usage },
    },
    {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'thinking', thinking: '', signature: '' },
    },
    {
      type: 'content_block_delta',
      index: 0,
      delta: { type: 'signature_delta', signature: 'sig-1' },
    },
    { type: 'content_block_stop', index: 0 },
    { type: 'content_block_start', index: 1, content_block: block },
    { type: 'content_block_stop', index: 1 },
    {
      type: 'message_delta',
      delta: { stop_reason: kind === 'tool' ? 'tool_use' : 'end_turn' },
      usage: { output_tokens: 5 },
    },
    { type: 'message_stop' },
  ];
  return new Response(
    events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''),
    { headers: { 'content-type': 'text/event-stream' } }
  );
}

describe('the premium tier on the Messages format', () => {
  const premium = (fetch: typeof globalThis.fetch) =>
    createProviderModel(buildRediaccProfile('premium'), {
      fetch,
      rediacc: IDS,
      secretNet: createRedactor(),
    });

  it('shows the loop a Claude 5 model of Anthropic, so markers and low effort apply', () => {
    const model = premium(recordingFetch(() => messagesAnswer('text')).fetch);
    expect(model).toMatchObject({ provider: 'anthropic.messages', modelId: 'claude-sonnet-5-6' });
    expect(shortAnswerOptions(model)).toMatchObject({
      providerOptions: { anthropic: { effort: 'low' } },
    });
    // Control: the open model of the standard tier has no effort levels.
    const standard = createProviderModel(buildRediaccProfile('standard'), {
      rediacc: IDS,
      secretNet: createRedactor(),
    });
    expect(shortAnswerOptions(standard)).toEqual({});
  });

  it('runs a turn with a tool under the price row id, every cache marker at five minutes', async () => {
    const answers = [messagesAnswer('tool'), messagesAnswer('text')];
    const { fetch, seen } = recordingFetch(() => answers.shift() ?? messagesAnswer('text'));
    const events: { type: string }[] = [];
    await runAiTurn({
      model: premium(fetch),
      tools: {
        machines: tool({
          description: 'Lists machines.',
          inputSchema: jsonSchema({ type: 'object', properties: {} }),
          execute: () => Promise.resolve({ status: 'ok', exitCode: 0, output: 'a b' }),
        }),
      },
      messages: [{ role: 'user', content: 'How many machines?' }],
      effort: 'medium',
      emit: (event) => events.push(event),
      issueApproval: () => 'tok',
    });
    expect(events.filter((e) => e.type === 'error')).toEqual([]);
    expect(seen).toHaveLength(2);
    const fiveMinutes = { type: 'ephemeral' };
    for (const { url, headers, body } of seen) {
      expect(url).toBe('http://ai.internal/anthropic/v1/messages');
      expect(headers.get('x-api-key')).toBeNull();
      expect(headers.get('authorization')).toBeNull();
      expect(headers.get(AI_CONVERSATION_HEADER)).toBe('conv-1');
      expect(body.model).toBe('anthropic/claude-sonnet-5.6');
      expect(body.output_config).toEqual({ effort: 'medium' });
      expect((body.tools as unknown[]).at(-1)).toMatchObject({ cache_control: fiveMinutes });
      expect((body.system as unknown[]).at(-1)).toMatchObject({ cache_control: fiveMinutes });
      expect(JSON.stringify(body)).not.toContain('"ttl"');
    }
    // The signed thinking block goes back unchanged beside the tool call.
    expect(JSON.stringify(seen[1]?.body.messages)).toContain('"signature":"sig-1"');
  });
});

describe('a rate limit of ours', () => {
  const busy = () =>
    Response.json(
      { error: { code: 'ai-busy', message: 'ai-busy' }, code: 'ai-busy' },
      { status: 429, headers: { 'retry-after': '0' } }
    );
  const EVENT = {
    type: 'error',
    message: 'Rediacc AI is busy at the moment. Try again in a minute.',
    code: 'AI_CREDITS_ai-busy',
  };

  it.each(['standard', 'premium'] as const)('is shown in our words on %s', async (tier) => {
    const { fetch, seen } = recordingFetch(busy);
    const model = createProviderModel(buildRediaccProfile(tier), {
      fetch,
      rediacc: IDS,
      secretNet: createRedactor(),
    });
    const events: unknown[] = [];
    await runAiTurn({
      model,
      tools: {},
      messages: [{ role: 'user', content: 'hi' }],
      emit: (event) => events.push(event),
      issueApproval: () => 'tok',
    });
    expect(events).toContainEqual(EVENT);
    // A chat turn does not repeat a call by itself; the person does.
    expect(seen).toHaveLength(1);
  });

  it('is repeated by a call that may retry, and a refusal is not', async () => {
    const generate = (first: () => Response) => {
      const answers = [first(), sseless()];
      const { fetch, seen } = recordingFetch(() => answers.shift() ?? sseless());
      const model = createProviderModel(buildRediaccProfile('standard'), {
        fetch,
        rediacc: IDS,
        secretNet: createRedactor(),
      });
      return { seen, result: generateText({ model, prompt: 'hi' }) };
    };
    const again = generate(busy);
    expect((await again.result).text).toBe('ok');
    expect(again.seen).toHaveLength(2);

    const code = 'INSUFFICIENT_CREDITS';
    const final = generate(() =>
      Response.json({ error: { code, message: code }, code }, { status: 402 })
    );
    await expect(final.result).rejects.toBeInstanceOf(RediaccRefusalError);
    expect(final.seen).toHaveLength(1);
  });

  it.each([
    ['both numbers', { needed: 109, balance: 80 }, { needed: 109, balance: 80 }],
    ['nothing left', { needed: 109, balance: 0 }, { needed: 109, balance: 0 }],
    ['one number', { needed: 109 }, undefined],
    ['no whole number', { needed: 10.5, balance: 80 }, undefined],
    ['a text', { needed: '109', balance: 80 }, undefined],
    ['none, as an older server', {}, undefined],
  ])('too few credits, with %s', async (_name, sent, credits) => {
    const code = 'INSUFFICIENT_CREDITS';
    const { fetch } = recordingFetch(() =>
      Response.json({ error: { code, message: code }, code, ...sent }, { status: 402 })
    );
    const model = createProviderModel(buildRediaccProfile('premium'), {
      fetch,
      rediacc: IDS,
      secretNet: createRedactor(),
    });
    const error = await generateText({ model, prompt: 'hi' }).catch((e: unknown) => e);
    const event = rediaccErrorEvent(error) as { code?: string; credits?: unknown };
    expect(event.code).toBe(`AI_CREDITS_${code}`);
    expect(event.credits).toEqual(credits);
  });

  it.each(['standard', 'premium'] as const)(
    'is still said in our words when the retries of a helper call are spent on %s',
    async (tier) => {
      const { fetch, seen } = recordingFetch(busy);
      const model = createProviderModel(buildRediaccProfile(tier), {
        fetch,
        rediacc: IDS,
        secretNet: createRedactor(),
      });
      const error = await generateText({ model, prompt: 'hi' }).catch((e: unknown) => e);
      expect(RetryError.isInstance(error)).toBe(true);
      expect(seen).toHaveLength(3);
      // The judge and the other helpers show the message; a turn shows the event.
      expect(error).toMatchObject({ message: expect.stringContaining(EVENT.message) });
      expect(rediaccErrorEvent(error)).toEqual(EVENT);
    }
  );
});
