"""release_preview (agent/plans/PLAN-preprod-simulation.md P1 to P4): create renders the production [vars] key for key, smoke and stage always tear down, a failed delete exits non-zero and leaves exactly its registry row."""

from __future__ import annotations

import json
import pathlib
import shutil
import tomllib
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import account_api_smoke, deploy_signer, release_preview
from rediacc_ci.housekeeping import cf_inventory

if TYPE_CHECKING:
    from collections.abc import Callable

REAL = paths.repo_root()
SHA = "0123456789abcdef0123456789abcdef01234567"
SHA8 = SHA[:8]
REGIONS = ("eu", "us", "asia")
ENV = {
    "CLOUDFLARE_API_TOKEN": "cf-token",
    **{k: "v-" + k for k in release_preview.set_preview_worker_secrets.REQUIRED_NONEMPTY},
}
# What `wrangler d1 export` writes: a transaction, and a child table before its parent.
RAW_DUMP = (
    "BEGIN TRANSACTION;\n"
    "CREATE TABLE members (id TEXT, org TEXT REFERENCES organizations(id));\n"
    "INSERT INTO members VALUES('m1','o1');\n"
    "CREATE TABLE organizations (id TEXT PRIMARY KEY);\n"
    "INSERT INTO organizations VALUES('o1');\n"
    "COMMIT;\n"
)
GREEN = {
    "/account/api/v1/health": 200,
    "/account/api/v1/.well-known/server-info": 200,
    "/account/api/v1/portal/me": 401,
    "/account/api/v1/telemetry/config": 200,
}


class World:
    """A recording wrangler fake: the account's D1 databases and Workers, with planted failures."""

    def __init__(self, region: str, *, fail: Callable[[list[str]], bool] | None = None) -> None:
        self.source = tomllib.loads(
            (REAL / "workers/account" / ("wrangler.%s.toml" % region)).read_text()
        )["d1_databases"][0]["database_name"]
        self.d1: dict[str, str] = {self.source: "00000000-0000-4000-8000-00000000aaaa"}
        self.workers: set[str] = set()
        self.calls: list[list[str]] = []
        self.stdin: list[str | None] = []
        self.imported: list[str] = []
        self.fail = fail or (lambda _argv: False)

    def __call__(
        self, argv: list[str], _cwd: pathlib.Path, stdin: str | None
    ) -> deploy_signer.Result:
        self.calls.append(argv)
        self.stdin.append(stdin)
        ok = deploy_signer.Result(0, "", "")
        if self.fail(argv):
            return deploy_signer.Result(1, "", "boom")
        tail = argv[3:]
        if tail[:2] == ["d1", "export"]:
            out = next(a for a in tail if a.startswith("--output="))
            pathlib.Path(out.split("=", 1)[1]).write_text(RAW_DUMP, encoding="utf-8")
        elif tail[:2] == ["d1", "execute"] and any(a.startswith("--file=") for a in tail):
            path = next(a for a in tail if a.startswith("--file="))
            text = pathlib.Path(path.split("=", 1)[1]).read_text(encoding="utf-8")
            self.imported.append(text)
            # D1 exports tables alphabetically: unwrapped, a child row lands before its parent table (bench 2026-12-15).
            if not text.startswith("PRAGMA defer_foreign_keys=ON;\nPRAGMA foreign_keys=OFF;\n"):
                return deploy_signer.Result(
                    1, "", "X [ERROR] no such table: main.organizations: SQLITE_ERROR"
                )
        elif tail[:2] == ["d1", "create"]:
            self.d1[tail[2]] = "00000000-0000-4000-8000-%012d" % len(self.d1)
        elif tail[:2] == ["d1", "list"]:
            rows = [{"name": n, "uuid": u} for n, u in self.d1.items()]
            return deploy_signer.Result(0, json.dumps(rows), "")
        elif tail[:2] == ["d1", "delete"]:
            self.d1.pop(tail[2], None)
        elif tail[0] == "deploy":
            self.workers.add(tomllib.loads(pathlib.Path(tail[2]).read_text())["name"])
        elif tail[0] == "delete":
            self.workers.discard(tail[2])
        elif tail[:2] == ["deployments", "list"]:
            name = tail[tail.index("--name") + 1]
            if name in self.workers:
                return deploy_signer.Result(0, "[]", "")
            return deploy_signer.Result(
                1, "", "This Worker does not exist on your account. [code: 10007]"
            )
        return ok


@pytest.fixture
def tree(tmp_path: pathlib.Path) -> pathlib.Path:
    for rel in [f"workers/account/wrangler.{r}.toml" for r in REGIONS]:
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(REAL / rel, tmp_path / rel)
    signer = tmp_path / "workers/signer"
    signer.mkdir(parents=True)
    shutil.copy(REAL / "workers/signer/wrangler.preview.template.toml", signer)
    return tmp_path


@pytest.fixture
def inventory(tmp_path: pathlib.Path) -> pathlib.Path:
    path = tmp_path / "cloud-inventory.json"
    shutil.copy(REAL / cf_inventory.INVENTORY_REL, path)
    return path


def _stage(tree, world, inventory, **kw):
    return release_preview.stage(
        tree,
        region=kw.pop("region", "eu"),
        sha=SHA,
        env=ENV,
        run=world,
        fetch=kw.pop("fetch", lambda url: (GREEN[url.split("rediacc.workers.dev")[1]], "")),
        sleep=lambda _s: None,
        ready=lambda _u: True,
        keygen=lambda: ("priv-key-value", "pub-key-value"),
        inventory=inventory,
        **kw,
    )


def _registered(inventory: pathlib.Path) -> list[str]:
    doc = json.loads(inventory.read_text())
    return sorted(r["name"] for r in doc["resources"] if r.get("name", "").startswith("rel-"))


@pytest.mark.parametrize("region", REGIONS)
def test_create_renders_every_production_var_and_binds_only_the_copy(
    tree: pathlib.Path, inventory: pathlib.Path, region: str
) -> None:
    world = World(region)
    state = release_preview.create(
        tree,
        region=region,
        sha=SHA,
        env=ENV,
        run=world,
        ready=lambda _u: True,
        sleep=lambda _s: None,
        keygen=lambda: ("priv-key-value", "pub-key-value"),
        inventory=inventory,
    )
    name = release_preview.worker_name(SHA8, region)
    config = tree / "workers/account/.generated" / ("wrangler.%s.toml" % name)
    doc = tomllib.loads(config.read_text())
    prod = tomllib.loads((tree / "workers/account" / ("wrangler.%s.toml" % region)).read_text())
    for key, value in prod["vars"].items():
        if key in release_preview.PREVIEW_OVERRIDES:
            assert doc["vars"][key] == release_preview.PREVIEW_OVERRIDES[key]
        else:
            assert doc["vars"][key] == str(value)
    assert doc["vars"]["SIGNERLESS_PREVIEW"] == "true"
    assert "routes" not in doc
    assert "route" not in doc
    assert [(d["binding"], d["database_name"]) for d in doc["d1_databases"]] == [
        ("DB", release_preview.db_name(SHA8, region))
    ]
    assert "r2_buckets" not in doc
    assert {r["kind"] for r in state.rows} == {"d1", "signer", "worker"}
    assert all(r["ok"] for r in state.rows)
    assert name in world.workers
    assert _registered(inventory) == sorted(
        [name, release_preview.signer_name(SHA8, region), release_preview.db_name(SHA8, region)]
    )


@pytest.mark.parametrize("region", ["eu", "us", "asia"])
def test_the_signer_props_carry_the_previews_own_region(tree: pathlib.Path, region: str) -> None:
    """The LICENSE_SIGNER props name the region being previewed (eu is the silent control)."""
    text = (tree / "workers/account/wrangler.eu.toml").read_text()
    rendered = release_preview.render_worker_config(
        text, name="rel-x", signer="rel-x-signer", db="rel-x-db", db_id="id", region=region
    )
    props = tomllib.loads(rendered)["services"][0]["props"]
    assert props == {"tier": "shared", "region": region}


def test_a_dropped_production_var_reds_the_renderer(tree: pathlib.Path) -> None:
    text = (tree / "workers/account/wrangler.eu.toml").read_text()
    rendered = release_preview.render_worker_config(
        text, name="rel-x", signer="rel-x-signer", db="rel-x-db", db_id="id", region="eu"
    )
    assert release_preview.config_refusals(rendered, text, name="rel-x", db="rel-x-db") == []
    dropped = rendered.replace("ACCOUNT_FORENSICS_S3_BUCKET", "ZZ_ACCOUNT_FORENSICS_S3_BUCKET")
    reasons = release_preview.config_refusals(dropped, text, name="rel-x", db="rel-x-db")
    assert any("ACCOUNT_FORENSICS_S3_BUCKET" in r for r in reasons)
    routed = 'routes = [{ pattern = "x.example/*", zone_name = "example" }]\n' + rendered
    assert any(
        "no route" in r
        for r in release_preview.config_refusals(routed, text, name="rel-x", db="rel-x-db")
    )


def _create(tree, world, inventory, **kw):
    return release_preview.create(
        tree,
        region=kw.pop("region", "eu"),
        sha=SHA,
        env=ENV,
        run=world,
        ready=lambda _u: True,
        sleep=lambda _s: None,
        keygen=lambda: ("priv-key-value", "pub-key-value"),
        inventory=inventory,
        **kw,
    )


def _ticks(*readings: float) -> Callable[[], float]:
    it = iter(readings)
    return lambda: next(it)


def test_create_refuses_a_renderer_that_drops_a_production_var(
    tree: pathlib.Path, inventory: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    real = release_preview.render_worker_config

    def dropping(text: str, **kw: str) -> str:
        return real(text, **kw).replace("ACCOUNT_FORENSICS_S3_BUCKET", "ZZ_DROPPED")

    monkeypatch.setattr(release_preview, "render_worker_config", dropping)
    world = World("eu")
    with pytest.raises(release_preview.CreateFailedError) as err:
        _create(tree, world, inventory)
    assert "ACCOUNT_FORENSICS_S3_BUCKET" in str(err.value)
    assert release_preview.worker_name(SHA8, "eu") not in world.workers
    assert not err.value.state.rows[-1]["ok"]


def test_create_records_how_long_the_export_held_the_source(
    tree: pathlib.Path, inventory: pathlib.Path
) -> None:
    world = World("eu")
    state = _create(tree, world, inventory, clock=_ticks(100.0, 112.5))
    row = next(r for r in state.rows if r["kind"] == "d1")
    assert row["ok"]
    assert "export held %s for 12.5s" % world.source in row["detail"]


def test_create_an_export_past_the_budget_fails_before_the_import(
    tree: pathlib.Path, inventory: pathlib.Path
) -> None:
    world = World("eu")
    over = release_preview.EXPORT_BUDGET_S + 0.5
    with pytest.raises(release_preview.CreateFailedError) as err:
        _create(tree, world, inventory, clock=_ticks(0.0, over))
    assert "past the" in str(err.value)
    assert world.source in str(err.value)
    assert not any(a[3:5] == ["d1", "execute"] for a in world.calls)
    assert not any(a[3:4] == ["deploy"] for a in world.calls)
    made = [(r.kind, r.name) for r in err.value.state.resources]
    assert made == [("d1", release_preview.db_name(SHA8, "eu"))]


def test_no_secret_value_reaches_argv(tree: pathlib.Path, inventory: pathlib.Path) -> None:
    world = World("eu")
    release_preview.create(
        tree,
        region="eu",
        sha=SHA,
        env=ENV,
        run=world,
        ready=lambda _u: True,
        sleep=lambda _s: None,
        keygen=lambda: ("priv-key-value", "pub-key-value"),
        inventory=inventory,
    )
    flat = " ".join(" ".join(a) for a in world.calls)
    assert "priv-key-value" not in flat
    assert "v-ACCOUNT_JWT_SECRET" not in flat
    assert any(s and "priv-key-value" in s for s in world.stdin)


def test_a_missing_required_secret_creates_nothing(
    tree: pathlib.Path, inventory: pathlib.Path
) -> None:
    world = World("eu")
    env = {k: v for k, v in ENV.items() if k != "ACCOUNT_JWT_SECRET"}
    with pytest.raises(release_preview.CreateFailedError):
        release_preview.create(tree, region="eu", sha=SHA, env=env, run=world, inventory=inventory)
    assert world.calls == []
    assert _registered(inventory) == []


def test_smoke_and_stage_green_tears_down_and_exits_0(tree, inventory) -> None:
    world = World("eu")
    code, state = _stage(tree, world, inventory)
    assert code == 0
    assert world.workers == set()
    assert set(world.d1) == {world.source}
    assert [r["op"] for r in state.rows if r["op"] == "delete"] == ["delete"] * 3
    assert _registered(inventory) == []


def test_smoke_a_planted_500_exits_1_and_still_tears_down(tree, inventory) -> None:
    world = World("eu")
    bad = dict(GREEN, **{"/account/api/v1/portal/me": 500})
    code, state = _stage(
        tree, world, inventory, fetch=lambda url: (bad[url.split("rediacc.workers.dev")[1]], "")
    )
    assert code == 1
    assert world.workers == set()
    assert set(world.d1) == {world.source}
    assert all(r["ok"] for r in state.rows if r["op"] == "delete")


def test_stage_a_create_failing_halfway_tears_down_what_it_made(tree, inventory) -> None:
    world = World(
        "eu", fail=lambda argv: "secret" in argv and "bulk" in argv and "rel-" in " ".join(argv)
    )
    # The signer's secret push fails: the D1 copy and the registered signer row exist by then.
    code, state = _stage(tree, world, inventory)
    assert code == 1
    assert set(world.d1) == {world.source}
    assert world.workers == set()
    assert _registered(inventory) == []
    assert any(r["op"] == "create" and not r["ok"] for r in state.rows)


def test_teardown_a_failed_d1_delete_exits_non_zero_and_names_the_database(tree, inventory) -> None:
    db = release_preview.db_name(SHA8, "eu")
    world = World("eu", fail=lambda argv: argv[3:5] == ["d1", "delete"])
    code, state = _stage(tree, world, inventory)
    assert code == release_preview.EXIT_TEARDOWN
    survivors = [r for r in state.rows if r["op"] == "delete" and not r["ok"]]
    assert [(r["kind"], r["name"]) for r in survivors] == [("d1", db)]
    assert db in world.d1
    assert world.workers == set()


def test_registry_a_planted_teardown_failure_leaves_exactly_one_registered_resource(
    tree, inventory
) -> None:
    db = release_preview.db_name(SHA8, "eu")
    world = World("eu", fail=lambda argv: argv[3:5] == ["d1", "delete"])
    _stage(tree, world, inventory)
    assert _registered(inventory) == [db]


def _worker_state() -> release_preview.State:
    state = release_preview.State("eu", SHA8)
    state.resources.append(release_preview.Resource("worker", "rel-x"))
    return state


def _runner(read: deploy_signer.Result) -> Callable[..., deploy_signer.Result]:
    """Deletes succeed; the `deployments list` read answers READ."""

    def run(argv: list[str], _cwd: pathlib.Path, _stdin: str | None) -> deploy_signer.Result:
        if argv[3:5] == ["deployments", "list"]:
            return read
        return deploy_signer.Result(0, "", "")

    return run


def test_a_failed_deployments_read_is_not_a_gone_worker(
    tree: pathlib.Path, inventory: pathlib.Path
) -> None:
    """An auth error on the read-back says nothing about the Worker: it stays a survivor, its registry row stays, and the row names the failure."""
    state = _worker_state()
    run = _runner(deploy_signer.Result(1, "", "Authentication error [code: 10000]"))
    survivors = release_preview.teardown(tree, state, run=run, inventory=inventory)
    assert [r.name for r in survivors] == ["rel-x"]
    detail = state.rows[-1]["detail"]
    assert not state.rows[-1]["ok"]
    assert "deployments list failed (rc 1)" in detail


def test_a_worker_the_account_does_not_hold_reads_back_as_gone(
    tree: pathlib.Path, inventory: pathlib.Path
) -> None:
    """Control: the not-found answer is what proves a delete."""
    state = _worker_state()
    run = _runner(
        deploy_signer.Result(1, "", "This Worker does not exist on your account. [code: 10007]")
    )
    assert release_preview.teardown(tree, state, run=run, inventory=inventory) == []
    assert state.rows[-1]["ok"]


def test_the_leftover_token_refusal_prints_a_count_never_the_token(
    tree: pathlib.Path, inventory: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    real = deploy_signer.render
    monkeypatch.setattr(
        deploy_signer,
        "render",
        lambda template, values: real(template, values) + "\nx = @SECRET_SHAPED@\n",
    )
    world = World("eu")
    with pytest.raises(release_preview.CreateFailedError) as err:
        _create(tree, world, inventory)
    message = str(err.value)
    assert "1 unrendered token(s)" in message
    assert "SECRET_SHAPED" not in message
    assert all("SECRET_SHAPED" not in r["detail"] for r in err.value.state.rows)


def test_a_bad_sha_or_region_is_refused() -> None:
    with pytest.raises(release_preview.PreviewError):
        release_preview.check_inputs("eu", "not-a-sha")
    with pytest.raises(release_preview.PreviewError):
        release_preview.check_inputs("EU; rm", SHA)
    assert account_api_smoke.DEFAULT_ATTEMPTS > 0


def test_the_copy_imports_the_dump_inside_the_fk_wrapper(
    tree: pathlib.Path, inventory: pathlib.Path
) -> None:
    """Bench 2026-12-15: the raw export failed `no such table: main.organizations`; the import is clone_d1's wrapped file."""
    world = World("eu")
    state = _create(tree, world, inventory)
    assert next(r for r in state.rows if r["kind"] == "d1")["ok"]
    (text,) = world.imported
    lines = text.splitlines()
    assert lines[:2] == ["PRAGMA defer_foreign_keys=ON;", "PRAGMA foreign_keys=OFF;"]
    assert lines[-1] == "PRAGMA foreign_keys=ON;"
    assert 'DROP TABLE IF EXISTS "organizations";' in lines
    assert "BEGIN TRANSACTION;" not in lines
    assert "COMMIT;" not in lines


def test_a_failed_import_names_wranglers_error(tree: pathlib.Path, inventory: pathlib.Path) -> None:
    world = World("eu", fail=lambda argv: argv[3:5] == ["d1", "execute"])
    with pytest.raises(release_preview.CreateFailedError) as err:
        _create(tree, world, inventory)
    assert "d1 import into the copy failed (rc 1)" in str(err.value)
    assert "boom" in str(err.value)
