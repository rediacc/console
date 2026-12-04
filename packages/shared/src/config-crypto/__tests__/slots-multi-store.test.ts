/**
 * One passkey, several stores (PLAN-config-modes D8, box I4).
 *
 * The PRF salt is one global constant, so one passkey assertion yields ONE slot secret for every
 * store the member holds a slot in. What separates the stores is the wrapping key,
 * deriveWrappingKey(slotSecret, serverSecret), where `serverSecret` is a column of each store. So
 * one PRF output and two server secrets give two different wrapping keys, and each opens only its
 * own store's CEK: "unlock all" needs one tap, and isolation still holds.
 */

import { describe, expect, it } from 'vitest';
import {
  deriveWrappingKey,
  exportAesKey,
  generateCek,
  generateServerSecret,
  PRF_EVAL_SALT_VALUE,
  prfEvalSalt,
  randomBytes,
  unwrapCekForSlot,
  wrapCekForSlot,
} from '../index.js';

async function rawKey(key: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.exportKey('raw', key));
}

async function store() {
  const cek = await generateCek();
  return { cek, cekBytes: await exportAesKey(cek), serverSecret: generateServerSecret() };
}

describe('one PRF output across stores', () => {
  it('the PRF salt is one constant, not a per-store value', () => {
    // The salt is pinned: a per-store salt would change this value or make the accessor take an argument, and an
    // already-wrapped CEK would stop opening, so the literal is the contract.
    expect(PRF_EVAL_SALT_VALUE).toBe('rediacc-prf-eval-v2');
    expect(prfEvalSalt.length).toBe(0);
    expect(prfEvalSalt()).toEqual(prfEvalSalt());
    expect(new TextDecoder().decode(prfEvalSalt())).toBe(PRF_EVAL_SALT_VALUE);
  });

  it('one PRF output with two server secrets gives two different wrapping keys', async () => {
    const prf = randomBytes(32);
    const a = await rawKey(await deriveWrappingKey(prf, generateServerSecret()));
    const b = await rawKey(await deriveWrappingKey(prf, generateServerSecret()));
    expect(a).not.toEqual(b);
  });

  it('one PRF output opens each store its own CEK', async () => {
    const prf = randomBytes(32);
    const [orgStore, teamStore] = [await store(), await store()];
    const orgWrap = await wrapCekForSlot(orgStore.cek, prf, orgStore.serverSecret);
    const teamWrap = await wrapCekForSlot(teamStore.cek, prf, teamStore.serverSecret);

    const openedOrg = await unwrapCekForSlot(orgWrap, prf, orgStore.serverSecret);
    const openedTeam = await unwrapCekForSlot(teamWrap, prf, teamStore.serverSecret);
    expect(await exportAesKey(openedOrg)).toEqual(orgStore.cekBytes);
    expect(await exportAesKey(openedTeam)).toEqual(teamStore.cekBytes);
    expect(orgStore.cekBytes).not.toEqual(teamStore.cekBytes);
  });

  it("a store's wrap does not open under another store's server secret", async () => {
    const prf = randomBytes(32);
    const [orgStore, teamStore] = [await store(), await store()];
    const teamWrap = await wrapCekForSlot(teamStore.cek, prf, teamStore.serverSecret);
    await expect(unwrapCekForSlot(teamWrap, prf, orgStore.serverSecret)).rejects.toThrow();
  });

  it("a store's wrap does not open under another passkey's PRF output", async () => {
    const teamStore = await store();
    const teamWrap = await wrapCekForSlot(teamStore.cek, randomBytes(32), teamStore.serverSecret);
    await expect(
      unwrapCekForSlot(teamWrap, randomBytes(32), teamStore.serverSecret)
    ).rejects.toThrow();
  });
});
