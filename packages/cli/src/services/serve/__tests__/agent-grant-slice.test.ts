/**
 * Agent grants on leaf keys (PLAN-config-unlock-security E10): a grant session opens only the leaves its wrapped
 * slice carries keys for, and a grant run never pushes: its write applies to the call's own copy of the document, and
 * the change leaves sealed under the grant's intent key to the account server for approval, never in clear in the
 * answer; a grant with no intent key drops the change and the answer says so.
 */

import { deriveAuthTag, openAgentIntents } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { leafPointersOf, wireSections } from '@rediacc/shared/config-slices';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const scratch = mkdtempSync(`${tmpdir()}/rdc-grant-slice-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
});
process.env.REDIACC_TELEMETRY_DISABLED = '1';

// The dispatch is scripted: a case either writes through the request scope the dispatch is built around, or does not.
const { dispatchStub } = vi.hoisted(() => ({
  dispatchStub: {
    writes: false,
    /** Set, the run goes on until this ends, as a job unless `jobless`. */
    job: undefined as Promise<void> | undefined,
    jobless: false,
  },
}));
vi.mock('../command-dispatch.js', async (original) => {
  const real = await original<typeof import('../command-dispatch.js')>();
  const { createRequestConfigScope } = await import('../../core/request-context.js');
  return {
    ...real,
    dispatchCommand: async (args: Parameters<typeof real.dispatchCommand>[0]) => {
      if (dispatchStub.job) {
        if (!dispatchStub.jobless) args.onJobStarted?.('job-1', 'machine-a');
        await dispatchStub.job;
      }
      if (dispatchStub.writes && args.config) {
        const scope = createRequestConfigScope(args.config);
        await scope.writeback?.write((config) => {
          const machines = config.resources?.machines as Record<string, unknown>;
          machines['machine-new'] = { ip: '10.7.7.7', user: 'deploy', port: 22 };
          return config;
        });
      }
      return {
        result: { success: true, exitCode: 0, durationMs: 1 },
        stdout: '{"success":true,"data":{}}',
        stderr: '',
      };
    },
  };
});

import { AgentGrantSessions } from '../agent-grant-session.js';
import { routeAgentPrincipals } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import { SessionStore } from '../sessions.js';
import { sliceRecorderOf } from '../sliced-config.js';
import { EXECUTOR_TOKEN, fakeAccount, makeGrant, ORG_ID } from './agent-grant-harness.js';

/** The audit's word for it (mcp-call-route.ts); an import of that file here would load it before the scripted dispatch. */
const CONFIG_CHANGE_DROPPED = 'config_change_dropped';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  dispatchStub.writes = false;
  dispatchStub.job = undefined;
  dispatchStub.jobless = false;
});

function sessionsOver(account: ReturnType<typeof fakeAccount>): AgentGrantSessions {
  return new AgentGrantSessions({
    accountUrl: 'https://account.test',
    executorToken: EXECUTOR_TOKEN,
    orgId: ORG_ID,
    fetchImpl: account.fetch,
  });
}

const withoutMachines = (config: RdcConfig) =>
  leafPointersOf(wireSections(config)).filter((pointer) => !pointer.startsWith('/machines/'));

/** Every request the account saw was a read or the session open: nothing was written to the store. */
function pushedNothing(account: ReturnType<typeof fakeAccount>): boolean {
  return account.calls.every(
    (call) => call.startsWith('GET ') || call === 'POST /configs/agent-session'
  );
}

describe('a grant session on its slice', () => {
  it('opens every leaf its slice carries (control)', async () => {
    const grant = await makeGrant({ grantId: 'g_all', configId: 'cfg-o', machine: 'machine-a' });
    const handle = await sessionsOver(fakeAccount([grant])).acquire(grant.grantId, grant.secret);
    expect(Object.keys(handle.config.resources?.machines ?? {})).toEqual(['machine-a']);
    expect(handle.config.credentials?.ssh?.privateKey).toBe('KEY-cfg-o');
  });

  it('opens only the leaves its slice carries keys for', async () => {
    const grant = await makeGrant({
      grantId: 'g_some',
      configId: 'cfg-o',
      machine: 'machine-a',
      pointers: withoutMachines,
    });
    expect(grant.pointers.some((pointer) => pointer.startsWith('/machines/'))).toBe(false);
    const handle = await sessionsOver(fakeAccount([grant])).acquire(grant.grantId, grant.secret);
    expect(Object.keys(handle.config.resources?.machines ?? {})).toEqual([]);
    expect(handle.config.credentials?.ssh?.privateKey).toBe('KEY-cfg-o');
  });

  it('keeps a write in the call and answers it as write intents, pushing nothing', async () => {
    const grant = await makeGrant({ grantId: 'g_w', configId: 'cfg-o', machine: 'machine-a' });
    const account = fakeAccount([grant]);
    const sessions = sessionsOver(account);
    const first = await sessions.acquire(grant.grantId, grant.secret);
    const recorder = sliceRecorderOf(first.config);
    expect(recorder).toBeDefined();
    expect(recorder?.intents()).toBeUndefined();
    await recorder?.write((config) => {
      (config.resources?.machines as Record<string, unknown>)['machine-new'] = {
        ip: '10.7.7.7',
        user: 'deploy',
        port: 22,
      };
      return config;
    });
    const intents = recorder?.intents();
    expect(intents).toMatchObject({
      storeId: 'store-1',
      configId: 'cfg-o',
      teamId: null,
      baseVersion: 4,
    });
    expect(intents?.intents.map((intent) => intent.pointer)).toEqual(['/machines/machine-new']);

    // The next call gets its own copy: the first call's change never reaches it.
    const second = await sessions.acquire(grant.grantId, grant.secret);
    expect(Object.keys(second.config.resources?.machines ?? {})).toEqual(['machine-a']);
    expect(sliceRecorderOf(second.config)?.intents()).toBeUndefined();
    expect(pushedNothing(account)).toBe(true);
  });
});

async function bootRoute(options: { intents?: boolean } = {}) {
  const grant = await makeGrant({
    grantId: 'g_r',
    configId: 'cfg-o',
    machine: 'machine-a',
    ...(options.intents === false ? { intents: false } : {}),
  });
  const account = fakeAccount([grant]);
  const sessions = sessionsOver(account);
  const audited: (string | undefined)[] = [];
  const deps: ServeDeps = {
    mode: 'container',
    auth: {
      verify: () => Promise.reject(new Error('the call route takes no bearer')),
      canWriteAudit: () => Promise.resolve({ ok: true }),
    } as unknown as ServeDeps['auth'],
    sessions: new SessionStore(),
    crypto: serveCrypto,
    executor: { execute: () => Promise.reject(new Error('the dispatch is scripted')) },
    loadConfig: routeAgentPrincipals(
      () => Promise.reject(new Error('a grant call never reaches the user loader')),
      sessions
    ),
    agentGrants: sessions,
    authorize,
    audit: ({ functionName }) => {
      audited.push(functionName);
      return Promise.resolve();
    },
  };
  const app = createServeApp(deps);
  const call = async (attachMs = 45_000) => {
    const response = await app.request('/v1/mcp/call', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grantId: grant.grantId,
        secret: grant.secret,
        tool: 'repo_status',
        args: { ref: 'demo' },
        requestId: `req-${Math.random().toString(16).slice(2)}`,
        attachMs,
      }),
    });
    expect(response.status).toBe(200);
    const text = await response.text();
    return {
      text,
      ...(JSON.parse(text) as {
        result?: { isError?: boolean; content?: { type: string; text?: string }[] };
        configIntents?: unknown;
        configChange?: { state: string; note: string };
      }),
    };
  };
  return { account, call, grant, audited };
}

/** The account saw no write but the sealed change post: the store itself was never pushed. */
function storeUntouched(account: ReturnType<typeof fakeAccount>): boolean {
  return account.calls.every(
    (call) =>
      call.startsWith('GET ') ||
      call === 'POST /configs/agent-session' ||
      call === 'POST /agent-grant-intents'
  );
}

describe('POST /v1/mcp/call on a grant slice', () => {
  it('answers no change and posts nothing for a run that writes nothing (control)', async () => {
    const { account, call } = await bootRoute();
    const answer = await call();
    expect(answer.result?.isError).toBe(false);
    expect(answer.configIntents).toBeUndefined();
    expect(answer.configChange).toBeUndefined();
    expect(account.intentPosts).toHaveLength(0);
    expect(pushedNothing(account)).toBe(true);
  });

  it('seals the change under the grant intent key and posts it, never answering it in clear', async () => {
    const { account, call, grant } = await bootRoute();
    dispatchStub.writes = true;
    const answer = await call();
    expect(answer.result?.isError).toBe(false);
    // Nothing of the change rides the answer: no intents, no machine name or address.
    expect(answer.configIntents).toBeUndefined();
    expect(answer.text).not.toContain('machine-new');
    expect(answer.text).not.toContain('10.7.7.7');
    expect(answer.configChange?.state).toBe('pending');
    expect(answer.result?.content?.at(-1)?.text).toContain('waits for the grant owner to approve');

    expect(account.intentPosts).toHaveLength(1);
    const post = account.intentPosts[0] as {
      grantId: string;
      authTag: string;
      requestId: string;
      sealed: string;
      baseVersion: number;
    };
    expect(post.grantId).toBe(grant.grantId);
    expect(post.baseVersion).toBe(4);
    expect(post.authTag).toBe(await deriveAuthTag(grant.secretBytes));
    // The post carries sealed bytes only; the browser opens them with the key it derives from the content key.
    expect(post.sealed).not.toContain('machine-new');
    const opened = (await openAgentIntents(grant.intentKey as Uint8Array, post.sealed, {
      grantId: grant.grantId,
      storeId: 'store-1',
      configId: grant.configId,
      teamId: null,
      configKeyVersion: grant.configKeyVersion,
      requestId: post.requestId,
    })) as { baseVersion: number; intents: { op: string; pointer: string }[] };
    expect(opened.intents).toEqual([
      expect.objectContaining({ op: 'set', pointer: '/machines/machine-new' }),
    ]);
    expect(storeUntouched(account)).toBe(true);
  });

  it.each([
    ['its job', false, 'job-1'],
    ['its window passed', true, 'did not finish within'],
  ])(
    'hands over what a call changed when it has ended, once, after it was answered with %s',
    async (_how, jobless, words) => {
      const { account, call, audited } = await bootRoute();
      let end = (): void => undefined;
      dispatchStub.job = new Promise((resolve) => {
        end = resolve;
      });
      dispatchStub.jobless = jobless;
      dispatchStub.writes = true;
      const answer = await call(20);
      expect(answer.text).toContain(words);
      expect(account.intentPosts).toHaveLength(0);
      end();
      await vi.waitFor(() => expect(account.intentPosts).toHaveLength(1));
      expect(audited).not.toContain(CONFIG_CHANGE_DROPPED);
    }
  );

  it('writes a late change that is dropped into the audit, since nobody reads an answer any more', async () => {
    const { account, call, audited } = await bootRoute();
    account.failNextIntentsWith = 403;
    let end = (): void => undefined;
    dispatchStub.job = new Promise((resolve) => {
      end = resolve;
    });
    dispatchStub.writes = true;
    await call(20);
    expect(audited).not.toContain(CONFIG_CHANGE_DROPPED);
    end();
    await vi.waitFor(() => expect(audited).toContain(CONFIG_CHANGE_DROPPED));
  });

  it('drops the change of a grant with no intent key, saying so, and posts nothing', async () => {
    const { account, call } = await bootRoute({ intents: false });
    dispatchStub.writes = true;
    const answer = await call();
    expect(answer.configIntents).toBeUndefined();
    expect(answer.text).not.toContain('machine-new');
    expect(answer.configChange?.state).toBe('dropped');
    expect(answer.result?.content?.at(-1)?.text).toContain('was not saved');
    expect(account.intentPosts).toHaveLength(0);
    expect(pushedNothing(account)).toBe(true);
  });

  it('says the change was dropped when the account server refuses the post', async () => {
    const { account, call } = await bootRoute();
    account.failNextIntentsWith = 403;
    dispatchStub.writes = true;
    const answer = await call();
    expect(answer.configChange?.state).toBe('dropped');
    expect(answer.configChange?.note).toContain('agent_intents_refused');
    expect(answer.text).not.toContain('machine-new');
  });

  it('says the change was dropped when the post to the account server throws', async () => {
    const { account, call } = await bootRoute();
    account.throwNextIntents = true;
    dispatchStub.writes = true;
    const answer = await call();
    expect(answer.configChange?.state).toBe('dropped');
    expect(answer.configChange?.note).toContain('could not be handed over for approval');
    expect(answer.text).not.toContain('machine-new');
  });
});
