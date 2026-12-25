/**
 * The summary of the NIS2 directive as a file: the languages that have one of their own in public/assets. The others
 * get the English one, and their page says that it is in English. The test beside this folder compares the list with
 * the files.
 */
import { subset } from '@rediacc/locales';
import type { Language } from '../i18n/types';

export const NIS2_PDF_LANGUAGES = subset('nis2 pdf', [
  'ar',
  'de',
  'en',
  'es',
  'et',
  'fr',
  'it',
  'ja',
  'ko',
  'pt',
  'ru',
  'tr',
  'zh',
]);

export function nis2PdfName(lang: Language): string {
  const own = (NIS2_PDF_LANGUAGES as readonly string[]).includes(lang) ? lang : 'en';
  return `nis2-directive-summary-${own}.pdf`;
}
