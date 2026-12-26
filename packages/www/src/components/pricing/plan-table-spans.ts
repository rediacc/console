/**
 * Draws the plan table's merged cells: neighbouring plans with the same value share one wide cell. Which plans those
 * are is worked out in the build from the facts (plan-table-facts.ts rowRuns) for every view of the switch and printed
 * on the row as `data-merge`; this only applies the view shown. A merged cell is a real `colspan` whose `headers` name
 * its row and each plan it covers, so a screen reader hears the value once, with every plan it belongs to.
 *
 * It runs in the page as an inline script (size-it-boot.ts bootScript) before a row is painted, and again from the
 * table's script after a switch. It must stand alone, for the page prints its source: nothing outside its own body.
 * Phones show two plans, so there every plan keeps its own cell.
 */
import type { RowRuns } from './plan-table-facts';

/** Applies the merges of the view shown to one row, or to every row under an element. */
export function applySpans(scope: HTMLElement): void {
  const { dataset } = scope.closest<HTMLElement>('[data-pt]') ?? scope;
  const isPhone = matchMedia('(max-width: 48rem)').matches;
  // While the page opens, no column is lit yet (size-it-boot.ts tableBoot).
  const lit = 'booting' in dataset ? '' : String(dataset.lit);
  const runsOf = (row: HTMLElement): string[][] =>
    isPhone
      ? []
      : JSON.parse(String(row.dataset.merge))[
          dataset.audience === undefined ? 'all' : dataset.audience
        ];

  /** What a merged cell carries: its width, its row and plans for a screen reader, and where the lit plan lies. */
  const lead = (row: HTMLElement, run: string[]): Record<string, string> => {
    const heads = row.closest('table')?.querySelector('thead');
    const ids = run.map((plan) => heads?.querySelector(`th[data-col="${plan}"]`)?.id);
    const at = run.indexOf(lit);
    const span = String(run.length);
    return {
      colspan: span,
      headers: [row.querySelector('th')?.id, ...ids].join(' '),
      'data-span': span,
      ...(at < 0 ? {} : { 'data-lit-at': String(at), style: `--pt-span:${span};--pt-at:${at}` }),
    };
  };

  const write = (cell: HTMLElement, attributes: Record<string, string>) => {
    for (const name of ['colspan', 'headers', 'data-span', 'data-lit-at', 'style']) {
      if (name in attributes) cell.setAttribute(name, attributes[name]);
      else cell.removeAttribute(name);
    }
  };

  const draw = (row: HTMLElement) => {
    const runs = runsOf(row);
    for (const cell of row.querySelectorAll<HTMLElement>('td[data-col]')) {
      const plan = String(cell.dataset.col);
      const run = runs.find((plans) => plans.includes(plan));
      const isLead = run?.[0] === plan;
      cell.toggleAttribute('data-covered', run !== undefined && !isLead);
      write(cell, run && isLead ? lead(row, run) : {});
    }
  };

  if (scope.matches('tr')) draw(scope);
  else scope.querySelectorAll<HTMLElement>('tr[data-merge]').forEach(draw);
}

/** The same attributes for the page as it is written: All plans, with `lit` lit. What a page without script shows. */
export function spanAttributes(
  runs: RowRuns,
  plan: string,
  ids: { row: string; plan: (id: string) => string },
  lit?: string
): Record<string, string> {
  const run = (runs.all as string[][]).find((plans) => plans.includes(plan));
  if (!run) return {};
  if (run[0] !== plan) return { 'data-covered': '' };
  const span = String(run.length);
  const at = run.indexOf(lit ?? '');
  return {
    colspan: span,
    headers: [ids.row, ...run.map(ids.plan)].join(' '),
    'data-span': span,
    ...(at < 0 ? {} : { 'data-lit-at': String(at), style: `--pt-span:${span};--pt-at:${at}` }),
  };
}
