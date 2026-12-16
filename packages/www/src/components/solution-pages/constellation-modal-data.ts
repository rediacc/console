/**
 * Server side only (SolutionConstellation.astro frontmatter): what the solution map's modal needs from the page,
 * resolved once per mount and passed as a JSON script, so the lazy modal (live/ConstellationModal.tsx) ships no
 * catalog. Only the few strings the modal reads travel: the families' and the approve button's console strings,
 * the portal's two chat namespaces (aiChat, aiTimeline), the caption sets, the passkey lines, the modal's own
 * labels, the intro video of each solution on the map (the page's locale, else English) and the sample chat of
 * each with its run (live/solution-chat-loader.ts: the chat's messages and intent, the one scenario its run
 * plays, with invented names and the step labels it shows). The browser loads only the modal's code, on the
 * first click. Until 2026-12-13 the chats, their fixtures and the namespaces were chunks
 * fetched on that play, about 320 KB against the deferred ceiling of check:ci-client-bundle-budget, whose
 * 300,000 B the click-to-play video player nearly fills on its own.
 */
import type { Language } from '../../i18n/types';
import { createTranslator } from '../../i18n/utils';
import { hasPublishedVideo, resolveSolutionVideoSources } from '../../utils/solution-video';
import type { PlayerPageData, PlayerVideo } from '../live/ConstellationPlayer';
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

/** The modal's own words (keys `visual.constellation.*`, the site's close label). */
export const PLAYER_TEXT = {
  alsoWhen: ['visual.constellation.alsoWhen', 'Also useful when'],
  readFull: ['visual.constellation.readFull', 'Read the full solution'],
  seeInApp: ['visual.constellation.seeInApp', 'See it in the app'],
  watchVideo: ['visual.constellation.watchVideo', 'Watch the video'],
  unmute: ['visual.constellation.unmute', 'Turn on sound'],
  close: ['common.buttons.close', 'Close'],
  replay: ['visual.constellation.replay', 'Replay'],
  loading: ['visual.constellation.loading', 'Loading the chat'],
} as const;

/** The solutions with a published intro video (all three files in at least one locale). */
export function videoSlugs(slugs: readonly string[]): Set<string> {
  return new Set(slugs.filter((slug) => hasPublishedVideo(slug)));
}

/** A solution's intro video in the page's locale, else English, else none. */
export function videoOf(slug: string, lang: string): PlayerVideo | undefined {
  if (!hasPublishedVideo(slug)) return undefined;
  const sources = resolveSolutionVideoSources(slug);
  const urls = sources[lang] ?? sources.en;
  return urls ? { mp4: urls.landscape, poster: urls.poster } : undefined;
}

/** The console catalog's step labels (`stepLabel*`), for the runs' step names. */
function stepLabelsOf(catalog: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(catalog).filter(([k, v]) => k.startsWith('stepLabel') && typeof v === 'string')
  );
}

/** The modal's data for the solutions `slugs` (the map's linked nodes: the page's own is not one). */
export async function constellationModalData(
  lang: Language,
  slugs: readonly string[]
): Promise<PlayerPageData> {
  const { t } = createTranslator(lang);
  const { catalog, aiChat, aiTimeline } = await chatStrings(lang);
  const labels = Object.fromEntries(
    Object.entries(PLAYER_TEXT).map(([name, [key, en]]) => [name, t(key, en)])
  ) as PlayerPageData['labels'];
  const storySets = new Set(Object.values(STORY_CAPTIONS).map((s) => s.set));
  const stepLabels = stepLabelsOf(catalog);
  const chats = Object.fromEntries(
    await Promise.all(
      slugs
        .filter((slug) => CHAT_SLUGS.has(slug))
        .map(async (slug) => [slug, await loadSolutionChat(slug, stepLabels)] as const)
    )
  );
  const videos = Object.fromEntries(
    slugs.flatMap((slug) => {
      const video = videoOf(slug, lang);
      return video ? [[slug, video] as const] : [];
    })
  );
  return {
    lang,
    console: {
      ...pickConsoleStrings(catalog, REPLAY_FAMILIES),
      approvals: approvalStrings(catalog),
    },
    chats,
    videos,
    strings: { aiChat, aiTimeline: aiTimeline ?? {} },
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
