"""ci_run_presence (agent/plans/PLAN-preprod-simulation.md M2): a 31-minute-old head with no run is red, a 29-minute-old one green, a head with a cancelled run green, an API failure unknown."""

from __future__ import annotations

import datetime
import json
from dataclasses import dataclass

from rediacc_ci.ops import ci_run_presence

NOW = datetime.datetime(2026, 12, 3, 12, 0, tzinfo=datetime.UTC)
SHA = "0123456789abcdef0123456789abcdef01234567"


@dataclass
class Reply:
    ok: bool
    stdout: str = ""
    stderr: str = ""


def committed(minutes_ago: int) -> str:
    return (NOW - datetime.timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")


def fake(
    minutes_ago: int, runs: list[dict] | None, *, list_fails: bool = False, run_fails: bool = False
):
    def gh(args: list[str]) -> Reply:
        if args[:2] == ["pr", "list"]:
            if list_fails:
                return Reply(False, stderr="HTTP 502")
            return Reply(True, json.dumps([{"number": 7, "headRefOid": SHA}]))
        if args[0] == "api":
            when = {"commit": {"committer": {"date": committed(minutes_ago)}}}
            return Reply(True, json.dumps(when))
        if run_fails:
            return Reply(False, stderr="HTTP 502")
        assert args[args.index("--commit") + 1] == SHA
        return Reply(True, json.dumps(runs or []))

    return gh


def test_a_31_minute_old_head_with_no_run_is_red() -> None:
    verdict, lines = ci_run_presence.check(fake(31, []), now=NOW)
    assert verdict == ci_run_presence.RED
    assert "PR 7 head 01234567" in lines[0]


def test_a_29_minute_old_head_with_no_run_is_green() -> None:
    assert ci_run_presence.check(fake(29, []), now=NOW)[0] == ci_run_presence.GREEN


def test_a_cancelled_run_still_counts_as_a_run() -> None:
    runs = [{"name": "Console CI", "conclusion": "cancelled"}]
    assert ci_run_presence.check(fake(90, runs), now=NOW)[0] == ci_run_presence.GREEN


def test_a_run_of_another_workflow_is_not_console_ci() -> None:
    runs = [{"name": "Claude Review"}]
    assert ci_run_presence.check(fake(90, runs), now=NOW)[0] == ci_run_presence.RED


def test_an_api_failure_is_unknown_never_green() -> None:
    assert (
        ci_run_presence.check(fake(90, [], list_fails=True), now=NOW)[0] == ci_run_presence.UNKNOWN
    )
    assert (
        ci_run_presence.check(fake(90, [], run_fails=True), now=NOW)[0] == ci_run_presence.UNKNOWN
    )


def test_an_unreadable_commit_time_is_unknown() -> None:
    def gh(_args: list[str]) -> Reply:
        if _args[0] == "api":
            return Reply(True, json.dumps({"commit": {"committer": {"date": "yesterday"}}}))
        return Reply(True, json.dumps([{"number": 7, "headRefOid": SHA}]))

    assert ci_run_presence.check(gh, now=NOW)[0] == ci_run_presence.UNKNOWN


def test_the_exit_codes_follow_the_verdict(capsys) -> None:
    assert ci_run_presence.main([], gh=fake(31, []), now=lambda: NOW) == 1
    assert "RED" in capsys.readouterr().out
    assert ci_run_presence.main([], gh=fake(10, []), now=lambda: NOW) == 0
    assert ci_run_presence.main([], gh=fake(31, [], list_fails=True), now=lambda: NOW) == 2
    assert "UNKNOWN" in capsys.readouterr().err
    assert ci_run_presence.main(["--minutes", "0"], gh=fake(31, [])) == 2
