/**
 * The click logic of the constellation's chat player (SolutionConstellation.astro, the home page's `full`
 * mount): a plain primary click on a solution node plays that solution's sample chat instead of navigating.
 * The DOM and the player are behind `env`, so the logic is testable without a browser (the fullscreen.ts
 * pattern).
 *
 * - The nodes stay real links: a click with a modifier key, a middle click, or a click the page already handled
 *   navigates as before, and so does every visit without JS.
 * - The first play loads the player and the chat lazily (`env.load`, a dynamic import), so the page's first JS
 *   does not carry them. A load that fails navigates to the node's page instead.
 * - Clicking another node switches the chat; clicking the open node again closes it (the accordion's toggle
 *   below 1200px, the same at every width). Escape or the close button closes it and returns focus to the node
 *   that opened it.
 * - Where the player sits follows the layout (`env.place`): beside the constellation at >= 1200px, inline under
 *   the node's list item below it. A resize across the breakpoint while open moves it (`relayout`).
 */

/** What a click carries that decides between playing and navigating. */
export interface ClickLike {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
}

/** A plain primary click: the left button, no modifier key, not already handled. */
export function isPlainPrimaryClick(ev: ClickLike): boolean {
  return (
    ev.button === 0 &&
    !ev.metaKey &&
    !ev.ctrlKey &&
    !ev.shiftKey &&
    !ev.altKey &&
    !ev.defaultPrevented
  );
}

/** The solution a node opens, read from its link. */
export interface PlayerTarget {
  slug: string;
  label: string;
  href: string;
}

/** The loaded player: shows a solution's chat, or nothing. */
export interface PlayerHandle {
  show: (target: PlayerTarget) => void;
  hide: () => void;
}

export interface PlayerEnv {
  /** The constellation layout is active (>= 1200px with the geometry on). */
  wide: () => boolean;
  /** Loads the player once (dynamic import of the island and its data). */
  load: () => Promise<PlayerHandle>;
  /** Puts the player's slot beside the stage (wide) or under the node's item, and shows it; null hides it. */
  place: (slug: string | null, wide: boolean) => void;
  /** Marks the node whose chat plays (aria-expanded), or none. */
  markActive: (slug: string | null) => void;
  /** Moves focus into the player (its heading), or back to a node. */
  focusPlayer: () => void;
  focusNode: (slug: string) => void;
  /** Navigates to a node's page (the fallback when the player cannot load). */
  navigate: (href: string) => void;
}

export interface ConstellationPlayer {
  /** A plain primary click on a node: returns true when the player took it (the caller prevents navigation). */
  click: (target: PlayerTarget) => boolean;
  close: () => void;
  /** The layout crossed the breakpoint: the open player moves with it. */
  relayout: () => void;
  /** The slug whose chat is open, if any. */
  openSlug: () => string | null;
}

export function createConstellationPlayer(env: PlayerEnv): ConstellationPlayer {
  let open: PlayerTarget | null = null;
  let handle: Promise<PlayerHandle> | null = null;
  // A newer click wins over a load still in flight.
  let ticket = 0;

  const close = () => {
    if (!open) return;
    const slug = open.slug;
    open = null;
    ticket++;
    env.markActive(null);
    env.place(null, env.wide());
    void handle?.then((h) => h.hide()).catch(() => undefined);
    env.focusNode(slug);
  };

  const show = (target: PlayerTarget) => {
    open = target;
    const mine = ++ticket;
    env.markActive(target.slug);
    env.place(target.slug, env.wide());
    handle ??= env.load();
    handle.then(
      (h) => {
        if (mine !== ticket) return;
        h.show(target);
        env.focusPlayer();
      },
      () => {
        // The island could not load (offline, a stale deploy): the link does what a link does.
        handle = null;
        if (mine !== ticket) return;
        open = null;
        env.markActive(null);
        env.place(null, env.wide());
        env.navigate(target.href);
      }
    );
  };

  return {
    click(target) {
      if (open?.slug === target.slug) close();
      else show(target);
      return true;
    },
    close,
    relayout() {
      if (open) env.place(open.slug, env.wide());
    },
    openSlug: () => open?.slug ?? null,
  };
}
