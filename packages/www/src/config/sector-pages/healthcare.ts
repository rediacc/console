/**
 * For hospitals and clinics (/<lang>/industries/healthcare). Owned by this sector's content writer, together with:
 * - the copy: pages.sectorPages.healthcare.* in an English fragment (never en.json directly);
 * - the row pictures: src/components/solution-pages/rows-sectors/healthcare.ts (scenes in src/scenes/sector-healthcare);
 * - the hero chat: src/data/sample-chats/sectors/healthcare.json.
 * Hospital and clinic-group IT leads, health-network security officers, vendors hosting clinical systems.
 *
 * Shipped claims only (handover for-healthcare.md, checked against the code): each repository its own key, each its
 * own Docker engine and storage, machines cannot delete backups and a delete waits 7 days by default, restores beside
 * the live repository with a health gate. No breach-evidence claims (forensics is plan-open). Laws named: HIPAA and
 * GDPR only (handover D5), never "compliant".
 *
 * No mechanism picture: the hero already plays the restore run, and the rows draw the keys, the separation and the
 * backups; the disclosure shows the note and techDiff. The page is not built in production until `published` is
 * set in src/config/sectors.ts (the lead's switch, after content and review).
 */
import { SECTOR_SECTIONS, type SectorPageConfig } from './types';

export const healthcare: SectorPageConfig = {
  contentKey: 'healthcare',
  role: 'recover',
  sections: SECTOR_SECTIONS,
  competitors: [],
  // The restore drill on ward-1: last night's backup of ehr restored beside the live ehr as ehr-drill, health-gated.
  template: {
    hero: {
      kind: 'chat',
      chat: 'healthcare',
      recent: { key: 'ehrDrill', en: 'Restore ehr beside the live system' },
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
