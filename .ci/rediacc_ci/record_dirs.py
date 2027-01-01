"""The record directories an untracked-file sweep over SOURCE skips.

`agent/` holds plans, reviews, worklists, ledgers and session hand-overs: records, never a script, manifest or source file, and its untracked half is session scratch. A gate that sweeps `git ls-files --others --exclude-standard` for source makes git walk every directory under it, and scripts/ci-runner/path-trace.ts reads those listings as the gate citing the records of
.ci/policy/record-paths.json, so the gate stays whole-tree in gates.lock.json and every commit re-runs it.

`--exclude=<pattern>` prunes the UNTRACKED walk only: a tracked file under agent/ still arrives through `--cached`. A `:(exclude)` pathspec does not prune the walk (measured 2026-11-29 on git 2.53: 206 agent/ listings with `:(exclude)agent`, 0 with `--exclude=/agent/`). The pattern is anchored, so a nested directory that happens to be named `agent` is still swept.

A MODULE OF ITS OWN, imported only by the gates that skip agent/: the string below is a citation of agent/ to check:ci-record-paths, and every gate whose import closure holds it is judged against the `agent/*/STATE.md` record. Those gates are listed under that record's notReaders with this reason; in gitx.py the same string would have flagged every gate that imports gitx.

THE TS TWIN is scripts/lib/record-dirs.ts, held equal by .ci/rediacc_ci/tests/test_record_dirs.py.
"""

import json
import os
import pathlib

from rediacc_ci.policy_paths import policy_path

# Top-level directory names, for a walk that prunes them below the repository root.
TOP_LEVEL = ("agent",)

# The same directories as `git ls-files --exclude` patterns, anchored to the root.
UNTRACKED_EXCLUDES = tuple("/%s/" % name for name in TOP_LEVEL)


def exclude_args() -> list[str]:
    """`--exclude=<pattern>` per entry, for a `git ls-files --others` argv."""
    return ["--exclude=" + pattern for pattern in UNTRACKED_EXCLUDES]


def under(rel: str) -> bool:
    """Whether a repo-relative POSIX path sits under one of the record directories. A sweep that must leave out the TRACKED files there too (the effort tuner commits proposed `.py` judge-rule tests under agent/<session>/, which no gate runs) filters its listing with this: a `:(exclude)` pathspec would do the same in git, but the path trace can only read pathspec magic as the whole tracked name set."""
    return rel.split("/", 1)[0] in TOP_LEVEL


def record_files(root: os.PathLike[str] | str) -> frozenset[str]:
    """The single-file records OUTSIDE the record directories, repo-relative: every wildcard-free glob of .ci/policy/record-paths.json not under TOP_LEVEL (the carry ledger and the plan-box table under .ci/config today).

    READ FROM THE POLICY, NEVER SPELLED HERE: a gate that names one of these paths in its code is a reader of that record to check:ci-record-paths (the cite tier), and a gate that sweeps a whole directory for source would otherwise read them as content. A missing or unparseable policy yields the empty set, so the sweep stays as wide as it was rather than failing on a file it does not judge.
    """
    try:
        doc = json.loads(policy_path("record-paths.json", root).read_text(encoding="utf-8"))
        globs = [r["glob"] for r in doc["records"]]
    except (OSError, ValueError, KeyError, TypeError):
        return frozenset()
    return frozenset(g for g in globs if isinstance(g, str) and "*" not in g and not under(g))


def record_file_paths(root: os.PathLike[str] | str) -> frozenset[str]:
    """record_files as absolute, normalised paths under `root`, for a filesystem walk that must skip them before it stats them."""
    base = os.path.abspath(str(root))
    return frozenset(
        os.path.join(base, *pathlib.PurePosixPath(rel).parts) for rel in record_files(root)
    )


__all__ = [
    "TOP_LEVEL",
    "UNTRACKED_EXCLUDES",
    "exclude_args",
    "record_file_paths",
    "record_files",
    "under",
]
