/**
 * The per-command machine proofs (PLAN-machine-access-approvals MA1, rulings R2 and R3): the turn
 * token, the standing allowance and the holder's per-command signature. Every binding field is
 * checked, a proof for one machine fails on another, and one flipped byte anywhere fails.
 */

import { describe, expect, it } from 'vitest';
import { fromBase64, toBase64 } from '../../config-crypto/aes.js';
import { generateEd25519KeyPair, importEd25519Seed } from '../../ssh-ca/keys.js';
import {
  ALLOWANCE_MAX_LIFETIME_SECONDS,
  commandDigest,
  IRREVERSIBLE_CLASS,
  MachineProofError,
  type MachineProofErrorCode,
  signAllowance,
  signHolderSignature,
  signTurnToken,
  TURN_TOKEN_MAX_LIFETIME_SECONDS,
  verifyAllowanceUse,
  verifyTurnToken,
} from '../index.js';

const FP_A = 'SHA256:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const FP_B = 'SHA256:BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const FP_C = 'SHA256:CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
const ORG = 'org-1';
const GEN = 3;
const NOW = 1_800_000_000;
const ARGV = ['renet', 'repo', 'up', '--name', 'mail'] as const;

async function expectCode(p: Promise<unknown>, code: MachineProofErrorCode): Promise<void> {
  const err = await p.then(
    () => null,
    (e: unknown) => e
  );
  expect(err).toBeInstanceOf(MachineProofError);
  expect((err as MachineProofError).code).toBe(code);
}

/** Flip one byte of the body (or the signature) inside an envelope and re-wrap it. */
function flipByte(envelopeJson: string, field: 'body' | 'signature', index: number): string {
  const env = JSON.parse(envelopeJson) as Record<string, unknown>;
  const bytes = fromBase64(env[field] as string);
  bytes[index % bytes.byteLength] ^= 0x01;
  env[field] = toBase64(bytes);
  return JSON.stringify(env);
}

async function turnFixture() {
  const device = await generateEd25519KeyPair();
  const holder = await generateEd25519KeyPair();
  const digest = await commandDigest(ARGV);
  const token = await signTurnToken({
    orgId: ORG,
    authorityGeneration: GEN,
    hostKeyFingerprint: FP_A,
    commandDigest: digest,
    holderKey: holder.publicKey,
    issuedAt: NOW,
    signerPrivateKey: device.privateKey,
    signerPublicKey: device.publicKey,
  });
  const ctx = {
    orgId: ORG,
    authorityGeneration: GEN,
    hostKeyFingerprint: FP_A,
    commandDigest: digest,
    holderKey: holder.publicKey,
    signerKeys: [device.publicKey],
    now: NOW + 10,
  };
  return { device, holder, digest, token, ctx };
}

async function allowanceFixture() {
  const device = await generateEd25519KeyPair();
  const holder = await generateEd25519KeyPair();
  const digest = await commandDigest(ARGV);
  const allowance = await signAllowance({
    orgId: ORG,
    authorityGeneration: GEN,
    hostKeyFingerprints: [FP_C, FP_A],
    repositories: ['mail', 'gitlab'],
    classes: ['read', 'change.safe'],
    holderKey: holder.publicKey,
    issuedAt: NOW,
    expiresAt: NOW + 3600,
    capPerMachine: 50,
    signerPrivateKey: device.privateKey,
    signerPublicKey: device.publicKey,
  });
  const use = await signHolderSignature({
    allowance,
    hostKeyFingerprint: FP_A,
    commandDigest: digest,
    commandClass: 'read',
    repository: 'mail',
    counter: 7,
    issuedAt: NOW + 100,
    holderPrivateKey: holder.privateKey,
  });
  const ctx = {
    orgId: ORG,
    authorityGeneration: GEN,
    hostKeyFingerprint: FP_A,
    commandDigest: digest,
    commandClass: 'read',
    repository: 'mail',
    signerKeys: [device.publicKey],
    now: NOW + 110,
  };
  return { device, holder, digest, allowance, use, ctx };
}

describe('commandDigest', () => {
  it('is deterministic and separates argument boundaries', async () => {
    const a = await commandDigest(['a', 'bc']);
    expect(a).toEqual(await commandDigest(['a', 'bc']));
    expect(a).not.toEqual(await commandDigest(['ab', 'c']));
    expect(a).not.toEqual(await commandDigest(['a bc']));
    expect(a.byteLength).toBe(32);
  });
});

describe('turn token', () => {
  it('verifies for its own machine, command, holder and signer', async () => {
    const { token, ctx } = await turnFixture();
    const proof = await verifyTurnToken(token, ctx);
    expect(proof.hostKeyFingerprint).toBe(FP_A);
    expect(proof.nonce.byteLength).toBe(16);
    expect(proof.expiresAt).toBe(NOW + TURN_TOKEN_MAX_LIFETIME_SECONDS);
  });

  it('CONTROL: a token for fingerprint A fails against machine B', async () => {
    const { token, ctx } = await turnFixture();
    await expectCode(verifyTurnToken(token, { ...ctx, hostKeyFingerprint: FP_B }), 'WRONG_MACHINE');
  });

  it('CONTROL: one flipped byte anywhere in the body or signature fails', async () => {
    const { token, ctx } = await turnFixture();
    const bodyLen = fromBase64((JSON.parse(token) as { body: string }).body).byteLength;
    for (let i = 0; i < bodyLen; i++) {
      await expect(verifyTurnToken(flipByte(token, 'body', i), ctx)).rejects.toBeInstanceOf(
        MachineProofError
      );
    }
    for (let i = 0; i < 64; i++) {
      await expectCode(verifyTurnToken(flipByte(token, 'signature', i), ctx), 'BAD_SIGNATURE');
    }
  });

  it('checks every binding field', async () => {
    const { token, ctx } = await turnFixture();
    const other = await generateEd25519KeyPair();
    await expectCode(verifyTurnToken(token, { ...ctx, orgId: 'org-2' }), 'WRONG_ORG');
    await expectCode(
      verifyTurnToken(token, { ...ctx, authorityGeneration: GEN + 1 }),
      'WRONG_GENERATION'
    );
    await expectCode(
      verifyTurnToken(token, {
        ...ctx,
        commandDigest: await commandDigest(['renet', 'x']),
      }),
      'WRONG_COMMAND'
    );
    await expectCode(
      verifyTurnToken(token, { ...ctx, holderKey: other.publicKey }),
      'WRONG_HOLDER'
    );
    await expectCode(
      verifyTurnToken(token, { ...ctx, signerKeys: [other.publicKey] }),
      'UNTRUSTED_SIGNER'
    );
    await expectCode(
      verifyTurnToken(token, {
        ...ctx,
        now: NOW + TURN_TOKEN_MAX_LIFETIME_SECONDS,
      }),
      'EXPIRED'
    );
    await expectCode(verifyTurnToken(token, { ...ctx, now: NOW - 3600 }), 'NOT_YET_VALID');
  });

  it('refuses a token signed by a key other than the one it names', async () => {
    const { token, ctx } = await turnFixture();
    const env = JSON.parse(token) as { body: string; signature: string };
    const other = await generateEd25519KeyPair();
    const { ed25519Sign } = await import('../../ssh-ca/keys.js');
    const { TURN_TOKEN_DOMAIN } = await import('../index.js');
    const domain = new TextEncoder().encode(TURN_TOKEN_DOMAIN);
    const body = fromBase64(env.body);
    const signed = new Uint8Array(domain.byteLength + body.byteLength);
    signed.set(domain, 0);
    signed.set(body, domain.byteLength);
    env.signature = toBase64(await ed25519Sign(other.privateKey, signed));
    await expectCode(
      verifyTurnToken(JSON.stringify(env), {
        ...ctx,
        signerKeys: [ctx.signerKeys[0], other.publicKey],
      }),
      'BAD_SIGNATURE'
    );
  });

  it('refuses a lifetime above two minutes at signing', async () => {
    const device = await generateEd25519KeyPair();
    await expectCode(
      signTurnToken({
        orgId: ORG,
        authorityGeneration: GEN,
        hostKeyFingerprint: FP_A,
        commandDigest: await commandDigest(ARGV),
        holderKey: device.publicKey,
        issuedAt: NOW,
        expiresAt: NOW + TURN_TOKEN_MAX_LIFETIME_SECONDS + 1,
        signerPrivateKey: device.privateKey,
        signerPublicKey: device.publicKey,
      }),
      'MALFORMED'
    );
  });

  it('refuses a malformed envelope, trailing bytes and an allowance posing as a token', async () => {
    const { token, ctx } = await turnFixture();
    await expectCode(verifyTurnToken('not json', ctx), 'MALFORMED');
    await expectCode(verifyTurnToken('{"v":1,"body":"%%%","signature":"AA=="}', ctx), 'MALFORMED');
    const env = JSON.parse(token) as { body: string };
    const body = fromBase64(env.body);
    const longer = new Uint8Array(body.byteLength + 1);
    longer.set(body, 0);
    env.body = toBase64(longer);
    await expectCode(verifyTurnToken(JSON.stringify(env), ctx), 'MALFORMED');
    const { allowance, ctx: actx } = await allowanceFixture();
    await expectCode(
      verifyTurnToken(allowance, { ...ctx, signerKeys: actx.signerKeys }),
      'MALFORMED'
    );
  });
});

describe('standing allowance and holder signature', () => {
  it('verifies a use on a named machine, class and repository', async () => {
    const { allowance, use, ctx } = await allowanceFixture();
    const r = await verifyAllowanceUse(allowance, use, ctx);
    expect(r.counter).toBe(7);
    expect(r.capPerMachine).toBe(50);
    expect(r.allowanceId.byteLength).toBe(16);
    expect(r.allowance.hostKeyFingerprints).toEqual([FP_A, FP_C]);
    expect(r.allowance.classes).toEqual(['change.safe', 'read']);
  });

  it('CONTROL: an allowance and use for fingerprint A fail against machine B', async () => {
    const { allowance, use, ctx } = await allowanceFixture();
    await expectCode(
      verifyAllowanceUse(allowance, use, { ...ctx, hostKeyFingerprint: FP_B }),
      'WRONG_MACHINE'
    );
  });

  it('CONTROL: a holder signature for machine C fails on machine A even though the allowance names both', async () => {
    const { allowance, holder, digest, ctx } = await allowanceFixture();
    const useC = await signHolderSignature({
      allowance,
      hostKeyFingerprint: FP_C,
      commandDigest: digest,
      commandClass: 'read',
      repository: 'mail',
      counter: 1,
      issuedAt: NOW + 100,
      holderPrivateKey: holder.privateKey,
    });
    await expectCode(verifyAllowanceUse(allowance, useC, ctx), 'WRONG_MACHINE');
    expect(
      (
        await verifyAllowanceUse(allowance, useC, {
          ...ctx,
          hostKeyFingerprint: FP_C,
        })
      ).counter
    ).toBe(1);
  });

  it('CONTROL: one flipped byte in the allowance or the holder signature fails', async () => {
    const { allowance, use, ctx } = await allowanceFixture();
    const aLen = fromBase64((JSON.parse(allowance) as { body: string }).body).byteLength;
    for (let i = 0; i < aLen; i++) {
      await expect(
        verifyAllowanceUse(flipByte(allowance, 'body', i), use, ctx)
      ).rejects.toBeInstanceOf(MachineProofError);
    }
    const uLen = fromBase64((JSON.parse(use) as { body: string }).body).byteLength;
    for (let i = 0; i < uLen; i++) {
      await expect(
        verifyAllowanceUse(allowance, flipByte(use, 'body', i), ctx)
      ).rejects.toBeInstanceOf(MachineProofError);
    }
    await expectCode(
      verifyAllowanceUse(flipByte(allowance, 'signature', 5), use, ctx),
      'BAD_SIGNATURE'
    );
    await expectCode(
      verifyAllowanceUse(allowance, flipByte(use, 'signature', 5), ctx),
      'BAD_SIGNATURE'
    );
  });

  it('checks every binding field', async () => {
    const { allowance, use, ctx } = await allowanceFixture();
    const other = await generateEd25519KeyPair();
    await expectCode(verifyAllowanceUse(allowance, use, { ...ctx, orgId: 'org-2' }), 'WRONG_ORG');
    await expectCode(
      verifyAllowanceUse(allowance, use, {
        ...ctx,
        authorityGeneration: GEN - 1,
      }),
      'WRONG_GENERATION'
    );
    await expectCode(
      verifyAllowanceUse(allowance, use, {
        ...ctx,
        signerKeys: [other.publicKey],
      }),
      'UNTRUSTED_SIGNER'
    );
    await expectCode(
      verifyAllowanceUse(allowance, use, {
        ...ctx,
        commandDigest: await commandDigest(['x']),
      }),
      'WRONG_COMMAND'
    );
    await expectCode(
      verifyAllowanceUse(allowance, use, {
        ...ctx,
        commandClass: 'change.safe',
      }),
      'WRONG_COMMAND'
    );
    await expectCode(
      verifyAllowanceUse(allowance, use, { ...ctx, repository: 'gitlab' }),
      'WRONG_COMMAND'
    );
    await expectCode(verifyAllowanceUse(allowance, use, { ...ctx, now: NOW + 3600 }), 'EXPIRED');
    await expectCode(
      verifyAllowanceUse(allowance, use, {
        ...ctx,
        now: NOW + 100 + TURN_TOKEN_MAX_LIFETIME_SECONDS,
      }),
      'EXPIRED'
    );
  });

  it('refuses a class or repository the allowance does not list', async () => {
    const { allowance, holder, digest, ctx } = await allowanceFixture();
    const sign = (commandClass: string, repository: string | null) =>
      signHolderSignature({
        allowance,
        hostKeyFingerprint: FP_A,
        commandDigest: digest,
        commandClass,
        repository,
        counter: 2,
        issuedAt: NOW + 100,
        holderPrivateKey: holder.privateKey,
      });
    await expectCode(
      verifyAllowanceUse(allowance, await sign('change.any', 'mail'), {
        ...ctx,
        commandClass: 'change.any',
      }),
      'CLASS_NOT_ALLOWED'
    );
    await expectCode(
      verifyAllowanceUse(allowance, await sign('read', 'nextcloud'), {
        ...ctx,
        repository: 'nextcloud',
      }),
      'REPOSITORY_NOT_ALLOWED'
    );
    const machineLevel = await verifyAllowanceUse(allowance, await sign('read', null), {
      ...ctx,
      repository: null,
    });
    expect(machineLevel.counter).toBe(2);
  });

  it('refuses a holder signature made by a key other than the holder the allowance names', async () => {
    const { allowance, digest, ctx } = await allowanceFixture();
    const thief = await generateEd25519KeyPair();
    const use = await signHolderSignature({
      allowance,
      hostKeyFingerprint: FP_A,
      commandDigest: digest,
      commandClass: 'read',
      repository: 'mail',
      counter: 8,
      issuedAt: NOW + 100,
      holderPrivateKey: thief.privateKey,
    });
    await expectCode(verifyAllowanceUse(allowance, use, ctx), 'BAD_SIGNATURE');
  });

  it('refuses a holder signature bound to a different allowance', async () => {
    const a = await allowanceFixture();
    const b = await allowanceFixture();
    await expectCode(verifyAllowanceUse(a.allowance, b.use, a.ctx), 'WRONG_ALLOWANCE');
  });

  it('refuses at signing: the irreversible class, an empty machine list, a zero cap, a lifetime past the maximum, a zero counter', async () => {
    const device = await generateEd25519KeyPair();
    const base = {
      orgId: ORG,
      authorityGeneration: GEN,
      hostKeyFingerprints: [FP_A],
      repositories: [],
      classes: ['read'],
      holderKey: device.publicKey,
      issuedAt: NOW,
      expiresAt: NOW + 60,
      capPerMachine: 1,
      signerPrivateKey: device.privateKey,
      signerPublicKey: device.publicKey,
    };
    await expectCode(
      signAllowance({ ...base, classes: ['read', IRREVERSIBLE_CLASS] }),
      'MALFORMED'
    );
    await expectCode(signAllowance({ ...base, hostKeyFingerprints: [] }), 'MALFORMED');
    await expectCode(signAllowance({ ...base, classes: [] }), 'MALFORMED');
    await expectCode(signAllowance({ ...base, capPerMachine: 0 }), 'MALFORMED');
    await expectCode(signAllowance({ ...base, hostKeyFingerprints: [FP_A, FP_A] }), 'MALFORMED');
    await expectCode(signAllowance({ ...base, hostKeyFingerprints: ['md5:xx'] }), 'MALFORMED');
    await expectCode(
      signAllowance({
        ...base,
        expiresAt: NOW + ALLOWANCE_MAX_LIFETIME_SECONDS + 1,
      }),
      'MALFORMED'
    );
    const allowance = await signAllowance(base);
    await expectCode(
      signHolderSignature({
        allowance,
        hostKeyFingerprint: FP_A,
        commandDigest: await commandDigest(ARGV),
        commandClass: 'read',
        repository: null,
        counter: 0,
        issuedAt: NOW,
        holderPrivateKey: device.privateKey,
      }),
      'MALFORMED'
    );
  });
});

describe('canonical encoding', () => {
  it('pins the turn-token bytes and signature for a fixed seed (the vector the Go twin reads)', async () => {
    const seed = new Uint8Array(32).map((_, i) => i + 1);
    const priv = await importEd25519Seed(seed);
    const { PUBLIC_KEY_FOR_VECTOR } = await import('./vector.js');
    const token = await signTurnToken({
      orgId: ORG,
      authorityGeneration: GEN,
      hostKeyFingerprint: FP_A,
      commandDigest: await commandDigest(ARGV),
      holderKey: fromBase64(PUBLIC_KEY_FOR_VECTOR),
      issuedAt: NOW,
      nonce: new Uint8Array(16).fill(0xab),
      signerPrivateKey: priv,
      signerPublicKey: fromBase64(PUBLIC_KEY_FOR_VECTOR),
    });
    const { TURN_TOKEN_VECTOR } = await import('./vector.js');
    expect(token).toBe(TURN_TOKEN_VECTOR);
    await expect(
      verifyTurnToken(token, {
        orgId: ORG,
        authorityGeneration: GEN,
        hostKeyFingerprint: FP_A,
        commandDigest: await commandDigest(ARGV),
        holderKey: fromBase64(PUBLIC_KEY_FOR_VECTOR),
        signerKeys: [fromBase64(PUBLIC_KEY_FOR_VECTOR)],
        now: NOW,
      })
    ).resolves.toBeTruthy();
  });

  it('lists are stored sorted, so the input order does not change the bytes', async () => {
    const seed = new Uint8Array(32).map((_, i) => i + 1);
    const priv = await importEd25519Seed(seed);
    const { PUBLIC_KEY_FOR_VECTOR } = await import('./vector.js');
    const pub = fromBase64(PUBLIC_KEY_FOR_VECTOR);
    const mk = (fps: string[], classes: string[]) =>
      signAllowance({
        orgId: ORG,
        authorityGeneration: GEN,
        allowanceId: new Uint8Array(16).fill(1),
        hostKeyFingerprints: fps,
        repositories: ['b', 'a'],
        classes,
        holderKey: pub,
        issuedAt: NOW,
        expiresAt: NOW + 60,
        capPerMachine: 3,
        signerPrivateKey: priv,
        signerPublicKey: pub,
      });
    expect(await mk([FP_A, FP_B], ['read', 'change.safe'])).toBe(
      await mk([FP_B, FP_A], ['change.safe', 'read'])
    );
  });
});

/** A hand-built allowance body, signed as-is, so the verifier meets bytes signAllowance never writes. */
async function handSignedAllowance(lists: {
  fingerprints: string[];
  repositories: string[];
  classes: string[];
}) {
  const { WireWriter, packStrings } = await import('../../ssh-ca/wire.js');
  const { ed25519Sign } = await import('../../ssh-ca/keys.js');
  const { ALLOWANCE_DOMAIN } = await import('../index.js');
  const device = await generateEd25519KeyPair();
  const holder = await generateEd25519KeyPair();
  const body = new WireWriter()
    .string('rediacc-allowance-v1')
    .string(ORG)
    .uint64(BigInt(GEN))
    .bytes(device.publicKey)
    .bytes(new Uint8Array(16).fill(2))
    .bytes(packStrings(lists.fingerprints))
    .bytes(packStrings(lists.repositories))
    .bytes(packStrings(lists.classes))
    .bytes(holder.publicKey)
    .uint64(BigInt(NOW))
    .uint64(BigInt(NOW + 3600))
    .uint32(5)
    .finish();
  const domain = new TextEncoder().encode(ALLOWANCE_DOMAIN);
  const signed = new Uint8Array(domain.byteLength + body.byteLength);
  signed.set(domain, 0);
  signed.set(body, domain.byteLength);
  const allowance = JSON.stringify({
    v: 1,
    body: toBase64(body),
    signature: toBase64(await ed25519Sign(device.privateKey, signed)),
  });
  const digest = await commandDigest(ARGV);
  const holderSigned = await signHolderSignature({
    allowance,
    hostKeyFingerprint: FP_A,
    commandDigest: digest,
    commandClass: 'read',
    repository: null,
    counter: 1,
    issuedAt: NOW + 100,
    holderPrivateKey: holder.privateKey,
  }).then(
    (value) => ({ use: value as string | null, useError: null as unknown }),
    (error: unknown) => ({ use: null as string | null, useError: error })
  );
  const ctx = {
    orgId: ORG,
    authorityGeneration: GEN,
    hostKeyFingerprint: FP_A,
    commandDigest: digest,
    commandClass: 'read',
    repository: null,
    signerKeys: [device.publicKey],
    now: NOW + 110,
  };
  return { allowance, use: holderSigned.use, useError: holderSigned.useError, ctx };
}

describe('review a329824c', () => {
  it('a329824c.1: a signed allowance whose lists are out of order is refused as non-canonical', async () => {
    // The sorted control verifies, so the refusal below is about order alone.
    const sorted = await handSignedAllowance({
      fingerprints: [FP_A, FP_C],
      repositories: ['a', 'b'],
      classes: ['change.safe', 'read'],
    });
    expect(sorted.use).not.toBeNull();
    expect(
      (await verifyAllowanceUse(sorted.allowance, sorted.use as string, sorted.ctx)).counter
    ).toBe(1);
    for (const lists of [
      { fingerprints: [FP_C, FP_A], repositories: ['a', 'b'], classes: ['change.safe', 'read'] },
      { fingerprints: [FP_A, FP_C], repositories: ['b', 'a'], classes: ['change.safe', 'read'] },
      { fingerprints: [FP_A, FP_C], repositories: ['a', 'b'], classes: ['read', 'change.safe'] },
    ]) {
      const unsorted = await handSignedAllowance(lists);
      // The holder cannot even sign under it: signing decodes the allowance first, and the refusal is the order one, not a signing fault.
      expect(unsorted.use).toBeNull();
      expect(unsorted.useError).toBeInstanceOf(MachineProofError);
      expect((unsorted.useError as MachineProofError).code).toBe('MALFORMED');
      expect((unsorted.useError as MachineProofError).message).toMatch(/not sorted/);
      // `sorted.use` signs a different allowance: the verifier decodes the allowance first, so the refusal below is its order, before any holder-signature check.
      const refused = await verifyAllowanceUse(
        unsorted.allowance,
        sorted.use as string,
        unsorted.ctx
      ).then(
        () => null,
        (e: unknown) => e
      );
      expect(refused).toBeInstanceOf(MachineProofError);
      expect((refused as MachineProofError).code).toBe('MALFORMED');
      expect((refused as MachineProofError).message).toMatch(/not sorted/);
    }
  });

  it('a329824c.2: an irreversible sub-class is refused at signing and at verification', async () => {
    const device = await generateEd25519KeyPair();
    for (const cls of ['irreversible.delete', 'irreversible.grand-repo']) {
      await expectCode(
        signAllowance({
          orgId: ORG,
          authorityGeneration: GEN,
          hostKeyFingerprints: [FP_A],
          repositories: [],
          classes: ['read', cls],
          holderKey: device.publicKey,
          issuedAt: NOW,
          expiresAt: NOW + 60,
          capPerMachine: 1,
          signerPrivateKey: device.privateKey,
          signerPublicKey: device.publicKey,
        }),
        'MALFORMED'
      );
      const hand = await handSignedAllowance({
        fingerprints: [FP_A],
        repositories: [],
        classes: [cls, 'read'],
      });
      const ok = await handSignedAllowance({
        fingerprints: [FP_A],
        repositories: [],
        classes: ['read'],
      });
      // The holder cannot sign under it either: the allowance decodes first, so the signing refusal is the irreversible one.
      expect(hand.use).toBeNull();
      expect((hand.useError as MachineProofError).message).toMatch(/irreversible/);
      // `ok.use` signs a different allowance (the control above); the allowance decodes before any holder-signature check, so the refusal is the class.
      const refused = await verifyAllowanceUse(hand.allowance, ok.use as string, hand.ctx).then(
        () => null,
        (e: unknown) => e
      );
      expect(refused).toBeInstanceOf(MachineProofError);
      expect((refused as MachineProofError).code).toBe('MALFORMED');
      expect((refused as MachineProofError).message).toMatch(/irreversible/);
    }
    // A class that only shares the prefix letters is not irreversible.
    const near = await handSignedAllowance({
      fingerprints: [FP_A],
      repositories: [],
      classes: ['irreversibles', 'read'],
    });
    expect((await verifyAllowanceUse(near.allowance, near.use as string, near.ctx)).counter).toBe(
      1
    );
  });
});
