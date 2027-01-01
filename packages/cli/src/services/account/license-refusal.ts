/**
 * The hint line the CLI appends to a licence refusal of the abuse controls (operator decisions 2026-12-17). The server
 * judges every case; the CLI only names the way forward for the code it got back, so nothing here can refuse work.
 */
import { t } from '../../i18n/index.js';

/** The repository, or its lineage, belongs to another organization; `details.transfer` is true for a paid org. */
export const REPOSITORY_BOUND_ELSEWHERE = 'REPOSITORY_BOUND_ELSEWHERE';
/** A declared fork whose lineage belongs to another organization. */
export const REPOSITORY_LINEAGE_MISMATCH = 'REPOSITORY_LINEAGE_MISMATCH';
/** Root suspended the org's no-charge limits. */
export const FREE_LIMITS_SUSPENDED = 'FREE_LIMITS_SUSPENDED';
/** An older licence presented from a second machine (renet reports it as the renewal's code). */
export const LICENSE_SUPERSEDED = 'LICENSE_SUPERSEDED';

/** The refusals of new work by the number of machines (licensed-machines.ts has their sentences). */
const MACHINE_RULE_CODES: ReadonlySet<string> = new Set([
  'NEW_MACHINES_REACHED',
  'MACHINE_OVER_PLAN',
  'ACCOUNT_OVER_PLAN',
  'MACHINE_REMOVED',
]);

/** Whether a refusal is one of the machine rule, which another try does not change. */
export const isMachineRefusal = (code: string | undefined): code is string =>
  code !== undefined && MACHINE_RULE_CODES.has(code);

/**
 * The hint text for a refusal code, or null when the code has none here. Each key is a literal t() call so the CLI key
 * usage gate sees it.
 */
export function abuseRefusalHint(
  code: string | undefined,
  details?: Record<string, unknown>
): string | null {
  switch (code) {
    case REPOSITORY_BOUND_ELSEWHERE:
      return details?.transfer === true
        ? t('errors.subscription.boundElsewhereTransferHint')
        : t('errors.subscription.boundElsewhereHint');
    case REPOSITORY_LINEAGE_MISMATCH:
      return t('errors.subscription.lineageMismatchHint');
    case FREE_LIMITS_SUSPENDED:
      return t('errors.subscription.freeLimitsSuspendedHint');
    case LICENSE_SUPERSEDED:
      return t('errors.subscription.licenseSupersededHint');
    default:
      return null;
  }
}
