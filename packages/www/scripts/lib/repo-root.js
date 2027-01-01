import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * The monorepo root: the nearest ancestor whose package.json declares `workspaces`. Found by walking up
 * from this module and then from the working directory, because once Astro bundles a module
 * `import.meta.url` points into `dist/.prerender/chunks` and a fixed number of `../` lands in the wrong place.
 */
export function findRepoRoot() {
  for (const start of [path.dirname(fileURLToPath(import.meta.url)), process.cwd()]) {
    for (let dir = start; ; dir = path.dirname(dir)) {
      try {
        if (JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).workspaces)
          return dir;
      } catch {
        // no readable package.json here; keep walking
      }
      if (path.dirname(dir) === dir) break;
    }
  }
  throw new Error('repo root not found: no ancestor package.json declares workspaces');
}

export const REPO_ROOT = findRepoRoot();
export const WWW_ROOT = path.join(REPO_ROOT, 'packages', 'www');
