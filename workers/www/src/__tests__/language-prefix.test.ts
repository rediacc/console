import { describe, expect, it } from 'vitest';
import { KNOWN_LOCALES, SITE_LOCALES } from '../../../../packages/locales/index.js';
import { detectLanguage, normalizePath } from '../index';

describe('the language of an address', () => {
  it('finds each open language', () => {
    for (const lang of SITE_LOCALES) {
      expect(detectLanguage(`/${lang}/docs/x`)).toEqual({ lang, pathWithoutLang: '/docs/x' });
      expect(detectLanguage(`/${lang}`)).toEqual({ lang, pathWithoutLang: '/' });
    }
  });

  // `zh-Hant` is the first code with a capital letter. Its pages stand under that spelling, so an address in lower case
  // would lead to a page that is not there, and from there back here, for ever.
  it('keeps the spelling of each language, and mends another one', () => {
    for (const lang of KNOWN_LOCALES) {
      expect(normalizePath(`/${lang}/docs/x`)).toEqual({ path: `/${lang}/docs/x`, changed: false });
      expect(normalizePath(`/${lang}`)).toEqual({ path: `/${lang}`, changed: false });
      expect(normalizePath(`/${lang.toLowerCase()}/Docs/X/`).path).toBe(`/${lang}/docs/x`);
    }
    // The search of the website asks for a file of its language.
    for (const lang of KNOWN_LOCALES) {
      expect(normalizePath(`/search-index-${lang}.json`).changed).toBe(false);
    }
    expect(normalizePath('/zh-hantwerk/x').path).toBe('/zh-hantwerk/x');
  });

  it('treats a hidden language as no language', () => {
    for (const code of KNOWN_LOCALES) {
      if ((SITE_LOCALES as readonly string[]).includes(code)) continue;
      expect(detectLanguage(`/${code}/docs/x`).lang).toBeNull();
    }
  });
});
