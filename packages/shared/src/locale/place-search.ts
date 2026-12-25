/**
 * The search for a country in the menu "Location and language", one list of words for the website and the portal. A country
 * is found by its name in the language of the reader, in each language of its people, in English, and by the names below.
 */
import { languagesOfCountry } from './visitor-place.js';

/** What people type and no list of names holds, in English; the official names come from the browser. */
const OTHER_NAMES: Readonly<Record<string, string>> = {
  'CY-north':
    'northern cyprus|north cyprus|nordzypern|kuzey kıbrıs|kktc|trnc|βόρεια κύπρος|girne|kyrenia|gazimağusa|mersin 10',
  AE: 'uae|emirates',
  BA: 'bosnia',
  CD: 'drc|dr congo|zaire',
  CG: 'republic of the congo',
  CI: 'ivory coast',
  CV: 'cape verde',
  CZ: 'czech republic',
  FK: 'falklands',
  GB: 'uk|great britain|britain|england|scotland|wales|northern ireland',
  KP: 'north korea',
  KR: 'south korea|korea',
  MK: 'macedonia',
  MM: 'burma',
  NL: 'holland',
  PS: 'palestine',
  RU: 'russian federation',
  SZ: 'swaziland',
  TL: 'east timor',
  TR: 'turkey',
  US: 'usa|america|united states of america',
  VA: 'vatican',
};

/** Lower case without accents; the Turkish letters i and ı are one here. */
export const plainText = (text: string): string =>
  text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ı', 'i').trim();

/** The words a country is found by beside its name on the page. `nameIn` gives its name in a language. */
export function countryTerms(
  code: string,
  nameIn: (code: string, language: string) => string | null | undefined
): string[] {
  // No list of names knows a part of a country.
  const names = code.includes('-')
    ? []
    : [...languagesOfCountry(code), 'en'].map((language) => nameIn(code, language));
  const terms = [code, ...(OTHER_NAMES[code]?.split('|') ?? []), ...names];
  return [...new Set(terms.filter((term): term is string => Boolean(term)))];
}

export interface SearchOption {
  label: string;
  /** Other names the search finds it by. */
  terms: readonly string[];
}

/** Better is lower; null is no match. */
function rank({ label, terms }: SearchOption, wanted: string): number | null {
  const own = plainText(label);
  const others = terms.map(plainText);
  if (own === wanted || others.includes(wanted)) return 0;
  if (own.startsWith(wanted)) return 1;
  if (others.some((term) => term.length > 3 && term.startsWith(wanted))) return 2;
  if (own.split(/[\s(-]+/).some((word) => word.startsWith(wanted))) return 3;
  return own.includes(wanted) ? 4 : null;
}

/** The options that match, the best first; all of them, untouched, without a search. */
export function matchOptions<T extends SearchOption>(
  options: readonly T[],
  search: string
): readonly T[] {
  const wanted = plainText(search);
  if (!wanted) return options;
  return options
    .map((option) => ({ option, at: rank(option, wanted) }))
    .filter((found): found is { option: T; at: number } => found.at !== null)
    .sort((a, b) => a.at - b.at)
    .map(({ option }) => option);
}
