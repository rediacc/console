/**
 * "Size it" totals (PLAN-pricing-audience-tabs.md PT1b): the yearly and monthly totals for a plan, licenses and VAT,
 * and the same totals the account worker's plan resolver returns for the calculator (split from size-it.test.ts).
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PLAN_PRICING } from '@rediacc/shared/subscription/constants';
import { describe, expect, it } from 'vitest';
import { sizeItModel } from '../plan-table';
import { sizeItPlan, sizeItTotals } from '../size-it';

const model = sizeItModel();
const plan = (machines: number, people: number) => sizeItPlan(model, { machines, people });

describe('the totals', () => {
  it('the teams default, Professional with 3 licenses: $159 a month, $1,650 a year, saves $258', () => {
    expect(sizeItTotals(model, 'professional', 3)).toEqual({
      licenses: 3,
      monthly: 159,
      yearly: 1650,
      saved: 258,
    });
  });

  it('Business, 12 licenses: $804 a month, $8,400 a year, saves $1,248', () => {
    expect(sizeItTotals(model, 'business', 12)).toEqual({
      licenses: 12,
      monthly: 804,
      yearly: 8400,
      saved: 1248,
    });
  });

  it('a free plan is zero and Enterprise is never priced', () => {
    expect(sizeItTotals(model, 'community', 1)).toEqual({
      licenses: 0,
      monthly: 0,
      yearly: 0,
      saved: 0,
    });
    expect(sizeItTotals(model, 'enterprise', 50)).toBeNull();
    expect(sizeItTotals(model, 'enterprise', 50, 19)).toBeNull();
  });

  it('with VAT every figure is the net one times (1 + rate), as the VAT toggle prices the table', () => {
    for (const [machines, people] of [
      [3, 4],
      [12, 8],
      [39, 39],
    ]) {
      const p = plan(machines, people);
      const net = sizeItTotals(model, p, machines);
      const gross = sizeItTotals(model, p, machines, 19);
      expect(gross?.monthly).toBeCloseTo((net?.monthly ?? 0) * 1.19, 6);
      expect(gross?.yearly).toBeCloseTo((net?.yearly ?? 0) * 1.19, 6);
      expect(gross?.saved).toBeCloseTo((net?.saved ?? 0) * 1.19, 6);
    }
    // One license with VAT is the table's per-license price with VAT (PricingVatToggle: base price times the factor).
    const one = sizeItTotals(model, 'professional', 1, 25.5);
    expect(one?.monthly).toBeCloseTo(
      (PLAN_PRICING.PROFESSIONAL.monthlyPriceCents / 100) * 1.255,
      6
    );
    expect(one?.yearly).toBeCloseTo((PLAN_PRICING.PROFESSIONAL.annualPriceCents / 100) * 1.255, 6);
  });
});

// The calculator prices through the account worker's plan resolver (POST /pricing/estimate), and its resolver is run for the same inputs: the totals must match it to the cent.
// private/account is a submodule every lane checks out, so a missing resolver fails here instead of skipping.
const resolverPath = fileURLToPath(
  new URL('../../../../../../private/account/src/pricing/plan-resolver.ts', import.meta.url)
);
describe('the totals equal the calculator (plan-resolver.ts)', () => {
  it('reads the checked-out resolver', () => {
    expect(
      existsSync(resolverPath),
      `private/account is not checked out: ${resolverPath} is missing`
    ).toBe(true);
  });

  // Two people: the no-account Free license (which the calculator offers to one person on a few machines) is out.
  const SIZES: [number, number][] = [
    [2, 2],
    [3, 4],
    [3, 5],
    [5, 25],
    [6, 6],
    [12, 8],
    [39, 100],
  ];

  it.each(SIZES)(
    '%i machines, %i people: same plan, monthly and yearly totals and saving',
    async (machines, people) => {
      const { resolvePlan } = await import(
        '../../../../../../private/account/src/pricing/plan-resolver'
      );
      const { toPublicCatalog } = await import(
        '../../../../../../private/account/src/pricing/public-catalog'
      );
      const { CATALOG } = await import(
        '../../../../../../private/account/src/pricing/catalog.default'
      );
      const catalog = toPublicCatalog(CATALOG);
      const resolve = (term: string) =>
        resolvePlan(
          {
            floatingLicences: machines,
            largestMachineCpus: 1,
            users: people,
            repositories: 0,
            eligibility: { kind: 'unspecified' },
            term,
          },
          catalog
        );
      const monthly = resolve('monthly');
      const yearly = resolve('y1');
      const p = plan(machines, people);
      expect(monthly.tier).toBe(p.toUpperCase());
      for (const vat of [0, 19]) {
        const totals = sizeItTotals(model, p, machines, vat);
        const factor = 1 + vat / 100;
        expect(totals?.licenses).toBe(monthly.floatingLicences);
        expect(Math.round((totals?.monthly ?? 0) * 100)).toBe(
          Math.round(monthly.price.pricePerPeriodCents * factor)
        );
        expect(Math.round((totals?.yearly ?? 0) * 100)).toBe(
          Math.round(yearly.price.pricePerPeriodCents * factor)
        );
        expect(Math.round((totals?.saved ?? 0) * 100)).toBe(
          Math.round(
            ((yearly.price.monthlyPerYearCents ?? 0) - yearly.price.pricePerPeriodCents) * factor
          )
        );
      }
    }
  );

  it('40 machines: the calculator lands on Enterprise too, which the bar never prices', async () => {
    const { resolvePlan } = await import(
      '../../../../../../private/account/src/pricing/plan-resolver'
    );
    const { toPublicCatalog } = await import(
      '../../../../../../private/account/src/pricing/public-catalog'
    );
    const { CATALOG } = await import(
      '../../../../../../private/account/src/pricing/catalog.default'
    );
    const r = resolvePlan(
      {
        floatingLicences: 40,
        largestMachineCpus: 1,
        users: 60,
        repositories: 0,
        eligibility: { kind: 'unspecified' },
        term: 'y1',
      },
      toPublicCatalog(CATALOG)
    );
    expect(r.tier).toBe('ENTERPRISE');
    expect(plan(40, 60)).toBe('enterprise');
  });
});
