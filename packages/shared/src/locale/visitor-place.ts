/**
 * Location, currency and language of a visitor: one rule for the website and the portal. Location decides currency, tax and
 * what can be bought; language decides the words; neither changes the other. Everything here is a pure function: who stores
 * a choice, and where, is up to the page.
 *
 * What the law asks (both read in the official text on 2026-12-23):
 * - Nobody is sent to another language version because of the place, without an explicit yes, and the first version stays
 *   within reach: Regulation (EU) 2018/302, Art. 3(2), https://eur-lex.europa.eu/eli/reg/2018/302/oj. So a language is
 *   only ever offered (`languageToOffer`). Art. 4(1)(b): a customer of the Union may buy on the terms of every other
 *   member state, so a currency chosen by hand counts wherever its price list is open.
 * - Storage without consent only for what the user asked for: Directive 2002/58/EC, Art. 5(3),
 *   https://eur-lex.europa.eu/eli/dir/2002/58/2009-12-19. So only a choice by hand is stored or carried by a link; the
 *   guess has no place in `VisitorChoice`.
 *
 * The region of the data is another question and is never answered here.
 */
import { matchLanguage } from '../i18n/types.js';

/** What the visitor chose by hand; a missing part was never chosen. The only thing that is stored or carried by a link. */
export interface VisitorChoice {
  /** ISO 3166-1 alpha-2, or a part of a country as the page on availability writes it: `CA-quebec` (the server: `CA/quebec`). */
  place?: string;
  /** ISO 4217, lower case. */
  currency?: string;
  /** When each part was chosen, in seconds since 1970: the website and the portal store it apart, and the newer one counts. */
  placeAt?: number;
  currencyAt?: number;
}

export interface PlaceFacts {
  /** The country that the edge saw (`/api/geo`). */
  guess?: string | null;
  chosen?: VisitorChoice | null;
  /** The billing country of the organization, in the portal. An order asks for it alone. */
  billing?: string | null;
}

export type PlaceSource = 'billing' | 'chosen' | 'guess' | 'none';

export interface VisitorPlace {
  /** `DE` or `CA-quebec`; null when nothing is known. */
  id: string | null;
  country: string | null;
  area: string | null;
  source: PlaceSource;
}

export interface VisitorCurrency<C extends string> {
  /** Null only when no list is open. */
  currency: C | null;
  /** The lists that the location may pay with, its own first. A page asks for the currency when there is more than one. */
  open: readonly C[];
  source: 'chosen' | 'place';
  /** A choice by hand whose list is not open here. It stays stored and counts again where the list is open. */
  notOpenHere: string | null;
}

/**
 * The languages of each country, the likeliest first: the official languages of the whole country by the share of people who
 * use them. Unicode CLDR 49, supplemental/territoryInfo.json, read on 2026-12-23, with these changes: one script for each
 * language except Traditional Chinese (`zh-Hant`), one Norwegian (`no`), no spoken-only varieties, and Ukrainian alone for
 * Ukraine. `IC` (Canary Islands) and `EA` (Ceuta, Melilla) stand here because they have country rows. It is a
 * guess for a question to the reader, never the language that a law asks for in a contract.
 */
const COUNTRIES_BY_LANGUAGES: readonly (readonly [languages: string, countries: string])[] = [
  ['', 'AQ BV HM TF'],
  ['am', 'ET'],
  ['ar', 'AE BH EG EH IQ JO KW LB LY MR OM PS QA SA SY YE'],
  ['ar en', 'SD'],
  ['ar fr', 'DZ TD TN'],
  ['ar fr tzm', 'MA'],
  ['ar zdj wni fr', 'KM'],
  ['az', 'AZ'],
  ['bg', 'BG'],
  ['bi en fr', 'VU'],
  ['bn', 'BD'],
  ['bs hr sr', 'BA'],
  ['ca', 'AD'],
  ['cs', 'CZ'],
  ['da', 'DK'],
  ['de', 'AT DE LI'],
  ['de fr it', 'CH'],
  ['dv', 'MV'],
  ['dz', 'BT'],
  ['el', 'GR'],
  // The north of Cyprus has no code of its own, so only a place that names it is told apart (`CY-north`). The law of the
  // Union is suspended there (Protocol 10 to the Act of Accession of 2003, Art. 1(1), read on 2026-12-23).
  ['el tr', 'CY'],
  [
    'en',
    'AG AI AU BB BM BS BZ CC CK CX DM FK FM GB GD GG GH GI GM GS GY IO JE JM KN KY LC LR MP MS NA NF PN SB SH SL SS TC TT UM US VC VG VI ZA ZM',
  ],
  ['en ch', 'GU'],
  ['en fil', 'PH'],
  ['en fr', 'CA'],
  ['en ga', 'IE'],
  ['en gil', 'KI'],
  ['en gv', 'IM'],
  ['en hif fj', 'FJ'],
  ['en mh', 'MH'],
  ['en mi', 'NZ'],
  ['en na', 'NR'],
  ['en niu', 'NU'],
  ['en nl', 'SX'],
  ['en ny', 'MW'],
  ['en ss', 'SZ'],
  ['en tn', 'BW'],
  ['en yo', 'NG'],
  ['en zh ms ta', 'SG'],
  ['es', 'AR CL CO CR CU DO EA ES GT HN IC MX NI PA SV UY VE'],
  ['es en', 'PR'],
  ['es fr pt', 'GQ'],
  ['es qu', 'EC PE'],
  ['es qu ay', 'BO'],
  ['et', 'EE'],
  ['fa', 'IR'],
  ['fa ps', 'AF'],
  ['fi sv', 'FI'],
  ['fo', 'FO'],
  ['fr', 'BF BJ BL CD CG CI FR GA GF GN GP MC MF ML MQ NC NE PM RE TG WF YT'],
  ['fr ar', 'DJ'],
  ['fr en', 'CM MU SC'],
  ['fr lb de', 'LU'],
  ['fr ty', 'PF'],
  ['gn es', 'PY'],
  ['he ar', 'IL'],
  ['hi en', 'IN'],
  ['hr', 'HR'],
  ['ht fr', 'HT'],
  ['hu', 'HU'],
  ['hy', 'AM'],
  ['id', 'ID'],
  ['is', 'IS'],
  ['it', 'IT SM VA'],
  ['ja', 'JP'],
  ['ka', 'GE'],
  ['kl', 'GL'],
  ['km', 'KH'],
  ['ko', 'KP KR'],
  ['ky ru', 'KG'],
  ['lo', 'LA'],
  ['lt', 'LT'],
  ['lv', 'LV'],
  ['mg fr en', 'MG'],
  ['mk', 'MK'],
  ['mn', 'MN'],
  ['ms', 'BN MY'],
  ['mt en', 'MT'],
  ['my', 'MM'],
  ['ne', 'NP'],
  ['nl', 'BQ NL SR'],
  ['nl fr de', 'BE'],
  ['nl pap', 'AW'],
  ['no', 'NO SJ'],
  ['pap nl', 'CW'],
  ['pau en', 'PW'],
  ['pl', 'PL'],
  ['pt', 'AO BR CV GW MZ PT ST'],
  ['pt tet', 'TL'],
  ['rn fr en', 'BI'],
  ['ro', 'MD RO'],
  ['ru', 'RU'],
  ['ru be', 'BY'],
  ['ru kk', 'KZ'],
  ['rw en fr', 'RW'],
  ['sg fr', 'CF'],
  ['si ta', 'LK'],
  ['sk', 'SK'],
  ['sl', 'SI'],
  ['sm en', 'AS WS'],
  ['sn en nd', 'ZW'],
  ['so ar', 'SO'],
  ['sq', 'AL'],
  ['sq sr', 'XK'],
  ['sr', 'ME RS'],
  ['st en', 'LS'],
  ['sv', 'AX SE'],
  ['sw en', 'KE TZ UG'],
  ['tg', 'TJ'],
  ['th', 'TH'],
  ['ti en ar', 'ER'],
  ['tk', 'TM'],
  ['tkl en', 'TK'],
  ['to en', 'TO'],
  ['tpi en ho', 'PG'],
  ['tr', 'TR'],
  ['tvl en', 'TV'],
  ['uk', 'UA'],
  ['ur en', 'PK'],
  ['uz', 'UZ'],
  ['vi', 'VN'],
  ['wo fr', 'SN'],
  ['zh', 'CN'],
  ['zh-Hant', 'TW'],
  ['zh-Hant en', 'HK'],
  ['zh-Hant pt', 'MO'],
];

const LANGUAGES_BY_COUNTRY: ReadonlyMap<string, readonly string[]> = new Map(
  COUNTRIES_BY_LANGUAGES.flatMap(([languages, countries]) => {
    const list = languages.split(' ').filter(Boolean);
    return countries.split(' ').map((country) => [country, list] as const);
  })
);

/** Parts of a country where most people speak another language than in the rest of it. */
const LANGUAGES_BY_PART: ReadonlyMap<string, readonly string[]> = new Map([
  ['CA-quebec', ['fr', 'en']],
  ['CY-north', ['tr']],
]);

/** Greece and the United Kingdom are written differently in tax numbers. */
const OTHER_CODES: Readonly<Record<string, string>> = { EL: 'GR', UK: 'GB' };

const PLACE = /^([a-z]{2})(?:[-/]([a-z][a-z-]{1,39}))?$/i;
const CURRENCY = /^[a-z]{3}$/i;

/** `ca-Quebec` and `CA/quebec` as `CA-quebec`; null for anything that names no country. The part is not checked, only its shape. */
export function normalizePlace(value: string | null | undefined): string | null {
  const match = PLACE.exec(value?.trim() ?? '');
  if (!match) return null;
  const code = match[1].toUpperCase();
  const country = OTHER_CODES[code] ?? code;
  if (!LANGUAGES_BY_COUNTRY.has(country)) return null;
  return match[2] ? `${country}-${match[2].toLowerCase()}` : country;
}

const normalizeCurrency = (value: string | null | undefined): string | null => {
  const code = value?.trim() ?? '';
  return CURRENCY.test(code) ? code.toLowerCase() : null;
};

/**
 * The billing country before the choice by hand, the choice before the guess. A choice or a guess that names no country is
 * passed over. A billing country that cannot be read makes the place unknown: an order must never follow a guess instead.
 */
export function resolvePlace({ billing, chosen, guess }: PlaceFacts): VisitorPlace {
  const answers = [
    ['billing', billing],
    ['chosen', chosen?.place],
    ['guess', guess],
  ] as const;
  for (const [source, value] of answers) {
    const id = normalizePlace(value);
    if (id) return { id, country: id.slice(0, 2), area: id.slice(3) || null, source };
    if (source === 'billing' && value?.trim()) break;
  }
  return { id: null, country: null, area: null, source: 'none' };
}

/** Parts of a country that people find as a place of their own, because other things can be bought there. */
export const PLACES_OF_THEIR_OWN: readonly string[] = ['CY-north'] as const;

/** What a place counts as wherever one chooses a country: such a part, else the country alone. */
export const placeEntry = ({ id, country }: Pick<VisitorPlace, 'id' | 'country'>): string | null =>
  id && PLACES_OF_THEIR_OWN.includes(id) ? id : country;

/**
 * The currency for a location (`placeEntry`): the one chosen by hand while its list is open there, else the
 * first list of the location. `openLists` is the answer of the module of the price lists, the default of the country first.
 */
export function resolveCurrency<C extends string>(
  country: string | null,
  chosen: VisitorChoice | null | undefined,
  openLists: (country: string | null) => readonly C[]
): VisitorCurrency<C> {
  const open = openLists(country);
  const wanted = normalizeCurrency(chosen?.currency);
  const match = wanted ? open.find((currency) => currency.toLowerCase() === wanted) : undefined;
  if (match) return { currency: match, open, source: 'chosen', notOpenHere: null };
  return { currency: open[0] ?? null, open, source: 'place', notOpenHere: wanted };
}

/** The languages of a place as language tags, the likeliest first; none for an unknown one. */
export function languagesOfCountry(place: string | null | undefined): readonly string[] {
  const id = normalizePlace(place) ?? '';
  return LANGUAGES_BY_PART.get(id) ?? LANGUAGES_BY_COUNTRY.get(id.slice(0, 2)) ?? [];
}

/** Language and script: `zh-TW` and `zh-Hant` are one, `zh` is another, `pt-BR` is `pt`. */
function languageKey(tag: string): string | null {
  try {
    const { language, script } = new Intl.Locale(tag).maximize();
    return `${language}-${script ?? ''}`;
  } catch {
    return null;
  }
}

/**
 * The answer of `matchLanguage` for one tag, but only in the script of the reader. It decides what is offered: `zh-TW` is
 * answered with `zh` on a page that needs some text, and yet nobody asks that reader to change to it.
 */
export function matchSameScript<L extends string>(tag: string, available: readonly L[]): L | null {
  const language = matchLanguage(tag, available);
  return language && languageKey(language) === languageKey(tag) ? language : null;
}

export interface LanguageFacts<L extends string> {
  /** The language of the page that is open. */
  page: L;
  /** The languages of the browser, the preferred first. */
  browser: readonly string[];
  /** `resolvePlace(...).id`: a part of a country can have another first language. */
  place: string | null;
  /** The language that the reader chose by hand, or null. */
  chosen: string | null;
  /** The languages that are open on this surface. */
  available: readonly L[];
}

/**
 * The language to ask about, or null for no question. The browser knows the reader better than the place does, so the place
 * counts only when the browser names neither a language of the website nor one of the place: a reader of Greek in Cyprus
 * has said which of its languages is theirs, and must not be offered Turkish. A page in any language of the place is good
 * enough, and only its first language is offered. Never a reason to open another version without a yes.
 */
export function languageToOffer<L extends string>(facts: LanguageFacts<L>): L | null {
  const { page, browser, place, chosen, available } = facts;
  if (chosen) return null;
  for (const tag of browser) {
    const preferred = matchSameScript(tag, available);
    if (preferred) return preferred === page ? null : preferred;
  }
  const local = languagesOfCountry(place);
  const keys = local.map(languageKey);
  if (keys.includes(languageKey(page))) return null;
  if (browser.some((tag) => keys.includes(languageKey(tag) ?? ''))) return null;
  return local[0] ? matchSameScript(local[0], available) : null;
}

/**
 * The names in an address. `place` and not `country`: that one belongs to the pages that show one country (availability,
 * prices, the application of partners), whose address people pass on, and it is no choice of the person who opens it.
 */
const PLACE_PARAM = 'place';
const CURRENCY_PARAM = 'currency';

const PLACE_AT_PARAM = 'placeAt';
const CURRENCY_AT_PARAM = 'currencyAt';
/** Every name that a link of ours can carry a choice under. */
export const CHOICE_PARAMS: readonly string[] = [
  PLACE_PARAM,
  PLACE_AT_PARAM,
  CURRENCY_PARAM,
  CURRENCY_AT_PARAM,
];

const secondsOf = (text: string | null | undefined): number | undefined =>
  /^[1-9]\d{0,11}$/.test(text ?? '') ? Number(text) : undefined;

/** What was chosen by hand at `now`; both parts of `choice` get that time. */
export function chosenAt(
  choice: Pick<VisitorChoice, 'place' | 'currency'>,
  now = new Date()
): VisitorChoice {
  const at = Math.floor(now.getTime() / 1000);
  const { place, currency } = choice;
  return { ...(place && { place, placeAt: at }), ...(currency && { currency, currencyAt: at }) };
}

/** The choice in a query string, or in a stored text of `choiceToSearch`. A part without the right shape is dropped. */
export function choiceFromSearch(search: string): VisitorChoice {
  const params = new URLSearchParams(search);
  const place = normalizePlace(params.get(PLACE_PARAM));
  const currency = normalizeCurrency(params.get(CURRENCY_PARAM));
  const placeAt = place ? secondsOf(params.get(PLACE_AT_PARAM)) : undefined;
  const currencyAt = currency ? secondsOf(params.get(CURRENCY_AT_PARAM)) : undefined;
  return {
    ...(place && { place }),
    ...(placeAt && { placeAt }),
    ...(currency && { currency }),
    ...(currencyAt && { currencyAt }),
  };
}

function writeChoice(params: URLSearchParams, choice: VisitorChoice | null | undefined): void {
  const place = normalizePlace(choice?.place);
  const currency = normalizeCurrency(choice?.currency);
  const values: [name: string, value: string | null | undefined][] = [
    [PLACE_PARAM, place],
    [PLACE_AT_PARAM, place && choice?.placeAt?.toString()],
    [CURRENCY_PARAM, currency],
    [CURRENCY_AT_PARAM, currency && choice?.currencyAt?.toString()],
  ];
  for (const [name, value] of values) {
    if (value) params.set(name, value);
    else params.delete(name);
  }
}

/** `place=CA-quebec&placeAt=1798070400&currency=cad&currencyAt=1798070400`, also the text to store; empty without a choice. */
export function choiceToSearch(choice: VisitorChoice): string {
  const params = new URLSearchParams();
  writeChoice(params, choice);
  return params.toString();
}

/**
 * A link between the website and the portal with the choice of now. Only for our own hosts, which the caller checks. A
 * link that is neither a path nor http(s) stays as it is.
 */
export function withChoice(href: string, choice: VisitorChoice | null | undefined): string {
  if (!/^(?:\/(?!\/)|https?:\/\/)/i.test(href)) return href;
  const url = new URL(href, 'https://site.invalid');
  const before = choiceToSearch(choiceFromSearch(url.search));
  if (before === choiceToSearch(choice ?? {})) return href;
  writeChoice(url.searchParams, choice);
  return href.startsWith('/') ? `${url.pathname}${url.search}${url.hash}` : url.href;
}

/**
 * What is stored after a link brought a choice, part by part: the newer one counts, so a link from the other site never
 * takes back what was chosen here later. One without a time only fills a part that is missing.
 */
export function mergeChoice(
  stored: VisitorChoice | null | undefined,
  arrived: VisitorChoice
): VisitorChoice {
  const wins = (has: string | undefined, at = 0, stands?: string, since = 0) =>
    has !== undefined && (stands === undefined || at > since);
  const from = (part: boolean) => (part ? arrived : stored);
  const place = from(wins(arrived.place, arrived.placeAt, stored?.place, stored?.placeAt));
  const currency = from(
    wins(arrived.currency, arrived.currencyAt, stored?.currency, stored?.currencyAt)
  );
  return {
    ...(place?.place && { place: place.place }),
    ...(place?.placeAt && { placeAt: place.placeAt }),
    ...(currency?.currency && { currency: currency.currency }),
    ...(currency?.currencyAt && { currencyAt: currency.currencyAt }),
  };
}
