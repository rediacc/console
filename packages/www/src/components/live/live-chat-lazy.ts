/**
 * The story chat (LiveChatDemo.tsx `LiveChat`), lazy in the browser: the first chat of the home hero and of the
 * environment-cloning page is a picture chat (TabChatDemo.tsx), so the story's player, its timeline and its passkey
 * moment load as their own chunk when a story chat is shown or is next (`preloadLiveChat`), never in the player's
 * first JavaScript (check:ci-client-bundle-budget). Draw it inside a Suspense boundary: during hydration that keeps
 * the server's markup until the chunk arrives (a solution page whose one chat is a story).
 *
 * ON THE SERVER IT IS STATIC (live-chat-server.ts, imported by the .astro files that render the player), so the
 * server HTML is complete and never streams a fallback; the same pattern as question-chat-lazy.ts.
 */
import { type ComponentType, lazy } from 'react';
import type { LiveChatProps } from './LiveChatDemo';

type Module = { LiveChat: ComponentType<LiveChatProps> };

let held: ComponentType<LiveChatProps> | undefined;
let made: ComponentType<LiveChatProps> | undefined;
let request: Promise<Module> | undefined;

// One request for the page's life: React.lazy keeps the first promise anyway.
const load = (): Promise<Module> => (request ??= import('./LiveChatDemo'));

/** The story chat: the held one, or a lazy one (one wrapper for the page's life). */
export function liveChat(): ComponentType<LiveChatProps> {
  if (held) return held;
  made ??= lazy(() => load().then((m) => ({ default: m.LiveChat })));
  return made;
}

/** Starts fetching the story's chunk (a story chat is about to be shown). */
export function preloadLiveChat(): void {
  load().catch(() => {});
}

/** Server only (live-chat-server.ts): holds the story chat, so server rendering never suspends. */
export function holdLiveChat(component: ComponentType<LiveChatProps>): void {
  held = component;
}
