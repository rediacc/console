/**
 * AI context notes (agent/plans/PLAN-ai-context-feedback.md Design 1, 2, 5 and 7): a short, general
 * note an AI session drafts on what slowed it down at the start, stored as an ordinary feedback
 * report with `source: 'ai-context'`. No second table and no second report shape: a note maps onto
 * the existing report body, so the fingerprint folds notes by category and citations, and every
 * reader of `feedback_reports` (export, quarantine, classification, triage) takes it unchanged.
 */
import { z } from 'zod';
import {
  consoleFeedbackPreviewResponseSchema,
  FEEDBACK_LIMITS,
  type FeedbackReport,
} from './schema.js';

export const AI_CONTEXT_CATEGORIES = ['docs', 'commands', 'tools', 'errors', 'other'] as const;

export const AI_CONTEXT_LIMITS = {
  suggestion: 500,
  cites: 8,
  cite: 128,
  /** Run rows and typed refusals one offer may carry. */
  runs: 40,
  refusals: 20,
} as const;

/** A contract command path: lowercase words separated by single spaces ("repo up"). */
export const AI_CONTEXT_COMMAND_PATH = /^[a-z][a-z0-9-]*( [a-z][a-z0-9-]*)*$/;
/** A docs slug, the path of packages/www/src/content/docs/en/<slug>.md. */
export const AI_CONTEXT_DOC_SLUG = /^[a-z0-9-]+(\/[a-z0-9-]+)*$/;

/** The config fingerprint every note carries: a note names no config. */
export const AI_CONTEXT_NO_CONFIG = '000000000000';

const citeSchema = z
  .string()
  .min(1)
  .max(AI_CONTEXT_LIMITS.cite)
  .refine(
    (cite) => AI_CONTEXT_COMMAND_PATH.test(cite) || AI_CONTEXT_DOC_SLUG.test(cite),
    'A citation is a command path or a docs slug'
  );

/**
 * The note itself. Contract membership of a cited command path is checked where the contract is
 * loaded (the executor and triage), so this schema stays free of the contract data.
 */
export const aiContextNoteSchema = z.strictObject({
  category: z.enum(AI_CONTEXT_CATEGORIES),
  suggestion: z
    .string()
    .trim()
    .min(1)
    .max(AI_CONTEXT_LIMITS.suggestion)
    .refine((text) => !/[\r\n]/.test(text), 'The suggestion is one paragraph'),
  cites: z
    .array(citeSchema)
    .max(AI_CONTEXT_LIMITS.cites)
    // The report body stores the cites joined with ', ' as its errorMessage, so a note whose joined
    // cites outgrow that field would be schema-valid here and refused by feedbackReportSchema.
    .refine(
      (cites) => cites.join(', ').length <= FEEDBACK_LIMITS.errorMessage,
      'The citations joined with ", " fit the report error message'
    ),
});
type AiContextNote = z.infer<typeof aiContextNoteSchema>;

export type { AiContextNote };

/** Whether a citation names a command path (it has a space) rather than a docs slug or a one-word command. */
export function isCommandPathCite(cite: string): boolean {
  return cite.includes(' ');
}

export interface AiContextEnv {
  readonly cliVersion: string;
  readonly os: string;
  readonly arch: string;
}

/** Code-unit order, the same on every runtime (no locale), so one note always folds to one fingerprint. */
function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Design 2: the ordinary report body a note is stored as. */
export function aiContextReportOf(note: AiContextNote, env: AiContextEnv): FeedbackReport {
  const cites = [...note.cites].sort(byCodeUnit);
  return {
    kind: 'feedback',
    commandPath: `ai-context/${note.category}`,
    argv: '',
    exitCode: 0,
    errorCode: note.category,
    ...(cites.length > 0 ? { errorMessage: cites.join(', ') } : {}),
    message: note.suggestion,
    cliVersion: env.cliVersion,
    os: env.os,
    arch: env.arch,
    configFingerprint: AI_CONTEXT_NO_CONFIG,
    agent: true,
    ci: false,
    source: 'ai-context',
  };
}

const conversationIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/);

/** One typed refusal of the conversation: a call that never ran, named by its code (and the path it asked for). */
export const aiContextRefusalSchema = z.strictObject({
  code: z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/),
  pathKey: z.string().max(256).optional(),
});
type AiContextRefusal = z.infer<typeof aiContextRefusalSchema>;

export type { AiContextRefusal };

/** One run row as the account holds it, scoped to the caller: never params, never output. */
export const aiContextRunRowSchema = z.strictObject({
  runId: z.string().min(1).max(256),
  pathKey: z.string().min(1).max(256),
  state: z.string().min(1).max(32),
  exitCode: z.number().int().optional(),
  errorCode: z.string().max(64).optional(),
});
type AiContextRunRow = z.infer<typeof aiContextRunRowSchema>;

export type { AiContextRunRow };

/** The page asks the worker for an offer when a used conversation loses focus (Design 12). */
export const aiContextOfferRequestSchema = z.strictObject({
  conversationId: conversationIdSchema,
  runIds: z.array(z.string().min(1).max(256)).max(AI_CONTEXT_LIMITS.runs),
  refusals: z.array(aiContextRefusalSchema).max(AI_CONTEXT_LIMITS.refusals),
});
type AiContextOfferRequest = z.infer<typeof aiContextOfferRequestSchema>;

export type { AiContextOfferRequest };

/** The worker forwards the caller's own run rows to the executor's `/v1/ai/context-note` (Design 3, 5). */
export const aiContextDraftRequestSchema = z.strictObject({
  conversationId: conversationIdSchema,
  runs: z.array(aiContextRunRowSchema).max(AI_CONTEXT_LIMITS.runs),
  refusals: z.array(aiContextRefusalSchema).max(AI_CONTEXT_LIMITS.refusals),
  profile: z.string().min(1).max(128).optional(),
  model: z.string().min(1).max(256).optional(),
});
type AiContextDraftRequest = z.infer<typeof aiContextDraftRequestSchema>;

export type { AiContextDraftRequest };

/**
 * The executor's answer. `nothing` (an empty trace, a model with nothing to say, an unparsable
 * reply) and `refused` (a Design 4 refusal) are distinct: the worker records `refused` so the user
 * is not asked again, and the reason never repeats the name that caused it.
 */
export const aiContextDraftResponseSchema = z.discriminatedUnion('outcome', [
  z.strictObject({ outcome: z.literal('note'), note: aiContextNoteSchema }),
  z.strictObject({ outcome: z.literal('nothing'), reason: z.string().max(500) }),
  z.strictObject({ outcome: z.literal('refused'), reason: z.string().max(500) }),
]);
type AiContextDraftResponse = z.infer<typeof aiContextDraftResponseSchema>;

export type { AiContextDraftResponse };

/** The worker's answer to the page: the exact staged body and its digest, or no offer. */
export const aiContextOfferResponseSchema = z.discriminatedUnion('offered', [
  consoleFeedbackPreviewResponseSchema.extend({ offered: z.literal(true) }),
  z.strictObject({ offered: z.literal(false), reason: z.string().max(500) }),
]);
type AiContextOfferResponse = z.infer<typeof aiContextOfferResponseSchema>;

export type { AiContextOfferResponse };

export const AI_CONTEXT_SEND_MODES = ['anonymous', 'named'] as const;

/** Design 7: send the staged body as it was shown; the digest pins it. */
export const aiContextSendRequestSchema = z.strictObject({
  conversationId: conversationIdSchema,
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  mode: z.enum(AI_CONTEXT_SEND_MODES),
  dontAskAgain: z.boolean().optional(),
});
type AiContextSendRequest = z.infer<typeof aiContextSendRequestSchema>;

export type { AiContextSendRequest };

export const aiContextDeclineRequestSchema = z.strictObject({
  conversationId: conversationIdSchema,
  dontAskAgain: z.boolean().optional(),
});
type AiContextDeclineRequest = z.infer<typeof aiContextDeclineRequestSchema>;

export type { AiContextDeclineRequest };
