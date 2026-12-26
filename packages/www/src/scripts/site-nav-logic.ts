/**
 * The header's decisions, kept free of the DOM so they can be tested in node: hover timing, the diagonal-safe
 * hover path, arrow-key targets and the signed-in hint. scripts/site-nav.ts wires them to the page.
 */

/** Hover intent: a panel opens after the pointer rests this long on its trigger... */
export const HOVER_OPEN_MS = 150;
/** ...and a hover-opened panel closes this long after the pointer leaves both trigger and panel. */
export const HOVER_CLOSE_MS = 300;
/** The bar condenses once the page has scrolled this far. */
export const COLLAPSE_AT_PX = 80;

export interface Point {
  x: number;
  y: number;
}

export interface PanelEdge {
  left: number;
  right: number;
  top: number;
}

/**
 * Whether a pointer moving from `prev` to `cur` is on its way into the open panel: moving down, and its line of
 * travel crosses the panel's top edge between its left and right ends (with `slack` px either side). A pointer
 * already at or below the edge counts as arrived.
 *
 * This is what keeps a diagonal path from one trigger to its panel from opening a neighbouring trigger it brushes
 * on the way: while the pointer heads for the open panel, a switch waits.
 */
export function headingIntoPanel(prev: Point, cur: Point, edge: PanelEdge, slack = 24): boolean {
  if (cur.y >= edge.top) return cur.x >= edge.left - slack && cur.x <= edge.right + slack;
  const dy = cur.y - prev.y;
  if (dy <= 0) return false;
  const dx = cur.x - prev.x;
  const xAtEdge = cur.x + (dx * (edge.top - cur.y)) / dy;
  return xAtEdge >= edge.left - slack && xAtEdge <= edge.right + slack;
}

/**
 * Where an arrow key sends focus among `count` panel links from `current` (-1 when none has focus): an index, or
 * null for a key the panel ignores. Down and Right move on, Up and Left move back (mirrored in RTL), both wrap;
 * Home and End jump to the ends.
 */
export function arrowTarget(
  key: string,
  current: number,
  count: number,
  rtl = false
): number | null {
  if (count === 0) return null;
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
  const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
  switch (key) {
    case 'ArrowDown':
    case forward:
      return current < count - 1 ? current + 1 : 0;
    case 'ArrowUp':
    case backward:
      return current > 0 ? current - 1 : count - 1;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/**
 * Whether the portal's hint cookie is present with the value `1`. Presence only: the cookie carries no identity and
 * authorises nothing, it only picks which pre-rendered header buttons show. BaseLayout's head script runs the same
 * test inline before first paint; this copy is the tested statement of it.
 */
export function hasSignedInHint(cookie: string, name: string): boolean {
  return cookie.split(';').some((part) => part.trim() === `${name}=1`);
}

/** How a panel came to be open: a hover-opened one closes when the pointer leaves, a clicked one stays. */
export type OpenedBy = 'hover' | 'click' | 'key';

/**
 * What a click on a trigger does. A panel the pointer opened by hovering is PINNED by the click rather than closed:
 * the hover timer and the click land within a moment of each other, and closing there was the hover-then-click bug
 * the old menu had already paid for once.
 */
export function clickAction(isOpen: boolean, openedBy: OpenedBy | null): 'open' | 'pin' | 'close' {
  if (!isOpen) return 'open';
  return openedBy === 'hover' ? 'pin' : 'close';
}
