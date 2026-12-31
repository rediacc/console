#!/usr/bin/env python3
"""Decide whether the `private/renet` gitlink moved in this push or pull request (PLAN-backup-program J9).

The answer feeds `renet_changed`, which runs the renet go (BTRFS tier) and integration jobs without `full_suite`. A push compares `$BEFORE_SHA` with HEAD, except a push to the default branch, which answers false: it ships a tree its pull request already tested (the rebase or fast-forward merge keeps the tree), and the nightly (`full_suite`) covers main. A pull request compares the merge base of `$BASE_SHA` and HEAD with HEAD. Any other event answers false.

Fail open: a branch-creating push, a missing or unreachable base, or a git failure answers true, so every renet leg runs rather than none. A gitlink diff needs only the two commits, no submodule checkout.

Writes `changed=<true|false>` to `$GITHUB_OUTPUT` when set, and prints it.
"""

from __future__ import annotations

import os
import subprocess
import sys
from typing import TYPE_CHECKING

from rediacc_ci.dev import git_bounded

if TYPE_CHECKING:
    from collections.abc import Callable

PATHSPEC = "private/renet"


def _git(*args: str) -> subprocess.CompletedProcess[str]:
    """One git call; a git that cannot be run answers rc 127, so every caller's fail-open rule still holds."""
    try:
        return git_bounded.run(
            ["git", *args], timeout=git_bounded.bound_for(args), capture_output=True, text=True
        )
    except OSError as exc:
        return subprocess.CompletedProcess(["git", *args], 127, "", str(exc))


def _has_commit(sha: str) -> bool:
    if _git("cat-file", "-e", f"{sha}^{{commit}}").returncode == 0:
        return True
    return _git("fetch", "--no-tags", "--filter=blob:none", "origin", sha).returncode == 0


def moved(base: str, *paths: str) -> bool:
    """True when one of `paths` differs between `base` and HEAD, and on anything git cannot decide."""
    if not _has_commit(base):
        print(f"::warning::base '{base}' unavailable, so it counts as changed")
        return True
    return _git("diff", "--quiet", base, "HEAD", "--", *paths).returncode != 0


def _moved(base: str) -> bool:
    return moved(base, PATHSPEC)


def on_default_branch(ref: str, default_branch: str) -> bool:
    """True for a push whose ref is the repository's default branch; an unset ref or default never matches, so the decision stays fail-open."""
    return bool(ref) and bool(default_branch) and ref == f"refs/heads/{default_branch}"


def range_decides(
    event: str, before_sha: str, base_sha: str, moved_since: Callable[[str], bool]
) -> bool:
    """Ask `moved_since` with the base of this push or pull request. No base to compare with answers true, any other event false."""
    if event == "push":
        if before_sha.strip("0") == "":
            print("a push that creates the branch has no base, so it counts as changed")
            return True
        return moved_since(before_sha)
    if event == "pull_request":
        if not base_sha or not _has_commit(base_sha):
            print(f"::warning::base '{base_sha}' unavailable, so it counts as changed")
            return True
        mb = _git("merge-base", base_sha, "HEAD")
        if mb.returncode != 0 or not mb.stdout.strip():
            # Comparing against the base tip instead would call a pull request changed whenever main moved the path after the branch point.
            print(f"::warning::no merge base with '{base_sha}', so it counts as changed")
            return True
        return moved_since(mb.stdout.strip())
    return False


def decide(
    event: str, before_sha: str, base_sha: str, ref: str = "", default_branch: str = ""
) -> bool:
    if event == "push" and on_default_branch(ref, default_branch):
        print(
            "a push to the default branch ships a tree its PR CI already tested; "
            "the nightly covers main, so no renet leg runs for this push"
        )
        return False
    return range_decides(event, before_sha, base_sha, _moved)


def answer(what: str, changed: bool) -> int:
    """Print the answer and hand it to the later steps and jobs."""
    print(f"{what} changed in this {os.environ.get('EVENT_NAME', 'event')}: {str(changed).lower()}")
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a", encoding="utf-8") as fh:
            fh.write(f"changed={str(changed).lower()}\n")
    return 0


def event_from_env() -> tuple[str, str, str, str, str]:
    """(event, before, base, ref, default branch), as the steps of ci.yml set them."""
    return (
        os.environ.get("EVENT_NAME", ""),
        os.environ.get("BEFORE_SHA", ""),
        os.environ.get("BASE_SHA", ""),
        os.environ.get("REF", ""),
        os.environ.get("DEFAULT_BRANCH", ""),
    )


def main() -> int:
    return answer(PATHSPEC, decide(*event_from_env()))


if __name__ == "__main__":
    sys.exit(main())
