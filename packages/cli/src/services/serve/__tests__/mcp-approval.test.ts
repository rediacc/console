/**
 * A person's yes for one exact call of an outside AI (PLAN-cli-approval-tap AP6), on the real serve app with a real
 * grant session: the call as the MCP Worker posts it, the real digest, and an account server that answers the
 * action-request routes as the real one does (private/account/tests/integration/action-request-mcp.test.ts proves
 * those). The executor seam records what would have run, so "nothing ran" is read there and nowhere else.
 */

import { createHash, generateKeyPairSync, sign as signWith } from 'node:crypto';
import {
  type ActionRequestStatus,
  actionMatchCode,
  actionPollVerifier,
  askOf,
  type DeleteQuestion,
  deleteChallenge,
  newPageSigner,
  RaiseGrantRequestSchema,
  type SignedAssertion,
  type SignedName,
} from '@rediacc/shared/approval';
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_DATASTORE_PATH,
  WK_MCP_EU_HOST,
  WK_MCP_US_HOST,
} from '@rediacc/shared/config/well-known.generated';
import {
  type AgentGrantDeletes,
  approvalChallenge,
  newApprovalNonce,
  toBase64Url,
} from '@rediacc/shared/config-crypto';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecuteOptions, ExecuteResult } from '../../executor/types.js';
import { AgentGrantSessions } from '../agent-grant-session.js';
import { routeAgentPrincipals } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { SPEND_APPROVAL_URL } from '../mcp-delete.js';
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
  /** A delete's sealed question, and the answer of the person's passkey to it. */
  deletion?: DeleteQuestion;
  assertion?: SignedAssertion;
  /** The typed name as the page signed it. */
  typed?: SignedName;
}

type Raised = ReturnType<typeof RaiseGrantRequestSchema.parse>;

function newRow(request: Raised['request'], deletion: Raised['deletion']): Row {
  return {
    id: crypto.randomUUID(),
    grantId: request.requesterId,
    digest: request.stepDigest,
    command: request.summary.command,
    verifier: request.pollVerifier,
    status: 'pending',
    ...(deletion ? { deletion } : {}),
  };
}

/** Whether a row is the request of this very call, and not used up. */
function isOf(
  row: Row,
  request: { requesterId: string; stepDigest: string; pollVerifier: string }
): boolean {
  const [grantId, digest, verifier] = [row.grantId, row.digest, row.verifier];
  const wanted = [request.requesterId, request.stepDigest, request.pollVerifier];
  return [grantId, digest, verifier].join() === wanted.join() && row.status !== 'consumed';
}

/** The assertion of an ordinary yes, whose signature the account server has checked. */
function ordinaryAssertion(challenge: string): SignedAssertion {
  const clientData = JSON.stringify({ type: 'webauthn.get', challenge });
  return {
    id: 'passkey-1',
    response: {
      clientDataJSON: toBase64Url(new TextEncoder().encode(clientData)),
      authenticatorData: 'AA',
      signature: 'AA',
    },
  };
}

/** What the one poll of an approved request answers. */
async function redeemed(row: Row) {
  const nonce = row.nonce as string;
  const challenge = toBase64Url(await approvalChallenge(row.signed as string, nonce));
  return {
    status: 'consumed',
    receipt: {
      requestId: row.receiptId ?? row.id,
      digest: row.digest,
      userId: 'user-1',
      requesterId: row.receiptFor ?? row.grantId,
      nonce,
      assertion: row.assertion ?? ordinaryAssertion(challenge),
      expiresAt: Date.now() + 120_000,
    },
    ...(row.deletion ? { deletion: row.deletion } : {}),
    ...(row.typed ? { typed: row.typed } : {}),
  };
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
    const { request, deletion } = RaiseGrantRequestSchema.parse(raw);
    let row = rows.find((r) => isOf(r, request));
    const known = row !== undefined;
    if (!row && rows.some((r) => r.status === 'pending')) {
      return json({ error: 'one waits already', code: 'ACTION_REQUEST_GRANT_BUSY' }, 409);
    }
    if (!row) {
      row = newRow(request, deletion);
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
    return json(await redeemed(row));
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
  /** What a machine function answers in place of a plain success. */
  const answers = new Map<string, ExecuteResult>();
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
        const plain = { success: true, exitCode: 0, durationMs: 1, stdout: 'ok' };
        return Promise.resolve(answers.get(options.functionName) ?? plain);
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
      result?: {
        isError?: boolean;
        structuredContent?: Record<string, unknown>;
        content?: { text?: string }[];
      };
    };
    const text = (result?.content ?? []).map((part) => part.text ?? '').join('\n');
    return { isError: result?.isError, text, ...(result?.structuredContent ?? {}) } as {
      isError?: boolean;
      text: string;
      code?: string;
      message: string;
      next?: { url?: string; run?: string };
      person?: { run?: string };
      matchCode?: string;
    };
  };
  return { call, requests, executed, answers, sessions, account };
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

describe('the deletion of an original', () => {
  const PAGE = {
    rpId: new URL(WK_ACCOUNT_DEFAULT_ORIGIN).hostname,
    origin: `https://${WK_MCP_EU_HOST}`,
  };
  const DELETE = ['repo_delete', { ref: 'demo' }] as const;
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const stranger = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const key: AgentGrantDeletes['key'] = {
    credentialId: 'passkey-1',
    algorithm: 'ES256',
    spki: publicKey.export({ type: 'spki', format: 'der' }).toString('base64url'),
    ...PAGE,
  };
  const ticked = { deletes: { key } };
  const GUID = '11111111-1111-4111-8111-111111111111';
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
  /** What a machine says that has set an app aside until then. */
  const kept = (until: string) => ({
    ...{ success: true, exitCode: 0, durationMs: 1 },
    stdout: JSON.stringify({
      ...{ guid: GUID, name: 'demo', until, earliestEnd: until, datastore: WK_DATASTORE_PATH },
      ...{ size: 1, sizeOnlyHere: 1, freeBytes: 1, alreadyAside: false, resumed: false },
      ...{ problem: null, problemText: null, reservedPorts: [], reservedPortsText: null },
    }),
  });

  /** The app with two copies beside it. */
  function withCopies() {
    const config = structuredClone(configOf('cfg-g_one', MACHINE));
    const { tags } = config.resources!.repositories!.demo!;
    const copyOf = (digit: string) => ({
      repositoryGuid: GUID.replaceAll('1', digit),
      grandGuid: GUID,
    });
    Object.assign(tags, {
      test: copyOf('2'),
      acme: copyOf('3'),
    });
    return config;
  }

  /** The memory of used approvals, which outlives the executor. */
  function memory() {
    const spent: string[] = [];
    const spend = vi.fn((url: string, init: RequestInit) => {
      expect(url).toBe(SPEND_APPROVAL_URL);
      const { seal } = JSON.parse(init.body as string) as { seal: string };
      const first = !spent.includes(seal);
      spent.push(seal);
      return Promise.resolve(json({ first }));
    });
    vi.stubGlobal('fetch', spend);
    return { spent, spend };
  }
  afterEach(() => vi.unstubAllGlobals());

  interface Signing {
    origin?: string;
    by?: typeof privateKey;
    /** Changes the question after the executor sealed it, as a hostile account server could. */
    changed?: Partial<DeleteQuestion>;
    /** Signs what an ordinary approval signs. */
    ordinary?: boolean;
    /** The name the page signed; null for a yes that no name came with. */
    typed?: string | null;
    /** Another page than the one whose key the passkey signed. */
    otherPage?: boolean;
  }

  /** The person's page: it signs what it draws. */
  async function sign(row: Row, over: Signing = {}) {
    row.deletion = { ...(row.deletion as DeleteQuestion), ...over.changed };
    const nonce = newApprovalNonce();
    const { deletion } = row;
    const page = await newPageSigner();
    const { pageKey } = page;
    const signed = { seal: deletion.seal, nonce, pageKey };
    const challenge = over.ordinary
      ? toBase64Url(await approvalChallenge(row.digest, nonce))
      : await deleteChallenge(await askOf(row.digest, deletion), signed);
    const { typed = 'demo' } = over;
    const signer = over.otherPage ? await newPageSigner() : page;
    if (typed !== null) {
      row.typed = { pageKey: signer.pageKey, signature: await signer.sign(challenge, typed) };
    }
    const client = Buffer.from(
      JSON.stringify({ type: 'webauthn.get', challenge, origin: over.origin ?? PAGE.origin })
    );
    const hash = (data: string | Buffer) => createHash('sha256').update(data).digest();
    const data = Buffer.concat([hash(PAGE.rpId), Buffer.from([5, 0, 0, 0, 1])]);
    const signature = signWith(
      'sha256',
      Buffer.concat([data, hash(client)]),
      over.by ?? privateKey
    );
    Object.assign(row, {
      status: 'approved',
      nonce,
      signed: row.digest,
      assertion: {
        id: key.credentialId,
        response: {
          clientDataJSON: client.toString('base64url'),
          authenticatorData: data.toString('base64url'),
          signature: signature.toString('base64url'),
        },
      },
    });
  }
  /** Everything but the two questions to the machine: is it kept already, and could it be kept. */
  const ranOf = (executed: ExecuteOptions[]) =>
    executed.filter(
      ({ functionName }) => !/^repository_(delete_check|deleted_list)$/.test(functionName)
    );
  const deletesOf = (executed: ExecuteOptions[]) =>
    executed.filter(({ functionName }) =>
      /^repository_delete(?!d_list$|_check$)/.test(functionName)
    );
  it.each([
    ['the portal', WK_ACCOUNT_DEFAULT_ORIGIN],
    ['another region', `https://${WK_MCP_US_HOST}`],
  ])(
    'a connection whose key signs on the page of %s asks for no delete',
    async (_which, origin) => {
      memory();
      const { call, requests } = await boot({
        deletes: { key: { ...key, origin } },
      });
      expect((await call(...DELETE)).code).toBe('POLICY_DENIED');
      expect(requests.rows).toEqual([]);
    }
  );

  it('is asked with what the config knows, and runs once after the passkey and the name', async () => {
    const { spent } = memory();
    const { call, requests, executed } = await boot(ticked);
    const asked = await call(...DELETE);
    expect(asked.code).toBe('PENDING_APPROVAL');
    expect(asked.message).toContain('at least seven days');
    const [row] = requests.rows;
    expect(row?.command).toBe('rdc repo delete demo:latest@machine-a');
    expect(row?.deletion).toMatchObject({
      facts: { keptDays: 7, copiesPartial: false },
    });
    // The AI can read the whole question by its link.
    expect(row?.deletion?.facts).toEqual({
      ...{ backup: null, copies: expect.any(Array), copiesPartial: false, keptDays: 7 },
    });
    expect(row?.deletion?.facts.copies).not.toContain('demo:latest');
    await sign(row as Row);
    await call(...DELETE);
    expect(deletesOf(executed).map(({ functionName }) => functionName)).toEqual([
      'repository_delete_keep',
    ]);
    expect(spent).toEqual([row?.deletion?.seal]);
    expect((await call(...DELETE)).code).toBe('PENDING_APPROVAL');
    expect(deletesOf(executed)).toHaveLength(1);
  });

  it('the person is not asked when the machine could not keep the disk, and a yes given before stays unused', async () => {
    const { spent } = memory();
    const { call, requests, executed, answers } = await boot(ticked);
    const away = { success: false, exitCode: 1, durationMs: 1, error: 'no route to host' };
    answers.set('repository_delete_check', away);
    const refused = await call(...DELETE);
    expect(refused.code).toBe('POLICY_DENIED');
    expect(refused.message).toContain('The person was not asked');
    expect(requests.rows).toEqual([]);

    answers.delete('repository_delete_check');
    await call(...DELETE);
    await sign(requests.rows[0] as Row);
    answers.set('repository_delete_check', away);
    expect((await call(...DELETE)).code).toBe('POLICY_DENIED');
    expect([spent, deletesOf(executed)]).toEqual([[], []]);
    answers.delete('repository_delete_check');
    await call(...DELETE);
    expect(deletesOf(executed)).toHaveLength(1);
  });

  it('tells the AI until when the disk is kept, and calls a delete without that an error', async () => {
    memory();
    const { call, requests, answers } = await boot(ticked);
    const deleted = async () => {
      await call(...DELETE);
      await sign(requests.rows.at(-1) as Row);
      return await call(...DELETE);
    };
    const until = inDays(8);
    answers.set('repository_delete_keep', kept(until));
    const good = await deleted();
    expect(good.isError).toBeFalsy();
    expect(good.text).toContain(until.slice(0, 10));
    expect(good.text).not.toContain('sooner than seven days');
    answers.set('repository_delete_keep', kept(inDays(2)));
    expect((await deleted()).text).toContain('sooner than seven days');
    // The plain "ok" of a machine that names no end.
    answers.delete('repository_delete_keep');
    expect((await deleted()).isError).toBe(true);
  });

  it('names no copy outside the limits of the connection', async () => {
    memory();
    const copies = async (scope: object) => {
      const config = withCopies();
      const { call, requests } = await boot({
        ...ticked,
        config,
        scope: { readOnly: false, ...scope },
      });
      expect((await call(...DELETE)).code).toBe('PENDING_APPROVAL');
      return (requests.rows[0] as Row).deletion?.facts;
    };
    const all = await copies({});
    expect(all).toMatchObject({ copies: ['demo:acme', 'demo:test'], copiesPartial: false });
    const byName = await copies({ repos: ['demo', 'demo:latest', 'demo:test'] });
    expect(byName).toMatchObject({ copies: ['demo:test'], copiesPartial: true });
    // An app and its copies are on one machine, so a limit on machines hides none of them; that there may be more is said.
    expect(await copies({ machines: [MACHINE] })).toMatchObject({
      ...{ copies: ['demo:acme', 'demo:test'], copiesPartial: true },
    });
  });

  it('nobody is asked about an app that lies aside already, and the answer says until when', async () => {
    memory();
    const { call, requests, answers } = await boot(ticked);
    const until = inDays(3);
    const entry = { guid: GUID, name: 'demo', until, earliestEnd: until, livesHere: false };
    answers.set('repository_deleted_list', {
      ...{ success: true, exitCode: 0, durationMs: 1 },
      stdout: JSON.stringify({ deleted: [entry], error: null }),
    });
    const refused = await call(...DELETE);
    expect(refused.message).toContain('is deleted already');
    expect(refused.message).toContain(until.slice(0, 10));
    expect(requests.rows).toEqual([]);

    // The app is in use there, and what lies aside is an older disk of it: the engine says so for the app or for the entry.
    for (const said of [
      { lives: true, deleted: [entry] },
      { deleted: [{ ...entry, livesHere: true }] },
    ]) {
      answers.set('repository_deleted_list', {
        ...{ success: true, exitCode: 0, durationMs: 1 },
        stdout: JSON.stringify({ ...said, error: null }),
      });
      const asked = await boot(ticked);
      for (const [name, answer] of answers) asked.answers.set(name, answer);
      expect((await asked.call(...DELETE)).code).toBe('PENDING_APPROVAL');
    }
  });

  it('a yes covers the app and the connection it was given for, and nothing that took their place', async () => {
    memory();
    const yesAfter = async (change: (config: ReturnType<typeof configOf>) => void) => {
      const world = await boot(ticked);
      await world.call(...DELETE);
      const config = structuredClone(configOf('cfg-g_one', MACHINE));
      change(config);
      world.requests.beforePoll = async () => {
        await sign(world.requests.rows[0] as Row);
        await world.account.bump('g_one', config);
      };
      const answer = await world.call(...DELETE);
      return [answer.isError, deletesOf(world.executed)];
    };
    const moved = await yesAfter((config) => {
      config.resources!.machines!['machine-b'] = { ip: '10.9.9.8', user: 'deploy', port: 22 };
      config.resources!.repositories!.demo!.placement = { machine: 'machine-b' };
    });
    expect(moved).toEqual([true, []]);
    const replaced = await yesAfter((config) => {
      config.resources!.repositories!.demo!.tags!.latest!.repositoryGuid = GUID.replaceAll(
        '1',
        '4'
      );
    });
    expect(replaced).toEqual([true, []]);
    const two = await boot(ticked, ['g_one', 'g_two']);
    await two.call(...DELETE, 'g_one');
    await sign(two.requests.rows[0] as Row);
    expect((await two.call(...DELETE, 'g_two')).code).toBe('PENDING_APPROVAL');
    expect(deletesOf(two.executed)).toEqual([]);
  });

  it('nobody is asked about an app that the config counts as a copy', async () => {
    memory();
    const config = structuredClone(configOf('cfg-g_one', MACHINE));
    const source = GUID.replaceAll('1', '5');
    config.resources!.repositories!.source = {
      ...{ grand: 'latest', placement: { machine: MACHINE } },
      tags: { latest: { repositoryGuid: source } },
    };
    // An app that was restored and still names the one it came from.
    Object.assign(config.resources!.repositories!.demo!.tags!.latest!, { grandGuid: source });
    const { call, requests, executed } = await boot({ ...ticked, config });
    const refused = await call(...DELETE);
    expect(refused.isError).toBe(true);
    expect(refused.message).toContain('counts as a copy');
    expect(requests.rows).toEqual([]);
    expect(deletesOf(executed)).toEqual([]);
  });

  it('a used yes runs nothing, though the account server hands it out again', async () => {
    memory();
    const { call, requests, executed } = await boot(ticked);
    await call(...DELETE);
    const row = requests.rows[0] as Row;
    await sign(row);
    await call(...DELETE);
    row.status = 'approved';
    expect((await call(...DELETE)).message).toContain('ran nothing');
    expect(deletesOf(executed)).toHaveLength(1);
  });

  it('nothing runs when the memory does not answer', async () => {
    memory().spend.mockRejectedValue(new TypeError('network'));
    const { call, requests, executed } = await boot(ticked);
    await call(...DELETE);
    await sign(requests.rows[0] as Row);
    const answer = await call(...DELETE);
    expect(answer.message).toContain('memory of used approvals');
    expect(answer.message).toContain('Nothing was changed');
    expect(deletesOf(executed)).toEqual([]);
  });

  it.each<[string, Signing]>([
    ['by another passkey', { by: stranger.privateKey }],
    ['on the portal', { origin: WK_ACCOUNT_DEFAULT_ORIGIN }],
    ['as an ordinary approval', { ordinary: true }],
    ['over another time', { changed: { requestedAt: Date.now() + 1 } }],
    ['over another repository', { changed: { guid: 'another' } }],
    [
      'over other facts',
      {
        changed: {
          facts: {
            copies: [],
            copiesPartial: false,
            backup: { snapshotId: 's', provenAt: 'today' },
            keptDays: 7,
          },
        },
      },
    ],
    ['without a typed name', { typed: null }],
    ['with another name', { typed: 'demo2' }],
    ['with a name that another page signed', { otherPage: true }],
  ])('a yes given %s runs nothing', async (_how, signing) => {
    const { spent } = memory();
    const { call, requests, executed } = await boot(ticked);
    await call(...DELETE);
    await sign(requests.rows[0] as Row, signing);
    expect((await call(...DELETE)).message).toContain('ran nothing');
    expect(ranOf(executed)).toEqual([]);
    expect(spent).toEqual([]);
  });

  it('is not asked about without the tick, nor with anything beside the repository', async () => {
    memory();
    const plain = await boot();
    expect((await plain.call(...DELETE)).code).toBe('POLICY_DENIED');
    const { call, requests } = await boot(ticked);
    for (const extra of [{ purge_backups: true }, { 'purge-backups': true }, { now: true }]) {
      expect((await call('repo_delete', { ref: 'demo', ...extra })).isError).toBe(true);
    }
    expect([...plain.requests.rows, ...requests.rows]).toEqual([]);
  });

  it('the tick gives no other command that cannot be undone', async () => {
    memory();
    const { call, requests, executed } = await boot(ticked);
    expect((await call('machine_remove', { name: MACHINE })).isError).toBe(true);
    expect(requests.rows).toEqual([]);
    expect(ranOf(executed)).toEqual([]);
  });
});
