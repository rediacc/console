/**
 * The one plan-limit table (PLAN-ui-findings-docs-proof.md Design 1, ruling R7).
 *
 * A read-only view composed from the source constants in ./constants.ts (`PLAN_LIMITS`, `PLAN_CAPS`,
 * `PLAN_PRICING`, `PLAN_FLOATING_LICENCES`, `PLAN_PER_LICENCE_DIMENSIONS`, `FREE_PROFESSIONAL_LIMITS`), one row per
 * plan. The account server's seeding and the docs tables read it from here; en.json keeps typed numbers that the
 * pricing gate (`check-pricing-consistency`) checks against this table, so a drifted number fails the gate.
 *
 * Machines: one machine per floating licence (PLAN-pricing-plan-model.md R7). A subscription's machine slots are its
 * own `maxActivations`, its floating-licence count; a new subscription is seeded at the bottom of its plan's range by
 * `getDefaultActivations`. FREE and COMMUNITY are one licence, one machine. Free Professional (PROFESSIONAL on the
 * 'free-eligible' basis) sells no licences: its subscription is seeded with FREE_PROFESSIONAL_MACHINES_AT_ONCE machines
 * active at once (`freeEligibleActivations`), and none of its dimensions scales with that.
 */
import {
  FREE_PROFESSIONAL_LIMITS,
  FREE_PROFESSIONAL_MACHINES,
  FREE_PROFESSIONAL_MACHINES_AT_ONCE,
  getPlanBaseLimits,
  isValidPlanCode,
  type PerLicenceDimension,
  PLAN_CAPS,
  PLAN_FLOATING_LICENCES,
  PLAN_LIMITS,
  PLAN_ORDER,
  PLAN_PER_LICENCE_DIMENSIONS,
  PLAN_PRICING,
  type PlanBaseLimits,
} from './constants.js';
import { machineLimitsOf } from './machine-rule.js';
import type { FloatingLicenceRange, PlanCaps, PlanCode, PlanPricing } from './types.js';

/** Machines one floating licence activates, on every plan (R7). */
export const MACHINES_PER_FLOATING_LICENCE = 1;

/** The floating-licence range of a plan without a self-serve range: one licence, one machine. */
const SINGLE_LICENCE: FloatingLicenceRange = { min: 1, max: 1 };

export interface PlanLimitRow {
  readonly code: PlanCode;
  /** Floating licences a subscription on this plan carries; `max: null` is open-ended (quoted). */
  readonly floatingLicences: Readonly<FloatingLicenceRange>;
  readonly machinesPerLicence: typeof MACHINES_PER_FLOATING_LICENCE;
  /** Machines covered at the two ends of the plan's license range (`max: null` is open-ended); null counts none. */
  readonly machines: Readonly<{ min: number; max: number | null }> | null;
  /** Machines free Professional covers; null on every plan that has no such basis. */
  readonly freeEligibleMachines: number | null;
  /** The `maxActivations` a new subscription on this plan is seeded with: the bottom of the range. */
  readonly defaultActivations: number;
  /** The dimensions that multiply by the floating-licence count on the 'paid' basis. */
  readonly perLicence: readonly PerLicenceDimension[];
  readonly limits: Readonly<(typeof PLAN_LIMITS)[PlanCode]>;
  readonly caps: Readonly<PlanCaps>;
  /** Price per floating licence. */
  readonly pricing: Readonly<PlanPricing>;
  /** The 'free-eligible' basis (free Professional); null on every plan that has none. */
  readonly freeEligible: Readonly<PlanBaseLimits> | null;
  /** The `maxActivations` (machines active at once) of the 'free-eligible' basis; null on every plan that has none. */
  readonly freeEligibleActivations: number | null;
}

function floatingLicencesOf(code: PlanCode): FloatingLicenceRange {
  return Object.hasOwn(PLAN_FLOATING_LICENCES, code)
    ? PLAN_FLOATING_LICENCES[code as keyof typeof PLAN_FLOATING_LICENCES]
    : SINGLE_LICENCE;
}

function machinesOf(code: PlanCode, range: FloatingLicenceRange): PlanLimitRow['machines'] {
  const at = (licenses: number) =>
    machineLimitsOf({ planCode: code, pricingBasis: 'paid', licenses })?.covered ?? null;
  const min = at(range.min);
  return min === null
    ? null
    : Object.freeze({ min, max: range.max === null ? null : at(range.max) });
}

function buildRow(code: PlanCode): PlanLimitRow {
  const range = floatingLicencesOf(code);
  const freeEligible =
    code === 'PROFESSIONAL'
      ? Object.freeze({ ...getPlanBaseLimits(code, 'free-eligible'), ...FREE_PROFESSIONAL_LIMITS })
      : null;
  return Object.freeze({
    code,
    floatingLicences: Object.freeze({ ...range }),
    machinesPerLicence: MACHINES_PER_FLOATING_LICENCE,
    machines: machinesOf(code, range),
    freeEligibleMachines: code === 'PROFESSIONAL' ? FREE_PROFESSIONAL_MACHINES : null,
    defaultActivations: range.min,
    perLicence: Object.freeze([...PLAN_PER_LICENCE_DIMENSIONS[code]]),
    limits: Object.freeze({ ...PLAN_LIMITS[code] }),
    caps: Object.freeze({ ...PLAN_CAPS[code] }),
    pricing: Object.freeze({ ...PLAN_PRICING[code] }),
    freeEligible,
    freeEligibleActivations: code === 'PROFESSIONAL' ? FREE_PROFESSIONAL_MACHINES_AT_ONCE : null,
  });
}

/** One row per plan, in PLAN_ORDER. */
export const PLAN_LIMIT_TABLE: Readonly<Record<PlanCode, PlanLimitRow>> = Object.freeze(
  Object.fromEntries(PLAN_ORDER.map((code) => [code, buildRow(code)])) as Record<
    PlanCode,
    PlanLimitRow
  >
);

/**
 * The `maxActivations` (floating licences, one machine each) a new or re-planned subscription is seeded with. An
 * unknown plan code resolves as COMMUNITY, as every other plan getter does.
 */
export function getDefaultActivations(planCode: string): number {
  const code: PlanCode = isValidPlanCode(planCode) ? planCode : 'COMMUNITY';
  return PLAN_LIMIT_TABLE[code].defaultActivations;
}
