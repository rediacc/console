/**
 * The solution, persona and sector pages with a comparison table leave it out in the languages of COMPARISON_HIDDEN_IN
 * (data/market/restrictions.ts), with its title and description, the sources only it cites and the rows naming a
 * vendor's product. Everything else on those pages stays, and every other language gets its content untouched.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import {
  COMPARISON_HIDDEN_IN,
  isComparisonShown,
  pageContentFor,
  VENDOR_NAMING_ROWS,
} from '../../data/market/restrictions';
import type { Language } from '../../i18n/types';
import { createTranslator } from '../../i18n/utils';
import { PERSONA_PAGES } from '../persona-pages';
import { SECTOR_PAGES } from '../sector-pages';
import { SOLUTION_PAGES } from '../solution-pages';

interface Reference {
  text: string;
  url: string;
}
interface Content {
  comparison?: { features?: Array<{ refs?: number[] }> };
  references?: { items: Reference[] };
  problem?: { statCallouts?: Array<{ ref?: number }> };
  techDiff?: { rows: Array<{ traditional: string }> };
}

const PAGES = [
  ...Object.entries(SOLUTION_PAGES).map(([slug, c]) => ({ slug, tree: 'solutionPages', ...c })),
  ...Object.entries(PERSONA_PAGES).map(([slug, c]) => ({ slug, tree: 'personaPages', ...c })),
  ...Object.entries(SECTOR_PAGES).map(([slug, c]) => ({ slug, tree: 'sectorPages', ...c })),
].map(({ slug, tree, contentKey, competitors }) => ({ slug, tree, contentKey, competitors }));

const contentOf = (lang: Language, page: { tree: string; contentKey: string }): Content =>
  createTranslator(lang).to(`pages.${page.tree}.${page.contentKey}`) as unknown as Content;

const compared = PAGES.filter((page) => contentOf('en', page).comparison?.features?.length);
const hidden = Object.keys(COMPARISON_HIDDEN_IN) as Language[];
const shown = (SITE_LOCALES as readonly Language[]).filter(isComparisonShown);
const hiddenPages = hidden.flatMap((lang) => compared.map((page) => ({ lang, ...page })));
const PRODUCTS = /\b(AWS|S3|Azure|Terraform)\b/;
const without = (o: Content, ...keys: string[]) =>
  Object.fromEntries(Object.entries(o).filter(([key]) => !keys.includes(key)));

/** The pages a figure of the page's own (a stat callout) cites, by address. */
const citedByFigures = ({ problem, references }: Content) =>
  (problem?.statCallouts ?? []).map(({ ref }) => ref && references?.items[ref - 1]?.url);

describe('pages with a comparison table', () => {
  it('are 26, and each names its vendors in `competitors`', () => {
    expect(compared).toHaveLength(26);
    expect(PAGES.filter((page) => page.competitors?.length)).toHaveLength(26);
    expect(hidden).toContain('tr');
    expect(shown).toHaveLength(SITE_LOCALES.length - hidden.length);
  });

  it.each(PAGES)('$slug is untouched in every language that shows comparisons', (page) => {
    for (const lang of shown) {
      const content = contentOf(lang, page);
      expect(pageContentFor(lang, page.contentKey, content), lang).toBe(content);
    }
  });

  it.each(hiddenPages)(
    '$lang $slug loses the table and the sources only it cites',
    ({ lang, ...page }) => {
      const before = contentOf(lang, page);
      const after = pageContentFor(lang, page.contentKey, before);
      expect(after.comparison).toBeUndefined();

      const figures = (before.problem?.statCallouts ?? []).map(({ ref }) => ref);
      const byTable = new Set(before.comparison?.features?.flatMap(({ refs }) => refs ?? []));
      const expected = before.references?.items.filter(
        (_, i) => figures.includes(i + 1) || !byTable.has(i + 1)
      );
      expect(after.references?.items).toEqual(expected);
      // Each figure still points at the page it cited before, under its new number.
      expect(citedByFigures(after)).toEqual(citedByFigures(before));
    }
  );

  it.each(hiddenPages)(
    '$lang $slug keeps the rest, and no row names a product',
    ({ lang, ...page }) => {
      const before = contentOf(lang, page);
      const after = pageContentFor(lang, page.contentKey, before);
      const changed = ['comparison', 'references', 'problem', 'techDiff'];
      expect(without(after, ...changed)).toEqual(without(before, ...changed));
      expect(after.problem && without(after.problem as Content, 'statCallouts')).toEqual(
        before.problem && without(before.problem as Content, 'statCallouts')
      );
      const gone = VENDOR_NAMING_ROWS[page.contentKey] ?? [];
      expect(after.techDiff?.rows).toEqual(
        before.techDiff?.rows.filter((_, i) => !gone.includes(i))
      );
      for (const { traditional } of after.techDiff?.rows ?? [])
        expect(traditional).not.toMatch(PRODUCTS);
    }
  );

  it('for-ai-agents, whose table names no product, is not changed', () => {
    const page = { tree: 'personaPages', contentKey: 'forAiAgents' };
    const content = contentOf('tr', page);
    expect(pageContentFor('tr', page.contentKey, content)).toBe(content);
    expect(JSON.stringify(content.comparison)).not.toMatch(/Claude|Codex|ChatGPT|Cursor|Copilot/);
  });

  it('lists only rows that do name a product', () => {
    for (const [contentKey, rows] of Object.entries(VENDOR_NAMING_ROWS)) {
      const table = contentOf('en', { tree: 'solutionPages', contentKey }).techDiff;
      for (const row of rows) expect(table?.rows[row]?.traditional, contentKey).toMatch(PRODUCTS);
    }
  });

  it.each(['SolutionPage', 'PersonaPage', 'SectorPage'])(
    '%s reads its content through it',
    (name) => {
      const file = new URL(`../../components/solution-pages/${name}.astro`, import.meta.url);
      const source = readFileSync(fileURLToPath(file), 'utf8');
      expect(source).toMatch(/const content = pageContentFor\(/);
      expect(source.match(/\bto\(/g)).toHaveLength(1);
    }
  );
});
