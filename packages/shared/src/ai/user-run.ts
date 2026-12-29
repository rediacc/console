/**
 * A command the user ran from the console prompt while an AI conversation was open
 * (PLAN-console-dock-prompt Design 5, 9, 10; operator ruling ASKED:2026-12-01T05:30Z).
 *
 * The page shows it in the conversation at once and sends it with the user's next message; no
 * model call happens when it lands. The model reads it as context the user ran itself, never as
 * an instruction. Output rides only the turn that first sends it, trimmed to
 * {@link AI_USER_RUN_OUTPUT_MAX} characters; the sealed conversation keeps the reference alone
 * ({@link AiUserRunRefSchema}), so the store holds no command output.
 */
import { z } from 'zod';
import { omitKey } from '../utils/omit-key.js';

/** The longest output a user run carries to the model, in characters. */
export const AI_USER_RUN_OUTPUT_MAX = 4000;

/** The most user runs one message carries. */
export const AI_USER_RUNS_MAX = 10;

/** On the answer to a message: `kept` where the organization keeps the commands typed by hand, so none reached the model. */
export const AI_OWN_RUNS_HEADER = 'X-Own-Runs';

/**
 * What the id of a run starts with that a person started while no conversation was open: no assistant ever reads such a
 * run, and a filter of the runs shows them alone. The id of a call of the assistant starts with that of its conversation.
 */
export const APART_RUN_PREFIX = 'own-';

/** The longest command line a user run names. */
const COMMAND_LINE_MAX = 4000;

/** Room for the elision line {@link trimUserRunOutput} adds to a cut output. */
const ELISION_ROOM = 80;

const userRunFields = {
  /** The line as the page showed it, sensitive values already masked. */
  commandLine: z.string().min(1).max(COMMAND_LINE_MAX),
  ok: z.boolean(),
  exitCode: z.number().int().nullable().optional(),
  /** The run index id, when the executor recorded the run under one. */
  runId: z.string().min(1).max(200).optional(),
};

/** A user run as a chat request carries it: the reference, and output on the turn that sends it first. */
export const AiUserRunSchema = z.strictObject({
  ...userRunFields,
  output: z
    .string()
    .max(AI_USER_RUN_OUTPUT_MAX + ELISION_ROOM)
    .optional(),
});

/** A user run as the sealed conversation keeps it: never its output. */
export const AiUserRunRefSchema = z.strictObject(userRunFields);

type AiUserRun = z.infer<typeof AiUserRunSchema>;
type AiUserRunRef = z.infer<typeof AiUserRunRefSchema>;

export type { AiUserRun, AiUserRunRef };

const ESC = String.fromCharCode(27);
const BEL = String.fromCharCode(7);

/**
 * CSI and OSC escape sequences, which a terminal colours, titles and links output with. An OSC runs to
 * BEL or ST (`ESC \`); its body stops at ESC, BEL and a newline, so a stray `ESC ]` never eats the
 * text up to a terminator on a later line; a terminator on the same line closes it (review 832f6209.1).
 */
const ANSI = new RegExp(
  `${ESC}(?:\\[[0-?]*[ -/]*[@-~]|\\][^${ESC}${BEL}\\n]*(?:${BEL}|${ESC}\\\\))`,
  'g'
);

/**
 * Printed output trimmed for a user run: escape sequences removed, and a longer text cut to its
 * head and tail around one line that says how much was left out.
 */
export function trimUserRunOutput(text: string, max: number = AI_USER_RUN_OUTPUT_MAX): string {
  const plain = text.replace(ANSI, '');
  if (plain.length <= max) return plain;
  const head = plain.slice(0, Math.floor(max * 0.6));
  const tail = plain.slice(plain.length - Math.floor(max * 0.4));
  return `${head}\n[... ${plain.length - head.length - tail.length} characters left out ...]\n${tail}`;
}

/** The reference of a user run, without its output. */
export function userRunRefOf(run: AiUserRun): AiUserRunRef {
  return omitKey(run, 'output');
}
