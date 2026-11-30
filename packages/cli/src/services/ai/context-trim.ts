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

/** The stub a cleared tool result leaves behind. */
export function clearedStub(handle: string | undefined): string {
  return handle
    ? `[result ${handle} cleared from context after use; query it with result_query handle ${handle}]`
    : '[result cleared from context after use]';
}

function handleOf(output: unknown): string | undefined {
  const value = (output as { type?: unknown; value?: unknown } | null)?.value;
  const handle = (value as { handle?: unknown } | null)?.handle;
  return typeof handle === 'string' ? handle : undefined;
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
          output: { type: 'text' as const, value: clearedStub(handleOf(part.output)) },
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
    'They really ran: answer from them with result_query instead of re-running a command, and run it again only when the user wants fresh data.',
    fenceUntrusted(lines.join('\n')).text,
  ].join('\n');
}
