"""`commit_overlap.warn`: names other unfinished copies that changed the committed paths; warns only."""

from __future__ import annotations

import json
import time
from typing import TYPE_CHECKING

from rediacc_ci.dev import commit_overlap

if TYPE_CHECKING:
    import pathlib

PATH = ".ci/rediacc_ci/dev/proof_cycle.py"


def _snap(root: pathlib.Path, age_s: float = 0, rows: dict | None = None) -> None:
    rows = (
        rows
        if rows is not None
        else {
            "d778be9d-300": {
                "owner": "x",
                "status": "idle",
                "commits": 2,
                "dirty": [],
                "changed": [PATH, "agent/plans/QUEUE.md"],
            },
            "d778be9d-301": {
                "owner": "x",
                "status": "finished",
                "commits": 0,
                "dirty": [],
                "changed": [PATH],
            },
        }
    )
    (root / ".ci/cache").mkdir(parents=True)
    (root / ".ci/cache/leases-snapshot.json").write_text(
        json.dumps({"version": 1, "written_at": time.time() - age_s, "leases": rows}),
        encoding="utf-8",
    )


def test_planted_overlap_names_the_other_copy(tmp_path: pathlib.Path) -> None:
    _snap(tmp_path)
    lines = commit_overlap.warn(tmp_path, "d778be9d-413", [PATH])
    assert lines == [
        f"overlap: {PATH} also changed in d778be9d-300 (being written) -- declare Depends-On-Lease: d778be9d-300 or coordinate"
    ]


def test_row_shape_with_finished_flag_and_unlanded(tmp_path: pathlib.Path) -> None:
    _snap(tmp_path, rows={"a": {"id": "a", "finished": True, "unlanded": 1, "paths": [PATH]}})
    assert "(finished)" in commit_overlap.warn(tmp_path, "me", [PATH])[0]


def test_own_lease_and_shared_paths_never_count(tmp_path: pathlib.Path) -> None:
    _snap(tmp_path)
    assert commit_overlap.warn(tmp_path, "d778be9d-300", [PATH]) == []
    assert commit_overlap.warn(tmp_path, "me", ["agent/plans/QUEUE.md"]) == []


def test_stale_and_missing_snapshot_yield_skipped_line(tmp_path: pathlib.Path) -> None:
    _snap(tmp_path, age_s=3600)
    stale = commit_overlap.warn(tmp_path, "me", [PATH])
    assert len(stale) == 1
    assert stale[0].startswith("overlap check skipped: snapshot stale (60m")
    empty = tmp_path / "none"
    empty.mkdir()
    out = commit_overlap.warn(empty, "me", [PATH])
    assert len(out) == 1
    assert out[0].startswith("overlap check skipped: snapshot missing")


def test_never_raises_on_garbage(tmp_path: pathlib.Path) -> None:
    (tmp_path / ".ci/cache").mkdir(parents=True)
    (tmp_path / ".ci/cache/leases-snapshot.json").write_text("{not json", encoding="utf-8")
    assert commit_overlap.warn(tmp_path, "me", [PATH])[0].startswith("overlap check skipped")


def test_oversized_written_at_does_not_raise(tmp_path: pathlib.Path) -> None:
    (tmp_path / ".ci/cache").mkdir(parents=True)
    (tmp_path / ".ci/cache/leases-snapshot.json").write_text(
        '{"written_at": 1' + "0" * 400 + ', "leases": {}}', encoding="utf-8"
    )
    out = commit_overlap.warn(tmp_path, "me", [PATH])
    assert len(out) == 1
    assert out[0].startswith("overlap check skipped")


def test_shared_list_file_overrides_builtin_and_bad_list_falls_back(tmp_path: pathlib.Path) -> None:
    _snap(tmp_path)
    cfg = tmp_path / ".claude/config"
    cfg.mkdir(parents=True)
    (cfg / "shared-generated.json").write_text(json.dumps({"paths": [PATH]}), encoding="utf-8")
    assert commit_overlap.warn(tmp_path, "me", [PATH]) == []
    assert commit_overlap._shared_patterns(tmp_path) == [PATH]
    (cfg / "shared-generated.json").write_text(json.dumps({"paths": 5}), encoding="utf-8")
    assert commit_overlap._shared_patterns(tmp_path) == list(commit_overlap.BUILTIN_SHARED)
    (cfg / "shared-generated.json").write_text("{bad", encoding="utf-8")
    assert commit_overlap._shared_patterns(tmp_path) == list(commit_overlap.BUILTIN_SHARED)


def test_a_lease_held_never_is_retired_and_names_no_overlap(tmp_path: pathlib.Path) -> None:
    # It never lands, so it cannot conflict at landing and `Depends-On-Lease` on it would defer nothing (sibling of 18f76c14ae).
    row = {"owner": "x", "status": "idle", "commits": 2, "dirty": [], "changed": [PATH]}
    _snap(
        tmp_path,
        rows={
            "never-1": {**row, "hold": {"item": "", "reason": "superseded", "never": True}},
            "plain-1": {**row, "hold": {"item": "abc", "reason": "wait", "never": False}},
        },
    )
    lines = commit_overlap.warn(tmp_path, "me", [PATH])
    assert not any("never-1" in line for line in lines), lines
    assert any("plain-1" in line for line in lines), lines
