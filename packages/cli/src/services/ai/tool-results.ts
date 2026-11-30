/**
 * The tool-result path between a command run and the model (operator order 2026-11-30, assistant
 * context efficiency): the whole printed output is stored under a handle (result-store.ts), the
 * model reads a fenced compact view of it within a token budget (result-view.ts), the page reads
 * the raw text for its expandable card, and `result_query` (result-query.ts) answers follow-up
 * questions from the stored copy. A read-only call repeated with the same input in one turn is
 * answered from the first call, never run twice.
 */

import { type ToolResultPart, type ToolSet, tool } from 'ai';

type ToolResultOutput = ToolResultPart['output'];

import {
  RESULT_QUERY_DESCRIPTION,
  RESULT_QUERY_TOOL,
  ResultQueryInputSchema,
  runResultQuery,
} from './result-query.js';
import type { ResultScope } from './result-store.js';
import { RESULT_TOKEN_BUDGET, viewOf } from './result-view.js';
import { fenceUntrusted, stripAnsi } from './untrusted.js';

/** The raw text a tool result carries to the page; a longer one is cut and says so. */
export const RAW_FOR_PAGE_LIMIT = 256 * 1024;

/** What a ran command hands back: the fenced view the model reads, and the page's extras. */
export interface ShapedOutput {
  /** The fenced compact view; the only text of the result the model reads. */
  output: string;
  /** The stored result's handle, when the chat keeps a store. */
  handle?: string;
  /** Row count of the main table, or line count of a text output. */
  rows?: number;
  /** The raw printed output for the page's card; never sent to the model. */
  raw?: string;
}

/** Store one printed output and build the view the model reads. */
export function shapeOutput(
  printed: string,
  call: {
    tool: string;
    input: Record<string, unknown>;
    status: 'ok' | 'failed';
    results?: ResultScope;
    budget?: number;
  }
): ShapedOutput {
  const raw = stripAnsi(printed);
  const stored = call.results?.put({
    tool: call.tool,
    input: call.input,
    status: call.status,
    raw,
  });
  const view = viewOf(raw, {
    budget: call.budget ?? RESULT_TOKEN_BUDGET,
    ...(stored ? { handle: stored.handle } : {}),
  });
  if (stored && view.rows !== undefined) stored.rows = view.rows;
  const lead = stored ? [`handle: ${stored.handle}`] : [];
  const pageRaw =
    raw.length > RAW_FOR_PAGE_LIMIT
      ? `${raw.slice(0, RAW_FOR_PAGE_LIMIT)}\n[${raw.length - RAW_FOR_PAGE_LIMIT} more characters held by the executor]`
      : raw;
  return {
    output: fenceUntrusted([...lead, view.text].join('\n')).text,
    ...(stored ? { handle: stored.handle } : {}),
    ...(view.rows === undefined ? {} : { rows: view.rows }),
    ...(raw === '' ? {} : { raw: pageRaw }),
  };
}

/** What the model reads of a tool result: everything but the page's raw copy. */
export function modelOutputOf(output: unknown): ToolResultOutput {
  if (typeof output !== 'object' || output === null) {
    return { type: 'json', value: (output ?? null) as never };
  }
  const rest = Object.fromEntries(Object.entries(output).filter(([key]) => key !== 'raw'));
  return { type: 'json', value: rest as never };
}

/** The `result_query` tool over one conversation's stored results. */
export function resultQueryTool(results: ResultScope): ToolSet {
  return {
    [RESULT_QUERY_TOOL]: tool({
      description: RESULT_QUERY_DESCRIPTION,
      inputSchema: ResultQueryInputSchema,
      execute: (input) => {
        const answer = runResultQuery(results, input);
        return Promise.resolve({
          status: answer.ok ? 'ok' : 'failed',
          exitCode: answer.ok ? 0 : 1,
          output: fenceUntrusted(answer.text).text,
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

/** One turn's memo of read-only calls: the first call's result answers an identical repeat. */
export class TurnMemo {
  private readonly seen = new Map<string, Promise<unknown>>();

  /** `run`, or the earlier identical call's answer pointed at by handle. */
  async call<T>(key: string, run: () => Promise<T>): Promise<T | Record<string, unknown>> {
    const earlier = this.seen.get(key);
    if (earlier !== undefined) return repeatOf(await earlier);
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
    if ((result as { status?: unknown } | null)?.status !== 'ok') this.seen.delete(key);
    return result;
  }

  /** Forget every answer: a command that may have changed what the reads saw ran in between. */
  clear(): void {
    this.seen.clear();
  }
}

/** The short answer of a repeated identical call: a pointer to the first result, not its rows again. */
function repeatOf(first: unknown): Record<string, unknown> {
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
    output: fenceUntrusted(text).text,
    ...(handle ? { handle } : {}),
    ...(typeof prior.rows === 'number' ? { rows: prior.rows } : {}),
  };
}

/**
 * `tools` with one turn's memo: a call of a tool `reads` admits, repeated with the same input,
 * answers from the first call. Any other command (one that may change what the reads saw, such
 * as a fork) clears the memo once it ran, so a read after it runs again. `result_query` only reads
 * stored results and leaves the memo. Build it once per turn.
 */
export function withTurnMemo(tools: ToolSet, reads: (name: string) => boolean): ToolSet {
  const memo = new TurnMemo();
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
