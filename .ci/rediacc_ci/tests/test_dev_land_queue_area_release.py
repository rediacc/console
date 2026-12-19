"""A lease the red limit holds is released once its area is no longer red on the tip (worklist #dbdd4bb).

On 2026-12-08 leases agent-a4e219b0318b659a1, d778be9d-808, d778be9d-951 and d778be9d-968 stayed deferred behind family:ci-swallowed although `check:ci-swallowed-failures` passed on the tip and the marker no longer held the area open. Entry 785 had requeued them when family:ci-guard closed, the next batch deferred them on family:ci-swallowed, and the requeue guard skipped every lease whose last enqueue was a requeue, whatever area it had released. A second defect sat beside it: a batch whose every lease the red limit holds lands nothing and runs no gate, so an area turned green on the tip without a repair lease never closed. Lease ids, areas and gates here are synthetic."""

from __future__ import annotations

import json
import subprocess

import pytest

from rediacc_ci.dev import land_queue as lq
from rediacc_ci.dev import worktree_land_run

AREA = "family:ci-x"
OTHER = "family:ci-y"
GATE = "check:ci-x-gate"


@pytest.fixture(autouse=True)
def _no_ambient_forwarded_names(monkeypatch):
    for name in lq.forwarded_env_names():
        monkeypatch.delenv(name)


@pytest.fixture(autouse=True)
def _no_real_refresh_or_push(monkeypatch):
    def no_refresh(_entry, lease_id, _path):
        raise AssertionError("no refresh here (%s)" % lease_id)

    class NoPush:
        def __getattr__(self, name):
            raise AssertionError("no full check run here (%s)" % name)

    monkeypatch.setattr(lq, "default_refresh", no_refresh)
    monkeypatch.setattr(lq, "default_floor", lambda _tree: (0, ""))
    monkeypatch.setattr(lq, "default_canary", lambda _entry: (0, ""))
    monkeypatch.setattr(lq, "CiQuickPush", NoPush)


def _git(cwd, *args):
    return subprocess.run(
        ["git", "-C", str(cwd), *args], check=True, capture_output=True, text=True
    ).stdout.strip()


@pytest.fixture
def checkout(tmp_path, monkeypatch):
    """A real main checkout with one commit; its `.git` is the queue's common dir, as in production."""
    root = tmp_path / "checkout"
    root.mkdir()
    _git(root, "init", "-q")
    _git(
        root,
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
    monkeypatch.setattr(lq.paths, "repo_root", lambda: root)
    return root


@pytest.fixture
def common(checkout):
    return checkout / ".git"


def _marker(common, open_delta):
    (common / worktree_land_run.GREEN_MARKER).write_text(
        json.dumps({"sha": "", "known": {}, "open_delta": open_delta})
    )


def _record(common, *ids):
    (common / lq.RECORD_DIR).mkdir(exist_ok=True)
    for lease_id in ids:
        (common / lq.RECORD_DIR / ("%s.json" % lease_id)).write_text("{}")


def _hold(lease_id, area):
    return (
        "deferred: lease %s touches the open area %s (gate(s) %s) and waits for that area's repair batch (no repair item recorded); the trailer `Land-Repair: %s` admits a repair lease\n"
        % (lease_id, area, GATE, area)
    )


def _held_why(area):
    return _hold("x", area).split("lease x ", 1)[1].strip()


def _enqueue(common, ids, root, **extra):
    n = max(lq.fold(common), default=0) + 1
    lq._append(
        common,
        dict(
            {
                "event": "enqueue",
                "n": n,
                "ids": ids,
                "me": "me",
                "then": None,
                "env": [],
                "root": str(root),
            },
            **extra,
        ),
    )
    return n


def _defer(common, n, lease_id, area):
    lq._append(common, {"event": "deferred", "n": n, "id": lease_id, "why": _held_why(area)})
    lq._append(common, {"event": "batch", "n": n, "rc": 1})
    lq._append(common, {"event": "done", "n": n, "rc": 1, "why": ""})


# ---------------------------------------------------------------- the requeue guard


@pytest.mark.parametrize(
    "requeue",
    [
        {"requeued": "the open area(s) %s closed" % OTHER, "released": {"a-1": OTHER}},
        {"requeued": "the open area(s) %s closed" % OTHER},  # an event written before `released`
    ],
    ids=["released-map", "legacy-text"],
)
def test_a_requeued_lease_held_again_on_another_area_is_released_when_that_area_closes(
    common, checkout, requeue
):
    _record(common, "a-1")
    _marker(common, {})
    n1 = _enqueue(common, ["a-1"], checkout)
    _defer(common, n1, "a-1", OTHER)
    n2 = _enqueue(common, ["a-1"], checkout, **requeue)
    _defer(common, n2, "a-1", AREA)
    made = lq._requeue_released(common, n2)
    assert len(made) == 1, "the area it waits on now closed, so it is queued again"
    entry = lq.fold(common)[made[0]]
    assert entry["ids"] == ["a-1"]
    assert "%s closed" % AREA in entry["requeued"]
    assert lq.requeue_labels(lq._events(common)[-1], "a-1") == {AREA}


def _released_again(common, checkout, times, area=AREA):
    """Lease a-1 queued by hand, held on `area`, then `times` drainer requeues that each released it from `area` and each held again on it; returns the last entry."""
    _record(common, "a-1")
    n = _enqueue(common, ["a-1"], checkout)
    _defer(common, n, "a-1", area)
    for _ in range(times):
        n = _enqueue(
            common,
            ["a-1"],
            checkout,
            requeued="the open area(s) %s closed" % area,
            released={"a-1": area},
        )
        _defer(common, n, "a-1", area)
    return n


def test_a_requeued_lease_held_again_on_the_area_it_was_released_from_is_released_once_it_closes_again(
    common, checkout
):
    """Worklist #e56c7d4e: entry 990 queued leases 542, 595, 746, 909, 974 and 1137 again when family:ci-fixture closed, batch 987 read a marker that held the area open again and deferred them on it, then the area closed for good (3ca6495e5d made its gate green), and the guard left them listed for good because their last requeue had released them from that same area. A batch holds a lease only on an area its marker holds open, so a second hold on that area is a real reopening, not a stale line."""
    _marker(common, {})
    n = _released_again(common, checkout, 1)
    made = lq._requeue_released(common, n)
    assert len(made) == 1, "the area reopened and closed again, so the lease is queued again"
    assert lq.fold(common)[made[0]]["ids"] == ["a-1"]
    assert lq.deferred_leases(common) == {}


def test_control_a_lease_released_from_one_area_as_often_as_the_cap_stays_listed(common, checkout):
    _marker(common, {})
    n = _released_again(common, checkout, lq.MAX_AREA_RELEASES)
    assert lq._requeue_released(common, n) == [], (
        "a bounded number of retries per area, never a loop"
    )
    assert set(lq.deferred_leases(common)) == {"a-1"}


def test_a_hand_enqueue_earns_the_lease_its_area_retries_again(common, checkout):
    _marker(common, {})
    _released_again(common, checkout, lq.MAX_AREA_RELEASES)
    n = _enqueue(common, ["a-1"], checkout)
    _defer(common, n, "a-1", AREA)
    assert len(lq._requeue_released(common, n)) == 1


# ---------------------------------------------------------------- the status of a deferral whose area closed (worklist #e56c7d4e)


def test_status_does_not_call_an_area_the_marker_closed_open(common, checkout):
    """`land --queue --status` kept printing "touches the open area family:ci-fixture ... (no repair item recorded)" for leases whose area the marker had dropped."""
    _marker(common, {GATE: OTHER})
    n = _released_again(common, checkout, 0)
    text = "\n".join(lq.status_lines(common))
    assert "open area %s" % AREA not in text
    assert "%s, which the green marker no longer holds open" % AREA in text
    assert "queues it again after its next batch" in text
    assert n


def test_status_names_a_closed_area_whose_retries_are_spent(common, checkout):
    _marker(common, {})
    _released_again(common, checkout, lq.MAX_AREA_RELEASES)
    text = "\n".join(lq.status_lines(common))
    assert "open area %s" % AREA not in text
    assert "no longer holds open" in text
    assert "retries" in text


def test_control_status_keeps_the_hold_of_an_area_still_open(common, checkout):
    _marker(common, {GATE: AREA})
    _released_again(common, checkout, 0)
    text = "\n".join(lq.status_lines(common))
    assert "touches the open area %s" % AREA in text
    assert "no longer holds open" not in text


def test_control_a_requeued_lease_held_on_an_area_still_open_stays_listed(common, checkout):
    _record(common, "a-1")
    _marker(common, {GATE: AREA})
    n1 = _enqueue(common, ["a-1"], checkout)
    _defer(common, n1, "a-1", OTHER)
    n2 = _enqueue(
        common,
        ["a-1"],
        checkout,
        requeued="the open area(s) %s closed" % OTHER,
        released={"a-1": OTHER},
    )
    _defer(common, n2, "a-1", AREA)
    assert lq._requeue_released(common, n2) == []


# ---------------------------------------------------------------- an open area read again on the tip


class Batches:
    """A batch that defers every lease on AREA while the marker holds it open, and lands it otherwise."""

    def __init__(self, common):
        self.common = common
        self.seen = []

    def __call__(self, entry, path):
        self.seen.append(list(entry["ids"]))
        rc = 0
        with open(path, "a", encoding="utf-8") as out:
            for lease_id in entry["ids"]:
                if AREA in lq.open_areas(self.common):
                    out.write(_hold(lease_id, AREA))
                    rc = 1
                else:
                    out.write("step picks %s rc=0\n" % lease_id)
        return rc


class Gates:
    def __init__(self, verdict):
        self.verdict = verdict
        self.ran = []

    def __call__(self, tree, gates):
        self.ran.append((str(tree), list(gates)))
        return worktree_land_run.GateRun(dict.fromkeys(gates, self.verdict), {}, 0, True, "")


def _queue(common, ids, **kw):
    return lq.enqueue(
        common,
        ids,
        "me",
        None,
        spawn=lambda _c: None,
        trailers=lambda *_: set(),
        shared=lambda *_: [],
        resolved=lambda *_: "",
        empty=lambda *_: [],
        **kw,
    )


def test_an_open_area_whose_gate_is_green_on_the_tip_closes_and_its_lease_lands(common, checkout):
    _record(common, "a-1")
    _marker(common, {GATE: AREA})
    _queue(common, ["a-1"])
    batches, gates = Batches(common), Gates("ok")
    assert lq.drain(common, batches, lambda _e, _p: 0, run_gates=gates) == 0
    assert gates.ran == [(str(checkout), [GATE])], "the open gate is read once in the checkout"
    assert lq.open_areas(common) == set(), "the green gate leaves the marker"
    assert batches.seen == [["a-1"], ["a-1"]], "the released lease is queued again and lands"
    assert lq.deferred_leases(common) == {}
    rechecks = [ev for ev in lq._events(common) if ev.get("event") == "recheck"]
    assert [(ev["area"], ev["closed"], ev["ok"]) for ev in rechecks] == [(AREA, True, [GATE])]
    assert rechecks[0]["head"] == _git(checkout, "rev-parse", "HEAD")


def test_control_an_open_area_whose_gate_stays_red_keeps_its_lease_deferred(common):
    _record(common, "a-1")
    _marker(common, {GATE: AREA})
    _queue(common, ["a-1"])
    batches, gates = Batches(common), Gates("fail")
    assert lq.drain(common, batches, lambda _e, _p: 0, run_gates=gates) == 0
    assert lq.open_areas(common) == {AREA}
    assert batches.seen == [["a-1"]]
    assert set(lq.deferred_leases(common)) == {"a-1"}
    rechecks = [ev for ev in lq._events(common) if ev.get("event") == "recheck"]
    assert [(ev["area"], ev["closed"], ev["red"]) for ev in rechecks] == [
        (AREA, False, ["%s fail" % GATE])
    ]
    # Another batch at the same HEAD reads nothing again: one read per area per tip.
    _record(common, "b-1")
    _queue(common, ["b-1"])
    lq.drain(common, batches, lambda _e, _p: 0, run_gates=gates)
    assert len(gates.ran) == 1, gates.ran


def test_control_an_area_with_a_repair_entry_in_flight_is_not_read_again(common, checkout):
    _record(common, "a-1")
    _marker(common, {GATE: AREA})
    n = _enqueue(common, ["a-1"], checkout)
    _defer(common, n, "a-1", AREA)
    _enqueue(common, ["r-1"], checkout, repair=AREA, repairs=[AREA])
    gates = Gates("ok")
    assert lq._recheck_held_areas(common, {"root": str(checkout)}, gates) == []
    assert gates.ran == [], "the repair entry closes the area itself"


def _held_area(common, checkout):
    _record(common, "a-1")
    _marker(common, {GATE: AREA})
    n = _enqueue(common, ["a-1"], checkout)
    _defer(common, n, "a-1", AREA)


def test_an_open_area_is_not_read_while_the_checkout_holds_a_staged_change(common, checkout):
    """Review 1b938201.1: a staged change in the entry's checkout would be judged by the gates and could close an area red at the committed tip."""
    _held_area(common, checkout)
    (checkout / "x.txt").write_text("staged\n")
    _git(checkout, "add", "x.txt")
    gates = Gates("ok")
    assert lq._recheck_held_areas(common, {"root": str(checkout)}, gates) == []
    assert gates.ran == [], "no gate runs over a staged change"
    assert lq.open_areas(common) == {AREA}, "the marker keeps the area"
    assert [ev for ev in lq._events(common) if ev.get("event") == "recheck"] == []


def test_control_an_unstaged_edit_does_not_stop_the_read_as_the_land_run_tolerates_it(
    common, checkout
):
    (checkout / "tracked.txt").write_text("committed\n")
    _git(checkout, "add", "tracked.txt")
    _git(checkout, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "track")
    _held_area(common, checkout)
    (checkout / "tracked.txt").write_text("edited, not staged\n")
    assert _git(checkout, "diff", "--name-only") == "tracked.txt", "the edit is an unstaged one"
    assert _git(checkout, "diff", "--cached", "--name-only") == ""
    gates = Gates("ok")
    assert lq._recheck_held_areas(common, {"root": str(checkout)}, gates) == [AREA]
    assert len(gates.ran) == 1


def test_a_green_read_does_not_close_the_area_once_head_has_moved(common, checkout):
    """Review 1b938201.3: the HEAD-moved guard of `_close_rows` keeps a stale green from closing an area after a new commit."""
    _marker(common, {GATE: AREA})
    head = _git(checkout, "rev-parse", "HEAD")
    _git(
        checkout,
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@t",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        "moved",
    )
    gone, why = lq._close_rows(common, checkout, head, {GATE: AREA})
    assert gone == {}
    assert "moved" in why, why
    assert lq.open_areas(common) == {AREA}, "the marker still holds the area"


def test_control_a_green_read_closes_the_area_while_head_is_the_read_tip(common, checkout):
    _marker(common, {GATE: AREA})
    head = _git(checkout, "rev-parse", "HEAD")
    gone, why = lq._close_rows(common, checkout, head, {GATE: AREA})
    assert gone == {GATE: AREA}
    assert why == ""
    assert lq.open_areas(common) == set()


def test_a3e47bf8_a_close_queues_behind_a_land_holding_the_lock_instead_of_being_dropped(
    common, checkout, monkeypatch
):
    """Worklist #a3e47bf8: at 2026-12-08T17:40:29Z the re-check read check:ci-fixture-event-timestamps ok, but another land (pid 3799881) held the land lock and the close was refused at once, so the area stayed open for the next batch. The close now queues for the lock as a land does."""
    _marker(common, {GATE: AREA})
    head = _git(checkout, "rev-parse", "HEAD")
    lock = worktree_land_run.land_lock_path(checkout)
    lock.write_text("3799881 another-land\n")
    monkeypatch.setattr(worktree_land_run, "_pid_alive", lambda pid: pid == 3799881)
    slept = []

    def holder_lets_go(seconds):
        slept.append(seconds)
        lock.unlink(missing_ok=True)

    monkeypatch.setattr(worktree_land_run, "LOCK_SLEEP", holder_lets_go)
    gone, why = lq._close_rows(common, checkout, head, {GATE: AREA})
    assert (gone, why) == ({GATE: AREA}, ""), why
    assert slept, "the close waited for the lock"
    assert lq.open_areas(common) == set()
    assert not lock.exists(), "the close lets the lock go"


def test_a3e47bf8_control_a_lock_still_held_after_the_wait_refuses_and_names_it(
    common, checkout, monkeypatch
):
    _marker(common, {GATE: AREA})
    head = _git(checkout, "rev-parse", "HEAD")
    lock = worktree_land_run.land_lock_path(checkout)
    lock.write_text("3799881 another-land\n")
    monkeypatch.setattr(worktree_land_run, "_pid_alive", lambda pid: pid == 3799881)
    monkeypatch.setattr(lq, "CLOSE_WAIT", 0.0)
    gone, why = lq._close_rows(common, checkout, head, {GATE: AREA})
    assert gone == {}
    assert "3799881" in why, why
    assert lq.open_areas(common) == {AREA}
    assert lock.exists(), "another land's lock is never removed"


def test_an_open_area_with_green_gates_and_no_held_lease_stays_open_without_the_recheck_verb(
    common, checkout
):
    """Worklist a43284ad: nothing reads such an area again, and no commit can carry `Land-Repair:` for it."""
    _marker(common, {GATE: AREA})
    gates = Gates("ok")
    assert lq._recheck_held_areas(common, {"root": str(checkout)}, gates) == []
    assert gates.ran == []
    assert lq.open_areas(common) == {AREA}


def test_the_recheck_verb_closes_an_open_area_whose_gates_are_green_at_the_tip(
    common, checkout, capsys
):
    _marker(common, {GATE: AREA})
    gates = Gates("ok")
    assert lq.cmd_recheck(common, AREA, run_gates=gates, root=checkout) == 0
    assert lq.open_areas(common) == set(), "the marker no longer holds the area"
    tip = _git(checkout, "rev-parse", "HEAD")
    out = capsys.readouterr().out
    assert "closed" in out, out
    assert tip in out, out
    assert "%s=ok" % GATE in out, out
    assert [ev["area"] for ev in lq._events(common) if ev.get("event") == "recheck"] == [AREA]


def test_control_the_recheck_verb_keeps_an_area_open_while_a_gate_is_red(common, checkout):
    _marker(common, {GATE: AREA})
    assert lq.cmd_recheck(common, AREA, run_gates=Gates("fail"), root=checkout) == 1
    assert lq.open_areas(common) == {AREA}


def test_the_recheck_verb_reads_again_at_a_tip_already_read(common, checkout):
    _marker(common, {GATE: AREA})
    assert lq.cmd_recheck(common, AREA, run_gates=Gates("fail"), root=checkout) == 1
    assert lq.cmd_recheck(common, AREA, run_gates=Gates("ok"), root=checkout) == 0
    assert lq.open_areas(common) == set()


def test_the_recheck_flag_stands_alone_and_needs_an_area(common, monkeypatch):
    """Review a7ee794c.1: the `--recheck` arm of `cmd_queue` refuses every companion and a missing area."""
    _marker(common, {GATE: AREA})
    gates = Gates("ok")
    monkeypatch.setattr(lq, "default_candidate_gates", gates)
    assert lq.cmd_queue(["--queue", "--recheck"], "me", common) == 1
    assert lq.cmd_queue(["--queue", "--recheck", "--keep"], None, common) == 1
    assert lq.cmd_queue(["--queue", "--recheck", AREA, "lease-1"], None, common) == 1
    assert lq.cmd_queue(["--queue", "--recheck", AREA, "--repair", AREA], None, common) == 1
    assert lq.cmd_queue(["--queue", "--recheck", AREA, "--then", "proof-cycle"], None, common) == 1
    assert lq.cmd_queue(["--queue", "--recheck", AREA, "--task", "t"], None, common) == 1
    assert lq.cmd_queue(["--queue", "--recheck", AREA, "--keep"], None, common) == 1
    assert lq.cmd_queue(["--queue", "--recheck", AREA], "me", common) == 1
    assert gates.ran == [], "no refused form runs a gate"
    assert lq.open_areas(common) == {AREA}
    assert lq.cmd_queue(["--queue", "--recheck", AREA], None, common) == 0
    assert lq.open_areas(common) == set()


def test_the_recheck_verb_prints_only_the_lines_this_run_wrote(common, checkout, capsys):
    """Review a7ee794c.2: an earlier run's verdict is not shown as this run's when a repair entry in flight makes this run read nothing."""
    _marker(common, {GATE: AREA})
    lq._drainer_log(common, "recheck: the open area %s read again at oldtip: still open" % AREA)
    capsys.readouterr()
    _queue(common, ["r-1"], repair=AREA)
    assert lq.cmd_recheck(common, AREA, run_gates=Gates("ok"), root=checkout) == 1
    assert "oldtip" not in capsys.readouterr().out


def test_the_drainer_log_creates_its_directory(common):
    """Review a7ee794c.3."""
    assert not (common / lq.LOG_DIR).exists()
    lq._drainer_log(common, "hello")
    assert "hello" in (common / lq.LOG_DIR / lq.DRAINER_LOG).read_text()


def test_the_drainer_log_degrades_to_a_warning_when_its_directory_cannot_be_made(common, capsys):
    """Review d45fbebf.3: the warning is emitted, not only a missing raise."""
    (common / lq.LOG_DIR).write_text("a file where the directory belongs\n")
    lq._drainer_log(common, "hello")  # must not raise
    assert "cannot be written" in capsys.readouterr().err


def test_the_recheck_verb_prints_no_line_another_process_appended(common, checkout, capsys):
    """Review d45fbebf.1: a recheck line a concurrent drainer (another pid) appends meanwhile is not this run's."""
    _marker(common, {GATE: AREA})

    def gates(tree, names):
        lq._log_dir(common).mkdir(parents=True, exist_ok=True)
        with open(lq._log_dir(common) / lq.DRAINER_LOG, "a", encoding="utf-8") as out:
            out.write("2026-12-13T00:00:00Z pid 1 recheck: the open area other read again\n")
        return Gates("ok")(tree, names)

    assert lq.cmd_recheck(common, AREA, run_gates=gates, root=checkout) == 0
    out = capsys.readouterr().out
    assert "pid %d" % lq.os.getpid() in out, out
    assert "pid 1 " not in out, out


def test_the_recheck_verb_prints_every_line_of_a_run_over_all_areas(common, checkout, capsys):
    """Review d45fbebf.2: no cap on the lines; `all` over six areas prints six verdicts."""
    _marker(common, {"check:g%d" % i: "area:a%d" % i for i in range(6)})
    assert lq.cmd_recheck(common, "all", run_gates=Gates("ok"), root=checkout) == 0
    assert capsys.readouterr().out.count(" recheck: the open area ") == 6


def test_the_recheck_verb_names_a_drainer_log_it_cannot_read(common, checkout, capsys):
    """Review d45fbebf.2/.3 sweep: a log the verb cannot read back is said on stderr, not printed as an empty verdict."""
    _marker(common, {GATE: AREA})
    (common / lq.LOG_DIR / lq.DRAINER_LOG).mkdir(parents=True)
    lq.cmd_recheck(common, AREA, run_gates=Gates("ok"), root=checkout)
    assert "cannot be read" in capsys.readouterr().err


# ---------------------------------------------------------------- LS5: the dependency requeue (PLAN-land-queue-speed.md)


def _defer_on(common, n, lease_id, dependency):
    why = lq.land_delta.dependency_line(
        lease_id, dependency, lq.land_delta.UNLANDED_ELSEWHERE
    ).split("lease %s: " % lease_id, 1)[1]
    lq._append(common, {"event": "deferred", "n": n, "id": lease_id, "why": why})
    lq._append(common, {"event": "batch", "n": n, "rc": 1})
    lq._append(common, {"event": "done", "n": n, "rc": 1, "why": ""})


def _landed(common, n, lease_id):
    lq._append(common, {"event": "landed", "n": n, "id": lease_id})


def test_a_lease_waiting_on_a_dependency_is_queued_again_once_it_lands(common, checkout):
    _record(common, "a-1", "b-1")
    _marker(common, {})
    n1 = _enqueue(common, ["b-1"], checkout)
    _defer_on(common, n1, "b-1", "a-1")
    assert lq._requeue_released(common, n1) == [], "a-1 has not landed yet"
    _landed(common, n1 + 1, "a-1")
    made = lq._requeue_released(common, n1 + 1)
    assert len(made) == 1
    entry = lq.fold(common)[made[0]]
    assert entry["ids"] == ["b-1"]
    assert "the lease(s) it depends on landed (a-1)" in entry["requeued"]
    assert lq._requeue_released(common, n1 + 1) == [], "one requeue per release"


def test_a_lease_whose_dependency_the_queue_saw_and_gc_collected_counts_it_as_landed(
    common, checkout
):
    _record(common, "b-1")
    _marker(common, {})
    _enqueue(common, ["gone-1"], checkout)
    n1 = _enqueue(common, ["b-1"], checkout)
    _defer_on(common, n1, "b-1", "gone-1")
    assert len(lq._requeue_released(common, n1)) == 1


def test_control_a_dependency_the_queue_never_saw_releases_nothing(common, checkout):
    """A mistyped `Depends-On-Lease` id has no record either, yet it never landed (review 6146c067.3)."""
    _record(common, "b-1")
    _marker(common, {})
    n1 = _enqueue(common, ["b-1"], checkout)
    _defer_on(common, n1, "b-1", "typo-1")
    assert lq._requeue_released(common, n1) == []


def test_an_unreadable_trailer_read_falls_back_to_the_deferral_text(common, checkout, monkeypatch):
    """Review 6146c067.1: the fallback to the deferral text is what releases the lease when the trailers cannot be read."""
    _record(common, "a-1", "b-1")
    _marker(common, {})
    monkeypatch.setattr(lq, "_lease_dependencies", lambda _common, _id: set())
    n1 = _enqueue(common, ["b-1"], checkout)
    _defer_on(common, n1, "b-1", "a-1")
    _landed(common, n1 + 1, "a-1")
    made = lq._requeue_released(common, n1 + 1)
    assert len(made) == 1
    assert "landed (a-1)" in lq.fold(common)[made[0]]["requeued"]


def test_control_a_lease_with_another_unlanded_dependency_stays_deferred(
    common, checkout, monkeypatch
):
    _record(common, "a-1", "b-1", "c-1")
    _marker(common, {})
    monkeypatch.setattr(lq, "_lease_dependencies", lambda _common, _id: {"a-1", "c-1"})
    n1 = _enqueue(common, ["b-1"], checkout)
    _defer_on(common, n1, "b-1", "a-1")
    _landed(common, n1 + 1, "a-1")
    assert lq._requeue_released(common, n1 + 1) == [], "c-1 is still unlanded"


def test_an_unreadable_trailer_read_is_written_to_the_drainer_log(common, monkeypatch):
    """Review adf5e810.1: the except branch of `_lease_dependencies` names the failure before the deferral text stands in."""

    def boom(_common, _ids):
        raise RuntimeError("lease tree gone")

    monkeypatch.setattr(lq, "lease_group_inputs", boom)
    logged = []
    monkeypatch.setattr(lq, "_drainer_log", lambda _common, text: logged.append(text))
    assert lq._lease_dependencies(common, "b-1") == set()
    assert logged == [
        "dependency requeue of b-1 reads its trailers from the deferral text: RuntimeError: lease tree gone"
    ]
