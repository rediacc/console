/**
 * The incremental typecheck cache's directory per checkout, in a module of its own: run.ts and lease-seed.ts need only this path, and importing it from typecheck-incremental.ts loaded that module's JSONC parser too, so the runner could not start where no full install exists (the kept-clone fixture of test_gate_ci_runner.py, `Cannot find module '@humanwhocodes/momoa'`).
 */
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The cache directory of the checkout at `root`: one directory per checkout path, so a lease starts cold unless lease-seed.ts seeds it (PLAN-drain-throughput DT8). */
export function cacheDirFor(root: string, home: string = os.homedir()): string {
  return path.join(
    home,
    '.cache',
    'rediacc-typecheck',
    root.replace(/^\/+/, '').replace(/\//g, '-')
  );
}

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * tsbuildinfo files and stamps, one directory per checkout, OUTSIDE the repository: check:ci-gate-tree-writes counts even the gitignored .ci/cache as the shared tree, and a cache nothing else reads has no reason to sit beside the gates that read the tree. Here and not in typecheck-incremental.ts so verify-changed.ts (which run.ts imports for the lease anchor) reaches it without loading that module's JSONC parser.
 */
export const CACHE_DIR = cacheDirFor(REPO_ROOT);

/** `packages/cli/tsconfig.test.json` -> `packages_cli_tsconfig.test.json.tsbuildinfo`. */
export function cacheFile(config: string, dir: string = CACHE_DIR): string {
  return path.join(dir, `${config.replace(/[^A-Za-z0-9_.-]/g, '_')}.tsbuildinfo`);
}
