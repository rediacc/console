"""The live-proof recorder (agent/plans/PLAN-tested-on-bench.md Design item 4): run one registry check against bench, hostinger or the local ops VMs (`vm`) and, on a VERIFIED run, append its receipt row to the committed ledger.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.live_proof record --plan <rel> --box <sig> --target bench|hostinger|vm --check <id> [--region eu] [--machine <alias>] [--by <session>] [--vm-waived ASKED:<YYYY-MM-DDTHH:MM>Z] [--protected-stop-asked ASKED:<YYYY-MM-DDTHH:MM>Z] [--transcript <path>] [--write [--ledger-root <main checkout>]]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.live_proof verify [--plan <rel>]

RECORD. A dry run is the default; `--write` appends the row to `agent/ledgers/live-proof.jsonl`, and only a VERIFIED row. Every run, refused or not, keeps its full log at `.ci/cache/live-proof/<id>.log` (gitignored) and prints the id. There is no `--retro` (operator ruling 3): every receipt is a fresh run. Exit 0 VERIFIED, 1 FAILED or NOT_VERIFIED (nothing written), 2 a request the registry or the plan refuses (nothing run).

THE PROOF TREE (agent/plans/PLAN-proof-tree.md D5). `--ledger-root <main checkout>` runs the check from the snapshot tree it is started in (the sibling proof tree, never a lease: the lease refusal stays) and appends the VERIFIED row to `<main checkout>/agent/ledgers/live-proof.jsonl` under that checkout's ledger lock (`.ci/cache/live-proof/ledger.lock`), the one every recorder in the main checkout takes. The row's `tree` and `head` are the snapshot's, and the kept log is copied beside the main ledger so `verify` there re-reads it. Refused before anything runs: a root that is not a git checkout, a root that is itself a lease, and a root whose HEAD does not contain the snapshot head (a row there could never be judged an ancestor of a tick).

What a request must name, all checked before anything runs: a live plan under `agent/plans/` whose `Live-Proof:` line declares the target; an open box of that plan (`--box`, its signature) whose `Accept: live-proof <target> <check-id> [args]` sub-line names this target, check and arguments; a registry check that runs on the target (`tiers.live.checks`, fixed argv, no passthrough); a machine alias from `tiers.live.targets.<target>.machines`, if any; and at least one surface the plan's Owns hit (`surfaces.owns_surfaces`) that the check covers and the target admits. Those surfaces are the row's.

THE `_done/` DOOR (operator ruling #827dc647). A finished plan directly under `agent/plans/_done/` is admitted only when `check_plan_live_proof.py --owed <rel>` names the target (LP6 says this branch finished it without that receipt), the plan is not a stub, and the plan its `(moved <when> to <plan>) LP-<target>` note names (in the working text or at HEAD) no longer holds the box open. Only that plan is read: box signatures repeat across plans whose LP box text is templated. The plan never moves: its LP box comes back byte-identical and is recorded and ticked in place, and every check below applies unchanged. An `--owed` that cannot answer refuses the request. `_removed/` is never admitted.

THE SHARED RUN (operator ruling ASKED:2026-12-15T11:48Z). `--ran-by <row id>` names a VERIFIED row of the same target, check, machine arguments, region and head in the ledger this run appends to. Every per-box check still runs (the plan and its box, the surfaces, the identity, the ladder, the vm-first row, the deploy record), and then the steps do not: the row takes that row's argv and rc and names it as `ran_by`. The live side is still confirmed for this box (`_confirm`), and a confirmed version other than the shared row's refuses. The proof cycle passes it for every box after the first VERIFIED one of a key.

THE PROOF ORDER (agent/plans/PLAN-local-load-github-feed.md R4, `live_tier` PROOF ORDER). A VM-free box (target bench, a check whose deploy is not renet-hash) is charged no VM phase, so step 2 below asks it nothing: it runs whenever it is ready and counts when it passes. `--target vm` runs a machine check on the local ops VMs (`tiers.live.targets.vm`) for a box that accepts a machine target of the same check (`live-proof hostinger <check>`), declared by its plan; it too is charged no VM phase, and its VERIFIED row is written under target `vm`. A hostinger record then needs that row: after the ladder, `live_tier.vm_row_refusal` reads the ledger (the `--ledger-root` one when given) and refuses with the `--target vm` command when no `vm` row of the check sits at the head or at an ancestor with the same inputs; the row records the one it found as `ladder.vm_row`. `--vm-waived` lets such a run go on too, recorded as `ladder.vm_row_waived`.

Then, in order, each a refusal that stops the run:
  1. identity: `receipt.identity` of those surfaces (a renet-hash check rebuilds `bin/renet` once through its registry `rebuild` argv), judged by `receipt.identity_refusal` (dirty-tree, checkout-mismatch, modified-checkout, build-mismatch, modified-build);
  2. the ladder: a VM phase of `live_tier.ladder_phases` (a row surface's, or the renet phase of a renet-hash deploy, which provisions renet on a real machine even for a CLI-only plan) needs `vm_tier.admit` to admit the head tree (no live run before the ops VMs pass it), charged with those phases and the head tree's per-phase digests (`surfaces.inputs_by`), so a receipt whose `inputsBy` matches on every charged phase admits after a commit that moved only an uncharged phase (agent/plans/PLAN-proof-tree.md D2); the row records the VM run id. The recorder passes `product_only=True` (operator ruling ASKED:2026-12-15T11:48Z), and so does the proof cycle's ladder judge (`proof_cycle.ladder_admit`), which mirrors this call: a receipt whose product digests (`surfaces.product_by`, no drill-script instrument) match admits after a drill-script-only edit, and the row's ladder records `instrument-stale: true`; the push, ready-flip and merge guards never pass it. `--vm-waived ASKED:<minute>Z` (operator ruling 2026-11-10: a full vm:check takes hours and restarts on any commit) lets a run the ladder refuses go on: the token must have the minute shape and match an AskUserQuestion answer in the lead transcript (`wl_checks._asked_in_transcript`, the proof `block_vm_unverified_push` and `release.local_gates --force-asked` use; the transcript is `--transcript` or `$REDIACC_TRANSCRIPT_PATH`, and none proves nothing), both checked before anything runs. The row then records `ladder: {"vm": null, "waived": "<token>", "head_tree": <tree>}`, a waived receipt forever, and `check:ci-plan-live-proof` names it owed until a VERIFIED vm:check receipt covers that tree or a descendant.
  3. the deploy record (bench-cache: `.ci/cache/live-deploys/bench-eu.json`, which deploy_bench writes; bench-proxy-cache: `.ci/cache/live-deploys/proxy-bench-eu.json`, which `deploy_proxy --target bench` writes after its smoke passes; bench-www-cache: the record `deploy_www --target bench` writes, one Worker with no `--region`) must exist and be admitted by `live_tier.admit_deploy_record` (agent/plans/PLAN-proof-tree.md D3), the rule the readiness probe `wl_boxready.bench_at_branch` applies too: it keeps the identity rules itself over the surfaces its deploy script records, and is cut from the head or from an ancestor whose `inputs` digest of those surfaces equals the head's; the row's `deploy` carries the record's head and that digest;
  4. the steps, in registry order; a non-zero exit is FAILED. `stale-binary-empty` needs `stale_binary == []` in the JSON answer, `renet-hash` needs the remote hash to equal the local sha256 (else `not-live`). Two refusals are `held` (NOT_VERIFIED, nothing written), a standing guard rather than a defect: a failed step whose only `BROKEN` claim is the bench production guard's refusal (.ci/config/bench-production.json; the message names the guard, and nothing here bypasses it), and a stale_binary list of per-repo docker daemons alone (`rediacc-docker-<n>.service`: the cure, `rdc machine restart-services <m> --include-docker`, interrupts every repo's containers and is never run here);
  5. live confirmation: bench-cache, bench-proxy-cache and bench-www-cache ask wrangler for the version serving 100% (account-bench through `workers/account`, proxy-bench through `workers/proxy`, www-bench through `workers/www`) and refuse `not-live` when it is not the recorded one or cannot be read; renet-hash is confirmed by step 4; a `tree` or `tooling` check runs from the clean head tree, so its version is that head (`cli:<head>`, `tooling:<head>`) and its passing steps are the confirmation; an `unrecorded` check can confirm nothing and is NOT_VERIFIED;
  6. secrets: the log is scrubbed of every secret-named environment value (`core.secrets.redact_env`), a secret shape in the row refuses, and `deploy_record.refuse_secret_values` runs over the row.

A bench-cache or bench-proxy-cache check needs Cloudflare credentials for the wrangler read; without them the recorder re-executes itself under its deploy script's Bitwarden profile (`deploy-bench-eu`, `deploy-proxy-bench-eu`), as that script does. Bench is IP-restricted: run `PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_access add-current` first, or the server-info step answers 403.

THE eu-bench LOGIN IS THE RECORDER'S OWN STEP (operator order 2026-10-30). An eu-bench rdc step that fails because the login is tied to another network address, or is absent (`login_bench.login_needed`), runs `npm run login:bench` once and retries that step; the log keeps the failed answer, the login and the retry. The login runs on a DRY RUN too (no `--write`): a dry run executes the registry steps like a written one, so a needed eu-bench login, with its bench IP-allowlist refresh (`bench_access add-current`), happens on every `record` call; `verify` runs no step and never logs in. A login that fails leaves the step FAILED and the message names the remedy. Nobody is asked for an authenticator code.

VERIFY. `proof.live_tier.validate_row` over every ledger row (or one plan's), with the git checks and the kept-log digest. Exit 0 when every judged row is valid; 1 on any invalid or unparsable row, or when `--plan` finds no row.
"""

from __future__ import annotations

import argparse
import dataclasses
import importlib
import json
import os
import pathlib
import re
import subprocess
import sys
import time
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any

from rediacc_ci import log, paths
from rediacc_ci.core import jsonl_append, secrets
from rediacc_ci.deploy import deploy_proxy, deploy_record, deploy_www, proxy_configs
from rediacc_ci.ops import bench_production, cf_auth, deploy_bench, login_bench
from rediacc_ci.proof import live_tier as LT
from rediacc_ci.proof import protected, vm_tier
from rediacc_ci.proof import receipt as R
from rediacc_ci.proof import surfaces as S
from rediacc_ci.review import successor as SUCC

paths.on_sys_path(paths.hooks_stop_dir(paths.CI_DIR.parent))
wl_core = importlib.import_module("wl_core")

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping, Sequence

PLANS_DIR = "agent/plans/"
DONE_DIR = "agent/plans/_done/"
LP_GATE = (".ci", "scripts", "quality", "check_plan_live_proof.py")
# `check_plan_live_proof.py --owed` exit codes: 0 with `owed <rel> <target>` lines, 1 nothing owed.
OWED_NONE = 1
OWED_TIMEOUT_S = 300
# The note a plan keeps where an LP box was carried out of it: `(moved 2026-11-08 to agent/plans/PLAN-x.md) LP-hostinger`.
MOVED_NOTE_RE = re.compile(
    r"\(moved [^)]*?\bto (agent/plans/[\w./-]+?\.md)\)\s*LP-([A-Za-z0-9_-]+)"
)
BY_MAX = 32
EXIT_VERIFIED = 0
EXIT_REFUSED = 1
EXIT_USAGE = 2
CODE_LADDER = "ladder"
CODE_VM_FIRST = "vm-first"
CODE_FAILED = "check-failed"
# A run a standing guard holds, not a defect of the head: the per-repo docker daemons still run a replaced renet (their cure interrupts every repo, so nobody runs it unasked), or the bench production guard refused a step's signer stop. NOT_VERIFIED, nothing written; the proof cycle prints it as held, not red.
CODE_HELD = "held"
# The per-repo docker daemon units `machine status` lists in stale_binary after a renet update.
DOCKER_UNIT_RE = re.compile(r"^rediacc-docker-\d+\.service$")
# A proof's broken claim (`rediacc_ci.enterprise.proof`: `BROKEN  <claim>: <detail>`).
BROKEN_RE = re.compile(r"^BROKEN\s+(.*)$")
# What every refusal of the bench production guard names (`ops.bench_production.signer_stop_refusal`).
BENCH_GUARD_MARK = "(%s)" % ".ci/config/bench-production.json"
CODE_LEAK = "secret-shape"
CODE_RAN_BY = "ran-by"
# The env var `release.local_gates` reads the lead transcript from, for the same ASKED proof.
TRANSCRIPT_ENV = "REDIACC_TRANSCRIPT_PATH"
TIMEOUT_RC = 124
# login_bench waits for a fresh TOTP window, refreshes the IP allowlist and runs up to four rdc children.
LOGIN_TIMEOUT_S = login_bench.LOGIN_TIMEOUT_S
_SHA256 = re.compile(r"^[0-9a-f]{64}$")

D = importlib.import_module("wl_plandeps")


@dataclasses.dataclass(frozen=True)
class DeployCache:
    """A deploy kind whose deploy script records the version it put live: the record's path and surfaces, the Worker and how wrangler is asked what serves it, and the Bitwarden profile that script runs under."""

    label: str
    record: tuple[str, ...]
    surfaces: tuple[str, ...]
    worker: str
    worker_dir: tuple[str, ...]
    config: str
    profile: str
    remedy: str
    # The record is written in the ledger root (`deploy_bench.record_home`), not in the tree that deployed; a region keeps this, its label does not.
    in_ledger_root: bool = False


CACHES = {
    LT.BENCH_CACHE: DeployCache(
        "bench",
        deploy_bench.VERSION_RECORD,
        deploy_bench.BENCH_SURFACES,
        deploy_bench.WORKER_NAME,
        ("workers", "account"),
        deploy_bench.CONFIG,
        deploy_bench.PROFILE,
        "run deploy_bench from this head",
        in_ledger_root=True,
    ),
    LT.BENCH_PROXY_CACHE: DeployCache(
        "bench proxy",
        deploy_proxy.BENCH_VERSION_RECORD,
        deploy_proxy.BENCH_RECORD_SURFACES,
        deploy_proxy.BENCH_WORKER,
        deploy_proxy.WORKER_SUBDIR,
        proxy_configs.BENCH_CONFIG,
        deploy_proxy.BENCH_PROFILE,
        "run `deploy_proxy --target bench` from this head",
    ),
    LT.BENCH_WWW_CACHE: DeployCache(
        "bench www",
        deploy_www.BENCH_VERSION_RECORD,
        deploy_www.BENCH_RECORD_SURFACES,
        "www-bench",
        deploy_www.WORKER_SUBDIR,
        deploy_www.BENCH_CONFIG,
        deploy_proxy.BENCH_PROFILE,
        "run `deploy_www --target bench` from this head",
    ),
}


BENCH_KINDS = (LT.BENCH_CACHE, LT.BENCH_PROXY_CACHE)


def cache_for(kind: str, region: str | None) -> DeployCache | None:
    """The deploy cache of `kind`. A bench kind aimed at a region reads that region's own record (`bench-<r>.json`, `proxy-bench-<r>.json`), Worker name (regions.json `bench`) and `wrangler.bench-<r>.toml`; no region reads the default region's. Any other kind has one cache or none."""
    cache = CACHES.get(kind)
    if cache is not None and region is not None and kind == LT.BENCH_WWW_CACHE:
        # www-bench is one Worker with one record: a regional run would read the default region's record and be recorded under another region's name.
        raise LT.RegistryError(f"{kind} has no per-region deploy; drop --region {region}")
    if cache is None or region is None or kind not in BENCH_KINDS:
        return cache
    bench = LT.bench_object(region)
    proxy = kind == LT.BENCH_PROXY_CACHE
    worker = bench.get("proxyWorkerName" if proxy else "workerName")
    if not isinstance(worker, str):
        raise LT.RegistryError(
            f"regions.json bench of {region!r} names no {'proxyWorkerName' if proxy else 'workerName'}"
        )
    stem = "proxy-bench" if proxy else "bench"
    return dataclasses.replace(
        cache,
        label=f"{cache.label} {region}",
        record=(*cache.record[:-1], f"{stem}-{region}.json"),
        worker=worker,
        config=f"wrangler.bench-{region}.toml",
        remedy=cache.remedy + f" --region {region}",
    )


class RequestError(ValueError):
    """The request names something the registry or the plan refuses; nothing runs."""


@dataclasses.dataclass(frozen=True)
class Result:
    rc: int
    stdout: str
    stderr: str


def run_subprocess(
    argv: Sequence[str], cwd: pathlib.Path, timeout: int, env: Mapping[str, str] | None = None
) -> Result:
    """Run `argv` in `cwd` with no stdin; a timeout or a missing program is a non-zero Result, never an exception."""
    try:
        proc = subprocess.run(
            list(argv),
            cwd=str(cwd),
            env=None if env is None else dict(env),
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return Result(TIMEOUT_RC, "", f"timed out after {timeout}s\n")
    except OSError as exc:
        return Result(127, "", f"{exc}\n")
    return Result(proc.returncode, proc.stdout or "", proc.stderr or "")


def _lp6_owed(root: pathlib.Path, rel: str) -> frozenset[str]:
    """The targets LP6 says the finished plan `rel` still owes on this branch, read from `check_plan_live_proof.py --owed`, the gate's own judgement. Any answer but 0 with owed lines or 1 (77 when the gate cannot reach a merge-base, a failed control, a crash) raises RequestError: a door that cannot ask stays shut."""
    gate = root.joinpath(*LP_GATE)
    argv = [sys.executable, str(gate), "--root", str(root), "--owed", rel]
    result = run_subprocess(argv, root, OWED_TIMEOUT_S)
    if result.rc == OWED_NONE:
        return frozenset()
    found = [
        parts[2]
        for parts in (ln.split() for ln in result.stdout.splitlines())
        if len(parts) == 3 and parts[0] == "owed"
    ]
    if result.rc != 0 or not found:
        tail = (result.stderr.strip() or result.stdout.strip())[-600:]
        raise RequestError(
            f"cannot ask LP6 what {rel} owes: `{' '.join(argv[1:])}` exited {result.rc}"
            f"{' with no owed line' if result.rc == 0 else ''}; {tail or '(no output)'}"
        )
    return frozenset(found)


def asked_in_transcript(token: str, transcript: str | None) -> bool:
    """True when the `ASKED:` minute `token` matches an AskUserQuestion answer in `transcript`: `wl_checks._asked_in_transcript`, the one ASKED proof the push guard and the release gate share. No transcript proves nothing."""
    if not transcript:
        return False
    try:
        wl_checks = importlib.import_module("wl_checks")
    except ImportError as exc:
        raise RequestError(
            f"--vm-waived cannot be proven: wl_checks does not import ({exc})"
        ) from exc
    return bool(wl_checks._asked_in_transcript(token, transcript))


@dataclasses.dataclass
class World:
    """Everything the recorder reaches outside the process, replaceable in tests."""

    run: Callable[..., Result] = run_subprocess
    read_build: Callable[[pathlib.Path], str | None] = S.go_version_m
    admit: Callable[..., R.Verdict] = vm_tier.admit
    owed: Callable[[pathlib.Path, str], frozenset[str]] = _lp6_owed
    now: Callable[[], str] = lambda: datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    environ: Mapping[str, str] = dataclasses.field(default_factory=lambda: dict(os.environ))
    asked: Callable[[str, str | None], bool] = asked_in_transcript
    # The ledger rows a hostinger record reads for its `vm` row (`live_tier.vm_row_refusal`).
    ledger_rows: Callable[[pathlib.Path], list[dict[str, Any]]] = lambda path: [
        e.row for e in LT.read_ledger(path) if e.row is not None
    ]
    transcript: str | None = dataclasses.field(
        default_factory=lambda: os.environ.get(TRANSCRIPT_ENV)
    )


@dataclasses.dataclass(frozen=True)
class Request:
    plan: str
    box: str
    target: str
    check: str
    region: str | None = None
    machine: str | None = None
    by: str = ""
    vm_waived: str | None = None
    protected_stop_asked: str | None = None
    # The id of a VERIFIED row of the same (target, check, machine, region, head) whose steps this box shares (`--ran-by`, THE SHARED RUN).
    ran_by: str | None = None


@dataclasses.dataclass
class Outcome:
    status: str
    code: str
    message: str
    row: dict[str, Any] | None = None
    log_path: pathlib.Path | None = None
    written: bool = False
    ledger: pathlib.Path | None = None

    @property
    def exit_code(self) -> int:
        return EXIT_VERIFIED if self.status == R.VERIFIED else EXIT_REFUSED


@dataclasses.dataclass
class _Plan:
    rel: str
    touched: dict[str, list[str]]
    accept: LT.Accept


def _is_done_plan(rel: str) -> bool:
    """A plan file directly under `agent/plans/_done/`: the one finished folder whose plan can still owe a receipt (never `_removed/`, never a climb out)."""
    rest = rel[len(DONE_DIR) :]
    return rel.startswith(DONE_DIR) and rest.endswith(".md") and "/" not in rest and ".." not in rel


def _interim_homes(root: pathlib.Path, rel: str, text: str, target: str) -> list[str]:
    """The plans a `(moved <when> to <plan>) LP-<target>` note in `rel` names, read from the working text and from HEAD's (the note is replaced when the box comes back, and HEAD still holds it until that commit lands). A path whose plan has since moved to `_done/` is followed there."""
    head = S.make_git(root)(["show", f"HEAD:{rel}"]) or ""
    out: list[str] = []
    for m in MOVED_NOTE_RE.finditer(text + "\n" + head):
        if m.group(2) != target:
            continue
        home = m.group(1)
        if not (root / home).is_file():
            home = DONE_DIR + home.rsplit("/", 1)[-1]
        if home != rel and home not in out:
            out.append(home)
    return out


def _open_elsewhere(root: pathlib.Path, homes: Sequence[str], sig: str) -> str | None:
    """The first interim home that still holds box `sig` OPEN, or None. A box moved back into a `_done/` plan must leave the plan it was moved to: two open copies are two places it could be ticked.

    Only the plans a move note names are read, never every plan: box signatures are not unique across plans. A templated box (`LP-hostinger [live] Fresh hostinger receipt through --config eu-bench ...`) reads the same in eleven live plans on 2026-11-10, so a tree-wide scan refused every restore."""
    for home in homes:
        try:
            text = (root / home).read_text(encoding="utf-8")
        except OSError:
            continue
        if any(b.sig == sig and not b.done for b in D.plan_boxes(text)):
            return home
    return None


def _done_door(root: pathlib.Path, req: Request, world: World, header: Any, text: str) -> None:
    """Admit a finished `_done/` plan only for a target LP6 says it still owes, and only when the box is not still open in another plan; RequestError otherwise. The plan never moves: its box comes back byte-identical and is recorded and ticked in place (operator ruling #827dc647)."""
    rel = req.plan
    try:
        finished = header.status in D.finished_states()
    except ImportError:
        finished = False
    if not finished or req.target not in world.owed(root, rel):
        raise RequestError(
            f"{rel} is not a live plan, and no LP6 finding on this branch owes it a {req.target} receipt"
        )
    elsewhere = _open_elsewhere(root, _interim_homes(root, rel, text, req.target), req.box)
    if elsewhere is not None:
        raise RequestError(f"box {req.box} is still open in {elsewhere}; move it, do not copy it")


def _read_plan(root: pathlib.Path, req: Request, check: LT.Check, world: World) -> _Plan:
    rel = req.plan
    done = _is_done_plan(rel)
    if not (
        rel.startswith(PLANS_DIR)
        and rel.endswith(".md")
        and ("/_" not in rel or done)
        and ".." not in rel
    ):
        raise RequestError(f"--plan {rel!r} is not a live plan under {PLANS_DIR}")
    try:
        text = (root / rel).read_text(encoding="utf-8")
    except OSError as exc:
        raise RequestError(f"--plan {rel}: {exc}") from exc
    header = D.parse_header(text)
    if D.is_stub_header(header):
        raise RequestError(f"{rel} is a stub, not a live plan")
    if done:
        _done_door(root, req, world, header, text)
    else:
        try:
            finished = header.status in D.finished_states()
        except ImportError:
            finished = False
        if finished:
            raise RequestError(
                f"{rel} is finished (Status: {header.status}); a receipt closes an open box"
            )
    proof = header.live_proof
    declared_targets = tuple(proof.targets) if proof is not None else ()
    # A `vm` run proves a machine box first, so its plan declares the machine target (module docstring, THE PROOF ORDER), or the ops VMs themselves when they are all the plan asks for.
    vm_boxes = (LT.VM_TARGET, *LT.VM_FIRST_TARGETS)
    wants = vm_boxes if req.target == LT.VM_TARGET else (req.target,)
    if not set(wants) & set(declared_targets):
        declared = ", ".join(declared_targets) or "none"
        raise RequestError(
            f"{rel} declares Live-Proof targets {declared}, not {' or '.join(wants)}"
        )
    owns = header.owns
    touched = S.owns_surfaces(owns.globs) if owns is not None else {}
    box = next((b for b in D.plan_boxes(text) if b.sig == req.box), None)
    if box is None:
        raise RequestError(f"{rel} has no box with signature {req.box!r}")
    if box.done:
        raise RequestError(
            f"box {req.box} of {rel} is already ticked; a receipt is recorded before the tick"
        )
    accept = LT.accept_of(text, box.line)
    if accept is None:
        raise RequestError(
            f"box {req.box} of {rel} carries no `Accept: live-proof <target> <check-id> [args]` line"
        )
    if req.target == LT.VM_TARGET:
        # The machine box's own Accept line, or one that names the ops VMs, of the same check; a machine argument names a machine of that target, not an ops VM.
        if accept.target not in vm_boxes or accept.check != check.id:
            raise RequestError(
                f"box {req.box} accepts `{_accept_text(accept)}`; a {LT.VM_TARGET} run proves a box that accepts "
                f"`live-proof {'|'.join(vm_boxes)} {check.id}`"
            )
        return _Plan(rel, touched, accept)
    wanted = LT.Accept(req.target, check.id, tuple(LT.check_args(req.machine)))
    if accept != wanted:
        raise RequestError(
            f"box {req.box} accepts `{_accept_text(accept)}`, not `{_accept_text(wanted)}`"
        )
    return _Plan(rel, touched, accept)


def _accept_text(accept: LT.Accept) -> str:
    return " ".join(("live-proof", accept.target, accept.check, *accept.args))


def _by(req: Request, environ: Mapping[str, str]) -> str:
    by = (
        req.by
        or (environ.get("WORKLIST_SESSION_ID") or environ.get("CLAUDE_CODE_SESSION_ID") or "")[:8]
    )
    if not by or len(by) > BY_MAX or not all(c.isalnum() or c in "-_" for c in by):
        raise RequestError("--by <session prefix> is needed: the environment names no session")
    return by


class _Log:
    def __init__(self) -> None:
        self.parts: list[str] = []

    def add(self, text: str) -> None:
        self.parts.append(text if text.endswith("\n") else text + "\n")

    def run(self, label: str, argv: Sequence[str], result: Result) -> None:
        self.add(f"$ [{label}] {' '.join(argv)}")
        if result.stdout:
            self.add(result.stdout)
        if result.stderr:
            self.add(result.stderr)
        self.add(f"# rc={result.rc}")

    def text(self, environ: Mapping[str, str]) -> str:
        return secrets.redact_env("".join(self.parts), environ)


def _json_object(text: str) -> dict[str, Any] | None:
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end < start:
        return None
    try:
        parsed = json.loads(text[start : end + 1])
    except ValueError:
        return None
    return parsed if isinstance(parsed, dict) else None


def _remote_hash(text: str) -> str:
    found = [ln.strip() for ln in text.splitlines() if _SHA256.match(ln.strip())]
    return found[-1] if found else ""


@dataclasses.dataclass
class _Run:
    """The mutable state of one record run."""

    req: Request
    check: LT.Check
    surfaces: list[str]
    ident: dict[str, Any]
    log: _Log
    deploy: dict[str, Any]
    argv: list[list[str]] = dataclasses.field(default_factory=list)
    rc: int | None = None
    ladder: dict[str, Any] = dataclasses.field(default_factory=lambda: {"vm": None})
    started: float = dataclasses.field(default_factory=time.monotonic)
    # The VERIFIED row whose steps this run shares (`_share`), or None, and that row's deploy.
    ran_by: str | None = None
    shared_deploy: dict[str, Any] | None = None


# The stored Cloudflare token names a deploy profile binds, in `cf_auth.resolve`'s order.
STORED_TOKENS = ("CF_JOB_TOKEN", "CF_MANAGEMENT_TOKEN")


def _wrangler_env(environ: Mapping[str, str]) -> dict[str, str] | None:
    """The environment for a wrangler read: an API token, else the Global API Key pair. None when neither is there.

    The token is `CLOUDFLARE_API_TOKEN`, else the stored names `cf_auth.resolve` takes in its order (`CF_JOB_TOKEN`, then `CF_MANAGEMENT_TOKEN`), exported to wrangler as `CLOUDFLARE_API_TOKEN`: the deploy-bench-<region> profile binds its cf-job token as `CF_JOB_TOKEN` only (PLAN-cf-token-hardening B5), so a read that knew only the first name refused every bench the same cycle had deployed and recorded (2026-12-06)."""
    env = dict(environ)
    stored = next((environ[n] for n in STORED_TOKENS if environ.get(n)), None)
    if environ.get("CLOUDFLARE_API_TOKEN"):
        pass
    elif stored:
        env["CLOUDFLARE_API_TOKEN"] = stored
    elif environ.get("CF_GLOBAL_API_KEY") and environ.get("CF_EMAIL"):
        env["CLOUDFLARE_API_KEY"] = environ["CF_GLOBAL_API_KEY"]
        env["CLOUDFLARE_EMAIL"] = environ["CF_EMAIL"]
    else:
        return None
    env.setdefault("CLOUDFLARE_ACCOUNT_ID", cf_auth.DEFAULT_ACCOUNT_ID)
    return env


def _live_version(root: pathlib.Path, cache: DeployCache, world: World, log_: _Log) -> str | None:
    """The version wrangler reports serving 100% on the cache's Worker; None when it cannot be read, which the caller refuses."""
    env = _wrangler_env(world.environ)
    argv = deploy_record.deployments_argv(cache.config)
    if env is None:
        log_.add(
            "# no Cloudflare credentials for the wrangler read (CLOUDFLARE_API_TOKEN, CF_JOB_TOKEN, CF_MANAGEMENT_TOKEN or CF_GLOBAL_API_KEY + CF_EMAIL)"
        )
        return None
    result = world.run(argv, root.joinpath(*cache.worker_dir), LT.DEFAULT_TIMEOUT_S, env)
    log_.run("confirm", argv, result)
    if result.rc != 0:
        return None
    parsed, version = deploy_record.parse_deployed_version(result.stdout)
    return version if parsed else None


def _record_root(
    root: pathlib.Path, cache: DeployCache, ledger_root: pathlib.Path | None
) -> pathlib.Path:
    """The checkout whose `.ci/cache` holds `cache`'s record: the bench account record is written by `deploy_bench` in the ledger root (`deploy_bench.record_home`), so a proof-tree run reads it there; the proxy and www records stay in the tree that deployed."""
    return ledger_root if ledger_root is not None and cache.in_ledger_root else root


def _cache_record(
    root: pathlib.Path,
    cache: DeployCache,
    run: _Run,
    record_root: pathlib.Path | None = None,
) -> str | None:
    """Fill run.deploy from the cache's deploy record (its head and its surface digest) and judge it by `live_tier.admit_deploy_record`; the refusal message, or None."""
    rel = "/".join(cache.record)
    try:
        record = json.loads(
            (record_root or root).joinpath(*cache.record).read_text(encoding="utf-8")
        )
    except (OSError, ValueError) as exc:
        return f"no {cache.label} deploy record at {rel} ({exc.__class__.__name__}); {cache.remedy}"
    if not isinstance(record, dict):
        return f"the {cache.label} deploy record is not an object"
    worker = record.get("worker", cache.worker)
    if worker != cache.worker:
        return (
            f"the {cache.label} deploy record at {rel} names Worker {worker!r}, not {cache.worker}"
        )
    run.deploy["version_id"] = record.get("version_id")
    run.deploy["deployed_head"] = record.get("head")
    run.deploy["inputs"] = record.get("inputs")
    head = run.ident["head"]
    verdict = LT.admit_deploy_record(root, record, cache.surfaces, head)
    if verdict.ok:
        run.log.add(f"# {cache.label} deploy record admitted ({verdict.code}): {verdict.message}")
        return None
    if verdict.code in R.REFUSAL_CODES:
        return f"the {cache.label} deploy was cut from an unclean tree ({verdict.code}: {verdict.message})"
    return f"{cache.label} serves a deploy cut from {str(record.get('head'))[:12]}, not the head {head[:12]} ({verdict.code}: {verdict.message})"


def _bench_login_needed(argv: Sequence[str], result: Result) -> bool:
    """True when a bench rdc step (any region's config) failed because its login is bound to another IP address, or absent."""
    return (
        result.rc != 0
        and login_bench.targets_config(argv)
        and login_bench.login_needed(result.stdout + result.stderr)
    )


def _relogin_and_retry(
    root: pathlib.Path,
    world: World,
    log_: _Log,
    label: str,
    item: LT.Run,
    failed: Result,
    step_env: Mapping[str, str] | None = None,
) -> Result:
    """Run `npm run login:bench` once for the step's bench region (agent-allowed, idempotent; operator order 2026-10-30) and rerun the step; the failed answer stands when the login fails."""

    def run_login(argv: list[str]) -> Result:
        login = world.run(argv, root, LOGIN_TIMEOUT_S, None)
        log_.run("login-bench", argv, login)
        return login

    ok, reason = login_bench.relogin_once(
        item.argv, run_login, lambda t: log_.add(f"# {t}, then retrying {label}")
    )
    if not ok:
        text, _ = login_bench.remedy_for(
            login_bench.config_region(item.argv) or login_bench.DEFAULT_REGION
        )
        log_.add(f"# `{text}`: {reason}; {label} is not retried")
        return failed
    retried = world.run(item.argv, root, item.step.timeout_s, step_env)
    log_.run(label + " (retry after login:bench)", item.argv, retried)
    return retried


def _stale_binary(answer: dict[str, Any] | None) -> Any:
    """`stale_binary` from a `machine status -o json` answer: the CLI nests it under `data` (`{"success":..., "data": {..., "stale_binary": [...]}}`); a top-level key is still read. None when neither carries it."""
    if answer is None:
        return None
    data = answer.get("data")
    if isinstance(data, dict) and "stale_binary" in data:
        return data["stale_binary"]
    return answer.get("stale_binary")


def _stale_text(stale: Any) -> str:
    """The refusal text for a stale_binary answer that is not []: the count and the units when it is a list."""
    if not isinstance(stale, list):
        return f"stale_binary is {json.dumps(stale)}, not []"
    # An entry with none of unit, exe or pid is named by its own JSON, never by the string "None".
    units = sorted(
        {
            str(e.get("unit") or e.get("exe") or e.get("pid") or json.dumps(e, sort_keys=True))
            for e in stale
            if isinstance(e, dict)
        }
    )
    return f"stale_binary lists {len(stale)} process(es) still running a replaced renet, not []: {', '.join(units) or json.dumps(stale)}"


def _docker_daemons_only(stale: Any) -> bool:
    """Whether a non-empty stale_binary list names per-repo docker daemon units alone (DOCKER_UNIT_RE)."""
    return (
        isinstance(stale, list)
        and bool(stale)
        and all(
            isinstance(e, dict) and DOCKER_UNIT_RE.match(str(e.get("unit") or "")) for e in stale
        )
    )


def _guard_refusal(result: Result) -> str:
    """The bench production guard's refusal when it is the only broken claim of a failed step's output (every `BROKEN` line names BENCH_GUARD_MARK), else "". A step with any other broken claim, or none, failed on its own."""
    broken = []
    for line in f"{result.stdout}\n{result.stderr}".splitlines():
        m = BROKEN_RE.match(line.strip())
        if m:
            broken.append(m.group(1).strip())
    if broken and all(BENCH_GUARD_MARK in b for b in broken):
        return "; ".join(broken)
    return ""


def _step_refusal(
    run: _Run, step: LT.Step, machine: str | None, result: Result
) -> tuple[str, str, str] | None:
    """(status, code, message) when a step's answer refuses the run, else None. Two refusals are HELD (CODE_HELD), not FAILED or not-live: a failed step whose only broken claim is the bench production guard's refusal (the step line names the guard), and a stale_binary list of per-repo docker daemons alone (their cure, `restart-services --include-docker`, interrupts every repo's containers and is never run unasked)."""
    where = f"step {step.id}" + (f" on {machine}" if machine else "")
    if result.rc != 0:
        guard = _guard_refusal(result)
        if guard:
            return (
                R.NOT_VERIFIED,
                CODE_HELD,
                f"{where} exited {result.rc}: held by the bench production guard {BENCH_GUARD_MARK}: {guard}",
            )
        return R.FAILED, CODE_FAILED, f"{where} exited {result.rc}"
    if step.expect == LT.EXPECT_STALE_BINARY_EMPTY:
        stale = _stale_binary(_json_object(result.stdout))
        if _docker_daemons_only(stale):
            cure = f"rdc machine restart-services {machine or '<machine>'} --include-docker"
            message = (
                f"{where}: docker daemons run the replaced renet; restart-services --include-docker needed "
                f"(`{cure}` interrupts every repo's containers, so it is not run here): {_stale_text(stale)}"
            )
            return R.NOT_VERIFIED, CODE_HELD, message
        if stale != []:
            return R.NOT_VERIFIED, R.NOT_LIVE, f"{where}: {_stale_text(stale)}"
    elif step.expect == LT.EXPECT_RENET_HASH:
        local = (run.ident.get("renet") or {}).get("sha256") or ""
        remote = _remote_hash(result.stdout)
        if not local or remote != local:
            return (
                R.NOT_VERIFIED,
                R.NOT_LIVE,
                f"{where}: the remote renet hash {remote[:12] or '<none>'} is not the local {local[:12] or '<none>'}",
            )
    return None


def _refuse(
    run: _Run, root: pathlib.Path, world: World, status: str, code: str, message: str
) -> Outcome:
    run.log.add(f"# {status} {code}: {message}")
    row, text = _compose(run, world, status)
    path = _keep_log(root, row, text)
    return Outcome(status, code, message, row, path)


def _compose(run: _Run, world: World, status: str) -> tuple[dict[str, Any], str]:
    """The row of the run so far and its scrubbed log; the row carries the log's digest, and its id names the log."""
    text = run.log.text(world.environ)
    body = {
        "at": world.now(),
        "by": run.req.by,
        "plan": run.req.plan,
        "box": run.req.box,
        "target": run.req.target,
        "region": run.req.region,
        "deploy": dict(run.deploy),
        "check": {
            "id": run.check.id,
            "args": LT.check_args(run.req.machine),
            "argv": run.argv,
            "rc": run.rc,
            "duration_s": round(time.monotonic() - run.started, 1),
            "log_sha256": LT.log_digest(text),
            "tail": LT.tail_of(text),
        },
        "ladder": dict(run.ladder),
    }
    if run.ran_by is not None:
        body["ran_by"] = run.ran_by
    return LT.build_row(run.ident, status, **body), text


def _keep_log(root: pathlib.Path, row: dict[str, Any], text: str) -> pathlib.Path:
    path = LT.log_path(root, row["id"])
    R.write_atomic(path, text)
    return path


def _identity(
    root: pathlib.Path, check: LT.Check, req: Request, names: list[str], world: World, log_: _Log
) -> dict[str, Any]:
    def rebuild() -> None:
        argv = LT.rebuild_argv(check, req.target, req.region)
        log_.run("rebuild", argv, world.run(argv, root, LT.DEFAULT_TIMEOUT_S, None))

    def renet(r: pathlib.Path) -> dict[str, Any]:
        return S.renet_identity(
            r, read_build=world.read_build, rebuild=rebuild if check.rebuild else None
        )

    ident = R.identity(root, names, renet=renet)
    if check.deploy == LT.RENET_HASH and ident.get("renet") is None:
        got = renet(root)
        ident["renet"] = {k: got.get(k) for k in ("built", "modified", "sha256")}
    return ident


def _validate_request(req: Request, checks: dict[str, LT.Check]) -> LT.Check:
    check = checks.get(req.check)
    if check is None:
        raise RequestError(
            f"check {req.check!r} is not in tiers.live.checks ({', '.join(sorted(checks))})"
        )
    if req.region is not None and req.region not in LT.REGIONS:
        raise RequestError(f"--region {req.region!r} is not one of {', '.join(LT.REGIONS)}")
    try:
        LT.expand(check, req.target, req.machine, req.region)
        # A regional bench row with no Worker name is refused here, with the rest of the request, never at the deploy-cache read after the plan is loaded.
        cache_for(check.deploy, req.region)
    except LT.RegistryError as exc:
        raise RequestError(str(exc)) from exc
    return check


def _check_waiver(req: Request, world: World) -> None:
    """Refuse a `--vm-waived` token that is not the minute shape or that no operator answer in the transcript proves; RequestError before anything runs."""
    token = req.vm_waived
    if token is None:
        return
    if not LT.WAIVED_RE.fullmatch(token):
        raise RequestError(f"--vm-waived {token!r} is not ASKED:<YYYY-MM-DDTHH:MM>Z")
    if not world.asked(token, world.transcript):
        where = (
            f"the transcript {world.transcript}"
            if world.transcript
            else f"no transcript (pass --transcript <path> or set ${TRANSCRIPT_ENV})"
        )
        raise RequestError(
            f"--vm-waived {token} matches no AskUserQuestion answer in {where}; the ladder is not waived"
        )


def _stop_asked_env(req: Request, world: World) -> dict[str, str] | None:
    """The environment of the check's steps under the fresh-answer override (operator ruling ASKED:2026-12-13T08:02Z), or None to run them as before (inheriting this process's). RequestError before anything runs when the answer cannot admit a stop.

    A bench signer (`signer-bench-*`) needs no answer: the standing operator ruling `bench_production.STANDING_STOP_RULING` (ASKED:2026-12-16T08:40Z) admits its stop and its region cut whenever its declared machines are clear of their scheduled backups, so a bench check runs with neither the flag nor the variable, and a backup-window refusal is held (`BENCH_GUARD_MARK`), not red. The flag stays accepted, for the fresh-answer path any other signer name keeps (every such name is a production signer the lab refuses, so it admits nothing today).

    `--protected-stop-asked` must have the minute shape, be at most a day old (`bench_production.asked_age_refusal` at `world.now`) and match an AskUserQuestion answer in the transcript (`world.asked`, as `--vm-waived`); its steps then run with `bench_production.STOP_ASKED_ENV` set to it. Without the flag, an answer already in the environment (the proof cycle's `--protected-stop-asked` exports it) is checked for shape and age only, since the proof proves it against the session transcript itself, and the steps inherit it. With neither, nothing changes: the guard judges the stop under the standing ruling.

    The standing ruling (`bench_production.load_standing`) skips the age limit and the transcript match of a given answer; the future-minute check stays, and the stop itself is still judged by `deploy_signer.stop_refusal`."""
    token = req.protected_stop_asked
    inherited = world.environ.get(bench_production.STOP_ASKED_ENV, "").strip()
    if token is None and not inherited:
        return None
    given = token if token is not None else inherited
    flag = "--protected-stop-asked" if token is not None else f"${bench_production.STOP_ASKED_ENV}"
    now = datetime.strptime(world.now(), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC).timestamp()
    signer = bench_production.SIGNER_PREFIX + (req.region or login_bench.DEFAULT_REGION)
    try:
        standing = bench_production.load_standing()
    except bench_production.ProductionRefusalError as exc:
        raise RequestError(f"{flag}: {exc}") from None
    why = bench_production.asked_age_refusal(given, now, signer=signer, standing=standing)
    if why:
        raise RequestError(f"{flag}: {why}")
    if token is None:
        return None
    held = bench_production.standing_ruling(signer, token, standing) is not None
    if not held and not world.asked(token, world.transcript):
        where = (
            f"the transcript {world.transcript}"
            if world.transcript
            else f"no transcript (pass --transcript <path> or set ${TRANSCRIPT_ENV})"
        )
        raise RequestError(
            f"--protected-stop-asked {token} matches no AskUserQuestion answer in {where}; no protected signer is stopped"
        )
    return {**world.environ, bench_production.STOP_ASKED_ENV: token}


def record(
    root: pathlib.Path,
    req: Request,
    *,
    write: bool = False,
    world: World | None = None,
    checks: dict[str, LT.Check] | None = None,
    ledger_root: pathlib.Path | None = None,
) -> Outcome:
    """Run one live check and judge it; see the module docstring. RequestError before anything runs. `ledger_root` names the checkout whose ledger a `write` appends to (the module docstring's proof tree)."""
    world = world or World()
    checks = LT.registry() if checks is None else checks
    check = _validate_request(req, checks)
    if ledger_root is not None:
        why = ledger_root_refusal(root, ledger_root)
        if why is not None:
            raise RequestError(why)
    _check_waiver(req, world)
    step_env = _stop_asked_env(req, world)
    plan = _read_plan(root, req, check, world)
    req = dataclasses.replace(req, by=_by(req, world.environ))
    names = LT.row_surfaces(plan.touched, check, req.target)
    if not names:
        raise RequestError(
            f"{req.plan} touches {sorted(plan.touched) or 'no surface'}; check {check.id} covers "
            f"{sorted(check.surfaces)} and none of them is both touched and admissible on {req.target}"
        )
    log_ = _Log()
    log_.add(
        f"# live-proof {req.plan} box {req.box} target {req.target} check {check.id} surfaces {','.join(names)}"
    )
    ident = _identity(root, check, req, names, world, log_)
    cache = cache_for(check.deploy, req.region)
    deploy = {
        "surface": LT.DEPLOY_SURFACE[check.deploy],
        "worker": cache.worker if cache is not None else None,
        "version_id": None,
        "source": None,
        "deployed_head": None,
        "confirmed_live": False,
    }
    if req.protected_stop_asked:
        log_.add(
            f"# protected signer stop asked {req.protected_stop_asked}: a fresh answer for a non-bench signer; a bench signer stops under the standing ruling {bench_production.STANDING_STOP_RULING}, clear of the scheduled backups"
        )
    run = _Run(req, check, names, ident, log_, deploy)
    refused = R.identity_refusal(ident, LT.judge_surfaces(names, check))
    if refused is not None:
        return _refuse(run, root, world, R.NOT_VERIFIED, refused.code, refused.message)
    # A VM-free bench box and a `vm` run are charged no VM phase (live_tier PROOF ORDER).
    phases = LT.ladder_phases(names, check, req.target)
    if phases:
        verdict = world.admit(
            root,
            ident["tree"],
            S.inputs(root, ident["tree"]),
            phases,
            inputs_by=S.inputs_by(root, ident["tree"]),
            product_only=True,
        )
        if not verdict.ok:
            message = f"no VM receipt admits the head tree ({verdict.code}: {verdict.message})"
            if phases - S.phases_for(names):
                message += (
                    f"; check {check.id} needs a VM receipt that ran the "
                    f"{', '.join(sorted(phases - S.phases_for(names)))} phase: a full `npm run vm:check` runs every phase"
                )
            if req.vm_waived is None:
                return _refuse(run, root, world, R.NOT_VERIFIED, CODE_LADDER, message)
            log_.add(
                f"# ladder waived {req.vm_waived}: {message}; owed: a VERIFIED vm:check for tree {ident['tree']} or a descendant"
            )
            run.ladder = {"vm": None, "waived": req.vm_waived, "head_tree": ident["tree"]}
        else:
            run.ladder = {"vm": (verdict.receipt or {}).get("runId")}
            if verdict.code == vm_tier.INSTRUMENT_STALE:
                # Only drill scripts moved since the admitting run: the row stands, and the merge still owes a full run.
                log_.add(f"# ladder {verdict.code}: {verdict.message}")
                run.ladder[vm_tier.INSTRUMENT_STALE] = True
    if req.target in LT.VM_FIRST_TARGETS:
        ledger = LT.ledger_path(ledger_root if ledger_root is not None else root)
        found, why = LT.vm_row_refusal(
            root,
            world.ledger_rows(ledger),
            check,
            names,
            ident["head"],
            ident["tree"],
            LT.vm_row_command(req.plan, req.box, check.id),
        )
        if found is not None:
            run.ladder["vm_row"] = found
        elif req.vm_waived is None:
            return _refuse(run, root, world, R.NOT_VERIFIED, CODE_VM_FIRST, str(why))
        else:
            log_.add(f"# vm row waived {req.vm_waived}: {why}")
            run.ladder["vm_row_waived"] = req.vm_waived
    if cache is not None:
        deploy["source"] = check.deploy
        why = _cache_record(root, cache, run, _record_root(root, cache, ledger_root))
        if why is not None:
            return _refuse(run, root, world, R.NOT_VERIFIED, R.NOT_LIVE, why)
    if req.ran_by is not None:
        why = _share(run, root, world, ledger_root)
        if why is not None:
            return _refuse(run, root, world, R.NOT_VERIFIED, CODE_RAN_BY, why)
        # The live side is read per box: a deploy that moved after the shared run is not live for this one.
        why = _confirm(root, run, world)
        if why is not None:
            return _refuse(run, root, world, R.NOT_VERIFIED, R.NOT_LIVE, why)
        first = (run.shared_deploy or {}).get("version_id")
        if run.deploy.get("version_id") != first:
            why = "--ran-by %s ran against deploy %s, and this box confirms %s" % (
                run.ran_by,
                first,
                run.deploy.get("version_id"),
            )
            return _refuse(run, root, world, R.NOT_VERIFIED, CODE_RAN_BY, why)
        return _judge_and_write(run, root, world, write, ledger_root)
    relogged = False
    items = LT.expand(check, req.target, req.machine, req.region)
    # The do-not-touch list is read for every step before the first one runs, so a refused check leaves nothing half done.
    clock = datetime.fromisoformat(world.now())
    for item in items:
        why = protected.refusal(item.argv, clock)
        if why:
            return _refuse(
                run, root, world, R.NOT_VERIFIED, CODE_HELD, f"step {item.step.id}: {why}"
            )
    for item in items:
        label = item.step.id + (f"@{item.machine}" if item.machine else "")
        result = world.run(item.argv, root, item.step.timeout_s, step_env)
        log_.run(label, item.argv, result)
        if not relogged and _bench_login_needed(item.argv, result):
            relogged = True
            result = _relogin_and_retry(root, world, log_, label, item, result, step_env)
        run.argv.append(list(item.argv))
        run.rc = result.rc
        stop = _step_refusal(run, item.step, item.machine, result)
        if stop is not None:
            status, code, message = stop
            if _bench_login_needed(item.argv, result):
                where = login_bench.config_region(item.argv) or login_bench.DEFAULT_REGION
                text, _ = login_bench.remedy_for(where)
                message += f"; the {where}-bench login still needs `{text}` (an agent's own step, never the operator's)"
            return _refuse(run, root, world, status, code, message)
    why = _confirm(root, run, world)
    if why is not None:
        return _refuse(run, root, world, R.NOT_VERIFIED, R.NOT_LIVE, why)
    return _judge_and_write(run, root, world, write, ledger_root)


def _share(
    run: _Run, root: pathlib.Path, world: World, ledger_root: pathlib.Path | None
) -> str | None:
    """THE SHARED RUN: take the steps, rc and confirmed deploy of the VERIFIED row `run.req.ran_by` instead of running the steps again; the refusal, or None. That row must sit in the ledger this run appends to and have this run's target, check, machine arguments, region and head; the row this run writes names it as `ran_by`."""
    rid = run.req.ran_by
    ledger = LT.ledger_path(ledger_root if ledger_root is not None else root)
    first = next((r for r in world.ledger_rows(ledger) if r.get("id") == rid), None)
    if first is None:
        return f"--ran-by {rid} names no row of {ledger}"
    if first.get("status") != R.VERIFIED:
        return f"--ran-by {rid} is {first.get('status')}, and only a VERIFIED run is shared"
    want = {
        "target": run.req.target,
        "check": run.check.id,
        "args": LT.check_args(run.req.machine),
        "region": run.req.region,
        "head": run.ident["head"],
    }
    have = {
        "target": first.get("target"),
        "check": (first.get("check") or {}).get("id"),
        "args": (first.get("check") or {}).get("args"),
        "region": first.get("region"),
        "head": first.get("head"),
    }
    moved = [k for k in want if want[k] != have[k]]
    if moved:
        return "--ran-by %s ran another %s (%s), so its steps are not this box's" % (
            rid,
            "/".join(moved),
            ", ".join(f"{k} {have[k]!r} not {want[k]!r}" for k in moved),
        )
    run.argv = [list(a) for a in (first.get("check") or {}).get("argv") or []]
    run.rc = (first.get("check") or {}).get("rc")
    run.shared_deploy = dict(first.get("deploy") or {})
    run.ran_by = rid
    run.log.add(
        f"# ran_by {rid}: the steps ran once for this target, check, machine, region and head; not run again"
    )
    return None


def _confirm(root: pathlib.Path, run: _Run, world: World) -> str | None:
    """Set deploy.confirmed_live from the live side; the refusal message, or None."""
    kind = run.check.deploy
    head = run.ident["head"]
    cache = cache_for(kind, run.req.region)
    if cache is not None:
        live = _live_version(root, cache, world, run.log)
        if not live or live != run.deploy["version_id"]:
            return f"{cache.label} serves version {live or '<unknown>'}, not the recorded {run.deploy['version_id']}"
    elif kind == LT.RENET_HASH:
        renet = run.ident.get("renet") or {}
        run.deploy.update(
            version_id=f"renet:{renet.get('built')}@sha256:{renet.get('sha256')}",
            source=f"rdc:{LT.target_entry(run.req.target, run.req.region).get('config')}",
            deployed_head=head,
        )
    elif kind == LT.TREE:
        run.deploy.update(version_id=f"cli:{head}", source="tree", deployed_head=head)
    elif kind == LT.TOOLING:
        run.deploy.update(version_id=f"tooling:{head}", source="tree", deployed_head=head)
    else:
        return f"check {run.check.id} has no deploy record tying the served version to a console head (deploy {kind})"
    run.deploy["confirmed_live"] = True
    return None


def ledger_root_refusal(root: pathlib.Path, ledger_root: pathlib.Path) -> str | None:
    """Why `ledger_root` may not take the row a run from `root` records, or None: it must be the top of a git checkout that is not a lease and whose HEAD contains `root`'s HEAD (the snapshot)."""
    git = S.make_git(ledger_root) if ledger_root.is_dir() else None
    top = (git(["rev-parse", "--show-toplevel"]) or "").strip() if git else ""
    if git is None or not top:
        return f"--ledger-root {ledger_root} is not a git checkout"
    if pathlib.Path(top).resolve() != ledger_root.resolve():
        return f"--ledger-root {ledger_root} is not the top of its checkout ({top}); name the checkout itself"
    if wl_core.lease_main(ledger_root) is not None:
        return f"--ledger-root {ledger_root} is a lease; the ledger a proof tree records into is the main checkout's"
    snap = (S.make_git(root)(["rev-parse", "HEAD"]) or "").strip()
    if not snap or git(["merge-base", "--is-ancestor", snap, "HEAD"]) is None:
        return (
            f"--ledger-root {ledger_root} does not contain the snapshot head {snap[:12] or '<unreadable>'} "
            "at its HEAD, so no tick there could ever be judged to descend from this row"
        )
    return None


def _judge_and_write(
    run: _Run,
    root: pathlib.Path,
    world: World,
    write: bool,
    ledger_root: pathlib.Path | None = None,
) -> Outcome:
    row, text = _compose(run, world, R.VERIFIED)
    shapes = LT.secret_shapes(R.canonical(row))
    if shapes:
        return _refuse(
            run,
            root,
            world,
            R.NOT_VERIFIED,
            CODE_LEAK,
            f"the row carries a secret shape ({', '.join(shapes)})",
        )
    try:
        deploy_record.refuse_secret_values(row)
    except deploy_record.RecordError as exc:
        return _refuse(run, root, world, R.NOT_VERIFIED, CODE_LEAK, str(exc))
    problems = LT.validate_row(row, checks={run.check.id: run.check}, root=root)
    if problems:
        return _refuse(run, root, world, R.NOT_VERIFIED, "invalid-row", "; ".join(problems))
    path = _keep_log(root, row, text)
    written = False
    ledger = None
    if write:
        home = root if ledger_root is None else ledger_root
        ledger = LT.ledger_path(home)
        ledger.parent.mkdir(parents=True, exist_ok=True)
        # The lock is the ledger root's own, so this append and every recorder there serialise; the log is kept beside that ledger too.
        lock = path if home.resolve() == root.resolve() else _keep_log(home, row, text)
        jsonl_append.append_lines(ledger, lock.parent / "ledger.lock", [row])
        written = True
    message = f"VERIFIED {row['id']}"
    waived = run.ladder.get("waived")
    if waived:
        message += f" (VM ladder waived {waived}; owed: a VERIFIED vm:check for tree {row['tree'][:12]} or a descendant)"
    return Outcome(R.VERIFIED, "ok", message, row, path, written, ledger)


# ----------------------------------------------------------------------------- verify


def _base(root: pathlib.Path) -> str:
    """merge-base(HEAD, origin/main), else main: the start of the branch whose patch-ids map a rewritten head."""
    git = S.make_git(root)
    for ref in ("origin/main", "main"):
        got = (git(["merge-base", "HEAD", ref]) or "").strip()
        if got:
            return got
    return ""


def _basename(rel: str) -> str:
    """A plan's identity across its folders: a row recorded at `agent/plans/` or `agent/plans/_done/` names the same plan, as check_plan_live_proof.matching_rows reads it."""
    return rel.rsplit("/", 1)[-1]


def verify(
    root: pathlib.Path,
    plan: str | None = None,
    checks: dict[str, LT.Check] | None = None,
    successor_of: Callable[[str], str | None] | None = None,
) -> tuple[int, list[str]]:
    """(exit code, report lines) of `validate_row` over the ledger rows (of `plan` when given).

    A head a rebase rewrote is re-resolved through `successor_of`, by default the review-record map `check_plan_live_proof` uses (`rediacc_ci.review.successor`), built on first use.
    """
    checks = LT.registry() if checks is None else checks
    if successor_of is None:
        successor_of = SUCC.lazy_successor_of(
            str(root), _base(root), importlib.import_module("wl_planrec")
        )
    lines: list[str] = []
    bad = 0
    judged = 0
    for entry in LT.read_ledger(LT.ledger_path(root)):
        if entry.row is None:
            bad += 1
            lines.append(f"INVALID line {entry.lineno}: {entry.error}")
            continue
        if plan is not None and _basename(str(entry.row.get("plan") or "")) != _basename(plan):
            continue
        judged += 1
        problems = LT.validate_row(entry.row, checks=checks, root=root, successor_of=successor_of)
        name = f"{entry.row.get('id')} {entry.row.get('plan')} {entry.row.get('target')} {(entry.row.get('check') or {}).get('id')}"
        if problems:
            bad += 1
            lines.append(f"INVALID line {entry.lineno} {name}: " + "; ".join(problems))
        else:
            waived = (entry.row.get("ladder") or {}).get("waived")
            mark = f" vm=waived:{waived}" if waived else ""
            lines.append(f"ok {name} v={(entry.row.get('deploy') or {}).get('version_id')}{mark}")
    lines.append(f"{judged} row(s) judged, {bad} invalid")
    if plan is not None and judged == 0:
        lines.append(f"no receipt row for {plan}")
        return EXIT_REFUSED, lines
    return (EXIT_REFUSED if bad else EXIT_VERIFIED), lines


# ----------------------------------------------------------------------------- command line


def _profile_for(check: LT.Check | None, environ: Mapping[str, str]) -> str | None:
    """The Bitwarden profile to re-execute under for the check's wrangler read: its deploy script's, unless it is already bound or credentials are present. None for a kind with no read."""
    cache = CACHES.get(check.deploy) if check is not None else None
    if cache is None:
        return None
    if cache.profile in (environ.get("REDIACC_BWS_PROFILES") or "").split(","):
        return None
    return cache.profile if _wrangler_env(environ) is None else None


def _reexec_under_profile(argv: list[str], profile: str) -> int:
    env = dict(os.environ)
    ci = str(paths.repo_root() / ".ci")
    env["PYTHONPATH"] = ci + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    return subprocess.run(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "exec",
            "--profile",
            profile,
            "--",
            sys.executable,
            "-m",
            "rediacc_ci.ops.live_proof",
            *argv,
        ],
        env=env,
        check=False,
    ).returncode


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="live_proof", description=__doc__.split("\n\n", 1)[0])
    sub = parser.add_subparsers(dest="verb", required=True)
    rec = sub.add_parser(
        "record", help="run one registry check and judge it (dry run unless --write)"
    )
    rec.add_argument("--plan", required=True)
    rec.add_argument("--box", required=True, help="the LP box's signature")
    rec.add_argument("--target", required=True, choices=sorted(S.MAP.live.get("targets") or {}))
    rec.add_argument("--check", required=True)
    rec.add_argument(
        "--region", default=None, help="a regions.json region (checked in _validate_request)"
    )
    rec.add_argument(
        "--machine", default=None, help="narrow a per-machine check to one registry alias"
    )
    rec.add_argument(
        "--by", default="", help="session prefix (default: the environment's session id)"
    )
    rec.add_argument(
        "--vm-waived",
        default=None,
        metavar="ASKED:<YYYY-MM-DDTHH:MM>Z",
        help="go on when no VM receipt admits the head tree, on a proven operator answer; the row records the waiver",
    )
    rec.add_argument(
        "--protected-stop-asked",
        default=None,
        metavar="ASKED:<YYYY-MM-DDTHH:MM>Z",
        help="not needed for a bench signer: the standing operator ruling ASKED:2026-12-16T08:40Z "
        "admits a declared bench signer's stop and region cut whenever its machines are clear of "
        "their scheduled backups. Kept for the fresh-answer path of any other signer name (at "
        "most a day old, proven in the transcript); a production signer is never stopped",
    )
    rec.add_argument(
        "--transcript",
        default=None,
        help=f"the lead transcript --vm-waived and --protected-stop-asked are proven against (default: ${TRANSCRIPT_ENV})",
    )
    rec.add_argument("--write", action="store_true", help="append a VERIFIED row to the ledger")
    rec.add_argument(
        "--ledger-root",
        type=pathlib.Path,
        default=None,
        metavar="<main checkout>",
        help="append the row to this checkout's ledger under its lock (the proof tree's record); the row's tree and head stay this tree's",
    )
    rec.add_argument(
        "--ran-by",
        default=None,
        metavar="<row id>",
        help="share the steps of this VERIFIED row of the same target, check, machine, region and head: every per-box check runs, the steps do not, and the row names it as ran_by",
    )
    ver = sub.add_parser("verify", help="judge the ledger rows")
    ver.add_argument("--plan", default=None)
    return parser


def lease_refusal(root, argv):
    """Why a run may not start from `root`, or None. `verify` runs no step and writes nothing; `record` runs live checks and appends to the ledger only with `--write`. Judged before the arguments, so an arg error in a main checkout proves the refusal let it through."""
    if argv[:1] == ["verify"] or {"-h", "--help"}.intersection(argv):
        return None
    main_tree = wl_core.lease_main(root)
    if main_tree is None:
        return None
    return (
        "live_proof: REFUSED: %s is a lease of %s, and live proof runs only in the main checkout at landing: its identity is that tree's head and its ledger is that tree's. Land the commits, then run record in %s. verify stays allowed in a lease."
        % (root, main_tree, main_tree)
    )


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    root = paths.repo_root()
    refusal = lease_refusal(root, argv)
    if refusal is not None:
        log.error(refusal)
        return EXIT_REFUSED
    args = _parser().parse_args(argv)
    if args.verb == "verify":
        code, lines = verify(root, args.plan)
        for line in lines:
            print(line)
        return code
    req = Request(
        args.plan,
        args.box,
        args.target,
        args.check,
        args.region,
        args.machine,
        args.by,
        args.vm_waived,
        args.protected_stop_asked,
        args.ran_by,
    )
    try:
        checks = LT.registry()
    except (LT.RegistryError, S.MapError) as exc:
        log.error(f"the check registry cannot be read: {exc}")
        return EXIT_USAGE
    profile = _profile_for(checks.get(req.check), os.environ)
    if profile is not None:
        return _reexec_under_profile(argv, profile)
    try:
        world = World()
        if args.transcript:
            world.transcript = args.transcript
        outcome = record(
            root, req, write=args.write, checks=checks, world=world, ledger_root=args.ledger_root
        )
    except RequestError as exc:
        log.error(str(exc))
        return EXIT_USAGE
    rel_log = outcome.log_path.relative_to(root) if outcome.log_path else None
    if outcome.status == R.VERIFIED:
        where = (
            f"appended to {outcome.ledger}"
            if outcome.written
            else "dry run, nothing written (--write appends)"
        )
        log.info(f"{outcome.message}: {where}; log {rel_log}")
    else:
        log.error(
            f"{outcome.status} {outcome.code}: {outcome.message}; nothing written; log {rel_log}"
        )
    return outcome.exit_code


if __name__ == "__main__":
    sys.exit(main())
