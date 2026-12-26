#!/usr/bin/env python3
"""Port of `.ci/scripts/deploy/promote-r2-to-stable.sh`, with the transfer made server-side (operator ruling 2026-09-26).

The soak-gated promotion: copies every R2 release channel from `edge/` to `stable/` in two phases, metadata last. Driven by `promote-stable.yml` after the 7-day soak. The hotfix lane that skips the soak is `rediacc_ci.deploy.promote_r2_to_stable_hotfix`.

WHY TWO PHASES, carried over from the twin's header because it is the reason this file exists rather than a second copy of the hotfix: a package manager decides "there is a new version" from METADATA and then fetches the bytes that metadata names. Uploading everything at once lets a client see the new-version signal minutes before the binaries land, which surfaces as 404s and
"Mirror sync in progress?". Phase 1 uploads bytes; phase 2 uploads metadata, and within phase 2 the signing/hashing metadata goes AFTER the metadata it hashes, so a Release/InRelease hash can never disagree with the bytes on R2.
The port keeps that order with server-side copies in place of uploads, and each phase finishes before the next starts.

-----------------------------------------------------------------------------
THE BYTES NEVER LEAVE R2
-----------------------------------------------------------------------------
The twin downloads each `<dir>/edge/` tree to the runner and syncs it back up to `<dir>/stable/`. With about 67 GB of release history under the five trees (2026-09-25) that took hours and could outlive the job's minted R2 token. This port copies server-side with one `aws s3api copy-object` per object; `r2_promote`'s docstring carries the plan, the reason `aws s3 cp/sync` cannot do an s3-to-s3 copy on R2, the metadata the copies carry and R2's CopyObject size limit. The phase filters below are the twin's, evaluated with aws-cli's rule (`r2_promote.keep`) against the edge listing instead of being handed to `aws s3 sync`.

The four channel pointers (`cli/install.sh`, `cli/install.ps1`, `rpm/rediacc.repo`, `archlinux/rediacc.conf`) are excluded from every phase, fetched from edge, stamped for stable (`channel_stamp`) and uploaded AFTER phase 2 (`r2_promote.POINTERS_GO_LAST` says why). They are the only objects the runner downloads.

-----------------------------------------------------------------------------
WHAT CHANGED AGAINST THE TWIN, BY NAME
-----------------------------------------------------------------------------
  1. A FILE EXCLUDED IN PHASE 1 AND NAMED BY NO PHASE-2 INCLUDE IS STILL NEVER
     PROMOTED (`cli/edge/latest-linux.yml` against `--exclude 'latest*.yml'`,
     `rpm/edge/repodata/comps.xml` against `--exclude 'repodata/*'`). The twin
     purged such files anyway, because it built the purge list from its
     download. The port builds it from the stable LISTING taken after the copy,
     so it purges only what was promoted, and refuses (`INCOMPLETE:`) when a
     promoted key is missing from that listing.
     `PHASE_FILTERED_FILES_ARE_NEVER_PROMOTED` / `PURGE_LIST_IS_BUILT_FROM_THE_STABLE_LISTING`.
  2. The `VACUOUS:` floor runs on the edge listing BEFORE anything is copied (the twin counted after uploading).
  3. There is no fixed `/tmp/promote-<dir>` stage any more, so nothing a failed run leaves behind can be promoted by the next one. The pointer stage is a fresh `mkdtemp` per run, removed on exit.
  4. The purge order is the edge listing's key order, not `find`'s directory order.
  5. STABLE HOLDS ONLY WHAT THIS RUN PROMOTED (operator ruling 2026-10-06, "Current version only"). After a package tree (`apt`, `rpm`, `apk`, `archlinux`) is copied, its pointers written and its stable listing has shown every promoted key, every other `<dir>/stable/` object is deleted (`r2_promote.prune_tree`): older releases' packages and the content-hashed rpm `repodata/` files no
     `repomd.xml` names any more. Copy first, delete second, so the stable index never names a missing file. `cli/stable/` is not pruned. `STABLE_PACKAGE_TREES_ARE_PRUNED_TO_THE_PROMOTE`.
  6. A SNAPSHOT PROMOTE COPIES THE SELECTED VERSION'S PACKAGES ONLY. Edge keeps the packages of every promotion candidate (`upload_repos_to_r2`'s prune), so `<dir>/edge/` can hold several versions; phase 1 copies only the package files the snapshot's marker names for the tree (`Sources.only`), and the prune then leaves stable holding exactly that version. `SNAPSHOT_BYTES_ARE_THE_MARKERS_PACKAGES`.

`$EP` IS UNQUOTED IN THE TWIN, so bash word-splits it into `--endpoint-url` and the endpoint; `r2_promote.endpoint_args` reproduces the split.

-----------------------------------------------------------------------------
FOUR `${VAR:?msg}` GUARDS, ONE DIVERGENCE
-----------------------------------------------------------------------------
bash's own refusal names the bash FILE and a bash LINE NUMBER and then the twin's message, which already begins with the script name. This port prints the `VAR: msg` half, on the same stream, with the same exit status 1. The ORDER is kept, and `require_cmd aws` runs BEFORE all four.

`EDGE_VERSION` names the selected version: the closing log line, and the channel snapshot the promote reads (see above). A port that treated it as optional would print `edge v -> stable` on a run the twin refuses outright.

-----------------------------------------------------------------------------
THE SELECTED VERSION'S CHANNEL SNAPSHOT (PLAN-plan-per-pr-loop R2 follow-up)
-----------------------------------------------------------------------------
`EDGE_VERSION` is the version `check_soak_period` SELECTED, which is usually older than the newest edge. When `snapshots/v<EDGE_VERSION>/` holds a complete snapshot (`channel_snapshot`), every tree's metadata and pointers are copied from it instead of from `<dir>/edge/`, `cli`'s binaries from `cli/v<EDGE_VERSION>/`, and the package bytes still from `<dir>/edge/`. Before any write the snapshot is verified: its `.complete` marker exists,
every metadata key the marker names is listed, and every package the marker names is still in its `<dir>/edge/` tree with the size it had at release time (retention may have pruned it). Any failure refuses with the reason and writes nothing. A version with NO snapshot (released before snapshots existed) is promoted from the live edge trees as before; `check_soak_period` only lets that happen for the newest edge, whose metadata those trees carry.

NOTHING HERE REACHES R2 OR CLOUDFLARE IN A TEST: `.ci/rediacc_ci/tests/test_deploy_promote_r2_to_stable.py` puts recording fakes for `aws` and `curl` on a scratch PATH over an on-disk bucket fixture.
"""

from __future__ import annotations

import dataclasses
import datetime
import json
import math
import os
import re
import shutil
import sys
import tempfile
from typing import TYPE_CHECKING

from rediacc_ci import well_known
from rediacc_ci.core import awscli, common, gh_retry, ghx
from rediacc_ci.deploy import cf_purge_urls, channel_snapshot, channel_stamp, r2_promote

if TYPE_CHECKING:
    from collections.abc import Callable

# This module's own dotted name, the prefix of every diagnostic it prints (the same name `python3 -m` runs it by). A literal, because `__name__` is `__main__` under `-m`.
SELF = "rediacc_ci.deploy.promote_r2_to_stable"

# `for dir in cli apt rpm apk archlinux` (twin :68). ORDER MATTERS to the call log and the purge list.
CHANNEL_DIRS = ("cli", "apt", "rpm", "apk", "archlinux")

BUCKET = r2_promote.BUCKET
PUBLIC_HOST = r2_promote.PUBLIC_HOST
CC_MUTABLE = r2_promote.CC_MUTABLE

# `META_EXCLUDES` (twin :95-105), flattened to the argv order the twin expands it into. EVERY PAIR AND ITS POSITION MATTERS: `r2_promote.keep` applies include and exclude rules in order with the last match winning, as aws-cli does, so a reordered list is a different filter even when the set is identical.
#
# THE `*/` FORMS FIX A DEFECT THE TWIN HAD (#51ea3682); the twin carries them too since #62a2846b, so its patterns read the same. aws-cli matches a pattern against the WHOLE key relative to the tree, so the twin's bare `Packages*`, `Release*`, `InRelease`, `APKINDEX.tar.gz`, `rediacc.db` and `rediacc.files` matched only a file at the TOP of a tree, and none of them sits there: R2 holds `apt/edge/dists/stable/InRelease`, `apt/edge/dists/stable/main/binary-amd64/Packages`, `apk/edge/<arch>/APKINDEX.tar.gz` and `archlinux/edge/<arch>/rediacc.db` (listed 2026-10-02).
# So apt's signed metadata, APKINDEX and the bare pacman db were copied in phase 1, beside the packages they hash, and the "bytes before metadata" order held only for rpm, cli and the `*.db.tar.gz` names. Each bare name now has a `*/<name>` twin (`*` crosses `/`), here and in `PHASE_TWO`, and the channel snapshot's definition of metadata is this list.
META_EXCLUDES: tuple[str, ...] = (
    "--exclude",
    "Packages*",
    "--exclude",
    "*/Packages*",
    "--exclude",
    "Release*",
    "--exclude",
    "*/Release*",
    "--exclude",
    "InRelease",
    "--exclude",
    "*/InRelease",
    "--exclude",
    "repodata/*",
    "--exclude",
    "APKINDEX.tar.gz",
    "--exclude",
    "*/APKINDEX.tar.gz",
    "--exclude",
    "*.db.tar.gz",
    "--exclude",
    "*.files.tar.gz",
    "--exclude",
    "rediacc.db",
    "--exclude",
    "*/rediacc.db",
    "--exclude",
    "rediacc.files",
    "--exclude",
    "*/rediacc.files",
    "--exclude",
    "latest*.yml",
    "--exclude",
    "latest.json",
    "--exclude",
    "manifest.json",
    "--exclude",
    "install.sh",
    "--exclude",
    "install.ps1",
    "--exclude",
    "*.repo",
    "--exclude",
    "*.conf",
    "--exclude",
    "rediacc-cli-latest.tgz",
    "--exclude",
    "versions.json",
)

# Phase 2, per directory, as an ORDERED tuple of filter argv fragments (twin :112-158). One fragment is one phase, finished before the next starts, so the length of a directory's tuple is how many phase-2 steps it takes: `apt` and `rpm` make two because their signing metadata hashes their listing metadata, `apk`, `archlinux` and `cli` make one. A directory absent from this table would make none, and
# none is absent today.
PHASE_TWO: dict[str, tuple[tuple[str, ...], ...]] = {
    # 2a: Packages / Packages.gz (hashes of the .deb files phase 1 uploaded). 2b: Release / InRelease / Release.gpg (hashes of phase 2a).
    "apt": (
        ("--exclude", "*", "--include", "Packages*", "--include", "*/Packages*"),
        (
            "--exclude",
            "*",
            "--include",
            "Release*",
            "--include",
            "*/Release*",
            "--include",
            "InRelease",
            "--include",
            "*/InRelease",
        ),
    ),
    # 2a: primary / filelists / other (hashed by 2b's repomd). 2b: repomd.xml + signatures + rediacc.repo (the channel pointer).
    # THE `repodata/*<name>*` FORMS (2026-10-06): createrepo names these files `<sha256>-primary.xml.gz` (listed in rpm/edge/repodata/ 2026-10-06), so the bare `repodata/primary*` matched none of them and the soak-gated promote never copied them: stable's new repomd.xml named files that only an earlier run had left behind. With stable now pruned to what the promote copies, that would have broken `dnf` on stable.
    "rpm": (
        (
            "--exclude",
            "*",
            "--include",
            "repodata/*primary*",
            "--include",
            "repodata/*filelists*",
            "--include",
            "repodata/*other*",
        ),
        ("--exclude", "*", "--include", "repodata/repomd.xml*", "--include", "*.repo"),
    ),
    # APKINDEX references the .apk files in the same directory (phase 1).
    "apk": (("--exclude", "*", "--include", "APKINDEX.tar.gz", "--include", "*/APKINDEX.tar.gz"),),
    # .db/.files reference the .pkg.tar.zst in the same directory (phase 1).
    "archlinux": (
        (
            "--exclude",
            "*",
            "--include",
            "*.db.tar.gz",
            "--include",
            "*.files.tar.gz",
            "--include",
            "rediacc.db",
            "--include",
            "*/rediacc.db",
            "--include",
            "rediacc.files",
            "--include",
            "*/rediacc.files",
            "--include",
            "*.conf",
        ),
    ),
    # manifest + latest.json + the re-baked install scripts.
    "cli": (
        (
            "--exclude",
            "*",
            "--include",
            "manifest.json",
            "--include",
            "latest.json",
            "--include",
            "install.sh",
            "--include",
            "install.ps1",
            "--include",
            "versions.json",
        ),
    ),
}

# The per-directory channel pointers and their stamps, shared with the hotfix sibling (#b22efec4). `cli` rewrites two files, `rpm` and `archlinux` one each, `apt` and `apk` none.
INSTALL_SED = channel_stamp.INSTALL_SED
CHANNEL_SED = channel_stamp.CHANNEL_SED
REWRITES = channel_stamp.REWRITES

# THE STABLE RECORD (PLAN-release-notes D9). `cli/stable/history.json` is a list of `{version, promoted_at}` rows, one per version a promote put on stable, oldest first. It exists on stable only: it is written by `record_stable` after a promote has landed, never copied from edge, so `HISTORY_EXCLUDE` keeps it out of every copy phase (the soak lane's phase 1, and the hotfix lane's catch-all) even if an edge tree ever held a file of that name.
HISTORY_NAME = "history.json"
# Compare-and-swap attempts for one record update before it fails loudly.
HISTORY_CAS_ATTEMPTS = 5
HISTORY_KEY = "cli/stable/" + HISTORY_NAME
HISTORY_EXCLUDE: tuple[str, ...] = ("--exclude", HISTORY_NAME)
STABLE_HISTORY_IS_NEVER_COPIED_FROM_EDGE = True

# The four `${VAR:?msg}` guards (twin :58-61), in order, as (name, message).
REQUIRED_ENV: tuple[tuple[str, str], ...] = (
    ("AWS_ACCESS_KEY_ID", "%s: AWS_ACCESS_KEY_ID must be set" % SELF),
    ("AWS_SECRET_ACCESS_KEY", "%s: AWS_SECRET_ACCESS_KEY must be set" % SELF),
    ("CLOUDFLARE_R2_ENDPOINT", "%s: CLOUDFLARE_R2_ENDPOINT must be set" % SELF),
    ("EDGE_VERSION", "%s: EDGE_VERSION must be set" % SELF),
)

# The named facts in the module docstring, as constants so a test can assert each by name.
PHASE_FILTERED_FILES_ARE_NEVER_PROMOTED = True
STABLE_PACKAGE_TREES_ARE_PRUNED_TO_THE_PROMOTE = r2_promote.PRUNE_IS_COPY_THEN_DELETE
SNAPSHOT_BYTES_ARE_THE_MARKERS_PACKAGES = True
PURGE_LIST_IS_BUILT_FROM_THE_STABLE_LISTING = True
BULK_IS_SERVER_SIDE = r2_promote.BULK_IS_SERVER_SIDE


class MissingEnvError(Exception):
    """One `${VAR:?msg}` firing. Exit 1, message on stderr, nothing else runs."""

    def __init__(self, name: str, message: str) -> None:
        super().__init__("%s: %s" % (name, message))
        self.name = name
        self.message = message


class BashExitError(Exception):
    """A run that ends with `code`, its explanation already printed."""

    def __init__(self, code: int) -> None:
        super().__init__("set -e: exit %d" % code)
        self.code = code


def environment() -> dict[str, str]:
    """Every variable this module reads, ONE `os.environ.get` PER NAME.

    NOT `dict(os.environ)`: `check:ci-python-env-registry` derives a module's declared inputs from literal `os.environ` reads in its AST, and a materialised copy is invisible to it.
    """
    return {
        "AWS_ACCESS_KEY_ID": os.environ.get("AWS_ACCESS_KEY_ID", ""),
        "AWS_SECRET_ACCESS_KEY": os.environ.get("AWS_SECRET_ACCESS_KEY", ""),
        "CLOUDFLARE_R2_ENDPOINT": os.environ.get("CLOUDFLARE_R2_ENDPOINT", ""),
        "EDGE_VERSION": os.environ.get("EDGE_VERSION", ""),
        # `${CLOUDFLARE_ZONE_ID:-}` (twin :180): unset and empty are one argument.
        "CLOUDFLARE_ZONE_ID": os.environ.get("CLOUDFLARE_ZONE_ID", ""),
        # Seconds between transfer retries; tests set 0. Not in the twin (Rule T retry, #4175e786).
        "PROMOTE_RETRY_DELAY_S": os.environ.get("PROMOTE_RETRY_DELAY_S", "10"),
    }


def require_env(env: dict[str, str]) -> dict[str, str]:
    """The four guards, in the twin's order. Raises on the FIRST missing or empty one."""
    values: dict[str, str] = {}
    for name, message in REQUIRED_ENV:
        value = env.get(name, "")
        if not value:
            raise MissingEnvError(name, message)
        values[name] = value
    return values


def endpoint_args(endpoint: str) -> list[str]:
    """`$EP` unquoted (twin :65)."""
    return r2_promote.endpoint_args(endpoint)


def phases(dir_name: str) -> tuple[tuple[str, ...], ...]:
    """Phase 1 (`META_EXCLUDES`, then `HISTORY_EXCLUDE`) then the directory's phase-2 arms, in order. Every phase-2 arm opens with `--exclude *`, so the history record is kept out of those by construction."""
    return (META_EXCLUDES + HISTORY_EXCLUDE, *PHASE_TWO.get(dir_name, ()))


def channel_url(dir_name: str, relative: str) -> str:
    """`https://releases.rediacc.com/<dir>/stable/<relative>` (twin :168)."""
    return r2_promote.channel_url(dir_name, relative)


def normalise_version(version: str) -> str:
    """`v1.2.3` and `1.2.3` are one version; the record keeps the manifest's bare form."""
    return version.strip().removeprefix("v")


def now_utc() -> str:
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_history(text: str) -> list[dict[str, str]]:
    """The rows of a `history.json` text; empty text is no history. Raises ValueError (or TypeError for a non-list) on anything that is not a list of `{version, promoted_at}` objects, so a damaged record is refused rather than overwritten."""
    if not text.strip():
        return []
    rows = json.loads(text)
    if not isinstance(rows, list):
        raise TypeError("expected a JSON list of {version, promoted_at} rows")
    parsed: list[dict[str, str]] = []
    for row in rows:
        if not isinstance(row, dict) or not row.get("version") or not row.get("promoted_at"):
            raise ValueError("expected {version, promoted_at} per row, got %r" % (row,))
        parsed.append(
            {
                "version": normalise_version(str(row["version"])),
                "promoted_at": str(row["promoted_at"]),
            }
        )
    return parsed


def append_row(
    rows: list[dict[str, str]], version: str, promoted_at: str
) -> tuple[list[dict[str, str]], bool]:
    """`rows` with one `{version, promoted_at}` appended, and whether it was. A version already in the record appends nothing: a repeat promote (a rerun, a hotfix after the soak lane) keeps the first `promoted_at`."""
    wanted = normalise_version(version)
    if any(row["version"] == wanted for row in rows):
        return rows, False
    return [*rows, {"version": wanted, "promoted_at": promoted_at}], True


def render_history(rows: list[dict[str, str]]) -> str:
    return json.dumps(rows, indent=2) + "\n"


def read_history(
    run: r2_promote.Transfers, stage_root: str
) -> tuple[list[dict[str, str]], str | None]:
    """The stable record and the ETag of the exact bytes read (None, with no rows, when `cli/stable/history.json` does not exist yet), so the write can be conditional on nothing having changed since. Raises `PromoteError(1)` for a record that does not parse."""
    target = os.path.join(stage_root, HISTORY_NAME)
    etag = run.get_with_etag(HISTORY_KEY, target)
    if etag is None:
        return [], None
    with open(target, encoding="utf-8") as handle:
        text = handle.read()
    try:
        return parse_history(text), etag
    except (TypeError, ValueError) as exc:
        print(
            "%s: %s is not a valid record, left untouched: %s" % (run.self_name, HISTORY_KEY, exc),
            file=sys.stderr,
        )
        raise r2_promote.PromoteError(1) from exc


def write_history(
    run: r2_promote.Transfers, rows: list[dict[str, str]], stage_root: str, etag: str | None
) -> bool:
    """Compare-and-swap: write `rows` only if the record is still the version `etag` names. False means a concurrent writer (the soak promote and the hotfix publish both read-modify-write this one object) changed it first and nothing was written."""
    target = os.path.join(stage_root, "history-out.json")
    with open(target, "w", encoding="utf-8") as handle:
        handle.write(render_history(rows))
    return run.put_if_match(target, HISTORY_KEY, etag)


def update_history(
    run: r2_promote.Transfers,
    merge: Callable[[list[dict[str, str]]], tuple[list[dict[str, str]], int]],
    stage_root: str,
) -> int:
    """Read the record, apply `merge` (rows -> (rows, number added)) and write it back with compare-and-swap. On a lost race the record is re-read and the merge re-applied, up to `HISTORY_CAS_ATTEMPTS` times, so a version a concurrent writer added is kept; exhausting them raises `PromoteError(1)` rather than dropping a version. A merge that adds nothing writes nothing."""
    for attempt in range(1, HISTORY_CAS_ATTEMPTS + 1):
        rows, etag = read_history(run, stage_root)
        merged, added = merge(rows)
        if not added:
            return 0
        if write_history(run, merged, stage_root, etag):
            return added
        print(
            "%s: %s changed under the write, re-reading (%d/%d)"
            % (run.self_name, HISTORY_KEY, attempt, HISTORY_CAS_ATTEMPTS),
            file=sys.stderr,
            flush=True,
        )
    print(
        "%s: %s still changing after %d attempts; the stable record was not updated"
        % (run.self_name, HISTORY_KEY, HISTORY_CAS_ATTEMPTS),
        file=sys.stderr,
    )
    raise r2_promote.PromoteError(1)


def record_stable(run: r2_promote.Transfers, version: str, promoted_at: str = "") -> bool:
    """Append `version` to the stable record after its promote has landed. Returns whether a row was added; a version already recorded writes nothing. It prints nothing to stdout, so the promote's own stdout is unchanged; a lost CAS race prints its `re-reading (n/5)` line to stderr."""
    stage_root = tempfile.mkdtemp(prefix="promote-history-")
    stamp = promoted_at or now_utc()

    def merge(rows: list[dict[str, str]]) -> tuple[list[dict[str, str]], int]:
        merged, added = append_row(rows, version, stamp)
        return merged, int(added)

    try:
        return bool(update_history(run, merge, stage_root))
    finally:
        shutil.rmtree(stage_root, ignore_errors=True)


def stable_since(rows: list[dict[str, str]], edge_version: str) -> str:
    """The oldest recorded stable version at or above `edge_version`, or "" when none is (D9)."""

    def key(version: str) -> tuple[int, ...]:
        return tuple(int(part) for part in normalise_version(version).split("."))

    wanted = key(edge_version)
    later = [row["version"] for row in rows if key(row["version"]) >= wanted]
    return min(later, key=key) if later else ""


def _flush() -> None:
    """Empty Python's own buffers before a child inherits the descriptor, so `Promoting ...` lands before the child's output."""
    sys.stdout.flush()
    sys.stderr.flush()


def _run(argv: list[str], **kwargs) -> int:
    """One command with BOTH streams inherited."""
    _flush()
    return awscli.run(argv, **kwargs).returncode


def verify_snapshot(
    version: str, run: r2_promote.Transfers, stage_root: str
) -> tuple[int, dict[str, int]] | None:
    """The snapshot of `version`, verified per the module docstring. Returns its metadata count and the marker's packages (channel-relative key -> size), or None when the version has no snapshot at all. Raises `channel_snapshot.SnapshotError` for a partial or stale one."""
    root = channel_snapshot.prefix(version)
    listed = {obj.rel for obj in run.list_tree(root)}
    if not listed:
        return None
    if channel_snapshot.MARKER not in listed:
        raise channel_snapshot.SnapshotError(
            "%s holds %d object(s) but no %s marker: a partial snapshot, not promoted"
            % (root, len(listed), channel_snapshot.MARKER)
        )
    target = os.path.join(stage_root, "snapshot-marker.json")
    run.get(channel_snapshot.marker_key(version), target)
    with open(target, encoding="utf-8") as handle:
        metadata, packages = channel_snapshot.parse_marker(handle.read(), version)
    absent = [key for key in metadata if key not in listed]
    if absent:
        raise channel_snapshot.SnapshotError(
            "%s names %d metadata object(s) the snapshot does not hold: %s"
            % (channel_snapshot.marker_key(version), len(absent), ", ".join(absent[:10]))
        )
    for dir_name in CHANNEL_DIRS:
        wanted = {
            key[len(dir_name) + 1 :]: size
            for key, size in packages.items()
            if key.startswith(dir_name + "/")
        }
        if not wanted:
            continue
        edge = {obj.rel: obj.size for obj in run.list_tree(r2_promote.tree(dir_name, "edge"))}
        gone = [rel for rel, size in wanted.items() if edge.get(rel) != size]
        if gone:
            raise channel_snapshot.SnapshotError(
                "%d package(s) the v%s snapshot hashes are not in %s with their release-time size "
                "(pruned by retention, or rewritten since): %s"
                % (len(gone), version, r2_promote.tree(dir_name, "edge"), ", ".join(gone[:10]))
            )
    return len(metadata), packages


def snapshot_packages(packages: dict[str, int], dir_name: str) -> frozenset[str]:
    """The rels under `<dir_name>/` the snapshot marker names as packages: the bytes a snapshot promote copies for that tree."""
    head = dir_name + "/"
    return frozenset(key[len(head) :] for key in packages if key.startswith(head))


def _promote_dirs(endpoint: str, version: str = "") -> list[str]:
    """The `for dir in cli apt rpm apk archlinux` loop. Returns the purge URLs. With `version` set, each tree's metadata comes from that version's channel snapshot when one exists."""
    run = r2_promote.Transfers(SELF, endpoint, float(environment()["PROMOTE_RETRY_DELAY_S"] or "0"))
    stage_root = tempfile.mkdtemp(prefix="promote-pointers-")
    urls: list[str] = []
    try:
        verified = verify_snapshot(version, run, stage_root) if version else None
        if verified is not None:
            print(
                "Channel snapshot: %s (%d metadata object(s), packages verified in the edge trees)"
                % (channel_snapshot.prefix(version), verified[0])
            )
        for dir_name in CHANNEL_DIRS:
            if verified is None:
                print("Promoting %s/edge/ -> %s/stable/ (2-phase)" % (dir_name, dir_name))
                _flush()
                urls += r2_promote.promote_tree(dir_name, phases(dir_name), stage_root, run)
                continue
            sources = channel_snapshot.sources(version, dir_name)
            if dir_name in r2_promote.PACKAGE_TREES:
                # The selected version's packages only; see SNAPSHOT_BYTES_ARE_THE_MARKERS_PACKAGES.
                sources = dataclasses.replace(
                    sources, only=snapshot_packages(verified[1], dir_name)
                )
            print(
                "Promoting %s v%s (bytes %s, metadata %s) -> %s/stable/ (2-phase)"
                % (dir_name, version, sources.bytes_prefix, sources.metadata_prefix, dir_name)
            )
            _flush()
            urls += r2_promote.promote_tree(dir_name, phases(dir_name), stage_root, run, sources)
    except channel_snapshot.SnapshotError as exc:
        print("%s: %s" % (SELF, exc), file=sys.stderr)
        raise BashExitError(1) from exc
    except r2_promote.PromoteError as exc:
        raise BashExitError(exc.status) from exc
    finally:
        shutil.rmtree(stage_root, ignore_errors=True)
    return urls


def _purge(urls: list[str], zone: str) -> None:
    """`printf '%s\\n' "${PURGE_URLS[@]}" | cf-purge-urls.sh --zone <zone>` (twin :178-181), run in process through `cf_purge_urls.purge`: the script's status is the run's, and its output lands on this process's own streams. An UNSET zone is an EMPTY zone, and the purge refuses it after the promotion has happened, which is the twin's stated design."""
    payload = "".join(url + "\n" for url in urls)
    _flush()
    status = cf_purge_urls.purge(zone, payload)
    _flush()
    if status:
        raise BashExitError(status)


# ---- the one-shot backfill (PLAN-release-notes D9, box RN7) ---------------------------------------------------------------
#
# `--backfill [--dry-run] [--limit N]` writes the history the successful `cd-release-stable.yml` runs can PROVE. Each run's promoted version is the line `promote_r2_to_stable` itself prints, `R2 promotion complete: edge vX -> stable`, read from the run's log; a run whose log is gone (GitHub keeps logs for a limited time) or that prints no such line is counted as unreadable and writes no row, so the page marks the versions it never saw as unknown, not as never-stable; any other log read failure (rate limit, auth, network) stops the backfill with exit 2 and writes nothing. The row's `promoted_at` is the run's last update. The newest row is cross-checked against the version the Latest Release names (the release `mark_production` moves), and a disagreement exits 1 whether or not the record is written. An existing row always wins over a found one, so a rerun adds nothing.
BACKFILL_WORKFLOW = "cd-release-stable.yml"
BACKFILL_RUN_LIMIT = 200
PROMOTED_LINE = re.compile(r"R2 promotion complete: edge v?(\d+\.\d+\.\d+) -> stable")


@dataclasses.dataclass(frozen=True)
class StableRun:
    """A successful `cd-release-stable.yml` run: its id and when it last updated."""

    run_id: int
    finished_at: str


def parse_promoted_version(log: str) -> str:
    """The version a run's log says it promoted, or "" when the log holds no promote line (a run that skipped, or whose log is gone). The LAST line wins: a rerun attempt appends beside the first."""
    found = PROMOTED_LINE.findall(log or "")
    return found[-1] if found else ""


def evidence_rows(
    runs: list[StableRun], read_log: Callable[[int], str | None]
) -> tuple[list[dict[str, str]], list[int]]:
    """(rows, unreadable run ids): one `{version, promoted_at}` per promoted version the logs prove, oldest first. A version two runs promoted keeps its FIRST run's time (the same rule `append_row` applies to a repeat promote)."""
    found: dict[str, str] = {}
    unreadable: list[int] = []
    for run in sorted(runs, key=lambda r: (r.finished_at, r.run_id)):
        version = parse_promoted_version(read_log(run.run_id) or "")
        if not version:
            unreadable.append(run.run_id)
            continue
        found.setdefault(normalise_version(version), run.finished_at)
    rows = [{"version": v, "promoted_at": at} for v, at in found.items()]
    return sorted(rows, key=lambda row: (row["promoted_at"], row["version"])), unreadable


def merge_backfill(
    existing: list[dict[str, str]], found: list[dict[str, str]]
) -> tuple[list[dict[str, str]], int]:
    """`existing` plus every found row whose version it lacks, ordered by `promoted_at`, and how many were added. An existing row is never replaced."""
    merged = list(existing)
    added = 0
    for row in found:
        merged, new = append_row(merged, row["version"], row["promoted_at"])
        added += int(new)
    return sorted(merged, key=lambda row: (row["promoted_at"], row["version"])), added


def _gh_text(args: list[str]) -> str | None:
    result = gh_retry.gh(args, timeout=180.0)
    return result.stdout if result.ok else None


def list_stable_runs(limit: int) -> list[StableRun] | None:
    """The successful runs of the stable workflow, newest first as GitHub lists them; None when the list cannot be read."""
    text = _gh_text(
        [
            "run",
            "list",
            "--repo",
            well_known.GH_REPO,
            "--workflow",
            BACKFILL_WORKFLOW,
            "--status",
            "success",
            "--limit",
            str(limit),
            "--json",
            "databaseId,updatedAt",
        ]
    )
    if text is None:
        return None
    try:
        return [
            StableRun(int(row["databaseId"]), str(row["updatedAt"])) for row in json.loads(text)
        ]
    except (ValueError, KeyError, TypeError):
        return None


class LogReadError(RuntimeError):
    """A run log that could not be read for a reason other than GitHub no longer holding it (rate limit, auth, network)."""


# What `gh run view --log` says for a log GitHub no longer holds. Any other failure is a LogReadError, so a
# transient error never turns a readable run into an unreadable one and drops its version (review f824edf2.1).
_LOG_GONE_MARKERS = ("not found", "http 404", "http 410", "expired", "no longer available")


def read_run_log(run_id: int) -> str | None:
    """The log of one run, or None when GitHub no longer has it. Raises LogReadError for any other failure."""
    result = gh_retry.gh(
        ["run", "view", str(run_id), "--repo", well_known.GH_REPO, "--log"], timeout=180.0
    )
    if result.ok:
        return result.stdout
    lowered = (result.stderr or "").lower()
    if result.failure == ghx.FAILURE_FAILED and any(m in lowered for m in _LOG_GONE_MARKERS):
        return None
    raise LogReadError(
        "run %d: gh run view --log failed (%s): %s"
        % (run_id, result.failure, (result.stderr or "").strip()[-300:] or "(no stderr)")
    )


def latest_release_version() -> str:
    """The version the Latest Release names, bare, or "" when it cannot be read."""
    text = _gh_text(["api", "repos/%s/releases/latest" % well_known.GH_REPO])
    try:
        return normalise_version(str(json.loads(text or "{}").get("tag_name") or ""))
    except (ValueError, AttributeError):
        return ""


def _backfill_writer() -> tuple[str, float] | int:
    """(R2 endpoint, retry delay) a real backfill writes with, or the exit code that refuses it. Checked before anything is read, the same pre-write checks `main` runs (review f824edf2.2, f824edf2.4)."""
    try:
        awscli.require()
    except common.RefusalError as exc:
        exc.report()
        return exc.code
    env = environment()
    endpoint = env["CLOUDFLARE_R2_ENDPOINT"]
    if not endpoint:
        print("%s: CLOUDFLARE_R2_ENDPOINT must be set to write the record" % SELF, file=sys.stderr)
        return 2
    try:
        delay = float(env["PROMOTE_RETRY_DELAY_S"] or "0")
        if not math.isfinite(delay) or delay < 0:
            raise ValueError(delay)
    except ValueError:
        print(
            "%s: PROMOTE_RETRY_DELAY_S must be a number of seconds (finite, not negative), not %r"
            % (SELF, env["PROMOTE_RETRY_DELAY_S"]),
            file=sys.stderr,
        )
        return 2
    return endpoint, delay


def backfill_main(argv: list[str]) -> int:
    """`--backfill [--dry-run] [--limit N]`. Exit 0 done, 1 the newest row disagrees with the Latest Release or the aws CLI is missing (the writer's `RefusalError` code), 2 a bad argument, a writer refused for its R2 endpoint or retry delay, an unreadable run list or a run log that failed to read."""
    dry = "--dry-run" in argv
    rest = [a for a in argv if a != "--dry-run"]
    limit = BACKFILL_RUN_LIMIT
    if rest[:1] == ["--limit"] and len(rest) == 2 and rest[1].isdigit() and int(rest[1]) > 0:
        limit = int(rest[1])
    elif rest:
        print("%s: usage: --backfill [--dry-run] [--limit N]" % SELF, file=sys.stderr)
        return 2
    writer: tuple[str, float] | None = None
    if not dry:
        granted = _backfill_writer()
        if isinstance(granted, int):
            return granted
        writer = granted
    runs = list_stable_runs(limit)
    if runs is None:
        print(
            "%s: the run list of %s could not be read" % (SELF, BACKFILL_WORKFLOW), file=sys.stderr
        )
        return 2
    if len(runs) >= limit:
        # GitHub lists newest first, so a full page may hide older promotes (review f824edf2.5).
        print(
            "%s: warning: the run list is full at --limit %d, so older successful runs may be missing "
            "from the rows and the unreadable count; rerun with a larger --limit" % (SELF, limit),
            file=sys.stderr,
        )
    try:
        rows, unreadable = evidence_rows(runs, read_run_log)
    except LogReadError as exc:
        print("%s: %s; nothing written" % (SELF, exc), file=sys.stderr)
        return 2
    for row in rows:
        print("%s  %s" % (row["version"], row["promoted_at"]))
    print(
        "%d row(s) proven by %d run(s); %d run(s) unreadable (no log or no promote line): %s"
        % (len(rows), len(runs), len(unreadable), ", ".join(map(str, unreadable)) or "none")
    )
    latest = latest_release_version()
    newest = rows[-1]["version"] if rows else ""
    agrees = bool(latest) and latest == newest
    print(
        "the Latest Release names v%s; the newest backfilled row is v%s: %s"
        % (latest or "?", newest or "?", "agree" if agrees else "DISAGREE")
    )
    if writer is not None:
        endpoint, delay = writer
        stage_root = tempfile.mkdtemp(prefix="promote-history-")
        try:
            added = update_history(
                r2_promote.Transfers(SELF, endpoint, delay),
                lambda existing: merge_backfill(existing, rows),
                stage_root,
            )
        except r2_promote.PromoteError as exc:
            return exc.status
        finally:
            shutil.rmtree(stage_root, ignore_errors=True)
        print("%s: %d row(s) added to %s" % (SELF, added, HISTORY_KEY))
    return 0 if agrees else 1


def main(argv: list[str]) -> int:
    if argv[:1] == ["--backfill"]:
        return backfill_main(argv[1:])
    refused = common.refuse_arguments(argv)
    if refused is not None:
        return refused

    try:
        awscli.require()
    except common.RefusalError as exc:
        exc.report()
        return exc.code

    env = environment()

    try:
        values = require_env(env)
    except MissingEnvError as exc:
        # THE DIVERGENCE: bash prefixes this with `<path>: line N: `.
        print("%s: %s" % (exc.name, exc.message), file=sys.stderr)
        return 1

    try:
        purge_urls = _promote_dirs(values["CLOUDFLARE_R2_ENDPOINT"], values["EDGE_VERSION"])
    except BashExitError as exc:
        return exc.code

    print("R2 promotion complete: edge v%s -> stable" % values["EDGE_VERSION"])

    try:
        record_stable(
            r2_promote.Transfers(
                SELF,
                values["CLOUDFLARE_R2_ENDPOINT"],
                float(env["PROMOTE_RETRY_DELAY_S"] or "0"),
            ),
            values["EDGE_VERSION"],
        )
    except r2_promote.PromoteError as exc:
        return exc.status

    if purge_urls:
        try:
            _purge(purge_urls, env["CLOUDFLARE_ZONE_ID"])
        except BashExitError as exc:
            return exc.code
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
