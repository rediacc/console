import { readFileSync } from 'node:fs';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { hasLegalBranch, LEGAL_BRANCHES, withEnglishLegal } from '../legal-branches';
import en from '../translations/en.json';
import { createTranslatorFrom } from '../translator';
import { createTranslator, legalLanguage } from '../utils';

const CATALOGS = 'packages/www/src/i18n/translations/{lang}.json';
const list = JSON.parse(
  readFileSync(new URL('../../../../../.ci/config/legal-texts.json', import.meta.url), 'utf8')
) as { texts: { file: string; at?: string; languages: string[] }[] };
const listed = list.texts.filter(({ file }) => file === CATALOGS);

describe('the legal texts of the catalogs', () => {
  it('are the ones of the list of legal texts', () => {
    const sorted = (paths: readonly string[]) => [...paths].sort((a, b) => a.localeCompare(b));
    expect(sorted(LEGAL_BRANCHES)).toEqual(
      sorted(listed.map(({ at }) => at!.replaceAll('/', '.')))
    );
  });

  it('are English in a language that has none, and the menu stays in the language', () => {
    const catalog = {
      navigation: { search: 'Szukaj' },
      legal: { onlyEnglish: 'Tylko po angielsku' },
      pages: { pricing: { title: 'Ceny' }, refundPolicy: { hero: { title: 'Zwroty' } } },
    };
    const filled = withEnglishLegal(catalog, en);
    const catalogs = { pl: filled } as unknown as Parameters<typeof createTranslatorFrom>[0];
    const { t } = createTranslatorFrom(catalogs, 'pl' as never, { strict: true });
    expect(t('pages.termsOfService.hero.title')).toBe(en.pages.termsOfService.hero.title);
    expect(t('consent.accept')).toBe(en.consent.accept);
    expect(t('legal.consent.webCheckbox')).toBe(en.legal.consent.webCheckbox);
    expect(t('legal.onlyEnglish')).toBe('Tylko po angielsku');
    expect(t('pages.refundPolicy.hero.title')).toBe('Zwroty');
    expect(t('navigation.search')).toBe('Szukaj');
    expect(catalog.pages).not.toHaveProperty('termsOfService');
  });

  it('leave a complete catalog as it is', () => {
    expect(withEnglishLegal(en, en)).toBe(en);
  });

  it.each(SITE_LOCALES)('name the language a page is really in: %s', (lang) => {
    for (const { at, languages } of listed) {
      const branch = at!.replaceAll('/', '.') as (typeof LEGAL_BRANCHES)[number];
      const own = lang === 'en' || languages.includes(lang);
      expect(legalLanguage(branch, lang), branch).toBe(own ? lang : 'en');
      if (!own)
        expect(createTranslator(lang).to(branch as never)).toEqual(
          createTranslator('en').to(branch as never)
        );
      expect(hasLegalBranch({}, branch)).toBe(false);
    }
  });
});
