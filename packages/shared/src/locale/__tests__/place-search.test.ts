import { describe, expect, it } from 'vitest';
import { countryTerms, matchOptions } from '../place-search.js';

const nameIn = (code: string, language: string) =>
  new Intl.DisplayNames([language], { type: 'region', fallback: 'none' }).of(code);
const options = ['AT', 'CH', 'CI', 'CZ', 'GB', 'KR', 'NL', 'TR', 'UA', 'US'].map((code) => ({
  code,
  label: nameIn(code, 'en') ?? code,
  terms: countryTerms(code, nameIn),
}));
const best = (search: string) => matchOptions(options, search)[0]?.code;

describe('the search for a country', () => {
  it.each([
    ['holland', 'NL'],
    ['england', 'GB'],
    ['great britain', 'GB'],
    ['uk', 'GB'],
    ['usa', 'US'],
    ['czech republic', 'CZ'],
    ['ivory coast', 'CI'],
    ['turkey', 'TR'],
    ['korea', 'KR'],
  ])('knows the usual name "%s"', (search, code) => {
    expect(best(search)).toBe(code);
  });

  it.each(['Schweiz', 'suisse', 'svizzera'])(
    'finds a country in every language of its people: "%s"',
    (search) => {
      expect(best(search)).toBe('CH');
    }
  );

  it('finds nothing for nonsense, and everything without a search', () => {
    expect(matchOptions(options, 'qqq')).toEqual([]);
    expect(matchOptions(options, ' ')).toBe(options);
  });
});
