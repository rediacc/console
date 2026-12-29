/**
 * The timeline of a home player chat told with a run picture (TabChatDemo.tsx), pure so it is testable without a browser
 * (operator feedback, round 2: "Users must understand it's a chat thing ... someone should trigger them").
 *
 * The question types into the bar and sends, the assistant says one short line, the command row appears with
 * the large run picture under it and plays its track (replay-sequence.ts: each caption tied to a state of the
 * picture), and only once the picture has settled does the reply's closing text appear. The finished chat holds,
 * fades out and the question types again.
 *
 * The reply has three model steps: the short line, the command, the closing text (src/data/sample-chats).
 *
 * A command that waits for an approval (the move: a live repo waits for the passkey) is told as the story chats tell
 * it: the chat's first reply ends on the held call, a second reply resumes it under the same tool call id
 * (chat-beats.ts resumeHeld). After the short line the held row shows with its approve button (`held`), the passkey
 * moment presses it (`approve`), and the row switches in place to its result, with the picture under it (`run`);
 * the resumed reply's text is the closing text.
 *
 * A tab may tell more after its picture settles: `after` lists the hold of each later step (the Fork tab's two
 * browser windows, fork-windows.ts FORK_STEP_MS). Their captions follow the picture's own in the step control.
 *
 * A chat with an intent (intent.ts) starts typing after its worry's cloud has faded in and paused (about 1.6 s),
 * and holds its finished chat long enough for its last caption and then the 3 s result. Under reduced motion it
 * opens on its question typed in full beside the worry (reducedTab).
 */
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import { LIVE_READING, LIVE_TIMING, partialReply, questionOf, resumeHeld } from './chat-beats';
import { finalHoldOf, INTENT_TIMING, typeStartOf } from './intent';
import {
  captionAt,
  positionsOf,
  REPLAY_TIMING,
  type ReplayTrack,
  replayDelay,
} from './replay-sequence';
import type { SceneTimeline } from './scene-progress';

/** What the chat shows before its answer: the short line, the held row (a held command only), the running row. */
export interface TabShown {
  line: AiMessageBody[];
  held?: AiMessageBody[];
  run: AiMessageBody[];
  /** The words of the short line and of the closing text (their reading holds). */
  lineWords: number;
  closingWords: number;
}

export interface TabPlan {
  question: string;
  /** The finished chat: the question and the reply (with a held command, its two replies). */
  messages: readonly AiMessageBody[];
  shown: TabShown;
  track: ReplayTrack;
  /** The hold of each step told after the picture settled, in ms; empty for most tabs. */
  after: readonly number[];
  /** The chat carries an intent (its worry's cloud and its result). */
  intent: boolean;
  /** How long its result shows at the end (intent.ts resultMsOf); 3 s by default. */
  resultMs: number;
}

/**
 * `typing`: `n` characters in the bar. `sent`: the bubble, the turn running. `line`: the assistant's short line.
 * `held`: the command row waits for its approval. `approve`: the passkey moment presses its approve button. `run`: the command row with the picture at track position `pos`. `answer`: the closing text, the picture
 * settled. `after`: the later step `beat` (TabPlan.after) in place of the settled picture. `fade`: the finished
 * chat fades out.
 */
export interface TabState {
  phase: 'typing' | 'sent' | 'line' | 'held' | 'approve' | 'run' | 'answer' | 'after' | 'fade';
  n: number;
  pos: number;
  beat: number;
  /**
   * The first frame at rest (restTab): the question already in the bar beside the worry. It holds for the worry's
   * fade in and pause, then sends; a loop's next play types the question again from nothing.
   */
  rest?: boolean;
  /** At rest, the question shows as already asked, and the bar is empty (the player's first play, restTab). */
  asked?: boolean;
}

export const TAB_TIMING = {
  /** The bubble, before the assistant's line. */
  sent: 1500,
  /** The line, before the command row. */
  line: 1800,
  /** The settled picture, before the closing text (the families settle in 1.2 s). */
  settled: 2500,
  /** The finished chat. */
  answer: 4500,
  /** The closing text, before the later steps take the picture's place. */
  answerBeforeAfter: 2500,
  /** The least time per event of the picture. */
  stepMs: 250,
  /** The longest reading hold of the line and of the finished chat (F5 review, item 4). */
  readMax: 8000,
} as const;

const wordsOf = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/**
 * What the chat shows before its answer. One reply: its first step, then its first two. A held command (a first
 * reply ending on the held call, a second resuming it): the first reply's line, the first reply whole (the held
 * row), then that reply with the row switched to its result; the second reply's text closes.
 */
export function tabShownOf(messages: readonly AiMessageBody[]): TabShown {
  const [question, reply, resumes] = messages;
  if (!question || !reply) return { line: [], run: [], lineWords: 0, closingWords: 0 };
  const line = partialReply(reply, 1);
  const lineWords = wordsOf(line.text);
  const resumed = resumes ? resumeHeld([question, reply], resumes) : undefined;
  if (resumed && resumes) {
    return {
      line: [question, line],
      held: [question, reply],
      run: resumed.done,
      lineWords,
      closingWords: wordsOf(resumes.text),
    };
  }
  return {
    line: [question, line],
    run: [question, partialReply(reply, 2)],
    lineWords,
    closingWords: wordsOf(reply.text.slice(partialReply(reply, 2).text.length)),
  };
}

export function tabPlanOf(
  messages: readonly AiMessageBody[],
  track: ReplayTrack,
  after: readonly number[] = [],
  intent = false,
  resultMs: number = INTENT_TIMING.resultMs
): TabPlan {
  const shown = tabShownOf(messages);
  return { question: questionOf(messages), messages, shown, track, after, intent, resultMs };
}

/** A hold of at least `least`, longer when its `words` take longer to read (LIVE_READING.perWord). */
function readHold(least: number, words: number, base = 0): number {
  return Math.max(least, Math.min(TAB_TIMING.readMax, base + words * LIVE_READING.perWord));
}

export function initialTab(): TabState {
  return { phase: 'typing', n: 0, pos: 0, beat: 0 };
}

/**
 * The first frame, what the server renders and a stage scrolled back into view shows (pages review 2026-12-14:
 * an empty bar under the worry read as a blank panel at rest): with an intent, the question in full beside the
 * worry, as reduced motion opens; else the question typing from nothing. `opening`: the first thing a visitor sees,
 * where the chat starts with the question as asked (operator decision 2026-12-29); it plays on like any other.
 */
export function restTab(plan: TabPlan, opening = false): TabState {
  if (!plan.intent) return initialTab();
  const rest: TabState = { phase: 'typing', n: plan.question.length, pos: 0, beat: 0, rest: true };
  return opening ? { ...rest, asked: true } : rest;
}

const lastPos = (plan: TabPlan) => positionsOf(plan.track) - 1;

/** The finished chat, the picture settled. */
function answerOf(plan: TabPlan): TabState {
  return { phase: 'answer', n: plan.question.length, pos: lastPos(plan), beat: 0 };
}

/** The finished chat at its last step: what reduced motion shows. */
export function finalTab(plan: TabPlan): TabState {
  const done = answerOf(plan);
  return plan.after.length > 0 ? { ...done, phase: 'after', beat: plan.after.length - 1 } : done;
}

/** After the short line: the held row and the passkey moment when the command waits, then the picture runs. */
function afterLine(state: TabState, plan: TabPlan): TabState {
  if (state.phase === 'line' && plan.shown.held) return { ...state, phase: 'held' };
  if (state.phase === 'held') return { ...state, phase: 'approve' };
  return { ...state, phase: 'run', pos: 0 };
}

export function nextTab(state: TabState, plan: TabPlan): TabState {
  switch (state.phase) {
    case 'typing':
      return state.n < plan.question.length
        ? { ...state, n: state.n + 1 }
        : { phase: 'sent', n: state.n, pos: state.pos, beat: state.beat };
    case 'sent':
      return { ...state, phase: 'line' };
    case 'line':
    case 'held':
    case 'approve':
      return afterLine(state, plan);
    case 'run':
      return state.pos < lastPos(plan)
        ? { ...state, pos: state.pos + 1 }
        : { ...state, phase: 'answer' };
    case 'answer':
      return plan.after.length > 0
        ? { ...state, phase: 'after', beat: 0 }
        : { ...state, phase: 'fade' };
    case 'after':
      return state.beat < plan.after.length - 1
        ? { ...state, beat: state.beat + 1 }
        : { ...state, phase: 'fade' };
    case 'fade':
      return initialTab();
  }
}

/** The finished chat's hold, the state its result shows in (isFinalTab): its closing text read, then the result. */
export function finalHoldMsOf(plan: TabPlan): number {
  const last = plan.after.at(-1);
  const answer = readHold(TAB_TIMING.answer, plan.shown.closingWords, LIVE_READING.holdBase);
  return finalHoldOf(last ?? answer, plan.intent, plan.resultMs);
}

/** The state is the finished chat's last hold (or its fade): a chat's result shows in its last 3 s. */
export function isFinalTab(state: TabState, plan: TabPlan): boolean {
  if (state.phase === 'fade') return true;
  if (plan.after.length > 0) return state.phase === 'after' && state.beat >= plan.after.length - 1;
  return state.phase === 'answer';
}

/**
 * What reduced motion opens on: with an intent, the question typed in full beside the worry (the step control
 * reaches the rest); else the finished chat.
 */
export function reducedTab(plan: TabPlan): TabState {
  if (!plan.intent) return finalTab(plan);
  return { phase: 'typing', n: plan.question.length, pos: 0, beat: 0 };
}

/** The bar's beat: the worry's hold first (and at rest), then each character, then the send. */
function typingDelayOfTab(state: TabState, plan: TabPlan): number {
  if (state.n === 0 || state.rest) return typeStartOf(LIVE_TIMING.typeStart, plan.intent);
  return state.n < plan.question.length ? LIVE_TIMING.perChar : LIVE_TIMING.send;
}

export function delayOfTab(state: TabState, plan: TabPlan): number {
  switch (state.phase) {
    case 'typing':
      return typingDelayOfTab(state, plan);
    case 'sent':
      return TAB_TIMING.sent;
    case 'line':
      return readHold(TAB_TIMING.line, plan.shown.lineWords);
    case 'held':
      return LIVE_TIMING.waiting;
    case 'approve':
      return LIVE_TIMING.approval;
    case 'run':
      return replayDelay({ pos: state.pos, fading: false }, plan.track, {
        ...REPLAY_TIMING,
        stepMs: TAB_TIMING.stepMs,
        holdMs: TAB_TIMING.settled,
      });
    case 'answer':
      return plan.after.length > 0
        ? readHold(TAB_TIMING.answerBeforeAfter, plan.shown.closingWords)
        : finalHoldMsOf(plan);
    case 'after':
      return state.beat >= plan.after.length - 1
        ? finalHoldMsOf(plan)
        : (plan.after[state.beat] ?? TAB_TIMING.answer);
    case 'fade':
      return LIVE_TIMING.fade;
  }
}

/**
 * What the state draws: the bar's text, the messages, a turn running, the picture's position, a fade, the later
 * step shown in the picture's place (-1 for none), and the passkey moment over a held row (`approval`).
 */
export function viewOfTab(
  state: TabState,
  plan: TabPlan
): {
  value: string;
  messages: AiMessageBody[];
  running: boolean;
  pos: number;
  fading: boolean;
  beat: number;
  approval: boolean;
} {
  const [question, reply] = plan.messages;
  const base = { value: '', running: true, pos: 0, fading: false, beat: -1, approval: false };
  if (!question || !reply) return { ...base, messages: [...plan.messages] };
  const { shown } = plan;
  switch (state.phase) {
    case 'typing':
      if (state.asked) return { ...base, messages: [question], running: false };
      return { ...base, value: plan.question.slice(0, state.n), messages: [], running: false };
    case 'sent':
      return { ...base, messages: [question] };
    case 'line':
      return { ...base, messages: shown.line };
    case 'held':
    case 'approve':
      return {
        ...base,
        messages: shown.held ?? shown.line,
        approval: state.phase === 'approve',
      };
    case 'run':
      return { ...base, messages: shown.run, pos: state.pos };
    default:
      return {
        ...base,
        messages: [...plan.messages],
        running: false,
        pos: lastPos(plan),
        fading: state.phase === 'fade',
        beat:
          state.phase === 'after' || (state.phase === 'fade' && plan.after.length > 0)
            ? state.beat
            : -1,
      };
  }
}

/**
 * The caption shown: none (-1, the intro line) until the picture plays, then the picture's own, then the later
 * steps' (F5 review, item 1: the first caption, about the picture, showed over the worry's cloud).
 */
export function captionOfTab(state: TabState, plan: TabPlan): number {
  const own = plan.track.anchors.length;
  if (state.phase === 'run') return captionAt(plan.track, state.pos);
  if (state.phase === 'answer') return own - 1;
  if (state.phase === 'after') return own + state.beat;
  if (state.phase === 'fade') return own - 1 + (plan.after.length > 0 ? state.beat + 1 : 0);
  return -1;
}

/**
 * The state that shows caption `i` (the step control's jump): its picture state; the picture's last one with the
 * answer; a later step's in the picture's place.
 */
export function seekTab(plan: TabPlan, i: number): TabState {
  const own = plan.track.anchors.length;
  const n = own + plan.after.length;
  const at = ((i % n) + n) % n;
  if (at >= own) return { ...answerOf(plan), phase: 'after', beat: at - own };
  if (at === own - 1) return answerOf(plan);
  return { phase: 'run', n: plan.question.length, pos: plan.track.anchors[at] ?? 0, beat: 0 };
}

/** The picture is still moving: the row's pill reads Running. */
export function isRunning(state: TabState, plan: TabPlan): boolean {
  return state.phase === 'run' && state.pos < lastPos(plan);
}

/** A picture chat's timeline for the scene ring (scene-progress.ts). */
export function tabTimeline(plan: TabPlan): SceneTimeline<TabState> {
  return {
    next: (s) => nextTab(s, plan),
    delay: (s) => delayOfTab(s, plan),
    scene: (s) => String(captionOfTab(s, plan)),
    same: (a, b) => a.phase === b.phase && a.n === b.n && a.pos === b.pos && a.beat === b.beat,
  };
}
