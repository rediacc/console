"""Tests for the `mcp-inspector` and `mcp-load` live-proof checks: their registry entries (resolve, refuse an unregistered id, re-execute under the proxy profile) and rediacc_ci.ops.live_proof_checks_mcp against a fake of the bench (grants, the MCP Worker, the Inspector CLI): no network and no node.

Each expectation of the two verbs has a control in which the fake breaks that one behaviour and the verb must fail, and a control in which a look-alike that must NOT fail stays green (a poll answered with the container's own error code), so a proof that cannot fail, or that fails everything, is caught here before a bench run.
"""

from __future__ import annotations

import dataclasses
import http.client
import io
import json
import os
import pathlib
import re
import signal
import threading
import typing
import urllib.error
from typing import Any, cast

import pytest

from rediacc_ci.deploy import deploy_proxy
from rediacc_ci.ops import agent_grant_proof as agp
from rediacc_ci.ops import live_proof as LP
from rediacc_ci.ops import live_proof_checks_mcp as M
from rediacc_ci.proof import live_tier as LT
from rediacc_ci.proof import surfaces as S
from rediacc_ci.well_known import BENCH_ORIGIN

SERVER = BENCH_ORIGIN
PLAN = "agent/plans/PLAN-rmcp-remote-worker.md"
CHECKS = ("mcp-inspector", "mcp-load")
SECRET = "c2VjcmV0c2VjcmV0c2VjcmV0"


# ── the registry ─────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("check_id", "verb"), [("mcp-inspector", "inspector"), ("mcp-load", "load")]
)
def test_each_registry_check_runs_its_verb_on_the_bench_config(check_id: str, verb: str) -> None:
    check = LT.registry()[check_id]
    assert check.targets == ("bench",)
    assert check.deploy == LT.BENCH_PROXY_CACHE
    assert check.surfaces == frozenset({"proxy"})
    (run,) = LT.expand(check, "bench")
    assert run.argv == ("python3", "-m", M.SELF, verb, "--config", "eu-bench")
    assert M.parse_args(run.argv[3:]) == (verb, "eu")
    (us,) = LT.expand(check, "bench", region="us")
    assert M.parse_args(us.argv[3:]) == (verb, "us")
    assert check.what.startswith("rediacc_ci.ops.live_proof_checks_mcp ")


def test_a_step_outlives_the_waits_it_contains() -> None:
    inspector = LT.registry()["mcp-inspector"].steps[0]
    assert inspector.timeout_s > len(M.legs()) * M.INSPECTOR_TIMEOUT_S // 2
    load = LT.registry()["mcp-load"].steps[0]
    # the idle wait, the polling and a mint of up to a minute each
    waits = M.IDLE_WAIT_S + M.POLL_ROUNDS * M.POLL_INTERVAL_S + M.GRANTS * 60
    assert load.timeout_s > waits


@pytest.mark.parametrize("check_id", CHECKS)
def test_a_request_for_each_check_resolves_and_an_unregistered_id_still_refuses(
    check_id: str,
) -> None:
    checks = LT.registry()
    request = LP.Request(PLAN, "7c1e3a90", "bench", check_id, region="eu")
    assert LP._validate_request(request, checks).id == check_id
    refused = dataclasses.replace(request, check="mcp-conformance")
    with pytest.raises(
        LP.RequestError, match=re.escape("'mcp-conformance' is not in tiers.live.checks")
    ) as c:
        LP._validate_request(refused, checks)
    assert "mcp-inspector" in str(c.value), "the refusal lists the registered ids"
    assert "mcp-load" in str(c.value)


def test_the_accept_lines_the_four_boxes_carry_name_registered_checks() -> None:
    """The exact sub-lines the lead gives LB-eu, LB-cascade, LB-inspector and LB-load resolve to registry checks."""
    lines = [
        "- [ ] LB-eu [live] On the eu bench: rehydrate.",
        "  Accept: live-proof bench agent-grant-rehydrate",
        "- [ ] LB-cascade [live] On the eu bench: cascade.",
        "  Accept: live-proof bench agent-grant-cascade",
        "- [ ] LB-inspector [live] The Inspector.",
        "  Accept: live-proof bench mcp-inspector",
        "- [ ] LB-load [live] Load.",
        "  Accept: live-proof bench mcp-load",
    ]
    text = "\n".join(lines)
    checks = LT.registry()
    accepted = [LT.accept_of(text, n) for n in (0, 2, 4, 6)]
    assert [(a.target, a.check, a.args) for a in accepted if a] == [
        ("bench", "agent-grant-rehydrate", ()),
        ("bench", "agent-grant-cascade", ()),
        ("bench", "mcp-inspector", ()),
        ("bench", "mcp-load", ()),
    ]
    assert all(a is not None and a.check in checks for a in accepted)
    # a box whose Accept names the recorder command instead carries no live-proof line
    assert (
        LT.accept_of(
            "- [ ] LB-x [live] x. Accept: `python3 -m rediacc_ci.ops.live_proof record`", 0
        )
        is None
    )


@pytest.mark.parametrize("check_id", CHECKS)
def test_a_check_reexecutes_under_the_proxy_bench_profile(check_id: str) -> None:
    check = LT.registry()[check_id]
    assert LP._profile_for(check, {}) == deploy_proxy.BENCH_PROFILE
    assert LP._profile_for(check, {"REDIACC_BWS_PROFILES": deploy_proxy.BENCH_PROFILE}) is None


def test_the_remote_worker_plan_owns_a_surface_both_checks_cover() -> None:
    touched = S.owns_surfaces(
        ["workers/mcp/**", "workers/proxy/src/index.ts", "workers/proxy/src/org-executor.ts"]
    )
    for check_id in CHECKS:
        assert LT.row_surfaces(touched, LT.registry()[check_id], "bench") == ["proxy"]
    # control: a plan that edits only the MCP Worker touches no surface a check covers
    assert S.owns_surfaces(["workers/mcp/**"]) == {}


# ── what the fake bench is made of ───────────────────────────────────────


class FakeAccount:
    def __init__(self) -> None:
        self.server = SERVER
        self.deletes: list[str] = []

    def delete(self, route: str) -> tuple[int, dict]:
        self.deletes.append(route)
        return 200, {"success": True}


class World:
    """The grants a run mints, the sleeps it asks for and the DELETEs that revoke them."""

    def __init__(self) -> None:
        self.account = FakeAccount()
        self.grants: list[agp.Grant] = []
        self.sleeps: list[float] = []

    def child(self, _seat: agp.Seat, _org: str, _store: str, request: dict) -> dict:
        assert request["mode"] == "mint"
        grant_id = "g%02d%s" % (len(self.grants), "0" * 22)
        bearer = "rmcp_%s.%s" % (grant_id, SECRET)
        self.grants.append(agp.Grant(grant_id, bearer, 6))
        return {"grantId": grant_id, "bearer": bearer, "leafCount": 6}

    def bench(self) -> agp.Bench:
        owner = agp.Seat(cast("agp.Portal", self.account), "RC1-OWNER", "owner")
        return agp.Bench(
            "eu",
            "org-0123456789",
            "store-0123456789",
            owner,
            agp.Mcp(SERVER),
            child=self.child,
            sleep=self.sleeps.append,
        )


def tool_result(code: str | None = None, *, is_error: bool = False) -> str:
    content: dict[str, Any] = {} if code is None else {"code": code}
    result: dict[str, Any] = {"content": [], "isError": is_error}
    if content:
        result["structuredContent"] = content
    return json.dumps({"jsonrpc": "2.0", "id": 1, "result": result})


def ok(seconds: float = 0.3) -> M.Sample:
    return M.Sample(200, tool_result(), seconds)


def container_error(seconds: float = 0.3) -> M.Sample:
    """A poll of a job no job holds: the container's own error code."""
    return M.Sample(200, tool_result("JOB_NOT_FOUND", is_error=True), seconds)


class FakeMcp:
    """The MCP Worker as `run_load` calls it, recording every call and the calls in flight per grant."""

    def __init__(
        self,
        answer: Any = None,
    ) -> None:
        self.answer = answer or (
            lambda _g, tool, _a, _n: ok() if tool == M.TOOL else container_error()
        )
        self.calls: list[tuple[str, str, dict]] = []
        self.active: dict[str, int] = {}
        self.most: dict[str, int] = {}
        self.lock = threading.Lock()

    def __call__(self, grant: agp.Grant, tool: str, arguments: Any) -> M.Sample:
        with self.lock:
            self.calls.append((grant.grant_id, tool, dict(arguments)))
            n = len(self.calls)
            self.active[grant.grant_id] = self.active.get(grant.grant_id, 0) + 1
            self.most[grant.grant_id] = max(
                self.most.get(grant.grant_id, 0), self.active[grant.grant_id]
            )
        try:
            return self.answer(grant, tool, arguments, n)
        finally:
            with self.lock:
                self.active[grant.grant_id] -= 1


def run(world: World, fake: FakeMcp, **kw: Any) -> M.Report:
    return M.run_load(world.bench(), fake, clock=lambda: 0.0, **kw)


# ── the load run ─────────────────────────────────────────────────────────


def test_the_box_numbers_are_the_defaults_and_stay_under_the_grant_budget() -> None:
    assert (M.GRANTS, M.POLL_INTERVAL_S) == (30, 5), "30 grants polling every 5 s"
    assert M.IDLE_WAIT_S > 120, "past the two-minute sleepAfter"
    first_minute = 1 + M.WARM_CALLS + 60 // M.POLL_INTERVAL_S
    assert first_minute < M.RATE_BUDGET_PER_MINUTE, "one grant takes every call of the first minute"


def test_the_load_run_mints_idles_calls_cold_warms_and_polls_in_that_order() -> None:
    world, fake = World(), FakeMcp()
    report = run(world, fake)
    assert len(world.grants) == M.GRANTS
    assert world.sleeps == [M.IDLE_WAIT_S, *[M.POLL_INTERVAL_S] * (M.POLL_ROUNDS - 1)]
    first = world.grants[0].grant_id
    cold, *rest = fake.calls
    assert cold == (first, M.TOOL, {})
    assert rest[: M.WARM_CALLS] == [(first, M.TOOL, {})] * M.WARM_CALLS
    polls = rest[M.WARM_CALLS :]
    assert len(polls) == M.GRANTS * M.POLL_ROUNDS
    assert {tool for _, tool, _ in polls} == {M.POLL_TOOL}
    assert all(args == M.POLL_ARGUMENTS for _, _, args in polls)
    per_grant = {g.grant_id: 0 for g in world.grants}
    for grant_id, _, _ in polls:
        per_grant[grant_id] += 1
    assert set(per_grant.values()) == {M.POLL_ROUNDS}, "every grant polls every round"
    assert len(report.polls) == len(polls)
    assert len(report.warm) == M.WARM_CALLS


def test_a_grant_never_has_two_calls_in_flight() -> None:
    fake = FakeMcp()
    run(World(), fake)
    assert max(fake.most.values()) == 1


def test_a_round_sleeps_what_is_left_of_the_interval() -> None:
    world = World()
    ticks = iter(range(10_000))
    M.run_load(world.bench(), FakeMcp(), rounds=3, clock=lambda: float(next(ticks)))
    # the clock moves one per read, a round reads it twice, so 5 - 1 is left to sleep
    assert world.sleeps == [M.IDLE_WAIT_S, M.POLL_INTERVAL_S - 1, M.POLL_INTERVAL_S - 1]


def test_a_clean_run_holds_and_the_container_error_of_a_missing_job_is_an_answer() -> None:
    report = run(World(), FakeMcp())
    assert M.judge_report(report) == []
    answers = [M.judge_answer(s) for _, s in report.polls]
    assert {a.label for a in answers} == {"JOB_NOT_FOUND"}
    assert all(a.ok for a in answers), "control: the look-alike of a failure is not one"


BREAKS = {
    "the cold-start call failed (HTTP 502)": lambda _g, _t, _a, n: (
        M.Sample(502, "bad", 0.3) if n == 1 else ok()
    ),
    "the cold start took 51.0 s, past the 50 s attach window": lambda _g, _t, _a, n: (
        ok(51.0) if n == 1 else ok()
    ),
    "1 of 30 warm calls failed (EXECUTOR_FAILED x 1)": lambda _g, _t, _a, n: (
        M.Sample(200, tool_result("EXECUTOR_FAILED", is_error=True), 0.3) if n == 2 else ok()
    ),
    "the warm p95 is past the 50 s attach window": lambda _g, _t, _a, n: (
        ok(60.0) if 1 < n <= 31 else ok()
    ),
}
POLL_BREAKS = {
    "HTTP 502": M.Sample(502, "bad gateway", 0.3),
    "HTTP 429": M.Sample(429, "slow down", 0.3),
    "SERVER_ERROR": M.Sample(200, tool_result("SERVER_ERROR", is_error=True), 0.3),
    "POLICY_DENIED": M.Sample(200, tool_result("POLICY_DENIED", is_error=True), 0.3),
    "REDIACC_RATE_LIMITED": M.Sample(200, tool_result("REDIACC_RATE_LIMITED", is_error=True), 0.3),
    "REDIACC_GRANT_REVOKED": M.Sample(
        200, tool_result("REDIACC_GRANT_REVOKED", is_error=True), 0.3
    ),
    "JSON-RPC error -32603": M.Sample(
        200, json.dumps({"jsonrpc": "2.0", "id": 1, "error": {"code": -32603}}), 0.3
    ),
    "no answer (TimeoutError)": M.Sample(0, "TimeoutError", 0.3),
    "an unreadable answer": M.Sample(200, "<html>", 0.3),
}


@pytest.mark.parametrize("needle", list(BREAKS))
def test_the_cold_and_warm_calls_each_have_a_control_that_fails_the_run(needle: str) -> None:
    report = run(World(), FakeMcp(BREAKS[needle]))
    assert needle in M.judge_report(report)


@pytest.mark.parametrize("label", list(POLL_BREAKS))
def test_one_unanswered_poll_fails_the_run_and_names_what_it_was(label: str) -> None:
    broken = POLL_BREAKS[label]

    def answer(_g: Any, tool: str, _a: Any, n: int) -> M.Sample:
        if tool == M.TOOL:
            return ok()
        return broken if n == 100 else container_error()

    why = M.judge_report(run(World(), FakeMcp(answer)))
    assert why == ["1 of %d polls failed (%s x 1)" % (M.GRANTS * M.POLL_ROUNDS, label)]


def test_the_read_tool_is_judged_strictly_and_the_poll_is_not() -> None:
    error = M.Sample(200, tool_result("MACHINE_NOT_FOUND", is_error=True), 0.3)
    assert M.judge_answer(error).ok
    assert not M.judge_answer(error, strict=True).ok
    assert M.judge_answer(ok(), strict=True).ok


def test_a_run_with_nothing_to_measure_is_refused_before_a_grant_is_minted() -> None:
    for over in ({"grants": 0}, {"rounds": 0}, {"warm_calls": 0}, {"interval_s": 0}):
        world = World()
        with pytest.raises(agp.ProofError) as caught:
            run(world, FakeMcp(), **over)
        assert caught.value.rc == 2
        assert world.grants == []
    empty = M.Report(30, 180, 5, ok(), [ok()], [])
    assert "no poll ran" in M.judge_report(empty)


def test_percentiles_are_nearest_rank() -> None:
    values = [float(n) for n in range(1, 11)]
    assert (M.percentile(values, 50), M.percentile(values, 95), M.percentile(values, 100)) == (
        5,
        10,
        10,
    )
    assert M.percentile([7.0], 95) == 7.0
    assert M.percentile([9.0, 1.0, 5.0], 50) == 5.0


def test_the_report_carries_the_numbers_and_the_cap_note_in_few_short_lines() -> None:
    report = run(World(), FakeMcp())
    lines = M.report_lines(report)
    text = "\n".join(lines)
    assert "cold start: the first machine_list call after 180 s idle answered in 0.30 s" in text
    assert "30 warm calls, p50 0.30 s, p95 0.30 s" in text
    assert "30 grants every 5 s for 12 rounds, 360 calls, 360 answered, 0 failed" in text
    assert "JOB_NOT_FOUND x 360" in text
    assert "25-container cap is not reached" in text
    assert len(lines) <= 8
    assert all(len(line) <= 300 for line in lines), "the receipt tail clips at 300"
    assert "poll failures" not in text


def test_a_failed_poll_shows_in_the_figures_before_the_verdict() -> None:
    def answer(_g: Any, tool: str, _a: Any, _n: int) -> M.Sample:
        return ok() if tool == M.TOOL else POLL_BREAKS["HTTP 502"]

    lines = M.report_lines(run(World(), FakeMcp(answer)))
    assert any(line.startswith("poll failures: HTTP 502 x 360") for line in lines)


def test_timed_mcp_posts_the_bearer_to_the_grant_url_and_times_the_call(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent: list[Any] = []

    class Resp:
        status = 200

        def __enter__(self) -> typing.Self:
            return self

        def __exit__(self, *_a: object) -> None:
            return None

        def read(self) -> bytes:
            return tool_result().encode()

    def opened(req: Any, timeout: float) -> Resp:
        sent.append((req, timeout))
        return Resp()

    monkeypatch.setattr(M.https, "urlopen", opened)
    ticks = iter([10.0, 10.5])
    grant = agp.Grant("g00" + "0" * 22, "rmcp_g00%s.%s" % ("0" * 22, SECRET))
    sample = M.TimedMcp(SERVER, clock=lambda: next(ticks))(grant, M.POLL_TOOL, M.POLL_ARGUMENTS)
    ((req, timeout),) = sent
    assert req.full_url == agp.mcp_url(SERVER, grant.grant_id)
    assert req.get_header("Authorization") == "Bearer " + grant.bearer
    body = json.loads(req.data)
    assert body["params"] == {"name": M.POLL_TOOL, "arguments": M.POLL_ARGUMENTS}
    assert (sample.status, sample.seconds, timeout) == (200, 0.5, M.HTTP_TIMEOUT_S)


def test_timed_mcp_turns_an_http_error_and_a_dead_socket_into_samples(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    grant = agp.Grant("g00" + "0" * 22, "rmcp_x.%s" % SECRET)

    def refused(*_a: Any, **_k: Any) -> Any:
        raise urllib.error.HTTPError("u", 401, "no", cast("Any", {}), io.BytesIO(b"nope"))

    monkeypatch.setattr(M.https, "urlopen", refused)
    assert M.TimedMcp(SERVER)(grant, M.TOOL, {}).status == 401

    def dead(*_a: Any, **_k: Any) -> Any:
        raise TimeoutError

    monkeypatch.setattr(M.https, "urlopen", dead)
    sample = M.TimedMcp(SERVER)(grant, M.TOOL, {})
    assert (sample.status, sample.body) == (0, "TimeoutError")
    assert not M.judge_answer(sample).ok


def test_a_truncated_body_is_a_failed_sample_not_a_traceback(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Review e04405ec.3: an `http.client` error (IncompleteRead) is not an OSError and used to escape `run_load` with the figures lost."""
    grant = agp.Grant("g00" + "0" * 22, "rmcp_x.%s" % SECRET)

    def truncated(*_a: Any, **_k: Any) -> Any:
        raise http.client.IncompleteRead(b"par")

    monkeypatch.setattr(M.https, "urlopen", truncated)
    sample = M.TimedMcp(SERVER)(grant, M.TOOL, {})
    assert (sample.status, sample.body) == (0, "IncompleteRead")
    assert not M.judge_answer(sample).ok


def test_a_truncated_error_body_is_a_failed_sample_too(monkeypatch: pytest.MonkeyPatch) -> None:
    """Review 802d2666.1: the HTTPError branch reads its own body, outside the first catch."""
    grant = agp.Grant("g00" + "0" * 22, "rmcp_x.%s" % SECRET)

    class Cut(io.BytesIO):
        def read(self, *_a: Any) -> bytes:
            raise http.client.IncompleteRead(b"par")

    def refused(*_a: Any, **_k: Any) -> Any:
        raise urllib.error.HTTPError("u", 500, "boom", cast("Any", {}), Cut(b""))

    monkeypatch.setattr(M.https, "urlopen", refused)
    sample = M.TimedMcp(SERVER)(grant, M.TOOL, {})
    assert (sample.status, sample.body) == (0, "IncompleteRead")


# ── the Inspector ────────────────────────────────────────────────────────

BINARY = pathlib.Path("/repo/.ci/cache/mcp-inspector/node_modules/.bin/mcp-inspector")


def test_the_conformance_run_is_both_eras_listing_and_calling_then_a_refusal() -> None:
    legs = M.legs()
    assert [(leg.era, leg.kind) for leg in legs] == [
        ("legacy", M.LIST),
        ("legacy", M.CALL),
        ("modern", M.LIST),
        ("modern", M.CALL),
        ("legacy", M.REFUSED),
    ]
    assert set(M.ERAS) == {"legacy", "modern"}


def test_the_inspector_argv_is_the_v2_cli_flags_and_names_a_config_file_not_the_bearer(
    tmp_path: pathlib.Path,
) -> None:
    leg = M.legs()[1]
    config = tmp_path / "server.json"
    argv = M.inspector_argv(BINARY, config, leg)
    assert argv == [
        str(BINARY),
        "--cli",
        "--config",
        str(config),
        "--server",
        "proof",
        "--stored-auth-only",
        "--protocol-era",
        "legacy",
        "--format",
        "json",
        "--connect-timeout",
        "60000",
        "--method",
        "tools/call",
        "--tool-name",
        "machine_list",
    ]
    assert "--header" not in argv


def test_the_bearer_is_in_a_private_config_file_and_on_no_command_line(
    tmp_path: pathlib.Path,
) -> None:
    url = agp.mcp_url(SERVER, "g00" + "0" * 22)
    bearer = "rmcp_x.secretsecret"
    path = M.write_inspector_config(tmp_path, url, bearer)
    assert (path.stat().st_mode & 0o777) == 0o600
    server = json.loads(path.read_text())["mcpServers"][M.INSPECTOR_SERVER]
    assert server == {
        "type": "streamable-http",
        "url": url,
        "headers": {"Authorization": "Bearer " + bearer},
    }
    for leg in M.legs():
        assert not any(bearer in arg for arg in M.inspector_argv(BINARY, path, leg))


def test_the_inspector_child_inherits_no_secret_and_keeps_its_state_out_of_home(
    tmp_path: pathlib.Path,
) -> None:
    environ = {
        "PATH": "/usr/bin",
        "HOME": "/home/operator",
        "CF_API_TOKEN": "cf-secret",
        "BENCH_STORE_RECOVERY_CODE": "RC1-X",
        "REDIACC_BWS_PROFILES": "bench-login-eu",
        "NODE_EXTRA_CA_CERTS": "/etc/ca.pem",
    }
    env = M.inspector_env(environ, tmp_path)
    assert env["PATH"] == "/usr/bin"
    assert env["NODE_EXTRA_CA_CERTS"] == "/etc/ca.pem"
    assert env["HOME"] == str(tmp_path)
    assert env["MCP_STORAGE_DIR"].startswith(str(tmp_path))
    assert env["MCP_CLIENT_CONFIG_PATH"].startswith(str(tmp_path))
    assert "CF_API_TOKEN" not in env
    assert "BENCH_STORE_RECOVERY_CODE" not in env
    assert "REDIACC_BWS_PROFILES" not in env


LISTED = json.dumps({"result": {"tools": [{"name": "machine_list"}, {"name": "job_status"}]}})
CALLED = json.dumps({"result": {"content": [], "isError": False}})
REFUSAL = json.dumps({"error": {"code": "auth_required", "message": "Error POSTing: unauthorized"}})


@pytest.mark.parametrize(
    ("judge", "rc", "out", "err", "needle"),
    [
        (M.judge_list, 0, LISTED, "", None),
        (
            M.judge_list,
            4,
            "",
            json.dumps({"error": {"code": "unreachable", "message": "down"}}),
            "exit 4 (unreachable: down)",
        ),
        (M.judge_list, 0, json.dumps({"result": {"tools": []}}), "", "lists no tools"),
        (
            M.judge_list,
            0,
            json.dumps({"result": {"tools": [{"name": "job_status"}]}}),
            "",
            "machine_list is not among the 1 tools",
        ),
        (M.judge_list, 0, "not json", "", "lists no tools"),
        (M.judge_call, 0, CALLED, "", None),
        (M.judge_call, 5, "", "tool failed", "exit 5 (tool failed)"),
        (M.judge_call, 0, "", "", "carries no result"),
        (
            M.judge_call,
            0,
            tool_result("SERVER_ERROR", is_error=True).replace('"id": 1, ', ""),
            "",
            "the tool answered an error (SERVER_ERROR)",
        ),
        (
            M.judge_call,
            0,
            json.dumps(
                {
                    "result": {
                        "structuredContent": {"code": "REDIACC_GRANT_REVOKED"},
                        "isError": True,
                    }
                }
            ),
            "",
            "the grant answered REDIACC_GRANT_REVOKED",
        ),
        (M.judge_refused, 3, "", REFUSAL, None),
        (M.judge_refused, 0, LISTED, "", "accepted it"),
        (M.judge_refused, 1, "", "node crashed", "expected exit 3 (auth_required)"),
        (M.judge_refused, 3, "", "just text", "expected exit 3 (auth_required)"),
        (M.judge_refused, 3, '{"tools": []}', REFUSAL, "printed a tool list"),
    ],
)
def test_each_judge_holds_a_good_answer_and_names_what_a_bad_one_broke(
    judge: Any, rc: int, out: str, err: str, needle: str | None
) -> None:
    why = judge(rc, out, err)
    if needle is None:
        assert why is None
    else:
        assert why is not None
        assert needle in why


def test_the_bearer_is_scrubbed_from_what_the_inspector_prints() -> None:
    bearer = "rmcp_g00.%s" % SECRET
    said = "Authorization: Bearer %s (secret %s)" % (bearer, SECRET)
    clean = M.scrub(said, bearer)
    assert bearer not in clean
    assert SECRET not in clean
    assert M.SCRUBBED in clean
    assert M.scrub("nothing here", bearer) == "nothing here"
    assert M.scrub("a short one", "rmcp_x") == "a short one", "a short needle would eat the text"


class FakeInspector:
    """The Inspector CLI: answers each leg by the argv it was given, recording it."""

    def __init__(self, world: World) -> None:
        self.world = world
        self.argvs: list[list[str]] = []
        self.envs: list[dict[str, str]] = []
        self.configs: list[pathlib.Path] = []
        self.modes: list[int] = []
        self.bearers: list[str] = []
        self.override: dict[int, tuple[int, str, str]] = {}

    def __call__(self, argv: Any, env: Any, timeout: int) -> tuple[int, str, str]:
        n = len(self.argvs)
        self.argvs.append(list(argv))
        self.envs.append(dict(env))
        assert timeout == M.INSPECTOR_TIMEOUT_S
        if n in self.override:
            return self.override[n]
        config = pathlib.Path(argv[argv.index("--config") + 1])
        self.configs.append(config)
        self.modes.append(config.stat().st_mode & 0o777)
        server = json.loads(config.read_text())["mcpServers"][M.INSPECTOR_SERVER]
        bearer = server["headers"]["Authorization"].split()[-1]
        self.bearers.append(bearer)
        real = self.world.grants[0].bearer
        if bearer != real:
            return 3, "", REFUSAL
        method = argv[argv.index("--method") + 1]
        return (0, LISTED if method == "tools/list" else CALLED, "")


def test_the_conformance_run_holds_on_an_inspector_that_behaves() -> None:
    world = World()
    inspector = FakeInspector(world)
    M.conformance(world.bench(), BINARY, inspector)
    assert len(inspector.argvs) == len(M.legs())
    (grant,) = world.grants
    assert inspector.bearers[:-1] == [grant.bearer] * 4
    assert inspector.bearers[-1] != grant.bearer
    assert inspector.bearers[-1].startswith("rmcp_")
    # The bearer, the wrong one included, is on no spawned argv; the file was 0600 while it lived and is gone with the run.
    for argv in inspector.argvs:
        assert not any(grant.bearer in a or inspector.bearers[-1] in a for a in argv)
        assert "--header" not in argv
    assert inspector.modes == [0o600] * len(inspector.argvs)
    assert not any(path.exists() for path in inspector.configs)
    assert [a[a.index("--protocol-era") + 1] for a in inspector.argvs] == [
        "legacy",
        "legacy",
        "modern",
        "modern",
        "legacy",
    ]
    assert all("CF_API_TOKEN" not in env for env in inspector.envs)


@pytest.mark.parametrize(
    ("leg", "answer", "needle"),
    [
        (0, (1, "", "node: bad flag"), "legacy era tools/list: exit 1 (node: bad flag)"),
        (
            1,
            (0, json.dumps({"result": {"isError": True}}), ""),
            "legacy era tools/call machine_list: the tool answered an error",
        ),
        (
            2,
            (
                1,
                "",
                json.dumps({"error": {"code": "error", "message": "Version negotiation failed"}}),
            ),
            "modern era tools/list: exit 1 (error: Version negotiation failed)",
        ),
        (4, (0, LISTED, ""), "a wrong bearer: the Inspector listed tools under a wrong bearer"),
        (4, (1, "", "crash"), "a wrong bearer: exit 1 (crash), expected exit 3"),
    ],
)
def test_the_first_leg_that_does_not_hold_fails_the_run_and_the_rest_do_not_run(
    leg: int, answer: tuple[int, str, str], needle: str
) -> None:
    world = World()
    inspector = FakeInspector(world)
    inspector.override[leg] = answer
    with pytest.raises(agp.ProofError, match=re.escape(needle)):
        M.conformance(world.bench(), BINARY, inspector)
    assert len(inspector.argvs) == leg + 1


def test_an_inspector_that_echoes_the_bearer_does_not_put_it_in_the_failure() -> None:
    world = World()
    inspector = FakeInspector(world)
    leaked = "Authorization: Bearer rmcp_g00%s.%s rejected" % ("0" * 22, SECRET)
    inspector.override[0] = (1, "", json.dumps({"error": {"code": "error", "message": leaked}}))
    with pytest.raises(agp.ProofError) as caught:
        M.conformance(world.bench(), BINARY, inspector)
    assert SECRET not in str(caught.value)
    assert M.SCRUBBED in str(caught.value)


def test_run_child_turns_a_timeout_and_a_missing_program_into_a_non_zero_rc() -> None:
    assert M.run_child(["python3", "-c", "print('hi')"], os.environ, 30) == (0, "hi\n", "")
    rc, _, err = M.run_child(["python3", "-c", "import time; time.sleep(5)"], os.environ, 1)
    assert (rc, err) == (M.TIMEOUT_RC, "timed out after 1 s")
    rc, _, err = M.run_child(["/nonexistent/inspector"], os.environ, 5)
    assert (rc, "could not start" in err) == (M.START_FAILED_RC, True)


# ── finding the Inspector ────────────────────────────────────────────────


def install(root: pathlib.Path, home: tuple[str, ...], version: str) -> pathlib.Path:
    package = root.joinpath(*home, "node_modules", "@modelcontextprotocol", "inspector")
    entry = package / "clients" / "launcher" / "build" / "index.js"
    entry.parent.mkdir(parents=True)
    entry.write_text("#!/usr/bin/env node\n")
    (package / "package.json").write_text(
        json.dumps({"name": M.INSPECTOR_PACKAGE, "version": version})
    )
    bin_dir = root.joinpath(*home, "node_modules", ".bin")
    bin_dir.mkdir(parents=True)
    link = bin_dir / M.INSPECTOR_BIN
    link.symlink_to(os.path.relpath(entry, bin_dir))
    return link


def test_a_missing_inspector_is_a_refusal_that_carries_the_install_command(
    tmp_path: pathlib.Path,
) -> None:
    with pytest.raises(agp.ProofError) as caught:
        M.locate_inspector(tmp_path)
    assert caught.value.rc == 2
    message = str(caught.value)
    assert ".ci/cache/mcp-inspector/node_modules/.bin/mcp-inspector" in message
    assert "npm install --ignore-scripts --prefix .ci/cache/mcp-inspector" in message
    assert "@modelcontextprotocol/inspector@2.20.0" in message


def test_an_installed_inspector_of_major_two_is_found_and_another_major_is_refused(
    tmp_path: pathlib.Path,
) -> None:
    link = install(tmp_path, M.INSPECTOR_HOMES[0], "2.20.0")
    assert M.locate_inspector(tmp_path) == link
    assert M.installed_version(link) == "2.20.0"
    old = tmp_path / "old"
    install(old, M.INSPECTOR_HOMES[0], "1.0.9")
    with pytest.raises(
        agp.ProofError, match=r"is version 1\.0\.9, and this proof drives the flags of major 2"
    ) as caught:
        M.locate_inspector(old)
    assert caught.value.rc == 2


def test_the_repo_root_node_modules_is_the_second_home(tmp_path: pathlib.Path) -> None:
    link = install(tmp_path, (), "2.21.3")
    assert M.locate_inspector(tmp_path) == link
    first = install(tmp_path, M.INSPECTOR_HOMES[0], "2.20.0")
    assert M.locate_inspector(tmp_path) == first, "the cache home is looked at first"


# ── main ─────────────────────────────────────────────────────────────────


def _main(
    monkeypatch: pytest.MonkeyPatch,
    world: World,
    argv: list[str],
    *,
    inspector: Any = None,
    mcp: Any = None,
) -> int:
    """`main` over the fake bench: the re-exec, the sign-ins and the Inspector lookup are bypassed."""
    monkeypatch.setattr(agp, "_reexec", lambda *_a, **_k: None)
    monkeypatch.setattr(agp, "open_bench", lambda *_a: world.bench())
    monkeypatch.setattr(M, "locate_inspector", lambda _root: BINARY)
    if inspector is not None:
        monkeypatch.setattr(M, "conformance", _with_run(M.conformance, inspector))
    if mcp is not None:
        monkeypatch.setattr(M, "TimedMcp", lambda _server: mcp)
    return M.main(argv)


def _with_run(conformance: Any, run: Any) -> Any:
    return lambda bench, binary: conformance(bench, binary, run)


def test_main_runs_the_load_verb_and_revokes_all_thirty_grants(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    world, mcp = World(), FakeMcp()
    assert _main(monkeypatch, world, ["load", "--config", "eu-bench"], mcp=mcp) == 0
    assert len(world.account.deletes) == M.GRANTS
    assert len(set(world.account.deletes)) == M.GRANTS
    out = capsys.readouterr()
    assert "mcp load held on the eu bench" in out.out + out.err
    assert SECRET not in out.out + out.err


def test_main_fails_the_load_verb_on_a_failed_poll_and_still_revokes(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    def answer(_g: Any, tool: str, _a: Any, _n: int) -> M.Sample:
        return ok() if tool == M.TOOL else POLL_BREAKS["SERVER_ERROR"]

    world = World()
    assert _main(monkeypatch, world, ["load", "--config", "eu-bench"], mcp=FakeMcp(answer)) == 1
    assert len(world.account.deletes) == M.GRANTS
    err = capsys.readouterr()
    assert "360 of 360 polls failed (SERVER_ERROR x 360)" in err.out + err.err
    assert "held on the" not in err.out + err.err


def test_main_runs_the_inspector_verb_and_revokes_its_grant(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    world = World()
    inspector = FakeInspector(world)
    assert (
        _main(monkeypatch, world, ["inspector", "--config", "eu-bench"], inspector=inspector) == 0
    )
    assert len(world.account.deletes) == 1
    assert len(inspector.argvs) == len(M.legs())


def test_main_fails_the_inspector_verb_when_a_leg_breaks_and_still_revokes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    world = World()
    inspector = FakeInspector(world)
    inspector.override[1] = (5, "", "tool failed")
    assert (
        _main(monkeypatch, world, ["inspector", "--config", "eu-bench"], inspector=inspector) == 1
    )
    assert len(world.account.deletes) == 1


def test_a_missing_inspector_refuses_before_any_sign_in_or_mint(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    touched: list[str] = []
    monkeypatch.setattr(M.paths, "repo_root", lambda: tmp_path)
    monkeypatch.setattr(agp, "_reexec", lambda *_a, **_k: touched.append("reexec"))
    monkeypatch.setattr(agp, "open_bench", lambda *_a: touched.append("open"))
    assert M.main(["inspector", "--config", "eu-bench"]) == 2
    assert touched == [], "no credential is loaded and no request is made for a tool that is absent"


def test_the_load_verb_needs_no_inspector(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    """Control for the refusal above: the same empty root does not stop `load`."""
    monkeypatch.setattr(M.paths, "repo_root", lambda: tmp_path)
    world = World()
    monkeypatch.setattr(agp, "_reexec", lambda *_a, **_k: None)
    monkeypatch.setattr(agp, "open_bench", lambda *_a: world.bench())
    monkeypatch.setattr(M, "TimedMcp", lambda _server: FakeMcp())
    assert M.main(["load", "--config", "eu-bench"]) == 0


def test_main_reexecutes_under_its_own_module_and_restores_sigterm(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    seen: list[list[str]] = []
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "")
    monkeypatch.setattr(M.paths, "repo_root", lambda: tmp_path)
    monkeypatch.setattr(
        agp, "_run_forwarding", lambda argv, _env: cast("Any", seen).append(list(argv)) or 9
    )
    before = signal.getsignal(signal.SIGTERM)
    assert M.main(["load", "--config", "eu-bench"]) == 9
    assert seen[0][seen[0].index("--") + 1 :] == [
        agp.sys.executable,
        "-m",
        M.SELF,
        "load",
        "--config",
        "eu-bench",
    ]
    assert "bench-login-eu" in seen[0]
    assert signal.getsignal(signal.SIGTERM) == before


def test_parse_args_takes_this_modules_verbs_and_not_the_grant_proofs() -> None:
    assert M.parse_args(["inspector", "--config", "us-bench"]) == ("inspector", "us")
    assert M.parse_args(["load", "--config", "asia-bench"]) == ("load", "asia")
    for argv in (["rehydrate", "--config", "eu-bench"], ["load", "--config", "mars"], ["load"]):
        with pytest.raises(agp.ProofError) as caught:
            M.parse_args(argv)
        assert caught.value.rc == 2
    with pytest.raises(agp.ProofError, match="usage: live_proof_checks_mcp inspector\\|load"):
        M.parse_args([])
    # control: the grant proofs keep their own verbs and their own usage
    assert agp.parse_args(["rehydrate", "--config", "eu-bench"]) == agp.Args("rehydrate", "eu")
    with pytest.raises(agp.ProofError, match="usage: agent_grant_proof rehydrate\\|cascade"):
        agp.parse_args(["inspector", "--config", "eu-bench"])


def test_help_prints_the_module_doc_and_exits_zero(capsys: pytest.CaptureFixture[str]) -> None:
    assert M.main(["--help"]) == 0
    assert "THE INSPECTOR IS NOT A REPO DEPENDENCY" in capsys.readouterr().out


# ── the diagnostic the SERVER_ERROR of 2026-12-20 lacked ─────────────────


def test_a_server_error_names_the_hop_that_raised_it() -> None:
    """LB-eu's first call answered `tool error SERVER_ERROR` and the log could not say which of seven origins raised it."""
    body = json.dumps(
        {
            "jsonrpc": "2.0",
            "id": 1,
            "result": {
                "isError": True,
                "content": [],
                "structuredContent": {
                    "code": "SERVER_ERROR",
                    "message": "The executor failed the call: container exited",
                    "executorCode": "EXECUTOR_FAILED",
                    "executorStatus": 502,
                },
            },
        }
    )
    outcome, why = agp.call_outcome(200, body)
    assert outcome == agp.ERROR
    assert why == (
        "tool error SERVER_ERROR (executorCode EXECUTOR_FAILED, executorStatus 502: "
        "The executor failed the call: container exited)"
    )


def test_a_server_error_without_the_extras_keeps_the_short_form_and_a_long_reason_is_clipped() -> (
    None
):
    bare = tool_result("SERVER_ERROR", is_error=True)
    assert agp.call_outcome(200, bare) == (agp.ERROR, "tool error SERVER_ERROR")
    assert agp.call_outcome(200, tool_result(is_error=True)) == (
        agp.ERROR,
        "tool error without a code",
    )
    long_reason = json.dumps(
        {
            "result": {
                "isError": True,
                "structuredContent": {"code": "SERVER_ERROR", "message": "x" * 500},
            }
        }
    )
    _, why = agp.call_outcome(200, long_reason)
    assert len(why) < 220
    assert why.startswith("tool error SERVER_ERROR (")
