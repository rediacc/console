/**
 * The showcase row pictures of /<lang>/industries/financial-services, by row key (the row's words are
 * pages.sectorPages.financialServices.rows.<rowKey>.{heading,body}, in catalog order). Owned by this sector's content
 * writer; the same picture kinds and rules as ROW_PICTURES in ../rows.ts: `{ kind: 'mechanism' }` (the sector's
 * own mechanism picture, sector-pages/financial-services.ts), `{ kind: 'diagram', key, slug? }` or
 * `{ kind: 'run', family, fixture, data }`. No two rows share a picture; a row with no entry renders words only.
 */
import type { RowPicture } from '../rows';

export const financialServices: Readonly<Record<string, RowPicture>> = {};
