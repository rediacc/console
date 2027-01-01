/**
 * Config Storage Encryption Constants
 */

/** Default SDK time window in seconds (5 minutes) */
export const SDK_WINDOW_SECONDS = 300;

/** HKDF info strings — domain separation for different derivations */
export const HKDF_INFO = {
  SDK_DERIVE: 'rediacc-config-sdk-v1',
  WRAPPING_KEY: 'rediacc-config-wrapping-key-v1',
  FIELD_COMMITMENT: 'rediacc-config-fck-v1',
  /** The key that blinds commitment pointers (commitments.ts `derivePointerBlindingKey`). */
  POINTER_BLIND: 'rediacc-config-ptr-v1',
  RECOVERY_SLOT: 'rediacc-recovery-slot-v1',
  /** A machine secret's wrapping secret (slots.ts `deriveMachineSecretSlotSecret`, D46). */
  MACHINE_SECRET: 'rediacc-machine-secret-v1',
  /** The key a config's display name is sealed under (config-label.ts, PLAN-config-modes D4). */
  CONFIG_LABEL: 'rediacc-config-label-v1',
  /** The key that blinds a config name for the server's uniqueness index (config-label.ts). */
  CONFIG_NAME_BLIND: 'rediacc-config-name-blind-v1',
} as const;

/**
 * The ONE canonical passkey PRF evaluation salt.
 *
 * Every PRF ceremony (setup, unlock, member add/accept, rotation) must evaluate
 * the passkey with this exact salt, or it derives a different passkey_secret
 * and the wrapped CEK becomes garbage. v1 shipped with two divergent literals
 * ('rediacc-secret-v1' at setup vs 32 zero bytes at unlock/rotate), which is
 * exactly the failure this constant exists to make impossible.
 */
export const PRF_EVAL_SALT_VALUE = 'rediacc-prf-eval-v2';

/** UTF-8 bytes of {@link PRF_EVAL_SALT_VALUE}, as the WebAuthn prf.eval input wants. */
export function prfEvalSalt(): Uint8Array {
  return new TextEncoder().encode(PRF_EVAL_SALT_VALUE);
}

/**
 * The one envelope version every client reads and writes (PLAN-config-unlock-security Design E5):
 * the blob is sealed leaf by leaf under keys derived from the config's own content key
 * (leaf-keys.ts), which the envelope carries wrapped under the CEK (`wrappedConfigKey`,
 * `configKeyVersion`, `cekGeneration`). Every leaf AAD binds it to its config, version and pointer
 * (selective.ts `leafAad`). The server refuses any other version on push, and readers refuse any
 * other version on pull: clean break, no older envelope opens.
 */
export const ENVELOPE_VERSION = 5;

/** HMAC info */
export const HMAC_ALGORITHM = 'SHA-256';

/** Config envelope fields — stored in plaintext for server-side operations */
export const ENVELOPE_FIELDS = [
  'id',
  'version',
  'teamId',
  'orgId',
  'lastModified',
  'sdkEpoch',
] as const;

/** Re-export shared encryption constants */
export { ENCRYPTION_CONFIG } from '../encryption/constants.js';

/** A lower-case UUID, the whole string. */
export const LOWER_CASE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
