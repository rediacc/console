/**
 * "Size it" totals (PLAN-pricing-audience-tabs.md PT1b): the yearly and monthly totals for a plan, licenses and VAT,
 * and the same totals the account worker's plan resolver returns for the calculator (split from size-it.test.ts).
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  MONTHLY_MACHINES_PER_LICENSE,
  PLAN_LIMITS,
  PLAN_PRICING,
} from '@rediacc/shared/subscription/constants';
import { describe, expect, it } from 'vitest';
import type { PlanResolverInput } from '../../../../../../private/account/src/pricing/plan-resolver';
import { quotedForAppSize } from '../quote-reasons';
import {
  mayBeFree,
  quotedForSize,
  SIZE_IT_FIELDS,
  type SizeItCounts,
  sizeItFit,
  sizeItPlan,
  sizeItTotals,
} from '../size-it';
import { SIZE_IT_DEFAULTS, sizeItModel } from '../size-it-model';

const model = sizeItModel();
/** Each of the sizes at each of a slider's values. */
const vary = (sizes: SizeItCounts[], field: keyof SizeItCounts, values: readonly number[]) =>
  sizes.flatMap((counts) => values.map((n) => ({ ...counts, [field]: n })));

/** Every size on every stop. */
const everySize = () =>
  SIZE_IT_FIELDS.reduce(
    (sizes, field) => vary(sizes, field, model.stops[field]),
    [{ ...SIZE_IT_DEFAULTS.you } as SizeItCounts]
  );

describe('the totals', () => {
  it('the teams default, Professional with 1 license: $53 a month, $550 a year, saves $86', () => {
    expect(sizeItFit(model, SIZE_IT_DEFAULTS.teams)).toEqual({ plan: 'professional', licenses: 1 });
    expect(sizeItTotals(model, 'professional', 1)).toEqual({
      licenses: 1,
      monthly: 53,
      yearly: 550,
      saved: 86,
    });
  });

  it('Professional, 3 licenses (12 machines): $159 a month, $1,650 a year, saves $258', () => {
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
    for (const [p, licenses] of [
      ['professional', 1],
      ['professional', 5],
      ['business', 39],
    ] as const) {
      const net = sizeItTotals(model, p, licenses);
      const gross = sizeItTotals(model, p, licenses, 19);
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

  /** The estimate the quote form asks for from the block's four counts (PricingCalculator.astro readInput). */
  const estimator = async () => {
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
    return (
      counts: SizeItCounts,
      term: string,
      eligibility: PlanResolverInput['eligibility'] = { kind: 'unspecified' }
    ) =>
      resolvePlan(
        {
          floatingLicences: Math.ceil(counts.machines / MONTHLY_MACHINES_PER_LICENSE),
          machinesPerMonth: counts.machines,
          largestMachineCpus: 1,
          users: counts.people,
          repositories: counts.apps,
          // As the form's "Under 10 GB" answer: an app under the free account's limit asks for that limit.
          largestRepositoryGb: Math.max(counts.size, PLAN_LIMITS.COMMUNITY.maxRepositorySizeGb),
          eligibility,
          term,
        },
        catalog
      );
  };

  it('the quote form sends those counts', () => {
    const form = readFileSync(
      fileURLToPath(new URL('../PricingCalculator.astro', import.meta.url)),
      'utf8'
    );
    expect(form).toContain('floatingLicences: Math.ceil(f.machines / labels.machinesPerLicense),');
    expect(form).toContain('machinesPerMonth: f.machines,');
    expect(form).toContain('return askedSizeGb(blockSize, labels.sizes.under10);');
    expect(form).toContain('const SIZES = { under10: 10,');
    expect(PLAN_LIMITS.COMMUNITY.maxRepositorySizeGb).toBe(10);
    expect(form).toContain('machinesPerLicense: MONTHLY_RULE.perLicense,');
  });

  it('every size the four sliders can show: same plan, licenses, monthly and yearly totals and saving', async () => {
    const resolve = await estimator();
    /** What the block and the quote form each say of a size, as one comparable line. */
    const block = (counts: SizeItCounts) => {
      const { plan, licenses } = sizeItFit(model, counts);
      const t = sizeItTotals(model, plan, licenses);
      // Enterprise is quoted: the block names no license count and no price for it.
      return t ? [plan, licenses, t.monthly * 100, t.yearly * 100, t.saved * 100] : [plan];
    };
    const form = (counts: SizeItCounts) => {
      const { tier, price, floatingLicences } = resolve(counts, 'y1');
      const monthly = resolve(counts, 'monthly');
      const plan = monthly.tier === tier ? tier.toLowerCase() : `${tier}/${monthly.tier}`;
      if (tier === 'ENTERPRISE') return [plan];
      const yearly = price.pricePerPeriodCents;
      const saved = (price.monthlyPerYearCents ?? 0) - yearly;
      const licenses = price.state === 'free' ? 0 : floatingLicences;
      return [plan, licenses, monthly.price.pricePerPeriodCents, yearly, saved];
    };
    const sizes = everySize();
    expect(sizes.length).toBe(13 * 14 * 10 * 9);
    const wrong = sizes.filter((counts) => String(block(counts)) !== String(form(counts)));
    expect(wrong.slice(0, 5)).toEqual([]);
  }, 60_000);

  /** The same estimate for someone who answered the form's eligibility question. */
  const answered = async () => {
    const resolve = await estimator();
    const small = {
      kind: 'organization',
      government: false,
      staffUnder50: true,
      revenuePlusFundingUnder500k: true,
    } as const;
    const isFree = (counts: SizeItCounts, eligibility: PlanResolverInput['eligibility']) =>
      resolve(counts, 'y1', eligibility).pricingBasis === 'free-eligible';
    return (counts: SizeItCounts) => {
      if (isFree(counts, small)) return 'everyone';
      return isFree(counts, { kind: 'education' }) ? 'special' : null;
    };
  };

  it('"$0" names whom the form would give free Professional at every size', async () => {
    const freeFor = await answered();
    const wrong = everySize().filter(
      (counts) => mayBeFree(model, sizeItPlan(model, counts), counts) !== freeFor(counts)
    );
    expect(wrong.slice(0, 5)).toEqual([]);
  }, 60_000);

  it('the form names one large app as the reason for a quote exactly where the block does', async () => {
    const resolve = await estimator();
    const wrong = everySize().filter((counts) => {
      const { tier, reasons } = resolve(counts, 'y1');
      return quotedForAppSize(tier, reasons) !== quotedForSize(model, counts);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
    const large = resolve({ machines: 1, people: 1, size: 501, apps: 1 }, 'y1');
    // The resolver itself still prices the Enterprise minimum there, so the form shows no price.
    expect([large.tier, large.floatingLicences]).toEqual(['ENTERPRISE', 40]);
  }, 60_000);
});
