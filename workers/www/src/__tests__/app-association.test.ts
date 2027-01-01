import { describe, expect, test, vi } from 'vitest';
import { WK_SITE_ORIGIN } from '../../../../packages/shared/src/config/well-known.generated.js';
import worker from '../index';

/**
 * The store app's association files (PLAN-ai-security-fixes-mobile Design J6, box MO5): where the WebAuthn RP ID is
 * the bare host, the www Worker forwards both paths to the account server through the ACCOUNT binding, never to the
 * static assets, and answers 404 with no account backend bound.
 */

const SITE = new URL(WK_SITE_ORIGIN).host;
const PATHS = ['/.well-known/assetlinks.json', '/.well-known/apple-app-site-association'] as const;

function fetcher(responder: (req: Request) => Response): Fetcher {
  return {
    fetch: vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
      Promise.resolve(responder(input instanceof Request ? input : new Request(input, init)))
    ),
    connect: vi.fn(),
  };
}

type Env = Parameters<typeof worker.fetch>[1];

describe('app association forward', () => {
  test.each(PATHS)('%s is forwarded to the ACCOUNT binding', async (path) => {
    const ASSETS = fetcher(() => new Response('asset', { status: 200 }));
    const ACCOUNT = fetcher((req) => {
      expect(new URL(req.url).pathname).toBe(path);
      return new Response('{"from":"account"}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    const res = await worker.fetch(new Request(`https://${SITE}${path}`), {
      ASSETS,
      ACCOUNT,
    } as unknown as Env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ from: 'account' });
    expect(ACCOUNT.fetch).toHaveBeenCalledTimes(1);
    expect(ASSETS.fetch).not.toHaveBeenCalled();
  });

  test.each(PATHS)('%s answers 404 with no account backend', async (path) => {
    const ASSETS = fetcher(() => new Response('asset', { status: 200 }));
    const res = await worker.fetch(new Request(`https://${SITE}${path}`), {
      ASSETS,
    } as unknown as Env);
    expect(res.status).toBe(404);
    expect(ASSETS.fetch).not.toHaveBeenCalled();
  });

  test('security.txt still comes from the static assets', async () => {
    const ASSETS = fetcher(() => new Response('Contact: x', { status: 200 }));
    const ACCOUNT = fetcher(() => new Response('no', { status: 500 }));
    const res = await worker.fetch(new Request(`https://${SITE}/.well-known/security.txt`), {
      ASSETS,
      ACCOUNT,
    } as unknown as Env);
    expect(res.status).toBe(200);
    expect(ACCOUNT.fetch).not.toHaveBeenCalled();
  });
});
