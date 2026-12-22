"""A queued lease that gc already recorded as landed and collected is dropped, not deferred (land queue speed round 2).

Batch 2916 (2026-12-21) set many leases aside as `no lease record` that had in fact landed and been collected (`<git-common-dir>/rediacc-lease-collected.jsonl`, `why: landed`), so each read as deferred although its work was in. Such a lease is now dropped with a `dropped: lease <id>: landed and collected at <time>` line and counts as landed; a lease with no record and no collected row is still set aside as missing.
"""

from __future__ import annotations

import json
from typing import Any, cast

import pytest

from rediacc_ci.dev import land_queue as lq
from rediacc_ci.dev import worktree_lease


@pytest.fixture
def common(tmp_path):
    path = tmp_path / "git-common"
    (path / lq.LOG_DIR).mkdir(parents=True)
    (path / lq.RECORD_DIR).mkdir()
    return path


def plant(common, *ids):
    for lease_id in ids:
        (common / lq.RECORD_DIR / ("%s.json" % lease_id)).write_text("{}", encoding="utf-8")


def collected(common, *rows):
    with open(common / "rediacc-lease-collected.jsonl", "a", encoding="utf-8") as handle:
        handle.writelines(json.dumps(row) + "\n" for row in rows)


def fake_land(monkeypatch):
    calls: list[Any] = []

    def land(args, _entry, _env, out):
        cast("Any", calls).append(list(args))
        for lease_id in args[1:]:
            out.write("step picks %s rc=0\n" % lease_id)
        return 0

    monkeypatch.setattr(lq, "_run_land", land)
    return calls


def test_the_ledger_name_matches_the_one_gc_writes():
    assert lq.COLLECTED_LEDGER == worktree_lease.COLLECTED_LEDGER


def test_a_lease_landed_and_collected_is_dropped_not_deferred(common, monkeypatch):
    plant(common, "c-1")
    collected(
        common,
        {"id": "c-2", "landed": ["abc"], "time": "2026-12-21T23:43:30Z", "why": "landed"},
    )
    calls = fake_land(monkeypatch)
    ids = ["c-1", "c-2"]
    path = lq.log_path(common, 9)
    rc = lq.default_batch({"ids": ids, "me": "me", "root": str(common)}, path)
    assert rc == 0
    assert calls == [["--batch", "c-1"]]
    text = path.read_text(encoding="utf-8")
    assert "dropped: lease c-2: landed and collected at 2026-12-21T23:43:30Z" in text, text
    assert "deferred: lease c-2" not in text, text
    landed, deferred = lq.batch_outcome(text, ids, rc)
    assert landed == ["c-1", "c-2"]
    assert deferred == {}


def test_a_batch_of_only_collected_leases_runs_no_land_and_exits_0(common, monkeypatch):
    collected(common, {"id": "d-1", "time": "2026-12-21T22:00:00Z", "why": "landed"})
    calls = fake_land(monkeypatch)
    path = lq.log_path(common, 10)
    rc = lq.default_batch({"ids": ["d-1"], "me": "me", "root": str(common)}, path)
    assert rc == 0
    assert calls == []
    landed, deferred = lq.batch_outcome(path.read_text(encoding="utf-8"), ["d-1"], rc)
    assert landed == ["d-1"]
    assert deferred == {}


def test_control_a_lease_with_no_record_and_no_collected_row_is_still_set_aside(
    common, monkeypatch
):
    plant(common, "e-1")
    collected(
        common,
        {"id": "e-9", "time": "2026-12-21T22:00:00Z", "why": "landed"},
        {"id": "e-2", "time": "2026-12-21T22:00:00Z", "why": "discarded"},
    )
    calls = fake_land(monkeypatch)
    ids = ["e-1", "e-2", "e-3"]
    path = lq.log_path(common, 11)
    rc = lq.default_batch({"ids": ids, "me": "me", "root": str(common)}, path)
    assert rc == 0
    assert calls == [["--batch", "e-1"]]
    text = path.read_text(encoding="utf-8")
    assert "dropped:" not in text, text
    landed, deferred = lq.batch_outcome(text, ids, rc)
    assert landed == ["e-1"]
    assert sorted(deferred) == ["e-2", "e-3"]
    assert all("no lease record" in why for why in deferred.values()), deferred
