/**
 * The shared fact list: what a tool does, what it costs, and the page that says so.
 *
 * One record per idea. A page names tools and capabilities (comparisons.ts) and never types a vendor's answer, price or
 * source itself, so a corrected fact changes every page that shows it. Words for readers live once in the catalog under
 * `market.*`; tool names, addresses, amounts and dates are data here and are never translated.
 *
 * Rediacc's own prices are not stored: they come from @rediacc/shared/subscription/constants.
 * `check:ci-market-facts` (scripts/gates/check-market-facts.ts) holds the list to its rules.
 */
import type { SOURCES } from './sources';
import type { TOOLS } from './tools';

/** How a tool stands to Rediacc: Rediacc runs on it, replaces part of it, or is used beside it. */
export type Relation = 'runs-on' | 'alternative' | 'works-beside';

export interface Tool {
  name: string;
  relation: Relation;
}

export type ToolId = keyof typeof TOOLS;
/** A column of a comparison: a tool, or Rediacc itself. */
export type SubjectId = ToolId | 'rediacc';

export interface Source {
  /** An https address, or a path under a language root (`/docs/...`) for Rediacc's own pages. */
  url: string;
  publisher: string;
  kind: 'vendor-doc' | 'vendor-price' | 'own-doc' | 'own-run';
  /** The day somebody last read the page and found the fact there (YYYY-MM-DD, UTC). */
  checkedOn: string;
  /** The vendor has announced a change for this day: read the page again on or after it. */
  recheckOn?: string;
}

export type SourceId = keyof typeof SOURCES;

/** The bare answers. `worded` means the answer is only the text; every other value may carry a text as well. */
export type FactValue = 'yes' | 'no' | 'not-stated' | 'worded';

export interface Fact {
  tool: SubjectId;
  capability: CapabilityId;
  value: FactValue;
  /** The words of the answer; required for `worded`. */
  textKey?: `market.values.${string}`;
  /** The limit that goes with the answer, drawn as a second, quieter line of the same cell. */
  limitKey?: `market.values.${string}`;
  /** Figures the words carry, formatted for the reader's language. */
  params?: Readonly<Record<string, number>>;
  /** Where it is stated. For `not-stated`, the page that was searched. */
  source: SourceId;
  /** Further pages, where one page does not state the whole answer. */
  alsoSources?: readonly SourceId[];
}

export type CapabilityId =
  | 'copy-holds'
  | 'run-a-copy'
  | 'move-provider'
  | 'whole-machine'
  | 'start-from-backup'
  | 'restore-elsewhere'
  | 'protects'
  | 'locked-backups'
  | 'copy-with-data'
  | 'backup-holds'
  | 'move-server'
  | 'deploy-on-push';

/** What one amount buys; each unit has its sentence in the catalog (`market.units.*`, components/pricing/market-words.ts). */
export type PriceUnit =
  | 'gb-month'
  | 'month'
  | 'from-month'
  | 'from-gb-month'
  | 'from-month-plus-machines'
  | 'month-one-server'
  | 'servers-month'
  | 'instances-year'
  | 'percent-of-server'
  | 'free'
  | 'free-one-server'
  | 'free-workloads';

export interface Price {
  tool: ToolId;
  /** The words for what is priced. */
  itemKey: `market.items.${string}`;
  amount: number;
  /** `percent` for a share of another price. */
  currency: 'USD' | 'EUR' | 'percent';
  unit: PriceUnit;
  /** How many the amount covers, for the units that name a number of servers, instances or workloads. */
  count?: number;
  /** The starting price of each machine, for `from-month-plus-machines`. */
  perMachine?: number;
  /** A condition the reader needs beside the amount. */
  noteKey?: `market.notes.${string}`;
  noteParams?: Readonly<Record<string, number>>;
  /** A second amount, `{{amount}}` in the note, in the currency of the price. */
  noteAmount?: number;
  source: SourceId;
  alsoSources?: readonly SourceId[];
}

/** One table: which tools, which rows, in the order drawn. Every pair must have a fact. */
export interface Comparison {
  tools: readonly ToolId[];
  rows: readonly CapabilityId[];
}
