import { describe, expect, test, vi } from 'vitest';
import { portalPageOf } from '../../../../packages/shared/src/config/portal-page.js';
import { WK_SITE_ORIGIN } from '../../../../packages/shared/src/config/well-known.generated.js';
import worker from '../index';

const ask = (address: string) => {
  const env = {
    ASSETS: { fetch: vi.fn(() => Promise.resolve(new Response('asset'))) },
    ACCOUNT: { fetch: vi.fn() },
  };
  return worker.fetch(new Request(address), env as unknown as Parameters<typeof worker.fetch>[1]);
};
const HOME = `${WK_SITE_ORIGIN}/en#portal=`;

describe('a portal address opened on the website', () => {
  test.each([
    '/account',
    '/account/',
    '/account/partner/',
    '/account/register?ref=ANNA42',
    '/account/subscription?upgrade=BUSINESS&licences=3',
  ])('%s leads to the home page, which gets the address back', async (address) => {
    const answer = await ask(WK_SITE_ORIGIN + address);
    expect(answer.status).toBe(302);
    expect(answer.headers.get('location')).toBe(HOME + address);
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    expect(portalPageOf(new URL(answer.headers.get('location') ?? '').hash)).toBe(address);
  });

  test.each([
    '/account//evil',
    '/account/a//b',
    '/account/?returnTo=https://evil.example/',
    '/account/%2F%2Fevil',
    `/account/${'a'.repeat(600)}`,
  ])('%s of another shape becomes the front page', async (address) => {
    expect((await ask(WK_SITE_ORIGIN + address)).headers.get('location')).toBe(`${HOME}/account/`);
  });

  // CONTROL: the API, the files of the portal and a preview answer as before.
  test('changes nothing else', async () => {
    expect((await ask(`${WK_SITE_ORIGIN}/account/api/v1/auth/login`)).status).toBe(410);
    expect((await ask(`${WK_SITE_ORIGIN}/account/assets/index.js`)).status).toBe(200);
    expect((await ask('https://pr-1.rediacc.workers.dev/account/login')).status).toBe(200);
  });
});

describe('the address the home page reads', () => {
  test.each([
    '',
    '#faq',
    '#portal=',
    '#portal=//evil.example/account',
    '#portal=https://evil.example/account',
    '#portal=/account@evil.example',
    '#portal=/account/../x',
    '#portal=/account\\\\evil.example',
    '#portal=/accounts/',
    '#portal=/account/api/v1/auth/login',
    `#portal=/account/${'a'.repeat(600)}`,
  ])('is none in "%s"', (fragment) => {
    expect(portalPageOf(fragment)).toBeNull();
  });
});
