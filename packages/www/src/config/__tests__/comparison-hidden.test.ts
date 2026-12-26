/**
 * The solution, persona and sector pages draw what they say about other products from the shared list
 * (data/market/page-content.ts): their tables, the sources behind them, a vendor's half of a mechanism row and the
 * prices inside their own sentences. In the languages of COMPARISON_HIDDEN_IN nothing is compared by name.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { HIDE_PRICE_DAYS } from '../../data/market/age';
import { FACTS } from '../../data/market/facts';
import { pageContentFor } from '../../data/market/page-content';
import { PAGE_TABLES } from '../../data/market/page-tables';
import {
  COMPARISON_HIDDEN_IN,
  isComparisonShown,
  VENDOR_NAMING_ROWS,
} from '../../data/market/restrictions';
import { SOURCES } from '../../data/market/sources';
import { TOOLS } from '../../data/market/tools';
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
  comparison?: {
    tools?: string[];
    features?: Array<{ name: string; rediacc?: string; values?: string[]; refs?: number[] }>;
  };
  references?: { items: Reference[] };
  problem?: { statCallouts?: Array<{ number: string; ref?: number }> };
  techDiff?: { rows: Array<{ traditional?: string }> };
}

const PAGES = [
  ...Object.values(SOLUTION_PAGES).map(({ contentKey }) => ({ tree: 'solutionPages', contentKey })),
  ...Object.values(PERSONA_PAGES).map(({ contentKey }) => ({ tree: 'personaPages', contentKey })),
  ...Object.values(SECTOR_PAGES).map(({ contentKey }) => ({ tree: 'sectorPages', contentKey })),
];
type Page = (typeof PAGES)[number];

/** A day on which every price of the list may still be printed. */
const READ = new Date(`${SOURCES['aws-s3-pricing'].checkedOn}T12:00:00Z`);
const catalogOf = (lang: Language, { tree, contentKey }: Page): Content =>
  createTranslator(lang).to(`pages.${tree}.${contentKey}`) as unknown as Content;
const drawn = (lang: Language, page: Page, now = READ) =>
  pageContentFor(lang, page.contentKey, catalogOf(lang, page), now) as Content;

const LANGUAGES = SITE_LOCALES as readonly Language[];
const hidden = Object.keys(COMPARISON_HIDDEN_IN) as Language[];
const shown = LANGUAGES.filter(isComparisonShown);
const compared = PAGES.filter(({ contentKey }) => contentKey in PAGE_TABLES);
const pageOf = (contentKey: string): Page => {
  const page = PAGES.find((candidate) => candidate.contentKey === contentKey);
  if (!page) throw new Error(contentKey);
  return page;
};
const without = (o: object, ...keys: string[]) =>
  Object.fromEntries(Object.entries(o).filter(([key]) => !keys.includes(key)));
const FILLED = ['comparison', 'references', 'problem', 'techDiff'] as const;

describe('pages with a comparison table', () => {
  it('are the 24 of the list, and /tr shows none', () => {
    expect(compared).toHaveLength(24);
    expect(Object.keys(PAGE_TABLES)).toHaveLength(24);
    expect(hidden).toContain('tr');
  });

  it.each(compared)('$contentKey is drawn whole in every language that compares', (page) => {
    const { tools, ours } = PAGE_TABLES[page.contentKey as keyof typeof PAGE_TABLES];
    for (const lang of shown) {
      const own = catalogOf(lang, page);
      const { comparison, references } = drawn(lang, page);
      expect(comparison?.tools, lang).toEqual(tools.map((tool) => TOOLS[tool].name));
      comparison?.features?.forEach((row, i) => {
        expect(row.values, lang).toHaveLength(tools.length + 1);
        const words = own.comparison?.features?.[i].rediacc;
        expect(words !== undefined, `${lang} ${row.name}`).toBe(ours[i] === 'words');
        expect(row.values?.at(-1)).toBe(words ?? (ours[i] === 'yes' ? 'rediacc' : 'cross'));
        // Every vendor cell cites a source; Rediacc's own cites none, as before.
        for (const ref of row.refs?.slice(0, -1) ?? [])
          expect(references?.items[ref - 1]?.url, `${lang} ${row.name}`).toMatch(/^https:/);
        expect(row.refs?.at(-1)).toBe(0);
      });
      // PersonaPage.astro fills {{perLicense}}, the one figure of the license rule, before it asks for the content.
      expect(JSON.stringify([comparison, references]), lang).not.toMatch(
        /\{\{(?!perLicense\}\})|market\./
      );
    }
  });

  it.each(PAGES)('$contentKey keeps the rest of its catalog as it is', (page) => {
    for (const lang of LANGUAGES) {
      const own = catalogOf(lang, page);
      const content = drawn(lang, page);
      expect(without(content, ...FILLED), lang).toEqual(without(own, ...FILLED));
      const items = own.references?.items ?? [];
      expect((content.references?.items ?? []).slice(0, items.length), lang).toEqual(items);
    }
  });

  it('list each source sentence once', () => {
    for (const page of compared) {
      const texts = drawn('en', page).references?.items.map(({ text }) => text) ?? [];
      expect(new Set(texts).size, page.contentKey).toBe(texts.length);
    }
  });
});

describe('a language that compares nobody by name', () => {
  const cases = hidden.flatMap((lang) => compared.map((page) => ({ lang, ...page })));

  it.each(cases)('$lang $contentKey has no table and none of its sources', ({ lang, ...page }) => {
    const own = catalogOf(lang, page);
    const content = drawn(lang, page);
    expect(content.comparison).toBeUndefined();
    const vendors = new Set(FACTS.map((fact) => SOURCES[fact.source].url));
    const added = content.references?.items.slice(own.references?.items.length ?? 0) ?? [];
    expect(added.filter(({ url }) => vendors.has(url))).toEqual([]);
    const gone = VENDOR_NAMING_ROWS[page.contentKey] ?? [];
    expect(content.techDiff?.rows.length).toBe(
      own.techDiff?.rows.filter((_, i) => !gone.includes(i)).length
    );
    for (const { traditional } of content.techDiff?.rows ?? [])
      expect(traditional).not.toMatch(/\b(AWS|S3|Azure|Terraform)\b/);
  });

  it('leaves out only rows that do name a product', () => {
    for (const [contentKey, rows] of Object.entries(VENDOR_NAMING_ROWS))
      for (const row of rows)
        expect(drawn('en', pageOf(contentKey)).techDiff?.rows[row]?.traditional).toMatch(
          /\b(AWS|S3|Azure|Terraform)\b/
        );
  });
});

describe('a price inside a sentence', () => {
  const PRICED = ['migrationSafety', 'kubernetesClusterMobility', 'vendorLockIn'] as const;
  const late = new Date(READ.getTime() + (HIDE_PRICE_DAYS + 1) * 86_400_000);
  const s3 = (content: Content) =>
    content.problem?.statCallouts?.filter(({ number }) => /0[.,]09/.test(number)) ?? [];

  it.each(PRICED)('%s prints it with its source, and drops it once the reading is old', (key) => {
    for (const lang of LANGUAGES) {
      const content = drawn(lang, pageOf(key));
      const [callout] = s3(content);
      expect(callout, lang).toBeDefined();
      expect(content.references?.items[(callout.ref ?? 0) - 1]?.url).toBe(
        SOURCES['aws-s3-pricing'].url
      );
      expect(s3(drawn(lang, pageOf(key), late)), lang).toEqual([]);
    }
  });

  it('takes its mechanism row with it', () => {
    const page = pageOf('cloudOutageProtection');
    const rows = catalogOf('en', page).techDiff?.rows.length ?? 0;
    expect(drawn('en', page).techDiff?.rows).toHaveLength(rows);
    expect(drawn('en', page).techDiff?.rows[3].traditional).toContain('$0.09/GB');
    expect(drawn('en', page, late).techDiff?.rows).toHaveLength(rows - 1);
  });
});

it('for-ai-agents, whose table names no product, is not changed', () => {
  const page = pageOf('forAiAgents');
  for (const lang of LANGUAGES) expect(drawn(lang, page)).toEqual(catalogOf(lang, page));
  expect(JSON.stringify(catalogOf('tr', page).comparison)).not.toMatch(
    /Claude|Codex|ChatGPT|Cursor|Copilot/
  );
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
