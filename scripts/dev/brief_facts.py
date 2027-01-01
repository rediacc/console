#!/usr/bin/env python3
"""Read-only fact gatherer behind /r-brief.

Validates a free-text time window, then runs only fixed read commands as argument lists (never a shell string) and prints one labelled section per fact: branch, landing tree, commits on the branch, commits in each submodule checkout (including ones no gitlink points at yet), the open worklist, the status table, leases and STATE.md files.

THE FACTS FILE (operator ruling ASKED:2026-12-17T07:1xZ, option A). The box-status and progress facts come from the writers-now survey's machine-readable sidecar, `<survey stem>.facts.json` beside `/tmp/writers-now/<branch>-<stamp>Z.md`, written by the survey compiler (`wl_survey.facts_doc` / `write_facts`). Format, version 1:

    {"version": 1,
     "dry_run": bool,                 # true when the survey was compiled with --dry-run (records no round)
     "written_at": "<YYYY-MM-DDTHH:MM:SSZ>",
     "state_sig": "<64 hex>",         # equal to the `state_sig:` line of the markdown survey beside it
     "totals": {"<group>": <open boxes>},          # the `## Totals` table, without the total row
     "targets": [{"target": "bench|hostinger|vm|prod", "startable": <int>, "state": "<staffing state>",
                  "item": "<runner-status note, may be empty>"}],
     "clusters": {"startable": [{"id": "<cluster>",
                                 "boxes": [{"plan": "<repo-relative plan path>", "sig": "<sig8>"}],
                                 "files": ["<owned path>", ...]}],
                  "held": [<same shape>]},
     "leverage": [{"plan", "sig", "id", "target", "command", "ticks", "held", "sole", "drills"}],
                                      # the `## Proof leverage` rows (read through, not interpreted here)
     "small_pieces": {"a".."g": [{"plan", "sig", "why"}]}}   # the `## Small pieces` buckets (likewise)

A box's label is derived from its plan and sig (`PLAN-x.md#<sig8>`); the file carries no prose label.

`read_facts` accepts a sidecar only when its version is 1, every key above is present, and its state_sig matches the markdown's; anything else falls back to the markdown parsers (`survey_groups`, `startable_rows`, `_md_section`).
"""

from __future__ import annotations

import concurrent.futures
import datetime
import importlib
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import sys
import time
from typing import Any

# The gatherer's own start: /r-brief expands it under a 120 s limit, so the survey rebuild is budgeted against this instant.
_START = time.monotonic()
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


def _budget_left() -> float:
    """Seconds left of the /r-brief expansion, less the margin the printing needs (EXPANSION_LIMIT_S, PRINT_MARGIN_S)."""
    return EXPANSION_LIMIT_S - (time.monotonic() - _START) - PRINT_MARGIN_S


def _run(cmd: list[str], limit: int, timeout: float | None = None) -> str:
    """The first `limit` output lines of one fixed read command, cut off at `timeout` seconds (None: what remains of the expansion budget, at least 5 s)."""
    wait = max(5.0, _budget_left()) if timeout is None else timeout
    try:
        res = subprocess.run(
            cmd, cwd=ROOT, capture_output=True, text=True, shell=False, check=False, timeout=wait
        )
    except subprocess.TimeoutExpired:
        # 2026-12-17: `./run.sh worktree leases` alone took 128 s against the 120 s expansion, and one slow read lost the whole brief.
        return f"(timed out after {int(wait)} s: {' '.join(cmd)})"
    out = (res.stdout or "") + (res.stderr or "")
    lines = out.splitlines()
    return "\n".join(lines[:limit]) or "(none)"


SURVEY_DIR = pathlib.Path("/tmp/writers-now")
QUEUE = ROOT / "agent" / "plans" / "QUEUE.md"


def _md_section(text: str, title: str) -> str:
    """The lines of one `## <title>` section of a markdown document, without its heading."""
    out: list[str] = []
    inside = False
    for line in text.splitlines():
        if line.startswith("## "):
            if inside:
                break
            inside = line[3:].strip() == title
            continue
        if inside and line.strip():
            out.append(line)
    return "\n".join(out)


FACTS_VERSION = 1
_FACTS_KEYS = (
    "version",
    "dry_run",
    "written_at",
    "state_sig",
    "totals",
    "targets",
    "clusters",
    "leverage",
    "small_pieces",
)
_STATE_SIG = re.compile(r"^state_sig: ([0-9a-f]{64})\b", re.MULTILINE)


def facts_path(survey: pathlib.Path) -> pathlib.Path:
    """The facts sidecar of a survey: `<stem>.facts.json` beside it."""
    return survey.with_name(survey.stem + ".facts.json")


def read_facts(survey: pathlib.Path) -> dict | None:
    """The survey's facts sidecar (module docstring, THE FACTS FILE), or None when it is absent or not to be trusted."""
    path = facts_path(survey)
    if not path.is_file():
        return None
    try:
        facts = json.loads(path.read_text())
    except (OSError, ValueError) as exc:
        print(f"brief_facts: facts file {path} unreadable: {exc}", file=sys.stderr)
        return None
    if not isinstance(facts, dict) or facts.get("version") != FACTS_VERSION:
        print(f"brief_facts: facts file {path} is not version {FACTS_VERSION}", file=sys.stderr)
        return None
    missing = [k for k in _FACTS_KEYS if k not in facts]
    if missing or not isinstance(facts["totals"], dict) or not isinstance(facts["clusters"], dict):
        print(f"brief_facts: facts file {path} lacks {missing or 'its shape'}", file=sys.stderr)
        return None
    try:
        m = _STATE_SIG.search(survey.read_text())
    except OSError:
        m = None
    if m and m.group(1) != facts["state_sig"]:
        print(
            f"brief_facts: facts file {path} is of another state than its survey", file=sys.stderr
        )
        return None
    return facts


def _facts_label(facts: dict | None, survey: pathlib.Path) -> str:
    if facts is None:
        # FALLBACK: the markdown parsers stand in until the survey writes the facts file everywhere; this branch goes then.
        return "markdown survey (no facts file)"
    dry = ", dry run" if facts.get("dry_run") else ""
    return f"facts file {facts_path(survey).name}{dry}"


def groups_of(text: str, facts: dict | None) -> dict[str, int]:
    """Open boxes by group: the facts file's totals, else the markdown `## Totals` table."""
    if facts is not None:
        return {str(k): int(v) for k, v in facts["totals"].items() if str(k) != "total"}
    return survey_groups(text)


def startable_of(text: str, facts: dict | None, limit: int = 5) -> list[str]:
    """The first startable code clusters as `cluster: plan, boxes`: from the facts file, else the markdown table."""
    if facts is None:
        return startable_rows(text, limit)
    rows = []
    for c in (facts["clusters"].get("startable") or [])[:limit]:
        boxes = [b for b in c.get("boxes") or [] if isinstance(b, dict)]
        plans = list(
            dict.fromkeys(pathlib.PurePosixPath(str(b.get("plan", "?"))).name for b in boxes)
        )
        sigs = [f"`{b.get('sig', '?')}`" for b in boxes]
        shown = ", ".join(sigs) if len(sigs) <= 3 else f"{len(sigs)} boxes"
        rows.append(f"{c.get('id', '?')}: {' + '.join(plans) or '(no plan)'}, {shown}")
    return rows


def box_status(
    branch: str, survey_dir: pathlib.Path = SURVEY_DIR, queue: pathlib.Path = QUEUE
) -> str:
    """The open Promoted boxes by group, from the newest writers-now survey of this branch (its facts file when one is there), with the overall progress lines of QUEUE.md.

    A survey lives under /tmp, which a reboot empties; its absence is said plainly rather than printed as an empty table.
    """
    lines: list[str] = []
    try:
        lines += [
            x
            for x in queue.read_text().splitlines()
            if x.startswith(("- Plans done:", "- Boxes done:", "- Boxes open:"))
        ][:3]
    except OSError as exc:
        lines.append(f"(QUEUE.md unreadable: {exc})")
    surveys = (
        sorted(survey_dir.glob(f"{branch}-*Z.md"), key=lambda q: q.stat().st_mtime)
        if survey_dir.is_dir()
        else []
    )
    if not surveys:
        lines.append(
            f"(no writers-now survey of {branch} under {survey_dir}: run /r-writers to compile one)"
        )
        return "\n".join(lines)
    newest = surveys[-1]
    age = int((datetime.datetime.now(datetime.UTC).timestamp() - newest.stat().st_mtime) // 60)
    text = newest.read_text()
    facts = read_facts(newest)
    lines.append(f"Survey: {newest} ({age} min old; from the {_facts_label(facts, newest)})")
    if facts is not None:
        groups = groups_of(text, facts)
        rows = [f"| {g} | {n} |" for g, n in groups.items()]
        lines.append(
            "Totals by group:\n| group | boxes |\n|---|---|\n"
            + "\n".join([*rows, f"| total | {sum(groups.values())} |"])
        )
        targets = [
            f"| {t.get('target', '?')} | {t.get('startable', 0)} | {t.get('state', '')} | {t.get('item', '')} |"
            for t in facts.get("targets") or []
        ]
        if targets:
            lines.append(
                "Live targets (startable, state, and who holds them):\n"
                "| target | startable | state | runner item or hold reason |\n|---|---|---|---|\n"
                + "\n".join(targets)
            )
        return "\n".join(lines)
    totals = _md_section(text, "Totals")
    lines.append("Totals by group:\n" + (totals or "(the survey has no Totals table)"))
    staffing = _md_section(text, "Staffing")
    if staffing:
        lines.append("Live targets (startable of open, and who holds them):\n" + staffing)
    return "\n".join(lines)


# --- progress bars -----------------------------------------------------------
# The survey's open-box groups, folded into the slices of the whole-plan bar (operator ruling ASKED:2026-12-12T13:0xZ: seven slices for the open part, the done part split by tree).
SLICE_OF_GROUP = {
    "PRESENT": "landed, not ticked",
    "LANDED-UNTICKED": "landed, not ticked",
    "CLOSED-BY-RULING": "landed, not ticked",
    "IN-LEASE": "in a lease / land queue",
    "CODE-START": "codeable now",
    "CODE-LEAD": "codeable now",
    "HELD": "codeable, waiting on others",
    # Every class of `wl_survey.LIVE_RUN_CLASSES`: the four runner targets and the two off-runner groups.
    "LIVE-BENCH": "live runs",
    "LIVE-HOSTINGER": "live runs",
    "LIVE-VM": "live runs",
    "LIVE-PROD": "live runs",
    "VMCHECK-SUITE": "live runs",
    "HAND-DRILL": "live runs",
    "GITHUB": "outside us (GitHub, time, operator)",
    "TIME": "outside us (GitHub, time, operator)",
    "OPERATOR": "outside us (GitHub, time, operator)",
    "UNSURE": "not yet classified",
}
# Slice order and glyph. Each glyph is distinct so the bar reads without colour.
SLICES = (
    ("done, on main", "█"),
    ("done, in the open PR", "▓"),
    ("done, on the development branch", "▒"),
    ("landed, not ticked", "░"),
    ("in a lease / land queue", "="),
    ("codeable now", "+"),
    ("codeable, waiting on others", "~"),
    ("live runs", "^"),
    ("outside us (GitHub, time, operator)", "·"),
    ("not yet classified", "?"),
)
LIVE_GROUPS = tuple(g for g, s in SLICE_OF_GROUP.items() if s == "live runs")
BAR_WIDTH = 60
SURVEY_MAX_AGE_MIN = 30
# /r-brief expands the gatherer under a 120 s limit; a dry-run compile takes about a minute, and the sections after the bars need a margin to print.
EXPANSION_LIMIT_S = 120
COMPILE_ESTIMATE_S = 60
PRINT_MARGIN_S = 10
LANDING_TREE = ROOT.parent / f"{ROOT.name}-landing"
HISTORY = ROOT / ".ci" / "cache" / "brief" / "progress-history.jsonl"


def bar(parts: list[tuple[int, str]], width: int = BAR_WIDTH) -> str:
    """One stacked bar: each (count, glyph) gets a share of `width` by largest remainder, and a nonzero part never rounds to nothing."""
    total = sum(n for n, _ in parts)
    if total <= 0:
        return "(no boxes)"
    raw = [n * width / total for n, _ in parts]
    cells = [max(1, int(r)) if n else 0 for r, (n, _) in zip(raw, parts, strict=True)]
    while sum(cells) > width:
        i = max(range(len(cells)), key=lambda k: (cells[k] - raw[k], cells[k]))
        cells[i] -= 1
    order = sorted(range(len(cells)), key=lambda k: raw[k] - cells[k], reverse=True)
    for k in order:
        if sum(cells) >= width:
            break
        if parts[k][0]:
            cells[k] += 1
    return "".join(g * c for c, (_, g) in zip(cells, parts, strict=True))


def _ci_paths():
    """`.ci/rediacc_ci/paths.py`, loaded by file so the canonical hooks hop is reachable without `.ci` on the path."""
    spec = importlib.util.spec_from_file_location(
        "_rediacc_paths", ROOT / ".ci" / "rediacc_ci" / "paths.py"
    )
    if spec is None or spec.loader is None:
        raise ImportError("cannot load .ci/rediacc_ci/paths.py")
    paths = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(paths)
    return paths


def _plan_counter():
    """The queue's own plan modules (`wl_planqueue` and its plan gate), reached through the canonical hooks hop."""
    paths = _ci_paths()
    paths.on_sys_path(paths.hooks_stop_dir(ROOT))
    return importlib.import_module("wl_planqueue")


def _done_at_ref(ref: str, queue_text: str) -> int | None:
    """Ticked boxes across the Promoted plans of `queue_text` (the HEAD list), as each plan file reads at `ref`; a plan absent at `ref` counts nothing."""
    try:
        wq = _plan_counter()
        gate = wq._plan_gate()
    except (ImportError, OSError, AttributeError) as exc:
        print(f"brief_facts: plan counter unreadable: {exc}", file=sys.stderr)
        return None
    done = 0
    for rel in {rel for _, rel in wq.promoted_numbered(queue_text)}:
        _opened, ticked, why = gate.open_boxes(str(ROOT), rel, ref)
        if not why:
            done += ticked
    return done


def _open_pr_head(branch: str) -> tuple[str, str]:
    """(label, ref) of the open pull request whose head the PR slice counts, or ("", "") when none is open.

    The PR is read from GitHub (`gh pr list`): the landing tree's PR branch when it holds one, else the PR of this tree's branch (the development branch's draft), else the first open PR. The ref is the PR head commit when it exists locally, else `origin/<head branch>`. When GitHub cannot be read, the pushed `origin/<branch>` stands in and the label says so.
    """
    landing = ""
    if (LANDING_TREE / ".git").exists():
        res = subprocess.run(
            ["git", "-C", str(LANDING_TREE), "branch", "--show-current"],
            capture_output=True,
            text=True,
            check=False,
        )
        landing = "" if res.returncode else res.stdout.strip()
    try:
        res = subprocess.run(
            [
                "gh",
                "pr",
                "list",
                "--state",
                "open",
                "--json",
                "number,headRefName,headRefOid,isDraft",
            ],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
            timeout=20,
        )
        prs = json.loads(res.stdout) if res.returncode == 0 else None
    except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
        print(f"brief_facts: open PR unreadable: {exc}", file=sys.stderr)
        prs = None
    if prs is None:
        fallback = f"origin/{branch}"
        ok = subprocess.run(
            ["git", "rev-parse", "--verify", "-q", fallback],
            cwd=ROOT,
            capture_output=True,
            check=False,
        )
        return (
            (f"{fallback} (GitHub unreadable, pushed branch used)", fallback)
            if ok.returncode == 0
            else ("", "")
        )
    if not prs:
        return "", ""
    pick = next(
        (pr for pr in prs if landing and landing != "main" and pr["headRefName"] == landing), None
    )
    pick = pick or next((pr for pr in prs if pr["headRefName"] == branch), None) or prs[0]
    oid = pick.get("headRefOid", "")
    has = (
        oid
        and subprocess.run(
            ["git", "cat-file", "-e", f"{oid}^{{commit}}"],
            cwd=ROOT,
            capture_output=True,
            check=False,
        ).returncode
        == 0
    )
    ref = oid if has else f"origin/{pick['headRefName']}"
    draft = " draft" if pick.get("isDraft") else ""
    return f"#{pick['number']}{draft} on {pick['headRefName']} at {(oid or ref)[:10]}", ref


def fresh_survey(
    branch: str, survey_dir: pathlib.Path = SURVEY_DIR, budget_s: float | None = None
) -> tuple[pathlib.Path | None, str]:
    """The newest survey of `branch`, compiled afresh in dry-run mode (records nothing) when it is missing or older than SURVEY_MAX_AGE_MIN.

    `budget_s` is the time left for a compile (None: what remains of EXPANSION_LIMIT_S since the gatherer started, less PRINT_MARGIN_S). A stale survey is kept, with its age said, when the budget cannot fit COMPILE_ESTIMATE_S; a compile that starts runs under a timeout of the budget, and running out of it falls back to the stale survey too.
    """
    if budget_s is None:
        budget_s = EXPANSION_LIMIT_S - (time.monotonic() - _START) - PRINT_MARGIN_S
    surveys = (
        sorted(survey_dir.glob(f"{branch}-*Z.md"), key=lambda q: q.stat().st_mtime)
        if survey_dir.is_dir()
        else []
    )
    now = datetime.datetime.now(datetime.UTC)
    if surveys:
        age = int((now.timestamp() - surveys[-1].stat().st_mtime) // 60)
        if age <= SURVEY_MAX_AGE_MIN:
            return surveys[-1], f"{age} min old"
    me = os.environ.get("CLAUDE_CODE_SESSION_ID", "")[:8]
    if not me:
        if surveys:
            return surveys[-1], f"{age} min old; no session id to rebuild it"
        return None, "no survey, and no session id to compile one"
    if surveys and budget_s < COMPILE_ESTIMATE_S:
        return (
            surveys[-1],
            f"{age} min old; no time left to rebuild it ({int(max(budget_s, 0))} s left, a compile takes about {COMPILE_ESTIMATE_S} s)",
        )
    if budget_s <= 0:
        return None, "no survey, and no time left to compile one"
    survey_dir.mkdir(parents=True, exist_ok=True)
    path = survey_dir / f"{branch}-{now.strftime('%Y%m%dT%H%M')}Z.md"
    try:
        res = subprocess.run(
            [
                "python3",
                ".claude/hooks/stop/worklist.py",
                "--writers-now-survey",
                me,
                str(path),
                "--dry-run",
            ],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
            timeout=budget_s,
        )
    except subprocess.TimeoutExpired:
        why = f"the rebuild timed out after {int(budget_s)} s"
        return (surveys[-1], f"{age} min old; {why}") if surveys else (None, why)
    if res.returncode == 0 and path.is_file():
        return path, "compiled just now (dry run)"
    tail = (res.stderr or res.stdout).strip().splitlines()[-1:] or ["no output"]
    if surveys:
        return surveys[
            -1
        ], f"{age} min old; the rebuild failed rc={res.returncode}: {tail[0][:160]}"
    return None, f"the rebuild failed rc={res.returncode}: {tail[0][:160]}"


def survey_groups(text: str) -> dict[str, int]:
    """The `## Totals` table of a survey as {group: boxes}."""
    out: dict[str, int] = {}
    for line in _md_section(text, "Totals").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 2 and cells[1].isdigit() and cells[0] not in ("group", "total"):
            out[cells[0]] = int(cells[1])
    return out


def startable_rows(text: str, limit: int = 5) -> list[str]:
    """The first rows of the survey's `### Startable now` table, as `cluster: plan, boxes`."""
    rows: list[str] = []
    inside = False
    for line in text.splitlines():
        if line.startswith("### "):
            inside = line[4:].strip() == "Startable now"
            continue
        if line.startswith("## "):
            inside = False
        if inside and line.startswith("| ") and not line.startswith("| id") and "---" not in line:
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if len(cells) >= 3:
                boxes = [b for b in cells[2].split(",") if b.strip()]
                shown = cells[2] if len(boxes) <= 3 else f"{len(boxes)} boxes"
                rows.append(f"{cells[0]}: {cells[1]}, {shown}")
        if len(rows) >= limit:
            break
    return rows


def _queue_counts() -> dict[str, int]:
    """Land queue entries by state now, and landings today, from the status listing and the event log."""
    status = _run(["./run.sh", "worktree", "land", "--queue", "--status"], 400)
    counts = {
        "running": len(re.findall(r"^\s+\d+ running ", status, re.MULTILINE)),
        "pending": len(re.findall(r"^\s+\d+ pending ", status, re.MULTILINE)),
    }
    m = re.search(r"(\d+) deferred", status)
    counts["set aside"] = int(m.group(1)) if m else 0
    today = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%d")
    landed = 0
    # The common git dir: in a lease or a linked worktree `.git` is a file, and the queue log lives in the main checkout's git dir.
    common = _run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], 1).strip()
    log = (
        pathlib.Path(common if common.startswith("/") else ROOT / ".git")
        / "rediacc-land-queue.jsonl"
    )
    try:
        for line in log.read_text().splitlines():
            if '"landed"' in line and today in line:
                landed += 1
    except OSError as exc:
        print(f"brief_facts: land queue log unreadable: {exc}", file=sys.stderr)
    counts["landed today"] = landed
    return counts


def _legend(rows: list[tuple[str, str, int]], total: int, prev: dict[str, int]) -> list[str]:
    out = []
    for name, glyph, n in rows:
        pct = f"{n * 100 / total:4.1f}%" if total else "   -"
        delta = ""
        if name in prev:
            d = n - prev[name]
            delta = f"  ({'+' if d >= 0 else ''}{d} since last brief)" if d else "  (no change)"
        out.append(f"{glyph} {name:<38} {n:>5} {pct}{delta}")
    return out


def progress_bars(branch: str, history: pathlib.Path | None = None) -> str:
    """The whole-plan bar (done split by tree, open split by survey group), the tree bars and the codeable-now list, with the change since the previous brief."""
    history = HISTORY if history is None else history
    try:
        queue_text = QUEUE.read_text()
    except OSError as exc:
        return f"(QUEUE.md unreadable: {exc})"
    m = re.search(r"- Boxes done: (\d+) of (\d+)", queue_text)
    if not m:
        return "(QUEUE.md has no 'Boxes done' line; run its render)"
    done_head, total = int(m.group(1)), int(m.group(2))
    done_main = _done_at_ref("origin/main", queue_text)
    pr_label, pr = _open_pr_head(branch)
    done_pr = _done_at_ref(pr, queue_text) if pr else None
    main_n = min(done_main or 0, done_head)
    pr_n = max(0, min(done_pr or 0, done_head) - main_n)
    dev_n = done_head - main_n - pr_n
    survey, how = fresh_survey(branch)
    text = survey.read_text() if survey else ""
    facts = read_facts(survey) if survey else None
    if survey:
        how = f"{how}; from the {_facts_label(facts, survey)}"
    groups = groups_of(text, facts)
    open_slices: dict[str, int] = {}
    for g, n in groups.items():
        # A group this map does not know yet is drawn as not yet classified, never dropped from the bar or binned into a slice it may not belong to.
        name = SLICE_OF_GROUP.get(g, "not yet classified")
        open_slices[name] = open_slices.get(name, 0) + n
    counts = {
        "done, on main": main_n,
        "done, in the open PR": pr_n,
        "done, on the development branch": dev_n,
        **open_slices,
    }
    rows = [(name, glyph, counts.get(name, 0)) for name, glyph in SLICES]
    prev: dict[str, int] = {}
    try:
        last = history.read_text().splitlines()[-1:] if history.is_file() else []
        if last:
            prev = json.loads(last[0]).get("slices", {})
    except (OSError, ValueError) as exc:
        print(f"brief_facts: progress history unreadable: {exc}", file=sys.stderr)
    shown = sum(n for _, _, n in rows)
    lines = [
        f"Plan boxes {total}  (done {done_head}, {done_head * 100 // total if total else 0}%)",
        "[" + bar([(n, g) for _, g, n in rows]) + "]",
        *_legend(rows, shown, prev),
        f"open boxes by group: survey {survey or '(none)'} ({how})",
    ]
    if done_main is None:
        lines.append(
            "(main's count unreadable: the done part is all shown on the development branch)"
        )
    if not pr:
        lines.append("(no open pull request: the PR slice is empty)")
    else:
        lines.append(
            f"open PR: {pr_label}; its slice counts boxes ticked at the PR head and not on main"
        )
    if groups and sum(groups.values()) != total - done_head:
        lines.append(
            f"(the survey counts {sum(groups.values())} open boxes, QUEUE.md {total - done_head}: the survey is older than the last tick)"
        )
    q = _queue_counts()
    lease_dirs = [p for p in (ROOT / ".claude" / "worktrees").glob("*") if p.is_dir()]
    lines += [
        "",
        f"Land queue  [{bar([(q['landed today'], '█'), (q['running'], '▓'), (q['pending'], '░'), (q['set aside'], '!')], 40)}]",
        f"  █ landed today {q['landed today']}   ▓ running {q['running']}   ░ pending {q['pending']}   ! set aside {q['set aside']}",
        f"Lease trees {len(lease_dirs)}  (in the queue: {q['running'] + q['pending']} entries; set aside {q['set aside']})",
    ]
    live = {k: v for k, v in groups.items() if k in LIVE_GROUPS}
    if live:
        lines.append(
            "Proof tree, live boxes still owed: "
            + ", ".join(f"{k.lower().replace('live-', '')} {v}" for k, v in live.items())
        )
    start = startable_of(text, facts)
    if start:
        lines += ["", "Codeable now (top startable groups):", *[f"  {r}" for r in start]]
    try:
        history.parent.mkdir(parents=True, exist_ok=True)
        with history.open("a") as fh:
            fh.write(
                json.dumps(
                    {
                        "at": datetime.datetime.now(datetime.UTC).isoformat(timespec="seconds"),
                        "slices": counts,
                    }
                )
                + "\n"
            )
    except OSError as exc:
        print(f"brief_facts: progress history not written: {exc}", file=sys.stderr)
    return "\n".join(lines)


def gather(window: str) -> list[tuple[str, str]]:
    branch = _run(["git", "branch", "--show-current"], 2).strip()
    # The bars start first and run beside the other sections: a stale survey takes about a minute to rebuild, and /r-brief expands this script under a 120 s limit.
    # The slow reads (the tree map about 18 s, the lease listing over 120 s on 2026-12-17) start beside them, each cut off by `_run` at the budget.
    jobs: list[tuple[Any, ...]] = [
        (progress_bars, branch),
        (_run, ["./run.sh", "worktree", "landing", "--status"], 10),
        (_run, ["./run.sh", "worktree", "leases"], 30),
    ]
    pool = concurrent.futures.ThreadPoolExecutor(max_workers=len(jobs))
    bars, trees, leases = (pool.submit(*job) for job in jobs)
    me = os.environ.get("CLAUDE_CODE_SESSION_ID", "")[:8]
    log = ["log", f"--since={window}", "--no-merges", LOG_FORMAT]
    sections = [
        ("UTC now", datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%MZ")),
        ("Branch (this tree)", branch),
        # PLAN-lease-backlog.md LB2: the one verdict (repair, drain, build) the brief leads with and picks its prompts by.
        (
            "Pipeline health",
            _run(["env", "PYTHONPATH=.ci", "python3", "-m", "rediacc_ci.dev.land_backlog"], 60),
        ),
        ("Trees (development, landing, proof, leases)", trees.result()),
        ("Land queue", _run(["./run.sh", "worktree", "land", "--queue", "--status"], 25)),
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
        ("Worklist health", _worklist_health()),
        (
            "Status table",
            # `--status` takes the session prefix; without it the verb prints its usage, which this section showed until 2026-12-17.
            _run(["python3", ".claude/hooks/stop/worklist.py", "--status", me], 40)
            if me
            else "(no session id in CLAUDE_CODE_SESSION_ID: the status table needs one)",
        ),
        ("Progress bars", bars.result()),
        ("Box status (open Promoted boxes by group)", box_status(branch)),
        ("Leases", leases.result()),
        ("Session STATE.md files", _state_files()),
    ]
    pool.shutdown(wait=True)
    return sections


# THE WORKLIST-HEALTH FACT (agent/plans/PLAN-worklist-retirement.md WR6). This section used to be the whole `worklist.py --list --open` output (6,186 lines, about 580 KB on 2026-12-19), which /r-brief truncated and summarised only for its `[?]` rows, so 3,082 open rows piled up unseen. It is now counts by state, age and origin, the themes of the oldest rows, every `[?]` row in full, and the stalest `[>]` rows with a count of the rest.
AGE_BUCKETS = ((2, "under 2 days"), (7, "2 to 7 days"), (None, "over 7 days"))
ORIGIN_RULES = (
    ("report fold", re.compile(r"report-fold:")),
    ("spawn-track", re.compile(r"spawn-track|agent a[0-9a-f]{16}")),
    ("migrated", re.compile(r"migrated from")),
)
LEASED_SHOWN = 10
THEME_TAG_RE = re.compile(r"^\(\w{8}\)\s*")


def _age_days(stamp: str, now: datetime.datetime) -> float | None:
    try:
        when = datetime.datetime.strptime(
            stamp[:20].rstrip("Z") + "Z", "%Y-%m-%dT%H:%M:%SZ"
        ).replace(tzinfo=datetime.UTC)
    except ValueError:
        return None
    return (now - when).total_seconds() / 86400


def worklist_health(items: list[dict], retired: int, now: datetime.datetime) -> str:
    """The health of the worklist: counts by state, the open rows by age and by origin, the five commonest openings among rows idle over 7 days, every `[?]` row, and the LEASED_SHOWN stalest `[>]` rows with a count of the rest (review finding b406516b.1)."""
    states = {" ": 0, "?": 0, ">": 0}
    for r in items:
        if r.get("state") in states:
            states[r["state"]] += 1
    lines = [
        "open %d, waiting on the operator [?] %d, leased [>] %d, retired %d"
        % (states[" "], states["?"], states[">"], retired)
    ]
    open_rows = [r for r in items if r.get("state") == " "]
    ages = {label: 0 for _d, label in AGE_BUCKETS}
    old: list = []
    origins: dict[str, int] = {}
    for r in open_rows:
        age = _age_days(str(r.get("upd") or r.get("first") or ""), now)
        for limit, label in AGE_BUCKETS:
            if age is not None and (limit is None or age < limit):
                ages[label] += 1
                break
        if age is not None and age >= 7:
            old.append(r)
        text = "%s %s" % (r.get("text") or "", r.get("lastnote") or "")
        origin = next((name for name, rule in ORIGIN_RULES if rule.search(text)), "hand-added")
        origins[origin] = origins.get(origin, 0) + 1
    lines.append("open rows by age: " + ", ".join("%s %d" % (k, v) for k, v in ages.items()))
    lines.append(
        "open rows by origin: "
        + ", ".join("%s %d" % (k, v) for k, v in sorted(origins.items(), key=lambda kv: -kv[1]))
    )
    themes: dict[str, int] = {}
    for r in old:
        words = THEME_TAG_RE.sub("", str(r.get("text") or "")).split()[:3]
        if words:
            key = " ".join(words)
            themes[key] = themes.get(key, 0) + 1
    if themes:
        lines.append(
            "commonest openings of rows idle over 7 days: "
            + "; ".join(
                "%s (%d)" % (k, v) for k, v in sorted(themes.items(), key=lambda kv: -kv[1])[:5]
            )
        )
    row = "%s #%s %s -- %s"
    lines.extend(
        row
        % ("[?]", r.get("id"), str(r.get("text") or "")[:160], str(r.get("lastnote") or "")[:100])
        for r in items
        if r.get("state") == "?"
    )
    # The leased rows: the stalest LEASED_SHOWN in full, the rest as a count, so a pile of dead leases cannot blow the brief up again.
    leased = sorted(
        (r for r in items if r.get("state") == ">"), key=lambda r: str(r.get("upd") or "")
    )
    lines.extend(
        row
        % ("[>]", r.get("id"), str(r.get("text") or "")[:160], str(r.get("lastnote") or "")[:100])
        for r in leased[:LEASED_SHOWN]
    )
    if len(leased) > LEASED_SHOWN:
        lines.append(
            "[>] and %d more leased row(s), newer than those above" % (len(leased) - LEASED_SHOWN)
        )
    return "\n".join(lines)


def _worklist_health() -> str:
    """`worklist_health` over this checkout's store, read in process; a store that cannot be read says so."""
    try:
        paths = _ci_paths()
        paths.on_sys_path(paths.hooks_stop_dir(ROOT))
        core = importlib.import_module("wl_core")
        store = importlib.import_module("wl_store")
        fold = store.load(core.worklist_for(core.project_start()), sync=False)
    except (ImportError, OSError, ValueError, RuntimeError) as exc:
        # The brief reads a fact: a store that fails to import, open or parse is named in the section; any other exception is a defect of the reader and raises (review finding b406516b.2).
        return "the worklist could not be read: %s: %s" % (type(exc).__name__, str(exc)[:200])
    return worklist_health(
        list(fold.items), len(getattr(fold, "retired", ())), datetime.datetime.now(datetime.UTC)
    )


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
