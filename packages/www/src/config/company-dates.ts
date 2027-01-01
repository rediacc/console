/** When the work on Rediacc began, and when its company was registered. */
import { createHash } from 'node:crypto';
import { LEGAL_ENTITY } from '@rediacc/shared/legal/entity.generated';

/** The first year of the work on the product, as the footer names it. */
export const WORK_SINCE = '2023';

/** The day of the entry, by the SHA-256 of the register number: another company of the record must not inherit the date. */
const REGISTERED_ON: Readonly<Record<string, string>> = {
  '0918adc5dd408fc5511fd85194614ef2255fef19ef43f0dca69bde867d2f2da8': '2025-11-03',
};

export const COMPANY_REGISTERED_ON: string | undefined =
  REGISTERED_ON[createHash('sha256').update(LEGAL_ENTITY.registryCode).digest('hex')];
