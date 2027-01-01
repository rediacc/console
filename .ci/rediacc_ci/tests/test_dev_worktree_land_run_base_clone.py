"""The batch landing's base run in a private copy pinned at the base commit (worklist #514f8f11).

The base run reads the touched gates over the pre-pick tree. It ran with the land lock released until worklist a43284ad, and in the shared checkout a land that moved HEAD under the run cost every gate its diff touched its base reading, and a red of those gates after the picks read UNJUDGED: 23 of 101 timed batches lost 852 readings that way (land-queue 995.log: "141 gate(s) its diff touches lose their base reading"). With a pinned form named (`GateCommands.pinned`, scripts/ci-runner/quick-clone.ts `--land-base`), the run reads a copy pinned at the base commit, and a gate the foreign diff touches is read once more in a copy pinned at the commit the picks land on, so every reading holds.

The stand-in for the pinned form clones the fixture repository at the sha it is given and runs the fake runner there, logging the sha and the copy's HEAD; `unavailable` makes it exit `run.PINNED_UNAVAILABLE` with nothing run, the way quick-clone.ts does when its copy cannot be set up.
"""

from __future__ import annotations

import json
import sys

from rediacc_ci import paths
from rediacc_ci.dev import land_queue, land_resolvers
from rediacc_ci.dev import worktree_land_run as run
from rediacc_ci.tests.test_dev_worktree_land_run import (
    FULL,
    _neutral_gates,
    _recorded_followups,
    batch_lease,
    fake_gates,
    land_batch,
    lease_record,
    repo,
    sh,
)

# The fixtures this module borrows by name: pytest finds them in the module namespace.
BORROWED_FIXTURES = (repo, _neutral_gates, _recorded_followups)

PINNED_FAKE = r"""
import json, os, pathlib, subprocess, sys

cfg = json.loads(pathlib.Path(__file__).with_suffix(".json").read_text())
sha = sys.argv[1]
assert sys.argv[2] == "--", sys.argv
rest = sys.argv[3:]
if cfg["unavailable"]:
    print("land-base: UNAVAILABLE, nothing ran: PLANTED", file=sys.stderr)
    sys.exit(cfg["exit"])
log = pathlib.Path(cfg["log"])
n = len(log.read_text().splitlines()) if log.exists() else 0
copy = pathlib.Path(cfg["root"]) / ("copy-%d" % n)
subprocess.run(["git", "clone", "-q", "--shared", os.getcwd(), str(copy)], check=True)
subprocess.run(["git", "checkout", "-q", "--detach", sha], cwd=copy, check=True)
head = subprocess.run(
    ["git", "rev-parse", "HEAD"], cwd=copy, capture_output=True, text=True, check=True
).stdout.strip()
with log.open("a") as handle:
    handle.write(json.dumps({"sha": sha, "head": head, "args": rest}) + "\n")
sys.exit(subprocess.run(cfg["runner"] + rest, cwd=copy).returncode)
"""


def pinned_gates(tmp_path, gates, *, unavailable=False):
    """`gates` with a pinned form that runs its `only` command in a copy of the checkout at the sha given. Returns `(GateCommands, calls)`: `calls()` is each pinned call's `{sha, head, args}`."""
    script = tmp_path / "pinned_fake.py"
    script.write_text(PINNED_FAKE)
    log = tmp_path / "pinned.log"
    root = tmp_path / "pinned-copies"
    root.mkdir()
    script.with_suffix(".json").write_text(
        json.dumps(
            {
                "log": str(log),
                "root": str(root),
                "runner": gates.only.split(" "),
                "unavailable": unavailable,
                "exit": run.PINNED_UNAVAILABLE,
            }
        )
    )

    def calls():
        if not log.exists():
            return []
        return [json.loads(line) for line in log.read_text().splitlines()]

    return gates._replace(pinned="%s %s" % (sys.executable, script)), calls


RULES = [("check:f", ["foreign.txt", "f1.txt"], True), ("check:k", ["f2.txt"], True)]


def foreign_commit_hook(repo):
    """A commit landing in the checkout at the end of the first base run: the move another land makes while the lock is released."""
    return (
        "cd %s && echo x > foreign.txt && git add -- foreign.txt && "
        "git commit -q -m 'chore: a tick of the lead' -- foreign.txt" % repo
    )


def only_ids(call):
    return sorted(call["args"][call["args"].index("--only") + 1].split(","))


def test_pinned_base_keeps_every_reading_when_another_land_moves_the_checkout(repo, tmp_path):
    """RED before #514f8f11: the same move cost check:f its base reading and lease l1 read UNJUDGED with rc 1 (`test_control_unpinned_base_still_loses_the_moved_readings` below keeps that path for a runner with no pinned form). Pinned, the base of HEAD is whole and check:f is read again at the commit the picks land on, so both reds read as known and both leases land."""
    gates, runs = fake_gates(
        tmp_path,
        rules=RULES,
        per_path=False,
        hook=foreign_commit_hook(repo),
        hook_when=str(repo / "code.txt"),
    )
    gates, calls = pinned_gates(tmp_path, gates)
    head = sh(repo, "rev-parse", "HEAD")
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 0, lines
    assert (one[1].ran, two[1].ran) == (FULL, FULL), lines
    assert not any("lose their base reading" in line for line in lines), lines
    assert not any(line.startswith("unjudged:") for line in lines), lines
    reread = [line for line in lines if "were read again in a copy pinned at" in line]
    assert len(reread) == 1, lines
    assert "check:f" in reread[0], reread
    assert "check:k" not in reread[0], reread
    pinned = calls()
    assert len(pinned) == 2, pinned
    assert pinned[0]["sha"] == pinned[0]["head"] == head, pinned
    assert only_ids(pinned[0]) == ["check:f", "check:k"], pinned
    moved_to = pinned[1]["sha"]
    assert moved_to != head, pinned
    assert pinned[1]["head"] == moved_to, pinned
    assert sh(repo, "log", "-1", "--format=%s", moved_to) == "chore: a tick of the lead"
    assert only_ids(pinned[1]) == ["check:f"], pinned
    # The base, the second read of the moved gate, and the cycle after the picks, which reads the landed checkout itself.
    assert len(runs()) == 3, runs()


def test_control_pinned_base_with_no_move_reads_what_the_checkout_reads(repo, tmp_path):
    """CONTROL: with nothing moving, the pinned base reads the verdicts the checkout's base reads (`test_control_a_quiet_base_run_judges_both_reds_as_known`), in one pinned run at HEAD and no second read."""
    gates, runs = fake_gates(tmp_path, rules=RULES, per_path=False)
    gates, calls = pinned_gates(tmp_path, gates)
    head = sh(repo, "rev-parse", "HEAD")
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 0, lines
    assert (one[1].ran, two[1].ran) == (FULL, FULL), lines
    assert "base: 2 gate(s) run over the pre-pick tree, 2 red: check:f, check:k" in lines, lines
    assert [c["sha"] for c in calls()] == [head], calls()
    assert not any("another land moved" in line for line in lines), lines
    assert len(runs()) == 2, runs()


def test_control_unpinned_base_still_loses_the_moved_readings(repo, tmp_path):
    """CONTROL: the same move with no pinned form is read as before, so the green above is the pinned copy's and not the fixture's."""
    gates, _runs = fake_gates(
        tmp_path,
        rules=RULES,
        per_path=False,
        hook=foreign_commit_hook(repo),
        hook_when=str(repo / "code.txt"),
    )
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 1, lines
    moved = [line for line in lines if "lose their base reading" in line]
    assert moved, lines
    assert "check:f" in moved[0], moved
    assert any(line.startswith("unjudged: lease l1") for line in lines), lines


def test_an_unavailable_pinned_copy_runs_the_base_in_the_checkout_and_says_why(repo, tmp_path):
    """A pinned form that cannot set up its copy exits PINNED_UNAVAILABLE with no report; the base then runs in the checkout as before, one line names the copy that could not be used with the stand-in's reason, and the move is read the old way."""
    gates, runs = fake_gates(
        tmp_path,
        rules=RULES,
        per_path=False,
        hook=foreign_commit_hook(repo),
        hook_when=str(repo / "code.txt"),
    )
    gates, calls = pinned_gates(tmp_path, gates, unavailable=True)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    fallback = [line for line in lines if "could not be set up" in line]
    assert len(fallback) == 1, lines
    assert "PLANTED" in fallback[0], fallback
    assert "rc 75" in fallback[0], fallback
    assert calls() == [], "the stand-in logged nothing: it ran nothing"
    assert len(runs()) == 2, runs()
    assert rc == 1, lines
    assert any("lose their base reading" in line for line in lines), lines


def test_the_real_runner_names_the_pinned_form_and_quick_clone_agrees_on_its_exit():
    """The real runner commands name the `--land-base` form, a stand-in names none, and quick-clone.ts exits the code the landing reads as unavailable."""
    assert "scripts/ci-runner/quick-clone.ts --land-base" in run.GATES.pinned
    assert run.GateCommands().pinned == "", "a stand-in runner names no pinned form"
    text = (paths.repo_root() / "scripts" / "ci-runner" / "quick-clone.ts").read_text("utf-8")
    assert "export const LAND_BASE_UNAVAILABLE_EXIT = %d;" % run.PINNED_UNAVAILABLE in text
    assert "export const LAND_BASE_FLAG = '--land-base';" in text


def test_a_gate_an_uncommitted_path_selects_reads_the_checkout_in_the_base_too(repo, tmp_path):
    """The pinned copy holds HEAD's committed tree and the check after the picks reads the checkout, uncommitted paths included, so a gate an uncommitted path selects (check:k, through the untracked `k-input.txt`) runs its base in the checkout and only the rest (check:f) in the copy; the move still leaves every reading whole, and both reds read as known."""
    rules = [
        ("check:f", ["foreign.txt", "f1.txt"], True),
        ("check:k", ["f2.txt", "k-input.txt"], True),
    ]
    gates, runs = fake_gates(
        tmp_path,
        rules=rules,
        per_path=False,
        hook=foreign_commit_hook(repo),
        hook_when=str(repo / "code.txt"),
    )
    gates, calls = pinned_gates(tmp_path, gates)
    (repo / "k-input.txt").write_text("uncommitted\n")
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 0, lines
    assert (one[1].ran, two[1].ran) == (FULL, FULL), lines
    stay = [line for line in lines if "an uncommitted path of the checkout selects" in line]
    assert len(stay) == 1, lines
    assert "(check:k)" in stay[0], stay
    assert [only_ids(c) for c in calls()] == [["check:f"], ["check:f"]], calls()
    # The pinned base of check:f, the checkout's base of check:k, the second read of check:f, and the check after the picks.
    assert [r for r in runs() if r == ["check:k"]], runs()
    assert len(runs()) == 4, runs()


def test_control_a_clean_checkout_runs_the_whole_base_pinned(repo, tmp_path):
    """CONTROL: with nothing uncommitted, no gate stays in the checkout and no line says one does."""
    gates, _runs = fake_gates(tmp_path, rules=RULES, per_path=False)
    gates, calls = pinned_gates(tmp_path, gates)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert not any("an uncommitted path of the checkout selects" in line for line in lines), lines
    assert len(calls()) == 1, calls()


# ---- no base run for a batch no lease of which can be picked (queue log 2730: a base of 1288 s, 0 landed) ----

C_RULE = [("check:c", ["code.txt"], True)]


def real_trial(common, entry):
    """The queue's own trial pick, with an empty resolver table (the fixture repo holds none)."""
    return land_queue.trial_pick_holds(common, entry, table=land_resolvers.Table([]))


def recorded_lease(repo, tmp_path, lease_id, files):
    """A batch lease with the record and the tree the trial pick reads: its base, and a clone checked out at its commit."""
    base = sh(repo, "rev-parse", "HEAD")
    item = batch_lease(repo, lease_id, files)
    tree = tmp_path / ("%s-tree" % lease_id)
    sh(tmp_path, "clone", "-q", "--shared", str(repo), str(tree))
    sh(tree, "checkout", "-q", "--detach", item[2])
    lease_record(repo, lease_id, path=str(tree), base={".": base})
    return item


def test_a_batch_whose_only_lease_cannot_be_picked_runs_no_base(repo, tmp_path):
    gates, runs = fake_gates(tmp_path, rules=C_RULE, per_path=False)
    one = recorded_lease(repo, tmp_path, "l1", {"code.txt": "lease\n"})
    (repo / "code.txt").write_text("tip\n")
    sh(repo, "commit", "-q", "-m", "chore: the tip moved", "--", "code.txt")
    rc, lines = land_batch([one[0]], gates=gates, trial=real_trial)
    assert rc == 1, lines
    assert runs() == [], "no base run and, with nothing landed, no cycle: %s" % runs()
    skipped = [line for line in lines if "the base run of 1 gate(s) is skipped" in line]
    assert len(skipped) == 1, lines
    assert any(
        line.startswith("note: lease l1: trial pick:") and "code.txt" in line for line in lines
    ), lines
    assert any(line.startswith("deferred: lease l1") for line in lines), lines
    assert any("batch: 0 lease(s) landed" in line for line in lines), lines


def test_control_a_lease_that_applies_keeps_the_base_run(repo, tmp_path):
    """CONTROL: the trial finds no conflict, so the base runs and excuses the red that was there before."""
    gates, runs = fake_gates(tmp_path, rules=C_RULE, per_path=False)
    one = recorded_lease(repo, tmp_path, "l1", {"code.txt": "lease\n"})
    rc, lines = land_batch([one[0]], gates=gates, trial=real_trial)
    assert rc == 0, lines
    assert len(runs()) == 2, "the base and the cycle: %s" % runs()
    assert not any("is skipped" in line for line in lines), lines


def test_control_one_lease_that_applies_among_two_keeps_the_base_run(repo, tmp_path):
    gates, runs = fake_gates(
        tmp_path, rules=[*C_RULE, ("check:f", ["f1.txt"], True)], per_path=False
    )
    one = recorded_lease(repo, tmp_path, "l1", {"code.txt": "lease\n"})
    two = recorded_lease(repo, tmp_path, "l2", {"f1.txt": "x\n"})
    (repo / "code.txt").write_text("tip\n")
    sh(repo, "commit", "-q", "-m", "chore: the tip moved", "--", "code.txt")
    rc, lines = land_batch([one[0], two[0]], gates=gates, trial=real_trial)
    assert not any("is skipped" in line for line in lines), lines
    assert runs()[0] == ["check:c", "check:f"], "the base ran for the batch: %s" % runs()
    assert two[1].ran == FULL, lines
    assert rc == 1, "l1 is deferred on its conflict: %s" % lines


def test_a_pick_that_lands_against_the_trial_reads_its_red_unjudged_never_new_or_known(
    repo, tmp_path
):
    """Safety: the skipped base left no reading, so a red after a pick the trial called impossible is neither excused nor blamed."""
    gates, runs = fake_gates(tmp_path, rules=C_RULE, per_path=False)
    one = batch_lease(repo, "l1", {"code.txt": "lease\n"})

    def wrong(_common, entry):
        return dict.fromkeys(entry["ids"], "trial pick: planted")

    rc, lines = land_batch([one[0]], gates=gates, trial=wrong)
    assert rc == 1, lines
    assert len(runs()) == 1, "only the cycle ran: %s" % runs()
    assert any(line.startswith("unjudged: lease l1") for line in lines), lines
    assert not any(line.startswith("red: lease l1") for line in lines), lines


def test_a_trial_that_cannot_be_read_keeps_the_base_run(repo, tmp_path):
    gates, runs = fake_gates(tmp_path, rules=C_RULE, per_path=False)
    one = batch_lease(repo, "l1", {"code.txt": "lease\n"})

    def broken(_common, _entry):
        raise RuntimeError("planted")

    rc, lines = land_batch([one[0]], gates=gates, trial=broken)
    assert rc == 0, lines
    assert len(runs()) == 2, runs()
