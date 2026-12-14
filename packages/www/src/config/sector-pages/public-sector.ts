/**
 * For the public sector (/<lang>/industries/public-sector). Owned by this sector's content writer, together with:
 * - the copy: pages.sectorPages.publicSector.* in an English fragment (never en.json directly);
 * - the row pictures: src/components/solution-pages/rows-sectors/public-sector.ts;
 * - the hero chat: src/data/sample-chats/sectors/public-sector.json.
 * Ministries, agencies, municipalities and their IT integrators.
 *
 * SCAFFOLD PLACEHOLDER: the hero plays a ref to a shared chat and the copy is a stub. The page is not built in
 * production until `published` is set in src/config/sectors.ts (the lead's switch, after content and review).
 */
import { SECTOR_SECTIONS, type SectorPageConfig } from './types';

export const publicSector: SectorPageConfig = {
  contentKey: 'publicSector',
  role: 'property',
  sections: SECTOR_SECTIONS,
  competitors: [],
  template: {
    hero: {
      kind: 'chat',
      chat: 'public-sector',
      recent: { key: 'backups', en: "Are last night's backups OK?" },
    },
  },
  worry: {
    key: 'pages.sectorPages.publicSector.worry',
    en: "We must keep citizens' data in our own country.",
  },
  secondary: {
    href: '/partners/find',
    labelKey: 'pages.sectorPages.publicSector.bottomCta.secondary',
    labelEn: 'Find a partner',
  },
};
