/**
 * The solution map's modal, lazy entry (SolutionConstellation.astro imports it with a dynamic import on the first
 * plain click of a solution node): mounts ConstellationModal.tsx into a container at the end of the body. The
 * chats, their runs, the videos and the two chat namespaces arrive with the page's modal data (resolved on the
 * server), so opening another solution loads nothing but a run family's chunk (replay-families.ts) or the video
 * player. It brings the shared UI's stylesheets, the live CSS and the modal's own with it, so a page whose map is
 * never clicked never loads them for this.
 */
import '@rediacc/account-ui/tokens.generated.css';
import '@rediacc/account-ui/ui.generated.css';
import '../../styles/live.css';
import './live-cards.css';
import '../../styles/constellation-modal.css';
import type { UiResources } from '@rediacc/account-ui/i18n';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { ModalHandle } from '../solution-pages/constellation-modal';
import { ConstellationModal } from './ConstellationModal';
import type { PlayerPageData } from './ConstellationPlayer';
import { preloadQuestionChat } from './LiveChatDemo';
import { preloadFamilies } from './replay-families';

/** Mounts the modal for one map; `onClose` steps back over its history entry (constellation-modal.ts). */
export function mountModal(data: PlayerPageData, onClose: () => void): ModalHandle {
  const resources: UiResources = { ...data.strings, console: data.console };
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let opened = 0;

  return {
    show(target, view) {
      const loaded = data.chats[target.slug];
      // A chat with a question card: every answer's picture and the card's player (question-chat-lazy.ts).
      preloadFamilies([loaded?.run, ...Object.values(loaded?.runs ?? {})].map((r) => r?.family));
      if (loaded?.chat.trunk) preloadQuestionChat();
      opened++;
      // Synchronous, so the dialog is in the page before the click's handler returns.
      flushSync(() =>
        root.render(
          <ConstellationModal
            key={opened}
            data={data}
            resources={resources}
            target={target}
            view={view}
            onClose={onClose}
          />
        )
      );
    },
    hide() {
      flushSync(() => root.render(null));
    },
  };
}
