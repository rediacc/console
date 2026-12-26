import { describe, expect, it, vi } from 'vitest';
import { WK_BENCH_ORIGIN } from '../../../../packages/shared/src/config/well-known.generated.js';

/**
 * The domain root answers the two icon paths clients probe (/favicon.ico, /apple-touch-icon.png)
 * from the portal's /account/ assets instead of 404, while `/` still redirects to the portal.
 */

vi.mock('cloudflare:workers', () => ({
  WorkerEntrypoint: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
  DurableObject: class {
    constructor(
      protected ctx: unknown,
      protected env: unknown
    ) {}
  },
}));
vi.mock('../../../../private/account/src/entry/cloudflare.js', () => ({ default: {} }));

const { default: worker } = await import('../index.js');
const { SECURITY_HEADERS } = await import('../security-headers.js');

function envWithAssets(seen: string[]) {
  return {
    ASSETS: {
      fetch: (request: Request) => {
        seen.push(new URL(request.url).pathname);
        return Promise.resolve(new Response('icon-bytes', { status: 200 }));
      },
    },
  } as never;
}

describe('root icon routes', () => {
  it.each([
    ['/favicon.ico', '/account/favicon.ico'],
    ['/apple-touch-icon.png', '/account/apple-touch-icon.png'],
  ])('%s answers 200 from %s', async (path, asset) => {
    const seen: string[] = [];
    const res = await worker.fetch(
      new Request(`${WK_BENCH_ORIGIN}${path}`),
      envWithAssets(seen),
      {} as ExecutionContext
    );
    expect(res.status).toBe(200);
    expect(seen).toEqual([asset]);
    // The icon answer passes through withSecurityHeaders like every other response (review 1b2c4b98.1).
    for (const [name, value] of Object.entries(SECURITY_HEADERS))
      expect(res.headers.get(name)).toBe(value);
  });

  it('keeps redirecting the bare root to the portal', async () => {
    const seen: string[] = [];
    const res = await worker.fetch(
      new Request(`${WK_BENCH_ORIGIN}/`),
      envWithAssets(seen),
      {} as ExecutionContext
    );
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe(`${WK_BENCH_ORIGIN}/account/`);
    expect(seen).toEqual([]);
  });

  it('still answers 404 for other root paths', async () => {
    const res = await worker.fetch(
      new Request(`${WK_BENCH_ORIGIN}/other.png`),
      envWithAssets([]),
      {} as ExecutionContext
    );
    expect(res.status).toBe(404);
  });
});
