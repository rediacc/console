/**
 * Server only: the story chat (LiveChatDemo.tsx `LiveChat`) imported statically and held (live-chat-lazy.ts
 * holdLiveChat), so server rendering draws a story chat at once and never streams a Suspense fallback. Imported
 * for its effect by the .astro files that render the player (HomeChatStage, SolutionChatStage); never from an
 * island, where it would put the story back in the player's first JavaScript.
 */

import { LiveChat } from './LiveChatDemo';
import { holdLiveChat } from './live-chat-lazy';

holdLiveChat(LiveChat);
