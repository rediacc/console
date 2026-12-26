/**
 * The repository proof key (PLAN-free-tier-org-binding FB10, rulings R18/R19): an Ed25519 keypair derived from the
 * repository credential and its lineage GUID, whose public half rides licence issuance and whose private half signs a
 * server nonce when a paid org later proves possession. The credential never leaves the machine.
 */

import { createPublicKey, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  deriveRepoProofKey,
  PROOF_KEY_INFO,
  PROOF_MESSAGE_PREFIX,
  proofMessage,
  proofPublicKeyFor,
  signProofNonce,
} from '../repo-proof-key.js';

const LINEAGE = '11111111-1111-4111-8111-111111111111';
const FORK = '22222222-2222-4222-8222-222222222222';
const OTHER_LINEAGE = '33333333-3333-4333-8333-333333333333';
const NONCE = 'server-nonce-0123456789abcdef';

const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

function verifies(
  publicKey: string,
  input: { repositoryGuid: string; lineageGuid: string; nonce: string },
  signature: string
): boolean {
  const key = createPublicKey({
    key: Buffer.concat([SPKI_PREFIX, Buffer.from(publicKey, 'base64')]),
    format: 'der',
    type: 'spki',
  });
  return verify(null, proofMessage(input), key, Buffer.from(signature, 'base64'));
}

describe('deriveRepoProofKey', () => {
  it('pins the versioned labels the account server verifies against', () => {
    expect(PROOF_KEY_INFO).toBe('rediacc/repo-proof-key/v1');
    expect(PROOF_MESSAGE_PREFIX).toBe('rediacc/repo-proof/v1');
    expect(
      proofMessage({ repositoryGuid: FORK, lineageGuid: LINEAGE, nonce: NONCE }).toString('utf8')
    ).toBe(`rediacc/repo-proof/v1\n${LINEAGE}\n${FORK}\n${NONCE}`);
  });

  it('is deterministic: the same credential and lineage give the same 32-byte public key', () => {
    const a = deriveRepoProofKey('luks-passphrase', LINEAGE);
    const b = deriveRepoProofKey('luks-passphrase', LINEAGE);
    expect(a.publicKey).toBe(b.publicKey);
    expect(Buffer.from(a.publicKey, 'base64')).toHaveLength(32);
  });

  it('differs per credential and per lineage', () => {
    const base = deriveRepoProofKey('luks-passphrase', LINEAGE).publicKey;
    expect(deriveRepoProofKey('other-passphrase', LINEAGE).publicKey).not.toBe(base);
    expect(deriveRepoProofKey('luks-passphrase', OTHER_LINEAGE).publicKey).not.toBe(base);
  });

  it('refuses an empty credential or lineage', () => {
    expect(() => deriveRepoProofKey('', LINEAGE)).toThrow();
    expect(() => deriveRepoProofKey('luks-passphrase', '')).toThrow();
  });
});

describe('signProofNonce', () => {
  it('signs the nonce so the derived public key verifies it, and nothing else', () => {
    const { publicKey } = deriveRepoProofKey('luks-passphrase', LINEAGE);
    const input = { repositoryGuid: FORK, lineageGuid: LINEAGE, nonce: NONCE };
    const signature = signProofNonce('luks-passphrase', input);
    expect(verifies(publicKey, input, signature)).toBe(true);
    expect(verifies(publicKey, { ...input, nonce: 'another-nonce' }, signature)).toBe(false);
    expect(verifies(publicKey, { ...input, repositoryGuid: LINEAGE }, signature)).toBe(false);
    expect(verifies(publicKey, { ...input, lineageGuid: OTHER_LINEAGE }, signature)).toBe(false);
    const wrongKey = deriveRepoProofKey('other-passphrase', LINEAGE).publicKey;
    expect(verifies(wrongKey, input, signature)).toBe(false);
  });

  it('refuses an empty nonce', () => {
    expect(() =>
      signProofNonce('luks-passphrase', { repositoryGuid: FORK, lineageGuid: LINEAGE, nonce: '' })
    ).toThrow();
  });
});

describe('proofPublicKeyFor', () => {
  const repos = [
    { name: 'app', config: { repositoryGuid: LINEAGE, credential: 'luks-passphrase' } },
    {
      name: 'app:fork',
      config: { repositoryGuid: FORK, grandGuid: LINEAGE, credential: 'luks-passphrase' },
    },
    { name: 'bare', config: { repositoryGuid: OTHER_LINEAGE } },
  ];

  it('derives an original from its own GUID and a fork from its grand GUID, so a fork shares the key', () => {
    const original = proofPublicKeyFor(repos, LINEAGE);
    expect(original).toBe(deriveRepoProofKey('luks-passphrase', LINEAGE).publicKey);
    expect(proofPublicKeyFor(repos, FORK)).toBe(original);
  });

  it('takes an empty grand GUID as none, so one such entry does not stop a batch', () => {
    const entry = { repositoryGuid: LINEAGE, credential: 'luks-passphrase' };
    expect(proofPublicKeyFor([{ config: { ...entry, grandGuid: '' } }], LINEAGE)).toBe(
      proofPublicKeyFor([{ config: entry }], LINEAGE)
    );
  });

  it('answers undefined for an unknown repository or one with no credential', () => {
    expect(proofPublicKeyFor(repos, '44444444-4444-4444-8444-444444444444')).toBeUndefined();
    expect(proofPublicKeyFor(repos, OTHER_LINEAGE)).toBeUndefined();
  });
});
