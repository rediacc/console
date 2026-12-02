"""`rediacc_ci.ops.linode_cluster_validation` against its bash twin `scripts/ops/linode-cluster-validation.sh`, with fake `curl` (the Linode API), `terraform`, `npx` and `rdc.sh` on the sealed PATH of `ops_cf_harness`. Nothing billable is reachable.

Differentials compare stdout, stderr (ANSI stripped) and the exit code. A `test_delta_*` case pins one Rule T difference, asserting the bash behaviour first as the control.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import linode_cluster_validation as m
from rediacc_ci.tests import ops_cf_harness as h

if typing.TYPE_CHECKING:
    import pathlib

SUBJECT = "scripts/ops/linode-cluster-validation.sh"
MODULE = "rediacc_ci.ops.linode_cluster_validation"

FAKE_TERRAFORM = """#!{py}
import json, os, sys
with open(os.environ["FAKE_LOG"], "a") as fh:
    fh.write(json.dumps({{"tool": "terraform", "argv": sys.argv[1:]}}) + "\\n")
if sys.argv[1:3] == ["state", "list"]:
    sys.stdout.write(os.environ.get("FAKE_TF_STATE", ""))
sys.exit(0)
"""

FAKE_RDC = """#!{py}
import json, os, sys
with open(os.environ["FAKE_LOG"], "a") as fh:
    fh.write(json.dumps({{"tool": "rdc", "argv": sys.argv[1:]}}) + "\\n")
if sys.argv[1:4] == ["config", "cluster", "add"] or "--declare-only" in sys.argv:
    sys.stderr.write(os.environ.get("FAKE_ADD_ERR", ""))
    sys.exit(int(os.environ.get("FAKE_ADD_RC", "0")))
sys.exit(0)
"""


def listing(label_prefix: str | None = None, pages: int = 1) -> dict:
    data = (
        [{"id": 1, "label": label_prefix + "-1", "status": "running", "region": "de", "type": "g6"}]
        if label_prefix
        else []
    )
    return {"data": data, "pages": pages}


def routes(instances: dict | None = None, extra: tuple[dict, ...] = ()) -> list[dict]:
    return [
        *extra,
        {"method": "GET", "match": "/linode/instances", "body": instances or listing()},
        {"method": "GET", "match": "/volumes", "body": {"data": [], "pages": 1}},
        {"method": "GET", "match": "/networking/vlans", "body": {"data": [], "pages": 1}},
    ]


@pytest.fixture
def world(tmp_path: pathlib.Path) -> h.World:
    w = h.World(tmp_path)
    py = sys.executable
    h.World._write_exec(w.bin / "terraform", FAKE_TERRAFORM.format(py=py))
    for tool in ("mktemp", "rm", "wc", "tr", "ls", "sort"):
        real = shutil.which(tool)
        if real and not (w.bin / tool).exists():
            (w.bin / tool).symlink_to(real)
    src = paths.repo_root()
    if (
        src / SUBJECT
    ).is_file():  # only a re-freeze from bash runs the twin (PLAN-retire-bash-oracles B3)
        dest = w.root / SUBJECT
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src / SUBJECT, dest)
    h.World._write_exec(w.root / "rdc.sh", FAKE_RDC.format(py=py))
    cfg = w.root / ".config/rediacc"
    cfg.mkdir(parents=True)
    (cfg / "rediacc.json").write_text(
        json.dumps({"resources": {"cloudProviders": {"my-linode": {"apiToken": "linode-token"}}}})
    )
    (w.root / ".ssh").mkdir()
    (w.root / ".ssh/id_ed25519.pub").write_text("ssh-ed25519 AAAA test\n")
    (w.root / "tmp").mkdir()
    w.set_routes(routes())
    return w


def _both(world: h.World, args: list[str], **env: str):
    e = world.env(TMPDIR=str(world.root / "tmp"), **env)
    b = world.twin_run(SUBJECT, args, e)
    calls_b = [c for c in world.calls() if c["tool"] != "curl" or True]
    world.reset_log()
    p = world.port(MODULE, args, e)
    return b, p, calls_b, world.calls()


def _same(b: tuple, p: tuple) -> None:
    assert b[0] == p[0]
    assert h.strip(b[1]) == h.strip(p[1])
    assert h.strip(b[2]) == h.strip(p[2])


def _urls(calls: list[dict]) -> list[str]:
    return [c["url"] for c in calls if c["tool"] == "curl"]


def test_preflight_clean_matches_bash(world: h.World) -> None:
    b, p, calls_b, calls_p = _both(world, ["preflight"])
    _same(b, p)
    assert p[0] == 0
    assert "Preflight CLEAN" in p[1]
    assert _urls(calls_b) == _urls(calls_p)
    assert all(
        c["headers"] == ["Authorization: Bearer linode-token"]
        for c in calls_p
        if c["tool"] == "curl"
    )


def test_preflight_with_live_instances_exits_2_in_both(world: h.World) -> None:
    world.set_routes(routes(listing("lval")))
    b, p, _, _ = _both(world, ["preflight"])
    _same(b, p)
    assert p[0] == 2
    assert "LIVE billable resources exist" in p[2]
    assert "INSTANCE 1 lval-1" in p[2]


def test_verify_survivors_exit_4_and_clean_exit_0_match_bash(world: h.World) -> None:
    world.set_routes(routes(listing("lval")))
    b, p, _, _ = _both(world, ["verify"])
    _same(b, p)
    assert p[0] == 4
    assert "ZERO-SURVIVOR CHECK FAILED" in p[2]
    world.set_routes(routes())
    b, p, _, _ = _both(world, ["verify"])
    _same(b, p)
    assert p[0] == 0


def test_verify_counts_tofu_state_like_bash(world: h.World) -> None:
    state = world.root / ".config/rediacc/tofu/clusters/lval"
    state.mkdir(parents=True)
    (state / "terraform.tfstate").write_text("{}")
    b, p, _, _ = _both(world, ["verify"], FAKE_TF_STATE="linode_instance.a\nlinode_instance.b\n")
    _same(b, p)
    assert p[0] == 4
    assert "tofu state still lists 2 resource(s)" in p[2]


def test_billable_phases_need_yes_in_both(world: h.World) -> None:
    for phase in ("provision", "destroy", "idempotency"):
        b, p, _, calls_p = _both(world, [phase])
        _same(b, p)
        assert p[0] == 3
        assert "needs --yes" in p[2]
        assert not [c for c in calls_p if c["tool"] == "rdc"]


def test_delta_provision_uses_the_cluster_create_the_cli_has(world: h.World) -> None:
    """The twin declares with `config cluster add` (a subcommand the CLI no longer has) and provisions with `cluster create --name` (the name is positional); the port declares with `cluster create <name> --declare-only` and provisions with a bare `cluster create <name>`."""
    b, p, calls_b, calls_p = _both(world, ["provision", "--yes"], CLUSTER_POOLS="a:b:1:c,d:e:2")
    _same(b, p)
    rdc_b = [c["argv"] for c in calls_b if c["tool"] == "rdc"]
    rdc_p = [c["argv"] for c in calls_p if c["tool"] == "rdc"]
    assert rdc_b[0][:3] == ["config", "cluster", "add"]  # the twin's dead command, the control
    assert rdc_b[1] == ["cluster", "create", "--name", "lval"]
    assert rdc_p[0][:5] == ["cluster", "create", "lval", "--declare-only", "--provider"]
    assert rdc_p[0].count("--pool") == 2
    assert rdc_p[1] == ["cluster", "create", "lval"]


def test_destroy_removes_the_workdir_in_both(world: h.World) -> None:
    state = world.root / ".config/rediacc/tofu/clusters/lval"
    state.mkdir(parents=True)
    b, p, calls_b, calls_p = _both(world, ["destroy", "--yes"])
    assert b[0] == p[0] == 0
    # The twin passes `--name` (the CLI takes the cluster positionally); the port's call is the one the CLI accepts.
    assert [c["argv"] for c in calls_b if c["tool"] == "rdc"] == [
        ["cluster", "destroy", "--name", "lval", "--force"]
    ]
    assert [c["argv"] for c in calls_p if c["tool"] == "rdc"] == [
        ["cluster", "destroy", "lval", "--force"]
    ]
    assert not state.exists()


def test_arguments_default_phases_and_missing_token_match_bash(world: h.World) -> None:
    b, p, _, _ = _both(world, ["--bogus"])
    _same(b, p)
    assert p[0] == 1
    b, p, _, _ = _both(world, ["preflight"], PROVIDER="nope")
    _same(b, p)
    assert p[0] == 1
    assert "No apiToken for provider 'nope'" in p[2]


def test_delta_a_quote_in_the_provider_is_data_not_code(world: h.World) -> None:
    b, p, _, _ = _both(world, ["preflight"], PROVIDER="a'b")
    assert b[0] != 0
    assert "SyntaxError" in b[2]
    assert p[0] == 1
    assert "No apiToken for provider 'a'b'" in p[2]


def test_delta_a_second_page_of_survivors_is_read(world: h.World) -> None:
    page1 = listing(None, pages=2)
    page2 = listing("lval", pages=2)
    extra = ({"method": "GET", "match": "/linode/instances?page=2", "body": page2},)
    world.set_routes(routes(page1, extra))
    b, p, _, calls_p = _both(world, ["verify"])
    assert b[0] == 0  # the control: the survivor on page 2 is invisible to the bash
    assert p[0] == 4
    assert "instances=1" in p[2]
    assert any(u.endswith("/linode/instances?page=2") for u in _urls(calls_p))


def test_delta_a_failed_listing_is_named(world: h.World) -> None:
    world.set_routes(routes(None, ({"method": "GET", "match": "/volumes", "rc": 22},)))
    b, p, _, _ = _both(world, ["verify"])
    assert b[0] != 0
    assert "the Linode API listing" not in h.strip(b[2])
    assert p[0] == 1
    assert "the Linode API listing /volumes failed (curl exit 22)" in p[2]


def test_delta_cluster_add_is_not_swallowed_unless_the_cluster_exists(world: h.World) -> None:
    _b, p, calls_b, calls_p = _both(
        world, ["provision", "--yes"], FAKE_ADD_RC="1", FAKE_ADD_ERR="unknown provider"
    )
    assert ["cluster", "create", "--name", "lval"] in [
        c["argv"] for c in calls_b if c["tool"] == "rdc"
    ]  # the control
    assert p[0] == 1
    assert "rdc cluster create --declare-only failed" in p[2]
    assert ["cluster", "create", "lval"] not in [c["argv"] for c in calls_p if c["tool"] == "rdc"]
    _b, p, _, calls_p = _both(
        world, ["provision", "--yes"], FAKE_ADD_RC="1", FAKE_ADD_ERR="cluster lval already exists"
    )
    assert p[0] == 0
    assert any(c["argv"][:1] == ["cluster"] for c in calls_p if c["tool"] == "rdc")


def test_delta_the_plan_tempdir_is_removed_on_failure(world: h.World) -> None:
    (world.bin / "terraform").unlink()
    b, p, _, _ = _both(world, ["plan"])
    left_b = list((world.root / "tmp").iterdir())
    assert b[0] == 127
    assert left_b
    for entry in left_b:
        shutil.rmtree(entry)
    world.reset_log()
    p = world.port(MODULE, ["plan"], world.env(TMPDIR=str(world.root / "tmp")))
    assert p[0] == 127
    assert "terraform: command not found" in p[2]
    assert list((world.root / "tmp").iterdir()) == []


def test_plan_generates_with_a_json_spec_and_runs_terraform(world: h.World) -> None:
    p = world.port(MODULE, ["plan"], world.env(TMPDIR=str(world.root / "tmp"), CLUSTER_NAME="it's"))
    assert p[0] == 0, p[2]
    calls = world.calls()
    npx = next(c for c in calls if c["tool"] == "npx")
    assert npx["argv"][:2] == ["--no-install", "tsx"]
    assert npx["argv"][2].endswith("gen.mts")
    assert [c["argv"][:1] for c in calls if c["tool"] == "terraform"] == [["init"], ["plan"]]


# ---------------------------------------------------------------- canary phase (PLAN-canary-on-clusters C5)
#
# No bash twin exists for this phase, so these run the port only. A stateful fake `rdc.sh` records the weight each `repo canary create|weight` set and answers `term connect ... routes.json` with the router's weighted split at that weight; a fake `curl` answers the Host-header requests from a per-weight cycle of stable and canary bodies.

CANARY_FAKE_RDC = """#!{py}
import json, os, sys
argv = sys.argv[1:]
with open(os.environ["FAKE_LOG"], "a") as fh:
    fh.write(json.dumps({{"tool": "rdc", "argv": argv}}) + "\\n")
state = os.path.join(os.environ["FAKE_ROOT"], "canary-weight")
if argv[:2] == ["repo", "canary"] and "--weight" in argv:
    open(state, "w").write(argv[argv.index("--weight") + 1])
if argv[:2] == ["term", "connect"]:
    w = int(open(state).read()) if os.path.exists(state) else -1
    w = int(os.environ.get("FAKE_ROUTER_WEIGHT", w))
    stable = "auto-kube-lval-lval-canaryapp-web"
    services = {{stable: {{"loadBalancer": {{"servers": [{{"url": "http://10.43.0.5:8080"}}]}}}}}}
    if w >= 0:
        services = {{stable: {{"weighted": {{"services": [
            {{"name": stable + "-stable", "weight": 100 - w}},
            {{"name": stable + "-canary", "weight": w}}]}}}}}}
    print("Connecting to lval-k8s-1...")
    print(json.dumps({{"http": {{"routers": {{stable + "-http": {{"rule": "Host(`web--lval-canaryapp.lval.renet.local`)"}}}},
                               "services": services}}}}))
fail = os.environ.get("FAKE_RDC_FAIL", "")
if fail and " ".join(argv).startswith(fail):
    sys.stderr.write(os.environ.get("FAKE_RDC_FAIL_ERR", "boom"))
    sys.exit(int(os.environ.get("FAKE_RDC_FAIL_RC", "1")))
sys.exit(0)
"""

CANARY_FAKE_CURL = """#!{py}
import json, os, sys
argv = sys.argv[1:]
url = next((a for a in argv if a.startswith("http")), "")
headers = [argv[i + 1] for i, a in enumerate(argv) if a == "-H"]
with open(os.environ["FAKE_LOG"], "a") as fh:
    fh.write(json.dumps({{"tool": "curl", "url": url, "headers": headers, "argv": argv}}) + "\\n")
if url.startswith("https://api.linode.com"):
    # The zero-survivor listings of verify (idempotency): an empty account.
    sys.stdout.write(json.dumps({{"data": [], "pages": 1}}))
    sys.exit(0)
root = os.environ["FAKE_ROOT"]
w = open(os.path.join(root, "canary-weight")).read().strip()
cycle = json.loads(os.environ["FAKE_CYCLES"])[w]
counter = os.path.join(root, "curl-count")
n = int(open(counter).read()) if os.path.exists(counter) else 0
open(counter, "w").write(str(n + 1))
pick = cycle[n % len(cycle)]
sys.stdout.write("stable\\n" if pick == "S" else "Hostname: lval-canaryapp-canary-6d9f-x2\\nIP: 10.42.0.9\\n")
"""

# 30% canary at weight 30, 100% at weight 100.
GOOD_CYCLES = json.dumps({"30": "SSSSSSSCCC", "100": "C"})


@pytest.fixture
def canary_world(world: h.World) -> h.World:
    py = sys.executable
    h.World._write_exec(world.root / "rdc.sh", CANARY_FAKE_RDC.format(py=py))
    (world.bin / "curl").unlink()
    h.World._write_exec(world.bin / "curl", CANARY_FAKE_CURL.format(py=py))
    cfg = world.root / ".config/rediacc/rediacc.json"
    data = json.loads(cfg.read_text())
    data["resources"]["machines"] = {"lval-k8s-1": {"ip": "203.0.113.7", "user": "root"}}
    cfg.write_text(json.dumps(data))
    return world


def _canary(world: h.World, args: list[str], **env: str):
    world.reset_log()
    defaults = {
        "TMPDIR": str(world.root / "tmp"),
        "CANARY_POLL_SECONDS": "0",
        "CANARY_POLL_ATTEMPTS": "3",
        "FAKE_CYCLES": GOOD_CYCLES,
    }
    e = world.env(**{**defaults, **env})
    return world.port(MODULE, args, e), world.calls()


def test_canary_phase_runs_the_cli_sequence_and_proves_both_splits(canary_world: h.World) -> None:
    p, calls = _canary(canary_world, ["canary", "--yes"], CANARY_REQUESTS="20")
    assert p[0] == 0, p[2]
    rdc = [c["argv"] for c in calls if c["tool"] == "rdc" and c["argv"][:1] != ["term"]]
    assert rdc[0] == [
        "datastore",
        "create",
        "lval-canaryds",
        "-m",
        "lval-k8s-1",
        "--size",
        "2G",
        "--cluster",
        "lval",
    ]
    assert rdc[1] == ["datastore", "attach", "lval-canaryds", "--to", "lval-k8s-1"]
    assert rdc[2] == ["repo", "create", "lval-canaryapp", "--datastore", "lval-canaryds"]
    assert rdc[3][:5] == ["repo", "sync", "upload", "lval-canaryapp", "--local"]
    assert rdc[4] == ["repo", "up", "lval-canaryapp"]
    assert rdc[5] == [
        "repo",
        "canary",
        "create",
        "lval-canaryapp",
        "--image",
        "traefik/whoami:v1.10",
        "--port",
        "80",
        "--weight",
        "30",
        "--service",
        "web",
    ]
    assert rdc[6] == ["repo", "canary", "weight", "lval-canaryapp", "--weight", "100"]
    assert rdc[7] == ["repo", "canary", "remove", "lval-canaryapp"]
    assert len(rdc) == 8
    # The routes come from the control node's router, over the CLI.
    terms = [c["argv"] for c in calls if c["tool"] == "rdc" and c["argv"][:1] == ["term"]]
    assert terms
    assert all(
        t == ["term", "connect", "lval-k8s-1", "-c", "curl -s http://127.0.0.1:7111/routes.json"]
        for t in terms
    )
    # CANARY_REQUESTS per weight (200 by default), every one against the control node's public IP with the route's Host header.
    curls = [c for c in calls if c["tool"] == "curl"]
    assert len(curls) == 40
    assert {c["url"] for c in curls} == {"http://203.0.113.7/"}
    assert all(c["headers"] == ["Host: web--lval-canaryapp.lval.renet.local"] for c in curls)
    assert '"canary": 6' in p[1]
    assert '"stable": 14' in p[1]
    assert '"canary": 20' in p[1]
    # The fixture tempdir is gone.
    assert list((canary_world.root / "tmp").iterdir()) == []


def test_canary_remove_failure_fails_a_successful_phase(canary_world: h.World) -> None:
    """A canary route left on the cluster after a good split is a failure, not a silent pass."""
    p, _calls = _canary(
        canary_world, ["canary", "--yes"], CANARY_REQUESTS="20", FAKE_RDC_FAIL="repo canary remove"
    )
    assert p[0] != 0, p[1]
    assert "rdc repo canary remove" in p[2]


def test_canary_split_outside_the_window_exits_5(canary_world: h.World) -> None:
    # 50% canary at weight 30 is outside 20..40 percent.
    p, calls = _canary(
        canary_world,
        ["canary", "--yes"],
        FAKE_CYCLES=json.dumps({"30": "SC"}),
        CANARY_REQUESTS="20",
    )
    assert p[0] == 5
    assert "canary split at weight 30 missed its window" in p[2]
    assert '"canary": 10' in p[2]
    # It stops there: no flip to 100, and the canary route is still removed.
    assert not [c for c in calls if c["tool"] == "rdc" and c["argv"][2:3] == ["weight"]]
    rdc = [c["argv"] for c in calls if c["tool"] == "rdc" and c["argv"][:1] != ["term"]]
    assert ["repo", "canary", "remove", "lval-canaryapp"] in rdc


def test_canary_window_bounds_are_ten_points_and_exact_at_100() -> None:
    v = m.Validation(yes=True)
    v.canary_requests = 200
    v.check_split(30, {"stable": 160, "canary": 40, "other": 0})  # 20%, the low edge
    v.check_split(30, {"stable": 120, "canary": 80, "other": 0})  # 40%, the high edge
    for counts in (
        {"stable": 161, "canary": 39, "other": 0},
        {"stable": 119, "canary": 81, "other": 0},
        {"stable": 140, "canary": 59, "other": 1},  # an unanswered request fails too
    ):
        with pytest.raises(m.PhaseError) as exc:
            v.check_split(30, counts)
        assert exc.value.status == 5
    v.check_split(100, {"stable": 0, "canary": 200, "other": 0})
    with pytest.raises(m.PhaseError):
        v.check_split(100, {"stable": 1, "canary": 199, "other": 0})


def test_canary_classifies_bodies_by_the_stable_text_and_the_canary_marker() -> None:
    v = m.Validation(yes=True)
    assert v.canary_requests == 200
    assert v.canary_marker == "lval-canaryapp-canary"
    assert v.classify("stable\n") == "stable"
    assert v.classify("Hostname: lval-canaryapp-canary-6d9f-x2\nIP: 10.42.0.9\n") == "canary"
    assert v.classify("404 page not found\n") == "other"
    assert v.classify("") == "other"


def test_canary_router_that_never_splits_exits_5(canary_world: h.World) -> None:
    p, _ = _canary(canary_world, ["canary", "--yes"], FAKE_ROUTER_WEIGHT="-1")
    assert p[0] == 5
    assert "never showed auto-kube-lval-lval-canaryapp-web at 70/30" in p[2]


def test_canary_create_steps_tolerate_only_an_existing_object(canary_world: h.World) -> None:
    p, calls = _canary(
        canary_world,
        ["canary", "--yes"],
        FAKE_RDC_FAIL="repo create",
        FAKE_RDC_FAIL_ERR='repository "lval-canaryapp" already exists',
        CANARY_REQUESTS="20",
    )
    assert p[0] == 0, p[2]
    p, calls = _canary(
        canary_world,
        ["canary", "--yes"],
        FAKE_RDC_FAIL="datastore create",
        FAKE_RDC_FAIL_ERR="machine lval-k8s-1 is unreachable",
        FAKE_RDC_FAIL_RC="2",
    )
    assert p[0] == 2
    assert "rdc datastore create failed (exit 2)" in p[2]
    assert [c["argv"][:2] for c in calls if c["tool"] == "rdc"] == [["datastore", "create"]]


def test_canary_refuses_without_yes_and_runs_nothing(canary_world: h.World) -> None:
    p, calls = _canary(canary_world, ["canary"])
    assert p[0] == 3
    assert "'canary' is BILLABLE and needs --yes" in p[2]
    assert not [c for c in calls if c["tool"] in ("rdc", "curl")]


def test_idempotency_runs_the_canary_between_provision_and_destroy(canary_world: h.World) -> None:
    (canary_world.root / ".config/rediacc/tofu/clusters/lval").mkdir(parents=True)
    canary_world.set_routes(routes())
    p, calls = _canary(canary_world, ["idempotency", "--yes"], CANARY_REQUESTS="20")
    assert p[0] == 0, p[2]
    rdc = [c["argv"][:3] for c in calls if c["tool"] == "rdc" and c["argv"][:1] != ["term"]]
    order = [a[:2] for a in rdc]
    assert order.index(["cluster", "create"]) < order.index(["repo", "canary"])
    assert ["cluster", "destroy", "lval"] in rdc
    assert order.index(["repo", "canary"]) < rdc.index(["cluster", "destroy", "lval"])


def test_idempotency_destroys_the_cluster_when_the_canary_fails(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    v = m.Validation(yes=True)
    order: list[str] = []
    monkeypatch.setattr(v, "phase_provision", lambda: order.append("provision"))
    monkeypatch.setattr(v, "phase_destroy", lambda: order.append("destroy"))

    def boom() -> None:
        order.append("canary")
        raise m.PhaseError(5, "canary broke")

    monkeypatch.setattr(v, "phase_canary", boom)
    with pytest.raises(m.PhaseError) as exc:
        v.phase_idempotency()
    assert exc.value.status == 5
    assert order == ["provision", "canary", "destroy"]


def test_a_destroy_failure_during_a_canary_failure_keeps_the_canary_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Review f79a3cb1.1/.2: the destroy error must not replace the canary PhaseError."""
    v = m.Validation(yes=True)
    monkeypatch.setattr(v, "phase_provision", lambda: None)

    def canary() -> None:
        raise m.PhaseError(5, "canary broke")

    def destroy() -> None:
        raise m.PhaseError(7, "destroy broke")

    monkeypatch.setattr(v, "phase_canary", canary)
    monkeypatch.setattr(v, "phase_destroy", destroy)
    with pytest.raises(m.PhaseError) as exc:
        v.phase_idempotency()
    assert exc.value.status == 5


def test_a_destroy_failure_after_a_good_canary_fails_the_phase(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    v = m.Validation(yes=True)
    monkeypatch.setattr(v, "phase_provision", lambda: None)
    monkeypatch.setattr(v, "phase_canary", lambda: None)

    def destroy() -> None:
        raise m.PhaseError(7, "destroy broke")

    monkeypatch.setattr(v, "phase_destroy", destroy)
    with pytest.raises(m.PhaseError) as exc:
        v.phase_idempotency()
    assert exc.value.status == 7


def test_rdc_tolerating_exists_rejects_does_not_exist(monkeypatch: pytest.MonkeyPatch) -> None:
    v = m.Validation(yes=True)

    def fake(msg: str, rc: int):
        return lambda *a, **_k: subprocess.CompletedProcess(a[0], rc, "", msg)

    monkeypatch.setattr(m.subprocess, "run", fake("datastore does not exist", 1))
    with pytest.raises(m.PhaseError):
        v._rdc_tolerating_exists(["x"], "step")
    monkeypatch.setattr(m.subprocess, "run", fake("repository already exists", 1))
    v._rdc_tolerating_exists(["x"], "step")
