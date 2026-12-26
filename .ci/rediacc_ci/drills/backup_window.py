"""The backup-window guard of the mutating live steps on a production machine (finding #5ec68285).

The machine's backup timers (`rediacc-backup-*.timer`, the nightly one fires at 02:00:00 UTC) stage the production repositories; a fork, up or `delete --force` made while one runs races its staging (hostinger, 2026-11-06 at 01:58Z: a probe fork of `observability` was deleted under the 02:00 nightly, which failed on it). A mutating live step therefore reads the timers first and refuses to start when the machine's clock is within `LEAD_S` before a trigger or `TAIL_S` after it. The trigger is the timer's NEXT and its LAST.

ROLLING PER-REPO TIMERS (operator ruling ASKED:2026-12-13T08:25Z). A per-repo backup timer (`.repo.<name>.<tag>`, not a `.verify` job) whose NEXT and LAST lie at most `ROLLING_MAX_PERIOD_S` apart is a rolling backup (hostinger's mail fires every 5 min); `window_verdict(ignore_rolling=True)` leaves it, its running service and the backup processes it accounts for out of the verdict and names what it ignored. The nightly, any per-repo timer with a longer or unknown period, and every verify job still count. The default judges every timer, as before.

THE NEXT CLEAR TIME is projected: each judged timer is assumed to repeat at its last-to-next period, so a timer firing again inside the wait is counted; a timer whose period is no longer than its own window has no clear time, and the message says so rather than naming one.

`timers_script` is the one read (root-free, `systemctl list-timers` under `TZ=UTC` plus the machine's own clock); `parse_timers`, `parse_now` and `window_verdict` are pure and pinned by `tests/test_drills_backup_window.py`. An unreadable or unparseable read refuses too, since an unchecked window is not a clear one.
"""

from __future__ import annotations

import datetime as dt
import re
from typing import TYPE_CHECKING, NamedTuple

if TYPE_CHECKING:
    from collections.abc import Callable

LEAD_S = 5 * 60
TAIL_S = 45 * 60
# What the caller's own run may take: a start is refused when a trigger falls inside [now, now + RUN_BUDGET_S + LEAD_S], and, past a trigger, until TAIL_S after it.
RUN_BUDGET_S = 30 * 60
UNIT_PREFIX = "rediacc-backup-"
RUNNING_BEGIN = "RUNNING-BEGIN"
RUNNING_END = "RUNNING-END"
LIST_FAILED = "LIST-UNITS-FAILED"
# A backup process row names the unit whose cgroup holds it (`<pid> unit=<name>.service <cmdline>`), or `unit=-` for one no backup unit runs.
PROC_UNIT = "unit="
# A per-repo timer firing at least this often is a rolling backup (`is_rolling`).
ROLLING_MAX_PERIOD_S = 60 * 60
# How far ahead a clear time is projected before the message gives up naming one.
PROJECT_S = 24 * 60 * 60

_STAMP = re.compile(r"\w{3} (\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) (\w+)")
_UNIT = re.compile(r"(%s\S*\.timer)" % re.escape(UNIT_PREFIX))
# A per-repo unit (`<strategy>.repo.<name>.<tag>.timer` or `.service`), its repo part with the `:` of the ref spelled `.`.
_REPO_UNIT = re.compile(r"\.repo\.(.+?)(?:\.(?:timer|service))?$")


class Timer(NamedTuple):
    unit: str
    triggers: list[int]
    utc: bool


def covers_repo(unit: str, repo: str | None) -> bool:
    """Whether a backup unit can touch `repo`. A unit that is not per-repo (the nightly, a datastore's) covers every repo, and so does any unit when no repo is named. A per-repo unit covers the repo whose ref it carries: `mail` is covered by `.repo.mail.latest`, `mail:pre` only by `.repo.mail.pre`."""
    if repo is None:
        return True
    found = _REPO_UNIT.search(unit)
    if not found:
        return True
    want = repo.replace(":", ".")
    part = found.group(1)
    return part == want or part.startswith(want + ".")


def period(timer: Timer) -> int | None:
    """The timer's last-to-next period in seconds, or None when either stamp is missing (`n/a`)."""
    if len(timer.triggers) != 2:
        return None
    gap = timer.triggers[0] - timer.triggers[1]
    return gap if gap > 0 else None


def is_rolling(timer: Timer) -> bool:
    """A rolling per-repo backup: a `.repo.` unit that is not a verify job, with a known period of at most `ROLLING_MAX_PERIOD_S`."""
    gap = period(timer)
    return (
        bool(_REPO_UNIT.search(timer.unit))
        and ".verify." not in timer.unit
        and gap is not None
        and gap <= ROLLING_MAX_PERIOD_S
    )


def _stem(unit: str) -> str:
    return unit.removesuffix(".timer").removesuffix(".service")


def _row_unit(row: str) -> str:
    """The unit a running row belongs to: a process row's `unit=` word (`-` when no backup unit holds it), else the row's first word (a service row's unit; an untagged process row's pid, which no rolling unit matches, so it blocks)."""
    words = row.split()
    tagged = [w.removeprefix(PROC_UNIT) for w in words if w.startswith(PROC_UNIT)]
    return tagged[0] if tagged else words[0]


def process_script(proc: str = "/proc") -> str:
    """The shell loop printing one row per renet backup process, `<pid> unit=<name>.service <cmdline>`: the unit read from the process's cgroup under `proc`, or `unit=-` when no backup unit holds it."""
    return (
        "for p in $(pgrep -f '[r]enet backup (snapshot|verify|push)'); do "
        "u=$(grep -o '" + UNIT_PREFIX + "[^/]*\\.service' " + proc + "/$p/cgroup 2>/dev/null"
        " | head -1); "
        'echo "$p ' + PROC_UNIT + "${u:--} $(tr '\\0' ' ' < " + proc + '/$p/cmdline 2>/dev/null)"; '
        "done;"
    )


def timers_script() -> str:
    """The shell to run on the machine: the timer table in UTC, then the machine's clock as an epoch (`NOW=`)."""
    return (
        "TZ=UTC systemctl list-timers --all --no-pager; echo NOW=$(date -u +%s); "
        "echo " + RUNNING_BEGIN + "; "
        "systemctl list-units --all --no-legend --plain '" + UNIT_PREFIX + "*.service' "
        "--state=activating,active,deactivating || echo '"
        + LIST_FAILED
        + "'; "
        + process_script()
        + " echo "
        + RUNNING_END
    )


def parse_running(text: str) -> list[str] | None:
    """The rows between the markers (a backup service in an active state, a renet backup process), or None when a marker is missing."""
    lines = text.splitlines()
    try:
        begin = lines.index(RUNNING_BEGIN)
        end = lines.index(RUNNING_END, begin)
    except ValueError:
        return None
    return [ln.strip() for ln in lines[begin + 1 : end] if ln.strip()]


def parse_now(text: str) -> int | None:
    m = re.search(r"^NOW=(\d+)\s*$", text, re.MULTILINE)
    return int(m.group(1)) if m else None


def _epoch(stamp: str, zone: str) -> int | None:
    if zone not in ("UTC", "GMT"):
        return None
    try:
        when = dt.datetime.strptime(stamp, "%Y-%m-%d %H:%M:%S").replace(tzinfo=dt.UTC)
    except ValueError:
        return None
    return int(when.timestamp())


def parse_timers(text: str) -> list[Timer]:
    """One row per `rediacc-backup-*.timer` line: its unit, the epochs of its NEXT and LAST (`n/a` is skipped) and whether every stamp was in UTC."""
    rows: list[Timer] = []
    for line in text.splitlines():
        unit = _UNIT.search(line)
        if not unit:
            continue
        triggers: list[int] = []
        utc = True
        for stamp in _STAMP.finditer(line[: unit.start()]):
            epoch = _epoch(stamp.group(1), stamp.group(2))
            if epoch is None:
                utc = False
            else:
                triggers.append(epoch)
        rows.append(Timer(unit.group(1), triggers, utc))
    return rows


def _utc(epoch: int) -> str:
    return dt.datetime.fromtimestamp(epoch, dt.UTC).strftime("%Y-%m-%d %H:%M:%SZ")


def window_verdict(
    text: str,
    now: int | None = None,
    run_s: int = RUN_BUDGET_S,
    *,
    require_timer: bool = False,
    check_running: bool = True,
    repo: str | None = None,
    ignore_rolling: bool = False,
) -> tuple[bool, str]:
    """(clear, why) from a `timers_script` read. `ignore_rolling` leaves rolling per-repo timers (`is_rolling`), their services and the backup processes they account for out (see the module docstring). `now` defaults to the read's own `NOW=` line. With `repo` (name or name:tag) a per-repo timer or service of ANOTHER repo is not judged: a repo on a 5-minute rolling timer would otherwise hold every other repo's run inside its 45-minute tail forever. A timer that covers no one repo (the nightly) and the target's own still count. Refuses when a backup is running now (`check_running`), and inside [trigger - LEAD_S - run_s, trigger + TAIL_S] of any backup timer, naming the next clear time.
    `run_s` is the time the caller's own run needs; 0 re-checks a moment before one destructive step. `require_timer` refuses a machine that lists no backup timer at all."""
    if now is None:
        now = parse_now(text)
    if now is None:
        return False, "backup-window: the machine's clock was not read, so the window is unchecked"
    if "NEXT" not in text:
        return False, "backup-window: the timer table was not read, so the window is unchecked"
    listed = parse_timers(text)
    rolling = {_stem(r.unit) for r in listed if ignore_rolling and is_rolling(r)}
    ignored = (
        " (ignoring rolling per-repo timer(s) %s)" % ", ".join(sorted(rolling)) if rolling else ""
    )
    if check_running:
        running = parse_running(text)
        if running is None:
            return (
                False,
                "backup-window: the running-backup read has no markers, so it is unchecked",
            )
        if LIST_FAILED in running:
            return (
                False,
                "backup-window: the backup unit listing failed, so a running backup is unchecked",
            )
        # A process row's first word is its pid, so the repo is judged by the unit its cgroup names (`unit=-` covers every repo).
        running = [row for row in running if covers_repo(_row_unit(row), repo)]
        # A process is a rolling backup's only when its cgroup names that unit; an unattributed one still blocks.
        running = [row for row in running if _stem(_row_unit(row)) not in rolling]
        if running:
            return False, "backup-window: refused, a backup is running: %s%s" % (
                "; ".join(running),
                ignored,
            )
    rows = [r for r in listed if covers_repo(r.unit, repo) and _stem(r.unit) not in rolling]
    if any(not r.utc for r in rows):
        return (
            False,
            "backup-window: a backup timer stamp is not a readable UTC time, so the window is unchecked",
        )
    if require_timer and not listed:
        return (
            False,
            "backup-window: no %s*.timer is listed, so the window is unchecked" % UNIT_PREFIX,
        )
    windows = [
        (trig - LEAD_S - run_s, trig + TAIL_S, "%s at %s" % (r.unit, _utc(trig)))
        for r in rows
        for trig in r.triggers
    ]
    holds = [(end, why) for start, end, why in windows if start <= now <= end]
    if not holds:
        return True, "backup-window: clear at %s (%d backup timer(s))%s" % (
            _utc(now),
            len(rows),
            ignored,
        )
    span = LEAD_S + run_s + TAIL_S
    endless = sorted(r.unit for r in rows if (period(r) or span + 1) <= span)
    # Each timer repeats at its period: its later triggers bound the clear time too.
    for r in rows:
        gap = period(r)
        if gap is None or r.unit in endless:
            continue
        trig = r.triggers[0] + gap
        while trig - LEAD_S - run_s <= now + PROJECT_S:
            windows.append((trig - LEAD_S - run_s, trig + TAIL_S, r.unit))
            trig += gap
    # The first moment no window holds: the end of the latest window holding `now`, and past it the end of any window that opens before then.
    clear_at = max(h[0] for h in holds)
    while True:
        later = [end for start, end, _ in windows if start <= clear_at + 1 <= end]
        if not later:
            break
        clear_at = max(later)
    if endless:
        when = "no clear time: %s repeat(s) within %d min, inside their own window" % (
            ", ".join(endless),
            span // 60,
        )
    elif clear_at + 1 > now + PROJECT_S:
        when = "no clear time within %d h" % (PROJECT_S // 3600)
    else:
        when = "next clear time %s (each timer projected at its period)" % _utc(clear_at + 1)
    return False, (
        "backup-window: refused at %s, within %d min before (run budget %d min) to %d min after %s; %s%s"
        % (
            _utc(now),
            LEAD_S // 60,
            run_s // 60,
            TAIL_S // 60,
            "; ".join(h[1] for h in holds),
            when,
            ignored,
        )
    )


def machine_verdict(
    run: Callable[[str], tuple[int, str]],
    run_s: int = RUN_BUDGET_S,
    *,
    require_timer: bool = True,
    check_running: bool = True,
    repo: str | None = None,
) -> tuple[bool, str]:
    """Read the machine through `run(command) -> (rc, stdout)` and judge it. A failed read refuses."""
    rc, out = run(timers_script())
    if rc != 0:
        return (
            False,
            "backup-window: the timer read failed (rc=%d), so the window is unchecked" % rc,
        )
    return window_verdict(
        out, run_s=run_s, require_timer=require_timer, check_running=check_running, repo=repo
    )
