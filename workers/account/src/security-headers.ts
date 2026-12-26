import { CONSOLE_CSP, consoleCspFor } from '../../../packages/shared/src/security/csp.js';

// Modelled on packages/www/public/_headers but deliberately not a copy: the portal is stricter (no inline scripts, no analytics origins, framing denied) and opens the microphone, WebAssembly and media.rediacc.com for the AI assistant, which the marketing site does not. Applied to every response served from this worker (SPA HTML, static assets, API JSON, redirects, 404), each header only where the response does not already carry it: the account app sets the same CSP on its own responses, and the invoice PDF and partner certificate routes (private/account/src/routes/{root,portal}-invoices.ts, partner-certification.ts) keep their stricter `default-src 'none'`.
export const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Permissions-Policy must keep WebAuthn (passkey) open or @simplewebauthn/browser calls fail under future Cloudflare-edge tightening. Stripe redirects via window.location.assign which is a top-level navigation not gated by Permissions-Policy. The microphone is open to this origin for the AI assistant's speech input (agent/plans/PLAN-console-ai-assistant.md D12).
  'Permissions-Policy':
    'camera=(), microphone=(self), geolocation=(), payment=(self), publickey-credentials-get=(self), publickey-credentials-create=(self)',
  // One policy for the shared and company account Workers, the Hono app and the on-premise nginx (packages/shared/src/security/csp.ts).
  'Content-Security-Policy': CONSOLE_CSP,
};

/**
 * The payment page of an invoice, which a mailed link opens without a sign-in: no address of it leaves in a referrer, no search engine or cache keeps it, and the browser itself refuses anything from another origin.
 */
export const PAY_PAGE_HEADERS: Record<string, string> = {
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': CONSOLE_CSP.replace(/ https:\/\/[^\s;]+/g, ''),
};

/** What a page of the portal sends in the place of the headers above. */
export const pageHeadersOf = (pathname: string): Record<string, string> =>
  /^\/account\/pay(\/|$)/.test(pathname) ? PAY_PAGE_HEADERS : {};

/** The response with every SECURITY_HEADERS entry it does not already carry. `pageHost` is the host a portal page is served at, whose policy also names that region's MCP host. */
export function withSecurityHeaders(
  response: Response,
  pageHost?: string,
  /** Replaced whatever the response has. */
  own: Record<string, string> = {}
): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(own)) headers.set(name, value);
  if (pageHost !== undefined && !headers.has('Content-Security-Policy')) {
    headers.set('Content-Security-Policy', consoleCspFor(pageHost));
  }
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
