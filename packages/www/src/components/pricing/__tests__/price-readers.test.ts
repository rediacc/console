/** No page names a price list by itself: every reader asks the module, the structured data and the recovery cards included. */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serviceAmount } from '@rediacc/shared/subscription/price-lists';
import { describe, expect, it } from 'vitest';
import { planOffers } from '../price-offers';
import { list } from './price-lists-test-kit';

const YEAR = { price: 550, billingDuration: 'P1Y' };

describe('the offers in the structured data', () => {
  it('are the two lists of today, each with its countries', () => {
    const [usd, eur, ...more] = planOffers(YEAR);
    expect(more).toEqual([]);
    expect(usd).toMatchObject({ price: 550, priceCurrency: 'USD' });
    expect(eur).toMatchObject({
      price: list('eur').plans.PROFESSIONAL.annualCents / 100,
      priceCurrency: 'EUR',
    });
    expect(usd.region).toEqual({ ineligibleRegion: eur.region.eligibleRegion });
    expect(eur.region.eligibleRegion).toContain('GB');
  });
});

describe('a reader of a price', () => {
  /** What only `pricing-plans.ts` and the module may name: the dollar list, a list by its currency, an amount with its sign. */
  const NAMES_A_LIST =
    /PLAN_PRICING\b|subscription\/eur-(?:prices|services)'|[cC]urrency: '[A-Za-z]{3}'|priceListOn\('|\$\$\{/;
  const ALLOWED: Readonly<Record<string, string>> = {
    'components/pricing-plans.ts': 'the one place that reads the dollar list',
    'components/pricing/buyer.ts': 'picks the list of the visitor from the module',
    'components/solution-pages/cost-presets.ts':
      'examples of what a problem costs, no price of ours',
    'components/solution-pages/roi-compute.ts': 'every figure of that calculator is in dollars',
    'components/StructuredData.astro': 'the free start of the software, zero in dollars',
    'utils/money.ts': 'the default of the formatter',
    'pages/[lang]/disaster-recovery.astro':
      'the dollar prices of work by hand, which the script puts into the list',
    'data/market/types.ts': 'the currencies of other companies',
    'data/market/prices.ts': 'what other companies ask, in their own currency',
  };
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
  const named = (files: Record<string, string>) =>
    Object.keys(files).filter((path) => NAMES_A_LIST.test(code(files[path])) && !(path in ALLOWED));

  it('that names a list by itself is found', () => {
    for (const planted of [
      "import { eurPriceOf } from '@rediacc/shared/subscription/eur-prices';",
      "const money = moneyFormatter(lang, { currency: 'GBP' });",
      'const price = PLAN_PRICING.BUSINESS.monthlyPriceCents;',
      'const usd = (cents) => `$${cents / 100}`;',
    ]) {
      expect(named({ 'components/Planted.astro': planted }), planted).toHaveLength(1);
    }
  });

  it('asks the module everywhere', () => {
    const files = Object.fromEntries(
      readdirSync(root, { recursive: true, encoding: 'utf8' })
        .filter((path) => /\.(?:astro|tsx?|mjs)$/.test(path) && !path.includes('__tests__'))
        .map((path) => [path, readFileSync(`${root}${path}`, 'utf8')])
    );
    expect(Object.keys(files).length).toBeGreaterThan(200);
    expect(named(files)).toEqual([]);
    for (const path of Object.keys(ALLOWED)) expect(files[path], path).toMatch(NAMES_A_LIST);
  });
});

describe('the disaster recovery cards', () => {
  const read = (path: string) =>
    readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), 'utf8');

  it('follow the price list of the location, and stay in dollars without a script', () => {
    const page = read('pages/[lang]/disaster-recovery.astro');
    expect(page).toMatch(/<section id="plans"[^>]*\sdata-list-prices\s[^>]*data-lang=\{lang\}/);
    expect(page).toContain('data-usd-template={t(');
    const card = read('components/CfPricingCard.astro');
    expect(card.match(/\{\.\.\.inLists\(/g)).toHaveLength(2);
    expect(card).toContain("'data-usd-service': ''");
  });

  it('cost 1,200 and 3,700 euros a month, and 12,240 and 37,740 a year: 15 percent off, not the ten months of a plan', () => {
    const year = Math.round(((1_299 * 12 * 0.85) / 1_299) * 10) / 10;
    const euros = [1_299, 3_999].map((usd) => serviceAmount(usd, list('eur')));
    expect(euros).toEqual([1_200, 3_700]);
    expect(euros.map((amount) => Math.round(amount * year))).toEqual([12_240, 37_740]);
  });

  it('cost a clean amount for a year in forint too', () => {
    const [monthly, annual] = [1_299, Math.round(1_299 * 12 * 0.85)];
    const times = Math.round((annual / monthly) * 10) / 10;
    expect(times).toBe(10.2);
    expect(serviceAmount(monthly, list('huf')) * times).toBe(4_590_000);
    expect(read('components/CfPricingCard.astro')).toContain(
      'Math.round((plan.annual / plan.monthly) * 10) / 10'
    );
  });
});
