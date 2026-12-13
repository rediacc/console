/**
 * The timeline of the website's live chat demo (LiveChatDemo.tsx), pure so it is testable without a browser.
 *
 * Per sample chat: the question types into the bar one character at a time, the bar clears ("sent"), the user
 * bubble appears, then each assistant reply grows one model step at a time (a command row, then the sentence the
 * model wrote after it), the finished chat holds, and the next chat starts. The last chat loops to the first.
 *
 * The first state is the first chat complete and holding: the server renders it (so the page has a real
 * conversation before any script runs), reduced motion keeps it with no timers, and with motion it holds once
 * before the next chat types, so hydration never swaps a full chat for an empty one.
 */
import type { AiMessageBody } from '@rediacc/shared/ai/seal';

/** `typing`: `n` characters of the question are in the bar. `reveal`: frame `n` of the chat is shown. */
export interface LiveState {
  chat: number;
  phase: 'typing' | 'reveal';
  n: number;
}

/** Milliseconds per beat. */
export const LIVE_TIMING = {
  /** Before the first character, with the empty bar showing its placeholder. */
  typeStart: 600,
  /** Per typed character. */
  perChar: 35,
  /** After the last character, before the bar clears and the bubble appears. */
  send: 450,
  /** After the user bubble, before the first reply step. */
  think: 1000,
} as const;

/**
 * Reading time, not a fixed beat (operator feedback 2026-12-13: some frames were gone before they could be read).
 * A frame stays up for what it newly added: about 215 words a minute for text and a fixed glance per command
 * row, inside a floor and a ceiling. The finished chat holds for its last addition plus a base, so a long reply
 * gets longer than a one-line answer.
 */
export const LIVE_READING = {
  /** Per newly shown word of reply text (about 215 words a minute). */
  perWord: 280,
  /** Per newly shown command row (read as a unit: command, badge, rows). */
  perRow: 1600,
  /** Bounds of one reply step. */
  stepMin: 1200,
  stepMax: 7000,
  /** The finished chat: base plus its last addition, inside these bounds. */
  holdBase: 2200,
  holdMin: 3500,
  holdMax: 11000,
} as const;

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
export function readingMsOf(frames: readonly AiMessageBody[][], n: number): number {
  const now = contentOf(frames[n] ?? []);
  const before = n > 0 ? contentOf(frames[n - 1] ?? []) : { words: 0, rows: 0 };
  return (
    Math.max(0, now.words - before.words) * LIVE_READING.perWord +
    Math.max(0, now.rows - before.rows) * LIVE_READING.perRow
  );
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/**
 * An assistant reply cut after its first `k` model steps, with the text those steps wrote (their `textChars`).
 * Run refs stay whole: a row is drawn only for a call in a kept step, so later calls stay hidden.
 */
export function partialReply(body: AiMessageBody, k: number): AiMessageBody {
  const steps = body.steps ?? [];
  if (body.role !== 'assistant' || k >= steps.length) return body;
  const kept = steps.slice(0, k);
  const chars = kept.reduce((sum, step) => sum + (step.textChars ?? 0), 0);
  return { ...body, text: body.text.slice(0, chars), steps: kept };
}

/**
 * The frames of one chat, in order: the user's first message alone, then each later message added and each
 * assistant reply growing step by step. The last frame is the whole chat.
 */
export function framesOf(messages: readonly AiMessageBody[]): AiMessageBody[][] {
  const frames: AiMessageBody[][] = [];
  const done: AiMessageBody[] = [];
  for (const message of messages) {
    const count = message.role === 'assistant' ? (message.steps?.length ?? 0) : 0;
    for (let k = 1; k < count; k++) frames.push([...done, partialReply(message, k)]);
    done.push(message);
    frames.push([...done]);
  }
  return frames;
}

/** The first question of a chat, the text the bar types. */
export function questionOf(messages: readonly AiMessageBody[]): string {
  return messages.find((m) => m.role === 'user')?.text ?? '';
}

/** The first chat complete: what the server renders, reduced motion keeps, and motion starts from. */
export function initialState(frames: readonly AiMessageBody[][][]): LiveState {
  return { chat: 0, phase: 'reveal', n: Math.max(0, (frames[0]?.length ?? 1) - 1) };
}

/** Whether the state shows the finished chat. */
export function isHolding(state: LiveState, frames: readonly AiMessageBody[][][]): boolean {
  return state.phase === 'reveal' && state.n >= (frames[state.chat]?.length ?? 1) - 1;
}

/** The state after this one. */
export function nextState(
  state: LiveState,
  frames: readonly AiMessageBody[][][],
  questions: readonly string[]
): LiveState {
  if (state.phase === 'typing') {
    return state.n < (questions[state.chat]?.length ?? 0)
      ? { ...state, n: state.n + 1 }
      : { chat: state.chat, phase: 'reveal', n: 0 };
  }
  if (!isHolding(state, frames)) return { ...state, n: state.n + 1 };
  return { chat: (state.chat + 1) % Math.max(1, frames.length), phase: 'typing', n: 0 };
}

/** How long the state shows before `nextState`. */
export function delayOf(
  state: LiveState,
  frames: readonly AiMessageBody[][][],
  questions: readonly string[]
): number {
  if (state.phase === 'typing') {
    if (state.n === 0) return LIVE_TIMING.typeStart;
    return state.n < (questions[state.chat]?.length ?? 0) ? LIVE_TIMING.perChar : LIVE_TIMING.send;
  }
  const chat = frames[state.chat] ?? [];
  if (isHolding(state, frames)) {
    return clamp(
      LIVE_READING.holdBase + readingMsOf(chat, state.n),
      LIVE_READING.holdMin,
      LIVE_READING.holdMax
    );
  }
  if (state.n === 0) return LIVE_TIMING.think;
  return clamp(readingMsOf(chat, state.n), LIVE_READING.stepMin, LIVE_READING.stepMax);
}

/** What the state draws: the bar's text, the messages, and whether a turn is running (Send shows as Stop). */
export function viewOf(
  state: LiveState,
  frames: readonly AiMessageBody[][][],
  questions: readonly string[]
): { value: string; messages: AiMessageBody[]; running: boolean } {
  if (state.phase === 'typing') {
    return { value: (questions[state.chat] ?? '').slice(0, state.n), messages: [], running: false };
  }
  return {
    value: '',
    messages: frames[state.chat]?.[state.n] ?? [],
    running: !isHolding(state, frames),
  };
}

/** The tool call id of a chat's first command row (the first call of its first assistant reply), if any. */
export function firstCallIdOf(messages: readonly AiMessageBody[]): string | undefined {
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    for (const step of message.steps ?? []) {
      const id = step.calls?.[0]?.toolCallId;
      if (id) return id;
    }
  }
  return undefined;
}
