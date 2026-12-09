"""The Stop hook's own row in the guard chain ledger (fable brief 1, hole 8).

`dispatch.run_chain` wrote one ledger row per guard chain run and the Stop hook wrote none there, so the one ledger the hook report reads could not say what a stop cost or which check paid it. `dispatch.record_stop` appends one `"chain": "stop"` row with the stop's total and per-check milliseconds, and `wl_hookreport` folds those rows into their own section and keeps them out of the guard questions (fires, overlaps, chain latency and its budget).
"""

from __future__ import annotations

import datetime
import json

import wl_hookreport as H

from rediacc_hooks import dispatch

NOW = datetime.datetime(2026, 12, 9, 12, 0, 0, tzinfo=datetime.UTC)


def _rows(path):
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def test_a_stop_run_appends_one_row_with_chain_stop(tmp_path):
    ledger = tmp_path / "hook-ledger" / "chains.jsonl"
    ok = dispatch.record_stop(
        "sess-1",
        {"open-items": 120, "worktree": 30},
        blocked=True,
        lead_key="worktree-unlanded",
        ledger=ledger,
    )
    assert ok is True
    rows = _rows(ledger)
    assert len(rows) == 1
    got = rows[0]
    assert got["chain"] == "stop"
    assert got["ms"] == 150
    assert got["checks"] == {"open-items": 120, "worktree": 30}
    assert got["rc"] == 2
    assert got["lead_key"] == "worktree-unlanded"
    # A stop's lead key is no guard: a guard fire would count it as one.
    assert got["refused_by"] is None
    assert got["session"] == "sess-1"


def test_control_a_passing_stop_writes_rc_0_and_the_given_total(tmp_path):
    ledger = tmp_path / "chains.jsonl"
    assert dispatch.record_stop("sess-2", {"open-items": 10}, ms=42.5, ledger=ledger) is True
    (got,) = _rows(ledger)
    assert (got["rc"], got["ms"], got["lead_key"]) == (0, 42.5, None)


def test_a_failed_append_is_named_on_stderr_and_answers_false(tmp_path, capsys):
    blocker = tmp_path / "file"
    blocker.write_text("x", encoding="utf-8")
    assert dispatch.record_stop("s", {"a": 1}, ledger=blocker / "chains.jsonl") is False
    assert "stop row" in capsys.readouterr().err


def _guard_row(ts, refused_by=None, ms=40.0):
    return {
        "chain": "pre-bash",
        "refused_by": refused_by,
        "rc": 2 if refused_by else 0,
        "ms": ms,
        "slow": [],
        "crashed": [],
        "session": "s1",
        "ts": ts,
    }


def _stop_row(ts, checks, blocked=False):
    return {
        "chain": "stop",
        "refused_by": None,
        "lead_key": "worktree-unlanded" if blocked else None,
        "rc": 2 if blocked else 0,
        "ms": sum(checks.values()),
        "checks": checks,
        "slow": [],
        "crashed": [],
        "timed_out": [],
        "session": "s1",
        "ts": ts,
    }


ROWS = [
    _guard_row("2026-12-09T10:00:00Z", "block_loud"),
    _guard_row("2026-12-09T10:01:00Z"),
    _stop_row("2026-12-09T10:02:00Z", {"open-items": 100, "worktree": 900}, blocked=True),
    _stop_row("2026-12-09T10:03:00Z", {"open-items": 300, "worktree": 100}),
]


def test_the_report_folds_stop_rows_into_their_own_section_per_check():
    assert H.STOP_CHAIN == dispatch.STOP_CHAIN
    lines = H.stop_chain_section(ROWS)
    text = "\n".join(lines)
    assert "2 stop run(s)" in text
    assert "1 blocked" in text
    worktree = next(ln for ln in lines if "worktree" in ln)
    assert "total      1.0 s" in worktree
    # Costliest check first.
    assert lines.index(worktree) < lines.index(next(ln for ln in lines if "open-items" in ln))


def test_control_stop_rows_stay_out_of_the_guard_questions_and_the_snapshot(tmp_path):
    assert H.chain_latency(H.guard_rows(ROWS)).keys() == {"pre-bash"}
    gdir = tmp_path.joinpath(*H.GUARDS_REL)
    gdir.mkdir(parents=True)
    (gdir / "block_loud.py").write_text('CHAIN = "pre-bash"\n', encoding="utf-8")
    doc = H.snapshot(ROWS, H.inventory(tmp_path), now=NOW)
    assert set(doc["chains"]) == {"pre-bash"}
    assert doc["window"]["rows"] == 2
    assert doc["guards"]["block_loud"]["fires"] == 1


def test_control_no_stop_row_says_so_never_zero():
    text = "\n".join(H.stop_chain_section(ROWS[:2]))
    assert H.NO_STOP_CHAIN_ROWS in text
