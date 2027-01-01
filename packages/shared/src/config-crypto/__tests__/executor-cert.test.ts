/**
 * Company executor certificates and company session offers: every refusal has a control that
 * passes with the one input changed back.
 */
import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { WK_ACCOUNT_DEFAULT_ORIGIN, WK_PRODUCT_DOMAIN } from '../../config/well-known.generated.js';
import { omitKey } from '../../utils/omit-key.js';
import { fromBase64, toBase64 } from '../aes.js';
import {
  EXECUTOR_CERT_VALIDITY_MS,
  ExecutorCertError,
  isEd25519Spki,
  loadExecutorCertSigner,
  type SignedExecutorCert,
  verifyExecutorCert,
} from '../executor-cert.js';
import {
  ExecutorIdentityError,
  type ExpectedSession,
  loadExecutorIdentity,
  SESSION_OFFER_TTL_MS,
  type SignedSessionOffer,
  verifyExecutorSessionOffer,
} from '../executor-identity.js';
import {
  EXECUTOR_CERT_ROOTS,
  EXECUTOR_IDENTITY_KEYS,
  type ExecutorCertRoot,
} from '../executor-identity-keys.js';

const NOW = 1_800_000_000_000;

function freshPair(): { spki: string; pkcs8: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    spki: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    pkcs8: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
  };
}

const ROOT_EU = freshPair();
const ROOT_US = freshPair();
const UNPINNED_ROOT = freshPair();
const COMPANY_A = freshPair();
const COMPANY_B = freshPair();
const ROOTS: readonly ExecutorCertRoot[] = [
  { keyId: 'root-eu-test', region: 'eu', targets: ['company'], publicKeySpki: ROOT_EU.spki },
  { keyId: 'root-us-test', region: 'us', targets: ['company'], publicKeySpki: ROOT_US.spki },
];
const A_HOSTS = [`acme.${WK_PRODUCT_DOMAIN}`, `acme-proxy.${WK_PRODUCT_DOMAIN}`] as const;
const B_HOSTS = [`globex.${WK_PRODUCT_DOMAIN}`] as const;

async function certFor(
  options: Partial<{
    root: string;
    companyId: string;
    region: string;
    hosts: readonly string[];
    publicKeySpki: string;
    issuedAt: number;
    notAfter: number;
  }> = {}
): Promise<SignedExecutorCert> {
  const signer = await loadExecutorCertSigner(options.root ?? ROOT_EU.pkcs8, ROOTS);
  const issuedAt = options.issuedAt ?? NOW;
  return signer.sign({
    companyId: options.companyId ?? 'c0123456789abcdef',
    region: options.region ?? signer.root.region,
    hosts: options.hosts ?? A_HOSTS,
    publicKeySpki: options.publicKeySpki ?? COMPANY_A.spki,
    issuedAt,
    notAfter: options.notAfter ?? issuedAt + EXECUTOR_CERT_VALIDITY_MS,
  });
}

/** A certificate the signer itself would refuse to issue, signed by hand under the EU root. */
async function forgedCert(claims: unknown): Promise<SignedExecutorCert> {
  const payload = JSON.stringify(claims);
  const key = await crypto.subtle.importKey(
    'pkcs8',
    fromBase64(ROOT_EU.pkcs8).slice(),
    { name: 'Ed25519' },
    false,
    ['sign']
  );
  const bytes = new TextEncoder().encode(`rediacc-executor-cert-v1\0${payload}`);
  const signature = await crypto.subtle.sign({ name: 'Ed25519' }, key, bytes);
  return { payload, rootKeyId: 'root-eu-test', signature: toBase64(new Uint8Array(signature)) };
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ExecutorCertError || error instanceof ExecutorIdentityError)
      return error.code;
    throw error;
  }
  return 'accepted';
}

async function ephemeralPub(): Promise<string> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  return toBase64(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey)));
}

async function companyOffer(
  pkcs8: string,
  certificate: SignedExecutorCert
): Promise<SignedSessionOffer> {
  const identity = await loadExecutorIdentity(pkcs8, 'company', EXECUTOR_IDENTITY_KEYS, ROOTS);
  return identity.sign(
    {
      ephemeralPub: await ephemeralPub(),
      sessionId: 'session-1',
      orgId: 'org-1',
      expiresAt: NOW + SESSION_OFFER_TTL_MS,
    },
    { certificate, now: NOW }
  );
}

function expectedOn(host: string): ExpectedSession {
  return { sessionId: 'session-1', orgId: 'org-1', target: 'company', host, now: NOW };
}

describe('pinned certificate roots', () => {
  it('pins one Ed25519 root per production and bench region, for the company target only', () => {
    expect(EXECUTOR_CERT_ROOTS.map((r) => r.region).sort()).toEqual([
      'asia',
      'bench-asia',
      'bench-eu',
      'bench-us',
      'eu',
      'us',
    ]);
    for (const root of EXECUTOR_CERT_ROOTS) {
      expect(isEd25519Spki(root.publicKeySpki)).toBe(true);
      expect(root.targets).toEqual(['company']);
      expect(root.keyId).toBe(`root-${root.region}-1`);
    }
    // No root doubles as an identity key, and no two roots share a key.
    const identity = new Set(EXECUTOR_IDENTITY_KEYS.map((k) => k.publicKeySpki));
    const roots = new Set(EXECUTOR_CERT_ROOTS.map((r) => r.publicKeySpki));
    expect(roots.size).toBe(EXECUTOR_CERT_ROOTS.length);
    expect([...roots].some((k) => identity.has(k))).toBe(false);
  });
});

describe('verifyExecutorCert', () => {
  it('accepts a certificate under its pinned root, on a listed host, unexpired (control)', async () => {
    const claims = await verifyExecutorCert(
      await certFor(),
      { now: NOW, host: `ACME.${WK_PRODUCT_DOMAIN}:443` },
      ROOTS
    );
    expect(claims).toMatchObject({ companyId: 'c0123456789abcdef', region: 'eu', hosts: A_HOSTS });
  });

  it('refuses a host the certificate does not list', async () => {
    expect(
      await code(verifyExecutorCert(await certFor(), { now: NOW, host: B_HOSTS[0] }, ROOTS))
    ).toBe('EXECUTOR_CERT_WRONG_HOST');
  });

  it('refuses an expired certificate, and accepts it inside its validity', async () => {
    const cert = await certFor({ notAfter: NOW + 1000 });
    expect(await code(verifyExecutorCert(cert, { now: NOW, host: A_HOSTS[0] }, ROOTS))).toBe(
      'accepted'
    );
    expect(
      await code(verifyExecutorCert(cert, { now: NOW + 10 * 60 * 1000, host: A_HOSTS[0] }, ROOTS))
    ).toBe('EXECUTOR_CERT_EXPIRED');
  });

  it('refuses a root that is not pinned, and a pinned id over another key', async () => {
    const cert = await certFor();
    expect(
      await code(verifyExecutorCert({ ...cert, rootKeyId: 'root-nope' }, { now: NOW }, ROOTS))
    ).toBe('EXECUTOR_CERT_UNKNOWN_ROOT');
    const forged: readonly ExecutorCertRoot[] = [
      { ...ROOTS[0], publicKeySpki: UNPINNED_ROOT.spki },
    ];
    expect(await code(verifyExecutorCert(cert, { now: NOW }, forged))).toBe(
      'EXECUTOR_CERT_BAD_SIGNATURE'
    );
  });

  it('refuses a payload changed after signing', async () => {
    const cert = await certFor();
    const widened = cert.payload.replace(`"${A_HOSTS[0]}"`, `"${B_HOSTS[0]}"`);
    expect(widened).not.toBe(cert.payload);
    expect(await code(verifyExecutorCert({ ...cert, payload: widened }, { now: NOW }, ROOTS))).toBe(
      'EXECUTOR_CERT_BAD_SIGNATURE'
    );
  });

  it("refuses a certificate whose region is not its root's", async () => {
    const cert = await forgedCert({
      v: 1,
      companyId: 'c0123456789abcdef',
      region: 'us',
      hosts: A_HOSTS,
      publicKeySpki: COMPANY_A.spki,
      issuedAt: NOW,
      notAfter: NOW + EXECUTOR_CERT_VALIDITY_MS,
    });
    expect(await code(verifyExecutorCert(cert, { now: NOW }, ROOTS))).toBe(
      'EXECUTOR_CERT_WRONG_REGION'
    );
  });

  it('the signer refuses claims every client would refuse, instead of issuing them', async () => {
    expect(await code(certFor({ region: 'us' }))).toBe('EXECUTOR_CERT_WRONG_REGION');
    expect(await code(certFor({ hosts: [`Acme.${WK_PRODUCT_DOMAIN}`] }))).toBe(
      'EXECUTOR_CERT_MALFORMED'
    );
    expect(await code(certFor({ companyId: '' }))).toBe('EXECUTOR_CERT_MALFORMED');
    expect(await code(certFor({ hosts: [] }))).toBe('EXECUTOR_CERT_MALFORMED');
    expect(await code(certFor())).not.toBe('EXECUTOR_CERT_MALFORMED');
  });

  it('refuses a certificate for another key when the executor checks its own', async () => {
    const cert = await certFor();
    expect(
      await code(verifyExecutorCert(cert, { now: NOW, publicKeySpki: COMPANY_B.spki }, ROOTS))
    ).toBe('EXECUTOR_CERT_WRONG_KEY');
    expect(
      await code(verifyExecutorCert(cert, { now: NOW, publicKeySpki: COMPANY_A.spki }, ROOTS))
    ).toBe('accepted');
  });

  it('refuses a certificate for a revoked company key, whatever root signed it', async () => {
    const cert = await certFor();
    expect(
      await code(verifyExecutorCert(cert, { now: NOW, revoked: [COMPANY_A.spki] }, ROOTS))
    ).toBe('EXECUTOR_CERT_REVOKED');
    expect(
      await code(verifyExecutorCert(cert, { now: NOW, revoked: [COMPANY_B.spki] }, ROOTS))
    ).toBe('accepted');
  });

  it('refuses to load a root that is not pinned', async () => {
    expect(await code(loadExecutorCertSigner(UNPINNED_ROOT.pkcs8, ROOTS))).toBe(
      'EXECUTOR_CERT_ROOT_NOT_PINNED'
    );
  });
});

describe('company session offers', () => {
  it('accepts a company offer whose certificate names the page host (control)', async () => {
    const offer = await companyOffer(COMPANY_A.pkcs8, await certFor());
    const verified = await verifyExecutorSessionOffer(
      offer,
      expectedOn(A_HOSTS[0]),
      EXECUTOR_IDENTITY_KEYS,
      ROOTS
    );
    expect(verified.claims.target).toBe('company');
    expect(verified.keyId).toBe('company');
    expect(verified.company).toEqual({ companyId: 'c0123456789abcdef', region: 'eu' });
  });

  it("refuses company A's certificate presented on company B's host", async () => {
    const offer = await companyOffer(COMPANY_A.pkcs8, await certFor());
    expect(
      await code(
        verifyExecutorSessionOffer(offer, expectedOn(B_HOSTS[0]), EXECUTOR_IDENTITY_KEYS, ROOTS)
      )
    ).toBe('EXECUTOR_CERT_WRONG_HOST');
  });

  it("refuses a certificate under another region's root that the client does not pin", async () => {
    const usOnly = ROOTS.filter((r) => r.region === 'us');
    const offer = await companyOffer(COMPANY_A.pkcs8, await certFor());
    expect(
      await code(
        verifyExecutorSessionOffer(offer, expectedOn(A_HOSTS[0]), EXECUTOR_IDENTITY_KEYS, usOnly)
      )
    ).toBe('EXECUTOR_CERT_UNKNOWN_ROOT');
  });

  it("refuses an offer signed by a key other than the certificate's", async () => {
    const offer = await companyOffer(COMPANY_A.pkcs8, await certFor());
    const bOffer = await companyOffer(
      COMPANY_B.pkcs8,
      await certFor({ publicKeySpki: COMPANY_B.spki })
    );
    const swapped = { ...bOffer, certificate: offer.certificate };
    expect(
      await code(
        verifyExecutorSessionOffer(swapped, expectedOn(A_HOSTS[0]), EXECUTOR_IDENTITY_KEYS, ROOTS)
      )
    ).toBe('EXECUTOR_IDENTITY_BAD_SIGNATURE');
  });

  it('refuses a company offer without a certificate, and one checked with no host', async () => {
    const offer = await companyOffer(COMPANY_A.pkcs8, await certFor());
    const bare = omitKey(offer, 'certificate');
    expect(
      await code(
        verifyExecutorSessionOffer(bare, expectedOn(A_HOSTS[0]), EXECUTOR_IDENTITY_KEYS, ROOTS)
      )
    ).toBe('EXECUTOR_IDENTITY_CERT_MISSING');
    const hostless = omitKey(expectedOn(A_HOSTS[0]), 'host');
    expect(
      await code(verifyExecutorSessionOffer(offer, hostless, EXECUTOR_IDENTITY_KEYS, ROOTS))
    ).toBe('EXECUTOR_IDENTITY_UNKNOWN_TARGET');
  });

  it('refuses a company offer on a region host, where only the pinned key is accepted', async () => {
    const offer = await companyOffer(COMPANY_A.pkcs8, await certFor());
    expect(
      await code(
        verifyExecutorSessionOffer(
          offer,
          { ...expectedOn(new URL(WK_ACCOUNT_DEFAULT_ORIGIN).host), target: 'eu' },
          EXECUTOR_IDENTITY_KEYS,
          ROOTS
        )
      )
    ).toBe('EXECUTOR_IDENTITY_UNKNOWN_KEY');
  });

  it('the executor refuses to sign without a certificate, or with one for another key', async () => {
    const identity = await loadExecutorIdentity(
      COMPANY_A.pkcs8,
      'company',
      EXECUTOR_IDENTITY_KEYS,
      ROOTS
    );
    expect(identity.publicKeySpki).toBe(COMPANY_A.spki);
    const claims = {
      ephemeralPub: await ephemeralPub(),
      sessionId: 's',
      orgId: 'o',
      expiresAt: NOW + SESSION_OFFER_TTL_MS,
    };
    expect(await code(identity.sign(claims))).toBe('EXECUTOR_IDENTITY_CERT_MISSING');
    expect(
      await code(
        identity.sign(claims, {
          certificate: await certFor({ publicKeySpki: COMPANY_B.spki }),
          now: NOW,
        })
      )
    ).toBe('EXECUTOR_CERT_WRONG_KEY');
    expect(
      await code(
        identity.sign(claims, {
          certificate: await certFor({ issuedAt: NOW - 2 * EXECUTOR_CERT_VALIDITY_MS }),
          now: NOW,
        })
      )
    ).toBe('EXECUTOR_CERT_EXPIRED');
  });
});
