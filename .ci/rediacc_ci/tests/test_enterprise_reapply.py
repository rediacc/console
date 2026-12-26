"""`./run.sh enterprise reapply <key>` (worklist #70f9e920): an existing company's converge steps run again from its stored control row. Nothing here reaches Cloudflare, bws or AWS."""

from __future__ import annotations

import json
import sqlite3
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.enterprise import cli, onboarding, reapply, registry, secrets
from rediacc_ci.housekeeping import cf_inventory

if TYPE_CHECKING:
    import argparse

T0 = "2026-11-29T00:00:00Z"
CID = "c00000000000000a1"
NAME = "acmecorp"
OWNER = "owner@acmecorp-mail.example"
D1 = "00000000-0000-4000-8000-000000000001"
KEY = cf_inventory.company_id_key(CID)


def _db() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.executescript(registry.migration_sql())
    return conn


class World:
    """Every production control database as in-memory sqlite; `writes` counts every statement that is not a SELECT."""

    def __init__(self) -> None:
        self.dbs = {db: _db() for db in registry.databases(False).values()}
        self.writes: list[str] = []

    def query(self, database, sql, params):
        if not sql.lstrip().upper().startswith("SELECT"):
            self.writes.append(sql)
        cur = self.dbs[database].execute(sql, params)
        rows = [dict(r) for r in cur.fetchall()]
        self.dbs[database].commit()
        return rows

    def rows(self, database, sql):
        return [dict(r) for r in self.dbs[database].execute(sql).fetchall()]

    def seed(
        self,
        cid: str = CID,
        name: str = NAME,
        region: str = "eu",
        state: str = "active",
        allow_ips: str = '["203.0.113.7"]',
        steps: tuple[str, ...] = onboarding.STEPS,
        digest: str = "d-1",
    ) -> None:
        db = self.dbs[registry.control_database(region)]
        db.execute(
            "INSERT INTO companies (id, name, region, state, unlisted, created_at, updated_at) VALUES (?,?,?,?,0,?,?)",
            (cid, name, region, state, T0, T0),
        )
        db.execute(
            "INSERT INTO scope (company_id, subscription_id, renewal_host, max_machines, max_storage_gb, max_expiry_days, allow_ips) "
            "VALUES (?,?,?,?,?,?,?)",
            (cid, "sub", "%s.example" % name, 50, 1024, 400, allow_ips),
        )
        for step in steps:
            detail = {"d1": D1, "configs": digest}.get(step, "")
            db.execute(
                "INSERT INTO onboarding (company_id, step, status, detail, updated_at) VALUES (?,?,'done',?,?)",
                (cid, step, detail, T0),
            )
        db.commit()


class Recorder:
    def __init__(self, digest: str = "d-1", fail: str = "") -> None:
        self.digest = digest
        self.fail = fail
        self.calls: list[str] = []
        self.contexts: list[onboarding.Context] = []

    def actions(self) -> dict:
        def make(step):
            def act(ctx):
                self.calls.append(step)
                self.contexts.append(ctx)
                if step == self.fail:
                    raise onboarding.OnboardingError(
                        "company %s: %s broke on account-%s"
                        % (ctx.plan.company_id, step, ctx.plan.name)
                    )
                return self.digest if step == "configs" else ""

            return act

        acts = {step: make(step) for step in onboarding.STEPS}
        acts[onboarding.CONFIGS_DIGEST] = lambda _ctx: self.digest
        return acts


def _run(world, rec, key=KEY, **kw):
    lines: list[str] = []
    outcome = reapply.run(
        key, query=world.query, actions=rec.actions(), now=lambda: T0, out=lines.append, **kw
    )
    return outcome, lines


def _no_identity(text: str) -> None:
    assert NAME not in text.lower()
    assert OWNER not in text
    assert CID not in text


# --- the key -------------------------------------------------------------------


@pytest.mark.parametrize("key", [KEY, CID, KEY.upper()])
def test_reapply_by_key_reads_the_stored_row_and_runs_secrets_only(key):
    world = World()
    world.seed()
    rec = Recorder()
    outcome, lines = _run(world, rec, key=key)
    assert outcome.rc == 0, outcome.error
    assert outcome.company_id == KEY
    assert rec.calls == ["secrets"]
    plan = rec.contexts[0].plan
    assert (plan.name, plan.region, plan.company_id) == (NAME, "eu", CID)
    assert plan.request.allow_ips == ("203.0.113.7",)
    assert rec.contexts[0].details["d1"] == D1
    assert any("reapplied, 1 step" in line for line in lines)
    audit = world.rows("control-eu", "SELECT actor, action, detail FROM audit")
    assert [(a["actor"], a["action"]) for a in audit] == [(reapply.ACTOR, "reapply")]
    assert json.loads(audit[0]["detail"])["steps"] == ["secrets"]


def test_a_drifted_config_runs_configs_secrets_deploy_in_order_and_records_the_digest():
    world = World()
    world.seed(digest="d-old")
    rec = Recorder(digest="d-new")
    outcome, lines = _run(world, rec)
    assert outcome.rc == 0, outcome.error
    assert rec.calls == list(onboarding.CONVERGE_STEPS) == ["configs", "secrets", "deploy"]
    assert outcome.changed == onboarding.CONVERGE_STEPS
    assert any("configs drifted" in line for line in lines)
    recorded = world.rows("control-eu", "SELECT detail FROM onboarding WHERE step = 'configs'")
    assert recorded == [{"detail": "d-new"}]
    # converged: the next reapply is secrets only again
    rec.calls.clear()
    assert _run(world, rec)[0].changed == ("secrets",)


def test_deploy_flag_runs_every_converge_step_without_drift():
    world = World()
    world.seed()
    rec = Recorder()
    outcome, _ = _run(world, rec, deploy=True)
    assert outcome.rc == 0, outcome.error
    assert rec.calls == list(onboarding.CONVERGE_STEPS)


def test_a_checkout_that_is_not_the_release_deploys_nothing_and_may_still_push_secrets():
    world = World()
    world.seed(digest="d-old")
    rec = Recorder(digest="d-new")
    for kw in ({}, {"deploy": True}):
        outcome, _ = _run(world, rec, no_release="this checkout is not at v5.0.0", **kw)
        assert outcome.rc == 1
        assert "would deploy" in outcome.error
        assert "not at v5.0.0" in outcome.error
    assert rec.calls == []
    assert _run(world, Recorder(digest="d-old"), no_release="x")[0].changed == ("secrets",)


def test_an_unknown_key_is_refused():
    world = World()
    world.seed()
    rec = Recorder()
    outcome, _ = _run(world, rec, key="deadbeef")
    assert outcome.rc == 1
    assert "no company matches key deadbeef" in outcome.error
    assert rec.calls == []


def test_an_ambiguous_key_is_refused(monkeypatch):
    world = World()
    world.seed()
    world.seed(cid="c00000000000000b2", name="othercorp", region="us")
    monkeypatch.setattr(cf_inventory, "company_id_key", lambda _cid: "abcd1234")
    rec = Recorder()
    outcome, _ = _run(world, rec, key="abcd1234")
    assert outcome.rc == 1
    assert "ambiguous" in outcome.error
    assert "2 companies" in outcome.error
    assert rec.calls == []
    assert not [w for w in world.writes if "audit" in w or "onboarding" in w]


def test_a_removed_company_named_by_its_full_id_is_refused_without_echoing_the_id():
    """Review ac2f54ca.3: the removed-company refusal echoed the full id the operator typed."""
    world = World()
    world.seed(state="removed")
    outcome, _ = _run(world, Recorder(), key=CID)
    assert outcome.rc == 1
    assert "is removed" in outcome.error
    _no_identity(outcome.error)


def test_a_removed_or_onboarding_company_is_refused():
    world = World()
    world.seed(state="removed")
    outcome, _ = _run(world, Recorder())
    assert outcome.rc == 1
    assert "is removed" in outcome.error
    world = World()
    world.seed(state="onboarding", steps=("control-row", "d1"))
    rec = Recorder()
    outcome, _ = _run(world, rec)
    assert outcome.rc == 1
    assert "enterprise add" in outcome.error
    assert rec.calls == []


def test_a_company_whose_add_never_deployed_is_refused():
    world = World()
    world.seed(steps=("control-row", "d1", "configs"))
    rec = Recorder()
    outcome, _ = _run(world, rec)
    assert outcome.rc == 1
    assert "has not finished deploy" in outcome.error
    assert rec.calls == []


def test_dry_run_writes_nothing_and_runs_no_step():
    world = World()
    world.seed(digest="d-old")
    before = len(world.writes)
    rec = Recorder(digest="d-new")
    outcome, lines = _run(world, rec, dry_run=True)
    assert outcome.rc == 0, outcome.error
    assert outcome.changed == ()
    assert rec.calls == []
    assert len(world.writes) == before
    assert lines == [
        "company %s: would run configs, secrets, deploy (configs drifted); dry run, nothing written"
        % KEY
    ]
    # control: the same call without dry_run writes
    _run(world, rec)
    assert len(world.writes) > before


def test_a_failed_step_is_recorded_masked_and_stops_the_run():
    world = World()
    world.seed(digest="d-old")
    rec = Recorder(digest="d-new", fail="secrets")
    outcome, lines = _run(world, rec)
    assert outcome.rc == 1
    assert rec.calls == ["configs", "secrets"]
    assert outcome.changed == ("configs",)
    _no_identity(outcome.error)
    assert KEY in outcome.error
    row = world.rows("control-eu", "SELECT status, detail FROM onboarding WHERE step = 'secrets'")[
        0
    ]
    assert row["status"] == "failed"
    _no_identity(row["detail"])
    for line in lines:
        _no_identity(line)


def test_nothing_printed_names_the_company_or_owner(capsys):
    world = World()
    world.seed(digest="d-old")

    def run(opts: argparse.Namespace) -> onboarding.Outcome:
        return reapply.run(
            opts.key,
            query=world.query,
            actions=Recorder(digest="d-new", fail="deploy").actions(),
            deploy=opts.deploy,
            dry_run=opts.dry_run,
            now=lambda: T0,
        )

    assert cli.reapply_main([KEY, "--dry-run"], run=run) == 0
    assert cli.reapply_main([KEY, "--bao-path", "p"], run=run) == 1
    assert cli.reapply_main(["deadbeef", "--bao-path", "p"], run=run) == 1
    got = capsys.readouterr()
    for text in (got.out, got.err):
        _no_identity(text)
    assert KEY in got.out
    assert "would run" in got.out
    assert "step deploy failed" in got.err
    assert "no company matches" in got.err


def test_the_cli_refuses_a_live_reapply_without_the_bao_path(capsys):
    def never(_opts):
        raise AssertionError("ran without --bao-path")

    assert cli.reapply_main([KEY], run=never) == cli.EXIT_USAGE
    assert "--bao-path" in capsys.readouterr().err
    assert cli.reapply_main([], run=never) == cli.EXIT_USAGE


def test_the_cli_routes_reapply_and_lists_it_in_the_usage():
    assert "enterprise reapply <key>" in cli.USAGE
    assert cli.main(["reapply", "--help"]) == 0


def test_the_add_records_its_allowlist_in_the_scope_row():
    """Reapply renders the configs from `scope.allow_ips`, so the add's `--allow-ip` list must land there."""
    world = World()
    req = onboarding.Request(
        name=NAME,
        region="eu",
        owner=OWNER,
        storage_gb=10,
        allow_ips=("203.0.113.7", "198.51.100.0/24"),
        max_machines=5,
        max_storage_gb=100,
    )
    plan = onboarding.plan_for(req, CID)
    onboarding.write_control_row(
        onboarding.Context(plan=plan, query=world.query, details={}, now=T0)
    )
    stored = world.rows("control-eu", "SELECT allow_ips FROM scope")[0]["allow_ips"]
    assert json.loads(stored) == ["203.0.113.7", "198.51.100.0/24"]
    assert reapply.stored_allow_ips(world.query, "control-eu", CID, KEY) == (
        "203.0.113.7",
        "198.51.100.0/24",
    )


# --- an empty stored allowlist (review finding ac2f54ca.1) -----------------------


def test_an_empty_allowlist_with_drifted_configs_is_refused_and_runs_nothing():
    """A company added before the add stored --allow-ip reads back [], and a configs redeploy would drop its restriction."""
    world = World()
    world.seed(digest="d-old", allow_ips="[]")
    rec = Recorder(digest="d-new")
    outcome, _ = _run(world, rec)
    assert outcome.rc == 1
    assert "stored allowlist is empty" in outcome.error
    assert "--empty-allowlist" in outcome.error
    assert rec.calls == []
    _no_identity(outcome.error)


def test_an_empty_allowlist_with_deploy_asked_is_refused():
    world = World()
    world.seed(allow_ips="[]")
    rec = Recorder()
    outcome, _ = _run(world, rec, deploy=True)
    assert outcome.rc == 1
    assert rec.calls == []


def test_an_empty_allowlist_refusal_comes_before_the_dry_run_plan():
    """Review 5b7e2f4d.2: the refusal sits before the dry-run branch, so a dry run of a run that could not go ahead is refused (rc 1, no plan printed)."""
    world = World()
    world.seed(digest="d-old", allow_ips="[]")
    rec = Recorder(digest="d-new")
    outcome, lines = _run(world, rec, dry_run=True)
    assert outcome.rc == 1
    assert "stored allowlist is empty" in outcome.error
    assert lines == []
    assert rec.calls == []
    # control: confirmed, the same dry run prints its plan and writes nothing
    outcome, lines = _run(world, Recorder(digest="d-new"), dry_run=True, empty_allowlist=True)
    assert outcome.rc == 0
    assert any("would run" in line for line in lines)


def test_an_empty_allowlist_confirmed_runs_the_converge_steps():
    world = World()
    world.seed(digest="d-old", allow_ips="[]")
    rec = Recorder(digest="d-new")
    outcome, _ = _run(world, rec, empty_allowlist=True)
    assert outcome.rc == 0, outcome.error
    assert rec.calls == list(onboarding.CONVERGE_STEPS)


def test_an_empty_allowlist_without_a_configs_run_still_pushes_secrets():
    """No drift and no --deploy: only secrets run, so nothing is redeployed and the empty list changes nothing."""
    world = World()
    world.seed(allow_ips="[]")
    rec = Recorder()
    outcome, _ = _run(world, rec)
    assert outcome.rc == 0, outcome.error
    assert rec.calls == ["secrets"]


# --- a failed deploy is retried (worklist #55dfdeff) ----------------------------


def _fail_deploy(world, region="eu"):
    world.dbs[registry.control_database(region)].execute(
        "UPDATE onboarding SET status = 'failed', detail = 'migration guard refused' WHERE step = 'deploy'"
    )
    world.dbs[registry.control_database(region)].commit()


def test_an_active_company_whose_last_deploy_failed_is_redeployed():
    world = World()
    world.seed()
    _fail_deploy(world)
    rec = Recorder()
    outcome, lines = _run(world, rec)
    assert outcome.rc == 0, outcome.error
    assert rec.calls == ["configs", "secrets", "deploy"]
    assert "the last deploy failed" in lines[0]
    row = world.rows("control-eu", "SELECT status FROM onboarding WHERE step = 'deploy'")[0]
    assert row["status"] == "done"
    audit = json.loads(world.rows("control-eu", "SELECT detail FROM audit")[-1]["detail"])
    assert audit["deploy_retried"] is True


def test_an_onboarding_company_whose_deploy_failed_is_redeployed_and_sent_back_to_add():
    world = World()
    before = onboarding.STEPS[: onboarding.STEPS.index("deploy") + 1]
    world.seed(state="onboarding", steps=before)
    _fail_deploy(world)
    rec = Recorder()
    outcome, lines = _run(world, rec)
    assert outcome.rc == 0, outcome.error
    assert rec.calls == ["configs", "secrets", "deploy"]
    assert "resume its remaining steps with `enterprise add`" in lines[-1]
    for line in lines:
        _no_identity(line)


def test_a_failed_deploy_with_an_unfinished_earlier_step_is_refused_by_name():
    world = World()
    world.seed(state="onboarding", steps=("control-row", "d1", "configs", "deploy"))
    _fail_deploy(world)
    rec = Recorder()
    outcome, _ = _run(world, rec)
    assert outcome.rc == 1
    assert "its deploy failed, but migrate, buckets, secrets never finished" in outcome.error
    assert rec.calls == []


@pytest.mark.parametrize("deploy_failed", [True, False])
@pytest.mark.parametrize("step", ["configs", "secrets"])
def test_a_reapply_that_stopped_half_way_can_be_repeated(step, deploy_failed):
    """2026-12-24: a mistyped --bao-path left `secrets` failed beside the failed deploy, and every later reapply was refused."""
    world = World()
    world.seed()
    if deploy_failed:
        _fail_deploy(world)
    outcome, _ = _run(world, Recorder(fail=step), deploy=True)
    assert outcome.rc == 1
    rec = Recorder()
    outcome, _ = _run(world, rec, deploy=True)
    assert outcome.rc == 0, outcome.error
    assert rec.calls == ["configs", "secrets", "deploy"]


def test_a_failed_configs_step_is_repeated_without_being_asked_for():
    world = World()
    world.seed()
    assert _run(world, Recorder(fail="configs"), deploy=True)[0].rc == 1
    rec = Recorder()
    actions = {k: v for k, v in rec.actions().items() if k != onboarding.CONFIGS_DIGEST}
    lines: list[str] = []
    outcome = reapply.run(KEY, query=world.query, actions=actions, now=lambda: T0, out=lines.append)
    assert outcome.rc == 0, outcome.error
    assert rec.calls == ["configs", "secrets", "deploy"]
    assert "the last configs step failed" in lines[0]


def test_a_retried_deploy_that_fails_again_is_recorded_failed():
    world = World()
    world.seed()
    _fail_deploy(world)
    rec = Recorder(fail="deploy")
    outcome, _ = _run(world, rec)
    assert outcome.rc == 1
    assert "step deploy failed" in outcome.error
    _no_identity(outcome.error)
    row = world.rows("control-eu", "SELECT status FROM onboarding WHERE step = 'deploy'")[0]
    assert row["status"] == "failed"


def test_a_retry_dry_run_names_the_retry_and_runs_nothing():
    world = World()
    world.seed()
    _fail_deploy(world)
    rec = Recorder()
    outcome, lines = _run(world, rec, dry_run=True)
    assert outcome.rc == 0
    assert rec.calls == []
    assert lines == [
        "company %s: would run configs, secrets, deploy (the last deploy failed); dry run, nothing written"
        % KEY
    ]


# --- a rolled-back deploy blocks the secret push (proxy-acme, 2026-12-10) -------


class Blocked(Recorder):
    """Cloudflare refuses the secret push until a deploy makes the newest version the deployed one."""

    def actions(self) -> dict:
        acts = super().actions()
        push = acts["secrets"]

        def secrets_step(ctx):
            detail = push(ctx)
            if "deploy" not in self.calls:
                raise secrets.VersionNotDeployedError(
                    "company %s: the newest version of proxy-%s is not deployed"
                    % (ctx.plan.company_id, ctx.plan.name)
                )
            return detail

        acts["secrets"] = secrets_step
        return acts


def test_secrets_that_need_a_deploy_first_stop_where_this_checkout_may_not_deploy():
    world = World()
    world.seed()
    rec = Blocked()
    outcome, _ = _run(world, rec, no_release="this checkout is not at v5.0.0")
    assert outcome.rc == 1
    assert "a deploy is needed first" in outcome.error
    assert rec.calls == ["secrets"]
    _no_identity(outcome.error)


@pytest.mark.parametrize(
    ("kw", "calls"),
    [
        ({"deploy": True}, ["configs", "secrets", "deploy", "secrets"]),
        ({}, ["secrets", "configs", "deploy", "secrets"]),
    ],
)
def test_a_company_behind_a_rolled_back_deploy_is_deployed_then_gets_its_secrets(kw, calls):
    world = World()
    world.seed()
    rec = Blocked()
    outcome, lines = _run(world, rec, **kw)
    assert outcome.rc == 0, outcome.error
    assert rec.calls == calls
    for line in lines:
        _no_identity(line)
    assert any("deploying first" in line for line in lines)
    statuses = {r["status"] for r in world.rows("control-eu", "SELECT status FROM onboarding")}
    assert statuses == {"done"}
    audit = json.loads(world.rows("control-eu", "SELECT detail FROM audit")[-1]["detail"])
    assert audit["deployed_before_secrets"] is True


def test_a_deploy_that_fails_behind_a_rollback_pushes_no_secret():
    world = World()
    world.seed()
    rec = Blocked(fail="deploy")
    outcome, _ = _run(world, rec, deploy=True)
    assert outcome.rc == 1
    assert rec.calls == ["configs", "secrets", "deploy"]
    rows = world.rows("control-eu", "SELECT step, status FROM onboarding")
    failed = {r["step"] for r in rows if r["status"] == "failed"}
    assert failed == {"secrets", "deploy"}


def test_the_deploy_first_path_keeps_the_empty_allowlist_refusal():
    world = World()
    world.seed(allow_ips="[]")
    rec = Blocked()
    outcome, _ = _run(world, rec)
    assert outcome.rc == 1
    assert rec.calls == ["secrets"]
    assert "--empty-allowlist" in outcome.error
    _no_identity(outcome.error)
