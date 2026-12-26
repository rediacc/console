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
  /** The result caption: the last part of a chat, at least (a longer result holds its reading time, resultMsOf). */
  resultMs: 3000,
  /** Reading time per word of the result line (and a line read with it), about 215 words a minute. */
  perWord: 280,
  /** A glance before the words of the result line start to count. */
  resultBaseMs: 1000,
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

const wordCount = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/**
 * How long a chat's result shows (F5 review, item 4: a long result left before it could be read): its reading
 * time, never less than `leastMs` (3 s by default; the constellation's player holds its result and its "Also
 * useful when" line 6 s). `texts` are every line read in that time.
 */
export function resultMsOf(
  texts: readonly (string | undefined)[],
  leastMs: number = INTENT_TIMING.resultMs
): number {
  const words = texts.reduce((sum, text) => sum + wordCount(text ?? ''), 0);
  return Math.max(leastMs, INTENT_TIMING.resultBaseMs + words * INTENT_TIMING.perWord);
}

/** A finished chat's hold: long enough for its last caption and then the result's time (3 s by default). */
export function finalHoldOf(
  holdMs: number,
  hasIntent: boolean,
  resultMs: number = INTENT_TIMING.resultMs
): number {
  if (!hasIntent) return holdMs;
  return Math.max(holdMs, resultMs + INTENT_TIMING.captionBeforeResultMs);
}

/** How far into the finished chat's hold the result replaces the caption: its last `resultMs` (3 s by default). */
export function resultDelayOf(holdMs: number, resultMs: number = INTENT_TIMING.resultMs): number {
  return Math.max(0, holdMs - resultMs);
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

/**
 * A line that continues a lead into one sentence (F5 review, item 3: "Also when · A new site ..." read as a
 * fragment): "Also useful when" + "a new site is ready and the old one closes." The first letter drops to lower
 * case unless the first word is the first-person pronoun or an acronym ("AI"); a closing full stop is added when the line has none.
 */
export function continuedLine(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;
  const first = trimmed.split(/\s+/)[0] ?? '';
  const keep = first === 'I' || first.startsWith("I'") || /^[A-Z]{2,}/.test(first);
  const head = keep ? trimmed : trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
  return /[.!?]$/.test(head) ? head : `${head}.`;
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
