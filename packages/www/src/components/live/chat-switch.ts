/**
 * The portal shell's sidebar recents switch the sample conversation a stage plays (operator addition, round 3):
 * the sidebar (ProductStage.astro, plain markup and a small script) and the island talk through two window events
 * named for the stage (`data-stage`), so the island ships no sidebar code and the sidebar no React.
 *
 * - `lv:select-chat` {stage, chat}: a recent was picked; the island starts that chat from its question.
 * - `lv:chat-shown` {stage, chat}: the island now shows that chat; the sidebar marks its recent current.
 */
import { type RefObject, useEffect } from 'react';
import { CHAT_SHOWN, type ChatSwitchDetail, SELECT_CHAT } from './chat-events';

export { CHAT_SHOWN, type ChatSwitchDetail, SELECT_CHAT };

/** The stage id an element sits in. */
export function stageOf(el: Element | null): string | undefined {
  return el?.closest<HTMLElement>('[data-stage]')?.dataset.stage;
}

/** The index of a picked chat among the ones a stage plays, or -1. */
export function pickedIndex(
  ids: readonly string[],
  detail: ChatSwitchDetail,
  stage: string | undefined
): number {
  if (!stage || detail.stage !== stage) return -1;
  return ids.indexOf(detail.chat);
}

/** Calls `onPick` with a chat's index when the stage's sidebar picks it, and announces the chat shown. */
export function useChatSwitch(
  rootRef: RefObject<HTMLElement | null>,
  ids: readonly string[],
  shown: string | undefined,
  onPick: (index: number) => void,
  fill?: Readonly<Record<string, string>>
): void {
  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<ChatSwitchDetail>).detail;
      const at = pickedIndex(ids, detail, stageOf(rootRef.current));
      if (at >= 0) onPick(at);
    };
    window.addEventListener(SELECT_CHAT, listener);
    return () => window.removeEventListener(SELECT_CHAT, listener);
  }, [rootRef, ids, onPick]);

  useEffect(() => {
    const stage = stageOf(rootRef.current);
    if (!stage || !shown) return;
    const detail: ChatSwitchDetail = { stage, chat: shown, ...(fill ? { fill } : {}) };
    window.dispatchEvent(new CustomEvent<ChatSwitchDetail>(CHAT_SHOWN, { detail }));
  }, [rootRef, shown, fill]);
}
