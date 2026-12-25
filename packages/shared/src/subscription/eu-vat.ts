/**
 * The standard VAT rate of each EU member state, by the first day it counts, oldest first. One table for the prices the
 * website shows a private visitor, the price before an order and the invoice, so that the three can never differ.
 * A rate that ended stays in its row: a service has the rate of its day.
 *
 * How to check: ask the "Taxes in Europe" database for the standard rate of the day, compare, and set `EU_VAT_CHECKS`.
 * Do it on the first working day of a year, before a change that a country announced, and at least every six months
 * (`staleVatChecks` names the countries where it is late).
 */
export interface VatRatePeriod {
  /** ISO day on which the rate starts. */
  from: string;
  /** Percent; Finland has a half point. */
  pct: number;
}

export const EU_STANDARD_VAT: Readonly<Record<string, readonly VatRatePeriod[]>> = {
  AT: [{ from: '2025-01-01', pct: 20 }],
  BE: [{ from: '2025-01-01', pct: 21 }],
  BG: [{ from: '2025-01-01', pct: 20 }],
  HR: [{ from: '2025-01-01', pct: 25 }],
  CY: [{ from: '2025-01-01', pct: 19 }],
  CZ: [{ from: '2025-01-01', pct: 21 }],
  DK: [{ from: '2025-01-01', pct: 25 }],
  EE: [{ from: '2025-07-01', pct: 24 }],
  FI: [{ from: '2025-01-01', pct: 25.5 }],
  FR: [{ from: '2025-01-01', pct: 20 }],
  DE: [{ from: '2025-01-01', pct: 19 }],
  GR: [{ from: '2025-01-01', pct: 24 }],
  HU: [{ from: '2025-01-01', pct: 27 }],
  IE: [{ from: '2025-01-01', pct: 23 }],
  IT: [{ from: '2025-01-01', pct: 22 }],
  LV: [{ from: '2025-01-01', pct: 21 }],
  LT: [{ from: '2025-01-01', pct: 21 }],
  LU: [{ from: '2025-01-01', pct: 17 }],
  MT: [{ from: '2025-01-01', pct: 18 }],
  NL: [{ from: '2025-01-01', pct: 21 }],
  PL: [{ from: '2025-01-01', pct: 23 }],
  PT: [{ from: '2025-01-01', pct: 23 }],
  RO: [{ from: '2025-08-01', pct: 21 }],
  SK: [{ from: '2025-01-01', pct: 23 }],
  SI: [{ from: '2025-01-01', pct: 22 }],
  ES: [{ from: '2025-01-01', pct: 21 }],
  SE: [{ from: '2025-01-01', pct: 25 }],
};

/** The ISO codes of the 27 member states. */
export const EU_COUNTRIES: readonly string[] = Object.keys(EU_STANDARD_VAT);

export function isEuCountry(country: string | null | undefined): boolean {
  return country ? Object.hasOwn(EU_STANDARD_VAT, country) : false;
}

/** The standard rate of a member state on a day (ISO); null outside the EU and before the first row. */
export function euVatPct(country: string | null | undefined, on: string): number | null {
  if (!country || !isEuCountry(country)) return null;
  const begun = EU_STANDARD_VAT[country].filter((rate) => rate.from <= on.slice(0, 10));
  return begun.at(-1)?.pct ?? null;
}

/** VAT on a net amount in whole cents, rounded half up per amount. The one place where VAT is rounded. */
export function vatCents(netCents: number, pct: number): number {
  // Three decimals of a percent, so the sum stays an integer until the last division.
  return Math.floor((netCents * Math.round(pct * 1000) + 50_000) / 100_000);
}

/** When a person last compared a rate with the official source, and which source that was. */
export interface VatRateCheck {
  /** ISO day. */
  checkedOn: string;
  source: string;
}

/** The European Commission's database, which the member states fill themselves. */
const TAXES_IN_EUROPE = 'https://ec.europa.eu/taxation_customs/tedb/';
const checked = (checkedOn: string): VatRateCheck => ({ checkedOn, source: TAXES_IN_EUROPE });

export const EU_VAT_CHECKS: Readonly<Record<string, VatRateCheck>> = {
  AT: checked('2026-12-23'),
  BE: checked('2026-12-23'),
  BG: checked('2026-12-23'),
  HR: checked('2026-12-23'),
  CY: checked('2026-12-23'),
  CZ: checked('2026-12-23'),
  DK: checked('2026-12-23'),
  EE: checked('2026-12-23'),
  FI: checked('2026-12-23'),
  FR: checked('2026-12-23'),
  DE: checked('2026-12-23'),
  GR: checked('2026-12-23'),
  HU: checked('2026-12-23'),
  IE: checked('2026-12-23'),
  IT: checked('2026-12-23'),
  LV: checked('2026-12-23'),
  LT: checked('2026-12-23'),
  LU: checked('2026-12-23'),
  MT: checked('2026-12-23'),
  NL: checked('2026-12-23'),
  PL: checked('2026-12-23'),
  PT: checked('2026-12-23'),
  RO: checked('2026-12-23'),
  SK: checked('2026-12-23'),
  SI: checked('2026-12-23'),
  ES: checked('2026-12-23'),
  SE: checked('2026-12-23'),
};

/** A rate that nobody confirmed for this many months is shown to the operator. */
export const VAT_CHECK_MONTHS = 6;

/** The countries of `rates` without a readable check date, or with one older than six months on `today` (ISO). */
export function staleVatChecks(
  today: string,
  checks: Readonly<Record<string, VatRateCheck | undefined>> = EU_VAT_CHECKS,
  rates: Readonly<Record<string, unknown>> = EU_STANDARD_VAT
): string[] {
  const limit = new Date(`${today.slice(0, 10)}T00:00:00.000Z`);
  const day = limit.getUTCDate();
  limit.setUTCMonth(limit.getUTCMonth() - VAT_CHECK_MONTHS);
  // 31 August minus six months is the last day of February, not 3 March.
  if (limit.getUTCDate() !== day) limit.setUTCDate(0);
  const oldest = limit.toISOString().slice(0, 10);
  return Object.keys(rates).filter((country) => {
    const check = checks[country];
    if (!check?.source || !/^\d{4}-\d{2}-\d{2}$/.test(check.checkedOn)) return true;
    return check.checkedOn < oldest || check.checkedOn > today.slice(0, 10);
  });
}
