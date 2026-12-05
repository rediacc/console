"""`land_preflight.py`: the stop lines a batch landing prints before any run, and the cwd of an accept command."""

from __future__ import annotations

import os
import re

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


def test_e266e2b6_the_stop_hook_and_the_review_hook_read_the_holder_by_this_rule():
    """`wl_checks.land_holder_alive` and `wl_review._land_holder_alive` call `land_holder_alive` here, through the canonical hop, and carry no word list of their own (a copy missed a running `worktree sync`); their behaviour is driven in .claude/rediacc_hooks/tests/test_wl_land_holder_shared.py."""
    for name in ("wl_checks.py", "wl_review.py"):
        source = (paths.hooks_stop_dir() / name).read_text(encoding="utf-8")
        assert not re.search(r"^LAND_WORDS = ", source, re.MULTILINE), name
        assert 'import_from_ci("rediacc_ci.dev.land_preflight")' in source, name
        assert "preflight.land_holder_alive(pid, cmdline=cmdline)" in source, name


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
