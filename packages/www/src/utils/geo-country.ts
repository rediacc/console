import { PLACE_TIMING } from './place-timing';

const GEO_TIMEOUT_MS = 1500;

/**
 * The country that the www Worker wrote beside the page (`Server-Timing`, workers/www/src/geo.ts). It is there before the
 * first paint, without a request. Null on a server without the Worker, and in a browser that hides the header.
 */
export function countryOfPage(): string | null {
  try {
    const [visit] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const seen = visit?.serverTiming?.find(({ name }) => name === PLACE_TIMING)?.description;
    return seen && /^[A-Z]{2}$/.test(seen) ? seen : null;
  } catch {
    return null;
  }
}

/**
 * The visitor's country from the www Worker's /api/geo (request.cf.country, no third party). Null on any failure or
 * timeout, and when Cloudflare does not know it. It is the `guess` of `resolvePlace` (@rediacc/shared/locale/visitor-place)
 * and must not be stored: Directive 2002/58/EC, Art. 5(3) leaves room without consent only for what the visitor asked for.
 */
export async function fetchGeoCountry(): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GEO_TIMEOUT_MS);
  try {
    const res = await fetch('/api/geo', { cache: 'no-store', signal: controller.signal });
    if (!res.ok) return null;
    const { country } = (await res.json()) as { country?: string | null };
    return country ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
