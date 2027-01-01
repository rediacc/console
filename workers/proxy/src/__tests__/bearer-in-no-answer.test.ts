/**
 * The bearer of a request goes from this Worker to the account Worker and to the container, and nowhere else: no answer, no header of one, no log line and no span attribute holds it, whichever way a request ends.
 *
 * `cloudflare:workers` exists only inside workerd, so its classes are replaced by a base class that keeps `ctx` and `env`, as in the other suites of `OrgExecutor`.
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

import worker, { type Env } from '../index';
import { harness, ORG } from './helpers/org-executor-harness';

const BEARER = 'rdt_the-bearer-of-this-request';
const LEVELS = ['log', 'info', 'warn', 'error', 'debug'] as const;

let logged: string[];

beforeEach(() => {
  logged = [];
  for (const level of LEVELS) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      logged.push(
        args.map((a) => (a instanceof Error ? `${a.stack}` : JSON.stringify(a))).join(' ')
      );
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

const request = () =>
  new Request('https://proxy.test/v1/command', {
    method: 'POST',
    headers: { authorization: `Bearer ${BEARER}` },
    body: '{}',
  });

/** An error that quotes the bearer, as one from another service might. */
const quoting = () => Promise.reject(new Error(`no route for ${BEARER}`));
const routed = () => Promise.resolve({ orgId: ORG, placement: 0 });

/** An executor that is never reached: its start answers `pin`. */
const started = (pin: () => Promise<unknown>) => ({
  oomAt: () => Promise.resolve(undefined),
  oomHeavyAt: () => Promise.resolve(undefined),
  pin,
});

function env(route: (bearer: string) => Promise<unknown>, executor: object): Env {
  return {
    ACCOUNT_URL: 'https://account.test',
    ISSUER: { route },
    ORG_EXECUTOR: { idFromName: (name: string) => ({ name }), get: () => executor },
  } as unknown as Env;
}

/** Everything that leaves the Worker beside the forwarded request. */
async function told(answer: Response, attributes: unknown): Promise<string> {
  return JSON.stringify([await answer.text(), [...answer.headers], logged, attributes]);
}

/** A context whose active span keeps what is written to it. */
function traced(): { ctx: ExecutionContext; attributes: Record<string, unknown> } {
  const attributes: Record<string, unknown> = {};
  const span = {
    setAttribute: (name: string, value: unknown) => {
      attributes[name] = value;
    },
  };
  const ctx = { tracing: { getActiveSpan: () => span } } as unknown as ExecutionContext;
  return { ctx, attributes };
}

describe('the bearer of a request', () => {
  it.each([
    ['a refused caller', () => Promise.resolve({ refused: 'route-refused' }), quoting, 401],
    ['an account Worker that fails', quoting, quoting, 503],
    ['a start that fails', routed, quoting, 503],
    [
      'a start without a free place',
      routed,
      () => Promise.resolve({ ok: false, code: 'EXECUTOR_CAPACITY', reason: 'full' }),
      503,
    ],
  ])('stands in no answer and no line after %s', async (_what, route, pin, status) => {
    const asked = vi.fn(route);
    const { ctx, attributes } = traced();
    const answer = await worker.fetch(request(), env(asked, started(pin)), ctx);
    expect(answer.status).toBe(status);
    expect(asked).toHaveBeenCalledWith(BEARER);
    expect(logged.length).toBeGreaterThan(0);
    expect(attributes).toHaveProperty(['rediacc.proxy.outcome']);
    expect(await told(answer, attributes)).not.toContain(BEARER);
  });

  it('stands in no answer and no line after a forward that fails', async () => {
    const h = harness();
    await h.ready;
    let forwarded: string | null = null;
    h.container.app = (received: Request) => {
      forwarded = received.headers.get('authorization');
      throw new RangeError('port went away');
    };
    const { ctx, attributes } = traced();
    const answer = await worker.fetch(request(), env(routed, h.executor), ctx);
    expect(answer.status).toBe(502);
    expect(forwarded).toBe(`Bearer ${BEARER}`);
    expect(logged.join('\n')).toContain('org executor forward failed');
    expect(attributes).toMatchObject({ 'rediacc.proxy.outcome': 'forwarded' });
    expect(await told(answer, attributes)).not.toContain(BEARER);
  });
});
