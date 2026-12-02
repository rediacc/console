/**
 * Agent grants on leaf keys (PLAN-config-unlock-security E10): a grant session opens only the leaves its wrapped
 * slice carries keys for, and a grant run never pushes: its write applies to the call's own copy of the document and
 * leaves as write intents beside the answer (`configIntents`).
 */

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
  dispatchStub: { writes: false },
}));
vi.mock('../command-dispatch.js', async (original) => {
  const real = await original<typeof import('../command-dispatch.js')>();
  const { createRequestConfigScope } = await import('../../core/request-context.js');
  return {
    ...real,
    dispatchCommand: async (args: Parameters<typeof real.dispatchCommand>[0]) => {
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

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  dispatchStub.writes = false;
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

async function bootRoute() {
  const grant = await makeGrant({ grantId: 'g_r', configId: 'cfg-o', machine: 'machine-a' });
  const account = fakeAccount([grant]);
  const sessions = sessionsOver(account);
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
    audit: () => Promise.resolve(),
  };
  const app = createServeApp(deps);
  const call = async () => {
    const response = await app.request('/v1/mcp/call', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grantId: grant.grantId,
        secret: grant.secret,
        tool: 'repo_status',
        args: { ref: 'demo' },
        requestId: `req-${Math.random().toString(16).slice(2)}`,
        attachMs: 45_000,
      }),
    });
    expect(response.status).toBe(200);
    return (await response.json()) as {
      result?: { isError?: boolean };
      configIntents?: { baseVersion: number; intents: { op: string; pointer: string }[] };
    };
  };
  return { account, call };
}

describe('POST /v1/mcp/call on a grant slice', () => {
  it('answers no intents for a run that writes nothing (control)', async () => {
    const { account, call } = await bootRoute();
    const answer = await call();
    expect(answer.result?.isError).toBe(false);
    expect(answer.configIntents).toBeUndefined();
    expect(pushedNothing(account)).toBe(true);
  });

  it('returns the config change of a run as write intents beside the result and pushes nothing', async () => {
    const { account, call } = await bootRoute();
    dispatchStub.writes = true;
    const answer = await call();
    expect(answer.result?.isError).toBe(false);
    expect(answer.configIntents?.baseVersion).toBe(4);
    expect(answer.configIntents?.intents).toEqual([
      expect.objectContaining({ op: 'set', pointer: '/machines/machine-new' }),
    ]);
    expect(pushedNothing(account)).toBe(true);
  });
});
