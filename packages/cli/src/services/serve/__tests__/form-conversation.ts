/**
 * A chat as the page has it with a form in it: the real chat, submit and resume routes over a scripted model, with the
 * ledgers of approvals and forms between them.
 */
import type { AiConfig } from '@rediacc/shared/ai';
import { AI_ASK_FORM_TOOL as ASK_FORM } from '@rediacc/shared/ai/form';
import { getCommand } from '@rediacc/shared/cli-contract';
import { WK_ANTHROPIC_API_BASE } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { Hono } from 'hono';
import { AiApprovalLedger } from '../../ai/approvals.js';
import { AiConversationStore } from '../../ai/autonomy.js';
import { AiFormLedger } from '../../ai/form-ledger.js';
import { AI_ROUTES, registerAiRoutes } from '../ai-routes.js';
import { AuthError, AuthVerifier } from '../auth.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { IntentAcks } from '../intent-flush.js';
import { authorize } from '../policy.js';
import { SessionStore } from '../sessions.js';

const OWNER = {
  ...{ active: true, scopes: ['proxy:exec'], orgId: 'org-1', teamId: null },
  ...{ createdByUserId: 'user-owner', userEmail: 'owner@example.com', orgRole: 'owner' },
  tokenId: 'tok-owner',
};
/** The account server's own token: only it can say that a passkey was used. */
const ACCOUNT = { ...OWNER, tokenId: 'tok-leg', scopes: ['proxy:exec', 'proxy:attest'] };
/** The executor's own token, which writes the audit record a command needs before it runs. */
const EXECUTOR = { ...OWNER, tokenId: 'tok-executor', scopes: ['proxy:exec', 'audit:write'] };
export const CONFIG = {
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
export interface Command {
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
export const says = (text: string) =>
  step([
    { type: 'text-start', id: 't' },
    { type: 'text-delta', id: 't', delta: text },
    { type: 'text-end', id: 't' },
    finish('stop'),
  ]);
export const calls = (toolCallId: string, toolName: string, input: unknown) =>
  step([
    { type: 'tool-call', toolCallId, toolName, input: JSON.stringify(input) },
    finish('tool-calls'),
  ]);

/** The config with the model of the test; the same document, so a run that writes to it is seen by the next one. */
const withAi = (config: RdcConfig): RdcConfig => Object.assign(config, { ai: AI });

let conversations = 0;

/** One conversation with a scripted model. */
export function conversation(
  steps: ReturnType<typeof step>[],
  /** The config of each request, as the client seals it anew. */
  loadConfig: () => RdcConfig = () => ({ ...CONFIG }),
  /** `ai: false` is a config in which no assistant is set up, `list: false` a chat that offers no list of changes,
   * `oldPage` one of a page that was open before there were lists. */
  world: { ai?: boolean; list?: boolean; oldPage?: boolean } = {}
) {
  // The stored results of a conversation outlive a test, so each has its own.
  conversations += 1;
  const conversationId = `conv-${conversations}`;
  const model = new MockLanguageModelV4({ doStream: steps });
  const fetchImpl = ((_url: string | URL, init?: RequestInit) => {
    const { token } = JSON.parse(String(init?.body ?? '{}')) as { token?: string };
    const known: Record<string, unknown> = {
      ...{ rdt_owner: OWNER, rdt_account: ACCOUNT, rdt_executor: EXECUTOR },
    };
    return Promise.resolve(Response.json(known[token ?? ''] ?? { active: false }));
  }) as typeof fetch;
  const auth = new AuthVerifier({
    ...{ accountUrl: 'https://account.test', executorToken: 'rdt_executor', fetchImpl },
  });
  const deps = {
    ...{ mode: 'container', auth, authorize, crypto: serveCrypto, sessions: new SessionStore() },
    executor: { execute: () => Promise.reject(new Error('no machine here')) },
    loadConfig: () => Promise.resolve(world.ai === false ? loadConfig() : withAi(loadConfig())),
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
      intentAcks: new IntentAcks(),
    },
    {
      ...{ modes: new AiConversationStore(), approvals: new AiApprovalLedger() },
      ...{
        forms: new AiFormLedger(),
        chat: { createModel: () => model },
        offerList: world.list !== false,
      },
    }
  );
  const post = async (route: string, body: unknown, token = 'rdt_owner') => {
    const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` };
    const init = { method: 'POST', headers, body: JSON.stringify(body) };
    return await (await hono.request(route, init)).text();
  };
  let lastLine: Event = {};
  const messages: { role: string; content: string }[] = [];
  const chat = async (more: object): Promise<Event[]> => {
    const text = await post(AI_ROUTES.chat, {
      ...{ conversationId, messages, ...more },
      ...(world.oldPage ? {} : { knowsLists: true }),
    });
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
  const send = async (
    asked: Event | undefined,
    typed: Values[],
    password?: string,
    /** The account's word for each command that the person confirmed with a passkey. */
    stepUpMethod?: (string | null)[]
  ) => {
    const { formToken, toolCallId, form } = asked as {
      formToken: string;
      toolCallId: string;
      form: { commands: Command[] };
    };
    const commands = form.commands.map(({ pathKey, values = {} }, at) => {
      const own = new Set(getCommand(pathKey)?.positionals.map(({ name }) => name));
      const given = Object.entries({ ...values, ...typed[at] });
      const pick = (isOwn: boolean) =>
        Object.fromEntries(given.filter(([field]) => own.has(field) === isOwn));
      return { pathKey, params: pick(false), positionals: pick(true) };
    });
    const answer = await post(
      AI_ROUTES.form,
      {
        ...{ conversationId, toolCallId, formToken, commands },
        ...(stepUpMethod ? { stepUpMethod } : {}),
        ...(password ? { secrets: [{ command: 0, field: 'password', value: password }] } : {}),
      },
      stepUpMethod ? 'rdt_account' : 'rdt_owner'
    );
    const events = await chat({ resume: { calls: [{ toolCallId, tool: ASK_FORM, input: {} }] } });
    return { answer, events };
  };
  const offered = () => JSON.stringify(model.doStreamCalls.at(-1)?.tools);
  const heardByModel = () => JSON.stringify(model.doStreamCalls.at(-1)?.prompt);
  return { say, send, post, offered, heardByModel, lastLine: () => lastLine };
}

export const formOf = (events: Event[]) => events.find(({ type }) => type === 'form');
export const form = (...commands: Command[]) => ({ title: 'Machine', commands });
