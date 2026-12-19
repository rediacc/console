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
  getPerLicenceDimensions,
  getPlanBaseLimits,
  isEnterpriseQuoteRaisable,
  LARGE_MACHINE_PASS,
  MACHINE_AUTO_RELEASE_HOURS,
  PLAN_BACKUP_KEEP_WITHIN,
  PLAN_BACKUP_RETENTION,
  PLAN_DELEGATION_CERT_DEFAULT_DAYS,
  PLAN_DELEGATION_CERT_MAX_DAYS,
  PLAN_FEATURES,
  PLAN_METADATA,
  SUBSCRIPTION_CONFIG,
} from '@rediacc/shared/subscription/constants';
import { ONPREM_FREE_TIER_LIMITS } from '@rediacc/shared/subscription/onprem-free-tier';
import { PLAN_LIMIT_TABLE } from '@rediacc/shared/subscription/plan-limit-table';

const GIB = 1024 ** 3;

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
];
export const FREE_GROUP: readonly ColumnId[] = ['free', 'community'];
export const PAID_GROUP: readonly ColumnId[] = ['professional', 'business', 'enterprise'];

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
];
export const FOLD_FREE_GROUP: readonly ColumnId[] = ['free', 'community'];
/** Free Professional is its own group: it is not a paid plan, and it is not free for everyone. */
export const FOLD_QUALIFY_GROUP: readonly ColumnId[] = ['professionalFree'];
export const FOLD_PAID_GROUP: readonly ColumnId[] = ['professional', 'business', 'enterprise'];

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
  sla: { uptimePercent: 99.5, plans: ['PROFESSIONAL', 'BUSINESS', 'ENTERPRISE'] },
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
const MERGED_FLAGS = {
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
const FOLD_SECTION_ROWS: Readonly<Record<FoldSection, readonly RowId[]>> = {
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
  // Bring your own: what the customer supplies and Rediacc never meters or charges for.
  byo: ['byoServers', 'byoGpu', 'byoBackup', 'byoAiKey', 'orgSso'],
  backup: ['backupStorage', 'destinations', 'retention', 'window', 'forensics'],
  console: ['agents', 'console', 'ai'],
  access: ['domainsJit', 'auditLog', 'ssoDirectory'],
  service: ['grace', 'offline', 'sla'],
};

/** Rows whose cells are all yes or no: drawn as marks, and denser. */
export function isMarkRow(row: RowId): boolean {
  return FOLD_COLUMNS.every((col) => {
    const kind = factFor(row, col).kind;
    return kind === 'included' || kind === 'notIncluded';
  });
}

/** The first fold column (in tier order) where the row has something, not a dash. */
export function firstTier(row: RowId): number {
  const i = FOLD_COLUMNS.findIndex((col) => {
    const kind = factFor(row, col).kind;
    return kind !== 'notIncluded' && kind !== 'notApplicable';
  });
  return i === -1 ? FOLD_COLUMNS.length : i;
}

/**
 * A cell as a language-free fact. `lines` stacks several facts in one cell. `raisable` marks an Enterprise
 * default a quote may raise (ENTERPRISE_QUOTE_RAISABLE): the value reads "Set in your quote (default <value>)".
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

function limitsOf(column: ColumnId) {
  const { code, basis } = COLUMN_DEFS[column];
  return getPlanBaseLimits(code, basis);
}

function perLicence(
  column: ColumnId,
  dimension: 'maxRepositories' | 'maxRepoLicenseIssuancesPerMonth' | 'storageQuotaBytes'
): boolean {
  const { code, basis } = COLUMN_DEFS[column];
  return getPerLicenceDimensions(code, basis).includes(dimension);
}

function flag(ok: boolean): Fact {
  return ok ? { kind: 'included' } : { kind: 'notIncluded' };
}

function lines(...facts: Fact[]): Fact {
  return facts.length === 1 ? facts[0] : { kind: 'lines', lines: facts };
}

function retentionFact(code: PlanCode): Fact {
  if (code === 'FREE') return { kind: 'notApplicable' };
  const { limit, allowKeepAll } = PLAN_BACKUP_RETENTION[code];
  const parts: RetentionPart[] = [];
  const add = (knob: RetentionPart['knob'], n: number | null) => {
    if (typeof n === 'number' && n > 0) parts.push({ knob, n });
  };
  add('latest', limit.keepLast);
  add('daily', limit.keepDaily);
  add('weekly', limit.keepWeekly);
  add('monthly', limit.keepMonthly);
  add('yearly', limit.keepYearly);
  // A null keepLast limit leaves the latest-snapshot count uncapped (constants-retention.ts).
  const main: Fact = { kind: 'retention', parts, unlimitedLatest: limit.keepLast === null };
  return allowKeepAll ? lines(main, { kind: 'keepAll' }) : main;
}

/** Whether a column has the hosted console (PLAN-console-ai-credits RD1: the Free plan too). */
function hasConsole(code: PlanCode): boolean {
  return code !== 'FREE';
}

/** Free orgs (the Free plan and free Professional) are metered; paid plans are not (R53). */
function consoleMinutes(column: ColumnId): number | null {
  const { code, basis } = COLUMN_DEFS[column];
  return code === 'COMMUNITY' || basis === 'free-eligible'
    ? SERVICE_TERMS.console.freeMinutesPerDay
    : null;
}

/** What a row's fact reads about one column. */
interface FactContext {
  code: PlanCode;
  column: ColumnId;
  limits: ReturnType<typeof limitsOf>;
  isFree: boolean;
  isFreePro: boolean;
}

function machinesFact({ code, isFree, isFreePro }: FactContext): Fact {
  if (isFree) {
    return { kind: 'freeMachines', perMachine: ONPREM_FREE_TIER_LIMITS.maxUnexpiredPerMachine };
  }
  // Free Professional sells no licences: its machines active at once are the subscription's seeded ceiling
  // (FREE_PROFESSIONAL_MACHINES_AT_ONCE, operator decision 2026-12-17), and nothing scales with them.
  if (isFreePro) return { kind: 'count', n: PLAN_LIMIT_TABLE[code].freeEligibleActivations ?? 1 };
  const range = PLAN_LIMIT_TABLE[code].floatingLicences;
  if (range.max === null) return { kind: 'atLeast', n: range.min };
  if (range.min === range.max) return { kind: 'count', n: range.min };
  return { kind: 'range', min: range.min, max: range.max };
}

function repositoriesFact({ column, limits, isFree }: FactContext): Fact {
  // FREE has no subscription row: one free licence per repository, at most 3 active per machine (PLAN-free-license R8).
  if (isFree) {
    return {
      kind: 'freeRepositories',
      perMachine: ONPREM_FREE_TIER_LIMITS.maxUnexpiredPerMachine,
      repoSizeGb: ONPREM_FREE_TIER_LIMITS.maxRepositorySizeGb,
    };
  }
  // A null repository cap is no limit: the account server enforces none (PLAN_CAPS, operator decision 2026-12-17).
  if (limits.maxRepositories === null) return { kind: 'unlimited' };
  return {
    kind: 'count',
    n: limits.maxRepositories,
    perLicense: perLicence(column, 'maxRepositories'),
  };
}

function setupsFact({ code, column, limits, isFree }: FactContext): Fact {
  // A free licence is not counted against a monthly allowance; the fair-use network limit applies.
  if (isFree) return { kind: 'fairUse' };
  const fact: Fact = {
    kind: 'count',
    n: limits.maxRepoLicenseIssuancesPerMonth,
    perLicense: perLicence(column, 'maxRepoLicenseIssuancesPerMonth'),
  };
  return isEnterpriseQuoteRaisable(code, 'maxRepoLicenseIssuancesPerMonth')
    ? { ...fact, raisable: true }
    : fact;
}

/**
 * A checkpoint (`rdc repo commit`) and a checkout are each a new repository GUID with its own
 * licence: one server setup from the monthly allowance on an account (the account server claims one
 * issuance slot per GUID and machine a month, subscription.service.ts claimRepoLicenseIssuanceSlot),
 * one of the free licences a machine may hold without one. Neither counts toward the repository
 * limit, which counts originals only (repository-count.service.ts isOriginalRepository).
 */
function checkpointsFact({ isFree }: FactContext): Fact {
  if (isFree) {
    return {
      kind: 'checkpointFreeLicense',
      perMachine: ONPREM_FREE_TIER_LIMITS.maxUnexpiredPerMachine,
    };
  }
  return { kind: 'checkpointSetup' };
}

function usersFact({ limits, isFree, isFreePro }: FactContext): Fact {
  // The Free license has no account, so it has no users to count.
  if (isFree) return { kind: 'noAccountNeeded' };
  // Free Professional: the general cap, with the larger one of education and open source beside it.
  if (isFreePro && limits.maxUsers !== null) {
    return {
      kind: 'freeProUsers',
      n: limits.maxUsers,
      special: FREE_PROFESSIONAL_SPECIAL_USER_CAP,
    };
  }
  return limits.maxUsers === null ? { kind: 'unlimited' } : { kind: 'count', n: limits.maxUsers };
}

function backupStorageFact({ code, column, limits, isFree }: FactContext): Fact {
  if (isFree) return { kind: 'localOnly' };
  // Every account can register its own S3-compatible bucket (backup-store-registry.ts).
  if (limits.storageQuotaBytes === 0) return { kind: 'ownStorage' };
  const hosted: Fact = {
    kind: 'hosted',
    gb: limits.storageQuotaBytes / GIB,
    perLicense: perLicence(column, 'storageQuotaBytes'),
  };
  return lines(
    { kind: 'ownStorage' },
    isEnterpriseQuoteRaisable(code, 'storageQuotaBytes') ? { ...hosted, raisable: true } : hosted
  );
}

function repoSizeFact({ code, limits }: FactContext): Fact {
  const fact: Fact = { kind: 'size', gb: limits.maxRepositorySizeGb };
  return isEnterpriseQuoteRaisable(code, 'maxRepositorySizeGb')
    ? { ...fact, raisable: true }
    : fact;
}

function forensicsFact({ code, limits }: FactContext): Fact {
  if (limits.forensicsQuotaBytes === 0) return { kind: 'notIncluded' };
  const fact: Fact = { kind: 'size', gb: limits.forensicsQuotaBytes / GIB };
  return isEnterpriseQuoteRaisable(code, 'forensicsQuotaBytes')
    ? { ...fact, raisable: true }
    : fact;
}

function passesFact({ code, limits, isFreePro }: FactContext): Fact {
  // Passes are for the paid tiers (PLAN-pricing-cpu-ceiling R3); a plan with no CPU ceiling needs none.
  if (limits.maxCpusPerMachine === null) return { kind: 'notNeeded' };
  if (!PLAN_METADATA[code].paid || isFreePro) return { kind: 'notIncluded' };
  // Both prices in the cell: the annual one is far below twelve months (PLAN-pricing-plan-model R8).
  return lines(
    { kind: 'pass', cpus: LARGE_MACHINE_PASS.cpusPerPass },
    {
      kind: 'passPrice',
      monthlyUsd: LARGE_MACHINE_PASS.monthlyPriceCents / 100,
      annualUsd: LARGE_MACHINE_PASS.annualPriceCents / 100,
    }
  );
}

function windowFact({ code, isFree }: FactContext): Fact {
  if (isFree) return { kind: 'notApplicable' };
  const seconds = PLAN_BACKUP_KEEP_WITHIN[code].limitSeconds;
  return seconds > 0 ? { kind: 'window', hours: seconds / 3600 } : { kind: 'notIncluded' };
}

function offlineFact({ code, isFree }: FactContext): Fact {
  // FREE takes no delegation certificate (PLAN-free-license Design 7).
  if (isFree) return { kind: 'notIncluded' };
  return lines(
    { kind: 'days', days: PLAN_DELEGATION_CERT_MAX_DAYS[code] },
    { kind: 'defaultDays', days: PLAN_DELEGATION_CERT_DEFAULT_DAYS[code] }
  );
}

function consoleFact({ code, column }: FactContext): Fact {
  if (!hasConsole(code)) return { kind: 'notIncluded' };
  const minutes = consoleMinutes(column);
  const size = (SERVICE_TERMS.console.heavyPlans as readonly PlanCode[]).includes(code)
    ? SERVICE_TERMS.console.heavy
    : SERVICE_TERMS.console.light;
  return lines(
    minutes === null ? { kind: 'noTimeLimit' } : { kind: 'minutesPerDay', n: minutes },
    // The larger size is not guaranteed: when its slots are full, a plan that is large only by its tier starts small (workers/proxy/src/sizing.ts).
    {
      kind: 'container',
      vcpu: size.vcpu,
      gib: size.gib,
      upTo: size === SERVICE_TERMS.console.heavy,
    }
  );
}

function agentsFact({ code, column }: FactContext): Fact {
  // Hosted MCP runs in the console's container and follows its plan, so it is metered like the
  // console (consoleMinutes). The local `rdc mcp` runs on every plan; the row's tip says so.
  if (!hasConsole(code)) return { kind: 'notIncluded' };
  const minutes = consoleMinutes(column);
  return minutes === null ? { kind: 'noTimeLimit' } : { kind: 'minutesPerDay', n: minutes };
}

function aiFact({ code }: FactContext): Fact {
  if (!hasConsole(code)) return { kind: 'notIncluded' };
  const credits = (SERVICE_TERMS.aiCreditPlans as readonly PlanCode[]).includes(code);
  return credits ? lines({ kind: 'ownKey' }, { kind: 'credits' }) : { kind: 'ownKey' };
}

function slaFact({ code, isFreePro }: FactContext): Fact {
  if (isFreePro || !(SERVICE_TERMS.sla.plans as readonly PlanCode[]).includes(code)) {
    return { kind: 'notIncluded' };
  }
  return lines(
    { kind: 'uptime', percent: SERVICE_TERMS.sla.uptimePercent },
    { kind: 'serviceCredits' }
  );
}

function graceFact({ code, isFree, isFreePro }: FactContext): Fact {
  // The Free plan is the floor itself, and the Free license has no subscription.
  if (isFree || code === SUBSCRIPTION_CONFIG.degradedPlan) return { kind: 'notApplicable' };
  // Enterprise is bought through a partner, whose contract sets the terms.
  if (code === 'ENTERPRISE') return { kind: 'quoted' };
  const restore: Fact = { kind: 'restoreDays', days: SERVICE_TERMS.lapse.hostedRestoreDays };
  if (isFreePro) return lines({ kind: 'eligibilityEnds' }, restore);
  return lines({ kind: 'unpaidGrace', days: SERVICE_TERMS.lapse.unpaidGraceDays }, restore);
}

function byoAiKeyFact({ code }: FactContext): Fact {
  // PLAN-console-ai-providers.md D4: ten provider presets, the key a secret of the
  // customer's config that the account Worker never sees, so Rediacc never charges for it
  // (said once, in the section note and the row tip). Without an account there is no
  // console, so the key works in the local rdc and MCP only.
  return hasConsole(code) ? { kind: 'keyEverywhere' } : { kind: 'keyLocal' };
}

/** One function per row, each reading the constants for one column. */
const FACTS: Readonly<Record<RowId, (ctx: FactContext) => Fact>> = {
  machines: machinesFact,
  repositories: repositoriesFact,
  repoSize: repoSizeFact,
  setups: setupsFact,
  checkpoints: checkpointsFact,
  users: usersFact,
  backupStorage: backupStorageFact,
  // Checked on the code itself, not on isFree, so the type narrows past FREE (it has no store table row).
  destinations: ({ code }) =>
    code === 'FREE'
      ? { kind: 'localOnly' }
      : { kind: 'count', n: SERVICE_TERMS.backupStores[code] },
  forensics: forensicsFact,
  cpus: ({ limits }) =>
    limits.maxCpusPerMachine === null
      ? { kind: 'unlimited' }
      : { kind: 'count', n: limits.maxCpusPerMachine },
  passes: passesFact,
  retention: ({ code }) => retentionFact(code),
  window: windowFact,
  offline: offlineFact,
  console: consoleFact,
  agents: agentsFact,
  ai: aiFact,
  sla: slaFact,
  grace: graceFact,
  // Rediacc runs on the customer's own machines on every plan; it hosts none of them.
  byoServers: () => ({ kind: 'included' }),
  // PLAN-sma-onprem-ai.md: `rdc server install --ai` sizes a catalog model to the GPU's free
  // VRAM (AI_MODE in the Rediaccfile), offline bundles included. The plan gates no tier.
  byoGpu: () => ({ kind: 'included' }),
  // Any S3-compatible bucket, never metered by size (backup-store-registry.ts
  // backupStoreMetersBytes); the Free license has no account, so its backups stay local.
  byoBackup: ({ isFree }) => (isFree ? { kind: 'localOnly' } : { kind: 'anyS3' }),
  byoAiKey: byoAiKeyFact,
  orgSso: ({ code }) => flag(PLAN_FEATURES[code].orgSso),
  // No plan flag: the console shows audit to paid orgs (audit-visibility.service.ts reads PLAN_METADATA.paid).
  auditLog: ({ code }) => flag(PLAN_METADATA[code].paid),
  domainsJit: ({ code }) => flag(MERGED_FLAGS.domainsJit.every((f) => PLAN_FEATURES[code][f])),
  ssoDirectory: ({ code }) => flag(MERGED_FLAGS.ssoDirectory.every((f) => PLAN_FEATURES[code][f])),
};

/** One cell of the table as a fact, read from the constants. */
export function factFor(row: RowId, column: ColumnId): Fact {
  const { code, basis } = COLUMN_DEFS[column];
  return FACTS[row]({
    code,
    column,
    limits: limitsOf(column),
    isFree: code === 'FREE',
    isFreePro: basis === 'free-eligible',
  });
}

function sameFact(a: Fact, b: Fact): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** A run of adjacent columns that say the same thing: drawn as one band across them. */
export interface MergeRun {
  /** Index into `columns` of the run's first cell. */
  from: number;
  span: number;
}

/** A tail run (every column but the first, No account) is drawn only when it is this long. */
const MIN_TAIL_RUN = 4;

/**
 * Where a fold row's cells may be drawn as one band: every column but the first (No account)
 * when those agree and No account differs. A row where every plan agrees (your servers, your
 * GPU) is not merged: its marks read at a glance cell by cell, like any other row. Anything
 * else (a staircase that steps up by plan) is null and keeps its own cells. The facts are plain
 * data, so equal JSON is equal meaning; each cell keeps its own words (Cell.text, data-v), the
 * band is only how they are drawn.
 */
export function mergeRun(row: RowId, columns: readonly ColumnId[]): MergeRun | null {
  const facts = columns.map((col) => factFor(row, col));
  if (facts.length < 2) return null;
  if (facts.every((fact) => sameFact(fact, facts[0]))) return null;
  const tail = facts.slice(1);
  if (tail.length >= MIN_TAIL_RUN && tail.every((fact) => sameFact(fact, tail[0]))) {
    return { from: 1, span: tail.length };
  }
  return null;
}

/**
 * The fold's sections in staircase order: inside each section a row sorts by the first tier
 * that has it, so the marks step down and to the right. The sort is stable, so rows that start
 * on the same tier keep the order above.
 */
const staircase = (rows: readonly RowId[]): readonly RowId[] =>
  [...rows].sort((a, b) => firstTier(a) - firstTier(b));
export const FOLD_SECTIONS: Readonly<Record<FoldSection, readonly RowId[]>> = {
  usage: staircase(FOLD_SECTION_ROWS.usage),
  byo: staircase(FOLD_SECTION_ROWS.byo),
  backup: staircase(FOLD_SECTION_ROWS.backup),
  console: staircase(FOLD_SECTION_ROWS.console),
  access: staircase(FOLD_SECTION_ROWS.access),
  service: staircase(FOLD_SECTION_ROWS.service),
};

/** The worked example: the most Professional licences sold self-serve, scaled per licence. */
export function workedExample(): { licenses: number; repositories: number; setups: number } {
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

// ---------------------------------------------------------------------------
// Words and marks
// ---------------------------------------------------------------------------

export type Translate = (key: string, params?: Record<string, string | number>) => string;

export interface Formatters {
  number: (n: number) => string;
  money: (usd: number) => string;
}

export function formattersFor(lang: string): Formatters {
  const locale = lang === 'en' ? 'en-US' : lang;
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const money = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
  return { number: (n) => num.format(n), money: (n) => money.format(n) };
}

const V = 'pages.pricing.table.values';

function sizeText(gb: number, t: Translate, f: Formatters): string {
  if (gb >= 1024 && gb % 1024 === 0) return t(`${V}.tb`, { n: f.number(gb / 1024) });
  return t(`${V}.gb`, { n: f.number(gb) });
}

function perLicenseText(value: string, perLicense: boolean | undefined, t: Translate): string {
  return perLicense ? t(`${V}.perLicense`, { value }) : value;
}

/** An Enterprise default a quote may raise: "Set in your quote (default <value>)". */
function quoteDefaultText(value: string, isRaisable: boolean | undefined, t: Translate): string {
  return isRaisable ? t(`${V}.quoteDefault`, { value }) : value;
}

/** A fact in words. Every key is spelled out so the key-usage gates can see it. */
export function renderFact(fact: Fact, t: Translate, f: Formatters): string {
  switch (fact.kind) {
    case 'count':
      return quoteDefaultText(
        perLicenseText(f.number(fact.n), fact.perLicense, t),
        fact.raisable,
        t
      );
    case 'freeProUsers':
      return t(`${V}.freeProUsers`, { n: f.number(fact.n), special: f.number(fact.special) });
    case 'range':
      return t(`${V}.range`, { min: f.number(fact.min), max: f.number(fact.max) });
    case 'atLeast':
      return t(`${V}.atLeast`, { n: f.number(fact.n) });
    case 'size':
      return quoteDefaultText(
        perLicenseText(sizeText(fact.gb, t, f), fact.perLicense, t),
        fact.raisable,
        t
      );
    case 'hosted':
      if (fact.raisable) return t(`${V}.hostedQuoteDefault`, { size: sizeText(fact.gb, t, f) });
      return perLicenseText(
        t(`${V}.hosted`, { size: sizeText(fact.gb, t, f) }),
        fact.perLicense,
        t
      );
    case 'unlimited':
      return t(`${V}.unlimited`);
    case 'quoted':
      return t(`${V}.quoted`);
    case 'included':
      return t(`${V}.included`);
    case 'notIncluded':
      return t(`${V}.notIncluded`);
    case 'notApplicable':
      return t(`${V}.notApplicable`);
    case 'ownStorage':
      return t(`${V}.ownStorage`);
    case 'localOnly':
      return t(`${V}.localOnly`);
    case 'freeMachines':
      return t(`${V}.freeMachines`, { perMachine: f.number(fact.perMachine) });
    case 'freeRepositories':
      return t(`${V}.freeRepositories`, { n: f.number(fact.perMachine) });
    case 'fairUse':
      return t(`${V}.fairUse`);
    case 'noAccountNeeded':
      return t(`${V}.noAccountNeeded`);
    case 'checkpointFreeLicense':
      return t(`${V}.checkpointFreeLicense`, { perMachine: f.number(fact.perMachine) });
    case 'checkpointSetup':
      return t(`${V}.checkpointSetup`);
    case 'notNeeded':
      return t(`${V}.notNeeded`);
    case 'pass':
      return t(`${V}.pass`, { cpus: f.number(fact.cpus) });
    case 'passPrice':
      return t(`${V}.passPrice`, {
        monthly: f.money(fact.monthlyUsd),
        annual: f.money(fact.annualUsd),
      });
    case 'days':
      return t(`${V}.days`, { days: f.number(fact.days) });
    case 'defaultDays':
      return t(`${V}.defaultDays`, { days: f.number(fact.days) });
    case 'window':
      return fact.hours % 24 === 0 && fact.hours > 72
        ? t(`${V}.days`, { days: f.number(fact.hours / 24) })
        : t(`${V}.hours`, { n: f.number(fact.hours) });
    case 'retention':
      return retentionParts(fact, t, f).join(' · ');
    case 'keepAll':
      return t(`${V}.retention.keepAll`);
    case 'minutesPerDay':
      return t(`${V}.minutesPerDay`, { n: f.number(fact.n) });
    case 'noTimeLimit':
      return t(`${V}.noTimeLimit`);
    case 'container':
      return fact.upTo
        ? t(`${V}.containerUpTo`, { vcpu: f.number(fact.vcpu), gib: f.number(fact.gib) })
        : t(`${V}.container`, { vcpu: f.number(fact.vcpu), gib: f.number(fact.gib) });
    case 'ownKey':
      return t(`${V}.ownKey`);
    case 'credits':
      return t(`${V}.credits`);
    case 'uptime':
      return t(`${V}.uptime`, { percent: f.number(fact.percent) });
    case 'serviceCredits':
      return t(`${V}.serviceCredits`);
    case 'unpaidGrace':
      return t(`${V}.unpaidGrace`, { days: f.number(fact.days) });
    case 'eligibilityEnds':
      return t(`${V}.eligibilityEnds`);
    case 'restoreDays':
      return t(`${V}.restoreDays`, { days: f.number(fact.days) });
    case 'anyS3':
      return t(`${V}.anyS3`);
    case 'keyLocal':
      return t(`${V}.keyLocal`);
    case 'keyEverywhere':
      return t(`${V}.keyEverywhere`);
    case 'lines':
      return fact.lines.map((line) => renderFact(line, t, f)).join('; ');
  }
}

function retentionParts(
  fact: Extract<Fact, { kind: 'retention' }>,
  t: Translate,
  f: Formatters
): string[] {
  const words: Record<RetentionPart['knob'], string> = {
    latest: t(`${V}.retention.latest`),
    daily: t(`${V}.retention.daily`),
    weekly: t(`${V}.retention.weekly`),
    monthly: t(`${V}.retention.monthly`),
    yearly: t(`${V}.retention.yearly`),
  };
  const parts = fact.parts.map((p) => `${f.number(p.n)} ${words[p.knob]}`);
  return fact.unlimitedLatest ? [t(`${V}.retention.unlimitedLatest`), ...parts] : parts;
}

/** One line of a cell: words, optionally muted, optionally split into unbreakable parts. */
export interface CellLine {
  text: string;
  parts?: string[];
  muted?: boolean;
}

/**
 * What the page draws in a cell. `text` is always the full value in words: the visually hidden
 * label of a mark, and the key the phone's "Show differences only" compares.
 */
export type Cell =
  | { type: 'yes'; text: string }
  | { type: 'no'; text: string }
  | { type: 'text'; text: string; lines: CellLine[]; tip?: string };

function lineOf(fact: Fact, t: Translate, f: Formatters): CellLine {
  const text = renderFact(fact, t, f);
  switch (fact.kind) {
    case 'noAccountNeeded':
    case 'notNeeded':
    case 'notApplicable':
      return { text, muted: true };
    case 'retention':
      return { text, parts: retentionParts(fact, t, f) };
    default:
      return { text };
  }
}

/** One cell as the page draws it. */
export function renderCell(row: RowId, col: ColumnId, t: Translate, f: Formatters): Cell {
  const fact = factFor(row, col);
  const text = renderFact(fact, t, f);
  if (fact.kind === 'included') return { type: 'yes', text };
  if (fact.kind === 'notIncluded') return { type: 'no', text };
  const cellLines =
    fact.kind === 'lines' ? fact.lines.map((l) => lineOf(l, t, f)) : [lineOf(fact, t, f)];
  if (fact.kind === 'freeRepositories') {
    return {
      type: 'text',
      text,
      lines: cellLines,
      tip: t(`${V}.freeRepositoriesTip`, { gb: f.number(fact.repoSizeGb) }),
    };
  }
  return { type: 'text', text, lines: cellLines };
}

/** How a merged run is drawn: the run's one value, with a check when the cells are Included. */
export interface MergeBand extends MergeRun {
  mark: boolean;
  label: string;
}

/**
 * The band of a fold row, or null: the run's one value, drawn once across its columns. The
 * band is aria-hidden: the cells under it keep their own words for screen readers.
 */
export function mergeBand(
  row: RowId,
  columns: readonly ColumnId[],
  t: Translate,
  f: Formatters
): MergeBand | null {
  const run = mergeRun(row, columns);
  if (!run) return null;
  const cell = renderCell(row, columns[run.from], t, f);
  return { ...run, mark: cell.type === 'yes', label: cell.text };
}

/** The row labels and their hints: every row has one. Each key literal. */
export interface RowText {
  label: string;
  tip: string;
  /** A small grey example under the label, visible without hovering. */
  example?: string;
  /** The caption of the hint's picture (rows that have one: see repository-picture.ts). */
  caption?: string;
}

export function rowLabel(row: RowId, t: Translate, f: Formatters): RowText {
  const R = 'pages.pricing.table.rows';
  const labels: Record<RowId, () => RowText> = {
    machines: () => ({
      label: t(`${R}.machines.label`),
      tip: t(`${R}.machines.tip`, { hours: f.number(MACHINE_AUTO_RELEASE_HOURS) }),
    }),
    repositories: () => ({
      label: t(`${R}.repositories.label`),
      tip: t(`${R}.repositories.tip`),
      example: t(`${R}.repositories.example`),
      caption: t(`${R}.repositories.caption`),
    }),
    repoSize: () => ({
      label: t(`${R}.repoSize.label`),
      tip: t(`${R}.repoSize.tip`),
      example: t(`${R}.repoSize.example`),
    }),
    setups: () => ({ label: t(`${R}.setups.label`), tip: t(`${R}.setups.tip`) }),
    checkpoints: () => ({
      label: t(`${R}.checkpoints.label`),
      tip: t(`${R}.checkpoints.tip`),
    }),
    users: () => ({ label: t(`${R}.users.label`), tip: t(`${R}.users.tip`) }),
    backupStorage: () => ({
      label: t(`${R}.backupStorage.label`),
      tip: t(`${R}.backupStorage.tip`),
    }),
    destinations: () => ({
      label: t(`${R}.destinations.label`),
      tip: t(`${R}.destinations.tip`),
    }),
    cpus: () => ({ label: t(`${R}.cpus.label`), tip: t(`${R}.cpus.tip`) }),
    passes: () => ({
      label: t(`${R}.passes.label`),
      tip: t(`${R}.passes.tip`, {
        perMachine: f.number(LARGE_MACHINE_PASS.maxPassesPerMachine),
        machines: f.number(LARGE_MACHINE_PASS.maxMachinesWithPassesPerSubscription),
      }),
    }),
    forensics: () => ({ label: t(`${R}.forensics.label`), tip: t(`${R}.forensics.tip`) }),
    retention: () => ({ label: t(`${R}.retention.label`), tip: t(`${R}.retention.tip`) }),
    window: () => ({ label: t(`${R}.window.label`), tip: t(`${R}.window.tip`) }),
    console: () => ({ label: t(`${R}.console.label`), tip: t(`${R}.console.tip`) }),
    agents: () => ({ label: t(`${R}.agents.label`), tip: t(`${R}.agents.tip`) }),
    ai: () => ({
      label: t(`${R}.ai.label`),
      // Whole credits per dollar ("1,000 credits = 1 USD"): one credit is a fraction of a cent, which a number formatter rounds to 0.
      tip: t(`${R}.ai.tip`, {
        credits: f.number(creditsPerUsd()),
        usd: f.number(1),
        months: f.number(SERVICE_TERMS.aiCreditLotMonths),
      }),
    }),
    orgSso: () => ({ label: t(`${R}.orgSso.label`), tip: t(`${R}.orgSso.tip`) }),
    domainsJit: () => ({ label: t(`${R}.domainsJit.label`), tip: t(`${R}.domainsJit.tip`) }),
    auditLog: () => ({ label: t(`${R}.auditLog.label`), tip: t(`${R}.auditLog.tip`) }),
    ssoDirectory: () => ({
      label: t(`${R}.ssoDirectory.label`),
      tip: t(`${R}.ssoDirectory.tip`),
    }),
    offline: () => ({ label: t(`${R}.offline.label`), tip: t(`${R}.offline.tip`) }),
    sla: () => ({ label: t(`${R}.sla.label`), tip: t(`${R}.sla.tip`) }),
    byoServers: () => ({ label: t(`${R}.byoServers.label`), tip: t(`${R}.byoServers.tip`) }),
    byoGpu: () => ({ label: t(`${R}.byoGpu.label`), tip: t(`${R}.byoGpu.tip`) }),
    byoBackup: () => ({ label: t(`${R}.byoBackup.label`), tip: t(`${R}.byoBackup.tip`) }),
    byoAiKey: () => ({ label: t(`${R}.byoAiKey.label`), tip: t(`${R}.byoAiKey.tip`) }),
    grace: () => ({
      label: t(`${R}.grace.label`),
      tip: t(`${R}.grace.tip`, {
        due: f.number(SERVICE_TERMS.lapse.invoiceDueDays),
        grace: f.number(SERVICE_TERMS.lapse.unpaidGraceDays),
      }),
    }),
  };
  return labels[row]();
}
