/**
 * The constellation player's chats (the home page's "How We Ensure Business Continuity", SolutionConstellation.astro),
 * resolved on the SERVER (solution-pages/constellation-player-data.ts) and passed in the page's player data, so
 * the browser fetches no chat file and no fixture chunk: each glob below is lazy, so a build reads only the files
 * the chats name. Until 2026-12-13 the player loaded them in the browser, and every solution chat and fixture was
 * its own chunk, about 130 KB charged in full to the deferred ceiling of check:ci-client-bundle-budget. Never
 * import this module from client code.
 *
 * A solution chat is a full chat (src/data/sample-chats/solutions/<slug>.json) or a ref to a chat of the parent
 * folder with the page's own intent (`{ slug, ref, intent }`). Its run, when its family is one the site draws,
 * is the family's SYNTHETIC fixture with the chat's invented names (chat-run-data.ts): an illustration of a run,
 * never a recording, and the player captions it that way. The files are validated by the sample chat tests
 * (src/data/sample-chats/solutions/__tests__), so nothing here parses them with zod.
 */
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import type { ChatBranch, ChatIntent, SampleFamily, TypedOrder } from '../../data/sample-chats';
import type { ChatRun } from './ChatRunReplay';
import { omitRunData, RUN_DATA_OMIT, runDataOf, SCENARIO } from './chat-run-data';

export { omitRunData };

import {
  fixtureFileOf,
  inventRunData,
  isReplayFamily,
  paceOf,
  pickScenario,
  type ReplayFamily,
  stepNamesOf,
} from './family-replay-data';
import type { LiveChat } from './LiveChatDemo';
import { firstCallIdOf } from './live-sequence';
import { familyRunOf, pictureRunOf } from './picture-run';
import { type PathCues, pathCuesOf, storyOf } from './question-captions';
import { pickStepLabels } from './replay-step-labels';
import type { CaptionSet } from './step-captions';

const DEFAULT_SCENARIO = 'succeeded';

/** Lazy glob loaders by path (`import.meta.glob` without `eager`). */
export interface Loaders<T> {
  readonly [path: string]: () => Promise<T>;
}

/** A chat file of the sample chats folder (the fields the player reads). */
export interface ChatFile {
  id: string;
  family: SampleFamily | null;
  fixture: string | null;
  intent?: ChatIntent;
  messages: AiMessageBody[];
  /** A question card (src/data/sample-chats index.ts): the trunk and one branch per answer. */
  trunk?: AiMessageBody[];
  branches?: Record<string, ChatBranch>;
  typedOrder?: TypedOrder;
}

/** A solution page's chat that reuses a chat of the parent folder. */
export interface ChatRefFile {
  slug: string;
  ref: string;
  intent: ChatIntent;
}

/** A fixture module: a JSON file's default export, or the named exports of a `frames.ts`. */
export interface FixtureModule {
  readonly [name: string]: unknown;
}

/** A fixture JSON file's scenarios: a map, or a list for the single scenario `default`. */
interface JsonFixture {
  scenarios?: Record<string, WireEvent[]>;
  events?: WireEvent[] | Record<string, WireEvent[]>;
}

/**
 * What the player plays for one solution: the chat (its intent the page's own) and its run, when drawn. A chat
 * with a question card also carries its trunk's and its answers' runs (`runs`, keyed `<chat id>` and
 * `<chat id>/<branch id>`), its caption set with its default answer's cues (`story`) and every answer's captions
 * as indices into that set (`paths`, question-captions.ts).
 */
export interface SolutionChat {
  slug: string;
  chat: LiveChat;
  run?: ChatRun;
  runs?: Record<string, ChatRun>;
  story?: { set: CaptionSet; cues: readonly number[] };
  paths?: Record<string, PathCues>;
}

const SOLUTION_FILES: Loaders<ChatFile | ChatRefFile> = import.meta.glob<ChatFile | ChatRefFile>(
  '../../data/sample-chats/solutions/*.json',
  { import: 'default' }
);
const SHARED_FILES: Loaders<ChatFile> = import.meta.glob<ChatFile>(
  '../../data/sample-chats/*.json',
  {
    import: 'default',
  }
);
// The families the site draws (family-replay-data.ts REPLAY_FAMILIES), one chunk per fixture file.
const FIXTURE_FILES: Loaders<FixtureModule> = import.meta.glob<FixtureModule>(
  '../../../../../private/account/ui/src/run-animations/families/fixtures/{cow-clone,backup-vault,transfer,health-check,inspect,destructive}/*.{json,ts}'
);
/** The loader of the one glob key ending in `suffix`, if any. */
function loaderOf<T>(files: Loaders<T>, suffix: string): (() => Promise<T>) | undefined {
  const key = Object.keys(files).find((k) => k.endsWith(suffix));
  return key ? files[key] : undefined;
}

export const isRef = (file: ChatFile | ChatRefFile): file is ChatRefFile => 'ref' in file;

/**
 * A fixture module's scenarios with events: a JSON file's `scenarios` (or `events` as a map, or as a list for the
 * single scenario `default`), or a `frames.ts`'s `<scenario>Events` exports (the package's fixtures.ts rules).
 */
export function scenariosOf(mod: FixtureModule): Record<string, WireEvent[]> {
  const json = mod.default as JsonFixture | undefined;
  const source = json && typeof json === 'object' ? (json.scenarios ?? json.events) : undefined;
  if (Array.isArray(source)) return { default: source };
  if (source) return source;
  return framesScenarios(mod);
}

/** A `frames.ts`'s `<scenario>Events` exports. */
function framesScenarios(mod: FixtureModule): Record<string, WireEvent[]> {
  const out: Record<string, WireEvent[]> = {};
  for (const [name, value] of Object.entries(mod)) {
    const m = /^(.+)Events$/.exec(name);
    if (m?.[1] && Array.isArray(value)) out[m[1]] = value as WireEvent[];
  }
  return out;
}

/** A family's fixture file's scenarios, or undefined when the file is missing. */
async function fixtureScenariosOf(
  fixtures: Loaders<FixtureModule>,
  family: ReplayFamily,
  file: string
): Promise<Record<string, WireEvent[]> | undefined> {
  const load =
    loaderOf(fixtures, `/${family}/${file}.json`) ?? loaderOf(fixtures, `/${family}/${file}.ts`);
  return load ? scenariosOf(await load()) : undefined;
}

/**
 * The run a chat plays under the row of its family (picture-run.ts; `at`), else its first command row: its fixture's
 * scenario with the chat's invented names, paced to about 2.2 s like the hero chats' runs (chat-stage-data.ts
 * chatRunsOf), named from that row's command (chat-run-data.ts runDataOf). Undefined for a family the site does not
 * draw, a chat with no family, or a fixture that is missing (the row then draws alone).
 */
export async function runOf(
  chat: Pick<ChatFile, 'id' | 'family' | 'fixture' | 'messages'>,
  stepLabels: Readonly<Record<string, unknown>>,
  fixtures: Loaders<FixtureModule> = FIXTURE_FILES,
  { scenario, only = false }: { scenario?: string; only?: boolean } = {}
): Promise<ChatRun | undefined> {
  if (!isReplayFamily(chat.family)) return undefined;
  // The row it plays under (picture-run.ts); `only`: a trunk shows a picture only under a row of its own family.
  const at = (only ? familyRunOf : pictureRunOf)(chat.messages, chat.family);
  if (only && !at) return undefined;
  const family: ReplayFamily = chat.family;
  const scenarios = await fixtureScenariosOf(fixtures, family, fixtureFileOf(chat.fixture));
  if (!scenarios) return undefined;
  const names = Object.keys(scenarios);
  const picked = pickScenario(
    names,
    scenario ?? SCENARIO[chat.id] ?? DEFAULT_SCENARIO,
    (s) => (scenarios[s]?.length ?? 0) > 0
  );
  if (!picked) return undefined;
  const raw = scenarios[picked] ?? [];
  const events = omitRunData(
    inventRunData(raw, runDataOf(chat, raw, at)),
    RUN_DATA_OMIT[chat.id] ?? []
  );
  return {
    family,
    events,
    stepMs: paceOf(events.length, 2200, 120, 500),
    stepLabels: pickStepLabels(stepLabels, stepNamesOf(events)),
    ...(at ? { at: at.toolCallId } : {}),
  };
}

/** A chat with a question card: its trunk's run (only under a row of the chat's family) and each answer's. */
async function cardRunsOf(
  chat: ChatFile,
  stepLabels: Readonly<Record<string, unknown>>,
  fixtures: Loaders<FixtureModule> | undefined
): Promise<Record<string, ChatRun>> {
  const out: Record<string, ChatRun> = {};
  const trunk = await runOf({ ...chat, messages: chat.trunk ?? [] }, stepLabels, fixtures, {
    only: true,
  });
  if (trunk) out[chat.id] = trunk;
  for (const [branch, b] of Object.entries(chat.branches ?? {})) {
    const source = { id: chat.id, family: b.family, fixture: b.fixture, messages: b.messages };
    const run = await runOf(source, stepLabels, fixtures, { scenario: 'succeeded' });
    if (run) out[`${chat.id}/${branch}`] = run;
  }
  return out;
}

/** A chat file as the player takes it, with the page's own intent when the file is a ref. */
function liveChatOf(file: ChatFile, intent: ChatIntent | undefined): LiveChat {
  const shown = intent ?? file.intent;
  const card = file.trunk && file.branches ? { trunk: file.trunk, branches: file.branches } : {};
  return {
    id: file.id,
    family: file.family,
    fixture: file.fixture,
    messages: file.messages,
    ...(shown ? { intent: shown } : {}),
    ...card,
    ...(file.typedOrder ? { typedOrder: file.typedOrder } : {}),
  };
}

/** A solution's chat file, and the page's own intent when the file is a ref to a shared chat. */
async function chatFileOf(
  slug: string,
  files: { solutions?: Loaders<ChatFile | ChatRefFile>; shared?: Loaders<ChatFile> }
): Promise<{ chat: ChatFile; intent?: ChatIntent }> {
  const load = loaderOf(files.solutions ?? SOLUTION_FILES, `/${slug}.json`);
  if (!load) throw new Error(`No solution chat ${slug}`);
  const file = await load();
  if (!isRef(file)) return { chat: file };
  const shared = loaderOf(files.shared ?? SHARED_FILES, `/${file.ref}.json`);
  if (!shared) throw new Error(`No sample chat ${file.ref} for ${slug}`);
  return { chat: await shared(), intent: file.intent };
}

/**
 * One solution's chat and run. `stepLabels` are the console catalog's `stepLabel*` strings the page passed (the
 * run's steps in the page's language). Rejects on an unknown slug or a ref to a missing chat.
 */
export async function loadSolutionChat(
  slug: string,
  stepLabels: Readonly<Record<string, unknown>>,
  files: {
    solutions?: Loaders<ChatFile | ChatRefFile>;
    shared?: Loaders<ChatFile>;
    fixtures?: Loaders<FixtureModule>;
  } = {}
): Promise<SolutionChat> {
  const { chat, intent } = await chatFileOf(slug, files);
  const live = liveChatOf(chat, intent);
  if (live.trunk) {
    const story = storyOf(live);
    const paths = pathCuesOf(live);
    const runs = await cardRunsOf(chat, stepLabels, files.fixtures);
    return { slug, chat: live, runs, ...(story ? { story } : {}), ...(paths ? { paths } : {}) };
  }
  const run = await runOf(chat, stepLabels, files.fixtures);
  if (!run) return { slug, chat: live };
  // The player draws `run` under the first command row; a chat that first reads (the move checks its target)
  // keys its picture by the row that plays it (LiveChatDemo.tsx `<chat id>/<call id>`).
  if (run.at && run.at !== firstCallIdOf(chat.messages))
    return { slug, chat: live, runs: { [`${chat.id}/${run.at}`]: run } };
  return { slug, chat: live, run };
}
