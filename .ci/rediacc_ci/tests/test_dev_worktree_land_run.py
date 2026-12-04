"""`./run.sh worktree land <id> --run` in throwaway repositories (PLAN-drain-throughput DT12).

Nothing here touches a real checkout: every repository is built under a tmp directory.
"""

from __future__ import annotations

import ast
import json
import os
import pathlib
import re
import subprocess
import sys
import threading
import time

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import worktree_land_run as run
from rediacc_ci.dev import worktree_lease as lease

REGION = "<!-- >>> gen-docs: x -->\n%s\n<!-- <<< gen-docs -->\n"
REGEN = "regenerated"
GEN_CMD = (
    sys.executable,
    "-c",
    "import pathlib,re;p=pathlib.Path('doc.md');"
    "p.write_text(re.sub(r'(?s)(gen-docs: x -->\\n).*?(\\n<!-- <<<)', r'\\g<1>%s\\g<2>', p.read_text()))"
    % REGEN,
)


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
    assert lines == ["step pick %s rc=0" % sha[:12]]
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
    assert "step pick %s rc=1" % sha[:12] in lines


def test_staged_change_is_refused(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    (repo / "code.txt").write_text("dirty\n")
    sh(repo, "add", "--", "code.txt")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 1
    assert lines[0].startswith("refused: staged changes")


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
    assert "step review-mark abc12345.1 %s rc=0" % landed[:12] in lines
    assert "step review-mark abc12345.2 %s rc=0" % landed[:12] in lines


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
    assert "step shard-coverage rc=1 lane %s is not placed by --run" % LANE in lines
    assert "stop: coverage gate line for the lead: %s" % REBALANCE_LINE in lines
    assert not [line for line in lines if "names no lane" in line]


@pytest.mark.usefixtures("fake_npm")
def test_control_a_placeable_lane_is_placed_and_the_gate_rechecked(tmp_path):
    hint = "x runs in no CI job. Place it on the lightest leg: npm run shard:place -- unit-lane"
    lines: list[str] = []
    gate = gate_script(tmp_path, hint, red_runs=1)
    assert run.after_picks(tmp_path, "", emit=lines.append, shard_check=gate) == 0
    assert "step shard:place unit-lane rc=0" in lines
    assert "step shard-coverage recheck rc=0" in lines
    assert not [line for line in lines if line.startswith("stop:")]


@pytest.mark.usefixtures("fake_npm")
def test_a_gate_still_red_after_placing_is_reported_red(tmp_path):
    """6f2bf605.3: shard:place succeeding does not clear a gate that fails on the next run."""
    hint = "x runs in no CI job. Place it on the lightest leg: npm run shard:place -- unit-lane"
    lines: list[str] = []
    gate = gate_script(tmp_path, hint, red_runs=9)
    assert run.after_picks(tmp_path, "", emit=lines.append, shard_check=gate) == 1
    assert any(
        line.startswith("step shard-coverage recheck rc=1") and "still red" in line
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
    assert "step shard-coverage rc=1 lane %s is not placed by --run" % LANE in lines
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
    assert [line for line in lines if line.startswith("step landed-count sub rc=1")], lines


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
    assert "step gitlink sub rc=0" in lines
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
    step = [line for line in lines if line.startswith("step pick sub rc=1")]
    assert step, lines
    assert len(step[0]) > len("step pick sub rc=1"), lines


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
    assert any(line.startswith("step generate contract rc=4") for line in lines), lines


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
    monkeypatch.setattr(run, "_land_gitlink", lambda *a: bumped.append(a) or True)
    lines: list[str] = []
    assert run.execute(account_plan(repo, account, [second]), emit=lines.append) == 0, lines
    assert sql_tags(account) == ["0001_init", "0002_users", "0003_alpha", "0004_beta"]
    entries = json.loads((account / JOURNAL).read_text())["entries"]
    assert [e["tag"] for e in entries] == sql_tags(account)
    assert [e["idx"] for e in entries] == list(range(len(entries)))
    assert len(bumped) == 1, "the gitlink commit runs once, after the picks"
    assert "cherry picked from commit %s" % second in sh(account, "log", "-1", "--format=%B")


def test_two_leases_adding_one_migration_number_land_with_the_second_renumbered(
    repo, account, monkeypatch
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
    assert run.execute(account_plan(repo, account, [second]), emit=lines.append) == 0, lines
    assert sql_tags(account) == ["0001_init", "0002_users", "0003_alpha", "0004_beta"]
    assert (account / "tests/migration-0004-beta.test.ts").read_text() == "const t = '0004_beta';\n"
    assert "step renumber %s 0003_beta -> 0004_beta rc=0" % ACCOUNT in lines, lines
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


def test_a_schema_conflict_beside_a_migration_stops_naming_the_schema(repo, account, monkeypatch):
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
    assert run.execute(account_plan(repo, account, [second]), emit=lines.append) == 1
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
    assert "step resolve %s/config/flags.json json-3way rc=0" % ACCOUNT in lines, lines
    assert not (account / ".git" / "CHERRY_PICK_HEAD").exists()


# ---- LA2 (PLAN-landing-all D1, D2): `land <id> --all` ----

ALL_STEPS = ["picks", "generate", "check", "ticks", "after-picks", "review-commit", "gc"]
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

    def steps(self, box_text=None):
        def ticks():
            self.ran.append("ticks")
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
            ticks=ticks,
            review_commit=review_commit,
            gc=gc,
            box_text=box_text or (lambda _plan, _sig: None),
        )


def top_steps(lines):
    """The top-level `step <name> rc=<n>` lines of `land_all`, in order."""
    found = [re.match(r"^step (\S+) rc=\d+$", line) for line in lines]
    return [m.group(1) for m in found if m and m.group(1) in ALL_STEPS]


def land_all(repo, shas, calls, *, messages=None, box_text=None, **kw):
    lines: list[str] = []
    plan = run.LandPlan(repo, "lease1", [], shas, messages or {})
    kw.setdefault("shard_check", NOOP_GATE)
    kw.setdefault("after", lambda _live, _me, **_kw: 0)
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
    assert all(line.endswith("rc=0") for line in lines if line.split(" ")[1:2] == ["gc"])
    assert calls.ran == ["ticks", "review-commit", "gc"]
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
        narrow=("touch narrow.ran"),
    )
    assert rc == 0, lines
    for name in ("accept.ran", "accept2.ran", "landcheck.ran"):
        assert (repo / name).is_file(), lines
    assert not (repo / "narrow.ran").exists()
    assert "step check touch accept.ran rc=0" in lines, lines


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
    assert calls.ran == ["ticks", "review-commit", "gc"]


def test_all_a_red_check_stops_with_the_lease_kept(repo):
    message = boxed_message("Land-Check: exit 3\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: message})
    assert rc == 1
    assert "gc" not in calls.ran
    assert "ticks" not in calls.ran
    assert any(line.startswith("step check exit 3 rc=3") for line in lines), lines
    assert any(line.startswith("stop: check") and "lease is kept" in line for line in lines), lines
    assert top_steps(lines) == ["picks", "generate", "check"]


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
    assert "step generate contract rc=0" in lines, lines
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
    assert "step generate contract rc=4" in lines, lines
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
    holder = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(30)"])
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
    assert any(line.startswith("step apply-ticks rc=0") and "other lease" in line for line in lines)
    assert OTHER_ROW in lines, "the verb's own lines are still shown"


def test_control_a_refused_row_of_this_lease_fails_apply_ticks(tmp_path):
    fake_apply_ticks(tmp_path, MINE_ROW + "\n" + OTHER_ROW, 1)
    lines: list[str] = []
    rc = run.after_picks(
        tmp_path, "d778", emit=lines.append, shard_check=NOOP_GATE, agent="ada00a30fdb2f0e71"
    )
    assert rc == 1
    assert any(line.startswith("step apply-ticks rc=1") for line in lines), lines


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
    assert any(line.startswith("step apply-ticks rc=2") for line in lines), lines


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


# ---- `land --batch` (finding #401d5201): one generate and one narrow run for many leases ----

NONE_BOX = "feat: x\n\nPR-TASK: 1\nPlan-Box: none -- fixture commit that serves no plan box\n"
NARROW_FAKE = """\
import json, pathlib, sys
args = sys.argv[1:]
paths = args[args.index('--paths') + 1:] if '--paths' in args else None
with pathlib.Path(%r).open('a') as handle:
    handle.write(json.dumps(paths) + '\\n')
sys.exit(1 if set(paths or ()) & set(%r) else 0)
"""
FULL = ["ticks", "review-commit", "gc"]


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
    rc = run.land_batch(leases, "d778", emit=lines.append, **kw)
    return rc, lines


def test_batch_green_runs_one_narrow_over_the_union_and_ticks_every_lease(repo, tmp_path):
    narrow, runs = fake_narrow(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], narrow=narrow)
    assert rc == 0, lines
    union = ["f1.txt", "f2.txt", "f3.txt"]
    assert runs() == [union, union], "ONE narrow run over the union, after one over the base"
    for _item, calls, _sha in made:
        assert calls.ran == FULL, lines
    ticks = [line for line in lines if line.startswith("step ticks ")]
    assert ticks == ["step ticks l1 rc=0", "step ticks l2 rc=0", "step ticks l3 rc=0"], lines
    summary = [line for line in lines if line.startswith("batch: ")]
    assert summary, lines
    assert "3 lease(s)" in summary[-1], summary
    assert "3 ticked" in summary[-1], summary
    assert not run.land_lock_path(repo).exists()


def test_batch_a_red_narrow_lease_is_named_and_only_the_other_two_tick(repo, tmp_path):
    """Planted control (1): lease two's paths are red; it is named, its ticks are withheld, and the other two tick."""
    narrow, runs = fake_narrow(tmp_path, red=["f2.txt"])
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], narrow=narrow)
    assert rc == 1, lines
    assert made[0][1].ran == FULL, lines
    assert made[1][1].ran == [], "the red lease is neither ticked, reviewed nor collected"
    assert made[2][1].ran == FULL, lines
    assert any(line.startswith("red: lease l2") for line in lines), lines
    assert not any(line.startswith(("red: lease l1", "red: lease l3")) for line in lines), lines
    assert runs()[:2] == [["f1.txt", "f2.txt", "f3.txt"]] * 2, "the base, then the union"
    assert len(runs()) <= 6, runs()
    assert (repo / "f2.txt").is_file(), "the red lease's picks stay landed"


def test_batch_a_red_accept_command_is_named_and_the_others_tick(repo, tmp_path):
    narrow, runs = fake_narrow(tmp_path)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"}, NONE_BOX + "Land-Check: exit 3\n")
    three = batch_lease(repo, "l3", {"f3.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0], three[0]], narrow=narrow)
    assert rc == 1, lines
    assert (one[1].ran, two[1].ran, three[1].ran) == (FULL, [], FULL), lines
    assert "step check l2 exit 3 rc=3" in lines, lines
    assert any(line.startswith("red: lease l2") for line in lines), lines
    assert runs() == [["f1.txt", "f3.txt"]] * 2, (
        "a lease with its own Accept is in neither the base nor the narrow run"
    )


def _picking_anything(root):
    return (root / ".git" / "CHERRY_PICK_HEAD").exists() or (root / ".git" / "sequencer").exists()


def test_batch_defers_the_conflicting_lease_and_lands_the_rest(repo, tmp_path):
    """Lease two conflicts with lease one: its pick is aborted, it is named deferred with its paths and the refresh command, and leases one and three are landed, checked, ticked and collected."""
    narrow, runs = fake_narrow(tmp_path)
    one = batch_lease(repo, "l1", {"code.txt": "one\n"})
    two = batch_lease(repo, "l2", {"code.txt": "two\n"})
    three = batch_lease(repo, "l3", {"f3.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0], three[0]], narrow=narrow)
    assert rc == 1, lines
    assert not _picking_anything(repo), "no pick is left open in the main checkout"
    assert sh(repo, "status", "--porcelain", "--untracked-files=no") == ""
    assert (repo / "code.txt").read_text() == "one\n"
    assert (repo / "f3.txt").is_file(), "the lease after the deferred one still lands"
    log = sh(repo, "log", "--format=%B")
    assert "cherry picked from commit %s" % one[2] in log
    assert "cherry picked from commit %s" % three[2] in log
    assert "cherry picked from commit %s" % two[2] not in log
    assert "step picks l1 rc=0" in lines, lines
    assert "step picks l2 rc=1" in lines, lines
    assert "step picks l3 rc=0" in lines, lines
    assert (one[1].ran, two[1].ran, three[1].ran) == (FULL, [], FULL), lines
    deferred = [line for line in lines if line.startswith("deferred: ")]
    assert len(deferred) == 1, lines
    assert deferred[0].startswith("deferred: lease l2: code.txt"), deferred
    assert "./run.sh worktree refresh l2 --resolve" in deferred[0], deferred
    assert runs() == [["code.txt", "f3.txt"]] * 2, "the base run, then ONE check over what landed"
    summary = [line for line in lines if line.startswith("batch: ")]
    assert summary, lines
    assert "2 lease(s) landed, 1 deferred (l2)" in summary[-1], summary
    assert "2 ticked" in summary[-1], summary
    assert not any(line.startswith("stop: lease") for line in lines), lines
    assert not run.land_lock_path(repo).exists()


def test_batch_control_no_conflict_names_no_deferred_lease(repo, tmp_path):
    """Control: a batch with no conflict prints no `deferred:` line, no rollback step and a zero deferred count."""
    narrow, _runs = fake_narrow(tmp_path)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], narrow=narrow)
    assert rc == 0, lines
    quiet = ("deferred:", "step rollback", "step abort-pick")
    assert not any(line.startswith(quiet) for line in lines), lines
    assert "2 lease(s) landed, 0 deferred," in [x for x in lines if x.startswith("batch: ")][-1]


def test_batch_every_lease_deferred_checks_and_ticks_nothing(repo, tmp_path):
    """The one lease of the batch conflicts with the live branch: nothing landed, so no generate, check or tick runs and the summary says so."""
    narrow, runs = fake_narrow(tmp_path)
    one = batch_lease(repo, "l1", {"code.txt": "one\n"})
    live_commit(repo, {"code.txt": "live\n"}, "feat: live")
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_batch([one[0]], narrow=narrow)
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


def test_batch_a_deferred_lease_loses_the_picks_it_already_landed(repo, tmp_path):
    """The deferred lease's first commit landed before its second conflicted: `reset --keep` takes it back, so no half of a lease stays on the live branch."""
    narrow, _runs = fake_narrow(tmp_path)
    one = batch_lease(repo, "l1", {"code.txt": "one\n"})
    two = two_commit_lease(repo, "l2", {"g.txt": "g\n"}, {"code.txt": "two\n"})
    rc, lines = land_batch([one[0], two[0]], narrow=narrow)
    assert rc == 1, lines
    assert not (repo / "g.txt").exists(), "the first pick of the deferred lease is rolled back"
    assert "cherry picked from commit %s" % two[2][0] not in sh(repo, "log", "--format=%B")
    assert "cherry picked from commit %s" % one[2] in sh(repo, "log", "-1", "--format=%B")
    assert any(line.startswith("step rollback l2 . rc=0") for line in lines), lines
    assert one[1].ran == FULL, lines
    assert two[1].ran == [], lines


def test_batch_reset_keep_is_refused_when_a_foreign_commit_sits_in_the_range(
    repo, tmp_path, monkeypatch
):
    """A commit that is no pick of the lease lands between its picks (another session committing in the checkout): the pick is still aborted, the reset is refused by name, the foreign commit stays and the batch stops."""
    narrow, _runs = fake_narrow(tmp_path)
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
    rc, lines = land_batch([one[0], two[0], three[0]], narrow=narrow)
    assert rc == 1, lines
    assert not _picking_anything(repo), "the pick is aborted even when the reset is refused"
    assert sh(repo, "log", "-1", "--format=%s") == "feat: a peer's commit"
    foreign = sh(repo, "rev-parse", "HEAD")
    assert (repo / "foreign.txt").is_file()
    assert (repo / "g.txt").is_file()
    refused = [line for line in lines if line.startswith("step rollback l2 . rc=1")]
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


def test_batch_a_rolled_back_lease_leaves_no_superseded_row(repo, tmp_path):
    """The first pick of l2 is empty (l1 landed the change) and is recorded as superseded by l1's commit; the second conflicts and the lease is rolled back, so the row would name a commit the branch no longer holds. No row of l2 stays."""
    narrow, _runs = fake_narrow(tmp_path)
    one = batch_lease(repo, "l1", {"code.txt": "one\n", "g.txt": "other\n"})
    two = two_commit_lease(repo, "l2", {"code.txt": "one\n"}, {"g.txt": "g\n"})
    rc, lines = land_batch([one[0], two[0]], narrow=narrow)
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


def test_batch_a_reset_git_refuses_is_named_and_stops_the_batch(repo, tmp_path, monkeypatch):
    """An uncommitted edit sits on a file the lease's first pick added: `reset --keep` refuses to overwrite it, the step carries git's reason, the edit survives and the batch stops with no pick open."""
    narrow, _runs = fake_narrow(tmp_path)
    two = two_commit_lease(repo, "l2", {"g.txt": "g\n"}, {"code.txt": "two\n"})
    three = batch_lease(repo, "l3", {"f3.txt": "x\n"})
    live_commit(repo, {"code.txt": "live\n"}, "feat: live")
    after_pick(monkeypatch, two[2][0], lambda: _write(repo, "g.txt", "a peer's edit\n"))
    rc, lines = land_batch([two[0], three[0]], narrow=narrow)
    assert rc == 1, lines
    assert not _picking_anything(repo)
    assert (repo / "g.txt").read_text() == "a peer's edit\n"
    refused = [line for line in lines if line.startswith("step rollback l2 . rc=")]
    assert len(refused) == 1, lines
    assert not refused[0].startswith("step rollback l2 . rc=0"), refused
    assert "g.txt" in refused[0], refused
    assert not any(line.startswith(("deferred:", "step picks l3")) for line in lines), lines
    assert any(line.startswith("stop: lease l2") for line in lines), lines


def test_batch_a_staged_change_left_behind_refuses_the_rollback(repo, tmp_path, monkeypatch):
    """A change staged in the checkout between the lease's picks is not the lease's to drop: the rollback is refused by name and the staged file stays staged."""
    narrow, _runs = fake_narrow(tmp_path)
    two = two_commit_lease(repo, "l2", {"g.txt": "g\n"}, {"code.txt": "two\n"})
    live_commit(repo, {"code.txt": "live\n"}, "feat: live")

    def stage():
        _write(repo, "staged.txt", "staged\n")
        sh(repo, "add", "--", "staged.txt")

    after_pick(monkeypatch, two[2][0], stage)
    rc, lines = land_batch([two[0]], narrow=narrow)
    assert rc == 1, lines
    assert not _picking_anything(repo)
    assert "A  staged.txt" in sh(repo, "status", "--porcelain")
    assert (repo / "g.txt").is_file(), "nothing is reset once the rollback is refused"
    refused = [line for line in lines if line.startswith("step rollback l2 . rc=1")]
    assert refused, lines
    assert "staged change" in refused[0], refused
    assert not any(line.startswith("deferred:") for line in lines), lines


def test_batch_a_lease_that_stops_with_no_conflicted_path_is_deferred_without_the_refresh_advice(
    repo, tmp_path
):
    """A pick that fails with no conflict (its commit is not in the store) leaves nothing to roll back: the lease is deferred, its line names no path and offers no refresh, and the next lease lands."""
    narrow, _runs = fake_narrow(tmp_path)
    gone = "1" * 40
    calls = Calls(repo)
    bad = run.BatchLease(run.LandPlan(repo, "l1", [], [gone], {gone: NONE_BOX}), calls.steps())
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([bad, two[0]], narrow=narrow)
    assert rc == 1, lines
    deferred = [line for line in lines if line.startswith("deferred: ")]
    assert len(deferred) == 1, lines
    assert deferred[0].startswith("deferred: lease l1: no conflicted path"), deferred
    assert "refresh" not in deferred[0], deferred
    assert not any(line.startswith(("step rollback", "step abort-pick")) for line in lines), lines
    assert (calls.ran, two[1].ran) == ([], FULL), lines


def test_batch_a_failed_review_mark_after_the_picks_is_not_rolled_back(repo, tmp_path):
    """Every pick of the lease landed and its review mark failed: the commits are not a stopped pick, so nothing is reset, the batch stops and the line says the picks landed."""
    narrow, _runs = fake_narrow(tmp_path)
    script = repo / ".claude" / "hooks" / "stop" / "worklist.py"
    script.parent.mkdir(parents=True)
    script.write_text("import sys\nsys.exit(3)\n", encoding="utf-8")
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"}, NONE_BOX + "Fixes-Review: abc12345.1\n")
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    rc, lines = land_batch([one[0], two[0]], narrow=narrow)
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
    assert any(line.startswith("step skip-empty . %s rc=0" % sha[:12]) for line in lines), lines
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
        "step skip-empty . %s rc=0 it applies to nothing, HEAD already holds it" % sha[:12]
    ]
    rows = ledger_rows(repo)
    assert [(r["sha"], r["landed"], r["lease"]) for r in rows] == [(sha, head, "lease1")], rows


def test_control_a_pick_that_changes_something_is_not_skipped(repo):
    """Control: an ordinary pick lands as a commit, prints no skip line and writes no ledger row."""
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0
    assert lines == ["step pick %s rc=0" % sha[:12]]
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
    (repo / ".git" / lease.RECORD_DIR).write_text("in the way\n")
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0, lines
    assert not _picking_anything(repo)
    notes = [line for line in lines if line.startswith("note: ")]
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
    monkeypatch.setattr(run, "_land_gitlink", lambda *a: bumped.append(a) or True)
    lines: list[str] = []
    assert run.execute(account_plan(repo, account, [one, two]), emit=lines.append) == 0, lines
    assert (account / "src/other.ts").is_file()
    assert not _picking_anything(account)
    skip = "step skip-empty %s %s rc=0" % (ACCOUNT, one[:12])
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
    monkeypatch.setattr(run, "_land_gitlink", lambda *a: bumped.append(a) or True)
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
    assert lines[0] == "step skip-empty . %s rc=1 fatal: simulated --skip" % sha[:12], lines
    assert lines[1].startswith("stop: the empty pick of %s could not be skipped" % sha[:12]), lines
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists()
    assert ledger_rows(repo) == []


def test_batch_an_abort_git_refuses_is_named_and_nothing_is_reset(repo, tmp_path, monkeypatch):
    """The abort of the conflicted pick fails: its step carries git's reason, no reset runs over a pick still open, and the batch stops."""
    narrow, _runs = fake_narrow(tmp_path)
    one = batch_lease(repo, "l1", {"code.txt": "one\n"})
    two = batch_lease(repo, "l2", {"code.txt": "two\n"})
    three = batch_lease(repo, "l3", {"f3.txt": "x\n"})
    failing_step(monkeypatch, "--abort")
    rc, lines = land_batch([one[0], two[0], three[0]], narrow=narrow)
    assert rc == 1, lines
    assert "step abort-pick l2 . rc=1 fatal: simulated --abort" in lines, lines
    assert not any(line.startswith(("step rollback", "deferred:")) for line in lines), lines
    assert not any(line.startswith("step picks l3") for line in lines), lines
    assert any(line.startswith("stop: lease l2") for line in lines), lines
    assert (repo / ".git" / "CHERRY_PICK_HEAD").exists(), "the fixture's abort never ran"


def test_batch_a_lease_whose_every_pick_is_empty_is_ticked_and_collected(repo, tmp_path):
    """A lease whose only pick is empty landed nothing new: no narrow run judges it, it is not named red, and its ticks and gc run."""
    narrow, runs = fake_narrow(tmp_path)
    one = batch_lease(repo, "l1", {"code.txt": "b\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"})
    another_road(repo)
    rc, lines = land_batch([one[0], two[0]], narrow=narrow)
    assert rc == 0, lines
    assert (one[1].ran, two[1].ran) == (FULL, FULL), lines
    assert not any(line.startswith("red: ") for line in lines), lines
    assert any(line.startswith("note: lease l1") and "empty" in line for line in lines), lines
    assert runs()[-1] == ["f2.txt"], "the check runs over the paths that landed"


def test_control_single_land_all_runs_the_narrow_unchanged(repo, tmp_path):
    """Planted control (3): the single-lease path still runs the narrow command as given, with no --paths."""
    narrow, runs = fake_narrow(tmp_path)
    sha = lease_commit(repo, {"code.txt": "b\n"}, NONE_BOX)
    calls = Calls(repo)
    rc, lines = land_all(repo, [sha], calls, messages={sha: NONE_BOX}, narrow=narrow)
    assert rc == 0, lines
    assert runs() == [None, None], "the base run, then the check, both without --paths"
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
        land_all(single, [sha], calls, messages={sha: message}, narrow=narrow)
        ran_single.append(calls.ran)
    batch = _fresh(tmp_path / "batch")
    made = [
        batch_lease(batch, "l%d" % n, {"f%d.txt" % n: "x\n"}, m) for n, m in enumerate(messages, 1)
    ]
    land_batch([m[0] for m in made], narrow=narrow)
    assert [m[1].ran for m in made] == ran_single == [FULL, [], FULL]
    assert sh(batch, "ls-files") == sh(single, "ls-files")


def test_batch_generate_runs_once_for_every_lease(repo, tmp_path):
    registry_fixture(repo, marker=True)
    narrow, runs = fake_narrow(tmp_path)
    one = batch_lease(repo, "l1", {"contract/input.txt": "one\n"})
    two = batch_lease(repo, "l2", {"contract/other.txt": "two\n"})
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_batch([one[0], two[0]], narrow=narrow)
    assert rc == 0, lines
    subjects = sh(repo, "log", "--format=%s", "%s..HEAD" % head).splitlines()
    assert len([s for s in subjects if s.startswith("chore(land): regenerate")]) == 1, subjects
    assert len([line for line in lines if line.startswith("step generate contract")]) == 1
    expected = ["contract/data.json", "contract/input.txt", "contract/other.txt"]
    # The base is read before the picks, when the regenerated output is not known yet.
    assert runs() == [expected[1:], expected], "the regenerated output is judged with the union"


def test_batch_refuses_a_dirty_lease_and_lands_nothing(repo, tmp_path):
    narrow, runs = fake_narrow(tmp_path)
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"}, dirty=["?? scratch.txt"])
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines = land_batch([one[0], two[0]], narrow=narrow)
    assert rc == 1
    assert any("l2" in line and "scratch.txt" in line for line in lines), lines
    assert sh(repo, "rev-parse", "HEAD") == head
    assert runs() == []


@pytest.mark.parametrize("ids", [[], ["l1", "l1"]])
def test_batch_refuses_no_lease_and_a_repeated_lease(repo, ids):
    items = []
    for lease_id in ids:
        items.append(batch_lease(repo, lease_id, {"f%d.txt" % len(items): "x\n"})[0])
    rc, lines = land_batch(items)
    assert rc == 1
    assert lines, "a refusal names itself"
    assert lines[0].startswith("refused:"), lines


def test_bisect_names_one_red_among_eight_in_few_probes():
    probes = []

    def probe(group):
        probes.append(list(group))
        return 5 not in group

    red, unattributed, count = run.bisect_red(list(range(8)), probe)
    assert (red, unattributed) == ([5], [])
    assert count == len(probes) <= 6


def test_bisect_names_two_reds_in_order():
    red, unattributed, _count = run.bisect_red(list("abcdef"), lambda g: not set(g) & {"b", "e"})
    assert (red, unattributed) == (["b", "e"], [])


def test_bisect_a_red_set_whose_halves_are_green_is_unattributed():
    """A red union no half reproduces (a flake, or two leases red only together) withholds every lease in it."""
    red, unattributed, count = run.bisect_red(["a", "b", "c", "d"], lambda g: len(g) < 4)
    assert (red, unattributed, count) == ([], ["a", "b", "c", "d"], 2)


def test_bisect_a_single_red_lease_needs_no_probe():
    red, unattributed, count = run.bisect_red(["a"], lambda _g: pytest.fail("no probe"))
    assert (red, unattributed, count) == (["a"], [], 0)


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
        {**ROW, "id": "broken", "problems": [*ROW["problems"], "rule 4: . holds the merge abc"]},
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


# ---- the land lock covers the writes, not the check (operator request 2026-12-03) ----
#
# A batch held the lock for over an hour, nearly all of it inside one narrow run, and every other land was refused meanwhile. The lock now covers picks, generate and the tail (ticks, after-picks, review-commit, gc); the check runs with it released.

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


def test_a_second_land_proceeds_while_the_first_check_runs(repo, tmp_path):
    """The control of the fix: with the lock held through the check, the second land is refused."""
    command, started, go = _blocking_check(tmp_path)
    slow = NONE_BOX + "Land-Check: %s\n" % command
    first = new_lease_commit(repo, {"slow.txt": "x\n"}, slow)
    quick = NONE_BOX + "Land-Check: true\n"
    second = new_lease_commit(repo, {"quick.txt": "x\n"}, quick)
    one, two = Calls(repo), Calls(repo)
    result: dict = {}

    def land_first():
        plan = run.LandPlan(repo, "slow", [], [first], {first: slow})
        lines: list[str] = []
        rc = run.land_all(
            plan,
            "d778",
            one.steps(),
            emit=lines.append,
            shard_check=NOOP_GATE,
            after=lambda _live, _me, **_kw: 0,
        )
        result["first"] = (rc, lines)

    worker = threading.Thread(target=land_first)
    worker.start()
    try:
        _wait_for(started)
        assert not run.land_lock_path(repo).exists(), "the check runs with the lock released"
        plan = run.LandPlan(repo, "quick", [], [second], {second: quick})
        lines: list[str] = []
        rc = run.land_all(
            plan,
            "d778",
            two.steps(),
            emit=lines.append,
            shard_check=NOOP_GATE,
            after=lambda _live, _me, **_kw: 0,
        )
        assert rc == 0, lines
        assert two.ran == FULL, lines
        assert one.ran == [], "the first land is still inside its check"
        assert (repo / "quick.txt").is_file()
    finally:
        go.write_text("")
        worker.join(30)
    rc, lines = result["first"]
    assert rc == 0, lines
    assert one.ran == FULL, lines
    assert one.lock_seen == [True], "the tail runs under the lock again"
    assert not run.land_lock_path(repo).exists()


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
    monkeypatch.setattr(run, "LAND_POLL", 0.05)
    sha = lease_commit(repo, {"code.txt": "b\n"}, boxed_message())
    holder = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(15)"])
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


def test_a_red_check_over_a_checkout_another_land_moved_runs_again_under_the_lock(
    repo, monkeypatch
):
    """A red verdict read while another land moved the tree is not trusted: the command runs once more with the lock held."""
    message = boxed_message("Land-Check: the-check\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    locked: list[bool] = []

    def fake_bash(live, command):
        locked.append(run.land_lock_path(live).exists())
        if len(locked) == 1:
            live_commit(pathlib.Path(live), {"doc.md": "moved\n"}, "chore: another land")
        return subprocess.CompletedProcess(command, 1 if len(locked) == 1 else 0, "", "")

    monkeypatch.setattr(run, "_bash", fake_bash)
    rc, lines = land_all(repo, [sha], Calls(repo), messages={sha: message})
    assert rc == 0, lines
    assert locked == [False, True], "the first run is unlocked, the second holds the lock"
    assert any(line.startswith("note: ") and "runs again" in line for line in lines), lines


def test_control_a_red_check_over_an_unmoved_checkout_is_final(repo, monkeypatch):
    message = boxed_message("Land-Check: the-check\n")
    sha = lease_commit(repo, {"code.txt": "b\n"}, message)
    calls: list[str] = []

    def fake_bash(_live, command):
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
    assert "step check %s rc=124" % LONG_CHECK in "\n".join(lines), lines
    assert any("timed out" in line and "no verdict" in line for line in lines), lines
    assert calls.ran == [], "nothing is ticked without a verdict"
    assert (repo / "code.txt").read_text() == "b\n", "the picks stay landed"


def test_batch_runs_its_check_with_the_lock_released_and_its_tail_under_it(repo):
    lock = run.land_lock_path(repo)
    message = NONE_BOX + "Land-Check: test ! -e %s\n" % lock
    one = batch_lease(repo, "l1", {"f1.txt": "x\n"}, message)
    two = batch_lease(repo, "l2", {"f2.txt": "x\n"}, message)
    rc, lines = land_batch([one[0], two[0]])
    assert rc == 0, lines
    assert one[1].lock_seen == [True], lines
    assert two[1].lock_seen == [True], lines
    assert not lock.exists()


def test_batch_a_timed_out_narrow_run_is_not_bisected(repo, monkeypatch):
    """A timeout is no verdict about any lease, so halving it would only pay the timeout again per half."""
    monkeypatch.setattr(run, "CHECK_TIMEOUT", 0.5)
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], narrow=LONG_CHECK + " #")
    assert rc == 1, lines
    probes = [line for line in lines if line.startswith("step check narrow ")]
    assert len(probes) == 1, lines
    assert all(m[1].ran == [] for m in made), lines
    assert sum("timed out" in line for line in lines if line.startswith("red: lease")) == 3, lines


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


def test_all_a_box_accept_check_runs_no_base(repo, tmp_path):
    """Control: a lease checked by its own Accept commands runs no narrow and so no base."""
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
    assert runs() == []
    assert not any(line.startswith("base: ") for line in lines), lines


def test_batch_a_gate_red_before_the_picks_does_not_withhold_any_tick(repo, tmp_path):
    narrow, runs = fake_ci(tmp_path, [("check:old", True)])
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], narrow=narrow)
    assert rc == 0, lines
    assert all(m[1].ran == FULL for m in made), lines
    assert "base: 1 gate(s) red before the picks: check:old" in lines, lines
    argv = runs()
    assert len(argv) == 2, argv
    assert argv[0][argv[0].index("--paths") + 1 :] == ["f1.txt", "f2.txt", "f3.txt"], argv


def test_batch_a_gate_red_only_after_the_picks_withholds_the_ticks(repo, tmp_path):
    narrow, _runs = fake_ci(tmp_path, [("check:old", True), ("check:new", "f2.txt")])
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = land_batch([m[0] for m in made], narrow=narrow)
    assert rc == 1, lines
    assert "check: new red after the picks (1): check:new" in lines, lines


# ---- review 3a7b96b5 (the land-lock fix) ----


def test_3a7b96b5_1_the_docstring_names_the_rerun_under_the_lock():
    doc = run.__doc__ or ""
    assert "never behind a narrow run" not in doc
    assert "runs again under the lock" in doc


def test_3a7b96b5_3_a_narrow_run_that_exits_124_itself_is_a_red_not_a_timeout(repo, tmp_path):
    log = tmp_path / "n124.log"
    script = tmp_path / "n124.py"
    script.write_text(
        "import sys\nargs = sys.argv[1:]\npaths = args[args.index('--paths') + 1:]\n"
        "open(%r, 'a').write(' '.join(paths) + '\\n')\nsys.exit(124 if 'f2.txt' in paths else 0)\n"
        % str(log)
    )
    made = [batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2, 3)]
    rc, lines = land_batch([m[0] for m in made], narrow="%s %s" % (sys.executable, script))
    assert rc == 1, lines
    assert any(line.startswith("red: lease l2") and "own paths" in line for line in lines), lines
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


def test_batch_a_red_regenerated_output_withholds_every_lease_without_bisecting(repo, tmp_path):
    """19330b09.1: the regenerated outputs alone are red; no lease is named red for them by a bisection, all are withheld with that reason."""
    registry_fixture(repo)
    narrow, runs = fake_narrow(tmp_path, red=[CONTRACT])
    one = batch_lease(repo, "l1", {"contract/input.txt": "one\n"})
    two = batch_lease(repo, "l2", {"contract/other.txt": "two\n"})
    rc, lines = land_batch([one[0], two[0]], narrow=narrow)
    assert rc == 1, lines
    assert runs() == [
        ["contract/input.txt", "contract/other.txt"],
        [CONTRACT, "contract/input.txt", "contract/other.txt"],
        [CONTRACT],
    ], "the base, the union, then the outputs alone"
    for name in ("l1", "l2"):
        reds = [line for line in lines if line.startswith("red: lease %s:" % name)]
        assert reds, lines
        assert "regenerated outputs alone" in reds[0], lines
        assert "over its own paths" not in reds[0], lines
    assert (one[1].ran, two[1].ran) == ([], []), lines


def test_control_a_green_regenerated_output_still_bisects_to_the_red_lease(repo, tmp_path):
    """Control for 19330b09.1: with the outputs green alone, the bisection still names the one red lease."""
    registry_fixture(repo)
    narrow, runs = fake_narrow(tmp_path, red=["contract/other.txt"])
    one = batch_lease(repo, "l1", {"contract/input.txt": "one\n"})
    two = batch_lease(repo, "l2", {"contract/other.txt": "two\n"})
    rc, lines = land_batch([one[0], two[0]], narrow=narrow)
    assert rc == 1, lines
    assert runs()[2] == [CONTRACT], (
        "after the base and the union, the outputs are probed alone before the halves"
    )
    assert any(
        line.startswith("red: lease l2:") and "over its own paths" in line for line in lines
    ), lines
    assert not any(line.startswith("red: lease l1") for line in lines), lines
    assert one[1].ran == FULL, lines


def _landed(repo, lease_id, messages, paths):
    plan = run.LandPlan(repo, lease_id, [], [], {})
    item = run.BatchLease(plan, Calls(repo).steps())
    return run._Landed(item, run.Context(repo), messages, paths)


def test_batch_check_names_a_lease_whose_commits_change_no_path_red(repo, tmp_path):
    """19330b09.2: a lease that landed commits changing no path is red, and the narrow run judges only the others."""
    narrow, runs = fake_narrow(tmp_path)
    lines: list[str] = []
    landed = [
        _landed(repo, "l1", [NONE_BOX], []),
        _landed(repo, "l2", [NONE_BOX], ["f2.txt"]),
    ]
    red, count = run._batch_check(
        landed, run.Runner(lines.append), narrow, [], run.LandLock(repo, "batch", lines.append)
    )
    assert red == {"l1": "it landed commits that change no path, so no narrow run can judge it"}
    assert (count, runs()) == (1, [["f2.txt"]]), lines


def test_batch_check_skips_a_lease_that_landed_no_commit(repo, tmp_path):
    """19330b09.3: a lease with no landed commit message runs nothing, is noted, and is not red."""
    narrow, runs = fake_narrow(tmp_path)
    lines: list[str] = []
    landed = [_landed(repo, "l1", [""], []), _landed(repo, "l2", [NONE_BOX], ["f2.txt"])]
    red, count = run._batch_check(
        landed, run.Runner(lines.append), narrow, [], run.LandLock(repo, "batch", lines.append)
    )
    assert red == {}, lines
    assert "note: lease l1 landed no commit, so its check runs nothing" in lines
    assert (count, runs()) == (1, [["f2.txt"]]), lines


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
    assert "step review-mark abc12345.1 %s rc=0" % landed[:12] in lines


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
        node.value.args[0].value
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


def test_control_a_short_sha_mention_does_not_skip_the_pick(repo):
    sha = lease_commit(repo, {"code.txt": "b\n"}, "feat: b\n\nPR-TASK: 1")
    live_commit(
        repo,
        {"doc.md": "intro\n" + REGION % "old2"},
        "docs: x\n\n(cherry picked from commit %s)" % sha[:12],
    )
    lines: list[str] = []
    assert run.execute(plan_for(repo, [sha]), emit=lines.append) == 0
    assert lines == ["step pick %s rc=0" % sha[:12]]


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
