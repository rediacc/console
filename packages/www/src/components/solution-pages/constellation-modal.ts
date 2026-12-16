/**
 * The click logic of the solution map's modal (SolutionConstellation.astro, every mount; operator decision
 * 2026-12-16, "video first, everywhere"): a plain primary click on a solution node opens a centred modal with the
 * solution's intro video, or with its sample chat when the solution has no published video. The DOM, the history
 * and the modal itself are behind `env`, so the logic is testable without a browser (the stage/fullscreen.ts
 * pattern, whose history handling this follows).
 *
 * - The nodes stay real links: a click with a modifier key, a middle click, a click the page already handled and
 *   every visit without JS navigate as before. So does a node with neither a video nor a chat.
 * - The first open loads the modal lazily (`env.load`, a dynamic import), so the page's first JS carries only
 *   this file. A load that fails navigates to the node's page instead.
 * - Opening pushes a history entry and closing goes back to it, so the browser's Back (the back gesture on a
 *   phone) closes the modal instead of leaving the page. Esc, the close button and the backdrop close through
 *   the same history step; the page closes the modal when the entry pops (`onPop`) and returns focus to the node.
 */

/** What a click carries that decides between opening and navigating. */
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
export interface ModalTarget {
  slug: string;
  label: string;
  href: string;
  /** The solution's category, as the map names it. */
  category: string;
  /** The map's one-line blurb of the solution. */
  blurb: string;
  /** The solution has a published intro video. */
  video: boolean;
  /** The solution has a sample chat. */
  chat: boolean;
}

/** The two views of the modal: the intro video, or the sample chat in the app. */
export type ModalView = 'video' | 'app';

/** Video first; a solution without a video opens on the app; one with neither has no modal (null). */
export function firstView(target: Pick<ModalTarget, 'video' | 'chat'>): ModalView | null {
  if (target.video) return 'video';
  return target.chat ? 'app' : null;
}

/** The loaded modal: shows a solution in a view, or nothing. */
export interface ModalHandle {
  show: (target: ModalTarget, view: ModalView) => void;
  hide: () => void;
}

export interface ModalEnv {
  /** Loads the modal once (dynamic import of the island and its data). */
  load: () => Promise<ModalHandle>;
  /** Push the modal's history entry, or step back over it. */
  pushHistory: () => void;
  backHistory: () => void;
  /** Return focus to the node that opened the modal. */
  focusNode: (slug: string) => void;
  /** Navigates to a node's page (the fallback when the modal cannot load). */
  navigate: (href: string) => void;
}

export interface ConstellationModal {
  /** A plain primary click on a node: returns true when the modal took it (the caller prevents navigation). */
  click: (target: ModalTarget) => boolean;
  /** Esc, the close button or the backdrop: steps back over the modal's history entry. */
  close: () => void;
  /** The history went back (the browser's Back, or `close`): the modal closes. */
  onPop: () => void;
  /** The slug the modal shows, if any. */
  openSlug: () => string | null;
}

export function createConstellationModal(env: ModalEnv): ConstellationModal {
  let open: ModalTarget | null = null;
  /** The modal's history entry is on the stack (pushed once the modal shows). */
  let pushed = false;
  let handle: Promise<ModalHandle> | null = null;
  // A newer click wins over a load still in flight.
  let ticket = 0;

  const finish = () => {
    if (!open) return;
    const slug = open.slug;
    open = null;
    pushed = false;
    ticket++;
    // Hidden first, so the node gets focus after the dialog let it go.
    const focus = () => env.focusNode(slug);
    void (handle ?? Promise.reject()).then((h) => h.hide()).then(focus, focus);
  };

  const show = (target: ModalTarget, view: ModalView) => {
    open = target;
    const mine = ++ticket;
    handle ??= env.load();
    handle.then(
      (h) => {
        if (mine !== ticket) return;
        h.show(target, view);
        if (!pushed) env.pushHistory();
        pushed = true;
      },
      () => {
        // The island could not load (offline, a stale deploy): the link does what a link does.
        handle = null;
        if (mine !== ticket) return;
        open = null;
        env.navigate(target.href);
      }
    );
  };

  return {
    click(target) {
      const view = firstView(target);
      if (view === null) return false;
      show(target, view);
      return true;
    },
    close() {
      if (!open) return;
      // Still loading: nothing pushed yet, so there is no entry to step back over.
      if (pushed) env.backHistory();
      else finish();
    },
    onPop: finish,
    openSlug: () => open?.slug ?? null,
  };
}
