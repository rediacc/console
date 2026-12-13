/**
 * The constellation player's lazy entry (SolutionConstellation.astro imports it with a dynamic import on the
 * first plain click of a solution node): mounts ConstellationPlayer.tsx into the player's slot, loads the page
 * language's two chat namespaces once and each solution's chat on demand (solution-chat-loader.ts), keeping the
 * ones loaded so switching back is instant. It brings the shared UI's stylesheets and the live CSS with it, so a
 * page that never plays a chat never loads them for this.
 */
import '@rediacc/account-ui/tokens.generated.css';
import '@rediacc/account-ui/ui.generated.css';
import '../../styles/live.css';
import type { UiResources } from '@rediacc/account-ui/i18n';
import { createRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  ConstellationPlayer,
  type PlayerPageData,
  type PlayerSolution,
} from './ConstellationPlayer';
import { loadChatStrings, loadSolutionChat, type SolutionChat } from './solution-chat-loader';

export interface MountedPlayer {
  show: (solution: PlayerSolution) => void;
  hide: () => void;
}

/** Mounts the player into `slot`; resolves once the page language's chat strings have loaded. */
export async function mountPlayer(
  slot: HTMLElement,
  data: PlayerPageData,
  onClose: () => void
): Promise<MountedPlayer> {
  const strings = await loadChatStrings(data.lang);
  const resources: UiResources = { ...strings, console: data.console };
  const root = createRoot(slot);
  const heading = createRef<HTMLHeadingElement>();
  const chats = new Map<string, SolutionChat>();
  let shown: PlayerSolution | null = null;

  const render = (solution: PlayerSolution) => {
    root.render(
      <ConstellationPlayer
        key={solution.slug}
        data={data}
        resources={resources}
        solution={solution}
        loaded={chats.get(solution.slug)}
        onClose={onClose}
        headingRef={heading}
      />
    );
  };

  return {
    show(solution) {
      shown = solution;
      // Synchronous, so the caller can move focus to the heading right after.
      flushSync(() => render(solution));
      if (chats.has(solution.slug)) return;
      loadSolutionChat(solution.slug, data.stepLabels).then(
        (chat) => {
          chats.set(solution.slug, chat);
          if (shown?.slug === solution.slug) render(solution);
        },
        // The heading and the link stay: the link still leads to the solution.
        () => undefined
      );
    },
    hide() {
      shown = null;
      root.render(null);
    },
  };
}
