"""The release table per PLAN-preprod-simulation D-order (box W1): region-major rows, the preview stage before each region's deploy rows, the real-edge smoke after each account deploy and secrets, and the teardown row that always runs.

The executor tests drive `local.Run` with a recording runner that answers rc 1 for one planted module and region, and every other row rc 0. Nothing reaches a network.
"""

from __future__ import annotations

import typing

from rediacc_ci import paths
from rediacc_ci.release import local
from rediacc_ci.tests.test_release_local import FakeRunner, _tmp_root, ids, no_prereqs

if typing.TYPE_CHECKING:
    import pathlib

    import pytest

ROOT = paths.repo_root()
REGIONS = ["eu", "us", "asia"]
INTERNAL = ("channel-version", "gates", "release-run", "release-record")


def test_the_rows_run_region_major() -> None:
    for workers_only in (False, True):
        order = ids(local.plan(REGIONS, workers_only=workers_only))
        last_eu = max(i for i, s in enumerate(order) if s.endswith("-eu") and "deploy" in s)
        first_us = min(i for i, s in enumerate(order) if s == "order-us")
        last_us = max(i for i, s in enumerate(order) if s.endswith("-us") and "deploy" in s)
        first_asia = min(i for i, s in enumerate(order) if s == "order-asia")
        assert last_eu < first_us, "eu's deploy rows end before us's begin"
        assert last_us < first_asia


def test_each_region_runs_preview_then_signer_then_account_then_the_real_edge_smoke() -> None:
    for workers_only in (False, True):
        order = ids(local.plan(REGIONS, workers_only=workers_only))
        for region in REGIONS:
            at = {
                name: order.index("%s-%s" % (name, region))
                for name in (
                    "order",
                    "record-before",
                    "release-preview",
                    "control-db",
                    "signer-deploy",
                    "account-deploy",
                    "account-secrets",
                    "edge-region-smoke",
                    "proxy-deploy",
                )
            }
            assert (
                at["order"]
                < at["record-before"]
                < at["release-preview"]
                < at["control-db"]
                < at["signer-deploy"]
                < at["account-deploy"]
                < at["account-secrets"]
                < at["edge-region-smoke"]
                < at["proxy-deploy"]
            ), region


def test_the_teardown_row_always_runs_and_is_armed_by_the_stage() -> None:
    steps = {s.id: s for s in local.plan(REGIONS)}
    for region in REGIONS:
        row = steps["release-preview-teardown-%s" % region]
        assert row.always
        assert row.arm == "release-preview-%s" % region
        assert "teardown" in row.argv
        stage = steps["release-preview-%s" % region]
        assert "stage" in stage.argv
        assert not stage.always


def test_the_preview_stage_runs_under_the_preview_keys_too() -> None:
    """The stage builds the preview Worker's secret document, which refuses an empty ACCOUNT_X25519_PRIVATE_KEY; deploy-workers alone lacks it, and the bench ring release failed on exactly that (2026-12-15, fixed for the ring in aba3c9aef7)."""
    steps = {s.id: s for s in local.plan(REGIONS)}
    for region in REGIONS:
        profiles = steps["release-preview-%s" % region].profiles
        assert "release-preview" in profiles, (region, profiles)
        assert "deploy-workers" in profiles, (region, profiles)


def test_the_edge_smoke_reads_the_region_and_the_before_record() -> None:
    steps = {s.id: s for s in local.plan(REGIONS)}
    for region in REGIONS:
        argv = steps["edge-region-smoke-%s" % region].argv
        assert argv[argv.index("--region") + 1] == region
        assert argv[argv.index("--record") + 1] == "{out}/%s/before.json" % region
        assert "rediacc_ci.deploy.edge_region_smoke" in argv


def _drive(
    tmp_path: pathlib.Path, red: tuple[str, str] | None
) -> tuple[local.Run, list[str], list[list[str]]]:
    """Run the three regions' table with `red` = (module word, region) answering rc 1."""
    root = _tmp_root(tmp_path)
    steps = local.plan(REGIONS, workers_only=True)
    ctx = local.base_context(root, REGIONS, True)
    ctx.update(version="9.9.9", out=str(tmp_path / "out"), run_id="t", sha="a" * 40)
    calls: list[list[str]] = []

    def runner(argv, cwd, env, capture):
        del cwd, env, capture
        calls.append(list(argv))
        if red and red[0] in " ".join(argv) and red[1] in argv:
            return 1, ""
        return 0, ""

    internal: dict[str, typing.Callable[[local.Step, local.Run], int]] = dict.fromkeys(
        INTERNAL, lambda _s, _r: 0
    )
    run = local.Run(root, ctx, runner=runner, internal=internal)
    run.execute(steps)
    return run, [r.id for r in run.results], calls


def test_a_green_run_stages_smokes_and_tears_down_every_region_in_order(
    tmp_path: pathlib.Path,
) -> None:
    run, done, _calls = _drive(tmp_path, None)
    assert run.failed == ""
    for region in REGIONS:
        for name in ("release-preview", "account-deploy", "edge-region-smoke", "proxy-deploy"):
            assert "%s-%s" % (name, region) in done
        assert "release-preview-teardown-%s" % region in done
    assert done.index("proxy-deploy-eu") < done.index("release-preview-us")
    assert done.index("proxy-deploy-us") < done.index("release-preview-asia")


def test_a_preview_red_for_us_runs_eus_production_rows_and_none_of_us_or_asia(
    tmp_path: pathlib.Path,
) -> None:
    run, done, _calls = _drive(tmp_path, ("release_preview stage", "us"))
    assert run.failed == "release-preview-us"
    assert {"account-deploy-eu", "edge-region-smoke-eu", "proxy-deploy-eu"} <= set(done)
    assert not [d for d in done if d.startswith(("account-deploy-us", "proxy-deploy-us"))]
    assert not [d for d in done if d.endswith("-asia") and "release-preview" not in d]
    assert "account-deploy-asia" not in done
    # The preview's teardown still ran for the region whose stage was red.
    assert "release-preview-teardown-us" in done


def test_the_preview_control_fails_without_the_stage_row(tmp_path: pathlib.Path) -> None:
    """The planted red above only stops us's production rows because the stage row sits before them; with the row removed the same red plants nothing and us deploys."""
    root = _tmp_root(tmp_path)
    steps = [
        s for s in local.plan(REGIONS, workers_only=True) if not s.id.startswith("release-preview")
    ]
    ctx = local.base_context(root, REGIONS, True)
    ctx.update(version="9.9.9", out=str(tmp_path / "out"), run_id="t", sha="a" * 40)

    def runner(argv, cwd, env, capture):
        del cwd, env, capture
        return (1, "") if "release_preview" in " ".join(argv) and "us" in argv else (0, "")

    internal: dict[str, typing.Callable[[local.Step, local.Run], int]] = dict.fromkeys(
        INTERNAL, lambda _s, _r: 0
    )
    run = local.Run(root, ctx, runner=runner, internal=internal)
    run.execute(steps)
    assert "account-deploy-us" in [r.id for r in run.results]


def test_a_real_edge_red_for_eu_runs_no_row_of_us_or_asia(tmp_path: pathlib.Path) -> None:
    run, done, calls = _drive(tmp_path, ("edge_region_smoke", "eu"))
    assert run.failed == "edge-region-smoke-eu"
    assert "account-deploy-eu" in done
    assert not [
        d
        for d in done
        if d.endswith(("-us", "-asia")) and "teardown" not in d and "record-after" not in d
    ]
    # No account rollback command ran: the only rollback row is the proxy's `deploy_record rollback`.
    rollbacks = [c for c in calls if "rollback" in " ".join(c)]
    assert all("deploy_record" in " ".join(c) for c in rollbacks)
    assert not [c for c in calls if "deploy_account" in " ".join(c) and "us" in c]


def test_the_dry_run_prints_stage_deploy_and_smoke_rows_region_by_region(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(local, "prereq_refusals", no_prereqs)
    rc = local.main(
        ["--channel", "edge", "--workers-only", "--dry-run"],
        runner=FakeRunner(),
        gates=lambda _root, _version, _ctx: local.GateResult([], [], unjudged=0),
    )
    out = capsys.readouterr().out
    assert rc == 0
    wanted = []
    for region in REGIONS:
        wanted += [
            "release-preview-%s" % region,
            "account-deploy-%s" % region,
            "edge-region-smoke-%s" % region,
        ]
    positions = [out.index("] %s " % w) for w in wanted]
    assert positions == sorted(positions), "rows are not region by region"
