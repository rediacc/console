/**
 * A glob that returns only files git tracks, so a gate's verdict does not depend on scratch a session left on disk.
 *
 * `root` is the repository root the listing is taken from; submodule files count when the submodule is checked out. A fixture root (a temp tree a selftest builds) is not a repository: pass `fixture: true` and the glob is returned as is, which keeps that choice visible at the call site. check-gate-mutations runs a gate in a sandbox copy of its tracked inputs, with no .git, and says so with TRACKED_GLOB_SANDBOX=1.
 */

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { type GlobOptions, globSync } from 'glob';

/** Floor on the tracked listing: below it the gate is not seeing a repository. */
export const MIN_TRACKED_FILES = 1;

const cache = new Map<string, Set<string>>();

/** Tracked paths under root, submodules included, relative to root with forward slashes. Zero is a failure. */
export function trackedUnder(root: string): Set<string> {
  const key = path.resolve(root);
  const hit = cache.get(key);
  if (hit) return hit;
  const out = execFileSync('git', ['ls-files', '-z', '--recurse-submodules'], {
    cwd: key,
    encoding: 'utf-8',
    maxBuffer: 256 * 1024 * 1024,
  });
  const set = new Set(out.split('\0').filter(Boolean));
  if (set.size < MIN_TRACKED_FILES) {
    throw new Error(`VACUOUS: git ls-files returned ${set.size} file(s) under ${key}, floor ${MIN_TRACKED_FILES}; the gate is not seeing the tree`);
  }
  cache.set(key, set);
  return set;
}

/** For a control that changes the index mid-run; a gate reads the listing once. */
export function resetTrackedCache(): void {
  cache.clear();
}

export interface TrackedGlobOptions {
  /** Repository root the tracked listing is taken from. */
  root: string;
  /** The glob's own cwd; defaults to root. */
  cwd?: string;
  absolute?: boolean;
  ignore?: string | string[];
  nodir?: boolean;
  dot?: boolean;
  posix?: boolean;
  /** The root is a selftest fixture, not a repository: no tracked filter. */
  fixture?: boolean;
}

export function trackedGlob(pattern: string | string[], opts: TrackedGlobOptions): string[] {
  const { root, fixture, ...rest } = opts;
  const globOpts: GlobOptions = { ...rest };
  if (opts.cwd === undefined) delete globOpts.cwd;
  const hits = globSync(pattern, globOpts) as string[];
  if (fixture || process.env.TRACKED_GLOB_SANDBOX === '1') return hits;
  const tracked = trackedUnder(root);
  const base = opts.cwd ?? root;
  return hits.filter((f) => {
    const rel = path.relative(root, path.resolve(base, f)).split(path.sep).join('/');
    return tracked.has(rel);
  });
}
