/**
 * The repository proof key (PLAN-free-tier-org-binding FB10, rulings R18/R19).
 *
 * A paid org that takes over a repository bound to another org proves it holds the repository: the account server
 * issues a nonce and the CLI signs it with a key only a holder of the repository credential can derive. The key is an
 * Ed25519 keypair whose 32-byte seed is HKDF-SHA256 over the credential (the LUKS passphrase in the local config),
 * salted with the lineage GUID (the grand GUID, or the repository's own GUID for an original) under a fixed, versioned
 * info label. Forks share their parent's credential and lineage, so a whole lineage has one key. The public half rides
 * licence issuance and the account server pins it first-sight-wins on the binding; the credential never leaves the
 * machine and renet holds no key. The account server's verifier
 * (private/account/src/services/repository-binding.service.ts `verifyRepositoryProof`) rebuilds the same message from
 * {@link PROOF_MESSAGE_PREFIX}; both labels are pinned by tests on each side.
 */

import { createPrivateKey, createPublicKey, hkdfSync, type KeyObject, sign } from 'node:crypto';

/** The HKDF info label; a new version derives a new key. */
export const PROOF_KEY_INFO = 'rediacc/repo-proof-key/v1';
/** The first line of every signed proof message. */
export const PROOF_MESSAGE_PREFIX = 'rediacc/repo-proof/v1';

/** The PKCS#8 DER wrapping of a raw 32-byte Ed25519 seed. */
const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
/** The SPKI DER wrapping of a raw 32-byte Ed25519 public key; its length is the offset of the raw key. */
const SPKI_ED25519_PREFIX_LENGTH = 12;

export interface RepoProofKey {
  /** The raw 32-byte Ed25519 public key, base64. */
  publicKey: string;
  privateKey: KeyObject;
}

/** What a proof signs: the repository, its lineage and the server's nonce. */
export interface ProofInput {
  repositoryGuid: string;
  lineageGuid: string;
  nonce: string;
}

/** Derive the proof keypair of a lineage from the repository credential. */
export function deriveRepoProofKey(credential: string, lineageGuid: string): RepoProofKey {
  if (!credential) throw new Error('A repository proof key needs the repository credential');
  if (!lineageGuid) throw new Error('A repository proof key needs the lineage GUID');
  const seed = Buffer.from(
    hkdfSync('sha256', credential, lineageGuid.toLowerCase(), PROOF_KEY_INFO, 32)
  );
  const privateKey = createPrivateKey({
    key: Buffer.concat([PKCS8_ED25519_PREFIX, seed]),
    format: 'der',
    type: 'pkcs8',
  });
  const spki = createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
  return { publicKey: spki.subarray(SPKI_ED25519_PREFIX_LENGTH).toString('base64'), privateKey };
}

/** The bytes a proof signs: the prefix, the lineage GUID, the repository GUID and the nonce, one per line. */
export function proofMessage(input: ProofInput): Buffer {
  return Buffer.from(
    [
      PROOF_MESSAGE_PREFIX,
      input.lineageGuid.toLowerCase(),
      input.repositoryGuid.toLowerCase(),
      input.nonce,
    ].join('\n'),
    'utf8'
  );
}

/** Sign a server nonce with the lineage's proof key; answers the base64 Ed25519 signature. */
export function signProofNonce(credential: string, input: ProofInput): string {
  if (!input.nonce) throw new Error('A repository proof needs the server nonce');
  const { privateKey } = deriveRepoProofKey(credential, input.lineageGuid);
  return sign(null, proofMessage(input), privateKey).toString('base64');
}

/** The local repositories the CLI config holds, as `configService.listRepositories` answers them. */
export interface ProofRepoEntry {
  config: { repositoryGuid: string; grandGuid?: string; credential?: string };
}

/**
 * The proof public key of a repository the config holds, derived from its credential and lineage; undefined for a
 * repository the config does not hold or holds no credential for (issuance then sends no key).
 */
export function proofPublicKeyFor(
  repos: readonly ProofRepoEntry[],
  repositoryGuid: string
): string | undefined {
  const entry = repos.find((repo) => repo.config.repositoryGuid === repositoryGuid);
  if (!entry?.config.credential) return undefined;
  // An empty lineage counts as none: one such entry must not stop the issuance of all the others.
  const { grandGuid, repositoryGuid: own } = entry.config;
  const lineageGuid = grandGuid ? grandGuid : own;
  return deriveRepoProofKey(entry.config.credential, lineageGuid).publicKey;
}
