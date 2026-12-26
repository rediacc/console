/**
 * The sector pages' closing band and proof block, resolved from a sector's copy (pages.sectorPages.<key>): kept
 * out of the .astro files so the tests can check them without rendering.
 */

/**
 * The proof block's one shape (round 2 review fix 4, sector brief round 3): the same items, in the same order,
 * under the same headings and with the same links on every sector page. A sector's copy writes one plain text per
 * field (pages.sectorPages.<key>.proof.<field>); the headings are shared (pages.industries.proof.labels.<field>)
 * and the links are fixed here, so no page can drift from another. `href` is a page of this site, written
 * `/{lang}/x`; `optional` fields may be left out (how updates reach an offline site matters where the page offers
 * an install with no internet link).
 */
export const SECTOR_PROOF_FIELDS = [
  { field: 'certifications' },
  { field: 'company', href: '/{lang}/legal-information' },
  { field: 'dpa', href: '/{lang}/data-processing-agreement' },
  { field: 'sla', href: '/{lang}/service-level-agreement' },
  { field: 'support', href: '/{lang}/docs/security-incident-response' },
  { field: 'offlineUpdates', href: '/{lang}/docs/on-premise-offline', optional: true },
  { field: 'references' },
  { field: 'exit', href: '/{lang}/docs/architecture-storage' },
] as const satisfies readonly { field: string; href?: string; optional?: boolean }[];

export type SectorProofField = (typeof SECTOR_PROOF_FIELDS)[number]['field'];

/** One rendered line of the proof block. */
export interface SectorProofItem {
  field: SectorProofField;
  label: string;
  text: string;
  /** The item's page in the visitor's language, when the field has one. */
  href?: string;
}

/**
 * The proof block's lines in their fixed order: each field the copy writes, with its shared heading and its link.
 * A field the copy leaves out is skipped, so the list never carries an empty line.
 */
export function sectorProofItems(
  lang: string,
  /** A sector's proof copy (pages.sectorPages.<key>.proof): one text per field. */
  copy: Partial<Record<SectorProofField, string>> | undefined,
  label: (field: SectorProofField) => string
): SectorProofItem[] {
  return SECTOR_PROOF_FIELDS.flatMap((spec) => {
    const text = copy?.[spec.field];
    if (typeof text !== 'string' || !text) return [];
    const href = 'href' in spec ? sectorProofHref(lang, spec.href) : undefined;
    return [{ field: spec.field, label: label(spec.field), text, ...(href ? { href } : {}) }];
  });
}

/** An item's link in the visitor's language: `/{lang}/x` and `/x` become `/<lang>/x`; an absolute URL stays. */
export function sectorProofHref(lang: string, href: string): string {
  if (/^https?:\/\//.test(href)) return href;
  const path = href.replace(/^\/\{lang\}(?=\/|$)/, '');
  return `/${lang}${path.startsWith('/') ? path : `/${path}`}`;
}

/** A small link under the closing band's buttons. */
export interface BandLink {
  href: string;
  label: string;
}

/**
 * The closing band's small links under the two buttons, the same on every sector page and the overview (round 2
 * review fix 10: the bands drifted): on-premises pricing, then the partner directory. `t` is the page's
 * translator; the labels are the overview's (pages.industries.bottomCta). The pricing link lands on the pricing page's
 * "Size it" bar with a team's size preset, Business lit (#teams, PLAN-pricing-audience-tabs.md PT4): a sector page
 * speaks to an organization.
 */
export function sectorBandLinks(
  lang: string,
  t: (key: string) => string
): [pricing: BandLink, partner: BandLink] {
  return [
    { href: `/${lang}/pricing#teams`, label: t('pages.industries.bottomCta.pricing.label') },
    { href: `/${lang}/partners/find`, label: t('pages.industries.bottomCta.secondary') },
  ];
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
