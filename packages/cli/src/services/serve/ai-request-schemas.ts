/** The request bodies of the serve AI routes (ai-routes.ts), and the id shape every route body shares. */
import { EFFORT_LEVELS } from '@rediacc/shared/ai';
import { z } from 'zod';

export const IdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);

const MAX_MESSAGES = 200;
const MAX_MESSAGE_CHARS = 100_000;
const GRANT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const ProfileNameSchema = z.string().min(1).max(128);

/**
 * What the browser sends. Not strict on purpose: a field this schema does not name (a `kind`, a
 * `principal`, an `agentGrant`) is dropped before anything reads the body, so none of them can
 * reach the principal the tools run as.
 */
/**
 * One command an earlier assistant reply ran, as the page knows it: from the turn it streamed (the
 * tool name) or from the stored reply (the contract path). The model reads it as a record that the
 * command really ran, since the history carries text only (context-trim.ts `runRecordOf`).
 */
const ChatRunSchema = z.object({
  toolCallId: z.string().min(1).max(200),
  pathKey: z.string().min(1).max(200).optional(),
  tool: z.string().min(1).max(200).optional(),
  /** The command line the page showed for it, which the stored reply keeps. */
  commandLine: z.string().min(1).max(4000).optional(),
  ok: z.boolean().optional(),
  rows: z.number().int().nonnegative().optional(),
});

/** Why an earlier assistant reply failed, as its stream's `error` event said. */
const ChatReplyErrorSchema = z.object({
  code: z.string().min(1).max(100).optional(),
  message: z.string().max(2000),
});

const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(MAX_MESSAGE_CHARS),
  /** The commands an assistant reply ran (at most the 12 tool steps of a turn, with headroom). */
  runs: z.array(ChatRunSchema).max(50).optional(),
  /** Set on an assistant reply that failed; its content is what streamed before the failure. */
  error: ChatReplyErrorSchema.optional(),
});

export const ChatRequestSchema = z.object({
  conversationId: IdSchema,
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
   * the user approved, by its tool call id, tool and input. Each runs only on the grant its approval
   * left, so a resume never runs a call that was not approved, and never one twice.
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
  /** The single-use forensics read ticket the Investigate page minted for this turn (D8). */
  forensicsTicket: z.string().min(1).max(2048).optional(),
  /** The conversation's effort choice; overrides the profile's `effort` for this turn. */
  effort: z.enum(EFFORT_LEVELS).optional(),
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

type ChatRequest = z.infer<typeof ChatRequestSchema>;
type ChatRequestMessage = ChatRequest['messages'][number];
type ChatRun = z.infer<typeof ChatRunSchema>;

export type { ChatRequest, ChatRequestMessage, ChatRun };

export const TestRequestSchema = z.object({ profile: ProfileNameSchema.optional() });
