import { DEFAULT_LOCALE, localeStage, SITE_LOCALES } from '@rediacc/locales';
import { helpStaysEnglish } from './english-help.js';

/**
 * Which folder fills the search index of each open language: its own texts, or the English ones while its search or its
 * help pages follow. The page of a result stays under the language of the reader, where the English help page stands with
 * its note. A hidden language has no index, whatever lies in its folder.
 *
 * Sorted by code, because the numbers of the entries follow this order.
 *
 * @param {'docs' | 'blog'} area
 * @param {readonly string[]} languages
 * @param {(code: string, surface: string) => string} stage
 * @returns {{ language: string, folder: string }[]}
 */
export function indexSources(area, languages = SITE_LOCALES, stage = localeStage) {
  return [...languages]
    .sort((a, b) => Number(a > b) - Number(a < b))
    .map((language) => {
      const own =
        area === 'blog'
          ? stage(language, 'blog') === 'open'
          : stage(language, 'search') === 'open' && stage(language, 'docs') === 'open';
      return { language, folder: own ? language : DEFAULT_LOCALE };
    });
}

/**
 * The files of a source: its folder, and the English help pages that the language shows in English on purpose.
 *
 * @param {{ language: string, folder: string }} source
 * @param {(folder: string) => string[]} list The names in a folder.
 * @param {(page: string, language: string) => boolean} isEnglish
 * @returns {{ folder: string, file: string }[]}
 */
export function indexFiles({ language, folder }, list, isEnglish = helpStaysEnglish) {
  const own = list(folder);
  const inFolder = own.map((file) => ({ folder, file }));
  if (folder === DEFAULT_LOCALE) return inFolder;
  const standIns = list(DEFAULT_LOCALE)
    .filter((file) => /\.mdx?$/.test(file) && !own.includes(file) && isEnglish(file, language))
    .map((file) => ({ folder: DEFAULT_LOCALE, file }));
  return [...inFolder, ...standIns];
}
