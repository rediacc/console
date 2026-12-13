/**
 * Why a chat is asked and what it got, around every chat playback (operator decision after a UI/UX consult,
 * 2026-12-13), pure so it is testable without a browser. A sample chat's `intent` (src/data/sample-chats) holds a
 * first-person `worry` and a `result`.
 *
 * - The cloud (operator change, 2026-12-13): while the question types, the chat canvas is empty; the worry shows
 *   centred in it as a talk cloud beside a small thinking person (hand at the chin, a thought cloud). At 0.0 s
 *   both fade in (200 ms), then a 1.4 s pause, then the question types in the bar (from about 1.6 s), the worry
 *   readable throughout; on send they fade out (250 ms) as the user bubble appears. A chat grows by that pause
 *   only (the typing starts 1.0 s later than without an intent).
 * - The result: for the last 3 s of a chat the caption line reads "Result · <result>".
 * - Reduced motion: no fade; the first frame shows the person, the cloud and the typed question together, and the
 *   end frame shows the result.
 * - A shorter canvas draws the person smaller (down to 40 px); one too short for the cloud (a phone) shows the
 *   worry as "Why · <worry>" in the caption line instead.
 * - A replay shows the one fixed worry; `alternates` take turns only on a manual replay (the constellation's).
 */

export const INTENT_TIMING = {
  /** The person's and the cloud's fade in, from the first frame. */
  fadeInMs: 200,
  /** After the fade in, before the question starts typing. */
  pauseMs: 1400,
  /** The fade out on send, as the user bubble appears. */
  toBubbleMs: 250,
  /** The result caption: the last part of a chat. */
  resultMs: 3000,
  /** The finished chat's own last caption reads at least this long before the result replaces it. */
  captionBeforeResultMs: 1500,
} as const;

/** Below this canvas height (px) the cloud does not fit; the caption line tells the worry instead. */
export const CLOUD_MIN_CANVAS = 120;

/** Below this canvas height (px) the person draws at its smallest (40 px) instead of 64 px. */
export const FIGURE_SMALL_CANVAS = 220;

/** The empty bar before the first typed character: the fade in and the pause with an intent (about 1.6 s). */
export function typeStartOf(typeStartMs: number, hasIntent: boolean): number {
  if (!hasIntent) return typeStartMs;
  return Math.max(typeStartMs, INTENT_TIMING.fadeInMs + INTENT_TIMING.pauseMs);
}

/** A finished chat's hold: long enough for its last caption and then the result's 3 s. */
export function finalHoldOf(holdMs: number, hasIntent: boolean): number {
  if (!hasIntent) return holdMs;
  return Math.max(holdMs, INTENT_TIMING.resultMs + INTENT_TIMING.captionBeforeResultMs);
}

/** How far into the finished chat's hold the result replaces the caption: its last 3 s. */
export function resultDelayOf(holdMs: number): number {
  return Math.max(0, holdMs - INTENT_TIMING.resultMs);
}

export type CloudMode = 'cloud' | 'static' | 'caption';

/**
 * How the worry shows: a cloud fading in and out over the empty canvas; the same without motion under reduced
 * motion; the caption line when the canvas is shorter than CLOUD_MIN_CANVAS. An unmeasured canvas (the server)
 * draws the cloud.
 */
export function cloudModeOf(reduced: boolean, canvasHeight: number | undefined): CloudMode {
  if (canvasHeight !== undefined && canvasHeight < CLOUD_MIN_CANVAS) return 'caption';
  return reduced ? 'static' : 'cloud';
}

/** The person's size for a canvas: 64 px, or 40 px on a short one. */
export function figureSizeOf(canvasHeight: number | undefined): 'large' | 'small' {
  return canvasHeight !== undefined && canvasHeight < FIGURE_SMALL_CANVAS ? 'small' : 'large';
}

export type IntentLead = 'result' | 'why' | null;

/**
 * What the caption line shows in place of the step caption: the result in a chat's last 3 s (and its end frame
 * under reduced motion), else the worry while the question types when the cloud has no room.
 */
export function leadOf({
  mode,
  typing,
  resultShown,
}: {
  mode: CloudMode;
  typing: boolean;
  resultShown: boolean;
}): IntentLead {
  if (resultShown) return 'result';
  if (mode === 'caption' && typing) return 'why';
  return null;
}

/**
 * The worry of a play: always the fixed one, except a manual replay (`replay` 1 and up) when the intent carries
 * alternates, which then take turns after the fixed one.
 */
export function worryOf(
  intent: { worry: string; alternates?: readonly string[] },
  replay = 0,
  manual = false
): string {
  const pool = [intent.worry, ...(intent.alternates ?? [])];
  if (!manual || pool.length === 1) return intent.worry;
  return pool[replay % pool.length] ?? intent.worry;
}

/** The words of the caption line's two leads (keys `visual.intent.*`). */
export const INTENT_TEXT = {
  result: ['visual.intent.result', 'Result'],
  why: ['visual.intent.why', 'Why'],
} as const;

export interface IntentLabels {
  result: string;
  why: string;
}

type Translate = (key: string, fallback?: string) => string;

export function intentLabelsOf(t: Translate): IntentLabels {
  return { result: t(...INTENT_TEXT.result), why: t(...INTENT_TEXT.why) };
}
