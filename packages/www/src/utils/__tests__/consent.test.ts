import { describe, expect, it } from 'vitest';
import {
  CONSENT_DAYS,
  consentCookie,
  decide,
  isToolCookie,
  isToolFreeAddress,
  parseAnswer,
  refusalSignal,
} from '../consent';

const now = new Date('2027-01-10T12:00:00Z');
const answer = (over: Partial<Parameters<typeof consentCookie>[0]> = {}) =>
  consentCookie({
    version: 1,
    tools: 'ga',
    lang: 'de',
    statistics: true,
    advertising: false,
    signal: false,
    now,
    ...over,
  });
const asked = (value: string | null, over: Partial<Parameters<typeof decide>[0]> = {}) =>
  decide({ value, version: 1, tools: 'ga', signal: false, now, ...over });

describe('the stored answer', () => {
  it('holds version, tools, day, language and categories, and no identifier', () => {
    expect(answer()).toBe('1-ga.20270110.de.s1a0.g0');
    expect(parseAnswer(answer())).toMatchObject({ statistics: true, advertising: false });
  });

  it.each(['', 'yes', '1-ga.20270110.de.s1a0', `${answer()}x`, '1-ga.20271399.de.s1a1.g0'])(
    'is no answer when it reads %s',
    (value) => expect(parseAnswer(value)).toBeNull()
  );
});

describe('what a page does', () => {
  const none = { statistics: false, advertising: false };

  it('asks a new visitor and runs nothing', () => {
    expect(asked(null)).toEqual({ ask: true, ...none });
  });

  it('keeps a yes and a no', () => {
    expect(asked(answer())).toEqual({ ask: false, statistics: true, advertising: false });
    expect(asked(answer({ statistics: false }))).toEqual({ ask: false, ...none });
  });

  it('asks again for a tool the answer did not cover, not for one that went away', () => {
    expect(asked(answer(), { tools: 'gal' })).toEqual({ ask: true, ...none });
    expect(asked(answer(), { tools: 'g' }).ask).toBe(false);
  });

  it('asks again for a new text version', () => {
    expect(asked(answer(), { version: 2 })).toEqual({ ask: true, ...none });
  });

  it(`asks again after ${CONSENT_DAYS} days`, () => {
    const day = 86_400_000;
    const at = (days: number) => ({ now: new Date(now.getTime() + days * day) });
    expect(asked(answer(), at(CONSENT_DAYS - 1)).ask).toBe(false);
    expect(asked(answer(), at(CONSENT_DAYS + 1)).ask).toBe(true);
  });

  it('takes the browser signal as a no and does not ask', () => {
    expect(asked(null, { signal: true })).toEqual({ ask: false, ...none });
    expect(asked(answer(), { signal: true })).toEqual({ ask: false, ...none });
  });

  it('follows a yes that was given while the signal was on', () => {
    expect(asked(answer({ signal: true }), { signal: true }).statistics).toBe(true);
  });
});

describe('refusalSignal', () => {
  it('reads Global Privacy Control and Do Not Track', () => {
    expect(refusalSignal({ globalPrivacyControl: true })).toBe(true);
    expect(refusalSignal({ doNotTrack: '1' })).toBe(true);
    expect(refusalSignal({ doNotTrack: '0', globalPrivacyControl: false })).toBe(false);
    expect(refusalSignal({})).toBe(false);
  });
});

describe('pages without tools', () => {
  it.each([
    '/en/privacy-policy',
    '/de/cookie-policy',
    '/legal-information',
    '/en/terms-of-service/',
    '/de/cancel-contract',
    '/account/login',
    '/account',
    '/en/newsletter?confirmed=true',
    '/en/pricing?token=abc',
    '/en?embed=cli-ref',
    '/en/contact#email=a@b.example',
  ])('%s', (address) => {
    expect(isToolFreeAddress(new URL(address, 'https://site.invalid'))).toBe(true);
  });

  it.each([
    '/en',
    '/de/pricing?utm_source=x&ref=ANNA42',
    '/en/blog/privacy-policy-news',
    '/en/docs/accounts',
  ])('but not %s', (address) => {
    expect(isToolFreeAddress(new URL(address, 'https://site.invalid'))).toBe(false);
  });
});

describe('isToolCookie', () => {
  it('names the entries of the tools and none of the site', () => {
    for (const name of [
      'cfz_google-ads',
      'cfzs_x',
      'cf_consent',
      '_gcl_aw',
      '_ga',
      '_ga_ABC',
      '_fbp',
      'li_fat_id',
    ])
      expect(isToolCookie(name), name).toBe(true);
    for (const name of [
      'rediacc_consent',
      'rediacc_lang',
      'rdc_signed_in',
      'cf_clearance',
      '__cf_bm',
    ])
      expect(isToolCookie(name), name).toBe(false);
  });
});
