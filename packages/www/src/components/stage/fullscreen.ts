/**
 * The full-screen view of a ProductStage (operator addition, round 3): the browser's own full screen where it is
 * offered and allowed, else a fixed overlay over the page with the page's scroll locked. Esc, the close button
 * or the browser's back closes it: opening pushes a history entry and closing goes back to it, so the back
 * gesture on a phone closes the view instead of leaving the page. Closing restores the scroll position and
 * returns focus to the button. A swipe across the chat steps the stage's control.
 *
 * The browser parts come in as an environment, so the open and close logic, the history handling and the swipe
 * thresholds are testable without a browser (__tests__/fullscreen.test.ts). ProductStage.astro's script binds
 * the real window.
 */

/** What the view needs of the browser. */
export interface FullscreenEnv {
  /** Ask for the browser's full screen; resolves false when it is missing or refused. */
  requestNative: () => Promise<boolean>;
  /** Leave the browser's full screen, when in it. */
  exitNative: () => void;
  /** Whether the browser's full screen is on now. */
  nativeOn: () => boolean;
  pushHistory: () => void;
  backHistory: () => void;
  getScroll: () => number;
  setScroll: (y: number) => void;
  /** Lock or unlock the page's scroll (the overlay). */
  lockScroll: (on: boolean) => void;
  /** Mark the stage open or closed (`data-fullscreen`), with its mode. */
  mark: (mode: 'native' | 'overlay' | null) => void;
  focusButton: () => void;
}

export interface FullscreenView {
  open: () => Promise<void>;
  /** Close from the button or Esc: goes back in history, which closes through `onPop`. */
  close: () => void;
  /** The history went back (the back button, or our own close). */
  onPop: () => void;
  /** The browser's full screen changed (its own Esc leaves it). */
  onNativeChange: () => void;
  isOpen: () => boolean;
}

export function createFullscreen(env: FullscreenEnv): FullscreenView {
  let mode: 'native' | 'overlay' | null = null;
  let scroll = 0;
  const finish = () => {
    if (!mode) return;
    if (mode === 'native' && env.nativeOn()) env.exitNative();
    if (mode === 'overlay') env.lockScroll(false);
    mode = null;
    env.mark(null);
    env.setScroll(scroll);
    env.focusButton();
  };
  return {
    isOpen: () => mode !== null,
    async open() {
      if (mode) return;
      scroll = env.getScroll();
      const native = await env.requestNative();
      mode = native ? 'native' : 'overlay';
      if (!native) env.lockScroll(true);
      env.mark(mode);
      env.pushHistory();
    },
    close() {
      if (mode) env.backHistory();
    },
    onPop: finish,
    onNativeChange() {
      // The browser left full screen on its own (its Esc): close and take our history entry back.
      if (mode === 'native' && !env.nativeOn()) env.backHistory();
    },
  };
}

/** A swipe's step: left is next, right is previous; short or mostly vertical moves are not swipes. */
export function swipeStep(dx: number, dy: number, threshold = 50): 'next' | 'prev' | null {
  if (Math.abs(dx) < threshold || Math.abs(dy) > Math.abs(dx)) return null;
  return dx < 0 ? 'next' : 'prev';
}

/** The stage's design size (stage.css `--st-stage-w` and `--st-stage-h` at their widest). */
export const STAGE_DESIGN = { width: 1320, height: 680 } as const;

/** The largest zoom the full-screen view applies; beyond it the picture only gets blurrier, not clearer. */
export const MAX_ZOOM = 2;

/**
 * How much the full-screen view zooms the stage on a screen larger than the design size: the stage keeps its
 * design layout and grows uniformly until it meets the screen's width or height. On a screen no larger than the
 * design (a laptop, a phone) the zoom is 1 and the stage re-lays itself out at the viewport instead.
 */
export function fullscreenZoom(viewportWidth: number, viewportHeight: number): number {
  const fit = Math.min(viewportWidth / STAGE_DESIGN.width, viewportHeight / STAGE_DESIGN.height);
  if (!Number.isFinite(fit) || fit <= 1) return 1;
  return Math.floor(Math.min(fit, MAX_ZOOM) * 100) / 100;
}
