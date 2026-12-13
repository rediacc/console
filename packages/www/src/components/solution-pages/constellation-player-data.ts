/**
 * Server side only (SolutionConstellation.astro frontmatter): what the constellation's chat player needs from the
 * page, resolved once per language and passed as a JSON script, so the lazy player (live/ConstellationPlayer.tsx)
 * ships no catalog. Only the few strings the player reads travel: the families' and the approve button's console
 * strings, the step labels, the caption sets, the passkey lines and the player's own labels. The chats themselves
 * and the two chat namespaces load in the browser on the first play (live/solution-chat-loader.ts).
 */
import type { Language } from '../../i18n/types';
import { createTranslator } from '../../i18n/utils';
import type { PlayerPageData } from '../live/ConstellationPlayer';
import { approvalStrings, chatNotesOf, chatStrings } from '../live/chat-stage-data';
import { pickConsoleStrings, REPLAY_FAMILIES } from '../live/family-replay-data';
import { intentLabelsOf } from '../live/intent';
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
  const { catalog } = await chatStrings(lang);
  const labels = Object.fromEntries(
    Object.entries(PLAYER_TEXT).map(([name, [key, en]]) => [name, t(key, en)])
  ) as PlayerPageData['labels'];
  const storySets = new Set(Object.values(STORY_CAPTIONS).map((s) => s.set));
  return {
    lang,
    console: {
      ...pickConsoleStrings(catalog, REPLAY_FAMILIES),
      approvals: approvalStrings(catalog),
    },
    stepLabels: stepLabelsOf(catalog),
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
    },
    labels,
  };
}

/** The data as the text of a JSON script: `<` escaped, so no string can close the script element. */
export function playerDataJson(data: PlayerPageData): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
