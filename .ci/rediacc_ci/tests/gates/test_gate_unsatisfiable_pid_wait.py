"""`check:ci-unsatisfiable-pid-wait`, driven as a process: the real tree, then scratch repositories with one plant each.

The gate's `--selftest` proves the matcher on strings. Here the entry point runs end to end, so the git listing, the file reader, the floor and the exit codes are proven too: the real tree is clean with the control fired, a tracked script carrying the trap turns a scratch repository red and names it, its honest twin (fallback `0`) stays green, and a repository below the floor is refused rather than reported clean.
"""

import os
import subprocess
import sys

from rediacc_ci import paths

GATE = "rediacc_ci.quality.unsatisfiable_pid_wait"
FLOOR_PAD = 100


def run_gate(*args):
    return subprocess.run(
        [sys.executable, "-m", GATE, *args],
        cwd=paths.from_root(".ci"),
        env={**os.environ, "PYTHONPATH": os.fspath(paths.from_root(".ci"))},
        capture_output=True,
        text=True,
        check=False,
    )


def scratch_repo(tmp_path, plant):
    """A git repository holding FLOOR_PAD harmless scripts plus `plant` as `ops/wait.sh`, all tracked."""
    subprocess.run(["git", "init", "-q", os.fspath(tmp_path)], check=True)
    for i in range(FLOOR_PAD):
        (tmp_path / ("s%03d.sh" % i)).write_text("#!/bin/sh\necho %d\n" % i, encoding="utf-8")
    if plant is not None:
        (tmp_path / "ops").mkdir()
        (tmp_path / "ops" / "wait.sh").write_text(plant, encoding="utf-8")
    subprocess.run(["git", "-C", os.fspath(tmp_path), "add", "-A"], check=True)
    return tmp_path


def loop(fallback):
    subst = "$(" + "cat svc.pid 2>/dev/null || echo " + fallback + ")"
    return (
        "#!/bin/sh\nset -e\nuntil grep -q ready svc.log ||\\\n  ! [ -e /proc/"
        + subst
        + " ]; do\n  sleep 5\ndone\n"
    )


def test_real_tree_is_clean_and_the_control_fired():
    r = run_gate()
    assert r.returncode == 0, r.stderr
    assert "control fired" in r.stdout
    assert "file(s) scanned" in r.stdout


def test_selftest_passes():
    r = run_gate("--selftest")
    assert r.returncode == 0, r.stderr
    assert "control(s) passed" in r.stdout


def test_a_tracked_trap_is_red_and_named(tmp_path):
    r = run_gate("--root", os.fspath(scratch_repo(tmp_path, loop("1"))))
    assert r.returncode == 1, r.stdout + r.stderr
    assert "ops/wait.sh:3  fallback PID 1" in r.stderr


def test_a_kill_zero_self_pid_wait_is_red(tmp_path):
    plant = "#!/bin/sh\nwhile kill -0 $(cat svc.pid || echo $$) 2>/dev/null\ndo\n  sleep 1\ndone\n"
    r = run_gate("--root", os.fspath(scratch_repo(tmp_path, plant)))
    assert r.returncode == 1, r.stdout + r.stderr
    assert "ops/wait.sh:2  fallback PID $$" in r.stderr


def test_the_honest_twin_is_green(tmp_path):
    r = run_gate("--root", os.fspath(scratch_repo(tmp_path, loop("0"))))
    assert r.returncode == 0, r.stdout + r.stderr
    assert "102 file(s) scanned" not in r.stdout
    assert "101 file(s) scanned" in r.stdout


def test_an_untracked_trap_is_not_the_tree(tmp_path):
    repo = scratch_repo(tmp_path, None)
    (repo / "scratch.sh").write_text(loop("1"), encoding="utf-8")
    r = run_gate("--root", os.fspath(repo))
    assert r.returncode == 0, r.stdout + r.stderr


def test_a_repository_below_the_floor_is_refused(tmp_path):
    subprocess.run(["git", "init", "-q", os.fspath(tmp_path)], check=True)
    (tmp_path / "one.sh").write_text("#!/bin/sh\n", encoding="utf-8")
    subprocess.run(["git", "-C", os.fspath(tmp_path), "add", "-A"], check=True)
    r = run_gate("--root", os.fspath(tmp_path))
    assert r.returncode == 1
    assert "The listing is broken, not the tree." in r.stderr


def test_a_directory_that_is_not_a_repository_is_refused(tmp_path):
    r = run_gate("--root", os.fspath(tmp_path))
    assert r.returncode == 1
    assert "corpus is unknown" in r.stderr
