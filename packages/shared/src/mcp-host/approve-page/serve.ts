/**
 * Serves the page on which a person deletes an original for a connected AI, at `/approve/<request id>` of the MCP host.
 * It is the only HTML of this host: a fixed shell, one script and one style sheet of its own, and a policy that lets it
 * talk to the region's account server and to nobody else. No other page may frame it.
 *
 * On a server whose MCP address is the portal's own it is not served: there the origin would prove nothing.
 */
import { APPROVE_PAGE_SCRIPT, APPROVE_PAGE_STYLE } from './bundle.generated.js';
import { APPROVE_PAGE_TEXTS } from './texts.js';

const PAGE = /^\/approve\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
const ASSETS: Readonly<Record<string, { type: string; body: string }>> = {
  '/approve/page.js': { type: 'text/javascript; charset=utf-8', body: APPROVE_PAGE_SCRIPT },
  '/approve/page.css': { type: 'text/css; charset=utf-8', body: APPROVE_PAGE_STYLE },
};
const RIGHT_TO_LEFT: ReadonlySet<string> = new Set(['ar', 'fa', 'he', 'ur']);

/** The language of the page: the first one the browser asks for that there is, else English. */
export function pageLocale(accepted: string | null): string {
  for (const part of (accepted ?? '').split(',')) {
    const [language] = part.trim().toLowerCase().split(/[-;]/);
    if (language && Object.hasOwn(APPROVE_PAGE_TEXTS, language)) return language;
  }
  return 'en';
}

const COMMON = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

function pageHeaders(accountOrigin: string): Record<string, string> {
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    `connect-src ${accountOrigin}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ];
  return {
    ...COMMON,
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Security-Policy': policy.join('; '),
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'publickey-credentials-get=(self), publickey-credentials-create=()',
    'Strict-Transport-Security': 'max-age=31536000',
    'X-Frame-Options': 'DENY',
  };
}

/** JSON that cannot end its own element. */
const embedded = (value: unknown): string => JSON.stringify(value).replaceAll('<', '\\u003c');

function shell(id: string, accountOrigin: string, locale: string): string {
  const texts = APPROVE_PAGE_TEXTS[locale] ?? APPROVE_PAGE_TEXTS.en;
  const api = `${accountOrigin}/account/api/v1/action-requests/${id}/deletion`;
  const direction = RIGHT_TO_LEFT.has(locale) ? 'rtl' : 'ltr';
  return `<!doctype html>
<html lang="${locale}" dir="${direction}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Rediacc</title>
<link rel="stylesheet" href="/approve/page.css">
</head>
<body>
<main><noscript>JavaScript</noscript></main>
<script type="application/json" id="config">${embedded({ api, texts, locale })}</script>
<script type="module" src="/approve/page.js"></script>
</body>
</html>
`;
}

/** The answer for a path of the page, or undefined for every other path. */
export function serveApprovePage(
  request: Request,
  { accountUrl, host }: { accountUrl: string; host: string }
): Response | undefined {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith('/approve/')) return undefined;
  const account = new URL(accountUrl);
  const id = PAGE.exec(pathname)?.[1];
  const asset = Object.hasOwn(ASSETS, pathname) ? ASSETS[pathname] : undefined;
  if (account.host === host || (!id && !asset)) return new Response('Not found', { status: 404 });
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  if (asset) {
    const headers = { ...COMMON, 'Content-Type': asset.type, 'Cache-Control': 'no-cache' };
    return new Response(asset.body, { headers });
  }
  const locale = pageLocale(request.headers.get('accept-language'));
  return new Response(shell(id as string, account.origin, locale), {
    headers: { ...pageHeaders(account.origin), Vary: 'Accept-Language' },
  });
}
