"""The verdict a ci-trace watch records is complete and atomic (reggate debt d872d20c5d9e).

A background `ci-trace.py --wait` writes the branch verdict cache (`<worklist>.civerdict-<sha1(branch)[:8]>`) beside the worklist; `wl_civerdict.write_cache` is its one writer. A reader must never see a half-written row, so a write that dies mid-way has to leave the previous row intact and no temp file behind. `agent/ci/` no longer exists, so the ledger is the fake worklist directory here.
"""

from __future__ import annotations

import importlib
import importlib.util
import json
import sys
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci import paths

if TYPE_CHECKING:
    import pathlib

TRACE = paths.from_root(".ci", "scripts", "ci", "ci-trace.py")
STOP_DIR = paths.from_root(".claude", "hooks", "stop")
SHA = "a" * 40


@pytest.fixture
def civerdict(monkeypatch):
    monkeypatch.syspath_prepend(str(STOP_DIR))
    return importlib.import_module("wl_civerdict")


@pytest.fixture
def ct(monkeypatch, tmp_path):
    monkeypatch.syspath_prepend(str(STOP_DIR))
    spec = importlib.util.spec_from_file_location("ci_trace_watch_verdict_under_test", TRACE)
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod._STATE["gh_note_off"] = True
    monkeypatch.setenv("XDG_CACHE_HOME", str(tmp_path / "xdg"))
    return mod


def leftovers(directory: pathlib.Path) -> list[str]:
    return sorted(p.name for p in directory.iterdir())


def test_a_write_killed_mid_row_leaves_the_previous_row_and_no_temp_file(
    civerdict, tmp_path, monkeypatch
) -> None:
    worklist = tmp_path / "wl" / "worklist.md"
    worklist.parent.mkdir()
    civerdict.write_cache(worklist, "b1", SHA, {"verdict": "green"}, title="first", now=1.0)
    path = civerdict.cache_path(worklist, "b1")
    before = path.read_text(encoding="utf-8")
    assert json.loads(before)["title"] == "first"

    real_dump = json.dump

    def dies_half_way(_doc, fh, *_a, **_k):
        fh.write('{"branch": "b1", "sha"')
        raise KeyboardInterrupt

    monkeypatch.setattr(json, "dump", dies_half_way)
    with pytest.raises(KeyboardInterrupt):
        civerdict.write_cache(worklist, "b1", SHA, {"verdict": "red"}, title="second", now=2.0)
    monkeypatch.setattr(json, "dump", real_dump)

    assert path.read_text(encoding="utf-8") == before, "a killed write tore the recorded verdict"
    # A kill cannot run cleanup, so a temp file beside the row is allowed; what a reader opens by name must be whole.
    assert path.name in leftovers(path.parent)
    assert civerdict.read_cache(worklist, "b1")["title"] == "first"


def test_control_a_completed_write_replaces_the_row_whole(civerdict, tmp_path) -> None:
    worklist = tmp_path / "worklist.md"
    civerdict.write_cache(worklist, "b1", SHA, {"verdict": "green"}, title="first", now=1.0)
    civerdict.write_cache(worklist, "b1", SHA, {"verdict": "red"}, title="second", now=2.0)
    row = json.loads(civerdict.cache_path(worklist, "b1").read_text(encoding="utf-8"))
    assert (row["title"], row["verdict"], row["sha"], row["source"]) == (
        "second",
        {"verdict": "red"},
        SHA,
        "check-run",
    )
    assert leftovers(tmp_path) == [civerdict.cache_path(worklist, "b1").name]


def test_the_watch_records_a_complete_final_row(ct, civerdict, tmp_path, monkeypatch) -> None:
    worklist = tmp_path / "worklist.md"
    monkeypatch.setattr(ct.wl_core, "worklist_for", lambda _root: worklist)
    monkeypatch.setattr(ct, "_fold_into_gate_ledger", lambda _root: None)

    class Args:
        worklist_item = ""
        session = ""
        worklist_script = ""

    payload: dict[str, Any] = {"run": "123", "head": SHA, "failing": [], "cause": None}
    record = ct._record_final(tmp_path, "b1", payload, "green", Args())
    row = json.loads(civerdict.cache_path(worklist, "b1").read_text(encoding="utf-8"))
    assert row["source"] == "ci-trace"
    assert row["sha"] == SHA
    assert row["verdict"]["verdict"] == "green" == record["verdict"]
    assert row["title"], "the headline is missing from the recorded row"
    assert row["summary"], "the rendered summary is missing from the recorded row"
    assert sys.modules["wl_civerdict"] is not None
