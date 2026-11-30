/**
 * Context held to the conversation, not the payloads (operator order 2026-11-30, assistant context
 * efficiency).
 *
 * Within a turn, a tool result the model has already answered after is cleared from the messages
 * of later steps: the model's own text stays, and the cleared result leaves a one-line stub with
 * its handle, so the rows are one `result_query` away and not resent on every step.
 *
 * Across turns, the page sends text only, so the model used to see its earlier claims without the
 * results behind them and disowned them as never run. The ledger closes that gap: the system
 * prompt lists each stored result of the conversation by handle, tool, input, status and row
 * count, fenced as data, so the model cites and queries what it already has.
 */

import type { ModelMessage } from 'ai';
import type { StoredResult } from './result-store.js';
import { fenceUntrusted } from './untrusted.js';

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
  const head = `[result of ${facts.tool ?? 'the tool call'}${said.length > 0 ? `: ${said.join(', ')}` : ''}`;
  const tail = handle
    ? `; query it with result_query handle ${handle}]`
    : '; run the command again for its rows]';
  return `${head}. The command really ran; its full output was cleared from context after use to save space${tail}`;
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
  ok?: boolean;
  rows?: number;
}

/** The opening of a run record, which the system prompt names so the model never writes one. */
export const RUN_RECORD_PREFIX = '[Executor record: this reply ran';

/**
 * The record in front of an earlier assistant reply that ran commands. The page sends the history
 * as text, so without it a later turn saw the reply's claims with nothing behind them and called
 * them invented (operator report 2026-11-30); the record says the commands really ran.
 */
export function runRecordOf(runs: readonly RanCommand[]): string {
  const outcomeOf = (ok: boolean | undefined): string => {
    if (ok === undefined) return 'ran';
    return ok ? 'succeeded' : 'failed';
  };
  const lines = runs.map((run) => {
    const outcome = outcomeOf(run.ok);
    const rows = run.rows === undefined ? '' : `, ${run.rows} rows`;
    return `rdc ${run.pathKey} (${outcome}${rows})`;
  });
  return `${RUN_RECORD_PREFIX} ${lines.join('; ')}. These commands really ran and their results were real; their output was trimmed from this context. Query a result through its handle when the stored-results ledger lists it, or run the command again for fresh data.]`;
}

/** The note in place of, or after, an earlier reply that failed, so the model knows it never finished. */
export function failedReplyNote(error: { code?: string; message: string }): string {
  const code = error.code ? ` (${error.code})` : '';
  return `[Executor record: this reply failed before it finished: ${error.message}${code}]`;
}

/**
 * `messages` with every tool result cleared except those of the newest tool message: an older one
 * has an assistant step after it, so the model has read it. Messages are copied, never mutated.
 */
export function clearConsumedToolResults(messages: readonly ModelMessage[]): ModelMessage[] {
  let last = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === 'tool') {
      last = i;
      break;
    }
  }
  return messages.map((message, index) => {
    if (message.role !== 'tool' || index === last) return message;
    return {
      ...message,
      content: message.content.map((part) => {
        if (part.type !== 'tool-result' || part.output.type === 'text') return part;
        const value = (part.output as { value?: unknown }).value;
        // UI tool acknowledgements and other small answers carry no rows worth clearing.
        if (JSON.stringify(value ?? null).length < 400) return part;
        return {
          ...part,
          output: {
            type: 'text' as const,
            value: clearedStub(handleOf(part.output), factsOf(part.toolName, part.output)),
          },
        };
      }),
    };
  });
}

function inputText(input: Record<string, unknown>): string {
  const pairs = Object.entries(input).map(
    ([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`
  );
  return pairs.join(' ');
}

/** The ledger section of the system prompt: empty when the conversation stored nothing yet. */
export function ledgerOf(results: readonly StoredResult[]): string {
  if (results.length === 0) return '';
  const lines = results.map((r) => {
    const rows = r.rows === undefined ? '' : `, ${r.rows} rows`;
    return `${r.handle}\t${r.tool} ${inputText(r.input)}\t${r.status}${rows}`;
  });
  return [
    'Tool results from earlier in this conversation are stored and listed below by handle; the conversation history carries only text.',
    'They really ran: answer from them with result_query instead of re-running a command, and run it again only when the user wants fresh data. Never say a result listed here was not run.',
    fenceUntrusted(lines.join('\n')).text,
  ].join('\n');
}
