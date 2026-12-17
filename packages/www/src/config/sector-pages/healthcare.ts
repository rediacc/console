/**
 * For hospitals and clinics (/<lang>/industries/healthcare). Owned by this sector's content writer, together with:
 * - the copy: pages.sectorPages.healthcare.* in an English fragment (never en.json directly);
 * - the row pictures: src/components/solution-pages/rows-sectors/healthcare.ts (scenes in src/scenes/sector-healthcare);
 * - the hero chat: src/data/sample-chats/sectors/healthcare.json.
 * Hospital and clinic-group IT leads, health-network security officers, vendors hosting clinical systems.
 *
 * Shipped claims only (handover for-healthcare.md, checked against the code): each repository its own key, each its
 * own Docker engine and storage; a connection to another repository's internal (loopback) addresses is refused, and
 * repositories reach each other only through what one publishes on the server's address, an HTTPS route or a
 * forwarded TCP/UDP port (private/renet/pkg/ebpf/socket_isolation.c:136-177 filters 127.0.0.0/8 only; docs
 * rules-of-rediacc-networking.md, limits-networking.md); machines cannot delete backups, a delete (and a shortening of
 * the window) waits 7 days by default, owners and admins are mailed, and it can be undone (private/account/src/
 * services/backup-storage.service.ts setImmutability, backup-gc.service.ts BACKUP_INTENT_EVENTS); restores beside the
 * live repository with a health gate. No breach-evidence claims (forensics is plan-open). Laws named: HIPAA and GDPR
 * only (handover D5), never "compliant".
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
  // Each Veeam cell cites Veeam's own user guide (pages.sectorPages.healthcare.references 6-8). Veeam wins the rows
  // on Windows and virtual machines and on storage-locked backup files; Rediacc's column is the catalog's last value.
  competitors: ['Veeam'],
  // The restore drill on hosp-1: last night's backup of patients restored beside the live repo as patients-drill,
  // health-gated, then a health read of the live patients repo.
  template: {
    hero: {
      kind: 'chat',
      chat: 'healthcare',
      recent: { key: 'patientsDrill', en: 'Restore patients beside the live system' },
    },
  },
  worry: {
    key: 'pages.sectorPages.healthcare.worry',
    en: 'Can our patient records come back after an attack?',
  },
  // The contact action leads the closing band (bottomCta.contact), so the small link goes to the next read instead.
  secondary: {
    href: '/solutions/backup-verification',
    labelKey: 'pages.sectorPages.healthcare.bottomCta.secondary',
    labelEn: 'How restore checks work',
  },
};
