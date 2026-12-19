import { describe, expect, test } from 'vitest';
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_BENCH_ORIGIN,
  WK_SITE_ORIGIN,
} from '../../../../packages/shared/src/config/well-known.generated.js';
import regionsData from '../../../../packages/shared/src/regions/data.json' with { type: 'json' };
import worker from '../index';
import { allowedReturn, PORTAL_HOSTS } from '../session-hint';

type Env = Parameters<typeof worker.fetch>[1];
const env = { ASSETS: { fetch: () => Promise.resolve(new Response('asset')) } } as unknown as Env;

function hint(query: string, method = 'GET'): Promise<Response> {
  return worker.fetch(new Request(`${WK_SITE_ORIGIN}/api/session-hint?${query}`, { method }), env);
}

const EU = WK_ACCOUNT_DEFAULT_ORIGIN;
const EU_HOST = new URL(EU).host;
const US_ORIGIN = `https://${regionsData.regions.find((r: { id: string }) => r.id === 'us')?.domain}`;
const PORTAL = `${US_ORIGIN}/account/console?tab=runs`;

describe('the return allow-list', () => {
  test('is the production region domains from regions.json', () => {
    const byText = (a: string, b: string) => a.localeCompare(b);
    expect([...PORTAL_HOSTS].sort(byText)).toEqual(
      regionsData.regions.map((r: { domain: string }) => r.domain).sort(byText)
    );
  });

  test('accepts a portal URL on a region domain under /account', () => {
    expect(allowedReturn(PORTAL)).toBe(PORTAL);
    expect(allowedReturn(`${EU}/account`)).toBe(`${EU}/account`);
  });

  test.each([
    ['another host', 'https://evil.example/account/'],
    ['a look-alike host', `${EU}.evil.example/account/`],
    ['a bench host', `${WK_BENCH_ORIGIN}/account/`],
    ['plain http', `http://${EU_HOST}/account/`],
    ['a path outside the portal', `${EU}/api/x`],
    ['a path that only starts like it', `${EU}/accounts/`],
    ['credentials in the URL', `https://a:b@${EU_HOST}/account/`],
    ['an explicit port', `${EU}:8443/account/`],
    ['a relative path', '/account/'],
    ['a protocol-relative URL', '//evil.example/account/'],
    ['javascript:', 'javascript:alert(1)'],
    ['nothing', null],
  ])('refuses %s', (_name, raw) => {
    expect(allowedReturn(raw)).toBeNull();
  });
});

describe('GET /api/session-hint', () => {
  test('state=in sets the presence-only hint and continues to the portal', async () => {
    const res = await hint(`state=in&return=${encodeURIComponent(PORTAL)}`);
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(PORTAL);
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/^rdc_signed_in=1; /);
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).not.toMatch(/HttpOnly/i);
    expect(Number(/Max-Age=(\d+)/.exec(cookie)?.[1])).toBe(7 * 24 * 60 * 60);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  });

  test('state=out clears it and continues to the portal', async () => {
    const res = await hint(`state=out&return=${encodeURIComponent(PORTAL)}`);
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(PORTAL);
    expect(res.headers.get('set-cookie')).toMatch(/^rdc_signed_in=; Path=\/; Max-Age=0/);
  });

  test('a disallowed return is not followed and changes no cookie', async () => {
    const res = await hint(
      `state=in&return=${encodeURIComponent('https://evil.example/account/')}`
    );
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(`${EU}/account/`);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  test('an unknown state changes no cookie', async () => {
    const res = await hint(`state=maybe&return=${encodeURIComponent(PORTAL)}`);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  test('HEAD is a cookie-free reachability probe', async () => {
    const res = await hint('', 'HEAD');
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  test('other methods are refused', async () => {
    const res = await hint(`state=in&return=${encodeURIComponent(PORTAL)}`, 'POST');
    expect(res.status).toBe(405);
    expect(res.headers.get('set-cookie')).toBeNull();
  });
});
