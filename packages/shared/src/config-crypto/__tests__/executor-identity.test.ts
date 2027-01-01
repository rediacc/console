/**
 * The executor's signed session offer and the bound (v2) handoff blob: every refusal has a control
 * that passes with the one input changed back.
 */
import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_BENCH_ORIGIN,
  WK_PRODUCT_DOMAIN,
  WK_PROXY_US_HOST,
} from '../../config/well-known.generated.js';
import { exportAesKey, toBase64 } from '../aes.js';
import { generateCek } from '../cek.js';
import {
  ExecutorIdentityError,
  type ExpectedSession,
  executorKeyFingerprint,
  executorSessionBinding,
  executorTargetForHost,
  executorWayOf,
  loadExecutorIdentity,
  SESSION_OFFER_TTL_MS,
  type SignedSessionOffer,
  verifyExecutorSessionOffer,
  verifyExecutorSigned,
} from '../executor-identity.js';
import {
  EXECUTOR_IDENTITY_DEV_PRIVATE_KEY,
  EXECUTOR_IDENTITY_KEYS,
  type ExecutorIdentityKey,
} from '../executor-identity-keys.js';
import { cekHandoffDecrypt, cekHandoffEncrypt, HandoffBindingError } from '../handoff.js';

const NOW = 1_800_000_000_000;

function freshPair(): { spki: string; pkcs8: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    spki: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    pkcs8: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
  };
}

const TEST = freshPair();
const ROGUE = freshPair();
const TEST_KEYS: readonly ExecutorIdentityKey[] = [
  { keyId: 'test-eu-1', targets: ['eu'], publicKeySpki: TEST.spki },
  { keyId: 'test-bench-1', targets: ['bench-eu'], publicKeySpki: freshPair().spki },
];

async function ephemeralPub(): Promise<{ pub: string; priv: CryptoKey; key: CryptoKey }> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  return { pub: toBase64(spki), priv: pair.privateKey, key: pair.publicKey };
}

async function offerFor(
  pkcs8: string,
  overrides: Partial<{ sessionId: string; orgId: string; expiresAt: number; target: string }> = {},
  keys = TEST_KEYS
): Promise<{ offer: SignedSessionOffer; expected: ExpectedSession }> {
  const identity = await loadExecutorIdentity(pkcs8, overrides.target ?? 'eu', keys);
  const { pub } = await ephemeralPub();
  const offer = await identity.sign({
    ephemeralPub: pub,
    sessionId: overrides.sessionId ?? 'session-1',
    orgId: overrides.orgId ?? 'org-1',
    expiresAt: overrides.expiresAt ?? NOW + SESSION_OFFER_TTL_MS,
  });
  return { offer, expected: { sessionId: 'session-1', orgId: 'org-1', target: 'eu', now: NOW } };
}

async function refusal(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ExecutorIdentityError) return error.code;
    throw error;
  }
  return 'accepted';
}

describe('verifyExecutorSessionOffer', () => {
  it('accepts an offer signed by the pinned key for the expected session, org and target (control)', async () => {
    const { offer, expected } = await offerFor(TEST.pkcs8);
    const verified = await verifyExecutorSessionOffer(offer, expected, TEST_KEYS);
    expect(verified.keyId).toBe('test-eu-1');
    expect(verified.claims.target).toBe('eu');
    expect(verified.fingerprint).toMatch(/^[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}$/);
  });

  it('refuses an offer from a signer that is not pinned', async () => {
    const rogueKeys: ExecutorIdentityKey[] = [
      { keyId: 'test-eu-1', targets: ['eu'], publicKeySpki: ROGUE.spki },
    ];
    const { offer, expected } = await offerFor(ROGUE.pkcs8, {}, rogueKeys);
    expect(await refusal(verifyExecutorSessionOffer(offer, expected, TEST_KEYS))).toBe(
      'EXECUTOR_IDENTITY_BAD_SIGNATURE'
    );
  });

  it('refuses an offer naming a key id that is not pinned', async () => {
    const { offer, expected } = await offerFor(TEST.pkcs8);
    expect(
      await refusal(verifyExecutorSessionOffer({ ...offer, keyId: 'nope' }, expected, TEST_KEYS))
    ).toBe('EXECUTOR_IDENTITY_UNKNOWN_KEY');
  });

  it('refuses a substituted ephemeral key: the payload no longer matches its signature', async () => {
    const { offer, expected } = await offerFor(TEST.pkcs8);
    const { pub: attackerPub } = await ephemeralPub();
    const claims = JSON.parse(offer.payload) as Record<string, unknown>;
    const tampered = {
      ...offer,
      payload: JSON.stringify({ ...claims, ephemeralPub: attackerPub }),
    };
    expect(await refusal(verifyExecutorSessionOffer(tampered, expected, TEST_KEYS))).toBe(
      'EXECUTOR_IDENTITY_BAD_SIGNATURE'
    );
  });

  it('refuses an expired offer, and one claiming an expiry past the offer window', async () => {
    const stale = await offerFor(TEST.pkcs8, { expiresAt: NOW - 10 * 60 * 1000 });
    expect(await refusal(verifyExecutorSessionOffer(stale.offer, stale.expected, TEST_KEYS))).toBe(
      'EXECUTOR_IDENTITY_EXPIRED'
    );
    const far = await offerFor(TEST.pkcs8, { expiresAt: NOW + 24 * 60 * 60 * 1000 });
    expect(await refusal(verifyExecutorSessionOffer(far.offer, far.expected, TEST_KEYS))).toBe(
      'EXECUTOR_IDENTITY_EXPIRED'
    );
  });

  it('refuses an offer signed for another org', async () => {
    const { offer, expected } = await offerFor(TEST.pkcs8, { orgId: 'org-attacker' });
    expect(await refusal(verifyExecutorSessionOffer(offer, expected, TEST_KEYS))).toBe(
      'EXECUTOR_IDENTITY_WRONG_ORG'
    );
  });

  it('refuses an offer naming another session', async () => {
    const { offer, expected } = await offerFor(TEST.pkcs8, { sessionId: 'session-other' });
    expect(await refusal(verifyExecutorSessionOffer(offer, expected, TEST_KEYS))).toBe(
      'EXECUTOR_IDENTITY_WRONG_SESSION'
    );
  });

  it('refuses an offer for another target, and any offer when the host names no target', async () => {
    const { offer, expected } = await offerFor(TEST.pkcs8);
    expect(
      await refusal(
        verifyExecutorSessionOffer(offer, { ...expected, target: 'bench-eu' }, TEST_KEYS)
      )
    ).toBe('EXECUTOR_IDENTITY_WRONG_TARGET');
    expect(
      await refusal(verifyExecutorSessionOffer(offer, { ...expected, target: null }, TEST_KEYS))
    ).toBe('EXECUTOR_IDENTITY_UNKNOWN_TARGET');
  });

  it('refuses a malformed offer', async () => {
    const { expected } = await offerFor(TEST.pkcs8);
    expect(await refusal(verifyExecutorSessionOffer({ publicKey: 'x' }, expected, TEST_KEYS))).toBe(
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  });

  it('refuses the public dev key for any deployed target', async () => {
    const dev = await loadExecutorIdentity(EXECUTOR_IDENTITY_DEV_PRIVATE_KEY, 'dev');
    const { pub } = await ephemeralPub();
    const offer = await dev.sign({
      ephemeralPub: pub,
      sessionId: 's',
      orgId: 'o',
      expiresAt: NOW + SESSION_OFFER_TTL_MS,
    });
    const expected = { sessionId: 's', orgId: 'o', now: NOW };
    expect((await verifyExecutorSessionOffer(offer, { ...expected, target: 'dev' })).keyId).toBe(
      'dev-1'
    );
    expect(
      await refusal(verifyExecutorSessionOffer(offer, { ...expected, target: 'bench-eu' }))
    ).toBe('EXECUTOR_IDENTITY_WRONG_TARGET');
  });
});

describe('loadExecutorIdentity', () => {
  it('refuses a key that is not pinned, and a pinned key for a target it does not list', async () => {
    expect(await refusal(loadExecutorIdentity(ROGUE.pkcs8, 'eu', TEST_KEYS))).toBe(
      'EXECUTOR_IDENTITY_KEY_NOT_PINNED'
    );
    expect(await refusal(loadExecutorIdentity(TEST.pkcs8, 'bench-eu', TEST_KEYS))).toBe(
      'EXECUTOR_IDENTITY_WRONG_TARGET'
    );
    expect((await loadExecutorIdentity(TEST.pkcs8, 'eu', TEST_KEYS)).keyId).toBe('test-eu-1');
  });

  it('refuses a value that is not an Ed25519 PKCS8 key', async () => {
    expect(await refusal(loadExecutorIdentity('bm90IGEga2V5', 'eu', TEST_KEYS))).toBe(
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  });
});

describe('the pinned key list', () => {
  it('has unique key ids and one key per deployed target', () => {
    const ids = EXECUTOR_IDENTITY_KEYS.map((k) => k.keyId);
    expect(new Set(ids).size).toBe(ids.length);
    const targets = EXECUTOR_IDENTITY_KEYS.flatMap((k) => k.targets).sort();
    expect(targets).toEqual(['asia', 'bench-asia', 'bench-eu', 'bench-us', 'dev', 'eu', 'us']);
  });

  it('fingerprints a key the same way every time', async () => {
    const spki = EXECUTOR_IDENTITY_KEYS[0].publicKeySpki;
    expect(await executorKeyFingerprint(spki)).toBe(await executorKeyFingerprint(spki));
  });
});

describe('executorTargetForHost', () => {
  it.each([
    [new URL(WK_ACCOUNT_DEFAULT_ORIGIN).host, 'eu'],
    [WK_PROXY_US_HOST, 'us'],
    [new URL(WK_BENCH_ORIGIN).host, 'bench-eu'],
    ['proxy.bench-asia.rediacc.cloud', 'bench-asia'],
    ['localhost:5173', 'dev'],
    ['console-6c-account.localhost', 'dev'],
    ['127.0.0.1', 'dev'],
  ])('%s is %s', (host, target) => {
    expect(executorTargetForHost(host)).toBe(target);
  });

  it.each([
    WK_PRODUCT_DOMAIN,
    'evil.example',
    'eu.rediacc.cloud.evil.example',
    'company.example.com',
    `Acme.${WK_PRODUCT_DOMAIN}:443`,
  ])('%s is a company host, verified only through a certificate', (host) => {
    expect(executorTargetForHost(host)).toBe('company');
  });

  it.each(['', 'nodot', '10.0.0.1', '10.0.0.1:8443', '[2001:db8::1]'])(
    '%s is no target',
    (host) => {
      expect(executorTargetForHost(host)).toBeNull();
    }
  );
});

describe('executorWayOf', () => {
  it.each([
    [`https://${WK_PROXY_US_HOST}`, 'sealed'],
    [`https://acme-proxy.${WK_PRODUCT_DOMAIN}`, 'sealed'],
    [`https://${WK_PRODUCT_DOMAIN}:8443/path`, 'sealed'],
    [`https://PROXY.EU.${WK_PRODUCT_DOMAIN.toUpperCase()}.`, 'sealed'],
    [`https://evil${WK_PRODUCT_DOMAIN}`, 'by-answer'],
    [`https://${WK_PRODUCT_DOMAIN}.example.com`, 'by-answer'],
    [`https://${WK_PRODUCT_DOMAIN}@evil.example`, 'by-answer'],
    ['https://10.0.0.1:8443', 'by-answer'],
    ['http://localhost:8480', 'by-answer'],
    ['http://[::1]:8480', 'by-answer'],
    ['http://10.0.0.1:8480', 'unencrypted'],
    [`http://${WK_PROXY_US_HOST}`, 'unencrypted'],
    [WK_PROXY_US_HOST, 'no-address'],
    ['localhost:8480', 'no-address'],
    ['ws://localhost:8480', 'no-address'],
    ['', 'no-address'],
  ])('%s is %s', (address, way) => {
    expect(executorWayOf(address)).toBe(way);
  });
});

describe('bound handoff (v2)', () => {
  const binding = executorSessionBinding({ sessionId: 's1', orgId: 'o1', target: 'eu' });

  async function sealed(): Promise<{
    raw: Uint8Array;
    priv: CryptoKey;
    blob: Awaited<ReturnType<typeof cekHandoffEncrypt>>;
  }> {
    const raw = await exportAesKey(await generateCek());
    const { key, priv } = await ephemeralPub();
    return { raw, priv, blob: await cekHandoffEncrypt(raw, key, binding) };
  }

  it('opens under the same binding (control)', async () => {
    const { raw, priv, blob } = await sealed();
    expect(blob.v).toBe(2);
    expect(await cekHandoffDecrypt(blob, priv, binding)).toEqual(raw);
  });

  it.each([
    ['session', { sessionId: 's2', orgId: 'o1', target: 'eu' }],
    ['org', { sessionId: 's1', orgId: 'o2', target: 'eu' }],
    ['target', { sessionId: 's1', orgId: 'o1', target: 'us' }],
  ])('does not open under another %s', async (_label, other) => {
    const { priv, blob } = await sealed();
    await expect(cekHandoffDecrypt(blob, priv, executorSessionBinding(other))).rejects.toThrow();
  });

  it('refuses a v1 blob where a binding is expected', async () => {
    const raw = await exportAesKey(await generateCek());
    const { key, priv } = await ephemeralPub();
    const v1 = await cekHandoffEncrypt(raw, key);
    expect(v1.v).toBe(1);
    await expect(cekHandoffDecrypt(v1, priv, binding)).rejects.toMatchObject({
      code: 'HANDOFF_UNBOUND_REFUSED',
    });
    await expect(cekHandoffDecrypt(v1, priv, binding)).rejects.toBeInstanceOf(HandoffBindingError);
    expect(await cekHandoffDecrypt(v1, priv)).toEqual(raw);
  });

  it('refuses a v2 blob on an unbound route', async () => {
    const { priv, blob } = await sealed();
    await expect(cekHandoffDecrypt(blob, priv)).rejects.toMatchObject({
      code: 'HANDOFF_BOUND_UNEXPECTED',
    });
  });
});

describe('signed payloads and the offer domain', () => {
  const OFFER_DOMAIN = 'rediacc-executor-session-v1';

  it('signs a payload under another domain and verifies it (control)', async () => {
    const identity = await loadExecutorIdentity(TEST.pkcs8, 'eu', TEST_KEYS);
    const signed = await identity.signPayload('rediacc-test-domain-v1', '{"a":1}');
    const verified = await verifyExecutorSigned(
      signed,
      { target: 'eu', now: NOW },
      'rediacc-test-domain-v1',
      TEST_KEYS
    );
    expect(verified.keyId).toBe('test-eu-1');
  });

  it('signPayload refuses the session-offer domain, so offers are signed only with claims', async () => {
    const identity = await loadExecutorIdentity(TEST.pkcs8, 'eu', TEST_KEYS);
    expect(await refusal(identity.signPayload(OFFER_DOMAIN, '{"a":1}'))).toBe(
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  });

  it('verifyExecutorSigned reports every refusal as a rejected promise, never a sync throw', async () => {
    const identity = await loadExecutorIdentity(TEST.pkcs8, 'eu', TEST_KEYS);
    const signed = await identity.signPayload('rediacc-test-domain-v1', '{}');
    const attempts = [
      () => verifyExecutorSigned(signed, { target: 'eu', now: NOW }, OFFER_DOMAIN, TEST_KEYS),
      () => verifyExecutorSigned(signed, { target: null, now: NOW }, 'd', TEST_KEYS),
      () => verifyExecutorSigned('nope', { target: 'eu', now: NOW }, 'd', TEST_KEYS),
    ];
    for (const attempt of attempts) {
      let promise: Promise<unknown> | undefined;
      expect(() => {
        promise = attempt();
      }).not.toThrow();
      await expect(promise).rejects.toBeDefined();
    }
  });
});
