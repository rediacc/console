/**
 * The euro figures of services, packages and thresholds for customers and resellers in Europe. Licences are not here:
 * they have prices of their own (`eur-prices.ts`).
 *
 * The rule: the dollar figure at the rate of the euro price list (`eur-prices.ts`), to two leading digits. So $5,000 is
 * 4,677.27 euros and stands as 4,700. The figure moves by less than 5%, and by less than 2% for everything on the list
 * of today. The one exception is an amount that was decided in euros.
 *
 * It is a list like the one of the licences: never edit a version that was in force, add one for each new euro list.
 * `eur-services.test.ts` fails when a figure does not follow the rule.
 */
import { EUR_PRICE_LISTS, type EurPriceList, eurPricesOn } from './eur-prices.js';

export interface EurServiceTable {
  /** The version of the euro price list whose rate it uses. */
  version: number;
  /** Euros by dollars, whole units. */
  figures: Readonly<Record<string, number>>;
  /** Amounts decided in euros, by dollars; they do not follow the rule. */
  decided: Readonly<Record<string, number>>;
}

const FIGURES_V1: Omit<EurServiceTable, 'version'> = {
  figures: {
    // One workload instance above the allowance; 1,000 Rediacc AI credits, sold by invoice to businesses (one is $0.001).
    '0.25': 0.23,
    '1': 0.94,
    // One hour of remote support.
    '300': 280,
    // Training, a day of migration, managed recovery for 10 machines.
    '1000': 940,
    '3000': 2_800,
    '4000': 3_700,
    '5000': 4_700,
    '7500': 7_000,
    '10000': 9_400,
    '15000': 14_000,
    '35000': 33_000,
    // Security & Compliance.
    '7499': 7_000,
    '19999': 19_000,
    '29999': 28_000,
    // From this value of an order on: included services, larger discounts of resellers, levels, the most a support plan costs.
    '25000': 23_000,
    '50000': 47_000,
    '100000': 94_000,
    '250000': 230_000,
    '300000': 280_000,
    '375000': 350_000,
    '500000': 470_000,
  },
  // The DORA package: decided as 9,900 euros on 2026-12-14.
  decided: { '9900': 9_900 },
};

/** The second list has the rate of the first one, so its services cost the same. */
export const EUR_SERVICE_TABLES: readonly EurServiceTable[] = [
  { version: 1, ...FIGURES_V1 },
  { version: 2, ...FIGURES_V1 },
];

/** The rule. */
export const cleanEuros = (usd: number, usdPerEur: string): number =>
  Number((usd / Number(usdPerEur)).toPrecision(2));

/** A euro price list by its version: an offer keeps the one it was made with. */
export function eurListOf(version: number): EurPriceList {
  const list = EUR_PRICE_LISTS.find((entry) => entry.version === version);
  if (!list) throw new RangeError(`There is no euro price list ${version}`);
  return list;
}

/** The euro figure of a dollar amount for a service, a package or a threshold; by the rule when the table lacks it. */
export function eurServiceAmount(
  usd: number,
  version = eurPricesOn(new Date().toISOString()).version
): number {
  const { usdPerEur } = eurListOf(version);
  const table = EUR_SERVICE_TABLES.find((entry) => entry.version === version);
  const key = String(usd);
  return table?.decided[key] ?? table?.figures[key] ?? cleanEuros(usd, usdPerEur);
}

/**
 * What a number of Rediacc AI credits costs a business in Europe, in euro cents, without VAT. The price of 1,000 is made
 * whole before anything is multiplied, else an exact half would fall down.
 */
export const aiCreditsEurCents = (credits: number, version?: number): number =>
  Math.round((credits * Math.round(eurServiceAmount(1, version) * 100)) / 1_000);
