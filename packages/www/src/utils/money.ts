/**
 * The one place an amount of money becomes text, for the pages and for their scripts.
 *
 * Intl writes the parts of an amount in the order the language reads them, and that is what every left-to-right locale
 * prints here, unchanged. Arabic needs help from the bidirectional algorithm: Intl gives "53 US$" (the number first, read
 * from the right), but the "$" that ends it is a neutral character, so it was drawn on the far side of its own letters,
 * "$US 53". A left-to-right mark after the symbol keeps "US$" whole. The isolate around the amount keeps the words beside
 * it out: next to a Latin plan name, the symbol would otherwise join that name and leave its number.
 */
const RIGHT_TO_LEFT_ISOLATE = '\u2067';
const LEFT_TO_RIGHT_MARK = '\u200e';
const POP_ISOLATE = '\u2069';

export interface MoneyOptions {
  /** ISO code; US dollars unless a vendor's price says otherwise. */
  currency?: string;
  /** Whole units by default, as the plan prices are shown. */
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  /** `narrowSymbol` writes "$" where a language would tell dollars apart ("US$"): for text that names no other currency. */
  currencyDisplay?: 'narrowSymbol';
}

/** The Intl locale of a site language: English prices are written the American way. */
const intlLocale = (lang: string) => (lang === 'en' ? 'en-US' : lang);

/** Formats amounts for one language: "$53", "53 $", and in Arabic "53 US$" that stays in that order anywhere. */
export function moneyFormatter(
  lang: string,
  options: MoneyOptions = {}
): (amount: number) => string {
  const format = new Intl.NumberFormat(intlLocale(lang), {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
    ...options,
  });
  if (lang !== 'ar') return (amount) => format.format(amount);
  return (amount) =>
    `${RIGHT_TO_LEFT_ISOLATE}${format.format(amount)}${LEFT_TO_RIGHT_MARK}${POP_ISOLATE}`;
}
