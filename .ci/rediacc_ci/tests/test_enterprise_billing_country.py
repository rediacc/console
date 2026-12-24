"""`enterprise country`, over an in-memory control database and a fake of the company's server (private/account/tests/integration/enterprise-bootstrap.test.ts holds the real one)."""

from __future__ import annotations

import json
import re

import pytest

from rediacc_ci import paths
from rediacc_ci.enterprise import billing_country, cli
from rediacc_ci.tests.test_enterprise_ai_credits import ACME, KEY, World


@pytest.fixture
def world():
    return World()


@pytest.fixture
def run(world, capsys):
    calls: list[tuple[str, dict]] = []

    def go(*argv, answer=None):
        def post(url, key, body):
            assert key == KEY
            calls.append((url, body))
            return answer or (200, {"country": body["country"], "aiOffered": True})

        try:
            rc = cli.country_main(["acme", *argv], context=world.context, post=post)
        except cli.EXPECTED_ERRORS as exc:
            capsys.readouterr()
            return 1, str(exc), calls
        done = capsys.readouterr()
        return rc, done.out + done.err, calls

    return go


def test_the_country_goes_to_the_companys_server_and_into_the_audit(world, run):
    rc, said, calls = run("--set", "DE", "--by", "Kim")
    assert rc == 0, said
    [(url, body)] = calls
    assert url.startswith("https://acme.")
    assert url.endswith("/account/api/v1/subscriptions/enterprise/billing-country")
    assert body == {"companyId": ACME, "country": "DE"}
    assert "billing country DE" in said
    assert "not offered" not in said
    [row] = world.rows()
    assert (row["actor"], row["action"]) == ("Kim", "billing-country")
    assert json.loads(row["detail"]) == {"country": "DE"}


def test_a_country_without_rediacc_ai_may_be_set_and_the_line_says_so(run):
    rc, said, _calls = run("--set", "HK", "--by", "Kim")
    assert rc == 0, said
    assert "Rediacc AI is not offered there" in said


@pytest.mark.parametrize("country", ["UK", "de", "DEU", "", "ZZ"])
def test_what_is_no_country_code_reaches_no_server(world, run, country):
    rc, said, calls = run("--set", country, "--by", "Kim")
    assert rc == 1
    assert "not a country code" in said
    assert calls == []
    assert world.rows() == []


def test_nobody_named_is_refused(run):
    rc, said, calls = run("--set", "DE", "--by", " ")
    assert (rc, calls) == (1, [])
    assert "--by" in said


@pytest.mark.parametrize(
    ("answer", "next_step"),
    [
        ((0, {}), "can be run again"),
        ((503, {"error": "Rediacc AI could not be told"}), "can be run again"),
        # Another try would be refused the same way.
        ((409, {"error": "The billing profile has a VAT number of FR"}), "settle that first"),
        ((200, {}), "can be run again"),
    ],
)
def test_a_country_the_server_did_not_take_is_not_recorded(world, run, answer, next_step):
    rc, said, _calls = run("--set", "DE", "--by", "Kim", answer=answer)
    assert rc == 1
    assert "did not take the country" in said
    assert next_step in said
    assert world.rows() == []


def test_the_verb_reaches_its_command(monkeypatch):
    asked: list = []

    def context():
        raise AssertionError("the verb builds its own context")

    def country_main(rest, *, context=None):
        asked.append((rest, context))
        return 7

    monkeypatch.setattr(cli, "country_main", country_main)
    assert cli.main(["country", "acme", "--set", "DE"], context=context) == 7
    assert asked == [(["acme", "--set", "DE"], context)]


def test_the_codes_are_the_ones_of_the_shared_file():
    """The two lists are apart, and the test beside the file names the same countries as refused (Kosovo has no code of ISO)."""
    offered = billing_country.offered()
    assert {"DE", "US", "GB", "PR", "TK", "CI"} <= offered
    assert len(offered) > 200
    assert not offered & billing_country.OTHERS
    test = paths.repo_root().joinpath(
        *billing_country.LIST_REL[:-1], "__tests__", "supported-countries.test.ts"
    )
    refused = re.search(r"'([A-Z ]{40,})'\.split\(' '\)", test.read_text(encoding="utf-8"))
    assert refused is not None
    assert set(refused.group(1).split()) == billing_country.OTHERS - {"XK"}
