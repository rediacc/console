/**
 * The website serves no portal: each region has its own. A page address of the portal opened on the website therefore
 * leads to the home page, which asks for the region and carries the address on. It travels in the fragment, so no cache,
 * log or referrer holds it. The gateway of the website writes it and the region choice reads it, by this one shape: a
 * path of ours under /account and its parameters, never a host, a scheme, a double slash or an address of the API.
 */
const FRAGMENT = '#portal=';
const FRONT_PAGE = '/account/';
const LONGEST = 512;
const PAGE = /^\/account(?:\/[A-Za-z0-9_-][A-Za-z0-9._~-]*)*\/?(?:\?[A-Za-z0-9._~%&=+-]*)?$/;
const API = /^\/account\/api(?:[/?]|$)/;

/** `address` when it has the shape of a portal page, else null. */
export const portalPage = (address: string): string | null =>
  address.length <= LONGEST && PAGE.test(address) && !API.test(address) ? address : null;

/** The fragment that carries a portal page; an address of another shape becomes the front page of the portal. */
export const portalFragment = (address: string): string =>
  `${FRAGMENT}${portalPage(address) ?? FRONT_PAGE}`;

/** The portal page a fragment carries, or null. */
export const portalPageOf = (fragment: string): string | null =>
  fragment.startsWith(FRAGMENT) ? portalPage(fragment.slice(FRAGMENT.length)) : null;
