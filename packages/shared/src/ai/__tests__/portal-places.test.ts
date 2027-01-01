/** An address of the fixed list, and the card on its page. */
import { describe, expect, it } from 'vitest';
import { PORTAL_PLACES, pageAndSpot, portalPlaceOf } from '../portal-places.js';

describe('pageAndSpot', () => {
  it.each([
    ['/account/org-security#session', { page: '/account/org-security', spot: 'session' }],
    ['/account/machines', { page: '/account/machines' }],
    ['/account/machines#', { page: '/account/machines' }],
    ['#session', { page: '', spot: 'session' }],
  ])('%s', (path, parts) => {
    expect(pageAndSpot(path)).toEqual(parts);
  });
});

describe('portalPlaceOf', () => {
  it('knows every address of the list, each of them once', () => {
    for (const place of PORTAL_PLACES) expect(portalPlaceOf(place.path)).toBe(place);
    expect(new Set(PORTAL_PLACES.map(({ path }) => path)).size).toBe(PORTAL_PLACES.length);
  });

  it.each([
    '/account/org-security#made-up',
    '/account/machines?next=/x',
    'https://evil.example/account/machines',
    undefined,
  ])('and nothing else: %s', (href) => {
    expect(portalPlaceOf(href)).toBeUndefined();
  });
});
