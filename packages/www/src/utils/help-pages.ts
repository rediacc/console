/**
 * Which help pages a language has. An open language may still answer its help pages in English (`docs` in
 * `englishForNow`, packages/locales/site-locales.json): then every address exists with the English text and a note on the
 * page, a half-finished translation stays out, and no search engine is told about a translation. A hidden language has no
 * page at all, and its folder is not read, so a draft in it cannot break the build.
 *
 * A language with its own help pages still shows the generated ones in English (scripts/lib/english-help.js), page by page
 * and with the same note.
 */
import {
  DEFAULT_LOCALE,
  isSiteLocale,
  localeFor,
  localesOn,
  SITE_LOCALES,
  type SiteLocale,
} from '@rediacc/locales';
import { helpStaysEnglish } from '../../scripts/lib/english-help.js';

export interface HelpPage {
  id: string;
  data: { language?: string };
}

/** The files of these languages in a content folder, for the loader. */
export const contentPattern = (languages: readonly string[]): string[] =>
  languages.map((language) => `${language}/**/*.{md,mdx}`);

/** The languages with help pages of their own, for the loader and the links between translations. */
export const HELP_LANGUAGES: readonly SiteLocale[] = localesOn('docs');

/** The languages with posts of their own, for the loader. */
export const BLOG_LANGUAGES: readonly SiteLocale[] = localesOn('blog');

const languageOf = (doc: HelpPage) => doc.data.language ?? DEFAULT_LOCALE;

const slugOf = (doc: HelpPage) => doc.id.slice(doc.id.lastIndexOf('/') + 1);

/** The pages to show in a language: its own and the ones that stay English, or all in English while its texts follow. */
export function helpPagesOf<D extends HelpPage>(
  language: string,
  docs: readonly D[],
  translated: readonly string[] = HELP_LANGUAGES,
  isEnglish: (slug: string, language: string) => boolean = helpStaysEnglish
): D[] {
  const english = docs.filter((doc) => languageOf(doc) === DEFAULT_LOCALE);
  if (!translated.includes(language) || language === DEFAULT_LOCALE) return english;
  const own = docs.filter((doc) => languageOf(doc) === language);
  const present = new Set(own.map(slugOf));
  const standIns = english.filter(
    (doc) => !present.has(slugOf(doc)) && isEnglish(slugOf(doc), language)
  );
  return standIns.length > 0 ? [...own, ...standIns] : own;
}

/** The languages in which one help page is translated, for the links between translations. */
export const helpLanguagesOf = (slug: string): readonly SiteLocale[] =>
  HELP_LANGUAGES.filter((lang) => lang === DEFAULT_LOCALE || !helpStaysEnglish(slug, lang));

/** The posts to show in a language: its own, or the English ones while its blog follows. */
export const blogPostsOf = <D extends HelpPage>(language: string, posts: readonly D[]): D[] =>
  posts.filter((post) => languageOf(post) === localeFor(language, 'blog'));

/** Every address `/<lang>/docs/<slug>` with the page that stands there. */
export const helpAddresses = <D extends HelpPage>(
  docs: readonly D[],
  languages: readonly SiteLocale[] = SITE_LOCALES,
  translated: readonly string[] = HELP_LANGUAGES,
  isEnglish: (slug: string, language: string) => boolean = helpStaysEnglish
): { lang: SiteLocale; slug: string; doc: D }[] =>
  languages.flatMap((lang) =>
    helpPagesOf(lang, docs, translated, isEnglish).map((doc) => ({
      lang,
      slug: slugOf(doc),
      doc,
    }))
  );

/** Whether an address is an English help page or post under another language, which stays out of the sitemap. */
export function isEnglishStandIn(
  pathname: string,
  translated: readonly string[] = HELP_LANGUAGES,
  isEnglish: (slug: string, language: string) => boolean = helpStaysEnglish
): boolean {
  const [, language = '', area, slug] = pathname.split('/');
  if (area === 'blog' && slug && isSiteLocale(language))
    return localeFor(language, 'blog') !== language;
  if (area !== 'docs' || !slug || language === DEFAULT_LOCALE) return false;
  return !translated.includes(language) || isEnglish(slug, language);
}
