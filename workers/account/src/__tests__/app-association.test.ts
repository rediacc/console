import { describe, expect, it, vi } from 'vitest';
import { WK_BENCH_ORIGIN } from '../../../../packages/shared/src/config/well-known.generated.js';

/**
 * The regional host is the WebAuthn RP ID, so the store app's association files (PLAN-ai-security-fixes-mobile
 * Design J6, box MO5) are answered at its root by the account app rather than the 404 fallback.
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
const appFetch = vi.fn((request: Request) =>
  Promise.resolve(new Response(`app:${new URL(request.url).pathname}`, { status: 200 }))
);
vi.mock('../../../../private/account/src/entry/cloudflare.js', () => ({
  default: { fetch: appFetch },
}));

const { default: worker } = await import('../index.js');

describe('association files on the regional host', () => {
  it.each(['/.well-known/assetlinks.json', '/.well-known/apple-app-site-association'])(
    '%s reaches the account app',
    async (path) => {
      appFetch.mockClear();
      const res = await worker.fetch(
        new Request(`${WK_BENCH_ORIGIN}${path}`),
        { ASSETS: { fetch: vi.fn() } } as never,
        {} as ExecutionContext
      );
      expect(res.status).toBe(200);
      expect(await res.text()).toBe(`app:${path}`);
      expect(appFetch).toHaveBeenCalledTimes(1);
    }
  );

  it('keeps other .well-known paths on the 404 fallback', async () => {
    appFetch.mockClear();
    const res = await worker.fetch(
      new Request(`${WK_BENCH_ORIGIN}/.well-known/other`),
      { ASSETS: { fetch: vi.fn() } } as never,
      {} as ExecutionContext
    );
    expect(res.status).toBe(404);
    expect(appFetch).not.toHaveBeenCalled();
  });
});
