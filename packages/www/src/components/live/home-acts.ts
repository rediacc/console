/**
 * The home hero's one player (HomeChatPlayer.tsx; operator decision 2026-12-13: the hero and the former home tabs
 * Fork, Backup, Migrate and AI merged into one stage), pure so it is testable without a browser.
 *
 * The chats play in src/data/sample-chats HOME_CHAT_IDS order. Three are told with a large run picture under the
 * command row (TabChatDemo.tsx, the former tabs' look: the fork's browser windows, the backup's proofs, the move's
 * cutover with a drawn city pair); the vulnerability story keeps its passkey moment and summary card
 * (LiveChatDemo.tsx, story mode).
 *
 * The commands and `run_data` names are invented to match the chats (the replays play the shared package's
 * SYNTHETIC fixtures; the migrate ones hold the move's region placeholders, regions.ts). Every command parses
 * with scripts/lib/cli-reference-catalog.js `parseRdcCommand`, and each chat runs exactly its line (a test keeps
 * them equal).
 */
import type { ReplayFamily, RunData } from './family-replay-data';
import type { TabSet } from './step-captions';

export interface PictureAct {
  family: ReplayFamily;
  /** The fixture file under the package's families/fixtures/<family>/. */
  fixture: string;
  /** The caption set (step-captions.ts). */
  set: TabSet;
  /** The command the chat runs. */
  command: string;
  /** Invented values for the run's `run_data` (names a fixture reports never reach the page). */
  data?: RunData;
}

/**
 * A picture with no chat of its own (a solution page's mechanism, solution-pages/mechanism.ts, drawn by
 * RunStill.astro): a family's fixture, its invented names, and the caption set whose plain step list shows beside
 * it (none: no list).
 */
export type StillPicture = Pick<PictureAct, 'family' | 'fixture' | 'data'> & {
  set?: PictureAct['set'];
};

/** The chats told with a large run picture, by sample chat id. */
export const PICTURE_ACTS: Readonly<Record<string, PictureAct>> = {
  'fork-a-repo': {
    family: 'cow-clone',
    fixture: 'repo-fork',
    set: 'fork',
    command: 'rdc repo fork billing-api@fra-1 --tag upgrade',
    data: { parent: 'billing-api', fork: 'billing-api:upgrade' },
  },
  'back-up-now': {
    family: 'backup-vault',
    fixture: 'frames',
    set: 'backup',
    command: 'rdc backup snapshot billing-api@fra-1',
  },
  'move-billing-api': {
    family: 'transfer',
    fixture: 'migrate',
    set: 'migrate',
    command: 'rdc repo migrate billing-api@{source} --to {target}',
    data: { repo: 'billing-api', source: '{source}', target: '{target}', bytes: 2_147_483_648 },
  },
};

/** The chat the player shows, where it starts it, and a key that changes at every switch (a fresh play). */
export interface PlayerAt {
  index: number;
  entry: 'start' | 'end';
  key: number;
}

export const FIRST_AT: PlayerAt = { index: 0, entry: 'start', key: 0 };

const wrap = (i: number, total: number) => ((i % total) + total) % total;

/** A chat ended its loop: the next one starts, the last hands back to the first. */
export function afterEnd(at: PlayerAt, total: number): PlayerAt {
  return { index: wrap(at.index + 1, total), entry: 'start', key: at.key + 1 };
}

/**
 * A step past a chat's first caption shows the previous chat finished; past its last, the next chat from its
 * question. A player of one chat (a solution or sector page's hero) does not wrap forward: a step past the end
 * keeps the finished chat and its result (sector pages round 2 capture: Next wrapped from the last step to the
 * question). Play, or a step's dot, starts it again.
 */
export function pastEdge(at: PlayerAt, direction: -1 | 1, total: number): PlayerAt {
  if (total <= 1 && direction > 0) return at;
  return {
    index: wrap(at.index + direction, total),
    entry: direction < 0 ? 'end' : 'start',
    key: at.key + 1,
  };
}

/** A recent picked in the sidebar starts its chat from the question (again, if it is the one shown). */
export function pickedAt(at: PlayerAt, index: number): PlayerAt {
  return { index, entry: 'start', key: at.key + 1 };
}
