/**
 * A non-extractable CEK with its companions derives exactly what the extractable CEK of the same
 * bytes derives (PLAN-config-unlock-security G1), and a non-extractable CEK without companions
 * refuses every byte derivation with a named error instead of a bare WebCrypto failure.
 */
import { describe, expect, it } from 'vitest';
import { aesDecryptFromString, aesEncryptToString, importAesKey } from '../aes.js';
import { cekWrap, deriveWrappingKey } from '../cek.js';
import {
  attachCekCompanions,
  CekCompanionsMissingError,
  cekCompanions,
  importNonExtractableCek,
} from '../cek-companions.js';
import {
  blindPointer,
  commitField,
  deriveFieldCommitmentKey,
  derivePointerBlindingKey,
} from '../commitments.js';
import { hmacCompute, hmacVerify } from '../hmac.js';
import { decryptPolicyRecord, encryptPolicyRecord } from '../policy-record.js';

const RAW = new Uint8Array(32).map((_, i) => i * 7 + 3);
const binding = { storeId: 's', configId: 'c', teamId: 't', version: 1, cekGeneration: 0 };

async function pair() {
  const extractable = await importAesKey(RAW.slice());
  const sealed = await importNonExtractableCek(RAW.slice());
  return { extractable, sealed };
}

describe('non-extractable CEK companions', () => {
  it('imports a non-extractable AES key whose companions are non-extractable too', async () => {
    const { sealed } = await pair();
    expect(sealed.extractable).toBe(false);
    const companions = cekCompanions(sealed);
    expect(companions?.ikm.extractable).toBe(false);
    expect(companions?.mac.extractable).toBe(false);
    await expect(crypto.subtle.exportKey('raw', sealed)).rejects.toThrow();
  });

  it('computes the same HMAC tag as the extractable twin', async () => {
    const { extractable, sealed } = await pair();
    const tag = await hmacCompute('blob', extractable);
    expect(await hmacCompute('blob', sealed)).toBe(tag);
    expect(await hmacVerify('blob', sealed, tag)).toBe(true);
  });

  it('derives the same pointer-blinding and field-commitment keys', async () => {
    const { extractable, sealed } = await pair();
    const [b1, b2] = await Promise.all([
      derivePointerBlindingKey(extractable, 'cfg'),
      derivePointerBlindingKey(sealed, 'cfg'),
    ]);
    expect(await blindPointer(b2, '/a/b')).toBe(await blindPointer(b1, '/a/b'));
    const salt = btoa('salt-salt-salt-1');
    const [f1, f2] = await Promise.all([
      deriveFieldCommitmentKey(extractable, salt),
      deriveFieldCommitmentKey(sealed, salt),
    ]);
    expect(await commitField(f2, '/x', 'v')).toEqual(await commitField(f1, '/x', 'v'));
  });

  it('seals a policy record the extractable twin opens, and the reverse', async () => {
    const { extractable, sealed } = await pair();
    const pointer = { storeId: 's', configId: 'c', teamId: 't' };
    const a = await encryptPolicyRecord({ p: 1 }, sealed, binding);
    await expect(decryptPolicyRecord(a, extractable, pointer)).resolves.toEqual({ p: 1 });
    const b = await encryptPolicyRecord({ p: 2 }, extractable, binding);
    await expect(decryptPolicyRecord(b, sealed, pointer)).resolves.toEqual({ p: 2 });
  });

  it('wraps through the custodian companion, and refuses without one', async () => {
    const { sealed } = await pair();
    const wrappingKey = await deriveWrappingKey(new Uint8Array(32).fill(1), new Uint8Array(32));
    await expect(cekWrap(sealed, wrappingKey)).rejects.toBeInstanceOf(CekCompanionsMissingError);
    const companions = cekCompanions(sealed);
    if (!companions) throw new Error('no companions');
    attachCekCompanions(sealed, {
      ...companions,
      wrap: (key) => aesEncryptToString(key, RAW.slice()),
    });
    const wrapped = await cekWrap(sealed, wrappingKey);
    expect(await aesDecryptFromString(wrappingKey, wrapped)).toEqual(RAW);
  });

  it('control: a non-extractable key with no companions refuses each derivation by name', async () => {
    const bare = await crypto.subtle.importKey('raw', RAW.slice(), 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
    await expect(hmacCompute('blob', bare)).rejects.toBeInstanceOf(CekCompanionsMissingError);
    await expect(derivePointerBlindingKey(bare, 'cfg')).rejects.toBeInstanceOf(
      CekCompanionsMissingError
    );
    await expect(encryptPolicyRecord({}, bare, binding)).rejects.toBeInstanceOf(
      CekCompanionsMissingError
    );
  });
});
