/**
 * The tier names are product names. They were machine-translated into common nouns (ja Business
 * as a "job", tr Enterprise as a "startup", fr Business and Enterprise collapsed into one word)
 * while every gate stayed green, because a translated value is a legitimate value to the
 * completeness, cross-locale and contamination gates. This pins the three names in every locale
 * of the one locale set, so a revert to a translated name fails here.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';

const dir = fileURLToPath(new URL('../translations/', import.meta.url));

const TIERS = {
  professional: 'Professional',
  business: 'Business',
} as const;

type Catalog = { pages: { pricing: { plans: Record<string, { name: string } | undefined> } } };

describe('pricing tier names', () => {
  it('covers every site locale, including the default', () => {
    expect(SITE_LOCALES.length).toBeGreaterThanOrEqual(13);
    expect(SITE_LOCALES).toContain('en');
  });

  for (const locale of SITE_LOCALES) {
    it(`${locale}: Professional and Business stay the English product names`, () => {
      const catalog = JSON.parse(fs.readFileSync(`${dir}${locale}.json`, 'utf8')) as Catalog;
      const got = Object.fromEntries(
        Object.keys(TIERS).map((id) => [id, catalog.pages.pricing.plans[id]?.name])
      );
      expect(got).toEqual(TIERS);
    });
  }

  // The third paid tier is "Enterprise", never "Custom" (operator decision 2026-12-16; shared
  // plan-display-name.ts). Locales give it a name of their own until the translation pass.
  it('names the third paid tier Enterprise in English and gives every locale a name for it', () => {
    for (const locale of SITE_LOCALES) {
      const catalog = JSON.parse(fs.readFileSync(`${dir}${locale}.json`, 'utf8')) as Catalog;
      const name = catalog.pages.pricing.plans.enterprise?.name;
      expect(name?.length ?? 0, locale).toBeGreaterThan(0);
      if (locale === 'en') expect(name).toBe('Enterprise');
    }
  });
});
