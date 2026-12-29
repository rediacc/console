"""`rediacc_ci.core.terminal_question` against the route's own rule: off only with a passkey confirmation of the session, and only for the caller's organization."""

import json

import pytest

from rediacc_ci.core import terminal_question
from rediacc_ci.testrun import onprem_stack, start_account

EMAIL = "drill@example.com"


class _Server:
    """The two routes `turn_off` uses, as private/account/src/routes answers them (configs.ts, test.ts)."""

    def __init__(self, on: bool = True, test_mode: bool = True, sticks: bool = True) -> None:
        self.on = on
        self.test_mode = test_mode
        self.sticks = sticks
        self.method: str | None = None
        self.seen: list[str] = []

    def call(self, method: str, path: str, body: dict | None = None) -> tuple[int, str]:
        self.seen.append("%s %s" % (method, path))
        if path == "/test/elevate":
            if not self.test_mode:
                return 404, "404 Not Found"
            assert body is not None
            assert body["email"] == EMAIL
            self.method = body.get("method")
            return 200, '{"elevated": true}'
        if method == "PUT":
            assert body is not None
            if body["orgId"] != "org-1":
                return 409, '{"error": "another organization"}'
            if self.method != "passkey":
                return 403, '{"error": "This needs a passkey", "minimum": "passkey"}'
            self.on = body["on"] if self.sticks else self.on
        return 200, json.dumps({"orgId": "org-1", "on": self.on, "canManage": True})


def test_the_question_of_a_new_organization_goes_off() -> None:
    server = _Server()
    assert terminal_question.turn_off(server.call, EMAIL) is True
    assert server.on is False


def test_an_organization_without_the_question_is_left_alone() -> None:
    server = _Server(on=False)
    assert terminal_question.turn_off(server.call, EMAIL) is False
    assert server.seen == ["GET " + terminal_question.ROUTE]


def test_a_server_without_test_mode_refuses_the_step_by_name() -> None:
    server = _Server(test_mode=False)
    with pytest.raises(
        terminal_question.QuestionError, match="POST /test/elevate answered HTTP 404"
    ):
        terminal_question.turn_off(server.call, EMAIL)
    assert server.on is True


def test_a_question_that_stays_on_is_no_success() -> None:
    with pytest.raises(terminal_question.QuestionError, match="still on"):
        terminal_question.turn_off(_Server(sticks=False).call, EMAIL)


def test_the_on_premise_stack_turns_it_off_for_each_account_it_seeds(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    server = _Server()
    monkeypatch.setattr(start_account, "seed_and_mint", lambda _api, _opts: ("rdt_one", "sub-1"))
    monkeypatch.setattr(start_account.Api, "call", lambda _self, *args: server.call(*args))
    assert onprem_stack.Runtime().seed(1, EMAIL, {"one": ["config:enroll"]}) == ["rdt_one"]
    assert server.on is False
    refusing = _Server(test_mode=False)
    monkeypatch.setattr(start_account.Api, "call", lambda _self, *args: refusing.call(*args))
    with pytest.raises(onprem_stack.StackError, match="seeding %s failed" % EMAIL):
        onprem_stack.Runtime().seed(1, EMAIL, {"one": ["config:enroll"]})
