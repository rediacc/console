/**
 * The constellation player's lazy entry (SolutionConstellation.astro imports it with a dynamic import on the
 * first plain click of a solution node): mounts ConstellationPlayer.tsx into the player's slot. The chats, their
 * runs and the two chat namespaces arrive with the page's player data (resolved on the server), so switching
 * chats loads nothing but a run family's chunk (replay-families.ts). It brings the shared UI's stylesheets
 * and the live CSS with it, so a page that never plays a chat never loads them for this.
 */
import '@rediacc/account-ui/tokens.generated.css';
import '@rediacc/account-ui/ui.generated.css';
import '../../styles/live.css';
import './live-cards.css';
import type { UiResources } from '@rediacc/account-ui/i18n';
import { createRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  ConstellationPlayer,
  type PlayerPageData,
  type PlayerSolution,
} from './ConstellationPlayer';
import { preloadQuestionChat } from './LiveChatDemo';
import { preloadFamilies } from './replay-families';

export interface MountedPlayer {
  show: (solution: PlayerSolution) => void;
  hide: () => void;
}

/** Mounts the player into `slot`. */
export function mountPlayer(
  slot: HTMLElement,
  data: PlayerPageData,
  onClose: () => void
): MountedPlayer {
  const resources: UiResources = { ...data.strings, console: data.console };
  const root = createRoot(slot);
  const heading = createRef<HTMLHeadingElement>();

  const render = (solution: PlayerSolution) => {
    root.render(
      <ConstellationPlayer
        key={solution.slug}
        data={data}
        resources={resources}
        solution={solution}
        loaded={data.chats[solution.slug]}
        onClose={onClose}
        headingRef={heading}
      />
    );
  };

  return {
    show(solution) {
      const loaded = data.chats[solution.slug];
      // A chat with a question card: every answer's picture and the card's player (question-chat-lazy.ts).
      preloadFamilies([loaded?.run, ...Object.values(loaded?.runs ?? {})].map((r) => r?.family));
      if (loaded?.chat.trunk) preloadQuestionChat();
      // Synchronous, so the caller can move focus to the heading right after.
      flushSync(() => render(solution));
    },
    hide() {
      root.render(null);
    },
  };
}
