/**
 * Which language of a text counts: one rule for every order. English counts wherever the law of the buyer's country allows
 * it, with the translation beside it as a help; where that law asks for a language, the text in that language counts.
 *
 * The rule holds no country. The rows (`LanguageDuties`) name the duty of a place for each text, with the law, its link and
 * the day somebody read it. Member states may ask for a language of the information before a consumer contract: Directive
 * 2011/83/EU, Art. 6(7), https://eur-lex.europa.eu/eli/dir/2011/83/2022-05-28, read on 2026-12-23.
 */

/** The Terms; the order with everything the buyer must know, before it and in its confirmation; the withdrawal notice; the button. */
export const LEGAL_TEXTS = ['contract', 'information', 'withdrawal', 'button'] as const;
export type LegalText = (typeof LEGAL_TEXTS)[number];

/** Languages: one of them has to be used, the usual one first. `unknown`: nobody found the text of the law yet. */
export type LanguageDuty = 'none' | 'unknown' | readonly string[];
export interface DutySet extends Readonly<Record<LegalText, LanguageDuty>> {}
export const NO_DUTY: DutySet = {
  contract: 'none',
  information: 'none',
  withdrawal: 'none',
  button: 'none',
};

/** `official`: read where the state publishes it. `copy`: only quoted by an authority, or read in a copy of somebody else. */
export const DUTY_PROOFS = ['official', 'copy', 'none'] as const;
export interface LanguageDuties {
  privatePeople: DutySet;
  companies: DutySet;
  law: string | null;
  link: string | null;
  /** The day somebody read it, YYYY-MM-DD. */
  readOn: string | null;
  proof: (typeof DUTY_PROOFS)[number];
  /** The duty holds only where the seller advertises in that language: with our first page in it. */
  onlyIfMarketed: boolean;
  /** For the operator, never for the buyer. */
  note: string | null;
}

export interface LegalLanguageFacts {
  duties: LanguageDuties;
  buyer: 'private' | 'company';
  /** The language of the page of the order. */
  page: string;
  /** The languages in which each text exists. */
  texts: Readonly<Record<LegalText, readonly string[]>>;
  /** The languages in which each text may be shown beside the one that counts; without it, every language. */
  upToDate?: Readonly<Record<LegalText, readonly string[]>>;
}

export interface LegalLanguage extends Readonly<Record<LegalText, string>> {
  /** The language of the page, where some document counts in another one: its translation stands beside it. */
  translation: string | null;
  /** Documents whose translation into the language of the page is out of date: only the counting version exists now. */
  outOfDate: readonly LegalText[];
  /** The law asks for a language that has no text yet; English, or the page for the button, stands in. */
  noText: readonly LegalText[];
  unknown: readonly LegalText[];
}

const ENGLISH = 'en';
const DOCUMENTS = ['contract', 'information', 'withdrawal'] as const;

/** The language of one text, or null where the duty names none that has a text. */
function chosenFrom(
  duty: LanguageDuty,
  written: readonly string[],
  page: string,
  free: string
): string | null {
  if (typeof duty === 'string') return free;
  const allowed = duty.filter((language) => written.includes(language));
  return allowed.find((language) => language === page) ?? allowed[0] ?? null;
}

/** The language of each text, and what a person still has to settle. */
export function legalLanguageOf({
  duties,
  buyer,
  page,
  texts,
  upToDate,
}: LegalLanguageFacts): LegalLanguage {
  const set = buyer === 'private' ? duties.privatePeople : duties.companies;
  const free = (text: LegalText) => (text === 'button' ? page : ENGLISH);
  const chosen = (text: LegalText) => chosenFrom(set[text], texts[text], page, free(text));
  const languageOf = (text: LegalText) => chosen(text) ?? free(text);
  const counts = {
    contract: languageOf('contract'),
    information: languageOf('information'),
    withdrawal: languageOf('withdrawal'),
    button: languageOf('button'),
  };
  const beside = DOCUMENTS.filter((text) => counts[text] !== page);
  const outOfDate = beside.filter((text) => upToDate?.[text].includes(page) === false);
  return {
    ...counts,
    translation: beside.length > outOfDate.length ? page : null,
    outOfDate,
    noText: duties.onlyIfMarketed ? [] : LEGAL_TEXTS.filter((text) => chosen(text) === null),
    unknown: LEGAL_TEXTS.filter((text) => set[text] === 'unknown'),
  };
}

/** What the small line about the counting version says; null: the page speaks the language of every text. */
export interface LanguageLine {
  /** The language of all documents; null: they differ, or nothing is said about the Terms, and each is named. */
  all: string | null;
  /** Null where the law asks for the Terms in a language that has no archived text; `onlyOriginal` says that English stands in. */
  contract: string | null;
  information: string;
  /** Null for a company, which has no such right. */
  withdrawal: string | null;
  /** The language of the page, where no document counts in it. */
  help: string | null;
  /** The documents of which only the counting version exists now, or only the English one that stands in for it. */
  onlyOriginal: { terms: boolean; order: boolean };
}

/** An order from before these marks has none. */
type Gaps = Partial<Pick<LegalLanguage, 'outOfDate' | 'noText'>>;
const lacksTerms = ({ noText = [] }: Gaps): boolean => noText.includes('contract');

function onlyOriginalOf(
  { outOfDate = [], ...gaps }: Gaps,
  isPrivate: boolean
): LanguageLine['onlyOriginal'] {
  const order: LegalText[] = isPrivate ? ['information', 'withdrawal'] : ['information'];
  return {
    terms: outOfDate.includes('contract') || lacksTerms(gaps),
    order: order.some((text) => outOfDate.includes(text)),
  };
}

export function languageLineOf(
  counts: Pick<LegalLanguage, 'contract' | 'information' | 'withdrawal' | 'translation'> & Gaps,
  buyer: 'private' | 'company'
): LanguageLine | null {
  const { information, translation } = counts;
  const contract = lacksTerms(counts) ? null : counts.contract;
  const withdrawal = buyer === 'private' ? counts.withdrawal : null;
  const languages = new Set([contract ?? information, information, withdrawal ?? information]);
  const isOne = languages.size === 1;
  const help = translation && !languages.has(translation) ? translation : null;
  const onlyOriginal = onlyOriginalOf(counts, buyer === 'private');
  if (isOne && !help && !onlyOriginal.terms && !onlyOriginal.order) return null;
  const all = isOne ? contract : null;
  return { all, contract, information, withdrawal, help, onlyOriginal };
}

/** The first version of the Terms whose section 2 lets a private person rely on a translation that is better for it. */
const TRANSLATION_COUNTS_SINCE = '2026-12-22';

/**
 * Whether a private person may rely on the translation of the Terms on its page where that is better for it. Without this
 * sentence beside `languageLineOf`, the line would promise less than the Terms do.
 */
export const mayRelyOnTranslation = (
  {
    contract,
    translation,
    outOfDate = [],
    ...gaps
  }: Pick<LegalLanguage, 'contract' | 'translation'> & Gaps,
  buyer: 'private' | 'company',
  termsVersion: string
): boolean =>
  buyer === 'private' &&
  translation !== null &&
  translation !== contract &&
  !outOfDate.includes('contract') &&
  !lacksTerms(gaps) &&
  termsVersion >= TRANSLATION_COUNTS_SINCE;

const TAG = /^[a-z]{2,3}(-[A-Z][a-z]{3})?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function dutyProblem(duty: LanguageDuty): string[] {
  if (typeof duty === 'string') return [];
  if (duty.length === 0) return ['a duty names no language'];
  const wrong = duty.filter((language) => !TAG.test(language));
  return wrong.length > 0 ? [`no language code: ${wrong.join(', ')}`] : [];
}

/** What is wrong with a row, in words for the person who writes it; empty: nothing. */
export function problemsOf(duties: LanguageDuties): string[] {
  const values = [duties.privatePeople, duties.companies].flatMap((set) =>
    LEGAL_TEXTS.map((text) => set[text])
  );
  // "No duty" is a statement about a law as well.
  const proof: [missing: boolean, problem: string][] = values.every((duty) => duty === 'unknown')
    ? []
    : [
        [!duties.law?.trim(), 'the law is missing'],
        [!/^https?:\/\//.test(duties.link ?? ''), 'the link to the law is missing'],
        [!DAY.test(duties.readOn ?? ''), 'the day on which it was read is missing'],
        [duties.proof === 'none', 'it does not say how the law was read'],
      ];
  return [
    ...values.flatMap(dutyProblem),
    ...proof.flatMap(([missing, problem]) => (missing ? [problem] : [])),
  ];
}
