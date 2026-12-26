/**
 * The track of a run animation replay on a website stage (FamilyReplay.tsx), pure so it is testable without a
 * browser. `frames[i]` is the run frame with the first `i` events folded.
 *
 * A track is a row of positions: position 0 is the labelled start frame (the plan and the invented names,
 * family-replay-data.ts inventRunData), each later position folds one more event, and `extra` positions past
 * the end frame hold it while the family settles (a fork's own block, a snapshot's ticks). Each caption starts at
 * an anchor position tied to a state of the picture (step-captions.ts CAPTION_ANCHORS; blind panel round 1:
 * captions ran on a timer, ahead of the picture), and stays up at least `captionMs`.
 *
 * The loop: the positions play, the last one holds, the frame fades out and the start frame fades in (round 0:
 * a reset never shows a half-drawn frame). The step control jumps to a caption's anchor.
 */
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import type { CaptionAnchor } from './step-captions';

export interface ReplayTrack {
  /** Events folded into the start frame. */
  start: number;
  /** Events in the stream: the end frame's index. */
  last: number;
  /** The position each caption starts at, ascending from 0. */
  anchors: number[];
  /** Positions past the end frame. */
  extra: number;
  /** A caption's own least time, by caption index, where it differs from the timing's `captionMs`. */
  captionMs?: Readonly<Record<number, number>>;
}

export interface ReplayState {
  pos: number;
  /** The end frame is fading out before the loop starts again. */
  fading: boolean;
}

export interface ReplayTiming {
  /** The least time per event. */
  stepMs: number;
  /** The last position's hold. */
  holdMs: number;
  /** The least time a caption stays up. */
  captionMs: number;
  /** The start frame's least hold. */
  startMs: number;
  /** Half of the reset: the fade out, and again the fade in. */
  fadeMs: number;
}

export const REPLAY_TIMING = { startMs: 1500, fadeMs: 300, captionMs: 2500 } as const;

/**
 * The end frame's least hold: the families' settle (the package theme's SETTLE_MS, 1200 ms; this pure module
 * stays free of package imports so it runs in the site's unit tests) and a beat to see the result line.
 */
export const SETTLE_WAIT_MS = 1200 + 300;

/** The start frame: the plan and the run data reported with it folded, never less than the first event. */
export function startIndexOf(events: readonly WireEvent[]): number {
  let i = 0;
  while (i < events.length && (events[i]?.type === 'run_planned' || events[i]?.type === 'run_data'))
    i++;
  return Math.min(Math.max(1, i), events.length);
}

function anchorEvent(events: readonly WireEvent[], anchor: CaptionAnchor): number {
  if (anchor.at === 'step') {
    const type = anchor.edge === 'start' ? 'step_start' : 'step_done';
    return events.findIndex((e) => e.type === type && e.name === anchor.step);
  }
  if (anchor.at === 'data')
    return events.findIndex((e) => e.type === 'run_data' && e.key === anchor.key);
  return -1;
}

/** One anchor as a position; undefined when the stream never reaches it. */
function anchorPos(
  events: readonly WireEvent[],
  anchor: CaptionAnchor,
  start: number
): number | undefined {
  const end = events.length - start;
  if (anchor.at === 'start') return 0;
  if (anchor.at === 'result') return end;
  if (anchor.at === 'settled') return end + anchor.n;
  const i = anchorEvent(events, anchor);
  return i < 0 ? undefined : Math.max(0, i + 1 - start);
}

/**
 * The track of a stream and its caption anchors. An anchor the stream never reaches takes the one before it, so
 * a changed fixture shifts a caption instead of breaking the replay.
 */
export function trackOf(
  events: readonly WireEvent[],
  anchors: readonly CaptionAnchor[],
  captionMs?: Readonly<Record<number, number>>
): ReplayTrack {
  const start = startIndexOf(events);
  const positions: number[] = [];
  for (const anchor of anchors) {
    const prev = positions.at(-1) ?? 0;
    positions.push(Math.max(prev, anchorPos(events, anchor, start) ?? prev));
  }
  if (positions.length === 0) positions.push(0);
  const end = events.length - start;
  // At least one beat past the end frame: the families settle 1.2 s after it (SETTLE_MS) before their result
  // line, and the row's pill keeps Running until then.
  const extra = Math.max(1, ...positions.map((p) => p - end));
  return {
    start,
    last: events.length,
    anchors: positions,
    extra,
    ...(captionMs ? { captionMs } : {}),
  };
}

/** How many positions the track has. */
export function positionsOf(track: ReplayTrack): number {
  return Math.max(1, track.last - track.start + 1 + track.extra);
}

/** The frame a position shows. */
export function frameIndexOf(track: ReplayTrack, pos: number): number {
  return Math.min(track.start + pos, track.last);
}

/** The caption a position shows: the last anchor at or before it. */
export function captionAt(track: ReplayTrack, pos: number): number {
  let at = 0;
  for (const [i, anchor] of track.anchors.entries()) if (anchor <= pos) at = i;
  return at;
}

export function initialReplay(): ReplayState {
  return { pos: 0, fading: false };
}

/** The position of caption `i` (the step control's jump). */
export function seekCaption(track: ReplayTrack, i: number): ReplayState {
  const n = track.anchors.length;
  const at = ((i % n) + n) % n;
  return { pos: track.anchors[at] ?? 0, fading: false };
}

/** The state after this one. */
export function nextReplay(state: ReplayState, track: ReplayTrack): ReplayState {
  if (state.fading) return initialReplay();
  if (state.pos >= positionsOf(track) - 1) return { pos: state.pos, fading: true };
  return { pos: state.pos + 1, fading: false };
}

/**
 * How long the state shows before `nextReplay`: the last position holds; any other shares its caption's time
 * with the positions of the same caption, so each caption stays up at least `captionMs`.
 */
export function replayDelay(state: ReplayState, track: ReplayTrack, timing: ReplayTiming): number {
  if (state.fading) return timing.fadeMs;
  const lastPos = positionsOf(track) - 1;
  const i = captionAt(track, state.pos);
  const own = track.captionMs?.[i];
  if (state.pos >= lastPos) return own ?? Math.max(timing.holdMs, timing.captionMs);
  const from = track.anchors[i] ?? 0;
  const to = track.anchors[i + 1] ?? lastPos;
  const share = Math.ceil((own ?? timing.captionMs) / Math.max(1, to - from));
  const least = state.pos === 0 ? Math.ceil(timing.startMs / Math.max(1, to - from)) : 0;
  // The end frame waits for the families' settle (SETTLE_MS) and its result line before the next position.
  const settle = state.pos === track.last - track.start ? SETTLE_WAIT_MS : 0;
  return Math.max(timing.stepMs, share, least, settle);
}
