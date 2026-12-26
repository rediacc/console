"""When the last look ended, as this machine last heard it from the server: the part of the watch the freshness check needs, kept free of the sign-in modules so the check stays small."""

from __future__ import annotations

import contextlib
import json
import os
from datetime import UTC, datetime
from pathlib import Path

from rediacc_ci.advisory_watch import foreign

DEFAULT_REGION = "eu"


def instant(value: object) -> datetime:
    if isinstance(value, str) and foreign.date(value) == value:
        with contextlib.suppress(ValueError):
            parsed = datetime.fromisoformat(value)
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)
    raise ValueError("the server answered a time that is none")


def cache_dir() -> Path:
    """The user cache directory the sign-in tools use too; every tree and clone of this user shares it."""
    return Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache") / "rediacc"


def memory_path(region: str) -> Path:
    return cache_dir() / ("advisory-watch-%s.json" % region)


def remembered(region: str) -> datetime | None:
    """When the last look ended, as this machine last heard it from the server. The server's record only moves forward, so a remembered look proves that one at least as recent exists; it never proves that none is newer."""
    try:
        return instant(json.loads(memory_path(region).read_text(encoding="utf-8"))["endedAt"])
    except (OSError, ValueError, KeyError, TypeError):
        return None


def remember(region: str, ended_at: str) -> None:
    """Keep the newer of the two. The memory saves a sign-in and decides nothing, so a disk that refuses it is no failure."""
    known = remembered(region)
    if known is not None and known >= instant(ended_at):
        return
    path = memory_path(region)
    with contextlib.suppress(OSError):
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name("%s.%d.tmp" % (path.name, os.getpid()))
        tmp.write_text(json.dumps({"endedAt": ended_at}) + "\n", encoding="utf-8")
        tmp.replace(path)
