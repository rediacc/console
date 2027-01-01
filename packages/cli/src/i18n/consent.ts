/**
 * The texts by which a person agrees to something, in the language of that person (services/core/context-language.ts).
 * They come from the shared legal module; docs/i18n/CONVENTIONS.md says how one is added. Every other text goes through t().
 */

import { CLI_CONSENT_TEXTS, type CliConsentTextName } from '@rediacc/shared/legal';
import { consentLanguage } from '../services/core/context-language.js';

/** One consent text with its `{{tokens}}` filled. A token without a value throws, so no person agrees to a text with a gap. */
export function consentText(
  name: CliConsentTextName,
  values: Readonly<Record<string, string>> = {}
): string {
  return CLI_CONSENT_TEXTS[consentLanguage()][name].replaceAll(
    /\{\{\s*(\w+)\s*\}\}/g,
    (_match, token: string) => {
      if (!Object.hasOwn(values, token)) {
        throw new Error(`legal: the consent text ${name} needs a value for ${token}`);
      }
      return values[token];
    }
  );
}
