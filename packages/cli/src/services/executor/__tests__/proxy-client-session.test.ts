/**
 * B4: the `--proxy` client grants a session at a CONTAINER executor.
 *
 * These pin the client half: it opens a session, verifies the executor's signed
 * offer, posts a v3 grant to the executor's X25519 key (for real: the test opens
 * the blob with the executor's private key) once per process, and grants a
 * daemon nothing. Since PLAN-config-unlock-security Design E4 the grant seals no
 * key: the CEK is not even read for it, and each request carries its own slice
 * (proxy-client-slice.test.ts).
 */

import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { WK_PROXY_EU_HOST } from '@rediacc/shared/config/well-known.generated';
import {
  type CekHandoffBlob,
  cekHandoffDecrypt,
  EXECUTOR_IDENTITY_DEV_PRIVATE_KEY,
  execChannelGrantDecrypt,
  executorSessionBinding,
  exportAesKey,
  generateCek,
  HANDOFF_CHANNEL_VERSION,
  loadExecutorIdentity,
  SESSION_OFFER_TTL_MS,
  type SignedSessionOffer,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProxyClient, resetProxySessions } from '../proxy-client.js';

interface FakeExecutor {
  fetchImpl: typeof fetch;
  calls: string[];
  blobs: CekHandoffBlob[];
  privateKey: CryptoKey;
}

interface FakeOptions {
  failGrantOnce?: boolean;
  /** Rewrite each signed offer before it is answered: an attacker on the path. */
  tamper?: (offer: SignedSessionOffer, attackerPub: string) => SignedSessionOffer;
  /** The org the executor signs for; the principal's own by default. */
  orgId?: string;
  /** Answer a bare `publicKey` with no offer, the shape before the identity. */
  unsigned?: boolean;
}

async function fakeExecutor(
  mode: 'container' | 'daemon',
  opts: FakeOptions = {}
): Promise<FakeExecutor> {
  const identity = await loadExecutorIdentity(EXECUTOR_IDENTITY_DEV_PRIVATE_KEY, 'dev');
  const attacker = (await crypto.subtle.generateKey({ name: 'X25519' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const attackerPub = toBase64(
    new Uint8Array(await crypto.subtle.exportKey('spki', attacker.publicKey))
  );
  const keyPair = (await crypto.subtle.generateKey({ name: 'X25519' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const publicKey = toBase64(
    new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey))
  );
  const calls: string[] = [];
  const blobs: CekHandoffBlob[] = [];
  let failGrant = opts.failGrantOnce ?? false;
  let sessions = 0;

  /** The session open's answer: a signed offer, rewritten by `tamper`, or a bare key when `unsigned`. */
  async function openAnswer(sessionId: string): Promise<Response> {
    if (opts.unsigned) return Response.json({ sessionId, publicKey });
    const offer = await identity.sign({
      ephemeralPub: publicKey,
      sessionId,
      orgId: opts.orgId ?? ORG,
      expiresAt: Date.now() + SESSION_OFFER_TTL_MS,
    });
    return Response.json({
      sessionId,
      offer: opts.tamper ? opts.tamper(offer, attackerPub) : offer,
    });
  }

  const fetchImpl = ((url: string | URL, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    calls.push(`${init?.method ?? 'GET'} ${path}`);
    if (path === PROXY_ROUTES.serverInfo) {
      return Promise.resolve(Response.json({ cliVersion: 'x', contractVersion: 'y', mode }));
    }
    if (path === PROXY_ROUTES.session) {
      sessions += 1;
      return openAnswer(`s${sessions}`);
    }
    if (path.endsWith('/cek')) {
      if (failGrant) {
        failGrant = false;
        return Promise.resolve(new Response('try again', { status: 500 }));
      }
      blobs.push(JSON.parse(String(init?.body)) as CekHandoffBlob);
      return Promise.resolve(Response.json({ ok: true }));
    }
    return Promise.reject(new Error(`unexpected call ${path}`));
  }) as typeof fetch;

  return { fetchImpl, calls, blobs, privateKey: keyPair.privateKey };
}

const ORG = 'org-1';

describe('ProxyClient.ensureSession', () => {
  let cek: CryptoKey;
  let cekReads: number;

  beforeEach(async () => {
    resetProxySessions();
    cek = await generateCek();
    cekReads = 0;
  });

  afterEach(() => {
    resetProxySessions();
  });

  function client(
    executor: FakeExecutor,
    token = 'rdt_owner',
    baseUrl = 'http://localhost:8080'
  ): ProxyClient {
    return new ProxyClient({
      baseUrl,
      getToken: () => Promise.resolve(token),
      getOrgId: () => Promise.resolve(ORG),
      contractVersion: 'y',
      fetchImpl: executor.fetchImpl,
      getCek: () => {
        cekReads += 1;
        return Promise.resolve(cek);
      },
    });
  }

  it('posts the container executor a v3 grant that opens its channel and seals no key', async () => {
    const executor = await fakeExecutor('container');

    await client(executor).ensureSession();

    expect(executor.calls).toEqual([
      'GET /v1/server-info',
      'POST /v1/session',
      'POST /v1/session/s1/cek',
    ]);
    expect(executor.blobs).toHaveLength(1);
    // A v3 grant: the session is sealed, so every command on it travels sealed (Design E2).
    expect(executor.blobs[0].v).toBe(HANDOFF_CHANNEL_VERSION);
    const binding = executorSessionBinding({ sessionId: 's1', orgId: ORG, target: 'dev' });
    // The executor's private key opens it under the session's binding as a channel-only grant: the
    // reader refuses a grant whose sealed payload is anything but the grant marker, a key included.
    await expect(
      execChannelGrantDecrypt(executor.blobs[0], executor.privateKey, binding)
    ).resolves.toBeDefined();
    // The CEK is not even read for the grant.
    expect(cekReads).toBe(0);
    // An unsealed (v2) reader refuses it: the grant cannot be taken as an unsealed session.
    await expect(
      cekHandoffDecrypt(executor.blobs[0], executor.privateKey, binding)
    ).rejects.toThrow();
    // And it never travelled in the clear.
    expect(JSON.stringify(executor.blobs[0])).not.toContain(toBase64(await exportAesKey(cek)));
  });

  it('grants once per process, however many commands and clients follow', async () => {
    const executor = await fakeExecutor('container');

    await Promise.all([client(executor).ensureSession(), client(executor).ensureSession()]);
    await client(executor).ensureSession();

    expect(executor.calls.filter((c) => c === 'POST /v1/session')).toHaveLength(1);
    expect(executor.blobs).toHaveLength(1);
    expect(cekReads).toBe(0);
  });

  it('grants again for a different caller token', async () => {
    const executor = await fakeExecutor('container');

    await client(executor, 'rdt_a').ensureSession();
    await client(executor, 'rdt_b').ensureSession();

    expect(executor.blobs).toHaveLength(2);
  });

  it('never sends the key to a daemon, which derives its own', async () => {
    const executor = await fakeExecutor('daemon');

    await client(executor).ensureSession();

    expect(executor.calls).toEqual(['GET /v1/server-info']);
    expect(cekReads).toBe(0);
  });

  it('does not remember a failed grant: the next command retries it', async () => {
    const executor = await fakeExecutor('container', { failGrantOnce: true });

    await expect(client(executor).ensureSession()).rejects.toThrow(/500/);
    await client(executor).ensureSession();

    expect(executor.blobs).toHaveLength(1);
  });

  it('refuses a substituted executor key before reading the CEK', async () => {
    const executor = await fakeExecutor('container', {
      tamper: (offer, attackerPub) => {
        const claims = JSON.parse(offer.payload) as Record<string, unknown>;
        return { ...offer, payload: JSON.stringify({ ...claims, ephemeralPub: attackerPub }) };
      },
    });

    await expect(client(executor).ensureSession()).rejects.toMatchObject({
      code: 'EXECUTOR_IDENTITY_BAD_SIGNATURE',
    });
    expect(executor.blobs).toHaveLength(0);
    expect(cekReads).toBe(0);
  });

  it('refuses a bare public key with no signed offer', async () => {
    const executor = await fakeExecutor('container', { unsigned: true });

    await expect(client(executor).ensureSession()).rejects.toMatchObject({
      code: 'EXECUTOR_IDENTITY_MALFORMED',
    });
    expect(cekReads).toBe(0);
  });

  it('refuses an offer signed for another org', async () => {
    const executor = await fakeExecutor('container', { orgId: 'org-attacker' });

    await expect(client(executor).ensureSession()).rejects.toMatchObject({
      code: 'EXECUTOR_IDENTITY_WRONG_ORG',
    });
    expect(cekReads).toBe(0);
  });

  it('refuses the dev-signed offer from a deployed host, an uncertified offer from a company host, and any offer from an IP host', async () => {
    const executor = await fakeExecutor('container');

    await expect(
      client(executor, 'rdt_owner', `https://${WK_PROXY_EU_HOST}`).ensureSession()
    ).rejects.toMatchObject({ code: 'EXECUTOR_IDENTITY_WRONG_TARGET' });
    await expect(
      client(executor, 'rdt_owner2', 'https://executor.example').ensureSession()
    ).rejects.toMatchObject({ code: 'EXECUTOR_IDENTITY_CERT_MISSING' });
    await expect(
      client(executor, 'rdt_owner3', 'https://10.0.0.7').ensureSession()
    ).rejects.toMatchObject({ code: 'EXECUTOR_IDENTITY_UNKNOWN_TARGET' });
    expect(cekReads).toBe(0);
  });

  it('refuses a grant when the login names no organization', async () => {
    const executor = await fakeExecutor('container');
    const noOrg = new ProxyClient({
      baseUrl: 'http://localhost:8080',
      getToken: () => Promise.resolve('rdt_owner'),
      contractVersion: 'y',
      fetchImpl: executor.fetchImpl,
      getCek: () => Promise.resolve(cek),
    });

    await expect(noOrg.ensureSession()).rejects.toMatchObject({
      code: 'EXECUTOR_IDENTITY_ORG_UNKNOWN',
    });
    expect(executor.calls).not.toContain('POST /v1/session');
  });
});
