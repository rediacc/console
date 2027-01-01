/**
 * Whether a legal page may show its translation. A translation that is out of date gives way to the English text, because
 * a visitor would read words that no longer hold (@rediacc/shared/locale/legal-translations).
 */
import { LEGAL_TRANSLATIONS } from '@rediacc/shared/legal';
import {
  type LegalTranslationState,
  translationInForce,
} from '@rediacc/shared/locale/legal-translations';
import type { LegalPage } from './legal-pages.ts';

/** Search words and page furniture: no part of the text, as in its archive; `skip` in the list of the legal texts. */
const NO_TEXT: ReadonlySet<string> = new Set(['meta', 'toc', 'related']);
const legalPart = (document: object): object =>
  Object.fromEntries(Object.entries(document).filter(([key]) => !NO_TEXT.has(key)));

/** `termsOfService` is `terms-of-service` in the list of legal texts. */
export const legalTextId = (page: LegalPage): string =>
  page.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** `document`: the text of the page as the catalog of a language holds it. */
export async function legalTranslationInForce(
  page: LegalPage,
  lang: string,
  document: (lang: string) => object | undefined,
  state: LegalTranslationState = LEGAL_TRANSLATIONS
): Promise<boolean> {
  if (lang === 'en') return true;
  const [english, translated] = [document('en'), document(lang)];
  if (!english || !translated) return false;
  return await translationInForce(
    state,
    legalTextId(page),
    lang,
    legalPart(english),
    legalPart(translated)
  );
}
