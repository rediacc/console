/**
 * What `AiEgress` tells the account server about the provider of a call: a refusal of our account with its reason,
 * a failure, or that it answered. Anthropic's error types and codes are the documented ones
 * (https://platform.claude.com/docs/en/api/errors and the list of `ErrorDetails` in
 * https://platform.claude.com/docs/en/api/$shared#error_details, read 2026-12-24).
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

import { ANTHROPIC_KEY, chat, messages, setup, TOKEN, valid } from './helpers/ai-egress-harness';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const anthropicError = (
  status: number,
  type: string,
  message: string,
  details?: Record<string, unknown>
) =>
  Response.json(
    { type: 'error', error: { type, message, ...(details && { details }) } },
    { status }
  );

async function told(
  upstream: (request: Request) => Response | Promise<Response>,
  call = messages()
) {
  const { egress, calls, settle } = setup({ upstream });
  const response = await egress.fetch(call);
  const text = await response.text().catch(() => '');
  await settle();
  return { reports: calls.reports, status: response.status, text };
}

describe('a refusal of our account', () => {
  it.each([
    [402, 'billing_error', 'Billing error', undefined, 'credit'],
    [
      400,
      'invalid_request_error',
      'Your credit balance is too low to access the Anthropic API.',
      undefined,
      'credit',
    ],
    [
      429,
      'rate_limit_error',
      'You have reached your API usage limits: ...',
      { error_code: 'enforced_spend_limit_reached' },
      'spend-limit',
    ],
    [
      429,
      'rate_limit_error',
      'New words',
      { error_code: 'contract_spend_limit_reached' },
      'spend-limit',
    ],
    [
      400,
      'invalid_request_error',
      'You have reached your specified API usage limits. You will regain access on 2027-01-01.',
      undefined,
      'spend-limit',
    ],
    [401, 'authentication_error', 'invalid x-api-key', undefined, 'key'],
    [
      403,
      'permission_error',
      'Your API key does not have permission to use the specified resource.',
      undefined,
      'permission',
    ],
    [
      400,
      'invalid_request_error',
      'New words',
      { error_code: 'organization_on_hold', appeal_url: null },
      'blocked',
    ],
    [400, 'invalid_request_error', 'This organization has been disabled.', undefined, 'blocked'],
    [403, 'permission_error', 'This organization has been disabled.', undefined, 'blocked'],
  ])(
    '%i %s "%s" is told as its reason, and the customer reads none of it',
    async (status, type, message, details, reason) => {
      const {
        reports,
        status: answered,
        text,
      } = await told(() => anthropicError(status, type, message, details));
      expect(reports).toEqual([
        {
          provider: 'anthropic',
          sentAtMs: expect.any(Number),
          outcome: { kind: 'refused', reason, status },
        },
      ]);
      expect(answered).toBe(503);
      expect(JSON.parse(text)).toMatchObject({ code: 'ai-unavailable' });
      expect(text).not.toContain(message);
    }
  );

  it("tells the gateway's refusals from the provider's", async () => {
    const gateway = (status: number, code: number) => () =>
      Response.json({ success: false, error: [{ code, message: 'x' }] }, { status });
    const budget = () =>
      Response.json(
        { success: false, error: { message: 'Spending limit exceeded' } },
        { status: 429 }
      );
    expect((await told(gateway(401, 2009))).reports[0]?.outcome).toEqual({
      kind: 'refused',
      reason: 'gateway',
      status: 401,
    });
    const spent = await told(budget, chat(valid()));
    expect(spent.reports).toMatchObject([
      { provider: 'cloudflare', outcome: { kind: 'refused', reason: 'budget', status: 429 } },
    ]);
    expect(JSON.parse(spent.text)).toMatchObject({ code: 'ai-limit-reached' });
  });

  it('carries no text of the customer or the provider, no id and no key', async () => {
    const { egress, calls, settle } = setup({
      upstream: (request) =>
        anthropicError(
          402,
          'billing_error',
          `org-secret ${request.headers.get('x-api-key')} customer words`
        ),
    });
    await egress.fetch(messages({ messages: [{ role: 'user', content: 'customer words' }] }));
    await settle();
    const said = JSON.stringify(calls.reports);
    expect(calls.reports).toHaveLength(1);
    for (const word of ['customer', 'org-', 'user-1', 'conv-1', ANTHROPIC_KEY, TOKEN]) {
      expect(said).not.toContain(word);
    }
  });
});

const sse = (...events: Record<string, unknown>[]) =>
  events.map((e) => `event: ${String(e.type)}\ndata: ${JSON.stringify(e)}\n\n`).join('');
const START = { type: 'message_start', message: { usage: { input_tokens: 5, output_tokens: 1 } } };
const END = {
  type: 'message_delta',
  delta: { stop_reason: 'end_turn' },
  usage: { output_tokens: 3 },
};
const stream = (body: BodyInit) =>
  new Response(body, { headers: { 'content-type': 'text/event-stream' } });
const streamed = () => messages({ stream: true });

describe('a provider that fails', () => {
  it.each([500, 503, 504, 529])('is told for a %i', async (status) => {
    const { reports } = await told(() => anthropicError(status, 'api_error', 'x'));
    expect(reports.map((r) => r.outcome)).toEqual([{ kind: 'failed', status }]);
  });

  it('is told when nothing answers', async () => {
    const { reports, status } = await told(() => Promise.reject(new TypeError('network')));
    expect(status).toBe(502);
    expect(reports.map((r) => r.outcome)).toEqual([{ kind: 'failed', status: 0 }]);
  });

  it('is told when a stream carries an error, breaks off or ends before its final counts', async () => {
    const overloaded = {
      type: 'error',
      error: { type: 'overloaded_error', message: 'Overloaded' },
    };
    const broken = () => {
      let sent = false;
      return new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent) return controller.error(new Error('connection lost'));
          sent = true;
          controller.enqueue(new TextEncoder().encode(sse(START)));
        },
      });
    };
    for (const body of [() => sse(START, overloaded), broken, () => sse(START)]) {
      const { reports } = await told(() => stream(body()), streamed());
      expect(reports.map((r) => r.outcome)).toEqual([{ kind: 'failed', status: 200 }]);
    }
  });

  it('is not told when it is the customer who hangs up', async () => {
    const { egress, calls, settle } = setup({
      upstream: () =>
        stream(
          new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode(sse(START))) })
        ),
    });
    const response = await egress.fetch(streamed());
    const reader = response.body?.getReader();
    await reader?.read();
    await reader?.cancel();
    await settle();
    expect(calls.commits).toHaveLength(1);
    expect(calls.reports).toEqual([]);

    const gone = new AbortController();
    const aborted = setup({
      upstream: () => {
        gone.abort();
        return Promise.reject(new DOMException('aborted', 'AbortError'));
      },
    });
    await aborted.egress.fetch(new Request(messages(), { signal: gone.signal }));
    await aborted.settle();
    expect(aborted.calls.reports).toEqual([]);
  });
});

describe('a caller that hangs up', () => {
  const held = (...events: Record<string, unknown>[]) =>
    setup({
      upstream: () =>
        stream(
          new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode(sse(...events))) })
        ),
    });
  /** What is told of a call whose caller gives up after `ms`, before any answer has begun. */
  const givenUpAfter = async (ms: number, call: Request) => {
    const gone = new AbortController();
    const run = setup({
      upstream: () => {
        vi.spyOn(Date, 'now').mockReturnValue(Date.now() + ms);
        gone.abort();
        return Promise.reject(new DOMException('aborted', 'AbortError'));
      },
    });
    await run.egress.fetch(new Request(call, { signal: gone.signal }));
    await run.settle();
    vi.mocked(Date.now).mockRestore();
    return run.calls.reports.map((r) => r.outcome);
  };
  const readOnceAndCancel = async (
    { egress, settle }: ReturnType<typeof setup>,
    afterMs = 0,
    call = streamed()
  ) => {
    const response = await egress.fetch(call);
    const reader = response.body?.getReader();
    await reader?.read();
    // A part that is there already is taken now, so what still waits after this is owed by the provider.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + afterMs);
    await reader?.cancel();
    await settle();
  };

  it('after the final counts has had its answer, so the provider is up', async () => {
    const run = held(START, END);
    await readOnceAndCancel(run);
    expect(run.calls.reports.map((r) => r.outcome)).toEqual([{ kind: 'ok' }]);
  });

  it('after a pause of its own, with a part of the answer waiting for it, says nothing about the provider', async () => {
    let part = 0;
    const run = setup({
      upstream: () =>
        stream(
          new ReadableStream<Uint8Array>({
            pull: (c) =>
              c.enqueue(new TextEncoder().encode(sse(part++ === 0 ? START : { type: 'ping' }))),
          })
        ),
    });
    await readOnceAndCancel(run, 61_000);
    expect(run.calls.commits).toHaveLength(1);
    expect(run.calls.reports).toEqual([]);
  });

  it('after a minute of silence was left hanging by the provider', async () => {
    const run = held(START);
    await readOnceAndCancel(run, 61_000);
    expect(run.calls.reports.map((r) => r.outcome)).toEqual([{ kind: 'failed', status: 200 }]);

    expect(await givenUpAfter(61_000, streamed())).toEqual([{ kind: 'failed', status: 0 }]);
  });

  it('on an answer that is not streamed says nothing, since a long one begins as late as it ends', async () => {
    expect(await givenUpAfter(240_000, messages())).toEqual([]);
    // The gateway has a limit of its own, and that is the provider's doing.
    const { reports } = await told(() =>
      Response.json(
        { success: false, error: [{ code: 2014, message: 'timeout' }] },
        { status: 504 }
      )
    );
    expect(reports.map((r) => r.outcome)).toEqual([{ kind: 'failed', status: 504 }]);
  });

  it('while the body of an answer that is not streamed is on its way says nothing either', async () => {
    let body!: ReadableStreamDefaultController<Uint8Array>;
    const run = setup({
      upstream: () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start: (c) => {
              body = c;
              c.enqueue(new TextEncoder().encode('{'));
            },
          }),
          { headers: { 'content-type': 'application/json' } }
        ),
    });
    const response = await run.egress.fetch(messages());
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    await reader.read();
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 61_000);
    // The body is still open when the caller hangs up, and until the last look at what was told.
    const left = reader.cancel();
    await new Promise((resolve) => setImmediate(resolve));
    expect(run.calls.reports).toEqual([]);
    expect(run.calls.commits).toEqual([]);
    body.close();
    await left;
    await run.settle();
    expect(run.calls.commits).toHaveLength(1);
    expect(run.calls.reports).toEqual([]);
  });
});

describe('a provider that answers', () => {
  it('is told as well, by an answer read to its end and by a refusal of the call itself', async () => {
    const whole = await told(() => stream(sse(START, END)), streamed());
    expect(whole.reports.map((r) => r.outcome)).toEqual([{ kind: 'ok' }]);
    for (const answer of [
      anthropicError(400, 'invalid_request_error', 'messages: at least one message is required'),
      anthropicError(413, 'request_too_large', 'x'),
      anthropicError(429, 'rate_limit_error', 'x', { error_code: 'ramp_limit_exceeded' }),
    ]) {
      const { reports } = await told(() => answer);
      expect(reports.map((r) => r.outcome)).toEqual([{ kind: 'answered' }]);
    }
  });

  it('is served as before by an account server that does not know the report yet', async () => {
    const serve = async (options: Parameters<typeof setup>[0]) => {
      const { egress, calls, settle } = setup(options);
      const response = await egress.fetch(chat(valid()));
      const text = await response.text();
      await settle();
      return { status: response.status, text, usage: calls.commits.map((c) => c.usage) };
    };
    const old = await serve({ report: () => Promise.reject(new Error('no such method')) });
    expect(old).toEqual(await serve({}));
    expect(old.status).toBe(200);
    expect(old.usage).toEqual([{ promptTokens: 12, completionTokens: 34 }]);
  });

  it('is not taken for refusing us when its 400 repeats the words of a request', async () => {
    for (const words of [
      'Your credit balance is too low to access the Anthropic API.',
      'This organization has been disabled.',
      'You have reached your API usage limits',
    ]) {
      const { reports } = await told(() =>
        anthropicError(400, 'invalid_request_error', `messages.0.role: unexpected value "${words}"`)
      );
      expect(reports.map((r) => r.outcome)).toEqual([{ kind: 'answered' }]);
    }
  });
});
