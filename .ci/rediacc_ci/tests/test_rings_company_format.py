"""Release-format guard for the ring runner (agent/plans/PLAN-config-unlock-security.md box RG1, design E10): one `company_steps` call yields a company's account Worker row and its proxy row together, the account row migrates that company's own D1 through its own account config, and bench and the fast tier gate every production ring. A company therefore never runs a bundle and an executor of different formats. Nothing is deployed."""

from __future__ import annotations

import datetime
import pathlib

import pytest

from rediacc_ci.deploy import console_executor
from rediacc_ci.release import rings, rings_run

UTC = datetime.UTC
NOW = datetime.datetime(2026, 11, 11, 12, 0, tzinfo=UTC)


def company(name: str, cid: str) -> console_executor.CompanyTarget:
    return console_executor.CompanyTarget(
        name=name,
        company_id=cid,
        region="eu",
        domain="example.test",
        account_config=pathlib.Path("/x/workers/account/enterprise.%s.toml" % name),
        proxy_config=pathlib.Path("/x/workers/proxy/enterprise.%s.toml" % name),
    )


def steps_of(c: console_executor.CompanyTarget) -> tuple:
    return rings_run.company_steps(c, ring="canary", release_id="r1", previous="")


def row(steps: tuple, sid: str):
    found = [s for s in steps if s.id == sid]
    assert len(found) == 1, "%s rows: %d" % (sid, len(found))
    return found[0]


def flag(cmd: tuple[str, ...], name: str) -> str:
    return cmd[cmd.index(name) + 1]


def test_account_deploy_runs_deploy_account_over_the_companys_own_config() -> None:
    steps = steps_of(company("acme", "c1a"))
    cmd = row(steps, "account-deploy").argv
    assert "rediacc_ci.deploy.deploy_account" in cmd
    # deploy_account migrates the D1 its `--account-config` file names (deploy_account.py:546, :641).
    assert flag(cmd, "--account-config") == "/x/workers/account/enterprise.acme.toml"
    assert flag(cmd, "--company-id") == "c1a"
    assert "--proxy-config" not in cmd


def test_two_companies_name_different_account_configs() -> None:
    a = row(steps_of(company("acme", "c1a")), "account-deploy").argv
    b = row(steps_of(company("beta", "c2b")), "account-deploy").argv
    assert flag(a, "--account-config") != flag(b, "--account-config")
    assert flag(a, "--company-id") != flag(b, "--company-id")
    assert "acme" not in " ".join(b)


def test_account_and_proxy_rows_share_one_step_set_account_first() -> None:
    steps = steps_of(company("acme", "c1a"))
    ids = [s.id for s in steps]
    assert "account-deploy" in ids
    assert "proxy-deploy" in ids
    assert ids.index("account-deploy") < ids.index("proxy-deploy") < ids.index("executor-enable")
    proxy = row(steps, "proxy-deploy").argv
    assert "rediacc_ci.deploy.deploy_proxy" in proxy
    assert flag(proxy, "--proxy-config") == "/x/workers/proxy/enterprise.acme.toml"
    for s in steps:
        assert dict(s.env)["RINGS_COMPANY"] == "c1a"


def test_account_row_is_the_only_deploy_account_row() -> None:
    steps = steps_of(company("acme", "c1a"))
    holders = [s.id for s in steps if "rediacc_ci.deploy.deploy_account" in s.argv]
    assert holders == ["account-deploy"]


def test_bench_and_fast_precede_every_production_ring() -> None:
    assert rings.STAGES[:2] == ("bench", "fast")
    assert rings.STAGES[2:] == rings.COMPANY_RINGS
    assert rings.COMPANY_RINGS  # control: the slice the checks below walk is not empty


def test_decide_holds_company_rings_until_bench_then_fast() -> None:
    co = rings.Company(id="c1a", region="eu", machines=1)

    def decide(bench_done: bool, fast_at: datetime.datetime | None) -> rings.Decision:
        state = rings.State(version="1", bench_done=bench_done, fast_at=fast_at, companies=(co,))
        return rings.decide(state, NOW)

    first = decide(False, None)
    assert (first.action, first.ring) == ("wait", "bench")
    second = decide(True, None)
    assert (second.action, second.ring) == ("wait", "fast")
    soaking = decide(True, NOW)
    assert (soaking.action, soaking.ring) == ("wait", "fast")
    released = decide(True, NOW - datetime.timedelta(days=rings.SOAK_DAYS + 1))
    # Control: the same company deploys once both precede it, so the waits above came from the order.
    assert released.action == "deploy"
    assert released.ring in rings.COMPANY_RINGS


@pytest.mark.parametrize("name", ["acme", "beta"])
def test_company_argv_names_the_company_not_a_shared_region_config(name: str) -> None:
    argv = console_executor.company_argv(company(name, "c1a"))
    assert "--account-config" in argv
    assert name in flag(tuple(argv), "--account-config")
