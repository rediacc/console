"""The company's contact and alerts recipients at onboarding: `enterprise add --contact-email/--alerts-email` reach `secrets.Company`, a bad address is refused before any step runs, and an unset one leaves the Company field empty so the secrets step mails ROOT_EMAIL. Nothing reaches bws or Cloudflare."""

from __future__ import annotations

import types

import pytest

from rediacc_ci.enterprise import cli, onboarding, secrets
from rediacc_ci.tests.test_enterprise_add import World, _ctx, _req


def _secrets_step_company(**kw) -> secrets.Company:
    seen: list[secrets.Company] = []

    def provision(company: secrets.Company):
        seen.append(company)
        return types.SimpleNamespace(created=[], reused=[], pushed=[])

    onboarding.live_actions(runner=None, provision=provision)["secrets"](_ctx(World(), **kw))
    assert len(seen) == 1
    return seen[0]


def test_the_secrets_step_hands_the_company_its_contact_and_alerts_recipients():
    company = _secrets_step_company(
        contact_email="sales@acme.example", alerts_email="ops@acme.example"
    )
    assert company.contact_email == "sales@acme.example"
    assert company.alerts_email == "ops@acme.example"


def test_the_secrets_step_leaves_both_recipients_empty_when_the_request_names_none():
    company = _secrets_step_company()
    assert (company.contact_email, company.alerts_email) == ("", "")


@pytest.mark.parametrize("flag", ["contact_email", "alerts_email"])
def test_check_request_refuses_a_recipient_that_is_not_a_mail_address(flag):
    with pytest.raises(onboarding.OnboardingError, match="--%s" % flag.replace("_", "-")):
        onboarding.check_request(_req(**{flag: "ops at acme"}))


def test_check_request_admits_both_recipients():
    onboarding.check_request(
        _req(contact_email="sales@acme.example", alerts_email="ops@acme.example")
    )


def _add_argv(*extra: str) -> list[str]:
    return [
        "acme",
        "--region",
        "eu",
        "--owner",
        "owner@acme.example",
        "--country",
        "EE",
        "--storage-gb",
        "100",
        "--max-machines",
        "50",
        "--max-storage-gb",
        "1024",
        *extra,
    ]


def _added(argv: list[str]) -> onboarding.Request:
    seen: list[onboarding.Request] = []

    def add(req, opts):
        del opts
        seen.append(req)
        return onboarding.Outcome(0, "", (), "")

    assert cli.add_main(argv, add=add) == 0
    return seen[0]


def test_add_passes_the_mail_flags_into_the_request():
    req = _added(
        _add_argv("--contact-email", "sales@acme.example", "--alerts-email", "ops@acme.example")
    )
    assert (req.contact_email, req.alerts_email) == ("sales@acme.example", "ops@acme.example")


def test_add_without_the_mail_flags_leaves_both_recipients_empty():
    req = _added(_add_argv())
    assert (req.contact_email, req.alerts_email) == ("", "")


def test_the_add_usage_names_both_mail_flags():
    doc = cli.__doc__ or ""
    block = doc[doc.index("./run.sh enterprise add") : doc.index("./run.sh enterprise reapply")]
    assert "--contact-email" in block
    assert "--alerts-email" in block
