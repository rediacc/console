/**
 * The phone's two pickers and the two columns under them (plan-table-picker.ts): they name the same plans in the same
 * order after every size, tab, link and choice of a visitor, and no plan stands in both.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FOLD_COLUMNS, MAIN_COLUMNS } from '../plan-table';
import {
  columnOrder,
  inTableOrder,
  orderCells,
  type PlanPair,
  pairAfter,
  pickerBoot,
} from '../plan-table-picker';
import { AUDIENCE_COLUMNS, AUDIENCE_FOLD_COLUMNS, AUDIENCE_PAIR, pairFor } from '../size-it';
import { BOOT_CONFIG, bootScript } from '../size-it-boot';

const ORDER: readonly string[] = FOLD_COLUMNS;
const PAIRS: PlanPair[] = ORDER.flatMap((a) => ORDER.filter((b) => b !== a).map((b) => ({ a, b })));
/** The two plans of a pair as the columns stand. */
const seen = (pair: PlanPair) =>
  columnOrder(pair, ORDER, true).filter((plan) => plan === pair.a || plan === pair.b);
const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

describe('the pickers name the columns in their order', () => {
  it('for every pair a visitor can choose', () => {
    expect(PAIRS).toHaveLength(30);
    for (const pair of PAIRS) {
      expect(seen(pair)).toEqual([pair.a, pair.b]);
      expect(new Set(columnOrder(pair, ORDER, true))).toEqual(new Set(ORDER));
      // Wide screens show every column in the table's order whatever was picked on a phone.
      expect(columnOrder(pair, ORDER, false)).toEqual(ORDER);
    }
  });

  it("in the table's own order for every size and tab: Free account before Professional", () => {
    const { you, teams } = AUDIENCE_COLUMNS;
    for (const columns of [you, teams, MAIN_COLUMNS as readonly string[]]) {
      for (const plan of columns) {
        const pair = inTableOrder(pairFor(plan, columns), ORDER);
        expect(columnOrder(pair, ORDER, true)).toEqual(ORDER);
        expect(seen(pair)).toEqual([pair.a, pair.b]);
      }
    }
    expect(inTableOrder(pairFor('professional', you), ORDER)).toEqual({
      a: 'community',
      b: 'professional',
    });
    for (const pair of Object.values(AUDIENCE_PAIR)) {
      expect(Object.values(inTableOrder(pair, ORDER))).toEqual(pair);
    }
  });
});

describe('choosing a plan', () => {
  const PICKED = PAIRS.flatMap((pair) => ORDER.map((plan) => ({ pair, plan })));
  const CHOICES = [
    ...PICKED.map((choice) => ({ ...choice, picker: 'a' as const })),
    ...PICKED.map((choice) => ({ ...choice, picker: 'b' as const })),
  ];

  it('swaps the two when it is the other one, and never leaves a plan twice', () => {
    for (const { pair, picker, plan } of CHOICES) {
      const after = pairAfter(pair, picker, plan);
      const isOther = pair[picker === 'a' ? 'b' : 'a'] === plan;
      expect(after[picker]).toBe(plan);
      expect(after.a).not.toBe(after.b);
      expect(after.isSwap).toBe(isOther);
      if (isOther) expect(after).toMatchObject({ a: pair.b, b: pair.a });
    }
  });

  it('keeps to the plans of the view', () => {
    for (const shown of Object.values(AUDIENCE_FOLD_COLUMNS)) {
      const { a, b } = pairAfter({ a: shown[0], b: shown[1] }, 'a', shown[1]);
      expect([shown.includes(a), shown.includes(b)]).toEqual([true, true]);
    }
  });
});

describe('the cells', () => {
  it('move with the order and back, and a row in order is not touched', () => {
    const script = { col: 'script' };
    const row: { dataset?: { col: string }; nextSibling?: unknown }[] = [];
    let moves = 0;
    const cell = (col: string) => ({
      dataset: { col },
      get nextSibling() {
        return row[row.indexOf(this) + 1] ?? null;
      },
    });
    row.push(...ORDER.map(cell), script as never);
    const root = {
      contains: () => false,
      querySelectorAll: () => [
        {
          querySelectorAll: () => row.filter((node) => node.dataset),
          insertBefore: (node: (typeof row)[number], end: (typeof row)[number]) => {
            moves += 1;
            row.splice(row.indexOf(node), 1);
            row.splice(row.indexOf(end), 0, node);
          },
        },
      ],
    } as unknown as HTMLElement;
    Object.assign(globalThis, { document: { activeElement: null }, HTMLElement: class {} });
    const order = () => row.filter((node) => node.dataset).map((node) => node.dataset?.col);
    for (const pair of PAIRS) {
      const columns = columnOrder(pair, ORDER, true);
      orderCells(root, columns);
      expect(order()).toEqual(columns);
      expect(row.at(-1)).toBe(script);
    }
    orderCells(root, ORDER);
    expect(order()).toEqual(ORDER);
    moves = 0;
    orderCells(root, ORDER);
    expect(moves).toBe(0);
  });
});

describe('before the first paint', () => {
  it('the pickers and the columns open alike, in every view and for every plan', () => {
    const pairs = Object.values(BOOT_CONFIG.pairs).flatMap((view) => Object.values(view));
    expect(pairs.length).toBeGreaterThan(8);
    for (const [a, b] of pairs) {
      const root = { dataset: { a, b } };
      const select = () => ({
        options: ORDER.map((value) => ({ value })),
        value: '',
        shown: { textContent: '' },
        get selectedOptions() {
          return [{ text: `name of ${this.value}` }];
        },
        get parentElement() {
          return { querySelector: () => this.shown };
        },
      });
      const selects = [select(), select()];
      const picker = { closest: () => root, querySelectorAll: () => selects };
      new Function('document', bootScript(pickerBoot))({
        currentScript: { parentElement: picker },
      });
      expect(root.dataset).toEqual(inTableOrder([a, b], ORDER));
      expect(selects.map(({ value }) => value)).toEqual([root.dataset.a, root.dataset.b]);
      expect(selects.map(({ shown }) => shown.textContent)).toEqual([
        `name of ${root.dataset.a}`,
        `name of ${root.dataset.b}`,
      ]);
    }
  });
});

describe('the page', () => {
  const table = read('../PricingPlanTable.astro');

  it('sets the two plans in one place, and says a swap aloud', () => {
    expect(table.match(/root\.dataset\.[ab] = /g)).toHaveLength(2);
    expect(table).toContain('orderCells(root, columnOrder(pair, allPicker, phone.matches));');
    expect(table).toMatch(/role="status" data-pt-swapped/);
    expect(table).toMatch(/<script is:inline set:html=\{bootScript\(pickerBoot\)\} \/>\s*<\/div>/);
  });

  it('pins the pickers over both tables, open comparison or not', () => {
    const css = read('../../../styles/pricing-page.css');
    expect(css).toMatch(/\.pt-picker-fields \{\s*position: sticky;/);
    expect(css).not.toContain(':has(.pt-fold[open])');
  });
});
