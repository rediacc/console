"""`wl_review.pick_sequence_state` holds the review commit note only for a land record whose pid is the landing tool itself (review 62bba439.1, swept from `wl_boxaudit.live_batch_lands` to this reader).

Before, the land lock counted any pid whose argv carried `worktree` and `land` anywhere, an unreadable lock or marker counted as held, and a check marker counted any live pid at its recorded start ticks. Each test below plants a record naming a real process and reads the verdict through the real /proc. The landing tool is impersonated by a throwaway `rediacc_ci` package whose `__main__` only sleeps, so its argv is the real tool's (`python -m rediacc_ci worktree land --all`) and nothing lands.
"""

from __future__ import annotations

import os
import subprocess
import sys
import time

import pytest

from rediacc_hooks.tests import wlfix

# The tests read the real process table of the machine they run on; the root is named once and overridable.
PROCFS = os.environ.get("REDIACC_REVIEW_LAND_TEST_PROCFS", "/proc")

R = wlfix.import_wl("wl_review")
BA = wlfix.import_wl("wl_boxaudit")


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "console"
    root.mkdir()
    subprocess.run(["git", "-C", str(root), "init", "-q"], check=True)
    return root


def _common(root):
    return root / ".git"


def _spawn(argv, cwd, env=None):
    proc = subprocess.Popen(argv, cwd=str(cwd), env=env)
    # Wait until /proc shows the exec'd argv, not the forked parent's.
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        try:
            if BA._proc_argv(PROCFS, proc.pid)[1:2] == argv[1:2]:
                return proc
        except OSError:
            pass
        time.sleep(0.02)
    proc.kill()
    proc.wait()
    raise AssertionError("pid %d never showed argv %r" % (proc.pid, argv))


@pytest.fixture
def land_tool(tmp_path):
    """A factory for a live process whose argv is the landing tool's, in the given cwd."""
    pkg = tmp_path / "fakepkg" / "rediacc_ci"
    pkg.mkdir(parents=True)
    (pkg / "__init__.py").write_text("", encoding="utf-8")
    (pkg / "__main__.py").write_text("import time\ntime.sleep(60)\n", encoding="utf-8")
    env = dict(os.environ, PYTHONPATH=str(pkg.parent))
    procs = []

    def start(cwd, flag="--all"):
        proc = _spawn(
            [
                sys.executable,
                "-m",
                "rediacc_ci",
                "worktree",
                "land",
                "w1",
                flag,
                "--me",
                "cafe1234",
            ],
            cwd,
            env,
        )
        procs.append(proc)
        return proc

    yield start
    for proc in procs:
        proc.kill()
        proc.wait()


@pytest.fixture
def unrelated():
    """A live process that only carries the landing words in its argv."""
    procs = []

    def start(cwd):
        proc = _spawn(
            [
                sys.executable,
                "-c",
                "import time; time.sleep(60)",
                "-m",
                "rediacc_ci",
                "worktree",
                "land",
                "--all",
            ],
            cwd,
        )
        procs.append(proc)
        return proc

    yield start
    for proc in procs:
        proc.kill()
        proc.wait()


def _dead_pid():
    proc = subprocess.Popen([sys.executable, "-c", "pass"])
    proc.wait()
    return proc.pid


def _lock(root, text):
    (_common(root) / R.LAND_LOCK).write_text(text, encoding="utf-8")


def _marker(root, pid, start, label="w1"):
    path = _common(root) / ("%s%d" % (R.LAND_CHECK_PREFIX, pid))
    path.write_text("%d %d %s\n" % (pid, start, label), encoding="utf-8")
    return path


# ---- the land lock


def test_a_lock_naming_a_live_unrelated_pid_holds_nothing(repo, unrelated):
    """Red before the fix: the lock reader took any argv holding `worktree` and `land` as the land."""
    other = unrelated(repo)
    _lock(repo, "%d w1\n" % other.pid)
    assert R.pick_sequence_state(repo) == (False, [])


def test_a_lock_naming_the_landing_tool_holds_the_note(repo, land_tool):
    tool = land_tool(repo)
    _lock(repo, "%d batch:w1,w2\n" % tool.pid)
    assert R.pick_sequence_state(repo) == (True, [])


def test_a_lock_naming_the_dry_reading_holds_nothing(repo, land_tool):
    """The dry reading (`land <id>` with no `--all`, `--batch` or `--batch-all`) commits nothing."""
    tool = land_tool(repo, flag="--ticks")
    _lock(repo, "%d w1\n" % tool.pid)
    assert R.pick_sequence_state(repo) == (False, [])


def test_a_lock_naming_the_landing_tool_of_another_checkout_holds_nothing(
    repo, land_tool, tmp_path
):
    elsewhere = tmp_path / "other"
    elsewhere.mkdir()
    tool = land_tool(elsewhere)
    _lock(repo, "%d w1\n" % tool.pid)
    assert R.pick_sequence_state(repo) == (False, [])


def test_a_lock_of_a_landing_older_than_the_cap_holds_nothing(repo, land_tool):
    tool = land_tool(repo)
    _lock(repo, "%d w1\n" % tool.pid)
    later = time.time() + (BA.BATCH_LAND_MAX_MIN + 5) * 60
    assert R.pick_sequence_state(repo, now=later) == (False, [])
    assert R.pick_sequence_state(repo) == (True, [])


def test_a_lock_naming_a_dead_pid_holds_nothing(repo):
    _lock(repo, "%d w1\n" % _dead_pid())
    assert R.pick_sequence_state(repo) == (False, [])


@pytest.mark.parametrize(
    "raw",
    [b"\xff\xfe\x00\xff", b"", b"lease-x\n", b"0 lease-x\n", "² lease-x\n".encode()],
    ids=["undecodable", "empty", "no-pid", "zero", "unicode-digit"],
)
def test_an_unusable_lock_holds_nothing_and_is_named(repo, raw):
    """Red before the fix: an unreadable lock was read as held, so it relaxed the note."""
    (_common(repo) / R.LAND_LOCK).write_bytes(raw)
    active, problems = R.pick_sequence_state(repo)
    assert active is False
    assert len(problems) == 1, problems
    assert "the land lock" in problems[0], problems


# ---- the check marker


def test_a_marker_naming_a_live_unrelated_pid_at_its_ticks_holds_nothing(repo, unrelated):
    """Red before the fix: a marker counted any live pid at the start ticks it recorded."""
    other = unrelated(repo)
    _marker(repo, other.pid, BA._start_ticks(PROCFS, other.pid))
    assert R.pick_sequence_state(repo) == (False, [])


def test_a_marker_naming_the_landing_tool_holds_the_note(repo, land_tool):
    tool = land_tool(repo)
    marker = _marker(repo, tool.pid, BA._start_ticks(PROCFS, tool.pid), "batch:w1,w2")
    assert R.pick_sequence_state(repo) == (True, [])
    marker.unlink()
    assert R.pick_sequence_state(repo) == (False, [])


def test_a_marker_at_other_ticks_holds_nothing(repo, land_tool):
    """A reused pid: the landing tool runs under the pid, but not since the marker was written."""
    tool = land_tool(repo)
    _marker(repo, tool.pid, BA._start_ticks(PROCFS, tool.pid) + 1)
    assert R.pick_sequence_state(repo) == (False, [])


def test_a_marker_naming_a_dead_pid_holds_nothing(repo):
    _marker(repo, _dead_pid(), 4242)
    assert R.pick_sequence_state(repo) == (False, [])


def test_a_marker_with_no_start_ticks_holds_nothing_and_is_named(repo, land_tool):
    """Red before the fix: a marker recording start 0 skipped the ticks comparison and held for any live pid."""
    tool = land_tool(repo)
    _marker(repo, tool.pid, 0)
    active, problems = R.pick_sequence_state(repo)
    assert active is False
    assert len(problems) == 1, problems
    assert "records no start time" in problems[0], problems


def test_an_unparsable_marker_holds_nothing_and_is_named(repo):
    """Red before the fix: an unparsable marker was read as held."""
    (_common(repo) / (R.LAND_CHECK_PREFIX + "77")).write_text("garbage\n", encoding="utf-8")
    active, problems = R.pick_sequence_state(repo)
    assert active is False
    assert len(problems) == 1, problems
    assert "no `<pid> <start> <label>` line" in problems[0], problems


def test_a_quiet_repository_holds_nothing(repo):
    """Control: no pick, no sequencer, no lock and no marker."""
    assert R.pick_sequence_state(repo) == (False, [])
