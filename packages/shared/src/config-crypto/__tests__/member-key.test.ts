/**
 * Member keys (PLAN-config-unlock-security Design C1): a member private key wrapped under each slot,
 * the CEK sealed to the member public key, and the verification code. Real Web Crypto only.
 */

import { describe, expect, it } from 'vitest';
import {
  exportAesKey,
  generateCek,
  generateMemberKeyPair,
  MemberKeySlotRefError,
  memberKeySlotRef,
  memberVerificationCode,
  openCekSeal,
  randomBytes,
  sealCekToMember,
  toBase64,
  unwrapMemberPrivateKey,
  wrapMemberPrivateKey,
} from '../index.js';

const STORE = 'store-1';
const ALICE = 'user-alice';
const BOB = 'user-bob';

const passkeyRef = memberKeySlotRef({ method: 'passkey', credentialId: 'cred-a' });
const recoveryRef = memberKeySlotRef({
  method: 'recovery',
  algorithm: 'HKDF-SHA256',
  salt: 'c2FsdA==',
});

function wrapCtx(slotRef: string, overrides: Partial<{ userId: string; generation: number }> = {}) {
  return { storeId: STORE, userId: ALICE, slotRef, generation: 1, ...overrides };
}

function sealCtx(userId: string, cekGeneration = 2) {
  return { storeId: STORE, userId, cekGeneration, memberKeyGeneration: 1 };
}

describe('memberKeySlotRef', () => {
  it('names a passkey slot by its credential and a recovery slot by its salt', () => {
    expect(passkeyRef).toBe('passkey:cred-a');
    expect(recoveryRef).toBe('recovery:c2FsdA==');
  });

  it('refuses a passkey slot that names no credential', () => {
    expect(() => memberKeySlotRef({ method: 'passkey' })).toThrow(MemberKeySlotRefError);
  });
});

describe('member key wraps', () => {
  it('a wrap opens with its own slot secret and context, and seals open with the key it yields', async () => {
    const pair = await generateMemberKeyPair();
    const slotSecret = randomBytes(32);
    const wrapped = await wrapMemberPrivateKey(pair.privateKey, slotSecret, wrapCtx(passkeyRef));
    const opened = await unwrapMemberPrivateKey(wrapped, slotSecret, wrapCtx(passkeyRef));
    expect(opened.extractable).toBe(false);
    expect(opened.usages).toEqual(['deriveBits']);

    const cek = await generateCek();
    const raw = await exportAesKey(cek);
    const sealed = await sealCekToMember(raw, pair.spki, sealCtx(ALICE));
    expect(toBase64(await openCekSeal(sealed, opened, sealCtx(ALICE)))).toBe(toBase64(raw));
  });

  it('an extractable unwrap re-wraps under another slot of the same member', async () => {
    const pair = await generateMemberKeyPair();
    const passkeySecret = randomBytes(32);
    const recoverySecret = randomBytes(32);
    const wrapped = await wrapMemberPrivateKey(pair.privateKey, passkeySecret, wrapCtx(passkeyRef));
    const opened = await unwrapMemberPrivateKey(wrapped, passkeySecret, wrapCtx(passkeyRef), true);
    const moved = await wrapMemberPrivateKey(opened, recoverySecret, wrapCtx(recoveryRef));
    const again = await unwrapMemberPrivateKey(moved, recoverySecret, wrapCtx(recoveryRef));
    const raw = await exportAesKey(await generateCek());
    const sealed = await sealCekToMember(raw, pair.spki, sealCtx(ALICE));
    expect(toBase64(await openCekSeal(sealed, again, sealCtx(ALICE)))).toBe(toBase64(raw));
  });

  it('a wrap moved to another slot, user or generation fails', async () => {
    const pair = await generateMemberKeyPair();
    const slotSecret = randomBytes(32);
    const wrapped = await wrapMemberPrivateKey(pair.privateKey, slotSecret, wrapCtx(passkeyRef));
    await expect(
      unwrapMemberPrivateKey(wrapped, slotSecret, wrapCtx(recoveryRef))
    ).rejects.toThrow();
    await expect(
      unwrapMemberPrivateKey(wrapped, slotSecret, wrapCtx(passkeyRef, { userId: BOB }))
    ).rejects.toThrow();
    await expect(
      unwrapMemberPrivateKey(wrapped, slotSecret, wrapCtx(passkeyRef, { generation: 2 }))
    ).rejects.toThrow();
    await expect(
      unwrapMemberPrivateKey(wrapped, randomBytes(32), wrapCtx(passkeyRef))
    ).rejects.toThrow();
  });
});

describe('CEK seals', () => {
  it('a seal opens only with the member private key it was sealed to', async () => {
    const alice = await generateMemberKeyPair();
    const bob = await generateMemberKeyPair();
    const raw = await exportAesKey(await generateCek());
    const sealed = await sealCekToMember(raw, alice.spki, sealCtx(ALICE));

    expect(toBase64(await openCekSeal(sealed, alice.privateKey, sealCtx(ALICE)))).toBe(
      toBase64(raw)
    );
    // Bob's private key cannot open Alice's seal, even under Alice's binding.
    await expect(openCekSeal(sealed, bob.privateKey, sealCtx(ALICE))).rejects.toThrow();
  });

  it('a malformed seal rejects instead of throwing before a promise exists', async () => {
    const alice = await generateMemberKeyPair();
    let pending: Promise<Uint8Array> | undefined;
    expect(() => {
      pending = openCekSeal('not json', alice.privateKey, sealCtx(ALICE));
    }).not.toThrow();
    await expect(pending).rejects.toThrow();
  });

  it('a seal presented for another member or generation fails', async () => {
    const alice = await generateMemberKeyPair();
    const raw = await exportAesKey(await generateCek());
    const sealed = await sealCekToMember(raw, alice.spki, sealCtx(ALICE, 2));
    await expect(openCekSeal(sealed, alice.privateKey, sealCtx(BOB, 2))).rejects.toThrow();
    await expect(openCekSeal(sealed, alice.privateKey, sealCtx(ALICE, 3))).rejects.toThrow();
  });
});

describe('memberVerificationCode', () => {
  // A fixed X25519 SPKI (RFC 7748 section 6.1, Alice's public key) so the vector never moves.
  const SPKI = 'MCowBQYDK2VuAyEAhSDwCYkwp1R0i33ctD73Wg2/Og0mOBr066SpjqqbTmo=';

  it('matches the fixed vector', async () => {
    expect(await memberVerificationCode(SPKI, ALICE, STORE)).toBe('KC9J-FNP2');
  });

  it('is two groups of four symbols and changes with the key, the user and the store', async () => {
    const code = await memberVerificationCode(SPKI, ALICE, STORE);
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    const other = await generateMemberKeyPair();
    expect(await memberVerificationCode(other.spki, ALICE, STORE)).not.toBe(code);
    expect(await memberVerificationCode(SPKI, BOB, STORE)).not.toBe(code);
    expect(await memberVerificationCode(SPKI, ALICE, 'store-2')).not.toBe(code);
  });
});
