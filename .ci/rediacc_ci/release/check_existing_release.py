"""Port of `.ci/scripts/release/check-existing-release.sh`.

Version guard: refuses to publish a version whose tag or GitHub Release already exists. Two probes, `git tag -l` (after `git fetch --tags`) and `gh release view`; either hit is a hard failure, checked in that order.

BOTH EXTERNAL CALLS ARE SHELLED OUT TO THE REAL BINARIES, not reimplemented. `git fetch`/`git tag -l` run against whatever `origin` the process's cwd has configured -- exactly the twin's own two commands, same arguments -- so the differential test points `origin` at a disposable local bare repo rather than GitHub, the same "real git, fake remote" shape
`rediacc_ci.release.resolve_backfill_commit`'s module docstring argues for plain `git` calls. `gh release view` is the one call that needs GitHub's own API, so THAT binary is the one the differential fakes on PATH -- never `git` itself, which stays real throughout.

REWORDED, NOT BYTE-IDENTICAL, on the missing-env-var paths only; every other message here is copied byte-for-byte from the twin's own `echo` lines, which were already deliberately written (not a bash diagnostic wrapper).
"""

from __future__ import annotations

import os
import subprocess
import sys

from rediacc_ci.core import gh_retry

SELF = "rediacc_ci.release.check_existing_release"


def _require(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        print(f"{SELF}: {name} must be set", file=sys.stderr)
        raise SystemExit(1)
    return value


def main(argv: list[str]) -> int:
    del argv
    version = _require("VERSION")
    github_repository = _require("GITHUB_REPOSITORY")

    fetch = subprocess.run(
        ["git", "fetch", "--tags", "--quiet"], capture_output=True, text=True, check=False
    )
    if fetch.returncode != 0:
        said = fetch.stderr.strip()
        if not said:
            # `--quiet` also hides the reason a fetched tag clashes with a local one, so the same fetch is repeated loudly once to learn it.
            loud = subprocess.run(
                ["git", "fetch", "--tags"], capture_output=True, text=True, check=False
            )
            if loud.returncode == 0:
                # The first failure did not repeat, so the tags are fetched and the check goes on.
                fetch = loud
            else:
                said = (loud.stderr + loud.stdout).strip() or "git printed nothing"
        if fetch.returncode != 0:
            print(
                f"::error::git fetch --tags failed (exit {fetch.returncode}), so the duplicate-publish check did NOT run: {said}"
            )
            return fetch.returncode or 1
    if fetch.stderr.strip():
        # Capturing the fetch hides git's own stderr, so a successful fetch's notes are passed on to the job log.
        print(fetch.stderr.strip(), file=sys.stderr)

    tag = f"v{version}"
    listed = subprocess.run(["git", "tag", "-l", tag], capture_output=True, text=True, check=False)
    if listed.returncode != 0:
        print(
            f"::error::git tag -l {tag} failed (exit {listed.returncode}), so the duplicate-publish check did NOT run: {listed.stderr.strip() or 'git printed nothing'}"
        )
        return listed.returncode or 1
    if listed.stdout.strip():
        print(f"::error::Git tag {tag} already exists. Aborting to prevent duplicate publish.")
        return 1

    # A 5xx or connection fault is retried; a 404 ("release not found") is the expected answer and is not. A read that still fails TRANSIENTLY after the retries is NOT "no such release": the guard would wave a duplicate publish through on a GitHub outage, so it refuses loudly instead.
    view = gh_retry.gh(["release", "view", tag, "--repo", github_repository])
    if view.ok:
        print(f"::error::Release {tag} already exists. Aborting to prevent duplicate publish.")
        return 1
    if gh_retry.is_transient(view.stderr):
        print(
            f"::error::Could not tell whether Release {tag} exists, so the duplicate-publish "
            f"check did NOT run: {view.stderr.strip()}"
        )
        return 1

    print(f"Version {tag} is available for publishing.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
