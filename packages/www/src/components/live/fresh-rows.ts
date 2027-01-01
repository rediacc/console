/**
 * The command rows a chat frame drew last: the calls of the newest message's last step (chat-shell.tsx ChatView).
 * Only a picture under one of them may still play; a picture under any other row has text or rows drawn after it,
 * so it shows its settled end at once (ChatRunReplay.tsx). Undefined outside a chat view: the picture plays.
 * Cards fix 2026-12-14, item 1: a result sentence showed under a row whose picture still read "Running".
 */
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import { createContext } from 'react';

export const FreshRows = createContext<ReadonlySet<string> | undefined>(undefined);

/** The tool call ids of the newest message's last step: the rows nothing is drawn after. */
export function freshRowsOf(messages: readonly AiMessageBody[]): ReadonlySet<string> {
  return new Set((messages.at(-1)?.steps?.at(-1)?.calls ?? []).map((c) => c.toolCallId));
}
