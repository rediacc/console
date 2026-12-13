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
 * prefers-reduced-motion: then the first chat stays complete and no timer runs.
 *
 * `renderAnimation` puts content under a command row; without it, `runs` puts each chat's run animation (a
 * shared family replaying its synthetic fixture once, ChatRunReplay.tsx) under the chat's first command row; with
 * neither the rows draw alone.
 */
// Deep paths, never the package index: the index also re-exports AssistantText (markdown through streamdown,
// and zod schemas built at load by @rediacc/shared/ai/suggestion), which bundlers keep as a side effect.
import { ChatBarView } from '@rediacc/account-ui/chat/ChatBarView';
import { ChatMessageList } from '@rediacc/account-ui/chat/ChatMessageList';
import type { ChatStep } from '@rediacc/account-ui/chat/message-steps';
import { UiI18nProvider, type UiResources } from '@rediacc/account-ui/i18n';
import { UiRoot } from '@rediacc/account-ui/UiRoot';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { SampleChat } from '../../data/sample-chats';
import { type ChatRun, ChatRunReplay } from './ChatRunReplay';
import {
  delayOf,
  firstCallIdOf,
  framesOf,
  initialState,
  type LiveState,
  nextState,
  questionOf,
  viewOf,
} from './live-sequence';
import { useOnScreen } from './use-on-screen';

/** What the demo needs of a sample chat (the page leaves out the maintainer notes). */
export interface LiveChat {
  id: SampleChat['id'];
  family: SampleChat['family'];
  fixture: SampleChat['fixture'];
  messages: SampleChat['messages'];
}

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

export default function LiveChatDemo({
  lang,
  resources,
  chats,
  placeholder,
  caption,
  renderAnimation,
  runs,
}: LiveChatDemoProps) {
  const frames = useMemo(() => chats.map((chat) => framesOf(chat.messages)), [chats]);
  const questions = useMemo(() => chats.map((chat) => questionOf(chat.messages)), [chats]);
  const firstCalls = useMemo(() => chats.map((chat) => firstCallIdOf(chat.messages)), [chats]);
  const [state, setState] = useState<LiveState>(() => initialState(frames));

  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const onScreen = useOnScreen(rootRef);
  const playing = !reduced && onScreen && chats.length > 0;

  // Reduced motion (also when switched on mid-loop) shows the first chat complete.
  useEffect(() => {
    if (reduced) setState(initialState(frames));
  }, [reduced, frames]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(
      () => setState((current) => nextState(current, frames, questions)),
      delayOf(state, frames, questions)
    );
    return () => window.clearTimeout(timer);
  }, [playing, state, frames, questions]);

  // The list is a loop that never ends: its implicit live region would announce every beat, forever.
  useEffect(() => {
    scrollRef.current?.querySelector('[role="log"]')?.setAttribute('aria-live', 'off');
  });

  const view = viewOf(state, frames, questions);
  const chat = chats[state.chat];

  // Follow the newest message like the portal does, inside the frame only (never scroll the page).
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on every new frame, by design
  useEffect(() => {
    const el = scrollRef.current;
    if (el && !reduced) el.scrollTop = el.scrollHeight;
  }, [state, reduced]);

  const run = chat ? runs?.[chat.id] : undefined;
  const firstCall = firstCalls[state.chat];
  const chatRun = (step: ChatStep) =>
    run && step.id === firstCall ? <ChatRunReplay run={run} playing={onScreen} /> : null;
  let renderStep: ((step: ChatStep) => ReactNode) | undefined;
  if (renderAnimation && chat) renderStep = (step) => renderAnimation(step, chat);
  else if (run) renderStep = chatRun;

  return (
    <UiRoot className="lv-demo">
      <UiI18nProvider lang={lang} resources={resources}>
        <div ref={rootRef} className="lv-demo__inner" data-live-chat data-chat={chat?.id}>
          <p className="sr-only">{caption}</p>
          <div ref={scrollRef} className="lv-demo__scroll">
            <ChatMessageList messages={view.messages} renderStep={renderStep} />
          </div>
          <div className="lv-demo__bar" aria-hidden="true" inert>
            <ChatBarView
              value={view.value}
              placeholder={placeholder}
              running={view.running}
              variant="hero"
            />
          </div>
        </div>
      </UiI18nProvider>
    </UiRoot>
  );
}
