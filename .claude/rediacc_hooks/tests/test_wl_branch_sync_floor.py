"""The branch-sync FLOOR check (operator rulings ASKED 2026-12-05): `branch-sync` blocks at every effort level and in every stand-down profile while a landing commit waits for the development branch (S-PENDING), cannot apply there (S-CONFLICT), or a red landing gate has a development fix (S-NEEDED).

The states themselves are wl_prscope.branch_sync_floor's, driven over real repositories in .claude/hooks/stop/test-branch-sync-floor.py; here the key's place in the hook is pinned: its FLOOR membership, its effort row, its rung on the priority ladder, its keep set, and the wl_checks reader that turns a state into the block text, reading the landing PR's red gates from the landing tree's own ci:quick receipt (red_gates None).
"""

from __future__ import annotations

import json
import pathlib
import subprocess

from rediacc_hooks.tests import wlfix

FLOOR = wlfix.import_wl("wl_floor")
STD = wlfix.import_wl("wl_standdown")
CHECKS = wlfix.import_wl("wl_checks")
E = wlfix.import_wl("wl_effort")

KEY = "branch-sync"
EFFORT = pathlib.Path(__file__).resolve().parents[2] / "config" / "effort.json"


def test_branch_sync_is_a_floor_key_with_its_floor_row() -> None:
    assert KEY in FLOOR.FLOOR
    assert FLOOR.floored(KEY)
    row = json.loads(EFFORT.read_text(encoding="utf-8"))["checks"].get(KEY)
    assert row == {"block": "floor"}, row


def test_the_effort_table_has_no_problem_with_it() -> None:
    blocking, advisory = E.produced_keys()
    assert KEY in blocking, "no vadd produces %s" % KEY
    table = json.loads(EFFORT.read_text(encoding="utf-8"))
    assert [p for p in E.table_problems(table, blocking, advisory) if KEY in p] == []


def test_every_profile_keeps_it() -> None:
    assert KEY in STD.CORE
    assert KEY not in STD.PARKED_BY_DESIGN
    for profile in STD.PROFILES:
        assert STD.keeps(profile, KEY, False, False), profile.name


def test_it_sits_on_the_priority_ladder() -> None:
    assert any(KEY in keys for _tier, keys in CHECKS.PRIORITY_LADDER)


def test_the_reader_turns_a_state_into_the_block_text_and_reads_the_landing_receipt() -> None:
    seen = []

    def floor(top, red_gates=None, _note=None):
        seen.append((top, red_gates))
        return "S-PENDING", "S-PENDING: 1 landing commit(s) wait for 1205-2"

    text = CHECKS.branch_sync_block("/repo", floor=floor)
    assert seen == [("/repo", None)], "the landing PR's red gates come from the landing receipt"
    assert text is not None
    assert "S-PENDING: 1 landing commit(s) wait" in text
    assert "./run.sh worktree sync --status" in text


def test_control_a_quiet_floor_raises_nothing() -> None:
    assert CHECKS.branch_sync_block("/repo", floor=lambda *_a, **_k: ("", "")) is None


def test_control_an_unknown_state_raises_nothing() -> None:
    assert CHECKS.branch_sync_block("/repo", floor=lambda *_a, **_k: ("S-OTHER", "x")) is None


def _repo(tmp_path):
    def git(*args):
        subprocess.run(
            [
                "git",
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@example.invalid",
                "-c",
                "commit.gpgsign=false",
                *args,
            ],
            cwd=tmp_path,
            check=True,
            capture_output=True,
        )

    git("init", "-q", "-b", "main")
    (tmp_path / "a.txt").write_text("a\n", encoding="utf-8")
    git("add", "a.txt")
    git("commit", "-q", "-m", "seed")
    return git


def test_a_warm_stop_on_unchanged_refs_reads_the_cached_answer(tmp_path, monkeypatch) -> None:
    git = _repo(tmp_path)
    calls = []

    def floor(top, _red_gates=None, _note=None):
        calls.append(top)
        return "S-PENDING", "S-PENDING: one waits"

    prscope = wlfix.import_wl("wl_prscope")
    monkeypatch.setattr(prscope, "branch_sync_floor", floor)
    first = CHECKS.branch_sync_block(tmp_path)
    assert first is not None
    assert CHECKS.branch_sync_block(tmp_path) == first
    assert len(calls) == 1, "the second stop on unchanged refs asked the floor again"
    # Control: a moved ref is a new state, read again.
    (tmp_path / "a.txt").write_text("b\n", encoding="utf-8")
    git("commit", "-q", "-am", "move")
    assert CHECKS.branch_sync_block(tmp_path) == first
    assert len(calls) == 2, "a moved ref served the cached answer"
