/**
 * The second net (PLAN-sma-security-first SC4, PLAN-sma-secrets Design 3): every model the
 * provider adapter builds runs an exact-value pass over the whole outgoing prompt with the session's
 * value list as it stands at send time, and counts each hit as `secret_redacted_late`. A value
 * planted in the system prompt, a user message and an unfenced tool result never reaches the
 * request body of the Anthropic or the OpenAI-compatible model, and a value learned in turn 2 is
 * caught in the turn-1 result the turn-2 request carries again.
 */

import type { Profile } from '@rediacc/shared/ai';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { generateText, type ModelMessage } from 'ai';
import { describe, expect, it } from 'vitest';
import { createSessionRedactor } from '../../serve/ai-redactor.js';
import {
  createProviderModel,
  nettedPrompt,
  SECRET_REDACTED_LATE,
  secretNetCount,
} from '../provider.js';

const SECRET = 'mN4bV7cX2zL9kJ6hG3fD8sA5pQ1w';
const LATE = 'opened-in-turn-two-Rt5Yu8Io2P';

const CONFIG = {
  resources: {
    repositories: {
      shop: {
        grand: 'main',
        tags: { main: { secrets: { DB_PASSWORD: { mode: 'env', value: SECRET } } } },
      },
    },
  },
} as unknown as RdcConfig;

const CAPS = { tools: true, streaming: true, parallelToolCalls: false, vision: false };

const PROFILES: Record<string, Profile> = {
  anthropic: {
    format: 'anthropic-messages',
    baseURL: 'https://api.anthropic.example/v1',
    key: 'sk-ant-mock',
    authScheme: 'x-api-key',
    model: 'claude-test',
    capabilities: CAPS,
  } as Profile,
  'openai-compatible': {
    format: 'openai-chat',
    baseURL: 'https://llm.openai.example/v1',
    key: 'sk-oai-mock',
    authScheme: 'bearer',
    model: 'gpt-test',
    capabilities: CAPS,
  } as Profile,
};

/** A non-streaming answer in the shape of each endpoint. */
function answerOf(url: string): unknown {
  if (url.endsWith('/messages')) {
    return {
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-test',
      content: [{ type: 'text', text: 'ok' }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 },
    };
  }
  return {
    id: 'chatcmpl-1',
    object: 'chat.completion',
    created: 1_764_000_000,
    model: 'gpt-test',
    choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  };
}

/** A fetch that records each request body and answers it; the guard has checked the URL first. */
function capturing(): { fetch: typeof fetch; bodies: string[] } {
  const bodies: string[] = [];
  const recorder: typeof fetch = (input, init) => {
    bodies.push(String(init?.body ?? ''));
    const url = input instanceof Request ? input.url : String(input);
    return Promise.resolve(
      new Response(JSON.stringify(answerOf(url)), {
        headers: { 'content-type': 'application/json' },
      })
    );
  };
  return { fetch: recorder, bodies };
}

/** The history of one turn whose tool result printed `printed`, unfenced. */
function historyWith(printed: string, userText: string): ModelMessage[] {
  return [
    { role: 'user', content: userText },
    {
      role: 'assistant',
      content: [{ type: 'tool-call', toolCallId: 't1', toolName: 'repo_env', input: {} }],
    },
    {
      role: 'tool',
      content: [
        {
          type: 'tool-result',
          toolCallId: 't1',
          toolName: 'repo_env',
          output: { type: 'text', value: printed },
        },
      ],
    },
  ];
}

describe('the second net', () => {
  it('names its counter secret_redacted_late', () => {
    expect(SECRET_REDACTED_LATE).toBe('secret_redacted_late');
  });

  for (const [name, profile] of Object.entries(PROFILES)) {
    it(`keeps a value out of the ${name} request body from the system prompt, a user message and an unfenced tool result, counting 3`, async () => {
      const { fetch, bodies } = capturing();
      const model = createProviderModel(profile, {
        fetch,
        secretNet: createSessionRedactor({ config: CONFIG }),
      });
      const before = secretNetCount();
      await generateText({
        model,
        system: `Context for this chat: ${SECRET}`,
        messages: historyWith(`DB_PASSWORD=${SECRET}`, `my password is ${SECRET}`),
      });
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).not.toContain(SECRET);
      expect(bodies[0]).toContain('⟦secret:repo/shop/main/secrets/DB_PASSWORD⟧');
      expect(secretNetCount() - before).toBe(3);
    });

    it(`control: a ${name} prompt with no known value goes out unchanged and counts nothing`, async () => {
      const { fetch, bodies } = capturing();
      const model = createProviderModel(profile, {
        fetch,
        secretNet: createSessionRedactor({ config: CONFIG }),
      });
      const before = secretNetCount();
      await generateText({
        model,
        system: 'Context for this chat: none',
        messages: historyWith('DB_HOST=db.internal password=hunter2hunter2', 'which host?'),
      });
      expect(bodies[0]).toContain('DB_HOST=db.internal');
      // Exact values only: a pair the fence's pattern rules would mask is no known value here.
      expect(bodies[0]).toContain('password=hunter2hunter2');
      expect(bodies[0]).not.toContain('⟦secret:');
      expect(secretNetCount() - before).toBe(0);
    });
  }

  it('leaves the ids the provider matches a call and its result by as written', async () => {
    const { fetch, bodies } = capturing();
    const model = createProviderModel(PROFILES.anthropic as Profile, {
      fetch,
      secretNet: createSessionRedactor({ config: CONFIG }),
    });
    const id = `call-${SECRET}`;
    const before = secretNetCount();
    await generateText({
      model,
      messages: [
        { role: 'user', content: 'show the env' },
        {
          role: 'assistant',
          content: [{ type: 'tool-call', toolCallId: id, toolName: 'repo_env', input: {} }],
        },
        {
          role: 'tool',
          content: [
            {
              type: 'tool-result',
              toolCallId: id,
              toolName: 'repo_env',
              output: { type: 'text', value: 'DB_HOST=db.internal' },
            },
          ],
        },
      ],
    });
    // Both the call and its result keep the id, so the provider still pairs them.
    expect(bodies[0]?.split(id)).toHaveLength(3);
    expect(secretNetCount() - before).toBe(0);
  });

  it('redacts in the turn-2 request a value from a slice opened in turn 2 that a turn-1 result carried', async () => {
    const { fetch, bodies } = capturing();
    const redactor = createSessionRedactor({ config: CONFIG });
    const model = createProviderModel(PROFILES.anthropic as Profile, {
      fetch,
      secretNet: redactor,
    });
    const turnOne = historyWith(`token ${LATE}`, 'show the env');
    await generateText({ model, messages: turnOne });
    // Control: before the slice opens the value is not known, so turn 1 carries it.
    expect(bodies[0]).toContain(LATE);
    redactor.learn([{ value: LATE, label: 'repo/shop/main/secrets/API_TOKEN' }]);
    const before = secretNetCount();
    await generateText({
      model,
      messages: [
        ...turnOne,
        { role: 'assistant', content: 'Shown.' },
        { role: 'user', content: 'again' },
      ],
    });
    expect(bodies[1]).not.toContain(LATE);
    expect(bodies[1]).toContain('⟦secret:repo/shop/main/secrets/API_TOKEN⟧');
    expect(secretNetCount() - before).toBe(1);
  });

  describe('structural keys are exempt only at their schema positions', () => {
    const KEYS = [
      'type',
      'role',
      'data',
      'mediaType',
      'toolName',
      'toolCallId',
      'providerOptions',
    ] as const;
    /** One object carrying the secret under every structural key name, nested once more. */
    const planted = (): Record<string, unknown> => ({
      ...Object.fromEntries(KEYS.map((key) => [key, SECRET])),
      nested: Object.fromEntries(KEYS.map((key) => [key, { [key]: SECRET }])),
    });
    /** Each planted object holds 2 * KEYS.length copies of the secret. */
    const PER_PLANT = 2 * KEYS.length;

    const prompt = [
      { role: 'system', content: 'be brief' },
      {
        role: 'user',
        content: [
          { type: 'text', text: 'hello', providerOptions: { acme: planted() } },
          {
            type: 'file',
            mediaType: 'text/plain',
            data: { type: 'text', text: `pw ${SECRET}` },
          },
        ],
        providerOptions: { acme: planted() },
      },
      {
        role: 'assistant',
        content: [
          {
            type: 'reasoning',
            text: 'thinking',
            providerOptions: { anthropic: { signature: `sig-${SECRET}`, note: planted() } },
          },
          {
            type: 'tool-call',
            toolCallId: `call-${SECRET}`,
            toolName: 'repo_env',
            input: planted(),
          },
        ],
      },
      {
        role: 'tool',
        content: [
          {
            type: 'tool-result',
            toolCallId: `call-${SECRET}`,
            toolName: 'repo_env',
            output: { type: 'json', value: planted() },
          },
          {
            type: 'tool-result',
            toolCallId: 'call-2',
            toolName: 'repo_env',
            output: { type: 'error-json', value: [planted()] },
          },
          {
            type: 'tool-result',
            toolCallId: 'call-3',
            toolName: 'repo_env',
            output: {
              type: 'content',
              value: [
                { type: 'text', text: SECRET, providerOptions: { acme: planted() } },
                { type: 'file', mediaType: 'image/png', data: { type: 'data', data: 'iVBORw0K' } },
              ],
            },
          },
        ],
      },
    ];

    it('masks a known value under each structural key name in tool output, tool input and user content', () => {
      const hits = { count: 0 };
      const out = JSON.stringify(
        nettedPrompt(prompt, createSessionRedactor({ config: CONFIG }), hits)
      );
      // The only copies left are the two call ids and the reasoning signature, all at schema
      // positions; every planted copy is masked.
      expect(out.split(SECRET)).toHaveLength(4);
      for (const key of KEYS) expect(out).not.toContain(`"${key}":"${SECRET}"`);
      expect(out).not.toContain(`pw ${SECRET}`);
      // 7 planted objects, the text file and the content text part.
      expect(hits.count).toBe(7 * PER_PLANT + 2);
    });

    it('control: the tool call id, the tool name, each part and message kind and the opaque tokens pass unchanged', () => {
      const out = nettedPrompt(prompt, createSessionRedactor({ config: CONFIG }), {
        count: 0,
      }) as typeof prompt;
      const assistant = out[2]?.content as Record<string, unknown>[];
      const tool = out[3]?.content as Record<string, unknown>[];
      expect(out.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'tool']);
      expect(assistant.map((part) => part.type)).toEqual(['reasoning', 'tool-call']);
      expect(assistant[1]?.toolCallId).toBe(`call-${SECRET}`);
      expect(assistant[1]?.toolName).toBe('repo_env');
      expect(tool[0]?.toolCallId).toBe(`call-${SECRET}`);
      expect(tool.map((part) => (part.output as { type: string }).type)).toEqual([
        'json',
        'error-json',
        'content',
      ]);
      const reasoningOptions = assistant[0]?.providerOptions as {
        anthropic: { signature: string };
      };
      expect(reasoningOptions.anthropic.signature).toBe(`sig-${SECRET}`);
      const content = (tool[2]?.output as { value: Record<string, unknown>[] }).value;
      expect(content[1]).toEqual({
        type: 'file',
        mediaType: 'image/png',
        data: { type: 'data', data: 'iVBORw0K' },
      });
    });

    it('control: a prompt with no known value comes back equal and counts nothing', () => {
      const clean = JSON.parse(
        JSON.stringify(prompt).split(SECRET).join('nothing-known')
      ) as unknown;
      const hits = { count: 0 };
      expect(nettedPrompt(clean, createSessionRedactor({ config: CONFIG }), hits)).toEqual(clean);
      expect(hits.count).toBe(0);
    });

    it('keeps a value under a structural key name in a JSON tool result out of the request body', async () => {
      const { fetch, bodies } = capturing();
      const model = createProviderModel(PROFILES.anthropic as Profile, {
        fetch,
        secretNet: createSessionRedactor({ config: CONFIG }),
      });
      await generateText({
        model,
        messages: [
          { role: 'user', content: 'show the env' },
          {
            role: 'assistant',
            content: [{ type: 'tool-call', toolCallId: 't1', toolName: 'repo_env', input: {} }],
          },
          {
            role: 'tool',
            content: [
              {
                type: 'tool-result',
                toolCallId: 't1',
                toolName: 'repo_env',
                output: { type: 'json', value: { type: SECRET, data: { toolCallId: SECRET } } },
              },
            ],
          },
        ],
      });
      expect(bodies[0]).not.toContain(SECRET);
      expect(bodies[0]).toContain('⟦secret:repo/shop/main/secrets/DB_PASSWORD⟧');
    });
  });
});
