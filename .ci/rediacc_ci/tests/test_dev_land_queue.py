"""`./run.sh worktree land --queue`: one general landing queue in place of session-local chain scripts."""

from __future__ import annotations

import contextlib
import datetime
import importlib
import json
import os
import pathlib
import subprocess
import sys
import threading
import time
from typing import Any, cast

import pytest

from rediacc_ci import paths as rc_paths
from rediacc_ci.dev import land_queue as lq
from rediacc_ci.dev import worktree_land_run
from rediacc_ci.dev import worktree_lease as lease


class FakeRuns:
    """A batch runner that records its calls and returns each entry's scripted rc."""

    def __init__(self, rcs=None, gate=None):
        self.calls = []
        self.thens = []
        self.rcs = rcs or {}
        self.gate = gate
        self.started = threading.Event()

    def batch(self, entry, log_path):
        self.calls.append(entry["ids"])
        self.started.set()
        if self.gate is not None:
            assert self.gate.wait(10), "the test never released the batch"
        rc = self.rcs.get(entry["ids"][0], 0)
        with open(log_path, "a", encoding="utf-8") as out:
            out.write("landed %s\n" % " ".join(entry["ids"]))
        return rc

    def then(self, entry, _log_path):
        self.thens.append((entry["ids"], entry["then"]))
        return 0


@pytest.fixture(autouse=True)
def _no_ambient_forwarded_names(monkeypatch):
    """The session running the tests may hold break-glass style names; the queue reads them at enqueue."""
    for name in lq.forwarded_env_names():
        monkeypatch.delenv(name)


# The real full check run steps, read before the autouse fixture below replaces them for every test.
REAL_CI_PUSH = lq.CiQuickPush


@pytest.fixture(autouse=True)
def _no_real_refresh_or_push(monkeypatch):
    """The drainer's defaults run `./run.sh worktree refresh` and `npm run ci:quick`; no test here may reach either by accident."""

    def no_refresh(_entry, lease_id, _path):
        raise AssertionError("no refresh here (%s)" % lease_id)

    class NoPush:
        def __getattr__(self, name):
            raise AssertionError("no full check run here (%s)" % name)

    monkeypatch.setattr(lq, "default_refresh", no_refresh)
    monkeypatch.setattr(lq, "default_floor", lambda _tree: (0, ""))
    monkeypatch.setattr(lq, "default_tip_floor", lambda _root, _ids: (2, "no tip run here"))
    monkeypatch.setattr(lq, "default_canary", lambda _entry: (0, ""))
    monkeypatch.setattr(lq, "CiQuickPush", NoPush)


@pytest.fixture
def common(tmp_path, monkeypatch):
    """A git common dir under tmp, and a main checkout (its `.git` a directory) as the caller's tree, so `queue_root` answers the same whether the suite runs in the main checkout or in a lease."""
    path = tmp_path / "git-common"
    path.mkdir()
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: checkout)
    return path


def no_spawn(_common_dir):
    raise AssertionError("no drainer should be started here")


def test_enqueue_then_drain_in_order(common):
    runs = FakeRuns()
    spawned = []
    n1 = lq.enqueue(common, ["a-1", "a-2"], "me", None, spawn=lambda _c: spawned.append(1))
    n2 = lq.enqueue(
        common, ["b-1"], "other", "proof-cycle:vm,bench", spawn=lambda _c: spawned.append(2)
    )
    assert (n1, n2) == (1, 2)
    assert spawned == [1, 2], (
        "no drainer holds the lock between the two enqueues, so each starts one"
    )
    assert lq.drain(common, runs.batch, runs.then) == 0
    assert runs.calls == [["a-1", "a-2"], ["b-1"]]
    assert runs.thens == [(["b-1"], "proof-cycle:vm,bench")], (
        "only the entry that asked for a then-step runs one"
    )
    log = (common / "rediacc-land-queue" / "1.log").read_text()
    assert log.splitlines()[-1] == "batch rc=0"
    assert (common / "rediacc-land-queue" / "2.log").read_text().splitlines()[-1] == "batch rc=0"


def test_a_red_batch_is_logged_with_its_rc_and_the_queue_goes_on(common):
    runs = FakeRuns(rcs={"a-1": 1})
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "other", None, spawn=lambda _c: None)
    lq.drain(common, runs.batch, runs.then)
    assert (common / "rediacc-land-queue" / "1.log").read_text().splitlines()[-1] == "batch rc=1"
    assert runs.calls == [["a-1"], ["b-1"]]


def test_a_second_enqueue_while_draining_joins_the_same_drainer(common):
    gate = threading.Event()
    runs = FakeRuns(gate=gate)
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    drainer = threading.Thread(target=lq.drain, args=(common, runs.batch, runs.then))
    drainer.start()
    assert runs.started.wait(10)
    n2 = lq.enqueue(common, ["b-1"], "me", None, spawn=no_spawn)
    assert n2 == 2
    gate.set()
    drainer.join(10)
    assert not drainer.is_alive()
    assert runs.calls == [["a-1"], ["b-1"]], "the running drainer took the entry enqueued mid-run"


def test_duplicate_id_queued_or_running_is_refused_by_name(common):
    gate = threading.Event()
    runs = FakeRuns(gate=gate)
    lq.enqueue(common, ["a-1", "a-2"], "me", None, spawn=lambda _c: None)
    with pytest.raises(lq.QueueRefusedError, match=r"a-2.*already queued in entry 1"):
        lq.enqueue(common, ["a-2", "c-1"], "me", None, spawn=no_spawn)
    drainer = threading.Thread(target=lq.drain, args=(common, runs.batch, runs.then))
    drainer.start()
    assert runs.started.wait(10)
    with pytest.raises(lq.QueueRefusedError, match=r"a-1.*already running in entry 1"):
        lq.enqueue(common, ["a-1"], "me", None, spawn=no_spawn)
    with pytest.raises(lq.QueueRefusedError, match="named more than once: a-9"):
        lq.enqueue(common, ["a-9", "a-9"], "me", None, spawn=no_spawn)
    gate.set()
    drainer.join(10)
    lq.enqueue(
        common, ["a-1"], "me", None, spawn=lambda _c: None
    )  # done entries no longer hold their ids


def test_drainer_exits_on_an_empty_queue_and_frees_its_lock(common):
    runs = FakeRuns()
    assert lq.drain(common, runs.batch, runs.then) == 0
    assert runs.calls == []
    spawned = []
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: spawned.append(1))
    assert spawned == [1], (
        "a drainer that exited leaves the lock free, so the next enqueue starts one"
    )


def test_status_lists_pending_and_running_with_log_paths(common):
    gate = threading.Event()
    runs = FakeRuns(gate=gate)
    assert lq.status_lines(common) == ["land queue: empty"]
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq.enqueue(common, ["b-1", "b-2"], "other", "proof-cycle", spawn=lambda _c: None)
    drainer = threading.Thread(target=lq.drain, args=(common, runs.batch, runs.then))
    drainer.start()
    assert runs.started.wait(10)
    text = "\n".join(lq.status_lines(common))
    assert "1 running a-1 (me)" in text
    assert str(common / "rediacc-land-queue" / "1.log") in text
    assert "2 pending b-1 b-2 (other) then proof-cycle" in text
    assert "drainer: running" in text
    gate.set()
    drainer.join(10)
    assert lq.status_lines(common) == ["land queue: empty"]


def test_a_drainer_that_died_mid_batch_is_named_not_left_running(common):
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq._append(common, {"event": "start", "n": 1})
    runs = FakeRuns()
    lq.enqueue(common, ["b-1"], "me", None, spawn=lambda _c: None)
    lq.drain(common, runs.batch, runs.then)
    events = [json.loads(x) for x in (common / "rediacc-land-queue.jsonl").read_text().splitlines()]
    dead = [e for e in events if e["event"] == "done" and e["n"] == 1]
    assert dead
    assert "drainer died" in dead[0]["why"]
    assert runs.calls == [["b-1"]]


def test_then_forms_are_checked_by_name():
    assert lq.parse_then("proof-cycle") == ("proof-cycle", None)
    assert lq.parse_then("proof-cycle:vm,bench") == ("proof-cycle", "vm,bench")
    for bad in ("proof", "proof-cycle:", "proof-cycle:vm,nope", "deploy"):
        with pytest.raises(lq.QueueRefusedError, match="--then"):
            lq.parse_then(bad)


def test_cli_refusals_name_the_failure(common, capsys):
    assert lq.cmd_queue(["--queue", "a-1"], "", common) == 1
    assert "--queue takes --me <prefix>" in capsys.readouterr().err
    assert lq.cmd_queue(["--queue"], "x", common) == 1
    assert "takes one or more lease ids" in capsys.readouterr().err
    assert lq.cmd_queue(["--queue", "--status", "a-1"], "x", common) == 1
    assert "--status stands alone" in capsys.readouterr().err
    assert lq.cmd_queue(["--queue", "--status", "--keep"], "", common) == 1, "review b342819e.3"
    assert "--status stands alone" in capsys.readouterr().err
    assert lq.cmd_queue(["--queue", "a-1", "--bogus"], "x", common) == 1
    assert "--bogus" in capsys.readouterr().err


def test_cmd_land_routes_queue_to_the_queue(monkeypatch, tmp_path):
    seen: list[Any] = []
    monkeypatch.setattr(lq, "common_dir", lambda _root: tmp_path)
    monkeypatch.setattr(
        lq, "cmd_queue", lambda args, me, common: cast("Any", seen).append((args, me, common)) or 0
    )
    assert lease.cmd_land(["--queue", "a-1", "--me", "x", "--then", "proof-cycle"]) == 0
    assert seen == [(["--queue", "a-1", "--then", "proof-cycle"], "x", tmp_path)]


def _capture_run(monkeypatch):
    """Replace `subprocess.run` in the module with a recorder; returns the list of `(cmd, env)`."""
    calls = []

    class Done:
        returncode = 0

    def fake(cmd, **kw):
        calls.append((cmd, kw.get("env")))
        return Done()

    class FakePopen:
        """The then-step's proof cycle starts in its own process group (`start_new_session`)."""

        def __init__(self, cmd, **kw):
            assert kw.get("start_new_session") is True
            calls.append((cmd, kw.get("env")))

        def wait(self):
            return 0

    monkeypatch.setattr(lq.subprocess, "run", fake)
    monkeypatch.setattr(lq.subprocess, "Popen", FakePopen)
    return calls


def test_then_proof_cycle_carries_the_task_id_the_enqueue_gave(common, monkeypatch, tmp_path):
    calls = _capture_run(monkeypatch)
    lq.enqueue(common, ["a-1"], "me", "proof-cycle:vm", task="29d3123a", spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "me", "proof-cycle", spawn=lambda _c: None)
    entries = lq.fold(common)
    lq.default_then(entries[1], tmp_path / "1.then.log")
    lq.default_then(entries[2], tmp_path / "2.then.log")
    first, second = calls[0][0], calls[1][0]
    assert first[first.index("--task") + 1] == "29d3123a"
    assert "--task" not in second, "an enqueue with no --task leaves the proof cycle's own default"


def _plant_records(common, *ids):
    """An empty lease record per id, so `--queue` finds each lease."""
    record_dir = common / lq.RECORD_DIR
    record_dir.mkdir(exist_ok=True)
    for lease_id in ids:
        (record_dir / ("%s.json" % lease_id)).write_text("{}", encoding="utf-8")


def test_cli_task_flag_is_stored_and_refused_where_it_means_nothing(common, capsys):
    _plant_records(common, "a-1", "a-2")
    assert (
        lq.cmd_queue(
            ["--queue", "a-1", "--then", "proof-cycle", "--task", "29d3123a"],
            "x",
            common,
            spawn=lambda _c: None,
        )
        == 0
    )
    assert lq.fold(common)[1]["task"] == "29d3123a"
    capsys.readouterr()
    assert lq.cmd_queue(["--queue", "a-2", "--task", "29d3123a"], "x", common) == 1
    assert "--task needs --then" in capsys.readouterr().err
    assert lq.cmd_queue(["--queue", "a-2", "--then", "proof-cycle", "--task"], "x", common) == 1
    assert "--task takes a PR-TASK id" in capsys.readouterr().err


def test_the_entry_records_forwarded_env_names_and_never_their_values(common, monkeypatch):
    monkeypatch.setenv("CF_BREAK_GLASS", "s3cr3t-value")
    monkeypatch.setenv("REDIACC_ALLOW_THING", "s3cr3t-value")
    monkeypatch.setenv("UNRELATED_SETTING", "s3cr3t-value")
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    assert lq.fold(common)[1]["env"] == ["CF_BREAK_GLASS", "REDIACC_ALLOW_THING"]
    assert "s3cr3t-value" not in (common / "rediacc-land-queue.jsonl").read_text()
    monkeypatch.delenv("CF_BREAK_GLASS")
    monkeypatch.delenv("REDIACC_ALLOW_THING")
    lq.enqueue(common, ["b-1"], "me", None, spawn=lambda _c: None)
    assert lq.fold(common)[2]["env"] == [], "nothing forwarded records nothing"


def test_a_batch_gets_a_forwarded_name_only_from_its_own_enqueue(common, monkeypatch, tmp_path):
    calls = _capture_run(monkeypatch)
    monkeypatch.setenv("CF_BREAK_GLASS", "1")
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    monkeypatch.delenv("CF_BREAK_GLASS")
    lq.enqueue(common, ["b-1"], "me", None, spawn=lambda _c: None)
    monkeypatch.setenv("CF_BREAK_GLASS", "1")  # the drainer started with the first enqueue's env
    entries = lq.fold(common)
    lq.default_batch(entries[1], tmp_path / "1.log")
    lq.default_batch(entries[2], tmp_path / "2.log")
    assert calls[0][1].get("CF_BREAK_GLASS") == "1"
    assert "CF_BREAK_GLASS" not in calls[1][1], (
        "a later session's entry must not inherit the earlier enqueue's break-glass name"
    )


def test_the_then_log_opens_with_the_batch_rc(common):
    for rc in (1, 0):
        sub = common / ("r%d" % rc)
        sub.mkdir()
        runs = FakeRuns(rcs={"a-1": rc})
        lq.enqueue(sub, ["a-1"], "me", "proof-cycle", spawn=lambda _c: None)
        lq.drain(sub, runs.batch, runs.then)
        first = (sub / "rediacc-land-queue" / "1.then.log").read_text().splitlines()[0]
        assert first.startswith("batch rc=%d" % rc), first
        assert runs.thens == [(["a-1"], "proof-cycle")], "a red batch still runs the then-step"


def test_the_drainer_lock_is_free_before_the_queue_lock_is_given_back(common, monkeypatch):
    """An enqueue between 'queue empty' and 'drainer exits' must see no drainer and start one."""
    seen = []
    real = lq._next_entry

    def probe(*args, **kw):
        entry = real(*args, **kw)
        if entry is None:
            seen.append(lq._drainer_alive(common))
        return entry

    monkeypatch.setattr(lq, "_next_entry", probe)
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    assert lq.drain(common, runs.batch, runs.then) == 0
    assert seen == [False], "the last empty read left the drainer lock held when it let go"


def test_the_drainer_lock_stays_held_while_an_entry_runs(common):
    gate = threading.Event()
    runs = FakeRuns(gate=gate)
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    drainer = threading.Thread(target=lq.drain, args=(common, runs.batch, runs.then))
    drainer.start()
    assert runs.started.wait(10)
    assert lq._drainer_alive(common)
    gate.set()
    drainer.join(10)


def test_a_drainer_that_cannot_start_leaves_no_pending_entry(common):
    def broken(_common):
        raise FileNotFoundError("python3: not found")

    with pytest.raises(lq.QueueRefusedError, match=r"drainer could not start.*python3: not found"):
        lq.enqueue(common, ["a-1"], "me", None, spawn=broken)
    entry = lq.fold(common)[1]
    assert entry["state"] == "done"
    assert "drainer could not start" in entry["why"]
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)  # the id is free again
    assert lq.fold(common)[2]["state"] == "pending", "a started drainer leaves the entry pending"


def test_a_lease_whose_batch_is_over_can_be_queued_while_the_then_step_runs(common):
    batch_gate, then_gate = threading.Event(), threading.Event()
    then_started = threading.Event()
    runs = FakeRuns(gate=batch_gate, rcs={"a-1": 1})

    def slow_then(_entry, _path):
        then_started.set()
        assert then_gate.wait(10), "the test never released the then-step"
        return 0

    lq.enqueue(common, ["a-1", "a-2"], "me", "proof-cycle", spawn=lambda _c: None)
    drainer = threading.Thread(target=lq.drain, args=(common, runs.batch, slow_then))
    drainer.start()
    assert runs.started.wait(10)
    with pytest.raises(lq.QueueRefusedError, match=r"a-2.*already running in entry 1"):
        lq.enqueue(common, ["a-2"], "me", None, spawn=no_spawn)
    batch_gate.set()
    assert then_started.wait(10)
    assert lq.fold(common)[1]["state"] == "running", "the entry itself runs through its then-step"
    for _ in range(200):  # the drain loop lets go of its lock once it finds the queue empty
        if not lq._drainer_alive(common):
            break
        threading.Event().wait(0.05)
    spawned = []
    lq.enqueue(common, ["a-2"], "me", None, spawn=lambda _c: spawned.append(1))
    assert spawned == [1], "the drain is idle while the then-step runs, so the new entry starts one"
    assert lq.drain(common, runs.batch, slow_then) == 0
    assert runs.calls == [["a-1", "a-2"], ["a-2"]], "landed while the then-step still ran"
    then_gate.set()
    drainer.join(10)
    assert not drainer.is_alive()


class SlowThen:
    """A then-step that holds until released, records overlap and which entries ran."""

    def __init__(self):
        self.gate = threading.Event()
        self.started = threading.Event()
        self.ran = []
        self.running = 0
        self.max_running = 0
        self._lock = threading.Lock()

    def __call__(self, entry, _path):
        with self._lock:
            self.running += 1
            self.max_running = max(self.max_running, self.running)
            self.ran.append(entry["n"])
        self.started.set()
        assert self.gate.wait(10), "the test never released the then-step"
        with self._lock:
            self.running -= 1
        return 0


def test_a_slow_then_step_does_not_hold_back_the_next_batch(common):
    """Item #98622ce1: entry 1's then-step used to run before entries 2 and 3 were drained."""
    runs = FakeRuns()
    then = SlowThen()
    lq.enqueue(common, ["a-1"], "me", "proof-cycle", spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "other", None, spawn=lambda _c: None)
    drainer = threading.Thread(target=lq.drain, args=(common, runs.batch, then))
    drainer.start()
    assert then.started.wait(10)
    for _ in range(200):
        if runs.calls == [["a-1"], ["b-1"]]:
            break
        threading.Event().wait(0.05)
    assert runs.calls == [["a-1"], ["b-1"]], "the second batch started while the then-step ran"
    assert lq.fold(common)[1]["state"] == "running", "entry 1 runs through its then-step"
    for _ in range(200):
        if lq.fold(common)[2]["state"] == "done":
            break
        threading.Event().wait(0.05)
    assert lq.fold(common)[2]["state"] == "done"
    then.gate.set()
    drainer.join(10)
    assert not drainer.is_alive()
    entry = lq.fold(common)[1]
    assert entry["state"] == "done"
    assert entry["rc"] == 0
    assert "then proof-cycle rc=0" in entry["why"]


def test_control_a_single_entry_still_runs_its_then_step(common):
    runs = FakeRuns()
    then = SlowThen()
    then.gate.set()
    lq.enqueue(common, ["a-1"], "me", "proof-cycle", spawn=lambda _c: None)
    assert lq.drain(common, runs.batch, then) == 0
    assert then.ran == [1]
    assert lq.fold(common)[1]["state"] == "done"


def test_a_later_then_step_replaces_a_pending_one_and_never_overlaps(common):
    runs = FakeRuns()
    then = SlowThen()
    for ids, who in ((["a-1"], "m1"), (["b-1"], "m2"), (["c-1"], "m3")):
        lq.enqueue(common, ids, who, "proof-cycle", spawn=lambda _c: None)

    def batch(entry, path):
        # Every batch after entry 1's (batches 2 and 3) waits for entry 1's then-step to start: an instant batch could otherwise replace entry 1 in the pending slot before the worker took it.
        if entry["ids"] != ["a-1"]:
            assert then.started.wait(10), "entry 1's then-step never started"
        return runs.batch(entry, path)

    drainer = threading.Thread(target=lq.drain, args=(common, batch, then))
    drainer.start()
    assert then.started.wait(10)
    # A batch is counted when it starts, before its then-step reaches the pending slot, so the wait is on the slot naming entry 3: releasing the gate at the third batch's start let entry 2's then-step run first (2 failures in 40 runs).
    pending = common / lq.LOG_DIR / "proof-cycle.then-pending.json"
    for _ in range(200):
        if pending.exists() and json.loads(pending.read_text(encoding="utf-8"))["n"] == 3:
            break
        threading.Event().wait(0.05)
    else:
        raise AssertionError("entry 3's then-step never reached the pending slot")
    assert len(runs.calls) == 3, "all three batches drained behind the one live then-step"
    then.gate.set()
    drainer.join(10)
    assert not drainer.is_alive()
    assert then.ran == [1, 3], "entry 2's pending then-step was replaced by entry 3's"
    assert then.max_running == 1
    entries = lq.fold(common)
    assert "superseded by entry 3" in entries[2]["why"]
    assert entries[2]["state"] == "done"
    assert "then proof-cycle rc=0" in entries[3]["why"]


def test_a_second_drainer_does_not_close_an_entry_whose_then_step_is_live(common):
    runs = FakeRuns()
    then = SlowThen()
    lq.enqueue(common, ["a-1"], "me", "proof-cycle", spawn=lambda _c: None)
    drainer = threading.Thread(target=lq.drain, args=(common, runs.batch, then))
    drainer.start()
    assert then.started.wait(10)
    for _ in range(200):
        if lq._drainer_alive(common) is False:
            break
        threading.Event().wait(0.05)
    assert lq.drain(common, runs.batch, then) == 0
    assert lq.fold(common)[1]["state"] == "running", "a live then-step is not 'drainer died'"
    then.gate.set()
    drainer.join(10)
    entry = lq.fold(common)[1]
    assert entry["state"] == "done"
    assert "drainer died" not in entry["why"]


# ---- pending entries merge into one batch run (item #801a0628)


def test_three_pending_entries_drain_in_one_batch_run(common):
    runs = FakeRuns()
    for ids in (["a-1", "a-2"], ["b-1"], ["c-1", "c-2"]):
        lq.enqueue(common, ids, "me", None, spawn=lambda _c: None)
    assert lq.drain(common, runs.batch, runs.then) == 0
    assert runs.calls == [["a-1", "a-2", "b-1", "c-1", "c-2"]], "one batch, each entry's order kept"
    entries = lq.fold(common)
    assert {e["state"] for e in entries.values()} == {"done"}
    assert {e["rc"] for e in entries.values()} == {0}
    assert "merged into entry 1" in entries[2]["why"]
    assert "merged into entry 1" in entries[3]["why"]
    for n in (1, 2, 3):
        text = (common / "rediacc-land-queue" / ("%d.log" % n)).read_text()
        assert text.splitlines()[-1] == "batch rc=0", (n, text)
    assert str(common / "rediacc-land-queue" / "1.log") in (
        (common / "rediacc-land-queue" / "3.log").read_text()
    )


def test_control_a_single_entry_is_one_batch_as_before(common):
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    assert lq.drain(common, runs.batch, runs.then) == 0
    assert runs.calls == [["a-1"]]
    assert lq.fold(common)[1]["why"] == ""


def test_a_red_merged_batch_closes_every_entry_with_its_rc(common):
    runs = FakeRuns(rcs={"a-1": 1})
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "me", None, spawn=lambda _c: None)
    lq.drain(common, runs.batch, runs.then)
    assert [e["rc"] for e in lq.fold(common).values()] == [1, 1]
    assert (common / "rediacc-land-queue" / "2.log").read_text().splitlines()[-1] == "batch rc=1"


def test_entries_of_another_session_are_not_merged(common):
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "two", None, spawn=lambda _c: None)
    lq.enqueue(common, ["c-1"], "one", None, spawn=lambda _c: None)
    lq.drain(common, runs.batch, runs.then)
    assert runs.calls == [["a-1", "c-1"], ["b-1"]], "the batch carries one session's --me"


def test_merged_entries_run_their_then_step_once(common):
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", "proof-cycle:vm", spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "me", None, spawn=lambda _c: None)
    lq.enqueue(common, ["c-1"], "me", "proof-cycle:bench", task="29d3123a", spawn=lambda _c: None)
    lq.drain(common, runs.batch, runs.then)
    assert runs.thens == [(["c-1"], "proof-cycle:bench")], "the last merged then-step runs, once"
    entries = lq.fold(common)
    assert "merged into entry 3" in entries[1]["why"]
    assert "then proof-cycle:bench rc=0" in entries[3]["why"]
    assert {e["state"] for e in entries.values()} == {"done"}


# ---- a batch carries at most BATCH_LEASE_CAP leases (operator ruling ASKED:2026-12-09T13:53Z, item #98a26e6f)


def test_twenty_queued_leases_land_in_two_batches_of_at_most_twelve(common):
    """Batches of ten leases and more cost about 25 minutes and 30 gate runs per landed lease; a 69-lease batch took 50-106 minutes."""
    ids = ["l-%02d" % i for i in range(20)]
    for lease_id in ids:
        lq.enqueue(common, [lease_id], "me", None, spawn=lambda _c: None)
    runs = FakeRuns()
    assert lq.drain(common, runs.batch, runs.then) == 0
    assert runs.calls == [ids[:12], ids[12:]], "two batches, FIFO kept"
    assert lq.BATCH_LEASE_CAP == 12
    entries = lq.fold(common)
    assert {e["state"] for e in entries.values()} == {"done"}
    assert "merged into entry 13" in entries[20]["why"]


def test_one_entry_of_twenty_leases_is_split_and_its_then_step_runs_after_the_last_part(common):
    ids = ["l-%02d" % i for i in range(20)]
    lq.enqueue(common, ids, "me", "proof-cycle:vm", spawn=lambda _c: None)
    lq.enqueue(common, ["later-1"], "me", None, spawn=lambda _c: None)
    runs = FakeRuns()
    assert lq.drain(common, runs.batch, runs.then) == 0
    assert runs.calls == [ids[:12], [*ids[12:], "later-1"]], (
        "the split remainder keeps its place ahead of later entries"
    )
    assert runs.thens == [(ids[12:], "proof-cycle:vm")], (
        "the then-step runs once, after the last part"
    )
    entries = lq.fold(common)
    assert entries[1]["ids"] == ids[:12]
    split = [e for e in entries.values() if e.get("split_from") == 1]
    assert [e["ids"] for e in split] == [ids[12:]]
    assert {e["state"] for e in entries.values()} == {"done"}


def test_a_split_remainder_stays_queued_so_its_ids_are_refused_again(common):
    ids = ["l-%02d" % i for i in range(14)]
    lq.enqueue(common, ids, "me", None, spawn=lambda _c: None)
    seen = []

    def batch(entry, _path):
        seen.append(list(entry["ids"]))
        if len(seen) == 1:
            with pytest.raises(lq.QueueRefusedError, match="l-13 is already queued"):
                lq.enqueue(common, ["l-13"], "me", None, spawn=no_spawn)
            assert lq.queued_ids(common) >= {"l-12", "l-13"}
        return 0

    lq.drain(common, batch, FakeRuns().then)
    assert seen == [ids[:12], ids[12:]]


def test_repairs_still_lead_a_capped_batch(common):
    open_area(common, "pkg:x")
    reader = trailers_of({"r-1": "pkg:x"})
    ids = ["l-%02d" % i for i in range(15)]
    for lease_id in [*ids, "r-1"]:
        lq.enqueue(common, [lease_id], "me", None, spawn=lambda _c: None, trailers=reader)
    runs = FakeRuns()
    lq.drain(common, runs.batch, runs.then)
    assert runs.calls == [["r-1", *ids[:11]], ids[11:]]


def test_control_eleven_queued_leases_still_land_in_one_batch(common):
    ids = ["l-%02d" % i for i in range(11)]
    for lease_id in ids:
        lq.enqueue(common, [lease_id], "me", None, spawn=lambda _c: None)
    runs = FakeRuns()
    lq.drain(common, runs.batch, runs.then)
    assert runs.calls == [ids]


# ---- repairs go first (item #f8fda186)


def open_area(common, *areas):
    """Plant the green marker with each area open under one gate."""
    doc = {"sha": "", "known": {}, "open_delta": {"g:%s" % a: a for a in areas}}
    (common / "rediacc-land-green.json").write_text(json.dumps(doc))


def trailers_of(table):
    """A `Land-Repair:` reader over `{lease id: area}`."""
    return lambda _common, ids: {table[i] for i in ids if i in table}


def test_a_repair_entry_queued_last_starts_before_earlier_pending_entries(common):
    open_area(common, "pkg:packages/cli")
    reader = trailers_of({"r-1": "pkg:packages/cli"})
    for ids, me in ((["a-1"], "one"), (["b-1"], "two"), (["r-1"], "three")):
        lq.enqueue(common, ids, me, None, spawn=lambda _c: None, trailers=reader)
    assert lq.fold(common)[3]["repairs"] == ["pkg:packages/cli"]
    runs = FakeRuns()
    assert lq.drain(common, runs.batch, runs.then) == 0
    assert runs.calls == [["r-1"], ["a-1"], ["b-1"]], "the repair runs first, the rest in FIFO"


def test_repairs_run_in_the_order_they_were_queued_and_all_counts(common):
    open_area(common, "pkg:x")
    reader = trailers_of({"r-1": "all", "r-2": "pkg:x"})
    for ids, me in ((["a-1"], "one"), (["r-1"], "two"), (["r-2"], "three")):
        lq.enqueue(common, ids, me, None, spawn=lambda _c: None, trailers=reader)
    runs = FakeRuns()
    lq.drain(common, runs.batch, runs.then)
    assert runs.calls == [["r-1"], ["r-2"], ["a-1"]]


def test_control_a_repair_of_an_area_not_open_keeps_fifo_order(common):
    open_area(common, "pkg:x")
    reader = trailers_of({"r-1": "pkg:y"})
    for ids, me in ((["a-1"], "one"), (["b-1"], "two"), (["r-1"], "three")):
        lq.enqueue(common, ids, me, None, spawn=lambda _c: None, trailers=reader)
    runs = FakeRuns()
    lq.drain(common, runs.batch, runs.then)
    assert runs.calls == [["a-1"], ["b-1"], ["r-1"]]


def test_control_no_marker_keeps_fifo_order(common):
    reader = trailers_of({"r-1": "all"})
    for ids, me in ((["a-1"], "one"), (["r-1"], "two")):
        lq.enqueue(common, ids, me, None, spawn=lambda _c: None, trailers=reader)
    runs = FakeRuns()
    lq.drain(common, runs.batch, runs.then)
    assert runs.calls == [["a-1"], ["r-1"]], "with nothing open, `all` repairs nothing"


def test_a_merged_batch_picks_the_repair_entry_first(common):
    open_area(common, "pkg:x")
    reader = trailers_of({"r-1": "pkg:x"})
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=reader)
    lq.enqueue(common, ["r-1"], "me", None, spawn=lambda _c: None, trailers=reader)
    runs = FakeRuns()
    lq.drain(common, runs.batch, runs.then)
    assert runs.calls == [["r-1", "a-1"]]


def test_repair_flag_on_an_area_not_open_is_refused_with_the_open_list(common, capsys):
    _plant_records(common, "a-1")
    open_area(common, "pkg:packages/www", "pkg:packages/cli")
    assert lq.cmd_queue(["--queue", "a-1", "--repair", "pkg:packages/wwww"], "me", common) == 1
    err = capsys.readouterr().err
    assert "--repair pkg:packages/wwww" in err, err
    assert "pkg:packages/cli, pkg:packages/www" in err, err
    assert lq.fold(common) == {}, "nothing is queued"
    (common / "rediacc-land-green.json").unlink()
    assert lq.cmd_queue(["--queue", "a-1", "--repair", "all"], "me", common) == 1
    assert "no area open" in capsys.readouterr().err
    assert lq.cmd_queue(["--queue", "a-1", "--repair"], "me", common) == 1
    assert "--repair takes an open area or all" in capsys.readouterr().err


def test_repair_flag_with_a_comma_list_says_it_takes_one_area(common, capsys):
    """A comma list of open areas is refused for being a list, not as "nothing to repair" (2026-12-15: lease 1729 repairs six areas and was told the open areas held nothing)."""
    _plant_records(common, "loc-1", "a-1")
    open_area(common, "pkg:packages/www", "pkg:packages/cli")
    assert (
        lq.cmd_queue(
            ["--queue", "a-1", "--repair", "pkg:packages/www,pkg:packages/cli"], "me", common
        )
        == 1
    )
    err = capsys.readouterr().err
    assert "takes one area" in err, err
    assert "Land-Repair:" in err, err
    assert "nothing for it to repair" not in err, err
    assert lq.fold(common) == {}, "nothing is queued"


def test_repair_flag_entry_goes_first_and_hands_the_batch_its_area(common, monkeypatch, tmp_path):
    _plant_records(common, "loc-1", "a-1")
    open_area(common, "pkg:packages/www")
    monkeypatch.setenv("REDIACC_LAND_REPAIR", '{"stale": "pkg:other"}')
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None)
    assert (
        lq.cmd_queue(
            ["--queue", "loc-1", "--repair", "pkg:packages/www"],
            "two",
            common,
            spawn=lambda _c: None,
        )
        == 0
    )
    entry = lq.fold(common)[2]
    assert (entry["repair"], entry["repairs"]) == ("pkg:packages/www", ["pkg:packages/www"])
    seen: list[Any] = []
    lq.drain(common, lambda e, _p: cast("Any", seen).append(e) or 0, FakeRuns().then)
    assert [e["ids"] for e in seen] == [["loc-1"], ["a-1"]]
    assert seen[0]["flagged_repairs"] == {"loc-1": "pkg:packages/www"}
    assert seen[1]["flagged_repairs"] == {}
    calls = _capture_run(monkeypatch)
    lq.default_batch(seen[0], tmp_path / "x.log")
    lq.default_batch(seen[1], tmp_path / "y.log")
    assert json.loads(calls[0][1]["REDIACC_LAND_REPAIR"]) == {"loc-1": "pkg:packages/www"}
    assert "REDIACC_LAND_REPAIR" not in calls[1][1], "an inherited value never reaches a batch"


def test_repair_flag_on_a_pending_queued_lease_promotes_its_entry_ahead(common):
    open_area(common, "pkg:x")
    for ids, me in ((["a-1"], "one"), (["b-1"], "two"), (["c-1"], "three")):
        lq.enqueue(common, ids, me, None, spawn=lambda _c: None)
    n = lq.enqueue(common, ["c-1"], "three", None, spawn=lambda _c: None, repair="pkg:x")
    assert n == 3, "the existing entry is promoted, no new entry is queued"
    assert sorted(lq.fold(common)) == [1, 2, 3]
    entry = lq.fold(common)[3]
    assert (entry["repair"], entry["repairs"]) == ("pkg:x", ["pkg:x"])
    assert lq.queued_flagged_repairs(common, ["c-1"]) == {"c-1": "pkg:x"}
    runs = FakeRuns()
    lq.drain(common, runs.batch, runs.then)
    assert runs.calls == [["c-1"], ["a-1"], ["b-1"]]


def test_control_a_plain_requeue_of_a_pending_lease_is_still_refused(common):
    open_area(common, "pkg:x")
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None)
    with pytest.raises(lq.QueueRefusedError, match="a-1 is already queued in entry 1"):
        lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None)
    assert "repair" not in lq.fold(common)[1]


def test_repair_flag_on_a_running_entry_is_refused_and_leaves_it_alone(common, monkeypatch):
    open_area(common, "pkg:x")
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None)
    _append = lq._append
    _append(common, {"event": "start", "n": 1, "at": "t"})
    monkeypatch.setattr(lq, "_drainer_alive", lambda _c: True)
    with pytest.raises(lq.QueueRefusedError, match=r"running.*cannot be promoted"):
        lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, repair="pkg:x")
    assert "repair" not in lq.fold(common)[1]


def test_cli_repair_on_a_pending_lease_prints_the_remark_and_a_new_lease_still_prints_queued(
    common, capsys
):
    open_area(common, "pkg:x")
    _plant_records(common, "a-1", "b-1", "c-1")
    for lease_id in ("a-1", "b-1"):
        assert lq.cmd_queue(["--queue", lease_id], "me", common, spawn=lambda _c: None) == 0
    capsys.readouterr()
    args = ["--queue", "b-1", "--repair", "pkg:x"]
    assert lq.cmd_queue(args, "me", common, spawn=lambda _c: None) == 0
    out = capsys.readouterr()
    assert "re-marked entry 2 as repair pkg:x" in out.out + out.err
    assert "queued entry" not in out.out + out.err
    args = ["--queue", "c-1", "--repair", "pkg:x"]
    assert lq.cmd_queue(args, "me", common, spawn=lambda _c: None) == 0
    out = capsys.readouterr()
    assert "queued entry 3" in out.out + out.err
    assert "re-marked" not in out.out + out.err


def test_control_repair_on_ids_split_across_entries_is_refused_and_marks_nothing(common):
    open_area(common, "pkg:x")
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "one", None, spawn=lambda _c: None)
    with pytest.raises(lq.QueueRefusedError, match="already queued in entry"):
        lq.enqueue(common, ["a-1", "b-1"], "one", None, spawn=lambda _c: None, repair="pkg:x")
    entries = lq.fold(common)
    assert "repair" not in entries[1]
    assert "repair" not in entries[2]


def _start_and_defer(common, n, lease_id):
    lq._append(common, {"event": "start", "n": n, "at": "t"})
    lq._append(common, {"event": "deferred", "n": n, "id": lease_id, "why": "floor red", "at": "t"})


def test_a_lease_deferred_after_start_can_be_queued_again(common, monkeypatch):
    open_area(common, "pkg:x")
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None)
    _start_and_defer(common, 1, "a-1")
    monkeypatch.setattr(lq, "_drainer_alive", lambda _c: True)
    assert lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None) == 2
    assert lq.enqueue(common, ["a-2"], "one", None, spawn=lambda _c: None) == 3
    _start_and_defer(common, 3, "a-2")
    assert lq.enqueue(common, ["a-2"], "one", None, spawn=lambda _c: None, repair="pkg:x") == 4


def test_control_a_running_entry_whose_lease_is_not_deferred_still_refuses(common, monkeypatch):
    lq.enqueue(common, ["a-1", "b-1"], "one", None, spawn=lambda _c: None)
    _start_and_defer(common, 1, "a-1")
    monkeypatch.setattr(lq, "_drainer_alive", lambda _c: True)
    assert lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None) == 2
    with pytest.raises(lq.QueueRefusedError, match="b-1 is already running"):
        lq.enqueue(common, ["b-1"], "one", None, spawn=lambda _c: None)


def test_a_lease_deferred_on_an_area_is_retried_after_its_repair_lands(common):
    open_area(common, "pkg:x")
    records = common / "rediacc-worktrees"
    records.mkdir()
    for lease_id in ("a-1", "b-1"):
        (records / ("%s.json" % lease_id)).write_text("{}")
    calls = []

    def batch(entry, path):
        calls.append(entry["ids"])
        with open(path, "a", encoding="utf-8") as out:
            for lease_id in entry["ids"]:
                if lease_id == "r-1":
                    out.write("step picks r-1 rc=0\n")
                    (common / "rediacc-land-green.json").write_text(
                        json.dumps({"sha": "", "known": {}, "open_delta": {}})
                    )
                elif "r-1" in entry["ids"] or not lq.open_areas(common):
                    out.write("step picks %s rc=0\n" % lease_id)
                elif lease_id == "a-1":
                    out.write(
                        "deferred: lease a-1 touches the open area pkg:x (gate(s) g:pkg:x) and waits for that area's repair batch (no repair item recorded); the trailer `Land-Repair: pkg:x` admits a repair lease\n"
                    )
                else:
                    out.write("deferred: lease b-1: pick conflict in f.txt\n")
        return 1 if any(i != "r-1" for i in entry["ids"]) and lq.open_areas(common) else 0

    lq.enqueue(common, ["a-1", "b-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    assert calls == [["a-1", "b-1"]]
    assert set(lq.deferred_leases(common)) == {"a-1", "b-1"}
    lq.enqueue(common, ["r-1"], "two", None, spawn=lambda _c: None, repair="pkg:x")
    lq.drain(common, batch, FakeRuns().then)
    assert calls == [["a-1", "b-1"], ["r-1"], ["a-1"]], "only the area hold is released"
    entries = lq.fold(common)
    assert entries[3]["me"] == "one"
    assert "pkg:x closed" in entries[3]["requeued"]
    assert set(lq.deferred_leases(common)) == {"b-1"}, "a conflict waits for its own requeue"


def test_control_a_deferred_lease_whose_area_stays_open_is_not_requeued(common):
    open_area(common, "pkg:x")
    (common / "rediacc-worktrees").mkdir()
    (common / "rediacc-worktrees" / "a-1.json").write_text("{}")

    def batch(_entry, path):
        with open(path, "a", encoding="utf-8") as out:
            out.write("deferred: lease a-1 touches the open area pkg:x (gate(s) g) and waits\n")
        return 1

    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    assert list(lq.fold(common)) == [1], "nothing requeued while the area is open"
    assert set(lq.deferred_leases(common)) == {"a-1"}


def test_a_lease_held_again_after_its_requeue_stays_listed_and_the_drain_ends(common):
    (common / "rediacc-worktrees").mkdir()
    (common / "rediacc-worktrees" / "a-1.json").write_text("{}")
    calls = []

    def batch(entry, path):
        calls.append(entry["ids"])
        with open(path, "a", encoding="utf-8") as out:
            out.write("deferred: lease a-1 touches the open area pkg:x (gate(s) g) and waits\n")
        return 1

    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    assert lq.drain(common, batch, FakeRuns().then) == 0
    assert calls == [["a-1"]] * (1 + lq.MAX_AREA_RELEASES), (
        "the area is not open, so a bounded number of retries (worklist #e56c7d4e), then it stays listed"
    )
    assert set(lq.deferred_leases(common)) == {"a-1"}


def test_a_held_lease_stays_listed_with_the_hold_reason_and_is_not_requeued(common):
    """A named lease whose hold is open is deferred by the batch; the queue lists it with the reason and no requeue loop follows."""
    open_area(common, "pkg:x")
    (common / "rediacc-worktrees").mkdir()
    (common / "rediacc-worktrees" / "a-1.json").write_text("{}")
    calls = []

    def batch(entry, path):
        calls.append(entry["ids"])
        with open(path, "a", encoding="utf-8") as out:
            out.write("deferred: lease a-1 is held for #ab12cd34: metering waits\n")
            out.write("batch: 0 lease(s) landed, 1 deferred (a-1); nothing is picked\n")
        return 1

    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    assert calls == [["a-1"]], "no requeue while the hold stands, even with an open area"
    assert list(lq.fold(common)) == [1]
    listed = lq.deferred_leases(common)
    assert set(listed) == {"a-1"}
    assert listed["a-1"]["why"] == "is held for #ab12cd34: metering waits", listed


class CodeAfter:
    """An identity seam that reads "old" until `n` batches have run, then "new"."""

    def __init__(self, runs, n):
        self.runs = runs
        self.n = n

    def __call__(self):
        return "new" if len(self.runs.calls) >= self.n else "old"


def test_a_drainer_whose_code_changed_between_entries_reexecutes_with_its_argv(common, monkeypatch):
    """Item #7a2126f6: a long-lived drainer kept running the loop it imported at start."""
    monkeypatch.setattr(lq, "LOADED_IDENTITY", "old")
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "other", None, spawn=lambda _c: None)

    class ExecCalledError(Exception):
        pass

    execs = []

    def reexec(argv):
        execs.append(argv)
        raise ExecCalledError

    with pytest.raises(ExecCalledError):
        lq.drain(common, runs.batch, runs.then, identity=CodeAfter(runs, 1), reexec=reexec)
    assert execs == [lq.drainer_argv(common)]
    assert execs[0][1:] == ["-m", "rediacc_ci.dev.land_queue", "--drain", str(common)]
    assert runs.calls == [["a-1"]], "the restart came between entries, before entry 2's batch"
    assert lq.fold(common)[1]["state"] == "done"
    assert lq.fold(common)[2]["state"] == "pending", "entry 2 waits on disk for the new image"
    text = (common / "rediacc-land-queue" / "drainer.log").read_text()
    assert "drainer: code changed since start, restarting" in text
    assert not lq._drainer_alive(common), "the drainer lock is free once the exec leaves the drain"


def test_control_unchanged_code_never_reexecutes(common, monkeypatch):
    monkeypatch.setattr(lq, "LOADED_IDENTITY", "old")
    runs = FakeRuns()
    for i in range(3):
        lq.enqueue(common, ["x-%d" % i], "s%d" % i, None, spawn=lambda _c: None)

    def reexec(argv):
        raise AssertionError("no restart without a code change: %s" % argv)

    assert lq.drain(common, runs.batch, runs.then, identity=lambda: "old", reexec=reexec) == 0
    assert runs.calls == [["x-0"], ["x-1"], ["x-2"]]
    # Each batch writes its push step line (item #5fdb441a), so the log exists; it names no restart.
    text = (common / "rediacc-land-queue" / "drainer.log").read_text()
    assert "drainer: code changed" not in text
    assert "restarting" not in text


def test_a_raising_exec_is_named_and_the_drain_goes_on(common, monkeypatch):
    monkeypatch.setattr(lq, "LOADED_IDENTITY", "old")
    runs = FakeRuns()
    for i in range(3):
        lq.enqueue(common, ["x-%d" % i], "s%d" % i, None, spawn=lambda _c: None)
    execs = []

    def reexec(argv):
        execs.append(argv)
        raise OSError(8, "ExecCalledError format error")

    assert lq.drain(common, runs.batch, runs.then, identity=CodeAfter(runs, 1), reexec=reexec) == 0
    assert runs.calls == [["x-0"], ["x-1"], ["x-2"]], "every entry still drained"
    assert len(execs) == 1, "a failed restart is retried only when the code changes again"
    text = (common / "rediacc-land-queue" / "drainer.log").read_text()
    assert "the restart failed (OSError: [Errno 8] ExecCalledError format error)" in text
    assert "keeps draining" in text


def test_a_drainer_log_that_cannot_be_written_never_stops_the_drain(common, monkeypatch):
    """Review c8fd0aa7.2: a failed restart whose log line cannot be written still drains every entry."""
    monkeypatch.setattr(lq, "LOADED_IDENTITY", "old")
    monkeypatch.setattr(lq, "DRAINER_LOG", "no-such-dir/drainer.log")
    runs = FakeRuns()
    for i in range(2):
        lq.enqueue(common, ["x-%d" % i], "s%d" % i, None, spawn=lambda _c: None)

    def reexec(_argv):
        raise OSError(8, "exec format error")

    assert lq.drain(common, runs.batch, runs.then, identity=CodeAfter(runs, 1), reexec=reexec) == 0
    assert runs.calls == [["x-0"], ["x-1"]], "every entry still drained"


def test_an_unreadable_code_file_is_named_and_waits_for_the_next_entry(common, monkeypatch):
    """Review c8fd0aa7.4: the identity read failing names it and never restarts."""
    monkeypatch.setattr(lq, "LOADED_IDENTITY", "old")
    runs = FakeRuns()
    for i in range(2):
        lq.enqueue(common, ["x-%d" % i], "s%d" % i, None, spawn=lambda _c: None)

    def identity():
        raise OSError(13, "Permission denied")

    def reexec(argv):
        raise AssertionError("no restart on an unreadable code file: %s" % argv)

    assert lq.drain(common, runs.batch, runs.then, identity=identity, reexec=reexec) == 0
    assert runs.calls == [["x-0"], ["x-1"]]
    text = (common / "rediacc-land-queue" / "drainer.log").read_text()
    assert "cannot read its own code (" in text, text


def test_the_drainer_lock_descriptor_is_closed_across_the_exec(common, monkeypatch):
    """Review c8fd0aa7.1: at the exec every descriptor on the drainer lock is non-inheritable, so the new image never holds it."""
    monkeypatch.setattr(lq, "LOADED_IDENTITY", "old")
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "other", None, spawn=lambda _c: None)
    lock = str(common / lq.DRAINER_LOCK)
    seen = []

    class ExecCalledError(Exception):
        pass

    def reexec(_argv):
        for fd_link in pathlib.Path("/proc/self/fd").iterdir():
            with contextlib.suppress(OSError):
                if os.readlink(fd_link) == lock:
                    seen.append(os.get_inheritable(int(fd_link.name)))
        raise ExecCalledError

    with pytest.raises(ExecCalledError):
        lq.drain(common, runs.batch, runs.then, identity=CodeAfter(runs, 1), reexec=reexec)
    assert seen, "the drainer lock is held at the exec"
    assert not any(seen), "an inheritable descriptor would carry the lock into the new image"


def test_the_restart_waits_for_a_running_then_step(common, monkeypatch):
    """An exec ends every thread: a then-step worker would lose its kind's lock and never close its entry."""
    monkeypatch.setattr(lq, "LOADED_IDENTITY", "old")
    then = SlowThen()
    execs = []

    class ExecCalledError(Exception):
        pass

    def reexec(argv):
        execs.append(argv)
        raise ExecCalledError

    class Batches(FakeRuns):
        def batch(self, entry, log_path):
            if len(self.calls) == 1:
                assert execs == [], "no restart while entry 1's then-step runs"
                then.gate.set()
                for t in threading.enumerate():
                    if getattr(t, "_target", None) is lq._then_worker:
                        t.join(10)
            return super().batch(entry, log_path)

    runs = Batches()
    lq.enqueue(common, ["a-1"], "me", "proof-cycle", spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "other", None, spawn=lambda _c: None)
    lq.enqueue(common, ["c-1"], "third", None, spawn=lambda _c: None)
    with pytest.raises(ExecCalledError):
        lq.drain(common, runs.batch, then, identity=CodeAfter(runs, 1), reexec=reexec)
    assert runs.calls == [["a-1"], ["b-1"]]
    assert execs == [lq.drainer_argv(common)], "the restart came once the then-step ended"
    assert lq.fold(common)[1]["state"] == "done", "the then-step closed its entry before the exec"
    assert lq.fold(common)[3]["state"] == "pending"
    text = (common / "rediacc-land-queue" / "drainer.log").read_text()
    assert text.count("the restart waits for 1 running then-step(s)") == 1


def test_a_deferred_line_with_no_reason_never_takes_the_next_line_as_its_reason():
    text = "deferred: lease a-1\nstep picks b-2 rc=0\n"
    landed, deferred = lq.batch_outcome(text, ["a-1", "b-2"], 1)
    assert deferred == {"a-1": ""}, deferred
    assert landed == ["b-2"]


def test_control_a_deferred_line_with_a_reason_keeps_it():
    _, deferred = lq.batch_outcome("deferred: lease a-1: conflict in x.py\n", ["a-1"], 1)
    assert deferred == {"a-1": "conflict in x.py"}


def _outcome_events(common):
    return [(e["event"], e["id"], e.get("why", "")) for e in lq._events(common) if "id" in e]


def test_an_unreadable_log_after_a_green_batch_lands_every_lease(common):
    path = common / "missing-dir-log.log"  # absent: read_text raises, the append creates it
    lq._record_outcome(common, 1, ["a-1", "b-2"], 0, path)
    assert _outcome_events(common) == [("landed", "a-1", ""), ("landed", "b-2", "")]
    assert "could not be read" in path.read_text(encoding="utf-8")


def test_control_an_unreadable_log_after_a_red_batch_defers_with_its_own_rc(common):
    lq._record_outcome(common, 1, ["a-1"], 3, common / "absent.log")
    [(kind, lease_id, why)] = _outcome_events(common)
    assert (kind, lease_id) == ("deferred", "a-1")
    assert "exited 3" in why, why


@pytest.fixture(autouse=True)
def _no_git_identity_of_the_machine(tmp_path_factory, monkeypatch):
    """A GitHub runner has no git identity, so a step that needs one and does not name it fails here too, on every machine."""
    home = tmp_path_factory.mktemp("home")
    (home / ".gitconfig").write_text("[user]\n\tuseConfigOnly = true\n", encoding="utf-8")
    monkeypatch.setenv("HOME", str(home))
    monkeypatch.setenv("XDG_CONFIG_HOME", str(home / ".config"))
    for name in ("AUTHOR_NAME", "AUTHOR_EMAIL", "COMMITTER_NAME", "COMMITTER_EMAIL"):
        monkeypatch.delenv("GIT_" + name, raising=False)
    monkeypatch.delenv("EMAIL", raising=False)


def _git(cwd, *args):
    return subprocess.run(
        ["git", "-C", str(cwd), *args], check=True, capture_output=True, text=True
    ).stdout.strip()


def _lease_tree(tmp_path, message):
    tree = tmp_path / "tree"
    tree.mkdir()
    _git(tree, "init", "-q")
    _git(
        tree,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        "base",
    )
    base = _git(tree, "rev-parse", "HEAD")
    _git(
        tree,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        message,
    )
    return tree, base


def _write_record(common, lease_id, record):
    (common / lq.RECORD_DIR).mkdir(exist_ok=True)
    (common / lq.RECORD_DIR / ("%s.json" % lease_id)).write_text(
        json.dumps(record), encoding="utf-8"
    )


def test_the_default_reader_finds_a_land_repair_trailer_in_the_lease_log(common, tmp_path):
    tree, base = _lease_tree(tmp_path, "fix: x\n\nLand-Repair: pkg:packages/www\n")
    _write_record(common, "a-1", {"path": str(tree), "base": {".": base}})
    assert lq.lease_repair_trailers(common, ["a-1"]) == {"pkg:packages/www"}


def test_control_the_default_reader_finds_nothing_in_a_lease_with_no_trailer(common, tmp_path):
    tree, base = _lease_tree(tmp_path, "fix: x\n")
    _write_record(common, "a-1", {"path": str(tree), "base": {".": base}})
    assert lq.lease_repair_trailers(common, ["a-1"]) == set()


def test_an_unreadable_lease_log_refuses_the_enqueue_by_name_and_queues_nothing(
    common, tmp_path, capsys
):
    tree, _ = _lease_tree(tmp_path, "fix: x\n")
    _write_record(common, "a-1", {"path": str(tree), "base": {".": "0" * 40}})
    assert lq.cmd_queue(["--queue", "a-1"], "me", common, spawn=no_spawn) == 1
    err = capsys.readouterr().err
    assert "refused:" in err, err
    assert "Land-Repair: trailers of a-1 cannot be read" in err, err
    assert lq.fold(common) == {}, "nothing is queued"


def test_a_lease_record_with_a_bad_path_is_named_as_a_bad_path_not_a_bad_base(common):
    _write_record(common, "a-1", {"path": 7, "base": {".": "abc"}})
    with pytest.raises(RuntimeError, match="no readable path"):
        lq.lease_repair_trailers(common, ["a-1"])
    _write_record(common, "a-1", {"path": "/x", "base": 7})
    with pytest.raises(RuntimeError, match="no readable base"):
        lq.lease_repair_trailers(common, ["a-1"])


# ---------------------------------------------------------------- the shared-files warning at enqueue (operator ruling #8c525042 item 4)


def _commit(cwd, message, **files):
    for name, text in files.items():
        (cwd / name).write_text(text, encoding="utf-8")
    _git(cwd, "add", "-A")
    _git(cwd, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", message)
    return _git(cwd, "rev-parse", "HEAD")


def _main_and_lease(tmp_path, lease_files):
    """A main checkout whose branch landed a commit touching a.txt and c.txt since `base`, and a lease cut at `base` whose commit touches `lease_files`."""
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "1121-1")
    base = _commit(main, "base", **{"a.txt": "a\n", "b.txt": "b\n", "c.txt": "c\n"})
    leased = tmp_path / "lease"
    subprocess.run(["git", "clone", "-q", str(main), str(leased)], check=True)
    _commit(leased, "lease work", **dict.fromkeys(lease_files, "lease\n"))
    _commit(main, "landed", **{"a.txt": "landed\n", "c.txt": "landed\n"})
    return main, leased, base


def test_a_lease_sharing_paths_with_landed_commits_is_warned_at_enqueue(
    common, tmp_path, monkeypatch, capsys
):
    main, leased, base = _main_and_lease(tmp_path, ["a.txt", "b.txt"])
    _write_record(common, "L-1", {"path": str(leased), "base": {".": base}})
    assert lq.shared_path_warnings(common, ["L-1"], main) == [
        "warn: lease L-1 shares 1 path(s) with commits landed since its base: a.txt"
    ]
    monkeypatch.setattr(lq.paths, "repo_root", lambda: main)
    lq.enqueue(common, ["L-1"], "me", None, spawn=lambda _c: None)
    assert (
        "warn: lease L-1 shares 1 path(s) with commits landed since its base: a.txt"
        in capsys.readouterr().err
    )
    assert lq.fold(common)[1]["ids"] == ["L-1"], "the warning never refuses"


def test_control_a_lease_sharing_no_path_prints_nothing(common, tmp_path):
    main, leased, base = _main_and_lease(tmp_path, ["b.txt"])
    _write_record(common, "L-1", {"path": str(leased), "base": {".": base}})
    assert lq.shared_path_warnings(common, ["L-1"], main) == []


def test_a_lease_renaming_a_landed_path_away_is_warned_by_the_old_name(common, tmp_path):
    main, leased, base = _main_and_lease(tmp_path, ["b.txt"])
    _git(leased, "mv", "a.txt", "moved.txt")
    _commit(leased, "rename a.txt")
    _write_record(common, "L-1", {"path": str(leased), "base": {".": base}})
    assert lq.shared_path_warnings(common, ["L-1"], main) == [
        "warn: lease L-1 shares 1 path(s) with commits landed since its base: a.txt"
    ]


def test_a_path_a_landed_merge_changes_itself_is_warned(common, tmp_path):
    """A merge commit's own change (here b.txt, edited while the merge was open) is in no side commit, so only `--diff-merges=first-parent` names it."""
    main, leased, base = _main_and_lease(tmp_path, ["b.txt"])
    _git(main, "checkout", "-q", "-b", "side", base)
    _commit(main, "side edit", **{"x.txt": "side\n"})
    _git(main, "checkout", "-q", "1121-1")
    # git asks for an identity before any true merge, `--no-commit` included.
    _git(
        main,
        *("-c", "user.name=t", "-c", "user.email=t@t"),
        *("merge", "-q", "--no-ff", "--no-commit", "side"),
    )
    _commit(main, "merge side", **{"b.txt": "merged\n"})
    _write_record(common, "L-1", {"path": str(leased), "base": {".": base}})
    assert lq.shared_path_warnings(common, ["L-1"], main) == [
        "warn: lease L-1 shares 1 path(s) with commits landed since its base: b.txt"
    ]


def test_an_unreadable_lease_is_a_warning_and_never_a_refusal(
    common, tmp_path, monkeypatch, capsys
):
    main, leased, _base = _main_and_lease(tmp_path, ["a.txt"])
    _write_record(common, "L-1", {"path": str(leased), "base": {".": "0" * 40}})
    [line] = lq.shared_path_warnings(common, ["L-1"], main)
    assert line.startswith(
        "warn: lease L-1: the paths it shares with commits landed since its base cannot be read:"
    ), line
    # Through the enqueue: the trailer reader (which refuses an unreadable log on its own) is stubbed, so only the warning reads the record.
    monkeypatch.setattr(lq.paths, "repo_root", lambda: main)
    n = lq.enqueue(
        common, ["L-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: set()
    )
    assert lq.fold(common)[n]["ids"] == ["L-1"], "the warning never refuses"
    assert "cannot be read" in capsys.readouterr().err


# ---------------------------------------------------------------- a hand-resolved lease needs fresh reviews (operator ruling #8c525042 item 3)


def _resolved(common, lease_id, *news):
    folder = common / lq.RESOLVED_DIR
    folder.mkdir(exist_ok=True)
    doc = {
        "lease": lease_id,
        "at": "2026-12-06T10:00:00Z",
        "changed": [{"old": "1" * 40, "new": n} for n in news],
    }
    (folder / ("%s.json" % lease_id)).write_text(json.dumps(doc), encoding="utf-8")


def test_a_hand_resolved_lease_without_reviews_is_refused_by_sha(common, tmp_path, monkeypatch):
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "1121-1")
    monkeypatch.setattr(lq.paths, "repo_root", lambda: main)
    _resolved(common, "L-1", "a" * 40, "b" * 40)
    reviews = main / "agent" / "reviews" / "1121-1"
    reviews.mkdir(parents=True)
    (reviews / ("%s.md" % ("a" * 40))).write_text("Patch-Id: x\n", encoding="utf-8")
    with pytest.raises(lq.QueueRefusedError) as refused:
        lq.enqueue(common, ["L-1"], "me", None, spawn=no_spawn)
    text = str(refused.value)
    assert "L-1 %s" % ("b" * 12) in text, text
    assert "--review-run me %s" % ("b" * 40) in text, text
    assert "a" * 12 not in text, "a reviewed sha is not named: %s" % text
    assert lq.fold(common) == {}, "nothing is queued"


def test_a_hand_resolved_lease_whose_new_commits_are_reviewed_is_admitted(
    common, tmp_path, monkeypatch
):
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "1121-1")
    monkeypatch.setattr(lq.paths, "repo_root", lambda: main)
    _resolved(common, "L-1", "a" * 40)
    reviews = main / "agent" / "reviews" / "1121-1"
    reviews.mkdir(parents=True)
    (reviews / ("%s.md" % ("a" * 40))).write_text("Patch-Id: x\n", encoding="utf-8")
    assert lq.reviewed_shas(main, ["a" * 40, "c" * 40]) == {"a" * 40}
    assert lq.enqueue(common, ["L-1"], "me", None, spawn=lambda _c: None) == 1


def test_control_a_lease_with_no_resolution_record_never_reads_reviews(common):
    def reviewed(_root, _shas):
        raise AssertionError("no record, nothing to read")

    assert lq.resolved_review_refusal(common, ["L-1"], "me", "/nowhere", reviewed=reviewed) == ""
    assert lq.enqueue(common, ["L-1"], "me", None, spawn=lambda _c: None) == 1


def test_a_mis_shaped_resolution_record_refuses_rather_than_reads_as_absent(common):
    (common / lq.RESOLVED_DIR).mkdir()
    (common / lq.RESOLVED_DIR / "L-1.json").write_text(
        '{"changed": [{"old": "x"}]}', encoding="utf-8"
    )
    with pytest.raises(lq.QueueRefusedError, match="reviews cannot be read"):
        lq.enqueue(common, ["L-1"], "me", None, spawn=no_spawn)


def test_a_dropped_commit_row_with_a_null_new_sha_queues(common, tmp_path, monkeypatch):
    """A refresh that drops a commit as empty writes `"new": null` (lease d778be9d-661, 2026-12-06): no review to read, so the lease queues once its other changed commits hold reviews."""
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "1121-1")
    monkeypatch.setattr(lq.paths, "repo_root", lambda: main)
    _resolved(common, "L-1", "a" * 40, None)
    reviews = main / "agent" / "reviews" / "1121-1"
    reviews.mkdir(parents=True)
    (reviews / ("%s.md" % ("a" * 40))).write_text("Patch-Id: x\n", encoding="utf-8")
    assert lq.resolved_shas(common, "L-1") == ["a" * 40]
    assert lq.enqueue(common, ["L-1"], "me", None, spawn=lambda _c: None) == 1


def test_a_record_of_only_dropped_commits_reads_no_review(common):
    _resolved(common, "L-1", None)

    def reviewed(_root, _shas):
        raise AssertionError("a dropped commit has no review to read")

    assert lq.resolved_shas(common, "L-1") == []
    assert lq.resolved_review_refusal(common, ["L-1"], "me", "/nowhere", reviewed=reviewed) == ""


@pytest.mark.parametrize(
    "rows",
    [
        [{"old": "1" * 40, "new": 5}],
        [{"old": "1" * 40, "new": ""}],
        [{"new": None}],
        [{"old": "1" * 40}],
        "not a list",
    ],
)
def test_control_a_malformed_row_still_refuses_beside_the_null_admission(common, rows):
    (common / lq.RESOLVED_DIR).mkdir()
    (common / lq.RESOLVED_DIR / "L-1.json").write_text(
        json.dumps({"changed": rows}), encoding="utf-8"
    )
    with pytest.raises(lq.QueueRefusedError, match="reviews cannot be read"):
        lq.enqueue(common, ["L-1"], "me", None, spawn=no_spawn)


# ---------------------------------------------------------------- a review-record commit never shows a batch a staged index (land queue entry 195)


def _wl_review():
    rc_paths.on_sys_path(rc_paths.hooks_stop_dir(rc_paths.CI_DIR.parent))
    return importlib.import_module("wl_review")


@pytest.fixture
def records_repo(tmp_path, monkeypatch):
    """A checkout with one tracked review record deleted and one new record written, the two paths `--review-commit` would record."""
    repo = tmp_path / "live"
    repo.mkdir()
    _git(repo, "init", "-q", "-b", "1121-1")
    _git(repo, "config", "user.name", "Fixture")
    _git(repo, "config", "user.email", "fixture@example.invalid")
    folder = repo / "agent" / "reviews" / "1121-1"
    folder.mkdir(parents=True)
    old, new = folder / ("%s.md" % ("1" * 40)), folder / ("%s.md" % ("2" * 40))
    old.write_text("old\n", encoding="utf-8")
    _git(repo, "add", "--", str(old))
    _git(repo, "commit", "-q", "-m", "seed")
    old.unlink()
    new.write_text("new\n", encoding="utf-8")
    wl_review = _wl_review()
    monkeypatch.setattr(
        wl_review, "branch_state", lambda _root, _branch, **_kw: {"dir": folder, "reviews": []}
    )
    monkeypatch.setattr(wl_review, "recordable", lambda _st: [new, old])
    return repo, wl_review, old, new


def _index_watch(repo):
    """A `run` for `commit_reviews` that reads the checkout's index after every git call the way a land batch does (`worktree_land_run._dirty_index`)."""
    seen = []

    def run(cmd, **kw):
        done = subprocess.run(cmd, check=kw.pop("check", False), **kw)
        seen.append((cmd[3], worktree_land_run._dirty_index([repo])))
        return done

    return run, seen


def test_a_review_record_commit_never_leaves_the_index_staged_between_its_calls(records_repo):
    repo, wl_review, old, new = records_repo
    run, seen = _index_watch(repo)
    rc, text = wl_review.commit_reviews(str(repo), "1121-1", run=run, advance=None)
    assert rc == 0, text
    assert seen, "commit_reviews ran no git"
    assert all(not dirty for _verb, dirty in seen), seen
    names = _git(repo, "show", "--name-status", "--format=", "HEAD").splitlines()
    want = ["D\t%s" % old.relative_to(repo), "A\t%s" % new.relative_to(repo)]
    assert sorted(names) == sorted(want), names
    assert _git(repo, "status", "--porcelain") == ""


def test_control_a_refused_record_commit_drops_its_intent_to_add_marks(records_repo, tmp_path):
    repo, wl_review, _old, new = records_repo
    hooks = tmp_path / "hooks"
    hooks.mkdir()
    (hooks / "pre-commit").write_text("#!/bin/sh\nexit 1\n", encoding="utf-8")
    (hooks / "pre-commit").chmod(0o755)
    _git(repo, "config", "core.hooksPath", str(hooks))
    run, seen = _index_watch(repo)
    rc, _text = wl_review.commit_reviews(str(repo), "1121-1", run=run, advance=None)
    assert rc != 0
    assert all(not dirty for _verb, dirty in seen), seen
    assert _git(repo, "ls-files", "--", str(new.relative_to(repo))) == "", "no mark is left"
    assert _git(repo, "log", "--format=%s") == "seed"


# ---------------------------------------------------------------- the automatic full check run and push (operator ruling #9f7d2560)


class FakeCiPush:
    """Stand-ins for every external step of the `ci-quick-push` then-step, recording the calls."""

    def __init__(self, ci_rc=0, refusal=None, branch="1121-1", draft=(True, ""), gate=None):
        self.ci_rc, self.refusal, self.branch_name, self.draft = ci_rc, refusal, branch, draft
        self.gate = gate
        self.runs, self.pushes = [], []

    def run_ci(self, job, _path):
        self.runs.append(job["marker"])
        if self.gate is not None:
            assert self.gate.wait(10), "the test never released the run"
        return self.ci_rc

    def head_commit(self, _root):
        return "s" * 40, "t" * 40

    def receipt_refusal(self, _root, tree):
        assert tree == "t" * 40
        return self.refusal

    def branch(self, _root):
        return self.branch_name

    def draft_pr(self, _root, _branch):
        return self.draft

    def push(self, _root, branch, sha, _path):
        assert sha == "s" * 40, "the pushed commit is the one whose tree the receipt covers"
        self.pushes.append(branch)
        return 0


def _green(common, sha, *open_areas):
    doc = {"sha": sha, "known": {}, "open_delta": {"g:%s" % a: a for a in open_areas}}
    (common / "rediacc-land-green.json").write_text(json.dumps(doc), encoding="utf-8")


def _marking(markers):
    """A green batch that writes the next marker of `markers` (a sha, or `(sha, open area)`)."""
    it = iter(markers)

    def run(entry, path):
        marker = next(it)
        sha, areas = (marker, ()) if isinstance(marker, str) else (marker[0], marker[1:])
        _green(common_of(path), sha, *areas)
        with open(path, "a", encoding="utf-8") as out:
            out.write("".join("step picks %s rc=0\n" % i for i in entry["ids"]))
        return 0

    return run


def common_of(log_path):
    return pathlib.Path(log_path).parent.parent


def _ci_log(common, n):
    return (common / lq.LOG_DIR / ("ci-quick-push.%d.log" % n)).read_text(encoding="utf-8")


def test_a_green_whole_receipt_on_a_draft_pr_branch_is_pushed(common):
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    ci = FakeCiPush()
    lq.drain(common, _marking(["m1"]), FakeRuns().then, ci_push=ci)
    assert ci.runs == ["m1"]
    assert ci.pushes == ["1121-1"]
    assert "git push origin %s:refs/heads/1121-1 rc=0" % ("s" * 12) in _ci_log(common, 1)


def test_a_red_receipt_pushes_nothing_and_says_why(common):
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    ci = FakeCiPush(refusal="the receipt is red: check:x failed")
    lq.drain(common, _marking(["m1"]), FakeRuns().then, ci_push=ci)
    assert ci.runs == ["m1"]
    assert ci.pushes == []
    assert "check:x failed), so nothing is pushed" in _ci_log(common, 1)


def test_a_red_ci_quick_exit_pushes_nothing(common):
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    ci = FakeCiPush(ci_rc=1)
    lq.drain(common, _marking(["m1"]), FakeRuns().then, ci_push=ci)
    assert ci.pushes == []
    assert "ci:quick exited 1, so nothing is pushed" in _ci_log(common, 1)


@pytest.mark.parametrize(
    ("draft", "branch"),
    [
        ((False, "the open pull request #7 heading 1121-1 is not a draft"), "1121-1"),
        ((False, "no open pull request heads 1121-1"), "1121-1"),
        ((True, ""), "main"),
    ],
)
def test_a_non_draft_or_absent_pr_or_main_pushes_nothing(common, draft, branch):
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    ci = FakeCiPush(draft=draft, branch=branch)
    lq.drain(common, _marking(["m1"]), FakeRuns().then, ci_push=ci)
    assert ci.runs == ["m1"]
    assert ci.pushes == []
    assert "so nothing is pushed" in _ci_log(common, 1)


@pytest.fixture
def pushed_repo(tmp_path):
    """A checkout on 1121-1 with two commits and a bare origin holding neither, no hooks."""
    origin = tmp_path / "origin.git"
    _git(tmp_path, "init", "-q", "--bare", str(origin))
    repo = tmp_path / "repo"
    repo.mkdir()
    _git(repo, "init", "-q", "-b", "1121-1")
    (tmp_path / "no-hooks").mkdir()
    _git(repo, "config", "core.hooksPath", str(tmp_path / "no-hooks"))
    _git(repo, "remote", "add", "origin", str(origin))
    first = _commit(repo, "one", **{"a.txt": "a\n"})
    second = _commit(repo, "two", **{"a.txt": "b\n"})
    return repo, origin, first, second


def test_the_real_push_sends_the_verified_commit_and_not_the_moved_tip(pushed_repo, tmp_path):
    repo, origin, first, second = pushed_repo
    log_file = tmp_path / "push.log"
    assert REAL_CI_PUSH().push(repo, "1121-1", first, log_file) == 0
    assert _git(origin, "rev-parse", "refs/heads/1121-1") == first, (
        "the tip %s is not pushed" % second
    )
    assert "$ git push origin %s:refs/heads/1121-1" % first in log_file.read_text(encoding="utf-8")


def test_the_real_push_logs_the_timeout_line_when_git_outlives_its_bound(
    pushed_repo, tmp_path, monkeypatch
):
    repo, _origin, first, _second = pushed_repo
    hook = tmp_path / "no-hooks" / "pre-push"
    hook.write_text("#!/bin/sh\nexec sleep 9\n", encoding="utf-8")
    hook.chmod(0o755)
    monkeypatch.setattr(lq.git_bounded, "GIT_HOOKED_TIMEOUT_S", 0.5)
    log_file = tmp_path / "push.log"
    assert REAL_CI_PUSH().push(repo, "1121-1", first, log_file) == lq.git_bounded.TIMEOUT_RC
    assert "timed out after 0.5 s" in log_file.read_text(encoding="utf-8")


@pytest.mark.parametrize(
    ("url", "named"),
    [
        ("https://github.com/owner/repo.git", "owner/repo"),
        ("git@github.com:owner/repo.git", "owner/repo"),
        ("ssh://git@github.com/owner/repo", "owner/repo"),
        ("https://user:tok@github.com/owner/repo/", "owner/repo"),
        ("https://example.com/github.com/owner/repo", None),
        ("/srv/mirror/github.com/owner/repo", None),
        ("https://notgithub.com/owner/repo", None),
    ],
)
def test_origin_repo_anchors_the_github_host(tmp_path, url, named):
    _git(tmp_path, "init", "-q")
    _git(tmp_path, "remote", "add", "origin", url)
    if named is None:
        with pytest.raises(RuntimeError, match="cannot name the GitHub repository"):
            lq.origin_repo(tmp_path)
    else:
        assert lq.origin_repo(tmp_path) == named


def test_the_real_head_commit_reads_the_tree_of_that_commit(pushed_repo, tmp_path):
    repo, _origin, _first, second = pushed_repo
    assert REAL_CI_PUSH().head_commit(repo) == (second, _git(repo, "rev-parse", "HEAD^{tree}"))
    empty = tmp_path / "empty"
    empty.mkdir()
    _git(empty, "init", "-q")
    with pytest.raises(RuntimeError, match="git rev-parse HEAD failed"):
        REAL_CI_PUSH().head_commit(empty)


def _fake_gh(tmp_path, monkeypatch, body):
    folder = tmp_path / "bin"
    folder.mkdir()
    gh = folder / "gh"
    gh.write_text("#!/bin/sh\n" + body, encoding="utf-8")
    gh.chmod(0o755)
    monkeypatch.setenv("PATH", "%s%s%s" % (folder, os.pathsep, os.environ.get("PATH", "")))


@pytest.mark.parametrize(
    ("body", "want"),
    [
        ("echo boom >&2\nexit 4\n", (False, "gh pr list exited 4: boom")),
        ("echo 'not json'\n", (False, "gh pr list printed no JSON")),
        ('echo \'[{"number": 7, "isDraft": true}]\'\n', (True, "")),
        ('echo \'[{"number": 7, "isDraft": false}]\'\n', (False, "the open pull request #7")),
    ],
)
def test_the_real_draft_pr_step_reads_gh(tmp_path, monkeypatch, body, want):
    """Review c335c90b.5: the real `gh pr list` step, through a stand-in `gh` on PATH that records its arguments."""
    _fake_gh(tmp_path, monkeypatch, 'echo "$@" > "%s"\n%s' % (tmp_path / "argv", body))
    repo = tmp_path / "repo"
    repo.mkdir()
    _git(repo, "init", "-q")
    _git(repo, "remote", "add", "origin", "git@github.com:owner/name.git")
    ok, why = REAL_CI_PUSH().draft_pr(repo, "1121-1")
    assert ok is want[0], why
    assert why.startswith(want[1]), why
    argv = (tmp_path / "argv").read_text(encoding="utf-8")
    assert "pr list --head 1121-1 --state open" in argv, argv
    assert "--repo owner/name" in argv, argv


def test_the_real_draft_pr_step_refuses_an_origin_that_is_no_github_repository(tmp_path):
    repo = tmp_path / "repo"
    repo.mkdir()
    _git(repo, "init", "-q")
    _git(repo, "remote", "add", "origin", "/srv/elsewhere.git")
    ok, why = REAL_CI_PUSH().draft_pr(repo, "1121-1")
    assert ok is False
    assert why.startswith("cannot name the GitHub repository of origin"), why


def test_the_draft_verdict_reads_gh_output():
    assert lq.draft_verdict([{"number": 7, "isDraft": True}], "b") == (True, "")
    assert lq.draft_verdict([{"number": 7, "isDraft": False}], "b")[0] is False
    assert lq.draft_verdict([], "b") == (False, "no open pull request heads b")
    assert lq.draft_verdict([{"isDraft": True}, {"isDraft": True}], "b")[0] is False


def test_control_an_open_area_or_a_marker_with_no_sha_starts_no_run(common):
    for n, marker in enumerate([("m1", "pkg:x"), ""], 1):
        lq.enqueue(common, ["a-%d" % n], "me", None, spawn=lambda _c: None)
        ci = FakeCiPush()
        lq.drain(common, _marking([marker]), FakeRuns().then, ci_push=ci)
        assert ci.runs == []


def test_a_marker_already_run_is_not_run_again(common):
    ci = FakeCiPush()
    for lease_id in ("a-1", "a-2"):
        lq.enqueue(common, [lease_id], "me", None, spawn=lambda _c: None)
        lq.drain(common, _marking(["m1"]), FakeRuns().then, ci_push=ci)
    assert ci.runs == ["m1"]


def test_a_newer_green_marker_supersedes_a_pending_run_and_runs_never_overlap(common):
    gate = threading.Event()
    ci = FakeCiPush(gate=gate)
    for n, me in enumerate(("one", "two", "three"), 1):
        lq.enqueue(common, ["a-%d" % n], me, None, spawn=lambda _c: None)
    marking = _marking(["m1", "m2", "m3"])

    def batch(entry, path):
        # Batch 2 waits for m1's run to start, so m1 is never superseded before its worker took it.
        if entry["ids"] != ["a-1"]:
            for _ in range(200):
                if ci.runs:
                    break
                threading.Event().wait(0.05)
        return marking(entry, path)

    drainer = threading.Thread(
        target=lq.drain, args=(common, batch, FakeRuns().then), kwargs={"ci_push": ci}
    )
    drainer.start()
    pending = common / lq.LOG_DIR / "ci-quick-push.then-pending.json"
    for _ in range(200):
        if pending.exists() and json.loads(pending.read_text())["marker"] == "m3":
            break
        threading.Event().wait(0.05)
    else:
        raise AssertionError("the third marker never reached the pending slot")
    gate.set()
    drainer.join(10)
    assert not drainer.is_alive()
    assert ci.runs == ["m1", "m3"], "m2 was superseded before it started"
    drainer_log = (common / lq.LOG_DIR / lq.DRAINER_LOG).read_text(encoding="utf-8")
    assert "pending run for marker m2 (entry 2) is superseded by marker m3 (entry 3)" in drainer_log


# ---- an empty lease is not queued (item #91a8733a)


def _run_git(cwd, *args):
    subprocess.run(
        ["git", "-C", str(cwd), "-c", "user.name=t", "-c", "user.email=t@t", *args],
        check=True,
        capture_output=True,
    )


@pytest.fixture
def live_with_lease(common, tmp_path):
    """A live repo, a detached lease tree at its tip with a record."""
    live = tmp_path / "live"
    live.mkdir()
    _run_git(live, "init", "-q")
    (live / "f").write_text("x")
    _run_git(live, "add", "f")
    _run_git(live, "commit", "-q", "-m", "base")
    tree = tmp_path / "lease"
    _run_git(live, "worktree", "add", "-q", "--detach", str(tree))
    base = subprocess.run(
        ["git", "-C", str(live), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    record = common / lq.RECORD_DIR
    record.mkdir()
    (record / "x-1.json").write_text(json.dumps({"path": str(tree), "base": {".": base}}))
    return tree


@pytest.mark.usefixtures("live_with_lease")
def test_an_empty_lease_is_refused_and_no_entry_is_written(common):
    with pytest.raises(lq.QueueRefusedError, match=r"x-1.*commit in the lease first"):
        lq.enqueue(common, ["x-1"], "me", None, spawn=no_spawn)
    assert lq.fold(common) == {}


def test_control_a_lease_with_one_commit_still_queues(common, live_with_lease):
    (live_with_lease / "g").write_text("y")
    _run_git(live_with_lease, "add", "g")
    _run_git(live_with_lease, "commit", "-q", "-m", "work")
    n = lq.enqueue(common, ["x-1"], "me", None, spawn=lambda _c: None)
    assert lq.fold(common)[n]["ids"] == ["x-1"]


def _dirt_batch(why):
    def batch(_entry, path):
        with open(path, "a", encoding="utf-8") as out:
            out.write("deferred: lease a-1: %s\n" % why)
        return 1

    return batch


def test_290_a_lease_deferred_on_dirty_paths_is_queued_again_once_they_are_clean(
    common, tmp_path, monkeypatch
):
    root = tmp_path / "co"
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: root)
    (common / "rediacc-worktrees").mkdir()
    (common / "rediacc-worktrees" / "a-1.json").write_text("{}")
    why = "the checkout holds uncommitted work its landing would meet (plans/x.md); nothing of it was picked"
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, _dirt_batch(why), FakeRuns().then)
    assert "uncommitted paths are clean" in lq.fold(common)[2]["requeued"]


def test_290_control_a_lease_whose_dirty_path_is_still_dirty_stays_listed(
    common, tmp_path, monkeypatch
):
    root = tmp_path / "co"
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: root)
    (root / "plans").mkdir()
    (root / "plans" / "x.md").write_text("half an edit\n")
    (common / "rediacc-worktrees").mkdir()
    (common / "rediacc-worktrees" / "a-1.json").write_text("{}")
    why = "the checkout holds uncommitted work its landing would meet (plans/x.md); nothing of it was picked"
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, _dirt_batch(why), FakeRuns().then)
    assert list(lq.fold(common)) == [1]
    assert set(lq.deferred_leases(common)) == {"a-1"}


def _prepick_setup(common, tmp_path, monkeypatch, ids=("a-1", "b-1")):
    root = tmp_path / "co"
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: root)
    (common / "rediacc-worktrees").mkdir()
    for lease_id in ids:
        (common / "rediacc-worktrees" / ("%s.json" % lease_id)).write_text("{}")
    return root


def _refusing_then_landing(calls, refusal):
    def batch(entry, path):
        calls.append(list(entry["ids"]))
        with open(path, "a", encoding="utf-8") as out:
            if entry["ids"] == ["a-1"] and len(calls) == 1:
                out.write(refusal + "\n")
                return 1
            out.writelines("step picks %s rc=0\n" % lease_id for lease_id in entry["ids"])
        return 0

    return batch


def _stage(root, name="x.txt"):
    (root / name).write_text("x\n")
    subprocess.run(["git", "-C", str(root), "add", name], check=True)


def _unstage(root, name="x.txt"):
    subprocess.run(["git", "-C", str(root), "rm", "-q", "--cached", name], check=True)


def test_28de83df_a_lease_deferred_on_a_prepick_refusal_is_queued_again_once_the_stage_clears(
    common, tmp_path, monkeypatch
):
    """Worklist a43284ad: the requeue no longer waits for a later batch; the drainer queues the lease again by itself once the stage is gone."""
    root = _prepick_setup(common, tmp_path, monkeypatch)
    calls: list[Any] = []
    batch = _refusing_then_landing(calls, "refused: staged changes in %s" % root)
    _stage(root)
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    assert set(lq.deferred_leases(common)) == {"a-1"}
    assert lq.deferred_leases(common)["a-1"]["prepick"] is True
    _unstage(root)
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    assert calls == [["a-1"], ["a-1"]], calls
    assert lq.STAGE_REQUEUED in lq.fold(common)[2]["requeued"]
    assert lq.deferred_leases(common) == {}
    drainer_log = (common / "rediacc-land-queue" / "drainer.log").read_text()
    assert "pre-pick requeue: entry 2 queues a-1 again" in drainer_log


def test_a43284ad_a_lingering_drainer_requeues_the_lease_when_the_stage_clears(
    common, tmp_path, monkeypatch
):
    """With no later entry at all, the drainer stays up on the staged index and lands the lease once the stage is committed or cleared."""
    root = _prepick_setup(common, tmp_path, monkeypatch)
    calls: list[Any] = []
    batch = _refusing_then_landing(calls, "refused: staged changes in %s" % root)
    _stage(root)
    polls = []

    def sleep(_s):
        polls.append(_s)
        if len(polls) == 2:
            _unstage(root)

    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then, sleep=sleep, stage_linger=3600)
    assert polls == [lq.STAGE_POLL_S, lq.STAGE_POLL_S]
    assert calls == [["a-1"], ["a-1"]], calls
    assert lq.deferred_leases(common) == {}
    drainer_log = (common / "rediacc-land-queue" / "drainer.log").read_text()
    assert "a lease waits on staged changes; the drainer polls" in drainer_log


def test_a43284ad_control_the_drainer_leaves_after_the_linger_with_the_lease_listed(
    common, tmp_path, monkeypatch
):
    root = _prepick_setup(common, tmp_path, monkeypatch)
    calls: list[Any] = []
    batch = _refusing_then_landing(calls, "refused: staged changes in %s" % root)
    _stage(root)
    clock = iter(range(0, 10_000, 100))
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(
        common,
        batch,
        FakeRuns().then,
        sleep=lambda _s: None,
        clock=lambda: next(clock),
        stage_linger=250,
    )
    assert calls == [["a-1"]]
    assert set(lq.deferred_leases(common)) == {"a-1"}
    drainer_log = (common / "rediacc-land-queue" / "drainer.log").read_text()
    assert "still staged after 250s; the drainer leaves" in drainer_log


def test_28de83df_control_a_content_deferred_lease_is_not_queued_again(
    common, tmp_path, monkeypatch
):
    _prepick_setup(common, tmp_path, monkeypatch)
    calls = []

    def batch(entry, path):
        calls.append(list(entry["ids"]))
        with open(path, "a", encoding="utf-8") as out:
            if entry["ids"] == ["a-1"]:
                out.write("deferred: lease a-1 is held for #ab12cd34: metering waits\n")
                return 1
            out.write("step picks b-1 rc=0\n")
        return 0

    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    lq.enqueue(common, ["b-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    assert calls == [["a-1"], ["b-1"]]
    assert set(lq.deferred_leases(common)) == {"a-1"}


def test_28de83df_control_a_lease_named_refusal_is_not_queued_again(common, tmp_path, monkeypatch):
    _prepick_setup(common, tmp_path, monkeypatch)
    calls: list[Any] = []
    batch = _refusing_then_landing(calls, "refused: lease a-1 is held; nothing was picked")
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    lq.enqueue(common, ["b-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    assert calls == [["a-1"], ["b-1"]]
    assert lq.deferred_leases(common)["a-1"]["prepick"] is False


def test_28de83df_control_a_checkout_with_staged_changes_keeps_the_lease_listed_and_says_why(
    common, tmp_path, monkeypatch
):
    root = _prepick_setup(common, tmp_path, monkeypatch)
    calls: list[Any] = []
    batch = _refusing_then_landing(calls, "refused: staged changes in %s" % root)
    _stage(root)
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    lq.enqueue(common, ["b-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    assert calls == [["a-1"], ["b-1"]]
    assert set(lq.deferred_leases(common)) == {"a-1"}
    drainer_log = (common / "rediacc-land-queue" / "drainer.log").read_text()
    assert "pre-pick requeue of a-1 waits: staged changes in" in drainer_log


def test_28de83df_a_staged_deferral_is_queued_again_at_most_the_cap_in_a_row(
    common, tmp_path, monkeypatch
):
    """A batch that keeps refusing on a stage while every index reads clean is a defect: the lease is queued again STAGE_REQUEUE_CAP times, then stays listed."""
    _prepick_setup(common, tmp_path, monkeypatch)
    calls = []

    def batch(entry, path):
        calls.append(list(entry["ids"]))
        with open(path, "a", encoding="utf-8") as out:
            if "a-1" in entry["ids"]:
                out.write("refused: staged changes in /co\n")
                return 1
            out.write("step picks b-1 rc=0\n")
        return 0

    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    lq.enqueue(common, ["b-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    assert calls == [["a-1"]] * (1 + lq.STAGE_REQUEUE_CAP) + [["b-1"]], calls
    assert set(lq.deferred_leases(common)) == {"a-1"}


def test_a43284ad_a_stage_that_returns_hours_later_does_not_spend_the_loop_cap(
    common, tmp_path, monkeypatch
):
    """The 2026-12-12 stop: one staged file refused batch after batch for half an hour and the leases fell out of the queue. Requeues spaced beyond STAGE_LOOP_WINDOW_S are separate stage episodes, so the lease keeps being queued again; the sibling test above is the control that a tight loop still stops at the cap."""
    _prepick_setup(common, tmp_path, monkeypatch)
    clock = {"t": 1_800_000_000}

    def now():
        clock["t"] += 3 * lq.STAGE_LOOP_WINDOW_S
        return datetime.datetime.fromtimestamp(clock["t"], datetime.UTC).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        )

    monkeypatch.setattr(lq, "_now", now)
    calls = []

    def batch(entry, path):
        calls.append(list(entry["ids"]))
        with open(path, "a", encoding="utf-8") as out:
            if "a-1" in entry["ids"] and len(calls) <= 2 * lq.STAGE_REQUEUE_CAP:
                out.write("refused: staged changes in /co\n")
                return 1
            out.write("step picks b-1 rc=0\n")
        return 0

    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    lq.enqueue(common, ["b-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    assert calls.count(["a-1"]) > 1 + lq.STAGE_REQUEUE_CAP, calls
    assert lq.deferred_leases(common) == {}


def test_28de83df_a_pick_in_progress_prepick_lease_is_queued_again_at_most_the_cap(
    common, tmp_path, monkeypatch
):
    _prepick_setup(common, tmp_path, monkeypatch)
    calls = []

    def batch(entry, path):
        calls.append(list(entry["ids"]))
        with open(path, "a", encoding="utf-8") as out:
            if "a-1" in entry["ids"]:
                out.write("refused: a pick, merge or rebase is in progress in /co\n")
                return 1
            out.write("step picks b-1 rc=0\n")
        return 0

    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    lq.enqueue(common, ["b-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    lq.enqueue(common, ["c-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    # /co holds no pick, so each refusal is retried at once and waits for no later batch; the cap ends the loop.
    assert calls == [["a-1"]] * (1 + lq.STAGE_REQUEUE_CAP) + [["b-1"], ["c-1"]], calls
    assert set(lq.deferred_leases(common)) == {"a-1"}


REFRESH_2986 = (
    "$ ./run.sh worktree refresh a-1\nrefreshed a-1 onto b5994442 (6 tree(s))\nexit 0\n"
    "$ ./run.sh worktree refresh z-1\n"
    "\u2717 refused: the rebase of . onto b5994442 conflicts in: gate-costs.json; every tree is as it was\n"
    "exit 1\n"
)


def test_b2caff71_a_deferral_never_carries_another_leases_refresh_conflict(
    common, tmp_path, monkeypatch
):
    """Entry 2986: the batch refused on a staged index, and every lease was deferred with lease d778be9d-1713's rebase conflict, so none was retried."""
    root = _prepick_setup(common, tmp_path, monkeypatch)
    calls: list[Any] = []
    batch = _refusing_then_landing(calls, REFRESH_2986 + "refused: staged changes in %s" % root)
    _stage(root)
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    why = lq.deferred_leases(common)["a-1"]["why"]
    assert why.endswith("refused: staged changes in %s" % root), why
    _unstage(root)
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    assert calls == [["a-1"], ["a-1"]], calls
    assert lq.deferred_leases(common) == {}


def test_b2caff71_a_held_land_lock_and_a_finished_pick_are_retried_with_no_later_batch(
    common, tmp_path, monkeypatch
):
    root = _prepick_setup(common, tmp_path, monkeypatch)
    busy = "refused: a pick, merge or rebase is in progress in %s" % root
    held = "refused: another land holds /x/lock (pid 7 batch:q-1) after 7200 s in the queue"
    calls: list[Any] = []
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    landing = _refusing_then_landing(calls, held)
    lock = lq.worktree_land_run.land_lock_path(root)
    lock.write_text("7 batch:q-1\n")
    # While the other land lives, the lease waits and spends no retry; once it is gone, the lease is queued again.
    with monkeypatch.context() as patch:
        patch.setattr(lq.worktree_land_run, "_pid_alive", lambda pid: pid == 7)
        lq.drain(common, landing, FakeRuns().then, stage_linger=0)
    assert calls == [["a-1"]], calls
    lock.unlink()
    lq.drain(common, landing, FakeRuns().then, stage_linger=0)
    assert calls == [["a-1"], ["a-1"]], calls
    assert lq.deferred_leases(common) == {}
    # The control: a pick still in progress holds the lease until it ends.
    (root / ".git" / "sequencer").mkdir()
    calls.clear()
    batch = _refusing_then_landing(calls, busy)
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    assert calls == [["a-1"]], calls
    assert set(lq.deferred_leases(common)) == {"a-1"}
    (root / ".git" / "sequencer").rmdir()
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    assert calls == [["a-1"], ["a-1"]], calls


# ---- item #5fdb441a hole 3: a lease the batch exited before picking, for a batch-wide stop, is queued again once ----


BATCH_STOPS = (
    "",
    "stop: after-picks failed, so no lease of the batch is review-committed or collected; its line above names why",
    "stop: the batch's generate failed; every lease is landed and none is checked or ticked",
)


@pytest.mark.parametrize("stop", BATCH_STOPS)
def test_5fdb441a_a_lease_the_batch_exited_before_picking_is_queued_again_once(
    common, tmp_path, monkeypatch, stop
):
    _prepick_setup(common, tmp_path, monkeypatch)
    calls = []

    def batch(entry, path):
        calls.append(list(entry["ids"]))
        with open(path, "a", encoding="utf-8") as out:
            if "a-1" in entry["ids"]:
                # A merged batch picked another lease, then stopped batch-wide; a-1 has neither a pick nor a deferred line.
                out.write("step picks z-1 rc=0\n")
                if stop:
                    out.write(stop + "\n")
                return 1
            out.write("step picks b-1 rc=0\n")
        return 0

    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    why = lq.deferred_leases(common)["a-1"]["why"]
    assert why.startswith("the batch exited 1 before picking it"), why
    lq.enqueue(common, ["b-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    assert calls == [["a-1"], ["b-1"], ["a-1"]], calls
    requeue = lq.fold(common)[3]
    assert requeue["ids"] == ["a-1"], requeue
    assert requeue["requeued"], requeue
    assert requeue["released"] == {"a-1": lq.BATCH_STOP_CLEAN}, requeue
    drainer_log = (common / "rediacc-land-queue" / "drainer.log").read_text()
    assert "batch-stop requeue: entry 3 queues a-1 again" in drainer_log
    # The control: the requeued batch stops the same way, and a later clean batch leaves a-1 listed.
    assert set(lq.deferred_leases(common)) == {"a-1"}
    lq.enqueue(common, ["c-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    (common / "rediacc-worktrees" / "c-1.json").write_text("{}")
    lq.drain(common, batch, FakeRuns().then)
    assert calls == [["a-1"], ["b-1"], ["a-1"], ["c-1"]], "one requeue, then it stays listed"
    assert set(lq.deferred_leases(common)) == {"a-1"}


def test_5fdb441a_control_a_batch_stop_lease_is_not_queued_again_by_its_own_batch(
    common, tmp_path, monkeypatch
):
    _prepick_setup(common, tmp_path, monkeypatch)
    calls = []

    def batch(entry, path):
        calls.append(list(entry["ids"]))
        with open(path, "a", encoding="utf-8") as out:
            out.write("step picks z-1 rc=0\n%s\n" % BATCH_STOPS[1])
        return 1

    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    assert calls == [["a-1"]]
    assert set(lq.deferred_leases(common)) == {"a-1"}


def test_5fdb441a_control_a_batch_stop_lease_waits_out_a_later_staged_refusal(
    common, tmp_path, monkeypatch
):
    """A batch refused for staged changes before its picks reached none, so the batch-stop lease a-1 is not released by it. The stage still reads staged here (worklist a43284ad: a staged-changes deferral is queued again only once its index reads clean), and the drainer does not linger on it."""
    _prepick_setup(common, tmp_path, monkeypatch)
    monkeypatch.setattr(lq, "stage_state", lambda _root, _dirs: ("staged", "staged changes in /co"))
    calls = []

    def batch(entry, path):
        calls.append(list(entry["ids"]))
        with open(path, "a", encoding="utf-8") as out:
            if entry["ids"] == ["a-1"]:
                out.write("step picks z-1 rc=0\n%s\n" % BATCH_STOPS[2])
                return 1
            out.write("refused: staged changes in /co\n")
        return 1

    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    lq.enqueue(common, ["b-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then, stage_linger=0)
    assert calls == [["a-1"], ["b-1"]], "a batch refused before its picks requeues nothing"
    assert set(lq.deferred_leases(common)) == {"a-1", "b-1"}


# ---- item #5fdb441a hole 7: after each batch the drainer log says whether the full check run started ----


def _drainer_lines(common, needle):
    text = (common / "rediacc-land-queue" / "drainer.log").read_text(encoding="utf-8")
    return [line for line in text.splitlines() if needle in line]


def test_5fdb441a_the_drainer_log_says_the_push_step_started(common):
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq.drain(common, _marking(["m1"]), FakeRuns().then, ci_push=FakeCiPush())
    lines = _drainer_lines(common, "push step after batch 1:")
    assert len(lines) == 1, lines
    assert "started for green marker m1" in lines[0], lines


def test_5fdb441a_the_drainer_log_says_open_areas_kept_the_push_step(common):
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    ci = FakeCiPush()
    lq.drain(common, _marking([("m1", "family:x", "family:y")]), FakeRuns().then, ci_push=ci)
    assert ci.runs == []
    lines = _drainer_lines(common, "push step after batch 1:")
    assert len(lines) == 1, lines
    assert "not started: the green marker holds open area(s) family:x, family:y" in lines[0]


def test_5fdb441a_the_drainer_log_says_an_already_run_marker_kept_the_push_step(common):
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    ci = FakeCiPush()
    lq.drain(common, _marking(["m1"]), FakeRuns().then, ci_push=ci)
    lq.enqueue(common, ["b-1"], "me", None, spawn=lambda _c: None)
    lq.drain(common, _marking(["m1"]), FakeRuns().then, ci_push=ci)
    assert ci.runs == ["m1"]
    lines = _drainer_lines(common, "push step after batch 2:")
    assert len(lines) == 1, lines
    assert "not started: green marker m1 was already run (entry 1)" in lines[0], lines


def test_5fdb441a_the_drainer_log_says_no_marker_kept_the_push_step(common):
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq.drain(common, FakeRuns().batch, FakeRuns().then, ci_push=FakeCiPush())
    lines = _drainer_lines(common, "push step after batch 1:")
    assert len(lines) == 1, lines
    assert "not started: no green marker" in lines[0], lines


# ---- item #4f12b868: `land --queue` typed in a lease enqueues and drains in the main checkout ----


def _main_and_linked_tree(tmp_path):
    """A main checkout and a linked tree of it, the shape of a lease: its `.git` is a file pointing into the main checkout's common dir."""
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "1121-1")
    _commit(main, "base", **{"a.txt": "a\n"})
    leased = tmp_path / "main" / ".claude" / "worktrees" / "L-1"
    _git(main, "worktree", "add", "-q", "--detach", str(leased))
    return main, leased


def test_4f12b868_an_enqueue_from_a_lease_runs_its_batch_in_the_main_checkout(
    tmp_path, monkeypatch
):
    main, leased = _main_and_linked_tree(tmp_path)
    assert (leased / ".git").is_file(), "the fixture tree is a linked tree"
    monkeypatch.setattr(lq.paths, "repo_root", lambda: leased)
    common = lq.common_dir(leased)
    lq.enqueue(common, ["L-1"], "me", None, spawn=lambda _c: None, empty=lambda _c, _i: [])
    assert lq.fold(common)[1]["root"] == str(main.resolve()), lq.fold(common)[1]
    cwds = []

    class Done:
        returncode = 0

    def fake_run(cmd, **kw):
        cwds.append((cmd[:4], kw.get("cwd")))
        return Done()

    monkeypatch.setattr(lq.subprocess, "run", fake_run)
    lq.drain(common, lq.default_batch, lambda _e, _p: 0)
    assert cwds == [(["./run.sh", "worktree", "land", "--batch"], str(main.resolve()))], cwds


def test_4f12b868_control_an_enqueue_from_the_main_checkout_keeps_its_root(tmp_path, monkeypatch):
    main, _leased = _main_and_linked_tree(tmp_path)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: main)
    common = lq.common_dir(main)
    lq.enqueue(common, ["L-1"], "me", None, spawn=lambda _c: None, empty=lambda _c, _i: [])
    assert lq.fold(common)[1]["root"] == str(main), lq.fold(common)[1]


def test_4f12b868_the_drainer_a_lease_starts_runs_the_main_checkouts_code(tmp_path, monkeypatch):
    main, leased = _main_and_linked_tree(tmp_path)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: leased)
    common = lq.common_dir(leased)
    started = []

    class FakePopen:
        def __init__(self, cmd, **kw):
            started.append((cmd, kw))

    monkeypatch.setattr(lq.subprocess, "Popen", FakePopen)
    lq._spawn_drainer(common)
    ((cmd, kw),) = started
    assert cmd == lq.watch_argv(common), (
        "the enqueue starts the drainer under its watchdog: %s" % cmd
    )
    assert kw["cwd"] == str(main.resolve()), kw["cwd"]
    assert kw["env"]["PYTHONPATH"].split(os.pathsep)[0] == str(main.resolve() / ".ci"), kw["env"]


def test_4f12b868_a_common_dir_of_no_main_checkout_is_refused_by_name(tmp_path, monkeypatch):
    leased = tmp_path / "tree"
    leased.mkdir()
    (leased / ".git").write_text("gitdir: /nowhere\n", encoding="utf-8")
    monkeypatch.setattr(lq.paths, "repo_root", lambda: leased)
    common = tmp_path / "bare.git"
    common.mkdir()
    with pytest.raises(lq.QueueRefusedError) as refused:
        lq.enqueue(common, ["L-1"], "me", None, spawn=no_spawn, empty=lambda _c, _i: [])
    assert "no main checkout" in str(refused.value), refused.value
    assert str(common) in str(refused.value), refused.value
    assert lq.fold(common) == {}, "nothing is queued"


def _enqueue_only(common, ids):
    return lq.enqueue(common, ids, "me", None, spawn=lambda _c: None)


def test_refusal_names_a_queued_entry_with_no_log_as_queued(common):
    n = _enqueue_only(common, ["q-1"])
    assert not lq.log_path(common, n).exists()
    with pytest.raises(lq.QueueRefusedError) as exc:
        lq.enqueue(common, ["q-1"], "me", None, spawn=no_spawn)
    assert "already queued in entry 1" in str(exc.value)
    assert "running" not in str(exc.value)


def test_refusal_names_a_started_entry_of_a_gone_drainer_as_orphaned(common):
    n = _enqueue_only(common, ["q-1"])
    lq._append(common, {"event": "start", "n": n})
    with pytest.raises(lq.QueueRefusedError) as exc:
        lq.enqueue(common, ["q-1"], "me", None, spawn=no_spawn)
    text = str(exc.value)
    assert "stale" in text
    assert "drainer that started it is not running" in text
    assert "q-1 is already started in entry 1" in text
    assert "running in entry" not in text


def test_refusal_keeps_running_for_a_live_drainer_with_its_log(common):
    n = _enqueue_only(common, ["q-1"])
    lq._append(common, {"event": "start", "n": n})
    lq._log_dir(common).mkdir(parents=True, exist_ok=True)
    lq.log_path(common, n).write_text("batch started\n", encoding="utf-8")
    with (
        lq._flock(common / lq.DRAINER_LOCK, blocking=False),
        pytest.raises(lq.QueueRefusedError, match=r"q-1 is already running in entry 1") as exc,
    ):
        lq.enqueue(common, ["q-1"], "me", None, spawn=no_spawn)
    assert "stale" not in str(exc.value)


def test_refusal_names_a_started_entry_with_a_live_drainer_and_no_log_as_starting(common):
    """2ca872ac.2: the `starting` suffix had no test."""
    n = _enqueue_only(common, ["q-1"])
    lq._append(common, {"event": "start", "n": n})
    assert not lq.log_path(common, n).exists()
    with (
        lq._flock(common / lq.DRAINER_LOCK, blocking=False),
        pytest.raises(lq.QueueRefusedError, match=r"q-1 is already running in entry 1") as exc,
    ):
        lq.enqueue(common, ["q-1"], "me", None, spawn=no_spawn)
    assert "its log is not written yet" in str(exc.value)
    assert "stale" not in str(exc.value)


def test_status_shows_a_restarting_or_stopped_drainer_plainly(common):
    _enqueue_only(common, ["q-1"])
    lq._log_dir(common).mkdir(parents=True, exist_ok=True)
    drainer_log = lq._log_dir(common) / lq.DRAINER_LOG
    drainer_log.write_text(
        "2026-12-08T08:28:23Z pid 1 drainer: code changed since start, restarting: x\n",
        encoding="utf-8",
    )
    text = "\n".join(lq.status_lines(common))
    assert "drainer: not running" in text
    assert "drainer restarting" in text
    assert "1 pending q-1" in text
    drainer_log.write_text("2026-12-08T08:30:00Z pid 1 drainer: idle\n", encoding="utf-8")
    assert "drainer stopped" in "\n".join(lq.status_lines(common))


def _lease_with_submodule_commit(common, tmp_path, lease_id):
    """A lease tree whose console repo and `private/account` submodule each hold one commit; returns (tree, console sha, submodule sha)."""
    tree = tmp_path / "lease-tree"
    sub = tree / "private" / "account"
    shas = []
    for repo in (tree, sub):  # distinct messages keep the two shas apart
        repo.mkdir(parents=True, exist_ok=True)
        _git(repo, "init", "-q")
        _git(
            repo,
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "commit",
            "-q",
            "--allow-empty",
            "-m",
            repo.name,
        )
        shas.append(_git(repo, "rev-parse", "HEAD"))
    _write_record(common, lease_id, {"path": str(tree), "base": {".": shas[0]}})
    return tree, shas[0], shas[1]


def test_a_submodule_only_review_names_wl_review_with_the_submodule_repo(common, tmp_path):
    tree, _console, sub_sha = _lease_with_submodule_commit(common, tmp_path, "L-1")
    _resolved(common, "L-1", sub_sha)

    def none_reviewed(_root, _shas):
        return set()

    text = lq.resolved_review_refusal(common, ["L-1"], "me", "/nowhere", reviewed=none_reviewed)
    assert "wl_review.py --run %s --branch" % sub_sha in text, text
    assert "--repo %s" % (tree / "private" / "account") in text, text
    assert "--review-run" not in text, text


def test_control_a_console_commit_still_names_the_worklist_review_run(common, tmp_path):
    _tree, console_sha, _sub = _lease_with_submodule_commit(common, tmp_path, "L-1")
    _resolved(common, "L-1", console_sha)

    def none_reviewed(_root, _shas):
        return set()

    text = lq.resolved_review_refusal(common, ["L-1"], "me", "/nowhere", reviewed=none_reviewed)
    assert "worklist.py --review-run me %s" % console_sha in text, text
    assert "wl_review.py" not in text, text


def test_a_submodule_commit_review_record_counts_as_reviewed(tmp_path):
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "1121-1")
    reviews = main / "agent" / "reviews" / "1121-1"
    reviews.mkdir(parents=True)
    (reviews / ("%s.md" % ("d" * 40))).write_text("Patch-Id: x\n", encoding="utf-8")
    assert lq.reviewed_shas(main, ["d" * 40]) == {"d" * 40}


def test_a_starting_drainer_outwaits_a_probe_holding_its_lock_for_an_instant(common):
    """`_drainer_alive` reads the drainer lock by taking it for an instant (the Stop hook, `--status`, an enqueue and `--batch-all`'s refusal all probe it); a drainer starting in that instant left as if another drainer ran, and the queue sat until the next enqueue."""
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    taken, release = threading.Event(), threading.Event()

    def probe():
        with lq._flock(common / lq.DRAINER_LOCK, blocking=False) as held:
            assert held is not None
            taken.set()
            release.wait(5)

    holder = threading.Thread(target=probe)
    holder.start()
    assert taken.wait(5)
    threading.Timer(0.2, release.set).start()
    runs = FakeRuns()
    assert lq.drain(common, runs.batch, runs.then) == 0
    holder.join(5)
    assert runs.calls == [["a-1"]]


def test_control_a_drainer_beside_a_live_one_still_leaves(common, monkeypatch):
    monkeypatch.setattr(lq, "DRAINER_LOCK_PATIENCE", 0.2)
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    with lq._flock(common / lq.DRAINER_LOCK, blocking=False) as held:
        assert held is not None
        runs = FakeRuns()
        assert lq.drain(common, runs.batch, runs.then) == 1
    assert runs.calls == []


def test_the_drainer_module_runs_as_a_script_without_an_import_cycle():
    """`python -m rediacc_ci.dev.land_queue --drain` imports land_queue first; a module it reaches that imports land_queue back at load (worktree_lease did, through worktree_land_run, branch_sync and landing_promote) leaves it partly initialised and the drainer dies on its restart."""
    root = rc_paths.repo_root()
    done = subprocess.run(
        [sys.executable, "-m", "rediacc_ci.dev.land_queue", "--help"],
        cwd=root,
        env={**os.environ, "PYTHONPATH": str(root / ".ci")},
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    # The module runs as __main__, so a module importing land_queue back at load loads a second copy that finds worktree_land_run half-built.
    assert "Traceback" not in done.stderr, done.stderr
    assert "usage:" in done.stdout + done.stderr


def test_a_rebased_twin_of_a_reviewed_commit_counts_as_reviewed(tmp_path):
    """`wl_review.run_review` writes nothing for a rebased copy of a reviewed commit, so the queue's refusal could never be met for it: a commit whose patch-id a review record carries counts as reviewed, and one with a different patch counts as not (2026-12-10, lease d778be9d-992)."""
    paths_mod = importlib.import_module("rediacc_ci.paths")
    paths_mod.on_sys_path(paths_mod.hooks_stop_dir(paths_mod.CI_DIR.parent))
    wl_review = importlib.import_module("wl_review")
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "1121-1")
    for name in ("user.email", "user.name"):
        _git(main, "config", name, "t@example.invalid" if name == "user.email" else "t")
    (main / "base.txt").write_text("base\n", encoding="utf-8")
    _git(main, "add", "base.txt")
    _git(main, "commit", "-q", "-m", "base")
    base = _git(main, "rev-parse", "HEAD").strip()
    (main / "f.txt").write_text("change\n", encoding="utf-8")
    _git(main, "add", "f.txt")
    _git(main, "commit", "-q", "-m", "the change")
    reviewed = _git(main, "rev-parse", "HEAD").strip()
    _git(main, "checkout", "-q", "-b", "other", base)
    (main / "g.txt").write_text("unrelated\n", encoding="utf-8")
    _git(main, "add", "g.txt")
    _git(main, "commit", "-q", "-m", "unrelated")
    _git(main, "cherry-pick", reviewed)
    twin = _git(main, "rev-parse", "HEAD").strip()
    (main / "h.txt").write_text("another\n", encoding="utf-8")
    _git(main, "add", "h.txt")
    _git(main, "commit", "-q", "-m", "a different change")
    other = _git(main, "rev-parse", "HEAD").strip()
    _git(main, "checkout", "-q", "1121-1")
    reviews = main / "agent" / "reviews" / "1121-1"
    reviews.mkdir(parents=True)
    pid = wl_review.patch_id(str(main), reviewed)
    assert pid, "the reviewed commit has a patch-id"
    (reviews / ("%s.md" % reviewed)).write_text("Patch-Id: %s\n" % pid, encoding="utf-8")
    got = lq.reviewed_shas(main, [reviewed, twin, other])
    assert got == {reviewed, twin}, got


def test_a_whitespace_only_twin_of_a_reviewed_commit_is_not_reviewed(tmp_path):
    """`git patch-id` ignores whitespace, so a commit that only re-indents a reviewed change shares its patch-id; it changes behaviour in Python and still needs its own review (review 9b23024f.1)."""
    paths_mod = importlib.import_module("rediacc_ci.paths")
    paths_mod.on_sys_path(paths_mod.hooks_stop_dir(paths_mod.CI_DIR.parent))
    wl_review = importlib.import_module("wl_review")
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "1121-1")
    for name in ("user.email", "user.name"):
        _git(main, "config", name, "t@example.invalid" if name == "user.email" else "t")
    (main / "base.txt").write_text("base\n", encoding="utf-8")
    _git(main, "add", "base.txt")
    _git(main, "commit", "-q", "-m", "base")
    base = _git(main, "rev-parse", "HEAD").strip()
    (main / "f.py").write_text("if x:\n    y()\n", encoding="utf-8")
    _git(main, "add", "f.py")
    _git(main, "commit", "-q", "-m", "the change")
    reviewed = _git(main, "rev-parse", "HEAD").strip()
    _git(main, "checkout", "-q", "-b", "other", base)
    (main / "f.py").write_text("if x:\ny()\n", encoding="utf-8")
    _git(main, "add", "f.py")
    _git(main, "commit", "-q", "-m", "the change, re-indented")
    reindented = _git(main, "rev-parse", "HEAD").strip()
    _git(main, "checkout", "-q", "1121-1")
    pid = wl_review.patch_id(str(main), reviewed)
    assert pid, "the reviewed commit has a patch-id"
    assert pid == wl_review.patch_id(str(main), reindented), "the two share a patch-id"
    reviews = main / "agent" / "reviews" / "1121-1"
    reviews.mkdir(parents=True)
    (reviews / ("%s.md" % reviewed)).write_text("Patch-Id: %s\n" % pid, encoding="utf-8")
    assert lq.reviewed_shas(main, [reviewed, reindented]) == {reviewed}


def test_a_twin_rebased_onto_a_grown_file_counts_as_reviewed(tmp_path):
    """A rebase onto a tip that grew the file moves the twin's hunk offsets but not its change; it still counts as reviewed (lease d778be9d-897 was refused on @@ offsets alone)."""
    paths_mod = importlib.import_module("rediacc_ci.paths")
    paths_mod.on_sys_path(paths_mod.hooks_stop_dir(paths_mod.CI_DIR.parent))
    wl_review = importlib.import_module("wl_review")
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "1121-1")
    for name in ("user.email", "user.name"):
        _git(main, "config", name, "t@example.invalid" if name == "user.email" else "t")
    body = "".join("line %d\n" % i for i in range(20))
    (main / "f.txt").write_text(body, encoding="utf-8")
    _git(main, "add", "f.txt")
    _git(main, "commit", "-q", "-m", "base")
    base = _git(main, "rev-parse", "HEAD").strip()
    (main / "f.txt").write_text(body.replace("line 15\n", "line 15 changed\n"), encoding="utf-8")
    _git(main, "commit", "-q", "-am", "the change")
    reviewed = _git(main, "rev-parse", "HEAD").strip()
    _git(main, "checkout", "-q", "-b", "other", base)
    (main / "f.txt").write_text("top 1\ntop 2\ntop 3\n" + body, encoding="utf-8")
    _git(main, "commit", "-q", "-am", "the file grows at the top")
    _git(main, "cherry-pick", reviewed)
    twin = _git(main, "rev-parse", "HEAD").strip()
    _git(main, "checkout", "-q", "1121-1")
    pid = wl_review.patch_id(str(main), reviewed)
    assert pid == wl_review.patch_id(str(main), twin), "the two share a patch-id"
    reviews = main / "agent" / "reviews" / "1121-1"
    reviews.mkdir(parents=True)
    (reviews / ("%s.md" % reviewed)).write_text("Patch-Id: %s\n" % pid, encoding="utf-8")
    assert lq.reviewed_shas(main, [reviewed, twin]) == {reviewed, twin}


def test_a_twin_rebased_onto_a_renamed_hunk_context_counts_as_reviewed(tmp_path):
    """A rebase onto a tip that renamed the line a hunk header names (its trailing section text) leaves the twin's change as it was; it still counts as reviewed (lease d778be9d-1741 was refused on that header text alone)."""
    paths_mod = importlib.import_module("rediacc_ci.paths")
    paths_mod.on_sys_path(paths_mod.hooks_stop_dir(paths_mod.CI_DIR.parent))
    wl_review = importlib.import_module("wl_review")
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "1121-1")
    for name in ("user.email", "user.name"):
        _git(main, "config", name, "t@example.invalid" if name == "user.email" else "t")
    body = "".join("line %d\n" % i for i in range(20))
    (main / "f.txt").write_text(body, encoding="utf-8")
    _git(main, "add", "f.txt")
    _git(main, "commit", "-q", "-m", "base")
    base = _git(main, "rev-parse", "HEAD").strip()
    (main / "f.txt").write_text(body.replace("line 15\n", "line 15 changed\n"), encoding="utf-8")
    _git(main, "commit", "-q", "-am", "the change")
    reviewed = _git(main, "rev-parse", "HEAD").strip()
    _git(main, "checkout", "-q", "-b", "other", base)
    (main / "f.txt").write_text(body.replace("line 11\n", "line 11 renamed\n"), encoding="utf-8")
    _git(main, "commit", "-q", "-am", "the file grows at the top")
    _git(main, "cherry-pick", reviewed)
    twin = _git(main, "rev-parse", "HEAD").strip()
    _git(main, "checkout", "-q", "1121-1")
    pid = wl_review.patch_id(str(main), reviewed)
    assert pid == wl_review.patch_id(str(main), twin), "the two share a patch-id"
    reviews = main / "agent" / "reviews" / "1121-1"
    reviews.mkdir(parents=True)
    (reviews / ("%s.md" % reviewed)).write_text("Patch-Id: %s\n" % pid, encoding="utf-8")
    assert lq.reviewed_shas(main, [reviewed, twin]) == {reviewed, twin}


def _lease_record(common, tmp_path, lease_id, agent="AG-" + "1"):
    tree = tmp_path / "trees" / lease_id
    tree.mkdir(parents=True)
    record_dir = common / lq.RECORD_DIR
    record_dir.mkdir(exist_ok=True)
    (record_dir / ("%s.json" % lease_id)).write_text(
        json.dumps({"path": str(tree), "base": {".": "0" * 40}, "agent": agent}), encoding="utf-8"
    )
    return tree


def _extension_floor(tree):
    """A floor that reads the lease's file the way the import-extension check does."""
    text = (tree / "mod.ts").read_text(encoding="utf-8")
    if "from './y'" in text:
        return 1, "mod.ts: relative import './y' lacks its .js extension"
    return 0, ""


def test_a_lease_dropping_a_js_extension_is_deferred_with_the_floor_reason_and_a_clean_one_lands(
    common, tmp_path
):
    bad = _lease_record(common, tmp_path, "a-1")
    (bad / "mod.ts").write_text("import { y } from './y'\n", encoding="utf-8")
    good = _lease_record(common, tmp_path, "b-1")
    (good / "mod.ts").write_text("import { y } from './y.js'\n", encoding="utf-8")
    runs = FakeRuns()
    lq.enqueue(
        common, ["a-1", "b-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: []
    )
    assert lq.drain(common, runs.batch, runs.then, run_floor=_extension_floor) == 0
    assert runs.calls == [["b-1"]], "only the clean lease reaches the batch"
    why = lq.deferred_leases(common)["a-1"]["why"]
    assert "floor red" in why
    assert "lacks its .js extension" in why
    assert "resume author agent AG-1" in why
    assert "b-1" not in lq.deferred_leases(common)


def _modules_floor(tree):
    """A floor that fails the way a slimmed lease does: no node_modules in its tree."""
    if (tree / "node_modules").is_dir():
        return 0, ""
    return 1, "TS2307: Cannot find module '@simplewebauthn/server'"


def _reseeding(tree_of, calls):
    def reseed(_root, lease_id):
        calls.append(lease_id)
        (tree_of[lease_id] / "node_modules").mkdir()
        return ["re-seeded the dependencies of %s (its record says it was slimmed)" % lease_id]

    return reseed


def test_a_slimmed_lease_is_reseeded_before_its_floor_and_the_floor_then_runs(common, tmp_path):
    tree = _lease_record(common, tmp_path, "a-1")
    calls: list[str] = []
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    rc = lq.drain(
        common,
        runs.batch,
        runs.then,
        run_floor=_modules_floor,
        run_reseed=_reseeding({"a-1": tree}, calls),
    )
    assert rc == 0
    assert calls == ["a-1"]
    assert runs.calls == [["a-1"]], "the floor saw the re-seeded modules and passed"
    assert lq.deferred_leases(common) == {}
    log_text = lq.log_path(common, 1).read_text(encoding="utf-8")
    assert "floor-reseed: lease a-1: re-seeded the dependencies of a-1" in log_text


def test_a_reseed_names_the_drainer_log_and_an_entry_without_root_seeds_for_common(
    common, tmp_path, capsys
):
    tree = _lease_record(common, tmp_path, "a-1")
    roots: list[str] = []

    def reseed(root, lease_id):
        roots.append(root)
        (tree / "node_modules").mkdir()
        return ["re-seeded the dependencies of %s" % lease_id]

    entry = {"ids": ["a-1"], "me": "me"}
    reds = lq.floor_reds(
        common, 1, entry, _modules_floor, tmp_path / "floor.log", run_reseed=reseed
    )
    assert reds == {}
    assert roots == [common], "an entry with no root seeds for the queue's common, not the cwd"
    assert "floor-reseed: lease a-1: re-seeded the dependencies of a-1" in capsys.readouterr().err


def test_control_a_lease_that_needs_no_seed_prints_no_reseed_line_and_its_red_stays_a_floor_red(
    common, tmp_path
):
    _lease_record(common, tmp_path, "a-1")
    seen: list[str] = []

    def reseed(_root, lease_id):
        seen.append(lease_id)
        return []

    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    lq.drain(common, runs.batch, runs.then, run_floor=_modules_floor, run_reseed=reseed)
    assert seen == ["a-1"], "the seam is asked once, and answers there is nothing to do"
    assert "floor-reseed" not in lq.log_path(common, 1).read_text(encoding="utf-8")
    assert "floor red" in lq.deferred_leases(common)["a-1"]["why"]


def test_a_failing_reseed_defers_with_its_own_reason_and_runs_no_floor(common, tmp_path):
    _lease_record(common, tmp_path, "a-1")
    tree_b = _lease_record(common, tmp_path, "b-1")
    ok = _reseeding({"b-1": tree_b}, [])

    def reseed(root, lease_id):
        if lease_id == "a-1":
            raise lease.LeaseRefusedError("npm ci exited 1")
        return ok(root, lease_id)

    floors: list[str] = []

    def floor(tree):
        floors.append(tree.name)
        return _modules_floor(tree)

    runs = FakeRuns()
    lq.enqueue(
        common, ["a-1", "b-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: []
    )
    lq.drain(common, runs.batch, runs.then, run_floor=floor, run_reseed=reseed)
    why = lq.deferred_leases(common)["a-1"]["why"]
    assert "re-seed failed" in why
    assert "LeaseRefusedError: npm ci exited 1" in why
    assert "floor red" not in why
    assert floors == ["b-1"], "the failed lease ran no floor"
    assert runs.calls == [["b-1"]]


def test_control_a_floor_that_is_green_defers_nothing(common, tmp_path):
    tree = _lease_record(common, tmp_path, "a-1")
    (tree / "mod.ts").write_text("import { y } from './y.js'\n", encoding="utf-8")
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    lq.drain(common, runs.batch, runs.then, run_floor=_extension_floor)
    assert runs.calls == [["a-1"]]
    assert lq.deferred_leases(common) == {}


def test_a_red_seed_canary_stops_the_drainer_naming_the_breaking_pick(common, monkeypatch):
    monkeypatch.setattr(lq, "shared_touchers", lambda _c, ids: [i for i in ids if i == "a-1"])
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "other", None, spawn=lambda _c: None)
    assert lq.drain(common, runs.batch, runs.then, run_canary=lambda _e: (2, "TS2307")) == 0
    assert runs.calls == [["a-1"]], "the drainer stopped before the second entry"
    text = (common / lq.LOG_DIR / lq.DRAINER_LOG).read_text()
    assert "seed canary red after entry 1" in text
    assert "breaking pick a-1" in text


def test_a_red_seed_canary_with_no_shared_change_names_no_breaking_pick(common):
    """Review b342819e.2: no landed lease changed packages/shared, so the red may predate the batch and no pick is blamed."""
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "other", None, spawn=lambda _c: None)
    assert lq.drain(common, runs.batch, runs.then, run_canary=lambda _e: (2, "TS2307")) == 0
    assert runs.calls == [["a-1"]], "a red seed still stops the drainer"
    text = (common / lq.LOG_DIR / lq.DRAINER_LOG).read_text()
    assert "breaking pick" not in text, text
    assert "no landed pick changed packages/shared (landed a-1)" in text, text


def test_a_lease_record_the_floor_cannot_read_is_a_floor_red(common):
    """Review b342819e.1: a record `lease_tree_bases` cannot read defers the lease, it does not go to the batch unchecked."""
    (common / lq.RECORD_DIR).mkdir(exist_ok=True)
    (common / lq.RECORD_DIR / "a-1.json").write_text("{not json", encoding="utf-8")
    path = common / "floor.log"

    def no_floor(_tree):
        raise AssertionError("no tree to run the floor in")

    reds = lq.floor_reds(common, 1, {"ids": ["a-1"]}, no_floor, path)
    assert list(reds) == ["a-1"]
    assert "cannot be read" in reds["a-1"], reds
    assert "floor-red: lease a-1" in path.read_text()


def test_control_a_green_seed_canary_lets_the_queue_go_on(common):
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq.enqueue(common, ["b-1"], "other", None, spawn=lambda _c: None)
    lq.drain(common, runs.batch, runs.then, run_canary=lambda _e: (0, ""))
    assert runs.calls == [["a-1"], ["b-1"]]


def test_queue_keep_is_carried_per_lease_into_the_land_call(common, monkeypatch):
    lq.enqueue(common, ["a-1", "a-2"], "me", None, spawn=lambda _c: None, keep=False)
    n = lq.enqueue(common, ["k-1"], "me", None, spawn=lambda _c: None, keep=True)
    entries = lq.fold(common)
    assert "keep" not in entries[1]
    assert entries[n]["keep"] == ["k-1"]
    calls: list[Any] = []
    monkeypatch.setattr(
        lq, "_run_land", lambda args, _e, _env, _out: cast("Any", calls).append(args) or 0
    )
    entry = dict(entries[n], ids=["a-1", "k-1"], keep=["k-1"], root=str(common))
    assert lq.default_batch(entry, common / "x.log") == 0
    assert calls == [["--batch", "a-1"], ["k-1", "--keep"]]


def test_control_without_keep_the_batch_carries_every_lease(common, monkeypatch):
    calls: list[Any] = []
    monkeypatch.setattr(
        lq, "_run_land", lambda args, _e, _env, _out: cast("Any", calls).append(args) or 0
    )
    entry = {"ids": ["a-1", "a-2"], "me": "me", "root": str(common)}
    lq.default_batch(entry, common / "x.log")
    assert calls == [["--batch", "a-1", "a-2"]]


def test_cmd_queue_takes_keep(common):
    _plant_records(common, "k-1")
    spawned: list[Any] = []
    assert lq.cmd_queue(["--queue", "k-1", "--keep"], "me", common, spawn=spawned.append) == 0
    assert lq.fold(common)[1]["keep"] == ["k-1"]


# ---- the floor's baseline compare (finding #22a751f9): a lease is deferred only on a test that fails in it and passes on the landing tip.

TIP_REDS = (
    ".ci/rediacc_ci/tests/gates/test_gate_a.py::test_one",
    ".ci/rediacc_ci/tests/gates/test_gate_a.py::test_two[running1-b-needs a SECOND machine at 192.168.111.12]",
    ".claude/rediacc_hooks/tests/test_b.py::test_three",
)
NEW_RED = ".claude/rediacc_hooks/tests/test_mine.py::test_the_new_one"


def _pytest_floor(failing):
    """A floor whose one pytest step failed on `failing`, in verify-changed's own output form."""
    lines = ["verify: 2 changed file(s), 1 step(s)", "  changed .claude/hooks/stop/x.py"]
    lines += ["FAILED %s - AssertionError: boom" % i for i in failing]
    lines += [
        "%d failed, 900 passed in 130.37s (0:02:10)" % len(failing),
        "verify: rc=1 131.0s pytest (pytest_impact selection) [12 file(s)]",
        "verify: FAILED (1 step(s))",
    ]
    return lambda _tree: (1, "\n".join(lines) + "\n")


class TipRuns:
    """The tip seam: records the ids asked for and answers each as failing when it is in `reds`."""

    def __init__(self, reds, absent=()):
        self.reds, self.absent, self.calls = set(reds), set(absent), []

    def __call__(self, root, ids):
        self.calls.append(list(ids))
        gone = [i for i in ids if i in self.absent]
        if gone:
            return 4, "".join(
                "ERROR: not found: %s/%s\n(no match in any of [<Module x>])\n\n" % (root, i)
                for i in gone
            )
        out = [("FAILED %s - boom" if i in self.reds else "PASSED %s") % i for i in ids]
        return (1 if self.reds & set(ids) else 0), "\n".join(out) + "\n"


def _floor_case(common, tmp_path, floor, tip):
    _lease_record(common, tmp_path, "a-1")
    runs = FakeRuns()
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    lq.drain(common, runs.batch, runs.then, run_floor=floor, run_tip=tip)
    return runs


def test_a_floor_whose_every_failure_also_fails_on_the_tip_is_not_deferred(common, tmp_path):
    tip = TipRuns(TIP_REDS)
    runs = _floor_case(common, tmp_path, _pytest_floor(TIP_REDS), tip)
    assert tip.calls == [sorted(TIP_REDS)], "only the floor's failing ids run on the tip"
    assert runs.calls == [["a-1"]], "the lease reaches the batch"
    assert lq.deferred_leases(common) == {}
    text = lq.log_path(common, 1).read_text(encoding="utf-8")
    assert "floor-known: lease a-1 3 failing, 3 also fail on the tip, 0 new" in text


VACUOUS_OUT = (
    "verify: 1 changed file(s), 0 step(s)\n"
    "  changed .ci/config/some-config.json\n"
    "verify: VACUOUS: no step maps to the changed files, so nothing would be verified; "
    "name the unit's own acceptance check instead.\n"
)


def test_a_vacuous_floor_defers_the_lease_and_names_its_own_acceptance_check(common, tmp_path):
    runs = _floor_case(common, tmp_path, lambda _tree: (1, VACUOUS_OUT), TipRuns(()))
    assert runs.calls == [], "a floor that verified nothing lands nothing"
    why = lq.deferred_leases(common)["a-1"]["why"]
    assert "floor vacuous: no step maps to the changed files" in why
    assert "acceptance check" in why
    assert "AG-1" in why, "the author agent is named"


def test_control_a_floor_with_a_red_step_and_a_vacuous_line_is_still_deferred(common, tmp_path):
    out = VACUOUS_OUT + "verify: rc=1 1.0s typecheck x.json\nverify: FAILED (1 step(s))\n"
    _floor_case(common, tmp_path, lambda _tree: (1, out), TipRuns(()))
    assert "floor red" in lq.deferred_leases(common)["a-1"]["why"]


def test_control_a_refused_floor_is_still_deferred(common, tmp_path):
    out = "verify: REFUSED: another verify-changed (pid 1) is running in this tree\n"
    _floor_case(common, tmp_path, lambda _tree: (1, out), TipRuns(()))
    assert "floor red" in lq.deferred_leases(common)["a-1"]["why"]


def test_a_floor_adding_one_new_failing_test_is_deferred_naming_it(common, tmp_path):
    tip = TipRuns(TIP_REDS)
    runs = _floor_case(common, tmp_path, _pytest_floor((*TIP_REDS, NEW_RED)), tip)
    assert runs.calls == [], "the lease is deferred before the batch"
    why = lq.deferred_leases(common)["a-1"]["why"]
    assert "floor red (verify-changed rc=1)" in why
    assert "4 failing, 3 also fail on the tip, 1 new: %s" % NEW_RED in why
    assert "test_three" not in why.split("new:")[1].split(";")[0], "a tip red is not named new"


def test_a_failing_test_the_tip_does_not_have_is_new(common, tmp_path):
    tip = TipRuns(TIP_REDS, absent=(NEW_RED,))
    _floor_case(common, tmp_path, _pytest_floor((*TIP_REDS, NEW_RED)), tip)
    assert tip.calls[-1] == sorted(TIP_REDS), "the run is repeated without the absent id"
    why = lq.deferred_leases(common)["a-1"]["why"]
    assert "1 new: %s" % NEW_RED in why


def test_a_tip_run_that_cannot_be_read_defers_as_before_and_says_why(common, tmp_path):
    _floor_case(common, tmp_path, _pytest_floor(TIP_REDS), lambda _r, _i: (2, "INTERNALERROR"))
    why = lq.deferred_leases(common)["a-1"]["why"]
    assert "floor red (verify-changed rc=1)" in why
    assert "no tip compare: the tip run gave rc=2" in why


def test_a_red_floor_step_other_than_pytest_defers_without_a_tip_run(common, tmp_path):
    def floor(_tree):
        return (
            1,
            "verify: rc=2 9.0s typecheck packages/cli/tsconfig.json\nverify: FAILED (1 step(s))\n",
        )

    tip = TipRuns(())
    _floor_case(common, tmp_path, floor, tip)
    assert tip.calls == []
    why = lq.deferred_leases(common)["a-1"]["why"]
    assert "no tip compare: a non-pytest step is red (typecheck packages/cli/tsconfig.json)" in why


# A lease cut before 8ac97162c2 prints a start offset between the seconds and the label; read as part of the label it turned a pytest red into "a non-pytest step is red ((+0.0s) pytest ...)" (lease d778be9d-1705, deferred twice).
@pytest.mark.parametrize("offset", ["", "(+0.0s) ", "(+12.5s) "])
def test_a_floor_step_line_reads_its_label_with_or_without_a_start_offset(offset):
    label = "pytest (pytest_impact selection)"
    red = lq.FLOOR_STEP_RE.match(f"verify: rc=1 250.2s {offset}{label} [57 file(s)]")
    assert red is not None
    assert red.group(1) == "1"
    assert red.group(2) == label
    assert red.group(3) is None
    cut = lq.FLOOR_STEP_RE.match(f"verify: rc=124 600.0s {offset}{label} NOT-FINISHED [1 file(s)]")
    assert cut is not None
    assert cut.group(2) == label
    assert cut.group(3) == " NOT-FINISHED"


@pytest.mark.parametrize("offset", ["", "(+0.1s) "])
def test_a_pytest_red_behind_a_start_offset_reaches_the_tip_compare(offset):
    out = (
        "FAILED tests/test_a.py::test_one - boom\n"
        f"verify: rc=1 250.2s {offset}pytest (pytest_impact selection) [1 file(s)]\n"
        "verify: FAILED (1 step(s))\n"
    )
    calls = []

    def run_tip(_root, ids):
        calls.append(list(ids))
        return 0, "PASSED tests/test_a.py::test_one\n"

    new, line = lq.floor_compare("/nonexistent", 1, out, run_tip)
    assert calls == [["tests/test_a.py::test_one"]]
    assert "non-pytest" not in line
    assert new == ["tests/test_a.py::test_one"]


@pytest.mark.parametrize("offset", ["", "(+0.1s) "])
def test_a_non_pytest_red_behind_a_start_offset_still_reads_non_pytest(offset):
    out = f"verify: rc=2 9.0s {offset}typecheck packages/cli/tsconfig.json\nverify: FAILED (1 step(s))\n"
    new, line = lq.floor_compare("/nonexistent", 1, out, lambda _r, _i: (0, ""))
    assert new is None
    assert line == "no tip compare: a non-pytest step is red (typecheck packages/cli/tsconfig.json)"


def test_the_floor_ids_are_read_whole_including_spaces_in_a_parameter():
    out = _pytest_floor(TIP_REDS)(None)[1]
    assert lq.floor_failing_ids(out) == sorted(TIP_REDS)


# ---- the floors of a batch run at the same time (bounded by FLOOR_WORKERS), each verdict on its own lease.


def test_the_floors_of_a_batch_overlap_in_time_and_keep_each_verdict_on_its_lease(
    common, tmp_path, monkeypatch
):
    monkeypatch.setattr(
        lq, "FLOOR_WORKERS", 2
    )  # the width is sized by the grant; the overlap needs two
    names = ["a-1", "b-1", "c-1"]
    trees = {_lease_record(common, tmp_path, i): i for i in names}
    both_started = threading.Barrier(2, timeout=10)
    spans, lock = {}, threading.Lock()

    def floor(tree):
        lease_id = trees[tree]
        start = time.monotonic()
        if lease_id in ("a-1", "b-1"):
            both_started.wait()  # breaks (BrokenBarrierError) when the floors run one after another
        with lock:
            spans[lease_id] = (start, time.monotonic())
        return (1, "mod.ts: red in %s\n" % lease_id) if lease_id != "b-1" else (0, "")

    runs = FakeRuns()
    lq.enqueue(common, names, "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    lq.drain(common, runs.batch, runs.then, run_floor=floor)
    (a_start, a_end), (b_start, b_end) = spans["a-1"], spans["b-1"]
    assert a_start < b_end, "the two floors overlap in time"
    assert b_start < a_end, "the two floors overlap in time"
    assert runs.calls == [["b-1"]], "only the green lease reaches the batch"
    deferred = lq.deferred_leases(common)
    assert sorted(deferred) == ["a-1", "c-1"]
    assert "red in a-1" in deferred["a-1"]["why"]
    assert "red in c-1" in deferred["c-1"]["why"]
    text = lq.log_path(common, 1).read_text(encoding="utf-8")
    assert text.index("floor-red: lease a-1") < text.index("floor-red: lease c-1"), "lease order"


def test_the_floor_worker_cap_bounds_how_many_run_at_once(common, tmp_path, monkeypatch):
    monkeypatch.setattr(lq, "FLOOR_WORKERS", 2)
    names = ["a-1", "b-1", "c-1", "d-1"]
    for i in names:
        _lease_record(common, tmp_path, i)
    live, peak, lock = [0], [0], threading.Lock()

    def floor(_tree):
        with lock:
            live[0] += 1
            peak[0] = max(peak[0], live[0])
        time.sleep(0.05)
        with lock:
            live[0] -= 1
        return 0, ""

    runs = FakeRuns()
    lq.enqueue(common, names, "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    lq.drain(common, runs.batch, runs.then, run_floor=floor)
    assert peak[0] == 2
    assert runs.calls == [names]


# ---- review findings acced645.1 and ea9351e2.1: an unexpected floor error fails fast, and a cut-off floor is never tip-compared.


def test_an_unexpected_floor_error_fails_fast_naming_its_lease_and_starts_no_more_floors(
    common, tmp_path, monkeypatch
):
    monkeypatch.setattr(lq, "FLOOR_WORKERS", 2)
    names = ["a-1", "b-1", "c-1"]
    trees = {_lease_record(common, tmp_path, i): i for i in names}
    release, started = threading.Event(), []

    def floor(tree):
        lease_id = trees[tree]
        started.append(lease_id)
        if lease_id == "a-1":
            raise ValueError("boom in the floor")
        release.wait(20)  # b-1 runs long, as a real floor would
        return 0, ""

    runs = FakeRuns()
    lq.enqueue(common, names, "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    t0 = time.monotonic()
    try:
        with pytest.raises(RuntimeError, match="the floor of lease a-1 raised ValueError: boom"):
            lq.drain(common, runs.batch, runs.then, run_floor=floor)
        elapsed = time.monotonic() - t0
    finally:
        release.set()
    assert elapsed < 10, "the error surfaced without waiting for the running floor"
    assert "c-1" not in started, "the queued floor was cancelled, never started"
    assert runs.calls == []


def test_a_not_finished_pytest_step_is_never_tip_compared():
    out = (
        "FAILED .claude/rediacc_hooks/tests/test_b.py::test_three - boom\n"
        "verify: rc=124 600.0s pytest (pytest_impact selection) NOT-FINISHED [1 file(s)]\n"
        "verify: NOT FINISHED (1 step(s) passed the 600s bound or never started; 0 other step(s) failed)\n"
    )

    def tip(_root, _ids):
        raise AssertionError("no tip run for a cut-off floor")

    new, line = lq.floor_compare(".", 1, out, tip)
    assert new is None
    assert line == "no tip compare: a step did not finish (pytest (pytest_impact selection))"


def test_a_nothing_ran_floor_says_so_not_no_failing_test_id():
    """Lease d778be9d-1717: a doc-only floor skipped its one step; the reason named no failing test id and its tail was the `changed` listing, read as files the floor rewrote."""
    out = (
        "verify: 1 changed file(s), 1 step(s)\n"
        "  changed packages/www/src/content/docs/pt/sheet.md\n"
        "verify: rc=0 3.1s pytest (pytest_impact selection) [no test imports or names the changed files]\n"
        "verify: NOTHING RAN (all 1 step(s) skipped); name the unit's own acceptance check\n"
    )

    def tip(_root, _ids):
        raise AssertionError("no tip run for a floor that ran nothing")

    new, line = lq.floor_compare(".", 1, out, tip)
    assert new is None
    assert line.startswith("no tip compare: the floor ran nothing")


def test_a_multi_line_queue_refusal_ends_on_a_refused_line(common, tmp_path, capsys, monkeypatch):
    """#9a13ef98: a refusal of several lines buried its `refused:` line above the detail."""
    subprocess.run(["git", "init", "-q", str(_lease_record(common, tmp_path, "w1"))], check=True)

    def refuse(*_args, **_kwargs):
        raise lq.QueueRefusedError("first cause\nsecond line\nthird line")

    monkeypatch.setattr(lq, "enqueue", refuse)
    assert lq.cmd_queue(["--queue", "w1"], "me", common) == 1
    last = capsys.readouterr().err.strip().splitlines()[-1]
    assert last.endswith("refused: first cause")


@pytest.mark.parametrize(
    ("verb", "runner", "args"),
    [
        ("cmd_hold", "run_hold", ["w1", "--item", "abc", "--reason", "why"]),
        ("cmd_unhold", "run_unhold", ["w1"]),
    ],
)
def test_a_multi_line_hold_refusal_ends_on_a_refused_line(verb, runner, args, capsys, monkeypatch):
    """#9a13ef98: hold and unhold refusals of several lines end on a `refused:` line."""

    def refuse(*_args, **_kwargs):
        raise RuntimeError("first cause\nsecond line")

    monkeypatch.setattr(lease, runner, refuse)
    assert getattr(lease, verb)(args) == 1
    last = capsys.readouterr().err.strip().splitlines()[-1]
    assert last.endswith("refused: first cause")


# ---- a lease the running batch already set aside is released from its entry (worklist a43284ad, entry 1459)


class SettingAside(FakeRuns):
    """A batch that sets lease `aside` aside (its `deferred:` line, as `worktree_land_run._deferred_line` writes it) and then blocks on `gate`, as the rest of a long batch runs on."""

    def __init__(self, aside, gate):
        super().__init__(gate=gate)
        self.aside = aside

    def batch(self, entry, log_path):
        if self.aside in entry["ids"] and not self.started.is_set():
            with open(log_path, "a", encoding="utf-8") as out:
                out.write(
                    "deferred: lease %s: no conflicted path (its stop line above names why); its picks are taken back and the next lease goes on\n"
                    % self.aside
                )
                out.flush()
            self.started.set()
            assert self.gate.wait(10), "the test never released the batch"
            return 1
        self.calls.append(entry["ids"])
        return 0


def test_a_lease_the_running_batch_deferred_can_be_queued_again_at_once(common):
    """Entry 1459 (2026-12-12): batch 1457 set lease d778be9d-1423 aside at 10:27Z, yet `land --queue d778be9d-1423` was refused as "already running" until the batch closed at 10:42Z. A `deferred:` line in the running batch's log releases the lease from its entry; the other leases of the batch stay held, and the deferral the batch records at its end does not list the re-queued lease as deferred."""
    gate = threading.Event()
    runs = SettingAside("a-2", gate)
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    lq.enqueue(common, ["a-2"], "me", None, spawn=lambda _c: None)
    drainer = threading.Thread(target=lq.drain, args=(common, runs.batch, runs.then))
    drainer.start()
    try:
        assert runs.started.wait(10)
        n = lq.enqueue(common, ["a-2"], "me", None, spawn=no_spawn)
        assert n == 3
        with pytest.raises(lq.QueueRefusedError, match=r"a-1 is already running in entry 1"):
            lq.enqueue(common, ["a-1"], "me", None, spawn=no_spawn)
        assert "a-2" in lq.queued_ids(common), "the new entry holds it"
    finally:
        gate.set()
        drainer.join(20)
    assert not drainer.is_alive()
    assert runs.calls == [["a-2"]], "the re-queued lease runs in the next batch"
    after = False
    for ev in lq._events(common):
        if ev.get("event") == "enqueue" and ev.get("n") == 3:
            after = True
        elif after and ev.get("event") == "deferred" and ev.get("id") == "a-2":
            raise AssertionError("the batch's end re-listed the re-queued a-2 as deferred: %s" % ev)


def test_a_lease_the_floor_set_aside_can_be_queued_again_while_the_batch_runs(
    common, tmp_path, monkeypatch
):
    """The measured case of entry 1459: the floor (WC4) set lease d778be9d-1423 aside before batch 1457 ran, and the merged entry kept it "running" for the whole batch."""
    trees = {}
    for lease_id in ("f-1", "f-2"):
        trees[lease_id] = tmp_path / ("tree-" + lease_id)
        trees[lease_id].mkdir()
    monkeypatch.setattr(lq, "lease_tree_bases", lambda _c, lease_id: (trees[lease_id], {}))
    monkeypatch.setattr(lq, "lease_paths", lambda _c, _i: [])
    gate = threading.Event()
    runs = FakeRuns(gate=gate)

    def floor(tree):
        return (1, "red") if tree == trees["f-2"] else (0, "")

    lq.enqueue(common, ["f-1"], "me", None, spawn=lambda _c: None, empty=lambda _c, _i: [])
    lq.enqueue(common, ["f-2"], "me", None, spawn=lambda _c: None, empty=lambda _c, _i: [])
    drainer = threading.Thread(
        target=lq.drain, args=(common, runs.batch, runs.then), kwargs={"run_floor": floor}
    )
    drainer.start()
    try:
        assert runs.started.wait(10)
        assert runs.calls == [["f-1"]]
        n = lq.enqueue(common, ["f-2"], "me", None, spawn=no_spawn, empty=lambda _c, _i: [])
        assert n == 3
        with pytest.raises(lq.QueueRefusedError, match=r"f-1 is already running in entry 1"):
            lq.enqueue(common, ["f-1"], "me", None, spawn=no_spawn, empty=lambda _c, _i: [])
    finally:
        gate.set()
        drainer.join(20)
    assert not drainer.is_alive()
    after = False
    for ev in lq._events(common):
        if ev.get("event") == "enqueue" and ev.get("n") == 3:
            after = True
        elif after and ev.get("event") == "deferred" and ev.get("id") == "f-2" and ev.get("n") == 1:
            raise AssertionError("entry 1's end re-listed the re-queued f-2 as deferred: %s" % ev)
    assert after, (
        "the re-queued enqueue (entry 3) was never read, so the loop above checked nothing"
    )


# ---- worklist #a43284ad, 2026-12-08: a lease deferred behind an open area is re-queued only once every area it waits on closes ----


def _hold_line(lease_id, area, *more):
    """The line `land_delta.blocked` writes for a lease held on `area` and on each of `more`."""
    also = (
        "; it also touches the open area(s) %s"
        % ", ".join("%s (gate(s) g:%s, h)" % (a, a) for a in more)
        if more
        else ""
    )
    return (
        "deferred: lease %s touches the open area %s (gate(s) g:%s) and waits for that area's repair batch (no repair item recorded)%s; the trailer `Land-Repair: %s` admits a repair lease\n"
        % (lease_id, area, area, also, area)
    )


def _area_batch(common, calls, holds, closes=()):
    """A batch over the marker `open_area` planted: a lease of `holds` (`{id: [areas]}`) any of whose areas is open is deferred with the hold line, `c-1` always defers on a pick conflict, a repair `r-<area>` lands and closes its area, and every other lease lands."""

    def batch(entry, path):
        calls.append(list(entry["ids"]))
        opened = lq.open_areas(common)
        rc = 0
        with open(path, "a", encoding="utf-8") as out:
            for lease_id in entry["ids"]:
                if lease_id.startswith("r-"):
                    out.write("step picks %s rc=0\n" % lease_id)
                    opened.discard(lease_id[2:])
                elif lease_id == "c-1":
                    out.write(
                        "deferred: lease c-1 a.txt; its picks are taken back and the next lease goes on\n"
                    )
                    rc = 1
                elif set(holds.get(lease_id, ())) & opened:
                    areas = [a for a in holds[lease_id] if a in opened]
                    out.write(_hold_line(lease_id, *areas))
                    rc = 1
                else:
                    out.write("step picks %s rc=0\n" % lease_id)
        open_area(common, *sorted(opened | set(closes.pop(0) if closes else ())))
        return rc

    return batch


def _records(common, *ids):
    records = common / "rediacc-worktrees"
    records.mkdir(exist_ok=True)
    for lease_id in ids:
        (records / ("%s.json" % lease_id)).write_text("{}")


def test_control_a_lease_held_behind_two_areas_stays_deferred_while_the_second_is_open(common):
    open_area(common, "fam:a", "fam:b")
    _records(common, "a-1")
    calls: list[Any] = []
    batch = _area_batch(common, calls, {"a-1": ["fam:a", "fam:b"]})
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None, trailers=trailers_of({}))
    lq.drain(common, batch, FakeRuns().then)
    assert lq.hold_areas(lq.deferred_leases(common)["a-1"]["why"]) == ["fam:a", "fam:b"]
    lq.enqueue(common, ["r-fam:a"], "two", None, spawn=lambda _c: None, repair="fam:a")
    lq.drain(common, batch, FakeRuns().then)
    assert calls == [["a-1"], ["r-fam:a"]], "fam:b is still open: no requeue"
    assert set(lq.deferred_leases(common)) == {"a-1"}
    lq.enqueue(common, ["r-fam:b"], "two", None, spawn=lambda _c: None, repair="fam:b")
    lq.drain(common, batch, FakeRuns().then)
    assert calls[2:] == [["r-fam:b"], ["a-1"]], "both closed: requeued once"
    assert "fam:a closed" in lq.fold(common)[max(lq.fold(common))]["requeued"]


def test_hold_areas_reads_every_area_of_a_hold_line_and_nothing_else():
    line = _hold_line("x", "plan:PLAN-a.md", "family:b", "pkg:packages/c")[
        len("deferred: lease x ") :
    ]
    assert lq.hold_areas(line) == ["plan:PLAN-a.md", "family:b", "pkg:packages/c"]
    assert lq.hold_areas(_hold_line("x", "family:b")[len("deferred: lease x ") :]) == ["family:b"]
    assert lq.hold_areas("a.txt; its picks are taken back and the next lease goes on") is None
    assert lq.hold_areas("is held for #ab12cd34: metering waits") is None


# The autouse fixture stubs default_floor; the real one is kept at import for the deadline test below.
_REAL_DEFAULT_FLOOR = lq.default_floor


def test_the_queued_floor_hands_verify_changed_its_own_deadline(monkeypatch, tmp_path):
    """verify-changed's default deadline is 600 s; a queued floor ran 7 to 12 minutes and ended rc=124 on that default while the subprocess allowed an hour (2026-12-15, leases 1536, 1702, 1713). The floor now passes FLOOR_DEADLINE, under the subprocess bound."""
    seen: dict[str, Any] = {}

    def fake_run(argv, **kwargs):
        seen["argv"] = list(argv)
        seen["timeout"] = kwargs.get("timeout")
        return subprocess.CompletedProcess(argv, 0, "ok", "")

    monkeypatch.setattr(lq.subprocess, "run", fake_run)
    _REAL_DEFAULT_FLOOR(tmp_path)
    argv = seen["argv"]
    assert "--timeout" in argv
    deadline = int(argv[argv.index("--timeout") + 1])
    assert deadline == lq.FLOOR_DEADLINE
    assert 600 < deadline < seen["timeout"]


def _rebasing_tree(common, tmp_path, lease_id, repo="."):
    """A lease record whose `repo` is a real git repo with `rebase-merge` under its git dir."""
    tree = tmp_path / "trees" / lease_id
    (tree / repo).mkdir(parents=True)
    subprocess.run(["git", "init", "-q", str(tree / repo)], check=True)
    (tree / repo / ".git" / "rebase-merge").mkdir()
    record_dir = common / lq.RECORD_DIR
    record_dir.mkdir(exist_ok=True)
    (record_dir / ("%s.json" % lease_id)).write_text(
        json.dumps({"path": str(tree), "base": {repo: "0" * 40}}), encoding="utf-8"
    )


def _enqueue_plain(common, lease_id):
    return lq.enqueue(
        common,
        [lease_id],
        "me",
        None,
        spawn=lambda _c: None,
        empty=lambda _c, _i: [],
        trailers=lambda _c, _i: [],
    )


@pytest.mark.parametrize("repo", [".", "private/sub"])
def test_a_lease_with_a_rebase_in_progress_is_refused_in_the_console_or_a_submodule(
    common, tmp_path, repo
):
    _rebasing_tree(common, tmp_path, "r-1", repo)
    with pytest.raises(lq.QueueRefusedError, match="r-1 has a rebase in progress"):
        _enqueue_plain(common, "r-1")
    assert lq.fold(common) == {}, "nothing was queued"


def test_control_a_lease_without_a_rebase_is_queued(common, tmp_path):
    tree = _lease_record(common, tmp_path, "c-1")
    subprocess.run(["git", "init", "-q", str(tree)], check=True)
    assert _enqueue_plain(common, "c-1") == 1


def test_a_lease_deferred_under_a_later_entry_does_not_count_as_running_in_its_own(
    common, monkeypatch
):
    """Lease 1494's shape: entry 1 lists the lease, entry 2 (another batch) set it aside."""
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None)
    lq._append(common, {"event": "start", "n": 1, "at": "t"})
    lq.enqueue(common, ["b-1"], "one", None, spawn=lambda _c: None)
    lq._append(common, {"event": "deferred", "n": 2, "id": "a-1", "why": "floor red", "at": "t"})
    monkeypatch.setattr(lq, "_drainer_alive", lambda _c: True)
    assert lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None) == 3


@pytest.mark.parametrize(
    "spelled",
    [
        ".claude/worktrees/p-1",
        ".claude/worktrees/p-1/",
        "/abs/checkout/.claude/worktrees/p-1",
        "/abs/checkout/.claude/worktrees/p-1/",
        "p-1",
    ],
)
def test_queue_stores_a_path_id_as_its_lease_id(common, spawned_none, spelled):
    _plant_records(common, "p-1")
    assert lq.cmd_queue(["--queue", spelled], "me", common, spawn=spawned_none) == 0
    assert lq.fold(common)[1]["ids"] == ["p-1"]


def test_queue_refuses_an_id_with_no_lease_record_before_queueing(common, capsys):
    assert lq.cmd_queue(["--queue", ".claude/worktrees/nope-1"], "me", common) == 1
    assert "no lease record nope-1" in capsys.readouterr().err
    assert lq.fold(common) == {}, "nothing was queued"


def test_enqueue_itself_reduces_a_path_id(common):
    lq.enqueue(common, ["/x/.claude/worktrees/q-1/"], "me", None, spawn=lambda _c: None)
    assert lq.fold(common)[1]["ids"] == ["q-1"]


@pytest.fixture
def spawned_none():
    return lambda _c: None


def test_set_aside_ids_forgets_a_lease_queued_again_after_its_deferral(common):
    """a1701385.2: a later enqueue of the id clears the older deferral, so the new entry holds it."""
    lq.enqueue(common, ["a-1"], "one", None, spawn=lambda _c: None)
    lq._append(common, {"event": "start", "n": 1, "at": "t"})
    lq._append(common, {"event": "deferred", "n": 1, "id": "a-1", "why": "floor red", "at": "t"})
    assert lq.set_aside_ids(common) == {"a-1"}
    lq._append(common, {"event": "enqueue", "n": 2, "ids": ["a-1"], "me": "one"})
    assert lq.set_aside_ids(common) == set()


def test_tip_step_reruns_only_a_registered_gate_or_a_tracked_tsconfig(tmp_path):
    """Review 0578a574.1: a red step's label is text the lease's floor printed, so the tip reruns it only as a gate the tip registers or a tracked tsconfig, never as shell."""

    root = tmp_path
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    (root / "scripts" / "ci-runner").mkdir(parents=True)
    (root / "scripts" / "ci-runner" / "gates.lock.json").write_text(
        json.dumps([{"id": "check:x", "run": "npm run check:x"}])
    )
    (root / "packages").mkdir()
    (root / "packages" / "tsconfig.json").write_text("{}")
    subprocess.run(["git", "add", "-A"], cwd=root, check=True)
    assert lq.tip_step_argv(root, "gate npm run check:x") == ["bash", "-c", "npm run check:x"]
    assert lq.tip_step_argv(root, "gate touch /tmp/pwned; npm run check:x") is None
    assert lq.tip_step_argv(root, "gate $(id)") is None
    assert (
        lq.tip_step_argv(root, "typecheck packages/tsconfig.json")[-1] == "packages/tsconfig.json"
    )
    assert lq.tip_step_argv(root, "typecheck packages/other/tsconfig.json") is None
    assert lq.tip_step_argv(root, "typecheck --help") is None
    assert lq.tip_step_argv(root, "typecheck ../tsconfig.json") is None
    assert lq.default_tip_step(root, "gate touch /tmp/pwned") is None


def _linked_leases(monkeypatch, links):
    """The `Depends-On-Lease` and `Land-Group` links `floor_reds` reads for the batch, as `land_delta.Link` rows."""
    rows = {
        lease_id: lq.land_delta.Link(lease_id, tuple(depends), group)
        for lease_id, (depends, group) in links.items()
    }
    monkeypatch.setattr(
        lq, "lease_group_inputs", lambda _c, ids: ({}, {i: rows[i] for i in ids if i in rows})
    )


def _combining(built):
    """A `CombinedFloorTree` stand-in: one tree holding every member's `work.txt` lines, in the order it is given."""

    class Combined:
        def __init__(self, common, members):
            self.common = common
            self.members = list(members)
            built.append(self.members)

        def __enter__(self):
            trees = [lq.lease_tree_bases(self.common, m)[0] for m in self.members]
            tree = trees[0].parent / ("combined-" + "-".join(self.members))
            tree.mkdir()
            text = "".join((t / "work.txt").read_text(encoding="utf-8") for t in trees)
            (tree / "work.txt").write_text(text, encoding="utf-8")
            return tree, "0" * 40

        def __exit__(self, *_exc):
            return False

    return Combined


def _secret_set_floor(tree, base=None):
    """The secret-set check of the two leases: each one's change fails it without the other's; a combined tree's floor is handed its base."""
    assert base is None or len(base) == 40
    text = (tree / "work.txt").read_text(encoding="utf-8")
    if "sets\n" in text and "pushes\n" in text:
        return 0, ""
    return (
        1,
        "FAILED .ci/rediacc_ci/tests/test_secret_set.py::test_set - the secret set and the push disagree",
    )


def _no_tip(_root, _ids):
    return 1, "no tip compare in this test"


def test_mutually_dependent_leases_are_judged_on_one_combined_tree(common, tmp_path, monkeypatch):
    """Leases a316cc27 and a96ce9a0 each name the other in `Depends-On-Lease`: alone each floor is red, so only a floor over both picks can ever be green."""
    (_lease_record(common, tmp_path, "a-1") / "work.txt").write_text("sets\n", encoding="utf-8")
    (_lease_record(common, tmp_path, "b-1") / "work.txt").write_text("pushes\n", encoding="utf-8")
    _linked_leases(monkeypatch, {"a-1": (["b-1"], "secret-set"), "b-1": (["a-1"], "secret-set")})
    built: list[list[str]] = []
    monkeypatch.setattr(lq, "CombinedFloorTree", _combining(built), raising=False)
    path = common / "floor.log"
    reds = lq.floor_reds(
        common,
        1,
        {"ids": ["a-1", "b-1"]},
        _secret_set_floor,
        path,
        run_tip=_no_tip,
        run_reseed=lambda _r, _i: [],
        read_holds=lambda _c, _e: {},
    )
    assert reds == {}, reds
    assert built == [["a-1", "b-1"]], "one combined tree for the cycle, built once, in entry order"
    assert "floor-group: leases a-1 b-1" in path.read_text(encoding="utf-8")


def test_a_combined_floor_that_stays_red_defers_the_whole_group_naming_it(
    common, tmp_path, monkeypatch
):
    (_lease_record(common, tmp_path, "a-1") / "work.txt").write_text("sets\n", encoding="utf-8")
    (_lease_record(common, tmp_path, "b-1") / "work.txt").write_text("other\n", encoding="utf-8")
    _linked_leases(monkeypatch, {"a-1": ([], "secret-set"), "b-1": ([], "secret-set")})
    monkeypatch.setattr(lq, "CombinedFloorTree", _combining([]), raising=False)
    reds = lq.floor_reds(
        common,
        1,
        {"ids": ["a-1", "b-1"]},
        _secret_set_floor,
        common / "floor.log",
        run_tip=_no_tip,
        run_reseed=lambda _r, _i: [],
        read_holds=lambda _c, _e: {},
    )
    assert sorted(reds) == ["a-1", "b-1"]
    for why in reds.values():
        assert "group floor red over leases a-1 b-1" in why, why
        assert "the secret set and the push disagree" in why


def test_a_one_way_dependency_applies_the_dependency_first_and_a_cycle_of_three_is_one_group(
    common, tmp_path, monkeypatch
):
    for lease_id in ("a-1", "b-1", "c-1", "d-1", "e-1"):
        (_lease_record(common, tmp_path, lease_id) / "work.txt").write_text(
            "sets\npushes\n", encoding="utf-8"
        )
    # d-1 depends on e-1 one way; a-1 -> b-1 -> c-1 -> a-1 is a cycle, read without recursion.
    _linked_leases(
        monkeypatch,
        {
            "a-1": (["b-1"], ""),
            "b-1": (["c-1"], ""),
            "c-1": (["a-1"], ""),
            "d-1": (["e-1"], ""),
            "e-1": ([], ""),
        },
    )
    built: list[list[str]] = []
    monkeypatch.setattr(lq, "CombinedFloorTree", _combining(built), raising=False)
    reds = lq.floor_reds(
        common,
        1,
        {"ids": ["a-1", "b-1", "c-1", "d-1", "e-1"]},
        _secret_set_floor,
        common / "floor.log",
        run_tip=_no_tip,
        run_reseed=lambda _r, _i: [],
        read_holds=lambda _c, _e: {},
    )
    assert reds == {}
    # The cycle breaks at its first lease in entry order, a-1; then c-1 waits on nothing left, and b-1 on c-1.
    assert sorted(built) == [["a-1", "c-1", "b-1"], ["e-1", "d-1"]], built


def test_control_a_lone_lease_with_a_red_floor_is_still_deferred_on_its_own_tree(
    common, tmp_path, monkeypatch
):
    (_lease_record(common, tmp_path, "a-1") / "work.txt").write_text("sets\n", encoding="utf-8")
    _linked_leases(monkeypatch, {})
    built: list[list[str]] = []
    monkeypatch.setattr(lq, "CombinedFloorTree", _combining(built), raising=False)
    seen: list[str] = []

    def floor(tree):
        seen.append(tree.name)
        return _secret_set_floor(tree)

    reds = lq.floor_reds(
        common,
        1,
        {"ids": ["a-1"]},
        floor,
        common / "floor.log",
        run_tip=_no_tip,
        run_reseed=lambda _r, _i: [],
        read_holds=lambda _c, _e: {},
    )
    assert list(reds) == ["a-1"]
    assert "floor red (verify-changed rc=1)" in reds["a-1"]
    assert "group floor" not in reds["a-1"]
    assert seen == ["a-1"], "the lone lease's floor ran in its own tree"
    assert built == []


def _git_repo(tmp_path):
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q", "-b", "1121-1")
    (main / "base.txt").write_text("base\n", encoding="utf-8")
    _git(main, "add", "base.txt")
    _git(main, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "base")
    return main


def _git_lease(main, tmp_path, lease_id, name, text):
    """A real detached worktree of `main` with one commit adding `name`, and its lease record."""
    tree = tmp_path / "trees" / lease_id
    _git(main, "worktree", "add", "-q", "--detach", str(tree), "HEAD")
    base = _git(tree, "rev-parse", "HEAD")
    (tree / name).write_text(text, encoding="utf-8")
    _git(tree, "add", name)
    _git(tree, "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "work " + name)
    record_dir = main / ".git" / lq.RECORD_DIR
    record_dir.mkdir(exist_ok=True)
    (record_dir / ("%s.json" % lease_id)).write_text(
        json.dumps({"path": str(tree), "base": {".": base}}), encoding="utf-8"
    )
    return tree


def test_the_combined_tree_holds_every_members_picks_and_is_removed_after(tmp_path, monkeypatch):
    main = _git_repo(tmp_path)
    _git_lease(main, tmp_path, "a-1", "a.txt", "sets\n")
    _git_lease(main, tmp_path, "b-1", "b.txt", "pushes\n")
    monkeypatch.setattr(lq, "_seed_combined", lambda _common, _tree: None, raising=False)
    with lq.CombinedFloorTree(main / ".git", ["a-1", "b-1"]) as (tree, base):
        assert (tree / "a.txt").read_text() == "sets\n"
        assert (tree / "b.txt").read_text() == "pushes\n"
        changed = _git(tree, "diff", "--name-only", base).split()
        assert sorted(changed) == ["a.txt", "b.txt"], changed
        kept = tree
    assert not kept.exists(), "the scratch tree is removed after the floor"
    assert str(kept) not in _git(main, "worktree", "list", "--porcelain")


def test_a_group_member_with_a_submodule_commit_is_refused_a_combined_tree(tmp_path):
    main = _git_repo(tmp_path)
    tree = _git_lease(main, tmp_path, "a-1", "a.txt", "sets\n")
    _git_lease(main, tmp_path, "b-1", "b.txt", "pushes\n")
    record = main / ".git" / lq.RECORD_DIR / "a-1.json"
    doc = json.loads(record.read_text())
    # The lease's own tree stands in for its submodule: a commit past the recorded base there is a submodule change.
    doc["base"]["private/sm"] = _git(tree, "rev-parse", "HEAD~1")
    (tree / "private").mkdir()
    (tree / "private" / "sm").symlink_to(tree)
    record.write_text(json.dumps(doc), encoding="utf-8")
    with pytest.raises(lq.GroupFloorRefusedError, match="private/sm"):
        lq.CombinedFloorTree(main / ".git", ["a-1", "b-1"])


def test_a_combined_tree_that_cannot_be_built_defers_the_group_once_compared(
    common, tmp_path, monkeypatch
):
    (_lease_record(common, tmp_path, "a-1") / "work.txt").write_text("sets\n", encoding="utf-8")
    (_lease_record(common, tmp_path, "b-1") / "work.txt").write_text("pushes\n", encoding="utf-8")
    _linked_leases(monkeypatch, {"a-1": (["b-1"], ""), "b-1": (["a-1"], "")})

    def refuse(_common, _members):
        raise RuntimeError("the picks of lease b-1 do not apply")

    monkeypatch.setattr(lq, "CombinedFloorTree", refuse)
    compares: list[int] = []

    def compare(_root, rc, _out, _tip, _step, _changed=None):
        compares.append(rc)
        return None, "no test id"

    monkeypatch.setattr(lq, "floor_compare", compare)

    def floor(_tree, **_kw):
        raise AssertionError("no floor runs without a combined tree")

    reds = lq.floor_reds(
        common,
        1,
        {"ids": ["a-1", "b-1"]},
        floor,
        common / "floor.log",
        run_reseed=lambda _r, _i: [],
        read_holds=lambda _c, _e: {},
    )
    assert sorted(reds) == ["a-1", "b-1"]
    assert "the picks of lease b-1 do not apply" in reds["a-1"], reds
    assert compares == [1], "one tip compare for the group's one floor"


def test_a_refused_group_runs_each_floor_alone_and_says_why(common, tmp_path, monkeypatch):
    (_lease_record(common, tmp_path, "a-1") / "work.txt").write_text(
        "sets\npushes\n", encoding="utf-8"
    )
    (_lease_record(common, tmp_path, "b-1") / "work.txt").write_text(
        "sets\npushes\n", encoding="utf-8"
    )
    _linked_leases(monkeypatch, {"a-1": ([], "g"), "b-1": ([], "g")})

    def refuse(_common, _members):
        raise lq.GroupFloorRefusedError("lease a-1 changes submodule private/renet")

    monkeypatch.setattr(lq, "CombinedFloorTree", refuse)
    seen: list[str] = []

    def floor(tree):
        seen.append(tree.name)
        return _secret_set_floor(tree)

    path = common / "floor.log"
    reds = lq.floor_reds(
        common,
        1,
        {"ids": ["a-1", "b-1"]},
        floor,
        path,
        run_reseed=lambda _r, _i: [],
        read_holds=lambda _c, _e: {},
    )
    assert reds == {}
    assert sorted(seen) == ["a-1", "b-1"]
    assert (
        "floor-group: leases a-1 b-1 run their floors alone: lease a-1 changes submodule private/renet"
        in path.read_text()
    )


# ---- agent/plans/PLAN-land-queue-speed-2.md QS6: the quiet push run ----

# The real class, kept at import: the autouse guard replaces `lq.CiQuickPush` with a stand-in that refuses every call.
_REAL_CI_PUSH = lq.CiQuickPush


def _previous_push(common, failed, rc=1, age_s=60, n=7):
    """Plant the last full check run: its `.last.json` record and its log, written `age_s` seconds ago."""
    d = common / "rediacc-land-queue"
    d.mkdir(exist_ok=True)
    (d / "ci-quick-push.last.json").write_text(json.dumps({"marker": "m0", "n": n}))
    body = "".join("  %-40s npm run %s\n" % (g, g) for g in failed)
    log = d / ("ci-quick-push.%d.log" % n)
    log.write_text(
        "run...\nFAILED:\n%srerun all failures:\n  x\nci:quick exited %d, so nothing is pushed\n"
        % (body, rc)
    )
    then = time.time() - age_s
    os.utime(log, (then, then))


def test_qs6_a_known_failure_still_red_on_the_tip_holds_the_run(common):
    _previous_push(common, ["check:ci-source-rules", "check:ci-pytest"], age_s=10 * 3600)
    hold = lq.push_hold(
        common, {"check:ci-source-rules": "red", "check:ci-lint": "ok"}, time.time()
    )
    assert (
        "1 gate(s) the last run (entry 7) failed still fail on the tip: check:ci-source-rules"
        in hold
    )


def test_qs6_a_recent_failed_run_holds_the_next_one(common):
    _previous_push(common, ["check:ci-pytest"], age_s=600)
    hold = lq.push_hold(common, {}, time.time())
    assert "failed 1 gate(s) 10 min ago" in hold, hold


def test_qs6_a_run_stopped_by_a_signal_holds_the_next_one_as_a_failure(common):
    """A full check run stopped by a signal writes `ci:quick exited -15`; its exit used to read as no recorded run, so after entry 2590 was stopped at 21:40Z on 2026-12-19 the next run was dispatched at once (after batch 2635, 02:21Z on 2026-12-20)."""
    _previous_push(common, [], rc=-15, age_s=600)
    assert lq.previous_push(common)[3] == -15
    hold = lq.push_hold(common, {}, time.time())
    assert "failed 0 gate(s) 10 min ago" in hold, hold


def test_qs6_control_an_old_failure_now_green_lets_the_run_start(common):
    _previous_push(common, ["check:ci-source-rules"], age_s=7 * 3600)
    assert lq.push_hold(common, {"check:ci-source-rules": "ok"}, time.time()) == ""


def test_qs6_control_a_green_or_missing_previous_run_never_holds(common):
    assert lq.push_hold(common, {}, time.time()) == "", "no previous run"
    _previous_push(common, [], rc=0, age_s=60)
    assert lq.push_hold(common, {}, time.time()) == "", "a green previous run"


def test_qs6_the_drainer_log_says_a_held_run_did_not_start(common):
    _previous_push(common, ["check:ci-pytest"], age_s=120)
    lq.enqueue(common, ["a-1"], "me", None, spawn=lambda _c: None)
    ci = FakeCiPush()
    lq.drain(common, _marking(["m1"]), FakeRuns().then, ci_push=ci)
    assert ci.runs == []
    lines = _drainer_lines(common, "push step after batch 1:")
    assert len(lines) == 1, lines
    assert "not started: the last run (entry 7) failed 1 gate(s)" in lines[0], lines


def test_qs6_wait_idle_polls_until_no_entry_is_pending(common, monkeypatch):
    busy = iter([True, True, False])
    naps: list[float] = []
    monkeypatch.setattr(lq, "queue_busy", lambda _c: next(busy))
    monkeypatch.setattr(lq.time, "sleep", naps.append)
    _REAL_CI_PUSH().wait_idle(common)
    assert naps == [lq.PUSH_IDLE_POLL_S, lq.PUSH_IDLE_POLL_S]


def test_qs6_a_queued_job_is_dropped_when_the_run_before_it_failed(common):
    """The hold is read again when the worker takes the job: a run that failed after the job was queued keeps it from starting."""
    _previous_push(common, ["check:ci-pytest"], age_s=30)
    lq._pending_path(common, lq.CI_PUSH).write_text(
        json.dumps({"n": 9, "marker": "m9", "root": str(common)})
    )
    ci = FakeCiPush()
    lq._ci_push_worker(common, ci)
    assert ci.runs == []
    assert _drainer_lines(
        common, "ci-quick-push (entry 9): not started: the last run (entry 7) failed"
    )


def test_lb4_the_drainer_starts_the_slim_pass_after_a_batch(common, tmp_path):
    """Review aa2f745b.2: the post-batch wiring of PLAN-lease-backlog.md LB4, driven through drain()."""
    good = _lease_record(common, tmp_path, "b-1")
    (good / "mod.ts").write_text("import { y } from './y.js'\n", encoding="utf-8")
    runs = FakeRuns()
    slims = []
    lq.enqueue(common, ["b-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])

    def run_slim(c):
        slims.append(c)
        return "x.log"

    lq.drain(
        common,
        runs.batch,
        runs.then,
        run_floor=_extension_floor,
        run_slim=run_slim,
    )
    assert slims == [common]
    assert "started the slim pass" in (common / "rediacc-land-queue" / "drainer.log").read_text()


def test_lb4_a_drain_with_its_own_floor_or_batch_never_starts_the_real_slim(
    common, tmp_path, monkeypatch
):
    """Review aa2f745b.1 and .2: the real `gc --slim --write` is the default only for the real drainer."""

    def boom(_common):
        raise AssertionError("the real slim pass started in a test")

    monkeypatch.setattr(lq, "spawn_slim", boom)
    good = _lease_record(common, tmp_path, "b-1")
    (good / "mod.ts").write_text("import { y } from './y.js'\n", encoding="utf-8")
    runs = FakeRuns()
    lq.enqueue(common, ["b-1"], "me", None, spawn=lambda _c: None, trailers=lambda _c, _i: [])
    assert lq.drain(common, runs.batch, runs.then, run_floor=_extension_floor) == 0
    assert runs.calls == [["b-1"]]


def test_default_tip_step_runs_the_admitted_argv_through_the_heavy_wrapper(monkeypatch, tmp_path):
    """Review 0578a574.3: the real rerun builds the wrapper argv from the admitted step and reads its rc and output; a refused label starts nothing."""
    (tmp_path / "scripts" / "ci-runner").mkdir(parents=True)
    (tmp_path / "scripts" / "ci-runner" / "gates.lock.json").write_text(
        json.dumps([{"id": "check:x", "run": "npm run check:x"}])
    )
    seen: dict[str, Any] = {}

    def fake_run(argv, **kwargs):
        seen["argv"], seen["kwargs"] = list(argv), kwargs
        return subprocess.CompletedProcess(argv, 3, "out\n", "err\n")

    monkeypatch.setattr(lq.subprocess, "run", fake_run)
    assert lq.default_tip_step(tmp_path, "gate npm run check:x") == (3, "out\nerr\n")
    assert seen["argv"][1:5] == [
        ".ci/rediacc_ci/dev/lease_weight.py",
        "--heavy",
        ".",
        "bash",
    ]
    assert seen["argv"][5:] == ["-c", "npm run check:x"]
    assert seen["kwargs"]["cwd"] == str(tmp_path)
    assert seen["kwargs"]["timeout"] == lq.FLOOR_TIMEOUT
    seen.clear()
    assert lq.default_tip_step(tmp_path, "gate touch /tmp/pwned") is None
    assert seen == {}, "a refused label starts no process"


def test_a_timed_out_tip_step_defers_with_the_reason_named(monkeypatch, tmp_path):
    (tmp_path / "scripts" / "ci-runner").mkdir(parents=True)
    (tmp_path / "scripts" / "ci-runner" / "gates.lock.json").write_text(
        json.dumps([{"id": "check:x", "run": "npm run check:x"}])
    )

    def fake_run(argv, **_kwargs):
        raise subprocess.TimeoutExpired(argv, 1)

    monkeypatch.setattr(lq.subprocess, "run", fake_run)
    out = "--- gate npm run check:x (+0.0s..+1.0s rc=1)\nboom\nverify: step gate npm run check:x rc=1\n"
    new, why = lq.step_compare(tmp_path, out, ["gate npm run check:x"], lq.default_tip_step)
    assert new is None
    assert "the tip run could not start" in why


def test_an_unreadable_gate_registry_is_named_not_treated_as_empty(tmp_path):
    """Review 9ea00af6.1: a missing, malformed or mis-shaped registry raises with its path; a readable one admits its commands (control)."""
    registry = tmp_path / "scripts" / "ci-runner" / "gates.lock.json"
    with pytest.raises(OSError, match=r"gates\.lock\.json cannot be read"):
        lq.registered_gate_runs(tmp_path)
    registry.parent.mkdir(parents=True)
    registry.write_text("{not json")
    with pytest.raises(OSError, match="cannot be read"):
        lq.registered_gate_runs(tmp_path)
    registry.write_text('{"run": "x"}')
    with pytest.raises(OSError, match="not a JSON list"):
        lq.registered_gate_runs(tmp_path)
    registry.write_text(json.dumps([{"run": "npm run a"}, "junk", {"run": 3}]))
    assert lq.registered_gate_runs(tmp_path) == frozenset({"npm run a"})
    out = "--- gate npm run a (+0.0s..+1.0s rc=1)\nboom\n"
    registry.unlink()
    new, why = lq.step_compare(tmp_path, out, ["gate npm run a"], lq.default_tip_step)
    assert new is None
    assert "the tip run could not start" in why
    assert "gates.lock.json" in why


def test_tip_step_admits_a_tsconfig_tracked_by_a_submodule_checkout(tmp_path):
    """The typecheck arm asks the repository that owns the file: a nested repo's tsconfig, absent from the outer index, is admitted; an untracked one and a missing directory stay refused."""
    root = tmp_path
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    inner = root / "private" / "account"
    inner.mkdir(parents=True)
    subprocess.run(["git", "init", "-q"], cwd=inner, check=True)
    (inner / "tsconfig.json").write_text("{}")
    (inner / "tsconfig.untracked.json").write_text("{}")
    subprocess.run(["git", "add", "tsconfig.json"], cwd=inner, check=True)
    assert lq.tip_step_argv(root, "typecheck private/account/tsconfig.json") == [
        "npx",
        "tsc",
        "--noEmit",
        "--project",
        "private/account/tsconfig.json",
    ]
    assert lq.tip_step_argv(root, "typecheck private/account/tsconfig.untracked.json") is None
    assert lq.tip_step_argv(root, "typecheck private/missing/tsconfig.json") is None
    assert lq.tip_step_argv(root, "typecheck private/../tsconfig.json") is None


def test_tip_step_refuses_a_tsconfig_reached_through_a_symlinked_directory(tmp_path):
    """A symlinked directory leading to an external checkout with a tracked tsconfig is refused (review 3b239460.1)."""
    outside = tmp_path / "outside"
    root = tmp_path / "root"
    outside.mkdir()
    (root / "private").mkdir(parents=True)
    subprocess.run(["git", "init", "-q"], cwd=outside, check=True)
    (outside / "tsconfig.json").write_text("{}")
    subprocess.run(["git", "add", "tsconfig.json"], cwd=outside, check=True)
    (root / "private" / "link").symlink_to(outside)
    assert lq.tip_step_argv(root, "typecheck private/link/tsconfig.json") is None


def test_a_network_gate_started_through_the_heavy_lock_is_skipped_by_its_id():
    """check:deps runs as `core_lease.py heavy-lock -- npm run check:deps`, and the prefix match read that label as no gate, so a registry release set lease d778be9d-1555 aside (entry 2958)."""
    wrapped = "gate python3 .ci/rediacc_ci/core_lease.py heavy-lock -- npm run check:deps"
    plain = "gate npm run check:ci-lane-budget"
    skips = {"check:deps", "check:ci-lane-budget"}
    assert lq.skipped_labels([wrapped, plain], skips) == [wrapped, plain]
    # CONTROL: a gate outside the skip set, another wrapper and an extra argument stay the lease's red.
    kept = [
        "gate python3 .ci/rediacc_ci/core_lease.py heavy-lock -- npm run check:lint",
        "gate python3 tools/other.py -- npm run check:deps",
        wrapped + " -- --fix",
        "pytest check:deps",
    ]
    assert lq.skipped_labels(kept, skips) == []
