#!/usr/bin/env python3
"""Decide whether this push or pull request moved a backup path (PLAN-backup-program J6).

The answer feeds `backup_changed`, which runs ct-tests.yml's `test-e2e-backup-browse-at` job (suite 26, the account gateway and the VM fleet) without `full_suite`. The path set is the `backup` area of `.ci/config/proof-tiers.json` (`tiers.vm.areas.backup`), read through `rediacc_ci.proof.surfaces` rather than listed a second time: its globs select the renet backup paths, and its `suites` are the backup suite files, which sit in the console tree.

A push compares `$BEFORE_SHA` with HEAD, except a push to the default branch, which answers false: `main` moves only by a rebase merge (`gh pr merge --rebase`) or the fast-forward fallback, so the pushed commits are the pull request's own and its CI already ran suite 26 on that tree (a squash or merge-commit push would break that premise and is not used), and the weekly full suite of ci.yml covers main. A pull request compares the merge base of `$BASE_SHA` and HEAD with HEAD. Any other event answers false.

Fail open, like renet_changed: a branch-creating push, a missing or unreachable base, a git failure, or a submodule range that cannot be diffed (the initialize job checks no submodule out, so any `private/renet` pointer move lands here) answers true, so the backup leg runs rather than none.

Writes `changed=<true|false>` to `$GITHUB_OUTPUT` when set, and prints it.
"""

from __future__ import annotations

import pathlib
import sys

from rediacc_ci.ci.renet_changed import (
    _git,
    _has_commit,
    answer,
    event_from_env,
    on_default_branch,
    range_decides,
)
from rediacc_ci.proof import surfaces

AREA = "backup"


def _suites() -> tuple[str, ...]:
    """The backup area's suite files; an area gone from the map is an error, never an empty set that answers false for ever."""
    area = surfaces.MAP.areas.get(AREA)
    if area is None or not area.suites:
        raise SystemExit(
            f"::error::tiers.vm.areas.{AREA} is missing or lists no suites in .ci/config/proof-tiers.json; "
            "the backup_changed gate would see nothing"
        )
    return area.suites


def _moved(base: str) -> bool:
    """True when a backup path differs between `base` and HEAD, and on anything git cannot decide."""
    if not _has_commit(base):
        print(f"::warning::base '{base}' unavailable, so the backup leg runs")
        return True
    suites = _suites()
    diff = _git("diff", "--name-only", base, "HEAD", "--", *suites)
    if diff.returncode != 0:
        print("::warning::git diff of the backup suites failed, so the backup leg runs")
        return True
    if diff.stdout.strip():
        return True
    changed = surfaces.changed_paths(pathlib.Path.cwd(), base, "push")
    if changed.unknown:
        print(f"::warning::{'; '.join(changed.unknown)}, so the backup leg runs")
        return True
    return AREA in changed.areas


def decide(
    event: str, before_sha: str, base_sha: str, ref: str = "", default_branch: str = ""
) -> bool:
    if event == "push" and on_default_branch(ref, default_branch):
        print(
            "a push to the default branch ships a tree its PR CI already tested; "
            "the weekly full suite covers main, so the backup leg does not run for this push"
        )
        return False
    return range_decides(event, before_sha, base_sha, _moved)


def main() -> int:
    return answer("a backup path", decide(*event_from_env()))


if __name__ == "__main__":
    sys.exit(main())
