/**
 * The head of each call's output a reply's steps keep (operator report 2026-12-02): the fold keeps
 * the view the model read, unfenced, within a per-call and a per-reply bound, the sealed body
 * round-trips it, and a reply at every budget still seals under the store's limit.
 */

import { describe, expect, it } from 'vitest';
import type { AiEvent } from '../../cli-contract/wire.js';
import {
  AI_MESSAGE_MAX_BYTES,
  AI_REPLY_CALL_INPUTS_TOTAL_MAX,
  AI_REPLY_CALL_OUTPUT_MAX_BYTES,
  AI_REPLY_CALLS_MAX,
  AI_REPLY_OUTPUTS_TOTAL_MAX_BYTES,
  AI_RUN_SUMMARIES_TOTAL_MAX,
  AI_RUN_SUMMARY_MAX,
  AiMessageBodySchema,
  type AiReplyStep,
  boundedStepOutputs,
  foldReplyStep,
  openAiMessage,
  sealAiMessage,
} from '../seal.js';

const foldAll = (events: readonly AiEvent[], from: AiReplyStep[] = []): AiReplyStep[] =>
  events.reduce<AiReplyStep[]>((steps, event) => foldReplyStep(steps, event), from);

const fenced = (text: string, token = 'abc123') =>
  `BEGIN UNTRUSTED TOOL OUTPUT ${token}\nhandle: r1\n${text}\nEND UNTRUSTED TOOL OUTPUT ${token}`;

function ranCall(id: string, output: unknown): AiEvent[] {
  return [
    { type: 'tool_call', toolCallId: id, name: 'repo_list', input: {} },
    { type: 'tool_result', toolCallId: id, ok: true, output },
  ];
}

const outputsOf = (steps: readonly AiReplyStep[]) =>
  steps.flatMap((step) => (step.calls ?? []).map((call) => call.output));

const bytes = (text: string) => new TextEncoder().encode(text).length;

describe('the output a step call keeps', () => {
  it('is the view the model read, unfenced and without the handle line', () => {
    const steps = foldAll(
      ranCall('c1', {
        status: 'ok',
        exitCode: 0,
        handle: 'r1',
        output: fenced('container-xyz https://a.example'),
        raw: 'never kept',
        summary: 'never kept either',
      })
    );
    expect(outputsOf(steps)).toEqual(['container-xyz https://a.example']);
  });

  it("keeps a thrown tool's error, and nothing for a refused call", () => {
    const failed = foldAll(ranCall('c1', { status: 'failed', error: 'ssh: no route to host' }));
    expect(outputsOf(failed)).toEqual(['ssh: no route to host']);
    const refused = foldAll(ranCall('c1', { status: 'refused', reason: 'not allowed' }));
    expect(outputsOf(refused)).toEqual([undefined]);
  });

  it('cuts one output to its bound on a character boundary', () => {
    const long = 'é'.repeat(AI_REPLY_CALL_OUTPUT_MAX_BYTES);
    const [kept] = outputsOf(foldAll(ranCall('c1', { status: 'ok', output: fenced(long) })));
    expect(bytes(kept ?? '')).toBeLessThanOrEqual(AI_REPLY_CALL_OUTPUT_MAX_BYTES);
    expect(bytes(kept ?? '')).toBeGreaterThan(AI_REPLY_CALL_OUTPUT_MAX_BYTES - 2);
    expect(kept).toMatch(/^é+$/);
  });

  it('holds a reply to its output budget: later calls are cut, then keep none', () => {
    const big = 'x'.repeat(AI_REPLY_CALL_OUTPUT_MAX_BYTES * 2);
    const events = Array.from({ length: 10 }, (_, i) =>
      ranCall(`c${i}`, { status: 'ok', output: big })
    ).flat();
    const kept = outputsOf(foldAll(events));
    const total = kept.reduce((n, text) => n + bytes(text ?? ''), 0);
    expect(total).toBe(AI_REPLY_OUTPUTS_TOTAL_MAX_BYTES);
    expect(kept.slice(6)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('holds a page-sent history to the same bounds', () => {
    const big = 'y'.repeat(AI_REPLY_CALL_OUTPUT_MAX_BYTES);
    const steps: AiReplyStep[] = Array.from({ length: 8 }, (_, i) => ({
      calls: [{ toolCallId: `c${i}`, toolName: 'repo_list', outcome: 'ok', output: big }],
    }));
    const bounded = boundedStepOutputs(steps);
    const kept = outputsOf(bounded);
    expect(kept.filter((text) => text !== undefined)).toHaveLength(6);
    expect(AiMessageBodySchema.safeParse({ role: 'assistant', text: '', steps }).success).toBe(
      false
    );
    expect(
      AiMessageBodySchema.safeParse({ role: 'assistant', text: '', steps: bounded }).success
    ).toBe(true);
  });

  it('refuses one call over its own bound in a sealed body', () => {
    const steps = [
      {
        calls: [
          {
            toolCallId: 'c1',
            toolName: 'repo_list',
            output: 'é'.repeat(AI_REPLY_CALL_OUTPUT_MAX_BYTES / 2 + 1),
          },
        ],
      },
    ];
    expect(AiMessageBodySchema.safeParse({ role: 'assistant', text: '', steps }).success).toBe(
      false
    );
  });
});

describe('a sealed reply with call outputs', () => {
  const ctx = { orgId: 'o', userId: 'u', conversationId: 'c', cekGeneration: 0 };
  const place = { messageId: 'm', parentId: null, seq: 0 };
  const key = new Uint8Array(32).fill(3);

  it('opens with the same outputs', async () => {
    const steps = foldAll([
      { type: 'text_delta', text: 'Listing.' },
      ...ranCall('c1', { status: 'ok', exitCode: 0, rows: 1, output: fenced('container-xyz') }),
      { type: 'text_delta', text: 'Done.' },
    ]);
    const body = { role: 'assistant' as const, text: 'Listing.Done.', steps };
    const opened = await openAiMessage(key, ctx, place, await sealAiMessage(key, ctx, place, body));
    expect(opened.steps).toEqual(steps);
    expect(outputsOf(opened.steps ?? [])).toEqual(['container-xyz']);
  });

  it('seals under the store limit with every budget full', async () => {
    const calls = AI_REPLY_CALLS_MAX;
    const input = { note: 'i'.repeat(Math.floor(AI_REPLY_CALL_INPUTS_TOTAL_MAX / calls) - 20) };
    const events = Array.from({ length: calls }, (_, i): AiEvent[] => [
      { type: 'text_delta', text: 't'.repeat(100) },
      { type: 'tool_call', toolCallId: `call-${i}`, name: 'repo_list', input },
      {
        type: 'tool_result',
        toolCallId: `call-${i}`,
        ok: true,
        output: { status: 'ok', exitCode: 0, rows: 1, handle: `r${i}`, output: 'o'.repeat(5000) },
      },
    ]).flat();
    const steps = foldAll(events);
    const summaries = Math.floor(AI_RUN_SUMMARIES_TOTAL_MAX / AI_RUN_SUMMARY_MAX);
    const runs = Array.from({ length: calls }, (_, i) => ({
      toolCallId: `call-${i}`,
      runId: `run-${i}`,
      pathKey: 'repo list',
      commandLine: `rdc repo list --machine hostinger-${i}`,
      ok: true,
      rows: 1,
      ...(i < summaries ? { summary: 's'.repeat(AI_RUN_SUMMARY_MAX) } : {}),
    }));
    const body = { role: 'assistant' as const, text: 't'.repeat(100 * calls), steps, runs };
    const plain = bytes(JSON.stringify(AiMessageBodySchema.parse(body)));
    expect(plain).toBeLessThan(AI_MESSAGE_MAX_BYTES);
    await expect(sealAiMessage(key, ctx, place, body)).resolves.toBeTypeOf('string');
  });
});
