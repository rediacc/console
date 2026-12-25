/**
 * What the quote section says of an Enterprise price (operator decision 2026-12-23): the price per license first, the
 * year's list total last and only below 100 licenses, never a six-figure amount. Read from the real resolver's answers.
 */
import { readFileSync } from 'node:fs';
import { NON_ENGLISH_LOCALES } from '@rediacc/locales';
import { eurPriceOf, eurPricesOn } from '@rediacc/shared/subscription/eur-prices';
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../../../../../../private/account/src/pricing/catalog.default';
import {
  type PlanResolverInput,
  resolvePlan,
} from '../../../../../../private/account/src/pricing/plan-resolver';
import { toPublicCatalog } from '../../../../../../private/account/src/pricing/public-catalog';
import { enterprisePrice } from '../enterprise-price';
import {
  canStartOnBusiness,
  ENTERPRISE_PRICE_ON_REQUEST_FROM,
  pricedOnRequest,
} from '../quote-reasons';

const source = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const form = source('../PricingCalculator.astro');
const answer = (over: Partial<PlanResolverInput>) =>
  resolvePlan(
    {
      floatingLicences: 1,
      largestMachineCpus: 16,
      users: 20,
      repositories: 40,
      largestRepositoryGb: 10,
      eligibility: { kind: 'organization', staffUnder50: false },
      term: 'y1',
      ...over,
    },
    toPublicCatalog(CATALOG)
  );

describe('the Enterprise price in the quote section', () => {
  it('is shown from 40 to 99 licenses and on request from 100', () => {
    const at = (floatingLicences: number) => pricedOnRequest(answer({ floatingLicences }));
    expect([40, 60, 99].map(at)).toEqual([false, false, false]);
    expect([100, 120, 2000].map(at)).toEqual([true, true, true]);
    expect(ENTERPRISE_PRICE_ON_REQUEST_FROM).toBe(100);
  });

  it('one large app is on request at any count; Business never is', () => {
    expect(pricedOnRequest(answer({ largestRepositoryGb: 501 }))).toBe(true);
    expect(pricedOnRequest(answer({ floatingLicences: 39 }))).toBe(false);
  });

  it('no amount the section can show has six figures, for every machine count of an address', () => {
    for (let machines = 1; machines <= 9999; machines += 7) {
      const resolution = answer({
        floatingLicences: Math.ceil(machines / 5),
        machinesPerMonth: machines,
      });
      if (pricedOnRequest(resolution)) continue;
      const { price, estimate } = resolution;
      const shown = [price.pricePerPeriodCents / 100, estimate?.recurringAnnual ?? 0];
      expect(Math.max(...shown), `${machines} machines`).toBeLessThan(100_000);
    }
  });

  const { pages } = JSON.parse(source('../../../i18n/translations/en.json'));
  const { result } = pages.pricing.calculator;
  const texts = {
    ...result.enterprise,
    listPrice: '$900',
    vat: 'plus VAT where applicable',
  };
  const usd = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
  const says = (over: Partial<PlanResolverInput>) =>
    enterprisePrice(answer(over), texts, 5, {
      money: (n) => usd.format(n),
      count: (n) => n.toLocaleString('en-US'),
    });

  it('60 licenses: the rate for businesses, what it covers, and the total last', () => {
    expect(says({ floatingLicences: 60, machinesPerMonth: 300 })).toEqual({
      headline: '$900 per license a year',
      net: 'for businesses, without VAT',
      covers:
        '60 licenses cover up to 300 machines. At full use that is about $15 per machine a month.',
      year: 'List price for the year: about $54,000, plus VAT where applicable.',
    });
  });

  it('120 licenses and one large app: the list price per license stays, and there is no total', () => {
    const sizes = [{ floatingLicences: 120, machinesPerMonth: 600 }, { largestRepositoryGb: 501 }];
    for (const over of sizes) {
      expect(says(over)).toEqual({
        headline: '$900 per license a year',
        net: 'for businesses, without VAT',
        covers:
          'At this size the price is set in your offer. The list price starts at $900 per license a year, before volume discount.',
        year: '',
      });
    }
  });

  it('no line has a six-figure amount, for every machine count of an address', () => {
    for (let machines = 200; machines <= 9999; machines += 49) {
      const said = Object.values(
        says({ floatingLicences: Math.ceil(machines / 5), machinesPerMonth: machines })
      ).join(' ');
      expect(said, `${machines} machines`).not.toMatch(/\$\d{3},\d{3}/);
    }
  });

  it('asks the shared rule wherever a price could stand', () => {
    expect(form).toContain("if (price.state === 'custom') return renderEnterprise(resolution);");
    // The recap in the form, the small print and the block beside the price; the line after the quote.
    expect(form.match(/pricedOnRequest\(/g)).toHaveLength(3);
    expect(source('../quote-form.ts').match(/pricedOnRequest\(/g)).toHaveLength(1);
  });

  it('reads the currency of the answer, for the list price too', () => {
    expect(form).toContain('money: listMoney[currency],');
    expect(form).toContain('listPrice: enterpriseListPrice(currency)');
    // The list price in Europe that every page and paper names.
    expect(eurPriceOf(90_000, eurPricesOn('2026-12-23').usdPerEur)).toBe(84_200);
  });

  it('"You can start smaller" stands only where machines alone lead to Enterprise', () => {
    const start = (over: Partial<PlanResolverInput>) => {
      const { tier, reasons } = answer(over);
      return canStartOnBusiness(tier, reasons);
    };
    expect(start({ floatingLicences: 60, machinesPerMonth: 300 })).toBe(true);
    expect(start({ floatingLicences: 60, largestRepositoryGb: 501 })).toBe(false);
    expect(start({ largestMachineCpus: 96 })).toBe(false);
    expect(start({ floatingLicences: 5 })).toBe(false);
  });

  it('every language says it with the figures of the answer, none typed', () => {
    for (const lang of ['en', ...NON_ENGLISH_LOCALES]) {
      const { result } = JSON.parse(source(`../../../i18n/translations/${lang}.json`)).pages.pricing
        .calculator;
      for (const key of ['rate', 'covers', 'year', 'onRequest']) {
        const line: string = result.enterprise[key];
        expect(line, `${lang} ${key}`).toContain('{{price}}');
        expect(line.replace(/\{\{\w+\}\}/g, ''), `${lang} ${key}`).not.toMatch(/\d{2}/);
      }
    }
  });
});
