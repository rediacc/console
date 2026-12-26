"""Port of `.ci/scripts/release/check-existing-release.sh`.

Version guard: refuses to publish a version that is already taken. Two probes, checked in this order: `git tag -l` (after `git fetch --tags`), then the R2 release manifests. Either hit is a hard failure.

THE R2 RELEASE MANIFEST IS THE VERSION SOURCE, NOT GITHUB (operator ruling ASKED:2026-12-19T10:54Z, "R2 manifest, retire GitHub Releases"). The twin asked `gh release view`; this port asks `cli/edge/manifest.json` and `cli/stable/manifest.json` on the public releases origin (`RELEASES_ORIGIN`, read with `curl` the way `check_edge_manifest`, `check_stable_manifest` and `order.live_manifest_version` read it, so no credential and no GitHub token is needed). No `gh` call remains here and `GITHUB_REPOSITORY` is no longer read.

WHAT THE MANIFESTS REFUSE. The stable manifest names a release that was sealed, tagged and promoted, so a stable version at or above the candidate refuses. The edge manifest is written by the stage upload BEFORE the seal (`release.local` runs `lock-check-seal` after `upload-cli-r2`, and a re-run of a stage that died before the seal is allowed to overwrite it), so an edge version EQUAL to the candidate is not a refusal here: the sentinel and the tag decide that case. An edge version ABOVE the candidate refuses, since the upload would move the edge pointer backwards.

A READ THAT CANNOT ANSWER REFUSES, NAMING ITS CAUSE. Only a 404 means "no manifest on that channel yet". A connection fault, a timeout, a missing `curl`, any other HTTP status, a body that is not JSON, a version that is missing or not `X.Y.Z` is a refusal printing which manifest and why, never "available" (worklist #38b045ed: the `gh` probe read an auth failure as a free version). A 5xx or connection fault is retried twice before it refuses.

FAIL CLOSED ON ANYTHING THAT WOULD LET A VERSION THROUGH. A manifest that names a version at or above the refusal line refuses whether or not it is signed (a forgery can only add a refusal there). But the answers that let a candidate pass, a LOWER version, an edge version equal to the candidate, and a 404 (no manifest), are the ones a forged manifest or a forged 404 would use to hide a published version, so each is trusted only when the manifest's signature verifies against the pinned release-manifest key (`sign_manifest.verify_data`). An unsigned or unverifiable manifest, and a 404, refuse naming the cause. The CD edge release's manifest is unsigned until the local release signs it, so a release cut right after one refuses until the edge manifest is signed.

`git fetch`/`git tag -l` are shelled out to the real binaries, not reimplemented. They run against whatever `origin` the process's cwd has configured -- exactly the twin's own two commands, same arguments -- so the differential test points `origin` at a disposable local bare repo rather than GitHub, the same "real git, fake remote" shape `rediacc_ci.release.resolve_backfill_commit`'s module docstring argues for plain `git` calls. The manifest read is the one call that needs the network, so THAT binary is the one the differential fakes on PATH (`curl`), never `git` itself, which stays real throughout.

REWORDED, NOT BYTE-IDENTICAL, on the missing-env-var paths and on the Release half (now the manifest half); every message of the tag half is copied byte-for-byte from the twin's own `echo` lines, which were already deliberately written (not a bash diagnostic wrapper).
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time

from rediacc_ci.dev import git_bounded
from rediacc_ci.release import sign_manifest
from rediacc_ci.well_known import RELEASES_ORIGIN

SELF = "rediacc_ci.release.check_existing_release"
CHANNELS = ("edge", "stable")
ATTEMPTS = 3
RETRY_WAIT_S = 5.0
CURL_TIMEOUT_S = 30
SEMVER = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")


class ManifestUnreadableError(Exception):
    """A manifest read that could not answer; the message names the manifest and the cause."""


def _triple(version: str) -> tuple[int, int, int] | None:
    match = SEMVER.match(version.strip())
    return (int(match[1]), int(match[2]), int(match[3])) if match else None


def _fetch_once(where: str, url: str) -> tuple[str | None, str, bool]:
    """(body, "", False) for a 200, (None, "", False) for a 404, (None, cause, transient) for a read that could not answer. A connection fault, a timeout and a 5xx are transient."""
    try:
        proc = subprocess.run(
            ["curl", "-sS", "--max-time", str(CURL_TIMEOUT_S), "-w", "\n%{http_code}", url],
            capture_output=True,
            text=True,
            check=False,
            timeout=CURL_TIMEOUT_S + 15,
        )
    except FileNotFoundError:
        return None, "%s: curl is not installed" % where, False
    except subprocess.TimeoutExpired:
        return None, "%s: no answer from %s within %ds" % (where, url, CURL_TIMEOUT_S + 15), True
    except OSError as exc:
        return None, "%s: curl could not be started: %s" % (where, exc), False
    if proc.returncode != 0:
        said = proc.stderr.strip() or "curl printed nothing"
        return None, "%s: curl exited %d: %s" % (where, proc.returncode, said), True
    body, _, status = proc.stdout.rpartition("\n")
    status = status.strip()
    if status == "404":
        return None, "", False
    if status != "200":
        return (
            None,
            "%s: %s answered HTTP %s" % (where, url, status or "(no status)"),
            status.startswith("5"),
        )
    return body, "", False


def read_manifest_version(channel: str) -> tuple[tuple[int, int, int], str] | None:
    """The `version` of the live `cli/<channel>/manifest.json` as ((major, minor, patch), untrusted), where `untrusted` is "" when the manifest's signature verifies (the version then comes from the signed payload) and otherwise why it does not; None when the channel has no manifest (HTTP 404). Raises `ManifestUnreadableError` naming the cause for every other outcome."""
    where = "cli/%s/manifest.json" % channel
    url = "%s/%s" % (RELEASES_ORIGIN, where)
    for attempt in range(1, ATTEMPTS + 1):
        body, cause, transient = _fetch_once(where, url)
        if not cause:
            break
        if not transient or attempt == ATTEMPTS:
            raise ManifestUnreadableError(cause)
        time.sleep(RETRY_WAIT_S)
    if body is None:
        return None
    try:
        data = json.loads(body)
    except ValueError as exc:
        raise ManifestUnreadableError("%s is not JSON (%s)" % (where, exc)) from None
    untrusted = ""
    try:
        data = sign_manifest.verify_data(data)
    except sign_manifest.ManifestError as exc:
        untrusted = str(exc)
    version = data.get("version") if isinstance(data, dict) else None
    named = _triple(version) if isinstance(version, str) else None
    if named is None:
        raise ManifestUnreadableError("%s names no X.Y.Z version (version: %r)" % (where, version))
    return named, untrusted


def manifest_findings(version: str) -> list[str]:
    """One line per reason `version` is not free according to the R2 manifests, or why a manifest could not be read. Empty means free."""
    candidate = _triple(version)
    if candidate is None:
        return [
            "VERSION %r is not X.Y.Z, so it cannot be placed against the release manifests"
            % version
        ]
    found: list[str] = []
    for channel in CHANNELS:
        try:
            named = read_manifest_version(channel)
        except ManifestUnreadableError as exc:
            found.append(
                "Could not tell whether v%s is taken, so the duplicate-publish check did NOT run: %s"
                % (version, exc)
            )
            continue
        where = "cli/%s/manifest.json" % channel
        if named is None:
            found.append(
                "%s does not exist (HTTP 404), and an absent manifest cannot be told from a forged 404, so v%s is not known free. Aborting to prevent duplicate publish."
                % (where, version)
            )
            continue
        release, untrusted = named
        shown = "%d.%d.%d" % release
        if channel == "stable" and release == candidate:
            found.append(
                "Release v%s already exists (%s names it). Aborting to prevent duplicate publish."
                % (version, where)
            )
        elif channel == "stable" and release > candidate:
            found.append(
                "%s names v%s, newer than v%s. Aborting to prevent duplicate publish."
                % (where, shown, version)
            )
        elif channel == "edge" and release > candidate:
            found.append(
                "%s names v%s, newer than v%s; publishing v%s would move the edge pointer backwards. Aborting to prevent duplicate publish."
                % (where, shown, version, version)
            )
        elif untrusted:
            found.append(
                "%s names v%s, which would let v%s through, but the manifest is not trusted (%s), so v%s is not known free. Aborting to prevent duplicate publish."
                % (where, shown, version, untrusted, version)
            )
    return found


def _require(name: str) -> str:
    value = os.environ.get(name)
    if not value:
        print(f"{SELF}: {name} must be set", file=sys.stderr)
        raise SystemExit(1)
    return value


def main(argv: list[str]) -> int:
    del argv
    version = _require("VERSION")

    fetch = git_bounded.run(
        ["git", "fetch", "--tags", "--quiet"],
        timeout=git_bounded.GIT_HOOKED_TIMEOUT_S,
        capture_output=True,
        text=True,
    )
    if fetch.returncode != 0:
        said = fetch.stderr.strip()
        if not said:
            # `--quiet` also hides the reason a fetched tag clashes with a local one, so the same fetch is repeated loudly once to learn it.
            loud = git_bounded.run(
                ["git", "fetch", "--tags"],
                timeout=git_bounded.GIT_HOOKED_TIMEOUT_S,
                capture_output=True,
                text=True,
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
    listed = git_bounded.run(
        ["git", "tag", "-l", tag], timeout=git_bounded.GIT_TIMEOUT_S, capture_output=True, text=True
    )
    if listed.returncode != 0:
        print(
            f"::error::git tag -l {tag} failed (exit {listed.returncode}), so the duplicate-publish check did NOT run: {listed.stderr.strip() or 'git printed nothing'}"
        )
        return listed.returncode or 1
    if listed.stdout.strip():
        print(f"::error::Git tag {tag} already exists. Aborting to prevent duplicate publish.")
        return 1

    # The R2 release manifests, not GitHub: a stable version at or above the candidate, or an edge version above it, refuses; an unreadable manifest refuses naming its cause.
    findings = manifest_findings(version)
    if findings:
        for line in findings:
            print(f"::error::{line}")
        return 1

    print(f"Version {tag} is available for publishing.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
