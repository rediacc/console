import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  FREE_PROFESSIONAL_MACHINES_AT_ONCE,
  MONTHLY_MACHINES_PER_LICENSE,
  MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
} from '@rediacc/shared/subscription/constants';
import { byCodeUnit, numbers, numberValues } from '@rediacc/shared/subscription/prose-numbers';
import { describe, expect, it } from 'vitest';

// A locale's pricing tier facts (sizes, counts, percentages, trial length) must
// carry the same numbers as English. Prose is free to differ; digits are not.
const dir = fileURLToPath(new URL('../translations/', import.meta.url));
interface Pricing {
  technicalSummary: { values: Record<string, Record<string, string>> };
  ui: { price: { orYearlySave: string } };
  faq: { items: { answer: string }[] };
}
const load = (file: string) =>
  JSON.parse(readFileSync(`${dir}${file}`, 'utf8')) as { pages: { pricing: Pricing } };

const sorted = (items: string[]): string[] => [...items].sort(byCodeUnit);

const trialAnswers = (items: { answer: string }[]): string[] =>
  items.map((item) => item.answer).filter((answer) => numbers(answer).includes('14'));

const en = load('en.json').pages.pricing;
const locales = readdirSync(dir).filter((f) => /^[a-z]{2}\.json$/.test(f) && f !== 'en.json');

const facts: [string, string][] = [];
for (const [plan, values] of Object.entries(en.technicalSummary.values)) {
  for (const [metric, value] of Object.entries(values)) {
    facts.push([`technicalSummary.values.${plan}.${metric}`, value]);
  }
}
// Every paid column's yearly line ("or $550/yr (save 13%)"): a locale states the saving and the price through the same
// placeholders, so its figure is annualSavingsPercent's, never a typed number (checked below).
const YEARLY_LINE = 'ui.price.orYearlySave';
facts.push([YEARLY_LINE, en.ui.price.orYearlySave]);

const at = (root: unknown, path: string): string | undefined =>
  path
    .split('.')
    .reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], root) as
    | string
    | undefined;

describe('pricing numeric facts match English', () => {
  it('finds the tier values it guards', () => {
    expect(locales).toHaveLength(12);
    expect(facts.length).toBeGreaterThan(20);
  });

  it.each(locales)('%s', (file) => {
    const pricing = load(file).pages.pricing;
    const drift = facts
      .filter(
        ([path, english]) => numbers(at(pricing, path) ?? '').join() !== numbers(english).join()
      )
      .map(([path, english]) => `${path}: en "${english}" vs "${at(pricing, path)}"`);
    expect(drift).toEqual([]);
  });

  it.each(locales)("%s keeps the yearly line's {{price}} and {{percent}} placeholders", (file) => {
    const line = at(load(file).pages.pricing, YEARLY_LINE);
    // A locale the lead has not translated yet falls back to English at render time.
    if (line === undefined) return;
    expect(line).toContain('{{price}}');
    expect(line).toContain('{{percent}}');
  });

  it('English states the yearly saving through placeholders only', () => {
    expect(en.ui.price.orYearlySave).toContain('{{percent}}%');
    expect(numbers(en.ui.price.orYearlySave)).toEqual([]);
  });

  // A FAQ answer naming 14 days: since the card trial ended with Stripe (2026-12-14) English names 14 only for the free Professional capacity reaching its full machines (pricing 2026-12-17), so a locale with more such answers still names the retired trial and one with fewer misses the capacity sentence.
  // Items may be reordered, so answers are found by content, never by position.
  it.each(locales)('%s names 14 days in as many FAQ answers as English', (file) => {
    expect(trialAnswers(load(file).pages.pricing.faq.items)).toHaveLength(
      trialAnswers(en.faq.items).length
    );
  });

  it('the 14-day lookup ignores item order, finds nothing when no answer names 14, and English names no trial', () => {
    const items = [
      { answer: 'Plans start with a 14-day trial.' },
      { answer: 'Cancel any time.' },
      { answer: 'A 14-day window applies.' },
    ];
    expect(sorted(trialAnswers([...items].reverse()))).toEqual(sorted(trialAnswers(items)));
    expect(trialAnswers([{ answer: 'no trial length here' }])).toEqual([]);
    expect(trialAnswers(items)).toHaveLength(2);
    expect(trialAnswers(en.faq.items)).toHaveLength(1);
    expect(
      en.faq.items.filter((item: { answer: string }) => /\btrial\b/i.test(item.answer))
    ).toEqual([]);
  });
});

/**
 * The monthly machine rule in every language's FAQ and docs (operator rulings 2026-12-21): so many different machines a
 * month per license, and fewer per machine slot at no charge. The FAQ takes both figures as placeholders, whose values
 * plan-table-labels.test.ts holds to the constants; the docs type them, so their figures are compared here.
 */
describe('the monthly machine rule in every language', () => {
  const languages = ['en.json', ...locales].map((file) => file.slice(0, 2));
  const docsDir = fileURLToPath(new URL('../../content/docs/', import.meta.url));
  const doc = (language: string, page: string) =>
    readFileSync(`${docsDir}${language}/${page}`, 'utf8');
  const free = MONTHLY_MACHINES_PER_SLOT_NO_CHARGE;

  /** The paragraphs of a page that state the rule: each names the calendar month's zone and the per-license figure's date. */
  const rule = (text: string) =>
    text
      .split('\n')
      .filter((line) => /[(（]UTC[)）]/.test(line) && numberValues(line).includes(2027));

  /** The FAQ answers of a language that state the per-slot figure. */
  const slotAnswers = (language: string) =>
    load(`${language}.json`)
      .pages.pricing.faq.items.map((item) => item.answer)
      .filter((answer) => answer.includes('{{perSlot}}'));

  /** Each docs page that states the rule, with the machine figures its statement carries, in order of size. */
  const STATED: [page: string, figures: number[]][] = [
    ['subscription-licensing.md', [MONTHLY_MACHINES_PER_LICENSE, free]],
    [
      'subscription-licensing-slots.md',
      // Per license, per slot, then the Free plan, free Professional and free Professional while provisional.
      [MONTHLY_MACHINES_PER_LICENSE, free, free, free * FREE_PROFESSIONAL_MACHINES_AT_ONCE, free],
    ],
  ];

  /** The figures missing from a statement, or the retired figure of 2 per slot in it; empty when it is right. */
  function faults(line: string, figures: number[]): string[] {
    const left = numberValues(line);
    const out: string[] = [];
    for (const figure of figures) {
      const i = left.indexOf(figure);
      if (i === -1) out.push(`${figure} is missing`);
      else left.splice(i, 1);
    }
    if (left.includes(2)) out.push('2 is left');
    return out;
  }

  describe.each(languages)('%s', (language) => {
    it.each(STATED)('%s states the figures of the constants and no 2', (page, figures) => {
      const lines = rule(doc(language, page));
      expect(lines, `the statement on ${language}/${page}`).toHaveLength(1);
      expect(faults(lines[0], figures)).toEqual([]);
      // Control: the same statement at the retired figure of 2 per slot, in this language's own words, is refused.
      const retired = lines[0].replaceAll(/(?<!\d)3(?!\d)/g, '2');
      expect(faults(retired, figures)).toContain('2 is left');
    });

    it('the FAQ states both figures once, through the placeholders, and types none', () => {
      const answers = slotAnswers(language);
      expect(answers).toHaveLength(1);
      expect(answers[0]).toContain('{{perLicense}}');
      expect(numberValues(answers[0])).toEqual([]);
    });
  });
});
