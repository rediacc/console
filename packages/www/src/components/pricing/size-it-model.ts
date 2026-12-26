/**
 * The "Size it" block's model (size-it.ts SizeItModel), built on the server from the shared constants: what the free
 * account, Professional and Business hold per license, their prices, the slider stops and each audience's opening
 * counts. No limit or price is typed here; the round figures between the plan boundaries are the only literals.
 */
import { getPerLicenceDimensions, getPlanBaseLimits } from '@rediacc/shared/subscription/constants';
import { PLAN_LIMIT_TABLE } from '@rediacc/shared/subscription/plan-limit-table';
import { planPriceCents } from '../pricing-plans';
import { COLUMN_DEFS, freeProfessionalFacts, MACHINE_RULE } from './plan-table';
import {
  ceilingOf,
  type SizeItCounts,
  type SizeItField,
  type SizeItModel,
  type SizeItOffer,
} from './size-it';

/**
 * The counts each audience opens with (operator rulings 2026-12-21 and 2026-12-22): one person at the smallest
 * size, so the block shows all the Free account has room for (`you`), and a small team for `teams` (one Professional license). Presets, not plan
 * facts: the tests check they land inside each audience.
 */
export const SIZE_IT_DEFAULTS = {
  you: { machines: 1, people: 1, size: 1, apps: 1 },
  teams: { machines: 3, people: 5, size: 50, apps: 10 },
} as const;

/**
 * Slider stops between the plan boundaries: round figures that grow faster and faster, so most of a track is small
 * sizes and the largest prices sit in its last steps (operator request 2026-12-22).
 */
const STOPS_BETWEEN: Readonly<Record<SizeItField, readonly number[]>> = {
  machines: [1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 100],
  people: [1, 2, 3, 5, 10, 25, 50, 100, 250, 500],
  size: [1, 5, 10, 25, 50, 100, 250],
  apps: [1, 3, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000],
};

/** What a plan holds per license, from the constants. */
function offerOf(plan: SizeItOffer['plan']): SizeItOffer {
  const { code } = COLUMN_DEFS[plan];
  const base = getPlanBaseLimits(code, 'paid');
  const { max } = PLAN_LIMIT_TABLE[code].floatingLicences;
  if (max === null || base.maxRepositories === null) {
    throw new Error(`size-it: ${code} has no license or repository ceiling to size with`);
  }
  const paid = plan !== 'community';
  if (paid && !getPerLicenceDimensions(code, 'paid').includes('maxRepositories')) {
    throw new Error(`size-it: ${code} repositories no longer grow with its licenses`);
  }
  return {
    plan,
    maxLicenses: max,
    machinesPerLicense: paid ? MACHINE_RULE.perLicense : MACHINE_RULE.freeAccount,
    appsPerLicense: base.maxRepositories,
    people: base.maxUsers,
    size: base.maxRepositorySizeGb,
  };
}

/**
 * A field's stops: the round figures and every plan's ceiling, then one past the largest (the "over N" stop) unless
 * the largest plan has no limit, where the last round figure stands for "or more".
 */
function stopsFor(field: SizeItField, offers: readonly SizeItOffer[]): number[] {
  const ceilings = offers.map((offer) => ceilingOf(offer, field));
  const limits = ceilings.filter((n): n is number => n !== null);
  const top = Math.max(...limits);
  const stops =
    limits.length < ceilings.length
      ? [...STOPS_BETWEEN[field], ...limits]
      : [...STOPS_BETWEEN[field].filter((n) => n < top), ...limits, top + 1];
  return [...new Set(stops)].sort((a, b) => a - b);
}

export function sizeItModel(): SizeItModel {
  const offers = [offerOf('community'), offerOf('professional'), offerOf('business')];
  const price = (plan: 'professional' | 'business') => {
    const { code } = COLUMN_DEFS[plan];
    return {
      monthlyCents: planPriceCents(code, 'monthly'),
      annualCents: planPriceCents(code, 'annual'),
    };
  };
  const freePro = freeProfessionalFacts();
  return {
    offers,
    prices: { professional: price('professional'), business: price('business') },
    enterpriseCents: planPriceCents('ENTERPRISE', 'annual'),
    defaults: { you: { ...SIZE_IT_DEFAULTS.you }, teams: { ...SIZE_IT_DEFAULTS.teams } },
    stops: {
      machines: stopsFor('machines', offers),
      people: stopsFor('people', offers),
      size: stopsFor('size', offers),
      apps: stopsFor('apps', offers),
    },
    freePro: {
      machines: freePro.machines,
      people: freePro.specialUsers,
      size: getPlanBaseLimits('PROFESSIONAL', 'free-eligible').maxRepositorySizeGb,
      apps: freePro.repositories,
    },
    freeProEveryone: freePro.users,
  };
}

/**
 * The sizes whose result is longest, one for each number of price and license digits: the smallest size that needs that
 * many licenses, so every slider has room and the included line names them all. The page holds the result's height with
 * them before the script can measure.
 */
export function longestSizes(model: SizeItModel): SizeItCounts[] {
  const paid = model.offers.filter((offer) => model.prices[offer.plan]);
  const perLicense = paid[0].machinesPerLicense;
  const needing = (licenses: number, people: number): SizeItCounts => ({
    machines: (licenses - 1) * perLicense + 1,
    people,
    size: 1,
    apps: 1,
  });
  return [
    needing(1, 1),
    // One person more than everyone's free Professional holds: "for education and open source" is the longer text.
    needing(1, model.freeProEveryone + 1),
    needing(2, model.freeProEveryone + 1),
    ...paid.map((offer) => needing(offer.maxLicenses, 2)),
  ];
}
