/**
 * The showcase row pictures of /<lang>/industries/public-sector, by row key (the row's words are
 * pages.sectorPages.publicSector.rows.<rowKey>.{heading,body}, in catalog order). Owned by this sector's content
 * writer; the same picture kinds and rules as ROW_PICTURES in ../rows.ts: `{ kind: 'mechanism' }` (the sector's
 * own mechanism picture, sector-pages/public-sector.ts), `{ kind: 'diagram', key, slug? }` or
 * `{ kind: 'run', family, fixture, data }`. No two rows share a picture; a row with no entry renders words only.
 * Scenes: src/scenes/sector-public-sector/.
 */
import type { RowPicture } from '../rows';

export const publicSector: Readonly<Record<string, RowPicture>> = {
  // A signed bundle carried in; the install calls nothing outside.
  offlineInstall: { kind: 'diagram', key: 'publicOfflineInstall' },
  // The renewal file out and the certificate back by hand, licenses issued meanwhile.
  licenseByHand: { kind: 'diagram', key: 'publicLicenseByHand' },
  // Departments on one server, each application with its own key and storage; a direct connection refused by default.
  departmentKeys: { kind: 'diagram', key: 'publicDepartmentKeys' },
  // A failed machine: its attached shared storage moves to a healthy one, or a copy made earlier sits elsewhere.
  machineFails: { kind: 'diagram', key: 'publicMachineFails' },
};
