"""The Enterprise company probe (agent/plans/PLAN-cloud-inventory.md DI16): a 500 company posts red, the expected 401 portal answer posts green, no output carries a company label, and an unreadable registry exits 2."""

from __future__ import annotations

from typing import TYPE_CHECKING

from rediacc_ci import well_known
from rediacc_ci.deploy import account_api_smoke
from rediacc_ci.enterprise import company_probe, configs

if TYPE_CHECKING:
    import pytest

ACME_ID = "c0123456789abcdef"
BETA_ID = "cfedcba9876543210"
GAMMA_ID = "c1111111111111111"


def _row(name: str, company_id: str, state: str = "active", region: str = "eu") -> dict:
    return {"id": company_id, "name": name, "region": region, "state": state, "unlisted": 0}


class FakeWorld:
    """A registry of two regions and a fetch that answers per host."""

    def __init__(self, rows: list[dict], answers: dict[str, dict[str, int]] | None = None):
        self.rows = rows
        self.answers = answers or {}
        self.posts: list[tuple[str, str, str]] = []
        self.fetched: list[str] = []

    def query(self, database: str, _sql: str, _params: list) -> list[dict]:
        region = database.removeprefix("control-")
        return [r for r in self.rows if r["region"] == region]

    def fetch(self, url: str) -> tuple[int, str]:
        self.fetched.append(url)
        host = url.split("/")[2]
        path = url.split(host, 1)[1]
        statuses = self.answers.get(host, {})
        default = {
            "/account/api/v1/health": 200,
            "/account/api/v1/.well-known/server-info": 200,
            "/account/api/v1/portal/me": 401,
            "/account/api/v1/telemetry/config": 200,
        }
        return statuses.get(path, default[path]), "body-of-%s" % host

    def post(self, source: str, state: str, detail: str) -> int:
        self.posts.append((source, state, detail))
        return 0


def _run(world: FakeWorld, argv: list[str] | None = None) -> int:
    return company_probe.main(
        ["--attempts", "1", *(argv or [])],
        query=world.query,
        post=world.post,
        fetch=world.fetch,
        sleep=lambda _s: None,
    )


def _host(name: str) -> str:
    return "%s.%s" % (name, well_known.PRODUCT_DOMAIN)


def test_a_500_company_posts_red_and_a_401_portal_posts_green(
    capsys: pytest.CaptureFixture,
) -> None:
    world = FakeWorld(
        [_row("acme", ACME_ID), _row("beta", BETA_ID, region="us")],
        {_host("beta"): {"/account/api/v1/portal/me": 500}},
    )
    assert _run(world) == 0
    posts = {s: (st, d) for s, st, d in world.posts}
    assert posts[company_probe.source_for(ACME_ID)][0] == "green"
    assert posts[company_probe.source_for(BETA_ID)][0] == "red"
    assert "portal-me answered 500, expected 401" in posts[company_probe.source_for(BETA_ID)][1]
    assert posts[company_probe.LIVENESS_SOURCE][0] == "green"
    out = capsys.readouterr()
    assert "1 red" in out.out


def test_no_post_and_no_output_carries_a_company_label(capsys: pytest.CaptureFixture) -> None:
    world = FakeWorld([_row("acme", ACME_ID)], {_host("acme"): {"/account/api/v1/health": 500}})
    assert _run(world) == 0
    out = capsys.readouterr()
    everything = repr(world.posts) + out.out + out.err
    assert "acme" not in everything
    assert ACME_ID not in everything
    assert company_probe.source_for(ACME_ID) == "enterprise-" + configs.company_key(ACME_ID)
    assert len(configs.company_key(ACME_ID)) == 8


def test_only_active_companies_are_probed() -> None:
    world = FakeWorld(
        [
            _row("acme", ACME_ID),
            _row("beta", BETA_ID, state="suspended"),
            _row("gamma", GAMMA_ID, state="removed"),
        ]
    )
    assert _run(world) == 0
    assert {u.split("/")[2] for u in world.fetched} == {_host("acme")}
    assert [s for s, _st, _d in world.posts] == [
        company_probe.source_for(ACME_ID),
        company_probe.LIVENESS_SOURCE,
    ]


def test_an_unreadable_registry_exits_2_and_posts_nothing(capsys: pytest.CaptureFixture) -> None:
    world = FakeWorld([_row("acme", ACME_ID)])

    def broken(database: str, sql: str, params: list) -> list[dict]:
        if database == "control-us":
            raise OSError("boom acme")
        return world.query(database, sql, params)

    rc = company_probe.main(
        ["--attempts", "1"], query=broken, post=world.post, fetch=world.fetch, sleep=lambda _s: None
    )
    assert rc == 2
    assert world.posts == []
    err = capsys.readouterr().err
    assert "us" in err
    assert "acme" not in err


def test_a_failed_post_exits_1() -> None:
    world = FakeWorld([_row("acme", ACME_ID)])
    rc = company_probe.main(
        ["--attempts", "1"],
        query=world.query,
        post=lambda *_a: 1,
        fetch=world.fetch,
        sleep=lambda _s: None,
    )
    assert rc == 1


def test_an_unreachable_host_is_red_with_status_0() -> None:
    world = FakeWorld([_row("acme", ACME_ID)])
    rc = company_probe.main(
        ["--attempts", "1"],
        query=world.query,
        post=world.post,
        fetch=lambda _u: (0, "OSError: down"),
        sleep=lambda _s: None,
    )
    assert rc == 0
    source, state, detail = world.posts[0]
    assert (source, state) == (company_probe.source_for(ACME_ID), "red")
    assert "answered 0" in detail
    assert "OSError" not in detail


def test_bad_arguments_exit_2() -> None:
    world = FakeWorld([])
    assert _run(world, ["--attempts", "0"]) == 2


def test_the_verdict_counts_probes() -> None:
    ok = [
        account_api_smoke.Outcome("health", "/h", 200, 200, 1, True, ""),
        account_api_smoke.Outcome("portal-me", "/p", 401, 401, 1, True, ""),
    ]
    assert company_probe.verdict(ok) == ("green", "2 probes ok")


class Mailer:
    def __init__(self) -> None:
        self.calls: list[tuple] = []

    def __call__(self, *args: object, **_kw: object) -> dict:
        self.calls.append(args)
        return {"sent": True}


def _smoke(world: FakeWorld, mailer: Mailer, *extra: str) -> int:
    return company_probe.main(
        [
            "--release-smoke",
            "--company",
            "acme",
            "--company-id",
            ACME_ID,
            "--region",
            "eu",
            "--attempts",
            "1",
            *extra,
        ],
        fetch=world.fetch,
        sleep=lambda _s: None,
        notify=mailer,
    )


def test_the_release_smoke_is_green_without_mail(capsys: pytest.CaptureFixture) -> None:
    world, mailer = FakeWorld([]), Mailer()
    assert _smoke(world, mailer) == 0
    assert mailer.calls == []
    assert "acme" not in capsys.readouterr().out


def test_a_red_release_smoke_mails_once_masked_and_exits_1(capsys: pytest.CaptureFixture) -> None:
    world = FakeWorld([], {_host("acme"): {"/account/api/v1/telemetry/config": 500}})
    mailer = Mailer()
    assert _smoke(world, mailer) == 1
    assert len(mailer.calls) == 1
    region, route, status, excerpt, rollback = mailer.calls[0]
    assert (route, status, excerpt) == ("telemetry-config", 500, "")
    assert "acme" not in repr(mailer.calls)
    assert configs.company_key(ACME_ID) in region
    assert "No automatic rollback" in rollback
    out = capsys.readouterr()
    assert "acme" not in out.out + out.err


def test_a_release_smoke_without_its_company_is_a_bad_argument() -> None:
    mailer = Mailer()
    rc = company_probe.main(["--release-smoke"], notify=mailer)
    assert rc == 2
    assert mailer.calls == []
