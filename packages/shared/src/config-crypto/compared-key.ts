/**
 * The two codes people compare when a vault key changes hands, and the only values a vault key is sealed to.
 *
 * A member's code belongs to their public key; the member reads it from their own screen, where it is made from their own
 * private key, and the person who shares the vault key types it. The vault code belongs to the vault key of one
 * generation; anyone who holds the vault reads it out, and the person who receives a sealed key types it before the key is
 * used. Both are 80 bits from a slow hash, 16 symbols of the pairing alphabet in four groups. Neither is secret: a code
 * opens nothing.
 *
 * {@link ComparedMemberKey} is what the sealing functions take. It is made by {@link compareMemberKey}, from a typed code,
 * or by {@link ownMemberKey}, from the caller's own private key; no other module can make one.
 */

import { fromBase64, toBase64 } from './aes.js';

const MEMBER_CODE_DOMAIN = 'rediacc-member-code-v2';
const VAULT_CODE_DOMAIN = 'rediacc-vault-code-v1';
/** 32 symbols, 5 bits each, without the letters that read like 0 and 1. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_BITS = 80;
const CODE_ITERATIONS = 600_000;
/** The SPKI header of an X25519 public key; its 32 bytes follow. */
const X25519_SPKI_PREFIX = 'MCowBQYDK2VuAyEA';
const X25519_KEY_BYTES = 32;

const encoder = new TextEncoder();

function buf(data: Uint8Array): ArrayBuffer {
  return data.slice().buffer as ArrayBuffer;
}

async function codeOf(secret: Uint8Array, scope: string[]): Promise<string> {
  const key = await crypto.subtle.importKey('raw', buf(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: buf(encoder.encode(scope.join('\0'))),
        iterations: CODE_ITERATIONS,
      },
      key,
      CODE_BITS
    )
  );
  let symbols = '';
  for (let bit = 0; bit < CODE_BITS; bit += 5) {
    const byte = bit >> 3;
    const window = (bits[byte] << 8) | (bits[byte + 1] ?? 0);
    symbols += ALPHABET[(window >> (11 - (bit & 7))) & 0x1f];
  }
  return (symbols.match(/.{4}/g) ?? []).join('-');
}

/** What a person typed, without the spaces, dashes and case they typed it with. */
function normalized(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Whether `typed` is the whole of `code`; an empty or partial answer never is. */
export function codeMatches(typed: string, code: string): boolean {
  const wanted = normalized(code);
  return wanted.length === CODE_BITS / 5 && normalized(typed) === wanted;
}

/** The code of a member's public key in one store. */
function memberKeyCode(spki: string, userId: string, storeId: string): Promise<string> {
  return codeOf(fromBase64(spki), [MEMBER_CODE_DOMAIN, userId, storeId]);
}

/** The code of a store's vault key at one generation: the same for everybody who holds it. */
export function vaultCode(
  cekRaw: Uint8Array,
  storeId: string,
  cekGeneration: number
): Promise<string> {
  return codeOf(cekRaw, [VAULT_CODE_DOMAIN, storeId, String(cekGeneration)]);
}

const MADE_HERE = Symbol('compared-member-key');

/** A member's public key that somebody compared, or the caller's own. */
export class ComparedMemberKey {
  readonly userId: string;
  readonly spki: string;
  /** Set by the constructor only, so a copy or an object made on the prototype is told apart. */
  readonly #made: boolean;

  constructor(made: typeof MADE_HERE, userId: string, spki: string) {
    if (made !== MADE_HERE) throw new TypeError('A member key is compared before it is used');
    this.userId = userId;
    this.spki = spki;
    this.#made = true;
    Object.freeze(this);
  }

  static isOne(value: unknown): value is ComparedMemberKey {
    return typeof value === 'object' && value !== null && #made in value && value.#made;
  }
}

/** The public key to seal to for `userId`; throws for anything that was not made here, or was made for somebody else. */
export function comparedSpki(key: ComparedMemberKey, userId: string): string {
  if (!ComparedMemberKey.isOne(key) || key.userId !== userId) {
    throw new TypeError('A vault key is sealed only to a compared key of the member it is for');
  }
  return key.spki;
}

/** The key as compared, or null when the typed code is not the code of this key, member and store. */
export async function compareMemberKey(
  member: { userId: string; spki: string },
  storeId: string,
  typedCode: string
): Promise<ComparedMemberKey | null> {
  const code = await memberKeyCode(member.spki, member.userId, storeId);
  return codeMatches(typedCode, code)
    ? new ComparedMemberKey(MADE_HERE, member.userId, member.spki)
    : null;
}

/**
 * The public key of `privateKey` itself, computed and never looked up: X25519 of the key with the curve's base point. A
 * non-extractable key serves.
 */
async function publicKeyOf(privateKey: CryptoKey): Promise<string> {
  const basePoint = new Uint8Array(X25519_KEY_BYTES);
  basePoint[0] = 9;
  const publicBytes = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'X25519',
        public: await crypto.subtle.importKey('raw', buf(basePoint), { name: 'X25519' }, false, []),
      },
      privateKey,
      X25519_KEY_BYTES * 8
    )
  );
  const prefix = fromBase64(X25519_SPKI_PREFIX);
  const spki = new Uint8Array(prefix.length + publicBytes.length);
  spki.set(prefix);
  spki.set(publicBytes, prefix.length);
  return toBase64(spki);
}

/**
 * The caller's own key, from the private key one of their unlock methods opened. That `userId` holds it is guaranteed by
 * that unlock: a wrapped private key opens only under the user id it was stored for (`unwrapMemberPrivateKey`).
 */
export async function ownMemberKey(
  privateKey: CryptoKey,
  userId: string
): Promise<ComparedMemberKey> {
  return new ComparedMemberKey(MADE_HERE, userId, await publicKeyOf(privateKey));
}

/** The code the holder of `privateKey` reads out. */
export async function ownMemberCode(
  privateKey: CryptoKey,
  userId: string,
  storeId: string
): Promise<string> {
  return memberKeyCode(await publicKeyOf(privateKey), userId, storeId);
}
