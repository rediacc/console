"""`core_lease.py full-run`: one full check run at a time, a landing first, then a push check, then a proof.

Driven through the real CLI over a temp pool directory. Without the queue two full runs overlap, and at 20.9 GB each they do not fit into the memory beside the sessions (2026-12-23).
"""

from __future__ import annotations

import os
import pathlib
import signal
import subprocess
import sys
import time

import pytest

from rediacc_ci import core_lease

MODULE = pathlib.Path(core_lease.__file__).resolve()
ANSWER_S = 30.0


def _env(pool: pathlib.Path, **extra: str) -> dict[str, str]:
    drop = {core_lease.HELD_ENV, core_lease.FULL_RUN_HELD_ENV, core_lease.FULL_RUN_KIND_ENV}
    env = {k: v for k, v in os.environ.items() if k not in drop}
    return {**env, core_lease.DIR_ENV: str(pool), core_lease.TOKENS_ENV: "4", **extra}


def _start(base: pathlib.Path, kind: str, tag: str, body: str = "", **extra: str):
    script = (
        "import pathlib,sys,time\n"
        "log=open(sys.argv[1],'a'); log.write('start %s\\n'); log.flush()\n"
        "%s\n"
        "log.write('end %s\\n')\n" % (tag, body or "time.sleep(0.2)", tag)
    )
    verb = [sys.executable, str(MODULE), "full-run", "--kind", kind, "--"]
    with (base / ("said-" + tag)).open("w") as said:
        return subprocess.Popen(
            [*verb, sys.executable, "-c", script, str(base / "log")],
            env=_env(base / "pool", **extra),
            stderr=said,
        )


def _log(base: pathlib.Path) -> list[str]:
    path = base / "log"
    return path.read_text().split("\n")[:-1] if path.exists() else []


def _until(condition, what: str) -> None:
    end = time.monotonic() + ANSWER_S
    while not condition():
        assert time.monotonic() < end, what
        time.sleep(0.02)


def _queued(base: pathlib.Path) -> int:
    return len(core_lease.FullRunQueue(base / "pool").waiting())


def _holding(base: pathlib.Path, tag: str = "first", kind: str = "push"):
    """A full run that goes on until the file `go` appears."""
    body = "while not pathlib.Path(%r).exists(): time.sleep(0.02)" % str(base / "go")
    run = _start(base, kind, tag, body)
    _until(lambda: _log(base) == ["start " + tag], "the first run did not start")
    return run


def test_a_landing_goes_before_a_push_check_before_a_proof_whatever_came_first(tmp_path):
    first = _holding(tmp_path)
    waiting = []
    for count, (kind, tag) in enumerate(
        (("proof", "proof"), ("push", "push1"), ("push", "push2"), ("land", "land")), start=1
    ):
        waiting.append(_start(tmp_path, kind, tag))
        _until(lambda n=count: _queued(tmp_path) == n, "a run did not queue")
    assert _log(tmp_path) == ["start first"]
    (tmp_path / "go").touch()
    assert [run.wait(ANSWER_S) for run in (first, *waiting)] == [0] * 5
    order = ["first", "land", "push1", "push2", "proof"]
    assert _log(tmp_path) == [line for tag in order for line in ("start " + tag, "end " + tag)]
    assert "a full push run is going since" in (tmp_path / "said-proof").read_text()
    assert _queued(tmp_path) == 0


@pytest.mark.parametrize("which", ["waiting", "running"])
def test_a_killed_run_leaves_the_queue_by_itself(tmp_path, which):
    first = _holding(tmp_path)
    second = _start(tmp_path, "land", "second")
    _until(lambda: _queued(tmp_path) == 1, "the second run did not queue")
    third = _start(tmp_path, "push", "third")
    _until(lambda: _queued(tmp_path) == 2, "the third run did not queue")
    victim = second if which == "waiting" else first
    victim.send_signal(signal.SIGKILL)
    victim.wait(ANSWER_S)
    (tmp_path / "go").touch()
    assert third.wait(ANSWER_S) == 0
    assert "end third" in _log(tmp_path)
    for run in (first, second):
        run.wait(ANSWER_S)


def test_a_running_proof_holds_no_landing_and_no_push_check_up(tmp_path):
    """The VM check of a proof takes hours; a landing never waits for one (operator ruling 2026-12-21)."""
    proof = _holding(tmp_path, "proof", "proof")
    assert _start(tmp_path, "push", "push").wait(ANSWER_S) == 0
    assert _start(tmp_path, "land", "land").wait(ANSWER_S) == 0
    assert proof.poll() is None
    (tmp_path / "go").touch()
    assert proof.wait(ANSWER_S) == 0
    assert _log(tmp_path)[-1] == "end proof"


INNER = [sys.executable, str(MODULE), "full-run", "--kind", "push", "--", "true"]


def test_a_full_run_inside_a_full_run_does_not_wait_for_its_parent(tmp_path):
    done = subprocess.run(
        [sys.executable, str(MODULE), "full-run", "--kind", "land", "--", *INNER],
        env=_env(tmp_path / "pool"),
        timeout=ANSWER_S,
        check=False,
    )
    assert done.returncode == 0


def test_a_full_run_inside_a_proof_does_not_wait_for_the_run_beside_it(tmp_path):
    """A proof runs beside a push check that started after it; a full run the proof starts has its turn from the proof."""
    begin = tmp_path / "begin"
    body = (
        "import subprocess\n"
        "while not pathlib.Path(%r).exists(): time.sleep(0.02)\n"
        "sys.exit(subprocess.run(%r, timeout=%r).returncode)" % (str(begin), INNER, ANSWER_S / 3)
    )
    proof = _start(tmp_path, "proof", "proof", body)
    _until(lambda: _log(tmp_path) == ["start proof"], "the proof did not start")
    push_body = "while not pathlib.Path(%r).exists(): time.sleep(0.02)" % str(tmp_path / "go")
    push = _start(tmp_path, "push", "push", push_body)
    _until(lambda: "start push" in _log(tmp_path), "the push check did not start beside the proof")
    begin.touch()
    assert proof.wait(ANSWER_S) == 0
    assert push.poll() is None
    (tmp_path / "go").touch()
    assert push.wait(ANSWER_S) == 0


@pytest.mark.parametrize("held", ["1", "ended"])
def test_a_turn_counts_only_while_the_run_that_gave_it_goes(tmp_path, held):
    """A daemon a full run left behind keeps the variable, and so may a shell; neither jumps the queue."""
    if held == "ended":
        gone = subprocess.Popen(["true"])
        gone.wait()
        held = "%s:%d" % (core_lease.pid_namespace(), gone.pid)
    first = _holding(tmp_path)
    second = _start(tmp_path, "push", "second", **{core_lease.FULL_RUN_HELD_ENV: held})
    _until(lambda: _queued(tmp_path) == 1, "the second run did not queue")
    (tmp_path / "go").touch()
    assert [first.wait(ANSWER_S), second.wait(ANSWER_S)] == [0, 0]
    said = (tmp_path / "said-second").read_text()
    assert core_lease.FULL_RUN_WAITING in said
    assert core_lease.FULL_RUN_TURN in said


def test_a_process_the_run_leaves_behind_does_not_keep_the_queue_shut(tmp_path):
    leave = "import subprocess; subprocess.Popen(['sleep', '20'], start_new_session=True)"
    assert _start(tmp_path, "push", "leaver", leave).wait(ANSWER_S) == 0
    began = time.monotonic()
    assert _start(tmp_path, "push", "next").wait(ANSWER_S) == 0
    assert time.monotonic() - began < 15


def test_exit_code_and_stop_signal_pass_through_and_the_env_names_the_kind(tmp_path):
    assert _start(tmp_path, "push", "red", "sys.exit(3)").wait(ANSWER_S) == 3
    stopped = tmp_path / "stopped"
    stopped.mkdir()
    run = _holding(stopped)
    run.send_signal(signal.SIGTERM)
    assert run.wait(ANSWER_S) == 128 + signal.SIGTERM
    bad = _start(tmp_path, "push", "bad", REDIACC_FULL_RUN_KIND="party")
    assert bad.wait(ANSWER_S) == core_lease.EXIT_USAGE


def test_status_names_the_running_run_and_the_queue(tmp_path):
    first = _holding(tmp_path)
    second = _start(tmp_path, "proof", "second")
    _until(lambda: _queued(tmp_path) == 1, "the second run did not queue")
    said = subprocess.run(
        [sys.executable, str(MODULE), "status"],
        env=_env(tmp_path / "pool"),
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    assert "full run: push since" in said
    assert "full run waiting: proof, pid %d" % second.pid in said
    (tmp_path / "go").touch()
    assert [first.wait(ANSWER_S), second.wait(ANSWER_S)] == [0, 0]


@pytest.mark.parametrize(
    ("machine", "fast", "want"),
    [
        ("0-23", "0-15", 16),
        ("0-1,16-17", "0-15", 2),  # a container of four CPUs on that machine
        ("0-7", None, 8),  # one core type
    ],
)
def test_the_pool_has_one_size_whatever_cpus_the_caller_may_use(
    tmp_path, monkeypatch, machine, fast, want
):
    """On 2026-12-23 `status` showed 20 tokens in a session pane and 16 in a check run, and process 1 sits on the 8 efficient cores."""
    monkeypatch.setattr(os, "sched_getaffinity", lambda _pid: set(range(16, 24)))
    (tmp_path / "all").write_text(machine + "\n")
    if fast:
        (tmp_path / "fast").write_text(fast + "\n")
    assert core_lease.machine_cores(tmp_path / "fast", tmp_path / "all") == want
    # Nothing readable, as on macOS: what this process may use.
    assert core_lease.machine_cores(tmp_path / "no", tmp_path / "none") == 8
