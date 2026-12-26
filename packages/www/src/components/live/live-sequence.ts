/**
 * The timeline of the website's live chat demo (LiveChatDemo.tsx), pure so it is testable without a browser.
 *
 * Two modes:
 * - tour (the heroes): per sample chat, the question types into the bar one character at a time, the bar
 *   clears ("sent"), the user bubble appears, then each assistant reply grows one model step at a time (a
 *   command row, then the sentence the model wrote after it), the finished chat holds, fades out, and the next
 *   chat types. The last chat loops to the first. The first state is the first chat complete and holding: the
 *   server renders it, reduced motion keeps it, and with motion it holds once before the next chat types.
 * - story (one chat told on its own, the vulnerability story in the home player): the question types, the chat
 *   holds its start frame (the question, sent), grows, holds the end, fades out and types again.
 *
 * A chat with an intent (intent.ts) starts typing after its worry's cloud has faded in and paused (about 1.6 s),
 * and holds its finished chat long enough for its last caption and then the 3 s result. Under reduced motion a chat
 * with an intent opens on its question typed in full beside the worry (reducedState).
 *
 * A reply that resumes a call an earlier reply held for an approval (same tool call id) does not draw a second
 * command row: a passkey frame shows first, then the held row switches to its result in place, and only then
 * does the resumed reply's text appear (blind panel round 0: "Waiting for approval" next to "Succeeded").
 */
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import {
  firstCallIdOf,
  LIVE_READING,
  LIVE_TIMING,
  partialReply,
  questionOf,
  resumeHeld,
} from './chat-beats';
import { finalHoldOf, INTENT_TIMING, resultMsOf, typeStartOf } from './intent';
import type { SceneTimeline } from './scene-progress';

// The beats a picture chat shares (chat-beats.ts), re-exported for the story's callers.
export { firstCallIdOf, LIVE_READING, LIVE_TIMING, partialReply, questionOf, resumeHeld };

/**
 * One picture of a chat: the messages shown, and what it is about: a row waits for the passkey (`held`), the
 * passkey moment is up over it (`approval`), or the held row just switched to its result (`resolved`).
 */
export interface ChatFrame {
  messages: AiMessageBody[];
  held?: boolean;
  approval?: boolean;
  resolved?: boolean;
  /**
   * A beat that waits on the person, not on a turn: it shows this many milliseconds, never cut by the tour's pace,
   * and no turn runs meanwhile (the question card's asking and picking frames, question-path.ts).
   */
  ms?: number;
}

/** What the timeline plays: each chat's frames, each chat's question, and the mode. */
export interface LivePlan {
  frames: ChatFrame[][];
  questions: string[];
  story: boolean;
  /** Per chat: it carries an intent (its worry's cloud and its result). None by default. */
  intents?: readonly boolean[];
  /** Per chat with an intent: how long its result shows at the end (intent.ts resultMsOf). 3 s by default. */
  resultMs?: readonly number[];
}

/**
 * `typing`: `n` characters of the question are in the bar. `reveal`: frame `n` of the chat is shown. `fade`:
 * the finished frame `n` fades out before the loop moves on.
 */
export interface LiveState {
  chat: number;
  phase: 'typing' | 'reveal' | 'fade';
  n: number;
  /** The question typed in full waits with its worry's cloud before it sends (a story's rest frame). */
  wait?: boolean;
}

const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** What a frame shows that can be read: words of all text and the number of command rows. */
export function contentOf(messages: readonly AiMessageBody[]): { words: number; rows: number } {
  let w = 0;
  let rows = 0;
  for (const m of messages) {
    w += words(m.text ?? '');
    for (const step of m.steps ?? []) rows += step.calls?.length ?? 0;
  }
  return { words: w, rows };
}

/** Milliseconds to read what frame `n` of a chat added over frame `n - 1`. */
export function readingMsOf(frames: readonly ChatFrame[], n: number): number {
  const now = contentOf(frames[n]?.messages ?? []);
  const before = n > 0 ? contentOf(frames[n - 1]?.messages ?? []) : { words: 0, rows: 0 };
  return (
    Math.max(0, now.words - before.words) * LIVE_READING.perWord +
    Math.max(0, now.rows - before.rows) * LIVE_READING.perRow
  );
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** A frame, marked `held` when its newest step holds a call for the passkey. */
function frameOf(messages: AiMessageBody[]): ChatFrame {
  const steps = messages.at(-1)?.steps ?? [];
  const newest = [...steps].reverse().find((step) => (step.calls?.length ?? 0) > 0);
  const held = (newest?.calls ?? []).some((call) => call.outcome === 'held');
  return held ? { messages, held } : { messages };
}

/**
 * The frames of one chat, in order: the user's first message alone, then each later message added and each
 * assistant reply growing step by step. A reply that resumes a held call adds the passkey frame and the
 * switched row first (resumeHeld). The last frame is the whole chat as it finally reads.
 */
export function framesOf(messages: readonly AiMessageBody[]): ChatFrame[] {
  const frames: ChatFrame[] = [];
  let done: AiMessageBody[] = [];
  for (const original of messages) {
    let message = original;
    const resumed = resumeHeld(done, message);
    if (resumed) {
      frames.push({ messages: [...done], approval: true });
      done = resumed.done;
      frames.push({ messages: [...done], resolved: true });
      message = resumed.rest;
    }
    const count = message.role === 'assistant' ? (message.steps?.length ?? 0) : 0;
    for (let k = 1; k < count; k++) frames.push(frameOf([...done, partialReply(message, k)]));
    done = [...done, message];
    frames.push(frameOf([...done]));
  }
  return frames;
}

/** What a plan reads of a chat's intent: its result and the line read with it. */
interface PlanIntent {
  result?: string;
  alsoWhen?: string;
}

/** How a plan holds each chat's result: the least time, and whether its "Also useful when" line is read with it. */
export interface ResultPace {
  leastMs?: number;
  withAlsoWhen?: boolean;
}

/**
 * The plan of the given chats; `story` tells the first chat alone, `pace` sets how long each result holds (3 s or
 * its reading time by default).
 */
export function planOf(
  chats: readonly { messages: readonly AiMessageBody[]; intent?: PlanIntent | undefined }[],
  story = false,
  pace: ResultPace = {}
): LivePlan {
  const told = story ? chats.slice(0, 1) : chats;
  const least = pace.leastMs ?? INTENT_TIMING.resultMs;
  return {
    frames: told.map((chat) => framesOf(chat.messages)),
    questions: told.map((chat) => questionOf(chat.messages)),
    story,
    intents: told.map((chat) => Boolean(chat.intent)),
    resultMs: told.map((chat) =>
      resultMsOf(
        [chat.intent?.result, pace.withAlsoWhen ? chat.intent?.alsoWhen : undefined],
        least
      )
    ),
  };
}

/** How long chat `chat`'s result shows (3 s for a plan without its results' times). */
export function resultMsAt(plan: LivePlan, chat: number): number {
  return plan.resultMs?.[chat] ?? INTENT_TIMING.resultMs;
}

/** Whether chat `chat` carries an intent. */
export function hasIntent(plan: LivePlan, chat: number): boolean {
  return plan.intents?.[chat] ?? false;
}

/**
 * The first state, what the server renders and motion starts from: a story's question typing; a tour's first chat
 * complete.
 */
export function initialState(plan: LivePlan): LiveState {
  if (plan.story) return { chat: 0, phase: 'typing', n: 0 };
  return finalState(plan);
}

/**
 * The first frame at rest, what the server renders and a story scrolled back into view shows (pages review
 * 2026-12-14: an empty bar under the worry read as a blank panel): a story with an intent opens on its question in
 * full beside the worry, held for the worry's fade in and pause (`wait`), then sends; a loop's next play types the
 * question again from nothing. Anything else opens as initialState.
 */
export function restState(plan: LivePlan): LiveState {
  if (!plan.story || !hasIntent(plan, 0)) return initialState(plan);
  return { chat: 0, phase: 'typing', n: plan.questions[0]?.length ?? 0, wait: true };
}

/**
 * What reduced motion opens on: with an intent, the first chat's question typed in full beside its worry (the
 * step control reaches the rest); else the first chat complete.
 */
export function reducedState(plan: LivePlan): LiveState {
  if (!hasIntent(plan, 0)) return finalState(plan);
  return { chat: 0, phase: 'typing', n: plan.questions[0]?.length ?? 0 };
}

/** The first chat complete: what reduced motion keeps without an intent. */
export function finalState(plan: LivePlan): LiveState {
  return { chat: 0, phase: 'reveal', n: Math.max(0, (plan.frames[0]?.length ?? 1) - 1) };
}

/** Whether the state shows the finished chat. */
export function isHolding(state: LiveState, plan: LivePlan): boolean {
  return state.phase === 'reveal' && state.n >= (plan.frames[state.chat]?.length ?? 1) - 1;
}

/** After the fade: a story types its question again, a tour types the next chat's. */
function afterFade(state: LiveState, plan: LivePlan): LiveState {
  if (plan.story) return { chat: state.chat, phase: 'typing', n: 0 };
  return { chat: (state.chat + 1) % Math.max(1, plan.frames.length), phase: 'typing', n: 0 };
}

function afterTyping(state: LiveState, plan: LivePlan): LiveState {
  if (state.wait) return { chat: state.chat, phase: 'typing', n: state.n };
  return state.n < (plan.questions[state.chat]?.length ?? 0)
    ? { ...state, n: state.n + 1 }
    : { chat: state.chat, phase: 'reveal', n: 0 };
}

/** The state after this one. */
export function nextState(state: LiveState, plan: LivePlan): LiveState {
  switch (state.phase) {
    case 'typing':
      return afterTyping(state, plan);
    case 'fade':
      return afterFade(state, plan);
    case 'reveal':
      return isHolding(state, plan) ? { ...state, phase: 'fade' } : { ...state, n: state.n + 1 };
  }
}

function typingDelay(state: LiveState, plan: LivePlan): number {
  // A chat with an intent shows its worry's cloud for its fade in and pause first (intent.ts).
  if (state.n === 0 || state.wait) {
    return typeStartOf(LIVE_TIMING.typeStart, hasIntent(plan, state.chat));
  }
  return state.n < (plan.questions[state.chat]?.length ?? 0)
    ? LIVE_TIMING.perChar
    : LIVE_TIMING.send;
}

/** How long the state shows before `nextState`. */
export function delayOf(state: LiveState, plan: LivePlan): number {
  switch (state.phase) {
    case 'typing':
      return typingDelay(state, plan);
    case 'fade':
      return LIVE_TIMING.fade;
    case 'reveal':
      return revealDelay(state, plan);
  }
}

/**
 * The heroes (a tour) keep every step at 3 s or less and hold each finished answer 2.5 to 3 s (round 3, item 8:
 * one caption sat about 12 s); a story keeps its reading time. The passkey moment is never cut short.
 */
export const TOUR_PACE = { stepMax: 3000, holdMin: 2500, holdMax: 3000 } as const;

function revealDelay(state: LiveState, plan: LivePlan): number {
  const chat = plan.frames[state.chat] ?? [];
  const ms = storyDelay(state, plan, chat);
  if (isHolding(state, plan)) {
    // The finished chat also holds its result's 3 s when it carries an intent.
    const hold = plan.story ? ms : clamp(ms, TOUR_PACE.holdMin, TOUR_PACE.holdMax);
    return finalHoldOf(hold, hasIntent(plan, state.chat), resultMsAt(plan, state.chat));
  }
  if (plan.story || chat[state.n]?.approval || chat[state.n]?.ms) return ms;
  return Math.min(ms, TOUR_PACE.stepMax);
}

function storyDelay(state: LiveState, plan: LivePlan, chat: readonly ChatFrame[]): number {
  if (isHolding(state, plan)) {
    return clamp(
      LIVE_READING.holdBase + readingMsOf(chat, state.n),
      LIVE_READING.holdMin,
      LIVE_READING.holdMax
    );
  }
  if (state.n === 0) return plan.story ? LIVE_TIMING.start : LIVE_TIMING.think;
  const frame = chat[state.n];
  if (frame?.ms) return frame.ms;
  if (frame?.approval) return LIVE_TIMING.approval;
  if (frame?.resolved) return LIVE_TIMING.succeeded;
  if (frame?.held) return LIVE_TIMING.waiting;
  return clamp(readingMsOf(chat, state.n), LIVE_READING.stepMin, LIVE_READING.stepMax);
}

/** What the state draws. */
export interface LiveView {
  /** The bar's text. */
  value: string;
  messages: AiMessageBody[];
  /** A turn is running (Send shows as Stop). */
  running: boolean;
  /** The passkey prompt is up. */
  approval: boolean;
  /** The frame is fading out before the loop moves on. */
  fading: boolean;
}

export function viewOf(state: LiveState, plan: LivePlan): LiveView {
  if (state.phase === 'typing') {
    return {
      value: (plan.questions[state.chat] ?? '').slice(0, state.n),
      messages: [],
      running: false,
      approval: false,
      fading: false,
    };
  }
  const frame = plan.frames[state.chat]?.[state.n];
  return {
    value: '',
    messages: frame?.messages ?? [],
    running: state.phase === 'reveal' && !isHolding(state, plan) && !frame?.ms,
    approval: Boolean(frame?.approval),
    fading: state.phase === 'fade',
  };
}

/** How many captions a tour has: ask, run, see, answer (captionOf without cues). */
export const TOUR_CAPTIONS = 4;

/** The last cue at or before frame `n`; -1 before the first cue. */
function cueAt(cues: readonly number[], n: number): number {
  let at = -1;
  for (const [i, cue] of cues.entries()) if (cue <= n) at = i;
  return at;
}

/** The first frame of a chat that shows a command row (1 when none does). */
export function firstRowFrameOf(frames: readonly ChatFrame[]): number {
  const at = frames.findIndex((frame) => contentOf(frame.messages).rows > 0);
  return at < 0 ? Math.min(1, Math.max(0, frames.length - 1)) : at;
}

/**
 * The caption the state shows, tied to what the frame draws (F5 review, item 1: a caption ran ahead of its
 * picture). -1 for none: in a story with `cues` while its question types and before its first cue (the intro line shows: the worry's cloud and the question are on
 * screen, not yet what the first caption tells).
 * With `cues` (the frame index each caption starts at, ascending), the last cue at or before the frame. Without,
 * the four beats: the question typing and sent, the first command row, the frames after it, the finished answer.
 */
export function captionOf(state: LiveState, plan: LivePlan, cues?: readonly number[]): number {
  if (cues) return state.phase === 'typing' ? -1 : cueAt(cues, state.n);
  if (state.phase === 'typing') return 0;
  if (state.phase === 'fade' || isHolding(state, plan)) return TOUR_CAPTIONS - 1;
  const row = firstRowFrameOf(plan.frames[state.chat] ?? []);
  if (state.n < row) return 0;
  return state.n === row ? 1 : 2;
}

/** How many caption beats chat `chat` has: its cues, or the tour's four. */
export function beatsOf(cues?: readonly number[]): number {
  return cues ? cues.length : TOUR_CAPTIONS;
}

/**
 * The state that shows beat `beat` of chat `chat` (the step control's jump): a story's cue frame; without cues
 * the question typed in full, the first command row, the frame after it, or the finished chat.
 */
export function seekBeat(
  plan: LivePlan,
  chat: number,
  beat: number,
  cues?: readonly number[]
): LiveState {
  const last = Math.max(0, (plan.frames[chat]?.length ?? 1) - 1);
  // A story's last caption shows its finished chat (and the summary card it ends on).
  if (cues) {
    const n = beat >= cues.length - 1 ? last : Math.min(last, cues[beat] ?? 0);
    return { chat, phase: 'reveal', n };
  }
  if (beat <= 0) return { chat, phase: 'typing', n: plan.questions[chat]?.length ?? 0 };
  const row = Math.min(last, firstRowFrameOf(plan.frames[chat] ?? []));
  if (beat === 1) return { chat, phase: 'reveal', n: row };
  if (beat === 2) return { chat, phase: 'reveal', n: Math.min(row + 1, last) };
  return { chat, phase: 'reveal', n: last };
}

/**
 * The state `delta` beats from this one (the step control's previous and next): past a chat's last beat a tour
 * moves to the next chat's first, before its first to the previous chat's last; a story wraps within itself.
 */
export function stepBeat(
  plan: LivePlan,
  state: LiveState,
  delta: number,
  cues?: readonly number[]
): LiveState {
  const beats = beatsOf(cues);
  const chats = Math.max(1, plan.frames.length);
  // Before the first caption (-1), next is the first and previous the beat before the first.
  const at0 = captionOf(state, plan, cues);
  const flat = state.chat * beats + (at0 < 0 && delta < 0 ? 0 : at0) + delta;
  const total = chats * beats;
  const at = ((flat % total) + total) % total;
  return seekBeat(plan, Math.floor(at / beats), at % beats, cues);
}

/** The chats' timeline for the scene ring (scene-progress.ts): the stories, the constellation's player. */
export function liveTimeline(plan: LivePlan, cues?: readonly number[]): SceneTimeline<LiveState> {
  return {
    next: (s) => nextState(s, plan),
    delay: (s) => delayOf(s, plan),
    scene: (s) => `${s.chat}:${captionOf(s, plan, cues)}`,
    same: (a, b) =>
      a.chat === b.chat &&
      a.phase === b.phase &&
      a.n === b.n &&
      Boolean(a.wait) === Boolean(b.wait),
  };
}
