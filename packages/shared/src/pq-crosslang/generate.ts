/**
 * Cross-language ML-DSA-65 fixtures (PLAN-post-quantum S6, box PQ2): one signature per signing
 * purpose made by the JS signer, which renet's `pkg/license/pqsig/crosslang_test.go` verifies with
 * Go's `crypto/mldsa`. Three purposes sign the real artifact the TypeScript side produces (an
 * executor certificate, a curated advisory, an audit-spool batch header); the rest, the incident
 * report among them, sign a synthetic JSON payload naming the key id. Every fixture's message names the key id where the
 * wire contract puts it: the top-level `keyId` of a JSON payload, `key_id` of a spool header.
 *
 * `fixtures.json` is written by `PQ_CROSSLANG_WRITE=1 npx vitest run src/pq-crosslang` and
 * committed; the reverse direction, `go-signed.json`, is written by the Go test under the same
 * variable and verified here.
 */

import type { CuratedAdvisory } from '../advisory/schema.js';
import { advisoryMldsaSigningBytes } from '../advisory/sign.js';
import { toBase64 } from '../config-crypto/aes.js';
import { loadExecutorCertMldsaSigner } from '../config-crypto/executor-cert.js';
import {
  importMldsaSeed,
  MLDSA_CONTEXTS,
  type MldsaPurpose,
  mldsaSign,
} from '../config-crypto/mldsa65.js';
import { encodeHeader } from '../forensics/batch.js';
import type { CanonicalValue } from '../incident/canonical.js';
import { canonicalize } from '../incident/canonical.js';

/** One signed message. `message` and `signature` are base64; `context` is the FIPS 204 context. */
export interface PqCrosslangFixture {
  purpose: MldsaPurpose;
  context: string;
  /** How the message is read: `json` (a JSON object with top-level `keyId`), `spool-header` (`key_id`), or `prefixed-json` (an advisory: the `rediacc-advisory-v1` line, then canonical JSON with `keyId`). */
  shape: 'json' | 'spool-header' | 'prefixed-json';
  message: string;
  signature: string;
}

export interface PqCrosslangFile {
  algorithm: 'ML-DSA-65';
  /** Base64 32-byte seed, a test key only. */
  seed: string;
  /** Base64 raw 1952-byte public key. */
  publicKey: string;
  keyId: string;
  fixtures: PqCrosslangFixture[];
}

/** A fixed test seed, so the public key and key id are stable across regenerations. */
export const PQ_CROSSLANG_SEED = toBase64(Uint8Array.from({ length: 32 }, (_, i) => i + 1));

const encoder = new TextEncoder();

export const CROSSLANG_ADVISORY: CuratedAdvisory = {
  id: 'RDC-2026-0001',
  revision: 1,
  title: 'nginx resolver off-by-one',
  summary: 'A crafted DNS response can corrupt worker memory when a resolver is configured.',
  severity: 'high',
  cvss: '8.1',
  kev: false,
  broadcast: false,
  sourceIds: ['CVE-2021-23017'],
  components: ['nginx'],
  affected: [
    {
      component: 'nginx',
      package: { ecosystem: 'Debian:11', name: 'nginx' },
      ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '1.18.0-6.1' }] }],
    },
  ],
  probe: {
    version: 1,
    probes: [
      { id: 'pkg', component: 'nginx', kind: 'package-version', manager: 'dpkg', package: 'nginx' },
    ],
  },
  fixPrompt: 'Upgrade nginx to the fixed Debian build.',
  publishedAt: '2026-12-01T15:00:00Z',
  withdrawnAt: null,
};

/** The message each purpose signs, the key id placed where the wire contract puts it. */
async function messageFor(
  purpose: MldsaPurpose,
  keyId: string,
  publicKey: string
): Promise<{ shape: PqCrosslangFixture['shape']; bytes: Uint8Array }> {
  switch (purpose) {
    case 'executorCert': {
      const signer = await loadExecutorCertMldsaSigner(PQ_CROSSLANG_SEED, [
        { keyId: 'root-crosslang', region: 'eu', targets: ['company'], publicKeySpki: publicKey },
      ]);
      const cert = await signer.sign({
        companyId: 'c0123456789abcdef',
        region: 'eu',
        hosts: ['acme.example.com'],
        publicKeySpki: 'MCowBQYDK2VwAyEAAlzCViMicbNTXzLpKLsUyTAiqZV7av0ZQPecvvZH5mA=',
        issuedAt: 1_800_000_000_000,
        notAfter: 1_802_592_000_000,
      });
      return { shape: 'json', bytes: encoder.encode(cert.payload) };
    }
    case 'report':
      return {
        shape: 'json',
        bytes: encoder.encode(
          canonicalize({ stage: 'early-warning', incident: 'inc-1', keyId } as CanonicalValue)
        ),
      };
    case 'advisory':
      return {
        shape: 'prefixed-json',
        bytes: advisoryMldsaSigningBytes(CROSSLANG_ADVISORY, keyId),
      };
    case 'auditSpool':
      return {
        shape: 'spool-header',
        bytes: encodeHeader({
          schema: 1,
          machine_id: 'machine-1',
          seq: 0,
          prev_hash: 'genesis',
          cut_at: '2026-12-18T10:00:00Z',
          level: 'off',
          sections: [],
          key_id: keyId,
        }),
      };
    default:
      return {
        shape: 'json',
        bytes: encoder.encode(JSON.stringify({ purpose: MLDSA_CONTEXTS[purpose], v: 1, keyId })),
      };
  }
}

/** Signs one fixture per purpose with the fixed test seed. */
export async function buildPqCrosslangFixtures(): Promise<PqCrosslangFile> {
  const key = await importMldsaSeed(PQ_CROSSLANG_SEED);
  const fixtures: PqCrosslangFixture[] = [];
  for (const purpose of Object.keys(MLDSA_CONTEXTS) as MldsaPurpose[]) {
    const { shape, bytes } = await messageFor(purpose, key.keyId, key.publicKeyBase64);
    fixtures.push({
      purpose,
      context: MLDSA_CONTEXTS[purpose],
      shape,
      message: toBase64(bytes),
      signature: toBase64(await mldsaSign(purpose, key, bytes)),
    });
  }
  return {
    algorithm: 'ML-DSA-65',
    seed: PQ_CROSSLANG_SEED,
    publicKey: key.publicKeyBase64,
    keyId: key.keyId,
    fixtures,
  };
}
