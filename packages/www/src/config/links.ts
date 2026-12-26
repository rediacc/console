/** Addresses that scripts of the pages read. Apart from config/constants.ts, whose company details would come along. */
import { WK_CLOUD_ORIGIN } from '@rediacc/shared/config/well-known.generated';

/**
 * External Links
 * Centralized configuration for important external URLs
 */
export const EXTERNAL_LINKS = {
  /**
   * Schedule Consultation - Outlook Booking Page
   * Used for high-intent CTAs (pricing, solutions, sales contact)
   * Update this URL when changing scheduling platforms
   */
  SCHEDULE_CONSULTATION: `${WK_CLOUD_ORIGIN}/apps/calendar/appointment/kqpjP6qdYT63`,
} as const;

/**
 * Local path to the account portal SPA.
 * On marketing hosts this path is intercepted by BaseLayout and opens the
 * region picker; on portal/on-prem hosts it navigates directly.
 */
export const ACCOUNT_PATH = '/account/';
