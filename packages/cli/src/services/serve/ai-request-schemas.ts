/** The request bodies of the serve AI routes (ai-routes.ts), and the id shape every route body shares. */

import { fixRunContextSchema } from '@rediacc/shared/advisory';
import { EFFORT_LEVELS } from '@rediacc/shared/ai';
import { AI_DONT_ASK_HOURS } from '@rediacc/shared/ai/approval-card';
import { AiCallerSchema } from '@rediacc/shared/ai/caller-facts';
import {
  AI_CHAT_FORM_FIELDS,
  AI_CHAT_REPLY_ERROR_FIELDS,
  AI_CHAT_RUN_FIELDS,
  AI_CHAT_RUNS_MAX,
} from '@rediacc/shared/ai/chat-request';
import { AiAskedQuestionsSchema, AiQuestionAnswerRecordSchema } from '@rediacc/shared/ai/question';
import {
  AI_AUTHOR_NAME_MAX,
  AI_REPLY_CALL_FIELDS,
  AI_REPLY_STEP_CALLS_MAX,
  AI_REPLY_STEP_FIELDS,
  AI_REPLY_STEPS_MAX,
} from '@rediacc/shared/ai/seal';
import { AiSuggestionsSchema } from '@rediacc/shared/ai/suggestion';
import { AI_USER_RUNS_MAX, AiUserRunSchema } from '@rediacc/shared/ai/user-run';
import { SUPPORTED_LANGUAGES } from '@rediacc/shared/i18n/types';
import { z } from 'zod';

export const IdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);

/** A repo ref an allowance names, `name` or `name:tag` without its `@place` (policy/target.ts `repoKey`). */
const AllowanceRepoSchema = z.string().min(1).max(256);

/** Repos one allowance names at most. */
const MAX_ALLOWANCE_REPOS = 50;

/** Allowances one conversation keeps at most (autonomy.ts `MAX_ALLOWANCES`). */
const MAX_ALLOWANCES = 50;

/** The repos an allowance covers: one or several refs, or `*` for any repo. */
export const AllowanceReposSchema = z.union([
  z.literal('*'),
  z.array(AllowanceRepoSchema).min(1).max(MAX_ALLOWANCE_REPOS),
]);

/**
 * What an approval asks to keep (operator ruling of 2026-12-22): not to be asked on one copy for 1, 2, 4 or
 * 8 hours. The earlier form, a repo set without an end, is refused.
 */
export const RememberSchema = z.strictObject({
  repos: z.array(AllowanceRepoSchema).length(1),
  hours: z.literal(AI_DONT_ASK_HOURS),
});

/** One allowance the account keeps with the conversation, as it hands it to a turn. */
export const AllowanceSchema = z.strictObject({
  id: z.string().min(1).max(128),
  pathKey: z.string().min(1).max(256),
  repos: AllowanceReposSchema,
  createdAt: z.string().min(1).max(64),
});

/**
 * The most messages one request carries: the account store's cap of one conversation, so a long
 * thread is never refused. The model reads the newest of them (ai-chat-history.ts
 * `MODEL_MESSAGES_MAX`); the recorder still chains every one by id.
 */
const MAX_MESSAGES = 1000;
const MAX_MESSAGE_CHARS = 100_000;
const GRANT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const ProfileNameSchema = z.string().min(1).max(128);

/**
 * One command an earlier assistant reply ran, and why a reply failed: the shared history fields
 * (shared `ai/chat-request.ts`), not strict here, so a field a newer account relays is dropped.
 */
const ChatRunSchema = z.object(AI_CHAT_RUN_FIELDS);
const ChatReplyErrorSchema = z.object(AI_CHAT_REPLY_ERROR_FIELDS);

/**
 * One model step of an earlier reply (shared `ai/seal.ts`), not strict for the same reason; each
 * call may carry the head of its output, which ai-chat-history.ts holds to the reply's budget.
 */
const ChatReplyStepSchema = z.object({
  textChars: AI_REPLY_STEP_FIELDS.textChars,
  calls: z.array(z.object(AI_REPLY_CALL_FIELDS)).max(AI_REPLY_STEP_CALLS_MAX).optional(),
});

const ChatMessageSchema = z
  .object({
    role: z.enum(['user', 'assistant']),
    content: z.string().max(MAX_MESSAGE_CHARS),
    /** The commands an assistant reply ran (at most the 12 tool steps of a turn, with headroom). */
    runs: z.array(ChatRunSchema).max(AI_CHAT_RUNS_MAX).optional(),
    /** Set on an assistant reply that failed; its content is what streamed before the failure. */
    error: ChatReplyErrorSchema.optional(),
    /** The next commands an assistant reply offered (its `suggest` event, or its stored body). */
    suggestions: AiSuggestionsSchema.optional(),
    /** The commands the user ran from the console prompt before a user message (context only). */
    userRuns: z.array(AiUserRunSchema).max(AI_USER_RUNS_MAX).optional(),
    /**
     * The model steps of an assistant reply (its streamed events, or its stored body): the next
     * turn's model reads each step's tool calls and their results, not only the reply's text.
     */
    steps: z.array(ChatReplyStepSchema).max(AI_REPLY_STEPS_MAX).optional(),
    /** The question card an assistant reply put to the user (its `question` event, or its stored body). */
    question: AiAskedQuestionsSchema.optional(),
    /** The answers a user message gives to a question card; the model reads them as that call's result. */
    questionAnswer: AiQuestionAnswerRecordSchema.optional(),
    /** The form an assistant reply put to the user, and a user message's answer to one (shared form.ts). */
    ...AI_CHAT_FORM_FIELDS,
  })
  // The role refines console-ai.ts holds on the Worker, held here too: a sealed turn reaches this schema with no Worker parse in front of it.
  // Model steps are the model's own tool calls and results, so steps on a user message are a forgery and are refused rather than read.
  .refine((m) => m.role === 'assistant' || m.steps === undefined, {
    message: 'only an assistant reply carries model steps',
    path: ['steps'],
  })
  .refine((m) => m.role === 'user' || m.userRuns === undefined, {
    message: 'only a user message carries the commands the user ran',
    path: ['userRuns'],
  })
  .refine((m) => m.role === 'assistant' || m.question === undefined, {
    message: 'only an assistant reply asks a question',
    path: ['question'],
  })
  .refine((m) => m.role === 'user' || m.questionAnswer === undefined, {
    message: 'only a user message answers a question',
    path: ['questionAnswer'],
  })
  .refine((m) => m.role === 'assistant' || m.form === undefined, {
    message: 'only an assistant reply asks a form',
    path: ['form'],
  })
  .refine((m) => m.role === 'user' || m.formAnswer === undefined, {
    message: 'only a user message answers a form',
    path: ['formAnswer'],
  });

/**
 * Who sends the turn's new message, as the account server knows its signed-in user (console-ai.ts
 * adds it; the page's own request schema refuses the field). The recorder keeps it on that user
 * message only when its user id is the session principal's.
 */
export const ChatAuthorSchema = z.strictObject({
  userId: z.string().min(1).max(128),
  name: z.string().min(1).max(AI_AUTHOR_NAME_MAX),
});

/**
 * What the browser sends. Not strict on purpose: a field this schema does not name (a `kind`, a
 * `principal`, an `agentGrant`) is dropped before anything reads the body, so none of them can
 * reach the principal the tools run as.
 */
export const ChatRequestSchema = z.object({
  conversationId: IdSchema,
  author: ChatAuthorSchema.optional(),
  messages: z
    .array(ChatMessageSchema)
    .min(1)
    .max(MAX_MESSAGES)
    .refine((messages) => messages.at(-1)?.role === 'user', {
      message: "the last message must be the user's",
    }),
  profile: ProfileNameSchema.optional(),
  grant: z
    .strictObject({ grantId: z.string().regex(GRANT_ID), secret: z.string().min(1).max(256) })
    .optional(),
  /**
   * The approved calls this turn runs before the model goes on (ai-chat-resume.ts): each held call
   * the user approved, by its tool call id, tool and input. A call the gate holds for approval runs
   * only on the grant its approval left, so it never runs unapproved, and never twice; a call the
   * autonomy gate allows without a grant has none to spend, and runs again on every resume that
   * names it.
   */
  resume: z
    .strictObject({
      calls: z
        .array(
          z.strictObject({
            toolCallId: z.string().min(1).max(200),
            tool: z.string().min(1).max(200),
            input: z.record(z.string(), z.unknown()),
          })
        )
        .min(1)
        .max(12),
    })
    .optional(),
  /**
   * The conversation's allowances as the account keeps them (console-ai.ts adds them; the page's
   * own request schema refuses the field). Present, they replace what this executor held, so an
   * allowance outlives an executor restart and a revoke made elsewhere holds; absent, the
   * executor keeps what it holds.
   */
  allowances: z.array(AllowanceSchema).max(MAX_ALLOWANCES).optional(),
  /**
   * The owner of a conversation another member shared read+reply with the caller (console-ai.ts
   * adds it; the page's own request schema refuses the field). The turn's messages are sealed
   * under the owner's user id, the AAD every reader of the conversation opens them with
   * (PLAN-chat-sync-share Design 8); absent, the caller owns the conversation.
   */
  conversationOwner: z.strictObject({ userId: z.string().min(1).max(128) }).optional(),
  /**
   * Whether the user who answers the turn's question card may answer an approver card, as the
   * account computed it from their role (console-ai.ts adds it; the page's own request schema
   * refuses the field). Read only from a principal whose bearer carries `proxy:attest`
   * (auth.ts), so a member's own token cannot claim it (services/ai/fix-question-cards.ts).
   */
  answerer: z.strictObject({ approver: z.boolean() }).optional(),
  /**
   * The fix run a fix conversation works (PLAN-ai-security-fixes-mobile Design G3, H4): the plan,
   * its hash, the answered data-loss cards and the attested team-admin approval, as the account
   * keeps them (console-ai.ts adds it; the page's own request schema refuses the field). The
   * executor's fix holds read only this (autonomy.ts `fixHoldState`).
   */
  fix: fixRunContextSchema.optional(),
  /** The single-use forensics read ticket the Investigate page minted for this turn (D8). */
  forensicsTicket: z.string().min(1).max(2048).optional(),
  /** The conversation's effort choice; overrides the profile's `effort` for this turn. */
  effort: z.enum(EFFORT_LEVELS).optional(),
  /**
   * The minutes the person's clock is ahead of UTC, for the date the model reads (services/ai/turn-clock.ts).
   * It is the browser's word: a value no clock has is dropped, and the date is then the UTC one.
   */
  utcOffsetMinutes: z.number().int().min(-840).max(840).optional().catch(undefined),
  /** The page draws the questions of an app as fields of a form (shared ai/form-asks.ts); an older page does not say it. */
  knowsAsks: z.literal(true).optional().catch(undefined),
  /** The page draws a list of changes (shared ai/change-list.ts); one that was open before it existed does not say it. */
  knowsLists: z.literal(true).optional().catch(undefined),
  /** The language of the portal, for an answer to words that tell none; an unknown one is dropped. */
  language: z.enum(SUPPORTED_LANGUAGES).optional().catch(undefined),
  /**
   * Who writes, as the account knows it (shared ai/caller-facts.ts; the page's own request schema refuses the field). The
   * model is told it with this one message; nothing is stored or permitted by it.
   */
  caller: AiCallerSchema.optional(),
  /**
   * The organization keeps every command that its members type by hand from the assistant (console-ai.ts adds it, since it
   * cannot read a sealed turn itself). Whoever else says so only gives less away, so anybody may.
   * A value that is neither yes nor no counts as yes: it never costs the turn, and never lets a command through.
   */
  keepsOwnRuns: z.boolean().optional().catch(true),
  /** The two bug-report offer switches (D5 of agent/plans/PLAN-console-ai-feedback.md); absent means on. */
  feedbackOffers: z
    .object({ offerBugReports: z.boolean().optional(), offersOff: z.boolean().optional() })
    .optional(),
  /** The composer's model choice (the account's `AiModelIdSchema`); overrides the profile's `model` for this turn only. */
  model: z
    .string()
    .min(1)
    .max(200)
    .regex(/^[A-Za-z0-9@][A-Za-z0-9._:/@+-]*$/)
    .optional(),
});

/**
 * `POST /v1/ai/tasks`: the chat body a background task runs, and the task id the account minted
 * (private/account console-ai.ts `POST /console/ai/tasks`). The id is the task's run id, so the
 * executor's `ai.task` events update the row the account recorded when it accepted the start.
 */
export const TaskRequestSchema = ChatRequestSchema.extend({
  taskId: z.uuid().optional(),
});

/** The code of a request that carries a field only the account server's own leg may set. */
export const AI_FIELD_NOT_ATTESTED = 'AI_FIELD_NOT_ATTESTED';

/**
 * The chat and task body fields the account server adds (private/account console-ai.ts) and the
 * page's own request schema refuses, and what the executor does with each one from a caller whose
 * bearer lacks `proxy:attest` (auth.ts `attested`). A member can mint a `proxy:exec` token
 * (`/proxy/session-token`, `rdc auth token`) and call the executor directly, so none of these is
 * believed from such a caller:
 *
 *   - `allowances` refuse: they replace the conversation's standing allowances, so a forged list
 *     lets the model run commands without asking.
 *   - `fix` refuse: the fix run context (plan, hash, answered data-loss cards, team-admin approval)
 *     is what the fix holds read (autonomy.ts `fixHoldState`).
 *   - `answerer` refuse: the approver role answers an approver card (fix-question-cards.ts).
 *   - `conversationOwner` refuse: it picks whose user id the turn is sealed under, another member's
 *     conversation included.
 *   - `author` refuse: the user id and display name the recorder keeps on the new message.
 *   - `caller` refuse: who writes is told to the model as a fact.
 *   - `taskId` ignore: the run id of a task's plan-4 run; dropped, the executor mints its own, so a
 *     direct start still runs and cannot name a run the account recorded.
 */
export const ACCOUNT_ATTESTED_FIELDS = {
  allowances: 'refuse',
  fix: 'refuse',
  answerer: 'refuse',
  conversationOwner: 'refuse',
  author: 'refuse',
  caller: 'refuse',
  taskId: 'ignore',
} as const satisfies Record<string, 'refuse' | 'ignore'>;

type AttestedField = keyof typeof ACCOUNT_ATTESTED_FIELDS;

/**
 * The body as the caller may set it: unchanged from the account's own leg; from any other caller a
 * refused field present is a coded 403 naming it, and an ignored field is dropped.
 */
export function screenAttestedFields<B extends Partial<Record<AttestedField, unknown>>>(
  body: B,
  attested: boolean
): { body: B } | { refusal: { error: string; code: string }; status: 403 } {
  if (attested) return { body };
  const present = (Object.keys(ACCOUNT_ATTESTED_FIELDS) as AttestedField[]).filter(
    (field) => body[field] !== undefined
  );
  const refused = present.filter((field) => ACCOUNT_ATTESTED_FIELDS[field] === 'refuse');
  if (refused.length > 0) {
    return {
      status: 403,
      refusal: {
        error: `Only the account server sets ${refused.join(', ')}; send the turn through the account`,
        code: AI_FIELD_NOT_ATTESTED,
      },
    };
  }
  const screened = { ...body };
  for (const field of present) delete screened[field];
  return { body: screened };
}

type ChatRequest = z.infer<typeof ChatRequestSchema>;
type ChatRequestMessage = ChatRequest['messages'][number];
type ChatRun = z.infer<typeof ChatRunSchema>;

export type { ChatRequest, ChatRequestMessage, ChatRun };

export const TestRequestSchema = z.object({ profile: ProfileNameSchema.optional() });
