/**
 * The constellation's compact chat player (operator decision 2026-12-13): a plain click on a solution node of
 * the home page's "How We Ensure Business Continuity" (SolutionConstellation.astro) plays that solution's sample
 * chat here instead of opening a popover. Mounted lazily on the first click (constellation-player-mount.tsx);
 * the click logic lives in solution-pages/constellation-player.ts.
 *
 * One chat, told as a story by LiveChatDemo.tsx's `LiveChat` with this player as its host: the worry's cloud
 * beside the thinking person while the question types (after the same 1.4 s pause), the user bubble, the reply
 * with its command row and the run animation under it (ChatRunReplay.tsx), the bar under the history, the step
 * control (StepNav.tsx), "Result · ..." at the end and after it this player's own "Also useful when ..."
 * sentence, the end held at least 6 s (PLAYER_RESULT_PACE). The chat loops on its own with its one fixed
 * worry; a manual replay (the Replay button, or the next step past the last caption) shows the intent's
 * alternates in turn (intent.ts worryOf). A step back past the first caption shows the finished chat. Under
 * prefers-reduced-motion nothing plays by itself: the question and its worry show still, the steps still step,
 * and the run shows its end frame.
 *
 * A chat with a question card (vulnerability management, vendor lock-in) is told by QuestionChat.tsx, the home
 * player's lazy card player: each answer's captions come as indices into the chat's caption set
 * (solution-chat-loader.ts `paths`) and are turned into strings here.
 *
 * Under the chat: the illustration caption (the run is synthetic) and the link to the full solution page.
 */
import { UiI18nProvider, type UiResources } from '@rediacc/account-ui/i18n';
import { useReducedMotion } from '@rediacc/account-ui/run-animations/useReducedMotion';
import { UiRoot } from '@rediacc/account-ui/UiRoot';
import { type RefObject, Suspense, useCallback, useId, useMemo, useRef, useState } from 'react';
import type { ChatHost } from './chat-host';
import { type IntentLabels, worryOf } from './intent';
import { type ChatNotes, LiveChat, questionChat } from './LiveChatDemo';
import type { ResultPace } from './live-sequence';
import type { SolutionChat } from './solution-chat-loader';
import type { CaptionSet, StepCaptions } from './step-captions';
import { useAutoplay } from './use-autoplay';
import { useOnScreen } from './use-on-screen';

/** What the page resolves on the server for the player (SolutionConstellation.astro), in its language. */
export interface PlayerPageData {
  lang: string;
  /** The console strings the families and the approve button read (never the whole namespace). */
  console: Record<string, unknown>;
  /** Every solution chat and its run, by slug, resolved on the server (solution-chat-loader.ts). */
  chats: Record<string, SolutionChat>;
  /** The portal's two chat namespaces in the page language (English where it has none). */
  strings: { aiChat: Record<string, unknown>; aiTimeline: Record<string, unknown> };
  placeholder: string;
  /** "An illustration of a run; names and timings are made up." */
  caption: string;
  intentLabels: IntentLabels;
  /** The caption sets the chats use: `hero` (ask, run, see, answer) and the stories' own. */
  captions: Partial<Record<CaptionSet, StepCaptions>>;
  notes: Record<string, ChatNotes>;
  passkey: { sheet: string; note: string; accepted: string };
  labels: { alsoWhen: string; readFull: string; close: string; replay: string; loading: string };
}

/** The node the chat belongs to. */
export interface PlayerSolution {
  slug: string;
  label: string;
  href: string;
}

export interface ConstellationPlayerProps {
  data: PlayerPageData;
  resources: UiResources;
  solution: PlayerSolution;
  /** The chat, once loaded (undefined while it loads). */
  loaded: SolutionChat | undefined;
  onClose: () => void;
  /** The heading, focused when the player opens. */
  headingRef?: RefObject<HTMLHeadingElement | null>;
}

/** Which play of the chat shows: a fresh key per play, how many manual replays, and where it starts. */
export interface PlayAt {
  key: number;
  manual: number;
  entry: 'start' | 'end';
}

export const FIRST_PLAY: PlayAt = { key: 0, manual: 0, entry: 'start' };

/** The chat looped on its own: the same worry again. */
export const loopedPlay = (at: PlayAt): PlayAt => ({ ...at, key: at.key + 1, entry: 'start' });
/** A manual replay: the next worry of the intent's pool. */
export const replayedPlay = (at: PlayAt): PlayAt => ({
  key: at.key + 1,
  manual: at.manual + 1,
  entry: 'start',
});
/** A step back past the first caption: the finished chat. */
export const finishedPlay = (at: PlayAt): PlayAt => ({ ...at, key: at.key + 1, entry: 'end' });

const ICON = {
  replay: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  close: 'M18 6 6 18M6 6l12 12',
};

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const noop = () => undefined;

/**
 * The end state (the result and its "Also useful when" line) holds at least 6 s, longer when the two lines take
 * longer to read, before the chat loops (F5 review, item 3).
 */
export const PLAYER_RESULT_PACE: ResultPace = { leastMs: 6000, withAlsoWhen: true };

/** The chat told: LiveChat as a story, hosted by the player (autoplay, visibility, loop and replays). */
function PlayerChat({
  data,
  loaded,
  at,
  host,
}: {
  data: PlayerPageData;
  loaded: SolutionChat;
  at: PlayAt;
  host: ChatHost;
}) {
  const { chat, run, story, paths } = loaded;
  const own = story ? data.captions[story.set] : undefined;
  // The objects key LiveChat's plan: kept stable per play. A chat with a question card carries each answer's
  // captions as strings of its set (question-captions.ts).
  const intent = chat.intent;
  const worry = intent ? worryOf(intent, at.manual, at.manual > 0) : undefined;
  const chats = useMemo(() => {
    const shown = intent && worry ? { ...chat, intent: { ...intent, worry } } : chat;
    if (!paths || !own) return [shown];
    const strings = Object.entries(paths).map(([branch, p]) => [
      branch,
      { items: p.items.map((i) => own.items[i] ?? ''), cues: p.cues },
    ]);
    return [{ ...shown, paths: Object.fromEntries(strings) }];
  }, [chat, intent, worry, paths, own]);
  const runs = useMemo(
    () => loaded.runs ?? (run ? { [chat.id]: run } : undefined),
    [loaded.runs, chat.id, run]
  );
  const notes = useMemo(() => {
    const mine = Object.entries(data.notes).filter(
      ([key]) => key === chat.id || key.startsWith(`${chat.id}/`)
    );
    return mine.length > 0 ? Object.fromEntries(mine) : undefined;
  }, [data.notes, chat.id]);
  const captions = own ?? data.captions.hero;
  const alsoWhen = intent?.alsoWhen;
  // A chat with a question card: its lazy player (question-chat-lazy.ts), the chunk the home player also uses.
  const Story = chat.trunk ? questionChat() : LiveChat;

  return (
    <Story
      key={at.key}
      chats={chats}
      {...(runs ? { runs } : {})}
      story
      {...(captions ? { captions } : {})}
      {...(own && story ? { cues: story.cues } : {})}
      {...(notes ? { notes } : {})}
      placeholder={data.placeholder}
      caption={data.caption}
      passkeySheet={data.passkey.sheet}
      passkeyNote={data.passkey.note}
      passkeyAccepted={data.passkey.accepted}
      intentLabels={data.intentLabels}
      {...(alsoWhen ? { resultNote: { label: data.labels.alsoWhen, text: alsoWhen } } : {})}
      resultPace={PLAYER_RESULT_PACE}
      otherTitle={data.caption}
      host={host}
    />
  );
}

/**
 * The player's own play state: autoplay (a step pauses it until play is pressed), whether it is on screen, and which play
 * of the chat shows. The chat loops with its fixed worry; Replay and a step past the last caption replay it by
 * hand (the next worry); a step before the first caption shows it finished.
 */
function usePlayerHost(rootRef: RefObject<HTMLElement | null>) {
  const reduced = useReducedMotion();
  const play = useAutoplay(reduced);
  const onScreen = useOnScreen(rootRef);
  const [at, setAt] = useState<PlayAt>(FIRST_PLAY);
  const { resume } = play;
  const replay = useCallback(() => {
    resume();
    setAt(replayedPlay);
  }, [resume]);
  const onEnd = useCallback(() => setAt(loopedPlay), []);
  const onEdge = useCallback(
    (direction: -1 | 1) => {
      if (direction > 0) replay();
      else setAt(finishedPlay);
    },
    [replay]
  );
  const host: ChatHost = {
    play,
    onScreen,
    prefix: '',
    entry: at.entry,
    onEnd,
    onEdge,
    onFill: noop,
  };
  return { at, host, replay };
}

export function ConstellationPlayer({
  data,
  resources,
  solution,
  loaded,
  onClose,
  headingRef,
}: ConstellationPlayerProps) {
  const headingId = useId();
  const rootRef = useRef<HTMLElement>(null);
  const { at, host, replay } = usePlayerHost(rootRef);
  const ready = loaded?.slug === solution.slug ? loaded : undefined;
  return (
    <UiRoot className="cxp">
      <UiI18nProvider lang={data.lang} resources={resources}>
        <section
          ref={rootRef}
          className="cxp__panel"
          aria-labelledby={headingId}
          data-cxp={solution.slug}
        >
          <div className="cxp__head">
            <h3
              ref={headingRef}
              id={headingId}
              className="cxp__title"
              tabIndex={-1}
              data-cxp-heading
            >
              {solution.label}
            </h3>
            <button
              type="button"
              className="cxp__button"
              onClick={replay}
              disabled={!ready}
              data-cxp-replay
            >
              <Icon d={ICON.replay} />
              <span>{data.labels.replay}</span>
            </button>
            <button
              type="button"
              className="cxp__button"
              aria-label={data.labels.close}
              onClick={onClose}
              data-cxp-close
            >
              <Icon d={ICON.close} />
            </button>
          </div>
          <div className="cxp__frame">
            <div className="lv-demo">
              {ready ? (
                <Suspense fallback={<p className="cxp__loading">{data.labels.loading}</p>}>
                  <PlayerChat data={data} loaded={ready} at={at} host={host} />
                </Suspense>
              ) : (
                <p className="cxp__loading">{data.labels.loading}</p>
              )}
            </div>
          </div>
          <a className="cxp__go" href={solution.href}>
            {data.labels.readFull}
            <span aria-hidden="true">→</span>
          </a>
        </section>
      </UiI18nProvider>
    </UiRoot>
  );
}
