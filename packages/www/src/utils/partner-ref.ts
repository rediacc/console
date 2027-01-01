/**
 * What the link that opened the site carried: a partner's code (`?ref=ANNA42`, rulings D7 and D14)
 * and the campaign's utm_* parameters. Both are read from the address of the page each time and kept
 * nowhere: no cookie, no storage. Every link inside the site is a full page load, so they pass from
 * page to page in the address. The portal and the account server check the same shape of the code
 * (private/account/web/src/lib/referral-code.ts).
 */
import { buildPortalRedirectUrl } from './marketing-host';

const CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,31}$/;
const PORTAL_PATH = /^\/account(?:[/?#]|$)/;

/** The code in a query string, upper case, or null when there is none or it is not shaped like one. */
export function partnerCodeFromSearch(search: string): string | null {
  const code = new URLSearchParams(search).get('ref')?.trim().toUpperCase();
  return code && CODE_PATTERN.test(code) ? code : null;
}

/**
 * A portal link with the code. The plain portal link becomes the login page, the one page that
 * reads the code; a deep link keeps its path. A code already on the link stays.
 */
export function withPartnerRef(href: string, code: string | null): string {
  if (!code || !PORTAL_PATH.test(href)) return href;
  const url = new URL(href, 'https://portal.invalid');
  if (url.searchParams.has('ref')) return href;
  if (/^\/account\/?$/.test(url.pathname) && !url.search) url.pathname = '/account/login';
  url.searchParams.set('ref', code);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** A link to a file (a PDF, a feed) or to an endpoint: no page that could read the parameters. */
const NOT_A_PAGE = /^\/api\/|\.[a-z0-9]+$/i;

/**
 * A link inside the site with the partner code and the utm_* of the page's address. A portal link
 * gets the code alone: the region picker adds the utm_*. A campaign the link names itself stays.
 */
export function withVisitCredit(href: string, pageSearch: string): string {
  const code = partnerCodeFromSearch(pageSearch);
  if (PORTAL_PATH.test(href)) return withPartnerRef(href, code);
  if (!/^\/(?!\/)/.test(href)) return href;
  const url = new URL(href, 'https://site.invalid');
  if (NOT_A_PAGE.test(url.pathname)) return href;

  const credit = [...new URLSearchParams(pageSearch)].filter(([key]) => key.startsWith('utm_'));
  const ownCampaign = [...url.searchParams.keys()].some((key) => key.startsWith('utm_'));
  if (code && !url.searchParams.has('ref')) url.searchParams.set('ref', code);
  if (!ownCampaign) for (const [key, value] of credit) url.searchParams.set(key, value);
  const next = `${url.pathname}${url.search}${url.hash}`;
  return url.search === new URL(href, url).search ? href : next;
}

/** The region picker's hand-off: the target, the captured utm_* and the code of the page's address. */
export function portalHandoffUrl(
  portalHost: string,
  targetPath: string,
  pageSearch: string,
  utmParams?: Record<string, string>,
  email?: string
): string {
  const target = withPartnerRef(targetPath, partnerCodeFromSearch(pageSearch));
  return buildPortalRedirectUrl(portalHost, target, utmParams, email);
}

/**
 * Put the partner code and the utm_* on a link of the site when it is used. Not on load: a link inside a React island must not change before React
 * has it. `pointerdown` also covers a new tab and the context menu, `click` the keyboard.
 */
export function carryVisitOnLinks(doc: Document, pageSearch: () => string): () => void {
  const onUse = (event: Event) => {
    const link = (event.target as Element | null)?.closest?.('a[href^="/"]');
    const href = link?.getAttribute('href');
    if (!link || !href) return;
    const next = withVisitCredit(href, pageSearch());
    if (next !== href) link.setAttribute('href', next);
  };
  // Capture: before the account-link listener of BaseLayout reads the href.
  doc.addEventListener('pointerdown', onUse, true);
  doc.addEventListener('click', onUse, true);
  return () => {
    doc.removeEventListener('pointerdown', onUse, true);
    doc.removeEventListener('click', onUse, true);
  };
}
