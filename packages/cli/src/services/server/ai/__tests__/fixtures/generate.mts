/**
 * Regenerates the catalog fixtures, signed by TEST keys whose seeds are derived from fixed labels. These keys
 * are public and worthless: the real catalog key is minted offline by the operator (OP9) and never appears here.
 * Run: npx tsx generate.mts   (from this directory). Ed25519 is deterministic, so a rerun changes nothing.
 */
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
// Biome reformats committed JSON, which would break a signature over the bytes, so the bytes are signed in biome's own form.
const biomeJson = (value: unknown): Buffer =>
  execFileSync('npx', ['biome', 'format', '--stdin-file-path=fixture.json'], {
    input: `${JSON.stringify(value)}\n`,
    cwd: join(dirname(fileURLToPath(import.meta.url)), '../../../../../..'),
  });
const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

function keyFrom(label: string) {
  const seed = createHash('sha256').update(label).digest();
  const priv = createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, seed]), format: 'der', type: 'pkcs8' });
  const spki = createPublicKey(priv).export({ format: 'der', type: 'spki' });
  return { priv, publicKey: Buffer.from(spki).subarray(12).toString('base64') };
}
const sig = (priv: ReturnType<typeof keyFrom>['priv'], data: Buffer) =>
  `${sign(null, data, priv).toString('base64')}\n`;

const catalogKey = keyFrom('rediacc-test-ai-catalog-key');
const detectorKey = keyFrom('rediacc-test-detector-model-key');

const weights = [Buffer.from('fixture-weights-12b-qat-q4_0'), Buffer.from('fixture-embedding-model')];
const entry = (id: string, rank: number, w: Buffer, path: string) => ({
  id,
  family: 'fixture',
  rank,
  params_total: 12,
  params_active: 12,
  arch: 'fixture',
  files: [
    {
      quant: 'Q4_0',
      qat: true,
      repo: 'fixture/repo',
      revision: 'a'.repeat(40),
      path,
      bytes: w.length,
      sha256: sha256(w),
      file_type: 'gguf',
    },
  ],
  license: { spdx: 'apache-2.0', link: 'https://example.invalid/license', file_sha256: sha256(Buffer.from('LICENSE')) },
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

const manifest = biomeJson(
    {
      schema: 1,
      seq: 7,
      alg: 'ed25519',
      created_at: '2026-12-06T00:00:00Z',
      models: [entry('fixture-12b', 1, weights[0], 'fixture-12b-q4_0.gguf'), entry('fixture-embed', 2, weights[1], 'fixture-embed.gguf')],
    }
);
const pointer = (seq: number) =>
  biomeJson({ channel: 'stable', seq, manifest_sha256: sha256(manifest), published_at: '2026-12-06T00:00:01Z' });

mkdirSync(join(here, 'objects'), { recursive: true });
const put = (name: string, data: Buffer | string) => writeFileSync(join(here, name), data);
put('keys.json', `${JSON.stringify({ catalog: catalogKey.publicKey, detector: detectorKey.publicKey }, null, 2)}\n`);
put('manifest.json', manifest);
put('manifest.json.sig', sig(catalogKey.priv, manifest));
put('channel-stable.json', pointer(7));
put('channel-stable.json.sig', sig(catalogKey.priv, pointer(7)));
// The pointer signed by the detector model key instead of the catalog key.
put('channel-stable.detector-signed.json.sig', sig(detectorKey.priv, pointer(7)));
for (const w of weights) writeFileSync(join(here, 'objects', sha256(w)), w);
