/**
 * The question card's turn in a sample chat (PLAN-question-cards Step 3), pure so it is testable without a browser
 * and shared by the server (player-chats.ts, solution-chat-loader.ts: each path's caption cues) and the lazy
 * QuestionChat.tsx (never the island's first JavaScript: check:ci-client-bundle-budget).
 *
 * A chat with a card (src/data/sample-chats: `trunk`, `branches`) plays one PATH: the trunk (the question and the
 * reply that asks), then the branch the pick chose. Before any pick the path is the chat's default: the branch of
 * its typed order when it has one (the simulated person types it), else the recommended option's.
 *
 * The frames of a path are the chat's frames (live-sequence.ts framesOf) with the card's two beats:
 * - asking (the reply complete, the card docked above the bar, its cue asking the visitor to pick an answer): it holds the
 *   reading time of the reply's last words, the question and every option's title and example line, at least 5 s
 *   (blind panel QC: the answer came before the options could be read);
 * - picking (the same messages): nobody clicked, so the cue says the demo answers ("Picking the recommended
 *   answer"), then the simulated pointer moves to the default option and clicks it, or types the order into
 *   "Something else" and submits it.
 * Then the answer (the person's message, drawn as the answered record) and the branch's replies. Both card beats
 * carry their own time (`ms`): no turn runs while the card waits, and the tour's pace never cuts them. The
 * reply's frames before the asking one carry no card: it shows only once the reply is complete.
 */
import type { AiQuestion } from '@rediacc/shared/ai/question';
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import {
  type ChatFrame,
  framesOf,
  LIVE_READING,
  type LivePlan,
  type LiveState,
  readingMsOf,
} from './live-sequence';

/** What one pick plays (the sample chat's branch, src/data/sample-chats ChatBranch). */
export interface AskBranch {
  result: string;
  messages: AiMessageBody[];
}

/** The fields of a chat the card reads. */
export interface AskingChat {
  id: string;
  messages: AiMessageBody[];
  intent?: { worry: string; result: string; alternates?: string[]; alsoWhen?: string };
  trunk?: AiMessageBody[];
  branches?: Readonly<Record<string, AskBranch>>;
  typedOrder?: { text: string; branch: string };
  /** The branch the path plays (set by pathChatOf). */
  path?: string;
}

/**
 * A frame of a path, with the card's beat when it shows: the chat's card asking and picking, or a follow-up card of
 * the answer (the fix's approval scope, the copy's network, a data-loss step) shown docked with the answer the
 * path plays marked (`follow`).
 */
export interface AskFrame extends ChatFrame {
  ask?: 'asking' | 'picking' | 'follow';
}

/** The card's beats, in milliseconds. */
export const ASK_TIMING = {
  /**
   * The asking beat's bounds: the card's reading time, at least 5 s (operator decision, 2026-12-13, raised after
   * the blind panel QC) and at most 15 s, so an idle visitor still sees the demo move on.
   */
  askMin: 5000,
  askMax: 15000,
  /**
   * The cue first says the demo answers; then the pointer glides to the option (700 ms, the passkey moment's
   * glide, live.css .lv-moment__pointer) and presses it.
   */
  move: 600,
  press: 1400,
  /** The option shows picked, then the beat ends and the answer appears. */
  select: 1500,
  pick: 2200,
  /** The typed order: the pointer presses the field, the text types, the pointer presses Submit. */
  typeStart: 1500,
  perChar: 45,
  submitMove: 100,
  submitPress: 800,
  submitEnd: 1100,
} as const;

const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

/** The chat's one question, when it has a card. */
export function askedOf(chat: Pick<AskingChat, 'trunk'>): AiQuestion | undefined {
  return chat.trunk?.at(-1)?.question?.questions[0];
}

/** The option label a branch answers, or undefined for the typed order. */
function pickOf(branch: AskBranch): string | undefined {
  return branch.messages[0]?.questionAnswer?.answers[0]?.selected[0];
}

/** The branch id of each option, in the card's order (undefined where no branch answers it). */
export function optionBranchesOf(chat: AskingChat): (string | undefined)[] {
  const entries = Object.entries(chat.branches ?? {});
  return (askedOf(chat)?.options ?? []).map(
    (option) => entries.find(([, b]) => pickOf(b) === option.label)?.[0]
  );
}

/** The option index the card recommends (-1 for none). */
export function recommendedIndexOf(chat: AskingChat): number {
  return askedOf(chat)?.options.findIndex((o) => o.recommended === true) ?? -1;
}

/**
 * Whether the chat has a typed order (the "Something else" field types it when the visitor presses the field). It
 * is never the default: the demo itself always picks the recommended option (cards v2, 2026-12-14: the fix card's
 * own answer is the skip with a reason, which must not play by itself).
 */
export function typesOrder(chat: AskingChat): boolean {
  const branch = chat.typedOrder?.branch;
  return branch !== undefined && chat.branches?.[branch] !== undefined;
}

/** Whether `branch` is the chat's typed order (its picking beat types the order instead of clicking). */
export function typedBranch(chat: AskingChat, branch: string | undefined): boolean {
  return branch !== undefined && typesOrder(chat) && chat.typedOrder?.branch === branch;
}

/** The branch a path plays when nobody picks: the recommended option's, else the first. */
export function defaultBranchOf(chat: AskingChat): string | undefined {
  const recommended = optionBranchesOf(chat)[recommendedIndexOf(chat)];
  return recommended ?? Object.keys(chat.branches ?? {})[0];
}

/**
 * The chat as one path plays it: the trunk and the branch's messages, the branch's result as the intent's result.
 * An unknown branch plays the default; a chat without a card is returned as it is.
 */
export function pathChatOf<C extends AskingChat>(chat: C, branch?: string): C & { path?: string } {
  const { trunk, branches } = chat;
  if (!trunk || !branches) return chat;
  const id = branch && branches[branch] ? branch : defaultBranchOf(chat);
  const chosen = id ? branches[id] : undefined;
  if (!id || !chosen) return chat;
  return {
    ...chat,
    messages: [...trunk, ...chosen.messages],
    ...(chat.intent ? { intent: { ...chat.intent, result: chosen.result } } : {}),
    path: id,
  };
}

/** How long the picking beat runs for a path: a click, or the typed order and its Submit. */
export function pickingMsOf(chat: AskingChat, branch?: string): number {
  if (!typedBranch(chat, branch)) return ASK_TIMING.pick;
  return typedEndOf(chat.typedOrder?.text.length ?? 0) + ASK_TIMING.submitEnd;
}

/** When the typed order's last character is in the field. */
export function typedEndOf(chars: number): number {
  return ASK_TIMING.typeStart + chars * ASK_TIMING.perChar;
}

/**
 * The asking frame of a chat's frames: the last frame of the first reply that asks (-1 without a card). A later
 * reply of an answer may ask a follow-up card (the fix's approval scope and egress, a data-loss step): askFramesOf
 * docks it for its reading time with the path's answer marked (cards fix 2026-12-14, item 3: "Asking a question"
 * alone hid what was asked).
 */
export function askingIndexOf(frames: readonly ChatFrame[]): number {
  const first = frames.findIndex((f) => f.messages.at(-1)?.question !== undefined);
  if (first < 0) return -1;
  const count = frames[first]?.messages.length;
  let at = first;
  while (frames[at + 1]?.messages.length === count) at += 1;
  return at;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The asking beat's time: the reply's last words, the question and each option's title and example line, read. */
export function askingMsOf(frames: readonly ChatFrame[], at: number): number {
  const question = frames[at]?.messages.at(-1)?.question?.questions[0];
  const options = (question?.options ?? []).flatMap((o) => [o.label, o.description ?? '']);
  const text = [question?.question ?? '', ...options];
  const read = readingMsOf(frames, at) + words(text.join(' ')) * LIVE_READING.perWord;
  return clamp(read, ASK_TIMING.askMin, ASK_TIMING.askMax);
}

/** A frame whose newest message is the asking reply still being written, without its card. */
function withoutCard(frame: ChatFrame): ChatFrame {
  const last = frame.messages.at(-1);
  if (!last?.question) return frame;
  const { question: droppedCard, ...rest } = last;
  return { ...frame, messages: [...frame.messages.slice(0, -1), rest] };
}

/**
 * A chat's frames with the card's two beats, and a follow-up card's frame (its asking reply, complete: each is one
 * step) held for its reading time (no change without a card).
 */
export function askFramesOf(frames: readonly ChatFrame[], pickingMs: number): AskFrame[] {
  const at = askingIndexOf(frames);
  if (at < 0) return [...frames];
  const asking: AskFrame = { ...frames[at], messages: frames[at]?.messages ?? [] };
  return [
    ...frames.slice(0, at).map(withoutCard),
    { ...asking, ask: 'asking', ms: askingMsOf(frames, at) },
    { ...asking, ask: 'picking', ms: pickingMs },
    ...frames
      .slice(at + 1)
      .map(
        (f, i): AskFrame =>
          f.messages.at(-1)?.question
            ? { ...f, ask: 'follow', ms: askingMsOf(frames, at + 1 + i) }
            : f
      ),
  ];
}

/** A plan with the card's beats in each chat's frames (LiveChatDemo.tsx `decorate`). */
export function askPlanOf(plan: LivePlan, pickingMs: number): LivePlan {
  return { ...plan, frames: plan.frames.map((frames) => askFramesOf(frames, pickingMs)) };
}

/** The frames a chat's path plays, card beats included (the server's caption cues, a pick's end frame). */
export function pathFramesOf(chat: AskingChat, branch?: string): AskFrame[] {
  const path = pathChatOf(chat, branch);
  return askFramesOf(framesOf(path.messages), pickingMsOf(chat, path.path));
}

/** The asking frame of a path's frames, card beats included (-1 without a card). */
export function askAtOf(frames: readonly AskFrame[]): number {
  return frames.findIndex((f) => f.ask === 'asking');
}

/** The card's beat the state shows, if any. */
export function askBeatOf(plan: LivePlan, state: LiveState): AskFrame['ask'] {
  if (state.phase !== 'reveal') return undefined;
  return (plan.frames[state.chat]?.[state.n] as AskFrame | undefined)?.ask;
}

/**
 * The state after a pick: the answer appears (the frame after the picking beat); under reduced motion the
 * branch's end frame (`endFrame`, the path's last index).
 */
export function pickedStateOf(
  plan: LivePlan,
  chat: number,
  reduced: boolean,
  endFrame: number
): LiveState {
  if (reduced) return { chat, phase: 'reveal', n: endFrame };
  const at = askAtOf(plan.frames[chat] ?? []);
  return { chat, phase: 'reveal', n: at + 2 };
}

/** The option a key picks: "1" to the option count; undefined for any other key. */
export function optionAtKey(key: string, count: number): number | undefined {
  const n = Number(key);
  return Number.isInteger(n) && n >= 1 && n <= count ? n - 1 : undefined;
}

/**
 * A caption's anchor on a path's frames: the card's asking beat, the answer, a command row's first frame
 * (`row:<tool call id>`), the held row, the passkey moment, the row switched to its result, or the end.
 */
export type CueAnchor =
  | 'asking'
  | 'answered'
  | 'held'
  | 'approval'
  | 'resolved'
  | 'end'
  | 'lastHeld'
  | 'lastApproval'
  | `ask:${string}`
  | `row:${string}`;

const hasCall = (frame: ChatFrame, id: string): boolean =>
  frame.messages.some((m) =>
    (m.steps ?? []).some((s) => (s.calls ?? []).some((c) => c.toolCallId === id))
  );

/** The frame an anchor names on a path's frames; -1 when the path has none. */
export function cueOf(frames: readonly AskFrame[], anchor: CueAnchor): number {
  const asking = askAtOf(frames);
  if (anchor === 'asking') return asking;
  if (anchor === 'answered') return asking < 0 ? -1 : asking + 2;
  if (anchor === 'end') return frames.length - 1;
  if (anchor === 'held' || anchor === 'approval' || anchor === 'resolved')
    return frames.findIndex((f) => f[anchor] === true);
  // A path with two holds (the fix's click on the copy, then the passkey on production): the second's beats.
  if (anchor === 'lastHeld') return frames.findLastIndex((f) => f.held === true);
  if (anchor === 'lastApproval') return frames.findLastIndex((f) => f.approval === true);
  // A follow-up card of an answer (its tool call id): the first frame its asking reply shows.
  if (anchor.startsWith('ask:')) {
    const card = anchor.slice('ask:'.length);
    return frames.findIndex((f) => f.messages.at(-1)?.question?.toolCallId === card);
  }
  const id = anchor.slice('row:'.length);
  return frames.findIndex((f) => hasCall(f, id));
}

/** What the simulated pointer does on the picking beat, merged in order (QuestionChat.tsx). */
export interface PickAct {
  /** Where the pointer is: an option row, the "Something else" field, its Submit button; none at the start. */
  aim?: 'option' | 'other' | 'submit';
  pressing: boolean;
  /** The option shows picked (or the order submitted). */
  picked: boolean;
  /** Characters of the typed order in the field. */
  chars: number;
}

export const IDLE_ACT: PickAct = { pressing: false, picked: false, chars: 0 };

/**
 * The picking beat's script, in milliseconds from its start: the pointer glides to the default option and presses
 * it; for a typed order it presses the field, the order types, then it presses Submit. The last step lands inside
 * the beat (pickingMsOf).
 */
export function pickScript(typed: boolean, chars: number): { at: number; act: Partial<PickAct> }[] {
  const T = ASK_TIMING;
  if (!typed) {
    return [
      { at: T.move, act: { aim: 'option' } },
      { at: T.press, act: { pressing: true } },
      { at: T.select, act: { picked: true } },
      { at: T.select + 250, act: { pressing: false } },
    ];
  }
  const end = typedEndOf(chars);
  const typing = Array.from({ length: chars }, (_, i) => ({
    at: T.typeStart + (i + 1) * T.perChar,
    act: { chars: i + 1 },
  }));
  return [
    { at: T.move, act: { aim: 'other' } },
    { at: T.press, act: { pressing: true } },
    { at: T.typeStart, act: { pressing: false } },
    ...typing,
    { at: end + T.submitMove, act: { aim: 'submit' } },
    { at: end + T.submitPress, act: { pressing: true } },
    { at: end + T.submitPress + 100, act: { pressing: false, picked: true } },
  ];
}

/**
 * Plays a pick script with the given timer functions (the window's, or a test's fake ones): each step's act is
 * applied at its time. Returns the stop function.
 */
export function runScript(
  script: readonly { at: number; act: Partial<PickAct> }[],
  apply: (act: Partial<PickAct>) => void,
  timers: Pick<typeof globalThis, 'setTimeout' | 'clearTimeout'> = globalThis
): () => void {
  const ids = script.map(({ at, act }) => timers.setTimeout(() => apply(act), at));
  return () => {
    for (const id of ids) timers.clearTimeout(id);
  };
}
