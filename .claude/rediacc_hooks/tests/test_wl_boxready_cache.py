"""One reading per run and the persisted verdicts of `wl_boxready` (the writers-now note's cold path, 2026-12-07).

The post-bash note `writers_now_note.py` measured 15.1 s cold against the hook runner's 10 s kill: `wl_boxready.ready_boxes` 6.2 s, the vm:check probe judged twice (3.2 s), `wl_boxaudit.bindings` read three times and `wl_worktrees.read_world` five. The fix reads each once per run (`wl_worktrees.run_memo`) and keeps the vm:check and ready verdicts under the sha256 of what they read, so a later run on unchanged inputs judges nothing. Every case that proves a reuse has a control proving the input it rests on still moves the answer, and the verdict served from a file is compared with the one judged afresh.
"""

from __future__ import annotations

import importlib
import json
import os
import pathlib
import subprocess
import tempfile
import time
import types
from typing import Any

import pytest

from rediacc_hooks import plan_gate, syspath
from rediacc_hooks.tests.test_plan_gate import _plan_root

syspath.on_sys_path(plan_gate.STOP_DIR)
B = importlib.import_module("wl_boxready")
BA = importlib.import_module("wl_boxaudit")
D = importlib.import_module("wl_plandeps")
W = importlib.import_module("wl_worktrees")


@pytest.fixture(autouse=True)
def _private_tmp(tmp_path, monkeypatch):
    """Every verdict file this suite writes lands under the test's own TMPDIR, and the memo switch is on whatever the caller's environment says."""
    folder = tmp_path / "tmpdir"
    folder.mkdir()
    monkeypatch.setenv("TMPDIR", str(folder))
    monkeypatch.setattr(tempfile, "tempdir", None)
    monkeypatch.delenv("WORKLIST_READ_MEMO", raising=False)


def _git(cwd, *argv):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(
        GIT_AUTHOR_NAME="f",
        GIT_AUTHOR_EMAIL="f@example.invalid",
        GIT_COMMITTER_NAME="f",
        GIT_COMMITTER_EMAIL="f@example.invalid",
    )
    done = subprocess.run(
        ["git", *argv], cwd=str(cwd), env=env, capture_output=True, text=True, check=True
    )
    return done.stdout.strip()


def _plan(boxes, owns="docs/{name}/**"):
    return (
        "# PLAN\nStatus: approved\nOwner: d778be9d\nDepends-On: no-dep -- stands alone in this fixture\n"
        "Priority: P2 -- seed\nConcurrency: parallel\nOwns: %s\n\n## Boxes\n%s" % (owns, boxes)
    )


PLANS = {
    "code": _plan(
        "- [ ] C1 [writer] the parser\n  Owns: docs/code/parser.py\n"
        "- [ ] C2 [writer] the client\n  Owns: docs/code/client.py\n"
        "- [ ] C3 [writer] the tracked one\n  Owns: docs/code/tracked.py\n"
        "- [ ] V1 [live] bench proof\n"
    ),
    "fleet": _plan(
        "- [ ] F1 [writer] the renet side\n  Owns: private/renet/x.go\n    Needs: verified-vmcheck\n"
        "- [ ] F2 [writer] the plan-wide side\n    Needs: verified-vmcheck\n"
        "- [ ] F3 [writer] the tip check\n    Needs: pushed-head\n",
        owns="docs/fleet/**",
    ),
}
LIVE_AGENT = "a0f1e2d3c4b5a6978"


def _sig(name, box_id):
    return next(b.sig for b in D.plan_boxes(PLANS[name]) if b.id == box_id)


def _repo(tmp_path):
    """A committed checkout holding PLANS on the Promoted queue and one vm:check receipt file."""
    root = pathlib.Path(_plan_root(tmp_path / "w", PLANS, list(PLANS)))
    receipts = root / ".ci" / "cache" / "vm-check"
    receipts.mkdir(parents=True)
    (receipts / "receipt.json").write_text("{}", encoding="utf-8")
    _git(root, "init", "-q", "-b", "main")
    _git(root, "add", "agent")
    _git(root, "commit", "-q", "-m", "plans")
    return root


class FakeProof:
    """The two proof modules `vmcheck_admits` imports: a box whose Owns name `renet` charges the renet side, anything else none; `admit` counts its calls and answers `ok`."""

    def __init__(self, ok=True, raises=None):
        self.ok = ok
        self.raises = raises
        self.admits = []

    # surfaces
    def owns_sides(self, owns):
        return frozenset({"renet"}) if any("renet" in g for g in owns) else frozenset()

    def inputs(self, _where, _tree):
        return "digest"

    def inputs_by(self, _where, _tree):
        return {"renet": "digest"}

    # vm_tier
    def receipt_dir(self, where):
        return pathlib.Path(where) / ".ci" / "cache" / "vm-check"

    def chain_for(self, _where, _head):
        return None

    def admit(self, _where, _tree, _digest, sides, _chain, **_kw):
        self.admits.append(tuple(sorted(sides)))
        if self.raises is not None:
            raise self.raises
        return types.SimpleNamespace(ok=self.ok)


@pytest.fixture
def proof(monkeypatch):
    fake = FakeProof()
    monkeypatch.setattr(B, "proof_modules", lambda: (fake, fake))
    return fake


# ---- the run memo ---------------------------------------------------------------------


def test_memoized_computes_once_inside_a_run_and_every_time_outside():
    calls = []

    def compute():
        calls.append(1)
        return len(calls)

    assert W.memoized("k", compute) == 1
    assert W.memoized("k", compute) == 2, "control: outside a run every ask computes"
    with W.run_memo():
        assert W.memoized("k", compute) == 3
        assert W.memoized("k", compute) == 3
        with W.run_memo():
            assert W.memoized("k", compute) == 3, "a nested scope shares the outer memo"
        assert W.memoized("other", compute) == 4
    assert W.memoized("k", compute) == 5, "the memo clears when the outer run ends"


def test_a_computation_that_raises_stores_nothing():
    calls = []

    def flaky():
        calls.append(1)
        if len(calls) == 1:
            raise OSError("first read fails")
        return "read"

    with W.run_memo():
        with pytest.raises(OSError, match="first read fails"):
            W.memoized("k", flaky)
        assert W.memoized("k", flaky) == "read"
    assert len(calls) == 2


def test_read_world_is_read_once_per_run(tmp_path, monkeypatch):
    root = _repo(tmp_path)
    reads: list[Any] = []
    real = W._read_world
    monkeypatch.setattr(W, "_read_world", lambda r: (reads.__iadd__([r]), real(r))[1])
    W.read_world(root)
    W.read_world(root)
    assert len(reads) == 2, "control: outside a run each call reads"
    with W.run_memo():
        first = W.read_world(root)
        assert W.read_world(str(root)) is first
        W.read_world(root)
    assert len(reads) == 3


def test_bindings_are_read_once_per_run_for_the_same_items(tmp_path, monkeypatch):
    root = _repo(tmp_path)
    reads: list[Any] = []
    real = BA._bindings
    monkeypatch.setattr(
        BA, "_bindings", lambda r, **kw: (reads.__iadd__([kw.get("items")]), real(r, **kw))[1]
    )
    items = [{"id": "1", "state": " ", "text": "x"}]
    with W.run_memo():
        BA.bindings(root, items=items)
        BA.bindings(root, items=list(items))
        assert len(reads) == 1
        BA.bindings(root, items=[{"id": "2", "state": " ", "text": "y"}])
        assert len(reads) == 2, "control: other items are another question"
    BA.bindings(root, items=items)
    BA.bindings(root, items=items)
    assert len(reads) == 4, "control: outside a run each call reads"


def test_each_bindings_caller_gets_its_own_outer_dict(tmp_path):
    root = _repo(tmp_path)
    with W.run_memo():
        first = BA.bindings(root)
        first[("x", "y")] = {"state": "planted"}
        assert ("x", "y") not in BA.bindings(root)


# ---- the vm:check verdict ---------------------------------------------------------------


def test_owns_reaching_the_same_sides_share_one_judgement_per_run(tmp_path, proof):
    root = _repo(tmp_path)
    with W.run_memo():
        assert B.vmcheck_admits(root) is True
        assert B.vmcheck_admits(root, ("docs/fleet/**",)) is True
        assert B.vmcheck_admits(root, ("private/renet/x.go",)) is True
    assert proof.admits == [(), ("renet",)]


def test_a_kept_vmcheck_verdict_serves_a_later_process_until_the_receipts_move(tmp_path, proof):
    root = _repo(tmp_path)
    assert B.vmcheck_admits(root) is True
    assert B.vmcheck_admits(root) is True
    assert proof.admits == [()], "the second process judges nothing"
    (root / ".ci" / "cache" / "vm-check" / ("%s.json" % ("a" * 40))).write_text(
        "{}", encoding="utf-8"
    )
    assert B.vmcheck_admits(root) is True
    assert proof.admits == [(), ()], "control: a new receipt file is a new key"
    (root / "agent" / "x").write_text("1", encoding="utf-8")
    _git(root, "add", "agent/x")
    _git(root, "commit", "-q", "-m", "two")
    assert B.vmcheck_admits(root) is True
    assert proof.admits == [(), (), ()], "control: a new HEAD is a new key"


def test_a_kept_verdict_is_the_judged_one_both_ways(tmp_path, monkeypatch):
    root = _repo(tmp_path)
    refuse = FakeProof(ok=False)
    monkeypatch.setattr(B, "proof_modules", lambda: (refuse, refuse))
    assert B.vmcheck_admits(root) is False
    assert B.vmcheck_admits(root) is False
    assert refuse.admits == [()], "a kept no is served as no"


def test_a_failed_judgement_is_never_kept(tmp_path, monkeypatch, capsys):
    root = _repo(tmp_path)
    broken = FakeProof(raises=SyntaxError("invalid syntax"))
    monkeypatch.setattr(B, "proof_modules", lambda: (broken, broken))
    assert B.vmcheck_admits(root) is False
    assert "proof module" in capsys.readouterr().err
    assert B.vmcheck_admits(root) is False
    assert len(broken.admits) == 2, "the no of a broken judgement is judged again"
    fixed = FakeProof()
    monkeypatch.setattr(B, "proof_modules", lambda: (fixed, fixed))
    assert B.vmcheck_admits(root) is True


def test_persistence_off_judges_every_process(tmp_path, proof, monkeypatch):
    monkeypatch.setenv("WORKLIST_READ_MEMO", "off")
    root = _repo(tmp_path)
    B.vmcheck_admits(root)
    B.vmcheck_admits(root)
    assert proof.admits == [(), ()]
    assert not B._verdict_path(B.VM_VERDICT_FILE, root).exists()


@pytest.mark.usefixtures("proof")
def test_an_unreadable_verdict_file_is_named_and_judged_afresh(tmp_path, capsys):
    root = _repo(tmp_path)
    path = B._verdict_path(B.VM_VERDICT_FILE, root)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("{not json", encoding="utf-8")
    assert B.vmcheck_admits(root) is True
    assert "unreadable" in capsys.readouterr().err
    assert json.loads(path.read_text(encoding="utf-8")), "the judged verdict rewrote it"


def test_the_kept_vmcheck_verdicts_are_bounded(tmp_path):
    root = tmp_path
    for n in range(B.VM_VERDICTS_KEEP + 5):
        B.verdict_put(B.VM_VERDICT_FILE, root, "k%d" % n, True)
    doc = json.loads(B._verdict_path(B.VM_VERDICT_FILE, root).read_text(encoding="utf-8"))
    assert len(doc) == B.VM_VERDICTS_KEEP
    assert "k0" not in doc
    assert "k%d" % (B.VM_VERDICTS_KEEP + 4) in doc


# ---- the ready verdict ------------------------------------------------------------------


def _inputs():
    """Items with a tracked box, a closed note and a gone worker, and a binding row holding C2 in a lease."""
    items = [
        {
            "id": "t1",
            "state": ">",
            "worker": LIVE_AGENT,
            "text": "PLAN-code C3 %s" % _sig("code", "C3"),
        },
        {"id": "t2", "state": "x", "worker": LIVE_AGENT, "text": "PLAN-code C1 done"},
        {"id": "t3", "state": ">", "worker": "gone", "text": "PLAN-code C1"},
    ]
    sig = _sig("code", "C2")
    bindings = {
        ("agent/plans/PLAN-code.md", sig): {
            "state": BA.IN_FLIGHT,
            "plan": "agent/plans/PLAN-code.md",
            "sig": sig,
            "lease": "d778be9d-9",
            "status": "live",
            "commits": 1,
        }
    }
    return items, {LIVE_AGENT}, bindings


def _shape(got):
    ready, skipped = got
    return [(b.rel, b.sig, b.id, b.text, b.owns) for b in ready], [
        (k.rel, k.sig, k.id, k.why, k.state) for k in skipped
    ]


def _count_ready(monkeypatch):
    calls = []
    real = B.ready_boxes

    def counted(*a, **kw):
        calls.append(1)
        return real(*a, **kw)

    monkeypatch.setattr(B, "ready_boxes", counted)
    return calls


@pytest.mark.usefixtures("proof")
def test_the_kept_ready_verdict_equals_the_judged_one(tmp_path, monkeypatch):
    root = _repo(tmp_path)
    items, agents, bindings = _inputs()
    judged = B.ready_boxes(
        str(root), items=items, live_agents=agents, bindings=bindings, me="d778be9d"
    )
    ready_ids = [b.id for b in judged[0]]
    # The fixture exercises every reason: a ready box, a tracked one, a bound one, a vm:check box admitted, a push-held one.
    assert ready_ids == ["C1", "F1", "F2"]
    whys = {k.id: k.why for k in judged[1]}
    assert "tracked by #t1" in whys["C3"]
    assert "needs pushed-head" in whys["F3"]
    assert {k.id: k.state for k in judged[1]}["C2"] == BA.IN_FLIGHT
    calls = _count_ready(monkeypatch)
    miss = B.promoted_ready_boxes(root, items, agents, bindings, "d778be9d")
    hit = B.promoted_ready_boxes(root, items, agents, bindings, "d778be9d")
    assert calls == [1], "the second call is served from the kept verdict"
    assert _shape(miss) == _shape(judged)
    assert _shape(hit) == _shape(judged)
    assert all(isinstance(b.owns, tuple) for b in hit[0])


@pytest.mark.parametrize(
    "move",
    ["plan", "queue", "tracked", "binding", "head", "receipt", "me", "upstream"],
)
@pytest.mark.usefixtures("proof")
def test_each_input_the_ready_verdict_reads_moves_its_key(tmp_path, monkeypatch, move):
    root = _repo(tmp_path)
    items, agents, bindings = _inputs()
    me = "d778be9d"
    B.promoted_ready_boxes(root, items, agents, bindings, me)
    calls = _count_ready(monkeypatch)
    if move == "plan":
        path = root / "agent" / "plans" / "PLAN-code.md"
        path.write_text(
            path.read_text(encoding="utf-8").replace("- [ ] C1", "- [x] C1"), encoding="utf-8"
        )
    elif move == "queue":
        path = root / "agent" / "plans" / "QUEUE.md"
        path.write_text(path.read_text(encoding="utf-8") + "\n", encoding="utf-8")
    elif move == "tracked":
        items = [dict(items[0], text="PLAN-code C1 %s" % _sig("code", "C1")), *items[1:]]
    elif move == "binding":
        bindings = {}
    elif move == "head":
        (root / "agent" / "y").write_text("1", encoding="utf-8")
        _git(root, "add", "agent/y")
        _git(root, "commit", "-q", "-m", "two")
    elif move == "receipt":
        (root / ".ci" / "cache" / "vm-check" / ("%s.json" % ("b" * 40))).write_text(
            "{}", encoding="utf-8"
        )
    elif move == "me":
        me = "5646b51c"
    elif move == "upstream":
        origin = tmp_path / "origin.git"
        _git(tmp_path, "init", "-q", "--bare", "-b", "main", str(origin))
        _git(root, "remote", "add", "origin", str(origin))
        _git(root, "push", "-q", "-u", "origin", "main")
    got = B.promoted_ready_boxes(root, items, agents, bindings, me)
    assert calls == [1], "%s moved, so the verdict is judged again" % move
    assert _shape(got) == _shape(
        B.ready_boxes(str(root), items=items, live_agents=agents, bindings=bindings, me=me)
    )


@pytest.mark.usefixtures("proof")
def test_control_an_item_the_verdict_never_reads_keeps_the_key(tmp_path, monkeypatch):
    """Only `[>]` items leased to a live agent can hide a box, so a closed note or a gone worker's lease changing is not a new key: the store churns on every update, and a key over every item would never hit."""
    root = _repo(tmp_path)
    items, agents, bindings = _inputs()
    B.promoted_ready_boxes(root, items, agents, bindings, "d778be9d")
    calls = _count_ready(monkeypatch)
    churned = [
        items[0],
        dict(items[1], text="edited"),
        dict(items[2], text="edited"),
        {"id": "n", "state": " ", "text": "new"},
    ]
    B.promoted_ready_boxes(root, churned, agents, bindings, "d778be9d")
    assert calls == []


@pytest.mark.usefixtures("proof")
def test_a_verdict_whose_inputs_moved_while_judging_is_not_kept(tmp_path, monkeypatch):
    root = _repo(tmp_path)
    items, agents, bindings = _inputs()
    real = B.ready_boxes
    plan = root / "agent" / "plans" / "PLAN-code.md"

    def racing(*a, **kw):
        got = real(*a, **kw)
        plan.write_text(plan.read_text(encoding="utf-8") + "\n", encoding="utf-8")
        return got

    monkeypatch.setattr(B, "ready_boxes", racing)
    B.promoted_ready_boxes(root, items, agents, bindings, "d778be9d")
    assert not B._verdict_path(B.READY_VERDICT_FILE, root).exists()
    monkeypatch.setattr(B, "ready_boxes", real)
    B.promoted_ready_boxes(root, items, agents, bindings, "d778be9d")
    assert B._verdict_path(B.READY_VERDICT_FILE, root).exists(), "control: a still key is kept"


def test_no_head_keeps_nothing(tmp_path, monkeypatch):
    root = pathlib.Path(_plan_root(tmp_path / "plain", PLANS, list(PLANS)))
    monkeypatch.setenv("GIT_CEILING_DIRECTORIES", str(tmp_path))
    assert B.ready_key(root) is None
    calls = _count_ready(monkeypatch)
    B.promoted_ready_boxes(root)
    B.promoted_ready_boxes(root)
    assert calls == [1, 1]


@pytest.mark.usefixtures("proof")
def test_a_kept_entry_that_does_not_decode_is_named_and_judged(tmp_path, monkeypatch, capsys):
    root = _repo(tmp_path)
    items, agents, bindings = _inputs()
    key = B.ready_key(root, items, agents, bindings, "d778be9d")
    B.verdict_put(B.READY_VERDICT_FILE, root, key, {"ready": "not rows"})
    calls = _count_ready(monkeypatch)
    got = B.promoted_ready_boxes(root, items, agents, bindings, "d778be9d")
    assert calls == [1]
    assert "does not decode" in capsys.readouterr().err
    assert [b.id for b in got[0]] == ["C1", "F1", "F2"]


@pytest.mark.usefixtures("proof")
def test_a_snapshot_going_stale_changes_the_ready_key(tmp_path, monkeypatch):
    """Review ef910e03.1: the snapshot file is unchanged when its `written_at` ages past the guard's window, yet `lease_files` then reads no lease, so the kept verdict must not be served."""
    root = _repo(tmp_path)
    snap = root / ".ci" / "cache" / "leases-snapshot.json"
    snap.parent.mkdir(parents=True, exist_ok=True)
    snap.write_text(json.dumps({"written_at": time.time(), "leases": {}}))
    items, agents, bindings = _inputs()
    fresh = B.ready_key(root, items, agents, bindings, "d778be9d")
    assert B.ready_key(root, items, agents, bindings, "d778be9d") == fresh, "control: still"
    later = time.time() + 100000
    monkeypatch.setattr(B.time, "time", lambda: later)
    assert B.ready_key(root, items, agents, bindings, "d778be9d") != fresh
