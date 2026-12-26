/**
 * The model's UI tools (AI3 of agent/plans/PLAN-console-ai-assistant.md): `plan` and `present`
 * stream as their own typed events in place of a tool call and result, run nothing, and their
 * names are never a registry tool's.
 */

import { AskUserInputSchema } from '@rediacc/shared/ai/question';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { AiEventSchema } from '@rediacc/shared/cli-contract/wire';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createRedactor } from '../../redact/redactor.js';
import { TEST_GATE } from '../guards/pipeline.js';
import { runAiTurn } from '../loop.js';
import { buildAiTools } from '../tools.js';
import {
  ASK_FORM_TOOL,
  ASK_USER_TOOL,
  PLAN_TOOL,
  PRESENT_TOOL,
  UI_TOOL_NAMES,
  uiEventOf,
  uiTools,
} from '../ui-tools.js';

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer P>
    ? P
    : never;

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

function step(parts: StreamPart[]) {
  return {
    stream: simulateReadableStream({
      chunks: [{ type: 'stream-start', warnings: [] } as StreamPart, ...parts],
    }),
  };
}

function callStep(toolName: string, input: unknown, id: string) {
  return step([
    { type: 'tool-call', toolCallId: id, toolName, input: JSON.stringify(input) },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
  ]);
}

const doneStep = () =>
  step([{ type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } }]);

const PLAN = { steps: [{ title: 'Fork shop' }, { title: 'Bring the fork up' }] };
const TABLE = { card: { type: 'table', columns: ['repo', 'state'], rows: [['shop', 'up']] } };

describe('the UI tools', () => {
  it('reserve names no registry tool uses', () => {
    const registry = new Set(listProxyTools().map((t) => t.name));
    for (const name of UI_TOOL_NAMES) expect(registry.has(name)).toBe(false);
  });

  it('reserve ask_form: no registry tool and no built AI tool is named ask_form', () => {
    expect(UI_TOOL_NAMES.has(ASK_FORM_TOOL)).toBe(true);
    expect(listProxyTools().some((t) => t.name === ASK_FORM_TOOL)).toBe(false);
    const built = buildAiTools({
      gate: TEST_GATE,
      redactor: createRedactor(),
      principal: {
        orgId: 'o',
        teamId: null,
        userId: 'u',
        userEmail: 'u@example.com',
        orgRole: 'owner',
      },
      config: { schemaVersion: 3, id: 'x', version: 1 } as never,
      run: () => Promise.reject(new Error('nothing runs')),
    });
    expect(Object.hasOwn(built, ASK_FORM_TOOL)).toBe(false);
  });

  it('turn a shown ask_form call into a form event with the minted token, and nothing else', () => {
    const form = { title: 'Add a machine', commands: [{ pathKey: 'machine add' }] };
    const shown = { status: 'form_shown' };
    const issue = () => 'tok';
    const part = { toolCallId: 'f1', toolName: ASK_FORM_TOOL, input: form, output: shown };
    const event = uiEventOf(part, undefined, issue);
    expect(event).toMatchObject({ type: 'form', toolCallId: 'f1', formToken: 'tok', form });
    expect(AiEventSchema.parse(event)).toEqual(event);
    // A refused call, a call with no minter, and a call that never answered show no card.
    const refused = { ...part, output: { status: 'refused', code: 'X', problems: ['p'] } };
    expect(uiEventOf(refused, undefined, issue)).toBeNull();
    expect(uiEventOf(part)).toBeNull();
    expect(uiEventOf({ ...part, output: undefined }, undefined, issue)).toBeNull();
  });

  it('turn a plan and a present call into typed events that parse on the wire', () => {
    const plan = uiEventOf({ toolCallId: 'p1', toolName: PLAN_TOOL, input: PLAN });
    expect(plan).toEqual({ type: 'plan', toolCallId: 'p1', steps: PLAN.steps });
    const present = uiEventOf({ toolCallId: 'p2', toolName: PRESENT_TOOL, input: TABLE });
    expect(present).toEqual({ type: 'present', toolCallId: 'p2', card: TABLE.card });
    for (const event of [plan, present]) expect(AiEventSchema.parse(event)).toEqual(event);
  });

  it('give no event for an input outside the schema, or for another tool', () => {
    expect(uiEventOf({ toolCallId: 'x', toolName: PLAN_TOOL, input: { steps: [] } })).toBeNull();
    const bad = { card: { type: 'table', columns: [], rows: [] } };
    expect(uiEventOf({ toolCallId: 'x', toolName: PRESENT_TOOL, input: bad })).toBeNull();
    expect(uiEventOf({ toolCallId: 'x', toolName: 'repo_up', input: PLAN })).toBeNull();
  });

  it('stream from the loop as plan and present events, with no tool_call or tool_result', async () => {
    const events: AiEvent[] = [];
    const mock = new MockLanguageModelV4({
      doStream: [callStep(PLAN_TOOL, PLAN, 'p1'), callStep(PRESENT_TOOL, TABLE, 'p2'), doneStep()],
    });
    await runAiTurn({
      model: mock,
      tools: {},
      messages: [{ role: 'user', content: 'show me' }],
      emit: (event) => events.push(event),
      issueApproval: () => {
        throw new Error('a UI tool never asks for an approval');
      },
    });
    const types = events.map((e) => e.type);
    expect(types).toEqual(['plan', 'present', 'usage', 'finish']);
    expect(mock.doStreamCalls).toHaveLength(3);
  });
});

describe('the ask_user input the model fills', () => {
  const QUESTION = {
    header: 'Delete shop:test',
    question: 'Delete the fork shop:test?',
    options: [
      { label: 'Delete it', recommended: true },
      { label: 'Keep it', description: 'Nothing runs.' },
    ],
    multiSelect: false,
  };
  const schema = uiTools()[ASK_USER_TOOL].inputSchema as z.ZodType;
  const accepts = (question: object) => schema.safeParse({ questions: [question] }).success;

  it('takes a plain question and shows no executor field', () => {
    expect(accepts(QUESTION)).toBe(true);
    const shown = JSON.stringify(z.toJSONSchema(schema));
    for (const field of ['approver', 'stepDigest', 'proceed']) expect(shown).not.toContain(field);
  });

  it('refuses every field only the executor sets', () => {
    expect(accepts({ ...QUESTION, approver: true })).toBe(false);
    expect(accepts({ ...QUESTION, stepDigest: 'a'.repeat(64) })).toBe(false);
    const options = [{ label: 'Go', proceed: true }, { label: 'Stop' }];
    expect(accepts({ ...QUESTION, options })).toBe(false);
  });

  it('keeps the card rules: at least two options, each with its own label', () => {
    expect(accepts({ ...QUESTION, options: [{ label: 'Only' }] })).toBe(false);
    expect(accepts({ ...QUESTION, options: [{ label: 'Same' }, { label: 'Same' }] })).toBe(false);
  });

  it('still reads a card the executor built with its own fields', () => {
    const options = [{ label: 'Accept the loss', proceed: true }, { label: 'Stop' }];
    const built = { ...QUESTION, approver: true, stepDigest: 'a'.repeat(64), options };
    const event = uiEventOf({
      toolCallId: 'c1',
      toolName: ASK_USER_TOOL,
      input: { questions: [built] },
    });
    expect(event).toEqual({ type: 'question', toolCallId: 'c1', questions: [built] });
  });
});

describe('a question with more options than a card shows', () => {
  const MACHINES = [
    'host-1',
    'prod-1',
    'server-1',
    'edge-hel',
    'server-2',
    'staging',
    'prod-2',
  ] as const;
  const cardOf = (options: object[], question = 'Where should legacy-crm go?') =>
    uiEventOf({
      toolCallId: 'c1',
      toolName: 'ask_user',
      input: { questions: [{ header: 'Machine', question, options }] },
      output: { status: 'question_asked' },
    });

  it('shows four and names the rest, on a card every client can read', () => {
    const event = cardOf(MACHINES.map((label) => ({ label })));
    expect(event).toMatchObject({
      type: 'question',
      questions: [
        {
          question: 'Where should legacy-crm go? (+ server-2, staging, prod-2)',
          options: MACHINES.slice(0, 4).map((label) => ({ label })),
        },
      ],
    });
    // The wire schema is the one installed clients check a card with.
    expect(
      AskUserInputSchema.safeParse({ questions: (event as { questions: unknown }).questions })
        .success
    ).toBe(true);
  });

  it('keeps the recommended option among the shown ones', () => {
    const options = MACHINES.map((label) => ({
      label,
      ...(label === 'prod-2' ? { recommended: true } : {}),
    }));
    const event = cardOf(options) as {
      questions: { options: { label: string }[]; question: string }[];
    };
    expect(event.questions[0]?.options.map((o) => o.label)).toEqual([
      'prod-2',
      'host-1',
      'prod-1',
      'server-1',
    ]);
    expect(event.questions[0]?.question).toContain('edge-hel');
  });

  it('stays within the longest question, and says how many names did not fit', () => {
    const options = Array.from({ length: 12 }, (_, i) => ({ label: `${'n'.repeat(80)}${i}` }));
    const event = cardOf(options, 'q'.repeat(300)) as { questions: { question: string }[] };
    expect(event.questions[0]?.question.length).toBeLessThanOrEqual(500);
    expect(event.questions[0]?.question).toMatch(/\(\+ n+4, n+5, \d+ more\)$/);
  });

  it('takes one option for each repository of a larger config', () => {
    const options = Array.from({ length: 19 }, (_, i) => ({ label: `repo-${i}` }));
    const event = cardOf(options, 'Which repository?') as { questions: { question: string }[] };
    expect(event.questions[0]?.question).toBe(
      `Which repository? (+ ${options
        .slice(4)
        .map((o) => o.label)
        .join(', ')})`
    );
  });

  it('control: a list past any reading, and two options of one name, are still refused', () => {
    expect(cardOf(Array.from({ length: 51 }, (_, i) => ({ label: `m${i}` })))).toBeNull();
    expect(cardOf([...MACHINES, 'host-1'].map((label) => ({ label })))).toBeNull();
  });
});

describe('a card that may lead to a loss', () => {
  const originals = new Set(['nextcloud', 'shop']);
  const labelsOf = (question: string, labels: readonly string[], recommended?: string) => {
    const options = labels.map((label) => ({
      label,
      ...(label === recommended ? { recommended: true } : {}),
    }));
    const input = { questions: [{ header: 'Which one', question, options }] };
    const part = {
      toolCallId: 'c1',
      toolName: 'ask_user',
      input,
      output: { status: 'question_asked' },
    };
    const event = uiEventOf(part, { originals } as never) as unknown as {
      questions: { options: { label: string; recommended?: boolean }[] }[];
    };
    return event.questions[0]?.options;
  };
  const COPIES = ['nextcloud', 'nextcloud:pre-cve', 'nextcloud:test'] as const;

  it('puts an original last among its own copies, and never recommends it', () => {
    const shown = labelsOf('Which copy do you mean?', COPIES, 'nextcloud');
    expect(shown?.map((o) => o.label)).toEqual([
      'nextcloud:pre-cve',
      'nextcloud:test',
      'nextcloud',
    ]);
    expect(shown?.some((o) => o.recommended)).toBe(false);
  });

  it.each([
    'Which repository should I delete?',
    'What shall be removed?',
    'Welches Repository soll ich l\u00f6schen?',
    'Hangi depoyu silmemi istersin?',
  ])('puts originals last when something is to go: %s', (question) => {
    const shown = labelsOf(question, ['shop', 'nextcloud', 'mail:old', 'Cancel']);
    expect(shown?.map((o) => o.label)).toEqual(['mail:old', 'Cancel', 'shop', 'nextcloud']);
  });

  it('control: leaves the order of any other question', () => {
    const labels = ['shop', 'mail:old', 'nextcloud'];
    expect(labelsOf('Whose logs do you want?', labels)?.map((o) => o.label)).toEqual(labels);
  });
});
