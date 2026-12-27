/**
 * Config Storage Encryption Types
 */

import type { FieldCommitments } from './commitments.js';

/**
 * Plaintext envelope — server can read these fields without decryption.
 *
 * Every client reads and writes v5 only (selective.ts): the blob is sealed leaf by leaf under keys
 * derived from a per-config content key wrapped under the CEK (config-key.ts, leaf-keys.ts), each
 * leaf AAD binding `(storeId, configId, teamId, version, sdkEpoch, configKeyVersion, commitments,
 * pointer)`. The server refuses any push but v5.
 *
 * Per-field commitment HMACs let the server enforce the "knowledge-gates-capability" precondition
 * on sensitive-field mutations without ever seeing plaintext. The HMAC key (FCK) is derived
 * client-side from the content key via HKDF; the server cannot derive it.
 *
 * Server-stored envelope is the source of truth for the current commitment
 * state. On push, the client may submit a `precondition.expectedCommitments`
 * block that the server compares hex-string-for-hex-string against the
 * previously-stored envelope's `commitments.fields`.
 */
export interface ConfigEnvelope {
  envelopeVersion: 5;
  id: string;
  version: number;
  teamId?: string;
  orgId?: string;
  lastModified?: string;
  sdkEpoch: number;
  /**
   * The config's content key wrapped under the CEK (config-key.ts), bound to (storeId, configId,
   * teamId, configKeyVersion, cekGeneration).
   */
  wrappedConfigKey?: string;
  /** The content key's version; part of the wrap AAD and of every leaf AAD. */
  configKeyVersion?: number;
  /** The CEK generation the content key is wrapped under. */
  cekGeneration?: number;
  /**
   * Per-field commitment HMACs. The server rejects any push that is not v5 with HTTP 400
   * `unsupported_envelope_version`.
   */
  commitments: FieldCommitments;
}

/**
 * What a reader expects a pulled blob to be sealed for, taken from its OWN pointer (the CLI's
 * `remote`, the portal's store and config choice, the executor's grant), never from the pull
 * response: every leaf AAD is rebuilt from it, so a blob the server serves for another store,
 * config or team does not open.
 */
export interface ConfigBinding {
  storeId: string;
  configId: string;
  /** The config's team, or null/absent for the org-level config. */
  teamId?: string | null;
}

/**
 * The encrypted half of a config: the whole synced document (every key except the device-local
 * pointers, `DEVICE_LOCAL_POINTERS` in config-schema/sensitivity.ts) in the v2 wire encoding, where
 * `resources.*` and `credentials.*` ride one level up. The named fields are the ones callers read
 * today; the index signature is the rest (`state`, keys a newer CLI added), all carried.
 *
 * Committed leaves (account.userEmail, defaults.universalUser, infra.*, the org secrets, archived
 * repo credentials) must travel: a committed-but-not-carried field is dropped by the first pull,
 * and the re-push then commits fewer pointers than the server stored, which anti-downgrade rejects.
 */
export interface ConfigSensitiveData {
  [section: string]: unknown;
  account?: Record<string, unknown>;
  defaults?: Record<string, unknown>;
  infra?: Record<string, unknown>;
  machines?: Record<string, unknown>;
  repositories?: Record<string, unknown>;
  datastores?: Record<string, unknown>;
  clusters?: Record<string, unknown>;
  backupStrategies?: Record<string, unknown>;
  /** Archived repositories (an ARRAY, unlike the record families). */
  deletedRepositories?: unknown[];
  ssh?: Record<string, unknown>;
  cloudProviders?: Record<string, unknown>;
  cfDnsApiToken?: unknown;
  /** The delete keys of the customer's own backup stores, one leaf per store. */
  backupStores?: Record<string, unknown>;
  /**
   * The authorization rules the executor enforces. Typed `unknown` on purpose: config-crypto is a
   * generic crypto library and must not learn the shape of a Rediacc policy document.
   */
  policy?: unknown;
  /** Runtime state: repo network IDs, heads, the network-ID counter (T17: synced). */
  state?: Record<string, unknown>;
}

/** Result of selective encryption: plaintext envelope + encrypted blob */
export interface EncryptedConfigPayload {
  envelope: ConfigEnvelope;
  /** The v5 leaf blob: JSON `{ v: 5, manifest, leaves }` (selective.ts). */
  encryptedBlob: string;
  /**
   * The server still answers a pull with this field (always null for a v5 blob); no reader consults
   * it: every leaf's GCM tag under its AAD authenticates the leaf and its binding.
   */
  hmac?: string | null;
}

/** Full config (envelope + sensitive data merged) */
export type FullConfig = ConfigEnvelope & ConfigSensitiveData;

/** Result of AES-256-GCM encryption: IV + ciphertext (includes auth tag) */
export interface AesEncryptResult {
  iv: Uint8Array;
  ct: Uint8Array;
}

/** Serialized encrypted data: base64(iv + ct) */
export type EncryptedString = string;

/** CEK handoff blob for X25519-based member key distribution */
export interface CekHandoffBlob {
  v: number; // protocol version
  eph: string; // base64 ephemeral X25519 public key
  salt: string; // base64 HKDF salt
  iv: string; // base64 AES-GCM IV
  ct: string; // base64 AES-GCM ciphertext (encrypted CEK)
}
