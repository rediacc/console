import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// A locale's pricing tier facts (sizes, counts, percentages, trial length) must
// carry the same numbers as English. Prose is free to differ; digits are not.
const dir = fileURLToPath(new URL('../translations/', import.meta.url));
const load = (file: string): any => JSON.parse(readFileSync(`${dir}${file}`, 'utf8'));

const numbers = (text: string): string[] =>
  (text.replace(/(?<=\d)[,.  ](?=\d{3}\b)/g, '').match(/\d+(?:[.,]\d+)?/g) ?? []).sort();

const trialAnswers = (items: Array<{ answer: string }>): string[] =>
  items.map((item) => item.answer).filter((answer) => numbers(answer).includes('14'));

const en = load('en.json').pages.pricing;
const locales = readdirSync(dir).filter((f) => /^[a-z]{2}\.json$/.test(f) && f !== 'en.json');

const facts: Array<[string, string]> = [];
for (const [plan, values] of Object.entries<Record<string, string>>(en.technicalSummary.values)) {
  for (const [metric, value] of Object.entries(values)) {
    facts.push([`technicalSummary.values.${plan}.${metric}`, value]);
  }
}
facts.push(['ui.billingToggle.annualSavings', en.ui.billingToggle.annualSavings]);

const at = (root: any, path: string): string =>
  path.split('.').reduce((node, key) => node?.[key], root);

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

  // The trial length sits in one FAQ answer. A locale may reorder its items, so the answer is found by content, never by position.
  it.each(locales)('%s keeps the 14-day trial length in its FAQ', (file) => {
    expect(trialAnswers(load(file).pages.pricing.faq.items)).toHaveLength(
      trialAnswers(en.faq.items).length
    );
  });

  it('the trial lookup ignores item order and finds nothing when no answer names 14', () => {
    const items = en.faq.items;
    expect([...trialAnswers([...items].reverse())].sort()).toEqual([...trialAnswers(items)].sort());
    expect(trialAnswers([{ answer: 'no trial length here' }])).toEqual([]);
    expect(trialAnswers(items).length).toBeGreaterThan(0);
  });
});
