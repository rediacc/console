/**
 * The behaviour of every info tip (components/InfoTip.astro): one set of listeners on the document for all of them.
 *
 * A tip opens when the mouse is over its icon, when the icon takes focus and when it is tapped or pressed. It closes with
 * Escape, with a press anywhere else, and when focus or the mouse leaves both the icon and the text. The text is a manual
 * popover, so it is drawn above the page: no table edge cuts it off and no sticky header covers it. Without this script,
 * or in a browser without popovers, styles/info-tip.css shows the text while the icon is hovered or focused.
 */

export interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const GAP = 8;
const EDGE = 8;
/** How long the mouse may take to cross from the icon to the text. */
const LEAVE_MS = 250;
/** A tap or a screen reader focuses the icon and then clicks it: that click belongs to the opening, not to a closing. */
const SAME_PRESS_MS = 500;

/**
 * Where the text goes: above everything it must keep clear (the icon and the control it explains), below them when there
 * is no room above, and on the roomier side, held inside the viewport, when neither has room.
 */
export function placeTip(
  icon: Box,
  control: Box | null,
  tip: { width: number; height: number },
  view: { width: number; height: number }
): { left: number; top: number } {
  const clearTop = Math.min(icon.top, control?.top ?? icon.top);
  const clearBottom = Math.max(icon.bottom, control?.bottom ?? icon.bottom);
  const above = clearTop - GAP - tip.height;
  const below = clearBottom + GAP;
  const fitsBelow = below + tip.height <= view.height - EDGE;
  const roomierAbove = clearTop > view.height - clearBottom;
  const top = above >= EDGE || (!fitsBelow && roomierAbove) ? above : below;
  const clamp = (value: number, size: number, limit: number) =>
    Math.max(EDGE, Math.min(value, limit - EDGE - size));
  return {
    left: clamp((icon.left + icon.right) / 2 - tip.width / 2, tip.width, view.width),
    top: clamp(top, tip.height, view.height),
  };
}

const tipOf = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>('[data-info-tip]') : null;
const iconOf = (tip: HTMLElement) => tip.querySelector('button')!;
const textOf = (tip: HTMLElement) => tip.querySelector<HTMLElement>('[role="tooltip"]')!;

let installed = false;

export function installInfoTips(): void {
  if (installed || typeof HTMLElement.prototype.showPopover !== 'function') return;
  installed = true;

  let open: HTMLElement | null = null;
  let openedAt = 0;
  let leaving = 0;

  function place(): void {
    if (!open) return;
    const icon = iconOf(open).getBoundingClientRect();
    const control = document.getElementById(open.dataset.infoTip ?? '')?.getBoundingClientRect();
    const text = textOf(open);
    const view = document.documentElement;
    const { left, top } = placeTip(
      icon,
      control ?? null,
      { width: text.offsetWidth, height: text.offsetHeight },
      { width: view.clientWidth, height: view.clientHeight }
    );
    text.style.left = `${left}px`;
    text.style.top = `${top}px`;
  }

  function close(): void {
    clearTimeout(leaving);
    if (!open) return;
    const text = textOf(open);
    open = null;
    if (text.matches(':popover-open')) text.hidePopover();
  }

  function show(tip: HTMLElement): void {
    clearTimeout(leaving);
    if (open === tip) return;
    close();
    open = tip;
    openedAt = performance.now();
    const text = textOf(tip);
    // The attribute is what hands the text from the stylesheet's rules to this script.
    text.setAttribute('popover', 'manual');
    text.showPopover();
    place();
  }

  document.addEventListener('pointerover', (event) => {
    const tip = tipOf(event.target);
    if (tip && event.pointerType !== 'touch') show(tip);
  });
  document.addEventListener('pointerout', (event) => {
    if (!open || event.pointerType === 'touch' || tipOf(event.target) !== open) return;
    if (tipOf(event.relatedTarget) === open || open.contains(document.activeElement)) return;
    clearTimeout(leaving);
    leaving = window.setTimeout(close, LEAVE_MS);
  });
  document.addEventListener('focusin', (event) => {
    const tip = tipOf(event.target);
    if (tip) show(tip);
  });
  document.addEventListener('focusout', (event) => {
    // Focus that goes to no element is a press; the pointerdown below decides about those, and a hovered tip stays.
    if (!open || tipOf(event.target) !== open || tipOf(event.relatedTarget) === open) return;
    if (!open.matches(':hover')) close();
  });
  document.addEventListener('pointerdown', (event) => {
    if (tipOf(event.target) !== open) close();
  });
  document.addEventListener('click', (event) => {
    const tip = tipOf(event.target);
    if (!tip || !iconOf(tip).contains(event.target as Node)) return;
    const mouse = (event as PointerEvent).pointerType === 'mouse';
    if (open === tip && !mouse && performance.now() - openedAt > SAME_PRESS_MS) close();
    else show(tip);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  window.addEventListener('scroll', place, { capture: true, passive: true });
  window.addEventListener('resize', place);

  // Take over every tip at once, so none is left to the stylesheet; one focused before this ran stays open.
  for (const text of document.querySelectorAll('[data-info-tip] [role="tooltip"]')) {
    text.setAttribute('popover', 'manual');
  }
  const focused = tipOf(document.activeElement);
  if (focused) show(focused);
}
