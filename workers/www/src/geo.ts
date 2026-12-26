/**
 * The visitor's country from Cloudflare's own edge data, without a third party: GET /api/geo, so the region picker can
 * forward at login, and an entry of the `Server-Timing` header of each page, which a script can read before the first paint.
 */
import { PLACE_TIMING } from '../../../packages/www/src/utils/place-timing.js';

interface CfRequest extends Request {
  cf?: { country?: unknown };
}

function countryOf(request: Request): string | null {
  const raw = (request as CfRequest).cf?.country;
  // Cloudflare reports "XX" for an unknown country and "T1" for Tor; neither names a region.
  return typeof raw === 'string' && /^[A-Z]{2}$/.test(raw) && raw !== 'XX' && raw !== 'T1'
    ? raw
    : null;
}

export function handleGeo(request: Request): Response {
  return new Response(JSON.stringify({ country: countryOf(request) }), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

/** A page with the country beside it, for the language question (packages/www/src/utils/language-question.ts). */
export function withPlace(request: Request, response: Response): Response {
  const country = countryOf(request);
  const isPage =
    response.status === 304 || response.headers.get('content-type')?.startsWith('text/html');
  if (!country || !isPage) return response;
  const page = new Response(response.body, response);
  page.headers.append('server-timing', `${PLACE_TIMING};desc="${country}"`);
  return page;
}
