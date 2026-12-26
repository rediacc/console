/**
 * The sector pages' showcase rows (SectorPage.astro): the words from pages.sectorPages.<key>.rows, the pictures
 * from one map per sector in this folder, so each sector's writer owns one file and nobody edits ../rows.ts. The
 * same resolver as the solution and persona pages (resolveRows): a row never borrows another page's picture.
 */
import type { Language } from '../../../i18n/types';
import { createTranslator } from '../../../i18n/utils';
import type { MechanismPicture, PageMechanism } from '../mechanism';
import { type RowPicture, resolveRows, type ShowcaseRow } from '../rows';
import { financialServices } from './financial-services';
import { healthcare } from './healthcare';
import { publicSector } from './public-sector';

const SECTOR = 'pages.sectorPages.';

/** Each sector's row pictures, by its catalog path (pages.sectorPages.<key>), then by row key. */
export const SECTOR_ROW_PICTURES: Readonly<Record<string, Readonly<Record<string, RowPicture>>>> = {
  [`${SECTOR}publicSector`]: publicSector,
  [`${SECTOR}healthcare`]: healthcare,
  [`${SECTOR}financialServices`]: financialServices,
};

/** The sector's key under pages.sectorPages, from its catalog path. */
const keyOf = (contentPath: string): string => contentPath.slice(SECTOR.length);

/**
 * A sector page's mechanism in `lang`: its note (pages.sectorPages.<key>.mechanism.note) and its picture (the
 * sector config's `mechanism`), or undefined when the catalog has no note.
 */
export function sectorMechanismOf(
  lang: Language,
  contentPath: string,
  picture: MechanismPicture | undefined
): PageMechanism | undefined {
  const { to } = createTranslator(lang);
  const node = to(`pages.sectorPages.${keyOf(contentPath)}.mechanism` as never) as unknown as
    | { note?: unknown }
    | undefined;
  if (typeof node?.note !== 'string' || node.note.length === 0) return undefined;
  return { note: node.note, picture };
}

/** A sector page's showcase rows in `lang`; empty when the catalog has none for it. */
export function sectorRowsOf(
  lang: Language,
  contentPath: string,
  mechanism: MechanismPicture | undefined
): ShowcaseRow[] {
  const { to } = createTranslator(lang);
  const node = to(`pages.sectorPages.${keyOf(contentPath)}.rows` as never);
  return resolveRows(
    contentPath,
    node,
    (key) => to(key as never),
    SECTOR_ROW_PICTURES,
    mechanism ? { [contentPath]: mechanism } : {}
  );
}
