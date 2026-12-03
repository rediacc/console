"""The judge's view of finished work and its release-age rule (agent/plans/PLAN-stop-hook-effort.md box E5).

The judge is driven through `wl_judge.run_judge` with a canned `claude` on PATH that records the prompt it was handed and answers a planted verdict, so every case reads both what the judge was told and what the hook did with its answer.
"""

from __future__ import annotations

import datetime
import json
import pathlib
import stat
import sys
import types

import pytest

from rediacc_hooks.tests import wlfix

J = wlfix.import_wl("wl_judge")
REPO = pathlib.Path(__file__).resolve().parents[3]
NOW = datetime.datetime(2026, 10, 14, 12, 0, tzinfo=datetime.UTC)


def stamp(hours_ago: float) -> str:
    return (NOW - datetime.timedelta(hours=hours_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")


def rec(rid, state, owner, upd, text="", note=""):
    return {
        "id": rid,
        "state": state,
        "owner": owner,
        "text": text,
        "basetext": text,
        "lastnote": note,
        "upd": upd,
    }


@pytest.fixture
def judge(tmp_path, monkeypatch):
    """A canned judge: `answer(verdict, next_action)` plants the reply; `prompt()` reads what it was asked."""
    bindir = tmp_path / "bin"
    bindir.mkdir()
    seen = tmp_path / "prompt.txt"
    reply = tmp_path / "reply.json"
    script = bindir / "claude"
    script.write_text("#!/bin/bash\ncat > %s\ncat %s\n" % (seen, reply), encoding="utf-8")
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv(
        "PATH", "%s:%s:/usr/bin:/bin" % (bindir, pathlib.Path(sys.executable).parent)
    )
    monkeypatch.setenv("TMPDIR", str(tmp_path))

    def answer(verdict, next_action):
        reply.write_text(
            json.dumps(
                {
                    "is_error": False,
                    "structured_output": {
                        "verdict": verdict,
                        "reason": "planted",
                        "next_action": next_action,
                    },
                }
            ),
            encoding="utf-8",
        )

    return types.SimpleNamespace(answer=answer, prompt=lambda: seen.read_text(encoding="utf-8"))


def ask(closed=None):
    return J.run_judge(
        ["[ ] (deadbeef) an unrelated open item"],
        0,
        "Fixed the flaky gate earlier; it said `fix the flaky gate` in the plan.",
        0,
        "none declared",
        with_riders=False,
        closed=closed,
    )


CLOSED = [("abc12345", "(deadbeef) fix the flaky gate", "commit:1234567 the gate exits 0")]


def test_closed_items_reads_state_owner_and_age():
    fold = types.SimpleNamespace(
        items=[
            rec("abc12345", "x", "deadbeef", stamp(1), "fix the gate", "commit:1234567 rc 0"),
            rec("old00000", "x", "deadbeef", stamp(30), "long ago", "done"),
            rec("open0000", " ", "deadbeef", stamp(1), "still open"),
            rec("peer0000", "x", "cafe1234", stamp(1), "a peer's"),
        ]
    )
    got = J.closed_items(fold, lambda o: o == "deadbeef", now=NOW)
    assert got == [("abc12345", "fix the gate", "commit:1234567 rc 0")]


def test_a_ticked_items_stale_add_text_is_not_re_raised(judge):
    """The message still talks about the work; the judge says continue and names the closed item. The prompt carries the item as DONE with its evidence, and the verdict is read as stop."""
    judge.answer("continue", "Fix the flaky gate (#abc12345) before stopping.")
    verdict, err = ask(CLOSED)
    assert err is None, err
    prompt = judge.prompt()
    assert "ALREADY DONE" in prompt
    assert "#abc12345 (deadbeef) fix the flaky gate" in prompt
    assert "closed with: commit:1234567 the gate exits 0" in prompt
    assert verdict["verdict"] == "stop", verdict
    assert "names closed item(s) #abc12345" in verdict["reason"]
    assert verdict["next_action"] == ""


def test_control_without_the_closed_rows_the_order_stands(judge):
    judge.answer("continue", "Fix the flaky gate (#abc12345) before stopping.")
    verdict, err = ask(None)
    assert err is None, err
    assert "ALREADY DONE" not in judge.prompt()
    assert verdict["verdict"] == "continue"


def test_control_an_order_naming_an_open_item_too_stands(judge):
    judge.answer("continue", "Finish #abc12345 and then #def67890.")
    verdict, _err = ask(CLOSED)
    assert verdict["verdict"] == "continue"


def test_a_pin_order_inside_the_release_age_soak_is_stripped(judge):
    judge.answer("continue", "apply the 8.7.0 pin now")
    verdict, err = ask(None)
    assert err is None, err
    assert verdict["verdict"] == "continue"  # the verdict is the judge's; only the order goes
    assert "release-age window" in verdict["next_action"]
    assert "1440 minutes" in verdict["next_action"]
    assert "'apply the 8.7.0 pin now'" in verdict["next_action"]


@pytest.mark.parametrize(
    "order",
    [
        "apply the 8.7.0 pin now",
        "bump vitest to 5.0.4 today",
        "Upgrade typescript-eslint to v8.71.2.",
        "pin zod 4.6.7 in package.json",
        "the 26.4.4 upgrade can land now",
    ],
)
def test_the_release_age_rule_matches_pin_orders(order):
    out = J.sanitize_next_action({"verdict": "continue", "next_action": order})
    assert out["next_action"].startswith("[rejected by the stop gate"), out


@pytest.mark.parametrize(
    "order",
    [
        "update the PR #600 body",
        "rerun the hook suite and read rc",
        "tick E3 with the commit sha",
        "apply the review fix to wl_judge.py",
    ],
)
def test_control_ordinary_orders_pass_the_release_age_rule(order):
    out = J.sanitize_next_action({"verdict": "continue", "next_action": order})
    assert out["next_action"] == order


def test_the_window_is_read_from_the_config():
    assert (
        J.release_age_minutes()
        == json.loads((REPO / J.RELEASE_AGE_REL).read_text(encoding="utf-8"))[
            "minimum_release_age_minutes"
        ]
    )


# ---- the judge call's own facts (agent/plans/PLAN-stop-hook-retro-20261202.md R20261202.9) ----


def _envelope(verdict="stop", **extra):
    out = {"verdict": verdict, "reason": "planted", "next_action": ""} if verdict else None
    return json.dumps({"is_error": False, "subtype": "success", "structured_output": out, **extra})


@pytest.fixture
def scripted(tmp_path, monkeypatch):
    """A judge whose every attempt is scripted: `plan(*attempts)` takes (stdout, seconds, timed_out) triples, each attempt advancing a fake clock by its seconds."""
    clock = [1000.0]
    queue: list = []
    exe = tmp_path / "claude"
    exe.write_text("#!/bin/sh\n", encoding="utf-8")
    monkeypatch.setattr(J, "resolve_claude", lambda: str(exe))
    monkeypatch.setattr(J, "_clock", lambda: clock[0])
    monkeypatch.setenv("TMPDIR", str(tmp_path))

    def run(*_a, **_k):
        stdout, seconds, timed_out = queue.pop(0)
        clock[0] += seconds
        return types.SimpleNamespace(
            returncode=124 if timed_out else 0, stdout=stdout, stderr="", timed_out=timed_out
        )

    monkeypatch.setattr(J.wl_proc, "run", run)
    return types.SimpleNamespace(plan=lambda *a: queue.extend(a), left=queue)


def test_one_attempt_fills_the_call_facts(scripted):
    scripted.plan((_envelope(duration_api_ms=41000, num_turns=3, total_cost_usd=0.01), 44.0, False))
    verdict, err = ask()
    assert err is None
    assert verdict["verdict"] == "stop"
    call = J.last_call()
    assert call["attempts"] == 1
    assert call["wall_ms"] == [44000]
    assert (call["duration_api_ms"], call["num_turns"]) == (41000, 3)
    assert call["prompt_chars"] > 0
    assert call["riders"] == []
    # The copy is a copy: a reader cannot change the next stop's facts.
    call["attempts"] = 99
    assert J.last_call()["attempts"] == 1


def test_the_no_output_retry_records_two_attempts(scripted):
    first = _envelope(
        None, duration_api_ms=30000, num_turns=2, total_cost_usd=0.01, stop_reason="end_turn"
    )
    second = _envelope(duration_api_ms=20000, num_turns=2, total_cost_usd=0.01)
    scripted.plan((first, 31.0, False), (second, 21.0, False))
    verdict, err = ask()
    assert err is None, err
    assert verdict["verdict"] == "stop"
    call = J.last_call()
    assert call["attempts"] == 2
    assert call["wall_ms"] == [31000, 21000]
    assert (call["duration_api_ms"], call["num_turns"]) == (50000, 4)


def test_a_timeout_records_the_attempt_at_the_budget_and_no_api_time(scripted):
    scripted.plan(("", float(J.JUDGE_TIMEOUT_S), True))
    verdict, err = ask()
    assert verdict is None
    assert "timed out" in err
    call = J.last_call()
    assert call["attempts"] == 1
    assert call["wall_ms"] == [J.JUDGE_TIMEOUT_S * 1000]
    assert call["duration_api_ms"] is None
    assert call["num_turns"] is None


def test_control_the_facts_leave_the_verdict_unchanged(scripted):
    """The same envelope with and without the API numbers gives the same verdict: the facts are measured, never judged."""
    scripted.plan((_envelope("continue"), 1.0, False))
    plain, _err = ask()
    scripted.plan((_envelope("continue", duration_api_ms=9, num_turns=1), 1.0, False))
    measured, _err = ask()
    assert plain == measured
    assert "call" not in measured


def _rows(path):
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines()]


def test_blocklog_and_the_stop_timing_row_carry_the_call(tmp_path, monkeypatch):
    ck = wlfix.import_wl("wl_checks")
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path))
    worklist = tmp_path / "worklist.md"
    call = {"attempts": 1, "wall_ms": [5], "duration_api_ms": 4, "num_turns": 1}
    ck.stoptime_begin(worklist, "deadbeef")
    ck._STOPTIME["judge_call"] = call
    ck.blocklog(worklist, "deadbeef", "judge", judge=ck.judge_flags({"verdict": "continue"}))
    ck.stoptime_flush()
    blocks = _rows(tmp_path / "worklist.blocklog-deadbeef.jsonl")
    times = _rows(tmp_path / "worklist.stoptime-deadbeef.jsonl")
    assert blocks[0]["judge"]["call"] == call
    assert times[0]["judge"] == call
    assert (times[0]["blocked"], times[0]["lead_key"]) == (True, "judge")
    # CONTROL: a stop with no judge call carries none.
    ck.stoptime_begin(worklist, "deadbeef")
    ck.stoptime_flush()
    times = _rows(tmp_path / "worklist.stoptime-deadbeef.jsonl")
    assert "judge" not in times[1]
    assert times[1]["blocked"] is False
