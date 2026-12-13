/**
 * The constellation player's data, loaded in the browser on the first click of a solution node (the home page's
 * "How We Ensure Business Continuity", SolutionConstellation.astro), never in the page's first JS: every glob
 * below is lazy, so each solution chat, each fixture and each language's two chat namespaces is its own small
 * chunk fetched only when a chat opens.
 *
 * A solution chat is a full chat (src/data/sample-chats/solutions/<slug>.json) or a ref to a chat of the parent
 * folder with the page's own intent (`{ slug, ref, intent }`). Its run, when its family is one the site draws,
 * is the family's SYNTHETIC fixture with the chat's invented names (chat-run-data.ts): an illustration of a run,
 * never a recording, and the player captions it that way. The files are validated by the sample chat tests
 * (src/data/sample-chats/solutions/__tests__), so nothing here parses them with zod.
 */
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import type { ChatIntent, SampleFamily } from '../../data/sample-chats';
import type { ChatRun } from './ChatRunReplay';
import { RUN_DATA, RUN_DATA_OMIT, SCENARIO } from './chat-run-data';
import {
  fixtureFileOf,
  inventRunData,
  isReplayFamily,
  paceOf,
  pickScenario,
  pickStepLabels,
  type ReplayFamily,
  stepNamesOf,
} from './family-replay-data';
import type { LiveChat } from './LiveChatDemo';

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

/** What the player plays for one solution: the chat (its intent the page's own) and its run, when drawn. */
export interface SolutionChat {
  slug: string;
  chat: LiveChat;
  run?: ChatRun;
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
// The four families the site draws (family-replay-data.ts REPLAY_FAMILIES), one chunk per fixture file.
const FIXTURE_FILES: Loaders<FixtureModule> = import.meta.glob<FixtureModule>(
  '../../../../../private/account/ui/src/run-animations/families/fixtures/{cow-clone,backup-vault,transfer,health-check}/*.{json,ts}'
);
const STRING_FILES: Loaders<Record<string, unknown>> = import.meta.glob<Record<string, unknown>>(
  '../../../../../private/account/web/src/i18n/locales/*/{aiChat,aiTimeline}.json',
  { import: 'default' }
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

/** The events without the numbers a chat must not show (chat-run-data.ts RUN_DATA_OMIT). */
export function omitRunData(events: readonly WireEvent[], keys: readonly string[]): WireEvent[] {
  if (keys.length === 0) return [...events];
  return events.filter(
    (e) => !(e.type === 'run_data' && e.key !== undefined && keys.includes(e.key))
  );
}

/**
 * The run a chat plays under its first command row: its fixture's scenario with the chat's invented names, paced
 * to about 2.2 s like the hero chats' runs (chat-stage-data.ts chatRunsOf). Undefined for a family the site does
 * not draw, a chat with no family, or a fixture that is missing (the row then draws alone).
 */
export async function runOf(
  chat: Pick<ChatFile, 'id' | 'family' | 'fixture'>,
  stepLabels: Readonly<Record<string, unknown>>,
  fixtures: Loaders<FixtureModule> = FIXTURE_FILES
): Promise<ChatRun | undefined> {
  if (!isReplayFamily(chat.family)) return undefined;
  const family: ReplayFamily = chat.family;
  const file = fixtureFileOf(chat.fixture);
  const load =
    loaderOf(fixtures, `/${family}/${file}.json`) ?? loaderOf(fixtures, `/${family}/${file}.ts`);
  if (!load) return undefined;
  const scenarios = scenariosOf(await load());
  const names = Object.keys(scenarios);
  const picked = pickScenario(
    names,
    SCENARIO[chat.id] ?? 'succeeded',
    (s) => (scenarios[s]?.length ?? 0) > 0
  );
  if (!picked) return undefined;
  const events = omitRunData(
    inventRunData(scenarios[picked] ?? [], RUN_DATA[chat.id]),
    RUN_DATA_OMIT[chat.id] ?? []
  );
  return {
    family,
    events,
    stepMs: paceOf(events.length, 2200, 120, 500),
    stepLabels: pickStepLabels(stepLabels, stepNamesOf(events)),
  };
}

/** A chat file as the player takes it, with the page's own intent when the file is a ref. */
function liveChatOf(file: ChatFile, intent: ChatIntent | undefined): LiveChat {
  const shown = intent ?? file.intent;
  return {
    id: file.id,
    family: file.family,
    fixture: file.fixture,
    messages: file.messages,
    ...(shown ? { intent: shown } : {}),
  };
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
  const load = loaderOf(files.solutions ?? SOLUTION_FILES, `/${slug}.json`);
  if (!load) throw new Error(`No solution chat ${slug}`);
  const file = await load();
  let chat: ChatFile;
  let intent: ChatIntent | undefined;
  if (isRef(file)) {
    const shared = loaderOf(files.shared ?? SHARED_FILES, `/${file.ref}.json`);
    if (!shared) throw new Error(`No sample chat ${file.ref} for ${slug}`);
    chat = await shared();
    intent = file.intent;
  } else chat = file;
  const run = await runOf(chat, stepLabels, files.fixtures);
  return { slug, chat: liveChatOf(chat, intent), ...(run ? { run } : {}) };
}

/** The two chat namespaces of a language (English where the language has none). */
export async function loadChatStrings(
  lang: string,
  files: Loaders<Record<string, unknown>> = STRING_FILES
): Promise<{ aiChat: Record<string, unknown>; aiTimeline: Record<string, unknown> }> {
  const one = async (ns: string) => {
    const load =
      loaderOf(files, `/locales/${lang}/${ns}.json`) ?? loaderOf(files, `/locales/en/${ns}.json`);
    return load ? await load() : {};
  };
  const [aiChat, aiTimeline] = await Promise.all([one('aiChat'), one('aiTimeline')]);
  return { aiChat, aiTimeline };
}
