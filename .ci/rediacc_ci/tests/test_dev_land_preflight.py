"""`land_preflight.py`: the stop lines a batch landing prints before any run, and the cwd of an accept command."""

from __future__ import annotations

import atexit
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import land_preflight as lp


def _lock(tmp_path, size=0, age=1000):
    path = tmp_path / "index.lock"
    path.write_bytes(b"x" * size)
    old = path.stat().st_mtime - age
    os.utime(path, (old, old))
    return path


def test_lock_absent(tmp_path):
    assert lp.lock_verdict(tmp_path / "index.lock", holders=list).kind == "none"


def test_empty_old_lock_without_holder_is_removed_once_with_a_note(tmp_path):
    path = _lock(tmp_path)
    v = lp.lock_verdict(path, holders=list)
    assert v.kind == "stale"
    assert "removed" in lp.clear_stale_lock(path, v)
    assert not path.exists()


def test_live_holder_stops_the_batch_and_keeps_the_lock(tmp_path):
    path = _lock(tmp_path)
    v = lp.lock_verdict(path, holders=lambda: [4242])
    assert v.kind == "live"
    assert "4242" in v.line
    assert lp.clear_stale_lock(path, v) == ""
    assert path.exists()


def test_fresh_nonempty_lock_without_holder_is_not_removed(tmp_path):
    path = _lock(tmp_path, size=5, age=1)
    v = lp.lock_verdict(path, holders=list)
    assert v.kind == "unknown"
    assert lp.clear_stale_lock(path, v) == ""
    assert path.exists()


def test_dirty_overlap_names_each_path_before_any_run():
    lines = lp.overlap_lines(["a/x.py", "docs/y.md", "dir/sub/z"], ["a/x.py", "dir/"])
    assert len(lines) == 1
    assert lines[0].startswith("stop: dirty overlap")
    assert "a/x.py" in lines[0]
    assert "dir/sub/z" in lines[0]
    assert "docs/y.md" not in lines[0]
    assert lp.overlap_lines(["q"], ["a/x.py"]) == []


def test_generator_inputs_and_submodules_each_get_their_own_line():
    status = ["scripts/gen/gen-docs.ts", "notes.txt"]
    lines = lp.preflight_lines(
        status, [], generator_inputs=("scripts/gen/",), dirty_submodules=["private/account"]
    )
    assert [line.split(":")[1].strip() for line in lines] == [
        "dirty generator input",
        "dirty submodule checkout",
    ]


def _tree(tmp_path, files, packages):
    for p in packages:
        d = tmp_path / p
        d.mkdir(parents=True, exist_ok=True)
        (d / "package.json").write_text("{}")
    for f in files:
        t = tmp_path / f
        t.parent.mkdir(parents=True, exist_ok=True)
        t.write_text("")


def test_cwd_resolves_a_vitest_path_to_the_package_that_holds_it(tmp_path):
    _tree(
        tmp_path,
        ["private/account/web/src/pages/a.test.tsx"],
        [".", "private/account", "private/account/web"],
    )
    r = lp.resolve_cwd(
        "npx vitest run src/pages/a.test.tsx", tmp_path, ["private/account/web/src/pages/a.tsx"]
    )
    assert r.cwd == tmp_path / "private/account/web"
    assert r.line == "cwd: %s" % r.cwd
    assert r.note == ""


def test_cwd_leading_cd_is_kept(tmp_path):
    _tree(tmp_path, [], [".", "packages/cli"])
    r = lp.resolve_cwd("cd packages/cli && npx vitest run", tmp_path, ["x"])
    assert r.cwd == tmp_path / "packages/cli"
    assert r.note == ""


def test_cwd_ambiguous_falls_back_to_root_with_a_line(tmp_path):
    _tree(tmp_path, ["a/src/t.ts", "b/src/t.ts"], [".", "a", "b"])
    r = lp.resolve_cwd("npx vitest run src/t.ts", tmp_path, ["a/src/x.ts", "b/src/y.ts"])
    assert r.cwd == tmp_path
    assert "ambiguous" in r.note


def test_cwd_without_path_arguments_uses_the_shared_package_of_the_changes(tmp_path):
    _tree(tmp_path, [], [".", "packages/cli"])
    r = lp.resolve_cwd("npm test", tmp_path, ["packages/cli/src/a.ts", "packages/cli/src/b.ts"])
    assert r.cwd == tmp_path / "packages/cli"


def test_cwd_no_package_holds_every_path_falls_back_to_root(tmp_path):
    _tree(tmp_path, [], [".", "a"])
    r = lp.resolve_cwd("pytest nope/t.py", tmp_path, ["a/x.ts"])
    assert r.cwd == tmp_path
    assert r.note


def test_killed_rc_reads_137():
    assert lp.killed_rc(-9) == (137, True)
    assert lp.killed_rc(247) == (137, True)
    assert lp.killed_rc(1) == (1, False)
    assert lp.killed_rc(0) == (0, False)


# ---- finding #e266e2b6: who still holds the land lock ----


_FAKE_TOOL: list[str] = []


def holder_process(seconds, *words):
    """A live process, alive for `seconds`, whose argv is a holder verb's (`<python> -m rediacc_ci worktree <words>`): a throwaway `rediacc_ci` package whose `__main__` only sleeps, made once per process and removed at exit. A `-c` script carrying the words is no holder (#5de20999), so a fixture standing in for a running land needs this shape."""
    if not _FAKE_TOOL:
        base = tempfile.mkdtemp(prefix="fake-holder-")
        atexit.register(shutil.rmtree, base, True)
        pkg = pathlib.Path(base, "rediacc_ci")
        pkg.mkdir()
        (pkg / "__init__.py").write_text("", encoding="utf-8")
        (pkg / "__main__.py").write_text(
            "import sys, time\ntime.sleep(float(sys.argv[-1]))\n", encoding="utf-8"
        )
        _FAKE_TOOL.append(base)
    return subprocess.Popen(
        [sys.executable, "-m", "rediacc_ci", "worktree", *words, str(seconds)],
        env=dict(os.environ, PYTHONPATH=_FAKE_TOOL[0]),
    )


def test_control_the_holder_fixture_holds_the_lock_and_a_c_script_does_not():
    real = holder_process(30, "land")
    spoof = subprocess.Popen(
        [sys.executable, "-c", "import time; time.sleep(30)", "worktree", "land"]
    )
    try:
        deadline = time.monotonic() + 10
        while (lp.proc_cmdline(real.pid) or [])[1:3] != ["-m", "rediacc_ci"]:
            assert time.monotonic() < deadline, lp.proc_cmdline(real.pid)
            time.sleep(0.02)
        assert lp.land_holder_alive(real.pid)
        assert not lp.land_holder_alive(spoof.pid)
    finally:
        for proc in (real, spoof):
            proc.kill()
            proc.wait()


def _dead(_pid, _sig):
    raise ProcessLookupError


def _answers(_pid, _sig):
    return None


def test_e266e2b6_a_pid_that_fails_kill_0_holds_nothing():
    assert not lp.land_holder_alive(4242, cmdline=lambda _pid: ["x"], kill=_dead)


def test_e266e2b6_a_zombie_or_a_pid_that_is_no_land_holds_nothing():
    """A killed land left unreaped answers `kill -0` with an empty argv, and a reused pid answers with another program's."""
    assert not lp.land_holder_alive(4242, cmdline=lambda _pid: [], kill=_answers)
    assert not lp.land_holder_alive(
        4242, cmdline=lambda _pid: ["node", "vitest", "run"], kill=_answers
    )


def test_e266e2b6_control_a_running_land_holds_the_lock():
    argv = ["python3", "-m", "rediacc_ci", "worktree", "land", "--batch-all", "--all"]
    assert lp.land_holder_alive(4242, cmdline=lambda _pid: argv, kill=_answers)
    # A command line that cannot be read cannot show the holder gone, and this process is its own holder.
    assert lp.land_holder_alive(4242, cmdline=lambda _pid: None, kill=_answers)
    assert lp.land_holder_alive(os.getpid(), cmdline=lambda _pid: [], kill=_dead)


def test_e266e2b6_the_command_line_of_this_process_is_read_from_proc():
    words = lp.proc_cmdline(os.getpid())
    assert words is None or words, "a live process has an argv wherever /proc is read"


def test_5de20999_the_hooks_read_the_lock_by_the_landing_tool_not_by_this_rule():
    """The Stop hook and the review hook stand a check down while a land runs, so they must not read a lock the way a taker does (an unreadable argv held, a sync counted): both read it through `wl_review.land_lock_state` and `land_tool_live`, and neither calls `land_holder_alive` or keeps its own word list; their behaviour is driven in .claude/rediacc_hooks/tests/test_wl_land_holder_shared.py and .claude/hooks/stop/test-release-hold.py."""
    for name in ("wl_checks.py", "wl_review.py"):
        source = (paths.hooks_stop_dir() / name).read_text(encoding="utf-8")
        assert not re.search(r"^LAND_WORDS = ", source, re.MULTILINE), name
        assert "land_holder_alive" not in source, name
    checks = (paths.hooks_stop_dir() / "wl_checks.py").read_text(encoding="utf-8")
    assert "wl_review.land_lock_state(" in checks
    assert "wl_review.land_tool_live(" in checks


def test_a_running_worktree_sync_holds_the_lock():
    """`./run.sh worktree sync --to dev|landing` takes the land lock for its copy (branch_sync), so another land must not read it as a stale holder and take the lock over mid-copy."""
    for direction in ("dev", "landing"):
        argv = ["python3", "-m", "rediacc_ci", "worktree", "sync", "--to", direction]
        assert lp.land_holder_alive(4242, cmdline=lambda _pid, argv=argv: argv, kill=_answers)


def test_control_a_word_sync_outside_the_worktree_verb_holds_nothing():
    assert not lp.land_holder_alive(4242, cmdline=lambda _pid: ["rsync", "sync"], kill=_answers)
    assert not lp.land_holder_alive(
        4242, cmdline=lambda _pid: ["python3", "-m", "rediacc_ci", "worktree", "sync"], kill=_dead
    )


def test_5de20999_a_process_that_only_carries_the_words_holds_nothing():
    """The words had to appear anywhere in the argv, so a `-c` script or another program carrying them held the lock and every land queued behind it."""
    for argv in (
        ["python3", "-c", "import time; time.sleep(60)", "worktree", "land"],
        ["python3", "-c", "pass", "-m", "rediacc_ci", "worktree", "land", "--all"],
        ["bash", "-m", "rediacc_ci", "worktree", "land", "--all"],
        ["python3", "-m", "rediacc_ci", "worktree", "leases", "land"],
    ):
        assert not lp.land_holder_alive(4242, cmdline=lambda _pid, argv=argv: argv, kill=_answers)


def test_5de20999_a_running_worktree_lease_holds_the_lock():
    """`worktree lease` takes the land lock for the gitlink commit (lease_gitlinks.heal); the word list missed it, so a land read its lock as stale and took it over mid-commit."""
    argv = ["python3", "-m", "rediacc_ci", "worktree", "lease"]
    assert lp.land_holder_alive(4242, cmdline=lambda _pid: argv, kill=_answers)


def test_line_paths_reads_only_the_paths_after_the_lines_own_prefix():
    # The real overlap line holds ": " twice in its prefix text; the paths are what follows the prefix, never the prose.
    (overlap,) = lp.overlap_lines(["a/x.py", "dir/sub/z"], ["a/x.py", "dir/"])
    assert lp.line_paths(overlap) == ["a/x.py", "dir/sub/z"]
    gen = lp.preflight_lines(
        ["scripts/gen/a.ts", "scripts/gen/b.ts"], [], generator_inputs=("scripts/gen/",)
    )
    assert [lp.line_paths(line) for line in gen] == [["scripts/gen/a.ts", "scripts/gen/b.ts"]]
    assert lp.line_paths("stop: dirty submodule checkout: private/account private/renet") == [
        "private/account",
        "private/renet",
    ]


def test_line_paths_refuses_a_shape_it_does_not_know():
    with pytest.raises(ValueError, match=r"not a dirty-state stop line|names no path"):
        lp.line_paths("stop: something else: a b")
    with pytest.raises(ValueError, match=r"not a dirty-state stop line|names no path"):
        lp.line_paths(
            "stop: dirty submodule checkout: private/account (git status failed: bad: tree)"
        )
