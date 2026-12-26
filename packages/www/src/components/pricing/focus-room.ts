/**
 * Keeps a focused control clear of what is pinned over the pricing page (WCAG 2.4.11): the site header and the phone's
 * bar, and inside the plan table and its fold the sticky plan names or the phone's picker. Their heights change with the
 * language, the width and the words in them, so they are read from the page, never written down.
 *
 * Two parts, because one is not enough. The bar's height is handed to the stylesheet as scroll-padding, which places
 * what the browser scrolls to (a link's target, a control off the screen). But a browser leaves a focused control where
 * it is when it is already on the screen, though it be under the bar, and knows nothing of a sticky row; so a control
 * focused by the keyboard is then moved the rest of the way here.
 */

/** The space left between a focused control and what is pinned beside it. */
const GAP = 8;

const isPinned = (element: Element) => {
  const { position, display } = getComputedStyle(element);
  return display !== 'none' && ['sticky', 'fixed'].includes(position);
};

/**
 * The bar's height, shown or not: moving to a control below can scroll the result away and so bring the bar up, over
 * that very control, so its room counts before it shows. 0 where the bar never shows.
 */
function barHeight(bar: HTMLElement | null): number {
  if (!bar) return 0;
  const { hidden } = bar;
  bar.hidden = false;
  const height = isPinned(bar) ? Math.ceil(bar.getBoundingClientRect().height) : 0;
  bar.hidden = hidden;
  return height;
}

/** Whether a pinned part carries the control itself, or stands beside it in the same pinned table row: neither covers it. */
export const standsWith = (part: Element, control: Element): boolean =>
  part.contains(control) || part.closest('tr')?.contains(control) === true;

export interface Span {
  top: number;
  bottom: number;
}

/**
 * How far to scroll so a control clears what covers it: up past the lowest pinned row that overlaps it, down past the
 * bar, 0 when it is clear. The top wins for a control too tall for the room between them.
 */
export function clearance(control: Span, pinned: readonly Span[], bottom: number): number {
  const covering = pinned.filter((row) => row.top < control.bottom && row.bottom > control.top);
  if (covering.length > 0) {
    return control.top - Math.max(...covering.map((row) => row.bottom)) - GAP;
  }
  return Math.max(0, control.bottom - bottom + GAP);
}

export function keepFocusRoom(bar: HTMLElement | null, table: HTMLElement | null): void {
  let room = 0;
  const measure = () => {
    room = barHeight(bar);
    document.documentElement.style.setProperty('--si-dock-height', `${room}px`);
  };
  measure();
  if (bar) new ResizeObserver(measure).observe(bar);
  window.addEventListener('resize', measure);
  // Another size changes the bar's words while it is hidden, when it reports no size of its own.
  document.addEventListener('size-it:match', measure);

  document.addEventListener('focusin', (event) => {
    const control = event.target as HTMLElement;
    if (bar?.contains(control) || !control.matches(':focus-visible')) return;
    const header = document.querySelector('#navigation, .nav');
    const rows = [
      header,
      ...(table?.contains(control)
        ? table.querySelectorAll('th, .pt-prices > td, .pt-picker-fields')
        : []),
    ];
    const pinned = rows.filter((row) => row !== null && !standsWith(row, control) && isPinned(row));
    // Scrolling up can bring a row over the control that was not over it before (the last row of a table pushes its
    // sticky names out of the way), so it is looked at again.
    for (let step = 0; step < 3; step++) {
      const boxes = pinned.map((row) => (row as Element).getBoundingClientRect());
      const by = clearance(control.getBoundingClientRect(), boxes, window.innerHeight - room);
      if (by === 0) return;
      window.scrollBy({ top: by, behavior: 'instant' });
    }
  });
}
