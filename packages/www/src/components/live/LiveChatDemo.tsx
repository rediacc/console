/**
 * The website's live chat demo: the portal's own chat parts (@rediacc/account-ui ChatBarView and
 * ChatMessageList) replaying the invented sample chats (src/data/sample-chats) on a loop, inside a ProductStage.
 *
 * The timeline lives in live-sequence.ts. The bar is a picture of the portal's input, not an input: it is inert
 * and hidden from assistive technology, so a screen reader meets the conversation through the message list
 * (with its live announcements turned off, since the loop would repeat them forever) and a hidden caption that
 * says the data is invented.
 *
 * Motion stops when the stage leaves the viewport or the tab is hidden, and never starts under
 * prefers-reduced-motion: then the first chat stays complete, every step caption shows as a list and no timer
 * runs.
 *
 * It tells one chat as a story (the vulnerability story in the home player, HomeChatPlayer.tsx), from its question.
 * The players render `LiveChat` with their own autoplay, visibility, chat count and recents (`host`), and move on
 * when the story ends (`onEnd`) or a step goes past its first or last caption (`onEdge`). The home player loads it
 * lazily (live-chat-lazy.ts): its first chat is a picture chat.
 *
 * A chat's intent (IntentCloud.tsx) shows its worry as a talk cloud while the question types and its result on
 * the caption line in the chat's last 3 s.
 * The numbered step line under the bar follows the state (live-sequence.ts captionOf, by `cues` when given). A
 * held row carries the portal's approve button (ApproveButtonSlot.tsx); when the chat resumes it, a pointer
 * presses that button and a passkey sheet signs (PasskeyMoment.tsx) before the held row switches to its result
 * in place. The parts a picture chat also draws are shared (chat-shell.tsx). Under reduced motion a one-line note says a passkey approved it (a chat whose only hold is a plain
 * approval click has no passkey, so no note). Between two passes the chat fades out and in.
 *
 * The step control under the bar (StepNav.tsx) jumps to any caption's beat of the chat shown, steps back and
 * forth and pauses; a step pauses autoplay until play is pressed
 * (use-autoplay.ts). A step past the last caption shows the chat's result, held until play or another step
 * (chat-shell.ts useResultStep). Under reduced motion nothing plays by itself and the control still steps.
 *
 * `runs` puts the chat's run animation (a shared family replaying its synthetic fixture once, ChatRunReplay.tsx)
 * under the chat's first command row, or under the row its key names (`<chat id>/<call id>`), never while that row
 * waits for its passkey; without it the rows draw alone.
 *
 * A chat with a question card is told by QuestionChat.tsx (a lazy chunk, question-chat-lazy.ts, re-exported here so
 * its dynamic import shares this chunk's preload list), which wraps this component: `decorate` adds the card's
 * beats to the plan, and `dock` draws the card above the bar in place of the plain bar.
 */
import type { ChatStep } from '@rediacc/account-ui/chat/message-steps';
import { useReducedMotion } from '@rediacc/account-ui/run-animations/useReducedMotion';
import { type ReactNode, useMemo, useRef } from 'react';
import type { SampleChat } from '../../data/sample-chats';
import type { ChatRun } from './ChatRunReplay';
import type { ChatHost } from './chat-host';
import {
  ChatBar,
  ChatNav,
  ChatRunReplay,
  ChatView,
  heldStepOf,
  passkeyHeldIn,
  useChatTimeline,
  useHoldMoment,
  usePlayPair,
  useResultStep,
} from './chat-shell';
import type { PasskeyText } from './HomeChatPlayer';
import { useIntent } from './IntentCloud';
import { continuedLine, type IntentLabels } from './intent';
import {
  beatsOf,
  captionOf,
  delayOf,
  finalState,
  firstCallIdOf,
  isHolding,
  type LivePlan,
  type LiveState,
  type LiveView,
  liveTimeline,
  nextState,
  planOf,
  type ResultPace,
  reducedState,
  restState,
  resultMsAt,
  seekBeat,
  stepBeat,
  viewOf,
} from './live-sequence';
import { fillEvents, fillMessages, fillRegions, type RegionPair } from './regions';
import type { StepCaptions } from './step-captions';
import type { Autoplay } from './use-autoplay';
import { playKeyOf, usePlayMark } from './use-region-pair';

/** What the demo needs of a sample chat (the page leaves out the maintainer notes). */
export interface LiveChat {
  id: SampleChat['id'];
  family: SampleChat['family'];
  fixture: SampleChat['fixture'];
  messages: SampleChat['messages'];
  intent?: SampleChat['intent'];
  /**
   * A question card (src/data/sample-chats `trunk`, `branches`, `typedOrder`): only QuestionChat.tsx plays it, one
   * answer's path at a time; this component alone plays `messages`, the recommended answer told as one turn.
   */
  trunk?: SampleChat['trunk'];
  branches?: SampleChat['branches'];
  typedOrder?: SampleChat['typedOrder'];
  /** The answer a path plays (question-path.ts pathChatOf). */
  path?: string;
  /** Each answer's step captions and their frames, by branch id (question-captions.ts, resolved to strings). */
  paths?: Readonly<Record<string, { items: string[]; cues: number[] }>>;
}

/** What a host's `dock` draws in place of the chat bar (QuestionChat.tsx): the timeline and the bar's look. */
export interface DockContext {
  plan: LivePlan;
  state: LiveState;
  setState: (state: LiveState) => void;
  view: LiveView;
  play: Autoplay;
  reduced: boolean;
}

// The question card's lazy player, re-exported so its dynamic import sits in this chunk and shares its preload
// list with the run families' (check:ci-client-bundle-budget counts that list in the first JavaScript).
export { preloadQuestionChat, questionChat } from './question-chat-lazy';

export interface LiveChatDemoProps {
  /** The sample chats to replay, in order (passed from the page so the island ships no schema code). */
  chats: readonly LiveChat[];
  /** The bar's placeholder. */
  placeholder: string;
  /** The line under the chat, for example "An illustration of a run; names and timings are made up." */
  caption: string;
  /** Each chat's run animation by chat id, drawn under its first command row. */
  runs?: Readonly<Record<string, ChatRun>>;
  /** The numbered step line under the bar; none by default. */
  captions?: StepCaptions;
  /** The frame index each caption starts at (live-sequence.ts captionOf); the plain four beats by default. */
  cues?: readonly number[];
  /** The passkey moment's lines and the plain approval click's label (step-captions.ts PASSKEY_TEXT). */
  passkey: PasskeyText;
  /** Per chat id: a subtitle under its first command row, and a summary card its story ends on. */
  notes?: Readonly<Record<string, ChatNotes>>;
  /** The caption line's intent labels ("Result", "Why"); a chat's intent shows only with them. */
  intentLabels?: IntentLabels;
  /**
   * A line that follows the result once it shows, for example the constellation's "Also when · <alsoWhen>"
   * (ConstellationPlayer.tsx). Its room is kept while hidden, so nothing moves when it appears.
   */
  resultNote?: { label: string; text: string };
  /** How long each chat's result holds at the end (live-sequence.ts planOf); 3 s or its reading time by default. */
  resultPace?: ResultPace;
  /** Changes the plan once built (QuestionChat.tsx adds the question card's beats). */
  decorate?: (plan: LivePlan) => LivePlan;
  /** Draws the chat bar and what docks above it, in place of the plain bar (QuestionChat.tsx's card). */
  dock?: (context: DockContext) => ReactNode;
}

/** What a player passes to `LiveChat`: the props, and the player as the chat's host. */
export type LiveChatProps = LiveChatDemoProps & { host: ChatHost };

export interface ChatNotes {
  firstRow?: string;
  summary?: { title: string; lines: readonly string[] };
}

const NO_NOTES: ChatNotes = {};

function notesOf(chat: LiveChat | undefined, notes: LiveChatDemoProps['notes']): ChatNotes {
  return (chat && notes?.[chat.id]) || NO_NOTES;
}

/** The card a story ends on: what was wrong, what changed, what the re-check found. */
function SummaryCard({ title, lines }: { title: string; lines: readonly string[] }) {
  return (
    <section className="lv-summary" aria-label={title} data-summary-card>
      <p className="lv-summary__title">{title}</p>
      <ul className="lv-summary__lines">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The line after the result (`resultNote`), one sentence: "Also useful when a new site is ready." Hidden, its
 * room kept, until the result shows.
 */
function ResultNote({ note, shown }: { note: { label: string; text: string }; shown: boolean }) {
  return (
    <p
      className="lv-also"
      data-shown={shown ? 'true' : 'false'}
      aria-hidden={shown ? undefined : true}
    >
      <span className="lv-caption__count">{note.label}</span>{' '}
      <span>{continuedLine(note.text)}</span>
    </p>
  );
}

/** The chats and runs with the move's machine pair filled (regions.ts). */
function useFilledChats(
  templates: readonly LiveChat[],
  templateRuns: LiveChatDemoProps['runs'],
  pair: RegionPair
) {
  const chats = useMemo(
    () => templates.map((c) => ({ ...c, messages: fillMessages(c.messages, pair) })),
    [templates, pair]
  );
  const runs = useMemo(() => {
    if (!templateRuns) return undefined;
    const filled = Object.entries(templateRuns).map(([id, run]) => [
      id,
      { ...run, events: fillEvents(run.events, pair) },
    ]);
    return Object.fromEntries(filled) as Record<string, ChatRun>;
  }, [templateRuns, pair]);
  return { chats, runs };
}

/**
 * What goes under a command row: the subtitle and the chat's run animation under its first row (or the row a run's
 * key names, `<chat id>/<call id>`, a question card's path), never under a row still waiting for its passkey (it
 * plays once the row switches to its result); under a held row, the approve button.
 */
function stepRenderer(
  chat: LiveChat | undefined,
  runs: LiveChatDemoProps['runs'],
  firstCall: string | undefined,
  playing: boolean,
  note: string | undefined,
  slot: (step: ChatStep) => ReactNode
): (step: ChatStep) => ReactNode {
  return (step) => {
    const run =
      runs?.[`${chat?.id}/${step.id}`] ??
      (step.id === firstCall ? runs?.[chat?.id ?? ''] : undefined);
    return (
      <>
        {note && step.id === firstCall && <p className="lv-row-note">{note}</p>}
        {run && step.state !== 'awaiting' && <ChatRunReplay run={run} playing={playing} />}
        {slot(step)}
      </>
    );
  };
}

/** The intent's words with the region names filled, and where the story stands for it (IntentCloud.tsx). */
function storyIntentOf(
  intent: LiveChat['intent'],
  pair: RegionPair,
  plan: LivePlan,
  state: LiveState
) {
  const holding = isHolding(state, plan);
  return {
    worry: intent ? fillRegions(intent.worry, pair) : undefined,
    result: intent ? fillRegions(intent.result, pair) : undefined,
    typing: state.phase === 'typing',
    final: holding || state.phase === 'fade',
    holdMs: holding ? delayOf(state, plan) : 0,
    resultMs: resultMsAt(plan, state.chat),
  };
}

/** Whether the story has a passkey moment (a plain approval click has none). */
const passkeyApprovedIn = (plan: LivePlan): boolean =>
  plan.frames.some((f) => f.some((frame) => frame.approval && passkeyHeldIn(frame.messages)));

/**
 * The chat itself, inside a player's UiRoot and strings' provider; the player (`host`) owns autoplay, visibility,
 * the chat count and the recents.
 */
export function LiveChat({
  chats: templates,
  placeholder,
  caption,
  runs: templateRuns,
  captions,
  cues,
  passkey,
  notes,
  intentLabels,
  resultNote,
  resultPace,
  decorate,
  dock,
  host,
}: LiveChatProps) {
  const [pair, markPlay] = usePlayPair(host.onFill);
  const { chats, runs } = useFilledChats(templates, templateRuns, pair);
  const plan = useMemo(() => {
    const built = planOf(chats, true, resultPace);
    return decorate ? decorate(built) : built;
  }, [chats, resultPace, decorate]);

  const viewRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { onScreen, play } = host;
  const playing = play.auto && onScreen && chats.length > 0;

  const [state, setState] = useChatTimeline<LiveState>(
    {
      next: (s) => nextState(s, plan),
      delay: (s) => delayOf(s, plan),
      fading: (s) => s.phase === 'fade',
      rest: () => restState(plan),
      final: () => finalState(plan),
      reducedStart: () => reducedState(plan),
    },
    host,
    reduced,
    playing
  );
  // A play starts where a chat's question is about to type (its loop, a recent): one pair per play.
  usePlayMark(markPlay, playKeyOf(state));

  const view = viewOf(state, plan);
  const hold = useHoldMoment(heldStepOf(view.messages), view.approval, viewRef, passkey);
  const chat = chats[state.chat];
  const ended = isHolding(state, plan) || state.phase === 'fade';
  const resultStep = useResultStep(state, ended);
  const intent = useIntent({
    ...storyIntentOf(chat?.intent, pair, plan, state),
    labels: intentLabels,
    viewRef,
    playing,
    reduced,
    asked: resultStep.asked,
  });

  const chatNotes = notesOf(chat, notes);
  const renderStep = stepRenderer(
    chat,
    runs,
    firstCallIdOf(chat?.messages ?? []),
    onScreen,
    chatNotes.firstRow,
    hold.slot
  );
  // A story ends on its summary card.
  const summary = ended ? chatNotes.summary : undefined;
  // The reduced-motion note says a passkey approved a command: only a chat that held one for the passkey shows it.
  const passkeyOnce = useMemo(() => passkeyApprovedIn(plan), [plan]);
  const timeline = useMemo(() => liveTimeline(plan, cues), [plan, cues]);
  const index = captionOf(state, plan, cues);
  const atEdge = (delta: -1 | 1) => (delta < 0 ? index <= 0 : index >= beatsOf(cues) - 1);

  return (
    <div className="lv-demo__inner" data-live-chat data-chat={chat?.id}>
      {intent.srLine}
      <ChatView
        viewRef={viewRef}
        fading={view.fading}
        messages={view.messages}
        renderStep={renderStep}
        showQuestions
        state={state}
        reduced={reduced}
        end={summary && <SummaryCard title={summary.title} lines={summary.lines} />}
        over={
          <>
            {intent.cloud}
            {hold.moment}
          </>
        }
      />
      {dock ? (
        dock({ plan, state, setState, view, play, reduced })
      ) : (
        <ChatBar value={view.value} placeholder={placeholder} running={view.running} />
      )}
      {reduced && passkeyOnce && <p className="lv-demo__note">{passkey.note}</p>}
      {captions && (
        <ChatNav
          captions={captions}
          index={index}
          host={host}
          lead={intent.lead}
          playing={playing}
          reduced={reduced}
          timeline={timeline}
          state={state}
          onState={setState}
          seek={(i) => seekBeat(plan, state.chat, i, cues)}
          step={(delta) => (atEdge(delta) ? null : stepBeat(plan, state, delta, cues))}
          result={{
            pending: intent.hasResult && !intent.resultShown,
            final: () => seekBeat(plan, state.chat, beatsOf(cues) - 1, cues),
            ask: resultStep.ask,
          }}
        />
      )}
      {resultNote && <ResultNote note={resultNote} shown={intent.resultShown} />}
      <p className="lv-replay__caption">{caption}</p>
    </div>
  );
}
