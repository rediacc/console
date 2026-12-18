/**
 * The hosted MCP route under the guard pipeline (GR2 of PLAN-sma-security-first, Design 2 of
 * PLAN-sma-guardrails, finding K1 in the private program record): the route passes `MCP_GATE`, so
 * the pipeline's slots apply to an agent grant's call, and until the approval tap lands (AP6) a call
 * of a command with severity `destructive` whose resolved target is not a fork is refused with
 * `IRREVERSIBLE_CLI_ONLY` and the CLI line that runs it, before anything reaches a machine.
 *
 * Each case is a call as the MCP Worker posts it, on the real serve app with a real grant session
 * over a fake account (agent-grant-harness.ts); the executor seam records what would have run. The
 * controls: `repo delete` of a fork runs, `repo delete` of an original repo keeps today's answer
 * (a confirmation request with a grand-repo opt-in, a refusal without one), `repo list` runs, and
 * the same X-class call from a chat principal is not refused by this slot.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IRREVERSIBLE_CLI_ONLY, mcpIrreversibleGuard } from '../../ai/guards/mcp-irreversible.js';
import { TEST_GATE } from '../../ai/guards/pipeline.js';
import { GUARD_MODULES, GUARD_SLOTS } from '../../ai/guards/registry.js';
import { type AiToolRun, runAiTool } from '../../ai/tools.js';
import type { ExecuteOptions } from '../../executor/types.js';
import { createRedactor } from '../../redact/redactor.js';
import { AgentGrantSessions } from '../agent-grant-session.js';
import type { DispatchOutcome } from '../command-dispatch.js';
import { routeAgentPrincipals } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import { type SessionPrincipal, SessionStore } from '../sessions.js';
import {
  configOf,
  EXECUTOR_TOKEN,
  type FakeGrant,
  fakeAccount,
  makeGrant,
  ORG_ID,
} from './agent-grant-harness.js';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const scratch = mkdtempSync(`${tmpdir()}/rdc-guard-mcp-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
});
process.env.REDIACC_TELEMETRY_DISABLED = '1';

const MACHINE = 'machine-a';
const DEMO_GRAND = '11111111-1111-4111-8111-111111111111';

/** The harness config with a fork `demo:trial` beside the original `demo`. */
function configWithFork(id: string): RdcConfig {
  const base = configOf(id, MACHINE);
  return {
    ...base,
    resources: {
      ...base.resources,
      repositories: {
        demo: {
          grand: 'latest',
          placement: { machine: MACHINE },
          tags: {
            latest: { repositoryGuid: DEMO_GRAND },
            trial: {
              repositoryGuid: '22222222-2222-4222-8222-222222222222',
              grandGuid: DEMO_GRAND,
            },
          },
        },
      },
    },
    state: { repos: { demo: { latest: { networkId: 2816 }, trial: { networkId: 2880 } } } },
  } as RdcConfig;
}

type Spec = Parameters<typeof makeGrant>[0];

/** Every command allowed and grand repos permitted, so decide() lets an opted-in agent reach the slot. */
const GRAND_OK: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
};

async function boot(specs: Spec[]) {
  const made = await Promise.all(specs.map((spec) => makeGrant(spec)));
  const account = fakeAccount(made);
  const sessions = new AgentGrantSessions({
    accountUrl: 'https://account.test',
    executorToken: EXECUTOR_TOKEN,
    orgId: ORG_ID,
    fetchImpl: account.fetch,
  });
  const executed: ExecuteOptions[] = [];
  const deps: ServeDeps = {
    mode: 'container',
    auth: {
      verify: () => Promise.reject(new Error('the call route takes no bearer')),
      canWriteAudit: () => Promise.resolve({ ok: true }),
    } as unknown as ServeDeps['auth'],
    sessions: new SessionStore(),
    crypto: serveCrypto,
    executor: {
      execute: (options: ExecuteOptions) => {
        executed.push(options);
        return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'ok' });
      },
    },
    loadConfig: routeAgentPrincipals(
      () => Promise.reject(new Error('a grant call never reaches the user loader')),
      sessions
    ),
    agentGrants: sessions,
    authorize,
    audit: () => Promise.resolve(),
  };
  const grants = Object.fromEntries(made.map((grant) => [grant.grantId, grant]));
  return { app: createServeApp(deps), executed, grants };
}

type World = Awaited<ReturnType<typeof boot>>;

interface Answer {
  result?: {
    isError?: boolean;
    structuredContent?: {
      code?: string;
      message?: string;
      decisionCode?: string;
      next?: { run?: string };
    };
  };
}

async function call(
  world: World,
  grantId: string,
  tool: string,
  args: Record<string, unknown>
): Promise<Answer> {
  const grant = world.grants[grantId] as FakeGrant;
  const response = await world.app.request('/v1/mcp/call', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      grantId: grant.grantId,
      secret: grant.secret,
      tool,
      args,
      requestId: `req-${Math.random().toString(16).slice(2)}`,
      attachMs: 45_000,
    }),
  });
  expect(response.status).toBe(200);
  return (await response.json()) as Answer;
}

const opted = (grantId: string): Spec => ({
  grantId,
  configId: `cfg-${grantId}`,
  machine: MACHINE,
  config: configWithFork(`cfg-${grantId}`),
  overrides: { grandRepos: ['demo'], clusterOps: '*' },
  policies: { org: GRAND_OK },
});

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the hosted MCP route refuses an X-class call on a target that is not a fork', () => {
  it('machine deprovision is refused with the coded answer naming the CLI line, and nothing runs', async () => {
    const world = await boot([opted('g_x')]);
    const answer = await call(world, 'g_x', 'machine_deprovision', { name: MACHINE });
    const content = answer.result?.structuredContent;
    expect(answer.result?.isError).toBe(true);
    expect(content?.decisionCode).toBe(IRREVERSIBLE_CLI_ONLY);
    expect(content?.message).toContain(`rdc machine deprovision ${MACHINE}`);
    expect(content?.next?.run).toBe(`rdc machine deprovision ${MACHINE}`);
    expect(world.executed).toEqual([]);
  });

  it('an X-class call that names no repository (a machine-wide repo gc) is refused too', async () => {
    const world = await boot([opted('g_gc')]);
    const answer = await call(world, 'g_gc', 'repo_gc', { machine: MACHINE });
    expect(answer.result?.structuredContent?.decisionCode).toBe(IRREVERSIBLE_CLI_ONLY);
    expect(world.executed).toEqual([]);
  });
});

describe('control: the calls the X-class refusal leaves as they are', () => {
  it('repo delete of a fork runs', async () => {
    const world = await boot([opted('g_fork')]);
    const answer = await call(world, 'g_fork', 'repo_delete', { ref: 'demo:trial' });
    expect(answer.result?.structuredContent?.decisionCode).not.toBe(IRREVERSIBLE_CLI_ONLY);
    expect(answer.result?.isError).toBe(false);
  });

  it('repo delete of an original repo keeps today confirmation answer, and its refusal without an opt-in', async () => {
    const world = await boot([
      opted('g_grand'),
      { grantId: 'g_none', configId: 'cfg-none', machine: MACHINE },
    ]);
    const confirm = await call(world, 'g_grand', 'repo_delete', { ref: 'demo' });
    expect(confirm.result?.structuredContent?.code).toBe('NEEDS_CONFIRMATION');
    expect(confirm.result?.structuredContent?.decisionCode).toBe('CONFIRMATION_REQUIRED');
    const refused = await call(world, 'g_none', 'repo_delete', { ref: 'demo' });
    // No policy document: the executor fails closed on a grand repo (the parity table's executor deviation).
    expect(refused.result?.structuredContent?.decisionCode).toBe('GRAND_REPO_DENIED');
    expect(world.executed).toEqual([]);
  });

  it('repo list runs', async () => {
    const world = await boot([opted('g_list')]);
    const answer = await call(world, 'g_list', 'repo_list', { machine: MACHINE });
    expect(answer.result?.isError).toBe(false);
    expect(world.executed).toHaveLength(1);
  });

  it('a chat principal (no agent grant) is not refused by this slot', async () => {
    const owner: SessionPrincipal = {
      orgId: ORG_ID,
      teamId: null,
      userId: 'user-owner',
      userEmail: 'owner@example.com',
      orgRole: 'owner',
    };
    const entry = listProxyTools().find((e) => e.name === 'machine_deprovision');
    if (!entry) throw new Error('machine_deprovision is not an executor-served tool');
    const runs: AiToolRun[] = [];
    const run = (request: AiToolRun): Promise<DispatchOutcome> => {
      runs.push(request);
      return Promise.resolve({
        result: { success: true, exitCode: 0, durationMs: 1 },
        stdout: '{"success":true}',
        stderr: '',
      });
    };
    const policy: PolicyDocument = { version: 1, defaults: { commands: { allow: ['*'] } } };
    const config = { ...configWithFork('cfg-chat'), policy } as RdcConfig;
    const result = await runAiTool(
      { principal: owner, config, run, gate: TEST_GATE, redactor: createRedactor() },
      entry,
      { name: MACHINE },
      { toolCallId: 'call-1' }
    );
    expect(result).not.toMatchObject({ code: IRREVERSIBLE_CLI_ONLY });
  });
});

describe('the slot', () => {
  it('sits right after decide() in the order, and registry.ts places this module in it', () => {
    const at = GUARD_SLOTS.indexOf('mcp-irreversible');
    expect(GUARD_SLOTS[at - 1]).toBe('decide');
    expect(GUARD_MODULES['mcp-irreversible']).toBe(mcpIrreversibleGuard);
    expect(mcpIrreversibleGuard.slot).toBe('mcp-irreversible');
  });
});
