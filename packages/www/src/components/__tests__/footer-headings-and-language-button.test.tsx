import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getLanguageName, SUPPORTED_LANGUAGES } from '../../i18n/language-utils';
import { createTranslator } from '../../i18n/utils';
import Footer from '../Footer';
import LanguageMenu from '../LanguageMenu';
import NewsletterSignup from '../NewsletterSignup';

beforeAll(() => {
  vi.stubGlobal('__APP_VERSION__', '0.0.0-test');
});
afterAll(() => {
  vi.unstubAllGlobals();
});

describe.each(SUPPORTED_LANGUAGES)('the language button in %s', (lang) => {
  it('is named with the language it shows, and still says what it does', () => {
    const does = createTranslator(lang).t('navigation.selectLanguage');
    const html = renderToStaticMarkup(
      <LanguageMenu currentLang={lang} languages={SUPPORTED_LANGUAGES} ariaLabel={does} />
    );
    const name = /<button[^>]* aria-label="([^"]*)"/.exec(html)?.[1];
    const shown = /class="language-name">([^<]*)</.exec(html)?.[1];
    expect(shown).toBe(getLanguageName(lang));
    expect(name).toContain(shown);
    expect(name).toContain(does);
  });
});

describe('the footer headings', () => {
  it('are h2, which follows a heading of any level without a skip', () => {
    const html = renderToStaticMarkup(
      <Footer
        lang="en"
        newsletter={<NewsletterSignup lang="en" variant="footer" source="footer" />}
        placeMenu={null}
      />
    );
    const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => m[1]);
    expect(levels).toEqual(['2', '2', '2', '2']);
    // The three column titles still name their columns; the fourth is the newsletter's.
    const ids = [...html.matchAll(/<h2[^>]* id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toHaveLength(3);
    for (const id of ids)
      expect(html).toContain(`<nav class="footer-column" aria-labelledby="${id}"`);
  });
});

describe('the footer', () => {
  it('is no island: its links need no script, and its texts come from the full catalogs', () => {
    const layout = readFileSync(new URL('../../layouts/BaseLayout.astro', import.meta.url), 'utf8');
    const tag = /<Footer\b[^>]*>/.exec(layout)?.[0] ?? '';
    expect(tag).toContain('lang={currentLang}');
    expect(tag).not.toContain('client:');
  });
});

describe('the plan heading of the price calculator', () => {
  it('is not drawn or announced while it has no words', () => {
    const source = readFileSync(
      new URL('../pricing/PricingCalculator.astro', import.meta.url),
      'utf8'
    );
    expect(source).toMatch(/<h3 class="pc-tier" data-pc-tier><\/h3>/);
    expect(source).toMatch(/\.pc-tier:empty\s*\{\s*display:\s*none;/);
    // `:empty` misses a blank, so the script writes the heading once only, with the estimate's words.
    // Every use of the element, so a second write in any form (`+=`, `append()`) shows up here.
    expect(source.match(/\btierEl\b.*/g)).toEqual([
      "tierEl = $('[data-pc-tier]');",
      'tierEl.textContent = fill(labels.estimate, {',
    ]);
  });
});
