/** Facts that one page once told differently from the others, or that grow old when they are typed (2026-12-24). */
import { readFileSync } from 'node:fs';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';

const pagesOf = (lang: string) =>
  JSON.parse(readFileSync(new URL(`../translations/${lang}.json`, import.meta.url), 'utf8')).pages;

describe.each([...SITE_LOCALES])('facts in %s', (lang) => {
  const pages = pagesOf(lang);

  it('the contact page promises an answer within 48 hours, as the form and the mail do', () => {
    expect(pages.contact.info.description).toContain('48');
    expect(pages.contact.info.description).not.toContain('24');
  });

  it('no typed number of languages', () => {
    expect(pages.company.values.items.global.description).not.toMatch(/\d/);
  });

  it('the days to identify a breach are those of the 2024 report on every page', () => {
    const [first] = pages.solutionPages.auditTrail.problem.statCallouts;
    expect(first.number).toBe(pages.solutionPages.aiPentesting.problem.statCallouts[0].number);
    expect(JSON.stringify(pages.solutionPages.auditTrail)).not.toContain('204');
    if (lang !== 'en') expect(first.number).not.toContain('days');
  });

  it('the split of the days stands in a figure of the report, so no quotation holds it', () => {
    const { auditTrail, aiPentesting } = pages.solutionPages;
    for (const { references } of [auditTrail, aiPentesting]) {
      const [{ text }] = references.items;
      // Each language with its own quotation marks.
      const quotes = [...text.matchAll(/[„”“"«»]([^„”“"«»]*)[”“"«»]/g)].map(([, quote]) => quote);
      expect(quotes.join(' ')).toContain('258');
      expect(quotes.join(' ')).not.toContain('194');
    }
  });

  it('the size tip names the plan of today', () => {
    const size = pages.pricing.technicalSummary.metrics.find(
      (metric: { key: string }) => metric.key === 'repoSize'
    );
    expect(size.tooltip).toContain('10');
    expect(size.tooltip).not.toMatch(/community|topluluk|kogukonna|コミュニティ/i);
  });
});

describe('English wording', () => {
  const text = JSON.stringify(pagesOf('en'));

  it.each([/tamper-?proof/i, /chmod\+x/, /care about personally/, /"Look: /])(
    'never says %s',
    (words) => {
      expect(text).not.toMatch(words);
    }
  );
});
