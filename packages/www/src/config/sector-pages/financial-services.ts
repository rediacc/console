/**
 * For banks and financial services (/<lang>/industries/financial-services). Owned by this sector's content writer, together with:
 * - the copy: pages.sectorPages.financialServices.* in an English fragment (never en.json directly);
 * - the row pictures: src/components/solution-pages/rows-sectors/financial-services.ts;
 * - the hero chat: src/data/sample-chats/sectors/financial-services.json.
 * CIOs, CISOs and operational-resilience leads at banks, payment firms and insurers.
 *
 * The hero plays the sector's own chat: a quarterly recovery test of `payments` on a working copy that shares the
 * original's disk blocks (backup snapshot, fork started beside production, health checks on the copy and on
 * production, then the copy deleted with the passkey), the resilience test of docs/en/legal-nis2-dora.md "Testing
 * against a fork". No mechanism picture: the hero already draws the fork, and the mechanism disclosure holds its
 * note and the DORA and NIS2 table (techDiff: article, then what Rediacc supplies and what stays with the bank).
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
