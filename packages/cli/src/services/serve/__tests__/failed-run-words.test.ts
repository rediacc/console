/**
 * What a hosted connection hears of a run that failed. The serve app, the limit check and the commands are the real ones, the account
 * server is a fake with real ciphertext, and the machine refuses. `shop` lives on the machine of the connection, `bank` on another one.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { FOREIGN_TEXT_NOTE } from '@rediacc/shared/mcp/wire';
import { describe, expect, it, vi } from 'vitest';
import { writeStderr } from '../../core/request-context.js';
import type { ExecuteOptions, ExecuteResult } from '../../executor/types.js';
import { AgentGrantSessions } from '../agent-grant-session.js';
import { routeAgentPrincipals } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import { SessionStore } from '../sessions.js';
import { EXECUTOR_TOKEN, fakeAccount, makeGrant, ORG_ID } from './agent-grant-harness.js';

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const scratch = mkdtempSync(`${tmpdir()}/rdc-failed-run-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

const idOf = (n: number) => `${String(n).repeat(8)}-1111-4111-8111-${String(n).repeat(12)}`;
/** It has the name of the other app in it. */
const VALUE = 'the bank of the quiet river';
const CONFIG = {
  schemaVersion: 3,
  id: 'cfg-o',
  version: 1,
  credentials: { ssh: { privateKey: 'KEY' } },
  resources: {
    machines: {
      m1: { ip: '10.9.9.9', user: 'u', port: 22 },
      m2: { ip: '10.9.9.8', user: 'u', port: 22 },
    },
    repositories: {
      shop: {
        ...{ grand: 'latest', placement: { machine: 'm1' } },
        tags: {
          latest: { repositoryGuid: idOf(1), secrets: { MOTTO: { value: VALUE } } },
          test: { repositoryGuid: idOf(3), grandGuid: idOf(1), parentGuid: idOf(1) },
        },
      },
      bank: {
        ...{ grand: 'latest', placement: { machine: 'm2' } },
        tags: { latest: { repositoryGuid: idOf(2) } },
      },
    },
  },
  state: {
    repos: {
      shop: { latest: { networkId: 2816 }, test: { networkId: 2944 } },
      bank: { latest: { networkId: 2880 } },
    },
  },
  encryption: { mode: 'plaintext' },
} as unknown as RdcConfig;

let calls = 0;
async function saidFor(
  tool: string,
  args: Record<string, unknown>,
  failure: Partial<ExecuteResult>,
  scope: { machines?: string[] } = { machines: ['m1'] }
): Promise<{ text: string; ran: string[] }> {
  const grant = await makeGrant({
    ...{ grantId: 'g_1', configId: 'cfg-o', machine: 'm1', config: CONFIG },
    scope: { readOnly: false, ...scope },
  });
  const sessions = new AgentGrantSessions({
    ...{ accountUrl: 'https://account.test', executorToken: EXECUTOR_TOKEN, orgId: ORG_ID },
    fetchImpl: fakeAccount([grant]).fetch,
  });
  const ran: string[] = [];
  const execute = ({ functionName }: ExecuteOptions): Promise<ExecuteResult> => {
    ran.push(functionName);
    if (failure.stderr) writeStderr(`${failure.stderr}\n`);
    return Promise.resolve({ success: false, exitCode: 7, durationMs: 1, ...failure });
  };
  const app = createServeApp({
    mode: 'container',
    auth: {
      verify: () => Promise.reject(new Error('the call route takes no bearer')),
      canWriteAudit: () => Promise.resolve({ ok: true }),
    } as unknown as ServeDeps['auth'],
    sessions: new SessionStore(),
    crypto: serveCrypto,
    executor: { execute },
    loadConfig: routeAgentPrincipals(() => Promise.reject(new Error('no user')), sessions),
    agentGrants: sessions,
    authorize,
    audit: () => Promise.resolve(),
  });
  const response = await app.request('/v1/mcp/call', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      ...{ grantId: grant.grantId, secret: grant.secret, tool, args },
      ...{ requestId: `req-${calls++}`, attachMs: 45_000 },
    }),
  });
  return { text: await response.text(), ran };
}

const WORDS = 'the engine room of an unknown app is under water';
const failed = (words: string): Partial<ExecuteResult> => ({
  error: `renet exited with code 7: ${words}`,
  stderr: words,
  stdout: words,
});

describe('a run that failed, for a connection with limits', () => {
  it.each([
    ['machine_health', { name: 'm1' }],
    ['machine_containers', { name: 'm1' }],
    ['repo_list', { machine: 'm1' }],
  ])('%s looks at the whole machine, and only the exit code is said', async (tool, args) => {
    const { text, ran } = await saidFor(tool, args, failed(WORDS));
    expect(ran).not.toEqual([]);
    expect(text).not.toContain('engine room');
    expect(text).toContain('exited with code 7');
  });

  it('a call for one app says why it failed', async () => {
    const { text, ran } = await saidFor('repo_down', { ref: 'shop:test' }, failed(WORDS));
    expect(ran).not.toEqual([]);
    expect(text).toContain('engine room');
  });

  it('control: without limits the whole machine says why, too', async () => {
    const { text } = await saidFor('machine_health', { name: 'm1' }, failed(WORDS), {});
    expect(text).toContain('engine room');
  });

  it('what rdc itself says stays, since no machine was asked', async () => {
    const error = 'the way to the machine is closed';
    const { text } = await saidFor('machine_health', { name: 'm1' }, { error });
    expect(text).toContain(error);
  });

  it('a value with the name of an app in it has no part in the answer', async () => {
    const { text } = await saidFor(
      'repo_down',
      { ref: 'shop:test' },
      failed(`motto ${VALUE} refused`)
    );
    expect(text).toContain('refused');
    expect(text).not.toMatch(/quiet river|bank/);
  });
});

describe('the note that a text is data', () => {
  it('stands on a failure of a tool that prints no foreign text', async () => {
    const { text } = await saidFor('repo_down', { ref: 'shop:test' }, failed(WORDS), {});
    expect(text).toContain(FOREIGN_TEXT_NOTE);
  });

  it('control: and not where the same tool went well', async () => {
    const good = { success: true, exitCode: 0, stdout: '{}' };
    const { text } = await saidFor('repo_down', { ref: 'shop:test' }, good, {});
    expect(text).not.toContain(FOREIGN_TEXT_NOTE);
  });
});
