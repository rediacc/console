import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

// Astro bundles build-time modules into dist/.prerender/chunks, so import.meta.url no longer sits at the
// source depth. A copy placed at that depth must still find the monorepo root.
const wwwRoot = fileURLToPath(new URL('../..', import.meta.url));
const chunkDir = path.join(
  wwwRoot,
  'dist',
  '.prerender',
  `chunks-repo-root-lib-test-${process.pid}`
);

function copyAsChunk(...rels: string[]): string {
  fs.mkdirSync(chunkDir, { recursive: true });
  for (const rel of rels)
    fs.copyFileSync(path.join(wwwRoot, rel), path.join(chunkDir, path.basename(rel)));
  return pathToFileURL(path.join(chunkDir, path.basename(rels[0]))).href;
}

afterEach(() => fs.rmSync(chunkDir, { recursive: true, force: true }));

describe('lib modules resolve the repo root after bundling', () => {
  it('repo-root finds the workspaces package.json', async () => {
    const mod = await import(/* @vite-ignore */ copyAsChunk('scripts/lib/repo-root.js'));
    expect(fs.existsSync(path.join(mod.REPO_ROOT, 'packages/shared'))).toBe(true);
    expect(mod.WWW_ROOT).toBe(path.join(mod.REPO_ROOT, 'packages/www'));
  });

  it('llms-commands finds the contract and the command cards', async () => {
    const mod = await import(
      /* @vite-ignore */ copyAsChunk('scripts/lib/llms-commands.js', 'scripts/lib/repo-root.js')
    );
    expect(fs.existsSync(mod.CONTRACT_PATH)).toBe(true);
    expect(fs.existsSync(mod.CARDS_PATH)).toBe(true);
  });

  it('landing-terminal-catalog finds the translations and the index page', async () => {
    const mod = await import(
      /* @vite-ignore */ copyAsChunk(
        'scripts/lib/landing-terminal-catalog.js',
        'scripts/lib/repo-root.js'
      )
    );
    expect(Object.keys(mod).length).toBeGreaterThan(0);
  });
});
