#!/usr/bin/env python3
"""Regenerate .ci/config/bws-secret-map.json from the live `release` and `pr-safe` projects.

WHY THIS EXISTS
  bitwarden/sm-action fetches secrets by UUID, never by name, so the workflows
  carry names and this committed map translates them. A rename in Secrets
  Manager preserves the UUID, so after a rename the map's NAME column is the
  only thing that moves -- but it has to move, or `check:ci-bws-map` fails and
  every job that requests the old name fails at run time.

WHY NO VALUE EVER ENTERS THIS FILE
  `bws secret list` returns each secret's decrypted VALUE alongside its id and
  key. This repo is public and the map is committed. So the very first thing
  done with the listing is a projection down to {id, key, projectId} -- the
  value is dropped before anything is printed, compared, or written, and it is
  never passed to a subprocess, a log line, or an exception message. The map
  holds ids only; the id is a pointer, not a credential. Nothing here prints
  the access token either: it is read from the environment by `bws` itself.

REFUSALS (a map that is wrong is worse than a map that is missing)
  - a `projects` label still holding the placeholder (or no `projects` table).
  - fewer secrets in a project than its PROJECT_FLOORS entry: a scoped-down
    token or a wrong project id returns a short list rather than an error, and
    silently shrinking the map is how a name stops resolving.
  - any id that is not a UUID.
  - any secret outside the project it was listed from.
  - duplicate names in a listing, or one name live in two different projects.
    Two labels naming ONE project are one listing: an entry keeps its map label.

USAGE
  BWS_ACCESS_TOKEN="$(cat ~/.config/rediacc/bws-release-token)" scripts/ops/bws-map-refresh.py [--bws /path/to/bws]
                                                      [--dry-run]
  `bws` is not installed on the host; the devcontainer has it at
  /usr/local/bin/bws (.devcontainer/Dockerfile, hash-pinned 2.1.0). Pass
  --bws to point at a copy downloaded the same way.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAP = ROOT / ".ci" / "config" / "bws-secret-map.json"

MIN_ENTRIES = 40
#: The floor per mapped project: a scoped-down token returns a SHORT listing rather than an error, so each project is held to its own floor. `pr-safe` holds the 17 names a pull-request run may read.
PROJECT_FLOORS = {"release": MIN_ENTRIES, "pr-safe": 10}
#: The id a `projects` label holds until it is filled in. Pinned equal to `rediacc_ci.core.bws_env.MAP_PROJECT_PLACEHOLDER` by test_bws_map_projects.py; this file cannot import that package.
PROJECT_PLACEHOLDER = "PR_SAFE_PROJECT_ID_UNSET"
# A rotation's pre-rotation archive clone (`<NAME>__ROTATED_<UTC stamp>`) is deleted to Trash at once, but one that survives a crash must never be mapped. The literal is pinned equal to bws_env.ARCHIVE_PATTERN and bitwarden-sm.ts by check:ci-bws-map.
ARCHIVE_RE = re.compile(r"__ROTATED_\d{8}T\d{6}Z$")
# A PARKED entry (`__<NAME>`, renamed by `bws_env park`) is a retired value kept for recovery, so it is never mapped either. The literal is pinned equal to bws_env.PARKED_PATTERN by check:ci-bws-map assertion 16.
PARKED_RE = re.compile(r"^__(?!.*__ROTATED_)")

# THE EXPIRY FILE IS GONE, AND SO IS EVERYTHING THAT READ IT. `warn_if_token_expiring()` lived here until 2026-09-23 and read a hand-maintained date out of `.ci/config/bws-token-expiry.json`.
# Both are deleted by `agent/plans/PLAN-bws-rotation-on-failure.md`, whose ruling is that detection is the FAILURE and never a date: nothing in this repository can observe a machine account's expiry, so a written-down date is a second source of truth that only a human ever refreshes.
#
# WHAT IS LOST, HONESTLY: up to five days' notice before the credential died, delivered by exactly one reader that a human ran by hand occasionally. It never warned CI, never warned `bws_env_load`, never warned a deploy, and no gate read it.
#
# WHAT SURVIVED THE DELETION is the client-id fingerprint, because it was the one part of that reader binding a claim to the LIVE token rather than to a written date. It now lives at `rediacc_ci.core.bws_env.client_fingerprint`, and `scripts/dev/bws-rotate.py` uses it to refuse a paste of the credential that is already installed.


def _rotation_notice(returncode: int, stderr: str) -> list[str]:
    """The rotation notice for a failed `bws`, from the ONE classifier, out of process.

    WHY A SUBPROCESS AND NOT AN IMPORT, since an import would read better. This file lives under `scripts/ops/` and there is no `_cipath` shim there; the canonical way onto `sys.path` is `import _cipath` from a sibling, or `paths.on_sys_path`, which already requires `rediacc_ci` to be importable.
    A hand-written `sys.path.insert` here would be a NEW finding against the whole-tree hop baseline in `.ci/rediacc_ci/tests/test_canonical_sys_path_hop.py`, and that baseline is shrink-only. So the classifier is REACHED rather than copied, and `check:ci-bws-rotation-notice` asserts that no second copy of the decision exists anywhere in the tree.

    THE STDERR GOES ON STDIN, never on argv: argv is visible in `ps` and in process accounting, and `bws`'s stderr is the stream most likely to echo something back.

    A FAILURE TO REACH THE CLASSIFIER IS REPORTED, not swallowed. Returning an empty list on an OSError would turn "the notice could not be produced" into "there was nothing to say", which is the shape this whole plan exists to refuse.
    """
    try:
        done = subprocess.run(
            [sys.executable, "-m", "rediacc_ci.core.bws_env", "rotation-notice", str(returncode)],
            input=stderr,
            capture_output=True,
            text=True,
            check=False,
            cwd=str(ROOT),
            env={**os.environ, "PYTHONPATH": str(ROOT / ".ci")},
            timeout=30,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return [
            f"!! the rotation classifier could not be run ({exc}), so this failure is",
            "   UNCLASSIFIED rather than fine. Read .ci/config/bws-rotation-notice.txt.",
        ]
    # 3 is a wiring fault and 4 is a run that did not fail at all. Neither is a rotation. 5 is a transient Bitwarden failure (rate limit, 5xx, network): say so, because "no notice" would read as "nothing to say".
    if done.returncode == 5:
        return [
            "!! a transient Bitwarden failure (HTTP 429 rate limit, a 5xx, or a network timeout):",
            "   the credential is fine and rotating it fixes nothing. Run again in a minute.",
        ]
    if done.returncode != 0:
        return []
    return done.stdout.rstrip("\n").split("\n")


UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

#: The ONLY fields that survive the listing. `bws secret list` returns each secret's decrypted value beside these, and the projection below is the first thing done with a row.
PROJECTED_FIELDS = ("id", "key", "projectId")


class MapError(Exception):
    """The map's `projects` table cannot be used: absent, missing a label, or a label still holding a non-UUID such as the placeholder."""


def map_projects(doc: dict) -> dict[str, str]:
    """`projects` as {label: id}, every label of PROJECT_FLOORS present and every id a UUID. Raises MapError otherwise."""
    projects = doc.get("projects")
    if not isinstance(projects, dict) or not projects:
        raise MapError("the map has no `projects` table (label -> project id)")
    missing = sorted(set(PROJECT_FLOORS) - set(projects))
    if missing:
        raise MapError(f"the map's `projects` lacks {', '.join(missing)}")
    unset = sorted(str(k) for k, v in projects.items() if not UUID_RE.match(str(v)))
    if unset:
        raise MapError(
            f"the map's project(s) {', '.join(unset)} hold no project id yet; fill `projects` in "
            f"{MAP.relative_to(ROOT)} with the id from the web vault first"
        )
    return {str(k): str(v) for k, v in projects.items()}


def project_labels(projects: dict[str, str]) -> dict[str, list[str]]:
    """{project id: [labels]} in the map's label order. Several labels may name one project (operator ruling ASKED:2026-12-08T15:29Z points `pr-safe` at the release project), and each distinct project is listed once."""
    out: dict[str, list[str]] = {}
    for label, project in projects.items():
        out.setdefault(project, []).append(label)
    return out


def project_floor(labels: list[str]) -> int:
    """The floor a listing of a project shared by `labels` is held to: the highest of theirs, so an alias never lowers it."""
    return max(PROJECT_FLOORS.get(label, MIN_ENTRIES) for label in labels)


def merge_projects(
    by_project: dict[str, list[dict[str, str]]],
    projects: dict[str, str],
    current: dict[str, str] | None = None,
) -> tuple[dict[str, dict[str, str]], list[str]]:
    """({name: {id, project}}, problems) from each DISTINCT project's projected listing, keyed by project id.

    A name live in two different projects is a problem: the map is keyed by name, so one of the two would silently win. A project that several labels share is one listing, so a name in it is at home under any of them: the entry keeps its `current` map label when that label names the project, and otherwise takes the project's first label in map order.
    """
    labels_of = project_labels(projects)
    seen: dict[str, list[str]] = {}
    for project, entries in by_project.items():
        for e in entries:
            seen.setdefault(e["key"], []).append("/".join(labels_of.get(project, [project])))
    problems = [
        f"{key} is live in more than one project ({', '.join(sorted(homes))}); delete the copy that is not its home"
        for key, homes in sorted(seen.items())
        if len(homes) > 1
    ]
    current = current or {}
    secrets: dict[str, dict[str, str]] = {}
    for project, entries in by_project.items():
        labels = labels_of.get(project, [project])
        for e in entries:
            kept = current.get(e["key"], "")
            secrets[e["key"]] = {"id": e["id"], "project": kept if kept in labels else labels[0]}
    return dict(sorted(secrets.items())), problems


class ListingError(Exception):
    """`bws` could not produce a listing. `notice` is the rotation notice to print BEFORE the message, on stderr."""

    def __init__(self, message: str, notice: list[str] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.notice = list(notice or [])


def project_listing(raw: object) -> list[dict[str, str]]:
    """Each row down to {id, key, projectId}, as strings. NOTHING else survives, the value least of all.

    Shared with `.ci/rediacc_ci/quality/bws_map_live.py` (check:ci-bws-map-live), which loads this file by path and asserts in its controls that a planted value appears nowhere in the result.
    """
    if not isinstance(raw, list):
        raise ListingError(
            "bws secret list did not return a JSON list (stdout withheld: it may carry values)"
        )
    return [{f: str(s.get(f, "")) for f in PROJECTED_FIELDS} for s in raw if isinstance(s, dict)]


def list_live(bws: str, project: str, env: dict[str, str] | None = None) -> list[dict[str, str]]:
    """The live secrets of `project`, PROJECTED. Raises ListingError; never returns or raises a value.

    `env` is the child's whole environment (the token rides in it as BWS_ACCESS_TOKEN); None inherits this process's.
    """
    # `--color no` is load-bearing: bws 2.1.0's default `--color auto` does not detect a non-tty and wraps `--output json` in truecolor ANSI escapes even when stdout is a pipe (verified 2026-09-02 against the hash-pinned 2.1.0 binary). Without it every run of this script died on the json.JSONDecodeError below -- i.e. it had never worked from a pipe, which is the only way it runs.
    proc = subprocess.run(
        [bws, "--color", "no", "secret", "list", str(project), "--output", "json"],
        capture_output=True,
        text=True,
        check=False,  # the return code is judged below, with stderr only
        env=env,
    )
    if proc.returncode != 0:
        # THE NOTICE COMES BEFORE THE DEATH AND ON THE SAME STREAM, which is why it is stderr and not stdout. The first version printed it to stdout and it arrived AFTER `die`'s line under a pipe: stderr is unbuffered and a piped stdout is block-buffered, so the two came out in the opposite order to the one they were written in. A procedure that appears below the exception
        # reads as trailing noise.
        notice = _rotation_notice(proc.returncode, proc.stderr or "")
        # stderr only: stdout on a partial failure could carry secret material.
        raise ListingError(
            f"bws secret list exited {proc.returncode}: {proc.stderr.strip()}", notice
        )
    try:
        raw = json.loads(proc.stdout)
    except json.JSONDecodeError:
        raise ListingError(
            "bws secret list did not return JSON (stdout withheld: it may carry values)"
        ) from None
    del proc
    # PROJECTION FIRST. Everything after this line has no access to any value.
    return project_listing(raw)


def split_archives(entries: list[dict[str, str]]) -> tuple[list[dict[str, str]], list[str]]:
    """(entries without archive clones, the archive clone names). A clone is never mapped."""
    leaked = sorted(e["key"] for e in entries if ARCHIVE_RE.search(e["key"]))
    return [e for e in entries if not ARCHIVE_RE.search(e["key"])], leaked


def split_parked(entries: list[dict[str, str]]) -> tuple[list[dict[str, str]], list[str]]:
    """(entries without parked names, the parked names). A parked name is never mapped."""
    parked = sorted(e["key"] for e in entries if PARKED_RE.search(e["key"]))
    return [e for e in entries if not PARKED_RE.search(e["key"])], parked


def listing_problems(
    entries: list[dict[str, str]], project: str, floor: int = MIN_ENTRIES
) -> list[str]:
    """Every reason the listing cannot be trusted, in the order the refresh refuses on them."""
    if len(entries) < floor:
        return [
            f"listing returned {len(entries)} secret(s), floor is {floor}; refusing to shrink the map"
        ]
    out = []
    bad = [e["key"] for e in entries if not UUID_RE.match(e["id"])]
    if bad:
        out.append(f"malformed id on: {', '.join(sorted(bad))}")
    foreign = [e["key"] for e in entries if e["projectId"] != project]
    if foreign:
        out.append(
            f"listing carried secrets outside project {project}: {', '.join(sorted(foreign))}"
        )
    keys = [e["key"] for e in entries]
    dupes = sorted({k for k in keys if keys.count(k) > 1})
    if dupes:
        out.append(f"duplicate secret name(s) in the listing: {', '.join(dupes)}")
    return out


def die(msg: str) -> None:
    print(f"✗ {msg}", file=sys.stderr)
    raise SystemExit(1)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--bws", default=None, help="path to the bws binary (default: from PATH)")
    ap.add_argument("--dry-run", action="store_true", help="report the diff, write nothing")
    args = ap.parse_args()

    if not MAP.exists():
        die(f"{MAP} is missing; this script refreshes it, it does not invent it")
    doc = json.loads(MAP.read_text(encoding="utf-8"))
    try:
        projects = map_projects(doc)
    except MapError as exc:
        die(str(exc))

    if not os.environ.get("BWS_ACCESS_TOKEN"):
        # bws itself answers a missing token with an empty "Error:" and exit 1, which names nothing.
        die(
            "BWS_ACCESS_TOKEN is not set; run with the `release` account's token: "
            'BWS_ACCESS_TOKEN="$(cat ~/.config/rediacc/bws-release-token)" scripts/ops/bws-map-refresh.py'
        )
    bws = args.bws or shutil.which("bws")
    if not bws or not Path(bws).exists():
        die("bws not found; install it as .devcontainer/Dockerfile does, or pass --bws")

    by_project: dict[str, list[dict[str, str]]] = {}
    for project, labels in project_labels(projects).items():
        label = "/".join(labels)
        try:
            entries = list_live(str(bws), project)
        except ListingError as exc:
            for line in exc.notice:
                print(line, file=sys.stderr)
            die(exc.message)

        entries, leaked = split_archives(entries)
        for key in leaked:
            print(
                f"! excluded archive clone {key}; delete it: ./run.sh rotation bws-gc --apply",
                file=sys.stderr,
            )

        entries, parked = split_parked(entries)
        for key in parked:
            print(f"  excluded parked entry {key} (retired; never mapped)", file=sys.stderr)

        problems = listing_problems(entries, project, project_floor(labels))
        if problems:
            die(f"project {label}: {problems[0]}")
        by_project[project] = entries

    current = {
        str(k): str((v or {}).get("project") or "") for k, v in (doc.get("secrets") or {}).items()
    }
    secrets, problems = merge_projects(by_project, projects, current)
    if problems:
        die(problems[0])

    new = dict(doc)  # preserve every top-level field, in its existing order
    new["refreshed_at"] = dt.datetime.now(dt.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    new["secrets"] = secrets

    old_names = set(doc.get("secrets") or {})
    added = sorted(set(new["secrets"]) - old_names)
    removed = sorted(old_names - set(new["secrets"]))
    print(f"{len(new['secrets'])} secret(s) in {MAP.relative_to(ROOT)}")
    for n in removed:
        print(f"  - {n}")
    for n in added:
        print(f"  + {n}")

    text = json.dumps(new, indent=2, ensure_ascii=False) + "\n"
    if args.dry_run:
        print("dry run: nothing written")
        return 0
    MAP.write_text(text, encoding="utf-8")
    print(f"✓ wrote {MAP.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
