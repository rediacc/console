"""`./run.sh worktree proof cycle` with faked runners (agent/plans/PLAN-proof-tree.md PT11, D7, rulings R4 and R5).

A throwaway console on a development branch stands in for the main checkout; the freeze, the vm:check, the bench deploys and the live-proof records are fakes that log each call, and a list stands in for the main checkout's ledger. One case drives the real `make_proof` and `assert_fresh` (seed injected), and one reads a real plan file through `collect_boxes`. Nothing touches a real checkout, a fleet or bench.
"""

from __future__ import annotations

import dataclasses
import datetime
import hashlib
import json
import os
import pathlib
import re
import signal
import subprocess
import sys
import threading
import time
import types
from typing import Any, cast

import pytest

from rediacc_ci import core_lease, paths
from rediacc_ci.dev import proof_cycle, worktree, worktree_proof
from rediacc_ci.dev import worktree_spike as spike
from rediacc_ci.drills import vm_check
from rediacc_ci.enterprise import proof
from rediacc_ci.ops import live_proof
from rediacc_ci.tests.test_proof_vm_tier import make as vm_receipt

DEV = "0101-1"
ME = "d778be9d"
SHA = "c" * 40
PLAN_A = "agent/plans/PLAN-a.md"
PLAN_B = "agent/plans/PLAN-b.md"
BENCH_BOX = proof_cycle.LiveBox(PLAN_A, "aaaa0001", "bench", "account-smoke", None, "bench-cache")
PROXY_BOX = proof_cycle.LiveBox(
    PLAN_A, "aaaa0002", "bench", "proxy-ready", None, "bench-proxy-cache"
)
HOST_BOX = proof_cycle.LiveBox(
    PLAN_B, "bbbb0001", "hostinger", "renet-live", "eu-bench", "renet-hash"
)
WWW_BOX = proof_cycle.LiveBox(PLAN_A, "aaaa0003", "bench", "www-smoke", None, "unrecorded")
RENET = frozenset({"renet"})
LADDER_WHY = "no-receipt: no vm:check receipt exists for tree cccccccccccc"
# A ladder-charged box: its row needs the renet VM phase green first (`Fake(phases={"bbbb0002": RENET})`).
LADDER_BOX = proof_cycle.LiveBox(
    PLAN_B, "bbbb0002", "hostinger", "renet-ladder", "eu-bench", "renet-hash"
)


def git(cwd, *args):
    return spike.must(cwd, "-c", "protocol.file.allow=always", *args)


def commit(root, name, text="x\n"):
    (root / name).write_text(text, encoding="utf-8")
    git(root, "add", name)
    git(root, "commit", "-q", "-m", "add %s" % name)
    return git(root, "rev-parse", "HEAD")


@pytest.fixture(autouse=True)
def _no_agent_shell(monkeypatch):
    """The children a test starts are the cycle's own: an agent's shell around pytest would make each of them another agent's (`_foreign`)."""
    monkeypatch.delenv(proof_cycle.AGENT_ENV, raising=False)


@pytest.fixture(autouse=True)
def own_lock_dir(tmp_path, monkeypatch):
    """Every test takes the proof-tree lock in its own runtime directory, never the user's."""
    runtime = tmp_path / "runtime"
    runtime.mkdir()
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(runtime))
    return runtime


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "work" / "console"
    root.mkdir(parents=True)
    git(root, "init", "-q", "-b", "main")
    (root / ".gitignore").write_text("node_modules/\n.ci/cache/\n", encoding="utf-8")
    git(root, "add", ".gitignore")
    commit(root, "a.txt")
    git(root, "switch", "-q", "-c", DEV)
    commit(root, "b.txt")
    return root


class Fake:
    """Faked runners: every call is logged in `calls`, in order, and `ledger` is the main checkout's ledger."""

    def __init__(
        self,
        tree,
        *,
        boxes=(),
        rcs=None,
        stale=0,
        phases=None,
        admits=None,
        why=None,
        admit_after=None,
    ):
        self.tree = tree
        # `admit_after`: a phase set's name tuple to the call that must be logged before the ladder admits (a receipt of that run).
        self.admit_after = admit_after or {}
        self.boxes = list(boxes)
        self.receipt_ok = True
        # `receipt_ok` stands for the backup-check receipt file. A green drill sets it, as the real drills write the file, unless a test sets this to model one that leaves it absent.
        self.drills_leave_receipt_missing = False
        self.rcs = rcs or {}
        # `phases`: the VM phases a box's ladder charges, by signature. `admits`: the ladder's answers in call order (the last one repeats; none means every call admits). `why`: a red box's refusal line, by signature.
        self.phases = phases or {}
        self.admits = list(admits or [])
        self.why = why or {}
        self.calls = []
        self.ledger: list[dict[str, Any]] = [
            {
                "id": "lp-old",
                "status": "VERIFIED",
                "plan": PLAN_A,
                "box": "aaaa0001",
                "target": "bench",
            }
        ]
        self.stale = stale
        self.lock = threading.Lock()
        # Called inside the vm runner before it returns, so a test can hold the vm lane open.
        self.vm_hook: Any = None
        self.vm_saw = None
        # The sha the snapshot file names; a test swaps it to fake a re-freeze mid-cycle.
        self.snap_sha = SHA
        # True fakes a renet run whose receipt does not pair with the account run's (vm_tier.pair_refusal), so the snapshot holds no full proof.
        self.pair_refused = False
        # The plans whose boxes wait on an unfinished prerequisite (`Runners.deps_open`).
        self.blocked_plans = set()
        # The plans whose boxes wait before anything runs: asked about boxes, which carry no row id yet.
        self.waiting_plans: set[str] = set()
        # `{(plan, sig): row}` the tick tool accepts already (`Runners.accepted`).
        self.accepts: dict[tuple[str, str], dict] = {}
        # `provision` answers by machine: `(rc, detail)`; a machine not named matches.
        self.provisions = {}
        # `preflight` answers by machine (None is the target's account call): `(rc, cause, fix)`; one not named is green. Not logged in `calls`, so a call-order assertion never sees it; `preflight_calls` holds them.
        self.preflights = {}
        self.preflight_calls = []
        # `restart` answers by machine: `(rc, cause, fix)`; one not named is green. A machine in `replaced` has its provision answer the replaced-renet detail.
        self.restarts = {}
        self.replaced = set()
        # The snapshot tree's vm:check archive a red vm step's repair judges (`Runners.archive`); None takes no repair.
        self.archive_receipt = None
        # The snapshot tree id the archive is judged against; "" takes the receipt's own tree.
        self.archive_tree = ""
        # The `ran_by` row id each recorded box was called with (THE SHARED RUN); None ran the steps.
        self.ran_by = {}
        # `{(plan, sig): row}` the ledger already holds VERIFIED at the snapshot (`Runners.verified`).
        self.proven = {}

    def log(self, *call):
        with self.lock:
            self.calls.append(call)

    def freeze(self, _main, at):
        self.log("freeze", at)
        if self.rcs.get("freeze"):
            raise worktree_proof.ProofRefusedError("the bound refuses")
        self.tree.mkdir(exist_ok=True)
        return str(self.tree)

    def fresh(self, _tree):
        self.log("fresh")
        if self.stale:
            self.stale -= 1
            raise worktree_proof.ProofStaleError("SNAPSHOT %s BEHIND 25" % SHA)

    def collect(self, _tree, targets):
        self.log("collect", tuple(targets))
        return [b for b in self.boxes if b.target in targets]

    def prepare(self, _tree):
        self.log("prepare")
        return self.rcs.get("prepare", 0)

    def vm(self, _tree, sha, sides=None):
        if sides and tuple(sorted(sides)) == ("renet",):
            # The renet run is the long one after an account run: it ends the battery, and its receipt pairs into a full proof unless `pair_refused`.
            self.log("vm", sha, ("renet",))
            if self.vm_hook:
                self.vm_hook()
            self.log("vm-renet-unpaired" if self.pair_refused else "vm-end")
            return self.rcs.get("vm-renet", 0)
        if sides:
            self.log("vm", sha, tuple(sorted(sides)))
            self.log("vm-sides-end")
            return self.rcs.get("vm-sides", 0)
        self.log("vm", sha)
        if self.vm_hook:
            self.vm_hook()
        self.log("vm-end")
        return self.rcs.get("vm", 0)

    def verified(self, _tree, _main, boxes, _sha):
        return {
            (b.plan, b.sig): self.proven[(b.plan, b.sig)]
            for b in boxes
            if (b.plan, b.sig) in self.proven
        }

    def archive(self, _tree):
        own = (self.archive_receipt or {}).get("tree", "")
        return self.archive_receipt, self.archive_tree or own

    def repair(self, _tree, sha):
        self.log("vm-failed", sha)
        return self.rcs.get("vm-failed", 0)

    def receipt(self, _tree, _tree_id):
        self.log("receipt")
        return self.receipt_ok, "backup-check receipt [no-receipt]: none"

    def drill(self, _tree, name):
        self.log("drill", name)
        rc = self.rcs.get("drill-" + name, 0)
        if not rc and not self.drills_leave_receipt_missing:
            self.receipt_ok = True
        return (rc, "refused: %s failed" % name) if rc else rc

    def deploy(self, _tree, kind):
        self.log("deploy", kind)
        return self.rcs.get(kind, 0)

    def bench_preflight(self, _tree):
        self.log("bench-preflight")
        return 0

    def seat(self, _tree, sha):
        self.log("seat", sha)
        return self.rcs.get("seat", 0)

    def box_phases(self, _tree, box):
        return self.phases.get(box.sig, frozenset())

    def admit(self, _tree, _main, phases):
        self.log("admit", tuple(sorted(phases)))
        ok = True
        marker = self.admit_after.get(tuple(sorted(phases)))
        if marker is not None:
            with self.lock:
                return (marker in self.calls), "ok" if marker in self.calls else LADDER_WHY
        if self.admits:
            ok = self.admits.pop(0) if len(self.admits) > 1 else self.admits[0]
        return ok, "ok" if ok else LADDER_WHY

    def full(self, _tree, sha):
        self.log("full", sha)
        with self.lock:
            whole = ("vm-end",) in self.calls
        return whole, "receipt run-x proves %s whole" % sha[
            :12
        ] if whole else "receipt run-x dropped the renet phase with --sides"

    def record(self, _tree, _main, box, _me, ran_by=None):
        self.log("record", box.target, box.sig)
        self.ran_by[box.sig] = ran_by
        rc = self.rcs.get(box.sig, 0)
        row = {
            "id": "lp-%s" % box.sig,
            "status": "VERIFIED" if rc == 0 else "FAILED",
            "plan": box.plan,
            "box": box.sig,
            "target": box.target,
            "check": {"id": box.check},
        }
        with self.lock:
            if rc == 0:
                self.ledger.append(row)
        if box.sig in self.why:
            return rc, self.why[box.sig]
        return rc

    def deps_open(self, _main, rows):
        self.log("deps-open", tuple(sorted({r["plan"] for r in rows})))
        why = "REFUSED: it waits. needs PLAN-y.md Exits, in order: 3. DEPS-WAIVED: <reason>"
        return {
            (r["plan"], r["box"]): why
            for r in rows
            if r["plan"] in (self.blocked_plans if r.get("id") else self.waiting_plans)
        }

    def accepted(self, _main, boxes):
        return {
            (b.plan, b.sig): self.accepts[(b.plan, b.sig)]
            for b in boxes
            if (b.plan, b.sig) in self.accepts
        }

    def provision(self, _tree, _main, target, machine):
        self.log("provision", target, machine)
        if machine in self.replaced:
            return 0, "renet on %s was aaaaaaaaaaaa, now the proof tree's bbbbbbbbbbbb" % machine
        return self.provisions.get(machine, (0, "renet on %s is the proof tree's" % machine))

    def preflight(self, _tree, _main, target, machine=None):
        with self.lock:
            self.preflight_calls.append((target, machine))
        return self.preflights.get(machine, (0, "", ""))

    def restart(self, _tree, _main, target, machine):
        self.log("restart", target, machine)
        return self.restarts.get(machine, (0, "daemons on %s restarted" % machine, "restart"))

    def runners(self):
        return proof_cycle.Runners(
            freeze=self.freeze,
            is_proof=lambda _t: True,
            fresh=self.fresh,
            collect=self.collect,
            prepare=self.prepare,
            vm=self.vm,
            repair=self.repair,
            archive=self.archive,
            verified=self.verified,
            accepted=self.accepted,
            receipt=self.receipt,
            drill=self.drill,
            deploy=self.deploy,
            bench_preflight=self.bench_preflight,
            record=self.record,
            seat=self.seat,
            phases=self.box_phases,
            admit=self.admit,
            full=self.full,
            rows=lambda _m: list(self.ledger),
            snapshot=lambda _t: {"sha": self.snap_sha, "behind": 0},
            deps_open=self.deps_open,
            provision=self.provision,
            preflight=self.preflight,
            restart=self.restart,
        )

    def kinds(self):
        return [c[0] for c in self.calls]


def cycle(repo, fake, **kw):
    out: list[Any] = []
    kw.setdefault("targets", ["vm", "bench", "hostinger"])
    rc = proof_cycle.run_cycle(repo, me=ME, runners=fake.runners(), emit=out.append, **kw)
    return rc, out


def steps(out):
    return [line.split()[1:3] for line in out if line.startswith("step ")]


def line_of(out, name):
    """The `step <name>` line, whatever lane order or tick lines follow it."""
    return next(line for line in out if line.startswith("step %s " % name))


def step_of(out, name):
    return line_of(out, name).split()[1:3]


ALL = (BENCH_BOX, PROXY_BOX, HOST_BOX)


@pytest.fixture
def fake(repo):
    return Fake(repo.parent / "console-proof", boxes=ALL)


# --------------------------------------------------------------------------- the step lines


def test_one_step_line_per_step_in_order(repo, fake):
    rc, out = cycle(repo, fake)
    assert rc == 0
    assert steps(out) == [
        ["freeze", "rc=0"],
        ["preflight", "rc=0"],
        ["prepare", "rc=0"],
        ["vm", "rc=0"],
        ["bench", "rc=0"],
        ["live:bench", "rc=0"],
        ["provision:hostinger", "rc=0"],
        ["live:hostinger", "rc=0"],
    ]
    assert ("vm", SHA) in fake.calls
    assert [c for c in fake.calls if c[0] == "deploy"] == [
        ("deploy", "deploy_bench"),
        ("deploy", "deploy_proxy"),
    ]
    kinds = fake.kinds()
    assert kinds.count("prepare") == 1
    assert kinds.index("prepare") < min(kinds.index("vm"), kinds.index("deploy"))
    # The bench boxes follow the bench deploy inside their lane.
    bench = [c for c in fake.calls if c[0] == "deploy" or (c[0] == "record" and c[1] == "bench")]
    assert [c[0] for c in bench] == ["deploy", "deploy", "record", "record"]


def test_the_freeze_re_reads_the_tip_each_cycle(repo, fake):
    cycle(repo, fake)
    cycle(repo, fake)
    assert [c for c in fake.calls if c[0] == "freeze"] == [("freeze", None), ("freeze", None)]


def test_a_red_freeze_stops_the_cycle(repo, fake):
    fake.rcs["freeze"] = 1
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert steps(out) == [["freeze", "rc=1"]]
    assert "the bound refuses" in out[0]
    assert fake.kinds() == ["freeze"]


def test_a_red_prepare_stops_the_cycle(repo, fake):
    fake.rcs["prepare"] = 1
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert steps(out) == [["freeze", "rc=0"], ["preflight", "rc=0"], ["prepare", "rc=1"]]
    assert "vm" not in fake.kinds()
    assert "deploy" not in fake.kinds()
    assert "record" not in fake.kinds()


def test_a_red_vm_reds_only_the_ladder_charged_boxes(repo):
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(*ALL, LADDER_BOX),
        rcs={"vm": 1},
        phases={"bbbb0002": RENET},
    )
    rc, out = cycle(repo, fake)
    assert rc == 1
    got = {s[0]: s[1] for s in steps(out)}
    assert got["vm"] == "rc=1"
    assert got["bench"] == "rc=0"
    assert got["live:bench"] == "rc=0"
    assert got["live:hostinger"] == "rc=1"
    line = next(line for line in out if line.startswith("step live:hostinger"))
    assert "bbbb0002" in line
    assert ("record", "hostinger", "bbbb0001") in fake.calls
    assert ("record", "hostinger", "bbbb0002") not in fake.calls
    assert ("record", "bench", "aaaa0001") in fake.calls


# THE SHARED RUN (operator ruling ASKED:2026-12-15T11:48Z): one run of the steps per (target, check, machine, region, head).
def same_key_boxes(n, machine="eu-bench"):
    return tuple(
        proof_cycle.LiveBox(PLAN_B, "c%07d" % i, "hostinger", "renet-live", machine, "renet-hash")
        for i in range(n)
    )


def test_twenty_five_same_key_boxes_run_the_steps_once_and_write_25_rows(repo):
    boxes = same_key_boxes(25)
    fake = Fake(repo.parent / "console-proof", boxes=boxes)
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    ran = [sig for sig, by in fake.ran_by.items() if by is None]
    assert ran == ["c0000000"]
    assert all(fake.ran_by[b.sig] == "lp-c0000000" for b in boxes[1:])
    assert len([r for r in fake.ledger if r["target"] == "hostinger"]) == 25


def test_a_different_machine_or_head_runs_the_steps_again(repo):
    boxes = (*same_key_boxes(2), *same_key_boxes(1, machine="hostinger"))
    boxes = (boxes[0], boxes[1], dataclasses.replace(boxes[2], sig="d0000000"))
    fake = Fake(repo.parent / "console-proof", boxes=boxes)
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    assert fake.ran_by == {"c0000000": None, "c0000001": "lp-c0000000", "d0000000": None}
    box = boxes[0]
    assert proof_cycle.share_key(box, SHA) != proof_cycle.share_key(box, "d" * 40)


def test_a_red_first_run_is_carried_and_writes_no_row(repo):
    boxes = same_key_boxes(3)
    fake = Fake(
        repo.parent / "console-proof",
        boxes=boxes,
        rcs={"c0000000": 1},
        why={"c0000000": "FAILED check-failed: step hash rc=1"},
    )
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 1
    assert list(fake.ran_by) == ["c0000000"]
    assert not [r for r in fake.ledger if r["target"] == "hostinger"]
    assert any("verdict carried from box c0000000" in line for line in out)


def test_control_a_per_box_ladder_red_is_not_carried(repo):
    boxes = same_key_boxes(2)
    fake = Fake(
        repo.parent / "console-proof",
        boxes=boxes,
        rcs={"c0000000": 1},
        why={"c0000000": "NOT_VERIFIED ladder: no VM receipt admits the head tree"},
    )
    cycle(repo, fake, targets=["hostinger"])
    assert fake.ran_by == {"c0000000": None, "c0000001": None}


# A box the ledger already holds VERIFIED at the snapshot (or an equal-input ancestor) is skipped, and its tick line printed again.
PROVEN_ROW = {
    "id": "lp-proven",
    "status": "VERIFIED",
    "plan": PLAN_A,
    "box": "aaaa0001",
    "target": "bench",
    "check": {"id": "account-smoke"},
}


def test_a_box_verified_on_the_ledger_is_skipped_and_its_tick_line_printed(repo, fake):
    fake.proven = {(PLAN_A, "aaaa0001"): PROVEN_ROW}
    rc, out = cycle(repo, fake)
    assert rc == 0, out
    assert ("record", "bench", "aaaa0001") not in fake.calls
    assert ("record", "bench", "aaaa0002") in fake.calls
    assert "1 already VERIFIED on the ledger" in line_of(out, "freeze")
    ticks = [line for line in out if "--plan-tick" in line]
    assert any("lp-proven" in line and "aaaa0001" in line for line in ticks)


def test_a_box_waiting_on_an_unfinished_step_is_not_run_and_is_named(repo, fake):
    """On 2026-12-22 five of the six boxes a bench run proved could not be ticked: their prerequisites were open. A run spends nothing on them."""
    fake.waiting_plans = {PLAN_B}
    rc, out = cycle(repo, fake)
    assert rc == 0, out
    ran = {c[2] for c in fake.calls if c[0] == "record"}
    waiting = {b.sig for b in fake.boxes if b.plan == PLAN_B}
    assert waiting
    assert not ran & waiting, (ran, waiting)
    assert ran == {b.sig for b in fake.boxes} - waiting
    freeze = line_of(out, "freeze")
    assert "%d wait on an unfinished step (not proved)" % len(waiting) in freeze
    for sig in waiting:
        assert sig in freeze, freeze


def test_a_box_whose_proof_the_tick_tool_accepts_is_not_proved_again(repo, fake):
    """Its inputs moved since the proof, so the ledger alone no longer skips it, and the tick tool still takes the proof."""
    fake.accepts = {(PLAN_A, "aaaa0001"): PROVEN_ROW}
    rc, out = cycle(repo, fake)
    assert rc == 0, out
    assert ("record", "bench", "aaaa0001") not in fake.calls
    assert ("record", "bench", "aaaa0002") in fake.calls
    assert "1 with a proof the tick tool accepts" in line_of(out, "freeze")
    assert any("--plan-tick" in line and "lp-proven" in line for line in out)


def test_accepted_by_tick_takes_only_a_live_verdict_for_the_same_target_and_check(monkeypatch):
    results = [
        types.SimpleNamespace(plan=PLAN_A, sig="aaaa0001", reason="", route="live"),
        types.SimpleNamespace(plan=PLAN_A, sig="aaaa0002", reason="partial clauses", route=""),
        types.SimpleNamespace(plan=PLAN_B, sig="bbbb0001", reason="", route="accept"),
    ]
    asked = []

    def collect(_root, plans):
        asked.append(list(plans))
        return results

    tool = types.SimpleNamespace(collect=collect)
    monkeypatch.setattr(proof_cycle, "_hooks_module", lambda _name: tool)
    old = {**PROVEN_ROW, "id": "lp-old", "status": "VERIFIED"}
    new = {**PROVEN_ROW, "id": "lp-new", "status": "VERIFIED"}
    other = {**PROVEN_ROW, "id": "lp-other", "status": "VERIFIED", "target": "hostinger"}
    monkeypatch.setattr(proof_cycle, "ledger_rows", lambda _main: [old, new, other])
    box = BENCH_BOX
    got = proof_cycle.accepted_by_tick("main", [box])
    assert {k: r["id"] for k, r in got.items()} == {(PLAN_A, "aaaa0001"): "lp-new"}
    assert asked == [[PLAN_A]]
    # CONTROL: a box that now asks for another check is owed, whatever the tool says of the old proof.
    assert proof_cycle.accepted_by_tick("main", [dataclasses.replace(box, check="www-smoke")]) == {}
    assert proof_cycle.accepted_by_tick("main", []) == {}


def test_every_box_verified_on_the_ledger_proves_nothing_and_prints_the_ticks(repo):
    fake = Fake(repo.parent / "console-proof", boxes=(BENCH_BOX,))
    fake.proven = {(PLAN_A, "aaaa0001"): PROVEN_ROW}
    rc, out = cycle(repo, fake)
    assert rc == 0, out
    assert "record" not in fake.kinds()
    assert "vm" not in fake.kinds()
    assert any(line.startswith("nothing to prove") for line in out)
    assert any("--plan-tick" in line and "lp-proven" in line for line in out)


def test_a_collect_refused_by_the_cycle_reds_the_freeze(repo, fake):
    """Review 1bab9430.1: a CycleRefusedError out of collect or ticked is an Outcome rc=1 on the freeze line, never an escape. CONTROL: a ValueError reds the same way."""
    for error in (proof_cycle.CycleRefusedError("git stopped"), ValueError("bad plan")):

        def refuses(*_a, error=error):
            raise error

        fake.collect = refuses
        out: list[Any] = []
        rc = proof_cycle.run_cycle(
            repo, me=ME, runners=fake.runners(), emit=out.append, targets=["hostinger"]
        )
        assert rc == 1
        line = line_of(out, "freeze")
        assert "the live boxes cannot be collected" in line, line
        assert str(error) in line


def test_an_unreadable_ledger_names_its_reason_on_the_freeze_line(repo, fake):
    """Review 30ffcd99.1: a ledger the skip cannot read reds the freeze naming the ledger and its reason."""

    def unreadable(*_a):
        raise proof_cycle.CycleRefusedError("live-proof.jsonl line 3 is not JSON")

    fake.verified = unreadable
    rc, out = cycle(repo, fake)
    assert rc == 1
    line = line_of(out, "freeze")
    assert "rc=1" in line
    assert "the ledger cannot be read" in line, line
    assert "line 3 is not JSON" in line
    assert "record" not in fake.kinds()


def test_a_ledger_row_with_no_tree_proves_nothing_at_an_ancestor(repo, monkeypatch):
    """Review 30ffcd99.2: an ancestor row with no tree is skipped, even when the digest reader would answer the same for any tree."""
    old = git(repo, "rev-parse", "HEAD~1")
    head = git(repo, "rev-parse", "HEAD")
    box = proof_cycle.LiveBox(PLAN_B, "bbbb0001", "hostinger", "renet-live", "eu-bench")
    row = {
        "id": "lp-notree",
        "status": "VERIFIED",
        "plan": PLAN_B,
        "box": "bbbb0001",
        "target": "hostinger",
        "check": {"id": "renet-live"},
        "head": old,
        "surfaces": ["renet"],
    }
    monkeypatch.setattr(proof_cycle.LT, "registry", lambda: {"renet-live": object()})
    monkeypatch.setattr(proof_cycle.LT, "judge_surfaces", lambda _s, _c: frozenset({"renet"}))
    monkeypatch.setattr(proof_cycle.S, "inputs", lambda _r, _tree, _s: "same")
    monkeypatch.setattr(proof_cycle, "ledger_rows", lambda _m: [row])
    assert proof_cycle.verified_on_ledger(repo, repo, [box], head) == {}
    # Control: the same row with its tree is admitted.
    row["tree"] = git(repo, "rev-parse", old + "^{tree}")
    assert proof_cycle.verified_on_ledger(repo, repo, [box], head)


def test_verified_on_ledger_reads_the_head_and_equal_input_ancestors(repo, monkeypatch):
    old = git(repo, "rev-parse", "HEAD~1")
    head = git(repo, "rev-parse", "HEAD")
    side = commit(repo, "c.txt")
    git(repo, "reset", "-q", "--hard", head)
    box = proof_cycle.LiveBox(PLAN_B, "bbbb0001", "hostinger", "renet-live", "eu-bench")

    def row(rid, at, **over):
        return {
            "id": rid,
            "status": "VERIFIED",
            "plan": PLAN_B,
            "box": "bbbb0001",
            "target": "hostinger",
            "check": {"id": "renet-live"},
            "head": at,
            "tree": git(repo, "rev-parse", at + "^{tree}"),
            "surfaces": ["renet"],
            **over,
        }

    digests: dict[str, str] = {}
    monkeypatch.setattr(proof_cycle.LT, "registry", lambda: {"renet-live": object()})
    monkeypatch.setattr(proof_cycle.LT, "judge_surfaces", lambda _s, _c: frozenset({"renet"}))
    monkeypatch.setattr(proof_cycle.S, "inputs", lambda _r, tree, _s: digests.get(tree, tree))

    def judged(rows):
        monkeypatch.setattr(proof_cycle, "ledger_rows", lambda _m: rows)
        return proof_cycle.verified_on_ledger(repo, repo, [box], head)

    assert judged([row("lp-head", head)]) == {(PLAN_B, "bbbb0001"): row("lp-head", head)}
    # An ancestor with other judge-surface inputs is no proof; with equal ones it is.
    assert judged([row("lp-old", old)]) == {}
    digests[git(repo, "rev-parse", old + "^{tree}")] = git(repo, "rev-parse", head + "^{tree}")
    assert judged([row("lp-old", old)])[(PLAN_B, "bbbb0001")]["id"] == "lp-old"
    # A commit off the snapshot's line, another check, or a red row is no proof.
    assert judged([row("lp-side", side)]) == {}
    assert judged([row("lp-x", head, check={"id": "other"})]) == {}
    assert judged([row("lp-red", head, status="FAILED")]) == {}


def failed_archive(step="V1.2"):
    """A FAILED step-failed receipt whose one red row is `step`, with a clean teardown."""
    return vm_receipt(
        status="FAILED",
        reason={"class": "step-failed", "detail": step},
        steps=[{"id": step, "desc": "x", "rc": 1, "verdict": "FAIL", "ms": 5, "evidence": "boom"}],
    )


def repair_case(repo, archive, **rcs):
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(LADDER_BOX,),
        rcs={"vm": 1, **rcs},
        phases={"bbbb0002": RENET},
        admits=[False, True],
    )
    fake.archive_receipt = archive
    rc, out = cycle(repo, fake, targets=["vm", "hostinger"])
    return rc, out, fake


def test_a_red_vm_repaired_by_one_failed_run_opens_the_gate(repo):
    rc, out, fake = repair_case(repo, failed_archive())
    assert rc == 0, out
    assert fake.kinds().count("vm-failed") == 1
    assert fake.calls.index(("vm-end",)) < fake.calls.index(("vm-failed", SHA))
    assert step_of(out, "vm") == ["vm", "rc=0"]
    assert "--failed reran V1.2 once: green" in line_of(out, "vm")
    assert ("record", "hostinger", "bbbb0002") in fake.calls


def test_control_without_an_archive_a_red_vm_takes_no_repair(repo):
    rc, _out, fake = repair_case(repo, None)
    assert rc == 1
    assert "vm-failed" not in fake.kinds()
    assert ("record", "hostinger", "bbbb0002") not in fake.calls


def test_a_failed_mandatory_step_or_teardown_is_never_repaired(repo):
    for archive in (
        failed_archive("P2"),
        {**failed_archive(), "teardown": {"ok": False, "leftovers": ["vm-x"]}},
    ):
        rc, out, fake = repair_case(repo, archive)
        assert rc == 1, out
        assert "vm-failed" not in fake.kinds()


def test_a_receipt_of_another_tree_takes_no_repair_through_the_cycle(repo):
    """Review a8454a57.2: the cycle sends the archive's snapshot tree to repair_ids, so a foreign-tree receipt is never repaired. CONTROL: the same receipt on its own tree is."""
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(LADDER_BOX,),
        rcs={"vm": 1},
        phases={"bbbb0002": RENET},
        admits=[False, True],
    )
    fake.archive_receipt = failed_archive()
    fake.archive_tree = "b" * 40
    rc, out = cycle(repo, fake, targets=["vm", "hostinger"])
    assert rc == 1, out
    assert "vm-failed" not in fake.kinds()
    rc, out, fake = repair_case(repo, failed_archive())
    assert rc == 0, out
    assert fake.kinds().count("vm-failed") == 1


def test_a_red_repair_stays_red_and_runs_once(repo):
    rc, out, fake = repair_case(repo, failed_archive(), **{"vm-failed": 1})
    assert rc == 1
    assert fake.kinds().count("vm-failed") == 1
    assert "still red (rc=1)" in line_of(out, "vm")
    assert ("record", "hostinger", "bbbb0002") not in fake.calls


def test_the_repair_is_spent_once_per_cycle_across_the_side_runs(repo):
    """An account run repaired green, then a red renet run: no second --failed."""
    fake = sided_fake(repo, rcs={"vm-sides": 1, "vm-renet": 1})
    fake.archive_receipt = failed_archive()
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert fake.kinds().count("vm-failed") == 1
    assert "red again after its one --failed repair" in line_of(out, "vm")


def test_repair_ids_reads_only_a_repairable_receipt():
    tree = failed_archive()["tree"]
    assert proof_cycle.repair_ids(failed_archive(), tree) == frozenset({"V1.2"})
    assert proof_cycle.repair_ids(vm_receipt(), tree) is None
    assert proof_cycle.repair_ids(None, tree) is None


def test_repair_ids_refuses_a_receipt_of_another_tree():
    """Review 8fc2624f.2: the receipt a pinned --failed reads is the kept clone's latest, which may be another tree's; it is judged against the snapshot tree."""
    assert proof_cycle.repair_ids(failed_archive(), "b" * 40) is None


def leg_only_receipt():
    """A NOT_VERIFIED area-not-verified receipt whose one unproven row is an external leg left not-verified."""
    return vm_receipt(
        status="NOT_VERIFIED",
        reason={"class": vm_check.LEG_RERUN_CLASS, "detail": "k8s-15"},
        steps=[
            {"id": "V1.2", "desc": "x", "rc": 0, "verdict": "ok", "ms": 5, "evidence": "ok"},
            {
                "id": vm_check.EXTERNAL_ROW + "k8s-15",
                "desc": "leg",
                "rc": 1,
                "verdict": "skip",
                "ms": 5,
                "evidence": "fleet would not come up",
                "outcome": vm_check.OUTCOME_NOT_VERIFIED,
            },
        ],
    )


def test_repair_ids_admits_a_leg_only_not_verified_receipt():
    """Review 8fc2624f.4: leg_rerun_refusal admits the receipt, so its legs are rerun."""
    receipt = leg_only_receipt()
    assert vm_check.leg_rerun_refusal(receipt) is None
    assert proof_cycle.repair_ids(receipt, receipt["tree"]) == frozenset({"k8s-15"})
    # Control: another NOT_VERIFIED class takes no repair.
    other = {**receipt, "reason": {"class": "fleet-unavailable", "detail": "x"}}
    assert proof_cycle.repair_ids(other, receipt["tree"]) is None


def test_the_real_archive_runner_reads_the_kept_clones_receipt(tmp_path, monkeypatch):
    clone = tmp_path / "clone"
    proof_cycle.vm_tier.write(clone, failed_archive())
    monkeypatch.setenv("CI_QUICK_CLONE_DIR", str(clone))
    monkeypatch.setattr(proof_cycle, "head_tree_of", lambda _t: "e" * 40)
    receipt, tree = proof_cycle.snapshot_archive(tmp_path / "proof")
    assert receipt == failed_archive()
    assert tree == "e" * 40


# THE NEEDS SPLIT (consultant ruling 2026-12-07, worklist #e2b7df2d): a red vm skips only the ladder-charged boxes whose `Needs:` waits on the VM; a `none` box still runs. On 2026-12-07 one red vm leg skipped 99 of 100 bench and 25 of 25 hostinger boxes.
VM_NEED_BOX = proof_cycle.LiveBox(
    PLAN_B,
    "bbbb0003",
    "hostinger",
    "renet-ladder",
    "eu-bench",
    "renet-hash",
    need="verified-vmcheck",
)
FREE_BOX = proof_cycle.LiveBox(
    PLAN_B, "bbbb0004", "hostinger", "renet-ladder", "eu-bench", "renet-hash", need="none"
)
DEPLOY_NEED_BOX = proof_cycle.LiveBox(
    PLAN_A, "aaaa0004", "bench", "account-smoke", None, "bench-cache", need="bench-deploy"
)
SPLIT_BOXES = (HOST_BOX, VM_NEED_BOX, FREE_BOX, DEPLOY_NEED_BOX)
SPLIT_PHASES = {"bbbb0003": RENET, "bbbb0004": RENET, "aaaa0004": frozenset({"account"})}


def vm_red_case(repo, **rcs):
    """`(vm box skipped with no receipt, none box ran, bench-deploy box ran, out, fake)` of a cycle whose vm leg is red."""
    fake = Fake(
        repo.parent / "console-proof", boxes=SPLIT_BOXES, rcs={"vm": 1, **rcs}, phases=SPLIT_PHASES
    )
    _rc, out = cycle(repo, fake)
    vm_skipped = ("record", "hostinger", "bbbb0003") not in fake.calls and not any(
        r.get("box") == "bbbb0003" for r in fake.ledger
    )
    free_ran = ("record", "hostinger", "bbbb0004") in fake.calls
    deploy_ran = ("record", "bench", "aaaa0004") in fake.calls
    return vm_skipped, free_ran, deploy_ran, out, fake


def test_a_red_vm_skips_only_the_boxes_that_need_a_verified_vmcheck(repo):
    vm_skipped, free_ran, deploy_ran, out, fake = vm_red_case(repo)
    assert vm_skipped
    assert free_ran
    assert deploy_ran
    assert ("record", "hostinger", "bbbb0001") in fake.calls
    line = line_of(out, "live:hostinger")
    assert line.split()[2] == "rc=1"
    assert "vm red, not run: bbbb0003" in line
    assert "bbbb0004" not in line
    assert step_of(out, "live:bench") == ["live:bench", "rc=0"]


def test_a_bench_deploy_box_waits_for_the_bench_deploy_on_a_red_vm(repo):
    _vm_skipped, free_ran, deploy_ran, out, _fake = vm_red_case(repo, deploy_bench=1)
    assert free_ran
    assert not deploy_ran
    assert "bench deploy red" in line_of(out, "live:bench")


def test_control_the_old_rule_skips_the_none_box(repo, monkeypatch):
    monkeypatch.setattr(proof_cycle, "vm_red_split", lambda charged: ([], list(charged)))
    vm_skipped, free_ran, _deploy_ran, _out, _fake = vm_red_case(repo)
    assert vm_skipped
    assert not free_ran


def test_control_without_the_split_the_vm_box_is_recorded(repo, monkeypatch):
    monkeypatch.setattr(proof_cycle, "vm_red_split", lambda charged: (list(charged), []))
    vm_skipped, _free_ran, _deploy_ran, _out, _fake = vm_red_case(repo)
    assert not vm_skipped


def test_with_vm_green_the_selection_ignores_the_need(repo):
    """With a green vm every box is recorded, as before the split: the calls equal those of the same boxes with no need read."""

    def records(boxes):
        fake = Fake(repo.parent / "console-proof", boxes=boxes, phases=SPLIT_PHASES)
        rc, out = cycle(repo, fake)
        return rc, sorted(c for c in fake.calls if c[0] == "record"), steps(out)

    stripped = tuple(dataclasses.replace(b, need="") for b in SPLIT_BOXES)
    got, before = records(SPLIT_BOXES), records(stripped)
    assert got == before
    assert got[0] == 0
    assert len(got[1]) == len(SPLIT_BOXES)


def test_an_unknown_need_is_skipped_on_a_red_vm():
    """A box whose need was not read (""), or a malformed one, keeps today's rule: skipped on a red vm."""
    run, skipped = proof_cycle.vm_red_split(
        [
            LADDER_BOX,
            VM_NEED_BOX,
            FREE_BOX,
            DEPLOY_NEED_BOX,
            proof_cycle.LiveBox(PLAN_B, "bbbb0005", "hostinger", "c", need="pushed-head"),
        ]
    )
    assert [b.sig for b in run] == ["bbbb0004", "aaaa0004"]
    assert [b.sig for b in skipped] == ["bbbb0002", "bbbb0003", "bbbb0005"]


def test_a_red_bench_deploy_reds_only_the_bench_boxes(repo, fake):
    fake.rcs["deploy_bench"] = 1
    rc, out = cycle(repo, fake)
    assert rc == 1
    got = {s[0]: s[1] for s in steps(out)}
    assert got == {
        "freeze": "rc=0",
        "preflight": "rc=0",
        "prepare": "rc=0",
        "vm": "rc=0",
        "bench": "rc=1",
        "live:bench": "rc=1",
        "provision:hostinger": "rc=0",
        "live:hostinger": "rc=0",
    }
    assert not any(c[0] == "record" and c[1] == "bench" for c in fake.calls)
    assert ("deploy", "deploy_proxy") not in fake.calls
    assert ("record", "hostinger", "bbbb0001") in fake.calls


# --------------------------------------------------------------------------- the lanes


def serial(lanes):
    """The control: the lanes one after another, in order (vm, bench, then each other target)."""
    return [lane() for lane in lanes]


def vm_waits_for(fake, *calls, timeout=3.0):
    """The vm runner returns once every call in `calls` was logged, or after `timeout`; `fake.vm_saw` says which."""

    def hook():
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            with fake.lock:
                if all(c in fake.calls for c in calls):
                    fake.vm_saw = True
                    return
            time.sleep(0.02)
        fake.vm_saw = False

    fake.vm_hook = hook


def overlap_holds(repo, live):
    fake = Fake(repo.parent / "console-proof", boxes=(PROXY_BOX, HOST_BOX))
    vm_waits_for(fake, ("deploy", "deploy_proxy"), ("record", "hostinger", "bbbb0001"))
    rc, out = cycle(repo, fake, live=live)
    return rc == 0 and fake.vm_saw, out


def test_the_bench_deploy_and_a_no_ladder_box_finish_before_vm_returns(repo):
    held, out = overlap_holds(repo, None)
    assert held, out


def test_control_serial_lanes_fail_the_overlap_case(repo):
    held, _out = overlap_holds(repo, serial)
    assert not held


def test_a_ladder_charged_box_starts_only_after_vm(repo):
    fake = Fake(
        repo.parent / "console-proof", boxes=(HOST_BOX, LADDER_BOX), phases={"bbbb0002": RENET}
    )
    vm_waits_for(fake, ("record", "hostinger", "bbbb0001"))
    rc, out = cycle(repo, fake)
    assert rc == 0, out
    assert fake.vm_saw
    calls = fake.calls
    assert calls.index(("record", "hostinger", "bbbb0002")) > calls.index(("vm-end",))


ACCOUNT = frozenset({"account"})
SIDE_ADMITS = {("account",): ("vm-sides-end",), ("renet",): ("vm-end",)}


def sided_fake(repo, **kw):
    return Fake(
        repo.parent / "console-proof",
        boxes=(BENCH_BOX, LADDER_BOX),
        phases={"aaaa0001": ACCOUNT, "bbbb0002": RENET},
        admit_after=SIDE_ADMITS,
        **kw,
    )


def test_an_account_ladder_box_is_recorded_before_the_full_vm_run_ends(repo):
    fake = sided_fake(repo)
    vm_waits_for(fake, ("record", "bench", "aaaa0001"))
    rc, out = cycle(repo, fake)
    assert rc == 0, out
    assert fake.vm_saw
    calls = fake.calls
    assert ("vm", SHA, ("account",)) in calls
    # Operator ruling ASKED:2026-12-09T08:20Z: the account side once, then renet alone; the two receipts pair into one full proof, so no full run repeats the account legs.
    assert calls.index(("vm", SHA, ("account",))) < calls.index(("vm", SHA, ("renet",)))
    assert ("vm", SHA) not in calls
    assert calls.index(("record", "bench", "aaaa0001")) < calls.index(("vm-end",))
    assert calls.index(("record", "hostinger", "bbbb0002")) > calls.index(("vm-end",))
    assert step_of(out, "vm") == ["vm", "rc=0"]
    assert "--sides account" in line_of(out, "vm")
    assert "--sides renet" in line_of(out, "vm")


def test_a_renet_run_that_does_not_pair_falls_back_to_the_full_run(repo):
    """The renet receipt does not pair with the account one (two runs of different commits, vm_tier.pair_refusal), so the snapshot holds no full proof: the full run follows, as before the pair."""
    fake = sided_fake(repo)
    fake.pair_refused = True
    rc, out = cycle(repo, fake)
    assert rc == 0, out
    calls = fake.calls
    assert calls.index(("vm", SHA, ("account",))) < calls.index(("vm", SHA, ("renet",)))
    assert calls.index(("vm", SHA, ("renet",))) < calls.index(("vm", SHA))
    assert "no full proof of the pair" in line_of(out, "vm")
    assert ("record", "hostinger", "bbbb0002") in calls


def test_a_red_renet_run_after_the_account_run_stops_without_the_full_run(repo):
    fake = sided_fake(repo, rcs={"vm-renet": 1})
    rc, out = cycle(repo, fake)
    assert rc == 1, out
    assert ("vm", SHA, ("renet",)) in fake.calls
    assert ("vm", SHA) not in fake.calls
    assert step_of(out, "vm") == ["vm", "rc=1"]
    assert ("record", "hostinger", "bbbb0002") not in fake.calls


def test_an_account_only_ladder_without_vm_in_targets_skips_the_full_vm_run(repo):
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(BENCH_BOX,),
        phases={"aaaa0001": ACCOUNT},
        admit_after=SIDE_ADMITS,
    )
    rc, out = cycle(repo, fake, targets=["bench"])
    assert rc == 0, out
    assert ("vm", SHA, ("account",)) in fake.calls
    assert ("vm", SHA) not in fake.calls
    assert ("record", "bench", "aaaa0001") in fake.calls


def test_control_a_renet_ladder_without_vm_in_targets_still_runs_the_renet_side(repo):
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(BENCH_BOX, LADDER_BOX),
        phases={"aaaa0001": ACCOUNT, "bbbb0002": RENET},
        admit_after=SIDE_ADMITS,
    )
    rc, out = cycle(repo, fake, targets=["bench", "hostinger"])
    assert rc == 0, out
    assert ("vm", SHA, ("renet",)) in fake.calls
    assert ("record", "hostinger", "bbbb0002") in fake.calls


def test_a_renet_only_ladder_without_vm_in_targets_runs_the_renet_side_alone(repo):
    """Renet side first: no full run takes the account legs the waiting boxes do not need."""
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(LADDER_BOX,),
        phases={"bbbb0002": RENET},
        admit_after=SIDE_ADMITS,
    )
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    assert ("vm", SHA, ("renet",)) in fake.calls
    assert ("vm", SHA) not in fake.calls
    assert ("vm", SHA, ("account",)) not in fake.calls
    assert "--sides renet" in line_of(out, "vm")
    assert ("record", "hostinger", "bbbb0002") in fake.calls


def test_control_with_vm_in_targets_a_renet_only_ladder_takes_the_full_run(repo):
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(LADDER_BOX,),
        phases={"bbbb0002": RENET},
        admit_after=SIDE_ADMITS,
    )
    rc, out = cycle(repo, fake, targets=["vm", "hostinger"])
    assert rc == 0, out
    assert ("vm", SHA) in fake.calls
    assert ("vm", SHA, ("renet",)) not in fake.calls


BOTH_BOX = proof_cycle.LiveBox(
    PLAN_B, "bbbb0005", "hostinger", "renet-both", "eu-bench", "renet-hash"
)


def test_with_vm_in_targets_a_red_account_run_runs_no_renet_side(repo):
    """Review b5f1a6cb.1: the renet side beside a red account run is the vm-not-a-target path only."""
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(BENCH_BOX, LADDER_BOX),
        rcs={"vm-sides": 1},
        phases={"aaaa0001": ACCOUNT, "bbbb0002": RENET},
        admit_after=SIDE_ADMITS,
    )
    rc, out = cycle(repo, fake, targets=["vm", "bench", "hostinger"])
    assert rc == 1
    assert ("vm", SHA, ("account",)) in fake.calls
    assert ("vm", SHA, ("renet",)) not in fake.calls
    assert "the renet side alone" not in line_of(out, "vm")


def test_a_red_account_side_still_opens_the_renet_only_gate(repo):
    """The account run is red: the renet-only ladder still takes the renet side and its box runs; the account-charged and the both-phase boxes stay refused (the narrowed receipt reads phase-missing for account)."""
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(BENCH_BOX, LADDER_BOX, BOTH_BOX),
        rcs={"vm-sides": 1},
        phases={"aaaa0001": ACCOUNT, "bbbb0002": RENET, "bbbb0005": ACCOUNT | RENET},
        # The both-phase ladder admits only on a full run's receipt, which never comes.
        admit_after={**SIDE_ADMITS, ("account", "renet"): ("vm-full",)},
    )
    rc, out = cycle(repo, fake, targets=["bench", "hostinger"])
    assert rc == 1
    calls = fake.calls
    assert calls.index(("vm", SHA, ("account",))) < calls.index(("vm", SHA, ("renet",)))
    assert ("vm", SHA) not in calls
    assert step_of(out, "vm") == ["vm", "rc=1"]
    assert "the renet side alone" in line_of(out, "vm")
    assert ("record", "hostinger", "bbbb0002") in calls
    assert ("record", "bench", "aaaa0001") not in calls
    assert ("record", "hostinger", "bbbb0005") not in calls


def test_a_red_renet_run_still_records_the_account_ladder_box(repo):
    fake = sided_fake(repo, rcs={"vm-renet": 1})
    rc, _out = cycle(repo, fake)
    assert rc == 1
    assert ("record", "bench", "aaaa0001") in fake.calls
    assert ("record", "hostinger", "bbbb0002") not in fake.calls


def test_a_red_full_run_after_an_unpaired_renet_run_still_records_the_account_ladder_box(repo):
    fake = sided_fake(repo, rcs={"vm": 1})
    fake.pair_refused = True
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert ("vm", SHA) in fake.calls
    assert step_of(out, "vm") == ["vm", "rc=1"]
    assert ("record", "bench", "aaaa0001") in fake.calls
    assert ("record", "hostinger", "bbbb0002") not in fake.calls


def test_the_default_emit_writes_the_step_lines_to_a_dated_file(repo, capsys):
    fake = Fake(repo.parent / "console-proof", boxes=ALL)
    rc = proof_cycle.run_cycle(repo, me=ME, runners=fake.runners(), targets=["vm", "bench"])
    assert rc == 0
    shown = [x for x in capsys.readouterr().out.splitlines() if x.startswith("step ")]
    files = sorted((repo / ".ci" / "cache" / "proof-cycle").glob("steps-*.log"))
    assert len(files) == 1
    saved = files[0].read_text(encoding="utf-8").splitlines()
    assert [re.sub(r" gap=\d+s start=\S+ end=\S+$", "", x) for x in saved] == shown
    assert shown[0].startswith("step freeze rc=0")


def test_a_raising_lane_reds_itself_and_the_others_still_tick(repo, fake):
    plain = fake.record

    def record(tree, main, box, me):
        if box.target == "bench":
            raise OSError("ssh died")
        return plain(tree, main, box, me)

    cast("Any", fake).record = record
    rc, out = cycle(repo, fake)
    assert rc == 1
    got = {s[0]: s[1] for s in steps(out)}
    assert got["live:bench"] == "rc=1"
    assert got["live:hostinger"] == "rc=0"
    assert any("--plan-tick" in line and "bbbb0001" in line for line in out)


def swapped_mid_cycle(repo):
    """The vm lane swaps the snapshot file's sha once the first hostinger box is recorded, as a re-freeze would; the ladder box runs after it."""
    fake = Fake(
        repo.parent / "console-proof", boxes=(HOST_BOX, LADDER_BOX), phases={"bbbb0002": RENET}
    )
    vm_waits_for(fake, ("record", "hostinger", "bbbb0001"))
    plain = fake.vm_hook

    def hook():
        plain()
        fake.snap_sha = "d" * 40

    fake.vm_hook = hook
    return fake, cycle(repo, fake, targets=["vm", "hostinger"])


def test_a_snapshot_swapped_mid_cycle_reds_the_target(repo):
    fake, (rc, out) = swapped_mid_cycle(repo)
    assert rc == 1
    line = next(line for line in out if line.startswith("step live:hostinger"))
    assert "rc=1" in line
    assert "snapshot moved" in line
    assert ("record", "hostinger", "bbbb0002") not in fake.calls
    assert not any("--plan-tick" in t and "bbbb0002" in t for t in out)


def test_control_without_the_pin_the_swap_goes_unnoticed(repo, monkeypatch):
    monkeypatch.setattr(proof_cycle, "pin_refusal", lambda _ctx: None)
    fake, (rc, out) = swapped_mid_cycle(repo)
    assert rc == 0, out
    assert ("record", "hostinger", "bbbb0002") in fake.calls


def test_a_snapshot_swapped_before_the_lanes_is_re_synced(repo, fake):
    plain = fake.prepare

    def prepare(tree):
        fake.snap_sha = "e" * 40 if fake.kinds().count("prepare") == 0 else fake.snap_sha
        return plain(tree)

    fake.prepare = prepare
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    assert "resync" in [s[0] for s in steps(out)]
    assert any("at proof snapshot %s" % ("e" * 12) in line for line in out if "--plan-tick" in line)


def test_ladder_boxes_start_at_once_when_vm_is_no_target(repo):
    fake = Fake(repo.parent / "console-proof", boxes=(LADDER_BOX,), phases={"bbbb0002": RENET})
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    assert ("record", "hostinger", "bbbb0002") in fake.calls


# --------------------------------------------------------------------------- independence of the live targets


def serial_stop_at_first_red(lanes):
    """The control: the lanes one after another, every lane after the first red one not run."""
    results, red = [], False
    for lane in lanes:
        if red:
            results.append([(name, proof_cycle.Outcome(1, "not run")) for name in lane.names])
            continue
        result = lane()
        results.append(result)
        red = any(o.rc for _name, o in result)
    return results


def independence_holds(repo, live):
    fake = Fake(repo.parent / "console-proof", boxes=ALL, rcs={"aaaa0001": 1})
    rc, out = cycle(repo, fake, live=live)
    ran_hostinger = ("record", "hostinger", "bbbb0001") in fake.calls
    ticked = any("--plan-tick" in line and "bbbb0001" in line for line in out)
    return (
        rc == 1
        and ["live:bench", "rc=1"] in steps(out)
        and ["live:hostinger", "rc=0"] in steps(out)
        and ran_hostinger
        and ticked
    )


def test_a_red_live_target_does_not_stop_the_others(repo):
    assert independence_holds(repo, None)


def test_control_serial_live_targets_fail_the_independence_case(repo):
    assert not independence_holds(repo, serial_stop_at_first_red)


def test_the_live_targets_run_in_parallel(repo):
    """Both targets are inside their first record at once: a barrier for two passes only when neither waits for the other."""
    barrier = threading.Barrier(2, timeout=10)
    fake = Fake(repo.parent / "console-proof", boxes=(BENCH_BOX, HOST_BOX))
    plain = fake.record

    def record(tree, main, box, me):
        barrier.wait()
        return plain(tree, main, box, me)

    cast("Any", fake).record = record
    rc, out = cycle(repo, fake)
    assert rc == 0, out


def test_a_red_box_does_not_stop_its_targets_next_box(repo, fake):
    fake.rcs["aaaa0001"] = 1
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert ("record", "bench", "aaaa0002") in fake.calls
    line = next(line for line in out if line.startswith("step live:bench"))
    assert "1 red" in line
    assert any(line.startswith("red live:bench") and "aaaa0001" in line for line in out)


# --------------------------------------------------------------------------- the printed tick lines


def test_every_verified_row_yields_its_plan_tick_line_and_one_commit_line(repo, fake):
    fake.rcs["aaaa0002"] = 1
    _rc, out = cycle(repo, fake, task="29d3123a")
    ticks = [line for line in out if "--plan-tick" in line]
    assert len(ticks) == 2
    assert any(PLAN_A in t and " aaaa0001 " in t and "lp-aaaa0001" in t for t in ticks)
    assert any(PLAN_B in t and " bbbb0001 " in t and "lp-bbbb0001" in t for t in ticks)
    assert all(
        t.startswith("python3 .claude/hooks/stop/worklist.py --plan-tick %s " % ME) for t in ticks
    )
    assert all(t.endswith(" --write") for t in ticks)
    # The FAILED record and the row already in the ledger before the cycle yield no line.
    assert not any("aaaa0002" in t or "lp-old" in t for t in ticks)
    commits = [line for line in out if line.startswith("git commit")]
    assert len(commits) == 1
    assert out[-1] == commits[0]
    for path in ("agent/ledgers/live-proof.jsonl", ".ci/config/plan-boxes.json", PLAN_A, PLAN_B):
        assert path in commits[0]
    assert "PR-TASK: 29d3123a" in commits[0]
    assert " -- " in commits[0]
    assert "tick 2 live box(es)" in commits[0]


def test_no_verified_row_prints_no_commit_line(repo, fake):
    fake.boxes = []
    rc, out = cycle(repo, fake)
    assert rc == 0
    assert not any(line.startswith("git commit") for line in out)
    assert out[-1] == "no VERIFIED row: nothing to tick"


def test_nothing_is_committed(repo, fake):
    before = (
        git(repo, "rev-parse", "HEAD"),
        git(repo, "status", "--porcelain"),
        git(repo, "rev-list", "--all", "--count"),
    )
    cycle(repo, fake)
    after = (
        git(repo, "rev-parse", "HEAD"),
        git(repo, "status", "--porcelain"),
        git(repo, "rev-list", "--all", "--count"),
    )
    assert before == after


# --------------------------------------------------------------------------- --targets


def test_targets_narrow_the_live_step(repo, fake):
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0
    assert steps(out) == [
        ["freeze", "rc=0"],
        ["preflight", "rc=0"],
        ["prepare", "rc=0"],
        ["vm", "rc=0"],
        ["bench", "rc=0"],
        ["provision:hostinger", "rc=0"],
        ["live:hostinger", "rc=0"],
    ]
    assert ("collect", ("hostinger",)) in fake.calls
    assert [c for c in fake.calls if c[0] == "record"] == [("record", "hostinger", "bbbb0001")]
    assert "vm" not in fake.kinds()
    assert "deploy" not in fake.kinds()
    assert "skipped" in line_of(out, "vm")
    assert "no bench box" in line_of(out, "bench")


def test_an_unknown_target_refuses_before_any_step(repo, fake):
    with pytest.raises(proof_cycle.CycleRefusedError, match="unknown target"):
        cycle(repo, fake, targets=["prod"])
    assert fake.calls == []


def test_the_default_targets_are_vm_and_every_live_target(repo, fake):
    rc, out = cycle(repo, fake, targets=None)
    assert rc == 0
    assert [s[0] for s in steps(out)] == [
        "freeze",
        "preflight",
        "prepare",
        "vm",
        "bench",
        *(
            name
            for t in proof_cycle.live_targets()
            for name in ((["provision:%s" % t] if t == "hostinger" else []) + ["live:%s" % t])
        ),
    ]


# --------------------------------------------------------------------------- refusals


def test_the_cycle_refuses_in_a_lease(repo, fake):
    held = repo / spike.HOLDER / "w-1"
    held.parent.mkdir(parents=True)
    git(repo, "worktree", "add", "-q", "--detach", str(held), "HEAD")
    with pytest.raises(worktree_proof.ProofRefusedError, match="lease"):
        cycle(held, fake)
    assert fake.calls == []


def test_the_cycle_refuses_the_main_checkouts_own_tree(repo, fake):
    fake.tree = repo
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert steps(out) == [["freeze", "rc=1"]]
    assert "main checkout's own tree" in out[0]
    assert "vm" not in fake.kinds()
    assert "record" not in fake.kinds()


def test_the_cycle_holds_the_proof_tree_lock_from_freeze_to_the_end(repo, fake):
    seen = []
    plain = fake.record

    def record(tree, main, box, me):
        lock = worktree_proof.resource_lock.ResourceLock(worktree_proof.LOCK_RESOURCE)
        seen.append(lock.holder())
        return plain(tree, main, box, me)

    def freeze(_main, _at):
        lock = worktree_proof.resource_lock.ResourceLock(worktree_proof.LOCK_RESOURCE)
        seen.append(lock.holder())
        fake.tree.mkdir(exist_ok=True)
        return str(fake.tree)

    fake.record = record
    runners = fake.runners()
    runners.freeze = freeze
    out: list[Any] = []
    rc = proof_cycle.run_cycle(repo, me=ME, targets=["hostinger"], runners=runners, emit=out.append)
    assert rc == 0, out
    assert len(seen) == 2
    assert all("purpose proof cycle" in h for h in seen), seen
    after = worktree_proof.resource_lock.ResourceLock(worktree_proof.LOCK_RESOURCE).holder()
    assert "purpose proof cycle" not in after


def test_the_cycle_refuses_while_another_process_holds_the_lock(repo, fake):
    code = (
        "import sys\n"
        "from rediacc_ci.core import resource_lock as r\n"
        "lock = r.ResourceLock('proof-tree')\n"
        "lock.acquire('another cycle', 0, 'feedface')\n"
        "print('held', flush=True)\n"
        "sys.stdin.read()\n"
    )
    env = dict(os.environ, PYTHONPATH=str(paths.CI_DIR))
    proc = subprocess.Popen(
        [sys.executable, "-c", code],
        env=env,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    )
    try:
        assert proc.stdout is not None
        assert proc.stdout.readline() == "held\n"
        with pytest.raises(worktree_proof.ProofRefusedError, match="another cycle"):
            proof_cycle.run_cycle(repo, me=ME, runners=fake.runners(), emit=[].append)
    finally:
        assert proc.stdin is not None
        proc.stdin.close()
        proc.wait(timeout=10)
        assert proc.stdout is not None
        proc.stdout.close()
    assert fake.calls == []


def test_the_cycle_refuses_a_tree_that_is_no_proof_tree(repo, fake):
    runners = fake.runners()
    runners.is_proof = lambda _t: False
    out: list[Any] = []
    rc = proof_cycle.run_cycle(repo, me=ME, runners=runners, emit=out.append)
    assert rc == 1
    assert "no proof tree" in out[0]
    assert len(out) == 1


def test_cmd_cycle_refuses_in_a_lease_with_rc_1(repo, fake, monkeypatch, capsys):
    held = repo / spike.HOLDER / "w-2"
    held.parent.mkdir(parents=True)
    git(repo, "worktree", "add", "-q", "--detach", str(held), "HEAD")
    monkeypatch.setattr(paths, "repo_root", lambda: held)
    assert proof_cycle.cmd_cycle(["--me", ME], runners=fake.runners()) == 1
    assert capsys.readouterr().out == ""


# --------------------------------------------------------------------------- the kept clone is seated by the cycle


def test_the_vm_step_seats_the_kept_clone_first(repo, fake):
    rc, _out = cycle(repo, fake)
    assert rc == 0
    assert ("seat", SHA) in fake.calls
    assert fake.kinds().index("seat") < fake.kinds().index("vm")


def test_a_red_seat_reds_the_vm_step_and_starts_no_vm_check(repo, fake):
    fake.rcs["seat"] = 1
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert step_of(out, "vm") == ["vm", "rc=1"]
    assert "could not be seated at %s" % SHA[:12] in line_of(out, "vm")
    assert "vm" not in fake.kinds()


def test_a_cycle_without_vm_seats_nothing(repo, fake):
    cycle(repo, fake, targets=["bench", "hostinger"])
    assert "seat" not in fake.kinds()
    assert "vm" not in fake.kinds()


class FakeRun:
    """The subprocess layer: every `subprocess.run` of the module is logged, writes `text` to the sink it was handed and answers `rc`."""

    def __init__(self, rc=0, text=""):
        self.rc = rc
        self.text = text
        self.calls = []

    def __call__(self, argv, **kw):
        self.calls.append((list(argv), kw))
        sink = kw.get("stdout")
        if self.text and sink is not None and hasattr(sink, "write"):
            sink.write(self.text)

        class Done:
            returncode = self.rc
            stdout = self.text

        return Done()


def test_the_vm_check_and_its_repair_wait_their_turn_as_a_proof(tmp_path, monkeypatch):
    """Both runs of the VM check go through `core_lease.py full-run --kind proof`, so neither starts beside a landing's or a push check's gates."""
    run = FakeRun()
    monkeypatch.setattr(proof_cycle.subprocess, "run", run)
    tree = tmp_path / "console-proof"
    assert proof_cycle.run_vm(tree, SHA, sides={"renet"}) == 0
    assert proof_cycle.run_vm_failed(tree, SHA) == 0
    assert proof_cycle.run_prepare(tree) == 0
    vm, failed, prepare = [argv for argv, _kw in run.calls]
    lease = str(pathlib.Path(core_lease.__file__).resolve())
    for argv in (vm, failed):
        assert argv[1:6] == [lease, "full-run", "--kind", "proof", "--"]
        assert argv[7:9] == ["-m", "rediacc_ci.drills.vm_check"]
    assert vm[9:] == ["--commit", SHA, "--changed", "--sides", "renet"]
    assert failed[9:] == ["--commit", SHA, "--failed"]
    # CONTROL: the shared builds are no check run and wait for nothing.
    assert "full-run" not in prepare


def test_the_seat_prepares_the_proof_trees_own_clone_and_runs_no_lane(tmp_path, monkeypatch):
    run = FakeRun()
    monkeypatch.setattr(proof_cycle.subprocess, "run", run)
    tree = tmp_path / "console-proof"
    assert proof_cycle.run_seat(tree, SHA) == 0
    ((argv, kw),) = run.calls
    # The clone is keyed on the tree the command runs from (quick-clone.ts cloneDirFor), so the seat runs from the proof tree with that tree's own tsx and quick-clone module.
    assert kw["cwd"] == tree
    assert argv[0] == str(tree / "node_modules" / ".bin" / "tsx")
    assert kw["env"][proof_cycle.SEAT_SHA_ENV] == SHA
    assert kw["env"][proof_cycle.SEAT_MODULE_ENV] == str(
        tree / "scripts" / "ci-runner" / "quick-clone.ts"
    )
    script = argv[-1]
    assert "prepareClone" in script
    assert "acquireLock" in script
    # No gate lane: a red ci:quick base cannot hold the seat (vm_check.resolve_pin asks only where the clone sits).
    assert "quickMain" not in script
    assert not any("ci:quick" in a or "runner" in a for a in argv[:-1])
    run.rc = 1
    assert proof_cycle.run_seat(tree, SHA) == 1


# --------------------------------------------------------------------------- the ladder preflight


def test_the_preflight_adds_vm_when_a_requested_box_needs_its_receipt(repo):
    fake = Fake(
        repo.parent / "console-proof",
        boxes=ALL,
        phases={"bbbb0001": RENET},
        admits=[False, True],
    )
    rc, out = cycle(repo, fake, targets=["bench", "hostinger"])
    assert rc == 0, out
    assert [s[0] for s in steps(out)] == [
        "freeze",
        "preflight",
        "prepare",
        "vm",
        "bench",
        "live:bench",
        "provision:hostinger",
        "live:hostinger",
    ]
    kinds = fake.kinds()
    assert kinds.index("admit") < kinds.index("seat") < kinds.index("vm")
    # The charged box waits for the green vm; the uncharged bench boxes do not.
    assert fake.calls.index(("record", "hostinger", "bbbb0001")) > fake.calls.index(("vm-end",))
    preflight = next(line for line in out if line.startswith("step preflight"))
    assert "renet" in preflight
    assert LADDER_WHY in preflight
    assert "vm added" in preflight
    assert "added" in next(line for line in out if line.startswith("step vm"))


def test_an_unadmitted_ladder_stops_before_any_deploy_with_one_line(repo):
    fake = Fake(
        repo.parent / "console-proof",
        boxes=ALL,
        phases={"bbbb0001": RENET, "aaaa0001": RENET},
        admits=[False],
    )
    rc, out = cycle(repo, fake, targets=["bench", "hostinger"])
    assert rc == 1
    assert step_of(out, "ladder") == ["ladder", "rc=1"]
    assert len([line for line in out if line.startswith("step ladder")]) == 1
    line = line_of(out, "ladder")
    assert "renet" in line
    assert LADDER_WHY in line
    assert "2 box(es)" in line
    assert "vm_check --commit %s" % SHA in line
    # The ladder-charged boxes are never recorded; the lanes run beside the red vm lane. (The fake plants a ladder on the bench box; the real collect charges a VM-free bench box none, test_collect_boxes_reads_the_open_live_boxes.)
    assert ("record", "hostinger", "bbbb0001") not in fake.calls
    assert ("record", "bench", "aaaa0001") not in fake.calls
    assert step_of(out, "live:hostinger")[1] == "rc=1"


def test_an_admitted_ladder_runs_no_vm_for_live_targets(repo):
    fake = Fake(repo.parent / "console-proof", boxes=ALL, phases={"bbbb0001": RENET}, admits=[True])
    rc, out = cycle(repo, fake, targets=["bench", "hostinger"])
    assert rc == 0
    assert "vm" not in fake.kinds()
    assert "seat" not in fake.kinds()
    assert fake.kinds().count("admit") == 1
    assert "skipped" in next(line for line in out if line.startswith("step vm"))


def test_each_distinct_phase_set_is_judged_once(repo):
    fake = Fake(
        repo.parent / "console-proof",
        boxes=ALL,
        phases={"bbbb0001": RENET, "aaaa0001": RENET, "aaaa0002": frozenset({"account"})},
    )
    cycle(repo, fake, targets=["bench", "hostinger"])
    assert sorted(c for c in fake.calls if c[0] == "admit") == [
        ("admit", ("account",)),
        ("admit", ("renet",)),
    ]


class Verdict:
    def __init__(self, ok, code, message, receipt=None):
        self.ok, self.code, self.message, self.receipt = ok, code, message, receipt


def test_the_ladder_reads_the_main_checkouts_receipt_into_the_proof_tree(tmp_path, monkeypatch):
    tree, main = tmp_path / "console-proof", tmp_path / "console"
    receipt = {"tree": "d" * 40, "runId": "vm-1", "status": "VERIFIED"}
    seen = []

    def admit(root, head_tree, digest, phases, *, inputs_by=None, product_only=False):
        # The ladder judges as the recorder does: with `product_only` (instrument-stale admission).
        assert product_only is True
        seen.append((root, head_tree, digest, frozenset(phases), inputs_by))
        if root == main:
            return Verdict(True, "ok", "VERIFIED receipt vm-1 covers the renet phase", receipt)
        if (proof_cycle.vm_tier.receipt_dir(root) / ("%s.json" % ("d" * 40))).is_file():
            return Verdict(True, "ok", "VERIFIED receipt vm-1 covers the renet phase", receipt)
        return Verdict(False, "no-receipt", "no vm:check receipt exists for tree eeeeeeeeeeee")

    monkeypatch.setattr(proof_cycle.vm_tier, "admit", admit)
    monkeypatch.setattr(proof_cycle, "head_tree_of", lambda _t: "e" * 40)
    monkeypatch.setattr(proof_cycle.S, "inputs", lambda _r, _t: "digest")
    monkeypatch.setattr(proof_cycle.S, "inputs_by", lambda _r, _t: {"renet": "r"})
    ok, why = proof_cycle.ladder_admit(tree, main, RENET)
    assert ok, why
    assert "vm-1" in why
    assert str(main) in why
    assert [s[0] for s in seen] == [tree, main, tree]
    assert all(s[1:] == ("e" * 40, "digest", RENET, {"renet": "r"}) for s in seen)
    # CONTROL: with no admitting receipt in the main checkout either, the refusal is the proof tree's own and nothing is copied.
    monkeypatch.setattr(
        proof_cycle.vm_tier,
        "admit",
        lambda *_a, **_k: Verdict(False, "no-receipt", "no vm:check receipt exists"),
    )
    other = tmp_path / "other-proof"
    ok, why = proof_cycle.ladder_admit(other, main, RENET)
    assert not ok
    assert why == "no-receipt: no vm:check receipt exists"
    assert not proof_cycle.vm_tier.receipt_dir(other).exists()


def test_a_bench_www_box_is_judged_by_its_record_not_held_at_preflight(repo):
    """RED before the bench-www-cache kind: www-smoke was `unrecorded`, so the preflight held every box of it. A box of the recorded kind reaches the live lane."""
    box = proof_cycle.LiveBox(PLAN_A, "aaaa0004", "bench", "www-smoke", None, "bench-www-cache")
    fake = Fake(repo.parent / "console-proof", boxes=(*ALL, box))
    rc, out = cycle(repo, fake, targets=["bench", "hostinger"])
    assert rc == 0, out
    assert ("record", "bench", "aaaa0004") in fake.calls
    preflight = next(line for line in out if line.startswith("step preflight"))
    assert "held" not in preflight or "www-smoke" not in preflight


def test_a_box_whose_check_records_no_deploy_is_held_not_run(repo):
    fake = Fake(repo.parent / "console-proof", boxes=(*ALL, WWW_BOX))
    rc, out = cycle(repo, fake, targets=["bench", "hostinger"])
    assert rc == 0, out
    assert ("record", "bench", "aaaa0003") not in fake.calls
    preflight = next(line for line in out if line.startswith("step preflight"))
    assert "1 held" in preflight
    assert "www-smoke" in preflight
    assert "unrecorded" in preflight
    assert "2 box(es)" in next(line for line in out if line.startswith("step live:bench"))


# --------------------------------------------------------------------------- the red reasons


LADDER_LINE = "NOT_VERIFIED ladder: no VM receipt admits the head tree (%s)" % LADDER_WHY


def test_each_red_box_reason_is_printed_and_identical_reasons_collapse(repo):
    fake = Fake(
        repo.parent / "console-proof",
        boxes=ALL,
        rcs={"aaaa0001": 1, "aaaa0002": 1, "bbbb0001": 1},
        why={
            "aaaa0001": LADDER_LINE,
            "aaaa0002": LADDER_LINE,
            "bbbb0001": "FAILED check-failed: step status exited 1",
        },
    )
    rc, out = cycle(repo, fake, targets=["bench", "hostinger"])
    assert rc == 1
    red = [line for line in out if line.startswith("red ")]
    assert red == [
        "red live:bench 2 box(es): %s [aaaa0001 aaaa0002]" % LADDER_LINE,
        "red live:hostinger 1 box(es): FAILED check-failed: step status exited 1 [bbbb0001]",
    ]
    assert (
        out.index(red[0]) == out.index(next(o for o in out if o.startswith("step live:bench"))) + 1
    )


def test_a_red_box_without_a_reason_still_gets_a_line(repo, fake):
    fake.rcs["aaaa0001"] = 3
    _rc, out = cycle(repo, fake)
    assert "red live:bench 1 box(es): rc=3, no refusal line in its log [aaaa0001]" in out


def test_the_recorder_log_yields_the_first_refusal_line(tmp_path, monkeypatch):
    text = (
        "\u2717 %s; nothing written; log .ci/cache/live-proof/lp-df18a1b11133.log\n" % LADDER_LINE
        + "\u2717 a later line\n"
    )
    run = FakeRun(rc=1, text=text)
    monkeypatch.setattr(proof_cycle.subprocess, "run", run)
    main = tmp_path / "console"
    rc, why = proof_cycle.run_record(tmp_path / "console-proof", main, BENCH_BOX, ME)
    assert (rc, why) == (1, LADDER_LINE)
    logs = list((main / ".ci" / "cache" / "proof-cycle").glob("*-bench-aaaa0001.log"))
    assert len(logs) == 1
    run.rc, run.text = 0, "\u2713 VERIFIED\n"
    assert proof_cycle.run_record(tmp_path / "console-proof", main, BENCH_BOX, ME) == (0, "")


def test_a_bench_box_refreshes_the_bench_allowlist_before_its_record(tmp_path, monkeypatch):
    run = FakeRun()
    monkeypatch.setattr(proof_cycle.subprocess, "run", run)
    proof_cycle.run_record(tmp_path / "console-proof", tmp_path / "console", BENCH_BOX, ME)
    mods = [c[0][2] for c in run.calls]
    assert mods == ["rediacc_ci.ops.bench_access", "rediacc_ci.ops.live_proof"]
    assert run.calls[0][0][3] == "preflight"


def test_a_non_bench_box_runs_no_allowlist_refresh(tmp_path, monkeypatch):
    run = FakeRun()
    monkeypatch.setattr(proof_cycle.subprocess, "run", run)
    box = proof_cycle.LiveBox(PLAN_A, "bbbb0001", "hostinger", "status", "m1", cast("Any", None))
    proof_cycle.run_record(tmp_path / "console-proof", tmp_path / "console", box, ME)
    assert [c[0][2] for c in run.calls] == ["rediacc_ci.ops.live_proof"]


def test_first_refusal_falls_back_to_the_last_output_line():
    assert proof_cycle.first_refusal("$ python3 -m x\nTraceback\nValueError: boom\n") == (
        "ValueError: boom"
    )
    assert proof_cycle.first_refusal("$ python3 -m x\n") == ""


# --------------------------------------------------------------------------- the bound before the live step


def test_a_snapshot_stale_after_the_prepare_is_re_synced_once_before_the_lanes(repo, fake):
    fake.stale = 1
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0
    assert [s[0] for s in steps(out)] == [
        "freeze",
        "preflight",
        "prepare",
        "resync",
        "vm",
        "bench",
        "provision:hostinger",
        "live:hostinger",
    ]
    assert fake.kinds().count("freeze") == 2
    assert fake.kinds().count("prepare") == 2


def test_a_snapshot_still_stale_after_the_resync_stops_the_cycle(repo, fake):
    fake.stale = 2
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert steps(out)[-1] == ["resync", "rc=1"]
    assert "vm" not in fake.kinds()
    assert "record" not in fake.kinds()


def test_each_target_re_checks_the_bound_as_it_starts(repo, fake):
    fake.stale = 0
    cycle(repo, fake, targets=["bench", "hostinger"])
    # One check before the live step, one per target.
    assert fake.kinds().count("fresh") == 3


# --------------------------------------------------------------------------- the real freeze and collection


def test_the_real_freeze_and_bound_check_drive_the_cycle(repo):
    fake = Fake(repo.parent / "unused", boxes=(HOST_BOX,))
    runners = fake.runners()
    runners.freeze = lambda main, at: worktree_proof.make_proof(
        main, at, seed=lambda *_a: None, procs=list
    )
    runners.is_proof = worktree_proof.is_proof_tree
    runners.fresh = worktree_proof.assert_fresh
    runners.snapshot = worktree_proof.read_snapshot
    out: list[Any] = []
    rc = proof_cycle.run_cycle(repo, me=ME, targets=["hostinger"], runners=runners, emit=out.append)
    assert rc == 0, out
    tip = git(repo, "rev-parse", "HEAD")
    assert "vm" not in fake.kinds()
    assert "snapshot %s" % tip[:12] in out[0]
    assert any("at proof snapshot %s" % tip[:12] in line for line in out if "--plan-tick" in line)
    assert git(repo.parent / "console-proof", "rev-parse", "HEAD") == tip


def test_pr_head_reaches_the_freeze_and_the_resync(repo, fake):
    seen = []

    def freeze(_main, at, pr_head=None):
        seen.append((at, pr_head))
        fake.tree.mkdir(exist_ok=True)
        return str(fake.tree)

    runners = fake.runners()
    runners.freeze = freeze
    fake.stale = 1
    out: list[Any] = []
    rc = proof_cycle.run_cycle(
        repo, me=ME, targets=["hostinger"], pr_head="42", runners=runners, emit=out.append
    )
    assert rc == 0, out
    # The resync re-freezes at the PR head again, never at the development tip.
    assert seen == [(None, "42"), (None, "42")]


def test_the_real_freeze_admits_a_pr_head_150_behind(repo):
    old = git(repo, "rev-parse", "HEAD")
    for n in range(150):
        git(repo, "commit", "-q", "--allow-empty", "-m", "dev %d" % n)

    def heads(_main, number):
        if number != "42":
            raise worktree_proof.ProofRefusedError("PR #%s is not open" % number)
        return old

    def freeze(main, at, pr_head=None):
        return worktree_proof.make_proof(
            main, at, pr_head=pr_head, pr_head_of=heads, seed=lambda *_a: None, procs=list
        )

    def fresh(tree):
        return worktree_proof.assert_fresh(tree, pr_head_of=heads)

    fake = Fake(repo.parent / "unused", boxes=(HOST_BOX,))
    runners = fake.runners()
    runners.freeze = freeze
    runners.is_proof = worktree_proof.is_proof_tree
    runners.fresh = fresh
    runners.snapshot = worktree_proof.read_snapshot
    out: list[Any] = []
    rc = proof_cycle.run_cycle(
        repo, me=ME, targets=["hostinger"], pr_head="42", runners=runners, emit=out.append
    )
    assert rc == 0, out
    assert "pr-head #42" in out[0]
    assert git(repo.parent / "console-proof", "rev-parse", "HEAD") == old
    # The control: the same cycle with no PR head refuses the 150-behind sha at the freeze.
    out = []
    rc = proof_cycle.run_cycle(
        repo, me=ME, at=old, targets=["hostinger"], runners=runners, emit=out.append
    )
    assert rc == 1
    assert "BEHIND 150" in out[0]


def test_the_verb_parses_pr_head(repo, monkeypatch):
    seen = {}

    def run(_root, **opts):
        seen.update(opts)
        return 0

    monkeypatch.setattr(proof_cycle, "run_cycle", run)
    monkeypatch.setattr(paths, "repo_root", lambda: repo)
    assert proof_cycle.cmd_cycle(["--me", ME, "--pr-head", "42"]) == 0
    assert seen["pr_head"] == "42"


PLAN_TEXT = """\
# PLAN: a fixture plan

Status: approved
Owns: private/renet/**, private/account/src/**
Live-Proof: bench, hostinger -- the account worker on the eu bench and the renet binary on hostinger, as a fixture of the cycle

## Boxes

- [ ] L1 [live] bench smoke
  Accept: live-proof bench account-smoke
- [ ] L2 [live] hostinger renet
  Accept: live-proof hostinger renet-live machine=eu-bench
- [ ] L3 [live, post-merge] after the merge
  Accept: live-proof bench account-smoke
- [x] L4 [live] already done
  Accept: live-proof bench account-smoke
- [ ] W1 [writer] code, no live accept
"""


def test_collect_boxes_reads_the_open_live_boxes(tmp_path):
    plans = tmp_path / "agent" / "plans"
    plans.mkdir(parents=True)
    (plans / "PLAN-fixture.md").write_text(PLAN_TEXT, encoding="utf-8")
    (plans / "PLAN-undeclared.md").write_text(
        PLAN_TEXT.replace("Live-Proof: bench, hostinger", "Live-Proof: hostinger"),
        encoding="utf-8",
    )
    found = proof_cycle.collect_boxes(tmp_path, ["bench", "hostinger"])
    mine = [(b.plan, b.target, b.check, b.machine) for b in found]
    assert mine == [
        ("agent/plans/PLAN-fixture.md", "bench", "account-smoke", None),
        ("agent/plans/PLAN-fixture.md", "hostinger", "renet-live", "eu-bench"),
        ("agent/plans/PLAN-undeclared.md", "hostinger", "renet-live", "eu-bench"),
    ]
    assert found[0].deploy == "bench-cache"
    # The ladder phases come from the live registry and the box's target: account-smoke on bench is VM-free (a bench box whose deploy is not renet-hash calls only the bench account server, agent/plans/PLAN-local-load-github-feed.md R4), so it waits on no VM phase; renet-live on hostinger (a renet-hash deploy) waits for the renet phase.
    assert found[0].phases == frozenset()
    assert found[1].phases == frozenset({"renet"})
    assert all(len(b.sig) == 8 for b in found)
    narrowed = proof_cycle.collect_boxes(tmp_path, ["hostinger"])
    assert [b.target for b in narrowed] == ["hostinger", "hostinger"]


def test_collect_boxes_reads_each_boxs_need(tmp_path):
    plans = tmp_path / "agent" / "plans"
    plans.mkdir(parents=True)
    text = PLAN_TEXT.replace(
        "machine=eu-bench\n", "machine=eu-bench\n    Needs: verified-vmcheck\n", 1
    )
    (plans / "PLAN-fixture.md").write_text(text, encoding="utf-8")
    found = proof_cycle.collect_boxes(tmp_path, ["bench", "hostinger"])
    assert [(b.target, b.need) for b in found] == [
        ("bench", "none"),
        ("hostinger", "verified-vmcheck"),
    ]


# --------------------------------------------------------------------------- the verb


def test_registered_under_proof_with_help(capsys):
    assert worktree.COMMANDS["proof"] is worktree_proof.cmd_proof
    assert worktree.main(["proof", "cycle", "--help"]) == 0
    assert "worktree proof cycle" in capsys.readouterr().out
    assert worktree.main(["proof", "--help"]) == 0
    assert "proof cycle" in capsys.readouterr().out


def test_the_verb_needs_me_and_refuses_unknown_options(capsys):
    assert worktree.main(["proof", "cycle"]) == 2
    assert worktree.main(["proof", "cycle", "--me", ME, "--bogus"]) == 2
    assert capsys.readouterr().out == ""


def test_the_verb_runs_the_cycle(repo, fake, monkeypatch, capsys):
    monkeypatch.setattr(paths, "repo_root", lambda: repo)
    rc = proof_cycle.cmd_cycle(
        ["--me", ME, "--targets", "hostinger", "--task", "29d3123a"], runners=fake.runners()
    )
    assert rc == 0
    out = capsys.readouterr().out.splitlines()
    assert out[0].startswith("step freeze rc=0")
    assert out[-1].startswith("git commit -m ")


def test_the_module_never_runs_git_commit():
    source = pathlib.Path(proof_cycle.__file__).read_text(encoding="utf-8")
    assert '"commit"' not in source
    assert "'commit'" not in source


# --------------------------------------------------------------------------- `--at green` freezes at the land's marker


def write_marker(repo, text):
    marker = proof_cycle.land_phase.common_dir(repo) / proof_cycle.GREEN_MARKER
    marker.write_text(text, encoding="utf-8")
    return marker


def test_at_green_freezes_at_the_marker_sha(repo, fake):
    write_marker(repo, '{"sha": "%s", "known": {}, "open_delta": {}}' % ("d" * 40))
    rc, _out = cycle(repo, fake, at="green")
    assert rc == 0
    assert fake.calls[0] == ("freeze", "d" * 40)


def test_at_a_plain_sha_ignores_the_marker(repo, fake):
    write_marker(repo, '{"sha": "%s"}' % ("d" * 40))
    cycle(repo, fake, at="e" * 40)
    assert fake.calls[0] == ("freeze", "e" * 40)


def test_at_green_without_a_marker_refuses_naming_the_land(repo, fake):
    with pytest.raises(proof_cycle.CycleRefusedError, match="land --batch-all") as caught:
        cycle(repo, fake, at="green")
    assert proof_cycle.GREEN_MARKER in str(caught.value)
    assert fake.calls == []


@pytest.mark.parametrize("text", ["not json", "[]", '{"sha": ""}', '{"known": {}}', '{"sha": 7}'])
def test_at_green_with_an_unreadable_marker_refuses(repo, fake, text):
    write_marker(repo, text)
    with pytest.raises(proof_cycle.CycleRefusedError, match="sha"):
        cycle(repo, fake, at="green")
    assert fake.calls == []


def test_the_verb_refuses_at_green_without_a_marker_with_rc_1(repo, fake, monkeypatch, capsys):
    monkeypatch.setattr(paths, "repo_root", lambda: repo)
    rc = proof_cycle.cmd_cycle(["--me", ME, "--at", "green"], runners=fake.runners())
    assert rc == 1
    assert capsys.readouterr().out == ""


# --------------------------------------------------------------------------- the receipt-first drills


def test_a_missing_backup_receipt_runs_both_drills_before_vm(repo, fake):
    fake.receipt_ok = False
    rc, out = cycle(repo, fake)
    assert rc == 0
    kinds = fake.kinds()
    assert [c for c in fake.calls if c[0] == "drill"] == [
        ("drill", "backup"),
        ("drill", "backup-onprem"),
    ]
    assert kinds.index("drill") < kinds.index("vm")
    assert ["drills", "rc=0"] in steps(out)


def test_a_present_backup_receipt_runs_no_drill(repo, fake):
    rc, out = cycle(repo, fake)
    assert rc == 0
    assert "drill" not in fake.kinds()
    assert ["drills", "rc=0"] not in steps(out)


def test_a_red_drill_stops_before_vm_and_names_the_drill(repo, fake):
    fake.receipt_ok = False
    fake.rcs["drill-backup-onprem"] = 3
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert step_of(out, "drills") == ["drills", "rc=3"]
    assert "drill backup-onprem: refused: backup-onprem failed" in line_of(out, "drills")
    assert "vm" not in fake.kinds()


def test_a_red_first_drill_does_not_skip_the_second(repo, fake):
    """Each drill boots its own server over its own throwaway data (operator rule 2026-12-22: a failure stops only what depends on it)."""
    fake.receipt_ok = False
    fake.rcs["drill-backup"] = 1
    fake.rcs["drill-backup-onprem"] = 3
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert ("drill", "backup-onprem") in fake.calls
    assert step_of(out, "drills") == ["drills", "rc=1"]
    for name in ("drill backup: ", "drill backup-onprem: "):
        assert name in line_of(out, "drills"), "one line names every red drill"
    assert "vm" not in fake.kinds(), "vm:check needs the receipt of both"


def test_green_drills_that_leave_the_receipt_missing_stop_before_vm(repo, fake):
    fake.receipt_ok = False
    fake.drills_leave_receipt_missing = True
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert step_of(out, "drills") == ["drills", "rc=1"]
    assert "the receipt is still missing" in line_of(out, "drills")
    assert "vm" not in fake.kinds()


def test_the_vm_step_reports_its_own_refusal_when_the_receipt_check_passed(repo, fake):
    """Review 44470fee.1: the receipt is present when the drills step reads it (so no drill runs), and vm:check still refuses with 77; the cycle shows that rc at the vm step. An absent receipt is covered by the drills tests above, since a green drill now restores it."""
    fake.receipt_ok = True
    fake.rcs["vm"] = 77
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert step_of(out, "vm") == ["vm", "rc=77"]
    assert ("receipt",) in fake.calls
    assert "drill" not in fake.kinds()


def test_the_real_receipt_reader_is_vm_checks(monkeypatch):
    seen: list[Any] = []
    monkeypatch.setattr(
        vm_check,
        "backup_receipt_admits",
        lambda _root, tree: cast("Any", seen).append(tree) or (True, "ok"),
    )
    assert proof_cycle.backup_receipt("/x", "T1") == (True, "ok")
    assert seen == ["T1"]


# --------------------------------------------------------------------------- processes the cycle starts


def _child(tree):
    tree.mkdir(exist_ok=True)
    return subprocess.Popen(["tail", "-f", "/dev/null"], cwd=tree, start_new_session=True)


def _reap(*procs):
    for proc in procs:
        if proc.poll() is None:
            proc.kill()
        proc.wait()


def test_a_process_a_lane_started_in_the_tree_is_stopped_after_the_cycle(repo, fake):
    started: list[Any] = []
    orig = fake.deploy

    def deploy(tree, kind):
        if not started:
            started.append(_child(fake.tree))
        return orig(tree, kind)

    fake.deploy = deploy
    try:
        rc, out = cycle(repo, fake)
        assert rc == 0
        assert started[0].wait(timeout=10) == -signal.SIGTERM
        assert "stopped: %d tail -f /dev/null" % started[0].pid in out
    finally:
        _reap(*started)


class _TestSignalled(BaseException):
    """What this test's own SIGTERM handler raises: reaching it means the cycle trapped nothing."""


def test_a_sigterm_after_the_stack_started_stops_it_and_ends_the_cycle(repo, fake):
    """Worklist #3439da4f: SIGTERM's default action ends Python with no `finally`, so a cycle stopped that way left the dev stack it started running in the proof tree. The cycle traps SIGTERM, stops what it started, and ends with CycleSignalledError (128 + 15); its own handler is restored afterwards. The test's handler stands in for the default action, so the test process survives a cycle that traps nothing."""
    started = []

    def deploy(_tree, _kind):
        started.append(_child(fake.tree))
        os.kill(os.getpid(), signal.SIGTERM)
        time.sleep(0.5)
        return 0

    def outer(_signum, _frame):
        raise _TestSignalled

    fake.deploy = deploy
    previous = signal.signal(signal.SIGTERM, outer)
    out: list[Any] = []
    try:
        with pytest.raises(proof_cycle.CycleSignalledError) as caught:
            proof_cycle.run_cycle(
                repo,
                me=ME,
                runners=fake.runners(),
                emit=out.append,
                targets=["vm", "bench", "hostinger"],
            )
        assert caught.value.code == 128 + signal.SIGTERM
        assert signal.getsignal(signal.SIGTERM) is outer
        assert started[0].wait(timeout=10) == -signal.SIGTERM
        assert any(line.startswith("stopped: %d " % started[0].pid) for line in out), out
    finally:
        signal.signal(signal.SIGTERM, previous)
        _reap(*started)


def test_the_cycle_command_answers_a_signal_with_its_exit_code(monkeypatch):
    def signalled(*_a, **_k):
        raise proof_cycle.CycleSignalledError(signal.SIGHUP)

    monkeypatch.setattr(proof_cycle, "run_cycle", signalled)
    assert proof_cycle.cmd_cycle(["--me", ME]) == 128 + signal.SIGHUP


def test_every_child_of_the_cycle_carries_the_proof_cycle_marker(tmp_path):
    """vm:check keeps A0's gateway up for the cycle's next run only under this marker (vm_check.gateway_outlives_run)."""
    assert proof_cycle._env(tmp_path)[vm_check.PROOF_CYCLE_ENV] == "1"


def test_control_a_process_already_in_the_tree_is_left_alone(repo, fake):
    old = _child(fake.tree)
    try:
        rc, out = cycle(repo, fake)
        assert rc == 0
        assert old.poll() is None
        assert not [line for line in out if line.startswith("stopped:")]
    finally:
        _reap(old)


def test_a_lane_that_raises_still_gets_its_children_stopped(repo, fake):
    started = []

    def deploy(_tree, _kind):
        started.append(_child(fake.tree))
        raise OSError("boom")

    fake.deploy = deploy
    try:
        rc, out = cycle(repo, fake)
        assert rc == 1
        assert started[0].wait(timeout=10) == -signal.SIGTERM
        assert any(line.startswith("stopped: %d " % started[0].pid) for line in out)
    finally:
        _reap(*started)


def test_a_process_that_survives_both_signals_fails_the_cycle_and_is_named(repo, fake, monkeypatch):
    """Review f7e06044.1: a survivor is reported on its own line and turns a green cycle red."""
    started: list[Any] = []
    orig = fake.deploy

    def deploy(tree, kind):
        if not started:
            started.append(_child(fake.tree))
        return orig(tree, kind)

    fake.deploy = deploy
    monkeypatch.setattr(proof_cycle, "_signal", lambda *_a: None)
    monkeypatch.setattr(proof_cycle, "STOP_GRACE_SECONDS", 0.2)
    try:
        rc, out = cycle(repo, fake)
        assert rc == 1
        assert any(line.startswith("not stopped: %d " % started[0].pid) for line in out)
    finally:
        _reap(*started)


def test_a_signal_that_fails_with_eperm_is_a_survivor_not_a_silent_pass(repo, fake, monkeypatch):
    started: list[Any] = []
    orig = fake.deploy

    def deploy(tree, kind):
        if not started:
            started.append(_child(fake.tree))
        return orig(tree, kind)

    def refuse(_pid, _sig):
        raise PermissionError(1, "denied")

    fake.deploy = deploy
    monkeypatch.setattr(os, "kill", refuse)
    monkeypatch.setattr(os, "killpg", refuse)
    monkeypatch.setattr(proof_cycle, "STOP_GRACE_SECONDS", 0.2)
    try:
        rc, out = cycle(repo, fake)
        assert rc == 1
        assert any(line.startswith("not stopped: %d " % started[0].pid) for line in out)
    finally:
        monkeypatch.undo()
        _reap(*started)


def test_control_a_stopped_process_leaves_the_rc_alone(repo, fake):
    started: list[Any] = []
    orig = fake.deploy

    def deploy(tree, kind):
        if not started:
            started.append(_child(fake.tree))
        return orig(tree, kind)

    fake.deploy = deploy
    try:
        rc, out = cycle(repo, fake)
        assert rc == 0
        assert not [line for line in out if line.startswith("not stopped:")]
    finally:
        _reap(*started)


@pytest.mark.parametrize("mark", [False, True], ids=["another-agent", "control-the-cycle"])
def test_a_process_another_agent_started_in_the_tree_survives_the_cleanup(fake, monkeypatch, mark):
    """2026-12-23: a cycle's end stopped a bench runner's browsers. An agent's shell without the cycle's mark is not the cycle's; with the mark it is stopped."""
    tree = fake.tree
    tree.mkdir(exist_ok=True)
    monkeypatch.setenv(proof_cycle.AGENT_ENV, "1")
    env = proof_cycle._env(tree) if mark else dict(os.environ)
    child = subprocess.Popen(["tail", "-f", "/dev/null"], cwd=tree, env=env, start_new_session=True)
    time.sleep(0.3)
    lines: list[str] = []
    try:
        assert proof_cycle.stop_started(str(tree), set(), proof_cycle.Runners(), lines.append) == []
        if mark:
            assert child.wait(timeout=10) == -signal.SIGTERM
            assert [line.split(":")[0] for line in lines] == ["stopped"]
        else:
            assert child.poll() is None
            assert [line.split(":")[0] for line in lines] == [
                "left alone, another agent started it"
            ]
    finally:
        _reap(child)


def test_a_group_with_a_member_outside_the_new_set_is_not_signalled_as_a_group(fake):
    """Review f7e06044.2: the new leader's group also holds a pre-existing process; only the leader is signalled."""
    tree = fake.tree
    tree.mkdir(exist_ok=True)
    # one session: a leader in the tree plus a sibling in the same group whose cwd is outside it
    leader = subprocess.Popen(
        ["sh", "-c", "(cd / && exec tail -f /dev/null) & exec tail -f /dev/null"],
        cwd=tree,
        start_new_session=True,
    )
    time.sleep(0.5)
    try:
        proof_cycle.stop_started(str(tree), set(), proof_cycle.Runners(), lambda _l: None)
        assert leader.wait(timeout=10) == -signal.SIGTERM
        siblings = [p for p in proof_cycle._group_members(leader.pid) if p != leader.pid]
        assert siblings, "the outside-cwd sibling must survive the leader's stop"
    finally:
        _reap(leader)
        for pid in proof_cycle._group_members(leader.pid):
            os.kill(pid, signal.SIGKILL)


def test_control_a_group_of_only_new_processes_is_stopped_whole(fake):
    tree = fake.tree
    tree.mkdir(exist_ok=True)
    leader = subprocess.Popen(
        ["sh", "-c", "tail -f /dev/null & exec tail -f /dev/null"],
        cwd=tree,
        start_new_session=True,
    )
    time.sleep(0.5)
    try:
        proof_cycle.stop_started(str(tree), set(), proof_cycle.Runners(), lambda _l: None)
        assert leader.wait(timeout=10) == -signal.SIGTERM
        time.sleep(0.3)
        assert not proof_cycle._group_members(leader.pid)
    finally:
        _reap(leader)
        for pid in proof_cycle._group_members(leader.pid):
            os.kill(pid, signal.SIGKILL)


def test_a_cleanup_failure_does_not_hide_the_lane_error(repo, fake, monkeypatch):
    """Review f7e06044.4: the lane's exception is the one that surfaces."""

    def deploy(_tree, _kind):
        raise KeyboardInterrupt("lane")

    def broken(*_a):
        raise RuntimeError("cleanup")

    fake.deploy = deploy
    monkeypatch.setattr(proof_cycle, "stop_started", broken)
    with pytest.raises(KeyboardInterrupt):
        cycle(repo, fake)


def test_control_a_cleanup_failure_after_a_clean_cycle_still_surfaces(repo, fake, monkeypatch):
    def broken(*_a):
        raise RuntimeError("cleanup")

    monkeypatch.setattr(proof_cycle, "stop_started", broken)
    with pytest.raises(RuntimeError, match="cleanup"):
        cycle(repo, fake)


def test_an_unreadable_ledger_is_refused_not_read_as_no_rows(tmp_path, monkeypatch):
    """Review c20c21f0.2: only a missing ledger is empty; one that exists and cannot be read names itself."""
    ledger = tmp_path / "ledger.jsonl"
    monkeypatch.setattr(proof_cycle.LT, "ledger_path", lambda _main: ledger)
    assert proof_cycle.ledger_rows(tmp_path) == []
    ledger.mkdir()  # reading a directory raises IsADirectoryError, an OSError that is not a missing file
    with pytest.raises(
        proof_cycle.CycleRefusedError, match=r"cannot read the ledger .*ledger\.jsonl"
    ):
        proof_cycle.ledger_rows(tmp_path)


def test_a_readable_ledger_yields_its_rows_and_skips_a_torn_line(tmp_path, monkeypatch):
    """Silent control: a torn line is skipped as before, and the rows of the good lines come back."""
    ledger = tmp_path / "ledger.jsonl"
    ledger.write_text('{"id": 1}\n{torn\n[1]\n{"id": 2}\n', encoding="utf-8")
    monkeypatch.setattr(proof_cycle.LT, "ledger_path", lambda _main: ledger)
    assert proof_cycle.ledger_rows(tmp_path) == [{"id": 1}, {"id": 2}]


def test_an_empty_pr_head_reaches_the_freeze_instead_of_being_dropped(repo, fake):
    """Review 731676c3.1: `--pr-head ""` is handed to the freeze, which refuses it, never run as a development freeze."""
    seen = []

    def freeze(_main, at, pr_head=None):
        seen.append((at, pr_head))
        raise worktree_proof.ProofRefusedError("--pr-head takes a PR number, not ''")

    runners = fake.runners()
    runners.freeze = freeze
    out: list[Any] = []
    rc = proof_cycle.run_cycle(
        repo, me=ME, targets=["hostinger"], pr_head="", runners=runners, emit=out.append
    )
    assert rc == 1
    assert seen == [(None, "")]
    assert any("takes a PR number" in line for line in out)


def test_no_pr_head_freezes_without_the_keyword(repo, fake):
    """Silent control: with no `--pr-head` the freeze is called as it always was, with no pr_head argument."""
    seen = []

    def freeze(_main, at):
        seen.append(at)
        fake.tree.mkdir(exist_ok=True)
        return str(fake.tree)

    runners = fake.runners()
    runners.freeze = freeze
    out: list[Any] = []
    rc = proof_cycle.run_cycle(repo, me=ME, targets=["hostinger"], runners=runners, emit=out.append)
    assert rc == 0, out
    assert seen == [None]


class _Ctx:
    tree = "/nonexistent-tree"
    runners = None


@pytest.mark.parametrize(
    "error",
    [KeyError("gone"), subprocess.CalledProcessError(1, "ps"), TypeError("x"), OSError("io")],
)
def test_a_cleanup_failure_of_any_ordinary_class_never_replaces_the_original(
    monkeypatch, capsys, error
):
    """Review bbf9def5.1: the docstring promise holds beyond OSError, ValueError and RuntimeError."""

    def broken(*_a, **_k):
        raise error

    monkeypatch.setattr(proof_cycle, "stop_started", broken)
    proof_cycle._stop_after_failure(_Ctx(), set(), lambda _l: None)
    assert "cleanup failed" in capsys.readouterr().err


def test_a_clean_cleanup_logs_nothing(monkeypatch, capsys):
    """Silent control: a cleanup that succeeds logs no failure."""
    monkeypatch.setattr(proof_cycle, "stop_started", lambda *_a, **_k: [])
    proof_cycle._stop_after_failure(_Ctx(), set(), lambda _l: None)
    assert "cleanup failed" not in capsys.readouterr().err


def test_an_interrupt_during_cleanup_still_propagates(monkeypatch):
    def interrupted(*_a, **_k):
        raise KeyboardInterrupt

    monkeypatch.setattr(proof_cycle, "stop_started", interrupted)
    with pytest.raises(KeyboardInterrupt):
        proof_cycle._stop_after_failure(_Ctx(), set(), lambda _l: None)


def test_help_and_docstring_state_the_red_vm_rule():
    """Reviews 5e73978e.1 and .2: the usage text names the unknown-need skip and run_target's docstring the red-vm split."""
    flat = " ".join(proof_cycle.CYCLE_HELP.split())
    assert "unknown or malformed" in flat
    doc = " ".join((proof_cycle.run_target.__doc__ or "").split())
    assert "vm_red_split" in doc
    # The rule itself, not only the name: every need that still runs on a red vm is named, and the rest is said to be skipped.
    for need in proof_cycle.VM_FREE_NEEDS:
        assert "`%s`" % need in doc
    assert "red vm" in doc
    assert "the rest are skipped" in doc
    assert " or ".join("`%s`" % n for n in sorted(proof_cycle.VM_FREE_NEEDS, reverse=True)) in doc


def test_the_bench_lane_runs_the_preflight_before_the_first_deploy(repo, fake):
    cycle(repo, fake)
    order = [c[0] for c in fake.calls if c[0] in ("bench-preflight", "deploy")]
    assert order == ["bench-preflight", "deploy", "deploy"]


def test_a_cycle_with_no_bench_box_runs_no_preflight(repo, fake):
    cycle(repo, fake, targets=["hostinger"])
    assert "bench-preflight" not in fake.kinds()


def test_a_red_bench_deploy_names_its_last_line_and_prints_early(repo, fake, capsys):
    fake.rcs["deploy_bench"] = 1
    proof_cycle.LAST_DEPLOY_LINE["deploy_bench"] = "server-info answered 403, expected 200"
    try:
        _rc, out = cycle(repo, fake)
    finally:
        proof_cycle.LAST_DEPLOY_LINE.clear()
    assert "answered 403" in line_of(out, "bench")
    assert "step bench rc=1" in capsys.readouterr().err


def test_the_red_bench_step_reaches_stderr_before_the_bench_stdout_step_line(repo, fake, capsys):
    """Review 7b77c742.2: 'prints early' means the stderr line is already out when the cycle emits the bench stdout step line."""
    fake.rcs["deploy_bench"] = 1
    seen = []
    err = []

    def emit(line):
        err.append(capsys.readouterr().err)
        if line.startswith("step bench "):
            seen.append("".join(err))

    proof_cycle.run_cycle(
        repo, me=ME, runners=fake.runners(), emit=emit, targets=["vm", "bench", "hostinger"]
    )
    assert seen
    assert "step bench rc=1" in seen[0]


def test_a_red_bench_preflight_never_stops_the_deploy(repo, fake):
    """Review 7b77c742.1: a preflight that reports a non-zero rc leaves both deploys running."""
    fake.bench_preflight = lambda _tree: fake.log("bench-preflight") or 1
    cycle(repo, fake)
    assert [c[0] for c in fake.calls if c[0] == "deploy"] == ["deploy", "deploy"]


def test_run_bench_preflight_reports_a_nonzero_rc_and_an_oserror_without_raising(
    monkeypatch, capsys
):
    monkeypatch.setattr(proof_cycle, "_module", lambda *_a, **_k: 3)
    assert proof_cycle.run_bench_preflight("t") == 3
    assert "bench preflight rc=3; deploying anyway" in capsys.readouterr().err

    def boom(*_a, **_k):
        raise OSError("no python")

    monkeypatch.setattr(proof_cycle, "_module", boom)
    assert proof_cycle.run_bench_preflight("t") == 1
    assert "could not run (OSError: no python); deploying anyway" in capsys.readouterr().err


def test_run_bench_preflight_is_silent_on_success(monkeypatch, capsys):
    monkeypatch.setattr(proof_cycle, "_module", lambda *_a, **_k: 0)
    assert proof_cycle.run_bench_preflight("t") == 0
    assert capsys.readouterr().err == ""


NOT_LIVE_WHY = "NOT_VERIFIED not-live: the remote renet hash is not the local one"


def same_check_boxes(machine="hostinger-a"):
    return tuple(
        proof_cycle.LiveBox(
            PLAN_B, "cccc000%d" % n, "hostinger", "renet-live", machine, "renet-hash"
        )
        for n in (1, 2, 3)
    )


def hostinger_records(repo, boxes, rcs, why):
    fake = Fake(repo.parent / "console-proof", boxes=boxes, rcs=rcs, why=why)
    rc, out = cycle(repo, fake, targets=["hostinger"])
    return fake, rc, out


def test_a_not_live_verdict_is_carried_to_the_later_boxes_of_the_same_check(repo):
    boxes = same_check_boxes()
    fake, rc, out = hostinger_records(repo, boxes, {"cccc0001": 1}, {"cccc0001": NOT_LIVE_WHY})
    assert rc == 1
    assert [c for c in fake.calls if c[0] == "record"] == [("record", "hostinger", "cccc0001")]
    line = next(line for line in out if line.startswith("red live:hostinger"))
    assert "3 box(es)" not in line  # the first box keeps its own reason line
    text = "\n".join(out)
    assert "verdict carried from box cccc0001, not run" in text
    assert "cccc0002" in text
    assert "cccc0003" in text
    assert not any(row["id"].startswith("lp-cccc") for row in fake.ledger)


def test_a_step_failure_of_the_shared_run_is_carried_too(repo):
    """THE SHARED RUN (operator ruling ASKED:2026-12-15T11:48Z): a red first run of a key is carried, as a not-live one is; before the ruling every box ran its steps again."""
    boxes = same_check_boxes()
    why = {"cccc0001": "FAILED failed: a step exited 1"}
    fake, rc, out = hostinger_records(repo, boxes, {"cccc0001": 1}, why)
    assert rc == 1
    assert len([c for c in fake.calls if c[0] == "record"]) == 1
    assert "verdict carried from box cccc0001, not run" in "\n".join(out)


def test_control_a_pass_runs_every_box(repo):
    fake, rc, _out = hostinger_records(repo, same_check_boxes(), {}, {})
    assert rc == 0
    assert len([c for c in fake.calls if c[0] == "record"]) == 3


def test_a_not_live_verdict_is_not_carried_to_another_machine(repo):
    other = proof_cycle.LiveBox(
        PLAN_B, "cccc0004", "hostinger", "renet-live", "hostinger-b", "renet-hash"
    )
    boxes = (*same_check_boxes()[:2], other)
    fake, _rc, _out = hostinger_records(repo, boxes, {"cccc0001": 1}, {"cccc0001": NOT_LIVE_WHY})
    assert [c[2] for c in fake.calls if c[0] == "record"] == ["cccc0001", "cccc0004"]


# --------------------------------------------------------------------------- the 2026-12-09 cycle defects


def _tick_for(out, plan):
    return next(line for line in out if "--plan-tick" in line and plan in line)


def test_a_dependency_blocked_box_gets_its_prerequisite_named_and_no_waiver(repo, fake):
    """Operator ruling ASKED:2026-12-22T04:37Z: a prerequisite is worked, never waived; before it this line carried a ready DEPS-WAIVED."""
    fake.blocked_plans = {PLAN_B}
    _rc, out = cycle(repo, fake)
    assert not any("DEPS-WAIVED" in line for line in out), out
    assert not any("--plan-tick" in line and PLAN_B in line for line in out), out
    waits = [line for line in out if line.startswith("waits: %s#" % PLAN_B)]
    assert waits, out
    assert "needs PLAN-y.md" in waits[0]
    commit = next(line for line in out if line.startswith("git commit"))
    assert PLAN_B not in commit
    assert ("deps-open", tuple(sorted({PLAN_A, PLAN_B}))) in fake.calls


def test_control_a_plan_with_finished_prerequisites_keeps_its_tick_line(repo, fake):
    fake.blocked_plans = {PLAN_B}
    _rc, out = cycle(repo, fake)
    line = _tick_for(out, PLAN_A)
    assert "DEPS-WAIVED" not in line
    assert line.endswith("at proof snapshot %s' --write" % SHA[:12]), line


def _plan(root, name, depends, box="- [ ] T1 [live] a box"):
    path = root / "agent" / "plans" / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "# PLAN: %s\n\nStatus: approved\nDepends-On: %s\nPriority: P2 -- fixture\n\n## Tasks\n\n%s\n"
        % (name, depends, box),
        encoding="utf-8",
    )
    return "agent/plans/%s" % name


def test_open_prerequisites_names_only_the_box_waiting_on_an_unfinished_plan(tmp_path):
    root = tmp_path / "graph"
    y = _plan(root, "PLAN-y.md", "no-dep -- a fixture plan that stands alone here")
    x = _plan(root, "PLAN-x.md", "PLAN-y.md -- the fixture waits on y")
    planrec = proof_cycle._hooks_module("wl_planrec")
    rows = [
        {"plan": rel, "box": planrec.open_boxes((root / rel).read_text(encoding="utf-8"))[0][3]}
        for rel in (x, y)
    ]
    held = proof_cycle.open_prerequisites(root, rows)
    assert list(held) == [(x, rows[0]["box"])], held
    text = proof_cycle.prerequisite_text(held[x, rows[0]["box"]])
    assert "PLAN-y.md" in text
    assert "DEPS-WAIVED" not in text, text
    assert proof_cycle.open_prerequisites(root, []) == {}


HELD_SIGNER_WHY = (
    "NOT_VERIFIED held: step signer exited 1: held by the bench production guard "
    "(.ci/config/bench-production.json): signer-bench-eu may be stopped: bench carries production data"
)


def test_a_box_the_bench_production_guard_held_is_held_not_red(repo, fake):
    """2026-12-09: three enterprise boxes went red `step signer exited 1` while the bench production guard had refused the signer-bench-eu stop."""
    fake.rcs["aaaa0001"] = 1
    fake.why["aaaa0001"] = HELD_SIGNER_WHY
    rc, out = cycle(repo, fake)
    assert rc == 0, out
    line = line_of(out, "live:bench")
    assert line.startswith("step live:bench rc=0 "), line
    assert "0 red, 1 held" in line, line
    held = [ln for ln in out if ln.startswith("held live:bench")]
    assert held == ["held live:bench 1 box(es): %s [aaaa0001]" % HELD_SIGNER_WHY]
    assert "bench production guard" in held[0]
    assert not any(ln.startswith("red live:bench") for ln in out)
    assert proof_cycle.CODE_HELD == live_proof.CODE_HELD


def test_control_a_signer_box_failing_for_another_reason_stays_red(repo, fake):
    fake.rcs["aaaa0001"] = 1
    fake.why["aaaa0001"] = "FAILED check-failed: step signer exited 1"
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert any(ln.startswith("red live:bench 1 box(es): FAILED") for ln in out)
    assert not any(ln.startswith("held ") for ln in out)
    assert "held" not in line_of(out, "live:bench")


HELD_DOCKER_WHY = (
    "NOT_VERIFIED held: step status on hostinger: docker daemons run the replaced renet; "
    "restart-services --include-docker needed"
)


def test_a_held_verdict_is_carried_to_the_later_boxes_of_the_same_check(repo):
    boxes = same_check_boxes()
    fake, rc, out = hostinger_records(repo, boxes, {"cccc0001": 1}, {"cccc0001": HELD_DOCKER_WHY})
    assert rc == 0, out
    assert [c for c in fake.calls if c[0] == "record"] == [("record", "hostinger", "cccc0001")]
    held = [ln for ln in out if ln.startswith("held live:hostinger")]
    assert held[0] == "held live:hostinger 1 box(es): %s [cccc0001]" % HELD_DOCKER_WHY
    assert "verdict carried from box cccc0001, not run" in held[1]
    assert "3 held" in line_of(out, "live:hostinger")


def test_a_renet_hash_box_provisions_its_machine_first_and_once(repo):
    second = dataclasses.replace(HOST_BOX, sig="bbbb0003", check="renet-other")
    fake = Fake(repo.parent / "console-proof", boxes=(HOST_BOX, second))
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    calls = [c for c in fake.calls if c[0] in ("provision", "record")]
    assert calls == [
        ("provision", "hostinger", "eu-bench"),
        ("record", "hostinger", "bbbb0001"),
        ("record", "hostinger", "bbbb0003"),
    ]
    assert line_of(out, "provision:hostinger").startswith("step provision:hostinger rc=0 ")
    assert [s[0] for s in steps(out)].index("provision:hostinger") < [
        s[0] for s in steps(out)
    ].index("live:hostinger")


def test_a_red_provision_reds_its_step_and_the_recorder_still_judges(repo):
    fake = Fake(repo.parent / "console-proof", boxes=(HOST_BOX,))
    fake.provisions["eu-bench"] = (1, "renet on eu-bench is aaaa; `machine setup` exited 1")
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 1
    assert step_of(out, "provision:hostinger") == ["provision:hostinger", "rc=1"]
    assert ("record", "hostinger", "bbbb0001") in fake.calls


def test_control_a_target_without_a_renet_hash_box_has_no_provision_step(repo):
    plain = dataclasses.replace(HOST_BOX, deploy="tree")
    fake = Fake(repo.parent / "console-proof", boxes=(plain,))
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0
    assert "provision" not in fake.kinds()
    assert "provision:hostinger" not in [s[0] for s in steps(out)]


def test_a_red_vm_with_unadmitted_ladders_never_provisions_or_restarts(repo):
    """A `none` box still runs on a red vm (vm_red_split), but its ladder is unadmitted, so the recorder refuses it before any step: its machine is neither provisioned nor restarted."""
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(FREE_BOX,),
        rcs={"vm": 1},
        phases={"bbbb0004": RENET},
        admits=[False],
    )
    fake.replaced = {"eu-bench"}
    cycle(repo, fake, targets=["vm", "hostinger"])
    assert ("record", "hostinger", "bbbb0004") in fake.calls
    assert "provision" not in fake.kinds()
    assert "restart" not in fake.kinds()


def test_control_an_admitted_ladder_provisions_and_restarts_its_machine(repo):
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(FREE_BOX,),
        phases={"bbbb0004": RENET},
        admits=[False, True],
    )
    fake.replaced = {"eu-bench"}
    rc, out = cycle(repo, fake, targets=["vm", "hostinger"])
    assert rc == 0, out
    assert ("provision", "hostinger", "eu-bench") in fake.calls
    assert ("restart", "hostinger", "eu-bench") in fake.calls


def test_a_ladder_box_skipped_on_a_red_vm_provisions_nothing(repo):
    fake = Fake(
        repo.parent / "console-proof",
        boxes=(dataclasses.replace(LADDER_BOX, need="verified-vmcheck"),),
        rcs={"vm": 1},
        phases={"bbbb0002": RENET},
        admits=[False],
    )
    rc, out = cycle(repo, fake, targets=["vm", "hostinger"])
    assert rc == 1
    assert "provision" not in fake.kinds()
    assert "not run" in line_of(out, "provision:hostinger")


NOON = datetime.datetime(2026, 12, 22, 11, 0, tzinfo=datetime.UTC)
NIGHT = datetime.datetime(2026, 12, 22, 2, 0, tzinfo=datetime.UTC)  # 03:00 in Berlin


@pytest.fixture(autouse=True)
def _at_night(monkeypatch):
    """The do-not-touch list reads the clock, so every test runs at 03:00 in Berlin unless it sets another time."""
    monkeypatch.setattr(proof_cycle, "_utc_now", lambda: NIGHT)


@pytest.mark.parametrize(
    "now",
    [NOON, NIGHT.replace(hour=3, minute=50)],
    ids=["by day", "too late for the restart that follows"],
)
def test_run_provision_leaves_the_machine_alone_outside_the_night(tmp_path, monkeypatch, now):
    """2026-12-22: an engine update restarted mail and cloud with every other repository at any hour."""
    tree, _local = _proof_renet(tmp_path)
    world = ProvisionWorld(["0" * 64])
    monkeypatch.setattr(proof_cycle, "_logged", world)
    monkeypatch.setattr(proof_cycle, "_utc_now", lambda: now)
    rc, detail = proof_cycle.run_provision(tree, tmp_path / "main", "hostinger", "hostinger")
    assert rc == proof_cycle.RC_PROTECTED
    assert "only between 02:00 and 06:00 Europe/Berlin" in detail
    assert not any("setup" in a for a in world.argvs)


def test_no_exit_code_of_a_setup_reads_as_a_refusal(tmp_path, monkeypatch):
    """Review 7596468a.1: a setup that fails with the refusal's own number would be held, not red."""
    assert proof_cycle.RC_PROTECTED not in range(-64, 256)
    tree, _local = _proof_renet(tmp_path)
    monkeypatch.setattr(proof_cycle, "_logged", ProvisionWorld(["0" * 64], setup_rc=75))
    rc, _detail = proof_cycle.run_provision(tree, tmp_path / "main", "hostinger", "hostinger")
    assert rc == 75
    assert proof_cycle.provision_outcome([("hostinger", rc, "setup failed")]).rc == 75


def test_run_restart_runs_nothing_by_day(monkeypatch, tmp_path):
    monkeypatch.setattr(proof_cycle, "_utc_now", lambda: NOON)
    ran, (rc, cause, _fix) = restart_with(monkeypatch, tmp_path, (0, "done\n"))
    assert rc == proof_cycle.RC_PROTECTED
    assert "cloud and mail" in cause
    assert ran == []


def test_an_app_that_stays_down_is_no_reason_to_restart_every_daemon_again(monkeypatch, tmp_path):
    line = "Repository not healthy after the restart: rediacc-docker-2880.service: shop (containers: none)\n"
    ran, (rc, cause, fix) = restart_with(monkeypatch, tmp_path, (1, line))
    assert rc == 1
    assert "rediacc-docker-2880.service" in cause
    assert "restart-services" not in fix
    assert "machine health" in fix
    assert ran.count(RESTART) == 1
    # A daemon that did not come up keeps the restart as its cure.
    failed = "renet daemon restart failed: rediacc-docker-2880.service (pid 7)\n" + line
    _ran, (rc, _cause, fix) = restart_with(monkeypatch, tmp_path, (1, failed))
    assert rc == 1
    assert "restart-services" in fix


def test_run_restart_asks_the_clock_again_after_a_wait(monkeypatch, tmp_path):
    """The wait for another job may outlast the night: the restart is refused then, not run by day."""
    clock = iter([NIGHT, NOON])
    monkeypatch.setattr(proof_cycle, "_utc_now", lambda: next(clock))
    ran, (rc, _cause, _fix) = restart_with(
        monkeypatch,
        tmp_path,
        (proof_cycle.RC_BUSY, "job j1-0123abcd holds the machine\n"),
        (0, "ok\n"),
        (0, "done\n"),
    )
    assert rc == proof_cycle.RC_PROTECTED
    assert ran.count(RESTART) == 1


def test_a_machine_the_list_keeps_holds_its_boxes_and_reds_nothing(repo):
    fake = Fake(repo.parent / "console-proof", boxes=(HOST_BOX,))
    fake.provisions["eu-bench"] = (
        proof_cycle.RC_PROTECTED,
        "renet on eu-bench is not replaced now",
    )
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    assert "record" not in fake.kinds()
    assert "restart" not in fake.kinds()
    assert any("held live:hostinger 1 box(es)" in str(x) for x in out)


def test_a_refused_restart_holds_the_boxes_too(repo):
    fake = Fake(repo.parent / "console-proof", boxes=(HOST_BOX,))
    fake.replaced = {"eu-bench"}
    fake.restarts["eu-bench"] = (proof_cycle.RC_PROTECTED, "not restarted now", "restart")
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    assert "record" not in fake.kinds()


class ProvisionWorld:
    """`proof_cycle._logged` faked: the hash step answers `hashes` in order, and every argv is logged."""

    def __init__(self, hashes, setup_rc=0):
        self.hashes = list(hashes)
        self.setup_rc = setup_rc
        self.argvs = []

    def __call__(self, _tree, argv, _timeout, sink):
        argv = list(argv)
        self.argvs.append(argv)
        sink.write("$ %s\n" % " ".join(argv))
        if "setup" in argv:
            return self.setup_rc, "setup\n"
        return 0, "noise\n%s\n" % self.hashes.pop(0)


def _proof_renet(tmp_path, data=b"renet-bytes"):
    tree = tmp_path / "console-proof"
    binary = tree / "private" / "renet" / "bin" / "renet"
    binary.parent.mkdir(parents=True)
    binary.write_bytes(data)
    return tree, hashlib.sha256(data).hexdigest()


def test_run_provision_runs_machine_setup_when_the_remote_hash_differs(tmp_path, monkeypatch):
    """2026-12-09: `renet on hostinger differs from this CLI`; the dev build never reached the machine, so every renet-live box stayed not-live."""
    tree, local = _proof_renet(tmp_path)
    world = ProvisionWorld(["0" * 64, local])
    monkeypatch.setattr(proof_cycle, "_logged", world)
    rc, detail = proof_cycle.run_provision(tree, tmp_path / "main", "hostinger", "hostinger")
    assert rc == 0, detail
    setup = [a for a in world.argvs if "setup" in a]
    assert setup == [
        [
            "./rdc.sh",
            "--config",
            "eu-bench",
            "machine",
            "setup",
            "hostinger",
            "--yes",
            "--no-converge",
        ]
    ]
    assert "now the proof tree's %s" % local[:12] in detail
    assert not any("restart-services" in " ".join(a) for a in world.argvs)
    assert any("renet hash" in " ".join(a) for a in world.argvs)


def test_control_run_provision_with_a_matching_hash_runs_no_setup(tmp_path, monkeypatch):
    tree, local = _proof_renet(tmp_path)
    world = ProvisionWorld([local])
    monkeypatch.setattr(proof_cycle, "_logged", world)
    rc, detail = proof_cycle.run_provision(tree, tmp_path / "main", "hostinger", "hostinger")
    assert rc == 0
    assert len(world.argvs) == 1
    assert "setup" not in world.argvs[0]
    assert "is the proof tree's" in detail


def test_run_provision_is_red_when_the_hash_still_differs_after_setup(tmp_path, monkeypatch):
    tree, _local = _proof_renet(tmp_path)
    world = ProvisionWorld(["0" * 64, "1" * 64])
    monkeypatch.setattr(proof_cycle, "_logged", world)
    rc, detail = proof_cycle.run_provision(tree, tmp_path / "main", "hostinger", "hostinger")
    assert rc == 1
    assert "still 111111111111" in detail


def test_collect_boxes_skips_a_plan_that_touches_no_surface(tmp_path):
    """Control (defect #397134b4): `live_proof.record` refuses a box whose plan Owns reach no surface the check covers ("touches no surface"), so the collector must not hand it to the bench lane. Red when the collector reads the accept alone."""
    plans = tmp_path / "agent" / "plans"
    plans.mkdir(parents=True)
    (plans / "PLAN-nosurface.md").write_text(
        PLAN_TEXT.replace(
            "Owns: private/renet/**, private/account/src/**", "Owns: scripts/gates/x.ts"
        ),
        encoding="utf-8",
    )
    assert proof_cycle.collect_boxes(tmp_path, ["bench", "hostinger"]) == []


# --------------------------------------------------------------------------- the target preflight (WC6)

OLD_DAEMONS = (
    "docker daemons on eu-bench run the replaced renet: rediacc-docker-1.service",
    "./rdc.sh --config eu-bench machine restart-services eu-bench --include-docker",
)
ALLOWLIST_CAUSE = "the bench IP allowlist refuses this machine: the account call and the bench root both answer 403"


def item_lines(out):
    return [line for line in out if "--add" in line and "preflight red" in line]


def test_old_daemons_raise_one_item_and_no_per_box_hold(repo):
    second = dataclasses.replace(HOST_BOX, sig="bbbb0003", check="renet-other")
    fake = Fake(repo.parent / "console-proof", boxes=(HOST_BOX, second))
    fake.preflights["eu-bench"] = (1, *OLD_DAEMONS)
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 1
    assert "record" not in fake.kinds()
    items = item_lines(out)
    assert len(items) == 1
    assert "restart-services eu-bench --include-docker" in items[0]
    assert not [line for line in out if line.startswith(("held ", "red "))]
    assert "preflight red, 2 box(es) not run: bbbb0001 bbbb0003" in line_of(out, "live:hostinger")


def test_an_allowlist_block_raises_one_item_naming_the_allowlist(repo):
    fake = Fake(repo.parent / "console-proof", boxes=(HOST_BOX,))
    fake.preflights[None] = (1, ALLOWLIST_CAUSE, proof_cycle.ALLOWLIST_PREFLIGHT)
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 1
    assert fake.kinds().count("provision") == 0
    assert "record" not in fake.kinds()
    (item,) = item_lines(out)
    assert "allowlist" in item
    assert "bench_access preflight" in item
    assert item.count("--add") == 1


def test_an_allowlist_block_the_routine_command_clears_runs_the_boxes(repo):
    """2026-12-23: the address had rotated, the command that adds it was named in an item, and no box ran. The control above keeps the item for a block the command does not clear."""

    class Cleared(Fake):
        def bench_preflight(self, _tree):
            self.log("bench-preflight")
            self.preflights.pop(None)
            return 0

    fake = Cleared(repo.parent / "console-proof", boxes=(HOST_BOX,))
    fake.preflights[None] = (1, ALLOWLIST_CAUSE, proof_cycle.ALLOWLIST_PREFLIGHT)
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    assert fake.kinds().count("bench-preflight") == 1
    assert "record" in fake.kinds()
    assert not item_lines(out)


def test_control_green_preflights_run_every_box_and_raise_nothing(repo):
    fake = Fake(repo.parent / "console-proof", boxes=(HOST_BOX,))
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    assert item_lines(out) == []
    assert fake.preflight_calls == [("hostinger", None), ("hostinger", "eu-bench")]


class Logged:
    """Stands in for `proof_cycle._logged`: answers by the argv's tail, and records what ran."""

    def __init__(self, answers):
        self.answers = answers
        self.argvs = []

    def __call__(self, _tree, argv, _timeout, sink, **_kw):
        self.argvs.append(list(argv))
        for key, (rc, out) in self.answers.items():
            if key in argv:
                sink.write(out)
                return rc, out
        raise AssertionError("unexpected argv %r" % (argv,))


def test_an_allowlist_shaped_403_is_told_from_an_api_refusal(tmp_path, monkeypatch):
    logged = Logged({"plan": (1, "Error: HTTP 403 Forbidden\n")})
    monkeypatch.setattr(proof_cycle, "_logged", logged)
    rc, cause, fix = proof_cycle.run_preflight(tmp_path, tmp_path, "hostinger", probe=lambda: 403)
    assert rc == 1
    assert "bench IP allowlist" in cause
    assert fix == proof_cycle.ALLOWLIST_PREFLIGHT
    rc, cause, fix = proof_cycle.run_preflight(tmp_path, tmp_path, "hostinger", probe=lambda: 200)
    assert rc == 1
    assert "bench IP allowlist" not in cause
    assert "account API refused" in cause
    assert "plan status" in fix


def test_a_failed_allowlist_probe_is_named_not_swallowed(tmp_path, monkeypatch):
    monkeypatch.setattr(proof_cycle, "_logged", Logged({"plan": (1, "HTTP 403\n")}))

    def boom():
        raise OSError("no route")

    rc, cause, _fix = proof_cycle.run_preflight(tmp_path, tmp_path, "hostinger", probe=boom)
    assert rc == 1
    assert "probe of the bench root failed (OSError: no route)" in cause


def test_a_green_account_call_passes(tmp_path, monkeypatch):
    monkeypatch.setattr(proof_cycle, "_logged", Logged({"plan": (0, "ok\n")}))
    assert proof_cycle.run_preflight(tmp_path, tmp_path, "hostinger", probe=lambda: 403) == (
        0,
        "",
        "",
    )


def test_the_daemon_check_reads_stale_binary_and_names_a_failed_read(tmp_path, monkeypatch):
    stale = '{"data": {"stale_binary": [{"unit": "rediacc-docker-7.service"}]}}\n'
    monkeypatch.setattr(proof_cycle, "_logged", Logged({"status": (0, stale)}))
    rc, cause, fix = proof_cycle.run_preflight(tmp_path, tmp_path, "hostinger", "hostinger")
    assert rc == 1
    assert "rediacc-docker-7.service" in cause
    assert fix.endswith("machine restart-services hostinger --include-docker")
    monkeypatch.setattr(
        proof_cycle, "_logged", Logged({"status": (0, '{"data": {"stale_binary": []}}')})
    )
    assert proof_cycle.run_preflight(tmp_path, tmp_path, "hostinger", "hostinger")[0] == 0
    monkeypatch.setattr(proof_cycle, "_logged", Logged({"status": (0, "not json")}))
    rc, cause, _fix = proof_cycle.run_preflight(tmp_path, tmp_path, "hostinger", "hostinger")
    assert rc == 1
    assert "no stale_binary" in cause
    monkeypatch.setattr(proof_cycle, "_logged", Logged({"status": (1, "boom\n")}))
    rc, cause, _fix = proof_cycle.run_preflight(tmp_path, tmp_path, "hostinger", "hostinger")
    assert rc == 1
    assert "failed (rc=1)" in cause


# --------------------------------------------------------------------------- the daemon restart after a provision (WC6 chain 2)


def test_a_provision_that_replaced_renet_restarts_the_daemons_once_then_runs_the_boxes(repo):
    second = dataclasses.replace(HOST_BOX, sig="bbbb0003", check="renet-other")
    fake = Fake(repo.parent / "console-proof", boxes=(HOST_BOX, second))
    fake.replaced.add("eu-bench")
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    calls = [c for c in fake.calls if c[0] in ("provision", "restart", "record")]
    assert calls == [
        ("provision", "hostinger", "eu-bench"),
        ("restart", "hostinger", "eu-bench"),
        ("record", "hostinger", "bbbb0001"),
        ("record", "hostinger", "bbbb0003"),
    ]
    assert item_lines(out) == []
    assert not [line for line in out if line.startswith(("held ", "red "))]
    # The daemon check re-reads stale_binary after the restart.
    assert fake.preflight_calls == [("hostinger", None), ("hostinger", "eu-bench")]


def test_control_a_provision_that_replaced_nothing_restarts_nothing(repo):
    fake = Fake(repo.parent / "console-proof", boxes=(HOST_BOX,))
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    assert "restart" not in fake.kinds()


def test_a_failed_restart_raises_the_one_item_and_runs_no_box(repo):
    fake = Fake(repo.parent / "console-proof", boxes=(HOST_BOX,))
    fake.replaced.add("eu-bench")
    fix = "./rdc.sh --config eu-bench machine restart-services eu-bench --include-docker"
    fake.restarts["eu-bench"] = (1, "`%s` failed (rc=1): a unit did not come back" % fix, fix)
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 1
    assert "record" not in fake.kinds()
    (item,) = item_lines(out)
    assert "a unit did not come back" in item
    assert "restart-services eu-bench --include-docker" in item
    assert not [line for line in out if line.startswith(("held ", "red "))]


RESTART = "./rdc.sh --config eu-bench machine restart-services hostinger --include-docker"


def restart_with(monkeypatch, tmp_path, *answers):
    """`run_restart` over a scripted `_logged`: each answer `(rc, output)` in order; the argvs it ran are returned."""
    ran = []
    script = list(answers)

    def fake_logged(_tree, argv, _timeout, sink):
        ran.append(" ".join(argv))
        rc, out = script.pop(0)
        sink.write(out)
        return rc, out

    monkeypatch.setattr(proof_cycle, "_logged", fake_logged)
    return ran, proof_cycle.run_restart(tmp_path, tmp_path, "hostinger", "hostinger")


def test_run_restart_green_runs_the_restart_alone(monkeypatch, tmp_path):
    ran, (rc, _cause, fix) = restart_with(monkeypatch, tmp_path, (0, "done\n"))
    assert rc == 0
    assert fix == RESTART
    assert ran == [RESTART]


def test_run_restart_busy_waits_on_the_holder_then_asks_again(monkeypatch, tmp_path):
    busy = (15, "Refused: held by job j1a2b3c4-0123abcd\n")
    ran, (rc, _cause, _fix) = restart_with(
        monkeypatch, tmp_path, busy, (0, "finished\n"), (0, "restarted\n")
    )
    assert rc == 0
    assert ran[1].endswith("job wait j1a2b3c4-0123abcd --machine hostinger --timeout 30m")
    assert ran[0] == ran[2] == RESTART


def test_run_restart_lost_follow_waits_on_its_own_job(monkeypatch, tmp_path):
    lost = (16, "Detached from job j9-aaaaaaaa. It is still running\n")
    ran, (rc, cause, _fix) = restart_with(monkeypatch, tmp_path, lost, (0, "ok\n"))
    assert rc == 0
    assert "j9-aaaaaaaa" in cause
    assert len(ran) == 2


def test_run_restart_names_every_failure(monkeypatch, tmp_path):
    ran, (rc, cause, _fix) = restart_with(monkeypatch, tmp_path, (1, "boom\n"))
    assert rc == 1
    assert "failed (rc=1)" in cause
    ran, (rc, cause, _fix) = restart_with(monkeypatch, tmp_path, (15, "busy, no id\n"))
    assert rc == 1
    assert "no job id" in cause
    busy = (15, "held by j1-aaaaaaaa\n")
    ran, (rc, cause, fix) = restart_with(monkeypatch, tmp_path, busy, (1, "gone\n"))
    assert rc == 1
    assert "ended rc=1" in cause
    assert "job wait" in fix
    assert len(ran) == 2


def test_run_restart_exhausted_busy_names_the_last_answer_and_a_last_lost_follow_waits(
    monkeypatch, tmp_path
):
    busy = (15, "held by j1-aaaaaaaa\n")
    ok = (0, "finished\n")
    # RESTART_ATTEMPTS busy answers each waited on, then one more busy answer: red, no wait on it.
    answers = [busy] + [ok, busy] * proof_cycle.RESTART_ATTEMPTS
    ran, (rc, cause, _fix) = restart_with(monkeypatch, tmp_path, *answers)
    assert rc == 1
    assert "still answered rc=15" in cause
    assert len(ran) == 1 + 2 * proof_cycle.RESTART_ATTEMPTS
    # The last restart answers a lost follow: its own job is waited on, not reported red.
    lost = (16, "Detached from job j9-bbbbbbbb. It is still running\n")
    answers = [busy] + [ok, busy] * (proof_cycle.RESTART_ATTEMPTS - 1) + [ok, lost, ok]
    ran, (rc, cause, _fix) = restart_with(monkeypatch, tmp_path, *answers)
    assert rc == 0, cause
    assert "j9-bbbbbbbb" in cause
    assert ran[-1].endswith("job wait j9-bbbbbbbb --machine hostinger --timeout 30m")


def test_a_red_preflight_of_one_machine_provisions_no_further_machine_of_the_box(repo, monkeypatch):
    monkeypatch.setattr(proof_cycle, "_machines_of", lambda _box: ("eu-bench", "eu-two"))
    fake = Fake(repo.parent / "console-proof", boxes=(HOST_BOX,))
    fake.preflights["eu-bench"] = (1, *OLD_DAEMONS)
    rc, _out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 1
    assert ("provision", "hostinger", "eu-bench") in fake.calls
    assert ("provision", "hostinger", "eu-two") not in fake.calls
    assert "record" not in fake.kinds()


def test_the_daemon_check_cures_a_stale_non_docker_process_with_the_plain_restart(
    tmp_path, monkeypatch
):
    stale = '{"data": {"stale_binary": [{"exe": "/usr/bin/renet", "pid": 41}]}}\n'
    monkeypatch.setattr(proof_cycle, "_logged", Logged({"status": (0, stale)}))
    rc, cause, fix = proof_cycle.run_preflight(tmp_path, tmp_path, "hostinger", "hostinger")
    assert rc == 1
    assert cause.startswith("processes on hostinger run the replaced renet")
    assert "/usr/bin/renet" in cause
    assert fix.endswith("machine restart-services hostinger")
    assert "--include-docker" not in fix


def test_provision_replaced_reads_the_real_provision_detail():
    assert proof_cycle.provision_replaced(
        "renet on h was e16e5b1294cc, now the proof tree's 9b6e07424522 (`x`)"
    )
    assert not proof_cycle.provision_replaced("renet on h is the proof tree's 9b6e07424522")


def test_the_saved_step_lines_carry_per_step_stamps_and_stdout_stays_plain(repo, capsys):
    """Blind spot 2026-12-08: the saved step lines carried rc and detail only, so the timings table had no per-step wall time."""
    fake = Fake(repo.parent / "console-proof", boxes=ALL)
    proof_cycle.run_cycle(repo, me=ME, runners=fake.runners(), targets=["vm", "bench"])
    shown = capsys.readouterr().out.splitlines()
    saved = sorted((repo / ".ci" / "cache" / "proof-cycle").glob("steps-*.log"))
    assert len(saved) == 1, saved
    lines = saved[0].read_text(encoding="utf-8").splitlines()
    assert lines
    for line in lines:
        assert re.search(r" gap=\d+s start=\S+Z end=\S+Z$", line), line
    # stdout stays the plain lines: the stamps are saved, not printed.
    assert not any("gap=" in line and "start=" in line for line in shown)


def test_step_file_stamps_each_step_from_the_previous_end_and_survives_a_bad_path(tmp_path, capsys):
    t0 = datetime.datetime(2026, 12, 8, 7, 0, 0, tzinfo=datetime.UTC)
    ticks = iter([t0, t0 + datetime.timedelta(seconds=30), t0 + datetime.timedelta(seconds=100)])
    emit = proof_cycle._step_file_emit(tmp_path, clock=lambda: next(ticks))
    emit("step freeze rc=0 snapshot")
    emit("some note")
    emit("step prepare rc=0")
    assert capsys.readouterr().out.splitlines() == [
        "step freeze rc=0 snapshot",
        "some note",
        "step prepare rc=0",
    ]
    saved = sorted((tmp_path / ".ci" / "cache" / "proof-cycle").glob("steps-*.log"))
    assert [p.name for p in saved] == ["steps-20261208T070000Z.log"]
    assert saved[0].read_text(encoding="utf-8").splitlines() == [
        "step freeze rc=0 snapshot gap=30s start=2026-12-08T07:00:00Z end=2026-12-08T07:00:30Z",
        "step prepare rc=0 gap=70s start=2026-12-08T07:00:30Z end=2026-12-08T07:01:40Z",
    ]
    # control: a folder that cannot be written never fails the cycle.
    blocked = tmp_path / "file"
    blocked.write_text("x", encoding="utf-8")
    proof_cycle._step_file_emit(blocked)("step a rc=0")
    assert capsys.readouterr().out.splitlines() == ["step a rc=0"]


# -- the operator's stop ruling for the bench signer boxes (defect f371ced6) -----------------

ASKED_STOP = "ASKED:2026-12-10T07:39Z"


def test_parse_takes_a_protected_stop_answer_and_refuses_a_malformed_one():
    assert (
        proof_cycle.parse(["--me", ME, "--protected-stop-asked", ASKED_STOP])[
            "protected_stop_asked"
        ]
        == ASKED_STOP
    )
    assert proof_cycle.parse(["--me", ME])["protected_stop_asked"] is None
    with pytest.raises(proof_cycle.CycleRefusedError):
        proof_cycle.parse(["--me", ME, "--protected-stop-asked", "ASKED:yes"])


def test_cycle_carries_the_stop_answer_to_the_signer_step(monkeypatch, tmp_path):
    monkeypatch.delenv(proof.PROTECTED_STOP_ASKED_ENV, raising=False)
    seen = {}

    def fake_run_cycle(*_args, **_opts):
        seen["env"] = os.environ.get(proof.PROTECTED_STOP_ASKED_ENV)
        seen["child"] = proof_cycle._env(tmp_path).get(proof.PROTECTED_STOP_ASKED_ENV)
        return 0

    monkeypatch.setattr(proof_cycle, "run_cycle", fake_run_cycle)
    monkeypatch.setattr(paths, "repo_root", lambda: tmp_path)
    assert proof_cycle.cmd_cycle(["--me", ME, "--protected-stop-asked", ASKED_STOP]) == 0
    assert seen["env"] == ASKED_STOP
    # the child environment of every module the cycle runs inherits it
    assert seen["child"] == ASKED_STOP
    assert proof_cycle.cmd_cycle(["--me", ME]) == 0
    assert seen["env"] is None


def test_signer_proof_reads_the_stop_answer_from_the_environment(monkeypatch):
    monkeypatch.setenv(proof.PROTECTED_STOP_ASKED_ENV, ASKED_STOP)
    assert proof.parse(["signer", "--bench"]).protected_stop_asked == ASKED_STOP
    # a verb that stops nothing never takes it, and the flag wins over the environment
    assert proof.parse(["replay", "--bench"]).protected_stop_asked is None
    other = "ASKED:2026-12-10T08:00Z"
    assert (
        proof.parse(["signer", "--bench", "--protected-stop-asked", other]).protected_stop_asked
        == other
    )
    monkeypatch.setenv(proof.PROTECTED_STOP_ASKED_ENV, "ASKED:yes")
    with pytest.raises(SystemExit):
        proof.parse(["signer", "--bench"])
    monkeypatch.delenv(proof.PROTECTED_STOP_ASKED_ENV)
    assert proof.parse(["signer", "--bench"]).protected_stop_asked is None


def test_cycle_restores_the_environment_and_refuses_an_empty_answer(monkeypatch, tmp_path):
    """Controls for review ae863a99.1 (env left set) and .3 (an empty answer dropped silently)."""
    monkeypatch.delenv(proof.PROTECTED_STOP_ASKED_ENV, raising=False)
    monkeypatch.setattr(proof_cycle, "run_cycle", lambda *_a, **_k: 0)
    monkeypatch.setattr(paths, "repo_root", lambda: tmp_path)
    assert proof_cycle.cmd_cycle(["--me", ME, "--protected-stop-asked", ASKED_STOP]) == 0
    assert proof.PROTECTED_STOP_ASKED_ENV not in os.environ
    monkeypatch.setenv(proof.PROTECTED_STOP_ASKED_ENV, "ASKED:2026-12-10T08:00Z")
    assert proof_cycle.cmd_cycle(["--me", ME, "--protected-stop-asked", ASKED_STOP]) == 0
    assert os.environ[proof.PROTECTED_STOP_ASKED_ENV] == "ASKED:2026-12-10T08:00Z"
    with pytest.raises(proof_cycle.CycleRefusedError):
        proof_cycle.parse(["--me", ME, "--protected-stop-asked", ""])


def test_signer_proof_takes_the_environment_answer_on_bench_only(monkeypatch):
    """Control for review ae863a99.2."""
    monkeypatch.setenv(proof.PROTECTED_STOP_ASKED_ENV, ASKED_STOP)
    assert proof.parse(["signer"]).protected_stop_asked is None


def test_cycle_without_the_flag_ignores_an_exported_stop_answer(monkeypatch, tmp_path):
    """Control for review d39fb85c.4: the help says the guard holds the boxes without the flag."""
    monkeypatch.setenv(proof.PROTECTED_STOP_ASKED_ENV, ASKED_STOP)
    seen = {}

    def fake_run_cycle(*_a, **_k):
        seen["child"] = proof_cycle._env(tmp_path).get(proof.PROTECTED_STOP_ASKED_ENV)
        return 0

    monkeypatch.setattr(proof_cycle, "run_cycle", fake_run_cycle)
    monkeypatch.setattr(paths, "repo_root", lambda: tmp_path)
    assert proof_cycle.cmd_cycle(["--me", ME]) == 0
    assert seen["child"] is None
    assert os.environ[proof.PROTECTED_STOP_ASKED_ENV] == ASKED_STOP


HOSTINGER_STATUS_HEAD = (
    '{\n  "success": true,\n  "command": "machine status",\n  "data": {\n'
    '    "system": {"hostname": "<host>"},\n    "containers": [\n'
    '      {"labels": {"traefik.enable": "true",\n      "'
)
HOSTINGER_STATUS_TAIL = (
    'traefik.http.x": "<addr>"}}\n    ],\n'
    '    "stale_binary": [],\n    "backup_staleness": [],\n'
    '    "verify_failures": [],\n    "target_misses": []\n  },\n'
    '  "errors": null,\n  "warnings": [],\n  "metrics": {"duration_ms": 1}\n}\n'
)
STDERR_TIP_CHILD = (
    "import sys\n"
    "sys.stdout.write(sys.argv[1]); sys.stdout.flush()\n"
    "sys.stderr.write('Tip: run with --storage-health\\n'); sys.stderr.flush()\n"
    "sys.stdout.write(sys.argv[2]); sys.stdout.flush()\n"
)


def test_a_stderr_tip_inside_the_status_json_does_not_turn_the_probe_red(tmp_path):
    """The live `machine status hostinger -o json` answer got the CLI's stderr tip inside its stdout (the merged stream), so no JSON parsed and the probe said "no stale_binary" (2026-12-11T14:42Z)."""
    argv = [sys.executable, "-c", STDERR_TIP_CHILD, HOSTINGER_STATUS_HEAD, HOSTINGER_STATUS_TAIL]
    with open(tmp_path / "log", "w", encoding="utf-8") as sink:
        rc, out = proof_cycle._logged(tmp_path, argv, 30, sink, stdout_only=True)
    assert rc == 0
    assert proof_cycle._stale_of(proof_cycle._json_of(out)) == []


def test_a_status_answer_without_stale_binary_stays_red(tmp_path, monkeypatch):
    body = '{"data": {"backup_staleness": []}, "errors": null}'
    monkeypatch.setattr(proof_cycle, "_logged", Logged({"status": (0, body)}))
    rc, cause, _fix = proof_cycle.run_preflight(tmp_path, tmp_path, "hostinger", "hostinger")
    assert rc == 1
    assert "no stale_binary" in cause


def test_stdout_only_keeps_stderr_in_the_log_and_on_a_timeout(tmp_path):
    """A stderr text without a newline does not glue onto the rc line, and a timeout keeps both streams."""
    quiet = "import sys; sys.stdout.write('{}'); sys.stderr.write('tip')"
    with open(tmp_path / "log", "w", encoding="utf-8") as sink:
        rc, out = proof_cycle._logged(
            tmp_path, [sys.executable, "-c", quiet], 30, sink, stdout_only=True
        )
    assert (rc, out) == (0, "{}")
    log = (tmp_path / "log").read_text(encoding="utf-8")
    assert "tip\n# rc=0\n" in log
    slow = "import sys, time; sys.stderr.write('late-tip\\n'); sys.stderr.flush(); time.sleep(30)"
    with open(tmp_path / "log2", "w", encoding="utf-8") as sink:
        rc, out = proof_cycle._logged(
            tmp_path, [sys.executable, "-c", slow], 1, sink, stdout_only=True
        )
    assert rc == 124
    assert "late-tip" in out
    assert "late-tip" in (tmp_path / "log2").read_text(encoding="utf-8")


# --------------------------------------------------------------------------- vm_legs (agent/plans/PLAN-local-load-github-feed.md R3, box LG5)


def test_the_vm_step_names_the_legs_its_receipt_left_to_github(repo, fake, monkeypatch):
    """A green vm step whose receipt deferred external legs under `vm_legs=github` says so on its line, each leg with its local command; with none deferred the line is unchanged."""
    note = "; vm_legs=github left 1 external leg(s) to GitHub, judged at the ready flip: x (`cmd`)"
    monkeypatch.setattr(proof_cycle, "vm_deferred_note", lambda _tree: note)
    rc, out = cycle(repo, fake)
    assert rc == 0
    assert line_of(out, "vm").endswith(note), line_of(out, "vm")
    monkeypatch.setattr(proof_cycle, "vm_deferred_note", lambda _tree: "")
    _rc, plain = cycle(repo, fake)
    assert "vm_legs" not in line_of(plain, "vm")


def test_vm_deferred_note_reads_the_snapshot_trees_receipt(repo):
    vt = proof_cycle.vm_tier
    head = git(repo, "rev-parse", "HEAD^{tree}").strip()
    assert proof_cycle.vm_deferred_note(repo) == ""  # no receipt at all
    vt.write(repo, vm_receipt(tree=head))
    assert proof_cycle.vm_deferred_note(repo) == ""  # a receipt that deferred nothing
    entry = {
        "area": "multi-vm",
        "leg": "multi-machine-11",
        "ciJobs": ["e2e_workers"],
        "command": vt.only_command("5" * 40, "multi-machine-11"),
    }
    vt.write(
        repo, vm_receipt(tree=head, vmLegs={"mode": "github", "deferred": [entry], "compared": []})
    )
    note = proof_cycle.vm_deferred_note(repo)
    assert note.startswith("; vm_legs=github left 1 external leg(s) to GitHub"), note
    assert "multi-machine-11 (`%s`)" % entry["command"] in note, note


# --------------------------------------------------------------------------- the proof order (agent/plans/PLAN-local-load-github-feed.md R4, box LG6)


def test_every_vm_free_bench_box_is_collected_uncharged(tmp_path):
    """Review 76f6e6ed.3, through the real flow: every bench check of the registry whose deploy is not renet-hash and whose surfaces the fixture plan's Owns reaches (`plan_reaches`; a check the plan reaches no surface of is no live box of it) is collected with no ladder phase, so it never waits on the vm lane, red or green, whatever its `Needs:` says. CONTROL: the hostinger renet-hash box keeps its renet phase."""
    checks = proof_cycle.LT.registry()
    free = sorted(
        c
        for c, chk in checks.items()
        if proof_cycle.LT.vm_free("bench", chk.deploy)
        and "bench" in chk.targets
        # The fixture plan's Owns; a check it reaches no surface of is no live box of the plan.
        and proof_cycle.LT.plan_reaches(
            ("private/renet/**", "private/account/src/**"), chk, "bench"
        )
    )
    assert "account-smoke" in free
    assert len(free) >= 3, free
    boxes = "".join(
        "- [ ] B%d [live] %s\n  Accept: live-proof bench %s\n    Needs: verified-vmcheck\n"
        % (n, c, c)
        for n, c in enumerate(free)
    )
    host = "- [ ] L2 [live] hostinger renet\n  Accept: live-proof hostinger renet-live machine=eu-bench\n"
    text = PLAN_TEXT.split("## Boxes", 1)[0] + "## Boxes\n\n" + boxes + host
    plans = tmp_path / "agent" / "plans"
    plans.mkdir(parents=True)
    (plans / "PLAN-fixture.md").write_text(text, encoding="utf-8")
    found = proof_cycle.collect_boxes(tmp_path, ["bench", "hostinger"])
    bench = [b for b in found if b.target == "bench"]
    assert sorted(b.check for b in bench) == free
    assert all(b.phases == frozenset() for b in bench), [(b.check, b.phases) for b in bench]
    assert [b.phases for b in found if b.target == "hostinger"][:1] == [frozenset({"renet"})]


def test_the_vm_ledger_target_is_no_cycle_lane():
    assert "vm" in proof_cycle.S.MAP.live["targets"], "the recorder knows the vm target"
    assert "vm" not in proof_cycle.live_targets()
    assert proof_cycle.known_targets().count("vm") == 1


VM_FIRST_WHY = "NOT_VERIFIED vm-first: a hostinger run needs the same check passed on the local ops VMs first: no `vm` row of check c is in the ledger"


def vm_first_fake(repo, *, vm_rc=0):
    """A hostinger box whose recorder refuses with vm-first until a VERIFIED `vm` row of its check is in the ledger, as the real recorder does."""
    boxes = same_check_boxes()[:2]
    fake = Fake(repo.parent / "console-proof", boxes=boxes)
    plain = fake.record

    def has_vm_row(check):
        return any(
            r.get("target") == "vm" and (r.get("check") or {}).get("id") == check
            for r in fake.ledger
        )

    def record(tree, main, box, me, ran_by=None):
        if box.target == "vm":
            fake.log("record", "vm", box.sig)
            if vm_rc == 0:
                fake.ledger.append(
                    {"status": "VERIFIED", "target": "vm", "check": {"id": box.check}}
                )
                return 0
            return vm_rc, "FAILED failed: a step exited 1"
        if not has_vm_row(box.check):
            fake.log("record", box.target, box.sig)
            return 1, VM_FIRST_WHY
        return plain(tree, main, box, me, ran_by=ran_by)

    cast("Any", fake).record = record
    return fake


def test_a_shared_box_retried_after_vm_first_keeps_its_ran_by(repo):
    """Review 8052e139.2: a later box of a key refused vm-first is retried with the first row's ran_by, so it does not run the steps again."""
    boxes = same_key_boxes(2)
    fake = Fake(repo.parent / "console-proof", boxes=boxes)
    plain = fake.record
    refused = set()
    calls = []

    def record(tree, main, box, me, ran_by=None):
        calls.append((box.target, box.sig, ran_by))
        if box.target == "vm":
            fake.ledger.append({"status": "VERIFIED", "target": "vm", "check": {"id": box.check}})
            return 0
        if box.sig == "c0000001" and box.sig not in refused:
            refused.add(box.sig)
            return 1, VM_FIRST_WHY
        return plain(tree, main, box, me, ran_by=ran_by)

    cast("Any", fake).record = record
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0, out
    assert calls[-1] == ("hostinger", "c0000001", "lp-c0000000"), calls
    assert fake.ran_by == {"c0000000": None, "c0000001": "lp-c0000000"}


def test_a_vm_first_refusal_takes_the_vm_run_once_and_retries_the_box(repo):
    fake = vm_first_fake(repo)
    rc, _out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0
    assert (
        len([c for c in fake.calls if c[:2] == ("record", "vm")]) == 1
    )  # one per check, not per box


def test_control_a_red_vm_run_reds_the_hostinger_boxes_without_retrying(repo):
    fake = vm_first_fake(repo, vm_rc=1)
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 1
    assert len([c for c in fake.calls if c[:2] == ("record", "vm")]) == 1
    assert "ops VMs is red" in "\n".join(out)


def test_ticked_on_live_reads_the_tick_from_the_main_checkouts_plan(tmp_path):
    """A box open in the snapshot but ticked in the main checkout's plan is reported; an open one and a missing plan are not."""
    plans = tmp_path / "agent" / "plans"
    plans.mkdir(parents=True)
    (plans / "PLAN-x.md").write_text(
        "# PLAN-x\n\n## Boxes\n\n"
        "- [x] LP-one [live] The built renet runs on hostinger.\n"
        "  Accept: live-proof hostinger renet-live\n"
        "    (ticked) 2026-12-14T22:49:22Z by me: tick-proven: x\n"
        "- [ ] LP-two [live] Another box that stays open.\n"
        "  Accept: live-proof hostinger renet-live\n",
        encoding="utf-8",
    )
    deps = proof_cycle._hooks_module("wl_plandeps")
    sigs = {b.line: b.sig for b in deps.plan_boxes((plans / "PLAN-x.md").read_text())}
    one, two = (sigs[k] for k in sorted(sigs))
    boxes = [
        proof_cycle.LiveBox("agent/plans/PLAN-x.md", one, "hostinger", "renet-live"),
        proof_cycle.LiveBox("agent/plans/PLAN-x.md", two, "hostinger", "renet-live"),
        proof_cycle.LiveBox("agent/plans/PLAN-gone.md", "deadbeef", "hostinger", "renet-live"),
    ]
    assert proof_cycle.ticked_on_live(tmp_path, boxes) == {("agent/plans/PLAN-x.md", one)}


def test_a_box_ticked_on_the_live_tip_is_not_re_proved_and_an_empty_cycle_says_so(repo):
    fake = Fake(repo.parent / "console-proof", boxes=same_check_boxes())
    ticked = {(b.plan, b.sig) for b in same_check_boxes()[:2]}
    runners = dataclasses.replace(fake.runners(), ticked=lambda _m, _b: ticked)
    out: list[Any] = []
    rc = proof_cycle.run_cycle(repo, me=ME, runners=runners, emit=out.append, targets=["hostinger"])
    assert rc == 0
    recs = [c for c in fake.calls if c[0] == "record"]
    assert [c[2] for c in recs] == ["cccc0003"]
    assert "2 already ticked on the live tip" in "\n".join(out)

    every = dataclasses.replace(
        fake.runners(), ticked=lambda _m, boxes: {(b.plan, b.sig) for b in boxes}
    )
    fake.calls.clear()
    out.clear()
    rc = proof_cycle.run_cycle(repo, me=ME, runners=every, emit=out.append, targets=["hostinger"])
    assert rc == 0
    assert any(line.startswith("nothing to prove") for line in out)
    # Review 30ffcd99.3: with no ledger-proven box there is no tick line and no "nothing to tick" line either.
    assert not any(line.startswith("no VERIFIED row") for line in out), out
    assert not [c for c in fake.calls if c[0] in ("record", "prepare", "vm")]


# --------------------------------------------------------------------------- boxes whose plan's code is owed (item #0a176b06)


def _owed_fixture(tmp_path, verdict, owed=None, owns="src/a/**"):
    """A main checkout holding one investigation row for PLAN_A box aaaa0001 and a git tree whose plan owns `owns`; returns (tree, main, head)."""
    tree = tmp_path / "otree"
    main = tmp_path / "omain"
    (tree / "agent" / "plans").mkdir(parents=True)
    (main / "agent" / "ledgers").mkdir(parents=True)
    git(tree, "init", "-q", "-b", "x")
    (tree / PLAN_A).write_text(
        "# PLAN: a\n\nStatus: in-progress\nOwner: %s\nDepends-On: no-dep -- stands alone\n"
        "Priority: P2\nConcurrency: parallel\nOwns: %s\n\n## Tasks\n\n- [ ] T1 a box\n"
        % (ME, owns),
        encoding="utf-8",
    )
    git(tree, "add", PLAN_A)
    git(tree, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "plan")
    head = git(tree, "rev-parse", "HEAD")
    row = {"plan": PLAN_A, "sig": "aaaa0001", "verdict": verdict, "head": head, "br": "x"}
    if owed:
        row["owed"] = owed
    (main / "agent" / "ledgers" / "plan-investigation.jsonl").write_text(
        json.dumps(row) + "\n", encoding="utf-8"
    )
    return tree, main, head


@pytest.mark.parametrize(
    ("verdict", "owed", "skipped"),
    [
        ("absent", None, True),
        ("partial", "code", True),
        ("partial", None, True),
        ("partial", "live", False),
        ("present", None, False),
    ],
)
def test_run_owed_skips_a_box_whose_code_is_absent_or_owed(tmp_path, verdict, owed, skipped):
    tree, main, _head = _owed_fixture(tmp_path, verdict, owed)
    assert bool(proof_cycle.run_owed(tree, main, BENCH_BOX)) is skipped


def test_run_owed_proves_the_box_again_after_a_commit_in_the_owns(tmp_path):
    tree, main, _head = _owed_fixture(tmp_path, "absent")
    (tree / "src" / "b").mkdir(parents=True)
    commit(tree, "src/b/other.txt")
    assert proof_cycle.run_owed(tree, main, BENCH_BOX)
    (tree / "src" / "a").mkdir(parents=True)
    commit(tree, "src/a/code.txt")
    assert proof_cycle.run_owed(tree, main, BENCH_BOX) == ""


def test_run_owed_yields_to_a_newer_investigation_row(tmp_path):
    tree, main, head = _owed_fixture(tmp_path, "absent")
    ledger = main / "agent" / "ledgers" / "plan-investigation.jsonl"
    newer = {"plan": PLAN_A, "sig": "aaaa0001", "verdict": "present", "head": head, "br": "x"}
    ledger.write_text(
        ledger.read_text(encoding="utf-8") + json.dumps(newer) + "\n", encoding="utf-8"
    )
    assert proof_cycle.run_owed(tree, main, BENCH_BOX) == ""


def test_the_preflight_skips_an_owed_box_and_says_so(repo):
    fake = Fake(repo.parent / "console-proof", boxes=ALL)
    runners = dataclasses.replace(
        fake.runners(), owed=lambda _t, _m, box: "code absent" if box.sig == "aaaa0002" else ""
    )
    out: list[Any] = []
    rc = proof_cycle.run_cycle(
        repo, me=ME, runners=runners, emit=out.append, targets=["vm", "bench", "hostinger"]
    )
    assert rc == 0, out
    assert "2 box(es) to prove" in line_of(out, "preflight")
    assert "1 skipped, never run" in line_of(out, "preflight")
    assert ("record", "bench", "aaaa0002") not in fake.calls
    assert ("record", "bench", "aaaa0001") in fake.calls


def test_run_owed_proves_the_box_again_after_a_rename_out_of_the_owns(tmp_path):
    """Review 42a90012.3: `git diff --name-only` reports a rename by its new path alone, so moving code out of the Owns kept the skip."""
    tree, main, _head = _owed_fixture(tmp_path, "absent")
    (tree / "src" / "a").mkdir(parents=True)
    head = commit(tree, "src/a/code.txt", "a body long enough to be detected as a rename\n" * 5)
    ledger = main / "agent" / "ledgers" / "plan-investigation.jsonl"
    row = {"plan": PLAN_A, "sig": "aaaa0001", "verdict": "absent", "head": head, "br": "x"}
    ledger.write_text(json.dumps(row) + "\n", encoding="utf-8")
    assert proof_cycle.run_owed(tree, main, BENCH_BOX)
    (tree / "other").mkdir()
    git(tree, "mv", "src/a/code.txt", "other/code.txt")
    git(tree, "commit", "-q", "-m", "move the code out of the owns")
    assert proof_cycle.run_owed(tree, main, BENCH_BOX) == ""
