/**
 * The proxy side of a hosted MCP `tools/call` (agent/plans/PLAN-rmcp-remote-worker.md RW-T2, Design 1 and 7): the `McpExecutor` entrypoint pins the grant's org at the placement the MCP Worker resolved, and `OrgExecutor.mcpCall` posts the forward to the container's MCP call route as the request body.
 *
 * The container is the harness fake (src/__tests__/helpers/org-executor-harness.ts); the entrypoint test drives a stub ORG_EXECUTOR namespace.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => {
  class Base {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  }
  return { DurableObject: Base, WorkerEntrypoint: Base };
});

import { type Env, GrantRevoker, McpExecutor } from '../index';
import { MCP_CALL_PATH, type McpCallAnswer, type McpCallForward } from '../org-executor-mcp';
import { executorName } from '../placement';
import { harness, ORG, T0 } from './helpers/org-executor-harness';

/** A recognisable stand-in for base64url(S): any URL, header or log line holding it is a leak. */
const SECRET = 'U2VjcmV0LW9mLXRoZS1hZ2VudC1ncmFudC0zMi1ieXRlcw';

function forward(overrides: Partial<McpCallForward> = {}): McpCallForward {
  return {
    grantId: 'eu_grant1',
    secret: SECRET,
    tool: 'job_logs',
    args: { 'job-id': 'j1', page: 2 },
    requestId: 'req-1',
    attachMs: 45_000,
    ...overrides,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('OrgExecutor.mcpCall', () => {
  it('posts the forward as the body of the MCP call route: S is in the body and in no URL or header', async () => {
    const h = harness();
    await h.ready;
    let seen:
      | { url: string; method: string; headers: [string, string][]; body: string }
      | undefined;
    const page = {
      result: {
        content: [
          { type: 'text', text: 'line 100001...' },
          { type: 'text', text: '{"paging":{"page":2,"pages":3,"totalChars":250000,"cursor":3}}' },
        ],
        isError: false,
      },
    };
    h.container.app = async (request) => {
      seen = {
        url: request.url,
        method: request.method,
        headers: [...request.headers.entries()],
        body: await request.text(),
      };
      return Response.json(page);
    };
    await h.executor.pin(ORG, 0, 'light');
    const answer = await h.executor.mcpCall(forward());

    expect(seen?.method).toBe('POST');
    expect(new URL(seen?.url ?? '').pathname).toBe(MCP_CALL_PATH);
    expect(seen?.url).not.toContain(SECRET);
    expect(JSON.stringify(seen?.headers)).not.toContain(SECRET);
    expect(JSON.parse(seen?.body ?? '{}')).toEqual(forward());
    // The container's answer, paging cursor included, comes back untouched.
    expect(answer).toEqual({ ok: true, answer: page });
    expect(JSON.stringify((console.warn as ReturnType<typeof vi.fn>).mock.calls)).not.toContain(
      SECRET
    );
  });

  it('answers the container refusal code, and EXECUTOR_START_FAILED when no container runs', async () => {
    const h = harness();
    await h.ready;
    expect(await h.executor.mcpCall(forward())).toEqual({
      ok: false,
      code: 'EXECUTOR_START_FAILED',
      status: 503,
      reason: 'The executor could not be started.',
    });
    h.container.app = () => Response.json({ code: 'EXECUTOR_SESSION_UNKNOWN' }, { status: 401 });
    await h.executor.pin(ORG, 0, 'light');
    expect(await h.executor.mcpCall(forward())).toEqual({
      ok: false,
      code: 'EXECUTOR_SESSION_UNKNOWN',
      status: 401,
    });
    h.container.app = () => new Response('not json', { status: 200 });
    expect(await h.executor.mcpCall(forward())).toEqual({
      ok: false,
      code: 'EXECUTOR_FAILED',
      status: 502,
      reason: 'The container answered a body that is not JSON.',
    });
  });

  it("carries a non-JSON failure body's text as the reason, so a bare framework 500 is not a bare EXECUTOR_FAILED", async () => {
    const h = harness();
    await h.ready;
    await h.executor.pin(ORG, 0, 'light');
    h.container.app = () => new Response('Internal Server Error', { status: 500 });
    expect(await h.executor.mcpCall(forward())).toEqual({
      ok: false,
      code: 'EXECUTOR_FAILED',
      status: 500,
      reason: 'Internal Server Error',
    });
    // Control: a JSON body with no text says nothing extra.
    h.container.app = () => Response.json({}, { status: 500 });
    expect(await h.executor.mcpCall(forward())).not.toHaveProperty('reason');
  });

  it("carries the container's error text on as the refusal's reason, capped, and none when the body names none", async () => {
    const h = harness();
    await h.ready;
    await h.executor.pin(ORG, 0, 'light');
    const said = 'The pulled config did not open under this grant: it was not sealed for it.';
    h.container.app = () =>
      Response.json({ error: said, code: 'EXECUTOR_FAILED' }, { status: 502 });
    expect(await h.executor.mcpCall(forward())).toEqual({
      ok: false,
      code: 'EXECUTOR_FAILED',
      status: 502,
      reason: said,
    });
    h.container.app = () => Response.json({ error: 'x'.repeat(1000) }, { status: 500 });
    const long = await h.executor.mcpCall(forward());
    expect(long).toMatchObject({ ok: false, code: 'EXECUTOR_FAILED', status: 500 });
    expect((long as { reason?: string }).reason).toHaveLength(300);
    h.container.app = () => Response.json({ code: 'EXECUTOR_SESSION_UNKNOWN' }, { status: 401 });
    expect(await h.executor.mcpCall(forward())).not.toHaveProperty('reason');
  });

  it('cuts the reason on a code point, never inside a surrogate pair (review 8d985a9d.2)', async () => {
    const h = harness();
    await h.ready;
    await h.executor.pin(ORG, 0, 'light');
    // 299 ASCII characters then one emoji (two UTF-16 units): a unit-based cut at 300 would keep a lone high surrogate.
    h.container.app = () =>
      Response.json({ error: `${'x'.repeat(299)}\u{1F600}tail` }, { status: 500 });
    const cut = (await h.executor.mcpCall(forward())) as { reason?: string };
    expect(Array.from(cut.reason ?? '')).toHaveLength(300);
    expect(cut.reason?.endsWith('\u{1F600}')).toBe(true);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(cut.reason ?? '')).toBe(false);
  });

  it('refuses every spelling of the MCP call route on the public forward, which never reaches the container', async () => {
    const h = harness();
    await h.ready;
    let reached = 0;
    h.container.app = () => {
      reached += 1;
      return new Response('reached');
    };
    await h.executor.pin(ORG, 0, 'light');
    for (const path of [MCP_CALL_PATH, '/v1/mcp/%63all', '//v1/mcp/call', '/v1//mcp/call/']) {
      const response = await h.executor.fetch(
        new Request(`https://proxy${path}`, { method: 'POST', body: JSON.stringify(forward()) })
      );
      expect(response.status, path).toBe(404);
    }
    expect(reached).toBe(0);
    // Control: an ordinary route still reaches the container.
    expect(await (await h.executor.fetch(new Request('https://proxy/v1/command'))).text()).toBe(
      'reached'
    );
  });
});

describe('the McpExecutor entrypoint', () => {
  interface Seen {
    names: string[];
    pins: [string, number, string][];
    calls: McpCallForward[];
  }

  function envWith(pin: { ok: boolean; code?: string }, seen: Seen, answer: McpCallAnswer): Env {
    return {
      ACCOUNT_URL: 'https://account.test',
      ORG_EXECUTOR: {
        idFromName: (name: string) => ({ name }),
        get: (id: { name: string }) => {
          seen.names.push(id.name);
          return {
            oomAt: () => Promise.resolve(undefined),
            oomHeavyAt: () => Promise.resolve(undefined),
            pin: (orgId: string, placement: number, size: string) => {
              seen.pins.push([orgId, placement, size]);
              return Promise.resolve(
                pin.ok
                  ? { ok: true, size, egressUnreachableRecent: false }
                  : { ok: false, code: pin.code, reason: 'test' }
              );
            },
            mcpCall: (f: McpCallForward) => {
              seen.calls.push(f);
              return Promise.resolve(answer);
            },
            fetch: () => Promise.reject(new Error('mcp calls never use fetch')),
          };
        },
      } as unknown as Env['ORG_EXECUTOR'],
    };
  }

  const entry = (env: Env) => new McpExecutor({} as ExecutionContext, env);

  it("pins the grant's org at the resolved placement and hands the forward to its OrgExecutor", async () => {
    const seen: Seen = { names: [], pins: [], calls: [] };
    const answer: McpCallAnswer = { ok: true, answer: { job: { jobId: 'j9', machine: 'm1' } } };
    const result = await entry(envWith({ ok: true }, seen, answer)).call(
      { orgId: 'org-7', placement: 2 },
      forward()
    );
    expect(result).toEqual(answer);
    expect(seen.names).toEqual([executorName('org-7', 2)]);
    expect(seen.pins).toEqual([['org-7', 2, 'light']]);
    expect(seen.calls).toEqual([forward()]);
  });

  it('answers a refused pin or bad routing with a code and never calls the container', async () => {
    const seen: Seen = { names: [], pins: [], calls: [] };
    const answer: McpCallAnswer = { ok: true, answer: {} };
    expect(
      await entry(envWith({ ok: false, code: 'EXECUTOR_CAPACITY' }, seen, answer)).call(
        { orgId: 'org-7', placement: 0 },
        forward()
      )
    ).toEqual({ ok: false, code: 'EXECUTOR_CAPACITY', status: 503 });
    expect(
      await entry(envWith({ ok: true }, seen, answer)).call(
        { orgId: 'org-7', placement: -1 },
        forward()
      )
    ).toEqual({ ok: false, code: 'EXECUTOR_START_FAILED', status: 503 });
    expect(
      await entry({ ACCOUNT_URL: 'https://account.test' }).call(
        { orgId: 'org-7', placement: 0 },
        forward()
      )
    ).toEqual({ ok: false, code: 'EXECUTOR_START_FAILED', status: 503 });
    expect(seen.calls).toEqual([]);
  });

  it('answers EXECUTOR_FAILED, not a start failure, when the forward throws after the pin', async () => {
    const seen: Seen = { names: [], pins: [], calls: [] };
    const env = envWith({ ok: true }, seen, { ok: true, answer: {} });
    const namespace = env.ORG_EXECUTOR as unknown as {
      get: (id: unknown) => Record<string, unknown>;
    };
    const get = namespace.get.bind(namespace);
    namespace.get = (id) => ({
      ...get(id),
      mcpCall: () => Promise.reject(new Error('connection dropped mid-forward')),
    });
    expect(await entry(env).call({ orgId: 'org-7', placement: 0 }, forward())).toEqual({
      ok: false,
      code: 'EXECUTOR_FAILED',
      status: 502,
      reason: 'Error: connection dropped mid-forward',
    });
  });

  it('never returns the forward secret in the EXECUTOR_FAILED reason', async () => {
    const seen: Seen = { names: [], pins: [], calls: [] };
    const env = envWith({ ok: true }, seen, { ok: true, answer: {} });
    const namespace = env.ORG_EXECUTOR as unknown as {
      get: (id: unknown) => Record<string, unknown>;
    };
    const get = namespace.get.bind(namespace);
    namespace.get = (id) => ({
      ...get(id),
      mcpCall: () => Promise.reject(new Error(`bad body {"secret":"${SECRET}"} for ${SECRET}`)),
    });
    const answer = await entry(env).call({ orgId: 'org-7', placement: 0 }, forward());
    expect(answer).toMatchObject({ ok: false, code: 'EXECUTOR_FAILED', status: 502 });
    expect(JSON.stringify(answer)).not.toContain(SECRET);
    expect((answer as { reason: string }).reason).toContain('[redacted]');
  });

  it('control: a failure that does not hold the secret keeps its reason verbatim', async () => {
    const seen: Seen = { names: [], pins: [], calls: [] };
    const env = envWith({ ok: true }, seen, { ok: true, answer: {} });
    const namespace = env.ORG_EXECUTOR as unknown as {
      get: (id: unknown) => Record<string, unknown>;
    };
    const get = namespace.get.bind(namespace);
    namespace.get = (id) => ({ ...get(id), mcpCall: () => Promise.reject(new Error('timed out')) });
    const answer = await entry(env).call({ orgId: 'org-7', placement: 0 }, forward());
    expect((answer as { reason: string }).reason).toBe('Error: timed out');
  });
});

describe('the GrantRevoker entrypoint', () => {
  function envFor(revoked: string[], names: string[], pins: unknown[], throws = false): Env {
    return {
      ACCOUNT_URL: 'https://account.test',
      ORG_EXECUTOR: {
        idFromName: (name: string) => ({ name }),
        get: (id: { name: string }) => {
          names.push(id.name);
          return {
            pin: (...args: unknown[]) => {
              pins.push(args);
              return Promise.reject(
                new Error('a revocation never pins, which would start a container')
              );
            },
            revokeGrant: (grantId: string) => {
              if (throws) return Promise.reject(new Error('do unreachable'));
              revoked.push(grantId);
              return Promise.resolve({ ok: true, dropped: true });
            },
          };
        },
      } as unknown as Env['ORG_EXECUTOR'],
    };
  }

  const entry = (env: Env) => new GrantRevoker({} as ExecutionContext, env);

  it("addresses the org's Durable Object by name without pinning it, and revokes the grant there", async () => {
    const revoked: string[] = [];
    const names: string[] = [];
    const pins: unknown[] = [];
    const answer = await entry(envFor(revoked, names, pins)).revoke(
      { orgId: 'org-7', placement: 2 },
      'eu_grant1'
    );
    expect(answer).toEqual({ ok: true, dropped: true });
    expect(names).toEqual([executorName('org-7', 2)]);
    expect(revoked).toEqual(['eu_grant1']);
    expect(pins).toEqual([]);
  });

  it('answers a code for bad routing or an unreachable Durable Object', async () => {
    const revoked: string[] = [];
    expect(
      await entry(envFor(revoked, [], [])).revoke({ orgId: 'org-7', placement: -1 }, 'eu_grant1')
    ).toEqual({ ok: false, code: 'EXECUTOR_START_FAILED', status: 503 });
    expect(
      await entry({ ACCOUNT_URL: 'https://account.test' }).revoke(
        { orgId: 'org-7', placement: 0 },
        'eu_grant1'
      )
    ).toEqual({ ok: false, code: 'EXECUTOR_START_FAILED', status: 503 });
    expect(
      await entry(envFor(revoked, [], [], true)).revoke({ orgId: 'org-7', placement: 0 }, 'g')
    ).toEqual({ ok: false, code: 'EXECUTOR_FAILED', status: 502 });
    expect(revoked).toEqual([]);
  });
});
