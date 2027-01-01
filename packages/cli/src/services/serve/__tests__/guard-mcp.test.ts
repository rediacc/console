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
              parentGuid: DEMO_GRAND,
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
      person?: { run?: string };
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
    expect(content?.person?.run).toBe(`rdc machine deprovision ${MACHINE}`);
    expect(content?.next).toBeUndefined();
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

  it('an original the grant names is not changed either: the person gets the line, and nobody is asked to confirm', async () => {
    const world = await boot([opted('g_grand')]);
    for (const [tool, args, line] of [
      ['repo_delete', { ref: 'demo' }, 'rdc repo delete demo'],
      ['repo_down', { ref: 'demo' }, 'rdc repo down demo'],
      ['repo_up', { ref: 'demo' }, 'rdc repo up demo'],
      ['repo_exec', { ref: 'demo', cmd: 'ls -l; id' }, "rdc repo exec demo 'ls -l; id'"],
    ] as const) {
      const answer = (await call(world, 'g_grand', tool, args)).result;
      // Not NEEDS_CONFIRMATION: the server in front would ask the person for a yes that is never granted here.
      expect(answer?.structuredContent, tool).toMatchObject({
        code: 'POLICY_DENIED',
        decisionCode: 'CONFIRMATION_REQUIRED',
        person: { run: line },
      });
      // The refused command is no next step for the AI.
      expect(answer?.structuredContent?.next, tool).toBeUndefined();
      const text = answer?.structuredContent?.message;
      expect(text).toContain('the original repository demo');
      expect(text).toContain(`The person can run it in their own terminal: \`${line}\``);
      expect(text).not.toMatch(/confirm/i);
      // What an AI fills in for the person changes nothing.
      const again = (await call(world, 'g_grand', tool, { ...args, confirm: 'demo' })).result;
      expect(again?.structuredContent, tool).toEqual(answer?.structuredContent);
    }
    expect(world.executed).toEqual([]);
  });

  it('says that a shell command was written by an AI, and what a command can lose', async () => {
    const world = await boot([opted('g_words')]);
    const said = async (tool: string, args: Record<string, unknown>) =>
      (await call(world, 'g_words', tool, args)).result?.structuredContent?.message;
    expect(await said('repo_exec', { ref: 'demo', cmd: 'ls' })).toContain(
      'An AI wrote this command'
    );
    expect(await said('repo_delete', { ref: 'demo' })).toContain('for at least seven days');
    expect(await said('repo_delete', { ref: 'demo' })).toContain('gone for good');
    // Control: stopping loses nothing.
    expect(await said('repo_down', { ref: 'demo' })).not.toMatch(/undone|backup/);
  });

  it('without a right for the original, the answer names it and points to a fork', async () => {
    const world = await boot([{ grantId: 'g_none', configId: 'cfg-none', machine: MACHINE }]);
    const refused = await call(world, 'g_none', 'repo_delete', { ref: 'demo' });
    // No policy document: the executor fails closed on a grand repo (the parity table's executor deviation).
    expect(refused.result?.structuredContent).toMatchObject({
      code: 'POLICY_DENIED',
      decisionCode: 'GRAND_REPO_DENIED',
      // The policy's own way out: try it on a copy.
      next: { run: 'rdc repo fork demo --tag <tag>' },
    });
    expect(world.executed).toEqual([]);
  });

  it('a command that policy forbids offers no way around it', async () => {
    const closed: PolicyDocument = {
      version: 1,
      defaults: { commands: { allow: ['*'], deny: ['repo exec'] } },
    };
    const world = await boot([{ ...opted('g_closed'), policies: { org: closed } }]);
    const answer = await call(world, 'g_closed', 'repo_exec', { ref: 'demo:trial', cmd: 'id' });
    const said = answer.result?.structuredContent;
    expect(said?.code).toBe('POLICY_DENIED');
    expect(said?.person).toBeUndefined();
    expect(said?.next).toBeUndefined();
    expect(said?.message).not.toContain("exec demo:trial 'id'");
    expect(world.executed).toEqual([]);
  });

  it('a mistyped name is called unknown, never an original', async () => {
    const world = await boot([opted('g_typo')]);
    const said = (await call(world, 'g_typo', 'repo_delete', { ref: 'dmeo' })).result
      ?.structuredContent;
    expect(said?.code).toBe('INVALID_REQUEST');
    expect(said?.message).toContain('dmeo');
    expect(said?.message).not.toMatch(/original|rdc repo delete/);
    expect(said?.person).toBeUndefined();
  });

  it('a limited connection hears no other name of the config', async () => {
    const world = await boot([
      { ...opted('g_part'), scope: { readOnly: false, repos: ['shop*'] } },
    ]);
    const tools = [
      ['repo_down', { ref: 'shopx' }],
      ['repo_delete', { ref: 'shopx' }],
      ['repo_status', { ref: 'shopx' }],
      ['repo_up', { ref: 'demo' }],
      // No reference at all, and an identity that names nothing.
      ['repo_down', { ref: 'shop x!' }],
      ['repo_down', { ref: 'shop1@nowhere' }],
    ] as const;
    for (const [tool, args] of tools) {
      const text = JSON.stringify((await call(world, 'g_part', tool, args)).result);
      expect(text, tool).not.toMatch(/demo:|trial|machine-a|in this config:/);
    }
    // Control: a connection to everything is helped with the names.
    const all = await boot([opted('g_all')]);
    const help = await call(all, 'g_all', 'repo_down', { ref: 'shopx' });
    expect(help.result?.structuredContent?.message).toContain('demo:trial');
  });

  it('an rdc line inside a shell command is handed on with the warning too', async () => {
    const world = await boot([opted('g_shell')]);
    const args = { ref: 'demo:trial', cmd: 'rdc repo delete demo' };
    const said = (await call(world, 'g_shell', 'repo_exec', args)).result?.structuredContent;
    expect(said?.message).toContain('rdc repo delete demo');
    expect(said?.message).toContain('An AI wrote this command');
    expect(said?.next).toBeUndefined();
  });

  it('a restore under a new name names what it would make, not its source', async () => {
    const world = await boot([opted('g_new')]);
    const restore = async (args: Record<string, unknown>) =>
      (await call(world, 'g_new', 'backup_restore', args)).result?.structuredContent;
    // The first answer hands back the input a restore needs, as an AI would then send it.
    const first = await restore({ 'artifact-ref': 'demo', as: 'fresh', machine: MACHINE });
    const input = /The input: (\{.*\})/.exec(first?.message ?? '')?.[1] ?? '{}';
    const said = await restore(JSON.parse(input) as Record<string, unknown>);
    expect(said?.message).toContain('make the original repository fresh');
    expect(said?.message).not.toContain('repository demo');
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
