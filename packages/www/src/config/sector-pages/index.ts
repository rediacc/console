/**
 * Every sector page's config, by its route slug (src/config/sectors.ts lists the sectors and which of them ship).
 * Server only: the nav island imports sectors.ts, never this module.
 */
import { SECTORS } from '../sectors';
import { financialServices } from './financial-services';
import { healthcare } from './healthcare';
import { publicSector } from './public-sector';
import type { SectorPageConfig } from './types';

export type { SectorPageConfig } from './types';

export const SECTOR_PAGES: Readonly<Record<string, SectorPageConfig>> = {
  'public-sector': publicSector,
  healthcare,
  'financial-services': financialServices,
};

/** The catalog path of a sector's copy (pages.sectorPages.<key>). */
export const sectorContentPath = (config: SectorPageConfig): string =>
  `pages.sectorPages.${config.contentKey}`;

// Every sector has a config and every config a sector, with the same key (checked again in the tests).
for (const { slug, key } of SECTORS) {
  if (SECTOR_PAGES[slug]?.contentKey !== key)
    throw new Error(`Sector ${slug}: no config with key ${key}`);
}
