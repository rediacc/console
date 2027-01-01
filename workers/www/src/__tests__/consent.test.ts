import { describe, expect, test } from 'vitest';
import {
  WK_APEX_DOMAIN,
  WK_SITE_ORIGIN,
} from '../../../../packages/shared/src/config/well-known.generated.js';
import worker from '../index';

type Env = Parameters<typeof worker.fetch>[1];
const env = { ASSETS: { fetch: () => Promise.resolve(new Response('asset')) } } as unknown as Env;
const YES = '1-galm.20270110.de.s1a1.g0';
const NO = '1-galm.20270110.de.s0a0.g0';

function post(body: string, cookie = '', init: RequestInit = {}): Promise<Response> {
  return worker.fetch(
    new Request(`${WK_SITE_ORIGIN}/api/consent`, {
      method: 'POST',
      body,
      headers: { cookie, origin: WK_SITE_ORIGIN },
      ...init,
    }),
    env
  );
}

describe('POST /api/consent', () => {
  test('stores the answer for 180 days on this host only and removes nothing', async () => {
    const res = await post(YES, 'cfz_google-ads=x');
    expect(res.status).toBe(204);
    expect(res.headers.getSetCookie()).toEqual([
      `rediacc_consent=${YES}; Path=/; Max-Age=15552000; Secure; SameSite=Lax`,
    ]);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  test('a refusal removes the entries of the tools, HttpOnly ones too, and no other', async () => {
    const res = await post(NO, 'rediacc_lang=de; cfz_google-ads=x; cfzs_a=1; cf_consent=%7B%7D');
    const removed = res.headers.getSetCookie().filter((c) => c.includes('Max-Age=0'));
    expect(new Set(removed.map((c) => c.split('=')[0]))).toEqual(
      new Set(['cfz_google-ads', 'cfzs_a', 'cf_consent'])
    );
    expect(removed.some((c) => c.includes(`Domain=${WK_APEX_DOMAIN}`))).toBe(true);
  });

  test('an answer to a part of the question also starts from nothing', async () => {
    const res = await post('1-galm.20270110.de.s1a0.g0', 'cfz_google-ads=x');
    expect(res.headers.getSetCookie().some((c) => c.startsWith('cfz_google-ads=;'))).toBe(true);
  });

  test('DELETE forgets the answer and the entries of the tools', async () => {
    const res = await post('', `rediacc_consent=${YES}; cfz_google-ads=x`, {
      method: 'DELETE',
      body: null,
    });
    const names = new Set(res.headers.getSetCookie().map((c) => c.split('=')[0]));
    expect(names).toEqual(new Set(['rediacc_consent', 'cfz_google-ads']));
  });

  test('refuses anything that is no answer, another site and another method', async () => {
    expect((await post('x; Domain=evil')).status).toBe(400);
    expect((await post(`${YES}${'x'.repeat(500)}`)).status).toBe(400);
    const foreign = { headers: { cookie: '', origin: 'https://evil.example' } };
    expect((await post(YES, '', foreign)).status).toBe(403);
    expect((await post(YES, '', { method: 'GET', body: null })).status).toBe(405);
  });
});
