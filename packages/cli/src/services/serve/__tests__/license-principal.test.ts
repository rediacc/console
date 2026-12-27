/**
 * Whose name a served command's account calls carry (PLAN-license-machines.md LM11, N36, N37). A daemon on a customer's
 * own server names its caller on every call of the executor route table, through the sealed tunnel; what the table does
 * not list stays its own. Driven through the real dispatch and the real client, with a tunnel this test can open.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { tunnel } = vi.hoisted(() => ({
  tunnel: { sent: [] as { method: string; path: string; headers: Record<string, string> }[] },
}));

vi.mock('@rediacc/shared/e2e', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  sealRequest: (
    _key: unknown,
    _id: string,
    method: string,
    path: string,
    headers: Record<string, string>
  ) => {
    tunnel.sent.push({ method, path, headers });
    return Promise.resolve({ envelope: {}, aesKey: {} });
  },
  openResponse: () => Promise.resolve({ status: 200, body: '{}' }),
}));
vi.mock('../../account/account-client-serverkey.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getServerKeyMaterial: () => Promise.resolve({ key: {}, keyId: 'test' }),
}));
vi.mock('../../account/subscription-auth.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSubscriptionTokenState: () => ({
    kind: 'ready',
    serverUrl: 'https://account.example.com',
    token: { token: 'DAEMON' },
  }),
  getSubscriptionServerUrl: () => 'https://account.example.com',
}));

const act = vi.hoisted(() => ({ run: () => Promise.resolve() as Promise<unknown> }));
vi.mock('../../../cli.js', async () => {
  const { Command } = await import('commander');
  return {
    createCli: () =>
      new Command('rdc')
        .allowUnknownOption()
        .allowExcessArguments()
        .action(async () => {
          await act.run();
        }),
  };
});

import {
  accountServerFetch,
  EXECUTOR_ROUTE_NOT_SERVED,
  ON_BEHALF_OF_HEADER,
} from '../../account/account-client.js';
import { inContainerDispatch } from '../../account/executor-principal.js';
import { agentMark } from '../../account/licensed-machines.js';
import { currentRequestContext } from '../../core/request-context.js';
import { AuthVerifier } from '../auth.js';
import { callerOf, dispatchCommand, prepareCommand } from '../command-dispatch.js';

const ISSUE = '/account/api/v1/licenses/activate-repo';
const NAMED = '/account/api/v1/proxy/account/licenses/activate-repo';
const CONFIG_STORE = '/account/api/v1/configs/current';
const CALLER = { tokenId: 'tok-caller', callerRoutes: true as const };
const plain = vi.fn(() => Promise.resolve(new Response('{}')));

const issue = () => accountServerFetch(ISSUE, { method: 'POST', body: {} });

/** What `call` sent, and how it ended, inside a dispatch served in `mode` for `principal`. */
async function served(
  mode: 'daemon' | 'container',
  principal: Parameters<typeof callerOf>[1],
  call: () => Promise<unknown>,
  more: { config?: object; agent?: boolean } = {}
) {
  let failure: unknown;
  act.run = () =>
    call().catch((error: unknown) => {
      failure = error;
    });
  await dispatchCommand({
    prepared: prepareCommand('machine list', {}),
    executor: { execute: () => Promise.reject(new Error('no machine in this test')) },
    onEvent: () => undefined,
    ...callerOf(mode, principal),
    ...more,
  } as unknown as Parameters<typeof dispatchCommand>[0]);
  return failure as Error | undefined;
}

beforeEach(() => {
  tunnel.sent = [];
  plain.mockClear();
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      url.endsWith('/tunnel') ? Promise.resolve(new Response('{}')) : plain()
    )
  );
});

describe('a daemon on an own server', () => {
  it('N36: names its caller on a license call, sealed, with its own bearer inside', async () => {
    expect(await served('daemon', CALLER, issue)).toBeUndefined();
    expect(tunnel.sent).toEqual([
      {
        method: 'POST',
        path: NAMED,
        headers: expect.objectContaining({
          Authorization: 'Bearer DAEMON',
          [ON_BEHALF_OF_HEADER]: 'tok-caller',
        }),
      },
    ]);
    expect(plain).not.toHaveBeenCalled();
  });

  it('refuses a caller without a token id, and never asks in its own name', async () => {
    const failure = await served('daemon', { callerRoutes: true }, issue);
    expect(failure?.message).toContain('carries no token id');
    expect(tunnel.sent).toEqual([]);
    expect(plain).not.toHaveBeenCalled();
  });

  it('reads and writes the config store as itself, since it is enrolled there', async () => {
    expect(await served('daemon', CALLER, () => accountServerFetch(CONFIG_STORE))).toBeUndefined();
    expect(tunnel.sent[0]?.path).toBe(CONFIG_STORE);
    expect(tunnel.sent[0]?.headers).not.toHaveProperty(ON_BEHALF_OF_HEADER);
  });

  it("marks what an agent asks for as the agent's, whatever the daemon itself runs under", async () => {
    let mark: unknown;
    const read = () => {
      mark = agentMark();
      return Promise.resolve();
    };
    await served('daemon', CALLER, read, { agent: true });
    expect(mark).toEqual({ agent: true });
    await served('daemon', CALLER, read);
    expect(mark).toEqual({});
  });

  it('keeps its own audit trail of a command', async () => {
    let container: unknown;
    await served('daemon', CALLER, () => Promise.resolve((container = inContainerDispatch())));
    expect(container).toBe(false);
  });
});

describe('elsewhere nothing changes', () => {
  it('a daemon whose server does not ask for it calls as itself', async () => {
    expect(await served('daemon', { tokenId: 'tok-caller' }, issue)).toBeUndefined();
    expect(tunnel.sent[0]?.path).toBe(ISSUE);
    expect(tunnel.sent[0]?.headers).not.toHaveProperty(ON_BEHALF_OF_HEADER);
  });

  it('says to the command that an agent calls, and still nothing to that server', async () => {
    const seen: unknown[] = [];
    const call = () => {
      seen.push(currentRequestContext()?.agent);
      return issue();
    };
    await served('daemon', { tokenId: 'tok-caller' }, call, { agent: true });
    await served('daemon', { tokenId: 'tok-caller' }, call);
    expect(seen).toEqual([true, undefined]);
    expect(tunnel.sent.map((sent) => sent.path)).toEqual([ISSUE, ISSUE]);
    expect(tunnel.sent[0]).toEqual(tunnel.sent[1]);
    expect(tunnel.sent[0]?.headers).not.toHaveProperty(ON_BEHALF_OF_HEADER);
  });

  it('a container names its caller outside the tunnel, which its egress refuses', async () => {
    expect(await served('container', CALLER, issue, { config: {} })).toBeUndefined();
    expect(tunnel.sent).toEqual([]);
    expect(plain).toHaveBeenCalledTimes(1);
  });

  it("a daemon's unattended work names the identity it was started for, and reaches no other route", async () => {
    const own = { tokenId: 'tok-slice', callerRoutes: true as const };
    expect(await served('daemon', own, issue, { config: {} })).toBeUndefined();
    expect(tunnel.sent[0]?.headers[ON_BEHALF_OF_HEADER]).toBe('tok-slice');
    const other = await served('daemon', own, () => accountServerFetch(CONFIG_STORE), {
      config: {},
    });
    expect(other).toMatchObject({ code: EXECUTOR_ROUTE_NOT_SERVED, path: CONFIG_STORE });
  });
});

describe('what the server says about its callers', () => {
  const verify = (callerRoutes?: boolean) =>
    new AuthVerifier({
      accountUrl: 'https://account.example.com',
      executorToken: 'DAEMON',
      fetchImpl: () =>
        Promise.resolve(
          Response.json({
            active: true,
            scopes: ['proxy:exec'],
            orgId: 'o',
            createdByUserId: 'u',
            userEmail: 'person@example.com',
            tokenId: 'tok-caller',
            callerRoutes,
          })
        ),
    } as never).verify('CALLER');

  it('reaches the principal of the command', async () => {
    expect(callerOf('daemon', await verify(true))).toEqual({
      principalTokenId: 'tok-caller',
      daemon: true,
      callerRoutes: true,
    });
    expect(callerOf('daemon', await verify())).toEqual({
      principalTokenId: 'tok-caller',
      daemon: true,
    });
  });
});
