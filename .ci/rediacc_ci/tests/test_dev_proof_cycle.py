"""`./run.sh worktree proof cycle` with faked runners (agent/plans/PLAN-proof-tree.md PT11, D7, rulings R4 and R5).

A throwaway console on a development branch stands in for the main checkout; the freeze, the vm:check, the bench deploys and the live-proof records are fakes that log each call, and a list stands in for the main checkout's ledger. One case drives the real `make_proof` and `assert_fresh` (seed injected), and one reads a real plan file through `collect_boxes`. Nothing touches a real checkout, a fleet or bench.
"""

from __future__ import annotations

import pathlib
import threading

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import proof_cycle, worktree, worktree_proof
from rediacc_ci.dev import worktree_spike as spike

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
    PLAN_B, "bbbb0001", "hostinger", "renet-live", "eu-remote", "renet-hash"
)


def git(cwd, *args):
    return spike.must(cwd, "-c", "protocol.file.allow=always", *args)


def commit(root, name, text="x\n"):
    (root / name).write_text(text, encoding="utf-8")
    git(root, "add", name)
    git(root, "commit", "-q", "-m", "add %s" % name)
    return git(root, "rev-parse", "HEAD")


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

    def __init__(self, tree, *, boxes=(), rcs=None, stale=0):
        self.tree = tree
        self.boxes = list(boxes)
        self.rcs = rcs or {}
        self.calls = []
        self.ledger = [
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

    def vm(self, _tree, sha):
        self.log("vm", sha)
        return self.rcs.get("vm", 0)

    def deploy(self, _tree, kind):
        self.log("deploy", kind)
        return self.rcs.get(kind, 0)

    def record(self, _tree, _main, box, _me):
        self.log("record", box.target, box.sig)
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
        return rc

    def runners(self):
        return proof_cycle.Runners(
            freeze=self.freeze,
            is_proof=lambda _t: True,
            fresh=self.fresh,
            collect=self.collect,
            vm=self.vm,
            deploy=self.deploy,
            record=self.record,
            rows=lambda _m: list(self.ledger),
            snapshot=lambda _t: {"sha": SHA, "behind": 0},
        )

    def kinds(self):
        return [c[0] for c in self.calls]


def cycle(repo, fake, **kw):
    out = []
    kw.setdefault("targets", ["vm", "bench", "hostinger"])
    rc = proof_cycle.run_cycle(repo, me=ME, runners=fake.runners(), emit=out.append, **kw)
    return rc, out


def steps(out):
    return [line.split()[1:3] for line in out if line.startswith("step ")]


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
        ["vm", "rc=0"],
        ["bench", "rc=0"],
        ["live:bench", "rc=0"],
        ["live:hostinger", "rc=0"],
    ]
    assert ("vm", SHA) in fake.calls
    assert [c for c in fake.calls if c[0] == "deploy"] == [
        ("deploy", "deploy_bench"),
        ("deploy", "deploy_proxy"),
    ]
    assert fake.kinds().index("vm") < fake.kinds().index("deploy") < fake.kinds().index("record")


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


def test_a_red_vm_stops_the_cycle(repo, fake):
    fake.rcs["vm"] = 1
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert steps(out) == [["freeze", "rc=0"], ["vm", "rc=1"]]
    assert "deploy" not in fake.kinds()
    assert "record" not in fake.kinds()
    assert len(out) == 2


def test_a_red_bench_stops_the_cycle(repo, fake):
    fake.rcs["deploy_bench"] = 1
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert steps(out) == [["freeze", "rc=0"], ["vm", "rc=0"], ["bench", "rc=1"]]
    assert "record" not in fake.kinds()
    assert ("deploy", "deploy_proxy") not in fake.calls


# --------------------------------------------------------------------------- independence of the live targets


def serial_stop_at_first_red(targets, boxes, ctx):
    """The control: live targets one after another, stopping at the first red."""
    results = []
    for target in targets:
        result = proof_cycle.run_target(target, boxes, ctx)
        results.append(result)
        if result.rc:
            results += [proof_cycle.Outcome(1, "not run")] * (len(targets) - len(results))
            break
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

    fake.record = record
    rc, out = cycle(repo, fake)
    assert rc == 0, out


def test_a_red_box_does_not_stop_its_targets_next_box(repo, fake):
    fake.rcs["aaaa0001"] = 1
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert ("record", "bench", "aaaa0002") in fake.calls
    line = next(line for line in out if line.startswith("step live:bench"))
    assert "aaaa0001" in line
    assert "1 red" in line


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
        ["vm", "rc=0"],
        ["bench", "rc=0"],
        ["live:hostinger", "rc=0"],
    ]
    assert ("collect", ("hostinger",)) in fake.calls
    assert [c for c in fake.calls if c[0] == "record"] == [("record", "hostinger", "bbbb0001")]
    assert "vm" not in fake.kinds()
    assert "deploy" not in fake.kinds()
    assert "skipped" in out[1]
    assert "no bench box" in out[2]


def test_an_unknown_target_refuses_before_any_step(repo, fake):
    with pytest.raises(proof_cycle.CycleRefusedError, match="unknown target"):
        cycle(repo, fake, targets=["prod"])
    assert fake.calls == []


def test_the_default_targets_are_vm_and_every_live_target(repo, fake):
    rc, out = cycle(repo, fake, targets=None)
    assert rc == 0
    assert [s[0] for s in steps(out)] == [
        "freeze",
        "vm",
        "bench",
        *("live:%s" % t for t in proof_cycle.live_targets()),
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


def test_the_cycle_refuses_a_tree_that_is_no_proof_tree(repo, fake):
    runners = fake.runners()
    runners.is_proof = lambda _t: False
    out = []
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


# --------------------------------------------------------------------------- the bound before the live step


def test_a_stale_unconsumed_snapshot_is_re_synced_before_the_live_step(repo, fake):
    fake.stale = 1
    rc, out = cycle(repo, fake, targets=["hostinger"])
    assert rc == 0
    assert [s[0] for s in steps(out)] == ["freeze", "vm", "bench", "resync", "live:hostinger"]
    assert len([c for c in fake.calls if c[0] == "freeze"]) == 2


def test_a_stale_consumed_snapshot_reds_every_live_target(repo, fake):
    fake.stale = 1
    rc, out = cycle(repo, fake)
    assert rc == 1
    assert steps(out)[-2:] == [["live:bench", "rc=1"], ["live:hostinger", "rc=1"]]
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
    out = []
    rc = proof_cycle.run_cycle(repo, me=ME, targets=["hostinger"], runners=runners, emit=out.append)
    assert rc == 0, out
    tip = git(repo, "rev-parse", "HEAD")
    assert "vm" not in fake.kinds()
    assert "snapshot %s" % tip[:12] in out[0]
    assert any("at proof snapshot %s" % tip[:12] in line for line in out if "--plan-tick" in line)
    assert git(repo.parent / "console-proof", "rev-parse", "HEAD") == tip


PLAN_TEXT = """\
# PLAN: a fixture plan

Status: approved
Owns: private/renet/**
Live-Proof: bench, hostinger -- the account worker on the eu bench and the renet binary on hostinger, as a fixture of the cycle

## Boxes

- [ ] L1 [live] bench smoke
  Accept: live-proof bench account-smoke
- [ ] L2 [live] hostinger renet
  Accept: live-proof hostinger renet-live machine=eu-remote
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
        ("agent/plans/PLAN-fixture.md", "hostinger", "renet-live", "eu-remote"),
        ("agent/plans/PLAN-undeclared.md", "hostinger", "renet-live", "eu-remote"),
    ]
    assert found[0].deploy == "bench-cache"
    assert all(len(b.sig) == 8 for b in found)
    narrowed = proof_cycle.collect_boxes(tmp_path, ["hostinger"])
    assert [b.target for b in narrowed] == ["hostinger", "hostinger"]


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
