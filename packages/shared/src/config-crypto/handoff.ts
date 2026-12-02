/**
 * CEK Handoff — X25519 Key Distribution Between Members
 *
 * When an admin adds a team member, the CEK is encrypted with the
 * new member's X25519 public key. The server only relays opaque blobs.
 *
 * Uses the same X25519 + HKDF + AES-256-GCM pattern as the E2E module.
 */

import { fromBase64, randomBytes, toBase64 } from './aes.js';
import { ENCRYPTION_CONFIG } from './constants.js';
import { deriveExecChannelKeys, type ExecChannelKeys } from './exec-channel.js';
import type { CekHandoffBlob } from './types.js';

/** Extract ArrayBuffer from Uint8Array. */
function buf(data: Uint8Array): ArrayBuffer {
  if (data.byteOffset === 0 && data.byteLength === data.buffer.byteLength) {
    return data.buffer as ArrayBuffer;
  }
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

const HANDOFF_HKDF_INFO = 'rediacc-cek-handoff-v1';
/** The v2 info prefix: a bound blob derives its key from this prefix plus the binding, and seals the binding as AES-GCM additional data. */
const HANDOFF_V2_HKDF_INFO = 'rediacc-cek-handoff-v2';

/**
 * The v3 info prefix: a bound executor grant that opens a sealed exec channel (exec-channel.ts) and
 * carries no key at all (PLAN-config-unlock-security Design E4).
 */
const HANDOFF_V3_HKDF_INFO = 'rediacc-exec-channel-grant-v3';

/**
 * The plaintext a v3 grant seals: a fixed marker, never a key. Opening checks it, so a grant whose
 * sealed payload is anything else (a CEK) is refused rather than taken.
 */
const EXEC_CHANNEL_GRANT_MARKER = new TextEncoder().encode('rediacc exec channel grant v3');

/**
 * Handoff blob versions: v1 is unbound (member invites), v2 binds a context string (an unattended
 * window's executor session, which still needs the CEK), v3 binds it too, derives the session's
 * sealed exec channel from the same ECDH and seals no key: an executor holding a v3 grant gets the
 * keys of each request beside that request (scoped-keys.ts, run-slice.ts), never the CEK. v3 has
 * its own HKDF info, so a v3 blob relabelled v2 does not open.
 */
export const HANDOFF_UNBOUND_VERSION = 1;
export const HANDOFF_BOUND_VERSION = 2;
export const HANDOFF_CHANNEL_VERSION = 3;

/** Thrown when a blob's version disagrees with the binding the caller expects; `code` is stable. */
export class HandoffBindingError extends Error {
  constructor(
    message: string,
    readonly code: 'HANDOFF_UNBOUND_REFUSED' | 'HANDOFF_BOUND_UNEXPECTED' | 'HANDOFF_CARRIES_KEY'
  ) {
    super(message);
    this.name = 'HandoffBindingError';
  }
}

function hkdfInfo(binding: string | undefined, version?: number): Uint8Array {
  const prefix = version === HANDOFF_CHANNEL_VERSION ? HANDOFF_V3_HKDF_INFO : HANDOFF_V2_HKDF_INFO;
  const text = binding === undefined ? HANDOFF_HKDF_INFO : `${prefix}\0${binding}`;
  return new TextEncoder().encode(text);
}

function gcmParams(iv: Uint8Array, binding: string | undefined): AesGcmParams {
  return binding === undefined
    ? { name: 'AES-GCM', iv: buf(iv) }
    : { name: 'AES-GCM', iv: buf(iv), additionalData: buf(new TextEncoder().encode(binding)) };
}

async function requireX25519(): Promise<void> {
  try {
    await crypto.subtle.generateKey({ name: 'X25519' }, false, ['deriveBits']);
  } catch {
    throw new Error(
      'Your browser does not support X25519 encryption. ' +
        'Please update to Chrome 133+, Edge 133+, Firefox 130+, or Safari 17+.'
    );
  }
}

interface SealedHandoff {
  blob: CekHandoffBlob;
  sharedSecret: Uint8Array;
  salt: Uint8Array;
}

/** Seal `cekRaw` to `recipientPublicKey` as a blob of `version`; answers the ECDH secret beside it. */
async function sealHandoff(
  cekRaw: Uint8Array,
  recipientPublicKey: CryptoKey,
  binding: string | undefined,
  version: number
): Promise<SealedHandoff> {
  await requireX25519();
  // Generate ephemeral X25519 key pair
  const ephKeyPair = await crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']);

  // Export ephemeral public key
  const ephPublicSpki = new Uint8Array(await crypto.subtle.exportKey('spki', ephKeyPair.publicKey));

  // Derive shared secret via ECDH
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'X25519', public: recipientPublicKey },
      ephKeyPair.privateKey,
      256
    )
  );

  // Derive AES key from shared secret via HKDF
  const salt = randomBytes(ENCRYPTION_CONFIG.SALT_LENGTH);
  const hkdfKey = await crypto.subtle.importKey('raw', buf(sharedSecret), 'HKDF', false, [
    'deriveKey',
  ]);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: buf(salt),
      info: buf(hkdfInfo(binding, version)),
    },
    hkdfKey,
    { name: 'AES-GCM', length: ENCRYPTION_CONFIG.KEY_LENGTH_BITS },
    false,
    ['encrypt']
  );

  // Encrypt CEK with derived AES key
  const iv = randomBytes(ENCRYPTION_CONFIG.IV_LENGTH);
  const ct = await crypto.subtle.encrypt(gcmParams(iv, binding), aesKey, buf(cekRaw));

  return {
    blob: {
      v: version,
      eph: toBase64(ephPublicSpki),
      salt: toBase64(salt),
      iv: toBase64(iv),
      ct: toBase64(new Uint8Array(ct)),
    },
    sharedSecret,
    salt,
  };
}

/** Open a blob whose version the caller already checked; answers the ECDH secret beside the CEK. */
async function openHandoff(
  blob: CekHandoffBlob,
  recipientPrivateKey: CryptoKey,
  binding: string | undefined
): Promise<{ cek: Uint8Array; sharedSecret: Uint8Array; salt: Uint8Array }> {
  await requireX25519();
  // Import ephemeral public key
  const ephPublicKey = await crypto.subtle.importKey(
    'spki',
    buf(fromBase64(blob.eph)),
    { name: 'X25519' },
    false,
    []
  );

  // Derive shared secret via ECDH
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'X25519', public: ephPublicKey },
      recipientPrivateKey,
      256
    )
  );

  // Derive AES key from shared secret via HKDF
  const salt = fromBase64(blob.salt);
  const hkdfKey = await crypto.subtle.importKey('raw', buf(sharedSecret), 'HKDF', false, [
    'deriveKey',
  ]);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: buf(salt),
      info: buf(hkdfInfo(binding, blob.v)),
    },
    hkdfKey,
    { name: 'AES-GCM', length: ENCRYPTION_CONFIG.KEY_LENGTH_BITS },
    false,
    ['decrypt']
  );

  // Decrypt CEK
  const plaintext = await crypto.subtle.decrypt(
    gcmParams(fromBase64(blob.iv), binding),
    aesKey,
    buf(fromBase64(blob.ct))
  );

  return { cek: new Uint8Array(plaintext), sharedSecret, salt };
}

/**
 * Encrypt a CEK for a recipient using their X25519 public key.
 * Admin's browser calls this to distribute CEK to a new member.
 *
 * @param cekRaw - Raw CEK bytes (32 bytes)
 * @param recipientPublicKey - Recipient's X25519 public key (CryptoKey)
 * @param binding - Context the blob is bound to. Given, the blob is v2: the binding is part of the
 *   HKDF info and the AES-GCM additional data, so a blob opened under any other binding fails.
 *   Absent, the blob is the unbound v1 member invites use.
 * @returns Handoff blob (JSON-serializable, opaque to server)
 */
export async function cekHandoffEncrypt(
  cekRaw: Uint8Array,
  recipientPublicKey: CryptoKey,
  binding?: string
): Promise<CekHandoffBlob> {
  const version = binding === undefined ? HANDOFF_UNBOUND_VERSION : HANDOFF_BOUND_VERSION;
  const sealed = await sealHandoff(cekRaw, recipientPublicKey, binding, version);
  sealed.sharedSecret.fill(0);
  return sealed.blob;
}

/**
 * Decrypt a CEK handoff blob using the recipient's X25519 private key.
 * New member's browser calls this to receive the CEK.
 *
 * @param blob - The handoff blob from cekHandoffEncrypt
 * @param recipientPrivateKey - Recipient's X25519 private key (CryptoKey)
 * @param binding - The context the blob must be bound to. Given, only a v2 blob sealed under exactly
 *   this binding opens; a v1 blob is refused (HANDOFF_UNBOUND_REFUSED). Absent, only a v1 blob opens.
 * @returns Raw CEK bytes (32 bytes)
 */
export async function cekHandoffDecrypt(
  blob: CekHandoffBlob,
  recipientPrivateKey: CryptoKey,
  binding?: string
): Promise<Uint8Array> {
  if (binding !== undefined && blob.v !== HANDOFF_BOUND_VERSION) {
    throw new HandoffBindingError(
      `This key grant must be a bound v${HANDOFF_BOUND_VERSION} handoff blob; a v${blob.v} blob is refused.`,
      'HANDOFF_UNBOUND_REFUSED'
    );
  }
  if (binding === undefined && blob.v !== HANDOFF_UNBOUND_VERSION) {
    throw new HandoffBindingError(
      `A v${blob.v} handoff blob carries a binding this route does not check; only v${HANDOFF_UNBOUND_VERSION} is accepted here.`,
      'HANDOFF_BOUND_UNEXPECTED'
    );
  }
  const opened = await openHandoff(blob, recipientPrivateKey, binding);
  opened.sharedSecret.fill(0);
  return opened.cek;
}

/**
 * Open an executor session's sealed exec channel as a v3 grant: the blob seals only a fixed marker
 * under `binding`, and the session's channel keys derive from the same ECDH (exec-channel.ts
 * `deriveExecChannelKeys`). No key is sealed; the shared secret is zeroed before this returns, and
 * only the blob and the two non-extractable channel keys leave.
 */
export async function execChannelGrantEncrypt(
  recipientPublicKey: CryptoKey,
  binding: string
): Promise<{ blob: CekHandoffBlob; channel: ExecChannelKeys }> {
  const sealed = await sealHandoff(
    EXEC_CHANNEL_GRANT_MARKER,
    recipientPublicKey,
    binding,
    HANDOFF_CHANNEL_VERSION
  );
  try {
    const channel = await deriveExecChannelKeys(sealed.sharedSecret, sealed.salt, binding);
    return { blob: sealed.blob, channel };
  } finally {
    sealed.sharedSecret.fill(0);
  }
}

/**
 * Open a v3 executor grant: the session's sealed exec channel keys. Only a v3 blob opens here
 * (HANDOFF_UNBOUND_REFUSED otherwise), only under exactly `binding`, and only when it seals the
 * grant marker (HANDOFF_CARRIES_KEY for any other payload, a key included).
 */
export async function execChannelGrantDecrypt(
  blob: CekHandoffBlob,
  recipientPrivateKey: CryptoKey,
  binding: string
): Promise<ExecChannelKeys> {
  if (blob.v !== HANDOFF_CHANNEL_VERSION) {
    throw new HandoffBindingError(
      `A sealed-channel grant must be a v${HANDOFF_CHANNEL_VERSION} handoff blob; a v${blob.v} blob is refused.`,
      'HANDOFF_UNBOUND_REFUSED'
    );
  }
  const opened = await openHandoff(blob, recipientPrivateKey, binding);
  try {
    if (!sameBytes(opened.cek, EXEC_CHANNEL_GRANT_MARKER)) {
      throw new HandoffBindingError(
        'A sealed-channel grant seals no key; this one seals a payload other than the grant marker and is refused.',
        'HANDOFF_CARRIES_KEY'
      );
    }
    return await deriveExecChannelKeys(opened.sharedSecret, opened.salt, binding);
  } finally {
    opened.cek.fill(0);
    opened.sharedSecret.fill(0);
  }
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) diff |= (a[i] as number) ^ (b[i] as number);
  return diff === 0;
}

// ─── CLI relay handoff: key fingerprint and pairing code ─────────────────────
// The CLI mints an ephemeral X25519 key pair and sends only the SHA-256 of its SPKI to the account server. The portal page recomputes both values from the key in the link, so a swapped key fails the server's hash check and the pairing code the user types from the terminal.

/** 32 symbols, exactly 5 bits each (no modulo bias), without the letters that read like the digits zero and one. */
const PAIRING_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PAIRING_SYMBOLS = 12;
const PAIRING_GROUP = 4;

async function spkiDigest(spki: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', buf(spki)));
}

function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** base64url (no padding) of SHA-256(spki): always 43 characters. */
export async function handoffKeyHash(spki: Uint8Array): Promise<string> {
  return toBase64Url(await spkiDigest(spki));
}

/**
 * The first 60 bits of SHA-256(spki), 5 bits per symbol over
 * `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, formatted `XXXX-XXXX-XXXX`.
 */
export async function handoffPairingCode(spki: Uint8Array): Promise<string> {
  const digest = await spkiDigest(spki);
  let symbols = '';
  for (let i = 0; i < PAIRING_SYMBOLS; i++) {
    const bit = i * 5;
    const byte = bit >> 3;
    // Two bytes always cover the 5-bit window; digest has 32 bytes, so byte+1 exists.
    const window = (digest[byte] << 8) | digest[byte + 1];
    const value = (window >> (11 - (bit & 7))) & 0x1f;
    symbols += PAIRING_ALPHABET[value];
  }
  const groups: string[] = [];
  for (let i = 0; i < PAIRING_SYMBOLS; i += PAIRING_GROUP) {
    groups.push(symbols.slice(i, i + PAIRING_GROUP));
  }
  return groups.join('-');
}

/**
 * The verifier the account server stores for a relay poll secret S: base64url (no padding) of SHA-256 over
 * the 32 RAW bytes of S, not over the base64url text the CLI sends as `{pollSecret}`. 43 characters.
 * Mirrors `pollVerifierOf` in private/account/src/services/device-code.service.ts.
 */
export async function handoffPollVerifier(pollSecret: Uint8Array): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', buf(pollSecret))));
}
