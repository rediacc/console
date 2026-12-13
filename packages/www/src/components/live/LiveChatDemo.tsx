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
 * `story` tells the first chat alone (the vulnerability story in the home player, HomeChatPlayer.tsx), from its
 * question; otherwise the chats play in turn (the /ai hero). The home player renders the inner `LiveChat` with its
 * own autoplay, visibility, chat count and recents, and moves on when the story ends (`onEnd`) or a step goes past
 * its first or last caption (`onEdge`).
 *
 * A chat's intent (IntentCloud.tsx) shows its worry as a talk cloud while the question types and its result on
 * the caption line in the chat's last 3 s.
 * The numbered step line under the bar follows the state (live-sequence.ts captionOf, by `cues` when given). A
 * held row carries the portal's approve button (ApproveButtonSlot.tsx); when the chat resumes it, a pointer
 * presses that button and a passkey sheet signs (PasskeyMoment.tsx) before the held row switches to its result
 * in place. Under reduced motion a one-line note says a passkey approved it. Between two passes the chat fades
 * out and in.
 *
 * `unlock` opens a tour on the locked config, as the portal's chat sends nothing until the config is unlocked:
 * the portal's locked notice and unlock choice (UnlockGate.tsx), a pointer pressing "Unlock with passkey" and the
 * passkey sheet, then the first question types. Once per page view: the loop comes back to the first question,
 * never to the lock. Reduced motion skips it with the rest of the motion.
 *
 * The step control under the bar (StepNav.tsx) jumps to any caption's beat of the chat shown, steps back and
 * forth (across chats in a tour, under "Chat 1 of 4") and pauses; a step pauses autoplay until play is pressed
 * (use-autoplay.ts). Under reduced motion nothing plays by itself and the control still steps.
 *
 * `renderAnimation` puts content under a command row; without it, `runs` puts each chat's run animation (a
 * shared family replaying its synthetic fixture once, ChatRunReplay.tsx) under the chat's first command row, or
 * under the row its key names (`<chat id>/<call id>`), never while that row waits for its passkey; with neither the
 * rows draw alone.
 *
 * A chat with a question card is told by QuestionChat.tsx (a lazy chunk, question-chat-lazy.ts, re-exported here so
 * its dynamic import shares this chunk's preload list), which wraps this component: `decorate` adds the card's
 * beats to the plan, and `dock` draws the card above the bar in place of the plain bar.
 */
// Deep paths, never the package index: the index also re-exports AssistantText (markdown through streamdown,
// and zod schemas built at load by @rediacc/shared/ai/suggestion), which bundlers keep as a side effect.
import { ChatBarView } from '@rediacc/account-ui/chat/ChatBarView';
import { ChatMessageList } from '@rediacc/account-ui/chat/ChatMessageList';
import { type ChatStep, chatStepsOf } from '@rediacc/account-ui/chat/message-steps';
import { UiI18nProvider, type UiResources } from '@rediacc/account-ui/i18n';
import { UiRoot } from '@rediacc/account-ui/UiRoot';
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import {
  type ComponentType,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { SampleChat } from '../../data/sample-chats';
import { ApproveButtonSlot } from './ApproveButtonSlot';
import { type ChatRun, ChatRunReplay } from './ChatRunReplay';
import type { ChatHost } from './chat-host';
import { useFollowNewest } from './chat-scroll';
import { useChatSwitch } from './chat-switch';
import { useIntent } from './IntentCloud';
import { continuedLine, type IntentLabels } from './intent';
import {
  beatsOf,
  captionOf,
  delayOf,
  finalState,
  firstCallIdOf,
  initialState,
  isHolding,
  type LivePlan,
  type LiveState,
  type LiveView,
  nextState,
  planOf,
  type ResultPace,
  reducedState,
  resultMsAt,
  seekBeat,
  stepBeat,
  viewOf,
} from './live-sequence';
import { type PasskeyBeat, PasskeyMoment } from './PasskeyMoment';
import { APPROVE_SHEET_MS, UNLOCK_SHEET_MS, UNLOCK_TARGET } from './passkey-moment';
import {
  fillEvents,
  fillMessages,
  fillRegions,
  hasRegions,
  pairValues,
  type RegionPair,
} from './regions';
import { StepNav } from './StepNav';
import { liveTimeline } from './scene-progress';
import { fill, type StepCaptions } from './step-captions';
import { UnlockGate } from './UnlockGate';
import { type Autoplay, useAutoplay } from './use-autoplay';
import { useOnScreen } from './use-on-screen';
import { useRegionPair } from './use-region-pair';
import { useSceneRing, useStateTimer } from './use-scene-ring';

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
  lang: string;
  /** The portal strings, from `await loadUiResources(lang)` in the page's frontmatter. */
  resources: UiResources;
  /** The sample chats to replay, in order (passed from the page so the island ships no schema code). */
  chats: readonly LiveChat[];
  /** The bar's placeholder. */
  placeholder: string;
  /** The visually hidden caption, for example "Illustration with invented data". */
  caption: string;
  /** Content under one command row of a reply, for example a run animation; nothing by default. */
  renderAnimation?: (step: ChatStep, chat: LiveChat) => ReactNode;
  /** Each chat's run animation by chat id, drawn under its first command row when `renderAnimation` is not given. */
  runs?: Readonly<Record<string, ChatRun>>;
  /** Tell the first chat alone, from its question (the vulnerability story in the home player). */
  story?: boolean;
  /** The numbered step line under the bar; none by default. */
  captions?: StepCaptions;
  /** The frame index each caption starts at (live-sequence.ts captionOf); the tour's four beats by default. */
  cues?: readonly number[];
  /** The passkey sheet's one line (visual.passkey.sheet in en.json). */
  passkeySheet: string;
  /** Open the tour on the locked config and unlock it with a passkey first, once per page view. */
  unlock?: boolean;
  /** The unlock's passkey sheet line, and the line in place of the numbered caption meanwhile. */
  unlockSheet?: string;
  unlockCaption?: string;
  /**
   * The locked config the tour opens on (UnlockGate.tsx, the island's default). Passed in, not imported by
   * `LiveChat`, so the players that never unlock (HomeChatPlayer.tsx, ConstellationPlayer.tsx) do not ship the
   * portal's unlock choice in their first JavaScript.
   */
  lockView?: ComponentType<{ busy: boolean }>;
  /** Under reduced motion, the one line under a chat that held a call for a passkey. */
  passkeyNote: string;
  /** The passkey sheet's tick line, for example "Passkey accepted". */
  passkeyAccepted?: string;
  /** A small note on a tour's caption line (visual.nav.rdcTag in en.json). */
  tag?: string;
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
  /** The "Something else" field's tooltip where a demo cannot type an order (read by QuestionChat.tsx). */
  otherTitle?: string;
}

export interface ChatNotes {
  firstRow?: string;
  summary?: { title: string; lines: readonly string[] };
}

/** The command a held row would run: what the passkey sheet shows it signs. */
export function heldCommandOf(messages: readonly AiMessageBody[]): string | undefined {
  for (const body of [...messages].reverse()) {
    const held = chatStepsOf(body).find((step) => step.state === 'awaiting');
    if (held) return held.commandLine;
  }
  return undefined;
}

const NO_NOTES: ChatNotes = {};

function notesOf(chat: LiveChat | undefined, notes: LiveChatDemoProps['notes']): ChatNotes {
  return (chat && notes?.[chat.id]) || NO_NOTES;
}

/** A story's summary card, once its chat has finished. */
function summaryShown(
  chat: LiveChat | undefined,
  notes: LiveChatDemoProps['notes'],
  plan: LivePlan,
  state: LiveState
): ChatNotes['summary'] {
  if (!plan.story) return undefined;
  const ended = state.phase === 'fade' || isHolding(state, plan);
  return ended ? notesOf(chat, notes).summary : undefined;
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

/** Which passkey moment the view acts out, if any. */
function momentOf(view: LiveView): 'approve' | 'unlock' | null {
  if (view.approval) return 'approve';
  return view.unlock === 'unlocking' ? 'unlock' : null;
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** Whether the visitor asked for reduced motion; false on the server and until the first effect runs. */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(REDUCED_MOTION);
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return reduced;
}

/** The passkey moment the view acts out, the control it presses (found once drawn) and its busy beats. */
function usePasskeyMoment(view: LiveView, viewRef: RefObject<HTMLDivElement | null>) {
  // The control the passkey moment presses (the approve button, or the unlock's passkey button), found once its
  // frame is drawn; the moment's beats mirror onto it (its waiting label while the sheet is up).
  const moment = momentOf(view);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [beat, setBeat] = useState<PasskeyBeat>('origin');
  useEffect(() => {
    const selector = moment === 'approve' ? '[data-approve-target]' : UNLOCK_TARGET;
    const el = moment ? viewRef.current?.querySelector<HTMLElement>(selector) : null;
    setTarget(el ?? null);
    if (!moment) setBeat('origin');
  }, [moment, viewRef]);
  const busy = moment !== null && (beat === 'sheet' || beat === 'tick');
  return { moment, target, busy, setBeat };
}

/** Over the messages: the locked config while a tour unlocks, and the passkey moment while one runs. */
function MomentLayer({
  view,
  moment,
  target,
  busy,
  sheets,
  accepted,
  onBeat,
  LockView,
}: {
  view: LiveView;
  moment: 'approve' | 'unlock' | null;
  target: HTMLElement | null;
  busy: boolean;
  sheets: { approve: string; unlock: string };
  accepted: string | undefined;
  onBeat: (beat: PasskeyBeat) => void;
  LockView: ComponentType<{ busy: boolean }> | undefined;
}) {
  return (
    <>
      {view.unlock && LockView && <LockView busy={moment === 'unlock' && busy} />}
      {moment && (
        <PasskeyMoment
          key={moment}
          target={target}
          sheetText={moment === 'approve' ? sheets.approve : sheets.unlock}
          sheetMs={moment === 'approve' ? APPROVE_SHEET_MS : UNLOCK_SHEET_MS}
          {...(moment === 'approve' ? { command: heldCommandOf(view.messages) ?? '' } : {})}
          {...(accepted ? { acceptedText: accepted } : {})}
          onBeat={onBeat}
        />
      )}
    </>
  );
}

/** The step control under the bar: the chat's caption beats, and the hero-wide chat count in a tour. */
function DemoNav({
  plan,
  state,
  cues,
  captions,
  unlockCaption,
  tag,
  play,
  playing,
  reduced,
  onState,
  lead,
  host,
}: {
  plan: LivePlan;
  state: LiveState;
  cues: readonly number[] | undefined;
  captions: StepCaptions;
  unlockCaption: string;
  tag: string | undefined;
  play: Autoplay;
  /** The timeline's timer runs (autoplay, on screen): the scene ring fills only then. */
  playing: boolean;
  reduced: boolean;
  onState: (state: LiveState) => void;
  lead: { label: string; text: string } | undefined;
  host: ChatHost | undefined;
}) {
  const [manualState, setManualState] = useState<LiveState | undefined>(undefined);
  const go = (next: LiveState) => {
    play.interact();
    setManualState(next);
    onState(next);
  };
  const index = captionOf(state, plan, cues);
  const timeline = useMemo(() => liveTimeline(plan, cues), [plan, cues]);
  const ring = useSceneRing(timeline, state, manualState, playing);
  const step = (delta: -1 | 1) => {
    const edge = delta < 0 ? index <= 0 : index >= beatsOf(cues) - 1;
    if (host && plan.story && edge && state.phase !== 'unlock') {
      play.interact();
      host.onEdge(delta);
      return;
    }
    go(stepBeat(plan, state, delta, cues));
  };
  // Before the first caption: the unlock's line, or the intro line while the worry and the question show.
  const introLine = state.phase === 'unlock' ? unlockCaption : (captions.intro ?? '');
  const prefix =
    host?.prefix ??
    (plan.story
      ? undefined
      : fill(captions.nav.chat, { current: state.chat + 1, total: plan.frames.length }));
  return (
    <div className="lv-demo__caption">
      <StepNav
        captions={captions}
        index={index}
        playing={play.auto}
        noToggle={reduced}
        prefix={state.phase === 'unlock' ? undefined : prefix}
        line={index < 0 ? introLine : undefined}
        tag={plan.story ? undefined : tag}
        lead={lead}
        ring={reduced ? undefined : ring}
        onSelect={(i) => go(seekBeat(plan, state.phase === 'unlock' ? 0 : state.chat, i, cues))}
        onPrev={() => step(-1)}
        onNext={() => step(1)}
        onToggle={play.toggle}
      />
    </div>
  );
}

/**
 * The chats and runs with the move's machine pair filled (regions.ts): the fixed pair on the first render, a
 * drawn one after mount and at each new play (`playKey`).
 */
function useFilledChats(
  templates: readonly LiveChat[],
  templateRuns: LiveChatDemoProps['runs'],
  playKey: number
) {
  const pair = useRegionPair(playKey);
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
  return { pair, chats, runs };
}

/** A new play of a chat with region placeholders draws a new pair. */
function useRedraw(
  templates: readonly LiveChat[],
  plan: LivePlan,
  state: LiveState,
  setPlayKey: (update: (k: number) => number) => void
) {
  const fresh = state.phase === 'typing' && state.n === 0;
  const startsMove = fresh || (plan.story && state.phase === 'reveal' && state.n === 0);
  const templated = useMemo(
    () => templates.map((c) => c.messages.some((m) => hasRegions(JSON.stringify(m)))),
    [templates]
  );
  useEffect(() => {
    if (startsMove && templated[state.chat]) setPlayKey((k) => k + 1);
  }, [startsMove, templated, state.chat, setPlayKey]);
}

/** A recent picked in the sidebar starts that chat from its question and plays it; the chat shown is reported. */
function useRecents({
  rootRef,
  chats,
  plan,
  state,
  setState,
  resume,
  pair,
  host,
}: {
  host: ChatHost | undefined;
  rootRef: RefObject<HTMLElement | null>;
  chats: readonly LiveChat[];
  plan: LivePlan;
  state: LiveState;
  setState: (state: LiveState) => void;
  resume: () => void;
  pair: RegionPair;
}) {
  const ids = useMemo(() => chats.map((c) => c.id), [chats]);
  const pick = useCallback(
    (index: number) => {
      resume();
      setState(plan.story ? initialState(plan) : { chat: index, phase: 'typing', n: 0 });
    },
    [plan, resume, setState]
  );
  const values = useMemo(() => pairValues(pair), [pair]);
  // Inside a player, the player switches chats; this chat only reports its machine pair.
  const onFill = host?.onFill;
  useEffect(() => onFill?.(values), [onFill, values]);
  useChatSwitch(rootRef, host ? [] : ids, host ? undefined : chats[state.chat]?.id, pick, values);
}

/** The demo's state over time (live-sequence.ts), advancing only while `playing`. */
function useLiveTimeline(
  plan: LivePlan,
  {
    reduced,
    onScreen,
    playing,
    entry,
    onEnd,
  }: {
    reduced: boolean;
    onScreen: boolean;
    playing: boolean;
    entry: 'start' | 'end';
    onEnd: (() => void) | undefined;
  }
): [LiveState, (state: LiveState) => void] {
  const story = plan.story;
  const [state, setState] = useState<LiveState>(() =>
    entry === 'end' ? finalState(plan) : initialState(plan)
  );
  const endRef = useRef(onEnd);
  endRef.current = onEnd;
  const planRef = useRef(plan);
  planRef.current = plan;
  // Reduced motion (also when switched on mid-loop) opens on the question beside its worry, or the first chat
  // complete; a step back from the next chat keeps the finished chat. A new plan alone (a question card's pick)
  // keeps the state.
  useEffect(() => {
    if (reduced)
      setState(entry === 'end' ? finalState(planRef.current) : reducedState(planRef.current));
  }, [reduced, entry]);

  // A story leaving the screen (its tab closed) starts again from its question when it comes back.
  useEffect(() => {
    if (story && !onScreen && !reduced) setState(initialState(plan));
  }, [story, onScreen, reduced, plan]);

  // The scene ring (scene-progress.ts) is drawn from this timer's schedule; a pause keeps the state's remaining
  // time, so the state and the ring resume where they stopped.
  useStateTimer(state, playing, delayOf(state, plan), () => {
    // A story inside a player hands over to the next chat where it would loop.
    if (story && state.phase === 'fade' && endRef.current) endRef.current();
    else setState((current) => nextState(current, plan));
  });
  return [state, setState];
}

/**
 * What goes under a command row: the caller's `renderAnimation`, else the chat's run animation under its first
 * row; and under a held row, the approve button.
 */
function stepRenderer({
  chat,
  runs,
  firstCall,
  playing,
  approveBusy,
  renderAnimation,
  note,
}: {
  chat: LiveChat | undefined;
  runs: LiveChatDemoProps['runs'];
  firstCall: string | undefined;
  playing: boolean;
  approveBusy: boolean;
  renderAnimation: LiveChatDemoProps['renderAnimation'];
  note: string | undefined;
}): (step: ChatStep) => ReactNode {
  const animation = (step: ChatStep): ReactNode => {
    if (renderAnimation && chat) return renderAnimation(step, chat);
    // A run keyed by its row (`<chat id>/<call id>`, a question card's path), else the chat's under its first row;
    // never under a row still waiting for its passkey (it plays once the row switches to its result).
    const run =
      runs?.[`${chat?.id}/${step.id}`] ??
      (step.id === firstCall ? runs?.[chat?.id ?? ''] : undefined);
    return run && step.state !== 'awaiting' ? <ChatRunReplay run={run} playing={playing} /> : null;
  };
  return (step) => (
    <>
      {note && step.id === firstCall && <p className="lv-row-note">{note}</p>}
      {animation(step)}
      {step.state === 'awaiting' && <ApproveButtonSlot busy={approveBusy} />}
    </>
  );
}

/** Where the chat starts and whom it hands its loop's end to. */
function entryOf(host: ChatHost | undefined) {
  return { entry: host?.entry ?? 'start', onEnd: host?.onEnd } as const;
}

/** Autoplay and visibility: the host's inside a player, else the chat's own. */
function useHostedPlay(
  host: ChatHost | undefined,
  rootRef: RefObject<HTMLElement | null>,
  reduced: boolean
): { onScreen: boolean; play: Autoplay } {
  const onScreen = useOnScreen(rootRef);
  const play = useAutoplay(reduced);
  return host ? { onScreen: host.onScreen, play: host.play } : { onScreen, play };
}

/** The island: the chat inside the portal's root and strings (the /ai hero's tour). */
export default function LiveChatDemo(props: LiveChatDemoProps) {
  return (
    <UiRoot className="lv-demo">
      <UiI18nProvider lang={props.lang} resources={props.resources}>
        <LiveChat lockView={UnlockGate} {...props} />
      </UiI18nProvider>
    </UiRoot>
  );
}

/** The intent of the chat shown, its region names filled (IntentCloud.tsx). */
function useChatIntent({
  chat,
  plan,
  state,
  pair,
  labels,
  viewRef,
  playing,
  reduced,
}: {
  chat: LiveChat | undefined;
  plan: LivePlan;
  state: LiveState;
  pair: RegionPair;
  labels: IntentLabels | undefined;
  viewRef: RefObject<HTMLDivElement | null>;
  playing: boolean;
  reduced: boolean;
}) {
  const holding = isHolding(state, plan);
  return useIntent({
    worry: chat?.intent ? fillRegions(chat.intent.worry, pair) : undefined,
    result: chat?.intent ? fillRegions(chat.intent.result, pair) : undefined,
    labels,
    viewRef,
    typing: state.phase === 'typing',
    final: holding || state.phase === 'fade',
    holdMs: holding ? delayOf(state, plan) : 0,
    resultMs: resultMsAt(plan, state.chat),
    playing,
    reduced,
  });
}

/**
 * The chat itself, inside a UiRoot and the strings' provider: the island's, or a player's (`host`, which then
 * owns autoplay, visibility, the chat count and the recents).
 */
export function LiveChat({
  chats: templates,
  placeholder,
  caption,
  renderAnimation,
  runs: templateRuns,
  story = false,
  captions,
  cues,
  passkeySheet,
  passkeyNote,
  unlock = false,
  unlockSheet = '',
  unlockCaption = '',
  lockView,
  passkeyAccepted,
  tag,
  notes,
  intentLabels,
  resultNote,
  resultPace,
  decorate,
  dock,
  host,
}: Omit<LiveChatDemoProps, 'lang' | 'resources'> & { host?: ChatHost }) {
  const [playKey, setPlayKey] = useState(0);
  const { pair, chats, runs } = useFilledChats(templates, templateRuns, playKey);
  const plan = useMemo(() => {
    const built = planOf(chats, story, unlock, resultPace);
    return decorate ? decorate(built) : built;
  }, [chats, story, unlock, resultPace, decorate]);
  const firstCalls = useMemo(() => chats.map((chat) => firstCallIdOf(chat.messages)), [chats]);

  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { onScreen, play } = useHostedPlay(host, rootRef, reduced);
  const playing = play.auto && onScreen && chats.length > 0;

  const [state, setState] = useLiveTimeline(plan, {
    reduced,
    onScreen,
    playing,
    ...entryOf(host),
  });

  useRecents({ rootRef, chats, plan, state, setState, resume: play.resume, pair, host });
  useRedraw(templates, plan, state, setPlayKey);

  // The list is a loop that never ends: its implicit live region would announce every beat, forever.
  useEffect(() => {
    scrollRef.current?.querySelector('[role="log"]')?.setAttribute('aria-live', 'off');
  });

  const view = viewOf(state, plan);

  const {
    moment,
    target: momentTarget,
    busy: momentBusy,
    setBeat: setMomentBeat,
  } = usePasskeyMoment(view, viewRef);
  const approveBusy = moment === 'approve' && momentBusy;
  const chat = chats[state.chat];
  const intent = useChatIntent({
    chat,
    plan,
    state,
    pair,
    labels: intentLabels,
    viewRef,
    playing,
    reduced,
  });

  useFollowNewest(scrollRef, state, reduced);

  const renderStep = stepRenderer({
    chat,
    runs,
    firstCall: firstCalls[state.chat],
    playing: onScreen,
    approveBusy,
    renderAnimation,
    note: notesOf(chat, notes).firstRow,
  });
  const summary = summaryShown(chat, notes, plan, state);
  const heldOnce = useMemo(
    () => plan.frames.some((f) => f.some((frame) => frame.approval)),
    [plan]
  );

  return (
    <div ref={rootRef} className="lv-demo__inner" data-live-chat data-chat={chat?.id}>
      {!host && <p className="sr-only">{caption}</p>}
      {intent.srLine}
      <div
        ref={viewRef}
        className="lv-demo__view lv-fade"
        data-fading={view.fading ? 'true' : 'false'}
      >
        <div ref={scrollRef} className="lv-demo__scroll">
          <ChatMessageList messages={view.messages} renderStep={renderStep} showQuestions />
          {summary && <SummaryCard title={summary.title} lines={summary.lines} />}
        </div>
        {intent.cloud}
        <MomentLayer
          view={view}
          moment={moment}
          target={momentTarget}
          busy={momentBusy}
          sheets={{ approve: passkeySheet, unlock: unlockSheet }}
          accepted={passkeyAccepted}
          onBeat={setMomentBeat}
          LockView={lockView}
        />
      </div>
      {dock ? (
        dock({ plan, state, setState, view, play, reduced })
      ) : (
        <div className="lv-demo__bar" aria-hidden="true" inert>
          <ChatBarView
            value={view.value}
            placeholder={placeholder}
            running={view.running}
            disabled={view.unlock !== null}
            variant="hero"
          />
        </div>
      )}
      {reduced && heldOnce && <p className="lv-demo__note">{passkeyNote}</p>}
      {captions && (
        <DemoNav
          plan={plan}
          state={state}
          cues={cues}
          captions={captions}
          unlockCaption={unlockCaption}
          tag={tag}
          play={play}
          playing={playing}
          reduced={reduced}
          onState={setState}
          lead={intent.lead}
          host={host}
        />
      )}
      {resultNote && <ResultNote note={resultNote} shown={intent.resultShown} />}
      {host && <p className="lv-replay__caption">{caption}</p>}
    </div>
  );
}
