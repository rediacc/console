/**
 * Server side only (SolutionConstellation.astro frontmatter): what the constellation's chat player needs from the
 * page, resolved once per language and passed as a JSON script, so the lazy player (live/ConstellationPlayer.tsx)
 * ships no catalog. Only the few strings the player reads travel: the families' and the approve button's console
 * strings, the portal's two chat namespaces (aiChat, aiTimeline), the caption sets, the passkey lines, the player's
 * own labels, and every solution chat with its run (live/solution-chat-loader.ts: the chat's messages and intent,
 * the one scenario its run plays, with invented names and the step labels it shows). The browser loads only the
 * player's code, on the first play. Until 2026-12-13 the chats, their fixtures and the namespaces were chunks
 * fetched on that play, about 320 KB against the deferred ceiling of check:ci-client-bundle-budget, whose
 * 300,000 B the click-to-play video player nearly fills on its own.
 */
import type { Language } from '../../i18n/types';
import { createTranslator } from '../../i18n/utils';
import type { PlayerPageData } from '../live/ConstellationPlayer';
import { approvalStrings, chatNotesOf, chatStrings } from '../live/chat-stage-data';
import { pickConsoleStrings, REPLAY_FAMILIES } from '../live/family-replay-data';
import { intentLabelsOf } from '../live/intent';
import { loadSolutionChat } from '../live/solution-chat-loader';
import { captionsOf, PASSKEY_TEXT, STORY_CAPTIONS } from '../live/step-captions';

/** The solutions with a sample chat (one file each; integrations and encryption have none). */
export const CHAT_SLUGS: ReadonlySet<string> = new Set(
  Object.keys(import.meta.glob('../../data/sample-chats/solutions/*.json')).map((path) =>
    path.replace(/^.*\/([^/]+)\.json$/, '$1')
  )
);

/** The player's own words (keys `visual.constellation.*`). */
export const PLAYER_TEXT = {
  alsoWhen: ['visual.constellation.alsoWhen', 'Also useful when'],
  readFull: ['visual.constellation.readFull', 'Read the full solution'],
  close: ['visual.constellation.close', 'Close the chat'],
  replay: ['visual.constellation.replay', 'Replay'],
  loading: ['visual.constellation.loading', 'Loading the chat'],
} as const;

/** The console catalog's step labels (`stepLabel*`), for the runs' step names. */
function stepLabelsOf(catalog: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(catalog).filter(([k, v]) => k.startsWith('stepLabel') && typeof v === 'string')
  );
}

export async function constellationPlayerData(lang: Language): Promise<PlayerPageData> {
  const { t } = createTranslator(lang);
  const { catalog, aiChat, aiTimeline } = await chatStrings(lang);
  const labels = Object.fromEntries(
    Object.entries(PLAYER_TEXT).map(([name, [key, en]]) => [name, t(key, en)])
  ) as PlayerPageData['labels'];
  const storySets = new Set(Object.values(STORY_CAPTIONS).map((s) => s.set));
  const stepLabels = stepLabelsOf(catalog);
  const chats = Object.fromEntries(
    await Promise.all(
      [...CHAT_SLUGS].map(async (slug) => [slug, await loadSolutionChat(slug, stepLabels)] as const)
    )
  );
  return {
    lang,
    console: {
      ...pickConsoleStrings(catalog, REPLAY_FAMILIES),
      approvals: approvalStrings(catalog),
    },
    chats,
    strings: { aiChat: aiChat ?? {}, aiTimeline: aiTimeline ?? {} },
    placeholder: t('home.stage.ask'),
    caption: t('home.stage.illustration'),
    intentLabels: intentLabelsOf(t),
    captions: Object.fromEntries(
      ['hero' as const, ...storySets].map((set) => [set, captionsOf(t, set)])
    ),
    notes: chatNotesOf(t),
    passkey: {
      sheet: t(...PASSKEY_TEXT.sheet),
      note: t(...PASSKEY_TEXT.note),
      accepted: t(...PASSKEY_TEXT.accepted),
      approve: t(...PASSKEY_TEXT.approve),
    },
    labels,
  };
}

/** The data as the text of a JSON script: `<` escaped, so no string can close the script element. */
export function playerDataJson(data: PlayerPageData): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
