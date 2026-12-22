/**
 * The plan and the fewest licenses each "Size it" size lands on (operator decision 2026-12-22), read from the
 * constants: every plan boundary of the four sliders, the cheapest fit, and a price that never drops as one slider goes
 * up, whatever the others show.
 */
import {
  getPlanBaseLimits,
  MONTHLY_MACHINES_PER_LICENSE,
  MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
  PLAN_CAPS,
  PLAN_FLOATING_LICENCES,
  PLAN_LIMITS,
} from '@rediacc/shared/subscription/constants';
import { describe, expect, it } from 'vitest';
import { factFor } from '../plan-table-facts';
import {
  SIZE_IT_FIELDS,
  SIZE_IT_MAX,
  type SizeItCounts,
  type SizeItField,
  sizeItFit,
  sizeItTotals,
} from '../size-it';
import { SIZE_IT_DEFAULTS, sizeItModel } from '../size-it-model';

const model = sizeItModel();
const landsOn = (counts: Partial<SizeItCounts>) => {
  const { plan, licenses } = sizeItFit(model, { ...SIZE_IT_DEFAULTS.you, ...counts });
  return [plan, licenses];
};

/** A price to compare: Enterprise, which the page never prices, stands past every self-serve price. */
const priceOf = (counts: SizeItCounts, offers = model.offers) => {
  const { plan, licenses } = sizeItFit({ ...model, offers }, counts);
  const totals = sizeItTotals(model, plan, licenses);
  return totals
    ? [totals.monthly, totals.yearly]
    : [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
};

/** Every setting of the sliders other than `field`, on their stops. */
const vary = (all: SizeItCounts[], field: SizeItField) =>
  all.flatMap((counts) => model.stops[field].map((n) => ({ ...counts, [field]: n })));
const settings = (field: SizeItField): SizeItCounts[] =>
  SIZE_IT_FIELDS.filter((other) => other !== field).reduce(vary, [
    { machines: 1, people: 1, size: 10, apps: 1 },
  ]);
const dropped = (now: number[], before: number[]) => now[0] < before[0] || now[1] < before[1];
const drops = (field: SizeItField, others: SizeItCounts) => {
  const prices = model.stops[field].map((stop) => priceOf({ ...others, [field]: stop }));
  return prices.slice(1).some((now, i) => dropped(now, prices[i]));
};

/** Whether some plan costs less a month than the one the block picks (by the yearly price). */
const cheaperByMonth = (counts: SizeItCounts) =>
  model.offers.some((offer) => priceOf(counts, [offer])[0] < priceOf(counts)[0]);

describe('what each plan holds (from the constants)', () => {
  it('reads the monthly rule, the license ranges and the plan caps', () => {
    expect(model.offers).toEqual([
      {
        plan: 'community',
        maxLicenses: 1,
        machinesPerLicense: MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
        appsPerLicense: PLAN_CAPS.COMMUNITY.maxRepositories,
        people: PLAN_CAPS.COMMUNITY.maxUsers,
        size: PLAN_LIMITS.COMMUNITY.maxRepositorySizeGb,
      },
      {
        plan: 'professional',
        maxLicenses: PLAN_FLOATING_LICENCES.PROFESSIONAL.max,
        machinesPerLicense: MONTHLY_MACHINES_PER_LICENSE,
        appsPerLicense: PLAN_CAPS.PROFESSIONAL.maxRepositories,
        people: PLAN_CAPS.PROFESSIONAL.maxUsers,
        size: PLAN_LIMITS.PROFESSIONAL.maxRepositorySizeGb,
      },
      {
        plan: 'business',
        maxLicenses: PLAN_FLOATING_LICENCES.BUSINESS.max,
        machinesPerLicense: MONTHLY_MACHINES_PER_LICENSE,
        appsPerLicense: PLAN_CAPS.BUSINESS.maxRepositories,
        people: null,
        size: PLAN_LIMITS.BUSINESS.maxRepositorySizeGb,
      },
    ]);
  });

  it('the differentiators the result names hold: Business enforces SSO and has no user limit, Professional does not', () => {
    expect(factFor('ssoDirectory', 'business').kind).toBe('included');
    expect(factFor('ssoDirectory', 'professional').kind).not.toBe('included');
    expect(getPlanBaseLimits('BUSINESS', 'paid').maxUsers).toBeNull();
  });
});

describe('the plan and licenses at every boundary', () => {
  it('machines: 3 free, then a license for every 5, Professional to 25, Business to 195, then Enterprise', () => {
    expect(landsOn({ machines: 3 })).toEqual(['community', 0]);
    expect(landsOn({ machines: 4 })).toEqual(['professional', 1]);
    expect(landsOn({ machines: 5 })).toEqual(['professional', 1]);
    expect(landsOn({ machines: 6 })).toEqual(['professional', 2]);
    expect(landsOn({ machines: 12 })).toEqual(['professional', 3]);
    expect(landsOn({ machines: 25 })).toEqual(['professional', 5]);
    expect(landsOn({ machines: 26 })).toEqual(['business', 6]);
    expect(landsOn({ machines: 195 })).toEqual(['business', 39]);
    expect(landsOn({ machines: 196 })).toEqual(['enterprise', 0]);
    expect(landsOn({ machines: SIZE_IT_MAX })).toEqual(['enterprise', 0]);
  });

  it('people: 1 free, Professional to 25, Business at any number, never another license', () => {
    expect(landsOn({ people: 1 })).toEqual(['community', 0]);
    expect(landsOn({ people: 2 })).toEqual(['professional', 1]);
    expect(landsOn({ people: 25 })).toEqual(['professional', 1]);
    expect(landsOn({ people: 26 })).toEqual(['business', 1]);
    expect(landsOn({ people: 5000 })).toEqual(['business', 1]);
  });

  it('largest app: 10 GB free, Professional to 100, Business to 500, then Enterprise', () => {
    expect(landsOn({ size: 10 })).toEqual(['community', 0]);
    expect(landsOn({ size: 11 })).toEqual(['professional', 1]);
    expect(landsOn({ size: 100 })).toEqual(['professional', 1]);
    expect(landsOn({ size: 101 })).toEqual(['business', 1]);
    expect(landsOn({ size: 500 })).toEqual(['business', 1]);
    expect(landsOn({ size: 501 })).toEqual(['enterprise', 0]);
  });

  it('apps: 5 free, 100 on a Professional license, then Business licenses of 250, to 9,750', () => {
    expect(landsOn({ apps: 5 })).toEqual(['community', 0]);
    expect(landsOn({ apps: 6 })).toEqual(['professional', 1]);
    expect(landsOn({ apps: 100 })).toEqual(['professional', 1]);
    // One Business license costs less than two Professional ones.
    expect(landsOn({ apps: 101 })).toEqual(['business', 1]);
    expect(landsOn({ apps: 150 })).toEqual(['business', 1]);
    expect(landsOn({ apps: 250 })).toEqual(['business', 1]);
    expect(landsOn({ apps: 251 })).toEqual(['business', 2]);
    expect(landsOn({ apps: 9750 })).toEqual(['business', 39]);
    expect(landsOn({ apps: 9751 })).toEqual(['enterprise', 0]);
  });

  it('the larger of the machines and the apps sets the licenses, on the cheaper plan', () => {
    expect(landsOn({ machines: 12, apps: 300 })).toEqual(['professional', 3]);
    expect(landsOn({ machines: 12, apps: 301 })).toEqual(['business', 3]);
    // 5 Professional licenses cost less than 4 Business ones.
    expect(landsOn({ machines: 20, apps: 450 })).toEqual(['professional', 5]);
    expect(landsOn({ machines: 12, people: 30, size: 400, apps: 1000 })).toEqual(['business', 4]);
  });
});

describe('the price as a slider goes up', () => {
  it.each(SIZE_IT_FIELDS)(
    'never drops, monthly or yearly, on the %s slider at every setting of the others',
    (field) => {
      const all = settings(field);
      expect(all.length).toBeGreaterThan(1000);
      expect(all.filter((others) => drops(field, others))).toEqual([]);
    }
  );

  it('the cheapest plan is the same by the month and by the year', () => {
    const start = [{ machines: 1, people: 1, size: 10, apps: 1 }];
    expect(vary(vary(start, 'machines'), 'apps').filter(cheaperByMonth)).toEqual([]);
  });

  it('the first machine count past Professional is Business, between two stops', () => {
    // A link or a remembered 30 keeps its count and price; the slider itself goes from 25 to 50.
    expect(landsOn({ machines: 30 })).toEqual(['business', 6]);
    expect(landsOn({ machines: 50 })).toEqual(['business', 10]);
  });

  it('half of the steps of the machines and apps sliders cost less than a tenth of their last price', () => {
    for (const field of ['machines', 'apps'] as const) {
      const prices = model.stops[field]
        .map((n) => priceOf({ ...SIZE_IT_DEFAULTS.you, [field]: n })[0])
        .filter(Number.isFinite);
      const last = prices[prices.length - 1];
      expect(prices.filter((n) => n < last / 10).length, field).toBeGreaterThan(prices.length / 2);
    }
  });
});
