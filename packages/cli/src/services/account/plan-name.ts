/**
 * The localized public name of a plan, for text shown to people. JSON output, telemetry and the
 * account API keep the raw plan code; only the human-readable lines go through here. The name ids
 * come from the shared planNameId(), and each id maps to its own literal key so the key-usage gate
 * sees every one.
 */
import { planNameId } from '@rediacc/shared/subscription';
import { t } from '../../i18n/index.js';

export function planName(
  planCode: string | null | undefined,
  pricingBasis?: string | null
): string {
  switch (planNameId(planCode, pricingBasis)) {
    case 'FREE':
      return t('commands.plan.names.free');
    case 'COMMUNITY':
      return t('commands.plan.names.community');
    case 'PROFESSIONAL_FREE':
      return t('commands.plan.names.professionalFree');
    case 'PROFESSIONAL':
      return t('commands.plan.names.professional');
    case 'BUSINESS':
      return t('commands.plan.names.business');
    case 'ENTERPRISE':
      return t('commands.plan.names.enterprise');
    default:
      return String(planCode ?? '');
  }
}
