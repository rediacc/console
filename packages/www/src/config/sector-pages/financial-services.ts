/**
 * For banks and financial services (/<lang>/industries/financial-services). Owned by this sector's content writer, together with:
 * - the copy: pages.sectorPages.financialServices.* in an English fragment (never en.json directly);
 * - the row pictures: src/components/solution-pages/rows-sectors/financial-services.ts;
 * - the hero chat: src/data/sample-chats/sectors/financial-services.json.
 * CIOs, CISOs and operational-resilience leads at banks, payment firms and insurers.
 *
 * The hero plays the sector's own chat: a quarterly recovery test of `payments` that restores its backup (backup
 * snapshot, then `backup restore --as payments-drill --at <snapshot> --up` beside production with the passkey, health
 * checks on the restored copy and on production, then the drill copy deleted with the passkey), as docs/en/
 * backup-restore-verify.md "Prove the restore on each machine" runs it (sectors review r3 fix 1: a recovery test
 * restores the backup). The fork-based test of docs/en/legal-nis2-dora.md "Testing against a fork" is the page's
 * resilience test (row testOnCopy, DORA Art. 24 to 27). No mechanism picture: the row picture draws the fork, and the
 * mechanism disclosure holds its note and the DORA and NIS2 table (techDiff: article, then what Rediacc supplies and
 * what stays with the bank).
 * No comparison panel (no competitor cells backed by this page's sources).
 * The page is not built in production until `published` is set in src/config/sectors.ts (the lead's switch).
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
      recent: { key: 'financialServices', en: 'Run the quarterly recovery test on payments' },
    },
  },
  worry: {
    key: 'pages.sectorPages.financialServices.worry',
    en: 'Our recovery test must not put payments at risk.',
  },
  secondary: {
    href: '/partners/find',
    labelKey: 'pages.sectorPages.financialServices.bottomCta.secondary',
    labelEn: 'Find a partner',
  },
};
