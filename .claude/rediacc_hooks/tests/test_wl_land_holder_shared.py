"""The holder of the land lock is judged by one predicate, `land_preflight.land_holder_alive`, in all three readers: the land itself, the Stop hook (`wl_checks.land_holder_alive`) and the review hook (`wl_review._land_holder_alive`).

Each hook carried its own copy of the words of a running land, `("worktree", "land")`, so when `worktree sync` started taking the lock (operator rulings ASKED 2026-12-05) the land counted it as a holder and both hooks did not: the Stop hook read the lock free and the review hook ran git against a checkout a sync was writing. Each reader is driven here over a fake `/proc` whose pid is this process's parent (alive, and not this process, which land_preflight always counts as its own holder).
"""

from __future__ import annotations

import os

import pytest

from rediacc_hooks.tests import wlfix

CHECKS = wlfix.import_wl("wl_checks")

# wl_review left this shared rule in cfe23bf199: it judges a land record by land_tool_live (the landing tool's own argv, exe, cwd and start ticks), covered by test_wl_review_land_marker.py, so only the Stop hook reader is here.
READERS = [
    pytest.param(CHECKS.land_holder_alive, id="wl_checks"),
]


def _proc(tmp_path, argv):
    pid = os.getppid()
    (tmp_path / "self").mkdir(exist_ok=True)
    (tmp_path / str(pid)).mkdir(exist_ok=True)
    (tmp_path / str(pid) / "cmdline").write_bytes(b"\0".join(w.encode() for w in argv) + b"\0")
    return pid


@pytest.mark.parametrize("reader", READERS)
def test_a_running_worktree_sync_holds_the_lock(reader, tmp_path):
    pid = _proc(tmp_path, ["python3", "-m", "rediacc_ci", "worktree", "sync", "--to", "dev"])
    assert reader(pid, proc=str(tmp_path))


@pytest.mark.parametrize("reader", READERS)
def test_a_running_land_holds_the_lock(reader, tmp_path):
    pid = _proc(tmp_path, ["python3", "-m", "rediacc_ci", "worktree", "land", "x", "--all"])
    assert reader(pid, proc=str(tmp_path))


@pytest.mark.parametrize("reader", READERS)
def test_control_an_rsync_holds_nothing(reader, tmp_path):
    pid = _proc(tmp_path, ["rsync", "-a", "sync", "dest"])
    assert not reader(pid, proc=str(tmp_path))


@pytest.mark.parametrize("reader", READERS)
def test_control_a_zombie_holds_nothing(reader, tmp_path):
    pid = _proc(tmp_path, [])
    assert not reader(pid, proc=str(tmp_path))


@pytest.mark.parametrize(
    ("name", "reader"), [("wl_checks.py", "land_holder_alive"), ("wl_review.py", "land_tool_live")]
)
def test_no_hook_keeps_its_own_copy_of_the_words(name, reader):
    source = (wlfix.STOP_DIR / name).read_text(encoding="utf-8")
    assert "LAND_WORDS =" not in source, "%s carries its own words of a running land again" % name
    assert reader in source
