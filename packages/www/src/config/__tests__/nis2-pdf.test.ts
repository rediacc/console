/** Every language page of the NIS2 summary offers a file that exists; eighteen offered one that did not (2026-12-25). */
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../../i18n/types';
import { createTranslator } from '../../i18n/utils';
import { NIS2_PDF_LANGUAGES, nis2PdfName } from '../nis2-pdf';

const files = readdirSync(fileURLToPath(new URL('../../../public/assets', import.meta.url)));

describe('the file of the NIS2 summary', () => {
  it('exists for every language', () => {
    expect(LANGUAGES.length).toBeGreaterThan(20);
    for (const lang of LANGUAGES) expect(files).toContain(nis2PdfName(lang));
  });

  it('is the own one wherever there is one', () => {
    const own = files.flatMap((name) => /^nis2-directive-summary-(.+)\.pdf$/.exec(name)?.[1] ?? []);
    expect(new Set<string>(NIS2_PDF_LANGUAGES)).toEqual(new Set(own));
    expect(nis2PdfName('de')).toBe('nis2-directive-summary-de.pdf');
    expect(nis2PdfName('pl')).toBe('nis2-directive-summary-en.pdf');
  });

  // Eleven pages called a file in their own language an English summary (2026-12-25).
  const ENGLISH =
    /engl|engel|ingl|angl|angiel|angļ|angol|anglų|αγγλ|англ|нглийск|إنجليز|英文|英語|英语|영어|영문|อังกฤษ|inggris|ngiliz/iu;
  it.each(LANGUAGES)('is called English on the page in %s only when it is', (lang) => {
    const { t } = createTranslator(lang);
    const ns = 'pages.resourcesNis2Directive';
    const said = [
      ...[t(`${ns}.hero.title`), t(`${ns}.hero.subtitle`)],
      ...[t(`${ns}.faq.items.0.a`), t(`${ns}.hero.disclaimer`)],
    ].join(' ');
    expect(ENGLISH.test(said)).toBe(nis2PdfName(lang) === nis2PdfName('en'));
  });
});
