/**
 * The places closed by European Union law for our product, also for free: Russia (Regulation 833/2014), Belarus
 * (765/2006) and North Korea (2017/1509). Operator's ruling of 2026-12-23: no download, sign-up, licence or paid order
 * there; documentation and public code stay open.
 *
 * What counts is the country of the network address, never a nationality or a language. An unknown country and Tor pass: the
 * law asks for simple checks, and nobody hunts VPNs. The one list for every door: the website Worker, the account server and,
 * held equal by a test, the Cloudflare rule in front of the release files (.ci/config/cf-waf-rules.json).
 *
 * This module imports only the words beside it, so a Worker can bundle it from the source.
 */
import words from './download-refusal.json' with { type: 'json' };

export const CLOSED_PLACES = ['RU', 'BY', 'KP'] as const;

/** The answer at every closed door: status 451 with this code, and `details: {country, door}`. */
export const CLOSED_PLACE_STATUS = 451;
export const CLOSED_PLACE_CODE = 'COUNTRY_CLOSED';
export type ClosedDoor = 'download' | 'signup' | 'licence';

/** Whether a two-letter country, as Cloudflare reports it, is closed. */
export function isClosedPlace(country: string | null | undefined): boolean {
  return !!country && (CLOSED_PLACES as readonly string[]).includes(country.toUpperCase());
}

/**
 * What somebody states at sign-up and before a Free License. The proof keeps the version; a changed wording is a new
 * version. A test holds the words equal to the portal and the command-line tool.
 */
export const PLACE_STATEMENT = {
  version: '2026-12-23',
  text: 'I am not in Russia, Belarus or North Korea, I do not sign up for an organization there, and I will not use the software there.',
} as const;

/**
 * The answer to a download from a closed place, in English and German. Every line is a comment for a shell: an install
 * command pipes what it gets into one.
 */
export const DOWNLOAD_REFUSAL = [words.en, words.de]
  .map((lines) => lines.map((line) => `# ${line}\n`).join(''))
  .join('#\n');
