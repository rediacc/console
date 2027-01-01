import { LOCALE_FLAGS, LOCALE_HREFLANGS, LOCALE_NAMES, LOCALE_OG } from '@rediacc/locales';
import { WK_SITE_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { LANGUAGES, type Language } from './types';

export const SUPPORTED_LANGUAGES = LANGUAGES;
export const DEFAULT_LANGUAGE: Language = 'en';

/**
 * Extract language from URL path
 * e.g., "/en/blog/post" => "en"
 * e.g., "/es/docs/ref" => "es"
 */
export function getLanguageFromPath(pathname: string): Language {
  const lang = pathname.split('/')[1];
  return isSupportedLanguage(lang) ? lang : DEFAULT_LANGUAGE;
}

/**
 * The language a page was written in, which every island of it renders. The address says it too, but the error page
 * stands at an address of any language and is English; an extension that translates pages may set a language we have not.
 */
export function languageOfPage({
  documentElement,
  location,
}: Pick<Document, 'documentElement' | 'location'>): Language {
  const { lang } = documentElement;
  return isSupportedLanguage(lang) ? lang : getLanguageFromPath(location.pathname);
}

/**
 * Check if a language is supported
 */
function isSupportedLanguage(lang: string | undefined): lang is Language {
  return lang !== undefined && SUPPORTED_LANGUAGES.includes(lang as Language);
}

/**
 * Remove language prefix from path
 * e.g., "/en/blog/post" => "/blog/post"
 * e.g., "/es/blog/post" => "/blog/post"
 */
export function getPathWithoutLanguage(pathname: string): string {
  const lang = pathname.split('/')[1];
  return isSupportedLanguage(lang) ? pathname.slice(lang.length + 1) || '/' : pathname;
}

/** The English address of a page of ours, in another language; every other address as it is. */
export function inLanguage(url: string, lang: Language): string {
  const english = `${WK_SITE_ORIGIN}/${DEFAULT_LANGUAGE}/`;
  return url.startsWith(english) ? `${WK_SITE_ORIGIN}/${lang}/${url.slice(english.length)}` : url;
}

/**
 * Get language name for display
 */
export function getLanguageName(lang: Language): string {
  return LOCALE_NAMES[lang];
}

/**
 * Get language flag emoji (optional but nice)
 */
export function getLanguageFlag(lang: Language): string {
  return LOCALE_FLAGS[lang];
}

/**
 * Generate static paths for language-prefixed pages (used in Astro getStaticPaths)
 */
export function getLanguagePaths() {
  return SUPPORTED_LANGUAGES.map((lang) => ({
    params: { lang },
    props: { lang },
  }));
}

/**
 * Get locale string for Open Graph and hreflang
 */
export function getLocale(lang: Language): string {
  return LOCALE_OG[lang];
}

/**
 * Get BCP 47 hreflang code matching the sitemap i18n config.
 * Uses hyphens (de-DE) not underscores (de_DE).
 */
export function getHreflang(lang: Language): string {
  return LOCALE_HREFLANGS[lang];
}
