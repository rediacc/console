/**
 * The scene progress ring around the step control's play or pause button (StepNav.tsx, operator request
 * 2026-12-13), pure so it is testable without a browser. A scene is one caption beat of one chat
 * (live-sequence.ts captionOf). Each timeline gives its own SceneTimeline (live-sequence.ts liveTimeline,
 * tab-sequence.ts tabTimeline), so this module ships neither timeline with the other. The ring fills over the scene's scheduled time, the sum of `delayOf` over the
 * states the timeline passes through in that beat, and is full exactly when the beat ends.
 *
 * There is no second clock: the timeline's own timer (LiveChatDemo.tsx useLiveTimeline) moves the state, and each
 * state draws one segment of the ring, from the share of the scene already behind it to the share at its end, over
 * that state's own delay. A drift inside one state is undone at the next, which redraws from the schedule. Paused,
 * the segment's animation is paused and the timer keeps the state's remaining time (`resumeDelay`), so both
 * resume where they were.
 *
 * The scene starts where the timeline entered the beat: its first state when it played into it, or the state a
 * manual step or a chat switch landed on (`sceneStartOf`), so a step always starts an empty ring.
 */

/** One state's part of the ring: shares of the scene (0 to 1) at the state's start and end, over `ms`. */
export interface SceneSegment {
  from: number;
  to: number;
  ms: number;
}

/** What the ring reads of a timeline: the state after one, its delay, its scene, and when two states are one. */
export interface SceneTimeline<S> {
  next: (state: S) => S;
  delay: (state: S) => number;
  /** The scene a state belongs to: its chat and its caption beat. */
  scene: (state: S) => string;
  same: (a: S, b: S) => boolean;
}

/** The most states a scene walk visits (a question types one state per character). */
const WALK_LIMIT = 4000;

/**
 * The scene's start after a move from `previous` to `state`: the same start while the timeline plays on inside the
 * beat, else `state` (a new beat, another chat, a manual step).
 */
export function sceneStartOf<S>(
  t: SceneTimeline<S>,
  start: S | undefined,
  previous: S | undefined,
  state: S,
  manual: boolean
): S {
  if (manual || start === undefined || previous === undefined) return state;
  if (t.same(previous, state)) return start;
  const key = t.scene(state);
  return t.scene(previous) === key && t.scene(start) === key ? start : state;
}

/**
 * The ring's segment for `state` in the scene that began at `start`: the scheduled time from `start` to `state`
 * (elapsed), and from `state` to the beat's end (remaining, `state`'s own delay included). Undefined when the
 * scene has no time. A `start` the timeline cannot reach from inside the beat counts as `state` itself.
 */
export function sceneSegment<S>(t: SceneTimeline<S>, start: S, state: S): SceneSegment | undefined {
  const key = t.scene(state);
  let elapsed = 0;
  let at = start;
  let steps = 0;
  while (!t.same(at, state)) {
    elapsed += t.delay(at);
    at = t.next(at);
    steps += 1;
    if (t.scene(at) !== key || steps > WALK_LIMIT) {
      elapsed = 0;
      break;
    }
  }
  const own = t.delay(state);
  let remaining = own;
  at = t.next(state);
  while (t.scene(at) === key && !t.same(at, start) && !t.same(at, state) && steps <= WALK_LIMIT) {
    remaining += t.delay(at);
    at = t.next(at);
    steps += 1;
  }
  const total = elapsed + remaining;
  if (!(total > 0)) return undefined;
  return { from: elapsed / total, to: (elapsed + own) / total, ms: own };
}

/** What the timer kept of a state when it stopped: the state, and how much of its delay was left. */
export interface PausedTimer<S> {
  state: S;
  left: number;
}

/**
 * How long the timer waits for `state`: what was left when it paused on this very state, else the full delay. A
 * different state (the timeline moved, a step was taken) waits its full delay.
 */
export function resumeDelay<S>(paused: PausedTimer<S> | undefined, state: S, full: number): number {
  return paused && paused.state === state ? Math.max(0, Math.min(full, paused.left)) : full;
}

/** What is left of a wait of `left` ms that started at `startedAt`, at `now`. */
export function leftAt(left: number, startedAt: number, now: number): number {
  return Math.max(0, left - Math.max(0, now - startedAt));
}

/** A share of the whole chat (0 to 1) from `from` to `to` over `ms`; `key` names the ring segment it follows. */
export interface ChatShare {
  key: number;
  from: number;
  to: number;
  ms: number;
  running: boolean;
}

/**
 * How far a chat has played, for the home hero's job chips (ProductStage.astro): each of its `total` caption beats is
 * an equal part, and the current beat's part fills with its scene ring. Before the first caption (`index` -1) nothing
 * is filled; without a ring (reduced motion) the current beat counts as whole, so the fill steps without motion.
 */
export function chatShareOf(
  index: number,
  total: number,
  ring: { key: number; from: number; to: number; ms: number; running: boolean } | undefined
): ChatShare {
  const key = ring?.key ?? 0;
  if (total <= 0 || index < 0) return { key, from: 0, to: 0, ms: 0, running: false };
  const at = Math.min(index, total - 1);
  if (!ring) {
    const whole = (at + 1) / total;
    return { key, from: whole, to: whole, ms: 0, running: false };
  }
  const clamp = (n: number) => Math.min(1, Math.max(0, n));
  return {
    key,
    from: clamp((at + ring.from) / total),
    to: clamp((at + ring.to) / total),
    ms: Math.max(0, ring.ms),
    running: ring.running,
  };
}
