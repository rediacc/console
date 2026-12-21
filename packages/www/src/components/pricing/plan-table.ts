/**
 * The pricing page's one plan table, generated from the shared plan constants so the page
 * cannot drift from what the account server enforces. No limit is typed here: every number
 * comes from PLAN_LIMIT_TABLE (PLAN_LIMITS, PLAN_CAPS, PLAN_FLOATING_LICENCES,
 * PLAN_PER_LICENCE_DIMENSIONS, FREE_PROFESSIONAL_LIMITS), PLAN_FEATURES, PLAN_METADATA,
 * PLAN_BACKUP_RETENTION, PLAN_DELEGATION_CERT_MAX_DAYS, LARGE_MACHINE_PASS and the free
 * licence's ONPREM_FREE_TIER_LIMITS (the mirror of private/account's free-license.service.ts).
 *
 * Two layers: `factFor()` answers a cell as a language-free fact (a count, a range, a size, a
 * yes or no), and `renderCell()` turns the fact into what the page draws: a mark (included or
 * not, with the translated word for screen readers), or words. A cell is never a bare 0. The
 * facts are what the tests pin against the constants.
 *
 * Only what a plan file or the code backs is shown (operator ruling, round 3). A few facts live
 * outside packages/shared (the account server, the proxy Worker, the legal pages); they are
 * mirrored in SERVICE_TERMS below with the path each one comes from.
 */
import { CREDIT_USD } from '@rediacc/shared/ai-credits';
import type { FeatureFlags, PlanCode } from '@rediacc/shared/subscription';
import {
  FREE_PROFESSIONAL_SPECIAL_USER_CAP,
  getPlanBaseLimits,
} from '@rediacc/shared/subscription/constants';
import { ONPREM_FREE_TIER_LIMITS } from '@rediacc/shared/subscription/onprem-free-tier';
import { PLAN_LIMIT_TABLE } from '@rediacc/shared/subscription/plan-limit-table';

export const GIB = 1024 ** 3;

/** A column of the table: a plan code on a pricing basis. */
export type ColumnId =
  'free' | 'community' | 'professionalFree' | 'professional' | 'business' | 'enterprise';

interface ColumnDef {
  code: PlanCode;
  basis: 'paid' | 'free-eligible';
}

export const COLUMN_DEFS: Readonly<Record<ColumnId, ColumnDef>> = {
  free: { code: 'FREE', basis: 'paid' },
  community: { code: 'COMMUNITY', basis: 'paid' },
  professionalFree: { code: 'PROFESSIONAL', basis: 'free-eligible' },
  professional: { code: 'PROFESSIONAL', basis: 'paid' },
  business: { code: 'BUSINESS', basis: 'paid' },
  enterprise: { code: 'ENTERPRISE', basis: 'paid' },
};

/** The visible table: the Free group (no account, free account) and the Paid group. */
export const MAIN_COLUMNS: readonly ColumnId[] = [
  'free',
  'community',
  'professional',
  'business',
  'enterprise',
] as const;
export const FREE_GROUP: readonly ColumnId[] = ['free', 'community'] as const;
export const PAID_GROUP: readonly ColumnId[] = ['professional', 'business', 'enterprise'] as const;

/**
 * The "Compare every limit and feature" fold. Free Professional is its own column, between the
 * Free and the Paid groups and next to Professional: the Professional plan, at no price for
 * those who qualify.
 */
export const FOLD_COLUMNS: readonly ColumnId[] = [
  'free',
  'community',
  'professionalFree',
  'professional',
  'business',
  'enterprise',
] as const;
export const FOLD_FREE_GROUP: readonly ColumnId[] = ['free', 'community'] as const;
/** Free Professional is its own group: it is not a paid plan, and it is not free for everyone. */
export const FOLD_QUALIFY_GROUP: readonly ColumnId[] = ['professionalFree'] as const;
export const FOLD_PAID_GROUP: readonly ColumnId[] = [
  'professional',
  'business',
  'enterprise',
] as const;

/** The six visible rows, in order. */
export const MAIN_ROWS = [
  'machines',
  'repositories',
  'repoSize',
  'setups',
  'users',
  'backupStorage',
] as const;

/**
 * Plan facts with no constant in packages/shared, each mirrored from its source:
 * - backupStores: private/account/src/services/backup-store-registry.ts BACKUP_STORE_LIMITS, which
 *   PLAN-pricing-plan-model.md PM2's correction confirms for COMMUNITY (2: `home` plus one own bucket)
 *   (`home` included; a customer bucket is never metered by size, :84-90). FREE has no account,
 *   so its backups stay local.
 * - console: PLAN-console-ai-credits.md RD1 gives the Free plan (COMMUNITY) "the 15 awake
 *   minutes a day per verified email", and PLAN-sma-executor-cost.md R53/R54 the same 15 minutes
 *   to free orgs (free Professional, the free-eligible basis); paid plans have no limit (R56).
 *   Container sizes: workers/proxy/src/sizing.ts and executor-issuer.service.ts HIGH_TIER_PLANS
 *   (LIGHT 0.25 vCPU and 1 GiB; HEAVY `standard-1`, 0.5 vCPU and 4 GiB, for BUSINESS and
 *   ENTERPRISE when a heavy slot is free).
 * - aiCredits: PLAN-console-ai-credits.md RD3/AC17: ENTERPRISE and BUSINESS buy prepaid credits.
 * - sla: the Service Level Agreement (pages.serviceLevelAgreement in en.json): 99.5% monthly
 *   uptime of the portal and API, with service credits, on paid subscriptions only.
 */
export const SERVICE_TERMS = {
  backupStores: { COMMUNITY: 2, PROFESSIONAL: 3, BUSINESS: 5, ENTERPRISE: 10 },
  console: {
    freeMinutesPerDay: 15,
    light: { vcpu: 0.25, gib: 1 },
    heavy: { vcpu: 0.5, gib: 4 },
    heavyPlans: ['BUSINESS', 'ENTERPRISE'],
  },
  aiCreditPlans: ['BUSINESS', 'ENTERPRISE'],
  /**
   * A credit lot expires 12 months after its grant unless set shorter, and the unused part of a
   * lot can be refunded (private/account/src/services/ai-credits.service.ts DEFAULT_LOT_MONTHS,
   * refundLot; PLAN-console-ai-credits.md D9). Credits are granted when an invoice is paid (RD3).
   */
  aiCreditLotMonths: 12,
  sla: {
    uptimePercent: 99.5,
    plans: ['PROFESSIONAL', 'BUSINESS', 'ENTERPRISE'],
  },
  /**
   * A lapsed subscription, by PLAN-pricing-billing-upgrade.md: R3, an invoice is due in 14 days
   * and the plan reverts to the free floor after a 7-day grace; R5, hosted backups stay
   * restorable and downloadable for 30 days after any drop to the floor (an unpaid invoice,
   * a cancellation, a failed re-attestation). Free Professional returns to the Free plan when
   * its 12-month attestation ends (PLAN-pricing-free-professional.md Design 2). These plan
   * rulings win over SUBSCRIPTION_CONFIG.gracePeriodDays (3), which is the offline check-in
   * grace of a client, not a billing term.
   *
   * After a paid plan ends (private/account/src/services/subscription.service.ts): `softLandingDays` is
   * SOFT_LANDING_DAYS, the days a machine renewal over the Free plan's limit still passes; `repoLicenseAfterEndDays` is
   * the hard expiry of a repository license issued on the paid plan, the plan's end plus 60 days
   * (computeRepoLicenseWindows), which is how long resizing and expanding keep working without a new license.
   */
  lapse: {
    invoiceDueDays: 14,
    unpaidGraceDays: 7,
    hostedRestoreDays: 30,
    softLandingDays: 30,
    repoLicenseAfterEndDays: 60,
  },
} as const;

/** Identity rows, from PLAN_FEATURES (PLAN-identity-sso.md R2: OIDC, domains and JIT from Professional; enforcement, SCIM and group mapping from Business). */
export const MERGED_FLAGS = {
  domainsJit: ['verifiedDomains', 'jitProvisioning'],
  ssoDirectory: ['ssoEnforcement', 'scim', 'groupMapping'],
} as const satisfies Record<string, readonly (keyof FeatureFlags)[]>;
type MergedFlagRow = keyof typeof MERGED_FLAGS;

export type RowId =
  | (typeof MAIN_ROWS)[number]
  | MergedFlagRow
  | 'orgSso'
  | 'auditLog'
  | 'cpus'
  | 'passes'
  | 'checkpoints'
  | 'destinations'
  | 'forensics'
  | 'retention'
  | 'window'
  | 'console'
  | 'agents'
  | 'ai'
  | 'offline'
  | 'sla'
  | 'grace'
  | 'byoServers'
  | 'byoBackup'
  | 'byoAiKey'
  | 'byoGpu';

/** The fold's sections and their rows, before the staircase order. */
export type FoldSection = 'usage' | 'byo' | 'backup' | 'console' | 'access' | 'service';
export const FOLD_SECTION_ROWS: Readonly<Record<FoldSection, readonly RowId[]>> = {
  usage: [
    'machines',
    'repositories',
    'repoSize',
    'setups',
    'checkpoints',
    'users',
    'cpus',
    'passes',
  ],
  // Customer-supplied rows: what the customer brings and Rediacc never meters or charges for.
  byo: ['byoServers', 'byoGpu', 'byoBackup', 'byoAiKey', 'orgSso'],
  backup: ['backupStorage', 'destinations', 'retention', 'window', 'forensics'],
  console: ['agents', 'console', 'ai'],
  access: ['domainsJit', 'auditLog', 'ssoDirectory'],
  service: ['grace', 'offline', 'sla'],
};

/**
 * A cell as a language-free fact. `lines` stacks several facts in one cell. `raisable` marks an Enterprise
 * default a quote may raise (ENTERPRISE_QUOTE_RAISABLE): the value reads `Set in your quote (default <value>)`.
 */
export type Fact =
  | { kind: 'count'; n: number; perLicense?: boolean; raisable?: boolean }
  | { kind: 'freeProUsers'; n: number; special: number }
  | { kind: 'range'; min: number; max: number }
  | { kind: 'atLeast'; n: number }
  | { kind: 'size'; gb: number; perLicense?: boolean; raisable?: boolean }
  | { kind: 'hosted'; gb: number; perLicense: boolean; raisable?: boolean }
  | { kind: 'unlimited' }
  | { kind: 'quoted' }
  | { kind: 'included' }
  | { kind: 'notIncluded' }
  | { kind: 'notApplicable' }
  | { kind: 'ownStorage' }
  | { kind: 'localOnly' }
  | { kind: 'freeMachines'; perMachine: number }
  | { kind: 'freeRepositories'; perMachine: number; repoSizeGb: number }
  | { kind: 'fairUse' }
  | { kind: 'noAccountNeeded' }
  | { kind: 'checkpointFreeLicense'; perMachine: number }
  | { kind: 'checkpointSetup' }
  | { kind: 'pass'; cpus: number }
  | { kind: 'passPrice'; monthlyUsd: number; annualUsd: number }
  | { kind: 'notNeeded' }
  | { kind: 'retention'; parts: RetentionPart[]; unlimitedLatest: boolean }
  | { kind: 'keepAll' }
  | { kind: 'window'; hours: number }
  | { kind: 'days'; days: number }
  | { kind: 'defaultDays'; days: number }
  | { kind: 'minutesPerDay'; n: number }
  | { kind: 'noTimeLimit' }
  | { kind: 'container'; vcpu: number; gib: number; upTo: boolean }
  | { kind: 'ownKey' }
  | { kind: 'credits' }
  | { kind: 'uptime'; percent: number }
  | { kind: 'serviceCredits' }
  | { kind: 'unpaidGrace'; days: number }
  | { kind: 'eligibilityEnds' }
  | { kind: 'restoreDays'; days: number }
  | { kind: 'anyS3' }
  | { kind: 'keyLocal' }
  | { kind: 'keyEverywhere' }
  | { kind: 'lines'; lines: Fact[] };

export interface RetentionPart {
  knob: 'latest' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  n: number;
}

/** The worked example: the most Professional licences sold self-serve, scaled per licence. */
export function workedExample(): {
  licenses: number;
  repositories: number;
  setups: number;
} {
  const licenses = PLAN_LIMIT_TABLE.PROFESSIONAL.floatingLicences.max ?? 1;
  const base = getPlanBaseLimits('PROFESSIONAL', 'paid');
  return {
    licenses,
    repositories: (base.maxRepositories ?? 0) * licenses,
    setups: base.maxRepoLicenseIssuancesPerMonth * licenses,
  };
}

/** The free licence facts the "No account" column states. */
export const FREE_LICENSE_FACTS = {
  validityHours: ONPREM_FREE_TIER_LIMITS.licenceValidityHours,
  newPerNetwork: ONPREM_FREE_TIER_LIMITS.maxNewLicensesPerWindow,
  windowHours: ONPREM_FREE_TIER_LIMITS.windowHours,
  perMachine: ONPREM_FREE_TIER_LIMITS.maxUnexpiredPerMachine,
  repoSizeGb: ONPREM_FREE_TIER_LIMITS.maxRepositorySizeGb,
} as const;

/** The free Professional limits the qualify strip states: `users` for everyone, `specialUsers` for education and open source. */
export function freeProfessionalFacts() {
  const base = getPlanBaseLimits('PROFESSIONAL', 'free-eligible');
  return {
    machines: PLAN_LIMIT_TABLE.PROFESSIONAL.freeEligibleActivations ?? 1,
    users: base.maxUsers ?? 0,
    specialUsers: FREE_PROFESSIONAL_SPECIAL_USER_CAP,
    repositories: base.maxRepositories ?? 0,
    setups: base.maxRepoLicenseIssuancesPerMonth,
    storageGb: base.storageQuotaBytes / GIB,
  };
}

/** AI credits per US dollar, from CREDIT_USD (the price of one credit). */
export function creditsPerUsd(): number {
  return Math.round(1 / CREDIT_USD);
}
