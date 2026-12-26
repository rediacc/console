import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

// Astro bundles these modules into dist/.prerender/chunks, so import.meta.url no longer sits at the
// source depth. A copy placed at that depth must still find the monorepo root.
const wwwRoot = fileURLToPath(new URL('../..', import.meta.url));
const chunkDir = path.join(wwwRoot, 'dist', '.prerender', `chunks-repo-root-test-${process.pid}`);

function copyAsChunk(rel: string): string {
  fs.mkdirSync(chunkDir, { recursive: true });
  const dest = path.join(chunkDir, path.basename(rel));
  fs.copyFileSync(path.join(wwwRoot, rel), dest);
  return pathToFileURL(dest).href;
}

afterEach(() => fs.rmSync(chunkDir, { recursive: true, force: true }));

describe('build-time repo lookups survive bundling', () => {
  it('translation-keys digests the real catalogs', async () => {
    const mod = await import(/* @vite-ignore */ copyAsChunk('src/plugins/translation-keys.mjs'));
    const missing = path.join(chunkDir, 'missing');
    const { cli, site } = mod.CATALOG_ROOTS;
    // Each root on its own, so a wrong path to one of the two catalogs is seen.
    expect(mod.catalogDigest()).not.toBe(mod.catalogDigest({ cli: missing, site }));
    expect(mod.catalogDigest()).not.toBe(mod.catalogDigest({ cli, site: missing }));
  });
});
