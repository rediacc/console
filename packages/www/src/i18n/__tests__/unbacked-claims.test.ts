/**
 * Sentences the product does not back, which the site once said (2026-12-23): a guaranteed or 15-minute recovery, a
 * restore of every backup, a change saved the moment it happens, a hotline, and paid services sold as part of
 * Enterprise. No English text may say them again. In the other languages only a guarantee, one time span and a few
 * keys are looked at.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { localesOn } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const catalog = (lang: string) => JSON.parse(read(`../translations/${lang}.json`)).pages;

function* stringsOf(node: unknown, where: string): Generator<{ where: string; text: string }> {
  if (typeof node === 'string') yield { where, text: node };
  else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) yield* stringsOf(value, `${where}.${key}`);
  }
}

const BANNED = [
  /back online in \d+ seconds/i,
  /guarantee[sd]? a \d+-hour|guaranteed \d+-hour|\d+ hours? \(guaranteed\)/i,
  /15(?:-| to )60 min/i,
  /every change is saved/i,
  /(?:sample restore|testing) on every backup/i,
  /guaranteed response/i,
  /emergency hotline/i,
  /\$5,600 per minute/,
  /IBM Security, 2023/,
  /includes [^.]*24\/7/i,
  /\d+ TB of data is synchronized/i,
  /continuous replication for|\(continuous\)/i,
  /100% (?:success|migration|of guided)/i,
] as const;
const unbacked = (text: string) => BANNED.filter((pattern) => pattern.test(text)).map(String);

/** "Guaranteed" in the site's languages, by stem. */
const GUARANTEED = /garant|guarant|保証|보장|гарант|مضمون|保证/i;

/** The one sentence that may name a guarantee: it says that the recovery target is none. */
const NOT_GUARANTEED: Record<string, string> = {
  da: 'Det er efter bedste evne, ikke en garanti.',
  de: 'Das geschieht nach bestem Bemühen und ist keine Garantie.',
  en: 'This is best effort, not a guarantee.',
  es: 'Es con el máximo esfuerzo, sin garantía.',
  et: 'See on parim võimalik pingutus, mitte garantii.',
  fr: "Nous faisons de notre mieux, ce n'est pas une garantie.",
  ja: 'これはベストエフォートであり、保証ではありません。',
  ko: '이는 최선의 노력이며 보장은 아니에요.',
  lt: 'Dedame visas pastangas, bet tai nėra garantija.',
  lv: 'Mēs darām, cik labi iespējams, taču tā nav garantija.',
  nl: 'Dit is op basis van best effort, geen garantie.',
  pt: 'É prestado com o melhor esforço possível, não é uma garantia.',
  ru: 'Это принцип максимальных усилий, а не гарантия.',
  sv: 'Det sker efter bästa förmåga och är ingen garanti.',
  tr: 'Bu en iyi çaba esasıyla yapılır, garanti değildir.',
  zh: '这是尽力而为，并非保证。',
};

describe('claims the product does not back', () => {
  it('control: the old sentences are caught', () => {
    for (const old of [
      'We get you back online in 60 seconds.',
      'Recovery Program guarantees a 4-hour recovery.',
      'That window runs from 15 to 60 min.',
      'We run a sample restore on every backup, so it is proven.',
      'it includes dedicated server space, a custom recovery promise, and 24/7/365 support',
    ]) {
      expect(unbacked(old), old).not.toEqual([]);
    }
  });

  it('no English page says one', () => {
    for (const { where, text } of stringsOf(catalog('en'), 'pages')) {
      expect(unbacked(text), where).toEqual([]);
    }
  });

  it('no English docs page or post says one', () => {
    for (const dir of ['docs', 'blog']) {
      const files = readdirSync(new URL(`../../content/${dir}/en/`, import.meta.url), {
        encoding: 'utf8',
        recursive: true,
      }).filter((file) => file.endsWith('.md'));
      expect(files.length, dir).toBeGreaterThan(5);
      for (const file of files) {
        expect(unbacked(read(`../../content/${dir}/en/${file}`)), `${dir}/${file}`).toEqual([]);
      }
    }
  });

  it.each([...localesOn('docs')])('%s: the recovery, company and services texts follow', (lang) => {
    const pages = catalog(lang);
    const { disasterRecovery: recovery, pricing } = pages;
    const disclaimer = NOT_GUARANTEED[lang];
    if (disclaimer) {
      expect(recovery.strategy.distribution[0]).toContain(disclaimer);
      expect(recovery.faq.items[2].answer).toContain(disclaimer);
    }
    for (const { where, text } of stringsOf(recovery, 'disasterRecovery')) {
      expect(disclaimer ? text.replace(disclaimer, '') : text, where).not.toMatch(GUARANTEED);
      expect(text, where).not.toMatch(/15.{1,6}60/);
    }
    expect(pages.company.mission.description).not.toContain('60');
    const { benefits } = pricing.professionalServices;
    expect(JSON.stringify(benefits)).not.toMatch(/5[.,]600/);
    expect(JSON.stringify(benefits)).not.toMatch(GUARANTEED);
    expect(benefits.statistics).toHaveLength(1);
    expect(benefits.statistics[0]).toContain('2024');
    expect(pages.professionalServices.meta.description).not.toMatch(/100|\b2\b/);
    const faq = pricing.faq.items.find((item: { id: string }) => item.id === 'enterprise').answer;
    expect(faq).not.toMatch(/24\/7\/365|7\/24\/365/);
    const docs = read(`../../content/docs/${lang}/dynamic-resource-scaling.md`);
    expect(docs).not.toMatch(/100 ?(?:TB|To|ТБ|تيرابايت)[^\n]*9/);
  });
});
