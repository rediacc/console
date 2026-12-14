"""Commit-time overlap warning: names other copies with unlanded or dirty work that changed the paths being committed.

Reads `.ci/cache/leases-snapshot.json` (written by `lease_snapshot`). It only warns: every failure path returns lines, nothing raises.
"""

from __future__ import annotations

import json
import re
import subprocess
import time
from pathlib import Path

from rediacc_ci.dev import git_bounded

SNAPSHOT = ".ci/cache/leases-snapshot.json"
SHARED_LIST = ".claude/config/shared-generated.json"
MAX_AGE_S = 600
BUILTIN_SHARED = (
    "agent/plans/QUEUE.md",
    "agent/INDEX.md",
    ".ci/config/shards/*.json",
    ".ci/config/plan-boxes.json",
    "**/.translation-hashes.json",
)


def _glob_re(pattern: str) -> re.Pattern[str]:
    out, i = "", 0
    while i < len(pattern):
        if pattern.startswith("**/", i):
            out += "(?:.*/)?"
            i += 3
        elif pattern.startswith("**", i):
            out += ".*"
            i += 2
        elif pattern[i] == "*":
            out += "[^/]*"
            i += 1
        elif pattern[i] == "?":
            out += "[^/]"
            i += 1
        else:
            out += re.escape(pattern[i])
            i += 1
    return re.compile(out + r"\Z")


def _shared_patterns(root: Path) -> list[str]:
    try:
        data = json.loads((root / SHARED_LIST).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return list(BUILTIN_SHARED)
    rows = data.get("paths") if isinstance(data, dict) else data
    got = [r for r in rows if isinstance(r, str)] if isinstance(rows, list) else []
    return got or list(BUILTIN_SHARED)


class GitTimeoutError(OSError):
    """The main checkout's git did not answer within its bound; the message names the command."""


def _main_root(root: Path) -> Path | None:
    try:
        done = git_bounded.run(
            ["git", "-C", str(root), "rev-parse", "--path-format=absolute", "--git-common-dir"],
            capture_output=True,
            text=True,
            timeout=10,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if done.timed_out:
        raise GitTimeoutError(git_bounded.stderr_text(done))
    out = done.stdout.strip()
    return Path(out).parent if out else None


def _find_snapshot(root: Path) -> Path | None:
    for base in (root, _main_root(root)):
        if base is not None and (base / SNAPSHOT).is_file():
            return base / SNAPSHOT
    return None


def _rows(data: object) -> list[dict]:
    leases = data.get("leases") if isinstance(data, dict) else data
    if isinstance(leases, dict):
        return [{**v, "id": k} for k, v in leases.items() if isinstance(v, dict)]
    if isinstance(leases, list):
        return [r for r in leases if isinstance(r, dict)]
    return []


def _unlanded(row: dict) -> int:
    for key in ("unlanded", "commits"):
        val = row.get(key)
        if isinstance(val, int) and not isinstance(val, bool):
            return val
    return 0


def _is_finished(row: dict) -> bool:
    if isinstance(row.get("finished"), bool):
        return row["finished"]
    return row.get("status") == "finished"


def _row_paths(row: dict) -> set[str]:
    out: set[str] = set()
    for key in ("paths", "changed", "dirty"):
        val = row.get(key)
        if isinstance(val, list):
            out.update(p for p in val if isinstance(p, str))
    return out


def warn(root: object, lease_id: str, paths: list[str]) -> list[str]:
    """One line per other copy, finished or not, holding unlanded commits or dirty paths that changed any of `paths`."""
    try:
        return _warn(Path(str(root)), lease_id, [str(p) for p in paths])
    except GitTimeoutError as exc:
        return [f"overlap check skipped: {exc}"]
    except (
        OSError,
        OverflowError,
        ValueError,
        TypeError,
        AttributeError,
        KeyError,
    ) as exc:  # warn-only: a broken check never stops a commit
        return [f"overlap check skipped: error ({type(exc).__name__})"]


def _warn(root: Path, lease_id: str, paths: list[str]) -> list[str]:
    snap = _find_snapshot(root)
    if snap is None:
        return ["overlap check skipped: snapshot missing"]
    try:
        data = json.loads(snap.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ["overlap check skipped: snapshot missing"]
    written = data.get("written_at") if isinstance(data, dict) else None
    stamp = written if isinstance(written, (int, float)) else snap.stat().st_mtime
    age = time.time() - stamp
    if age > MAX_AGE_S:
        return [f"overlap check skipped: snapshot stale ({int(age // 60)}m)"]
    shared = [_glob_re(p) for p in _shared_patterns(root)]
    mine = [p for p in paths if not any(rx.match(p) for rx in shared)]
    if not mine:
        return []
    lines: list[str] = []
    for row in _rows(data):
        rid = str(row.get("id", ""))
        if not rid or rid == lease_id:
            continue
        if _unlanded(row) <= 0 and not row.get("dirty"):
            continue
        hold = row.get("hold")
        if isinstance(hold, dict) and hold.get("never"):
            continue  # held never: retired, it cannot conflict at landing and `Depends-On-Lease` on it defers nothing
        hit = _row_paths(row)
        state = "finished" if _is_finished(row) else "being written"
        lines.extend(
            f"overlap: {p} also changed in {rid} ({state}) -- declare Depends-On-Lease: {rid} or coordinate"
            for p in mine
            if p in hit
        )
    return lines
