/**
 * The showcase row pictures of /<lang>/industries/healthcare, by row key (the row's words are
 * pages.sectorPages.healthcare.rows.<rowKey>.{heading,body}, in catalog order). Owned by this sector's content
 * writer; the same picture kinds and rules as ROW_PICTURES in ../rows.ts: `{ kind: 'mechanism' }` (the sector's
 * own mechanism picture, sector-pages/healthcare.ts), `{ kind: 'diagram', key, slug? }` or
 * `{ kind: 'run', family, fixture, data }`. No two rows share a picture; a row with no entry renders words only.
 *
 * The scenes: src/scenes/sector-healthcare/ (hc-own-keys, hc-apart, hc-no-wipe), each with its sources in its header.
 */
import type { RowPicture } from '../rows';

const diagram = (key: string): RowPicture => ({ kind: 'diagram', key });

export const healthcare: Readonly<Record<string, RowPicture>> = {
  // One key per clinical system: the key of one system opens that system only.
  ownKeys: diagram('hcOwnKeys'),
  // One server, three systems: a direct connection refused, data through a published port delivered.
  apart: diagram('hcApart'),
  // The hacked department server's delete refused; an admin's delete waits 7 days.
  noWipe: diagram('hcNoWipe'),
};
