"""Tests for rediacc_ci.ops.agent_grant_proof against a stateful fake of the bench (account routes, MCP Worker, portal child): no network; one test runs the mint's envelope check under node.

The fake keeps grants the way the bench would: a minted grant opens, a revoke or a cascade ends it, and an ended grant's call is the bare 401. Each expectation of the two verbs has a control in which the fake breaks that one behaviour and the verb must fail, so a proof that cannot fail is caught here before a bench run.
"""

from __future__ import annotations

import copy
import json
import os
import re
import signal
import stat
import subprocess
import sys
import tempfile
import time
from typing import Any, cast

import pytest

from rediacc_ci.ops import agent_grant_proof as agp
from rediacc_ci.proof import live_tier as LT
from rediacc_ci.well_known import BENCH_ORIGIN

STORE = "store-0123456789"
ORG = "org-0123456789"
SERVER = BENCH_ORIGIN
OWNER_EMAIL = "owner@example.com"
MEMBER_EMAIL = "member@example.com"
PEOPLE = [
    {"userId": "owner-id", "email": OWNER_EMAIL, "role": "owner"},
    {"userId": "member-id", "email": MEMBER_EMAIL, "role": "member"},
]
EMAILS = {p["userId"]: p["email"] for p in PEOPLE}
# A policy somebody wrote: the owner runs everything, the member reads repos only.
WRITTEN: dict = {
    "version": 1,
    "defaults": {"commands": {"allow": []}, "machines": ["prod-*"]},
    "users": {
        OWNER_EMAIL: {"commands": {"allow": ["*"]}},
        MEMBER_EMAIL: {"commands": {"allow": ["repo list"], "deny": ["repo delete"]}},
    },
    "locked": ["machines"],
}


def decide(document: dict | None, email: str, role: str) -> dict:
    """The executor's rule for `machine list`, as far as these documents use it (packages/shared/src/policy/evaluate.ts)."""
    if document is None:
        return {"allowed": role != "member", "reason": "No policy is configured"}
    tiers = [document["defaults"], document.get("users", {}).get(email, {})]
    if any(c in ("*", agp.COMMAND) for t in tiers for c in t.get("commands", {}).get("deny", [])):
        return {"allowed": False, "reason": "Policy explicitly denies"}
    lists = [t["commands"]["allow"] for t in tiers if "commands" in t]
    allowed = bool(lists) and any(c in ("*", agp.COMMAND) for c in lists[-1])
    return {"allowed": allowed, "reason": "Policy allows" if allowed else "Policy does not allow"}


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
        self.policy: dict | None = None
        self.policy_version = 0
        self.generation = 2
        self.machines = [{"name": "prod-1", "address": "10.10.0.1"}]
        self.events: list[str] = []
        # What the next `policy-save` does instead of saving: "held", "reauth", "conflict", "lost" (saved, no answer).
        self.save_faults: list[str] = []
        self.fail_mode: str | None = None
        self.elevations = 0
        self.cancelled: list[str] = []
        # The owner's passkeys by id: the run's own, and one nobody here holds when `foreign`.
        self.passkeys: set[str] = set()
        self.separate_key = False
        self.lose_enrolment_answer = False
        self.member_opens = True
        self.pending_key: str | None = None
        self.sealed = False
        self.raised = False
        self.reauth_status = 200
        self.passkey_path = os.path.join(tempfile.mkdtemp(), "bench-store", "eu-run-passkey.json")

    def key_mode(self, request: dict) -> dict:
        mode = request["mode"]
        if mode == "key-check":
            if self.separate_key:
                return {"way": "separate", "bound": None}
            return {"way": "tap" if self.passkeys else "code", "bound": None}
        if mode == "passkey-new":
            return {"credentialId": "run-key", "jwk": {"d": "PRIVATE"}}
        key = request["passkey"]["credentialId"]
        if mode == "passkey-add":
            assert request["code"] == "123456"
            assert os.path.exists(self.passkey_path), "the key is on disk before the server has it"
            if self.passkeys:
                raise agp.ProofError("PUT /configs/slots/passkey answered HTTP 403")
            self.passkeys.add(key)
            if self.lose_enrolment_answer:
                raise agp.ProofError("terminated by signal 15", rc=143)
            return {"added": True}
        held = key in self.passkeys
        self.passkeys.discard(key)
        return {"removed": held}

    def member_mode(self, user: str, request: dict) -> dict:
        mode = request["mode"]
        if mode == "member-seal":
            assert user == "owner-id"
            assert request["userId"] == "member-id"
            assert request["spki"] == self.pending_key
            assert request.get("memberCode") == "MEMBER-CODE", (
                "the owner compares the member's code"
            )
            self.sealed = True
            return {"sealed": True}
        assert user == "member-id"
        assert "member-id" in self.members
        if mode == "member-key":
            self.pending_key = "SPKI"
            return {"spki": "SPKI", "memberCode": "MEMBER-CODE"}
        assert self.sealed
        if not self.raised:
            raise agp.ProofError("POST /configs/members/accept answered HTTP 403")
        self.member_opens = True
        return {"accepted": True}

    def write_policy(self, document: dict) -> None:
        self.policy = copy.deepcopy(document)
        self.policy_version += 1

    def record(self) -> dict | None:
        if self.policy is None:
            return None
        return {"version": self.policy_version, "document": copy.deepcopy(self.policy)}

    def save(self, request: dict) -> dict:
        fault = self.save_faults.pop(0) if self.save_faults else None
        if fault == "held":
            return {"held": True, "id": "change-0123456789", "applyAfter": "2026-12-24T00:00:00Z"}
        if fault == "reauth":
            raise agp.ProofError("PUT policy answered HTTP 403: Re-authentication required")
        if fault == "conflict" or request["baseVersion"] != self.policy_version:
            raise agp.ProofError("PUT policy answered HTTP 409 policy_version_conflict: moved")
        self.write_policy(request["document"])
        if fault == "lost":
            raise agp.ProofError("terminated by signal 15", rc=143)
        return {"held": False, "policy": self.record()}

    def elevate(self, seat: agp.Seat, region: str) -> None:
        assert (seat.label, region) == ("owner", "eu")
        self.elevations += 1

    def account(self, user: str) -> agp.Portal:
        return cast("agp.Portal", FakeAccount(self, user))

    def end(self, grant_id: str, reason: str) -> None:
        self.grants[grant_id]["revokedAt"] = "2026-12-02T12:00:00Z"
        self.grants[grant_id]["revokedReason"] = reason

    def child(self, seat: agp.Seat, org_id: str, store_id: str, request: dict) -> dict:
        assert (org_id, store_id) == (ORG, STORE)
        user = cast("FakeAccount", seat.account).user
        self.events.append(request["mode"])
        if request["mode"] == self.fail_mode:
            raise agp.ProofError("the portal child (%s) failed: broken" % self.fail_mode)
        if request["mode"].startswith("policy-"):
            assert user == "owner-id"
            if request["mode"] == "policy-save":
                return self.save(request)
            if request["mode"] == "policy-decide":
                assert request["command"] == "machine list"
                return {
                    "decisions": [
                        decide(request["document"], p["email"], p["role"])
                        for p in request["principals"]
                    ]
                }
            return {
                "configId": "config-1",
                "machines": self.machines if request.get("survey") else [],
                "policy": self.record(),
                "team": None,
            }
        if request["mode"].startswith(("key-", "passkey-")):
            assert user == "owner-id"
            return self.key_mode(request)
        if request["mode"].startswith("member-"):
            return self.member_mode(user, request)
        if request["mode"] == "probe" and user == "member-id":
            if not self.member_opens:
                raise agp.ProofError("the recovery code does not open the store")
            return {"opens": True}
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
            if request["passkey"]["credentialId"] not in self.passkeys:
                raise agp.ProofError("POST begin answered HTTP 403 CONSOLE_APPROVAL_REQUIRED")
            live = [g for g in self.grants.values() if g["revokedAt"] is None]
            if self.rotation_cascades:
                for g in live:
                    self.end(g["id"], agp.REASON_KEY)
            self.rotated = True
            self.generation += 1
            if self.policy is not None:
                self.policy_version += 1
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
        role = "owner" if row["userId"] == "owner-id" else "member"
        verdict = decide(self.policy, EMAILS[row["userId"]], role)
        if not verdict["allowed"]:
            denied = {"code": "POLICY_DENIED", "message": verdict["reason"]}
            return agp.call_outcome(
                200, _result(content=[], isError=True, structuredContent=denied)
            )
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

    def post(self, route: str, body: dict | None = None) -> tuple[int, dict]:
        if route == agp.REAUTH_TOTP_API:
            assert (self.user, body) == ("member-id", {"code": "654321"})
            self.bench.events.append("reauth-totp")
            self.bench.raised = self.bench.reauth_status == 200
            return self.bench.reauth_status, {}
        if route == agp.STORE_MEMBERS_API:
            assert self.user == "owner-id"
            assert body == {"storeId": STORE, "targetUserId": "member-id"}
            self.bench.events.append("invite")
            if "member-id" in self.bench.members:
                return 409, {}
            self.bench.members.add("member-id")
            self.bench.member_opens = self.bench.sealed = False
            return 201, {}
        change = re.match(r"^/account/api/v1/portal/org/security/changes/([^/]+)/cancel$", route)
        assert change, route
        self.bench.cancelled.append(change.group(1))
        return 200, {}

    def get(self, route: str) -> tuple[int, dict]:
        if route == "%s?storeId=%s" % (agp.STORE_MEMBERS_API, STORE):
            return 200, {"members": [{"userId": u} for u in sorted(self.bench.members)]}
        if route.startswith("/account/api/v1/portal/org/members?"):
            # Two pages, so a reader of the first page only misses the member.
            if "cursor=next" in route:
                return 200, {"members": PEOPLE[1:], "nextCursor": None}
            return 200, {"members": PEOPLE[:1], "nextCursor": "next"}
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
        self.bench.events.append("remove-member")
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
    owner = agp.Seat(fake.account("owner-id"), "RC1-OWNER", "owner", OWNER_EMAIL)
    seat = (
        agp.Seat(fake.account("member-id"), "RC1-MEMBER", "member", MEMBER_EMAIL)
        if member
        else None
    )
    return agp.Bench(
        "eu",
        ORG,
        STORE,
        owner,
        cast("agp.Mcp", FakeMcp(fake)),
        child=fake.child,
        sleep=fake.sleep,
        member=seat,
        elevate=fake.elevate,
        owner_code=lambda: "123456",
        member_code=(lambda: "654321") if member else None,
        org_name="Agent bench",
        member_email=MEMBER_EMAIL,
        passkey_path=fake.passkey_path,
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


# ── the two legs, the passkey and the member ─────────────────────────────


def _verdicts(capsys: pytest.CaptureFixture[str]) -> dict[str, str]:
    said = capsys.readouterr()
    return dict(
        re.findall(r"verdict: (member|key) leg (PROVEN|FAILED|NOT RUN)", said.out + said.err)
    )


def test_a_member_who_left_the_store_is_invited_again_and_the_cascade_holds() -> None:
    fake = FakeBench()
    fake.members.discard("member-id")
    agp.cascade(bench_of(fake))
    joined = [e for e in fake.events if e in ("invite", "reauth-totp") or e.startswith("member-")]
    assert joined == ["invite", "member-key", "member-seal", "reauth-totp", "member-accept"]
    assert agp.SIGN_IN_WINDOW_S in fake.slept
    assert fake.events.index("member-accept") < fake.events.index("remove-member")


def test_a_member_whose_code_no_longer_opens_the_store_is_joined_afresh() -> None:
    fake = FakeBench()
    fake.member_opens = False
    agp.invite(bench_of(fake))
    assert fake.events[-7:] == [
        "remove-member",
        "invite",
        "member-key",
        "member-seal",
        "reauth-totp",
        "member-accept",
        "probe",
    ]
    fake.events.clear()
    agp.invite(bench_of(fake))
    assert "invite" not in fake.events, "a member who opens the store is left alone"


def test_a_member_outside_the_org_is_named_before_anything_changes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeBench()
    bench = bench_of(fake)
    monkeypatch.setattr(bench, "member_email", "nobody@example.com")
    with pytest.raises(agp.ProofError, match="not in the agent org") as caught:
        agp.cascade(bench)
    assert caught.value.rc == 2
    assert fake.passkeys == set()
    assert "policy-save" not in fake.events


@pytest.mark.parametrize(
    ("leg", "absent", "present"),
    [("member", "rotate", "remove-member"), ("key", "remove-member", "rotate")],
)
def test_one_leg_runs_alone_with_its_own_verdict(
    capsys: pytest.CaptureFixture[str], leg: str, absent: str, present: str
) -> None:
    fake = FakeBench()
    agp.cascade(bench_of(fake, member=leg == "member"), (leg,))
    assert absent not in fake.events
    assert present in fake.events
    assert _verdicts(capsys) == {leg: "PROVEN"}


def test_a_proven_member_leg_keeps_its_verdict_when_the_key_leg_fails(
    capsys: pytest.CaptureFixture[str],
) -> None:
    fake = FakeBench()
    fake.rotation_cascades = False
    with pytest.raises(agp.ProofError):
        agp.cascade(bench_of(fake))
    assert _verdicts(capsys) == {"member": "PROVEN", "key": "FAILED"}


@pytest.mark.parametrize(
    ("breaks", "needle"),
    [
        ({"passkeys": {"somebody-elses"}}, "already holds a passkey in another store"),
        ({"separate_key": True}, "requires a separate approval key"),
        ({"fail_mode": "passkey-add"}, "passkey-add"),
        ({"fail_mode": "member-seal"}, "member-seal"),
        ({"machines": [{"name": "hostinger", "address": "10.0.0.1"}]}, "real machines"),
    ],
)
def test_whatever_can_stop_the_run_stops_it_before_the_member_is_removed(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], breaks: dict, needle: str
) -> None:
    fake = FakeBench()
    fake.members.discard("member-id")
    for name, value in breaks.items():
        setattr(fake, name, value)
    assert _cascade_main(monkeypatch, fake) != 0
    said = capsys.readouterr()
    assert needle in said.err
    assert said.err.count("leg NOT RUN") == 2
    for change in ("remove-member", "policy-save", "mint", "rotate"):
        assert change not in fake.events
    assert "run-key" not in fake.passkeys


@pytest.mark.parametrize(
    "breaks",
    [
        {},
        {"fail_mode": "rotate"},
        {"rotation_cascades": False},
        {"removal_cascades": False},
        {"lose_enrolment_answer": True},
    ],
)
def test_the_runs_passkey_is_gone_on_every_exit(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], breaks: dict
) -> None:
    fake = FakeBench()
    for name, value in breaks.items():
        setattr(fake, name, value)
    assert (_cascade_main(monkeypatch, fake) == 0) == (not breaks)
    assert fake.passkeys == set()
    assert not os.path.exists(fake.passkey_path)
    said = capsys.readouterr()
    assert "the run's passkey was removed" in said.out + said.err
    assert "PRIVATE" not in said.out + said.err


def test_a_passkey_that_cannot_be_removed_fails_the_run_and_the_next_one_removes_it(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    fake = FakeBench()
    fake.fail_mode = "passkey-remove"
    assert _cascade_main(monkeypatch, fake) == 1
    assert "may still be enrolled" in capsys.readouterr().err
    assert fake.passkeys == {"run-key"}
    assert stat.S_IMODE(os.stat(fake.passkey_path).st_mode) == 0o600
    fake.fail_mode = None
    agp.check(bench_of(fake), (agp.KEY_LEG,))
    assert fake.passkeys == set()
    assert not os.path.exists(fake.passkey_path)


def test_a_passkey_record_of_another_store_is_never_dropped() -> None:
    fake = FakeBench()
    agp.write_passkey(fake.passkey_path, "another-store", {"credentialId": "x"})
    with pytest.raises(agp.ProofError, match="look at it first"):
        agp.cascade(bench_of(fake), (agp.KEY_LEG,))
    assert os.path.exists(fake.passkey_path)


def test_check_changes_nothing() -> None:
    fake = FakeBench()
    fake.members.discard("member-id")
    agp.check(bench_of(fake, member=False))
    assert fake.events == ["policy-read", "key-check"]
    assert fake.passkeys == set()


def test_the_elevation_is_renewed_in_a_new_window_right_before_the_key_change() -> None:
    fake = FakeBench()
    agp.cascade(bench_of(fake, member=False), (agp.KEY_LEG,))
    assert fake.elevations == 1
    assert agp.SIGN_IN_WINDOW_S in fake.slept


def _authenticator(program: str) -> dict:
    """Run the portal child's software authenticator alone under node."""
    ts = agp.PORTAL_TS
    body = ts[ts.index("// AUTHENTICATOR-BEGIN") : ts.index("// AUTHENTICATOR-END")]
    source = "const nodeCrypto = require('node:crypto');\n" + body + program
    done = subprocess.run(["node", "-e", source], capture_output=True, text=True, check=True)
    return json.loads(done.stdout)


def test_the_assertion_is_a_real_signature_over_the_servers_challenge() -> None:
    """Checked with node's own ES256 verify against the public key inside the registration, never against the private key."""
    out = _authenticator("""
const origin = 'https://bench-eu.example.test';
const key = newPasskey();
const reg = registerPasskey(key, { challenge: 'cmVn', rp: { id: 'example.test' } }, origin);
const att = Buffer.from(reg.response.attestationObject, 'base64url');
const cose = att.subarray(-77);
const jwk = { kty: 'EC', crv: 'P-256', x: b64u(cose.subarray(10, 42)), y: b64u(cose.subarray(45)) };
const ask = { challenge: 'YXNr', rpId: 'example.test', allowCredentials: [{ id: key.credentialId }] };
const got = signWithPasskey(key, ask, origin).response;
const raw = (v) => Buffer.from(v, 'base64url');
const over = (client) => nodeCrypto.verify('sha256', Buffer.concat([raw(got.authenticatorData), sha256(client)]),
  nodeCrypto.createPublicKey({ key: jwk, format: 'jwk' }), raw(got.signature));
const refused = (fn) => { try { fn(); return false; } catch { return true; } };
console.log(JSON.stringify({
  good: over(raw(got.clientDataJSON)), other: over(Buffer.from('{}')),
  client: JSON.parse(raw(got.clientDataJSON)),
  foreignSite: refused(() => signWithPasskey(key, { ...ask, rpId: 'other.test' }, origin)),
  notAsked: refused(() => signWithPasskey(key, { ...ask, allowCredentials: [] }, origin)),
}));
""")
    assert out["good"] is True
    assert out["other"] is False
    assert out["client"]["challenge"] == "YXNr"
    assert out["client"]["type"] == "webauthn.get"
    assert out["foreignSite"] is True
    assert out["notAsked"] is True


def test_the_key_change_sends_a_tap_for_its_begin_and_for_its_complete() -> None:
    ts = agp.PORTAL_TS
    rotate = ts[ts.index("async function rotate(") : ts.index("async function probe(")]
    assert "tap(ctx, req.passkey, 'vault rotate-key begin')" in rotate
    assert (
        "tap(ctx, req.passkey, 'vault rotate-key complete', { rotationId: snapshot.rotationId, parts })"
        in rotate
    )


# ── the member's temporary rule ──────────────────────────────────────────


def _cascade_main(monkeypatch: pytest.MonkeyPatch, fake: FakeBench) -> int:
    """`main cascade` over a fake bench, its own cleanup included."""
    bench = bench_of(fake)
    monkeypatch.setattr(agp, "_reexec", lambda *_a: None)
    monkeypatch.setattr(agp, "open_bench", lambda *_a: bench)
    return agp.main(["cascade", "--config", "eu-bench"])


def _decides_as_no_record(document: dict | None) -> None:
    assert document is not None
    for person in PEOPLE:
        ours = decide(document, person["email"], person["role"])["allowed"]
        assert ours == decide(None, person["email"], person["role"])["allowed"]
    assert MEMBER_EMAIL not in document["users"]


def test_the_rule_is_saved_before_the_members_mint_and_out_before_the_key_change() -> None:
    fake = FakeBench()
    fake.write_policy(WRITTEN)
    agp.cascade(bench_of(fake))
    order = [e for e in fake.events if e != "policy-decide"]
    assert order == [
        "policy-read",
        "key-check",
        "probe",
        "passkey-new",
        "passkey-add",
        "policy-read",
        "policy-save",
        "mint",
        "remove-member",
        "policy-read",
        "policy-read",
        "policy-save",
        "mint",
        "mint",
        "rotate",
        "probe",
        "passkey-remove",
    ]
    assert fake.policy == WRITTEN


def test_the_rule_admits_exactly_the_one_command_and_keeps_the_rest() -> None:
    saved = agp.with_member_rule(WRITTEN, MEMBER_EMAIL)
    rule = saved["users"][MEMBER_EMAIL]
    assert rule == {"commands": {"allow": ["repo list", "machine list"], "deny": ["repo delete"]}}
    saved["users"][MEMBER_EMAIL] = WRITTEN["users"][MEMBER_EMAIL]
    assert saved == WRITTEN
    fresh = agp.with_member_rule(agp.no_policy_equivalent(PEOPLE), MEMBER_EMAIL)
    assert fresh["users"][MEMBER_EMAIL] == {"commands": {"allow": ["machine list"]}}


def test_a_store_without_a_policy_keeps_a_record_that_decides_the_same(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    fake = FakeBench()
    assert _cascade_main(monkeypatch, fake) == 0
    _decides_as_no_record(fake.policy)
    said = capsys.readouterr()
    assert "the server deletes none" in said.out + said.err
    assert MEMBER_EMAIL not in said.out + said.err


@pytest.mark.parametrize("base", [None, WRITTEN])
@pytest.mark.parametrize(
    ("phase", "breaks"),
    [
        ("the member's mint", {"fail_mode": "mint"}),
        ("the member's removal", {"removal_cascades": False}),
        ("the key change", {"fail_mode": "rotate"}),
        ("the key change's cascade", {"rotation_cascades": False}),
        ("the last probe", {"code_survives": False}),
        ("a save whose answer was lost", {"save_faults": ["lost"]}),
    ],
)
def test_the_policy_is_put_back_after_a_failure_in_each_phase(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    phase: str,
    breaks: dict,
    base: dict | None,
) -> None:
    fake = FakeBench()
    if base is not None:
        fake.write_policy(base)
    for name, value in breaks.items():
        setattr(fake, name, copy.deepcopy(value))
    assert _cascade_main(monkeypatch, fake) != 0, phase
    if base is None:
        _decides_as_no_record(fake.policy)
    else:
        assert fake.policy == base, phase
    said = capsys.readouterr()
    assert "policy restored" in said.out + said.err


def test_the_restore_works_after_the_removal_and_a_key_change() -> None:
    """The record moved to a new version under a new key, and the member is gone from the store."""
    fake = FakeBench()
    fake.write_policy(WRITTEN)
    bench = bench_of(fake)
    bench.allow_member()
    fake.members.discard("member-id")
    bench.enrol_passkey()
    bench.ask("rotate", passkey={"credentialId": "run-key"})
    assert fake.policy != WRITTEN
    bench.restore_policy()
    assert fake.policy == WRITTEN
    bench.restore_policy()
    assert fake.events.count("policy-save") == 2, "a second restore writes nothing"


def test_the_restore_keeps_what_somebody_else_wrote_meanwhile() -> None:
    fake = FakeBench()
    fake.write_policy(WRITTEN)
    bench = bench_of(fake)
    bench.allow_member()
    assert fake.policy is not None
    theirs = copy.deepcopy(fake.policy)
    theirs["defaults"]["aiModesDisabled"] = ["skip"]
    fake.write_policy(theirs)
    bench.restore_policy()
    assert fake.policy == {**WRITTEN, "defaults": theirs["defaults"]}


@pytest.mark.parametrize("fault", ["reauth", "conflict"])
def test_the_restore_retries_a_stale_elevation_and_a_moved_record(fault: str) -> None:
    fake = FakeBench()
    fake.write_policy(WRITTEN)
    bench = bench_of(fake)
    bench.allow_member()
    fake.save_faults = [fault]
    bench.restore_policy()
    assert fake.policy == WRITTEN
    assert fake.elevations == (1 if fault == "reauth" else 0)


def test_a_restore_that_fails_fails_the_run_and_still_revokes_the_grants(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    fake = FakeBench()
    fake.write_policy(WRITTEN)
    fake.removal_cascades = False
    real = fake.save

    def save_once(request: dict) -> dict:
        if fake.events.count("policy-save") > 1:
            raise agp.ProofError("PUT policy answered HTTP 500")
        return real(request)

    monkeypatch.setattr(fake, "save", save_once)
    assert _cascade_main(monkeypatch, fake) == 1
    err = capsys.readouterr().err
    assert "HTTP 500" in err
    assert "temporary rule may still be in" in err


def test_a_held_save_stops_before_any_mint_or_removal_and_is_withdrawn(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    fake = FakeBench()
    fake.write_policy(WRITTEN)
    fake.save_faults = ["held"]
    assert _cascade_main(monkeypatch, fake) == 1
    assert "holds a policy change until 2026-12-24" in capsys.readouterr().err
    assert fake.cancelled == ["change-0123456789"]
    assert fake.grants == {}
    assert "member-id" in fake.members
    assert fake.policy == WRITTEN


def test_a_policy_that_keeps_the_command_from_the_member_or_the_owner_stops_the_run() -> None:
    denied = copy.deepcopy(WRITTEN)
    denied["defaults"]["commands"]["deny"] = [agp.COMMAND]
    ownerless = copy.deepcopy(WRITTEN)
    del ownerless["users"][OWNER_EMAIL]
    for document, who in ((denied, "from the member"), (ownerless, "from the owner")):
        fake = FakeBench()
        fake.write_policy(document)
        with pytest.raises(agp.ProofError, match=who):
            agp.cascade(bench_of(fake))
        assert "policy-save" not in fake.events
        assert fake.grants == {}


def test_a_policy_refusal_is_neither_opened_nor_refused() -> None:
    fake = FakeBench()
    bench = bench_of(fake)
    assert bench.member is not None
    grant = bench.mint(bench.member, "x")
    for wanted in (agp.OPENED, agp.REFUSED):
        with pytest.raises(agp.ProofError, match="denied by the policy"):
            bench.expect_call(grant, wanted, "a call")


def test_a_rule_that_vanished_with_the_removal_fails_the_check(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The refusal after the removal must be the grant's: a store whose removal also dropped the rule proves nothing."""
    fake = FakeBench()
    fake.write_policy(WRITTEN)
    remove = FakeAccount.delete

    def delete_and_drop(self: FakeAccount, route: str) -> tuple[int, dict]:
        answer = remove(self, route)
        if route.startswith(agp.MEMBERS_API):
            fake.write_policy(WRITTEN)
        return answer

    monkeypatch.setattr(FakeAccount, "delete", delete_and_drop)
    with pytest.raises(agp.ProofError, match="no longer admits the member"):
        agp.cascade(bench_of(fake))


@pytest.mark.parametrize(
    "machine",
    [
        {"name": "hostinger", "address": "10.10.0.9"},
        {"name": "web", "address": "72.61.137.225"},
        {"name": "web", "address": "vps.example.com"},
        {"name": "web", "address": ""},
    ],
)
def test_a_store_with_a_real_machine_is_never_touched(machine: dict) -> None:
    fake = FakeBench()
    fake.machines.append(machine)
    with pytest.raises(agp.ProofError, match="never runs on a store of real machines") as caught:
        agp.cascade(bench_of(fake))
    assert caught.value.rc == 2
    assert fake.events == ["policy-read"]


def test_a_survey_that_sees_no_machine_is_a_refusal_not_a_pass() -> None:
    """The first survey read the flat payload and always answered an empty list, which no refusal could ever judge."""
    fake = FakeBench()
    fake.machines = []
    with pytest.raises(agp.ProofError, match="found no machine"):
        agp.cascade(bench_of(fake))
    assert "policy-save" not in fake.events
    ts = agp.PORTAL_TS
    read = ts[ts.index("async function policyRead") : ts.index("async function policySave")]
    assert "fromFullConfig(full) as Any).resources.machines" in read


def test_only_the_recorded_store_of_an_agent_bench_org_is_accepted() -> None:
    state = {"orgId": ORG, "store": "store-01", "orgName": "Agent bench"}
    agent = [{"id": "other", "name": "x"}, {"id": ORG, "name": "Agent bench"}]
    agp.refuse_foreign_store(agent, state, STORE)
    refused: tuple[tuple[list[dict], dict, str], ...] = (
        ([{"id": ORG, "name": "operator@example.com"}], state, STORE),
        ([], state, STORE),
        (agent, state, "elsewhere-1"),
        (agent, {"orgId": ORG}, STORE),
    )
    for orgs, recorded, store in refused:
        with pytest.raises(agp.ProofError) as caught:
            agp.refuse_foreign_store(orgs, recorded, store)
        assert caught.value.rc == 2


def test_the_allowlist_refresh_inherits_no_cloudflare_credential() -> None:
    env = agp.access_env({"CF_JOB_TOKEN": "t", "CF_MANAGEMENT_TOKEN": "t", "PATH": "/bin"})
    assert not [n for n in env if n.startswith("CF_")]
    assert env["PATH"] == "/bin"


@pytest.mark.parametrize("sig", [signal.SIGTERM, signal.SIGINT, signal.SIGHUP])
def test_a_signal_mid_cascade_puts_the_policy_back(
    monkeypatch: pytest.MonkeyPatch, sig: signal.Signals
) -> None:
    fake = FakeBench()
    fake.write_policy(WRITTEN)
    mint = agp.Bench.mint

    def mint_then_signal(bench: agp.Bench, seat: agp.Seat, label: str) -> agp.Grant:
        mint(bench, seat, label)
        os.kill(os.getpid(), sig)
        raise AssertionError("the signal did not stop the run")

    monkeypatch.setattr(agp.Bench, "mint", mint_then_signal)
    assert _cascade_main(monkeypatch, fake) == 128 + sig
    assert fake.policy == WRITTEN
    assert [g["revokedReason"] for g in fake.grants.values()] == [agp.REASON_USER]


def test_the_outer_process_passes_a_signal_on_and_waits_for_the_cleanup(tmp_path) -> None:
    """The re-executed child holds the cleanup, so the outer process must not kill it."""
    ready, done = tmp_path / "ready", tmp_path / "done"
    child = (
        "import signal,sys,time,pathlib\n"
        "def end(*_):\n"
        "    time.sleep(0.3); pathlib.Path(%r).write_text('x'); sys.exit(143)\n"
        "signal.signal(signal.SIGTERM, end)\n"
        "pathlib.Path(%r).write_text('x')\n"
        "time.sleep(30)\n" % (str(done), str(ready))
    )
    outer = "import os,sys; from rediacc_ci.ops import agent_grant_proof as a; sys.exit(a._run_forwarding([sys.executable, '-c', %r], os.environ))"
    env = {**os.environ, "PYTHONPATH": os.pathsep.join(p for p in sys.path if p)}
    with subprocess.Popen([sys.executable, "-c", outer % child], env=env) as proc:
        deadline = time.monotonic() + 20
        while not ready.exists() and time.monotonic() < deadline:
            time.sleep(0.05)
        assert ready.exists()
        proc.send_signal(signal.SIGTERM)
        assert proc.wait(timeout=20) == 143
    assert done.exists()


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
        agp, "_run_forwarding", lambda argv, _env: cast("Any", seen).append(list(argv)) or 7
    )
    assert agp._reexec(["rehydrate"], "eu") == 7
    assert "bench-login-eu" in seen[0]


# ── the pure parts ───────────────────────────────────────────────────────


def test_parse_args_maps_each_bench_config_to_its_region() -> None:
    assert agp.parse_args(["rehydrate", "--config", "eu-bench"]) == (
        "rehydrate",
        "eu",
        agp.LEGS,
    )
    assert agp.parse_args(["cascade", "--config", "us-bench"]) == ("cascade", "us", agp.LEGS)
    key = agp.parse_args(["cascade", "--config", "us-bench", "--leg", "key"])
    assert key == ("cascade", "us", ("key",))


@pytest.mark.parametrize(
    "argv",
    [
        [],
        ["rehydrate"],
        ["revoke", "--config", "eu-bench"],
        ["rehydrate", "--config", "rediacc"],
        ["cascade", "--server", "eu-bench"],
        ["cascade", "--config", "eu-bench", "--leg", "both"],
        ["cascade", "--config", "eu-bench", "--leg"],
        ["rehydrate", "--config", "eu-bench", "--leg", "key"],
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
        (
            200,
            _result(content=[], isError=True, structuredContent={"code": "POLICY_DENIED"}),
            agp.POLICY,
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
    assert why == "tool error EXECUTOR_FAILED (%s)" % message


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
    # Both legs: a run of one leg can never stand for the check.
    assert agp.parse_args(run.argv[3:]) == (verb, "eu", agp.LEGS)
    (us,) = LT.expand(check, "bench", region="us")
    assert agp.parse_args(us.argv[3:]) == (verb, "us", agp.LEGS)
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


def test_the_second_sign_in_waits_for_a_new_window(monkeypatch):
    """Five sign-in steps a minute are allowed from one address; the member's come after the wait, never inside it."""
    order: list[object] = []

    def sign_in(*_a: object) -> object:
        order.append("sign-in")
        return object()

    monkeypatch.setattr(agp, "_sign_in", sign_in)
    member = {"code": "c", agp.login_bench.EMAIL_ENV: "m@example.test"}
    seat = agp._member_seat("https://bench.example.test", member, "eu", sleep=order.append)
    assert order == [agp.SIGN_IN_WINDOW_S, "sign-in"]
    assert agp.SIGN_IN_WINDOW_S > 60
    assert seat.code == "c"


# ── the member's join, and whom the passkey is for ───────────────────────


@pytest.mark.parametrize(("status", "said"), [(429, "too many tries, wait"), (400, "HTTP 400")])
def test_a_member_whose_reauth_is_refused_does_not_accept(status: int, said: str) -> None:
    fake = FakeBench()
    fake.members.discard("member-id")
    fake.reauth_status = status
    with pytest.raises(agp.ProofError, match=said) as caught:
        agp.invite(bench_of(fake))
    assert "654321" not in str(caught.value)
    assert "member-accept" not in fake.events


@pytest.mark.parametrize("name", ["", "operator@example.com", "Test persons", "Agent bench x"])
def test_no_passkey_is_made_for_an_org_that_is_no_agent_bench_org(name: str) -> None:
    fake = FakeBench()
    bench = bench_of(fake)
    bench.org_name = name
    with pytest.raises(agp.ProofError, match="made-up accounts") as caught:
        bench.enrol_passkey()
    assert caught.value.rc == 2
    assert fake.events == []
    assert not os.path.exists(fake.passkey_path)


def test_open_bench_names_the_org_and_gives_each_identity_its_own_authenticator(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    env = dict(zip(agp.MEMBER_NAMES, ("m@x", "p", "MFRGGZDFMZTWQ2LK", "RC1-M"), strict=True))
    env.update(
        {
            agp.login_bench.EMAIL_ENV: "o@x",
            agp.login_bench.PW_ENV: "p",
            agp.login_bench.TOTP_SEED_ENV: "JBSWY3DPEHPK3PXP",
            agp.bench_store.CODE_ENV: "RC1-O",
        }
    )
    state = {"orgId": ORG, "store": agp.cut(STORE)}
    monkeypatch.setattr(agp.bench_store, "read_state", lambda *_a: state)
    monkeypatch.setattr(agp.bench_store, "store_of", lambda *_a: STORE)
    orgs = [{"id": ORG, "name": "Agent bench"}]
    monkeypatch.setattr(agp.bench_store, "list_orgs", lambda _a: orgs)
    monkeypatch.setattr(agp.subprocess, "run", lambda *_a, **_k: None)
    monkeypatch.setattr(agp, "_sign_in", lambda *_a: object())
    monkeypatch.setattr(agp.time, "sleep", lambda _s: None)
    monkeypatch.setattr(agp, "_authenticator_code", lambda seed: "code of " + seed)
    bench = agp.open_bench("cascade", "eu", env)
    assert bench.org_name == "Agent bench"
    assert bench.owner_code is not None
    assert bench.owner_code() == "code of JBSWY3DPEHPK3PXP"
    assert bench.member_code is not None
    assert bench.member_code() == "code of MFRGGZDFMZTWQ2LK"
    orgs[0]["name"] = "Test persons"
    with pytest.raises(agp.ProofError, match="not an agent bench org"):
        agp.open_bench("cascade", "eu", env)
