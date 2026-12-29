/**
 * What both chat engines share: the story chats (LiveChatDemo.tsx) and the picture chats (TabChatDemo.tsx). One copy
 * of each part, so the story's lazy chunk (live-chat-lazy.ts) carries only what the story alone does and the
 * player's first JavaScript carries the rest once (check:ci-client-bundle-budget).
 *
 * - `useChatTimeline`: the chat's state over time, on the player's autoplay and visibility (`host`, chat-host.ts).
 * - `ChatNav`: the step control under the bar (StepNav.tsx) with its scene ring, its jumps and its steps.
 * - `useResultStep`: the chat's result as one more step after its last caption, held while paused.
 * - `ChatView`: the message list in its fading view, its worry's cloud and its passkey moment over it.
 * - `ChatBar`: the bar, a picture of the portal's input (inert, hidden from assistive technology).
 * - `useHoldMoment`: a held row's approve button and the passkey moment that presses it.
 * - `usePlayPair`: the move's machine pair, one per play, reported to the player for the recents' titles.
 * - `heldStepOf`, `passkeyHeldIn`: the held row, and whether it waits for the passkey.
 * - `FreshRows`: the rows drawn last in the frame; a picture under any other row shows its end (ChatRunReplay.tsx).
 * - `ChatRunReplay`: a run picture under a story's command row, re-exported from here on purpose. It is small, and in
 *   the player's first JavaScript it keeps the story's lazy chunk under the deferred ceiling (the story chunk sits
 *   behind an import() beside the video player's, check:ci-client-bundle-budget).
 */
import { ChatBarView } from '@rediacc/account-ui/chat/ChatBarView';
import { ChatMessageList } from '@rediacc/account-ui/chat/ChatMessageList';
import { type ChatStep, chatStepsOf } from '@rediacc/account-ui/chat/message-steps';
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ApproveButtonSlot } from './ApproveButtonSlot';
import type { ChatHost } from './chat-host';
import { useFollowNewest } from './chat-scroll';
import { markEnglish } from './english-lines';
import { FreshRows, freshRowsOf } from './fresh-rows';
import type { PasskeyText } from './HomeChatPlayer';
import { CLICK_REASON } from './hold-reasons';
import { type PasskeyBeat, PasskeyMoment } from './PasskeyMoment';
import { pairValues } from './regions';
import { StepNav } from './StepNav';
import { chatShareOf, type SceneTimeline } from './scene-progress';
import type { StepCaptions } from './step-captions';
import { type ResultStep, stepTarget } from './use-autoplay';
import { useRegionPair } from './use-region-pair';
import { useSceneRing, useStateTimer } from './use-scene-ring';

export { ChatRunReplay } from './ChatRunReplay';

/** How a timeline moves and where it rests (live-sequence.ts, tab-sequence.ts). */
export interface ChatClock<S> {
  next: (state: S) => S;
  delay: (state: S) => number;
  /** The state fades out: the chat would loop, so the player moves on. */
  fading: (state: S) => boolean;
  /** The first frame at rest (the server's, and a stage scrolled back into view). */
  rest: () => S;
  /** The finished chat (a step back from the next chat). */
  final: () => S;
  /** What reduced motion opens on. */
  reducedStart: () => S;
}

/**
 * The chat's state over time, advancing while `playing`; where it would loop, the player moves on (`onEnd`). Reduced
 * motion (also when switched on mid-loop) opens on `reducedStart`, or the finished chat for a step back; a stage
 * scrolled out of view starts again from its rest frame. A new plan alone (a question card's pick, a new machine
 * pair) keeps the state.
 */
export function useChatTimeline<S>(
  clock: ChatClock<S>,
  host: ChatHost,
  reduced: boolean,
  playing: boolean
) {
  const { entry, onScreen } = host;
  const [state, setState] = useState<S>(() => (entry === 'end' ? clock.final() : clock.rest()));
  const ref = useRef(clock);
  ref.current = clock;
  const endRef = useRef(host.onEnd);
  endRef.current = host.onEnd;
  useEffect(() => {
    if (reduced) setState(entry === 'end' ? ref.current.final() : ref.current.reducedStart());
  }, [reduced, entry]);
  useEffect(() => {
    if (!onScreen && !reduced) setState(ref.current.rest());
  }, [onScreen, reduced]);
  // The scene ring (scene-progress.ts) is drawn from this timer's schedule; a pause keeps the state's remaining
  // time, so the state and the ring resume where they stopped.
  useStateTimer(state, playing, clock.delay(state), () => {
    if (clock.fading(state)) endRef.current();
    else setState((current) => ref.current.next(current));
  });
  return [state, setState] as const;
}

/**
 * The chat's result as a step of its own (sector pages round 2 capture: Next went from the last caption straight to
 * the first, so a visitor stepping by hand never saw the "Result" line, and the line showed only in the last
 * seconds of autoplay). A step past the last caption first shows the finished chat with its result (`ask`, given
 * the finished chat's state); the timeline does not move, since the step paused autoplay, so the result stays until
 * play is pressed or another step is taken. `asked` is true while the asked state is the one shown.
 */
export function useResultStep<S extends object>(state: S, final: boolean) {
  const [askedAt, setAskedAt] = useState<S | undefined>(undefined);
  return {
    asked: final && askedAt !== undefined && askedAt === state,
    ask: (at: S) => setAskedAt(() => at),
  };
}

/**
 * The step control under the bar: the chat's caption beats, led by the player's chat count. Before the first caption
 * the intro line shows alone, its dots none current: it carries no "Step 1", which the first caption then repeated
 * (cards fix 2026-12-14, item 7). A step past the last caption shows the chat's result when it has one not yet shown
 * (`result`, useResultStep); a step past either end then hands over to the player (`step` returns null there); a
 * step pauses autoplay.
 */
export function ChatNav<S>({
  captions,
  index,
  host,
  lead,
  playing,
  reduced,
  timeline,
  state,
  onState,
  seek,
  step,
  result,
  children,
}: {
  captions: StepCaptions;
  index: number;
  host: ChatHost;
  lead: { label: string; text: string } | undefined;
  /** The timeline's timer runs (autoplay, on screen): the scene ring fills only then. */
  playing: boolean;
  reduced: boolean;
  timeline: SceneTimeline<S>;
  state: S;
  onState: (state: S) => void;
  seek: (index: number) => S;
  step: (delta: -1 | 1) => S | null;
  /** The chat's result as the step after the last caption (useResultStep); none: no such step. */
  result?: ResultStep<S>;
  children?: ReactNode;
}) {
  const { play, onProgress } = host;
  const [manualState, setManualState] = useState<S | undefined>(undefined);
  const ring = useSceneRing(timeline, state, manualState, playing);
  // The chat's progress for the home hero's job chips: the beat shown, filled by its ring (none under reduced motion).
  const shown = reduced ? undefined : ring;
  const total = captions.items.length;
  const { key, from, to, ms, running } = chatShareOf(index, total, shown);
  useEffect(() => {
    onProgress?.({ key, from, to, ms, running });
  }, [onProgress, key, from, to, ms, running]);
  const go = (next: S | null, delta: -1 | 1 = 1) => {
    play.interact();
    const target = stepTarget(next, delta, result);
    if (target === null) return host.onEdge(delta);
    if (target.asked) result?.ask(target.state);
    setManualState(target.state);
    onState(target.state);
  };
  return (
    <div className="lv-demo__caption">
      <StepNav
        captions={captions}
        index={index}
        playing={play.auto}
        noToggle={reduced}
        prefix={host.prefix}
        line={index < 0 ? (captions.intro ?? '') : undefined}
        lead={lead}
        ring={shown}
        onSelect={(i) => go(seek(i))}
        onPrev={() => go(step(-1), -1)}
        onNext={() => go(step(1), 1)}
        onToggle={play.toggle}
      />
      {children}
    </div>
  );
}

/**
 * The messages in their fading view, with what lies over them (the worry's cloud, the passkey moment). The list
 * keeps the newest in view (chat-scroll.ts), and is a loop that never ends: its implicit live region would announce
 * every beat, forever, so it is turned off.
 */
export function ChatView({
  viewRef,
  fading,
  messages,
  renderStep,
  showQuestions,
  state,
  reduced,
  end,
  over,
}: {
  viewRef: RefObject<HTMLDivElement | null>;
  fading: boolean;
  messages: AiMessageBody[];
  renderStep: (step: ChatStep) => ReactNode;
  showQuestions?: boolean;
  /** The timeline's state: the list follows the newest at each. */
  state: unknown;
  reduced: boolean;
  /** After the list, inside the scroll (a story's summary card). */
  end?: ReactNode;
  /** Over the list (the worry's cloud, the passkey moment). */
  over: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useFollowNewest(scrollRef, state, reduced);
  useEffect(() => {
    scrollRef.current?.querySelector('[role="log"]')?.setAttribute('aria-live', 'off');
  });
  useLayoutEffect(() => wordsOf(scrollRef.current));
  // The whole chat: its question card and its bar stand beside this list.
  useLayoutEffect(() => markEnglish(viewRef.current?.parentElement));
  // The newest step's rows: only their pictures may still play (cards fix 2026-12-14, item 1).
  const fresh = useMemo(() => freshRowsOf(messages), [messages]);
  return (
    <div ref={viewRef} className="lv-demo__view lv-fade" data-fading={fading ? 'true' : 'false'}>
      <div ref={scrollRef} className="lv-demo__scroll">
        <FreshRows.Provider value={fresh}>
          <ChatMessageList
            messages={messages}
            renderStep={renderStep}
            {...(showQuestions ? { showQuestions } : {})}
          />
        </FreshRows.Provider>
        {end}
      </div>
      {over}
    </div>
  );
}

/**
 * Each command's words as unbreakable spans, so a narrow row wraps a command only between its words, never inside
 * `accounting@fra-1` (cards fix 2026-12-14, item 8; live-cards.css). The row's <code> holds one string, which React
 * writes as the element's text: a new command replaces the spans, and the next frame splits it again.
 */
function wordsOf(root: HTMLElement | null) {
  for (const code of root?.querySelectorAll('[data-testid="ai-command"] code') ?? []) {
    if (code.childElementCount > 0) continue;
    code.replaceChildren(
      ...(code.textContent ?? '').split(' ').flatMap((word, i) => {
        const span = document.createElement('span');
        span.textContent = word;
        return i > 0 ? [' ', span] : [span];
      })
    );
  }
}

/** The bar: a picture of the portal's input, inert and hidden from assistive technology. */
export function ChatBar({
  value,
  placeholder,
  running,
}: {
  value: string;
  placeholder: string;
  running: boolean;
}) {
  return (
    <div className="lv-demo__bar" aria-hidden="true" inert>
      <ChatBarView value={value} placeholder={placeholder} running={running} variant="hero" />
    </div>
  );
}

/** The row a held call draws: its command is what the passkey sheet shows it signs. */
export function heldStepOf(messages: readonly AiMessageBody[]) {
  for (const body of [...messages].reverse()) {
    const held = chatStepsOf(body).find((step) => step.state === 'awaiting');
    if (held) return held;
  }
  return undefined;
}

/** The messages hold a call for the passkey (a plain approval click has none). */
export function passkeyHeldIn(messages: readonly AiMessageBody[]): boolean {
  const step = heldStepOf(messages);
  return step !== undefined && step.reason !== CLICK_REASON;
}

/**
 * While `active`, the approve button under the held row (found by `data-approve-target` once its frame is drawn), and
 * whether the moment's sheet is up (`busy`): the moment's beats mirror onto the button (its waiting label).
 */
function useApproveMoment(active: boolean, viewRef: RefObject<HTMLDivElement | null>) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [beat, setBeat] = useState<PasskeyBeat>('origin');
  useEffect(() => {
    setTarget(
      active ? (viewRef.current?.querySelector<HTMLElement>('[data-approve-target]') ?? null) : null
    );
    if (!active) setBeat('origin');
  }, [active, viewRef]);
  const busy = active && (beat === 'sheet' || beat === 'tick');
  return { target, busy, setBeat };
}

/**
 * A held row's parts: the approve button under it (`slot`, null under any other row) and, while `approval`, the
 * passkey moment pressing it and signing `step`'s command (no sheet for a plain approval click).
 */
export function useHoldMoment(
  step: ChatStep | undefined,
  approval: boolean,
  viewRef: RefObject<HTMLDivElement | null>,
  passkey: PasskeyText
) {
  const { target, busy, setBeat } = useApproveMoment(approval, viewRef);
  const moment = approval && step && (
    <PasskeyMoment
      target={target}
      sheetText={step.reason === CLICK_REASON ? '' : passkey.sheet}
      command={step.commandLine}
      acceptedText={passkey.accepted}
      onBeat={setBeat}
    />
  );
  const slot = (row: ChatStep) =>
    row.state === 'awaiting' ? (
      <ApproveButtonSlot
        busy={busy}
        click={row.reason === CLICK_REASON}
        clickLabel={passkey.approve}
      />
    ) : null;
  return { moment, slot };
}

/**
 * The move's machine pair (regions.ts): one draw per play, reported to the player for the recents' titles. The chat
 * marks where each play starts with `mark` (use-region-pair.ts usePlayMark).
 */
export function usePlayPair(onFill: ChatHost['onFill']) {
  const [pair, mark] = useRegionPair();
  const values = useMemo(() => pairValues(pair), [pair]);
  useEffect(() => onFill(values), [onFill, values]);
  return [pair, mark] as const;
}
