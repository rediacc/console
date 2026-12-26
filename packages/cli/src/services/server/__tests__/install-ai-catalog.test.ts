/** The install's catalog read (PLAN-sma-onprem-ai OP6): fetch through the release host, verify against the pinned key, reduce to chat models. */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

const fixtures = vi.hoisted(() => ({ pinned: [] as { alg: 'ed25519'; key: string }[] }));
vi.mock('../ai/catalog-keys.js', () => ({
  get PINNED_CATALOG_KEYS() {
    return fixtures.pinned;
  },
}));

import type { CatalogEntry } from '../ai/catalog.js';
import { chatModels, loadCatalog } from '../install-ai-catalog.js';
import { makeFake } from './fakes.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'ai', '__tests__', 'fixtures');
const read = (name: string) => readFileSync(join(dir, name), 'utf8');
const key = (JSON.parse(read('keys.json')) as { catalog: string }).catalog;
const ROOT = 'https://releases.test/ai';

const served = (over: Record<string, string> = {}): Record<string, string> => ({
  [`${ROOT}/channels/stable.json`]: read('channel-stable.json'),
  [`${ROOT}/channels/stable.json.sig`]: read('channel-stable.json.sig'),
  [`${ROOT}/manifests/7.json`]: read('manifest.json'),
  [`${ROOT}/manifests/7.json.sig`]: read('manifest.json.sig'),
  ...over,
});

const load = (release: Record<string, string>) => loadCatalog(makeFake({ release }).deps);

describe('loadCatalog', () => {
  it('reads the signed fixture catalog from the ai/ prefix of the release host', async () => {
    fixtures.pinned = [{ alg: 'ed25519', key }];
    const loaded = await load(served());
    expect(loaded.seq).toBe(7);
    expect(loaded.models.map((model) => model.id)).toEqual(['fixture-12b', 'fixture-embed']);
    expect(loaded.models[0]).toMatchObject({
      ctxMax: 131072,
      overheadMiB: 1200,
      files: [{ quant: 'Q4_0', qat: true, bytes: 28 }],
      kv: { blockCount: 4, swaPattern: [true, true, true, false] },
    });
  });

  it('refuses with no pinned key (keyless) and with a manifest edited after signing', async () => {
    fixtures.pinned = [];
    await expect(load(served())).rejects.toThrow(/keyless/);
    fixtures.pinned = [{ alg: 'ed25519', key }];
    const edited = read('manifest.json').replace('fixture-12b', 'fixture-evil');
    await expect(load(served({ [`${ROOT}/manifests/7.json`]: edited }))).rejects.toThrow(
      /manifest-digest|bad-signature/
    );
  });

  it('a pointer that names no whole-number seq never builds a manifest URL', async () => {
    fixtures.pinned = [{ alg: 'ed25519', key }];
    const fake = makeFake({
      release: served({ [`${ROOT}/channels/stable.json`]: '{"seq":"../../x"}' }),
    });
    await expect(loadCatalog(fake.deps)).rejects.toThrow(/bad-shape/);
    expect(fake.calls.filter((c) => c.includes('/manifests/'))).toEqual([]);
  });

  it('a missing object is the release host error', async () => {
    fixtures.pinned = [{ alg: 'ed25519', key }];
    const release = served();
    delete release[`${ROOT}/manifests/7.json.sig`];
    await expect(load(release)).rejects.toThrow(/404/);
  });
});

describe('chatModels', () => {
  const entry = (id: string, arch: string) =>
    ({
      id,
      arch,
      rank: 1,
      ctx_max: 1,
      overhead_mib: 1,
      files: [],
      kv: {
        block_count: 1,
        shared_kv_layers: 0,
        head_count_kv: [1],
        key_length: 1,
        value_length: 1,
        key_length_swa: 1,
        value_length_swa: 1,
        sliding_window: 0,
        swa_pattern: [0],
      },
    }) as unknown as CatalogEntry;

  it('drops embedding architectures and keeps the rest', () => {
    const ids = chatModels([entry('bge-m3', 'bert'), entry('gemma', 'gemma4')]).map((x) => x.id);
    expect(ids).toEqual(['gemma']);
  });
});
