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
  it('generate-cli-command-pages finds the contract and the cli catalogs', async () => {
    const mod = await import(/* @vite-ignore */ copyAsChunk('scripts/generate-cli-command-pages.js'));
    expect(fs.existsSync(mod.DEFAULT_CONTRACT)).toBe(true);
    expect(fs.existsSync(mod.cliJsonPath('en'))).toBe(true);
  });

  it('translation-keys digests the real cli catalogs', async () => {
    const mod = await import(/* @vite-ignore */ copyAsChunk('src/plugins/translation-keys.mjs'));
    const empty = mod.catalogDigest(path.join(chunkDir, 'missing'));
    expect(mod.catalogDigest()).not.toBe(empty);
  });
});
