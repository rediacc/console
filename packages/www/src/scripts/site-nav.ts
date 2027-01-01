/**
 * The header's behaviour (SiteNav.astro). Vanilla and small on purpose: the header loads on every page, and its
 * markup is already complete server-side, so this only toggles attributes.
 *
 * Desktop (64rem and up): each top-level button discloses its panel (aria-expanded, `hidden`). Click or Enter
 * toggles; a mouse resting on a trigger opens it after HOVER_OPEN_MS and leaving closes a hover-opened panel after
 * HOVER_CLOSE_MS, with a diagonal-safe path into the open panel; Escape closes and returns focus; arrow keys move
 * through a panel's links.
 *
 * Mobile: the hamburger opens the drawer, a row opens its panel as a sub-screen (focus moves to the sub-screen's
 * title, so it is announced), Back returns, Escape steps back one level. Tab stays inside the open drawer.
 *
 * "Get started" is a real link to /<lang>/get-started (no-JS and deep links); with this script it opens the small
 * chooser instead.
 */
import {
  arrowTarget,
  COLLAPSE_AT_PX,
  clickAction,
  HOVER_CLOSE_MS,
  HOVER_OPEN_MS,
  headingIntoPanel,
  type OpenedBy,
  type Point,
} from './site-nav-logic';

const DESKTOP_QUERY = '(min-width: 64rem)';
const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface Entry {
  id: string;
  item: HTMLElement;
  trigger: HTMLButtonElement;
  panel: HTMLElement;
}

const isVisible = (el: HTMLElement) => el.getClientRects().length > 0;

function focusablesIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isVisible);
}

function moveFocus(event: KeyboardEvent, links: HTMLElement[]) {
  const rtl = document.documentElement.dir === 'rtl';
  const target = arrowTarget(
    event.key,
    links.indexOf(document.activeElement as HTMLElement),
    links.length,
    rtl
  );
  if (target === null) return;
  event.preventDefault();
  links[target]?.focus();
}

/** What a drilled sub-screen covers: the drawer's other blocks, the other rows, and its own row's trigger. */
function coveredBy(drawerBody: HTMLElement, entry: Entry): HTMLElement[] {
  const blocks = (Array.from(drawerBody.children) as HTMLElement[]).filter(
    (child) => !child.contains(entry.item)
  );
  const rows = (Array.from(entry.item.parentElement?.children ?? []) as HTMLElement[]).filter(
    (row) => row !== entry.item
  );
  return [...blocks, ...rows, entry.trigger];
}

/** Keeps Tab inside `root`: past the last control it wraps to the first, and the reverse. */
function wrapTab(event: KeyboardEvent, root: HTMLElement) {
  const focusables = focusablesIn(root);
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const edge = event.shiftKey ? first : last;
  if (document.activeElement !== edge) return;
  event.preventDefault();
  (event.shiftKey ? last : first)?.focus();
}

function openSearch() {
  const eventName =
    (window as { SEARCH_HOTKEY_EVENT?: string }).SEARCH_HOTKEY_EVENT ?? 'search:open';
  document.dispatchEvent(new CustomEvent(eventName));
}

/**
 * A narrow panel sits under its own trigger: its start edge lines up with the trigger's (the end edge in RTL),
 * clamped inside the nav container. A popover-free absolute box cannot learn where its trigger is from CSS alone.
 * The wide solutions panel spans the container and is left to the stylesheet.
 */
function placeUnderTrigger(entry: Entry) {
  const { panel, trigger } = entry;
  if (!panel.classList.contains('nav-panel--columns')) return;
  const container = panel.offsetParent as HTMLElement | null;
  if (!container) return;
  const box = container.getBoundingClientRect();
  const button = trigger.getBoundingClientRect();
  const gutter = 16;
  const width = panel.offsetWidth;
  const rtl = document.documentElement.dir === 'rtl';
  const wanted = rtl ? button.right - box.left - width : button.left - box.left;
  const left = Math.min(Math.max(gutter, wanted), Math.max(gutter, box.width - width - gutter));
  panel.style.left = `${Math.round(left)}px`;
}

export function initSiteNav() {
  const nav = document.querySelector<HTMLElement>('[data-site-nav]');
  if (!nav || nav.dataset.ready) return;
  nav.dataset.ready = 'true';

  const desktop = window.matchMedia(DESKTOP_QUERY);
  const drawer = nav.querySelector<HTMLElement>('[data-nav-drawer]');
  const drawerBody = nav.querySelector<HTMLElement>('[data-nav-drawer-body]');
  const hamburger = nav.querySelector<HTMLButtonElement>('[data-nav-hamburger]');
  const chooserTrigger = nav.querySelector<HTMLAnchorElement>('[data-nav-chooser-trigger]');
  const chooser = nav.querySelector<HTMLElement>('[data-nav-chooser]');

  const entries: Entry[] = Array.from(
    nav.querySelectorAll<HTMLButtonElement>('[data-nav-trigger]')
  ).flatMap((trigger) => {
    const id = trigger.dataset.navTrigger ?? '';
    const panel = nav.querySelector<HTMLElement>(`[data-nav-panel="${id}"]`);
    const item = trigger.closest<HTMLElement>('.nav-item');
    return panel && item ? [{ id, item, trigger, panel }] : [];
  });

  let open: Entry | null = null;
  let openedBy: OpenedBy | null = null;
  let openTimer = 0;
  let closeTimer = 0;
  let prevPoint: Point = { x: 0, y: 0 };
  let lastPoint: Point = { x: 0, y: 0 };

  const clearTimers = () => {
    window.clearTimeout(openTimer);
    window.clearTimeout(closeTimer);
  };

  // While a sub-screen covers the drawer's root, the root's rows are still in the DOM behind it: inert keeps Tab and
  // the accessibility tree on the sub-screen.
  let inerted: HTMLElement[] = [];
  function setRootInert(except: Entry | null) {
    for (const el of inerted) el.inert = false;
    inerted = except && drawerBody ? coveredBy(drawerBody, except) : [];
    for (const el of inerted) el.inert = true;
  }

  function closePanel(entry: Entry, focusTrigger = false) {
    entry.trigger.setAttribute('aria-expanded', 'false');
    entry.panel.hidden = true;
    if (open === entry) {
      open = null;
      openedBy = null;
    }
    drawerBody?.removeAttribute('data-drilled');
    setRootInert(null);
    if (focusTrigger) entry.trigger.focus();
  }

  function openPanel(entry: Entry, by: OpenedBy) {
    clearTimers();
    if (open && open !== entry) closePanel(open);
    closeChooser();
    open = entry;
    openedBy = by;
    entry.trigger.setAttribute('aria-expanded', 'true');
    entry.panel.hidden = false;
    if (desktop.matches) placeUnderTrigger(entry);
    if (!desktop.matches && drawerBody) {
      // A sub-screen: it covers the root list, scrolled to its top, and takes focus so it is announced.
      drawerBody.setAttribute('data-drilled', '');
      drawerBody.scrollTop = 0;
      setRootInert(entry);
      entry.panel.querySelector<HTMLElement>('[data-nav-panel-title]')?.focus();
    }
  }

  // ---- The "Get started" chooser: a disclosure on a link that still works as a link without this script.
  function closeChooser(focusTrigger = false) {
    if (!chooser || chooser.hidden) return;
    chooser.hidden = true;
    chooserTrigger?.setAttribute('aria-expanded', 'false');
    if (focusTrigger) chooserTrigger?.focus();
  }

  function toggleChooser() {
    if (!chooser || !chooserTrigger) return;
    if (!chooser.hidden) {
      closeChooser();
      return;
    }
    if (open) closePanel(open);
    chooser.hidden = false;
    chooserTrigger.setAttribute('aria-expanded', 'true');
  }

  if (chooserTrigger && chooser) {
    chooserTrigger.setAttribute('role', 'button');
    chooserTrigger.setAttribute('aria-expanded', 'false');
    chooserTrigger.addEventListener('click', (event) => {
      event.preventDefault();
      toggleChooser();
    });
    chooserTrigger.addEventListener('keydown', (event) => {
      if (event.key === ' ') {
        event.preventDefault();
        toggleChooser();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (chooser.hidden) toggleChooser();
        chooser.querySelector<HTMLElement>('[data-nav-item]')?.focus();
      }
    });
    chooser.addEventListener('keydown', (event) => {
      moveFocus(event, Array.from(chooser.querySelectorAll<HTMLElement>('[data-nav-item]')));
    });
  }

  // ---- The drawer (below 64rem).
  const drawerOpen = () => drawer?.hasAttribute('data-open') ?? false;

  function setDrawer(next: boolean, focusHamburger = false) {
    if (!drawer || !hamburger) return;
    if (open) closePanel(open);
    closeChooser();
    drawer.toggleAttribute('data-open', next);
    hamburger.setAttribute('aria-expanded', String(next));
    document.documentElement.toggleAttribute('data-nav-drawer-open', next);
    if (next) focusDrawer(drawer);
    else if (focusHamburger) hamburger.focus();
  }

  function focusDrawer(box: HTMLElement) {
    if (drawerBody) drawerBody.scrollTop = 0;
    focusablesIn(box)[0]?.focus();
  }

  hamburger?.addEventListener('click', () => setDrawer(!drawerOpen()));

  for (const back of nav.querySelectorAll<HTMLButtonElement>('[data-nav-back]')) {
    back.addEventListener('click', () => {
      if (open) closePanel(open, true);
    });
  }

  for (const button of nav.querySelectorAll<HTMLElement>('[data-nav-search]')) {
    button.addEventListener('click', () => {
      if (drawerOpen()) setDrawer(false);
      if (open) closePanel(open);
      openSearch();
    });
  }

  // ---- Triggers and panels.
  for (const entry of entries) {
    entry.trigger.addEventListener('click', () => {
      const action = clickAction(open === entry, open === entry ? openedBy : null);
      if (action === 'open') openPanel(entry, 'click');
      else if (action === 'pin') {
        clearTimers();
        openedBy = 'click';
      } else closePanel(entry);
    });

    entry.trigger.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowDown' || !desktop.matches) return;
      event.preventDefault();
      if (open !== entry) openPanel(entry, 'key');
      entry.panel.querySelector<HTMLElement>('[data-nav-item]')?.focus();
    });

    entry.panel.addEventListener('keydown', (event) => {
      if (!desktop.matches) return;
      moveFocus(event, Array.from(entry.panel.querySelectorAll<HTMLElement>('[data-nav-item]')));
    });

    // Keyboard focus leaving an item (trigger and panel) closes its panel on desktop.
    entry.item.addEventListener('focusout', (event) => {
      if (!desktop.matches || open !== entry || openedBy === 'hover') return;
      const next = event.relatedTarget as Node | null;
      if (next && !entry.item.contains(next)) closePanel(entry);
    });

    // Hover intent, for a mouse only: touch and pen keep click-to-open.
    entry.item.addEventListener('pointerenter', (event) => {
      if (event.pointerType !== 'mouse' || !desktop.matches) return;
      window.clearTimeout(closeTimer);
      if (open === entry) return;
      window.clearTimeout(openTimer);
      const attempt = () => {
        const current = open;
        if (current && current !== entry) {
          const rect = current.panel.getBoundingClientRect();
          if (headingIntoPanel(prevPoint, lastPoint, rect)) {
            openTimer = window.setTimeout(attempt, HOVER_OPEN_MS);
            return;
          }
        }
        openPanel(entry, 'hover');
      };
      openTimer = window.setTimeout(attempt, HOVER_OPEN_MS);
    });

    entry.item.addEventListener('pointerleave', (event) => {
      if (event.pointerType !== 'mouse' || !desktop.matches) return;
      window.clearTimeout(openTimer);
      if (open === entry && openedBy === 'hover') {
        closeTimer = window.setTimeout(() => {
          if (open === entry && openedBy === 'hover') closePanel(entry);
        }, HOVER_CLOSE_MS);
      }
    });
  }

  document.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse') return;
      prevPoint = lastPoint;
      lastPoint = { x: event.clientX, y: event.clientY };
    },
    { passive: true }
  );

  // Click outside the header closes whatever it has open (the drawer has its own close control).
  document.addEventListener('pointerdown', (event) => {
    const target = event.target as Node;
    if (chooser && !chooser.hidden && !chooser.parentElement?.contains(target)) closeChooser();
    if (desktop.matches && open && !open.item.contains(target)) closePanel(open);
  });

  /** Escape steps back one level: the chooser, then a panel, then the drawer. False when nothing was open. */
  function escapeOne(): boolean {
    if (chooser && !chooser.hidden) closeChooser(true);
    else if (open) closePanel(open, true);
    else if (drawerOpen()) setDrawer(false, true);
    else return false;
    return true;
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (escapeOne()) event.preventDefault();
    } else if (event.key === 'Tab' && drawerOpen()) {
      // Tab stays inside the header while the drawer covers the page.
      wrapTab(event, nav);
    }
  });

  // Crossing the breakpoint resets everything: a drawer state means nothing to the bar and the reverse.
  desktop.addEventListener('change', () => {
    clearTimers();
    if (open) closePanel(open);
    closeChooser();
    if (drawerOpen()) setDrawer(false);
  });

  // ---- The condensed bar: ONE scroll listener, one frame per scroll burst.
  let frame = 0;
  const body = document.body;
  const updateCollapsed = () => {
    frame = 0;
    const collapsed = window.scrollY >= COLLAPSE_AT_PX;
    if (collapsed !== body.hasAttribute('data-nav-collapsed')) {
      body.toggleAttribute('data-nav-collapsed', collapsed);
    }
  };
  window.addEventListener(
    'scroll',
    () => {
      if (!frame) frame = window.requestAnimationFrame(updateCollapsed);
    },
    { passive: true }
  );
  updateCollapsed();
}
