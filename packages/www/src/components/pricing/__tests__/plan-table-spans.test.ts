/**
 * The plan table's merged cells (plan-table-facts.ts mergeRuns and rowRuns, plan-table-spans.ts): which plans share a
 * cell in each view, that they really say the same, and that every switch, a phone and the printed script draw it so.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ColumnId, FOLD_COLUMNS, MAIN_COLUMNS, MAIN_ROWS } from '../plan-table';
import {
  FOLD_SECTIONS,
  factFor,
  isMarkRow,
  mergeRuns,
  type RowRuns,
  rowRuns,
} from '../plan-table-facts';
import { renderCell } from '../plan-table-render';
import { applySpans, spanAttributes } from '../plan-table-spans';
import { en, type Row, t } from '../plan-table-test-kit';
import { AUDIENCE_COLUMNS, AUDIENCE_FOLD_COLUMNS } from '../size-it';
import { sharedBoot } from '../size-it-boot';

const VIEWS = ['all', 'you', 'teams'] as const;
type View = (typeof VIEWS)[number];
const TABLES = [
  {
    name: 'main',
    rows: MAIN_ROWS as readonly Row[],
    columns: MAIN_COLUMNS,
    shown: AUDIENCE_COLUMNS,
  },
  {
    name: 'fold',
    rows: Object.values(FOLD_SECTIONS).flat(),
    columns: FOLD_COLUMNS,
    shown: AUDIENCE_FOLD_COLUMNS,
  },
];
const plansOf = (columns: readonly ColumnId[], shown: readonly string[]) =>
  columns.filter((col) => shown.includes(col));
const together = (runs: ColumnId[][], a: ColumnId, b: ColumnId) =>
  runs.some((run) => run.includes(a) && run.includes(b));
/** Every row of both tables in every view, with the plans the view shows. */
const CASES = TABLES.flatMap(({ name, rows, columns, shown }) =>
  rows.flatMap((row) =>
    VIEWS.map((view) => ({
      name: `${name} ${row} ${view}`,
      row,
      view,
      runs: rowRuns(row, columns),
      plans: view === 'all' ? columns : plansOf(columns, shown[view]),
    }))
  )
);
const isMark = (row: Row, col: ColumnId) => renderCell(row, col, t, en).type !== 'text';

describe('which plans share a cell', () => {
  it('only neighbours of the view, with the same fact and the same cell down to its lines and tooltip', () => {
    let merged = 0;
    for (const { name, row, view, runs, plans } of CASES) {
      for (const run of runs?.[view] ?? []) {
        merged += 1;
        const from = plans.indexOf(run[0]);
        expect(plans.slice(from, from + run.length), name).toEqual(run);
        for (const col of run) {
          expect(factFor(row, col), name).toEqual(factFor(row, run[0]));
          expect(renderCell(row, col, t, en), name).toEqual(renderCell(row, run[0], t, en));
        }
      }
    }
    expect(merged).toBeGreaterThan(30);
  });

  it('leaves no value repeated side by side, except marks', () => {
    for (const { name, row, view, runs, plans } of CASES) {
      plans.slice(1).forEach((col, i) => {
        const before = plans[i];
        const isSame = JSON.stringify(factFor(row, col)) === JSON.stringify(factFor(row, before));
        const isTogether = together(runs?.[view] ?? [], before, col);
        expect(isTogether, `${name} ${before} ${col}`).toBe(isSame && !isMark(row, col));
      });
    }
  });

  it('keeps a check or a dash under each plan', () => {
    for (const row of FOLD_SECTIONS.access.filter(isMarkRow)) {
      expect(rowRuns(row, FOLD_COLUMNS), row).toBeNull();
    }
    expect(mergeRuns('sla', FOLD_COLUMNS)).toEqual([['professional', 'business', 'enterprise']]);
  });

  it('tells "No time limit" with another container apart', () => {
    expect(mergeRuns('console', FOLD_COLUMNS)).toEqual([
      ['community', 'professionalFree'],
      ['business', 'enterprise'],
    ]);
  });
});

/** The parts of a row, its cells and its table that applySpans touches. */
function page(row: Row, columns: readonly ColumnId[], runs: RowRuns) {
  const root = { dataset: { lit: 'business' } as Record<string, string | undefined> };
  const cells = columns.map((col) => {
    const attributes: Record<string, string> = {};
    return {
      dataset: { col },
      attributes,
      setAttribute: (name: string, value: string) => {
        attributes[name] = value;
      },
      removeAttribute: (name: string) => {
        delete attributes[name];
      },
      toggleAttribute: (name: string, on: boolean) => {
        if (on) attributes[name] = '';
        else delete attributes[name];
      },
    };
  });
  const head = {
    querySelector: (selector: string) => ({ id: `plan-${/"(\w+)"/.exec(selector)?.[1]}` }),
  };
  const element = {
    dataset: { merge: JSON.stringify(runs) },
    matches: () => true,
    closest: (selector: string) => (selector === 'table' ? { querySelector: () => head } : root),
    querySelector: () => ({ id: `row-${row}` }),
    querySelectorAll: () => cells,
  };
  const state = () => Object.fromEntries(cells.map((c) => [c.dataset.col, { ...c.attributes }]));
  return { root, element: element as unknown as HTMLElement, state };
}
const phone = (matches: boolean) => vi.stubGlobal('matchMedia', () => ({ matches }));
const ROWS = TABLES.flatMap(({ rows, columns }) =>
  rows.flatMap((row) => {
    const runs = rowRuns(row, columns);
    return runs ? [{ row, columns, runs }] : [];
  })
);
/** What a view must draw, worked out from the runs alone. */
function drawn(row: Row, columns: readonly ColumnId[], runs: RowRuns, view: View) {
  const ids = { row: `row-${row}`, plan: (id: string) => `plan-${id}` };
  const only = { all: runs[view], you: [], teams: [] };
  return Object.fromEntries(columns.map((c) => [c, spanAttributes(only, c, ids, 'business')]));
}

/** Switches one after the other, in every order of three. */
const PAIRS = VIEWS.flatMap((a) => VIEWS.map((b) => [a, b]));
const SWITCHES: View[] = PAIRS.flatMap((pair) => VIEWS.flatMap((view) => [...pair, view]));

describe('drawing a view', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is right after every order of switches, and All plans is what the page is written with', () => {
    phone(false);
    for (const { row, columns, runs } of ROWS) {
      const { root, element, state } = page(row, columns, runs);
      const switchTo = (view: View) => {
        root.dataset.audience = view === 'all' ? undefined : view;
        applySpans(element);
        expect(state(), `${row} ${view}`).toEqual(drawn(row, columns, runs, view));
      };
      SWITCHES.forEach(switchTo);
    }
  });

  it('merges nothing on a phone, and merges again when the page widens', () => {
    for (const { row, columns, runs } of ROWS) {
      const { element, state } = page(row, columns, runs);
      phone(false);
      applySpans(element);
      const wide = state();
      phone(true);
      applySpans(element);
      expect(Object.values(state()), row).toEqual(columns.map(() => ({})));
      phone(false);
      applySpans(element);
      expect(state(), row).toEqual(wide);
    }
  });

  it('names the row and each plan covered, and marks the lit plan only once it is known', () => {
    phone(false);
    const runs = rowRuns('machines', MAIN_COLUMNS) as RowRuns;
    const { root, element, state } = page('machines', MAIN_COLUMNS, runs);
    applySpans(element);
    expect(state().professional).toMatchObject({
      colspan: '3',
      headers: 'row-machines plan-professional plan-business plan-enterprise',
      'data-lit-at': '1',
    });
    root.dataset.booting = '';
    applySpans(element);
    expect(state().professional).not.toHaveProperty('data-lit-at');
  });

  it('runs from its printed source, before the first paint', () => {
    const runs = rowRuns('users', MAIN_COLUMNS) as RowRuns;
    const { root, element, state } = page('users', MAIN_COLUMNS, runs);
    root.dataset.audience = 'teams';
    const { define, call } = sharedBoot('spans', applySpans);
    expect(define).not.toContain('</');
    // A row finds the function by its name on the window, where the table's first script put it.
    new Function('window', 'document', 'matchMedia', `${define};const { spans } = window;${call}`)(
      {},
      { currentScript: { parentElement: element } },
      () => ({ matches: false })
    );
    expect(state()).toEqual(drawn('users', MAIN_COLUMNS, runs, 'teams'));
  });
});

describe('the page', () => {
  const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
  const table = read('../PricingPlanTable.astro');

  it('applies the view inside each merged row of the table, at the end of the fold and after a switch', () => {
    const script = '<script is:inline set:html={SPANS.call} />';
    // Written once, in the script at the top of the table.
    expect(table.match(/SPANS\.define/g)).toHaveLength(1);
    expect(table.indexOf('SPANS.define')).toBeLessThan(table.indexOf(script));
    expect(table).toContain(`{runs && ${script}}\n          </tr>`);
    expect(table).toContain(`${script}\n      </table>`);
    expect(table).toMatch(/relink\(match\);\s*merge\(\);/);
    expect(table).toMatch(
      /phone\.addEventListener\('change', \(\) => \{\s*pick\(paired\(\)\);\s*merge\(\);/
    );
  });

  it('hides a covered cell on wide screens only, where the script and the styles share one phone width', () => {
    const css = read('../../../styles/pricing-page.css');
    expect(css).toMatch(/@media \(min-width: 48\.0625rem\) \{\s*\.pt td\[data-covered\] \{/);
    expect(applySpans.toString()).toContain('(max-width: 48rem)');
    expect(table).toContain("matchMedia('(max-width: 48rem)')");
  });
});
