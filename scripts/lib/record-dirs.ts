/**
 * The record directories an untracked-file sweep over SOURCE skips: the TS twin of .ci/rediacc_ci/record_dirs.py, which carries the reasoning (path-trace reads an `--others` walk's listings of agent/ as citing the records of .ci/policy/record-paths.json, so the gate stays whole-tree). .ci/rediacc_ci/tests/test_record_dirs.py holds the two equal.
 *
 * `--exclude=<pattern>` prunes the untracked walk only; a tracked file under agent/ still arrives through `--cached`. Imported only by the gates that skip agent/, each listed under the `agent/*\/STATE.md` record's notReaders in record-paths.json.
 */

/** Top-level directory names, for a walk that prunes them below the repository root. */
export const TOP_LEVEL: readonly string[] = ['agent'];

/** The same directories as `git ls-files --exclude` patterns, anchored to the root. */
export const UNTRACKED_EXCLUDES: readonly string[] = TOP_LEVEL.map((name) => `/${name}/`);

/** `--exclude=<pattern>` per entry, for a `git ls-files --others` argv. */
export function excludeArgs(): string[] {
  return UNTRACKED_EXCLUDES.map((p) => `--exclude=${p}`);
}

/** Whether a repo-relative POSIX path sits under one of the record directories. A list is filtered with this rather than with a `:(exclude)` pathspec, which the path trace can only read as the whole tracked name set. */
export function underRecordDir(rel: string): boolean {
  return TOP_LEVEL.includes(rel.split('/', 1)[0]);
}
