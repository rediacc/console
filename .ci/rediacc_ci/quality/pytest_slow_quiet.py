"""How busy the machine is around a slow-test re-time: wait for it to go quiet before the re-time, and measure the other processes' load while it runs (the slow ratchet's load measurement, finding #c48ffcf5).

WHY (2026-11-30). The ratchet judges a re-timed test on its CPU seconds, children included, and CPU seconds are not load-independent on a hybrid SMT machine: a fixed pure-Python loop measured 1.08 s of CPU alone and 2.5-3.0 s with every logical CPU busy (i9-12900, 8 P-cores with SMT and 8 E-cores), because a busy SMT sibling, a lower all-core turbo and E-core placement all stretch the CPU time of the same work. The serial re-times ran while the rest of `ci:quick` was still running, so each run reddened a different test whose own cost sits near the threshold. No load-free counter is reachable (`perf_event_paranoid` is 4 here), and a probe-normalised CPU time is wrong for tests dominated by fork and exec, so the re-time is taken while the machine is quiet instead.

QUIET MEANS the processes other than the re-time's own tree use at most `QUIET_FRACTION` of the logical CPUs (at least one), read from `/proc/stat` over a window and less the re-time tree's own CPU (`RUSAGE_CHILDREN` of the caller, which waits for pytest, which waits for the tests' children).

THE ASYMMETRY THE VERDICT RESTS ON. Contention only ever adds time, so a re-time at or under the threshold passes a test whatever the load was; only a reading OVER the threshold needs a quiet machine to be believed. A test over the threshold in every re-time still fails when none of them was quiet, and the ratchet names that as a verdict taken under load: a measurement that could not be taken at idle is unchecked, never a pass.

A MACHINE WITHOUT `/proc/stat` has an unknown load: nothing is waited for, and the load is recorded as unknown, which the ratchet treats like a busy one.
"""

from __future__ import annotations

import dataclasses
import json
import pathlib
import resource
import time
import typing

if typing.TYPE_CHECKING:
    from collections.abc import Callable

STAT = pathlib.Path("/proc/stat")
QUIET_FRACTION = 0.25
POLL_S = 1.0
# The whole wait across every re-time round of one gate run; a round that waited it out re-times anyway and its readings carry their load.
WAIT_BUDGET_S = 240.0
LOAD_VERSION = 1


@dataclasses.dataclass(frozen=True)
class Sample:
    """One read of the aggregate `cpu` line of `/proc/stat`: busy and total jiffies, and the logical CPU count."""

    busy: int
    total: int
    cpus: int


def parse_stat(text: str) -> Sample | None:
    """The `Sample` in a `/proc/stat` text, or None when it holds no aggregate `cpu` line or no `cpuN` line. Busy is user, nice, system, irq, softirq and steal; guest time is already inside user."""
    fields: list[int] | None = None
    cpus = 0
    for line in text.splitlines():
        parts = line.split()
        if not parts:
            continue
        if parts[0] == "cpu":
            try:
                fields = [int(x) for x in parts[1:]]
            except ValueError:
                return None
        elif parts[0].startswith("cpu") and parts[0][3:].isdigit():
            cpus += 1
    if fields is None or len(fields) < 5 or cpus == 0:
        return None
    padded = [*fields, 0, 0, 0][:8]
    user, nice, system, idle, iowait, irq, softirq, steal = padded
    busy = user + nice + system + irq + softirq + steal
    return Sample(busy=busy, total=busy + idle + iowait, cpus=cpus)


def read_sample(path: pathlib.Path = STAT) -> Sample | None:
    """The machine's `Sample` now, or None when `/proc/stat` cannot be read."""
    try:
        return parse_stat(path.read_text(encoding="ascii", errors="replace"))
    except OSError:
        return None


def busy_cores(before: Sample | None, after: Sample | None) -> float | None:
    """How many logical CPUs were busy on average between two samples, or None when either is missing, the CPU count changed or no time passed."""
    if before is None or after is None or before.cpus != after.cpus:
        return None
    total = after.total - before.total
    if total <= 0:
        return None
    return after.cpus * max(0, after.busy - before.busy) / total


def quiet_limit(cpus: int) -> float:
    """The most cores other processes may keep busy for the machine to count as quiet."""
    return max(1.0, QUIET_FRACTION * cpus)


def children_cpu() -> float:
    """CPU seconds of every child this process has waited for (user + system)."""
    kids = resource.getrusage(resource.RUSAGE_CHILDREN)
    return kids.ru_utime + kids.ru_stime


@dataclasses.dataclass(frozen=True)
class Wait:
    """What `wait_for_quiet` saw: whether the machine went quiet (None when its load cannot be read), the seconds waited, the last busy reading and the quiet limit."""

    quiet: bool | None
    waited_s: float
    busy: float | None
    limit: float | None

    def describe(self) -> str:
        if self.quiet is None:
            return "the machine's load cannot be read (no usable /proc/stat), so nothing was waited for"
        shape = "others busy %.1f core(s), quiet is <= %.1f" % (self.busy or 0.0, self.limit or 0.0)
        if self.quiet:
            return "the machine is quiet after %.0f s (%s)" % (self.waited_s, shape)
        return (
            "the machine did not go quiet within %.0f s (%s); re-timing anyway, and a reading over the threshold is named as taken under load"
            % (self.waited_s, shape)
        )


def wait_for_quiet(
    budget_s: float,
    *,
    read: Callable[[], Sample | None] | None = None,
    sleep: Callable[[float], None] = time.sleep,
    clock: Callable[[], float] = time.monotonic,
    poll_s: float | None = None,
) -> Wait:
    """Poll the machine's load in `poll_s` windows until other processes keep at most `quiet_limit` cores busy, or `budget_s` has passed. Always reads at least one window, so a zero budget still reports the load."""
    reader = read or read_sample
    poll = POLL_S if poll_s is None else poll_s
    started = clock()
    while True:
        before = reader()
        sleep(poll)
        after = reader()
        busy = busy_cores(before, after)
        waited = clock() - started
        if busy is None or after is None:
            return Wait(quiet=None, waited_s=waited, busy=None, limit=None)
        limit = quiet_limit(after.cpus)
        if busy <= limit:
            return Wait(quiet=True, waited_s=waited, busy=busy, limit=limit)
        if waited >= budget_s:
            return Wait(quiet=False, waited_s=waited, busy=busy, limit=limit)


class Meter:
    """The other processes' load while one re-time runs: `start` before it, `stop` after the caller has waited for it."""

    def __init__(
        self,
        *,
        read: Callable[[], Sample | None] | None = None,
        own_cpu: Callable[[], float] = children_cpu,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._read = read or read_sample
        self._own_cpu = own_cpu
        self._clock = clock
        self._start: tuple[Sample | None, float, float] | None = None

    def start(self) -> None:
        self._start = (self._read(), self._own_cpu(), self._clock())

    def stop(self) -> tuple[float | None, float | None]:
        """`(cores the other processes kept busy, the quiet limit)`, both None when the load cannot be read. The re-time tree's own CPU is taken out of the machine's busy time."""
        if self._start is None:
            return None, None
        before, own0, t0 = self._start
        after = self._read()
        wall = self._clock() - t0
        busy = busy_cores(before, after)
        if busy is None or after is None or wall <= 0:
            return None, None
        own = max(0.0, self._own_cpu() - own0) / wall
        return max(0.0, busy - own), quiet_limit(after.cpus)


def load_path(junit: pathlib.Path) -> pathlib.Path:
    """The load record beside a re-time's junit: `<stem>.load.json`."""
    return junit.with_suffix(".load.json")


def write_load(junit: pathlib.Path, others: float | None, limit: float | None, wait: Wait) -> None:
    """Record the load a re-time ran under beside its junit, for the ratchet's verdict."""
    doc = {
        "version": LOAD_VERSION,
        "other_busy_cores": others,
        "quiet_limit": limit,
        "waited_s": round(wait.waited_s, 3),
        "quiet_before": wait.quiet,
    }
    # tree-write: callers .ci/rediacc_ci/check_pytest.py the one caller passes a junit under its tempfile.TemporaryDirectory scratch (pytest-slow-confirm-)
    load_path(junit).write_text(json.dumps(doc, sort_keys=True), encoding="utf-8")


def read_load(junit: pathlib.Path) -> tuple[float | None, float | None]:
    """`(other busy cores, quiet limit)` recorded beside `junit`, both None when there is no usable record."""
    try:
        doc = json.loads(load_path(junit).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None, None
    if not isinstance(doc, dict):
        return None, None
    others, limit = doc.get("other_busy_cores"), doc.get("quiet_limit")
    if not isinstance(others, (int, float)) or not isinstance(limit, (int, float)):
        return None, None
    return float(others), float(limit)


def is_quiet(others: float | None, limit: float | None) -> bool:
    """True when a recorded load is known and at or under its quiet limit."""
    return others is not None and limit is not None and others <= limit
