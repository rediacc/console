#!/usr/bin/env python3
"""Controls for the land-queue wait of a `[>]` item leased to `worker:land:<lease>`.

    python3 .claude/hooks/stop/test-landwait.py

Auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py. An item whose work waits in the landing queue stays in flight past its `until` stamp while the queue lists the lease as pending or running with a live drainer, or as deferred; it fails closed once the lease lands, is held never-land or leaves the queue, or once the drainer that would run its entry is dead, and when the queue cannot be read the `until` stamp decides. The roster reads the same stamp: a stamped item is not an open item there. Nothing here touches the real store or queue: the fold is built in memory and the queue reader is a fake.
"""

import atexit
import importlib.util
import os
import pathlib
import shutil
import tempfile

import wl_landqueue as LQ
import wl_roster as R
import wl_store as S

# ONE PRIVATE TMPDIR (the hook modules read it at call time): a standalone suite leaves nothing in the shared one (test_hooks_delegates orphan_control).
_SCRATCH = tempfile.mkdtemp(prefix="landwait-")
atexit.register(shutil.rmtree, _SCRATCH, True)
os.environ["TMPDIR"] = _SCRATCH
tempfile.tempdir = _SCRATCH

_CI = pathlib.Path(__file__).resolve().parents[3] / ".ci" / "rediacc_ci"


def _by_file(name):
    spec = importlib.util.spec_from_file_location(name, _CI / ("%s.py" % name))
    if spec is None or spec.loader is None:
        raise SystemExit("%s: .ci/rediacc_ci/%s.py is missing" % (__file__, name))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_REPO = str(pathlib.Path(__file__).resolve().parents[3])
controls = _by_file("controls")
T = controls.Controls("landwait", floor=24)
check = T.check

ME = "deadbeef"
SID = "deadbeef-1111-2222-3333-444444444444"
EXPIRED = "2020-01-01T00:00Z"


class Fold:
    def __init__(self, recs):
        self.items = recs
        self.by_id = {r["id"]: r for r in recs}


def land_item(rid, lease, until=EXPIRED):
    text = "finish the thing"
    line = "- [>] (%s) %s until:%s worker:land:%s" % (ME, text, until, lease)
    return {
        "id": rid,
        "state": ">",
        "owner": ME,
        "text": text,
        "basetext": text,
        "line": line,
        "worker": "land:%s" % lease,
        "first": "2026-10-08T00:00Z",
        "upd": "2026-10-08T00:00Z",
    }


def classify(recs, land_waiting):
    fold = Fold(recs)
    got = S.classify_items(fold, SID, land_waiting=land_waiting)
    return got, fold


def ids(rows):
    return [r["id"] for r in rows]


# A deferred lease keeps its expired item in flight.
got, _ = classify([land_item("a1a1a1a1", "d778be9d-1")], lambda: {"d778be9d-1"})
check("deferred lease: the expired item is not open", got[0], [])
check("deferred lease: it stays in flight", ids(got[3]), ["a1a1a1a1"])
check("deferred lease: it is stamped land-waiting", got[3][0].get("land_waiting"), True)

# Controls: the same item is flagged once the lease is not queued, and an item of another lease is flagged.
got, _ = classify([land_item("a1a1a1a1", "d778be9d-1")], set)
check("lease left the queue: the item fails closed", len(got[0]), 1)
check("lease left the queue: nothing in flight", got[3], [])
got, _ = classify([land_item("a1a1a1a1", "d778be9d-1")], lambda: {"d778be9d-2"})
check("another lease queued: the item fails closed", len(got[0]), 1)

# Unreadable queue: the until stamp decides.
got, _ = classify([land_item("a1a1a1a1", "d778be9d-1")], lambda: None)
check("unreadable queue: expired until fails closed", len(got[0]), 1)
got, _ = classify([land_item("a1a1a1a1", "d778be9d-1", until="2099-01-01T00:00Z")], lambda: None)
check("unreadable queue: a still-invalid far until stays invalid", len(got[0]), 1)
got, _ = classify([land_item("a1a1a1a1", "d778be9d-1")], None)
check("no reader given: expired until fails closed", len(got[0]), 1)


def boom():
    raise OSError("queue unreadable")


got, _ = classify([land_item("a1a1a1a1", "d778be9d-1")], boom)
check("reader raises: expired until fails closed", len(got[0]), 1)

# A non-land worker is untouched by the queue.
other = land_item("b2b2b2b2", "x")
other["worker"] = "someagent"
other["line"] = other["line"].replace("worker:land:x", "worker:someagent")
got, _ = classify([other], lambda: {"x", "someagent"})
check("a non-land worker: still fails closed", len(got[0]), 1)

# land_waiting reads the queue's own readers: queued and deferred count, a hold and a landed lease do not.


class FakeQueue:
    def __init__(self, queued, deferred, drainer=True):
        self._q, self._d, self._alive = queued, deferred, drainer

    def queued_ids(self, _common):
        return set(self._q)

    def set_aside_ids(self, _common):
        return set()

    def deferred_leases(self, _common):
        return dict(self._d)

    def _drainer_alive(self, _common):
        return self._alive


def waiting_with(fake):
    saved = LQ._land_queue
    LQ._land_queue = lambda: fake
    try:
        return LQ.land_waiting("/nonexistent")
    finally:
        LQ._land_queue = saved


got_set = waiting_with(
    FakeQueue(
        {"q1"},
        {
            "d1": {"why": "pick conflict in a.py"},
            "h1": {"why": LQ.HELD_DEFERRAL + "an item"},
        },
    )
)
check("land_waiting: queued lease counts", "q1" in got_set, True)
check("land_waiting: deferred lease counts", "d1" in got_set, True)
check("land_waiting: a held-never-land deferral does not count", "h1" in got_set, False)
check("land_waiting: a lease the queue does not list does not count", "z9" in got_set, False)

# A queue entry waits on the drainer that runs it, exactly as `covered` reads it: with the drainer dead nothing runs the entry, so its item fails closed; a deferral is not the drainer's and still counts.
dead = waiting_with(FakeQueue({"q1"}, {"d1": {"why": "pick conflict in a.py"}}, drainer=False))
check("land_waiting: a queued lease with a dead drainer does not count", "q1" in dead, False)
check("land_waiting: a deferred lease with a dead drainer still counts", "d1" in dead, True)
alive = waiting_with(FakeQueue({"q1"}, {}, drainer=True))
check("land_waiting: control, a queued lease with a live drainer counts", "q1" in alive, True)

# The roster reads the stamp classify_items leaves: an expired `land:<lease>` item stamped land-waiting is not open work in hand; the same item unstamped is.


def roster_open(stamped):
    rec = land_item("c3c3c3c3", "d778be9d-1")
    if stamped:
        rec["land_waiting"] = True
    where = tempfile.mkdtemp(prefix="landwait-roster-")
    atexit.register(shutil.rmtree, where, ignore_errors=True)
    v = R.roster(
        {"cwd": where, "session_id": SID, "background_tasks": []},
        Fold([rec]),
        SID,
        state_doc={},
        cwd=where,
    )
    return v["open"], [i for i, _w, _why in v["unknown"]], [i for i, _w, _c in v["covered"]]


opened, unknown, covered = roster_open(True)
check("roster: a land-waiting expired item is not open", opened, [])
check("roster: a land-waiting expired item is covered by its land worker, not unknown", unknown, [])
check("roster: a land-waiting expired item reads covered", covered, ["c3c3c3c3"])
opened, unknown, covered = roster_open(False)
check("roster: control, the same item unstamped is open", opened, ["c3c3c3c3"])
check("roster: control, the unstamped item is under no worker", unknown, [])


class BrokenQueue(FakeQueue):
    def queued_ids(self, _common):
        raise RuntimeError("events unreadable")


saved = LQ._land_queue
LQ._land_queue = lambda: BrokenQueue((), {})
try:
    check(
        "land_waiting_at: an unreadable queue reads as None",
        LQ.land_waiting_at("/nonexistent"),
        None,
    )
    try:
        LQ.land_waiting("/nonexistent")
        raised = False
    except RuntimeError:
        raised = True
    check("land_waiting: a reader failure propagates to the caller", raised, True)

    # The Stop hook's second net for a drainer whose watchdog died with it: `revive` asks the queue's own revive_drainer with the common dir and passes its line through.
    asked: list = []

    class _Revive:
        @staticmethod
        def revive_drainer(common):
            asked.append(common)
            return "drainer: was not running with 2 entries owed (7 8); started again"

    LQ._land_queue = lambda: _Revive
    check(
        "revive: the queue's revive line is passed through",
        LQ.revive("/c"),
        "drainer: was not running with 2 entries owed (7 8); started again",
    )
    check("revive: the common dir reaches revive_drainer", asked, ["/c"])

    class _Quiet:
        @staticmethod
        def revive_drainer(_common):
            return ""

    LQ._land_queue = lambda: _Quiet
    check("revive: a live drainer gives the empty line every stop sees", LQ.revive("/c"), "")

    class _Broken:
        @staticmethod
        def revive_drainer(_common):
            raise OSError("queue log unreadable")

    LQ._land_queue = lambda: _Broken
    check(
        "revive_note: a raise is named as a note, never raised",
        LQ.revive_note(_REPO),
        "drainer: the revive check raised OSError: queue log unreadable",
    )

    class _Revived:
        @staticmethod
        def revive_drainer(_common):
            return "drainer: started again"

    LQ._land_queue = lambda: _Revived
    check(
        "revive_note: a root with no git dir is named, never raised",
        LQ.revive_note(_SCRATCH).startswith("drainer: the revive check could not run: no git dir"),
        True,
    )
    check(
        "revive_note: the revive line reaches the note",
        LQ.revive_note(_REPO),
        "drainer: started again",
    )
    # The worktree check's guard: an import failure of the queue reader is a note, never a raise (review 10b8d3e0.2).
    import sys as _sys

    import wl_checks

    _saved_mod = _sys.modules.get("wl_landqueue")
    _modules: dict = _sys.modules
    _modules["wl_landqueue"] = None  # makes `import wl_landqueue` raise ImportError
    try:
        line = wl_checks.revive_line(_REPO)
    finally:
        # Restore only what was there: a None entry would make every later import fail (review 482f1963.1).
        if _saved_mod is None:
            _sys.modules.pop("wl_landqueue", None)
        else:
            _sys.modules["wl_landqueue"] = _saved_mod
    check(
        "revive_line: an import failure is named as a note",
        line.startswith("drainer: the revive check could not run: ModuleNotFoundError"),
        True,
    )
    LQ._land_queue = lambda: _Revived
    check(
        "revive_line: the revive note passes through",
        wl_checks.revive_line(_REPO),
        "drainer: started again",
    )
finally:
    LQ._land_queue = saved

T.exit()
