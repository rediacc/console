#!/usr/bin/env python3
"""Read-only fact gatherer behind /brief.

Validates a free-text time window, then runs only fixed read commands as argument lists (never a shell string) and prints one labelled section per fact: branch, landing tree, commits on the branch, commits in each submodule checkout (including ones no gitlink points at yet), the open worklist, the status table, leases and STATE.md files.
"""

from __future__ import annotations

import datetime
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
DEFAULT_WINDOW = "24 hours ago"
_ALLOWED = re.compile(r"^[A-Za-z0-9 :\-]{1,60}$")
# A number as git reads it in a date: `3`, `14:00`, `2026-12-01`, `1st`, `3pm`. A word that merely holds a digit (`backup2`, `v2`) is a topic.
_NUMBER = re.compile(r"^\d+(?::\d+)*(?:-\d+)*(?:st|nd|rd|th|am|pm)?$", re.IGNORECASE)
_LAST = re.compile(r"^last (\d+ (?:minute|hour|day|week)s?)$", re.IGNORECASE)
_SINCE = re.compile(r"^since (.+)$", re.IGNORECASE)
LOG_FORMAT = "--format=%h %cI %s"
# The words git's approxidate reads as a date. Any other word (`backup`, `licensing`) reads to git as no date at all, so a window made of one is a topic, refused here, never a silent empty log.
_DATE_WORDS = frozenset(
    [
        "ago",
        "last",
        "a",
        "an",
        "one",
        "two",
        "three",
        "four",
        "five",
        "six",
        "seven",
        "eight",
        "nine",
        "ten",
        "now",
        "today",
        "yesterday",
        "noon",
        "midnight",
        "tea",
        "am",
        "pm",
        "at",
        "the",
        "of",
        "second",
        "seconds",
        "minute",
        "minutes",
        "hour",
        "hours",
        "day",
        "days",
        "week",
        "weeks",
        "month",
        "months",
        "year",
        "years",
        "monday",
        "tuesday",
        "wednesday",
        "thursday",
        "friday",
        "saturday",
        "sunday",
        "mon",
        "tue",
        "tues",
        "wed",
        "thu",
        "thur",
        "thurs",
        "fri",
        "sat",
        "sun",
        "january",
        "february",
        "march",
        "april",
        "may",
        "june",
        "july",
        "august",
        "september",
        "october",
        "november",
        "december",
        "jan",
        "feb",
        "mar",
        "apr",
        "jun",
        "jul",
        "aug",
        "sep",
        "sept",
        "oct",
        "nov",
        "dec",
    ]
)


# Date words that carry no date alone: `the`, `a ago` or a bare `last` reads to git as no date, so a window of only these is refused like a topic.
_FUNCTION_WORDS = frozenset(["a", "an", "at", "the", "of", "ago", "last", "am", "pm"])


def validate_window(raw: str) -> str:
    """Return a git-approxidate window, or raise ValueError for anything that is not plain date words."""
    text = " ".join(raw.split())
    if not text or text.startswith("-") or not _ALLOWED.match(text):
        raise ValueError(f"refused time window: {raw!r}")
    m = _SINCE.match(text)
    if m:
        text = m.group(1)
    m = _LAST.match(text)
    if m:
        text = f"{m.group(1)} ago"
    if text.startswith("-") or not all(
        w.lower() in _DATE_WORDS or _NUMBER.match(w) for w in text.split()
    ):
        raise ValueError(f"refused time window: {raw!r}")
    if all(w.lower() in _FUNCTION_WORDS for w in text.split()):
        raise ValueError(f"refused time window: {raw!r}")
    return text


def submodule_paths(root: pathlib.Path = ROOT) -> list[str]:
    gm = root / ".gitmodules"
    if not gm.is_file():
        return []
    return re.findall(r"^\s*path\s*=\s*(\S+)", gm.read_text(), re.MULTILINE)


def _run(cmd: list[str], limit: int) -> str:
    res = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, shell=False, check=False)
    out = (res.stdout or "") + (res.stderr or "")
    lines = out.splitlines()
    return "\n".join(lines[:limit]) or "(none)"


def gather(window: str) -> list[tuple[str, str]]:
    log = ["log", f"--since={window}", "--no-merges", LOG_FORMAT]
    sections = [
        ("UTC now", datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%MZ")),
        ("Branch (this tree)", _run(["git", "branch", "--show-current"], 2)),
        ("Branch (landing tree)", _run(["./run.sh", "worktree", "landing", "--status"], 10)),
        (f"Commits on this branch since {window}", _run(["git", *log], 60)),
    ]
    # A submodule with no checkout is an empty directory, and `git -C` there walks up to this repository's own log.
    sections.extend(
        (
            f"Submodule {sub} commits since {window}",
            _run(["git", "-C", sub, *log], 30)
            if (ROOT / sub / ".git").exists()
            else "(not checked out)",
        )
        for sub in submodule_paths(ROOT)
    )
    sections += [
        (
            "Open worklist items ([?] operator, [>] running, [ ] open)",
            _run(["python3", ".claude/hooks/stop/worklist.py", "--list", "--open"], 60),
        ),
        ("Status table", _run(["python3", ".claude/hooks/stop/worklist.py", "--status"], 40)),
        ("Leases", _run(["./run.sh", "worktree", "leases"], 30)),
        ("Session STATE.md files", _state_files()),
    ]
    return sections


def _state_files() -> str:
    """The tracked session STATE.md paths. Every session writes one, so an empty listing is a failed read."""
    listed = [
        x
        for x in _run(["git", "ls-files", "*STATE.md"], 400).splitlines()
        if x.endswith("STATE.md") and "archive" not in x
    ]
    if not listed:
        return "(VACUOUS: git listed no STATE.md, so this section read nothing)"
    return "\n".join(listed)[:2000]


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if not args:
        args = ["--since", ""]
    if len(args) != 2 or args[0] != "--since":
        print("usage: brief_facts.py [--since '<window>']", file=sys.stderr)
        return 2
    try:
        window = validate_window(args[1]) if args[1].strip() else DEFAULT_WINDOW
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    for title, body in gather(window):
        print(f"## {title}\n{body}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
