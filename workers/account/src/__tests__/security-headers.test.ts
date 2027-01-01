import { describe, expect, it } from 'vitest';
import {
  WK_BENCH_ORIGIN,
  WK_MCP_BENCH_HOST,
  WK_MEDIA_ORIGIN,
} from '../../../../packages/shared/src/config/well-known.generated.js';
import { CONSOLE_CSP, consoleCspFor } from '../../../../packages/shared/src/security/csp.js';
import { pageHeadersOf, SECURITY_HEADERS, withSecurityHeaders } from '../security-headers.js';

const BENCH_HOST = new URL(WK_BENCH_ORIGIN).host;

/**
 * The account Worker's CSP and Permissions-Policy, which open the microphone, WebAssembly and
 * media.rediacc.com to the AI assistant (PLAN-console-ai-assistant D12). A dropped or misspelled
 * directive would not fail the type check or the web build, so each one is pinned here.
 */

function directive(name: string): string[] {
  const csp = SECURITY_HEADERS['Content-Security-Policy'];
  const found = csp.split('; ').find((part) => part.startsWith(`${name} `));
  return found ? found.slice(name.length + 1).split(' ') : [];
}

describe('account Worker security headers', () => {
  it('opens the microphone to this origin only, and keeps passkeys and payment open', () => {
    const policy = SECURITY_HEADERS['Permissions-Policy'];
    expect(policy).toContain('microphone=(self)');
    expect(policy).toContain('camera=()');
    expect(policy).toContain('publickey-credentials-get=(self)');
    expect(policy).toContain('publickey-credentials-create=(self)');
    expect(policy).toContain('payment=(self)');
  });

  it('admits WebAssembly compilation and nothing inline or eval in script-src', () => {
    const scripts = directive('script-src');
    expect(scripts).toContain("'wasm-unsafe-eval'");
    expect(scripts).not.toContain("'unsafe-eval'");
    expect(scripts).not.toContain("'unsafe-inline'");
  });

  it('lets connect-src reach the media origin that serves the speech model', () => {
    expect(directive('connect-src')).toContain(WK_MEDIA_ORIGIN);
    expect(directive('connect-src')).toContain("'self'");
  });

  it('control: the framing, object and base defences stay closed', () => {
    expect(directive('frame-ancestors')).toEqual(["'none'"]);
    expect(directive('object-src')).toEqual(["'none'"]);
    expect(directive('default-src')).toEqual(["'self'"]);
    expect(SECURITY_HEADERS['X-Frame-Options']).toBe('DENY');
  });

  it('sends the one console policy, with worker-src and Trusted Types (PLAN-config-unlock-security G3)', () => {
    expect(SECURITY_HEADERS['Content-Security-Policy']).toBe(CONSOLE_CSP);
    expect(directive('worker-src')).toEqual(["'self'"]);
    expect(directive('require-trusted-types-for')).toEqual(["'script'"]);
    expect(directive('trusted-types')).toEqual(['rediacc-static-svg', 'default']);
  });

  it("a portal page may ask the region's MCP host, and a route's own policy still wins", () => {
    const page = withSecurityHeaders(new Response('<html>'), BENCH_HOST);
    const csp = page.headers.get('Content-Security-Policy') ?? '';
    expect(csp).toContain(`https://${WK_MCP_BENCH_HOST};`);
    expect(csp).toContain("form-action 'self'");
    const own = new Response('%PDF', {
      headers: { 'Content-Security-Policy': "default-src 'none'" },
    });
    expect(withSecurityHeaders(own, BENCH_HOST).headers.get('Content-Security-Policy')).toBe(
      "default-src 'none'"
    );
  });

  it('adds only the headers a response lacks, so a route CSP survives and the rest still apply', () => {
    const own = withSecurityHeaders(
      new Response('%PDF', { headers: { 'Content-Security-Policy': "default-src 'none'" } })
    );
    expect(own.headers.get('Content-Security-Policy')).toBe("default-src 'none'");
    expect(own.headers.get('Permissions-Policy')).toBe(SECURITY_HEADERS['Permissions-Policy']);
    const bare = withSecurityHeaders(new Response('ok', { status: 201 }));
    expect(bare.status).toBe(201);
    expect(bare.headers.get('Content-Security-Policy')).toBe(CONSOLE_CSP);
  });
});

describe('the payment page of an invoice', () => {
  // With the host, as the Worker calls it: the policy of a portal page must not open the payment page to another origin.
  const headersOf = (path: string) =>
    withSecurityHeaders(
      new Response('<!doctype html>', { headers: { 'Cache-Control': 'public, max-age=60' } }),
      BENCH_HOST,
      pageHeadersOf(path)
    ).headers;

  it('sends no referrer, stays out of search engines and caches, and loads from its own address only', () => {
    for (const path of ['/account/pay', '/account/pay/', '/account/pay/0b7c']) {
      const headers = headersOf(path);
      expect(headers.get('Referrer-Policy'), path).toBe('no-referrer');
      expect(headers.get('X-Robots-Tag'), path).toContain('noindex');
      expect(headers.get('Cache-Control'), path).toBe('no-store');
      expect(headers.get('Content-Security-Policy'), path).not.toContain('https:');
      expect(headers.get('Content-Security-Policy'), path).toContain("connect-src 'self';");
      expect(headers.get('X-Frame-Options'), path).toBe('DENY');
    }
  });

  it('control: every other page keeps the headers of the portal', () => {
    for (const path of ['/account/payments', '/account/invoices', '/account/']) {
      const headers = headersOf(path);
      expect(headers.get('Content-Security-Policy'), path).toBe(consoleCspFor(BENCH_HOST));
      expect(headers.get('X-Robots-Tag'), path).toBeNull();
      expect(headers.get('Cache-Control'), path).toBe('public, max-age=60');
    }
  });
});
