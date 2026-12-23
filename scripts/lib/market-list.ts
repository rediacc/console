/** The shared list of vendor facts as check-market-facts.ts reads it: the data files, and what the pages' catalogs hold. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SITE_LOCALES } from '@rediacc/locales';
import {
  CAPABILITIES,
  PAGE_CAPABILITIES,
} from '../../packages/www/src/data/market/capabilities.js';
import { COMPARISONS } from '../../packages/www/src/data/market/comparisons.js';
import { FACTS } from '../../packages/www/src/data/market/facts.js';
import { PAGE_TABLES, VENDOR_ROWS } from '../../packages/www/src/data/market/page-tables.js';
import { PRICES, SENTENCE_PRICES } from '../../packages/www/src/data/market/prices.js';
import { SOURCES } from '../../packages/www/src/data/market/sources.js';
import { STATEMENTS } from '../../packages/www/src/data/market/statements.js';
import { TOOLS } from '../../packages/www/src/data/market/tools.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CATALOGS = 'packages/www/src/i18n/translations';
export const EN = `${CATALOGS}/en.json`;
/** The page trees whose vendor facts come from the list. */
const PAGE_TREES = ['solutionPages', 'personaPages', 'sectorPages'];

/** The catalog parts whose English is held to `known` and `computed`: the list's words and the pricing section. */
const COPY_ROOTS = ['market', 'pages.pricing.without'];

/** Sentences of a source list: they quote names, standards and versions of the page they cite, so only they may. */
export const STATEMENT = 'market.statements.';

interface LooseSource {
  url: string;
  publisher: string;
  kind: string;
  checkedOn: string;
  agesFast?: true;
  recheckOn?: string;
}
export interface LooseFact {
  tool: string;
  capability: string;
  value: string;
  textKey?: string;
  limitKey?: string;
  params?: Readonly<Record<string, number>>;
  mark?: string;
  cite?: string;
  alsoCite?: readonly string[];
  qualified?: boolean;
  source: string;
  alsoSources?: readonly string[];
}
export type LooseRow = string | { words: string };
interface LoosePageTable {
  tools: readonly string[];
  rows: readonly LooseRow[];
  ours: readonly string[];
  cites?: readonly string[];
  says?: readonly { capability: string; value: string; tools: readonly string[] }[];
}
export interface LoosePrice {
  tool: string;
  itemKey: string;
  noteKey?: string;
  amount: number;
  currency: string;
  unit: string;
  count?: number;
  perMachine?: number;
  source: string;
  alsoSources?: readonly string[];
}
/** The list with its ids as plain strings, so a control can plant what the types would refuse. */
export interface MarketList {
  tools: Record<string, { name: string }>;
  sources: Record<string, LooseSource>;
  capabilities: Record<string, string>;
  facts: LooseFact[];
  prices: Record<string, LoosePrice>;
  comparisons: Record<string, { tools: readonly string[]; rows: readonly string[] }>;
  /** Dotted key to English text, for COPY_ROOTS. */
  copy: Record<string, string>;
  pageCapabilities: Record<string, string>;
  /** Sentence id to the page it was read on. */
  statements: Record<string, string>;
  pageTables: Record<string, LoosePageTable>;
  /** The facts drawn in a page's `techDiff` rows. */
  vendorRows: (readonly [string, string])[];
  sentencePrices: Record<string, { tool: string; amount: number; currency: string; cite: string }>;
  /** Language, then a page's content key, to its subtree of that catalog. */
  pages: Record<string, Record<string, LoosePage>>;
}
/** The parts of a page's subtree this gate reads by name; the rest it only walks. */
interface LoosePage {
  comparison?: { description?: string; features?: Record<string, unknown>[] };
  references?: { items: { text: string; url: string }[] };
  [part: string]: unknown;
}

export function flatten(node: unknown, prefix: string, out: Record<string, string>): void {
  if (typeof node === 'string') out[prefix] = node;
  else if (Array.isArray(node)) node.forEach((item, i) => flatten(item, `${prefix}[${i}]`, out));
  else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) flatten(value, `${prefix}.${key}`, out);
  }
}

type Catalog = Record<string, unknown> & {
  pages: Record<string, Record<string, LoosePage>>;
};

function loadPages(): MarketList['pages'] {
  const pages: MarketList['pages'] = {};
  for (const lang of SITE_LOCALES) {
    const file = path.join(ROOT, CATALOGS, `${lang}.json`);
    const catalog = JSON.parse(readFileSync(file, 'utf8')) as Catalog;
    pages[lang] = Object.assign({}, ...PAGE_TREES.map((tree) => catalog.pages[tree]));
  }
  return pages;
}

export function loadList(): MarketList {
  const en = JSON.parse(readFileSync(path.join(ROOT, EN), 'utf8')) as Record<string, unknown>;
  const copy: Record<string, string> = {};
  for (const root of COPY_ROOTS) {
    const node = root
      .split('.')
      .reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], en);
    flatten(node, root, copy);
  }
  return {
    tools: { ...TOOLS },
    sources: { ...SOURCES },
    capabilities: { ...CAPABILITIES },
    facts: [...FACTS],
    prices: { ...PRICES },
    comparisons: { ...COMPARISONS },
    copy,
    pageCapabilities: { ...PAGE_CAPABILITIES },
    statements: { ...STATEMENTS },
    pageTables: { ...PAGE_TABLES },
    vendorRows: Object.values(VENDOR_ROWS).flatMap((rows) => Object.values(rows)),
    sentencePrices: { ...SENTENCE_PRICES },
    pages: loadPages(),
  };
}
