"""A lease the red limit holds whose changes name a file of the area's brief is tried as that area's repair (worklist #3908f2ee).

On 2026-12-08 batch 778 deferred lease d778be9d-1016 behind family:ci-swallowed though its commit fixed the one swallowed handler keeping `check:ci-swallowed-failures` red, and lease d778be9d-997 behind plan:PLAN-run-animations.md, whose reds it fixed; each needed a hand `land --queue <id> --repair <area>`. The drainer now runs the area's gates over such a lease on the tip and queues it as the repair only when they read green. Lease ids, areas, gates and paths here are synthetic."""

from __future__ import annotations

import json
import subprocess

import pytest

from rediacc_ci.dev import land_delta, worktree_land_run
from rediacc_ci.dev import land_queue as lq

AREA = "family:ci-x"
GATE = "check:ci-x-gate"
FIX = "tools/fix.py"


@pytest.fixture(autouse=True)
def _no_ambient_forwarded_names(monkeypatch):
    for name in lq.forwarded_env_names():
        monkeypatch.delenv(name)


@pytest.fixture(autouse=True)
def _no_real_push(monkeypatch):
    class NoPush:
        def __getattr__(self, name):
            raise AssertionError("no full check run here (%s)" % name)

    monkeypatch.setattr(lq, "CiQuickPush", NoPush)
    monkeypatch.setattr(lq, "default_floor", lambda _tree: (0, ""))
    monkeypatch.setattr(lq, "default_canary", lambda _entry: (0, ""))


@pytest.fixture
def common(tmp_path, monkeypatch):
    path = tmp_path / "git-common"
    path.mkdir()
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: checkout)
    return path


def _git(cwd, *args):
    return subprocess.run(
        ["git", "-C", str(cwd), *args], check=True, capture_output=True, text=True
    ).stdout.strip()


def _lease(common, tmp_path, lease_id, *files):
    """A lease tree whose one commit beyond its base changes `files`, and its record."""
    tree = tmp_path / lease_id
    tree.mkdir()
    _git(tree, "init", "-q")
    ident = ("-c", "user.name=t", "-c", "user.email=t@t")
    _git(tree, *ident, "commit", "-q", "--allow-empty", "-m", "base")
    base = _git(tree, "rev-parse", "HEAD")
    for name in files:
        (tree / name).parent.mkdir(parents=True, exist_ok=True)
        (tree / name).write_text("fixed\n", encoding="utf-8")
    _git(tree, "add", "-A")
    _git(tree, *ident, "commit", "-q", "-m", "fix")
    (common / lq.RECORD_DIR).mkdir(exist_ok=True)
    (common / lq.RECORD_DIR / ("%s.json" % lease_id)).write_text(
        json.dumps({"path": str(tree), "base": {".": base}}), encoding="utf-8"
    )
    return tree


def _open(common, files=(FIX,), findings="none read from the report"):
    """The marker with AREA open under GATE, and AREA's brief naming `files`."""
    (common / worktree_land_run.GREEN_MARKER).write_text(
        json.dumps({"sha": "", "known": {}, "open_delta": {GATE: AREA}})
    )
    folder = common / worktree_land_run.BRIEFS_DIR
    folder.mkdir(exist_ok=True)
    (folder / "family-ci-x.md").write_text(
        "repair brief: area %s\ngates: %s\nfindings %s: %s\nfiles: %s\nrerun: npm run ci -- --only %s\n"
        % (AREA, GATE, GATE, findings, ", ".join(files), GATE),
        encoding="utf-8",
    )


def _hold(lease_id):
    return (
        "deferred: lease %s touches the open area %s (gate(s) %s) and waits for that area's repair batch (no repair item recorded); the trailer `Land-Repair: %s` admits a repair lease\n"
        % (lease_id, AREA, GATE, AREA)
    )


class Batches:
    """A batch that defers every lease on AREA while it is open, unless the entry flags the lease as AREA's repair: that lease lands and, when `closes`, the marker's AREA closes."""

    def __init__(self, common, closes=True, during=None):
        self.common, self.closes, self.during = common, closes, during
        self.seen = []

    def __call__(self, entry, path):
        self.seen.append(entry)
        if self.during is not None:
            self.during(len(self.seen))
        rc = 0
        with open(path, "a", encoding="utf-8") as out:
            for lease_id in entry["ids"]:
                if entry["flagged_repairs"].get(lease_id) == AREA or AREA not in lq.open_areas(
                    self.common
                ):
                    out.write("step picks %s rc=0\n" % lease_id)
                    if self.closes:
                        (self.common / worktree_land_run.GREEN_MARKER).write_text(
                            json.dumps({"sha": "", "known": {}, "open_delta": {}})
                        )
                else:
                    out.write(_hold(lease_id))
                    rc = 1
        return rc


class Probe:
    """The candidate seams: a refresh that answers rc 0 and a gate run with the scripted verdicts, each call recorded."""

    def __init__(self, verdicts, finished=True, refresh_rc=0):
        self.verdicts, self.finished, self.refresh_rc = verdicts, finished, refresh_rc
        self.refreshed, self.ran = [], []

    def refresh(self, _entry, lease_id, _path):
        self.refreshed.append(lease_id)
        return self.refresh_rc, "" if self.refresh_rc == 0 else "refused: conflicts in: x"

    def gates(self, tree, gates):
        self.ran.append((tree.name, list(gates)))
        return worktree_land_run.GateRun(
            dict(self.verdicts),
            {GATE: ("tools/other.py:3",)} if self.verdicts.get(GATE) == "fail" else {},
            0 if self.verdicts.get(GATE) == "ok" else 1,
            self.finished,
            "" if self.finished else "was killed (rc 137)",
        )


def _drain(common, batches, probe, monkeypatch):
    # The gate seam goes in through the module default, so a control also runs against a drain that has no such seam.
    monkeypatch.setattr(lq, "default_candidate_gates", probe.gates, raising=False)
    return lq.drain(common, batches, lambda _e, _p: 0, run_refresh=probe.refresh)


def _enqueue(common, ids, me="me", **kw):
    return lq.enqueue(
        common,
        ids,
        me,
        None,
        spawn=lambda _c: None,
        trailers=lambda *_: set(),
        shared=lambda *_: [],
        **kw,
    )


def _candidates(common):
    return [ev for ev in lq._events(common) if ev.get("event") == "candidate"]


def test_a_held_lease_changing_the_briefs_file_whose_gates_read_green_lands_as_the_repair(
    common, tmp_path, monkeypatch
):
    _open(common)
    _lease(common, tmp_path, "fix-1", FIX)
    _enqueue(common, ["fix-1"])
    batches, probe = Batches(common), Probe({GATE: "ok"})
    assert _drain(common, batches, probe, monkeypatch) == 0
    assert [e["ids"] for e in batches.seen] == [["fix-1"], ["fix-1"]], (
        "the held lease is queued again as the repair and lands in the next batch"
    )
    assert batches.seen[1]["flagged_repairs"] == {"fix-1": AREA}
    entry = lq.fold(common)[2]
    assert (entry["repair"], entry["repairs"]) == (AREA, [AREA])
    assert "entry 1 held it on %s" % AREA in entry["candidate"]
    assert probe.refreshed == ["fix-1"], "the lease is moved onto the live tip before its run"
    assert probe.ran == [("fix-1", [GATE])], "the area's gates run in the lease tree"
    assert [ev["ok"] for ev in _candidates(common)] == [True]
    assert lq.open_areas(common) == set(), "the repair batch closed the area"
    assert lq.deferred_leases(common) == {}
    log = (common / lq.LOG_DIR / "1.candidate.log").read_text(encoding="utf-8")
    assert (
        "lease fix-1 changes %s, which the brief or the gates of the open area %s name"
        % (FIX, AREA)
        in log
    )
    assert "queued as that area's repair" in log


def test_a_finding_key_naming_the_leases_path_makes_it_a_candidate_too(
    common, tmp_path, monkeypatch
):
    _open(common, files=("tools/unrelated.py",), findings="%s:12:swallowed" % FIX)
    _lease(common, tmp_path, "fix-1", FIX)
    _enqueue(common, ["fix-1"])
    probe = Probe({GATE: "ok"})
    _drain(common, Batches(common), probe, monkeypatch)
    assert probe.ran == [("fix-1", [GATE])]


def test_control_a_candidate_whose_gate_stays_red_stays_deferred_naming_the_red(
    common, tmp_path, monkeypatch
):
    _open(common)
    _lease(common, tmp_path, "fix-1", FIX)
    _enqueue(common, ["fix-1"])
    batches, probe = Batches(common), Probe({GATE: "fail"})
    _drain(common, batches, probe, monkeypatch)
    assert [e["ids"] for e in batches.seen] == [["fix-1"]], "nothing is queued for a red try"
    why = lq.deferred_leases(common)["fix-1"]["why"]
    assert why.startswith("touches the open area %s " % AREA), (
        "the hold reason leads, so the requeue still reads the area"
    )
    assert (
        "tried as the repair of %s: still red over its pick on the tip: %s fail" % (AREA, GATE)
        in why
    )
    assert "findings: tools/other.py:3" in why
    assert [ev["ok"] for ev in _candidates(common)] == [False]
    assert lq.open_areas(common) == {AREA}
    assert lq.failed_candidates(common) == {("fix-1", AREA)}
    _enqueue(common, ["fix-1"])
    assert lq.failed_candidates(common) == set(), "a hand enqueue earns the lease a new try"


def test_a_green_candidate_the_batch_defers_again_on_the_same_area_is_not_tried_again(
    common, tmp_path, monkeypatch
):
    _open(common)
    _lease(common, tmp_path, "fix-1", FIX)
    _enqueue(common, ["fix-1"])
    seen = []

    def always_holds(entry, path):
        seen.append(entry)
        assert len(seen) < 6, "the lease is tried and queued again and again"
        with open(path, "a", encoding="utf-8") as out:
            out.writelines(_hold(lease_id) for lease_id in entry["ids"])
        return 1

    probe = Probe({GATE: "ok"})
    _drain(common, always_holds, probe, monkeypatch)
    assert [e["ids"] for e in seen] == [["fix-1"], ["fix-1"]], "one try, one repair batch"
    assert probe.ran == [("fix-1", [GATE])]
    assert lq.failed_candidates(common) == {("fix-1", AREA)}
    _enqueue(common, ["fix-1"])
    assert lq.failed_candidates(common) == set(), "a hand enqueue earns the lease a new try"


def test_control_a_green_try_of_one_area_does_not_spend_a_fresh_area(common):
    _open(common)
    lq._append(common, {"event": "candidate", "n": 1, "id": "fix-1", "area": AREA, "ok": True})
    assert lq.failed_candidates(common) == set(), "a green try not yet deferred again is not spent"
    lq._append(
        common,
        {
            "event": "deferred",
            "n": 2,
            "id": "fix-1",
            "why": "touches the open area other-area (gate(s) g) x",
        },
    )
    assert lq.failed_candidates(common) == set(), "a deferral on a fresh area is one try for it"


def test_control_a_killed_or_unnamed_gate_run_is_no_green(common, tmp_path, monkeypatch):
    _open(common)
    _lease(common, tmp_path, "fix-1", FIX)
    _enqueue(common, ["fix-1"])
    batches = Batches(common)
    _drain(common, batches, Probe({GATE: "ok"}, finished=False), monkeypatch)
    assert [e["ids"] for e in batches.seen] == [["fix-1"]]
    assert "was killed (rc 137)" in lq.deferred_leases(common)["fix-1"]["why"]


def test_control_a_refresh_that_fails_keeps_the_lease_deferred_and_runs_no_gate(
    common, tmp_path, monkeypatch
):
    _open(common)
    _lease(common, tmp_path, "fix-1", FIX)
    _enqueue(common, ["fix-1"])
    probe = Probe({GATE: "ok"}, refresh_rc=1)
    _drain(common, Batches(common), probe, monkeypatch)
    assert probe.ran == []
    assert "its refresh onto the live tip exited 1" in lq.deferred_leases(common)["fix-1"]["why"]


def test_control_a_held_lease_touching_an_unrelated_file_is_no_candidate(
    common, tmp_path, monkeypatch
):
    _open(common)
    _lease(common, tmp_path, "docs-1", "docs/page.md")
    _enqueue(common, ["docs-1"])
    batches, probe = Batches(common), Probe({GATE: "ok"})
    _drain(common, batches, probe, monkeypatch)
    assert [e["ids"] for e in batches.seen] == [["docs-1"]]
    assert (probe.refreshed, probe.ran) == ([], [])
    assert _candidates(common) == []
    assert "tried as the repair" not in lq.deferred_leases(common)["docs-1"]["why"]


def test_control_an_area_with_a_repair_in_flight_tries_no_candidate(common, tmp_path, monkeypatch):
    _open(common)
    _lease(common, tmp_path, "fix-1", FIX)
    _lease(common, tmp_path, "rep-1", "tools/repair.py")

    def queue_repair(count):
        if count == 1:
            _enqueue(common, ["rep-1"], "other", repair=AREA)

    _enqueue(common, ["fix-1"])
    batches, probe = Batches(common, during=queue_repair), Probe({GATE: "ok"})
    _drain(common, batches, probe, monkeypatch)
    assert (probe.refreshed, probe.ran) == ([], []), "the queued repair entry covers the area"
    assert batches.seen[1]["ids"] == ["rep-1"]


def test_at_most_one_candidate_is_tried_per_area_per_batch(common, tmp_path, monkeypatch):
    _open(common)
    _lease(common, tmp_path, "fix-1", FIX)
    _lease(common, tmp_path, "fix-2", FIX)
    _enqueue(common, ["fix-1", "fix-2"])
    probe = Probe({GATE: "fail"})
    _drain(common, Batches(common), probe, monkeypatch)
    assert probe.ran == [("fix-1", [GATE])], "the first held lease is the area's one try"
    assert "tried as the repair" not in lq.deferred_leases(common)["fix-2"]["why"]


def _lock(row):
    """The gate lock of the entry's checkout (`paths.repo_root`, the fixture's `checkout`) with one row."""
    path = lq.paths.repo_root() / "scripts/ci-runner/gates.lock.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps([row]), encoding="utf-8")


GATE_ROW = {"id": GATE, "paths": ["scripts/**"], "leaves": ["scripts/gates/check-x.ts"]}


def test_a_lease_changing_the_failing_gates_own_input_is_tried_as_the_repair(
    common, tmp_path, monkeypatch
):
    """Worklist #db435d69: the brief names only tools/fix.py, the lease edits the gate's script."""
    _open(common)
    _lock(GATE_ROW)
    _lease(common, tmp_path, "gate-1", "scripts/gates/check-x.ts")
    _enqueue(common, ["gate-1"])
    probe = Probe({GATE: "ok"})
    batches = Batches(common)
    _drain(common, batches, probe, monkeypatch)
    assert probe.ran == [("gate-1", [GATE])]
    assert batches.seen[1]["flagged_repairs"] == {"gate-1": AREA}


def test_control_a_lease_changing_no_input_of_the_gate_stays_deferred(
    common, tmp_path, monkeypatch
):
    _open(common)
    _lock(GATE_ROW)
    _lease(common, tmp_path, "other-1", "docs/unrelated.md")
    _enqueue(common, ["other-1"])
    probe = Probe({GATE: "ok"})
    _drain(common, Batches(common, closes=False), probe, monkeypatch)
    assert (probe.refreshed, probe.ran) == ([], [])
    assert "touches the open area" in lq.deferred_leases(common)["other-1"]["why"]


# ---- the pure parts


def test_brief_targets_reads_the_files_line_and_the_finding_keys():
    text = "gates: g\nfindings g: a.py:3:x, b.py\nfindings h: none read from the report\nfiles: a.py, c.py\n"
    assert land_delta.brief_targets(text) == (("a.py", "c.py"), ("a.py:3:x", "b.py"))
    assert land_delta.brief_targets("") == ((), ())


def test_repair_candidates_skip_tried_pairs_in_flight_areas_and_all():
    holds = {"l-1": "A", "l-2": "A", "l-3": "B"}
    paths = {"l-1": ["x.py"], "l-2": ["x.py"], "l-3": ["y.py"]}
    targets = {"A": (("x.py",), ()), "B": (("y.py",), ())}
    names = worktree_land_run.key_names_path
    assert land_delta.repair_candidates(holds, paths, targets, set(), set(), names) == {
        "A": ("l-1", ("x.py",)),
        "B": ("l-3", ("y.py",)),
    }
    assert land_delta.repair_candidates(holds, paths, targets, {"B"}, {("l-1", "A")}, names) == {
        "A": ("l-2", ("x.py",))
    }
    assert land_delta.repair_candidates(holds, paths, targets, {"all"}, set(), names) == {}


def test_candidate_verdict_is_green_only_when_every_gate_reads_ok():
    assert land_delta.candidate_verdict(["g", "h"], {"g": "ok", "h": "ok"}) == (True, ())
    assert land_delta.candidate_verdict(["g", "h"], {"g": "ok", "h": "blocked"}) == (
        False,
        ("h blocked",),
    )
    assert land_delta.candidate_verdict(["g"], {}) == (False, ("g no verdict",))
    assert land_delta.candidate_verdict([], {}) == (False, ())


def test_repair_candidates_prefer_the_brief_then_fall_back_to_the_gate_inputs():
    holds = {"l-1": "A", "l-2": "A", "l-3": "B"}
    paths = {"l-1": ["in/gate.ts"], "l-2": ["x.py"], "l-3": ["docs/a.md"]}
    targets = {"A": (("x.py",), ()), "B": (("y.py",), ())}
    inputs = {"A": lambda p: p.startswith("in/"), "B": lambda p: p.startswith("in/")}
    names = worktree_land_run.key_names_path
    assert land_delta.repair_candidates(holds, paths, targets, set(), set(), names, inputs) == {
        "A": ("l-2", ("x.py",))
    }
    assert land_delta.repair_candidates(holds, paths, targets, set(), set(), names) == {
        "A": ("l-2", ("x.py",))
    }
    assert land_delta.repair_candidates(
        holds, paths, targets, set(), {("l-2", "A")}, names, inputs
    ) == {"A": ("l-1", ("in/gate.ts",))}
