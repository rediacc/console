/**
 * The text an owner or administrator accepts before an organization may call Rediacc AI (the operator's decision of
 * 2026-12-24): one acceptance per organization and version, recorded by the account server
 * (private/account/src/services/consent/ai-consent.service.ts) and enforced by the credit ledger, which refuses every
 * reservation without one (workers/account/src/credit-ledger.ts).
 *
 * Any change to a text, a translation included, needs a new version: the ledger compares the version it was told with
 * AI_CONSENT_VERSION in its own code, so every organization is asked again. `consent_texts` of
 * .ci/config/rediacc-ai.json holds the hash of each version and says whether it is final; the test keeps both in step.
 */

/** The kind of the record in `consent_records`. */
export const AI_CONSENT_KIND = 'rediacc-ai';

/** The version in force, a whole number from 1. */
export const AI_CONSENT_VERSION = 1;

/**
 * Marks a text that is not the lawyers' one. While any text carries it, or nobody has called the version final,
 * rediacc_ci.deploy.proxy_configs refuses a production config that switches Rediacc AI on. A bench may show it.
 */
export const AI_CONSENT_PLACEHOLDER = '[PLACEHOLDER: NOT THE FINAL TEXT]';

/** The text as it is shown: the heading, its paragraphs and the label of the box, which starts unticked. */
export interface AiConsentText {
  title: string;
  body: readonly string[];
  checkbox: string;
}

/** The languages the text exists in; any other is shown the English one, and the record says so. */
export const AI_CONSENT_TEXTS: Readonly<{ en: AiConsentText } & Record<string, AiConsentText>> = {
  // Replaced by the final text, in every language, once the partners' session sends it. Not to be translated before.
  en: {
    title: `Rediacc AI ${AI_CONSENT_PLACEHOLDER}`,
    body: [
      'This text stands in for the one the organization will accept before it uses Rediacc AI. It has no legal meaning and is shown on test servers only.',
      'The final text will name the companies that receive the chats, say what is sent to them, and have the organization confirm where it and its users are and who owns it.',
    ],
    checkbox: 'Accepted for this organization (test).',
  },
};

/** The text of `language`, or the English one, with the language it is really in. */
export function aiConsentText(language: string): { language: string; text: AiConsentText } {
  const own = Object.hasOwn(AI_CONSENT_TEXTS, language) ? AI_CONSENT_TEXTS[language] : undefined;
  return own ? { language, text: own } : { language: 'en', text: AI_CONSENT_TEXTS.en };
}

/** The text in one piece, as the record keeps it. */
export function aiConsentNotice(text: AiConsentText): string {
  return [text.title, ...text.body, text.checkbox].join('\n\n');
}
