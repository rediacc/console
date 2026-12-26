/**
 * A session whose account-server grant has ended, and the status the executor answers for a
 * config-store refusal (bench 2026-11-29).
 *
 * The bench console answered a chat turn with `The assistant stopped: The executor could not check
 * the config version: the config listing was refused with HTTP 401: Config auth failed:
 * executor_grant_revoked (executor_grant_revoked). (404)`. Two executor defects sat under the
 * account-server one: a chain token refused as executor_grant_revoked was never re-minted under
 * the asking session (one chain serves every session of a user and team, so its token may name
 * another session's grant), and every store refusal was answered 404 with no code, which claims
 * the session is unknown without the code that makes the console grant a new one.
 *
 * The executor reads on slices only (PLAN-config-modes D1): every run pulls the config with the
 * chain and opens the slice it carries, so the chain token a pull presents is where a lapsed grant
 * shows. The real serve app, SessionStore, sliced loader, X25519 channel grant and config
 * ciphertext run; only the account server is a fake.
 */

import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import {
  exportAesKey,
  generateCek,
  generateSdkMaster,
  type RunSlice,
  sdkDerive,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { buildConfigPushPayload, type RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, describe, expect, it } from 'vitest';
import type { ExecuteOptions } from '../../executor/types.js';
import { AuthVerifier } from '../auth.js';
import { createContainerConfigLoaders } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { authorize } from '../policy.js';
import { createServeApp } from '../server.js';
import {
  ConfigStoreError,
  SESSION_UNKNOWN_CODE,
  SessionError,
  type SessionPrincipal,
  SessionStore,
} from '../sessions.js';
import { sealToOfferWithChannel } from './grant-fixture.js';
import { cutDocumentSlice, grantSealedSession, postSealed } from './writeback-harness.js';

const STORE_ID = 'store-1';
const CONFIG_ID = '00000000-0000-0000-0000-0000000000c1';

const OWNER_INTROSPECT = {
  active: true,
  scopes: ['proxy:exec'],
  orgId: 'org-1',
  teamId: null,
  createdByUserId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};
const OWNER: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

/** What the fake account server answers; the tests flip these between requests. */
interface AccountState {
  /** Whether a live grant names the session: false answers the mint 403 executor_grant_not_live. */
  grantLive: boolean;
  /** Pulls still to refuse 401 executor_grant_revoked. */
  revokedPulls: number;
  /** A status every pull answers instead (an unavailable store), or undefined. */
  pullStatus?: number;
  /** The config pull is never answered: the fetch rejects the way undici does for a refused connection. */
  pullUnanswered?: boolean;
  /** A status the policy record read answers instead of the empty `policy: null` answer, or undefined. */
  policyStatus?: number;
  mints: number;
  /** The session id each mint request named, in order. */
  mintedFor?: string[];
}

async function fakeAccount(cek: CryptoKey, state: AccountState) {
  const sdkEpoch = 7;
  const sdkDerived = await sdkDerive(generateSdkMaster(), sdkEpoch);
  const sdkDerivedB64 = toBase64(await exportAesKey(sdkDerived));
  const config = {
    schemaVersion: 3,
    id: CONFIG_ID,
    version: 1,
    resources: { machines: { m1: { ip: '10.0.0.1', user: 'root' } }, repositories: {} },
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
  const payload = await buildConfigPushPayload(config, {
    storeId: STORE_ID,
    version: 1,
    sdkEpoch,
    sdkDerived,
    cek,
    cekGeneration: 1,
  });
  const listed = [{ configId: CONFIG_ID, teamId: null, version: 1 }];

  const pulled = {
    newServerToken: 'rct',
    sdk_derived: sdkDerivedB64,
    configData: payload.encryptedBlob,
    envelope: payload.envelope,
    hmac: payload.hmac,
  };

  const fetchImpl = ((url: string | URL, init?: RequestInit) => {
    const href = String(url);
    let answer: Response;
    if (href.endsWith('/configs/executor-token')) answer = mintAnswer(state, listed, init);
    else if (new URL(href).pathname.endsWith('/policy')) answer = policyAnswer(state);
    else if (state.pullUnanswered) {
      return Promise.reject(
        Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } })
      );
    } else answer = pullAnswer(state, pulled);
    return Promise.resolve(answer);
  }) as typeof fetch;
  const slice = await cutDocumentSlice({
    cek,
    envelope: payload.envelope,
    document: config,
    storeId: STORE_ID,
    configId: CONFIG_ID,
    teamId: null,
    cekGeneration: 1,
    baseVersion: 1,
  });
  return { fetchImpl, slice };
}

/** GET /configs/:id/policy: no record saved, or the status of a store that refuses the read. */
function policyAnswer(state: AccountState): Response {
  if (state.policyStatus) {
    return Response.json({ error: 'unavailable' }, { status: state.policyStatus });
  }
  return Response.json({ newServerToken: 'rct_next', policy: null });
}

/** POST /configs/executor-token: a grant while one is live, else the coded refusal the account server gives. */
function mintAnswer(state: AccountState, listed: unknown[], init?: RequestInit): Response {
  state.mints += 1;
  const named = (JSON.parse(String(init?.body ?? '{}')) as { sessionId?: string }).sessionId;
  if (named) (state.mintedFor ??= []).push(named);
  if (!state.grantLive) {
    return Response.json(
      {
        error:
          'This user has not granted a live session to this executor, so it cannot act for them.',
        code: 'executor_grant_not_live',
      },
      { status: 403 }
    );
  }
  return Response.json({
    token: `rct-${state.mints}`,
    storeId: STORE_ID,
    serverSecret: toBase64(new Uint8Array(32)),
    configs: listed,
  });
}

/** GET /configs/:id: the config, an unavailable store, or a chain token whose grant has ended. */
function pullAnswer(state: AccountState, pulled: Record<string, unknown>): Response {
  if (state.pullStatus) {
    return Response.json({ error: 'unavailable' }, { status: state.pullStatus });
  }
  if (state.revokedPulls > 0) {
    state.revokedPulls -= 1;
    return Response.json(
      { error: 'Config auth failed: executor_grant_revoked', code: 'executor_grant_revoked' },
      { status: 401 }
    );
  }
  return Response.json(pulled);
}

async function grantedSession(sessions: SessionStore): Promise<string> {
  const { sessionId, offer } = await sessions.open(
    OWNER,
    serveCrypto.generateEphemeralKeyPair,
    serveCrypto.exportPublicKey
  );
  await sessions.grantCek(sessionId, (await sealToOfferWithChannel(offer)).blob, OWNER);
  return sessionId;
}

async function setup(state: Partial<AccountState> = {}) {
  const account: AccountState = { grantLive: true, revokedPulls: 0, mints: 0, ...state };
  const cek = await generateCek();
  const { fetchImpl, slice } = await fakeAccount(cek, account);
  const sessions = new SessionStore();
  const sessionId = await grantedSession(sessions);
  const loaders = createContainerConfigLoaders({
    accountUrl: 'https://account.test',
    executorToken: 'rdt_executor',
    sessions,
    fetchImpl,
  });
  const load = (principal: SessionPrincipal, id: string, cut: RunSlice = slice) =>
    loaders.loadSlicedConfig(principal, id, cut);
  return { account, sessions, sessionId, load, loaders, fetchImpl, slice };
}

const machinesOf = (config: RdcConfig) => Object.keys(config.resources?.machines ?? {});

describe('a session whose grant has ended', () => {
  it('answers a lapsed grant as an unknown session and drops its key', async () => {
    const { account, sessions, sessionId, load } = await setup();
    await load(OWNER, sessionId);

    account.revokedPulls = 1;
    account.grantLive = false;
    const refusal = await load(OWNER, sessionId).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(SessionError);
    expect((refusal as SessionError).code).toBe(SESSION_UNKNOWN_CODE);
    expect(account.mints).toBe(2);
    expect(sessions.size()).toBe(0);
  });

  it("re-mints a chain token that names another session's ended grant under the asking session", async () => {
    const { account, sessions, sessionId, load } = await setup();
    await load(OWNER, sessionId);
    // A second session of the same user mints last, so the chain's token now names it.
    const other = await grantedSession(sessions);
    await load(OWNER, other);

    account.revokedPulls = 1;
    const again = await load(OWNER, sessionId);

    expect(machinesOf(again)).toEqual(['m1']);
    expect(account.mints).toBe(3);
    // The re-mint names the asking session, not the session that minted the chain last.
    expect(account.mintedFor).toEqual([sessionId, other, sessionId]);
  });

  it('answers a refused first mint of an ended grant as an unknown session', async () => {
    const { sessions, sessionId, load } = await setup({ grantLive: false });
    const refusal = await load(OWNER, sessionId).catch((error: unknown) => error);

    expect((refusal as SessionError).code).toBe(SESSION_UNKNOWN_CODE);
    expect(sessions.size()).toBe(0);
  });

  it('a store that is only unavailable keeps the session and answers a store error, uncoded', async () => {
    const { account, sessions, sessionId, load } = await setup();
    await load(OWNER, sessionId);

    account.pullStatus = 503;
    const refusal = await load(OWNER, sessionId).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ConfigStoreError);
    expect((refusal as SessionError).code).toBeUndefined();
    expect((refusal as Error).message).toMatch(/could not fetch the config.*503/);
    expect(sessions.size()).toBe(1);
  });
});

describe('a first pull the store did not serve', () => {
  it('answers an unanswered pull as a store error naming the cause, not an unknown session', async () => {
    const { sessions, sessionId, load } = await setup({ pullUnanswered: true });
    const refusal = await load(OWNER, sessionId).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ConfigStoreError);
    expect((refusal as SessionError).code).toBeUndefined();
    expect((refusal as Error).message).toMatch(
      /could not reach config storage: fetch failed \(ECONNREFUSED\)/
    );
    expect(sessions.size()).toBe(1);
  });

  it('answers a refused policy record read as a store error with the store status', async () => {
    const { sessionId, load } = await setup({ policyStatus: 500 });
    const refusal = await load(OWNER, sessionId).catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(ConfigStoreError);
    expect((refusal as Error).message).toMatch(/policy record of config .* HTTP 500/);
  });
});

describe('the status the executor answers for a config refusal', () => {
  let server: ReturnType<typeof serve> | undefined;
  let executed: ExecuteOptions[] = [];

  afterEach(async () => {
    const running = server;
    server = undefined;
    if (running) await new Promise<void>((resolve) => running.close(() => resolve()));
  });

  async function boot(state: Partial<AccountState> = {}) {
    const ctx = await setup(state);
    executed = [];
    const deps: ServeDeps = {
      mode: 'container',
      auth: new AuthVerifier({
        accountUrl: 'https://account.test',
        executorToken: 'rdt_executor',
        fetchImpl: (() =>
          Promise.resolve(Response.json(OWNER_INTROSPECT))) as unknown as typeof fetch,
      }),
      sessions: ctx.sessions,
      crypto: serveCrypto,
      executor: {
        execute(call: ExecuteOptions) {
          executed.push(call);
          return Promise.resolve({ success: true, exitCode: 0, durationMs: 1, stdout: 'ok' });
        },
      },
      loadConfig: ctx.loaders.loadConfig,
      loadSlicedConfig: ctx.loaders.loadSlicedConfig,
      recordGrant: () => Promise.resolve(),
      authorize,
      audit: () => Promise.resolve(),
      detach: () => false,
    };
    server = serve({ fetch: createServeApp(deps).fetch, port: 0 });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const { sessionId, client } = await grantSealedSession(baseUrl, 'rdt_owner');
    const exec = () =>
      postSealed({
        baseUrl,
        client,
        sessionId,
        bearer: 'rdt_owner',
        body: { pathKey: 'machine status', params: {}, positionals: { name: 'm1' } },
        slice: ctx.slice,
      });
    return { ...ctx, sessionId, exec };
  }

  it('answers an ended grant 404 EXECUTOR_SESSION_UNKNOWN, so the console grants a new session', async () => {
    const { account, sessionId, load, exec } = await boot();
    await load(OWNER, sessionId);
    account.revokedPulls = 1;
    account.grantLive = false;

    const response = await exec();
    const body = (await response.json()) as { error: string; code?: string };

    expect(response.status).toBe(404);
    expect(body.code).toBe(SESSION_UNKNOWN_CODE);
    expect(executed).toHaveLength(0);
  });

  it('answers a store refusal 502 with the store status in the message, not an uncoded 404', async () => {
    const { account, sessionId, load, exec } = await boot();
    await load(OWNER, sessionId);
    account.pullStatus = 503;

    const response = await exec();
    const body = (await response.json()) as { error: string; code?: string };

    expect(response.status).toBe(502);
    expect(body.code).toBeUndefined();
    expect(body.error).toMatch(/the config pull was refused with HTTP 503/);
    expect(executed).toHaveLength(0);
  });

  it('answers an unanswered first pull 502, not an uncoded 404', async () => {
    const { exec } = await boot({ pullUnanswered: true });

    const response = await exec();
    const body = (await response.json()) as { error: string; code?: string };
    expect(response.status).toBe(502);
    expect(body.code).toBeUndefined();
    expect(body.error).toMatch(/fetch failed \(ECONNREFUSED\)/);
    expect(executed).toHaveLength(0);
  });
});
