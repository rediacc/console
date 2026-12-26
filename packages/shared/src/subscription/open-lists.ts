/**
 * Which price lists a country has, without the prices: the menu of the website asks this on every page, and only the page
 * with prices needs the tables. Everybody else reads it through `price-lists.ts` and `eur-prices.ts`.
 */
import { normalizePlace } from '../locale/visitor-place.js';
import { EU_COUNTRIES } from './eu-vat.js';

/** In the order in which a customer sees them after the first one. */
export const LIST_CURRENCIES = [
  'eur',
  'usd',
  'gbp',
  'aud',
  'cad',
  'nzd',
  'sgd',
  'hkd',
  'huf',
] as const;
export type ListCurrency = (typeof LIST_CURRENCIES)[number];

/**
 * The billing countries that pay in euros: the EU, the other countries of the European Economic Area, Switzerland, the
 * United Kingdom, and the small states inside that use the euro. Wider than the list for VAT (`isEuCountry`).
 */
export const EURO_BILLING_COUNTRIES: readonly string[] = [
  ...['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU'],
  ...['IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK'],
  ...['IS', 'LI', 'NO'],
  ...['CH', 'GB'],
  ...['AD', 'MC', 'SM', 'VA'],
];

export type PriceCurrency = 'usd' | 'eur';

/** The currency of a new order, offer or renewal, from the billing country alone; dollars while it is not known. */
export const currencyOf = (billingCountry: string | null | undefined): PriceCurrency =>
  EURO_BILLING_COUNTRIES.includes(billingCountry?.trim().toUpperCase() ?? '') ? 'eur' : 'usd';

/**
 * The switch of each list; a missing one is off. An off list is offered nowhere, with one exception: the euro or dollar
 * list of `currencyOf` is in force already and stays open to its own countries. The switches of these two only open
 * them to everybody else. So with all switches off each country has exactly the list of today.
 */
export interface ListSwitches extends Readonly<Partial<Record<ListCurrency, boolean>>> {
  /**
   * The list to show first, by country, where no payment in its usual first one arrives. The server works it out from its
   * table of ways to pay and sends it beside the switches, so that a page and an order begin with the same currency.
   */
  readonly first?: Readonly<Record<string, ListCurrency>>;
}

export const ALL_LISTS_OFF: ListSwitches = {};

/** The European Economic Area: the Union, Iceland, Liechtenstein and Norway. */
export const EEA_COUNTRIES: readonly string[] = [...EU_COUNTRIES, 'IS', 'LI', 'NO'];

/**
 * Parts of member states with a code of their own, which the edge and the address of a buyer give instead of the one of
 * the state. The Treaties apply there (TFEU, Art. 355(1) and (4), https://eur-lex.europa.eu/eli/treaty/tfeu_2016/art_355/oj,
 * read on 2026-12-23; Ceuta and Melilla are Spain and named in no exception), and Regulation (EU) 2018/302, Art. 2(13)
 * counts everybody who lives in a member state. So they get the lists of the state. Their VAT is another question.
 *
 * Saint-Barthelemy (BL) and Saint-Pierre and Miquelon (PM) are not named in Art. 355(1), and Norway may leave Svalbard
 * (SJ) out of the European Economic Area (Protocol 40 to its Agreement). They follow the rule for elsewhere.
 */
const PART_OF: Readonly<Record<string, string>> = {
  ...{ GF: 'FR', GP: 'FR', MF: 'FR', MQ: 'FR', RE: 'FR', YT: 'FR' },
  ...{ AX: 'FI', EA: 'ES', IC: 'ES' },
};

/**
 * The north of Cyprus follows the rule for elsewhere: the law of the Union is suspended there (Protocol 10 to the Act of
 * Accession of 2003, Art. 1(1)). It has no code of its own, so only a place that names the part is told apart; the bare
 * `CY` of the edge or of an address is Cyprus.
 */
const ELSEWHERE: readonly string[] = ['CY-north'] as const;

/** The countries whose own money has a list, apart from euros and US dollars. */
const OWN_LIST: Readonly<Record<string, ListCurrency>> = {
  GB: 'gbp',
  AU: 'aud',
  CA: 'cad',
  NZ: 'nzd',
  SG: 'sgd',
  HK: 'hkd',
  HU: 'huf',
};

/**
 * The lists open to a billing country, the first one being the default. Inside the European Economic Area every list that
 * is on is open on the same terms and euros always are: the country may set the default, never the choice (Regulation
 * (EU) 2018/302, Art. 4(1)). Elsewhere: the own money, euros and US dollars.
 *
 * `billingCountry` may be a place (`CA/quebec`) or a code of tax numbers (`EL`); what names no country has the dollar list
 * of today. A part of a member state has the list of today (`currencyOf`, dollars) only while every switch is off: with the
 * first one it has the lists of its state, because from then on a difference would be one of residence.
 */
export function openLists(
  billingCountry: string | null | undefined,
  switches: ListSwitches
): ListCurrency[] {
  const place = normalizePlace(billingCountry) ?? '';
  const code = ELSEWHERE.includes(place) ? '' : place.slice(0, 2);
  const started = LIST_CURRENCIES.some((currency) => switches[currency] === true);
  const country = (started && PART_OF[code]) || code;
  const today = currencyOf(country);
  const own = OWN_LIST[country];
  const first: ListCurrency[] = own && switches[own] === true ? [own, today] : [today];
  const others = EEA_COUNTRIES.includes(country) ? LIST_CURRENCIES : (['eur', 'usd'] as const);
  const open = [
    ...new Set([...first, ...others.filter((currency) => switches[currency] === true)]),
  ];
  const better = switches.first?.[code];
  return better && open.includes(better)
    ? [better, ...open.filter((currency) => currency !== better)]
    : open;
}
