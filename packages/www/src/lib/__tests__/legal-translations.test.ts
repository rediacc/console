import { LEGAL_TRANSLATIONS } from '@rediacc/shared/legal';
import { statedInForce } from '@rediacc/shared/locale/legal-translations';
import { describe, expect, it } from 'vitest';
import type { Language } from '../../i18n/types';
import { LANGUAGES } from '../../i18n/types';
import { createTranslator, legalLanguage } from '../../i18n/utils';
import { LEGAL_PAGES } from '../legal-pages';
import { legalTextId, legalTranslationInForce } from '../legal-translations';

const text = (page: string) => (lang: string) =>
  createTranslator(lang as Language).to(`pages.${page}` as never) as object | undefined;

describe('a legal page', () => {
  it('is on the list of legal texts, with every language that has it', () => {
    for (const page of LEGAL_PAGES) {
      const own = LANGUAGES.filter(
        (lang) => lang !== 'en' && legalLanguage(`pages.${page}`, lang) === lang
      );
      const listed = Object.keys(LEGAL_TRANSLATIONS[legalTextId(page)].languages);
      expect(new Set(listed), page).toEqual(new Set(own));
      expect(listed.length, page).toBeGreaterThanOrEqual(12);
    }
  });

  it('is translated exactly where the register says that it may be', async () => {
    for (const page of LEGAL_PAGES) {
      for (const lang of ['de', 'ja', 'pt']) {
        expect(await legalTranslationInForce(page, lang, text(page)), `${page} ${lang}`).toBe(
          statedInForce(LEGAL_TRANSLATIONS, legalTextId(page), lang)
        );
      }
    }
    expect(await legalTranslationInForce('termsOfService', 'en', text('termsOfService'))).toBe(
      true
    );
  });

  it('gives way to the English text after a change that nobody recorded, and not after one of the search words', async () => {
    const page = 'refundPolicy';
    const changed = (key: string) => (lang: string) => {
      const document = structuredClone(text(page)(lang)) as Record<string, object>;
      if (lang === 'en') document[key] = { title: 'Changed' };
      return document;
    };
    expect(await legalTranslationInForce(page, 'pt', changed('meta'))).toBe(true);
    expect(await legalTranslationInForce(page, 'pt', changed('hero'))).toBe(false);
  });
});
