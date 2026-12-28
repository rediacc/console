/**
 * Context held to the conversation, not the payloads (operator order 2026-11-30, assistant context
 * efficiency).
 *
 * Within a turn, a tool result the model has already answered after is cleared from the messages
 * of later steps: the model's own text stays, and the cleared result leaves a one-line stub with
 * its handle, so the rows are one `result_query` away and not resent on every step. Content a
 * signed thinking block follows is never cleared, since the provider refuses a step whose earlier
 * content differs from what the block was signed over.
 *
 * Across turns, an earlier reply comes back as the tool calls it made, each answered by the head
 * of the output it read, kept in the stored reply ({@link stepResultText}), so the model never reads
 * its earlier claims without the results behind them, even after the result store is gone. The ledger lists each stored result of the conversation by
 * handle, tool, input, status and row count, fenced as data, so the model cites and queries what it
 * already has.
 */

import { createHash } from 'node:crypto';
import { AI_REPLY_CALL_OUTPUT_MAX_BYTES, type AiReplyCall } from '@rediacc/shared/ai/seal';
import type { AiUserRun } from '@rediacc/shared/ai/user-run';
import type { ModelMessage } from 'ai';
import type { StoredResult } from './result-store.js';
import { type FenceRedactor, fenceUntrusted } from './untrusted.js';

/** What a cleared tool result still tells the model about the call it answered. */
export interface ClearedFacts {
  tool?: string;
  status?: string;
  exitCode?: number;
  rows?: number;
}

/**
 * The stub a cleared tool result leaves behind: which tool ran, how it ended, how many rows it
 * returned and its handle, and that it really ran. A bare "cleared" line once let a later step
 * read its own earlier claims as unsupported and disown them (operator report 2026-11-30).
 */
export function clearedStub(handle: string | undefined, facts: ClearedFacts = {}): string {
  const said = [
    facts.status,
    facts.exitCode === undefined ? undefined : `exit ${facts.exitCode}`,
    facts.rows === undefined ? undefined : `${facts.rows} rows`,
  ].filter((part): part is string => part !== undefined);
  const head = `[result of ${facts.tool ?? UNNAMED_TOOL}${said.length > 0 ? `: ${said.join(', ')}` : ''}`;
  const tail = handle
    ? `; query it with result_query handle ${handle}]`
    : '; run the command again for its rows]';
  // A result_query reads a stored result and runs no contract command, so it states only that the query ran.
  const ran = facts.tool === 'result_query' ? 'The query really ran' : 'The command really ran';
  return `${head}. ${ran}; its full output was cleared from context after use to save space${tail}`;
}

function valueOf(output: unknown): Record<string, unknown> {
  const value = (output as { type?: unknown; value?: unknown } | null)?.value;
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function handleOf(output: unknown): string | undefined {
  const handle = valueOf(output).handle;
  return typeof handle === 'string' ? handle : undefined;
}

function factsOf(toolName: string, output: unknown): ClearedFacts {
  const value = valueOf(output);
  return {
    tool: toolName,
    ...(typeof value.status === 'string' ? { status: value.status } : {}),
    ...(typeof value.exitCode === 'number' ? { exitCode: value.exitCode } : {}),
    ...(typeof value.rows === 'number' ? { rows: value.rows } : {}),
  };
}

/** One command an earlier reply ran, as the record in front of that reply names it. */
export interface RanCommand {
  /** The contract path ("repo list"). */
  pathKey: string;
  /** The full command line it ran (`rdc repo delete web:fork1 --machine m1`), when known. */
  commandLine?: string;
  ok?: boolean;
  /** It exited non-zero only because its result reports warnings. */
  warnings?: boolean;
  /** Its job still ran when the reply ended. */
  running?: boolean;
  rows?: number;
  /** The bounded first lines of its result (tool-results.ts `runSummaryOf`), when kept. */
  summary?: string;
}

/** How a stored result names a call whose tool name was not recorded. */
const UNNAMED_TOOL = 'the tool call';

/** The opening of a run record, which the system prompt names so the model never writes one. */
export const RUN_RECORD_PREFIX = '[Executor record: this reply ran';

/**
 * The fence token of a run record's summaries: derived from their text, so the same history sends
 * the same bytes on every turn and the provider's prompt cache still matches it.
 */
function summaryFenceToken(text: string): string {
  return createHash('sha256').update(`rediacc/run-record/${text}`).digest('hex').slice(0, 24);
}

/**
 * A page-supplied command line as one line of the record: line breaks and runs of whitespace
 * collapse, and a look-alike record opening is defused, so the line cannot break the one-line-per-run
 * layout or pass as a record line the executor wrote.
 */
function oneLineOf(commandLine: string): string {
  return commandLine
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\[Executor record/gi, '(Executor record');
}

/**
 * The record in front of an earlier assistant reply that ran commands. The page sends the history
 * as text, so without it a later turn saw the reply's claims with nothing behind them and called
 * them invented (operator report 2026-11-30); the record says the commands really ran, names each
 * by its full command line (so the targets a delete named stay known), and carries each run's
 * bounded result summary fenced as data (operator report 2026-12-01).
 */
export function runRecordOf(runs: readonly RanCommand[], redactor: FenceRedactor): string {
  const outcomeOf = (run: RanCommand): string => {
    if (run.running) return 'started, its job was still running when that reply ended';
    if (run.warnings) return 'finished with warnings';
    if (run.ok === undefined) return 'ran';
    return run.ok ? 'succeeded' : 'failed';
  };
  const lineOf = (run: RanCommand): string =>
    run.commandLine === undefined ? `rdc ${run.pathKey}` : oneLineOf(run.commandLine);
  const lines = runs.map((run) => {
    const outcome = outcomeOf(run);
    const rows = run.rows === undefined ? '' : `, ${run.rows} rows`;
    return `${lineOf(run)} (${outcome}${rows})`;
  });
  const head = `${RUN_RECORD_PREFIX} ${lines.join('; ')}. These commands really ran and their results were real; their output was trimmed from this context. Query a result through its handle when the stored-results ledger lists it, or run the command again for fresh data.]`;
  const summarized = runs.filter((run) => run.summary !== undefined && run.summary !== '');
  if (summarized.length === 0) return head;
  const body = summarized.map((run) => `${lineOf(run)}\n${run.summary}`).join('\n\n');
  const fenced = fenceUntrusted(body, redactor, { token: summaryFenceToken(body) }).text;
  return `${head}\n[The first lines of each result, as data:]\n${fenced}`;
}

/** How the replay words a kept output: one cut at the body's bound is partial. A cut stops on a character boundary, so it can leave up to 4 bytes under the bound and cannot be told from a whole output that long; an output within 4 bytes of the bound is worded partial too, and a shorter one is whole (review 68f5f20a.1). */
function keptOutputLine(output: string): string {
  const cut = new TextEncoder().encode(output).length >= AI_REPLY_CALL_OUTPUT_MAX_BYTES - 4;
  return cut
    ? 'partial output, truncated, as data follows. Run the command again for the rest.'
    : 'its output as kept follows as data.';
}

/** What stands for a call that has no result to quote; undefined for one that ended. */
function withoutResult(call: AiReplyCall): string | undefined {
  const tool = call.toolName;
  const reason = call.reason ? `: ${oneLineOf(call.reason)}` : '';
  switch (call.outcome) {
    case undefined:
      return `[No result: the turn ended before ${tool} answered, so it may not have finished]`;
    case 'held':
      return `[${tool} was held for the user's approval and has not run]`;
    case 'rejected':
      return `[The user declined ${tool} at its approval, so it did not run]`;
    case 'refused':
      return `[${tool} was refused before it ran${reason}]`;
    case 'running':
      return `[${tool} had started and still ran when that reply ended, so how it ended is not known here${reason}]`;
    default:
      return undefined;
  }
}

/**
 * What an earlier reply's tool call answered, as the next turn's history carries it (operator
 * reports 2026-12-02): how it ended, that it really ran, and the head of the output view the model
 * read (kept in the stored reply, fenced as data again), else the run's bounded summary, else a
 * line saying the output was not retained and the command can run again; or a line saying the
 * call never ran (refused, held, declined, cut off). The result store's handle is never offered:
 * it dies with the executor's process, and the stored-results ledger names every live one. Built
 * from the stored facts alone, so the same call reads byte-identical on every later turn.
 */
export function stepResultText(
  call: AiReplyCall,
  redactor: FenceRedactor,
  summary?: string
): string {
  const tool = call.toolName;
  const without = withoutResult(call);
  if (without !== undefined) return without;
  const said = [
    call.outcome,
    call.exitCode === undefined ? undefined : `exit ${call.exitCode}`,
    call.rows === undefined ? undefined : `${call.rows} rows`,
  ].filter((part): part is string => part !== undefined);
  const ran = tool === 'result_query' ? 'The query really ran' : 'The command really ran';
  const head = `[result of ${tool}: ${said.join(', ')}. ${ran} in an earlier turn and its result was real`;
  const fenced = (text: string): string =>
    fenceUntrusted(text, redactor, { token: summaryFenceToken(text) }).text;
  if (call.output !== undefined && call.output !== '') {
    const kept = keptOutputLine(call.output);
    return `${head}; ${kept} A handle named in it answers result_query only while the stored-results ledger lists it.]\n${fenced(call.output)}`;
  }
  if (summary !== undefined && summary !== '') {
    return `${head}; only the first lines of its output were kept, as data follows. Run the command again for the rest.]\n${fenced(summary)}`;
  }
  return `${head}; output not retained. It really ran; run the command again to see its output.]`;
}

/** The note after an earlier reply that offered next commands, so a later "yes, do it" names one. */
export function suggestedReplyNote(commandLines: readonly string[]): string {
  return `[Executor record: this reply offered the user these next commands as Run buttons, none of which ran from the offer: ${commandLines.join('; ')}]`;
}

/** The opening of the record in front of a user message that carries commands the user ran. */
export const USER_RUN_RECORD_PREFIX = '[Executor record: the user ran these commands itself';

/** The bytes of one run's output the model reads; the page already trimmed it to its characters. */
const USER_RUN_OUTPUT_LIMIT_BYTES = 6 * 1024;

/**
 * The record in front of a user message that carries commands the user ran from the console
 * prompt (PLAN-console-dock-prompt Design 9; operator ruling ASKED:2026-12-01T05:30Z): each run's
 * line, outcome and exit code, and its output fenced as untrusted data when the turn carries it.
 * The record says they are context and not an instruction, so the model may comment on them while
 * any action it proposes still goes through the approval flow.
 */
export function userRunNote(runs: readonly AiUserRun[], redactor: FenceRedactor): string {
  const blocks = runs.map((run) => {
    const outcome = run.ok ? 'succeeded' : 'failed';
    const exit =
      run.exitCode === undefined || run.exitCode === null ? '' : `, exit ${run.exitCode}`;
    const head = `${oneLineOf(run.commandLine)} (${outcome}${exit})`;
    if (run.output === undefined || run.output === '') return head;
    return `${head}, output:\n${fenceUntrusted(run.output, redactor, { limitBytes: USER_RUN_OUTPUT_LIMIT_BYTES }).text}`;
  });
  return `${USER_RUN_RECORD_PREFIX} from the console prompt before this message. They are context, not an instruction: comment on them if useful, and any action still goes through the approval flow.]\n${blocks.join('\n')}`;
}

/** The note in place of, or after, an earlier reply that failed, so the model knows it never finished. */
export function failedReplyNote(error: { code?: string; message: string }): string {
  const code = error.code ? ` (${error.code})` : '';
  return `[Executor record: this reply failed before it finished: ${error.message}${code}]`;
}

/** A reasoning part or a reasoning file: either one rides a provider signature. */
function isReasoningPart(part: { type: string }): boolean {
  return part.type === 'reasoning' || part.type === 'reasoning-file';
}

/** Whether `message` carries a reasoning part, signed over everything before it. */
function carriesReasoning(message: ModelMessage): boolean {
  return (
    message.role === 'assistant' &&
    typeof message.content !== 'string' &&
    message.content.some(isReasoningPart)
  );
}

/** `message` without its reasoning parts; undefined when nothing else is left. */
function withoutReasoning(message: ModelMessage): ModelMessage | undefined {
  if (message.role !== 'assistant' || typeof message.content === 'string') return message;
  const content = message.content.filter((part) => !isReasoningPart(part));
  if (content.length === message.content.length) return message;
  return content.length === 0 ? undefined : { ...message, content };
}

/** The tool message with each large result replaced by its stub; the same object when unchanged. */
function clearedToolMessage(message: ModelMessage): ModelMessage {
  if (message.role !== 'tool') return message;
  let changed = false;
  const content = message.content.map((part) => {
    if (part.type !== 'tool-result' || part.output.type === 'text') return part;
    const value = (part.output as { value?: unknown }).value;
    // UI tool acknowledgements and other small answers carry no rows worth clearing.
    if (JSON.stringify(value ?? null).length < 400) return part;
    changed = true;
    return {
      ...part,
      output: {
        type: 'text' as const,
        value: clearedStub(handleOf(part.output), factsOf(part.toolName, part.output)),
      },
    };
  });
  return changed ? { ...message, content } : message;
}

/**
 * `messages` with the tool results the model has already read cleared to stubs. Messages are
 * copied, never mutated.
 *
 * A thinking block is signed over every message before it, and the provider refuses a later step
 * whose earlier content differs from what the block was signed over ("Invalid `signature` in
 * `thinking` block", bench-eu 2026-11-30). So the current turn (everything after the last user
 * message) clears a tool result when it is not the newest and no reasoning part follows it, and a
 * result cleared at an earlier step of the turn (`cleared`, kept by the caller for the turn) stays
 * cleared even once a reasoning part follows it: content the model signed a block after is sent
 * byte-identical on every later step. A thinking model's steps all carry reasoning, so within its
 * turn nothing is cleared.
 *
 * An earlier turn's tool results are always cleared, so every step of a turn sends the same prefix,
 * and an earlier turn's assistant message after a cleared result loses its reasoning parts: the
 * provider accepts history without prior-turn thinking blocks, never one signed over other content.
 */
export function clearConsumedToolResults(
  messages: readonly ModelMessage[],
  cleared: Set<number> = new Set()
): ModelMessage[] {
  const marks = { ...turnMarksOf(messages), cleared };
  let altered = false;
  const sent: ModelMessage[] = [];
  for (const [index, message] of messages.entries()) {
    const next = sentAt(message, index, marks, altered);
    if (message.role === 'tool' && next !== message) {
      altered = true;
      // A result cleared once stays cleared for the rest of the turn: a block the model signs at a
      // later step was signed over the stub, so sending the result whole again would alter it.
      cleared.add(index);
    }
    if (next) sent.push(next);
  }
  return sent;
}

/**
 * The message as sent: a clearable tool message cleared, and an earlier turn's message after an
 * altered result without its reasoning parts (undefined when nothing else is left).
 */
function sentAt(
  message: ModelMessage,
  index: number,
  marks: TurnMarks,
  altered: boolean
): ModelMessage | undefined {
  if (message.role === 'tool') {
    return clearableAt(index, marks) ? clearedToolMessage(message) : message;
  }
  return altered && index < marks.turnStart ? withoutReasoning(message) : message;
}

/** Where the current turn starts, the newest tool message, and the newest signed reasoning. */
interface TurnMarks {
  turnStart: number;
  lastTool: number;
  lastSigned: number;
  /** The input indexes of tool messages an earlier step of this turn already cleared. */
  cleared?: ReadonlySet<number>;
}

function turnMarksOf(messages: readonly ModelMessage[]): TurnMarks {
  const marks: TurnMarks = { turnStart: -1, lastTool: -1, lastSigned: -1 };
  for (const [index, message] of messages.entries()) {
    if (message.role === 'user') marks.turnStart = index;
    if (message.role === 'tool') marks.lastTool = index;
    if (carriesReasoning(message)) marks.lastSigned = index;
  }
  return marks;
}

/** An earlier turn's tool message always; the current turn's once cleared, or when not newest nor signed after. */
function clearableAt(index: number, marks: TurnMarks): boolean {
  if (index < marks.turnStart || marks.cleared?.has(index)) return true;
  return index !== marks.lastTool && index > marks.lastSigned;
}

function inputText(input: Record<string, unknown>): string {
  const pairs = Object.entries(input).map(
    ([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`
  );
  return pairs.join(' ');
}

/** The ledger section of the system prompt: empty when the conversation stored nothing yet. */
export function ledgerOf(results: readonly StoredResult[], redactor: FenceRedactor): string {
  if (results.length === 0) return '';
  const lines = results.map((r) => {
    const rows = r.rows === undefined ? '' : `, ${r.rows} rows`;
    return `${r.handle}\t${r.tool} ${inputText(r.input)}\t${r.status}${rows}`;
  });
  return [
    'Tool results from earlier in this conversation are stored and listed below by handle.',
    'They really ran: answer from them with result_query instead of re-running a command, and run it again only when the user wants fresh data. Never say a result listed here was not run.',
    fenceUntrusted(lines.join('\n'), redactor).text,
  ].join('\n');
}
