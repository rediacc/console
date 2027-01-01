/**
 * Fails a build that holds a file the website's host refuses. A Workers static asset may have at most 25 MiB, and the deploy
 * refuses the whole site for one that is larger: on 2026-12-29 the sitemap had grown to 26.9 MiB, and nothing said so before
 * the upload. It runs last, over what the other build steps wrote.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';

const MIB = 1024 * 1024;
export const MAX_ASSET_BYTES = 25 * MIB;

/** The files under `dir` that are larger than the host takes, the largest first, each with its size. */
export function oversizedAssets(dir: string, limit = MAX_ASSET_BYTES): string[] {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .map((file) => ({ file, size: fs.statSync(file).size }))
    .filter(({ size }) => size > limit)
    .sort((a, b) => b.size - a.size)
    .map(({ file, size }) => `${path.relative(dir, file)} (${(size / MIB).toFixed(1)} MiB)`);
}

export default function assetSizeLimitIntegration(): AstroIntegration {
  return {
    name: 'asset-size-limit',
    hooks: {
      'astro:build:done': ({ dir }) => {
        const found = oversizedAssets(fileURLToPath(dir));
        if (found.length === 0) return;
        throw new Error(
          `asset-size-limit: the website's host takes files of at most ${MAX_ASSET_BYTES / MIB} MiB, so this build cannot be deployed: ${found.join(', ')}`
        );
      },
    },
  };
}
