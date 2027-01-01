/**
 * The text an owner or administrator accepts before an organization may call Rediacc AI (the operator's decision of
 * 2026-12-24): one acceptance per organization and version, recorded by the account server
 * (private/account/src/services/consent/ai-consent.service.ts) and enforced by the credit ledger, which refuses every
 * reservation without one (workers/account/src/credit-ledger.ts).
 *
 * Any change to a text, a translation included, needs a new version: the ledger compares the version it was told with
 * AI_CONSENT_VERSION in its own code, so every organization is asked again. `consent_texts` of
 * .ci/config/rediacc-ai.json holds the hash of each version and says whether it is final.
 * While nobody has called the version final, rediacc_ci.deploy.proxy_configs refuses a production config that switches
 * Rediacc AI on. A bench may show it.
 *
 * The texts themselves are not in this public package: they are in private/account/src/services/consent/ai-consent-texts.json,
 * which only the account server loads. Everybody else needs the version alone. The test that holds a text against its
 * hash is beside them (private/account/tests/unit/ai-consent-texts.test.ts).
 */

/** The kind of the record in `consent_records`. */
export const AI_CONSENT_KIND = 'rediacc-ai';

/** The version in force, a whole number from 1. */
export const AI_CONSENT_VERSION = 5;

/** The text as it is shown: the heading, its paragraphs and the label of the box, which starts unticked. */
export interface AiConsentText {
  title: string;
  body: readonly string[];
  /** Plain text, without any markup. */
  checkbox: string;
}
