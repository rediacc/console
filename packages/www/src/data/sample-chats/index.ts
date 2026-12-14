import type { AiAskedQuestions } from '@rediacc/shared/ai/question';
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

/** The longest option title on a site card, in English (one line at 1440 px). */
export const OPTION_LABEL_MAX = 48;
/** The longest option example line, in English (two lines under the title). */
export const OPTION_DESCRIPTION_MAX = 120;
/** The longest card question, in English. */
export const QUESTION_MAX = 100;
/** The longest typed order in the card's "Something else" row, in English. */
export const TYPED_ORDER_MAX = 60;

/**
 * What one pick on the chat's question card plays: the person's answer (a user message carrying `questionAnswer`),
 * then every reply to the end of the run. `result` is the branch's "Result" caption line (the chat's `intent.worry`
 * stays one per chat); `family` and `fixture` name the run picture of this branch, as the chat's own do.
 */
const BranchSchema = z.strictObject({
  result: z.string().min(1).max(RESULT_MAX),
  family: z.enum(SAMPLE_FAMILIES).nullable(),
  fixture: z.string().min(1).nullable(),
  messages: z.array(AiMessageBodySchema).min(2),
});

/** The order the simulated person types into the card's "Something else" row, and the branch it plays. */
const TypedOrderSchema = z.strictObject({
  text: z.string().min(1).max(TYPED_ORDER_MAX),
  branch: z.string().regex(/^[a-z0-9-]+$/),
});

interface ChatBranch {
  result: string;
  family: SampleFamily | null;
  fixture: string | null;
  messages: AiMessageBody[];
}

interface TypedOrder {
  text: string;
  branch: string;
}

const SampleChatBaseSchema = z.strictObject({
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
  /**
   * The single-turn chat a consumer that reads no branches plays: the inlined branch's run told as one reply
   * after the question (inlineMessages), with no card. Kept in the file, not derived at import, because the
   * constellation loader reads the raw JSON (live/solution-chat-loader.ts); the tests hold it equal to
   * inlineMessages(trunk, branches[inline]).
   */
  messages: z.array(AiMessageBodySchema).min(2),
  /**
   * A chat with a question card: the user's question and the reply whose `question` (one question, the
   * AiAskedQuestions shape of packages/shared/src/ai/question.ts) the visitor answers. Present with `branches`.
   */
  trunk: z.array(AiMessageBodySchema).min(2).optional(),
  /** What each pick plays, by branch id; each branch answers one option of the card (or the typed order). */
  branches: z.record(z.string().regex(/^[a-z0-9-]+$/), BranchSchema).optional(),
  /**
   * The "Something else" path: the order the field types when the visitor presses it (fix-a-cve: the skip with a
   * reason). Never the default: an idle card picks the recommended option.
   */
  typedOrder: TypedOrderSchema.optional(),
  /** The branch `messages` inlines when not the recommended one (none today; a chat's `source` says why). */
  inline: z
    .string()
    .regex(/^[a-z0-9-]+$/)
    .optional(),
});

/** A sample chat: the base shape, with its card and branches held together (branchProblems). */
const SampleChatSchema = SampleChatBaseSchema.superRefine((chat, ctx) => {
  for (const message of branchProblems(chat)) ctx.addIssue({ code: 'custom', message });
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
  trunk?: AiMessageBody[];
  branches?: Record<string, ChatBranch>;
  typedOrder?: TypedOrder;
  inline?: string;
}

/** The question card a chat's trunk ends on, or undefined for a single-turn chat. */
export function questionOf(chat: Pick<SampleChat, 'trunk'>): AiAskedQuestions | undefined {
  return chat.trunk?.at(-1)?.question;
}

/** The option a branch answers (its first message's pick), or undefined for the typed order. */
function pickOf(branch: ChatBranch): string | undefined {
  return branch.messages[0]?.questionAnswer?.answers[0]?.selected[0];
}

/** The branch id an option of the card plays; undefined when no branch answers it. */
export function branchIdOf(
  chat: Pick<SampleChat, 'branches'>,
  optionLabel: string
): string | undefined {
  return Object.entries(chat.branches ?? {}).find(([, b]) => pickOf(b) === optionLabel)?.[0];
}

/** The branch id of the card's recommended option, or undefined for a single-turn chat. */
export function recommendedBranchId(
  chat: Pick<SampleChat, 'trunk' | 'branches'>
): string | undefined {
  const option = questionOf(chat)?.questions[0]?.options.find((o) => o.recommended === true);
  return option ? branchIdOf(chat, option.label) : undefined;
}

/**
 * A branch told as one turn, for a consumer that reads no branches: the trunk's question, then the asking reply's
 * runs and the branch's first reply merged into one reply (the asking reply's text and card dropped, its call
 * steps kept without text), then the branch's later replies. The person's answer is left out.
 */
export function inlineMessages(
  trunk: readonly AiMessageBody[],
  branch: Pick<ChatBranch, 'messages'>
): AiMessageBody[] {
  const ask = trunk.at(-1);
  const [, first, ...rest] = branch.messages;
  if (!ask || !first) return [...trunk];
  const askSteps = (ask.steps ?? [])
    .filter((step) => (step.calls?.length ?? 0) > 0)
    .map(({ textChars: _text, ...step }) => step);
  const runs = [...(ask.runs ?? []), ...(first.runs ?? [])];
  const merged: AiMessageBody = {
    ...first,
    ...(runs.length > 0 ? { runs } : {}),
    steps: [...askSteps, ...(first.steps ?? [])],
  };
  return [...trunk.slice(0, -1), merged, ...rest];
}

type BaseChat = z.infer<typeof SampleChatBaseSchema>;
type AskedOption = AiAskedQuestions['questions'][number]['options'][number];

/** Why a card's options do not fit the site: the recommended option first and alone, one branch each. */
function optionProblems(options: readonly AskedOption[], branches: Record<string, ChatBranch>) {
  const problems: string[] = [];
  if (options[0]?.recommended !== true) problems.push('the recommended option comes first');
  if (options.filter((o) => o.recommended === true).length !== 1)
    problems.push('exactly one option is recommended');
  for (const option of options) {
    const count = Object.values(branches).filter((b) => pickOf(b) === option.label).length;
    if (count !== 1) problems.push(`option "${option.label}" has ${count} branches`);
  }
  return problems;
}

/** Why a branch does not answer the chat's card: another card, or a typed order the chat does not name. */
function answerProblems(chat: BaseChat, toolCallId: string): string[] {
  return Object.entries(chat.branches ?? {}).flatMap(([id, branch]) => {
    const record = branch.messages[0]?.questionAnswer;
    const typed = record?.answers[0]?.other;
    const named = chat.typedOrder?.branch === id && chat.typedOrder.text === typed;
    return [
      ...(record?.toolCallId === toolCallId ? [] : [`branch ${id} answers another card`]),
      ...(typed === undefined || named
        ? []
        : [`branch ${id} types an order the chat does not name`]),
    ];
  });
}

/** Why a chat's card and branches do not fit together, if anything (the schema's refinement). */
function branchProblems(chat: BaseChat): string[] {
  const { trunk, branches, typedOrder } = chat;
  if (!trunk || !branches) {
    const any = [trunk, branches, typedOrder, chat.inline].some((v) => v !== undefined);
    return any ? ['trunk and branches come together'] : [];
  }
  const asked = questionOf(chat);
  const question = asked?.questions[0];
  if (!asked || !question || asked.questions.length !== 1)
    return ['the trunk ends on one question'];
  const inline = branches[chat.inline ?? recommendedBranchId(chat) ?? ''];
  return [
    ...optionProblems(question.options, branches),
    ...answerProblems(chat, asked.toolCallId),
    ...(typedOrder && !branches[typedOrder.branch] ? ['typedOrder names no branch'] : []),
    ...(inline ? [] : ['no inlined branch']),
  ];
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

export type { ChatBranch, ChatIntent, SampleChat, SampleFamily, TypedOrder };
export { BranchSchema, IntentSchema, SAMPLE_FAMILIES, SampleChatRefSchema, SampleChatSchema };
