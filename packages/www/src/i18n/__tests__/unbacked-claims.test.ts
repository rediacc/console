/**
 * Sentences the product does not back, which the site once said (2026-12-23): a guaranteed or 15-minute recovery, a
 * restore of every backup, a change saved the moment it happens, a hotline, and paid services sold as part of
 * Enterprise. No text may say them again, in any language: English is read by sentence (BANNED), the other languages by
 * the stems of `unbacked-claims.words.ts`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { localesOn } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import CONTROLS from './unbacked-claims.controls.json';
import { type Claim, promisesIn } from './unbacked-claims.words';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const catalog = (lang: string) => JSON.parse(read(`../translations/${lang}.json`)).pages;

function* stringsOf(node: unknown, where: string): Generator<{ where: string; text: string }> {
  if (typeof node === 'string') yield { where, text: node };
  else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) yield* stringsOf(value, `${where}.${key}`);
  }
}

/** The help pages of a language, and its posts where it has any. */
function* filesOf(lang: string): Generator<{ where: string; text: string }> {
  for (const dir of ['docs', 'blog']) {
    const folder = new URL(`../../content/${dir}/${lang}/`, import.meta.url);
    if (dir === 'blog' && !existsSync(folder)) continue;
    const files = readdirSync(folder, { encoding: 'utf8', recursive: true });
    for (const file of files.filter((name) => /\.mdx?$/.test(name))) {
      yield { where: `${dir}/${file}`, text: read(`../../content/${dir}/${lang}/${file}`) };
    }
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
const GUARANTEED =
  /garan|guaran|gwaranc|保証|保证|保證|보장|보증|гарант|гаранц|ضمان|مضمون|záruk|zaruč|jamstv|jamč|εγγύ|εγγυ|takuu|takaa|taattu|jamin|รับประกัน/i;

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
  ar: 'وهذا أفضل جهد، وليس ضمانًا.',
  bg: 'Това е на принципа „най-добри усилия“, а не гаранция.',
  cs: 'Jde o maximální snahu bez záruky.',
  el: 'Παρέχεται κατά το δυνατόν, δεν αποτελεί εγγύηση.',
  fi: 'Tämä toteutetaan parhaan kyvyn periaatteella, se ei ole takuu.',
  hr: 'To je najbolji mogući trud, a ne jamstvo.',
  hu: 'Erre a lehető legjobb tudásunk szerint törekszünk, de nem garancia.',
  id: 'Ini adalah upaya terbaik (best effort), bukan jaminan.',
  it: 'Lo facciamo al meglio delle possibilità, non è una garanzia.',
  pl: 'To działanie typu best effort, a nie gwarancja.',
  ro: 'Este pe baza celor mai bune eforturi, nu o garanție.',
  sk: 'Ide o maximálnu snahu, nie o záruku.',
  sl: 'Za to si prizadevamo po najboljših močeh, to ni jamstvo.',
  th: 'ทั้งนี้เป็นการดำเนินการอย่างเต็มความสามารถ ไม่ใช่การรับประกัน',
  'zh-Hant': '此目標僅盡力達成，並非保證。',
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

  const others = localesOn('docs').filter((lang) => lang !== 'en');

  it.each(others)('%s: the bad sentences are found, and the harmless ones are not', (lang) => {
    const controls = (CONTROLS as Record<string, Record<Claim, { bad: string[]; fine: string[] }>>)[
      lang
    ];
    if (!controls) throw new Error(`${lang} has no control sentences`);
    for (const [claim, { bad, fine }] of Object.entries(controls)) {
      expect(bad.length, claim).toBeGreaterThan(0);
      for (const text of bad) expect(promisesIn(lang, text), text).toContain(claim);
      expect(fine.length, claim).toBeGreaterThan(0);
      for (const text of fine) expect(promisesIn(lang, text), text).toEqual([]);
    }
  });

  it.each(others)('%s: no page, help page or post makes one of the five promises', (lang) => {
    for (const { where, text } of [...stringsOf(catalog(lang), 'pages'), ...filesOf(lang)]) {
      expect(promisesIn(lang, text), where).toEqual([]);
    }
  });

  it.each([...localesOn('docs')])('%s: the recovery, company and services texts follow', (lang) => {
    const pages = catalog(lang);
    const { disasterRecovery: recovery, pricing } = pages;
    const disclaimer = NOT_GUARANTEED[lang];
    if (!disclaimer) throw new Error(`${lang} has no entry in NOT_GUARANTEED`);
    expect(recovery.strategy.distribution[0]).toContain(disclaimer);
    expect(recovery.faq.items[2].answer).toContain(disclaimer);
    // A stem that does not know the word of a language would find nothing there.
    expect(disclaimer, `GUARANTEED knows no word of ${lang}`).toMatch(GUARANTEED);
    for (const { where, text } of stringsOf(recovery, 'disasterRecovery')) {
      expect(text.replace(disclaimer, ''), where).not.toMatch(GUARANTEED);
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
