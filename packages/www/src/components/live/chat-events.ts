/**
 * The two window events between a stage's sidebar recents (ProductStage.astro's script) and its live island
 * (chat-switch.ts). No imports, so the sidebar's script stays a few lines.
 */
export const SELECT_CHAT = 'lv:select-chat';
export const CHAT_SHOWN = 'lv:chat-shown';

export interface ChatSwitchDetail {
  stage: string;
  chat: string;
  /** Values for a recent's title placeholders (`{targetCity}`), when the chat shown holds them. */
  fill?: Readonly<Record<string, string>>;
}
