import type { Source } from './types';

/**
 * How old a reading may be. A price past HIDE_PRICE_DAYS is not drawn (the reader is sent to the vendor's page
 * instead), so the scheduled run of check:ci-market-facts asks for a new reading well before that day.
 */
export const HIDE_PRICE_DAYS = 120;
export const REREAD_PRICE_DAYS = 90;
export const REREAD_FACT_DAYS = 180;
/** Facts about editions, limits and young features (`agesFast` on the source). */
export const REREAD_FAST_DAYS = 90;

const DAY_MS = 86_400_000;

/** Whole days between a YYYY-MM-DD day and `now`, both in UTC. */
export function ageInDays(checkedOn: string, now: Date): number {
  return Math.floor((now.getTime() - Date.parse(`${checkedOn}T00:00:00Z`)) / DAY_MS);
}

export function isPriceShown(checkedOn: string, now: Date): boolean {
  return ageInDays(checkedOn, now) <= HIDE_PRICE_DAYS;
}

/** Whether the vendor's announced change has come and nobody has read the page since. */
export function isRecheckDue(source: Pick<Source, 'checkedOn' | 'recheckOn'>, now: Date): boolean {
  return (
    source.recheckOn !== undefined &&
    source.checkedOn < source.recheckOn &&
    ageInDays(source.recheckOn, now) >= 0
  );
}
