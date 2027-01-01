import { describe, expect, it } from 'vitest';
import {
  isSupportedCountry,
  SUPPORTED_COUNTRIES,
  SUPPORTED_COUNTRIES_SOURCE,
  SUPPORTED_TERRITORIES,
} from '../supported-countries.js';

const english = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const territories = Object.values(SUPPORTED_TERRITORIES).flat();

/** Codes the runtime can name that are no country or territory of ISO 3166-1 today. */
const NOT_ASSIGNED =
  'AC AN BU CP CQ CS CT DD DG DY EA EU EZ FQ FX HV IC JT MI NH NQ NT PC PU PZ QO QU RH SU TA TP UK UN VD WK XA XB XK YD YU ZR ZZ';

const assigned = (): string[] => {
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  const not = new Set(NOT_ASSIGNED.split(' '));
  return letters
    .flatMap((a) => letters.map((b) => a + b))
    .filter((code) => !not.has(code) && english.of(code) !== undefined);
};

describe('the countries of Rediacc AI', () => {
  it('names where the list comes from and when it was read', () => {
    const { url, effective, readOn } = SUPPORTED_COUNTRIES_SOURCE;
    expect(url).toBe('https://www.anthropic.com/legal/supported-regions');
    for (const day of [effective, readOn]) expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(readOn >= effective).toBe(true);
    // As many as the page listed on that day.
    expect(Object.keys(SUPPORTED_COUNTRIES)).toHaveLength(185);
  });

  it('gives every name the code of that country', () => {
    // The page and the runtime name some countries in other words, so the start of one longer word has to do.
    const words = (name: string) =>
      name
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .split(/[^a-z]+/)
        .filter((word) => word.length > 3)
        .map((word) => word.slice(0, 6));
    const odd = Object.entries(SUPPORTED_COUNTRIES)
      .filter(([code, name]) => {
        const known = words(english.of(code) ?? '');
        return !words(name).some((word) => known.includes(word));
      })
      .map(([code]) => code);
    expect(odd).toEqual([]);
  });

  it('refuses exactly these countries and territories', () => {
    expect(assigned().filter((code) => !isSupportedCountry(code))).toEqual(
      'AF AQ BV BY CK CN CU EH GS HK HM IO IR KP MM MO NU RU SY TF UM VE YE'.split(' ')
    );
  });

  it('puts each territory under a listed country, once', () => {
    for (const parent of Object.keys(SUPPORTED_TERRITORIES)) {
      expect(SUPPORTED_COUNTRIES[parent], parent).toBeDefined();
    }
    expect(new Set(territories).size).toBe(territories.length);
    for (const code of territories) expect(SUPPORTED_COUNTRIES[code], code).toBeUndefined();
  });

  it('knows a code in capitals only, and nothing that is not one', () => {
    for (const other of ['de', '', 'DEU', 'constructor', '__proto__']) {
      expect(isSupportedCountry(other), other).toBe(false);
    }
  });
});
