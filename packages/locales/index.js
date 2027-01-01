/**
 * The site's locale set. ONE declaration, consumed by everything.
 *
 * Before this package there were 31 copies of this list in the console tree alone, in five
 * different orderings, plus more in the submodules and the gitignored Python repos. They
 * drifted: the lint config carried 8, two media gates carried 10, `VIDEO_LANGS` carried
 * 11, and nothing could tell a deliberate subset from a stale copy.
 *
 * Plain ESM with a hand-written `.d.ts`, and NO build step, on purpose. The consumers
 * include eleven `node`-run `.js` scripts, an Astro/Vite app, `tsx` scripts, two
 * Cloudflare workers and the CLI bundle. Anything that resolved through a `dist/` —
 * `packages/shared` does — would need a build before a build-less consumer could load
 * it. A bare specifier into a workspace package resolves for all of them via Node's
 * upward `node_modules` walk, with no ordering constraint at all.
 *
 * The list itself is `site-locales.json`: one entry for each language, with its stage. The literals below are written
 * from it by `npx tsx scripts/gen/gen-locale-list.ts`; never edit them by hand. `check:ci-locale-sources` compares
 * them and refuses an open language whose texts are missing: a locale that is "supported" but has no strings is how
 * this repo shipped Italian, Korean and Portuguese narration spoken in English.
 */

/**
 * The OPEN site locales. A hidden language is not in here, so no page or menu shows it and no check of texts reads it unless `--locale` names it.
 *
 * ORDER: this is the ordering 15 of the 16 declarations it replaces already used, kept
 * deliberately rather than sorted. Nothing found so far depends on the order, but "found
 * nothing" is weaker evidence than "changed nothing", and several consumers iterate this
 * list to WRITE files and to build production edge routes. Alphabetical would have been
 * prettier at the cost of making the consolidation and a behaviour change indistinguishable
 * in the same diff. For a human-facing order, use LOCALE_MENU_ORDER.
 */
export const SITE_LOCALES = [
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

/** Every language of the list, hidden ones included. For the checks of the list and for reading a tag, never for a visitor. */
export const KNOWN_LOCALES = [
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

/** The open languages as the menus show them: Latin names from A to Z, then the other scripts. */
export const LOCALE_MENU_ORDER = [
  'id',
  'cs',
  'da',
  'de',
  'et',
  'en',
  'es',
  'fr',
  'hr',
  'it',
  'lv',
  'lt',
  'hu',
  'nl',
  'pl',
  'pt',
  'ro',
  'sk',
  'sl',
  'fi',
  'sv',
  'tr',
  'el',
  'ar',
  'bg',
  'ru',
  'th',
  'zh',
  'zh-Hant',
  'ja',
  'ko',
];

/** Open languages whose texts still follow, by surface. Those surfaces answer in English. */
const ENGLISH_FOR_NOW = {
  search: [],
  docs: [],
  blog: [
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
  ],
  media: [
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
  ],
  cli: [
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
  ],
  agent: [],
  operator: [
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
  ],
};

/** Each open language in its own words. */
export const LOCALE_NAMES = {
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  ja: '日本語',
  ar: 'العربية',
  ru: 'Русский',
  tr: 'Türkçe',
  zh: '简体中文',
  et: 'Eesti',
  ko: '한국어',
  pt: 'Português',
  it: 'Italiano',
  nl: 'Nederlands',
  pl: 'Polski',
  sv: 'Svenska',
  da: 'Dansk',
  fi: 'Suomi',
  cs: 'Čeština',
  sk: 'Slovenčina',
  sl: 'Slovenščina',
  hr: 'Hrvatski',
  hu: 'Magyar',
  ro: 'Română',
  bg: 'Български',
  el: 'Ελληνικά',
  lv: 'Latviešu',
  lt: 'Lietuvių',
  'zh-Hant': '繁體中文',
  id: 'Bahasa Indonesia',
  th: 'ไทย',
};

export const LOCALE_FLAGS = {
  en: '🇬🇧',
  de: '🇩🇪',
  es: '🇪🇸',
  fr: '🇫🇷',
  ja: '🇯🇵',
  ar: '🇸🇦',
  ru: '🇷🇺',
  tr: '🇹🇷',
  zh: '🇨🇳',
  et: '🇪🇪',
  ko: '🇰🇷',
  pt: '🇵🇹',
  it: '🇮🇹',
  nl: '🇳🇱',
  pl: '🇵🇱',
  sv: '🇸🇪',
  da: '🇩🇰',
  fi: '🇫🇮',
  cs: '🇨🇿',
  sk: '🇸🇰',
  sl: '🇸🇮',
  hr: '🇭🇷',
  hu: '🇭🇺',
  ro: '🇷🇴',
  bg: '🇧🇬',
  el: '🇬🇷',
  lv: '🇱🇻',
  lt: '🇱🇹',
  'zh-Hant': '🇹🇼',
  id: '🇮🇩',
  th: '🇹🇭',
};

/** The tags of the `hreflang` links and of the sitemap. */
export const LOCALE_HREFLANGS = {
  en: 'en',
  de: 'de-DE',
  es: 'es-ES',
  fr: 'fr-FR',
  ja: 'ja-JP',
  ar: 'ar',
  ru: 'ru-RU',
  tr: 'tr-TR',
  zh: 'zh-CN',
  et: 'et-EE',
  ko: 'ko-KR',
  pt: 'pt-PT',
  it: 'it-IT',
  nl: 'nl',
  pl: 'pl',
  sv: 'sv',
  da: 'da',
  fi: 'fi',
  cs: 'cs',
  sk: 'sk',
  sl: 'sl',
  hr: 'hr',
  hu: 'hu',
  ro: 'ro',
  bg: 'bg',
  el: 'el',
  lv: 'lv',
  lt: 'lt',
  'zh-Hant': 'zh-Hant',
  id: 'id',
  th: 'th',
};

/** The `og:locale` values. */
export const LOCALE_OG = {
  en: 'en_US',
  de: 'de_DE',
  es: 'es_ES',
  fr: 'fr_FR',
  ja: 'ja_JP',
  ar: 'ar_SA',
  ru: 'ru_RU',
  tr: 'tr_TR',
  zh: 'zh_CN',
  et: 'et_EE',
  ko: 'ko_KR',
  pt: 'pt_PT',
  it: 'it_IT',
  nl: 'nl_NL',
  pl: 'pl_PL',
  sv: 'sv_SE',
  da: 'da_DK',
  fi: 'fi_FI',
  cs: 'cs_CZ',
  sk: 'sk_SK',
  sl: 'sl_SI',
  hr: 'hr_HR',
  hu: 'hu_HU',
  ro: 'ro_RO',
  bg: 'bg_BG',
  el: 'el_GR',
  lv: 'lv_LV',
  lt: 'lt_LT',
  'zh-Hant': 'zh_TW',
  id: 'id_ID',
  th: 'th_TH',
};

/** The stage of a language on one surface: `hidden`, `open` or `english-for-now`. */
export function localeStage(code, surface) {
  if (!SITE_LOCALES.includes(code)) return 'hidden';
  return ENGLISH_FOR_NOW[surface]?.includes(code) ? 'english-for-now' : 'open';
}

/** The languages that have texts of their own on a surface. */
export function localesOn(surface) {
  return SITE_LOCALES.filter((code) => localeStage(code, surface) === 'open');
}

/** The language that answers a reader of `code` on a surface: its own, or English while its texts follow. */
export function localeFor(code, surface) {
  return localeStage(code, surface) === 'open' ? code : DEFAULT_LOCALE;
}

/** The languages of the command reference on the website. The command line itself is English. */
export const CLI_LOCALES = /* @__PURE__ */ localesOn('cli');

/** The form of a code in an address, a file name or a cookie, for a pattern: two letters, and a script where the code names one. */
export const LOCALE_FORM = '[a-z]{2}(?:-[A-Z][a-z]{3})?';

/** Is this a language of the list, open or hidden? */
export function isKnownLocale(value) {
  return KNOWN_LOCALES.includes(value);
}

/** The source language. Content is authored here and translated outward. */
export const DEFAULT_LOCALE = 'en';

/**
 * Everything except the source language. DERIVED, never re-declared — four scripts used to
 * hand-maintain their own copy of this.
 *
 * Consumers that exclude `en` do so STRUCTURALLY, not for coverage: it is the translation
 * source, the freshness baseline, and the file that scaffolding must never overwrite. Using
 * SITE_LOCALES where this belongs would make the transcript scaffolder replace authored
 * English with `TODO:` stubs and make the translator spend model calls translating English
 * into English over its own source.
 */
export const NON_ENGLISH_LOCALES = /* @__PURE__ */ SITE_LOCALES.filter((l) => l !== DEFAULT_LOCALE);

/**
 * Is this a locale we ship? Use for UNTRUSTED input — `$LANG`, a `--lang` flag, a URL
 * segment — where falling back to English is the correct, friendly behaviour.
 */
export function isSiteLocale(value) {
  return SITE_LOCALES.includes(value);
}

/**
 * Assert a locale, THROWING if unknown. Use where the value is an internal invariant: a
 * manifest key, a directory name, a pipeline argument.
 *
 * The distinction from isSiteLocale is load-bearing, not stylistic. Silently defaulting an
 * internal value to English is exactly the `map.get(code, "English")` shape that shipped
 * wrong-language audio here and survived four commits, because a wrong-language clip has a
 * plausible duration and a zero exit code. Silently defaulting UNTRUSTED input is correct
 * and must not be replaced with a throw, or a foreign `$LANG` crashes the CLI.
 */
export function assertSiteLocale(value, context = 'locale') {
  if (!isSiteLocale(value)) {
    throw new Error(
      `${context}: ${JSON.stringify(value)} is not a site locale. ` +
        `Known: ${SITE_LOCALES.join(', ')}. If this is a new locale, open it in ` +
        `packages/locales/site-locales.json rather than special-casing it here.`
    );
  }
  return value;
}

/**
 * Declare a DELIBERATE subset of the site locales, and fail loudly on a typo.
 *
 * Subsets are real: "locales whose media is published to R2" is a fact about a bucket, not
 * about the site, so it belongs at its own call site rather than in this file. What this
 * gives it is a checked relationship — an unknown code throws at module load instead of
 * quietly never matching anything.
 *
 * @param {string} name  what the subset means, used in the error
 * @param {readonly string[]} codes
 */
export function subset(name, codes) {
  for (const code of codes) {
    if (!isSiteLocale(code)) {
      throw new Error(
        `locale subset "${name}" contains ${JSON.stringify(code)}, which is not a site ` +
          `locale. Known: ${SITE_LOCALES.join(', ')}.`
      );
    }
  }
  return Object.freeze([...codes]);
}

/** Codes in SITE_LOCALES that a subset omits. For diagnostics and gate messages. */
export function missingFrom(codes) {
  return SITE_LOCALES.filter((l) => !codes.includes(l));
}
