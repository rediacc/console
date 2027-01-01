import { readFileSync } from 'node:fs';
import { PLAN_PRICING } from '@rediacc/shared/subscription/constants';
import { priceListOn } from '@rediacc/shared/subscription/price-lists';
import { describe, expect, it } from 'vitest';
import en from '../../../i18n/translations/en.json';
import { createTranslator } from '../../../i18n/utils';
import { dollarView, moneyFormatter, privatePrice, type VatView } from '../buyer';
import { type BuyerTexts, buyerNote, vatLabel, wirePlanPrices } from '../buyer-prices';
import { formattersFor, renderCell } from '../plan-table-render';
import { element, scopeOf, visitor } from './price-lists-test-kit';

const texts: BuyerTexts = {
  ...en.pages.pricing.ui.buyer,
  ...en.pages.pricing.ui.price,
  noteBusiness: en.pages.pricing.ui.taxDisclaimer,
};
const list = priceListOn('eur', new Date().toISOString());
const gross: VatView = { state: 'gross', pct: 25.5, eur: list, list };

describe('the words beside a price', () => {
  it('says whether VAT is in it', () => {
    expect(vatLabel({ state: 'net', list }, texts)).toBe(texts.priceNet);
    expect(vatLabel(gross, texts)).toBe('incl. 25.5% VAT');
    expect(vatLabel({ state: 'choose', list }, texts)).toBe('');
  });

  it('shows a business dollars and a private buyer euros with VAT', () => {
    const money = moneyFormatter('en');
    const month = PLAN_PRICING.PROFESSIONAL.monthlyPriceCents;
    expect(money(month, dollarView())).toBe(`$${month / 100}`);
    expect(money(month, gross)).toBe('€61.50');
    expect(money(month, { state: 'failed', list })).toBe('…');
  });
});

describe('the line under the prices', () => {
  it('names the rate, the country and when each plan ends, since both prices stand on the page', () => {
    const note = buyerNote(gross, 'FI', texts, 'en');
    expect(note).toContain('25.5% VAT. Country: Finland');
    for (const text of [texts.termMonthly, texts.termAnnual, texts.businessOnly]) {
      expect(note).toContain(text);
    }
  });

  it('gives a reason whenever there is no price', () => {
    const states = ['choose', 'outside', 'refused', 'failed'] as const;
    const notes = states.map((state) => buyerNote({ state, list }, null, texts, 'en'));
    expect(new Set(notes).size).toBe(states.length);
    for (const note of notes) expect(note).not.toBe('');
  });
});

describe('the price of a large-machine pass', () => {
  it('carries its amounts, so a private buyer can see the totals', () => {
    const { t } = createTranslator('en');
    const cell = renderCell(
      'passes',
      'professional',
      (key, params) => t(key, params),
      formattersFor('en')
    );
    const usd = cell.type === 'text' ? cell.lines.find((line) => line.usd)?.usd : undefined;
    expect(usd?.template).toContain('{0}');
    expect(usd?.amounts).toHaveLength(2);
  });
});

describe('the prices the choice rewrites', () => {
  const source = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  const table = source('../PricingPlanTable.astro');
  const wire = source('../buyer-prices.ts');

  it('are both prices of a paid column, through the attributes the table writes', () => {
    expect(table).toContain(
      '<span class="cf-price" data-base-monthly={plan.monthly} data-yearly={plan.annual}>'
    );
    expect(table).toContain('data-base-annual={plan.annual} data-template={yearlyTemplate}');
    expect(wire).toContain('.cf-price[data-base-monthly]');
    expect(wire).toContain('.cf-annual-note[data-base-annual][data-template]');
  });

  it('leave the tip beside a sentence alone: only the sentence itself is rewritten', () => {
    const cell = source('../PlanCell.astro');
    expect(cell).toMatch(/<span \{\.\.\.sentenceData\(line\.usd\)\}>\{line\.text\}<\/span>/);
  });

  it('stand under one choice: no second switch for VAT, and no rate of its own on the page', () => {
    const page = source('../../../pages/[lang]/pricing.astro');
    expect(page.match(/<PricingBuyerChoice/g)).toHaveLength(1);
    expect(page.indexOf('<PricingSizeIt')).toBeLessThan(page.indexOf('<PricingBuyerChoice'));
    expect(page.indexOf('<PricingBuyerChoice')).toBeLessThan(page.indexOf('<PricingPlanTable'));
    for (const text of [page, table, wire, source('../PricingSizeIt.astro')]) {
      expect(text).not.toMatch(/PricingVatToggle|vat-rates|pricing:vat/);
    }
  });
});

describe('the total of several licenses in "What you pay for"', () => {
  const [month, year] = [
    PLAN_PRICING.PROFESSIONAL.monthlyPriceCents / 100,
    PLAN_PRICING.PROFESSIONAL.annualPriceCents / 100,
  ];
  const page = () => {
    const parts = [
      element({ usdTemplate: '{0}', usdAmounts: String(month), usdTimes: '2' }),
      element({ usdTemplate: 'or {0}/yr', usdAmounts: String(year), usdTimes: '2' }),
    ];
    const { store } = visitor(null);
    wirePlanPrices(scopeOf({ '[data-usd-template]': parts }), store);
    return { store, shown: () => parts.map((part) => part.textContent) };
  };

  it('is the unit price times the licenses for a business', () => {
    expect(page().shown()).toEqual([
      `$${month * 2}`,
      `or $${(year * 2).toLocaleString('en-US')}/yr`,
    ]);
  });

  it('has the VAT of a private buyer, rounded once on the total like the quote', async () => {
    const { store, shown } = page();
    await store.choose({ buyer: 'consumer', country: 'FI' });
    // One license is 61.50 euros, so two rounded prices would be 123.00.
    expect(shown()).toEqual(['€122.99', 'or €1,229.90/yr']);
    const view = store.view();
    if (view.state !== 'gross') throw new Error(view.state);
    expect(privatePrice('PROFESSIONAL', 2, 'monthly', view)?.pricePerPeriodCents).toBe(12_299);
    expect(privatePrice('PROFESSIONAL', 2, 'annual', view)?.pricePerPeriodCents).toBe(122_990);
  });

  it('shows no figure while the price of the buyer is not known', async () => {
    const { store, shown } = page();
    await store.choose({ buyer: 'consumer', country: null });
    expect(shown()).toEqual(['…', 'or …/yr']);
  });
});
