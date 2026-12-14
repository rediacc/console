/**
 * For banks and financial services (/<lang>/industries/financial-services). Owned by this sector's content writer, together with:
 * - the copy: pages.sectorPages.financialServices.* in an English fragment (never en.json directly);
 * - the row pictures: src/components/solution-pages/rows-sectors/financial-services.ts;
 * - the hero chat: src/data/sample-chats/sectors/financial-services.json.
 * CIOs, CISOs and operational-resilience leads at banks, payment firms and insurers.
 *
 * SCAFFOLD PLACEHOLDER: the hero plays a ref to a shared chat and the copy is a stub. The page is not built in
 * production until `published` is set in src/config/sectors.ts (the lead's switch, after content and review).
 */
import { SECTOR_SECTIONS, type SectorPageConfig } from './types';

export const financialServices: SectorPageConfig = {
  contentKey: 'financialServices',
  role: 'recover',
  sections: SECTOR_SECTIONS,
  competitors: [],
  template: {
    hero: {
      kind: 'chat',
      chat: 'financial-services',
      recent: { key: 'backups', en: "Are last night's backups OK?" },
    },
  },
  worry: {
    key: 'pages.sectorPages.financialServices.worry',
    en: 'Can we test recovery without touching production?',
  },
  secondary: {
    href: '/partners/find',
    labelKey: 'pages.sectorPages.financialServices.bottomCta.secondary',
    labelEn: 'Find a partner',
  },
};
