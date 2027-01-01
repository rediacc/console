/**
 * /api/session-hint: the cross-origin half of the signed-in hint (operator decision, 2026-12-16).
 *
 * The portal sets its presence-only `rdc_signed_in` cookie on its own origin (private/account
 * src/utils/session-cookies.ts). The production portals live on <region>.rediacc.cloud, so the marketing
 * header on www.rediacc.com cannot see that cookie. After a sign-in the portal sends the browser through
 * `GET /api/session-hint?state=in&return=<portal URL>`; at sign-out and at a session end it sends it through
 * `state=out`. This handler sets or clears the same hint on the www origin and continues to `return`.
 *
 * - The hint is a presence bit: no account data travels, and nothing on www trusts it for anything but which
 *   pre-rendered header button to show.
 * - No open redirect: `return` must be https, on one of the production region domains (regions.json, through
 *   the shared copy), and under /account. Anything else lands on the default region's portal with no cookie
 *   change.
 * - `no-store` and `no-referrer`: a cache must never replay a Set-Cookie, and the portal URL must not leak on.
 * - HEAD answers 204 with no cookie: the portal probes reachability before the top-level hop, so a failing www
 *   never strands a visitor (the portal then navigates straight to its destination).
 */

import { WK_ACCOUNT_DEFAULT_ORIGIN } from '../../../packages/shared/src/config/well-known.generated.js';
import regionsData from '../../../packages/shared/src/regions/data.json' with { type: 'json' };
import { signedInHintCookieOptions } from '../../../private/account/src/utils/session-cookies.js';

export const SESSION_HINT_PATH = '/api/session-hint';
const HINT_COOKIE = 'rdc_signed_in';

/** The production portal hosts a `return` may name. Bench, previews and on-prem keep their same-origin cookie. */
export const PORTAL_HOSTS: ReadonlySet<string> = new Set(
  regionsData.regions.map((region: { domain: string }) => region.domain)
);

const FALLBACK_RETURN = `${WK_ACCOUNT_DEFAULT_ORIGIN}/account/`;

/** The `return` URL if it is allowed, else null. */
export function allowedReturn(raw: string | null): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  if (!PORTAL_HOSTS.has(url.hostname)) return null;
  if (url.pathname !== '/account' && !url.pathname.startsWith('/account/')) return null;
  return url.toString();
}

function hintCookie(state: 'in' | 'out'): string {
  if (state === 'out') return `${HINT_COOKIE}=; Path=/; Max-Age=0; Secure; SameSite=Lax`;
  const { maxAge } = signedInHintCookieOptions(true);
  return `${HINT_COOKIE}=1; Path=/; Max-Age=${maxAge}; Secure; SameSite=Lax`;
}

export function handleSessionHint(request: Request): Response {
  const headers = new Headers({
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
  });
  if (request.method === 'HEAD') return new Response(null, { status: 204, headers });
  if (request.method !== 'GET') {
    headers.set('allow', 'GET, HEAD');
    return new Response(null, { status: 405, headers });
  }
  const url = new URL(request.url);
  const state = url.searchParams.get('state');
  const target = allowedReturn(url.searchParams.get('return'));
  if (target && (state === 'in' || state === 'out')) {
    headers.append('set-cookie', hintCookie(state));
    headers.set('location', target);
  } else {
    headers.set('location', FALLBACK_RETURN);
  }
  return new Response(null, { status: 303, headers });
}
