/**
 * Picture-in-picture for the site's video dialogs: the solution map's modal (live/ConstellationModal.tsx, on
 * Overlay's `suspended` prop) and the video theater (scripts/video-theater.ts). Plain functions over the parts of
 * the browser they need, so they are testable without one, and no React, so the theater's plain script can use
 * them (the utils/overlay-lock.ts reasoning).
 *
 * The bug this ends: entering picture-in-picture from the player left the dialog open around an empty player,
 * with the page behind it still locked. Now the dialog steps aside while the video floats:
 * - entering: the dialog SUSPENDS. Overlay and backdrop hidden, scroll lock and focus trap released, focus back on
 *   the element that opened it. The <video> stays in the DOM, so the floating window keeps playing.
 * - leaving with the video still playing (the window's "back to tab", or the browser restoring it): the dialog
 *   REOPENS with the video in place and focus back inside it.
 * - leaving with the video paused or ended (the visitor closed the floating window, which pauses it): the dialog
 *   CLOSES for good, as its close button would.
 * - closing the dialog while the video floats exits picture-in-picture (`exitPip`), so nothing keeps playing for a
 *   dialog that is gone.
 *
 * The leave decision waits LEAVE_SETTLE_MS: when the visitor closes the floating window, the browser pauses the
 * video and fires `leavepictureinpicture` from separate tasks, in an order the spec leaves open, so reading
 * `paused` in the event itself could see a still-playing video and reopen a dialog the visitor dismissed.
 *
 * FIREFOX has no picture-in-picture API (`document.pictureInPictureEnabled` is undefined) and none of these events:
 * its own toggle over the video opens a window that mirrors the page's video, and the dialog would stay open
 * around Firefox's "playing in picture-in-picture" placeholder. So where the API is absent, `watchPip` binds no
 * events and instead marks every <video> in the dialog `disablepictureinpicture`, now and whenever the player swaps
 * its <video> (the language switch). Firefox honours the attribute by default
 * (media.videocontrols.picture-in-picture.respect-disablePictureInPicture) and hides its toggle there, so the
 * empty-dialog state cannot happen; the visitor still has the player's own fullscreen. It is the attribute, not the
 * `disablePictureInPicture` property, because Firefox reads the attribute and does not expose the property.
 * Chromium and Safari, which have the API, are left alone and get the suspend/reopen/close behaviour above.
 */

/** What the leave decision reads of the <video>. */
export interface PipVideo {
  paused: boolean;
  ended: boolean;
}

/** The parts of `document` the API is: absent in Firefox. */
export interface PipDocument {
  pictureInPictureEnabled?: boolean;
  pictureInPictureElement?: Element | null;
  exitPictureInPicture?: () => Promise<void>;
}

/** The dialog's stage: the events reach it from its <video>, and its videos can be marked. */
export interface PipContainer extends EventTarget {
  querySelectorAll(selectors: 'video'): ArrayLike<Pick<Element, 'setAttribute'>>;
}

/** Calls `onChange` whenever the container's subtree changes; returns the teardown. */
export type ObserveSubtree = (container: PipContainer, onChange: () => void) => () => void;

/** The browser's MutationObserver, or nothing where there is none (the tests' Node). */
const observeSubtree: ObserveSubtree = (container, onChange) => {
  if (typeof MutationObserver !== 'function') return () => undefined;
  const observer = new MutationObserver(onChange);
  observer.observe(container as unknown as Node, { childList: true, subtree: true });
  return () => observer.disconnect();
};

export interface WatchPipOptions {
  settleMs?: number;
  observe?: ObserveSubtree;
}

/** Marks every <video> in `container` so a browser without the API (Firefox) offers no picture-in-picture toggle. */
export function disablePipIn(container: PipContainer): void {
  for (const video of Array.from(container.querySelectorAll('video')))
    video.setAttribute('disablepictureinpicture', '');
}

/** What the dialog does when the video leaves picture-in-picture. */
export type PipLeave = 'reopen' | 'close';

/** The dialog's three moves (see the file header). */
export interface PipHandlers {
  suspend: () => void;
  reopen: () => void;
  close: () => void;
}

/** How long the leave decision waits for the browser's pause to land (see the file header). */
export const LEAVE_SETTLE_MS = 150;

/** The browser has the standard API and the visitor may use it (false in Firefox, and when a policy turns it off). */
export function pipSupported(doc: PipDocument): boolean {
  return doc.pictureInPictureEnabled === true;
}

/** Still playing: the visitor came back to the tab. Paused or ended: the visitor closed the floating window. */
export function leaveOutcome(video: PipVideo): PipLeave {
  return video.paused || video.ended ? 'close' : 'reopen';
}

/**
 * Exits picture-in-picture when the floating video is inside `within` (the dialog's stage), so closing a dialog
 * never leaves its video playing in a window nobody can trace back. Never rejects.
 */
export function exitPip(doc: PipDocument, within: Pick<Node, 'contains'>): Promise<void> {
  const floating = doc.pictureInPictureElement;
  if (!floating || !doc.exitPictureInPicture || !within.contains(floating))
    return Promise.resolve();
  return doc.exitPictureInPicture().catch(() => undefined);
}

/**
 * Binds the dialog's moves to the picture-in-picture events of any <video> inside `container`. Listening on the
 * container (in the capture phase) rather than on the element keeps working when the player replaces its <video>,
 * as its language switch does. Where the API is missing (Firefox) it binds no events and keeps the container's
 * videos marked `disablepictureinpicture` instead (see the file header). Returns the teardown.
 */
export function watchPip(
  container: PipContainer,
  doc: PipDocument,
  handlers: PipHandlers,
  { settleMs = LEAVE_SETTLE_MS, observe = observeSubtree }: WatchPipOptions = {}
): () => void {
  if (!pipSupported(doc)) {
    disablePipIn(container);
    return observe(container, () => disablePipIn(container));
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const onEnter = () => {
    cancel();
    handlers.suspend();
  };
  const onLeave = (e: Event) => {
    const video = e.target as unknown as PipVideo;
    cancel();
    timer = setTimeout(() => {
      timer = undefined;
      handlers[leaveOutcome(video)]();
    }, settleMs);
  };
  // The options object, not the boolean: Node's EventTarget (the tests) does not match a boolean on removal.
  const capture = { capture: true };
  container.addEventListener('enterpictureinpicture', onEnter, capture);
  container.addEventListener('leavepictureinpicture', onLeave, capture);
  return () => {
    cancel();
    container.removeEventListener('enterpictureinpicture', onEnter, capture);
    container.removeEventListener('leavepictureinpicture', onLeave, capture);
  };
}
