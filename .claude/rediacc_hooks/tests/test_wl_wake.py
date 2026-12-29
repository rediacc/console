"""The session wake-up timer (wl_wake) and the Stop hook's `wake-timer` invariant (operator 2026-10-03).

A stop that waits on background work is re-invoked only when a task exits, so a wait on tasks that all hang never ends. The timer is one more task guaranteed to exit, at most one per session at the OS level, and the hook refuses a waiting stop without one. Each case below has a CONTROL that the same world without the trigger does not fire.
"""

from __future__ import annotations

import concurrent.futures
import datetime
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import threading
import time

import pytest

from rediacc_hooks.tests import wlfix

ME = "0000cafe"
WATCH = {
    "id": "w1",
    "type": "shell",
    "status": "running",
    "description": "watch CI",
    "command": ".ci/scripts/ci/ci-trace.py --wait",
}
SAID = "waiting on CI\n\n## Remaining\n- nothing actionable"


def _staffing(tmp_path, doc=None, name="staffing.json"):
    """A WL_STAFFING_STATE file holding `doc` (default: nothing owed), so no case reads the live queue, survey or roster."""
    path = pathlib.Path(tmp_path) / name
    path.write_text(json.dumps(doc if doc is not None else {"order": ""}))
    return path


def _store(tmp_path):
    """The worklist store of one case. A timer that fires reads the worklist, and that read writes one `md` event into a store that has none yet: without a private store a fresh checkout got `agent/worklist/_shared.jsonl` (GitHub run 52009317304)."""
    path = pathlib.Path(tmp_path) / "store"
    path.mkdir(exist_ok=True)
    return path


def _env(tmp_path, doc=None):
    return {
        "TMPDIR": str(tmp_path),
        "WORKLIST_STORE_DIR": str(_store(tmp_path)),
        "PATH": "/usr/bin:/bin",
        "WL_STAFFING_STATE": str(_staffing(tmp_path, doc, "staffing-env.json")),
    }


@pytest.fixture(autouse=True)
def _nothing_owed(monkeypatch, tmp_path):
    """Every in-process case reads a staffing state that owes nothing unless it plants its own."""
    monkeypatch.setenv("WL_STAFFING_STATE", str(_staffing(tmp_path, name="staffing-auto.json")))


@pytest.fixture(autouse=True)
def _private_store(monkeypatch, tmp_path):
    """The in-process cases start `worklist.py` with this process's environment."""
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(_store(tmp_path)))


def _wake(monkeypatch, tmp_path):
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    return wlfix.import_wl("wl_wake")


def _spawn_timer(tmp_path, minutes="1"):
    """A real timer process, so the lock is judged against a live pid running wl_wake.py."""
    wake = wlfix.HOOK.parent / "wl_wake.py"
    env = _env(tmp_path)
    proc = subprocess.Popen(
        [sys.executable, str(wake), ME, "--minutes", minutes],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        env=env,
    )
    lock = tmp_path / "claude-worklist" / "wake" / ("%s.json" % ME)
    deadline = time.time() + 10
    while not lock.exists() and time.time() < deadline:
        time.sleep(0.05)
    assert lock.exists(), "the spawned timer never took its lock"
    return proc, lock


def test_wk1_a_second_timer_is_refused_while_one_is_live_and_allowed_once_it_dies(
    monkeypatch, tmp_path
):
    wake = _wake(monkeypatch, tmp_path)
    proc, lock = _spawn_timer(tmp_path)
    try:
        taken, holder = wake.acquire(ME, 1, pid=999999)
        assert not taken, "a second timer took the lock while a live one held it"
        assert holder.get("pid") == proc.pid, holder
    finally:
        proc.kill()
        proc.communicate()
    # The killed timer left its lock behind (SIGKILL runs no atexit): stale, so the next start replaces it.
    assert lock.exists()
    taken, doc = wake.acquire(ME, 1, pid=424242)
    assert taken, doc
    assert doc["pid"] == 424242, doc


def test_wk2_a_lock_held_by_a_live_process_that_is_not_a_timer_is_stale(monkeypatch, tmp_path):
    """CONTROL for wk1: liveness alone is not enough, the pid must be running wl_wake.py, or a recycled pid would hold the lock forever."""
    wake = _wake(monkeypatch, tmp_path)
    wake.lock_path(ME).write_text(
        json.dumps({"pid": 1, "until": time.time() + 600}), encoding="utf-8"
    )
    taken, doc = wake.acquire(ME, 1, pid=555)
    assert taken, doc
    assert doc["pid"] == 555, doc


def test_wk3_release_drops_only_its_own_lock(monkeypatch, tmp_path):
    wake = _wake(monkeypatch, tmp_path)
    assert wake.acquire(ME, 1, pid=111)[0]
    wake.release(ME, pid=222)
    assert wake.lock_path(ME).exists(), "a release by another pid dropped a lock it did not hold"
    wake.release(ME, pid=111)
    assert not wake.lock_path(ME).exists()


def test_wk4_the_cli_refuses_a_second_start_and_fires_when_its_time_is_up(tmp_path):
    proc, _lock = _spawn_timer(tmp_path, minutes="0.05")
    second = subprocess.run(
        [sys.executable, str(wlfix.HOOK.parent / "wl_wake.py"), ME, "--minutes", "0.01"],
        capture_output=True,
        text=True,
        env=_env(tmp_path),
        timeout=30,
        check=False,
    )
    assert second.returncode == 0, second.stdout + second.stderr
    assert "ALREADY ARMED" in second.stdout, second.stdout + second.stderr
    out, _err = proc.communicate(timeout=60)
    assert proc.returncode == 0
    assert "WAKE-UP after" in out.decode(), out
    assert not _lock.exists(), "a timer that fired left its lock behind"


def test_wk5_split_wakers_separates_the_timer_from_the_work():
    wake = wlfix.import_wl("wl_wake")
    others, wakers = wake.split_wakers([WATCH, dict(wlfix.WAKER_TASK)])
    assert [t["id"] for t in others] == ["w1"]
    assert [t["id"] for t in wakers] == ["wake0001"]


def test_wk8_the_harness_timeout_outlasts_the_sleep_and_stays_under_the_ceiling():
    wake = wlfix.import_wl("wl_wake")
    assert wake.harness_timeout_ms() > wake.WAKE_DEFAULT_MIN * 60000
    assert wake.harness_timeout_ms(wake.WAKE_MAX_MIN) <= 7200000
    assert wake.harness_timeout_ms(wake.WAKE_MAX_MIN) > wake.WAKE_MAX_MIN * 60000


def test_wk6_a_waiting_stop_without_a_timer_blocks_and_names_the_arm_command(wl):
    wl.setup()
    wl.brief_now()
    wl.hand_now()
    wl.waker = False
    wl.bg = json.dumps([WATCH])
    wl.say(SAID)
    got = wl.run()
    assert "NO WAKE-UP TIMER" in got.out, got.out[:600]
    assert "wl_wake.py deadbeef --minutes 30" in got.out, got.out[:600]
    # 2026-10-04: a 30-minute timer armed under the harness's 30-minute default timeout was killed before it fired, so the arm names a timeout above the sleep.
    assert "timeout: 2400000" in got.out, got.out[:600]
    # CONTROL: the same wait with the timer armed is not refused for it.
    wl.waker = True
    wl.newturn()
    wl.say(SAID)
    got = wl.run()
    assert "NO WAKE-UP TIMER" not in got.out, got.out[:600]


def test_wk7_no_background_work_needs_no_timer_and_a_timer_alone_is_not_a_wait(wl):
    wl.setup()
    wl.brief_now()
    wl.hand_now()
    wl.waker = False
    wl.say(SAID)
    got = wl.run()
    assert "NO WAKE-UP TIMER" not in got.out, got.out[:600]
    # Only the timer running: nothing is being waited on, so the timer check stays silent (a timer never demands a timer).
    wl.bg = json.dumps([dict(wlfix.WAKER_TASK)])
    wl.newturn()
    wl.say(SAID)
    got = wl.run()
    assert "NO WAKE-UP TIMER" not in got.out, got.out[:600]


def test_wk9_an_unknown_argument_is_refused_and_arms_nothing(tmp_path):
    """`wl_wake.py <me> --status` armed a 30-minute timer instead of refusing (2026-10-04)."""
    for extra in (["--status"], ["--minutes", "1", "--oops"], ["stray"]):
        got = subprocess.run(
            [sys.executable, str(wlfix.HOOK.parent / "wl_wake.py"), ME, *extra],
            capture_output=True,
            text=True,
            env=_env(tmp_path),
            timeout=30,
            check=False,
        )
        assert got.returncode == 2, (extra, got.stdout, got.stderr)
        assert "unknown argument" in got.stderr, (extra, got.stderr)
        assert not list(tmp_path.rglob("%s.json" % ME)), "a refused call left a timer lock"


def _queue_at(root, level):
    plans = root / "agent" / "plans"
    plans.mkdir(parents=True, exist_ok=True)
    (plans / "QUEUE.md").write_text(
        "## Settings\n\n```stop-hook\neffort: %s\n```\n\n## Promoted\n" % level, encoding="utf-8"
    )


def _round_ago(root, minutes, session=ME):
    wn = wlfix.import_wl("wl_writersnow")
    now = datetime.datetime.now(datetime.UTC)
    wn.append_round(root, session, "/tmp/s.md", now - datetime.timedelta(minutes=minutes))


def test_wk10_the_idle_sleep_is_capped_at_the_next_round_only_where_the_check_asks_for_one(
    monkeypatch, tmp_path
):
    """review d09c81b0.1 and .2: a timer armed with no --minutes wakes when the next round is due, and at an effort level where `writers-now-due` is silent a session with no round row keeps the plain sleep."""
    wake = _wake(monkeypatch, tmp_path)
    wn = wlfix.import_wl("wl_writersnow")
    # CONTROL: at effort on a session that has never run a round is due at once.
    _queue_at(tmp_path, "on")
    assert wake._writers_now_due_in(ME, tmp_path) == 1.0
    # The same ledger-less session at effort off, where no round is asked for, waits the plain sleep.
    _queue_at(tmp_path, "off")
    assert wake._writers_now_due_in(ME, tmp_path) == float(wake.WAKE_DEFAULT_MIN)
    # With a round 5 minutes old at effort on the sleep ends when the window does, not before.
    _queue_at(tmp_path, "on")
    _round_ago(tmp_path, 5)
    got = wake._writers_now_due_in(ME, tmp_path)
    assert abs(got - (wn.WINDOW_MIN - 5)) < 0.5, got
    # A round older than the window floors at one minute; a peer's round is not this session's.
    _round_ago(tmp_path, 40)
    assert wake._writers_now_due_in(ME, tmp_path) == 1.0
    assert wake._writers_now_due_in("cafebabe", tmp_path) == 1.0
    _queue_at(tmp_path, "off")
    assert wake._writers_now_due_in(ME, tmp_path) == float(wake.WAKE_DEFAULT_MIN)


def test_wk10b_ready_unstaffed_work_tightens_the_sleep_at_every_level_but_a_pause(
    monkeypatch, tmp_path
):
    """The staffing floor (operator ruling ASKED:2026-12-04, item #57610e77): while `ready-unstaffed` would fire the timer wakes after READY_WAKE_MIN minutes, at `on` and at `off`, since that check blocks at every level; a pause keeps the plain sleep."""
    wake = _wake(monkeypatch, tmp_path)
    asked: list[str] = []
    monkeypatch.setattr(wake, "_ready_unstaffed", lambda me, _root: (asked.__iadd__([me]), True)[1])
    _round_ago(tmp_path, 5)
    for level in ("on", "off", "off -- the operator said so"):
        _queue_at(tmp_path, level)
        assert wake._writers_now_due_in(ME, tmp_path) == wake.READY_WAKE_MIN, level
    assert wake.READY_WAKE_MIN < wake.WAKE_DEFAULT_MIN
    # A pause stands the staffing down, so the timer does not ask and keeps the plain sleep.
    del asked[:]
    _queue_at(tmp_path, "off -- pause: an operator restart")
    assert wake._writers_now_due_in(ME, tmp_path) == float(wake.WAKE_DEFAULT_MIN)
    assert asked == []
    # `proof` asks for the hand-run checks alone (operator order 2026-12-23).
    _queue_at(tmp_path, "proof")
    for owed, want in ((True, wake.READY_WAKE_MIN), (False, float(wake.WAKE_DEFAULT_MIN))):
        kinds: list[bool] = []
        monkeypatch.setattr(
            wake,
            "_ready_unstaffed",
            lambda _me, _root, drills=False, kinds=kinds, owed=owed: (kinds.append(drills), owed)[
                1
            ],
        )
        assert wake._writers_now_due_in(ME, tmp_path) == want
        assert kinds == [True]
    # CONTROL: with nothing ready the level decides as before.
    monkeypatch.setattr(wake, "_ready_unstaffed", lambda _me, _root: False)
    _queue_at(tmp_path, "off")
    assert wake._writers_now_due_in(ME, tmp_path) == float(wake.WAKE_DEFAULT_MIN)
    # And the real reader answers False, never raises, for a session with no round and no survey.
    monkeypatch.undo()
    wake = _wake(monkeypatch, tmp_path)
    assert wake._ready_unstaffed("cafebabe", tmp_path / "nowhere") is False


def test_wk11_main_caps_the_default_sleep_at_the_due_time_and_keeps_an_explicit_minutes(
    monkeypatch, tmp_path
):
    """review d09c81b0.2: `main` arms min(default, due-in) when no --minutes is given, and exactly --minutes when it is."""
    wake = _wake(monkeypatch, tmp_path)
    armed: list[float] = []

    def fake_acquire(_me, minutes):
        armed.append(minutes)
        return False, {"pid": 1, "until": 0}

    monkeypatch.setattr(wake, "acquire", fake_acquire)
    monkeypatch.setattr(wake, "_writers_now_due_in", lambda _me, _root=None: 3.0)
    assert wake.main(["wl_wake.py", ME]) == 0
    assert wake.main(["wl_wake.py", ME, "--minutes", "10"]) == 0
    assert armed == [3.0, 10.0]
    # CONTROL: a round far off leaves the plain default.
    monkeypatch.setattr(wake, "_writers_now_due_in", lambda _me, _root=None: 999.0)
    assert wake.main(["wl_wake.py", ME]) == 0
    assert armed[-1] == float(wake.WAKE_DEFAULT_MIN)


# ---- an honest timer (R20261117.5, earliest wake wins since 2026-12-17) ---------------------------
# R20261117.5 let a longer arm lengthen the live timer. Measured 2026-12-17: armed 30 min at 10:48Z (wakes 11:18Z), re-armed at 11:13Z and 11:18Z, and each re-arm pushed the fire time out (11:43Z, then 11:48Z), so the timer due at 11:18Z still slept at 11:44Z and a session that re-arms before each stop was never woken. The rule is now the reverse: the earliest requested wake wins.


def test_wk12_a_shorter_arm_brings_the_live_timer_forward_and_a_longer_one_changes_nothing(
    monkeypatch, tmp_path
):
    """A held lock until 19:21Z and an arm of 5 minutes at 19:09Z gives a lock until 19:14Z; an arm of 60 minutes leaves it there."""
    wake = _wake(monkeypatch, tmp_path)
    proc, lock = _spawn_timer(tmp_path, minutes="1")
    try:
        held = json.loads(lock.read_text(encoding="utf-8"))
        now = held["start"]
        held["until"] = now + 12 * 60  # 19:21Z when now is 19:09Z
        lock.write_text(json.dumps(held), encoding="utf-8")
        taken, doc = wake.acquire(ME, 5, now=now)
        assert not taken
        assert doc["until"] == now + 5 * 60
        assert json.loads(lock.read_text(encoding="utf-8"))["until"] == now + 5 * 60
        assert doc["pid"] == proc.pid
        # CONTROL: an arm that ends after the holder's own time leaves the lock alone.
        taken, doc = wake.acquire(ME, 60, now=now)
        assert not taken
        assert doc["until"] == now + 5 * 60
        assert json.loads(lock.read_text(encoding="utf-8"))["until"] == now + 5 * 60
    finally:
        proc.kill()
        proc.communicate()


def test_a_new_lock_is_whole_from_the_moment_it_can_be_seen(monkeypatch, tmp_path):
    """A start that met the lock while it was still empty took it for a dead one and replaced it, so two timers ran. The lock is looked at here at the moment its text is about to be written."""
    wake = _wake(monkeypatch, tmp_path)
    path = wake.lock_path(ME)
    seen = []

    def looking(real):
        def call(*args, **kwargs):
            seen.append(path.read_text(encoding="utf-8") if path.exists() else None)
            return real(*args, **kwargs)

        return call

    with monkeypatch.context() as patch:
        patch.setattr(wake.json, "dump", looking(json.dump))
        patch.setattr(wake.json, "dumps", looking(json.dumps))
        taken, doc = wake.acquire(ME, 1, pid=111)
    assert taken
    assert seen
    assert set(seen) == {None}, "the lock could be seen before it was written: %r" % seen
    assert json.loads(path.read_text(encoding="utf-8")) == doc
    # CONTROL: a live timer's lock is still refused to a second start, and neither start leaves a draft behind.
    monkeypatch.setattr(wake, "is_waker_pid", lambda _pid: True)
    taken, holder = wake.acquire(ME, 5, pid=222)
    assert not taken
    assert holder["pid"] == 111
    assert not list(wake.lock_dir().glob("*.tmp"))


def test_of_many_starts_on_one_dead_lock_one_takes_it(monkeypatch, tmp_path):
    wake = _wake(monkeypatch, tmp_path)
    monkeypatch.setattr(wake, "is_waker_pid", lambda pid: pid >= 1000)
    path = wake.lock_path(ME)
    for _ in range(40):
        path.write_text(json.dumps({"pid": 1, "until": 5}), encoding="utf-8")
        gate = threading.Barrier(8)

        def start(pid, gate=gate):
            gate.wait()
            return wake.acquire(ME, 5, pid=pid)

        with concurrent.futures.ThreadPoolExecutor(8) as pool:
            answers = list(pool.map(start, range(1000, 1008)))
        winners = [doc["pid"] for taken, doc in answers if taken]
        assert len(winners) == 1, answers
        assert {doc["pid"] for _taken, doc in answers} == set(winners)
        assert json.loads(path.read_text(encoding="utf-8"))["pid"] == winners[0]
    assert not list(path.parent.glob("*.tmp"))


def test_a_folder_without_hard_links_still_takes_the_lock(monkeypatch, tmp_path):
    wake = _wake(monkeypatch, tmp_path)

    def refused(*_args, **_kwargs):
        raise PermissionError(1, "Operation not permitted")

    monkeypatch.setattr(os, "link", refused)
    assert wake.acquire(ME, 1, pid=111)[0]
    assert json.loads(wake.lock_path(ME).read_text(encoding="utf-8"))["pid"] == 111


def test_wk13_the_sleeper_reads_until_from_its_lock_on_every_tick(tmp_path):
    """A timer armed for 0.05 minutes whose lock is pushed out is still asleep after its first deadline."""
    proc, lock = _spawn_timer(tmp_path, minutes="0.05")
    try:
        held = json.loads(lock.read_text(encoding="utf-8"))
        held["until"] = time.time() + 600
        lock.write_text(json.dumps(held), encoding="utf-8")
        time.sleep(
            4.5
        )  # past the original 3 s; the first tick sleeps min(30, until - now), about 3 s, and re-reads the lock
        assert proc.poll() is None, "the sleeper fired at its original deadline"
    finally:
        proc.kill()
        proc.communicate()


def test_a_dead_timer_with_its_time_still_ahead_is_gone_as_of_now(monkeypatch, tmp_path):
    """Review c717e55c.1: pid 1 is no timer, so the lock is dead, but its `until` has not passed; it did not fire then."""
    wake = _wake(monkeypatch, tmp_path)
    ahead = time.time() + 3600
    wake.lock_path(ME).write_text(json.dumps({"pid": 1, "until": ahead}), encoding="utf-8")
    now = time.time()
    fired = wake.dead_lock(ME, now=now)
    assert fired == now


def test_bring_forward_keeps_an_earlier_until_another_arm_already_wrote(monkeypatch, tmp_path):
    """Review c717e55c.2: an arm that read the old lock must not overwrite the earlier time on disk with its own later one."""
    wake = _wake(monkeypatch, tmp_path)
    now = time.time()
    stale = {"pid": os.getpid(), "start": now, "until": now + 7200}
    wake.lock_path(ME).write_text(json.dumps(dict(stale, until=now + 600)), encoding="utf-8")
    got = wake.bring_forward(ME, stale, now + 1800)
    assert got["until"] == now + 600
    assert json.loads(wake.lock_path(ME).read_text(encoding="utf-8"))["until"] == now + 600
    # CONTROL: an earlier request than the disk still brings it forward.
    assert wake.bring_forward(ME, stale, now + 300)["until"] == now + 300


def test_bring_forward_does_not_recreate_a_lock_released_meanwhile(monkeypatch, tmp_path):
    """Review 02b0dcdb.2: a lock removed after the arm's read stays removed; the stale holder is not written back."""
    wake = _wake(monkeypatch, tmp_path)
    now = time.time()
    holder = {"pid": os.getpid(), "start": now, "until": now + 600}
    assert not wake.lock_path(ME).exists()
    got = wake.bring_forward(ME, holder, now + 300)
    # The arm reports the failure (`rearm_failed`, which `main` prints as an error) rather than ALREADY ARMED for a timer that exited.
    assert got == dict(holder, rearm_failed=now + 300)
    assert not wake.lock_path(ME).exists()
    # CONTROL: with the lock present the same request brings it forward.
    wake.lock_path(ME).write_text(json.dumps(holder), encoding="utf-8")
    assert wake.bring_forward(ME, holder, now + 300)["until"] == now + 300


def test_bring_forward_returns_the_lock_as_it_stands_when_its_time_is_earlier(
    monkeypatch, tmp_path
):
    """Review 02b0dcdb.1: the unchanged lock returned is the on-disk one, not the caller's holder."""
    wake = _wake(monkeypatch, tmp_path)
    now = time.time()
    disk = {"pid": os.getpid(), "start": now, "until": now + 600, "extra": 1}
    wake.lock_path(ME).write_text(json.dumps(disk), encoding="utf-8")
    assert wake.bring_forward(ME, {"pid": os.getpid(), "until": now + 7200}, now + 1800) == disk


def test_bring_forward_rewrites_a_lock_whose_until_is_unreadable(monkeypatch, tmp_path):
    """Review 021f1403.2: only a lock with a readable earlier-or-equal `until` is returned unchanged; one without a readable `until` is rewritten with the requested time."""
    wake = _wake(monkeypatch, tmp_path)
    now = time.time()
    holder = {"pid": os.getpid(), "start": now}
    wake.lock_path(ME).write_text(json.dumps(dict(holder, until="soon")), encoding="utf-8")
    assert wake.bring_forward(ME, holder, now + 300)["until"] == now + 300
    assert json.loads(wake.lock_path(ME).read_text(encoding="utf-8"))["until"] == now + 300
    # CONTROL: a readable earlier `until` is left alone.
    wake.lock_path(ME).write_text(json.dumps(dict(holder, until=now + 60)), encoding="utf-8")
    assert wake.bring_forward(ME, holder, now + 300)["until"] == now + 60


def test_join_and_bring_forward_docstrings_match_the_code(monkeypatch, tmp_path):
    """Reviews 021f1403.1 and .2: joined starts poll separately, so the docstring names the JOIN_POLL_S spread; the unchanged-lock rule names the readable `until`."""
    wake = _wake(monkeypatch, tmp_path)
    assert "same instant" not in wake.join.__doc__
    assert "JOIN_POLL_S apart" in wake.join.__doc__
    assert "no readable `until` is rewritten" in wake.bring_forward.__doc__


def test_wk14_dead_lock_names_the_fire_time_of_a_gone_timer(monkeypatch, tmp_path):
    wake = _wake(monkeypatch, tmp_path)
    assert wake.dead_lock(ME) is None, "no lock file is not a dead timer"
    past = time.time() - 300
    wake.lock_path(ME).write_text(json.dumps({"pid": 1, "until": past}), encoding="utf-8")
    assert wake.dead_lock(ME) == past
    # CONTROL: a live timer process with its time ahead is not dead.
    wake.lock_path(ME).unlink()
    proc, lock = _spawn_timer(tmp_path, minutes="1")
    try:
        assert wake.dead_lock(ME) is None
        held = json.loads(lock.read_text(encoding="utf-8"))
        held["until"] = past
        lock.write_text(json.dumps(held), encoding="utf-8")
        assert wake.dead_lock(ME) == past, "a live pid with a passed fire time still covers nothing"
    finally:
        proc.kill()
        proc.communicate()


def test_wk14b_a_dead_process_with_a_future_until_reports_now_not_the_future(monkeypatch, tmp_path):
    """The fired-at time of a gone timer never lies ahead of the clock (review c717e55c.1)."""
    wake = _wake(monkeypatch, tmp_path)
    now = time.time()
    wake.lock_path(ME).write_text(json.dumps({"pid": 1, "until": now + 3600}), encoding="utf-8")
    assert wake.dead_lock(ME, now=now) == now
    # CONTROL: a passed until is still reported as itself.
    wake.lock_path(ME).write_text(json.dumps({"pid": 1, "until": now - 60}), encoding="utf-8")
    assert wake.dead_lock(ME, now=now) == now - 60


def test_wk14c_bring_forward_never_postpones_an_earlier_until_written_meanwhile(
    monkeypatch, tmp_path
):
    """A stale holder read must not overwrite an earlier time another arm wrote (review c717e55c.2), and a later request never postpones the wake (2026-12-17)."""
    wake = _wake(monkeypatch, tmp_path)
    now = time.time()
    wake.lock_path(ME).write_text(json.dumps({"pid": 1, "until": now + 600}), encoding="utf-8")
    stale = {"pid": 1, "until": now + 7200}
    doc = wake.bring_forward(ME, stale, now + 1800)
    assert doc["until"] == now + 600
    assert json.loads(wake.lock_path(ME).read_text(encoding="utf-8"))["until"] == now + 600
    # CONTROL: an earlier request still brings it forward.
    doc = wake.bring_forward(ME, doc, now + 60)
    assert json.loads(wake.lock_path(ME).read_text(encoding="utf-8"))["until"] == now + 60


def test_wk14d_a_failed_lock_rewrite_is_reported_not_swallowed(monkeypatch, tmp_path, capsys):
    """When the lock cannot be rewritten the arm exits non-zero and says so (review c717e55c.3)."""
    wake = _wake(monkeypatch, tmp_path)
    now = time.time()
    wake.lock_path(ME).write_text(json.dumps({"pid": 1, "until": now + 3600}), encoding="utf-8")
    monkeypatch.setattr(wake, "is_waker_pid", lambda _pid: True)
    monkeypatch.setattr(wake.os, "replace", lambda *_a: (_ for _ in ()).throw(OSError("ro")))
    assert wake.main(["wl_wake.py", ME, "--minutes", "0.1"]) == 1
    assert "could not bring" in capsys.readouterr().err
    # CONTROL: a longer arm needs no rewrite and still reports ALREADY ARMED rc 0 (the held time is already past its join grace, so the join returns at once).
    wake.lock_path(ME).write_text(
        json.dumps({"pid": 1, "until": now - wake.JOIN_GRACE_S - 1}), encoding="utf-8"
    )
    assert wake.main(["wl_wake.py", ME, "--minutes", "60"]) == 0


def test_wk15_a_listed_timer_with_a_dead_lock_blocks_and_names_when_it_fired(wl):
    lockdir = wl.base / "tmp" / "claude-worklist" / "wake"
    lockdir.mkdir(parents=True, exist_ok=True)
    lock = lockdir / "deadbeef.json"
    wl.setup()
    wl.brief_now()
    wl.hand_now()
    wl.bg = json.dumps([WATCH])
    # CONTROL: no lock file, a timer listed by the harness: covered.
    wl.say(SAID)
    got = wl.run()
    assert "WAKE-UP TIMER GONE" not in got.out, got.out[:600]
    # The lock names a process that is gone and a fire time in the past.
    fired = time.time() - 600
    lock.write_text(json.dumps({"pid": 999999, "until": fired}), encoding="utf-8")
    wl.newturn()
    wl.say(SAID)
    got = wl.run()
    assert "WAKE-UP TIMER GONE" in got.out, got.out[:600]
    assert "fired at %s" % time.strftime("%H:%MZ", time.gmtime(fired)) in got.out, got.out[:600]
    assert "wl_wake.py deadbeef --minutes 30" in got.out, got.out[:600]


# ---- the arms branch aims the timer at the earliest time arm (R20261202.5) -----------------------

CK = wlfix.import_wl("wl_checks")
NOW = datetime.datetime(2026, 12, 2, 12, 0, 0, tzinfo=datetime.UTC)


def _arm(*when):
    return ({"id": "aaaa0001"}, {"when": list(when)})


def _at(minutes, seconds=0):
    when = NOW + datetime.timedelta(minutes=minutes, seconds=seconds)
    return "NOT-BEFORE:%s" % when.strftime("%Y-%m-%dT%H:%M:%SZ")


def test_wk16_the_earliest_time_arm_sets_the_minutes_rounded_up():
    assert CK.wake_arm_minutes([_arm(_at(45))], NOW) == 45
    assert CK.wake_arm_minutes([_arm(_at(45, 1))], NOW) == 46
    assert CK.wake_arm_minutes([_arm(_at(90)), _arm(_at(20))], NOW) == 20


def test_wk17_the_minutes_are_clamped_between_one_and_the_timer_ceiling():
    wake = wlfix.import_wl("wl_wake")
    assert CK.wake_arm_minutes([_arm(_at(-30))], NOW) == 1
    assert CK.wake_arm_minutes([_arm(_at(600))], NOW) == wake.WAKE_MAX_MIN


def test_wk18_an_arm_that_waits_on_an_event_or_an_unparsed_time_has_no_time_to_aim_at():
    # CONTROL: the same time arm beside an event arm leaves the default sleep.
    assert CK.wake_arm_minutes([_arm(_at(45)), _arm("CI-QUICK:verified")], NOW) is None
    assert CK.wake_arm_minutes([_arm(_at(45), "TICKED:#bbbb0002")], NOW) is None
    assert CK.wake_arm_minutes([_arm("NOT-BEFORE:not-a-time")], NOW) is None
    assert CK.wake_arm_minutes([], NOW) is None


def test_wk19_an_and_arm_fires_at_its_latest_not_before():
    assert CK.wake_arm_minutes([_arm(_at(10), _at(30))], NOW) == 30


# ---- THE STAFFING GATE (operator order 2026-12-06) ------------------------------------------------
# A lead stayed inside one turn for about nine hours, waiting through `Yield` and re-arming this timer every 30 minutes, so the Stop hook's `ready-unstaffed` and `writers-now-due` never ran. The arm now refuses while the same order is non-empty.

OWED_ORDER = (
    "READY WORK UNSTAFFED (blocks at effort `on`).\n"
    "STAFF READY WORK: 1 cluster(s) and 0 live target(s) of round feedf00d's survey s.md have ready work."
)


def _arm_cli(tmp_path, doc, *extra, env_extra=None):
    wake = wlfix.HOOK.parent / "wl_wake.py"
    env = dict(_env(tmp_path, doc), **(env_extra or {}))
    return subprocess.run(
        [sys.executable, str(wake), ME, "--minutes", "0.02", *extra],
        capture_output=True,
        text=True,
        env=env,
        timeout=60,
        check=False,
    )


def test_wk20_an_arm_with_staffing_owed_refuses_and_prints_the_order_and_its_exits(tmp_path):
    done = _arm_cli(tmp_path, {"order": OWED_ORDER})
    assert done.returncode == 3, (done.returncode, done.stdout, done.stderr)
    assert "NOT ARMED" in done.stdout, done.stdout
    assert "STAFF READY WORK" in done.stdout, done.stdout
    assert "runner-hold:<target|cluster> until:<clause> -- <reason>" in done.stdout, done.stdout
    assert "wl_wake.py %s --owed-ok" % ME in done.stdout, done.stdout
    assert not (tmp_path / "claude-worklist" / "wake" / ("%s.json" % ME)).exists(), (
        "a refused arm took the lock"
    )


def test_wk21_an_arm_with_nothing_owed_proceeds(tmp_path):
    done = _arm_cli(tmp_path, {"order": ""})
    assert done.returncode == 0, (done.stdout, done.stderr)
    assert "ARMED:" in done.stdout, done.stdout
    assert "NOT ARMED" not in done.stdout, done.stdout
    written = [p.name for p in _store(tmp_path).glob("*.jsonl")]
    assert written == ["_shared.jsonl"], (
        "the fired timer read another store than this case's own: %s" % written
    )


def test_wk22_a_pause_or_the_landing_tree_stands_the_gate_down(tmp_path):
    for doc in (
        {"order": OWED_ORDER, "paused": True},
        {"order": OWED_ORDER, "stood": "the landing tree"},
    ):
        done = _arm_cli(tmp_path, doc)
        assert done.returncode == 0, (doc, done.stdout, done.stderr)


def test_wk23_a_failed_staffing_read_arms_and_says_why(tmp_path):
    bad = tmp_path / "broken.json"
    bad.write_text("{not json")
    done = _arm_cli(tmp_path, {"order": ""}, env_extra={"WL_STAFFING_STATE": str(bad)})
    assert done.returncode == 0, (done.stdout, done.stderr)
    assert "STAFFING READ FAILED" in done.stderr, done.stderr
    assert "unreadable" in done.stderr, done.stderr


def test_wk24_owed_ok_arms_and_records_the_reason_in_the_worklist(tmp_path):
    # The store is per repository (agent/worklist/), so the record goes to a scratch repository of its own, never the live one.
    repo = tmp_path / "repo"
    repo.mkdir()
    subprocess.run(["git", "init", "-q", "-b", "1206-1", str(repo)], check=True)
    done = _arm_cli(
        tmp_path,
        {"order": OWED_ORDER},
        "--owed-ok",
        "the gate run holds every writer's input",
        env_extra={
            "WORKLIST_SESSION_ID": ME + "-0000-0000-0000-000000000000",
            "CLAUDE_PROJECT_DIR": str(repo),
            "WORKLIST_STORE_DIR": str(repo / "agent" / "worklist"),
        },
    )
    assert done.returncode == 0, (done.stdout, done.stderr)
    assert "OWED-OK recorded as #" in done.stdout, done.stdout
    assert "ARMED:" in done.stdout, done.stdout
    sidecar = json.loads(
        (tmp_path / "claude-worklist" / "wake" / ("%s.owed-ok.json" % ME)).read_text()
    )
    assert sidecar["reason"] == "the gate run holds every writer's input", sidecar
    store = repo / "agent" / "worklist" / ("%s.jsonl" % ME)
    events = [json.loads(line) for line in store.read_text().splitlines()]
    kinds = [(e.get("ev"), e.get("id")) for e in events]
    assert ("add", sidecar["item"]) in kinds, kinds
    closed = [e for e in events if e.get("ev") == "state" and e.get("id") == sidecar["item"]]
    assert closed, kinds
    assert closed[-1].get("s") == "x", closed
    assert any("the gate run holds every writer" in json.dumps(e) for e in events), events


def test_wk25_owed_ok_needs_a_reason(tmp_path):
    done = _arm_cli(tmp_path, {"order": OWED_ORDER}, "--owed-ok", "x")
    assert done.returncode == 2, (done.stdout, done.stderr)
    assert "needs a reason" in done.stderr, done.stderr


def test_wk26_the_wake_report_carries_the_staffing_order_and_the_landed_unticked_count(
    monkeypatch, tmp_path
):
    wake = _wake(monkeypatch, tmp_path)
    monkeypatch.setenv(
        "WL_STAFFING_STATE",
        str(_staffing(tmp_path, {"order": OWED_ORDER, "landed": {"tickable": 17, "live_owed": 4}})),
    )
    text = wake.wake_report(ME, 30, tmp_path)
    assert "STAFF READY WORK" in text, text
    assert "STAFF FIRST" in text, text
    assert (
        "LANDED-UNTICKED: 17 box(es) whose code is on the branch; tick them in one batch "
        "(worklist.py --box-audit %s)" % ME
    ) in text, text
    # Control: nothing owed and nothing landed adds neither line.
    monkeypatch.setenv(
        "WL_STAFFING_STATE", str(_staffing(tmp_path, {"order": "", "landed": {}}, "quiet.json"))
    )
    quiet = wake.wake_report(ME, 30, tmp_path)
    assert "STAFF FIRST" not in quiet, quiet
    assert "LANDED-UNTICKED" not in quiet, quiet


def test_wk27_owed_ok_live_expires(monkeypatch, tmp_path):
    wake = _wake(monkeypatch, tmp_path)
    wake.owed_ok_path(ME).write_text(json.dumps({"at": 1000.0, "reason": "r"}))
    assert wake.owed_ok_live(ME, now=1000.0 + 60) == "r"
    assert wake.owed_ok_live(ME, now=1000.0 + wake.OWED_OK_MIN * 60 + 1) == ""


def test_a_live_background_shell_is_a_live_worker_for_the_staffing_read(monkeypatch):
    """A runner item leased to a live proof-cycle shell staffs its target in the timer's staffing read: on 2026-12-10 the timer refused to arm ("owes staffing") while #2de45abd and #47598d9b were leased to the live cycle shell byb5tjr8b, because its live set held only the agents the roster counts."""
    wake = wlfix.import_wl("wl_wake")
    wl_stucksub = wlfix.import_wl("wl_stucksub")

    monkeypatch.setattr(wl_stucksub, "session_holders", lambda: {"byb5tjr8b", "b8hz6wlxl"})
    assert set(wake._live_shell_ids()) == {"byb5tjr8b", "b8hz6wlxl"}


def test_a_blind_shell_probe_adds_no_live_worker(monkeypatch):
    """CONTROL: a blind process-table probe adds nothing, so a worker that cannot be checked is never counted live by this read."""
    wake = wlfix.import_wl("wl_wake")
    wl_stucksub = wlfix.import_wl("wl_stucksub")

    def blind():
        raise wl_stucksub.ProbeBlindError("no procfs")

    monkeypatch.setattr(wl_stucksub, "session_holders", blind)
    assert wake._live_shell_ids() == ()
