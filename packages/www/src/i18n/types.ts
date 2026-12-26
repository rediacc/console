import { LOCALE_MENU_ORDER, type SiteLocale } from '@rediacc/locales';
import type enTranslations from './translations/en.json';

export type Translations = typeof enTranslations;

/**
 * Utility type to get nested property type from a dot-notation path
 */
export type PathValue<T, P extends string> = P extends `${infer K}.${infer R}`
  ? K extends keyof T
    ? PathValue<T[K], R>
    : unknown
  : P extends keyof T
    ? T[P]
    : unknown;

/** The open languages in the order of the menus, from the one list in `packages/locales/site-locales.json`. */
export const LANGUAGES = LOCALE_MENU_ORDER;

/** A locale this site ships. */
type Language = SiteLocale;

export type { Language };

type InterpolationParams = Record<string, string | number>;

export type { InterpolationParams };
