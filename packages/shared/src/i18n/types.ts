/**
 * The languages of the site, the portal, the mails and the consent texts.
 */

/**
 * Supported languages in the application.
 *
 * THE ONE DELIBERATE COPY of the site locale set. Everything else in the repo imports
 * `SITE_LOCALES` from `@rediacc/locales`; this file cannot, and the reason is a build, not
 * a preference.
 *
 * `private/account/Dockerfile` compiles this package in genuine isolation: it copies only
 * `packages/shared/package.json`, `tsconfig.json` and `src/`, then runs `npm install`
 * inside that directory with no workspace context and no root lockfile. A dependency on
 * `@rediacc/locales` — a private workspace package that is not published to npm — would be
 * unresolvable there and would break the account image. See the memory note that this
 * package must carry its own compile deps.
 *
 * The literals of this file are written from `packages/locales/site-locales.json` by
 * `npx tsx scripts/gen/gen-locale-list.ts`, and `check:ci-locale-sources` compares them.
 *
 * Open languages only: a hidden one is in KNOWN_LANGUAGES.
 */
export const SUPPORTED_LANGUAGES = [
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
] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

/** Every language of the list, hidden ones included. For checks and fonts, never for a choice shown to a reader. */
export const KNOWN_LANGUAGES = [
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
] as const;

/** The languages of the list whose code names a script, the hidden ones included: a neighbor in another script is no substitute. */
const SCRIPT_LANGUAGES = ['zh-Hant'] as const;

/** Each open language in its own words, for the menus. */
export const LANGUAGE_NAMES: Record<SupportedLanguage, string> = {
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

/**
 * Default language for the application.
 */
export const DEFAULT_LANGUAGE = 'en' satisfies SupportedLanguage;

/**
 * Checks if a language code is supported.
 */
export function isSupportedLanguage(lang: string): lang is SupportedLanguage {
  return SUPPORTED_LANGUAGES.includes(lang as SupportedLanguage);
}

/**
 * The tag that writes the dates of a language. By itself Thai counts the years from another era (2569), while our texts and
 * contracts say 2026, so its dates take the common year; a long date then names the era.
 */
export const dateTag = (language: string): string =>
  /^th\b(?!.*-u-)/i.test(language) ? `${language}-u-ca-gregory` : language;

/** Regions that write Chinese in the traditional script. */
const TRADITIONAL_CHINESE_REGIONS: readonly string[] = ['tw', 'hk', 'mo'] as const;

/** The tags of a value in lower case, the wanted ones first; a header may give each a weight, and 0 refuses it. */
function tagsOf(value: string): string[] {
  return value
    .split(',')
    .map((part) => {
      const [tag = '', ...parameters] = part.split(';');
      const weight = /^\s*q\s*=\s*([\d.]+)/i.exec(parameters.join(';'))?.[1];
      const code = tag.trim().toLowerCase();
      return {
        tag: code.replace(/[.@].*$/, ''),
        weight: weight === undefined ? 1 : Number(weight),
      };
    })
    .filter(({ weight }) => weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .map(({ tag }) => tag);
}

/** What one tag asks for. `codes` are tried in their order, in lower case. */
function readTag(tag: string): {
  language: string;
  codes: string[];
  script: boolean;
  vague: boolean;
} {
  const [language = '', ...subtags] = tag.split(/[-_]/);
  const named = subtags.find((s) => /^[a-z]{4}$/.test(s));
  const scripted = `${language}-${named}`;
  if (named && SCRIPT_LANGUAGES.some((l) => l.toLowerCase() === scripted)) {
    return { language, codes: [scripted], script: true, vague: false };
  }
  const traditional =
    !named && language === 'zh' && subtags.some((s) => TRADITIONAL_CHINESE_REGIONS.includes(s));
  return {
    language,
    codes: traditional ? ['zh-hant', language] : [language],
    script: false,
    vague: traditional || subtags.length === 0,
  };
}

const firstOffered = <T extends string>(codes: string[], offered: readonly T[]): T | undefined =>
  codes.map((code) => offered.find((l) => l.toLowerCase() === code)).find((l) => l !== undefined);

/**
 * The offered language that a value asks for: a cookie, `$LANG`, a setting (`de-AT`, `de_DE.UTF-8`) or a whole
 * `Accept-Language` header, whose tags are tried in their order.
 *
 * A tag that names a script with a text of its own (`zh-Hant`) is answered by that text or by nothing. Its neighbor in
 * the other script is a different text, so the next language of the header counts, and at the end the caller falls back
 * to English. The plain `zh` that a browser adds behind `zh-Hant-TW` is passed over for the same reason.
 */
export function matchLanguage<T extends string>(
  value: string | null | undefined,
  offered: readonly T[]
): T | undefined {
  const otherScriptOnly = new Set<string>();
  for (const tag of tagsOf(value ?? '')) {
    const { language, codes, script, vague } = readTag(tag);
    if (vague && otherScriptOnly.has(language)) continue;
    const found = firstOffered(codes, offered);
    if (found) return found;
    if (script) otherScriptOnly.add(language);
  }
  return undefined;
}

/**
 * Gets the supported language from a locale string.
 * Falls back to default language if not supported.
 */
export function getSupportedLanguage(locale: string | undefined): SupportedLanguage {
  return matchLanguage(locale, SUPPORTED_LANGUAGES) ?? DEFAULT_LANGUAGE;
}
