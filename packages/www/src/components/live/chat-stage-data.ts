/**
 * Server side only (Astro frontmatter of HomeChatStage.astro and SolutionChatStage.astro): what the chat islands
 * need of the sample chats, resolved once. Never import this from an island: replay-props.ts reads the shared
 * package's fixtures.
 */
import { loadUiResources } from '@rediacc/account-ui';
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import type { SampleChat } from '../../data/sample-chats';
import type { Language } from '../../i18n/types';
import { createTranslator } from '../../i18n/utils';
import type { ChatRun } from './ChatRunReplay';
import { omitRunData, RUN_DATA_OMIT, runDataOf, SCENARIO } from './chat-run-data';
import { fixtureFileOf, isReplayFamily, paceOf, type ReplayFamily } from './family-replay-data';
import type { ChatNotes, LiveChat } from './LiveChatDemo';
import { familyRunOf, pictureRunOf } from './picture-run';
import { replayRun } from './replay-props';
import { ANSWER_TEXT, CVE_SUMMARY_TEXT } from './step-captions';

const DEFAULT_SCENARIO = 'succeeded';

type Translate = (key: string, fallback?: string) => string;
type Catalog = Readonly<Record<string, unknown>>;

const namesIn = (words: Catalog | undefined): Catalog => (words?.stepNames ?? {}) as Catalog;

/**
 * The portal strings for a page: its language over English, as the islands read them; the answered record's two
 * lines are the site's own (step-captions.ts ANSWER_TEXT).
 */
export async function chatStrings(lang: string) {
  const [en, local] = await Promise.all([loadUiResources('en'), loadUiResources(lang)]);
  // The plain names of the steps stand with the words of the run card.
  const stepNames = { ...namesIn(en.aiTimeline), ...namesIn(local.aiTimeline) };
  const catalog: Catalog = { ...(en.console ?? {}), ...(local.console ?? {}), stepNames };
  const storage: Catalog = { ...(en.configStorage ?? {}), ...(local.configStorage ?? {}) };
  const { t } = createTranslator(lang as Language);
  const aiChat = {
    ...local.aiChat,
    questionAsked: t(...ANSWER_TEXT.questionAsked),
    questionAnswer: t(...ANSWER_TEXT.questionAnswer),
  };
  return { aiChat, aiTimeline: local.aiTimeline, catalog, storage };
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

/** A sample chat as the island takes it: without its maintainer notes, with its question card when it has one. */
export function liveChatOf({
  id,
  family,
  fixture,
  messages,
  intent,
  trunk,
  branches,
  typedOrder,
}: SampleChat): LiveChat {
  return {
    id,
    family,
    fixture,
    messages,
    ...(intent ? { intent } : {}),
    ...(trunk && branches ? { trunk, branches } : {}),
    ...(typedOrder ? { typedOrder } : {}),
  };
}

/** What a run is resolved from: the chat (its id keys the scenario and the extra names), the picture's family. */
interface RunSource {
  id: string;
  family: string | null;
  fixture: string | null;
  messages: readonly AiMessageBody[];
}

/**
 * One run picture under the row that plays its family (picture-run.ts): the fixture with invented names, played
 * once in about 2.2 s; with the 1.2 s settle it ends inside the row's reading time (live-sequence.ts
 * LIVE_READING.perRow). Undefined for a family the site does not draw or messages that run nothing.
 */
function runOfSource(
  source: RunSource,
  scenario: string,
  catalog: Catalog,
  only = false
): ChatRun | undefined {
  const { family } = source;
  if (!isReplayFamily(family)) return undefined;
  const at = only ? familyRunOf(source.messages, family) : pictureRunOf(source.messages, family);
  if (!at) return undefined;
  const run = replayRun(family, fixtureFileOf(source.fixture), scenario, catalog, (events) =>
    runDataOf(source, events, at)
  );
  const events = omitRunData(run.events, RUN_DATA_OMIT[source.id] ?? []);
  return { ...run, events, stepMs: paceOf(events.length, 2200, 120, 500), at: at.toolCallId };
}

/**
 * Each chat's run animations, by key: the chat's id for its own picture (a chat with a question card: its trunk's,
 * only when the trunk runs the chat's family), `<chat id>/<branch id>` for each answer's picture. Also the
 * families they need strings of.
 */
export function chatRunsOf(
  chats: readonly LiveChat[],
  catalog: Catalog
): { runs: Record<string, ChatRun>; families: ReplayFamily[] } {
  const runs: Record<string, ChatRun> = {};
  const families = new Set<ReplayFamily>();
  const add = (key: string, run: ChatRun | undefined) => {
    if (!run) return;
    runs[key] = run;
    families.add(run.family);
  };
  for (const chat of chats) {
    const scenario = SCENARIO[chat.id] ?? DEFAULT_SCENARIO;
    const { trunk, branches } = chat;
    if (!trunk || !branches) {
      // Under the row that plays the family (a move that first checks its target draws the move under the move).
      const run = runOfSource(chat, scenario, catalog);
      add(run?.at ? `${chat.id}/${run.at}` : chat.id, run);
      continue;
    }
    add(chat.id, runOfSource({ ...chat, messages: trunk }, scenario, catalog, true));
    for (const [branch, b] of Object.entries(branches)) {
      const source = { id: chat.id, family: b.family, fixture: b.fixture, messages: b.messages };
      add(`${chat.id}/${branch}`, runOfSource(source, 'succeeded', catalog));
    }
  }
  return { runs, families: [...families] };
}

/**
 * The vulnerability story's check row names what was found, and the story ends on a summary card (round 3,
 * item 2), one per answer of its question card (keyed `<chat id>/<branch id>`, QuestionChat.tsx). The advisory,
 * its severity and the image versions are invented.
 */
export function chatNotesOf(t: Translate): Record<string, ChatNotes> {
  const cve = (k: keyof typeof CVE_SUMMARY_TEXT) => {
    const [key, en] = CVE_SUMMARY_TEXT[k];
    return t(key, en);
  };
  const summary = (...lines: (keyof typeof CVE_SUMMARY_TEXT)[]) => ({
    summary: { title: cve('title'), lines: lines.map(cve) },
  });
  // The check row is the trunk's, on every path; each answer of the card ends on its own summary.
  return {
    'fix-a-cve': { firstRow: cve('severity') },
    'fix-a-cve/rehearse': summary('exposed', 'fixed', 'recheck'),
    'fix-a-cve/in-place': summary('exposed', 'fixed', 'recheck'),
    'fix-a-cve/promote-copy': summary('exposed', 'promoted', 'lostOrders', 'recheck'),
    'fix-a-cve/pause-and-promote': summary('exposed', 'promoted', 'recheck'),
    'fix-a-cve/skip': summary('exposed', 'unchanged'),
  };
}
