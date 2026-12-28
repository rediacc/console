/** When the work on Rediacc began, and when its company was registered. */
import { LEGAL_ENTITY } from '@rediacc/shared/legal/entity.generated';

/** The first year of the work on the product, as the footer names it. */
export const WORK_SINCE = '2023';

/** The day of the entry, by register number: another company of the record must not inherit the date. */
const REGISTERED_ON: Readonly<Record<string, string>> = { '17363830': '2025-11-03' };

export const COMPANY_REGISTERED_ON: string | undefined = REGISTERED_ON[LEGAL_ENTITY.registryCode];
