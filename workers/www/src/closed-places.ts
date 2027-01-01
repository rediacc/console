/**
 * Our software is not handed out in Russia, Belarus and North Korea (packages/shared/src/legal/closed-places.ts). This Worker
 * serves the install scripts and, on a preview, the binaries; the release files of `releases.rediacc.com` come straight from
 * storage: a Cloudflare rule sends a closed country from there to CLOSED_PAGE (.ci/config/cf-waf-rules.json). Every page stays open.
 */
import {
  CLOSED_PLACE_CODE,
  CLOSED_PLACE_STATUS,
  DOWNLOAD_REFUSAL,
  isClosedPlace,
} from '../../../packages/shared/src/legal/closed-places.js';

/** The install scripts, and everything under /cli/, where a preview keeps its binaries, checksums and manifest. */
const DOWNLOAD_RE = /^\/(?:install\.(?:sh|ps1)$|cli\/)/i;

/** The answer for a download that the Cloudflare rule sent here. It is the same for everybody, wherever the second request comes from. */
export const CLOSED_PAGE = '/closed-country';

export function isDownload(pathname: string): boolean {
  return DOWNLOAD_RE.test(pathname);
}

/**
 * The 451 answer for a download from a closed place, else null. Each line starts with `#`: somebody pipes this answer into a
 * shell, and a comment does nothing there. An unknown country and Tor pass.
 */
export function refuseClosedDownload(request: Request, pathname: string): Response | null {
  if (pathname === CLOSED_PAGE) return refusal(request);
  if (!isDownload(pathname)) return null;
  const country = (request as Request & { cf?: { country?: unknown } }).cf?.country;
  if (typeof country !== 'string' || !isClosedPlace(country)) return null;
  return refusal(request);
}

function refusal(request: Request): Response {
  return new Response(request.method === 'HEAD' ? null : DOWNLOAD_REFUSAL, {
    status: CLOSED_PLACE_STATUS,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
      'x-rediacc-code': CLOSED_PLACE_CODE,
    },
  });
}
