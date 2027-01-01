/**
 * The executor's AI mode and approval routes (AI5 of agent/plans/PLAN-console-ai-assistant.md).
 *
 * The mode route refuses a mode the policy disabled (D6). The approval route resolves the target
 * itself and refuses an approval of a destructive command or a grand-repo target that arrives
 * without the step-up method the account must have checked (C12, C13), whatever the browser said
 * about `grand`; the single-use token goes to the loop's approval ledger, whose refusal passes
 * through. The real contract, policy code and repo resolver run; the account server is faked.
 */

import { planHash, type StepKey } from '@rediacc/shared/advisory';
import type { AiConfig, Profile } from '@rediacc/shared/ai';
import { AiEventSchema } from '@rediacc/shared/cli-contract/wire';
import { type RunSlice, runSliceStepKey } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { APICallError, simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-ai-routes-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import {
  WK_ANTHROPIC_API_BASE,
  WK_OPENAI_API_BASE,
} from '@rediacc/shared/config/well-known.generated';
import {
  AI_APPROVAL_ANSWERED,
  AI_APPROVAL_COMMAND_MISMATCH,
  AI_APPROVAL_UNKNOWN,
  AiApprovalLedger,
  type AiApprovals,
} from '../../ai/approvals.js';
import { AiConversationStore } from '../../ai/autonomy.js';
import { FixQuestionCards } from '../../ai/fix-question-cards.js';
import { clearTurnLedgers } from '../../ai/guards/ledger.js';
import { DEFAULT_MAX_OUTPUT_TOKENS, MAX_TOOL_STEPS, STEP_LIMIT_REASON } from '../../ai/loop.js';
import { createProviderModel, type ProviderModelOptions } from '../../ai/provider.js';
import { AiTranscripts, createAiRecorder } from '../../ai/recorder.js';
import { outputService } from '../../core/output.js';
import { JOB_ATTACH_WINDOW_MS } from '../../jobs/attach.js';
import {
  type AgentGrantHandle,
  AgentSessionRefused,
  AgentSessionUnavailable,
} from '../agent-grant-session.js';
import { AI_APPROVAL_NAME_REQUIRED, AI_APPROVAL_STEPUP_REQUIRED } from '../ai-approval.js';
import { AI_ALLOWANCE_UNKNOWN } from '../ai-approval-routes.js';
import { AI_APPROVAL_SPENT } from '../ai-chat-resume.js';
import { AI_GRANT_UNAVAILABLE } from '../ai-chat-tools.js';
import { SessionRedactor } from '../ai-redactor.js';
import { ACCOUNT_ATTESTED_FIELDS, AI_FIELD_NOT_ATTESTED } from '../ai-request-schemas.js';
import {
  AI_MODE_DISABLED,
  AI_PROFILE_UNRESOLVED,
  AI_ROUTES,
  type AiApprovalSubmit,
  type AiApprovalVerdict,
  type AiChatDeps,
  type AiChatRecording,
  type AiMode,
  registerAiRoutes,
} from '../ai-routes.js';
import { UNRECORDED_CARD_ID } from '../ai-turn-record.js';
import { AuthError, AuthVerifier } from '../auth.js';
import { CommandRejected } from '../command-dispatch.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import type { JobRouteHelpers } from '../job-routes.js';
import { authorize } from '../policy.js';
import { setSealedContext } from '../sealed-channel.js';
import { SessionStore } from '../sessions.js';
import { StartedJobs } from '../started-jobs.js';

/** Waits for what runs beside the test. On a busy machine a second is not enough. */
const soon = <T>(look: () => T | Promise<T>) => vi.waitFor(look, { timeout: 20_000 });

const OWNER_TOKEN = 'rdt_owner';
/** The account server's own executor leg token: it carries `proxy:attest`. */
const LEG_TOKEN = 'rdt_leg';
const GRAND_GUID = '11111111-1111-4111-8111-111111111111';
const FORK_GUID = '22222222-2222-4222-8222-222222222222';
const OTHER_FORK_GUID = '33333333-3333-4333-8333-333333333333';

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

/** `shop` is a grand repo (tag latest); `shop:trial` is a fork of it. */
function fleetConfig(policy?: PolicyDocument | null): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-4000-8000-0000000000cc',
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
            trial: {
              repositoryGuid: FORK_GUID,
              grandGuid: GRAND_GUID,
              parentGuid: GRAND_GUID,
            },
            other: {
              repositoryGuid: OTHER_FORK_GUID,
              grandGuid: GRAND_GUID,
              parentGuid: GRAND_GUID,
            },
          },
        },
      },
    },
    state: {
      repos: {
        shop: {
          latest: { networkId: 2816 },
          trial: { networkId: 2880 },
          other: { networkId: 2944 },
        },
      },
    },
    encryption: { mode: 'plaintext' },
    ...(policy ? { policy } : {}),
  };
}

/** The executor's own token may write audit records, so a dispatched mutation records its start. */
const EXECUTOR_SELF = { active: true, scopes: ['audit:write'] };

const fakeAccount = ((_url: string | URL, init?: RequestInit) => {
  const { token } = JSON.parse(String(init?.body ?? '{}')) as { token: string };
  const known: Record<string, object> = {
    [OWNER_TOKEN]: OWNER,
    [LEG_TOKEN]: {
      ...OWNER,
      scopes: ['proxy:exec', 'proxy:attest'],
      tokenId: 'tok-leg',
    },
    rdt_executor: EXECUTOR_SELF,
  };
  return Promise.resolve(Response.json(known[token] ?? { active: false }));
}) as typeof fetch;

/** The status mapping server.ts lends, reduced to the errors these routes can meet. */
function statusFor(error: unknown) {
  if (error instanceof AuthError) return { status: error.status, message: error.message };
  if (error instanceof CommandRejected) return { status: 400 as const, message: error.message };
  return {
    status: 500 as const,
    message: error instanceof Error ? error.message : 'failed',
  };
}

let modes: { conversationId: string; mode: AiMode }[];
let submitted: AiApprovalSubmit[];
let verdict: AiApprovalVerdict;

interface AppOptions {
  chat?: AiChatDeps;
  authorize?: ServeDeps['authorize'];
  agentGrants?: ServeDeps['agentGrants'];
  /** A real ledger and store, for the token flow end to end; the recording fakes when absent. */
  approvals?: AiApprovals;
  modes?: AiConversationStore;
  executor?: ServeDeps['executor'];
  audit?: ServeDeps['audit'];
  /** A store holding the executor sessions a request's X-Config-Session may name. */
  sessions?: SessionStore;
  runIndex?: ServeDeps['runIndex'];
  followJob?: JobRouteHelpers['followJob'];
}

function app(config: RdcConfig, options: AppOptions = {}): Hono {
  const deps: ServeDeps = {
    mode: 'container',
    auth: new AuthVerifier({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      fetchImpl: fakeAccount,
    }),
    sessions: options.sessions ?? new SessionStore(),
    crypto: serveCrypto,
    executor: options.executor ?? {
      execute: () => Promise.reject(new Error('the approval route runs nothing')),
    },
    loadConfig: () => Promise.resolve(config),
    authorize: options.authorize ?? authorize,
    ...(options.agentGrants ? { agentGrants: options.agentGrants } : {}),
    ...(options.audit ? { audit: options.audit } : {}),
    ...(options.runIndex ? { runIndex: options.runIndex } : {}),
  };
  const hono = new Hono();
  registerAiRoutes(
    hono,
    deps,
    {
      authenticate: (header) => {
        const token = header?.replace(/^Bearer\s+/i, '').trim() ?? '';
        if (!token) return Promise.reject(new AuthError('no token', 401));
        return deps.auth.verify(token);
      },
      statusFor,
      requestScopedConfig: (c) => c,
      withRequestConfig: (_c, fn) => fn(),
      configSession: (header) => header?.trim() || undefined,
      ...(options.followJob ? { followJob: options.followJob } : {}),
    },
    {
      modes: options.modes ?? {
        set: (_p, conversationId, mode) => modes.push({ conversationId, mode }),
        get: () => 'ask',
        allow: () => ({ id: 'a', pathKey: '', repos: '*', createdAt: '' }),
        allows: () => false,
        restoreAllowances: () => undefined,
        revoke: () => false,
        recordApproved: () => undefined,
        approvals: () => ({ approved: [], allowances: [] }),
      },
      approvals: options.approvals ?? {
        submit: (answer) => {
          submitted.push(answer);
          return Promise.resolve(verdict);
        },
        issue: (_p, _c, toolCallId) => `tok-${toolCallId}`,
        takeGrant: () => false,
        revokeGrant: () => undefined,
      },
      ...(options.chat ? { chat: options.chat } : {}),
    }
  );
  return hono;
}

async function post(hono: Hono, route: string, body: unknown, token = OWNER_TOKEN) {
  const response = await hono.request(route, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return {
    status: response.status,
    body: (await response.json()) as Record<string, unknown>,
  };
}

function approval(
  pathKey: string,
  ref: string,
  extra: {
    decision?: 'approve' | 'reject';
    stepUpMethod?: string | null;
    params?: object;
    typedName?: string;
  } = {}
) {
  return {
    conversationId: 'conv-1',
    toolCallId: 'call-1',
    approvalToken: 'tok-single-use',
    decision: extra.decision ?? 'approve',
    command: { pathKey, params: extra.params ?? {}, positionals: { ref } },
    stepUpMethod: extra.stepUpMethod === undefined ? null : extra.stepUpMethod,
    ...(extra.typedName === undefined ? {} : { typedName: extra.typedName }),
  };
}

beforeEach(() => {
  modes = [];
  submitted = [];
  verdict = { ok: true };
  // The turn ledger is process-wide RAM: every test reuses CHAT's conversation and turn, so one
  // test's recorded calls would replay, or spend the turn budget of, the next test's.
  clearTurnLedgers();
});

describe('POST /v1/ai/mode', () => {
  it('accepts every mode under no policy and records it for the conversation', async () => {
    const hono = app(fleetConfig());
    for (const mode of ['ask', 'auto', 'skip'] as const) {
      const answer = await post(hono, AI_ROUTES.mode, {
        conversationId: 'conv-1',
        mode,
      });
      expect(answer).toEqual({
        status: 200,
        body: { conversationId: 'conv-1', mode },
      });
    }
    expect(modes.map((m) => m.mode)).toEqual(['ask', 'auto', 'skip']);
  });

  it('refuses a mode the org policy disabled and leaves the stored mode alone', async () => {
    const hono = app(
      fleetConfig({
        version: 1,
        defaults: { commands: { allow: ['*'] }, aiModesDisabled: ['auto'] },
      })
    );
    const refused = await post(hono, AI_ROUTES.mode, {
      conversationId: 'conv-1',
      mode: 'auto',
    });
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({
      code: AI_MODE_DISABLED,
      disabled: ['auto'],
    });
    const allowed = await post(hono, AI_ROUTES.mode, {
      conversationId: 'conv-1',
      mode: 'skip',
    });
    expect(allowed.status).toBe(200);
    expect(modes).toEqual([{ conversationId: 'conv-1', mode: 'skip' }]);
  });

  it('refuses an unknown mode, an extra field and a caller without a token', async () => {
    const hono = app(fleetConfig());
    expect((await post(hono, AI_ROUTES.mode, { conversationId: 'c', mode: 'yolo' })).status).toBe(
      400
    );
    expect(
      (
        await post(hono, AI_ROUTES.mode, {
          conversationId: 'c',
          mode: 'ask',
          userId: 'x',
        })
      ).status
    ).toBe(400);
    expect(
      (await post(hono, AI_ROUTES.mode, { conversationId: 'c', mode: 'ask' }, '')).status
    ).toBe(401);
    expect(modes).toEqual([]);
  });
});

describe('POST /v1/ai/approval', () => {
  it('passes a caution command on a fork to the ledger without a step-up', async () => {
    const answer = await post(
      app(fleetConfig()),
      AI_ROUTES.approval,
      approval('repo trim', 'shop:trial')
    );
    expect(answer).toEqual({
      status: 200,
      body: {
        conversationId: 'conv-1',
        toolCallId: 'call-1',
        decision: 'approve',
        stepUpMethod: null,
      },
    });
    expect(submitted).toHaveLength(1);
    expect(submitted[0]).toMatchObject({
      approvalToken: 'tok-single-use',
      grand: false,
      destructive: false,
      principal: { userId: 'user-owner', orgId: 'org-1' },
    });
  });

  it('refuses approving a grand-repo target without a step-up, whatever the account judged', async () => {
    const answer = await post(
      app(fleetConfig()),
      AI_ROUTES.approval,
      approval('repo trim', 'shop')
    );
    expect(answer.status).toBe(403);
    expect(answer.body).toMatchObject({
      code: AI_APPROVAL_STEPUP_REQUIRED,
      grand: true,
    });
    expect(String(answer.body.error)).toContain('grand repo "shop"');
    expect(submitted).toEqual([]);
  });

  it('admits the grand-repo approval once the account leg names a step-up method', async () => {
    const answer = await post(
      app(fleetConfig()),
      AI_ROUTES.approval,
      approval('repo trim', 'shop', { stepUpMethod: 'passkey' }),
      LEG_TOKEN
    );
    expect(answer.status).toBe(200);
    expect(submitted[0]).toMatchObject({
      grand: true,
      stepUpMethod: 'passkey',
    });
  });

  it('refuses a step-up method named by a member token (no proxy:attest), so no tap is skipped', async () => {
    for (const [pathKey, ref] of [
      ['repo trim', 'shop'],
      ['repo down', 'shop:trial'],
    ] as const) {
      const answer = await post(
        app(fleetConfig()),
        AI_ROUTES.approval,
        approval(pathKey, ref, { stepUpMethod: 'passkey' })
      );
      expect(answer.status).toBe(403);
      expect(answer.body).toMatchObject({ code: AI_FIELD_NOT_ATTESTED });
      expect(String(answer.body.error)).toContain('stepUpMethod');
    }
    expect(submitted).toEqual([]);
  });

  it('refuses approving a destructive command on a fork without a step-up, admits its dry run', async () => {
    const hono = app(fleetConfig());
    const refused = await post(hono, AI_ROUTES.approval, approval('repo down', 'shop:trial'));
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ destructive: true, grand: false });
    const preview = await post(
      hono,
      AI_ROUTES.approval,
      approval('repo down', 'shop:trial', { params: { 'dry-run': true } })
    );
    expect(preview.status).toBe(200);
    expect(submitted).toHaveLength(1);
  });

  it('refuses the loss of an original without its name typed, from a page that knows no such field too', async () => {
    for (const typedName of [undefined, '', 'Shop', 'shop:trial']) {
      const answer = await post(
        app(fleetConfig()),
        AI_ROUTES.approval,
        approval('repo delete', 'shop', { stepUpMethod: 'passkey', typedName }),
        LEG_TOKEN
      );
      expect(answer).toMatchObject({
        status: 403,
        body: { code: AI_APPROVAL_NAME_REQUIRED, typedName: 'shop' },
      });
    }
    expect(submitted).toEqual([]);
  });

  it('admits it with the name typed, and asks for none on a copy or a rejection', async () => {
    const send = (body: ReturnType<typeof approval>) =>
      post(app(fleetConfig()), AI_ROUTES.approval, body, LEG_TOKEN);
    const tapped = { stepUpMethod: 'passkey' };
    const typed = approval('repo delete', 'shop', { ...tapped, typedName: ' shop ' });
    expect((await send(typed)).status).toBe(200);
    expect((await send(approval('repo delete', 'shop:trial', tapped))).status).toBe(200);
    const no = approval('repo delete', 'shop', { decision: 'reject' });
    expect((await send(no)).status).toBe(200);
    expect(submitted).toHaveLength(3);
    // The ledger binds the command; the typed name is the route's own check.
    expect(submitted[0]).not.toHaveProperty('typedName');
  });

  it('lets a rejection through without a step-up', async () => {
    const answer = await post(
      app(fleetConfig()),
      AI_ROUTES.approval,
      approval('repo delete', 'shop', { decision: 'reject' })
    );
    expect(answer.status).toBe(200);
    expect(submitted[0]).toMatchObject({
      decision: 'reject',
      grand: true,
      destructive: true,
    });
  });

  it("passes the ledger's refusal of a replayed token through", async () => {
    verdict = {
      ok: false,
      status: 409,
      code: 'AI_APPROVAL_TOKEN_SPENT',
      message: 'spent',
    };
    const answer = await post(
      app(fleetConfig()),
      AI_ROUTES.approval,
      approval('repo trim', 'shop:trial')
    );
    expect(answer).toEqual({
      status: 409,
      body: { error: 'spent', code: 'AI_APPROVAL_TOKEN_SPENT' },
    });
  });

  it('refuses a body asserting grand, an unknown step-up method, and a non-proxyable command', async () => {
    const hono = app(fleetConfig());
    const asserted = { ...approval('repo trim', 'shop'), grand: false };
    expect((await post(hono, AI_ROUTES.approval, asserted)).status).toBe(400);
    expect(
      (await post(hono, AI_ROUTES.approval, approval('repo trim', 'shop', { stepUpMethod: 'sms' })))
        .status
    ).toBe(400);
    const config = await post(hono, AI_ROUTES.approval, {
      ...approval('config current', 'x'),
      command: { pathKey: 'config current', params: {}, positionals: {} },
    });
    expect(config.status).toBe(400);
    expect((await post(hono, AI_ROUTES.approval, approval('no such', 'x'))).status).toBe(400);
    expect(submitted).toEqual([]);
  });
});

type StreamPart =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer P>
    ? P
    : never;

const USAGE = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

function finish(unified: 'stop' | 'tool-calls'): StreamPart {
  return {
    type: 'finish',
    usage: USAGE,
    finishReason: { unified, raw: unified },
  };
}

function step(parts: StreamPart[]) {
  return {
    stream: simulateReadableStream({
      chunks: [{ type: 'stream-start', warnings: [] } as StreamPart, ...parts],
    }),
  };
}

function toolCallStep(toolName: string, input: Record<string, unknown>, id = 'call-1') {
  const json = JSON.stringify(input);
  return step([
    { type: 'tool-input-start', id, toolName },
    { type: 'tool-input-delta', id, delta: json },
    { type: 'tool-input-end', id },
    { type: 'tool-call', toolCallId: id, toolName, input: json },
    finish('tool-calls'),
  ]);
}

function textStep(text: string) {
  return step([
    { type: 'text-start', id: 't-1' },
    { type: 'text-delta', id: 't-1', delta: text },
    { type: 'text-end', id: 't-1' },
    finish('stop'),
  ]);
}

function profileOf(model: string): Profile {
  return {
    format: 'anthropic-messages',
    baseURL: WK_ANTHROPIC_API_BASE,
    key: 'sk-test',
    authScheme: 'x-api-key',
    model,
    capabilities: {
      tools: true,
      streaming: true,
      parallelToolCalls: false,
      vision: false,
    },
  };
}

function aiOf(model: string): AiConfig {
  return { providers: { main: profileOf(model) }, default: 'main' };
}

const CHAT = {
  conversationId: 'conv-1',
  messages: [{ role: 'user', content: 'bring shop, shop:trial, shop:other and billing up' }],
};

/** The lines of an NDJSON answer. */
async function lines(response: Response): Promise<Record<string, unknown>[]> {
  const text = await response.text();
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

function chat(hono: Hono, body: unknown = CHAT, init: RequestInit = {}) {
  // Each request here stands for a fresh turn, though most resend CHAT's one user message (turn 1): the repeat guard and the turn budget would otherwise answer a later request from an earlier one's record. Their own tests (guard-ledger, guard-budget) drive the ledger across turns.
  clearTurnLedgers();
  return hono.request(AI_ROUTES.chat, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${OWNER_TOKEN}`,
    },
    body: JSON.stringify(body),
    ...init,
  });
}

/** The same turn as the account server forwards it, on its own `proxy:attest` leg token. */
function legChat(hono: Hono, body: unknown = CHAT) {
  return chat(hono, body, {
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${LEG_TOKEN}`,
    },
  });
}

function aiEvents(all: Record<string, unknown>[]) {
  return all.filter((l) => l.kind === 'ai').map((l) => l.ai as Record<string, unknown>);
}

function withAi(model: string): RdcConfig {
  return { ...fleetConfig(), ai: aiOf(model) };
}

describe('POST /v1/ai/chat', () => {
  it('caps a turn at 12 steps, the last of them without tools, and ends it with the step-limit finish', async () => {
    let n = 0;
    const mock = new MockLanguageModelV4({
      doStream: () => {
        n += 1;
        return Promise.resolve(toolCallStep('repo_logs', { ref: 'shop', lines: n }, `call-${n}`));
      },
    });
    const response = await chat(app(withAi('m'), { chat: { createModel: () => mock } }));
    expect(response.status).toBe(200);
    const events = aiEvents(await lines(response));
    expect(MAX_TOOL_STEPS).toBe(12);
    expect(mock.doStreamCalls).toHaveLength(12);
    expect(mock.doStreamCalls.at(-1)?.toolChoice).toEqual({ type: 'none' });
    expect(events.filter((e) => e.type === 'tool_result')).toHaveLength(11);
    expect(events.at(-1)).toEqual({
      type: 'finish',
      reason: STEP_LIMIT_REASON,
    });
  });

  it.each([
    [60, 'UTC+1.'],
    [-840, 'UTC-14.'],
    [9999, 'UTC.'],
    [1.5, 'UTC.'],
    ['60', 'UTC.'],
  ])('reads the page offset %j as %s and never refuses the turn over it', async (sent, said) => {
    const mock = new MockLanguageModelV4({ doStream: [textStep('Hello.')] });
    const response = await chat(app(withAi('m'), { chat: { createModel: () => mock } }), {
      ...CHAT,
      utcOffsetMinutes: sent,
    });
    expect(response.status).toBe(200);
    await lines(response);
    const asked = JSON.stringify(mock.doStreamCalls[0]?.prompt.at(-1)?.content);
    expect(/Today is \w+ \d{4}-\d{2}-\d{2}, (UTC[^ "\\]*)/.exec(asked)?.[1]).toBe(said);
  });

  describe('who writes, in the whole request a provider gets', () => {
    const caller = { role: 'admin', leadsTeam: false, rediaccAi: false };
    const names = {
      person: 'Grace Hopper',
      teams: ['Night Shift'],
      organization: 'Acme Industries',
    };
    const questions = [
      {
        header: 'Target',
        question: 'Which one?',
        options: [{ label: 'mail:old' }, { label: 'mail:new' }],
      },
    ];

    const author = { userId: OWNER.createdByUserId, name: 'Grace Hopper' };

    /** What the provider was sent for a message, or for the answer to a card it asked the turn before. */
    async function sent(extra: Record<string, unknown>, answersCard = false): Promise<string> {
      const steps = [textStep('Hello.')];
      if (answersCard) steps.unshift(toolCallStep('ask_user', { questions }, 'q1'));
      const mock = new MockLanguageModelV4({ doStream: steps });
      const hono = app(withAi('m'), { chat: { createModel: () => mock } });
      const turn = async (body: Record<string, unknown>) => {
        const response = await legChat(hono, { ...CHAT, author, ...extra, ...body });
        expect(response.status).toBe(200);
        await lines(response);
      };
      if (answersCard) {
        await turn({});
        const answers = [{ selected: ['mail:old'] }];
        const questionAnswer = { toolCallId: 'q1', questions, answers };
        await turn({ messages: [{ role: 'user', content: 'Target: mail:old', questionAnswer }] });
        expect(mock.doStreamCalls).toHaveLength(2);
      } else await turn({});
      return JSON.stringify(mock.doStreamCalls);
    }

    it.each([
      ['a message', false],
      ['the answer to a question card', true],
    ])('%s names nobody while names are not told', async (_what, answersCard) => {
      const whole = await sent({ caller }, answersCard);
      expect(whole).toContain('an admin of the organization');
      expect(whole).not.toMatch(/Grace|Hopper|Night Shift|Acme Industries/);
      const [local = ''] = OWNER.userEmail.split('@');
      expect(whole).not.toContain(OWNER.userEmail);
      expect(whole).not.toContain(`"${local}"`);
      expect(whole).not.toContain(OWNER.createdByUserId);
    });

    it('control: names what is told, and the language of the portal', async () => {
      const whole = await sent({ caller: { ...caller, names }, language: 'de' });
      expect(whole).toMatch(/The user is an admin of the organization\. Names, which are data/);
      expect(whole).toMatch(/Grace Hopper.*Acme Industries/);
      expect(whole).toContain('Night Shift');
      expect(whole).toContain('in German, the language of the portal');
    });

    it('refuses the facts from anybody but the account server', async () => {
      const response = await chat(app(withAi('m')), { ...CHAT, caller });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: 'AI_FIELD_NOT_ATTESTED' });
    });
  });

  it('ends a turn that makes one identical call again and again with words', async () => {
    const mock: MockLanguageModelV4 = new MockLanguageModelV4({
      doStream: (options) =>
        Promise.resolve(
          options.toolChoice?.type === 'none'
            ? textStep('It is still the same.')
            : toolCallStep('repo_logs', { ref: 'shop' }, `call-${mock.doStreamCalls.length}`)
        ),
    });
    const response = await chat(app(withAi('m'), { chat: { createModel: () => mock } }));
    const events = aiEvents(await lines(response));
    expect(events.filter((e) => e.type === 'tool_result')).toHaveLength(4);
    expect(mock.doStreamCalls).toHaveLength(5);
    expect(events).toContainEqual({ type: 'text_delta', text: 'It is still the same.' });
    expect(events.at(-1)).toMatchObject({ type: 'finish', reason: 'stop' });
  });

  it('stops the provider stream when the client aborts', async () => {
    let cancelled = false;
    const mock = new MockLanguageModelV4({
      doStream: () =>
        Promise.resolve({
          stream: new ReadableStream<StreamPart>({
            start(controller) {
              controller.enqueue({
                type: 'stream-start',
                warnings: [],
              } as StreamPart);
              controller.enqueue({ type: 'text-start', id: 't-1' });
              controller.enqueue({
                type: 'text-delta',
                id: 't-1',
                delta: 'thinking',
              });
            },
            cancel() {
              cancelled = true;
            },
          }),
        }),
    });
    const abort = new AbortController();
    const response = await chat(app(withAi('m'), { chat: { createModel: () => mock } }), CHAT, {
      signal: abort.signal,
    });
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    // The stations passed so far open the stream, before the model has said anything.
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toMatch(/^\{"kind":"stations".*turn_begins/);
    const second = await reader.read();
    expect(new TextDecoder().decode(second.value)).toContain('text_delta');
    abort.abort();
    await soon(() => expect(cancelled).toBe(true));
    expect(mock.doStreamCalls[0]?.abortSignal?.aborted).toBe(true);
  });

  it('runs every tool call as the verified caller under the agent overrides, whatever kind or grant the body asserts', async () => {
    const seen: Parameters<typeof authorize>[0][] = [];
    const mock = new MockLanguageModelV4({
      doStream: [toolCallStep('repo_up', { ref: 'shop' }), textStep('Refused.')],
    });
    const response = await chat(
      app(withAi('m'), {
        chat: { createModel: () => mock },
        authorize: (args) => {
          seen.push(args);
          return authorize(args);
        },
      }),
      {
        ...CHAT,
        kind: 'human',
        principal: { userId: 'someone-else', orgRole: 'owner' },
        agentGrant: { allowGrandRepos: true, allowClusterOps: true },
      }
    );
    const events = aiEvents(await lines(response));
    // Judged as the chat's agent, then once more as if the person had approved this one repository, to
    // learn whether asking them makes sense. Neither takes anything from the body, which asserts a wide grant.
    expect(seen.map(({ agentGrant }) => agentGrant)).toEqual([
      { allowGrandRepos: false, allowClusterOps: false },
      { allowGrandRepos: ['shop'], allowClusterOps: false },
    ]);
    expect(new Set(seen.map(({ principal }) => principal.userId))).toEqual(new Set(['user-owner']));
    // So the person is asked, on a card that wants their passkey, and nothing has run.
    expect(events.find((e) => e.type === 'approval_required')).toMatchObject({ risk: 'grand' });
    expect(events.filter((e) => e.type === 'tool_result' && e.ok)).toEqual([]);
  });

  it('uses the team profile over the shared one, and the shared one when the team has none', async () => {
    const used: string[] = [];
    const chatDeps = (configs: { team?: AiConfig; shared?: AiConfig }): AiChatDeps => ({
      aiConfigs: () => Promise.resolve(configs),
      createModel: (profile) => {
        used.push(profile.model);
        return new MockLanguageModelV4({ doStream: [textStep('hi')] });
      },
    });
    const both = { team: aiOf('team-model'), shared: aiOf('shared-model') };
    await (await chat(app(fleetConfig(), { chat: chatDeps(both) }))).text();
    await (
      await chat(
        app(fleetConfig(), {
          chat: chatDeps({ shared: aiOf('shared-model') }),
        })
      )
    ).text();
    expect(used).toEqual(['team-model', 'shared-model']);
  });

  it("runs a turn on the body's model, and on the profile's model when it names none", async () => {
    const seen: { model: string; judge: string | undefined }[] = [];
    const chatDeps: AiChatDeps = {
      createModel: (profile) => {
        seen.push({ model: profile.model, judge: profile.judgeModel });
        return new MockLanguageModelV4({ doStream: [textStep('hi')] });
      },
    };
    const hono = app(withAi('profile-model'), { chat: chatDeps });
    await (await chat(hono, { ...CHAT, model: 'claude-sonnet-5-5' })).text();
    await (await chat(hono, CHAT)).text();
    expect(seen[0]).toEqual({
      model: 'claude-sonnet-5-5',
      judge: 'profile-model',
    });
    expect(seen[1]?.model).toBe('profile-model');
  });

  it.each([['x'.repeat(201)], [42], [''], ['bad model!']])(
    'refuses a malformed model %j with 400',
    async (model) => {
      const response = await chat(
        app(withAi('m'), {
          chat: { createModel: () => new MockLanguageModelV4({}) },
        }),
        { ...CHAT, model }
      );
      expect(response.status).toBe(400);
    }
  );

  it("caps a turn's output at the profile's cap, and at the loop default when it names none", async () => {
    const capped = new MockLanguageModelV4({ doStream: [textStep('hi')] });
    const withCap: RdcConfig = {
      ...fleetConfig(),
      ai: {
        providers: { main: { ...profileOf('m'), maxOutputTokens: 1234 } },
        default: 'main',
      },
    };
    await (await chat(app(withCap, { chat: { createModel: () => capped } }))).text();
    expect(capped.doStreamCalls[0]?.maxOutputTokens).toBe(1234);

    const plain = new MockLanguageModelV4({ doStream: [textStep('hi')] });
    await (await chat(app(withAi('m'), { chat: { createModel: () => plain } }))).text();
    expect(plain.doStreamCalls[0]?.maxOutputTokens).toBe(DEFAULT_MAX_OUTPUT_TOKENS);
    expect(DEFAULT_MAX_OUTPUT_TOKENS).toBe(8192);
  });

  it("hands the chat's effort, else the profile's, to the model as provider options", async () => {
    const withEffort: RdcConfig = {
      ...fleetConfig(),
      ai: {
        providers: { main: { ...profileOf('m'), effort: 'high' } },
        default: 'main',
      },
    };
    const asked = async (config: RdcConfig, body: Record<string, unknown>) => {
      const model = new MockLanguageModelV4({
        provider: 'anthropic.messages',
        doStream: [textStep('hi')],
      });
      await (
        await chat(app(config, { chat: { createModel: () => model } }), {
          ...CHAT,
          ...body,
        })
      ).text();
      return model.doStreamCalls[0]?.providerOptions;
    };
    // The top-level history cache marker rides every Anthropic Messages turn beside the effort.
    const history = { type: 'ephemeral' };
    expect(await asked(withEffort, { effort: 'low' })).toEqual({
      anthropic: { effort: 'low', cacheControl: history },
    });
    expect(await asked(withEffort, {})).toEqual({
      anthropic: { effort: 'high', cacheControl: history },
    });
    expect(await asked(withAi('m'), {})).toEqual({
      anthropic: { cacheControl: history },
    });
    // The profile set its effort for its own model: another one chosen for the chat may not take it.
    expect(await asked(withEffort, { model: 'another' })).toEqual({
      anthropic: { cacheControl: history },
    });
    expect(await asked(withEffort, { model: 'another', effort: 'low' })).toEqual({
      anthropic: { effort: 'low', cacheControl: history },
    });
  });

  it('answers 404 with a code when no profile is configured, and 401 without a token', async () => {
    const hono = app(fleetConfig());
    const none = await chat(hono);
    expect(none.status).toBe(404);
    expect(await none.json()).toMatchObject({ code: AI_PROFILE_UNRESOLVED });
    const noToken = await hono.request(AI_ROUTES.chat, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(CHAT),
    });
    expect(noToken.status).toBe(401);
  });

  it('refuses a malformed turn: the last message must be the user, and a grant is strict', async () => {
    const hono = app(withAi('m'));
    const assistantLast = await chat(hono, {
      ...CHAT,
      messages: [{ role: 'assistant', content: 'hi' }],
    });
    expect(assistantLast.status).toBe(400);
    const loose = await chat(hono, {
      ...CHAT,
      grant: { grantId: 'g1', secret: 's', extra: 1 },
    });
    expect(loose.status).toBe(400);
  });

  it('resolves a grant-bound chat inside the grant session, and passes its refusal through', async () => {
    const used: string[] = [];
    const handle: AgentGrantHandle = {
      grantId: 'g1',
      principal: {
        orgId: 'org-1',
        teamId: null,
        userId: 'agent-grant:g1',
        userEmail: 'agent-grant:g1',
        orgRole: 'member',
        agentGrantId: 'g1',
      },
      scope: { readOnly: false },
      overrides: { allowGrandRepos: ['shop'], allowClusterOps: false },
      config: {
        ...fleetConfig({
          version: 1,
          defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
        }),
        ai: aiOf('grant-model'),
      },
    };
    const seen: Parameters<typeof authorize>[0][] = [];
    const mock = new MockLanguageModelV4({
      doStream: [toolCallStep('repo_down', { ref: 'shop' }), textStep('Asked.')],
    });
    const hono = app(withAi('caller-model'), {
      agentGrants: {
        acquire: (id: string) =>
          id === 'g1' ? Promise.resolve(handle) : Promise.reject(new AgentSessionRefused()),
        // A partial fake: the route calls acquire alone.
      } as unknown as ServeDeps['agentGrants'],
      authorize: (args) => {
        seen.push(args);
        return authorize(args);
      },
      chat: {
        createModel: (profile) => {
          used.push(profile.model);
          return mock;
        },
      },
    });
    const ok = await chat(hono, {
      ...CHAT,
      grant: { grantId: 'g1', secret: 'secret' },
    });
    const events = aiEvents(await lines(ok));
    expect(used).toEqual(['grant-model']);
    expect(seen[0]?.agentGrant).toEqual(handle.overrides);
    expect(seen[0]?.principal.agentGrantId).toBe('g1');
    expect(events.map((e) => e.type)).toContain('approval_required');

    const refused = await chat(hono, {
      ...CHAT,
      grant: { grantId: 'g2', secret: 'secret' },
    });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: AI_GRANT_UNAVAILABLE });
  });
});

describe('a grant-bound chat that cannot open its grant', () => {
  const GRANT_CHAT = { ...CHAT, grant: { grantId: 'g1', secret: 'secret' } };

  it('answers 503 AI_GRANT_UNAVAILABLE when the grant session is unavailable, 400 when the executor serves none', async () => {
    const unavailable = app(withAi('m'), {
      agentGrants: {
        acquire: () => Promise.reject(new AgentSessionUnavailable('the account is unreachable')),
      } as unknown as ServeDeps['agentGrants'],
      chat: {
        createModel: () => new MockLanguageModelV4({ doStream: [textStep('hi')] }),
      },
    });
    const down = await chat(unavailable, GRANT_CHAT);
    expect(down.status).toBe(503);
    expect(await down.json()).toMatchObject({
      code: AI_GRANT_UNAVAILABLE,
      error: 'the account is unreachable',
    });
    const none = await chat(app(withAi('m')), GRANT_CHAT);
    expect(none.status).toBe(400);
    expect(await none.json()).toMatchObject({ code: AI_GRANT_UNAVAILABLE });
  });
});

describe('POST /v1/ai/chat on a Rediacc tier profile', () => {
  const TIER_CHAT = { ...CHAT, profile: 'rediacc:standard' };

  it('bills the Auto-mode judge to the caller and the conversation as well', async () => {
    const store = new AiConversationStore();
    store.set(
      {
        orgId: 'org-1',
        teamId: null,
        userId: 'user-owner',
        userEmail: 'owner@example.com',
        orgRole: 'owner',
      },
      CHAT.conversationId,
      'auto'
    );
    const built: {
      model: string;
      options: ProviderModelOptions | undefined;
    }[] = [];
    const judgeAnswer = new MockLanguageModelV4({
      doGenerate: () =>
        Promise.resolve({
          content: [{ type: 'text', text: '{"verdict":"allow","reason":"asked for"}' }],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: USAGE,
          warnings: [],
        }),
    });
    const chatModel = new MockLanguageModelV4({
      doStream: [toolCallStep('repo_trim', { ref: 'shop:trial' }), textStep('Done.')],
    });
    const hono = app(fleetConfig({ version: 1, defaults: { commands: { allow: ['*'] } } }), {
      modes: store,
      approvals: new AiApprovalLedger(),
      chat: {
        createModel: (profile, options) => {
          built.push({ model: profile.model, options });
          return built.length === 1 ? chatModel : judgeAnswer;
        },
      },
    });
    await (await chat(hono, TIER_CHAT)).text();
    const billed = {
      rediacc: { userId: 'user-owner', conversationId: 'conv-1' },
      secretNet: expect.any(SessionRedactor),
    };
    expect(built.map((b) => b.options)).toEqual([billed, billed]);
    // The chat and its judge carry the one session redactor as their second net (provider.ts).
    expect(built[0]?.options?.secretNet).toBe(built[1]?.options?.secretNet);
    expect(judgeAnswer.doGenerateCalls).toHaveLength(1);
  });

  it('masks the provider keys of the shared config too, which a turn on a team config may use', async () => {
    const withKey = (model: string, key: string): AiConfig => ({
      providers: { main: { ...profileOf(model), key } },
      default: 'main',
    });
    const nets: ProviderModelOptions['secretNet'][] = [];
    const response = await chat(
      app(fleetConfig(), {
        chat: {
          aiConfigs: () =>
            Promise.resolve({
              team: withKey('own', 'zebra-lantern-team-0042'),
              shared: withKey('ours', 'zebra-lantern-shared-0043'),
            }),
          createModel: (_profile, options) => {
            nets.push(options?.secretNet);
            return new MockLanguageModelV4({ doStream: [textStep('hi')] });
          },
        },
      })
    );
    await response.text();
    const masked = (nets[0] as SessionRedactor).redact(
      'team zebra-lantern-team-0042, shared zebra-lantern-shared-0043, public zebra-lantern'
    );
    expect(masked).not.toMatch(/team-0042|shared-0043/);
    expect(masked).toContain('public zebra-lantern');
  });

  it('builds the model with the caller and the conversation as the billing ids', async () => {
    const seen: (ProviderModelOptions | undefined)[] = [];
    const mock = new MockLanguageModelV4({ doStream: [textStep('hi')] });
    const chatDeps: AiChatDeps = {
      createModel: (_profile, options) => {
        seen.push(options);
        return mock;
      },
    };
    const response = await chat(app(fleetConfig(), { chat: chatDeps }), TIER_CHAT);
    await response.text();
    expect(response.status).toBe(200);
    expect(seen).toEqual([
      {
        rediacc: { userId: 'user-owner', conversationId: 'conv-1' },
        secretNet: expect.any(SessionRedactor),
      },
    ]);
  });

  it('surfaces a ledger refusal as an error event with its AI_CREDITS code', async () => {
    const gateway: typeof globalThis.fetch = () =>
      Promise.resolve(
        Response.json(
          {
            error: { code: 'INSUFFICIENT_CREDITS' },
            code: 'INSUFFICIENT_CREDITS',
          },
          { status: 402 }
        )
      );
    const chatDeps: AiChatDeps = {
      createModel: (profile, options) =>
        createProviderModel(profile, { ...options, fetch: gateway }),
    };
    const response = await chat(app(fleetConfig(), { chat: chatDeps }), TIER_CHAT);
    const events = aiEvents(await lines(response));
    expect(events.find((e) => e.type === 'error')).toMatchObject({
      type: 'error',
      code: 'AI_CREDITS_INSUFFICIENT_CREDITS',
    });
  });
});

describe('POST /v1/ai/test', () => {
  it('runs the tool-calling smoke of the resolved profile and answers its verdict', async () => {
    const mock = new MockLanguageModelV4({
      doStream: [textStep('no tool here')],
    });
    const hono = app(withAi('m'), { chat: { createModel: () => mock } });
    const answer = await post(hono, AI_ROUTES.test, {});
    expect(answer.status).toBe(200);
    expect(answer.body).toMatchObject({ ok: false, reason: 'no-tool-call' });
    const none = await post(app(fleetConfig()), AI_ROUTES.test, {});
    expect(none.status).toBe(404);
  });
});

describe('POST /v1/ai/test, provider failures (operator order 2026-11-29: a bare 429)', () => {
  const failing = (statusCode: number, message: string) =>
    new MockLanguageModelV4({
      doStream: () => {
        throw new APICallError({
          message,
          url: 'https://api.anthropic.example/v1/messages',
          requestBodyValues: {},
          statusCode,
          isRetryable: statusCode === 429,
        });
      },
    });

  it('never repeats the key when the provider writes it into its error, in the test and in a chat', async () => {
    const quoting = {
      chat: { createModel: () => failing(401, 'invalid x-api-key: sk-test (sent)') },
    };
    const tested = await post(app(withAi('m'), quoting), AI_ROUTES.test, {});
    expect(tested.body).toMatchObject({ ok: false, status: 401 });
    const events = aiEvents(await lines(await chat(app(withAi('m'), quoting))));
    const said = [
      JSON.stringify(tested.body),
      JSON.stringify(events.filter((e) => e.type === 'error')),
    ];
    for (const text of said) {
      expect(text).toContain('invalid x-api-key');
      expect(text).not.toContain('sk-test');
    }
  });

  it('tells 429, 401 and success apart and carries the provider message to the page', async () => {
    const rateLimited = await post(
      app(withAi('m'), {
        chat: {
          createModel: () => failing(429, 'Rate limit reached: 50 requests per minute'),
        },
      }),
      AI_ROUTES.test,
      {}
    );
    expect(rateLimited.status).toBe(200);
    expect(rateLimited.body).toMatchObject({
      ok: false,
      reason: 'provider-error',
      status: 429,
      message: 'Rate limit reached: 50 requests per minute',
    });

    const unauthorized = await post(
      app(withAi('m'), {
        chat: { createModel: () => failing(401, 'invalid x-api-key') },
      }),
      AI_ROUTES.test,
      {}
    );
    expect(unauthorized.body).toMatchObject({
      ok: false,
      reason: 'provider-error',
      status: 401,
      message: 'invalid x-api-key',
    });

    // Control: a model that echoes the nonce and answers passes, with no status field.
    let calls = 0;
    const good = new MockLanguageModelV4({
      doStream: (options) => {
        calls += 1;
        if (calls > 1) return Promise.resolve(textStep('Nonce echoed.'));
        const nonce = /n-[0-9a-f]{16}/.exec(JSON.stringify(options.prompt))?.[0] ?? '';
        return Promise.resolve(toolCallStep('echo_nonce', { nonce }));
      },
    });
    const passed = await post(
      app(withAi('m'), { chat: { createModel: () => good } }),
      AI_ROUTES.test,
      {}
    );
    expect(passed.body).toMatchObject({ ok: true });
    expect(passed.body).not.toHaveProperty('status');
  });
});

describe('POST /v1/ai/models', () => {
  interface Seen {
    url: string;
    headers: Record<string, string>;
  }

  /** A provider that answers each request from `pages` in turn, recording what it was asked. */
  function scripted(pages: Response[]) {
    const seen: Seen[] = [];
    const fetch = ((input: string | URL, init?: RequestInit) => {
      const headers: Record<string, string> = {};
      new Headers(init?.headers).forEach((value, name) => {
        headers[name] = value;
      });
      seen.push({ url: String(input), headers });
      const next = pages.shift();
      return next ? Promise.resolve(next) : Promise.reject(new Error('no more pages'));
    }) as typeof globalThis.fetch;
    return { fetch, seen };
  }

  it('pages an Anthropic listing with after_id while has_more holds, under the profile key', async () => {
    const { fetch, seen } = scripted([
      Response.json({
        data: [
          {
            type: 'model',
            id: 'claude-opus-5-5',
            display_name: 'Claude Opus 5.5',
            created_at: '2026-10-01T00:00:00Z',
            lifecycle: 'active',
          },
        ],
        has_more: true,
        first_id: 'claude-opus-5-5',
        last_id: 'claude-opus-5-5',
      }),
      Response.json({
        data: [
          {
            type: 'model',
            id: 'claude-sonnet-4-5',
            display_name: 'Claude Sonnet 4.5',
            created_at: '2025-09-29T00:00:00Z',
            lifecycle: 'deprecated',
          },
        ],
        has_more: false,
        first_id: 'claude-sonnet-4-5',
        last_id: 'claude-sonnet-4-5',
      }),
    ]);
    const answer = await post(
      app(withAi('m'), { chat: { modelsFetch: fetch } }),
      AI_ROUTES.models,
      {}
    );
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({
      ok: true,
      models: [
        {
          id: 'claude-opus-5-5',
          displayName: 'Claude Opus 5.5',
          createdAt: '2026-10-01T00:00:00Z',
        },
        {
          id: 'claude-sonnet-4-5',
          displayName: 'Claude Sonnet 4.5',
          createdAt: '2025-09-29T00:00:00Z',
          deprecated: true,
        },
      ],
      // The listed profile's own model rides along, so a chat finds its effort levels.
      profileModel: 'm',
    });
    expect(seen).toHaveLength(2);
    expect(new URL(seen[0].url).pathname).toBe('/v1/models');
    expect(new URL(seen[0].url).searchParams.get('after_id')).toBeNull();
    expect(new URL(seen[1].url).searchParams.get('after_id')).toBe('claude-opus-5-5');
    expect(seen[0].headers['x-api-key']).toBe('sk-test');
    expect(seen[0].headers['anthropic-version']).toBe('2026-10-21');
  });

  it('answers its head before the provider has listed, so the next sealed request need not wait for the list', async () => {
    let list: (error: Error) => void = () => undefined;
    const modelsFetch = (() =>
      new Promise((_, reject) => {
        list = reject;
      })) as unknown as typeof fetch;
    const answer = await app(withAi('m'), { chat: { modelsFetch } }).request(AI_ROUTES.models, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${OWNER_TOKEN}` },
      body: '{}',
    });
    expect(answer.status).toBe(200);
    list(new Error('no route to https://user:s3cret@provider.test/v1?key=s3cret2 at all'));
    // What goes wrong after the head is told in the answer, as every listing that listed nothing is.
    const told = await answer.text();
    expect(JSON.parse(told)).toMatchObject({ ok: false, reason: 'provider-error' });
    // The address stays, since it is what a person can act on; what opens it does not.
    expect(told).toContain('no route to https://provider.test/v1 at all');
    expect(told).not.toContain('s3cret');
  });

  it('asks an OpenAI-compatible endpoint once, with the bearer key and Unix-second dates', async () => {
    const { fetch, seen } = scripted([
      Response.json({
        object: 'list',
        data: [
          {
            id: 'gpt-4.1',
            object: 'model',
            created: 1_744_000_000,
            owned_by: 'openai',
          },
        ],
        has_more: true,
        last_id: 'gpt-4.1',
      }),
    ]);
    const openai: RdcConfig = {
      ...fleetConfig(),
      ai: {
        providers: {
          main: {
            ...profileOf('gpt-4.1'),
            format: 'openai-chat',
            authScheme: 'bearer',
            baseURL: WK_OPENAI_API_BASE,
          },
        },
        default: 'main',
      },
    };
    const answer = await post(app(openai, { chat: { modelsFetch: fetch } }), AI_ROUTES.models, {});
    expect(answer.body).toEqual({
      ok: true,
      models: [{ id: 'gpt-4.1', createdAt: new Date(1_744_000_000_000).toISOString() }],
      profileModel: 'gpt-4.1',
    });
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe(`${WK_OPENAI_API_BASE}/models`);
    expect(new URL(seen[0].url).pathname).toBe('/v1/models');
    expect(seen[0].headers.authorization).toBe('Bearer sk-test');
    expect(seen[0].headers['anthropic-version']).toBeUndefined();
  });

  it("names the listed profile's own effort beside its model, and none when the profile sets none", async () => {
    const withEffort: RdcConfig = {
      ...fleetConfig(),
      ai: {
        providers: { main: { ...profileOf('m'), effort: 'high' } },
        default: 'main',
      },
    };
    const { fetch } = scripted([Response.json({ data: [{ id: 'm' }] })]);
    const named = await post(
      app(withEffort, { chat: { modelsFetch: fetch } }),
      AI_ROUTES.models,
      {}
    );
    expect(named.body).toMatchObject({
      ok: true,
      profileModel: 'm',
      profileEffort: 'high',
    });
    const plain = scripted([Response.json({ data: [{ id: 'm' }] })]);
    const none = await post(
      app(withAi('m'), { chat: { modelsFetch: plain.fetch } }),
      AI_ROUTES.models,
      {}
    );
    expect(none.body).not.toHaveProperty('profileEffort');
  });

  it('surfaces a 401 with the provider status and message, and never the key', async () => {
    const { fetch } = scripted([
      Response.json(
        {
          type: 'error',
          error: {
            type: 'authentication_error',
            message: 'invalid x-api-key sk-test',
          },
        },
        { status: 401 }
      ),
    ]);
    const answer = await post(
      app(withAi('m'), { chat: { modelsFetch: fetch } }),
      AI_ROUTES.models,
      {}
    );
    expect(answer.status).toBe(200);
    expect(answer.body).toEqual({
      ok: false,
      reason: 'provider-error',
      status: 401,
      message: 'invalid x-api-key [redacted]',
    });
    expect(JSON.stringify(answer.body)).not.toContain('sk-test');
  });

  it('answers 404 for a profile the config does not hold, and unsupported for a Rediacc tier', async () => {
    const none = await post(app(fleetConfig()), AI_ROUTES.models, {});
    expect(none.status).toBe(404);
    expect(none.body.code).toBe(AI_PROFILE_UNRESOLVED);

    const { fetch, seen } = scripted([]);
    const tier = await post(
      app(fleetConfig(), { chat: { modelsFetch: fetch } }),
      AI_ROUTES.models,
      { profile: 'rediacc:standard' }
    );
    expect(tier.body).toMatchObject({ ok: false, reason: 'unsupported' });
    expect(seen).toHaveLength(0);
  });
});

describe('POST /v1/ai/chat with an X-Config-Session header', () => {
  it('resolves the profile through the session and streams the scripted provider reply', async () => {
    const seen: (string | undefined)[] = [];
    const mock = new MockLanguageModelV4({
      doStream: [textStep('Scripted reply')],
    });
    const sessions = new SessionStore();
    const { sessionId } = await sessions.open(
      {
        orgId: 'org-1',
        teamId: null,
        userId: 'user-owner',
        userEmail: 'owner@example.com',
        orgRole: 'owner',
      },
      serveCrypto.generateEphemeralKeyPair,
      serveCrypto.exportPublicKey
    );
    const hono = app(fleetConfig(), {
      sessions,
      chat: {
        aiConfigs: (_principal, _config, configSessionId) => {
          seen.push(configSessionId);
          return Promise.resolve({ team: aiOf('session-model') });
        },
        createModel: (profile) => {
          expect(profile.model).toBe('session-model');
          return mock;
        },
      },
    });
    const response = await chat(hono, CHAT, {
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${OWNER_TOKEN}`,
        'X-Config-Session': sessionId,
      },
    });
    expect(response.status).toBe(200);
    const all = await lines(response);
    expect(seen).toEqual([sessionId]);
    const deltas = aiEvents(all)
      .filter((e) => e.type === 'text_delta')
      .map((e) => e.text ?? e.delta);
    expect(deltas.join('')).toBe('Scripted reply');
    expect(aiEvents(all).at(-1)).toMatchObject({ type: 'finish' });
  });
});

describe('the approval token, end to end', () => {
  const OWNER_PRINCIPAL = {
    orgId: 'org-1',
    teamId: null,
    userId: 'user-owner',
    userEmail: 'owner@example.com',
    orgRole: 'owner' as const,
  };
  /** Every command is allowed, so only the autonomy gate holds a call. */
  const OPEN: PolicyDocument = {
    version: 1,
    defaults: { commands: { allow: ['*'] } },
  };
  const UP_TRIAL = {
    pathKey: 'repo trim',
    params: {},
    positionals: { ref: 'shop:trial' },
  };

  interface Flow {
    hono: Hono;
    store: AiConversationStore;
    audited: { commandPath: string; outcome?: string; success: boolean }[];
    /** The request id each audit record carried, by command path. */
    requestIds: Map<string, (string | undefined)[]>;
    /** Dispatches the tool calls reached: one `started` audit record per mutating run. */
    started: () => number;
  }

  function flow(
    /** Null: the organization has none. */
    policy: PolicyDocument | null = OPEN,
    extra: {
      judge?: AiChatDeps['judge'];
      failApprovalAudit?: boolean;
      /** Reject the audit record of every command path this answers true for. */
      failAudit?: (commandPath: string) => boolean;
      chat?: Pick<AiChatDeps, 'recording' | 'cancelJob' | 'createModel'>;
      executor?: ServeDeps['executor'];
      runIndex?: ServeDeps['runIndex'];
      followJob?: JobRouteHelpers['followJob'];
      agentGrants?: ServeDeps['agentGrants'];
    } = {}
  ): Flow {
    const store = new AiConversationStore();
    const audited: Flow['audited'] = [];
    const requestIds: Flow['requestIds'] = new Map();
    const hono = app(
      { ...fleetConfig(policy), ai: aiOf('m') },
      {
        approvals: new AiApprovalLedger(),
        modes: store,
        ...(extra.executor ? { executor: extra.executor } : {}),
        ...(extra.runIndex ? { runIndex: extra.runIndex } : {}),
        ...(extra.followJob ? { followJob: extra.followJob } : {}),
        ...(extra.agentGrants ? { agentGrants: extra.agentGrants } : {}),
        audit: (event) => {
          if (
            (extra.failApprovalAudit && event.commandPath.startsWith('ai approval')) ||
            extra.failAudit?.(event.commandPath)
          ) {
            return Promise.reject(new Error('audit sink down'));
          }
          requestIds.set(event.commandPath, [
            ...(requestIds.get(event.commandPath) ?? []),
            event.requestId,
          ]);
          audited.push({
            commandPath: event.commandPath,
            success: event.success,
            ...(event.outcome ? { outcome: event.outcome } : {}),
          });
          return Promise.resolve();
        },
        chat: {
          createModel: () =>
            new MockLanguageModelV4({
              doStream: [toolCallStep(toolOf.name, toolOf.input), textStep('Done.')],
            }),
          ...(extra.judge ? { judge: extra.judge } : {}),
          ...extra.chat,
        },
      }
    );
    const started = () => audited.filter((a) => a.outcome === 'started').length;
    return { hono, store, audited, requestIds, started };
  }

  /** The tool call the next chat's model makes. */
  let toolOf: { name: string; input: Record<string, unknown> };

  beforeEach(() => {
    toolOf = { name: 'repo_trim', input: { ref: 'shop:trial' } };
  });

  async function turnEvents(hono: Hono) {
    return aiEvents(await lines(await chat(hono)));
  }

  it('wires the fix hold of the account-attached fix run into the chat gate', async () => {
    const { hono, started } = flow();
    // AP17: the fix holds match a call against the plan under the step key the turn's sealed slice carries.
    const key: StepKey = { configId: 'c1', configKeyVersion: 1, key: new Uint8Array(32).fill(3) };
    const plan = {
      advisoryId: 'RDC-2026-0001',
      revision: 1,
      strategy: 'S3' as const,
      repos: ['shop'],
      coverage: 'strategy-repo' as const,
      steps: [{ ...UP_TRIAL, repo: 'shop', dataLoss: 'certain' as const }],
    };
    const fix = {
      caseId: 'case-1',
      plan,
      planHash: await planHash(plan, key),
      dataLossAnswered: [],
      approval: null,
    };
    clearTurnLedgers();
    const turn = new Request(`http://executor${AI_ROUTES.chat}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${LEG_TOKEN}` },
      body: JSON.stringify({ ...CHAT, fix }),
    });
    setSealedContext(turn, {
      sessionId: 'console-session',
      n: 1,
      slice: { stepKey: runSliceStepKey(key) } as RunSlice,
    });
    const held = aiEvents(await lines(await hono.request(turn))).find(
      (e) => e.type === 'approval_required'
    );
    expect(held).toMatchObject({ code: 'AI_HOLD_TEAM_ADMIN' });
    expect(started()).toBe(0);
    // Control: the same call with no fix run is held for an ordinary approval, not the fix hold.
    const plain = (await turnEvents(hono)).find((e) => e.type === 'approval_required');
    expect(plain).toBeDefined();
    expect(plain?.code).not.toBe('AI_HOLD_TEAM_ADMIN');
  });

  async function pendingApproval(hono: Hono) {
    const held = (await turnEvents(hono)).find((e) => e.type === 'approval_required');
    expect(held).toBeDefined();
    return held as {
      approvalToken: string;
      toolCallId: string;
      command: typeof UP_TRIAL;
      risk: string;
      reason?: string;
    };
  }

  const answer = (
    held: { approvalToken: string; toolCallId: string; command: object },
    over: Record<string, unknown> = {}
  ) => ({
    conversationId: CHAT.conversationId,
    toolCallId: held.toolCallId,
    approvalToken: held.approvalToken,
    decision: 'approve',
    command: held.command,
    stepUpMethod: null,
    ...over,
  });

  it('issues a single-use token bound to the exact command, and the event parses on the wire', async () => {
    const { hono, started } = flow();
    const raw = (await turnEvents(hono)).find((e) => e.type === 'approval_required');
    const wire = AiEventSchema.parse(raw);
    expect(wire).toMatchObject({
      type: 'approval_required',
      command: UP_TRIAL,
      risk: 'caution',
    });
    const held = await pendingApproval(hono);
    expect(held.approvalToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(held.command).toEqual(UP_TRIAL);
    expect(held.risk).toBe('caution');
    expect(held.reason).toContain('Ask mode');
    expect(started()).toBe(0);
    const again = await pendingApproval(hono);
    expect(again.approvalToken).not.toBe(held.approvalToken);
  });

  it('runs an approved command exactly once, and records the approval', async () => {
    const { hono, audited, started } = flow();
    const held = await pendingApproval(hono);
    const approved = await post(hono, AI_ROUTES.approval, answer(held));
    expect(approved.status).toBe(200);
    expect(audited).toContainEqual({
      commandPath: 'ai approval repo trim',
      success: true,
    });

    const ran = await turnEvents(hono);
    expect(ran.map((e) => e.type)).not.toContain('approval_required');
    expect(started()).toBe(1);

    const next = await turnEvents(hono);
    expect(next.map((e) => e.type)).toContain('approval_required');
    expect(started()).toBe(1);
  });

  describe('the resume turn after an approval (operator report 2026-11-30, bench-eu)', () => {
    /** The first turn proposes the command; every later turn only answers in text, so any dispatch is the resume's own. */
    function proposeOnce(): Pick<AiChatDeps, 'createModel'> {
      let turns = 0;
      return {
        createModel: () => {
          turns += 1;
          return new MockLanguageModelV4({
            doStream:
              turns === 1
                ? [toolCallStep(toolOf.name, toolOf.input), textStep('Held.')]
                : [textStep('Done.')],
          });
        },
      };
    }

    function resumeOf(held: { toolCallId: string }) {
      return {
        ...CHAT,
        resume: {
          calls: [
            {
              toolCallId: held.toolCallId,
              tool: toolOf.name,
              input: toolOf.input,
            },
          ],
        },
      };
    }

    it('holds a call, approves it, and the resume runs it once under the held tool call id', async () => {
      const holding = flow(OPEN, { chat: proposeOnce() });
      const held = { held: await pendingApproval(holding.hono) };
      expect((await post(holding.hono, AI_ROUTES.approval, answer(held.held))).status).toBe(200);
      expect(holding.started()).toBe(0);
      const resumed = aiEvents(await lines(await chat(holding.hono, resumeOf(held.held))));
      const forCall = resumed.filter((e) => e.toolCallId === held.held.toolCallId);
      expect(forCall.map((e) => e.type)).toEqual(['tool_call', 'tool_result']);
      // It ran (the test executor answers every run with a failure), rather than being refused or held.
      expect((forCall[1]?.output as { status?: string }).status).toBe('failed');
      expect(resumed.map((e) => e.type)).not.toContain('approval_required');
      expect(holding.started()).toBe(1);
      for (const event of resumed) AiEventSchema.parse(event);

      // A second resume of the same call runs nothing and mints no fresh approval card.
      const again = aiEvents(await lines(await chat(holding.hono, resumeOf(held.held))));
      expect(again.find((e) => e.type === 'tool_result')).toMatchObject({
        ok: false,
        output: { status: 'refused', code: AI_APPROVAL_SPENT },
      });
      expect(again.map((e) => e.type)).not.toContain('approval_required');
      expect(holding.started()).toBe(1);
      // A second click on the card explains the call was already answered.
      expect(await post(holding.hono, AI_ROUTES.approval, answer(held.held))).toMatchObject({
        status: 409,
        body: { code: AI_APPROVAL_ANSWERED },
      });
    });

    it('control: a resume with no approval runs nothing', async () => {
      const { hono, started } = flow(OPEN, { chat: proposeOnce() });
      const held = await pendingApproval(hono);
      const events = aiEvents(await lines(await chat(hono, resumeOf(held))));
      expect(events.find((e) => e.type === 'tool_result')).toMatchObject({
        ok: false,
        output: { code: AI_APPROVAL_SPENT },
      });
      expect(started()).toBe(0);
    });
  });

  describe('background tasks', () => {
    /** A model that proposes the command, then proposes it again once the task resumes, then answers. */
    const proposingTwice = () =>
      new MockLanguageModelV4({
        doStream: [
          toolCallStep('repo_trim', { ref: 'shop:trial' }),
          toolCallStep('repo_trim', { ref: 'shop:trial' }, 'call-2'),
          textStep('Done.'),
        ],
      });

    const startTask = (hono: Hono, conversationId: string, init: RequestInit = {}) =>
      hono.request(AI_ROUTES.tasks, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${OWNER_TOKEN}`,
        },
        body: JSON.stringify({ ...CHAT, conversationId }),
        ...init,
      });

    const taskOf = async (hono: Hono, conversationId: string) => {
      const response = await hono.request(`${AI_ROUTES.tasks}/${conversationId}`, {
        headers: { authorization: `Bearer ${OWNER_TOKEN}` },
      });
      return {
        status: response.status,
        body: (await response.json()) as Record<string, unknown>,
      };
    };

    const settle = async (hono: Hono, conversationId: string, state: string) => {
      await soon(async () => expect((await taskOf(hono, conversationId)).body.state).toBe(state));
    };

    const heldOf = async (hono: Hono, conversationId: string) => {
      const events = ((await taskOf(hono, conversationId)).body.events ?? []) as Record<
        string,
        unknown
      >[];
      return events.find((e) => e.type === 'approval_required') as {
        approvalToken: string;
        toolCallId: string;
        command: object;
      };
    };

    it('keeps running after the client disconnects, pauses on the held command, and runs it only once approved', async () => {
      const { hono, started } = flow(OPEN, {
        chat: { createModel: proposingTwice },
      });
      const client = new AbortController();
      const accepted = await startTask(hono, 'task-1', {
        signal: client.signal,
      });
      expect(accepted.status).toBe(202);
      client.abort();
      await settle(hono, 'task-1', 'needs_approval');
      expect(started()).toBe(0);
      const held = await heldOf(hono, 'task-1');
      const approved = await post(
        hono,
        AI_ROUTES.approval,
        answer(held, { conversationId: 'task-1' })
      );
      expect(approved.status).toBe(200);
      await settle(hono, 'task-1', 'succeeded');
      expect(started()).toBe(1);
    });

    it('ends a rejected task cancelled and never runs the held command', async () => {
      const { hono, started } = flow(OPEN, {
        chat: { createModel: proposingTwice },
      });
      await startTask(hono, 'task-1');
      await settle(hono, 'task-1', 'needs_approval');
      const held = await heldOf(hono, 'task-1');
      await post(
        hono,
        AI_ROUTES.approval,
        answer(held, { conversationId: 'task-1', decision: 'reject' })
      );
      await settle(hono, 'task-1', 'cancelled');
      expect(started()).toBe(0);
    });

    it('refuses a third live task, and takes one again once a task is cancelled', async () => {
      const { hono } = flow(OPEN, { chat: { createModel: proposingTwice } });
      for (const id of ['task-1', 'task-2']) {
        expect((await startTask(hono, id)).status).toBe(202);
        await settle(hono, id, 'needs_approval');
      }
      const third = await startTask(hono, 'task-3');
      expect(third.status).toBe(429);
      expect(await third.json()).toMatchObject({ code: 'AI_TASK_LIMIT' });
      const cancelled = await post(hono, `${AI_ROUTES.tasks}/task-1/cancel`, {});
      expect(cancelled.status).toBe(200);
      expect((await startTask(hono, 'task-3')).status).toBe(202);
    });

    it('answers 404 for a task that does not exist', async () => {
      const { hono } = flow(OPEN, { chat: { createModel: proposingTwice } });
      await startTask(hono, 'task-1');
      expect((await taskOf(hono, 'task-unknown')).status).toBe(404);
    });
  });

  describe('a change to an original, where the organization has no policy', () => {
    const starting = () =>
      new MockLanguageModelV4({
        doStream: [toolCallStep('repo_up', { ref: 'shop' }), textStep('Done.')],
      });
    const approveBy = (
      hono: Hono,
      held: Parameters<typeof answer>[0],
      more: Record<string, unknown>
    ) => post(hono, AI_ROUTES.approval, answer(held, more), LEG_TOKEN);

    it("runs it once on the person's passkey, and never without one", async () => {
      const { hono, started } = flow(null, { chat: { createModel: starting } });
      const held = await pendingApproval(hono);
      expect(held.command).toMatchObject({ pathKey: 'repo up', positionals: { ref: 'shop' } });
      expect((await approveBy(hono, held, {})).body).toMatchObject({
        code: AI_APPROVAL_STEPUP_REQUIRED,
      });
      expect(started()).toBe(0);
      // What stood on the card is what was approved: another command does not pass on it.
      const other = {
        pathKey: 'repo up',
        params: { 'no-start': true },
        positionals: { ref: 'shop' },
      };
      const swapped = { stepUpMethod: 'passkey', command: other };
      expect((await approveBy(hono, held, swapped)).status).toBe(409);
      expect((await approveBy(hono, held, { stepUpMethod: 'passkey' })).status).toBe(200);
      // The same call again: it runs on that approval, and the one after it asks anew.
      const typesOf = async () => (await turnEvents(hono)).map(({ type }) => type);
      expect(await typesOf()).not.toContain('approval_required');
      expect(started()).toBe(1);
      expect(await typesOf()).toContain('approval_required');
      expect(started()).toBe(1);
    });

    it('refuses it to a task, which goes on without anybody', async () => {
      const { hono, started } = flow(null, { chat: { createModel: starting } });
      const held = await pendingApproval(hono);
      await approveBy(hono, held, { stepUpMethod: 'passkey' });
      const task = await post(hono, AI_ROUTES.tasks, CHAT);
      expect(task.status).toBe(202);
      const state = async () => {
        const read = await hono.request(`${AI_ROUTES.tasks}/${CHAT.conversationId}`, {
          headers: { authorization: `Bearer ${OWNER_TOKEN}` },
        });
        return (await read.json()) as { state: string; events?: { type: string }[] };
      };
      await vi.waitFor(async () => expect((await state()).state).not.toBe('running'), {
        timeout: 20_000,
      });
      expect((await state()).events?.map(({ type }) => type)).not.toContain('approval_required');
      expect(started()).toBe(0);
    });
  });

  it('refuses a forged token, and runs nothing', async () => {
    const { hono, started } = flow();
    const held = await pendingApproval(hono);
    const forged = { ...held, approvalToken: 'A'.repeat(43) };
    const refused = await post(hono, AI_ROUTES.approval, answer(forged));
    expect(refused).toMatchObject({
      status: 404,
      body: { code: AI_APPROVAL_UNKNOWN },
    });
    await turnEvents(hono);
    expect(started()).toBe(0);
  });

  it('refuses a reused token', async () => {
    const { hono } = flow();
    const held = await pendingApproval(hono);
    expect((await post(hono, AI_ROUTES.approval, answer(held))).status).toBe(200);
    const replay = await post(hono, AI_ROUTES.approval, answer(held));
    expect(replay).toMatchObject({
      status: 409,
      body: { code: AI_APPROVAL_ANSWERED },
    });
  });

  it('refuses a token presented for another command, and keeps it for its own', async () => {
    const { hono, started } = flow();
    const held = await pendingApproval(hono);
    const other = answer(held, {
      command: { pathKey: 'repo trim', params: {}, positionals: { ref: 'shop' } },
      stepUpMethod: 'passkey',
    });
    const refused = await post(hono, AI_ROUTES.approval, other, LEG_TOKEN);
    expect(refused).toMatchObject({
      status: 409,
      body: { code: AI_APPROVAL_COMMAND_MISMATCH },
    });
    await turnEvents(hono);
    expect(started()).toBe(0);
    expect((await post(hono, AI_ROUTES.approval, answer(held))).status).toBe(200);
  });

  it('refuses a token presented for another conversation or tool call', async () => {
    const { hono } = flow();
    const held = await pendingApproval(hono);
    const elsewhere = await post(
      hono,
      AI_ROUTES.approval,
      answer(held, { conversationId: 'conv-2' })
    );
    expect(elsewhere).toMatchObject({
      status: 404,
      body: { code: AI_APPROVAL_UNKNOWN },
    });
    const otherCall = await post(hono, AI_ROUTES.approval, answer(held, { toolCallId: 'call-9' }));
    expect(otherCall).toMatchObject({
      status: 404,
      body: { code: AI_APPROVAL_UNKNOWN },
    });
  });

  it('runs in a copy without a question what the signed table frees there, and asks for a shell command', async () => {
    const { hono, started } = flow();
    toolOf = { name: 'repo_up', input: { ref: 'shop:trial' } };
    expect((await turnEvents(hono)).map((e) => e.type)).not.toContain('approval_required');
    expect(started()).toBe(1);
    toolOf = { name: 'repo_exec', input: { ref: 'shop:trial', cmd: 'ls' } };
    expect((await turnEvents(hono)).map((e) => e.type)).toContain('approval_required');
    expect(started()).toBe(1);
  });

  it('leaves no grant behind a rejection', async () => {
    const { hono, audited, started } = flow();
    const held = await pendingApproval(hono);
    const rejected = await post(hono, AI_ROUTES.approval, answer(held, { decision: 'reject' }));
    expect(rejected.status).toBe(200);
    expect(audited).toContainEqual({
      commandPath: 'ai approval repo trim',
      success: false,
    });
    expect((await turnEvents(hono)).map((e) => e.type)).toContain('approval_required');
    expect(started()).toBe(0);
  });

  it('withdraws an approval whose audit record cannot be delivered', async () => {
    const { hono, started } = flow(OPEN, { failApprovalAudit: true });
    const held = await pendingApproval(hono);
    expect((await post(hono, AI_ROUTES.approval, answer(held))).status).toBe(500);
    expect((await turnEvents(hono)).map((e) => e.type)).toContain('approval_required');
    expect(started()).toBe(0);
  });

  describe('conversation allowances (operator asks 2026-11-30)', () => {
    interface ListedAllowance {
      id: string;
      pathKey: string;
      repos: string[] | '*';
      createdAt: string;
    }
    const listOf = async (hono: Hono) => {
      const listed = await post(hono, AI_ROUTES.approvals, {
        conversationId: CHAT.conversationId,
      });
      expect(listed.status).toBe(200);
      return listed.body as {
        approved: {
          toolCallId: string;
          pathKey: string;
          repo: string | null;
        }[];
        allowances: ListedAllowance[];
      };
    };

    it("don't ask on this copy: other commands on it run, another copy, a loss and an original still ask", async () => {
      const { hono, started } = flow();
      const held = await pendingApproval(hono);
      const approved = await post(
        hono,
        AI_ROUTES.approval,
        answer(held, { remember: { repos: ['shop:trial'], hours: 2 } })
      );
      expect(approved.status).toBe(200);
      expect(approved.body).toMatchObject({
        allowance: { pathKey: 'dont-ask/2', repos: ['shop:trial'] },
      });
      const listed = await listOf(hono);
      expect(listed.approved).toMatchObject([
        { toolCallId: held.toolCallId, pathKey: 'repo trim', repo: 'shop:trial' },
      ]);
      expect(listed.allowances).toMatchObject([{ pathKey: 'dont-ask/2', repos: ['shop:trial'] }]);
      await turnEvents(hono); // consumes the grant
      toolOf = { name: 'repo_exec', input: { ref: 'shop:trial', cmd: 'ls' } };
      const unasked = await turnEvents(hono);
      expect(unasked.map((e) => e.type)).not.toContain('approval_required');
      // The page marks what ran on the permission; the model reads nothing of it.
      expect(unasked.find((e) => e.type === 'tool_result')).toMatchObject({
        output: { unasked: true },
      });
      expect(started()).toBe(2);
      for (const asks of [
        { name: 'repo_trim', input: { ref: 'shop:other' } },
        { name: 'repo_down', input: { ref: 'shop:trial' } },
      ]) {
        toolOf = asks;
        const types = (await turnEvents(hono)).map((e) => e.type);
        expect(types, JSON.stringify(asks)).toContain('approval_required');
      }
      // An original is not reached at all: this caller has no opt-in for one.
      toolOf = { name: 'repo_trim', input: { ref: 'shop' } };
      await turnEvents(hono);
      expect(started()).toBe(2);
    });

    it('an organization that disabled Skip gets no permission kept, and none handed in counts', async () => {
      const { hono, started } = flow({
        ...OPEN,
        defaults: { ...OPEN.defaults, aiModesDisabled: ['skip'] },
      });
      const held = await pendingApproval(hono);
      const remember = { repos: ['shop:trial'], hours: 1 };
      const approved = await post(hono, AI_ROUTES.approval, answer(held, { remember }));
      expect(approved.body).not.toHaveProperty('allowance');
      await turnEvents(hono); // consumes the grant
      const allowance = {
        id: 'al-1',
        pathKey: 'dont-ask/1',
        repos: ['shop:trial'],
        createdAt: new Date().toISOString(),
      };
      const turn = aiEvents(await lines(await legChat(hono, { ...CHAT, allowances: [allowance] })));
      expect(turn.map((e) => e.type)).toContain('approval_required');
      expect(started()).toBe(1);
    });

    it('keeps no permission for another copy than the card names', async () => {
      const { hono } = flow();
      const held = await pendingApproval(hono);
      const remember = { repos: ['shop:other'], hours: 1 };
      const approved = await post(hono, AI_ROUTES.approval, answer(held, { remember }));
      expect(approved.status).toBe(200);
      expect(approved.body).not.toHaveProperty('allowance');
      expect((await listOf(hono)).allowances).toEqual([]);
    });

    it('an allowance from one turn holds in a later turn after an executor restart, from the list the account hands in', async () => {
      const first = flow();
      const held = await pendingApproval(first.hono);
      const approved = await post(
        first.hono,
        AI_ROUTES.approval,
        answer(held, { remember: { repos: ['shop:trial'], hours: 1 } })
      );
      const { allowance } = approved.body as { allowance: ListedAllowance };
      expect(allowance).toMatchObject({ pathKey: 'dont-ask/1', repos: ['shop:trial'] });

      // A restart: a fresh executor (fresh store and ledger) holds nothing of the earlier turn.
      const restarted = flow();
      toolOf = { name: 'repo_trim', input: { ref: 'shop:trial' } };
      expect((await turnEvents(restarted.hono)).map((e) => e.type)).toContain('approval_required');
      expect(restarted.started()).toBe(0);
      // The account hands the conversation's allowances to the turn, and the call runs on it.
      const turn = aiEvents(
        await lines(await legChat(restarted.hono, { ...CHAT, allowances: [allowance] }))
      );
      expect(turn.map((e) => e.type)).not.toContain('approval_required');
      expect(restarted.started()).toBe(1);
      expect((await listOf(restarted.hono)).allowances).toEqual([allowance]);
      // A list without it (revoked at the account) replaces what the executor held.
      const revoked = aiEvents(
        await lines(await legChat(restarted.hono, { ...CHAT, allowances: [] }))
      );
      expect(revoked.map((e) => e.type)).toContain('approval_required');
      expect(restarted.started()).toBe(1);
    });

    it('a background task on a restarted executor runs on the allowances the account hands in, under the run id the account minted', async () => {
      const first = flow();
      const held = await pendingApproval(first.hono);
      const approved = await post(
        first.hono,
        AI_ROUTES.approval,
        answer(held, { remember: { repos: ['shop:trial'], hours: 1 } })
      );
      const { allowance } = approved.body as { allowance: ListedAllowance };

      const begun: { pathKey: string; runId?: string }[] = [];
      const runIndex = {
        begin: (run: { pathKey: string; runId?: string }) => {
          begun.push(run);
          return {
            runId: run.runId ?? 'minted',
            step: () => undefined,
            job: () => undefined,
            end: () => Promise.resolve(),
          };
        },
        endJob: () => Promise.resolve(),
      } as unknown as ServeDeps['runIndex'];
      const restarted = flow(OPEN, { runIndex });
      toolOf = { name: 'repo_trim', input: { ref: 'shop:trial' } };
      const taskId = '6f1c2a9e-4b7d-4c1e-9a2b-3d4e5f60718a';
      // The account's start (console-ai.ts taskExecutorBody): one user message, the task id, the stored allowances.
      const accepted = await post(
        restarted.hono,
        AI_ROUTES.tasks,
        {
          conversationId: 'task-1',
          messages: [
            {
              role: 'user',
              content: 'Investigate shop:trial.\n{"context":{"kind":"repo"}}',
            },
          ],
          taskId,
          allowances: [allowance],
        },
        LEG_TOKEN
      );
      expect(accepted.status).toBe(202);
      await soon(async () => {
        const read = await restarted.hono.request(`${AI_ROUTES.tasks}/task-1`, {
          headers: { authorization: `Bearer ${OWNER_TOKEN}` },
        });
        expect(((await read.json()) as { state: string }).state).toBe('succeeded');
      });
      expect(restarted.started()).toBe(1);
      expect(begun).toContainEqual(expect.objectContaining({ pathKey: 'ai.task', runId: taskId }));
    });

    it('ending a permission makes the next call ask again', async () => {
      const { hono, started } = flow();
      const held = await pendingApproval(hono);
      expect(
        (
          await post(
            hono,
            AI_ROUTES.approval,
            answer(held, { remember: { repos: ['shop:trial'], hours: 1 } })
          )
        ).status
      ).toBe(200);
      const [allowance] = (await listOf(hono)).allowances;
      expect(allowance).toMatchObject({ pathKey: 'dont-ask/1', repos: ['shop:trial'] });
      await turnEvents(hono);
      toolOf = { name: 'repo_exec', input: { ref: 'shop:trial', cmd: 'ls' } };
      expect((await turnEvents(hono)).map((e) => e.type)).not.toContain('approval_required');
      expect(started()).toBe(2);

      const revoked = await post(hono, AI_ROUTES.allowanceRevoke, {
        conversationId: CHAT.conversationId,
        allowanceId: allowance?.id,
      });
      expect(revoked).toMatchObject({ status: 200, body: { allowances: [] } });
      expect((await turnEvents(hono)).map((e) => e.type)).toContain('approval_required');
      expect(started()).toBe(2);
      const again = await post(hono, AI_ROUTES.allowanceRevoke, {
        conversationId: CHAT.conversationId,
        allowanceId: allowance?.id,
      });
      expect(again).toMatchObject({
        status: 404,
        body: { code: AI_ALLOWANCE_UNKNOWN },
      });
    });

    it('refuses the retired forms, a set without an end or of several repos, and other hours', async () => {
      const { hono } = flow();
      const held = await pendingApproval(hono);
      const repos = ['shop:trial'];
      for (const remember of [
        'repo',
        { repos },
        { repos: '*', hours: 1 },
        { repos: [], hours: 1 },
        { repos: [...repos, 'shop:other'], hours: 1 },
        { repos, hours: 3 },
        { repos, hours: 24 },
      ]) {
        expect((await post(hono, AI_ROUTES.approval, answer(held, { remember }))).status).toBe(400);
      }
    });

    it('control: an approval that asks for no allowance lists the approval and keeps none', async () => {
      const { hono, started } = flow();
      const held = await pendingApproval(hono);
      const approved = await post(hono, AI_ROUTES.approval, answer(held));
      expect(approved.status).toBe(200);
      expect(approved.body).not.toHaveProperty('allowance');
      expect((await listOf(hono)).allowances).toEqual([]);
      expect((await listOf(hono)).approved).toHaveLength(1);
      await turnEvents(hono);
      expect((await turnEvents(hono)).map((e) => e.type)).toContain('approval_required');
      expect(started()).toBe(1);
    });

    it('keeps no allowance for a destructive command, so it still asks every time', async () => {
      const { hono, started } = flow();
      toolOf = { name: 'repo_down', input: { ref: 'shop:trial' } };
      const held = await pendingApproval(hono);
      const approved = await post(
        hono,
        AI_ROUTES.approval,
        answer(held, { remember: { repos: ['shop:trial'], hours: 1 }, stepUpMethod: 'passkey' }),
        LEG_TOKEN
      );
      expect(approved.status).toBe(200);
      expect(approved.body).not.toHaveProperty('allowance');
      expect((await listOf(hono)).allowances).toEqual([]);
      await turnEvents(hono);
      expect((await turnEvents(hono)).map((e) => e.type)).toContain('approval_required');
      expect(started()).toBe(1);
    });

    it('a handed-in allowance never reaches a destructive hold', async () => {
      const { hono, started } = flow();
      toolOf = { name: 'repo_down', input: { ref: 'shop:trial' } };
      const allowance = {
        id: 'al-1',
        pathKey: 'dont-ask/8',
        repos: ['shop:trial'],
        createdAt: new Date().toISOString(),
      };
      const turn = aiEvents(await lines(await legChat(hono, { ...CHAT, allowances: [allowance] })));
      expect(turn.map((e) => e.type)).toContain('approval_required');
      expect(started()).toBe(0);
    });

    it('refuses allowances a member token hands in itself, and runs nothing on them', async () => {
      const { hono, started } = flow();
      toolOf = { name: 'repo_trim', input: { ref: 'shop:other' } };
      const allowance = {
        id: 'al-forged',
        pathKey: 'dont-ask/8',
        repos: ['shop:other'],
        createdAt: new Date().toISOString(),
      };
      const refused = await chat(hono, { ...CHAT, allowances: [allowance] });
      expect(refused.status).toBe(403);
      expect(await refused.json()).toMatchObject({
        code: AI_FIELD_NOT_ATTESTED,
      });
      const task = await post(hono, AI_ROUTES.tasks, {
        conversationId: 'task-1',
        messages: [{ role: 'user', content: 'Investigate.' }],
        allowances: [allowance],
      });
      expect(task).toMatchObject({
        status: 403,
        body: { code: AI_FIELD_NOT_ATTESTED },
      });
      expect((await listOf(hono)).allowances).toEqual([]);
      expect(started()).toBe(0);
      // Control: the same list from the account's own leg runs the call without asking.
      const turn = aiEvents(await lines(await legChat(hono, { ...CHAT, allowances: [allowance] })));
      expect(turn.map((e) => e.type)).not.toContain('approval_required');
      expect(started()).toBe(1);
    });
  });

  it('runs a caution command in Skip mode, and still holds a destructive one', async () => {
    const { hono, store, started } = flow();
    store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
    await turnEvents(hono);
    expect(started()).toBe(1);
    toolOf = { name: 'repo_down', input: { ref: 'shop:trial' } };
    const held = await pendingApproval(hono);
    expect(held.risk).toBe('destructive');
    expect(started()).toBe(1);
  });

  /** A policy that admits originals leaves only the agent's opt-in open, which the person gives per command. */
  const GRAND_OK: PolicyDocument = {
    ...OPEN,
    defaults: { ...OPEN.defaults, allowGrandRepos: true },
  };
  const CREATE = { name: 'repo_create', input: { name: 'billing', machine: 'm1', size: '1G' } };

  it('holds the making of an original for its approval in Skip mode too, and refuses it at the ceiling', async () => {
    const open = flow(GRAND_OK);
    open.store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
    toolOf = CREATE;
    const held = await turnEvents(open.hono);
    expect(held.find((e) => e.type === 'approval_required')).toMatchObject({
      code: 'ORIGINAL_NEEDS_APPROVAL',
      risk: 'grand',
      card: { subject: 'original', name: 'billing' },
    });
    expect(open.started()).toBe(0);

    const closed = flow(OPEN);
    closed.store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
    const refused = await turnEvents(closed.hono);
    expect(refused.map((e) => e.type)).not.toContain('approval_required');
    expect(refused.find((e) => e.type === 'tool_result')).toMatchObject({
      ok: false,
      output: { status: 'refused', code: 'GRAND_REPO_DENIED' },
    });
    expect(closed.started()).toBe(0);
  });

  it('runs it once after a passkey approval, and never on a click without one', async () => {
    const { hono, started } = flow(GRAND_OK);
    toolOf = CREATE;
    const held = await pendingApproval(hono);
    expect((await post(hono, AI_ROUTES.approval, answer(held))).status).toBe(403);
    expect((await turnEvents(hono)).map((e) => e.type)).toContain('approval_required');
    expect(started()).toBe(0);
    const again = await pendingApproval(hono);
    const tapped = answer(again, { stepUpMethod: 'passkey' });
    expect((await post(hono, AI_ROUTES.approval, tapped, LEG_TOKEN)).status).toBe(200);
    expect((await turnEvents(hono)).map((e) => e.type)).not.toContain('approval_required');
    expect(started()).toBe(1);
  });

  it('reads a mode the policy disabled as Ask', async () => {
    const { hono, store, started } = flow({
      ...OPEN,
      defaults: { ...OPEN.defaults, aiModesDisabled: ['skip'] },
    });
    store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
    const held = await pendingApproval(hono);
    expect(held.reason).toContain('Ask mode');
    expect(started()).toBe(0);
  });

  it('asks the judge in Auto mode, and holds what it blocks', async () => {
    let verdict: 'allow' | 'block' = 'allow';
    const seen: unknown[] = [];
    const { hono, store, started } = flow(OPEN, {
      judge: (_profile, input) => {
        seen.push(input);
        return Promise.resolve({ verdict, reason: 'because' });
      },
    });
    store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'auto');
    await turnEvents(hono);
    expect(started()).toBe(1);
    expect(seen[0]).toMatchObject({
      command: { pathKey: 'repo trim', argv: ['repo', 'trim', 'shop:trial'] },
    });
    verdict = 'block';
    const held = await pendingApproval(hono);
    expect(held.reason).toContain('judge');
    expect(started()).toBe(1);
  });

  it('records each judge verdict, the fallback to Ask, and the mode changes', async () => {
    let verdict: 'allow' | 'block' = 'allow';
    const { hono, store, audited, requestIds } = flow(OPEN, {
      judge: () => Promise.resolve({ verdict, reason: 'because' }),
    });
    store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'auto');
    await turnEvents(hono);
    verdict = 'block';
    for (let i = 0; i < 3; i += 1) await turnEvents(hono);
    const paths = audited.map((a) => `${a.commandPath}:${a.success}`);
    expect(paths.filter((p) => p === 'ai judge repo trim:true')).toHaveLength(1);
    expect(paths.filter((p) => p === 'ai judge repo trim:false')).toHaveLength(3);
    expect(paths.filter((p) => p === 'ai mode ask:true')).toHaveLength(1);
    // Every judge record and the fallback carry the tool call's request id, which joins them to the run.
    for (const path of ['ai judge repo trim', 'ai mode ask']) {
      const ids = requestIds.get(path) ?? [];
      expect(ids.length).toBeGreaterThan(0);
      expect(ids.every((id) => id === `${CHAT.conversationId}:call-1`)).toBe(true);
    }
    await post(hono, AI_ROUTES.mode, {
      conversationId: CHAT.conversationId,
      mode: 'skip',
    });
    await post(hono, AI_ROUTES.mode, {
      conversationId: CHAT.conversationId,
      mode: 'skip',
    });
    expect(audited.filter((a) => a.commandPath === 'ai mode skip')).toHaveLength(1);
  });

  it('puts the mode back when its record cannot be delivered, and answers the failure', async () => {
    const { hono, store, audited } = flow(OPEN, {
      failAudit: (p) => p.startsWith('ai mode'),
    });
    const refused = await post(hono, AI_ROUTES.mode, {
      conversationId: CHAT.conversationId,
      mode: 'skip',
    });
    expect(refused.status).toBe(500);
    expect(store.get(OWNER_PRINCIPAL, CHAT.conversationId)).toBe('ask');
    expect(audited).toEqual([]);
  });

  it('fails a call whose judge record cannot be delivered, and still ships the fallback to Ask', async () => {
    const sink: { failJudge: boolean } = { failJudge: false };
    const { hono, store, audited, started } = flow(OPEN, {
      judge: () => Promise.resolve({ verdict: 'block', reason: 'because' }),
      failAudit: (p) => sink.failJudge && p.startsWith('ai judge'),
    });
    store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'auto');
    await turnEvents(hono);
    await turnEvents(hono);
    sink.failJudge = true;
    const events = await turnEvents(hono);
    expect(events.find((e) => e.type === 'tool_result')).toMatchObject({
      ok: false,
    });
    expect(started()).toBe(0);
    expect(store.get(OWNER_PRINCIPAL, CHAT.conversationId)).toBe('ask');
    expect(audited.filter((a) => a.commandPath === 'ai mode ask')).toHaveLength(1);
  });

  it('warns when the fallback to Ask cannot be recorded either, and still fails the call', async () => {
    const warn = vi.spyOn(outputService, 'warn').mockImplementation(() => undefined);
    try {
      const sink: { down: boolean } = { down: false };
      const { hono, store, started } = flow(OPEN, {
        judge: () => Promise.resolve({ verdict: 'block', reason: 'because' }),
        failAudit: (p) => sink.down && (p.startsWith('ai judge') || p.startsWith('ai mode')),
      });
      store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'auto');
      await turnEvents(hono);
      await turnEvents(hono);
      // Control: while the sink is up, the fallback is recorded and nothing is warned.
      expect(warn).not.toHaveBeenCalled();
      sink.down = true;
      const events = await turnEvents(hono);
      expect(events.find((e) => e.type === 'tool_result')).toMatchObject({
        ok: false,
      });
      expect(started()).toBe(0);
      expect(store.get(OWNER_PRINCIPAL, CHAT.conversationId)).toBe('ask');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain('mode record could not be delivered');
    } finally {
      warn.mockRestore();
    }
  });

  it('says that a started job still runs once the answer window passes, never that it ended', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { hono, store } = flow(OPEN, {
        executor: {
          execute: (options) =>
            new Promise(() => {
              options.onJobStarted?.('job-7', options.machineName);
            }),
        },
      });
      store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
      const turn = Promise.resolve(chat(hono)).then((response) => lines(response));
      for (let i = 0; i < 40; i += 1) await vi.advanceTimersByTimeAsync(10_000);
      const events = aiEvents(await turn);
      expect(events.find((e) => e.type === 'tool_result')).toMatchObject({
        ok: false,
        running: true,
        output: {
          status: 'running',
          job: { id: 'job-7', machine: 'm1' },
          runId: expect.stringContaining(CHAT.conversationId),
        },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('follows a tool run handed back as a detached job through the route helpers, on the chat session', async () => {
    const begun: {
      pathKey: string;
      runId?: string;
      followJob?: JobFollower;
    }[] = [];
    type JobFollower = (jobId: string, machine: string | undefined) => Promise<unknown>;
    const runIndex = {
      begin: (run: { pathKey: string; runId?: string; followJob?: JobFollower }) => {
        begun.push(run);
        return {
          runId: run.runId ?? 'minted',
          step: () => undefined,
          job: () => undefined,
          end: () => Promise.resolve(),
        };
      },
      endJob: () => Promise.resolve(),
    } as unknown as ServeDeps['runIndex'];
    const followJob = vi.fn(() => Promise.resolve({ state: 'succeeded' as const, exitCode: 0 }));
    const { hono, store } = flow(OPEN, {
      runIndex,
      followJob,
      executor: {
        execute: (options) => {
          options.onJobStarted?.('job-9', options.machineName);
          return Promise.resolve({
            success: true,
            exitCode: 0,
            durationMs: 1,
            jobId: 'job-9',
            state: 'running',
          });
        },
      },
    });
    store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
    await turnEvents(hono);
    const run = begun.find((r) => r.pathKey === 'repo trim');
    expect(run?.followJob).toBeTypeOf('function');
    expect(await run?.followJob?.('job-9', 'm1')).toEqual({
      state: 'succeeded',
      exitCode: 0,
    });
    expect(followJob).toHaveBeenCalledWith(
      expect.objectContaining({ userId: OWNER_PRINCIPAL.userId }),
      undefined,
      'job-9',
      'm1',
      expect.anything()
    );
  });

  it('warns when the cancel of a job cannot be recorded, and does not cancel it', async () => {
    const warn = vi.spyOn(outputService, 'warn').mockImplementation(() => undefined);
    const cancelled: string[] = [];
    let announce: () => void = () => undefined;
    const announced = new Promise<void>((resolve) => {
      announce = resolve;
    });
    try {
      const { hono, store } = flow(OPEN, {
        failAudit: (p) => p === 'job cancel',
        executor: {
          execute: (options) =>
            new Promise(() => {
              options.onJobStarted?.('job-1', options.machineName);
              announce();
            }),
        },
        chat: {
          cancelJob: (_machine, jobId) => {
            cancelled.push(jobId);
            return Promise.resolve();
          },
        },
      });
      store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
      const abort = new AbortController();
      await chat(hono, CHAT, { signal: abort.signal });
      await announced;
      abort.abort();
      await soon(() =>
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('job job-1 on m1'))
      );
      expect(cancelled).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });

  it('records the refusal of a destructive approval that names no step-up', async () => {
    toolOf = { name: 'repo_delete', input: { ref: 'shop:trial' } };
    const { hono, audited } = flow();
    const held = await pendingApproval(hono);
    const refused = await post(hono, AI_ROUTES.approval, answer(held));
    expect(refused.status).toBe(403);
    expect(audited).toContainEqual({
      commandPath: 'ai refusal repo delete',
      success: false,
    });
  });

  it('records the refusal of a mode the policy disabled', async () => {
    const { hono, audited } = flow({
      version: 1,
      defaults: { commands: { allow: ['*'] }, aiModesDisabled: ['auto'] },
    });
    const refused = await post(hono, AI_ROUTES.mode, {
      conversationId: CHAT.conversationId,
      mode: 'auto',
    });
    expect(refused.status).toBe(403);
    expect(audited).toEqual([{ commandPath: 'ai refusal', success: false }]);
  });

  /** The account's conversation store as `POST /console/ai/messages` keeps it: a row per conversation, replays no-ops. */
  function accountStore() {
    const rows = new Map<string, Record<string, unknown>[]>();
    const usage: Record<string, unknown>[] = [];
    const storeMessage = (write: Record<string, unknown>) => {
      const id = String(write.conversationId);
      const messages = rows.get(id) ?? [];
      if (messages.some((m) => m.messageId === write.messageId)) {
        return Promise.resolve(Response.json({ ok: true, created: false }));
      }
      if (write.parentId && !messages.some((m) => m.messageId === write.parentId)) {
        return Promise.resolve(Response.json({ code: 'AI_PARENT_MISSING' }, { status: 409 }));
      }
      rows.set(id, [...messages, write]);
      return Promise.resolve(Response.json({ ok: true, created: true }));
    };
    const fetchImpl = ((url: string | URL, init?: RequestInit) => {
      const write = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      // The turn's usage report (services/ai/usage.ts) rides the same account server.
      if (!String(url).endsWith('/console/ai/usage')) return storeMessage(write);
      usage.push(write);
      return Promise.resolve(Response.json({ ok: true, recorded: 1 }));
    }) as typeof fetch;
    const recording: AiChatRecording = {
      transcripts: new AiTranscripts(
        createAiRecorder({
          accountUrl: 'https://account.test',
          executorToken: 'rdt_executor',
          fetchImpl,
        })
      ),
      keyOf: () => ({
        cekGeneration: 1,
        key: () => Promise.resolve(new Uint8Array(32).fill(7)),
      }),
    };
    return { rows, usage, recording };
  }

  /**
   * The page's approval as the account route answers it (private/account/src/routes/console-ai.ts
   * `POST /conversations/:id/approvals`): a conversation the store holds no row for is a 404, and
   * one it holds is forwarded with the step-up the account judged and the `remember` flag.
   */
  function pageApproval(
    hono: Hono,
    rows: Map<string, unknown[]>,
    held: { approvalToken: string; toolCallId: string; command: object },
    remember?: { repos: string[]; hours: number }
  ) {
    if (!rows.has(CHAT.conversationId)) {
      return Promise.resolve({
        status: 404,
        body: { error: 'Conversation not found' },
      });
    }
    return post(hono, AI_ROUTES.approval, answer(held, remember === undefined ? {} : { remember }));
  }

  it('asks the model while the question is still being stored, and stores the answer after it', async () => {
    const { rows, recording } = accountStore();
    const order: string[] = [];
    let store: () => void = () => undefined;
    const isStored = new Promise<void>((resolve) => {
      store = resolve;
    });
    const { transcripts } = recording;
    const opening = transcripts.opening.bind(transcripts);
    vi.spyOn(transcripts, 'opening').mockImplementation(async (turn) => {
      await isStored;
      order.push('question stored');
      await opening(turn);
    });
    vi.spyOn(transcripts, 'reporting').mockReturnValue(transcripts);
    const model = new MockLanguageModelV4({
      doStream: () => {
        order.push('model asked');
        store();
        return Promise.resolve(textStep('Hello.'));
      },
    });
    const { hono } = flow(OPEN, { chat: { recording, createModel: () => model } });
    await turnEvents(hono);
    expect(order).toEqual(['model asked', 'question stored']);
    expect((rows.get(CHAT.conversationId) ?? []).map((m) => m.seq)).toEqual([0, 1]);
  });

  it('approves a held call from the page: the turn recorded the conversation the account looks up', async () => {
    const { rows, recording } = accountStore();
    const { hono, started } = flow(OPEN, { chat: { recording } });
    const held = await pendingApproval(hono);
    const stored = rows.get(CHAT.conversationId) ?? [];
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({
      conversationId: CHAT.conversationId,
      parentId: null,
      seq: 0,
      onBehalfOfTokenId: 'tok-owner',
      cekGeneration: 1,
    });
    expect(typeof stored[0]?.titleSealed).toBe('string');

    expect((await pageApproval(hono, rows, held, { repos: ['shop:trial'], hours: 1 })).status).toBe(
      200
    );
    const ran = await turnEvents(hono);
    expect(ran.map((e) => e.type)).not.toContain('approval_required');
    expect(started()).toBe(1);
    // The reply of the turn that ran is recorded under the user's message; the replayed message is not posted again.
    expect((rows.get(CHAT.conversationId) ?? []).map((m) => [m.seq, m.parentId])).toEqual([
      [0, null],
      [1, stored[0]?.messageId],
    ]);
  });

  /** A recording whose account server answers every message as the bench proxy egress refused it (2026-11-30). */
  function refusedStore(
    status = 403,
    body: Record<string, unknown> = {
      error: 'refused by the executor egress',
      reason: 'route-not-allowed',
    }
  ) {
    const posted: string[] = [];
    const usagePosted: string[] = [];
    const fetchImpl = ((url: string | URL) => {
      (String(url).endsWith('/console/ai/usage') ? usagePosted : posted).push(String(url));
      return Promise.resolve(Response.json(body, { status }));
    }) as typeof fetch;
    const recording: AiChatRecording = {
      transcripts: new AiTranscripts(
        createAiRecorder({
          accountUrl: 'https://account.test',
          executorToken: 'rdt_executor',
          fetchImpl,
        })
      ),
      keyOf: () => ({
        cekGeneration: 1,
        key: () => Promise.resolve(new Uint8Array(32).fill(7)),
      }),
    };
    return { posted, usagePosted, recording };
  }

  /** The warning cards a turn emitted about going unrecorded. */
  function unsavedCards(events: Record<string, unknown>[]) {
    return events.filter(
      (e) => e.type === 'present' && String(e.toolCallId).startsWith(UNRECORDED_CARD_ID)
    ) as {
      toolCallId: string;
      card: { type: string; tone: string; text: string };
    }[];
  }

  it('tells the page when the account server refuses the turn messages (the 2026-11-30 bench chat)', async () => {
    toolOf = { name: 'repo_list', input: {} };
    const { posted, recording } = refusedStore();
    const { hono } = flow(OPEN, { chat: { recording } });
    const events = await turnEvents(hono);
    expect(posted.length).toBeGreaterThan(0);
    const cards = unsavedCards(events);
    expect(cards.length).toBeGreaterThan(0);
    expect(cards[0]?.card).toMatchObject({ type: 'status', tone: 'warn' });
    expect(cards[0]?.card.text).toContain('403');
    expect(cards[0]?.card.text).toContain('route-not-allowed');
    // Each event still parses as the wire contract the page reads.
    for (const card of cards) expect(AiEventSchema.safeParse(card).success).toBe(true);
  });

  it.each([
    [
      'AI_STALE_CEK_GENERATION',
      'The message was sealed under CEK generation 1, but the store is at generation 2: the config key was rotated',
      'The message was sealed under CEK generation 1, but the store is at generation 2: the config key was rotated. Unlock the config again to save this conversation under the current key. (AI_STALE_CEK_GENERATION, HTTP 409)',
    ],
    [
      'AI_USER_STORAGE_FULL',
      "This user holds their share of the organization's stored AI messages; delete a conversation or wait for idle ones to expire",
      "This user holds their share of the organization's stored AI messages; delete a conversation or wait for idle ones to expire. (AI_USER_STORAGE_FULL, HTTP 409)",
    ],
    [
      'AI_ORG_STORAGE_FULL',
      'The organization holds its maximum of stored AI messages; delete a conversation or wait for idle ones to expire',
      'The organization holds its maximum of stored AI messages; delete a conversation or wait for idle ones to expire. (AI_ORG_STORAGE_FULL, HTTP 409)',
    ],
  ])(
    'tells the page in plain words when the store refuses the turn with %s',
    async (code, error, text) => {
      toolOf = { name: 'repo_list', input: {} };
      const { posted, recording } = refusedStore(409, { error, code });
      const { hono } = flow(OPEN, { chat: { recording } });
      const cards = unsavedCards(await turnEvents(hono));
      expect(posted.length).toBeGreaterThan(0);
      // One card, the account's sentence: the reply's refusal repeats the reason already told.
      expect(cards.map((c) => c.card.text)).toEqual([text]);
      for (const card of cards) expect(AiEventSchema.safeParse(card).success).toBe(true);
    }
  );

  it('tells the page when the session holds no key to seal the turn under', async () => {
    // A read of the live state, which fails here for a reason no error code names, so the classifier is asked.
    toolOf = { name: 'repo_status', input: { ref: 'shop:trial' } };
    const { posted, usagePosted, recording } = refusedStore();
    const keyless: AiChatRecording = {
      ...recording,
      keyOf: () => 'no CEK generation named',
    };
    const { hono } = flow(OPEN, { chat: { recording: keyless } });
    const cards = unsavedCards(await turnEvents(hono));
    expect(posted).toEqual([]);
    expect(cards.map((c) => c.card.text)).toEqual(['no CEK generation named']);
    // Usage needs no sealing key: it is reported for a turn that is not recorded, and a refusal of it shows no card.
    // The turn's report, and the one of the classifier its failed command asked.
    await soon(() => expect(usagePosted).toHaveLength(2));
  });

  it('fills a table from the result of the turn, and names the run whose card it belongs to', async () => {
    let handle = '';
    const model = new MockLanguageModelV4({
      doStream: (options) => {
        handle = /handle: (r\d+)/.exec(JSON.stringify(options.prompt))?.[1] ?? '';
        const card = { type: 'table', columns: ['Machine'], fields: ['name'], result: handle };
        return Promise.resolve(
          handle ? toolCallStep('present', { card }) : toolCallStep('machine_list', {})
        );
      },
    });
    const { hono } = flow(OPEN, { chat: { createModel: () => model } });
    const events = await turnEvents(hono);
    expect(handle).not.toBe('');
    const ran = events.find((e) => e.type === 'tool_call' && e.name === 'machine_list');
    const shown = events.find((e) => e.type === 'present');
    expect(shown).toMatchObject({
      card: {
        ...{ type: 'table', columns: ['Machine'] },
        run: { toolCallId: (ran as { toolCallId: string }).toolCallId, handle, filled: true },
      },
    });
    const { rows } = (shown as unknown as { card: { rows: string[][] } }).card;
    expect(rows.flat()).toEqual(Object.keys(fleetConfig(OPEN).resources?.machines ?? {}));
    // The model reads that its table is shown, and not its cells.
    expect(JSON.stringify(model.doStreamCalls.at(-1)?.prompt)).not.toContain('"filled"');
  });

  it('reports the turn usage once, after the turn, naming the profile and each model call', async () => {
    // A read of the live state, which fails here for a reason no error code names, so the classifier is asked.
    toolOf = { name: 'repo_status', input: { ref: 'shop:trial' } };
    const { usage, recording } = accountStore();
    const { hono } = flow(OPEN, { chat: { recording } });
    await turnEvents(hono);
    // The classifier its failed command asked reports first, on its own (ai-helper-usage.ts).
    await soon(() => expect(usage).toHaveLength(2));
    for (const report of usage) {
      expect(report).toMatchObject({
        conversationId: CHAT.conversationId,
        profile: 'main',
        format: profileOf('m').format,
        onBehalfOfTokenId: 'tok-owner',
      });
    }
    const outcomes = usage.map((r) => (r.calls as { outcome: string }[]).map((c) => c.outcome));
    expect(outcomes).toEqual([[expect.any(String)], ['ok', 'ok']]);
    expect(JSON.stringify(usage)).not.toContain(String(profileOf('m').key));
  });

  it('control: a turn the account server stores emits no warning card', async () => {
    toolOf = { name: 'repo_list', input: {} };
    const { rows, recording } = accountStore();
    const { hono } = flow(OPEN, { chat: { recording } });
    const events = await turnEvents(hono);
    expect(rows.get(CHAT.conversationId)?.length).toBeGreaterThan(0);
    expect(unsavedCards(events)).toEqual([]);
  });

  it('remembers the job of a tool call for the connection that the chat runs on', async () => {
    const startedJobs = new StartedJobs();
    const { hono, store } = flow(OPEN, {
      agentGrants: {
        acquire: () =>
          Promise.resolve({
            ...{ grantId: 'g1', principal: OWNER_PRINCIPAL, startedJobs },
            scope: { readOnly: false, machines: ['m1'] },
            overrides: { allowGrandRepos: false, allowClusterOps: false },
            config: { ...fleetConfig(OPEN), ai: aiOf('m') },
          }),
      } as unknown as ServeDeps['agentGrants'],
      executor: {
        execute: (options) => {
          options.onJobStarted?.('job-1', options.machineName);
          return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: '{}' });
        },
      },
    });
    store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
    await lines(await chat(hono, { ...CHAT, grant: { grantId: 'g1', secret: 'secret' } }));
    expect(startedJobs.has('job-1')).toBe(true);
    expect(startedJobs.has('job-2')).toBe(false);
  });

  it('masks a value for a connection, live and in the result, and shows a person what their own command prints', async () => {
    const value = `ghp_${'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'}`;
    const agentGrants = {
      acquire: () =>
        Promise.resolve({
          ...{ grantId: 'g1', principal: OWNER_PRINCIPAL, startedJobs: new StartedJobs() },
          scope: { readOnly: false },
          overrides: { allowGrandRepos: false, allowClusterOps: false },
          config: { ...fleetConfig(OPEN), ai: aiOf('m') },
        }),
    } as unknown as ServeDeps['agentGrants'];
    const { hono, store } = flow(OPEN, {
      agentGrants,
      executor: {
        execute: (options) => {
          options.onEvent?.({ type: 'log', level: 'info', msg: `token ${value}` } as never);
          const stdout = `before\ntoken ${value}\nafter`;
          return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout });
        },
      },
    });
    store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
    store.set(OWNER_PRINCIPAL, 'conv-own', 'skip');
    /** All lines of the turn, and the result of its command among them. */
    const heardOf = async (body: object) => {
      const all = await lines(await chat(hono, body));
      const results = all
        .map((line) => (line as { ai?: { type?: string; output?: object } }).ai)
        .filter((event) => event?.type === 'tool_result');
      return {
        live: JSON.stringify(all.filter((line) => (line as { kind?: string }).kind === 'event')),
        all: JSON.stringify(all),
        result: results[0]?.output as { raw?: string; redactions?: object[] } | undefined,
      };
    };
    const heard = await heardOf({ ...CHAT, grant: { grantId: 'g1', secret: 'secret' } });
    expect(heard.live).toContain('token ');
    expect(heard.all).not.toContain(value);
    // The rest of the text is there, and no mark says where a value stood in one that has none.
    expect(heard.result?.raw).toMatch(/^before\ntoken ⟦secret:\S+⟧\nafter/);
    expect(heard.result).not.toHaveProperty('redactions');

    const own = await heardOf({ ...CHAT, conversationId: 'conv-own' });
    expect(own.live).toContain(value);
    expect(own.result?.raw).toContain(value);
    // One mark for each place; the command says its text again in what it could not read.
    expect(own.result?.redactions?.length).toBe((own.result?.raw ?? '').split(value).length - 1);
  });

  it('cancels the machine job of a running tool call when the client aborts', async () => {
    const cancelled: [string, string][] = [];
    let announce: () => void = () => undefined;
    const announced = new Promise<void>((resolve) => {
      announce = resolve;
    });
    const { hono, store, audited } = flow(OPEN, {
      executor: {
        execute: (options) =>
          new Promise(() => {
            options.onJobStarted?.('job-1', options.machineName);
            announce();
          }),
      },
      chat: {
        cancelJob: (machine, jobId) => {
          cancelled.push([machine, jobId]);
          return Promise.resolve();
        },
      },
    });
    store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
    const abort = new AbortController();
    const response = await chat(hono, CHAT, { signal: abort.signal });
    expect(response.status).toBe(200);
    await announced;
    expect(cancelled).toEqual([]);
    abort.abort();
    await soon(() => expect(cancelled).toEqual([['m1', 'job-1']]));
    await soon(() =>
      expect(audited.filter((a) => a.commandPath === 'job cancel')).toEqual([
        { commandPath: 'job cancel', success: true, outcome: 'started' },
        { commandPath: 'job cancel', success: true },
      ])
    );
  });

  it('leaves a job alone that ran past the attach window when the client aborts', async () => {
    const cancelled: [string, string][] = [];
    let announce: () => void = () => undefined;
    const announced = new Promise<void>((resolve) => {
      announce = resolve;
    });
    const { hono, store, audited } = flow(OPEN, {
      executor: {
        execute: (options) =>
          new Promise(() => {
            options.onJobStarted?.('job-1', options.machineName);
            announce();
          }),
      },
      chat: {
        cancelJob: (machine, jobId) => {
          cancelled.push([machine, jobId]);
          return Promise.resolve();
        },
      },
    });
    store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
    const abort = new AbortController();
    const response = await chat(hono, CHAT, { signal: abort.signal });
    expect(response.status).toBe(200);
    await announced;
    expect(cancelled).toEqual([]);
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + JOB_ATTACH_WINDOW_MS + 1);
    abort.abort();
    await new Promise((resolve) => setTimeout(resolve, 50));
    clock.mockRestore();
    expect(cancelled).toEqual([]);
    expect(audited.filter((a) => a.commandPath === 'job cancel')).toEqual([]);
  });
});

describe('POST /v1/ai/chat bug-report offer (AF4 of PLAN-console-ai-feedback)', () => {
  const OWNER_PRINCIPAL = {
    orgId: 'org-1',
    teamId: null,
    userId: 'user-owner',
    userEmail: 'owner@example.com',
    orgRole: 'owner' as const,
  };
  const OPEN: PolicyDocument = {
    version: 1,
    defaults: { commands: { allow: ['*'] } },
  };
  const DRAFT = '{"message":"repo up crashed","stderrTail":"boom"}';

  /** One chat turn whose only tool run fails with `errorCode`; returns its AI events and the model calls made. */
  async function failedTurn(
    errorCode: string | undefined,
    extra: Record<string, unknown> = {},
    classifier = '{"offer":false,"reason":"not ours"}'
  ) {
    const store = new AiConversationStore();
    store.set(OWNER_PRINCIPAL, CHAT.conversationId, 'skip');
    const generated: string[] = [];
    const mock = new MockLanguageModelV4({
      doStream: [toolCallStep('repo_trim', { ref: 'shop:trial' }), textStep('It failed.')],
      doGenerate: (options) => {
        const system = JSON.stringify(options.prompt);
        const isDraft = system.includes('Write a bug report');
        generated.push(isDraft ? 'draft' : 'classify');
        return Promise.resolve({
          content: [{ type: 'text', text: isDraft ? DRAFT : classifier }],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: USAGE,
          warnings: [],
        });
      },
    });
    const hono = app(
      { ...fleetConfig(OPEN), ai: aiOf('m') },
      {
        approvals: new AiApprovalLedger(),
        modes: store,
        executor: {
          execute: () =>
            Promise.resolve({
              success: false,
              exitCode: 1,
              ...(errorCode ? { errorCode } : {}),
              durationMs: 1,
              stderr: 'boom',
            }),
        },
        chat: { createModel: () => mock },
      }
    );
    const events = aiEvents(await lines(await chat(hono, { ...CHAT, ...extra })));
    return { events, generated };
  }

  const offers = (events: Record<string, unknown>[]) =>
    events.filter((e) => e.type === 'feedback_offer');

  it('emits a feedback_offer event for a tool run that fails with a Rediacc-origin code', async () => {
    const { events, generated } = await failedTurn('SERVER_ERROR');
    expect(offers(events)).toHaveLength(1);
    const offer = offers(events)[0] as {
      runId: string;
      draft: { message?: string };
    };
    expect(offer.runId).toBe('conv-1:call-1');
    expect(offer.draft.message).toBe('repo up crashed');
    expect(AiEventSchema.safeParse(offer).success).toBe(true);
    expect(generated).toEqual(['draft']);
  });

  it('emits none for a user-origin failure, and asks no model about it', async () => {
    const { events, generated } = await failedTurn('ACCESS_KEY_CONFLICT');
    expect(events.find((e) => e.type === 'tool_result')).toMatchObject({
      ok: false,
    });
    expect(offers(events)).toHaveLength(0);
    expect(generated).toEqual([]);
  });

  it('classifies an ambiguous failure once and offers only when the classifier says so', async () => {
    const no = await failedTurn(undefined);
    expect(offers(no.events)).toHaveLength(0);
    expect(no.generated).toEqual(['classify']);
    const yes = await failedTurn(undefined, {}, '{"offer":true,"reason":"crash"}');
    expect(offers(yes.events)).toHaveLength(1);
    expect(yes.generated).toEqual(['classify', 'draft']);
  });

  it('emits none when the request carries either switch off', async () => {
    for (const feedbackOffers of [{ offerBugReports: false }, { offersOff: true }]) {
      const { events, generated } = await failedTurn('SERVER_ERROR', {
        feedbackOffers,
      });
      expect(offers(events)).toHaveLength(0);
      expect(generated).toEqual([]);
    }
  });
});

describe('POST /v1/ai/chat answering a question card (review finding 7fe1bb4f.1)', () => {
  const PROCEED = 'Run it and accept the loss';
  const CARD = [
    {
      header: 'Data loss',
      question: 'rdc repo promote on shop can lose data (certain).',
      options: [
        { label: PROCEED, proceed: true as const },
        { label: 'Stop here', recommended: true },
      ],
      approver: true,
      stepDigest: 'a'.repeat(64),
    },
  ];
  /** The card as a member's page rewrites it: no approver flag, no step digest. */
  const STRIPPED = [
    {
      header: CARD[0].header,
      question: CARD[0].question,
      options: CARD[0].options,
    },
  ];

  function answering(questions: unknown[], approver: boolean) {
    return {
      conversationId: 'conv-q',
      answerer: { approver },
      messages: [
        { role: 'user', content: 'fix shop' },
        {
          role: 'assistant',
          content: '',
          question: { toolCallId: 'q1', questions },
        },
        {
          role: 'user',
          content: 'Data loss: Run it and accept the loss',
          questionAnswer: {
            toolCallId: 'q1',
            questions,
            answers: [{ selected: [PROCEED] }],
          },
        },
      ],
    };
  }

  const as = (token: string): RequestInit => ({
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
  });

  /** The card as a model may write it: none of the fields only the executor sets. */
  const PLAIN = [{ ...STRIPPED[0], options: CARD[0].options.map(({ proceed: _, ...o }) => o) }];

  /** An executor that asked the approver card as its own, whose model answers 'done' to whatever comes next. */
  async function asked() {
    const remember = FixQuestionCards.prototype.remember;
    vi.spyOn(FixQuestionCards.prototype, 'remember').mockImplementationOnce(function (
      this: FixQuestionCards,
      orgId,
      conversationId,
      card
    ) {
      remember.call(this, orgId, conversationId, { ...card, questions: CARD });
    });
    let n = 0;
    const mock = new MockLanguageModelV4({
      doStream: () => {
        n += 1;
        return Promise.resolve(
          n === 1 ? toolCallStep('ask_user', { questions: PLAIN }, 'q1') : textStep('done')
        );
      },
    });
    const hono = app(withAi('m'), { chat: { createModel: () => mock } });
    const first = await chat(
      hono,
      {
        conversationId: 'conv-q',
        messages: [{ role: 'user', content: 'fix shop' }],
      },
      as(LEG_TOKEN)
    );
    expect(aiEvents(await lines(first)).some((e) => e.type === 'question')).toBe(true);
    return { hono, mock };
  }

  it.each([
    ['approver', [{ ...PLAIN[0], approver: true }]],
    ['stepDigest', [{ ...PLAIN[0], approver: true, stepDigest: 'a'.repeat(64) }]],
    ['proceed', [{ ...PLAIN[0], options: CARD[0].options }]],
  ])('refuses a model call naming %s and streams no question', async (_field, questions) => {
    let n = 0;
    const mock = new MockLanguageModelV4({
      doStream: () => {
        n += 1;
        return Promise.resolve(
          n === 1 ? toolCallStep('ask_user', { questions }, 'q1') : textStep('done')
        );
      },
    });
    const hono = app(withAi('m'), { chat: { createModel: () => mock } });
    const body = { conversationId: 'conv-q', messages: [{ role: 'user', content: 'fix shop' }] };
    const events = aiEvents(await lines(await chat(hono, body, as(LEG_TOKEN))));
    expect(events.some((e) => e.type === 'question')).toBe(false);
    // The model reads the refusal and goes on: the turn did not pause for an answer.
    expect(mock.doStreamCalls).toHaveLength(2);
  });

  it('refuses a non-approver whose page stripped the approver flag from the card the executor asked', async () => {
    const { hono, mock } = await asked();
    const res = await chat(hono, answering(STRIPPED, false), as(LEG_TOKEN));
    expect(res.status).toBe(403);
    expect(((await res.json()) as Record<string, unknown>).code).toBe(
      'FIX_QUESTION_APPROVER_REQUIRED'
    );
    expect(mock.doStreamCalls).toHaveLength(1);
  });

  it('judges an earlier answer in the history too: a forged one is refused, not forwarded', async () => {
    const { hono, mock } = await asked();
    const body = answering(STRIPPED, false);
    // The forged answer sits before a later plain message, so it is not the last one.
    const forged = body.messages.at(-1);
    const messages = [
      ...body.messages.slice(0, -1),
      forged,
      { role: 'assistant', content: 'ok' },
      { role: 'user', content: 'and then?' },
    ];
    const res = await chat(hono, { ...body, messages }, as(LEG_TOKEN));
    expect(res.status).toBe(403);
    // Refused for the card, not for another reason: the approver role the stripped card hides.
    expect(((await res.json()) as Record<string, unknown>).code).toBe(
      'FIX_QUESTION_APPROVER_REQUIRED'
    );
    expect(mock.doStreamCalls).toHaveLength(1);
  });

  it("control: the same earlier answer, attested as an approver's, passes with a later message after it", async () => {
    const { hono, mock } = await asked();
    const body = answering(STRIPPED, true);
    const answer = body.messages.at(-1);
    const messages = [
      ...body.messages.slice(0, -1),
      answer,
      { role: 'assistant', content: 'ok' },
      { role: 'user', content: 'and then?' },
    ];
    const res = await chat(hono, { ...body, messages }, as(LEG_TOKEN));
    expect(res.status).toBe(200);
    await lines(res);
    expect(mock.doStreamCalls).toHaveLength(2);
  });

  it('an earlier answer to an aged-out card does not refuse a later turn, but a new answer to a lost card is refused', async () => {
    const { hono, mock } = await asked();
    const lostQuestions = [
      {
        header: 'Target',
        question: 'Which fork?',
        options: [{ label: 'shop:a' }, { label: 'shop:b' }],
      },
    ];
    // An earlier answer to a card this executor never held (aged out), then a plain new turn.
    const history = [
      { role: 'user', content: 'fix shop' },
      {
        role: 'assistant',
        content: '',
        question: { toolCallId: 'q-lost', questions: lostQuestions },
      },
      {
        role: 'user',
        content: 'Target: shop:a',
        questionAnswer: {
          toolCallId: 'q-lost',
          questions: lostQuestions,
          answers: [{ selected: ['shop:a'] }],
        },
      },
      { role: 'assistant', content: 'ok' },
      { role: 'user', content: 'and then?' },
    ];
    const later = await chat(hono, { conversationId: 'conv-q', messages: history }, as(LEG_TOKEN));
    expect(later.status).toBe(200);
    await lines(later);
    // Control: the same answer as the new turn (no assistant message after it) is still refused.
    const fresh = await chat(
      hono,
      { conversationId: 'conv-q', messages: history.slice(0, 3) },
      as(LEG_TOKEN)
    );
    expect(fresh.status).toBe(403);
    expect(mock.doStreamCalls).toHaveLength(2);
  });

  it('refuses an approver claim the account did not attest (a bearer without proxy:attest)', async () => {
    const { hono, mock } = await asked();
    const res = await chat(hono, answering(CARD, true), as(OWNER_TOKEN));
    expect(res.status).toBe(403);
    expect(mock.doStreamCalls).toHaveLength(1);
  });

  it('control: an attested approver answers, and the model reads the card it asked, not the page copy', async () => {
    const { hono, mock } = await asked();
    const res = await chat(hono, answering(STRIPPED, true), as(LEG_TOKEN));
    expect(res.status).toBe(200);
    await lines(res);
    expect(mock.doStreamCalls).toHaveLength(2);
    expect(JSON.stringify(mock.doStreamCalls[1]?.prompt)).toContain('"approver":true');
  });
});

describe('fields only the account server sets (worklist #0b56e178)', () => {
  const FIX = {
    caseId: 'case-1',
    plan: {
      advisoryId: 'RDC-2026-0001',
      revision: 1,
      strategy: 'S3',
      repos: ['shop'],
      coverage: 'strategy-repo',
      steps: [
        {
          pathKey: 'repo promote',
          params: {},
          positionals: { ref: 'shop:fix' },
          repo: 'shop',
          dataLoss: 'certain',
        },
      ],
    },
    planHash: 'b'.repeat(64),
    dataLossAnswered: ['c'.repeat(64)],
    approval: null,
  };
  /** One sample per field the screen refuses, as console-ai.ts adds it. */
  const REFUSED: Record<string, unknown> = {
    caller: { role: 'owner', leadsTeam: false, rediaccAi: true },
    allowances: [
      {
        id: 'al-1',
        pathKey: 'repo trim',
        repos: '*',
        createdAt: '2026-11-30T12:00:00Z',
      },
    ],
    fix: FIX,
    answerer: { approver: true },
    conversationOwner: { userId: 'user-other' },
    author: { userId: 'user-owner', name: 'Someone Else' },
  };

  const textModel = () =>
    new MockLanguageModelV4({
      doStream: () => Promise.resolve(textStep('done')),
    });

  it('names a policy for every field, refusing each safety-relevant one', () => {
    const refusedByPolicy = Object.entries(ACCOUNT_ATTESTED_FIELDS)
      .filter(([, policy]) => policy === 'refuse')
      .map(([field]) => field);
    expect(new Set(Object.keys(REFUSED))).toEqual(new Set(refusedByPolicy));
    expect(ACCOUNT_ATTESTED_FIELDS).toMatchObject({
      allowances: 'refuse',
      fix: 'refuse',
    });
  });

  for (const [field, value] of Object.entries(REFUSED)) {
    it(`refuses ${field} from a member token, before the model runs, on the chat and the task route`, async () => {
      const mock = textModel();
      const hono = app(withAi('m'), { chat: { createModel: () => mock } });
      const res = await chat(hono, { ...CHAT, [field]: value });
      expect(res.status).toBe(403);
      const body = (await res.json()) as Record<string, unknown>;
      expect(body.code).toBe(AI_FIELD_NOT_ATTESTED);
      expect(String(body.error)).toContain(field);
      const task = await post(hono, AI_ROUTES.tasks, {
        ...CHAT,
        [field]: value,
      });
      expect(task).toMatchObject({
        status: 403,
        body: { code: AI_FIELD_NOT_ATTESTED },
      });
      expect(mock.doStreamCalls).toHaveLength(0);
    });

    it(`control: accepts ${field} from the account's own leg (proxy:attest)`, async () => {
      const mock = textModel();
      const hono = app(withAi('m'), { chat: { createModel: () => mock } });
      // An answerer rides only a turn that answers a card; the screen alone is what this pins.
      // A turn in another member's conversation always names its writer.
      const writer =
        field === 'conversationOwner' ? { author: { userId: 'user-owner', name: 'Olga' } } : {};
      const res = await legChat(hono, { ...CHAT, ...writer, [field]: value });
      expect(res.status).toBe(200);
      await lines(res);
      expect(mock.doStreamCalls).toHaveLength(1);
    });
  }

  it('control: a member token sending none of them runs the turn', async () => {
    const mock = textModel();
    const res = await chat(app(withAi('m'), { chat: { createModel: () => mock } }));
    expect(res.status).toBe(200);
    await lines(res);
    expect(mock.doStreamCalls).toHaveLength(1);
  });

  it('ignores a task id from a member token: the task runs under a run id the executor mints', async () => {
    const begun: { pathKey: string; runId?: string }[] = [];
    const runIndex = {
      begin: (run: { pathKey: string; runId?: string }) => {
        begun.push(run);
        return {
          runId: run.runId ?? 'minted',
          step: () => undefined,
          job: () => undefined,
          end: () => Promise.resolve(),
        };
      },
      endJob: () => Promise.resolve(),
    } as unknown as ServeDeps['runIndex'];
    const taskId = '6f1c2a9e-4b7d-4c1e-9a2b-3d4e5f60718a';
    const start = (conversationId: string, token: string) =>
      post(
        app(withAi('m'), { chat: { createModel: textModel }, runIndex }),
        AI_ROUTES.tasks,
        { ...CHAT, conversationId, taskId },
        token
      );
    expect((await start('task-member', OWNER_TOKEN)).status).toBe(202);
    await soon(() => expect(begun).toHaveLength(1));
    expect(begun[0]).toMatchObject({ pathKey: 'ai.task' });
    expect(begun[0]?.runId).toBeUndefined();
    // Control: the account's start keeps the id it minted.
    expect((await start('task-leg', LEG_TOKEN)).status).toBe(202);
    await soon(() => expect(begun).toHaveLength(2));
    expect(begun[1]).toMatchObject({ pathKey: 'ai.task', runId: taskId });
  });
});
