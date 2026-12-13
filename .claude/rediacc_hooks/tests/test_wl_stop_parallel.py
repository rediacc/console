"""The Stop hook's independent reads run at once and answer as the serial run did (operator ask 2026-12-12: "the Stop hook is too slow; use the efficiency cores").

Measured on 2026-12-12 against session d778be9d's store: one stop took 275 s at the median of its last 60, 179 s of it in the `roster` segment. A profile put 540 s of a 553 s roster (under cProfile) in `wl_landclaim.audit`, which ran a fresh regex for every (open item, ticked lease) pair; the rest of the I/O waited on `gh` and `git` children one at a time. These cases pin both halves: `wl_parallel` overlaps the waits and keeps the serial order, verdict and failure, a `writes` task stays a barrier, and the two CPU-bound hot spots (`audit`, `path_intersect`) give the old answer for a fraction of the work.
"""

from __future__ import annotations

import os
import random
import re
import threading
import time
from typing import Any, cast

import pytest

from rediacc_hooks.tests import wlfix

P = wlfix.import_wl("wl_parallel")
LC = wlfix.import_wl("wl_landclaim")
PC = wlfix.import_wl("wl_planconc")
SR = wlfix.import_wl("wl_schedred")
W = wlfix.import_wl("wl_worktrees")

NAP = 0.4
WIDTH = 6


def _slow(tag, log):
    def fn(x):
        log.append(("start", tag))
        time.sleep(NAP)
        log.append(("end", tag))
        return "%s:%s" % (tag, x)

    return fn


# --------------------------------------------------------------------------- wl_parallel


def test_independent_slow_checks_take_the_slowest_not_the_sum_and_keep_serial_order():
    log: list = []
    tasks = [P.Task(_slow("c%d" % n, log), (n,)) for n in range(WIDTH)]
    t0 = time.monotonic()
    serial = P.run_ordered(tasks, width=1)
    serial_s = time.monotonic() - t0
    t0 = time.monotonic()
    parallel = P.run_ordered(tasks, width=WIDTH)
    parallel_s = time.monotonic() - t0
    assert parallel == serial == ["c%d:%d" % (n, n) for n in range(WIDTH)]
    assert serial_s >= WIDTH * NAP * 0.9
    # The slowest is NAP; the sum is WIDTH * NAP. Half the sum leaves room for a loaded host.
    assert parallel_s < WIDTH * NAP / 2, "%.2fs for %d checks of %.1fs" % (parallel_s, WIDTH, NAP)


def test_the_first_failure_in_task_order_is_raised_never_swallowed():
    def boom(msg, delay):
        time.sleep(delay)
        raise ValueError(msg)

    # The later task fails FIRST in time; the earlier one in order is the one a serial run raises.
    tasks = [
        P.Task(lambda: "ok"),
        P.Task(boom, ("first-in-order", 0.3)),
        P.Task(boom, ("later", 0.0)),
    ]
    for width in (1, 3):
        with pytest.raises(ValueError, match="first-in-order"):
            P.run_ordered(tasks, width=width)


def test_a_check_marked_writes_runs_alone_between_its_neighbours():
    state: list = []
    events: list = []
    lock = threading.Lock()

    def reader(tag):
        with lock:
            events.append(("start", tag))
        time.sleep(0.2)
        seen = list(state)
        with lock:
            events.append(("end", tag))
        return seen

    def writer():
        with lock:
            events.append(("start", "w"))
        time.sleep(0.2)
        state.append("written")
        with lock:
            events.append(("end", "w"))
        return "w"

    tasks = [
        P.Task(reader, ("r1",)),
        P.Task(reader, ("r2",)),
        P.Task(writer, (), writes=True),
        P.Task(reader, ("r3",)),
        P.Task(reader, ("r4",)),
    ]
    got = P.run_ordered(tasks, width=WIDTH)
    assert got == [[], [], "w", ["written"], ["written"]]
    at = {e: i for i, e in enumerate(events)}
    assert at[("start", "w")] > max(at[("end", "r1")], at[("end", "r2")])
    assert at[("end", "w")] < min(at[("start", "r3")], at[("start", "r4")])


def test_control_without_the_writes_mark_the_write_races_its_reader():
    """The control for the barrier: the same writer unmarked runs beside its readers, so a reader that a serial run placed after it reads the state from before it."""
    state: list = []

    def writer():
        time.sleep(0.2)
        state.append("written")
        return "w"

    def reader():
        return list(state)

    got = P.run_ordered([P.Task(writer), P.Task(reader)], width=2)
    assert got == ["w", []]


def test_a_writes_check_after_a_failure_never_runs():
    ran: list = []

    def boom():
        raise RuntimeError("read failed")

    with pytest.raises(RuntimeError):
        P.run_ordered([P.Task(boom), P.Task(lambda: ran.append(1), (), writes=True)], width=4)
    assert ran == []


def test_the_width_is_the_cores_this_process_may_use(monkeypatch):
    assert P.workers() == len(os.sched_getaffinity(0))
    monkeypatch.setattr(P, "available_cores", lambda: 8)
    assert P.workers() == 8


# --------------------------------------------------------------------------- the CPU-bound hot spots


class _Reader:
    def __init__(self, leases):
        self.world: dict[str, Any] = {
            "leases": {lid: {} for lid in leases},
            "pins": {},
            "holds": {},
        }

    def count(self, _lease_id):
        return {"state": LC.STATE_UNLANDED, "n": 2, "probe": ""}


def _audit_reference(items, session_id, reader):
    """The audit as it read before 2026-12-12: every (open item, candidate) pair through `_names_lease`."""
    candidates: list[Any] = []
    for rec in items:
        if rec.get("state") != "x" or not LC.C.owned_by_me(rec.get("owner"), session_id):
            continue
        candidates.extend((rec, lid) for lid in LC.bound_leases(rec))
    reopened = set()
    for rec in items:
        if rec.get("state") in LC.OPEN_STATES:
            reopened.update(LC.bound_leases(rec))
            text = str(rec.get("text") or "")
            reopened.update(lid for _r, lid in candidates if LC._names_lease(text, lid))
    out, seen = [], set()
    for rec, lid in candidates:
        if lid in reopened or (rec["id"], lid) in seen:
            continue
        if lid not in reader.world["leases"]:
            continue
        seen.add((rec["id"], lid))
        out.append({"item": rec["id"], "lease": lid, "n": 2})
    return out


def _store(n_ticked, n_open, seed=7):
    rnd = random.Random(seed)
    me = "d778be9d"
    leases = ["%s-%d" % (me, 1000 + n) for n in range(n_ticked)]
    items = []
    for n, lid in enumerate(leases):
        items.append(
            {
                "id": "t%05d" % n,
                "state": "x",
                "owner": me,
                "worker": "worker:land:" + lid,
                "text": "landed",
            }
        )
    for n in range(n_open):
        lid = rnd.choice(leases)
        # Whole-token mentions, prefix decoys (`-10` of `-1001`), a trailing period, and texts naming nothing.
        text = rnd.choice(
            [
                "land lease %s again." % lid,
                "see %s0 and %s-x" % (lid, lid),
                "unrelated work %d" % n,
                "track %s" % lid[:-1],
            ]
        )
        items.append({"id": "o%05d" % n, "state": rnd.choice(" ?>"), "owner": me, "text": text})
    return items, leases, me


def test_the_audit_answers_as_every_pair_through_the_regex_did():
    items, leases, me = _store(120, 400)
    reader = _Reader(leases)
    got = LC.audit("/nonexistent", items, me, reader=reader)
    assert got == _audit_reference(items, me, reader)
    assert got, "the fixture must keep some leases"
    assert len(got) < len(leases), "the fixture must reopen some leases"


def test_the_audit_runs_the_regex_only_where_the_lease_id_occurs(monkeypatch):
    items, leases, me = _store(300, 1500)
    calls: list[Any] = []
    real = LC._names_lease
    monkeypatch.setattr(
        LC, "_names_lease", lambda t, lid: cast("Any", calls).append(1) or real(t, lid)
    )
    LC.audit("/nonexistent", items, me, reader=_Reader(leases))
    # Each open text names at most a couple of ids as a substring; every pair would be 300 * 1500.
    assert len(calls) < 3 * 1500, len(calls)


def test_path_intersect_answers_each_pair_once_and_as_before(monkeypatch):
    globs = [
        "packages/cli/**",
        "packages/*/src/**",
        ".claude/hooks/stop/wl_*.py",
        "docs/**/*.md",
        "private/renet/cmd",
    ]
    want = {(a, b): PC._path_intersect(a, b) for a in globs for b in globs}
    PC._INTERSECT_MEMO.clear()
    solved: list[Any] = []
    real = PC._path_intersect
    monkeypatch.setattr(
        PC, "_path_intersect", lambda a, b: cast("Any", solved).append((a, b)) or real(a, b)
    )
    for _round in range(3):
        for (a, b), w in want.items():
            assert PC.path_intersect(a, b) == w
    assert len(solved) == len(want)


# --------------------------------------------------------------------------- the I/O call sites


def test_the_scheduled_jobs_reads_are_made_at_once_and_recorded_in_workflow_order(
    tmp_path, monkeypatch
):
    stems = ["nightly-%d" % n for n in range(WIDTH)]
    workflows = [{"stem": s, "file": s + ".yml", "name": s, "crons": ["0 1 * * *"]} for s in stems]
    now = time.time()
    stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now - 3600))
    runs = [
        {
            "id": 500 + n,
            "name": s,
            "path": ".github/workflows/%s.yml" % s,
            "event": "schedule",
            "status": "completed",
            "conclusion": "failure",
            "run_attempt": 1,
            "created_at": stamp,
            "html_url": "https://github.com/fake/repo/actions/runs/%d" % (500 + n),
        }
        for n, s in enumerate(stems)
    ]
    monkeypatch.setattr(SR.wl_gh, "call", lambda *_a, **_k: ({"workflow_runs": runs}, ""))

    def jobs(_root, _owner, _name, run_id):
        time.sleep(NAP)
        return ["job of %s" % run_id], ""

    monkeypatch.setattr(SR, "_failed_jobs", jobs)
    monkeypatch.setattr(P, "available_cores", lambda: 1)
    t0 = time.monotonic()
    serial = SR._fetch(str(tmp_path), "o", "r", workflows, {}, now=now)
    serial_s = time.monotonic() - t0
    monkeypatch.setattr(P, "available_cores", lambda: WIDTH)
    t0 = time.monotonic()
    parallel = SR._fetch(str(tmp_path), "o", "r", workflows, {}, now=now)
    parallel_s = time.monotonic() - t0
    assert parallel == serial
    assert [r["failed_jobs"] for r in parallel[0]] == [
        ["job of %d" % (500 + n)] for n in range(WIDTH)
    ]
    assert list(parallel[2]) == ["%d:1" % (500 + n) for n in range(WIDTH)]
    assert serial_s >= WIDTH * NAP * 0.9
    assert parallel_s < WIDTH * NAP / 2, "%.2fs" % parallel_s


def test_survey_reads_each_leases_figures_at_once_and_reuses_them(monkeypatch):
    leases = ["L%d" % n for n in range(WIDTH)]
    world: dict[str, Any] = {
        "leases": {lid: {"console": {"path": "/x/" + lid, "head": "h"}} for lid in leases},
        "pins": {},
        "tips": {"console": "t"},
    }
    mine: list[Any] = [(lid, {"base": {}}) for lid in leases]
    calls: list[Any] = []

    def figures(repos, _tips, _pins, _base, _pending):
        calls.append(sorted(repos))
        time.sleep(NAP)
        return {"dirty": 0, "commits": {}, "paths": {}, "lease": repos["console"]["path"]}

    monkeypatch.setattr(W, "figures", figures)
    monkeypatch.setattr(P, "available_cores", lambda: WIDTH)
    t0 = time.monotonic()
    got = W._figures_ahead(mine, world, {}, frozenset(), "")
    took = time.monotonic() - t0
    assert list(got) == leases
    assert [fig["lease"] for _sig, fig in got.values()] == ["/x/" + lid for lid in leases]
    assert took < WIDTH * NAP / 2
    # A cached entry under the live signature is not read again; a landing-cut lease is left to the loop.
    sig0 = W.signature(world["leases"]["L0"], world["tips"], {}, frozenset())
    calls.clear()
    mine[1] = ("L1", {"base": {}, "cut_from": "1121-1"})
    again = W._figures_ahead(mine, world, {"L0": {"sig": sig0, "paths": {}}}, frozenset(), "1121-1")
    assert set(again) == set(leases) - {"L0", "L1"}
    assert len(calls) == WIDTH - 2


def test_no_hard_coded_pool_width_in_the_runner():
    src = (wlfix.STOP_DIR / "wl_parallel.py").read_text(encoding="utf-8")
    assert not re.search(r"max_workers\s*=\s*\d", src)
    assert "sched_getaffinity" in src
