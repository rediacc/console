import { drizzle } from 'drizzle-orm/d1';
import { portalFragment } from '../../../packages/shared/src/config/portal-page.js';
import { previewWorkerLabel } from '../../../packages/shared/src/config/preview-host.js';
import { createApp } from '../../../private/account/src/app.js';
import type { Database } from '../../../private/account/src/db/index.js';
import * as schema from '../../../private/account/src/db/schema.js';
import { envSchema } from '../../../private/account/src/types/env.js';
import { refuseClosedDownload } from './closed-places';
import { handleConsent } from './consent';
import { handleEnterpriseLookup, type LookupEnv } from './enterprise-lookup';
import { handleGeo, withPlace } from './geo';
import { applyRedirect } from './redirect-aliases';
import { handleSessionHint, SESSION_HINT_PATH } from './session-hint';
import { findSmartRedirect } from './smart-redirect';

interface Env extends LookupEnv {
  ASSETS: Fetcher;
  // Only bound in PR previews (rediacc_ci.deploy.deploy_www mints the D1 account-pr-<n> and binds it through the generated wrangler.preview.toml). On www.rediacc.com, /account/api/* is served by the regional workers, so DB is absent here and the branch below 410s.
  DB?: D1Database;
  // Service binding to the EU regional account worker. Used to forward the public marketing endpoints (contact submit, newsletter subscribe) so the forms on www.rediacc.com can reach a DB-bound backend without cross-origin CORS. Bound in workers/www/wrangler.toml (the one www config, www.rediacc.com). PR previews bind it too, to account-bench (rediacc_ci.deploy.deploy_www PREVIEW_TOML), next to their own env.DB and an ENTERPRISE_LOOKUP namespace. A word-named preview (pv-<w>-<w>-<w>, PLAN-preview-signer D1) binds LICENSE_SIGNER to its own <name>-signer Worker (rediacc_ci.deploy.preview_signer), which signs with a delegated key, never the production one. A pr-<n> preview binds no LICENSE_SIGNER: its SIGNERLESS_PREVIEW = "true" var lets envSchema admit the env, and every signing route answers 503 SIGNER_NOT_CONFIGURED.
  ACCOUNT?: Fetcher;
  [key: string]: unknown;
}

// --------------------------------------------------------------------------- Preview origin rewriting --------------------------------------------------------------------------- On non-stable hostnames (a PR preview such as pv-able-baker-charlie on the preview account's workers.dev host), rewrite https://www.rediacc.com → the current origin in all text responses so that install commands, canonical URLs, sitemaps, etc.
// reflect the preview domain. Stable (www.rediacc.com) traffic is unaffected — on that hostname isPreview is false and rewriteOrigin() is skipped. ---------------------------------------------------------------------------

const WWW_ORIGIN = WK_SITE_ORIGIN;
const WWW_HOST = new URL(WK_SITE_ORIGIN).host;
const RELEASES_HOST = new URL(WK_RELEASES_ORIGIN).host;

export const REWRITABLE_TYPES = [
  'text/html',
  'text/plain',
  'text/xml',
  'application/xml',
  'application/json',
  'application/rss+xml',
  'application/javascript',
  'text/javascript',
  'text/css',
] as const;

// Install scripts are served with content-types outside REWRITABLE_TYPES (application/x-sh, or no content-type for .ps1). Bypass the MIME check so the channel default is still rewritten on preview hosts.
export const REWRITABLE_PATHS = ['/install.sh', '/install.ps1'] as const;

export function shouldRewrite(contentType: string | null, pathname: string): boolean {
  // Same widening as smart-redirect's locale test: REWRITABLE_PATHS is `as const`, so
  // `.includes()` rejects a plain string. The receiver widens; the tuple does not.
  if ((REWRITABLE_PATHS as readonly string[]).includes(pathname)) return true;
  if (!contentType) return false;
  return REWRITABLE_TYPES.some((t) => contentType.startsWith(t));
}

/** Extract release channel from hostname (pv-able-baker-charlie | pr-420 | edge | stable). */
export function getChannel(hostname: string): string {
  const preview = previewWorkerLabel(hostname);
  if (preview) return preview;
  const match = /^([^.]+)\.rediacc\./.exec(hostname);
  return match ? match[1] : 'stable';
}

export async function rewriteOrigin(
  response: Response,
  url: URL,
  channel: string
): Promise<Response> {
  if (!shouldRewrite(response.headers.get('content-type'), url.pathname)) return response;

  let body = await response.text();
  const origin = url.origin;

  // Rewrite canonical www origin -> current preview origin
  if (body.includes(WWW_ORIGIN)) {
    body = body.replaceAll(WWW_ORIGIN, origin);
  }

  // Rewrite install script defaults so CLI uses the preview channel and auto-connects to the preview account server.
  // Bash: ${REDIACC_CHANNEL:-edge}  PowerShell: } else { "edge" }
  body = body.replaceAll('REDIACC_CHANNEL:-edge', `REDIACC_CHANNEL:-${channel}`);
  body = body.replaceAll('REDIACC_SERVER_URL:-}', `REDIACC_SERVER_URL:-${origin}}`);
  body = body.replaceAll('} else { "edge" }', `} else { "${channel}" }`);

  // Rewrite channel references in website HTML (install commands baked at build time)
  for (const format of ['apt', 'rpm', 'apk', 'archlinux', 'cli', 'npm']) {
    body = body.replaceAll(
      `${RELEASES_HOST}/${format}/stable`,
      `${RELEASES_HOST}/${format}/${channel}`
    );
  }
  body = body.replaceAll('rdc:stable', `rdc:${channel}`);

  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

// ---------------------------------------------------------------------------

// Non-prod hostnames (edge, PR previews) should not be indexed — sitemaps and canonical links still point at www.rediacc.com after rewriteOrigin(), so letting crawlers in would create duplicate-content noise.
export function buildDisallowRobots(): Response {
  return new Response('User-agent: *\nDisallow: /\n', {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=86400',
    },
  });
}

const accountApp = createApp(
  (c) => {
    const ctx = c as { env: Record<string, unknown> };
    return envSchema.parse(ctx.env);
  },
  (c) => {
    const ctx = c as { env: Env };
    if (!ctx.env.DB) {
      throw new Error('DB binding not configured on this worker; /account/api is not served here');
    }
    return drizzle(ctx.env.DB, { schema }) as unknown as Database;
  }
);

// --------------------------------------------------------------------------- 404 recovery — normalization + curated redirect table --------------------------------------------------------------------------- Google indexed historical URLs with trailing slashes, .html/.md suffixes, and lang-prefixed paths. Normalize first, then look up in the curated ./redirects.json table. See
// redirect-aliases.ts.

// Relative, not a bare specifier: workers/www has its own package.json and is not a root workspace, so `@rediacc/locales` would not resolve. wrangler/esbuild inlines this the same way it already inlines ../../../private/account/src/app.js.
import { KNOWN_LOCALES, SITE_LOCALES } from '../../../packages/locales/index.js';
import {
  WK_RELEASES_ORIGIN,
  WK_SITE_ORIGIN,
} from '../../../packages/shared/src/config/well-known.generated.js';
import { CONSENT_PATH } from '../../../packages/www/src/utils/consent.js';

const SUPPORTED_LANGUAGES = SITE_LOCALES;
const DEFAULT_LANG = 'en';

/**
 * Normalize a URL pathname to the canonical form we emit in static builds:
 * no trailing slash, no .html/.md suffix, lowercase but for the code of the language. Returns the normalized
 * path and a flag indicating whether anything changed (so the caller can 301
 * to the canonical URL).
 *
 * Leaves percent-encoded sequences untouched — lowercasing a path like
 * `/es/blog/tags/configuraci%C3%B3n` would re-encode to `%c3%b3` and
 * trigger a redirect loop against Cloudflare ASSETS (which re-encodes
 * back to uppercase per RFC 3986's recommendation). We lowercase only
 * outside percent-encoded triples.
 */
export function normalizePath(pathname: string): { path: string; changed: boolean } {
  let p = pathname;

  // Strip trailing slash (except root "/")
  if (p.length > 1 && p.endsWith('/')) {
    p = p.replace(/\/+$/, '');
  }

  // Strip .html / .md suffix Google sometimes indexed
  p = p.replace(/\.(html|md)$/i, '');

  // Collapse double slashes
  p = p.replaceAll(/\/{2,}/g, '/');

  // Lowercase outside percent-encoded sequences only. A %XX triple is
  // case-insensitive per RFC 3986 but ASSETS normalizes to uppercase;
  // lowercasing the whole string would loop. `enc` is either a full 3-char %XX triple or undefined when that alternative did not participate — never the empty string, so ?? and ?: agree here.
  p = p.replaceAll(
    /(%[0-9a-fA-F]{2})|([^%]+)/g,
    (_, enc, plain) => (enc as string | undefined) ?? (plain as string).toLowerCase()
  );

  // The pages of a language stand under the spelling of the list (`zh-Hant`), and assets are found by the exact name.
  p = p.replace(/^\/(search-index-)?([a-z-]+)(?=$|\/|\.json$)/, (whole, index = '', code) => {
    const lang = KNOWN_LOCALES.find((known) => known.toLowerCase() === code);
    return lang ? `/${index}${lang}` : whole;
  });

  return { path: p, changed: p !== pathname };
}

/**
 * Split /en/docs/foo into lang="en" + pathWithoutLang="/docs/foo".
 * If no language prefix, returns { lang: null, pathWithoutLang: path }.
 */
export function detectLanguage(path: string): { lang: string | null; pathWithoutLang: string } {
  const m = /^\/([^/]+)(\/.*|$)/.exec(path);
  if (m && (SUPPORTED_LANGUAGES as readonly string[]).includes(m[1])) {
    return { lang: m[1], pathWithoutLang: m[2] || '/' };
  }
  return { lang: null, pathWithoutLang: path };
}

function buildRedirectResponse(target: string, status: 301, reason: string): Response {
  return new Response(null, {
    status,
    headers: {
      Location: target,
      'X-Redirect-Reason': reason,
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

function buildGoneResponse(rationale: string): Response {
  return new Response(null, {
    status: 410,
    headers: {
      'X-Redirect-Reason': 'curated-410',
      'X-Redirect-Rationale': rationale.slice(0, 200),
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

// Static-asset paths are case-sensitive (Vite hashes like client.BzZdRM54.js, fonts like Inter-Regular.woff2). normalizePath() would lowercase them and 301 to a filename that doesn't exist on disk — breaking CSS, fonts, and dynamic imports. These are served directly from ASSETS before normalizing.
const STATIC_ASSET_PREFIX_RE = /^\/(assets|fonts|images|videos|scripts|styles|_astro)\//;

/** ASSETS passthrough, with the preview-origin rewrite the whole worker shares. */
async function serveAsset(
  request: Request,
  env: Env,
  url: URL,
  isPreview: boolean,
  channel: string
): Promise<Response> {
  const response = await env.ASSETS.fetch(request);
  return isPreview ? rewriteOrigin(response, url, channel) : response;
}

function isAccountApiPath(pathname: string): boolean {
  return pathname.startsWith('/account/api/') || pathname === '/account/api';
}

/** The public endpoints the website's own pages call, each by its exact path: `/partner/` also holds the signed-in partner routes, which stay with the regional workers. */
const PUBLIC_SITE_ENDPOINTS = new Set([
  '/account/api/v1/availability',
  '/account/api/v1/contract-notices',
  '/account/api/v1/partner/apply',
  '/account/api/v1/partners/directory',
  '/account/api/v1/pricing/estimate',
  '/account/api/v1/pricing/quote',
  '/account/api/v1/pricing/vat',
  '/account/api/v1/reseller-applications',
]);

/**
 * The links of a public quote, in the exact shape private/account issues: the document (services/public-quote.service.ts)
 * and the page that asks the visitor about a partner (routes/pricing-public.ts), whose form posts to its own address.
 */
const QUOTE_PATH =
  /^\/account\/api\/v1\/pricing\/quotes\/PQ-\d{8}-[0-9A-HJKMNP-TV-Z]{8}\/(pdf|partner)$/;
const QUOTE_LINKS: Record<string, { methods: string[]; query: Record<string, RegExp> }> = {
  pdf: { methods: ['GET'], query: { token: /^[0-9a-f]{64}$/ } },
  partner: {
    methods: ['GET', 'POST'],
    query: { token: /^[0-9a-f]{64}$/, words: /^\d{4}-\d{2}-\d{2}$/ },
  },
};

/**
 * The request behind a link of a public quote, or null for any other request. The account Worker builds the links on the
 * host the quote was asked on, so a quote made on this site links and mails this site, and it is read back through the
 * same binding that stored it. Each parameter once and well formed; any other (a mail client's click tag) is dropped.
 */
function quoteLinkRequest(request: Request, url: URL): Request | null {
  const link = QUOTE_LINKS[QUOTE_PATH.exec(url.pathname)?.[1] ?? ''];
  if (!link?.methods.includes(request.method)) return null;
  const query: string[] = [];
  for (const [name, shape] of Object.entries(link.query)) {
    const values = url.searchParams.getAll(name);
    if (values.length !== 1 || !shape.test(values[0])) return null;
    query.push(`${name}=${values[0]}`);
  }
  return new Request(`${url.origin}${url.pathname}?${query.join('&')}`, request);
}

/** The address is the key to the quote: no cache keeps an answer, no page learns the address, no index lists it. */
async function forwardQuoteLink(request: Request, account: Fetcher): Promise<Response> {
  const answer = await account.fetch(request);
  const response = new Response(answer.body, answer);
  response.headers.set('cache-control', 'private, no-store');
  response.headers.set('referrer-policy', 'no-referrer');
  response.headers.set('x-robots-tag', 'noindex, nofollow');
  return response;
}

// Account API: served here only on PR previews (env.DB bound by deploy-www.sh). On stable / edge the regional workers serve it. Public marketing endpoints (contact submit, newsletter subscribe, the exact paths of PUBLIC_SITE_ENDPOINTS and the links of a quote) are forwarded via the ACCOUNT service binding so the forms on
// www.rediacc.com keep working; everything else 410s so the SPA
// region picker routes authenticated traffic to the right region.
function handleAccountApi(request: Request, env: Env, url: URL): Response | Promise<Response> {
  if (env.DB) {
    return accountApp.fetch(request, env);
  }
  const isPublicMarketingEndpoint =
    PUBLIC_SITE_ENDPOINTS.has(url.pathname) ||
    url.pathname.startsWith('/account/api/v1/contact/') ||
    url.pathname.startsWith('/account/api/v1/newsletter/');
  if (isPublicMarketingEndpoint && env.ACCOUNT) {
    return env.ACCOUNT.fetch(request);
  }
  const quoteLink = env.ACCOUNT && quoteLinkRequest(request, url);
  if (env.ACCOUNT && quoteLink) return forwardQuoteLink(quoteLink, env.ACCOUNT);
  return new Response(
    JSON.stringify({
      error: 'gone',
      message: 'Account API is served by regional workers (eu/us/asia.rediacc.cloud).',
    }),
    { status: 410, headers: { 'content-type': 'application/json; charset=utf-8' } }
  );
}

/** The store app's association files, built by the account app (private/account/src/routes/well-known-apps.ts). */
const APP_ASSOCIATION_PATHS = new Set([
  '/.well-known/assetlinks.json',
  '/.well-known/apple-app-site-association',
]);

// Where the WebAuthn RP ID is this bare host (a PR preview serving its own account app, or www through the ACCOUNT binding), the app reads its association files here: forwarded the way the public marketing endpoints are, and 404 with no account backend.
function handleAppAssociation(request: Request, env: Env): Response | Promise<Response> {
  if (env.DB) return accountApp.fetch(request, env);
  if (env.ACCOUNT) return env.ACCOUNT.fetch(request);
  return new Response('Not Found', { status: 404 });
}

/** The account API and the app association files, both answered by the account backend; null for any other path. */
function routeAccountBackend(
  request: Request,
  env: Env,
  url: URL
): Response | Promise<Response> | null {
  if (APP_ASSOCIATION_PATHS.has(url.pathname)) return handleAppAssociation(request, env);
  if (isAccountApiPath(url.pathname)) return handleAccountApi(request, env, url);
  return null;
}

/** The pages under /account: the portal itself on a preview, the choice of the region on the website. */
function handleAccountSpa(
  request: Request,
  env: Env,
  url: URL,
  isPreview: boolean,
  channel: string
): Promise<Response> {
  // Static files (JS, CSS, SVG, etc.): serve from assets directly
  if (/\.\w+$/.test(url.pathname)) {
    return env.ASSETS.fetch(request);
  }
  // The production website has no portal of its own: its home page asks for the region and carries the address on.
  if (!isPreview && !env.DB) {
    return Promise.resolve(
      new Response(null, {
        status: 302,
        headers: {
          Location: `${url.origin}/${DEFAULT_LANG}${portalFragment(url.pathname + url.search)}`,
          'X-Redirect-Reason': 'portal-by-region',
          'Cache-Control': 'private, no-store',
        },
      })
    );
  }
  // SPA routes: rewrite to /account/ so assets serves index.html. Don't use /account/index.html — Cloudflare pretty URLs 307-redirects it.
  if (url.pathname !== '/account' && url.pathname !== '/account/') {
    const spaRequest = new Request(new URL('/account/', url.origin), request);
    return serveAsset(spaRequest, env, url, isPreview, channel);
  }
  return serveAsset(request, env, url, isPreview, channel);
}

/**
 * 404 recovery steps 1-3: root redirect, canonicalization, curated table.
 * Returns null when the request should fall through to ASSETS — including the
 * self-redirect case, where a matched alias resolves back to the same URL.
 */
function resolveCuratedRedirect(url: URL): Response | null {
  // Root -> default language. Replaces the old public/_redirects rule which Workers don't process (that was a Cloudflare Pages feature).
  if (url.pathname === '/') {
    const target = new URL(`/${DEFAULT_LANG}${url.search}`, url.origin);
    return buildRedirectResponse(target.toString(), 301, 'root-to-default-lang');
  }

  // Step 1: normalize (strip trailing slash, .html/.md, lowercase). If the canonical form differs, 301 to it immediately.
  const normalized = normalizePath(url.pathname);
  if (normalized.changed) {
    const canonical = new URL(normalized.path + url.search, url.origin);
    return buildRedirectResponse(canonical.toString(), 301, 'canonicalize');
  }

  // Step 2: detect language prefix, strip for lookup.
  const { lang, pathWithoutLang } = detectLanguage(url.pathname);

  // Step 3: curated table lookup (exact, then pattern). Decode percent-encoded chars so UTF-8 keys (e.g. /blog/tags/configuración) match regardless of whether the request came in encoded form.
  let lookupPath = pathWithoutLang;
  try {
    lookupPath = decodeURIComponent(pathWithoutLang);
  } catch {
    /* malformed encoding — fall back to raw */
  }
  const alias = applyRedirect(lookupPath);
  if (!alias) return null;

  if (alias.status === 410 || alias.to === null) {
    return buildGoneResponse(alias.rationale);
  }
  // Preserve language prefix if present, else use default
  const targetLang = lang ?? DEFAULT_LANG;
  // If the target starts with /account, don't add lang (Worker-served SPA)
  const targetPath = alias.to.startsWith('/account') ? alias.to : `/${targetLang}${alias.to}`;
  // Self-redirect guard: if the redirect would land on the same URL (e.g., /en/checkout/success → /en/checkout/success), fall through to ASSETS so the user lands on the actual page instead of looping.
  if (targetPath === url.pathname) return null;

  const target = new URL(targetPath + url.search, url.origin);
  return buildRedirectResponse(target.toString(), 301, `curated-${alias.via}`);
}

/**
 * 404 recovery steps 4-5: serve from ASSETS, and on a 404 consult the fuzzy
 * smart-redirect fallback. run_worker_first = ["/*"] routes everything here.
 *
 * Both log lines are console.warn, not console.log: they only ever fire on a
 * 404 response, so they are anomaly records, and warn is the lowest level the
 * repo's no-console policy admits.
 */
async function serveWithSmartRedirect(
  request: Request,
  env: Env,
  url: URL,
  isPreview: boolean,
  channel: string
): Promise<Response> {
  const response = await env.ASSETS.fetch(request);

  if (response.status === 404) {
    const redirect = await findSmartRedirect(url.pathname, env.ASSETS);
    if (redirect) {
      console.warn(
        JSON.stringify({
          event: 'smart-redirect',
          from: url.pathname,
          to: redirect.url,
          score: redirect.score,
        })
      );
      return new Response(null, {
        status: 301,
        headers: {
          Location: new URL(redirect.url, url.origin).toString(),
          'X-Redirect-Reason': 'smart-404',
        },
      });
    }
    // Log unmatched 404s for future alias-table maintenance.
    console.warn(JSON.stringify({ event: 'redirect-miss', path: url.pathname }));
  }

  return isPreview ? rewriteOrigin(response, url, channel) : response;
}

/** The www Worker's own small endpoints under /api/; null when the path is not one of them. */
function routeSiteApi(request: Request, env: Env, url: URL): Promise<Response> | null {
  if (url.pathname === '/api/geo' && request.method === 'GET') {
    return Promise.resolve(handleGeo(request));
  }
  if (url.pathname === '/api/enterprise-lookup') return handleEnterpriseLookup(request, env);
  if (url.pathname === CONSENT_PATH) return handleConsent(request);
  if (url.pathname === SESSION_HINT_PATH) return Promise.resolve(handleSessionHint(request));
  return null;
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const isPreview = url.hostname !== WWW_HOST;
    const channel = getChannel(url.hostname);

    const refused = refuseClosedDownload(request, url.pathname);
    if (refused !== null) return Promise.resolve(refused);

    if (url.pathname === '/robots.txt' && isPreview) {
      return Promise.resolve(buildDisallowRobots());
    }

    const api = routeSiteApi(request, env, url);
    if (api !== null) return api;

    const backend = routeAccountBackend(request, env, url);
    if (backend !== null) return Promise.resolve(backend);

    if (url.pathname === '/account' || url.pathname.startsWith('/account/')) {
      return handleAccountSpa(request, env, url, isPreview, channel);
    }

    if (STATIC_ASSET_PREFIX_RE.test(url.pathname)) {
      return serveAsset(request, env, url, isPreview, channel);
    }

    // ----------------------------------------------------------------------- 404 recovery: normalize path, then consult the curated redirect table. -----------------------------------------------------------------------
    const curated = resolveCuratedRedirect(url);
    if (curated) return Promise.resolve(curated);

    return serveWithSmartRedirect(request, env, url, isPreview, channel).then((response) =>
      withPlace(request, response)
    );
  },
};
