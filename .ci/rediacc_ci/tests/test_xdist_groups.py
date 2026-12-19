"""`rediacc_ci.xdist_groups`, and the repo-root conftest that consumes it.

WHAT IS ACTUALLY AT RISK HERE, because the obvious assertion is the wrong one. The derivation returns ZERO groups on this tree today (29 of 29 ported modules resolve against the lock and none of them is in `mutex | reads`), so a floor saying "at least one group exists" would be red the day it was written and would be suppressed the week after. It is deliberately absent.

What CAN go silently wrong, and is therefore what these tests hold:

  * the DERIVATION going empty, which would leave the scheduler unable to
    serialise anything. A lock that has gone quiet, or has stopped being
    readable, is the state that must not read as "nothing needs isolating".
    That risk GREW when the shell runner's `*_FALLBACK` arrays were retired as a
    second source: the lock is now the only source, so nothing else is left to
    keep the answer non-empty when it fails;
  * the marker never actually reaching an item. Every unit assertion below can
    pass while the repo-root conftest is not loaded at all, so the last two tests
    drive a REAL pytest and ask it, in both directions, whether the items came
    out marked.

EVERY FIXTURE IS BUILT BY CONSTRUCTION, never by substituting into real source, so rewording the lock cannot silently void a control.
"""

import contextlib
import fcntl
import json
import os
import pathlib
import re
import socket
import subprocess
import sys
import time

import pytest
from _pytest.nodeid import NodeId

from rediacc_ci import paths, xdist_groups
from rediacc_ci.quality import pool_writer_safety
from rediacc_ci.tests import test_core_ports

REAL_LOCK = xdist_groups.lock_path()

# A lock shaped exactly like the real one: a list of entries naming their implementing file in `leaves`, which may carry `mutex` / `reads`.
FIXTURE_LOCK = [
    {
        "id": "a",
        "run": "npm run a",
        "leaves": ["scripts/gates/test-writes.sh"],
        "mutex": ["tree:repo"],
    },
    {
        "id": "b",
        "run": "npm run b",
        "leaves": ["scripts/gates/test-scans.sh"],
        "reads": ["tree:repo"],
    },
    {"id": "c", "run": "npm run c", "leaves": ["scripts/gates/test-quiet.sh"]},
    {"id": "d", "run": "npx tsx scripts/check-elsewhere.ts", "mutex": ["tree:repo"]},
]


class _Module:
    """A stand-in for an imported test module. `group_for` reads attributes, so the smallest honest fixture is an object with attributes."""

    def __init__(self, **attrs) -> None:
        self.__dict__.update(attrs)


def _write(tmp_path, lock=FIXTURE_LOCK):
    lock_file = tmp_path / "gates.lock.json"
    lock_file.write_text(json.dumps(lock), encoding="utf-8")
    return lock_file


# --------------------------------------------------------------------------- real_tree_twins: both claims, and what is excluded ---------------------------------------------------------------------------


def test_both_claims_are_taken_from_the_lock(tmp_path) -> None:
    """`mutex` (exclusive) and `reads` (shared) both put a twin in the set, and a reader overlapping a writer is the collision being prevented."""
    lock = _write(tmp_path)
    assert xdist_groups.real_tree_twins(lock) == {"test-writes.sh", "test-scans.sh"}


def test_a_gate_declaring_no_tree_resource_is_not_in_the_set(tmp_path) -> None:
    """CONTROL. Without this the set could be "every gate in the lock" and every assertion above would still pass."""
    lock = _write(tmp_path)
    assert "test-quiet.sh" not in xdist_groups.real_tree_twins(lock)


def test_a_tree_claim_naming_no_leaf_contributes_nothing(tmp_path) -> None:
    """CONTROL. Entry `d` claims `tree:repo` but names no implementing file in `leaves`, so there is no basename to group by."""
    lock = _write(tmp_path)
    assert "check-elsewhere.ts" not in xdist_groups.real_tree_twins(lock)


def test_an_unreadable_lock_empties_the_set_cleanly_rather_than_raising(tmp_path) -> None:
    """THE CASE THAT CHANGED WHEN THE SHELL RUNNER WAS RETIRED, and it is stated here rather than dropped.

    A broken lock used to leave the runner's `*_FALLBACK` arrays standing, so the answer stayed non-empty. The lock is the only source now, so a broken one empties the set -- and the contract that matters is that it does so CLEANLY: `classify_from_lock` contributes nothing and does not raise, which leaves the callers able to tell "nothing is declared" from "the reader crashed"
    and to refuse on the first. `test_the_real_derivation_is_not_empty` below is that refusal, and this case is what makes it reachable.
    """
    broken = tmp_path / "broken.json"
    broken.write_text("{not json", encoding="utf-8")
    assert xdist_groups.real_tree_twins(broken) == set()
    assert xdist_groups.real_tree_twins(tmp_path / "absent.json") == set()


# --------------------------------------------------------------------------- The real tree ---------------------------------------------------------------------------


def test_the_real_derivation_is_not_empty() -> None:
    """ANTI-VACUITY, and it is the one floor that is honest today.

    An empty set makes the group derivation unable to serialise anything. Zero GROUPS is the correct answer on this tree; zero KNOWN REAL-TREE TESTS is a broken reader.
    """
    assert xdist_groups.real_tree_twins(REAL_LOCK) != set()


def test_the_port_scan_module_declares_no_group_any_more() -> None:
    """INVERTED 2026-10-05 (agent/plans/PLAN-prepush-full-cpu.md PF14). `find_consecutive_free_ports(7, 20000, 30000)` returns the FIRST free run, so every worker used to pick 20000 and the module was pinned to one worker by `XDIST_GROUP = "ports"`. It now scans `worker_port_range()`, so the group is gone, and this stops it coming back as the easy fix."""
    assert not hasattr(test_core_ports, "XDIST_GROUP")


def test_no_test_module_declares_the_real_tree_group() -> None:
    """The real-tree group has no DECLARED member since 2026-10-05 (PF15): every plant lives in a copy. `check:ci-pool-writer-safety` reds on a declaration; this holds the same line from the suite, over every testpath, by the gate's own reader."""
    dirs = [paths.repo_root().joinpath(*rel) for rel in pool_writer_safety.PORT_SCAN_RELS]
    assert sum(len(list(d.glob("test_*.py"))) for d in dirs) > 100, "the scan saw no corpus"
    assert [name for d in dirs for name in pool_writer_safety.port_writers(d)] == []


# --------------------------------------------------------------------------- Per-worker port slices ---------------------------------------------------------------------------


def _worker(index: int, total: int) -> dict[str, str]:
    return {xdist_groups.WORKER_ENV: "gw%d" % index, xdist_groups.WORKER_COUNT_ENV: str(total)}


@pytest.mark.parametrize("total", [1, 2, 4, 7, 23, 24])
def test_worker_slices_are_disjoint_and_cover_the_range(total: int) -> None:
    """Sized from the worker count, never a constant: every port of the range is in exactly one worker's slice."""
    low, high = xdist_groups.PORT_RANGE
    slices = [xdist_groups.worker_port_range(environ=_worker(i, total)) for i in range(total)]
    covered = [port for start, end in slices for port in range(start, end + 1)]
    assert sorted(covered) == list(range(low, high + 1))
    assert len(covered) == len(set(covered))


def test_a_serial_run_gets_the_whole_range() -> None:
    """CONTROL in the other direction: no xdist variables, or malformed ones, mean no slicing at all."""
    whole = xdist_groups.PORT_RANGE
    assert xdist_groups.worker_port_range(environ={}) == whole
    assert xdist_groups.worker_port_range(environ=_worker(5, 4)) == whole
    assert xdist_groups.worker_port_range(environ={xdist_groups.WORKER_ENV: "master"}) == whole


def test_a_free_port_is_drawn_inside_the_slice_and_is_bindable() -> None:
    env = _worker(2, 5)
    start, end = xdist_groups.worker_port_range(environ=env)
    for _ in range(5):
        port = xdist_groups.free_port_in_range(environ=env)
        assert start <= port <= end
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", port))


def test_a_held_port_is_never_handed_out() -> None:
    """CONTROL. A two-port slice with one port held: every draw must return the other one, so the probe really reads the host rather than returning a slot by arithmetic."""
    env = _worker(0, 1)
    for base in range(29000, 29990, 2):
        holder = socket.socket()
        try:
            holder.bind(("127.0.0.1", base))
        except OSError:
            holder.close()
            continue
        try:
            if not xdist_groups._bindable(base + 1):
                continue
            picks = {xdist_groups.free_port_in_range(env, base, base + 1) for _ in range(20)}
        finally:
            holder.close()
        assert picks == {base + 1}
        return
    pytest.fail("no free adjacent pair in 29000-29990 to plant the control with")


# --------------------------------------------------------------------------- group_for: both directions ---------------------------------------------------------------------------


def test_an_explicit_group_attribute_is_the_group() -> None:
    assert xdist_groups.group_for(_Module(XDIST_GROUP="ports"), set()) == "ports"


def test_an_explicit_group_beats_the_lock_join() -> None:
    """Precedence, stated in the module docstring and asserted here: a module may name its own resource without also being a real-tree twin."""
    module = _Module(XDIST_GROUP="ports", BASH_TWIN=".ci/scripts/test/gates/test-writes.sh")
    assert xdist_groups.group_for(module, {"test-writes.sh"}) == "ports"


def test_a_twin_in_the_real_tree_set_gets_the_shared_group() -> None:
    module = _Module(BASH_TWIN=".ci/scripts/test/gates/test-writes.sh")
    assert xdist_groups.group_for(module, {"test-writes.sh"}) == xdist_groups.REAL_TREE_GROUP


def test_two_real_tree_twins_get_the_same_group_not_two_groups() -> None:
    """Two groups may run on two workers at once, so a reader and a writer in different groups is exactly the collision being prevented. One name."""
    unsafe = {"test-writes.sh", "test-scans.sh"}
    first = xdist_groups.group_for(_Module(BASH_TWIN="a/test-writes.sh"), unsafe)
    second = xdist_groups.group_for(_Module(BASH_TWIN="b/test-scans.sh"), unsafe)
    assert first == second


def test_a_twin_outside_the_real_tree_set_is_ungrouped() -> None:
    """CONTROL, and the important one: ungrouped items distribute FREELY. A derivation that grouped everything would be green and serial."""
    module = _Module(BASH_TWIN=".ci/scripts/test/gates/test-quiet.sh")
    assert xdist_groups.group_for(module, {"test-writes.sh"}) is None


def test_a_module_declaring_neither_is_ungrouped() -> None:
    assert xdist_groups.group_for(_Module(), {"test-writes.sh"}) is None


def test_an_empty_group_string_is_not_a_group() -> None:
    """CONTROL. `XDIST_GROUP = ""` would otherwise become a real group named the
    empty string, silently serialising the module against every other module that got it wrong the same way."""
    assert xdist_groups.group_for(_Module(XDIST_GROUP=""), set()) is None


def test_a_non_string_group_is_ignored_rather_than_stringified() -> None:
    assert xdist_groups.group_for(_Module(XDIST_GROUP=3), set()) is None


# --------------------------------------------------------------------------- The conftest, end to end. Everything above can pass while it is never loaded. ---------------------------------------------------------------------------


def _collect(target: str, expr: str) -> subprocess.CompletedProcess:
    """`pytest --collect-only -q -m <expr>` on one module, as a subprocess.

    A SUBPROCESS because the question is whether the REPO-ROOT CONFTEST attaches the marker during collection, and the collection that is running this test already happened. `-m` is pytest's own marker expression, so the answer comes
    from pytest's item store rather than from re-reading the file.
    """
    return subprocess.run(
        [sys.executable, "-m", "pytest", "--collect-only", "-q", "-m", expr, target],
        capture_output=True,
        text=True,
        check=False,
        cwd=str(paths.repo_root()),
        timeout=300,
    )


def _collected(proc: subprocess.CompletedProcess) -> int:
    return len([line for line in proc.stdout.splitlines() if "::" in line])


# A module that still declares a group: the guards differential's process-table half (`XDIST_GROUP = "hooks-guards"`). It was test_core_ports.py until that module's group was replaced by per-worker port slices on 2026-10-05.
DECLARING_MODULE = ".claude/rediacc_hooks/tests/test_guards_process_table.py"
UNGROUPED_MODULE = ".ci/rediacc_ci/tests/test_setup_tools.py"


@pytest.mark.parametrize(
    ("target", "expr", "want_any"),
    [
        (DECLARING_MODULE, "xdist_group", True),
        (DECLARING_MODULE, "not xdist_group", False),
        (UNGROUPED_MODULE, "xdist_group", False),
        (UNGROUPED_MODULE, "not xdist_group", True),
    ],
    ids=["declaring-marked", "declaring-nothing-unmarked", "plain-unmarked", "plain-all-unmarked"],
)
def test_the_root_conftest_marks_exactly_the_declaring_module(target, expr, want_any) -> None:
    """FOUR CELLS, so neither direction can be satisfied by an accident.

    A conftest that marked EVERYTHING would pass cells 1 and 2 and fail 3 and 4. A conftest that was never loaded would pass 3 and 4 and fail 1 and 2. Only a conftest that marks the declaring module and nothing else passes all four.
    """
    proc = _collect(target, expr)
    assert proc.returncode in (0, 5), proc.stdout + proc.stderr
    assert (_collected(proc) > 0) is want_any, proc.stdout + proc.stderr


# --------------------------------------------------------------------------- A group reaches ONE worker (xdist_groups.stamp_group_ids) ---------------------------------------------------------------------------

# Records which worker ran which id. It runs nothing: the question is the controller's schedule, so the item bodies would only add their own wall.
_RECORDER = """
import os, pathlib, pytest

@pytest.hookimpl(tryfirst=True)
def pytest_runtest_protocol(item, nextitem):
    with pathlib.Path(os.environ["GROUP_PROBE_LOG"]).open("a") as handle:
        handle.write("%s %s\\n" % (os.environ.get("PYTEST_XDIST_WORKER", "serial"), item.nodeid))
    return None if os.environ.get("GROUP_PROBE_RUN_BODIES") else True
"""

# Eight grouped items ahead of eight free ones. loadgroup hands every worker a first item before any worker can ask for a second, so a group the scheduler cannot see lands on all three workers, deterministically.
_SPREAD_MODULE = """
import pytest

@pytest.mark.xdist_group("g")
@pytest.mark.parametrize("i", range(8))
def test_grouped(i):
    pass

@pytest.mark.parametrize("i", range(8))
def test_free(i):
    pass
"""

_STAMPING_CONFTEST = """
import pytest
from rediacc_ci import xdist_groups

def group_of(item):
    marker = item.get_closest_marker("xdist_group")
    return marker.args[0] if marker is not None else None

@pytest.hookimpl(wrapper=True)
def pytest_collection_finish(session):
    if not session.config.getoption("loadgroup", default=False):
        return (yield)
    stamped = xdist_groups.stamp_group_ids(session.items, group_of)
    try:
        return (yield)
    finally:
        xdist_groups.unstamp_group_ids(stamped)
"""


def _run_recorded(
    tmp_path, cwd, args: list[str], *, run_bodies: bool = False
) -> tuple[subprocess.CompletedProcess, list[tuple[str, str]]]:
    """A REAL pytest with REAL xdist workers, because the defect lives between a worker's id strings and the controller's scheduler; returns the process and each item's (worker, node id)."""
    probe = tmp_path / "probe"
    probe.mkdir()
    (probe / "group_probe_recorder.py").write_text(_RECORDER, encoding="utf-8")
    log = tmp_path / "items.log"
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith(("PYTEST_", "CI_CORE_LEASE", "CI_RUNNER_CORES"))
    }
    env["GROUP_PROBE_LOG"] = str(log)
    if run_bodies:
        env["GROUP_PROBE_RUN_BODIES"] = "1"
    # The lock the root conftest takes is machine-wide, so a scratch directory keeps this probe out of a live run's queue.
    env["REDIACC_CORE_LEASE_DIR"] = str(tmp_path / "lease")
    env["PYTHONPATH"] = os.pathsep.join([str(probe), str(paths.from_root(".ci"))])
    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "pytest",
            "-p",
            "group_probe_recorder",
            "--basetemp",
            str(tmp_path / "bt"),
            *args,
        ],
        capture_output=True,
        text=True,
        check=False,
        cwd=str(cwd),
        env=env,
        timeout=300,
    )
    rows = log.read_text(encoding="utf-8").splitlines() if log.exists() else []
    return proc, [tuple(row.split(" ", 1)) for row in rows]


def _scratch_suite(tmp_path, conftest: str | None) -> pathlib.Path:
    suite = tmp_path / "suite"
    suite.mkdir()
    (suite / "test_spread.py").write_text(_SPREAD_MODULE, encoding="utf-8")
    if conftest is not None:
        (suite / "conftest.py").write_text(conftest, encoding="utf-8")
    return suite


SCRATCH_ARGS = [
    "-n",
    "3",
    "--dist",
    "loadgroup",
    "-c",
    os.devnull,
    "--rootdir",
    ".",
    "-p",
    "no:cacheprovider",
    ".",
]


def test_a_stamped_group_runs_on_one_worker_and_free_items_still_spread(tmp_path) -> None:
    suite = _scratch_suite(tmp_path, _STAMPING_CONFTEST)
    proc, rows = _run_recorded(tmp_path, suite, SCRATCH_ARGS)
    grouped = [row for row in rows if "test_grouped" in row[1]]
    free = [row for row in rows if "test_free" in row[1]]
    assert len(grouped) == 8, proc.stdout + proc.stderr
    assert len(free) == 8, proc.stdout + proc.stderr
    assert len({worker for worker, _ in grouped}) == 1, grouped
    # The other direction: a stamp that swept every item into the group would pass the lines above.
    assert len({worker for worker, _ in free}) > 1, free


def test_xdist_keeps_a_declared_group_on_one_worker_without_the_stamp(tmp_path) -> None:
    """This was the control that said the group spreads over every worker when nothing stamps it, on pytest 9.2.0 with xdist 3.8.0, and its note said a red after a pin bump meant xdist had repaired its own assignment. The bump to xdist 3.9.0 (61fdc581ef) is that repair: the worker sends each item's group name beside the node ids (xdist/remote.py `_group_name`, taken by `LoadGroupScheduling.add_node_collection`), so pytest owns the ids and the unstamped suite stays on one worker. The control is flipped here and stays as the contract the stamp's deletion leans on.

    STILL OWED, outside this file: delete `stamp_group_ids` and `unstamp_group_ids` (.ci/rediacc_ci/xdist_groups.py), the `pytest_collection_finish` wrapper (conftest.py), `_STAMPING_CONFTEST`, `test_a_stamped_group_runs_on_one_worker_and_free_items_still_spread` and the two stamping unit tests below. With the repair the stamp is dead code on every grouped id."""
    suite = _scratch_suite(tmp_path, None)
    proc, rows = _run_recorded(tmp_path, suite, SCRATCH_ARGS)
    grouped = [row for row in rows if "test_grouped" in row[1]]
    free = [row for row in rows if "test_free" in row[1]]
    assert len(grouped) == 8, proc.stdout + proc.stderr
    assert len(free) == 8, proc.stdout + proc.stderr
    assert len({worker for worker, _ in grouped}) == 1, grouped
    # The other direction: a scheduler that pinned every item to one worker would pass the line above.
    assert len({worker for worker, _ in free}) > 1, free


def test_the_root_conftest_keeps_a_declared_group_on_one_worker(tmp_path) -> None:
    """The real conftest on the real module: the scratch cases above would still pass with the root conftest's hook deleted."""
    proc, rows = _run_recorded(
        tmp_path,
        paths.repo_root(),
        ["-n", "3", "--dist", "loadgroup", DECLARING_MODULE, UNGROUPED_MODULE],
    )
    grouped = [row for row in rows if DECLARING_MODULE in row[1]]
    free = [row for row in rows if UNGROUPED_MODULE in row[1]]
    assert grouped, proc.stdout + proc.stderr
    assert free, proc.stdout + proc.stderr
    assert len({worker for worker, _ in grouped}) == 1, sorted({worker for worker, _ in grouped})
    assert len({worker for worker, _ in free}) > 1, free
    # The stamp is gone by the time anything reports, so a test keeps its serial name.
    assert not any(nodeid.endswith("@hooks-guards") for _, nodeid in grouped), grouped[:3]


def test_a_junit_name_is_the_same_under_xdist(tmp_path) -> None:
    """pytest 9.2's junit parses a report's id back into parts, so a stamp left on would report `test_grouped[0]@g]`, and a red's finding key would carry the broken name."""
    suite = _scratch_suite(tmp_path, _STAMPING_CONFTEST)
    junit = tmp_path / "junit.xml"
    proc, _rows = _run_recorded(
        tmp_path, suite, [*SCRATCH_ARGS[:-1], "--junitxml", str(junit), "."], run_bodies=True
    )
    assert junit.exists(), proc.stdout + proc.stderr
    names = re.findall(r'<testcase [^>]*\bname="([^"]+)"', junit.read_text(encoding="utf-8"))
    assert len(names) == 16, proc.stdout + proc.stderr
    assert "test_grouped[0]" in names, names
    assert not any("@" in name for name in names), names


def test_a_serial_run_keeps_plain_ids(tmp_path) -> None:
    """No worker means no scheduler to tell, so a serial run must not touch the ids."""
    suite = _scratch_suite(tmp_path, _STAMPING_CONFTEST)
    proc, rows = _run_recorded(
        tmp_path, suite, ["-c", os.devnull, "--rootdir", ".", "-p", "no:cacheprovider", "."]
    )
    assert len(rows) == 16, proc.stdout + proc.stderr
    assert not any("@" in nodeid for _, nodeid in rows), rows


class _Item:
    def __init__(self, nodeid: str, group: str | None, *, inert: bool = False) -> None:
        self.group = group
        self.inert = inert
        self._stored = NodeId.parse(nodeid)

    @property
    def nodeid(self) -> str:
        return str(self._stored)

    @property
    def _id(self) -> NodeId:
        return self._stored

    @_id.setter
    def _id(self, value: NodeId) -> None:
        if not self.inert:
            self._stored = value


def test_stamping_covers_grouped_items_and_unstamping_restores_them() -> None:
    items = [_Item("a.py::t[x@1]", "g"), _Item("a.py::u", None), _Item("a.py::C::v", "g")]
    stamped = xdist_groups.stamp_group_ids(items, lambda item: item.group)
    assert len(stamped) == 2
    assert [item.nodeid for item in items] == ["a.py::t[x@1]@g", "a.py::u", "a.py::C::v@g"]
    xdist_groups.unstamp_group_ids(stamped)
    assert [item.nodeid for item in items] == ["a.py::t[x@1]", "a.py::u", "a.py::C::v"]


def test_a_stamp_that_does_not_take_fails_the_run_naming_the_group() -> None:
    """THE EXACT SILENCE THIS REPLACES: an assignment that lands on an attribute nothing reads. Green here would mean a future pytest brings the 735 s tail back with no failure."""
    with pytest.raises(
        RuntimeError, match=r"xdist group 'g' did not reach the node id of a\.py::t"
    ):
        xdist_groups.stamp_group_ids([_Item("a.py::t", "g", inert=True)], lambda item: item.group)


# --------------------------------------------------------------------------- Longest first (PF18) ---------------------------------------------------------------------------


def test_order_is_longest_file_first_and_stable() -> None:
    files = ["a.py", "b.py", "a.py", "c.py", "b.py"]
    durations = {"a.py": 10.0, "b.py": 30.0}
    order = xdist_groups.order_longest_first(files, durations, default=20.0)
    assert [files[i] for i in order] == ["b.py", "b.py", "c.py", "a.py", "a.py"]
    # Stable inside a file: the two b.py items keep their collection order.
    assert order[:2] == [1, 4]


def test_unit_durations_read_the_pytest_units_and_the_lane_default(tmp_path) -> None:
    doc = {
        "units": {"pytest:x/test_a.py": 5000.0, "vitest:y.ts": 9.0},
        "defaultUnitMs": {"quality-pytest": 1234},
    }
    path = tmp_path / "lane-durations.json"
    path.write_text(json.dumps(doc), encoding="utf-8")
    assert xdist_groups.unit_durations(path) == ({"x/test_a.py": 5000.0}, 1234.0)
    assert xdist_groups.unit_durations(tmp_path / "absent.json") == ({}, 0.0)


def test_the_real_lane_durations_price_the_pytest_corpus() -> None:
    """ANTI-VACUITY: an empty table would leave collection order untouched and this whole ordering silently off."""
    durations, default = xdist_groups.unit_durations()
    assert len(durations) > 100
    assert default > 0


def test_the_root_conftest_collects_the_longest_file_first() -> None:
    """END TO END through the repo-root conftest: named short file first on the command line, the long differential still comes out first."""
    short = ".ci/rediacc_ci/tests/test_xdist_groups.py"
    long = ".claude/rediacc_hooks/tests/test_settings_collapse.py"
    durations, _ = xdist_groups.unit_durations()
    assert durations.get(long, 0) > durations.get(short, 0), "the fixture premise no longer holds"
    proc = subprocess.run(
        [sys.executable, "-m", "pytest", "--collect-only", "-q", short, long],
        capture_output=True,
        text=True,
        check=False,
        cwd=str(paths.repo_root()),
        timeout=300,
    )
    ids = [line for line in proc.stdout.splitlines() if "::" in line]
    assert ids, proc.stdout + proc.stderr
    assert ids[0].startswith(long), ids[:3]
    assert ids[-1].startswith(short), ids[-3:]


# THE GROUP LOCK IS MACHINE-WIDE. Two concurrent pytest runs each serialise a group inside themselves only, so `account-shadow-fixed-ports` ran twice at once on 2026-10-05 and failed on a taken port. These drive the lock from a second PROCESS, the way a concurrent run does.

_HOLDER = """
import sys, time
sys.path.insert(0, %r)
from rediacc_ci import xdist_groups
lock = xdist_groups.MachineGroupLock(root=__import__("pathlib").Path(sys.argv[1]))
lock.enter(sys.argv[2])
print("held", flush=True)
time.sleep(float(sys.argv[3]))
"""


def _hold(root, group: str, seconds: float) -> subprocess.Popen:
    proc = subprocess.Popen(
        [
            sys.executable,
            "-c",
            _HOLDER % str(paths.from_root(".ci")),
            str(root),
            group,
            str(seconds),
        ],
        stdout=subprocess.PIPE,
        text=True,
    )
    assert proc.stdout is not None
    line = proc.stdout.readline().strip()
    proc.stdout.close()
    assert line == "held", "the holder process never took the lock (%r)" % line
    return proc


def test_a_group_held_by_another_run_waits_for_it(tmp_path) -> None:
    holder = _hold(tmp_path, "shared-fixed-ports", 1.5)
    try:
        lock = xdist_groups.MachineGroupLock(root=tmp_path, wait_s=30)
        started = __import__("time").monotonic()
        lock.enter("shared-fixed-ports")
        waited = __import__("time").monotonic() - started
        lock.release()
    finally:
        holder.wait(timeout=30)
    assert waited >= 1.0, "the second run entered a group another run held (waited %.2f s)" % waited


def test_another_group_does_not_wait(tmp_path) -> None:
    holder = _hold(tmp_path, "group-a", 5)
    try:
        lock = xdist_groups.MachineGroupLock(root=tmp_path, wait_s=1)
        lock.enter("group-b")
        lock.release()
    finally:
        holder.kill()
        holder.wait()


def test_a_dead_holder_frees_the_group(tmp_path) -> None:
    holder = _hold(tmp_path, "shared-fixed-tmp", 60)
    holder.kill()
    holder.wait()
    lock = xdist_groups.MachineGroupLock(root=tmp_path, wait_s=2)
    lock.enter("shared-fixed-tmp")
    lock.release()


def test_a_hung_holder_is_named_after_the_bound(tmp_path) -> None:
    holder = _hold(tmp_path, "stuck", 30)
    try:
        lock = xdist_groups.MachineGroupLock(root=tmp_path, wait_s=0.5)
        with pytest.raises(
            xdist_groups.GroupLockTimeoutError,
            match=r"held machine-wide by another run, pid %d \(.*python" % holder.pid,
        ):
            lock.enter("stuck")
        # Given up for the rest of the run: the group's next item does not wait the bound again.
        started = time.monotonic()
        assert lock.enter_or_skip_reason("stuck") is not None
        assert time.monotonic() - started < 0.4
    finally:
        holder.kill()
        holder.wait()


# A holder whose pid is gone while a forked child still carries its descriptor. The parent takes the group, forks a child WITHOUT exec (so O_CLOEXEC does not close the flock's descriptor), and exits; the child keeps the flock alive.
_ORPHANING_HOLDER = """
import os, sys, time
sys.path.insert(0, %r)
from rediacc_ci import xdist_groups
lock = xdist_groups.MachineGroupLock(root=__import__("pathlib").Path(sys.argv[1]))
lock.enter(sys.argv[2])
child = os.fork()
if child == 0:
    os.setsid()
    null = os.open(os.devnull, os.O_RDWR)
    for stream in (0, 1, 2):
        os.dup2(null, stream)
    time.sleep(float(sys.argv[3]))
    os._exit(0)
print(child, flush=True)
os._exit(0)
"""


def _orphan_holder(root, group: str, seconds: float) -> int:
    proc = subprocess.run(
        [
            sys.executable,
            "-c",
            _ORPHANING_HOLDER % str(paths.from_root(".ci")),
            str(root),
            group,
            str(seconds),
        ],
        capture_output=True,
        text=True,
        check=True,
        timeout=30,
    )
    return int(proc.stdout.strip())


def _kill(pid: int) -> None:
    with contextlib.suppress(ProcessLookupError):
        os.kill(pid, 9)


def test_a_lock_naming_a_dead_pid_is_reclaimed_at_once(tmp_path) -> None:
    """CONTROL in the first assertion: before the reclaim, the orphaned child's flock kept the group, and this waited the full bound and raised."""
    child = _orphan_holder(tmp_path, "orphaned", 60)
    try:
        with open(tmp_path / "orphaned.lock", "rb") as handle, pytest.raises(BlockingIOError):
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        lock = xdist_groups.MachineGroupLock(root=tmp_path, wait_s=5)
        started = time.monotonic()
        lock.enter("orphaned")
        assert time.monotonic() - started < 2, "a lock naming a dead pid was waited on"
        assert (
            (tmp_path / "orphaned.lock")
            .read_text(encoding="utf-8")
            .startswith("pid %d " % os.getpid())
        )
        # The reclaimed lock still serialises: a second taker waits on it and names this process.
        other = xdist_groups.MachineGroupLock(root=tmp_path, wait_s=0.5)
        with pytest.raises(xdist_groups.GroupLockTimeoutError, match=r"pid %d \(" % os.getpid()):
            other.enter("orphaned")
        lock.release()
        other = xdist_groups.MachineGroupLock(root=tmp_path, wait_s=0.5)
        other.enter("orphaned")
        other.release()
    finally:
        _kill(child)


def test_a_live_holder_is_never_reclaimed(tmp_path) -> None:
    """The other direction: a holder whose pid lives and holds the descriptor keeps the group, so the reclaim cannot buy speed by breaking the serialisation."""
    holder = _hold(tmp_path, "alive", 30)
    try:
        inode = os.stat(tmp_path / "alive.lock")
        text = (tmp_path / "alive.lock").read_text(encoding="utf-8")
        assert not xdist_groups.holder_is_gone(text, (inode.st_dev, inode.st_ino))
        lock = xdist_groups.MachineGroupLock(root=tmp_path, wait_s=0.5)
        with pytest.raises(xdist_groups.GroupLockTimeoutError):
            lock.enter("alive")
        assert os.stat(tmp_path / "alive.lock").st_ino == inode.st_ino
    finally:
        holder.kill()
        holder.wait()


def test_two_conftest_copies_in_one_process_share_the_group(tmp_path, monkeypatch) -> None:
    """The 2026-12-03 cause. A run in a lease tree loads the main checkout's root conftest and the lease's, and each builds its own MachineGroupLock on the default directory. CONTROL: with a hold per instance, the second waited on its own process for the bound and raised."""
    monkeypatch.setenv("REDIACC_CORE_LEASE_DIR", str(tmp_path / "lease"))
    # A fresh process hold, so the hold this very run's conftest keeps is not let go by the case.
    monkeypatch.setattr(xdist_groups, "_PROCESS_HOLD", xdist_groups._Hold())
    outer = xdist_groups.MachineGroupLock(wait_s=2)
    inner = xdist_groups.MachineGroupLock(wait_s=2)
    try:
        outer.enter("lease-kept")
        started = time.monotonic()
        inner.enter("lease-kept")
        assert time.monotonic() - started < 1, "the second copy waited on its own process"
        assert inner.held == "lease-kept"
        # Either copy leaving the group frees it machine-wide.
        inner.release()
        assert outer.held is None
        other = xdist_groups.MachineGroupLock(root=tmp_path / "lease" / "groups", wait_s=0.5)
        other.enter("lease-kept")
        other.release()
    finally:
        outer.release()


def test_a_holder_in_another_pid_namespace_is_not_judged(tmp_path) -> None:
    lock_file = tmp_path / "ns.lock"
    lock_file.write_text("pid 999999999 ns pid:[1]\n", encoding="utf-8")
    st = os.stat(lock_file)
    assert not xdist_groups.holder_is_gone(
        lock_file.read_text(encoding="utf-8"), (st.st_dev, st.st_ino)
    )
    lock_file.write_text("pid 999999999\n", encoding="utf-8")
    assert xdist_groups.holder_is_gone(
        lock_file.read_text(encoding="utf-8"), (st.st_dev, st.st_ino)
    )


def test_the_root_conftest_fails_a_group_held_past_the_bound_naming_the_holder(tmp_path) -> None:
    """The real conftest on the real declaring module, with its group held by a live process: every item fails at setup naming the holder, none passes or skips, and the session fails, where it used to end in INTERNALERROR."""
    lease = tmp_path / "lease"
    holder = _hold(lease / "groups", "hooks-guards", 120)
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith(("PYTEST_", "CI_CORE_LEASE", "CI_RUNNER_CORES"))
    }
    env["REDIACC_CORE_LEASE_DIR"] = str(lease)
    env[xdist_groups.GROUP_LOCK_WAIT_ENV] = "0.5"
    try:
        proc = subprocess.run(
            [
                sys.executable,
                "-m",
                "pytest",
                "-q",
                "-rs",
                "--basetemp",
                str(tmp_path / "bt"),
                DECLARING_MODULE,
            ],
            capture_output=True,
            text=True,
            check=False,
            cwd=str(paths.repo_root()),
            env=env,
            timeout=300,
        )
    finally:
        holder.kill()
        holder.wait()
    out = proc.stdout + proc.stderr
    assert "INTERNALERROR" not in out, out[-3000:]
    assert re.search(r"\d+ errors?", out), out[-3000:]
    # The unrun tests are reds, never skips (check:ci-skip-constructs), and the session fails naming why (review 0210b73a.1).
    assert not re.search(r"\d+ skipped", out), out[-3000:]
    assert "group lock not acquired: " in out, out[-3000:]
    assert proc.returncode == 1, out[-3000:]
    assert "group lock:" in out, out[-3000:]
    assert "so the run fails" in out, out[-3000:]
    assert "passed" not in out.splitlines()[-1], out[-3000:]
    assert "pid %d (" % holder.pid in out, out[-3000:]


def test_a_queue_of_holders_is_busy_not_hung(tmp_path) -> None:
    """The bound is per holder name. The group stays taken for 3 s against a 2.5 s bound, and the name in the lock file is rewritten after 1.5 s, which is all a waiter can see of one run leaving and the next taking the group. The clock restarts on the new name, so the waiter gets in when the group frees, a second before its restarted bound."""
    holder = _hold(tmp_path, "queued", 3)
    lock_file = tmp_path / "queued.lock"

    def next_holder() -> None:
        __import__("time").sleep(1.5)
        lock_file.write_text("pid 1\n", encoding="utf-8")

    changer = __import__("threading").Thread(target=next_holder)
    changer.start()
    try:
        lock = xdist_groups.MachineGroupLock(root=tmp_path, wait_s=2.5)
        lock.enter("queued")
        lock.release()
    finally:
        changer.join()
        holder.kill()
        holder.wait()


def test_one_process_holds_at_most_one_group(tmp_path) -> None:
    lock = xdist_groups.MachineGroupLock(root=tmp_path, wait_s=1)
    lock.enter("first")
    lock.enter("second")
    assert lock.held == "second"
    # "first" was let go when "second" was taken, so another process can enter it at once.
    other = xdist_groups.MachineGroupLock(root=tmp_path, wait_s=0.5)
    other.enter("first")
    other.release()
    lock.release()
