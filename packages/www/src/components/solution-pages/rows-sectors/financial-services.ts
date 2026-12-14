/**
 * The showcase row pictures of /<lang>/industries/financial-services, by row key (the row's words are
 * pages.sectorPages.financialServices.rows.<rowKey>.{heading,body}, in catalog order). Owned by this sector's content
 * writer; the same picture kinds and rules as ROW_PICTURES in ../rows.ts: `{ kind: 'mechanism' }` (the sector's
 * own mechanism picture, sector-pages/financial-services.ts), `{ kind: 'diagram', key, slug? }` or
 * `{ kind: 'run', family, fixture, data }`. No two rows share a picture; a row with no entry renders words only.
 * Each picture is a kit scene in src/scenes/sector-financial-services/ (the file is the kebab-case of the key).
 */
import type { RowPicture } from '../rows';

const diagram = (key: string): RowPicture => ({ kind: 'diagram', key });

export const financialServices: Readonly<Record<string, RowPicture>> = {
  // The resilience test on a working copy: one check fails there, production serving the whole time.
  testOnCopy: diagram('bankTestOnCopy'),
  // Applications, data and the account service, all inside the institution's site.
  ownMachines: diagram('bankOwnMachines'),
  // The organisation's two-factor rule: signs in, grace period, suspended.
  twoFactor: diagram('bankTwoFactor'),
  // An API token accepted from its own address, refused from any other.
  tokenAddress: diagram('bankTokenAddress'),
};
