"""Tests for the executor cost drills (agent/plans/PLAN-sma-executor-cost.md, EC4, EC6, EC8): pure functions over recorded tail lines and recorded runs. No network, no wrangler, no hostinger."""

from __future__ import annotations

import json
import typing

from rediacc_ci.ops import executor_idle_drill as idle

if typing.TYPE_CHECKING:
    import pathlib


def tail_line(at_s: float, message: str) -> str:
    """One `wrangler tail --format json` line."""
    return json.dumps({"eventTimestamp": int(at_s * 1000), "logs": [{"message": [message]}]})


GOOD_RUN = {
    "chat_stop_s": 46.0,
    "command_stop_s": 121.0,
    "approval": {"waited_s": 180, "answer_code": "OK"},
    "wakes_s": [3.0 + i * 0.1 for i in range(20)],
}


def test_idle_stop_delay_read_from_recorded_tail_lines() -> None:
    lines = [
        "not json",
        tail_line(100.0, "proxy: org executor egress unreachable 1/3 at p1"),
        tail_line(146.5, "proxy: org executor stop reason=idle rssPeakMib=310"),
    ]
    events = idle.parse_tail(lines)
    assert idle.delay_to_stop(events, 100.0) == 46.5
    assert idle.stop_events(events)[0]["fields"]["rssPeakMib"] == "310"
    assert idle.delay_to_stop(events, 200.0) is None


def test_idle_wake_median_and_p90() -> None:
    stats = idle.wake_stats([float(n) for n in range(1, 21)])
    assert stats == {"count": 20, "median_s": 10.5, "p90_s": 18.0}


def test_idle_good_run_passes() -> None:
    assert idle.evaluate(GOOD_RUN)["verdict"] == "pass"


def test_idle_approval_unknown_fails_the_drill() -> None:
    run = {**GOOD_RUN, "approval": {"waited_s": 180, "answer_code": "AI_APPROVAL_UNKNOWN"}}
    result = idle.evaluate(run)
    assert result["verdict"] == "fail"
    assert any("AI_APPROVAL_UNKNOWN" in f for f in result["failures"])


def test_idle_missing_stop_line_and_short_wakes_fail() -> None:
    run = {**GOOD_RUN, "chat_stop_s": None, "wakes_s": [3.0, None]}
    failures = idle.evaluate(run)["failures"]
    assert "no stop line after the chat turn" in failures
    assert "1 of 20 wakes measured" in failures


def test_idle_cli_recorded_json_exit_codes(tmp_path: pathlib.Path, capsys) -> None:
    good = tmp_path / "good.json"
    good.write_text(json.dumps(GOOD_RUN))
    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps({**GOOD_RUN, "approval": {"answer_code": "AI_APPROVAL_UNKNOWN"}}))
    assert idle.main(["--recorded", str(good), "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["verdict"] == "pass"
    assert idle.main(["--recorded", str(bad), "--json"]) == 1
    assert idle.main([]) == 2
