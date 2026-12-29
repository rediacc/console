/**
 * The tool-result path between a command run and the model (operator order 2026-11-30, assistant
 * context efficiency): the whole printed output is stored under a handle (result-store.ts), the
 * model reads a fenced compact view of it within a token budget (result-view.ts), the page reads
 * the raw text for its expandable card, and `result_query` (result-query.ts) answers follow-up
 * questions from the stored copy. A read-only call repeated with the same input in one turn is
 * answered from the first call, never run twice.
 *
 * Every text the model can read passes the session's secret redactor first (PLAN-sma-secrets
 * Design 2): the stored copy, the view, its summary and the fenced output hold placeholders, and
 * only the page's raw copy keeps the real values, with the page-only `redactions` spans over it.
 */

import { AI_RUN_SUMMARY_MAX } from '@rediacc/shared/ai/seal';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import { type ToolResultPart, type ToolSet, tool } from 'ai';

type ToolResultOutput = ToolResultPart['output'];

import { placeholderOf, type RedactionSpan } from '../redact/redactor.js';
import { envelopeText, type ResultEnvelope } from './guards/envelope.js';
import {
  RESULT_QUERY_DESCRIPTION,
  RESULT_QUERY_TOOL,
  ResultQueryInputSchema,
  runResultQuery,
} from './result-query.js';
import type { ResultScope } from './result-store.js';
import { RESULT_TOKEN_BUDGET, viewOf } from './result-view.js';
import { type Fenced, type FenceRedactor, fenceUntrusted, stripAnsi } from './untrusted.js';

/** The raw text a tool result carries to the page; a longer one is cut and says so. */
export const RAW_FOR_PAGE_LIMIT = 256 * 1024;

/** What a ran command hands back: the fenced view the model reads, and the page's extras. */
export interface ShapedOutput {
  /**
   * The fenced compact view of the redacted output; the only text of the result the model reads.
   * The reply's steps keep its head unfenced (shared ai/seal.ts `foldReplyStep`), so a later turn
   * reads it again.
   */
  output: Fenced;
  /** The stored result's handle, when the chat keeps a store. */
  handle?: string;
  /** Row count of the main table; absent for a result that is not a table. */
  rows?: number;
  /** The raw printed output for the page's card, real values included; never sent to the model. */
  raw?: string;
  /**
   * The regions of `raw` the redactor masked for the model, each with its label, so the page marks
   * them; absent when nothing in `raw` was masked. Page-only, like `raw`.
   */
  redactions?: RedactionSpan[];
  /**
   * The first lines of the redacted view, bounded, which the page sends back and the stored reply
   * keeps: a later turn reads what this command answered even after the result store lost it.
   */
  summary?: string;
}

/**
 * The page-only fields of one output: the raw copy, cut at {@link RAW_FOR_PAGE_LIMIT} with a note,
 * and the redaction spans that fall inside the kept part, the last one cut at its end.
 */
function pageFieldsOf(
  raw: string,
  spans: readonly RedactionSpan[]
): Pick<ShapedOutput, 'raw' | 'redactions'> {
  const kept = Math.min(raw.length, RAW_FOR_PAGE_LIMIT);
  const pageRaw =
    raw.length > RAW_FOR_PAGE_LIMIT
      ? `${raw.slice(0, RAW_FOR_PAGE_LIMIT)}\n[${raw.length - RAW_FOR_PAGE_LIMIT} more characters held by the executor]`
      : raw;
  const redactions = spans
    .filter((span) => span.start < kept)
    .map((span) => ({ ...span, end: Math.min(span.end, kept) }));
  return { raw: pageRaw, ...(redactions.length === 0 ? {} : { redactions }) };
}

/**
 * A tool result as a caller on a connection hears it, whose answers are masked throughout: its printed text with each marked
 * region masked, as the model reads it, and no marks. The person's own page gets the text as it was printed.
 */
export function heardByConnection(output: unknown): unknown {
  const { raw, redactions = [], ...rest } = (output ?? {}) as Partial<ShapedOutput>;
  if (raw === undefined) return output;
  let text = '';
  let at = 0;
  for (const { start, end, label } of redactions) {
    text += raw.slice(at, start) + placeholderOf(label);
    at = end;
  }
  return { ...rest, raw: text + raw.slice(at) };
}

/**
 * The bounded summary of one result view: its leading whole lines within
 * {@link AI_RUN_SUMMARY_MAX} characters, with the count of the lines left out; when even the first
 * line is over the room, that one line is cut mid-line to it. Undefined for an empty view.
 */
export function runSummaryOf(viewText: string, limit = AI_RUN_SUMMARY_MAX): string | undefined {
  const lines = viewText.split('\n').filter((line) => line.trim() !== '');
  if (lines.length === 0) return undefined;
  const kept: string[] = [];
  let used = 0;
  // Room for the "[+N more lines]" note, so the summary never exceeds the limit with it.
  const room = limit - 24;
  for (const line of lines) {
    const cost = line.length + (kept.length > 0 ? 1 : 0);
    if (used + cost > room) break;
    kept.push(line);
    used += cost;
  }
  if (kept.length === 0) kept.push(lines[0].slice(0, room));
  const left = lines.length - kept.length;
  const summary = left > 0 ? `${kept.join('\n')}\n[+${left} more lines]` : kept.join('\n');
  return summary.slice(0, limit);
}

/** The page's fields of an output that was printed: its raw copy, and the summary that is kept of it. */
function shownFieldsOf(
  raw: string,
  spans: readonly RedactionSpan[],
  viewText: string
): Pick<ShapedOutput, 'raw' | 'redactions' | 'summary'> {
  const summary = runSummaryOf(viewText);
  return { ...pageFieldsOf(raw, spans), ...(summary === undefined ? {} : { summary }) };
}

/**
 * Store one printed output and build the view the model reads. The redactor runs on the whole
 * output before the store, the view and its cut, so the stored copy and everything the model reads
 * hold placeholders and no cut splits a secret.
 */
export function shapeOutput(
  printed: string,
  call: {
    tool: string;
    toolCallId?: string | undefined;
    input: Record<string, unknown>;
    status: 'ok' | 'warnings' | 'failed';
    redactor: FenceRedactor;
    results?: ResultScope;
    budget?: number;
    /** Stands in for an empty output (guards/envelope.ts); a command that printed something keeps its own. */
    envelope?: ResultEnvelope;
  }
): ShapedOutput {
  const raw = stripAnsi(printed);
  // The envelope is for the model alone: the page shows that nothing was printed.
  const standIn = raw.trim() === '' ? call.envelope : undefined;
  const modelText = standIn ? envelopeText(standIn) : raw;
  const redacted = call.redactor.redactWithSpans(modelText);
  const stored = call.results?.put({
    tool: call.tool,
    toolCallId: call.toolCallId,
    input: call.input,
    status: call.status,
    raw: redacted.text,
  });
  const view = viewOf(redacted.text, {
    budget: call.budget ?? RESULT_TOKEN_BUDGET,
    ...(stored ? { handle: stored.handle } : {}),
  });
  if (stored && view.rows !== undefined) stored.rows = view.rows;
  const lead = stored ? [`handle: ${stored.handle}`] : [];
  return {
    output: fenceUntrusted([...lead, view.text].join('\n'), call.redactor).text,
    ...(stored ? { handle: stored.handle } : {}),
    ...(view.rows === undefined ? {} : { rows: view.rows }),
    ...(standIn ? { raw: '' } : shownFieldsOf(raw, redacted.spans, view.text)),
  };
}

/**
 * The keys of a tool result the page reads and the model never does: the raw copy, its redaction
 * spans, the summary, the facts of an approval card, the mark of a run that was not asked about and
 * the run's id.
 */
const PAGE_ONLY_KEYS = new Set(['raw', 'redactions', 'summary', 'card', 'unasked', 'runId']);

/** What the model reads of a tool result: everything but the page-only keys. */
export function modelOutputOf(output: unknown): ToolResultOutput {
  if (typeof output !== 'object' || output === null) {
    return { type: 'json', value: (output ?? null) as never };
  }
  const rest = Object.fromEntries(
    Object.entries(output).filter(([key]) => !PAGE_ONLY_KEYS.has(key))
  );
  return { type: 'json', value: rest as never };
}

/** The `result_query` tool over one conversation's stored results, answering through `redactor`. */
export function resultQueryTool(results: ResultScope, redactor: FenceRedactor): ToolSet {
  return {
    [RESULT_QUERY_TOOL]: tool({
      description: RESULT_QUERY_DESCRIPTION,
      inputSchema: ResultQueryInputSchema,
      execute: (input) => {
        const answer = runResultQuery(results, input, redactor);
        return Promise.resolve({
          status: answer.ok ? 'ok' : 'failed',
          exitCode: answer.ok ? 0 : 1,
          output: fenceUntrusted(answer.text, redactor).text,
          handle: input.handle,
          ...(answer.rows === undefined ? {} : { rows: answer.rows }),
        });
      },
    }),
  };
}

/** A stable key of one call: the tool name and its input with sorted keys. */
export function callKeyOf(name: string, input: unknown): string {
  const sorted = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sorted);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(
      Object.keys(value)
        .sort((a, b) => a.localeCompare(b))
        .map((key) => [key, sorted((value as Record<string, unknown>)[key])])
    );
  };
  return JSON.stringify([name, sorted(input)]);
}

/**
 * Whether an identical repeat of `command` in one turn may be answered from its first call: a read, and not of a job. A job
 * goes on while the turn does, so its earlier answer is the wrong one: the model never saw the job end, and took it for failed.
 */
export const isMemoRead = (command: ContractCommand | undefined): boolean =>
  command?.severity === 'none' &&
  command.destructive !== true &&
  !command.pathKey.startsWith('job ');

/** One turn's memo of read-only calls: the first call's result answers an identical repeat. */
export class TurnMemo {
  private readonly seen = new Map<string, Promise<unknown>>();

  constructor(private readonly redactor: FenceRedactor) {}

  /** `run`, or the earlier identical call's answer pointed at by handle. */
  async call<T>(key: string, run: () => Promise<T>): Promise<T | Record<string, unknown>> {
    const earlier = this.seen.get(key);
    if (earlier !== undefined) return repeatOf(await earlier, this.redactor);
    const first = run();
    this.seen.set(key, first);
    // A failed or refused first call is not memoized: the repeat may be a deliberate retry.
    let result: T;
    try {
      result = await first;
    } catch (error) {
      this.seen.delete(key);
      throw error;
    }
    // A warnings-only result is a finished read, so its repeat answers from it like a success.
    const status = (result as { status?: unknown } | null)?.status;
    if (status !== 'ok' && status !== 'warnings') this.seen.delete(key);
    return result;
  }

  /** Forget every answer: a command that may have changed what the reads saw ran in between. */
  clear(): void {
    this.seen.clear();
  }
}

/** The short answer of a repeated identical call: a pointer to the first result, not its rows again. */
function repeatOf(first: unknown, redactor: FenceRedactor): Record<string, unknown> {
  const prior = (first ?? {}) as { handle?: unknown; rows?: unknown; status?: unknown };
  const handle = typeof prior.handle === 'string' ? prior.handle : undefined;
  const rows = typeof prior.rows === 'number' ? `, ${prior.rows} rows` : '';
  const text = handle
    ? `This identical call already ran in this turn; its result is handle ${handle}${rows}. Use that result or query it with result_query.`
    : 'This identical call already ran in this turn; use its earlier result.';
  return {
    status: 'ok',
    exitCode: 0,
    repeated: true,
    output: fenceUntrusted(text, redactor).text,
    ...(handle ? { handle } : {}),
    ...(typeof prior.rows === 'number' ? { rows: prior.rows } : {}),
  };
}

/**
 * `tools` with one turn's memo: a call of a tool `reads` admits, repeated with the same input,
 * answers from the first call. Any other command (one that may change what the reads saw, such
 * as a fork) clears the memo once it ran, so a read after it runs again. `result_query` only reads
 * stored results and leaves the memo. Build it once per turn; a repeat's pointer is fenced through
 * `redactor` like every other result.
 */
export function withTurnMemo(
  tools: ToolSet,
  reads: (name: string) => boolean,
  redactor: FenceRedactor
): ToolSet {
  const memo = new TurnMemo(redactor);
  const out: ToolSet = {};
  for (const [name, entry] of Object.entries(tools)) {
    const execute = entry.execute;
    if (!execute) {
      out[name] = entry;
      continue;
    }
    if (!reads(name)) {
      out[name] =
        name === RESULT_QUERY_TOOL
          ? entry
          : ({
              ...entry,
              execute: async (input: unknown, options: Parameters<typeof execute>[1]) => {
                try {
                  return await execute(input, options);
                } finally {
                  memo.clear();
                }
              },
            } as typeof entry);
      continue;
    }
    out[name] = {
      ...entry,
      execute: (input: unknown, options: Parameters<typeof execute>[1]) =>
        memo.call(callKeyOf(name, input), async () => await execute(input, options)),
    } as typeof entry;
  }
  return out;
}
