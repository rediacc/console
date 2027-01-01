/** Today's answer of `GET /availability` of the account server, and the country in the address of a page. */
import type { Availability } from './availability';

export const AVAILABILITY_PATH = '/account/api/v1/availability';
const TIMEOUT_MS = 4000;

/** `ca-Quebec` as the page writes it, `CA-quebec`; null for anything that has not the shape. */
export function countryFromSearch(search: string): string | null {
  const value = new URLSearchParams(search).get('country') ?? '';
  const match = /^([a-z]{2})(-[a-z-]{2,40})?$/i.exec(value);
  return match ? match[1].toUpperCase() + (match[2] ?? '').toLowerCase() : null;
}

function isAvailability(body: unknown): body is Availability {
  const { version, updatedOn, countries } = (body ?? {}) as Partial<Availability>;
  return (
    version === 1 &&
    /^\d{4}-\d{2}-\d{2}$/.test(updatedOn ?? '') &&
    !Number.isNaN(Date.parse(updatedOn!)) &&
    Array.isArray(countries) &&
    countries.some((row) => row.country === '*')
  );
}

/** Null when there is no answer: the caller then keeps what the page says. */
export async function fetchAvailability(
  origin: string,
  fetchImpl: typeof fetch = fetch
): Promise<Availability | null> {
  try {
    const res = await fetchImpl(`${origin}${AVAILABILITY_PATH}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body: unknown = res.ok ? await res.json() : null;
    return isAvailability(body) ? body : null;
  } catch {
    return null;
  }
}
