/**
 * The window events between a stage's recents (ProductStage.astro's script) and its live island (chat-switch.ts,
 * HomeChatPlayer.tsx). No imports, so the sidebar's script stays a few lines.
 *
 * - `lv:select-chat` and `lv:chat-shown`: a recent picks a chat; the island reports the chat it shows.
 * - `lv:chat-progress`: how far the shown chat has played, for the home hero's job chips to fill.
 * - `lv:hold-chat`: the pointer or keyboard focus is on the job chips; autoplay waits until it leaves.
 */
export const SELECT_CHAT = 'lv:select-chat';
export const CHAT_SHOWN = 'lv:chat-shown';
export const CHAT_PROGRESS = 'lv:chat-progress';
export const HOLD_CHAT = 'lv:hold-chat';

export interface ChatSwitchDetail {
  stage: string;
  chat: string;
  /** Values for a recent's title placeholders (`{targetCity}`), when the chat shown holds them. */
  fill?: Readonly<Record<string, string>>;
}

/**
 * The shown chat's progress: shares of the whole chat (0 to 1) from `from` to `to` over `ms`, paused while `running`
 * is false. `key` changes with each segment (a new state of the timeline, a new play), so a pause and a resume of one
 * segment keep its place.
 */
export interface ChatProgressDetail {
  stage: string;
  chat: string;
  key: string;
  from: number;
  to: number;
  ms: number;
  running: boolean;
}

export interface HoldChatDetail {
  stage: string;
  held: boolean;
}
