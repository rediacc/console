/**
 * Building a TutorialVideoPlayer on a placeholder div, and knowing when it is really there.
 *
 * Split out of `tutorial-video-hydrate.ts` when the video theater arrived: the hydrator
 * schedules mounts and the theater hosts one, and both need these two functions. Keeping
 * them in the hydrator would have made the theater import the scheduler it is called
 * from, which is a cycle.
 *
 * WHY A PLACEHOLDER AND NOT `client:visible`. The player is built on first CLICK, not on
 * visibility: a visitor who never presses play must never download it. An island would
 * also server-render the skin, while the placeholder already server-renders the poster,
 * which is all a crawler or a no-JS visitor can use. The dynamic `import()` below is what
 * keeps the player chunk off the page until it is asked for.
 */

import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { TutorialSourceSet } from '../components/TutorialVideoPlayer';
import type { CaptionKit } from '../components/tutorial-video/captions';
import type { PipMode } from '../utils/picture-in-picture';
import { ensurePlayerStyles } from './tutorial-video-styles';

/** Resolve once React has actually rendered the <video>, or null if it never does.
 *
 * Bounded on purpose: a hydration that fails should leave the visitor a still page, not
 * an observer spinning for the life of the tab.
 */
export function whenVideoAppears(
  el: HTMLElement,
  timeoutMs = 4000
): Promise<HTMLVideoElement | null> {
  const found = el.querySelector('video');
  if (found) return Promise.resolve(found);
  return new Promise((resolve) => {
    let done = false;
    const finish = (v: HTMLVideoElement | null) => {
      if (done) return;
      done = true;
      observer.disconnect();
      clearTimeout(timer);
      resolve(v);
    };
    const observer = new MutationObserver(() => {
      const v = el.querySelector('video');
      if (v) finish(v);
    });
    observer.observe(el, { childList: true, subtree: true });
    const timer = setTimeout(() => finish(el.querySelector('video')), timeoutMs);
  });
}

type SourceSet = TutorialSourceSet;

/** A malformed or absent attribute leaves `sources` undefined. */
function parseSources(raw: string | undefined): Record<string, SourceSet> | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as Record<string, SourceSet>;
  } catch {
    return undefined;
  }
}

/**
 * `data-pip`, set only by the video dialogs (the theater, the solution map's modal), to 'off' in Firefox:
 * utils/picture-in-picture.ts `dialogPipMode`. Anything else, including absent on every inline mount, is 'on'.
 */
function pipModeOf(raw: string | undefined): PipMode {
  return raw === 'off' ? 'off' : 'on';
}

let captions: CaptionKit | undefined;

/** The help pages hand in what paints the words of their videos (tutorial-video-captions.ts). */
export function holdCaptions(kit: CaptionKit): void {
  captions = kit;
}

export async function mountPlayers(els: HTMLElement[]) {
  const containers = els;
  if (containers.length === 0) return;

  // Both in one tick: the stylesheet is a quarter of the component chunk's size, so it never lengthens the critical path, and awaiting it means the first frame of player DOM is already styled rather than merely usually styled.
  const [, { default: TutorialVideoPlayer }] = await Promise.all([
    ensurePlayerStyles(),
    import('../components/TutorialVideoPlayer'),
  ]);
  for (const el of containers) mountPlayer(el, TutorialVideoPlayer);
}

const roots = new WeakMap<HTMLElement, Root>();

/** Takes the player down, so that the element can carry another video (the theater's stage on a page with two). */
export function unmountPlayer(el: HTMLElement): void {
  roots.get(el)?.unmount();
  roots.delete(el);
  delete el.dataset.hydrated;
}

/** `data-captions`, which only the films carry (utils/film-video.ts). */
const subtitleStartOf = (value: string | undefined) =>
  value === 'off' || value === 'below' ? value : 'on';

function mountPlayer(
  el: HTMLElement,
  TutorialVideoPlayer: typeof import('../components/TutorialVideoPlayer').default
) {
  if (el.dataset.hydrated) return;
  el.dataset.hydrated = 'true';

  const src = el.dataset.videoSrc ?? '';
  const posterSrc = el.dataset.posterSrc ?? '';
  const subtitlesSrc = el.dataset.subtitlesSrc ?? '';
  const chaptersSrc = el.dataset.chaptersSrc ?? '';
  const wordsSrc = el.dataset.wordsSrc ?? '';
  // The portrait cut, which only the solution videos ship. Empty means "no portrait cut", and the player then uses the landscape one at every width.
  const verticalSrc = el.dataset.verticalSrc ?? '';
  const title = el.dataset.title ?? '';
  const lang = (el.dataset.lang ?? document.documentElement.lang) || 'en';
  // One JSON attribute holding <locale> -> {mp4, poster, vtt, chapters, words}, written
  // by remark-tutorial-embed.ts at build time. A malformed or absent attribute leaves `sources` undefined, and the player then renders without a language picker on the five URLs above -- exactly the behaviour it had before the picker existed.
  const sources = parseSources(el.dataset.sources);
  const pictureInPicture = pipModeOf(el.dataset.pip);

  const root = createRoot(el);
  roots.set(el, root);
  root.render(
    createElement(TutorialVideoPlayer, {
      src,
      posterSrc,
      subtitlesSrc,
      chaptersSrc,
      wordsSrc,
      captions,
      verticalSrc,
      subtitles: subtitleStartOf(el.dataset.captions),
      title,
      lang,
      sources,
      pictureInPicture,
    })
  );
}
