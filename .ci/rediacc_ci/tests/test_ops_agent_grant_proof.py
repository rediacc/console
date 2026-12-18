"""Tests for rediacc_ci.ops.agent_grant_proof against a stateful fake of the bench (account routes, MCP Worker, portal child): no network; one test runs the mint's envelope check under node.

The fake keeps grants the way the bench would: a minted grant opens, a revoke or a cascade ends it, and an ended grant's call is the bare 401. Each expectation of the two verbs has a control in which the fake breaks that one behaviour and the verb must fail, so a proof that cannot fail is caught here before a bench run.
"""

from __future__ import annotations

import json
import os
import re
import signal
import subprocess
from typing import Any, cast

import pytest

from rediacc_ci.ops import agent_grant_proof as agp
from rediacc_ci.proof import live_tier as LT
from rediacc_ci.well_known import BENCH_ORIGIN

STORE = "store-0123456789"
ORG = "org-0123456789"
SERVER = BENCH_ORIGIN


class FakeBench:
    """Grants, members and the store key, with switches that break one behaviour each."""

    def __init__(self) -> None:
        self.grants: dict[str, dict] = {}
        self.members = {"owner-id", "member-id"}
        self.slept: list[float] = []
        self.calls: list[str] = []
        self.revoke_works = True
        self.removal_cascades = True
        self.rotation_cascades = True
        self.survives_sleep = True
        self.code_survives = True
        self.leaves = 7
        self.asleep = False
        self.rotated = False

    def account(self, user: str) -> agp.Portal:
        return cast("agp.Portal", FakeAccount(self, user))

    def end(self, grant_id: str, reason: str) -> None:
        self.grants[grant_id]["revokedAt"] = "2026-12-02T12:00:00Z"
        self.grants[grant_id]["revokedReason"] = reason

    def child(self, seat: agp.Seat, org_id: str, store_id: str, request: dict) -> dict:
        assert (org_id, store_id) == (ORG, STORE)
        user = cast("FakeAccount", seat.account).user
        if request["mode"] == "mint":
            if user not in self.members:
                raise agp.ProofError(
                    "the portal child (mint) failed: POST /configs/bootstrap-session answered HTTP 403"
                )
            grant_id = "g%02d%s" % (len(self.grants), "0" * 22)
            self.grants[grant_id] = {
                "id": grant_id,
                "userId": user,
                "leafCount": self.leaves,
                "revokedAt": None,
                "revokedReason": None,
                "label": request["label"],
            }
            return {
                "grantId": grant_id,
                "bearer": "rmcp_%s.c2VjcmV0" % grant_id,
                "leafCount": self.leaves,
            }
        if request["mode"] == "rotate":
            live = [g for g in self.grants.values() if g["revokedAt"] is None]
            if self.rotation_cascades:
                for g in live:
                    self.end(g["id"], agp.REASON_KEY)
            self.rotated = True
            return {
                "agentGrantsEnded": len(live) if self.rotation_cascades else 1,
                "cekGeneration": 3,
            }
        if request["mode"] == "probe":
            return {"opens": self.code_survives, "cekGeneration": 3}
        raise AssertionError(request)

    def mcp_call(self, grant: agp.Grant) -> tuple[str, str]:
        self.calls.append(grant.grant_id)
        row = self.grants.get(grant.grant_id)
        assert grant.bearer.startswith("rmcp_%s." % grant.grant_id)
        if row is None or row["revokedAt"] is not None:
            return agp.call_outcome(401, "Unauthorized")
        if self.asleep and not self.survives_sleep:
            return agp.call_outcome(502, "EXECUTOR_FAILED")
        self.asleep = False
        return agp.call_outcome(
            200,
            json.dumps({"jsonrpc": "2.0", "id": 1, "result": {"content": [], "isError": False}}),
        )

    def sleep(self, seconds: float) -> None:
        self.slept.append(seconds)
        self.asleep = True


class FakeAccount:
    def __init__(self, bench: FakeBench, user: str) -> None:
        self.bench = bench
        self.user = user
        self.server = SERVER
        self.deletes: list[str] = []

    def get(self, route: str) -> tuple[int, dict]:
        assert route.startswith(agp.GRANTS_API + "/org?storeId=" + STORE)
        assert self.user == "owner-id"
        return 200, {"grants": list(self.bench.grants.values()), "nextCursor": None}

    def delete(self, route: str) -> tuple[int, dict]:
        self.deletes.append(route)
        grant = re.match(r"^%s/([^?]+)\?storeId=%s$" % (agp.GRANTS_API, STORE), route)
        if grant:
            row = self.bench.grants.get(grant.group(1))
            if row is None:
                return 404, {}
            if self.user not in self.bench.members:
                return 403, {}
            if self.bench.revoke_works and row["revokedAt"] is None:
                self.bench.end(row["id"], agp.REASON_USER)
            return 200, {"success": True}
        member = re.match(r"^%s([^?]+)\?storeId=%s$" % (agp.MEMBERS_API, STORE), route)
        assert member, route
        self.bench.members.discard(member.group(1))
        if self.bench.removal_cascades:
            for row in self.bench.grants.values():
                if row["userId"] == member.group(1) and row["revokedAt"] is None:
                    self.bench.end(row["id"], agp.REASON_MEMBER)
        return 200, {"success": True}


class FakeMcp:
    def __init__(self, bench: FakeBench) -> None:
        self.bench = bench

    def call(self, grant: agp.Grant) -> tuple[str, str]:
        return self.bench.mcp_call(grant)


def bench_of(fake: FakeBench, *, member: bool = True) -> agp.Bench:
    owner = agp.Seat(fake.account("owner-id"), "RC1-OWNER", "owner")
    seat = agp.Seat(fake.account("member-id"), "RC1-MEMBER", "member") if member else None
    return agp.Bench(
        "eu",
        ORG,
        STORE,
        owner,
        cast("agp.Mcp", FakeMcp(fake)),
        child=fake.child,
        sleep=fake.sleep,
        member=seat,
    )


# ── the verbs ────────────────────────────────────────────────────────────


def test_rehydrate_holds_on_a_bench_that_behaves() -> None:
    fake = FakeBench()
    bench = bench_of(fake)
    agp.rehydrate(bench)
    (grant_id,) = fake.grants
    assert fake.slept == [agp.IDLE_WAIT_S]
    assert agp.IDLE_WAIT_S > 120
    assert fake.calls == [grant_id] * 3
    assert fake.grants[grant_id]["revokedReason"] == agp.REASON_USER
    assert fake.grants[grant_id]["label"] == "live-proof agent-grant-rehydrate"


@pytest.mark.parametrize(
    ("switch", "value", "needle"),
    [
        ("revoke_works", False, "after the revoke"),
        ("survives_sleep", False, "after the container slept"),
        ("leaves", 0, "carries no leaf keys"),
    ],
)
def test_rehydrate_fails_when_one_behaviour_breaks(switch: str, value: object, needle: str) -> None:
    fake = FakeBench()
    setattr(fake, switch, value)
    with pytest.raises(agp.ProofError, match=needle):
        agp.rehydrate(bench_of(fake))


def test_cascade_holds_on_a_bench_that_behaves() -> None:
    fake = FakeBench()
    bench = bench_of(fake)
    agp.cascade(bench)
    reasons = sorted(g["revokedReason"] for g in fake.grants.values())
    assert reasons == [agp.REASON_KEY, agp.REASON_KEY, agp.REASON_MEMBER]
    assert fake.rotated
    assert "member-id" not in fake.members
    assert bench.ended == set(fake.grants)


@pytest.mark.parametrize(
    ("switch", "needle"),
    [
        ("removal_cascades", "after the member was removed"),
        ("rotation_cascades", "the key change ended 1 agent grants"),
        ("code_survives", "no longer opens the store"),
    ],
)
def test_cascade_fails_when_one_behaviour_breaks(switch: str, needle: str) -> None:
    fake = FakeBench()
    setattr(fake, switch, False)
    with pytest.raises(agp.ProofError, match=needle):
        agp.cascade(bench_of(fake))


def test_cascade_fails_when_the_member_is_no_longer_in_the_store() -> None:
    fake = FakeBench()
    fake.members.discard("member-id")
    with pytest.raises(agp.ProofError, match="HTTP 403"):
        agp.cascade(bench_of(fake))


def test_cascade_without_a_member_is_a_refusal_before_any_mint() -> None:
    fake = FakeBench()
    with pytest.raises(agp.ProofError) as caught:
        agp.cascade(bench_of(fake, member=False))
    assert caught.value.rc == 2
    assert fake.grants == {}


def test_cleanup_revokes_only_the_grants_the_run_did_not_see_end() -> None:
    fake = FakeBench()
    bench = bench_of(fake)
    fake.survives_sleep = False
    with pytest.raises(agp.ProofError):
        agp.rehydrate(bench)
    bench.cleanup()
    (grant_id,) = fake.grants
    assert fake.grants[grant_id]["revokedReason"] == agp.REASON_USER
    finished = bench_of(FakeBench())
    agp.rehydrate(finished)
    deletes = list(cast("FakeAccount", finished.owner.account).deletes)
    finished.cleanup()
    assert cast("FakeAccount", finished.owner.account).deletes == deletes


def _run_main(monkeypatch: pytest.MonkeyPatch, fake: FakeBench, verb) -> int:
    """`main` over a fake bench: the re-exec and the sign-ins are bypassed, the verb is VERB."""
    bench = bench_of(fake)
    monkeypatch.setattr(agp, "_reexec", lambda *_a: None)
    monkeypatch.setattr(agp, "open_bench", lambda *_a: bench)
    monkeypatch.setattr(agp, "rehydrate", verb)
    return agp.main(["rehydrate", "--config", "eu-bench"])


def _mint_and_hold(bench: agp.Bench) -> None:
    bench.mint(bench.owner, "agent-grant-rehydrate")


def test_a_revoke_that_fails_in_cleanup_fails_the_run_and_names_the_grant(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    """A green verb with a live grant left behind exits 1, not 0 'held'."""
    fake = FakeBench()
    monkeypatch.setattr(agp.Bench, "revoke", lambda *_a: 500)
    assert _run_main(monkeypatch, fake, _mint_and_hold) == 1
    (grant_id,) = fake.grants
    err = capsys.readouterr().err
    assert agp.cut(grant_id) in err
    assert "may still be live" in err
    assert "held on the" not in err


def test_a_clean_cleanup_leaves_a_green_verb_green(monkeypatch: pytest.MonkeyPatch) -> None:
    """Control: the same unended grant, revoked cleanly, exits 0."""
    fake = FakeBench()
    assert _run_main(monkeypatch, fake, _mint_and_hold) == 0
    (grant_id,) = fake.grants
    assert fake.grants[grant_id]["revokedReason"] == agp.REASON_USER


def test_a_sigterm_mid_verb_still_revokes_the_minted_grants(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The runner's timeout sends SIGTERM; the grant minted before it is revoked and the exit is 128+15."""
    fake = FakeBench()

    def hold_then_get_killed(bench: agp.Bench) -> None:
        _mint_and_hold(bench)
        os.kill(os.getpid(), signal.SIGTERM)

    before = signal.getsignal(signal.SIGTERM)
    assert _run_main(monkeypatch, fake, hold_then_get_killed) == 128 + signal.SIGTERM
    (grant_id,) = fake.grants
    assert fake.grants[grant_id]["revokedReason"] == agp.REASON_USER
    assert signal.getsignal(signal.SIGTERM) == before, "the handler is restored on exit"


def test_reexec_refuses_another_benchs_profile_and_runs_its_own(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-us")
    with pytest.raises(agp.ProofError, match="refuses to run under bench-login-us") as caught:
        agp._reexec(["rehydrate", "--config", "eu-bench"], "eu")
    assert caught.value.rc == 2
    # control: the region's own profile is already bound, so nothing re-executes
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-eu")
    assert agp._reexec(["rehydrate"], "eu") is None
    # control: nothing bound re-executes under the region's profile
    seen: list[list[str]] = []
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "")
    monkeypatch.setattr(
        agp.subprocess,
        "run",
        lambda argv, **_kw: (
            cast("Any", seen).append(list(argv)) or subprocess.CompletedProcess(argv, 7)
        ),
    )
    assert agp._reexec(["rehydrate"], "eu") == 7
    assert "bench-login-eu" in seen[0]


# ── the pure parts ───────────────────────────────────────────────────────


def test_parse_args_maps_each_bench_config_to_its_region() -> None:
    assert agp.parse_args(["rehydrate", "--config", "eu-bench"]) == ("rehydrate", "eu")
    assert agp.parse_args(["cascade", "--config", "us-bench"]) == ("cascade", "us")


@pytest.mark.parametrize(
    "argv",
    [
        [],
        ["rehydrate"],
        ["revoke", "--config", "eu-bench"],
        ["rehydrate", "--config", "rediacc"],
        ["cascade", "--server", "eu-bench"],
    ],
)
def test_parse_args_refuses_anything_else(argv: list[str]) -> None:
    with pytest.raises(agp.ProofError) as caught:
        agp.parse_args(argv)
    assert caught.value.rc == 2


def test_mcp_url_is_the_mcp_host_of_the_bench() -> None:
    assert (
        agp.mcp_url(SERVER, "eu_abc")
        == "https://mcp." + BENCH_ORIGIN.removeprefix("https://") + "/g/eu_abc"
    )


def test_tool_call_body_is_one_json_rpc_tools_call() -> None:
    body = json.loads(agp.tool_call_body("machine_list", 4))
    assert body == {
        "jsonrpc": "2.0",
        "id": 4,
        "method": "tools/call",
        "params": {"name": "machine_list", "arguments": {}},
    }


def _result(**result: object) -> str:
    return json.dumps({"jsonrpc": "2.0", "id": 1, "result": result})


@pytest.mark.parametrize(
    ("status", "body", "outcome"),
    [
        (200, _result(content=[{"type": "text", "text": "ran"}], isError=False), agp.OPENED),
        (200, "event: message\ndata: " + _result(content=[], isError=False) + "\n\n", agp.OPENED),
        (
            200,
            _result(content=[], isError=True, structuredContent={"code": "REDIACC_GRANT_REVOKED"}),
            agp.REFUSED,
        ),
        (401, "Unauthorized", agp.REFUSED),
        (
            200,
            _result(content=[], isError=True, structuredContent={"code": "EXECUTOR_FAILED"}),
            agp.ERROR,
        ),
        (200, json.dumps({"jsonrpc": "2.0", "id": 1, "error": {"code": -32020}}), agp.ERROR),
        (200, "not json", agp.ERROR),
        (200, json.dumps({"jsonrpc": "2.0", "id": 1}), agp.ERROR),
        (503, "", agp.ERROR),
        (403, "", agp.ERROR),
    ],
)
def test_call_outcome(status: int, body: str, outcome: str) -> None:
    assert agp.call_outcome(status, body)[0] == outcome


def test_call_outcome_why_carries_the_tool_error_message() -> None:
    message = "The config store refused the version check (403)."
    body = _result(
        content=[],
        isError=True,
        structuredContent={"code": "EXECUTOR_FAILED", "message": message},
    )
    outcome, why = agp.call_outcome(200, body)
    assert outcome == agp.ERROR
    assert why == "tool error EXECUTOR_FAILED: " + message


def test_call_outcome_why_without_a_message_names_only_the_code() -> None:
    body = _result(content=[], isError=True, structuredContent={"code": "EXECUTOR_FAILED"})
    assert agp.call_outcome(200, body) == (agp.ERROR, "tool error EXECUTOR_FAILED")


@pytest.mark.parametrize(
    ("row", "reason", "needle"),
    [
        (None, None, "not in the store's listing"),
        ({"revokedAt": "t", "revokedReason": "x", "leafCount": 3}, None, "reads revoked"),
        ({"revokedAt": None, "leafCount": 0}, None, "no leaf keys"),
        ({"revokedAt": None, "leafCount": True}, None, "no leaf keys"),
        ({"revokedAt": None, "leafCount": 3}, agp.REASON_USER, "still reads live"),
        (
            {"revokedAt": "t", "revokedReason": agp.REASON_USER},
            agp.REASON_KEY,
            "expected key_rotated",
        ),
    ],
)
def test_judge_row_names_each_broken_expectation(
    row: dict | None, reason: str | None, needle: str
) -> None:
    why = agp.judge_row(row, "grant-id", reason)
    assert why is not None
    assert needle in why


def test_judge_row_passes_a_live_slice_and_a_matching_revocation() -> None:
    assert agp.judge_row({"revokedAt": None, "leafCount": 2}, "g", None) is None
    assert (
        agp.judge_row(
            {"revokedAt": "t", "revokedReason": agp.REASON_MEMBER}, "g", agp.REASON_MEMBER
        )
        is None
    )


def test_member_values_none_partial_and_full() -> None:
    assert agp.member_values({}) is None
    with pytest.raises(agp.ProofError, match="BENCH_GRANT_MEMBER_TOTP_SEED") as caught:
        agp.member_values(
            {
                "BENCH_GRANT_MEMBER_EMAIL": "m@x",
                "BENCH_GRANT_MEMBER_PASSWORD": "p",
                "BENCH_GRANT_MEMBER_RECOVERY_CODE": "c",
            }
        )
    assert caught.value.rc == 2
    full = dict(zip(agp.MEMBER_NAMES, ("m@x", "p", "SEED", "RC1-C"), strict=True))
    values = agp.member_values(full)
    assert values is not None
    assert values["code"] == "RC1-C"
    assert values[agp.login_bench.EMAIL_ENV] == "m@x"


def test_a_grant_repr_never_shows_its_bearer() -> None:
    assert "rmcp_" not in repr(agp.Grant("g1", "rmcp_g1.secret", 3))


# ── the registry and the portal child ────────────────────────────────────


@pytest.mark.parametrize(
    ("check_id", "verb"),
    [("agent-grant-rehydrate", "rehydrate"), ("agent-grant-cascade", "cascade")],
)
def test_each_registry_check_runs_its_verb_on_the_bench_config(check_id: str, verb: str) -> None:
    check = LT.registry()[check_id]
    assert check.targets == ("bench",)
    assert check.deploy == LT.BENCH_CACHE
    assert "account" in check.surfaces
    (run,) = LT.expand(check, "bench")
    assert run.argv == ("python3", "-m", agp.SELF, verb, "--config", "eu-bench")
    assert agp.parse_args(run.argv[3:]) == (verb, "eu")
    (us,) = LT.expand(check, "bench", region="us")
    assert agp.parse_args(us.argv[3:]) == (verb, "us")
    assert run.step.timeout_s > agp.IDLE_WAIT_S


def test_the_portal_child_wraps_a_leaf_slice_with_its_intent_key_and_sends_no_secret() -> None:
    ts = agp.PORTAL_TS
    assert "wrapSliceForAgentGrant" in ts
    assert "cutSliceKeys" in ts
    assert "intentKey" in ts
    assert "deriveAgentIntentKey" in ts
    post = ts[ts.index("'POST /agent-grants'") :]
    body = post[post.index("JSON.stringify({") : post.index("}),")]
    # The body carries the wrap and the tag hash only: never S, the CEK, a content key or the intent key in the clear.
    for field in ("secret", "cek", "contentKey", "intentKey"):
        assert re.search(r"\b%s\b" % field, body) is None, field
    assert "authTagHash" in body
    assert "wrappedSlice" in body
    for name in (
        agp.CHILD_ORIGIN_ENV,
        agp.CHILD_ORG_ENV,
        agp.CHILD_STORE_ENV,
        agp.CHILD_COOKIES_ENV,
        agp.CHILD_CODE_ENV,
    ):
        assert "need('%s')" % name in ts


def _envelope_fault(version: int, current: int, has_wrap: bool) -> str | None:
    """Run the mint's envelopeFault alone under node, so the condition is exercised and not read."""
    ts = agp.PORTAL_TS
    body = ts[ts.index("// ENVELOPE-FAULT-BEGIN") : ts.index("// ENVELOPE-FAULT-END")]
    program = body + "console.log(JSON.stringify(envelopeFault(%d, %d, %s, 'abcd1234')))" % (
        version,
        current,
        "true" if has_wrap else "false",
    )
    done = subprocess.run(["node", "-e", program], capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


def test_the_mint_names_an_older_envelope_rather_than_a_missing_key():
    """Bench 2026-12-02: the agent store's fixture was envelope v4, and the mint said 'the config carries no content key' with no remedy."""
    older = _envelope_fault(4, 5, False)
    assert older is not None
    assert older.startswith("config_envelope_stale")
    assert "bench_store provision" in older
    # The version check runs before the missing-key throw.
    ts = agp.PORTAL_TS
    assert ts.index("envelopeFault(pulled") < ts.index("config_key_missing")


def test_a_newer_envelope_is_never_told_to_reseed():
    newer = _envelope_fault(6, 5, False)
    assert newer is not None
    assert newer.startswith("config_envelope_newer")
    assert "provision" not in newer.replace("do not reseed", "")


@pytest.mark.parametrize(("version", "has_wrap"), [(5, False), (5, True), (4, True), (6, True)])
def test_a_wrapped_or_current_envelope_is_no_fault(version: int, has_wrap: bool):
    assert _envelope_fault(version, 5, has_wrap) is None
