import type { Language } from '../../i18n/types';

/**
 * The page languages in which no competitor is compared by name: the pricing page's comparison section, and the
 * comparison tables of the solution, persona and sector pages with the sources only they cite, are left out there. Add
 * a locale with its reason to leave them out of one more language; nothing else has to change.
 */
export const COMPARISON_HIDDEN_IN: Partial<Record<Language, string>> = {
  tr: "Turkey's regulation on commercial advertising, Article 8(1)(a), does not allow a competitor's name in comparative advertising aimed at consumers (validator's reading, 2026-12-22; not legal advice).",
};

export const isComparisonShown = (lang: Language): boolean => !(lang in COMPARISON_HIDDEN_IN);

/**
 * The rows of a page's "traditional way and Rediacc" table (`techDiff.rows`, by position) that name a vendor's product
 * beside Rediacc. They go with the comparison table.
 */
export const VENDOR_NAMING_ROWS: Readonly<Record<string, readonly number[]>> = {
  environmentCloning: [1],
  cloudOutageProtection: [1, 3],
  vendorLockIn: [2],
};
