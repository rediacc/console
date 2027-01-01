/**
 * The video theater: a site-owned overlay that hosts the solution/homepage player.
 *
 * WHY THIS EXISTS. The inline mount is capped at 36rem (solution and persona heroes,
 * solution-pages.css) and 48rem (the homepage, SPHomeVideo.astro), and the footage is
 * 1920x1080 with its captions burned into the pixels -- there is no VTT, which is why
 * the player has no CC button for these. At 576px the frame is displayed at about 30%
 * scale and the baked captions stop being readable.
 *
 * WHY NOT JUST CALL requestFullscreen(). Three measured reasons:
 *   1. It would race the transient user-activation window. The first click has to fetch
 *      about 270 KB of player before there is anything to fullscreen, and the hydrator already
 *      documents that even `play()` gets refused when that fetch outlasts the gesture.
 *      A refused fullscreen is louder (Firefox and Safari throw) and leaves the visitor
 *      a small player that also is not playing.
 *   2. iPhone Safari has no `Element.requestFullscreen`. Only
 *      `video.webkitEnterFullscreen()`, which hands off to the native iOS player and
 *      discards the in-frame language picker -- the control that exists precisely
 *      because the packaged skin's settings menu takes no child items.
 *   3. Taking the whole screen unasked is a context hijack whose only exit is Escape.
 *
 * An overlay we own has none of those problems: it opens synchronously on the click,
 * it behaves identically on every device, and the skin's own fullscreen button is still
 * right there for anyone who wants the real thing -- reliably, because by then the
 * player exists.
 *
 * A FRESH STAGE, NOT A MOVED PLAYER. `mountPlayers` reads everything from the element's
 * dataset and calls `createRoot` on it, so copying the mount's dataset onto a stage div
 * inside the overlay builds the player in its final home with no reparenting. Moving a
 * live `.tvp-shell` node instead would be the risky path: TutorialVideoPlayer's own
 * notes record that the caption and language overlays are children of the skin root,
 * so a moved shell would drag live player state with it.
 *
 * PICTURE-IN-PICTURE (utils/picture-in-picture.ts). Entering it from the player suspends the theater: hidden, page
 * unlocked, focus back on the opener, the player left in the stage so the floating window keeps playing. "Back to
 * tab" (the video still playing) shows the theater again with focus on its close button; closing the floating
 * window (the video paused) closes the theater. Closing the theater while the video floats, or opening it again
 * from the page, brings the video back out of picture-in-picture. Firefox opens picture-in-picture in ways the
 * theater never hears about, so there the stage asks for the player with picture-in-picture off (`data-pip`):
 * its <video> carries `disablepictureinpicture` and the skin's PiP button is hidden.
 *
 * THE LEAD BEFORE THE FIRST PLAY (operator design, 2026-12-21). The first play of a video starts at
 * max(player ready, click + LEAD), LEAD 1500 ms by default: the theater opens on the click as before, and for that
 * moment its poster stand-in carries a large play glyph with a ring that fills over LEAD, so the film does not
 * burst out mid-gesture. The glyph is a button and the frame is part of it: a click or tap on either, or Space or
 * Enter, starts at once, with play() called inside that gesture. Escape and the backdrop close without playing.
 * Re-opening the same video after a close has no hold: it resumes at once. Under prefers-reduced-motion the hold
 * is the same and only the ring's animation goes (video-theater.css).
 *   Sound: Chromium and Firefox let a delayed play() keep its sound once the page has had a click (sticky
 * activation), which is why the hold costs nothing there. WebKit forwards a click's permission through a timer
 * for about a second only, so a 1500 ms hold would cost Safari its sound: there the hold depends on the unlock
 * below, and without it the film starts when the player is ready, as before (delayedPlayLosesSound). The theater never starts muted; a refused
 * play() leaves the built, paused player, as it always did.
 *   REVIEW AID: `?lead=<ms>` on the page URL (clamped to 0..3000) overrides LEAD, so the operator can compare
 * `?lead=0` (no hold, no ring: the behaviour before this), `?lead=1500` and `?lead=2500` (parseLead).
 *
 * THE FILM'S OWN FIRST FRAME UNDER THE RING (operator decision 2026-12-21). The poster stand-in covers the hold
 * only until the player is ready: as soon as its <video> is paused at 0:00 with that frame decoded (loadeddata,
 * canplay or seeked, while the hold is still on), the stand-in goes and the ring sits over the paused video, so
 * the hold shows the film's real opening and nothing changes when play starts (the gate's frameReady). The
 * player's own chrome (its poster, centre play button, control bar, language toolbar) stays hidden over that
 * frame until the video is playing, and the stage takes no clicks: a click anywhere on the frame is the hold's
 * skip. A player that is ready only after the hold has ended keeps the stand-in until it plays, as before.
 *
 * THE SAFARI UNLOCK (operator, 2026-12-21: the hold for WebKit too). WebKit lets an element play with sound
 * after a timer once play() has been called on THAT element inside a gesture, and it forwards a click through
 * timers and promises for about a second. The player's <video> does not exist inside the click (its chunk is
 * still in flight), so the unlock runs the moment it appears: play() at volume 0, paused again in the same task
 * (so no sample reaches the speaker), the volume restored while paused (WebKit pauses a gesture-less video that
 * is unmuted while playing; restoring a volume on a paused one changes nothing). The promise is the switch: an
 * AbortError (our own pause) or a resolve means WebKit allowed it, and the hold runs as everywhere else; a
 * NotAllowedError (the click's permission had lapsed) ends the hold at once, which is the WebKit behaviour
 * before this (play at ready). Never muted: `muted` would be allowed without a gesture and so prove nothing.
 * `?unlock=0` turns the unlock off, and with it WebKit's hold (parseUnlock), for the operator's device test.
 */

import { FOCUSABLE, lockScroll } from '../utils/overlay-lock';
import { dialogPipMode, exitPip, watchPip } from '../utils/picture-in-picture';
import { mountPlayers, unmountPlayer, whenVideoAppears } from './tutorial-video-mount';

let root: HTMLElement | null = null;
let stage: HTMLElement | null = null;
/** The mount whose video the stage currently holds; see the rebuild note in openTheater. */
let stageOwner: HTMLElement | null = null;
let releaseScroll: (() => void) | null = null;
/** Restored on close, so a keyboard visitor lands back on the control they pressed. */
let opener: HTMLElement | null = null;
/** Hidden while its video plays in picture-in-picture, but still open: see the PICTURE-IN-PICTURE note. */
let suspended = false;
/** When the current stage's video may start: see the LEAD note above. One per stage build. */
let gate: StartGate | null = null;
/** WebKit with the unlock on: the current stage's video is unlocked the moment it appears (the SAFARI UNLOCK note). */
let unlock = false;

/** The default lead before a video's first play, in milliseconds. */
export const DEFAULT_LEAD_MS = 1500;
/** The longest lead `?lead=` may ask for. */
export const MAX_LEAD_MS = 3000;

/** The lead from the page's query string (`?lead=0|1500|2500`, a review aid): clamped to 0..3000, else the default. */
export function parseLead(search: string): number {
  const raw = new URLSearchParams(search).get('lead');
  if (raw === null || raw.trim() === '') return DEFAULT_LEAD_MS;
  const ms = Number(raw);
  if (!Number.isFinite(ms)) return DEFAULT_LEAD_MS;
  return Math.round(Math.min(MAX_LEAD_MS, Math.max(0, ms)));
}

/**
 * Whether a play() made after the hold would lose its sound: WebKit, which forwards a click's permission to play
 * with sound through a timer for about a second only. Every iPhone and iPad browser is WebKit (iPadOS reports a
 * Mac with touch points), and so is Safari on the Mac; Chrome, Edge and Firefox on the Mac are not.
 */
export function delayedPlayLosesSound(nav: {
  userAgent: string;
  maxTouchPoints?: number;
}): boolean {
  const ua = nav.userAgent;
  if (/\b(iPhone|iPad|iPod)\b/.test(ua)) return true;
  if (/\bMacintosh\b/.test(ua) && (nav.maxTouchPoints ?? 0) > 1) return true;
  return (
    /\bSafari\//.test(ua) &&
    /\bVersion\//.test(ua) &&
    !/\b(Chrome|Chromium|CriOS|Edg|FxiOS|Firefox|OPR)\//.test(ua)
  );
}

/** The Safari unlock from the page's query string: on unless `?unlock=0` (a review aid, like `?lead=`). */
export function parseUnlock(search: string): boolean {
  return new URLSearchParams(search).get('unlock')?.trim() !== '0';
}

/**
 * How a click's video may start: the lead of its hold, and whether the player's <video> must be unlocked during it.
 * WebKit holds only with the unlock; without it the lead is 0 and the film starts when the player is ready.
 */
export function startPlan(
  nav: { userAgent: string; maxTouchPoints?: number },
  search: string
): { lead: number; unlock: boolean } {
  const webkit = delayedPlayLosesSound(nav);
  const unlock = webkit && parseUnlock(search);
  return { lead: webkit && !unlock ? 0 : parseLead(search), unlock };
}

/** Whether a key pressed in the open theater skips the hold: Space or Enter during it, unless on the close button. */
export function skipsHold(key: string, holding: boolean, onCloseButton: boolean): boolean {
  return holding && !onCloseButton && (key === ' ' || key === 'Enter');
}

/** What the gate starts: the player's <video>, or a stand-in in a test. */
export interface StartableVideo {
  play: () => Promise<void>;
}

/** What the unlock needs of the player's <video>. */
export interface UnlockableVideo extends StartableVideo {
  pause: () => void;
  volume: number;
  currentTime: number;
}

export interface StartGate {
  /** True from the click until the lead ends, a gesture skips it, or the theater closes. */
  readonly holding: boolean;
  /** The player exists: it starts now unless the hold is still on or the theater is shut. */
  ready(video: StartableVideo): void;
  /** A gesture during the hold: starts now if the player exists (inside the gesture), else as soon as it does. */
  skip(): void;
  /** The theater closed: the hold is dropped and nothing starts until reopen(). */
  close(): void;
  /** The theater opened again on the same video: no hold, it starts (resumes) as soon as the player exists. */
  reopen(): void;
  /** The video's first frame is decoded and paused at 0:00: during the hold, `showFrame` runs (once). */
  frameReady(): void;
}

/**
 * The start rule as a small state machine, apart from the DOM so it can be tested with fake timers.
 * `start` runs each time the video should play: after the hold (or at ready, if later), on a skip, on a re-open.
 * `showFrame` runs once if the video's first frame is ready while the hold is still on: the stand-in gives way to
 * the paused video under the ring. A frame that is ready only after the hold leaves the stand-in to `start`.
 */
export function createStartGate(
  lead: number,
  start: (video: StartableVideo) => void,
  showFrame: () => void = () => {}
): StartGate {
  let open = true;
  let holding = lead > 0;
  let frameShown = false;
  let video: StartableVideo | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const endHold = () => {
    holding = false;
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const tryStart = () => {
    if (open && !holding && video) start(video);
  };
  if (holding)
    timer = setTimeout(() => {
      timer = undefined;
      if (!holding) return;
      holding = false;
      tryStart();
    }, lead);

  return {
    get holding() {
      return holding;
    },
    ready(v) {
      video = v;
      tryStart();
    },
    skip() {
      if (!holding) return;
      endHold();
      tryStart();
    },
    close() {
      open = false;
      endHold();
    },
    reopen() {
      open = true;
      endHold();
      tryStart();
    },
    frameReady() {
      if (!open || !holding || frameShown) return;
      frameShown = true;
      showFrame();
    },
  };
}

function currentVideo(): HTMLVideoElement | null {
  return stage?.querySelector('video') ?? null;
}

export function closeTheater(): void {
  if (!root || (root.hidden && !suspended)) return;
  suspended = false;
  if (stage) void exitPip(document, stage);
  // Closed during the hold: the film does not start behind the visitor's back, and the glyph goes.
  gate?.close();
  removeHold();
  showPlayerChrome();
  // Pause rather than stop: the player and its position survive a close, so re-opening resumes instead of starting the demo over.
  currentVideo()?.pause();
  root.hidden = true;
  releaseScroll?.();
  releaseScroll = null;
  opener?.focus();
  opener = null;
}

/** The video entered picture-in-picture: the theater steps aside and lets the page go. */
function suspendTheater(): void {
  if (!root || root.hidden) return;
  suspended = true;
  root.hidden = true;
  releaseScroll?.();
  releaseScroll = null;
  opener?.focus();
}

/** The visitor came back from picture-in-picture with the video playing: the theater again. */
function resumeTheater(): void {
  if (!root || !suspended) return;
  suspended = false;
  root.hidden = false;
  releaseScroll ??= lockScroll();
  root.querySelector<HTMLElement>('.video-theater-close')?.focus();
}

function onKeyDown(e: KeyboardEvent): void {
  if (!root || root.hidden) return;
  // SPACE OR ENTER SKIPS THE HOLD, wherever focus is in the theater except on the close button, whose Enter is
  // its own. preventDefault keeps the focused hold button from also taking the key as a click.
  if (
    gate &&
    skipsHold(
      e.key,
      gate.holding,
      document.activeElement === root.querySelector('.video-theater-close')
    )
  ) {
    e.preventDefault();
    gate.skip();
    return;
  }
  if (e.key === 'Escape') {
    // ESCAPE BELONGS TO FULLSCREEN FIRST. Someone who pressed the skin's fullscreen button
    // from inside the theater expects the first Escape to leave fullscreen and keep
    // watching, not to be thrown back to the page. Most browsers do not even deliver this keydown while fullscreen, so the guard is belt and braces rather than the only thing standing between the two behaviours.
    if (document.fullscreenElement) return;
    closeTheater();
    return;
  }
  if (e.key !== 'Tab') return;
  trapTab(e, root);
}

function trapTab(e: KeyboardEvent, container: HTMLElement): void {
  const focusable = container.querySelectorAll<HTMLElement>(FOCUSABLE);
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

function build(): HTMLElement {
  const el = document.createElement('div');
  el.className = 'video-theater';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  // `hidden` rather than an opacity or visibility trick. display:none is what takes the close button and the skin's whole control bar out of the tab order while the theater is shut: the weaker spellings once left six invisible buttons in it on every page (axe `aria-hidden-focus`).
  el.hidden = true;

  const frame = document.createElement('div');
  frame.className = 'video-theater-frame';

  stage = document.createElement('div');
  stage.className = 'video-theater-stage';
  frame.appendChild(stage);
  el.appendChild(frame);

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'video-theater-close';
  close.appendChild(closeIcon());
  close.addEventListener('click', closeTheater);
  el.appendChild(close);

  el.addEventListener('click', (e) => {
    // During the hold the frame (the poster stand-in and the glyph on it) is a play button, not a way out.
    if (gate?.holding && e.target instanceof Node && frame.contains(e.target)) {
      gate.skip();
      return;
    }
    if (e.target === el || e.target === frame) closeTheater();
  });
  document.addEventListener('keydown', onKeyDown);
  // For the life of the page, as the keydown listener: the theater is built once and never removed.
  watchPip(stage, document, {
    suspend: suspendTheater,
    reopen: resumeTheater,
    close: () => {
      if (suspended) closeTheater();
    },
  });

  document.body.appendChild(el);
  return el;
}

/**
 * The hold's glyph: a 72 px play disc in a ring that fills over the lead. A button, named like the poster's play
 * control; the ring is decoration (its duration comes from `--video-theater-lead`).
 */
function holdButton(label: string, lead: number): HTMLButtonElement {
  const ns = 'http://www.w3.org/2000/svg';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'video-theater-hold';
  button.setAttribute('aria-label', label);
  button.style.setProperty('--video-theater-lead', `${lead}ms`);

  const ring = document.createElementNS(ns, 'svg');
  ring.setAttribute('class', 'video-theater-hold-ring');
  ring.setAttribute('viewBox', '0 0 88 88');
  ring.setAttribute('aria-hidden', 'true');
  ring.setAttribute('focusable', 'false');
  // Spelled out, not built from a fragment, so the dead-CSS gate can see both classes rendered.
  for (const name of ['video-theater-hold-track', 'video-theater-hold-fill']) {
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('class', name);
    circle.setAttribute('cx', '44');
    circle.setAttribute('cy', '44');
    circle.setAttribute('r', '42');
    circle.setAttribute('pathLength', '100');
    ring.appendChild(circle);
  }
  button.appendChild(ring);

  const glyph = document.createElementNS(ns, 'svg');
  glyph.setAttribute('class', 'video-theater-hold-glyph');
  glyph.setAttribute('viewBox', '0 0 24 24');
  glyph.setAttribute('aria-hidden', 'true');
  glyph.setAttribute('focusable', 'false');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M8 5v14l11-7z');
  glyph.appendChild(path);
  button.appendChild(glyph);
  return button;
}

/**
 * The hold glyph goes, and focus moves to the close button rather than falling to the page: from the glyph
 * itself, or from the body when a click on the stand-in (not focusable) took it off the glyph.
 */
function removeHold(): void {
  const hold = root?.querySelector<HTMLElement>('.video-theater-hold');
  if (!hold) return;
  hold.remove();
  if (root && !root.hidden && !root.contains(document.activeElement))
    root.querySelector<HTMLElement>('.video-theater-close')?.focus();
}

/** The video starts: the stand-in and the glyph go, then play(). */
function startVideo(video: StartableVideo): void {
  root?.querySelector('.video-theater-poster')?.remove();
  removeHold();
  // The player's chrome comes back once the film is actually moving, not before: its own poster would otherwise
  // paint over the first frame for the moment between play() and the first played frame.
  if (video instanceof HTMLVideoElement && stage && frameOf(stage).hasAttribute('data-first-frame'))
    video.addEventListener('playing', showPlayerChrome, { once: true });
  // The rejection path is not an error and is deliberately silent: a browser that refuses play() (an autoplay policy, or a click whose permission has lapsed) leaves exactly the paused, fully-built player the visitor would have had anyway.
  video.play().catch(showPlayerChrome);
}

/** The hold over the paused video: the stand-in goes and the player's own chrome stays hidden (video-theater.css). */
function showFirstFrame(): void {
  if (!stage) return;
  const frame = frameOf(stage);
  frame.setAttribute('data-first-frame', '');
  frame.querySelector('.video-theater-poster')?.remove();
}

/** The player's chrome back: the film is playing, play() was refused, or the theater closed. */
function showPlayerChrome(): void {
  if (stage) frameOf(stage).removeAttribute('data-first-frame');
}

/**
 * Tells the gate when the video's first frame is on screen and still: decoded (readyState HAVE_CURRENT_DATA or
 * more), paused, at 0:00 and not seeking. Checked now and on each event that can make it true, until it is, or the
 * hold has ended, or another mount claimed the stage.
 */
function watchFirstFrame(video: HTMLVideoElement, owner: StartGate): void {
  const events = ['loadeddata', 'canplay', 'seeked'] as const;
  const stop = () => {
    for (const name of events) video.removeEventListener(name, check);
  };
  function check(): void {
    if (owner !== gate || !owner.holding) return stop();
    if (video.readyState < 2 || video.seeking || !video.paused || video.currentTime > 0) return;
    stop();
    owner.frameReady();
  }
  for (const name of events) video.addEventListener(name, check);
  check();
}

/**
 * The Safari unlock (the note at the top): play() at volume 0 and pause() in the same task, the volume restored
 * while paused. True unless WebKit refused the play (NotAllowedError).
 */
function unlockVideo(video: UnlockableVideo): Promise<boolean> {
  const volume = video.volume;
  let attempt: Promise<void>;
  try {
    video.volume = 0;
    attempt = video.play();
  } catch (error) {
    attempt = Promise.reject(error);
  }
  video.pause();
  if (video.currentTime > 0) video.currentTime = 0;
  video.volume = volume;
  return attempt.then(
    () => true,
    (error: unknown) => !(error instanceof DOMException && error.name === 'NotAllowedError')
  );
}

/**
 * Unlocks the video during the hold. Refused while its gate is still the stage's, the hold ends and the film starts at
 * ready, as it did before the unlock. A refusal that comes after another video took the stage changes nothing.
 */
export function unlockDuringHold(
  video: UnlockableVideo,
  owner: StartGate,
  isCurrent: () => boolean
): void {
  if (!owner.holding) return;
  void unlockVideo(video).then((allowed) => {
    if (!allowed && isCurrent()) owner.skip();
  });
}

/** The close glyph, built as DOM nodes so no HTML string reaches an innerHTML sink. */
function closeIcon(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M6 6l12 12M18 6L6 18');
  svg.appendChild(path);
  return svg;
}

export function openTheater(mount: HTMLElement): void {
  root ??= build();
  if (!stage) return;

  const closeButton = root.querySelector<HTMLElement>('.video-theater-close');
  root.setAttribute('aria-label', mount.dataset.title ?? '');
  closeButton?.setAttribute('aria-label', mount.dataset.closeLabel ?? '');

  // REBUILD WHEN A DIFFERENT MOUNT CLAIMS THE STAGE: the home page has two films, the hero's (SPFilmButton.astro) and its own.
  const first = stageOwner !== mount;
  if (first) prepareStage(stage, mount);

  // Opened again from the page while the video floats: it comes back into the theater.
  if (suspended) {
    suspended = false;
    void exitPip(document, stage);
  }
  opener = mount.querySelector<HTMLElement>('.video-poster-play') ?? mount;
  root.hidden = false;
  releaseScroll ??= lockScroll();
  // Focus on the hold's glyph first, so Enter or Space starts the film at once; the close button stays in the trap.
  (root.querySelector<HTMLElement>('.video-theater-hold') ?? closeButton)?.focus();

  if (first) loadPlayer(stage);
  // A re-open: no hold, the video resumes at once (or as soon as the player exists, if it is still loading).
  else gate?.reopen();
}

/** The stage's dataset becomes the mount's, with nothing left of the previous mount: a leftover file would be played. */
export function claimDataset(stage: DOMStringMap, mount: DOMStringMap): void {
  for (const key of Object.keys(stage)) delete stage[key];
  Object.assign(stage, mount);
  for (const key of ['hydrated', 'observed', 'clickToLoad']) delete stage[key];
}

/** The stage takes a new mount's video: its dataset, the poster stand-in, the hold glyph and a fresh start gate. */
function prepareStage(target: HTMLElement, mount: HTMLElement): void {
  stageOwner = mount;
  gate?.close();
  unmountPlayer(target);
  frameOf(target).querySelector('.video-theater-poster')?.remove();
  removeHold();
  showPlayerChrome();
  // The player reads its whole configuration off the dataset, so the stage becomes the mount for `mountPlayers`. The scheduling flags are deliberately not copied: they belong to the inline element's own lifecycle, not to this one.
  claimDataset(target.dataset, mount.dataset);
  // Picture-in-picture off in Firefox, whose own entries the theater cannot follow (utils/picture-in-picture.ts): the player builds its <video> with the attribute and without the PiP button.
  target.dataset.pip = dialogPipMode(document);

  // A STAND-IN WHILE THE 122 KB CHUNK IS IN FLIGHT, and through the hold. The overlay opens in the same tick as the click, which is the whole point -- but the player is several hundred milliseconds behind it, and an empty black rectangle for that long reads as a broken click. The stand-in is the film's first frame, the JPEG `data-poster-src` names: the page's own poster is text and a drawing (utils/video-poster.ts), which is not what the film opens on.
  const frame = mount.dataset.posterSrc;
  if (frame) {
    const still = document.createElement('img');
    still.className = 'video-theater-poster';
    still.src = frame;
    still.alt = '';
    frameOf(target).appendChild(still);
  }
  // The lead is measured from the click: this runs inside the click's own handler. WebKit holds too, unless the
  // unlock is switched off (the SAFARI UNLOCK note).
  const plan = startPlan(navigator, location.search);
  const { lead } = plan;
  unlock = plan.unlock;
  if (lead > 0) frameOf(target).appendChild(holdButton(mount.dataset.title ?? '', lead));
  gate = createStartGate(lead, startVideo, showFirstFrame);
}

/** Builds the player on the stage and hands its <video> to the gate that was current when the build began. */
function loadPlayer(stage: HTMLElement): void {
  const owner = gate;
  void mountPlayers([stage])
    .then(() => whenVideoAppears(stage))
    .then((video) => {
      if (!owner || owner !== gate) return;
      if (video) {
        // WebKit: the unlock first, while the click may still count.
        if (unlock) unlockDuringHold(video, owner, () => owner === gate);
        owner.ready(video);
        watchFirstFrame(video, owner);
        return;
      }
      // No <video> after all: nothing to hold for, and the stand-in would hide the player's own state.
      owner.close();
      root?.querySelector('.video-theater-poster')?.remove();
      removeHold();
    });
}

/** The stage's parent, which is where the poster stand-in has to sit to overlap it. */
function frameOf(el: HTMLElement): HTMLElement {
  return el.parentElement ?? el;
}
