/**
 * Application-wide constants
 */
import {
  WK_CONTACT_EMAIL,
  WK_GH_REPO,
  WK_SITE_ORIGIN,
} from '@rediacc/shared/config/well-known.generated';
import { LEGAL_ENTITY } from '@rediacc/shared/legal/entity.generated';

/**
 * Primary contact email for Rediacc
 * Used across the website for forms, structured data, and contact information
 */
export const CONTACT_EMAIL = WK_CONTACT_EMAIL;

/**
 * Primary site URL
 * Used as fallback for RSS feeds and other canonical URL references
 */
export const SITE_URL = import.meta.env.PUBLIC_SITE_URL ?? WK_SITE_ORIGIN;

/**
 * The registered address for mandatory website disclosures in Estonia, with the country named in English.
 * Every other legal company detail is read straight from `LEGAL_ENTITY` (@rediacc/shared/legal/entity.generated),
 * which `./run.sh legal-entity sync` projects from the vault.
 */
export const COMPANY_REGISTERED_ADDRESS = `${LEGAL_ENTITY.registeredAddress}, ${
  new Intl.DisplayNames(['en'], { type: 'region' }).of(LEGAL_ENTITY.countryCode) ??
  LEGAL_ENTITY.countryCode
}`;

/**
 * GitHub repository path for fetching releases
 */
export const GITHUB_REPO = WK_GH_REPO;

// Alone in a module without data: scripts of the pages read them (config/links.ts).
export { ACCOUNT_PATH, EXTERNAL_LINKS } from './links';
