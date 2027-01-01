import { type PlanCode } from './types.js';

/** The six GFS retention knobs, as a plan states them. */
export interface BackupRetentionKnobs {
  keepLast: number | null;
  keepHourly: number | null;
  keepDaily: number | null;
  keepWeekly: number | null;
  keepMonthly: number | null;
  keepYearly: number | null;
}

/**
 * Per-plan backup retention: the policy a lineage gets when no row is declared
 * (`default`), and the most a declared policy may ask for (`limit`).
 *
 * A limit of `null` leaves that knob uncapped (the storage quota still bounds
 * the bytes); `0` means the plan does not offer the knob, so any positive value
 * is refused. Kept beside PLAN_LIMITS rather than inside it because
 * PLAN_LIMITS is a flat number map that the generated subscription schema and
 * renet's schema test read as `map[string]map[string]int`.
 *
 * `allowKeepAll` says whether a declared policy with every knob unset (keep
 * every snapshot, bounded only by the storage quota) is offered. COMMUNITY
 * does not offer it.
 */
export const PLAN_BACKUP_RETENTION: Record<
  PlanCode,
  { default: BackupRetentionKnobs; limit: BackupRetentionKnobs; allowKeepAll: boolean }
> = {
  FREE: {
    default: {
      keepLast: 0,
      keepHourly: 0,
      keepDaily: 0,
      keepWeekly: 0,
      keepMonthly: 0,
      keepYearly: 0,
    },
    limit: {
      keepLast: 0,
      keepHourly: 0,
      keepDaily: 0,
      keepWeekly: 0,
      keepMonthly: 0,
      keepYearly: 0,
    },
    allowKeepAll: false,
  },
  COMMUNITY: {
    default: {
      keepLast: 3,
      keepHourly: null,
      keepDaily: 7,
      keepWeekly: null,
      keepMonthly: null,
      keepYearly: null,
    },
    limit: {
      keepLast: 3,
      keepHourly: 0,
      keepDaily: 7,
      keepWeekly: 0,
      keepMonthly: 0,
      keepYearly: 0,
    },
    allowKeepAll: false,
  },
  PROFESSIONAL: {
    default: {
      keepLast: 7,
      keepHourly: null,
      keepDaily: 7,
      keepWeekly: 4,
      keepMonthly: 6,
      keepYearly: null,
    },
    limit: {
      keepLast: null,
      keepHourly: null,
      keepDaily: 7,
      keepWeekly: 4,
      keepMonthly: 6,
      keepYearly: 0,
    },
    allowKeepAll: true,
  },
  BUSINESS: {
    default: {
      keepLast: 7,
      keepHourly: null,
      keepDaily: 14,
      keepWeekly: 8,
      keepMonthly: 12,
      keepYearly: 1,
    },
    limit: {
      keepLast: null,
      keepHourly: null,
      keepDaily: 14,
      keepWeekly: 8,
      keepMonthly: 12,
      keepYearly: 1,
    },
    allowKeepAll: true,
  },
  ENTERPRISE: {
    default: {
      keepLast: 7,
      keepHourly: null,
      keepDaily: 30,
      keepWeekly: 12,
      keepMonthly: 24,
      keepYearly: 7,
    },
    limit: {
      keepLast: null,
      keepHourly: null,
      keepDaily: 30,
      keepWeekly: 12,
      keepMonthly: 24,
      keepYearly: 7,
    },
    allowKeepAll: true,
  },
} as const;

/**
 * The keep-within window a plan offers (D-retention, decision O3): `defaultSeconds` is what a
 * strategy with a declared target gets when it names none (null where the plan has no cloud
 * backup), `limitSeconds` the most a declared policy may ask for (0 means the plan does not offer
 * the knob). A separate table from PLAN_BACKUP_RETENTION because that one counts snapshots and
 * this one counts time. COMMUNITY's limit forbids `keepHourly`, so allowing a window there is a
 * real change in what that plan can keep.
 */
export const PLAN_BACKUP_KEEP_WITHIN: Record<
  PlanCode,
  { defaultSeconds: number | null; limitSeconds: number }
> = {
  FREE: { defaultSeconds: null, limitSeconds: 0 },
  COMMUNITY: { defaultSeconds: 24 * 3600, limitSeconds: 24 * 3600 },
  PROFESSIONAL: { defaultSeconds: 24 * 3600, limitSeconds: 72 * 3600 },
  BUSINESS: { defaultSeconds: 48 * 3600, limitSeconds: 7 * 24 * 3600 },
  ENTERPRISE: { defaultSeconds: 72 * 3600, limitSeconds: 30 * 24 * 3600 },
} as const;

/**
 * The window above the plan's limit, or undefined when it fits. An unknown plan has no limit, like
 * every other retention knob (retentionAbovePlan in the account's backup-gc service).
 */
export function keepWithinAbovePlan(
  planCode: string | null | undefined,
  requestedSeconds: number
): { knob: 'keepWithinSeconds'; requested: number; limit: number } | undefined {
  if (!planCode || !Object.hasOwn(PLAN_BACKUP_KEEP_WITHIN, planCode)) return undefined;
  const limit = PLAN_BACKUP_KEEP_WITHIN[planCode as PlanCode].limitSeconds;
  return requestedSeconds > limit
    ? { knob: 'keepWithinSeconds', requested: requestedSeconds, limit }
    : undefined;
}
