/**
 * Subscription Constants
 *
 * Single source of truth for plan resources and features.
 * All components (account-server, renet, CLI) should use these values.
 */

import { PLAN_DISPLAY_NAMES } from './plan-display-name.js';
import {
  type BillingPeriod,
  type FeatureFlags,
  type FloatingLicenceRange,
  type PlanCaps,
  type PlanCode,
  type PlanMetadata,
  type PlanPricing,
  type PricingBasis,
} from './types.js';

export * from './constants-retention.js';

/**
 * Resource limits by plan.
 * This is the canonical source of truth for all plan limits.
 *
 * `maxRepoLicenseIssuancesPerMonth` is a per-machine setup cap: each repo
 * license issuance licenses exactly one machine (1 issuance = 1 Floating
 * license). Paid-tier display copy renders these with a "+" suffix (e.g.
 * "2,000+") to signal room to grow / contact for more.
 */
export const PLAN_LIMITS: Record<
  PlanCode,
  {
    maxRepositorySizeGb: number;
    maxRepoLicenseIssuancesPerMonth: number;
    /**
     * Default backup-storage quota in PHYSICAL unique stored bytes (what R2
     * bills; dedup benefit passes to the user). Nullable per-subscription
     * override + usage-adjustment live on the subscription row; this is only the
     * plan default. Deliberately NOT edge-doubled (see the account server's
     * `getLimitsForEnvironment`): stored bytes are a real recurring bill, not a
     * marketing knob. On-prem transport rides the signed delegation cert.
     */
    storageQuotaBytes: number;
    /**
     * Forensic-capture quota in bytes (raw batches and day files together).
     * A quarter of `storageQuotaBytes` for the plans that ship forensics; FREE
     * and COMMUNITY ship none. A per-subscription override applies to
     * ENTERPRISE only.
     */
    forensicsQuotaBytes: number;
  }
> = {
  FREE: {
    maxRepositorySizeGb: 3,
    maxRepoLicenseIssuancesPerMonth: 0,
    storageQuotaBytes: 0,
    forensicsQuotaBytes: 0,
  },
  COMMUNITY: {
    maxRepositorySizeGb: 10,
    maxRepoLicenseIssuancesPerMonth: 100,
    // No hosted R2 (PLAN-pricing-plan-model.md R2, Design 4): a Registered (free) account backs up to its own S3 store.
    storageQuotaBytes: 0,
    forensicsQuotaBytes: 0,
  },
  PROFESSIONAL: {
    maxRepositorySizeGb: 100,
    maxRepoLicenseIssuancesPerMonth: 2000,
    storageQuotaBytes: 100 * 1024 ** 3,
    forensicsQuotaBytes: 25 * 1024 ** 3,
  },
  BUSINESS: {
    maxRepositorySizeGb: 500,
    maxRepoLicenseIssuancesPerMonth: 5000,
    storageQuotaBytes: 500 * 1024 ** 3,
    forensicsQuotaBytes: 125 * 1024 ** 3,
  },
  ENTERPRISE: {
    maxRepositorySizeGb: 1024,
    maxRepoLicenseIssuancesPerMonth: 5000,
    storageQuotaBytes: 2048 * 1024 ** 3,
    forensicsQuotaBytes: 512 * 1024 ** 3,
  },
} as const;

/** Plan-default backup storage quota in bytes (COMMUNITY fallback). */
export function getStorageQuotaBytesForPlan(planCode: string): number {
  if (Object.hasOwn(PLAN_LIMITS, planCode)) {
    return PLAN_LIMITS[planCode as PlanCode].storageQuotaBytes;
  }
  return PLAN_LIMITS.COMMUNITY.storageQuotaBytes;
}

/**
 * What goes back when a customer ends the hosted backup storage and keeps the plan, for each GB (1,024 cubed) and month to
 * the end of the paid period, by the day: US cents, and euro cents on an invoice in euros. The Terms, Section 13(e), and
 * the pricing page name this number; an account test holds the Terms to it.
 */
export const HOSTED_STORAGE_REFUND_CENTS_PER_GB_MONTH = 2;

/** Plan-default forensic-capture quota in bytes (COMMUNITY fallback, which is 0). */
export function getForensicsQuotaBytesForPlan(planCode: string): number {
  if (Object.hasOwn(PLAN_LIMITS, planCode)) {
    return PLAN_LIMITS[planCode as PlanCode].forensicsQuotaBytes;
  }
  return PLAN_LIMITS.COMMUNITY.forensicsQuotaBytes;
}

/**
 * How long a machine holds its Floating license slot after the last repo
 * license issuance on that machine, before it auto-releases from inactivity.
 * Single source of truth for both the account server's enforcement
 * (`private/account/src/constants.ts` re-exports this) and any marketing/docs
 * copy referencing the auto-release window.
 */
export const MACHINE_AUTO_RELEASE_MS = 5 * 60 * 60 * 1000; // 5 hours
export const MACHINE_AUTO_RELEASE_HOURS = MACHINE_AUTO_RELEASE_MS / (60 * 60 * 1000);

/**
 * Feature availability by plan.
 */
export const PLAN_FEATURES: Record<PlanCode, FeatureFlags> = {
  FREE: {
    socialSignIn: true,
    orgSso: false,
    verifiedDomains: false,
    jitProvisioning: false,
    ssoEnforcement: false,
    scim: false,
    groupMapping: false,
  },
  COMMUNITY: {
    socialSignIn: true,
    orgSso: false,
    verifiedDomains: false,
    jitProvisioning: false,
    ssoEnforcement: false,
    scim: false,
    groupMapping: false,
  },
  PROFESSIONAL: {
    socialSignIn: true,
    orgSso: true,
    verifiedDomains: true,
    jitProvisioning: true,
    ssoEnforcement: false,
    scim: false,
    groupMapping: false,
  },
  BUSINESS: {
    socialSignIn: true,
    orgSso: true,
    verifiedDomains: true,
    jitProvisioning: true,
    ssoEnforcement: true,
    scim: true,
    groupMapping: true,
  },
  ENTERPRISE: {
    socialSignIn: true,
    orgSso: true,
    verifiedDomains: true,
    jitProvisioning: true,
    ssoEnforcement: true,
    scim: true,
    groupMapping: true,
  },
} as const;

/**
 * Subscription configuration constants.
 */
export const SUBSCRIPTION_CONFIG = {
  /** How often clients should check in with account server (hours) */
  checkInIntervalHours: 24,
  /** Days of grace period before degradation */
  gracePeriodDays: 3,
  /** Plan to degrade to when grace period expires */
  degradedPlan: 'COMMUNITY' as PlanCode,
  /** Current subscription schema version */
  schemaVersion: 1,
} as const;

/**
 * All valid plan codes in order from lowest to highest tier.
 */
export const PLAN_ORDER: readonly PlanCode[] = [
  'FREE',
  'COMMUNITY',
  'PROFESSIONAL',
  'BUSINESS',
  'ENTERPRISE',
] as const;

/**
 * Default delegation cert validity in days, by plan.
 * Used when neither the request nor a per-subscription override specifies a value.
 */
export const PLAN_DELEGATION_CERT_DEFAULT_DAYS: Record<PlanCode, number> = {
  FREE: 2,
  COMMUNITY: 15,
  PROFESSIONAL: 60,
  BUSINESS: 90,
  ENTERPRISE: 120,
} as const;

/**
 * Hard ceiling for delegation cert validity per plan.
 * Bypassed when a subscription has an explicit `delegationCertDefaultDays` override.
 */
export const PLAN_DELEGATION_CERT_MAX_DAYS: Record<PlanCode, number> = {
  FREE: 2,
  COMMUNITY: 30,
  PROFESSIONAL: 120,
  BUSINESS: 180,
  ENTERPRISE: 365,
} as const;

/**
 * Maximum simultaneously-active delegation certs per subscription. Hard cap = 1.
 *
 * Each on-premise install enforces `maxRepoLicenseIssuancesPerMonth`,
 * `maxActivations`, and chain integrity against its OWN local issuance ledger.
 * If a subscription has multiple active certs (one per install), each install
 * enforces independently — multiplying the effective quota by the number of
 * installs with no possible upstream reconciliation.
 *
 * Single-active is the only enforceable model. Customers needing multiple
 * installs (production + staging + DR) must purchase one subscription per
 * install.
 */
export const MAX_ACTIVE_DELEGATION_CERTS_PER_SUBSCRIPTION = 1;

/**
 * Maximum delegation cert create attempts per subscription per rolling window.
 *
 * Even with single-active enforcement, the loop revoke→create→revoke→create
 * burns one master-key signature per iteration. This rate limit caps the
 * signing-pipeline abuse rate even when the active count never exceeds 1.
 * Counts every attempt, including ones rejected by single-active (so a
 * collision-spam loop is also throttled).
 */
export const DELEGATION_CERT_CREATE_RATE_LIMIT = {
  maxAttempts: 10,
  windowMs: 24 * 60 * 60 * 1000,
} as const;

/**
 * Maximum age of an air-gapped renewal manifest before it is rejected as stale.
 * 7 days is generous for international physical-media shipping while limiting
 * replay surface.
 */
export const RENEWAL_MANIFEST_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Mount prefix of the account API on an upstream origin. The portal hands out
 * UPSTREAM_URL as a bare origin, so the client appends the full path below.
 */
export const ACCOUNT_API_BASE_PATH = '/account/api/v1' as const;

/**
 * Full upstream API path (under the account API mount) for the delegation
 * cert renewal endpoint. Defined here
 * (rather than hard-coded inside the on-prem CertAutoRenewService) so the
 * upstream router and the on-prem auto-renew client agree on the same path.
 * The type system does not tie the two ends: the client imports this constant,
 * the router mounts its own literal, and a mismatch surfaces as a 404 at
 * runtime. `__tests__/constants-paths.test.ts` pins the value, so a change shows up in review.
 */
export const DELEGATION_RENEW_PATH = `${ACCOUNT_API_BASE_PATH}/delegation/renew` as const;

/**
 * API path (relative to the account server's base URL) of the repo-license
 * self-renewal endpoint. Stamped into every issued license as `renewalUrl` so
 * the machine renews against the server that issued the blob — cloud, edge, or
 * on-premise — without carrying any server configuration of its own.
 */
export const LICENSE_RENEW_PATH = '/account/api/v1/licenses/renew' as const;

/**
 * How long a repo license stays valid after its machineId stops matching.
 * Covers VM migrations that change the hardware fingerprint. Mirrored on the
 * Go side as `license.MachineIDGracePeriod` (renet
 * `pkg/license/types.go`); the two MUST agree, because the account server
 * applies this window when deciding whether to re-bind a renewed license to
 * the presented machine, and renet applies it when validating the result.
 */
export const MACHINE_ID_GRACE_PERIOD_DAYS = 40;
export const MACHINE_ID_GRACE_PERIOD_MS = MACHINE_ID_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000;

/**
 * Resource limit keys that should increase with higher plans.
 * Used for validation tests.
 */
export const PROGRESSIVE_LIMIT_KEYS: readonly (keyof (typeof PLAN_LIMITS)[PlanCode])[] = [
  'maxRepositorySizeGb',
  'maxRepoLicenseIssuancesPerMonth',
  'storageQuotaBytes',
  'forensicsQuotaBytes',
] as const;

/**
 * Get resources for a plan code.
 * Returns COMMUNITY resources if plan code is invalid.
 */
export function getPlanLimits(planCode: string): (typeof PLAN_LIMITS)[PlanCode] {
  if (Object.hasOwn(PLAN_LIMITS, planCode)) {
    return PLAN_LIMITS[planCode as PlanCode];
  }
  return PLAN_LIMITS.COMMUNITY;
}

/**
 * Get features for a plan code.
 * Returns COMMUNITY features if plan code is invalid.
 */
export function getPlanFeatures(planCode: string): FeatureFlags {
  if (Object.hasOwn(PLAN_FEATURES, planCode)) {
    return PLAN_FEATURES[planCode as PlanCode];
  }
  return PLAN_FEATURES.COMMUNITY;
}

/**
 * Check if a plan has access to a specific feature.
 */
export function hasFeature(planCode: string, feature: keyof FeatureFlags): boolean {
  const features = getPlanFeatures(planCode);
  return features[feature];
}

/**
 * Get resource limit for a plan.
 * Returns 0 if limit not found.
 */
export function getPlanLimit(
  planCode: string,
  limit: keyof (typeof PLAN_LIMITS)[PlanCode]
): number {
  const limits = getPlanLimits(planCode);
  return limits[limit];
}

/**
 * Check if a value exceeds a resource limit.
 * Returns false if limit is -1 (unlimited) or 0 (none/unlimited in some contexts).
 */
export function exceedsLimit(limit: number, value: number): boolean {
  if (limit <= 0) {
    // -1 = unlimited, 0 = no limit set
    return false;
  }
  return value >= limit;
}

/**
 * Check if a plan code is valid.
 */
export function isValidPlanCode(code: string): code is PlanCode {
  return PLAN_ORDER.includes(code as PlanCode);
}

/**
 * Compare two plan codes.
 * Returns negative if a < b, 0 if equal, positive if a > b.
 */
export function comparePlans(a: PlanCode, b: PlanCode): number {
  return PLAN_ORDER.indexOf(a) - PLAN_ORDER.indexOf(b);
}

// =============================================================================
// PRICING
// =============================================================================

/**
 * List price per floating licence per year, in whole USD, for the three paid editions (PLAN-pricing-plan-model.md R3). These are the partner catalog's edition rates: the catalog (private/account/src/pricing/catalog.default.ts) reads its `ratePerMachine` values from here, so the catalog, the account server and www price from one table.
 */
export const PLAN_EDITION_RATE_USD_PER_YEAR = {
  PROFESSIONAL: 550,
  BUSINESS: 690,
  ENTERPRISE: 900,
} as const satisfies Partial<Record<PlanCode, number>>;

/** A year costs ten months: two are free (operator ruling 2026-12-24). It holds in every price list. */
export const YEAR_COSTS_MONTHS = 10;

/** What the pages name: the months that are free for somebody who pays by the year. */
export const FREE_MONTHS_A_YEAR = 12 - YEAR_COSTS_MONTHS;

/** What twelve monthly payments cost for each unit of the yearly price; also the monthly term of an offer (catalog.default.ts). */
export const MONTHLY_BILLING_MARKUP = 12 / YEAR_COSTS_MONTHS;

/** Per-licence price from an edition rate (Design 2): annual = rate x 100 cents; monthly = a tenth of it, in whole dollars. */
function editionPricing(ratePerYearUsd: number): PlanPricing {
  return {
    monthlyPriceCents: Math.round(ratePerYearUsd / YEAR_COSTS_MONTHS) * 100,
    annualPriceCents: ratePerYearUsd * 100,
    currency: 'usd',
  };
}

/**
 * Pricing by plan, PER FLOATING LICENCE. Amounts in cents (USD). Derived from PLAN_EDITION_RATE_USD_PER_YEAR (Design 2), never typed by hand: a month is a tenth of the year. ENTERPRISE is sold on an offer, by Rediacc or a partner (never self-serve).
 */
export const PLAN_PRICING: Record<PlanCode, PlanPricing> = {
  FREE: {
    monthlyPriceCents: 0,
    annualPriceCents: 0,
    currency: 'usd',
  },
  COMMUNITY: {
    monthlyPriceCents: 0,
    annualPriceCents: 0,
    currency: 'usd',
  },
  PROFESSIONAL: editionPricing(PLAN_EDITION_RATE_USD_PER_YEAR.PROFESSIONAL),
  BUSINESS: editionPricing(PLAN_EDITION_RATE_USD_PER_YEAR.BUSINESS),
  ENTERPRISE: editionPricing(PLAN_EDITION_RATE_USD_PER_YEAR.ENTERPRISE),
} as const;

// =============================================================================
// PLAN MODEL DIMENSIONS (PLAN-pricing-plan-model.md Design 1, rulings R4-R8)
// =============================================================================
//
// Kept beside PLAN_LIMITS rather than inside it, for the reason PLAN_BACKUP_RETENTION is: PLAN_LIMITS is the flat number map the generated subscription schema hands renet's schema test as `map[string]map[string]int`, which takes neither a null (unlimited) nor a string (pricing basis) nor a key renet does not know.

/**
 * User, repository and CPU caps by plan code, for the 'paid' pricing basis (R4, R5). FREE and COMMUNITY users are 1 (PLAN-pricing-seat-repo-caps.md R1). FREE repositories are 1, the one repository a Free License covers (documented only, see the FREE row). COMMUNITY repositories are 5 (ladder FREE < COMMUNITY < free Professional 25 < paid); an existing COMMUNITY organisation above 5 keeps its repositories running and only a new original is refused (seat-repo-caps SR2/R4). ENTERPRISE has no repository limit (null, the account server enforces none), and no user or CPU limit.
 */
export const PLAN_CAPS: Record<PlanCode, PlanCaps> = {
  // FREE has no subscription row, so the per-subscription repository cap (PLAN-pricing-seat-repo-caps.md SR2) never applies to it and this 1 is a documented value only. What is enforced is PLAN-free-license.md R8: at most 3 active FREE licences per machine, one per repository GUID. Do not wire SR2 to FREE.
  FREE: { maxUsers: 1, maxRepositories: 1, maxCpusPerMachine: 16 },
  COMMUNITY: { maxUsers: 1, maxRepositories: 5, maxCpusPerMachine: 16 },
  PROFESSIONAL: { maxUsers: 25, maxRepositories: 100, maxCpusPerMachine: 32 },
  BUSINESS: { maxUsers: null, maxRepositories: 250, maxCpusPerMachine: 64 },
  ENTERPRISE: { maxUsers: null, maxRepositories: null, maxCpusPerMachine: null },
} as const;

/** One plan's base: the PLAN_LIMITS row plus its PLAN_CAPS row. */
export type PlanBaseLimits = (typeof PLAN_LIMITS)[PlanCode] & PlanCaps;

/**
 * Free Professional: the PROFESSIONAL plan code on the 'free-eligible' basis. These values replace the PROFESSIONAL ones (R4: 16 CPUs; R5 as superseded by the operator decision of 2026-12-17: 2 users, 25 repositories; R6: 500 setups a month, 25 GiB hosted R2). Every other dimension is the PROFESSIONAL one. `maxUsers` is the cap of every eligibility kind not listed in FREE_PROFESSIONAL_USER_CAP_BY_KIND; read it through freeProfessionalUserCap, never directly.
 */
export const FREE_PROFESSIONAL_LIMITS = {
  maxRepoLicenseIssuancesPerMonth: 500,
  storageQuotaBytes: 25 * 1024 ** 3,
  // A quarter of the 25 GiB hosted storage: 6.25 GiB = 6710886400 bytes. maxRepositorySizeGb stays the PROFESSIONAL 100.
  forensicsQuotaBytes: (25 * 1024 ** 3) / 4,
  maxUsers: 2,
  maxRepositories: 25,
  maxCpusPerMachine: 16,
} as const satisfies Partial<PlanBaseLimits>;

/**
 * The machines a free Professional subscription may have active at once: its `maxActivations` (operator decision 2026-12-17, was 1). A machine is active while it creates, copies, moves or restores a server, or renews a running server's license, and for MACHINE_AUTO_RELEASE_HOURS after. This is a machine ceiling only: free Professional sells no floating licences, so no dimension scales with it (getPerLicenceDimensions answers none on 'free-eligible'), and 25 repositories, 500 setups a month and 25 GiB hosted R2 stay the totals at 3 machines.
 */
export const FREE_PROFESSIONAL_MACHINES_AT_ONCE = 3;

/**
 * The monthly distinct-machine rule (operator ruling 2026-12-21, R13): the different machines a licence may cover in a
 * UTC calendar month on a paid plan (PROFESSIONAL, BUSINESS, ENTERPRISE). The organization's monthly limit is this
 * times its licences, pooled across them; an Order Form may set another figure per subscription. Checked only when a
 * machine not yet counted this month is licensed; renewals are never refused.
 */
export const MONTHLY_MACHINES_PER_LICENSE = 5;

/**
 * The same rule on a plan provided at no charge: different machines a month per machine slot (`maxActivations`),
 * pooled across the subscription, so a Free account covers 3 (3 x 1), free Professional 9 (3 x 3) and free
 * Professional on its provisional limits 3 (3 x 1). The no-account Free License has no monthly rule.
 */
export const MONTHLY_MACHINES_PER_SLOT_NO_CHARGE = 3;

/**
 * The machine rule (operator order 2026-12-23, PLAN-license-machines.md), each number once; machine-rule.ts applies them.
 * It replaces the 5-hour slot and the calendar-month limit above, which go once the website and the Terms name these.
 */

/** Machines one license covers at the same time, on every paid plan. An order may name another total. */
export const MACHINES_PER_LICENSE = 5;
/** Days a new machine is free and not counted, from its first app license. */
export const NEW_MACHINE_FREE_DAYS = 7;
/** The most new machines at once without an order; below it, as many as the plan covers. */
export const NEW_MACHINES_AT_ONCE_MAX = 100;
/** Days over the plan's number after which new work waits on every machine, not only on the extra ones. */
export const OVER_LIMIT_ALL_MACHINES_DAYS = 30;
/** Days after which a removed machine may be added again. */
export const REMOVED_MACHINE_RETURN_DAYS = 7;
/** Hours in which a removal can be undone. */
export const REMOVED_MACHINE_UNDO_HOURS = 24;
/** Machines a Free account covers. */
export const FREE_ACCOUNT_MACHINES = 2;
/** Machines free Professional covers. */
export const FREE_PROFESSIONAL_MACHINES = 3;
/** Machines free Professional covers until its application is decided. */
export const FREE_PROFESSIONAL_PROVISIONAL_MACHINES = 1;
/** Days over the plan's number on which the owner is told; the last one is a week before all machines wait. */
export const OVER_LIMIT_NOTICE_DAYS = [0, 7, 23] as const;
/** The day of a new machine's free days on which the owner is told that it will be over the plan. */
export const NEW_MACHINE_NOTICE_DAY = 5;
/** Months after its last activity that a machine's record is deleted. */
export const MACHINE_RECORD_RETENTION_MONTHS = 13;

/** The answers free Professional is granted on (PLAN-pricing-free-professional.md R1); the account's org_eligibility.kind. */
export const FREE_PROFESSIONAL_ELIGIBILITY_KINDS = [
  'individual',
  'noncommercial',
  'education',
  'oss',
  'organization',
] as const;
export type FreeProfessionalEligibilityKind = (typeof FREE_PROFESSIONAL_ELIGIBILITY_KINDS)[number];

/**
 * The free Professional user caps that differ from FREE_PROFESSIONAL_LIMITS.maxUsers, by eligibility kind (operator decision 2026-12-17): education and open-source projects keep 10 users; individuals, non-commercial use and qualifying small organizations have 2.
 */
export const FREE_PROFESSIONAL_USER_CAP_BY_KIND: Readonly<
  Partial<Record<FreeProfessionalEligibilityKind, number>>
> = { education: 10, oss: 10 };

/** The larger free Professional user cap the public copy names in parentheses: education and open-source projects. */
export const FREE_PROFESSIONAL_SPECIAL_USER_CAP = Math.max(
  ...Object.values(FREE_PROFESSIONAL_USER_CAP_BY_KIND)
);

/**
 * The user cap of free Professional for an eligibility kind. An unknown or absent kind takes the general cap (FREE_PROFESSIONAL_LIMITS.maxUsers), the smaller one, so a missing attestation never grants the larger cap.
 */
export function freeProfessionalUserCap(kind?: string | null): number {
  if (kind && Object.hasOwn(FREE_PROFESSIONAL_USER_CAP_BY_KIND, kind)) {
    return FREE_PROFESSIONAL_USER_CAP_BY_KIND[kind as FreeProfessionalEligibilityKind] as number;
  }
  return FREE_PROFESSIONAL_LIMITS.maxUsers;
}

/** The dimensions that multiply by the subscription's floating-licence count. */
export type PerLicenceDimension =
  'maxRepositories' | 'maxRepoLicenseIssuancesPerMonth' | 'storageQuotaBytes';

/**
 * Which dimensions scale per floating licence, by plan code on the 'paid' basis (R5, R6): Professional and Business repositories, setups and hosted R2 are per licence. Users never scale. Free Professional sells no floating licences and scales nothing, whatever its machine ceiling (FREE_PROFESSIONAL_MACHINES_AT_ONCE); Enterprise setups are per licence too (operator decision 2026-12-26); everything else of ENTERPRISE is quoted through the per-subscription overrides.
 */
export const PLAN_PER_LICENCE_DIMENSIONS: Record<PlanCode, readonly PerLicenceDimension[]> = {
  FREE: [],
  COMMUNITY: [],
  PROFESSIONAL: ['maxRepositories', 'maxRepoLicenseIssuancesPerMonth', 'storageQuotaBytes'],
  BUSINESS: ['maxRepositories', 'maxRepoLicenseIssuancesPerMonth', 'storageQuotaBytes'],
  ENTERPRISE: ['maxRepoLicenseIssuancesPerMonth'],
} as const;

/**
 * The base limits of a plan code on a pricing basis, before licence scaling, overrides and boosts (the account server's resolveEffectiveLimits applies those). An unknown plan code resolves to COMMUNITY, as every other getter here does; so does 'free-eligible' on any code but PROFESSIONAL, because that pairing does not exist and must not grant a paid plan's limits for free. `eligibilityKind` matters on 'free-eligible' only: it picks the user cap (freeProfessionalUserCap).
 */
export function getPlanBaseLimits(
  planCode: string,
  pricingBasis: PricingBasis = 'paid',
  eligibilityKind?: string | null
): PlanBaseLimits {
  const code: PlanCode = Object.hasOwn(PLAN_LIMITS, planCode)
    ? (planCode as PlanCode)
    : 'COMMUNITY';
  if (pricingBasis === 'free-eligible') {
    if (code !== 'PROFESSIONAL') return { ...PLAN_LIMITS.COMMUNITY, ...PLAN_CAPS.COMMUNITY };
    return {
      ...PLAN_LIMITS.PROFESSIONAL,
      ...PLAN_CAPS.PROFESSIONAL,
      ...FREE_PROFESSIONAL_LIMITS,
      maxUsers: freeProfessionalUserCap(eligibilityKind),
    };
  }
  return { ...PLAN_LIMITS[code], ...PLAN_CAPS[code] };
}

/** The per-licence dimensions of a plan code on a pricing basis (none on 'free-eligible'). */
export function getPerLicenceDimensions(
  planCode: string,
  pricingBasis: PricingBasis = 'paid'
): readonly PerLicenceDimension[] {
  if (pricingBasis === 'free-eligible') return [];
  if (!Object.hasOwn(PLAN_PER_LICENCE_DIMENSIONS, planCode)) {
    return PLAN_PER_LICENCE_DIMENSIONS.COMMUNITY;
  }
  return PLAN_PER_LICENCE_DIMENSIONS[planCode as PlanCode];
}

/** The fewest floating licences an Enterprise subscription carries: the partner catalog's machine minimum (catalog.default.ts `enterpriseCapacity.machines.min`), R7. */
export const ENTERPRISE_MIN_FLOATING_LICENCES = 40;

/**
 * The Enterprise plan figures a quote may raise (operator decision 2026-12-17): the PLAN_LIMITS value is the default, and
 * the per-subscription override a root sets with PUT /admin/subscriptions/:id replaces it (resolveEffectiveLimits in
 * private/account/src/services/effective-limits.ts applies each one). The pricing page reads these cells as
 * `"Set in your quote (default <value>)"`. Every other Enterprise figure is fixed. An account test holds each entry to an
 * override the resolver applies and adminUpdateSubscriptionSchema accepts.
 */
export const ENTERPRISE_QUOTE_RAISABLE = [
  'maxRepositorySizeGb',
  'maxRepoLicenseIssuancesPerMonth',
  'storageQuotaBytes',
  'forensicsQuotaBytes',
] as const satisfies readonly (keyof (typeof PLAN_LIMITS)[PlanCode])[];
export type EnterpriseQuoteRaisable = (typeof ENTERPRISE_QUOTE_RAISABLE)[number];

/** Whether a plan figure is an Enterprise default a quote may raise. */
export function isEnterpriseQuoteRaisable(planCode: string, dimension: string): boolean {
  return (
    planCode === 'ENTERPRISE' &&
    (ENTERPRISE_QUOTE_RAISABLE as readonly string[]).includes(dimension)
  );
}

/** Floating licences per subscription (R7): Professional 1-5 and Business 1-39 self-serve, Enterprise 40 and up. Business stops one short of the Enterprise minimum. */
export const PLAN_FLOATING_LICENCES: Record<
  'PROFESSIONAL' | 'BUSINESS' | 'ENTERPRISE',
  FloatingLicenceRange
> = {
  PROFESSIONAL: { min: 1, max: 5 },
  BUSINESS: { min: 1, max: ENTERPRISE_MIN_FLOATING_LICENCES - 1 },
  ENTERPRISE: { min: ENTERPRISE_MIN_FLOATING_LICENCES, max: null },
} as const;

/**
 * The large-machine add-on (R8): each pass adds 8 logical CPUs to one named machine's ceiling, at $50 a month or $200 a year; at most 4 passes on a machine and 3 machines with passes per subscription. Beyond that is Enterprise. PLAN-pricing-cpu-ceiling.md sells and enforces it.
 */
export const LARGE_MACHINE_PASS = {
  cpusPerPass: 8,
  monthlyPriceCents: 5_000,
  annualPriceCents: 20_000,
  currency: 'usd',
  maxPassesPerMachine: 4,
  maxMachinesWithPassesPerSubscription: 3,
} as const;

/**
 * Display metadata by plan. `displayName` is the English public name of the plan code on the
 * 'paid' basis (plan-display-name.ts); planDisplayName() also names free Professional.
 */
export const PLAN_METADATA: Record<PlanCode, PlanMetadata> = {
  FREE: {
    displayName: PLAN_DISPLAY_NAMES.FREE.name,
    description: '48-hour renewable license for one repository of up to 3 GB, no account needed',
    paid: false,
    featured: false,
    selfServe: false,
    webConsole: false,
    rediaccAiCredits: false,
  },
  COMMUNITY: {
    displayName: PLAN_DISPLAY_NAMES.COMMUNITY.name,
    description:
      'Free plan without payment details, and the plan an account returns to when a paid plan ends',
    paid: false,
    featured: false,
    selfServe: false,
    webConsole: false,
    rediaccAiCredits: false,
  },
  PROFESSIONAL: {
    displayName: PLAN_DISPLAY_NAMES.PROFESSIONAL.name,
    description: 'For individuals and small projects that need one production machine',
    paid: true,
    featured: true,
    selfServe: false,
    webConsole: true,
    rediaccAiCredits: false,
  },
  BUSINESS: {
    displayName: PLAN_DISPLAY_NAMES.BUSINESS.name,
    description: 'For teams that need larger repositories and advanced management',
    paid: true,
    featured: false,
    selfServe: false,
    webConsole: true,
    rediaccAiCredits: false,
  },
  ENTERPRISE: {
    displayName: PLAN_DISPLAY_NAMES.ENTERPRISE.name,
    description: 'Multi-machine deployments, sold by certified partners or by Rediacc on request',
    paid: true,
    featured: false,
    selfServe: false,
    webConsole: true,
    rediaccAiCredits: true,
  },
} as const;

/**
 * Get pricing for a plan code.
 * Returns COMMUNITY pricing if plan code is invalid.
 */
export function getPlanPricing(planCode: string): PlanPricing {
  if (Object.hasOwn(PLAN_PRICING, planCode)) {
    return PLAN_PRICING[planCode as PlanCode];
  }
  return PLAN_PRICING.COMMUNITY;
}

/**
 * Get metadata for a plan code.
 * Returns COMMUNITY metadata if plan code is invalid.
 */
export function getPlanMetadata(planCode: string): PlanMetadata {
  if (Object.hasOwn(PLAN_METADATA, planCode)) {
    return PLAN_METADATA[planCode as PlanCode];
  }
  return PLAN_METADATA.COMMUNITY;
}

/**
 * Get the price in cents for a plan and billing period.
 */
export function getDisplayPrice(planCode: PlanCode, period: BillingPeriod): number {
  const pricing = PLAN_PRICING[planCode];
  return period === 'annual' ? pricing.annualPriceCents : pricing.monthlyPriceCents;
}

/**
 * Get all paid plan codes.
 */
export function getPaidPlans(): PlanCode[] {
  return PLAN_ORDER.filter((code) => PLAN_METADATA[code].paid);
}
