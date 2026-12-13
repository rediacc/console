/**
 * The set of files git tracks, so a scan reads the repository and not whatever scratch a session left on disk.
 *
 * An empty set is a failure, never a pass: a gate that sees no tracked files is not seeing the tree.
 */

import { execFileSync } from 'node:child_process';

/** Floor on the tracked listing: below it the gate is not seeing a repository. */
export const MIN_TRACKED_FILES = 1;

export function trackedFiles(root: string): Set<string> {
  const out = execFileSync('git', ['ls-files', '-z'], {
    cwd: root,
    encoding: 'utf-8',
    maxBuffer: 256 * 1024 * 1024,
  });
  const set = new Set(out.split('\0').filter(Boolean));
  if (set.size < MIN_TRACKED_FILES) {
    throw new Error(
      `VACUOUS: git ls-files returned ${set.size} file(s) under ${root}, floor ${MIN_TRACKED_FILES}; the gate is not seeing the tree`
    );
  }
  return set;
}

/** Keeps only the paths in the tracked set. */
export function onlyTracked(files: readonly string[], tracked: ReadonlySet<string>): string[] {
  return files.filter((f) => tracked.has(f));
}
