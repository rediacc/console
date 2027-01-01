/**
 * The home hero's one player (home-acts.ts): the sample chats in turn inside the hero's ProductStage, each told
 * by its own engine (TabChatDemo.tsx with a large run picture, or LiveChatDemo.tsx's story with its passkey
 * moment), under one step control that reads "Chat N of M".
 *
 * The player owns what spans the chats: autoplay (a step pauses it until play is pressed, use-autoplay.ts), whether the
 * stage is on screen, the chat shown and the sidebar's recents (chat-switch.ts: a recent starts its chat from the
 * question; the shown chat's recent is marked current). A chat hands back where it would loop (the next chat
 * starts) and when a step goes past its first caption (the previous chat, finished) or its last (the next chat).
 * It reports how far the shown chat has played (`lv:chat-progress`, the home hero's job chips fill with it) and holds
 * autoplay while the job chips ask it to (`lv:hold-chat`: the pointer or keyboard focus on them).
 *
 * A solution page's hero (SolutionChatStage.astro) plays one chat with it: the chat loops, and the step control
 * shows the step count instead of "Chat 1 of 1".
 *
 * A story chat is told by LiveChatDemo.tsx's `LiveChat`, and one with a question card by QuestionChat.tsx: each a
 * lazy chunk fetched when such a chat is shown or is next (live-chat-lazy.ts, question-chat-lazy.ts; held statically
 * on the server, so the server HTML is complete and hydration keeps it until the chunk arrives). The first chat of
 * the home hero is a picture chat, so neither is in its first JavaScript.
 */
import { UiI18nProvider, type UiResources } from '@rediacc/account-ui/i18n';
import { useReducedMotion } from '@rediacc/account-ui/run-animations/useReducedMotion';
import { UiRoot } from '@rediacc/account-ui/UiRoot';
import { type RefObject, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChatRun } from './ChatRunReplay';
import {
  CHAT_PROGRESS,
  type ChatProgressDetail,
  HOLD_CHAT,
  type HoldChatDetail,
} from './chat-events';
import type { ChatHost } from './chat-host';
import { stageOf, useChatSwitch } from './chat-switch';
import { afterEnd, FIRST_AT, type PlayerAt, pastEdge, pickedAt } from './home-acts';
import type { IntentLabels } from './intent';
import type { ChatNotes, LiveChat as LiveChatData } from './LiveChatDemo';
import { liveChat, preloadLiveChat } from './live-chat-lazy';
import { preloadQuestionChat, questionChat } from './question-chat-lazy';
import { preloadFamilies } from './replay-families';
import type { ChatShare } from './scene-progress';
import { fill, type StepCaptions } from './step-captions';
import { TabChat, type TabChatProps } from './TabChatDemo';
import { useAutoplay } from './use-autoplay';
import { useOnScreen } from './use-on-screen';

/** A chat told with a large run picture. */
export type PictureChat = { kind: 'picture' } & Omit<
  TabChatProps,
  'lang' | 'placeholder' | 'caption' | 'intentLabels' | 'passkey'
>;

/** A chat told as a story (the passkey moment, the summary card). Objects are kept stable: they key the plan. */
export interface StoryChat {
  kind: 'story';
  chatId: string;
  chats: readonly LiveChatData[];
  runs?: Readonly<Record<string, ChatRun>>;
  captions: StepCaptions;
  /** The story's own caption beats; without them the captions follow the plain ask, run, see, answer. */
  cues?: readonly number[];
  notes?: Readonly<Record<string, ChatNotes>>;
}

export type PlayerChat = PictureChat | StoryChat;

/** Whether a chat asks a question card (told by QuestionChat.tsx, a lazy chunk). */
const asks = (chat: PlayerChat | undefined) =>
  chat?.kind === 'story' && chat.chats.some((c) => c.trunk);

/** The run animation families a chat plays (its picture's, or each run's under its command rows). */
function familiesOf(chat: PlayerChat | undefined) {
  if (!chat) return [];
  return chat.kind === 'picture'
    ? [chat.family]
    : Object.values(chat.runs ?? {}).map((r) => r.family);
}

export interface HomeChatPlayerProps {
  lang: string;
  /** The portal strings every chat reads (aiChat, aiTimeline, the families' and the approve button's console keys). */
  resources: UiResources;
  chats: readonly PlayerChat[];
  placeholder: string;
  /** "An illustration of a run; names and timings are made up." */
  caption: string;
  /** "Chat {{current}} of {{total}}"; not shown when the player plays one chat (a solution page's hero). */
  chatCount: string;
  intentLabels: IntentLabels;
  passkey: PasskeyText;
}

/** The passkey moment's lines and the plain approval click's label (step-captions.ts PASSKEY_TEXT). */
export interface PasskeyText {
  sheet: string;
  note: string;
  accepted: string;
  approve: string;
}

/** Whether the stage's job chips hold autoplay (ProductStage.astro's `lv:hold-chat`, from the pointer or focus). */
function useHeld(rootRef: RefObject<HTMLElement | null>): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<HoldChatDetail>).detail;
      if (detail.stage === stageOf(rootRef.current)) setHeld(detail.held);
    };
    window.addEventListener(HOLD_CHAT, listener);
    return () => window.removeEventListener(HOLD_CHAT, listener);
  }, [rootRef]);
  return held;
}

export default function HomeChatPlayer({
  lang,
  resources,
  chats,
  placeholder,
  caption,
  chatCount,
  intentLabels,
  passkey,
}: HomeChatPlayerProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const autoplay = useAutoplay(reduced);
  const held = useHeld(rootRef);
  // The job chips hold autoplay while the pointer or keyboard focus is on them (WCAG 2.2.2, beside the pause button).
  const play = held ? { ...autoplay, auto: false } : autoplay;
  const onScreen = useOnScreen(rootRef);
  const [at, setAt] = useState<PlayerAt>(FIRST_AT);
  const [values, setValues] = useState<Readonly<Record<string, string>> | undefined>(undefined);
  const total = chats.length;

  const ids = useMemo(() => chats.map((c) => c.chatId), [chats]);
  const { resume } = play;
  const pick = useCallback(
    (index: number) => {
      resume();
      setAt((current) => pickedAt(current, index));
    },
    [resume]
  );
  useChatSwitch(rootRef, ids, ids[at.index], pick, values);

  const onEnd = useCallback(() => setAt((current) => afterEnd(current, total)), [total]);
  const onEdge = useCallback(
    (direction: -1 | 1) => setAt((current) => pastEdge(current, direction, total)),
    [total]
  );
  const chat = chats[at.index];
  const shownId = chat?.chatId;
  const playKey = at.key;
  const onProgress = useCallback(
    (share: ChatShare) => {
      const stage = stageOf(rootRef.current);
      if (!stage || !shownId) return;
      const detail: ChatProgressDetail = {
        ...share,
        stage,
        chat: shownId,
        key: `${playKey}:${share.key}`,
      };
      window.dispatchEvent(new CustomEvent<ChatProgressDetail>(CHAT_PROGRESS, { detail }));
    },
    [shownId, playKey]
  );
  const host: ChatHost = {
    play,
    onScreen,
    prefix: total > 1 ? fill(chatCount, { current: at.index + 1, total }) : '',
    entry: at.entry,
    opening: at.key === FIRST_AT.key,
    onEnd,
    onEdge,
    onFill: setValues,
    onProgress,
  };
  // The shown chat's families and the next one's: each family but the fork's is its own chunk (replay-families.ts).
  // A chat with a question card loads its player the same way.
  useEffect(() => {
    const next = chats[(at.index + 1) % total];
    preloadFamilies([...familiesOf(chats[at.index]), ...familiesOf(next)]);
    if (asks(chats[at.index]) || asks(next)) preloadQuestionChat();
    else if (chats[at.index]?.kind === 'story' || next?.kind === 'story') preloadLiveChat();
  }, [chats, at.index, total]);
  const Story = asks(chat) ? questionChat() : liveChat();

  return (
    <UiRoot className="lv-demo">
      <UiI18nProvider lang={lang} resources={resources}>
        <div ref={rootRef} className="lv-player" data-home-player data-chat={chat?.chatId}>
          {chat?.kind === 'picture' && (
            <TabChat
              key={at.key}
              {...chat}
              lang={lang}
              placeholder={placeholder}
              caption={caption}
              intentLabels={intentLabels}
              passkey={passkey}
              host={host}
            />
          )}
          {chat?.kind === 'story' && (
            <Suspense fallback={null}>
              <Story
                key={at.key}
                chats={chat.chats}
                runs={chat.runs}
                captions={chat.captions}
                {...(chat.cues ? { cues: chat.cues } : {})}
                notes={chat.notes}
                placeholder={placeholder}
                caption={caption}
                passkey={passkey}
                intentLabels={intentLabels}
                host={host}
              />
            </Suspense>
          )}
        </div>
      </UiI18nProvider>
    </UiRoot>
  );
}
