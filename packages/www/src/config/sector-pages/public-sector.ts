/**
 * For the public sector (/<lang>/industries/public-sector). Owned by this sector's content writer, together with:
 * - the copy: pages.sectorPages.publicSector.* in an English fragment (never en.json directly);
 * - the row pictures: src/components/solution-pages/rows-sectors/public-sector.ts;
 * - the hero chat: src/data/sample-chats/sectors/public-sector.json.
 * Ministries, agencies, municipalities and their IT integrators.
 *
 * Shipped claims only (handover for-public-sector.md, checked against the docs and the CLI): the account server,
 * portal and CLI downloads on the institution's machines (docs/en/on-premise.md); install and upgrade from a signed
 * bundle with no internet (on-premise-offline.md); renewal by a file carried by hand
 * (license-chain-air-gapped.md); one key per application (rules-of-rediacc-security.md); shared storage or a
 * copy on another server when a machine fails (setup-datastore.md, backup-restore-machine-copy.md).
 * The offline install needs Docker and the standard Linux tools already on the server (the bundle carries Rediacc's
 * images, renet and the CLI: packages/cli/src/services/server/box-scripts-offline.ts OFFLINE_ESSENTIALS), so the
 * page's "What you need" says so in pages.sectorPages.publicSector.requirements.
 */
import { SECTOR_SECTIONS, type SectorPageConfig } from './types';

export const publicSector: SectorPageConfig = {
  contentKey: 'publicSector',
  role: 'property',
  sections: SECTOR_SECTIONS,
  // Every cell is backed by the page's references: a sovereign cloud (AWS European Sovereign Cloud, refs 5 and 6) and
  // an on-premises platform (Proxmox VE, refs 7 and 8), each winning rows of its own (round 1 review: no SaaS-only
  // rival). Rediacc's value is the last in each row.
  competitors: ['AWS European Sovereign Cloud', 'Proxmox VE'],
  // A municipality's server is failing: the AI reads the shared storage and the spare machine, then suggests the
  // storage move for the team to run (an agent runs no datastore move: decide.ts rule 4).
  template: {
    hero: {
      kind: 'chat',
      chat: 'public-sector',
      recent: { key: 'permitsTakeOver', en: 'Keep permits running when city-1 fails' },
    },
  },
  worry: {
    key: 'pages.sectorPages.publicSector.worry',
    en: 'Our records must survive when one of our servers dies.',
  },
  // Everything inside the institution: the account server, its portal and the application machines.
  mechanism: { kind: 'diagram', slug: 'public-own-premises', diagramKey: 'publicOwnPremises' },
  secondary: {
    href: '/partners/find',
    labelKey: 'pages.sectorPages.publicSector.bottomCta.secondary',
    labelEn: 'Find a partner',
  },
};
