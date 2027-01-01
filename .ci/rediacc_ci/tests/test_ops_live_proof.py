"""`rediacc_ci.ops.live_proof`: `record` over a real fixture checkout with recording fakes for curl, wrangler, `go version -m` and rdc, and `verify` over the ledger.

The fixture is the console-with-two-submodules `World` of test_proof_surfaces plus a plan file with one LP box per check. The fakes answer by argv and record every call, so each case can say what ran and what did not. Every refusal case passes on a healthy control before its plant.

The enterprise section (worklist #f16700aa) also pins the map's `enterprise` surface and `enterprise-proof` check: a plan owning only the Enterprise tooling resolves to that check and to no other, and the map as it stood before (`_old_raw`) reads the same plan as touching no surface.
"""

from __future__ import annotations

import dataclasses
import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
import types
from typing import TYPE_CHECKING, Any, cast

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import deploy_proxy, deploy_www, proxy_configs
from rediacc_ci.dev import proof_cycle
from rediacc_ci.ops import bench_production, deploy_bench
from rediacc_ci.ops import live_proof as LP
from rediacc_ci.proof import live_tier as LT
from rediacc_ci.proof import receipt as R
from rediacc_ci.proof import surfaces as S
from rediacc_ci.proof import vm_tier
from rediacc_ci.tests.test_proof_surfaces import ENV, World, _commit, _write
from rediacc_ci.tests.test_proof_vm_tier import make as make_vm
from rediacc_ci.well_known import BENCH_ORIGIN, WWW_BENCH_HOST

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Callable, Iterable, Sequence

UUID = "6b822ba9-1111-4222-8333-444455556666"
MOVED = "0b4e20ac-1111-4222-8333-444455556666"
PLAN_REL = "agent/plans/PLAN-demo.md"
PLAN = """# PLAN: demo

Status: approved
Depends-On: no-dep -- a fixture plan that stands alone for the recorder tests
Priority: P2 -- fixture
Concurrency: parallel
Owns: packages/cli/src/**, private/account/src/**, private/renet/cmd/**
Live-Proof: bench, hostinger -- the fixture proves the recorder end to end

## Tasks

- [ ] LP-bench [live] the cli on bench
  - Accept: live-proof bench cli-bench
- [ ] LP-bench [live] the account on bench
  - Accept: live-proof bench account-smoke
- [ ] LP-hostinger [live] renet on hostinger
  - Accept: live-proof hostinger renet-live
- [ ] LP-bench [live] the proxy on bench
  - Accept: live-proof bench proxy-ready
- [ ] LP-bench [live] the www on bench
  - Accept: live-proof bench www-smoke
- [ ] LP-hostinger [live] renet on one alias
  - Accept: live-proof hostinger renet-live machine=hostinger
- [x] LP-bench [live] an already ticked box
  - Accept: live-proof bench cli-bench
"""
BIN = b"renet-binary-bytes"
BIN_SHA = hashlib.sha256(BIN).hexdigest()
ENVIRON = {
    "WORKLIST_SESSION_ID": "d778be9d",
    "CF_GLOBAL_API_KEY": "cf-global-key-value-1234567890",
    "CF_EMAIL": "ops@example.invalid",
}


class Fake:
    """Answers each argv by its first matching rule and records every call."""

    def __init__(self, renet_ptr: str) -> None:
        self.calls: list[tuple[str, ...]] = []
        self.cwds: list[pathlib.Path] = []
        self.envs: list[dict[str, str] | None] = []
        self.answers: dict[str, LP.Result] = {
            "curl": LP.Result(0, '{"status":"ok"}\n', ""),
            "wrangler": LP.Result(0, self.deployments(UUID), ""),
            "subscription": LP.Result(0, "subscription: active\n", ""),
            "status": LP.Result(0, '{"machine":"hostinger","stale_binary":[]}\n', "hint\n"),
            "hash": LP.Result(0, BIN_SHA + "\n", ""),
            "version": LP.Result(0, "0.0.0-dev\n", ""),
            "deploy_proxy": LP.Result(0, "smoke ok\n", ""),
            "enterprise": LP.Result(0, "28 held, 0 broken\n", ""),
            "login": LP.Result(0, "eu-bench is logged in to %s\n" % BENCH_ORIGIN, ""),
        }
        # Per-key answers consumed in order before `answers` applies, for a step that fails once and then passes.
        self.queued: dict[str, list[LP.Result]] = {}
        self.build = (
            f"bin/renet: go1.24\n\tbuild\tvcs.revision={renet_ptr}\n\tbuild\tvcs.modified=false\n"
        )

    @staticmethod
    def deployments(version: str) -> str:
        return json.dumps(
            [
                {
                    "created_on": "2026-10-28T09:00:00Z",
                    "versions": [{"version_id": version, "percentage": 100}],
                }
            ]
        )

    def key(self, argv: Sequence[str]) -> str:
        if "login:bench" in argv:
            return "login"
        if argv[0] == "curl":
            return "curl"
        if "wrangler" in argv:
            return "wrangler"
        if "deploy_proxy" in " ".join(argv):
            return "deploy_proxy"
        if "rediacc_ci.enterprise.proof" in argv:
            return "enterprise"
        if list(argv[-2:]) == ["subscription", "status"]:
            raise AssertionError(f"the retired `subscription status` argv came back: {argv}")
        if list(argv[-2:]) == ["plan", "status"]:
            return (
                "subscription"  # the cli-bench step keeps its id; the command is `rdc plan status`
            )
        for word in ("subscription", "status", "--version"):
            if word in argv:
                return word.lstrip("-")
        if "connect" in argv:
            return "hash"
        raise AssertionError(f"unexpected argv {argv}")

    def run(
        self,
        argv: Sequence[str],
        cwd: pathlib.Path,
        _timeout: int,
        env: dict[str, str] | None = None,
    ) -> LP.Result:
        self.calls.append(tuple(argv))
        self.cwds.append(cwd)
        self.envs.append(env)
        queued = self.queued.get(self.key(argv))
        if queued:
            return queued.pop(0)
        return self.answers[self.key(argv)]

    def read_build(self, _binary: pathlib.Path) -> str | None:
        return self.build

    def ran(self, key: str) -> int:
        return sum(1 for c in self.calls if self.key(c) == key)


def _admits(
    _root: object, _tree: str, _inputs: object, _phases: object, **_kw: object
) -> R.Verdict:
    return R.Verdict(True, "ok", "fixture admits", {"runId": "vmc-fixture-1"})


def _refuses(
    _root: object, _tree: str, _inputs: object, _phases: object, **_kw: object
) -> R.Verdict:
    return R.Verdict(False, "no-receipt", "no vm:check receipt exists")


@dataclasses.dataclass
class Bed:
    world: World
    fake: Fake
    sigs: dict[str, str]

    @property
    def root(self) -> pathlib.Path:
        return self.world.root

    def lp_world(
        self, admit: Callable[..., R.Verdict] = _admits, ledger_rows: Any = None
    ) -> LP.World:
        """The recorder's world over the fake. A hostinger record needs a `vm` row of its check first (live_tier PROOF ORDER); unless `ledger_rows` is given, the ledger it reads holds one at the current head, so the cases about everything else reach their own subject. The PROOF ORDER cases pass the real reader."""
        return LP.World(
            run=self.fake.run,
            read_build=self.fake.read_build,
            admit=admit,
            now=lambda: "2026-10-28T10:00:00Z",
            environ=dict(ENVIRON),
            ledger_rows=ledger_rows or (lambda _path: [self.vm_row()]),
        )

    def vm_row(self, check: str = "renet-live", head: str = "HEAD") -> dict[str, Any]:
        """A VERIFIED `vm` row of `check` at `head` (the fields `live_tier.vm_row_refusal` reads)."""
        return {
            "id": "lp-vm-fixture",
            "target": LT.VM_TARGET,
            "status": R.VERIFIED,
            "check": {"id": check},
            "head": _git_out(self.root, "rev-parse", head),
            "tree": _git_out(self.root, "rev-parse", head + "^{tree}"),
        }

    def request(self, check: str, target: str = "bench", **over: Any) -> LP.Request:
        box = {
            "cli-bench": self.sigs["the cli on bench"],
            "account-smoke": self.sigs["the account on bench"],
            "renet-live": self.sigs["renet on hostinger"],
            "proxy-ready": self.sigs["the proxy on bench"],
            "www-smoke": self.sigs["the www on bench"],
        }[check]
        return dataclasses.replace(LP.Request(PLAN_REL, box, target, check), **over)

    def record(self, req: LP.Request, **kw: Any) -> LP.Outcome:
        world = kw.pop("world", None) or self.lp_world(kw.pop("admit", _admits))
        return LP.record(self.root, req, world=world, **kw)

    def bench_json(self, **over: Any) -> None:
        record = {
            "version_id": UUID,
            "deployed_version_id": MOVED,
            **R.identity(self.root, deploy_bench.BENCH_SURFACES),
            "at": "2026-10-28T09:00:00Z",
        }
        record.update(over)
        _write(self.root, "/".join(deploy_bench.VERSION_RECORD), json.dumps(record))

    def proxy_json(self, **over: Any) -> None:
        record = {
            "worker": deploy_proxy.BENCH_WORKER,
            "config": "workers/proxy/" + proxy_configs.BENCH_CONFIG,
            "version_id": UUID,
            **R.identity(self.root, deploy_proxy.BENCH_RECORD_SURFACES),
            "at": "2026-10-28T09:00:00Z",
        }
        record.update(over)
        _write(self.root, "/".join(deploy_proxy.BENCH_VERSION_RECORD), json.dumps(record))

    def www_json(self, **over: Any) -> None:
        record = {
            "worker": "www-bench",
            "config": "workers/www/" + deploy_www.BENCH_CONFIG,
            "version_id": UUID,
            **R.identity(self.root, deploy_www.BENCH_RECORD_SURFACES),
            "at": "2026-10-28T09:00:00Z",
        }
        record.update(over)
        _write(self.root, "/".join(deploy_www.BENCH_VERSION_RECORD), json.dumps(record))

    def ledger(self) -> list[dict[str, Any]]:
        return [e.row for e in LT.read_ledger(LT.ledger_path(self.root)) if e.row is not None]


def _git_out(root: pathlib.Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True, check=True, env=ENV
    ).stdout.strip()


@pytest.fixture
def bed(tmp_path: pathlib.Path) -> Bed:
    world = World(tmp_path / "console")
    _write(world.root, PLAN_REL, PLAN)
    _write(world.root, ".gitignore", ".ci/cache/\n")
    _commit(world.root, "plan")
    (world.sub / "bin").mkdir()
    (world.sub / "bin" / "renet").write_bytes(BIN)
    ptr = S.submodule_state(world.root, S.RENET_SUBMODULE)["pointer"]
    boxes = LP.D.plan_boxes(PLAN)
    sigs = {b.body.split("] ", 1)[1]: b.sig for b in boxes if not b.done}
    sigs["ticked"] = next(b.sig for b in boxes if b.done)
    return Bed(world, Fake(ptr), sigs)


# ------------------------------------------------------------------ healthy runs


def test_a_cli_run_is_verified_and_a_dry_run_writes_nothing(bed: Bed) -> None:
    out = bed.record(bed.request("cli-bench"))
    assert out.status == R.VERIFIED, out.message
    assert out.exit_code == 0
    assert not out.written
    assert bed.ledger() == []
    assert out.row is not None
    assert out.row["deploy"]["version_id"] == f"cli:{out.row['head']}"
    assert out.row["ladder"] == {"vm": None}
    assert out.log_path is not None
    assert out.log_path.read_text(encoding="utf-8").count("subscription: active") == 1


def test_write_appends_one_verified_row_that_verify_accepts(bed: Bed) -> None:
    out = bed.record(bed.request("cli-bench"), write=True)
    assert out.written
    rows = bed.ledger()
    assert len(rows) == 1
    assert rows[0] == out.row
    assert rows[0]["id"] == R.row_id(rows[0]), "the row id round-trips through the ledger"
    code, lines = LP.verify(bed.root, PLAN_REL)
    assert code == 0, lines
    assert lines[0].startswith(f"ok {rows[0]['id']}")


def test_an_account_run_reads_the_bench_record_and_confirms_it_through_wrangler(bed: Bed) -> None:
    bed.bench_json()
    out = bed.record(bed.request("account-smoke", region="eu"))
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["deploy"]["version_id"] == UUID
    assert out.row["deploy"]["source"] == "bench-cache"
    assert out.row["ladder"] == {"vm": None}  # VM-free: a bench box whose deploy is not renet-hash
    assert bed.fake.ran("curl") == 2
    assert bed.fake.ran("wrangler") == 1
    env = bed.fake.envs[[bed.fake.key(c) for c in bed.fake.calls].index("wrangler")]
    assert env is not None
    assert env["CLOUDFLARE_API_KEY"] == ENVIRON["CF_GLOBAL_API_KEY"]


def test_the_deploy_bench_profile_job_token_confirms_the_bench_it_recorded(bed: Bed) -> None:
    """Regression 2026-12-06: the deploy-bench-<region> profile binds its Cloudflare credential as CF_JOB_TOKEN only, and the confirm read knew only CLOUDFLARE_API_TOKEN and the Global API Key pair, so a bench the cycle had just deployed and recorded was refused as `serves version <unknown>`."""
    bed.bench_json()
    world = bed.lp_world()
    world.environ = {
        "WORKLIST_SESSION_ID": "d778be9d",
        "REDIACC_BWS_PROFILES": deploy_bench.PROFILE,
        "CF_JOB_TOKEN": "cf-job-token-value-1234567890",
    }
    assert LP._profile_for(LT.registry()["account-smoke"], world.environ) is None
    out = bed.record(bed.request("account-smoke", region="eu"), world=world)
    assert out.status == R.VERIFIED, out.message
    env = bed.fake.envs[[bed.fake.key(c) for c in bed.fake.calls].index("wrangler")]
    assert env is not None
    assert env["CLOUDFLARE_API_TOKEN"] == "cf-job-token-value-1234567890"
    assert "CLOUDFLARE_API_KEY" not in env


def test_the_wrangler_read_takes_each_stored_token_name_in_deploy_order() -> None:
    assert LP._wrangler_env({}) is None
    assert (
        cast("Any", LP._wrangler_env({"CF_MANAGEMENT_TOKEN": "m"}))["CLOUDFLARE_API_TOKEN"] == "m"
    )
    both = {"CF_JOB_TOKEN": "j", "CF_MANAGEMENT_TOKEN": "m"}
    assert cast("Any", LP._wrangler_env(both))["CLOUDFLARE_API_TOKEN"] == "j"
    first = {"CLOUDFLARE_API_TOKEN": "a", **both}
    assert cast("Any", LP._wrangler_env(first))["CLOUDFLARE_API_TOKEN"] == "a"


def test_a_renet_run_rebuilds_provisions_and_compares_the_hash(bed: Bed) -> None:
    out = bed.record(bed.request("renet-live", target="hostinger"))
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    ptr = out.row["submodules"]["private/renet"]["pointer"]
    assert out.row["deploy"]["version_id"] == f"renet:{ptr}@sha256:{BIN_SHA}"
    assert out.row["deploy"]["source"] == "rdc:eu-bench"
    assert out.row["renet"] == {"built": ptr, "modified": False, "sha256": BIN_SHA}
    assert [bed.fake.key(c) for c in bed.fake.calls] == ["status", "hash"]


def test_the_real_ladder_admits_a_verified_vm_receipt_of_the_same_tree(bed: Bed) -> None:
    ident = R.identity(
        bed.root, ["renet"], renet=lambda r: S.renet_identity(r, read_build=bed.fake.read_build)
    )
    tree = ident["tree"]
    vm_tier.write(
        bed.root,
        make_vm(
            tree=tree,
            head=ident["head"],
            inputs=S.inputs(bed.root, tree),
            submodules=ident["submodules"],
            renet=ident["renet"],
            runId="vmc-real-1",
        ),
    )
    out = bed.record(bed.request("renet-live", target="hostinger"), admit=vm_tier.admit)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["ladder"] == {"vm": "vmc-real-1", "vm_row": "lp-vm-fixture"}


def _renet_receipt_then_account_commit(bed: Bed, *, inputs_by: bool) -> None:
    """A both-phase VERIFIED receipt of the head tree (with `inputsBy` when asked), then an account-only commit: the whole-tier digest moves, the renet phase digest does not (agent/plans/PLAN-proof-tree.md D2)."""
    ident = R.identity(
        bed.root, ["renet"], renet=lambda r: S.renet_identity(r, read_build=bed.fake.read_build)
    )
    tree = ident["tree"]
    over: dict[str, Any] = {}
    if inputs_by:
        over["inputsBy"] = S.inputs_by(bed.root, tree)
    vm_tier.write(
        bed.root,
        make_vm(
            tree=tree,
            head=ident["head"],
            inputs=S.inputs(bed.root, tree),
            submodules=ident["submodules"],
            renet=ident["renet"],
            runId="vmc-phase-1",
            phases={
                "renet": {"required": True, "ran": True},
                "account": {"required": True, "ran": True},
            },
            **over,
        ),
    )
    bed.world.account_commit({"src/index.ts": "export const later = 1;\n"})
    bed.world.commit_pointer("account only, after the vm:check run")
    head_tree = R.identity(bed.root, ["renet"])["tree"]
    assert head_tree != tree
    assert S.inputs(bed.root, head_tree) != S.inputs(bed.root, tree), "the whole-tier digest moved"


def test_the_ladder_admits_a_renet_row_after_an_account_only_commit_by_its_phase_digest(
    bed: Bed,
) -> None:
    _renet_receipt_then_account_commit(bed, inputs_by=True)
    out = bed.record(bed.request("renet-live", target="hostinger"), admit=vm_tier.admit)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["ladder"] == {"vm": "vmc-phase-1", "vm_row": "lp-vm-fixture"}


def test_the_ladder_refuses_that_row_when_the_receipt_has_no_inputs_by(bed: Bed) -> None:
    """The control: the same receipt without `inputsBy` is judged whole-tier and the account commit voids it."""
    _renet_receipt_then_account_commit(bed, inputs_by=False)
    out = bed.record(bed.request("renet-live", target="hostinger"), admit=vm_tier.admit)
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_LADDER)
    assert "other-inputs" in out.message


def test_an_account_row_after_the_account_commit_asks_no_vm_receipt(bed: Bed) -> None:
    """The account commit leaves no VM receipt for the account phase, and a bench account box is VM-free (agent/plans/PLAN-local-load-github-feed.md R4): it records VERIFIED with no ladder. Before the proof order this run was refused `other-inputs`."""
    _renet_receipt_then_account_commit(bed, inputs_by=True)
    bed.bench_json()
    out = bed.record(bed.request("account-smoke", region="eu"), admit=vm_tier.admit)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["ladder"] == {"vm": None}


def _renet_receipt_then(bed: Bed, edit: Callable[[], object]) -> str:
    """A renet-phase VERIFIED receipt of the head tree carrying `inputsBy` and `productBy`, then the commit `edit` makes; answers the new head tree."""
    ident = R.identity(
        bed.root, ["renet"], renet=lambda r: S.renet_identity(r, read_build=bed.fake.read_build)
    )
    tree = ident["tree"]
    vm_tier.write(
        bed.root,
        make_vm(
            tree=tree,
            head=ident["head"],
            inputs=S.inputs(bed.root, tree),
            inputsBy=S.inputs_by(bed.root, tree),
            productBy=S.product_by(bed.root, tree),
            submodules=ident["submodules"],
            renet=ident["renet"],
            runId="vmc-product-1",
        ),
    )
    edit()
    head_tree = R.identity(bed.root, ["renet"])["tree"]
    assert head_tree != tree
    return head_tree


def _drill_script_edit(bed: Bed) -> None:
    _write(bed.root, ".ci/rediacc_ci/drills/upgrade_converge.py", "# a later drill\n")
    _commit(bed.root, "drill script only")


def _renet_glob_edit(bed: Bed) -> None:
    """A console file of the renet phase (the cli-remote surface), not an instrument file."""
    _write(bed.root, "packages/cli/src/remote/ssh.ts", "export const later = 1;\n")
    _commit(bed.root, "renet-phase source")


def test_a_drill_script_only_edit_keeps_the_ladder_for_the_live_recorder(bed: Bed) -> None:
    head_tree = _renet_receipt_then(bed, lambda: _drill_script_edit(bed))
    out = bed.record(bed.request("renet-live", target="hostinger"), admit=vm_tier.admit)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["ladder"] == {
        "vm": "vmc-product-1",
        vm_tier.INSTRUMENT_STALE: True,
        "vm_row": "lp-vm-fixture",
    }
    # The guards' own call (no flag) still refuses that tree: a full run is owed before merge.
    plain = vm_tier.admit(
        bed.root,
        head_tree,
        S.inputs(bed.root, head_tree),
        {"renet"},
        inputs_by=S.inputs_by(bed.root, head_tree),
    )
    assert (plain.ok, plain.code) == (False, "other-inputs")


def test_a_renet_glob_edit_refuses_the_ladder_with_or_without_the_flag(bed: Bed) -> None:
    head_tree = _renet_receipt_then(bed, lambda: _renet_glob_edit(bed))
    out = bed.record(bed.request("renet-live", target="hostinger"), admit=vm_tier.admit)
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_LADDER)
    for flag in (False, True):
        verdict = vm_tier.admit(
            bed.root,
            head_tree,
            S.inputs(bed.root, head_tree),
            {"renet"},
            inputs_by=S.inputs_by(bed.root, head_tree),
            product_only=flag,
        )
        assert not verdict.ok, verdict


def test_the_ladder_passes_the_head_trees_per_phase_digests(bed: Bed) -> None:
    admit = _Recorder()
    out = bed.record(bed.request("renet-live", target="hostinger"), admit=admit)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert admit.inputs_by == [S.inputs_by(bed.root, out.row["tree"])]
    assert admit.inputs_by[0] is not None


# ------------------------------------------------------------------ THE SHARED RUN (operator ruling ASKED:2026-12-15T11:48Z)


def _shared_world(bed: Bed) -> LP.World:
    """The recorder's world whose ledger is the bed's own, after the fixture `vm` row."""
    return bed.lp_world(ledger_rows=lambda _path: [bed.vm_row(), *bed.ledger()])


def test_a_shared_run_writes_its_own_row_and_runs_no_step(bed: Bed) -> None:
    first = bed.record(
        bed.request("renet-live", target="hostinger"), world=_shared_world(bed), write=True
    )
    assert first.status == R.VERIFIED, first.message
    assert first.row is not None
    steps = len(bed.fake.calls)
    for _ in range(24):
        out = bed.record(
            bed.request("renet-live", target="hostinger", ran_by=first.row["id"]),
            world=_shared_world(bed),
            write=True,
        )
        assert out.status == R.VERIFIED, out.message
        assert out.row is not None
        assert out.row["ran_by"] == first.row["id"]
        assert out.row["check"]["argv"] == first.row["check"]["argv"]
        assert out.row["deploy"] == first.row["deploy"]
    assert [bed.fake.key(c) for c in bed.fake.calls[steps:]] == [], "no step ran again"
    rows = bed.ledger()
    assert len(rows) == 25
    assert sum(1 for r in rows if r.get("ran_by") == first.row["id"]) == 24


def test_a_shared_bench_run_still_confirms_the_live_version_per_box(bed: Bed) -> None:
    """Review 8052e139.1: a --ran-by box reads the live side itself; a bench deploy that moved after the shared run refuses not-live."""
    bed.bench_json()
    world = _shared_world(bed)
    first = bed.record(bed.request("account-smoke"), world=world, write=True)
    assert first.status == R.VERIFIED, first.message
    assert first.row is not None
    shared = bed.record(
        bed.request("account-smoke", ran_by=first.row["id"]), world=_shared_world(bed)
    )
    assert shared.status == R.VERIFIED, shared.message
    bed.fake.answers["wrangler"] = LP.Result(0, Fake.deployments(MOVED), "")
    moved = bed.record(
        bed.request("account-smoke", ran_by=first.row["id"]), world=_shared_world(bed)
    )
    assert (moved.status, moved.code) == (R.NOT_VERIFIED, R.NOT_LIVE), moved.message
    assert MOVED in moved.message


def test_a_shared_box_whose_deploy_differs_from_the_shared_row_refuses_ran_by(bed: Bed) -> None:
    """Review f5f07012.1: a --ran-by box that confirms another version than the shared row's deploy refuses CODE_RAN_BY, though it is live. CONTROL: the unaltered shared row verifies."""
    first = bed.record(
        bed.request("renet-live", target="hostinger"), world=_shared_world(bed), write=True
    )
    assert first.status == R.VERIFIED, first.message
    assert first.row is not None
    same = bed.record(
        bed.request("renet-live", target="hostinger", ran_by=first.row["id"]),
        world=_shared_world(bed),
    )
    assert same.status == R.VERIFIED, same.message
    first_id = first.row["id"]

    def drifted(_path: Any) -> list[dict[str, Any]]:
        rows = [bed.vm_row(), *bed.ledger()]
        return [
            {**r, "deploy": {**r["deploy"], "version_id": "renet:other@sha256:0"}}
            if r.get("id") == first_id
            else r
            for r in rows
        ]

    out = bed.record(
        bed.request("renet-live", target="hostinger", ran_by=first.row["id"]),
        world=bed.lp_world(ledger_rows=drifted),
    )
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_RAN_BY), out.message
    assert "renet:other@sha256:0" in out.message


def test_the_recorder_passes_product_only_to_the_ladder(bed: Bed) -> None:
    """Review f5f07012.2: the behaviour the docstring names, pinned on the recorder's own admit call."""
    seen: list[Any] = []

    def spy(*args: Any, **kwargs: Any) -> R.Verdict:
        seen.append(kwargs.get("product_only"))
        return _admits(*args, **kwargs)

    out = bed.record(bed.request("renet-live", target="hostinger"), admit=spy)
    assert out.status == R.VERIFIED, out.message
    assert seen == [True]


def test_the_proof_cycle_ladder_judge_passes_product_only(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Any
) -> None:
    """Review f5f07012.2: proof_cycle.ladder_admit, the other caller the docstring names, passes product_only=True."""
    seen: list[Any] = []

    def spy(*_a: Any, **kwargs: Any) -> Any:
        seen.append(kwargs.get("product_only"))
        return types.SimpleNamespace(ok=False, code="x", message="m", receipt=None)

    monkeypatch.setattr(proof_cycle, "head_tree_of", lambda _root: "t" * 40)
    monkeypatch.setattr(proof_cycle.S, "inputs", lambda *_a: "d")
    monkeypatch.setattr(proof_cycle.S, "inputs_by", lambda *_a: {})
    monkeypatch.setattr(proof_cycle.vm_tier, "admit", spy)
    ok, _text = proof_cycle.ladder_admit(tmp_path, tmp_path, frozenset({"renet"}))
    assert ok is False
    assert seen == [True, True]


def test_the_docstring_names_every_product_only_caller() -> None:
    """Review 7843ae2e.1: the module docstring names the recorder and the proof cycle's ladder judge."""
    assert "proof_cycle.ladder_admit" in (LP.__doc__ or "")


def test_a_shared_run_still_judges_the_ladder_per_box(bed: Bed) -> None:
    first = bed.record(
        bed.request("renet-live", target="hostinger"), world=_shared_world(bed), write=True
    )
    assert first.row is not None
    world = _shared_world(bed)
    world.admit = _refuses
    out = bed.record(
        bed.request("renet-live", target="hostinger", ran_by=first.row["id"]), world=world
    )
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_LADDER)


def test_a_shared_run_refuses_another_machine_or_an_unknown_row(bed: Bed) -> None:
    first = bed.record(
        bed.request("renet-live", target="hostinger"), world=_shared_world(bed), write=True
    )
    assert first.row is not None
    # The box that narrows the same check to one machine alias: another key.
    other = bed.record(
        bed.request(
            "renet-live",
            target="hostinger",
            box=bed.sigs["renet on one alias"],
            machine="hostinger",
            ran_by=first.row["id"],
        ),
        world=_shared_world(bed),
    )
    assert (other.status, other.code) == (R.NOT_VERIFIED, LP.CODE_RAN_BY), other.message
    assert "args" in other.message
    missing = bed.record(
        bed.request("renet-live", target="hostinger", ran_by="lp-nowhere"),
        world=_shared_world(bed),
    )
    assert (missing.status, missing.code) == (R.NOT_VERIFIED, LP.CODE_RAN_BY)


# ------------------------------------------------------------------ refusals that run nothing


def test_a_dirty_tree_refuses_before_any_step(bed: Bed) -> None:
    assert bed.record(bed.request("cli-bench")).status == R.VERIFIED
    bed.fake.calls.clear()
    _write(bed.root, "packages/cli/src/index.ts", "export {};\n")
    out = bed.record(bed.request("cli-bench"), write=True)
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.DIRTY_TREE)
    assert out.exit_code == 1
    assert bed.fake.calls == []
    assert bed.ledger() == [], "a refused run writes nothing"
    assert out.log_path is not None
    assert out.log_path.is_file(), "a refused run keeps its log"


def test_a_renet_run_with_no_admitting_vm_receipt_refuses_the_ladder(bed: Bed) -> None:
    assert bed.record(bed.request("renet-live", target="hostinger")).status == R.VERIFIED
    bed.fake.calls.clear()
    out = bed.record(bed.request("renet-live", target="hostinger"), admit=_refuses, write=True)
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_LADDER)
    assert "no-receipt" in out.message
    assert bed.fake.calls == [], "no branch build reaches hostinger before the VMs pass it"
    assert bed.ledger() == []


def test_the_real_ladder_with_no_vm_receipt_refuses(bed: Bed) -> None:
    out = bed.record(bed.request("renet-live", target="hostinger"), admit=vm_tier.admit)
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_LADDER)


def test_a_modified_renet_build_refuses_modified_build(bed: Bed) -> None:
    assert bed.record(bed.request("renet-live", target="hostinger")).status == R.VERIFIED
    bed.fake.calls.clear()
    bed.fake.build = bed.fake.build.replace("vcs.modified=false", "vcs.modified=true")
    out = bed.record(bed.request("renet-live", target="hostinger"))
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.MODIFIED_BUILD)
    assert [bed.fake.key(c) for c in bed.fake.calls] == ["version"], "one rebuild, then the refusal"


@pytest.mark.parametrize(
    ("over", "needle"),
    [
        ({"check": "true"}, "not in tiers.live.checks"),
        ({"check": "account-smoke", "target": "hostinger"}, "not 'hostinger'"),
        ({"machine": "prod-1"}, "not in tiers.live.targets.hostinger.machines"),
        ({"region": "mars"}, "--region"),
        ({"plan": "agent/plans/_removed/PLAN-demo.md"}, "not a live plan"),
        ({"box": "ffffffff"}, "no box with signature"),
    ],
)
def test_a_request_outside_the_registry_or_the_plan_refuses_before_running(
    bed: Bed, over: dict[str, str], needle: str
) -> None:
    assert bed.record(bed.request("renet-live", target="hostinger")).status == R.VERIFIED
    bed.fake.calls.clear()
    req = dataclasses.replace(bed.request("renet-live", target="hostinger"), **over)
    with pytest.raises(LP.RequestError, match=needle):
        bed.record(req)
    assert bed.fake.calls == []


def test_a_box_whose_accept_line_names_another_check_refuses(bed: Bed) -> None:
    req = dataclasses.replace(bed.request("cli-bench"), box=bed.sigs["the account on bench"])
    with pytest.raises(LP.RequestError, match="accepts `live-proof bench account-smoke`"):
        bed.record(req)


def test_a_machine_narrowed_run_needs_the_box_that_accepts_it(bed: Bed) -> None:
    req = bed.request("renet-live", target="hostinger", machine="hostinger")
    with pytest.raises(LP.RequestError, match="machine=hostinger"):
        bed.record(req)
    narrowed = dataclasses.replace(req, box=bed.sigs["renet on one alias"])
    out = bed.record(narrowed)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["check"]["args"] == ["machine=hostinger"]


def test_a_ticked_box_refuses(bed: Bed) -> None:
    with pytest.raises(LP.RequestError, match="already ticked"):
        bed.record(dataclasses.replace(bed.request("cli-bench"), box=bed.sigs["ticked"]))


def test_a_target_the_plan_does_not_declare_refuses(bed: Bed) -> None:
    text = PLAN.replace("Live-Proof: bench, hostinger", "Live-Proof: hostinger")
    _write(bed.root, PLAN_REL, text)
    with pytest.raises(LP.RequestError, match="declares Live-Proof targets hostinger, not bench"):
        bed.record(bed.request("cli-bench"))


def test_a_check_covering_none_of_the_plan_surfaces_refuses(bed: Bed) -> None:
    text = PLAN.replace(
        "Owns: packages/cli/src/**, private/account/src/**, private/renet/cmd/**",
        "Owns: private/account/src/**",
    )
    _write(bed.root, PLAN_REL, text)
    with pytest.raises(LP.RequestError, match="none of them is both touched"):
        bed.record(bed.request("cli-bench"))


def test_no_session_refuses(bed: Bed) -> None:
    world = bed.lp_world()
    world.environ = {}
    with pytest.raises(LP.RequestError, match="--by"):
        bed.record(bed.request("cli-bench"), world=world)
    assert bed.record(bed.request("cli-bench", by="operator"), world=world).status == R.VERIFIED


# ------------------------------------------------------------------ refusals after a run


def test_a_failed_step_is_failed_and_writes_nothing(bed: Bed) -> None:
    bed.fake.answers["subscription"] = LP.Result(1, "", "not logged in\n")
    out = bed.record(bed.request("cli-bench"), write=True)
    assert (out.status, out.code) == (R.FAILED, LP.CODE_FAILED)
    assert out.exit_code == 1
    assert bed.ledger() == []
    assert out.log_path is not None
    assert "not logged in" in out.log_path.read_text(encoding="utf-8")


# The eu-bench login is the recorder's own step (operator order 2026-10-30), measured in .ci/cache/live-proof/lp-d70f12649b8f.log.
IP_REBIND = LP.Result(
    1,
    json.dumps(
        {
            "success": False,
            "errors": [
                {
                    "code": "GENERAL_ERROR",
                    "message": "The config token could not be renewed because this device's login is tied "
                    "to another network address. Your IP address changed, and this login only works from "
                    "the old one. To move it here, run any Rediacc CLI command in an interactive terminal "
                    "(for example `rdc auth status`) and enter the code from your authenticator app.",
                }
            ],
        }
    ),
    "",
)


def test_an_ip_rebind_failure_runs_login_bench_once_and_retries_the_step(bed: Bed) -> None:
    bed.fake.queued["status"] = [IP_REBIND]
    out = bed.record(bed.request("renet-live", target="hostinger"))
    assert out.status == R.VERIFIED, out.message
    assert [bed.fake.key(c) for c in bed.fake.calls] == ["status", "login", "status", "hash"]
    assert ("npm", "run", "--silent", "login:bench", "--", "--region", "eu") in bed.fake.calls
    assert out.row is not None
    assert len(out.row["check"]["argv"]) == 2, "the retry is one step in the row, not two"
    assert out.log_path is not None
    text = out.log_path.read_text(encoding="utf-8")
    assert "tied to another network address" in text
    assert "retry after login:bench" in text


def test_a_failing_login_bench_leaves_the_step_failed_and_names_the_remedy(bed: Bed) -> None:
    bed.fake.queued["status"] = [IP_REBIND]
    bed.fake.answers["login"] = LP.Result(1, "", "Logging eu-bench in failed (exit 1)\n")
    out = bed.record(bed.request("renet-live", target="hostinger"))
    assert (out.status, out.code) == (R.FAILED, LP.CODE_FAILED)
    assert "npm run login:bench" in out.message
    assert "never the operator" in out.message
    assert [bed.fake.key(c) for c in bed.fake.calls] == ["status", "login"]
    assert out.log_path is not None
    log_text = out.log_path.read_text(encoding="utf-8")
    assert "exited 1" in log_text
    assert "is not retried" in log_text
    assert "`npm run" in log_text, "the failure line names the remedy command"


def test_login_bench_runs_at_most_once_per_record(bed: Bed) -> None:
    bed.fake.queued["status"] = [IP_REBIND, IP_REBIND]
    out = bed.record(bed.request("renet-live", target="hostinger"))
    assert out.status == R.FAILED
    assert bed.fake.ran("login") == 1
    assert "npm run login:bench" in out.message


def test_an_unrelated_failure_does_not_run_login_bench(bed: Bed) -> None:
    """The control: a step that failed for another reason never triggers a login."""
    bed.fake.answers["subscription"] = LP.Result(1, "", "connection reset\n")
    out = bed.record(bed.request("cli-bench"))
    assert out.status == R.FAILED
    assert bed.fake.ran("login") == 0
    assert "login:bench" not in out.message


def test_a_not_logged_in_eu_bench_step_logs_in_and_retries(bed: Bed) -> None:
    bed.fake.queued["subscription"] = [
        LP.Result(1, "", "Not logged in. Humans should run `rdc auth login`.\n")
    ]
    out = bed.record(bed.request("cli-bench"))
    assert out.status == R.VERIFIED, out.message
    assert [bed.fake.key(c) for c in bed.fake.calls] == ["subscription", "login", "subscription"]


def test_a_moved_bench_version_refuses_not_live(bed: Bed) -> None:
    bed.bench_json()
    assert bed.record(bed.request("account-smoke")).status == R.VERIFIED
    bed.fake.answers["wrangler"] = LP.Result(0, Fake.deployments(MOVED), "")
    out = bed.record(bed.request("account-smoke"), write=True)
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert MOVED in out.message
    assert bed.ledger() == []


def test_a_missing_or_foreign_bench_record_refuses_not_live(bed: Bed) -> None:
    out = bed.record(bed.request("account-smoke"))
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert "no bench deploy record" in out.message
    bed.bench_json(head="9" * 40)
    out = bed.record(bed.request("account-smoke"))
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert "not the head" in out.message
    bed.bench_json(dirty=True)
    assert "unclean tree" in bed.record(bed.request("account-smoke")).message
    assert bed.fake.ran("curl") == 0


def test_a_differing_remote_renet_hash_refuses_not_live(bed: Bed) -> None:
    bed.fake.answers["hash"] = LP.Result(0, "0" * 64 + "\n", "")
    out = bed.record(bed.request("renet-live", target="hostinger"), write=True)
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert "remote renet hash" in out.message
    assert bed.ledger() == []


@pytest.mark.parametrize(
    "answer",
    [
        '{"stale_binary":[{"pid":1}]}',
        '{"stale_binary":null}',
        "{}",
        "not json",
    ],
)
def test_a_stale_binary_answer_that_is_not_empty_refuses(bed: Bed, answer: str) -> None:
    bed.fake.answers["status"] = LP.Result(0, answer, "")
    out = bed.record(bed.request("renet-live", target="hostinger"))
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert "stale_binary" in out.message
    assert bed.fake.ran("hash") == 0


def test_a_stale_entry_with_no_identifier_is_named_by_its_json_not_none() -> None:
    """Review dae87b66.3: an entry with none of unit, exe or pid used to read as the unit `None`."""
    text = LP._stale_text([{"detail": "x"}])
    assert "None" not in text, text
    assert '"detail": "x"' in text, text
    # Control: an entry that carries a unit is still named by it.
    assert "renet-a.service" in LP._stale_text([{"unit": "renet-a.service"}])


# The CLI's real envelope nests the answer under `data` (.ci/cache/live-proof/lp-4e32f5e0d079.log); reading the top level alone reported "stale_binary is null" for every hostinger run.
def _envelope(data: dict[str, Any]) -> str:
    return json.dumps({"success": True, "command": "machine status", "data": data}, indent=2)


def test_an_enveloped_empty_stale_binary_passes(bed: Bed) -> None:
    bed.fake.answers["status"] = LP.Result(
        0, _envelope({"machine": "hostinger", "stale_binary": []}), ""
    )
    out = bed.record(bed.request("renet-live", target="hostinger"))
    assert out.status == R.VERIFIED, out.message


def test_an_enveloped_stale_binary_list_names_its_count_and_units(bed: Bed) -> None:
    stale = [
        {
            "pid": 589867,
            "unit": "rediacc-docker-10176.service",
            "exe": "/usr/lib/rediacc/renet/current/renet (deleted)",
        },
        {
            "pid": 589901,
            "unit": "rediacc-docker-10240.service",
            "exe": "/usr/lib/rediacc/renet/current/renet (deleted)",
        },
    ]
    bed.fake.answers["status"] = LP.Result(
        0, _envelope({"machine": "hostinger", "stale_binary": stale}), ""
    )
    out = bed.record(bed.request("renet-live", target="hostinger"))
    # Only per-repo docker daemons run the replaced renet: held, since their cure interrupts every repo (2026-12-09 cycle: 24 of them after a renet update).
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_HELD)
    assert (
        "docker daemons run the replaced renet; restart-services --include-docker needed"
        in out.message
    )
    assert "rdc machine restart-services hostinger --include-docker" in out.message
    assert bed.ledger() == []
    assert "2 process(es)" in out.message
    assert "rediacc-docker-10176.service" in out.message
    assert "rediacc-docker-10240.service" in out.message
    assert "null" not in out.message
    assert bed.fake.ran("hash") == 0


def test_an_envelope_without_the_key_is_still_refused(bed: Bed) -> None:
    bed.fake.answers["status"] = LP.Result(0, _envelope({"machine": "hostinger"}), "")
    out = bed.record(bed.request("renet-live", target="hostinger"))
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert "stale_binary is null" in out.message


def _proxy_plan(bed: Bed) -> None:
    text = PLAN.replace("private/renet/cmd/**", "private/renet/cmd/**, workers/proxy/src/**")
    _write(bed.root, PLAN_REL, text)
    _commit(bed.root, "proxy owns")


def test_an_unrecorded_deploy_is_never_verified(bed: Bed) -> None:
    """`unrecorded` stays for any check with no record (none in the registry today); the proxy-ready check with its deploy kind swapped back is the fixture, with a valid proxy record present so only the kind can refuse it."""
    _proxy_plan(bed)
    bed.proxy_json()
    checks = LT.registry()
    assert bed.record(bed.request("proxy-ready"), checks=checks).status == R.VERIFIED, (
        "the control: the recorded kind verifies the same run"
    )
    checks["proxy-ready"] = dataclasses.replace(checks["proxy-ready"], deploy=LT.UNRECORDED)
    out = bed.record(bed.request("proxy-ready"), write=True, checks=checks)
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert "no deploy record" in out.message
    assert bed.ledger() == []


def test_proxy_ready_is_recorded_by_the_bench_proxy_deploy() -> None:
    assert LT.registry()["proxy-ready"].deploy == LT.BENCH_PROXY_CACHE
    assert LT.registry()["www-smoke"].deploy == LT.BENCH_WWW_CACHE


def test_a_proxy_run_reads_the_proxy_record_and_confirms_it_through_wrangler(bed: Bed) -> None:
    _proxy_plan(bed)
    bed.proxy_json()
    out = bed.record(bed.request("proxy-ready"), write=True)
    assert out.status == R.VERIFIED, out.message
    assert out.written
    assert out.row is not None
    deploy = out.row["deploy"]
    assert deploy["source"] == LT.BENCH_PROXY_CACHE
    assert deploy["surface"] == "proxy"
    assert deploy["worker"] == deploy_proxy.BENCH_WORKER
    assert deploy["version_id"] == UUID
    assert deploy["deployed_head"] == out.row["head"]
    assert deploy["confirmed_live"] is True
    assert [bed.fake.key(c) for c in bed.fake.calls] == ["deploy_proxy", "wrangler"]
    wrangler = bed.fake.calls[-1]
    assert proxy_configs.BENCH_CONFIG in wrangler
    assert bed.fake.cwds[-1] == bed.root.joinpath(*deploy_proxy.WORKER_SUBDIR), (
        "the read names proxy-bench through workers/proxy, not account-bench through workers/account"
    )
    code, lines = LP.verify(bed.root, PLAN_REL)
    assert code == 0, lines


def test_a_www_run_reads_the_www_record_and_confirms_it_through_wrangler(bed: Bed) -> None:
    """RED before the bench-www-cache kind: www-smoke was `unrecorded`, so no run of it could be VERIFIED."""
    text = PLAN.replace("private/renet/cmd/**", "private/renet/cmd/**, workers/www/**")
    _write(bed.root, PLAN_REL, text)
    _commit(bed.root, "www owns")
    bed.www_json()
    out = bed.record(bed.request("www-smoke"), write=True)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    deploy = out.row["deploy"]
    assert deploy["source"] == LT.BENCH_WWW_CACHE
    assert deploy["surface"] == "www"
    assert deploy["worker"] == "www-bench"
    assert deploy["version_id"] == UUID
    assert deploy["confirmed_live"] is True
    assert bed.fake.cwds[-1] == bed.root.joinpath(*deploy_www.WORKER_SUBDIR)
    assert deploy_www.BENCH_CONFIG in bed.fake.calls[-1]
    curl = next(c for c in bed.fake.calls if c[0] == "curl")
    assert curl[-1] == f"https://{WWW_BENCH_HOST}/"
    bed.www_json(version_id="not-a-uuid")
    refused = bed.record(bed.request("www-smoke"))
    assert refused.status != R.VERIFIED


def test_a_moved_bench_proxy_version_refuses_not_live(bed: Bed) -> None:
    _proxy_plan(bed)
    bed.proxy_json()
    assert bed.record(bed.request("proxy-ready")).status == R.VERIFIED
    bed.fake.answers["wrangler"] = LP.Result(0, Fake.deployments(MOVED), "")
    out = bed.record(bed.request("proxy-ready"), write=True)
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert f"bench proxy serves version {MOVED}, not the recorded {UUID}" in out.message
    assert bed.ledger() == []


def test_an_unreadable_proxy_listing_refuses_not_live(bed: Bed) -> None:
    _proxy_plan(bed)
    bed.proxy_json()
    bed.fake.answers["wrangler"] = LP.Result(1, "", "rate limited\n")
    out = bed.record(bed.request("proxy-ready"))
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert "<unknown>" in out.message, "an unknown live version is a refusal, never a pass"


def test_a_missing_foreign_or_unclean_proxy_record_refuses_not_live(bed: Bed) -> None:
    _proxy_plan(bed)
    bed.bench_json()
    out = bed.record(bed.request("proxy-ready"))
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert "no bench proxy deploy record" in out.message, "the account record never stands in"
    bed.proxy_json(head="9" * 40)
    out = bed.record(bed.request("proxy-ready"))
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert "bench proxy serves a deploy cut from 999999999999, not the head" in out.message
    bed.proxy_json(dirty=True)
    assert "unclean tree" in bed.record(bed.request("proxy-ready")).message
    bed.proxy_json(dirty=None)
    assert "unclean tree" in bed.record(bed.request("proxy-ready")).message
    assert bed.fake.ran("deploy_proxy") == 0, "a refused record runs no step"


def test_a_proxy_check_reexecutes_under_the_proxy_bench_profile() -> None:
    checks = LT.registry()
    assert LP._profile_for(checks["proxy-ready"], {}) == deploy_proxy.BENCH_PROFILE
    assert LP._profile_for(checks["account-smoke"], {}) == deploy_bench.PROFILE
    assert LP._profile_for(checks["cli-bench"], {}) is None
    bound = {"REDIACC_BWS_PROFILES": deploy_proxy.BENCH_PROFILE}
    assert LP._profile_for(checks["proxy-ready"], bound) is None
    assert LP._profile_for(checks["proxy-ready"], {"CLOUDFLARE_API_TOKEN": "t"}) is None


def test_a_planted_secret_in_the_tail_refuses(bed: Bed) -> None:
    assert bed.record(bed.request("cli-bench")).status == R.VERIFIED
    bed.fake.answers["subscription"] = LP.Result(0, "token ghp_" + "A" * 36 + "\n", "")
    out = bed.record(bed.request("cli-bench"), write=True)
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_LEAK)
    assert "A" * 36 not in out.message, "the refusal names the shape, never the value"
    assert bed.ledger() == []


def test_a_secret_environment_value_is_masked_in_the_log(bed: Bed) -> None:
    bed.fake.answers["subscription"] = LP.Result(0, f"key {ENVIRON['CF_GLOBAL_API_KEY']}\n", "")
    out = bed.record(bed.request("cli-bench"))
    assert out.status == R.VERIFIED, out.message
    assert out.log_path is not None
    text = out.log_path.read_text(encoding="utf-8")
    assert ENVIRON["CF_GLOBAL_API_KEY"] not in text
    assert ENVIRON["CF_GLOBAL_API_KEY"] not in json.dumps(out.row)


def test_a_secret_value_the_scrub_missed_is_refused_by_refuse_secret_values(
    bed: Bed, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("BENCH_ROOT_PASSWORD", "hunter2-hunter2-hunter2")
    bed.fake.answers["subscription"] = LP.Result(0, "pw hunter2-hunter2-hunter2\n", "")
    out = bed.record(bed.request("cli-bench"), write=True)
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_LEAK)
    assert "BENCH_ROOT_PASSWORD" in out.message
    assert bed.ledger() == []


# ------------------------------------------------------------------ verify


def _append(bed: Bed, row: dict[str, Any]) -> None:
    path = LT.ledger_path(bed.root)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(row) + "\n")


def test_verify_refuses_a_row_whose_log_digest_mismatches(bed: Bed) -> None:
    out = bed.record(bed.request("cli-bench"), write=True)
    assert LP.verify(bed.root)[0] == 0
    assert out.log_path is not None
    out.log_path.write_text("an edited log\n", encoding="utf-8")
    code, lines = LP.verify(bed.root)
    assert code == 1
    assert any("does not match check.log_sha256" in ln for ln in lines), lines


def test_verify_refuses_a_hand_written_row_with_a_recomputed_id(bed: Bed) -> None:
    out = bed.record(bed.request("cli-bench"))
    assert out.row is not None
    forged = dict(out.row)
    forged["check"] = {**forged["check"], "argv": [["./rdc.sh", "--help"]]}
    forged.pop("id")
    forged["id"] = R.row_id(forged)
    _append(bed, forged)
    code, lines = LP.verify(bed.root)
    assert code == 1
    assert any("registry's argv" in ln for ln in lines), lines


def test_verify_refuses_an_unparsable_line_and_an_empty_plan(bed: Bed) -> None:
    assert LP.verify(bed.root) == (0, ["0 row(s) judged, 0 invalid"])
    code, lines = LP.verify(bed.root, PLAN_REL)
    assert code == 1
    assert lines[-1] == f"no receipt row for {PLAN_REL}"
    path = LT.ledger_path(bed.root)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("{torn\n", encoding="utf-8")
    assert LP.verify(bed.root)[0] == 1


def test_the_command_line_takes_no_retro_flag() -> None:
    with pytest.raises(SystemExit):
        LP._parser().parse_args(["record", "--retro"])
    assert "--retro" not in LP._parser().format_help()


# ------------------------------------------------------------------ the ladder of a renet-hash deploy on a CLI-only plan


CLI_ONLY_OWNS = "Owns: packages/cli/src/services/machine/**"


def _cli_only_plan(bed: Bed) -> None:
    """Narrow the fixture plan's Owns to a CLI path with no VM phase, the shape of PLAN-ssh-key-source-ranges."""
    text = PLAN.replace(
        "Owns: packages/cli/src/**, private/account/src/**, private/renet/cmd/**", CLI_ONLY_OWNS
    )
    assert text != PLAN
    _write(bed.root, PLAN_REL, text)
    _commit(bed.root, "cli-only plan")


class _Recorder:
    """An admit that records the phases it was asked for, then answers like `_admits`."""

    def __init__(self) -> None:
        self.phases: list[frozenset[str]] = []
        self.inputs_by: list[object] = []

    def __call__(
        self, root: object, tree: str, inputs: object, phases: Iterable[str], **kw: object
    ) -> R.Verdict:
        self.phases.append(frozenset(phases))
        self.inputs_by.append(kw.get("inputs_by"))
        return _admits(root, tree, inputs, phases)


def test_a_renet_hash_run_on_a_cli_only_plan_records_the_renet_phase_vm_run(bed: Bed) -> None:
    _cli_only_plan(bed)
    admit = _Recorder()
    out = bed.record(bed.request("renet-live", target="hostinger"), admit=admit, write=True)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["surfaces"] == ["cli"], "the control: the plan touches the CLI alone"
    assert S.phases_for(out.row["surfaces"]) == frozenset(), "the CLI surface has no VM phase"
    assert admit.phases == [frozenset({"renet"})], "the renet-hash deploy asks for the renet phase"
    assert out.row["ladder"] == {"vm": "vmc-fixture-1", "vm_row": "lp-vm-fixture"}
    code, lines = LP.verify(bed.root, PLAN_REL)
    assert code == 0, lines


def test_a_renet_hash_run_on_a_cli_only_plan_with_no_vm_receipt_refuses_the_ladder(
    bed: Bed,
) -> None:
    _cli_only_plan(bed)
    out = bed.record(bed.request("renet-live", target="hostinger"), admit=_refuses, write=True)
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_LADDER)
    assert "renet phase" in out.message
    assert "npm run vm:check" in out.message
    assert bed.fake.calls == [], "no branch renet reaches hostinger before the VMs pass it"
    assert bed.ledger() == []


def test_a_cli_check_on_a_cli_only_plan_asks_no_vm_run(bed: Bed) -> None:
    _cli_only_plan(bed)
    admit = _Recorder()
    out = bed.record(bed.request("cli-bench"), admit=admit)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert admit.phases == [], "a tree deploy provisions nothing, so no VM run is asked for"
    assert out.row["ladder"] == {"vm": None}


# ------------------------------------------------------------------ the `_done/` door (operator ruling #827dc647)


DONE_REL = "agent/plans/_done/PLAN-demo.md"
DONE_PLAN = PLAN.replace("Status: approved", "Status: done")
STUB = "# PLAN: demo\n\nStatus: moved\nMoved-To: agent/plans/PLAN-demo.md\n"


class _Owed:
    """A fake `World.owed`: answers `owed` (or raises it) and records every plan it was asked about."""

    def __init__(self, owed: Iterable[str] | Exception) -> None:
        self.owed = owed
        self.asked: list[str] = []

    def __call__(self, _root: pathlib.Path, rel: str) -> frozenset[str]:
        self.asked.append(rel)
        if isinstance(self.owed, Exception):
            raise self.owed
        return frozenset(self.owed)


def _to_done(bed: Bed, text: str = DONE_PLAN, keep_live: bool = False) -> None:
    """Move the plan to `_done/` with a done Status, its boxes still open: the state after an LP box is moved back byte-identical."""
    if not keep_live:
        (bed.root / PLAN_REL).unlink()
    _write(bed.root, DONE_REL, text)
    _commit(bed.root, "finish the plan")


def _door(
    bed: Bed, owed: Iterable[str] | Exception, **over: Any
) -> tuple[LP.World, _Owed, LP.Request]:
    ask = _Owed(owed)
    world = bed.lp_world()
    world.owed = ask
    req = dataclasses.replace(bed.request("renet-live", target="hostinger"), plan=DONE_REL)
    return world, ask, dataclasses.replace(req, **over)


def test_an_owed_done_plan_records_in_place(bed: Bed) -> None:
    _to_done(bed)
    world, ask, req = _door(bed, {"hostinger"})
    out = bed.record(req, world=world, write=True)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["plan"] == DONE_REL, "the plan never moves, and the row names where it is"
    assert ask.asked == [DONE_REL]
    assert [r["plan"] for r in bed.ledger()] == [DONE_REL]
    code, lines = LP.verify(bed.root, PLAN_REL)
    assert code == 0, f"verify --plan matches by identity: {lines}"


@pytest.mark.parametrize("owed", [set(), {"bench"}], ids=["nothing-owed", "another-target"])
def test_a_done_plan_lp6_does_not_owe_this_target_refuses(bed: Bed, owed: set[str]) -> None:
    _to_done(bed)
    world, ask, req = _door(bed, owed)
    with pytest.raises(LP.RequestError, match="no LP6 finding on this branch owes it a hostinger"):
        bed.record(req, world=world)
    assert ask.asked == [DONE_REL]
    assert bed.fake.calls == []


def test_a_removed_plan_is_never_admitted(bed: Bed) -> None:
    rel = "agent/plans/_removed/PLAN-demo.md"
    _write(bed.root, rel, DONE_PLAN)
    _commit(bed.root, "removed copy")
    world, ask, req = _door(bed, {"hostinger"}, plan=rel)
    with pytest.raises(LP.RequestError, match="is not a live plan under agent/plans/"):
        bed.record(req, world=world)
    assert ask.asked == [], "the door is not even asked"
    assert bed.fake.calls == []


def test_a_done_stub_is_refused(bed: Bed) -> None:
    _to_done(bed, text=STUB, keep_live=True)
    world, ask, req = _door(bed, {"hostinger"})
    with pytest.raises(LP.RequestError, match="is a stub"):
        bed.record(req, world=world)
    assert ask.asked == []
    assert bed.fake.calls == []


def test_a_ticked_box_in_a_done_plan_refuses(bed: Bed) -> None:
    _to_done(bed)
    world, _ask, _req = _door(bed, {"bench"})
    req = dataclasses.replace(bed.request("cli-bench"), plan=DONE_REL, box=bed.sigs["ticked"])
    with pytest.raises(LP.RequestError, match="already ticked"):
        bed.record(req, world=world)
    assert bed.fake.calls == []


RENET_BOX = (
    "- [ ] LP-hostinger [live] renet on hostinger\n  - Accept: live-proof hostinger renet-live\n"
)
HOME_REL = "agent/plans/PLAN-home.md"
TWIN_REL = "agent/plans/PLAN-twin.md"


def _home(name: str) -> str:
    return (
        f"# PLAN: {name}\n\nStatus: approved\nOwns: private/renet/cmd/**\n\n## Tasks\n\n{RENET_BOX}"
    )


def _moved_out_then_back(bed: Bed) -> None:
    """HEAD: the `_done/` plan carries a move note where its renet box was, and PLAN-home holds the box. The working tree: the box is back in the `_done/` plan, byte-identical, and the note is gone, the state the recorder sees before the restore commit."""
    (bed.root / PLAN_REL).unlink()
    _write(
        bed.root,
        DONE_REL,
        DONE_PLAN.replace(RENET_BOX, f"(moved 2026-11-08 to {HOME_REL}) LP-hostinger\n"),
    )
    _write(bed.root, HOME_REL, _home("home"))
    _commit(bed.root, "finish the plan, its renet box moved to PLAN-home")
    _write(bed.root, DONE_REL, DONE_PLAN)


def test_a_box_still_open_in_the_plan_it_was_moved_to_refuses(bed: Bed) -> None:
    _moved_out_then_back(bed)
    world, ask, req = _door(bed, {"hostinger"})
    with pytest.raises(LP.RequestError, match=f"still open in {HOME_REL}; move it, do not copy it"):
        bed.record(req, world=world)
    assert ask.asked == [DONE_REL]
    assert bed.fake.calls == []


def test_a_box_moved_back_out_of_its_interim_home_records(bed: Bed) -> None:
    """CONTROL: the same restore with the box removed from PLAN-home is admitted."""
    _moved_out_then_back(bed)
    _write(bed.root, HOME_REL, _home("home").replace(RENET_BOX, ""))
    world, _ask, req = _door(bed, {"hostinger"})
    out = bed.record(req, world=world)
    assert out.status == R.VERIFIED, out.message


def test_a_templated_twin_box_in_an_unrelated_plan_does_not_refuse(bed: Bed) -> None:
    """CONTROL: box signatures repeat across plans whose LP text is templated (eleven live plans shared one on 2026-11-10). A twin the move note does not name is another plan's own box, not a copy."""
    _to_done(bed)
    _write(bed.root, TWIN_REL, _home("twin"))
    _commit(bed.root, "an unrelated plan with the same templated box")
    world, _ask, req = _door(bed, {"hostinger"})
    out = bed.record(req, world=world)
    assert out.status == R.VERIFIED, out.message


def test_an_owed_lookup_that_fails_refuses_and_runs_nothing(bed: Bed) -> None:
    _to_done(bed)
    world, ask, req = _door(bed, LP.RequestError("cannot ask LP6: exited 77"))
    with pytest.raises(LP.RequestError, match="exited 77"):
        bed.record(req, world=world)
    assert ask.asked == [DONE_REL]
    assert bed.fake.calls == []


def test_a_live_folder_plan_with_a_done_status_is_still_refused(bed: Bed) -> None:
    _write(bed.root, PLAN_REL, DONE_PLAN)
    _commit(bed.root, "done in place")
    world, ask, req = _door(bed, {"hostinger"}, plan=PLAN_REL)
    with pytest.raises(LP.RequestError, match="is finished"):
        bed.record(req, world=world)
    assert ask.asked == [], "the door is for _done/ plans alone"
    assert bed.fake.calls == []


@pytest.mark.parametrize(
    ("rc", "stdout", "want"),
    [
        (0, f"96 control(s) passed\nowed {DONE_REL} hostinger\n", frozenset({"hostinger"})),
        (1, "96 control(s) passed\n", frozenset()),
        (77, "", None),
        (0, "96 control(s) passed\n", None),
        (2, "owed x hostinger\n", None),
    ],
    ids=["owed", "nothing", "cannot-run", "rc0-no-line", "control-failed"],
)
def test_lp6_owed_reads_the_gate_and_fails_closed(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: pathlib.Path,
    rc: int,
    stdout: str,
    want: frozenset[str] | None,
) -> None:
    seen: list[list[str]] = []

    def fake(argv: Sequence[str], _cwd: pathlib.Path, _timeout: int, _env: Any = None) -> LP.Result:
        seen.append(list(argv))
        return LP.Result(rc, stdout, "CANNOT RUN: no merge-base\n" if rc == 77 else "")

    monkeypatch.setattr(LP, "run_subprocess", fake)
    if want is None:
        with pytest.raises(LP.RequestError, match=f"exited {rc}"):
            LP._lp6_owed(tmp_path, DONE_REL)
    else:
        assert LP._lp6_owed(tmp_path, DONE_REL) == want
    assert seen[0][-2:] == ["--owed", DONE_REL]


# ------------------------------------------------------------------ the VM waiver (`--vm-waived ASKED:<minute>Z`, operator ruling 2026-11-10)

ASKED = "ASKED:2026-11-10T13:38Z"


class _Asked:
    """An ASKED proof that records each (token, transcript) it is asked about and answers `ok`."""

    def __init__(self, ok: bool = True) -> None:
        self.ok = ok
        self.calls: list[tuple[str, str | None]] = []

    def __call__(self, token: str, transcript: str | None) -> bool:
        self.calls.append((token, transcript))
        return self.ok


def _waiver_world(bed: Bed, asked: _Asked, admit: Callable[..., R.Verdict] = _refuses) -> LP.World:
    return dataclasses.replace(bed.lp_world(admit), asked=asked, transcript="/t/lead.jsonl")


@pytest.mark.parametrize(
    "token",
    [
        "today",
        "ASKED:today",
        "ASKED:2026-11-10",
        "ASKED:2026-11-10T13:38",
        "x ASKED:2026-11-10T13:38Z",
        "ASKED:2026-11-10T13:38Z\n",
    ],
)
def test_a_malformed_waiver_refuses_before_anything_runs(bed: Bed, token: str) -> None:
    asked = _Asked()
    req = bed.request("renet-live", target="hostinger", vm_waived=token)
    with pytest.raises(LP.RequestError, match=r"--vm-waived .* is not ASKED:<YYYY-MM-DDTHH:MM>Z"):
        bed.record(req, world=_waiver_world(bed, asked), write=True)
    assert bed.fake.calls == []
    assert asked.calls == [], "a malformed token never reaches the transcript"
    assert bed.ledger() == []


def test_a_waiver_no_operator_answer_proves_refuses_before_anything_runs(bed: Bed) -> None:
    asked = _Asked(ok=False)
    req = bed.request("renet-live", target="hostinger", vm_waived=ASKED)
    with pytest.raises(LP.RequestError, match="matches no AskUserQuestion answer"):
        bed.record(req, world=_waiver_world(bed, asked), write=True)
    assert asked.calls == [(ASKED, "/t/lead.jsonl")]
    assert bed.fake.calls == []
    assert bed.ledger() == []


def test_a_waiver_with_no_transcript_names_where_the_transcript_comes_from(bed: Bed) -> None:
    world = dataclasses.replace(bed.lp_world(_refuses), asked=_Asked(ok=False), transcript=None)
    req = bed.request("renet-live", target="hostinger", vm_waived=ASKED)
    with pytest.raises(LP.RequestError, match=r"--transcript .*REDIACC_TRANSCRIPT_PATH"):
        bed.record(req, world=world)


def test_a_proven_waiver_lets_a_ladder_failing_run_record_a_waived_row(bed: Bed) -> None:
    # Control: the same run without the waiver is the ladder refusal.
    plain = bed.record(bed.request("renet-live", target="hostinger"), admit=_refuses, write=True)
    assert (plain.status, plain.code) == (R.NOT_VERIFIED, LP.CODE_LADDER)
    bed.fake.calls.clear()
    req = bed.request("renet-live", target="hostinger", vm_waived=ASKED)
    out = bed.record(req, world=_waiver_world(bed, _Asked()), write=True)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["ladder"] == {
        "vm": None,
        "waived": ASKED,
        "head_tree": out.row["tree"],
        "vm_row": "lp-vm-fixture",
    }
    assert "waived" in out.message
    assert out.row["tree"][:12] in out.message
    assert [bed.fake.key(c) for c in bed.fake.calls] == ["status", "hash"], "the steps ran"
    assert bed.ledger() == [out.row]
    assert out.log_path is not None
    assert f"ladder waived {ASKED}" in out.log_path.read_text(encoding="utf-8")
    code, lines = LP.verify(bed.root, PLAN_REL)
    assert code == 0, lines
    assert f"vm=waived:{ASKED}" in lines[0]


def test_a_waiver_on_a_run_the_ladder_admits_records_the_vm_run(bed: Bed) -> None:
    req = bed.request("renet-live", target="hostinger", vm_waived=ASKED)
    out = bed.record(req, world=_waiver_world(bed, _Asked(), admit=_admits))
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["ladder"] == {"vm": "vmc-fixture-1", "vm_row": "lp-vm-fixture"}, (
        "an admitted ladder needs no waiver"
    )


def _set(key: str, value: Any) -> Callable[[dict[str, Any]], None]:
    return lambda ladder: ladder.update({key: value})


@pytest.mark.parametrize(
    ("edit", "needle"),
    [
        (_set("waived", "ASKED:today"), "ladder.waived"),
        (_set("head_tree", "0" * 40), "ladder.head_tree"),
        (_set("vm", "vmc-1"), "both"),
        (lambda ladder: ladder.pop("waived"), "needs ladder.vm"),
    ],
    ids=["malformed", "other-tree", "vm-and-waived", "no-waiver"],
)
def test_validate_row_refuses_a_tampered_waived_ladder(
    bed: Bed, edit: Callable[[dict[str, Any]], Any], needle: str
) -> None:
    req = bed.request("renet-live", target="hostinger", vm_waived=ASKED)
    out = bed.record(req, world=_waiver_world(bed, _Asked()))
    assert out.row is not None
    checks = LT.registry()
    assert LT.validate_row(out.row, checks=checks) == [], "control: the waived row is valid"
    row = json.loads(json.dumps(out.row))
    edit(row["ladder"])
    row["id"] = R.row_id(row)
    problems = LT.validate_row(row, checks=checks)
    assert any(needle in p for p in problems), problems


def test_a_waiver_on_a_row_with_no_vm_phase_is_refused_by_validate_row(bed: Bed) -> None:
    out = bed.record(bed.request("cli-bench"))
    assert out.row is not None
    row = json.loads(json.dumps(out.row))
    row["ladder"] = {"vm": None, "waived": ASKED, "head_tree": row["tree"]}
    row["id"] = R.row_id(row)
    problems = LT.validate_row(row, checks=LT.registry())
    assert any("no VM phase to waive" in p for p in problems), problems


def test_the_command_line_takes_vm_waived_and_transcript() -> None:
    args = LP._parser().parse_args(
        [
            "record",
            "--plan",
            "p",
            "--box",
            "b",
            "--target",
            "bench",
            "--check",
            "cli-bench",
            "--vm-waived",
            ASKED,
            "--transcript",
            "/t/x.jsonl",
        ]
    )
    assert (args.vm_waived, args.transcript) == (ASKED, "/t/x.jsonl")


# ------------------------------------------------------------------ the enterprise tooling (worklist #f16700aa)

ENTERPRISE_OWNS = "Owns: .ci/rediacc_ci/enterprise/**, .ci/rediacc_ci/deploy/deploy_signer.py"
ENTERPRISE_BOXES = """
- [ ] LP-bench [live] the enterprise proofs on bench
  - Accept: live-proof bench enterprise-proof
- [ ] LP-bench [live] the account smoke on an enterprise plan
  - Accept: live-proof bench account-smoke
"""


ENTERPRISE_GLOBS = [".ci/rediacc_ci/enterprise/**"]
SIGNER_GLOBS = [".ci/rediacc_ci/deploy/deploy_signer.py", ".ci/rediacc_ci/enterprise/proof.py"]
ENTERPRISE_PATHS = [".ci/rediacc_ci/enterprise/proof.py", ".ci/rediacc_ci/deploy/deploy_signer.py"]


def _old_raw() -> dict[str, Any]:
    """The committed map as it stood before #f16700aa: no `enterprise` surface, runner or check."""
    raw = json.loads(S.MAP_PATH.read_text(encoding="utf-8"))
    del raw["surfaces"]["enterprise"]
    del raw["tiers"]["live"]["local_runners"]["enterprise-bench"]
    del raw["tiers"]["live"]["checks"]["enterprise-proof"]
    return raw


@pytest.mark.parametrize("owns", [ENTERPRISE_GLOBS, SIGNER_GLOBS])
def test_enterprise_owns_resolve_to_the_enterprise_check_and_not_to_account_smoke(
    owns: list[str],
) -> None:
    touched = S.owns_surfaces(owns)
    assert set(touched) == {"enterprise"}, touched
    checks = LT.registry()
    assert LT.row_surfaces(touched, checks["enterprise-proof"], "bench") == ["enterprise"]
    assert LT.row_surfaces(touched, checks["account-smoke"], "bench") == []


def test_every_enterprise_proof_step_binds_the_enterprise_bao_path() -> None:
    """The lab's store_api_key refuses without ENTERPRISE_PROOF_BAO_PATH, and the recorder's environment never carries it (proof cycles of 2026-12-07 failed the signer step on the Bitwarden twin of the name), so each step binds the OpenBao path itself."""
    steps = LT.registry()["enterprise-proof"].steps
    assert [s.id for s in steps] == ["signer", "region-loss"]
    for step in steps:
        argv = list(step.argv)
        tail = argv[argv.index("--") + 1 :]
        assert tail[0] == "env", argv
        assert tail[1] == "ENTERPRISE_PROOF_BAO_PATH=enterprise", argv


def test_the_old_map_reads_the_enterprise_owns_as_touching_no_surface(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    old = S.parse_map(_old_raw())
    monkeypatch.setattr(S, "MAP", old)
    assert S.owns_surfaces(ENTERPRISE_GLOBS) == {}
    assert S.owns_surfaces(SIGNER_GLOBS) == {}
    assert "enterprise-proof" not in LT.parse_checks(old.live)


def test_a_change_to_the_enterprise_tooling_reaches_its_surface_and_no_vm_phase() -> None:
    changed = S.changed_from_paths(ENTERPRISE_PATHS)
    assert changed.surfaces == frozenset({"enterprise"})
    assert changed.sides == frozenset(), "the VM trigger paths are unmoved"
    assert changed.hits == ()
    assert S.phases_for(["enterprise"]) == frozenset()
    tests_only = S.changed_from_paths([".ci/rediacc_ci/tests/test_enterprise_proof.py"])
    assert tests_only.surfaces == frozenset(), "a test file of the tooling proves nothing live"


def test_the_enterprise_check_runs_both_proofs_on_bench_under_the_two_profiles() -> None:
    check = LT.registry()["enterprise-proof"]
    assert check.targets == ("bench",)
    assert check.surfaces == frozenset({"enterprise"})
    assert check.deploy == LT.TOOLING
    assert LT.DEPLOY_SURFACE[LT.TOOLING] == "enterprise"
    runs = LT.expand(check, "bench")
    assert [r.step.id for r in runs] == ["signer", "region-loss"]
    for run, verb in zip(runs, ("signer", "region-loss"), strict=True):
        split = run.argv.index("--")
        assert run.argv[:3] == ("python3", "-m", "rediacc_ci.core.bws_env")
        assert run.argv[split + 1 : split + 3] == ("env", run.argv[split + 2])
        assert run.argv[split + 2] == "ENTERPRISE_PROOF_BAO_PATH=enterprise"
        assert run.argv[split + 3 :] == (
            "python3",
            "-m",
            "rediacc_ci.enterprise.proof",
            verb,
            "--bench",
        )
        assert {"enterprise", "deploy-signer"} <= set(run.argv[:split])
    with pytest.raises(LT.RegistryError, match="not 'hostinger'"):
        LT.expand(check, "hostinger")
    surface = S.MAP.surfaces["enterprise"]
    assert (surface.live, surface.local) == (("bench",), ("enterprise-bench",))
    runner = S.MAP.local_runners["enterprise-bench"]
    assert any("enterprise.proof signer --bench" in line for line in runner.run)
    assert any("enterprise.proof region-loss --bench" in line for line in runner.run)


def test_a_tooling_version_is_the_head_and_nothing_else() -> None:
    rx = LT.VERSION_RES[LT.TOOLING]
    assert rx.match("tooling:" + "a" * 40)
    assert not rx.match("cli:" + "a" * 40), "a CLI tree version is not a tooling one"
    assert not rx.match("tooling:main")


def _enterprise_plan(bed: Bed) -> dict[str, str]:
    """Narrow the fixture plan's Owns to the Enterprise tooling, the shape of PLAN-signer-bench-stop-binding-reattach, and add one box per check; the new boxes' signatures by text."""
    text = (
        PLAN.replace(
            "Owns: packages/cli/src/**, private/account/src/**, private/renet/cmd/**",
            ENTERPRISE_OWNS,
        )
        + ENTERPRISE_BOXES
    )
    assert ENTERPRISE_OWNS in text
    _write(bed.root, PLAN_REL, text)
    _commit(bed.root, "enterprise plan")
    return {b.body.split("] ", 1)[1]: b.sig for b in LP.D.plan_boxes(text) if not b.done}


def test_an_enterprise_only_plan_records_the_enterprise_proof_from_the_head_tree(
    bed: Bed,
) -> None:
    sigs = _enterprise_plan(bed)
    admit = _Recorder()
    req = LP.Request(PLAN_REL, sigs["the enterprise proofs on bench"], "bench", "enterprise-proof")
    out = bed.record(req, admit=admit, write=True)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["surfaces"] == ["enterprise"]
    assert out.row["deploy"] == {
        "surface": "enterprise",
        "worker": None,
        "version_id": f"tooling:{out.row['head']}",
        "source": "tree",
        "deployed_head": out.row["head"],
        "confirmed_live": True,
    }
    assert admit.phases == [], "the enterprise surface has no VM phase, so no VM run is asked for"
    assert out.row["ladder"] == {"vm": None}
    ran = [c for c in bed.fake.calls if bed.fake.key(c) == "enterprise"]
    assert [c[c.index("--") + 6] for c in ran] == ["signer", "region-loss"]
    assert bed.fake.ran("wrangler") == 0, "a tooling deploy asks wrangler nothing"
    code, lines = LP.verify(bed.root, PLAN_REL)
    assert code == 0, lines


def test_a_broken_enterprise_proof_fails_and_stops_before_region_loss(bed: Bed) -> None:
    sigs = _enterprise_plan(bed)
    req = LP.Request(PLAN_REL, sigs["the enterprise proofs on bench"], "bench", "enterprise-proof")
    bed.fake.queued["enterprise"] = [LP.Result(1, "BROKEN a stopped signer is named\n", "")]
    out = bed.record(req, write=True)
    assert (out.status, out.code) == (R.FAILED, LP.CODE_FAILED)
    assert "step signer exited 1" in out.message
    assert bed.fake.ran("enterprise") == 1
    assert bed.ledger() == []


def test_account_smoke_still_covers_none_of_an_enterprise_only_plan(bed: Bed) -> None:
    sigs = _enterprise_plan(bed)
    bed.bench_json()
    req = LP.Request(
        PLAN_REL, sigs["the account smoke on an enterprise plan"], "bench", "account-smoke"
    )
    with pytest.raises(LP.RequestError, match=r"touches \['enterprise'\]; check account-smoke"):
        bed.record(req)
    assert bed.fake.calls == []


def test_the_old_map_refused_an_enterprise_only_plan_as_touching_no_surface(
    bed: Bed, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The control: before #f16700aa the map had no enterprise surface and the registry no enterprise-proof check, so the LP-bench box could not be recorded at all."""
    sigs = _enterprise_plan(bed)
    monkeypatch.setattr(S, "MAP", S.parse_map(_old_raw()))
    old = LT.parse_checks(S.MAP.live)
    assert "enterprise-proof" not in old
    req = LP.Request(PLAN_REL, sigs["the enterprise proofs on bench"], "bench", "enterprise-proof")
    with pytest.raises(LP.RequestError, match=r"not in tiers\.live\.checks"):
        bed.record(req, checks=old)
    smoke = LP.Request(
        PLAN_REL, sigs["the account smoke on an enterprise plan"], "bench", "account-smoke"
    )
    with pytest.raises(LP.RequestError, match="touches no surface; check account-smoke"):
        bed.record(smoke, checks=old)
    assert bed.fake.calls == []


# ------------------------------------------------------------------ one bench per region (PLAN-multi-region-bench W5)


def _bench_host(region: str) -> str:
    return LT.bench_object(region)["host"]


def _regional_record(bed: Bed, name: str, **over: Any) -> None:
    record = {
        "version_id": UUID,
        **R.identity(bed.root, deploy_bench.BENCH_SURFACES),
        "at": "2026-10-28T09:00:00Z",
    }
    record.update(over)
    _write(bed.root, f".ci/cache/live-deploys/{name}", json.dumps(record))


@pytest.mark.parametrize("region", ["us", "asia"])
def test_a_regional_account_run_reads_its_own_record_host_worker_and_config(
    bed: Bed, region: str
) -> None:
    _regional_record(bed, f"bench-{region}.json", worker=f"account-bench-{region}")
    out = bed.record(bed.request("account-smoke", region=region))
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["region"] == region
    assert out.row["deploy"]["worker"] == f"account-bench-{region}"
    curls = [c for c in bed.fake.calls if bed.fake.key(c) == "curl"]
    assert curls
    assert all(c[-1].startswith(f"https://{_bench_host(region)}/") for c in curls)
    wrangler = next(c for c in bed.fake.calls if bed.fake.key(c) == "wrangler")
    assert f"wrangler.bench-{region}.toml" in wrangler
    assert LT.validate_row(out.row, checks=LT.registry(), root=bed.root) == []


def test_a_regional_run_does_not_read_the_home_benches_record(bed: Bed) -> None:
    bed.bench_json()
    out = bed.record(bed.request("account-smoke", region="us"))
    assert out.status == R.NOT_VERIFIED
    assert "bench-us.json" in out.message


def test_a_regional_record_naming_another_regions_worker_is_refused(bed: Bed) -> None:
    _regional_record(bed, "bench-us.json", worker="account-bench")
    out = bed.record(bed.request("account-smoke", region="us"))
    assert out.status == R.NOT_VERIFIED
    assert "account-bench-us" in out.message


def test_control_the_home_bench_keeps_its_record_and_host(bed: Bed) -> None:
    bed.bench_json()
    for region in (None, "eu"):
        out = bed.record(bed.request("account-smoke", region=region))
        assert out.status == R.VERIFIED, out.message
    curls = [c for c in bed.fake.calls if bed.fake.key(c) == "curl"]
    assert all(c[-1].startswith(BENCH_ORIGIN) for c in curls)


def test_a_regional_proxy_cache_names_its_worker_record_and_config() -> None:
    cache = LP.cache_for(LT.BENCH_PROXY_CACHE, "asia")
    assert cache is not None
    assert cache.worker == "proxy-bench-asia"
    assert cache.record[-1] == "proxy-bench-asia.json"
    assert cache.config == "wrangler.bench-asia.toml"
    # The default region's cache and its explicit `--region eu` one name the same Worker, record and config.
    eu, default = LP.cache_for(LT.BENCH_PROXY_CACHE, "eu"), LP.CACHES[LT.BENCH_PROXY_CACHE]
    assert eu is not None
    assert (eu.worker, eu.record, eu.config) == (default.worker, default.record, default.config)
    assert LP.cache_for(LT.BENCH_PROXY_CACHE, None) == default
    assert LP.cache_for(LT.TREE, "us") is None


@pytest.mark.parametrize(
    ("missing", "check"), [("workerName", "account-smoke"), ("proxyWorkerName", "proxy-ready")]
)
def test_a_regional_bench_row_without_its_worker_name_is_a_request_error(
    bed: Bed, monkeypatch: pytest.MonkeyPatch, missing: str, check: str
) -> None:
    """Review 8eb5e2e1.1: the registry error of `cache_for` reaches the caller as a RequestError before anything runs, not as a RegistryError out of the run."""
    real = LT.bench_object

    def without(region: str) -> dict[str, Any]:
        return {k: v for k, v in real(region).items() if k != missing}

    monkeypatch.setattr(LT, "bench_object", without)
    with pytest.raises(LP.RequestError, match=missing):
        bed.record(bed.request(check, region="us"))


def test_a_regional_bench_row_with_its_worker_name_is_not_refused_up_front(bed: Bed) -> None:
    """Control: the committed row passes the request check."""
    LP._validate_request(bed.request("account-smoke", region="us"), LT.registry())


# ------------------------------------------------------------------ deploy records admitted by ancestor plus surface digest (PLAN-proof-tree.md D3, PT5)


def _load_probe() -> Any:
    """`.claude/hooks/stop/wl_boxready.py`, the readiness probe, loaded by file the way the Stop hook loads it."""
    path = paths.from_root(".claude", "hooks", "stop", "wl_boxready.py")
    spec = importlib.util.spec_from_file_location("_wl_boxready_pt5", path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


BR = _load_probe()


def _later(bed: Bed, rel: str = "docs/later.md") -> str:
    """A console commit outside every bench surface (unless `rel` names one)."""
    _write(bed.root, rel, "later\n")
    return _commit(bed.root, "later")


def _side(bed: Bed, parent: str) -> str:
    """A child of `parent` with its tree, on no branch: the same digest, never an ancestor of a later HEAD."""
    # `_git_out` carries the fixture identity, which a runner with no git user configured lacks.
    side = _git_out(bed.root, "commit-tree", "-p", parent, "-m", "side", f"{parent}^{{tree}}")
    assert side
    return side


def _scene_head(bed: Bed) -> None:
    bed.bench_json()


def _scene_ancestor(bed: Bed) -> None:
    bed.bench_json()
    _later(bed)
    _later(bed, "docs/later2.md")


def _scene_moved(bed: Bed) -> None:
    bed.bench_json()
    bed.world.account_commit({"src/moved.ts": "export const moved = 1;\n"})
    bed.world.commit_pointer("account moved")


def _scene_off_branch(bed: Bed) -> None:
    base = S.make_git(bed.root)(["rev-parse", "HEAD"]) or ""
    bed.bench_json(head=_side(bed, base))
    _later(bed)


# name -> (the scene, whether bench serves HEAD's account code)
SCENES: dict[str, tuple[Callable[[Bed], None], bool]] = {
    "record at the head": (_scene_head, True),
    "ancestor with the same digest": (_scene_ancestor, True),
    "ancestor whose account moved": (_scene_moved, False),
    "record off the branch": (_scene_off_branch, False),
}


def _new_bed(where: pathlib.Path) -> Bed:
    """A bed as the `bed` fixture builds it, at `where`: the parity case needs one per scene."""
    where.mkdir()
    world = World(where / "console")
    _write(world.root, PLAN_REL, PLAN)
    _write(world.root, ".gitignore", ".ci/cache/\n")
    _commit(world.root, "plan")
    (world.sub / "bin").mkdir()
    (world.sub / "bin" / "renet").write_bytes(BIN)
    ptr = S.submodule_state(world.root, S.RENET_SUBMODULE)["pointer"]
    boxes = LP.D.plan_boxes(PLAN)
    sigs = {b.body.split("] ", 1)[1]: b.sig for b in boxes if not b.done}
    sigs["ticked"] = next(b.sig for b in boxes if b.done)
    return Bed(world, Fake(ptr), sigs)


def _recorder_admits(bed: Bed) -> tuple[bool, str | None]:
    """`_cache_record`'s answer for the account-smoke check at the bed's HEAD."""
    ident = R.identity(bed.root, ["account"])
    check = LT.registry()["account-smoke"]
    run = LP._Run(bed.request("account-smoke"), check, ["account"], ident, LP._Log(), {})
    why = LP._cache_record(bed.root, LP.CACHES[LT.BENCH_CACHE], run)
    return why is None, why


def _disagreements(tmp_path: pathlib.Path) -> list[str]:
    """Every scene where the recorder and the readiness probe answer differently, each on a fresh bed."""
    out: list[str] = []
    for n, (name, (scene, _serves)) in enumerate(SCENES.items()):
        fresh = _new_bed(tmp_path / f"bed{n}")
        scene(fresh)
        recorder, why = _recorder_admits(fresh)
        probe = BR.bench_at_branch(fresh.root)
        if recorder != probe:
            out.append(f"{name}: recorder {recorder} ({why}), probe {probe}")
    return out


@pytest.mark.parametrize("name", list(SCENES))
def test_each_caller_answers_the_scene_as_d3_rules(bed: Bed, name: str) -> None:
    scene, serves = SCENES[name]
    scene(bed)
    recorder, why = _recorder_admits(bed)
    assert recorder is serves, why
    assert BR.bench_at_branch(bed.root) is serves


def test_the_recorder_and_the_readiness_probe_agree_on_every_scene(tmp_path: pathlib.Path) -> None:
    assert _disagreements(tmp_path) == []


def test_control_an_exact_head_recorder_disagrees_with_the_probe(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The control the box names: the exact-head rule restored in the recorder ONLY makes the two callers disagree, so the parity case above fails on it."""

    def exact_head(_root: object, record: dict[str, Any], _s: object, head: str, **_k: Any) -> Any:
        return LT.RecordVerdict(record.get("head") == head, "exact-head", "the pre-D3 rule")

    monkeypatch.setattr(LP, "LT", types.SimpleNamespace(admit_deploy_record=exact_head))
    found = _disagreements(tmp_path)
    assert found, "the parity case cannot fail, so it proves nothing"
    assert any(f.startswith("ancestor with the same digest") for f in found), found


def test_an_account_run_on_an_ancestor_deploy_records_a_row_verify_accepts(bed: Bed) -> None:
    bed.bench_json()
    record = json.loads(bed.root.joinpath(*deploy_bench.VERSION_RECORD).read_text())
    _later(bed)
    out = bed.record(bed.request("account-smoke"), write=True)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["head"] != record["head"]
    assert out.row["deploy"]["deployed_head"] == record["head"]
    assert out.row["deploy"]["inputs"] == record["inputs"]
    assert out.log_path is not None
    assert "admitted (ancestor)" in out.log_path.read_text(encoding="utf-8")
    code, lines = LP.verify(bed.root, PLAN_REL)
    assert code == 0, lines


# ------------------------------------------------------------------ --ledger-root (PLAN-proof-tree PT8, D5)


def _worktree(bed: Bed, where: pathlib.Path) -> pathlib.Path:
    """A detached linked tree of the fixture checkout at its head, the shape of both a lease and the proof tree."""
    verb = ["worktree", "add"]
    subprocess.run(
        ["git", "-C", str(bed.root), *verb, "-q", "--detach", str(where), "HEAD"],
        capture_output=True,
        check=True,
        env=ENV,
    )
    return where


def _proof_tree(bed: Bed) -> pathlib.Path:
    """A sibling linked tree at the fixture's head (the proof tree's shape), after which the main checkout moves on by one commit."""
    proof = _worktree(bed, bed.root.parent / "console-proof")
    _write(bed.root, "README.md", "the main checkout moved on\n")
    _commit(bed.root, "main moves past the snapshot")
    return proof


def _rows(root: pathlib.Path) -> list[dict[str, Any]]:
    return [e.row for e in LT.read_ledger(LT.ledger_path(root)) if e.row is not None]


def test_a_ledger_root_record_appends_one_snapshot_row_to_the_main_ledger_under_its_lock(
    bed: Bed, monkeypatch: pytest.MonkeyPatch
) -> None:
    proof = _proof_tree(bed)
    locks: list[pathlib.Path] = []
    real = LP.jsonl_append.append_lines

    def spy(path: Any, lock_path: Any, payloads: Any, **kw: Any) -> int:
        locks.append(lock_path)
        return real(path, lock_path, payloads, **kw)

    monkeypatch.setattr(LP.jsonl_append, "append_lines", spy)
    out = LP.record(
        proof, bed.request("cli-bench"), write=True, world=bed.lp_world(), ledger_root=bed.root
    )
    assert out.status == R.VERIFIED, out.message
    assert out.written
    main_rows = _rows(bed.root)
    assert len(main_rows) == 1
    assert main_rows[0] == out.row
    snap_head = R.identity(proof, ["cli"])["head"]
    assert main_rows[0]["head"] == snap_head
    assert main_rows[0]["tree"] == R.identity(proof, ["cli"])["tree"]
    assert snap_head != (S.make_git(bed.root)(["rev-parse", "HEAD"]) or "").strip()
    assert _rows(proof) == [], "the proof tree's own ledger is untouched"
    assert locks == [LT.log_path(bed.root, "x").parent / "ledger.lock"]
    assert LT.log_path(bed.root, out.row["id"]).is_file(), "the kept log travels with the row"
    code, lines = LP.verify(bed.root, PLAN_REL)
    assert code == 0, lines


def test_an_account_run_whose_account_moved_since_the_deploy_refuses_not_live(bed: Bed) -> None:
    _scene_moved(bed)
    out = bed.record(bed.request("account-smoke"), write=True)
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert LT.RECORD_INPUTS_MOVED in out.message
    assert bed.fake.ran("curl") == 0, "a refused record runs no step"
    assert bed.ledger() == []


def test_a_proxy_run_on_an_ancestor_deploy_is_verified(bed: Bed) -> None:
    _proxy_plan(bed)
    bed.proxy_json()
    _later(bed)
    out = bed.record(bed.request("proxy-ready"), write=True)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["deploy"]["deployed_head"] != out.row["head"]
    code, lines = LP.verify(bed.root, PLAN_REL)
    assert code == 0, lines


def test_a_proxy_run_whose_cli_moved_since_the_deploy_refuses_not_live(bed: Bed) -> None:
    _proxy_plan(bed)
    bed.proxy_json()
    _later(bed, "packages/cli/src/moved.ts")
    out = bed.record(bed.request("proxy-ready"))
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert LT.RECORD_INPUTS_MOVED in out.message


@pytest.mark.parametrize("region", [None, "eu"])
def test_a_proof_tree_run_reads_the_main_checkouts_bench_record_with_a_region_named(
    bed: Bed, region: str | None
) -> None:
    """2026-12-22: `--region eu` renames the cache's label to `bench eu`, so a test on the label read the proof tree's own stale record and refused not-live."""
    proof = _proof_tree(bed)
    # The proof tree holds its submodules, as the real one does; a copy of the fixture's checkouts stands in.
    for sub in (S.ACCOUNT_SUBMODULE, S.RENET_SUBMODULE):
        shutil.copytree(bed.root / sub, proof / sub, dirs_exist_ok=True)
    bed.bench_json(**R.identity(proof, deploy_bench.BENCH_SURFACES))
    assert not (proof / ".ci" / "cache" / "live-deploys").exists(), (
        "only the main checkout holds it"
    )
    out = LP.record(
        proof,
        bed.request("account-smoke", region=region),
        world=bed.lp_world(),
        ledger_root=bed.root,
    )
    assert out.status == R.VERIFIED, out.message


def test_control_without_ledger_root_the_row_lands_in_the_proof_trees_own_ledger(
    bed: Bed,
) -> None:
    proof = _proof_tree(bed)
    out = LP.record(proof, bed.request("cli-bench"), write=True, world=bed.lp_world())
    assert out.status == R.VERIFIED, out.message
    assert len(_rows(proof)) == 1
    assert _rows(bed.root) == []


def test_a_ledger_root_that_does_not_contain_the_snapshot_refuses_before_running(
    bed: Bed,
) -> None:
    proof = _proof_tree(bed)
    other = World(bed.root.parent / "elsewhere")
    with pytest.raises(LP.RequestError, match="does not contain"):
        LP.record(
            proof,
            bed.request("cli-bench"),
            write=True,
            world=bed.lp_world(),
            ledger_root=other.root,
        )
    assert bed.fake.calls == []
    assert _rows(other.root) == []


def test_a_ledger_root_that_is_not_a_checkout_refuses_before_running(
    bed: Bed, tmp_path: pathlib.Path
) -> None:
    proof = _proof_tree(bed)
    with pytest.raises(LP.RequestError, match="not a git checkout"):
        LP.record(
            proof,
            bed.request("cli-bench"),
            write=True,
            world=bed.lp_world(),
            ledger_root=tmp_path / "nowhere",
        )
    assert bed.fake.calls == []


def test_a_ledger_root_inside_a_checkout_but_not_its_top_refuses(bed: Bed) -> None:
    """Review d47af3ab.2: `rev-parse --show-toplevel` answers for any directory inside a checkout, so a subdirectory would take the row into `<subdir>/agent/ledgers`. THE CONTROL is the main checkout itself, which the record test above admits."""
    proof = _proof_tree(bed)
    sub = bed.root / "packages"
    sub.mkdir(exist_ok=True)
    assert LP.ledger_root_refusal(proof, bed.root) is None, "the control: the top admits"
    why = LP.ledger_root_refusal(proof, sub)
    assert why is not None
    assert "not the top of its checkout" in why, why
    with pytest.raises(LP.RequestError, match="not the top of its checkout"):
        LP.record(
            proof, bed.request("cli-bench"), write=True, world=bed.lp_world(), ledger_root=sub
        )
    assert bed.fake.calls == []
    assert not (sub / "agent").exists()


def _lease_of(bed: Bed) -> pathlib.Path:
    return _worktree(bed, bed.root / ".claude" / "worktrees" / "agent-x")


def test_a_ledger_root_that_is_a_lease_refuses(bed: Bed) -> None:
    proof = _proof_tree(bed)
    lease = _lease_of(bed)
    with pytest.raises(LP.RequestError, match="is a lease"):
        LP.record(
            proof, bed.request("cli-bench"), write=True, world=bed.lp_world(), ledger_root=lease
        )
    assert bed.fake.calls == []


def test_a_record_with_ledger_root_from_a_lease_is_still_refused(bed: Bed) -> None:
    lease = _lease_of(bed)
    argv = ["record", "--ledger-root", str(bed.root), "--plan", PLAN_REL, "--box", "x"]
    why = LP.lease_refusal(lease, argv)
    assert why is not None
    assert "is a lease of" in why
    assert LP.lease_refusal(_proof_tree(bed), argv) is None, "the sibling proof tree is no lease"


def test_the_command_line_takes_ledger_root() -> None:
    base = ["record", "--plan", PLAN_REL, "--box", "x", "--target", "bench", "--check", "c"]
    args = LP._parser().parse_args([*base, "--ledger-root", "/m", "--write"])
    assert str(args.ledger_root) == "/m"
    plain = LP._parser().parse_args(base)
    assert plain.ledger_root is None


def test_control_a_stale_list_naming_a_non_docker_unit_stays_not_live(bed: Bed) -> None:
    stale = [
        {"pid": 1, "unit": "rediacc-docker-10176.service"},
        {"pid": 2, "unit": "renet-router.service"},
    ]
    bed.fake.answers["status"] = LP.Result(
        0, _envelope({"machine": "hostinger", "stale_binary": stale}), ""
    )
    out = bed.record(bed.request("renet-live", target="hostinger"))
    assert (out.status, out.code) == (R.NOT_VERIFIED, R.NOT_LIVE)
    assert "restart-services" not in out.message


GUARD_BROKEN = (
    "BROKEN  signer-bench-eu may be stopped: bench carries production data "
    "(.ci/config/bench-production.json): subscription 63284afd-1ede-5011-afc9-1c47f201c6b3 "
    "(region eu, machine hostinger: backups); signer-bench-eu is not stopped or cut, because a "
    "declared subscription's licences renew through the bench signers, and removing the entry is a reviewed commit"
)
SIGNER_STEP = LT.Step(
    "signer", ("python3", "-m", "rediacc_ci.enterprise.proof", "signer", "--bench")
)


def test_a_step_the_bench_production_guard_refused_is_held_and_names_the_guard() -> None:
    """2026-12-09 (lp-35956295e5e5): `step signer exited 1` was FAILED while its only broken claim was the guard refusing the signer-bench-eu stop."""
    out = f"{GUARD_BROKEN}\nok      signer-bench-us may be stopped\nproof signer: 3 claim(s), 1 broken"
    got = LP._step_refusal(
        cast("Any", None), SIGNER_STEP, None, LP.Result(1, out, "bws: 14 names bound\n")
    )
    assert got is not None
    status, code, message = got
    assert (status, code) == (R.NOT_VERIFIED, LP.CODE_HELD)
    assert message.startswith(
        "step signer exited 1: held by the bench production guard (.ci/config/bench-production.json): "
    )
    assert "signer-bench-eu may be stopped" in message


@pytest.mark.parametrize(
    "out",
    [
        "BROKEN  signer-bench-us: bench signing is restored: still refused after two starts\n",
        GUARD_BROKEN + "\nBROKEN  signer-bench-us: bench signing is restored: still refused\n",
        "Traceback (most recent call last):\n",
    ],
)
def test_control_a_signer_step_failing_for_another_reason_stays_failed(out: str) -> None:
    got = LP._step_refusal(cast("Any", None), SIGNER_STEP, None, LP.Result(1, out, ""))
    assert got == (R.FAILED, LP.CODE_FAILED, "step signer exited 1")


def test_a_regional_www_run_is_refused_for_want_of_a_regional_deploy(bed: Bed) -> None:
    """Review d3acc6f4.1: cache_for gave bench-www-cache the default region's record for a `--region` run, so a regional www-smoke row could be VERIFIED against the eu www-bench deploy."""
    with pytest.raises(LP.RequestError, match="no per-region deploy"):
        bed.record(bed.request("www-smoke", region="us"))
    assert bed.fake.calls == []


# ------------------------------------------------------------------ the protected signer stop (operator ruling ASKED:2026-12-13T08:02Z)

STOP_ASKED = "ASKED:2026-10-28T09:30Z"
STOP_ENV = "ENTERPRISE_PROOF_PROTECTED_STOP_ASKED"


def _stop_world(bed: Bed, asked: _Asked, **environ: str) -> LP.World:
    world = dataclasses.replace(bed.lp_world(), asked=asked, transcript="/t/lead.jsonl")
    world.environ = {**world.environ, **environ}
    return world


def test_the_enterprise_steps_carry_a_proven_fresh_stop_answer(bed: Bed) -> None:
    sigs = _enterprise_plan(bed)
    asked = _Asked()
    req = LP.Request(
        PLAN_REL,
        sigs["the enterprise proofs on bench"],
        "bench",
        "enterprise-proof",
        protected_stop_asked=STOP_ASKED,
    )
    out = bed.record(req, world=_stop_world(bed, asked))
    assert out.status == R.VERIFIED, out.message
    assert asked.calls == [(STOP_ASKED, "/t/lead.jsonl")]
    envs = [
        e
        for c, e in zip(bed.fake.calls, bed.fake.envs, strict=True)
        if bed.fake.key(c) == "enterprise"
    ]
    assert len(envs) == 2
    assert all(e is not None and e[STOP_ENV] == STOP_ASKED for e in envs), envs


def test_without_an_answer_the_steps_run_as_before(bed: Bed) -> None:
    sigs = _enterprise_plan(bed)
    req = LP.Request(PLAN_REL, sigs["the enterprise proofs on bench"], "bench", "enterprise-proof")
    out = bed.record(req)
    assert out.status == R.VERIFIED, out.message
    assert all(e is None for e in bed.fake.envs), "no answer: the steps inherit, nothing is added"


@pytest.mark.parametrize(
    ("token", "proven", "said"),
    [
        ("ASKED:2026-10-27T09:59Z", True, "ask again"),
        ("ASKED:2026-10-28T13:00Z", True, "future"),
        ("2026-10-28T09:30Z", True, "not an operator answer"),
        (STOP_ASKED, False, "matches no AskUserQuestion answer"),
    ],
)
def test_a_stale_malformed_or_unproven_stop_answer_refuses_before_any_step(
    bed: Bed, token: str, proven: bool, said: str
) -> None:
    sigs = _enterprise_plan(bed)
    req = LP.Request(
        PLAN_REL,
        sigs["the enterprise proofs on bench"],
        "bench",
        "enterprise-proof",
        protected_stop_asked=token,
    )
    with pytest.raises(LP.RequestError, match=said):
        bed.record(req, world=_stop_world(bed, _Asked(proven)))
    assert bed.fake.calls == []


def test_a_stale_answer_inherited_from_the_proof_cycle_refuses_before_any_step(bed: Bed) -> None:
    sigs = _enterprise_plan(bed)
    req = LP.Request(PLAN_REL, sigs["the enterprise proofs on bench"], "bench", "enterprise-proof")
    world = _stop_world(bed, _Asked(), **{STOP_ENV: "ASKED:2026-10-20T09:30Z"})
    with pytest.raises(LP.RequestError, match=rf"\${STOP_ENV}: .*ask again"):
        bed.record(req, world=world)
    assert bed.fake.calls == []
    # control: a fresh inherited answer runs, inherited (the proof proves it against the session transcript)
    out = bed.record(req, world=_stop_world(bed, _Asked(), **{STOP_ENV: STOP_ASKED}))
    assert out.status == R.VERIFIED, out.message


def test_the_command_line_takes_protected_stop_asked() -> None:
    args = LP._parser().parse_args(
        [
            "record",
            "--plan",
            "p",
            "--box",
            "b",
            "--target",
            "bench",
            "--check",
            "enterprise-proof",
            "--protected-stop-asked",
            STOP_ASKED,
        ]
    )
    assert args.protected_stop_asked == STOP_ASKED


# ------------------------------------------------------------------ the proof order (agent/plans/PLAN-local-load-github-feed.md R4, box LG6)


def test_a_vm_free_bench_box_runs_with_no_verified_vm_check(bed: Bed) -> None:
    """A bench box whose check does not deploy renet-hash only calls the bench account server: the recorder charges it no VM phase, so it records VERIFIED with no vm:check receipt at all. CONTROL: the same refusing admit still refuses a hostinger renet-hash box."""
    bed.bench_json()
    admit = _Recorder()
    out = bed.record(bed.request("account-smoke"), admit=admit)
    assert out.status == R.VERIFIED, out.message
    assert admit.phases == [], "a VM-free box asks for no VM run"
    assert out.row is not None
    assert out.row["ladder"] == {"vm": None}
    assert LT.validate_row(out.row) == []
    refused = bed.record(bed.request("renet-live", target="hostinger"), admit=_refuses)
    assert (refused.status, refused.code) == (R.NOT_VERIFIED, LP.CODE_LADDER)


def test_a_hostinger_record_with_no_vm_row_is_refused_with_the_vm_command(bed: Bed) -> None:
    world = bed.lp_world(ledger_rows=lambda _path: [])
    out = bed.record(bed.request("renet-live", target="hostinger"), world=world, write=True)
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_VM_FIRST)
    assert "no `vm` row of check renet-live is in the ledger" in out.message, out.message
    assert "--target vm --check renet-live --write" in out.message, out.message
    assert bed.fake.calls == [], "nothing reaches hostinger before the same check passed on a VM"
    assert bed.ledger() == []


def test_a_vm_row_of_another_check_or_an_off_branch_head_does_not_admit(bed: Bed) -> None:
    other = {**bed.vm_row(), "check": {"id": "cli-bench"}}
    foreign = {**bed.vm_row(), "head": "f" * 40, "tree": "f" * 40}
    world = bed.lp_world(ledger_rows=lambda _path: [other, foreign])
    out = bed.record(bed.request("renet-live", target="hostinger"), world=world)
    assert out.code == LP.CODE_VM_FIRST, out.message
    assert "none of the 1 `vm` row(s) of check renet-live" in out.message, out.message


def test_a_vm_row_at_an_ancestor_with_the_same_inputs_admits(bed: Bed) -> None:
    """A later commit outside the renet-live surfaces keeps the vm row; the hostinger row names it."""
    row = bed.vm_row()
    _write(bed.root, "docs/note.md", "a doc outside every surface\n")
    _commit(bed.root, "docs")
    world = bed.lp_world(ledger_rows=lambda _path: [row])
    out = bed.record(bed.request("renet-live", target="hostinger"), world=world)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["ladder"] == {"vm": "vmc-fixture-1", "vm_row": "lp-vm-fixture"}
    assert LT.validate_row(out.row) == []


def test_the_vm_waiver_lets_a_hostinger_run_without_a_vm_row_go_on(bed: Bed) -> None:
    world = dataclasses.replace(
        bed.lp_world(ledger_rows=lambda _path: []), asked=lambda _t, _p: True, transcript="t"
    )
    req = dataclasses.replace(
        bed.request("renet-live", target="hostinger"), vm_waived="ASKED:2026-12-09T10:04Z"
    )
    out = bed.record(req, world=world)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["ladder"]["vm_row_waived"] == "ASKED:2026-12-09T10:04Z"
    assert LT.validate_row(out.row) == []


def test_target_vm_writes_a_vm_row_that_then_admits_hostinger(bed: Bed) -> None:
    """`--target vm` proves the hostinger box's check on the ops VMs with no VM ladder and writes a `vm` row; the hostinger record then reads that very row from the real ledger."""
    admit = _Recorder()
    out = bed.record(bed.request("renet-live", target=LT.VM_TARGET), admit=admit, write=True)
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["target"] == "vm"
    assert out.row["ladder"] == {"vm": None}
    assert admit.phases == [], "the VM run is the proof; it waits on no vm:check"
    assert any("--config dev" in " ".join(c) and "ops-worker" in c for c in bed.fake.calls)
    assert [r["target"] for r in bed.ledger()] == ["vm"]
    code, lines = LP.verify(bed.root, PLAN_REL)
    assert code == 0, lines
    world = bed.lp_world(ledger_rows=LP.World.ledger_rows)
    host = bed.record(bed.request("renet-live", target="hostinger"), world=world)
    assert host.status == R.VERIFIED, host.message
    assert host.row is not None
    assert host.row["ladder"]["vm_row"] == out.row["id"]


def test_a_box_that_accepts_the_vm_target_itself_is_proven_on_a_vm(bed: Bed) -> None:
    """2026-12-22: a plan whose machine proof is the ops VMs alone declared `vm` and was refused for not declaring hostinger."""
    plan = bed.root / PLAN_REL
    text = plan.read_text(encoding="utf-8")
    header = next(line for line in text.splitlines() if line.startswith("Live-Proof:"))
    text = text.replace(header, "Live-Proof: vm -- the ops VMs alone")
    old = next(line for line in text.splitlines() if "live-proof hostinger renet-live" in line)
    text = text.replace(old, "  Accept: live-proof vm renet-live")
    req = bed.request("renet-live", target="hostinger")
    plan.write_text(text, encoding="utf-8")
    _commit(bed.root, "the plan names the ops VMs")
    out = bed.record(dataclasses.replace(req, target=LT.VM_TARGET, machine=None))
    assert out.status == R.VERIFIED, out.message
    assert out.row is not None
    assert out.row["target"] == "vm"


def test_target_vm_needs_a_box_that_accepts_a_machine_target_of_the_same_check(bed: Bed) -> None:
    req = dataclasses.replace(bed.request("cli-bench"), target=LT.VM_TARGET, check="renet-live")
    with pytest.raises(LP.RequestError, match="a vm run proves a box that accepts"):
        bed.record(req)


# ------------------------------------------------------------------ a standing stop ruling recorded in the declaration (operator ruling ASKED:2026-12-16T08:40Z)

STANDING_ASKED = "ASKED:2026-12-16T08:40Z"


def _days_later_world(bed: Bed, asked: _Asked, **environ: str) -> LP.World:
    """96 h after the standing minute; `asked` answers whether the transcript holds the token."""
    return dataclasses.replace(
        _stop_world(bed, asked, **environ), now=lambda: "2026-12-20T08:40:00Z"
    )


def test_a_recorded_standing_ruling_skips_the_age_and_transcript_checks(bed: Bed) -> None:
    sigs = _enterprise_plan(bed)
    asked = _Asked(False)
    req = LP.Request(
        PLAN_REL,
        sigs["the enterprise proofs on bench"],
        "bench",
        "enterprise-proof",
        protected_stop_asked=STANDING_ASKED,
    )
    out = bed.record(req, world=_days_later_world(bed, asked))
    assert out.status == R.VERIFIED, out.message
    assert asked.calls == [], "a recorded ruling is its own proof"
    envs = [
        e
        for c, e in zip(bed.fake.calls, bed.fake.envs, strict=True)
        if bed.fake.key(c) == "enterprise"
    ]
    assert envs
    assert all(e is not None and e[STOP_ENV] == STANDING_ASKED for e in envs), envs


def test_a_standing_ruling_inherited_from_the_proof_cycle_runs(bed: Bed) -> None:
    sigs = _enterprise_plan(bed)
    req = LP.Request(PLAN_REL, sigs["the enterprise proofs on bench"], "bench", "enterprise-proof")
    out = bed.record(req, world=_days_later_world(bed, _Asked(False), **{STOP_ENV: STANDING_ASKED}))
    assert out.status == R.VERIFIED, out.message


def test_control_an_unrecorded_old_answer_still_refuses_in_the_recorder(bed: Bed) -> None:
    sigs = _enterprise_plan(bed)
    old = "ASKED:2026-12-13T08:02Z"
    req = LP.Request(
        PLAN_REL,
        sigs["the enterprise proofs on bench"],
        "bench",
        "enterprise-proof",
        protected_stop_asked=old,
    )
    with pytest.raises(LP.RequestError, match="ask again"):
        bed.record(req, world=_days_later_world(bed, _Asked()))
    inherited = LP.Request(
        PLAN_REL, sigs["the enterprise proofs on bench"], "bench", "enterprise-proof"
    )
    with pytest.raises(LP.RequestError, match="ask again"):
        bed.record(inherited, world=_days_later_world(bed, _Asked(), **{STOP_ENV: old}))
    assert bed.fake.calls == []


def test_a_standing_ruling_for_another_region_is_not_borrowed(bed: Bed, monkeypatch) -> None:
    sigs = _enterprise_plan(bed)
    monkeypatch.setattr(
        bench_production,
        "load_standing",
        lambda _path=None: [
            bench_production.StandingRuling(STANDING_ASKED, "signer-bench-us", "us only")
        ],
    )
    req = LP.Request(
        PLAN_REL,
        sigs["the enterprise proofs on bench"],
        "bench",
        "enterprise-proof",
        protected_stop_asked=STANDING_ASKED,
    )
    with pytest.raises(LP.RequestError, match="ask again"):
        bed.record(req, world=_days_later_world(bed, _Asked()))
    assert bed.fake.calls == []


def test_the_bench_deploy_record_is_read_from_the_ledger_root(
    bed: Bed, tmp_path: pathlib.Path
) -> None:
    """A proof-tree run (`--ledger-root <main>`) reads the record `deploy_bench` wrote in the main checkout, and the proxy and www records stay in the tree that wrote them."""
    main = tmp_path / "main"
    bench = LP.CACHES[LT.BENCH_CACHE]
    assert LP._record_root(bed.root, bench, main) == main
    assert LP._record_root(bed.root, bench, None) == bed.root
    for kind in (LT.BENCH_PROXY_CACHE, LT.BENCH_WWW_CACHE):
        assert LP._record_root(bed.root, LP.CACHES[kind], main) == bed.root


def test_a_record_in_the_ledger_root_admits_a_run_whose_tree_holds_none(
    bed: Bed, tmp_path: pathlib.Path
) -> None:
    ident = R.identity(bed.root, ["account"])
    check = LT.registry()["account-smoke"]
    main = tmp_path / "main"
    main.mkdir()
    record = {
        "version_id": UUID,
        **R.identity(bed.root, deploy_bench.BENCH_SURFACES),
        "at": "2026-10-28T09:00:00Z",
    }
    _write(main, ".ci/cache/live-deploys/bench-eu.json", json.dumps(record))
    bench = LP.CACHES[LT.BENCH_CACHE]
    run = LP._Run(bed.request("account-smoke"), check, ["account"], ident, LP._Log(), {})
    assert LP._cache_record(bed.root, bench, run) is not None
    run = LP._Run(bed.request("account-smoke"), check, ["account"], ident, LP._Log(), {})
    assert LP._cache_record(bed.root, bench, run, record_root=main) is None


@pytest.mark.parametrize(
    ("argv", "why"),
    [
        (
            ["./rdc.sh", "--config", "eu-bench", "repo", "exec", "mail@hostinger", "--", "id"],
            "mail",
        ),
        (["./rdc.sh", "--config", "eu-bench", "machine", "restart-services", "hostinger"], "02:00"),
    ],
)
def test_a_check_the_do_not_touch_list_refuses_is_held_and_runs_nothing(
    bed, monkeypatch, argv, why
):
    """The fixture's clock reads 11:00 in Berlin. The refused step comes last, so a refusal met on the way would have run the first."""
    items = LT.expand(LT.registry()["renet-live"], "hostinger")
    last = dataclasses.replace(items[-1], argv=tuple(argv))
    monkeypatch.setattr(LT, "expand", lambda *_a, **_k: [*items[:-1], last])
    out = bed.record(bed.request("renet-live", target="hostinger"))
    assert (out.status, out.code) == (R.NOT_VERIFIED, LP.CODE_HELD)
    assert why in out.message
    ran = [c for c in bed.fake.calls if "hostinger" in " ".join(map(str, c))]
    assert ran == []
