/**
 * A home player chat (HomeChatPlayer.tsx; the former home tabs Fork, Backup and Migrate) told as a short chat in
 * the portal's own chat parts (operator feedback, round 2: "Users must
 * understand it's a chat thing ... someone should trigger them"): the question types into the bar and sends, the
 * assistant says one short line, the command row appears with the run animation family drawn large under it,
 * and the reply's closing text follows once the picture has settled. Timeline: tab-sequence.ts.
 *
 * The step control under the bar (StepNav.tsx) follows the picture's own captions (each tied to a state of the
 * picture, step-captions.ts CAPTION_ANCHORS), jumps to any of them, steps and pauses; a step pauses autoplay for
 * a while (use-autoplay.ts). The row's pill reads Running until the picture settles (running-mark.ts), and the
 * question stays in view while the picture plays (chat-scroll.ts).
 *
 * The Fork tab tells more once its picture settles: two small browser windows take the picture's place (the fork's
 * own address, the copy upgraded and blocked from email and payments while the live shop keeps serving;
 * ForkWindows.tsx), with their captions after the picture's in the step control. On a narrow stage the card has
 * no room for them under the question, so they rise as a sheet over the reply and the idle bar, below the question.
 *
 * The bar is a picture of the portal's input: inert and hidden from assistive technology. The player (`host`,
 * chat-host.ts) owns autoplay, visibility, the chat count and the recents; the chat hands back at its loop's end
 * and when a step goes past its first or last caption. Under prefers-reduced-motion the finished chat shows and
 * the control still steps. The fixtures are synthetic: a line says the run is an illustration.
 *
 * A chat's intent (IntentCloud.tsx) shows its worry as a talk cloud while the question types and its result on
 * the caption line in the chat's last 3 s.
 */
import { ChatBarView } from '@rediacc/account-ui/chat/ChatBarView';
import { ChatMessageList } from '@rediacc/account-ui/chat/ChatMessageList';
import type { ChatStep } from '@rediacc/account-ui/chat/message-steps';
import {
  initialTimeline,
  type RunFrame,
  reduceTimeline,
} from '@rediacc/account-ui/run-animations/run-timeline';
import { useReducedMotion } from '@rediacc/account-ui/run-animations/useReducedMotion';
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { SampleChat } from '../../data/sample-chats';
import { BackupProof, type BackupProofKind, type BackupProofLabels } from './BackupProof';
import type { ChatHost } from './chat-host';
import { useFollowNewest } from './chat-scroll';
import { FamilyFrame, useStepLabeler } from './FamilyFrame';
import { ForkWindows } from './ForkWindows';
import type { ReplayFamily } from './family-replay-data';
import { FORK_STEP_MS, FORK_STEPS, type ForkAddress, type ForkWindowsLabels } from './fork-windows';
import { useIntent } from './IntentCloud';
import { type IntentLabels, resultMsOf } from './intent';
import { firstCallIdOf } from './live-sequence';
import { fillEvents, fillMessages, fillRegions, pairValues, type RegionPair } from './regions';
import { frameIndexOf, trackOf } from './replay-sequence';
import { useRunningMark } from './running-mark';
import { StepNav } from './StepNav';
import { tabTimeline } from './scene-progress';
import { type CaptionAnchor, progressOf, type StepCaptions } from './step-captions';
import {
  captionOfTab,
  delayOfTab,
  finalHoldMsOf,
  finalTab,
  isFinalTab,
  nextTab,
  reducedTab,
  restTab,
  seekTab,
  type TabPlan,
  type TabState,
  tabPlanOf,
  viewOfTab,
} from './tab-sequence';
import { playKeyOf, usePlayMark, useRegionPair } from './use-region-pair';
import { useSceneRing, useStateTimer } from './use-scene-ring';

export interface TabChatProps {
  lang: string;
  /** The sample chat's id (the sidebar's recent picks it). */
  chatId: string;
  /** The question and the reply (three model steps: a short line, the command, the closing text). */
  messages: readonly AiMessageBody[];
  family: ReplayFamily;
  events: readonly WireEvent[];
  /** Plain labels of the run's steps, by step name. */
  stepLabels: Record<string, string>;
  /** The steps listed beside the picture. */
  shownSteps: readonly string[];
  captions: StepCaptions;
  anchors: readonly CaptionAnchor[];
  /** A hint line under the control, for example "4 MiB cell = a piece of the disk". */
  hint?: string;
  /** The bar's placeholder. */
  placeholder: string;
  /** "An illustration of a run; names and timings are made up." */
  caption: string;
  /**
   * The Fork tab's browser windows, told after the picture settles in its place (ForkWindows.tsx); `captions`
   * then carries their four captions after the picture's own.
   */
  windows?: { labels: ForkWindowsLabels; address?: ForkAddress };
  /** A caption's own least time by index (step-captions.ts CAPTION_MS). */
  captionMs?: Readonly<Record<number, number>>;
  /** The backup tab's closing proofs over its settled picture, by caption index (BackupProof.tsx). */
  proofs?: { labels: BackupProofLabels; at: Readonly<Record<number, BackupProofKind>> };
  /** Why the person asks and what the picture drew (intent.ts). */
  intent?: SampleChat['intent'];
  /** The caption line's intent labels ("Result", "Why"). */
  intentLabels?: IntentLabels;
}

const NO_AFTER: readonly number[] = [];
const FORK_AFTER = FORK_STEPS.map((step) => FORK_STEP_MS[step]);

/** The frame after each prefix of `events`: entry i has the first i events folded. */
function framesOf(events: readonly WireEvent[]): RunFrame[] {
  let timeline = initialTimeline();
  const frames = [timeline.frame];
  for (const event of events) {
    timeline = reduceTimeline(timeline, event);
    frames.push(timeline.frame);
  }
  return frames;
}

/**
 * The large picture under the command row, with its steps in plain words beside it; a later step (`beat` 0 or
 * more) shows the Fork tab's browser windows in its place.
 */
function TabPicture({
  family,
  frame,
  running,
  stepLabels,
  shownSteps,
  beat,
  playing,
  windows,
  lang,
  proof,
}: {
  family: ReplayFamily;
  frame: RunFrame;
  running: boolean;
  stepLabels: Record<string, string>;
  shownSteps: readonly string[];
  beat: number;
  playing: boolean;
  windows?: TabChatProps['windows'];
  lang: string;
  proof?: { kind: BackupProofKind; labels: BackupProofLabels };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useTranslation('aiTimeline');
  // The browser windows come after the run has settled (beat 0 or more), so the row no longer reads Running there.
  useRunningMark(ref, running && !(windows && beat >= 0), t('commandRunning'));
  const label = useStepLabeler(stepLabels);
  const listed = frame.steps.filter((s) => shownSteps.includes(s.id));
  if (windows && beat >= 0)
    return (
      <div ref={ref} className="lv-tabpic lv-tabpic--windows" data-run-picture>
        <ForkWindows
          step={beat}
          playing={playing}
          labels={windows.labels}
          address={windows.address}
          lang={lang}
        />
      </div>
    );
  return (
    <div ref={ref} className="lv-tabpic" data-run-picture>
      <div className="lv-tabpic__art">
        <FamilyFrame
          family={family}
          frame={frame}
          stepLabels={stepLabels}
          className="lv-replay__figure"
        />
        {proof && <BackupProof kind={proof.kind} labels={proof.labels} />}
      </div>
      {listed.length > 0 && (
        <ol className="lv-replay__steps lv-tabpic__steps" aria-hidden="true">
          {listed.map((s) => (
            <li key={s.id} className="lv-replay__step" data-state={s.state}>
              {label(s.id)}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The stage is narrow (the live CSS's 760px step): the Fork tab's windows rise as a sheet. */
const NARROW = '(max-width: 760px)';

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(NARROW);
    const sync = () => setNarrow(mql.matches);
    sync();
    mql.addEventListener('change', sync);
    return () => mql.removeEventListener('change', sync);
  }, []);
  return narrow;
}

/**
 * The windows as a sheet over the reply and the idle bar on a narrow stage, its top just under the question so
 * the question stays in view.
 */
function ForkSheet({
  scrollRef,
  fading,
  children,
}: {
  scrollRef: RefObject<HTMLDivElement | null>;
  fading: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState(false);
  useLayoutEffect(() => {
    const sheet = ref.current;
    const body = sheet?.parentElement;
    const questions = scrollRef.current?.querySelectorAll('[data-role="user"]');
    const question = questions?.[questions.length - 1];
    if (!sheet || !body || !question) return;
    // Computed geometry: the question's bottom, measured once the sheet mounts.
    const top = question.getBoundingClientRect().bottom - body.getBoundingClientRect().top + 8;
    sheet.style.top = `${top}px`;
    setPlaced(true);
  }, [scrollRef]);
  return (
    <div
      ref={ref}
      className="lv-tabchat__sheet lv-fade"
      data-fading={fading ? 'true' : 'false'}
      data-placed={placed ? 'true' : undefined}
    >
      {children}
    </div>
  );
}

/**
 * The chat's state over time, advancing while autoplay runs and the stage is on screen; where it would loop, the
 * player moves on (`onEnd`).
 */
function useTabTimeline(plan: TabPlan, host: ChatHost, reduced: boolean) {
  const { onScreen, entry } = host;
  const auto = host.play.auto;
  const [state, setState] = useState<TabState>(() =>
    entry === 'end' ? finalTab(plan) : restTab(plan)
  );
  const endRef = useRef(host.onEnd);
  endRef.current = host.onEnd;
  // The scene ring (scene-progress.ts) is drawn from this timer's schedule; a pause keeps the state's remaining
  // time, so the state and the ring resume where they stopped.
  useStateTimer(state, auto && onScreen, delayOfTab(state, plan), () => {
    if (state.phase === 'fade') endRef.current();
    else setState((s) => nextTab(s, plan));
  });

  // Reduced motion opens on the question beside its worry (or the finished chat; a step back from the next chat
  // keeps the finished chat); a stage scrolled back into view starts from the question.
  useEffect(() => {
    if (reduced) setState(entry === 'end' ? finalTab(plan) : reducedTab(plan));
    else if (!onScreen) setState(restTab(plan));
  }, [reduced, onScreen, plan, entry]);
  return [state, setState] as const;
}

/** The intent of the chat, its region names filled (IntentCloud.tsx). */
function useTabIntent({
  intent,
  labels,
  pair,
  plan,
  state,
  viewRef,
  playing,
  reduced,
}: {
  intent: TabChatProps['intent'];
  labels: IntentLabels | undefined;
  pair: RegionPair;
  plan: TabPlan;
  state: TabState;
  viewRef: RefObject<HTMLDivElement | null>;
  playing: boolean;
  reduced: boolean;
}) {
  return useIntent({
    worry: intent ? fillRegions(intent.worry, pair) : undefined,
    result: intent ? fillRegions(intent.result, pair) : undefined,
    labels,
    viewRef,
    typing: state.phase === 'typing',
    final: isFinalTab(state, plan),
    holdMs: finalHoldMsOf(plan),
    resultMs: plan.resultMs,
    playing,
    reduced,
  });
}

/** The chat's messages, run events and captions with the move's machine pair filled, redrawn at each new play. */
function useFilledTab(
  templateMessages: readonly AiMessageBody[],
  templateEvents: readonly WireEvent[],
  templateCaptions: StepCaptions
) {
  const [pair, markPlay] = useRegionPair();
  const messages = useMemo(() => fillMessages(templateMessages, pair), [templateMessages, pair]);
  const events = useMemo(() => fillEvents(templateEvents, pair), [templateEvents, pair]);
  const captions = useMemo(
    () => ({ ...templateCaptions, items: templateCaptions.items.map((c) => fillRegions(c, pair)) }),
    [templateCaptions, pair]
  );
  return { pair, markPlay, messages, events, captions };
}

/**
 * The step line's lead: the player's chat count, or in a player of one chat (a solution page's hero, no chat count)
 * the step count before the first caption, as the story chats show it: "Step 1 of 5 · Ask in plain words".
 */
function navPrefixOf(prefix: string, step: number, captions: StepCaptions): string | undefined {
  if (prefix) return prefix;
  return step < 0 ? progressOf(captions, 0).count : undefined;
}

export function TabChat({
  lang,
  chatId,
  messages: templateMessages,
  family,
  events: templateEvents,
  stepLabels,
  shownSteps,
  captions: templateCaptions,
  anchors,
  hint,
  placeholder,
  caption,
  windows,
  captionMs,
  proofs,
  intent,
  intentLabels,
  host,
}: TabChatProps & { host: ChatHost }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const { onScreen, play } = host;
  const reduced = useReducedMotion();
  // The move chat names a machine pair (regions.ts): one per play, drawn after mount and at each new play.
  const { pair, markPlay, messages, events, captions } = useFilledTab(
    templateMessages,
    templateEvents,
    templateCaptions
  );
  const plan = useMemo(
    () =>
      tabPlanOf(
        messages,
        trackOf(events, anchors, captionMs),
        windows ? FORK_AFTER : NO_AFTER,
        Boolean(intent),
        resultMsOf([intent ? fillRegions(intent.result, pair) : undefined])
      ),
    [messages, events, anchors, windows, captionMs, intent, pair]
  );
  const frames = useMemo(() => framesOf(events), [events]);
  const [state, setState] = useTabTimeline(plan, host, reduced);
  usePlayMark(markPlay, playKeyOf(state));

  // The recents' titles follow the drawn pair.
  const values = useMemo(() => pairValues(pair), [pair]);
  const { onFill } = host;
  useEffect(() => onFill(values), [onFill, values]);
  const view = viewOfTab(state, plan);
  const step = captionOfTab(state, plan);
  const firstCall = useMemo(() => firstCallIdOf([...messages]), [messages]);
  useFollowNewest(scrollRef, state, reduced);
  const narrow = useNarrow();
  const playing = play.auto && onScreen;
  const sheet = windows !== undefined && narrow && view.beat >= 0;
  const intentShown = useTabIntent({
    intent,
    labels: intentLabels,
    pair,
    plan,
    state,
    viewRef,
    playing,
    reduced,
  });

  // The list is a loop that never ends: its implicit live region would announce every beat, forever.
  useEffect(() => {
    scrollRef.current?.querySelector('[role="log"]')?.setAttribute('aria-live', 'off');
  });

  const frame = frames[frameIndexOf(plan.track, view.pos)];
  const proofKind = proofs?.at[step];
  const renderStep = (row: ChatStep) =>
    row.id === firstCall && frame ? (
      <TabPicture
        family={family}
        frame={frame}
        running={!reduced}
        stepLabels={stepLabels}
        shownSteps={shownSteps}
        beat={narrow ? -1 : view.beat}
        playing={playing}
        windows={windows}
        lang={lang}
        {...(proofKind && proofs ? { proof: { kind: proofKind, labels: proofs.labels } } : {})}
      />
    ) : null;
  const [manualState, setManualState] = useState<TabState | undefined>(undefined);
  const go = (next: TabState) => {
    play.interact();
    setManualState(next);
    setState(next);
  };
  const timeline = useMemo(() => tabTimeline(plan), [plan]);
  const ring = useSceneRing(timeline, state, manualState, playing);
  const last = captions.items.length - 1;
  const stepBy = (delta: -1 | 1) => {
    if ((delta < 0 && step <= 0) || (delta > 0 && step >= last)) {
      play.interact();
      host.onEdge(delta);
    } else go(seekTab(plan, step + delta));
  };

  return (
    <div ref={rootRef} className="lv-demo__inner" data-tab-chat={family} data-chat={chatId}>
      {intentShown.srLine}
      <div className="lv-tabchat__body">
        <div
          ref={viewRef}
          className="lv-demo__view lv-fade"
          data-fading={view.fading ? 'true' : 'false'}
        >
          <div ref={scrollRef} className="lv-demo__scroll">
            <ChatMessageList messages={view.messages} renderStep={renderStep} />
          </div>
          {intentShown.cloud}
        </div>
        <div className="lv-demo__bar" aria-hidden="true" inert>
          <ChatBarView
            value={view.value}
            placeholder={placeholder}
            running={view.running}
            variant="hero"
          />
        </div>
        {sheet && windows && (
          <ForkSheet scrollRef={scrollRef} fading={view.fading}>
            <ForkWindows
              step={view.beat}
              playing={playing}
              labels={windows.labels}
              address={windows.address}
              lang={lang}
            />
          </ForkSheet>
        )}
      </div>
      <div className="lv-demo__caption">
        <StepNav
          captions={captions}
          index={step}
          playing={play.auto}
          noToggle={reduced}
          prefix={navPrefixOf(host.prefix, step, captions)}
          line={step < 0 ? (captions.intro ?? '') : undefined}
          lead={intentShown.lead}
          ring={reduced ? undefined : ring}
          onSelect={(i) => go(seekTab(plan, i))}
          onPrev={() => stepBy(-1)}
          onNext={() => stepBy(1)}
          onToggle={play.toggle}
        />
        <p className="lv-replay__caption">
          {hint && (
            <>
              <span className="lv-replay__swatch" aria-hidden="true" />
              {hint} ·{' '}
            </>
          )}
          {caption}
        </p>
      </div>
    </div>
  );
}
