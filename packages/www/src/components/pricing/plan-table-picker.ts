/**
 * The phone's two plans: two pickers over two columns, which also head the columns while the table scrolls under them.
 * So the pickers and the columns must never disagree. Whatever the page chooses (a size, a tab, a link) stands in the
 * table's own order; a visitor may choose any order, and then the cells themselves move, so what is read aloud and
 * tabbed through follows what is seen. Choosing the other picker's plan swaps the two: a plan never stands twice.
 *
 * Imports nothing: `pickerBoot` is printed into the page (size-it-boot.ts bootScript), the rest runs in the browser.
 */

/** The two plans, first and second column. */
export interface PlanPair {
  a: string;
  b: string;
}

/** Two plans in the table's order. */
export function inTableOrder(
  [a, b]: readonly [string, string],
  order: readonly string[]
): PlanPair {
  return order.indexOf(a) <= order.indexOf(b) ? { a, b } : { a: b, b: a };
}

/** The pair after a visitor chooses `plan` in one picker, and whether that swapped the two. */
export function pairAfter(
  pair: PlanPair,
  picker: 'a' | 'b',
  plan: string
): PlanPair & { isSwap: boolean } {
  const other = picker === 'a' ? 'b' : 'a';
  const isSwap = pair[other] === plan;
  return { ...pair, [other]: isSwap ? pair[picker] : pair[other], [picker]: plan, isSwap };
}

/** Every column in the order the cells stand in: the table's, with the first plan moved before the second on a phone. */
export function columnOrder(pair: PlanPair, order: readonly string[], isPhone: boolean): string[] {
  const from = order.indexOf(pair.a);
  const to = order.indexOf(pair.b);
  if (!isPhone || from <= to || to < 0) return [...order];
  const columns = order.filter((plan) => plan !== pair.a);
  columns.splice(to, 0, pair.a);
  return columns;
}

/** Moves the cells of both tables into an order; a row that already stands in it is left alone. */
export function orderCells(root: HTMLElement, columns: readonly string[]): void {
  const focused = document.activeElement;
  for (const row of root.querySelectorAll('tr')) {
    const cells = [...row.querySelectorAll<HTMLElement>(':scope > [data-col]')];
    const place = (cell: HTMLElement) => columns.indexOf(cell.dataset.col ?? '');
    const sorted = [...cells].sort((x, y) => place(x) - place(y));
    if (sorted.every((cell, i) => cell === cells[i])) continue;
    const end = cells[cells.length - 1].nextSibling;
    for (const cell of sorted) row.insertBefore(cell, end);
  }
  // A moved element loses the focus.
  if (
    focused instanceof HTMLElement &&
    root.contains(focused) &&
    focused !== document.activeElement
  ) {
    focused.focus({ preventScroll: true });
  }
}

/** The chosen name as the picker shows it: on up to two lines, which a select's own text cannot take. */
export function showPicked(select: HTMLSelectElement): void {
  const shown = select.parentElement?.querySelector('[data-pt-shown]');
  if (shown) shown.textContent = select.selectedOptions[0]?.text ?? '';
}

/** Before the table is painted: the opening's two plans in the table's order, in the pickers as in the columns. */
export function pickerBoot(picker: HTMLElement): void {
  const root = picker.closest<HTMLElement>('[data-pt]');
  if (!root) return;
  const selects = [...picker.querySelectorAll('select')];
  const order = [...selects[0].options].map((option) => option.value);
  const pair = [String(root.dataset.a), String(root.dataset.b)];
  pair.sort((x, y) => order.indexOf(x) - order.indexOf(y));
  root.dataset.a = pair[0];
  root.dataset.b = pair[1];
  selects.forEach((select, i) => {
    select.value = pair[i];
    const shown = select.parentElement?.querySelector('[data-pt-shown]');
    if (shown) shown.textContent = select.selectedOptions[0].text;
  });
}
