import type { Language } from '../../i18n/types';

/**
 * The page languages in which no competitor is compared by name: the pricing page's comparison section, and the
 * comparison tables of the solution, persona and sector pages with the sources only they cite, are left out there. Add
 * a locale with its reason to leave them out of one more language; nothing else has to change.
 */
export const COMPARISON_HIDDEN_IN: Partial<Record<Language, string>> = {
  tr: "Turkey's regulation on commercial advertising, Article 8(1)(a), does not allow a competitor's name in comparative advertising aimed at consumers (validator's reading, 2026-12-22; not legal advice).",
};

export const isComparisonShown = (lang: Language): boolean => !(lang in COMPARISON_HIDDEN_IN);

/**
 * The rows of a page's "traditional way and Rediacc" table (`techDiff.rows`, by position) that name a vendor's product
 * beside Rediacc. They go with the comparison table.
 */
export const VENDOR_NAMING_ROWS: Readonly<Record<string, readonly number[]>> = {
  environmentCloning: [1],
  cloudOutageProtection: [1, 3],
  vendorLockIn: [3],
};

interface ComparedContent {
  comparison?: { features?: ReadonlyArray<{ refs?: readonly number[] }> };
  references?: { items: readonly unknown[] };
  problem?: { statCallouts?: ReadonlyArray<{ ref?: number }> };
  techDiff?: { rows: readonly unknown[] };
}

/**
 * A solution, persona or sector page's subtree of the catalog as its language may show it: unchanged where a
 * comparison is shown; elsewhere without its comparison table, without the sources only that table cites (the numbers
 * beside the page's own figures follow the shorter list), and without the rows of VENDOR_NAMING_ROWS. A page with no
 * vendor columns (for-ai-agents, whose table names no product) is never changed.
 */
export function pageContentFor<T>(lang: Language, contentKey: string, content: T): T {
  const page = content as ComparedContent;
  const features = page.comparison?.features;
  if (isComparisonShown(lang) || !features?.length) return content;

  const callouts = page.problem?.statCallouts ?? [];
  const kept = new Set(callouts.map(({ ref }) => ref));
  const dropped = new Set(features.flatMap(({ refs }) => refs ?? []).filter((n) => !kept.has(n)));
  const items = page.references?.items ?? [];
  // Old position to new, both counted from 1 as the page's references are.
  const renumbered = new Map<number, number>();
  items.forEach((_, i) => {
    if (!dropped.has(i + 1)) renumbered.set(i + 1, renumbered.size + 1);
  });

  const hiddenRows = VENDOR_NAMING_ROWS[contentKey] ?? [];
  return {
    ...content,
    comparison: undefined,
    ...(page.references && {
      references: { ...page.references, items: items.filter((_, i) => renumbered.has(i + 1)) },
    }),
    ...(page.problem?.statCallouts && {
      problem: {
        ...page.problem,
        statCallouts: callouts.map((callout) =>
          callout.ref ? { ...callout, ref: renumbered.get(callout.ref) } : callout
        ),
      },
    }),
    ...(page.techDiff && {
      techDiff: {
        ...page.techDiff,
        rows: page.techDiff.rows.filter((_, i) => !hiddenRows.includes(i)),
      },
    }),
  };
}
