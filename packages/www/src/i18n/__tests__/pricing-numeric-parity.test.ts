import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { localesOn, NON_ENGLISH_LOCALES } from '@rediacc/locales';
import {
  FREE_ACCOUNT_MACHINES,
  FREE_PROFESSIONAL_MACHINES,
  FREE_PROFESSIONAL_PROVISIONAL_MACHINES,
  MACHINES_PER_LICENSE,
  NEW_MACHINE_FREE_DAYS,
  NEW_MACHINES_AT_ONCE_MAX,
} from '@rediacc/shared/subscription/constants';
import { byCodeUnit, numbers, numberValues } from '@rediacc/shared/subscription/prose-numbers';
import { describe, expect, it } from 'vitest';

// A locale's pricing tier facts (sizes, counts, percentages, trial length) must
// carry the same numbers as English. Prose is free to differ; digits are not.
const dir = fileURLToPath(new URL('../translations/', import.meta.url));
interface Pricing {
  plans: { enterprise: { description: string } };
  technicalSummary: {
    values: Record<string, Record<string, string>>;
    metrics: { key: string; tooltip: string }[];
  };
  ui: { price: { orYearlySave: string } };
  faq: { items: { answer: string }[] };
}
const load = (file: string) =>
  JSON.parse(readFileSync(`${dir}${file}`, 'utf8')) as { pages: { pricing: Pricing } };

const sorted = (items: string[]): string[] => [...items].sort(byCodeUnit);

const trialAnswers = (items: { answer: string }[]): string[] =>
  items.map((item) => item.answer).filter((answer) => numbers(answer).includes('14'));

// What 14 days may stand for: the full machines of free Professional, the invoice before a new month, the withdrawal of a private customer.
const FOURTEEN_DAYS = ['billing', 'cancel', 'programmes'] as const;
const idsWith14 = (items: { id?: string; answer: string }[]): string[] =>
  sorted(items.filter((item) => numbers(item.answer).includes('14')).map((item) => item.id ?? ''));

const en = load('en.json').pages.pricing;
const locales = NON_ENGLISH_LOCALES.map((lang) => `${lang}.json`);

const facts: [string, string][] = [];
for (const [plan, values] of Object.entries(en.technicalSummary.values)) {
  for (const [metric, value] of Object.entries(values)) {
    facts.push([`technicalSummary.values.${plan}.${metric}`, value]);
  }
}
// Every paid column's yearly line ("or $550/yr (2 months free)"): a locale states the free months and the price
// through the same placeholders, so its figure is FREE_MONTHS_A_YEAR, never a typed number (checked below).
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
    expect(locales.length).toBeGreaterThanOrEqual(12);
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

  it.each(locales)(
    "%s keeps the yearly line's {{price}} and {{freeMonths}} placeholders",
    (file) => {
      const line = at(load(file).pages.pricing, YEARLY_LINE);
      // A locale the lead has not translated yet falls back to English at render time.
      if (line === undefined) return;
      expect(line).toContain('{{price}}');
      expect(line).toContain('{{freeMonths}}');
    }
  );

  it('English states the free months through placeholders only', () => {
    expect(en.ui.price.orYearlySave).toContain('{{freeMonths}} months free');
    expect(numbers(en.ui.price.orYearlySave)).toEqual([]);
  });

  // A FAQ answer naming 14 days: since the card trial ended with Stripe (2026-12-14) English names 14 only in the answers of FOURTEEN_DAYS, so a locale with another one still names the retired trial and one with fewer misses a term.
  // Items may be reordered, so answers are found by content, never by position.
  it.each(locales)('%s names 14 days in the same FAQ answers as English', (file) => {
    expect(idsWith14(load(file).pages.pricing.faq.items)).toEqual(FOURTEEN_DAYS);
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
    expect(idsWith14(en.faq.items)).toEqual(FOURTEEN_DAYS);
    expect(
      en.faq.items.filter((item: { answer: string }) => /\btrial\b/i.test(item.answer))
    ).toEqual([]);
  });
});

/**
 * The machine rule in every language (PLAN-license-machines.md): the pricing page takes the figures as placeholders,
 * whose values plan-table-labels.test.ts holds to the constants; the docs page types them, so they are compared here.
 */
describe('the machine rule in every language', () => {
  const languages = localesOn('docs');
  const docsDir = fileURLToPath(new URL('../../content/docs/', import.meta.url));
  const page = (language: string) =>
    readFileSync(`${docsDir}${language}/subscription-licensing-slots.md`, 'utf8');
  const answers = (language: string) =>
    load(`${language}.json`).pages.pricing.faq.items.map((item) => item.answer);

  /** The plan table of the docs page: the figures of the free account's and free Professional's rows. */
  const rows = (text: string) =>
    text
      .split('\n')
      .filter((line) => line.startsWith('| ') && !line.includes('---'))
      .map(numberValues);

  it.each(languages)('%s: the docs page states the figures of the constants', (language) => {
    const text = page(language);
    const all = numberValues(text);
    for (const figure of [MACHINES_PER_LICENSE, NEW_MACHINE_FREE_DAYS, NEW_MACHINES_AT_ONCE_MAX]) {
      expect(all, `${figure}`).toContain(figure);
    }
    expect(rows(text)).toContainEqual([FREE_ACCOUNT_MACHINES, FREE_ACCOUNT_MACHINES]);
    // Free Professional: "3 (1 until the approval is complete) | 3 (1)".
    const row = new RegExp(
      `\\| ${FREE_PROFESSIONAL_MACHINES} ?[(（]${FREE_PROFESSIONAL_PROVISIONAL_MACHINES}[)）] \\|$`,
      'm'
    );
    expect(text).toMatch(row);
    // The retired rule named its start date.
    expect(all).not.toContain(2027);
  });

  it.each(languages)('%s: the pricing page types none of them', (language) => {
    const stated = answers(language).filter((answer) => answer.includes('{{newDays}}'));
    expect(stated).toHaveLength(1);
    for (const token of ['{{perLicense}}', '{{newMax}}', '{{returnDays}}']) {
      expect(stated[0]).toContain(token);
    }
    expect(numberValues(stated[0])).toEqual([]);
  });

  it.each(languages)(
    '%s: the two texts no page fills type the figure of the constant',
    (language) => {
      const { plans, technicalSummary } = load(`${language}.json`).pages.pricing;
      const licenses = technicalSummary.metrics.find((metric) => metric.key === 'floatingLicenses');
      expect(numberValues(plans.enterprise.description)).toContain(MACHINES_PER_LICENSE);
      expect(numberValues(licenses?.tooltip ?? '')).toContain(MACHINES_PER_LICENSE);
    }
  );
});
