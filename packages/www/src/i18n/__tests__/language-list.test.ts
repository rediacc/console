import { fileURLToPath } from 'node:url';
import { KNOWN_LOCALES, localeStage, localesOn, SITE_LOCALES } from '@rediacc/locales';
import { build } from 'vite';
import { describe, expect, it } from 'vitest';
import {
  getHreflang,
  getLanguageFlag,
  getLanguageFromPath,
  getLanguageName,
  getLanguagePaths,
  getLocale,
  getPathWithoutLanguage,
  inLanguage,
  languageOfPage,
  SUPPORTED_LANGUAGES,
} from '../language-utils';

const hidden = KNOWN_LOCALES.filter((code) => localeStage(code, 'site') === 'hidden');

describe('the languages of the website', () => {
  it('shows every open language once and no hidden one', () => {
    expect(new Set(SUPPORTED_LANGUAGES)).toEqual(new Set(SITE_LOCALES));
    expect(SUPPORTED_LANGUAGES).toHaveLength(SITE_LOCALES.length);
    expect(getLanguagePaths().map((p) => p.params.lang)).toEqual([...SUPPORTED_LANGUAGES]);
    expect(hidden.filter((code) => (SITE_LOCALES as readonly string[]).includes(code))).toEqual([]);
    expect(hidden.length + SITE_LOCALES.length).toBe(KNOWN_LOCALES.length);
  });

  it('leads from the English address of a page of ours to the one in the language of the reader', () => {
    const page = 'https://www.rediacc.com/en/docs/legal-gdpr';
    expect(inLanguage(page, 'zh-Hant')).toBe('https://www.rediacc.com/zh-Hant/docs/legal-gdpr');
    expect(inLanguage(page, 'en')).toBe(page);
    const others = ['https://code.claude.com/docs/en/permissions', 'https://cms.law/en/int', ''];
    expect(others.map((url) => inLanguage(url, 'de'))).toEqual(others);
  });

  it('has the name, flag and tags of each', () => {
    for (const lang of SUPPORTED_LANGUAGES) {
      expect(getLanguageName(lang)).toBeTruthy();
      expect(getLanguageFlag(lang)).toBeTruthy();
      expect(getLocale(lang)).toMatch(/^[a-z]{2}_[A-Z]{2}$/);
      expect(new Intl.Locale(getHreflang(lang)).language).toBe(new Intl.Locale(lang).language);
    }
    expect([getHreflang('en'), getHreflang('zh'), getLocale('ar')]).toEqual([
      'en',
      'zh-CN',
      'ar_SA',
    ]);
  });

  it('keeps the order of the menu', () => {
    expect(
      SUPPORTED_LANGUAGES.filter((l) =>
        'de et en es fr it pt tr ar ru zh ja ko'.split(' ').includes(l)
      )
    ).toEqual('de et en es fr it pt tr ar ru zh ja ko'.split(' '));
  });

  it('reads the language of an address', () => {
    expect(getLanguageFromPath('/de/pricing')).toBe('de');
    expect(getLanguageFromPath('/de')).toBe('de');
    for (const code of hidden) expect(getLanguageFromPath(`/${code}/pricing`)).toBe('en');
  });

  it('reads the language of a page from the page, and from its address where the page names another one', () => {
    const page = (lang: string, pathname: string) =>
      languageOfPage({ documentElement: { lang }, location: { pathname } } as Document);
    expect(page('de', '/de/pricing')).toBe('de');
    // The error page is English at every address.
    expect(page('en', '/de/nothing-here')).toBe('en');
    // A translator of the browser writes its own language there.
    expect(page('xx', '/de/pricing')).toBe('de');
    expect(page('', '/')).toBe('en');
  });

  it('takes only a language off an address', () => {
    expect(getPathWithoutLanguage('/de/pricing')).toBe('/pricing');
    expect(getPathWithoutLanguage('/de')).toBe('/');
    expect(getPathWithoutLanguage('/docs/install')).toBe('/docs/install');
  });

  it('says for each surface which languages have its texts', () => {
    expect(localesOn('site')).toEqual(SITE_LOCALES);
    for (const lang of SITE_LOCALES) {
      expect(['open', 'english-for-now']).toContain(localeStage(lang, 'docs'));
      expect(localesOn('docs').includes(lang)).toBe(localeStage(lang, 'docs') === 'open');
    }
    expect(localeStage('xx', 'site')).toBe('hidden');
  });

  it('costs a visitor nothing for the hidden languages', async () => {
    const entry = fileURLToPath(new URL('../language-utils.ts', import.meta.url));
    const built = await build({
      configFile: false,
      logLevel: 'silent',
      build: { write: false, lib: { entry, formats: ['es'] } },
    });
    const [{ output }] = built as { output: { code?: string }[] }[];
    const script = output[0].code ?? '';
    expect(script).toContain('Deutsch');
    for (const code of hidden) expect(script).not.toMatch(new RegExp(`['"\`]${code}['"\`]`));
    expect(script).not.toContain('englishForNow');
    // The names, flags and tags of 13 languages took 3500; each further one may cost its own line and no more.
    expect(script.length).toBeLessThan(3500 + 160 * (SITE_LOCALES.length - 13));
  });
});
