import type { Language } from '../../i18n/types';
import { createTranslator } from '../../i18n/utils';
import { moneyFormatter } from '../../utils/money';
import { isPriceShown } from './age';
import { FACTS } from './facts';
import { PAGE_TABLES, VENDOR_ROWS } from './page-tables';
import { SENTENCE_PRICES } from './prices';
import { isComparisonShown, VENDOR_NAMING_ROWS } from './restrictions';
import { SOURCES } from './sources';
import { STATEMENTS } from './statements';
import { TOOLS } from './tools';
import type {
  CapabilityId,
  Fact,
  PageRow,
  PageTable,
  SentencePrice,
  StatementId,
  ToolId,
} from './types';

interface Reference {
  text: string;
  url: string;
}
interface Callout {
  number: string;
  ref?: number;
}
interface Row {
  traditional?: string;
}
/** What the catalog keeps of a comparison: the page's own words and Rediacc's own cells. */
type OwnFeatures = readonly { name: string; rediacc?: string }[];
interface OwnComparison {
  features?: OwnFeatures;
}
/** The parts of a page's catalog subtree that vendor facts reach. */
interface OwnContent {
  comparison?: OwnComparison;
  references?: { items: readonly Reference[] };
  problem?: { statCallouts?: readonly Callout[] };
  techDiff?: { rows: readonly Row[] };
}

/** A row as SPComparisonTable draws it: the products' cells in column order, Rediacc's last. */
interface DrawnRow {
  name: string;
  values: string[];
  refs: number[];
}

const PRICES: Readonly<Record<string, SentencePrice>> = SENTENCE_PRICES;
const TABLES: Readonly<Record<string, PageTable>> = PAGE_TABLES;
const ROW_FACTS: Readonly<
  Record<string, Readonly<Record<number, readonly [ToolId, CapabilityId]>>>
> = VENDOR_ROWS;
const PLACEHOLDER = /\{\{(\w+)\}\}/g;

type CitedFact = Fact & { cite: StatementId };

function factOf(tool: ToolId, capability: CapabilityId): CitedFact {
  const fact = FACTS.find((f) => f.tool === tool && f.capability === capability);
  if (!fact?.cite) throw new Error(`market list: no cited fact for ${tool} / ${capability}`);
  return { ...fact, cite: fact.cite };
}

/** The tick or cross of an answer, if it has one. */
const markOf = ({ value, mark }: Fact): 'yes' | 'no' | undefined =>
  mark ?? (value === 'yes' || value === 'no' ? value : undefined);

const capabilityOf = (row: PageRow): CapabilityId => (typeof row === 'string' ? row : row.words);

/** The source list of one page while it is put together, and the words that need it. */
function pageWriter(lang: Language, own: readonly Reference[], now: Date) {
  const { t } = createTranslator(lang);
  const items: Reference[] = [...own];
  const cited = new Map<StatementId, number>();
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-US' : lang);
  const figures = ({ params = {} }: Fact) =>
    Object.fromEntries(Object.entries(params).map(([name, n]) => [name, number.format(n)]));

  /** The number of a sentence in the source list, added on its first use with the figures of the answer it backs. */
  const cite = (id: StatementId): number => {
    const known = cited.get(id);
    if (known) return known;
    const answer = FACTS.find((fact) => fact.cite === id && fact.params);
    items.push({
      text: t(`market.statements.${id}`, answer && figures(answer)),
      url: SOURCES[STATEMENTS[id]].url,
    });
    cited.set(id, items.length);
    return items.length;
  };

  /** An answer's sentences: the number of the first, the others beside it in the list. */
  const citeFact = (fact: CitedFact): number => {
    const first = cite(fact.cite);
    for (const id of fact.alsoCite ?? []) cite(id);
    return first;
  };

  /** The words of an answer. */
  const words = (fact: Fact): string =>
    fact.value === 'not-stated'
      ? t('market.answers.notStated', { publisher: SOURCES[fact.source].publisher })
      : t(fact.textKey ?? '', figures(fact));

  const amount = ({ currency, amount: n }: SentencePrice) =>
    moneyFormatter(lang, {
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
      currencyDisplay: 'narrowSymbol',
    })(n);

  return {
    items,
    words,
    note: (key: `market.notes.${string}`) => t(key),
    cite,
    citeFact,
    /** The text with its prices, and the first of their sentences; undefined once one is too old to print. */
    priced(text: string): { text: string; ref?: number } | undefined {
      const prices = [...text.matchAll(PLACEHOLDER)].flatMap(([, id]) => PRICES[id] ?? []);
      if (!prices.every((p) => isPriceShown(SOURCES[STATEMENTS[p.cite]].checkedOn, now))) return;
      return {
        text: text.replace(PLACEHOLDER, (whole, id: string) =>
          id in PRICES ? amount(PRICES[id]) : whole
        ),
        ref: prices.map((price) => cite(price.cite))[0],
      };
    },
  };
}
type PageWriter = ReturnType<typeof pageWriter>;

/** A cell as SPComparisonTable reads it: `check`, `cross`, or words. */
function cell(fact: Fact, row: PageRow, writer: PageWriter): string {
  const mark = markOf(fact);
  const drawsWords = fact.qualified ?? (typeof row !== 'string' && fact.textKey);
  if (!mark || drawsWords) return writer.words(fact);
  return mark === 'yes' ? 'check' : 'cross';
}

/** Rediacc's own cell; its tick has a colour of its own. */
const OWN_MARKS = { yes: 'rediacc', no: 'cross' } as const;
const ownCell = (ours: PageTable['ours'][number], words = ''): string =>
  ours === 'words' ? words : OWN_MARKS[ours];

function drawnRows(
  contentKey: string,
  { tools, rows, ours }: PageTable,
  features: OwnFeatures,
  writer: PageWriter
): DrawnRow[] {
  if (features.length !== rows.length)
    throw new Error(`${contentKey}: ${features.length} rows in the catalog, not ${rows.length}`);
  return features.map(({ name, rediacc }, i) => {
    const facts = tools.map((tool) => factOf(tool, capabilityOf(rows[i])));
    return {
      name,
      values: [...facts.map((fact) => cell(fact, rows[i], writer)), ownCell(ours[i], rediacc)],
      refs: [...facts.map(writer.citeFact), 0],
    };
  });
}

/** The `techDiff` rows a language may show, with the vendor's half of a row and its prices from the list. */
function techRows(
  contentKey: string,
  rows: readonly Row[],
  shown: boolean,
  writer: PageWriter
): Row[] {
  const hidden = shown ? [] : (VENDOR_NAMING_ROWS[contentKey] ?? []);
  return rows.flatMap((row, i) => {
    if (hidden.includes(i)) return [];
    const pair = ROW_FACTS[contentKey]?.[i];
    if (pair) {
      const fact = factOf(...pair);
      writer.citeFact(fact);
      return [{ ...row, traditional: writer.words(fact) }];
    }
    const text = writer.priced(row.traditional ?? '');
    return text ? [{ ...row, traditional: text.text }] : [];
  });
}

/** The page's table with the products' names and cells; undefined where nobody is compared by name. */
function drawnComparison(contentKey: string, own: OwnComparison, writer: PageWriter) {
  const table = TABLES[contentKey];
  const ownServers = table.rows.some((row, i) => row === 'own-servers' && table.ours[i] === 'yes');
  return {
    ...own,
    ...(ownServers && { note: writer.note('market.notes.rediaccHosts') }),
    tools: table.tools.map((tool) => TOOLS[tool].name),
    features: drawnRows(contentKey, table, own.features ?? [], writer),
  };
}

/** The page's further sentences, and its table where products are compared by name. */
function tablePart(
  contentKey: string,
  own: OwnComparison | undefined,
  shown: boolean,
  writer: PageWriter
) {
  for (const id of TABLES[contentKey].cites ?? []) writer.cite(id);
  return { comparison: shown && own ? drawnComparison(contentKey, own, writer) : undefined };
}

function pricedCallouts(callouts: readonly Callout[], writer: PageWriter): Callout[] {
  return callouts.flatMap((callout) => {
    const text = writer.priced(callout.number);
    return text ? [{ ...callout, number: text.text, ref: text.ref ?? callout.ref }] : [];
  });
}

/**
 * A solution, role or sector page's subtree of the catalog with the vendor facts of the shared list put in: the cells
 * of its comparison table and the names of its columns (`comparison.tools`), the vendor's half of a `techDiff` row,
 * the prices its sentences name, and after the page's own sources the sentences that back all of these. A price too
 * old to print takes its callout or row with it. In a language without comparisons by name (restrictions.ts) the
 * table, its sources and the rows naming a vendor's product are left out.
 */
export function pageContentFor<T>(
  lang: Language,
  contentKey: string,
  content: T,
  now: Date = new Date()
): T & { comparison?: { tools?: string[] } } {
  const { comparison, references, problem, techDiff } = content as OwnContent;
  const shown = isComparisonShown(lang);
  const writer = pageWriter(lang, references?.items ?? [], now);
  // The source list follows this order: the page's own, the prices and rows, what else its text rests on, the table.
  const callouts = problem?.statCallouts && pricedCallouts(problem.statCallouts, writer);
  const rows = techDiff && techRows(contentKey, techDiff.rows, shown, writer);
  const drawn = contentKey in TABLES ? tablePart(contentKey, comparison, shown, writer) : {};
  return {
    ...content,
    ...drawn,
    ...(writer.items.length > 0 && { references: { ...references, items: writer.items } }),
    ...(callouts && { problem: { ...problem, statCallouts: callouts } }),
    ...(rows && { techDiff: { ...techDiff, rows } }),
  };
}
