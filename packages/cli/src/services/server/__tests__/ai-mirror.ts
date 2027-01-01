/** The signed AI catalog mirror the all-tier bundle tests build from, signed with the public, worthless test key. */

import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { WK_PUBLIC_DATA_ORIGIN } from '@rediacc/shared/config/well-known.generated';

export const AI = `${WK_PUBLIC_DATA_ORIGIN}/ai`;
export const sha = (text: string) => createHash('sha256').update(text).digest('hex');

const PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const seed = createHash('sha256').update('rediacc-test-ai-catalog-key').digest();
const priv = createPrivateKey({
  key: Buffer.concat([PKCS8_PREFIX, seed]),
  format: 'der',
  type: 'pkcs8',
});
export const pub = Buffer.from(createPublicKey(priv).export({ format: 'der', type: 'spki' }))
  .subarray(12)
  .toString('base64');
const signText = (text: string) => `${sign(null, Buffer.from(text), priv).toString('base64')}\n`;

export const GIB = 1024 ** 3;
export const TIERS = [
  { id: 'fx-4b', rank: 1, arch: 'fixture', bytes: 3 * GIB, body: 'weights-4b' },
  { id: 'fx-12b', rank: 2, arch: 'fixture', bytes: 8 * GIB, body: 'weights-12b' },
  { id: 'fx-27b', rank: 3, arch: 'fixture', bytes: 17 * GIB, body: 'weights-27b' },
  { id: 'fx-embed', rank: 4, arch: 'bert', bytes: GIB / 2, body: 'weights-embed' },
];

const entry = (t: (typeof TIERS)[number], spdx = 'apache-2.0') => ({
  id: t.id,
  family: 'fixture',
  rank: t.rank,
  params_total: 12,
  params_active: 12,
  arch: t.arch,
  files: [
    {
      quant: 'Q4_0',
      qat: true,
      repo: 'fixture/repo',
      revision: 'a'.repeat(40),
      path: `${t.id}-q4_0.gguf`,
      bytes: t.bytes,
      sha256: sha(t.body),
      file_type: 'gguf',
    },
  ],
  license: { spdx, link: 'https://example.invalid/l', file_sha256: sha('LICENSE') },
  ctx_max: 131072,
  kv: {
    block_count: 4,
    shared_kv_layers: 0,
    head_count_kv: [2, 2, 2, 2],
    key_length: 256,
    value_length: 256,
    key_length_swa: 256,
    value_length_swa: 256,
    sliding_window: 1024,
    swa_pattern: [1, 1, 1, 0],
  },
  overhead_mib: 1200,
  tool_calling: { template: true, first_step_pct: 90, sim_success_pct: 80 },
  llama_cpp_min_build: 'b13024',
  published_at: '2026-12-01T00:00:00Z',
});

/** What the data bucket serves under `ai/`: the signed pointer and manifest, and every object. */
export function mirror(tamper?: {
  object?: string;
  unsigned?: boolean;
  spdx?: string;
}): Record<string, string> {
  const manifest = JSON.stringify({
    schema: 1,
    seq: 7,
    alg: 'ed25519',
    created_at: '2026-12-06T00:00:00Z',
    models: TIERS.map((t) => entry(t, tamper?.spdx)),
  });
  const pointer = JSON.stringify({
    channel: 'stable',
    seq: 7,
    manifest_sha256: sha(manifest),
    published_at: '2026-12-06T00:00:00Z',
  });
  const served: Record<string, string> = {
    [`${AI}/channels/stable.json`]: pointer,
    [`${AI}/channels/stable.json.sig`]: tamper?.unsigned ? 'AAAA\n' : signText(pointer),
    [`${AI}/manifests/7.json`]: manifest,
    [`${AI}/manifests/7.json.sig`]: signText(manifest),
  };
  served['https://example.invalid/l'] = 'LICENSE';
  for (const tier of TIERS) {
    served[`${AI}/objects/${sha(tier.body)}`] = tamper?.object === tier.id ? 'tampered' : tier.body;
  }
  return served;
}
