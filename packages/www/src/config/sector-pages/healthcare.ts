/**
 * For hospitals and clinics (/<lang>/industries/healthcare). Owned by this sector's content writer, together with:
 * - the copy: pages.sectorPages.healthcare.* in an English fragment (never en.json directly);
 * - the row pictures: src/components/solution-pages/rows-sectors/healthcare.ts;
 * - the hero chat: src/data/sample-chats/sectors/healthcare.json.
 * Hospital and clinic-group IT leads, health-network security officers.
 *
 * SCAFFOLD PLACEHOLDER: the hero plays a ref to a shared chat and the copy is a stub. The page is not built in
 * production until `published` is set in src/config/sectors.ts (the lead's switch, after content and review).
 */
import { SECTOR_SECTIONS, type SectorPageConfig } from './types';

export const healthcare: SectorPageConfig = {
  contentKey: 'healthcare',
  role: 'recover',
  sections: SECTOR_SECTIONS,
  competitors: [],
  template: {
    hero: {
      kind: 'chat',
      chat: 'healthcare',
      recent: { key: 'backups', en: "Are last night's backups OK?" },
    },
  },
  worry: {
    key: 'pages.sectorPages.healthcare.worry',
    en: 'Can our patient records come back after an attack?',
  },
  secondary: {
    href: '/contact',
    labelKey: 'pages.sectorPages.healthcare.bottomCta.secondary',
    labelEn: 'Talk to us',
  },
};
