"""`./run.sh worktree land <id> --run` in throwaway repositories (PLAN-drain-throughput DT12).

Nothing here touches a real checkout: every repository is built under a tmp directory.
"""

from __future__ import annotations

import ast
import importlib
import json
import os
import pathlib
import re
import shlex
import shutil
import signal
import subprocess
import sys
import threading
import time
import types
from typing import Any, cast

import pytest
import wl_checks

from rediacc_ci import paths
from rediacc_ci.dev import (
    land_blame,
    land_delta,
    land_followups,
    land_phase,
    land_queue,
    worktree_spike,
)
from rediacc_ci.dev import worktree_land_run as run
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.tests.test_dev_land_preflight import holder_process

REGION = "<!-- >>> gen-docs: x -->\n%s\n<!-- <<< gen-docs -->\n"
REGEN = "regenerated"
GEN_CMD = (
    sys.executable,
    "-c",
    "import pathlib,re;p=pathlib.Path('doc.md');"
    "p.write_text(re.sub(r'(?s)(gen-docs: x -->\\n).*?(\\n<!-- <<<)', r'\\g<1>%s\\g<2>', p.read_text()))"
    % REGEN,
)


# The real rail 4 call, read before the autouse fixture below replaces it.
REAL_FOLLOWUPS = getattr(run, "run_followups", None)
FOLLOWUPS: list = []


@pytest.fixture(autouse=True)
def _recorded_followups(monkeypatch):
    """Rail 4 (`land_followups`) reads the real worklist, boxes and generators; every land here records its call instead, and a test that asks for a red follow-up sets `FOLLOWUPS_RC`. The step clock is fixed too."""
    FOLLOWUPS.clear()
    FOLLOWUPS_RC[0] = 0

    def record(live, me, landed_shas, accepts_run, refused_marks, emit):
        FOLLOWUPS.append(
            {
                "live": live,
                "me": me,
                "landed": list(landed_shas),
                "accepts": list(accepts_run),
                "refused": list(refused_marks),
            }
        )
        emit("step followup recorded rc=%d" % FOLLOWUPS_RC[0])
        return FOLLOWUPS_RC[0]

    monkeypatch.setattr(run, "run_followups", record)
    # A fixed clock, so every step line reads its elapsed seconds as 0s whatever the host's load.
    monkeypatch.setattr(run, "CLOCK", lambda: 0.0)


FOLLOWUPS_RC = [0]
# The writer of the fixture lease `lease1`, which `Writer-Agent` names on every pick of it.
FIXTURE_WRITER = "afixture0writer01"


def sh(cwd, *args):
    done = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "main"
    root.mkdir()
    sh(root, "init", "-q", "-b", "live")
    sh(root, "config", "user.email", "t@example.invalid")
    sh(root, "config", "user.name", "t")
    (root / "doc.md").write_text("intro\n" + REGION % "old")
    (root / "code.txt").write_text("a\n")
    sh(root, "add", "--", "doc.md", "code.txt")
    sh(root, "commit", "-q", "-m", "base", "--", "doc.md", "code.txt")
    # A real land always reads a lease record (`land_plan` refuses without one); the plans here are lease1's.
    lease_record(root, "lease1", agent=FIXTURE_WRITER)
    return root


def lease_commit(root, files, message):
    """One commit on a side branch off live, left there; returns its sha. HEAD returns to live."""
    sh(root, "switch", "-q", "-c", "lease-%d" % len(sh(root, "branch").splitlines()), "live")
    for name, text in files.items():
        (root / name).write_text(text)
    sh(root, "commit", "-q", "-m", message, "--", *files)
    sha = sh(root, "rev-parse", "HEAD")
    sh(root, "switch", "-q", "live")
    return sha


def live_commit(root, files, message):
    for name, text in files.items():
        (root / name).write_text(text)
    sh(root, "commit", "-q", "-m", message, "--", *files)


def plan_for(root, shas, messages=None):
    return run.LandPlan(root, "lease1", [], shas, messages or {})


def test_clean_pick_lands_with_x_line(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b\n\nPR-TASK: 1")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0
    assert lines == ["step pick %s rc=0 0s" % sha[:12]]
    assert (repo / "code.txt").read_text() == "b\n"
    assert "cherry picked from commit %s" % sha in sh(repo, "log", "-1", "--format=%B")


def test_generated_region_conflict_is_regenerated(repo):
    sha = lease_commit(repo, {"doc.md": "intro\n" + REGION % "from-lease"}, "feat: doc")
    live_commit(repo, {"doc.md": "intro\n" + REGION % "from-head"}, "chore: doc head")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 0
    assert (repo / "doc.md").read_text() == "intro\n" + REGION % REGEN
    names = [line.split(" rc=")[0] for line in lines]
    assert "step take-head doc.md" in names
    assert "step gen-docs" in names
    assert not (repo / ".git" / "CHERRY_PICK_HEAD").exists()


def test_generated_conflict_keeps_clean_merged_edits_outside_the_region(repo):
    """Review 6f2bf605.1: the lease commit's clean-merged edit outside the region survives the resolve."""
    body = "intro\nmiddle\nmore\n"
    live_commit(repo, {"doc.md": body + REGION % "old"}, "chore: widen")
    sha = lease_commit(
        repo, {"doc.md": body.replace("intro", "INTRO") + REGION % "from-lease"}, "feat: doc"
    )
    live_commit(repo, {"doc.md": body + REGION % "from-head"}, "chore: doc head")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 0
    assert (repo / "doc.md").read_text() == body.replace("intro", "INTRO") + REGION % REGEN
    assert not (repo / ".git" / "CHERRY_PICK_HEAD").exists()


def test_keep_head_hunks_resolves_each_hunk_and_keeps_clean_lines():
    text = "a\n<<<<<<< HEAD\nours\n||||||| base\nold\n=======\ntheirs\n>>>>>>> x\nb\n"
    assert run.keep_head_hunks(text) == "a\nours\nb\n"
    with pytest.raises(ValueError, match="unterminated conflict hunk"):
        run.keep_head_hunks("a\n<<<<<<< HEAD\nours\n")


def test_real_conflict_stops_and_leaves_pick_in_progress(repo):
    sha = lease_commit(repo, {"doc.md": "lease-intro\n" + REGION % "old"}, "feat: intro")
    live_commit(repo, {"doc.md": "head-intro\n" + REGION % "old"}, "chore: intro head")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()
    assert any(line.startswith("stop: conflict in doc.md") for line in lines)
    assert "step pick %s rc=1 0s" % sha[:12] in lines


def test_staged_change_is_refused(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    (repo / "code.txt").write_text("dirty\n")
    sh(repo, "add", "--", "code.txt")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 1
    assert lines[0].startswith("refused: staged changes")


RECORD_POLICY = pathlib.Path(__file__).resolve().parents[3] / ".ci" / "policy" / "record-paths.json"


def _stage_records(repo, *names):
    """Copy the live record policy into the fixture and stage `names` (plan records) the way `worklist.py --plan-tick --write` leaves them."""
    (repo / ".ci" / "policy").mkdir(parents=True, exist_ok=True)
    shutil.copy(RECORD_POLICY, repo / ".ci" / "policy" / "record-paths.json")
    sh(repo, "add", "--", ".ci/policy/record-paths.json")
    sh(repo, "commit", "-q", "-m", "policy", "--", ".ci/policy/record-paths.json")
    for name in names:
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_text("ticked\n")
        sh(repo, "add", "--", name)


def test_a43284ad_a_record_only_stage_defers_with_the_paths_and_the_commit(repo):
    """Worklist a43284ad: 28 leases deferred on plan records a tick verb had staged, with a reason naming only the checkout. The batch still picks nothing (cherry-pick refuses a staged index), names every staged record path and the commit that clears them, and leaves the stage as it was."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    _stage_records(repo, "agent/plans/PLAN-x.md", ".ci/config/plan-boxes.json")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 1
    assert lines[0].startswith("refused: staged changes in %s are record paths only (" % repo)
    assert "agent/plans/PLAN-x.md" in lines[0]
    assert ".ci/config/plan-boxes.json" in lines[0]
    assert "commit -F <msg> -- " in lines[0]
    assert sorted(sh(repo, "diff", "--cached", "--name-only").split()) == [
        ".ci/config/plan-boxes.json",
        "agent/plans/PLAN-x.md",
    ]
    assert (repo / "code.txt").read_text() == "a\n"
    hit = land_queue.STAGED_RE.match("the batch exited 1 before picking it: " + lines[0])
    assert hit is not None
    assert hit.group(1) == str(repo)
    assert sorted(hit.group(2).split()) == [".ci/config/plan-boxes.json", "agent/plans/PLAN-x.md"]


def test_a43284ad_control_a_staged_non_record_path_keeps_the_plain_refusal(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    _stage_records(repo, "agent/plans/PLAN-x.md")
    (repo / "code.txt").write_text("dirty\n")
    sh(repo, "add", "--", "code.txt")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 1
    assert lines[0] == "refused: staged changes in %s" % repo
    hit = land_queue.STAGED_RE.match("the batch exited 1 before picking it: " + lines[0])
    assert hit is not None
    assert hit.group(2) is None


def test_generated_conflict_predicate():
    inner = "x\n" + "<" * 7 + " a\n1\n=======\n2\n" + ">" * 7 + " b\n"
    assert run.confined_to_generated(REGION % inner.rstrip("\n"))
    assert not run.confined_to_generated("<" * 7 + " a\n1\n=======\n2\n" + ">" * 7 + " b\n")
    assert not run.confined_to_generated(REGION % "no hunk")


def test_refused_inside_a_lease(tmp_path, monkeypatch, capsys):
    tree = tmp_path / "lease"
    tree.mkdir()
    (tree / ".git").write_text("gitdir: /nowhere\n")
    monkeypatch.setattr(paths, "repo_root", lambda: tree)
    assert lease.cmd_land(["abc", "--run"]) == 1
    assert capsys.readouterr().out == ""


def test_run_is_named_in_the_usage():
    assert "--run" in lease.LAND_HELP.splitlines()[0]
    assert isinstance(pathlib.Path(run.__file__), pathlib.Path)


# ---- review findings of landed commits (6f2bf605.2 .3 .4, fe5a894d.1) and the two --run gaps ----

FAIL_CMD = (sys.executable, "-c", "import sys; sys.exit(3)")
NOOP_CMD = (sys.executable, "-c", "pass")
LANE = "test-e2e-workers"
REBALANCE_LINE = (
    '"e2e#smoke" runs in no CI job: the lane\'s enumerator lists it and no leg names it. '
    "Place it on the lightest leg: npx tsx scripts/gates/check-lane-budget.ts "
    "--rebalance %s --write" % LANE
)


def test_a_failed_regenerate_names_the_paths_and_leaves_the_pick(repo):
    """6f2bf605.2: after the take-head rewrite, a gen-docs failure is a stop that lists the paths."""
    sha = lease_commit(repo, {"doc.md": "intro\n" + REGION % "from-lease"}, "feat: doc")
    live_commit(repo, {"doc.md": "intro\n" + REGION % "from-head"}, "chore: doc head")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=FAIL_CMD) == 1
    assert "stop: gen-docs failed for doc.md; the cherry-pick is left in progress" in lines
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()


def test_control_a_working_regenerate_emits_no_stop(repo):
    sha = lease_commit(repo, {"doc.md": "intro\n" + REGION % "from-lease"}, "feat: doc")
    live_commit(repo, {"doc.md": "intro\n" + REGION % "from-head"}, "chore: doc head")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 0
    assert not [line for line in lines if line.startswith("stop:")]


def test_a_binary_conflict_stops_instead_of_raising(repo):
    """6f2bf605.4: a conflicted file that is not UTF-8 text used to raise out of execute."""
    (repo / "blob.bin").write_bytes(b"\xff\x00base\n")
    sh(repo, "add", "--", "blob.bin")
    sh(repo, "commit", "-q", "-m", "chore: blob", "--", "blob.bin")
    sh(repo, "switch", "-q", "-c", "lease-bin", "live")
    (repo / "blob.bin").write_bytes(b"\xff\x00lease\n")
    sh(repo, "commit", "-q", "-m", "feat: blob", "--", "blob.bin")
    sha = sh(repo, "rev-parse", "HEAD")
    sh(repo, "switch", "-q", "live")
    (repo / "blob.bin").write_bytes(b"\xff\x00head\n")
    sh(repo, "commit", "-q", "-m", "chore: blob head", "--", "blob.bin")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    assert any(line.startswith("stop: conflict in blob.bin") for line in lines), lines
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()


def test_crlf_line_endings_survive_the_generated_resolve(repo):
    """fe5a894d.1: a CRLF file keeps its endings, outside the region and inside."""
    region = REGION.replace("\n", "\r\n")
    body = "intro\r\nmiddle\r\n"
    live_commit(repo, {"doc.md": body + region % "old"}, "chore: crlf")
    sha = lease_commit(
        repo, {"doc.md": body.replace("intro", "INTRO") + region % "from-lease"}, "feat: doc"
    )
    live_commit(repo, {"doc.md": body + region % "from-head"}, "chore: doc head")
    assert run.execute(plan_for(repo, [sha]), emit=lambda _l: None, gen_cmd=NOOP_CMD) == 0
    assert (repo / "doc.md").read_bytes() == (
        body.replace("intro", "INTRO") + region % "from-head"
    ).encode()


def test_control_lf_files_resolve_unchanged(repo):
    sha = lease_commit(repo, {"doc.md": "INTRO\n" + REGION % "from-lease"}, "feat: doc")
    live_commit(repo, {"doc.md": "intro\n" + REGION % "from-head"}, "chore: doc head")
    assert run.execute(plan_for(repo, [sha]), emit=lambda _l: None, gen_cmd=NOOP_CMD) == 0
    assert (repo / "doc.md").read_bytes() == ("INTRO\n" + REGION % "from-head").encode()


# ---- --run marks the review findings a landed commit fixes ----


def fake_worklist(root):
    """A worklist.py that records its argv, so the call is read without the real store."""
    script = root / ".claude" / "hooks" / "stop" / "worklist.py"
    script.parent.mkdir(parents=True)
    log = root / "marks.log"
    script.write_text(
        "import sys\nopen(%r, 'a').write(' '.join(sys.argv[1:]) + '\\n')\n" % str(log),
        encoding="utf-8",
    )
    return log


def test_run_marks_each_fixes_review_trailer_with_the_landed_sha(repo):
    log = fake_worklist(repo)
    sha = lease_commit(
        repo,
        {"code.txt": "b\n"},
        "fix: b\n\nFixes-Review: abc12345.1\nFixes-Review: abc12345.2\nPR-TASK: 1",
    )
    lines: list[str] = []
    plan = plan_for(repo, [sha], {sha: sh(repo, "log", "-1", "--format=%B", sha)})
    assert run.execute(plan, emit=lines.append, me="d778") == 0
    landed = sh(repo, "rev-parse", "HEAD")
    assert landed != sha
    assert log.read_text().splitlines() == [
        "--review-mark d778 abc12345.1 fixed %s" % landed,
        "--review-mark d778 abc12345.2 fixed %s" % landed,
    ]
    assert "step review-mark abc12345.1 %s rc=0 0s" % landed[:12] in lines
    assert "step review-mark abc12345.2 %s rc=0 0s" % landed[:12] in lines


def test_control_run_marks_nothing_without_me_or_without_a_trailer(repo):
    log = fake_worklist(repo)
    first = lease_commit(repo, {"code.txt": "b\n"}, "fix: b\n\nFixes-Review: abc12345.1")
    plan = plan_for(repo, [first], {first: sh(repo, "log", "-1", "--format=%B", first)})
    assert run.execute(plan, emit=lambda _l: None) == 0
    second = lease_commit(repo, {"code.txt": "c\n"}, "fix: c")
    plan = plan_for(repo, [second], {second: "fix: c"})
    lines: list[str] = []
    assert run.execute(plan, emit=lines.append, me="d778") == 0
    assert not log.exists()
    assert not [line for line in lines if "review-mark" in line]


def test_a_failed_review_mark_is_a_failed_step(repo):
    script = repo / ".claude" / "hooks" / "stop" / "worklist.py"
    script.parent.mkdir(parents=True)
    script.write_text("import sys\nsys.exit(2)\n", encoding="utf-8")
    sha = lease_commit(repo, {"code.txt": "b\n"}, "fix: b\n\nFixes-Review: abc12345.1")
    lines: list[str] = []
    plan = plan_for(repo, [sha], {sha: sh(repo, "log", "-1", "--format=%B", sha)})
    assert run.execute(plan, emit=lines.append, me="d778") == 1
    assert any(line.startswith("step review-mark abc12345.1") and "rc=2" in line for line in lines)


def refusing_worklist(root):
    script = root / ".claude" / "hooks" / "stop" / "worklist.py"
    script.parent.mkdir(parents=True)
    script.write_text(
        "import sys\nprint('refused: abc does not touch x.py')\nsys.exit(1)\n", encoding="utf-8"
    )


def test_a_refused_review_mark_is_a_note_and_the_batch_continues(repo):
    refusing_worklist(repo)
    first = lease_commit(repo, {"code.txt": "b\n"}, "fix: b\n\nFixes-Review: abc12345.1")
    lines: list[str] = []
    plan = plan_for(repo, [first], {first: sh(repo, "log", "-1", "--format=%B", first)})
    assert run.execute(plan, emit=lines.append, me="d778") == 0
    assert any(
        line.startswith("note: review-mark abc12345.1") and "refused: abc does not touch" in line
        for line in lines
    )
    assert not any(line.startswith("step review-mark") and "rc=1" in line for line in lines)
    # the lease commit is cut off the original live tip, so it still applies after the first pick
    second = lease_commit(repo, {"doc.md": "intro2\n" + REGION % "old"}, "fix: z")
    plan = plan_for(repo, [second], {second: "fix: z"})
    assert run.execute(plan, emit=lines.append, me="d778") == 0
    assert sh(repo, "log", "-1", "--format=%s") == "fix: z"


def test_control_a_mark_failure_that_only_mentions_refused_is_a_failed_step(repo):
    """fa6b43aa.1: only a line opening `refused:` is a refusal; `connection refused` in another failure's text stops the land."""
    script = repo / ".claude" / "hooks" / "stop" / "worklist.py"
    script.parent.mkdir(parents=True)
    script.write_text(
        "import sys\nprint('push failed: connection refused by the remote')\nsys.exit(1)\n",
        encoding="utf-8",
    )
    message = "fix: b\n\nFixes-Review: abc12345.1"
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha], {sha: message}), emit=lines.append, me="d778") == 1
    assert any(line.startswith("step review-mark abc12345.1") and "rc=1" in line for line in lines)
    assert not any(line.startswith("note: review-mark") for line in lines), lines


def test_control_a_real_pick_failure_still_stops_beside_a_refused_mark(repo):
    refusing_worklist(repo)
    sha = lease_commit(repo, {"code.txt": "b\n"}, "fix: b\n\nFixes-Review: abc12345.1")
    live_commit(repo, {"code.txt": "c\n"}, "live edit")
    lines: list[str] = []
    plan = plan_for(repo, [sha], {sha: sh(repo, "log", "-1", "--format=%B", sha)})
    assert run.execute(plan, emit=lines.append, me="d778") == 1
    assert any(line.startswith("stop:") for line in lines)


# ---- after_picks: a lane `--run` cannot place, and a gate that stays red ----


def gate_script(tmp_path, text, *, red_runs):
    """A coverage gate that prints `text` and exits 1 for its first `red_runs` runs, then 0."""
    counter = tmp_path / "gate-runs"
    script = tmp_path / "gate.py"
    script.write_text(
        "import pathlib, sys\n"
        "c = pathlib.Path(%r)\n"
        "n = int(c.read_text()) if c.exists() else 0\n"
        "c.write_text(str(n + 1))\n"
        "if n < %d:\n"
        "    print(%r)\n"
        "    sys.exit(1)\n" % (str(counter), red_runs, text),
        encoding="utf-8",
    )
    return (sys.executable, str(script))


@pytest.fixture
def fake_npm(tmp_path, monkeypatch):
    """`npm run shard:place` succeeds without placing anything."""
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    npm = bin_dir / "npm"
    npm.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
    npm.chmod(0o755)
    monkeypatch.setenv("PATH", "%s:%s" % (bin_dir, os.environ["PATH"]))


def test_a_bucketed_lane_is_a_named_stop_for_the_lead(tmp_path):
    lines: list[str] = []
    gate = gate_script(tmp_path, REBALANCE_LINE, red_runs=9)
    assert run.after_picks(tmp_path, "", emit=lines.append, shard_check=gate) == 1
    assert "step shard-coverage rc=1 0s lane %s is not placed by --run" % LANE in lines
    assert "stop: coverage gate line for the lead: %s" % REBALANCE_LINE in lines
    assert not [line for line in lines if "names no lane" in line]


@pytest.mark.usefixtures("fake_npm")
def test_control_a_placeable_lane_is_placed_and_the_gate_rechecked(tmp_path):
    hint = "x runs in no CI job. Place it on the lightest leg: npm run shard:place -- unit-lane"
    lines: list[str] = []
    gate = gate_script(tmp_path, hint, red_runs=1)
    assert run.after_picks(tmp_path, "", emit=lines.append, shard_check=gate) == 0
    assert "step shard:place unit-lane rc=0 0s" in lines
    assert "step shard-coverage recheck rc=0 0s" in lines
    assert not [line for line in lines if line.startswith("stop:")]


@pytest.mark.usefixtures("fake_npm")
def test_a_gate_still_red_after_placing_is_reported_red(tmp_path):
    """6f2bf605.3: shard:place succeeding does not clear a gate that fails on the next run."""
    hint = "x runs in no CI job. Place it on the lightest leg: npm run shard:place -- unit-lane"
    lines: list[str] = []
    gate = gate_script(tmp_path, hint, red_runs=9)
    assert run.after_picks(tmp_path, "", emit=lines.append, shard_check=gate) == 1
    assert any(
        line.startswith("step shard-coverage recheck rc=1 0s") and "still red" in line
        for line in lines
    )


def index_lock(root):
    return root / sh(root, "rev-parse", "--git-path", "index.lock")


def test_a_held_index_lock_waits_and_retries_the_pick(repo, monkeypatch):
    """#125874ca: a background git holding index.lock failed the pick and was reported as a conflict."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    lock = index_lock(repo)
    lock.write_text("")
    waits: list[float] = []

    def release(seconds):
        waits.append(seconds)
        lock.unlink(missing_ok=True)

    monkeypatch.setattr(run, "SLEEP", release, raising=False)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0, lines
    assert waits, "the held lock was never waited on"
    assert (repo / "code.txt").read_text() == "b\n"
    assert not any(line.startswith("stop:") for line in lines), lines


def test_a_pick_left_in_progress_by_a_held_lock_is_continued(repo, monkeypatch):
    """#125874ca: the pick applied, its commit hit the lock, and `cherry-pick --continue` finishes it."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    real = run.git
    calls: list[tuple] = []

    def flaky(cwd, *args, env=None):
        first = args[:2] == ("cherry-pick", "-x") and ("cherry-pick", "-x") not in (
            c[:2] for c in calls
        )
        calls.append(args)
        if first:
            real(cwd, "cherry-pick", "-x", "--no-commit", *args[2:])
            real(cwd, "update-ref", "CHERRY_PICK_HEAD", args[-1])
            stderr = (
                "fatal: Unable to create '%s': File exists.\n\nAnother git process seems "
                "to be running in this repository, e.g.\nan editor opened by 'git commit'. "
                "Please make sure all processes\nare terminated then try again.\n"
                % index_lock(pathlib.Path(cwd))
            )
            return subprocess.CompletedProcess(["git", *args], 128, "", stderr)
        return real(cwd, *args, env=env)

    monkeypatch.setattr(run, "git", flaky)
    monkeypatch.setattr(run, "SLEEP", lambda _s: None, raising=False)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0, lines
    assert ("cherry-pick", "--continue") in calls
    assert not (repo / ".git" / "CHERRY_PICK_HEAD").exists()
    assert sh(repo, "log", "-1", "--format=%s") == "feat: b"
    assert (repo / "code.txt").read_text() == "b\n"


def test_a_lock_still_held_is_named_as_a_lock_with_its_full_path(repo, monkeypatch):
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    lock = index_lock(repo)
    lock.write_text("")
    waits: list[float] = []
    monkeypatch.setattr(run, "SLEEP", waits.append, raising=False)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 1
    tries = len(getattr(run, "LOCK_WAITS", ()))
    assert tries
    assert len(waits) == tries
    stops = [line for line in lines if line.startswith("stop:")]
    assert stops == [
        "stop: index lock %s is still held by another git process after %d retries; "
        "the pick of %s did not run" % (lock, tries, sha[:12])
    ], lines
    assert not any("conflict" in line for line in lines), lines


def test_a_held_lock_in_a_submodule_pick_is_retried(repo, tmp_path, monkeypatch):
    sub = tmp_path / "sub"
    sub.mkdir()
    sh(sub, "init", "-q", "-b", "live")
    sh(sub, "config", "user.email", "t@example.invalid")
    sh(sub, "config", "user.name", "t")
    (sub / "s.txt").write_text("a\n")
    sh(sub, "add", "--", "s.txt")
    sh(sub, "commit", "-q", "-m", "base", "--", "s.txt")
    sha = lease_commit(sub, {"s.txt": "b\n"}, "feat: s")
    lock = index_lock(sub)
    lock.write_text("")
    monkeypatch.setattr(run, "SLEEP", lambda _s: lock.unlink(missing_ok=True), raising=False)
    monkeypatch.setattr(run, "_land_gitlink", lambda *_a: True, raising=False)
    lines: list[str] = []
    plan = run.LandPlan(repo, "lease1", [("sub", sub, [sha])], [], {})
    assert run.execute(plan, emit=lines.append) == 0, lines
    assert (sub / "s.txt").read_text() == "b\n"
    assert not any(line.startswith("stop:") for line in lines), lines


def test_control_a_real_conflict_is_never_retried_as_a_lock(repo, monkeypatch):
    sha = lease_commit(repo, {"doc.md": "lease-intro\n" + REGION % "old"}, "feat: intro")
    live_commit(repo, {"doc.md": "head-intro\n" + REGION % "old"}, "chore: intro head")
    waits: list[float] = []
    monkeypatch.setattr(run, "SLEEP", waits.append, raising=False)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    assert waits == []
    assert any(line.startswith("stop: conflict in doc.md") for line in lines), lines
    assert not any("index lock" in line for line in lines), lines


# ---- review findings 5c58a1f0.2 .3 .4, a3b06213.1 .2 .3 .4, 6f2bf605.6 ----


def lock_failure(cwd, args):
    stderr = "fatal: Unable to create '%s': File exists.\n" % index_lock(pathlib.Path(cwd))
    return subprocess.CompletedProcess(["git", *args], 128, "", stderr)


def lock_first_call(monkeypatch, *prefix):
    """The first git call whose argv starts with `prefix` fails on a held lock without running; later calls run for real. Returns the list of matching calls."""
    real = run.git
    calls: list[tuple] = []

    def flaky(cwd, *args, env=None):
        if args[: len(prefix)] == prefix:
            calls.append(args)
            if len(calls) == 1:
                return lock_failure(cwd, args)
        return real(cwd, *args, env=env)

    monkeypatch.setattr(run, "git", flaky)
    monkeypatch.setattr(run, "SLEEP", lambda _s: None)
    return calls


def make_sub(parent, name="sub"):
    sub = parent / name
    sub.mkdir()
    sh(sub, "init", "-q", "-b", "live")
    sh(sub, "config", "user.email", "t@example.invalid")
    sh(sub, "config", "user.name", "t")
    (sub / "s.txt").write_text("a\n")
    sh(sub, "add", "--", "s.txt")
    sh(sub, "commit", "-q", "-m", "base", "--", "s.txt")
    return sub


def test_the_usage_line_names_run():
    """6f2bf605.6: the old isinstance(Path(...), Path) check could not fail; the usage text itself is asserted."""
    assert "worktree land" in lease.LAND_HELP
    assert "--run" in lease.LAND_HELP.splitlines()[0]


def test_a_refused_lane_with_a_green_gate_still_fails_the_run(tmp_path):
    """5c58a1f0.2: the gate exits 0 yet prints a lane only the lead can place; the stop line must come with rc 1."""
    script = tmp_path / "gate.py"
    script.write_text("print(%r)\n" % REBALANCE_LINE, encoding="utf-8")
    lines: list[str] = []
    gate = (sys.executable, str(script))
    assert run.after_picks(tmp_path, "", emit=lines.append, shard_check=gate) == 1
    assert "step shard-coverage rc=1 0s lane %s is not placed by --run" % LANE in lines
    assert any(line.startswith("stop: coverage gate line") for line in lines)


def test_a_modify_delete_conflict_stops_instead_of_raising(repo):
    """5c58a1f0.3: a conflicted path missing from the work tree reads as None and falls through to the normal stop."""
    sh(repo, "switch", "-q", "-c", "lease-del", "live")
    sh(repo, "rm", "-q", "--", "code.txt")
    sh(repo, "commit", "-q", "-m", "feat: drop code", "--", "code.txt")
    sha = sh(repo, "rev-parse", "HEAD")
    sh(repo, "switch", "-q", "live")
    live_commit(repo, {"code.txt": "changed\n"}, "chore: code head")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    assert any(line.startswith("stop: conflict in code.txt") for line in lines), lines
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()
    assert run._read(repo / "gone.txt") is None


def test_a_landed_count_that_differs_from_the_picked_count_is_a_failed_step(
    repo, tmp_path, monkeypatch
):
    """5c58a1f0.4: the lease-to-landed pairs were dropped silently when the counts differed."""
    sub = make_sub(tmp_path)
    sha = lease_commit(sub, {"s.txt": "b\n"}, "feat: s")
    real = run.git

    def fewer(cwd, *args, env=None):
        if args[:2] == ("rev-list", "--reverse"):
            return subprocess.CompletedProcess(["git", *args], 0, "", "")
        return real(cwd, *args, env=env)

    monkeypatch.setattr(run, "git", fewer)
    bumped: list[object] = []

    def land_gitlink(*a):
        bumped.append(a)
        return True

    monkeypatch.setattr(run, "_land_gitlink", land_gitlink)
    lines: list[str] = []
    plan = run.LandPlan(repo, "lease1", [("sub", sub, [sha])], [], {sha: "Fixes-Review: x.1"})
    assert run.execute(plan, emit=lines.append, me="") == 1
    assert not bumped, "ef59d037.1: a partial landed tip must not be bumped into the console"
    assert [line for line in lines if line.startswith("step landed-count sub rc=1 0s")], lines


def test_a_held_lock_on_the_submodule_branch_switch_is_retried(repo, tmp_path, monkeypatch):
    """a3b06213.1: the `switch -c` of a detached submodule rides retry_lock."""
    sub = make_sub(tmp_path)
    sha = lease_commit(sub, {"s.txt": "b\n"}, "feat: s")
    sh(sub, "switch", "-q", "--detach", "live")
    sh(sub, "branch", "-q", "-D", "live")
    calls = lock_first_call(monkeypatch, "switch", "-c")
    monkeypatch.setattr(run, "_land_gitlink", lambda *_a: True)
    lines: list[str] = []
    plan = run.LandPlan(repo, "lease1", [("sub", sub, [sha])], [], {})
    assert run.execute(plan, emit=lines.append) == 0, lines
    assert len(calls) == 2
    assert sh(sub, "symbolic-ref", "--short", "HEAD") == "live"


@pytest.mark.parametrize("verb", ["add", "commit"])
def test_a_held_lock_on_the_gitlink_step_is_retried(repo, monkeypatch, verb):
    """a3b06213.1: the gitlink add and commit each ride retry_lock."""
    sub = make_sub(repo)
    sha = lease_commit(sub, {"s.txt": "b\n"}, "feat: s")
    calls = lock_first_call(monkeypatch, verb)
    lines: list[str] = []
    plan = run.LandPlan(repo, "lease1", [("sub", sub, [sha])], [], {})
    assert run.execute(plan, emit=lines.append) == 0, lines
    assert len([c for c in calls if c[0] == verb]) >= 2
    assert "step gitlink sub rc=0 0s" in lines
    assert sh(repo, "log", "-1", "--format=%s").startswith("chore(sub): land lease lease1")


@pytest.mark.parametrize("prefix", [("add", "--"), ("cherry-pick", "--continue")])
def test_a_held_lock_in_the_generated_resolve_is_retried(repo, monkeypatch, prefix):
    """a3b06213.1: the generated-region add and the continue each ride retry_lock."""
    sha = lease_commit(repo, {"doc.md": "intro\n" + REGION % "from-lease"}, "feat: doc")
    live_commit(repo, {"doc.md": "intro\n" + REGION % "from-head"}, "chore: doc head")
    calls = lock_first_call(monkeypatch, *prefix)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 0, lines
    assert len(calls) >= 2
    assert not (repo / ".git" / "CHERRY_PICK_HEAD").exists()


def test_a_conflict_is_named_even_when_the_lock_is_also_held(repo, monkeypatch):
    """a3b06213.2: a pick with conflicted paths reports the paths, not the lock the failed retry saw."""
    sha = lease_commit(repo, {"doc.md": "lease-intro\n" + REGION % "old"}, "feat: intro")
    live_commit(repo, {"doc.md": "head-intro\n" + REGION % "old"}, "chore: intro head")
    real = run.git

    def conflicted(cwd, *args, env=None):
        done = real(cwd, *args, env=env)
        if args[:2] == ("cherry-pick", "-x"):
            return subprocess.CompletedProcess(
                done.args, 128, done.stdout, lock_failure(cwd, args).stderr
            )
        return done

    monkeypatch.setattr(run, "git", conflicted)
    monkeypatch.setattr(run, "SLEEP", lambda _s: None)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    stops = [line for line in lines if line.startswith("stop:")]
    assert stops == ["stop: conflict in doc.md; the cherry-pick is left in progress"], lines


def test_the_continue_environment_is_read_at_call_time(monkeypatch):
    """a3b06213.3: an env change made after import is seen, and GIT_EDITOR stays pinned to true."""
    monkeypatch.setenv("REDIACC_LAND_RUN_PROBE", "later")
    monkeypatch.setenv("GIT_EDITOR", "vim")
    env = run.continue_env()
    assert env["REDIACC_LAND_RUN_PROBE"] == "later"
    assert env["GIT_EDITOR"] == "true"


def test_a_failed_submodule_pick_step_carries_gits_stderr_tail(repo, tmp_path):
    """a3b06213.4: the step line of a failed submodule pick keeps git's own words."""
    sub = make_sub(tmp_path)
    sha = lease_commit(sub, {"s.txt": "lease\n"}, "feat: s lease")
    live_commit(sub, {"s.txt": "head\n"}, "chore: s head")
    lines: list[str] = []
    plan = run.LandPlan(repo, "lease1", [("sub", sub, [sha])], [], {})
    assert run.execute(plan, emit=lines.append) == 1
    step = [line for line in lines if line.startswith("step pick sub rc=1 0s")]
    assert step, lines
    assert len(step[0]) > len("step pick sub rc=1 0s"), lines


# ---- LA1 (PLAN-landing-all D1, D3): the resolver table and migration renumbering inside the picks ----

HASHES = "packages/www/src/i18n/translations/.naturalized-hashes.json"
CONTRACT = "contract/data.json"
GEN_SCRIPT = "gen.py"
# The fixture generator rewrites the contract output from its input, so a regenerated file is told apart from either side's copy.
GEN_BODY = (
    "import pathlib\n"
    "src = pathlib.Path('contract/input.txt').read_text()\n"
    "pathlib.Path('contract/data.json').write_text('{\"generated\": %r}\\n' % src.strip())\n"
)
FAIL_GEN_BODY = "import sys\nsys.exit(4)\n"


def _write(root, rel, text):
    target = root / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text)


def _json(value):
    return json.dumps(value, indent=2, sort_keys=True) + "\n"


def tabled(root, *, gen_body=GEN_BODY):
    """The fixture console carries a resolver table and a registry: a generated contract, a json-3way hashes file, the doc-regions rows and a ledger union."""
    registry = {
        "schema": 1,
        "artifacts": [
            {
                "id": "contract",
                "outputs": [CONTRACT],
                "inputs": ["contract/input.txt"],
                "generator": "%s %s" % (sys.executable, GEN_SCRIPT),
            },
            {
                "id": "doc-regions",
                "outputs": ["doc.md"],
                "inputs": [],
                "generator": "npx tsx scripts/gen/gen-docs.ts --write",
            },
        ],
    }
    table = {
        "schema": 1,
        "rules": [
            {"repo": ".", "from": "contract", "resolver": "generated", "why": "w"},
            {"repo": ".", "from": "doc-regions", "resolver": "gen-docs-region", "why": "w"},
            {"repo": ".", "glob": HASHES, "resolver": "json-3way", "why": "w"},
            {"repo": ".", "glob": "agent/ledgers/*.jsonl", "resolver": "union", "why": "w"},
            {
                "repo": ACCOUNT,
                "glob": JOURNAL,
                "resolver": "drizzle-journal",
                "why": "w",
            },
            {"repo": ACCOUNT, "glob": "config/*.json", "resolver": "json-3way", "why": "w"},
        ],
    }
    files = {
        ".ci/config/generated-artifacts.json": _json(registry),
        ".ci/config/land-resolvers.json": _json(table),
        GEN_SCRIPT: gen_body,
        "contract/input.txt": "base\n",
        CONTRACT: '{"generated": "base"}\n',
        HASHES: _json({"de": {"a": "1"}, "fr": {"a": "1"}}),
        "src/app.ts": "export const a = 1;\n",
    }
    for rel, text in files.items():
        _write(root, rel, text)
    sh(root, "add", "--", *files)
    sh(root, "commit", "-q", "-m", "chore: table", "--", *files)
    return root


def test_one_pick_conflicting_on_a_generated_output_json_keys_and_a_region_lands(repo):
    """D1: the three resolver classes a console lease meets settle inside one pick, and the generated output is regenerated, not either side's copy."""
    tabled(repo)
    sha = lease_commit(
        repo,
        {
            "contract/input.txt": "lease\n",
            CONTRACT: '{"generated": "lease-stale"}\n',
            HASHES: _json({"de": {"a": "1", "b": "lease"}, "fr": {"a": "1"}}),
            "doc.md": "intro\n" + REGION % "from-lease",
        },
        "feat: three classes",
    )
    live_commit(
        repo,
        {
            CONTRACT: '{"generated": "head-stale"}\n',
            HASHES: _json({"de": {"a": "1", "c": "head"}, "fr": {"a": "1"}}),
            "doc.md": "intro\n" + REGION % "from-head",
        },
        "chore: head moves",
    )
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 0, lines
    assert not (repo / ".git" / "CHERRY_PICK_HEAD").exists()
    assert (repo / CONTRACT).read_text() == "{\"generated\": 'lease'}\n"
    assert json.loads((repo / HASHES).read_text()) == {
        "de": {"a": "1", "b": "lease", "c": "head"},
        "fr": {"a": "1"},
    }
    assert (repo / "doc.md").read_text() == "intro\n" + REGION % REGEN
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""
    names = [line.split(" rc=")[0] for line in lines]
    assert "step resolve %s generated" % CONTRACT in names
    assert "step resolve %s json-3way" % HASHES in names
    assert "step generate contract" in names
    assert "cherry picked from commit %s" % sha in sh(repo, "log", "-1", "--format=%B")


def test_control_without_the_table_a_json_conflict_stops(repo):
    """The control: the same disjoint-key JSON conflict with no resolver table stops, so the landing above is the table's doing."""
    _write(repo, HASHES, _json({"de": {"a": "1"}, "fr": {"a": "1"}}))
    sh(repo, "add", "--", HASHES)
    sh(repo, "commit", "-q", "-m", "chore: hashes", "--", HASHES)
    sha = lease_commit(repo, {HASHES: _json({"de": {"a": "1", "b": "x"}, "fr": {"a": "1"}})}, "f")
    live_commit(repo, {HASHES: _json({"de": {"a": "1", "c": "y"}, "fr": {"a": "1"}})}, "c")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 1
    assert any(line.startswith("stop: conflict in %s" % HASHES) for line in lines), lines


def test_a_ts_conflict_stops_with_the_pick_in_progress_and_the_path_named(repo):
    tabled(repo)
    sha = lease_commit(repo, {"src/app.ts": "export const a = 2;\n"}, "feat: ts")
    live_commit(repo, {"src/app.ts": "export const a = 3;\n"}, "chore: ts head")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()
    assert "stop: conflict in src/app.ts; the cherry-pick is left in progress" in lines, lines
    assert any(
        line.startswith("unresolved: src/app.ts") and "no resolver rule" in line for line in lines
    ), lines
    assert "<<<<<<<" in (repo / "src/app.ts").read_text(), "a stopped path is left as git marked it"


def test_a_stop_on_one_path_touches_no_other_conflicted_path(repo):
    """A pick with a resolvable JSON conflict and a `.ts` conflict stops before writing either, so the lead resolves from git's own state."""
    tabled(repo)
    sha = lease_commit(
        repo,
        {
            "src/app.ts": "export const a = 2;\n",
            HASHES: _json({"de": {"a": "1", "b": "lease"}, "fr": {"a": "1"}}),
        },
        "feat: ts and hashes",
    )
    live_commit(
        repo,
        {
            "src/app.ts": "export const a = 3;\n",
            HASHES: _json({"de": {"a": "1", "c": "head"}, "fr": {"a": "1"}}),
        },
        "chore: head",
    )
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    unmerged = sh(repo, "diff", "--name-only", "--diff-filter=U").splitlines()
    assert sorted(unmerged) == sorted([HASHES, "src/app.ts"])
    assert not [line for line in lines if line.startswith("step resolve")], lines


def test_every_conflicted_docs_page_is_named_in_one_stop(repo):
    """2026-12-03: a lease and a lead commit both edited the same docs pages; the stop names every page at once, not the first."""
    tabled(repo)
    pages = ["docs/p%d.md" % n for n in range(3)]
    for page in pages:
        _write(repo, page, "base\n")
    sh(repo, "add", "--", *pages)
    sh(repo, "commit", "-q", "-m", "docs: base", "--", *pages)
    sha = lease_commit(repo, dict.fromkeys(pages, "lease\n"), "docs: lease")
    live_commit(repo, dict.fromkeys(pages, "lead\n"), "docs: lead")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    assert "stop: conflict in %s; the cherry-pick is left in progress" % " ".join(pages) in lines
    assert len([line for line in lines if line.startswith("unresolved: ")]) == len(pages)


def test_a_same_key_json_conflict_stops_naming_the_pointer(repo):
    tabled(repo)
    sha = lease_commit(repo, {HASHES: _json({"de": {"a": "lease"}, "fr": {"a": "1"}})}, "feat: de")
    live_commit(repo, {HASHES: _json({"de": {"a": "head"}, "fr": {"a": "1"}})}, "chore: de head")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()
    assert any(line.startswith("unresolved: ") and "/de/a" in line for line in lines), lines
    assert any(line.startswith("stop: conflict in %s" % HASHES) for line in lines), lines


def test_a_failing_generator_stops_with_the_pick_in_progress(repo):
    tabled(repo, gen_body=FAIL_GEN_BODY)
    sha = lease_commit(
        repo, {"contract/input.txt": "lease\n", CONTRACT: '{"generated": "x"}\n'}, "feat: c"
    )
    live_commit(repo, {CONTRACT: '{"generated": "y"}\n'}, "chore: c head")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()
    assert (
        "stop: generate contract failed for %s; the cherry-pick is left in progress" % CONTRACT
        in lines
    ), lines
    assert any(line.startswith("step generate contract rc=4 0s") for line in lines), lines


# ---- the account submodule: the journal and migration numbers ----

ACCOUNT = "private/account"
JOURNAL = "drizzle/meta/_journal.json"
ACCOUNT_TAGS = ("0001_init", "0002_users")


def _journal_text(tags, start=1783800000000):
    entries = [
        {"idx": i, "version": "6", "when": start + i, "tag": tag, "breakpoints": True}
        for i, tag in enumerate(tags)
    ]
    return json.dumps({"version": "7", "dialect": "sqlite", "entries": entries}, indent=2) + "\n"


@pytest.fixture
def account(repo, tmp_path):
    """An account-shaped submodule checkout beside the console fixture, keyed `private/account`, with no commit hooks."""
    sub = tmp_path / "account"
    (sub / "drizzle" / "meta").mkdir(parents=True)
    hooks = tmp_path / "nohooks"
    hooks.mkdir()
    sh(sub, "init", "-q", "-b", "live")
    sh(sub, "config", "user.email", "t@example.invalid")
    sh(sub, "config", "user.name", "t")
    sh(sub, "config", "core.hooksPath", str(hooks))
    for tag in ACCOUNT_TAGS:
        _write(sub, "drizzle/%s.sql" % tag, "-- %s\n" % tag)
    _write(sub, JOURNAL, _journal_text(ACCOUNT_TAGS))
    _write(sub, "src/db/schema.ts", "export const users = 1;\n")
    _write(sub, "config/flags.json", _json({"a": 1, "b": 1}))
    sh(sub, "add", "--", ".")
    sh(sub, "commit", "-q", "-m", "base")
    tabled(repo)
    return sub


def migration_commit(sub, tag, *, extra=None, when=1783800000050):
    """A lease commit adding `drizzle/<tag>.sql` and its journal entry, cut from live; returns its sha."""
    sh(sub, "switch", "-q", "-c", "lease-%s" % tag, "live")
    _write(sub, "drizzle/%s.sql" % tag, "-- %s\n" % tag)
    journal = json.loads((sub / JOURNAL).read_text())
    journal["entries"].append(
        {
            "idx": len(journal["entries"]),
            "version": "6",
            "when": when,
            "tag": tag,
            "breakpoints": True,
        }
    )
    _write(sub, JOURNAL, json.dumps(journal, indent=2) + "\n")
    changed = ["drizzle/%s.sql" % tag, JOURNAL]
    for rel, text in (extra or {}).items():
        _write(sub, rel, text)
        changed.append(rel)
    sh(sub, "add", "--", *changed)
    sh(sub, "commit", "-q", "-m", "feat(account): %s\n\nPR-TASK: 79b7e92e" % tag, "--", *changed)
    sha = sh(sub, "rev-parse", "HEAD")
    sh(sub, "switch", "-q", "live")
    return sha


def land_on_live(sub, sha):
    """What an earlier landing left: `sha` picked onto live."""
    sh(sub, "cherry-pick", "-x", sha)


def account_plan(repo, sub, shas):
    return run.LandPlan(repo, "lease1", [(ACCOUNT, sub, shas)], [], {})


def sql_tags(sub):
    return sorted(p.stem for p in (sub / "drizzle").glob("*.sql"))


def test_a_journal_conflict_in_the_account_lands_with_the_gitlink_commit_after_it(
    repo, account, monkeypatch
):
    """Two leases append different migration numbers: the journal conflicts textually and lands with both entries, then the gitlink commit."""
    first = migration_commit(account, "0003_alpha")
    second = migration_commit(account, "0004_beta", when=1783800000060)
    land_on_live(account, first)
    bumped: list[tuple] = []
    monkeypatch.setattr(run, "_land_gitlink", lambda *a: cast("Any", bumped).append(a) or True)
    lines: list[str] = []
    assert run.execute(account_plan(repo, account, [second]), emit=lines.append) == 0, lines
    assert sql_tags(account) == ["0001_init", "0002_users", "0003_alpha", "0004_beta"]
    entries = json.loads((account / JOURNAL).read_text())["entries"]
    assert [e["tag"] for e in entries] == sql_tags(account)
    assert [e["idx"] for e in entries] == list(range(len(entries)))
    assert len(bumped) == 1, "the gitlink commit runs once, after the picks"
    assert "cherry picked from commit %s" % second in sh(account, "log", "-1", "--format=%B")


def test_two_leases_adding_one_migration_number_land_with_the_second_renumbered(
    repo, account, monkeypatch, tmp_path
):
    """2026-12-03: two writers both numbered the same migration; the second lands as the next free number."""
    first = migration_commit(
        account, "0003_alpha", extra={"tests/migration-0003-alpha.test.ts": "'0003_alpha'\n"}
    )
    second = migration_commit(
        account,
        "0003_beta",
        extra={"tests/migration-0003-beta.test.ts": "const t = '0003_beta';\n"},
        when=1783800000060,
    )
    land_on_live(account, first)
    monkeypatch.setattr(run, "_land_gitlink", lambda *_a: True)
    lines: list[str] = []
    records = tmp_path / "records"
    records.mkdir()
    assert (
        run.execute(account_plan(repo, account, [second]), emit=lines.append, records_dir=records)
        == 0
    ), lines
    assert sql_tags(account) == ["0001_init", "0002_users", "0003_alpha", "0004_beta"]
    assert (account / "tests/migration-0004-beta.test.ts").read_text() == "const t = '0004_beta';\n"
    assert "step renumber %s 0003_beta -> 0004_beta rc=0 0s" % ACCOUNT in lines, lines
    body = sh(account, "log", "-1", "--format=%B")
    assert "cherry picked from commit %s" % second in body
    assert "Migration-Renumbered: 0003_beta -> 0004_beta" in body


def test_control_two_leases_with_one_number_and_renumbering_off_stop(repo, account, monkeypatch):
    """The control: without the renumber step the same pair fails the journal oracle and stops."""
    first = migration_commit(account, "0003_alpha")
    second = migration_commit(account, "0003_beta", when=1783800000060)
    land_on_live(account, first)
    monkeypatch.setattr(run, "_land_gitlink", lambda *_a: True)
    real = run.land_migrations.land_pick
    monkeypatch.setattr(
        run.land_migrations, "land_pick", lambda *a, **k: real(*a, **{**k, "renumber": False})
    )
    lines: list[str] = []
    assert run.execute(account_plan(repo, account, [second]), emit=lines.append) == 1
    assert any(line.startswith("stop: ") and "0003" in line for line in lines), lines


def test_a_schema_conflict_beside_a_migration_stops_naming_the_schema(
    repo, account, monkeypatch, tmp_path
):
    """Both leases appended a table to schema.ts at one spot: the code file never unions, so the landing stops naming it."""
    first = migration_commit(
        account,
        "0003_alpha",
        extra={"src/db/schema.ts": "export const users = 1;\nexport const a = 1;\n"},
    )
    second = migration_commit(
        account,
        "0003_beta",
        extra={"src/db/schema.ts": "export const users = 1;\nexport const b = 1;\n"},
        when=1783800000060,
    )
    land_on_live(account, first)
    monkeypatch.setattr(run, "_land_gitlink", lambda *_a: True)
    lines: list[str] = []
    records = tmp_path / "records"
    records.mkdir()
    assert (
        run.execute(account_plan(repo, account, [second]), emit=lines.append, records_dir=records)
        == 1
    )
    assert any(line.startswith("stop: ") and "src/db/schema.ts" in line for line in lines), lines


def test_a_submodule_sequence_resolves_a_conflict_and_continues(repo, account, monkeypatch):
    """A plain account pick (no migration) conflicting on a table-ruled JSON file resolves inside the sequence and the next commit still lands."""
    sh(account, "switch", "-q", "-c", "lease-cfg", "live")
    _write(account, "config/flags.json", _json({"a": 2, "b": 1}))
    sh(account, "commit", "-q", "-m", "feat: a", "--", "config/flags.json")
    one = sh(account, "rev-parse", "HEAD")
    _write(account, "src/other.ts", "export const o = 1;\n")
    sh(account, "add", "--", "src/other.ts")
    sh(account, "commit", "-q", "-m", "feat: other", "--", "src/other.ts")
    two = sh(account, "rev-parse", "HEAD")
    sh(account, "switch", "-q", "live")
    _write(account, "config/flags.json", _json({"a": 1, "b": 2}))
    sh(account, "commit", "-q", "-m", "chore: b", "--", "config/flags.json")
    monkeypatch.setattr(run, "_land_gitlink", lambda *_a: True)
    lines: list[str] = []
    assert run.execute(account_plan(repo, account, [one, two]), emit=lines.append) == 0, lines
    assert json.loads((account / "config/flags.json").read_text()) == {"a": 2, "b": 2}
    assert (account / "src/other.ts").is_file()
    assert "step resolve %s/config/flags.json json-3way rc=0 0s" % ACCOUNT in lines, lines
    assert not (account / ".git" / "CHERRY_PICK_HEAD").exists()


# ---- LA2 (PLAN-landing-all D1, D2): `land <id> --all` ----

ALL_STEPS = ["picks", "generate", "check", "judge", "after-picks", "review-commit", "gc"]
FX_BOX = "PLAN-fx.md#abcd1234"
BOX_TEXT = (
    "F1 [writer] the fixture box. Accept: `touch accept.ran` rc 0 and `touch accept2.ran` rc 0."
)
NOOP_GATE = (sys.executable, "-c", "pass")


class Calls:
    """The fake steps of `land_all`, recording what ran and what the lock looked like meanwhile."""

    def __init__(self, live, *, tick_write=None, gc_rc=0):
        self.live = live
        self.ran: list[str] = []
        self.tick_write = tick_write
        self.gc_rc = gc_rc
        self.lock_seen: list[bool] = []
        self.accepts_seen: list[list] = []

    def steps(self, box_text=None):
        def judge(accepts):
            self.ran.append("judge")
            self.accepts_seen.append(accepts)
            if self.tick_write:
                _write(self.live, self.tick_write, "ticked\n")
            return ["BOX fixture ticked"], 0

        def review_commit():
            self.ran.append("review-commit")
            return 0, "review records committed"

        def gc():
            self.ran.append("gc")
            self.lock_seen.append(run.land_lock_path(self.live).exists())
            return self.gc_rc, ["DELETE lease1"]

        return run.AllSteps(
            judge=judge,
            review_commit=review_commit,
            gc=gc,
            box_text=box_text or (lambda _plan, _sig: None),
        )


def top_steps(lines):
    """The top-level `step <name> rc=<n>` lines of `land_all`, in order."""
    found = [re.match(r"^step (\S+) rc=\d+ \d+s$", line) for line in lines]
    return [m.group(1) for m in found if m and m.group(1) in ALL_STEPS]


def land_all(repo, shas, calls, *, messages=None, box_text=None, lease_id="lease1", **kw):
    lines: list[str] = []
    plan = run.LandPlan(repo, lease_id, [], shas, messages or {})
    kw.setdefault("shard_check", NOOP_GATE)
    kw.setdefault("after", lambda _live, _me, **_kw: 0)
    # The narrow stand-ins of these tests are run whole; the landing cut has its own cases (test_dev_land_part4.py).
    kw.setdefault("narrow_gates", None)
    # The narrow set runs in every landing that lands or still owes a commit; a case that is not about it takes a green stand-in.
    kw.setdefault("narrow", "true #")
    rc = run.land_all(plan, "d778", calls.steps(box_text), emit=lines.append, **kw)
    return rc, lines


def boxed_message(extra=""):
    return "feat: x\n\nPR-TASK: 1\nPlan-Box: %s clauses=all\n%s" % (FX_BOX, extra)


def test_all_lands_with_one_rc_line_per_step_in_order_and_collects_the_tree(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    calls = Calls(repo)
    rc, lines = land_all(
        repo, [sha], calls, messages={sha: boxed_message()}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 0, lines
    assert top_steps(lines) == ALL_STEPS, lines
    assert all(line.endswith("rc=0 0s") for line in lines if line.split(" ")[1:2] == ["gc"])
    assert calls.ran == ["judge", "review-commit", "gc"]
    assert (repo / "code.txt").read_text() == "b\n"


def test_all_ticks_are_written_not_committed_and_the_combined_commit_line_is_printed(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    calls = Calls(repo, tick_write="agent/plans/PLAN-fx.md")
    rc, lines = land_all(
        repo, [sha], calls, messages={sha: boxed_message()}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 0, lines
    head = sh(repo, "log", "-1", "--format=%B")
    assert "cherry picked from commit %s" % sha in head, "nothing is committed after the pick"
    commits = [line for line in lines if line.startswith("  git commit -F <msg> -- ")]
    assert commits == ["  git commit -F <msg> -- agent/plans/PLAN-fx.md"], lines
    assert "  git add -- agent/plans/PLAN-fx.md" in lines
    assert "accept.ran" not in " ".join(commits), "the check step's own files are not tick writes"


def test_all_a_tick_write_to_an_already_dirty_file_is_in_the_commit_line(repo):
    (repo / "code.txt").write_text("a\nlocal\n")
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"doc.md": "intro\n" + REGION % "lease"}, message)
    calls = Calls(repo, tick_write="code.txt")
    rc, lines = land_all(repo, [sha], calls, messages={sha: message})
    assert rc == 0, lines
    assert "  git commit -F <msg> -- code.txt" in lines, lines


def test_all_check_runs_each_box_accept_and_the_land_check_trailer(repo):
    message = boxed_message("Land-Check: touch landcheck.ran\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls = Calls(repo)
    rc, lines = land_all(
        repo,
        [sha],
        calls,
        messages={sha: message},
        box_text=lambda p, s: BOX_TEXT if (p, s) == ("PLAN-fx.md", "abcd1234") else None,
        narrow="touch narrow.ran #",
    )
    assert rc == 0, lines
    for name in ("accept.ran", "accept2.ran", "landcheck.ran"):
        assert (repo / name).is_file(), lines
    # A lease's own accept commands run beside the narrow set, never instead of it (lease d778be9d-1765, 2026-12-22: two vitest files ran and none of its 112 gates).
    assert (repo / "narrow.ran").is_file(), lines
    assert "step check touch accept.ran rc=0 0s" in lines, lines


def test_all_check_falls_back_to_the_narrow_run(repo):
    message = "feat: x\n\nPR-TASK: 1\nPlan-Box: none -- fixture with no box at all\n"
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    # `#` comments out the `--json` the land appends to the narrow command.
    rc, lines = land_all(
        repo, [sha], Calls(repo), messages={sha: message}, narrow="touch narrow.ran #"
    )
    assert rc == 0, lines
    assert (repo / "narrow.ran").is_file()


def test_all_with_nothing_to_land_runs_no_check_and_still_collects(repo):
    calls = Calls(repo)
    rc, lines = land_all(repo, [], calls, narrow="touch narrow.ran")
    assert rc == 0, lines
    assert not (repo / "narrow.ran").exists()
    assert calls.ran == ["judge", "review-commit", "gc"]


def test_all_a_land_resumed_after_a_red_check_runs_the_check_it_still_owes(repo):
    """2026-12-22, lease d778be9d-1765: the check was red, the second `land` found no commit to pick, ran no check, ticked the boxes and collected the lease."""
    message = boxed_message("Land-Check: test -f fixed\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: message})
    assert rc == 1, lines
    rc, lines = land_all(repo, [], calls)
    assert rc == 1, lines
    assert any(line.startswith("step check test -f fixed rc=1") for line in lines), lines
    assert calls.ran == [], "a check that is still red ticks and collects nothing"
    (repo / "fixed").write_text("")
    rc, lines = land_all(repo, [], calls)
    assert rc == 0, lines
    assert any(line.startswith("step check test -f fixed rc=0") for line in lines), lines
    assert calls.ran == ["judge", "review-commit", "gc"]
    rc, lines = land_all(repo, [], Calls(repo))
    assert rc == 0, lines
    assert not any("test -f fixed" in line for line in lines), "a green check is owed no more"


def test_all_a_land_stopped_between_the_picks_and_the_check_still_owes_it(repo, monkeypatch):
    """Review 83ed1168.1: a red generate or shard placement returned before the owed check was written down."""
    message = boxed_message("Land-Check: touch checked.ran\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls = Calls(repo)
    with monkeypatch.context() as patch:
        patch.setattr(run, "_place_and_commit", lambda *_a, **_k: False)
        rc, lines = land_all(repo, [sha], calls, messages={sha: message})
    assert rc == 1, lines
    assert not (repo / "checked.ran").exists()
    rc, lines = land_all(repo, [], calls)
    assert rc == 0, lines
    assert (repo / "checked.ran").is_file(), lines


def test_all_an_owed_check_that_cannot_be_read_refuses(repo):
    path = run.owed_path(repo, "lease-x")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("{")
    assert run.read_owed(repo, "lease-x") == (
        None,
        "the check lease-x still owes (%s) cannot be read" % path,
    )


def test_all_a_change_of_the_shared_source_rebuilds_its_dist_before_the_check(repo, monkeypatch):
    built: list[str] = []

    def fake_build(live, _emit):
        built.append(str(live))
        return 0

    monkeypatch.setattr(run, "rebuild_shared", fake_build)
    message = boxed_message("Land-Check: true\n")
    sha = new_lease_commit(repo, {"packages/shared/src/ai/x.ts": "x\n"}, message)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 0, lines
    assert built == [str(repo)], lines
    other = lease_commit(repo, {"code.txt": "c\n"}, message)
    rc, lines = land_all(repo, [other], Calls(repo), messages={other: message})
    assert rc == 0, lines
    assert built == [str(repo)], "CONTROL: no shared source moved, so nothing is rebuilt"


def test_all_a_red_check_stops_with_the_lease_kept(repo):
    message = boxed_message("Land-Check: exit 3\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: message})
    assert rc == 1
    assert "gc" not in calls.ran
    assert "judge" not in calls.ran
    assert any(line.startswith("step check exit 3 rc=3 0s") for line in lines), lines
    assert any(line.startswith("stop: check") and "lease is kept" in line for line in lines), lines
    assert top_steps(lines) == ["picks", "generate", "check"]


def test_all_a_red_check_command_does_not_hide_the_ones_after_it(repo, tmp_path):
    """Operator rule 2026-12-22: a failure stops only what depends on it. The check returned at its first red command, so a second red and every gate behind it stayed unread until the next landing."""
    narrow, runs = fake_ci(tmp_path, [("check:new", "breaks.txt")])
    message = boxed_message(
        "Land-Check: exit 3\nLand-Check: touch later.ran\nLand-Check: exit 137\n"
    )
    sha = new_lease_commit(repo, {"breaks.txt": "x\n"}, message)
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: message}, narrow=narrow)
    assert rc == 1, lines
    assert (repo / "later.ran").is_file(), "a command after a red one still runs"
    assert len(runs()) == 2, "the gate set runs over the base and after the picks"
    assert "check: new red after the picks (1): check:new" in lines, lines
    stops = [line for line in lines if line.startswith("stop: check")]
    assert len(stops) == 1, "one report at the end names every failure together"
    for part in ("3 of 4", "`exit 3` exited 3", "`exit 137` exited 137", "`%s` exited 1" % narrow):
        assert part in stops[0], stops
    assert "lease is kept" in stops[0], stops
    assert calls.ran == [], "nothing is ticked or collected over a red"
    assert run.read_owed(repo, "lease1")[0], "the whole check stays owed"


def test_all_a_killed_check_is_an_infra_stop_not_a_red_check(repo):
    """Exit 137 (SIGKILL, the scope's memory limit or systemd-oomd) is reported as `infra: killed by ...`, never as a red check to chase (item 3f4382a0)."""
    message = boxed_message("Land-Check: exit 137\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: message})
    assert rc == 1
    assert any(line.startswith("infra: killed by SIGKILL") for line in lines), lines
    assert any(line.startswith("stop: check") and "lease is kept" in line for line in lines), lines


def test_all_an_ordinary_red_check_carries_no_infra_line(repo):
    message = boxed_message("Land-Check: exit 3\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 1
    assert not any(line.startswith("infra:") for line in lines), lines


def test_all_a_box_accept_with_a_placeholder_is_skipped_not_run(repo):
    text = "X. Accept: `./run.sh worktree land <id> --all` rc 0 and `touch ok.ran` rc 0."
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    rc, lines = land_all(
        repo, [sha], Calls(repo), messages={sha: boxed_message()}, box_text=lambda _p, _s: text
    )
    assert rc == 0, lines
    assert (repo / "ok.ran").is_file()
    assert any("placeholder" in line and "<id>" in line for line in lines), lines


# ---- the generate step ----


def registry_fixture(repo, *, gen_body=GEN_BODY, marker=False):
    """A registry with one artifact whose inputs are contract/*.txt; with `marker` the generator also drops `generator.ran`."""
    body = gen_body + ("pathlib.Path('generator.ran').write_text('x')\n" if marker else "")
    registry = {
        "schema": 1,
        "artifacts": [
            {
                "id": "contract",
                "outputs": [CONTRACT],
                "inputs": ["contract/*.txt"],
                "generator": "%s %s" % (sys.executable, GEN_SCRIPT),
            }
        ],
    }
    files = {
        ".ci/config/generated-artifacts.json": _json(registry),
        GEN_SCRIPT: body,
        "contract/input.txt": "base\n",
        "contract/other.txt": "other\n",
        CONTRACT: "{\"generated\": 'base'}\n",
    }
    for rel, text in files.items():
        _write(repo, rel, text)
    sh(repo, "add", "--", *files)
    sh(repo, "commit", "-q", "-m", "chore: registry", "--", *files)


def test_all_generate_commits_once_when_an_output_moved(repo):
    registry_fixture(repo)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"contract/input.txt": "lease\n"}, message)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 0, lines
    assert (repo / CONTRACT).read_text() == "{\"generated\": 'lease'}\n"
    log = sh(repo, "log", "-2", "--format=%s").splitlines()
    assert log[0].startswith("chore(land): regenerate contract after lease lease1"), log
    assert "cherry picked" not in sh(repo, "log", "-1", "--format=%B")
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""
    assert "PR-TASK: 1" in sh(repo, "log", "-1", "--format=%B")


def test_all_never_runs_a_generator_the_registry_calls_not_deterministic(repo):
    """2026-12-22: a lease changed pins.json, and the landing ran `pins -- bump` for two pinned tools and committed half of one bump."""
    registry_fixture(repo, marker=True)
    path = repo / ".ci" / "config" / "generated-artifacts.json"
    registry = json.loads(path.read_text(encoding="utf-8"))
    registry["artifacts"][0]["deterministic"] = False
    path.write_text(_json(registry), encoding="utf-8")
    sh(repo, "commit", "-q", "-m", "chore: a bump is no generator", "--", str(path))
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"contract/input.txt": "lease\n"}, message)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 0, lines
    assert not (repo / "generator.ran").exists()
    assert (repo / CONTRACT).read_text() == "{\"generated\": 'base'}\n"
    assert any(line.startswith("note: contract is not deterministic") for line in lines), lines
    assert run._generator_artifacts(repo, ["contract/input.txt"]) == []


def test_all_generate_commits_nothing_when_no_output_moved(repo):
    registry_fixture(repo)
    message = boxed_message("Land-Check: true\n")
    unrelated = lease_commit(repo, {"code.txt": "b\n"}, message)
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_all(repo, [unrelated], Calls(repo), messages={unrelated: message})
    assert rc == 0, lines
    assert sh(repo, "rev-list", "--count", "%s..HEAD" % head) == "1", "only the pick landed"
    assert not [line for line in lines if line.startswith("step generate contract")], lines


def test_all_generate_with_an_unmoved_output_commits_nothing(repo):
    """The generator runs and rewrites the same bytes: no commit."""
    registry_fixture(repo, gen_body="pass\n")
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"contract/input.txt": "lease\n"}, message)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 0, lines
    assert "step generate contract rc=0 0s" in lines, lines
    assert "cherry picked from commit %s" % sha in sh(repo, "log", "-1", "--format=%B")


def test_all_a_dirty_generator_input_stops_before_any_generator(repo):
    registry_fixture(repo, marker=True)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"contract/input.txt": "lease\n"}, message)
    (repo / "contract/other.txt").write_text("peer edit\n")
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: message})
    assert rc == 1
    assert not (repo / "generator.ran").exists()
    assert any(
        line.startswith("stop: generate") and "contract/other.txt" in line for line in lines
    ), lines
    assert "gc" not in calls.ran


def test_all_a_failing_generator_stops(repo):
    registry_fixture(repo, gen_body=FAIL_GEN_BODY)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"contract/input.txt": "lease\n"}, message)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 1
    assert "step generate contract rc=4 0s" in lines, lines
    assert top_steps(lines)[-1] == "generate"


# ---- refusals and the land lock ----


def test_all_writes_the_land_lock_and_removes_it_on_success(repo):
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls = Calls(repo)
    rc, _lines = land_all(repo, [sha], calls, messages={sha: message})
    assert rc == 0
    assert calls.lock_seen == [True]
    assert not run.land_lock_path(repo).exists()


def test_all_removes_the_land_lock_on_failure(repo):
    message = boxed_message("Land-Check: false\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    rc, _lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 1
    assert not run.land_lock_path(repo).exists()


def test_all_refuses_while_another_live_land_holds_the_lock(repo, monkeypatch):
    monkeypatch.setattr(run, "LAND_WAIT", 0.0)
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    holder = holder_process(30, "land")
    try:
        run.land_lock_path(repo).write_text("%d other-lease\n" % holder.pid)
        calls = Calls(repo)
        rc, lines = land_all(repo, [sha], calls, messages={sha: boxed_message()})
    finally:
        holder.kill()
        holder.wait()
    assert rc == 1
    assert any(line.startswith("refused:") and str(holder.pid) in line for line in lines), lines
    assert run.land_lock_path(repo).read_text().split()[0] == str(holder.pid), (
        "the holder's lock stays"
    )
    assert (repo / "code.txt").read_text() == "a\n"


def test_all_takes_over_a_lock_whose_pid_is_gone(repo):
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    gone = subprocess.Popen([sys.executable, "-c", "pass"])
    gone.wait()
    run.land_lock_path(repo).write_text("%d old\n" % gone.pid)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 0, lines
    assert not run.land_lock_path(repo).exists()


def test_all_refuses_with_a_pick_in_progress(repo):
    sha = lease_commit(repo, {"doc.md": "lease-intro\n" + REGION % "old"}, "feat: intro")
    live_commit(repo, {"doc.md": "head-intro\n" + REGION % "old"}, "chore: intro head")
    other = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    stopped = subprocess.run(
        ["git", "cherry-pick", sha], cwd=str(repo), capture_output=True, check=False
    )
    assert stopped.returncode
    rc, lines = land_all(repo, [other], Calls(repo), messages={other: boxed_message()})
    assert rc == 1
    assert any(line.startswith("refused:") and "in progress" in line for line in lines), lines


def test_all_refuses_a_dirty_lease(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    rc, lines = land_all(
        repo, [sha], Calls(repo), messages={sha: boxed_message()}, lease_dirty=["?? scratch.txt"]
    )
    assert rc == 1
    assert any(line.startswith("refused:") and "scratch.txt" in line for line in lines), lines
    assert (repo / "code.txt").read_text() == "a\n"


def test_all_refuses_a_staged_change(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    (repo / "doc.md").write_text("staged\n")
    sh(repo, "add", "--", "doc.md")
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: boxed_message()})
    assert rc == 1
    assert any(line.startswith("refused: staged changes") for line in lines), lines


# ---- after_picks: refused rows of other leases ----


def fake_apply_ticks(root, out, rc):
    script = root / ".claude" / "hooks" / "stop" / "worklist.py"
    script.parent.mkdir(parents=True, exist_ok=True)
    script.write_text("import sys\nprint(%r)\nsys.exit(%d)\n" % (out, rc), encoding="utf-8")


OTHER_ROW = "  REFUSED  PLAN-x.md#11111111 present (agent 999999999999): --plan-tick rc=1: refused"
MINE_ROW = "  REFUSED  PLAN-x.md#22222222 present (agent a30fdb2f0e71): --plan-tick rc=1: refused"


def test_refused_rows_of_other_leases_do_not_fail_apply_ticks(tmp_path):
    fake_apply_ticks(tmp_path, OTHER_ROW + "\napply-ticks: 1 row(s)", 1)
    lines: list[str] = []
    rc = run.after_picks(
        tmp_path, "d778", emit=lines.append, shard_check=NOOP_GATE, agent="ada00a30fdb2f0e71"
    )
    assert rc == 0, lines
    assert any(
        line.startswith("step apply-ticks rc=0 0s") and "other lease" in line for line in lines
    )
    assert OTHER_ROW in lines, "the verb's own lines are still shown"


def test_control_a_refused_row_of_this_lease_fails_apply_ticks(tmp_path):
    fake_apply_ticks(tmp_path, MINE_ROW + "\n" + OTHER_ROW, 1)
    lines: list[str] = []
    rc = run.after_picks(
        tmp_path, "d778", emit=lines.append, shard_check=NOOP_GATE, agent="ada00a30fdb2f0e71"
    )
    assert rc == 1
    assert any(line.startswith("step apply-ticks rc=1 0s") for line in lines), lines


def test_apply_ticks_failing_without_a_refused_row_still_fails(tmp_path):
    fake_apply_ticks(tmp_path, "bad prefix", 2)
    lines: list[str] = []
    rc = run.after_picks(
        tmp_path, "d778", emit=lines.append, shard_check=NOOP_GATE, agent="ada00a30fdb2f0e71"
    )
    assert rc == 1


# ---- review findings a59c4610.1 .2 and d1b606f5.1 .2 ----


def test_a_submodule_pick_regenerates_in_the_submodule(repo, account, monkeypatch):
    """a59c4610.1: the generator of a pick conflicted in a submodule runs in that submodule, never in the console root."""
    sh(account, "switch", "-q", "-c", "lease-schema", "live")
    _write(account, "src/db/schema.ts", "export const users = 2;\n")
    sh(account, "commit", "-q", "-m", "feat: schema lease", "--", "src/db/schema.ts")
    sha = sh(account, "rev-parse", "HEAD")
    sh(account, "switch", "-q", "live")
    _write(account, "src/db/schema.ts", "export const users = 3;\n")
    sh(account, "commit", "-q", "-m", "chore: schema head", "--", "src/db/schema.ts")
    picked = subprocess.run(
        ["git", "cherry-pick", "-x", sha], cwd=str(account), capture_output=True, check=False
    )
    assert picked.returncode != 0
    marker = (
        sys.executable,
        "-c",
        "import pathlib;pathlib.Path('regenerated.marker').write_text('x')",
    )
    ctx = run.Context(repo, gen_cmd=marker)
    monkeypatch.setattr(
        run,
        "_classify",
        lambda *_args: (
            [("src/db/schema.ts", b"export const users = 3;\n", "doc-regions", "resolver")],
            [],
        ),
    )
    lines: list[str] = []
    got = run.resolve_pick(account, ACCOUNT, run.Runner(lines.append), ctx, lines.append)
    assert got == ["src/db/schema.ts"], lines
    assert (account / "regenerated.marker").exists(), "the generator ran in the submodule"
    assert not (repo / "regenerated.marker").exists(), "and not in the console root"


def test_stages_raises_when_git_cannot_list_them(tmp_path):
    """a59c4610.2: a failed `git ls-files -u` is an error, not three absent stages."""
    with pytest.raises(run.StageReadError):
        run._stages(tmp_path, "x")


def test_control_stages_of_a_clean_path_are_all_absent(repo):
    assert run._stages(repo, "code.txt") == (None, None, None)


def test_a_failed_blob_read_stops_the_pick_instead_of_reading_an_absent_stage(repo, monkeypatch):
    """a59c4610.2: a failed `git cat-file` leaves the conflict unsettled and the pick in progress."""
    sha = lease_commit(repo, {"code.txt": "lease\n"}, "feat: code")
    live_commit(repo, {"code.txt": "head\n"}, "chore: code head")
    real = subprocess.run

    def flaky(argv, *a, **k):
        if list(argv)[:3] == ["git", "cat-file", "blob"]:
            return subprocess.CompletedProcess(argv, 128, b"", b"fatal: bad object")
        return real(argv, *a, **k)

    monkeypatch.setattr(run.subprocess, "run", flaky)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 1
    assert any("could not be read" in line for line in lines), lines
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()


def test_apply_ticks_failing_with_its_own_code_after_other_rows_still_fails(tmp_path):
    """d1b606f5.1: rc 2 is never the verb's refusal exit, so refused rows of other leases do not mask it."""
    fake_apply_ticks(tmp_path, OTHER_ROW, 2)
    lines: list[str] = []
    rc = run.after_picks(
        tmp_path, "d778", emit=lines.append, shard_check=NOOP_GATE, agent="ada00a30fdb2f0e71"
    )
    assert rc == 1, lines
    assert any(line.startswith("step apply-ticks rc=2 0s") for line in lines), lines


def test_apply_ticks_without_its_summary_line_still_fails(tmp_path):
    """d1b606f5.1: rc 1 with a refused row but no closing summary is a crash, not a refusal."""
    fake_apply_ticks(tmp_path, OTHER_ROW, 1)
    lines: list[str] = []
    rc = run.after_picks(
        tmp_path, "d778", emit=lines.append, shard_check=NOOP_GATE, agent="ada00a30fdb2f0e71"
    )
    assert rc == 1, lines


def test_a_land_check_with_a_placeholder_is_named_and_skipped():
    """d1b606f5.2: a `Land-Check: <cmd>` trailer is skipped like an Accept command with a placeholder."""
    lines: list[str] = []
    found = run.check_commands(
        ["feat: x\n\nLand-Check: ls <id>\nLand-Check: true\n"], lambda *_a: None, lines.append
    )
    assert found == ["true"]
    assert any("placeholder" in line and "ls <id>" in line for line in lines), lines


def test_a_land_check_with_a_quoted_tag_is_run_not_skipped():
    """3a60a838.1: a tag inside quotes is a literal, so `grep -q "<div>" index.html` is a real check and is kept."""
    lines: list[str] = []
    found = run.check_commands(
        [
            "feat: x\n\nLand-Check: grep -q \"<div>\" index.html\nLand-Check: grep -q '<b-1>' a.html\n"
        ],
        lambda *_a: None,
        lines.append,
    )
    assert found == ['grep -q "<div>" index.html', "grep -q '<b-1>' a.html"]
    assert not any("placeholder" in line for line in lines), lines


def test_control_an_unquoted_tag_beside_a_quoted_one_is_still_a_placeholder():
    lines: list[str] = []
    found = run.check_commands(
        ['feat: x\n\nLand-Check: grep "<div>" <file>\n'], lambda *_a: None, lines.append
    )
    assert found == []
    assert any("placeholder" in line and "<file>" in line for line in lines), lines


def test_a_placeholder_of_several_words_is_named_and_skipped():
    """A box Accept of `npx vitest run <the canary tests>` reached bash in a batch landing (2026-12-06) and failed with a syntax error."""
    lines: list[str] = []
    found = run.check_commands(
        ["feat: x\n\nLand-Check: npx vitest run <the canary tests>\nLand-Check: true\n"],
        lambda *_a: None,
        lines.append,
    )
    assert found == ["true"]
    assert any("placeholder" in line and "<the canary tests>" in line for line in lines), lines


def test_control_a_redirect_pair_is_no_placeholder():
    assert not run.has_placeholder("sort <in >out")
    assert not run.has_placeholder("cmd <in 2>&1")
    assert run.has_placeholder("ls <id>")


def test_a_placeholder_followed_by_an_ampersand_is_still_a_placeholder():
    """545714ae.1: only the `N>&M` descriptor duplication is exempt, not every tag followed by `&`."""
    assert run.has_placeholder("cmd <id>&& next")
    assert run.has_placeholder("cmd <id>& next")
    assert not run.has_placeholder("cmd <in 2>&1")


# ---- `land --batch` (finding #401d5201): one generate and one gate run for many leases ----

NONE_BOX = "feat: x\n\nPR-TASK: 1\nPlan-Box: none -- fixture commit that serves no plan box\n"
NARROW_FAKE = """\
import json, pathlib, sys
args = sys.argv[1:]
paths = args[args.index('--paths') + 1:] if '--paths' in args else None
with pathlib.Path(%r).open('a') as handle:
    handle.write(json.dumps(paths) + '\\n')
sys.exit(1 if set(paths or ()) & set(%r) else 0)
"""
FULL = ["judge", "review-commit", "gc"]


def fake_narrow(tmp_path, red=()):
    """A stand-in for `npm run ci -- --narrow`: logs the `--paths` it was given (None without the flag) and exits 1 when one of them is in `red`. Returns (command, a reader of the logged runs)."""
    log = tmp_path / "narrow.log"
    script = tmp_path / "narrow_fake.py"
    script.write_text(NARROW_FAKE % (str(log), list(red)))

    def runs():
        if not log.exists():
            return []
        return [json.loads(line) for line in log.read_text().splitlines()]

    return "%s %s" % (sys.executable, script), runs


GATES_FAKE = r"""
import json, os, pathlib, signal, subprocess, sys

cfg = json.loads(pathlib.Path(__file__).with_suffix(".json").read_text())
args = sys.argv[1:]


def log(row):
    with open(cfg["log"], "a") as handle:
        handle.write(json.dumps(row) + "\n")


def under(path, prefix):
    return prefix == "*" or path == prefix or path.startswith(prefix.rstrip("/") + "/")


def selected(paths):
    ids = [g for g, prefixes, _c in cfg["rules"] if any(under(p, x) for p in paths for x in prefixes)]
    return ids + (["g:" + p for p in paths] if cfg["per_path"] else [])


def red(gate):
    for name, _prefixes, cond in cfg["rules"]:
        if name == gate:
            if isinstance(cond, bool):
                return cond
            if isinstance(cond, list):
                return os.path.exists(cond[0]) and cond[1] in open(cond[0]).read()
            return os.path.exists(cond)
    return gate[2:] in cfg["red"] and os.path.exists(gate[2:])


if "--print" in args:
    paths = args[args.index("--paths") + 1 :]
    log({"mode": "select", "paths": paths, "lock": bool(cfg["lock"]) and os.path.exists(cfg["lock"])})
    if cfg["select_rc"]:
        sys.exit(cfg["select_rc"])
    print("ci-runner: --narrow --touched human line", file=sys.stderr)
    print(json.dumps({"mode": "touched", "ids": selected(paths)}))
    sys.exit(0)
ids = args[args.index("--only") + 1].split(",")
report = args[args.index("--report-file") + 1] if cfg["report"] else None
log({"mode": "run", "ids": ids, "lock": os.path.exists(cfg["lock"]), "json": "--json" in args})


def row(doc, mode="a"):
    if report:
        with open(report, mode) as handle:
            handle.write(json.dumps(doc) + "\n")


row({"t": "run", "v": 1, "planned": ids}, "w")
kills = pathlib.Path(cfg["log"] + ".kills")
killed = int(kills.read_text()) if kills.exists() else 0
hooked = pathlib.Path(cfg["log"] + ".hook")
gates = []
for n, gate in enumerate(ids):
    if cfg["kill_when"] and os.path.exists(cfg["kill_when"]) and killed < cfg["kills"] and n == 1:
        kills.write_text(str(killed + 1))
        os.kill(os.getpid(), signal.SIGKILL)
    status = "fail" if red(gate) else "ok"
    gates.append({"id": gate, "status": status})
    keys = ["key:" + gate] if status == "fail" else None
    row({"t": "gate", "id": gate, "gate": True, "status": status, "ms": 1, "findings": keys})
if cfg["hook"] and os.path.exists(cfg["hook_when"]) and not hooked.exists():
    hooked.write_text("x")
    subprocess.run(cfg["hook"], shell=True, check=True)
code = cfg["red_rc"] if any(g["status"] == "fail" for g in gates) else 0
row({"t": "end", "exitCode": code, "wallMs": 1})
print("> rediacc@0.0.0-dev ci")
print(json.dumps({"exitCode": code, "gates": gates}, indent=2))
sys.exit(code)
"""


def fake_gates(tmp_path, *, red=(), rules=(), per_path=True, name="gates", **options):
    """A stand-in for the runner's two batch commands. The select form prints the touched set of its `--paths`: `g:<path>` per path (`per_path`), and each `(gate, [path prefixes or "*"], cond)` rule a path falls under. The run form (`--only <ids> --json --report-file <abs>`) settles the gates in order into the report file: `g:<path>` is red while `<path>` is in `red` and exists in the tree, a rule gate while its `cond` holds (True, a file that exists, or `[file, text]` for a file holding the text).

    Options: `lock` (a path whose existence each run logs), `report` (False writes no report file), `kill_when` and `kills` (while that file exists, the first `kills` runs SIGKILL themselves after one settled gate), `hook` and `hook_when` (a shell command run once, at the end of the first run that sees the file), `select_rc`, `red_rc`. Returns `(GateCommands, runs)`: `runs()` is the sorted ids of each run, `runs.rows()` every logged call."""
    log = tmp_path / ("%s.log" % name)
    script = tmp_path / ("%s_fake.py" % name)
    script.write_text(GATES_FAKE)
    cfg = {
        "log": str(log),
        "red": list(red),
        "rules": [list(rule) for rule in rules],
        "per_path": per_path,
        "lock": "",
        "report": True,
        "kill_when": "",
        "kills": 0,
        "hook": "",
        "hook_when": "",
        "select_rc": 0,
        "red_rc": 1,
    }
    assert set(options) <= set(cfg), options
    cfg.update(options)
    script.with_suffix(".json").write_text(json.dumps(cfg))

    def rows():
        if not log.exists():
            return []
        return [json.loads(line) for line in log.read_text().splitlines()]

    def runs():
        return [sorted(row["ids"]) for row in rows() if row["mode"] == "run"]

    cast("Any", runs).rows = rows
    command = "%s %s" % (sys.executable, script)
    return run.GateCommands(
        "%s --narrow --touched --print --json" % command, command, "", "", ""
    ), runs


def gate_ids(*paths):
    return sorted("g:%s" % p for p in paths)


def marker_of(repo):
    return json.loads(run.marker_path(repo).read_text())


def plant_marker(repo, *, sha=None, known=None, open_delta=None):
    doc = {
        "sha": sh(repo, "rev-parse", "HEAD") if sha is None else sha,
        "known": known or {},
        "open_delta": open_delta or {},
    }
    run.marker_path(repo).write_text(json.dumps(doc))
    return doc


NEUTRAL: dict = {}


@pytest.fixture(autouse=True)
def _neutral_gates(tmp_path_factory):
    """The gates a batch test that names none runs against: every path selects its own green gate."""
    NEUTRAL["gates"] = fake_gates(tmp_path_factory.mktemp("neutral-gates"))[0]


def new_lease_commit(root, files, message):
    """`lease_commit` for files that may be new: each is added before the commit."""
    sh(root, "switch", "-q", "-c", "lease-%d" % len(sh(root, "branch").splitlines()), "live")
    for name, text in files.items():
        _write(root, name, text)
    sh(root, "add", "--", *files)
    sh(root, "commit", "-q", "-m", message, "--", *files)
    sha = sh(root, "rev-parse", "HEAD")
    sh(root, "switch", "-q", "live")
    return sha


def batch_lease(repo, lease_id, files, message=NONE_BOX, *, dirty=()):
    """One lease of a batch: a side-branch commit in the fixture repo, its plan and its recording steps."""
    sha = new_lease_commit(repo, files, message)
    calls = Calls(repo)
    plan = run.LandPlan(repo, lease_id, [], [sha], {sha: message})
    item = run.BatchLease(plan, calls.steps(), "agent-%s" % lease_id, tuple(dirty))
    return item, calls, sha


def land_batch(leases, **kw):
    lines: list[str] = []
    kw.setdefault("shard_check", NOOP_GATE)
    kw.setdefault("after", lambda _live, _me, **_kw: 0)
    kw.setdefault("gates", NEUTRAL["gates"])
    rc = run.land_batch(leases, "d778", emit=lines.append, **kw)
    return rc, lines


# ---- finding #5517de22: the batch tail survives a lease collected while the batch ran ----
#
# The eleventh batch (2026-12-04) landed leases 445, 447 and 448; the Stop hook's detached sweeper ran the store gc during the batch's nine-minute check with the land lock released, collected 447 (landed and clean), and the tail's ticks of 447 raised "no lease record d778be9d-447", which refused the whole batch, so 447 and 448 lost review-commit, gc and close-items.


def _held_by_a_process(tree):
    """True while some process on this machine works inside `tree`, the fact gc's rule 2 keeps a tree by."""
    real = os.path.realpath(str(tree))
    for pid in os.listdir("/proc"):
        if not pid.isdigit():
            continue
        try:
            cwd = os.readlink(os.path.join("/proc", pid, "cwd"))
        except OSError:
            continue
        if cwd == real or cwd.startswith(real + os.sep):
            return True
    return False


def _collected_ticks(calls, lease_id):
    """A ticks step that meets the lease record gone, as `worktree_lease.landed_boxes` does."""

    def judge(_accepts):
        calls.ran.append("judge")
        raise lease.LeaseRefusedError("no lease record %s" % lease_id)

    return judge


def test_batch_tail_a_lease_collected_mid_batch_is_a_note_and_the_others_finish(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    item, calls, _sha = made[1]
    gone = item._replace(steps=item.steps._replace(judge=_collected_ticks(calls, "l2")))
    rc, lines = land_batch([made[0][0], gone, made[2][0]], gates=gates)
    assert rc == 1, lines
    assert made[0][1].ran == FULL, lines
    assert made[2][1].ran == FULL, lines
    assert calls.ran == ["judge"], "nothing more runs for a lease whose record is gone"
    notes = [line for line in lines if line.startswith("note: lease l2:")]
    assert len(notes) == 1, lines
    assert "record is gone" in notes[0], lines
    assert not any(line.startswith("refused") for line in lines), lines
    summary = [line for line in lines if line.startswith("batch: ")]
    assert len(summary) == 1, lines
    assert "2 ticked" in summary[0], lines
    assert "(l2)" in summary[0], lines


def test_batch_tail_a_lease_collected_mid_batch_keeps_its_holds_and_the_others_release_theirs(
    repo, tmp_path
):
    """The holds step names only the leases whose tail ran to the end: a lease whose record a gc removed at its own gc step is left out, and its note says its holds are skipped."""
    gates, _runs = fake_gates(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    item, calls, _sha = made[1]

    def collected_gc():
        calls.ran.append("gc")
        raise lease.LeaseRefusedError("no lease record l2")

    gone = item._replace(steps=item.steps._replace(gc=collected_gc))
    seen: list = []

    def holds(landed, _emit):
        seen.append([name for name, _m in landed])
        return 0

    rc, lines = land_batch([made[0][0], gone, made[2][0]], gates=gates, holds=holds)
    assert rc == 1, lines
    assert seen == [["l1", "l3"]], seen
    note = next(line for line in lines if line.startswith("note: lease l2:"))
    assert "close-items and holds are skipped" in note, note


def test_control_batch_tail_a_lease_error_with_its_record_present_still_stops(repo, tmp_path):
    """Only a GONE record is a note: a step failing while the record is still there is a real error and is raised as before."""
    gates, _runs = fake_gates(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    record = run.land_lock_path(repo).with_name(run.SUPERSEDED_REL.parts[0]) / "l2.json"
    record.parent.mkdir(parents=True, exist_ok=True)
    record.write_text("{}\n")
    item, calls, _sha = made[1]
    broken = item._replace(steps=item.steps._replace(judge=_collected_ticks(calls, "l2")))
    with pytest.raises(lease.LeaseRefusedError):
        land_batch([made[0][0], broken], gates=gates)


def test_control_batch_tail_with_nothing_collected_names_no_collected_lease(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 0, lines
    assert all(m[1].ran == FULL for m in made), lines
    assert not any("record is gone" in line for line in lines), lines


def test_batch_holds_every_lease_tree_from_collection_until_its_own_gc(repo, tmp_path):
    """gc's rule 2 keeps a tree a process works inside: the batch keeps one in each lease tree from before its check until that lease's own gc step, and none after it."""
    trees = {n: repo / run.LEASE_HOLDER / n for n in ("l1", "l2")}
    for tree in trees.values():
        tree.mkdir(parents=True)
    probe = tmp_path / "probe.py"
    probe.write_text(
        "import os, sys\n"
        "real = os.path.realpath(sys.argv[1])\n"
        "def cwd(p):\n"
        "    try:\n"
        "        return os.readlink('/proc/%s/cwd' % p)\n"
        "    except OSError:\n"
        "        return ''\n"
        "sys.exit(0 if any(cwd(p) == real for p in os.listdir('/proc') if p.isdigit()) else 1)\n"
    )
    seen: dict[str, list] = {"judge": [], "gc": []}
    made = []
    for name, tree in trees.items():
        message = NONE_BOX + "Land-Check: %s %s %s\n" % (sys.executable, probe, tree)
        item, calls, _sha = batch_lease(repo, name, {"%s.txt" % name: "x\n"}, message)

        def judge(_accepts, calls=calls):
            calls.ran.append("judge")
            seen["judge"].append({n: _held_by_a_process(t) for n, t in trees.items()})
            return [], 0

        def gc(calls=calls, name=name):
            calls.ran.append("gc")
            seen["gc"].append((name, {n: _held_by_a_process(t) for n, t in trees.items()}))
            return 0, ["DELETE %s" % name]

        made.append(item._replace(steps=item.steps._replace(judge=judge, gc=gc)))
    rc, lines = land_batch(made)
    assert rc == 0, "the check of each lease saw its tree held: %s" % lines
    assert seen["judge"] == [{"l1": True, "l2": True}] * 2, seen
    assert seen["gc"] == [("l1", {"l1": False, "l2": True}), ("l2", {"l1": False, "l2": False})], (
        seen
    )
    assert not any(_held_by_a_process(t) for t in trees.values()), "no holder outlives the batch"


def test_batch_lease_holder_is_the_tree_gc_judges():
    assert run.LEASE_HOLDER == worktree_spike.HOLDER


def test_batch_green_runs_one_gate_run_over_the_union_and_ticks_every_lease(repo, tmp_path):
    gates, runs = fake_gates(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 0, lines
    union = gate_ids("f1.txt", "f2.txt", "f3.txt")
    assert runs() == [union, union], "with no marker yet: one base run, then ONE run of the union"
    for _item, calls, _sha in made:
        assert calls.ran == FULL, lines
    ticks = [line for line in lines if line.startswith("step judge ") and " rc=" in line]
    assert ticks == ["step judge l1 rc=0 0s", "step judge l2 rc=0 0s", "step judge l3 rc=0 0s"], (
        lines
    )
    summary = [line for line in lines if line.startswith("batch: ")]
    assert summary, lines
    assert "3 lease(s)" in summary[-1], summary
    assert "3 ticked" in summary[-1], summary
    assert "1 base run(s) and 1 gate run(s) for 3 lease(s)" in summary[-1], summary
    assert not run.land_lock_path(repo).exists()


def test_batch_a_new_red_names_its_lease_without_a_bisect_and_the_other_two_tick(repo, tmp_path):
    """Planted control (1): lease two's path turns its gate red; the lease is named by the gate its paths select, with no further run, and the other two tick."""
    gates, runs = fake_gates(tmp_path, red=["f2.txt"])
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    assert made[0][1].ran == FULL, lines
    assert made[1][1].ran == [], "the red lease is neither ticked, reviewed nor collected"
    assert made[2][1].ran == FULL, lines
    judged = [line for line in lines if line.startswith("step judge ") and " rc=" in line]
    assert judged == ["step judge l1 rc=0 0s", "step judge l3 rc=0 0s"], (
        "the judge is withheld for the red lease: %s" % lines
    )
    assert not made[1][1].accepts_seen, "the red lease's judge is never handed accepts"
    reds = [line for line in lines if line.startswith("red: lease ")]
    assert len(reds) == 1, lines
    assert reds[0].startswith("red: lease l2: new red: g:f2.txt"), reds
    union = gate_ids("f1.txt", "f2.txt", "f3.txt")
    assert runs() == [union, union], "the base and ONE run: no probe, no bisect"
    assert (repo / "f2.txt").is_file(), "the red lease's picks stay landed"


def test_batch_a_red_accept_command_is_named_and_the_others_tick(repo, tmp_path):
    gates, runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"}, NONE_BOX + "Land-Check: exit 3\n")
    three = batch_lease(repo, "l3", {"f3.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0], three[0]], gates=gates)
    assert rc == 1, lines
    assert (one[1].ran, two[1].ran, three[1].ran) == (FULL, [], FULL), lines
    assert "step check l2 exit 3 rc=3 0s" in lines, lines
    assert any(line.startswith("red: lease l2: accept red") for line in lines), lines
    assert runs() == [gate_ids("f1.txt", "f2.txt", "f3.txt")] * 2, (
        "a lease with its own Accept is still judged by the one gate run over every lease's paths"
    )


def _picking_anything(root):
    return (root / ".git" / "CHERRY_PICK_HEAD").exists() or (root / ".git" / "sequencer").exists()


def test_batch_defers_the_conflicting_lease_and_lands_the_rest(repo, tmp_path):
    """Lease two conflicts with lease one: its pick is aborted, it is named deferred with its paths and the refresh command, and leases one and three are landed, checked, ticked and collected."""
    gates, runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"code.txt": "one\n"})
    two = batch_lease(repo, "l2", {"code.txt": "two\n"})
    three = batch_lease(repo, "l3", {"f3.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0], three[0]], gates=gates)
    assert rc == 1, lines
    assert not _picking_anything(repo), "no pick is left open in the main checkout"
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""
    assert (repo / "code.txt").read_text() == "one\n"
    assert (repo / "f3.txt").is_file(), "the lease after the deferred one still lands"
    log = sh(repo, "log", "--format=%B")
    assert "cherry picked from commit %s" % one[2] in log
    assert "cherry picked from commit %s" % three[2] in log
    assert "cherry picked from commit %s" % two[2] not in log
    assert "step picks l1 rc=0 0s" in lines, lines
    assert "step picks l2 rc=1 0s" in lines, lines
    assert "step picks l3 rc=0 0s" in lines, lines
    assert (one[1].ran, two[1].ran, three[1].ran) == (FULL, [], FULL), lines
    deferred = [line for line in lines if line.startswith("deferred: ")]
    assert len(deferred) == 1, lines
    assert deferred[0].startswith("deferred: lease l2: code.txt"), deferred
    assert "./run.sh worktree refresh l2 --resolve" in deferred[0], deferred
    assert runs() == [gate_ids("code.txt", "f3.txt")] * 2, (
        "the base run, then ONE run over what landed"
    )
    summary = [line for line in lines if line.startswith("batch: ")]
    assert summary, lines
    assert "2 lease(s) landed, 1 deferred (l2)" in summary[-1], summary
    assert "2 ticked" in summary[-1], summary
    assert not any(line.startswith("stop: lease") for line in lines), lines
    assert not run.land_lock_path(repo).exists()


def test_batch_stop_line_says_the_picks_are_taken_back_not_left_in_progress(repo, tmp_path):
    """Defect met in queue entry 313: the batch printed `the cherry-pick is left in progress` for a pick it had already taken back."""
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"code.txt": "one\n"})
    two = batch_lease(repo, "l2", {"code.txt": "two\n"})
    _rc, lines = land_batch([one[0], two[0]], gates=gates)
    stops = [line for line in lines if line.startswith("stop: conflict in")]
    assert stops == [
        "stop: conflict in code.txt; the batch takes the lease's picks back and defers it for a hand resolution"
    ], lines
    assert not any("left in progress" in line for line in lines), lines
    assert not _picking_anything(repo)


def test_a_single_land_stop_line_keeps_its_wording_and_batch_says_it_takes_the_picks_back(repo):
    done = types.SimpleNamespace(stderr="", stdout="", returncode=1)
    assert "did not run" in run._failed_pick_stop(repo, done, "abc123")
    assert run._failed_pick_stop(repo, done, "abc123", batch=True).endswith(run.BATCH_LEFT)


def test_batch_control_no_conflict_names_no_deferred_lease(repo):
    """Control: a batch with no conflict prints no `deferred:` line, no rollback step and a zero deferred count."""
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made])
    assert rc == 0, lines
    quiet = ("deferred:", "step rollback", "step abort-pick")
    assert not any(line.startswith(quiet) for line in lines), lines
    assert "2 lease(s) landed, 0 deferred," in [x for x in lines if x.startswith("batch: ")][-1]


def test_batch_every_lease_deferred_checks_and_ticks_nothing(repo, tmp_path):
    """The one lease of the batch conflicts with the live branch: nothing landed, so no generate, check or tick runs and the summary says so."""
    gates, runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"code.txt": "one\n"})
    live_commit(repo, {"code.txt": "live\n"}, "feat: live")
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 1, lines
    assert sh(repo, "rev-parse", "HEAD") == head
    assert not _picking_anything(repo)
    assert one[1].ran == [], lines
    assert len(runs()) == 1, "only the base run"
    assert not any(line.startswith(("step generate", "step check")) for line in lines), lines
    assert "batch: 0 lease(s) landed, 1 deferred (l1)" in lines[-1], lines


def two_commit_lease(repo, lease_id, first, second):
    """A lease of two console commits on one side branch, oldest first: `first` then `second`, each `{name: text}`."""
    sh(repo, "switch", "-q", "-c", "lease-two-%s" % lease_id, "live")
    shas = []
    for files in (first, second):
        for name, text in files.items():
            _write(repo, name, text)
        sh(repo, "add", "--", *files)
        sh(repo, "commit", "-q", "-m", NONE_BOX, "--", *files)
        shas.append(sh(repo, "rev-parse", "HEAD"))
    sh(repo, "switch", "-q", "live")
    calls = Calls(repo)
    plan = run.LandPlan(repo, lease_id, [], shas, dict.fromkeys(shas, NONE_BOX))
    return run.BatchLease(plan, calls.steps(), "agent-%s" % lease_id, ()), calls, shas


def test_batch_a_deferred_lease_loses_the_picks_it_already_landed(repo):
    """The deferred lease's first commit landed before its second conflicted: `reset --keep` takes it back, so no half of a lease stays on the live branch."""
    one = batch_lease(repo, "l1", {"code.txt": "one\n"})
    two = two_commit_lease(repo, "l2", {"g.txt": "g\n"}, {"code.txt": "two\n"})
    rc, lines = land_batch([one[0], two[0]])
    assert rc == 1, lines
    assert not (repo / "g.txt").exists(), "the first pick of the deferred lease is rolled back"
    assert "cherry picked from commit %s" % two[2][0] not in sh(repo, "log", "--format=%B")
    assert "cherry picked from commit %s" % one[2] in sh(repo, "log", "-1", "--format=%B")
    assert any(line.startswith("step rollback l2 . rc=0 0s") for line in lines), lines
    assert one[1].ran == FULL, lines
    assert two[1].ran == [], lines


def test_batch_reset_keep_is_refused_when_a_foreign_commit_sits_in_the_range(repo, monkeypatch):
    """A commit that is no pick of the lease lands between its picks (another session committing in the checkout): the pick is still aborted, the reset is refused by name, the foreign commit stays and the batch stops."""
    one = batch_lease(repo, "l1", {"code.txt": "one\n"})
    two = two_commit_lease(repo, "l2", {"g.txt": "g\n"}, {"code.txt": "two\n"})
    three = batch_lease(repo, "l3", {"f3.txt": "x\n"})
    real = run._land_console

    def land_console(plan, runner, ctx, sha):
        done = real(plan, runner, ctx, sha)
        if sha == two[2][0]:
            _write(repo, "foreign.txt", "theirs\n")
            sh(repo, "add", "--", "foreign.txt")
            sh(repo, "commit", "-q", "-m", "feat: a peer's commit", "--", "foreign.txt")
        return done

    monkeypatch.setattr(run, "_land_console", land_console)
    rc, lines = land_batch([one[0], two[0], three[0]])
    assert rc == 1, lines
    assert not _picking_anything(repo), "the pick is aborted even when the reset is refused"
    assert sh(repo, "log", "-1", "--format=%s") == "feat: a peer's commit"
    foreign = sh(repo, "rev-parse", "HEAD")
    assert (repo / "foreign.txt").is_file()
    assert (repo / "g.txt").is_file()
    refused = [line for line in lines if line.startswith("step rollback l2 . rc=1 0s")]
    assert refused, lines
    assert foreign[:12] in refused[0], lines
    assert not any(line.startswith("deferred:") for line in lines), lines
    assert not any(line.startswith("step picks l3") for line in lines), lines
    assert not (repo / "f3.txt").exists()
    assert (one[1].ran, two[1].ran, three[1].ran) == ([], [], []), lines
    stops = [line for line in lines if line.startswith("stop: lease")]
    assert any("l2" in line and "not rolled back" in line for line in stops), lines
    assert any("l1" in line and "not checked" in line for line in stops), lines
    assert not run.land_lock_path(repo).exists()


def test_batch_a_rolled_back_lease_leaves_no_superseded_row(repo):
    """The first pick of l2 is empty (l1 landed the change) and is recorded as superseded by l1's commit; the second conflicts and the lease is rolled back, so the row would name a commit the branch no longer holds. No row of l2 stays."""
    one = batch_lease(repo, "l1", {"code.txt": "one\n", "g.txt": "other\n"})
    two = two_commit_lease(repo, "l2", {"code.txt": "one\n"}, {"g.txt": "g\n"})
    rc, lines = land_batch([one[0], two[0]])
    assert rc == 1, lines
    assert any(line.startswith("deferred: lease l2") for line in lines), lines
    assert [r for r in ledger_rows(repo) if r["lease"] == "l2"] == [], ledger_rows(repo)


def after_pick(monkeypatch, sha, act):
    """Run `act()` right after the console pick of `sha` returns: what another session does in the checkout between two picks."""
    real = run._land_console

    def land_console(plan, runner, ctx, picked):
        done = real(plan, runner, ctx, picked)
        if picked == sha:
            act()
        return done

    monkeypatch.setattr(run, "_land_console", land_console)


def test_batch_a_reset_git_refuses_is_named_and_stops_the_batch(repo, monkeypatch):
    """An uncommitted edit sits on a file the lease's first pick added: `reset --keep` refuses to overwrite it, the step carries git's reason, the edit survives and the batch stops with no pick open."""
    two = two_commit_lease(repo, "l2", {"g.txt": "g\n"}, {"code.txt": "two\n"})
    three = batch_lease(repo, "l3", {"f3.txt": "x\n"})
    live_commit(repo, {"code.txt": "live\n"}, "feat: live")
    after_pick(monkeypatch, two[2][0], lambda: _write(repo, "g.txt", "a peer's edit\n"))
    rc, lines = land_batch([two[0], three[0]])
    assert rc == 1, lines
    assert not _picking_anything(repo)
    assert (repo / "g.txt").read_text() == "a peer's edit\n"
    refused = [line for line in lines if line.startswith("step rollback l2 . rc=")]
    assert len(refused) == 1, lines
    assert not refused[0].startswith("step rollback l2 . rc=0 0s"), refused
    assert "g.txt" in refused[0], refused
    assert not any(line.startswith(("deferred:", "step picks l3")) for line in lines), lines
    assert any(line.startswith("stop: lease l2") for line in lines), lines


def test_batch_a_staged_change_left_behind_refuses_the_rollback(repo, monkeypatch):
    """A change staged in the checkout between the lease's picks is not the lease's to drop: the rollback is refused by name and the staged file stays staged."""
    two = two_commit_lease(repo, "l2", {"g.txt": "g\n"}, {"code.txt": "two\n"})
    live_commit(repo, {"code.txt": "live\n"}, "feat: live")

    def stage():
        _write(repo, "staged.txt", "staged\n")
        sh(repo, "add", "--", "staged.txt")

    after_pick(monkeypatch, two[2][0], stage)
    rc, lines = land_batch([two[0]])
    assert rc == 1, lines
    assert not _picking_anything(repo)
    assert "A  staged.txt" in sh(repo, "status", "--porcelain")
    assert (repo / "g.txt").is_file(), "nothing is reset once the rollback is refused"
    refused = [line for line in lines if line.startswith("step rollback l2 . rc=1 0s")]
    assert refused, lines
    assert "staged change" in refused[0], refused
    assert not any(line.startswith("deferred:") for line in lines), lines


def test_batch_a_lease_that_stops_with_no_conflicted_path_is_deferred_without_the_refresh_advice(
    repo,
):
    """A pick that fails with no conflict (its commit is not in the store) leaves nothing to roll back: the lease is deferred, its line names no path and offers no refresh, and the next lease lands."""
    gone = "1" * 40
    calls = Calls(repo)
    bad = run.BatchLease(run.LandPlan(repo, "l1", [], [gone], {gone: NONE_BOX}), calls.steps())
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([bad, two[0]])
    assert rc == 1, lines
    deferred = [line for line in lines if line.startswith("deferred: ")]
    assert len(deferred) == 1, lines
    assert deferred[0].startswith("deferred: lease l1: no conflicted path"), deferred
    assert "refresh" not in deferred[0], deferred
    assert not any(line.startswith(("step rollback", "step abort-pick")) for line in lines), lines
    assert (calls.ran, two[1].ran) == ([], FULL), lines


def test_batch_a_failed_review_mark_after_the_picks_is_not_rolled_back(repo):
    """Every pick of the lease landed and its review mark failed: the commits are not a stopped pick, so nothing is reset, the batch stops and the line says the picks landed."""
    script = repo / ".claude" / "hooks" / "stop" / "worklist.py"
    script.parent.mkdir(parents=True)
    script.write_text("import sys\nsys.exit(3)\n", encoding="utf-8")
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"}, NONE_BOX + "Fixes-Review: abc12345.1\n")
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]])
    assert rc == 1, lines
    assert (repo / "f1.txt").is_file(), "the landed picks stay"
    assert not any(line.startswith(("step rollback", "deferred:")) for line in lines), lines
    stops = [line for line in lines if line.startswith("stop: lease l1")]
    assert stops, lines
    assert "landed every pick" in stops[0], stops
    assert not any(line.startswith("step picks l2") for line in lines), lines


def test_a_resolve_that_takes_heads_side_everywhere_is_skipped_as_empty(repo):
    """The lease only edited a generated region and the regenerate writes what HEAD already holds: the resolved pick has nothing to commit, so it is skipped instead of failing its continue."""
    sha = lease_commit(repo, {"doc.md": "intro\n" + REGION % "lease"}, "docs: lease")
    live_commit(repo, {"doc.md": "intro\n" + REGION % REGEN}, "docs: live")
    head = sh(repo, "rev-parse", "HEAD")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 0, lines
    assert sh(repo, "rev-parse", "HEAD") == head
    assert not _picking_anything(repo)
    assert any(line.startswith("step skip-empty . %s rc=0 0s" % sha[:12]) for line in lines), lines
    assert not any(line.startswith("step continue") for line in lines), lines


def test_foreign_reads_a_gitlink_commit_of_the_lease_as_its_own(repo):
    """Control for the range check: the lease's picks and its own gitlink commit pass, a commit with neither mark is named, and a HEAD moved off `before` is named."""
    before = sh(repo, "rev-parse", "HEAD")
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    sh(repo, "cherry-pick", "-x", sha)
    live_commit(repo, {"doc.md": "bumped\n"}, "chore(account): land lease l9 commits")
    subjects = ("chore(account): land lease l9 commits",)
    assert run._foreign(repo, before, [sha], subjects) == ""
    named = run._foreign(repo, before, [sha])
    assert sh(repo, "rev-parse", "HEAD")[:12] in named, named
    assert "is no pick of this lease" in named, named
    assert "no longer descends" in run._foreign(repo, sha, [sha])


def test_the_superseded_ledger_path_is_the_one_gc_reads():
    """The row of an empty pick lands in the file `worktree gc` and the Stop hook read."""
    hook = lease._hook_module("wl_worktrees")
    assert run.SUPERSEDED_REL.parts == (lease.RECORD_DIR, hook.SUPERSEDED_LEDGER)
    assert hook.PICKED_LINE == run.PICKED_LINE


def ledger_rows(repo):
    path = repo / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []


def another_road(repo):
    """The live branch takes `code.txt: b` through a commit of another shape, so a lease commit making the same edit picks to nothing."""
    live_commit(repo, {"code.txt": "b\n", "doc.md": "other\n"}, "feat: b by another road")
    return sh(repo, "rev-parse", "HEAD")


def test_an_empty_pick_is_skipped_and_recorded_as_landed(repo):
    """The lease's change already sits in HEAD through another diff, so its pick applies to nothing: it is skipped, no pick is left open, and the superseded ledger names HEAD as where it landed, which is what gc reads."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    head = another_road(repo)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0, lines
    assert not _picking_anything(repo)
    assert sh(repo, "rev-parse", "HEAD") == head, "an empty pick adds no commit"
    assert lines == [
        "step skip-empty . %s rc=0 0s it applies to nothing, HEAD already holds it" % sha[:12]
    ]
    rows = ledger_rows(repo)
    assert [(r["sha"], r["landed"], r["lease"]) for r in rows] == [(sha, head, "lease1")], rows


def test_control_a_pick_that_changes_something_is_not_skipped(repo):
    """Control: an ordinary pick lands as a commit, prints no skip line and writes no ledger row."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0
    assert lines == ["step pick %s rc=0 0s" % sha[:12]]
    assert ledger_rows(repo) == []


def test_control_a_conflicted_pick_is_not_read_as_empty(repo):
    """Control: a pick with an unmerged path is a conflict, never an empty pick, and a single land still leaves it for the lead."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    live_commit(repo, {"code.txt": "c\n"}, "feat: c")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 1
    assert not any("skip-empty" in line for line in lines), lines
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()
    assert ledger_rows(repo) == []


def test_an_unwritable_ledger_is_named_and_the_empty_pick_still_skips(repo):
    """The ledger row cannot be written (its directory is a file): the skip still runs and a note names the failure and that gc keeps the lease."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    another_road(repo)
    shutil.rmtree(repo / ".git" / lease.RECORD_DIR)
    (repo / ".git" / lease.RECORD_DIR).write_text("in the way\n")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0, lines
    assert not _picking_anything(repo)
    # The file in the way hides the lease record too, which its own note names (the pick lands as the lead's).
    notes = [line for line in lines if line.startswith("note: ") and "lease record" not in line]
    assert len(notes) == 1, lines
    assert "superseded" in notes[0], notes
    assert sha[:12] in notes[0], notes


def test_an_empty_pick_inside_a_submodule_sequence_is_skipped_and_the_rest_lands(
    repo, account, monkeypatch
):
    """The first of two account commits is already in HEAD: it is skipped, the second lands, and the landed count matches the commits that were not skipped."""
    sh(account, "switch", "-q", "-c", "lease-seq", "live")
    _write(account, "src/db/schema.ts", "export const users = 2;\n")
    sh(account, "commit", "-q", "-m", "feat: users", "--", "src/db/schema.ts")
    one = sh(account, "rev-parse", "HEAD")
    _write(account, "src/other.ts", "export const o = 1;\n")
    sh(account, "add", "--", "src/other.ts")
    sh(account, "commit", "-q", "-m", "feat: other", "--", "src/other.ts")
    two = sh(account, "rev-parse", "HEAD")
    sh(account, "switch", "-q", "live")
    _write(account, "src/db/schema.ts", "export const users = 2;\n")
    _write(account, "src/side.ts", "export const s = 1;\n")
    sh(account, "add", "--", "src/side.ts")
    sh(account, "commit", "-q", "-m", "feat: another road", "--", "src/db/schema.ts", "src/side.ts")
    bumped: list[tuple] = []
    monkeypatch.setattr(run, "_land_gitlink", lambda *a: cast("Any", bumped).append(a) or True)
    lines: list[str] = []
    assert run.execute(account_plan(repo, account, [one, two]), emit=lines.append) == 0, lines
    assert (account / "src/other.ts").is_file()
    assert not _picking_anything(account)
    skip = "step skip-empty %s %s rc=0 0s" % (ACCOUNT, one[:12])
    assert any(line.startswith(skip) for line in lines), lines
    assert len(bumped) == 1, lines
    assert len(bumped[0][3]) == 1, "one landed commit is bumped"
    assert not any(line.startswith("step landed-count") for line in lines), lines


def test_a_submodule_whose_every_pick_is_empty_gets_no_gitlink_commit(repo, account, monkeypatch):
    """The only account commit is already in HEAD: the tip does not move, so no gitlink commit is tried, and a note says so."""
    sh(account, "switch", "-q", "-c", "lease-only", "live")
    _write(account, "src/db/schema.ts", "export const users = 2;\n")
    sh(account, "commit", "-q", "-m", "feat: users", "--", "src/db/schema.ts")
    one = sh(account, "rev-parse", "HEAD")
    sh(account, "switch", "-q", "live")
    _write(account, "src/db/schema.ts", "export const users = 2;\n")
    _write(account, "src/side.ts", "export const s = 1;\n")
    sh(account, "add", "--", "src/side.ts")
    sh(account, "commit", "-q", "-m", "feat: another road", "--", "src/db/schema.ts", "src/side.ts")
    bumped: list[tuple] = []
    monkeypatch.setattr(run, "_land_gitlink", lambda *a: cast("Any", bumped).append(a) or True)
    lines: list[str] = []
    assert run.execute(account_plan(repo, account, [one]), emit=lines.append) == 0, lines
    assert bumped == [], lines
    assert any(line.startswith("note: every pick of %s was empty" % ACCOUNT) for line in lines), (
        lines
    )


def failing_step(monkeypatch, flag):
    """`cherry-pick <flag>` (`--skip` or `--abort`) fails with a reason of its own; every other git step runs."""
    real = run._again_on_lock

    def again(cwd, *args):
        if args == ("cherry-pick", flag):
            return subprocess.CompletedProcess(["git", *args], 1, "", "fatal: simulated %s" % flag)
        return real(cwd, *args)

    monkeypatch.setattr(run, "_again_on_lock", again)


def test_an_empty_pick_git_cannot_skip_is_named_and_left_in_progress(repo, monkeypatch):
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    another_road(repo)
    failing_step(monkeypatch, "--skip")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 1, lines
    assert lines[0] == "step skip-empty . %s rc=1 0s fatal: simulated --skip" % sha[:12], lines
    assert lines[1].startswith("stop: the empty pick of %s could not be skipped" % sha[:12]), lines
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()
    assert ledger_rows(repo) == []


def test_batch_an_abort_git_refuses_is_named_and_nothing_is_reset(repo, monkeypatch):
    """The abort of the conflicted pick fails: its step carries git's reason, no reset runs over a pick still open, and the batch stops."""
    one = batch_lease(repo, "l1", {"code.txt": "one\n"})
    two = batch_lease(repo, "l2", {"code.txt": "two\n"})
    three = batch_lease(repo, "l3", {"f3.txt": "x\n"})
    failing_step(monkeypatch, "--abort")
    rc, lines = land_batch([one[0], two[0], three[0]])
    assert rc == 1, lines
    assert "step abort-pick l2 . rc=1 0s fatal: simulated --abort" in lines, lines
    assert not any(line.startswith(("step rollback", "deferred:")) for line in lines), lines
    assert not any(line.startswith("step picks l3") for line in lines), lines
    assert any(line.startswith("stop: lease l2") for line in lines), lines
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists(), "the fixture's abort never ran"


def test_batch_a_lease_whose_every_pick_is_empty_is_ticked_and_collected(repo, tmp_path):
    """A lease whose only pick is empty landed nothing new: no gate is run for its paths, it is not named red, and its ticks and gc run."""
    gates, runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"code.txt": "b\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    another_road(repo)
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 0, lines
    assert (one[1].ran, two[1].ran) == (FULL, FULL), lines
    assert not any(line.startswith("red: ") for line in lines), lines
    assert any(line.startswith("note: lease l1") and "empty" in line for line in lines), lines
    assert runs()[-1] == gate_ids("f2.txt"), "the gate run covers the paths that landed"


def test_single_land_all_runs_the_narrow_over_the_lease_paths(repo, tmp_path):
    """The single-lease path runs the narrow command over the lease's own paths (`--touched --paths`, PLAN-land-queue-speed.md LS9): with no paths `--narrow` read every commit since the last ci:quick receipt, 374 gates for a two-file lease on 2026-12-19. It was a planted control of 19330b09d7 showing the batch change left this path alone."""
    narrow, runs = fake_narrow(tmp_path)
    sha = lease_commit(repo, {"code.txt": "b\n"}, NONE_BOX)
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: NONE_BOX}, narrow=narrow)
    assert rc == 0, lines
    assert runs() == [["code.txt"], ["code.txt"]], (
        "the base run, then the check, both over the lease's own paths"
    )
    assert top_steps(lines) == ALL_STEPS
    assert calls.ran == FULL


def _fresh(root):
    root.mkdir()
    sh(root, "init", "-q", "-b", "live")
    sh(root, "config", "user.email", "t@example.invalid")
    sh(root, "config", "user.name", "t")
    (root / "code.txt").write_text("a\n")
    sh(root, "add", "--", "code.txt")
    sh(root, "commit", "-q", "-m", "base", "--", "code.txt")
    return root


def test_batch_ticks_exactly_what_single_landings_tick(tmp_path):
    """The same three leases, one red by its Land-Check: landed one by one they tick l1 and l3; the batch ticks the same and lands the same tree."""
    messages = [NONE_BOX, NONE_BOX + "Land-Check: exit 3\n", NONE_BOX]
    narrow, _runs = fake_narrow(tmp_path)
    single = _fresh(tmp_path / "single")
    ran_single = []
    for n, message in enumerate(messages, 1):
        sha = new_lease_commit(single, {"f%d.txt" % n: "x\n"}, message)
        calls = Calls(single)
        land_all(single, [sha], calls, messages={sha: message}, narrow=narrow, lease_id="l%d" % n)
        ran_single.append(calls.ran)
    batch = _fresh(tmp_path / "batch")
    made = [
        batch_lease(batch, "l%d" % n, {"f%d.txt" % n: "x\n"}, m) for n, m in enumerate(messages, 1)
    ]
    land_batch([m[0] for m in made])
    assert [m[1].ran for m in made] == ran_single == [FULL, [], FULL]
    assert sh(batch, "ls-files") == sh(single, "ls-files")


def test_batch_generate_runs_once_for_every_lease(repo, tmp_path):
    registry_fixture(repo, marker=True)
    gates, runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"contract/input.txt": "one\n"})
    two = batch_lease(repo, "l2", {"contract/other.txt": "two\n"})
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 0, lines
    subjects = sh(repo, "log", "--format=%s", "%s..HEAD" % head).splitlines()
    assert len([s for s in subjects if s.startswith("chore(land): regenerate")]) == 1, subjects
    assert len([line for line in lines if line.startswith("step generate contract")]) == 1
    expected = gate_ids("contract/data.json", "contract/input.txt", "contract/other.txt")
    # The registry names the output the picks will regenerate, so its gate is in the base reading too.
    assert runs() == [expected, expected], "the regenerated output is judged with the union"


def cascade_fixture(repo):
    """A registry where `first`'s output (`mid/feed.txt`) is `second`'s input: `command-tree` feeding `cli-docs` in small. Each generator copies its input into its output."""
    copy = "import pathlib, sys\npathlib.Path(sys.argv[2]).write_text('gen:' + pathlib.Path(sys.argv[1]).read_text())\n"
    registry = {
        "schema": 1,
        "artifacts": [
            {
                "id": "second",
                "outputs": ["out/doc.txt"],
                "inputs": ["mid/*.txt"],
                "generator": "%s copy.py mid/feed.txt out/doc.txt" % sys.executable,
            },
            {
                "id": "first",
                "outputs": ["mid/feed.txt"],
                "inputs": ["src/*.txt"],
                "generator": "%s copy.py src/in.txt mid/feed.txt" % sys.executable,
            },
        ],
    }
    files = {
        ".ci/config/generated-artifacts.json": _json(registry),
        "copy.py": copy,
        "src/in.txt": "base\n",
        "mid/feed.txt": "gen:base\n",
        "out/doc.txt": "gen:gen:base\n",
    }
    for rel, text in files.items():
        _write(repo, rel, text)
    sh(repo, "add", "--", *files)
    sh(repo, "commit", "-q", "-m", "chore: cascade registry", "--", *files)


def test_batch_generate_runs_an_artifact_fed_by_another_generators_output(repo, tmp_path):
    """Red first: the pick changes only `first`'s input; `second` reads `first`'s output, and the generate step chose from the picks' paths alone, so `second` never ran and its output stayed stale."""
    cascade_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"src/in.txt": "lease\n"})
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert "step generate first rc=0 0s" in lines, lines
    assert "step generate second rc=0 0s" in lines, lines
    assert (repo / "out/doc.txt").read_text() == "gen:gen:lease\n"
    subjects = sh(repo, "log", "--format=%s", "%s..HEAD" % head).splitlines()
    regen = [s for s in subjects if s.startswith("chore(land): regenerate")]
    assert len(regen) == 1, subjects
    assert "second" in regen[0], regen
    assert "first" in regen[0], regen
    committed = sh(repo, "show", "--name-only", "--format=", "HEAD").splitlines()
    assert sorted(committed) == ["mid/feed.txt", "out/doc.txt"], committed
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""


def test_batch_generate_reruns_a_consumer_that_ran_before_its_producer_moved_its_input(
    repo, tmp_path
):
    """Review 75aa50c5.1: `second` is registered before `first` and reads both the picks' path and `first`'s output, so both are chosen in round one, `second` runs first on the stale `mid/feed.txt`, and `seen` kept round two from running it again."""
    cascade_fixture(repo)
    registry = json.loads((repo / ".ci/config/generated-artifacts.json").read_text())
    registry["artifacts"][0]["inputs"] = ["mid/*.txt", "src/*.txt"]
    _write(repo, ".ci/config/generated-artifacts.json", _json(registry))
    sh(
        repo,
        "commit",
        "-q",
        "-m",
        "chore: second reads src too",
        "--",
        ".ci/config/generated-artifacts.json",
    )
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"src/in.txt": "lease\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert (repo / "out/doc.txt").read_text() == "gen:gen:lease\n", lines
    assert [
        line
        for line in lines
        if line.startswith("step generate ") and not line.startswith("step generate rc")
    ] == [
        "step generate second rc=0 0s",
        "step generate first rc=0 0s",
        "step generate second rc=0 0s",
    ], lines
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""


def test_batch_generate_fails_a_cascade_that_never_settles(repo, tmp_path):
    """Review 75aa50c5.1's re-run is bounded: two generators that feed each other a growing output are a cycle, a failed `generate` step naming them, never a loop."""
    copy = "import pathlib, sys\npathlib.Path(sys.argv[2]).write_text('gen:' + pathlib.Path(sys.argv[1]).read_text())\n"
    registry = {
        "schema": 1,
        "artifacts": [
            {
                "id": "ping",
                "outputs": ["mid/ping.txt"],
                "inputs": ["mid/pong.txt", "src/*.txt"],
                "generator": "%s copy.py mid/pong.txt mid/ping.txt" % sys.executable,
            },
            {
                "id": "pong",
                "outputs": ["mid/pong.txt"],
                "inputs": ["mid/ping.txt"],
                "generator": "%s copy.py mid/ping.txt mid/pong.txt" % sys.executable,
            },
        ],
    }
    files = {
        ".ci/config/generated-artifacts.json": _json(registry),
        "copy.py": copy,
        "src/in.txt": "base\n",
        "mid/ping.txt": "x\n",
        "mid/pong.txt": "y\n",
    }
    for rel, text in files.items():
        _write(repo, rel, text)
    sh(repo, "add", "--", *files)
    sh(repo, "commit", "-q", "-m", "chore: cycle registry", "--", *files)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"src/in.txt": "lease\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc != 0, lines
    assert any(
        line.startswith("step generate rc=1")
        and "the cascade did not settle after 3 round(s): pong still read an input moved after their last run"
        in line
        for line in lines
    ), lines
    assert [
        line
        for line in lines
        if line.startswith("step generate ") and not line.startswith("step generate rc")
    ] == [
        "step generate ping rc=0 0s",
        "step generate pong rc=0 0s",
        "step generate ping rc=0 0s",
    ], lines
    assert any(
        line.startswith("stop: generate: the generators feed each other in a cycle")
        for line in lines
    ), lines


def test_batch_a_dirty_cascaded_input_defers_before_any_generate_round(repo, tmp_path):
    """Review 75aa50c5.2, after the preflight reads the cascade rounds' inputs: a dirty input of an artifact only round two reaches defers the lease unpicked, so no round runs and no earlier-round output is left to name."""
    cascade_fixture(repo)
    _write(repo, "mid/other.txt", "editor\n")
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"src/in.txt": "lease\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc != 0, lines
    assert "stop: dirty generator input: mid/other.txt (lease l1)" in lines, lines
    assert not any(line.startswith("step generate ") for line in lines), lines
    assert one[1].ran == [], lines
    assert (repo / "mid/other.txt").read_text() == "editor\n", "the dirty input is never touched"


def test_control_a_consumer_run_after_its_producer_runs_once(repo, tmp_path):
    """Control for review 75aa50c5.1: with the producer already run, the consumer reads its fresh output and is not run again."""
    cascade_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"src/in.txt": "lease\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert [
        line
        for line in lines
        if line.startswith("step generate ") and not line.startswith("step generate rc")
    ] == [
        "step generate first rc=0 0s",
        "step generate second rc=0 0s",
    ], lines


def test_batch_defers_a_dirty_lease_and_lands_the_rest(repo, tmp_path):
    """Item #78ffd3fa: one dirty lease (`refused: lease d778be9d-335 has uncommitted work ... batch rc=1`) no longer refuses the whole batch."""
    gates, _runs = fake_gates(tmp_path)
    one, calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"}, dirty=["?? scratch.txt"])
    rc, lines = land_batch([one, two[0]], gates=gates)
    assert rc == 1, lines
    assert "deferred: lease l2: uncommitted work (?? scratch.txt)" in lines, lines
    assert (repo / "f1.txt").is_file()
    assert not (repo / "f2.txt").exists()
    assert calls.ran == FULL, lines
    assert two[1].ran == []
    summary = [line for line in lines if line.startswith("batch: ")][-1]
    assert "1 lease(s) landed, 1 deferred (l2)" in summary, summary


def held_for(*ids, item="ab12cd34", reason="metering waits"):
    """A `hold_of` seam: the named leases read as held for `item`."""
    return lambda lease_id: "held for #%s: %s" % (item, reason) if lease_id in ids else ""


def test_batch_defers_a_named_lease_with_an_open_hold_before_any_pick(repo, tmp_path):
    """Lease d778be9d-761 (held) was picked by `land --batch` naming it; only `--batch-all` read the hold."""
    gates, _runs = fake_gates(tmp_path)
    one, _calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one, two[0]], gates=gates, hold_of=held_for("l2"))
    assert rc == 1, lines
    assert "deferred: lease l2 is held for #ab12cd34: metering waits" in lines, lines
    assert (repo / "f1.txt").is_file()
    assert not (repo / "f2.txt").exists()
    assert two[1].ran == []
    summary = [line for line in lines if line.startswith("batch: ")][-1]
    assert "1 lease(s) landed, 1 deferred (l2)" in summary, summary


def test_batch_of_only_a_held_lease_lands_nothing_and_exits_1(repo, tmp_path):
    gates, runs = fake_gates(tmp_path)
    head = sh(repo, "rev-parse", "HEAD")
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([two[0]], gates=gates, hold_of=held_for("l2"))
    assert rc == 1
    assert "deferred: lease l2 is held for #ab12cd34: metering waits" in lines, lines
    assert sh(repo, "rev-parse", "HEAD") == head
    assert runs.rows() == []


def test_control_batch_an_unheld_lease_lands_and_a_released_hold_reads_as_none(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    one, _calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one], gates=gates, hold_of=held_for())
    assert rc == 0, lines
    assert not [line for line in lines if " is held for " in line], lines
    assert (repo / "f1.txt").is_file()


def test_open_hold_text_reads_the_hold_row_an_item_closed_hold_does_not_block(repo, monkeypatch):
    rows = {
        "open": {"item": "ab12cd34", "reason": "r", "open": True, "note": ""},
        "never": {"item": "x", "reason": "superseded", "open": True, "note": ""},
        "closed": {"item": "ab12cd34", "reason": "r", "open": False, "note": "item closed"},
    }
    monkeypatch.setattr(lease, "_main_checkout", lambda live: live)
    monkeypatch.setattr(lease, "_read_world", lambda _root: None)
    monkeypatch.setattr(lease, "_hold_row", lambda _world, lease_id: rows.get(lease_id))
    assert run.open_hold_text(repo, "open") == "held for #ab12cd34: r"
    assert run.open_hold_text(repo, "never") == "held for #x: superseded"
    assert run.open_hold_text(repo, "closed") == ""
    assert run.open_hold_text(repo, "nohold") == ""


@pytest.mark.parametrize(
    "error",
    [OSError("disk"), RuntimeError("rt"), ValueError("val"), subprocess.SubprocessError("sp")],
)
def test_open_hold_text_fails_closed_when_the_hold_state_cannot_be_read(repo, monkeypatch, error):
    monkeypatch.setattr(lease, "_main_checkout", lambda live: live)

    def boom(_root):
        raise error

    monkeypatch.setattr(lease, "_read_world", boom)
    with pytest.raises(run.HoldUnreadableError) as info:
        run.open_hold_text(repo, "l1")
    assert type(error).__name__ in str(info.value)


def test_batch_defers_a_lease_whose_hold_state_cannot_be_read(repo, tmp_path, monkeypatch):
    gates, _runs = fake_gates(tmp_path)
    one, _calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    head = sh(repo, "rev-parse", "HEAD")
    monkeypatch.setattr(lease, "_main_checkout", lambda live: live)

    def boom(_root):
        raise OSError("world gone")

    monkeypatch.setattr(lease, "_read_world", boom)
    rc, lines = land_batch([one], gates=gates)
    assert rc == 1, lines
    assert "deferred: lease l1: its hold state cannot be read (OSError: world gone)" in lines, lines
    assert sh(repo, "rev-parse", "HEAD") == head


def test_all_refuses_a_lease_whose_hold_state_cannot_be_read(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())

    def boom(_id):
        raise run.HoldUnreadableError("OSError: gone")

    calls = Calls(repo)
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_all(
        repo,
        [sha],
        calls,
        messages={sha: boxed_message()},
        box_text=lambda _p, _s: BOX_TEXT,
        hold_of=boom,
    )
    assert rc == 1, lines
    assert any("its hold state cannot be read (OSError: gone)" in line for line in lines), lines
    assert sh(repo, "rev-parse", "HEAD") == head
    assert calls.ran == []


def test_all_refuses_a_lease_with_an_open_hold_and_picks_nothing(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    calls = Calls(repo)
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_all(
        repo,
        [sha],
        calls,
        messages={sha: boxed_message()},
        box_text=lambda _p, _s: BOX_TEXT,
        hold_of=held_for("lease1"),
    )
    assert rc == 1, lines
    assert (
        "refused: lease lease1 is held for #ab12cd34: metering waits; nothing was picked" in lines
    )
    assert sh(repo, "rev-parse", "HEAD") == head
    assert calls.ran == []


REFUSED_WHY = (
    "0f0d1c8aaf01: Plan-Box names PLAN-config-sealed-local.md#dac78187, which is no open box of "
    "agent/plans/PLAN-config-sealed-local.md"
)


def test_batch_defers_a_lease_refused_for_landing_and_lands_the_rest(repo, tmp_path):
    """Finding #00f1f59a: one lease whose commit names a closed Plan-Box (`✗ refused: . 0f0d1c8aaf01: Plan-Box names ... batch rc=1`) no longer refuses the whole batch."""
    gates, _runs = fake_gates(tmp_path)
    one, calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = run.refused_lease(repo, "l2", REFUSED_WHY)
    rc, lines = land_batch([one, two], gates=gates)
    assert rc == 1, lines
    assert "deferred: lease l2: refused for landing: %s" % REFUSED_WHY in lines, lines
    assert (repo / "f1.txt").is_file()
    assert calls.ran == FULL, lines
    summary = [line for line in lines if line.startswith("batch: ")][-1]
    assert "1 lease(s) landed, 1 deferred (l2)" in summary, summary


def test_batch_of_only_refused_leases_lands_nothing_and_exits_1(repo, tmp_path):
    gates, runs = fake_gates(tmp_path)
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_batch([run.refused_lease(repo, "l2", REFUSED_WHY)], gates=gates)
    assert rc == 1
    assert "deferred: lease l2: refused for landing: %s" % REFUSED_WHY in lines, lines
    assert sh(repo, "rev-parse", "HEAD") == head
    assert runs.rows() == []


def test_batch_a_lease_depending_on_a_refused_lease_waits_with_it(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"}, NONE_BOX + "Depends-On-Lease: l2\n")
    rc, lines = land_batch([run.refused_lease(repo, "l2", REFUSED_WHY), one[0]], gates=gates)
    assert rc == 1, lines
    assert not (repo / "f1.txt").exists(), lines
    assert one[1].ran == [], lines


def test_batch_of_only_dirty_leases_lands_nothing_and_exits_1(repo, tmp_path):
    gates, runs = fake_gates(tmp_path)
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"}, dirty=["?? scratch.txt"])
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_batch([two[0]], gates=gates)
    assert rc == 1
    assert "deferred: lease l2: uncommitted work (?? scratch.txt)" in lines, lines
    assert sh(repo, "rev-parse", "HEAD") == head
    assert runs.rows() == []


# ---- lease d778be9d-706: the lease's own staged gitlink is no uncommitted work ----
#
# Queue entries 263 and 270 deferred lease d778be9d-706 twice with "uncommitted work (1 M. S... 160000 160000 160000 a25285d4... 5d30392e... private/account)": the lease tree's index staged the account gitlink at the lease's own account commit, the very commit the landing picks and whose gitlink it commits itself.


def _sub_lease(repo, lease_id, staged=None):
    """A submodule `sub` tracked by the live checkout, one lease commit in it, and the `BatchLease` whose lease tree stages the gitlink at `staged` (the lease's own submodule tip when None)."""
    sub = make_sub(repo)
    sh(repo, "add", "--", "sub")
    sh(repo, "commit", "-q", "-m", "chore: track sub", "--", "sub")
    base = sh(sub, "rev-parse", "HEAD")
    sha = new_lease_commit(sub, {"s2.txt": "lease\n"}, NONE_BOX)
    row = "1 M. S... 160000 160000 160000 %s %s sub" % (base, staged or sha)
    calls = Calls(repo)
    plan = run.LandPlan(repo, lease_id, [("sub", sub, [sha])], [], {sha: NONE_BOX})
    return run.BatchLease(plan, calls.steps(), "agent-%s" % lease_id, (row,)), calls, sub, sha


def test_batch_lands_a_lease_whose_own_submodule_tip_is_staged_as_its_gitlink(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    item, calls, sub, _sha = _sub_lease(repo, "l1")
    rc, lines = land_batch([item], gates=gates)
    assert rc == 0, lines
    assert not [line for line in lines if line.startswith("deferred:")], lines
    assert (
        "note: lease l1: the staged gitlink sub is the lease's own submodule tip, which the landing commits itself"
        in lines
    ), lines
    assert (sub / "s2.txt").read_text() == "lease\n"
    assert sh(repo, "rev-parse", "HEAD:sub") == sh(sub, "rev-parse", "HEAD")
    assert calls.ran == FULL, lines


def test_batch_defers_a_lease_whose_staged_gitlink_is_no_commit_it_picks(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    foreign = "f" * 40
    item, calls, sub, _sha = _sub_lease(repo, "l1", staged=foreign)
    head, sub_head = sh(repo, "rev-parse", "HEAD"), sh(sub, "rev-parse", "HEAD")
    rc, lines = land_batch([item], gates=gates)
    assert rc == 1, lines
    assert any(
        line.startswith("deferred: lease l1: uncommitted work (1 M. S...") and foreign in line
        for line in lines
    ), lines
    assert sh(repo, "rev-parse", "HEAD") == head
    assert sh(sub, "rev-parse", "HEAD") == sub_head
    assert calls.ran == []


@pytest.mark.parametrize(
    "case",
    ["changed_in_worktree", "dirty_submodule", "moved_submodule", "foreign_commit", "no_pick"],
)
def test_a_gitlink_row_that_could_lose_work_still_defers_and_refuses_the_lease(
    repo, tmp_path, case
):
    """25d9a0c6.1: each refusal branch of `_own_gitlink` keeps the row, so batch defers the lease and land_all refuses it."""
    item, calls, sub, sha = _sub_lease(repo, "l1")
    base = item.lease_dirty[0].split(" ")[6]
    status, flags, tip, path = "M.", "S...", sha, "sub"
    if case == "changed_in_worktree":
        status = "MM"
    elif case == "dirty_submodule":
        flags = "S.M."
    elif case == "moved_submodule":
        flags = "SC.."
    elif case == "foreign_commit":
        tip = "f" * 40
    else:
        path = "other"
    row = "1 %s %s 160000 160000 160000 %s %s %s" % (status, flags, base, tip, path)
    item = item._replace(lease_dirty=(row,))
    gates, _runs = fake_gates(tmp_path)
    head, sub_head = sh(repo, "rev-parse", "HEAD"), sh(sub, "rev-parse", "HEAD")
    rc, lines = land_batch([item], gates=gates)
    assert rc == 1, lines
    assert any(
        line.startswith("deferred: lease l1: uncommitted work") and row in line for line in lines
    ), lines
    assert sh(repo, "rev-parse", "HEAD") == head
    assert sh(sub, "rev-parse", "HEAD") == sub_head
    assert calls.ran == []
    narrow, _runs = fake_narrow(tmp_path)
    out: list[str] = []
    rc = run.land_all(
        item.plan,
        "d778",
        item.steps,
        emit=out.append,
        lease_dirty=(row,),
        shard_check=NOOP_GATE,
        after=lambda _live, _me, **_kw: 0,
        narrow=narrow,
    )
    assert rc == 1
    assert any(line.startswith("refused: the lease has uncommitted work") for line in out), out


def test_all_lands_a_lease_whose_own_submodule_tip_is_staged_and_refuses_a_foreign_one(
    repo, tmp_path
):
    item, _calls, sub, sha = _sub_lease(repo, "lease1", staged="e" * 40)
    narrow, _runs = fake_narrow(tmp_path)
    run_lines: list[str] = []
    kw = {"shard_check": NOOP_GATE, "after": lambda _live, _me, **_kw: 0, "narrow": narrow}
    rc = run.land_all(
        item.plan, "d778", item.steps, emit=run_lines.append, lease_dirty=item.lease_dirty, **kw
    )
    assert rc == 1
    assert any(line.startswith("refused: the lease has uncommitted work") for line in run_lines), (
        run_lines
    )
    own = (item.lease_dirty[0].rsplit(" ", 2)[0] + " %s sub") % sha
    run_lines.clear()
    rc = run.land_all(
        item.plan, "d778", item.steps, emit=run_lines.append, lease_dirty=(own,), **kw
    )
    assert rc == 0, run_lines
    assert sh(repo, "rev-parse", "HEAD:sub") == sh(sub, "rev-parse", "HEAD")


@pytest.mark.parametrize("ids", [[], ["l1", "l1"]])
def test_batch_refuses_no_lease_and_a_repeated_lease(repo, ids):
    items: list[Any] = []
    for lease_id in ids:
        items.append(batch_lease(repo, lease_id, {"f%d.txt" % len(items): "x\n"})[0])
    rc, lines = land_batch(items)
    assert rc == 1
    assert lines, "a refusal names itself"
    assert lines[0].startswith("refused:"), lines


ROW = {
    "id": "x",
    "owner": "d778aaaa",
    "exists": True,
    "dirty": 0,
    "unlanded": {".": ["abc"]},
    "problems": ["rule 4: . holds 1 unlanded commit(s): abc123def456"],
    "hold": None,
    "created_at": "2026-12-03T10:00:00Z",
}


def test_select_batch_takes_the_finished_clean_leases_of_the_session_oldest_first():
    held = {"item": "1", "reason": "r", "open": True, "note": ""}
    rows = [
        {**ROW, "id": "late", "created_at": "2026-12-03T11:00:00Z"},
        {**ROW, "id": "early"},
        {**ROW, "id": "peer", "owner": "beefbeef"},
        {**ROW, "id": "dirty", "dirty": 2},
        {**ROW, "id": "empty", "unlanded": {}},
        {**ROW, "id": "held", "hold": held},
        {**ROW, "id": "released", "hold": {**held, "open": False, "note": "item closed"}},
        {
            **ROW,
            "id": "broken",
            "problems": [*cast("list[str]", ROW["problems"]), "rule 4: . holds the merge abc"],
        },
        {**ROW, "id": "gone", "exists": False},
        {**ROW, "id": "running"},
    ]
    ids, skipped = run.select_batch(
        rows, "d778", lambda row: "writer runs" if row["id"] == "running" else ""
    )
    assert ids == ["early", "released", "late"]
    reasons = dict(skipped)
    assert "peer" not in reasons, "another session's lease is not this batch's business"
    for name in ("dirty", "empty", "held", "broken", "gone", "running"):
        assert reasons.get(name), (name, skipped)


# ---- the land lock covers the whole landing, its checks included (worklist a43284ad) ----
#
# Released for the check (operator request 2026-12-03), the lock let the queue drainer's batch pick into the checkout a direct land's narrow run was judging, and the direct land reported the batch's 69 reds as its own (/tmp/land-1364.log). One landing runs per checkout again; a second waits naming the holder, or is refused with it.

LONG_CHECK = "sleep 15"


def _wait_for(path, seconds=20.0):
    deadline = time.monotonic() + seconds
    while not path.exists():
        assert time.monotonic() < deadline, "%s never appeared" % path
        time.sleep(0.02)


def _blocking_check(tmp_path):
    """A `Land-Check:` command that reports it started and then waits for `go`. Returns (command, started, go)."""
    started, go = tmp_path / "check.started", tmp_path / "check.go"
    command = "touch %s; until [ -e %s ]; do sleep 0.05; done" % (started, go)
    return command, started, go


def _land_in_thread(repo, name, sha, message, calls, out):
    def go():
        plan = run.LandPlan(repo, name, [], [sha], {sha: message})
        lines: list[str] = []
        rc = run.land_all(
            plan,
            "d778",
            calls.steps(),
            emit=lines.append,
            shard_check=NOOP_GATE,
            after=lambda _live, _me, **_kw: 0,
            narrow="true #",
            narrow_gates=None,
        )
        out[name] = (rc, lines)

    worker = threading.Thread(target=go)
    worker.start()
    return worker


def test_a43284ad_a_second_land_waits_while_the_first_check_runs(repo, tmp_path, monkeypatch):
    """Two landings against one checkout (worklist a43284ad, /tmp/land-1364.log): a direct land's narrow check ran while the queue drainer's batch picked into the same checkout, so the check judged a tree another land was changing and reported 69 reds as its own. One landing per checkout across the whole run: the second waits, with a line naming the holder's pid and lease, and picks nothing until the first land is done."""
    monkeypatch.setattr(run, "LAND_POLL", 0.02)
    command, started, go = _blocking_check(tmp_path)
    slow = NONE_BOX + "Land-Check: %s\n" % command
    first = new_lease_commit(repo, {"slow.txt": "x\n"}, slow)
    quick = NONE_BOX + "Land-Check: true\n"
    second = new_lease_commit(repo, {"quick.txt": "x\n"}, quick)
    one, two = Calls(repo), Calls(repo)
    out: dict = {}
    a = _land_in_thread(repo, "slow", first, slow, one, out)
    b = None
    try:
        _wait_for(started)
        assert run.land_lock_path(repo).exists(), "the check runs under the land lock"
        b = _land_in_thread(repo, "quick", second, quick, two, out)
        time.sleep(0.5)
        assert "quick" not in out, "the second land must still be queued behind the first"
        assert not (repo / "quick.txt").exists(), "the second land picked during the first check"
    finally:
        go.write_text("")
        a.join(30)
        if b is not None:
            b.join(30)
    rc, lines = out["slow"]
    assert rc == 0, lines
    rc, lines = out["quick"]
    assert rc == 0, lines
    waiting = [line for line in lines if line.startswith("waiting: ")]
    assert waiting, lines
    assert "%d slow" % os.getpid() in waiting[0], lines
    assert (repo / "quick.txt").is_file()
    assert not run.land_lock_path(repo).exists()


def test_a43284ad_a_second_land_out_of_queue_time_is_refused_naming_the_holder(
    repo, tmp_path, monkeypatch
):
    monkeypatch.setattr(run, "LAND_POLL", 0.02)
    command, started, go = _blocking_check(tmp_path)
    slow = NONE_BOX + "Land-Check: %s\n" % command
    first = new_lease_commit(repo, {"slow.txt": "x\n"}, slow)
    quick = NONE_BOX + "Land-Check: true\n"
    second = new_lease_commit(repo, {"quick.txt": "x\n"}, quick)
    out: dict = {}
    a = _land_in_thread(repo, "slow", first, slow, Calls(repo), out)
    try:
        _wait_for(started)
        monkeypatch.setattr(run, "LAND_WAIT", 0.3)
        # The waiter next in line would otherwise outwait the holder (worklist #6db4975c).
        monkeypatch.setattr(run, "LAND_NEXT_WAIT", 0.0)
        plan = run.LandPlan(repo, "quick", [], [second], {second: quick})
        lines: list[str] = []
        rc = run.land_all(
            plan,
            "d778",
            Calls(repo).steps(),
            emit=lines.append,
            shard_check=NOOP_GATE,
            after=lambda _live, _me, **_kw: 0,
            narrow="true #",
            narrow_gates=None,
        )
    finally:
        go.write_text("")
        a.join(30)
    assert rc == 1, lines
    refused = [line for line in lines if line.startswith("refused: another land holds")]
    assert refused, lines
    assert "pid %d slow" % os.getpid() in refused[0], lines
    assert not (repo / "quick.txt").exists()
    assert out["slow"][0] == 0, out["slow"][1]


def test_a43284ad_the_base_run_holds_the_land_lock(repo, monkeypatch):
    sha = lease_commit(repo, {"code.txt": "b\n"}, NONE_BOX)
    report = json.dumps({"gates": [{"id": "check:old", "status": "ok"}]}, indent=2)
    locked: list[bool] = []

    def fake_bash(live, command):
        locked.append(run.land_lock_path(live).exists())
        return subprocess.CompletedProcess(command, 0, report + "\n", "")

    monkeypatch.setattr(run, "_bash", fake_bash)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: NONE_BOX}, narrow="ci --narrow")
    assert rc == 0, lines
    assert locked == [True, True], "the base and the check both run under the land lock"
    assert any(
        re.match(r"^step base rc=0 \d+s \(the base run exited 0\)$", line) for line in lines
    ), "the base run is its own step line, so the picks step times only the picks"


@pytest.mark.parametrize("exit_rc", [1, run.TIMED_OUT, -9])
def test_a43284ad_the_base_step_line_names_a_red_base_runs_exit(repo, monkeypatch, exit_rc):
    """Reviews 3d1e3411.2 and 66b4ac45.1: the base line is rc=0 (a reading, not a stop) and names the run's own exit, a red (1), a timeout (124) and a kill (-9) alike."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, NONE_BOX)
    report = json.dumps({"gates": [{"id": "check:old", "status": "fail"}]}, indent=2)
    seen: list[int] = []

    def fake_bash(_live, command):
        seen.append(1)
        return subprocess.CompletedProcess(
            command, exit_rc if len(seen) == 1 else 1, report + "\n", ""
        )

    monkeypatch.setattr(run, "_bash", fake_bash)
    _rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: NONE_BOX}, narrow="ci --narrow")
    want = r"^step base rc=0 \d+s \(the base run exited %d\)$" % exit_rc
    assert any(re.match(want, line) for line in lines), lines


def test_a43284ad_a_red_over_a_checkout_moved_twice_is_void_not_this_lands_red(repo, monkeypatch):
    """A red read while something else moved the checkout runs once more; when it moved again during the rerun, the verdict is void: the reds are not reported as this land's new reds, and the land stops unjudged with its picks landed."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, NONE_BOX)
    base = json.dumps({"gates": [{"id": "check:x", "status": "ok"}]}, indent=2)
    red = json.dumps({"gates": [{"id": "check:x", "status": "fail"}]}, indent=2)
    calls: list[str] = []

    def fake_bash(live, command):
        calls.append(command)
        if len(calls) == 1:
            return subprocess.CompletedProcess(command, 0, base + "\n", "")
        live_commit(pathlib.Path(live), {"doc.md": "moved %d\n" % len(calls)}, "chore: elsewhere")
        return subprocess.CompletedProcess(command, 1, red + "\n", "red")

    monkeypatch.setattr(run, "_bash", fake_bash)
    calls_ = Calls(repo)
    rc, lines = land_all(repo, [sha], calls_, messages={sha: NONE_BOX}, narrow="ci --narrow")
    assert rc == 1, lines
    assert len(calls) == 3, "the base, the check and one rerun"
    assert not any(line.startswith("check: new red after the picks") for line in lines), lines
    assert any(line.startswith("check: void:") for line in lines), lines
    assert calls_.ran == [], "nothing is ticked without a verdict"


def test_picks_of_two_lands_never_interleave(repo, monkeypatch):
    """The second land waits for the lock while the first picks; its picks start after the first's end."""
    events: list[tuple[str, str]] = []
    inside = threading.Event()
    real = run.execute

    def slow_execute(plan, **kw):
        events.append(("start", plan.lease_id))
        if plan.lease_id == "one":
            inside.set()
            time.sleep(0.6)
        rc = real(plan, **kw)
        events.append(("end", plan.lease_id))
        return rc

    monkeypatch.setattr(run, "execute", slow_execute)
    monkeypatch.setattr(run, "LAND_POLL", 0.02)
    message = NONE_BOX + "Land-Check: true\n"
    shas = {
        name: new_lease_commit(repo, {"%s.txt" % name: "x\n"}, message) for name in ("one", "two")
    }
    out: dict = {}

    def land(name):
        plan = run.LandPlan(repo, name, [], [shas[name]], {shas[name]: message})
        lines: list[str] = []
        rc = run.land_all(
            plan,
            "d778",
            Calls(repo).steps(),
            emit=lines.append,
            shard_check=NOOP_GATE,
            after=lambda _live, _me, **_kw: 0,
            narrow="true #",
            narrow_gates=None,
        )
        out[name] = (rc, lines)

    worker = threading.Thread(target=land, args=("one",))
    worker.start()
    assert inside.wait(20)
    land("two")
    worker.join(30)
    assert out["one"][0] == 0, out["one"][1]
    assert out["two"][0] == 0, out["two"][1]
    assert events == [("start", "one"), ("end", "one"), ("start", "two"), ("end", "two")], events
    assert any(line.startswith("waiting: ") for line in out["two"][1]), out["two"][1]


def test_a_land_that_cannot_get_the_lock_in_time_is_refused(repo, monkeypatch):
    monkeypatch.setattr(run, "LAND_WAIT", 0.2)
    monkeypatch.setattr(run, "LAND_NEXT_WAIT", 0.0)
    monkeypatch.setattr(run, "LAND_POLL", 0.05)
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    holder = holder_process(15, "land")
    try:
        run.land_lock_path(repo).write_text("%d other-lease\n" % holder.pid)
        rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: boxed_message()})
    finally:
        holder.kill()
        holder.wait()
    assert rc == 1
    assert any(line.startswith("waiting: ") for line in lines), lines
    assert any(line.startswith("refused:") and "after" in line for line in lines), lines
    assert (repo / "code.txt").read_text() == "a\n"


def test_a_red_check_over_a_moved_checkout_runs_again_under_the_lock(repo, monkeypatch):
    """A red verdict read while something that takes no land lock moved the tree is not trusted: the command runs once more, and both runs hold the land lock (worklist a43284ad)."""
    message = boxed_message("Land-Check: the-check\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    locked: list[bool] = []

    def fake_bash(live, command):
        if command.startswith("true "):
            return subprocess.CompletedProcess(command, 0, "", "")
        locked.append(run.land_lock_path(live).exists())
        if len(locked) == 1:
            live_commit(pathlib.Path(live), {"doc.md": "moved\n"}, "chore: another land")
        return subprocess.CompletedProcess(command, 1 if len(locked) == 1 else 0, "", "")

    monkeypatch.setattr(run, "_bash", fake_bash)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 0, lines
    assert locked == [True, True], "both runs hold the land lock"
    assert any(line.startswith("note: ") and "runs again" in line for line in lines), lines


def test_a_red_rerun_over_a_checkout_moved_again_is_void(repo, monkeypatch):
    """A rerun over a checkout moved again reads void: the land stops unjudged, and the line says the red is not this land's."""
    message = boxed_message("Land-Check: the-check\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls: list[str] = []

    def fake_bash(live, command):
        if command.startswith("true "):
            return subprocess.CompletedProcess(command, 0, "", "")
        calls.append(command)
        live_commit(
            pathlib.Path(live), {"doc.md": "moved %d\n" % len(calls)}, "chore: another land"
        )
        return subprocess.CompletedProcess(command, 1, "", "red")

    monkeypatch.setattr(run, "_bash", fake_bash)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 1, lines
    assert calls == ["the-check", "the-check"], "one rerun, never a third run"
    assert any(line.startswith("check: void: the checkout moved again") for line in lines), lines


def test_control_a_red_rerun_over_a_checkout_not_moved_again_names_no_second_move(
    repo, monkeypatch
):
    message = boxed_message("Land-Check: the-check\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls: list[str] = []

    def fake_bash(live, command):
        if command.startswith("true "):
            return subprocess.CompletedProcess(command, 0, "", "")
        calls.append(command)
        if len(calls) == 1:
            live_commit(pathlib.Path(live), {"doc.md": "moved\n"}, "chore: another land")
        return subprocess.CompletedProcess(command, 1, "", "red")

    monkeypatch.setattr(run, "_bash", fake_bash)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 1, lines
    assert not any(line.startswith("check: void:") for line in lines), lines


def test_control_a_red_check_over_an_unmoved_checkout_is_final(repo, monkeypatch):
    message = boxed_message("Land-Check: the-check\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls: list[str] = []

    def fake_bash(_live, command):
        if command.startswith("true "):
            return subprocess.CompletedProcess(command, 0, "", "")
        calls.append(command)
        return subprocess.CompletedProcess(command, 1, "", "red")

    monkeypatch.setattr(run, "_bash", fake_bash)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 1, lines
    assert calls == ["the-check"], "one run; nothing moved, so the red stands"


def test_a_check_past_its_timeout_is_stopped_and_named_as_no_verdict(repo, monkeypatch):
    monkeypatch.setattr(run, "CHECK_TIMEOUT", 0.5)
    message = boxed_message("Land-Check: %s\n" % LONG_CHECK)
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls = Calls(repo)
    began = time.monotonic()
    rc, lines = land_all(repo, [sha], calls, messages={sha: message})
    assert time.monotonic() - began < 10, "the check was not stopped"
    assert rc == 1, lines
    assert "step check %s rc=124 0s" % LONG_CHECK in "\n".join(lines), lines
    assert any("timed out" in line and "no verdict" in line for line in lines), lines
    assert calls.ran == [], "nothing is ticked without a verdict"
    assert (repo / "code.txt").read_text() == "b\n", "the picks stay landed"


def test_batch_runs_its_check_and_its_tail_under_the_lock(repo):
    lock = run.land_lock_path(repo)
    message = NONE_BOX + "Land-Check: test -e %s\n" % lock
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"}, message)
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"}, message)
    rc, lines = land_batch([one[0], two[0]])
    assert rc == 0, lines
    assert one[1].lock_seen == [True], lines
    assert two[1].lock_seen == [True], lines
    assert not lock.exists()


def test_batch_a_timed_out_gate_run_reads_unjudged_and_is_not_run_again(
    repo, tmp_path, monkeypatch
):
    """A timeout is no verdict about any lease: none is named red, none is ticked, and the limit is not paid a second time."""
    monkeypatch.setattr(run, "CHECK_TIMEOUT", 0.5)
    fake, _runs = fake_gates(tmp_path)
    plant_marker(repo, known=dict.fromkeys(gate_ids("f1.txt", "f2.txt", "f3.txt"), "ok"))
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    gates = run.GateCommands(
        fake.select, "echo ran >> %s; %s #" % (tmp_path / "long.log", LONG_CHECK), "", "", ""
    )
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    assert (tmp_path / "long.log").read_text().splitlines() == ["ran"], "one run, no rerun"
    assert all(m[1].ran == [] for m in made), lines
    assert not any(line.startswith("red: lease") for line in lines), lines
    assert len([line for line in lines if line.startswith("unjudged: lease")]) == 3, lines
    assert any("timed out" in line and "UNJUDGED" in line for line in lines), lines


# ---- finding #1c5d620b: the land check judges only the reds the picks made ----
#
# Every `land --all` stopped at `step check rc=1` because the narrow run was red on the base already (i18n hashes, docs-proofs, shard coverage and more), so picks landed while ticks, review-commit and gc never ran. The narrow run now goes once over the pre-pick tree and once after the picks, both with `--json`, and only a gate red after the picks that was green or absent before stops the land.

FAKE_CI = """\
import json, os, sys
rules, report_when, log = %r, %r, %r
with open(log, "a") as handle:
    handle.write(json.dumps(sys.argv[1:]) + "\\n")
gates = [{"id": g, "status": "fail" if (f is True or os.path.exists(f)) else "ok"} for g, f in rules]
print("> rediacc@0.0.0-dev ci")
print("ci-runner selftest: ok")
if report_when is None or os.path.exists(report_when):
    print(json.dumps({"partial": True, "exitCode": 1, "gates": gates}, indent=2))
else:
    print("ci-runner: stopped before its report")
sys.exit(1 if any(g["status"] == "fail" for g in gates) else 0)
"""


def fake_ci(tmp_path, rules, report_when=None):
    """A stand-in for `npm run ci -- --narrow --json`: each `(gate, cond)` rule is red when `cond` is True or names a file present in the tree it runs in; the report is printed only while `report_when` (a file) exists. Returns (command, a reader of each run's argv)."""
    log = tmp_path / "ci.log"
    script = tmp_path / "ci_fake.py"
    script.write_text(FAKE_CI % (list(rules), report_when, str(log)))

    def runs():
        if not log.exists():
            return []
        return [json.loads(line) for line in log.read_text().splitlines()]

    return "%s %s" % (sys.executable, script), runs


def test_all_a_gate_red_before_the_picks_and_after_does_not_stop_the_land(repo, tmp_path):
    narrow, runs = fake_ci(tmp_path, [("check:old", True), ("check:fine", "never.txt")])
    sha = lease_commit(repo, {"code.txt": "b\n"}, NONE_BOX)
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: NONE_BOX}, narrow=narrow)
    assert rc == 0, lines
    assert calls.ran == FULL, lines
    assert "base: 1 gate(s) red before the picks: check:old" in lines, lines
    assert "check: red after the picks (1): check:old" in lines, lines
    assert "check: new red after the picks (0): none" in lines, lines
    assert len(runs()) == 2, "one run over the base, one after the picks"
    assert all("--json" in argv for argv in runs()), runs()


def test_all_a_gate_green_before_the_picks_and_red_after_stops_the_land(repo, tmp_path):
    narrow, _runs = fake_ci(tmp_path, [("check:old", True), ("check:new", "breaks.txt")])
    sha = new_lease_commit(repo, {"breaks.txt": "x\n"}, NONE_BOX)
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: NONE_BOX}, narrow=narrow)
    assert rc == 1, lines
    assert calls.ran == [], "nothing is ticked over a new red"
    assert "base: 1 gate(s) red before the picks: check:old" in lines, lines
    assert "check: red after the picks (2): check:new, check:old" in lines, lines
    assert "check: new red after the picks (1): check:new" in lines, lines
    assert (repo / "breaks.txt").is_file(), "the picks stay landed"


def test_all_an_unreadable_base_verdict_counts_every_red_as_new(repo, tmp_path):
    narrow, _runs = fake_ci(tmp_path, [("check:old", True)], report_when="lease.txt")
    sha = new_lease_commit(repo, {"lease.txt": "x\n"}, NONE_BOX)
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: NONE_BOX}, narrow=narrow)
    assert rc == 1, lines
    assert calls.ran == [], lines
    assert any(line.startswith("base: no per-gate verdict") for line in lines), lines
    assert "check: new red after the picks (1): check:old" in lines, lines


def test_all_a_red_run_with_no_readable_report_stops(repo, tmp_path):
    narrow, _runs = fake_ci(tmp_path, [("check:old", True)], report_when="never.txt")
    sha = lease_commit(repo, {"code.txt": "b\n"}, NONE_BOX)
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: NONE_BOX}, narrow=narrow)
    assert rc == 1, lines
    assert calls.ran == [], lines
    assert any("no per-gate verdict" in line and "red stands" in line for line in lines), lines


def test_all_a_base_run_over_a_checkout_another_land_moved_is_no_verdict(repo, monkeypatch):
    """The base must be the tree the picks land on: a base run during which another land wrote is discarded, so every red after the picks counts as new."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, NONE_BOX)
    report = json.dumps({"gates": [{"id": "check:old", "status": "fail"}]}, indent=2)
    seen: list[str] = []

    def fake_bash(live, command):
        seen.append(command)
        if len(seen) == 1:
            run.take_land_lock(live, "other")
            live_commit(pathlib.Path(live), {"doc.md": "moved\n"}, "chore: another land")
            run.land_lock_path(live).unlink()
        return subprocess.CompletedProcess(command, 1, report + "\n", "")

    monkeypatch.setattr(run, "_bash", fake_bash)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: NONE_BOX}, narrow="ci --narrow")
    assert rc == 1, lines
    assert any(line.startswith("base: ") and "moved" in line for line in lines), lines
    assert "check: new red after the picks (1): check:old" in lines, lines


def test_all_a_box_accept_check_runs_the_narrow_and_its_base_too(repo, tmp_path):
    """A lease that names its own Accept commands is judged by the gates as well, against the tree before its picks; until 2026-12-22 such a lease ran no gate at all."""
    narrow, runs = fake_ci(tmp_path, [("check:old", True)])
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    rc, lines = land_all(
        repo,
        [sha],
        Calls(repo),
        messages={sha: boxed_message()},
        box_text=lambda _p, _s: BOX_TEXT,
        narrow=narrow,
    )
    assert rc == 0, lines
    assert len(runs()) == 2, "one run over the base, one after the picks"
    assert (repo / "accept.ran").is_file(), lines
    assert "check: red after the picks (1): check:old" in lines, lines
    assert "check: new red after the picks (0): none" in lines, lines


def test_all_a_box_accept_does_not_hide_a_new_red_gate(repo, tmp_path):
    narrow, _runs = fake_ci(tmp_path, [("check:new", "breaks.txt")])
    sha = new_lease_commit(repo, {"breaks.txt": "x\n"}, boxed_message())
    calls = Calls(repo)
    rc, lines = land_all(
        repo,
        [sha],
        calls,
        messages={sha: boxed_message()},
        box_text=lambda _p, _s: BOX_TEXT,
        narrow=narrow,
    )
    assert rc == 1, lines
    assert calls.ran == [], lines


def test_batch_a_gate_red_before_the_picks_does_not_withhold_any_tick(repo, tmp_path):
    gates, runs = fake_gates(tmp_path, rules=[("check:old", ["*"], True)], per_path=False)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 0, lines
    assert all(m[1].ran == FULL for m in made), lines
    assert "base: 1 gate(s) run over the pre-pick tree, 1 red: check:old" in lines, lines
    assert runs() == [["check:old"]] * 2, runs()
    assert any("1 red before the picks (check:old)" in line for line in lines), lines


def test_batch_a_gate_red_only_after_the_picks_withholds_the_ticks(repo, tmp_path):
    rules = [("check:old", ["*"], True), ("check:new", ["*"], "f2.txt")]
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    assert any("1 NEW red (check:new)" in line for line in lines), lines
    assert all(m[1].ran == [] for m in made), "both leases' paths select the new red gate"


# ---- review 3a7b96b5 (the land-lock fix) ----


def test_3a7b96b5_1_the_docstring_names_the_lock_over_the_whole_landing():
    doc = run.__doc__ or ""
    assert "runs again with the lock released" not in doc, "worklist a43284ad: the check holds it"
    assert "The land lock covers the whole landing" in doc
    assert "void" in doc


def test_3a7b96b5_3_a_gate_run_that_exits_124_itself_is_a_red_not_a_timeout(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path, red=["f2.txt"], red_rc=124)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    assert any(line.startswith("red: lease l2: new red: g:f2.txt") for line in lines), lines
    assert not any("timed out" in line for line in lines), lines
    assert made[0][1].ran == FULL, lines
    assert made[2][1].ran == FULL, lines


def test_3a7b96b5_4_a_take_whose_count_cannot_be_written_is_refused(repo):
    seq = run.land_lock_path(repo).with_name(run.LAND_SEQ)
    seq.mkdir()
    path, why = run.take_land_lock(repo, "lease1")
    assert path is None, "a take nobody can count must not hold the lock"
    assert str(seq) in why, why
    assert not run.land_lock_path(repo).exists(), "the refused take leaves no lock behind"


def test_3a7b96b5_4_control_a_counted_take_holds_the_lock(repo):
    path, why = run.take_land_lock(repo, "lease1")
    assert path is not None
    assert why == ""
    assert run._land_seq(repo) == 1
    path.unlink()


def test_batch_a_red_regenerated_output_blames_no_lease_and_opens_its_area(repo, tmp_path):
    """19330b09.1: the regenerated output alone turns a gate red. No lease's paths select that gate, so none is named red and all tick; the red opens an area, holds the marker and fails the batch."""
    registry_fixture(repo)
    rules = [("check:contract", [CONTRACT], [CONTRACT, "one"])]
    gates, runs = fake_gates(tmp_path, rules=rules, per_path=False)
    one = batch_lease(repo, "l1", {"contract/input.txt": "one\n"})
    two = batch_lease(repo, "l2", {"contract/other.txt": "two\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 1, lines
    assert runs() == [["check:contract"]] * 2, (
        "the base reads the predicted output's gate, then ONE run"
    )
    assert not any(line.startswith("red: lease") for line in lines), lines
    assert (one[1].ran, two[1].ran) == (FULL, FULL), lines
    assert "repair brief: area family:contract" in lines, lines
    assert any(line.startswith("leases: no lease of the batch selects") for line in lines), lines
    marker = marker_of(repo)
    assert marker["open_delta"] == {"check:contract": "family:contract"}, marker
    assert marker["sha"] == "", "an open area holds the green marker"


def test_control_a_green_regenerated_output_still_names_the_red_lease(repo, tmp_path):
    """Control for 19330b09.1: with the outputs green, the one red lease is named by its own gate."""
    registry_fixture(repo)
    gates, runs = fake_gates(tmp_path, red=["contract/new.txt"])
    one = batch_lease(repo, "l1", {"contract/input.txt": "one\n"})
    two = batch_lease(repo, "l2", {"contract/new.txt": "two\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 1, lines
    assert len(runs()) == 2, "the base and one run"
    assert any(line.startswith("red: lease l2: new red: g:contract/new.txt") for line in lines), (
        lines
    )
    assert not any(line.startswith("red: lease l1") for line in lines), lines
    assert one[1].ran == FULL, lines


def _landed(repo, lease_id, messages, paths):
    plan = run.LandPlan(repo, lease_id, [], [], {})
    item = run.BatchLease(plan, Calls(repo).steps())
    return run._Landed(item, run.Context(repo), messages, paths)


def test_batch_accepts_name_a_lease_whose_commits_change_no_path_red(repo):
    """19330b09.2: a lease that landed commits changing no path and names no accept command is red, since nothing can judge it."""
    lines: list[str] = []
    landed = [
        _landed(repo, "l1", [NONE_BOX], []),
        _landed(repo, "l2", [NONE_BOX], ["f2.txt"]),
    ]
    red, blind = run._batch_accepts(landed, run.Runner(lines.append), {"l1": [], "l2": ["f2.txt"]})
    assert list(red) == ["l1"], red
    assert "change no path" in red["l1"], red
    assert blind == {}


def test_batch_accepts_run_nothing_for_a_lease_that_is_not_judged(repo):
    """19330b09.3: a lease with no landed commit is left out of the judged set, so its accept commands do not run."""
    lines: list[str] = []
    message = NONE_BOX + "Land-Check: touch accept.ran\n"
    landed = [_landed(repo, "l1", [message], []), _landed(repo, "l2", [message], ["f2.txt"])]
    red, blind = run._batch_accepts(landed, run.Runner(lines.append), {})
    assert (red, blind) == ({}, {}), lines
    assert not (repo / "accept.ran").exists()
    red, blind = run._batch_accepts(landed, run.Runner(lines.append), {"l2": ["f2.txt"]})
    assert (red, blind) == ({}, {}), lines
    assert (repo / "accept.ran").is_file(), "control: a judged lease's accept command runs"


def test_batch_accepts_name_every_red_command_of_a_lease(repo):
    """Operator rule 2026-12-22: the loop left a lease at its first red or killed command, so its later ones stayed unread until the next landing."""
    lines: list[str] = []
    message = NONE_BOX + "Land-Check: exit 3\nLand-Check: touch later.ran\nLand-Check: exit 4\n"
    killed = NONE_BOX + "Land-Check: exit 137\nLand-Check: exit 5\n"
    landed = [_landed(repo, "l1", [message], ["f1.txt"]), _landed(repo, "l2", [killed], ["f2.txt"])]
    judged = {"l1": ["f1.txt"], "l2": ["f2.txt"]}
    red, blind = run._batch_accepts(landed, run.Runner(lines.append), judged)
    assert (repo / "later.ran").is_file(), lines
    assert red == {
        "l1": "check `exit 3` is red; check `exit 4` is red",
        "l2": "check `exit 5` is red",
    }, lines
    assert blind == {}, "a lease with a real red is red, whatever else was killed"
    only = [_landed(repo, "l3", [NONE_BOX + "Land-Check: exit 137\n"], ["f3.txt"])]
    red, blind = run._batch_accepts(only, run.Runner(lines.append), {"l3": ["f3.txt"]})
    assert red == {}, "CONTROL: a kill alone is no red"
    assert "exit 137" in blind["l3"], blind


# ---- #17ede5e7 (3): review-mark names the landed commit's test files with --test ----


def test_review_mark_passes_the_commit_test_file_with_test(repo):
    log = fake_worklist(repo)
    message = "fix: b\n\nFixes-Review: abc12345.1\nPR-TASK: 1"
    sha = new_lease_commit(repo, {"code.txt": "b\n", "tests/test_other.py": "x = 1\n"}, message)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha], {sha: message}), emit=lines.append, me="d778") == 0
    landed = sh(repo, "rev-parse", "HEAD")
    assert log.read_text().splitlines() == [
        "--review-mark d778 abc12345.1 fixed %s --test tests/test_other.py" % landed
    ]


def test_review_mark_offers_each_test_file_until_one_is_accepted(repo):
    """A worklist that accepts only `--test tests/test_b.py`: the first test file is refused, the second closes the finding."""
    script = repo / ".claude" / "hooks" / "stop" / "worklist.py"
    script.parent.mkdir(parents=True)
    log = repo / "marks.log"
    script.write_text(
        "import sys\nopen(%r, 'a').write(' '.join(sys.argv[1:]) + '\\n')\n"
        "sys.exit(0 if sys.argv[-2:] == ['--test', 'tests/test_b.py'] else 1)\n" % str(log),
        encoding="utf-8",
    )
    message = "fix: b\n\nFixes-Review: abc12345.1"
    files = {"tests/test_a.py": "a = 1\n", "tests/test_b.py": "b = 1\n"}
    sha = new_lease_commit(repo, files, message)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha], {sha: message}), emit=lines.append, me="d778") == 0
    landed = sh(repo, "rev-parse", "HEAD")
    assert [line.split(" --test ")[-1] for line in log.read_text().splitlines()] == [
        "tests/test_a.py",
        "tests/test_b.py",
    ]
    assert "step review-mark abc12345.1 %s rc=0 0s" % landed[:12] in lines


def test_control_a_refused_review_mark_with_every_test_tried_is_a_failed_step(repo):
    script = repo / ".claude" / "hooks" / "stop" / "worklist.py"
    script.parent.mkdir(parents=True)
    script.write_text("import sys\nsys.exit(2)\n", encoding="utf-8")
    message = "fix: b\n\nFixes-Review: abc12345.1"
    sha = new_lease_commit(repo, {"tests/test_a.py": "a = 1\n"}, message)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha], {sha: message}), emit=lines.append, me="d778") == 1
    assert any(line.startswith("step review-mark abc12345.1") and "rc=2" in line for line in lines)


def test_the_test_path_pattern_is_wl_reviews():
    """The land run's test-file pattern is the one `--review-mark --test` judges by, read from wl_review.py's own `_TEST_PATH_RE` assignment."""
    tree = ast.parse((paths.hooks_stop_dir() / "wl_review.py").read_text(encoding="utf-8"))
    found = [
        cast("Any", node.value).args[0].value
        for node in tree.body
        if isinstance(node, ast.Assign)
        and [getattr(t, "id", "") for t in node.targets] == ["_TEST_PATH_RE"]
        and isinstance(node.value, ast.Call)
    ]
    assert found == [run.TEST_PATH_RE.pattern]


def test_a_commit_already_picked_by_hand_is_skipped_not_picked_again(repo):
    """Finding #83c66e08: a batch plan resolved before the picks still names a lease commit a hand `cherry-pick -x` landed since."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b\n\nPR-TASK: 1")
    sh(repo, "cherry-pick", "-x", sha)
    live_commit(repo, {"code.txt": "c\n"}, "fix: c\n\nPR-TASK: 1")
    head = sh(repo, "rev-parse", "HEAD")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0
    assert sh(repo, "rev-parse", "HEAD") == head
    assert (repo / "code.txt").read_text() == "c\n"
    assert any("skip pick . %s" % sha[:12] in line for line in lines)
    assert not any(line.startswith("step pick") for line in lines)


def recording_worklist(root):
    """A `worklist.py` stand-in that appends each `--review-mark` argv to `marks.log` beside the checkout and exits 0; returns the log path."""
    log = root.parent / "marks.log"
    script = root / ".claude" / "hooks" / "stop" / "worklist.py"
    script.parent.mkdir(parents=True)
    script.write_text(
        "import json, sys\nopen(%r, 'a').write(json.dumps(sys.argv[1:]) + '\\n')\n" % str(log),
        encoding="utf-8",
    )
    return log


def test_a_hand_landed_commit_still_gets_its_review_findings_marked(repo):
    """d36bb928.1: a lease commit a hand `cherry-pick -x` landed is skipped, and its `Fixes-Review:` trailers are marked fixed against the hand pick's sha."""
    log = recording_worklist(repo)
    message = "fix: b\n\nFixes-Review: abc12345.1"
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    sh(repo, "cherry-pick", "-x", sha)
    by_hand = sh(repo, "rev-parse", "HEAD")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha], {sha: message}), emit=lines.append, me="d778") == 0
    assert any("skip pick . %s" % sha[:12] in line for line in lines), lines
    marks = [json.loads(line) for line in log.read_text().splitlines()]
    assert marks == [["--review-mark", "d778", "abc12345.1", "fixed", by_hand]], marks


def test_control_a_picked_commit_is_marked_once_against_its_own_landed_sha(repo):
    log = recording_worklist(repo)
    message = "fix: b\n\nFixes-Review: abc12345.1"
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha], {sha: message}), emit=lines.append, me="d778") == 0
    marks = [json.loads(line) for line in log.read_text().splitlines()]
    assert marks == [
        ["--review-mark", "d778", "abc12345.1", "fixed", sh(repo, "rev-parse", "HEAD")]
    ]


def test_control_a_short_sha_mention_does_not_skip_the_pick(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b\n\nPR-TASK: 1")
    live_commit(
        repo,
        {"doc.md": "intro\n" + REGION % "old2"},
        "docs: x\n\n(cherry picked from commit %s)" % sha[:12],
    )
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0
    assert lines == ["step pick %s rc=0 0s" % sha[:12]]


def test_a_finding_the_tests_do_not_close_is_marked_plain_after_every_test_is_refused(repo):
    """e96a1b85.2: with a test file in the commit and every `--test` refused, the plain mark is still tried."""
    script = repo / ".claude" / "hooks" / "stop" / "worklist.py"
    script.parent.mkdir(parents=True)
    script.write_text("import sys\nsys.exit(2 if '--test' in sys.argv else 0)\n", encoding="utf-8")
    sh(repo, "switch", "-q", "-c", "lease-t", "live")
    (repo / "code.txt").write_text("b\n")
    (repo / "test_code.py").write_text("x\n")
    sh(repo, "add", "--", "test_code.py")
    sh(
        repo,
        "commit",
        "-q",
        "-m",
        "fix: b\n\nFixes-Review: abc12345.1",
        "--",
        "code.txt",
        "test_code.py",
    )
    sha = sh(repo, "rev-parse", "HEAD")
    sh(repo, "switch", "-q", "live")
    lines: list[str] = []
    plan = plan_for(repo, [sha], {sha: sh(repo, "log", "-1", "--format=%B", sha)})
    assert run.execute(plan, emit=lines.append, me="d778") == 0
    assert any(line.startswith("step review-mark abc12345.1") and "rc=0" in line for line in lines)


# ---- the big-batch landing (operator rulings 2026-12-04): one cycle against a cached base ----
#
# A batch cost 21.7 minutes per completed lease: the narrow check ran the whole lane for a one-file change, a red union was bisected with one more full run per probe, a run killed by systemd-oomd read as a red of the lease, and a rerun under the land lock queued three batches for over an hour. The controls below hold the replacement: a cached base, one run of the touched gates, no bisect, a killed run UNJUDGED, no gate under the lock, one after-picks, the manifest committed, the red limit by area and the green marker.


def test_batch_on_a_cached_sha_runs_no_base_and_one_gate_run(repo, tmp_path):
    gates, runs = fake_gates(tmp_path)
    union = gate_ids("f1.txt", "f2.txt", "f3.txt")
    plant_marker(repo, known=dict.fromkeys(union, "ok"))
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 0, lines
    assert runs() == [union], "zero base runs and ONE run of the touched gates"
    assert "base: every touched gate has a cached status, so no base run is made" in lines, lines
    assert "0 base run(s) and 1 gate run(s) for 3 lease(s)" in lines[-1], lines
    assert all(m[1].ran == FULL for m in made), lines


def test_batch_base_runs_only_the_touched_gates_the_cache_lacks(repo, tmp_path):
    gates, runs = fake_gates(tmp_path)
    plant_marker(repo, known={"g:f1.txt": "ok", "g:unrelated.txt": "fail"})
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 0, lines
    assert runs() == [gate_ids("f2.txt"), gate_ids("f1.txt", "f2.txt")], "T minus known, then T"


def test_batch_a_cached_gate_touched_since_the_marker_runs_on_the_base_again(repo, tmp_path):
    rules = [("check:a", ["code.txt", "f1.txt"], False)]
    gates, runs = fake_gates(tmp_path, rules=rules, per_path=False)
    plant_marker(repo, known={"check:a": "ok"})
    live_commit(repo, {"code.txt": "moved\n"}, "feat: live moved an input of check:a")
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert runs() == [["check:a"], ["check:a"]], (
        "the stale cached gate is read again before the picks"
    )


def test_control_a_cached_gate_untouched_since_the_marker_is_not_run_again(repo, tmp_path):
    rules = [("check:a", ["code.txt", "f1.txt"], False)]
    gates, runs = fake_gates(tmp_path, rules=rules, per_path=False)
    plant_marker(repo, known={"check:a": "ok"})
    live_commit(repo, {"doc.md": "moved\n"}, "docs: live moved a file no gate reads")
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert runs() == [["check:a"]], "the cache holds one commit back, so only the cycle runs"


def test_batch_runs_after_picks_once_with_every_landed_writer(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    seen = []

    def after(_live, _me, **kw):
        seen.append(kw["agent"])
        return 0

    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], gates=gates, after=after)
    assert rc == 0, lines
    assert seen == [("agent-l1", "agent-l2", "agent-l3")], "ONE after-picks for the batch"
    assert [line for line in lines if line.startswith("step after-picks rc=")] == [
        "step after-picks rc=0 0s"
    ], lines


def test_batch_a_failed_after_picks_collects_no_lease(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], gates=gates, after=lambda _l, _m, **_kw: 1)
    assert rc == 1, lines
    assert all(m[1].ran == ["judge"] for m in made), lines
    assert "2 failed after the check (l1 l2)" in lines[-1], lines


def test_refused_rows_are_judged_against_every_writer_of_a_batch(tmp_path):
    fake_apply_ticks(tmp_path, MINE_ROW + "\napply-ticks: 1 row(s)", 1)
    lines: list[str] = []
    agents = ("agent-of-another-lease", "ada00a30fdb2f0e71")
    rc = run.after_picks(tmp_path, "d778", emit=lines.append, shard_check=NOOP_GATE, agent=agents)
    assert rc == 1, "a refused row of one of the batch's own writers fails the step"
    fake_apply_ticks(tmp_path, OTHER_ROW + "\napply-ticks: 1 row(s)", 1)
    rc = run.after_picks(tmp_path, "d778", emit=lines.append, shard_check=NOOP_GATE, agent=agents)
    assert rc == 0, lines


def test_batch_commits_the_placed_shard_manifest_before_the_gates_run(repo, tmp_path, monkeypatch):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    npm = bin_dir / "npm"
    npm.write_text(
        "#!/bin/sh\nmkdir -p .ci/config/shards && echo placed > .ci/config/shards/$4.json\n"
    )
    npm.chmod(0o755)
    monkeypatch.setenv("PATH", "%s:%s" % (bin_dir, os.environ["PATH"]))
    hint = "x runs in no CI job. Place it on the lightest leg: npm run shard:place -- unit-lane"
    shard = gate_script(tmp_path, hint, red_runs=1)
    gates, runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"tests/new.test.ts": "x\n"})
    rc, lines = land_batch([one[0]], gates=gates, shard_check=shard)
    assert rc == 0, lines
    manifest = ".ci/config/shards/unit-lane.json"
    assert "step commit shard manifest rc=0 0s" in lines, lines
    assert sh(repo, "status", "--porcelain", "--", manifest) == "", "the land commits the manifest"
    assert sh(repo, "log", "-1", "--format=%s", "--", manifest).startswith(
        "chore(land): place new tests on their shards after lease batch l1"
    )
    assert "PR-TASK: 1" in sh(repo, "log", "-1", "--format=%B", "--", manifest)
    assert runs()[-1] == gate_ids(manifest, "tests/new.test.ts"), (
        "the gate run judges the tree with the manifest committed"
    )
    assert marker_of(repo)["sha"] == sh(repo, "rev-parse", "HEAD")


def test_batch_runs_every_gate_under_the_land_lock(repo, tmp_path):
    lock = run.land_lock_path(repo)
    gates, runs = fake_gates(tmp_path, lock=str(lock), red=["f2.txt"], kill_when="f1.txt", kills=1)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    held = [row["lock"] for row in runs.rows() if row["mode"] == "run"]
    assert held == [True, True, True], "the base, the run and its rerun: all under the lock"
    assert made[0][1].lock_seen == [True], "control: the tail runs under the lock"
    assert not lock.exists()


def test_batch_a_lease_in_an_open_area_is_deferred_with_its_area_line(repo, tmp_path):
    rules = [("check:area", ["f2.txt"], True)]
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False)
    plant_marker(repo, sha="", open_delta={"check:area": "family:area"})
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 1, lines
    held = [line for line in lines if line.startswith("deferred: lease l2")]
    assert held, lines
    assert "touches the open area family:area (gate(s) check:area)" in held[0], held
    assert not (repo / "f2.txt").exists(), "the held lease is not picked"
    assert not any(line.startswith("step picks l2") for line in lines), lines
    assert (one[1].ran, two[1].ran) == (FULL, []), "landing goes on for the lease outside the area"
    marker = marker_of(repo)
    assert marker["open_delta"] == {"check:area": "family:area"}, "still red, so still open"
    assert marker["sha"] == "", "a held lease and an open area keep the marker where it was"


# ---- worklist #e56c7d4e: an open area whose gate is green on the tip is closed before the batch defers on it ----
#
# Batch 8 of 2026-12-09 deferred 22 leases on family:ci-account (check:ci-account-backup) although that gate exited 0 on the tip: its repair lease landed directly with `land <id> --all`, which never reads the marker, and only a batch repair run used to close an area.


def test_batch_an_open_area_green_on_the_tip_is_closed_before_it_defers(repo, tmp_path):
    rules = [("check:area", ["f2.txt"], ["f2.txt", "bad"])]
    gates, runs = fake_gates(tmp_path, rules=rules, per_path=False)
    plant_marker(repo, sha="", open_delta={"check:area": "family:area"})
    head = sh(repo, "rev-parse", "HEAD")
    two = batch_lease(repo, "l2", {"f2.txt": "good\n"})
    rc, lines = land_batch([two[0]], gates=gates)
    assert not any(line.startswith("deferred:") for line in lines), lines
    assert (
        "recheck: the open area family:area read again at %s: check:area ok (run rc=0); closed, its leases land"
        % head[:12]
        in lines
    ), lines
    assert runs()[0] == ["check:area"], "the recheck is the first gate run, before any pick"
    assert any(line.startswith("step picks l2 rc=0") for line in lines), lines
    assert (repo / "f2.txt").exists(), "the lease the area held is picked"
    assert rc == 0, lines
    assert marker_of(repo)["open_delta"] == {}, "the area is closed in the marker"


def test_control_an_open_area_still_red_on_the_tip_stays_open_and_defers(repo, tmp_path):
    _write(repo, "f2.txt", "bad\n")
    sh(repo, "add", "--", "f2.txt")
    sh(repo, "commit", "-q", "-m", "feat: the red state", "--", "f2.txt")
    rules = [("check:area", ["f2.txt", "f3.txt"], ["f2.txt", "bad"])]
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False)
    plant_marker(repo, sha="", open_delta={"check:area": "family:area"})
    three = batch_lease(repo, "l3", {"f3.txt": "x\n"})
    rc, lines = land_batch([three[0]], gates=gates)
    assert rc == 1, lines
    assert any(
        line.startswith("recheck: the open area family:area read again at")
        and "check:area red" in line
        and "still open" in line
        for line in lines
    ), lines
    held = [line for line in lines if line.startswith("deferred: lease l3")]
    assert held, lines
    assert "touches the open area family:area" in held[0], lines
    assert not (repo / "f3.txt").exists()
    assert marker_of(repo)["open_delta"] == {"check:area": "family:area"}, "still red, still open"


def test_control_an_open_area_holding_no_lease_is_not_read_again(repo, tmp_path):
    rules = [("check:area", ["f2.txt"], ["f2.txt", "bad"])]
    gates, runs = fake_gates(tmp_path, rules=rules, per_path=False)
    plant_marker(repo, sha="", open_delta={"check:area": "family:area"})
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    _rc, lines = land_batch([one[0]], gates=gates)
    assert not any(line.startswith("recheck:") for line in lines), lines
    assert runs() == [["check:area"]], "only the batch's own gate run after the picks reads it"


def test_batch_a_queue_repair_mark_admits_its_lease_into_the_open_area(repo, tmp_path, monkeypatch):
    rules = [("check:area", ["f2.txt"], True)]
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False)
    plant_marker(repo, sha="", open_delta={"check:area": "family:area"})
    monkeypatch.setenv(run.LAND_REPAIR_ENV, json.dumps({"l2": "family:area"}))
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    _rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert not any(line.startswith("deferred:") for line in lines), lines
    assert any(line.startswith("step picks l2 rc=0") for line in lines), lines
    assert any("lease l2 is the repair of family:area" in line for line in lines), lines
    assert (repo / "f2.txt").exists(), "the marked lease is picked, as with the trailer"


def _queue_repair(repo, lease_id, area):
    land_queue = importlib.import_module("rediacc_ci.dev.land_queue")
    common = repo / ".git"
    land_queue.enqueue(
        common,
        [lease_id],
        "me",
        None,
        spawn=lambda _c: None,
        repair=area,
        trailers=lambda _c, _i: set(),
        resolved=lambda *_a: "",
        shared=lambda *_a: [],
        empty=lambda *_a: [],
    )


def test_batch_by_hand_admits_a_lease_whose_queue_entry_carries_repair(repo, tmp_path):
    rules = [("check:area", ["f2.txt"], True)]
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False)
    plant_marker(repo, sha="", open_delta={"check:area": "family:area"})
    _queue_repair(repo, "l2", "family:area")
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    _rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert not any(line.startswith("deferred:") for line in lines), lines
    assert any("lease l2 is the repair of family:area" in line for line in lines), lines
    assert (repo / "f2.txt").exists()


def test_control_batch_by_hand_defers_a_plain_lease_in_the_open_area_beside_a_repair_entry(
    repo, tmp_path
):
    rules = [("check:area", ["f2.txt", "f3.txt"], True)]
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False)
    plant_marker(repo, sha="", open_delta={"check:area": "family:area"})
    _queue_repair(repo, "l2", "family:area")
    three = batch_lease(repo, "l3", {"f3.txt": "x\n"})
    _rc, lines = land_batch([three[0]], gates=gates)
    held = [line for line in lines if line.startswith("deferred: lease l3")]
    assert held, lines
    assert "touches the open area family:area" in held[0], held


def test_batch_a_mangled_queue_repair_mark_refuses_before_any_pick(repo, monkeypatch):
    monkeypatch.setenv(run.LAND_REPAIR_ENV, "l2=family:area")
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one[0]])
    assert rc == 1, lines
    assert any(line.startswith("refused: REDIACC_LAND_REPAIR is not JSON") for line in lines), lines
    assert not (repo / "f1.txt").exists()
    assert run.flagged_repairs("") == {}
    with pytest.raises(ValueError, match="non-empty strings"):
        run.flagged_repairs('{"l2": ""}')


def test_control_without_an_open_area_the_same_lease_lands(repo, tmp_path):
    rules = [("check:area", ["f2.txt"], True)]
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 0, lines
    assert (one[1].ran, two[1].ran) == (FULL, FULL), "red before the picks is nobody's new red"
    assert marker_of(repo)["sha"] == sh(repo, "rev-parse", "HEAD")


def test_batch_a_land_repair_lease_lands_into_its_open_area_and_closes_it(repo, tmp_path):
    _write(repo, "f2.txt", "bad\n")
    sh(repo, "add", "--", "f2.txt")
    sh(repo, "commit", "-q", "-m", "feat: the red state", "--", "f2.txt")
    rules = [("check:area", ["f2.txt"], ["f2.txt", "bad"])]
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False)
    plant_marker(repo, sha="", open_delta={"check:area": "family:area"})
    briefs = run.marker_path(repo).with_name(run.BRIEFS_DIR)
    briefs.mkdir()
    (briefs / "family-area.md").write_text("repair brief: area family:area\n")
    fix = batch_lease(repo, "l1", {"f2.txt": "good\n"}, NONE_BOX + "Land-Repair: family:area\n")
    rc, lines = land_batch([fix[0]], gates=gates)
    assert rc == 0, lines
    assert not any(line.startswith("deferred:") for line in lines), lines
    assert fix[1].ran == FULL, lines
    marker = marker_of(repo)
    assert marker["open_delta"] == {}, "the gate read green, so its area is closed"
    assert marker["sha"] == sh(repo, "rev-parse", "HEAD"), "nothing open, nothing held: it advances"
    assert not (briefs / "family-area.md").exists(), "the brief of a closed area is removed"


def test_batch_a_red_delta_prints_and_writes_one_brief_per_area_and_holds_the_marker(
    repo, tmp_path
):
    gates, _runs = fake_gates(tmp_path, red=["f2.txt"])
    head = sh(repo, "rev-parse", "HEAD")
    plant_marker(repo, sha=head, known={"g:code.txt": "ok"})
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    assert "repair brief: area family:f2.txt" in lines, lines
    assert "gates: g:f2.txt" in lines, lines
    assert "findings g:f2.txt: key:g:f2.txt" in lines, "the finding keys of the report file"
    assert "leases: l2" in lines, lines
    assert "files: f2.txt" in lines, lines
    assert "rerun: npm run ci -- --only g:f2.txt" in lines, lines
    assert "repair lease trailer: Land-Repair: family:f2.txt" in lines, lines
    brief = run.marker_path(repo).with_name(run.BRIEFS_DIR) / "family-f2.txt.md"
    assert "rerun: npm run ci -- --only g:f2.txt" in brief.read_text()
    marker = marker_of(repo)
    assert marker["sha"] == head, "an open delta keeps the marker on the last green commit"
    assert marker["known"] == {"g:code.txt": "ok"}, marker
    assert marker["open_delta"] == {"g:f2.txt": "family:f2.txt"}, marker
    assert "green marker held at %s" % head[:12] in lines[-1], lines


def test_control_a_green_batch_advances_the_marker_with_what_it_read(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 0, lines
    marker = marker_of(repo)
    assert marker == {
        "sha": sh(repo, "rev-parse", "HEAD"),
        "known": {"g:f1.txt": "ok", "g:f2.txt": "ok"},
        "open_delta": {},
        "base_sha": "",
        "base_known": {},
    }, "a moved green pair is the newer one, so the base pair is cleared"
    assert "green marker at %s" % marker["sha"][:12] in lines[-1], lines


def test_batch_a_killed_gate_run_reads_unjudged_and_reruns_only_the_unfinished_gates(
    repo, tmp_path
):
    """The run and its one rerun are both killed (as systemd-oomd does): the gates that settled keep their verdicts, the lease whose gate never settled is UNJUDGED, not red, and no third run is made."""
    gates, runs = fake_gates(tmp_path, kill_when="f1.txt", kills=2)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    union = gate_ids("f1.txt", "f2.txt", "f3.txt")
    assert runs() == [union, union, gate_ids("f2.txt", "f3.txt")], (
        "base, run, ONE rerun of the rest"
    )
    assert not any(line.startswith("red: lease") for line in lines), lines
    unjudged = [line for line in lines if line.startswith("unjudged: lease")]
    assert len(unjudged) == 1, lines
    assert unjudged[0].startswith("unjudged: lease l3: UNJUDGED: no verdict for g:f3.txt"), unjudged
    assert "npm run ci -- --only g:f3.txt" in unjudged[0], unjudged
    assert [m[1].ran for m in made] == [FULL, FULL, []], lines
    assert (repo / "f3.txt").is_file(), "its picks stay landed"
    marker = marker_of(repo)
    assert marker["sha"] == "", "an unjudged lease holds the green marker where it was"
    assert marker["base_sha"] == sh(repo, "rev-parse", "HEAD"), "the reading is at the judged HEAD"
    assert marker["base_known"] == {}, (
        "the picks moved every pre-pick reading, and g:f1.txt and g:f2.txt settled in killed runs: none is kept"
    )
    assert "1 unjudged (l3)" in lines[-1], lines


def test_control_a_gate_run_killed_once_is_finished_by_its_one_rerun(repo, tmp_path):
    gates, runs = fake_gates(tmp_path, kill_when="f1.txt", kills=1)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 0, lines
    assert runs()[2] == gate_ids("f2.txt", "f3.txt"), "the finished gate is not run again"
    assert all(m[1].ran == FULL for m in made), lines
    assert any("UNJUDGED, not red" in line and "run once more" in line for line in lines), lines


def test_batch_a_killed_run_with_no_report_file_blames_no_lease(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path, kill_when="f1.txt", kills=2, report=False)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    plant_marker(repo, known=dict.fromkeys(gate_ids("f1.txt", "f2.txt"), "ok"))
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    assert not any(line.startswith("red: lease") for line in lines), lines
    assert len([line for line in lines if line.startswith("unjudged: lease")]) == 2, lines
    assert all(m[1].ran == [] for m in made), lines


def test_batch_gates_touched_by_a_foreign_commit_during_the_run_go_to_the_next_batch(
    repo, tmp_path
):
    rules = [("check:f", ["foreign.txt", "f1.txt"], False), ("check:g", ["f2.txt"], False)]
    hook = (
        "cd %s && echo x > foreign.txt && git add -- foreign.txt && "
        "git commit -q -m 'feat: a commit of another session' -- foreign.txt" % repo
    )
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False, hook=hook, hook_when="f1.txt")
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 1, lines
    moved = [line for line in lines if line.startswith("note: HEAD moved")]
    assert moved, lines
    assert "gate(s) check:f" in moved[0], moved
    assert "go to the next batch" in moved[0], moved
    assert "check:g" not in moved[0], "the gate the foreign diff does not touch keeps its verdict"
    assert (one[1].ran, two[1].ran) == ([], FULL), lines
    assert any(line.startswith("unjudged: lease l1") for line in lines), lines
    assert not any(line.startswith("red: lease") for line in lines), lines


def _closing_hook(repo, tmp_path, open_delta, foreign=False):
    """A shell hook that writes the green marker with `open_delta` while the batch's gate run is going, as the drainer's tip re-check or another land does with the land lock released; with `foreign`, a commit touching `foreign.txt` lands first."""
    closed = tmp_path / "closed-marker.json"
    closed.write_text(json.dumps({"sha": "", "known": {}, "open_delta": open_delta}))
    hook = "cp %s %s" % (closed, run.marker_path(repo))
    if foreign:
        hook = (
            "cd %s && echo x > foreign.txt && git add -- foreign.txt && "
            "git commit -q -m 'chore: a commit of another land' -- foreign.txt && %s" % (repo, hook)
        )
    return hook


def test_a3e47bf8_an_area_closed_during_the_run_stays_closed_after_the_batch_marker_write(
    repo, tmp_path
):
    """Worklist #a3e47bf8: on 2026-12-08 the drainer's tip re-check closed an area while a batch ran, and the batch wrote the marker it had read at its start, so the area was held open again and the next batch deferred 11 leases on it. The batch's own read of the gate is UNJUDGED here (a commit of another land touched it), so nothing this batch saw may reopen it."""
    rules = [("check:a", ["f1.txt"], False), ("check:x", ["x.txt", "foreign.txt"], False)]
    hook = _closing_hook(repo, tmp_path, {}, foreign=True)
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False, hook=hook, hook_when="f1.txt")
    plant_marker(repo, sha="", open_delta={"check:x": "family:x"})
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert any(line.startswith("note: HEAD moved") and "check:x" in line for line in lines), lines
    assert marker_of(repo)["open_delta"] == {}, (
        "the close written after the batch read the marker survives its write",
        lines,
    )
    assert rc == 0, lines


def test_a3e47bf8_an_area_opened_by_another_land_during_the_run_stays_open(repo, tmp_path):
    rules = [("check:a", ["f1.txt"], False)]
    hook = _closing_hook(repo, tmp_path, {"check:y": "family:y"})
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False, hook=hook, hook_when="f1.txt")
    plant_marker(repo, sha="")
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    marker = marker_of(repo)
    assert marker["open_delta"] == {"check:y": "family:y"}, (marker, lines)
    assert marker["sha"] == "", "an area is open, so the green sha does not move"
    assert rc == 0, lines


def test_a3e47bf8_control_an_area_this_batch_read_red_stays_open_over_a_concurrent_close(
    repo, tmp_path
):
    rules = [("check:a", ["f1.txt"], False), ("check:x", ["x.txt"], True)]
    hook = _closing_hook(repo, tmp_path, {})
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False, hook=hook, hook_when="f1.txt")
    plant_marker(repo, sha="", open_delta={"check:x": "family:x"})
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert marker_of(repo)["open_delta"] == {"check:x": "family:x"}, (
        "this batch re-ran the gate red, so its area stays open",
        lines,
    )
    assert one[1].ran == FULL, lines
    assert rc == 0, lines


def test_batch_a_commit_during_the_base_run_drops_only_the_gates_its_diff_touches(repo, tmp_path):
    """Finding #c7e95c85: a commit landing in the checkout while the base ran (land-next3: 100 gates, land-next4: 27) dropped the WHOLE base, so every red after the picks, a red the base had read too, went UNJUDGED as if the run had been killed. Only the gates the foreign diff selects lose their base reading now."""
    rules = [("check:f", ["foreign.txt", "f1.txt"], True), ("check:k", ["f2.txt"], True)]
    hook = (
        "cd %s && echo x > foreign.txt && git add -- foreign.txt && "
        "git commit -q -m 'chore: a tick of the lead' -- foreign.txt" % repo
    )
    gates, runs = fake_gates(
        tmp_path, rules=rules, per_path=False, hook=hook, hook_when=str(repo / "code.txt")
    )
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 1, lines
    assert len(runs()) == 2, "the base run moved HEAD; the base is not run again"
    moved = [line for line in lines if line.startswith("base: another land moved")]
    assert moved, lines
    assert "check:f" in moved[0], moved
    assert "check:k" not in moved[0], moved
    check = [line for line in lines if line.startswith("check: ")][-1]
    assert "1 red before the picks (check:k)" in check, check
    assert two[1].ran == FULL, "a red the base read too withholds nobody"
    unjudged = [line for line in lines if line.startswith("unjudged: lease l1")]
    assert unjudged, lines
    assert "killed" not in unjudged[0], "the run finished; its cause is named, not a kill"
    assert "no base reading" in unjudged[0], unjudged
    assert not any(line.startswith("red: lease") for line in lines), lines


def test_batch_a_commit_during_the_base_run_whose_diff_cannot_be_selected_drops_every_reading(
    repo, tmp_path, monkeypatch
):
    """When the foreign diff cannot be mapped to gates, every base reading is dropped and the note names the cause, so a red the base read too reads UNJUDGED."""
    rules = [("check:f", ["foreign.txt", "f1.txt"], True), ("check:k", ["f2.txt"], True)]
    hook = (
        "cd %s && echo x > foreign.txt && git add -- foreign.txt && "
        "git commit -q -m 'chore: a tick of the lead' -- foreign.txt" % repo
    )
    gates, _runs = fake_gates(
        tmp_path, rules=rules, per_path=False, hook=hook, hook_when=str(repo / "code.txt")
    )

    real_diff = run._diff_paths

    def cannot_diff(live, old, new="HEAD"):
        if old == new:
            return real_diff(live, old, new)
        raise run.SelectError("cannot diff the moved paths")

    monkeypatch.setattr(run, "_diff_paths", cannot_diff)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 1, lines
    assert "base: cannot diff the moved paths; the whole base reading is dropped" in lines, lines
    moved = [line for line in lines if line.startswith("base: another land moved")]
    assert moved, lines
    assert "check:f" in moved[0], moved
    assert "check:k" in moved[0], moved
    assert "lose their base reading" in moved[0], moved
    assert two[1].ran == [], "the red the base read too is unjudged, not ticked"
    assert any(line.startswith("unjudged: lease l2") for line in lines), lines


def test_control_a_quiet_base_run_judges_both_reds_as_known(repo, tmp_path):
    rules = [("check:f", ["foreign.txt", "f1.txt"], True), ("check:k", ["f2.txt"], True)]
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 0, lines
    assert (one[1].ran, two[1].ran) == (FULL, FULL), lines


def test_batch_a_dirty_overlap_is_named_before_any_run_and_defers_that_lease(repo, tmp_path):
    gates, runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    _write(repo, "f2.txt", "another session's uncommitted work\n")
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 1, lines
    stop = "stop: dirty overlap between the checkout and the planned picks: f2.txt (lease l2)"
    assert stop in lines, lines
    assert lines.index(stop) < min(n for n, line in enumerate(lines) if line.startswith("base:"))
    assert not any(line.startswith("step picks l2") for line in lines), lines
    assert (repo / "f2.txt").read_text().startswith("another session"), (
        "the dirty file is untouched"
    )
    assert (one[1].ran, two[1].ran) == (FULL, []), lines
    assert runs() == [gate_ids("f1.txt")] * 2, "the deferred lease's gates are not run"
    assert "1 lease(s) landed, 1 deferred (l2)" in lines[-1], lines


def test_batch_removes_a_stale_index_lock_once_with_a_note(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    lock = repo / ".git" / "index.lock"
    lock.write_text("")
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    notes = [line for line in lines if line.startswith("note: removed index lock")]
    assert len(notes) == 1, lines
    assert "stale (0 bytes" in notes[0], notes
    assert not lock.exists()


def test_batch_a_held_index_lock_stops_the_batch_before_any_run(repo, tmp_path, monkeypatch):
    gates, runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    head = sh(repo, "rev-parse", "HEAD")
    lock = repo / ".git" / "index.lock"
    lock.write_text("")
    monkeypatch.setattr(run, "_index_holders", lambda _cwd: [4242])
    monkeypatch.setattr(run, "SLEEP", lambda _s: None)
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 1, lines
    assert any(
        line.startswith("stop: index lock") and "live git process 4242" in line for line in lines
    ), lines
    assert lock.exists(), "a lock a live git holds is never removed"
    assert sh(repo, "rev-parse", "HEAD") == head
    # The selects are read before the land lock (working-tree design 4) and change nothing; no gate runs.
    assert runs() == [], "nothing ran: no gate"
    assert all(row["mode"] == "select" for row in runs.rows()), runs.rows()
    lock.unlink()


def test_batch_a_dirty_generator_input_defers_the_lease_that_would_regenerate(repo, tmp_path):
    """The generate step refuses an uncommitted input after the picks, with the batch landed and unchecked; the preflight names it before any pick and defers only the lease whose picks would run that generator."""
    registry_fixture(repo)
    gates, runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"contract/input.txt": "one\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    _write(repo, "contract/other.txt", "half an edit of another session\n")
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 1, lines
    stop = "stop: dirty generator input: contract/other.txt (lease l1)"
    assert stop in lines, lines
    assert lines.index(stop) < min(n for n, line in enumerate(lines) if line.startswith("base:"))
    assert not any(line.startswith("step picks l1") for line in lines), lines
    assert (one[1].ran, two[1].ran) == ([], FULL), "the lease no dirty input concerns still lands"
    assert "step generate rc=0 0s" in lines, lines
    assert runs() == [gate_ids("f2.txt")] * 2, runs()


def test_batch_a_dirty_input_of_a_cascade_round_defers_the_lease(repo, tmp_path):
    """Review 75aa50c5 follow-up: the pick changes only `first`'s input, round 2 would run `second` (it reads `first`'s output) and stop on the uncommitted `mid/dirty.txt`; the preflight read only the picks' direct inputs, so the lease landed with the generate step stopped."""
    cascade_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"src/in.txt": "lease\n"})
    _write(repo, "mid/dirty.txt", "half-edited\n")
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 1, lines
    assert "stop: dirty generator input: mid/dirty.txt (lease l1)" in lines, lines
    assert not any(line.startswith("step picks l1") for line in lines), lines
    assert one[1].ran == [], lines


def test_control_batch_a_clean_cascade_still_lands_the_lease(repo, tmp_path):
    cascade_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"src/in.txt": "lease\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert not any(line.startswith("stop: dirty generator input") for line in lines), lines
    assert (repo / "out/doc.txt").read_text() == "gen:gen:lease\n"


def test_batch_an_accept_command_runs_in_the_package_directory_of_the_lease(repo, tmp_path):
    """The accept command names a path relative to its package (`src/x.txt`), as a box's `npx vitest run src/...` does; it runs in the one package directory that holds the lease's changed file and that path."""
    _write(repo, "pkg/a/package.json", "{}\n")
    sh(repo, "add", "--", "pkg/a/package.json")
    sh(repo, "commit", "-q", "-m", "chore: a package", "--", "pkg/a/package.json")
    gates, _runs = fake_gates(tmp_path)
    message = NONE_BOX + "Land-Check: test -f src/x.txt\n"
    one = batch_lease(repo, "l1", {"pkg/a/src/x.txt": "x\n"}, message)
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert "cwd: %s" % (repo / "pkg" / "a") in lines, lines
    assert "step check l1 test -f src/x.txt rc=0 0s" in lines, lines


def test_control_an_accept_command_with_its_own_cd_runs_from_the_checkout_root(repo, tmp_path):
    _write(repo, "pkg/a/package.json", "{}\n")
    sh(repo, "add", "--", "pkg/a/package.json")
    sh(repo, "commit", "-q", "-m", "chore: a package", "--", "pkg/a/package.json")
    gates, _runs = fake_gates(tmp_path)
    message = NONE_BOX + "Land-Check: cd pkg/a && test -f src/x.txt\n"
    one = batch_lease(repo, "l1", {"pkg/a/src/x.txt": "x\n"}, message)
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines


def test_batch_a_touched_set_that_cannot_be_read_refuses_before_any_pick(repo, tmp_path):
    gates, runs = fake_gates(tmp_path, select_rc=2)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 1, lines
    assert any(line.startswith("refused:") and "nothing was picked" in line for line in lines), (
        lines
    )
    assert sh(repo, "rev-parse", "HEAD") == head
    assert runs() == []
    assert not run.land_lock_path(repo).exists()


def test_read_report_keeps_settled_gates_and_never_invents_an_end():
    rows = [
        {"t": "run", "v": run.REPORT_VERSION, "planned": ["g:a", "g:b", "g:c"]},
        {"t": "gate", "id": "g:a", "status": "ok", "findings": None},
        {"t": "gate", "id": "g:b", "status": "fail", "findings": ["k1"]},
    ]
    text = "\n".join(json.dumps(row) for row in rows) + '\n{"t":"gate","id":"g:c","sta'
    assert run.read_report(text) == ({"g:a": "ok", "g:b": "fail"}, {"g:b": ("k1",)}, False)
    whole = text.rsplit("\n", 1)[0] + "\n" + json.dumps({"t": "end", "exitCode": 1, "wallMs": 9})
    assert run.read_report(whole)[2] is True, "control: the end row is read"
    assert run.read_report("")[0] is None
    assert run.read_report(json.dumps({"t": "run", "v": run.REPORT_VERSION + 1}))[0] is None
    assert run.read_report(json.dumps(rows[1]))[0] is None, (
        "gate rows with no run row are no report"
    )


def test_the_runner_commands_of_a_batch_are_the_touched_print_and_the_only_run():
    assert run.GATES.select.endswith("--narrow --touched --print --json")
    assert run.GATES.only == "REDIACC_SCOPE_CPU_WEIGHT=1000 REDIACC_RUN_WEIGHT=16 npm run ci --"
    assert run.GATES.pinned.startswith(
        "REDIACC_SCOPE_CPU_WEIGHT=1000 REDIACC_RUN_WEIGHT=16 python3 "
    ), run.GATES.pinned
    assert run.GATES.receipts == "npx tsx scripts/ci-runner/trace-receipt.ts --valid --json", (
        "the live runner reads the receipts; the empty stand-in is a test's alone"
    )
    assert "--batch-all" in lease.LAND_HELP
    for word in ("rediacc-land-green.json", "UNJUDGED", "Land-Repair:", "no bisect"):
        assert word in lease.LAND_HELP, word


# ---- findings #22bf8a71 #e266e2b6 #7acd0fb1 and the operator ruling #d0255524 (incident #b69d4981) ----

PERSON = "lead@rediacc.test"
WRITER = "writer@rediacc.test"
SPIKE = "spike@example.invalid"
LAND_ARGV = ("worktree", "land")


def identity(root, email):
    """The checkout commits under `email` from here on; the commits made before keep the identity they had."""
    sh(root, "config", "user.email", email)
    sh(root, "config", "user.name", email.split("@", maxsplit=1)[0])


def test_22bf8a71_a_fixture_author_is_reset_to_the_checkout_identity_with_a_note(repo):
    """A lease cut before the author fix carries `spike@example.invalid` commits: the pick lands under the checkout's own identity and its body says so."""
    identity(repo, SPIKE)
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b\n\nPR-TASK: 1")
    identity(repo, PERSON)
    lines: list[str] = []
    ctx = run.Context(repo)
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, ctx=ctx) == 0, lines
    assert sh(repo, "log", "-1", "--format=%ae") == PERSON
    body = sh(repo, "log", "-1", "--format=%B")
    assert "cherry picked from commit %s" % sha in body
    assert SPIKE in body, "the note line names the identity the lease commit carried"
    assert body.splitlines()[0] == "feat: b"
    assert "step reauthor . %s rc=0 0s" % sha[:12] in lines, lines
    assert ctx.landed == [(sha, sh(repo, "rev-parse", "HEAD"))], "the landed sha is the amended one"
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""


def test_22bf8a71_control_a_person_author_is_kept(repo):
    identity(repo, WRITER)
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b\n\nPR-TASK: 1")
    identity(repo, PERSON)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0, lines
    assert sh(repo, "log", "-1", "--format=%ae") == WRITER
    assert lines == ["step pick %s rc=0 0s" % sha[:12]]


def test_22bf8a71_the_fixture_domain_is_the_commit_policy_hooks():
    """The land reads a fixture identity by the rule the `commit-msg` hook refuses one by."""
    source = paths.from_root(".claude", "rediacc_hooks", "git", "githooks.py").read_text()
    found = re.search(r'^FIXTURE_DOMAIN = "([^"]+)"$', source, re.MULTILINE)
    assert found, "githooks.py names its fixture domain"
    assert found.group(1) == run.FIXTURE_DOMAIN


def sub_chain(sub, rows):
    """Plain commits on one side branch of `sub`, oldest first, each `(author email, {name: text})`; returns their shas."""
    sh(sub, "switch", "-q", "-c", "lease-chain", "live")
    shas = []
    for email, files in rows:
        identity(sub, email)
        for name, text in files.items():
            _write(sub, name, text)
        sh(sub, "add", "--", *files)
        sh(sub, "commit", "-q", "-m", "feat(account): x\n\nPR-TASK: 1", "--", *files)
        shas.append(sh(sub, "rev-parse", "HEAD"))
    sh(sub, "switch", "-q", "live")
    return shas


def test_22bf8a71_a_fixture_author_inside_a_submodule_sequence_is_reset_in_place(
    repo, account, monkeypatch
):
    shas = sub_chain(
        account,
        [(WRITER, {"a.txt": "a\n"}), (SPIKE, {"b.txt": "b\n"}), (WRITER, {"c.txt": "c\n"})],
    )
    identity(account, PERSON)
    monkeypatch.setattr(run, "_land_gitlink", lambda *_a: True)
    lines: list[str] = []
    assert run.execute(account_plan(repo, account, shas), emit=lines.append) == 0, lines
    assert sh(account, "log", "-3", "--reverse", "--format=%ae").splitlines() == [
        WRITER,
        PERSON,
        WRITER,
    ]
    bodies = sh(account, "log", "-3", "--reverse", "--format=%B%x00").split("\0")
    for sha, body in zip(shas, bodies, strict=False):
        assert "cherry picked from commit %s" % sha in body
    assert "step reauthor %s %s rc=0 0s" % (ACCOUNT, shas[1][:12]) in lines, lines


def policy_hook(tmp_path):
    """The account fixture's `commit-msg` refuses a fixture author, as the commit policy does in a real checkout."""
    hook = tmp_path / "nohooks" / "commit-msg"
    hook.write_text(
        "#!/bin/sh\n"
        'case "$(git var GIT_AUTHOR_IDENT)" in\n'
        "  *.invalid\\>*) echo \"commit-policy: this commit's author is a test fixture's identity\" >&2; exit 1;;\n"
        "esac\n"
    )
    hook.chmod(0o755)


def test_22bf8a71_a_migration_pick_of_a_fixture_author_lands_under_the_checkout_identity(
    repo, account, tmp_path, monkeypatch
):
    """land-next.log, lease 292: the migration pick commits through the hooks with the lease commit's author, and the commit policy refused `spike@example.invalid`."""
    sha = migration_commit(account, "0003_beta")
    identity(account, PERSON)
    policy_hook(tmp_path)
    monkeypatch.setattr(run, "_land_gitlink", lambda *_a: True)
    lines: list[str] = []
    assert run.execute(account_plan(repo, account, [sha]), emit=lines.append) == 0, lines
    assert sh(account, "log", "-1", "--format=%ae") == PERSON
    body = sh(account, "log", "-1", "--format=%B")
    assert "cherry picked from commit %s" % sha in body
    assert "t@example.invalid" in body
    assert sh(account, "status", "--porcelain") == ""


def test_22bf8a71_a_refused_migration_commit_is_rolled_back_with_nothing_staged(
    repo, account, tmp_path
):
    """The checkout itself commits as a fixture, so no author can be reset and the hook refuses the migration pick's commit: the applied pick is taken back whole, the lease is deferred and the next one lands."""
    sha = migration_commit(
        account, "0003_beta", extra={"tests/migration-0003-beta.test.ts": "'0003_beta'\n"}
    )
    policy_hook(tmp_path)
    head = sh(account, "rev-parse", "HEAD")
    calls = Calls(repo)
    plan = run.LandPlan(repo, "l1", [(ACCOUNT, account, [sha])], [], {sha: NONE_BOX})
    one = run.BatchLease(plan, calls.steps(), "agent-l1", ())
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one, two[0]])
    assert rc == 1, lines
    assert sh(account, "status", "--porcelain") == "", "nothing of the refused pick is left"
    assert sh(account, "rev-parse", "HEAD") == head
    assert any(line.startswith("stop: ") and "commit-policy" in line for line in lines), lines
    assert any(line.startswith("deferred: lease l1") for line in lines), lines
    assert not any(line.startswith("stop: lease l1") for line in lines), lines
    assert (calls.ran, two[1].ran) == ([], FULL), lines


def test_e266e2b6_a_lock_whose_live_pid_is_no_land_is_taken_with_a_note(repo, monkeypatch):
    """A pid the kernel handed to another program answers `kill -0`; its command line is no land, so the lock is stale."""
    monkeypatch.setattr(run, "LAND_WAIT", 0.0)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    other = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
    try:
        run.land_lock_path(repo).write_text("%d batch:old\n" % other.pid)
        rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    finally:
        other.kill()
        other.wait()
    assert rc == 0, lines
    notes = [line for line in lines if line.startswith("note: ") and run.LAND_LOCK in line]
    assert len(notes) == 1, lines
    assert str(other.pid) in notes[0], notes
    assert not run.land_lock_path(repo).exists()


def test_e266e2b6_a_lock_left_by_a_killed_land_nobody_reaped_is_taken(repo, monkeypatch):
    """The stopped batch stayed a zombie under its parent: `kill -0` answers, the argv is empty."""
    monkeypatch.setattr(run, "LAND_WAIT", 0.0)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    gone = subprocess.Popen([sys.executable, "-c", "pass", *LAND_ARGV])
    try:
        os.waitid(os.P_PID, gone.pid, os.WEXITED | os.WNOWAIT)
        run.land_lock_path(repo).write_text("%d batch:old\n" % gone.pid)
        rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    finally:
        gone.wait()
    assert rc == 0, lines
    assert any(line.startswith("note: ") and str(gone.pid) in line for line in lines), lines


QUEUE = "plans/QUEUE.md"
QUEUE_GEN = (
    "import pathlib\n"
    "names = sorted(p.name for p in pathlib.Path('plans').glob('*.txt'))\n"
    "pathlib.Path('plans/QUEUE.md').write_text('queue: %s\\n' % ' '.join(names))\n"
)


def queue_fixture(repo):
    """A registry artifact whose output sits among its own inputs, as agent/plans/QUEUE.md does under `plan-renders`."""
    registry = {
        "schema": 1,
        "artifacts": [
            {
                "id": "plan-renders",
                "outputs": [QUEUE],
                "inputs": ["plans/**"],
                "generator": "%s queue_gen.py" % sys.executable,
            }
        ],
    }
    files = {
        ".ci/config/generated-artifacts.json": _json(registry),
        "queue_gen.py": QUEUE_GEN,
        "plans/a.txt": "a\n",
        "plans/hand.txt": "hand\n",
        QUEUE: "queue: a.txt hand.txt\n",
    }
    for rel, text in files.items():
        _write(repo, rel, text)
    sh(repo, "add", "--", *files)
    sh(repo, "commit", "-q", "-m", "chore: queue registry", "--", *files)


def test_7acd0fb1_a_dirty_generated_queue_defers_no_lease_and_the_batch_commits_it(repo, tmp_path):
    """land-next.log, leases 313 and 381: a routine verb rewrote the generated queue in the checkout and every lease that feeds its generator was deferred on it."""
    queue_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"plans/b.txt": "b\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    _write(repo, QUEUE, "queue: rewritten by a routine verb\n")
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 0, lines
    assert not any(line.startswith(("stop: dirty generator", "deferred:")) for line in lines), lines
    assert any(line.startswith("note: ") and QUEUE in line for line in lines), lines
    assert (repo / QUEUE).read_text() == "queue: a.txt b.txt hand.txt\n"
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""
    assert "regenerate plan-renders" in sh(repo, "log", "--format=%s")
    assert (one[1].ran, two[1].ran) == (FULL, FULL), lines


def test_7acd0fb1_control_a_dirty_hand_written_input_of_that_generator_still_defers(repo, tmp_path):
    queue_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"plans/b.txt": "b\n"})
    _write(repo, "plans/hand.txt", "half an edit of another session\n")
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 1, lines
    assert "stop: dirty generator input: plans/hand.txt (lease l1)" in lines, lines
    assert one[1].ran == [], lines


def test_7acd0fb1_a_single_land_regenerates_a_dirty_generated_queue_too(repo):
    queue_fixture(repo)
    message = boxed_message("Land-Check: true\n")
    sha = new_lease_commit(repo, {"plans/b.txt": "b\n"}, message)
    _write(repo, QUEUE, "queue: rewritten by a routine verb\n")
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 0, lines
    assert (repo / QUEUE).read_text() == "queue: a.txt b.txt hand.txt\n"
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""


def test_b69d4981_a_docs_lease_waits_while_the_code_lease_it_depends_on_is_deferred(repo, tmp_path):
    """The incident: docs lease 336 landed while code lease 334, which it describes, was deferred on a conflict, so the docs told of code the branch did not hold. With `Depends-On-Lease` the docs lease is not picked."""
    gates, _runs = fake_gates(tmp_path)
    code = batch_lease(repo, "l334", {"code.txt": "levels\n"})
    live_commit(repo, {"code.txt": "live\n"}, "feat: live")
    docs = batch_lease(
        repo, "l336", {"docs.md": "on and off\n"}, NONE_BOX + "Depends-On-Lease: l334\n"
    )
    other = batch_lease(repo, "l9", {"f9.txt": "x\n"})
    rc, lines = land_batch([code[0], docs[0], other[0]], gates=gates)
    assert rc == 1, lines
    assert not (repo / "docs.md").exists(), "the docs do not land ahead of their code"
    assert not any(line.startswith("step picks l336") for line in lines), lines
    waits = [line for line in lines if line.startswith("deferred: lease l336")]
    assert len(waits) == 1, lines
    assert "depends on lease l334" in waits[0], waits
    assert (code[1].ran, docs[1].ran, other[1].ran) == ([], [], FULL), lines
    assert "1 lease(s) landed, 2 deferred (l334 l336)" in lines[-1], lines
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""


def test_b69d4981_control_the_docs_lease_lands_after_its_code_lease_whatever_the_order(repo):
    code = batch_lease(repo, "l334", {"levels.txt": "levels\n"})
    docs = batch_lease(
        repo, "l336", {"docs.md": "on and off\n"}, NONE_BOX + "Depends-On-Lease: l334\n"
    )
    rc, lines = land_batch([docs[0], code[0]])
    assert rc == 0, lines
    assert lines.index("step picks l334 rc=0 0s") < lines.index("step picks l336 rc=0 0s"), lines
    assert (code[1].ran, docs[1].ran) == (FULL, FULL), lines


def lease_tree(repo, lease_id, files, message):
    """A lease tree on disk under `.claude/worktrees/<id>` holding one commit, in no batch; returns the commit."""
    tree = repo / ".claude" / "worktrees" / lease_id
    sh(repo, "worktree", "add", "-q", "--detach", str(tree), "live")
    for name, text in files.items():
        _write(tree, name, text)
    sh(tree, "add", "--", *files)
    sh(tree, "commit", "-q", "-m", message, "--", *files)
    return sh(tree, "rev-parse", "HEAD")


def test_d0255524_a_dependency_unlanded_outside_the_batch_defers_its_dependent(repo):
    """The code lease's writer is still running, so it is in no batch: its tree holds an unlanded commit and the docs lease waits. Once that commit is on the branch the docs lease lands."""
    sha = lease_tree(repo, "l334", {"levels.txt": "levels\n"}, NONE_BOX)
    message = NONE_BOX + "Depends-On-Lease: l334\n"
    docs = batch_lease(repo, "l336", {"docs.md": "on and off\n"}, message)
    rc, lines = land_batch([docs[0]])
    assert rc == 1, lines
    waits = [line for line in lines if line.startswith("deferred: lease l336")]
    assert len(waits) == 1, lines
    assert "l334" in waits[0], waits
    assert "not in this batch" in waits[0], waits
    assert not (repo / "docs.md").exists()
    sh(repo, "cherry-pick", "-x", sha)
    plan = docs[0].plan
    again = Calls(repo)
    rc, lines = land_batch([run.BatchLease(plan, again.steps(), "agent-l336", ())])
    assert rc == 0, lines
    assert (repo / "docs.md").is_file()


def test_d0255524_one_deferred_member_takes_the_whole_group_back(repo, tmp_path):
    """`Land-Group`: lease two of the group conflicts, so lease one, already picked, is taken back; the lease outside the group lands."""
    gates, _runs = fake_gates(tmp_path)
    group = NONE_BOX + "Land-Group: levels\n"
    one = batch_lease(repo, "l1", {"g1.txt": "x\n"}, group)
    mid = batch_lease(repo, "l5", {"f5.txt": "x\n"})
    two = batch_lease(repo, "l2", {"code.txt": "two\n"}, group)
    live_commit(repo, {"code.txt": "live\n"}, "feat: live")
    rc, lines = land_batch([one[0], mid[0], two[0]], gates=gates)
    assert rc == 1, lines
    assert not (repo / "g1.txt").exists(), "the member that had landed is taken back"
    assert (repo / "f5.txt").is_file()
    assert "cherry picked from commit %s" % one[2] not in sh(repo, "log", "--format=%B")
    assert not _picking_anything(repo)
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""
    taken = [line for line in lines if line.startswith("deferred: lease l1")]
    assert len(taken) == 1, lines
    assert "its group levels" in taken[0], taken
    assert "lease l2" in taken[0], taken
    assert (one[1].ran, mid[1].ran, two[1].ran) == ([], FULL, []), lines
    assert "1 lease(s) landed, 2 deferred" in lines[-1], lines


def test_d0255524_control_a_group_with_no_deferral_lands_whole_and_marks_its_reviews(repo):
    log = fake_worklist(repo)
    group = NONE_BOX + "Land-Group: levels\n"
    one = batch_lease(repo, "l1", {"g1.txt": "x\n"}, group + "Fixes-Review: abc12345.1\n")
    two = batch_lease(repo, "l2", {"g2.txt": "x\n"}, group)
    rc, lines = land_batch([one[0], two[0]])
    assert rc == 0, lines
    assert (one[1].ran, two[1].ran) == (FULL, FULL), lines
    marks = log.read_text().splitlines()
    assert len(marks) == 1, marks
    landed = sh(repo, "log", "-1", "--format=%H", "--grep=cherry picked from commit %s" % one[2])
    assert marks[0] == "--review-mark d778 abc12345.1 fixed %s" % landed
    assert not any(line.startswith(("deferred:", "step rollback")) for line in lines), lines


def test_d0255524_a_group_member_unlanded_outside_the_batch_holds_the_group(repo):
    group = NONE_BOX + "Land-Group: levels\n"
    lease_tree(repo, "l7", {"g7.txt": "x\n"}, group)
    one = batch_lease(repo, "l1", {"g1.txt": "x\n"}, group)
    rc, lines = land_batch([one[0]])
    assert rc == 1, lines
    held = [line for line in lines if line.startswith("deferred: lease l1")]
    assert len(held) == 1, lines
    assert "lease l7" in held[0], held
    assert not (repo / "g1.txt").exists()
    assert one[1].ran == [], lines


# ---- review 60c54d93: taking back the superseded rows of a rolled-back lease ----


def _skipped_ctx(live, sha="a" * 40):
    ctx = run.Context(live)
    ctx.lease_id = "l1"
    ctx.skipped = [sha]
    return ctx


def test_60c54d93_1_drop_skipped_never_falls_back_to_the_working_directory(tmp_path, monkeypatch):
    """git cannot name the store of a directory that is no checkout: the rows are not looked for under the process's own cwd, where another ledger may sit, and a note names why."""
    live = tmp_path / "no-checkout"
    live.mkdir()
    cwd = tmp_path / "cwd"
    ledger = cwd / run.SUPERSEDED_REL
    ledger.parent.mkdir(parents=True, exist_ok=True)
    row = json.dumps({"lease": "l1", "sha": "a" * 40})
    ledger.write_text(row + "\n")
    monkeypatch.chdir(cwd)
    monkeypatch.setenv("GIT_CEILING_DIRECTORIES", str(tmp_path))
    lines: list[str] = []
    run._drop_skipped(_skipped_ctx(live), lines.append)
    assert ledger.read_text() == row + "\n", "a ledger under the cwd is not this checkout's"
    assert len(lines) == 1, lines
    assert "git could not name the store" in lines[0], lines
    assert "lease l1" in lines[0], lines


def test_60c54d93_2_a_ledger_that_is_not_utf8_is_named_in_a_note(repo):
    ledger = repo / ".git" / run.SUPERSEDED_REL
    ledger.parent.mkdir(parents=True, exist_ok=True)
    ledger.write_bytes(b"\xff\xfe not utf-8\n")
    lines: list[str] = []
    run._drop_skipped(_skipped_ctx(repo), lines.append)
    assert len(lines) == 1, lines
    assert lines[0].startswith("note: the superseded rows of lease l1 could not be taken back"), (
        lines
    )
    assert ledger.read_bytes() == b"\xff\xfe not utf-8\n", "the unreadable ledger is left as it is"


def test_60c54d93_control_drop_skipped_takes_back_only_the_rows_of_the_lease(repo):
    ledger = repo / ".git" / run.SUPERSEDED_REL
    ledger.parent.mkdir(parents=True, exist_ok=True)
    other = json.dumps({"lease": "l2", "sha": "a" * 40})
    ledger.write_text(json.dumps({"lease": "l1", "sha": "a" * 40}) + "\n" + other + "\n")
    lines: list[str] = []
    run._drop_skipped(_skipped_ctx(repo), lines.append)
    assert (lines, ledger.read_text()) == ([], other + "\n")


# ---- class sweep of f283a3c31c: ledger and lock reads that meet non-UTF-8 bytes ----


def test_a_lock_file_with_non_utf8_bytes_is_held_and_not_a_crash(repo):
    """A holder whose lock bytes cannot be decoded cannot be shown gone: the take is refused, never an uncaught UnicodeDecodeError."""
    path = run.land_lock_path(repo)
    path.write_bytes(b"\xff\xfe\xfd")
    got, why = run.take_land_lock(repo, "l1")
    assert got is None
    assert "unreadable holder" in why, why
    assert path.read_bytes() == b"\xff\xfe\xfd"


def test_a_gate_report_with_non_utf8_bytes_reads_as_no_report(repo, monkeypatch):
    """A report the run left in non-UTF-8 bytes is the same finding as a missing one: it is named, never raised."""
    gates = run.Gates(repo, types.SimpleNamespace(only="true"), lambda _line: None)
    real = run._bash

    def fake(cwd, _command, *_args, **_kw):
        gates.report.write_bytes(b"\xff\xfe{")
        return real(cwd, "true")

    monkeypatch.setattr(run, "_gate_bash", fake)
    result = gates.run_only(["g1"])
    assert not result.finished
    assert "left no report" in result.why, result.why


def test_control_the_registry_reads_survive_non_utf8_bytes(repo):
    """The registry reads already catch ValueError, which covers UnicodeDecodeError."""
    reg = repo / run.REGISTRY_REL
    reg.parent.mkdir(parents=True, exist_ok=True)
    reg.write_bytes(b"\xff\xfe")
    assert run.registry_generators(repo) == {}
    assert run._registry(repo) == {"artifacts": []}


def test_7f9b6449_1_a_failed_shard_place_fails_the_batch_and_holds_the_marker(
    repo, tmp_path, monkeypatch
):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    npm = bin_dir / "npm"
    npm.write_text("#!/bin/sh\nexit 1\n")
    npm.chmod(0o755)
    monkeypatch.setenv("PATH", "%s:%s" % (bin_dir, os.environ["PATH"]))
    hint = "x runs in no CI job. Place it on the lightest leg: npm run shard:place -- unit-lane"
    shard = gate_script(tmp_path, hint, red_runs=9)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"tests/new.test.ts": "x\n"})
    before = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_batch([one[0]], gates=gates, shard_check=shard)
    assert rc == 1, lines
    assert "step shard:place unit-lane rc=1 0s" in lines, lines
    marker = marker_of(repo)
    assert marker["sha"] == "", "a failed placement never advances the green marker"
    assert (marker["base_sha"], marker["base_known"]) == (before, {"g:tests/new.test.ts": "ok"}), (
        "the pre-pick reading was written before the picks, so the stopped batch still leaves it"
    )
    # Review e204203f.2: the stop line names the placement, and says what the batch left behind.
    assert (
        "stop: the shard placement or the commit of its manifests failed; every lease is landed and none is checked or ticked"
        in lines
    ), lines


def test_a_stopped_batch_never_persists_the_reading_of_a_gate_that_reads_state_outside_the_tree(
    repo, tmp_path, monkeypatch
):
    """The pre-pick reading is all a batch that stops at the placement leaves; a gate with an `env` entry is read on the base and never kept. The test above is its control: the same stop keeps a plain gate's reading."""
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    npm = bin_dir / "npm"
    npm.write_text("#!/bin/sh\nexit 1\n")
    npm.chmod(0o755)
    monkeypatch.setenv("PATH", "%s:%s" % (bin_dir, os.environ["PATH"]))
    hint = "x runs in no CI job. Place it on the lightest leg: npm run shard:place -- unit-lane"
    shard = gate_script(tmp_path, hint, red_runs=9)
    fake, runs = fake_gates(tmp_path)
    _carry_rules(repo, env_gates=["g:tests/new.test.ts"])
    one = batch_lease(repo, "l1", {"tests/new.test.ts": "x\n"})
    rc, lines = land_batch([one[0]], gates=_carrying(fake), shard_check=shard)
    assert rc == 1, lines
    assert runs()[0] == ["g:tests/new.test.ts"], "read on the base"
    assert marker_of(repo)["base_known"] == {}, "an uncached gate's reading is never persisted"


def test_e204203f_1_a_placement_that_raises_leaves_the_runners_rc_as_it_was(repo, monkeypatch):
    """Review e204203f.1: `run.rc` is set to 0 around the placement to read its own result; a placement that raises must not leave an earlier failure of the batch reading as 0."""

    def boom(*_a, **_k):
        raise RuntimeError("the coverage gate could not start")

    monkeypatch.setattr(run, "place_shards", boom)
    runner = run.Runner(lambda _line: None)
    runner.rc = 1
    with pytest.raises(RuntimeError, match="could not start"):
        run._place_and_commit(repo, runner, NOOP_GATE, ["l1"], [])
    assert runner.rc == 1, "the failure recorded before the placement is kept"


def test_e204203f_1_control_a_clean_placement_keeps_an_earlier_failure_and_goes_on(repo):
    runner = run.Runner(lambda _line: None)
    runner.rc = 1
    assert run._place_and_commit(repo, runner, NOOP_GATE, ["l1"], []) is True
    assert runner.rc == 1


# ---- rail 4 (bookkeeping rails #ddadb9d1): the follow-ups a landing owes after its picks ----


def test_all_runs_the_followups_once_after_the_tail_with_the_landed_shas_and_the_accepts(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    calls = Calls(repo)
    rc, lines = land_all(
        repo, [sha], calls, messages={sha: boxed_message()}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 0, lines
    assert len(FOLLOWUPS) == 1, lines
    seen = FOLLOWUPS[0]
    assert seen["me"] == "d778"
    assert seen["landed"] == [sh(repo, "rev-parse", "HEAD")]
    rows = {(r["plan"], r["sig"], r["command"], r["rc"]) for r in seen["accepts"]}
    assert ("PLAN-fx.md", "abcd1234", "touch accept.ran", 0) in rows, seen["accepts"]
    assert ("PLAN-fx.md", "abcd1234", "touch accept2.ran", 0) in rows, seen["accepts"]
    assert seen["refused"] == []
    followed = lines.index("step followup recorded rc=0")
    assert followed > next(i for i, line in enumerate(lines) if line.startswith("step gc ")), lines


def test_all_a_red_followup_makes_the_land_exit_1(repo):
    FOLLOWUPS_RC[0] = 1
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    rc, lines = land_all(
        repo, [sha], Calls(repo), messages={sha: boxed_message()}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 1, lines
    assert "step followup recorded rc=1" in lines


def test_all_passes_a_refused_review_mark_to_the_followups(repo):
    refusing_worklist(repo)
    message = boxed_message("Fixes-Review: abc12345.1\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    rc, lines = land_all(
        repo, [sha], Calls(repo), messages={sha: message}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 0, lines
    refused = FOLLOWUPS[0]["refused"]
    assert len(refused) == 1, refused
    assert refused[0].startswith("note: review-mark abc12345.1"), refused


def test_batch_runs_the_followups_once_for_the_green_leases(repo):
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made])
    assert rc == 0, lines
    assert len(FOLLOWUPS) == 1, lines
    landed = FOLLOWUPS[0]["landed"]
    assert len(landed) == 2, landed
    assert all(sh(repo, "merge-base", "--is-ancestor", s, "HEAD") == "" for s in landed)


def test_batch_a_red_followup_makes_the_batch_exit_1(repo):
    FOLLOWUPS_RC[0] = 1
    item, _calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([item])
    assert rc == 1, lines
    assert "step followup recorded rc=1" in lines


def test_run_followups_calls_rail_4_with_the_investigation_rows(monkeypatch):
    """Operator ruling ASKED:2026-12-04T17:57Z: the landing judges every landed box nothing has read (`--box-judge --write`)."""
    seen: dict[Any, Any] = {}

    def fake_run(root, me, landed_shas, accepts_run, **kw):
        seen.update(kw, root=root, me=me, landed=landed_shas, accepts=accepts_run)
        return [land_followups.Step("followup tick-proven", 1, "red")]

    monkeypatch.setattr(land_followups, "run", fake_run)
    lines: list[str] = []
    accepts = [{"plan": "p", "sig": "s", "command": "c", "rc": 0}]
    assert REAL_FOLLOWUPS is not None, "worktree_land_run.run_followups is the rail 4 call"
    rc = REAL_FOLLOWUPS("/live", "d778", ["abc"], accepts, ["note: review-mark x"], lines.append)
    assert rc == 1
    assert seen["investigate"] is True
    assert seen["refused_marks"] == ["note: review-mark x"]
    assert seen["landed"] == ["abc"]
    assert any(line.startswith("owed: followup tick-proven") for line in lines), lines


# ---- operator ruling ASKED:2026-12-04T17:57Z: the landing closes the writer's items ----


def _closing(calls, seen):
    steps = calls.steps(lambda _p, _s: BOX_TEXT)

    def close_items(landed_shas):
        seen.append(list(landed_shas))
        return 0, ["closed #a1"]

    return steps._replace(close_items=close_items)


def test_all_closes_the_items_with_the_landed_shas_in_one_step(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    seen: list = []
    lines: list[str] = []
    plan = run.LandPlan(repo, "lease1", [], [sha], {sha: boxed_message()})
    rc = run.land_all(
        plan,
        "d778",
        _closing(Calls(repo), seen),
        emit=lines.append,
        shard_check=NOOP_GATE,
        after=lambda _live, _me, **_kw: 0,
        narrow="true #",
        narrow_gates=None,
    )
    assert rc == 0, lines
    assert seen == [[sh(repo, "rev-parse", "HEAD")]]
    assert [line for line in lines if line.startswith("step close-items")] == [
        "step close-items rc=0 0s"
    ], lines
    assert "closed #a1" in lines


def test_batch_closes_each_green_lease_items(repo):
    item, calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    seen: list = []
    item = item._replace(steps=_closing(calls, seen))
    rc, lines = land_batch([item])
    assert rc == 0, lines
    assert len(seen) == 1, lines
    assert "step close-items l1 rc=0 0s" in lines, lines


# ---- working-tree design 4 and 5: selects outside the lock, timed step lines, the single land's shard placement ----


def test_batch_runs_no_lease_select_with_the_land_lock_held(repo, tmp_path):
    """Working-tree design 4: each lease's touched set is read before the lock is taken. The cycle's select of the combined paths runs inside the landing, under the lock that covers it (worklist a43284ad)."""
    lock = run.land_lock_path(repo)
    gates, runs = fake_gates(tmp_path, lock=str(lock))
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 0, lines
    selects = [row for row in runs.rows() if row["mode"] == "select"]
    warm = [row for row in selects if len(row["paths"]) == 1]
    assert len(warm) == 2, "the control: the batch asked the runner for each lease's touched set"
    assert [row for row in warm if row["lock"]] == [], selects


def test_batch_reads_the_selects_again_when_head_moved_before_the_lock(repo, tmp_path, monkeypatch):
    gates, _runs = fake_gates(tmp_path)
    item, _calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    real_take = run.LandLock.take
    moved: list[Any] = []

    def take(self, wait):
        if not moved:
            moved.append(1)
            live_commit(repo, {"code.txt": "moved\n"}, "another land moved HEAD")
        return real_take(self, wait)

    monkeypatch.setattr(run.LandLock, "take", take)
    rc, lines = land_batch([item], gates=gates)
    assert rc == 0, lines
    assert any(line.startswith("note: HEAD moved from") and "selects" in line for line in lines), (
        lines
    )


def test_every_step_line_carries_its_elapsed_seconds(monkeypatch):
    ticks = iter([0.0, 2.4, 7.6])
    monkeypatch.setattr(run, "CLOCK", lambda: next(ticks))
    seen: list[str] = []
    runner = run.Runner(seen.append)
    runner.step("one", 0)
    runner.step("two", 1, "why")
    assert seen == ["step one rc=0 2s", "step two rc=1 5s why"], seen


def test_all_places_new_tests_on_their_shards_before_the_check(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    calls = Calls(repo)
    red_gate = (sys.executable, "-c", "import sys; sys.exit(1)")
    rc, lines = land_all(
        repo,
        [sha],
        calls,
        messages={sha: boxed_message()},
        box_text=lambda _p, _s: BOX_TEXT,
        shard_check=red_gate,
    )
    assert rc == 1, lines
    assert any(line.startswith("step shard-coverage rc=1 0s") for line in lines), lines
    assert not any(line.startswith("step check ") for line in lines), lines
    assert calls.ran == [], lines


# ---- rail 5: the land tail releases holds under the lock ----


def test_all_releases_holds_once_under_the_lock_with_the_landed_messages(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message("Supersedes-Lease: old-1\n"))
    seen: list = []

    def holds(landed, emit):
        seen.append((landed, run.land_lock_path(repo).exists()))
        emit("hold released: x (y)")
        return 0

    rc, lines = land_all(
        repo,
        [sha],
        Calls(repo),
        messages={sha: boxed_message("Supersedes-Lease: old-1\n")},
        box_text=lambda _p, _s: BOX_TEXT,
        holds=holds,
    )
    assert rc == 0, lines
    assert len(seen) == 1, lines
    landed, locked = seen[0]
    assert locked, "the holds are judged under the land lock"
    assert landed[0][0] == "lease1"
    assert "Supersedes-Lease: old-1" in landed[0][1][0]
    assert "step holds rc=0 0s" in lines, lines


def test_batch_releases_holds_once_for_the_batch(repo):
    item, _calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    seen: list = []

    def holds(landed, _emit):
        seen.append([name for name, _m in landed])
        return 0

    rc, lines = land_batch([item], holds=holds)
    assert rc == 0, lines
    assert seen == [["l1"]], lines
    assert "step holds rc=0 0s" in lines, lines


# ---- review finding 3515d3e2.1: the single land's shard placement ----


def test_all_commits_the_placed_shard_manifest_before_its_check(repo, tmp_path, monkeypatch):
    """The single land places a new test and commits the moved manifest before its check (review 3515d3e2.1)."""
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    npm = bin_dir / "npm"
    npm.write_text(
        "#!/bin/sh\nmkdir -p .ci/config/shards && echo placed > .ci/config/shards/$4.json\n"
    )
    npm.chmod(0o755)
    monkeypatch.setenv("PATH", "%s:%s" % (bin_dir, os.environ["PATH"]))
    hint = "x runs in no CI job. Place it on the lightest leg: npm run shard:place -- unit-lane"
    sha = new_lease_commit(repo, {"tests/new.test.ts": "x\n"}, boxed_message())
    rc, lines = land_all(
        repo,
        [sha],
        Calls(repo),
        messages={sha: boxed_message()},
        box_text=lambda _p, _s: BOX_TEXT,
        shard_check=gate_script(tmp_path, hint, red_runs=1),
    )
    assert rc == 0, lines
    manifest = ".ci/config/shards/unit-lane.json"
    committed = lines.index("step commit shard manifest rc=0 0s")
    assert committed < next(i for i, ln in enumerate(lines) if ln.startswith("step check ")), lines
    assert sh(repo, "status", "--porcelain", "--", manifest) == "", "the land commits the manifest"
    assert sh(repo, "log", "-1", "--format=%s", "--", manifest).startswith(
        "chore(land): place new tests on their shards after lease batch lease1"
    )
    assert "PR-TASK: 1" in sh(repo, "log", "-1", "--format=%B", "--", manifest)


# ---- review findings fd03c56e.1, fd03c56e.2: a refused close-items tick ----


def _refusing_close(calls):
    steps = calls.steps(lambda _p, _s: BOX_TEXT)
    return steps._replace(close_items=lambda _shas: (1, ["refused #a1"]))


def test_all_a_refused_close_items_makes_the_land_exit_1(repo):
    """Review fd03c56e.2: a refused close-items tick fails the single land."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    lines: list[str] = []
    plan = run.LandPlan(repo, "lease1", [], [sha], {sha: boxed_message()})
    rc = run.land_all(
        plan,
        "d778",
        _refusing_close(Calls(repo)),
        emit=lines.append,
        shard_check=NOOP_GATE,
        after=lambda _live, _me, **_kw: 0,
        narrow="true #",
        narrow_gates=None,
    )
    assert rc == 1, lines
    assert "step close-items rc=1 0s" in lines, lines
    assert "refused #a1" in lines


def test_batch_a_refused_close_items_counts_the_lease_failed_not_ticked(repo):
    """Review fd03c56e.1: a lease whose close-items tick is refused is named among the failed, not counted ticked."""
    item, calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    item = item._replace(steps=_refusing_close(calls))
    rc, lines = land_batch([item])
    assert rc == 1, lines
    assert "step close-items l1 rc=1 0s" in lines, lines
    summary = next(ln for ln in lines if ln.startswith("batch: 1 lease(s) landed"))
    assert ", 0 ticked," in summary, summary
    assert "1 failed after the check (l1)" in summary, summary


# ---- finding #13339c5f: a landed lease kept by gc's rule 2 is not a failed batch ----


def _gc_step(item, lines, rc):
    def gc():
        item[1].ran.append("gc")
        return rc, lines

    return item[0]._replace(steps=item[0].steps._replace(gc=gc))


KEEP_LIVE = [
    "  KEEP    l1                       rule 2: live worklist item #e9dff6ab names it; rule 2: the live writer a7 holds it",
    "1 row(s): 0 deletable, 1 kept; ignored files do not keep a tree and are deleted with it; deleted 0",
]


def test_gc_rule_name_is_the_one_worktree_lease_prints():
    assert run.GC_RULE_LIVE == lease.RULE_LIVE


def test_batch_gc_keeping_a_landed_lease_for_rule_2_is_a_note_not_a_failure(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    made = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([_gc_step(made, KEEP_LIVE, 1)], gates=gates)
    assert rc == 0, lines
    assert any("step gc l1 rc=0" in line for line in lines), lines
    notes = [line for line in lines if line.startswith("note: lease l1: landed")]
    assert len(notes) == 1, lines
    assert "rule 2: live worklist item #e9dff6ab" in notes[0], lines
    assert "scheduled sweep" in notes[0], lines
    assert made[1].ran == FULL, lines


def test_control_batch_gc_failing_for_another_reason_still_fails(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    for n, rows in enumerate(
        (
            ["  KEEP    l1                       rule 4: 1 unlanded commit", KEEP_LIVE[1]],
            [
                "  KEEP    l1                       rule 2: live item; rule 3: dirty path",
                KEEP_LIVE[1],
            ],
            [
                "  DELETE  l1                       every rule holds",
                "1 row(s): 1 deletable, 0 kept, 1 not fully removed",
            ],
            [],
        )
    ):
        made = batch_lease(repo, "l1", {"g%d.txt" % n: "x\n"})
        rc, lines = land_batch([_gc_step(made, rows, 1)], gates=gates)
        assert rc == 1, (rows, lines)
        assert not any(line.startswith("note: lease l1: landed") for line in lines), lines


def test_control_batch_gc_failing_with_any_code_but_1_is_not_a_kept_live_note(repo, tmp_path):
    """The kept-live reading is gc's own rc 1 (not fully removed); another failing code with the same one KEEP row is still a failure."""
    gates, _runs = fake_gates(tmp_path)
    for n, code in enumerate((2, 127)):
        made = batch_lease(repo, "l1", {"h%d.txt" % n: "x\n"})
        rc, lines = land_batch([_gc_step(made, KEEP_LIVE, code)], gates=gates)
        assert rc == 1, (code, lines)
        assert "step gc l1 rc=%d 0s" % code in lines, lines
        assert not any(line.startswith("note: lease l1: landed") for line in lines), lines


def test_control_batch_gc_collecting_normally_prints_no_keep_note(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    made = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([made[0]], gates=gates)
    assert rc == 0, lines
    assert not any("kept the tree" in line for line in lines), lines


# ---- item #2fec2f8d: a batch leaves the checkout clean of what its generators wrote ----
#
# The follow-up generate runs the whole gen-docs but commits only its own paths, so docs/ci-overhaul/07-port-brief.md and scripts/data/doc-registry.md stayed dirty after batches 46 and 47 and the next batches deferred every lease on "the checkout holds uncommitted work its landing would meet".


def _leaves_generated(monkeypatch, text="{\"generated\": 'left over'}\n", also=None):
    """The batch body writes registry outputs after its last commit, as the follow-up gen-docs did."""
    real = run._land_batch_locked

    def locked(leases, me, run_, **kw):
        rc = real(leases, me, run_, **kw)
        live = leases[0].plan.live
        _write(live, CONTRACT, text)
        for rel, body in (also or {}).items():
            _write(live, rel, body)
        return rc

    monkeypatch.setattr(run, "_land_batch_locked", locked)


def test_2fec2f8d_a_red_batch_commits_the_generated_outputs_it_left(repo, tmp_path, monkeypatch):
    registry_fixture(repo)
    gates, _runs = fake_gates(tmp_path, red=["f1.txt"])
    made = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    _leaves_generated(monkeypatch)
    rc, lines = land_batch([made[0]], gates=gates)
    assert rc == 1, lines
    assert any("red: lease l1" in line for line in lines), lines
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == "", lines
    assert (repo / CONTRACT).read_text() == "{\"generated\": 'left over'}\n"
    assert [line for line in lines if line.startswith("clean: committed")] == [
        "clean: committed the generated output(s) the batch left: %s" % CONTRACT
    ], lines
    assert "Release-Note: none -- batch leaves the checkout clean" in sh(
        repo, "log", "-1", "--format=%B"
    )


def test_2fec2f8d_a_batch_that_landed_nothing_puts_back_what_it_wrote(repo, tmp_path, monkeypatch):
    registry_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    made = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    monkeypatch.setattr(run, "_batch_picks", lambda *_a: ([], ["l1"], False))
    _leaves_generated(monkeypatch)
    before = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_batch([made[0]], gates=gates)
    assert rc == 1, lines
    assert sh(repo, "rev-parse", "HEAD") == before
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == "", lines
    assert (repo / CONTRACT).read_text() == "{\"generated\": 'base'}\n"
    assert any(line.startswith("clean: no lease landed") for line in lines), lines


def test_2fec2f8d_control_a_green_batch_without_leftovers_says_nothing(repo, tmp_path):
    registry_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    made = batch_lease(repo, "l1", {"contract/input.txt": "lease\n"})
    rc, lines = land_batch([made[0]], gates=gates)
    assert rc == 0, lines
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""
    assert not any(line.startswith("clean:") for line in lines), lines
    assert "regenerate contract" in sh(repo, "log", "--format=%s")


def test_2fec2f8d_control_unrelated_dirty_paths_and_agent_records_stay_untouched(
    repo, tmp_path, monkeypatch
):
    registry_fixture(repo)
    _write(repo, "other.txt", "other session\n")
    sh(repo, "add", "--", "other.txt")
    sh(repo, "commit", "-q", "-m", "chore: other", "--", "other.txt")
    gates, _runs = fake_gates(tmp_path, red=["f1.txt"])
    made = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    _write(repo, "other.txt", "half an edit\n")
    _write(repo, "scratch.txt", "untracked\n")
    _leaves_generated(monkeypatch, also={"agent/ledgers/x.jsonl": "tick\n"})
    rc, lines = land_batch([made[0]], gates=gates)
    assert rc == 1, lines
    assert (repo / "other.txt").read_text() == "half an edit\n"
    assert (repo / "scratch.txt").read_text() == "untracked\n"
    assert (repo / "agent/ledgers/x.jsonl").read_text() == "tick\n"
    status = sh(repo, "status", "--porcelain", "--untracked-files=all").splitlines()
    assert sorted(status) == sorted(
        ["M other.txt", "?? scratch.txt", "?? agent/ledgers/x.jsonl"]
    ), status


class _TakeLock:
    """A lock stand-in whose `take` answers with a fixed reason ("" holds the lock)."""

    def __init__(self, why=""):
        self.why = why

    def take(self, _wait):
        return self.why


def _clean_after(repo, monkeypatch, *, lock, moved, fail=None):
    """`_leave_clean` over a checkout whose contract output the batch left dirty. `moved` makes HEAD differ from the batch's start head; `fail` is a git verb whose `retry_lock` run answers rc 1 with the stderr `boom`. Returns `(rc, lines)`."""
    registry_fixture(repo)
    start = sh(repo, "rev-parse", "HEAD~1") if moved else sh(repo, "rev-parse", "HEAD")
    _write(repo, CONTRACT, "dirty\n")
    real = run.retry_lock

    def retry(cwd, *args, **kw):
        if args[0] == fail:
            return subprocess.CompletedProcess(args, 1, "", "boom")
        return real(cwd, *args, **kw)

    monkeypatch.setattr(run, "retry_lock", retry)
    lines: list[str] = []
    rc = run._leave_clean(repo, run.Runner(lines.append), lock, start, set(), [])
    return rc, lines


def test_leave_clean_names_the_lock_it_could_not_take_and_the_paths_left_dirty(repo, monkeypatch):
    rc, lines = _clean_after(repo, monkeypatch, lock=_TakeLock("the land lock is busy"), moved=True)
    assert rc == 1, lines
    assert lines == [
        "step clean generated rc=1 0s the land lock is busy; left dirty: %s" % CONTRACT
    ], lines
    assert (repo / CONTRACT).read_text() == "dirty\n", "nothing is touched without the lock"


@pytest.mark.parametrize("verb", ["add", "commit"])
def test_leave_clean_a_failed_add_or_commit_stops_and_names_the_outputs(repo, monkeypatch, verb):
    rc, lines = _clean_after(repo, monkeypatch, lock=_TakeLock(), moved=True, fail=verb)
    assert rc == 1, lines
    step = [line for line in lines if line.startswith("step clean generated rc=1")]
    assert step, lines
    if verb == "commit":
        assert step[0].endswith("boom"), step
    assert "stop: the generated outputs %s are left uncommitted" % CONTRACT in lines, lines
    assert not any(line.startswith("clean: committed") for line in lines), lines


def test_leave_clean_a_failed_restore_stops_and_keeps_the_file(repo, monkeypatch):
    rc, lines = _clean_after(repo, monkeypatch, lock=_TakeLock(), moved=False, fail="restore")
    assert rc == 1, lines
    assert lines == ["step clean generated rc=1 0s boom"], lines
    assert (repo / CONTRACT).read_text() == "dirty\n"


def test_control_leave_clean_puts_back_a_tracked_output_when_nothing_failed(repo, monkeypatch):
    rc, lines = _clean_after(repo, monkeypatch, lock=_TakeLock(), moved=False)
    assert rc == 0, lines
    assert (repo / CONTRACT).read_text() == "{\"generated\": 'base'}\n"
    assert any(line.startswith("clean: no lease landed") for line in lines), lines


GEN_ALL_CMD = (
    sys.executable,
    "-c",
    "import pathlib,re\n"
    "for n in ('doc.md','doc2.md'):\n"
    " p=pathlib.Path(n);p.write_text(re.sub(r'(?s)(gen-docs: x -->\\n).*?(\\n<!-- <<<)',"
    " r'\\g<1>%s\\g<2>', p.read_text()))\n" % REGEN,
)


def _two_picks_over_a_second_region_file(repo):
    (repo / "doc2.md").write_text("top\n" + REGION % "old")
    sh(repo, "add", "--", "doc2.md")
    sh(repo, "commit", "-q", "-m", "chore: second region file", "--", "doc2.md")
    first = lease_commit(repo, {"doc.md": "intro\n" + REGION % "from-lease"}, "feat: doc")
    sh(repo, "switch", "-q", "-c", "lease-b", "live")
    (repo / "doc2.md").write_text("TOP\n" + REGION % "old")
    sh(repo, "commit", "-q", "-m", "feat: doc2 outside the region", "--", "doc2.md")
    second = sh(repo, "rev-parse", "HEAD")
    sh(repo, "switch", "-q", "live")
    live_commit(repo, {"doc.md": "intro\n" + REGION % "from-head"}, "chore: doc head")
    return first, second


def test_a_gen_docs_rewrite_of_another_region_file_rides_the_pick_and_the_next_pick_lands(repo):
    first, second = _two_picks_over_a_second_region_file(repo)
    lines: list[str] = []
    assert (
        run.execute(plan_for(repo, [first, second]), emit=lines.append, gen_cmd=GEN_ALL_CMD) == 0
    ), lines
    assert sh(repo, "status", "--porcelain") == ""
    assert (repo / "doc2.md").read_text() == "TOP\n" + REGION % REGEN
    assert sorted(sh(repo, "show", "--name-only", "--format=", "HEAD~1").split()) == [
        "doc.md",
        "doc2.md",
    ]


def test_control_a_generator_touching_only_the_conflicted_file_stages_nothing_extra(repo):
    first, _second = _two_picks_over_a_second_region_file(repo)
    assert run.execute(plan_for(repo, [first]), emit=lambda _l: None, gen_cmd=GEN_CMD) == 0
    assert sh(repo, "show", "--name-only", "--format=", "HEAD").split() == ["doc.md"]
    assert sh(repo, "status", "--porcelain") == ""


def test_an_unreadable_status_before_the_regenerate_is_a_named_stop(repo, monkeypatch):
    sha = lease_commit(repo, {"doc.md": "intro\n" + REGION % "from-lease"}, "feat: doc")
    live_commit(repo, {"doc.md": "intro\n" + REGION % "from-head"}, "chore: doc head")

    def broken(_live):
        raise RuntimeError("git status in x failed: boom")

    monkeypatch.setattr(run, "_dirty_digests", broken)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    assert "stop: status failed for doc.md; the cherry-pick is left in progress" in lines


GIT_OVERWRITE_STDERR = (
    "error: Your local changes to the following files would be overwritten by merge:\n"
    "\tdocs/ci-overhaul/07-port-brief.md\n"
    "\tdocs/other.md\n"
    "Please commit your changes or stash them before you merge.\n"
    "Aborting\n"
)


def test_a_failed_pick_stop_names_every_path_git_listed(repo):
    done = types.SimpleNamespace(stderr=GIT_OVERWRITE_STDERR, stdout="", returncode=1)
    line = run._failed_pick_stop(repo, done, "abc123")
    assert "docs/ci-overhaul/07-port-brief.md" in line
    assert "docs/other.md" in line
    assert "overwritten by merge:" in line
    assert "Please commit" not in line
    assert "Aborting" not in line


def test_control_output_without_an_error_header_keeps_its_first_line():
    assert run._git_error("fatal: something\nmore\n") == "fatal: something"
    assert run._git_error("") == ""


# ---- operator ruling #c5ade565 (c): each landed commit names its lease and its writer ----


def lease_record(root, lease_id, **fields):
    """A lease record in the store of `root`, where `land_blame.lease_record` reads it."""
    folder = root / ".git" / lease.RECORD_DIR
    folder.mkdir(parents=True, exist_ok=True)
    (folder / ("%s.json" % lease_id)).write_text(json.dumps({"id": lease_id, **fields}))


def parsed_trailers(cwd, rev="HEAD"):
    body = sh(cwd, "log", "-1", "--format=%B", rev)
    done = subprocess.run(
        ["git", "interpret-trailers", "--parse"],
        input=body + "\n",
        cwd=str(cwd),
        capture_output=True,
        text=True,
        check=True,
    )
    return done.stdout.splitlines()


def sub_repo(tmp_path):
    sub = tmp_path / "sub"
    sub.mkdir()
    sh(sub, "init", "-q", "-b", "live")
    sh(sub, "config", "user.email", "t@example.invalid")
    sh(sub, "config", "user.name", "t")
    (sub / "s.txt").write_text("a\n")
    sh(sub, "add", "--", "s.txt")
    sh(sub, "commit", "-q", "-m", "base", "--", "s.txt")
    return sub


def test_a_landed_console_pick_carries_lease_and_writer_trailers(repo):
    lease_record(repo, "lease1", agent="a1b2c3d4e5f6a7b8c")
    sha = lease_commit(
        repo, {"code.txt": "b\n"}, "feat: b\n\n# kept line\n\nPR-TASK: 1\nPlan-Box: none -- x"
    )
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0, lines
    assert lines == ["step pick %s rc=0 0s" % sha[:12]], lines
    assert parsed_trailers(repo) == [
        "PR-TASK: 1",
        "Plan-Box: none -- x",
        "Lease: lease1",
        "Writer-Agent: a1b2c3d4e5f6a7b8c",
    ]
    body = sh(repo, "log", "-1", "--format=%B")
    assert "(cherry picked from commit %s)" % sha in body
    assert "# kept line" in body
    # The stamp keeps the author, the tree and the parent of the pick.
    assert sh(repo, "log", "-1", "--format=%an <%ae>") == "t <t@example.invalid>"
    assert sh(repo, "rev-parse", "HEAD^{tree}") == sh(repo, "rev-parse", "%s^{tree}" % sha)
    assert sh(repo, "status", "--porcelain") == ""


def test_every_submodule_pick_of_a_sequence_is_stamped(repo, tmp_path, monkeypatch):
    sub = sub_repo(tmp_path)
    lease_record(repo, "lease1", agent="agentsub")
    sh(sub, "switch", "-q", "-c", "side", "live")
    shas = []
    for text in ("b\n", "c\n"):
        (sub / "s.txt").write_text(text)
        sh(sub, "commit", "-q", "-m", "feat: s %s\n\nPR-TASK: 1" % text.strip(), "--", "s.txt")
        shas.append(sh(sub, "rev-parse", "HEAD"))
    sh(sub, "switch", "-q", "live")
    monkeypatch.setattr(run, "_land_gitlink", lambda *_a: True, raising=False)
    plan = run.LandPlan(repo, "lease1", [("sub", sub, shas)], [], {})
    lines: list[str] = []
    assert run.execute(plan, emit=lines.append) == 0, lines
    for rev in ("HEAD", "HEAD~1"):
        assert parsed_trailers(sub, rev)[-2:] == ["Lease: lease1", "Writer-Agent: agentsub"], rev
    assert (sub / "s.txt").read_text() == "c\n"


def test_a_lease_with_no_record_lands_as_the_lead_and_says_why(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b\n\nPR-TASK: 1")
    lines: list[str] = []
    plan = run.LandPlan(repo, "norecord", [], [sha], {})
    assert run.execute(plan, emit=lines.append) == 0, lines
    assert parsed_trailers(repo)[-1] == "Writer-Agent: lead"
    assert any(
        line.startswith("note: no lease record at ") and "Writer-Agent: lead" in line
        for line in lines
    ), lines


def test_a_failed_stamp_names_itself_and_stops(repo, monkeypatch):
    lease_record(repo, "lease1", agent="a1")
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b\n\nPR-TASK: 1")
    monkeypatch.setattr(land_blame, "stamp_text", lambda *_a: ("", "git refused it"))
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 1
    assert "step stamp . %s rc=1 0s git refused it" % sha[:12] in lines, lines
    assert any(line.startswith("stop: the pick of %s" % sha[:12]) for line in lines), lines


def test_batch_a_repair_brief_names_the_writer_of_the_red_lease(repo, tmp_path):
    """The red lease's writer, read from its record at pick time, is the brief's `writers:` line and its landed commit's `Writer-Agent`; the green lease's writer is not named."""
    gates, _runs = fake_gates(tmp_path, red=["f2.txt"])
    plant_marker(repo, sha=sh(repo, "rev-parse", "HEAD"), known={"g:code.txt": "ok"})
    lease_record(repo, "l1", agent="awriterone")
    lease_record(repo, "l2", agent="awritertwo")
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    assert "writers: awritertwo" in lines, lines
    assert not any("awriterone" in line for line in lines if line.startswith("writers:")), lines
    brief = (repo / ".git" / run.BRIEFS_DIR / "family-f2.txt.md").read_text()
    assert "writers: awritertwo" in brief.splitlines(), brief
    landed = sh(repo, "log", "--format=%H", "-2").split()
    assert {parsed_trailers(repo, sha)[-1] for sha in landed} == {
        "Writer-Agent: awriterone",
        "Writer-Agent: awritertwo",
    }


# ---- the sync-to-dev step (operator rulings ASKED 2026-12-05) -------------------


def _landing_tail(monkeypatch, rc=0):
    """Make `repo` read as the landing tree and record every `land_tail` call; the copy itself is branch_sync's, tested in test_dev_branch_sync.py."""
    seen: list[str] = []

    def tail(live, emit, **_kw):
        seen.append(str(live))
        emit("note: sync-to-dev recorded")
        return rc

    monkeypatch.setattr(run.branch_sync, "is_landing", lambda _live: True)
    monkeypatch.setattr(run.branch_sync, "land_tail", tail)
    return seen


def test_a_landing_tree_land_copies_down_after_its_gc(repo, monkeypatch):
    seen = _landing_tail(monkeypatch)
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    rc, lines = land_all(
        repo, [sha], Calls(repo), messages={sha: boxed_message()}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 0, lines
    assert seen == [str(repo)]
    step = next(i for i, line in enumerate(lines) if line.startswith("step sync-to-dev rc=0"))
    assert step > next(i for i, line in enumerate(lines) if line.startswith("step gc ")), lines


def test_a_landing_tree_land_whose_copy_conflicts_exits_1(repo, monkeypatch):
    _landing_tail(monkeypatch, rc=1)
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    rc, lines = land_all(
        repo, [sha], Calls(repo), messages={sha: boxed_message()}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 1, lines
    assert any(line.startswith("step sync-to-dev rc=1") for line in lines), lines
    assert "step followup recorded rc=0" in lines, "the rest of the tail still runs"


def test_control_a_development_tree_land_copies_nothing(repo, monkeypatch):
    calls: list[str] = []

    def tail(live, _emit, **_kw):
        calls.append(live)
        return 0

    monkeypatch.setattr(run.branch_sync, "land_tail", tail)
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    rc, lines = land_all(
        repo, [sha], Calls(repo), messages={sha: boxed_message()}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 0, lines
    assert calls == []
    assert not any(line.startswith("step sync-to-dev") for line in lines), lines


def test_a_landing_tree_batch_copies_down_once_after_its_tails(repo, monkeypatch):
    seen = _landing_tail(monkeypatch)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made])
    assert rc == 0, lines
    assert seen == [str(repo)]
    step = next(i for i, line in enumerate(lines) if line.startswith("step sync-to-dev rc=0"))
    assert step > max(i for i, line in enumerate(lines) if line.startswith("step gc ")), lines


def test_control_a_development_tree_batch_copies_nothing(repo):
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made])
    assert rc == 0, lines
    assert not any(line.startswith("step sync-to-dev") for line in lines), lines


def test_a_path_already_dirty_before_the_regenerate_is_not_staged_into_the_pick(repo):
    first, _second = _two_picks_over_a_second_region_file(repo)
    (repo / "doc2.md").write_text("USER EDIT\n" + REGION % "old")
    lines: list[str] = []
    run.execute(plan_for(repo, [first]), emit=lines.append, gen_cmd=GEN_ALL_CMD)
    committed = sh(repo, "show", "--name-only", "--format=", "HEAD").split()
    assert "doc2.md" not in committed, lines


def test_a_gen_docs_rewrite_of_a_path_the_pick_staged_rides_the_pick(repo):
    """The pick changes doc2.md cleanly (git stages it) and conflicts on doc.md; gen-docs then rewrites both. doc2.md was listed by `git status` before the generator only because the pick staged it, so its rewrite is the pick's and is staged too. Left unstaged, `git rebase --continue` refuses on the unstaged change (the 2026-12-17 refresh of lease d778be9d-1713, on CLAUDE.md)."""
    (repo / "doc2.md").write_text("top\n" + REGION % "old")
    sh(repo, "add", "--", "doc2.md")
    sh(repo, "commit", "-q", "-m", "chore: second region file", "--", "doc2.md")
    sha = lease_commit(
        repo,
        {"doc.md": "intro\n" + REGION % "from-lease", "doc2.md": "TOP\n" + REGION % "stale"},
        "feat: doc and doc2",
    )
    live_commit(repo, {"doc.md": "intro\n" + REGION % "from-head"}, "chore: doc head")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_ALL_CMD) == 0, lines
    assert sh(repo, "status", "--porcelain") == "", lines
    assert sh(repo, "show", "HEAD:doc2.md") == ("TOP\n" + REGION % REGEN).strip()


def test_an_unreadable_status_after_the_regenerate_is_a_named_stop(repo, monkeypatch):
    sha = lease_commit(repo, {"doc.md": "intro\n" + REGION % "from-lease"}, "feat: doc")
    live_commit(repo, {"doc.md": "intro\n" + REGION % "from-head"}, "chore: doc head")
    real = run._dirty_digests
    calls = []

    def second_call_breaks(live):
        calls.append(live)
        if len(calls) > 1:
            raise RuntimeError("git status in x failed: boom")
        return real(live)

    monkeypatch.setattr(run, "_dirty_digests", second_call_breaks)
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append, gen_cmd=GEN_CMD) == 1
    assert "stop: status failed for doc.md; the cherry-pick is left in progress" in lines
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()


def _unstage_fixture(repo, own):
    """A lease commit adding `own` files, and the runner and lines `_take_back_staged` reports into; the checkout stays on live."""
    sha = new_lease_commit(repo, dict.fromkeys(own, "x\n"), NONE_BOX)
    lines: list[str] = []
    return sha, run.Runner(lines.append), lines


def test_take_back_staged_puts_back_the_renumbered_form_of_the_leases_migration(repo):
    """The renumbering moves a lease's `drizzle/0005_a.sql` to the next free number, so the staged `0006_a.sql` is the lease's own."""
    sha, runner, lines = _unstage_fixture(repo, ["drizzle/0005_a.sql"])
    (repo / "drizzle").mkdir(exist_ok=True)
    (repo / "drizzle" / "0006_a.sql").write_text("x\n")
    sh(repo, "add", "--", "drizzle/0006_a.sql")
    assert run._take_back_staged("l1", ".", repo, [sha], runner) is True, lines
    assert sh(repo, "diff", "--cached", "--name-only") == "", lines


def test_take_back_staged_leaves_a_foreign_migration_file_alone(repo):
    """A staged migration of another session (a different slug) beside the lease's own is not the lease's to drop: the rollback is refused and its working-tree edit stays."""
    sha, runner, lines = _unstage_fixture(repo, ["drizzle/0005_a.sql"])
    (repo / "drizzle").mkdir(exist_ok=True)
    (repo / "drizzle" / "0006_other.sql").write_text("foreign\n")
    sh(repo, "add", "--", "drizzle/0006_other.sql")
    (repo / "drizzle" / "0006_other.sql").write_text("foreign, edited after staging\n")
    assert run._take_back_staged("l1", ".", repo, [sha], runner) is False
    assert (repo / "drizzle" / "0006_other.sql").read_text() == "foreign, edited after staging\n"
    assert "A" in sh(repo, "status", "--porcelain", "--", "drizzle/0006_other.sql")
    assert lines == [], "no unstage step ran"


def test_take_back_staged_puts_back_both_sides_of_a_staged_rename(repo):
    """A stopped `cherry-pick -n` of a commit that renames a migration (lease d778be9d-1770, `drizzle/0232_drop_stripe_columns.sql` held under `drizzle-held/`) stages the rename. `git diff --cached --name-only` detects it and names only the new path, so the unstage put back the added side and left the deletion staged, and the rollback was refused with the account checkout ahead of its gitlink."""
    (repo / "drizzle").mkdir()
    (repo / "drizzle" / "0232_a.sql").write_text("ALTER TABLE t DROP COLUMN c;\n")
    sh(repo, "add", "--", "drizzle/0232_a.sql")
    sh(repo, "commit", "-q", "-m", "migration", "--", "drizzle/0232_a.sql")
    sh(repo, "switch", "-q", "-c", "lease-rename", "live")
    (repo / "drizzle-held").mkdir()
    sh(repo, "mv", "drizzle/0232_a.sql", "drizzle-held/0232_a.sql")
    sh(repo, "commit", "-q", "-m", "hold the migration")
    sha = sh(repo, "rev-parse", "HEAD")
    sh(repo, "switch", "-q", "live")
    sh(repo, "cherry-pick", "-n", sha)
    lines: list[str] = []
    runner = run.Runner(lines.append)
    assert run._take_back_staged("l1", ".", repo, [sha], runner) is True, lines
    assert sh(repo, "status", "--porcelain") == "", lines
    assert (repo / "drizzle" / "0232_a.sql").read_text() == "ALTER TABLE t DROP COLUMN c;\n"
    assert not (repo / "drizzle-held" / "0232_a.sql").exists()
    assert any("2 path(s) of the stopped pick put back to HEAD" in line for line in lines), lines


def test_control_take_back_staged_ignores_a_foreign_drizzle_file_when_the_lease_has_no_migration(
    repo,
):
    """Control: a lease that touches no migration never took the drizzle folder as its own."""
    sha, runner, _lines = _unstage_fixture(repo, ["code2.txt"])
    (repo / "drizzle").mkdir(exist_ok=True)
    (repo / "drizzle" / "0006_other.sql").write_text("foreign\n")
    sh(repo, "add", "--", "drizzle/0006_other.sql")
    assert run._take_back_staged("l1", ".", repo, [sha], runner) is False


# ---- worklist #8d7d86a5: a repair brief for a red the branch already had ----
#
# The marker cached `ok` for `check:ci-review-resolutions` 260 commits back. That gate reads `agent/reviews/<branch>/` and the branch name, outside its `paths`, so the cache was never dropped; the branch gained open findings, and every batch after lease d778be9d-514 (only `package.json`) read the red as that lease's, kept `family-ci-review.md` open and sent its writer to repair a gate that a lease reads green.


def _carry_rules(repo, env_gates=(), exempt=(), kind="history"):
    """Commit a gate lock and a carry-exempt.json naming `env_gates` (an `env` entry each) and `exempt` (each of `kind`), at the paths `GateCommands` reads by default."""
    rows = [{"id": g, "env": {"GITHUB_HEAD_REF": "${{ github.head_ref }}"}} for g in env_gates]
    doc = {"schema": 1, "exempt": [{"id": g, "kind": kind} for g in exempt]}
    files = {
        "scripts/ci-runner/gates.lock.json": json.dumps(rows),
        ".ci/policy/carry-exempt.json": json.dumps(doc),
    }
    for name, text in files.items():
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_text(text)
    sh(repo, "add", "--", *files)
    live_commit(repo, files, "chore: the carry rules")


def _carrying(fake):
    """`fake` (a `fake_gates` command pair) reading the checkout's own carry rules, with no receipt command (every gate receipted)."""
    return run.GateCommands(fake.select, fake.only, receipts="")


def test_batch_a_red_the_branch_already_had_writes_no_brief_for_a_gate_read_outside_the_tree(
    repo, tmp_path
):
    fake, runs = fake_gates(tmp_path, rules=[("check:state", ["*"], True)], per_path=False)
    _carry_rules(repo, env_gates=["check:state"])
    plant_marker(repo, known={"check:state": "ok"})
    one = batch_lease(repo, "l1", {"package.json": "{}\n"})
    rc, lines = land_batch([one[0]], gates=_carrying(fake))
    assert rc == 0, lines
    assert runs() == [["check:state"], ["check:state"]], "the cached ok is not trusted: a base run"
    assert any("1 red before the picks (check:state)" in line for line in lines), lines
    assert not any(line.startswith("repair brief:") for line in lines), lines
    assert not (repo / ".git" / run.BRIEFS_DIR / "family-state.md").exists()
    assert marker_of(repo)["open_delta"] == {}, "no area is opened"
    assert one[1].ran == FULL, "the lease is not blamed: its ticks run"


def _whole_tree_batch(repo, tmp_path, gate, **row):
    """One batch whose lease adds f1.txt, over a lock that holds `gate`; the runner's selection never names it, and it is red once f1.txt exists. Returns `(lines, gate runs)`."""
    fake, runs = fake_gates(tmp_path, rules=[(gate, ["never/**"], "f1.txt")], per_path=False)
    _carry_rules(repo)
    lock = "scripts/ci-runner/gates.lock.json"
    (repo / lock).write_text(json.dumps([{"id": gate, "gate": True, **row}]))
    live_commit(repo, {lock: (repo / lock).read_text()}, "chore: the lock")
    plant_marker(repo, known={gate: "ok"})
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    _rc, lines = land_batch([one[0]], gates=_carrying(fake))
    return lines, runs()


def test_batch_runs_a_gate_that_declares_no_input_though_no_path_selects_it(repo, tmp_path):
    """2026-12-22: check:ci-env-registry declares no paths, so none of 40 gate runs read it and seven unregistered reads landed."""
    lines, runs = _whole_tree_batch(repo, tmp_path, "check:whole")
    assert ["check:whole"] in runs, lines
    assert any("1 NEW red (check:whole)" in line for line in lines), "\n".join(lines)
    assert marker_of(repo)["open_delta"] == {"check:whole": "family:whole"}, "the red is held open"


@pytest.mark.parametrize(
    ("gate", "row"),
    [
        ("check:scoped", {"paths": ["never/**"]}),
        ("check:listed", {"lists": ["never"]}),
        ("check:named", {"names": ["never/*"]}),
        ("check:ci-only", {"ciOnly": "a reason"}),
        ("check:ci-pytest", {}),
    ],
)
def test_control_a_scoped_ci_only_or_heavy_gate_is_not_added(repo, tmp_path, gate, row):
    _lines, runs = _whole_tree_batch(repo, tmp_path, gate, **row)
    assert not any(gate in ids for ids in runs), runs


def test_every_heavy_gate_left_out_is_a_live_gate_without_inputs():
    """An entry that no longer names such a gate hides nothing and is dead weight, so it goes."""
    rows = json.loads((paths.repo_root() / "scripts/ci-runner/gates.lock.json").read_text())
    whole = {r["id"] for r in rows if run.reads_whole_tree(r)}
    assert set(run.WHOLE_TREE_HEAVY) <= whole


def test_control_the_same_batch_with_the_gate_carried_blames_the_lease_and_writes_the_brief(
    repo, tmp_path
):
    fake, runs = fake_gates(tmp_path, rules=[("check:state", ["*"], True)], per_path=False)
    _carry_rules(repo)
    plant_marker(repo, known={"check:state": "ok"})
    one = batch_lease(repo, "l1", {"package.json": "{}\n"})
    rc, lines = land_batch([one[0]], gates=_carrying(fake))
    assert rc == 1, lines
    assert runs() == [["check:state"]], "the cache answers the base, so the red reads NEW"
    assert "repair brief: area family:state" in lines, lines
    assert (repo / ".git" / run.BRIEFS_DIR / "family-state.md").is_file()
    assert marker_of(repo)["open_delta"] == {"check:state": "family:state"}, "an in-tree red opens"
    assert not any("read state outside the tree" in line for line in lines), lines


def test_control_a_gate_read_outside_the_tree_that_the_picks_turn_red_still_gets_its_brief(
    repo, tmp_path
):
    fake, _runs = fake_gates(tmp_path, rules=[("check:state", ["*"], "f1.txt")], per_path=False)
    _carry_rules(repo, exempt=["check:state"])
    plant_marker(repo, known={"check:state": "ok"})
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=_carrying(fake))
    assert rc == 1, lines
    assert any("1 NEW red (check:state)" in line for line in lines), lines
    brief = (repo / ".git" / run.BRIEFS_DIR / "family-state.md").read_text().splitlines()
    assert "gates: check:state" in brief, brief
    assert land_delta.OUTSIDE_LINE % "check:state" in brief, "it says a lease cannot rerun it"
    assert any(
        line.startswith("note: new red gate(s) check:state read state outside the tree")
        for line in lines
    ), lines
    assert marker_of(repo)["open_delta"] == {}, "it opens no area, so no later lease waits on it"


def test_batch_carry_rules_that_cannot_be_read_drop_the_whole_cache(repo, tmp_path):
    fake, runs = fake_gates(tmp_path, rules=[("check:a", ["*"], False)], per_path=False)
    plant_marker(repo, known={"check:a": "ok"})
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=_carrying(fake))
    assert rc == 0, lines
    assert any(
        line.startswith("base: the carry rules") and "no cached status is trusted" in line
        for line in lines
    ), lines
    assert runs() == [["check:a"], ["check:a"]], "fail closed: the cached gate runs on the base"


# ---- worklist #a43284ad: an open area of a gate read outside the tree holds no lease ----
#
# `check:ci-cf-inventory` and `check:ci-cf-inventory-readonly` list the live Cloudflare account; after the free-budget worker landed they read red until a production release, and their area plan:PLAN-sma-executor-cost.md deferred lease d778be9d-816 and the family:ci-i18n repair behind it.

OUTSIDE_OPEN = {"check:state": "plan:PLAN-sma-executor-cost.md"}


def test_batch_an_open_area_of_a_gate_read_outside_the_tree_holds_no_lease_and_closes(
    repo, tmp_path
):
    fake, _runs = fake_gates(tmp_path, rules=[("check:state", ["f2.txt"], True)], per_path=False)
    _carry_rules(repo, exempt=["check:state"])
    plant_marker(repo, sha="", open_delta=OUTSIDE_OPEN)
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([two[0]], gates=_carrying(fake))
    assert not any(line.startswith("deferred:") for line in lines), lines
    assert any(line.startswith("step picks l2 rc=0") for line in lines), lines
    assert (repo / "f2.txt").exists(), "the lease touching the gate's inputs is picked"
    assert (
        "note: area plan:PLAN-sma-executor-cost.md: gate(s) check:state read state outside the tree"
        in "\n".join(lines)
    ), lines
    assert any("1 red and already open (check:state)" in line for line in lines), lines
    assert two[1].ran == FULL, "a red already open blames nobody: the tail runs"
    assert rc == 0, lines
    marker = marker_of(repo)
    assert marker["open_delta"] == {}, "the outside row leaves the marker"
    assert marker["sha"] == sh(repo, "rev-parse", "HEAD"), "nothing else held: it advances"


def test_control_an_open_area_of_an_in_tree_gate_still_defers_the_lease(repo, tmp_path):
    fake, _runs = fake_gates(tmp_path, rules=[("check:state", ["f2.txt"], True)], per_path=False)
    _carry_rules(repo)
    plant_marker(repo, sha="", open_delta=OUTSIDE_OPEN)
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([two[0]], gates=_carrying(fake))
    assert rc == 1, lines
    held = [line for line in lines if line.startswith("deferred: lease l2")]
    assert held, lines
    assert "touches the open area plan:PLAN-sma-executor-cost.md (gate(s) check:state)" in held[0]
    assert not (repo / "f2.txt").exists(), "the held lease is not picked"
    assert not any("read state outside the tree" in line for line in lines), lines
    assert marker_of(repo)["open_delta"] == OUTSIDE_OPEN, "the in-tree area stays open"


def test_batch_an_open_area_of_an_env_gate_holds_no_lease(repo, tmp_path):
    """The cloud-token gates (`check:ci-cf-inventory`) are released by their `env` entry alone."""
    fake, _runs = fake_gates(tmp_path, rules=[("check:state", ["f2.txt"], True)], per_path=False)
    _carry_rules(repo, env_gates=["check:state"])
    plant_marker(repo, sha="", open_delta=OUTSIDE_OPEN)
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([two[0]], gates=_carrying(fake))
    assert not any(line.startswith("deferred:") for line in lines), lines
    assert (repo / "f2.txt").exists(), lines
    assert marker_of(repo)["open_delta"] == {}, lines
    assert rc == 0, lines


@pytest.mark.parametrize(
    ("gate", "kind"),
    [
        ("check:state", "cache"),
        ("check:ci-runner-selftest", "history"),
        ("check:ci-guard-mutations", "history"),
        ("check:ci-guard-mention-anchoring", "history"),
        ("check:ci-paths-origin", "history"),
        ("check:ci-renet-types", "history"),
        ("check:ci-commit-citations", "history"),
        ("check:ci-gate-paths-honest", "history"),
    ],
)
def test_control_an_open_area_of_a_cache_kind_or_code_verdict_gate_still_defers_the_lease(
    repo, tmp_path, gate, kind
):
    """A carry-exempt gate of kind `cache` (`check:ci-pytest`) and a `CODE_VERDICT_GATES` gate of kind `history` turn red on code a lease wrote, so they hold the leases that select them as before. The network ones a landing no longer selects (`land_delta.landing_gates`, test_dev_land_delta_exempt.py)."""
    fake, _runs = fake_gates(tmp_path, rules=[(gate, ["f2.txt"], True)], per_path=False)
    _carry_rules(repo, exempt=[gate], kind=kind)
    open_delta = {gate: "family:held"}
    plant_marker(repo, sha="", open_delta=open_delta)
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([two[0]], gates=_carrying(fake))
    assert rc == 1, lines
    held = [line for line in lines if line.startswith("deferred: lease l2")]
    assert held, lines
    assert "touches the open area family:held (gate(s) %s)" % gate in held[0], lines
    assert not (repo / "f2.txt").exists(), "the held lease is not picked"
    assert not any("read state outside the tree" in line for line in lines), lines
    assert marker_of(repo)["open_delta"] == open_delta, lines


def test_control_a_new_red_of_a_cache_kind_gate_opens_its_area(repo, tmp_path):
    fake, _runs = fake_gates(tmp_path, rules=[("check:state", ["*"], "f1.txt")], per_path=False)
    _carry_rules(repo, exempt=["check:state"], kind="cache")
    plant_marker(repo, known={"check:state": "ok"})
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=_carrying(fake))
    assert rc == 1, lines
    assert any("1 NEW red (check:state)" in line for line in lines), lines
    assert not any(line.startswith("note: new red gate(s)") for line in lines), lines
    assert marker_of(repo)["open_delta"] == {"check:state": "family:state"}, lines
    brief = (repo / ".git" / run.BRIEFS_DIR / "family-state.md").read_text().splitlines()
    assert land_delta.OUTSIDE_LINE % "check:state" in brief, "the brief still says it is uncached"


def test_gates_outside_reads_the_exempt_kinds_and_names_an_unreadable_file(tmp_path):
    (tmp_path / "lock.json").write_text(json.dumps([{"id": "check:e", "env": {"T": "x"}}]))
    exempt = [{"id": "check:n", "kind": "network"}, {"id": "check:c", "kind": "cache"}]
    (tmp_path / "ex.json").write_text(json.dumps({"schema": 1, "exempt": exempt}))
    gates = run.Gates(tmp_path, run.GateCommands("s", "o", "lock.json", "ex.json"), lambda _l: None)
    assert gates.outside() == (frozenset({"check:e", "check:n"}), "")
    assert gates.uncached() == (frozenset({"check:e", "check:n", "check:c"}), "")
    broken = run.Gates(
        tmp_path, run.GateCommands("s", "o", "lock.json", "no.json"), lambda _l: None
    )
    found, problem = broken.outside()
    assert found is None, found
    assert "could not be read" in problem, problem
    assert "no.json" in problem, problem


@pytest.mark.parametrize("gate", ["check:ci-plan-boxes", "check:ci-pr-task-trailers"])
def test_batch_an_open_area_of_a_history_gate_no_lease_writes_holds_no_lease(repo, tmp_path, gate):
    """A history gate that reads only `agent/**` or commit trailers stays released."""
    fake, _runs = fake_gates(tmp_path, rules=[(gate, ["f2.txt"], True)], per_path=False)
    _carry_rules(repo, exempt=[gate], kind="history")
    plant_marker(repo, sha="", open_delta={gate: "family:released"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([two[0]], gates=_carrying(fake))
    assert not any(line.startswith("deferred:") for line in lines), lines
    assert (repo / "f2.txt").exists(), lines
    assert marker_of(repo)["open_delta"] == {}, lines
    assert rc == 0, lines


def test_batch_unreadable_carry_rules_say_so_and_every_open_area_keeps_holding(repo, tmp_path):
    fake, _runs = fake_gates(tmp_path, rules=[("check:state", ["f2.txt"], True)], per_path=False)
    plant_marker(repo, sha="", open_delta=OUTSIDE_OPEN)
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([two[0]], gates=_carrying(fake))
    assert rc == 1, lines
    assert any(
        line.startswith("note: the carry rules")
        and "no open gate can be told to read state outside the tree" in line
        for line in lines
    ), lines
    assert any(line.startswith("deferred: lease l2") for line in lines), "fail closed: it waits"
    assert marker_of(repo)["open_delta"] == OUTSIDE_OPEN, lines


@pytest.mark.parametrize(
    ("lock", "exempt", "named"),
    [("gates.lock.json", "", "the exempt file"), ("", "exempt.json", "the gate lock")],
)
def test_carry_rules_naming_one_file_only_say_which_is_missing(tmp_path, lock, exempt, named):
    """Review 32454e61.3: one of the two carry-rule files unset never reads the checkout directory as a file."""
    gates = run.Gates(tmp_path, run.GateCommands("s", "o", lock, exempt), lambda _line: None)
    found, problem = gates.uncached()
    assert found is None
    assert "but not %s" % named in problem, problem
    assert "Is a directory" not in problem, problem


def test_control_carry_rules_naming_neither_file_declare_nothing_uncached(tmp_path):
    gates = run.Gates(tmp_path, run.GateCommands("s", "o", "", ""), lambda _line: None)
    assert gates.uncached() == (frozenset(), "")


def _selected(paths_changed):
    root = pathlib.Path(__file__).resolve().parents[3]
    return {a["id"] for a in run._generator_artifacts(root, paths_changed)}


@pytest.mark.parametrize(
    "touched",
    [
        "packages/www/src/content/docs/en/overview.md",
        "packages/www/src/content/blog/en/post.md",
        "packages/www/scripts/generate-search-index.js",
    ],
)
def test_search_index_generator_runs_when_a_batch_touches_its_inputs(touched):
    """The landing regenerated no search index, so every landed docs page left packages/www/public/search-index*.json stale."""
    assert "search-index" in _selected([touched])


def test_search_index_generator_is_not_selected_by_unrelated_paths():
    assert "search-index" not in _selected(["packages/cli/src/index.ts", "agent/plans/QUEUE.md"])
    assert "search-index" not in _selected(["packages/www/public/search-index-en.json"])


# ---- worklist #29d3123a: a repair brief names only the commits its gate's report ties to a finding ----
#
# The brief of `check:ci-review-resolutions` named lease d778be9d-514 (commit b5b90b3d14, only `package.json`) and its writer while its own findings line read "none read from the report": the lease was blamed because its paths select the gate, and the Stop hook's `red-unrouted` check ordered that writer resumed for a red it did not cause.


def _unrouted(repo, tmp_path, writers):
    """The rows the Stop hook's `red-unrouted` check holds on for the briefs `repo` keeps, with `writers` as this session's agents and a transcript holding no SendMessage."""
    transcript = tmp_path / "lead.jsonl"
    transcript.write_text("")
    return wl_checks.red_unrouted_rows(repo / ".git" / run.BRIEFS_DIR, transcript, set(writers))


def test_batch_a_red_whose_report_ties_no_finding_to_the_lease_names_no_writer(repo, tmp_path):
    """The gate's finding key names no path the lease changed, so the brief names no commit and no writer, and the hook orders no resume."""
    fake, _runs = fake_gates(tmp_path, rules=[("check:state", ["*"], True)], per_path=False)
    plant_marker(repo, known={"check:state": "ok"})
    lease_record(repo, "l1", agent="awriterone")
    one = batch_lease(repo, "l1", {"package.json": "{}\n"})
    rc, lines = land_batch([one[0]], gates=fake)
    assert rc == 1, lines
    brief = (repo / ".git" / run.BRIEFS_DIR / "family-state.md").read_text().splitlines()
    assert "findings check:state: key:check:state" in brief, brief
    assert not any("awriterone" in line for line in brief), brief
    assert not any(one[2][:12] in line for line in brief), "no commit is named"
    assert run.UNTIED_WRITERS_LINE in brief, brief
    assert run.UNTIED_COMMITS_LINE in brief, brief
    assert run.UNTIED_WRITERS_LINE in lines, "the printed brief says the same"
    assert _unrouted(repo, tmp_path, ["awriterone"]) == [], "no resume is ordered"


def test_control_a_red_whose_finding_names_the_lease_path_names_its_writer_and_routes(
    repo, tmp_path
):
    gates, _runs = fake_gates(tmp_path, red=["f2.txt"])
    plant_marker(repo, sha=sh(repo, "rev-parse", "HEAD"), known={"g:code.txt": "ok"})
    lease_record(repo, "l2", agent="awritertwo")
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([two[0]], gates=gates)
    assert rc == 1, lines
    brief = (repo / ".git" / run.BRIEFS_DIR / "family-f2.txt.md").read_text().splitlines()
    assert "writers: awritertwo" in brief, brief
    assert run.UNTIED_WRITERS_LINE not in brief, brief
    rows = _unrouted(repo, tmp_path, ["awritertwo"])
    assert [writers for _path, writers in rows] == [["awritertwo"]], rows


def test_tie_area_keeps_only_the_leases_a_finding_key_names():
    one = land_delta.Lease("l1", ("package.json",), ("a" * 40,), (), "w1")
    two = land_delta.Lease("l2", ("agent/plans/PLAN-x.md",), ("b" * 40,), (), "w2")
    area = land_delta.Area(
        "family:x",
        ("check:x",),
        {"check:x": ("P-A2:agent/plans/PLAN-x.md#abcd1234",)},
        ("l1", "l2"),
        ("a" * 40, "b" * 40),
        ("agent/plans/PLAN-x.md", "package.json"),
        writers=("w1", "w2"),
    )
    tied = run.tie_area(area, [one, two])
    assert (tied.leases, tied.commits, tied.writers) == (("l2",), ("b" * 40,), ("w2",)), tied
    assert tied.files == ("agent/plans/PLAN-x.md",), tied
    assert run.tie_area(area._replace(findings={}), [one, two]).leases == ()
    near = area._replace(findings={"check:x": ("rule:agent/plans/PLAN-x.mdx",)})
    assert run.tie_area(near, [one, two]).leases == (), "a longer path is not the lease's path"


def test_batch_rewrites_an_open_brief_that_blames_a_lease_its_report_does_not_tie(repo, tmp_path):
    """A brief written before the tie, still open, is rewritten on the next batch so the hook stops ordering a resume; a brief whose finding names its files is left as written."""
    folder = repo / ".git" / run.BRIEFS_DIR
    folder.mkdir()
    stale = (
        "repair brief: area family:ci-review\ngates: check:ci-review-resolutions\n"
        "findings check:ci-review-resolutions: none read from the report\n"
        "leases: d778be9d-514\ncommits: b5b90b3d1448\nfiles: package.json\n"
        "writers: aff517c2e64d130c8\ncwd: .\n"
    )
    kept = stale.replace("none read from the report", "rule:package.json").replace(
        "family:ci-review", "family:ci-kept"
    )
    (folder / "family-ci-review.md").write_text(stale)
    (folder / "family-ci-kept.md").write_text(kept)
    open_delta = {"check:ci-review-resolutions": "family:ci-review", "check:k": "family:ci-kept"}
    plant_marker(repo, open_delta=open_delta)
    rules = [(gate, ["*"], True) for gate in open_delta]
    gates, _runs = fake_gates(tmp_path, rules=rules)
    repair = NONE_BOX + "Land-Repair: family:ci-review\nLand-Repair: family:ci-kept\n"
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"}, repair)
    _rc, lines = land_batch([one[0]], gates=gates)
    assert marker_of(repo)["open_delta"] == open_delta, lines
    text = (folder / "family-ci-review.md").read_text().splitlines()
    assert run.UNTIED_WRITERS_LINE in text, (text, lines)
    assert "commits: b5b90b3d1448" not in text, text
    assert "files: package.json" in text, "the selecting files stay named"
    assert (folder / "family-ci-kept.md").read_text() == kept, "control: a tied brief is untouched"
    routed = [
        pathlib.Path(path).name for path, _w in _unrouted(repo, tmp_path, ["aff517c2e64d130c8"])
    ]
    assert routed == ["family-ci-kept.md"], "only the tied brief orders a resume"


# ---- queue entry 290: a generator input dirtied while the batch ran ----
#
# Six leases were picked, then the generate step stopped on agent/plans/PLAN-executor-account-routes.md, which the lead edited in the main checkout during the minutes of picking: every lease landed, none was checked or ticked.


def _preflight_passes(monkeypatch):
    """The preflight read a clean checkout; the dirt arrives afterwards."""
    monkeypatch.setattr(run, "_preflight", lambda leases, _paths, _run: (leases, [], False))


def test_290_a_input_dirtied_after_the_preflight_defers_its_lease_before_any_pick(
    repo, tmp_path, monkeypatch
):
    queue_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"plans/b.txt": "b\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    _preflight_passes(monkeypatch)
    _write(repo, "plans/hand.txt", "an edit begun after the preflight\n")
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 1, lines
    assert any(
        line.startswith("deferred: lease l1: the checkout holds uncommitted work")
        and "(plans/hand.txt)" in line
        for line in lines
    ), lines
    assert not any(line.startswith("step picks l1") for line in lines), lines
    assert not any(line.startswith("stop: generate") for line in lines), lines
    assert (one[1].ran, two[1].ran) == ([], FULL), lines


def test_290_control_a_clean_checkout_still_lands_both_leases(repo, tmp_path, monkeypatch):
    queue_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"plans/b.txt": "b\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    _preflight_passes(monkeypatch)
    rc, lines = land_batch([one[0], two[0]], gates=gates)
    assert rc == 0, lines
    assert (one[1].ran, two[1].ran) == (FULL, FULL), lines


def test_290_control_a_dirty_file_no_hit_artifact_reads_does_not_stop_the_batch(
    repo, tmp_path, monkeypatch
):
    queue_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"plans/b.txt": "b\n"})
    _preflight_passes(monkeypatch)
    _write(repo, "unrelated.txt", "an edit no generator reads\n")
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert not any(line.startswith(("deferred:", "stop:")) for line in lines), lines
    assert one[1].ran == FULL, lines


def test_290_the_post_pick_stop_names_the_commands_that_finish_the_batch(
    repo, tmp_path, monkeypatch
):
    queue_fixture(repo)
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"plans/b.txt": "b\n"})
    _preflight_passes(monkeypatch)
    monkeypatch.setattr(run, "_fresh_dirt", lambda _plan, _emit: "")
    _write(repo, "plans/hand.txt", "an edit begun during the picks\n")
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 1, lines
    assert any(
        line.startswith("stop: generate: uncommitted generator input(s) plans/hand.txt")
        for line in lines
    )
    hint = next(line for line in lines if line.startswith("recover: "))
    for part in ("queue_gen.py", "npm run ci -- --narrow", "(l1)"):
        assert part in hint, hint
    assert "`./run.sh worktree land <id> --all --me <me>`" in hint, hint


# ---- item #7e880f59: a refused generated-outputs commit leaves nothing staged, and gen-docs rides the commit ----
#
# Entries 355 and 391 (2026-12-06): `gate-bind` rewrote .github/workflows/ci-quality.yml, the commit-policy hook refused the generated commit because the doc regions that read the workflow were left stale, the `git add` stayed staged, and every later batch refused with "staged changes" (entries 360 and 397) until a hand commit.


def _refusing_hook(repo, script):
    """A git pre-commit hook in the fixture repo; `script` is its shell body."""
    hook = repo / ".git" / "hooks" / "pre-commit"
    hook.parent.mkdir(parents=True, exist_ok=True)
    hook.write_text("#!/bin/sh\n" + script)
    hook.chmod(0o755)


def _staged(repo):
    return sh(repo, "diff", "--cached", "--name-only")


def _gen_entry(repo):
    """The checkout holds gen-docs' entry, the file the commit-policy hook and the land step key gen-docs on."""
    _write(repo, run.GEN_ENTRY_REL, "// fixture entry\n")
    sh(repo, "add", "--", run.GEN_ENTRY_REL)
    sh(repo, "commit", "-q", "-m", "chore: gen entry", "--", run.GEN_ENTRY_REL)


def test_7e880f59_a_refused_generated_commit_unstages_its_outputs_and_fails_loudly(repo):
    registry_fixture(repo)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"contract/input.txt": "lease\n"}, message)
    _refusing_hook(repo, "echo 'commit-policy: refused' >&2\nexit 1\n")
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 1, lines
    assert _staged(repo) == "", "the refused commit left %s staged" % _staged(repo)
    assert (repo / CONTRACT).read_text() == "{\"generated\": 'lease'}\n", "the content stays"
    step = [line for line in lines if line.startswith("step commit generated rc=1")]
    assert step, lines
    assert "commit-policy: refused" in step[0], lines
    assert "unstaged: %s (the refused commit kept the working-tree content)" % CONTRACT in lines, (
        lines
    )
    assert "stop: the regenerated outputs %s are left uncommitted" % CONTRACT in lines, lines
    assert top_steps(lines)[-1] == "generate", lines


def test_7e880f59_control_an_admitted_generated_commit_unstages_nothing(repo):
    registry_fixture(repo)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"contract/input.txt": "lease\n"}, message)
    _refusing_hook(repo, "exit 0\n")
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 0, lines
    assert not any(line.startswith("unstaged:") for line in lines), lines
    assert sh(repo, "log", "-1", "--format=%s").startswith("chore(land): regenerate contract")


def test_7e880f59_a_path_staged_before_the_commit_is_not_unstaged(repo):
    registry_fixture(repo)
    _refusing_hook(repo, "exit 1\n")
    _write(repo, CONTRACT, "dirty\n")
    _write(repo, "peer.txt", "staged by someone else\n")
    sh(repo, "add", "--", "peer.txt")
    lines: list[str] = []
    ok = run._commit_outputs(
        repo, run.Runner(lines.append), "commit generated", [CONTRACT], ["chore: x"], GEN_CMD
    )
    assert ok is None, lines
    assert _staged(repo) == "peer.txt", "only the call's own paths are unstaged"


def test_7e880f59_gen_docs_runs_before_the_generated_commit_and_its_regions_ride_along(repo):
    registry_fixture(repo)
    _gen_entry(repo)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"contract/input.txt": "lease\n"}, message)
    # The commit-policy hook stand-in: a commit staging the contract without its region file is refused.
    _refusing_hook(
        repo, "git diff --cached --name-only | grep -qx doc.md || { echo stale >&2; exit 1; }\n"
    )
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message}, gen_cmd=GEN_CMD)
    assert rc == 0, lines
    assert "step gen-docs before commit generated rc=0 0s" in lines, lines
    committed = sh(repo, "show", "--name-only", "--format=", "HEAD").splitlines()
    assert sorted(committed) == sorted([CONTRACT, "doc.md"]), committed
    assert REGEN in (repo / "doc.md").read_text()
    assert (
        "landing ran each generator and commits the moved outputs.\n\n"
        "gen-docs ran before the commit and moved doc.md, which ride along.\n\nPR-TASK: 1"
    ) in sh(repo, "log", "-1", "--format=%B")
    assert _staged(repo) == ""


def test_7e880f59_control_without_the_gen_docs_entry_no_gen_docs_runs(repo):
    registry_fixture(repo)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"contract/input.txt": "lease\n"}, message)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message}, gen_cmd=GEN_CMD)
    assert rc == 0, lines
    assert not any("gen-docs before" in line for line in lines), lines
    assert REGEN not in (repo / "doc.md").read_text()
    assert sh(repo, "show", "--name-only", "--format=", "HEAD").splitlines() == [CONTRACT]


def test_gen_docs_runs_once_at_the_end_when_no_registry_output_moved(repo):
    """Red first: a pick no registry artifact reads left the gen-docs regions unrun, so a region fed by it stayed stale until the next generated commit."""
    registry_fixture(repo)
    _gen_entry(repo)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message}, gen_cmd=GEN_CMD)
    assert rc == 0, lines
    assert "step gen-docs before commit generated rc=0 0s" in lines, lines
    assert sh(repo, "log", "-1", "--format=%s") == (
        "chore(land): regenerate the gen-docs regions after lease lease1"
    )
    assert sh(repo, "show", "--name-only", "--format=", "HEAD").splitlines() == ["doc.md"]
    assert _staged(repo) == ""


def test_control_a_closing_gen_docs_that_moves_nothing_commits_nothing(repo):
    registry_fixture(repo)
    _gen_entry(repo)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    head = sh(repo, "rev-parse", "HEAD")
    still = (sys.executable, "-c", "pass")
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message}, gen_cmd=still)
    assert rc == 0, lines
    assert "step gen-docs before commit generated rc=0 0s" in lines, lines
    assert sh(repo, "rev-list", "--count", "%s..HEAD" % head) == "1", "only the pick landed"


def test_a_failing_closing_gen_docs_with_no_output_moved_claims_no_moved_region(repo):
    """Review 75aa50c5.3: the stop line said the gen-docs regions moved when the closing pass failed before establishing that."""
    registry_fixture(repo)
    _gen_entry(repo)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    broken = (sys.executable, "-c", "import sys; sys.exit(4)")
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message}, gen_cmd=broken)
    assert rc != 0, lines
    assert any(line.startswith("step gen-docs before commit generated rc=4") for line in lines), (
        lines
    )
    assert (
        "stop: the closing gen-docs pass did not commit (the step line above names the failure); whatever it left in the checkout is uncommitted"
        in lines
    ), lines
    assert not any("regions moved" in line for line in lines), lines


def test_7e880f59_a_failing_gen_docs_stops_by_name_and_stages_nothing(repo):
    registry_fixture(repo)
    _gen_entry(repo)
    message = boxed_message("Land-Check: true\n")
    sha = lease_commit(repo, {"contract/input.txt": "lease\n"}, message)
    failing = (sys.executable, "-c", "import sys; sys.stderr.write('gen broke'); sys.exit(3)")
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message}, gen_cmd=failing)
    assert rc == 1, lines
    assert "step gen-docs before commit generated rc=3 0s gen broke" in lines, lines
    assert "stop: the regenerated outputs %s are left uncommitted" % CONTRACT in lines, lines
    assert _staged(repo) == ""


def test_7e880f59_leave_clean_a_refused_commit_unstages_and_runs_gen_docs(repo):
    registry_fixture(repo)
    _gen_entry(repo)
    _refusing_hook(repo, "exit 1\n")
    start = sh(repo, "rev-parse", "HEAD~1")
    _write(repo, CONTRACT, "dirty\n")
    lines: list[str] = []
    rc = run._leave_clean(
        repo, run.Runner(lines.append), _TakeLock(), start, set(), [], gen_cmd=GEN_CMD
    )
    assert rc == 1, lines
    assert "step gen-docs before clean generated rc=0 0s" in lines, lines
    assert _staged(repo) == "", _staged(repo)
    assert any(line.startswith("unstaged: ") and "doc.md" in line for line in lines), lines
    assert (repo / CONTRACT).read_text() == "dirty\n"


def test_7e880f59_a_failed_unstage_is_named_with_its_paths(repo, monkeypatch):
    registry_fixture(repo)
    _refusing_hook(repo, "exit 1\n")
    _write(repo, CONTRACT, "dirty\n")
    real = run.retry_lock

    def retry(cwd, *args, **kw):
        if args[0] == "reset":
            return subprocess.CompletedProcess(args, 1, "", "index locked")
        return real(cwd, *args, **kw)

    monkeypatch.setattr(run, "retry_lock", retry)
    lines: list[str] = []
    ok = run._commit_outputs(
        repo, run.Runner(lines.append), "commit generated", [CONTRACT], ["chore: x"], GEN_CMD
    )
    assert ok is None, lines
    assert (
        "stop: %s staged by the refused commit could not be unstaged: index locked" % CONTRACT
        in lines
    ), lines
    assert not any(line.startswith("unstaged:") for line in lines), lines


def test_7e880f59_a_gen_docs_that_cannot_start_is_a_named_step(repo):
    registry_fixture(repo)
    _gen_entry(repo)
    _write(repo, CONTRACT, "dirty\n")
    lines: list[str] = []
    missing = (str(repo / "no-such-generator"),)
    ok = run._commit_outputs(
        repo, run.Runner(lines.append), "commit generated", [CONTRACT], ["chore: x"], missing
    )
    assert ok is None, lines
    assert len(lines) == 1, lines
    assert lines[0].startswith("step gen-docs before commit generated rc=1 0s"), lines
    assert "no-such-generator" in lines[0], lines
    assert _staged(repo) == ""


def test_7e880f59_an_unreadable_index_stops_before_any_add(repo, monkeypatch):
    registry_fixture(repo)
    _write(repo, CONTRACT, "dirty\n")

    def unreadable(_live):
        raise RuntimeError("git diff --cached failed: boom")

    monkeypatch.setattr(run, "_staged_paths", unreadable)
    lines: list[str] = []
    ok = run._commit_outputs(
        repo, run.Runner(lines.append), "commit generated", [CONTRACT], ["chore: x"], GEN_CMD
    )
    assert ok is None, lines
    assert lines == ["step commit generated rc=1 0s git diff --cached failed: boom"], lines
    assert _staged(repo) == ""


def test_7e880f59_control_gen_docs_as_the_last_generator_is_not_run_again(repo):
    registry_fixture(repo)
    _gen_entry(repo)
    _write(repo, CONTRACT, "dirty\n")
    lines: list[str] = []
    ok = run._commit_outputs(
        repo,
        run.Runner(lines.append),
        "commit generated",
        [CONTRACT],
        ["chore: x"],
        GEN_CMD,
        gen_ran=True,
    )
    assert ok == [CONTRACT], lines
    assert lines == ["step commit generated rc=0 0s"], lines
    assert REGEN not in (repo / "doc.md").read_text()


# ---- the base pair (operator task 2026-12-07, worklist #a43284ad) ----
#
# The green pair moves only on a batch that leaves nothing open, and the live marker 5c61240cf623 sat past WALK_LIMIT first-parent commits for days, so every batch dropped the whole cache: 61% of the landing gate runs were pre-pick base runs. Each batch now writes its reading as `base_sha`/`base_known`, held or not, and the next batch carries every status no diff since then touched.

SHARED = ("check:s", ["s1.txt", "s2.txt", "bad.txt"], "bad.txt")
OPEN_RED = ("check:area", ["zzz.txt"], True)


def plant_held(repo):
    """A marker held by an open area whose gate stays red, so only the base pair can carry."""
    plant_marker(repo, sha="", open_delta={"check:area": "family:area"})


def test_a_held_batch_keeps_its_judged_reading_and_the_next_batch_carries_it(repo, tmp_path):
    gates, runs = fake_gates(tmp_path, rules=[SHARED, OPEN_RED], per_path=False)
    plant_held(repo)
    one = batch_lease(repo, "l1", {"s1.txt": "x\n"})
    _rc, lines = land_batch([one[0]], gates=gates)
    marker = marker_of(repo)
    assert marker["sha"] == "", lines
    assert marker["base_sha"] == sh(repo, "rev-parse", "HEAD")
    assert marker["base_known"]["check:s"] == "ok", marker
    two = batch_lease(repo, "l2", {"s2.txt": "x\n"})
    _rc, lines = land_batch([two[0]], gates=gates)
    assert runs() == [["check:s"], ["check:area", "check:s"], ["check:area", "check:s"]], (
        "batch 1 reads check:s on its base; batch 2 carries it from the base pair and runs no base"
    )
    assert "base: every touched gate has a cached status, so no base run is made" in lines, lines


def test_a_carried_green_that_goes_red_after_the_picks_is_a_new_red_of_its_lease(repo, tmp_path):
    gates, runs = fake_gates(tmp_path, rules=[SHARED, OPEN_RED], per_path=False)
    plant_held(repo)
    one = batch_lease(repo, "l1", {"s1.txt": "x\n"})
    land_batch([one[0]], gates=gates)
    two = batch_lease(repo, "l2", {"s2.txt": "x\n", "bad.txt": "x\n"})
    rc, lines = land_batch([two[0]], gates=gates)
    assert rc == 1, lines
    assert runs()[2:] == [["check:area", "check:s"]], "carried, so no base run in batch 2"
    assert any(line.startswith("red: lease l2: new red: check:s") for line in lines), lines


def _pair_at_head(repo, base_known, **extra):
    """A held marker whose base pair sits at HEAD, so only the receipts decide what is carried."""
    doc = {
        "sha": "",
        "known": {},
        "open_delta": {"check:area": "family:area"},
        "base_sha": sh(repo, "rev-parse", "HEAD"),
        "base_known": base_known,
        **extra,
    }
    run.marker_path(repo).write_text(json.dumps(doc))


def _receipts(gates, valid, count=None):
    """`gates` whose receipts command prints `valid` as the matching receipts."""
    doc: dict[str, Any] = {
        "receipts": len(valid) if count is None else count,
        "valid": list(valid),
        "stale": {},
    }
    return gates._replace(receipts="echo %s" % shlex.quote(json.dumps(doc)))


def test_control_a_cached_red_with_no_matching_receipt_runs_on_the_base_and_its_reading_is_kept(
    repo, tmp_path
):
    """Reuse greens only (operator ruling 2026-12-11): a cached FAIL with no receipt is never carried."""
    gates, runs = fake_gates(tmp_path, rules=[SHARED, OPEN_RED], per_path=False)
    _pair_at_head(repo, {"check:s": "fail", "check:t": "fail"})
    one = batch_lease(repo, "l1", {"s1.txt": "x\n"})
    _rc, lines = land_batch([one[0]], gates=_receipts(gates, ["check:other"], count=3))
    assert runs()[0] == ["check:s"], "a red with no receipt, so the base reads it"
    assert (
        "base: 3 trace receipt(s), 1 matching; of 2 cached gate(s) 0 may be carried (0 of them green with no receipt), 0 green whose receipt is stale, 0 read state outside the tree, 2 hold no matching receipt and no green reading"
        in lines
    ), lines
    assert marker_of(repo)["base_known"] == {
        "check:s": "ok",
        "check:t": "fail",
        "check:area": "fail",
    }, (
        "check:t, untouched and unreceipted, keeps its reading; the receipt is checked when the pair is read"
    )


def test_a_cached_green_with_no_matching_receipt_and_no_selecting_diff_is_carried(repo, tmp_path):
    """Red first: no writer keeps the trace receipts current, so every cached gate re-ran on the base (1235 s of batch 1307); a green no diff since the marker selects is now carried."""
    gates, runs = fake_gates(tmp_path, rules=[SHARED, OPEN_RED], per_path=False)
    _pair_at_head(repo, {"check:s": "ok", "check:t": "fail"})
    one = batch_lease(repo, "l1", {"s1.txt": "x\n"})
    _rc, lines = land_batch([one[0]], gates=_receipts(gates, [], count=2))
    assert runs() == [["check:area", "check:s"]], "carried from the base pair: no base run"
    assert "base: every touched gate has a cached status, so no base run is made" in lines, lines
    assert (
        "base: 2 trace receipt(s), 0 matching; of 2 cached gate(s) 1 may be carried (1 of them green with no receipt), 0 green whose receipt is stale, 0 read state outside the tree, 1 hold no matching receipt and no green reading"
        in lines
    ), lines


def test_a_cached_green_whose_receipt_vouches_for_another_tree_runs_on_the_base(repo, tmp_path):
    """Review 0f70dcc6.1: the green carry (operator ruling 2026-12-11) is for a gate that holds NO receipt; a gate whose receipt the reader names stale (its lock entry or leaf closure changed since, so the receipt vouched for another tree) keeps the refusal and runs on the base."""
    gates, runs = fake_gates(tmp_path, rules=[SHARED, OPEN_RED], per_path=False)
    _pair_at_head(repo, {"check:s": "ok", "check:t": "fail"})
    one = batch_lease(repo, "l1", {"s1.txt": "x\n"})
    doc = {
        "receipts": 2,
        "valid": [],
        "stale": {"check:s": "a file of its leaf closure changed since the receipt"},
    }
    stale = gates._replace(receipts="echo %s" % shlex.quote(json.dumps(doc)))
    _rc, lines = land_batch([one[0]], gates=stale)
    assert runs()[0] == ["check:s"], "a receipt for another tree: the base reads it"
    assert (
        "base: 2 trace receipt(s), 0 matching; of 2 cached gate(s) 0 may be carried (0 of them green with no receipt), 1 green whose receipt is stale, 0 read state outside the tree, 2 hold no matching receipt and no green reading"
        in lines
    ), lines


def test_control_a_cached_green_with_no_receipt_whose_gate_a_diff_selects_runs_on_the_base(
    repo, tmp_path
):
    gates, runs = fake_gates(tmp_path, rules=[SHARED, OPEN_RED], per_path=False)
    _pair_at_head(repo, {"check:s": "ok"})
    (repo / "s2.txt").write_text("moved\n")
    sh(repo, "add", "--", "s2.txt")
    sh(repo, "commit", "-q", "-m", "chore: s2 after the marker", "--", "s2.txt")
    one = batch_lease(repo, "l1", {"s1.txt": "x\n"})
    _rc, lines = land_batch([one[0]], gates=_receipts(gates, [], count=0))
    assert runs()[0] == ["check:s"], "the diff since the marker selects check:s: a base run"
    assert any("(1 of them green with no receipt)" in line for line in lines), (
        "carried past the receipt, then dropped by the diff that selects it"
    )


def test_control_a_cached_green_with_no_receipt_reading_outside_state_runs_on_the_base(
    repo, tmp_path
):
    fake, runs = fake_gates(tmp_path, rules=[SHARED, OPEN_RED], per_path=False)
    _carry_rules(repo, env_gates=["check:s"])
    _pair_at_head(repo, {"check:s": "ok"})
    one = batch_lease(repo, "l1", {"s1.txt": "x\n"})
    doc = {"receipts": 0, "valid": [], "stale": {}}
    gates = run.GateCommands(
        fake.select, fake.only, receipts="echo %s" % shlex.quote(json.dumps(doc))
    )
    _rc, lines = land_batch([one[0]], gates=gates)
    assert runs()[0] == ["check:s"], "a gate reading state outside the tree is never carried"
    assert any(
        "(0 of them green with no receipt), 0 green whose receipt is stale, 1 read state outside the tree"
        in line
        for line in lines
    ), lines


def test_control_a_receipted_gate_is_carried_while_the_estate_path_checkers_read_red(
    repo, tmp_path
):
    gates, runs = fake_gates(tmp_path, rules=[SHARED, OPEN_RED], per_path=False)
    _pair_at_head(
        repo,
        {"check:s": "ok", "check:ci-gate-paths-honest": "fail", "check:ci-paths-origin": "fail"},
        path_doubt=["check:ci-gate-paths-honest", "check:ci-paths-origin"],
    )
    one = batch_lease(repo, "l1", {"s1.txt": "x\n"})
    _rc, lines = land_batch([one[0]], gates=_receipts(gates, ["check:s"]))
    assert runs() == [["check:area", "check:s"]], "carried from the base pair: no base run"
    assert "base: every touched gate has a cached status, so no base run is made" in lines, lines
    assert "path_doubt" not in marker_of(repo), "the iteration 1 field is not written back"


def test_unreadable_receipts_carry_nothing_and_say_why(repo, tmp_path):
    gates, runs = fake_gates(tmp_path, rules=[SHARED, OPEN_RED], per_path=False)
    _pair_at_head(repo, {"check:s": "ok"})
    one = batch_lease(repo, "l1", {"s1.txt": "x\n"})
    broken = gates._replace(receipts="echo receipts are broken >&2; exit 3")
    _rc, lines = land_batch([one[0]], gates=broken)
    assert runs()[0] == ["check:s"], "the receipts could not be read, so nothing is carried"
    assert any(
        line.startswith("base: the trace receipts could not be read:")
        and "exited 3" in line
        and "receipts are broken" in line
        for line in lines
    ), lines


def test_a_receipts_document_with_no_valid_list_is_unreadable(tmp_path):
    lines: list[str] = []
    gates = run.Gates(
        tmp_path,
        run.GateCommands("s", "o", "", "", 'echo \'{"receipts": 1, "stale": {}}\''),
        lines.append,
    )
    ids, count, problem, stale = gates.receipted()
    assert (ids, count, stale) == (None, 0, None), problem
    assert "printed no receipt document" in problem, problem
    good = run.Gates(
        tmp_path,
        run.GateCommands(
            "s",
            "o",
            "",
            "",
            """echo '{"receipts": 2, "valid": ["g"], "stale": {"h": "its lock entry changed since the receipt"}}'""",
        ),
        lines.append,
    )
    assert good.receipted() == (frozenset({"g"}), 2, "", frozenset({"h"})), (
        "control: a well-formed document reads"
    )
    unnamed = run.Gates(
        tmp_path,
        run.GateCommands("s", "o", "", "", """echo '{"receipts": 2, "valid": ["g"]}'"""),
        lines.append,
    )
    assert unnamed.receipted()[0] is None, (
        "review 0f70dcc6.1: a document naming no stale receipts cannot tell a stale receipt from none, so it is unreadable"
    )


def test_the_stand_in_with_no_receipt_command_says_every_gate_counts_as_receipted(repo, tmp_path):
    gates, runs = fake_gates(tmp_path, rules=[SHARED, OPEN_RED], per_path=False)
    _pair_at_head(repo, {"check:s": "ok"})
    one = batch_lease(repo, "l1", {"s1.txt": "x\n"})
    _rc, lines = land_batch([one[0]], gates=gates)
    assert runs() == [["check:area", "check:s"]], lines
    assert any("names no trace-receipt command" in line for line in lines), lines


# ---- the phase lines (operator faster-checks task, iteration 2): a timestamped line per batch phase, no behaviour change ----

PHASES = ["selects", "lock", "preflight", "base", "picks", "generate", "accepts", "cycle", "tail"]
PHASE_RE = re.compile(r"^step phase (\S+) rc=0 \d+s at \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")


def test_a_green_batch_writes_one_timestamped_phase_line_per_phase_in_order(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 0, lines
    phases = [line for line in lines if line.startswith("step phase ")]
    assert [cast("Any", PHASE_RE.match(line)).group(1) for line in phases] == PHASES, phases


def test_control_a_phase_line_is_never_read_as_a_landed_lease():
    text = "step phase picks rc=0 3s at 2026-12-07T12:00:00Z\nstep picks l1 rc=0 3s\n"
    assert land_queue.PICKED_LINE_RE.findall(text) == ["l1"]


def test_a_phase_line_keeps_its_own_mark_and_never_sets_rc(monkeypatch):
    ticks = iter([0.0, 5.0, 7.0, 9.0])
    monkeypatch.setattr(run, "CLOCK", lambda: next(ticks))
    monkeypatch.setattr(run, "WALL", lambda: "2026-12-07T12:00:00Z")
    lines: list[str] = []
    runner = run.Runner(lines.append)
    runner.phase("base")
    runner.step("pick abc", 0)
    runner.phase("picks")
    assert lines == [
        "step phase base rc=0 5s at 2026-12-07T12:00:00Z",
        "step pick abc rc=0 7s",
        "step phase picks rc=0 4s at 2026-12-07T12:00:00Z",
    ], "the step line reads its seconds from its own mark, as before the phase lines"
    assert runner.rc == 0


# ---- finding #8120eb6a: the check-phase marker exists exactly while a landing checks ----
#
# `land_phase.enter_check` had no caller, so `worktree refresh` and the review hook never saw a landing in its check with the land lock released.


def _marker_files(repo):
    return sorted(land_phase_common(repo).glob("rediacc-land.check.*"))


def land_phase_common(repo):
    return land_phase.common_dir(repo)


def test_8120eb6a_all_marks_the_check_phase_for_the_length_of_the_check(repo, monkeypatch):
    message = boxed_message("Land-Check: the-check\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    seen: list = []

    def fake_bash(live, command):
        if command == "the-check":
            seen.append(land_phase.lease_in_check(land_phase_common(live), "lease1"))
        return subprocess.CompletedProcess(command, 0, "", "")

    monkeypatch.setattr(run, "_bash", fake_bash)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 0, lines
    assert seen == [(os.getpid(), "lease1")], "the marker names this land while the check runs"
    assert _marker_files(repo) == [], "and is gone once the land is over"


def test_8120eb6a_all_removes_the_marker_when_the_check_raises(repo, monkeypatch):
    message = boxed_message("Land-Check: the-check\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)

    def fake_bash(_live, _command):
        raise RuntimeError("check blew up")

    monkeypatch.setattr(run, "_bash", fake_bash)
    with pytest.raises(RuntimeError):
        land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert _marker_files(repo) == []


def test_8120eb6a_control_no_marker_outside_a_check_phase(repo, monkeypatch):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    steps: list = []
    real = run.take_land_lock

    def watching(live, lease_id, wait=0.0, emit=None):
        steps.append(_marker_files(live))
        return real(live, lease_id, wait, emit)

    monkeypatch.setattr(run, "take_land_lock", watching)
    monkeypatch.setattr(
        run, "_bash", lambda _live, command: subprocess.CompletedProcess(command, 0, "", "")
    )
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: boxed_message()})
    assert rc == 0, lines
    assert steps, "the lock was taken"
    assert all(found == [] for found in steps), "no marker at either lock take"


def test_8120eb6a_a_marker_that_cannot_be_written_is_named_and_the_check_still_runs(
    repo, monkeypatch
):
    message = boxed_message("Land-Check: the-check\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)

    def refuse(*_args, **_kw):
        raise OSError("read-only common dir")

    monkeypatch.setattr(land_phase, "enter_check", refuse)
    monkeypatch.setattr(
        run, "_bash", lambda _live, command: subprocess.CompletedProcess(command, 0, "", "")
    )
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 0, lines
    assert any("check-phase marker could not be written (read-only common dir)" in x for x in lines)


def test_8120eb6a_batch_marks_the_check_cycle_and_removes_the_marker(repo):
    glob = str(land_phase_common(repo) / "rediacc-land.check.*")
    message = NONE_BOX + "Land-Check: ls %s\n" % glob
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"}, message)
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"}, message)
    rc, lines = land_batch([one[0], two[0]])
    assert rc == 0, lines
    assert _marker_files(repo) == []


# ---- worklist #3badcf51: a guard pick selects its gates, and a global input holds only behind the gates that declare it ----
#
# 2026-12-08: 273cb9be, ee37f1a804 and fc4d7e93 each left a new red on the tip. Batch logs 723, 707 and 778 show the gate WAS run and the red named NEW and blamed on the right lease; the picks stay landed by design and the area opens. What then deferred unrelated leases (532 and 994) behind each new area was their edit of `scripts/ci-runner/gates.lock.json` or `manifest.ts`, global inputs the runner's selection fans out to every scoped gate.


def _fixture_gates(repo, tmp_path):
    """`Gates` over a fixture lock: `check:sw` declares `hooks/**`, `check:other` declares nothing under `scripts/ci-runner/`, and the runner names both for either prefix, as the real one does for a global input."""
    fake, _runs = fake_gates(
        tmp_path,
        rules=[
            ("check:sw", ["scripts/ci-runner/", "hooks/"], True),
            ("check:other", ["scripts/ci-runner/"], True),
        ],
        per_path=False,
    )
    files = {
        "scripts/ci-runner/input-hash.ts": "export const GLOBAL_INPUTS: readonly string[] = [\n  'scripts/ci-runner/**',\n];\n",
        "scripts/ci-runner/gates.lock.json": json.dumps(
            [
                {"id": "check:sw", "paths": ["hooks/**"]},
                {"id": "check:other", "paths": ["other/**"]},
            ]
        ),
        ".ci/policy/carry-exempt.json": json.dumps({"schema": 1, "exempt": []}),
    }
    for name, text in files.items():
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_text(text)
    commands = run.GateCommands(fake.select, fake.only, receipts="")
    return run.Gates(repo, commands, lambda _line: None)


def test_a_path_selects_the_gates_the_runner_names_and_a_docs_file_selects_none(repo, tmp_path):
    gates = _fixture_gates(repo, tmp_path)
    assert set(gates.selects(["hooks/a.py"])) == {"check:sw"}
    # CONTROL: a path no rule names selects nothing.
    assert not gates.selects(["docs/a.md"])


def test_the_own_selection_drops_a_global_input_from_gates_that_do_not_declare_it(repo, tmp_path):
    gates = _fixture_gates(repo, tmp_path)
    own, problem = gates.own()
    assert problem == ""
    lock = ["scripts/ci-runner/x.ts"]
    assert set(gates.selects(lock)) == {"check:sw", "check:other"}
    assert set(own(lock)) == set()
    # CONTROL: a path that is no global input keeps every gate the runner names for it.
    assert set(own(["hooks/a.py"])) == set(gates.selects(["hooks/a.py"]))


def test_the_live_checkout_reads_its_global_inputs_and_gate_lock():
    """Live smoke, structural only: the checkout's own files parse into a non-empty own selection with no problem."""
    gates = run.Gates(paths.repo_root(), run.GateCommands(), lambda _line: None)
    _own, problem = gates.own()
    assert problem == ""


def _global_rules(repo, declared):
    """Commit an input-hash.ts naming `scripts/ci-runner/**` a global input and a gate lock whose `check:sw` row declares `declared`."""
    files = {
        "scripts/ci-runner/input-hash.ts": "export const GLOBAL_INPUTS: readonly string[] = [\n  'scripts/ci-runner/**',\n];\n",
        "scripts/ci-runner/gates.lock.json": json.dumps([{"id": "check:sw", "paths": declared}]),
        ".ci/policy/carry-exempt.json": json.dumps({"schema": 1, "exempt": []}),
    }
    for name, text in files.items():
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_text(text)
    sh(repo, "add", "--", *files)
    live_commit(repo, files, "chore: the global inputs and the gate lock")


@pytest.mark.parametrize(
    ("declared", "path", "held"),
    [
        (["hooks/**"], "scripts/ci-runner/x.ts", False),
        (["hooks/**"], "hooks/a.py", True),
        (["hooks/**", "scripts/ci-runner/x.ts"], "scripts/ci-runner/x.ts", True),
    ],
    ids=["global-input-lands", "control-own-path-waits", "control-declared-global-waits"],
)
def test_batch_a_global_input_waits_only_behind_an_open_gate_that_declares_it(
    repo, tmp_path, declared, path, held
):
    # The fake runner names `check:sw` for both prefixes, as the real one does for a global input.
    fake, _runs = fake_gates(
        tmp_path, rules=[("check:sw", ["scripts/ci-runner/", "hooks/"], True)], per_path=False
    )
    _global_rules(repo, declared)
    plant_marker(repo, sha="", open_delta={"check:sw": "family:sw"})
    two = batch_lease(repo, "l2", {path: "x\n"})
    _rc, lines = land_batch([two[0]], gates=_carrying(fake))
    deferred = [line for line in lines if line.startswith("deferred: lease l2")]
    assert bool(deferred) is held, lines
    assert (repo / path).exists() is not held, lines
    assert not any("GLOBAL_INPUTS" in line for line in lines), lines


# ---- item #12c0af81: every after-accepts step is named before it starts, bounded, and ends with the land ----
#
# `land --batch-all` (2026-12-08, /tmp/wn-owed/batchall-3.log) printed `step phase accepts rc=0 4s at 2026-12-08T19:49:41Z` and then nothing until `timeout 5400` killed it about 45 minutes later: its gate run of 151 gates (`.git/rediacc-land-report.2717596.jsonl`, opened 19:50:04Z, last row 20:22:27Z, `check:ci-account-server` and `check:ci-proxy-runner-props` never settled) was bounded only by `REDIACC_LAND_CHECK_TIMEOUT`'s 5400 s and named by no line. The SIGTERM ended the land with no handler, so the runner, in its own session, ran on as an orphan and the land's check marker stayed behind.

# A child that outlives any bound a test sets, as `sleep <BLOCKED_S>`.
BLOCKED_S = 300


def _term_once(path):
    """SIGTERM this process once `path` exists (the planted gate child wrote its pid), from a thread."""

    def send():
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline and not path.exists():
            time.sleep(0.05)
        time.sleep(0.2)
        os.kill(os.getpid(), signal.SIGTERM)

    thread = threading.Thread(target=send, daemon=True)
    thread.start()
    return thread


def _gone(pid, within=5.0):
    deadline = time.monotonic() + within
    while time.monotonic() < deadline:
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            return True
        time.sleep(0.05)
    return False


def test_batch_a_sigterm_during_the_gate_run_stops_its_group_and_names_the_step(
    repo, tmp_path, monkeypatch
):
    monkeypatch.setattr(run, "CHECK_TIMEOUT", 20.0)
    fake, _runs = fake_gates(tmp_path)
    plant_marker(repo, known=dict.fromkeys(gate_ids("f1.txt"), "ok"))
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    pidfile = tmp_path / "gate.pid"
    gates = run.GateCommands(
        fake.select, "sleep %d & echo $! > %s; wait #" % (BLOCKED_S, pidfile), "", "", ""
    )
    swallowed: list[int] = []
    previous = signal.signal(signal.SIGTERM, lambda signum, _frame: swallowed.append(signum))
    try:
        _term_once(pidfile)
        began = time.monotonic()
        rc, lines = land_batch([one[0]], gates=gates)
        took = time.monotonic() - began
    finally:
        signal.signal(signal.SIGTERM, previous)
    assert took < 15, "the land waited %.0f s on a gate run it was told to end: %s" % (took, lines)
    assert swallowed == [], "the land's own handler takes the signal while it runs"
    assert rc == 128 + signal.SIGTERM, lines
    text = "\n".join(lines)
    assert re.search(r"^step gates start at \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", text, re.MULTILINE), (
        lines
    )
    stops = [line for line in lines if line.startswith("stop:") and "SIGTERM" in line]
    assert len(stops) == 1, lines
    assert "step gates" in stops[0], lines
    assert _gone(int(pidfile.read_text())), "the gate run's child outlived the land"
    assert not run.land_lock_path(repo).exists(), "the land lock is released"
    assert one[1].ran == [], "nothing is ticked without a verdict"


def test_batch_names_each_after_accepts_step_before_it_starts(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert one[1].ran == FULL, lines
    for name in ("gates", "lock", "judge l1", "after-picks", "review-commit l1", "gc l1"):
        starts = [i for i, line in enumerate(lines) if line.startswith("step %s start at " % name)]
        ends = [i for i, line in enumerate(lines) if line.startswith("step %s rc=" % name)]
        assert len(starts) == 1, (name, lines)
        assert len(ends) == 1, (name, lines)
        assert starts[0] < ends[0], (name, lines)


def _blocked_worklist(root, pidfile):
    """A `worklist.py` under `root` that starts a grandchild, writes its pid and waits on it: a verb blocked on a held lock."""
    script = root / lease.WORKLIST_REL
    script.parent.mkdir(parents=True, exist_ok=True)
    script.write_text(
        "import subprocess\n"
        "child = subprocess.Popen(['sleep', '%d'])\n"
        "open(%r, 'w').write(str(child.pid))\n"
        "print('waiting on the worklist lock', flush=True)\n"
        "child.wait()\n" % (BLOCKED_S, str(pidfile))
    )


@pytest.mark.parametrize("step", ["review-commit", "apply-ticks", "close-items", "plan-tick"])
def test_a_tail_step_blocked_on_its_child_ends_at_its_bound_named(tmp_path, monkeypatch, step):
    monkeypatch.setattr(run, "STEP_TIMEOUT", 1.0)
    pidfile = tmp_path / "child.pid"
    _blocked_worklist(tmp_path, pidfile)
    began = time.monotonic()
    if step == "review-commit":
        rc, text = lease._review_commit(tmp_path, "d778")
    elif step == "apply-ticks":
        lines: list[str] = []
        runner = run.Runner(lines.append)
        run._apply_ticks(tmp_path, "d778", "", runner)
        text = "\n".join(lines)
        rc = run.TIMED_OUT if "step apply-ticks rc=124" in text else runner.rc
    elif step == "close-items":
        monkeypatch.setattr(lease, "items_to_close", lambda _items, _lease, _agent: ["abcd1234"])
        rc, out = lease.close_items(tmp_path, "d778", "l1", "agent-l1", ["0123456789ab"], items=[])
        text = "\n".join(out)
    else:
        rc, text = lease._run_tick(tmp_path, "d778", "PLAN-x.md", "0123abcd", "evidence"), ""
    took = time.monotonic() - began
    assert took < 15, "the %s step waited %.0f s on a blocked child" % (step, took)
    assert rc in (run.TIMED_OUT, 1), (rc, text)
    if step != "plan-tick":
        assert "timed out" in text, text
    assert _gone(int(pidfile.read_text())), "the step's grandchild outlived its bound"


def test_submodule_paths_name_every_declared_submodule_so_the_stage_step_skips_them(tmp_path):
    """A regenerated output inside a submodule (private/account/web's translation hashes) made `git add -u` from the parent exit 128 and stopped every refresh that regenerated i18n hashes (lease d778be9d-1073, 2026-12-09)."""
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    (tmp_path / ".gitmodules").write_text(
        '[submodule "private/account"]\n\tpath = private/account\n\turl = ../account.git\n'
        '[submodule "private/renet"]\n\tpath = private/renet\n\turl = ../renet.git\n'
    )
    assert sorted(run._submodule_paths(str(tmp_path))) == ["private/account", "private/renet"]
    bare = tmp_path / "bare"
    subprocess.run(["git", "init", "-q", str(bare)], check=True)
    assert run._submodule_paths(str(bare)) == []


# ---- a hand `--batch-all` beside a live land-queue drainer (operator ruling ASKED:2026-12-09T13:53Z, item #98a26e6f)


def _batch_all_world(tmp_path, monkeypatch):
    """A main checkout and git common dir under tmp for `lease._cmd_batch(None, ...)`, with the selection and the landing itself recorded instead of run."""
    root = tmp_path / "checkout"
    (root / ".git").mkdir(parents=True)
    common = root / ".git"
    landed: list[Any] = []
    monkeypatch.setattr(lease.paths, "repo_root", lambda: root)
    monkeypatch.setattr(lease, "_main_checkout", pathlib.Path)
    monkeypatch.setattr(lease, "batch_all_ids", lambda _root, _me: (["l-1", "l-2"], []))
    monkeypatch.setattr(lease, "_batch_item_or_refused", lambda _root, i, _me: i)
    monkeypatch.setattr(land_queue, "common_dir", lambda _root: common)
    monkeypatch.setattr(
        run, "land_batch", lambda items, _me, **_kw: cast("Any", landed).append(items) or 0
    )
    return common, landed


def test_batch_all_is_refused_while_the_drainer_runs_and_names_the_queue_command(
    tmp_path, monkeypatch, capsys
):
    """995.log: a hand batch beside the drainer moved the checkout under it, and 141 gates lost their base reading."""
    common, landed = _batch_all_world(tmp_path, monkeypatch)
    with land_queue._flock(common / land_queue.DRAINER_LOCK) as held:
        assert held is not None
        rc = lease.cmd_land(["--batch-all", "--all", "--me", "feedface"])
    err = capsys.readouterr().err
    assert rc == 1
    assert landed == [], "nothing landed beside the drainer"
    assert "land-queue drainer" in err, err
    assert str(common / land_queue.DRAINER_LOCK) in err, err
    assert "./run.sh worktree land --queue l-1 l-2 --me feedface" in err, err
    assert "./run.sh worktree land --queue --status" in err, err


def test_control_batch_all_runs_when_no_drainer_runs(tmp_path, monkeypatch):
    _common, landed = _batch_all_world(tmp_path, monkeypatch)
    assert lease.cmd_land(["--batch-all", "--all", "--me", "feedface"]) == 0
    assert landed == [["l-1", "l-2"]]


def test_control_a_named_batch_is_not_refused_beside_the_drainer(tmp_path, monkeypatch):
    """The drainer's own batches are `land --batch <ids>`; only the hand `--batch-all` is refused."""
    common, landed = _batch_all_world(tmp_path, monkeypatch)
    with land_queue._flock(common / land_queue.DRAINER_LOCK) as held:
        assert held is not None
        assert lease.cmd_land(["--batch", "l-1", "--all", "--me", "feedface"]) == 0
    assert landed == [["l-1"]]


def test_an_unreadable_queue_refuses_batch_all_rather_than_landing_blind(
    tmp_path, monkeypatch, capsys
):
    _common, landed = _batch_all_world(tmp_path, monkeypatch)

    def broken(_root):
        raise RuntimeError("git rev-parse --git-common-dir failed in x: boom")

    monkeypatch.setattr(land_queue, "common_dir", broken)
    assert lease.cmd_land(["--batch-all", "--all", "--me", "feedface"]) == 1
    assert landed == []
    assert "boom" in capsys.readouterr().err


def test_lease_unlanded_reads_a_lease_whose_trees_hold_nothing_as_landed(repo, tmp_path):
    """Review a6d93bac.1: the real reader, no monkeypatch. A record whose tree is gone is `[]` (landed, a definite answer); no record, and a record that cannot be parsed, are None (the caller reads the plain history)."""
    records = repo / ".git" / "rediacc-worktrees"
    records.mkdir(parents=True, exist_ok=True)
    head = sh(repo, "rev-parse", "HEAD")
    gone = {"id": "gone1", "path": str(tmp_path / "no-such-tree"), "base": {".": head}}
    (records / "gone1.json").write_text(json.dumps(gone))
    assert run.lease_unlanded(repo, "gone1") == [], "every repo holds nothing: landed"
    assert run.lease_unlanded(repo, "absent1") is None, "no record: the reader cannot say"
    (records / "broken1.json").write_text("{not json")
    assert run.lease_unlanded(repo, "broken1") is None, (
        "an unparsable record: the reader cannot say"
    )


# ---- BB6 (PLAN-box-lease-binding D4): the `judge` step stands where the direct tick stood ----


def judged_calls(repo, verdict, lines=("box judged",), rc=0):
    """`Calls` whose judge writes the tick file only for a `tick` verdict, as `--box-judge --write` does."""
    calls = Calls(repo)
    steps = calls.steps

    def make(box_text=None):
        def judge(accepts):
            calls.ran.append("judge")
            calls.accepts_seen.append(accepts)
            if verdict == "tick":
                _write(repo, "agent/plans/PLAN-fx.md", "ticked\n")
            return list(lines), rc

        return steps(box_text)._replace(judge=judge)

    cast("Any", calls).steps = make
    return calls


def test_bb6_a_green_landing_runs_judge_between_check_and_after_picks_with_its_accepts(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    calls = judged_calls(repo, "tick")
    rc, lines = land_all(
        repo, [sha], calls, messages={sha: boxed_message()}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 0, lines
    order = top_steps(lines)
    assert order.index("check") + 1 == order.index("judge") == order.index("after-picks") - 1, lines
    assert "step judge rc=0 0s" in lines, lines
    assert [row["command"] for row in calls.accepts_seen[0]] == [
        "touch accept.ran",
        "touch accept2.ran",
        "true #",
    ], "the judge is handed the accept results the check ran, the narrow set's last"
    assert all(row["rc"] == 0 and row["sig"] == "abcd1234" for row in calls.accepts_seen[0])
    assert (repo / "agent/plans/PLAN-fx.md").read_text() == "ticked\n", (
        "a `tick` verdict is written"
    )


def test_bb6_a_not_done_verdict_ticks_nothing_and_the_landing_still_passes(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    calls = judged_calls(repo, "not-done")
    rc, lines = land_all(
        repo, [sha], calls, messages={sha: boxed_message()}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 0, lines
    assert not (repo / "agent/plans/PLAN-fx.md").exists(), "only the judge's `tick` writes a tick"
    assert calls.ran == ["judge", "review-commit", "gc"]


def test_bb6_an_unjudged_box_leaves_rc_0_the_box_open_and_the_lease_collected(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    calls = judged_calls(repo, "unjudged", lines=("  PLAN-fx.md#abcd1234: unjudged (timeout)",))
    rc, lines = land_all(
        repo, [sha], calls, messages={sha: boxed_message()}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 0, lines
    assert "  PLAN-fx.md#abcd1234: unjudged (timeout)" in lines
    assert not (repo / "agent/plans/PLAN-fx.md").exists()
    assert calls.ran[-1] == "gc", "the lease is collected"


def test_bb6_a_judge_that_cannot_run_is_a_red_step_naming_it_and_stops_the_tail(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    calls = judged_calls(
        repo,
        "none",
        lines=("judge: the accept results could not be written for the judge: x",),
        rc=1,
    )
    rc, lines = land_all(
        repo, [sha], calls, messages={sha: boxed_message()}, box_text=lambda _p, _s: BOX_TEXT
    )
    assert rc == 1, lines
    red = [line for line in lines if line.startswith("step judge rc=1")]
    assert len(red) == 1, lines
    assert "did not run to its end" in red[0], lines
    assert "gc" not in calls.ran, "the lease is kept"
    assert "review-commit" not in calls.ran
    assert not any(line.startswith("step after-picks") for line in lines), lines


def test_bb6_a_batch_judges_each_green_lease_with_the_batch_accepts(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 0, lines
    judged = [line for line in lines if line.startswith("step judge ") and " rc=" in line]
    assert judged == ["step judge l1 rc=0 0s", "step judge l2 rc=0 0s"], lines
    assert not any(line.startswith("step ticks") for line in lines), "the direct tick is gone"
    assert all(m[1].accepts_seen for m in made), "each judge is handed the accept results"
    for _item, calls, _sha in made:
        # The fixtures serve no box, so the landing ran no accept command: each judge is called exactly once, with exactly the (empty) rows of its own landing.
        assert calls.accepts_seen == [[]], calls.accepts_seen


def test_bb6_no_stop_or_recover_line_sends_the_operator_to_the_direct_tick():
    """Review 05fc7c9d.1: the judge is the only step that writes a box tick, so a line naming `land <id> --ticks --run` (which ticks without it) is gone from the retake stop, the recover hint and the unjudged line."""
    emitted: list[str] = []
    runner = run.Runner(emitted.append)

    class Busy:
        def take(self, _wait):
            return "another land holds the lock"

    assert run._retake(Busy(), runner, "the picks landed") == 1
    stop = next(line for line in emitted if line.startswith("stop: "))
    assert "--ticks --run" not in stop, stop
    assert "land <id> --all --me <me>" in stop, stop
    tree = ast.parse(pathlib.Path(run.__file__).read_text())
    docstrings = {
        id(node.body[0].value)
        for node in ast.walk(tree)
        if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef))
        and node.body
        and isinstance(node.body[0], ast.Expr)
        and isinstance(node.body[0].value, ast.Constant)
    }
    emitting = [
        node.lineno
        for node in ast.walk(tree)
        if isinstance(node, ast.Constant)
        and isinstance(node.value, str)
        and id(node) not in docstrings
        and "--ticks --run" in node.value
    ]
    assert emitting == [], "string literals naming the direct tick at lines %s" % emitting


def test_bb6_a_batch_red_judge_withholds_that_lease_only(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    item, calls, _sha = made[0]

    def red(_accepts):
        calls.ran.append("judge")
        return ["judge: worklist.py --box-judge exited 2"], 2

    broken = item._replace(steps=item.steps._replace(judge=red))
    rc, lines = land_batch([broken, made[1][0]], gates=gates)
    assert rc == 1, lines
    assert any(
        line.startswith("step judge l1 rc=2") and "did not run to its end" in line for line in lines
    ), lines
    assert calls.ran == ["judge"], "the withheld lease is neither review-committed nor collected"
    assert made[1][1].ran == FULL, lines


def test_bb6_box_judge_wiring_hands_the_accepts_file_and_reports_the_verb_rc(tmp_path, monkeypatch):
    seen = {}

    def fake_step_run(argv, _cwd, _step, **_kw):
        seen["argv"] = argv
        seen["accepts"] = json.loads(pathlib.Path(argv[argv.index("--accepts") + 1]).read_text())
        return subprocess.CompletedProcess(argv, 0, "box-judge: 1 box(es)\n", "")

    monkeypatch.setattr(run, "step_run", fake_step_run)
    rows = [{"plan": "PLAN-fx.md", "sig": "abcd1234", "command": "true", "rc": 0}]
    lines, rc = lease._box_judge(tmp_path, "d778", "l1", rows)
    assert rc == 0
    assert lines == ["box-judge: 1 box(es)"]
    assert seen["accepts"] == rows
    argv = seen["argv"]
    assert argv[argv.index("--box-judge") + 1 : argv.index("--box-judge") + 4] == [
        "d778",
        "--lease",
        "l1",
    ]
    assert seen["argv"][-1] == "--write"
    assert not pathlib.Path(seen["argv"][seen["argv"].index("--accepts") + 1]).exists()


def test_bb6_box_judge_wiring_names_a_red_verb_an_unwritable_file_and_a_failed_start(
    tmp_path, monkeypatch
):
    def red(argv, _cwd, _step, **_kw):
        return subprocess.CompletedProcess(argv, 2, "", "usage: bad\n")

    monkeypatch.setattr(run, "step_run", red)
    lines, rc = lease._box_judge(tmp_path, "d778", "l1", [])
    assert rc == 2
    assert "usage: bad" in lines
    assert "judge: worklist.py --box-judge exited 2" in lines

    def boom(_argv, _cwd, _step, **_kw):
        raise OSError("no such interpreter")

    monkeypatch.setattr(run, "step_run", boom)
    lines, rc = lease._box_judge(tmp_path, "d778", "l1", [])
    assert rc == 1
    assert "could not start" in lines[0]

    def nofile(**_kw):
        raise OSError("disk full")

    monkeypatch.setattr(lease.tempfile, "mkstemp", nofile)
    lines, rc = lease._box_judge(tmp_path, "d778", "l1", [])
    assert rc == 1
    assert "accept results could not be written" in lines[0]


def test_bb6_a_batch_withholds_the_judge_for_the_lease_the_bisect_blames(
    repo, tmp_path, monkeypatch
):
    """Two leases select one red gate; the bisect (`land_confirm.confirm`) clears l1 and keeps the blame on l2. l2's judge never runs and no `judge l2` step is printed, so a red lease cannot be ticked; l1's tail runs whole."""
    rules = [("check:shared", ["f1.txt", "f2.txt"], True)]
    gates, _runs = fake_gates(tmp_path, rules=rules, per_path=False)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]

    def bisected(gates, _lock, _before, _landed, _delta, _cycle, _outcome, own, *_rest):
        blamed = {"l2": "new red: check:shared"}
        return run.land_delta.Outcome(("l1",), blamed, {}), own, gates.selects

    monkeypatch.setattr(run.land_confirm, "confirm", bisected)
    rc, lines = land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    assert made[0][1].ran == FULL, lines
    assert made[1][1].ran == [], "the blamed lease's judge, review-commit and gc never run"
    assert not any("judge l2" in line for line in lines), lines
    assert "step judge l1 rc=0 0s" in lines, lines
    assert made[1][1].accepts_seen == [], "its judge is handed nothing"
