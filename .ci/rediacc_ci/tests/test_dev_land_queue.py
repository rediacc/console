"""`./run.sh worktree land --queue`: one general landing queue in place of session-local chain scripts."""

from __future__ import annotations

import json
import threading

import pytest

from rediacc_ci.dev import land_queue as lq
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


@pytest.fixture
def common(tmp_path):
    path = tmp_path / "git-common"
    path.mkdir()
    return path


def no_spawn(_common_dir):
    raise AssertionError("no drainer should be started here")


def test_enqueue_then_drain_in_order(common):
    runs = FakeRuns()
    spawned = []
    n1 = lq.enqueue(common, ["a-1", "a-2"], "me", None, spawn=lambda _c: spawned.append(1))
    n2 = lq.enqueue(
        common, ["b-1"], "me", "proof-cycle:vm,bench", spawn=lambda _c: spawned.append(2)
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
    lq.enqueue(common, ["b-1"], "me", None, spawn=lambda _c: None)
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
    lq.enqueue(common, ["b-1", "b-2"], "me", "proof-cycle", spawn=lambda _c: None)
    drainer = threading.Thread(target=lq.drain, args=(common, runs.batch, runs.then))
    drainer.start()
    assert runs.started.wait(10)
    text = "\n".join(lq.status_lines(common))
    assert "1 running a-1 (me)" in text
    assert str(common / "rediacc-land-queue" / "1.log") in text
    assert "2 pending b-1 b-2 (me) then proof-cycle" in text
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
    assert lq.cmd_queue(["--queue", "a-1", "--bogus"], "x", common) == 1
    assert "--bogus" in capsys.readouterr().err


def test_cmd_land_routes_queue_to_the_queue(monkeypatch, tmp_path):
    seen = []
    monkeypatch.setattr(lq, "common_dir", lambda _root: tmp_path)
    monkeypatch.setattr(
        lq, "cmd_queue", lambda args, me, common: seen.append((args, me, common)) or 0
    )
    assert lease.cmd_land(["--queue", "a-1", "--me", "x", "--then", "proof-cycle"]) == 0
    assert seen == [(["--queue", "a-1", "--then", "proof-cycle"], "x", tmp_path)]
