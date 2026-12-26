/**
 * The legal texts of the catalogs, and what a page shows in a language that does not have one yet: the English text, which
 * counts anyway, with the line `legal.onlyEnglish`. The catalog of such a language leaves the branch out. An English copy in
 * it would pass for a translation, and nobody would notice when the original changes.
 *
 * Which languages have a text stands in the list of the legal texts (scripts/lib/legal-texts.ts). check-translation-completeness holds the catalogs to
 * it: a named language has the whole branch, any other language has nothing of it.
 */
/** The type of translator.ts, which a script of the checks cannot load. */
type TranslationCatalog = Record<string, unknown>;

/** `at` of every text of the catalogs in that list (legal-branches.test.ts compares them). */
export const LEGAL_BRANCHES = [
  'pages.termsOfService',
  'pages.privacyPolicy',
  'pages.acceptableUsePolicy',
  'pages.dataProcessingAgreement',
  'pages.serviceLevelAgreement',
  'pages.enterpriseLicense',
  'pages.cookiePolicy',
  'pages.refundPolicy',
  'pages.telemetryPolicy',
  'pages.legalInformation',
  'pages.contractNotice',
  'legal.consent',
  'consent',
] as const;
export type LegalBranch = (typeof LEGAL_BRANCHES)[number];

const isTree = (value: unknown): value is TranslationCatalog =>
  typeof value === 'object' && value !== null;

const branchOf = (catalog: TranslationCatalog, branch: string): unknown =>
  branch
    .split('.')
    .reduce<unknown>((at, key) => (isTree(at) ? (at[key] as unknown) : undefined), catalog);

export const hasLegalBranch = (catalog: TranslationCatalog, branch: LegalBranch): boolean =>
  branchOf(catalog, branch) !== undefined;

/** The catalog with the English text in the place of every legal text it leaves out; the same object when it has all. */
export function withEnglishLegal<T extends TranslationCatalog>(
  catalog: T,
  english: TranslationCatalog
): T {
  let out: TranslationCatalog = catalog;
  for (const branch of LEGAL_BRANCHES) {
    if (hasLegalBranch(catalog, branch)) continue;
    const [top = '', leaf] = branch.split('.');
    const text = branchOf(english, branch);
    out = { ...out, [top]: leaf ? { ...(out[top] as TranslationCatalog), [leaf]: text } : text };
  }
  return out as T;
}
