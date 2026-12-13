/**
 * Server side only (Astro frontmatter of HomeChatStage.astro and SolutionChatStage.astro): what the chat islands
 * need of the sample chats, resolved once. Never import this from an island: replay-props.ts reads the shared
 * package's fixtures.
 */
import { loadUiResources } from '@rediacc/account-ui';
import type { SampleChat } from '../../data/sample-chats';
import type { ChatRun } from './ChatRunReplay';
import { omitRunData, RUN_DATA_OMIT, runDataOf, SCENARIO } from './chat-run-data';
import { fixtureFileOf, isReplayFamily, paceOf, type ReplayFamily } from './family-replay-data';
import type { ChatNotes, LiveChat } from './LiveChatDemo';
import { replayRun } from './replay-props';
import { CVE_SUMMARY_TEXT } from './step-captions';

type Translate = (key: string, fallback?: string) => string;
type Catalog = Readonly<Record<string, unknown>>;

/** The portal strings for a page: its language over English, as the islands read them. */
export async function chatStrings(lang: string) {
  const [en, local] = await Promise.all([loadUiResources('en'), loadUiResources(lang)]);
  const catalog: Catalog = { ...(en.console ?? {}), ...(local.console ?? {}) };
  const storage: Catalog = { ...(en.configStorage ?? {}), ...(local.configStorage ?? {}) };
  return { aiChat: local.aiChat, aiTimeline: local.aiTimeline, catalog, storage };
}

/** The few named strings of a catalog object, never the whole namespace. */
export function pick(from: Catalog, keys: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(
    keys.filter((k) => typeof from[k] === 'string').map((k) => [k, from[k]])
  );
}

/** The approve button's two labels (console `approvals.*`). */
export function approvalStrings(catalog: Catalog): Record<string, unknown> {
  return pick((catalog.approvals ?? {}) as Catalog, ['tapButton', 'tapWaiting']);
}

/** A sample chat as the island takes it: without its maintainer notes. */
export function liveChatOf({ id, family, fixture, messages, intent }: SampleChat): LiveChat {
  return { id, family, fixture, messages, ...(intent ? { intent } : {}) };
}

/**
 * Each chat's run animation under its first command row: the chat's synthetic fixture with invented names,
 * played once in about 2.2 s; with the 1.2 s settle it ends inside the row's reading time
 * (live-sequence.ts LIVE_READING.perRow). Also the families they need strings of.
 */
export function chatRunsOf(
  chats: readonly LiveChat[],
  catalog: Catalog
): { runs: Record<string, ChatRun>; families: ReplayFamily[] } {
  const runs: Record<string, ChatRun> = {};
  const families = new Set<ReplayFamily>();
  for (const chat of chats) {
    if (!isReplayFamily(chat.family)) continue;
    const scenario = SCENARIO[chat.id] ?? 'succeeded';
    const run = replayRun(chat.family, fixtureFileOf(chat.fixture), scenario, catalog, (events) =>
      runDataOf(chat, events)
    );
    const events = omitRunData(run.events, RUN_DATA_OMIT[chat.id] ?? []);
    runs[chat.id] = { ...run, events, stepMs: paceOf(events.length, 2200, 120, 500) };
    families.add(chat.family);
  }
  return { runs, families: [...families] };
}

/**
 * The vulnerability story's check row names what was found, and the story ends on a summary card (round 3,
 * item 2). The advisory, its severity and the image versions are invented.
 */
export function chatNotesOf(t: Translate): Record<string, ChatNotes> {
  const cve = (k: keyof typeof CVE_SUMMARY_TEXT) => {
    const [key, en] = CVE_SUMMARY_TEXT[k];
    return t(key, en);
  };
  return {
    'fix-a-cve': {
      firstRow: cve('severity'),
      summary: { title: cve('title'), lines: [cve('exposed'), cve('fixed'), cve('recheck')] },
    },
  };
}
