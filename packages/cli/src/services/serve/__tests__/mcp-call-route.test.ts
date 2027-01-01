/**
 * `POST /v1/mcp/call` (agent/plans/PLAN-rmcp-agent-grants.md box AG-X, #749b6346): the container's handler for one hosted
 * MCP `tools/call`. The serve app is real, the account server is a fake with real ciphertext (agent-grant-harness.ts), and the
 * executor seam records what would have run on a machine. Each case is a call as the MCP Worker posts it.
 */

import { MAX_RUN_ID_CHARS } from '@rediacc/shared/cli-contract/wire';
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentRequestContext } from '../../core/request-context.js';
import type { ExecuteOptions, ExecuteResult } from '../../executor/types.js';
import { AgentGrantSessions } from '../agent-grant-session.js';
import { AuditUnavailableError } from '../audit.js';
import { routeAgentPrincipals } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ExecutorAuditEvent, ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import { SessionStore } from '../sessions.js';
import {
  EXECUTOR_TOKEN,
  type FakeAccount,
  type FakeGrant,
  fakeAccount,
  makeGrant,
  ORG_ID,
} from './agent-grant-harness.js';

// The dispatched command reads its config through the REAL configService, which must serve the config the grant session decrypted. The config dir points at an empty scratch directory, so a dispatch that fell through to the disk would find no machine.
await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const scratch = mkdtempSync(`${tmpdir()}/rdc-mcp-call-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
});
process.env.REDIACC_TELEMETRY_DISABLED = '1';
process.env.REDIACC_MCP_JOB_WAIT_INTERVAL_MS = '10';

// `job status` reads a machine over SSH; the job_wait cases script its answers instead, and every other dispatch is the real one.
const { dispatchStub } = vi.hoisted(() => ({
  dispatchStub: { run: undefined as undefined | (() => unknown) },
}));
vi.mock('../command-dispatch.js', async (original) => {
  const real = await original<typeof import('../command-dispatch.js')>();
  return {
    ...real,
    dispatchCommand: (args: Parameters<typeof real.dispatchCommand>[0]) =>
      dispatchStub.run ? Promise.resolve(dispatchStub.run()) : real.dispatchCommand(args),
  };
});

type Grant = Awaited<ReturnType<typeof makeGrant>>;

interface Booted {
  app: Hono;
  account: FakeAccount;
  sessions: AgentGrantSessions;
  executed: ExecuteOptions[];
  audited: ExecutorAuditEvent[];
  grants: Record<string, Grant>;
  setExecutor: (run: (options: ExecuteOptions) => Promise<ExecuteResult>) => void;
  setAudit: (audit: (event: ExecutorAuditEvent) => Promise<void>) => void;
}

/**
 * Every case runs under the real `authorize`, judging the grant as its person: the role, email and team the account answered
 * (the harness default is an owner under an allow-everything org policy), narrowed by the grant's overrides.
 */
async function boot(
  specs: Parameters<typeof makeGrant>[0][],
  mode: ServeDeps['mode'] = 'container'
): Promise<Booted> {
  const made = await Promise.all(specs.map((spec) => makeGrant(spec)));
  const account = fakeAccount(made);
  const sessions = new AgentGrantSessions({
    accountUrl: 'https://account.test',
    executorToken: EXECUTOR_TOKEN,
    orgId: ORG_ID,
    fetchImpl: account.fetch,
  });
  const executed: ExecuteOptions[] = [];
  const audited: ExecutorAuditEvent[] = [];
  let run: (options: ExecuteOptions) => Promise<ExecuteResult> = () =>
    Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'ok' });
  let audit: (event: ExecutorAuditEvent) => Promise<void> = (event) => {
    audited.push(event);
    return Promise.resolve();
  };
  const deps: ServeDeps = {
    mode,
    auth: {
      verify: () => Promise.reject(new Error('the call route takes no bearer')),
      canWriteAudit: () => Promise.resolve({ ok: true }),
    } as unknown as ServeDeps['auth'],
    sessions: new SessionStore(),
    crypto: serveCrypto,
    executor: {
      execute: (options: ExecuteOptions) => {
        executed.push(options);
        return run(options);
      },
    },
    loadConfig: routeAgentPrincipals(
      () => Promise.reject(new Error('a grant call never reaches the user loader')),
      sessions
    ),
    agentGrants: sessions,
    authorize,
    audit: (event) => audit(event),
  };
  return {
    app: createServeApp(deps),
    account,
    sessions,
    executed,
    audited,
    grants: Object.fromEntries(made.map((grant) => [grant.grantId, grant])),
    setExecutor: (next) => {
      run = next;
    },
    setAudit: (next) => {
      audit = next;
    },
  };
}

interface CallBody {
  tool: string;
  args?: Record<string, unknown>;
  attachMs?: number;
  secret?: string;
}

function call(world: Booted, grant: FakeGrant, body: CallBody) {
  return world.app.request('/v1/mcp/call', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      grantId: grant.grantId,
      secret: body.secret ?? grant.secret,
      tool: body.tool,
      args: body.args ?? {},
      requestId: `req-${Math.random().toString(16).slice(2)}`,
      attachMs: body.attachMs ?? 45_000,
    }),
  });
}

interface Answer {
  result?: {
    isError?: boolean;
    content: { text: string }[];
    structuredContent?: { code?: string; message?: string };
  };
  job?: { jobId: string; machine?: string };
}

const answerOf = async (response: Response): Promise<Answer> => (await response.json()) as Answer;
const codeOf = (answer: Answer) => answer.result?.structuredContent?.code;

const GRAND = { ref: 'demo' };

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  dispatchStub.run = undefined;
});

describe('what a tool printed, in the answer', () => {
  const TYPED = 'kR7vQ2mZx9Lw4TbN';
  /** The key of the machine as `makeGrant` puts it into the config of `cfg-a`. */
  const KNOWN = 'KEY-cfg-a';
  const LEAKY = `PASSWORD_ADMIN=${TYPED}\nSECRET_SMTP='${TYPED}'\nthe key is ${KNOWN}`;
  type Printed = { stdout?: string; stderr?: string; success?: boolean; error?: string };

  async function answered(tool: string, printed: Printed, args: Record<string, unknown> = {}) {
    const world = await boot([
      { grantId: 'g_a', teamId: 'team-a', configId: 'cfg-a', machine: 'machine-a' },
    ]);
    const { stdout = '', stderr = '', success = true, error } = printed;
    dispatchStub.run = () => ({
      stdout,
      stderr,
      result: {
        success,
        exitCode: success ? 0 : 1,
        durationMs: 1,
        stdout,
        ...(error ? { error } : {}),
      },
    });
    const response = await call(world, world.grants.g_a as Grant, {
      tool,
      args: { ...GRAND, ...args },
    });
    return await response.text();
  }
  const isClean = (text: string) => {
    expect(text).not.toContain(TYPED);
    expect(text).not.toContain(KNOWN);
  };

  it.each([
    ['repo_cat', { remote_file: 'compose.yml' }],
    ['repo_logs', {}],
    ['repo_status', {}],
    ['repo_diff', { content: true }],
    ['machine_status', { ref: undefined, name: 'machine-a' }],
  ])(
    '%s: no value of a secret, neither one the config holds nor one behind a telling name',
    async (tool, args) => {
      const text = await answered(tool, { stdout: LEAKY }, args);
      // The call ran and its output is there: an empty answer would be clean as well.
      expect(text).toContain('PASSWORD_ADMIN');
      isClean(text);
    }
  );

  it.each(['.env', 'app/../.env', 'secrets/db'])('%s is not read at all', async (file) => {
    const text = await answered(
      'repo_cat',
      { stdout: 'THE TEXT OF THE FILE' },
      { remote_file: file }
    );
    expect(text).toContain('SETTINGS_FILE');
    expect(text).toContain('rdc repo cat demo');
    expect(text).not.toContain('THE TEXT');
  });

  it('a value in an object that the command printed as JSON, by the name of its key', async () => {
    const data = { app: { adminPassword: TYPED, note: `uses ${KNOWN}`, title: 'My site' } };
    const stdout = JSON.stringify({
      success: true,
      command: 'repo status',
      data,
      errors: null,
      warnings: [],
      duration_ms: 1,
    });
    const text = await answered('repo_status', { stdout });
    expect(text).toContain('My site');
    isClean(text);
  });

  it.each([
    ['its error output', { success: false, stderr: LEAKY }],
    [
      'the reason of its failure',
      { success: false, error: `login failed, password: ${TYPED} key ${KNOWN}` },
    ],
    ['both beside what it printed before', { success: false, stdout: LEAKY, stderr: LEAKY }],
  ])('a command that failed: %s', async (_, printed) => {
    const text = await answered('repo_status', printed);
    expect(text).toContain('"isError":true');
    isClean(text);
  });

  it('is still JSON where an answer holds lists, empty values and numbers under the names of secrets', async () => {
    const data = {
      secrets: [{ name: 'DB_PASSWORD', mode: 'env' }],
      credentials: {},
      password: 12345678,
      tokens: [TYPED],
      line: 'DB_PASSWORD=""',
    };
    const stdout = JSON.stringify({
      ...{ success: true, command: 'repo status', data, errors: null, warnings: [] },
      duration_ms: 1,
    });
    const { result } = JSON.parse(await answered('repo_status', { stdout }));
    const read = JSON.parse(result.content.at(-1).text);
    expect(read.data).toMatchObject({ secrets: data.secrets, credentials: {}, line: data.line });
    isClean(JSON.stringify(read));
  });

  it('a file, which the command prints as bytes, is text for the AI, also one that is JSON itself', async () => {
    const read = async (file: string) => {
      const world = await boot([
        { grantId: 'g_a', teamId: 'team-a', configId: 'cfg-a', machine: 'machine-a' },
      ]);
      dispatchStub.run = () => ({
        ...{ stdout: '', stderr: '', stdoutBytes: Buffer.from(file, 'utf8') },
        result: { success: true, exitCode: 0, durationMs: 1 },
      });
      const response = await call(world, world.grants.g_a as Grant, {
        ...{ tool: 'repo_cat', args: { ...GRAND, remote_file: 'app.json' } },
      });
      const { result } = JSON.parse(await response.text());
      return JSON.parse(result.content.at(-1).text).data as string;
    };
    expect(await read('title=My site\n')).toContain('title=My site');
    expect(await read(`DB_PASSWORD=${TYPED}\n`)).toMatch(/^DB_PASSWORD=⟦secret:/);
    const json = '{"success": true, "command": "x", "data": "y"}';
    expect(JSON.parse(await read(json))).toEqual(JSON.parse(json));
  });

  it('a piece of a file is read with what stands before it, also beside `tail: "0"`', async () => {
    const file = `tokens:\n  - ${TYPED}\nend: 2\n`;
    for (const lines of [{}, { tail: '0' }, { head: '-1' }]) {
      const args = { remote_file: 'compose.yml', offset: '7', ...lines };
      const text = await answered('repo_cat', { stdout: file }, args);
      expect(text).toContain('end: 2');
      expect(text).not.toContain(TYPED);
    }
  });

  it('a piece of a file leaves out the line that was cut', async () => {
    const stdout = `${TYPED.slice(3)}\nB=2\n`;
    const text = await answered('repo_cat', { stdout }, { remote_file: 'compose.yml', offset: 9 });
    expect(text).toContain('B=2');
    expect(text).not.toContain(TYPED.slice(5));
  });

  it('a value that a page would cut in two', async () => {
    const line = `PASSWORD_ADMIN=${TYPED}\n`;
    const pages = await Promise.all(
      [1, 2, 3].map((page) => answered('repo_logs', { stdout: line.repeat(6000) }, { page }))
    );
    for (const text of pages) {
      // There is a page, and not even the half of a value at its edge.
      expect(text).toContain('PASSWORD_ADMIN');
      expect(text).not.toContain(TYPED.slice(0, 8));
      expect(text).not.toContain(TYPED.slice(-8));
    }
  });

  it('an error that nobody expected', async () => {
    const world = await boot([
      { grantId: 'g_a', teamId: 'team-a', configId: 'cfg-a', machine: 'machine-a' },
    ]);
    let thrown = 0;
    dispatchStub.run = () => {
      thrown += 1;
      throw new Error(`cannot open: password=${TYPED}, key ${KNOWN}`);
    };
    const response = await call(world, world.grants.g_a as Grant, {
      ...{ tool: 'repo_status', args: GRAND },
    });
    const text = await response.text();
    expect(thrown).toBe(1);
    expect(text).toContain('cannot open');
    isClean(text);
  });
});

describe('POST /v1/mcp/call', () => {
  it('runs the tool against the grant session config and answers the tool result', async () => {
    const world = await boot([
      { grantId: 'g_a', teamId: 'team-a', configId: 'cfg-a', machine: 'machine-a' },
    ]);
    const grant = world.grants.g_a as Grant;
    const resolved: { ip: string; key: string | undefined }[] = [];
    const { configService } = await import('../../config/config-resources.js');
    world.setExecutor(async (options) => {
      const machine = await configService.getLocalMachine(options.machineName);
      const local = await configService.getLocalConfig();
      resolved.push({ ip: machine.ip, key: local.sshPrivateKey });
      return { success: true, exitCode: 0, durationMs: 1, stdout: 'ok' };
    });

    const response = await call(world, grant, { tool: 'repo_status', args: GRAND });
    expect(response.status).toBe(200);
    const answer = await answerOf(response);

    expect(answer.result?.isError).toBe(false);
    expect(answer.job).toBeUndefined();
    expect(world.executed).toHaveLength(1);
    expect(world.executed[0]?.machineName).toBe('machine-a');
    // Execution ran against the DECRYPTED grant config, not the container's empty disk.
    expect(resolved).toEqual([{ ip: '10.9.9.9', key: 'KEY-cfg-a' }]);
    // The secret never rode into the executor seam or the audit.
    expect(JSON.stringify([world.executed, world.audited])).not.toContain(grant.secret);
  });

  it('keeps two grants of one user apart: each call runs on its own grant config', async () => {
    const world = await boot([
      { grantId: 'g_a', teamId: 'team-a', configId: 'cfg-a', machine: 'machine-a' },
      { grantId: 'g_b', teamId: 'team-b', configId: 'cfg-b', machine: 'machine-b' },
    ]);
    await call(world, world.grants.g_a as Grant, { tool: 'repo_status', args: GRAND });
    await call(world, world.grants.g_b as Grant, { tool: 'repo_status', args: GRAND });
    expect(world.executed.map((options) => options.machineName)).toEqual([
      'machine-a',
      'machine-b',
    ]);
  });

  it('answers an ended grant with its code and runs nothing, for a wrong secret and a refused grant', async () => {
    const world = await boot([
      { grantId: 'g_a', teamId: 'team-a', configId: 'cfg-a', machine: 'machine-a' },
      { grantId: 'g_b', teamId: 'team-b', configId: 'cfg-b', machine: 'machine-b' },
    ]);
    const a = world.grants.g_a as Grant;
    const b = world.grants.g_b as Grant;
    // First open succeeds; a wrong secret for the warm grant is refused without running anything.
    await call(world, a, { tool: 'repo_status', args: GRAND });
    world.executed.length = 0;

    const wrong = await answerOf(
      await call(world, a, { tool: 'repo_status', args: GRAND, secret: b.secret })
    );
    expect(codeOf(wrong)).toBe('REDIACC_GRANT_REVOKED');

    world.account.refused.add('g_b');
    const refused = await answerOf(await call(world, b, { tool: 'repo_status', args: GRAND }));
    expect(codeOf(refused)).toBe('REDIACC_GRANT_REVOKED');
    expect(world.executed).toEqual([]);
    expect(JSON.stringify([wrong, refused])).not.toContain(b.secret);
  });

  it('refuses a tool outside the grant scope: read-only flag, tool allowlist, unknown tool', async () => {
    const world = await boot([
      { grantId: 'g_ro', configId: 'cfg-ro', machine: 'machine-a', scope: { readOnly: true } },
      {
        grantId: 'g_list',
        configId: 'cfg-l',
        machine: 'machine-a',
        scope: { readOnly: false, tools: ['repo_list'] },
      },
    ]);
    const ro = world.grants.g_ro as Grant;
    const list = world.grants.g_list as Grant;

    const write = await answerOf(await call(world, ro, { tool: 'repo_delete', args: GRAND }));
    const other = await answerOf(await call(world, list, { tool: 'repo_status', args: GRAND }));
    const unknown = await answerOf(await call(world, ro, { tool: 'repo_nope' }));

    expect(codeOf(write)).toBe('POLICY_DENIED');
    expect(codeOf(other)).toBe('POLICY_DENIED');
    expect(codeOf(unknown)).toBe('INVALID_REQUEST');
    expect(world.executed).toEqual([]);
  });

  it('enforces the grant machine globs against the machine the repo resolves to', async () => {
    const world = await boot([
      {
        grantId: 'g_m',
        configId: 'cfg-m',
        machine: 'machine-a',
        scope: { readOnly: false, machines: ['other-*'] },
      },
      {
        grantId: 'g_ok',
        configId: 'cfg-ok',
        machine: 'machine-a',
        scope: { readOnly: false, machines: ['machine-*'] },
      },
    ]);
    const outside = await answerOf(
      await call(world, world.grants.g_m as Grant, { tool: 'repo_status', args: GRAND })
    );
    expect(codeOf(outside)).toBe('POLICY_DENIED');
    // The call named the repository only, so the refusal does not tell where it is.
    expect(outside.result?.structuredContent?.message).toContain('does not cover demo');
    expect(outside.result?.structuredContent?.message).not.toContain('machine-a');
    expect(world.executed).toEqual([]);

    const inside = await answerOf(
      await call(world, world.grants.g_ok as Grant, { tool: 'repo_status', args: GRAND })
    );
    expect(inside.result?.isError).toBe(false);
    expect(world.executed).toHaveLength(1);
  });

  it('enforces the grant repo globs, and refuses a call that names no repo when repos are limited', async () => {
    const world = await boot([
      {
        grantId: 'g_r',
        configId: 'cfg-r',
        machine: 'machine-a',
        scope: { readOnly: false, repos: ['shop*'] },
      },
    ]);
    const grant = world.grants.g_r as Grant;
    const outside = await answerOf(await call(world, grant, { tool: 'repo_status', args: GRAND }));
    const unnamed = await answerOf(
      await call(world, grant, { tool: 'repo_list', args: { machine: 'machine-a' } })
    );
    expect(codeOf(outside)).toBe('POLICY_DENIED');
    expect(outside.result?.structuredContent?.message).toContain('demo');
    expect(codeOf(unnamed)).toBe('POLICY_DENIED');
    // A restart of the services is for the whole machine, unless it names an app.
    const restart = { tool: 'machine_restart-services', args: { name: 'machine-a' } };
    expect(codeOf(await answerOf(await call(world, grant, restart)))).toBe('POLICY_DENIED');
    expect(world.executed).toEqual([]);
  });

  it('tells a run whether its connection sees all of the config', async () => {
    const world = await boot([
      { grantId: 'g_all', configId: 'cfg-a', machine: 'machine-a' },
      {
        grantId: 'g_part',
        configId: 'cfg-b',
        machine: 'machine-a',
        scope: { readOnly: false, repos: ['demo'] },
      },
    ]);
    const hidden: unknown[] = [];
    world.setExecutor(() => {
      hidden.push(currentRequestContext()?.limits);
      return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'ok' });
    });
    for (const id of ['g_all', 'g_part']) {
      await call(world, world.grants[id] as Grant, { tool: 'repo_status', args: GRAND });
    }
    expect(hidden).toEqual([undefined, { repos: ['demo'] }]);
  });

  it('answers and runs a call with the id as the one with the name', async () => {
    const world = await boot([{ grantId: 'g_id', configId: 'cfg-a', machine: 'machine-a' }]);
    const grant = world.grants.g_id as Grant;
    const answer = async (tool: string, ref: string) =>
      await answerOf(await call(world, grant, { tool, args: { ref } }));
    const answers = async (tool: string) => [
      await answer(tool, 'demo@machine-a'),
      await answer(tool, '11111111-1111-4111-8111-111111111111@machine-a'),
    ];
    const [refused, refusedId] = await answers('repo_down');
    expect(refused?.result?.content[0]?.text).toContain('`rdc repo fork demo --tag <tag>`');
    expect(refusedId).toEqual(refused);
    expect(world.executed).toEqual([]);

    const [read, readId] = await answers('repo_status');
    expect([read?.result?.isError, readId?.result?.isError]).toEqual([false, false]);
    const [byName, byId] = world.executed;
    expect(byId?.params).toEqual(byName?.params);
  });

  it('refuses a grand-repo change for an agent with no opt-in, before any host call', async () => {
    const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
    const answer = await answerOf(
      await call(world, world.grants.g_a as Grant, { tool: 'repo_delete', args: GRAND })
    );
    expect(codeOf(answer)).toBe('POLICY_DENIED');
    expect(world.executed).toEqual([]);
    expect(world.audited).toEqual([]);
  });

  it.each([
    ['a run that outlived the window', { success: true, exitCode: 0 }],
    ['a job that rdc lost sight of', { success: false, exitCode: 16, error: 'lost sight' }],
  ])('answers the job handle of %s, and keeps the dispatch counted', async (_what, end) => {
    const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
    world.setExecutor(() =>
      Promise.resolve({
        ...end,
        durationMs: 1,
        state: 'running',
        jobId: 'job-9',
      })
    );
    const answer = await answerOf(
      await call(world, world.grants.g_a as Grant, { tool: 'repo_status', args: GRAND })
    );
    expect(answer.job).toEqual({ jobId: 'job-9', machine: 'machine-a' });
    expect(answer.result).toBeUndefined();
  });

  it('answers the job handle when the window passes with a job started and the dispatch still running', async () => {
    const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
    let release: (() => void) | undefined;
    world.setExecutor(
      (options) =>
        new Promise<ExecuteResult>((resolve) => {
          options.onJobStarted?.('job-slow', options.machineName);
          release = () => resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'late' });
        })
    );
    const answer = await answerOf(
      await call(world, world.grants.g_a as Grant, {
        tool: 'repo_status',
        args: GRAND,
        attachMs: 30,
      })
    );
    expect(answer.job).toEqual({ jobId: 'job-slow', machine: 'machine-a' });
    release?.();
  });

  it('answers TIMEOUT, not a job, when the window passes before any job started', async () => {
    const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
    let release: (() => void) | undefined;
    world.setExecutor(
      () =>
        new Promise<ExecuteResult>((resolve) => {
          release = () => resolve({ success: true, exitCode: 0, durationMs: 1 });
        })
    );
    const answer = await answerOf(
      await call(world, world.grants.g_a as Grant, {
        tool: 'repo_status',
        args: GRAND,
        attachMs: 30,
      })
    );
    expect(codeOf(answer)).toBe('TIMEOUT');
    release?.();
  });

  it('answers a failed command as an isError result with its envelope', async () => {
    const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
    world.setExecutor(() =>
      Promise.resolve({
        success: false,
        exitCode: 1,
        durationMs: 1,
        error: 'ssh refused',
        errorCode: 'SSH_REFUSED',
      })
    );
    const answer = await answerOf(
      await call(world, world.grants.g_a as Grant, { tool: 'repo_status', args: GRAND })
    );
    expect(answer.result?.isError).toBe(true);
    const envelope = JSON.parse(answer.result?.content[0]?.text ?? '{}') as {
      success: boolean;
      errors: { code: string }[];
    };
    expect(envelope.success).toBe(false);
    expect(envelope.errors[0]?.code).toBe('SSH_REFUSED');
  });

  it('answers in daemon mode against the grant config (box AG-OP1), and refuses a malformed or smuggling body', async () => {
    const daemon = await boot(
      [{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }],
      'daemon'
    );
    const { configService } = await import('../../config/config-resources.js');
    const resolved: string[] = [];
    daemon.setExecutor(async (options) => {
      resolved.push((await configService.getLocalMachine(options.machineName)).ip);
      return { success: true, exitCode: 0, durationMs: 1, stdout: 'ok' };
    });
    const served = await call(daemon, daemon.grants.g_a as Grant, {
      tool: 'repo_status',
      args: GRAND,
    });
    expect(served.status).toBe(200);
    expect((await answerOf(served)).result?.isError).toBe(false);
    // The daemon ran it on the grant's decrypted config, not its own enrolled one.
    expect(resolved).toEqual(['10.9.9.9']);
    const wrongSecret = await call(daemon, daemon.grants.g_a as Grant, {
      tool: 'repo_status',
      args: GRAND,
      secret: 'not-the-secret',
    });
    expect(codeOf(await answerOf(wrongSecret))).toBe('REDIACC_GRANT_REVOKED');

    const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
    const bad = await world.app.request('/v1/mcp/call', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grantId: 'g_a',
        secret: 's',
        tool: 'repo_status',
        args: {},
        requestId: 'r',
        attachMs: 10,
        extra: 1,
      }),
    });
    expect(bad.status).toBe(400);
  });

  it('answers an unforeseen throw as JSON with EXECUTOR_FAILED and the real reason, the secret cut out', async () => {
    const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
    const grant = world.grants.g_a as Grant;
    vi.spyOn(world.sessions, 'acquire').mockRejectedValue(
      new TypeError(`cannot read the slice of ${grant.secret}`)
    );
    const response = await call(world, grant, { tool: 'repo_status', args: GRAND });
    expect(response.status).toBe(500);
    expect(response.headers.get('content-type')).toContain('application/json');
    const body = (await response.json()) as { code: string; error: string };
    expect(body.code).toBe('EXECUTOR_FAILED');
    expect(body.error).toContain('TypeError: cannot read the slice of [secret]');
    expect(body.error).not.toContain(grant.secret);
  });

  it('takes a request id up to the shared 200-character run id bound and refuses a longer one', async () => {
    const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
    const post = (requestId: string) =>
      world.app.request('/v1/mcp/call', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          grantId: 'g_a',
          secret: 's',
          tool: 'repo_status',
          args: {},
          requestId,
          attachMs: 10,
        }),
      });
    // At the bound the body parses: the schema's 400 is absent, whatever the call does after.
    const atBound = await post('r'.repeat(MAX_RUN_ID_CHARS));
    expect(atBound.status).not.toBe(400);
    expect(await atBound.text()).not.toMatch(/requestId/);
    const over = await post('r'.repeat(MAX_RUN_ID_CHARS + 1));
    expect(over.status).toBe(400);
  });

  it('refuses a mutating command whose started record cannot be delivered, and runs nothing', async () => {
    const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
    world.setAudit(() => Promise.reject(new AuditUnavailableError('the account server is down')));
    const answer = await answerOf(
      await call(world, world.grants.g_a as Grant, {
        tool: 'machine_setup',
        args: { name: 'machine-a' },
      })
    );
    expect(codeOf(answer)).toBe('AUDIT_UNAVAILABLE');
    expect(world.executed).toEqual([]);
  });

  it('audits a mutating command as started before it runs and records its outcome, with no secret in either', async () => {
    const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
    const grant = world.grants.g_a as Grant;
    const order: string[] = [];
    world.setAudit((event) => {
      order.push(`audit:${event.outcome ?? 'finished'}`);
      world.audited.push(event);
      return Promise.resolve();
    });
    world.setExecutor(() => {
      order.push('execute');
      return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'ok' });
    });

    const answer = await answerOf(
      await call(world, grant, { tool: 'machine_restart-services', args: { name: 'machine-a' } })
    );

    expect(answer.result?.isError).toBe(false);
    expect(order[0]).toBe('audit:started');
    expect(order).toContain('execute');
    expect(order.indexOf('audit:started')).toBeLessThan(order.indexOf('execute'));
    expect(world.audited.at(-1)?.success).toBe(true);
    expect(JSON.stringify(world.audited)).not.toContain(grant.secret);
  });

  it('runs a member grant the policy allows, judged as its person on its team', async () => {
    // One org policy: nothing by default, `repo status` for the members of team A's tier (keyed on the real team slug).
    const org = {
      version: 1 as const,
      defaults: { commands: { allow: [] } },
      teams: { 'slug-team-a': { commands: { allow: ['repo status'] } } },
    };
    const member = { orgRole: 'member' as const, policies: { org } };
    const world = await boot([
      { grantId: 'g_a', teamId: 'team-a', configId: 'cfg-a', machine: 'machine-a', ...member },
      { grantId: 'g_b', teamId: 'team-b', configId: 'cfg-b', machine: 'machine-b', ...member },
    ]);

    const allowed = await answerOf(
      await call(world, world.grants.g_a as Grant, { tool: 'repo_status', args: GRAND })
    );
    expect(allowed.result?.isError).toBe(false);
    expect(world.executed.map((run) => run.machineName)).toEqual(['machine-a']);

    // The same member on another team is outside the tier: the allow came from the policy, not from the grant.
    const denied = await answerOf(
      await call(world, world.grants.g_b as Grant, { tool: 'repo_status', args: GRAND })
    );
    expect(codeOf(denied)).toBe('POLICY_DENIED');
    expect(world.executed).toHaveLength(1);
  });

  it("honours a deny rule of the team's policy record for an owner, under an org policy that allows everything", async () => {
    const world = await boot([
      {
        grantId: 'g_deny',
        teamId: 'team-a',
        configId: 'cfg-a',
        machine: 'machine-a',
        orgRole: 'owner',
        policies: {
          team: { version: 1, defaults: { commands: { allow: ['*'], deny: ['repo status'] } } },
        },
      },
    ]);
    const answer = await answerOf(
      await call(world, world.grants.g_deny as Grant, { tool: 'repo_status', args: GRAND })
    );
    expect(codeOf(answer)).toBe('POLICY_DENIED');
    expect(world.executed).toEqual([]);
  });

  it('refuses a grant minted with no policy key as an ended grant, and runs nothing', async () => {
    const world = await boot([
      { grantId: 'g_nowrap', configId: 'cfg-a', machine: 'machine-a', wraps: false },
    ]);
    const answer = await answerOf(
      await call(world, world.grants.g_nowrap as Grant, { tool: 'repo_status', args: GRAND })
    );
    expect(codeOf(answer)).toBe('REDIACC_GRANT_REVOKED');
    expect(world.executed).toEqual([]);
    expect(world.sessions.has('g_nowrap')).toBe(false);
  });

  describe('job_wait', () => {
    const status = (state: string) => ({
      result: { success: true, exitCode: 0, durationMs: 1 },
      stdout: JSON.stringify({
        success: true,
        command: 'job status',
        data: { state },
        errors: null,
        warnings: [],
        metrics: { duration_ms: 1 },
      }),
      stderr: '',
    });
    const WAIT = { tool: 'job_wait', args: { 'job-id': 'job-1', machine: 'machine-a' } };

    it('repeats the status read until the job is terminal', async () => {
      const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
      const states = ['running', 'running', 'succeeded'];
      let reads = 0;
      dispatchStub.run = () => status(states[reads++] ?? 'succeeded');
      const answer = await answerOf(await call(world, world.grants.g_a as Grant, WAIT));
      expect(reads).toBe(3);
      const envelope = JSON.parse(answer.result?.content[0]?.text ?? '{}') as {
        data: { state: string };
        next?: string;
      };
      expect(envelope.data.state).toBe('succeeded');
      expect(envelope.next).toBeUndefined();
    });

    it('answers the latest status with next=job_wait when the ceiling passes first', async () => {
      const world = await boot([{ grantId: 'g_a', configId: 'cfg-a', machine: 'machine-a' }]);
      dispatchStub.run = () => status('running');
      const answer = await answerOf(
        await call(world, world.grants.g_a as Grant, { ...WAIT, attachMs: 60 })
      );
      const envelope = JSON.parse(answer.result?.content[0]?.text ?? '{}') as {
        data: { state: string };
        next?: string;
        nextPollSeconds?: number;
      };
      expect(envelope.data.state).toBe('running');
      expect(envelope.next).toBe('job_wait');
      expect(envelope.nextPollSeconds).toBeGreaterThan(0);
    });
  });
});

describe('POST /v1/mcp/revoke', () => {
  const revoke = (world: Booted, body: unknown) =>
    world.app.request('/v1/mcp/revoke', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('drops a held grant session, answers dropped, and refuses the grant from then on without the account', async () => {
    const world = await boot([
      { grantId: 'g_a', teamId: 'team-a', configId: 'cfg-a', machine: 'machine-a' },
    ]);
    const grant = world.grants.g_a as Grant;
    expect(
      codeOf(await answerOf(await call(world, grant, { tool: 'repo_status', args: GRAND })))
    ).toBeUndefined();
    expect(world.sessions.size).toBe(1);

    const response = await revoke(world, { grantId: 'g_a' });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ dropped: true });
    expect(world.sessions.size).toBe(0);

    const after = await answerOf(await call(world, grant, { tool: 'repo_status', args: GRAND }));
    expect(after.result?.isError).toBe(true);
    // A grant with no session answers dropped: false.
    expect(await (await revoke(world, { grantId: 'g_a' })).json()).toEqual({ dropped: false });
  });

  it('refuses a malformed body and one that smuggles a field', async () => {
    const world = await boot([]);
    expect((await revoke(world, {})).status).toBe(400);
    expect((await revoke(world, { grantId: 'g_a', secret: 'x' })).status).toBe(400);
  });
});
