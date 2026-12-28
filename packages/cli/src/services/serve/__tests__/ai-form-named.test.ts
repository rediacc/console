/**
 * What a person submitted in a form is what they said (operator report 2026-12-28): a machine whose name stands in the form
 * they sent is named, for its own commands and for the rest of the conversation where they typed it themselves. Driven
 * through the real chat, submit and resume routes with a scripted model.
 */

import type { AiConfig } from '@rediacc/shared/ai';
import { AI_ASK_FORM_TOOL as ASK_FORM } from '@rediacc/shared/ai/form';
import { WK_ANTHROPIC_API_BASE } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { AiApprovalLedger } from '../../ai/approvals.js';
import { AiConversationStore } from '../../ai/autonomy.js';
import { AiFormLedger } from '../../ai/form-ledger.js';
import { AI_ROUTES, registerAiRoutes } from '../ai-routes.js';
import { AuthError, AuthVerifier } from '../auth.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { SessionStore } from '../sessions.js';

const OWNER = {
  ...{ active: true, scopes: ['proxy:exec'], orgId: 'org-1', teamId: null },
  ...{ createdByUserId: 'user-owner', userEmail: 'owner@example.com', orgRole: 'owner' },
  tokenId: 'tok-owner',
};
const CONFIG = {
  ...{ schemaVersion: 3, id: '00000000-0000-4000-8000-0000000000cc', version: 1 },
  credentials: { ssh: { privateKey: 'KEY' } },
  resources: {
    machines: {
      prod: { ip: '10.1.1.1', user: 'root', port: 22 },
      other: { ip: '10.1.1.2', user: 'root', port: 22 },
    },
  },
  ...{ state: {}, encryption: { mode: 'plaintext' } },
  policy: { version: 1, defaults: { commands: { allow: ['*'] } } },
} as unknown as RdcConfig;
const AI: AiConfig = {
  providers: {
    main: {
      ...{ format: 'anthropic-messages', baseURL: WK_ANTHROPIC_API_BASE, key: 'sk-test' },
      ...{ authScheme: 'x-api-key', model: 'm' },
      capabilities: { tools: true, streaming: true, parallelToolCalls: false, vision: false },
    },
  },
  default: 'main',
};
const USAGE = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

type Values = Record<string, string>;
interface Command {
  pathKey: string;
  values?: Values;
}
type Event = Record<string, unknown>;

const finish = (unified: 'stop' | 'tool-calls') => ({
  type: 'finish',
  ...{ usage: USAGE, finishReason: { unified, raw: unified } },
});
const step = (parts: unknown[]) => ({
  stream: simulateReadableStream({
    chunks: [{ type: 'stream-start', warnings: [] }, ...parts] as never[],
  }),
});
const says = (text: string) =>
  step([
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: text },
    { type: 'text-end', id: 't' },
    finish('stop'),
  ]);
const calls = (toolCallId: string, toolName: string, input: unknown) =>
  step([
    { type: 'tool-call', toolCallId, toolName, input: JSON.stringify(input) },
    finish('tool-calls'),
  ]);

/** One conversation with a scripted model. */
function conversation(steps: ReturnType<typeof step>[]) {
  const model = new MockLanguageModelV4({ doStream: steps });
  const fetchImpl = ((_url: string | URL, init?: RequestInit) => {
    const { token } = JSON.parse(String(init?.body ?? '{}')) as { token?: string };
    return Promise.resolve(Response.json(token === 'rdt_owner' ? OWNER : { active: false }));
  }) as typeof fetch;
  const auth = new AuthVerifier({
    ...{ accountUrl: 'https://account.test', executorToken: 'rdt_executor', fetchImpl },
  });
  const deps = {
    ...{ mode: 'container', auth, authorize, crypto: serveCrypto, sessions: new SessionStore() },
    executor: { execute: () => Promise.reject(new Error('no machine here')) },
    loadConfig: () => Promise.resolve({ ...CONFIG, ai: AI }),
    audit: () => Promise.resolve(),
  } as unknown as ServeDeps;
  const hono = new Hono();
  registerAiRoutes(
    hono,
    deps,
    {
      authenticate: (header) => auth.verify(header?.replace(/^Bearer\s+/i, '') ?? ''),
      statusFor: (error) => ({
        status: error instanceof AuthError ? error.status : 500,
        message: String(error),
      }),
      requestScopedConfig: (c) => c,
      withRequestConfig: (_c, fn) => fn(),
      configSession: (header) => header?.trim() || undefined,
    },
    {
      ...{ modes: new AiConversationStore(), approvals: new AiApprovalLedger() },
      ...{ forms: new AiFormLedger(), chat: { createModel: () => model } },
    }
  );
  const post = async (route: string, body: unknown) => {
    const headers = { 'content-type': 'application/json', authorization: 'Bearer rdt_owner' };
    const init = { method: 'POST', headers, body: JSON.stringify(body) };
    return await (await hono.request(route, init)).text();
  };
  let lastLine: Event = {};
  const messages: { role: string; content: string }[] = [];
  const chat = async (more: object): Promise<Event[]> => {
    const text = await post(AI_ROUTES.chat, { conversationId: 'conv-1', messages, ...more });
    const lines = text.split('\n').filter(Boolean);
    lastLine = JSON.parse(lines.at(-1) ?? '{}') as Event;
    return lines.map((line) => (JSON.parse(line) as { ai?: Event }).ai ?? {});
  };
  const say = (content: string) => {
    if (messages.length > 0) messages.push({ role: 'assistant', content: 'Yes.' });
    messages.push({ role: 'user', content });
    return chat({});
  };
  /** The person sends the card `asked` with `typed` values over the ones that stand there, by command. */
  const send = async (asked: Event | undefined, typed: Values[], password?: string) => {
    const { formToken, toolCallId, form } = asked as {
      formToken: string;
      toolCallId: string;
      form: { commands: Command[] };
    };
    const commands = form.commands.map(({ pathKey, values = {} }, at) => {
      const { name, ...params } = { ...values, ...typed[at] };
      return { pathKey, params, positionals: name ? { name } : {} };
    });
    const answer = await post(AI_ROUTES.form, {
      ...{ conversationId: 'conv-1', toolCallId, formToken, commands },
      ...(password ? { secrets: [{ command: 0, field: 'password', value: password }] } : {}),
    });
    const events = await chat({ resume: { calls: [{ toolCallId, tool: ASK_FORM, input: {} }] } });
    return { answer, events };
  };
  const heardByModel = () => JSON.stringify(model.doStreamCalls.at(-1)?.prompt);
  return { say, send, heardByModel, lastLine: () => lastLine };
}

const formOf = (events: Event[]) => events.find(({ type }) => type === 'form');
const form = (...commands: Command[]) => ({ title: 'Machine', commands });
const NOT_NAMED = /has not named|AI_TARGET_NOT_NAMED/;

describe('a target in a form that a person sent', () => {
  it('is named when they typed it there, for a new machine that no config holds', async () => {
    const talk = conversation([
      calls('c1', ASK_FORM, form({ pathKey: 'machine add' })),
      says('Done.'),
    ]);
    const card = formOf(await talk.say('let us add a new machine'));
    const typed = { name: 'linode-interim', ip: '10.9.9.9', user: 'root' };
    const { answer, events } = await talk.send(card, [typed]);
    expect(answer).toContain('"approved"');
    expect(events.some(({ type }) => type === 'question')).toBe(false);
    expect(JSON.stringify(events) + talk.heardByModel()).not.toMatch(NOT_NAMED);
  });

  it('is named when they typed it there, for a machine that the config holds', async () => {
    const talk = conversation([
      calls('c1', ASK_FORM, form({ pathKey: 'machine setup' })),
      says('Done.'),
      calls('c2', 'machine_setup', { name: 'prod' }),
      says('Asked.'),
    ]);
    const card = formOf(await talk.say('set up a server'));
    const { answer, events } = await talk.send(card, [{ name: 'prod' }]);
    expect(answer).toContain('"approved"');
    expect(JSON.stringify(events) + talk.heardByModel()).not.toMatch(NOT_NAMED);
    // They said it, so it holds for what comes after the form too.
    const later = await talk.say('and once more');
    expect(JSON.stringify(later)).not.toMatch(NOT_NAMED);
  });

  it('is named for that form alone when the assistant wrote it and nobody changed it', async () => {
    const talk = conversation([
      calls('c1', ASK_FORM, form({ pathKey: 'machine setup', values: { name: 'prod' } })),
      says('Done.'),
      calls('c2', 'machine_setup', { name: 'prod' }),
      says('Asked.'),
    ]);
    const card = formOf(await talk.say('set up a server'));
    const { answer, events } = await talk.send(card, [{}]);
    expect(answer).toContain('"approved"');
    expect(JSON.stringify(events) + talk.heardByModel()).not.toMatch(NOT_NAMED);
    const later = await talk.say('and once more');
    expect(JSON.stringify(later)).toMatch(NOT_NAMED);
  });
});

describe('a form of which nothing ran', () => {
  it('comes back with what the person typed, and no secret in it', async () => {
    const again = form({ pathKey: 'machine add' });
    const talk = conversation([
      calls('c1', ASK_FORM, again),
      says('It was refused.'),
      calls('c2', ASK_FORM, again),
    ]);
    const card = formOf(await talk.say('let us add a new machine'));
    // A login with a password takes the passkey, so without one the command is refused before anything runs.
    const typed = { name: 'linode-interim', ip: '10.9.9.9', user: 'admin' };
    const password = `pw-${'x'.repeat(12)}-typed`;
    const { answer } = await talk.send(card, [typed], password);
    expect(answer).toContain('"refused"');
    const events = await talk.say('try again');
    const second = formOf(events) as { form: { commands: Command[] } };
    expect(second.form.commands[0].values).toEqual(typed);
    // The password stays with the person: it is in no event, and the model never read it.
    expect(JSON.stringify(events) + talk.heardByModel()).not.toContain(password);
  });

  it('gives nothing to another command', async () => {
    const talk = conversation([
      calls('c1', ASK_FORM, form({ pathKey: 'machine add' })),
      says('It was refused.'),
      calls('c2', ASK_FORM, form({ pathKey: 'machine setup' })),
    ]);
    const card = formOf(await talk.say('let us add a new machine'));
    await talk.send(card, [{ name: 'linode-interim', ip: '10.9.9.9', user: 'admin' }], 'pw-typed');
    const second = formOf(await talk.say('set one up')) as { form: { commands: Command[] } };
    expect(second.form.commands[0].values ?? {}).toEqual({});
  });
});

describe('a form of which the first command cannot run', () => {
  const ADD = { pathKey: 'machine add', values: { name: 'prod' } };
  const SCAN = { pathKey: 'machine scan-keys', values: { name: 'prod' } };

  it('tries nothing after it, and says of each command why it did not run', async () => {
    const asked = form(ADD, SCAN);
    const talk = conversation([calls('f1', ASK_FORM, asked), says('Two fields are empty.')]);
    const said = await talk.say('set up prod');
    const { events } = await talk.send(formOf(said), []);
    const results = events.filter(({ type }) => type === 'tool_result');
    expect(results.map(({ toolCallId }) => toolCallId)).toEqual(['f1_form0', 'f1_form1']);
    expect(JSON.stringify(results[0])).toContain('needs ip, user to run');
    expect(JSON.stringify(results[1])).toContain('machine add');
    expect(JSON.stringify(results[1])).toContain('before it did not run');
    const heard = talk.heardByModel();
    expect(heard).toContain('needs ip, user to run');
    expect(heard).not.toContain('There is no machine');
  });
});

describe('the note that nothing was verified', () => {
  const NOTE = 'unverified-facts';
  const SAID = 'The machine prod is not running yet.';
  const asked = form({ pathKey: 'machine add', values: { name: 'prod' } });

  it('does not stand under an answer to a form, which repeats what the form said', async () => {
    const talk = conversation([calls('f1', ASK_FORM, asked), says(SAID)]);
    const { events } = await talk.send(formOf(await talk.say('set up prod')), []);
    expect(JSON.stringify(events)).toContain(SAID);
    expect(JSON.stringify(events)).not.toContain(NOTE);
  });

  it('control: stands under the same words where no form and no command came before', async () => {
    const talk = conversation([says(SAID)]);
    expect(JSON.stringify(await talk.say('how is prod?'))).toContain(NOTE);
  });
});

it('ends a turn with the times of its stations, a model call each time it is made', async () => {
  const asked = form({ pathKey: 'machine add', values: { name: 'prod' } });
  const talk = conversation([calls('f1', ASK_FORM, asked), says('Good.')]);
  await talk.send(formOf(await talk.say('set up prod')), []);
  const { kind, stations } = talk.lastLine() as { kind: string; stations: [string, number][] };
  expect(kind).toBe('stations');
  expect(stations.map(([name]) => name)).toEqual([
    ...['received', 'opened', 'signed_in', 'config_read', 'session_ready', 'turn_begins'],
    ...['call_sent', 'call_answered', 'model_done', 'stored'],
  ]);
  const times = stations.map(([, at]) => at);
  expect(times).toEqual([...times].sort((a, b) => a - b));
});
