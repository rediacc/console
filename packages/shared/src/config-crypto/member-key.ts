/**
 * Member keys: one X25519 key pair per member per store (PLAN-config-unlock-security Design C1).
 *
 * The public half (SPKI) is stored on the server in the clear. The private half never leaves the
 * member's client unwrapped: it is wrapped once under each of the member's own unlock slots and the
 * wraps are stored server-side beside the slots. The wrapping key is derived from the slot secret
 * alone (the passkey PRF output or the recovery-code secret), never from the store's server secret,
 * so a key change that rotates the server secret leaves every member able to open their member key
 * with any slot they still hold.
 *
 * A key change seals the new CEK to every current member's public key, bound to the store, the
 * member, the CEK generation and the member-key generation. The member opens the seal at the next
 * unlock with the private key one of their slots unwraps, and re-wraps their slots under the new CEK.
 *
 * A CEK is sealed only to a {@link ComparedMemberKey}: a key whose code a person compared, or the caller's own
 * (compared-key.ts).
 */

import { aesDecryptFromString, aesEncryptToString, fromBase64, toBase64 } from './aes.js';
import { type ComparedMemberKey, comparedSpki } from './compared-key.js';
import { cekHandoffDecrypt, cekHandoffEncrypt } from './handoff.js';
import type { SlotKdfParams } from './slots.js';
import type { CekHandoffBlob } from './types.js';

/** HKDF info of the key that wraps a member private key under one slot secret. */
export const MEMBER_KEY_WRAP_INFO = 'rediacc-member-key-wrap-v1';
const MEMBER_KEY_WRAP_SALT = 'rediacc-member-key-salt-v1';
/** Domain prefix of the AES-GCM additional data of a member-key wrap. */
const MEMBER_KEY_WRAP_AAD = 'rediacc-member-key-wrap-aad-v1';
/** Domain prefix of the binding a CEK seal is sealed under (handoff v2). */
export const CEK_SEAL_BINDING = 'rediacc-cek-seal-v1';

function buf(data: Uint8Array): ArrayBuffer {
  if (data.byteOffset === 0 && data.byteLength === data.buffer.byteLength) {
    return data.buffer as ArrayBuffer;
  }
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

const encoder = new TextEncoder();

/** A freshly generated member key pair: the SPKI the server stores, the private key the slots wrap. */
export interface MemberKeyPair {
  /** Base64 SPKI of the X25519 public key, as `member_keys.spki` stores it. */
  spki: string;
  /** Extractable once, so it can be wrapped under each slot; drop the reference after wrapping. */
  privateKey: CryptoKey;
}

/** What a member-key wrap is bound to (the AES-GCM additional data). */
export interface MemberKeyWrapContext {
  storeId: string;
  userId: string;
  /** The slot the wrap belongs to: {@link memberKeySlotRef} of its kdfParams. */
  slotRef: string;
  /** The member-key generation: bumped each time the member replaces their key pair. */
  generation: number;
}

/** What a CEK seal is bound to (the handoff v2 binding). */
export interface CekSealContext {
  storeId: string;
  /** The member the seal is for. */
  userId: string;
  /** The store CEK generation the sealed key belongs to. */
  cekGeneration: number;
  /** The member-key generation of the public key it was sealed to. */
  memberKeyGeneration: number;
}

/** Thrown for a slot whose kdfParams cannot name it (a passkey slot without a credential id). */
export class MemberKeySlotRefError extends Error {
  constructor() {
    super('A member key is wrapped only under a passkey slot that names its credential');
    this.name = 'MemberKeySlotRefError';
  }
}

/**
 * The stable name of one slot, known to the client before the slot is written: `passkey:<credential
 * id>` or `recovery:<salt>`. A slot replaced with another credential or code gets another name, so
 * a wrap left behind by the old slot never opens under the new one.
 */
export function memberKeySlotRef(kdfParams: SlotKdfParams): string {
  if (kdfParams.method === 'passkey') {
    if (!kdfParams.credentialId) throw new MemberKeySlotRefError();
    return `passkey:${kdfParams.credentialId}`;
  }
  return `recovery:${kdfParams.salt}`;
}

/** Generate a member key pair. */
export async function generateMemberKeyPair(): Promise<MemberKeyPair> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  return { spki: toBase64(spki), privateKey: pair.privateKey };
}

/** Import a stored member public key for sealing. */
export function importMemberPublicKey(spki: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('spki', buf(fromBase64(spki)), { name: 'X25519' }, false, []);
}

/** The AES-GCM key that wraps a member private key under one slot secret (non-extractable). */
async function memberKeyWrappingKey(slotSecret: Uint8Array): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey('raw', buf(slotSecret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: buf(encoder.encode(MEMBER_KEY_WRAP_SALT)),
      info: buf(encoder.encode(MEMBER_KEY_WRAP_INFO)),
    },
    ikm,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/** The additional data of a member-key wrap: domain, store, user, slot and generation, NUL-separated. */
export function memberKeyWrapAad(ctx: MemberKeyWrapContext): Uint8Array {
  return encoder.encode(
    [MEMBER_KEY_WRAP_AAD, ctx.storeId, ctx.userId, ctx.slotRef, String(ctx.generation)].join('\0')
  );
}

/** Wrap a member private key under one slot secret: base64(iv + ciphertext of the PKCS#8 bytes). */
export async function wrapMemberPrivateKey(
  privateKey: CryptoKey,
  slotSecret: Uint8Array,
  ctx: MemberKeyWrapContext
): Promise<string> {
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', privateKey));
  try {
    return await aesEncryptToString(
      await memberKeyWrappingKey(slotSecret),
      pkcs8,
      memberKeyWrapAad(ctx)
    );
  } finally {
    pkcs8.fill(0);
  }
}

/**
 * Open a member-key wrap with the slot secret it was made under. The private key comes back
 * non-extractable, usable only for `deriveBits` (opening seals), unless `extractable` is set by a
 * caller that wraps it under another slot of the same member next (a new recovery code). A wrap
 * presented under another store, user, slot or generation fails the AES-GCM check.
 */
export async function unwrapMemberPrivateKey(
  wrapped: string,
  slotSecret: Uint8Array,
  ctx: MemberKeyWrapContext,
  extractable = false
): Promise<CryptoKey> {
  const pkcs8 = await aesDecryptFromString(
    await memberKeyWrappingKey(slotSecret),
    wrapped,
    memberKeyWrapAad(ctx)
  );
  try {
    return await crypto.subtle.importKey('pkcs8', buf(pkcs8), { name: 'X25519' }, extractable, [
      'deriveBits',
    ]);
  } finally {
    pkcs8.fill(0);
  }
}

/** The binding string of a CEK seal. */
export function cekSealBinding(ctx: CekSealContext): string {
  return [
    CEK_SEAL_BINDING,
    ctx.storeId,
    ctx.userId,
    String(ctx.cekGeneration),
    String(ctx.memberKeyGeneration),
  ].join('\0');
}

/**
 * Seal CEK bytes to a member's compared key (handoff v2, bound to {@link cekSealBinding}). Returns
 * the JSON-serialized blob `cek_seals.sealed_cek` stores.
 */
export async function sealCekToMember(
  cekRaw: Uint8Array,
  member: ComparedMemberKey,
  ctx: CekSealContext
): Promise<string> {
  const blob = await cekHandoffEncrypt(
    cekRaw,
    await importMemberPublicKey(comparedSpki(member, ctx.userId)),
    cekSealBinding(ctx)
  );
  return JSON.stringify(blob);
}

/**
 * Open a CEK seal with the member's private key. Returns the raw CEK bytes for the caller to import
 * (the session custodian imports them non-extractable) and zero. A seal made for another member,
 * store or generation fails.
 */
export function openCekSeal(
  sealed: string,
  memberPrivateKey: CryptoKey,
  ctx: CekSealContext
): Promise<Uint8Array> {
  // A malformed seal rejects instead of throwing before a promise exists.
  let blob: CekHandoffBlob;
  try {
    blob = JSON.parse(sealed) as CekHandoffBlob;
  } catch (error) {
    return Promise.reject(error);
  }
  return cekHandoffDecrypt(blob, memberPrivateKey, cekSealBinding(ctx));
}
