/**
 * What the page /<lang>/availability says about each country: free plan, paid plans, work with us, and why.
 *
 * The states come from the account server, with reason codes for the first three: at the build from `data/availability.json`
 * (utils/availability-data.ts), in the browser from `GET /availability`, which also knows today's changes. The words are `pages.availability` in the catalogs. The browser runs this
 * file too, so it imports no data.
 */
import { countryName } from './country-name';
import { REGION_COUNTRIES, type RegionId } from './region-countries';

export { countryName, REGION_COUNTRIES, type RegionId };

/** The words of the page, best first. */
export const STATES = [
  'open',
  'work_only',
  'order_request',
  'check',
  'offer',
  'reseller',
  'not_yet',
  'closed',
] as const;
export type State = (typeof STATES)[number];

/** In the order in which a visitor needs them: the first three are shown. */
export const REASONS = [
  'eu_law',
  'no_way_to_pay',
  'own_encryption_rules',
  'work_use_only',
  'data_representative',
  'tax_registration',
  'tax_representative',
  'tax_held_back',
  'offer_only',
  'over_limit',
  'province_differs',
] as const;
export type Reason = (typeof REASONS)[number];
export const MAX_REASONS = 3;

export const LINES = ['free', 'companies', 'privatePeople', 'partners'] as const;
export type Line = (typeof LINES)[number];
type SoldLine = Exclude<Line, 'partners'>;

export interface AvailabilityRow {
  /** ISO 3166-1 alpha-2, or `*` for every country without a row. */
  country: string;
  /** Empty for the whole country. */
  area: string;
  free: string;
  companies: string;
  privatePeople: string;
  /** Whether new partners may join there. It has no reasons. */
  partners: string;
  reasons: Record<SoldLine, string[]>;
  since: string;
}

export interface Availability {
  version: number;
  updatedOn: string;
  countries: AvailabilityRow[];
}

export interface CountryView {
  /** The value in the address: `GB`, `CA-quebec`. */
  id: string;
  country: string;
  area: string;
  states: Record<Line, State>;
  /** Keys of the texts for each line, see `reasonText`. */
  why: Record<Line, string[]>;
}

/** These rows show their state only, whatever the data says. */
const STATE_ONLY: readonly string[] = ['IR', 'SY', 'CU'] as const;
export const showsStateOnly = (row: Pick<AvailabilityRow, 'country' | 'area'>) =>
  STATE_ONLY.includes(row.country) || (row.country === 'UA' && row.area !== '');

const isState = (value: string): value is State => (STATES as readonly string[]).includes(value);

function stateOf(row: AvailabilityRow, line: Line): State {
  const value = row[line];
  if (!isState(value)) throw new Error(`Unknown state "${value}" for ${row.country}/${row.area}`);
  return value;
}

/** The key of a reason's text. Keeping back a tax says something else where a company buys by offer only. */
const reasonText = (code: Reason, row: AvailabilityRow): string =>
  code === 'tax_held_back' && row.companies !== 'offer' ? `${code}_open` : code;

/** A code this version does not know is left out: the state counts, the reason only explains it. */
function whyOf(row: AvailabilityRow): CountryView['why'] {
  const codes = Object.values(row.reasons).flat();
  const silent = showsStateOnly(row) || codes.includes('none');
  const shown = silent ? [] : REASONS.filter((code) => codes.includes(code)).slice(0, MAX_REASONS);
  const of = (line: SoldLine) =>
    shown.filter((code) => row.reasons[line].includes(code)).map((code) => reasonText(code, row));
  return {
    free: of('free'),
    companies: of('companies'),
    privatePeople: of('privatePeople'),
    partners: [],
  };
}

function countryView(row: AvailabilityRow): CountryView {
  return {
    id: row.area ? `${row.country}-${row.area}` : row.country,
    country: row.country,
    area: row.area,
    states: {
      free: stateOf(row, 'free'),
      companies: stateOf(row, 'companies'),
      privatePeople: stateOf(row, 'privatePeople'),
      partners: stateOf(row, 'partners'),
    },
    why: whyOf(row),
  };
}

/** A part without a row follows its country, and a country without a row follows `*`. */
export function viewOf(rows: readonly AvailabilityRow[], country: string, area = ''): CountryView {
  const find = (code: string, part: string) =>
    rows.find((row) => row.country === code && row.area === part);
  const row = find(country, area) ?? find(country, '') ?? find('*', '');
  if (!row) throw new Error('The data has no row for every other country');
  return countryView({ ...row, country, area });
}

export interface NamedView extends CountryView {
  name: string;
}

/** Every country under its region, by name, each followed by its parts with a row of their own. */
export function availabilityByRegion(
  lang: string,
  areaName: (area: string) => string,
  rows: readonly AvailabilityRow[]
): { id: RegionId; countries: NamedView[] }[] {
  const byName = (a: NamedView, b: NamedView) => a.name.localeCompare(b.name, lang);
  return (Object.keys(REGION_COUNTRIES) as RegionId[]).map((id) => ({
    id,
    countries: REGION_COUNTRIES[id]
      .map((code) => ({ ...viewOf(rows, code), name: countryName(lang, code) }))
      .sort(byName)
      .flatMap((country) => [
        country,
        ...rows
          .filter((row) => row.country === country.country && row.area !== '')
          .map((row) => ({
            ...countryView(row),
            name: `${country.name}: ${areaName(row.area)}`,
          }))
          .sort(byName),
      ]),
  }));
}

/** There the careers pages say nothing about the visitor's place. */
export function closedCountries(rows: readonly AvailabilityRow[]): string[] {
  return rows.filter((r) => r.area === '' && r.companies === 'closed').map((r) => r.country);
}

export const availabilityHref = (lang: string): string => `/${lang}/availability`;
