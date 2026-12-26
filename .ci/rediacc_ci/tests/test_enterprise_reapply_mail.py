"""`enterprise reapply` keeps a company's contact and alerts recipients: `enterprise add` stores `--contact-email` and `--alerts-email` on the control row, and a reapply rebuilds the Request from that row, so its secrets push carries them rather than ROOT_EMAIL. A control database that predates the columns reapplies with both empty, which the secrets step turns into ROOT_EMAIL. Nothing reaches Cloudflare or bws."""

from __future__ import annotations

import pathlib
import sqlite3

from rediacc_ci import paths
from rediacc_ci.enterprise import onboarding, registry
from rediacc_ci.tests.test_enterprise_reapply import (
    CID,
    KEY,
    NAME,
    OWNER,
    T0,
    Recorder,
    World,
    _run,
)

CONTACT = "sales@acmecorp-mail.example"
ALERTS = "ops@acmecorp-mail.example"


def _added(world: World, contact_email: str = "", alerts_email: str = "") -> None:
    """The company as `enterprise add` leaves it: the control-row step run with the request's recipients, then every step marked done and the company active."""
    req = onboarding.Request(
        name=NAME,
        region="eu",
        owner=OWNER,
        storage_gb=100,
        allow_ips=("203.0.113.7",),
        max_machines=50,
        max_storage_gb=1024,
        contact_email=contact_email,
        alerts_email=alerts_email,
    )
    plan = onboarding.plan_for(req, CID)
    onboarding.write_control_row(
        onboarding.Context(plan=plan, query=world.query, details={}, now=T0)
    )
    db = world.dbs[plan.database]
    for step in onboarding.STEPS:
        detail = {"d1": "00000000-0000-4000-8000-000000000001", "configs": "d-1"}.get(step, "")
        db.execute(
            "INSERT INTO onboarding (company_id, step, status, detail, updated_at) VALUES (?,?,'done',?,?) "
            "ON CONFLICT(company_id, step) DO NOTHING",
            (CID, step, detail, T0),
        )
    db.execute("UPDATE companies SET state = 'active' WHERE id = ?", (CID,))
    db.commit()


def _reapplied_request(world: World) -> onboarding.Request:
    rec = Recorder()
    outcome, _lines = _run(world, rec, key=KEY)
    assert outcome.rc == 0, outcome.error
    assert rec.calls == ["secrets"]
    return rec.contexts[0].plan.request


def test_an_add_with_both_addresses_then_a_reapply_keeps_them():
    world = World()
    _added(world, contact_email=CONTACT, alerts_email=ALERTS)
    stored = world.rows("control-eu", "SELECT contact_email, alerts_email FROM companies")
    assert stored == [{"contact_email": CONTACT, "alerts_email": ALERTS}]
    req = _reapplied_request(world)
    assert (req.contact_email, req.alerts_email) == (CONTACT, ALERTS)


def test_an_add_without_the_addresses_stores_and_reapplies_them_empty():
    world = World()
    _added(world)
    stored = world.rows("control-eu", "SELECT contact_email, alerts_email FROM companies")
    assert stored == [{"contact_email": "", "alerts_email": ""}]
    req = _reapplied_request(world)
    assert (req.contact_email, req.alerts_email) == ("", "")


def _legacy_db() -> sqlite3.Connection:
    """A control database at 0001 alone: the companies table has no recipient columns."""
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.executescript((pathlib.Path(paths.repo_root()) / registry.MIGRATION_REL).read_text())
    return conn


def test_a_legacy_row_without_the_columns_reapplies_with_the_fallback():
    world = World()
    world.dbs = {db: _legacy_db() for db in world.dbs}
    world.seed()
    columns = {r["name"] for r in world.dbs["control-eu"].execute("PRAGMA table_info(companies)")}
    # Control: the row really lacks both columns, so the read must not name them.
    assert not {"contact_email", "alerts_email"} & columns
    req = _reapplied_request(world)
    assert (req.contact_email, req.alerts_email) == ("", "")
