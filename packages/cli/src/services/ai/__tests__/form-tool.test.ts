/**
 * The `ask_form` tool (AF2 of agent/plans/PLAN-ai-ask-form.md, D2): the form is checked against the
 * contract, the session config and `decide()` as the agent principal before it shows. A refused form
 * answers the model inside the same step and streams no `form` event; a clean one answers
 * `form_shown`, streams one `form` event carrying the token the host minted, and ends the turn.
 */

import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { AiEventSchema } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import type { SessionPrincipal } from '../../serve/sessions.js';
import {
  AI_FORM_REFUSED,
  type AiFormToolContext,
  ASK_FORM_TOOL,
  buildFormTool,
  checkAskForm,
} from '../form-tool.js';
import { runAiTurn } from '../loop.js';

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

function callStep(input: unknown, id: string) {
  return step([
    { type: 'tool-call', toolCallId: id, toolName: ASK_FORM_TOOL, input: JSON.stringify(input) },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'tool-calls', raw: 'tool_use' } },
  ]);
}

const doneStep = () =>
  step([
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: 'ok' },
    { type: 'text-end', id: 't' },
    { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
  ]);

const OWNER: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

/** Every command allowed and grand repos permitted: only the agent rules can refuse. */
const GRAND_OK: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
};

const CONFIG = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000cc',
  version: 1,
  resources: {
    machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
    repositories: {
      shop: {
        grand: 'latest',
        placement: { machine: 'm1' },
        tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
      },
    },
  },
  encryption: { mode: 'plaintext' },
  policy: GRAND_OK,
} as RdcConfig;

const CTX: AiFormToolContext = { principal: OWNER, config: CONFIG };

const ADD_MACHINE = {
  title: 'Add a machine',
  commands: [
    { pathKey: 'machine add', values: { name: 'web1', ip: '10.0.0.5' } },
    { pathKey: 'machine setup' },
  ],
  links: [
    [
      { command: 0, field: 'name' },
      { command: 1, field: 'name' },
    ],
  ],
};

const formOf = (command: Record<string, unknown>) => ({ title: 'A form', commands: [command] });

describe('the ask_form check (D2)', () => {
  it('names what is right beside what is wrong: the fields of a command, and the commands of a group (W9)', async () => {
    const field = { pathKey: 'backup strategy set', values: { name: 'daily-2am' } };
    expect((await checkAskForm(CTX, formOf(field)))[0]).toMatch(
      /has no field name; its fields: strategy, /
    );
    const path = { pathKey: 'backup strategy set daily-2am' };
    expect((await checkAskForm(CTX, formOf(path)))[0]).toMatch(
      /the command is "backup strategy set"/
    );
    const verb = { pathKey: 'machine create' };
    expect((await checkAskForm(CTX, formOf(verb)))[0]).toMatch(
      /the commands of "machine": .*machine add/
    );
  });

  it('admits a clean form with an empty mandatory field', async () => {
    expect(await checkAskForm(CTX, ADD_MACHINE)).toEqual([]);
    expect(await checkAskForm(CTX, formOf({ pathKey: 'machine add' }))).toEqual([]);
  });

  it.each([
    ['an unknown pathKey', { pathKey: 'machine teleport' }, /is not a command of the CLI/],
    [
      'a command the executor cannot run',
      { pathKey: 'repo secret set', values: { ref: 'shop', key: 'k' } },
      /cannot run through the executor/,
    ],
    [
      'an undeclared field',
      { pathKey: 'machine add', values: { name: 'web1', colour: 'blue' } },
      /has no field colour/,
    ],
    [
      'a secret prefill',
      { pathKey: 'machine infra set', values: { machine: 'm1', 'cf-dns-token': 'S3NTINEL' } },
      /prefills the secret field cf-dns-token/,
    ],
    [
      'an unknown machine',
      { pathKey: 'machine infra set', values: { machine: 'ghost' } },
      /no machine "ghost"/,
    ],
    [
      'a target policy refuses the agent',
      { pathKey: 'repo delete', values: { ref: 'shop' } },
      /command 1 \(repo delete\) is refused by policy/,
    ],
  ])('refuses %s', async (_label, command, problem) => {
    const problems = await checkAskForm(CTX, formOf(command));
    expect(problems.join('\n')).toMatch(problem);
  });

  it('admits the policy-refused target for an agent the grant opts in by name', async () => {
    const granted: AiFormToolContext = {
      ...CTX,
      agentGrant: { allowGrandRepos: ['shop'], allowClusterOps: false },
    };
    const command = { pathKey: 'repo down', values: { ref: 'shop' } };
    expect(await checkAskForm(granted, formOf(command))).toEqual([]);
  });

  it('refuses the same target for a "*" grant, which does not cover the product AI (decide() rule 5, ASKED:2026-12-18T20:49Z)', async () => {
    const wildcard: AiFormToolContext = {
      ...CTX,
      agentGrant: { allowGrandRepos: true, allowClusterOps: false },
    };
    const command = { pathKey: 'repo delete', values: { ref: 'shop' } };
    expect((await checkAskForm(wildcard, formOf(command))).join('\n')).toMatch(
      /refused by policy: .*A "\*" opt-in does not cover the AI/
    );
  });

  it('admits a machine name an earlier command of the form creates through a link, and only then', async () => {
    const linked = {
      ...ADD_MACHINE,
      commands: [ADD_MACHINE.commands[0], { pathKey: 'machine setup', values: { name: 'web1' } }],
    };
    expect(await checkAskForm(CTX, linked)).toEqual([]);
    const unlinked = { ...linked, links: undefined };
    expect((await checkAskForm(CTX, unlinked)).join('\n')).toMatch(/no machine "web1"/);
  });

  it('does not exempt a name linked from an option of an earlier command', async () => {
    const form = {
      title: 'A form',
      commands: [
        { pathKey: 'machine add', values: { name: 'web1', ip: 'ghost' } },
        { pathKey: 'machine setup', values: { name: 'ghost' } },
      ],
      links: [
        [
          { command: 0, field: 'ip' },
          { command: 1, field: 'name' },
        ],
      ],
    };
    expect((await checkAskForm(CTX, form)).join('\n')).toMatch(/no machine "ghost"/);
  });

  it('reports the contract, config and policy problems of one form together', async () => {
    const problems = await checkAskForm(CTX, {
      title: 'A form',
      commands: [
        { pathKey: 'machine add', values: { colour: 'blue' } },
        { pathKey: 'machine infra set', values: { machine: 'ghost' } },
        { pathKey: 'repo delete', values: { ref: 'shop' } },
      ],
    });
    const text = problems.join('\n');
    expect(text).toMatch(/has no field colour/);
    expect(text).toMatch(/no machine "ghost"/);
    expect(text).toMatch(/command 3 \(repo delete\) is refused by policy/);
  });

  it('refuses an input outside the tool schema', async () => {
    expect(await checkAskForm(CTX, { title: '', commands: [] })).not.toEqual([]);
  });

  it('answers the model refused inside the step, with every problem', async () => {
    const tool = buildFormTool(CTX)[ASK_FORM_TOOL];
    const output = await tool.execute?.(
      formOf({ pathKey: 'machine teleport' }) as never,
      {
        toolCallId: 'f1',
        messages: [],
      } as never
    );
    expect(output).toMatchObject({ status: 'refused', code: AI_FORM_REFUSED });
    expect((output as { problems: string[] }).problems[0]).toMatch(/is not a command of the CLI/);
  });
});

describe('the ask_form turn', () => {
  async function turn(input: unknown, steps = [callStep(input, 'f1'), doneStep()]) {
    const events: AiEvent[] = [];
    const issued: { toolCallId: string; title: string }[] = [];
    const model = new MockLanguageModelV4({ doStream: steps });
    await runAiTurn({
      model,
      tools: buildFormTool(CTX),
      messages: [{ role: 'user', content: 'add a machine' }],
      emit: (event) => events.push(event),
      issueApproval: () => {
        throw new Error('a form never asks for an approval');
      },
      issueForm: ({ toolCallId, form }) => {
        issued.push({ toolCallId, title: form.title });
        return 'form-token-1';
      },
    });
    return { events, issued, model };
  }

  it('streams one form event for a clean call and ends the turn', async () => {
    const { events, issued, model } = await turn(ADD_MACHINE);
    const forms = events.filter((e) => e.type === 'form');
    expect(forms).toHaveLength(1);
    const form = forms[0] as Extract<AiEvent, { type: 'form' }>;
    expect(AiEventSchema.parse(form)).toEqual(form);
    expect(form).toMatchObject({ toolCallId: 'f1', formToken: 'form-token-1' });
    expect(form.layout.shared).toEqual([
      {
        kind: 'machine',
        members: [
          { command: 0, field: 'name' },
          { command: 1, field: 'name' },
        ],
        value: 'web1',
      },
    ]);
    expect(issued).toEqual([{ toolCallId: 'f1', title: 'Add a machine' }]);
    expect(events.some((e) => e.type === 'tool_call' || e.type === 'tool_result')).toBe(false);
    // The turn stopped after the asking step: the model was not called again.
    expect(model.doStreamCalls).toHaveLength(1);
  });

  it('withholds ask_form from a host that mints no form token, so the model is never stopped silent', async () => {
    const events: AiEvent[] = [];
    const model = new MockLanguageModelV4({ doStream: [callStep(ADD_MACHINE, 'f1'), doneStep()] });
    await runAiTurn({
      model,
      tools: buildFormTool(CTX),
      messages: [{ role: 'user', content: 'add a machine' }],
      emit: (event) => events.push(event),
      issueApproval: () => 'token',
    });
    expect(JSON.stringify(model.doStreamCalls[0]?.tools)).not.toContain(ASK_FORM_TOOL);
    expect(events.some((e) => e.type === 'form')).toBe(false);
    // The call met an unknown tool and the model went on to answer.
    expect(model.doStreamCalls).toHaveLength(2);
  });

  it.each([
    ['an unknown pathKey', formOf({ pathKey: 'machine teleport' })],
    ['a non-proxyable command', formOf({ pathKey: 'repo secret set' })],
    ['an undeclared field', formOf({ pathKey: 'machine add', values: { colour: 'blue' } })],
    [
      'a secret prefill',
      formOf({ pathKey: 'machine infra set', values: { 'cf-dns-token': 'S3NTINEL' } }),
    ],
    ['a policy-denied target', formOf({ pathKey: 'repo delete', values: { ref: 'shop' } })],
  ])('streams no form event for %s, and the model reads the refusal', async (_label, input) => {
    const { events, issued, model } = await turn(input);
    expect(events.some((e) => e.type === 'form')).toBe(false);
    expect(issued).toEqual([]);
    // The turn went on: the model read the refusal and answered.
    expect(model.doStreamCalls).toHaveLength(2);
    const second = JSON.stringify(model.doStreamCalls[1]?.prompt);
    expect(second).toContain('refused');
  });
});
