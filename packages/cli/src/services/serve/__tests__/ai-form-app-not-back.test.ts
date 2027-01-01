/** An answered form whose `server install` ends with an app that is not back: the form stops there, and its answer names the app and the command that looks at the machine. */

import { AI_ASK_FORM_TOOL, AiFormAnswerRecordSchema } from '@rediacc/shared/ai/form';
import { describe, expect, it } from 'vitest';
import { AiFormLedger } from '../../ai/form-ledger.js';
import type { AiToolResult } from '../../ai/tools.js';
import type { Fenced } from '../../ai/untrusted.js';
import { APP_NOT_BACK } from '../../renet/converge-ending.js';
import { type FormResumeHost, runFormResume } from '../ai-chat-resume.js';
import { AiFormAnswers } from '../ai-form-answers.js';
import type { SessionPrincipal } from '../sessions.js';

const PRINCIPAL: SessionPrincipal = {
  ...{ orgId: 'org-1', teamId: null, userId: 'user-1' },
  ...{ userEmail: 'u@example.com', orgRole: 'owner' },
};
const INSTALL = { pathKey: 'server install', params: {}, positionals: { machine: 'm1' } };
const AFTER = { pathKey: 'repo up', params: {}, positionals: { ref: 'shop@m1' } };

describe('a form with server install', () => {
  it('stops there, and tells the assistant the app and the command that looks at the machine', async () => {
    const answers = new AiFormAnswers();
    const commands: { pathKey: string; values: Record<string, string> }[] = [
      { pathKey: 'server install', values: { machine: 'm1' } },
      { pathKey: 'repo up', values: { ref: 'shop@m1' } },
    ];
    answers.put(PRINCIPAL, 'conv-1', 'call-1', {
      asked: { title: 'Install the server', commands },
      record: AiFormAnswerRecordSchema.parse({
        toolCallId: 'call-1',
        status: 'submitted',
        commands: commands.map((command) => ({ ...command, edited: [] })),
      }),
      plan: [
        { masked: INSTALL, secrets: [] },
        { masked: AFTER, secrets: [] },
      ],
    });
    const message = "The account server is running. The app 'shop' does not run now.";
    const next = { summary: 's', options: [{ description: 'Look', run: 'rdc machine health m1' }] };
    const envelope = { success: false, errors: [{ code: APP_NOT_BACK, message, next }] };
    const ran: string[] = [];
    const host: FormResumeHost = {
      principal: PRINCIPAL,
      conversationId: 'conv-1',
      forms: new AiFormLedger(),
      answers,
      run: (spec) => {
        ran.push(spec.name);
        return Promise.resolve({
          ...{ status: 'failed', exitCode: 1, errorCode: APP_NOT_BACK },
          output: JSON.stringify(envelope) as Fenced,
        } as AiToolResult);
      },
      revokeGrant: () => undefined,
      emit: () => undefined,
    };
    const messages = await runFormResume(
      { toolCallId: 'call-1', tool: AI_ASK_FORM_TOOL, input: {} },
      host
    );
    expect(ran).toHaveLength(1);
    const parts = messages[1]?.content as unknown as { output: { value: unknown } }[];
    const result = parts[0]?.output.value as { commands: { outcome: string }[] };
    expect(result.commands.map(({ outcome }) => outcome)).toEqual(['failed', 'not_run']);
    const read = JSON.stringify(result);
    expect(read).toContain("The app 'shop' does not run now.");
    expect(read).toContain('rdc machine health m1');
  });
});
