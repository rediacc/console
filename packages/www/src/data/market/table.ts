import { isPriceShown } from './age';
import { CAPABILITIES } from './capabilities';
import { COMPARISONS, type ComparisonId } from './comparisons';
import { FACTS } from './facts';
import { PRICES } from './prices';
import { SOURCES } from './sources';
import { TOOLS } from './tools';
import type { CapabilityId, Comparison, Fact, Price, Source, SubjectId, ToolId } from './types';

export interface TableRow {
  capability: CapabilityId;
  labelKey: string;
  /** Rediacc first, then the tools in the comparison's order. */
  cells: Array<{ subject: SubjectId; fact: Fact; source: Source }>;
}

export interface PriceLine {
  price: Price;
  source: Source;
  /** False once the reading is too old to print: show the vendor's page instead. */
  shown: boolean;
}

export interface ComparisonTable {
  tools: Array<{ id: ToolId; name: string }>;
  rows: TableRow[];
  prices: Array<{ id: ToolId; lines: PriceLine[] }>;
  /** Every page the table cites, once, in the order first cited. */
  sources: Source[];
}

/** A comparison with its answers, its prices and its sources filled in from the list. */
export function comparisonTable(id: ComparisonId, now: Date): ComparisonTable {
  const { tools, rows }: Comparison = COMPARISONS[id];
  const sources = new Set<Source>();
  const cite = (source: Source) => {
    sources.add(source);
    return source;
  };
  const answer = (subject: SubjectId, capability: CapabilityId) => {
    const fact = FACTS.find((f) => f.tool === subject && f.capability === capability);
    if (!fact) throw new Error(`market list: no fact for ${subject} / ${capability} (${id})`);
    const source = cite(SOURCES[fact.source]);
    fact.alsoSources?.forEach((also) => cite(SOURCES[also]));
    return { subject, fact, source };
  };
  return {
    tools: tools.map((tool) => ({ id: tool, name: TOOLS[tool].name })),
    rows: rows.map((capability) => ({
      capability,
      labelKey: CAPABILITIES[capability],
      cells: (['rediacc', ...tools] as SubjectId[]).map((subject) => answer(subject, capability)),
    })),
    prices: tools.map((tool) => ({
      id: tool,
      lines: Object.values<Price>(PRICES)
        .filter((price) => price.tool === tool)
        .map((price) => {
          const source = cite(SOURCES[price.source]);
          price.alsoSources?.forEach((also) => cite(SOURCES[also]));
          return { price, source, shown: isPriceShown(source.checkedOn, now) };
        }),
    })),
    sources: [...sources],
  };
}
