/**
 * The hint line the CLI appends to a licence refusal of the abuse controls (operator decisions 2026-12-17). The server
 * judges every case; the CLI only names the way forward for the code it got back, so nothing here can refuse work.
 */
import { MACHINE_AUTO_RELEASE_HOURS } from '@rediacc/shared/subscription';
import { LICENSE_RULE_VALUES } from '@rediacc/shared/subscription/license-rule-values';
import { t } from '../../i18n/index.js';

/** The repository, or its lineage, belongs to another organization; `details.transfer` is true for a paid org. */
export const REPOSITORY_BOUND_ELSEWHERE = 'REPOSITORY_BOUND_ELSEWHERE';
/** A declared fork whose lineage belongs to another organization. */
export const REPOSITORY_LINEAGE_MISMATCH = 'REPOSITORY_LINEAGE_MISMATCH';
/** Root suspended the org's no-charge limits. */
export const FREE_LIMITS_SUSPENDED = 'FREE_LIMITS_SUSPENDED';
/** A Free plan renewal over the machine limit (renet reports it as the renewal's code). */
export const RENEWAL_OVER_MACHINE_LIMIT = 'RENEWAL_OVER_MACHINE_LIMIT';
/** An older licence presented from a second machine (renet reports it as the renewal's code). */
export const LICENSE_SUPERSEDED = 'LICENSE_SUPERSEDED';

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
    case RENEWAL_OVER_MACHINE_LIMIT:
      return t('errors.subscription.renewalOverMachineLimitHint', {
        softLandingDays: LICENSE_RULE_VALUES.softLandingDays,
        slotHoldHours: MACHINE_AUTO_RELEASE_HOURS,
      });
    case LICENSE_SUPERSEDED:
      return t('errors.subscription.licenseSupersededHint');
    default:
      return null;
  }
}
