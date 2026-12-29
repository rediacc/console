/**
 * Loopback: a real `rdc --proxy` invocation driving a real serve app over real HTTP.
 *
 * This is the test that proves the two halves of the proxy actually fit, and the
 * client half is the ACTUAL CLI: argv goes through the real Commander tree, the
 * real preAction hook decides to proxy, and the real client serializes the
 * request. That matters, because the flaw this replaced was invisible to a test
 * that hand-built requests: `--proxy` used to intercept inside the action body,
 * downstream of config reads a proxy client cannot do, so it died before the wire.
 * A hand-built request skips exactly the code that was broken.
 *
 * It boots the Hono app on an ephemeral port with a fake executor and throwaway
 * keys. Everything between the two ends is production code: the wire schema, the
 * NDJSON framing, the streaming reader, auth, policy, and the CEK grant.
 *
 * What it deliberately does NOT stub: the crypto. The CEK handoff runs real
 * X25519 through Web Crypto, because a grant that only works against a mock is
 * worth nothing.
 *
 * The /v1/command half does not stub the CLI either. It drives the REAL Commander
 * tree in-process, so the command-to-function mapping under test is the one that
 * actually ships: "repo status" reaches repository_status because the real action
 * body said so, not because the test said so. The executor is faked (nothing here
 * touches a machine) and the config is faked (nothing here reads the developer's
 * ~/.config), and those are the only two seams.
 */

import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import { CLI_CONTRACT_VERSION } from '@rediacc/shared/cli-contract';
import {
  cekHandoffEncrypt,
  execChannelGrantEncrypt,
  executorSessionBinding,
  exportAesKey,
  generateCek,
  type SignedSessionOffer,
  verifyExecutorSessionOffer,
} from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { offerKey, sealToOffer, sealToOfferWithChannel } from './grant-fixture.js';

// The dispatched command runs the real CLI, which would otherwise read the developer's own config from disk. This is the config the EXECUTOR holds.
vi.mock('../../config/network-id-discovery.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../config/network-id-discovery.js')>()),
  ensureRepositoryNetworkId: vi.fn(() => Promise.resolve(7)),
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    resetResourceView: vi.fn(),
    getRepository: vi.fn((name: string) =>
      Promise.resolve({ repositoryGuid: `guid-${name}`, credential: 'set', networkId: 7 })
    ),
    getRepositoryKey: vi.fn((name: string) => Promise.resolve(name)),
    getLanguage: vi.fn(() => Promise.resolve('en')),
    applyDefaults: vi.fn((options: Record<string, unknown>) => Promise.resolve(options)),
    setRuntimeConfig: vi.fn(),
    getLocalConfig: vi.fn(() => Promise.resolve({ machines: {}, repositories: {} })),
    getLocalMachine: vi.fn((name: string) =>
      Promise.resolve({ ip: '10.0.0.1', user: 'root', name })
    ),
    // `shop` is placed on `hostinger` so a derived-machine repo verb (`repo cat`, the positional-ref acceptance vehicle after `_refprobe` retired) resolves its execution machine from placement (spec/03 §2.3), not from a dead `-m`.
    getCurrent: vi.fn(() =>
      Promise.resolve({
        state: {},
        resources: {
          repositories: {
            shop: { grand: 'base', tags: { base: {} }, placement: { machine: 'hostinger' } },
            demo: { grand: 'base', tags: { base: {} }, placement: { machine: 'hostinger' } },
            // Distinct placements so the concurrency test derives distinct machines.
            alpha: { grand: 'base', tags: { base: {} }, placement: { machine: 'm1' } },
            beta: { grand: 'base', tags: { base: {} }, placement: { machine: 'm2' } },
          },
        },
      })
    ),
  },
}));

// The CLI reads its proxy bearer token from the account login. This is the only thing the client half needs that a test cannot supply through argv.
const { proxyToken } = vi.hoisted(() => ({ proxyToken: { value: 'rdt_owner' } }));
vi.mock('../../account/subscription-auth.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getSubscriptionTokenState: () => ({ kind: 'ready', token: { token: proxyToken.value } }),
}));

// Telemetry would otherwise try the network on every dispatched command.
process.env.REDIACC_TELEMETRY_DISABLED = '1';

import { createCli } from '../../../cli.js';
import {
  createOutputState,
  DispatchExit,
  runInRequestContext,
} from '../../core/request-context.js';
import { ProxyClient } from '../../executor/proxy-client.js';
import type { ExecuteOptions, ExecuteResult, RenetEvent } from '../../executor/types.js';
import { AuthVerifier } from '../auth.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import { SessionStore } from '../sessions.js';

/** A config with no policy document: owners are allowed, members are not. */
function baseConfig(policy?: unknown): RdcConfig {
  const config = {
    schemaVersion: 3,
    id: '00000000-0000-0000-0000-000000000001',
    version: 1,
    defaults: { language: 'en', datastoreSize: '95%' },
    encryption: { mode: 'plaintext' },
    ...(policy ? { policy } : {}),
  };
  return config as RdcConfig;
}

/** An executor that records what it was asked to do and replays scripted events. */
function fakeExecutor(events: RenetEvent[], result: Partial<ExecuteResult> = {}) {
  const calls: ExecuteOptions[] = [];
  return {
    calls,
    executor: {
      execute(options: ExecuteOptions): Promise<ExecuteResult> {
        calls.push(options);
        for (const event of events) options.onEvent?.(event);
        return Promise.resolve({
          success: true,
          exitCode: 0,
          durationMs: 7,
          stdout: 'done',
          ...result,
        });
      },
    },
  };
}

/** An account server that introspects tokens. */
function fakeAccount(principals: Record<string, unknown>) {
  return vi.fn((_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? '{}')) as { token: string };
    const found = principals[body.token];
    return Promise.resolve(
      new Response(JSON.stringify(found ?? { active: false }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
  }) as unknown as typeof fetch;
}

const OWNER_TOKEN = 'rdt_owner';
const MEMBER_TOKEN = 'rdt_member';

const ACCOUNT_PRINCIPALS = {
  [OWNER_TOKEN]: {
    active: true,
    scopes: ['proxy:exec'],
    orgId: 'org-1',
    teamId: 'team-1',
    createdByUserId: 'user-owner',
    userEmail: 'owner@example.com',
    orgRole: 'owner',
  },
  [MEMBER_TOKEN]: {
    active: true,
    scopes: ['proxy:exec'],
    orgId: 'org-1',
    teamId: 'team-1',
    createdByUserId: 'user-member',
    userEmail: 'member@example.com',
    orgRole: 'member',
  },
};

describe('proxy loopback', () => {
  let server: ReturnType<typeof serve>;
  let baseUrl: string;
  let sessions: SessionStore;
  let audited: unknown[];

  function boot(deps: Partial<ServeDeps> & Pick<ServeDeps, 'executor'>) {
    sessions = new SessionStore();
    audited = [];

    const full: ServeDeps = {
      mode: 'daemon',
      auth: new AuthVerifier({
        accountUrl: 'https://account.test',
        executorToken: 'rdt_executor',
        fetchImpl: fakeAccount(ACCOUNT_PRINCIPALS),
      }),
      sessions,
      crypto: serveCrypto,
      loadConfig: () => Promise.resolve(baseConfig()),
      authorize,
      audit: (event) => {
        audited.push(event);
        return Promise.resolve();
      },
      ...deps,
    };

    const app = createServeApp(full);
    server = serve({ fetch: app.fetch, port: 0 });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  }

  /**
   * Run a REAL `rdc --proxy <url> <command>` against the booted executor.
   *
   * The CLI would end the process with the command's exit code, which a test
   * cannot allow, so the parse runs inside a request context: exitProcess then
   * unwinds this call instead of killing vitest, and the same context captures
   * what the CLI rendered. Both behaviours are production code paths, not test
   * scaffolding, and asserting on the captured output is asserting on exactly
   * what an operator's terminal would have shown.
   */
  async function runCli(
    argv: string[],
    token = OWNER_TOKEN
  ): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    proxyToken.value = token;
    const context = {
      output: createOutputState(),
      stdout: [] as string[],
      stderr: [] as string[],
      // The words of a call within a context set no global option, so the one of this terminal is named here.
      rootOptions: { proxy: baseUrl },
    };

    const exitCode = await runInRequestContext(context, async () => {
      const program = createCli();
      try {
        await program.parseAsync(['--proxy', baseUrl, ...argv], { from: 'user' });
        return 0;
      } catch (error) {
        if (error instanceof DispatchExit) return error.code;
        throw error;
      }
    });

    return {
      exitCode,
      stdout: context.stdout.join('\n'),
      stderr: context.stderr.join('\n'),
    };
  }

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // ─── The client half: a real `rdc --proxy` invocation ──────────────────────

  it('runs a whole command through the real CLI: argv in, rendered events out', async () => {
    const { executor, calls } = fakeExecutor([
      { type: 'step_start', name: 'snapshot' },
      { type: 'step_done', name: 'snapshot', duration_ms: 31 },
      // Renet's own output arrives as events in events mode, which is how it reaches a terminal on a laptop too.
      { type: 'output', msg: 'STATUS: running\n' },
    ]);
    boot({ executor });

    const { exitCode, stdout, stderr } = await runCli(['repo', 'status', 'demo']);

    expect(exitCode).toBe(0);

    // The CLI never touched a machine, never read a repo out of local config, and never resolved a function. The EXECUTOR did all of that by running the command, which is why the fake executor saw repository_status at all.
    expect(calls).toHaveLength(1);
    expect(calls[0].functionName).toBe('repository_status');
    expect(calls[0].machineName).toBe('hostinger');
    expect(calls[0].params).toMatchObject({ repository: 'demo' });
    expect(calls[0].extraMachines).toBeUndefined();

    // The operator sees the same timeline they would have seen locally, because these are renet's own events rendered through the same helpers. The loopback runs the executor in this process and its forced `--output json` sets the process-wide format, so the client renders the timeline to stderr here (a separate laptop process under `-o table` writes it to stdout).
    expect(stderr).toContain('Snapshot created');
    // renet's raw `output` events are NOT rendered for `repo status`: a local run drops them too, and the verb prints its own record (here the plain-text capture) once, exactly as a local run does.
    expect(stdout).not.toContain('STATUS: running');
    // The record is the one line that is exactly `done`; a substring count would also match any other text containing it.
    expect(stdout.split('\n').filter((line) => line.trim() === 'done')).toHaveLength(1);
  });

  it('repo status prints its record from the captured output when no output event streamed', async () => {
    // Only the verbs that print a record of their own (here `repo status` through its status record) show the captured text: the raw-capture fallback is gone, so a silent non-status verb prints nothing. The record is printed once, never twice.
    const { executor } = fakeExecutor([], { stdout: 'the whole answer' });
    boot({ executor });

    const { stdout } = await runCli(['repo', 'status', 'demo']);

    expect(stdout).toContain('the whole answer');
    expect(stdout.match(/the whole answer/g)).toHaveLength(1);
  });

  it('exits non-zero when the command fails at the executor', async () => {
    const { executor } = fakeExecutor([], {
      success: false,
      exitCode: 7,
      error: 'the machine said no',
    });
    boot({ executor });

    const { exitCode, stdout, stderr } = await runCli(['repo', 'status', 'demo']);

    // The exit code an operator scripts against is the one the command chose, carried back across the wire rather than invented by the client.
    expect(exitCode).toBe(7);
    expect(`${stdout}${stderr}`).toContain('the machine said no');
  });

  it('sends only the options the command declares, keyed by long flag', async () => {
    const { executor, calls } = fakeExecutor([]);
    boot({ executor });

    // --skip-router-restart is stored by Commander as `skipRouterRestart`; the
    // wire speaks the contract's long flags, so it has to be turned back.
    await runCli(['repo', 'status', 'demo', '--skip-router-restart']);

    expect(calls).toHaveLength(1);
    // The executor received it as a real flag: the command it ran had it set.
    expect(calls[0].skipRouterRestart).toBe(true);
    // The client's own options never travel: --proxy is the client's business.
    expect(audited[0]).toMatchObject({ commandPath: 'repo status' });
    expect(JSON.stringify(audited[0])).not.toContain('proxy');
  });

  it('ships exactly one audit event per command, attributed to the verified user', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });

    await runCli(['repo', 'status', 'demo']);

    expect(audited).toHaveLength(1);
    expect(audited[0]).toMatchObject({
      commandPath: 'repo status',
      functionName: 'repository_status',
      success: true,
      principal: { userEmail: 'owner@example.com', orgId: 'org-1' },
    });
  });

  it('refuses up front a command the proxy cannot serve, without calling the executor', async () => {
    const { executor, calls } = fakeExecutor([]);
    boot({ executor });

    // `term connect` needs the operator's terminal. The contract says so, and the CLI refuses before a request is ever made.
    await expect(runCli(['term', 'connect', 'hostinger'])).rejects.toThrow(/terminal|--proxy/i);
    expect(calls).toHaveLength(0);
  });

  it('rejects an unknown token', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });

    await expect(runCli(['repo', 'status', 'demo'], 'rdt_nope')).rejects.toThrow(
      /not valid for the executor|401/i
    );
  });

  it('denies a member when the org has no policy document, and never runs the command', async () => {
    const { executor, calls } = fakeExecutor([]);
    boot({ executor });

    await expect(runCli(['repo', 'status', 'demo'], MEMBER_TOKEN)).rejects.toThrow(
      /No policy is configured; members may not run.*An owner or admin must grant access/i
    );

    // Policy is enforced BEFORE execution, not after.
    expect(calls).toHaveLength(0);
  });

  it('enforces a policy document that denies a specific command', async () => {
    const { executor, calls } = fakeExecutor([]);
    boot({
      executor,
      loadConfig: () =>
        Promise.resolve(
          baseConfig({
            version: 1,
            defaults: { commands: { allow: ['repo *'], deny: ['repo status'] } },
          })
        ),
    });

    await expect(runCli(['repo', 'status', 'demo'])).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it('refuses a client whose contract version disagrees with the executor', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });

    const stale = new ProxyClient({
      baseUrl,
      getToken: () => Promise.resolve(OWNER_TOKEN),
      contractVersion: 'contract-from-last-year',
    });

    await expect(stale.run('repo status', { name: 'demo' }, {}, () => {})).rejects.toThrow(
      /contract/i
    );
  });

  it('grants a sealed channel over real X25519 and holds no key', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });

    // 1. Client opens a session; the executor mints an ephemeral keypair.
    const open = await fetch(`${baseUrl}/v1/session`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_TOKEN}` },
    });
    expect(open.status).toBe(200);
    const opened = (await open.json()) as { sessionId: string; offer: SignedSessionOffer };
    // The bare key is not on the wire: the only key to seal to is inside the signed offer.
    expect(Object.keys(opened).sort((a, b) => a.localeCompare(b))).toEqual(['offer', 'sessionId']);
    const { sessionId, offer } = opened;

    // 2. Client verifies the offer against the pinned dev key and seals a v3 channel grant to the offer's key, bound to the session.
    const verified = await verifyExecutorSessionOffer(offer, {
      sessionId,
      orgId: 'org-1',
      target: 'dev',
      now: Date.now(),
    });
    expect(verified.keyId).toBe('dev-1');
    const { blob } = await sealToOfferWithChannel(offer);

    // 3. Executor opens it: the session is sealed and holds a channel, no key.
    const grant = await fetch(`${baseUrl}/v1/session/${sessionId}/cek`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(blob),
    });
    expect(grant.status).toBe(200);

    expect(sessions.isSealed(sessionId)).toBe(true);

    // Closing the session removes its channel.
    sessions.close(sessionId);
    expect(sessions.isSealed(sessionId)).toBe(false);
    expect(sessions.sealedChannel(sessionId)).toBeUndefined();
  });

  it('refuses a grant from a principal who did not open the session (SEC-3)', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });

    // The OWNER opens the session and gets the public key to seal to.
    const open = await fetch(`${baseUrl}/v1/session`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_TOKEN}` },
    });
    const { sessionId, offer } = (await open.json()) as {
      sessionId: string;
      offer: SignedSessionOffer;
    };

    const { blob } = await sealToOfferWithChannel(offer);

    // A DIFFERENT real user, with a perfectly valid token, tries to complete the owner's grant. The executor refuses, and the session stays ungranted.
    const grant = await fetch(`${baseUrl}/v1/session/${sessionId}/cek`, {
      method: 'POST',
      headers: { authorization: `Bearer ${MEMBER_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(blob),
    });

    expect(grant.status).toBe(404);
    expect(sessions.isSealed(sessionId)).toBe(false);
  });

  /** Open a session as the owner and post `blob(offer)` as its grant; the answer and the session id. */
  async function grantWith(
    blob: (offer: SignedSessionOffer, sessionId: string) => Promise<unknown>
  ): Promise<{ status: number; body: { code?: string }; sessionId: string }> {
    const open = await fetch(`${baseUrl}/v1/session`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_TOKEN}` },
    });
    const { sessionId, offer } = (await open.json()) as {
      sessionId: string;
      offer: SignedSessionOffer;
    };
    const grant = await fetch(`${baseUrl}/v1/session/${sessionId}/cek`, {
      method: 'POST',
      headers: { authorization: `Bearer ${OWNER_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify(await blob(offer, sessionId)),
    });
    return { status: grant.status, body: (await grant.json()) as { code?: string }, sessionId };
  }

  it('refuses a v1 or v2 grant carrying the CEK with a coded 400, and keeps the session for a v3 one', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });
    const raw = await exportAesKey(await generateCek());

    for (const carrying of [
      async (offer: SignedSessionOffer) => cekHandoffEncrypt(raw, await offerKey(offer)),
      (offer: SignedSessionOffer) => sealToOffer(raw, offer),
    ]) {
      const refused = await grantWith(carrying);
      expect(refused.status).toBe(400);
      expect(refused.body.code).toBe('EXECUTOR_GRANT_V2_RETIRED');
      expect(sessions.isSealed(refused.sessionId)).toBe(false);
    }

    // Control: a v3 channel grant bound to the session is accepted.
    const accepted = await grantWith(async (offer) => (await sealToOfferWithChannel(offer)).blob);
    expect(accepted.status).toBe(200);
  });

  it('refuses a grant bound to another org or session with a coded 400', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });
    for (const other of [
      (sessionId: string) => ({ sessionId, orgId: 'org-attacker', target: 'dev' }),
      () => ({ sessionId: 'another-session', orgId: 'org-1', target: 'dev' }),
      (sessionId: string) => ({ sessionId, orgId: 'org-1', target: 'eu' }),
    ]) {
      const refused = await grantWith(
        async (offer, sessionId) =>
          (
            await execChannelGrantEncrypt(
              await offerKey(offer),
              executorSessionBinding(other(sessionId))
            )
          ).blob
      );
      expect(refused.status).toBe(400);
      expect(refused.body.code).toBe('EXECUTOR_GRANT_UNBOUND');
      expect(sessions.isSealed(refused.sessionId)).toBe(false);
    }
  });

  it('reports its identity through server-info', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor, mode: 'container', scope: { orgId: 'org-1', teamId: 'team-1' } });

    const info = await new ProxyClient({
      baseUrl,
      getToken: () => Promise.resolve(OWNER_TOKEN),
      contractVersion: CLI_CONTRACT_VERSION,
    }).serverInfo();
    expect(info.mode).toBe('container');
    expect(info.contractVersion).toBe(CLI_CONTRACT_VERSION);
    expect(info.scope).toEqual({ orgId: 'org-1', teamId: 'team-1' });
  });
  // ─── /v1/command: the executor runs the CLI ────────────────────────────────
  //
  // The console has no CLI, so it names a COMMAND and the executor works out the
  // function. Everything below drives the real Commander tree in-process.

  /** POST a command-level request and read the NDJSON stream back. */
  async function postCommand(
    body: Record<string, unknown>,
    token = OWNER_TOKEN
  ): Promise<{
    status: number;
    events: RenetEvent[];
    results: unknown[];
    /** The `kind:'job'` announcements, in arrival order. */
    jobs: { jobId: string; sinceLine: number }[];
    /** Every parsed stream line, in order, with its kind intact. */
    lines: { kind: string; line?: number; event?: RenetEvent }[];
    error?: string;
  }> {
    const response = await fetch(`${baseUrl}/v1/command`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: CLI_CONTRACT_VERSION, ...body }),
    });

    if (!response.ok) {
      const failure = (await response.json()) as { error?: string };
      return {
        status: response.status,
        events: [],
        results: [],
        jobs: [],
        lines: [],
        error: failure.error,
      };
    }

    const text = await response.text();
    const lines = text
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    return {
      status: response.status,
      events: lines.filter((l) => l.kind === 'event').map((l) => l.event as RenetEvent),
      results: lines.filter((l) => l.kind === 'result').map((l) => l.result),
      jobs: lines
        .filter((l) => l.kind === 'job')
        .map((l) => ({ jobId: l.jobId, sinceLine: l.sinceLine })),
      lines,
    };
  }

  it('resolves a command to its renet function by running the real CLI', async () => {
    const { executor, calls } = fakeExecutor([]);
    boot({ executor });

    const { status, results } = await postCommand({
      pathKey: 'repo status',
      positionals: { ref: 'demo' },
    });

    expect(status).toBe(200);
    expect(results).toHaveLength(1);

    // Nothing in this test said "repository_status". The command's own action body did, which is the whole point: the console never needs to know it.
    expect(calls).toHaveLength(1);
    expect(calls[0].functionName).toBe('repository_status');
    expect(calls[0].machineName).toBe('hostinger');
    expect(calls[0].params).toMatchObject({ repository: 'demo' });
  });

  it('streams events and terminates with exactly one result line', async () => {
    const { executor } = fakeExecutor([
      { type: 'step_start', name: 'inspect' },
      { type: 'step_done', name: 'inspect', duration_ms: 12 },
    ]);
    boot({ executor });

    const { events, results } = await postCommand({
      pathKey: 'repo status',
      positionals: { ref: 'demo' },
    });

    // renet's steps verbatim, stamped with their start on the executor's clock and the machine's
    // place; the executor's own wait to dispatch follows once the dispatch returned.
    expect(events.map((e) => [e.type, e.name, e.place])).toEqual([
      ['step_start', 'inspect', 'machine'],
      ['step_done', 'inspect', 'machine'],
      ['step_done', 'executor_admit', 'executor'],
    ]);
    expect(events[1].duration_ms).toBe(12);
    expect(typeof events[1].started_at_ms).toBe('number');
    expect(results).toHaveLength(1);
    expect((results[0] as ExecuteResult).success).toBe(true);
  });

  it('audits the function the command actually ran, not the path it was asked for', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });

    await postCommand({ pathKey: 'repo status', positionals: { ref: 'demo' } });

    expect(audited).toHaveLength(1);
    expect(audited[0]).toMatchObject({
      commandPath: 'repo status',
      functionName: 'repository_status',
      machineName: 'hostinger',
      success: true,
      principal: { userEmail: 'owner@example.com' },
    });
  });

  it('denies on the command path BEFORE the CLI runs at all', async () => {
    const { executor, calls } = fakeExecutor([]);
    boot({
      executor,
      loadConfig: () =>
        Promise.resolve(
          baseConfig({
            version: 1,
            defaults: { commands: { allow: ['repo *'], deny: ['repo status'] } },
          })
        ),
    });

    const { status } = await postCommand({
      pathKey: 'repo status',
      positionals: { ref: 'demo' },
    });

    expect(status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  it('refuses a param that is not a declared option, so argv cannot be smuggled', async () => {
    const { executor, calls } = fakeExecutor([]);
    boot({ executor });

    const { status, error } = await postCommand({
      pathKey: 'repo status',
      positionals: { ref: 'demo' },
      params: { 'not-an-option': 'x' },
    });

    expect(status).toBe(400);
    expect(error).toMatch(/no --not-an-option option/i);
    expect(calls).toHaveLength(0);
  });

  it('refuses an unknown command path', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });

    const { status, error } = await postCommand({ pathKey: 'repo nonsense', params: {} });
    expect(status).toBe(400);
    expect(error).toMatch(/no "rdc repo nonsense" command/i);
  });

  it('refuses a command that needs a terminal', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });

    const { status, error } = await postCommand({
      pathKey: 'term connect',
      params: { machine: 'hostinger' },
    });

    expect(status).toBe(400);
    expect(error).toMatch(/needs a terminal/i);
  });

  it('keeps two concurrent commands from contaminating each other', async () => {
    // Both requests run the same command at the same time, each with its own params and its own scripted events. A module-global output buffer or a
    // shared event subscriber would cross the wires here; AsyncLocalStorage is
    // what keeps them apart, and this is the test that proves it.
    const calls: ExecuteOptions[] = [];
    const executor = {
      async execute(options: ExecuteOptions): Promise<ExecuteResult> {
        calls.push(options);
        const repo = String(options.params?.repository);
        // Yield, so the two dispatches genuinely interleave rather than running one after the other.
        await new Promise((resolve) => setTimeout(resolve, 20));
        options.onEvent?.({ type: 'log', msg: `event-for-${repo}` });
        await new Promise((resolve) => setTimeout(resolve, 20));
        options.onEvent?.({ type: 'step_done', name: repo, duration_ms: 1 });
        return { success: true, exitCode: 0, durationMs: 5, stdout: `stdout-for-${repo}` };
      },
    };
    boot({ executor });

    const [alpha, beta] = await Promise.all([
      postCommand({ pathKey: 'repo status', positionals: { ref: 'alpha' } }),
      postCommand({ pathKey: 'repo status', positionals: { ref: 'beta' } }),
    ]);

    // Each command reached the executor with its OWN params.
    expect(calls).toHaveLength(2);
    expect(
      calls.map((c) => String(c.params?.repository)).sort((a, b) => a.localeCompare(b))
    ).toEqual(['alpha', 'beta']);

    // And each response carries only its OWN events. This is the assertion a global buffer fails: alpha would see beta's events too.
    // Each run opens with its own executor_admit leg, exactly one; only that leg is set aside, so any
    // other executor-side step crossing between the requests still fails the comparison.
    type Event = { msg?: string; name?: string; place?: string };
    const admit = (e: Event) => e.place === 'executor' && e.name === 'executor_admit';
    expect(alpha.events.filter(admit)).toHaveLength(1);
    expect(beta.events.filter(admit)).toHaveLength(1);
    const own = (e: Event) => !admit(e);
    const alphaEvents = alpha.events.filter(own).map((e) => e.msg ?? e.name);
    const betaEvents = beta.events.filter(own).map((e) => e.msg ?? e.name);
    expect(alphaEvents).toEqual(['event-for-alpha', 'alpha']);
    expect(betaEvents).toEqual(['event-for-beta', 'beta']);

    expect(alpha.results).toHaveLength(1);
    expect(beta.results).toHaveLength(1);
    expect((alpha.results[0] as ExecuteResult).stdout).toBe('stdout-for-alpha');
    expect((beta.results[0] as ExecuteResult).stdout).toBe('stdout-for-beta');
  });

  // ─── The ref concept: a positional round-trips over the proxy ──────────────
  //
  // `repo cat <ref>` is the acceptance vehicle after `_refprobe` retired (spec/03 §10): the first REAL positional-carrying leaf that calls getExecutor().execute, so the fake observes the round-trip. Its machine is DERIVED from placement (§2.3), which is exactly what a positional ref buys us: the client never sends a machine, the executor resolves `shop` -> `hostinger` from its own
  // config.

  it('carries a positional ref through the real CLI over --proxy', async () => {
    // repo cat decodes an `RDC_CAT_B64:` marker from the executor's stdout; give
    // it one so the read succeeds and the exit code stays 0.
    const { executor, calls } = fakeExecutor([], { stdout: 'RDC_CAT_B64:c2hvcA==' });
    boot({ executor });

    const { exitCode } = await runCli(['repo', 'cat', 'shop', '--remote-file', '/etc/hostname']);
    expect(exitCode).toBe(0);

    // The CLI serialised <ref> into the positionals bag; the executor ran the real
    // command, whose action body derived the machine and dispatched repository_cat through getExecutor(). None of that happened on the client, the fake saw the call because the command ran server-side, machine derived from placement.
    expect(calls).toHaveLength(1);
    expect(calls[0].functionName).toBe('repository_cat');
    expect(calls[0].machineName).toBe('hostinger');
    expect(calls[0].params).toMatchObject({ repository: 'shop', path: '/etc/hostname' });
  });

  it('accepts the positionals bag at /v1/command and refuses an undeclared positional', async () => {
    const { executor, calls } = fakeExecutor([], { stdout: 'RDC_CAT_B64:c2hvcA==' });
    boot({ executor });

    const ok = await postCommand({
      pathKey: 'repo cat',
      params: { 'remote-file': '/etc/hostname' },
      positionals: { ref: 'shop' },
    });
    expect(ok.status).toBe(200);
    expect(calls[0]?.params).toMatchObject({ repository: 'shop', path: '/etc/hostname' });

    // A positional the contract did not declare is argv injection, so it is a 400.
    const bad = await postCommand({
      pathKey: 'repo cat',
      params: { 'remote-file': '/etc/hostname' },
      positionals: { ref: 'shop', sneaky: 'x' },
    });
    expect(bad.status).toBe(400);
    expect(bad.error).toMatch(/has no sneaky positional/i);
  });

  it('scopes policy on a positional-addressed repo, not just a flag (fail-open risk #1)', async () => {
    const { executor, calls } = fakeExecutor([], { stdout: 'RDC_CAT_B64:c2hvcA==' });
    boot({
      executor,
      loadConfig: () =>
        Promise.resolve(
          baseConfig({
            version: 1,
            defaults: { commands: { allow: ['repo *'] }, repos: ['locked-*'] },
          })
        ),
    });

    // repo cat names its repo POSITIONALLY ('shop'), which is not in the repos allowlist. Before targetFrom read the positionals bag, this resolved undefined and the repo-scoped rule silently stopped matching, the command ran unscoped. Now it is denied, and the executor is never called.
    const { status } = await postCommand({
      pathKey: 'repo cat',
      params: { 'remote-file': '/etc/hostname' },
      positionals: { ref: 'shop' },
    });
    expect(status).toBe(403);
    expect(calls).toHaveLength(0);
  });

  // ─── Detach: the kind:'job' line and the poll route ───────────────────

  it('emits a kind:job line before the events when the executor detaches', async () => {
    // A fake that detaches: it announces the job, then streams ordinal-tagged events exactly as LocalExecutorService replays a detached job's spool.
    const executor = {
      execute(options: ExecuteOptions): Promise<ExecuteResult> {
        options.onJobStarted?.('j18c1c04dd251ce26-0ccf9fe5');
        options.onEvent?.({ type: 'step_start', name: 'snapshot' }, 1);
        options.onEvent?.({ type: 'step_done', name: 'snapshot', duration_ms: 5 }, 2);
        return Promise.resolve({ success: true, exitCode: 0, durationMs: 9 });
      },
    };
    boot({ executor });

    const { jobs, lines, results } = await postCommand({
      pathKey: 'repo status',
      positionals: { ref: 'demo' },
    });

    // The job announcement leads, before the first event, so a client can re-attach even if the connection drops before any event arrives.
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ jobId: 'j18c1c04dd251ce26-0ccf9fe5', sinceLine: 0 });
    const kinds = lines.map((l) => l.kind);
    expect(kinds[0]).toBe('job');
    expect(kinds.indexOf('job')).toBeLessThan(kinds.indexOf('event'));

    // Exactly one result, last.
    expect(results).toHaveLength(1);
    expect(kinds[kinds.length - 1]).toBe('result');

    // The event lines carry their spool-line ordinals, for exactly-once re-attach.
    // The `run_cancellable` event after the job line and the executor's own opening step carry none, since neither was a spool line.
    expect(lines.filter((l) => l.kind === 'event').map((l) => l.line)).toEqual([
      undefined,
      1,
      2,
      undefined,
    ]);
  });

  it('poll route rejects a job id renet could not have minted, before any SSH', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });

    // A bad id would be interpolated into a remote shell command, so assertJobId runs before anything reaches a machine: this is a 400, not a stream.
    const res = await fetch(`${baseUrl}/v1/jobs/not-a-real-id/poll?machine=hostinger`, {
      headers: { authorization: `Bearer ${OWNER_TOKEN}` },
    });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error?: string }).error).toMatch(/job id/i);
  });

  it('poll route needs a token and a machine', async () => {
    const { executor } = fakeExecutor([]);
    boot({ executor });
    const id = 'j18c1c04dd251ce26-0ccf9fe5';

    const noToken = await fetch(`${baseUrl}/v1/jobs/${id}/poll?machine=hostinger`);
    expect(noToken.status).toBe(401);

    const noMachine = await fetch(`${baseUrl}/v1/jobs/${id}/poll`, {
      headers: { authorization: `Bearer ${OWNER_TOKEN}` },
    });
    expect(noMachine.status).toBe(400);
  });

  it('poll route denies on the job logs policy, scoped to the machine', async () => {
    const { executor } = fakeExecutor([]);
    boot({
      executor,
      // An allowlist that does not include `job *`, so polling (which the route authorizes as `job logs`) is denied.
      loadConfig: () =>
        Promise.resolve(baseConfig({ version: 1, defaults: { commands: { allow: ['repo *'] } } })),
    });

    const res = await fetch(
      `${baseUrl}/v1/jobs/j18c1c04dd251ce26-0ccf9fe5/poll?machine=hostinger`,
      { headers: { authorization: `Bearer ${OWNER_TOKEN}` } }
    );
    expect(res.status).toBe(403);
  });
});
