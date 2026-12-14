/**
 * The sector pages (operator decision N2, 2026-12-14): /<lang>/industries/<slug> for three sectors, an
 * /<lang>/industries overview, and an "Industries" side menu inside the nav's "Built for you" menu.
 *
 * This file is the one switch for what ships. It stays tiny on purpose, because the nav island imports it:
 * the page configs (src/config/sector-pages/<slug>.ts), their copy (pages.sectorPages.<key> in the catalog) and
 * their pictures stay on the server.
 *
 * `published` (the `*_PUBLISHED` literals below) gates everything a visitor or a crawler can reach (operator decision N3, shipped claims only:
 * a placeholder must not ship). While it is false, a production build emits no route for the sector (so no
 * sitemap entry, hreflang alternate or search hit), the overview lists no card for it, and the nav does not
 * name it; the overview page itself and the nav's Industries entry exist only once at least one sector is
 * published. The dev server shows every sector, so content writers can preview their page. The lead flips
 * `published` after the page's content and review land; content writers never edit this file.
 */

export interface Sector {
  /** The route segment: /<lang>/industries/<slug>. */
  slug: string;
  /** The catalog key: pages.sectorPages.<key> and navigation.industries.sectors.<key>. */
  key: string;
  /** Built, listed and linked in production. See the note above. */
  published: boolean;
}

// One literal per sector, so the bundler folds INDUSTRIES_LIVE below: while no sector is published, the nav island
// ships none of the Industries code (about 4 KB of the client bundle budget, check-client-bundle-budget.ts).
const PUBLIC_SECTOR_PUBLISHED = false;
const HEALTHCARE_PUBLISHED = false;
const FINANCIAL_SERVICES_PUBLISHED = false;

export const SECTORS: readonly Sector[] = [
  { slug: 'public-sector', key: 'publicSector', published: PUBLIC_SECTOR_PUBLISHED },
  { slug: 'healthcare', key: 'healthcare', published: HEALTHCARE_PUBLISHED },
  { slug: 'financial-services', key: 'financialServices', published: FINANCIAL_SERVICES_PUBLISHED },
];

/**
 * Whether this build shows any sector (the overview, the nav's Industries entry): a constant the bundler folds, so
 * every Industries path in the islands sits behind it (PersonaMegaMenu.tsx, Sidebar.tsx).
 */
export const INDUSTRIES_LIVE: boolean =
  import.meta.env.DEV ||
  PUBLIC_SECTOR_PUBLISHED ||
  HEALTHCARE_PUBLISHED ||
  FINANCIAL_SERVICES_PUBLISHED;

/** The route of the overview and the parent segment of every sector page. */
export const INDUSTRIES_SEGMENT = 'industries';

/**
 * The sectors a build may show: the published ones, and every sector on the dev server. `dev` defaults to
 * Vite's flag, which is statically replaced in both the server build and the client bundle.
 */
export function liveSectors(dev: boolean = import.meta.env.DEV): readonly Sector[] {
  return SECTORS.filter((sector) => sector.published || dev);
}
