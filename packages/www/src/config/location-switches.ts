/**
 * The build switches of the follow-up on location, language and currency: the language question is on unless the
 * environment of the build turns it off, and without published lists only the two lists of the first day are named.
 */
import { LIST_CURRENCIES, type ListSwitches } from '@rediacc/shared/subscription/open-lists';
import { careersEnabled as isOn } from './careers-switch';

/**
 * PUBLIC_LANGUAGE_QUESTION_ENABLED: the line "Read this page in English?" (components/LanguageSuggestion.astro). On since
 * the website speaks 31 languages; `false` or `0` turns it off.
 */
export const languageQuestionOn = (
  value: unknown = import.meta.env.PUBLIC_LANGUAGE_QUESTION_ENABLED
): boolean => String(value ?? '') === '' || isOn(value);

/**
 * PUBLIC_PRICE_LISTS: the price lists that are switched on in the admin area, for example `eur,usd,gbp`. The page asks the
 * account server for them; this is for what cannot ask: the structured data, and the table for a browser without script.
 * Set it to the same lists and build again after each switch. Empty, both are as before the first switch.
 */
export function publishedLists(value: unknown = import.meta.env.PUBLIC_PRICE_LISTS): ListSwitches {
  const named = String(value ?? '')
    .toLowerCase()
    .split(/[\s,]+/);
  return Object.fromEntries(
    LIST_CURRENCIES.filter((currency) => named.includes(currency)).map((currency) => [
      currency,
      true,
    ])
  );
}
