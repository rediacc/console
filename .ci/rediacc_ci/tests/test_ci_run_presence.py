"""ci_run_presence (agent/plans/PLAN-preprod-simulation.md M2): a 31-minute-old head with no run is red, a 29-minute-old one green, a head with a cancelled run green, an API failure unknown. The Stop hook's half (wl_cipresence, effort key `ci-presence`) blocks the one session that claims a red and gives every other an advisory."""

from __future__ import annotations

import datetime
import importlib
import json
from dataclasses import dataclass
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.ops import ci_run_presence

if TYPE_CHECKING:
    import pathlib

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


def test_a_future_commit_time_is_unknown_never_green() -> None:
    verdict, lines = ci_run_presence.check(fake(-60, []), now=NOW)
    assert verdict == ci_run_presence.UNKNOWN
    assert "future" in lines[0]


def test_a_commit_time_without_a_timezone_is_unknown() -> None:
    def gh(args: list[str]) -> Reply:
        if args[:2] == ["pr", "list"]:
            return Reply(True, json.dumps([{"number": 7, "headRefOid": SHA}]))
        return Reply(True, json.dumps({"commit": {"committer": {"date": "2026-12-03T10:00:00"}}}))

    verdict, lines = ci_run_presence.check(gh, now=NOW)
    assert verdict == ci_run_presence.UNKNOWN
    assert "timezone" in lines[0]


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


# ---- the Stop hook's half: effort key `ci-presence` (wl_cipresence), read from the ops-health cache the refresher writes.

STOP_DIR = paths.hooks_stop_dir()


def hook(name: str):
    paths.on_sys_path(STOP_DIR)
    return importlib.import_module(name)


RED_DETAIL = (
    "ci_run_presence: RED\n  PR 607 head edabe10a has no Console CI run 30 minutes after its push"
)


def plant(root: pathlib.Path, state: str | None, detail: str = RED_DETAIL) -> None:
    checks: dict = {"dmarc": {"state": "red", "rc": 1, "detail": "dmarc: 1 failing", "at": "x"}}
    if state is not None:
        rc = {"green": 0, "red": 1, "unknown": 2}[state]
        checks["ci-presence"] = {
            "state": state,
            "rc": rc,
            "detail": detail,
            "at": "2026-12-03T14:46:36Z",
            "ttl_s": 900,
        }
    cache = root / ".ci" / "cache" / "ops-health"
    cache.mkdir(parents=True, exist_ok=True)
    (cache / "state.json").write_text(
        json.dumps({"checks": checks, "updated_at": "2026-12-03T14:46:36Z"}), encoding="utf-8"
    )


def test_a_red_presence_blocks_the_session_that_claims_it(tmp_path) -> None:
    wl_cipresence = hook("wl_cipresence")

    plant(tmp_path, "red")
    wl = tmp_path / "worklist.md"
    out = wl_cipresence.assess(tmp_path, wl, [], "aaaaaaaa-1111")
    assert "PR 607 head edabe10a" in out["block"]
    assert "ci_run_presence" in out["block"]
    assert out["peer"] == ""
    # A second session reading the same red gets the advisory, never a second block.
    peer = wl_cipresence.assess(tmp_path, wl, [], "bbbbbbbb-2222")
    assert peer["block"] == ""
    assert "aaaaaaaa" in peer["peer"]


def test_a_green_unknown_or_absent_presence_never_blocks(tmp_path) -> None:
    wl_cipresence = hook("wl_cipresence")

    wl = tmp_path / "worklist.md"
    for state in ("green", "unknown", None):
        plant(tmp_path, state, detail="ci_run_presence: %s" % state)
        assert wl_cipresence.assess(tmp_path, wl, [], "aaaaaaaa-1111") == {"block": "", "peer": ""}
    # A cache that does not parse, and no cache at all: never a block (ops-health-unreadable owns those).
    (tmp_path / ".ci" / "cache" / "ops-health" / "state.json").write_text("{", encoding="utf-8")
    assert wl_cipresence.assess(tmp_path, wl, [], "aaaaaaaa-1111")["block"] == ""
    assert wl_cipresence.assess(tmp_path / "none", wl, [], "aaaaaaaa-1111")["block"] == ""


def test_an_item_tracking_the_red_hands_it_to_its_owner(tmp_path) -> None:
    wl_cipresence = hook("wl_cipresence")

    plant(tmp_path, "red")
    wl = tmp_path / "worklist.md"
    tracked = [{"state": " ", "text": "(cccccccc) ci-presence: PR 607", "owner": "cccccccc"}]
    mine = wl_cipresence.assess(tmp_path, wl, tracked, "cccccccc-3333")
    assert mine == {"block": "", "peer": ""}, "the open item already holds its owner"
    theirs = wl_cipresence.assess(tmp_path, wl, tracked, "dddddddd-4444")
    assert theirs["block"] == ""
    assert "cccccccc" in theirs["peer"]
    # CONTROL: an item that merely mentions the key tracks nothing, so the claim blocks.
    loose = [{"state": " ", "text": "look at ci-presence later", "owner": "cccccccc"}]
    assert "PR 607" in wl_cipresence.assess(tmp_path, wl, loose, "eeeeeeee-5555")["block"]


def test_ops_health_red_leaves_ci_presence_to_its_own_key(tmp_path) -> None:
    wl_opshealth = hook("wl_opshealth")

    plant(tmp_path, "red")
    doc, _err = wl_opshealth.read_state(tmp_path)
    assert [s for s, _t in wl_opshealth.red_rows(doc)] == ["dmarc"]


def test_the_hook_wires_ci_presence_and_the_effort_table_lists_it() -> None:
    wl_effort = hook("wl_effort")
    wl_standdown = hook("wl_standdown")

    blocking, advisory = wl_effort.produced_keys(STOP_DIR)
    assert "ci-presence" in blocking
    table, _err = wl_effort.load()
    assert table["checks"]["ci-presence"]["block"] in wl_effort.LEVELS
    assert wl_effort.table_problems(table, blocking, advisory) == []
    # CONTROL: the same table without the row fails the effort-table rule, so the assertion above can fail.
    trimmed = json.loads(json.dumps(table))
    del trimmed["checks"]["ci-presence"]
    assert any("ci-presence" in p for p in wl_effort.table_problems(trimmed, blocking, advisory))
    # Neither loop profile parks it: a PR head with no CI run is the PR's own protection.
    assert "ci-presence" in wl_standdown._PR_GUARD
