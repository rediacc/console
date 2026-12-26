/**
 * Hand-written to give TypeScript a literal tuple, which `resolveJsonModule` cannot do
 * (it widens to `string[]`). That literal type is what makes `SiteLocale` a union, and
 * `Record<SiteLocale, string>` an exhaustiveness check — the property that turns "someone
 * added a locale and forgot a translation map" from a runtime surprise into a build error.
 *
 * The tuples are written from `site-locales.json` by `npx tsx scripts/gen/gen-locale-list.ts`.
 * `check:ci-locale-sources` compares them, so a drift here is a gate failure rather than a
 * silently wrong type.
 */

export declare const SITE_LOCALES: readonly [
  'en',
  'de',
  'es',
  'fr',
  'ja',
  'ar',
  'ru',
  'tr',
  'zh',
  'et',
  'ko',
  'pt',
  'it',
  'nl',
  'pl',
  'sv',
  'da',
  'fi',
  'cs',
  'sk',
  'sl',
  'hr',
  'hu',
  'ro',
  'bg',
  'el',
  'lv',
  'lt',
  'zh-Hant',
  'id',
  'th',
];

/** Every language of the list, hidden ones included. */
export declare const KNOWN_LOCALES: readonly [
  'en',
  'de',
  'es',
  'fr',
  'ja',
  'ar',
  'ru',
  'tr',
  'zh',
  'et',
  'ko',
  'pt',
  'it',
  'nl',
  'pl',
  'sv',
  'da',
  'fi',
  'cs',
  'sk',
  'sl',
  'hr',
  'hu',
  'ro',
  'bg',
  'el',
  'lv',
  'lt',
  'zh-Hant',
  'id',
  'th',
];

/** The languages of the command reference on the website: the open ones without `cli` in `englishForNow`. */
export declare const CLI_LOCALES: readonly [
  'en',
  'de',
  'es',
  'fr',
  'ja',
  'ar',
  'ru',
  'tr',
  'zh',
  'et',
  'ko',
  'pt',
  'it',
];

/** A locale this site ships. */
export type SiteLocale = (typeof SITE_LOCALES)[number];

export type KnownLocale = (typeof KNOWN_LOCALES)[number];
export type CliLocale = (typeof CLI_LOCALES)[number];

/** Where a language is read. `portal` holds the orders. */
export type LocaleSurface =
  | 'site'
  | 'portal'
  | 'mails'
  | 'legal'
  | 'search'
  | 'docs'
  | 'blog'
  | 'media'
  | 'cli'
  | 'agent'
  | 'operator';
export type LocaleStage = 'hidden' | 'open' | 'english-for-now';

/** An unknown code is `hidden`. */
export declare function localeStage(code: string, surface: LocaleSurface): LocaleStage;

/** The languages that have texts of their own on a surface. */
export declare function localesOn(surface: LocaleSurface): readonly SiteLocale[];

/** The language that answers a reader of `code` on a surface: its own, or English while its texts follow. */
export declare function localeFor(code: string, surface: LocaleSurface): SiteLocale;

/** The open languages in the order of the menus. */
export declare const LOCALE_MENU_ORDER: readonly SiteLocale[];

/** Each open language in its own words. */
export declare const LOCALE_NAMES: Readonly<Record<SiteLocale, string>>;
export declare const LOCALE_FLAGS: Readonly<Record<SiteLocale, string>>;
export declare const LOCALE_HREFLANGS: Readonly<Record<SiteLocale, string>>;
export declare const LOCALE_OG: Readonly<Record<SiteLocale, string>>;

/** The form of a code as the source of a pattern, without a group that captures. */
export declare const LOCALE_FORM: string;

/** Is this a language of the list, open or hidden? */
export declare function isKnownLocale(value: unknown): value is KnownLocale;

export declare const DEFAULT_LOCALE: 'en';

/** Every site locale except the source language. Derived from SITE_LOCALES. */
export declare const NON_ENGLISH_LOCALES: readonly SiteLocale[];

/** Narrowing predicate for UNTRUSTED input, where an English fallback is correct. */
export declare function isSiteLocale(value: unknown): value is SiteLocale;

/** Throws on an unknown locale. For internal invariants, never for user input. */
export declare function assertSiteLocale(value: unknown, context?: string): SiteLocale;

/** Declare a deliberate subset; throws at module load on an unknown code. */
export declare function subset(name: string, codes: readonly SiteLocale[]): readonly SiteLocale[];

/** Codes in SITE_LOCALES that the given list omits. */
export declare function missingFrom(codes: readonly string[]): readonly SiteLocale[];
