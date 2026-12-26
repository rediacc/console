/**
 * Per-command machine proofs (PLAN-machine-access-approvals MA1, rulings R2 and R3): the formats
 * renet's one verifier checks after SSH lets a connection in. Ed25519 through Web Crypto only, so
 * the browser, the CLI, Workers and Node sign and verify the same bytes; the Go twin is MA2's.
 *
 * Three formats:
 * - **Turn token**: the member's device key signs one command for one machine: the command digest,
 *   the machine's host key fingerprint, the session's console pass key (the holder), a lifetime of
 *   at most 2 minutes and a 16-byte nonce the machine burns.
 * - **Standing allowance**: a member's or admin's device key signs, once, the machines (host key
 *   fingerprints), repositories and command classes a holder key may use, an expiry and a cap per
 *   machine. The irreversible class is never allowed.
 * - **Holder signature**: the allowance's holder key signs each command: the allowance digest, one
 *   machine, the command digest, its class and repository, and a counter that only grows. The
 *   counter, the nonce and the cap are state, kept per machine by the caller (renet's proof store).
 *
 * Every proof binds the org and the authority generation (the `ssh_authorities` generation the
 * signer's certificate chains to), so a proof signed under a rotated-away authority fails.
 *
 * Canonical encoding: the body is SSH wire encoding (RFC 4251: uint32, uint64, length-prefixed
 * strings) in a fixed field order, lists sorted by code unit and unique. A verifier decodes the
 * body, re-encodes it and refuses any body whose bytes differ, so one proof has exactly one byte
 * form. The signature is Ed25519 over `<domain> || body`, with a domain string per format, so a
 * signature for one format never verifies as another.
 *
 * Envelope (JSON): `{ "v": 1, "body": base64(body), "signature": base64(64-byte signature) }`,
 * canonical base64 only. The signer's raw public key is inside the body; the caller passes the keys
 * it has already chained to the trusted authority through their certificates (`signerKeys`).
 *
 * Body field order (`string` = uint32 length + bytes, `bytes` likewise, `list` = a `bytes` field
 * holding packed `string`s):
 * - turn:      string "rediacc-turn-v1", string orgId, uint64 authorityGeneration, bytes signerKey(32),
 *              string hostKeyFingerprint, bytes commandDigest(32), bytes holderKey(32),
 *              uint64 issuedAt, uint64 expiresAt, bytes nonce(16)
 * - allowance: string "rediacc-allowance-v1", string orgId, uint64 authorityGeneration,
 *              bytes signerKey(32), bytes allowanceId(16), list hostKeyFingerprints,
 *              list repositories, list classes, bytes holderKey(32), uint64 issuedAt,
 *              uint64 expiresAt, uint32 capPerMachine
 * - holder:    string "rediacc-holder-v1", bytes allowanceDigest(32), string hostKeyFingerprint,
 *              bytes commandDigest(32), string commandClass, string repository ("" for none),
 *              uint64 counter, uint64 issuedAt, uint64 expiresAt
 * `allowanceDigest` is SHA-256 over the allowance's signed bytes (`<allowance domain> || body`).
 * Times are Unix seconds.
 */

export { type Allowance, type SignAllowanceInput, signAllowance } from './allowance.js';
export {
  type AllowanceContext,
  type AllowanceUse,
  type HolderSignature,
  type SignHolderSignatureInput,
  signHolderSignature,
  verifyAllowanceUse,
} from './holder.js';
export {
  ALLOWANCE_DOMAIN,
  ALLOWANCE_MAX_LIFETIME_SECONDS,
  CLOCK_SKEW_SECONDS,
  COMMAND_DIGEST_DOMAIN,
  commandDigest,
  HOLDER_SIGNATURE_DOMAIN,
  HOLDER_SIGNATURE_MAX_LIFETIME_SECONDS,
  IRREVERSIBLE_CLASS,
  isIrreversibleClass,
  MACHINE_PROOF_VERSION,
  MachineProofError,
  type MachineProofErrorCode,
  TURN_TOKEN_DOMAIN,
  TURN_TOKEN_MAX_LIFETIME_SECONDS,
} from './shared.js';
export {
  type SignTurnTokenInput,
  signTurnToken,
  type TurnToken,
  type TurnTokenContext,
  verifyTurnToken,
} from './turn.js';
