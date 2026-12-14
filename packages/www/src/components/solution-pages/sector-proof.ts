/**
 * The sector pages' closing band and proof block, resolved from a sector's copy (pages.sectorPages.<key>): kept
 * out of the .astro files so the tests can check them without rendering.
 */

/** One line of a sector's proof block (pages.sectorPages.<key>.proof.items). */
export interface SectorProofItem {
  label: string;
  text: string;
  /** A page of this site (`/{lang}/x` or `/x`) or an https URL. */
  href?: string;
}

/** An item's link in the visitor's language: `/{lang}/x` and `/x` become `/<lang>/x`; an absolute URL stays. */
export function sectorProofHref(lang: string, href: string): string {
  if (/^https?:\/\//.test(href)) return href;
  const path = href.replace(/^\/\{lang\}(?=\/|$)/, '');
  return `/${lang}${path.startsWith('/') ? path : `/${path}`}`;
}

/**
 * The contact page link, carrying the sector as `interest`. contact.astro reads `interest` and ContactForm.tsx
 * maps a few known values to a subject; a sector is not one of them, so the subject stays "General Inquiry". The
 * query is still worth carrying: the contact page view records which sector the visitor came from. (contact.astro
 * reads the query at render time, which in the static build is empty, so today no `interest` preselects a subject
 * in production; that is the contact page's to fix, not this link's.)
 */
export function sectorContactHref(lang: string, interest: string): string {
  return `/${lang}/contact?interest=${encodeURIComponent(interest)}`;
}
