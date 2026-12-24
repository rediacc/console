"""The oracle for `rediacc_ci.release.rings_run` (agent/plans/PLAN-enterprise-isolation.md box K2): the ring runner over `Step` and `Run`, driven against an in-memory control plane and a recording child runner. Nothing is deployed.

The fake control plane is one sqlite database per region loaded with the real control migration, plus one per company holding `subscription_activations`, so every query the runner sends is real SQL against the real schema. The child runner records each argv and fails the steps a case plants.
"""

from __future__ import annotations

import dataclasses
import datetime
import json
import pathlib
import sqlite3
from typing import cast

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import console_executor, set_preview_worker_secrets
from rediacc_ci.enterprise import company_report, names, proof, registry
from rediacc_ci.housekeeping import cf_inventory
from rediacc_ci.release import local, rings, rings_run

UTC = datetime.UTC
NOW = datetime.datetime(2026, 11, 11, 12, 0, tzinfo=UTC)
V = "0.9.1"
D = datetime.timedelta(days=1)
H = datetime.timedelta(hours=1)
MIGRATION = registry.migration_sql()


def stamp(at: datetime.datetime) -> str:
    return at.strftime("%Y-%m-%dT%H:%M:%SZ")


class Plane:
    """Region control databases and company databases in sqlite, reached through one `Query`."""

    def __init__(self, bench: bool = False) -> None:
        self.bench = bench
        self.dbs: dict[str, sqlite3.Connection] = {}
        for name in registry.databases(bench).values():
            con = sqlite3.connect(":memory:")
            con.row_factory = sqlite3.Row
            con.executescript(MIGRATION)
            self.dbs[name] = con
        self.down: set[str] = set()
        self.sent: list[tuple[str, str]] = []

    def query(self, database: str, sql: str, params: list) -> list[dict]:
        self.sent.append((database, sql))
        if database in self.down:
            msg = "fake: %s is unreachable" % database
            raise OSError(msg)
        con = self.dbs[database]
        try:
            cur = con.execute(sql, params)
        except sqlite3.Error as exc:
            # The `registry.Query` contract: a transport failure raises one of the errors the registry names.
            raise RuntimeError(str(exc)) from None
        rows = [dict(r) for r in cur.fetchall()] if cur.description else []
        con.commit()
        return rows

    def control(self, region: str) -> sqlite3.Connection:
        return self.dbs[registry.control_database(region, self.bench)]

    def add(
        self,
        cid: str,
        machines: int,
        *,
        region: str = "eu",
        stored: int = 0,
        sampled: bool = True,
        override: str | None = None,
        window: tuple[str, int, int] | None = None,
        state: str = "active",
    ) -> None:
        name = "acme" + cid[-4:]
        con = self.control(region)
        con.execute(
            "INSERT INTO companies (id, name, region, state, created_at, updated_at) VALUES (?,?,?,?,?,?)",
            (cid, name, region, state, stamp(NOW), stamp(NOW)),
        )
        con.execute(
            "INSERT INTO ring (company_id, machines_high_water, sampled_at) VALUES (?,?,?)",
            (cid, stored, stamp(NOW - D) if sampled else None),
        )
        if override:
            con.execute(
                "INSERT INTO ring_override (company_id, ring, reason, set_at) VALUES (?,?,?,?)",
                (cid, override, "test", stamp(NOW)),
            )
        if window:
            con.execute(
                "INSERT INTO upgrade_window (company_id, days, start_hour, end_hour) VALUES (?,?,?,?)",
                (cid, *window),
            )
        con.commit()
        company = sqlite3.connect(":memory:")
        company.row_factory = sqlite3.Row
        company.execute("CREATE TABLE subscription_activations (machine_id TEXT)")
        company.executemany(
            "INSERT INTO subscription_activations VALUES (?)",
            [("m%d" % i,) for i in range(machines)],
        )
        company.commit()
        self.dbs["account-%s" % name] = company

    def rollout(
        self, cid: str, status: str, at: datetime.datetime, *, region: str = "eu", rid: str = ""
    ) -> None:
        con = self.control(region)
        ring = "small"
        con.execute(
            "INSERT INTO rollout (release_id, company_id, ring, status, version, finished_at) VALUES (?,?,?,?,?,?)",
            (rid or "v%s" % V, cid, ring, status, V, stamp(at)),
        )
        con.commit()

    def watched(self) -> list[dict]:
        """The list of ops-health when every change was told: the registry's own rows."""
        return [
            company_report.entry(dict(r))
            for name in registry.databases(self.bench).values()
            for r in self.dbs[name].execute(company_report.ALL_SQL).fetchall()
        ]

    def rows(self, sql: str, region: str = "eu") -> list[dict]:
        return [dict(r) for r in self.control(region).execute(sql).fetchall()]


class Children:
    """The recording child runner: `fail` names (company id, step id) pairs that exit 1. A successful `record-after` writes the deployed rollout row, as `deploy_record after --sink control` does."""

    def __init__(self, plane: Plane, clock: list[datetime.datetime]) -> None:
        self.plane = plane
        self.clock = clock
        self.calls: list[tuple[str, str, list[str]]] = []
        self.fail: set[tuple[str, str]] = set()

    def __call__(
        self, argv: list[str], cwd: pathlib.Path, env: dict[str, str], capture: bool
    ) -> tuple[int, str]:
        del cwd, capture
        cid = env.get("RINGS_COMPANY", "")
        step = env.get("RINGS_STEP", "")
        self.calls.append((cid, step, argv))
        if (cid, step) in self.fail or "raise SystemExit(1)" in " ".join(argv):
            return 1, ""
        if step == "record-after":
            region = env["RINGS_REGION"]
            rid = argv[argv.index("--release-id") + 1]
            ring = argv[argv.index("--ring") + 1]
            con = self.plane.control(region)
            con.execute(
                "INSERT INTO rollout (release_id, company_id, ring, status, version, finished_at) VALUES (?,?,?,?,?,?)",
                (rid, cid, ring, "deployed", V, stamp(self.clock[0])),
            )
            con.commit()
        self.clock[0] += datetime.timedelta(seconds=1)
        return 0, ""

    def deployed(self) -> list[str]:
        return [cid for cid, step, _ in self.calls if step == "account-deploy"]

    def steps_of(self, cid: str) -> list[str]:
        return [step for c, step, _ in self.calls if c == cid]


def target(row: rings_run.CompanyRow) -> console_executor.CompanyTarget:
    return console_executor.CompanyTarget(
        name=row.name,
        company_id=row.id,
        region=row.region,
        domain="example.test",
        account_config=pathlib.Path("/x/workers/account/enterprise.%s.toml" % row.name),
        proxy_config=pathlib.Path("/x/workers/proxy/enterprise.%s.toml" % row.name),
        bench=row.bench,
    )


@dataclasses.dataclass
class Rig:
    plane: Plane
    kids: Children
    world: rings_run.World
    clock: list[datetime.datetime]

    def run(self, *argv: str) -> int:
        return rings_run.main(["--version", V, *argv], world=self.world)


def rig(
    tmp_path: pathlib.Path,
    *,
    bench: bool = False,
    fast_at: datetime.datetime | None = NOW - 8 * D,
    record: bool = True,
) -> Rig:
    plane = Plane(bench)
    clock = [NOW]
    kids = Children(plane, clock)

    def release_record(version: str) -> dict | None:
        if not record or fast_at is None:
            return None
        return {"version": version, "failed_step": None, "recorded_at": stamp(fast_at)}

    world = rings_run.World(
        query=plane.query,
        release_record=release_record,
        runner=kids,
        now=lambda: clock[0],
        root=tmp_path,
        out=tmp_path / "out",
        target=target,
        watched=plane.watched,
    )
    return Rig(plane, kids, world, clock)


# -- one Run per company, the company steps -----------------------------------------


def test_one_run_per_company_in_ring_order(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.plane.add("c00000002", 4)
    r.plane.add("c00000003", 60)
    r.plane.add("c00000004", 5, override="canary")
    rc = r.run("--skip-pauses", "--order", "sec-1")
    assert rc == 0
    assert r.kids.deployed() == ["c00000004", "c00000001", "c00000002", "c00000003"]
    rows = r.plane.rows("SELECT company_id, status FROM rollout ORDER BY company_id")
    assert {row["company_id"]: row["status"] for row in rows} == dict.fromkeys(
        ("c00000001", "c00000002", "c00000003", "c00000004"), "deployed"
    )


def test_company_steps_drop_account_secrets_and_name_the_company(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    assert r.run() == 0
    steps = r.kids.steps_of("c00000001")
    assert steps == [
        "account-portal",
        "record-before",
        "preview-stage",
        "account-deploy",
        "account-smoke",
        "executor-stage",
        "proxy-deploy",
        "proxy-smoke",
        "executor-enable",
        "record-after",
    ]
    assert "account-secrets" not in steps
    argv = next(a for c, s, a in r.kids.calls if s == "account-deploy")
    assert "--proxy-config" not in argv, "deploy_account refuses --proxy-config"
    after = next(a for c, s, a in r.kids.calls if s == "record-after")
    assert after[after.index("--sink") + 1] == "control"
    assert after[after.index("--ring") + 1] == "small"
    assert "r2" not in after


def test_a_company_run_stages_a_preview_and_smokes_its_host_and_the_record_carries_both(
    tmp_path: pathlib.Path,
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    assert r.run() == 0
    stage = next(a for c, s, a in r.kids.calls if s == "preview-stage")
    assert stage[stage.index("rediacc_ci.deploy.release_preview") + 1] == "stage"
    assert "--account-config" in stage
    assert stage[stage.index("--sha") + 1] != "{preview_sha}"
    smoke = next(a for c, s, a in r.kids.calls if s == "account-smoke")
    assert "--release-smoke" in smoke
    after = next(a for c, s, a in r.kids.calls if s == "record-after")
    assert after[after.index("--preview-outcome") + 1] == "success"
    assert after[after.index("--account-smoke-rc") + 1] == "0"


def test_a_red_stage_runs_no_deploy_for_that_company(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.kids.fail.add(("c00000001", "preview-stage"))
    assert r.run() == 1
    steps = r.kids.steps_of("c00000001")
    assert "account-deploy" not in steps
    assert "proxy-deploy" not in steps
    after = next(a for c, s, a in r.kids.calls if s == "record-after")
    assert after[after.index("--preview-outcome") + 1] == "failure"
    assert after[after.index("--account-smoke-rc") + 1] == "-1"


def test_a_red_smoke_on_a_canary_company_runs_no_small_ring_row(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3, override="canary")
    r.plane.add("c00000002", 3)
    r.kids.fail.add(("c00000001", "account-smoke"))
    assert r.run("--skip-pauses", "--order", "sec-1") == 1
    assert r.kids.steps_of("c00000002") == []
    assert "proxy-deploy" not in r.kids.steps_of("c00000001")
    after = next(a for c, s, a in r.kids.calls if s == "record-after")
    assert after[after.index("--account-smoke-rc") + 1] == "1"


def test_company_steps_table_matches_the_release_table_rows() -> None:
    row = rings_run.CompanyRow("c00000001", "acme0001", "eu", 3, 3, True, None, (), False)
    steps = rings_run.company_steps(target(row), ring="small", release_id="v1", previous="")
    by_id = {s.id: s for s in steps}
    assert by_id["rollback"].on_failure
    assert by_id["rollback"].arm == "record-before"
    assert by_id["record-after"].always
    assert by_id["record-after"].arm == "record-before"
    assert all(s.cwd == "root" for s in steps if s.id != "account-portal")
    assert by_id["account-portal"].cwd == "root:private/account/web"
    assert all("acme" not in s.id for s in steps)


PORTAL_BIND = "TURNSTILE_SITE_KEY > VITE_TURNSTILE_SITE_KEY"
PORTAL_OUT = "--outDir ../../../workers/account/dist/account"


def _keyed_portal_build(argv: list[str]) -> bool:
    """The argv builds the account portal into the dist `deploy_account` checks, with the sitekey bound under deploy-workers."""
    profiles = [argv[i + 1] for i, a in enumerate(argv) if a == "--profile"]
    specs = [argv[i + 1] for i, a in enumerate(argv) if a == "--spec"]
    return (
        "deploy-workers" in profiles
        and PORTAL_BIND in specs
        and any("vite build" in a and PORTAL_OUT in a for a in argv)
    )


def test_a_resumed_company_release_builds_the_keyed_portal_before_the_preview_stage(
    tmp_path: pathlib.Path,
) -> None:
    """Bench 2026-12-16: `enterprise release --bench --resume` passed the preview stage, then deploy_account refused the keyless dist the main checkout held, because the company rows never built the portal. A resumed company run builds it, keyed, first."""
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.kids.fail.add(("c00000001", "account-deploy"))
    assert r.run() == 1
    r.kids.fail.clear()
    r.kids.calls.clear()
    assert r.run("--resume", V, "--company", "c00000001") == 0
    steps = r.kids.steps_of("c00000001")
    assert steps[0] == "account-portal", steps
    assert steps.index("account-portal") < steps.index("preview-stage")
    assert steps.index("account-portal") < steps.index("account-deploy")
    build = next(a for c, s, a in r.kids.calls if s == "account-portal")
    assert _keyed_portal_build(build), build


def test_the_company_portal_build_runs_in_the_tree_the_account_deploy_reads(
    tmp_path: pathlib.Path,
) -> None:
    """deploy_account reads `workers/account/dist` of the console tree (cwd root), so the portal is built from that tree's `private/account/web`, never the release clone."""
    row = rings_run.CompanyRow("c00000001", "acme0001", "eu", 3, 3, True, None, (), False)
    steps = rings_run.company_steps(target(row), ring="small", release_id="v1", previous="")
    by_id = {s.id: s for s in steps}
    ctx = local.Context(clone=str(tmp_path / "clone"))
    assert local.child_cwd(by_id["account-deploy"], ctx, tmp_path) == tmp_path
    assert (
        local.child_cwd(by_id["account-portal"], ctx, tmp_path) == tmp_path / "private/account/web"
    )
    env = local.child_env(by_id["account-portal"], ctx, tmp_path)
    assert env["PYTHONPATH"] == str(tmp_path / ".ci")
    assert env["VITE_CI_MODE"] == "false"
    assert env["RINGS_STEP"] == "account-portal"


def test_a_red_portal_build_runs_no_preview_stage_and_no_deploy(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.kids.fail.add(("c00000001", "account-portal"))
    assert r.run() == 1
    steps = r.kids.steps_of("c00000001")
    assert steps == ["account-portal"], steps
    status = r.plane.rows("SELECT status FROM rollout WHERE company_id = 'c00000001'")
    assert [row["status"] for row in status] == ["failed"]


def test_the_company_portal_row_is_the_shared_release_row() -> None:
    """The control: the shared-region release builds the keyed portal before its account deploy, and the company row is that same row (one command, one bind), not a copy."""
    ids = [s.id for s in local.STEPS]
    assert ids.index("account-portal") < ids.index("account-deploy")
    shared = next(s for s in local.STEPS if s.id == "account-portal")
    assert PORTAL_BIND in shared.binds
    assert _keyed_portal_build(local.child_argv(shared, local.Context()))
    row = rings_run.CompanyRow("c00000001", "acme0001", "eu", 3, 3, True, None, (), False)
    steps = rings_run.company_steps(target(row), ring="small", release_id="v1", previous="")
    company = next(s for s in steps if s.id == "account-portal")
    assert (company.argv, company.binds, company.profiles) == (
        shared.argv,
        shared.binds,
        shared.profiles,
    )


def test_the_preview_stage_profiles_require_every_key_the_preview_refuses_empty() -> None:
    """Bench 2026-12-15: preview-stage ran under deploy-workers alone and refused with `ACCOUNT_X25519_PRIVATE_KEY is empty`. Every REQUIRED_NONEMPTY key must be a REQUIRED spec of one of the step's profiles (or a bind of one), never optional."""
    row = rings_run.CompanyRow("c00000001", "acme0001", "eu", 3, 3, True, None, (), False)
    steps = rings_run.company_steps(target(row), ring="small", release_id="v1", previous="")
    stage = next(s for s in steps if s.id == "preview-stage")
    spec = json.loads((paths.repo_root() / ".ci/config/secret-supply.json").read_text())
    consumers = spec["consumers"]
    assert stage.profiles, "the preview stage needs credentials"
    bound: set[str] = set()
    for name in stage.profiles:
        bound.update(s.split(">")[-1].strip() for s in consumers[name]["required"])
    bound.update(s.split(">")[-1].strip() for s in stage.binds)
    wanted = (
        *set_preview_worker_secrets.REQUIRED_NONEMPTY,
        "CLOUDFLARE_API_TOKEN",
        "CLOUDFLARE_ACCOUNT_ID",
    )
    missing = [k for k in wanted if k not in bound]
    assert missing == [], "preview-stage profiles %s do not require %s" % (stage.profiles, missing)


def test_the_preview_stage_child_runs_under_every_profile(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    assert r.run() == 0
    stage = next(a for c, s, a in r.kids.calls if s == "preview-stage")
    profiles = [stage[i + 1] for i, a in enumerate(stage) if a == "--profile"]
    assert profiles == list(rings_run.PREVIEW_PROFILES)


def test_previous_release_is_read_from_the_control_database(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    con = r.plane.control("eu")
    con.execute(
        "INSERT INTO rollout VALUES ('v0.9.0', 'c00000001', 'small', 'deployed', '0.9.0', ?)",
        (stamp(NOW - 9 * D),),
    )
    con.commit()
    assert r.run() == 0
    before = next(a for c, s, a in r.kids.calls if s == "record-before")
    assert before[before.index("--previous-release") + 1] == "0.9.0"


# -- a failure latches a stop; --resume ---------------------------------------------


def test_a_failure_stops_names_the_company_and_leaves_later_rings(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3, override="canary")
    r.plane.add("c00000002", 20)
    r.plane.add("c00000003", 70)
    r.kids.fail.add(("c00000002", "account-deploy"))
    rc = r.run("--skip-pauses", "--order", "sec-1")
    assert rc == 1
    assert "c00000002" in capsys.readouterr().err
    assert "c00000003" not in r.kids.deployed()
    assert "rollback" in r.kids.steps_of("c00000002")
    status = {
        row["company_id"]: row["status"]
        for row in r.plane.rows("SELECT company_id, status FROM rollout ORDER BY finished_at")
    }
    assert status["c00000002"] == "failed"

    # The latch holds on the next invocation, with nothing deployed.
    r.kids.calls.clear()
    assert r.run("--skip-pauses", "--order", "sec-1") == 1
    assert r.kids.deployed() == []

    # A resume naming that version and company redeploys it and finishes.
    r.kids.fail.clear()
    rc = r.run("--skip-pauses", "--order", "sec-1", "--resume", V, "--company", "c00000002")
    assert rc == 0
    assert r.kids.deployed() == ["c00000002", "c00000003"]
    ids = [a[a.index("--release-id") + 1] for c, s, a in r.kids.calls if s == "record-after"]
    assert ids[0] != "v%s" % V, "a resumed attempt writes a fresh rollout key"


def test_resume_needs_exactly_one_company(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    assert r.run("--resume", V) == 2
    assert r.kids.calls == []


def test_planted_failure_is_bench_only_and_stops(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    assert r.run("--plant-failure", "c00000001") == 2
    assert r.kids.calls == []

    b = rig(tmp_path, bench=True)
    b.plane.add("c00000001", 3)
    b.plane.add("c00000002", 4)
    assert b.run("--bench", "--plant-failure", "c00000001") == 1
    assert "planted-failure" in b.kids.steps_of("c00000001")
    assert "c00000001" not in b.kids.deployed()


# -- --company takes the opaque id ---------------------------------------------------


def test_company_refuses_a_name(tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    assert r.run("--company", "acme0000") == 2
    err = capsys.readouterr().err
    assert "opaque" in err
    assert "acme0000" not in err
    assert r.kids.calls == []


def test_company_restricts_the_deploy(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.plane.add("c00000002", 4)
    assert r.run("--company", "c00000002") == 0
    assert r.kids.deployed() == ["c00000002"]


def test_company_outside_the_next_due_ring_exits_1_naming_the_ring_and_the_command(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Bench 2026-12-15: `--company` naming a company outside the next due ring printed `nothing due` and exited 0 having deployed nothing."""
    r = rig(tmp_path, bench=True)
    r.plane.add("c00000001", 3)
    r.plane.add("c00000002", 20)
    rc = r.run("--bench", "--company", "c00000002")
    err = capsys.readouterr().err
    assert rc == 1, err
    assert r.kids.deployed() == []
    assert "company c00000002 is in ring medium and ring small is next" in err
    assert "./run.sh enterprise update <company> --ring small --ring-reason <why> --bench" in err
    assert "./run.sh enterprise release --bench --version %s --company c00000002" % V in err


def test_company_that_already_runs_the_version_exits_1_naming_the_redeploy(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.plane.add("c00000002", 4)
    r.plane.rollout("c00000002", "deployed", NOW - H)
    rc = r.run("--company", "c00000002")
    err = capsys.readouterr().err
    assert rc == 1, err
    assert r.kids.deployed() == []
    assert "company c00000002 already runs %s (ring small)" % V in err
    assert "./run.sh enterprise reapply c00000002 --deploy --bao-path enterprise/<company>" in err


def test_company_held_by_a_wait_exits_1_naming_the_decision(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path, fast_at=NOW - D)
    r.plane.add("c00000001", 3)
    rc = r.run("--company", "c00000001")
    err = capsys.readouterr().err
    assert rc == 1, err
    assert r.kids.deployed() == []
    assert "company c00000001 was not deployed: the fast tier soaks until" in err


def test_unreached_reason_names_the_command_for_a_company_the_state_does_not_hold() -> None:
    """Review aba3c9ae.1: the branch for a company missing from the decided state gave the reason with no command."""
    state = rings.State(version=V, bench_done=True, fast_at=NOW - 8 * D, companies=())
    read = rings_run.Read(state, {}, {}, {}, {}, [])
    decision = rings.Decision("wait", "the fast tier soaks until later", ring="fast")
    got = rings_run.unreached_reason(read, decision, "c00000009", V, bench=True, now=NOW)
    assert "company c00000009 was not deployed: the fast tier soaks until later" in got
    assert "./run.sh enterprise release --bench --version %s --company c00000009" % V in got


def test_company_deployed_then_names_the_ring_companies_it_leaves(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Review aba3c9ae.2: after the named company deploys, the next round's decision still names the rest of its ring on stdout; the run says it leaves them, as the removed `nothing due` line did."""
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.plane.add("c00000002", 4)
    assert r.run("--company", "c00000002") == 0
    assert r.kids.deployed() == ["c00000002"]
    err = capsys.readouterr().err
    assert (
        "ring small: c00000001 left for a run without --company (deployed only c00000002)" in err
    ), err


def test_company_unknown_is_refused(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    assert r.run("--company", "c0000beef") == 2
    assert "no active company c0000beef" in capsys.readouterr().err
    assert r.kids.calls == []


@pytest.mark.parametrize(
    "bad",
    [
        "",
        "1.2",
        "1.2.3/../x",
        "1.2.3 -o x",
        "v1.2.3",
        "1.2.3?a=b",
        "\u0661.\u0662.\u0663",
        "1.2.3-",
        "1.2.3+",
    ],
)
def test_a_version_that_is_not_semver_is_refused_before_anything(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str], bad: str
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    assert rings_run.main(["--version", bad], world=r.world) == 2
    assert "not a semantic version" in capsys.readouterr().err
    assert r.plane.sent == []


@pytest.mark.parametrize("good", ["0.9.1", "1.0.0-rc.1", "2.3.4+build.5"])
def test_semver_forms_are_admitted(good: str) -> None:
    assert rings_run.VERSION_RE.fullmatch(good)


def test_a_company_target_refusal_prints_the_id_not_the_label(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)

    def refuse(row: rings_run.CompanyRow) -> console_executor.CompanyTarget:
        msg = "name %s is not allowed" % row.name
        raise console_executor.RefusedError(msg)

    r.world.target = refuse
    assert r.run() == 1
    err = capsys.readouterr().err
    assert "acme0001" not in err
    assert (
        "company c00000001 cannot be deployed: name c00000001 is not allowed; if its config files are the reason"
        in err
    )
    # Nothing was tried, so no stop is latched.
    assert r.plane.rows("SELECT * FROM rollout") == []


@pytest.mark.parametrize("bench", [False, True])
def test_every_old_config_file_is_named_before_the_first_company_is_touched(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str], bench: bool
) -> None:
    r = rig(tmp_path, bench=bench)
    r.plane.add("c00000001", 3, override="canary")
    r.plane.add("c00000002", 3)
    r.plane.add("c00000003", 60)
    old = {"c00000002", "c00000003"}
    r.world.file_refusals = lambda t: (
        ["vars.AI_COMPANY_ID of %s is None" % t.name] if t.company_id in old else []
    )
    flags = ["--bench"] if bench else []
    assert r.run(*flags) == 1
    err = capsys.readouterr().err
    for cid in sorted(old):
        command = "./run.sh enterprise reapply %s --deploy --bao-path enterprise/<company>%s`" % (
            cid,
            " --bench" if bench else "",
        )
        assert command in err
    assert "company c00000001 cannot" not in err
    assert "2 of 3 companies" in err
    assert "acme" not in err
    assert r.kids.calls == []
    assert r.plane.rows("SELECT * FROM rollout") == []
    # A dry run says the same and still prints its plan; a named company is not held up by another's file.
    assert r.run(*flags, "--dry-run") == 1
    assert "would deploy %s to c00000001" % V in capsys.readouterr().out
    assert r.run(*flags, "--company", "c00000001") == 0
    assert r.kids.deployed() == ["c00000001"]


def test_a_release_is_red_when_ops_health_watches_other_companies_than_the_registry_holds(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.plane.add("c00000002", 3, region="us", state="suspended")
    r.plane.add("c00000003", 3, region="us", state="onboarding")
    assert r.run("--dry-run") == 0
    listed = r.plane.watched()
    stranger = {**listed[0], "key": "ffffffff"}
    keys = [cf_inventory.company_id_key(c) for c in ("c00000001", "c00000002")]
    capsys.readouterr()
    for have, named in (([], keys), ([*listed, stranger], ["ffffffff"]), (listed[1:], keys[:1])):
        r.world.watched = lambda have=have: have
        assert r.run("--dry-run") == 1
        err = capsys.readouterr().err
        for key in named:
            assert "company %s: the registry says" % key in err
        assert err.count("./run.sh enterprise report --all") == len(named)
        assert "acme" not in err
        assert "c0000000" not in err
    # It is red and holds up no deploy.
    assert r.run() == 1
    assert r.kids.deployed() == ["c00000001"]


def test_a_watch_list_that_cannot_be_read_is_red_and_bench_is_not_watched(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    def deaf() -> list[dict]:
        msg = "OPS_HEALTH_READ_TOKEN is not set"
        raise company_report.ReportError(msg)

    for watched in (deaf, None):
        r = rig(tmp_path)
        r.world.watched = watched
        assert r.run("--dry-run") == 1
        assert "could not be compared with the registry" in capsys.readouterr().err
        bench = rig(tmp_path, bench=True)
        bench.plane.add("c00000001", 3)
        bench.world.watched = watched
        assert bench.run("--bench", "--dry-run") == 0


def test_the_live_check_reads_the_file_the_proxy_deploy_would_refuse(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Read from the real tree and kept, so that this test does not depend on another one having asked before.
    names.reserved()
    monkeypatch.setattr(rings_run.paths, "repo_root", lambda: tmp_path)
    company = dataclasses.replace(
        target(rings_run.CompanyRow("c00000001", "acme0001", "eu", 0, 3, True, None, (), False)),
        proxy_config=tmp_path / "enterprise.acme0001.toml",
        account_config=None,
    )
    check = rings_run.live_world().file_refusals
    assert "cannot be read" in check(company)[0]
    text = (
        'name = "proxy-acme0001"\nmain = "src/index.ts"\nroutes = ["%s/*"]\n[vars]\n'
        % (company.hosts[1])
    )
    path = tmp_path / "enterprise.acme0001.toml"
    path.write_text(text)
    assert "vars.AI_COMPANY_ID is None" in check(company)[0]
    path.write_text(text + 'AI_COMPANY_ID = "c00000001"\n')
    assert check(company) == []
    # The account config is held to the same id.
    account = tmp_path / "account.toml"
    company = dataclasses.replace(company, account_config=account)
    binding = (
        '[[services]]\nbinding = "AI_COSTS"\nservice = "ai-costs-eu"\nentrypoint = "AiCosts"\n'
    )
    account.write_text(binding + 'props = { companyId = "c00000002" }\n')
    assert check(company) == ["AI_COSTS props.companyId is 'c00000002', not 'c00000001'"]
    account.write_text(binding + 'props = { companyId = "c00000001" }\n')
    assert check(company) == []


def test_a_failed_high_water_write_keeps_the_stored_mark_and_names_the_region(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3, stored=20)
    inner = r.world.query

    def query(database: str, sql: str, params: list) -> list[dict]:
        if sql == rings_run.HIGH_WATER_SQL:
            msg = "fake: write refused"
            raise RuntimeError(msg)
        return inner(database, sql, params)

    r.world.query = query
    assert r.run() == 0
    err = capsys.readouterr().err
    assert "region eu: the machine mark of company c00000001 could not be stored" in err
    after = next(a for c, s, a in r.kids.calls if s == "record-after")
    assert after[after.index("--ring") + 1] == "medium"


def test_a_never_sampled_company_whose_mark_cannot_be_stored_is_refused(
    tmp_path: pathlib.Path,
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3, sampled=False)
    inner = r.world.query

    def query(database: str, sql: str, params: list) -> list[dict]:
        if sql == rings_run.HIGH_WATER_SQL:
            msg = "fake: write refused"
            raise RuntimeError(msg)
        return inner(database, sql, params)

    r.world.query = query
    assert r.run() == 1
    assert r.kids.calls == []


def test_a_stop_that_cannot_be_persisted_still_exits_1_naming_the_company(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.kids.fail.add(("c00000001", "proxy-deploy"))
    inner = r.world.query

    def query(database: str, sql: str, params: list) -> list[dict]:
        if sql == rings_run.ROLLOUT_INSERT:
            msg = "fake: write refused"
            raise RuntimeError(msg)
        return inner(database, sql, params)

    r.world.query = query
    assert r.run() == 1
    err = capsys.readouterr().err
    assert "company c00000001 failed on %s, but the stop could not be persisted" % V in err


def test_no_name_or_host_is_printed(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.kids.fail.add(("c00000001", "proxy-deploy"))
    r.run()
    out = capsys.readouterr()
    assert "acme" not in out.out + out.err


# -- machine sampling ----------------------------------------------------------------


def test_sampling_raises_the_high_water_mark_and_never_lowers_it(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 12, stored=3)
    r.plane.add("c00000002", 2, stored=60)
    assert r.run("--dry-run") == 0
    rows = r.plane.rows("SELECT company_id, machines_high_water FROM ring ORDER BY company_id")
    assert [row["machines_high_water"] for row in rows] == [3, 60], "a dry run writes nothing"
    assert r.run("--skip-pauses", "--order", "s") == 0
    rows = r.plane.rows("SELECT company_id, machines_high_water FROM ring ORDER BY company_id")
    assert [row["machines_high_water"] for row in rows] == [12, 60]
    after = {c: a[a.index("--ring") + 1] for c, s, a in r.kids.calls if s == "record-after"}
    assert after == {"c00000001": "medium", "c00000002": "large"}


def test_a_failed_sample_uses_the_stored_mark(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3, stored=20)
    del r.plane.dbs["account-acme0001"]
    r.plane.dbs["account-acme0001"] = sqlite3.connect(":memory:")  # no table: the sample fails
    assert r.run() == 0
    after = next(a for c, s, a in r.kids.calls if s == "record-after")
    assert after[after.index("--ring") + 1] == "medium"


def test_a_never_sampled_company_whose_sample_fails_is_refused(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3, sampled=False)
    r.plane.dbs["account-acme0001"] = sqlite3.connect(":memory:")
    assert r.run() == 1
    assert r.kids.calls == []


# -- pauses, resmoke, windows, soak --------------------------------------------------


def test_pause_after_small_waits_then_resmokes_before_medium(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.plane.add("c00000002", 20)
    assert r.run() == 0
    assert r.kids.deployed() == ["c00000001"], "the 24 h pause holds medium"
    r.kids.calls.clear()
    r.clock[0] += 25 * H
    assert r.run() == 0
    assert r.kids.steps_of("c00000001") == ["proxy-smoke"], "the small ring is re-smoked"
    assert r.kids.deployed() == ["c00000002"]
    audit = r.plane.rows("SELECT action, detail FROM audit WHERE action = 'ring-resmoke'")
    assert len(audit) == 1
    assert '"small"' in audit[0]["detail"]


def test_a_failed_resmoke_latches_a_stop(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    r.plane.add("c00000002", 20)
    r.plane.rollout("c00000001", "deployed", NOW - 30 * H)
    r.kids.fail.add(("c00000001", "proxy-smoke"))
    assert r.run() == 1
    assert r.kids.deployed() == []


def test_window_holds_the_ring(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    # NOW is a Wednesday 12:00; the window opens Thursday 02:00.
    r.plane.add("c00000001", 3, window=("4", 2, 4))
    assert r.run() == 0
    assert r.kids.deployed() == []


def test_window_days_and_hours_read_from_the_schema() -> None:
    (w,) = rings_run.windows_of("1-3,5", 22, 24)
    assert w.days == frozenset({0, 1, 2, 4})
    assert (w.start, w.end) == (22 * 60, 0)
    assert rings_run.windows_of(None, None, None) == ()


def test_soak_holds_until_seven_days(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path, fast_at=NOW - 2 * D)
    r.plane.add("c00000001", 3)
    assert r.run() == 0
    assert r.kids.deployed() == []
    assert r.run("--waive-soak", "--order", "sec-9") == 0
    assert r.kids.deployed() == ["c00000001"]


def test_no_release_record_means_bench_has_not_taken_it(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path, record=False)
    r.plane.add("c00000001", 3)
    assert r.run() == 0
    assert r.kids.deployed() == []


def test_skip_pauses_without_an_order_is_refused_before_anything(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    sent = len(r.plane.sent)
    assert r.run("--skip-pauses") == 2
    assert r.run("--waive-soak") == 2
    assert len(r.plane.sent) == sent
    assert r.kids.calls == []


def test_bench_shortens_pauses_and_soak(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path, bench=True, fast_at=NOW - H)
    r.plane.add("c00000001", 3)
    r.plane.add("c00000002", 20)
    assert r.run("--bench", "--soak-days", "0", "--pause-minutes", "0") == 0
    assert r.kids.deployed() == ["c00000001", "c00000002"]


def test_shortened_pauses_and_soak_are_bench_only(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    assert r.run("--pause-minutes", "0") == 2
    assert r.run("--soak-days", "0") == 2


# -- regions -------------------------------------------------------------------------


def test_an_unreachable_region_stops_only_its_own_companies(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3, region="eu")
    r.plane.add("c00000002", 3, region="us")
    r.plane.down.add(registry.control_database("us"))
    assert r.run() == 1
    assert r.kids.deployed() == ["c00000001"]
    assert "us" in capsys.readouterr().err


def test_bench_reads_the_bench_control_databases(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path, bench=True)
    r.plane.add("c00000001", 3)
    r.run("--bench", "--dry-run")
    # regions.json names every bench's control database, and the bench run reads those and no production one.
    bench_dbs = {
        row["bench"]["controlD1"]
        for row in json.loads((paths.repo_root() / "regions.json").read_text(encoding="utf-8"))[
            "regions"
        ]
        if "bench" in row
    }
    read = {db for db, _ in r.plane.sent if db.startswith("control")}
    assert read
    assert read == bench_dbs


def test_inactive_companies_are_not_released(tmp_path: pathlib.Path) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3, state="suspended")
    assert r.run() == 0
    assert r.kids.deployed() == []


# -- dry run -------------------------------------------------------------------------


def test_dry_run_deploys_and_writes_nothing(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    assert r.run("--dry-run") == 0
    assert r.kids.calls == []
    assert r.plane.rows("SELECT * FROM rollout") == []
    assert r.plane.rows("SELECT * FROM audit") == []
    assert "deploy" in capsys.readouterr().out


# -- the live transport --------------------------------------------------------------


def test_inline_quotes_text_and_keeps_numbers() -> None:
    sql = rings_run.inline("SELECT ? , ?, ?", ["it's", 3, None])
    assert sql == "SELECT 'it''s' , 3, NULL"
    with pytest.raises(ValueError, match="placeholders"):
        rings_run.inline("SELECT ?", [])


def test_d1_results_flatten_every_statement() -> None:
    text = '[{"results": [{"n": 1}], "success": true}, {"results": [{"n": 2}]}]'
    assert rings_run.d1_rows(text) == [{"n": 1}, {"n": 2}]
    with pytest.raises(ValueError, match="Expecting value"):
        rings_run.d1_rows("not json")


def test_decision_uses_the_k1_core(tmp_path: pathlib.Path) -> None:
    """The runner's state is what `rings.decide` reads: one `rings.Company` per active company."""
    r = rig(tmp_path)
    r.plane.add("c00000001", 3, override="canary")
    read = rings_run.read_world(r.world, V, bench=False, sample=False)
    assert [c.id for c in read.state.companies] == ["c00000001"]
    assert read.state.companies[0].override == "canary"
    assert rings.decide(read.state, NOW).ring == "canary"


# -- the lab group (box K2's methods of rediacc_ci.enterprise.lab, driven by `enterprise proof release`, box V5) --
# rings_run's lab group (box K2's methods of `rediacc_ci.enterprise.lab`, driven by `enterprise proof release`, box V5): `target_version`, `versions` and `lab_release`, over the in-memory control plane of test_release_rings_run. Nothing is deployed and nothing is fetched.


CANARY, SMALL, MEDIUM, LARGE = "c00000001", "c00000002", "c00000003", "c00000004"


def four(tmp_path):
    r = rig(tmp_path, bench=True)
    r.plane.add(CANARY, 2, override="canary")
    r.plane.add(SMALL, 3)
    r.plane.add(MEDIUM, 20)
    r.plane.add(LARGE, 60)
    return r


def napper(r):
    naps: list[float] = []

    def sleep(seconds: float) -> None:
        naps.append(seconds)
        r.clock[0] += rings_run.datetime.timedelta(seconds=seconds)

    return sleep, naps


def release(r, **kw):
    sleep, naps = napper(r)
    got = rings_run.lab_release(
        world=r.world, version=V, sleep=sleep, clock=lambda: sum(naps), **kw
    )
    return got, naps


def test_a_release_waits_out_each_shortened_pause_and_finishes(tmp_path):
    r = four(tmp_path)
    got, naps = release(r)
    assert got == proof.ReleaseResult(0)
    assert r.kids.deployed() == [CANARY, SMALL, MEDIUM, LARGE]
    assert naps, "the pauses after small and medium were waited, not skipped"
    assert all(n == rings_run.PROOF_PAUSE_MINUTES * 60 for n in naps)


def test_a_release_that_never_settles_names_its_last_decision(tmp_path):
    """With no edge release record, bench never counts as taken: the error quotes the runner's last wait line, not only the run count (the 2026-11-15 `proof release --bench`)."""
    r = rig(tmp_path, bench=True, record=False)
    r.plane.add(CANARY, 2, override="canary")
    got, naps = release(r)
    assert got.rc == 1
    assert "did not settle in %d s" % rings_run.PROOF_SETTLE_S in got.error
    assert "wait ring=bench -- bench has not taken %s" % V in got.error
    assert sum(naps) == rings_run.PROOF_SETTLE_S, "it waited the bound, not longer"
    assert r.kids.deployed() == []


def test_the_settle_bound_is_wall_time_not_a_run_count(tmp_path, capsys):
    """A fake that never becomes ready fails within the bound it is given and names the decision it waited for; each wait is announced on stderr (the 2026-11-16 `proof release --bench` slept 46 minutes silently)."""
    r = rig(tmp_path, bench=True, record=False)
    r.plane.add(CANARY, 2, override="canary")
    sleep, naps = napper(r)
    got = rings_run.lab_release(
        world=r.world, version=V, sleep=sleep, clock=lambda: sum(naps), settle_s=300
    )
    assert got.rc == 1
    assert "did not settle in 300 s" in got.error
    assert "bench has not taken %s" % V in got.error
    assert sum(naps) == 300
    assert "waiting out a shortened pause" in capsys.readouterr().err


def test_the_settle_bound_is_checked_before_each_run_so_the_last_pause_may_pass_it(tmp_path):
    """Review 9f66fcd7.1: the deadline gates a run's start, not the pause after it, so a bound that is no multiple of the pause is passed by less than one pause."""
    r = rig(tmp_path, bench=True, record=False)
    r.plane.add(CANARY, 2, override="canary")
    sleep, naps = napper(r)
    got = rings_run.lab_release(
        world=r.world,
        version=V,
        sleep=sleep,
        clock=lambda: sum(naps),
        settle_s=100,
        pause_minutes=1,
    )
    assert got.rc == 1
    assert naps == [60.0, 60.0]
    assert 100 < sum(naps) < 100 + 60


def deploy_clock(r, naps, seconds=600.0):
    """Wall time as a live bench run spends it: every pause slept, and `seconds` per company deploy (the 2026-11-25 `proof release --bench` took about two minutes per company, and its planted run deployed 15 bench companies before the first pause)."""
    return lambda: sum(naps) + seconds * len(r.kids.deployed())


def test_deploy_time_does_not_spend_the_settle_bound_so_the_planted_company_is_reached(tmp_path):
    """The 2026-11-25 `proof release --bench`: canary and small took the whole bound deploying, the bound ran out at the first pause, and the planted run came back rc 1 naming no stopped company, before it reached the planted one. The bound covers a wait that does not move, not the deploys between waits."""
    r = four(tmp_path)
    sleep, naps = napper(r)
    got = rings_run.lab_release(
        world=r.world,
        version=V,
        sleep=sleep,
        clock=deploy_clock(r, naps),
        settle_s=1200,
        plant_failure=MEDIUM,
    )
    assert got.rc == 1
    assert got.stopped == MEDIUM, got.error
    assert "did not settle" not in got.error
    assert r.kids.deployed() == [CANARY, SMALL]
    assert "planted-failure" in r.kids.steps_of(MEDIUM)


def test_deploy_time_does_not_spend_the_settle_bound_on_a_clean_run(tmp_path):
    """Control: the same deploy-heavy wall clock with nothing planted finishes and names no stop."""
    r = four(tmp_path)
    sleep, naps = napper(r)
    got = rings_run.lab_release(
        world=r.world, version=V, sleep=sleep, clock=deploy_clock(r, naps), settle_s=1200
    )
    assert got == proof.ReleaseResult(0)
    assert r.kids.deployed() == [CANARY, SMALL, MEDIUM, LARGE]


def test_a_stop_that_cannot_be_persisted_is_named_in_the_lab_error(tmp_path):
    """The runner's stderr is captured and only its last line used to be kept, which is the `the release is stopped` line, so a stop that never reached the control database left the proof reading `stopped ''` with no cause. The persist failure is kept in the error."""
    r = four(tmp_path)
    inner = r.world.query

    def query(database: str, sql: str, params: list) -> list[dict]:
        if sql == rings_run.ROLLOUT_INSERT:
            msg = "fake: write refused"
            raise RuntimeError(msg)
        return inner(database, sql, params)

    r.world.query = query
    got, _naps = release(r, plant_failure=MEDIUM)
    assert got.rc == 1
    assert "company %s failed on %s, but the stop could not be persisted" % (MEDIUM, V) in got.error
    assert "the release is stopped" in got.error


def test_a_workers_only_record_counts_as_bench_taken(monkeypatch):
    """`edge.json` absent (no full release), `edge-workers.json` present: the version is taken. Both absent: it is not."""
    asked: list[str] = []
    docs = {rings_run.WORKERS_RECORD % ("https://o", V): {"version": V, "failed_step": None}}

    def fake(url):
        asked.append(url)
        return docs.get(url)

    monkeypatch.setattr(rings_run, "_record_at", fake)
    monkeypatch.setattr(
        rings_run.local, "well_known", lambda _root: {"WK_RELEASES_ORIGIN": "https://o"}
    )
    assert rings_run.edge_record(V) == {"version": V, "failed_step": None}
    assert asked == [
        rings_run.EDGE_RECORD % ("https://o", V),
        rings_run.WORKERS_RECORD % ("https://o", V),
    ]
    docs.clear()
    assert rings_run.edge_record(V) is None
    full = {"version": V, "failed_step": None, "kind": "release-local"}
    docs[rings_run.EDGE_RECORD % ("https://o", V)] = full
    asked.clear()
    assert rings_run.edge_record(V) == full
    assert len(asked) == 1, "the full record wins and the workers-only key is not read"


def test_a_planted_failure_stops_names_the_company_and_leaves_large(tmp_path):
    r = four(tmp_path)
    got, _naps = release(r, plant_failure=MEDIUM)
    assert got.rc == 1
    assert got.stopped == MEDIUM
    assert MEDIUM in got.error
    assert LARGE not in r.kids.deployed()
    assert rings_run.versions([CANARY, SMALL, MEDIUM, LARGE], world=r.world) == {
        CANARY: V,
        SMALL: V,
    }


def test_a_clean_run_names_no_stopped_company(tmp_path):
    """Control: `stopped` is read from a failed rollout row, not filled in for every run."""
    r = four(tmp_path)
    got, _naps = release(r)
    assert got.stopped == ""


def test_the_resume_finishes_after_a_planted_stop(tmp_path):
    r = four(tmp_path)
    release(r, plant_failure=MEDIUM)
    got, _naps = release(r, resume=MEDIUM)
    assert got == proof.ReleaseResult(0)
    assert set(rings_run.versions([CANARY, SMALL, MEDIUM, LARGE], world=r.world)) == {
        CANARY,
        SMALL,
        MEDIUM,
        LARGE,
    }


def test_a_latched_stop_names_its_stdout_decision_in_the_error(tmp_path):
    """A run that meets a latched stop prints its decision on stdout and nothing on stderr; the 2026-11-25 `proof release --bench` rerun came back with an empty error because only stderr was read."""
    r = four(tmp_path)
    release(r, plant_failure=MEDIUM)
    got, _naps = release(r)
    assert got.rc == 1
    assert got.stopped == MEDIUM
    assert got.error.startswith("stop "), got.error
    assert MEDIUM in got.error


def test_a_lab_failure_keeps_stderr_and_the_decision_each_once(monkeypatch):
    """Both channels are kept, stderr first; a line on both is named once; a refusal still reads `refused` (control)."""
    said: dict = {"out": [], "err": [], "rc": 1}

    def fake_main(_argv, world=None):
        del world
        print("\n".join(said["out"]))
        print("\n".join(said["err"]), file=rings_run.sys.stderr)
        return said["rc"]

    monkeypatch.setattr(rings_run, "main", fake_main)
    monkeypatch.setattr(rings_run, "_stopped", lambda _w, _v: "")

    def run() -> proof.ReleaseResult:
        return rings_run.lab_release(world=cast("rings_run.World", object()), version=V)

    said["out"], said["err"] = ["would deploy x", "stop -- latched"], ["rings_run: unreachable"]
    assert run().error == "rings_run: unreachable; stop -- latched"
    said["out"], said["err"] = ["stop -- latched"], ["stop -- latched"]
    assert run().error == "stop -- latched"
    said["out"], said["err"] = [], ["rings_run: re-smoke failed"]
    assert run().error == "rings_run: re-smoke failed"
    said["rc"], said["out"], said["err"] = 2, ["stop -- latched"], []
    assert run() == proof.ReleaseResult(2, "", "refused")


def test_skip_pauses_without_an_order_is_refused_and_runs_nothing(tmp_path):
    r = four(tmp_path)
    got, naps = release(r, skip_pauses=True)
    assert got.rc == 2
    assert "--skip-pauses" in got.error
    assert r.kids.calls == []
    assert naps == []


def test_skip_pauses_with_an_order_needs_no_wait(tmp_path):
    r = four(tmp_path)
    got, naps = release(r, skip_pauses=True, order="sec-1")
    assert got == proof.ReleaseResult(0)
    assert naps == []


def test_versions_reads_the_last_deployed_row_and_the_fast_tier(tmp_path):
    r = four(tmp_path)
    con = r.plane.control("eu")
    con.execute(
        "INSERT INTO rollout VALUES ('v0.9.0', ?, 'small', 'deployed', '0.9.0', '2026-01-01T00:00:00Z')",
        (SMALL,),
    )
    con.execute(
        "INSERT INTO rollout VALUES ('v0.9.1+f0', ?, 'small', 'failed', '0.9.1', '2026-01-02T00:00:00Z')",
        (SMALL,),
    )
    con.commit()
    got = rings_run.versions([SMALL, LARGE, "fast"], world=r.world, edge=lambda: "0.9.1")
    assert got == {SMALL: "0.9.0", "fast": "0.9.1"}, "a failed row is not a version a company runs"


def test_versions_names_an_unreachable_region(tmp_path):
    r = four(tmp_path)
    r.plane.down.add("control-bench-eu")
    with pytest.raises(proof.LabError, match="region eu"):
        rings_run.versions([SMALL], world=r.world)


def test_target_version_is_what_edge_runs():
    assert rings_run.target_version(edge=lambda: "1.2.3") == "1.2.3"


def test_the_release_proof_holds_over_the_runner(tmp_path):
    """`enterprise proof release` end to end over lab_release, versions and the fake plane."""
    r = four(tmp_path)
    ids = {"canary": CANARY, "small": SMALL, "medium": MEDIUM, "large": LARGE}
    sleep, _naps = napper(r)
    lab_reset_ids = "SELECT DISTINCT company_id FROM rollout WHERE version = ?"

    class Lab:
        def ensure_company(self, label, region, *, ring=None):
            del label, region
            return ids[ring]

        def target_version(self):
            return V

        def reset_release(self, version):
            # The fake plane's one control database holds every company of `four`: nothing of `version` is there yet, so the reset takes out nothing.
            con = r.plane.control("eu")
            held = [row[0] for row in con.execute(lab_reset_ids, (version,))]
            con.execute("DELETE FROM rollout WHERE version = ?", (version,))
            con.commit()
            return held

        def versions(self, targets):
            return rings_run.versions(targets, world=r.world, edge=lambda: "0.9.0")

        def release(self, **kw):
            return rings_run.lab_release(world=r.world, version=V, sleep=sleep, **kw)

    lines: list[str] = []
    assert proof.run_verb("release", cast("proof.Lab", Lab()), bench=True, out=lines.append) == 0, (
        lines
    )


def _path_with(tmp_path: pathlib.Path, *, wrangler_on_path: bool) -> str:
    """A PATH holding an `npx` that refuses as npm 11.21.0 does outside a worker directory, and a pinned `wrangler` when asked."""
    stub = tmp_path / "bin"
    stub.mkdir()
    npx = stub / "npx"
    npx.write_text(
        "#!/bin/sh\necho 'npm error npx canceled due to missing packages' >&2\nexit 1\n",
        encoding="utf-8",
    )
    npx.chmod(0o755)
    if wrangler_on_path:
        tool = stub / "wrangler"
        tool.write_text('#!/bin/sh\necho \'[{"results": [{"n": 1}]}]\'\n', encoding="utf-8")
        tool.chmod(0o755)
    return str(stub)


def test_d1_query_runs_the_pinned_binary_not_npx(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Finding e69747ea: the transport ran `npx --no-install wrangler` from a temporary directory, which npm 11 answers with "npx canceled"; the pinned binary runs by path."""
    stub = _path_with(tmp_path, wrangler_on_path=True)
    monkeypatch.setattr(rings_run.control_db, "wrangler_env", lambda: {"PATH": stub})
    assert rings_run.d1_query("control-eu", "SELECT 1", []) == [{"n": 1}]


def test_d1_query_control_names_the_missing_install(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """THE CONTROL: with no wrangler on the same PATH the call refuses, with the database named and no statement."""
    stub = _path_with(tmp_path, wrangler_on_path=False)
    monkeypatch.setattr(rings_run.control_db, "wrangler_env", lambda: {"PATH": stub})
    with pytest.raises(RuntimeError, match=r"control-eu could not run") as raised:
        rings_run.d1_query("control-eu", "SELECT 1", [])
    assert "SELECT 1" not in str(raised.value)


def test_company_outside_its_window_exits_1_naming_the_window(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    r = rig(tmp_path)
    r.plane.add("c00000001", 3)
    # NOW is a Wednesday 12:00; the window opens Thursday 02:00.
    r.plane.add("c00000002", 4, window=("4", 2, 4))
    rc = r.run("--company", "c00000002")
    err = capsys.readouterr().err
    assert rc == 1, err
    assert r.kids.deployed() == []
    assert "company c00000002 is outside its upgrade window" in err


def test_the_company_rows_stage_the_executor_artifacts_before_the_proxy_deploy() -> None:
    """Live 2026-12-17: `rings_run --bench --resume` passed the account steps, then the proxy image build stopped on `workers/proxy/stage/ has no manifest.json`, because no company row staged the version's executor artifacts into the directory the Dockerfile binds."""
    row = rings_run.CompanyRow("c00000001", "acme0001", "eu", 3, 3, True, None, (), False)
    steps = rings_run.company_steps(target(row), ring="small", release_id="v1", previous="")
    ids = [s.id for s in steps]
    assert "executor-stage" in ids, ids
    assert ids.index("executor-stage") < ids.index("proxy-deploy")
    stage = next(s for s in steps if s.id == "executor-stage")
    argv = list(stage.argv)
    assert "rediacc_ci.deploy.executor_artifacts" in argv
    assert argv[argv.index("rediacc_ci.deploy.executor_artifacts") + 1] == "fetch"
    assert argv[argv.index("--version") + 1] == "{version}"
    assert argv[argv.index("--dest") + 1] == "workers/proxy/stage/"
    assert stage.cwd == "root"
    assert "acme" not in stage.id


def test_the_executor_stage_binds_the_r2_trio_beside_the_proxy_profile() -> None:
    """Live 2026-12-17: the bench proxy profile binds no R2 names, so `executor_artifacts fetch` stopped on `CLOUDFLARE_R2_ENDPOINT must be set` and the run rolled back."""
    row = rings_run.CompanyRow("c00000001", "acme0001", "eu", 3, 3, True, None, (), False)
    steps = rings_run.company_steps(target(row), ring="small", release_id="v1", previous="")
    stage = next(s for s in steps if s.id == "executor-stage")
    assert "r2-artifacts" in stage.profiles
    assert len(stage.profiles) == 2
