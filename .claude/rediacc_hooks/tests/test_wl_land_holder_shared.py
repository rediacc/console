"""The land lock has two kinds of reader, and each kind reads it by one predicate.

The takers (`worktree_land_run.take_land_lock`, `worktree_refresh`) wait for a live holder and take a stale lock over, so they read it with `land_preflight.land_holder_alive`: a holder verb (`worktree land`, `sync` or `lease`) or an argv that cannot be read holds it, since taking a lock from a live holder is the harm. The hooks stand a check down while a land runs (the Stop hook's unlanded-lease block, the review hook's commit note), so they read it with `wl_review.land_lock_state`: only the landing tool of this checkout counts, and an unreadable record relaxes nothing, since a stand-down on a spoof is the harm there (#5de20999, review 62bba439.1).

Each hook carried its own copy of the words of a running land once, and the copies drifted (a `worktree sync` counted for the land and not for the hooks); the Stop hook then read the lock by the takers' rule, so a process that only carried `worktree land` in its argv stood the block down. Both hooks are driven here over one fake `/proc` and must answer alike.
"""

from __future__ import annotations

import ast
import os
import time

import pytest

from rediacc_hooks.tests import wlfix

CHECKS = wlfix.import_wl("wl_checks")
REVIEW = wlfix.import_wl("wl_review")

UPTIME_S = 86400


def _proc(tmp_path, argv, cwd, exe="/usr/bin/python3", pid=4242):
    """A fake /proc under `tmp_path` holding one live process (argv, cwd, exe, a start a minute ago against `btime`)."""
    tick = os.sysconf("SC_CLK_TCK")
    proc = tmp_path / "proc"
    proc.mkdir(exist_ok=True)
    (proc / "stat").write_text("btime %d\n" % (int(time.time()) - UPTIME_S), encoding="utf-8")
    d = proc / str(pid)
    d.mkdir()
    d.joinpath("cmdline").write_bytes(b"\0".join(w.encode() for w in argv) + b"\0")
    os.symlink(cwd, d / "cwd")
    os.symlink(exe, d / "exe")
    start = int((UPTIME_S - 60) * tick)
    d.joinpath("stat").write_text(
        "%d (python3) S %s %d 0 0\n" % (pid, " ".join(["0"] * 18), start), encoding="utf-8"
    )
    return str(proc)


def _lock(tmp_path, text):
    lock = tmp_path / "rediacc-land.lock"
    lock.write_text(text, encoding="utf-8")
    return lock


def _both(root, proc, lock):
    """`(Stop hook, review hook)` readings of `lock` over `proc`; the Stop hook's git lookup of the common dir is answered with the lock's directory."""
    real = CHECKS.C.git_run

    def git_run(_root, args, timeout=20, **_kw):
        if list(args) == ["rev-parse", "--git-common-dir"]:
            return 0, str(lock.parent).encode() + b"\n"
        return real(_root, args, timeout=timeout)

    CHECKS.C.git_run = git_run
    try:
        stop = CHECKS.land_lock_held(root, proc=proc)
    finally:
        CHECKS.C.git_run = real
    return stop, REVIEW.land_lock_state(lock, root, proc=proc)[0]


TOOL = ["python3", "-m", "rediacc_ci", "worktree", "land", "x", "--all"]


@pytest.mark.parametrize(
    ("argv", "kw", "want"),
    [
        pytest.param(TOOL, {}, True, id="the landing tool"),
        pytest.param(
            ["python3", "-m", "rediacc_ci", "worktree", "sync", "--to", "dev"],
            {},
            False,
            id="a worktree sync (a taker waits for it; no landing runs)",
        ),
        pytest.param(
            ["python3", "-c", "import time", "worktree", "land", "--all"],
            {},
            False,
            id="spoof: the words after a -c script",
        ),
        pytest.param(TOOL, {"exe": "/usr/bin/bash"}, False, id="spoof: a non-python exe"),
        pytest.param(["rsync", "-a", "sync", "dest"], {}, False, id="another program"),
        pytest.param([], {}, False, id="a zombie"),
    ],
)
def test_both_hooks_read_the_lock_alike(tmp_path, argv, kw, want):
    root = tmp_path / "repo"
    root.mkdir()
    proc = _proc(tmp_path, argv, str(root), **kw)
    lock = _lock(tmp_path, "4242 lease-x\n")
    assert _both(str(root), proc, lock) == (want, want)


def test_a_landing_tool_of_another_checkout_holds_nothing_for_either_hook(tmp_path):
    root = tmp_path / "repo"
    root.mkdir()
    proc = _proc(tmp_path, TOOL, str(tmp_path))
    lock = _lock(tmp_path, "4242 lease-x\n")
    assert _both(str(root), proc, lock) == (False, False)


@pytest.mark.parametrize(
    ("name", "reader"), [("wl_checks.py", "land_lock_state"), ("wl_review.py", "land_tool_live")]
)
def test_no_hook_keeps_its_own_copy_of_the_words(name, reader):
    source = (wlfix.STOP_DIR / name).read_text(encoding="utf-8")
    assert "LAND_WORDS =" not in source, "%s carries its own words of a running land again" % name
    assert "land_holder_alive" not in source, "%s reads the lock by the takers' rule" % name
    assert _calls(source, reader), "%s never calls %s" % (name, reader)


def _calls(source, name):
    """True when `source` holds a call to `name`, bare (`name(...)`) or as an attribute (`mod.name(...)`). A comment, a docstring or a bare definition is no call."""
    for node in ast.walk(ast.parse(source)):
        if not isinstance(node, ast.Call):
            continue
        func = node.func
        if (isinstance(func, ast.Name) and func.id == name) or (
            isinstance(func, ast.Attribute) and func.attr == name
        ):
            return True
    return False


@pytest.mark.parametrize(
    "source",
    [
        "# land_tool_live judges the record\nX = 1\n",
        '"""land_tool_live is the reader."""\nX = "land_tool_live"\n',
        "def land_tool_live(pid):\n    return pid\n",
    ],
    ids=["comment", "string", "definition-only"],
)
def test_control_a_mention_that_is_no_call_fails(source):
    assert "land_tool_live" in source
    assert not _calls(source, "land_tool_live")


@pytest.mark.parametrize(
    "source", ["live = land_tool_live(1)\n", "live = preflight.land_tool_live(1)\n"]
)
def test_control_a_call_passes(source):
    assert _calls(source, "land_tool_live")
