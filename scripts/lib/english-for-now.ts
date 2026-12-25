/**
 * The texts that an open language may leave to English, and nothing else. A check that wants a language complete asks here,
 * so a gap is either one of these on purpose or a finding.
 *
 * - The files of the portal that only the operator sees, while `operator` stands in `englishForNow` of the language
 *   (packages/locales/site-locales.json). i18next falls back to English for a file that is missing.
 * - A legal text whose list of languages does not name the language: the catalogs of the website
 *   (.ci/config/legal-texts.json) and the notice of withdrawal of the mails (private/account/docs/legal/legal-texts.json).
 *   The reader gets the English text, which counts, with the line that only the English version exists.
 * - The help pages that are generated from English, while the command line or the pages of the operator are English
 *   (packages/www/src/utils/help-pages.ts names them).
 *
 * Each of them is left out as a whole. Half of one, or a copy of the English words, is a finding, because it would pass for
 * a translation and nobody would see when the original changes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { type LocaleList, readLocaleList } from './locale-list.ts';

/** The files of `private/account/web/src/i18n/locales/<language>` that only the operator sees. */
export const OPERATOR_FILES = [
  'abuse',
  'admin',
  'adminInterviews',
  'adminPartnerProgram',
  'books',
  'campaigns',
  'ops',
] as const;

export type LocaleSet = 'www' | 'account-web' | 'account-emails';

interface LegalListing {
  file: string;
  at?: string;
  languages: string[];
}

const CATALOG = 'packages/www/src/i18n/translations/{lang}.json';
const MAILS = 'src/i18n/locales/{lang}/withdrawal.json';

const legalTexts = (file: string): LegalListing[] =>
  fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, 'utf-8')) as { texts: LegalListing[] }).texts
    : [];

/**
 * The parts of a tree that `language` leaves to English: `pages.termsOfService` in the catalog of the website, `admin#` for
 * a file of a folder. A key belongs to a part when it stands under it.
 */
export function leftToEnglish(
  root: string,
  set: LocaleSet,
  language: string,
  list: LocaleList = readLocaleList(root)
): string[] {
  if (set === 'account-web') {
    const entry = list.languages.find(({ code }) => code === language);
    return entry?.englishForNow?.includes('operator') ? OPERATOR_FILES.map((f) => `${f}#`) : [];
  }
  const [file, pattern] =
    set === 'www'
      ? ['.ci/config/legal-texts.json', CATALOG]
      : ['private/account/docs/legal/legal-texts.json', MAILS];
  return legalTexts(path.join(root, file))
    .filter((text) => text.file === pattern && !text.languages.includes(language))
    .map((text) => (set === 'www' ? `${(text.at ?? '').replaceAll('/', '.')}.` : 'withdrawal#'));
}

/** What an English part still holds in the language, with what to do about it. */
export function halfLeftToEnglish(parts: readonly string[], keys: readonly string[]): string[] {
  return parts.flatMap((part) => {
    const held = keys.filter((key) => key.startsWith(part)).length;
    if (held === 0) return [];
    return [
      `${part.slice(0, -1)} has ${held} texts, but it is English for this language. Leave it out, or finish it and ` +
        'say so: "operator" in packages/locales/site-locales.json, or the language in the list of the legal texts',
    ];
  });
}
