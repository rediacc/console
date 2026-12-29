"""Tests for rediacc_ci.drills.delete_approval against a fake account server and a fake authenticator: no network, no node. The real server's side runs in `./run.sh drill backup`, legs l and q."""

from __future__ import annotations

import base64
import json
from typing import Any, cast

import pytest

from rediacc_ci.drills import delete_approval, lib
from rediacc_ci.well_known import ACCOUNT_DEV_PORT

STEP = {"pathKey": "account backup retention set", "params": {"keepLast": {"$plain": "1"}}}
REFUSAL = {"code": delete_approval.APPROVAL_REQUIRED, "step": STEP, "stepDigest": "digest"}
RECEIPT = {"requestId": "req-1", "digest": "digest"}
JAR = object()


class FakeDrill:
    """The calls of `lib.Drill` that the approver makes, with the answers of the account server."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, dict, bool, str]] = []
        self.refuse = ""
        self.receipt: dict | None = RECEIPT

    def gateway_port(self) -> str:
        return "4800"

    def session_email(self, jar: object, what: str) -> str:
        assert jar is JAR
        assert what
        return "a@b.c"

    def account_ensure_two_factor(self, jar: object, email: str) -> bool:
        assert (jar, email) == (JAR, "a@b.c")
        return True

    def account_totp_code(self, email: str) -> str:
        assert email == "a@b.c"
        return "123456"

    def note(self, _text: str) -> None:
        pass

    def account_call(
        self, method: str, path: str, body: dict, jar: object, token: str = ""
    ) -> tuple[int, str]:
        assert method == "POST"
        self.calls.append((path, body, jar is JAR, token))
        if self.refuse and path.endswith(self.refuse):
            return 403, '{"error": "no"}'
        answers = {
            "/configs/passkey/register": {"challenge": "c", "rp": {"id": "localhost"}},
            "/configs/setup": {"storeId": "s"},
            "/action-requests": {"request": {"id": "req-1"}},
            "/action-requests/req-1/challenge": {"nonce": "n", "options": {"challenge": "x"}},
            "/action-requests/req-1/decide": {"request": {}},
            "/action-requests/req-1/poll": {"status": "consumed", "receipt": self.receipt},
        }
        return 200, json.dumps(answers[path])

    def body(self, path: str) -> dict:
        return next(body for at, body, _jar, _token in self.calls if at == path)


def _authenticator(request: dict) -> dict:
    answers: dict[str, dict] = {
        "enrol": {"passkey": {"credentialId": "cred", "jwk": {}}, "registration": {"id": "cred"}},
        "raise": {"command": "rdc words", "pollSecret": "secret", "pollVerifier": "verifier"},
        "sign": {"assertion": {"id": "cred"}},
    }
    if request["mode"] != "raise":
        assert request["origin"] == "http://localhost:%s" % ACCOUNT_DEV_PORT
    return answers[request["mode"]]


def _approver(drill: FakeDrill) -> delete_approval.DeleteApprover:
    return delete_approval.DeleteApprover(cast("Any", drill), cast("Any", JAR), _authenticator)


def test_a_receipt_is_the_answer_to_an_approval_of_the_refused_step() -> None:
    drill = FakeDrill()
    value = _approver(drill).receipt(json.dumps(REFUSAL), "token-1")
    assert json.loads(base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))) == RECEIPT
    assert "=" not in value
    raised = drill.body("/action-requests")
    assert (raised["step"], raised["stepDigest"]) == (STEP, "digest")
    assert raised["summary"]["command"] == "rdc words"
    decided = drill.body("/action-requests/req-1/decide")
    assert decided == {"decision": "approve", "nonce": "n", "assertion": {"id": "cred"}}
    assert drill.body("/action-requests/req-1/poll") == {"pollSecret": "secret"}
    # The one who wants to delete asks; everything else is the person's own session.
    assert [(path, jar, token) for path, _b, jar, token in drill.calls if token] == [
        ("/action-requests", False, "token-1")
    ]


def test_the_passkey_is_enrolled_once_with_a_fresh_code() -> None:
    drill = FakeDrill()
    approver = _approver(drill)
    for _ in range(2):
        approver.receipt(json.dumps(REFUSAL), "t")
    called = [path for path, _b, _j, _t in drill.calls]
    assert called.count("/configs/setup") == 1
    assert called.count("/action-requests") == 2
    setup = drill.body("/configs/setup")
    assert setup["code"] == "123456"
    assert setup["passkeyRegistration"] == {"id": "cred"}
    assert [slot["kdfParams"]["credentialId"] for slot in setup["slots"]] == ["cred"]


@pytest.mark.parametrize(
    "answer",
    [
        '{"policies": []}',
        "not json",
        '{"code": "OTHER"}',
        json.dumps({"code": delete_approval.APPROVAL_REQUIRED}),
    ],
)
def test_an_answer_that_asks_for_no_approval_is_not_approved(answer: str) -> None:
    drill = FakeDrill()
    with pytest.raises(lib.GatewayError, match="names no step to approve"):
        _approver(drill).receipt(answer, "t")
    assert drill.calls == []


@pytest.mark.parametrize("step", ["/setup", "/action-requests", "/decide"])
def test_a_refused_step_of_the_approval_raises_by_name(step: str) -> None:
    drill = FakeDrill()
    drill.refuse = step
    with pytest.raises(lib.GatewayError, match=r"was refused \(403\)"):
        _approver(drill).receipt(json.dumps(REFUSAL), "t")


def test_an_approval_without_a_receipt_raises() -> None:
    drill = FakeDrill()
    drill.receipt = None
    with pytest.raises(lib.GatewayError, match="gave no receipt"):
        _approver(drill).receipt(json.dumps(REFUSAL), "t")
