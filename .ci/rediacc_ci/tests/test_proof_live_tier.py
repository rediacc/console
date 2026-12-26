"""`rediacc_ci.proof.live_tier`: the check registry (fixed argv only), expansion, the Accept line, the live row and its judge `validate_row`, the kept-log digest and the ledger read.

Each judge is shown failing on a planted defect beside a healthy control. The git and log checks of `validate_row` run over the console-with-two-submodules `World` of test_proof_surfaces; nothing reads the live tree but the committed registry.
"""

from __future__ import annotations

import copy
import dataclasses
import hashlib
import json
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci import paths
from rediacc_ci import well_known as WK
from rediacc_ci.deploy import deploy_proxy
from rediacc_ci.ops import deploy_bench
from rediacc_ci.proof import live_tier as LT
from rediacc_ci.proof import receipt as R
from rediacc_ci.proof import surfaces as S
from rediacc_ci.review import successor as SUCC
from rediacc_ci.tests.retired_hosts import RETIRED_BENCH_ORIGIN
from rediacc_ci.tests.test_proof_surfaces import REGISTRY_RELS, World, _commit, _git, _write
from rediacc_ci.well_known import BENCH_ORIGIN

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Callable

HEAD = "c" * 40
TREE = "d" * 40
PTR_R = "a" * 40
PTR_A = "b" * 40
UUID = "6b822ba9-1111-4222-8333-444455556666"
# The registry's own argv for cli-bench at bench, so a step change in the map moves the rows with it.
CLI_ARGV = [list(r.argv) for r in LT.expand(LT.registry()["cli-bench"], "bench")]


def _raw_live() -> dict[str, Any]:
    return copy.deepcopy(json.loads(S.MAP_PATH.read_text(encoding="utf-8"))["tiers"]["live"])


def _ident(surfaces: list[str], **over: Any) -> dict[str, Any]:
    ident: dict[str, Any] = {
        "tree": TREE,
        "head": HEAD,
        "dirty": False,
        "inputs": "e" * 64,
        "surfaces": surfaces,
        "submodules": {
            "private/renet": {"pointer": PTR_R, "checkout": PTR_R, "modified": False},
            "private/account": {"pointer": PTR_A, "checkout": PTR_A, "modified": False},
        },
        "renet": None,
    }
    ident.update(over)
    return ident


def _cli_row(**over: Any) -> dict[str, Any]:
    """A healthy VERIFIED cli-bench row: the tree deploy, no VM phase."""
    body: dict[str, Any] = {
        "at": "2026-10-28T10:00:00Z",
        "by": "d778be9d",
        "plan": "agent/plans/PLAN-demo.md",
        "box": "0f30f980",
        "target": "bench",
        "region": None,
        "deploy": {
            "surface": "cli",
            "worker": None,
            "version_id": f"cli:{HEAD}",
            "source": "tree",
            "deployed_head": HEAD,
            "confirmed_live": True,
        },
        "check": {
            "id": "cli-bench",
            "args": [],
            "argv": copy.deepcopy(CLI_ARGV),
            "rc": 0,
            "duration_s": 1.5,
            "log_sha256": "a" * 64,
            "tail": ["subscription: active"],
        },
        "ladder": {"vm": None},
    }
    body.update(over)
    return LT.build_row(_ident(["cli"]), R.VERIFIED, **body)


def _account_row(ladder: dict[str, Any] | None = None) -> dict[str, Any]:
    """A healthy VERIFIED account-smoke row: the bench cache deploy, the account VM phase; `ladder` replaces the default admitting run id."""
    argv = [list(r.argv) for r in LT.expand(LT.registry()["account-smoke"], "bench")]
    return LT.build_row(
        _ident(["account"]),
        R.VERIFIED,
        at="2026-10-28T10:00:00Z",
        by="d778be9d",
        plan="agent/plans/PLAN-demo.md",
        box="114951f1",
        target="bench",
        region="eu",
        deploy={
            "surface": "account",
            "worker": "rediacc-account-bench",
            "version_id": UUID,
            "source": "bench-cache",
            "deployed_head": HEAD,
            "confirmed_live": True,
        },
        check={
            "id": "account-smoke",
            "args": [],
            "argv": argv,
            "rc": 0,
            "duration_s": 2.0,
            "log_sha256": "b" * 64,
            "tail": ['{"status":"ok"}'],
        },
        ladder=ladder or {"vm": "vmc-10280533-5ddf37"},
    )


# ------------------------------------------------------------------ the registry


def test_the_committed_registry_parses_with_fixed_argv_only() -> None:
    checks = LT.registry()
    assert set(checks) == {
        "account-smoke",
        "proxy-ready",
        "cli-bench",
        "www-smoke",
        "renet-live",
        "enterprise-proof",
        "agent-grant-rehydrate",
        "agent-grant-cascade",
        "policy-record-roundtrip",
        "backup-maintenance",
        "mcp-inspector",
        "mcp-load",
    }
    for check in checks.values():
        for step in check.steps:
            assert step.argv[0] not in LT.REFUSED_PROGRAMS
            assert LT._placeholders(step.argv) <= {"origin", "config", "machine", "www_origin"}
    assert checks["renet-live"].per_machine
    assert checks["renet-live"].deploy == LT.RENET_HASH
    assert checks["account-smoke"].deploy == LT.BENCH_CACHE


def test_the_only_www_check_is_recorded_by_the_bench_www_deploy() -> None:
    """www-smoke reads the record `deploy_www --target bench` writes, so a run of it can be VERIFIED; its root step aims at the `www.` host beside the bench origin, not at the account server's apex."""
    covering = {cid: c for cid, c in LT.registry().items() if "www" in c.surfaces}
    assert set(covering) == {"www-smoke"}
    www = covering["www-smoke"]
    assert www.deploy == LT.BENCH_WWW_CACHE
    assert www.surfaces == {"www"}
    assert tuple(www.targets) == ("bench",)
    assert LT.DEPLOY_SURFACE[LT.BENCH_WWW_CACHE] == "www"
    assert LT.DEPLOY_RECORD_SURFACES[LT.BENCH_WWW_CACHE] == ("www",)
    (run,) = LT.expand(www, "bench")
    assert run.argv[-1] == f"https://{WK.WWW_BENCH_HOST}/"


def test_the_www_origin_follows_a_regional_bench_host() -> None:
    entry = LT.target_entry("bench", "eu")
    assert entry["www_origin"] == "https://www." + entry["origin"][len("https://") :]


BROKEN_REGISTRIES: list[tuple[Callable[[dict[str, Any]], object], str]] = [
    (lambda m: m.__setitem__("checks", {}), "checks is empty"),
    (lambda m: m.__setitem__("targets", {}), "targets is empty"),
    (
        lambda m: m["checks"]["cli-bench"]["steps"][0]["argv"].append("{args}"),
        "the only parameters",
    ),
    (
        lambda m: m["checks"]["cli-bench"]["steps"][0].__setitem__("argv", ["bash", "-c", "x"]),
        "shell or a no-op",
    ),
    (
        lambda m: m["checks"]["cli-bench"]["steps"][0].__setitem__("argv", ["true"]),
        "shell or a no-op",
    ),
    (lambda m: m["checks"]["cli-bench"]["steps"][0].__setitem__("argv", []), "non-empty list"),
    (lambda m: m["checks"]["cli-bench"].__setitem__("targets", ["edge"]), "targets"),
    (lambda m: m["checks"]["cli-bench"].__setitem__("surfaces", ["renet"]), "admits none"),
    (lambda m: m["checks"]["cli-bench"].__setitem__("surfaces", ["gpu"]), "known surfaces"),
    (lambda m: m["checks"]["cli-bench"].__setitem__("deploy", "believed"), "deploy"),
    (lambda m: m["checks"]["cli-bench"].__setitem__("steps", []), "steps is empty"),
    (
        lambda m: m["checks"]["cli-bench"]["steps"][0].__setitem__("expect", "anything"),
        "expect",
    ),
    (
        lambda m: m["checks"]["cli-bench"]["steps"][0].__setitem__("timeout_s", 0),
        "timeout_s",
    ),
    (lambda m: m["checks"]["renet-live"]["steps"].pop(), "no renet-hash step"),
    (lambda m: m["checks"]["renet-live"].__setitem__("per_machine", False), "the only parameters"),
    (lambda m: m["targets"]["hostinger"].__setitem__("machines", []), "names no machines"),
    (lambda m: m["targets"]["hostinger"].pop("config"), "needs ['config']"),
    (lambda m: m["targets"]["bench"].pop("origin_wk"), "needs ['origin']"),
    (
        lambda m: m["targets"]["bench"].__setitem__("origin_wk", "WK_NOT_A_KEY"),
        "is not a key of",
    ),
    (
        lambda m: m["targets"]["bench"].__setitem__("origin", "https://bench.example"),
        "is a literal",
    ),
    (
        lambda m: m["checks"]["cli-bench"]["steps"][0].__setitem__("expect", "renet-hash"),
        "has a renet-hash step",
    ),
]


@pytest.mark.parametrize(("mutate", "needle"), BROKEN_REGISTRIES)
def test_a_broken_registry_is_refused(
    mutate: Callable[[dict[str, Any]], object], needle: str
) -> None:
    raw = _raw_live()
    LT.parse_checks(raw)
    mutate(raw)
    with pytest.raises(LT.RegistryError, match=needle.replace("[", r"\[").replace("]", r"\]")):
        LT.parse_checks(raw)


def test_expand_fills_only_registry_values() -> None:
    checks = LT.registry()
    smoke = LT.expand(checks["account-smoke"], "bench")
    assert [r.argv[-1] for r in smoke] == [
        BENCH_ORIGIN + "/account/api/v1/health",
        BENCH_ORIGIN + "/account/api/v1/.well-known/server-info",
    ]
    renet = LT.expand(checks["renet-live"], "hostinger")
    assert [(r.step.id, r.machine) for r in renet] == [
        ("status", "hostinger"),
        ("hash", "hostinger"),
    ]
    assert renet[0].argv == (
        "./rdc.sh",
        "--config",
        "eu-bench",
        "machine",
        "status",
        "hostinger",
        "-o",
        "json",
    )
    assert LT.rebuild_argv(checks["renet-live"], "hostinger") == ("./rdc.sh", "--version")


def test_cli_bench_expands_to_its_pinned_argv() -> None:
    """CLI_ARGV is derived from the registry so the healthy rows track it; this literal pins the expansion itself, so a changed cli-bench step fails here and is reviewed rather than moving the fixtures silently (review dbc38bbc.1)."""
    runs = LT.expand(LT.registry()["cli-bench"], "bench")
    assert [(r.step.id, r.argv) for r in runs] == [
        ("subscription", ("./rdc.sh", "--config", "eu-bench", "plan", "status")),
    ]
    assert [list(r.argv) for r in runs] == CLI_ARGV


def test_a_machine_outside_the_registry_is_refused() -> None:
    renet = LT.registry()["renet-live"]
    assert LT.expand(renet, "hostinger", "hostinger")
    with pytest.raises(LT.RegistryError, match=r"not in tiers\.live\.targets\.hostinger\.machines"):
        LT.expand(renet, "hostinger", "prod-1")


def test_a_machine_for_a_check_that_takes_none_is_refused() -> None:
    with pytest.raises(LT.RegistryError, match="does not run per machine"):
        LT.expand(LT.registry()["cli-bench"], "bench", "hostinger")


def test_a_check_on_a_target_it_does_not_name_is_refused() -> None:
    with pytest.raises(LT.RegistryError, match="not 'hostinger'"):
        LT.expand(LT.registry()["account-smoke"], "hostinger")


@pytest.mark.parametrize("args", [["--force"], ["machine="], ["machine=a", "machine=b"], ["x=y"]])
def test_free_arguments_are_refused(args: list[str]) -> None:
    assert LT.machine_of_args(["machine=hostinger"]) == "hostinger"
    assert LT.machine_of_args([]) is None
    with pytest.raises(LT.RegistryError, match="not a registry parameter"):
        LT.machine_of_args(args)


def test_row_surfaces_keep_what_the_plan_touched_the_check_covers_and_the_target_admits() -> None:
    checks = LT.registry()
    assert LT.row_surfaces({"cli", "renet", "account"}, checks["renet-live"], "hostinger") == [
        "cli",
        "renet",
    ]
    assert LT.row_surfaces({"account"}, checks["renet-live"], "hostinger") == []
    assert LT.judge_surfaces(["cli"], checks["renet-live"]) == {"cli", "renet"}
    assert LT.judge_surfaces(["cli"], checks["cli-bench"]) == {"cli"}


# ------------------------------------------------------------------ the Accept line

PLAN = """# PLAN: demo

## Tasks

- [ ] LP-bench [live] the cli on bench
  - Accept: `live-proof bench cli-bench`
- [ ] LP-hostinger [live] renet on hostinger
  - some note
  - Accept: live-proof hostinger renet-live machine=hostinger
- [ ] LP-bench [live] no accept line
- [ ] next box
  - Accept: live-proof bench account-smoke
"""


def test_accept_of_reads_the_sub_line_of_its_own_box_only() -> None:
    lines = PLAN.splitlines()
    first = lines.index("- [ ] LP-bench [live] the cli on bench")
    second = lines.index("- [ ] LP-hostinger [live] renet on hostinger")
    third = lines.index("- [ ] LP-bench [live] no accept line")
    assert LT.accept_of(PLAN, first) == LT.Accept("bench", "cli-bench", ())
    assert LT.accept_of(PLAN, second) == LT.Accept(
        "hostinger", "renet-live", ("machine=hostinger",)
    )
    assert LT.accept_of(PLAN, third) is None


# ------------------------------------------------------------------ the row and its judge


def test_a_healthy_row_is_valid_and_its_id_round_trips() -> None:
    row = _cli_row()
    assert LT.validate_row(row) == []
    again = json.loads(json.dumps(row, separators=(",", ":")))
    assert again["id"] == R.row_id(again) == row["id"]
    assert row["id"].startswith("lp-")
    assert len(row["id"]) == 15
    assert LT.validate_row(_account_row()) == []


def _reid(row: dict[str, Any]) -> None:
    row.pop("id")
    row["id"] = R.row_id(row)


def _plant(path: str, value: object) -> Callable[[dict[str, Any]], None]:
    keys = path.split(".")

    def apply(row: dict[str, Any]) -> None:
        node = row
        for k in keys[:-1]:
            node = node[k]
        node[keys[-1]] = value
        _reid(row)

    return apply


def _no_reid(row: dict[str, Any]) -> None:
    row["by"] = "someone-else"


ROW_PLANTS: list[tuple[str, Callable[[dict[str, Any]], None], str]] = [
    ("free argv", _plant("check.argv", [["./rdc.sh", "repo", "delete"]]), "registry's argv"),
    ("argv of another target", _plant("target", "hostinger"), "not 'hostinger'"),
    ("free argument", _plant("check.args", ["--force"]), "not a registry parameter"),
    ("unknown check", _plant("check.id", "true"), "not in the registry"),
    ("failed rc", _plant("check.rc", 1), "check.rc is 1"),
    ("FAILED status", _plant("status", R.FAILED), "VERIFIED rows only"),
    ("dirty tree", _plant("dirty", True), "dirty-tree"),
    ("id mismatch", _no_reid, "id does not hash"),
    ("malformed version", _plant("deploy.version_id", "cli:HEAD"), "malformed"),
    ("deploy of another head", _plant("deploy.deployed_head", "9" * 40), "deployed_head"),
    ("unconfirmed deploy", _plant("deploy.confirmed_live", False), "confirmed_live"),
    ("schema", _plant("schema", 2), "schema 2"),
    ("tier", _plant("tier", "vm"), "tier is 'vm'"),
    ("secret in tail", _plant("check.tail", ["token ghp_" + "A" * 36]), "secret shape"),
    ("long tail", _plant("check.tail", ["x"] * 21), "at most 20"),
    ("log digest shape", _plant("check.log_sha256", "nope"), "log_sha256"),
    ("uncovered surface", _plant("surfaces", ["proxy"]), "does not cover surface proxy"),
    ("missing ladder", _plant("ladder", None), "ladder is not an object"),
    ("region", _plant("region", "mars"), "region"),
]


@pytest.mark.parametrize(("name", "plant", "needle"), ROW_PLANTS, ids=[p[0] for p in ROW_PLANTS])
def test_each_row_defect_is_refused(
    name: str, plant: Callable[[dict[str, Any]], None], needle: str
) -> None:
    row = _cli_row()
    assert LT.validate_row(row) == [], "the control must pass before the plant"
    plant(row)
    problems = LT.validate_row(row)
    assert any(needle in p for p in problems), (name, problems)


def test_a_vm_phase_surface_needs_its_ladder_run() -> None:
    """A bench account row is VM-free (agent/plans/PLAN-local-load-github-feed.md R4): a null ladder is valid, and so is the run id a row recorded before the proof order carries. CONTROL: a hostinger renet row with a null ladder is refused."""
    row = _account_row()
    assert LT.validate_row(row) == []
    _plant("ladder", {"vm": None})(row)
    assert LT.validate_row(row) == []
    assert any("ladder.vm" in p for p in LT.validate_row(_renet_cli_only_row(None)))


def _waived_account_row(waived: str) -> dict[str, Any]:
    return _account_row({"vm": None, "waived": waived, "head_tree": TREE})


def test_a_well_formed_waived_row_is_a_valid_receipt() -> None:
    """The positive control for the waiver: the judge LP5 runs passes a ticked-eligible waived row."""
    assert LT.validate_row(_waived_account_row("ASKED:2026-11-10T13:38Z")) == []


@pytest.mark.parametrize("suffix", ["\n", " ", "\r\n"])
def test_a_waiver_token_with_a_trailing_character_is_refused(suffix: str) -> None:
    """`$` matches before a trailing newline; the token must be the whole minute, nothing after it."""
    token = "ASKED:2026-11-10T13:38Z"
    assert LT.validate_row(_waived_account_row(token)) == [], "the control must pass first"
    problems = LT.validate_row(_waived_account_row(token + suffix))
    assert any("ladder.waived" in p for p in problems), problems


def test_an_account_row_on_a_moved_account_checkout_is_refused() -> None:
    row = _account_row()
    row["submodules"]["private/account"]["checkout"] = "9" * 40
    _reid(row)
    assert any(p.startswith("checkout-mismatch") for p in LT.validate_row(row))


def test_a_renet_hash_row_judges_the_renet_build_even_for_a_cli_only_plan() -> None:
    check = LT.registry()["renet-live"]
    argv = [list(r.argv) for r in LT.expand(check, "hostinger")]
    renet = {"built": PTR_R, "modified": False, "sha256": "f" * 64}
    row = LT.build_row(
        _ident(["cli"], renet=renet),
        R.VERIFIED,
        at="2026-10-28T10:00:00Z",
        by="d778be9d",
        plan="agent/plans/PLAN-demo.md",
        box="2f44fc06",
        target="hostinger",
        region=None,
        deploy={
            "surface": "renet",
            "worker": None,
            "version_id": f"renet:{PTR_R}@sha256:{'f' * 64}",
            "source": "rdc:eu-bench",
            "deployed_head": HEAD,
            "confirmed_live": True,
        },
        check={
            "id": "renet-live",
            "args": [],
            "argv": argv,
            "rc": 0,
            "duration_s": 9.0,
            "log_sha256": "c" * 64,
            "tail": ["f" * 64],
        },
        ladder={"vm": "vmc-11040941-158f0e"},
    )
    assert LT.validate_row(row) == []
    _plant("renet.modified", True)(row)
    assert any(p.startswith("modified-build") for p in LT.validate_row(row))


def _renet_cli_only_row(vm: str | None) -> dict[str, Any]:
    check = LT.registry()["renet-live"]
    argv = [list(r.argv) for r in LT.expand(check, "hostinger")]
    renet = {"built": PTR_R, "modified": False, "sha256": "f" * 64}
    return LT.build_row(
        _ident(["cli"], renet=renet),
        R.VERIFIED,
        at="2026-10-28T10:00:00Z",
        by="d778be9d",
        plan="agent/plans/PLAN-demo.md",
        box="2f44fc06",
        target="hostinger",
        region=None,
        deploy={
            "surface": "renet",
            "worker": None,
            "version_id": f"renet:{PTR_R}@sha256:{'f' * 64}",
            "source": "rdc:eu-bench",
            "deployed_head": HEAD,
            "confirmed_live": True,
        },
        check={
            "id": "renet-live",
            "args": [],
            "argv": argv,
            "rc": 0,
            "duration_s": 9.0,
            "log_sha256": "c" * 64,
            "tail": ["f" * 64],
        },
        ladder={"vm": vm},
    )


def test_a_renet_hash_row_on_a_cli_only_plan_needs_its_ladder_run() -> None:
    """A renet-hash check provisions renet on a real machine, so a null ladder.vm is refused even when the row's surfaces carry no VM phase (the reopened LP-hostinger receipt of PLAN-ssh-key-source-ranges)."""
    row = _renet_cli_only_row("vmc-11040941-158f0e")
    assert LT.validate_row(row) == [], "the control must pass before the plant"
    assert S.phases_for(row["surfaces"]) == frozenset()
    assert LT.ladder_phases(row["surfaces"], LT.registry()["renet-live"]) == frozenset({"renet"})
    refused = _renet_cli_only_row(None)
    assert any("ladder.vm" in p for p in LT.validate_row(refused))


def test_a_tree_row_on_a_cli_only_plan_keeps_a_null_ladder() -> None:
    row = _cli_row()
    assert LT.ladder_phases(row["surfaces"], LT.registry()["cli-bench"]) == frozenset()
    assert row["ladder"] == {"vm": None}
    assert LT.validate_row(row) == []


def test_an_unrecorded_deploy_never_validates() -> None:
    """The registry holds no `unrecorded` check now, so the www-smoke check with its kind swapped back is the fixture."""
    checks = LT.registry()
    checks["www-smoke"] = dataclasses.replace(checks["www-smoke"], deploy=LT.UNRECORDED)
    row = _cli_row()
    row["check"]["id"] = "www-smoke"
    row["check"]["argv"] = [list(r.argv) for r in LT.expand(checks["www-smoke"], "bench")]
    row["surfaces"] = ["www"]
    _reid(row)
    assert any("identifies no deploy" in p for p in LT.validate_row(row, checks=checks))


def _proxy_row(version: str) -> dict[str, Any]:
    row = _cli_row()
    row["check"]["id"] = "proxy-ready"
    row["check"]["argv"] = [list(r.argv) for r in LT.expand(LT.registry()["proxy-ready"], "bench")]
    row["surfaces"] = ["proxy"]
    row["deploy"] = {
        "surface": "proxy",
        "worker": "proxy-bench",
        "version_id": version,
        "source": LT.BENCH_PROXY_CACHE,
        "deployed_head": HEAD,
        "confirmed_live": True,
    }
    _reid(row)
    return row


def test_a_bench_proxy_row_validates_with_a_version_uuid_only() -> None:
    assert LT.validate_row(_proxy_row(UUID)) == [], "the control must pass before the plant"
    assert any("malformed" in p for p in LT.validate_row(_proxy_row("proxy:" + HEAD)))
    assert LT.DEPLOY_SURFACE[LT.BENCH_PROXY_CACHE] == "proxy"


# ------------------------------------------------------------------ the git checks and the kept log


@pytest.fixture
def world(tmp_path: pathlib.Path) -> World:
    return World(tmp_path / "console")


def _real_row(world: World) -> dict[str, Any]:
    ident = R.identity(world.root, ["cli"])
    head = ident["head"]
    return LT.build_row(
        ident,
        R.VERIFIED,
        at="2026-10-28T10:00:00Z",
        by="d778be9d",
        plan="agent/plans/PLAN-demo.md",
        box="0f30f980",
        target="bench",
        region=None,
        deploy={
            "surface": "cli",
            "worker": None,
            "version_id": f"cli:{head}",
            "source": "tree",
            "deployed_head": head,
            "confirmed_live": True,
        },
        check={
            "id": "cli-bench",
            "args": [],
            "argv": copy.deepcopy(CLI_ARGV),
            "rc": 0,
            "duration_s": 1.0,
            "log_sha256": hashlib.sha256(b"subscription: active\n").hexdigest(),
            "tail": ["subscription: active"],
        },
        ladder={"vm": None},
    )


def test_a_row_whose_kept_log_differs_is_refused(world: World) -> None:
    row = _real_row(world)
    assert LT.validate_row(row, root=world.root) == [], "an absent log is not judged"
    path = LT.log_path(world.root, row["id"])
    path.parent.mkdir(parents=True)
    path.write_text("subscription: active\n", encoding="utf-8")
    assert LT.validate_row(row, root=world.root) == []
    path.write_text("subscription: active (edited)\n", encoding="utf-8")
    problems = LT.validate_row(row, root=world.root)
    assert any("does not match check.log_sha256" in p for p in problems), problems


def test_a_row_whose_inputs_or_head_do_not_resolve_is_refused(world: World) -> None:
    row = _real_row(world)
    assert LT.validate_row(row, root=world.root) == []
    forged = copy.deepcopy(row)
    _plant("inputs", "0" * 64)(forged)
    assert any("inputs is not the digest" in p for p in LT.validate_row(forged, root=world.root))
    unknown = copy.deepcopy(row)
    unknown["head"] = "1" * 40
    unknown["deploy"]["deployed_head"] = "1" * 40
    unknown["deploy"]["version_id"] = "cli:" + "1" * 40
    _reid(unknown)
    assert any("does not resolve" in p for p in LT.validate_row(unknown, root=world.root))


GONE_HEAD = "1" * 40
GONE_TREE = "2" * 40


def _rewritten(row: dict[str, Any], *, tree_gone: bool) -> dict[str, Any]:
    """`row` as a scrub or rebase leaves it in CI's clone: its recorded head (and maybe its tree) no longer exist."""
    out = copy.deepcopy(row)
    out["head"] = GONE_HEAD
    out["deploy"]["deployed_head"] = GONE_HEAD
    out["deploy"]["version_id"] = "cli:" + GONE_HEAD
    if tree_gone:
        out["tree"] = GONE_TREE
    _reid(out)
    return out


def _records_map(world: World) -> Callable[[str], str | None]:
    """The REAL shared successor map (rediacc_ci.review.successor): a review record names the gone head, and HEAD carries its patch-id."""
    head = _git_head(world)
    return SUCC.make_successor_of(
        [{"commit": GONE_HEAD, "parent": "", "patch": "3" * 40}],
        {"3" * 40: head},
        lambda c: head if c == head else "",
        lambda _c: "",
    )


def _git_head(world: World) -> str:
    return S.make_git(world.root)(["rev-parse", "HEAD"]) or ""


@pytest.mark.parametrize("tree_gone", [False, True])
def test_a_rewritten_head_with_a_patch_equal_successor_passes(
    world: World, tree_gone: bool
) -> None:
    row = _rewritten(_real_row(world), tree_gone=tree_gone)
    unmapped = LT.validate_row(row, root=world.root)
    assert f"head {GONE_HEAD[:12]} does not resolve" in unmapped, "the plant must fail unmapped"
    assert LT.validate_row(row, root=world.root, successor_of=_records_map(world)) == []


@pytest.mark.parametrize("tree_gone", [False, True])
def test_a_rewritten_head_with_no_successor_is_still_refused(world: World, tree_gone: bool) -> None:
    row = _rewritten(_real_row(world), tree_gone=tree_gone)
    problems = LT.validate_row(row, root=world.root, successor_of=lambda _s: None)
    assert f"head {GONE_HEAD[:12]} does not resolve" in problems, problems
    no_record = SUCC.make_successor_of([], {}, lambda _c: "", lambda _c: "")
    assert any(
        "does not resolve" in p
        for p in LT.validate_row(row, root=world.root, successor_of=no_record)
    )


def test_a_successor_naming_a_missing_commit_is_refused(world: World) -> None:
    row = _rewritten(_real_row(world), tree_gone=True)
    problems = LT.validate_row(row, root=world.root, successor_of=lambda _s: "4" * 40)
    assert f"head {GONE_HEAD[:12]} does not resolve" in problems, problems


def test_a_successor_whose_surface_code_changed_fails_the_inputs_digest(world: World) -> None:
    row = _rewritten(_real_row(world), tree_gone=True)
    path = world.root / "packages" / "cli" / "src" / "changed.ts"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("export const changed = 1;\n", encoding="utf-8")
    git = S.make_git(world.root)
    git(["add", "-A", "--", "packages"])
    git(["-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "c1"])
    moved = _git_head(world)
    problems = LT.validate_row(row, root=world.root, successor_of=lambda _s: moved)
    assert any("inputs is not the digest of head successor" in p for p in problems), problems


# ------------------------------------------------------------------ the argv at the row's own tree

WK_LINE = "WK_BENCH_ORIGIN="


def _today_argv(region: str | None = None) -> list[list[str]]:
    return [list(r.argv) for r in LT.expand(LT.registry()["account-smoke"], "bench", region=region)]


def _argv_with(old: str, new: str, region: str | None = None) -> list[list[str]]:
    """Today's account-smoke argv with `old` replaced by `new` in every argument: the argv a registry that named `new` expanded."""
    return [[a.replace(old, new) for a in argv] for argv in _today_argv(region)]


def _set_origin(world: World, origin: str) -> None:
    lines = (world.root / WK.REGISTRY_REL).read_text(encoding="utf-8").splitlines()
    assert sum(ln.startswith(WK_LINE) for ln in lines) == 1, "the fixture copies one origin line"
    text = "\n".join(WK_LINE + origin if ln.startswith(WK_LINE) else ln for ln in lines)
    _write(world.root, WK.REGISTRY_REL, text + "\n")


def _edit_map(world: World, edit: Callable[[dict[str, Any]], None]) -> None:
    raw = json.loads((world.root / S.MAP_REL).read_text(encoding="utf-8"))
    edit(raw)
    _write(world.root, S.MAP_REL, json.dumps(raw, indent=1) + "\n")


def _account_row_here(
    world: World, argv: list[list[str]], region: str | None = None
) -> dict[str, Any]:
    """A VERIFIED account-smoke row recorded at the world's HEAD, carrying `argv`."""
    ident = R.identity(world.root, ["account"])
    return LT.build_row(
        ident,
        R.VERIFIED,
        at="2026-11-10T13:40:00Z",
        by="d778be9d",
        plan="agent/plans/PLAN-demo.md",
        box="114951f1",
        target="bench",
        region=region,
        deploy={
            "surface": "account",
            "worker": "rediacc-account-bench",
            "version_id": UUID,
            "source": "bench-cache",
            "deployed_head": ident["head"],
            "confirmed_live": True,
        },
        check={
            "id": "account-smoke",
            "args": [],
            "argv": argv,
            "rc": 0,
            "duration_s": 3.1,
            "log_sha256": "b" * 64,
            "tail": ['{"status":"ok"}'],
        },
        ladder={"vm": "vmc-11101338-5ddf37"},
    )


def _moved_on(world: World) -> None:
    """A later commit puts back the checkout's own registry, the one today's HEAD expands."""
    for rel in REGISTRY_RELS:
        _write(world.root, rel, paths.from_root(rel).read_text(encoding="utf-8"))
    _commit(world.root, "the registry moves on")


def test_a_receipt_recorded_before_the_origin_moved_is_judged_at_its_own_tree(
    world: World,
) -> None:
    """PLAN-multi-region-bench M1: a receipt recorded while WK_BENCH_ORIGIN named the since-retired host stays valid after the origin moved, because its argv was the registry's argv at its own tree."""
    assert RETIRED_BENCH_ORIGIN != WK.BENCH_ORIGIN, "the fixture needs two origins"
    _set_origin(world, RETIRED_BENCH_ORIGIN)
    _commit(world.root, "the registry names the retiring host")
    row = _account_row_here(world, _argv_with(WK.BENCH_ORIGIN, RETIRED_BENCH_ORIGIN))
    _moved_on(world)
    assert _git_head(world) != row["head"], "the judge runs at a later HEAD"
    assert any("check.argv is not the registry's argv" in p for p in LT.validate_row(row)), (
        "against today's registry the old argv differs, which is the case this test reproduces"
    )
    assert LT.validate_row(row, root=world.root) == []


def test_a_receipt_whose_argv_was_not_its_own_trees_is_refused(world: World) -> None:
    """Control: the same tree, the argv of a registry the tree did NOT hold (today's origin)."""
    _set_origin(world, RETIRED_BENCH_ORIGIN)
    tree_commit = _commit(world.root, "the registry names the retiring host")
    row = _account_row_here(world, _today_argv())
    _moved_on(world)
    assert not any("argv" in p for p in LT.validate_row(row)), "it matches today's registry"
    tree = S.make_git(world.root)(["rev-parse", f"{tree_commit}^{{tree}}"]) or ""
    problems = LT.validate_row(row, root=world.root)
    assert (
        f"check.argv is not the registry's argv for this check, target and arguments in tree {tree[:12]}"
        in problems
    ), problems


def test_a_step_changed_since_the_receipt_is_judged_by_the_trees_steps(world: World) -> None:
    def older_path(raw: dict[str, Any]) -> None:
        argv = raw["tiers"]["live"]["checks"]["account-smoke"]["steps"][0]["argv"]
        argv[-1] = argv[-1].replace("/health", "/healthz")

    _edit_map(world, older_path)
    _commit(world.root, "the health step had another path")
    then = _account_row_here(world, _argv_with("/health", "/healthz"))
    forged = _account_row_here(world, _today_argv())
    _moved_on(world)
    assert LT.validate_row(then, root=world.root) == []
    assert any(
        "check.argv is not the registry's argv" in p
        for p in LT.validate_row(forged, root=world.root)
    )


def test_a_regional_receipt_reads_regions_json_at_its_own_tree(world: World) -> None:
    regions = json.loads(paths.from_root(LT.BENCH_REGIONS_REL).read_text(encoding="utf-8"))
    host = LT.bench_object("us")["host"]
    for row in regions["regions"]:
        if row["id"] == "us":
            row["bench"]["host"] = "bench-then.example.invalid"
    _write(world.root, LT.BENCH_REGIONS_REL, json.dumps(regions, indent=1) + "\n")
    _commit(world.root, "the us bench had another host")
    then = _account_row_here(
        world, _argv_with(host, "bench-then.example.invalid", "us"), region="us"
    )
    forged = _account_row_here(world, _today_argv("us"), region="us")
    _moved_on(world)
    assert LT.validate_row(then, root=world.root) == []
    assert any(
        "check.argv is not the registry's argv" in p
        for p in LT.validate_row(forged, root=world.root)
    )


@pytest.mark.parametrize(
    ("plant", "named"),
    [
        ("no-map", f"check.argv cannot be judged: {S.MAP_REL} is not in tree"),
        ("map-not-json", f"check.argv cannot be judged: {S.MAP_REL} in tree"),
        ("no-check", "check account-smoke is not in the registry in tree"),
        ("no-well-known", f"check.argv cannot be judged: {WK.REGISTRY_REL} is not in tree"),
    ],
)
def test_a_tree_whose_registry_cannot_be_read_refuses_the_row(
    world: World, plant: str, named: str
) -> None:
    """The registry at the row's tree is read or the row is refused naming the file: never a fallback to today's registry."""
    if plant == "no-map":
        (world.root / S.MAP_REL).unlink()
    elif plant == "map-not-json":
        _write(world.root, S.MAP_REL, "{not json\n")
    elif plant == "no-check":
        _edit_map(world, lambda raw: raw["tiers"]["live"]["checks"].pop("account-smoke"))
    else:
        (world.root / WK.REGISTRY_REL).unlink()
    _commit(world.root, f"plant {plant}")
    row = _account_row_here(world, _today_argv())
    _moved_on(world)
    assert not any("argv" in p for p in LT.validate_row(row)), "it matches today's registry"
    problems = LT.validate_row(row, root=world.root)
    assert any(p.startswith(named) for p in problems), problems


def test_a_tree_without_regions_json_refuses_a_regional_row_naming_the_file(
    world: World,
) -> None:
    """Review 70771fff.1: regions.json is read only for a regional bench, and a tree lacking it refuses that row naming the file."""
    (world.root / LT.BENCH_REGIONS_REL).unlink()
    _commit(world.root, "the tree lacks regions.json")
    row = _account_row_here(world, _today_argv("us"), region="us")
    _moved_on(world)
    problems = LT.validate_row(row, root=world.root)
    assert any(f"{LT.BENCH_REGIONS_REL} is not in tree" in p for p in problems), problems
    # Review 7938d3d6.3: an unread region list says only that; no second "not one of <empty list>" line.
    assert not any("is not null or one of" in p for p in problems), problems


def test_a_tree_whose_registry_map_is_gone_reports_the_region_read_instead_of_crashing(
    world: World,
) -> None:
    """Review 7b72f06f.1: when the sources at the judged tree cannot be read at all, a regional row reports the region read as the problem; the branch used to be an AttributeError on `at.regions()`."""
    (world.root / S.MAP_REL).unlink()
    _commit(world.root, "the tree lacks the registry map")
    row = _account_row_here(world, _today_argv("us"), region="us")
    _moved_on(world)
    problems = LT.validate_row(row, root=world.root)
    assert any(
        f"{LT.BENCH_REGIONS_REL} cannot be read for the region check" in p for p in problems
    ), problems


def test_a_tree_without_regions_json_still_passes_a_non_regional_row(world: World) -> None:
    """Control for 70771fff.1: a row with no region never reads regions.json, so the same tree judges it clean."""
    (world.root / LT.BENCH_REGIONS_REL).unlink()
    _commit(world.root, "the tree lacks regions.json")
    row = _account_row_here(world, _today_argv())
    _moved_on(world)
    assert LT.validate_row(row, root=world.root) == []


def test_check_at_refuses_sources_whose_steps_lack_the_renet_hash_step() -> None:
    """Review 70771fff.2: `check_at` applies parse_checks' renet-hash/deploy rules to the sources' steps."""
    check = LT.registry()["renet-live"]
    live = copy.deepcopy(S.MAP.live)
    LT.check_at(check, dataclasses.replace(LT.checkout_sources(), live=live))  # control: whole
    live["checks"]["renet-live"]["steps"].pop()
    with pytest.raises(LT.RegistryError, match="no renet-hash step"):
        LT.check_at(check, dataclasses.replace(LT.checkout_sources(), live=live))


# ------------------------------------------------------------------ the ledger and the match


def test_read_ledger_keeps_unparsable_lines_as_errors(tmp_path: pathlib.Path) -> None:
    path = tmp_path / "live-proof.jsonl"
    assert LT.read_ledger(path) == []
    path.write_text('{"a": 1}\n\nnot json\n[1]\n', encoding="utf-8")
    got = LT.read_ledger(path)
    assert [(g.lineno, g.row is not None) for g in got] == [(1, True), (3, False), (4, False)]
    assert got[1].error.startswith("not JSON")


def test_matches_needs_every_accept_field() -> None:
    row = _cli_row()
    accept = LT.Accept("bench", "cli-bench", ())
    assert LT.matches(row, "agent/plans/PLAN-demo.md", "0f30f980", "bench", accept)
    assert not LT.matches(
        row,
        "agent/plans/PLAN-demo.md",
        "0f30f980",
        "bench",
        LT.Accept("bench", "account-smoke", ()),
    )
    assert not LT.matches(
        row,
        "agent/plans/PLAN-demo.md",
        "0f30f980",
        "bench",
        LT.Accept("bench", "cli-bench", ("machine=x",)),
    )
    assert not LT.matches(row, "agent/plans/PLAN-other.md", "0f30f980", "bench", accept)
    failed = copy.deepcopy(row)
    failed["check"]["rc"] = 2
    assert not LT.matches(failed, "agent/plans/PLAN-demo.md", "0f30f980", "bench", accept)


def test_tail_of_replaces_email_addresses() -> None:
    log = 'ok\n  "author_email": "someone@example.com",\nby ci@build_host.corp.example\nalso ci@localhost\nlast line\n'
    tail = LT.tail_of(log)
    assert not any("@" in ln for ln in tail)
    assert '  "author_email": "<email>",' in tail
    # Review 6a8bfccb.2: the package-spec case the comment names is redacted too.
    assert "pinned <email> here" in LT.tail_of("pinned some-tool@0.39.0 here\n")
    # Review 6a8bfccb.1: a sentence-ending period is not part of the host.
    assert LT.tail_of("signed by ci@localhost.\n") == ["signed by <email>."]
    assert LT.tail_of("mail ops@mail.example.com, then\n") == ["mail <email>, then"]


@pytest.mark.parametrize("bad", [["cli", ["nested"]], [{"k": "v"}], [None], [1]])
def test_a_row_whose_surfaces_hold_a_non_string_is_reported_not_raised(bad) -> None:
    """Review b8f513f4.1: a nested list or object in `surfaces` is an INVALID row with a named problem, never a TypeError out of `validate_row`."""
    row = _cli_row()
    row["surfaces"] = bad
    _reid(row)
    problems = LT.validate_row(row)
    assert any("surfaces is not a non-empty list of known surfaces" in p for p in problems), (
        problems
    )


# ---- one bench per region (PLAN-multi-region-bench W5) ----------------------------


def test_a_regional_bench_run_expands_to_that_benches_origin_and_config() -> None:
    check = LT.registry()["account-smoke"]
    for region in ("us", "asia"):
        bench = LT.bench_object(region)
        runs = LT.expand(check, "bench", region=region)
        assert [r.argv[-1] for r in runs] == [
            f"https://{bench['host']}/account/api/v1/health",
            f"https://{bench['host']}/account/api/v1/.well-known/server-info",
        ]
        assert LT.target_entry("bench", region)["config"] == f"{region}-bench"


def test_control_the_home_bench_expands_the_same_with_no_region_or_eu() -> None:
    check = LT.registry()["account-smoke"]
    plain = [r.argv for r in LT.expand(check, "bench")]
    assert plain == [r.argv for r in LT.expand(check, "bench", region="eu")]
    assert plain[0][-1] == BENCH_ORIGIN + "/account/api/v1/health"


def test_a_region_does_not_move_hostinger() -> None:
    assert LT.target_entry("hostinger", "us") == LT.target_entry("hostinger")


def test_an_unknown_region_has_no_bench() -> None:
    with pytest.raises(LT.RegistryError, match="no region 'mars'"):
        LT.bench_object("mars")


def test_a_regional_row_validates_only_against_its_own_regions_argv() -> None:
    row = _cli_row()
    row["check"]["id"] = "account-smoke"
    row["surfaces"] = ["account"]
    row["region"] = "us"
    row["check"]["argv"] = [
        list(r.argv) for r in LT.expand(LT.registry()["account-smoke"], "bench", region="us")
    ]
    row["deploy"] = {
        "surface": "account",
        "worker": "account-bench-us",
        "version_id": UUID,
        "source": LT.BENCH_CACHE,
        "deployed_head": HEAD,
        "confirmed_live": True,
    }
    _reid(row)
    assert not any("argv" in p for p in LT.validate_row(row))
    row["region"] = "asia"
    _reid(row)
    assert any("check.argv is not the registry's argv" in p for p in LT.validate_row(row))


def test_cli_bench_runs_through_each_benchs_rdc_config() -> None:
    check = LT.registry()["cli-bench"]
    assert [r.argv[2] for r in LT.expand(check, "bench")] == ["eu-bench"]
    assert [r.argv[2] for r in LT.expand(check, "bench", region="eu")] == ["eu-bench"]
    assert [r.argv[2] for r in LT.expand(check, "bench", region="us")] == ["us-bench"]
    assert [r.argv[2] for r in LT.expand(check, "bench", region="asia")] == ["asia-bench"]


# ------------------------------------------------------------------ deploy records admitted by ancestor plus surface digest (PLAN-proof-tree.md D3, PT5)

BENCH_SURFACES = LT.DEPLOY_RECORD_SURFACES[LT.BENCH_CACHE]


def _deploy_record(world: World, **over: Any) -> dict[str, Any]:
    """A bench deploy record as `deploy_bench.record_version` writes it: the REAL identity of the world's checkout over the bench surfaces."""
    record = {"version_id": UUID, **R.identity(world.root, BENCH_SURFACES)}
    record.update(over)
    return record


def _console_commit(world: World, rel: str, text: str) -> str:
    _write(world.root, rel, text)
    return _commit(world.root, f"touch {rel}")


def _account_move(world: World) -> str:
    world.account_commit({"src/moved.ts": "export const moved = 1;\n"})
    return world.commit_pointer("account moved")


def _side_commit(world: World, parent: str) -> str:
    """A child of `parent` with `parent`'s tree, on no branch: the same digest, never an ancestor of a later HEAD."""
    # `_git` carries the fixture identity, which a runner with no git user configured lacks.
    side = _git(world.root, "commit-tree", "-p", parent, "-m", "side", f"{parent}^{{tree}}")
    assert side
    return side


def test_a_record_at_the_head_admits(world: World) -> None:
    record = _deploy_record(world)
    verdict = LT.admit_deploy_record(world.root, record, BENCH_SURFACES, record["head"])
    assert (verdict.ok, verdict.code) == (True, LT.ADMIT_HEAD), verdict.message


def test_a_record_at_an_ancestor_with_the_heads_digest_admits(world: World) -> None:
    record = _deploy_record(world)
    head = _console_commit(world, "docs/unrelated.md", "not a bench surface\n")
    assert head != record["head"]
    verdict = LT.admit_deploy_record(world.root, record, BENCH_SURFACES, head)
    assert (verdict.ok, verdict.code) == (True, LT.ADMIT_ANCESTOR), verdict.message


@pytest.mark.parametrize(
    "move",
    [
        _account_move,
        lambda w: _console_commit(w, "packages/shared/src/moved.ts", "export {};\n"),
        lambda w: _console_commit(w, "workers/account/src/moved.ts", "export {};\n"),
    ],
    ids=["account submodule", "packages/shared/src", "account worker"],
)
def test_a_record_at_an_ancestor_whose_surface_moved_refuses(
    world: World, move: Callable[[World], str]
) -> None:
    record = _deploy_record(world)
    head = move(world)
    verdict = LT.admit_deploy_record(world.root, record, BENCH_SURFACES, head)
    assert (verdict.ok, verdict.code) == (False, LT.RECORD_INPUTS_MOVED), verdict.message


def test_a_record_off_the_branch_refuses_even_with_the_heads_digest(world: World) -> None:
    base = _git_head(world)
    record = _deploy_record(world, head=_side_commit(world, base))
    head = _console_commit(world, "docs/main.md", "main\n")
    assert record["inputs"] == S.inputs(world.root, f"{head}^{{tree}}", BENCH_SURFACES), (
        "the plant differs from an admitted record in its ancestry only"
    )
    verdict = LT.admit_deploy_record(world.root, record, BENCH_SURFACES, head)
    assert (verdict.ok, verdict.code) == (False, LT.RECORD_OFF_BRANCH), verdict.message
    assert "not the head" in verdict.message


def test_a_record_naming_a_head_git_cannot_find_refuses_off_branch(world: World) -> None:
    record = _deploy_record(world, head="9" * 40)
    verdict = LT.admit_deploy_record(world.root, record, BENCH_SURFACES, _git_head(world))
    assert (verdict.ok, verdict.code) == (False, LT.RECORD_OFF_BRANCH), verdict.message
    assert "does not resolve" in verdict.message


@pytest.mark.parametrize(
    ("over", "code"),
    [
        ({"dirty": True}, R.DIRTY_TREE),
        ({"dirty": None}, R.DIRTY_TREE),
        ({"surfaces": ["account"]}, LT.RECORD_SURFACES),
        ({"head": None}, LT.RECORD_MALFORMED),
        ({"inputs": "0" * 64}, LT.RECORD_INPUTS_MOVED),
    ],
    ids=["dirty", "dirty unknown", "other surfaces", "no head", "forged digest"],
)
def test_each_record_defect_refuses_at_the_head(
    world: World, over: dict[str, Any], code: str
) -> None:
    head = _git_head(world)
    assert LT.admit_deploy_record(world.root, _deploy_record(world), BENCH_SURFACES, head).ok, (
        "control: the healthy record admits"
    )
    planted = _deploy_record(world, **over)
    verdict = LT.admit_deploy_record(world.root, planted, BENCH_SURFACES, head)
    assert (verdict.ok, verdict.code) == (False, code), verdict.message


def test_a_record_that_is_not_an_object_or_an_uncomputable_digest_refuses(world: World) -> None:
    head = _git_head(world)
    assert LT.admit_deploy_record(world.root, [], BENCH_SURFACES, head).code == LT.RECORD_MALFORMED
    verdict = LT.admit_deploy_record(
        world.root, _deploy_record(world), BENCH_SURFACES, head, head_inputs=lambda: None
    )
    assert (verdict.ok, verdict.code) == (False, LT.RECORD_UNKNOWN), "unknown is never a pass"


def test_the_record_surfaces_are_the_writers_surfaces() -> None:
    assert LT.DEPLOY_RECORD_SURFACES[LT.BENCH_CACHE] == deploy_bench.BENCH_SURFACES
    assert LT.DEPLOY_RECORD_SURFACES[LT.BENCH_PROXY_CACHE] == deploy_proxy.BENCH_RECORD_SURFACES


def _ancestor_row(world: World) -> dict[str, Any]:
    """A VERIFIED account-smoke row recorded at HEAD whose bench deploy was cut from HEAD's parent with the same bench digest."""
    record = _deploy_record(world)
    _console_commit(world, "docs/unrelated.md", "later\n")
    row = _account_row_here(world, _today_argv())
    row["deploy"]["deployed_head"] = record["head"]
    row["deploy"]["inputs"] = record["inputs"]
    _reid(row)
    return row


def test_a_row_with_an_ancestor_deploy_and_its_digest_validates(world: World) -> None:
    row = _ancestor_row(world)
    assert row["deploy"]["deployed_head"] != row["head"]
    assert LT.validate_row(row, root=world.root) == []
    assert LT.validate_row(row) == []


def test_a_row_with_an_ancestor_deploy_and_no_digest_is_refused(world: World) -> None:
    row = _ancestor_row(world)
    del row["deploy"]["inputs"]
    _reid(row)
    assert any("deploy.inputs carries no digest" in p for p in LT.validate_row(row))


def test_a_row_whose_deploy_digest_is_not_the_trees_is_refused(world: World) -> None:
    row = _ancestor_row(world)
    row["deploy"]["inputs"] = "0" * 64
    _reid(row)
    assert LT.validate_row(row) == [], "the pure judge sees a digest-shaped value"
    problems = LT.validate_row(row, root=world.root)
    assert any("deploy.inputs is not the account, account-worker digest" in p for p in problems)


def test_a_row_whose_deployed_head_is_off_the_branch_is_refused(world: World) -> None:
    row = _ancestor_row(world)
    row["deploy"]["deployed_head"] = _side_commit(world, row["head"])
    _reid(row)
    problems = LT.validate_row(row, root=world.root)
    assert any("is not an ancestor of the head" in p for p in problems), problems


def test_a_tree_deploy_of_another_head_is_still_refused(world: World) -> None:
    """Only a recorded deploy kind is admitted by ancestry; a tree deploy stays exact-head even with a digest."""
    row = _real_row(world)
    row["deploy"]["deployed_head"] = "9" * 40
    row["deploy"]["inputs"] = "0" * 64
    _reid(row)
    assert "deploy.deployed_head is not the head" in LT.validate_row(row)


# ------------------------------------------------------------------ the proof order (agent/plans/PLAN-local-load-github-feed.md R4, box LG6)


def test_vm_free_is_bench_with_a_deploy_that_is_not_renet_hash():
    checks = LT.registry()
    smoke, renet = checks["account-smoke"], checks["renet-live"]
    assert LT.vm_free("bench", smoke.deploy)
    assert not LT.vm_free("hostinger", smoke.deploy)
    assert not LT.vm_free("bench", LT.RENET_HASH)
    assert not LT.vm_free("bench", "")  # an unknown deploy is never free
    names = sorted(smoke.surfaces)
    # Without a target the phases are the surfaces' own (the waived-row reading); a bench target charges none.
    assert LT.ladder_phases(names, smoke) == frozenset({"account"})
    assert LT.ladder_phases(names, smoke, "bench") == frozenset()
    # A bench box whose check deploys renet-hash is still laddered.
    on_bench = dataclasses.replace(renet, targets=("bench",))
    assert LT.ladder_phases(["cli"], on_bench, "bench") == frozenset({"renet"})
    assert LT.ladder_phases(["cli"], renet, "hostinger") == frozenset({"renet"})
    # The ops-VM run is the VM proof itself: no ladder.
    assert LT.ladder_phases(["cli"], renet, LT.VM_TARGET) == frozenset()


@pytest.mark.parametrize("deploy", LT.DEPLOY_KINDS)
@pytest.mark.parametrize("target", ["bench", "hostinger", LT.VM_TARGET])
def test_vm_free_over_every_deploy_kind_and_target(deploy: str, target: str) -> None:
    """Review 76f6e6ed.2: the rule over every deploy kind, not only bench-cache: VM-free exactly when the target is bench and the deploy is not renet-hash."""
    assert LT.vm_free(target, deploy) is (target == "bench" and deploy != LT.RENET_HASH)


def test_the_vm_target_is_registered_for_the_renet_check():
    checks = LT.registry()
    assert LT.VM_TARGET in checks["renet-live"].targets
    runs = LT.expand(checks["renet-live"], LT.VM_TARGET)
    assert runs, "the vm target expands"
    assert all("--config" in r.argv and "dev" in r.argv for r in runs)
    assert {r.machine for r in runs} == {"ops-worker"}


def _hostinger_row_here(world: World, **ladder: str) -> dict[str, Any]:
    row = _account_row_here(world, _today_argv())
    row["target"] = "hostinger"
    row["ladder"] = {"vm": "vmc-11101338-5ddf37", **ladder}
    row.pop("id", None)
    row["id"] = R.row_id(row)
    return row


def _vm_row_problems(row: dict[str, Any], world: World) -> list[str]:
    return [p for p in LT.validate_row(row, root=world.root) if "vm_row" in p]


def test_a_hostinger_row_at_a_tree_with_the_vm_target_needs_a_vm_row_or_a_waiver(
    world: World,
) -> None:
    assert "vm" in json.loads((world.root / S.MAP_REL).read_text())["tiers"]["live"]["targets"]
    assert _vm_row_problems(_hostinger_row_here(world), world), "no vm_row, no waiver"
    assert not _vm_row_problems(_hostinger_row_here(world, vm_row="lp-abc"), world)
    waived = _hostinger_row_here(world, vm_row_waived="ASKED:2026-11-10T13:38Z")
    assert not _vm_row_problems(waived, world)


def test_a_hostinger_row_at_a_tree_without_the_vm_target_is_not_asked_for_a_vm_row(
    world: World,
) -> None:
    _edit_map(world, lambda raw: raw["tiers"]["live"]["targets"].pop("vm"))
    _commit(world.root, "the registry had no vm target yet")
    assert not _vm_row_problems(_hostinger_row_here(world), world)


def _needs_vm_row(row: dict[str, Any], root: Any) -> list[str]:
    return [p for p in LT.validate_row(row, root=root) if "needs ladder.vm_row" in p]


def test_a_non_hostinger_row_is_not_asked_for_a_vm_row_at_a_tree_with_the_vm_target(
    world: World,
) -> None:
    assert "vm" in json.loads((world.root / S.MAP_REL).read_text())["tiers"]["live"]["targets"]
    row = _account_row_here(world, _today_argv())
    assert row["target"] == "bench"
    assert not _needs_vm_row(row, world.root), "only VM_FIRST_TARGETS rows are asked"
    # The control: the same row on the hostinger target is asked.
    assert _needs_vm_row(_hostinger_row_here(world), world.root)


def test_a_hostinger_row_judged_without_a_root_is_not_asked_for_a_vm_row(world: World) -> None:
    row = _hostinger_row_here(world)
    assert _needs_vm_row(row, world.root), "with a root it is asked"
    assert not _needs_vm_row(row, None), "without a root there is no registry to ask"
