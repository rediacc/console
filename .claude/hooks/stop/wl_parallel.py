"""wl_parallel: run a Stop check's independent reads at once, and hand their results back in the order a serial run would.

WHY (operator ask 2026-12-12: "the Stop hook is too slow; use the efficiency cores"). A stop spends its I/O time waiting on one `gh` or `git` child after another: in one profiled stop of 2026-12-12 `wl_schedred._fetch` waited 14.6 s on five `gh api .../jobs` reads in a row, and `wl_worktrees.survey` 8.4 s on fifteen leases' `git status` and `git log` in a row. Those reads share nothing, so they run here on a thread pool, one thread per core this process may run on (`workers`): the
agent panes are pinned to the efficiency cores, so that is 8 there and never a fixed number.

THREADS, NOT PROCESSES. A thread waiting on a child process releases the GIL, so subprocess-bound reads overlap fully. CPU-bound Python does not: the measured stop ran at 96% of one core, and threads would only interleave that work. CPU-bound time is cut by not doing the work (a memo, a pre-check), never by this module.

THE ORDER CONTRACT. `run_ordered` returns the results in the order of its tasks, so a caller that consumes them in that order prints exactly what the serial loop printed. A task that raises raises out of `run_ordered`: the first failure IN TASK ORDER is the one raised, as the serial loop would have raised it, and nothing is swallowed. A task marked `writes` is a barrier: every earlier task has finished before it starts and no later task starts until it has returned, so a
read never races a write it would have followed. `width=1` runs every task inline, in order: the serial run an equivalence check compares against.
"""

from __future__ import annotations

import concurrent.futures
import os
from typing import TYPE_CHECKING, Any, NamedTuple

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable


class Task(NamedTuple):
    fn: Callable[..., Any]
    args: tuple = ()
    writes: bool = False


def available_cores() -> int:
    """The cores this process may run on (its affinity mask), else the machine's count, at least 1."""
    try:
        return max(1, len(os.sched_getaffinity(0)))
    except (AttributeError, OSError):
        return max(1, os.cpu_count() or 1)


def workers() -> int:
    """The pool width: the cores this process may run on. No environment knob widens or narrows it; a caller that needs the serial run passes `width=1`."""
    return available_cores()


def _run_batch(batch: list[Task], width: int) -> list[Any]:
    if width <= 1 or len(batch) <= 1:
        return [t.fn(*t.args) for t in batch]
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(width, len(batch))) as pool:
        futures = [pool.submit(t.fn, *t.args) for t in batch]
        # In task order: the first failure in order raises here, after the pool has let the rest finish.
        return [f.result() for f in futures]


def run_ordered(tasks: Iterable[Task], width: int | None = None) -> list[Any]:
    """Each task's return value, in task order. Read-only tasks between two `writes` tasks run at once on `width` threads (`workers()` when None); a `writes` task runs alone, after everything before it and before everything after it. The first exception in task order propagates; a `writes` task after it never runs."""
    width = workers() if width is None else max(1, int(width))
    out: list[Any] = []
    batch: list[Task] = []
    for task in tasks:
        if task.writes:
            out.extend(_run_batch(batch, width))
            batch = []
            out.append(task.fn(*task.args))
        else:
            batch.append(task)
    out.extend(_run_batch(batch, width))
    return out


def map_ordered(
    fn: Callable[..., Any], arg_tuples: Iterable[tuple], width: int | None = None
) -> list[Any]:
    """`[fn(*a) for a in arg_tuples]`, the calls made at once (`run_ordered` with every task read-only)."""
    return run_ordered([Task(fn, tuple(a)) for a in arg_tuples], width)
