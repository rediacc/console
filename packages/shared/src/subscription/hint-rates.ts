/**
 * The official euro rates of one day, and the amount in local money ("about") that they give beside a price. The hint
 * changes no price, no order and no invoice: those stay in the currency of their list.
 *
 * One source: the euro reference rates of the European Central Bank, around 16:00 CET on every working day except the
 * closing days of TARGET. The bank publishes them "for information purposes only"
 * (https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html, read on
 * 2026-12-23), so a page shows the day of the rate and says that the bank of the payer decides the amount.
 *
 * Between two currencies that are not the euro, each one's own euro rate counts, as for tax (Directive 2006/112/EC,
 * Art. 91(2), https://eur-lex.europa.eu/eli/dir/2006/112/2025-04-14, read on 2026-12-23).
 */
import { normalizePlace } from '../locale/visitor-place.js';
import type { ListCurrency } from './price-lists.js';

/** The rates of one day. A currency without an official rate is not in it. */
export interface RateFile {
  /** The day the bank published them, YYYY-MM-DD. */
  day: string;
  /** Units for one euro as printed, by ISO 4217 code in lower case. The euro itself is left out. */
  perEur: Readonly<Record<string, string>>;
}

/** Whether this is a rate as an official list prints it, with a point. */
export const isOfficialRate = (rate: string): boolean =>
  /^\d{1,7}(?:\.\d{1,6})?$/.test(rate) && Number(rate) > 0;

/** A rate as a whole number of millionths. */
function millionths(rate: string): bigint {
  if (!isOfficialRate(rate)) throw new RangeError('not an official rate');
  const [whole, part = ''] = rate.split('.');
  return BigInt(whole + part.padEnd(6, '0'));
}

/**
 * Cents of one currency in cents of another, both rates for one euro (`'1'` for the euro), half away from zero and
 * without a float. So an amount taken back at a rate is exactly what was given at it.
 */
export function centsAtRates(cents: number, fromPerEur: string, toPerEur: string): number {
  const above = millionths(toPerEur);
  const below = millionths(fromPerEur);
  const rounded = Number((2n * BigInt(Math.abs(cents)) * above + below) / (2n * below));
  return cents < 0 && rounded !== 0 ? -rounded : rounded;
}

/**
 * The countries that pay in a currency of the bank's list and in no other: Unicode CLDR 49,
 * supplemental/currencyData.json, read on 2026-12-23. Countries with US dollars are left out, since the dollar list is open
 * to them. When the bank stops a rate, as it did for the ruble, the file has none and the hint goes by itself.
 */
const COUNTRIES_BY_MONEY: Readonly<Record<string, string>> = {
  aud: 'AU CC CX HM KI NF NR TV',
  brl: 'BR',
  cad: 'CA',
  chf: 'CH LI',
  cny: 'CN',
  czk: 'CZ',
  dkk: 'DK FO GL',
  eur: 'AD AT AX BE BG BL CY DE EA EE ES FI FR GF GP GR HR IC IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM TF VA XK YT',
  gbp: 'GB GG GS IM JE TA',
  hkd: 'HK',
  huf: 'HU',
  idr: 'ID',
  ils: 'IL',
  inr: 'IN',
  isk: 'IS',
  jpy: 'JP',
  krw: 'KR',
  mxn: 'MX',
  myr: 'MY',
  nok: 'BV NO SJ',
  nzd: 'CK NU NZ PN TK',
  php: 'PH',
  pln: 'PL',
  ron: 'RO',
  sek: 'SE',
  sgd: 'SG',
  thb: 'TH',
  try: 'TR',
  zar: 'ZA',
};
const MONEY_OF = new Map(
  Object.entries(COUNTRIES_BY_MONEY).flatMap(([currency, countries]) =>
    countries.split(' ').map((country) => [country, currency] as const)
  )
);

/** The money of a place when it may have an official euro rate; null for every other one. */
export const localMoneyOf = (place: string | null | undefined): string | null =>
  MONEY_OF.get(normalizePlace(place)?.slice(0, 2) ?? '') ?? null;

/** Money that people write without a small unit. */
const WHOLE_UNITS: readonly string[] = ['huf', 'idr', 'isk', 'jpy', 'krw'] as const;

/** The bank is silent for five days at the longest (Easter), and the daily run comes one night later. */
export const HINT_MAX_AGE_DAYS = 7;

export interface HintInput {
  /** The price beside which the hint stands, with VAT when that price is with VAT. */
  cents: number;
  currency: ListCurrency;
  /** The place of the visitor (`resolvePlace(...).id`) or the billing country. */
  country: string | null | undefined;
  /** The lists open there (`openLists`): with a price list in the own money, that list is the answer and not a hint. */
  open: readonly ListCurrency[];
  file: RateFile | null | undefined;
  /** ISO day, UTC. */
  today: string;
}

export interface LocalHint {
  /** ISO 4217, lower case. */
  currency: string;
  /** Hundredths of the unit in every currency, as in the price lists. */
  cents: number;
  /** Decimals to show. */
  digits: 0 | 2;
  /** The day of the rate. It must stand beside the amount. */
  day: string;
}

const DAY_MS = 86_400_000;

function isFresh(day: string, today: string): boolean {
  const age = (Date.parse(today) - Date.parse(day)) / DAY_MS;
  return age >= 0 && age <= HINT_MAX_AGE_DAYS;
}

/** A price in another money at the rates of the file, to the cent; null when a rate of the two is missing. */
function amountIn(cents: number, from: string, to: string, { perEur }: RateFile): number | null {
  const [fromRate, toRate] = [from, to].map((money) => (money === 'eur' ? '1' : perEur[money]));
  if (!fromRate || !toRate || !isOfficialRate(fromRate) || !isOfficialRate(toRate)) return null;
  return centsAtRates(cents, fromRate, toRate);
}

/**
 * "About" what a price is in the money of the country; null when there is no honest answer. Three figures, rounded up, so
 * that the hint looks like one and is not below the official rate.
 */
export function hintOf(input: HintInput): LocalHint | null {
  const { cents, currency, country, file, today } = input;
  const local = localMoneyOf(country);
  if (!local || input.open.some((list) => list === local)) return null;
  if (!file || !isFresh(file.day, today) || !Number.isSafeInteger(cents) || cents <= 0) return null;
  const exact = amountIn(cents, currency, local, file);
  if (exact === null) return null;
  const whole = WHOLE_UNITS.includes(local);
  const step = Math.max(10 ** (String(exact).length - 3), whole ? 100 : 1);
  const about = Math.max(Math.ceil(exact / step), 1) * step;
  return { currency: local, cents: about, digits: whole || about >= 10_000 ? 0 : 2, day: file.day };
}
