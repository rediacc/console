/**
 * The form card's submit route (agent/plans/PLAN-ai-ask-form.md AF3, D5 and D6): `POST /v1/ai/form`
 * redeems the single-use form token, rechecks every command on the user's final values, judges each
 * command's step-up on its own, grants exactly the commands that may run (bound to their MASKED
 * argv), and keeps each typed secret as a single-use handle. The relay check takes a sealed
 * submit's `secrets` out of the body before anything else reads it. The real contract, policy,
 * approval ledger and form ledger run; the account server is faked.
 */

import type { AiConfig } from '@rediacc/shared/ai';
import {
  AI_FORM_ANSWERED,
  AI_ASK_FORM_TOOL as ASK_FORM,
  type AskFormInput,
} from '@rediacc/shared/ai/form';
import {
  AI_SEALED_ROUTES,
  aiSummaryOf,
  encodeRelayedBody,
  RELAYED_REQUEST_CONTENT_TYPE,
  signRelayClaims,
} from '@rediacc/shared/ai/sealed-relay';
import { getCommand } from '@rediacc/shared/cli-contract';
import { MASKED } from '@rediacc/shared/cli-contract/mask';
import { WK_ANTHROPIC_API_BASE } from '@rediacc/shared/config/well-known.generated';
import {
  deriveExecChannelKeys,
  ExecChannelClient,
  ExecChannelExecutor,
  openResponseStream,
  sealRequest,
  toBase64,
} from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keyedSlice, RELAY_STEP_KEY } from './keyed-slice.js';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-ai-form-route-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

/** A planted inner failure of the approval judgement, whose message is the given text (SC3). */
// No tool of the chat takes a secret today, and a form carries only tools and permitted commands
// (form-tool.ts), so `config field set` stands in for one here: its typed secret must stay contained.
vi.mock('@rediacc/shared/mcp/registry', async (importOriginal) => {
  const real = await importOriginal<typeof import('@rediacc/shared/mcp/registry')>();
  const [first] = real.listProxyTools();
  const standIn = { ...first, name: 'config_field_set', command: 'config field set' };
  return { ...real, listProxyTools: () => [...real.listProxyTools(), standIn] };
});

const judgeFault = vi.hoisted(() => ({ message: undefined as string | undefined }));
vi.mock('../ai-approval.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../ai-approval.js')>();
  return {
    ...real,
    judgeApproval: (...args: Parameters<typeof real.judgeApproval>) =>
      judgeFault.message === undefined
        ? real.judgeApproval(...args)
        : Promise.reject(new Error(judgeFault.message)),
  };
});

import { AiApprovalLedger } from '../../ai/approvals.js';
import { AiConversationStore } from '../../ai/autonomy.js';
import { formBlueprints } from '../../ai/form-blueprints.js';
import { AiFormLedger } from '../../ai/form-ledger.js';
import { checkAskForm } from '../../ai/form-tool.js';
import { type GuardCall, NO_CONVERSATION_FACTS } from '../../ai/guards/pipeline.js';
import { AI_STATE_MOVED, stateDigest } from '../../ai/guards/state.js';
import { AI_FIELD_NOT_ATTESTED } from '../ai-request-schemas.js';
import { AI_ROUTES, registerAiRoutes } from '../ai-routes.js';
import { aiSealedRelayMiddleware, formSecretsOf } from '../ai-sealed-relay.js';
import { AuthError, AuthVerifier } from '../auth.js';
import { CommandRejected } from '../command-dispatch.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { sealedChannelMiddleware } from '../sealed-channel.js';
import { type SessionPrincipal, SessionStore } from '../sessions.js';

const OWNER_TOKEN = 'rdt_owner';
const LEG_TOKEN = 'rdt_leg';
const SENTINEL = 'S3NTINEL-dns-token-value';
const GRAND_GUID = '11111111-1111-4111-8111-111111111111';
const FORK_GUID = '22222222-2222-4222-8222-222222222222';
const OTHER_FORK_GUID = '33333333-3333-4333-8333-333333333333';

/** The proof each dispatched run carried (PreparedCommand.proof), in order. */
const proofs = vi.hoisted((): unknown[] => []);
vi.mock('../mcp-call-dispatch.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../mcp-call-dispatch.js')>();
  return {
    ...real,
    dispatcher: (...args: Parameters<typeof real.dispatcher>) => {
      const dispatch = real.dispatcher(...args);
      return (run: Parameters<typeof dispatch>[0]) => {
        proofs.push(run.prepared.proof);
        return dispatch(run);
      };
    },
  };
});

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

const PRINCIPAL: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

function fleetConfig(): RdcConfig {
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
            trial: { repositoryGuid: FORK_GUID, grandGuid: GRAND_GUID, parentGuid: GRAND_GUID },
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
    policy: { version: 1, defaults: { commands: { allow: ['*'] } } },
  };
}

const fakeAccount = ((_url: string | URL, init?: RequestInit) => {
  const { token } = JSON.parse(String(init?.body ?? '{}')) as { token: string };
  const known: Record<string, object> = {
    [OWNER_TOKEN]: OWNER,
    [LEG_TOKEN]: { ...OWNER, scopes: ['proxy:exec', 'proxy:attest'], tokenId: 'tok-leg' },
    rdt_executor: { active: true, scopes: ['audit:write'] },
  };
  return Promise.resolve(Response.json(known[token] ?? { active: false }));
}) as typeof fetch;

function statusFor(error: unknown) {
  if (error instanceof AuthError) return { status: error.status, message: error.message };
  if (error instanceof CommandRejected) return { status: 400 as const, message: error.message };
  return { status: 500 as const, message: error instanceof Error ? error.message : 'failed' };
}

const SESSION = 'sess-form';

let approvals: AiApprovalLedger;
let forms: AiFormLedger;
let audited: { commandPath: string; params: unknown }[];

function app(
  config: RdcConfig = fleetConfig(),
  model?: MockLanguageModelV4,
  before: (hono: Hono) => void = () => undefined
): Hono {
  const deps: ServeDeps = {
    mode: 'container',
    auth: new AuthVerifier({
      accountUrl: 'https://account.test',
      executorToken: 'rdt_executor',
      fetchImpl: fakeAccount,
    }),
    sessions: new SessionStore(),
    crypto: serveCrypto,
    // A run echoes everything it was handed, so a secret that reaches the executor reaches its error text.
    executor: {
      execute: (options) =>
        Promise.reject(
          new Error(
            `refused ${JSON.stringify(options)} ${Buffer.from(SENTINEL).toString('base64')}`
          )
        ),
    },
    loadConfig: () => Promise.resolve(config),
    authorize,
    audit: (event) => {
      audited.push({ commandPath: event.commandPath, params: event.params });
      return Promise.resolve();
    },
  };
  const hono = new Hono();
  before(hono);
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
      // The sealed session of these tests is the middleware's own; the route's store does not hold it.
      configSession: (header) => (header === SESSION ? undefined : header?.trim() || undefined),
    },
    {
      modes: new AiConversationStore(),
      approvals,
      forms,
      ...(model ? { chat: { createModel: () => model } } : {}),
    }
  );
  return hono;
}

async function post(hono: Hono, body: unknown, token = LEG_TOKEN) {
  const response = await hono.request(AI_ROUTES.form, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, text, body: JSON.parse(text) as Record<string, unknown> };
}

/** Put a form to the user as the chat would, and answer the submit body for it. */
function asked(form: AskFormInput, toolCallId = 'call-1', conversationId = 'conv-1') {
  const formToken = forms.issueForm(PRINCIPAL, conversationId, toolCallId, form);
  return { conversationId, toolCallId, formToken };
}

const states = (body: Record<string, unknown>) =>
  (body.commands as { state: string; why?: string }[]).map((c) => c.state);

beforeEach(() => {
  judgeFault.message = undefined;
  approvals = new AiApprovalLedger();
  forms = new AiFormLedger();
  audited = [];
  proofs.length = 0;
});

describe('the target state a form approval records (GR25)', () => {
  const down = { pathKey: 'repo down', params: {}, positionals: { ref: 'shop:trial' } };

  /** The stop `check` of the state guard gives the approved run of the form command, over `config`. */
  function checkedOver(config: RdcConfig) {
    const entry = getCommand('repo down');
    if (!entry) throw new Error('repo down is not in the contract');
    const call: GuardCall = {
      toolCallId: 'call-1/0',
      command: down,
      entry,
      target: { repo: { name: 'shop:trial', state: 'fork' }, isOpsVm: false },
      risk: 'destructive',
      principal: PRINCIPAL,
      config,
      facts: {
        ...NO_CONVERSATION_FACTS,
        approvalState: {
          held: () => undefined,
          approved: (command) => approvals.approvedState(PRINCIPAL, 'conv-1', command),
        },
      },
    };
    expect(approvals.takeGrant(PRINCIPAL, 'conv-1', down)).toBe(true);
    return stateDigest.check?.(call);
  }

  async function approveDown() {
    const answer = await post(app(), {
      ...asked({
        title: 'Stop the trial',
        commands: [{ pathKey: 'repo down', values: { ref: 'shop:trial' } }],
      }),
      commands: [{ pathKey: 'repo down', params: {}, positionals: { ref: 'shop:trial' } }],
      stepUpMethod: ['passkey'],
    });
    expect(states(answer.body)).toEqual(['approved']);
  }

  it('refuses the approved run when the target moved between the submit and the run', async () => {
    await approveDown();
    const moved = fleetConfig();
    const trial = moved.resources?.repositories?.shop?.tags?.trial;
    if (!trial) throw new Error('fixture has no trial tag');
    trial.repositoryGuid = OTHER_FORK_GUID;
    expect(await checkedOver(moved)).toMatchObject({ verdict: 'held', code: AI_STATE_MOVED });
  });

  it('control: the same approved run over the unmoved target is not stopped', async () => {
    await approveDown();
    expect(await checkedOver(fleetConfig())).toBeNull();
  });
});

describe('POST /v1/ai/form/open', () => {
  const FORM: AskFormInput = {
    title: 'Stop the trial',
    commands: [{ pathKey: 'repo down', values: { ref: 'shop:trial' } }],
  };
  const run = { pathKey: 'repo down', params: {}, positionals: { ref: 'shop:trial' } };
  const open = async (hono: Hono, body: unknown) => {
    const response = await hono.request(AI_ROUTES.formOpen, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${LEG_TOKEN}` },
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      body: (await response.json()) as { formToken?: string; code?: string; error?: string },
    };
  };

  it('answers the same token for a form that is held', async () => {
    const card = asked(FORM);
    expect(await open(app(), { ...card, form: FORM })).toMatchObject({
      status: 200,
      body: { formToken: card.formToken },
    });
  });

  it('a form that this container does not know gets a new token, and that one submits', async () => {
    const old = asked(FORM);
    // Another container: nothing of the one that showed the card is left.
    forms = new AiFormLedger();
    const hono = app();
    const submit = { commands: [run], stepUpMethod: ['passkey'] };
    expect(await post(hono, { ...old, ...submit })).toMatchObject({ status: 404 });
    const opened = await open(hono, { ...old, form: FORM });
    expect(opened.status).toBe(200);
    expect(opened.body.formToken).not.toBe(old.formToken);
    const answer = await post(hono, { ...old, ...submit, formToken: opened.body.formToken });
    expect(states(answer.body)).toEqual(['approved']);
  });

  it('refuses a form that was answered, and one that may not be asked any more', async () => {
    const hono = app();
    const card = asked(FORM);
    await post(hono, { ...card, commands: [run], stepUpMethod: ['passkey'] });
    expect(await open(hono, { ...card, form: FORM })).toMatchObject({
      status: 409,
      body: { code: AI_FORM_ANSWERED },
    });
    const gone = { ...FORM, commands: [{ pathKey: 'repo down', values: { ref: 'nowhere:x' } }] };
    const refused = await open(hono, {
      conversationId: 'conv-1',
      toolCallId: 'call-2',
      formToken: 'lost',
      form: gone,
    });
    expect(refused).toMatchObject({ status: 422, body: { code: 'AI_FORM_STALE' } });
    expect(forms.pendingCount()).toBe(0);
  });
});

describe('POST /v1/ai/form', () => {
  const repoDown = (ref: string) => ({ pathKey: 'repo down', values: { ref } });

  it('refuses a destructive command submitted without a step-up claim, and grants nothing', async () => {
    const hono = app();
    const answer = await post(hono, {
      ...asked({ title: 'Stop the trial', commands: [repoDown('shop:trial')] }),
      commands: [{ pathKey: 'repo down', params: {}, positionals: { ref: 'shop:trial' } }],
      stepUpMethod: [null],
    });
    expect(answer.status).toBe(200);
    expect(states(answer.body)).toEqual(['refused']);
    expect(JSON.stringify(answer.body)).toMatch(/re-authentication/);
    const masked = { pathKey: 'repo down', params: {}, positionals: { ref: 'shop:trial' } };
    expect(approvals.takeGrant(PRINCIPAL, 'conv-1', masked)).toBe(false);
  });

  it('control: the same command with its own passkey tap is approved, once', async () => {
    const hono = app();
    const answer = await post(hono, {
      ...asked({ title: 'Stop the trial', commands: [repoDown('shop:trial')] }),
      commands: [{ pathKey: 'repo down', params: {}, positionals: { ref: 'shop:trial' } }],
      stepUpMethod: ['passkey'],
    });
    expect(states(answer.body)).toEqual(['approved']);
    const masked = { pathKey: 'repo down', params: {}, positionals: { ref: 'shop:trial' } };
    expect(approvals.takeGrant(PRINCIPAL, 'conv-1', masked)).toBe(true);
    expect(approvals.takeGrant(PRINCIPAL, 'conv-1', masked)).toBe(false);
    expect(audited.map((a) => a.commandPath)).toContain('ai approval repo down');
  });

  it('judges each command on its own: one tap never approves a second destructive command', async () => {
    const answer = await post(app(), {
      ...asked({ title: 'Stop both', commands: [repoDown('shop:trial'), repoDown('shop:other')] }),
      commands: [
        { pathKey: 'repo down', params: {}, positionals: { ref: 'shop:trial' } },
        { pathKey: 'repo down', params: {}, positionals: { ref: 'shop:other' } },
      ],
      stepUpMethod: ['passkey', null],
    });
    expect(states(answer.body)).toEqual(['approved', 'refused']);
  });

  it('refuses a step-up method named by a caller other than the account leg', async () => {
    const answer = await post(
      app(),
      {
        ...asked({ title: 'Stop the trial', commands: [repoDown('shop:trial')] }),
        commands: [{ pathKey: 'repo down', params: {}, positionals: { ref: 'shop:trial' } }],
        stepUpMethod: ['passkey'],
      },
      OWNER_TOKEN
    );
    expect(answer).toMatchObject({ status: 403, body: { code: AI_FIELD_NOT_ATTESTED } });
  });

  it('reports a skipped section and a command missing a mandatory value as not_run', async () => {
    const answer = await post(app(), {
      ...asked({
        title: 'Add a machine',
        commands: [
          { pathKey: 'machine add', values: { name: 'web1', ip: '10.0.0.5' } },
          { pathKey: 'machine infra set', values: { machine: 'm1' } },
        ],
      }),
      commands: [
        {
          pathKey: 'machine add',
          params: { ip: '10.0.0.5', user: '' },
          positionals: { name: 'web1' },
        },
        {
          pathKey: 'machine infra set',
          params: { 'base-domain': 'example.com' },
          positionals: { machine: 'm1' },
          skipped: true,
        },
      ],
    });
    expect(answer.status).toBe(200);
    expect(states(answer.body)).toEqual(['not_run', 'not_run']);
    const whys = (answer.body.commands as { why: string }[]).map((c) => c.why);
    expect(whys[0]).toMatch(/needs user/);
    expect(whys[1]).toMatch(/skipped/);
  });

  it('refuses a second submit of the same form token', async () => {
    const hono = app();
    const body = {
      ...asked({
        title: 'Domain',
        commands: [{ pathKey: 'machine infra set', values: { machine: 'm1' } }],
      }),
      commands: [
        {
          pathKey: 'machine infra set',
          params: { 'base-domain': 'example.com' },
          positionals: { machine: 'm1' },
        },
      ],
    };
    expect((await post(hono, body)).status).toBe(200);
    expect(await post(hono, body)).toMatchObject({ status: 409, body: { code: AI_FORM_ANSWERED } });
  });

  it('refuses the registry-hidden --yes and --debug, prefilled or typed', async () => {
    const hono = app();
    const typed = await post(hono, {
      ...asked({ title: 'Stop', commands: [repoDown('shop:trial')] }),
      commands: [
        { pathKey: 'repo down', params: { yes: true }, positionals: { ref: 'shop:trial' } },
      ],
      stepUpMethod: ['passkey'],
    });
    expect(states(typed.body)).toEqual(['refused']);
    expect(JSON.stringify(typed.body)).toMatch(/--yes/);
    const prefilled = await post(hono, {
      ...asked(
        {
          title: 'Stop',
          commands: [{ pathKey: 'repo down', values: { ref: 'shop:trial', debug: true } }],
        },
        'call-2'
      ),
      toolCallId: 'call-2',
      commands: [{ pathKey: 'repo down', params: {}, positionals: { ref: 'shop:trial' } }],
      stepUpMethod: ['passkey'],
    });
    expect(states(prefilled.body)).toEqual(['refused']);
  });

  it('refuses a user edit that names a machine the config does not hold, and runs nothing for it', async () => {
    const answer = await post(app(), {
      ...asked({
        title: 'Set up',
        commands: [{ pathKey: 'machine setup', values: { name: 'm1' } }],
      }),
      commands: [{ pathKey: 'machine setup', params: {}, positionals: { name: 'nope' } }],
    });
    expect(states(answer.body)).toEqual(['refused']);
    // machine setup carries no MCP exclusion, so the unknown name is the only reason.
    expect((answer.body.commands as { why: string }[])[0]?.why).toMatch(/no machine "nope"/);
  });

  it('keeps a typed secret as a handle: never in the answer, the audit, or a grant key', async () => {
    const hono = app();
    const answer = await post(hono, {
      ...asked({
        title: 'Login user',
        commands: [
          { pathKey: 'config field set', values: { pointer: '/resources/machines/m1/port' } },
        ],
      }),
      commands: [
        {
          pathKey: 'config field set',
          params: { pointer: '/resources/machines/m1/port', new: MASKED },
          positionals: {},
        },
      ],
      secrets: [{ command: 0, field: 'new', value: SENTINEL }],
    });
    expect(states(answer.body)).toEqual(['approved']);
    expect(answer.text).not.toContain(SENTINEL);
    expect(JSON.stringify(audited)).not.toContain(SENTINEL);
    // The grant is bound to the masked command, never the filled one.
    const masked = {
      pathKey: 'config field set',
      params: { pointer: '/resources/machines/m1/port', new: MASKED },
      positionals: {},
    };
    const filled = { ...masked, params: { pointer: '/resources/machines/m1/port', new: SENTINEL } };
    expect(approvals.takeGrant(PRINCIPAL, 'conv-1', filled)).toBe(false);
    expect(approvals.takeGrant(PRINCIPAL, 'conv-1', masked)).toBe(true);
  });

  it('refuses a submit naming other commands than the form asked', async () => {
    const answer = await post(app(), {
      ...asked({ title: 'Stop', commands: [repoDown('shop:trial')] }),
      commands: [{ pathKey: 'repo delete', params: {}, positionals: { ref: 'shop:trial' } }],
    });
    expect(answer.status).toBe(422);
  });
});

describe('the redactor of a form refusal (PLAN-sma-security-first SC3)', () => {
  /** A fake config secret: a value the config holds that no form field carries. */
  const CONFIG_SECRET = 'C0NFIG-dns-api-token-sentinel-value';
  const portSet = {
    pathKey: 'config field set',
    params: { pointer: '/resources/machines/m1/port', new: MASKED },
    positionals: {},
  };
  const portForm = () =>
    asked({
      title: 'Set the port',
      commands: [
        { pathKey: 'config field set', values: { pointer: '/resources/machines/m1/port' } },
      ],
    });

  it("masks a config secret a refusal echoes, through the session's redactor", async () => {
    const config = {
      ...fleetConfig(),
      credentials: { ssh: { privateKey: 'KEY' }, cfDnsApiToken: CONFIG_SECRET },
    };
    judgeFault.message = `judgement failed near ${CONFIG_SECRET}`;
    const answer = await post(app(config), {
      ...portForm(),
      commands: [portSet],
      secrets: [{ command: 0, field: 'new', value: SENTINEL }],
    });
    expect(states(answer.body)).toEqual(['refused']);
    expect((answer.body.commands as { why: string }[])[0]?.why).toMatch(/judgement failed near/);
    expect(answer.text).not.toContain(CONFIG_SECRET);
  });

  it('control: a form value a refusal echoes is still masked', async () => {
    judgeFault.message = `judgement failed near ${SENTINEL}`;
    const answer = await post(app(), {
      ...portForm(),
      commands: [portSet],
      secrets: [{ command: 0, field: 'new', value: SENTINEL }],
    });
    expect(states(answer.body)).toEqual(['refused']);
    expect((answer.body.commands as { why: string }[])[0]?.why).toMatch(/judgement failed near/);
    expect(answer.text).not.toContain(SENTINEL);
  });
});

describe('the relay check of a sealed form submit', () => {
  const CONTEXT = { sessionId: SESSION, orgId: 'org-1', target: 'dev' };
  const LEG_PRINCIPAL: SessionPrincipal = { ...PRINCIPAL, attested: true };

  /** A sealed session, and the middlewares the executor puts before its AI routes. */
  async function sealedSession() {
    const keys = await deriveExecChannelKeys(new Uint8Array(32).fill(7), new Uint8Array(16), 'b');
    const executorChannel = new ExecChannelExecutor(keys, CONTEXT);
    const client = new ExecChannelClient(keys, CONTEXT);
    const sessions = {
      sealedChannel: (id: string) => (id === SESSION ? executorChannel : undefined),
      channelFor: (id: string) => (id === SESSION ? executorChannel : undefined),
    } as unknown as SessionStore;
    const authenticate = (header: string | undefined) =>
      header === `Bearer ${LEG_TOKEN}`
        ? Promise.resolve(LEG_PRINCIPAL)
        : Promise.reject(new Error('unauthenticated'));
    const before = (hono: Hono) => {
      hono.use('*', sealedChannelMiddleware(sessions, authenticate));
      hono.use('/v1/ai/*', aiSealedRelayMiddleware(authenticate));
    };
    return { client, before };
  }

  /** Send a form submit sealed, through the account server's leg with its `stepUpMethod` claim. */
  async function submitSealed(
    hono: Hono,
    client: ExecChannelClient,
    body: Record<string, unknown>,
    stepUpMethod: (string | null)[]
  ) {
    const frame = await sealRequest(client, {
      method: 'POST',
      path: AI_SEALED_ROUTES.form,
      contentType: 'application/json',
      body: toBase64(new TextEncoder().encode(JSON.stringify(body))),
      slice: keyedSlice(),
    });
    const summary = await aiSummaryOf(AI_SEALED_ROUTES.form, body, getCommand, RELAY_STEP_KEY);
    expect(JSON.stringify(summary)).not.toContain(SENTINEL);
    const token = await signRelayClaims(
      {
        route: AI_SEALED_ROUTES.form,
        userId: PRINCIPAL.userId,
        orgId: 'org-1',
        sessionId: SESSION,
        expiresAt: Date.now() + 60_000,
        summary,
        fields: { stepUpMethod },
      },
      LEG_TOKEN
    );
    const res = await hono.request(AI_SEALED_ROUTES.form, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${LEG_TOKEN}`,
        'x-config-session': SESSION,
        'content-type': RELAYED_REQUEST_CONTENT_TYPE,
      },
      body: encodeRelayedBody(frame, token),
    });
    if (!res.body) throw new Error('no answer body');
    const opened = await openResponseStream(client, frame.n, res.body);
    return opened;
  }

  it('takes the secrets out of the body before the route reads it, and hands them to the route alone', async () => {
    const { client, before } = await sealedSession();
    const seen: { body: string; secrets: unknown }[] = [];
    const hono = new Hono();
    before(hono);
    hono.post(AI_SEALED_ROUTES.form, async (c) => {
      seen.push({ body: await c.req.text(), secrets: formSecretsOf(c.req.raw) });
      return c.json({ ok: true });
    });

    const body = {
      conversationId: 'conv-1',
      toolCallId: 'call-1',
      formToken: 'tok',
      commands: [
        {
          pathKey: 'machine infra set',
          params: { 'cf-dns-token': MASKED },
          positionals: { machine: 'm1' },
        },
      ],
      secrets: [{ command: 0, field: 'cf-dns-token', value: SENTINEL }],
    };
    const opened = await submitSealed(hono, client, body, [null]);
    expect(opened.head.status).toBe(200);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.body).not.toContain(SENTINEL);
    expect(JSON.parse(seen[0]?.body ?? '{}')).toMatchObject({ stepUpMethod: [null] });
    expect(seen[0]?.secrets).toEqual(body.secrets);
  });

  it.each([
    ['with a step-up', ['passkey'], true],
    ['without one', [null], false],
  ])(
    'a run whose secret came sealed %s carries exactly that proof',
    async (_name, taps, approved) => {
      // A conversation of its own: the guard against a repeated call remembers the other cases.
      const conversationId = `conv-sealed-${String(approved)}`;
      const { client, before } = await sealedSession();
      const model = new MockLanguageModelV4({
        doStream: [
          step([{ type: 'text-start', id: 't' }, { type: 'text-end', id: 't' }, finish('stop')]),
        ],
      });
      const hono = app({ ...fleetConfig(), ai: AI }, model, before);
      const field = { pathKey: 'config field set', positionals: {} };
      const pointer = '/resources/machines/m1/port';
      const opened = await submitSealed(
        hono,
        client,
        {
          ...asked(
            { title: 'Port', commands: [{ ...field, values: { pointer } }] },
            'call-1',
            conversationId
          ),
          commands: [{ ...field, params: { pointer, new: MASKED } }],
          secrets: [{ command: 0, field: 'new', value: SENTINEL }],
        },
        taps
      );
      expect(states((await new Response(opened.body).json()) as Record<string, unknown>)).toEqual([
        'approved',
      ]);
      await chatEvents(hono, {
        conversationId,
        messages: [{ role: 'user', content: 'set the port' }],
        resume: { calls: [{ toolCallId: 'call-1', tool: ASK_FORM, input: {} }] },
      });
      expect(proofs).toEqual([{ sealed: true, approved }]);
    }
  );

  it('the answer to a secret question of an app reaches the install beside the command, and only with the passkey', async () => {
    const APP = 'uptime-kuma';
    vi.spyOn(formBlueprints, 'offered').mockReturnValue([APP]);
    vi.spyOn(formBlueprints, 'asksOf').mockImplementation((name) =>
      name === APP
        ? [
            { id: 'title', label: 'What is the title?' },
            { id: 'smtp', label: 'What is the mail password?', secret: true },
          ]
        : undefined
    );
    const values = { app: APP, machine: 'm1', repo: 'status' };
    const install = { pathKey: 'blueprint install', positionals: { app: APP } };
    const params = { machine: 'm1', repo: 'status', 'answer-title': 'Up?', 'secret-smtp': MASKED };
    const submitted = async (conversationId: string, tap: string | null) => {
      const { client, before } = await sealedSession();
      const model = new MockLanguageModelV4({
        doStream: [
          step([{ type: 'text-start', id: 't' }, { type: 'text-end', id: 't' }, finish('stop')]),
        ],
      });
      // A new app is an original, which this organization lets the assistant make.
      const defaults = { commands: { allow: ['*'] }, allowGrandRepos: true };
      const config = { ...fleetConfig(), ai: AI, policy: { version: 1 as const, defaults } };
      const hono = app(config, model, before);
      const form = { title: 'Status', commands: [{ pathKey: install.pathKey, values }] };
      const body = {
        ...asked(form, 'call-1', conversationId),
        commands: [{ ...install, params }],
        secrets: [{ command: 0, field: 'secret-smtp', value: SENTINEL }],
      };
      // What the account server reads decides already that the passkey is asked for.
      const summary = await aiSummaryOf(AI_SEALED_ROUTES.form, body, getCommand, RELAY_STEP_KEY);
      expect(summary).toMatchObject({ commands: [{ tier: 'tap' }] });
      const opened = await submitSealed(hono, client, body, [tap]);
      const answer = (await new Response(opened.body).json()) as Record<string, unknown>;
      await chatEvents(hono, {
        conversationId,
        messages: [{ role: 'user', content: 'a page that shows whether my site is up' }],
        resume: { calls: [{ toolCallId: 'call-1', tool: ASK_FORM, input: {} }] },
      });
      return answer.commands as { state: string; why?: string }[];
    };

    // The form is the question whether the app may be made: it shows in the person's own chat, where the policy lets it.
    const asks = (over: object) =>
      checkAskForm(
        { principal: PRINCIPAL, config: fleetConfig(), knowsAsks: true, ...over },
        { title: 'Status', commands: [{ pathKey: install.pathKey, values }] }
      );
    const defaults = { commands: { allow: ['*'] }, allowGrandRepos: true };
    const open = { ...fleetConfig(), policy: { version: 1 as const, defaults } };
    expect(await asks({ config: open, askForOriginals: true })).toEqual([]);
    expect((await asks({ config: open })).join()).toContain('no grand-repo opt-in');
    expect((await asks({ askForOriginals: true })).join()).toContain('does not allow');

    expect(await submitted('conv-install-click', null)).toEqual([
      { state: 'refused', why: expect.stringContaining('needs the passkey') },
    ]);
    expect(proofs).toEqual([]);

    expect(await submitted('conv-install-tap', 'passkey')).toEqual([{ state: 'approved' }]);
    expect(proofs).toEqual([{ sealed: true, approved: true, secrets: { smtp: SENTINEL } }]);
    // Neither the command nor its record holds the value or the field it was typed into.
    expect(audited.some(({ commandPath }) => commandPath === 'blueprint install')).toBe(true);
    expect(JSON.stringify(audited)).not.toMatch(new RegExp(`${SENTINEL}|secret-smtp`));
    vi.restoreAllMocks();
  });
});

const USAGE = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

function step(parts: unknown[]) {
  return {
    stream: simulateReadableStream({
      chunks: [{ type: 'stream-start', warnings: [] }, ...parts] as never[],
    }),
  };
}

const finish = (unified: 'stop' | 'tool-calls') => ({
  type: 'finish',
  usage: USAGE,
  finishReason: { unified, raw: unified },
});

const AI: AiConfig = {
  providers: {
    main: {
      format: 'anthropic-messages',
      baseURL: WK_ANTHROPIC_API_BASE,
      key: 'sk-test',
      authScheme: 'x-api-key',
      model: 'm',
      capabilities: { tools: true, streaming: true, parallelToolCalls: false, vision: false },
    },
  },
  default: 'main',
};

async function chatEvents(hono: Hono, body: unknown) {
  const response = await hono.request(AI_ROUTES.chat, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${OWNER_TOKEN}` },
    body: JSON.stringify(body),
  });
  return (await response.text())
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { kind: string; ai?: Record<string, unknown> })
    .filter((line) => line.kind === 'ai')
    .map((line) => line.ai as Record<string, unknown>);
}

describe('a form card end to end: asked, submitted with a secret, resumed', () => {
  it('shows the card, and the resume hands the model the result and never the secret', async () => {
    const form = {
      title: 'Login user',
      commands: [
        { pathKey: 'config field set', values: { pointer: '/resources/machines/m1/port' } },
      ],
    };
    const input = JSON.stringify(form);
    const model = new MockLanguageModelV4({
      doStream: [
        step([
          { type: 'tool-call', toolCallId: 'call-1', toolName: ASK_FORM, input },
          finish('tool-calls'),
        ]),
        step([
          { type: 'text-start', id: 't' },
          { type: 'text-delta', id: 't', delta: 'It failed.' },
          { type: 'text-end', id: 't' },
          finish('stop'),
        ]),
      ],
    });
    const hono = app({ ...fleetConfig(), ai: AI }, model);
    const chat = { conversationId: 'conv-1', messages: [{ role: 'user', content: 'set dns' }] };
    const asking = await chatEvents(hono, chat);
    const card = asking.find((e) => e.type === 'form');
    expect(card).toMatchObject({ toolCallId: 'call-1', form });
    expect(model.doStreamCalls).toHaveLength(1);

    const submit = await post(
      hono,
      {
        conversationId: 'conv-1',
        toolCallId: 'call-1',
        formToken: card?.formToken,
        commands: [
          {
            pathKey: 'config field set',
            params: { pointer: '/resources/machines/m1/port', new: MASKED },
            positionals: {},
          },
        ],
        secrets: [{ command: 0, field: 'new', value: SENTINEL }],
      },
      OWNER_TOKEN
    );
    expect(states(submit.body)).toEqual(['approved']);

    const resumed = await chatEvents(hono, {
      ...chat,
      resume: { calls: [{ toolCallId: 'call-1', tool: ASK_FORM, input: {} }] },
    });
    expect(resumed.some((e) => e.type === 'tool_call' && e.toolCallId === 'call-1_form0')).toBe(
      true
    );
    const ran = resumed.find((e) => e.type === 'tool_result' && e.toolCallId === 'call-1_form0');
    // The granted run dispatched (no hold, no refusal); this harness has no config write-back, so
    // the command itself answers that it changed nothing. The echo scrub is ai-form-resume.test.ts's.
    expect(ran).toMatchObject({
      output: { status: 'failed', errorCode: 'CONFIG_WRITE_UNAVAILABLE' },
    });
    // The secret came in a clear body and nobody stepped up: the run says both.
    expect(proofs).toEqual([{ sealed: false, approved: false }]);
    expect(JSON.stringify(resumed)).not.toContain(SENTINEL);
    expect(JSON.stringify(resumed)).not.toContain(Buffer.from(SENTINEL).toString('base64'));
    const prompt = JSON.stringify(model.doStreamCalls[1]?.prompt);
    expect(prompt).toContain(ASK_FORM);
    expect(prompt).toContain('"provided"');
    expect(prompt).not.toContain(SENTINEL);
  });

  it.each([
    { stepUpMethod: ['passkey'], state: 'approved', ran: [{ sealed: false, approved: true }] },
    { stepUpMethod: [null], state: 'refused', ran: [] },
  ])('changes an original without a policy only with the passkey: $state', async (expected) => {
    const command = { pathKey: 'repo up', params: {}, positionals: { ref: 'shop' } };
    const form = {
      title: 'Start shop',
      commands: [{ pathKey: 'repo up', values: { ref: 'shop' } }],
    };
    const model = new MockLanguageModelV4({
      doStream: [
        step([
          {
            type: 'tool-call',
            toolCallId: 'call-1',
            toolName: ASK_FORM,
            input: JSON.stringify(form),
          },
          finish('tool-calls'),
        ]),
        step([finish('stop')]),
      ],
    });
    const hono = app({ ...fleetConfig(), policy: undefined, ai: AI }, model);
    const chat = { conversationId: 'conv-1', messages: [{ role: 'user', content: 'start shop' }] };
    const card = (await chatEvents(hono, chat)).find((e) => e.type === 'form');
    const submit = await post(hono, {
      conversationId: 'conv-1',
      toolCallId: 'call-1',
      formToken: card?.formToken,
      commands: [command],
      stepUpMethod: expected.stepUpMethod,
    });
    expect(states(submit.body)).toEqual([expected.state]);
    await chatEvents(hono, {
      ...chat,
      resume: { calls: [{ toolCallId: 'call-1', tool: ASK_FORM, input: {} }] },
    });
    expect(proofs).toEqual(expected.ran);
  });
});
