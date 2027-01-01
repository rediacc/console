/**
 * The resume of an answered form card (agent/plans/PLAN-ai-ask-form.md AF3, D5 and D8): the
 * approved commands run in form order with their secrets taken once from their handles, every
 * output, event and error reaches the page and the model scrubbed of each secret (raw, base64,
 * URL-encoded), the model reads one `ask_form` result, a command after the first failure is
 * `not_run`, and a second resume runs nothing. The history reads an answered form back as its
 * `ask_form` call and result, and notes one the conversation wrote past.
 */

import {
  AI_ASK_FORM_TOOL,
  type AiAskedForm,
  AiFormAnswerRecordSchema,
  type AskFormInput,
  formLayoutOf,
} from '@rediacc/shared/ai/form';
import { openAiMessage } from '@rediacc/shared/ai/seal';
import { getCommand } from '@rediacc/shared/cli-contract';
import { MASKED } from '@rediacc/shared/cli-contract/mask';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { randomBytes } from '@rediacc/shared/config-crypto';
import { describe, expect, it } from 'vitest';
import { AiFormLedger } from '../../ai/form-ledger.js';
import { AiTranscripts, createAiRecorder, type TranscriptTurn } from '../../ai/recorder.js';
import type { AiToolResult } from '../../ai/tools.js';
import type { Fenced } from '../../ai/untrusted.js';
import { createRedactor } from '../../redact/redactor.js';
import { messagesOf } from '../ai-chat-history.js';
import {
  AI_FORM_NOT_ANSWERED,
  type FormResumeHost,
  runFormResume,
  runResumedCalls,
  scrubSecrets,
} from '../ai-chat-resume.js';
import { AiFormAnswers } from '../ai-form-answers.js';
import { ChatRequestSchema } from '../ai-request-schemas.js';
import type { SessionPrincipal } from '../sessions.js';

const SENTINEL = 'S3NTINEL-dns/token+value';
const ENCODED = [
  SENTINEL,
  Buffer.from(SENTINEL).toString('base64'),
  Buffer.from(SENTINEL).toString('base64url'),
  encodeURIComponent(SENTINEL),
];

const PRINCIPAL: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-1',
  userEmail: 'u@example.com',
  orgRole: 'owner',
};

const FORM: AskFormInput = {
  title: 'Set up DNS',
  commands: [
    { pathKey: 'machine infra set', values: { machine: 'm1' } },
    { pathKey: 'machine infra set', values: { machine: 'm1', 'base-domain': 'example.com' } },
  ],
};

const MASKED_DNS = {
  pathKey: 'machine infra set',
  params: { 'cf-dns-token': MASKED },
  positionals: { machine: 'm1' },
};
const DOMAIN = {
  pathKey: 'machine infra set',
  params: { 'base-domain': 'example.com' },
  positionals: { machine: 'm1' },
};

const RECORD = AiFormAnswerRecordSchema.parse({
  toolCallId: 'call-1',
  status: 'submitted',
  commands: [
    {
      pathKey: 'machine infra set',
      values: { machine: 'm1' },
      secrets: { 'cf-dns-token': 'provided' },
      edited: ['cf-dns-token'],
    },
    {
      pathKey: 'machine infra set',
      values: { machine: 'm1', 'base-domain': 'example.com' },
      edited: [],
    },
  ],
});

/**
 * Every exit withdraws the first command's grant at its run and again at the final sweep (the
 * withdrawal is idempotent), then the second command's: pinned exactly so an extra grant fails.
 */
const EXIT_REVOKES = [MASKED_DNS, MASKED_DNS, DOMAIN];

/** An answered form whose first command carries the secret and whose run echoes it every way. */
function setup(run: FormResumeHost['run']) {
  const forms = new AiFormLedger();
  const answers = new AiFormAnswers();
  const handle = forms.putSecret(
    {
      principal: PRINCIPAL,
      conversationId: 'conv-1',
      toolCallId: 'call-1',
      command: 0,
      field: 'cf-dns-token',
      argv: MASKED_DNS,
    },
    SENTINEL
  );
  answers.put(PRINCIPAL, 'conv-1', 'call-1', {
    asked: FORM,
    record: RECORD,
    plan: [
      { masked: MASKED_DNS, secrets: [{ field: 'cf-dns-token', handle }] },
      { masked: DOMAIN, secrets: [] },
    ],
  });
  const events: AiEvent[] = [];
  const revoked: unknown[] = [];
  const host: FormResumeHost = {
    principal: PRINCIPAL,
    conversationId: 'conv-1',
    forms,
    answers,
    run,
    revokeGrant: (command) => revoked.push(command),
    emit: (event) => events.push(event),
  };
  return { host, events, revoked };
}

const echoing: FormResumeHost['run'] = (_spec, input, call, options) => {
  // The run gets the filled value, and its page events go out through the scrub.
  expect(input.cf_dns_token).toBe(SENTINEL);
  expect(options.store).toBe(false);
  expect(options.scrub({ line: `event ${SENTINEL}` })).toEqual({
    line: 'event ⟦secret:form/cf-dns-token⟧',
  });
  return Promise.resolve({
    status: 'failed',
    exitCode: 1,
    errorCode: 'CF_AUTH',
    // A stub of the run: its output stands in for one the fence built.
    output: `Cloudflare refused ${ENCODED.join(' and ')} for ${call.toolCallId}` as Fenced,
  } satisfies AiToolResult);
};

describe('runFormResume', () => {
  it('scrubs a secret the command echoes from everything the model and the page read', async () => {
    const { host, events, revoked } = setup(echoing);
    const messages = await runFormResume(
      { toolCallId: 'call-1', tool: AI_ASK_FORM_TOOL, input: {} },
      host
    );
    const seen = JSON.stringify({ messages, events });
    for (const spelling of ENCODED) expect(seen).not.toContain(spelling);
    expect(seen).toContain('Cloudflare refused ⟦secret:form/cf-dns-token⟧');
    // Control: the same text unscrubbed holds every spelling.
    const raw = `Cloudflare refused ${ENCODED.join(' and ')}`;
    for (const spelling of ENCODED) expect(raw).toContain(spelling);
    expect(scrubSecrets(raw, [SENTINEL])).not.toContain(SENTINEL);

    // The model reads one ask_form call and its one result.
    expect(messages).toHaveLength(2);
    const parts = messages[1]?.content as unknown as { output: { value: unknown } }[];
    const result = parts[0]?.output.value as {
      status: string;
      commands: { outcome: string; values: object }[];
    };
    expect(result.status).toBe('submitted');
    expect(result.commands.map((c) => c.outcome)).toEqual(['failed', 'not_run']);
    expect(result.commands[0]?.values).toMatchObject({ 'cf-dns-token': 'provided' });
    // The page saw the run as its own call under a provider-safe id, its line masked.
    expect(events[0]).toMatchObject({
      type: 'tool_call',
      toolCallId: 'call-1_form0',
      commandLine: expect.stringContaining(MASKED),
    });
    // The run's own grant, and the grant of the command the failure stopped, are both withdrawn.
    expect(revoked).toEqual(EXIT_REVOKES);
  });

  it('does not go on past a command whose job still runs, and calls it neither done nor failed', async () => {
    let runs = 0;
    const { host, events } = setup(() => {
      runs += 1;
      return Promise.resolve({
        status: 'running',
        job: { id: 'job-7' },
        note: 'still runs as job job-7',
        output: '' as Fenced,
      } satisfies AiToolResult);
    });
    const messages = await runFormResume(
      { toolCallId: 'call-1', tool: AI_ASK_FORM_TOOL, input: {} },
      host
    );
    expect(runs).toBe(1);
    const read = JSON.stringify(messages);
    expect(read).toMatch(/"outcome":"running","why":"still runs as job job-7"/);
    expect(read).toMatch(/"outcome":"not_run","why":"[^}]*before it still runs"/);
    expect(events).toContainEqual(expect.objectContaining({ ok: false, running: true }));
  });

  it('runs a form once: a second resume runs nothing and says so', async () => {
    let runs = 0;
    const { host } = setup((spec, input, call, options) => {
      runs += 1;
      return echoing(spec, input, call, options);
    });
    await runFormResume({ toolCallId: 'call-1', tool: AI_ASK_FORM_TOOL, input: {} }, host);
    const again = await runFormResume(
      { toolCallId: 'call-1', tool: AI_ASK_FORM_TOOL, input: {} },
      host
    );
    expect(runs).toBe(1);
    expect(JSON.stringify(again)).toContain(AI_FORM_NOT_ANSWERED);
  });

  it('finds no answer for another principal, and runs nothing', async () => {
    const { host } = setup(() => {
      throw new Error('must not run');
    });
    const other = { ...host, principal: { ...PRINCIPAL, userId: 'user-2' } };
    const messages = await runFormResume(
      { toolCallId: 'call-1', tool: AI_ASK_FORM_TOOL, input: {} },
      other
    );
    expect(JSON.stringify(messages)).toContain(AI_FORM_NOT_ANSWERED);
  });

  it('is what the chat resume runs for an ask_form call', async () => {
    const { host } = setup(echoing);
    const messages = await runResumedCalls(
      [{ toolCallId: 'call-1', tool: AI_ASK_FORM_TOOL, input: {} }],
      { tools: {}, emit: () => undefined, formResume: (call) => runFormResume(call, host) }
    );
    expect(messages.map((m) => m.role)).toEqual(['assistant', 'tool']);
    expect(JSON.stringify(messages)).not.toContain(SENTINEL);
  });
});

describe('every exit of a form resume withdraws the grants (review b481489e.1)', () => {
  it('a secret handle that is gone refuses the command, runs nothing and withdraws its grant', async () => {
    let runs = 0;
    const { host, revoked, events } = setup(() => {
      runs += 1;
      return Promise.resolve({
        status: 'ok',
        exitCode: 0,
        output: 'ran' as Fenced,
      } satisfies AiToolResult);
    });
    // The first handle is good; a second one, for another secret field, is not a live handle.
    const answered = host.answers.take(PRINCIPAL, 'conv-1', 'call-1');
    const first = answered?.plan[0];
    if (!answered || !first) throw new Error('no answered form');
    host.answers.put(PRINCIPAL, 'conv-1', 'call-1', {
      ...answered,
      plan: [
        { ...first, secrets: [...first.secrets, { field: 'current', handle: 'not-a-handle' }] },
        ...answered.plan.slice(1),
      ],
    });
    const messages = await runFormResume(
      { toolCallId: 'call-1', tool: AI_ASK_FORM_TOOL, input: {} },
      host
    );
    expect(runs).toBe(0);
    // Neither ran, and the page shows both with the reason.
    expect(events.map(({ type }) => type)).toEqual([
      ...['tool_call', 'tool_result', 'tool_call', 'tool_result'],
    ]);
    expect(JSON.stringify(events[1])).toContain('"status":"refused"');
    expect(JSON.stringify(events[3])).toContain('before it did not run');
    expect(JSON.stringify(messages)).toContain('"outcome":"refused"');
    expect(revoked).toEqual(EXIT_REVOKES);
  });

  it('a run that throws still withdraws its grant', async () => {
    const { host, revoked } = setup(() => Promise.reject(new Error('boom')));
    await runFormResume({ toolCallId: 'call-1', tool: AI_ASK_FORM_TOOL, input: {} }, host);
    expect(revoked).toEqual(EXIT_REVOKES);
  });
});

describe('an answered form in the history', () => {
  const asked: AiAskedForm = {
    toolCallId: 'call-1',
    form: FORM,
    layout: formLayoutOf(FORM, getCommand),
  };

  it('reads back as the ask_form call and one result, the runs folded in and not replayed', () => {
    const body = ChatRequestSchema.parse({
      conversationId: 'conv-1',
      messages: [
        { role: 'user', content: 'set up dns' },
        {
          role: 'assistant',
          content: 'Done.',
          form: asked,
          steps: [
            {
              calls: [
                {
                  toolCallId: 'call-1_form0',
                  toolName: 'machine_infra_set',
                  input: { machine: 'm1', cf_dns_token: MASKED },
                  outcome: 'failed',
                  reason: 'CF_AUTH',
                },
              ],
            },
            { textChars: 5 },
          ],
        },
        { role: 'user', content: 'why?' },
      ],
    });
    const messages = messagesOf(body, createRedactor());
    const calls = messages.flatMap((m) =>
      Array.isArray(m.content) ? m.content.filter((p) => p.type === 'tool-call') : []
    );
    expect(calls.map((c) => (c as { toolName: string }).toolName)).toEqual([AI_ASK_FORM_TOOL]);
    const text = JSON.stringify(messages);
    expect(text).toContain('"outcome":"failed"');
    expect(text).toContain('"outcome":"not_run"');
    expect(text).not.toContain('call-1_form0');
  });

  it('notes a form the conversation wrote past', () => {
    const body = ChatRequestSchema.parse({
      conversationId: 'conv-1',
      messages: [
        { role: 'user', content: 'set up dns' },
        { role: 'assistant', content: 'Here is the form.', form: asked },
        { role: 'user', content: 'never mind' },
      ],
    });
    expect(JSON.stringify(messagesOf(body, createRedactor()))).toContain(
      'Put a form to the user with ask_form'
    );
  });

  it('refuses a form on a user message and an answer on a reply', () => {
    const base = { conversationId: 'conv-1' };
    expect(
      ChatRequestSchema.safeParse({
        ...base,
        messages: [{ role: 'user', content: 'x', form: asked }],
      }).success
    ).toBe(false);
    expect(
      ChatRequestSchema.safeParse({
        ...base,
        messages: [
          { role: 'assistant', content: 'x', formAnswer: RECORD },
          { role: 'user', content: 'y' },
        ],
      }).success
    ).toBe(false);
  });

  it('reads a user message answer record as the result, with the user values', () => {
    const body = ChatRequestSchema.parse({
      conversationId: 'conv-1',
      messages: [
        { role: 'user', content: 'set up dns' },
        { role: 'assistant', content: 'Here is the form.', form: asked },
        { role: 'user', content: '', formAnswer: RECORD },
      ],
    });
    const text = JSON.stringify(messagesOf(body, createRedactor()));
    expect(text).toContain('"provided"');
    expect(text).not.toContain('Put a form to the user');
  });
});

describe('the recorder keeps a form card', () => {
  const CEK = randomBytes(32);
  const asked: AiAskedForm = {
    toolCallId: 'call-1',
    form: FORM,
    layout: formLayoutOf(FORM, getCommand),
  };
  const CTX = { orgId: 'org-1', userId: 'user-1', conversationId: 'conv-1', cekGeneration: 2 };

  function recording() {
    const posted: { messageId: string; parentId: string | null; seq: number; body: string }[] = [];
    const fetchImpl = ((_url: string | URL, init?: RequestInit) => {
      posted.push(JSON.parse(init?.body as string));
      return Promise.resolve(Response.json({ ok: true }));
    }) as typeof fetch;
    const transcripts = new AiTranscripts(
      createAiRecorder({ accountUrl: 'https://account.test', executorToken: 'rdt_x', fetchImpl })
    );
    const turn = (messages: TranscriptTurn['messages']): TranscriptTurn => ({
      // The recorder posts on behalf of the session's token.
      principal: { ...PRINCIPAL, tokenId: 'tok-1' },
      conversationId: 'conv-1',
      messages,
      key: { cekGeneration: 2, key: () => Promise.resolve(CEK) },
    });
    const open = (at: number) => {
      const sent = posted[at];
      return openAiMessage(
        CEK,
        CTX,
        {
          messageId: sent?.messageId as string,
          parentId: sent?.parentId ?? null,
          seq: sent?.seq ?? 0,
        },
        sent?.body as string
      );
    };
    return { posted, transcripts, turn, open };
  }

  it('stores a reply that only asked a form with its form, so a reload reads it', async () => {
    const { posted, transcripts, turn, open } = recording();
    const opening = turn([{ role: 'user', content: 'set up dns' }]);
    await transcripts.opening(opening);
    await transcripts.reply(opening, '', 'model-a', { form: asked });
    expect(posted).toHaveLength(2);
    expect(await open(1)).toEqual({ role: 'assistant', text: '', model: 'model-a', form: asked });
  });

  it('seals a user message with its form answer record, never a secret value', async () => {
    const { posted, transcripts, turn, open } = recording();
    await transcripts.opening(
      turn([
        { role: 'user', content: 'set up dns' },
        { role: 'assistant', content: 'Here is the form.', form: asked },
        { role: 'user', content: 'submitted', formAnswer: RECORD },
      ])
    );
    expect(posted).toHaveLength(3);
    expect(await open(1)).toMatchObject({ role: 'assistant', form: asked });
    expect(await open(2)).toEqual({ role: 'user', text: 'submitted', formAnswer: RECORD });
  });

  it('drops a secret value a caller left in a form answer before it seals', async () => {
    const { transcripts, turn, open } = recording();
    const leaking = {
      ...RECORD,
      commands: [
        {
          pathKey: 'machine infra set',
          values: { machine: 'm1', 'cf-dns-token': SENTINEL },
          edited: [],
        },
      ],
    } as typeof RECORD;
    await transcripts.opening(
      turn([
        { role: 'user', content: 'set up dns' },
        { role: 'assistant', content: 'Here is the form.', form: asked },
        { role: 'user', content: 'submitted', formAnswer: leaking },
      ])
    );
    const sealed = JSON.stringify(await open(2));
    for (const spelling of ENCODED) expect(sealed).not.toContain(spelling);
    expect(await open(2)).toMatchObject({
      formAnswer: {
        commands: [{ values: { machine: 'm1' }, secrets: { 'cf-dns-token': 'provided' } }],
      },
    });
  });

  it('control: a text-less reply with no form, no question and no run records nothing', async () => {
    const { posted, transcripts, turn } = recording();
    const opening = turn([{ role: 'user', content: 'set up dns' }]);
    await transcripts.opening(opening);
    await transcripts.reply(opening, '', 'model-a', {});
    expect(posted).toHaveLength(1);
  });
});
