"""Tests for the executor cost drills (agent/plans/PLAN-sma-executor-cost.md, EC4, EC6, EC8): pure functions over recorded tail lines and recorded runs. No network, no wrangler, no hostinger."""

from __future__ import annotations

import argparse
import json
import typing

import pytest

from rediacc_ci.ops import executor_idle_drill as idle
from rediacc_ci.ops import executor_memory_drill as memory
from rediacc_ci.ops import executor_sleep_spike as spike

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


def test_memory_peaks_read_from_stop_lines() -> None:
    events = idle.parse_tail(
        [
            tail_line(10.0, "proxy: org executor stop reason=idle rssPeakMib=412"),
            tail_line(20.0, "proxy: org executor stop reason=idle"),
            tail_line(30.0, "proxy: org executor stop reason=idle rssPeakMib=388"),
            tail_line(31.0, "proxy: something else rssPeakMib=999"),
        ]
    )
    assert memory.peaks_from_events(events) == [412, 388]


def test_memory_run_with_no_stop_line_fails() -> None:
    result = memory.evaluate({1: [310], 2: [], 6: [540]})
    assert result["verdict"] == "fail"
    assert result["failures"] == ["no stop line with rssPeakMib for N=2"]
    assert result["results"]["6"]["peak_mib"] == 540


def test_memory_all_n_with_peaks_pass_and_take_the_max() -> None:
    result = memory.evaluate({1: [300, 310], 2: [420]})
    assert result["verdict"] == "pass"
    assert result["results"]["1"] == {"n": 1, "stop_lines": 2, "peak_mib": 310}


LISTING = json.dumps(
    [
        {"name": "mail"},
        {"name": "mail:memdrill-20261206T100000-n2"},
        {"name": "other:memdrill-20261206T100000-n1"},
        {"name": "mail:keep"},
    ]
)


def test_memory_leftover_fork_is_listed_and_removed_by_the_next_run() -> None:
    assert memory.leftover_forks(LISTING, "mail") == ["mail:memdrill-20261206T100000-n2"]
    removed: list[str] = []

    def remove(ref: str) -> bool:
        removed.append(ref)
        return True

    report = memory.cleanup_leftovers(lambda: LISTING, remove, "mail")
    assert report == {"removed": ["mail:memdrill-20261206T100000-n2"], "failed": []}
    assert removed == ["mail:memdrill-20261206T100000-n2"]


def test_memory_failed_removal_fails_the_drill() -> None:
    report = memory.cleanup_leftovers(lambda: LISTING, lambda _ref: False, "mail")
    assert memory.evaluate({1: [300]}, report)["verdict"] == "fail"


def test_memory_body_placeholders_filled_in_nested_strings() -> None:
    body = {"id": "{conversationId}", "messages": [{"text": "sync {fork}"}], "n": 3}
    assert memory.fill(body, {"conversationId": "c1", "fork": "mail:t"}) == {
        "id": "c1",
        "messages": [{"text": "sync mail:t"}],
        "n": 3,
    }


def test_memory_cli_recorded_and_refusals(tmp_path: pathlib.Path, capsys) -> None:
    runs = tmp_path / "runs.json"
    runs.write_text(json.dumps({"1": [300], "2": [450]}))
    assert memory.main(["--recorded", str(runs), "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["results"]["2"]["peak_mib"] == 450
    runs.write_text(json.dumps({"1": [300], "2": []}))
    assert memory.main(["--recorded", str(runs)]) == 1
    assert memory.main(["--conversations", "x"]) == 2
    assert memory.main([]) == 2


def spike_inputs(wake_s: float, waits: int = 40) -> dict:
    """Recorded inputs: a 94% HEAVY wait share, 40 waits per 1000 awake seconds, wakes of `wake_s`."""
    tier = {"wait_s": 940, "awake_s": 1000, "waits": waits}
    return {
        "wakes_s": [wake_s] * 20,
        "turns": [{"state_bytes": 48000, "serialise_ms": 4.0}] * 5,
        "tiers": {"premium": tier, "light": {**tier, "wait_s": 800}, "heavy": tier},
    }


def test_spike_30s_wake_costs_more_than_the_wait_saves_and_fails() -> None:
    result = spike.evaluate(spike_inputs(30.0))
    assert result["tiers"]["heavy"]["wait_share"] == 0.94
    assert result["tiers"]["heavy"]["median"]["net_s_per_hour"] < 0
    assert result["verdict"] == "fail"


def test_spike_3s_wake_leaves_a_large_saving_and_passes() -> None:
    result = spike.evaluate(spike_inputs(3.0))
    assert result["verdict"] == "pass"
    assert 0.8 < result["heavy_net_saving"] < 0.9
    assert result["state"]["state_bytes_median"] == 48000


def test_spike_verdict_sits_on_the_40_percent_bar() -> None:
    # Wake cost 0.94 - 0.40 = 0.54 of the hour at 144 waits an hour: 13.5 s each is just over the bar.
    assert spike.evaluate(spike_inputs(13.0))["verdict"] == "pass"
    assert spike.evaluate(spike_inputs(14.0))["verdict"] == "fail"


def test_spike_cli_exit_codes(tmp_path: pathlib.Path, capsys) -> None:
    good = tmp_path / "good.json"
    good.write_text(json.dumps(spike_inputs(3.0)))
    bad = tmp_path / "bad.json"
    bad.write_text(json.dumps(spike_inputs(30.0)))
    broken = tmp_path / "broken.json"
    broken.write_text(json.dumps({"wakes_s": []}))
    assert spike.main(["--recorded", str(good)]) == 0
    assert "verdict   pass" in capsys.readouterr().out
    assert spike.main(["--recorded", str(bad), "--json"]) == 1
    assert json.loads(capsys.readouterr().out)["verdict"] == "fail"
    assert spike.main(["--recorded", str(broken)]) == 2


def test_idle_approval_error_status_with_a_non_json_body_is_not_ok() -> None:
    """An approval POST that fails with a non-JSON body parses to {}; its status still names the failure (review 04ec6e28.1)."""
    assert idle.approval_code(502, {}) == "HTTP_502"
    run = {**GOOD_RUN, "approval": {"waited_s": 180, "answer_code": idle.approval_code(502, {})}}
    assert idle.evaluate(run)["verdict"] == "fail"


def test_idle_approval_code_reads_the_body_code_first() -> None:
    assert (
        idle.approval_code(409, {"error": {"code": "AI_APPROVAL_UNKNOWN"}}) == "AI_APPROVAL_UNKNOWN"
    )
    assert idle.approval_code(200, {"code": "AI_APPROVAL_UNKNOWN"}) == "AI_APPROVAL_UNKNOWN"


def test_control_idle_approval_code_ok_on_success() -> None:
    assert idle.approval_code(200, {}) == "OK"


def test_idle_live_run_refuses_without_a_token(monkeypatch, tmp_path: pathlib.Path) -> None:

    monkeypatch.delenv(idle.BEARER_ENV, raising=False)
    args = argparse.Namespace(
        chat_body=tmp_path / "c.json",
        command_body=tmp_path / "d.json",
        approval_body=tmp_path / "a.json",
    )
    with pytest.raises(idle.RefusedError, match=idle.BEARER_ENV):
        idle.live_run(args)


def test_idle_approval_error_with_another_body_code_fails() -> None:
    """A failed approval whose body names a code other than AI_APPROVAL_UNKNOWN is not a pass (review 3c3e5d79.1)."""
    code = idle.approval_code(403, {"error": {"code": "AI_FORBIDDEN"}})
    run = {**GOOD_RUN, "approval": {"waited_s": 180, "answer_code": code}}
    assert idle.evaluate(run)["verdict"] == "fail"
