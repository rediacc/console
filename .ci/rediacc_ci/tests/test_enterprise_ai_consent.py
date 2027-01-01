"""`enterprise ai-consent`, over an in-memory control database and a fake of the company's server (private/account/tests/integration/ai-consent-by-us.test.ts holds the real one)."""

from __future__ import annotations

import json
import re

import pytest

from rediacc_ci import paths
from rediacc_ci.enterprise import ai_consent, cli
from rediacc_ci.tests.test_enterprise_ai_credits import ACME, KEY, World

ENDED = "2026-12-25T06:00:00.000Z"
ASKED = ("--withdraw", "--asked-by", "kim@acme.example", "--reason", "Mail of 2026-12-25")
DETAIL = {"asked_by": "kim@acme.example", "reason": "Mail of 2026-12-25"}


@pytest.fixture
def world():
    return World()


@pytest.fixture
def run(world, capsys):
    calls: list[tuple[str, dict]] = []

    def go(*argv, answer=(200, {"withdrawn": True, "endedAt": ENDED})):
        def post(url, key, body):
            assert key == KEY
            # What we are about to do is on record before the server hears of it.
            assert world.rows()[-1]["action"] == ai_consent.ASKED
            calls.append((url, body))
            return answer

        try:
            rc = cli.ai_consent_main(["acme", *argv], context=world.context, post=post)
        except cli.EXPECTED_ERRORS as exc:
            capsys.readouterr()
            return 1, str(exc), calls
        done = capsys.readouterr()
        return rc, done.out + done.err, calls

    return go


def rows(world) -> list[tuple[str, str, dict]]:
    return [(r["actor"], r["action"], json.loads(r["detail"])) for r in world.rows()]


def test_the_withdrawal_goes_to_the_companys_server_and_into_the_audit(world, run):
    rc, said, calls = run(*ASKED, "--by", "Alex")
    assert rc == 0, said
    [(url, body)] = calls
    assert url.startswith("https://acme.")
    assert url.endswith("/account/api/v1/subscriptions/enterprise/ai-consent/withdraw")
    assert body == {
        "companyId": ACME,
        "askedBy": DETAIL["asked_by"],
        "reason": DETAIL["reason"],
    }
    assert "is withdrawn" in said
    assert "answer kim@acme.example" in said
    assert rows(world) == [
        ("Alex", ai_consent.ASKED, DETAIL),
        ("Alex", ai_consent.WITHDRAWN, {**DETAIL, "ended_at": ENDED}),
    ]


@pytest.mark.parametrize(
    ("ended", "words"), [(ENDED, "ended on %s" % ENDED), (None, "never gave one")]
)
def test_where_none_stands_the_line_says_when_it_ended(world, run, ended, words):
    answer = (200, {"withdrawn": False, "endedAt": ended})
    rc, said, _calls = run(*ASKED, "--by", "Alex", answer=answer)
    assert rc == 0, said
    assert words in said
    assert [action for _who, action, _d in rows(world)] == [ai_consent.ASKED, ai_consent.NONE]


@pytest.mark.parametrize("answer", [(0, {}), (500, {"error": "down"}), (200, {})])
def test_an_answer_that_confirms_nothing_leaves_the_ask_open(world, run, answer):
    rc, said, _calls = run(*ASKED, "--by", "Alex", answer=answer)
    assert rc == 1
    assert "not confirmed" in said
    assert [action for _who, action, _d in rows(world)] == [ai_consent.ASKED]


@pytest.mark.parametrize(
    ("argv", "word"),
    [
        (("--withdraw", "--asked-by", " ", "--reason", "Mail", "--by", "A"), "--asked-by"),
        (("--withdraw", "--asked-by", "Kim", "--reason", "x", "--by", "A"), "--reason"),
        (("--withdraw", "--asked-by", "Kim", "--reason", "x" * 501, "--by", "A"), "--reason"),
        ((*ASKED, "--by", " "), "--by"),
    ],
)
def test_who_asked_why_and_who_does_it_are_needed(world, run, argv, word):
    rc, said, calls = run(*argv)
    assert (rc, calls, world.rows()) == (1, [], [])
    assert word in said


def test_it_can_only_withdraw(run):
    rc, _said, calls = run(*ASKED[1:], "--by", "Alex")
    assert (rc, calls) == (cli.EXIT_USAGE, [])


def test_the_limits_are_the_servers():
    text = (paths.repo_root() / "private/account/src/routes/root-ai-consent.ts").read_text("utf-8")
    found = re.findall(r"(\w+): z\.string\(\)\.trim\(\)\.min\((\d+)\)\.max\((\d+)\)", text)
    names = {"askedBy": "asked-by", "reason": "reason"}
    assert {names[n]: (int(a), int(b)) for n, a, b in found} == ai_consent.LIMITS
