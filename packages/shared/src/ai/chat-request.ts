/**
 * The history fields of a console AI chat request, one definition for the three sides that read
 * it: the page builds it (account web `lib/ai/history.ts`), the account route checks it
 * (`POST /console/ai/chat`, strict), and the executor parses what the route relays (`rdc serve`
 * `ChatRequestSchema`, which drops a field it does not name, so an executor older than the account
 * still takes a newer body).
 *
 * Each side once kept its own copy: the page and the executor gained the run summary while the
 * route's strict copy did not, and every turn after a command with a result was refused as a
 * malformed request (worklist e0a88b13, bench-eu 2026-12-01).
 */

import { z } from 'zod';
import { AiAskedFormSchema, AiFormAnswerRecordSchema } from './form.js';
import { AI_RUN_SUMMARY_MAX } from './seal.js';

/** The most runs one earlier reply carries: the 12 tool steps of a turn, with headroom. */
export const AI_CHAT_RUNS_MAX = 50;

/**
 * One command an earlier assistant reply ran, as the page knows it: from the turn it streamed (the
 * tool name) or from the stored reply (the contract path), with its outcome, row count and the
 * bounded first lines of its result. The model reads it as a record that the command really ran.
 */
export const AI_CHAT_RUN_FIELDS = {
  toolCallId: z.string().min(1).max(200),
  pathKey: z.string().min(1).max(200).optional(),
  tool: z.string().min(1).max(200).optional(),
  /** The command line the page showed for it, which the stored reply keeps. */
  commandLine: z.string().min(1).max(4000).optional(),
  ok: z.boolean().optional(),
  /** The run exited non-zero only because its result reports warnings. */
  warnings: z.boolean().optional(),
  /** Its job still ran when the turn answered, so no outcome is known. */
  running: z.boolean().optional(),
  rows: z.number().int().nonnegative().optional(),
  /** The bounded first lines of its result, from the turn it streamed or the stored reply. */
  summary: z.string().min(1).max(AI_RUN_SUMMARY_MAX).optional(),
};

/** Why an earlier assistant reply failed, as its stream's `error` event said. */
export const AI_CHAT_REPLY_ERROR_FIELDS = {
  code: z.string().min(1).max(100).optional(),
  message: z.string().max(2000),
};

/**
 * The form card fields of a history message (agent/plans/PLAN-ai-ask-form.md D8): the form an
 * assistant reply put to the user through `ask_form` (its input and layout, never its token), and
 * the answer a user message gave to one (masked values, a secret only as provided or empty). The
 * executor rebuilds them as the `ask_form` call and its result; neither ever holds a secret.
 */
export const AI_CHAT_FORM_FIELDS = {
  form: AiAskedFormSchema.optional(),
  formAnswer: AiFormAnswerRecordSchema.optional(),
};

/** A run as the account route takes it: a field the shape does not name is refused. */
export const AiChatRunSchema = z.strictObject(AI_CHAT_RUN_FIELDS);

/** A reply error as the account route takes it. */
export const AiChatReplyErrorSchema = z.strictObject(AI_CHAT_REPLY_ERROR_FIELDS);

type AiChatRun = z.infer<typeof AiChatRunSchema>;

export type { AiChatRun };
