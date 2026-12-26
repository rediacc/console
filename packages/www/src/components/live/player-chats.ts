/**
 * Server side only (Astro frontmatter of HomeChatStage.astro and SolutionChatStage.astro): a sample chat as the
 * one player (HomeChatPlayer.tsx) takes it. A chat with a large run picture (home-acts.ts PICTURE_ACTS: the fork's
 * browser windows, the backup's proofs, the move's cutover) is told by TabChatDemo.tsx; any other chat is told as
 * a story by LiveChatDemo.tsx (its run under the first command row when the site draws its family, its own cues
 * and notes when it has them, the plain ask, run, see, answer captions otherwise), or by QuestionChat.tsx when it
 * asks a question card (every answer's runs, captions, cues and summary card).
 *
 * Also collects the families the chats play, so the page passes only their console strings. The fixtures are
 * synthetic: the caption under every chat says the run is an illustration with made-up names and timings.
 */
import type { SampleChat } from '../../data/sample-chats';
import { chatNotesOf, chatRunsOf, liveChatOf } from './chat-stage-data';
import type { ReplayFamily } from './family-replay-data';
import { forkCaptionsOf, forkWindowsLabelsOf } from './fork-windows';
import type { PlayerChat } from './HomeChatPlayer';
import { PICTURE_ACTS } from './home-acts';
import type { ChatNotes } from './LiveChatDemo';
import { pathCuesOf, storyOf } from './question-captions';
import { defaultBranchOf } from './question-path';
import { replayRun } from './replay-props';
import {
  BACKUP_PROOF_TEXT,
  CAPTION_ANCHORS,
  CAPTION_MS,
  captionsOf,
  plainStepsOf,
  SHOWN_STEPS,
  STORY_CAPTIONS,
  type StepCaptions,
  TAB_HINTS,
  type TabSet,
} from './step-captions';

type Translate = (key: string, fallback?: string) => string;
type Catalog = Readonly<Record<string, unknown>>;

/** A picture chat's optional parts by caption set: its hint line, its captions' own times, the backup's proofs. */
function pictureExtras(set: TabSet, t: Translate) {
  const hint = TAB_HINTS[set];
  const captionMs = CAPTION_MS[set];
  // The backup's last two captions each show their proof over the settled picture (round 3, item 4).
  const proofs =
    set === 'backup'
      ? {
          labels: {
            noDelete: t(...BACKUP_PROOF_TEXT.noDelete),
            delete: t(...BACKUP_PROOF_TEXT.delete),
            readBack: t(...BACKUP_PROOF_TEXT.readBack),
          },
          at: { 3: 'noDelete', 4: 'readBack' } as const,
        }
      : undefined;
  return {
    ...(hint ? { hint: t(...hint) } : {}),
    ...(captionMs ? { captionMs } : {}),
    ...(proofs ? { proofs } : {}),
  };
}

/** Each answer's captions as strings of the chat's caption set, by branch id (question-captions.ts). */
function pathStringsOf(
  chat: SampleChat,
  own: StepCaptions
): Record<string, { items: string[]; cues: number[] }> | undefined {
  const cues = pathCuesOf(chat);
  if (!cues) return undefined;
  const strings = Object.entries(cues).map(([branch, p]) => [
    branch,
    { items: p.items.map((i) => own.items[i] ?? ''), cues: p.cues },
  ]);
  return Object.fromEntries(strings);
}

/**
 * A story's captions: its own set and cues, else the plain ask, run, see, answer; a chat with a question card opens
 * on its default answer's captions and carries every answer's (`paths`).
 */
function storyCaptionsOf(chat: SampleChat, t: Translate) {
  const story = storyOf(chat) ?? STORY_CAPTIONS[chat.id];
  const own = captionsOf(t, story ? story.set : 'hero');
  const paths = pathStringsOf(chat, own);
  const opening = paths?.[defaultBranchOf(chat) ?? ''];
  return {
    captions: opening ? { ...own, items: opening.items } : own,
    cues: story?.cues,
    paths,
  };
}

/** A chat's notes: its own and its answers' (`<chat id>/<branch id>`); undefined with none. */
function notesOfChat(
  notes: Record<string, ChatNotes>,
  id: string
): Record<string, ChatNotes> | undefined {
  const mine = Object.entries(notes).filter(([key]) => key === id || key.startsWith(`${id}/`));
  return mine.length > 0 ? Object.fromEntries(mine) : undefined;
}

/** The chats for the player, and the families whose console strings the page must pass. */
export function playerChatsOf(
  chats: readonly SampleChat[],
  t: Translate,
  catalog: Catalog
): { chats: PlayerChat[]; families: ReplayFamily[] } {
  const families = new Set<ReplayFamily>();

  /** A chat told with a large run picture (the former home tabs). */
  function pictureChat(chat: SampleChat): PlayerChat | undefined {
    const act = PICTURE_ACTS[chat.id];
    if (!act) return undefined;
    const run = replayRun(act.family, act.fixture, 'succeeded', catalog, act.data);
    families.add(act.family);
    const { set } = act;
    const own = captionsOf(t, set);
    const windows = set === 'fork' ? { labels: forkWindowsLabelsOf(t) } : undefined;
    return {
      kind: 'picture',
      chatId: chat.id,
      messages: chat.messages,
      family: act.family,
      events: run.events,
      // Plain words over the catalog's labels (blind panel round 1: "Cow reflink", "Repo delete").
      stepLabels: { ...run.stepLabels, ...plainStepsOf(t, set) },
      shownSteps: SHOWN_STEPS[set],
      captions: windows ? { ...own, items: [...own.items, ...forkCaptionsOf(t)] } : own,
      anchors: CAPTION_ANCHORS[set],
      ...(windows ? { windows } : {}),
      ...pictureExtras(set, t),
      ...(chat.intent ? { intent: chat.intent } : {}),
    };
  }

  /**
   * A chat told as a story: its run under the first row, its own cues and summary card when it has them. A chat
   * with a question card carries every answer's captions and cues (question-captions.ts) and opens on its default
   * answer's; its runs and notes cover every answer (`<chat id>/<branch id>`).
   */
  function storyChat(chat: SampleChat): PlayerChat {
    const { captions, cues, paths } = storyCaptionsOf(chat, t);
    const live = [{ ...liveChatOf(chat), ...(paths ? { paths } : {}) }];
    const { runs, families: used } = chatRunsOf(live, catalog);
    for (const family of used) families.add(family);
    const notes = notesOfChat(chatNotesOf(t), chat.id);
    return {
      kind: 'story',
      chatId: chat.id,
      chats: live,
      runs,
      captions,
      ...(cues ? { cues } : {}),
      ...(notes ? { notes } : {}),
    };
  }

  const out = chats.map((chat) => pictureChat(chat) ?? storyChat(chat));
  return { chats: out, families: [...families] };
}
