import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { formattersFor } from '../../components/pricing/plan-table-render';
import { moneyFormatter } from '../money';

const intl = (lang: string) =>
  new Intl.NumberFormat(lang === 'en' ? 'en-US' : lang, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });

describe('moneyFormatter', () => {
  it('leaves every left-to-right language exactly as Intl writes it', () => {
    const languages = SITE_LOCALES.filter((lang) => lang !== 'ar');
    expect(languages.length).toBe(SITE_LOCALES.length - 1);
    for (const lang of languages) {
      expect(moneyFormatter(lang)(5300), lang).toBe(intl(lang).format(5300));
    }
  });

  it('keeps an Arabic amount in one isolate, with its currency symbol whole', () => {
    const text = moneyFormatter('ar')(53);
    // Right-to-left isolate, Intl's own text, a left-to-right mark after the "$", end of the isolate.
    expect(text).toBe(`\u2067${intl('ar').format(53)}\u200e\u2069`);
    expect(text).toMatch(/53\u00a0US\$\u200e\u2069$/);
  });

  it('takes a vendor price in its own currency and with its cents', () => {
    const euro = { currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 4 };
    expect(moneyFormatter('de', euro)(0.06)).toBe('0,06\u00a0€');
    expect(moneyFormatter('ar', euro)(0.06)).toContain('€\u200e\u2069');
  });

  it('is the only currency formatter of the site', () => {
    const src = fileURLToPath(new URL('../../', import.meta.url));
    const own = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(
      (file) =>
        /\.(ts|tsx|astro)$/.test(file) &&
        !file.includes('__tests__') &&
        /style: *['"]currency['"]/.test(readFileSync(path.join(src, file), 'utf8'))
    );
    expect(own).toEqual([path.join('utils', 'money.ts')]);
    expect(formattersFor('ar').money(53)).toBe(moneyFormatter('ar')(53));
  });
});
