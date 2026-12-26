/**
 * Provider adapter (AP5 of PLAN-console-ai-providers) against a local mock HTTP
 * server speaking Anthropic Messages and OpenAI chat, both streaming a tool call.
 *
 * The profile keeps its real public https base URL, so the D5 guard sees what
 * production sees; the fetch handed to the adapter then sends the guarded
 * request to the mock server on loopback.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { EffortLevel, Profile } from '@rediacc/shared/ai';
import { WK_ACCOUNT_EGRESS_HOST } from '@rediacc/shared/config/well-known.generated';
import { jsonSchema, streamText, tool } from 'ai';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import { modelBuildersOf } from '../../serve/ai-routes-model.js';
import { AiApprovalLedger } from '../approvals.js';
import { AiConversationStore } from '../autonomy.js';
import { byCodeUnit, runAiTurn } from '../loop.js';
import {
  createProviderModel,
  effortProviderOptions,
  guardedFetch,
  LOCAL_ORIGINS_ENV,
  type LocalEndpoint,
  localEndpointPolicyOf,
  ProviderProfileError,
  promptCacheKeyOf,
} from '../provider.js';
import type { AiModelCall } from '../usage.js';

interface Recorded {
  method: string;
  path: string;
  headers: IncomingMessage['headers'];
  body: Record<string, unknown>;
}

const recorded: Recorded[] = [];
let server: Server;
let origin = '';

function sse(res: ServerResponse, frames: string[]): void {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
  for (const frame of frames) res.write(frame);
  res.end();
}

/** The prompt cache counts the mock Messages endpoint reports in `message_start`. */
let anthropicCacheUsage: Record<string, number> = {};

function anthropicStream(res: ServerResponse): void {
  const event = (type: string, data: Record<string, unknown>) =>
    `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  sse(res, [
    event('message_start', {
      message: {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-test',
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 12, output_tokens: 1, ...anthropicCacheUsage },
      },
    }),
    event('content_block_start', {
      index: 0,
      content_block: { type: 'tool_use', id: 'toolu_1', name: 'echo_nonce', input: {} },
    }),
    event('content_block_delta', {
      index: 0,
      delta: { type: 'input_json_delta', partial_json: '{"nonce":' },
    }),
    event('content_block_delta', {
      index: 0,
      delta: { type: 'input_json_delta', partial_json: '"n-4242"}' },
    }),
    event('content_block_stop', { index: 0 }),
    event('message_delta', {
      delta: { stop_reason: 'tool_use', stop_sequence: null },
      usage: { output_tokens: 9 },
    }),
    event('message_stop', {}),
  ]);
}

function openaiStream(res: ServerResponse): void {
  const chunk = (delta: Record<string, unknown>, finish: string | null) =>
    `data: ${JSON.stringify({
      id: 'chatcmpl-1',
      object: 'chat.completion.chunk',
      created: 1_764_000_000,
      model: 'gpt-test',
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`;
  sse(res, [
    chunk(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: 'call_1',
            type: 'function',
            function: { name: 'echo_nonce', arguments: '' },
          },
        ],
      },
      null
    ),
    chunk({ tool_calls: [{ index: 0, function: { arguments: '{"nonce":' } }] }, null),
    chunk({ tool_calls: [{ index: 0, function: { arguments: '"n-4242"}' } }] }, null),
    chunk({}, 'tool_calls'),
    `data: ${JSON.stringify({
      id: 'chatcmpl-1',
      object: 'chat.completion.chunk',
      created: 1_764_000_000,
      model: 'gpt-test',
      choices: [],
      usage: { prompt_tokens: 12, completion_tokens: 9, total_tokens: 21 },
    })}\n\n`,
    'data: [DONE]\n\n',
  ]);
}

/** The mock provider: two streaming endpoints, a redirect, and the redirect's target. */
function respond(path: string, res: ServerResponse): void {
  const routes: Record<string, () => void> = {
    '/v1/messages': () => anthropicStream(res),
    '/v1/chat/completions': () => openaiStream(res),
    // A loopback target the test fetch can reach, so following the redirect would be observable.
    '/v1/redirect/chat/completions': () => {
      res.writeHead(307, { location: `${origin}/v1/leak` });
      res.end();
    },
    '/v1/leak': () => {
      res.writeHead(200);
      res.end('{}');
    },
  };
  const route = routes[path];
  if (route) {
    route();
    return;
  }
  res.writeHead(404);
  res.end();
}

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (part: Buffer) => {
      raw += part.toString('utf8');
    });
    req.on('end', () => {
      const path = req.url ?? '';
      recorded.push({
        method: req.method ?? '',
        path,
        headers: req.headers,
        body: raw ? (JSON.parse(raw) as Record<string, unknown>) : {},
      });
      respond(path, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const savedAnthropicKey = process.env.ANTHROPIC_API_KEY;

afterEach(() => {
  recorded.length = 0;
  anthropicCacheUsage = {};
  if (savedAnthropicKey === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = savedAnthropicKey;
});

/** Sends a guarded request to the mock server, keeping its path and query. */
const toMock: typeof fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  return fetch(`${origin}${url.pathname}${url.search}`, init);
};

const CAPS = { tools: true, streaming: true, parallelToolCalls: false, vision: false };

function anthropicProfile(over: Partial<Profile> = {}): Profile {
  return {
    format: 'anthropic-messages',
    baseURL: 'https://api.anthropic.example/v1',
    key: 'sk-ant-mock',
    authScheme: 'x-api-key',
    model: 'claude-test',
    capabilities: CAPS,
    ...over,
  } as Profile;
}

function openaiProfile(over: Partial<Profile> = {}): Profile {
  return {
    format: 'openai-chat',
    baseURL: 'https://llm.openai.example/v1',
    key: 'sk-oai-mock',
    authScheme: 'bearer',
    model: 'gpt-test',
    capabilities: CAPS,
    ...over,
  } as Profile;
}

const echoNonce = tool({
  description: 'Echo the nonce back.',
  inputSchema: jsonSchema<{ nonce: string }>({
    type: 'object',
    properties: { nonce: { type: 'string' } },
    required: ['nonce'],
    additionalProperties: false,
  }),
});

async function runTurn(profile: Profile, effort?: EffortLevel) {
  const model = createProviderModel(profile, { fetch: toMock, secretNet: createRedactor() });
  const providerOptions = effortProviderOptions(model, effort);
  const result = streamText({
    model,
    prompt: 'Call echo_nonce with nonce n-4242.',
    maxOutputTokens: 256,
    tools: { echo_nonce: echoNonce },
    ...(providerOptions ? { providerOptions } : {}),
  });
  const parts: string[] = [];
  for await (const part of result.fullStream) parts.push(part.type);
  return { toolCalls: await result.toolCalls, finishReason: await result.finishReason, parts };
}

describe('anthropic-messages profile', () => {
  it('streams a tool call from the Messages endpoint with the x-api-key header', async () => {
    const turn = await runTurn(anthropicProfile());
    expect(turn.toolCalls.map((c) => [c.toolName, c.input])).toEqual([
      ['echo_nonce', { nonce: 'n-4242' }],
    ]);
    expect(turn.finishReason).toBe('tool-calls');
    expect(turn.parts).toContain('tool-input-delta');

    expect(recorded).toHaveLength(1);
    const [req] = recorded;
    expect(req.method).toBe('POST');
    expect(req.path).toBe('/v1/messages');
    expect(req.headers['x-api-key']).toBe('sk-ant-mock');
    expect(req.headers.authorization).toBeUndefined();
    expect(req.body.model).toBe('claude-test');
    expect(req.body.stream).toBe(true);
  });

  it('sends the key as a bearer token when the profile says so', async () => {
    await runTurn(anthropicProfile({ authScheme: 'bearer' }));
    expect(recorded[0].headers.authorization).toBe('Bearer sk-ant-mock');
    expect(recorded[0].headers['x-api-key']).toBeUndefined();
  });

  it('never sends ANTHROPIC_API_KEY on a byokOnly profile, only its gateway header', async () => {
    process.env.ANTHROPIC_API_KEY = 'sk-ant-from-the-environment';
    const byok = anthropicProfile({
      byokOnly: true,
      headers: { 'cf-aig-authorization': 'Bearer gw-token' },
    });
    delete (byok as { key?: string }).key;
    await runTurn(byok);
    const headers = recorded[0].headers;
    expect(headers['cf-aig-authorization']).toBe('Bearer gw-token');
    expect(headers['x-api-key']).toBeUndefined();
    expect(headers.authorization).toBeUndefined();
    expect(JSON.stringify(headers)).not.toContain('sk-ant-from-the-environment');
  });
});

describe('openai-chat profile', () => {
  it('streams a tool call from the chat completions endpoint with a bearer key and profile headers', async () => {
    const turn = await runTurn(openaiProfile({ headers: { 'x-portkey-config': 'cfg-1' } }));
    expect(turn.toolCalls.map((c) => [c.toolName, c.input])).toEqual([
      ['echo_nonce', { nonce: 'n-4242' }],
    ]);
    expect(turn.finishReason).toBe('tool-calls');

    const [req] = recorded;
    expect(req.path).toBe('/v1/chat/completions');
    expect(req.headers.authorization).toBe('Bearer sk-oai-mock');
    expect(req.headers['x-portkey-config']).toBe('cfg-1');
    expect(req.body.model).toBe('gpt-test');
    expect(req.body.stream).toBe(true);
    expect(req.body.tools).toEqual([
      expect.objectContaining({
        type: 'function',
        function: expect.objectContaining({ name: 'echo_nonce' }),
      }),
    ]);
  });

  it('sends an assistant message that only called a tool with empty text, never with null', async () => {
    // Cloudflare's endpoint answers HTTP 400 to `content: null`, so every second step of a turn failed.
    const model = createProviderModel(openaiProfile(), {
      fetch: toMock,
      secretNet: createRedactor(),
    });
    const call = { toolCallId: 'c1', toolName: 'echo_nonce' };
    const result = streamText({
      model,
      messages: [
        { role: 'user', content: 'go' },
        { role: 'assistant', content: [{ type: 'tool-call', ...call, input: { nonce: 'n' } }] },
        {
          role: 'tool',
          content: [{ type: 'tool-result', ...call, output: { type: 'text', value: 'n' } }],
        },
      ],
      tools: { echo_nonce: echoNonce },
    });
    await result.consumeStream();
    const { messages } = recorded[0].body as {
      messages: { role: string; content: unknown; tool_calls?: unknown[] }[];
    };
    const assistant = messages.find((m) => m.role === 'assistant');
    expect(assistant?.content).toBe('');
    expect(assistant?.tool_calls).toHaveLength(1);
  });

  it('sends the key as x-api-key when the profile says so', async () => {
    await runTurn(openaiProfile({ authScheme: 'x-api-key' }));
    expect(recorded[0].headers['x-api-key']).toBe('sk-oai-mock');
    expect(recorded[0].headers.authorization).toBeUndefined();
  });
});

describe('effort on the request (operator ruling 2026-11-30)', () => {
  it('sends output_config.effort to Anthropic and reasoning_effort to an OpenAI-compatible endpoint', async () => {
    await runTurn(anthropicProfile(), 'low');
    expect(recorded[0].body.output_config).toEqual({ effort: 'low' });
    recorded.length = 0;
    await runTurn(openaiProfile(), 'high');
    expect(recorded[0].body.reasoning_effort).toBe('high');
  });

  it('control: no effort, no field', async () => {
    await runTurn(anthropicProfile());
    expect(recorded[0].body.output_config).toBeUndefined();
    recorded.length = 0;
    await runTurn(openaiProfile());
    expect(recorded[0].body.reasoning_effort).toBeUndefined();
  });
});

/** One runAiTurn on `profile` against the mock server, with the registry-like catalog. */
async function runLoopTurn(profile: Profile, extra: { context?: string; cacheKey?: string } = {}) {
  const model = createProviderModel(profile, { fetch: toMock, secretNet: createRedactor() });
  const calls: AiModelCall[] = [];
  const events: { type: string }[] = [];
  await runAiTurn({
    model,
    tools: { echo_nonce: echoNonce, zz_last: echoNonce, aa_first: echoNonce },
    messages: [{ role: 'user', content: 'Call echo_nonce with nonce n-4242.' }],
    emit: (event) => events.push(event),
    issueApproval: () => 'token',
    onModelCall: (call) => calls.push(call),
    ...extra,
  });
  return { calls, events };
}

/** Every `cache_control` object anywhere in a request body. */
function cacheMarkers(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(cacheMarkers);
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, inner]) =>
    key === 'cache_control' && inner != null ? [inner] : cacheMarkers(inner)
  );
}

describe('prompt caching on the request (operator request 2026-12-01)', () => {
  it('marks the last tool and the system prompt for an hour and the history once, four markers at most', async () => {
    await runLoopTurn(anthropicProfile(), { context: 'ledger line r1' });
    const body = recorded[0].body as {
      tools: { name: string; cache_control?: unknown }[];
      system: { type: string; text: string; cache_control?: unknown }[];
      cache_control?: unknown;
    };
    const hour = { type: 'ephemeral', ttl: '1h' };
    expect(cacheMarkers(body).length).toBeLessThanOrEqual(4);
    expect(body.tools.at(-1)?.cache_control).toEqual(hour);
    expect(body.tools.slice(0, -1).every((t) => t.cache_control === undefined)).toBe(true);
    const names = body.tools.map((t) => t.name);
    expect(names).toEqual([...names].sort(byCodeUnit));
    expect(body.system.at(-1)?.cache_control).toEqual(hour);
    expect(JSON.stringify(body.system)).not.toContain('ledger line r1');
    expect(body.cache_control).toEqual({ type: 'ephemeral' });
  });

  it('reports the cache reads and writes the Messages endpoint answered', async () => {
    anthropicCacheUsage = { cache_creation_input_tokens: 1800, cache_read_input_tokens: 20_000 };
    const { calls, events } = await runLoopTurn(anthropicProfile());
    expect(calls[0]).toMatchObject({
      inputTokens: 12 + 1800 + 20_000,
      cachedTokens: 20_000,
      cacheWriteTokens: 1800,
    });
    expect(events.find((e) => e.type === 'usage')).toMatchObject({
      cacheReadTokens: 20_000,
      cacheWriteTokens: 1800,
    });
  });

  it('sends the OpenAI preset a prompt_cache_key and no cache_control', async () => {
    const key = promptCacheKeyOf('conv-1');
    await runLoopTurn(openaiProfile({ preset: 'openai' }), { cacheKey: key });
    expect(recorded[0].body.prompt_cache_key).toBe(key);
    expect(key).not.toContain('conv-1');
    expect(cacheMarkers(recorded[0].body)).toEqual([]);
  });

  it('control: another OpenAI-compatible endpoint gets no prompt_cache_key', async () => {
    await runLoopTurn(openaiProfile(), { cacheKey: promptCacheKeyOf('conv-1') });
    expect(recorded[0].body.prompt_cache_key).toBeUndefined();
  });
});

describe('the D5 guard', () => {
  it.each([
    ['account.internal', `https://${WK_ACCOUNT_EGRESS_HOST}/v1`],
    ['loopback', 'https://127.0.0.1/v1'],
    ['RFC 1918', 'https://192.168.1.10/v1'],
    ['plain http', 'http://api.anthropic.example/v1'],
  ])('refuses to build a model for a %s base URL', (_label, baseURL) => {
    expect(() =>
      createProviderModel(anthropicProfile({ baseURL }), {
        fetch: toMock,
        secretNet: createRedactor(),
      })
    ).toThrow(ProviderProfileError);
    expect(recorded).toEqual([]);
  });

  it('refuses a profile header that collides with the auth header', () => {
    expect(() =>
      createProviderModel(openaiProfile({ headers: { Authorization: 'Bearer other' } }), {
        secretNet: createRedactor(),
      })
    ).toThrow(/collides with the bearer auth header/);
  });

  it('re-runs the guard on each request URL at call time, before anything is sent', async () => {
    const send = guardedFetch(openaiProfile(), toMock);
    await expect(send('https://10.0.0.5/v1/chat/completions', { method: 'POST' })).rejects.toThrow(
      /private network address/
    );
    await expect(
      send('https://elsewhere.example/v1/chat/completions', { method: 'POST' })
    ).rejects.toThrow(/outside the profile's baseURL/);
    expect(recorded).toEqual([]);
    // control: a URL under the profile's base URL goes out
    const ok = await send('https://llm.openai.example/v1/chat/completions', {
      method: 'POST',
      body: '{}',
    });
    expect(ok.status).toBe(200);
    expect(recorded).toHaveLength(1);
  });

  it('refuses a Request object, whose method and body it would not forward', async () => {
    const send = guardedFetch(openaiProfile(), toMock);
    const request = new Request('https://llm.openai.example/v1/chat/completions', {
      method: 'POST',
      body: '{}',
    });
    await expect(send(request)).rejects.toThrow(/takes a URL and an init/);
    expect(recorded).toEqual([]);
  });

  it('refuses a redirect instead of following it with the key', async () => {
    const send = guardedFetch(openaiProfile(), toMock);
    await expect(
      send('https://llm.openai.example/v1/redirect/chat/completions', {
        method: 'POST',
        body: '{}',
      })
    ).rejects.toThrow();
    expect(recorded.map((r) => r.path)).toEqual(['/v1/redirect/chat/completions']);
  });
});

describe('the local preset (Design E of agent/plans/PLAN-sma-onprem-ai.md)', () => {
  /** A local profile at the mock server, which listens on loopback over plain http. */
  const localProfile = (over: Partial<Profile> = {}): Profile =>
    openaiProfile({ baseURL: `${origin}/v1`, key: 'local-bearer', preset: 'local', ...over });
  const daemon = (...allowedOrigins: string[]): LocalEndpoint => ({
    placement: 'daemon',
    allowedOrigins,
  });
  const container = (...allowedOrigins: string[]): LocalEndpoint => ({
    placement: 'container',
    allowedOrigins,
  });
  const post = { method: 'POST', body: '{}' };

  it('refuses to build a local profile under the container executor, and with no policy at all', () => {
    for (const local of [container(origin), undefined]) {
      expect(() =>
        createProviderModel(localProfile(), {
          secretNet: createRedactor(),
          ...(local ? { local } : {}),
        })
      ).toThrow(/runs only on the on-prem executor daemon/);
    }
    expect(recorded).toEqual([]);
  });

  it('refuses every call of a local profile under the container executor', async () => {
    for (const send of [
      guardedFetch(localProfile(), toMock, container(origin)),
      guardedFetch(localProfile()),
    ]) {
      await expect(send(`${origin}/v1/chat/completions`, post)).rejects.toThrow(
        /runs only on the on-prem executor daemon/
      );
    }
    expect(recorded).toEqual([]);
  });

  it('streams a tool call from a listed local endpoint on the daemon, over http with its bearer key', async () => {
    const model = createProviderModel(localProfile(), {
      secretNet: createRedactor(),
      local: daemon(origin),
    });
    const result = streamText({
      model,
      prompt: 'Call echo_nonce with nonce n-4242.',
      tools: { echo_nonce: echoNonce },
    });
    const calls = await result.toolCalls;
    expect(calls.map((c) => [c.toolName, c.input])).toEqual([['echo_nonce', { nonce: 'n-4242' }]]);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].path).toBe('/v1/chat/completions');
    expect(recorded[0].headers.authorization).toBe('Bearer local-bearer');
  });

  it('refuses a local endpoint the daemon does not list, at build and at call time', async () => {
    const unlisted = daemon('http://10.0.0.5:8080');
    expect(() =>
      createProviderModel(localProfile(), { secretNet: createRedactor(), local: unlisted })
    ).toThrow(/has not listed for local AI/);
    await expect(
      guardedFetch(localProfile(), toMock, unlisted)(`${origin}/v1/chat/completions`, post)
    ).rejects.toThrow(/has not listed for local AI/);
    expect(recorded).toEqual([]);
  });

  it('resolves a local host name once, at connect, and keeps every request on that address', async () => {
    const named = `http://ai-chat.test:${new URL(origin).port}`;
    const asked: string[] = [];
    const send = guardedFetch(localProfile({ baseURL: `${named}/v1` }), toMock, {
      ...daemon(named),
      resolve: (host) => {
        asked.push(host);
        return Promise.resolve({ address: '127.0.0.1', family: 4 });
      },
    });
    expect(asked).toEqual([]);
    for (let i = 0; i < 2; i += 1) {
      const answer = await send(`${named}/v1/chat/completions`, post);
      expect(answer.status).toBe(200);
      await answer.text();
    }
    expect(asked).toEqual(['ai-chat.test']);
    // The request names the host it was sent to; only the connect went to the pinned address.
    expect(recorded.map((r) => r.headers.host)).toEqual([new URL(named).host, new URL(named).host]);
  });

  it('refuses to connect a local host name that resolves to a link-local address', async () => {
    const named = 'http://ai-chat.test:8080';
    const send = guardedFetch(localProfile({ baseURL: `${named}/v1` }), toMock, {
      ...daemon(named),
      resolve: () => Promise.resolve({ address: '169.254.169.254', family: 4 }),
    });
    await expect(send(`${named}/v1/chat/completions`, post)).rejects.toThrow(/link-local/);
    expect(recorded).toEqual([]);
  });

  it('refuses a redirect from the local endpoint instead of following it with the key', async () => {
    const send = guardedFetch(localProfile(), toMock, daemon(origin));
    await expect(send(`${origin}/v1/redirect/chat/completions`, post)).rejects.toThrow(/redirect/);
    expect(recorded.map((r) => r.path)).toEqual(['/v1/redirect/chat/completions']);
  });

  it.each(['openai', 'litellm', undefined])(
    'control: the %s preset still refuses the local URL on the daemon that lists it',
    (preset) => {
      const other = localProfile(preset ? { preset } : {});
      if (!preset) delete (other as { preset?: string }).preset;
      expect(() =>
        createProviderModel(other, { secretNet: createRedactor(), local: daemon(origin) })
      ).toThrow(/must use https/);
    }
  );

  it("builds a chat's local model under the placement's rules: the daemon reaches it, a container refuses", async () => {
    const sources = { team: { providers: { box: localProfile() }, default: 'box' } };
    const principal = {
      orgId: 'org-1',
      teamId: null,
      userId: 'user-1',
      userEmail: 'user@example.com',
      orgRole: 'owner' as const,
    };
    const routeDeps = { modes: new AiConversationStore(), approvals: new AiApprovalLedger() };
    const builders = (local?: LocalEndpoint) => {
      const built = modelBuildersOf(routeDeps, local);
      return built.buildModel(
        sources,
        undefined,
        built.rediaccOf(principal, 'conv-1', createRedactor())
      );
    };
    for (const local of [container(origin), undefined]) {
      expect(builders(local)).toMatchObject({ status: 422 });
    }
    const admitted = builders(daemon(origin));
    if (!('model' in admitted)) throw new Error('the daemon refused its listed local endpoint');
    const result = streamText({
      model: admitted.model,
      prompt: 'Call echo_nonce with nonce n-4242.',
      tools: { echo_nonce: echoNonce },
    });
    expect((await result.toolCalls).map((c) => c.toolName)).toEqual(['echo_nonce']);
    expect(recorded.map((r) => r.path)).toEqual(['/v1/chat/completions']);
  });

  it('reads the daemon admin list from the environment, and admits nothing in a container', () => {
    const listed = 'http://ai-chat:8080, http://10.0.0.5:8080';
    expect(localEndpointPolicyOf('daemon', listed)).toEqual({
      placement: 'daemon',
      allowedOrigins: ['http://ai-chat:8080', 'http://10.0.0.5:8080'],
    });
    expect(localEndpointPolicyOf('container', listed)).toEqual({
      placement: 'container',
      allowedOrigins: [],
    });
    expect(localEndpointPolicyOf('daemon', undefined)).toEqual({
      placement: 'daemon',
      allowedOrigins: [],
    });
    expect(() => localEndpointPolicyOf('daemon', 'http://ai-chat:8080/v1')).toThrow(
      /REDIACC_AI_LOCAL_ORIGINS.*http:\/\/ai-chat:8080\/v1/
    );
    // With no list passed, the daemon reads the process environment's.
    const saved = process.env[LOCAL_ORIGINS_ENV];
    process.env[LOCAL_ORIGINS_ENV] = 'http://ai-chat:8080';
    try {
      expect(localEndpointPolicyOf('daemon').allowedOrigins).toEqual(['http://ai-chat:8080']);
    } finally {
      if (saved === undefined) delete process.env[LOCAL_ORIGINS_ENV];
      else process.env[LOCAL_ORIGINS_ENV] = saved;
    }
  });
});
