import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { byCodeUnit, numbers } from '@rediacc/shared/subscription/prose-numbers';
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
