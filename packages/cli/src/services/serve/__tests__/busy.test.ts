/**
 * The dispatch counter and `GET /v1/busy` (agent/plans/PLAN-console-run-index.md D5): the executor
 * counts the dispatches it runs, so the proxy's alarm can hold a container awake for one whose client left.
 * The answer also names the kind of the last work and the cards waiting for a user
 * (agent/plans/PLAN-sma-executor-cost.md Design 1), so the alarm picks the chat tail, the command
 * tail or the card hold.
 */

import type { AiConfig, Profile } from '@rediacc/shared/ai';
import type { AskFormInput } from '@rediacc/shared/ai/form';
import { WK_ANTHROPIC_API_BASE } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-busy-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { APPROVAL_TTL_MS } from '../../ai/approval-time.js';
import { AiApprovalLedger } from '../../ai/approvals.js';
import { AiConversationStore } from '../../ai/autonomy.js';
import { AiFormLedger } from '../../ai/form-ledger.js';
import { clearTurnLedgers } from '../../ai/guards/ledger.js';
import type { ExecuteResult } from '../../executor/types.js';
import { AI_ROUTES, registerAiRoutes } from '../ai-routes.js';
import { AuthError, AuthVerifier } from '../auth.js';
import { type BusyAnswer, createBusyCounter, registerBusyRoute } from '../busy.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import { type SessionPrincipal, SessionStore } from '../sessions.js';
import {
  bootContainerExecutor,
  type ContainerExecutor,
  createFakeConfigStore,
  OPEN_POLICY,
} from './writeback-harness.js';

describe('the busy counter', () => {
  it('counts a dispatch until it settles, success or failure', async () => {
    const busy = createBusyCounter();
    let release: () => void = () => undefined;
    const running = busy.track(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    expect(busy.count()).toBe(1);
    release();
    await running;
    expect(busy.count()).toBe(0);

    await expect(busy.track(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(busy.count()).toBe(0);
  });

  it('names the kind of the work that settled last, a failed turn included', async () => {
    const busy = createBusyCounter();
    // Nothing ran yet: the shorter chat tail applies.
    expect(busy.lastWork()).toBe('chat');
    await busy.track(() => Promise.resolve());
    expect(busy.lastWork()).toBe('command');
    await busy.chatTurn(() => Promise.resolve());
    expect(busy.lastWork()).toBe('chat');
    await busy.track(() => Promise.resolve());
    await expect(busy.chatTurn(() => Promise.reject(new Error('stream cut')))).rejects.toThrow(
      'stream cut'
    );
    expect(busy.lastWork()).toBe('chat');
    // A chat turn is not a dispatch: the proxy already counts its open stream.
    let finish: () => void = () => undefined;
    const turn = busy.chatTurn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    expect(busy.count()).toBe(0);
    finish();
    await turn;
  });

  it('control: a dispatch that settles after a chat turn makes the command the last work', async () => {
    const busy = createBusyCounter();
    let release: () => void = () => undefined;
    const dispatch = busy.track(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    await busy.chatTurn(() => Promise.resolve());
    expect(busy.lastWork()).toBe('chat');
    release();
    await dispatch;
    expect(busy.lastWork()).toBe('command');
  });
});

const ALICE: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'alice',
  userEmail: 'alice@example.com',
  orgRole: 'owner',
};

function clock() {
  let now = 1_000_000;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe('the pending cards', () => {
  const UP = { pathKey: 'repo trim', params: {}, positionals: { ref: 'shop:trial' } };

  it('counts a pending approval until its answer, and drops one past its TTL', async () => {
    const time = clock();
    const ledger = new AiApprovalLedger(time.now);
    expect(ledger.pendingCount()).toBe(0);
    const token = ledger.issue(ALICE, 'conv-1', 'call-1', UP);
    expect(ledger.pendingCount()).toBe(1);
    const verdict = await ledger.submit({
      principal: ALICE,
      conversationId: 'conv-1',
      toolCallId: 'call-1',
      approvalToken: token,
      decision: 'approve',
      command: UP,
      stepUpMethod: null,
      destructive: false,
      grand: false,
    });
    expect(verdict).toEqual({ ok: true });
    expect(ledger.pendingCount()).toBe(0);
    // The approved grant waiting for its run is no card a user still has to answer.
    ledger.issue(ALICE, 'conv-1', 'call-2', UP);
    expect(ledger.pendingCount()).toBe(1);
    time.advance(APPROVAL_TTL_MS);
    expect(ledger.pendingCount()).toBe(0);
  });

  it('counts a pending form until it is redeemed, and drops one past its TTL', () => {
    const time = clock();
    const ledger = new AiFormLedger(time.now);
    const form: AskFormInput = {
      title: 'Set the DNS token',
      commands: [{ pathKey: 'machine infra set', values: { machine: 'm1' } }],
    };
    expect(ledger.pendingCount()).toBe(0);
    const token = ledger.issueForm(ALICE, 'conv-1', 'form-1', form);
    expect(ledger.pendingCount()).toBe(1);
    expect(
      ledger.redeemForm({
        principal: ALICE,
        conversationId: 'conv-1',
        toolCallId: 'form-1',
        formToken: token,
      })
    ).toMatchObject({ ok: true });
    expect(ledger.pendingCount()).toBe(0);
    ledger.issueForm(ALICE, 'conv-1', 'form-2', form);
    time.advance(APPROVAL_TTL_MS);
    expect(ledger.pendingCount()).toBe(0);
  });
});

function storedConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000e1',
    version: 1,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: { machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } }, repositories: {} },
    state: {},
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

describe('GET /v1/busy', () => {
  let executor: ContainerExecutor | undefined;

  afterEach(async () => {
    await executor?.close();
    executor = undefined;
  });

  it('answers the running dispatch count, the last work and the pending cards in the container tier', async () => {
    let release: (result: ExecuteResult) => void = () => undefined;
    let started: () => void = () => undefined;
    const dispatching = new Promise<void>((resolve) => {
      started = resolve;
    });
    const store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
    executor = await bootContainerExecutor(store, {
      execute: () =>
        new Promise<ExecuteResult>((resolve) => {
          release = resolve;
          started();
        }),
    });
    await executor.grantKey();
    const busy = async () =>
      (await (await fetch(`${executor?.baseUrl}${PROXY_ROUTES.busy}`)).json()) as BusyAnswer;

    expect(await busy()).toEqual({ busy: 0, lastWork: 'chat', cardsPending: 0 });
    const command = executor
      .post({
        pathKey: 'repo list',
        params: { machine: 'm1' },
        positionals: {},
      })
      .then((response) => response.text());
    await dispatching;
    expect(await busy()).toEqual({ busy: 1, lastWork: 'chat', cardsPending: 0 });

    release({ success: true, exitCode: 0, durationMs: 1, stdout: '' });
    await command;
    await vi.waitFor(async () =>
      expect(await busy()).toEqual({ busy: 0, lastWork: 'command', cardsPending: 0 })
    );
  });

  it('control: a daemon does not serve it', async () => {
    const app = createServeApp({
      mode: 'daemon',
      auth: new AuthVerifier({
        accountUrl: 'https://account.test',
        executorToken: 'rdt_executor',
        fetchImpl: (() => Promise.resolve(Response.json({}))) as unknown as typeof fetch,
      }),
      sessions: new SessionStore(),
      crypto: serveCrypto,
      loadConfig: () => Promise.reject(new Error('unused')),
      authorize,
      executor: { execute: () => Promise.reject(new Error('unused')) },
    });
    expect((await app.request(PROXY_ROUTES.busy)).status).toBe(404);
  });
});

const OWNER_TOKEN = 'rdt_owner';

const OWNER = {
  active: true,
  scopes: ['proxy:exec'],
  orgId: 'org-1',
  teamId: null,
  createdByUserId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
  tokenId: 'tok-owner',
};

const GRAND_GUID = '11111111-1111-4111-8111-111111111111';
const FORK_GUID = '22222222-2222-4222-8222-222222222222';

const fakeAccount = ((_url: string | URL, init?: RequestInit) => {
  const { token } = JSON.parse(String(init?.body ?? '{}')) as { token: string };
  const known: Record<string, object> = {
    [OWNER_TOKEN]: OWNER,
    rdt_executor: { active: true, scopes: ['audit:write'] },
  };
  return Promise.resolve(Response.json(known[token] ?? { active: false }));
}) as typeof fetch;

const PROFILE: Profile = {
  format: 'anthropic-messages',
  baseURL: WK_ANTHROPIC_API_BASE,
  key: 'sk-test',
  authScheme: 'x-api-key',
  model: 'm',
  capabilities: { tools: true, streaming: true, parallelToolCalls: false, vision: false },
};

const AI: AiConfig = { providers: { main: PROFILE }, default: 'main' };

/** `shop` is a grand repo; `shop:trial` is a fork of it, so `repo trim shop:trial` waits for a click and needs no step-up. */
function chatConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000cd',
    version: 1,
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: {
      machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
      repositories: {
        shop: {
          grand: 'latest',
          placement: { machine: 'm1' },
          tags: {
            latest: { repositoryGuid: GRAND_GUID },
            trial: { repositoryGuid: FORK_GUID, grandGuid: GRAND_GUID, parentGuid: GRAND_GUID },
          },
        },
      },
    },
    state: { repos: { shop: { latest: { networkId: 2816 }, trial: { networkId: 2880 } } } },
    encryption: { mode: 'plaintext' },
    ai: AI,
  };
}

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer P>
    ? P
    : never;

const USAGE = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

function step(parts: StreamPart[], unified: 'stop' | 'tool-calls') {
  return {
    stream: simulateReadableStream({
      chunks: [
        { type: 'stream-start', warnings: [] } as StreamPart,
        ...parts,
        { type: 'finish', usage: USAGE, finishReason: { unified, raw: unified } } as StreamPart,
      ],
    }),
  };
}

const textStep = (text: string) =>
  step(
    [
      { type: 'text-start', id: 't-1' },
      { type: 'text-delta', id: 't-1', delta: text },
      { type: 'text-end', id: 't-1' },
    ],
    'stop'
  );

function toolCallStep(toolName: string, input: Record<string, unknown>, id = 'call-1') {
  const json = JSON.stringify(input);
  return step(
    [
      { type: 'tool-input-start', id, toolName },
      { type: 'tool-input-delta', id, delta: json },
      { type: 'tool-input-end', id },
      { type: 'tool-call', toolCallId: id, toolName, input: json },
    ],
    'tool-calls'
  );
}

/** The AI routes beside the busy route, sharing one counter and the real ledgers, as server.ts wires them. */
function chatApp(model: () => MockLanguageModelV4) {
  const busy = createBusyCounter();
  const approvals = new AiApprovalLedger();
  const forms = new AiFormLedger();
  const deps: ServeDeps = {
    mode: 'container',
    auth: new AuthVerifier({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      fetchImpl: fakeAccount,
    }),
    sessions: new SessionStore(),
    crypto: serveCrypto,
    executor: { execute: () => Promise.reject(new Error('no command runs in these turns')) },
    loadConfig: () => Promise.resolve(chatConfig()),
    authorize,
    audit: () => Promise.resolve(),
  };
  const hono = new Hono();
  registerBusyRoute(hono, { counter: busy, cards: [approvals, forms] });
  registerAiRoutes(
    hono,
    deps,
    {
      authenticate: (header) => {
        const token = header?.replace(/^Bearer\s+/i, '').trim() ?? '';
        if (!token) return Promise.reject(new AuthError('no token', 401));
        return deps.auth.verify(token);
      },
      statusFor: (error) => ({
        status: error instanceof AuthError ? error.status : 500,
        message: error instanceof Error ? error.message : 'failed',
      }),
      requestScopedConfig: (c) => c,
      withRequestConfig: (_c, fn) => fn(),
      configSession: (header) => header?.trim() || undefined,
    },
    { modes: new AiConversationStore(), approvals, forms, chat: { busy, createModel: model } }
  );
  const answer = async () => (await (await hono.request(PROXY_ROUTES.busy)).json()) as BusyAnswer;
  return { hono, busy, answer };
}

const CHAT = {
  conversationId: 'conv-1',
  messages: [{ role: 'user', content: 'bring shop:trial up' }],
};

async function chatTurn(hono: Hono) {
  clearTurnLedgers();
  const response = await hono.request(AI_ROUTES.chat, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${OWNER_TOKEN}` },
    body: JSON.stringify(CHAT),
  });
  expect(response.status).toBe(200);
  return (await response.text())
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { kind: string; ai?: Record<string, unknown> })
    .filter((line) => line.kind === 'ai')
    .map((line) => line.ai as Record<string, unknown>);
}

describe('the busy answer of the chat routes', () => {
  beforeEach(() => {
    clearTurnLedgers();
  });

  it('reports chat as the last work after a chat turn that followed a dispatch', async () => {
    const { hono, busy, answer } = chatApp(
      () => new MockLanguageModelV4({ doStream: [textStep('Hello.')] })
    );
    await busy.track(() => Promise.resolve());
    expect(await answer()).toMatchObject({ lastWork: 'command' });
    await chatTurn(hono);
    expect(await answer()).toEqual({ busy: 0, lastWork: 'chat', cardsPending: 0 });
    // Control: a dispatch after the turn is the last work again.
    await busy.track(() => Promise.resolve());
    expect(await answer()).toMatchObject({ lastWork: 'command' });
  });

  it('counts the approval a turn held until its answer', async () => {
    const { hono, answer } = chatApp(
      () =>
        new MockLanguageModelV4({
          doStream: [toolCallStep('repo_trim', { ref: 'shop:trial' }), textStep('Waiting.')],
        })
    );
    const held = (await chatTurn(hono)).find((e) => e.type === 'approval_required') as
      | { approvalToken: string; toolCallId: string; command: object }
      | undefined;
    expect(held).toBeDefined();
    expect(await answer()).toEqual({ busy: 0, lastWork: 'chat', cardsPending: 1 });
    const approved = await hono.request(AI_ROUTES.approval, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${OWNER_TOKEN}` },
      body: JSON.stringify({
        conversationId: CHAT.conversationId,
        toolCallId: held?.toolCallId,
        approvalToken: held?.approvalToken,
        decision: 'approve',
        command: held?.command,
        stepUpMethod: null,
      }),
    });
    expect(approved.status).toBe(200);
    expect(await answer()).toEqual({ busy: 0, lastWork: 'chat', cardsPending: 0 });
  });
});
