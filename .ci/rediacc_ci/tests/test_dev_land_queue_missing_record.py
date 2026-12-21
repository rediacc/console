"""A lease whose record is gone is set aside alone (land queue speed round 1).

Batch 2900 (2026-12-21) carried 8 leases; one of them, agent-aedec30c08b300216, had no record under `rediacc-worktrees/` any more, so `land --batch` refused before its first pick with `✗ refused: no lease record agent-aedec30c08b300216` and the other 7 landed nothing. The queue's stop-line reader did not match the `✗ ` mark either, so each lease was deferred with "no refused: or stop: line in its log" and the cause was lost.
"""

from __future__ import annotations

from typing import Any, cast

import pytest

from rediacc_ci.dev import land_queue as lq


@pytest.fixture
def common(tmp_path):
    path = tmp_path / "git-common"
    (path / lq.LOG_DIR).mkdir(parents=True)
    (path / lq.RECORD_DIR).mkdir()
    return path


def plant(common, *ids):
    for lease_id in ids:
        (common / lq.RECORD_DIR / ("%s.json" % lease_id)).write_text("{}", encoding="utf-8")


def fake_land(monkeypatch):
    """`_run_land` that picks every lease it is given, as a green batch does."""
    calls: list[Any] = []

    def land(args, _entry, _env, out):
        cast("Any", calls).append(list(args))
        for lease_id in args[1:]:
            out.write("step picks %s rc=0\n" % lease_id)
        return 0

    monkeypatch.setattr(lq, "_run_land", land)
    return calls


def test_a_lease_with_no_record_is_deferred_alone_and_the_other_two_land(common, monkeypatch):
    plant(common, "a-1", "a-3")
    calls = fake_land(monkeypatch)
    ids = ["a-1", "a-2", "a-3"]
    path = lq.log_path(common, 7)
    rc = lq.default_batch({"ids": ids, "me": "me", "root": str(common)}, path)
    assert rc == 0
    assert calls == [["--batch", "a-1", "a-3"]]
    text = path.read_text(encoding="utf-8")
    record = common / lq.RECORD_DIR / "a-2.json"
    assert "deferred: lease a-2: no lease record %s" % record in text, text
    landed, deferred = lq.batch_outcome(text, ids, rc)
    assert landed == ["a-1", "a-3"]
    assert list(deferred) == ["a-2"]
    assert "no lease record" in deferred["a-2"]


def test_a_batch_of_only_unrecorded_leases_runs_no_land(common, monkeypatch):
    calls = fake_land(monkeypatch)
    path = lq.log_path(common, 8)
    rc = lq.default_batch({"ids": ["b-1"], "me": "me", "root": str(common)}, path)
    assert rc == 1
    assert calls == []
    landed, deferred = lq.batch_outcome(path.read_text(encoding="utf-8"), ["b-1"], rc)
    assert landed == []
    assert "no lease record" in deferred["b-1"]


def test_control_every_record_present_carries_the_whole_batch(common, monkeypatch):
    plant(common, "a-1", "a-2", "a-3")
    calls = fake_land(monkeypatch)
    path = lq.log_path(common, 9)
    rc = lq.default_batch({"ids": ["a-1", "a-2", "a-3"], "me": "me", "root": str(common)}, path)
    assert rc == 0
    assert calls == [["--batch", "a-1", "a-2", "a-3"]]
    assert "deferred:" not in path.read_text(encoding="utf-8")


def test_control_a_log_outside_the_queue_layout_sets_nothing_aside(common, monkeypatch):
    calls = fake_land(monkeypatch)
    lq.default_batch({"ids": ["a-1"], "me": "me", "root": str(common)}, common / "x.log")
    assert calls == [["--batch", "a-1"]]


@pytest.mark.parametrize(
    "line",
    [
        "✗ refused: no lease record agent-aedec30c08b300216",
        "\x1b[0;31m✗ refused: no lease record agent-aedec30c08b300216\x1b[0m",
        "refused: no lease record agent-aedec30c08b300216",
    ],
)
def test_a_marked_refusal_is_the_batch_stop_line(line):
    landed, deferred = lq.batch_outcome(line + "\nbatch rc=1\n", ["c-1"], 1)
    assert landed == []
    assert deferred["c-1"] == (
        "the batch exited 1 before picking it: refused: no lease record agent-aedec30c08b300216"
    )


def test_control_a_line_with_other_text_before_refused_is_no_stop_line():
    _landed, deferred = lq.batch_outcome("note: refused: nothing\n", ["c-1"], 1)
    assert deferred["c-1"].endswith(lq.NO_STOP_LINE)
