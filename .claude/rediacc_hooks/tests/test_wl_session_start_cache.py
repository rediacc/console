"""f44cdd85.1: the session-start cache reads (CI verdict, scheduled red) resolve the worklist through C.project_start(event), not through the already-resolved project root."""

from __future__ import annotations

import pathlib
from typing import Any, cast

import wl_checks
import wl_core as C


def test_the_cache_reads_resolve_the_worklist_from_project_start(tmp_path, monkeypatch):
    start = tmp_path / "start"
    root = tmp_path / "root"
    start.mkdir()
    root.mkdir()
    (root / "agent" / "plans").mkdir(parents=True)
    seen: dict[str, Any] = {"worklist_for": [], "civerdict": [], "schedred": []}

    monkeypatch.setattr(C, "project_start", lambda _event=None: str(start))
    monkeypatch.setattr(C, "project_root", lambda _start=None: str(root))
    monkeypatch.setattr(
        C,
        "worklist_for",
        lambda s: cast("Any", seen["worklist_for"]).append(str(s)) or pathlib.Path("wl.md"),
    )
    monkeypatch.setattr(
        wl_checks.wl_civerdict,
        "session_start_line",
        lambda wl, _branch: cast("Any", seen["civerdict"]).append(str(wl)) or "",
    )
    monkeypatch.setattr(
        wl_checks.wl_schedred,
        "session_start_line",
        lambda wl: cast("Any", seen["schedred"]).append(str(wl)) or "",
    )
    monkeypatch.setattr(wl_checks, "own_branch", lambda _event: "br")
    monkeypatch.setattr(wl_checks, "mark_context_fresh", lambda *_a, **_k: None)
    monkeypatch.setattr(wl_checks.wl_checklist, "checklists_block", lambda _r: ("", 0))
    monkeypatch.setattr(wl_checks, "plans_block", lambda _r: ("", []))
    wl_checks.handle_session_start({"source": "startup"})
    assert seen["worklist_for"] == [str(start), str(start)]
    assert seen["civerdict"] == ["wl.md"]
    assert seen["schedred"] == ["wl.md"]
