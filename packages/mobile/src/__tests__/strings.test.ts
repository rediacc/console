import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { pickLocale, STRING_KEYS, STRINGS } from '../strings.js';

const siteLocales = (
  JSON.parse(readFileSync(join(__dirname, '../../../locales/site-locales.json'), 'utf8')) as {
    siteLocales: string[];
  }
).siteLocales;

describe('bundled strings', () => {
  it('cover exactly the site locales, every key non-empty', () => {
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect(Object.keys(STRINGS).sort(byName)).toEqual([...siteLocales].sort(byName));
    for (const [locale, table] of Object.entries(STRINGS)) {
      for (const key of STRING_KEYS) expect(table[key], `${locale}.${key}`).toMatch(/\S/);
    }
  });
  it('keep the example URL in every explanation', () => {
    for (const table of Object.values(STRINGS))
      expect(table.explain).toContain('https://rediacc.example.com');
  });
  it('pick the base language and fall back to English', () => {
    expect(pickLocale(['de-AT', 'en'])).toBe('de');
    expect(pickLocale(['pt-BR'])).toBe('pt');
    expect(pickLocale(['xx'])).toBe('en');
    expect(pickLocale(['constructor'])).toBe('en');
  });
  it('never answers Traditional Chinese with the simplified text', () => {
    const first = Object.keys(STRINGS).filter((code) => code !== 'zh-Hant');
    expect(pickLocale(['zh-Hant-TW', 'zh'], first)).toBe('en');
    expect(pickLocale(['zh-CN'])).toBe('zh');
    const later = [...first, 'zh-Hant'];
    for (const tag of ['zh-Hant-TW', 'zh-TW'])
      expect(pickLocale([tag, 'zh'], later)).toBe('zh-Hant');
  });
});
