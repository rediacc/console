/**
 * The question card's player (QuestionChat.tsx), lazy in the browser: the card, its pointer and the branching
 * load as their own chunk when a chat with a card is shown or is next (`preloadQuestionChat`), never in the
 * player's first JavaScript (check:ci-client-bundle-budget). Draw it inside a Suspense boundary: during hydration
 * that keeps the server's markup until the chunk arrives.
 *
 * ON THE SERVER IT IS STATIC (question-chat-server.ts, imported by the .astro files that render the player), so
 * the server HTML is complete and never streams a fallback; the same pattern as replay-families.ts.
 */
import { type ComponentType, lazy } from 'react';
import type { LiveChatProps } from './LiveChatDemo';

type Module = { default: ComponentType<LiveChatProps> };

let held: ComponentType<LiveChatProps> | undefined;
let made: ComponentType<LiveChatProps> | undefined;
let request: Promise<Module> | undefined;

// One request for the page's life: React.lazy keeps the first promise anyway.
const load = (): Promise<Module> => (request ??= import('./QuestionChat'));

/** The question card's player: the held one, or a lazy one (one wrapper for the page's life). */
export function questionChat(): ComponentType<LiveChatProps> {
  if (held) return held;
  made ??= lazy(load);
  return made;
}

/** Starts fetching the player's chunk (a chat with a card is about to be shown). */
export function preloadQuestionChat(): void {
  load().catch(() => {});
}

/** Server only (question-chat-server.ts): holds the player, so server rendering never suspends. */
export function holdQuestionChat(component: ComponentType<LiveChatProps>): void {
  held = component;
}
