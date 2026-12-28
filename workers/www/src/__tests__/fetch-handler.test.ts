import { beforeEach, describe, expect, test, vi } from 'vitest';
import { WK_SITE_ORIGIN } from '../../../../packages/shared/src/config/well-known.generated.js';
import worker, { detectLanguage, normalizePath } from '../index';

const SITE_HOST = new URL(WK_SITE_ORIGIN).host;

// Minimal Env stub. DB is only needed when /account/api/* is exercised against the embedded accountApp (PR previews); ACCOUNT is the service binding that proxies marketing-form endpoints on stable/edge. Both are optional — omit to mirror the corresponding deploy target.
function mkFetcher(responder: (req: Request) => Response): Fetcher {
  return {
    fetch: vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      return Promise.resolve(responder(req));
    }),
    connect: vi.fn(),
  };
}

function mkEnv(
  assetResponder: (req: Request) => Response,
  accountResponder?: (req: Request) => Response
): { ASSETS: Fetcher; ACCOUNT?: Fetcher; DB?: unknown } {
  const ASSETS = mkFetcher(assetResponder);
  if (!accountResponder) return { ASSETS };
  return { ASSETS, ACCOUNT: mkFetcher(accountResponder) };
}

function hit(path: string, env: ReturnType<typeof mkEnv>, host = SITE_HOST): Promise<Response> {
  const req = new Request(`https://${host}${path}`);
  return worker.fetch(req, env as unknown as Parameters<typeof worker.fetch>[1]);
}

function post(
  path: string,
  body: unknown,
  env: ReturnType<typeof mkEnv>,
  host = SITE_HOST
): Promise<Response> {
  const req = new Request(`https://${host}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: `https://${host}` },
    body: JSON.stringify(body),
  });
  return worker.fetch(req, env as unknown as Parameters<typeof worker.fetch>[1]);
}

describe('normalizePath', () => {
  test('strips trailing slash', () => {
    expect(normalizePath('/foo/')).toEqual({ path: '/foo', changed: true });
  });
  test('keeps root /', () => {
    expect(normalizePath('/')).toEqual({ path: '/', changed: false });
  });
  test('strips .html', () => {
    expect(normalizePath('/foo.html')).toEqual({ path: '/foo', changed: true });
  });
  test('strips .md', () => {
    expect(normalizePath('/foo.md')).toEqual({ path: '/foo', changed: true });
  });
  test('lowercases', () => {
    expect(normalizePath('/FOO/Bar')).toEqual({ path: '/foo/bar', changed: true });
  });
  test('collapses double slashes', () => {
    expect(normalizePath('/foo//bar')).toEqual({ path: '/foo/bar', changed: true });
  });
  test('no change for already canonical', () => {
    expect(normalizePath('/en/docs/installation')).toEqual({
      path: '/en/docs/installation',
      changed: false,
    });
  });
  test('preserves percent-encoded UTF-8 triples (does not lowercase them)', () => {
    // RFC 3986 says %XX is case-insensitive, but CF ASSETS re-encodes to uppercase. If we lowercased the whole path we'd trigger a redirect loop (%C3%B3 -> %c3%b3 -> ASSETS -> %C3%B3 -> ...). Surrounding ASCII still lowercases.
    expect(normalizePath('/ES/Blog/Tags/configuraci%C3%B3n')).toEqual({
      path: '/es/blog/tags/configuraci%C3%B3n',
      changed: true,
    });
  });
  test('preserves already-lowercase paths with percent triples', () => {
    expect(normalizePath('/es/blog/tags/configuraci%C3%B3n')).toEqual({
      path: '/es/blog/tags/configuraci%C3%B3n',
      changed: false,
    });
  });
});

describe('detectLanguage', () => {
  test('detects /en/ prefix', () => {
    expect(detectLanguage('/en/docs/foo')).toEqual({ lang: 'en', pathWithoutLang: '/docs/foo' });
  });
  test('detects /ja/ prefix', () => {
    expect(detectLanguage('/ja/solutions/x')).toEqual({
      lang: 'ja',
      pathWithoutLang: '/solutions/x',
    });
  });
  test('unrecognized 2-letter prefix is not a language', () => {
    // "xx" is not in SUPPORTED_LANGUAGES
    expect(detectLanguage('/xx/foo')).toEqual({ lang: null, pathWithoutLang: '/xx/foo' });
  });
  test('no prefix', () => {
    expect(detectLanguage('/docs/foo')).toEqual({ lang: null, pathWithoutLang: '/docs/foo' });
  });
  test('/en alone', () => {
    expect(detectLanguage('/en')).toEqual({ lang: 'en', pathWithoutLang: '/' });
  });
});

describe('fetch handler — 404 recovery integration', () => {
  let env: ReturnType<typeof mkEnv>;

  beforeEach(() => {
    // ASSETS returns 404 by default — forces the Worker to consult the alias table.
    env = mkEnv(() => new Response('not found', { status: 404 }));
  });

  test('trailing slash canonicalization: /en/docs/installation/ -> 301 /en/docs/installation', async () => {
    const res = await hit('/en/docs/installation/', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/en/docs/installation`);
    expect(res.headers.get('X-Redirect-Reason')).toBe('canonicalize');
  });

  test('.html suffix strip: /en/docs/installation.html -> 301', async () => {
    const res = await hit('/en/docs/installation.html', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/en/docs/installation`);
  });

  test('root -> default lang: / -> 301 /en', async () => {
    const res = await hit('/', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/en`);
  });

  test('root preserves query: /?foo=bar -> 301 /en?foo=bar', async () => {
    const res = await hit('/?foo=bar', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/en?foo=bar`);
  });

  test('curated exact rule with lang: /en/docs/cli-reference -> 301 /en/docs/cli-application', async () => {
    const res = await hit('/en/docs/cli-reference', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/en/docs/cli-application`);
    expect(res.headers.get('X-Redirect-Reason')).toBe('curated-exact');
  });

  test('curated exact rule with ja lang preserved: /ja/solutions/data-security -> 301 /ja/solutions/encryption', async () => {
    const res = await hit('/ja/solutions/data-security', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/ja/solutions/encryption`);
  });

  test('no lang -> default lang added: /docs/cli-reference -> 301 /en/docs/cli-application', async () => {
    const res = await hit('/docs/cli-reference', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/en/docs/cli-application`);
  });

  test('410 for deleted blog post: /en/blog/advanced-task-workflows', async () => {
    const res = await hit('/en/blog/advanced-task-workflows', env);
    expect(res.status).toBe(410);
  });

  test('410 for blog tag phantom: /en/blog/tags/welcome', async () => {
    const res = await hit('/en/blog/tags/welcome', env);
    expect(res.status).toBe(410);
  });

  test('410 for the deleted purchase page: /en/checkout/success', async () => {
    const res = await hit('/en/checkout/success', env);
    expect(res.status).toBe(410);
  });

  test('rdc-cheat-sheet pattern: /en/docs/rdc-cheat-sheet/setup -> 301 /en/docs/rdc-cheat-sheet', async () => {
    const res = await hit('/en/docs/rdc-cheat-sheet/setup', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/en/docs/rdc-cheat-sheet`);
    expect(res.headers.get('X-Redirect-Reason')).toBe('curated-pattern');
  });

  test('contact-typo pattern: /trntact -> 301 /en/contact', async () => {
    const res = await hit('/trntact', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/en/contact`);
  });

  test('console pattern: /console -> 301 /account (no lang prefix)', async () => {
    const res = await hit('/console', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/account`);
  });

  test('console pattern preserves query string: /console/login?register=manual -> /account?register=manual', async () => {
    const res = await hit('/console/login?register=manual', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/account?register=manual`);
  });

  test('legal concat pattern: /en/cookie-policy/telemetry-policy -> 301 /en/telemetry-policy', async () => {
    const res = await hit('/en/cookie-policy/telemetry-policy', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/en/telemetry-policy`);
  });

  test('legal-concat pattern: /en/terms-of-service/acceptable-use-policy -> 301 /en/acceptable-use-policy', async () => {
    const res = await hit('/en/terms-of-service/acceptable-use-policy', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/en/acceptable-use-policy`);
  });

  test('self-redirect guard: /en/changelog does NOT infinite-loop', async () => {
    // Rule /changelog -> /changelog exists to add lang when missing. When lang is already present, the Worker must fall through to ASSETS instead of 301-looping to itself.
    const successEnv = mkEnv((req) => {
      const url = new URL(req.url);
      if (url.pathname === '/en/changelog') return new Response('ok', { status: 200 });
      return new Response('not found', { status: 404 });
    });
    const res = await hit('/en/changelog', successEnv);
    expect(res.status).toBe(200);
  });

  test('self-redirect from no-lang: /changelog -> 301 /en/changelog', async () => {
    const res = await hit('/changelog', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/en/changelog`);
  });

  test('live page passes through: /en/docs/installation -> 200 from ASSETS', async () => {
    const liveEnv = mkEnv((req) => {
      const url = new URL(req.url);
      if (url.pathname === '/en/docs/installation')
        return new Response('live page', { status: 200 });
      return new Response('not found', { status: 404 });
    });
    const res = await hit('/en/docs/installation', liveEnv);
    expect(res.status).toBe(200);
  });

  test('unmatched 404 with no fuzzy match falls through to 404', async () => {
    // ASSETS 404 + no alias rule + smart-redirect returns null (manifest lookup fails in test env)
    const res = await hit('/en/totally-made-up-path', env);
    expect(res.status).toBe(404);
  });
});

describe('fetch handler — static asset paths (case-preserving)', () => {
  // Regression: normalizePath used to lowercase hashed asset filenames (client.BzZdRM54.js, Inter-Regular.woff2), 301-redirecting to paths that don't exist on disk. The asset-path guard must forward to ASSETS with the exact case intact.

  function capture(pathname: string, expectedUrl: string) {
    const captured: string[] = [];
    const env = mkEnv((req) => {
      captured.push(new URL(req.url).pathname);
      return new Response('asset', { status: 200 });
    });
    return {
      env,
      captured,
      run: () => hit(pathname, env).then((r) => ({ res: r, captured, expectedUrl })),
    };
  }

  test('/assets/<mixed-case-hash>.js preserves case', async () => {
    const { run } = capture('/assets/client.BzZdRM54.js', '/assets/client.BzZdRM54.js');
    const { res, captured } = await run();
    expect(res.status).toBe(200);
    expect(captured).toEqual(['/assets/client.BzZdRM54.js']);
  });

  test('/fonts/inter/Inter-Regular.woff2 preserves case', async () => {
    const { run } = capture('/fonts/inter/Inter-Regular.woff2', '/fonts/inter/Inter-Regular.woff2');
    const { res, captured } = await run();
    expect(res.status).toBe(200);
    expect(captured).toEqual(['/fonts/inter/Inter-Regular.woff2']);
  });

  test('/fonts/jetbrains-mono/JetBrainsMono-Bold.woff2 preserves case', async () => {
    const path = '/fonts/jetbrains-mono/JetBrainsMono-Bold.woff2';
    const { run } = capture(path, path);
    const { res, captured } = await run();
    expect(res.status).toBe(200);
    expect(captured).toEqual([path]);
  });

  test('/_astro/<hashed>.css preserves case', async () => {
    const { run } = capture('/_astro/index.ABC123.css', '/_astro/index.ABC123.css');
    const { res, captured } = await run();
    expect(res.status).toBe(200);
    expect(captured).toEqual(['/_astro/index.ABC123.css']);
  });

  test('/scripts/main.js is served directly (not normalized)', async () => {
    const { run } = capture('/scripts/main.js', '/scripts/main.js');
    const { res, captured } = await run();
    expect(res.status).toBe(200);
    expect(captured).toEqual(['/scripts/main.js']);
  });

  test('content paths are still normalized (guard does not over-broaden)', async () => {
    // /FOO is not under an asset directory — normalizePath must still lowercase it.
    const env = mkEnv(() => new Response('not found', { status: 404 }));
    const res = await hit('/FOO', env);
    expect(res.status).toBe(301);
    expect(res.headers.get('Location')).toBe(`${WK_SITE_ORIGIN}/foo`);
    expect(res.headers.get('X-Redirect-Reason')).toBe('canonicalize');
  });
});

describe('fetch handler — /account/api/* routing', () => {
  // On stable / edge, env.DB is unbound. Public marketing endpoints (contact submit, newsletter subscribe) must forward via the ACCOUNT service binding so the forms keep working; everything else 410s so the SPA region picker can route authenticated traffic.

  test('contact submit forwards to ACCOUNT binding when present', async () => {
    const env = mkEnv(
      () => new Response('not found', { status: 404 }),
      (req) => {
        expect(new URL(req.url).pathname).toBe('/account/api/v1/contact/submit');
        expect(req.method).toBe('POST');
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
    );
    const res = await post('/account/api/v1/contact/submit', { name: 'x' }, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  test('newsletter subscribe forwards to ACCOUNT binding when present', async () => {
    const env = mkEnv(
      () => new Response('not found', { status: 404 }),
      (req) => {
        expect(new URL(req.url).pathname).toBe('/account/api/v1/newsletter/subscribe');
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
    );
    const res = await post('/account/api/v1/newsletter/subscribe', { email: 'a@b.c' }, env);
    expect(res.status).toBe(200);
  });

  // 2026-12-22: the partner form, the partner directory and the price calculator call their own origin and got a 410 on the live site.
  // 2026-12-24: so did the prices with VAT and the price lists of the price page.
  // 2026-12-28: so would three pages of 5.0.0. packages/www/src/utils/__tests__/public-endpoints.test.ts reads the pages now.
  test.each([
    '/account/api/v1/contract-notices',
    '/account/api/v1/reseller-applications',
    '/account/api/v1/partner/apply',
    '/account/api/v1/partners/directory',
    '/account/api/v1/pricing/estimate',
    '/account/api/v1/pricing/quote',
    '/account/api/v1/pricing/vat',
  ])('%s forwards to the ACCOUNT binding', async (path) => {
    const env = mkEnv(
      () => new Response('not found', { status: 404 }),
      (req) => new Response(new URL(req.url).pathname, { status: 200 })
    );
    const res = path.endsWith('/directory') ? await hit(path, env) : await post(path, {}, env);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(path);
  });

  // CONTROL: the signed-in partner routes share the prefix and stay with the regional workers.
  test.each([
    '/account/api/v1/partner/offers',
    '/account/api/v1/partner/apply/extra',
    '/account/api/v1/partners',
    '/account/api/v1/pricing',
    '/account/api/v1/contract-notices/confirm',
    '/account/api/v1/admin/contract-notices',
    '/account/api/v1/admin/reseller-applications',
  ])('%s still answers 410 with ACCOUNT bound', async (path) => {
    const env = mkEnv(
      () => new Response('not found', { status: 404 }),
      () => new Response('should not be called', { status: 500 })
    );
    expect((await hit(path, env)).status).toBe(410);
    expect(env.ACCOUNT?.fetch).not.toHaveBeenCalled();
  });

  // 2026-12-22: the PDF link a quote returns and mails is on this host, and answered 410 "gone".
  const QUOTE_PDF = '/account/api/v1/pricing/quotes/PQ-20261222-86C4Z1GT/pdf';
  const QUOTE_TOKEN = 'a1'.repeat(32);

  test("a quote's PDF link forwards to the ACCOUNT binding, uncached and without a referrer", async () => {
    const env = mkEnv(
      () => new Response('not found', { status: 404 }),
      (req) =>
        new Response(req.url, {
          status: 200,
          headers: {
            'content-type': 'application/pdf',
            'cache-control': 'public, max-age=60',
            'referrer-policy': 'strict-origin-when-cross-origin',
          },
        })
    );
    // A click tag a mail client adds is dropped; the token is kept.
    for (const search of [`?token=${QUOTE_TOKEN}`, `?utm_source=mail&token=${QUOTE_TOKEN}`]) {
      const res = await hit(`${QUOTE_PDF}${search}`, env);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe(`${WK_SITE_ORIGIN}${QUOTE_PDF}?token=${QUOTE_TOKEN}`);
      expect(res.headers.get('content-type')).toBe('application/pdf');
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
      expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    }
  });

  // CONTROL: nothing beside the exact link opens.
  test.each([
    ['no token', 'GET', QUOTE_PDF],
    ['a short token', 'GET', `${QUOTE_PDF}?token=abc`],
    ['an upper-case token', 'GET', `${QUOTE_PDF}?token=${'A1'.repeat(32)}`],
    ['two tokens', 'GET', `${QUOTE_PDF}?token=${QUOTE_TOKEN}&token=${QUOTE_TOKEN}`],
    ['POST', 'POST', `${QUOTE_PDF}?token=${QUOTE_TOKEN}`],
    ['HEAD', 'HEAD', `${QUOTE_PDF}?token=${QUOTE_TOKEN}`],
    ['no /pdf', 'GET', `${QUOTE_PDF.slice(0, -4)}?token=${QUOTE_TOKEN}`],
    ['a longer path', 'GET', `${QUOTE_PDF}/x?token=${QUOTE_TOKEN}`],
    ['an encoded slash', 'GET', `${QUOTE_PDF.slice(0, -4)}%2Fpdf?token=${QUOTE_TOKEN}`],
    ['another number', 'GET', `/account/api/v1/pricing/quotes/1/pdf?token=${QUOTE_TOKEN}`],
  ])('a quote PDF request with %s still answers 410', async (_name, method, path) => {
    const env = mkEnv(
      () => new Response('not found', { status: 404 }),
      () => new Response('should not be called', { status: 500 })
    );
    const req = new Request(`https://${SITE_HOST}${path}`, { method });
    const res = await worker.fetch(req, env as unknown as Parameters<typeof worker.fetch>[1]);
    expect(res.status).toBe(410);
    expect(env.ACCOUNT?.fetch).not.toHaveBeenCalled();
  });

  // The page behind the button of the mail about a partner, and the yes its form sends to the same address.
  const QUOTE_PARTNER = `${QUOTE_PDF.slice(0, -4)}/partner`;
  const PARTNER_QUERY = `token=${QUOTE_TOKEN}&words=2026-12-23`;

  test.each(['GET', 'POST'])(
    "a quote's partner page forwards %s to the ACCOUNT binding, uncached and without a referrer",
    async (method) => {
      const env = mkEnv(
        () => new Response('not found', { status: 404 }),
        (req) =>
          new Response(`${req.method} ${req.url}`, {
            headers: { 'content-type': 'text/html', 'cache-control': 'public, max-age=60' },
          })
      );
      const url = `https://${SITE_HOST}${QUOTE_PARTNER}?utm_source=mail&${PARTNER_QUERY}`;
      const res = await worker.fetch(
        new Request(url, { method }),
        env as unknown as Parameters<typeof worker.fetch>[1]
      );
      expect(res.status).toBe(200);
      expect(await res.text()).toBe(`${method} ${WK_SITE_ORIGIN}${QUOTE_PARTNER}?${PARTNER_QUERY}`);
      expect(res.headers.get('cache-control')).toBe('private, no-store');
      expect(res.headers.get('referrer-policy')).toBe('no-referrer');
      expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
    }
  );

  // CONTROL: nothing beside the exact link opens.
  test.each([
    ['no words', 'GET', `${QUOTE_PARTNER}?token=${QUOTE_TOKEN}`],
    ['no token', 'POST', `${QUOTE_PARTNER}?words=2026-12-23`],
    ['malformed words', 'GET', `${QUOTE_PARTNER}?token=${QUOTE_TOKEN}&words=newest`],
    ['words twice', 'POST', `${QUOTE_PARTNER}?${PARTNER_QUERY}&words=2026-12-23`],
    ['PUT', 'PUT', `${QUOTE_PARTNER}?${PARTNER_QUERY}`],
    ['HEAD', 'HEAD', `${QUOTE_PARTNER}?${PARTNER_QUERY}`],
    ['a longer path', 'GET', `${QUOTE_PARTNER}/x?${PARTNER_QUERY}`],
    ['another number', 'GET', `/account/api/v1/pricing/quotes/1/partner?${PARTNER_QUERY}`],
  ])('a partner page request with %s still answers 410', async (_name, method, path) => {
    const env = mkEnv(
      () => new Response('not found', { status: 404 }),
      () => new Response('should not be called', { status: 500 })
    );
    const req = new Request(`https://${SITE_HOST}${path}`, { method });
    const res = await worker.fetch(req, env as unknown as Parameters<typeof worker.fetch>[1]);
    expect(res.status).toBe(410);
    expect(env.ACCOUNT?.fetch).not.toHaveBeenCalled();
  });

  test('non-marketing /account/api endpoints still 410 even with ACCOUNT bound', async () => {
    // /auth/login etc. is the SPA's responsibility — region picker decides which regional worker to hit. Forwarding it from www would skip that selection.
    const env = mkEnv(
      () => new Response('not found', { status: 404 }),
      () => new Response('should not be called', { status: 500 })
    );
    const res = await post('/account/api/v1/auth/login', { email: 'a@b.c' }, env);
    expect(res.status).toBe(410);
    expect(env.ACCOUNT?.fetch).not.toHaveBeenCalled();
  });

  test('marketing endpoint 410s when ACCOUNT binding is absent (PR previews without DB)', async () => {
    // Defense-in-depth: if the binding is missing on a deploy target, fall back to the existing 410 instead of throwing.
    const env = mkEnv(() => new Response('not found', { status: 404 }));
    const res = await post('/account/api/v1/contact/submit', { name: 'x' }, env);
    expect(res.status).toBe(410);
    const body: { error: string } = await res.json();
    expect(body.error).toBe('gone');
  });
});

describe('the country of the visitor on a page', () => {
  const page = (cf: unknown, contentType = 'text/html; charset=utf-8') => {
    const request = Object.assign(new Request(`https://${SITE_HOST}/en/pricing`), { cf });
    const env = mkEnv(
      () =>
        new Response('<p>', {
          headers: { 'content-type': contentType, 'server-timing': 'cache;desc="HIT"' },
        })
    );
    return worker.fetch(request, env as unknown as Parameters<typeof worker.fetch>[1]);
  };

  test('is named beside the page, so the language question is settled before the first paint', async () => {
    const response = await page({ country: 'DE' });
    expect(response.headers.get('server-timing')).toBe('cache;desc="HIT", place;desc="DE"');
    expect(await response.text()).toBe('<p>');
  });

  test('is left out where Cloudflare does not know it, and on anything that is no page', async () => {
    for (const cf of [undefined, { country: 'XX' }, { country: 'T1' }, { country: 'de"' }])
      expect((await page(cf)).headers.get('server-timing')).toBe('cache;desc="HIT"');
    expect((await page({ country: 'DE' }, 'text/xml')).headers.get('server-timing')).toBe(
      'cache;desc="HIT"'
    );
  });

  test('comes with a page that the browser already has', async () => {
    const request = Object.assign(new Request(`https://${SITE_HOST}/en/pricing`), {
      cf: { country: 'DE' },
    });
    const env = mkEnv(() => new Response(null, { status: 304 }));
    const response = await worker.fetch(
      request,
      env as unknown as Parameters<typeof worker.fetch>[1]
    );
    expect(response.status).toBe(304);
    expect(response.headers.get('server-timing')).toBe('place;desc="DE"');
  });
});
