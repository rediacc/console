/**
 * A person's yes for one exact call of an outside AI (PLAN-cli-approval-tap AP6), on the real serve app with a real
 * grant session: the call as the MCP Worker posts it, the real digest, and an account server that answers the
 * action-request routes as the real one does (private/account/tests/integration/action-request-mcp.test.ts proves
 * those). The executor seam records what would have run, so "nothing ran" is read there and nowhere else.
 */

import {
  type ActionRequestStatus,
  actionMatchCode,
  actionPollVerifier,
  RaiseGrantRequestSchema,
} from '@rediacc/shared/approval';
import { approvalChallenge, newApprovalNonce, toBase64Url } from '@rediacc/shared/config-crypto';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecuteOptions } from '../../executor/types.js';
import { AgentGrantSessions } from '../agent-grant-session.js';
import { routeAgentPrincipals } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import { SessionStore } from '../sessions.js';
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
  const scratch = mkdtempSync(`${tmpdir()}/rdc-mcp-approval-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
});
process.env.REDIACC_TELEMETRY_DISABLED = '1';

const MACHINE = 'machine-a';
const GRAND_OK: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

interface Row {
  id: string;
  grantId: string;
  digest: string;
  command: string;
  verifier: string;
  status: ActionRequestStatus;
  nonce?: string;
  /** What the person signed; another digest than the row's is a hostile account server. */
  signed?: string;
  receiptFor?: string;
  receiptId?: string;
}

/** The action-request routes as the account server answers them, with the person's hand in `decide`. */
function requestServer() {
  const rows: Row[] = [];
  const server = {
    rows,
    off: false,
    switchedOff: (): boolean => server.off,
    /** Runs before a poll is answered: the person deciding while the call waits. */
    beforePoll: (): void | Promise<void> => undefined,
    decide(status: 'approved' | 'declined', over: Partial<Row> = {}) {
      const row = rows[rows.length - 1] as Row;
      Object.assign(row, { status, nonce: newApprovalNonce(), signed: row.digest, ...over });
    },
    async answer(path: string, init?: RequestInit): Promise<Response> {
      const body: unknown = JSON.parse(init?.body as string);
      if (path === '/action-requests/grant') return await raise(body, init);
      const id = /^\/action-requests\/([^/]+)\/poll$/.exec(path)?.[1];
      await server.beforePoll();
      return await poll(id, (body as { pollSecret: string }).pollSecret);
    },
  };
  async function raise(raw: unknown, init?: RequestInit): Promise<Response> {
    expect(init?.headers).toMatchObject({ authorization: `Bearer ${EXECUTOR_TOKEN}` });
    if (server.switchedOff()) return json({ code: 'ACTION_REQUEST_GRANTS_OFF' }, 403);
    // The real schema: a value that is not readable, or a drawn command the step does not name, is refused.
    const { request } = RaiseGrantRequestSchema.parse(raw);
    let row = rows.find(
      (r) =>
        r.grantId === request.requesterId &&
        r.digest === request.stepDigest &&
        r.verifier === request.pollVerifier &&
        r.status !== 'consumed'
    );
    const known = row !== undefined;
    if (!row && rows.some((r) => r.status === 'pending')) {
      return json({ error: 'one waits already', code: 'ACTION_REQUEST_GRANT_BUSY' }, 409);
    }
    if (!row) {
      row = {
        id: crypto.randomUUID(),
        grantId: request.requesterId,
        digest: request.stepDigest,
        command: request.summary.command,
        verifier: request.pollVerifier,
        status: 'pending',
      };
      rows.push(row);
    }
    return json(
      {
        known,
        approveUrl: `https://account.test/account/approve/${row.id}`,
        request: {
          id: row.id,
          status: row.status,
          matchCode: await actionMatchCode(row.digest, row.id),
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
        },
      },
      known ? 200 : 201
    );
  }
  async function poll(id: string | undefined, secret: string): Promise<Response> {
    const row = rows.find((r) => r.id === id);
    if (!row || (await actionPollVerifier(secret)) !== row.verifier) return json({}, 404);
    if (row.status === 'consumed') return json({ code: 'ACTION_REQUEST_CONSUMED' }, 409);
    if (row.status !== 'approved') return json({ status: row.status });
    row.status = 'consumed';
    const nonce = row.nonce as string;
    const challenge = toBase64Url(await approvalChallenge(row.signed as string, nonce));
    const clientData = JSON.stringify({ type: 'webauthn.get', challenge });
    return json({
      status: 'consumed',
      receipt: {
        requestId: row.receiptId ?? row.id,
        digest: row.digest,
        userId: 'user-1',
        requesterId: row.receiptFor ?? row.grantId,
        nonce,
        assertion: {
          id: 'passkey-1',
          response: {
            clientDataJSON: toBase64Url(new TextEncoder().encode(clientData)),
            authenticatorData: 'AA',
            signature: 'AA',
          },
        },
        expiresAt: Date.now() + 120_000,
      },
    });
  }
  return server;
}

async function boot(over: Partial<Parameters<typeof makeGrant>[0]> = {}, ids = ['g_one']) {
  const made = await Promise.all(
    ids.map((grantId) =>
      makeGrant({
        grantId,
        configId: `cfg-${grantId}`,
        machine: MACHINE,
        config: configOf(`cfg-${grantId}`, MACHINE),
        overrides: { grandRepos: ['demo'], clusterOps: null },
        policies: { org: GRAND_OK },
        ...over,
      })
    )
  );
  const account = fakeAccount(made);
  const requests = requestServer();
  account.actionRequests = (path, init) => requests.answer(path, init);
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
  const app = createServeApp(deps);
  const call = async (tool: string, args: Record<string, unknown>, grantId = ids[0]) => {
    const grant = made.find((g) => g.grantId === grantId) as FakeGrant;
    const response = await app.request('/v1/mcp/call', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grantId,
        secret: grant.secret,
        tool,
        args,
        requestId: `req-${crypto.randomUUID()}`,
        // Shorter than one pause between polls, so a call that waits polls once.
        attachMs: 1_000,
      }),
    });
    expect(response.status).toBe(200);
    const { result } = (await response.json()) as {
      result?: { isError?: boolean; structuredContent?: Record<string, unknown> };
    };
    return { isError: result?.isError, ...(result?.structuredContent ?? {}) } as {
      isError?: boolean;
      code?: string;
      message: string;
      next?: { url?: string; run?: string };
      person?: { run?: string };
      matchCode?: string;
    };
  };
  return { call, requests, executed, sessions, account };
}

type World = Awaited<ReturnType<typeof boot>>;
const DOWN = ['repo_down', { ref: 'demo' }] as const;

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('a call that changes an original', () => {
  it('answers the link and the code at once, runs only after the yes, and only once', async () => {
    const { call, requests, executed } = await boot();
    const first = await call(...DOWN);
    expect(first.code).toBe('PENDING_APPROVAL');
    expect(first.next?.url).toBe(`https://account.test/account/approve/${requests.rows[0]?.id}`);
    expect(first.message).toContain(first.next?.url);
    expect(first.message).toContain(first.matchCode);
    expect(requests.rows[0]?.command).toBe('rdc repo down demo:latest@machine-a');
    expect(first.message).toContain('`rdc repo down demo:latest@machine-a`');

    // The same call again waits; without an answer it says so and asks nobody a second time.
    const again = await call(...DOWN);
    expect(again.code).toBe('PENDING_APPROVAL');
    expect(again.message).toContain('has not answered yet');
    expect(requests.rows).toHaveLength(1);
    expect(executed).toEqual([]);

    requests.decide('approved');
    expect((await call(...DOWN)).isError).toBe(false);
    expect(executed).toHaveLength(1);

    // One yes, one run: the next call asks anew.
    expect((await call(...DOWN)).code).toBe('PENDING_APPROVAL');
    expect(requests.rows).toHaveLength(2);
    expect(executed).toHaveLength(1);
  });

  it('takes a yes that comes while the call waits', async () => {
    const { call, requests, executed } = await boot();
    await call(...DOWN);
    requests.beforePoll = () => requests.decide('approved');
    expect((await call(...DOWN)).isError).toBe(false);
    expect(executed).toHaveLength(1);
  });

  it('runs nothing after a no, and does not ask again', async () => {
    const { call, requests, executed } = await boot();
    await call(...DOWN);
    requests.decide('declined');
    const again = async () => {
      const answer = await call(...DOWN);
      expect(answer.code).toBe('POLICY_DENIED');
      expect(answer.message).toContain('declined');
    };
    await again();
    await again();
    expect(requests.rows).toHaveLength(1);
    expect(executed).toEqual([]);
  });

  it('a yes for one command never runs another', async () => {
    const { call, requests, executed } = await boot();
    await call(...DOWN);
    requests.decide('approved');
    const other = await call('repo_up', { ref: 'demo' });
    expect(other.code).toBe('PENDING_APPROVAL');
    const withMachine = await call('repo_down', { ref: 'demo', machine: MACHINE });
    expect(withMachine.isError).toBe(true);
    expect(executed).toEqual([]);
  });

  it('what the AI adds to the call is no yes', async () => {
    const { call, requests, executed } = await boot();
    for (const extra of [{ confirm: 'demo' }, { confirm: true }]) {
      expect((await call('repo_down', { ref: 'demo', ...extra })).code).toBe('PENDING_APPROVAL');
    }
    expect(requests.rows).toHaveLength(1);
    expect(executed).toEqual([]);
  });

  it('a second command waits its turn', async () => {
    const { call, requests } = await boot();
    await call(...DOWN);
    const busy = await call('repo_up', { ref: 'demo' });
    expect(busy.code).toBe('POLICY_DENIED');
    expect(busy.message).toContain('one waits already');
    expect(requests.rows).toHaveLength(1);
  });
});

describe('what changed while the call waited', () => {
  it.each([
    ['a push of the withdrawal', (w: World) => w.sessions.revoke('g_one')],
    [
      'the config store, which no longer knows the connection',
      (w: World) => {
        w.account.grants.delete('g_one');
        w.account.refused.add('g_one');
      },
    ],
  ])('a connection withdrawn during the wait runs nothing: %s', async (_what, withdraw) => {
    const world = await boot();
    await world.call(...DOWN);
    world.requests.beforePoll = () => {
      world.requests.decide('approved');
      withdraw(world);
    };
    expect((await world.call(...DOWN)).code).toBe('REDIACC_GRANT_REVOKED');
    expect(world.executed).toEqual([]);
  });

  /** The config after `demo:latest` was deleted and made anew: the same name on the same machine. */
  const madeAnew = () => {
    const config = structuredClone(configOf('cfg-g_one', MACHINE));
    const { latest } = config.resources!.repositories!.demo!.tags;
    latest!.repositoryGuid = '99999999-9999-4999-8999-999999999999';
    return config;
  };

  it('a repository made anew under the same name does not get the yes of the old one', async () => {
    const world = await boot();
    await world.call(...DOWN);
    world.requests.decide('approved');
    await world.account.bump('g_one', madeAnew());
    expect((await world.call(...DOWN)).code).toBe('PENDING_APPROVAL');
    expect(world.requests.rows).toHaveLength(2);
    expect(world.executed).toEqual([]);
  });

  it('nor when that happens while the call waits', async () => {
    const world = await boot();
    await world.call(...DOWN);
    world.requests.beforePoll = async () => {
      world.requests.decide('approved');
      await world.account.bump('g_one', madeAnew());
    };
    expect((await world.call(...DOWN)).message).toContain('ran nothing');
    expect(world.executed).toEqual([]);
  });

  it('a repository that moved while the call waited is not the one that was signed', async () => {
    const world = await boot();
    await world.call(...DOWN);
    const config = structuredClone(configOf('cfg-g_one', MACHINE));
    config.resources!.machines!['machine-b'] = { ip: '10.9.9.8', user: 'deploy', port: 22 };
    config.resources!.repositories!.demo!.placement = { machine: 'machine-b' };
    world.requests.beforePoll = async () => {
      world.requests.decide('approved');
      await world.account.bump('g_one', config);
    };
    const answer = await world.call(...DOWN);
    expect(answer.message).toContain('ran nothing');
    expect(world.executed).toEqual([]);
  });

  it('a yes for the original runs on that one only: the same name, moved to another machine, is another command', async () => {
    const world = await boot();
    await world.call(...DOWN);
    world.requests.decide('approved');
    const config = structuredClone(configOf('cfg-g_one', MACHINE));
    config.resources!.machines!['machine-b'] = { ip: '10.9.9.8', user: 'deploy', port: 22 };
    config.resources!.repositories!.demo!.placement = { machine: 'machine-b' };
    await world.account.bump('g_one', config);
    expect((await world.call(...DOWN)).code).toBe('PENDING_APPROVAL');
    expect(world.requests.rows.at(-1)?.command).toBe('rdc repo down demo:latest@machine-b');
    expect(world.executed).toEqual([]);
  });
});

describe('a receipt that does not fit', () => {
  it.each([
    ['signed for another command', { signed: 'b'.repeat(64) }],
    ['made for another connection', { receiptFor: 'g_two' }],
    ['the receipt of another request', { receiptId: 'another' }],
  ])('runs nothing when it was %s', async (_what, over) => {
    const { call, requests, executed } = await boot();
    await call(...DOWN);
    requests.decide('approved', over);
    const answer = await call(...DOWN);
    expect(answer.code).toBe('POLICY_DENIED');
    expect(answer.message).toContain('ran nothing');
    expect(executed).toEqual([]);
  });

  it("one connection's yes is nothing to another", async () => {
    const { call, requests, executed } = await boot({}, ['g_one', 'g_two']);
    await call(...DOWN, 'g_one');
    requests.decide('approved');
    expect((await call(...DOWN, 'g_two')).code).toBe('PENDING_APPROVAL');
    expect(executed).toEqual([]);
  });
});

describe('what is never put to the person', () => {
  it.each([
    ['repo_delete', { ref: 'demo' }],
    ['repo_exec', { ref: 'demo', cmd: 'rm -rf /data' }],
    ['machine_deprovision', { name: MACHINE }],
    // Approved, each of these would lose data that only a backup brings back.
    ['repo_merge', { ref: 'demo', from: 'demo:x', force: true }],
    ['repo_pull', { ref: 'demo', from_machine: 'machine-a', force: true }],
    ['repo_push', { ref: 'demo', to_machine: 'machine-a' }],
  ])('%s', async (tool, args) => {
    const { call, requests, executed } = await boot();
    const answer = await call(tool, args);
    expect(answer.code).toBe('POLICY_DENIED');
    expect(answer.person?.run).toContain('rdc ');
    expect(answer.next).toBeUndefined();
    expect(requests.rows).toEqual([]);
    expect(executed).toEqual([]);
  });

  it('a connection without the right for the original', async () => {
    const { call, requests } = await boot({ overrides: { grandRepos: null, clusterOps: null } });
    expect((await call(...DOWN)).code).toBe('POLICY_DENIED');
    expect(requests.rows).toEqual([]);
  });
});

describe('when the person cannot be asked, the refusal stays as it was', () => {
  it('on a server where it is switched off', async () => {
    const { call, requests, executed } = await boot();
    requests.off = true;
    const answer = await call(...DOWN);
    expect(answer).toMatchObject({ code: 'POLICY_DENIED', person: { run: 'rdc repo down demo' } });
    expect(executed).toEqual([]);
  });

  it('for a connection made before, which says that a new one can', async () => {
    const { call, requests, executed } = await boot({ asks: false });
    const answer = await call(...DOWN);
    expect(answer).toMatchObject({ code: 'POLICY_DENIED', person: { run: 'rdc repo down demo' } });
    expect(answer.message).toContain('a new one can');
    expect(requests.rows).toEqual([]);
    expect(executed).toEqual([]);
  });
});
