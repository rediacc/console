/**
 * The plan table's facts: one function per row reads the shared plan constants for one column
 * and answers a language-free fact (plan-table.ts holds the columns, rows, terms and fact types).
 */
import type { PlanCode } from '@rediacc/shared/subscription';
import {
  FREE_PROFESSIONAL_SPECIAL_USER_CAP,
  getPerLicenceDimensions,
  getPlanBaseLimits,
  isEnterpriseQuoteRaisable,
  LARGE_MACHINE_PASS,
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
import {
  COLUMN_DEFS,
  type ColumnId,
  type Fact,
  FOLD_COLUMNS,
  FOLD_SECTION_ROWS,
  type FoldSection,
  GIB,
  MERGED_FLAGS,
  MONTHLY_RULE,
  type RetentionPart,
  type RowId,
  SERVICE_TERMS,
} from './plan-table';
import { AUDIENCE_FOLD_COLUMNS } from './size-it';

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
  const main: Fact = {
    kind: 'retention',
    parts,
    unlimitedLatest: limit.keepLast === null,
  };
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
    return {
      kind: 'freeMachines',
      perMachine: ONPREM_FREE_TIER_LIMITS.maxUnexpiredPerMachine,
    };
  }
  // Free Professional sells no licences: its machines active at once are the subscription's seeded ceiling
  // (FREE_PROFESSIONAL_MACHINES_AT_ONCE, operator decision 2026-12-17), and nothing scales with them.
  if (isFreePro)
    return {
      kind: 'count',
      n: PLAN_LIMIT_TABLE[code].freeEligibleActivations ?? 1,
    };
  const range = PLAN_LIMIT_TABLE[code].floatingLicences;
  if (range.max === null) return { kind: 'atLeast', n: range.min };
  if (range.min === range.max) return { kind: 'count', n: range.min };
  return { kind: 'range', min: range.min, max: range.max };
}

/**
 * Different machines a month (the monthly rule): per license on a paid plan, per machine slot on a plan provided at no
 * charge (the Free account's one slot, free Professional's FREE_PROFESSIONAL_MACHINES_AT_ONCE). The Free license has
 * no subscription, so the rule does not apply to it.
 */
function monthlyMachinesFact({ code, isFree, isFreePro }: FactContext): Fact {
  if (isFree) return { kind: 'notApplicable' };
  if (isFreePro) {
    return {
      kind: 'count',
      n: MONTHLY_RULE.perSlot * (PLAN_LIMIT_TABLE[code].freeEligibleActivations ?? 1),
    };
  }
  if (!PLAN_METADATA[code].paid) {
    return { kind: 'count', n: MONTHLY_RULE.perSlot * PLAN_LIMIT_TABLE[code].defaultActivations };
  }
  return { kind: 'count', n: MONTHLY_RULE.perLicense, perLicense: true };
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
  const restore: Fact = {
    kind: 'restoreDays',
    days: SERVICE_TERMS.lapse.hostedRestoreDays,
  };
  if (isFreePro) return lines({ kind: 'eligibilityEnds' }, restore);
  return lines({ kind: 'unpaidGrace', days: SERVICE_TERMS.lapse.unpaidGraceDays }, restore);
}

function byoAiKeyFact({ code }: FactContext): Fact {
  // PLAN-console-ai-providers.md D4: ten provider presets, the key a secret of the customer's config that the account Worker never sees, so Rediacc never charges for it (said once, in the section note and the row tip). Without an account there is no console, so the key works in the local rdc and MCP only.
  return hasConsole(code) ? { kind: 'keyEverywhere' } : { kind: 'keyLocal' };
}

/** One function per row, each reading the constants for one column. */
const FACTS: Readonly<Record<RowId, (ctx: FactContext) => Fact>> = {
  machines: machinesFact,
  monthlyMachines: monthlyMachinesFact,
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
  // Any S3-compatible bucket, never metered by size (backup-store-registry.ts
  // backupStoreMetersBytes); the Free license has no account, so its backups stay local.
  byoBackup: ({ isFree }) => (isFree ? { kind: 'localOnly' } : { kind: 'anyS3' }),
  byoAiKey: byoAiKeyFact,
  orgSso: ({ code }) => flag(PLAN_FEATURES[code].orgSso),
  // No plan flag: the console shows audit to paid orgs (audit-visibility.service.ts reads PLAN_METADATA.paid).
  auditLog: ({ code }) => flag(PLAN_METADATA[code].paid),
  // The binding is to an organization, so the no-account Free license has none (R1); every organization has it.
  repoOwnership: ({ isFree }) => (isFree ? { kind: 'notApplicable' } : { kind: 'repoOwnership' }),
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

/** The merged cells of a row in each view of the switch, each as the plans it covers. */
export interface RowRuns {
  all: ColumnId[][];
  you: ColumnId[][];
  teams: ColumnId[][];
}

/**
 * Neighbouring plans among `columns` that say the same thing share one cell. Facts are plain data and carry
 * everything a cell draws (each detail line, the tooltip's figure), so equal JSON is an equal cell. A check or a dash
 * is never merged: a mark is read under its own plan's name.
 */
export function mergeRuns(row: RowId, columns: readonly ColumnId[]): ColumnId[][] {
  const runs: ColumnId[][] = [];
  let last = '';
  for (const column of columns) {
    const fact = factFor(row, column);
    const isMark = fact.kind === 'included' || fact.kind === 'notIncluded';
    const key = isMark ? '' : JSON.stringify(fact);
    if (key !== '' && key === last) runs[runs.length - 1].push(column);
    else runs.push([column]);
    last = key;
  }
  return runs.filter((run) => run.length > 1);
}

/** The runs of every view, over the columns that view shows of a table's `columns`; null when no view merges. */
export function rowRuns(row: RowId, columns: readonly ColumnId[]): RowRuns | null {
  const shown = (audience: 'you' | 'teams') =>
    columns.filter((column) => AUDIENCE_FOLD_COLUMNS[audience].includes(column));
  const runs: RowRuns = {
    all: mergeRuns(row, columns),
    you: mergeRuns(row, shown('you')),
    teams: mergeRuns(row, shown('teams')),
  };
  return Object.values(runs).some((view) => view.length > 0) ? runs : null;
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
