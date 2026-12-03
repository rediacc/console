/**
 * The fold of a turn's events into its reply steps (seal.ts `foldReplyStep`), which the page runs
 * live and the executor runs for the stored body, and the sealed body's `steps` field.
 */

import { describe, expect, it } from 'vitest';
import type { AiEvent } from '../../cli-contract/wire.js';
import {
  AI_REPLY_CALL_INPUT_MAX,
  AI_REPLY_CALLS_MAX,
  AI_REPLY_STEPS_MAX,
  AiMessageBodySchema,
  type AiReplyStep,
  foldReplyStep,
  stepsCall,
} from '../seal.js';

const foldAll = (events: readonly AiEvent[], from: AiReplyStep[] = []): AiReplyStep[] =>
  events.reduce<AiReplyStep[]>((steps, event) => foldReplyStep(steps, event), from);

describe('foldReplyStep', () => {
  it('opens a new step for the text or call that follows a result', () => {
    const steps = foldAll([
      { type: 'text_delta', text: 'Listing.' },
      { type: 'tool_call', toolCallId: 'c1', name: 'repo_list', input: { machine: 'm1' } },
      {
        type: 'tool_result',
        toolCallId: 'c1',
        ok: true,
        output: { status: 'ok', exitCode: 0, rows: 2, handle: 'r1', raw: 'never kept' },
      },
      { type: 'text_delta', text: '\n\n' },
      { type: 'text_delta', text: 'Two.' },
    ]);
    expect(steps).toEqual([
      {
        textChars: 8,
        calls: [
          {
            toolCallId: 'c1',
            toolName: 'repo_list',
            input: { machine: 'm1' },
            outcome: 'ok',
            exitCode: 0,
            rows: 2,
            handle: 'r1',
          },
        ],
      },
      { textChars: 6 },
    ]);
    expect(JSON.stringify(steps)).not.toContain('never kept');
  });

  it('keeps a card call answered at once, and leaves out the guard notice, a question and an offer', () => {
    const steps = foldAll([
      { type: 'present', toolCallId: 'p1', card: { type: 'status', tone: 'ok', text: 'ok' } },
      {
        type: 'present',
        toolCallId: 'unverified-facts',
        card: { type: 'status', tone: 'warn', text: 'x' },
      },
      { type: 'tool_call', toolCallId: 's1', name: 'suggest', input: {} },
      { type: 'tool_call', toolCallId: 'a1', name: 'ask_user', input: {} },
    ]);
    expect(steps).toEqual([
      {
        calls: [
          {
            toolCallId: 'p1',
            toolName: 'present',
            input: { card: { type: 'status', tone: 'ok', text: 'ok' } },
            outcome: 'ok',
          },
        ],
      },
    ]);
    expect(stepsCall(steps)).toBe(true);
  });

  it('marks a refused call with its reason, and a held call that a resume runs keeps its place', () => {
    const held = foldAll([
      { type: 'tool_call', toolCallId: 'u1', name: 'repo_up', input: { ref: 'web' } },
      {
        type: 'tool_result',
        toolCallId: 'u1',
        ok: false,
        output: { status: 'refused', reason: 'no such repo' },
      },
      {
        type: 'approval_required',
        toolCallId: 'h1',
        name: 'repo_down',
        input: { ref: 'mail' },
        approvalToken: 't',
        command: { pathKey: 'repo down', params: {}, positionals: {} },
        risk: 'caution',
      },
    ]);
    expect(
      held.flatMap((s) => s.calls ?? []).map((c) => [c.toolCallId, c.outcome, c.reason])
    ).toEqual([
      ['u1', 'refused', 'no such repo'],
      ['h1', 'held', undefined],
    ]);
    const resumed = foldAll(
      [
        { type: 'tool_call', toolCallId: 'h1', name: 'repo_down', input: { ref: 'mail' } },
        { type: 'tool_result', toolCallId: 'h1', ok: true, output: { status: 'ok' } },
      ],
      held
    );
    const calls = resumed.flatMap((s) => s.calls ?? []);
    expect(calls.filter((c) => c.toolCallId === 'h1')).toHaveLength(1);
    expect(calls.at(-1)?.outcome).toBe('ok');
  });

  it('masks a secret-named input value and bounds a large input and the number of calls', () => {
    const [first] = foldAll([
      {
        type: 'tool_call',
        toolCallId: 'c1',
        name: 'repo_create',
        input: { name: 'web', password: 'hunter2', big: 'x'.repeat(AI_REPLY_CALL_INPUT_MAX) },
      },
    ]);
    const input = first?.calls?.[0]?.input ?? {};
    expect(JSON.stringify(input)).not.toContain('hunter2');
    expect(Object.keys(input)).toEqual(['omitted']);
    const many = foldAll(
      Array.from({ length: AI_REPLY_CALLS_MAX + 5 }, (_, i): AiEvent[] => [
        { type: 'tool_call', toolCallId: `c${i}`, name: 'repo_list', input: {} },
        { type: 'tool_result', toolCallId: `c${i}`, ok: true, output: { status: 'ok' } },
      ]).flat()
    );
    expect(many.length).toBe(AI_REPLY_STEPS_MAX);
    expect(many.flatMap((s) => s.calls ?? []).length).toBeLessThanOrEqual(AI_REPLY_CALLS_MAX);
  });

  // Review e20f8851.2: with every step taken and the last one answered, a new call has no step to open.
  it('drops a call that arrives when the steps are full and the last one is answered', () => {
    const full = foldAll(
      Array.from({ length: AI_REPLY_STEPS_MAX }, (_, i): AiEvent[] => [
        { type: 'tool_call', toolCallId: `c${i}`, name: 'repo_list', input: {} },
        { type: 'tool_result', toolCallId: `c${i}`, ok: true, output: { status: 'ok' } },
      ]).flat()
    );
    expect(full.length).toBe(AI_REPLY_STEPS_MAX);
    const after = foldReplyStep(full, {
      type: 'tool_call',
      toolCallId: 'late',
      name: 'repo_list',
      input: {},
    });
    expect(after).toEqual(full);
    expect(after.flatMap((s) => s.calls ?? []).every((call) => call.outcome !== undefined)).toBe(
      true
    );
  });

  it('still adds a call to the last step while that step is unanswered (control)', () => {
    const open = foldAll(
      Array.from({ length: AI_REPLY_STEPS_MAX }, (_, i): AiEvent[] =>
        i === AI_REPLY_STEPS_MAX - 1
          ? [{ type: 'tool_call', toolCallId: `c${i}`, name: 'repo_list', input: {} }]
          : [
              { type: 'tool_call', toolCallId: `c${i}`, name: 'repo_list', input: {} },
              { type: 'tool_result', toolCallId: `c${i}`, ok: true, output: { status: 'ok' } },
            ]
      ).flat()
    );
    const after = foldReplyStep(open, {
      type: 'tool_call',
      toolCallId: 'late',
      name: 'repo_list',
      input: {},
    });
    expect(after.at(-1)?.calls?.map((call) => call.toolCallId)).toEqual([
      `c${AI_REPLY_STEPS_MAX - 1}`,
      'late',
    ]);
  });
});

describe('the sealed body', () => {
  const steps = [{ textChars: 3, calls: [{ toolCallId: 'c1', toolName: 'repo_list' }] }];

  it('keeps an assistant reply its steps, and refuses them on a user message', () => {
    expect(AiMessageBodySchema.safeParse({ role: 'assistant', text: 'abc', steps }).success).toBe(
      true
    );
    expect(AiMessageBodySchema.safeParse({ role: 'user', text: 'abc', steps }).success).toBe(false);
  });

  it('refuses a tool name a provider would refuse', () => {
    const bad = [{ calls: [{ toolCallId: 'c1', toolName: 'repo list' }] }];
    expect(AiMessageBodySchema.safeParse({ role: 'assistant', text: '', steps: bad }).success).toBe(
      false
    );
  });
});
