/**
 * The all-tier AI bundle (PLAN-sma-onprem-ai OP8, Design F): `ai/` ships every tier's base quant, the embedding
 * model and the signed catalog by default, `--ai-model` and `--ai-for-vram` narrow it, `verifyBundle` covers every
 * `ai/` file, the builder refuses an unsigned catalog or an object that does not match it, and the offline install
 * copies only the GGUF the box's GPU can serve. The catalog is signed here with the public, worthless test key.
 */

import {
  WK_DATASTORE_PATH,
  WK_LLAMA_CPP_IMAGE_REPO,
} from '@rediacc/shared/config/well-known.generated';
import { compareCodeUnits } from '@rediacc/shared/mcp/schema';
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

import { serverBundle } from '../bundle/build.js';
import { parseManifest } from '../bundle/manifest.js';
import { uploadBundleAi } from '../bundle/offline.js';
import { verifyBundle } from '../bundle/verify.js';
import { AI, mirror, pub, sha, TIERS } from './ai-mirror.js';
import { makeFake, signerOf } from './fakes.js';

const OUT = '/bundles/acme';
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
  (files ?? []).filter((f) => f.startsWith('ai/objects/')).sort(compareCodeUnits);
const objectOf = (id: string) => `ai/objects/${sha(TIERS.find((t) => t.id === id)?.body ?? '')}`;

describe('the all-tier AI bundle', () => {
  it('a default build lists the pointer, the manifest, every tier and the embedding model', async () => {
    const { manifest } = await built();
    const files = manifest.ai?.map((f) => f.file);
    expect(objectFiles(files)).toEqual(TIERS.map((t) => objectOf(t.id)).sort(compareCodeUnits));
    expect(files).toEqual(
      expect.arrayContaining([
        'ai/channels/stable.json',
        'ai/channels/stable.json.sig',
        'ai/manifests/7.json',
        'ai/manifests/7.json.sig',
      ])
    );
  });

  it('a default build ships the llama.cpp image and names it in images/manifest.txt', async () => {
    const { fake, manifest } = await built();
    expect(manifest.images.map((i) => i.file)).toContain('images/llama.tar');
    expect(fake.files[`${OUT}/images/manifest.txt`]).toContain(
      `llama.tar ${WK_LLAMA_CPP_IMAGE_REPO}:server-cuda-b`
    );
  });

  it('--no-ai leaves the llama.cpp image out', async () => {
    const { manifest } = await built({ ai: false });
    expect(manifest.images.map((i) => i.file)).not.toContain('images/llama.tar');
  });

  it('the manifest survives parseManifest with its ai records', async () => {
    const { fake, manifest } = await built();
    expect(parseManifest(fake.files[`${OUT}/manifest.json`]).ai).toEqual(manifest.ai);
  });

  it('--ai-for-vram 12 lists the one tier a 12 GB card serves, and the embedding model', async () => {
    const { manifest } = await built({ aiForVram: '12' });
    expect(objectFiles(manifest.ai?.map((f) => f.file))).toEqual(
      [objectOf('fx-12b'), objectOf('fx-embed')].sort(compareCodeUnits)
    );
  });

  it('--ai-model names one tier by id and quant', async () => {
    const { manifest } = await built({ aiModel: 'fx-4b:Q4_0' });
    expect(objectFiles(manifest.ai?.map((f) => f.file))).toEqual(
      [objectOf('fx-4b'), objectOf('fx-embed')].sort(compareCodeUnits)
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

describe('streaming with resume, licences and flag conflicts', () => {
  const body = TIERS[1].body;
  const dest = `${OUT}/${objectOf('fx-12b')}`;
  const url = `${AI}/objects/${sha(body)}`;

  it('a partial object is continued with a range request and finishes with the catalog sha256', async () => {
    m.keys = [{ alg: 'ed25519', key: pub }];
    const fake = makeFake({ release: mirror(), files: { [dest]: body.slice(0, 5) } });
    const manifest = await serverBundle(fake.deps, { out: OUT, tag: '1.2' });
    expect(fake.calls).toContain(`release RANGE ${url} from 5`);
    expect(fake.files[dest]).toBe(body);
    expect(manifest.ai?.find((f) => f.file === objectOf('fx-12b'))?.sha256).toBe(sha(body));
  });

  it('a partial object on a host without ranges is fetched again whole', async () => {
    m.keys = [{ alg: 'ed25519', key: pub }];
    const fake = makeFake({
      release: mirror(),
      files: { [dest]: body.slice(0, 5) },
      releaseNoRange: true,
    });
    await serverBundle(fake.deps, { out: OUT, tag: '1.2' });
    expect(fake.calls.some((c) => c.startsWith('release RANGE'))).toBe(false);
    expect(fake.files[dest]).toBe(body);
  });

  it('a continuation that does not hash to the catalog aborts the build', async () => {
    m.keys = [{ alg: 'ed25519', key: pub }];
    const fake = makeFake({
      release: mirror({ object: 'fx-12b' }),
      files: { [dest]: body.slice(0, 5) },
    });
    await expect(serverBundle(fake.deps, { out: OUT, tag: '1.2' })).rejects.toThrow(
      /object-sha256/
    );
  });

  it('ships the licence text of each shipped model under ai/licenses/, once per sum', async () => {
    const { manifest, fake } = await built();
    const licences = (manifest.ai ?? []).filter(
      (f) => f.file.startsWith('ai/licenses/') && /-[0-9a-f]{8}\.txt$/.test(f.file)
    );
    expect(licences).toHaveLength(1);
    expect(fake.files[`${OUT}/${licences[0].file}`]).toBe('LICENSE');
  });

  it('ships the llama.cpp MIT text and a NOTICE naming every component, its version and licence', async () => {
    const { manifest, fake } = await built();
    const files = (manifest.ai ?? []).map((f) => f.file);
    expect(files).toEqual(
      expect.arrayContaining(['ai/licenses/MIT-llama.cpp.txt', 'ai/licenses/NOTICE.txt'])
    );
    expect(fake.files[`${OUT}/ai/licenses/MIT-llama.cpp.txt`]).toContain('The ggml authors');
    const notice = fake.files[`${OUT}/ai/licenses/NOTICE.txt`];
    for (const t of TIERS) expect(notice).toContain(`- ${t.id}: fixture/repo @ `);
    expect(notice).toContain('NVIDIA Deep Learning Container License');
    expect(notice).toContain('/NGC-DL-CONTAINER-LICENSE');
    expect(notice).toContain('2026-12-18T20:39Z');
  });

  it('a licence text that does not hash to the catalog aborts the build', async () => {
    const served = mirror();
    served['https://example.invalid/l'] = 'ALTERED';
    await expect(built({}, served)).rejects.toThrow(/licenseMismatch/);
  });

  it('a licence id with path parts cannot place its file outside ai/licenses/', async () => {
    const { manifest, fake } = await built({}, mirror({ spdx: '../../evil/x' }));
    const licences = (manifest.ai ?? []).filter(
      (f) => f.file.includes('licenses') && !/\/(NOTICE|MIT-llama\.cpp)\.txt$/.test(f.file)
    );
    expect(licences).toHaveLength(1);
    expect(licences[0].file).toMatch(/^ai\/licenses\/[\w.-]+\.txt$/);
    expect(licences[0].file).not.toContain('..');
    expect(
      Object.keys(fake.files).filter(
        (f) => f.includes('evil') && !f.startsWith(`${OUT}/ai/licenses/`)
      )
    ).toEqual([]);
  });

  it('writes a licence readable and not executable (0644)', async () => {
    const { fake } = await built();
    const modes = fake.calls.filter(
      (c) => c.startsWith('release MODE ') && c.includes('/licenses/')
    );
    expect(modes).toHaveLength(1);
    expect(modes[0].endsWith(' 644')).toBe(true);
  });

  it('--ai-model with --ai-for-vram is refused before anything is fetched', async () => {
    m.keys = [{ alg: 'ed25519', key: pub }];
    const fake = makeFake({ release: mirror() });
    await expect(
      serverBundle(fake.deps, { out: OUT, tag: '1.2', aiModel: 'fx-4b:Q4_0', aiForVram: '12' })
    ).rejects.toThrow(/aiModelAndVram/);
    expect(fake.calls.filter((c) => c.includes('/ai/'))).toEqual([]);
  });
});

describe('the offline install of the bundled AI', () => {
  const where = { machine: 'm1', repo: 'elite', guid: 'g1', dir: `${WK_DATASTORE_PATH}/mounts/g1` };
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
