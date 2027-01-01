import { describe, expect, it } from 'vitest';
import { KNOWN_LANGUAGES } from '../../i18n/types.js';
import { EU_COUNTRIES } from '../../subscription/eu-vat.js';
import {
  choiceFromSearch,
  choiceToSearch,
  chosenAt,
  languagesOfCountry,
  languageToOffer,
  matchSameScript,
  mergeChoice,
  normalizePlace,
  resolveCurrency,
  resolvePlace,
  withChoice,
} from '../visitor-place.js';

/** The first languages, so that an opening changes no answer here. */
const SITE: readonly string[] = KNOWN_LANGUAGES.slice(0, 13);

/** A stand-in for the module of the price lists: every list inside the Union, the own one first. */
const openLists = (country: string | null): readonly string[] => {
  if (country === 'DE') return ['eur', 'usd', 'gbp', 'huf'];
  if (country === 'HU') return ['huf', 'eur', 'usd', 'gbp'];
  if (country === 'GB') return ['gbp', 'eur', 'usd'];
  return ['usd'];
};

describe('the location', () => {
  it('is unknown when the edge gives no answer', () => {
    for (const guess of [null, undefined, '', 'XX', 'T1', 'ZZ', 'EU', 'QQ', 'Germany']) {
      expect(resolvePlace({ guess })).toEqual({
        id: null,
        country: null,
        area: null,
        source: 'none',
      });
    }
  });

  it('is the guess until somebody chooses', () => {
    expect(resolvePlace({ guess: 'de' })).toMatchObject({ country: 'DE', source: 'guess' });
  });

  it('keeps a choice by hand against every new guess', () => {
    for (const guess of ['US', 'FR', null]) {
      expect(resolvePlace({ guess, chosen: { place: 'CH' } })).toMatchObject({
        country: 'CH',
        source: 'chosen',
      });
    }
  });

  it('is the billing country before a choice by hand', () => {
    expect(resolvePlace({ guess: 'US', chosen: { place: 'CH' }, billing: 'AT' })).toMatchObject({
      country: 'AT',
      source: 'billing',
    });
  });

  it('passes over a country that does not exist to the next answer', () => {
    expect(resolvePlace({ billing: ' ', chosen: { place: 'nowhere' }, guess: 'EE' })).toMatchObject(
      { country: 'EE', source: 'guess' }
    );
  });

  it('is unknown when the billing country cannot be read, whatever else is known', () => {
    expect(resolvePlace({ billing: 'ZZ', chosen: { place: 'DE' }, guess: 'EE' })).toEqual({
      id: null,
      country: null,
      area: null,
      source: 'none',
    });
  });

  it('reads a part of a country as the server writes it', () => {
    expect(resolvePlace({ billing: 'UA/crimea', chosen: { place: 'DE' } })).toEqual({
      id: 'UA-crimea',
      country: 'UA',
      area: 'crimea',
      source: 'billing',
    });
    expect(normalizePlace('US/ca')).toBe('US-ca');
    expect(normalizePlace('CA/')).toBeNull();
  });

  it('may name a part of a country, as the page on availability does', () => {
    expect(resolvePlace({ chosen: { place: 'ca-Quebec' } })).toEqual({
      id: 'CA-quebec',
      country: 'CA',
      area: 'quebec',
      source: 'chosen',
    });
    expect(normalizePlace('CA-que bec')).toBeNull();
  });

  it('reads the two country codes of the tax numbers that differ', () => {
    expect(normalizePlace('EL')).toBe('GR');
    expect(normalizePlace('UK')).toBe('GB');
  });
});

describe('the currency', () => {
  it('is the first list of the location', () => {
    expect(resolveCurrency('HU', null, openLists)).toEqual({
      currency: 'huf',
      open: ['huf', 'eur', 'usd', 'gbp'],
      source: 'place',
      notOpenHere: null,
    });
    expect(resolveCurrency(null, null, openLists).currency).toBe('usd');
  });

  it('chosen by hand stays when the location changes', () => {
    for (const country of ['DE', 'HU', 'GB']) {
      expect(resolveCurrency(country, { currency: 'GBP' }, openLists)).toMatchObject({
        currency: 'gbp',
        source: 'chosen',
      });
    }
  });

  it('gives way where its list is not open, and is named so that nobody deletes it', () => {
    const chosen = { currency: 'huf' };
    expect(resolveCurrency('US', chosen, openLists)).toEqual({
      currency: 'usd',
      open: ['usd'],
      source: 'place',
      notOpenHere: 'huf',
    });
    expect(chosen).toEqual({ currency: 'huf' });
    expect(resolveCurrency('DE', chosen, openLists).currency).toBe('huf');
  });

  it('is none while no list is open, and is spelled as the lists spell it', () => {
    expect(resolveCurrency('DE', { currency: 'eur' }, () => []).currency).toBeNull();
    expect(resolveCurrency('DE', { currency: 'huf' }, () => ['EUR', 'HUF'] as const).currency).toBe(
      'HUF'
    );
  });
});

describe('the languages of a country', () => {
  it('stand with the likeliest first where there are several', () => {
    expect(languagesOfCountry('CH')).toEqual(['de', 'fr', 'it']);
    expect(languagesOfCountry('BE')).toEqual(['nl', 'fr', 'de']);
    expect(languagesOfCountry('CA')).toEqual(['en', 'fr']);
    expect(languagesOfCountry('CA/quebec')).toEqual(['fr', 'en']);
  });

  it('are Traditional Chinese in Taiwan, Hong Kong and Macao', () => {
    expect(languagesOfCountry('TW')).toEqual(['zh-Hant']);
    expect(languagesOfCountry('HK')[0]).toBe('zh-Hant');
    expect(languagesOfCountry('MO')[0]).toBe('zh-Hant');
    expect(languagesOfCountry('CN')).toEqual(['zh']);
  });

  it('are none for an unknown country, and never none inside the Union', () => {
    expect(languagesOfCountry(null)).toEqual([]);
    expect(languagesOfCountry('XX')).toEqual([]);
    for (const country of EU_COUNTRIES) expect(languagesOfCountry(country)).not.toEqual([]);
  });

  it('are these in the Union, and in other countries with more than one', () => {
    const lists = Object.fromEntries(
      [...EU_COUNTRIES, 'CA', 'HK', 'IL', 'TW'].map((c) => [c, languagesOfCountry(c).join(' ')])
    );
    expect(lists).toEqual({
      ...{ AT: 'de', BE: 'nl fr de', BG: 'bg', HR: 'hr', CY: 'el tr', CZ: 'cs', DK: 'da' },
      ...{ EE: 'et', FI: 'fi sv', FR: 'fr', DE: 'de', GR: 'el', HU: 'hu', IE: 'en ga', IT: 'it' },
      ...{ LV: 'lv', LT: 'lt', LU: 'fr lb de', MT: 'mt en', NL: 'nl', PL: 'pl', PT: 'pt' },
      ...{ RO: 'ro', SK: 'sk', SI: 'sl', ES: 'es', SE: 'sv' },
      ...{ CA: 'en fr', HK: 'zh-Hant en', IL: 'he ar', TW: 'zh-Hant' },
    });
  });

  it('cover every country once', () => {
    const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
    // Named by Intl, and no country: unions, test codes, and islands counted with another country.
    const NO_COUNTRY = 'AC CP CQ DG EU EZ QO TA UN XA XB ZZ'.split(' ');
    const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    const missing = LETTERS.flatMap((a) => LETTERS.map((b) => a + b)).filter((code) => {
      // An old code names its successor and is no country of its own.
      const own = new Intl.Locale(`und-${code}`).region === code;
      return own && names.of(code) && !NO_COUNTRY.includes(code) && !normalizePlace(code);
    });
    expect(missing).toEqual([]);
  });

  it('cover the two parts of Spain that have a country row of their own', () => {
    for (const country of ['IC', 'EA']) expect(languagesOfCountry(country)).toEqual(['es']);
  });
});

describe('the question for the language', () => {
  const ask = { available: SITE, chosen: null };

  it('a Turkish reader in Germany gets Turkish words and the prices of Germany', () => {
    const browser = ['tr-TR', 'en'];
    expect(languageToOffer({ ...ask, page: 'en', browser, place: 'DE' })).toBe('tr');
    expect(languageToOffer({ ...ask, page: 'tr', browser, place: 'DE' })).toBeNull();
    expect(resolveCurrency('DE', null, openLists).currency).toBe('eur');
  });

  it('asks nothing after a choice by hand', () => {
    expect(
      languageToOffer({ ...ask, page: 'en', browser: ['tr'], place: 'TR', chosen: 'en' })
    ).toBeNull();
    // Another page than the chosen language, by a link of somebody else.
    expect(
      languageToOffer({ ...ask, page: 'de', browser: ['tr'], place: 'TR', chosen: 'en' })
    ).toBeNull();
  });

  it('follows the location only when the browser names no language of the website', () => {
    expect(languageToOffer({ ...ask, page: 'en', browser: ['en-US'], place: 'DE' })).toBeNull();
    expect(languageToOffer({ ...ask, page: 'en', browser: ['pl'], place: 'DE' })).toBe('de');
    expect(languageToOffer({ ...ask, page: 'en', browser: [], place: 'FR' })).toBe('fr');
  });

  it('never offers a second language of a place to somebody who named the first', () => {
    for (const [tag, place] of [
      ['he-IL', 'IL'],
      ['iw', 'IL'],
      ['el-GR', 'CY'],
      ['nl-BE', 'BE'],
      ['kk', 'KZ'],
      ['be', 'BY'],
    ]) {
      expect(languageToOffer({ ...ask, page: 'en', browser: [tag], place }), tag).toBeNull();
    }
    expect(languageToOffer({ ...ask, page: 'en', browser: ['he-IL', 'ar'], place: 'IL' })).toBe(
      'ar'
    );
  });

  it('offers only the first language of a place, and none while the website lacks it', () => {
    for (const place of ['BE', 'CY', 'IL']) {
      expect(languageToOffer({ ...ask, page: 'en', browser: [], place }), place).toBeNull();
    }
    const available = [...SITE, 'nl'];
    expect(languageToOffer({ ...ask, available, page: 'en', browser: [], place: 'BE' })).toBe('nl');
    expect(languageToOffer({ ...ask, page: 'de', browser: [], place: 'CA-quebec' })).toBe('fr');
    expect(languageToOffer({ ...ask, page: 'de', browser: [], place: 'CA' })).toBe('en');
  });

  it('is content with any language of the country', () => {
    for (const page of ['de', 'fr', 'it']) {
      expect(languageToOffer({ ...ask, page, browser: [], place: 'CH' })).toBeNull();
    }
    expect(languageToOffer({ ...ask, page: 'en', browser: [], place: 'CH' })).toBe('de');
  });

  it('asks nothing when neither names a language of the website', () => {
    expect(languageToOffer({ ...ask, page: 'en', browser: ['pl'], place: 'XX' })).toBeNull();
    expect(languageToOffer({ ...ask, page: 'en', browser: ['*', ''], place: null })).toBeNull();
  });

  it('never offers Simplified Chinese to a reader of Traditional Chinese', () => {
    expect(languageToOffer({ ...ask, page: 'en', browser: ['zh-TW'], place: 'TW' })).toBeNull();
    expect(matchSameScript('zh-TW', SITE)).toBeNull();
    expect(matchSameScript('zh-HK', [...SITE, 'zh-Hant'])).toBe('zh-Hant');
    expect(matchSameScript('zh-CN', [...SITE, 'zh-Hant'])).toBe('zh');
    expect(matchSameScript('pt-BR', SITE)).toBe('pt');
  });
});

describe('what a link carries', () => {
  it('carries a choice by hand to another domain and back', () => {
    const chosen = { place: 'CA-quebec', currency: 'cad' };
    const href = withChoice('https://eu.example.com/account/login?ref=ANNA42#top', chosen);
    expect(href).toBe(
      'https://eu.example.com/account/login?ref=ANNA42&place=CA-quebec&currency=cad#top'
    );
    expect(choiceFromSearch(new URL(href).search)).toEqual(chosen);
    expect(choiceFromSearch(choiceToSearch(chosen))).toEqual(chosen);
  });

  it('carries nothing without a choice, so a guess never travels', () => {
    expect(withChoice('/account?x=a%20b', {})).toBe('/account?x=a%20b');
    expect(withChoice('/account', null)).toBe('/account');
    expect(choiceToSearch({})).toBe('');
  });

  it('carries the choice of now, also on a link that has an older one', () => {
    expect(withChoice('/account?place=DE&currency=eur', { place: 'CH' })).toBe('/account?place=CH');
    expect(withChoice('/account?place=DE', { currency: 'gbp' })).toBe('/account?currency=gbp');
  });

  it('leaves alone what is no page', () => {
    for (const href of ['#top', 'mailto:a@example.com', '//example.com/a', 'account']) {
      expect(withChoice(href, { place: 'DE' })).toBe(href);
    }
  });

  it('drops what has not the shape', () => {
    expect(choiceFromSearch('?place=<b>&currency=euro')).toEqual({});
    expect(choiceFromSearch('?place=XX&currency=EUR')).toEqual({ currency: 'eur' });
  });

  it('leaves the field of the page on availability to that page', () => {
    expect(choiceFromSearch('?country=FR')).toEqual({});
  });

  it('carries when each part was chosen, and drops a time that is none', () => {
    const chosen = { place: 'CH', placeAt: 1_798_000_000, currency: 'gbp', currencyAt: 5 };
    const href = withChoice('/en/docs?a=1', chosen);
    expect(href).toBe('/en/docs?a=1&place=CH&placeAt=1798000000&currency=gbp&currencyAt=5');
    expect(choiceFromSearch(href.slice(href.indexOf('?')))).toEqual(chosen);
    expect(withChoice(href, null)).toBe('/en/docs?a=1');
    expect(choiceFromSearch('?place=CH&placeAt=soon&currencyAt=7')).toEqual({ place: 'CH' });
    expect(choiceFromSearch('?place=CH&placeAt=-7')).toEqual({ place: 'CH' });
  });

  it('gives a choice by hand its time', () => {
    const at = new Date('2026-12-24T00:00:00.900Z');
    expect(chosenAt({ place: 'CH' }, at)).toEqual({ place: 'CH', placeAt: 1_798_070_400 });
    expect(chosenAt({ currency: 'gbp' }, at)).toEqual({
      currency: 'gbp',
      currencyAt: 1_798_070_400,
    });
  });
});

describe('a choice that arrives beside a stored one', () => {
  const stored = { place: 'DE', placeAt: 100, currency: 'gbp', currencyAt: 300 };

  it('counts only where it is newer, part by part', () => {
    expect(mergeChoice(stored, { place: 'AT', placeAt: 200 })).toEqual({
      ...stored,
      ...{ place: 'AT', placeAt: 200 },
    });
    expect(mergeChoice(stored, { place: 'AT', placeAt: 99 })).toEqual(stored);
    expect(
      mergeChoice(stored, { place: 'AT', placeAt: 200, currency: 'eur', currencyAt: 200 })
    ).toEqual({ ...stored, place: 'AT', placeAt: 200 });
  });

  it('without a time only fills a part that is missing', () => {
    expect(mergeChoice(stored, { place: 'AT', currency: 'eur' })).toEqual(stored);
    expect(mergeChoice({ place: 'DE' }, { place: 'AT', currency: 'eur' })).toEqual({
      ...{ place: 'DE', currency: 'eur' },
    });
    expect(mergeChoice({ place: 'DE' }, { place: 'AT', placeAt: 1 })).toEqual({
      ...{ place: 'AT', placeAt: 1 },
    });
    expect(mergeChoice(stored, {})).toEqual(stored);
    expect(mergeChoice(null, { currency: 'eur' })).toEqual({ currency: 'eur' });
  });
});
