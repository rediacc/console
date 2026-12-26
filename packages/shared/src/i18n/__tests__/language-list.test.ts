import { describe, expect, it } from 'vitest';
import {
  getSupportedLanguage,
  isSupportedLanguage,
  KNOWN_LANGUAGES,
  LANGUAGE_NAMES,
  matchLanguage,
  SUPPORTED_LANGUAGES,
} from '../types.js';

/** The languages without the later ones, so that these answers do not change with an opening. */
const FIRST = KNOWN_LANGUAGES.slice(0, 13);
const WITH_TAIWAN = [...FIRST, 'zh-Hant'] as const;

/** The open languages by name, on purpose not taken from the list: the answers are compared with these words. */
const OPEN = (
  'en de es fr ja ar ru tr zh et ko pt it ' +
  'nl pl sv da fi cs sk sl hr hu ro bg el lv lt zh-Hant id th'
).split(' ');

describe('the list of languages', () => {
  it('offers no language outside the list of open ones, and English in its place', () => {
    // Today every known language is open, so the first thirteen stand for the open list.
    const later = KNOWN_LANGUAGES.slice(FIRST.length);
    expect(later).toHaveLength(18);
    for (const code of later) expect(matchLanguage(code, FIRST), code).toBeUndefined();
    expect([...SUPPORTED_LANGUAGES]).toEqual(OPEN);
    for (const code of OPEN) {
      expect(isSupportedLanguage(code), code).toBe(true);
      expect(getSupportedLanguage(code), code).toBe(code);
    }
    for (const code of ['no', 'tlh', 'xx-YY']) {
      expect(isSupportedLanguage(code), code).toBe(false);
      expect(getSupportedLanguage(code), code).toBe('en');
    }
    expect(KNOWN_LANGUAGES.slice(0, SUPPORTED_LANGUAGES.length)).toEqual([...SUPPORTED_LANGUAGES]);
    expect(KNOWN_LANGUAGES).toHaveLength(31);
  });

  it('names every open language and no hidden one', () => {
    expect(Object.keys(LANGUAGE_NAMES)).toEqual([...SUPPORTED_LANGUAGES]);
  });
});

describe('matchLanguage', () => {
  it.each([
    ['de', 'de'],
    ['de-AT', 'de'],
    ['DE_de', 'de'],
    ['de_DE.UTF-8', 'de'],
    ['sr_RS@latin', undefined],
    ['pt-BR', 'pt'],
    ['zh-CN', 'zh'],
    ['zh-Hans-TW', 'zh'],
    ['C', undefined],
    ['', undefined],
    [null, undefined],
  ])('reads %s as %s', (tag, expected) => {
    expect(matchLanguage(tag, FIRST)).toBe(expected);
  });

  it.each(['zh-Hant', 'zh-hant', 'zh_Hant', 'zh-Hant-TW', 'zh-Hant-HK'])(
    'never answers %s with the simplified text',
    (tag) => {
      expect(matchLanguage(tag, FIRST)).toBeUndefined();
      expect(matchLanguage(tag, WITH_TAIWAN)).toBe('zh-Hant');
      expect(getSupportedLanguage(tag)).toBe('zh-Hant');
    }
  );

  it('answers Norwegian in English and never in Danish', () => {
    for (const tag of ['nb-NO', 'nn', 'no']) {
      expect(matchLanguage(tag, KNOWN_LANGUAGES)).toBeUndefined();
      expect(getSupportedLanguage(tag)).toBe('en');
    }
  });

  it('gives Taiwan, Hong Kong and Macao the traditional text once it is open', () => {
    for (const tag of ['zh-TW', 'zh_HK.UTF-8', 'zh-MO']) {
      expect(matchLanguage(tag, FIRST)).toBe('zh');
      expect(matchLanguage(tag, WITH_TAIWAN)).toBe('zh-Hant');
    }
  });
});

describe('a whole Accept-Language header', () => {
  it.each([
    ['de,en;q=0.9', 'de'],
    ['de-DE,de;q=0.9,en;q=0.8', 'de'],
    ['pl,de;q=0.9,en;q=0.8', 'de'],
    ['en;q=0.5, fr', 'fr'],
    ['de;q=0,en', 'en'],
    ['*', undefined],
    [',;', undefined],
    ['zh-CN,zh;q=0.9', 'zh'],
    ['zh-Hant,en;q=0.8', 'en'],
    ['zh-Hant-TW,zh;q=0.9', undefined],
    ['zh-Hant-TW,zh-TW;q=0.9,zh;q=0.8,ja;q=0.7', 'ja'],
    ['zh-Hant,zh-CN;q=0.9', 'zh'],
  ])('reads %s as %s', (header, expected) => {
    expect(matchLanguage(header, FIRST)).toBe(expected);
  });

  it.each(['zh-TW,zh;q=0.9,en;q=0.8', 'zh-Hant,en;q=0.8', 'zh-HK,zh-TW;q=0.9,zh;q=0.8'])(
    'gives %s the traditional text once it is open',
    (header) => {
      expect(matchLanguage(header, WITH_TAIWAN)).toBe('zh-Hant');
    }
  );
});

describe('plural forms and dates of the known languages', () => {
  const forms = (tag: string) =>
    new Set(new Intl.PluralRules(tag).resolvedOptions().pluralCategories);

  it.each([
    ['pl', ['one', 'few', 'many', 'other']],
    ['sl', ['one', 'two', 'few', 'other']],
    ['lt', ['one', 'few', 'many', 'other']],
    ['ar', ['zero', 'one', 'two', 'few', 'many', 'other']],
    ['zh-Hant', ['other']],
  ])('%s has its own forms', (tag, expected) => {
    expect(forms(tag)).toEqual(new Set(expected));
  });

  it('writes dates in each of them without a fallback', () => {
    expect(Intl.DateTimeFormat.supportedLocalesOf([...KNOWN_LANGUAGES])).toEqual([
      ...KNOWN_LANGUAGES,
    ]);
  });
});
