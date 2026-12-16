/**
 * How the solution map's modal starts its intro video (ConstellationModal.tsx). Plain functions over the parts of
 * the browser they need, so they are testable without one.
 *
 * - The click that opened the modal is a user gesture, so the video starts with sound where the browser allows
 *   it; where it refuses (an autoplay policy, or a player that took longer to load than the gesture lasts), it
 *   starts muted and the modal shows an unmute control.
 * - Under prefers-reduced-motion nothing starts by itself: the poster shows with a play button.
 */

/** What starting a video needs of a <video> element. */
export interface PlayableVideo {
  muted: boolean;
  play: () => Promise<void>;
}

/** How the video started: with sound, muted (the modal offers to unmute), or not at all (the player's own play). */
export type VideoStart = 'sound' | 'muted' | 'blocked';

/** Plays with sound if allowed, else muted, else leaves the paused player. */
export async function playWithSound(video: PlayableVideo): Promise<VideoStart> {
  video.muted = false;
  try {
    await video.play();
    return 'sound';
  } catch {
    video.muted = true;
  }
  try {
    await video.play();
    return 'muted';
  } catch {
    return 'blocked';
  }
}

/** The video starts on the opening click, unless the visitor asked for reduced motion (then: poster and play). */
export function autoplays(reducedMotion: boolean): boolean {
  return !reducedMotion;
}

/** The visitor's motion setting, read once when the modal opens. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
