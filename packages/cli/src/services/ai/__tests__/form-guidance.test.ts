/**
 * AF7 of agent/plans/PLAN-ai-ask-form.md (D9): the system prompt tells the model to put a setup to the
 * user as one form, and a scripted turn for "add a machine named web1 at 10.0.0.5" opens that form.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { ASK_FORM_DESCRIPTION, ASK_FORM_RULE } from '../form-guidance.js';
import { ASK_FORM_TOOL, buildFormTool } from '../form-tool.js';
import { runAiTurn, SYSTEM_PROMPT } from '../loop.js';
import { ASK_USER_RULE } from '../ui-tools.js';

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer P>
    ? P
    : never;

const USAGE = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

const step = (parts: StreamPart[]) => ({
  stream: simulateReadableStream({
    chunks: [{ type: 'stream-start', warnings: [] } as StreamPart, ...parts],
  }),
});

const OWNER: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

const CONFIG = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000cc',
  version: 1,
  resources: { machines: {}, repositories: {} },
  encryption: { mode: 'plaintext' },
  policy: { version: 1, defaults: { commands: { allow: ['*'] }, allowGrandRepos: true } },
} as RdcConfig;

describe('the ask_form guidance (D9)', () => {
  it('the system prompt carries the rule, and ask_user keeps to choices between options', () => {
    expect(SYSTEM_PROMPT).toContain(ASK_FORM_RULE);
    // A form alone left a beginner with fields and no word on them (bench eu, 2026-12-28).
    expect(ASK_FORM_DESCRIPTION).toMatch(/^First write the user one or two sentences/);
    expect(ASK_FORM_DESCRIPTION).toMatch(/no `machine scan-keys` goes with it/);
    expect(ASK_FORM_RULE).toContain('ask_form');
    expect(ASK_FORM_RULE).toMatch(/never ask for a password/i);
    expect(ASK_USER_RULE).toContain('between options');
    expect(ASK_USER_RULE).not.toContain('ask_form');
  });

  it('the tool description is the one the tool offers', () => {
    const offered = buildFormTool({ principal: OWNER, config: CONFIG })[ASK_FORM_TOOL];
    expect(offered?.description).toBe(ASK_FORM_DESCRIPTION);
  });

  it('a scripted "add a machine named web1 at 10.0.0.5" opens ask_form with machine add prefilled, not ask_user', async () => {
    const input = {
      title: 'Add a machine',
      commands: [{ pathKey: 'machine add', values: { name: 'web1', ip: '10.0.0.5' } }],
    };
    const model = new MockLanguageModelV4({
      // The model opens the form only when the system prompt tells it to; without the rule it answers in text.
      doStream: async (options) =>
        JSON.stringify(options.prompt).includes(ASK_FORM_RULE)
          ? step([
              {
                type: 'tool-call',
                toolCallId: 'f1',
                toolName: ASK_FORM_TOOL,
                input: JSON.stringify(input),
              },
              {
                type: 'finish',
                usage: USAGE,
                finishReason: { unified: 'tool-calls', raw: 'tool_use' },
              },
            ])
          : step([
              { type: 'text-start', id: 't' },
              { type: 'text-delta', id: 't', delta: 'Which name and address?' },
              { type: 'text-end', id: 't' },
              { type: 'finish', usage: USAGE, finishReason: { unified: 'stop', raw: 'end_turn' } },
            ]),
    });
    const events: { type: string; [key: string]: unknown }[] = [];
    await runAiTurn({
      model,
      tools: buildFormTool({ principal: OWNER, config: CONFIG }),
      messages: [{ role: 'user', content: 'add a machine named web1 at 10.0.0.5' }],
      emit: (event) => events.push(event as never),
      issueApproval: () => 'token',
      issueForm: () => 'form-token',
    });
    expect(JSON.stringify(model.doStreamCalls[0]?.prompt)).toContain(ASK_FORM_RULE);
    const form = events.find((event) => event.type === 'form');
    expect(JSON.stringify(form)).toContain('machine add');
    expect(JSON.stringify(form)).toContain('web1');
    expect(JSON.stringify(form)).toContain('10.0.0.5');
    expect(events.some((event) => event.type === 'question')).toBe(false);
  });
});
