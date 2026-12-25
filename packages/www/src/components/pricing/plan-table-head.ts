/**
 * The plan table's pinned header. The plan names always stay in view over the rows; the prices and the buttons stay with
 * them only where the screen is tall enough, else they scroll away. How tall they are depends on the language, the width
 * and the view, so it is measured, not a screen height written down. Only what is pinned changes with the answer, never a
 * size, so nothing jumps.
 */

/** The most of the screen's height the site header and the pinned plan header may take together. */
export const MAX_PINNED_SHARE = 0.45;

/** Whether the prices and buttons may stay pinned under the names. */
export const fitsPinned = (siteHeader: number, planHeader: number, screen: number): boolean =>
  siteHeader + planHeader <= screen * MAX_PINNED_SHARE;

/** Keeps `data-head` ("full" or "names") and the names' height right on the table's root. */
export function keepHead(root: HTMLElement): void {
  const names = root.querySelector<HTMLElement>('.pt-names');
  const prices = root.querySelector<HTMLElement>('.pt-prices');
  if (!names || !prices) return;
  const heightOf = (element: Element | null) => element?.getBoundingClientRect().height ?? 0;
  const measure = () => {
    // Where it ends, not how tall it is: the language question or a notice may stand above it.
    const header = document.querySelector('#navigation, .nav')?.getBoundingClientRect().bottom ?? 0;
    const own = heightOf(names);
    root.style.setProperty('--pt-names', `${own}px`);
    const isFull = fitsPinned(header, own + heightOf(prices), window.innerHeight);
    root.dataset.head = isFull ? 'full' : 'names';
  };
  measure();
  // A tab, a language's font or a new width rewraps the rows; only a resize changes the screen's height.
  const observer = new ResizeObserver(measure);
  observer.observe(names);
  observer.observe(prices);
  window.addEventListener('resize', measure);
}
