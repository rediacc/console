/**
 * The texts that an open language may leave to English, and nothing else. A check that wants a language complete asks here,
 * so a gap is either one of these on purpose or a finding.
 *
 * - The files of the portal that only the operator sees, while `operator` stands in `englishForNow` of the language
 *   (packages/locales/site-locales.json). i18next falls back to English for a file that is missing. No page of a customer
 *   or a partner takes a text from them (`operatorTextsElsewhere`): what they read too stands in a file of its own.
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
  'adminCampaigns',
  'adminInterviews',
  'adminPartnerProgram',
  'books',
] as const;

const PORTAL = 'private/account/web/src';

/** Code beside the pages of the operator that shows these texts to the operator alone. */
const OPERATOR_CODE = [
  // The menu; its entries for the operator stand in `NAV.admin`.
  'lib/nav-config.ts',
  // The states that only a list of the operator shows.
  'lib/status-words.ts',
  // A part of the page of one customer (pages/admin/CustomerDetail.tsx).
  'components/ai-credits/OrgCreditsPanel.tsx',
];

const isOperatorCode = (file: string): boolean =>
  file.startsWith('pages/admin/') || OPERATOR_CODE.includes(file);

/** The files of the operator that a piece of code names: `useTranslation('books')`, `t('books:lists.amount')`. */
function operatorFilesIn(code: string): string[] {
  const bound = [...code.matchAll(/useTranslation\(([^)]*)\)/g)].map((m) => m[1]).join();
  return OPERATOR_FILES.filter(
    (name) =>
      new RegExp(`['"\`]${name}['"\`]`).test(bound) || new RegExp(`['"\`]${name}:[\\w$]`).test(code)
  );
}

/** The least of each kind of code that a scan must see: one file under pages/admin, and one that a customer or a partner may read. */
const MIN_FILES_OF_EACH_KIND = 1;

/** Pages of customers and partners that take a text from a file of the operator, which some languages leave to English. */
export function operatorTextsElsewhere(root: string): string[] {
  const dir = path.join(root, PORTAL);
  const code = fs
    .readdirSync(dir, { recursive: true, encoding: 'utf-8' })
    .map((file) => file.split(path.sep).join('/'))
    .filter((file) => /\.tsx?$/.test(file) && !/(^|\/)__tests__\/|\.test\./.test(file));
  const operatorPages = code.filter((file) => file.startsWith('pages/admin/'));
  if (operatorPages.length < MIN_FILES_OF_EACH_KIND)
    throw new Error(
      `VACUOUS: no page of the operator under ${PORTAL}/pages/admin: the check would see nothing`
    );
  const others = code.filter((file) => !isOperatorCode(file));
  if (others.length < MIN_FILES_OF_EACH_KIND)
    throw new Error(
      `VACUOUS: no code of a customer or a partner under ${PORTAL}: the check would see nothing`
    );
  const read = (file: string) => operatorFilesIn(fs.readFileSync(path.join(dir, file), 'utf-8'));
  const found = others
    .sort()
    .flatMap((file) =>
      read(file).map(
        (name) =>
          `${PORTAL}/${file} takes texts from ${name}.json, which only the operator reads and some languages leave to ` +
          'English. Move the texts to a file that every language has'
      )
    );
  const idle = OPERATOR_CODE.filter((file) => code.includes(file) && read(file).length === 0);
  return [
    ...found,
    ...idle.map((file) => `${file} uses no text of the operator: take it out of OPERATOR_CODE`),
  ];
}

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
