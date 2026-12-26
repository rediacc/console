import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

// Astro bundles build-time modules into dist/.prerender/chunks, so import.meta.url no longer sits at the
// source depth. A copy placed at that depth must still read the files it needs from the repo.
const wwwRoot = fileURLToPath(new URL('../..', import.meta.url));
const chunkDir = path.join(
  wwwRoot,
  'dist',
  '.prerender',
  `chunks-repo-root-bundled-test-${process.pid}`
);

function copyAsChunk(...rels: string[]): string {
  fs.mkdirSync(chunkDir, { recursive: true });
  for (const rel of rels)
    fs.copyFileSync(path.join(wwwRoot, rel), path.join(chunkDir, path.basename(rel)));
  // A module split into a sibling directory (cli-reference-catalog/) keeps its parts beside the copy,
  // as a bundle would inline them.
  const entry = rels[0].replace(/\.[^.]+$/, '');
  const split = path.join(wwwRoot, entry);
  if (fs.existsSync(split) && fs.statSync(split).isDirectory())
    fs.cpSync(split, path.join(chunkDir, path.basename(entry)), { recursive: true });
  return pathToFileURL(path.join(chunkDir, path.basename(rels[0]))).href;
}

afterEach(() => fs.rmSync(chunkDir, { recursive: true, force: true }));

describe('bundled lib modules find the repo files they read', () => {
  it('cli-reference-catalog reads the command tree', async () => {
    const mod = await import(
      /* @vite-ignore */ copyAsChunk(
        'scripts/lib/cli-reference-catalog.js',
        'scripts/lib/repo-root.js'
      )
    );
    expect(mod.rdcCommandPath('rdc repo up myrepo')).toBeTruthy();
  });

  it('update-video-manifest loads the committed manifest, not an empty one', async () => {
    const href = copyAsChunk('scripts/lib/update-video-manifest.ts', 'scripts/lib/repo-root.js');
    // A bundler inlines the relative shared import; a bare copy has to point it at the real file.
    const copy = fileURLToPath(href);
    const shared = path.join(wwwRoot, '../shared/src/config/well-known.generated.js');
    fs.writeFileSync(
      copy,
      fs
        .readFileSync(copy, 'utf8')
        .replace('../../../shared/src/config/well-known.generated.js', shared)
    );
    const mod = await import(/* @vite-ignore */ href);
    const manifest = mod.loadManifest();
    expect(Object.keys(manifest.tutorials).length).toBeGreaterThan(0);
  });
});
