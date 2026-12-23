"""`rediacc_ci.ops.linode_cluster_validation` against its bash twin `scripts/ops/linode-cluster-validation.sh`, with fake `curl` (the Linode API), `tofu`, `npx` and `rdc.sh` on the sealed PATH of `ops_cf_harness`. Nothing billable is reachable.

Differentials compare stdout, stderr (ANSI stripped) and the exit code. A `test_delta_*` case pins one Rule T difference, asserting the bash behaviour first as the control.
"""

from __future__ import annotations

import json
import re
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

FAKE_TOFU = """#!{py}
import json, os, sys
with open(os.environ["FAKE_LOG"], "a") as fh:
    fh.write(json.dumps({{"tool": os.path.basename(sys.argv[0]), "argv": sys.argv[1:]}}) + "\\n")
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
    h.World._write_exec(w.bin / "tofu", FAKE_TOFU.format(py=py))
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


def types_route(hourly: float, type_id: str = "g6-nanode-1") -> dict:
    return {
        "method": "GET",
        "match": "/linode/types/%s" % type_id,
        "body": {"id": type_id, "price": {"hourly": hourly, "monthly": hourly * 730}},
    }


def test_preflight_clean_matches_bash(world: h.World) -> None:
    """The frozen bash twin never priced the pools: the port prints what bash printed, then the estimate, and asks the API for each pool's type once more."""
    e = world.env(TMPDIR=str(world.root / "tmp"))
    b = world.twin_run(SUBJECT, ["preflight"], e)
    calls_b = world.calls()
    world.reset_log()
    world.add_routes(types_route(0.01))
    p = world.port(MODULE, ["preflight"], e)
    calls_p = world.calls()
    assert b[0] == p[0] == 0
    bash_lines = h.strip(b[1]).splitlines()[:-1]  # all but "Done: preflight"
    assert h.strip(p[1]).splitlines()[: len(bash_lines)] == bash_lines
    # Beyond bash's block the port adds exactly its cost estimate and the closing line, and its stderr is bash's plus the missing-region warning.
    extra = h.strip(p[1]).splitlines()[len(bash_lines) :]
    assert len(extra) == 2, extra
    assert "Cost estimate: 2 instance(s)" in extra[0]
    assert extra[1].endswith("Done: preflight")
    # The one stderr line bash never printed is the port's missing-region warning (review 7ed5ab13.3: it warns and goes on).
    assert h.strip(p[2]).replace(h.strip(b[2]), "", 1).strip() == (
        "[linode-val WARN] provider 'my-linode' names no region; the Vlans capability was not checked"
    )
    assert "Preflight CLEAN" in p[1]
    assert (
        "Cost estimate: 2 instance(s) and 0 volume(s) (0 GB) at $0.0200/h over 3 h = $0.06 (cap $1.00)"
        in h.strip(p[1])
    )
    assert _urls(calls_p) == [*_urls(calls_b), "https://api.linode.com/v4/linode/types/g6-nanode-1"]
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
    assert rdc_p[1] == ["cluster", "create", "lval", "--yes"]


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
    assert ["cluster", "create", "lval", "--yes"] not in [
        c["argv"] for c in calls_p if c["tool"] == "rdc"
    ]
    _b, p, _, calls_p = _both(
        world, ["provision", "--yes"], FAKE_ADD_RC="1", FAKE_ADD_ERR="cluster lval already exists"
    )
    assert p[0] == 0
    assert any(c["argv"][:1] == ["cluster"] for c in calls_p if c["tool"] == "rdc")


def test_delta_the_plan_tempdir_is_removed_on_failure(world: h.World) -> None:
    (world.bin / "tofu").unlink()
    b, p, _, _ = _both(world, ["plan"])
    left_b = list((world.root / "tmp").iterdir())
    assert b[0] == 127
    assert left_b
    for entry in left_b:
        shutil.rmtree(entry)
    world.reset_log()
    p = world.port(MODULE, ["plan"], world.env(TMPDIR=str(world.root / "tmp")))
    assert p[0] == 127
    assert "tofu: command not found" in p[2]
    assert list((world.root / "tmp").iterdir()) == []


def test_plan_generates_with_a_json_spec_and_runs_tofu(world: h.World) -> None:
    p = world.port(MODULE, ["plan"], world.env(TMPDIR=str(world.root / "tmp"), CLUSTER_NAME="it's"))
    assert p[0] == 0, p[2]
    calls = world.calls()
    npx = next(c for c in calls if c["tool"] == "npx")
    assert npx["argv"][:2] == ["--no-install", "tsx"]
    assert npx["argv"][2].endswith("gen.mts")
    assert [c["argv"][:1] for c in calls if c["tool"] == "tofu"] == [["init"], ["plan"]]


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
    # The canary's status stays, and the message names both failures and the cluster that may still be billing.
    assert "canary broke" in str(exc.value.message)
    assert "destroy broke" in str(exc.value.message)
    assert "may still be up" in str(exc.value.message)


def test_a_clean_destroy_during_a_canary_failure_adds_nothing_to_the_canary_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Control: the destroy succeeded, so the canary's error is untouched."""
    v = m.Validation(yes=True)
    monkeypatch.setattr(v, "phase_provision", lambda: None)

    def canary() -> None:
        raise m.PhaseError(5, "canary broke")

    monkeypatch.setattr(v, "phase_canary", canary)
    monkeypatch.setattr(v, "phase_destroy", lambda: None)
    with pytest.raises(m.PhaseError) as exc:
        v.phase_idempotency()
    assert (exc.value.status, exc.value.message) == (5, "canary broke")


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


# ---------------------------------------------------------------- cost cap, VLAN capability and crossdc (PLAN-cluster-live-proofs A1)
#
# No bash twin exists for these, so they run the port only.

XDC_POOLS = "ceph:ceph:3:g6-standard-2#/dev/sdc@40,k8s:k8s-server:1:g6-standard-2"
STANDARD_2 = {"id": "g6-standard-2", "price": {"hourly": 0.036, "monthly": 24.0}}
TYPES_FIXTURE = {"id": "g6-nanode-1", "price": {"hourly": 0.0075, "monthly": 5.0}}


def test_cost_estimate_prices_the_instances_and_the_volumes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """4 instances at the fixture hourly price plus 120 GB of volumes at $0.10 per GB-month over 730 hours."""
    v = m.Validation(yes=False)
    v.pools = XDC_POOLS
    v.cost_hours = 3.0
    asked: list[str] = []

    def page(path: str) -> dict:
        asked.append(path)
        return STANDARD_2

    monkeypatch.setattr(v, "_api_page", page)
    cost = v.estimate_cost()
    assert asked == ["/linode/types/g6-standard-2"]  # one lookup per distinct type
    assert (cost["instances"], cost["volumes"], cost["volume_gb"]) == (4, 3, 120)
    assert cost["hourly"] == pytest.approx(4 * 0.036 + 120 * 0.10 / 730)
    assert cost["total"] == pytest.approx(3 * (4 * 0.036 + 120 * 0.10 / 730))
    assert cost["total"] < 0.50  # the plan's expected ceiling for the demo


def test_a_pool_with_no_instance_type_cannot_be_priced() -> None:
    v = m.Validation(yes=False)
    v.pools = "k8s:k8s-server:1"
    with pytest.raises(m.PhaseError) as exc:
        v.estimate_cost()
    assert exc.value.status == 1
    assert "names no instance type" in str(exc.value.message)


def test_preflight_prints_the_estimate_and_passes_under_the_cap(world: h.World) -> None:
    world.add_routes({"method": "GET", "match": "/linode/types/g6-standard-2", "body": STANDARD_2})
    world.reset_log()
    p = world.port(
        MODULE,
        ["preflight"],
        world.env(TMPDIR=str(world.root / "tmp"), CLUSTER_NAME="xdc", CLUSTER_POOLS=XDC_POOLS),
    )
    assert p[0] == 0, p[2]
    expected = "4 instance(s) and 3 volume(s) (120 GB) at $0.1604/h over 3 h = $0.48 (cap $1.00)"
    assert expected in h.strip(p[1])


def test_preflight_refuses_an_estimate_above_the_cap_with_exit_3(world: h.World) -> None:
    world.add_routes({"method": "GET", "match": "/linode/types/g6-standard-2", "body": STANDARD_2})
    p = world.port(
        MODULE,
        ["preflight"],
        world.env(
            TMPDIR=str(world.root / "tmp"),
            CLUSTER_NAME="xdc",
            CLUSTER_POOLS=XDC_POOLS,
            COST_CAP_USD="0.40",
        ),
    )
    assert p[0] == 3
    assert "exceeds COST_CAP_USD $0.40" in h.strip(p[2])


def _set_region(world: h.World, region: str) -> None:
    cfg = world.root / ".config/rediacc/rediacc.json"
    data = json.loads(cfg.read_text())
    data["resources"]["cloudProviders"]["my-linode"]["region"] = region
    cfg.write_text(json.dumps(data))


def test_preflight_refuses_a_region_without_the_vlans_capability(world: h.World) -> None:
    _set_region(world, "xx-1")
    world.add_routes(
        {
            "method": "GET",
            "match": "/regions/xx-1",
            "body": {"capabilities": ["Linodes", "Block Storage"]},
        },
        {"method": "GET", "match": "/linode/types/", "body": TYPES_FIXTURE},
    )
    p = world.port(MODULE, ["preflight"], world.env(TMPDIR=str(world.root / "tmp")))
    assert p[0] == 6
    assert "region xx-1 lacks the Vlans capability" in h.strip(p[2])


def test_preflight_accepts_a_region_with_the_vlans_capability(world: h.World) -> None:
    _set_region(world, "de-fra-2")
    world.add_routes(
        {
            "method": "GET",
            "match": "/regions/de-fra-2",
            "body": {"capabilities": ["Linodes", "Vlans"]},
        },
        {"method": "GET", "match": "/linode/types/", "body": TYPES_FIXTURE},
    )
    p = world.port(MODULE, ["preflight"], world.env(TMPDIR=str(world.root / "tmp")))
    assert p[0] == 0, p[2]
    assert "Region de-fra-2 offers Vlans." in h.strip(p[1])


CROSSDC_FAKE_RDC = """#!{py}
import json, os, sys
argv = sys.argv[1:]
with open(os.environ["FAKE_LOG"], "a") as fh:
    fh.write(json.dumps({{"tool": "rdc", "argv": argv}}) + "\\n")
if argv[:2] == ["cluster", "migrate"]:
    leg = "there" if argv[-1] == "xdc-k8s-1" else "back"
    if os.environ.get("FAKE_NO_DOWNTIME") != leg:
        print("Cluster migrated (cross-site). Cutover downtime: %ss." % os.environ.get("FAKE_DOWNTIME_" + leg.upper(), "1.0"))
    if os.environ.get("FAKE_MIGRATE_FAIL") == leg:
        sys.stderr.write("migrate broke")
        sys.exit(9)
if argv[:2] == ["repo", "exec"]:
    n = os.path.join(os.environ["FAKE_ROOT"], "marker-reads")
    reads = int(open(n).read()) if os.path.exists(n) else 0
    open(n, "w").write(str(reads + 1))
    bad = os.environ.get("FAKE_MARKER_BAD_AT")
    print("" if bad == str(reads) else "xdc-marker-1")
sys.exit(0)
"""


@pytest.fixture
def crossdc_world(world: h.World) -> h.World:
    h.World._write_exec(world.root / "rdc.sh", CROSSDC_FAKE_RDC.format(py=sys.executable))
    cfg = world.root / ".config/rediacc/rediacc.json"
    data = json.loads(cfg.read_text())
    data["resources"]["clusters"] = {"lab-a": {"controlNode": "lab-a-ctl-1"}}
    data["resources"]["machines"] = {
        "lab-a-ctl-1": {"ip": "192.168.113.10", "user": "root"},
        "xdc-k8s-1": {"ip": "203.0.113.9", "user": "root"},
    }
    cfg.write_text(json.dumps(data))
    return world


def _crossdc(world: h.World, args: list[str], **env: str):
    world.reset_log()
    defaults = {
        "TMPDIR": str(world.root / "tmp"),
        "CLUSTER_NAME": "xdc",
        "CLUSTER_POOLS": XDC_POOLS,
        "CROSSDC_SOURCE": "lab-a",
        "CROSSDC_MARKER_REPO": "pgfixture",
        "CROSSDC_MARKER_VALUE": "xdc-marker-1",
    }
    p = world.port(MODULE, args, world.env(**{**defaults, **env}))
    return p, [c["argv"] for c in world.calls() if c["tool"] == "rdc"]


MARKER_READ = [
    "repo",
    "exec",
    "pgfixture",
    "-c",
    "postgres",
    "--",
    "psql",
    "-U",
    "postgres",
    "-tA",
    "-c",
    "SELECT value FROM marker ORDER BY id DESC LIMIT 1",
]


def test_crossdc_needs_yes_and_runs_nothing_without_it(crossdc_world: h.World) -> None:
    p, rdc = _crossdc(crossdc_world, ["crossdc"])
    assert p[0] == 3
    assert "'crossdc' is BILLABLE and needs --yes" in h.strip(p[2])
    assert rdc == []


def test_crossdc_migrates_there_and_back_reading_the_marker_after_each_leg(
    crossdc_world: h.World,
) -> None:
    p, rdc = _crossdc(
        crossdc_world, ["crossdc", "--yes"], FAKE_DOWNTIME_THERE="4.2", FAKE_DOWNTIME_BACK="3.1"
    )
    assert p[0] == 0, p[2]
    assert rdc == [
        MARKER_READ,
        ["cluster", "migrate", "lab-a", "--to", "xdc-k8s-1"],
        MARKER_READ,
        ["cluster", "migrate", "lab-a", "--to", "lab-a-ctl-1"],
        MARKER_READ,
    ]
    out = h.strip(p[1])
    assert "Cutover downtime (there): 4.2s" in out
    assert "Cutover downtime (back): 3.1s" in out


def test_crossdc_a_missing_marker_after_a_leg_exits_7_and_names_the_way_back(
    crossdc_world: h.World,
) -> None:
    p, rdc = _crossdc(crossdc_world, ["crossdc", "--yes"], FAKE_MARKER_BAD_AT="1")
    assert p[0] == 7
    err = h.strip(p[2])
    assert "marker row after there" in err
    assert "bring it back with:" in err
    assert "cluster migrate lab-a --to lab-a-ctl-1" in err
    # It stops there: the way back is printed, not run.
    assert ["cluster", "migrate", "lab-a", "--to", "lab-a-ctl-1"] not in rdc


def test_crossdc_a_leg_that_prints_no_downtime_exits_7(crossdc_world: h.World) -> None:
    p, _ = _crossdc(crossdc_world, ["crossdc", "--yes"], FAKE_NO_DOWNTIME="there")
    assert p[0] == 7
    err = h.strip(p[2])
    assert "printed no 'Cutover downtime' line" in err
    # The leg may have moved the cluster before it printed nothing, so the way back is named.
    assert "cluster migrate lab-a --to lab-a-ctl-1" in err


def test_crossdc_a_failed_migrate_keeps_its_exit_status(crossdc_world: h.World) -> None:
    p, rdc = _crossdc(crossdc_world, ["crossdc", "--yes"], FAKE_MIGRATE_FAIL="there")
    assert p[0] == 9
    # A migrate that exits non-zero may have moved the cluster first, so the way back is named and not run.
    assert "bring it back with:" in h.strip(p[2])
    assert ["cluster", "migrate", "lab-a", "--to", "lab-a-ctl-1"] not in rdc


def test_crossdc_needs_its_source_and_marker_settings(crossdc_world: h.World) -> None:
    p, rdc = _crossdc(crossdc_world, ["crossdc", "--yes"], CROSSDC_SOURCE="")
    assert p[0] == 1
    assert "needs CROSSDC_SOURCE" in h.strip(p[2])
    assert rdc == []
    p, rdc = _crossdc(crossdc_world, ["crossdc", "--yes"], CROSSDC_MARKER_VALUE="")
    assert p[0] == 1
    assert rdc == []


def test_plan_needs_the_tofu_binary_and_never_calls_terraform(world: h.World) -> None:
    """With only `terraform` on PATH the plan fails 127 naming tofu, and terraform is never run."""
    (world.bin / "tofu").rename(world.bin / "terraform")
    p = world.port(MODULE, ["plan"], world.env(TMPDIR=str(world.root / "tmp")))
    assert p[0] == 127
    assert "tofu: command not found" in p[2]
    assert not [c for c in world.calls() if c["tool"] == "terraform"]


def test_the_fake_tofu_logs_the_name_it_was_run_under(world: h.World) -> None:
    """Control for the never-terraform assertion (review c6385092.1): the fake logs its own file name, so a terraform run is logged as terraform."""
    (world.bin / "tofu").rename(world.bin / "terraform")
    subprocess.run([str(world.bin / "terraform"), "plan"], env=world.env(), check=True)
    assert [c["tool"] for c in world.calls()] == ["terraform"]


def test_tofu_binary_resolution_order(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    """REDIACC_TOFU wins, then the rdc-managed pinned install under XDG_STATE_HOME, then `tofu` on PATH (review c6385092.2)."""
    pin = re.search(
        r"version:\s*'([^']+)'",
        (paths.repo_root() / "packages/cli/src/services/tools/opentofu-pin.generated.ts").read_text(
            encoding="utf-8"
        ),
    )
    assert pin
    state = tmp_path / "state"
    monkeypatch.setenv("XDG_STATE_HOME", str(state))
    monkeypatch.delenv("REDIACC_TOFU", raising=False)
    home = tmp_path / "home"
    assert m._tofu_binary(home) == "tofu"
    # The bare name is returned as is and left to the caller's PATH lookup: with no `tofu` on PATH, and with one there, it is the same name, never a resolved path and never an error.
    bindir = tmp_path / "bin"
    bindir.mkdir()
    monkeypatch.setenv("PATH", str(bindir))
    assert m._tofu_binary(home) == "tofu"
    fake = bindir / "tofu"
    fake.write_text("#!/bin/sh\n")
    fake.chmod(0o755)
    assert m._tofu_binary(home) == "tofu"
    assert shutil.which("tofu") == str(fake)
    installed = state / "rediacc/tools/opentofu" / pin.group(1) / "tofu"
    installed.parent.mkdir(parents=True)
    installed.write_text("#!/bin/sh\n")
    assert m._tofu_binary(home) == str(installed)
    monkeypatch.setenv("REDIACC_TOFU", "/opt/custom/tofu")
    assert m._tofu_binary(home) == "/opt/custom/tofu"
    # With XDG_STATE_HOME unset the install is looked up under HOME/.local/state.
    monkeypatch.delenv("REDIACC_TOFU")
    monkeypatch.delenv("XDG_STATE_HOME")
    fallback = home / ".local/state/rediacc/tools/opentofu" / pin.group(1) / "tofu"
    fallback.parent.mkdir(parents=True)
    fallback.write_text("#!/bin/sh\n")
    assert m._tofu_binary(home) == str(fallback)
