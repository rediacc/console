import { type AiMessageBody, AiMessageBodySchema } from '@rediacc/shared/ai/seal';
import { z } from 'zod';
import backUpNow from './back-up-now.json';
import checkBackups from './check-backups.json';
import fixACve from './fix-a-cve.json';
import forkARepo from './fork-a-repo.json';
import moveARepo from './move-a-repo.json';
import moveBillingApi from './move-billing-api.json';

/**
 * A sample conversation for the site: invented data in the portal chat's own message format
 * (R25 data contract). `messages` is validated with the shared `AiMessageBodySchema`, the same
 * schema `parseScenarioTranscript` applies to a recorded transcript, so a change to the chat's
 * message model fails here first.
 */
/** The longest worry, in English: it shows as a talk cloud of at most three lines at 14 px. */
export const WORRY_MAX = 60;
/** The longest result, in English (two caption lines, region names filled). */
export const RESULT_MAX = 80;

/**
 * Why the person asks, told before the chat (the talk cloud while the question types) and what the picture
 * drew, told after it (the "Result" caption line). English, like the chat text. `worry` is a first-person
 * constraint or question, never a generalisation or a statistic; `result` states only what the chat's picture
 * drew. `alternates` are other worries for a manual replay; `alsoWhen` follows the result in a player that
 * shows it (the constellation's).
 */
const IntentSchema = z.strictObject({
  worry: z.string().min(1).max(WORRY_MAX),
  /** At most two lines of the caption line. */
  result: z.string().min(1).max(RESULT_MAX),
  alternates: z.array(z.string().min(1).max(WORRY_MAX)).min(1).max(2).optional(),
  alsoWhen: z.string().min(1).max(WORRY_MAX).optional(),
});

/** The console animation families a chat's run card may play; null for a plain answer with no run. */
const SAMPLE_FAMILIES = [
  'cow-clone',
  'backup-vault',
  'transfer',
  'health-check',
  'lifecycle',
  'destructive',
  'inspect',
  'traffic',
] as const;
type SampleFamily = (typeof SAMPLE_FAMILIES)[number];

interface ChatIntent {
  worry: string;
  result: string;
  alternates?: string[];
  alsoWhen?: string;
}

const SampleChatSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string().min(1),
  /**
   * The console animation family the run card plays (private/account/web .../animations/families); null for a
   * plain answer (a solution chat with no run picture, src/data/sample-chats/solutions/audit-trail.json).
   */
  family: z.enum(SAMPLE_FAMILIES).nullable(),
  /** The family's fixture name, or a note when the family has none as JSON; null with no family. */
  fixture: z.string().min(1).nullable(),
  /** Where the shown numbers and behaviour are proven; a note for maintainers, never rendered. */
  source: z.string().min(1),
  /** False for a chat only the home player tells (the /ai hero plays the others in turn). */
  hero: z.boolean().optional(),
  intent: IntentSchema.optional(),
  messages: z.array(AiMessageBodySchema).min(2),
});

interface SampleChat {
  id: string;
  title: string;
  family: SampleFamily | null;
  fixture: string | null;
  source: string;
  hero?: boolean;
  intent?: ChatIntent;
  messages: AiMessageBody[];
}

/**
 * A solution page's chat that reuses a chat of this folder (src/data/sample-chats/solutions/): the page's slug,
 * the reused chat's id and the page's own intent.
 */
const SampleChatRefSchema = z.strictObject({
  slug: z.string().regex(/^[a-z0-9-]+$/),
  ref: z.string().min(1),
  intent: IntentSchema,
});

const raw: readonly unknown[] = [
  forkARepo,
  checkBackups,
  moveARepo,
  fixACve,
  backUpNow,
  moveBillingApi,
];

/** Every sample conversation, parsed once at import. */
export const sampleChats: readonly SampleChat[] = raw.map((entry) => SampleChatSchema.parse(entry));

/** The chats the /ai hero plays in turn, in order (the chats only the home player tells left out). */
export const heroChats: readonly SampleChat[] = sampleChats.filter((chat) => chat.hero !== false);

/**
 * The home hero's one player, in order (operator decision, 2026-12-13: the hero and the former home tabs merged):
 * Fork, Backup, Migrate, then the vulnerability story. "Are last night's backups OK?" stays on the /ai hero only:
 * the Backup chat already ends on its snapshot read back and checked, so a second backup picture would add a
 * chat's length to the loop and no new idea.
 */
export const HOME_CHAT_IDS = [
  'fork-a-repo',
  'back-up-now',
  'move-billing-api',
  'fix-a-cve',
] as const;

/** Sample chats by id, in the order given; throws on an unknown id. */
function chatsOf(ids: readonly string[]): readonly SampleChat[] {
  return ids.map((id) => {
    const chat = sampleChats.find((c) => c.id === id);
    if (!chat) throw new Error(`No sample chat ${id}`);
    return chat;
  });
}

/** The home player's chats, in HOME_CHAT_IDS order. */
export const homeChats: readonly SampleChat[] = chatsOf(HOME_CHAT_IDS);

/**
 * The /ai hero's player (the home hero's player, HomeChatPlayer.tsx), in order (phase 5, 2026-12-13): it leads
 * with the approval story (the vulnerability chat: rehearse on a fork, snapshot, a passkey for the one production
 * command, apply, re-check, summary), then a read-only check that runs without any approval, then a fork, whose
 * copy starts with an empty secrets map and reaches only container registries.
 */
export const AI_CHAT_IDS = ['fix-a-cve', 'check-backups', 'fork-a-repo'] as const;

/** The /ai hero's chats, in AI_CHAT_IDS order. */
export const aiChats: readonly SampleChat[] = chatsOf(AI_CHAT_IDS);

export type { ChatIntent, SampleChat, SampleFamily };
export { IntentSchema, SAMPLE_FAMILIES, SampleChatRefSchema, SampleChatSchema };
