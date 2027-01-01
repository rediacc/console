/**
 * What the form of a reseller and the account server share: the text about the data of the applicant and the limits of the
 * fields. The text answers Article 13 of the GDPR, and Article 21(4) with a part of its own; read on 2026-12-24:
 * https://eur-lex.europa.eu/eli/reg/2016/679/oj
 *
 * An application keeps the version that the form showed, one for all languages. So a changed word or a new language needs a
 * new version, and a changed time also `KEEP_MONTHS`, which the server deletes by. The translations go in through
 * `npm run legal:translations`, which records who made them from which words.
 */
import words from './reseller-application.json' with { type: 'json' };

export type ResellerNotice = typeof words.en;
const { version, ...notices } = words;
export const RESELLER_NOTICE_VERSION = version;
/** Every language of the file; a page whose language is not in it shows the English text. */
export const RESELLER_NOTICE: Readonly<Record<string, ResellerNotice>> = notices;

/** Months until an application is deleted, by what happened to it. */
export const KEEP_MONTHS = { undecided: 12, declined: 6, invited: 12 } as const;

/** How the reseller would pay the seller. */
export const RESELLER_PAY_WAYS = ['eu_account', 'transfer', 'unsure'] as const;
export type ResellerPayWay = (typeof RESELLER_PAY_WAYS)[number];

/** The longest text of each field. */
export const RESELLER_FIELDS = {
  ...{ company: 200, contactName: 200, email: 254, website: 300 },
  ...{ sells: 1000, customers: 1000, payNote: 500, languages: 10 },
} as const;
