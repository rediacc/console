/**
 * The all-tier AI bundle (PLAN-sma-onprem-ai OP8, Design F): `ai/` ships every tier's base quant, the embedding
 * model and the signed catalog by default, `--ai-model` and `--ai-for-vram` narrow it, `verifyBundle` covers every
 * `ai/` file, the builder refuses an unsigned catalog or an object that does not match it, and the offline install
 * copies only the GGUF the box's GPU can serve. The catalog is signed here with the public, worthless test key.
 */

import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ version: '1.0.0', keys: [] as { alg: 'ed25519'; key: string }[] }));

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key} ${JSON.stringify(vars)}` : key,
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), print: vi.fn() },
}));
vi.mock('../../../version.js', () => ({
  get VERSION() {
    return m.version;
  },
}));
vi.mock('../../config/config-resources.js', () => ({ configService: {} }));
vi.mock('../ai/catalog-keys.js', () => ({
  get PINNED_CATALOG_KEYS() {
    return m.keys;
  },
}));

import { WK_PUBLIC_DATA_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { serverBundle } from '../bundle/build.js';
import { uploadBundleAi } from '../bundle/offline.js';
import { parseManifest } from '../bundle/manifest.js';
import { verifyBundle } from '../bundle/verify.js';
import { makeFake, signerOf } from './fakes.js';

const OUT = '/bundles/acme';
const AI = `${WK_PUBLIC_DATA_ORIGIN}/ai`;
const sha = (text: string) => createHash('sha256').update(text).digest('hex');

const PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const seed = createHash('sha256').update('rediacc-test-ai-catalog-key').digest();
const priv = createPrivateKey({
  key: Buffer.concat([PKCS8_PREFIX, seed]),
  format: 'der',
  type: 'pkcs8',
});
const pub = Buffer.from(createPublicKey(priv).export({ format: 'der', type: 'spki' }))
  .subarray(12)
  .toString('base64');
const signText = (text: string) => `${sign(null, Buffer.from(text), priv).toString('base64')}\n`;

const GIB = 1024 ** 3;
const TIERS = [
  { id: 'fx-4b', rank: 1, arch: 'fixture', bytes: 3 * GIB, body: 'weights-4b' },
  { id: 'fx-12b', rank: 2, arch: 'fixture', bytes: 8 * GIB, body: 'weights-12b' },
  { id: 'fx-27b', rank: 3, arch: 'fixture', bytes: 17 * GIB, body: 'weights-27b' },
  { id: 'fx-embed', rank: 4, arch: 'bert', bytes: GIB / 2, body: 'weights-embed' },
];

const entry = (t: (typeof TIERS)[number]) => ({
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
  license: { spdx: 'apache-2.0', link: 'https://example.invalid/l', file_sha256: sha('LICENSE') },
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
function mirror(tamper?: { object?: string; unsigned?: boolean }): Record<string, string> {
  const manifest = JSON.stringify({
    schema: 1,
    seq: 7,
    alg: 'ed25519',
    created_at: '2026-12-06T00:00:00Z',
    models: TIERS.map(entry),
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
  for (const tier of TIERS) {
    served[`${AI}/objects/${sha(tier.body)}`] = tamper?.object === tier.id ? 'tampered' : tier.body;
  }
  return served;
}

async function built(
  opts: Partial<Parameters<typeof serverBundle>[1]> = {},
  served: Record<string, string> = mirror()
) {
  m.version = '1.0.0';
  m.keys = [{ alg: 'ed25519', key: pub }];
  const fake = makeFake({ release: served });
  const manifest = await serverBundle(fake.deps, { out: OUT, tag: '1.2', ...opts });
  return { fake, manifest };
}

const objectFiles = (files: string[] | undefined) =>
  (files ?? []).filter((f) => f.startsWith('ai/objects/')).sort();
const objectOf = (id: string) => `ai/objects/${sha(TIERS.find((t) => t.id === id)?.body ?? '')}`;

describe('the all-tier AI bundle', () => {
  it('a default build lists the pointer, the manifest, every tier and the embedding model', async () => {
    const { manifest } = await built();
    const files = manifest.ai?.map((f) => f.file);
    expect(objectFiles(files)).toEqual(TIERS.map((t) => objectOf(t.id)).sort());
    expect(files).toEqual(
      expect.arrayContaining([
        'ai/channels/stable.json',
        'ai/channels/stable.json.sig',
        'ai/manifests/7.json',
        'ai/manifests/7.json.sig',
      ])
    );
  });

  it('the manifest survives parseManifest with its ai records', async () => {
    const { fake, manifest } = await built();
    expect(parseManifest(fake.files[`${OUT}/manifest.json`]).ai).toEqual(manifest.ai);
  });

  it('--ai-for-vram 12 lists the one tier a 12 GB card serves, and the embedding model', async () => {
    const { manifest } = await built({ aiForVram: '12' });
    expect(objectFiles(manifest.ai?.map((f) => f.file))).toEqual(
      [objectOf('fx-12b'), objectOf('fx-embed')].sort()
    );
  });

  it('--ai-model names one tier by id and quant', async () => {
    const { manifest } = await built({ aiModel: 'fx-4b:Q4_0' });
    expect(objectFiles(manifest.ai?.map((f) => f.file))).toEqual(
      [objectOf('fx-4b'), objectOf('fx-embed')].sort()
    );
  });

  it('--no-ai ships no ai/ files and no record', async () => {
    const { manifest, fake } = await built({ ai: false });
    expect(manifest.ai).toBeUndefined();
    expect(fake.calls.filter((c) => c.includes('/ai/'))).toEqual([]);
  });

  it('a changed GGUF byte fails verifyBundle', async () => {
    const { fake } = await built();
    await expect(verifyBundle(fake.deps, OUT, signerOf(fake.files, OUT))).resolves.toBeDefined();
    fake.files[`${OUT}/${objectOf('fx-12b')}`] = 'weights-12c';
    await expect(verifyBundle(fake.deps, OUT, signerOf(fake.files, OUT))).rejects.toThrow(
      /tampered/
    );
  });

  it('a catalog the pinned key did not sign aborts the build before any object is fetched', async () => {
    const served = mirror({ unsigned: true });
    const fake = makeFake({ release: served });
    m.keys = [{ alg: 'ed25519', key: pub }];
    await expect(serverBundle(fake.deps, { out: OUT, tag: '1.2' })).rejects.toThrow(
      /bad-signature/
    );
    expect(fake.calls.filter((c) => c.includes('/ai/objects/'))).toEqual([]);
  });

  it('a bundle built from a tampered mirror fails', async () => {
    await expect(built({}, mirror({ object: 'fx-12b' }))).rejects.toThrow(/object-sha256/);
  });
});

describe('the offline install of the bundled AI', () => {
  const where = { machine: 'm1', repo: 'elite', dir: '/mnt/rediacc/mounts/g1' };
  const uploads = (fake: { calls: string[] }) =>
    fake.calls.filter((c) => c.startsWith('rdc repo sync upload'));

  it('a 12 GB card copies only the 12B file and the embedding model', async () => {
    const { fake, manifest } = await built();
    const choice = await uploadBundleAi(fake.deps, where, OUT, manifest, {
      freeMiB: 12 * 1024,
      totalMiB: 12 * 1024,
    });
    expect(choice?.model).toBe('fx-12b');
    const sent = uploads(fake);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain(`--local ${OUT}/${objectOf('fx-12b')}`);
    expect(sent[0]).toContain('--remote-file data/ai/models/chat.gguf');
    expect(sent[1]).toContain(`--local ${OUT}/${objectOf('fx-embed')}`);
    expect(sent[1]).toContain('--remote-file data/ai/models/embed.gguf');
    expect(sent.join('\n')).not.toContain(objectOf('fx-27b'));
  });

  it('a card too small for every bundled tier copies nothing', async () => {
    const { fake, manifest } = await built();
    const choice = await uploadBundleAi(fake.deps, where, OUT, manifest, {
      freeMiB: 2048,
      totalMiB: 2048,
    });
    expect(choice).toBeUndefined();
    expect(uploads(fake)).toEqual([]);
  });

  it('a bundle built with --no-ai copies nothing', async () => {
    const { fake, manifest } = await built({ ai: false });
    expect(
      await uploadBundleAi(fake.deps, where, OUT, manifest, { freeMiB: 24576, totalMiB: 24576 })
    ).toBeUndefined();
    expect(uploads(fake)).toEqual([]);
  });
});
