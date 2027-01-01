"""Controls for worklist #178f5dad (a pick refused on dirty paths names them) and #4fef71b5 (a dependency with nothing unlanded has landed)."""

from __future__ import annotations

import subprocess
import types

from rediacc_ci.dev import land_delta
from rediacc_ci.dev import worktree_land_run as run


def sh(cwd, *args):
    return subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, text=True)


def item(name):
    return types.SimpleNamespace(plan=types.SimpleNamespace(lease_id=name))


def test_a_pick_refused_on_staged_changes_names_the_paths(tmp_path):
    sh(tmp_path, "init", "-q")
    (tmp_path / "f.txt").write_text("1\n")
    sh(tmp_path, "add", "f.txt")
    (tmp_path / "f.txt").write_text("2\n")
    done = types.SimpleNamespace(
        stderr="error: your local changes would be overwritten by cherry-pick.\nhint: commit your changes or stash them to proceed.\nfatal: cherry-pick failed\n",
        stdout="",
        returncode=128,
    )
    line = run._failed_pick_stop(tmp_path, done, "abc123", batch=True)
    assert "f.txt" in line
    assert "failed without a conflicted path" in line


def hold(tmp_path, monkeypatch, unlanded):
    (tmp_path / run.WORKTREES_REL / "dep").mkdir(parents=True)
    monkeypatch.setattr(run, "_tree_unlanded", lambda *_: unlanded)
    monkeypatch.setattr(run, "_outside_links", lambda *_: ({}, {}))
    links = {"user": land_delta.Link("user", ("dep",)), "dep": land_delta.Link("dep")}
    lines: list[str] = []
    kept, held = run._hold_linked(tmp_path, [item("user")], links, ["dep"], lines.append)
    return [i.plan.lease_id for i in kept], held, lines


def test_a_dependency_with_nothing_unlanded_holds_nothing_back(tmp_path, monkeypatch):
    assert hold(tmp_path, monkeypatch, []) == (["user"], [], [])


def test_a_dependency_still_unlanded_still_holds(tmp_path, monkeypatch):
    kept, held, lines = hold(tmp_path, monkeypatch, ["msg"])
    assert kept == []
    assert held == ["user"]
    assert len(lines) == 1


def test_a_dependency_held_never_is_retired_and_holds_nothing_back(tmp_path, monkeypatch):
    # worklist #3090c862: d778be9d-968 depended on d778be9d-593, held never, so it could never land.
    records = tmp_path / ".git" / "rediacc-worktrees"
    records.mkdir(parents=True)
    (records / "dep.hold").write_text('{"reason": "superseded design", "never": true}')
    kept, held, lines = hold(tmp_path, monkeypatch, ["msg"])
    assert kept == ["user"]
    assert held == []
    assert any("dep is held never" in line and "retired" in line for line in lines), lines


def test_control_a_plain_hold_on_the_dependency_still_defers(tmp_path, monkeypatch):
    records = tmp_path / ".git" / "rediacc-worktrees"
    records.mkdir(parents=True)
    (records / "dep.hold").write_text('{"reason": "wait", "item": "abc12345"}')
    kept, held, _lines = hold(tmp_path, monkeypatch, ["msg"])
    assert kept == []
    assert held == ["user"]
