/**
 * A glob that returns only files git tracks, so a gate's verdict does not depend on scratch a session left on disk.
 *
 * `root` is the repository root the listing is taken from; submodule files count when the submodule is checked out. A fixture root (a temp tree a selftest builds) is not a repository: pass `fixture: true` and the glob is returned as is, which keeps that choice visible at the call site. check-gate-mutations runs a gate in a sandbox copy of its tracked inputs, with no .git, and says so with TRACKED_GLOB_SANDBOX=1.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { type GlobOptions, globSync } from 'glob';

/** Floor on the tracked listing: below it the gate is not seeing a repository. */
export const MIN_TRACKED_FILES = 1;

interface Listing {
  /** The superproject's own tracked files, gitlinks excluded. */
  files: Set<string>;
  /** Gitlink paths (submodules), relative to the root. */
  gitlinks: string[];
}

const listings = new Map<string, Listing>();
const subListings = new Map<string, Set<string>>();
const merged = new Map<string, Set<string>>();

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf-8', maxBuffer: 256 * 1024 * 1024 });
}

/** `git ls-files --format` of only %(objectmode) and %(path): names, never content, which path-trace.ts records as `names` rather than whole-tree. */
const NAME_FORMAT = '--format=%(objectmode) %(path)';

/**
 * One repository's own index, its submodules as gitlinks and not opened. `git ls-files --recurse-submodules` opens EVERY submodule's index even under a pathspec that names none of them (measured on git 2.53 under strace), which made each gate built on this helper read all five submodules, private/ai-lab included, and so required a checkout of each in every CI job that runs one. A submodule is now listed only when a pattern can reach it (`trackedUnder`'s scope).
 */
function ownListing(dir: string): Listing {
  const hit = listings.get(dir);
  if (hit) return hit;
  const files = new Set<string>();
  const gitlinks: string[] = [];
  for (const rec of git(dir, ['ls-files', '-z', NAME_FORMAT]).split('\0')) {
    if (!rec) continue;
    const sp = rec.indexOf(' ');
    const rel = rec.slice(sp + 1);
    if (rec.slice(0, sp) === '160000') gitlinks.push(rel);
    else files.add(rel);
  }
  const listing = { files, gitlinks };
  listings.set(dir, listing);
  return listing;
}

/** One submodule's tracked files, its own submodules included, prefixed with its path. A submodule that is not checked out lists as its bare gitlink path, as `git ls-files --recurse-submodules` prints an uninitialised one. */
function subListing(root: string, sub: string): Set<string> {
  const key = `${root}\0${sub}`;
  const hit = subListings.get(key);
  if (hit) return hit;
  const dir = path.join(root, sub);
  const set = new Set<string>();
  if (fs.existsSync(path.join(dir, '.git'))) {
    const own = ownListing(dir);
    for (const rel of own.files) set.add(`${sub}/${rel}`);
    for (const nested of own.gitlinks)
      for (const rel of subListing(dir, nested)) set.add(`${sub}/${rel}`);
  } else {
    set.add(sub);
  }
  subListings.set(key, set);
  return set;
}

const MAGIC = /[*?[\]{}()!+@]/;

/** The literal directory a glob cannot leave, relative to root ('' when it can reach anywhere under root). */
export function staticPrefix(pattern: string, root: string, base: string): string {
  const abs = path.isAbsolute(pattern) ? pattern : path.join(base, pattern);
  const segs = abs.split(/[\\/]/);
  const lit: string[] = [];
  for (const s of segs.slice(0, -1)) {
    if (MAGIC.test(s)) break;
    lit.push(s);
  }
  if (lit.length === segs.length - 1 && !MAGIC.test(segs[segs.length - 1]))
    lit.push(segs[segs.length - 1]);
  const rel = path
    .relative(root, lit.join('/') || '/')
    .split(path.sep)
    .join('/');
  return rel.startsWith('..') || path.isAbsolute(rel) ? '' : rel;
}

function reaches(prefix: string, sub: string): boolean {
  return (
    prefix === '' || prefix === sub || prefix.startsWith(`${sub}/`) || sub.startsWith(`${prefix}/`)
  );
}

/**
 * Tracked paths under root, relative to root with forward slashes. Zero is a failure.
 *
 * `scope` is the root-relative prefixes the caller's patterns can reach (see `staticPrefix`): a submodule is listed only when some prefix reaches it, so a gate globbing packages/www/src reads no submodule at all. No scope lists every submodule.
 */
export function trackedUnder(root: string, scope?: string[]): Set<string> {
  const key = path.resolve(root);
  const listing = ownListing(key);
  if (listing.files.size + listing.gitlinks.length < MIN_TRACKED_FILES) {
    throw new Error(
      `VACUOUS: git ls-files returned ${listing.files.size + listing.gitlinks.length} file(s) under ${key}, floor ${MIN_TRACKED_FILES}; the gate is not seeing the tree`
    );
  }
  const subs = listing.gitlinks.filter((sub) => !scope || scope.some((p) => reaches(p, sub)));
  if (subs.length === 0) return listing.files;
  const mkey = `${key}\0${subs.join('\0')}`;
  const hit = merged.get(mkey);
  if (hit) return hit;
  const set = new Set(listing.files);
  for (const sub of subs) for (const f of subListing(key, sub)) set.add(f);
  merged.set(mkey, set);
  return set;
}

/** For a control that changes the index mid-run; a gate reads the listing once. */
export function resetTrackedCache(): void {
  listings.clear();
  subListings.clear();
  merged.clear();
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
  const base = path.resolve(root, opts.cwd ?? root);
  const patterns = Array.isArray(pattern) ? pattern : [pattern];
  const tracked = trackedUnder(
    root,
    patterns.map((p) => staticPrefix(p, path.resolve(root), base))
  );
  return hits.filter((f) => {
    const rel = path.relative(root, path.resolve(base, f)).split(path.sep).join('/');
    return tracked.has(rel);
  });
}
