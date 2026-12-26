"""`./run.sh worktree proof cycle`: one batch of proofs from one snapshot of the development tip (agent/plans/PLAN-proof-tree.md D7, box PT11, rulings R4 and R5).

    ./run.sh worktree proof cycle --me <prefix> [--at <sha>|green] [--pr-head <n>] [--targets vm,bench,hostinger] [--task <PR-TASK id>]

`--pr-head <n>` is the merge-time handover re-proof (D6, operator ruling #85c8623e): the freeze and any resync take the head of open PR <n> (`worktree_proof.make_proof(pr_head=...)`), admitted at any distance from the development tip; any other sha keeps the bound.

THE STEPS, one `step <name> rc=<n> [detail]` stdout line each. The work runs as LANES, and the lines are printed in this fixed order once every lane has ended:

  1. `freeze`: `worktree_proof.make_proof` makes or moves the proof tree to `--at` (default the development tip, re-read now: a cycle never reuses the previous cycle's snapshot), then the open live boxes of the snapshot's plans are collected (an `Accept: live-proof <target> <check> [args]` sub-line naming a target of `--targets`, the plan live, not finished, not a stub, declaring that target in `Live-Proof:`, the box not post-merge). Each box carries its ladder phases (`live_tier.ladder_phases` of the check's surfaces admissible for the target): the VM phases whose run must admit the head before the box is recorded.
  2. `preflight`, before any build or deploy: a box whose check has deploy `unrecorded` (none in the registry today) is HELD and named, never run; for every other box the VM phases its ladder charges are read the way the recorder reads them and each distinct phase set is judged once with `vm_tier.admit` over the snapshot tree (a proof tree whose receipts refuse reads the main checkout's). A phase set no receipt admits ADDS the vm lane, whether or not `vm` is a target.
  3. `prepare`, once and shared by every lane: the shared package, CLI and renet builds in the proof tree (`rediacc_ci.core.local_common prepare-cli`).
  4. The lanes, all at once:
     - `vm`, when `vm` is a target or the preflight added it: the receipt-first backup drills when no backup receipt admits the snapshot tree (`drills`), the kept clone of the PROOF TREE seated at the snapshot (`prepareClone` of scripts/ci-runner/quick-clone.ts, no gate lane), then one pinned `vm_check --commit <snapshot> --changed` in the proof tree. When a waiting ladder needs the account side alone, that run is split: `--sides account` first, so those boxes start early, then `--sides renet`, whose receipt pairs with the account one into one full proof of the snapshot (vm_tier, A NARROWED PAIR); the full run follows only when the snapshot still holds no full proof of its sha. A phase set still unadmitted after a green vm prints a red `ladder` line (the phases, the refusal, the waiting boxes and the full `vm_check --commit` command).
     - `bench` then `live:bench`: `deploy_bench` (for a `bench-cache` check) and `deploy_proxy --target bench` (for a `bench-proxy-cache` check) from the proof tree when a collected bench box needs one, then the bench boxes. A red deploy reds the bench boxes only.
     - `live:<target>`, one lane per other live target of `--targets`: the target's boxes recorded one by one with `live_proof record --write --ledger-root <main checkout>` from the proof tree. When a renet-hash box of the target is collected the lane prints `provision:<target>` first: before the first renet-hash box of each machine starts, the remote renet hash is read and, when it is not the proof tree's, `machine setup <machine> --no-converge` runs from the proof tree (`run_provision`; never `restart-services --include-docker`).
     Before a target's boxes `Runners.preflight` checks two environment causes once (`run_preflight`): the account call of the target's config (an allowlist block told from an API refusal) and, per machine after its provision, the renet each process of the machine runs (`machine status` stale_binary: stale docker daemons are cured with `restart-services --include-docker`, any other stale process with the plain `restart-services`). A red answer skips every box of the target without holding them one by one, and prints one ready `worklist.py --add` line naming the cause and the fix command.
     A box the recorder answers `held` (a standing guard: the bench production guard refused a signer stop, or only per-repo docker daemons still run a replaced renet) is printed on a `held live:<target>` line with its reason and does not red the target; it is carried to the later boxes of the same check and machine, as a `not-live` verdict is.
     In every target lane a box with no ladder phase starts at once; a ladder-charged box starts once the vm lane is green, and a red vm reds only the ladder-charged boxes whose `Needs:` waits on the VM (`verified-vmcheck`, or a need unknown or malformed): a ladder-charged `none` or `bench-deploy` box still runs and the recorder judges its ladder itself (consultant ruling 2026-12-07; with no `vm` target every box starts at once). A red box does not stop its target's other boxes, and a red lane stops no other lane.

The cycle holds the `proof-tree` lock (`worktree_proof.proof_lock`) from before the freeze to its last line, so no other make, move or cycle moves the tree under a running lane; a lock another process holds refuses the cycle before any step.

A red `freeze` or `prepare` stops the cycle there. After the prepare, the snapshot's bound is re-checked (`worktree_proof.assert_fresh`) and the snapshot PINNED: the sha in the snapshot file must still be the one the freeze read (`pin_refusal`), since `assert_fresh` only compares HEAD with that file and a re-freeze moves both. A snapshot past the bound or off the pin is re-synced and prepared again once (`step resync rc=<n>`), and one still stale stops the cycle. Each target lane re-checks the bound and the pin as it starts, and the pin again before every box, so a snapshot swapped mid-cycle reds the rest of that target.

THEN the VERIFIED rows the live step appended to the main checkout's ledger yield one ready `worklist.py --plan-tick` line each (a row whose box waits on an unfinished prerequisite, its plan's `Depends-On:` or its own `Depends on:`, gets no tick line: a `waits:` line names the prerequisite, which is worked and never waived, operator ruling ASKED:2026-12-22T04:37Z), and the one combined commit line for the tick batch (the ledger, `.ci/config/plan-boxes.json` and every ticked plan). The cycle NEVER COMMITS: the lead runs the tick lines and the commit line.

`--at green` freezes at the `sha` of `<git-common-dir>/rediacc-land-green.json`, the last green batch landing; a missing marker is refused naming the land that writes it.

REFUSED before any step: a run from a lease (`worktree_proof.main_of`), an unknown target, a missing `--me`. Refused at `freeze`: a tree that is the main checkout's own tree, or no proof tree: every proof runs from the frozen snapshot, never from the checkout writers keep landing in.

Exit 0 when every step is green, else 1; 2 for a usage error.
"""

from __future__ import annotations

import concurrent.futures
import contextlib
import dataclasses
import datetime
import importlib
import json
import os
import pathlib
import re
import shlex
import signal
import subprocess
import sys
import threading
import time
from typing import TYPE_CHECKING, Any

from rediacc_ci import log, paths
from rediacc_ci.dev import git_bounded, land_phase, worktree_proof
from rediacc_ci.drills import vm_check
from rediacc_ci.enterprise import proof as enterprise_proof
from rediacc_ci.ops import bench_access
from rediacc_ci.proof import live_tier as LT
from rediacc_ci.proof import protected, vm_tier
from rediacc_ci.proof import receipt as R
from rediacc_ci.proof import surfaces as S

if TYPE_CHECKING:
    from collections.abc import Callable, Collection, Sequence

VM = "vm"
BENCH = "bench"
# The deploy a bench check's record comes from (`Check.deploy` of the live registry), and the module that writes it.
BENCH_DEPLOYS = {"bench-cache": "deploy_bench", "bench-proxy-cache": "deploy_proxy"}
# The `Needs:` values that do not wait on a VERIFIED vm:check: a ladder-charged box carrying one still runs when the vm lane is red (`bench-deploy` boxes of bench run only after the bench deploy is green, as every bench box does). A box VM-free by code (`live_tier.vm_free`: target bench, a deploy that is not renet-hash; agent/plans/PLAN-local-load-github-feed.md R4) is charged no ladder phase at all, so it never waits on the vm lane whatever its `Needs:` says.
VM_FREE_NEEDS = frozenset({"none", "bench-deploy"})
PLANS_GLOB = "agent/plans/PLAN-*.md"
LOG_REL = pathlib.PurePath(".ci", "cache", "proof-cycle")
TICKED_FILES = ("agent/ledgers/live-proof.jsonl", ".ci/config/plan-boxes.json")
WORKLIST = "python3 .claude/hooks/stop/worklist.py"
PREFIX_RE = re.compile(r"^[0-9a-f]{4,16}$")
# The recorder ends a refusal line with where its log went; the reason is what stands before it.
REASON_TAIL_RE = re.compile(r"; nothing written; log \S+$")
REFUSAL_MARK = "\u2717"
NOT_LIVE_RE = re.compile(r"%s %s:" % (R.NOT_VERIFIED, R.NOT_LIVE))
# The recorder's held refusal (`live_proof.CODE_HELD`): a standing guard held the run, so the box is HELD, not red.
CODE_HELD = "held"
HELD_RE = re.compile(r"%s %s:" % (R.NOT_VERIFIED, CODE_HELD))
# The recorder's refusal of a hostinger box whose check has no `vm` row in the ledger (live_proof.CODE_VM_FIRST). The vm step's vm:check receipt is no such row: the row is a recorder run of the check itself on the ops VMs (`--target vm`), so the lane takes that run, once per check, and retries the box.
VM_FIRST_RE = re.compile(r"%s vm-first:" % R.NOT_VERIFIED)
# A red the steps of a shared run gave (THE SHARED RUN): a refusal that names a per-box check (the ladder, the vm-first row, the row itself, a ran-by mismatch) is the box's own, never carried to the next box of its key.
SHARED_RED_RE = re.compile(
    r"^(?:%s|%s) (?!(?:ladder|vm-first|invalid-row|secret-shape|ran-by):)\S+:"
    % (R.FAILED, R.NOT_VERIFIED)
)
SEAT_SHA_ENV = "PROOF_CYCLE_SEAT_SHA"
SEAT_MODULE_ENV = "PROOF_CYCLE_SEAT_MODULE"
QUICK_CLONE_REL = pathlib.PurePath("scripts", "ci-runner", "quick-clone.ts")
# THE SEAT. `vm_check --commit` runs from the kept ci:quick clone of the tree it is started in and refuses a clone that does not sit at the commit (`vm_check.resolve_pin`). `ci:quick --commit` would seat it, and then run the whole gate lane, which the vm step does not need. This is quick-clone.ts's own setup alone: `cloneDirFor` of the proof tree, the clone's pid lock (`acquireLock`), `prepareClone` at the snapshot, the lock released.
SEAT_SCRIPT = """
const fs = require('node:fs');
(async () => {
  const quick = await import(process.env.PROOF_CYCLE_SEAT_MODULE);
  const live = process.cwd();
  const clone = quick.cloneDirFor(live, process.env);
  const lock = clone + '.lock';
  const say = (line) => process.stderr.write(line);
  if (!(await quick.acquireLock(lock, say))) throw new Error('another run held ' + lock + ' past the wait');
  try {
    const made = quick.prepareClone({ live, clone, commit: process.env.PROOF_CYCLE_SEAT_SHA });
    for (const note of made.notes) say('proof cycle seat: ' + note + '\\n');
    say('proof cycle seat: ' + made.clone + ' sits at ' + made.head + '\\n');
  } finally {
    fs.rmSync(lock, { force: true });
  }
})().catch((err) => {
  process.stderr.write('proof cycle seat: ' + (err && err.message ? err.message : String(err)) + '\\n');
  process.exitCode = 1;
});
"""

CYCLE_HELP = """\
Usage: ./run.sh worktree proof cycle --me <prefix> [--at <sha>|green] [--pr-head <n>]
                                    [--targets vm,bench,hostinger] [--task <id>]
                                    [--protected-stop-asked ASKED:<YYYY-MM-DDTHH:MM>Z]

One batch of proofs from one snapshot (agent/plans/PLAN-proof-tree.md D7), one
`step <name> rc=<n>` line per step:
  freeze         sync the proof tree to --at (default the development tip) and
                 collect the open live boxes of the snapshot's plans
  preflight      before any build: hold the boxes whose check records no deploy
                 (www-smoke), and judge the VM ladder of every other box over the
                 snapshot tree; a phase set no VM receipt admits adds the vm lane
  prepare        the shared, CLI and renet builds, once for every lane
then three kinds of lane at once:
  vm             backup drills when their receipt is missing, the proof tree's kept
                 clone seated at the snapshot, then one pinned vm:check --commit
                 <snapshot> --changed (target vm, or added by the preflight); a
                 red run whose receipt of the snapshot tree a --failed rerun repairs
                 (FAILED with no failed P0-P4, no stop row and a clean teardown, or
                 NOT_VERIFIED with only external legs left not-verified) takes
                 one `vm:check --commit <snapshot> --failed`;
                 a ladder still unadmitted after it prints a red `ladder` line;
                 without vm in --targets, renet-only ladders take `--sides renet`
                 alone, and still do after a red account-side run
  bench          deploy_bench / deploy_proxy --target bench when a bench box needs
                 it, then live:bench, the bench boxes
  live:<target>  each other live target's boxes, recorded with
                 --ledger-root <main checkout>; one `red live:<target> <n> box(es):
                 <reason> [<sigs>]` line per reason, and a `held` line for a box a
                 standing guard held (not red); `provision:<target>` first makes
                 each machine's renet the proof tree's (machine setup --no-converge)
                 before its first renet-hash box; the first VERIFIED box of a
                 target, check, machine and head runs the steps, and each later
                 box of that key records its own row with --ran-by <that row>
A box with no ladder phase starts at once; a ladder-charged box waits for a green
vm; a red vm skips those whose Needs: waits on it (verified-vmcheck) or is
unknown or malformed, and a ladder-charged `none` or `bench-deploy` box still runs. A red freeze or prepare stops the cycle; a red
lane stops no other lane. Then one ready `worklist.py --plan-tick` line per
VERIFIED row (DEPS-WAIVED when the plan's prerequisites are unfinished) and the
one combined commit line. Nothing is committed.

--targets  the targets the cycle proves (default every one: vm and each live target)
--task     the PR-TASK id the printed commit line carries
--protected-stop-asked  not needed for the bench signer steps: the standing operator ruling
           ASKED:2026-12-16T08:40Z admits a stop or cut of a signer the bench production guard
           protects (signer-bench-eu) whenever its machines are clear of their scheduled
           backups, and a box whose stop falls in a backup window is held, not red. Kept for
           the fresh-answer path of any non-bench signer name, carried as
           ENTERPRISE_PROOF_PROTECTED_STOP_ASKED; its minute must still match an operator
           answer in this session's transcript.
--pr-head  the handover re-proof: freeze (and resync) at the head of open PR <n>,
           admitted at any distance from the development tip (snapshot mode pr-head)
Refused: a run from a lease, and a freeze that answers the main checkout's own tree.
"""


GREEN = "green"
GREEN_MARKER = "rediacc-land-green.json"
GREEN_WRITER = "./run.sh worktree land --batch-all --all --me <me>"


def green_sha(main):
    """The sha of the last green landing, read from `<git-common-dir>/rediacc-land-green.json` (`sha` field), the marker the batch land writes. Refused, naming that land, when the marker is missing or carries no sha."""
    try:
        marker = land_phase.common_dir(main) / GREEN_MARKER
    except OSError as exc:
        raise CycleRefusedError("--at green: %s" % exc) from None
    why = "--at green: %s is missing; `%s` writes it once a batch lands green" % (
        marker,
        GREEN_WRITER,
    )
    try:
        data = json.loads(marker.read_text(encoding="utf-8"))
    except OSError:
        raise CycleRefusedError(why) from None
    except ValueError:
        data = None
    sha = data.get("sha") if isinstance(data, dict) else None
    if not isinstance(sha, str) or not sha:
        if data is None or isinstance(data, (dict, list)):
            why = "--at green: %s carries no `sha`; `%s` rewrites it" % (marker, GREEN_WRITER)
        raise CycleRefusedError(why)
    return sha


class CycleRefusedError(RuntimeError):
    """The cycle did not start, and the message says why."""


@dataclasses.dataclass(frozen=True)
class LiveBox:
    plan: str
    sig: str
    target: str
    check: str
    machine: str | None = None
    deploy: str = ""
    # The VM phases a green vm lane must admit before the box is recorded; empty starts it at once.
    phases: frozenset[str] = frozenset()
    # The box's `Needs:` value as the survey reads it (`wl_boxready.box_need`); "" when unknown or malformed.
    need: str = ""


@dataclasses.dataclass
class Outcome:
    rc: int
    detail: str = ""
    # Lines printed right under the step line (a red target's reasons).
    lines: list[str] = dataclasses.field(default_factory=list)


@dataclasses.dataclass
class Ladder:
    """One distinct set of VM phases, the boxes whose ladder charges it, and the last verdict."""

    phases: frozenset[str]
    boxes: list[LiveBox] = dataclasses.field(default_factory=list)
    ok: bool = False
    why: str = ""


def live_targets():
    """The live-proof recorder's targets (`tiers.live.targets` of the proof map) the cycle runs a lane for, in map order. The ledger target `vm` (`live_tier.VM_TARGET`, a recorder run on the ops VMs that a hostinger record needs first) is no lane here: `vm` names the cycle's vm:check lane, and no plan accepts a `vm` box (the recorder takes a `vm` run for a box that accepts hostinger), so a hostinger box with no `vm` row is red with the recorder's own `--target vm` command."""
    return [t for t in S.MAP.live.get("targets") or {} if t != LT.VM_TARGET]


def known_targets():
    return [VM, *live_targets()]


# --------------------------------------------------------------------------- the default runners


def _hooks_module(name):
    paths.on_sys_path(paths.hooks_stop_dir(paths.CI_DIR.parent))
    return importlib.import_module(name)


def collect_boxes(tree, targets):
    """The open live boxes of the plans in `tree` whose Accept line names one of `targets`, in plan and box order."""
    deps = _hooks_module("wl_plandeps")
    ready = _hooks_module("wl_boxready")
    try:
        checks = LT.registry()
    except ValueError:
        # RegistryError and MapError are ValueErrors: `deploy` stays unknown and the recorder refuses the box itself.
        checks = {}
    finished = deps.finished_states()
    found = []
    for path in sorted(pathlib.Path(tree).glob(PLANS_GLOB)):
        text = path.read_text(encoding="utf-8")
        header = deps.parse_header(text)
        if deps.is_stub_header(header) or header.status in finished:
            continue
        lines = text.splitlines()
        for box in deps.plan_boxes(text):
            if box.done:
                continue
            # The one rule the writers-now survey routes by too (worklist #4a985ab0).
            accept, _why = ready.cycle_accept(text, box.line, header, checks)
            if accept is None or accept.target not in targets:
                continue
            if ready.post_merge(lines[box.line]):
                continue
            try:
                machine = LT.machine_of_args(accept.args)
            except LT.RegistryError:
                machine = None
            check = checks.get(accept.check)
            rel = path.relative_to(tree).as_posix()
            deploy = check.deploy if check else ""
            phases: frozenset[str] = frozenset()
            if check is not None:
                admitted = LT.row_surfaces(check.surfaces, check, accept.target)
                phases = LT.ladder_phases(admitted, check, accept.target)
            need = ready.box_need(deps.box_block(text, box.line))
            found.append(
                LiveBox(rel, box.sig, accept.target, accept.check, machine, deploy, phases, need)
            )
    return found


def ticked_on_live(main, boxes):
    """The `(plan, sig)` pairs of `boxes` already ticked in the main checkout's plan files. The snapshot is frozen at a tip, and a tick commit that lands after it leaves the box open in the snapshot while the recorder refuses it as already ticked. A plan that cannot be read, or a box that is not in it, is no tick."""
    deps = _hooks_module("wl_plandeps")
    done: dict[str, set[str]] = {}
    out: set[tuple[str, str]] = set()
    for box in boxes:
        if box.plan not in done:
            try:
                text = (pathlib.Path(main) / box.plan).read_text(encoding="utf-8")
                done[box.plan] = {b.sig for b in deps.plan_boxes(text) if b.done}
            except (OSError, ValueError):
                done[box.plan] = set()
        if box.sig in done[box.plan]:
            out.add((box.plan, box.sig))
    return out


def verified_on_ledger(tree, main, boxes, sha):
    """`{(plan, sig): row}`: the boxes of `boxes` the main checkout's ledger already holds a VERIFIED row of (same plan, box, target and check), at the snapshot head `sha` or at an ancestor of it whose inputs over the row's judge surfaces (`live_tier.judge_surfaces`) equal the snapshot tree's. The newest such row wins. The cycle skips those boxes and prints their `--plan-tick` line again."""
    by_key: dict[tuple, list[dict]] = {}
    for row in ledger_rows(main):
        if row.get("status") != R.VERIFIED:
            continue
        key = (
            row.get("plan"),
            row.get("box"),
            row.get("target"),
            (row.get("check") or {}).get("id"),
        )
        by_key.setdefault(key, []).append(row)
    root = pathlib.Path(tree)
    snap_tree = ""
    out: dict[tuple[str, str], dict] = {}
    for box in boxes:
        for row in reversed(by_key.get((box.plan, box.sig, box.target, box.check), [])):
            head = str(row.get("head") or "")
            if head == sha:
                out[(box.plan, box.sig)] = row
                break
            if not row.get("tree"):
                # A row with no tree names no inputs to compare, so it proves nothing at an ancestor.
                continue
            if not head or LT._is_ancestor(root, head, sha) is not True:
                continue
            check = LT.registry().get(box.check)
            judged = sorted(LT.judge_surfaces(row.get("surfaces") or [], check))
            if not judged:
                continue
            snap_tree = snap_tree or head_tree_of(root)
            now = S.inputs(root, snap_tree, judged) if snap_tree else None
            if now and S.inputs(root, str(row.get("tree") or ""), judged) == now:
                out[(box.plan, box.sig)] = row
                break
    return out


def accepted_by_tick(main, boxes):
    """`{(plan, sig): row}`: the boxes of `boxes` whose VERIFIED proof the tick tool takes as it stands (`wl_tickproven.collect`, a live verdict with no reason against it), with the newest such row of the box's target and check. `verified_on_ledger` skips a box only while its inputs are unchanged; a step whose proof already counts is owed nothing more after they move."""
    if not boxes:
        return {}
    results = _hooks_module("wl_tickproven").collect(main, sorted({b.plan for b in boxes}))
    taken = {(r.plan, r.sig) for r in results if r.route == "live" and not r.reason}
    if not taken:
        return {}
    newest = {}
    for row in ledger_rows(main):
        if row.get("status") == R.VERIFIED:
            check = (row.get("check") or {}).get("id")
            newest[row.get("plan"), row.get("box"), row.get("target"), check] = row
    out = {}
    for box in boxes:
        row = newest.get((box.plan, box.sig, box.target, box.check))
        if row is not None and (box.plan, box.sig) in taken:
            out[box.plan, box.sig] = row
    return out


# Set in every shell an agent session opens, and inherited by what it starts.
AGENT_ENV = "CLAUDECODE"


def _env(tree):
    """The child environment of every module and drill the cycle runs in the proof tree: its own `.ci` and root, and `vm_check.PROOF_CYCLE_ENV`, so the dev gateway vm:check's A0 starts stays up for the cycle's next vm:check run; the cycle stops it with everything else it started there (`stop_started`)."""
    env = dict(os.environ)
    env["PYTHONPATH"] = str(pathlib.Path(tree) / ".ci")
    env[paths.ROOT_ENV] = str(tree)
    env[vm_check.PROOF_CYCLE_ENV] = "1"
    return env


# The VM check waits until no landing and no push check goes or waits (core_lease.py `full-run`). This file's own copy: the proof tree may sit at a commit from before the verb.
VM_TURN = (
    sys.executable,
    str(pathlib.Path(__file__).resolve().parents[1] / "core_lease.py"),
    "full-run",
    "--kind",
    "proof",
    "--",
)


def _module(tree, module, *args, log_path=None, before=()):
    """Run `python3 -m <module> <args>` from the proof tree with its own `.ci` on the path. The child's stdout goes to stderr (stdout carries only the cycle's lines), or both streams to `log_path`."""
    argv = [*before, sys.executable, "-m", module, *args]
    if log_path is None:
        done = subprocess.run(argv, cwd=tree, env=_env(tree), stdout=sys.stderr, check=False)
        return done.returncode
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with open(log_path, "w", encoding="utf-8") as sink:
        sink.write("$ %s\n" % shlex.join(argv))
        sink.flush()
        done = subprocess.run(
            argv, cwd=tree, env=_env(tree), stdout=sink, stderr=subprocess.STDOUT, check=False
        )
        return done.returncode


def run_seat(tree, sha):
    """Seat the kept ci:quick clone of the proof tree at `sha` (SEAT_SCRIPT), from the proof tree with its own tsx. The child's stdout goes to stderr."""
    tree = pathlib.Path(tree)
    env = _env(tree)
    env[SEAT_SHA_ENV] = sha
    env[SEAT_MODULE_ENV] = str(tree / QUICK_CLONE_REL)
    argv = [str(tree / "node_modules" / ".bin" / "tsx"), "-e", SEAT_SCRIPT]
    try:
        done = subprocess.run(argv, cwd=tree, env=env, stdout=sys.stderr, check=False)
    except OSError as exc:
        log.error("proof cycle seat: %s" % exc)
        return 1
    return done.returncode


# The drills that produce the backup-check receipt vm:check's receipt-first rule asks for (`vm_check._require_receipts`), in the order its refusal names them.
BACKUP_DRILLS = ("backup", "backup-onprem")

# The phase set of a ladder that needs only the account side.
ACCOUNT_SIDE = frozenset({"account"})
# The side the vm lane runs alone after a green account run, so the two narrowed receipts pair into one full proof (vm_tier, A NARROWED PAIR).
RENET_SIDE = frozenset({"renet"})


def backup_receipt(tree, tree_id):
    """`(ok, text)`: whether the backup-check receipt admits `tree_id`, read by vm_check's own reader (`backup_receipt_admits`, the one `_require_receipts` calls)."""
    return vm_check.backup_receipt_admits(pathlib.Path(tree), tree_id)


def run_drill(tree, name):
    """`(rc, first refusal line)` of `./run.sh drill <name>` run from the proof tree; the log lands under the proof tree's proof-cycle log folder."""
    log_path = pathlib.Path(tree) / LOG_REL / ("drill-%s.log" % name)
    log_path.parent.mkdir(parents=True, exist_ok=True)
    argv = ["./run.sh", "drill", name]
    with open(log_path, "w", encoding="utf-8") as sink:
        sink.write("$ %s\n" % shlex.join(argv))
        sink.flush()
        try:
            done = subprocess.run(
                argv, cwd=tree, env=_env(tree), stdout=sink, stderr=subprocess.STDOUT, check=False
            )
        except OSError as exc:
            return 1, str(exc)
    if done.returncode == 0:
        return 0, ""
    return done.returncode, first_refusal(log_path.read_text(encoding="utf-8", errors="replace"))


def run_prepare(tree):
    """The shared builds every lane reads: packages, the CLI bundle and renet, in the order `./rdc.sh` prepares them."""
    return _module(tree, "rediacc_ci.core.local_common", "prepare-cli")


def run_vm(tree, sha, sides=None):
    """The pinned `vm_check --commit <sha> --changed`; `sides` narrows it (`--sides`), which the early account-only run uses so a bench box need not wait for the renet battery."""
    argv = ["--commit", sha, "--changed"]
    if sides:
        argv += ["--sides", ",".join(sorted(sides))]
    return _module(tree, "rediacc_ci.drills.vm_check", *argv, before=VM_TURN)


def run_vm_failed(tree, sha):
    """The one repair of a red vm step: the pinned `vm_check --commit <sha> --failed`. A pinned run reads the kept clone's own `receipt.json` (the red run's receipt there, `failed_rerun_ids` refusing one of another tree), reruns its failed and skipped steps through `--only`, and files the merged `<tree>.json` archive back into the proof tree (`_publish_pinned`)."""
    return _module(tree, "rediacc_ci.drills.vm_check", "--commit", sha, "--failed", before=VM_TURN)


def snapshot_archive(tree):
    """`(receipt, snapshot tree)`: the receipt a pinned `--failed` run reads (the kept clone's `receipt.json`, `vm_check.kept_clone_dir`), or None, and the proof tree's HEAD tree it must be of."""
    root = pathlib.Path(tree)
    clone = vm_check.kept_clone_dir(root, os.environ)
    return vm_tier.read_latest(clone), head_tree_of(root)


def repair_ids(receipt, tree):
    """The step ids a `--failed` run would rerun from the red `receipt` of the snapshot tree `tree`, or None when it takes no repair: a receipt of another tree, a FAILED one `vm_tier.base_refusal` refuses (a failed mandatory step P0-P4, a stop row, a dirty teardown), a NOT_VERIFIED one `vm_check.leg_rerun_refusal` refuses (anything but external legs left not-verified), or any other status. PURE."""
    if not isinstance(receipt, dict) or not tree:
        return None
    status = receipt.get("status")
    if status == vm_tier.FAILED:
        refused = vm_tier.base_refusal(receipt)
    elif status == vm_tier.NOT_VERIFIED:
        refused = vm_check.leg_rerun_refusal(receipt)
    else:
        refused = "the receipt is %s" % status
    if refused is not None:
        return None
    ids, why = vm_check.failed_rerun_ids(receipt, tree)
    return None if why or not ids else ids


def vm_full_command(tree, sha):
    """The full pinned vm:check of the snapshot, every phase, as one pasteable line."""
    env = "%s=%s" % (paths.ROOT_ENV, shlex.quote(str(tree)))
    return "cd %s && %s PYTHONPATH=.ci python3 -m rediacc_ci.drills.vm_check --commit %s" % (
        shlex.quote(str(tree)),
        env,
        sha,
    )


def box_phases(tree, box):
    """The VM phases the recorder's ladder charges for `box` (live_proof.record): `live_tier.ladder_phases` of the surfaces the plan's Owns hit, the check covers and the target admits, for the box's target. Empty when the row has no such surface (the recorder refuses that box itself), no VM phase, or the box is VM-free (`live_tier.vm_free`)."""
    deps = _hooks_module("wl_plandeps")
    check = LT.registry().get(box.check)
    if check is None:
        return frozenset()
    header = deps.parse_header((pathlib.Path(tree) / box.plan).read_text(encoding="utf-8"))
    touched = S.owns_surfaces(header.owns.globs) if header.owns is not None else {}
    names = LT.row_surfaces(touched, check, box.target)
    return LT.ladder_phases(names, check, box.target) if names else frozenset()


def head_tree_of(tree):
    """The tree id of HEAD in `tree`, or "" when git cannot resolve it. Raises CycleRefusedError naming the command when git is stopped at its bound."""
    done = git_bounded.run(
        ["git", "rev-parse", "HEAD^{tree}"],
        cwd=tree,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
    )
    if done.timed_out:
        raise CycleRefusedError(git_bounded.stderr_text(done))
    return done.stdout.strip() if done.returncode == 0 else ""


def full_receipt(tree, sha):
    """`(ok, why)`: whether the proof tree's archive of its HEAD tree is one full VERIFIED proof of `sha` (`vm_tier.full_proof`): a full run, or the account and renet runs of this snapshot paired into one."""
    root = pathlib.Path(tree)
    head_tree = head_tree_of(root)
    if not head_tree:
        return False, "%s has no HEAD tree" % root
    return vm_tier.full_proof(vm_tier.read_archive(root, head_tree), sha)


def ladder_admit(tree, main, phases):
    """`(ok, text)`: whether a VM receipt admits the snapshot tree for `phases`, by the recorder's own call (`vm_tier.admit` with the tree's whole-tier and per-phase digests and `product_only`, live_proof.record), so a drill-script-only edit keeps the ladder admitted as the recorder keeps it. The proof tree's receipts are read first; when they refuse and the main checkout holds an admitting receipt, that receipt is copied into the proof tree's receipt folder as its `<tree>.json` archive, where the recorder running there reads it, and the proof tree is judged again."""
    root = pathlib.Path(tree)
    head_tree = head_tree_of(root)
    if not head_tree:
        return False, "cannot-judge: %s has no HEAD tree" % root
    digest, by = S.inputs(root, head_tree), S.inputs_by(root, head_tree)
    verdict = vm_tier.admit(root, head_tree, digest, phases, inputs_by=by, product_only=True)
    text = "%s: %s" % (verdict.code, verdict.message)
    if verdict.ok:
        return True, text
    other = vm_tier.admit(
        pathlib.Path(main), head_tree, digest, phases, inputs_by=by, product_only=True
    )
    receipt = other.receipt if other.ok else None
    if not (isinstance(receipt, dict) and receipt.get("tree")):
        return False, text
    data = json.dumps(receipt, indent=2, sort_keys=True) + "\n"
    R.write_atomic(vm_tier.receipt_dir(root) / ("%s.json" % receipt["tree"]), data)
    again = vm_tier.admit(root, head_tree, digest, phases, inputs_by=by, product_only=True)
    note = "%s: %s (receipt %s read from %s)" % (
        again.code,
        again.message,
        receipt.get("runId"),
        main,
    )
    return again.ok, note


# The last non-empty output line of each bench deploy, keyed by kind: the red bench step's reason (the 2026-12-08 cycle's smoke 403 surfaced only after the 2-hour vm lane).
LAST_DEPLOY_LINE: dict[str, str] = {}


def _module_tail(tree, module, *args):
    """Like `_module` (child output on stderr), returning `(rc, last non-empty line)`."""
    argv = [sys.executable, "-m", module, *args]
    last = ""
    with subprocess.Popen(
        argv,
        cwd=tree,
        env=_env(tree),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        errors="replace",
    ) as proc:
        for line in proc.stdout or ():
            sys.stderr.write(line)
            if line.strip():
                last = line.strip()
        rc = proc.wait()
    return rc, last


def run_deploy(tree, kind):
    if kind == "deploy_bench":
        rc, last = _module_tail(tree, "rediacc_ci.ops.deploy_bench")
    else:
        rc, last = _module_tail(tree, "rediacc_ci.deploy.deploy_proxy", "--target", "bench")
    LAST_DEPLOY_LINE[kind] = last
    return rc


# A box whose plan's feature code is absent or partial cannot be ticked, and proving it again changes nothing: a run costs a deploy and a ledger row per box, every cycle (2026-12-14: two runs proved the same 25 hostinger boxes, 11 of them owed code).
OWED_VERDICTS = ("absent", "partial")


def run_owed(tree, main, box):
    """The reason `box` is skipped, or "" to prove it. Skipped while the LATEST investigation row of the box says its code is absent, or partial owing `code` (a legacy partial row without `owed` counts as code), and no commit since that row's `head` touched the plan's `Owns:`. A newer row replaces the verdict (the latest wins), so a fresh investigation or a commit in the Owns brings the box back. Anything unreadable proves the box: this skip never hides a box it cannot explain."""
    try:
        planrec = _hooks_module("wl_planrec")
        deps = _hooks_module("wl_plandeps")
        conc = _hooks_module("wl_planconc")
        row = planrec.investigation_for(pathlib.Path(main), box.plan, box.sig)
        if row is None or row.get("retro"):
            return ""
        verdict = str(row.get("verdict") or "").strip().lower()
        owed = str(row.get("owed") or "").strip().lower()
        if verdict not in OWED_VERDICTS or (verdict == "partial" and owed not in ("", "code")):
            return ""
        head = str(row.get("head") or "")
        header = deps.parse_header((pathlib.Path(tree) / box.plan).read_text(encoding="utf-8"))
        globs = list(header.owns.globs) if header.owns is not None else []
        globs, _problems = conc.normalize_owns(globs)
        if not head or not globs:
            return ""
        done = git_bounded.run(
            # --no-renames: a rename reports its old path too, so code moved out of the Owns lifts the skip (review 42a90012.3).
            ["git", "-C", str(tree), "diff", "--name-only", "--no-renames", head, "HEAD"],
            capture_output=True,
            text=True,
        )
        if done.returncode != 0:
            return ""
        patterns = [conc.glob_regex(g) for g in globs]
        for path in done.stdout.split():
            # A submodule moves as its gitlink path alone: `private/renet` stands for `private/renet/**`.
            if any(r.match(path) or r.match(path + "/x") for r in patterns):
                return ""
        return "%s (investigated at %s)" % (
            "code owed" if verdict == "partial" else "code absent",
            head[:10],
        )
    except (OSError, ValueError, ImportError, AttributeError, subprocess.SubprocessError):
        return ""


def run_bench_preflight(tree):
    """`bench_access preflight` before the bench lane's first deploy, the way `ci:quick` runs it: a read-only probe that adds this machine to the bench IP allowlist only on a 403. Never fails the cycle: a preflight that cannot run prints one line and the deploy still runs."""
    try:
        rc = _module(tree, "rediacc_ci.ops.bench_access", "preflight")
    except (OSError, subprocess.SubprocessError) as exc:
        sys.stderr.write(
            "bench preflight could not run (%s: %s); deploying anyway\n" % (type(exc).__name__, exc)
        )
        return 1
    if rc != 0:
        sys.stderr.write("bench preflight rc=%d; deploying anyway\n" % rc)
    return rc


def run_record(tree, main, box, me, ran_by=None):
    """Record one box. A bench box first runs `bench_access preflight` (a read-only probe that adds this machine to the bench IP allowlist only on a 403): the caller's address rotates nightly, so one that rotated after the deploy otherwise answers every bench step 403 (the 2026-12-07 cycle reddened the signer, smoke and subscription steps that way)."""
    if box.target == BENCH:
        _module(tree, "rediacc_ci.ops.bench_access", "preflight")
    args = ["record", "--plan", box.plan, "--box", box.sig, "--target", box.target]
    args += ["--check", box.check]
    if box.machine:
        args += ["--machine", box.machine]
    if ran_by:
        args += ["--ran-by", ran_by]
    args += ["--by", me, "--write", "--ledger-root", str(main)]
    stamp = datetime.datetime.now(datetime.UTC).strftime("%Y%m%dT%H%M%SZ")
    log_path = pathlib.Path(main) / LOG_REL / ("%s-%s-%s.log" % (stamp, box.target, box.sig))
    rc = _module(tree, "rediacc_ci.ops.live_proof", *args, log_path=log_path)
    if rc == 0:
        return 0, ""
    try:
        return rc, first_refusal(log_path.read_text(encoding="utf-8", errors="replace"))
    except OSError:
        return rc, ""


def first_refusal(text):
    """The reason a recorder log gives for a red box: its first refusal line without the mark and the log-path tail, else its last output line. Empty when the log holds only the command line."""
    last = ""
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("$ "):
            continue
        if line.startswith(REFUSAL_MARK):
            return REASON_TAIL_RE.sub("", line.lstrip(REFUSAL_MARK).strip())
        last = line
    return REASON_TAIL_RE.sub("", last)


def ledger_rows(main):
    """The rows of the main ledger: none when it does not exist yet. A ledger that exists and cannot be read raises CycleRefusedError, since an empty list would read as "nothing VERIFIED" and the rows would never be ticked."""
    path = LT.ledger_path(pathlib.Path(main))
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return []
    except OSError as exc:
        message = "cannot read the ledger %s (VERIFIED rows could not be ticked): %s" % (path, exc)
        raise CycleRefusedError(message) from exc
    rows = []
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append(row)
    return rows


# THE RENET PROVISION (2026-12-09). A dev build never replaces the remote renet: `machine status` only reports the difference ("renet on hostinger differs from this CLI ... run 'rdc machine setup hostinger'"), so every renet-hash box went not-live while the remote kept the last released binary. Before the first renet-hash box of a machine the cycle reads the remote hash with the registry's own hash step, and when it is not the proof tree's `private/renet/bin/renet` it runs PROVISION_ARGV from the proof tree (operator: publishing renet to hostinger needs no ask). Never `restart-services --include-docker`: that interrupts every repo's containers, and the recorder reports the daemons it leaves as held.
# `--yes` prints the notice of what is sent for a license into the cycle's log and goes on without storing an answer (services/account/license-contact.ts), so a person is still asked at their own first setup.
PROVISION_ARGV = (
    "./rdc.sh",
    "--config",
    "{config}",
    "machine",
    "setup",
    "{machine}",
    "--yes",
    "--no-converge",
)
PROVISION_TIMEOUT_S = 1800
# The answer of a provision or a restart the do-not-touch list refuses (`proof.protected`): nothing ran, the boxes that need it are held and the target is not red. No process can exit with it (review 7596468a.1).
RC_PROTECTED = 1075
SHA256_LINE_RE = re.compile(r"^[0-9a-f]{64}$")


def _hash_run(target, machine):
    """The registry's remote renet hash step (expect `renet-hash`) of the first renet-hash check of `target`, expanded for `machine`; None when the registry has none."""
    for check in LT.registry().values():
        if check.deploy != LT.RENET_HASH or target not in check.targets:
            continue
        for run in LT.expand(check, target, machine):
            if run.step.expect == LT.EXPECT_RENET_HASH:
                return run
    return None


def _logged(tree, argv, timeout, sink, stdout_only=False):
    """`(rc, output)` of `argv` run from the proof tree, both streams appended to `sink`; 124 on a timeout. `stdout_only` keeps stderr out of the returned text on rc 0 (a JSON answer: the CLI's stderr tip lands inside it at a pipe-buffer boundary), and a red answer returns both."""
    sink.write("$ %s\n" % shlex.join(argv))
    sink.flush()
    try:
        done = subprocess.run(
            list(argv),
            cwd=tree,
            env=_env(tree),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE if stdout_only else subprocess.STDOUT,
            text=True,
            errors="replace",
            timeout=timeout,
            check=False,
        )
        rc, out, err = done.returncode, done.stdout or "", done.stderr or ""
    except subprocess.TimeoutExpired as exc:
        rc, out, err = 124, _text(exc.output), _text(exc.stderr)
    except OSError as exc:
        rc, out, err = 1, str(exc), ""
    sink.write(out if out.endswith("\n") or not out else out + "\n")
    if err:
        sink.write(err if err.endswith("\n") else err + "\n")
    sink.write("# rc=%d\n" % rc)
    return rc, (out if rc == 0 else out + err)


def _text(raw):
    if not raw:
        return ""
    return raw.decode("utf-8", "replace") if isinstance(raw, bytes) else raw


def remote_hash_of(text):
    """The last 64-hex line of a hash step's output, or ""."""
    found = [ln.strip() for ln in text.splitlines() if SHA256_LINE_RE.match(ln.strip())]
    return found[-1] if found else ""


def run_provision(tree, main, target, machine):
    """`(rc, detail)`: the renet on `machine` made the proof tree's. Reads the remote hash (the registry's hash step); equal to the proof tree's `private/renet/bin/renet` sha256 runs nothing more; else PROVISION_ARGV, then the hash again, green only when it now matches. The log lands beside the recorder logs under the main checkout."""
    local = S.sha256_file(pathlib.Path(tree) / S.RENET_SUBMODULE / S.RENET_BIN)
    if not local:
        return 1, "no renet binary at %s/%s/%s after the prepare" % (
            tree,
            S.RENET_SUBMODULE,
            S.RENET_BIN,
        )
    try:
        run = _hash_run(target, machine)
        config = LT.target_entry(target).get("config")
    except ValueError as exc:
        return 1, "the registry cannot name the hash step: %s" % exc
    if run is None or not isinstance(config, str):
        return 1, "the registry names no renet-hash step or config for %s" % target
    stamp = datetime.datetime.now(datetime.UTC).strftime("%Y%m%dT%H%M%SZ")
    log_path = pathlib.Path(main) / LOG_REL / ("%s-provision-%s-%s.log" % (stamp, target, machine))
    log_path.parent.mkdir(parents=True, exist_ok=True)
    setup = [a.replace("{config}", config).replace("{machine}", machine) for a in PROVISION_ARGV]
    with open(log_path, "w", encoding="utf-8") as sink:
        rc, out = _logged(tree, run.argv, run.step.timeout_s, sink)
        remote = remote_hash_of(out)
        if rc != 0 or not remote:
            return rc or 1, "the renet hash of %s could not be read (rc=%d); log %s" % (
                machine,
                rc,
                log_path,
            )
        if remote == local:
            return 0, "renet on %s is the proof tree's %s" % (machine, local[:12])
        # The restart that follows must still be allowed once the setup has used its whole time, or the machine would keep daemons of the replaced renet until the next night.
        now = _utc_now()
        for at in (now, now + datetime.timedelta(seconds=PROVISION_TIMEOUT_S)):
            why = protected.refusal(setup, at)
            if why:
                return RC_PROTECTED, "renet on %s is not replaced now: %s" % (machine, why)
        rc, _out = _logged(tree, setup, PROVISION_TIMEOUT_S, sink)
        if rc != 0:
            return rc, "renet on %s is %s, the proof tree's %s; `%s` exited %d; log %s" % (
                machine,
                remote[:12],
                local[:12],
                shlex.join(setup),
                rc,
                log_path,
            )
        rc, out = _logged(tree, run.argv, run.step.timeout_s, sink)
        now = remote_hash_of(out)
    if now != local:
        return 1, "renet on %s is still %s after `%s`, not the proof tree's %s; log %s" % (
            machine,
            now[:12] or "<none>",
            shlex.join(setup),
            local[:12],
            log_path,
        )
    return 0, "renet on %s was %s, now the proof tree's %s (`%s`)" % (
        machine,
        remote[:12],
        local[:12],
        shlex.join(setup),
    )


# THE TARGET PREFLIGHT (2026-12-11). Two environment causes held a whole target one box at a time (hostinger, 25 boxes): the docker daemons ran the replaced renet ("restart-services --include-docker needed"), then a nightly IP change got the bench allowlist to refuse every account call. `run_preflight` checks each cause ONCE: the account call of the target's config (`plan status`, an authenticated read) before anything of the target runs, and, per machine of a renet-hash box and after its provision, the registry's own stale-binary step (`machine status -o json`: the CLI compares the renet each daemon runs with the binary on disk, which the provision just made the snapshot's). A red answer is `(rc, cause, fix)`; `run_target` then skips every box of the target and names one ready `worklist.py --add` line.
PREFLIGHT_ACCOUNT_ARGV = ("./rdc.sh", "--config", "{config}", "plan", "status")
PREFLIGHT_TIMEOUT_S = 300
DOCKER_UNIT_RE = re.compile(r"^rediacc-docker-\d+\.service$")
ALLOWLIST_PREFLIGHT = "PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_access preflight"
EDGE_STATUS = 403


def edge_status():
    """The HTTP status of the bench root from this machine (`bench_access._probe_local`); an unreachable bench raises."""
    return bench_access._probe_local()


def _stale_of(answer):
    """`stale_binary` of a `machine status -o json` answer (nested under `data`, or top level); None when the answer carries none."""
    if not isinstance(answer, dict):
        return None
    data = answer.get("data")
    if isinstance(data, dict) and "stale_binary" in data:
        return data["stale_binary"]
    return answer.get("stale_binary")


def _json_of(text):
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end < start:
        return None
    try:
        return json.loads(text[start : end + 1])
    except ValueError:
        return None


def _stale_units(stale):
    return sorted(
        {
            str(e.get("unit") or e.get("exe") or e.get("pid") or json.dumps(e, sort_keys=True))
            for e in stale
            if isinstance(e, dict)
        }
    )


def _preflight_log(main, target, what):
    stamp = datetime.datetime.now(datetime.UTC).strftime("%Y%m%dT%H%M%SZ")
    path = pathlib.Path(main) / LOG_REL / ("%s-preflight-%s-%s.log" % (stamp, target, what))
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def _account_preflight(tree, main, target, probe):
    try:
        config = LT.target_entry(target).get("config")
    except ValueError as exc:
        return (
            1,
            "the registry cannot name the rdc config of %s: %s" % (target, exc),
            ("fix .ci/config/proof-tiers.json for target %s" % target),
        )
    if not isinstance(config, str):
        return (
            1,
            "the registry names no rdc config for %s, so no account call can be made" % target,
            ("add a config to target %s in .ci/config/proof-tiers.json" % target),
        )
    argv = [a.replace("{config}", config) for a in PREFLIGHT_ACCOUNT_ARGV]
    log_path = _preflight_log(main, target, "account")
    with open(log_path, "w", encoding="utf-8") as sink:
        rc, out = _logged(tree, argv, PREFLIGHT_TIMEOUT_S, sink)
    if rc == 0:
        return 0, "", ""
    call = shlex.join(argv)
    if str(EDGE_STATUS) in out:
        try:
            status = probe()
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
            return (
                1,
                (
                    "the account call answered %d and the allowlist probe of the bench root failed (%s: %s), so the cause is unconfirmed; log %s"
                    % (EDGE_STATUS, type(exc).__name__, exc, log_path)
                ),
                ALLOWLIST_PREFLIGHT,
            )
        if status == EDGE_STATUS:
            return (
                1,
                (
                    "the bench IP allowlist refuses this machine: the account call `%s` and the bench root both answer %d; log %s"
                    % (call, EDGE_STATUS, log_path)
                ),
                ALLOWLIST_PREFLIGHT,
            )
    reason = first_refusal(out) or "no output"
    return (
        1,
        "the account API refused `%s` (rc=%d): %s; log %s"
        % (
            call,
            rc,
            reason[:200],
            log_path,
        ),
        "read %s, then run `%s`" % (log_path, call),
    )


def _daemon_preflight(tree, main, target, machine):
    try:
        config = LT.target_entry(target).get("config")
        run = None
        for check in LT.registry().values():
            if target not in check.targets:
                continue
            for cand in LT.expand(check, target, machine):
                if cand.step.expect == LT.EXPECT_STALE_BINARY_EMPTY:
                    run = cand
                    break
            if run:
                break
    except ValueError as exc:
        return (
            1,
            "the registry cannot name the status step of %s: %s" % (machine, exc),
            ("fix .ci/config/proof-tiers.json for target %s" % target),
        )
    if run is None:
        return (
            1,
            "the registry has no stale-binary step for %s on %s" % (machine, target),
            ("add one to the renet check in .ci/config/proof-tiers.json"),
        )
    log_path = _preflight_log(main, target, "daemons-%s" % machine)
    with open(log_path, "w", encoding="utf-8") as sink:
        rc, out = _logged(tree, run.argv, run.step.timeout_s, sink, stdout_only=True)
    status = shlex.join(run.argv)
    if rc != 0:
        return (
            1,
            "the daemon probe `%s` failed (rc=%d): %s; log %s"
            % (
                status,
                rc,
                (first_refusal(out) or "no output")[:200],
                log_path,
            ),
            "run `%s` by hand and read %s" % (status, log_path),
        )
    stale = _stale_of(_json_of(out))
    if stale is None:
        return (
            1,
            "the daemon probe `%s` answered no stale_binary; log %s" % (status, log_path),
            ("run `%s` by hand" % status),
        )
    if stale == []:
        return 0, "", ""
    if not isinstance(stale, list):
        return (
            1,
            "stale_binary of %s is %s, not a list; log %s"
            % (
                machine,
                json.dumps(stale),
                log_path,
            ),
            "run `%s` by hand" % status,
        )
    cure = "./rdc.sh --config %s machine restart-services %s" % (config, machine)
    units = ", ".join(_stale_units(stale)) or json.dumps(stale)
    if all(isinstance(e, dict) and DOCKER_UNIT_RE.match(str(e.get("unit") or "")) for e in stale):
        return (
            1,
            "docker daemons on %s run the replaced renet: %s" % (machine, units),
            (cure + " --include-docker"),
        )
    return 1, "processes on %s run the replaced renet: %s" % (machine, units), cure


# THE DAEMON RESTART (2026-12-11). A provision that replaces the renet on a machine leaves every repo's docker daemon running the old one, so the daemon preflight (and every box) went red for the same cause each cycle, and a manual restart could never get ahead of the next cycle's provision. After a provision that replaced renet, `run_restart` runs `machine restart-services <m> --include-docker` itself (a restart only, never a delete) and waits for the job. Exit codes of the CLI (`EXIT_CODES`): 15 BUSY (another job holds the machine's scope: the holder's job id is in the output, wait on it and ask again), 16 FOLLOW_LOST and 130 DETACHED (the restart job keeps running: `job wait` on its id).
RESTART_TIMEOUT_S = 3600
RESTART_WAIT = "30m"
RESTART_ATTEMPTS = 3
RC_BUSY = 15
RC_FOLLOW_LOST = 16
RC_DETACHED = 130
JOB_ID_RE = re.compile(r"\bj[0-9a-f]{1,16}-[0-9a-f]{8}\b")
# What rdc says of an app that does not run after the restart (warnUnhealthyRepos in packages/cli).
NOT_HEALTHY_RE = re.compile(r"Repository not healthy after the restart: (\S+)")
REPLACED_RE = re.compile(r"^renet on \S+ was [0-9a-f]+, now the proof tree's")


def provision_replaced(detail):
    """Whether `run_provision`'s green detail says it replaced the machine's renet (`renet on <m> was <old>, now the proof tree's <new>`)."""
    return bool(REPLACED_RE.match(detail or ""))


def run_restart(tree, main, target, machine):
    """`(rc, cause, fix)`: the docker daemons of `machine` restarted onto the renet a provision just installed. `restart-services --include-docker` runs from the proof tree and is waited for; BUSY waits on the holder (`job wait`) and asks again, a lost follow or a detach waits on the restart's own job. rc 0 has the command in `fix`; a red answer names what failed. The caller re-reads `stale_binary` after a green one."""
    try:
        config = LT.target_entry(target).get("config")
    except ValueError as exc:
        return (
            1,
            "the registry cannot name the rdc config of %s: %s" % (target, exc),
            ("fix .ci/config/proof-tiers.json for target %s" % target),
        )
    if not isinstance(config, str):
        return (
            1,
            "the registry names no rdc config for %s, so no restart can run" % target,
            ("add a config to target %s in .ci/config/proof-tiers.json" % target),
        )
    restart = ["./rdc.sh", "--config", config, "machine", "restart-services", machine]
    restart.append("--include-docker")
    fix = shlex.join(restart)
    log_path = _preflight_log(main, target, "restart-%s" % machine)
    with open(log_path, "w", encoding="utf-8") as sink:
        why = protected.refusal(restart, _utc_now())
        if why:
            return RC_PROTECTED, "the daemons of %s are not restarted now: %s" % (machine, why), fix
        rc, out = _logged(tree, restart, RESTART_TIMEOUT_S, sink)
        # RESTART_ATTEMPTS holder waits, so one more restart than waits: the answer of the last restart is handled like any other (a lost follow or a detach waits on its own job), and only a BUSY answer with no wait left ends the loop.
        for attempt in range(RESTART_ATTEMPTS + 1):
            if rc == 0:
                return 0, "daemons on %s restarted" % machine, fix
            if rc not in (RC_BUSY, RC_FOLLOW_LOST, RC_DETACHED):
                down = sorted(set(NOT_HEALTHY_RE.findall(out)))
                if down and "renet daemon restart failed" not in out:
                    # The daemons did restart. The same command again would restart every one of them for an app that does not start.
                    return (
                        1,
                        "the daemons on %s restarted, but no healthy app is behind %s; log %s"
                        % (machine, ", ".join(down), log_path),
                        shlex.join(["./rdc.sh", "--config", config, "machine", "health", machine])
                        + ", then rdc repo up for each app it names",
                    )
                return (
                    1,
                    "`%s` failed (rc=%d): %s; log %s"
                    % (
                        fix,
                        rc,
                        (first_refusal(out) or "no output")[:200],
                        log_path,
                    ),
                    fix,
                )
            job = JOB_ID_RE.search(out)
            if not job:
                return (
                    1,
                    "`%s` answered rc=%d with no job id to wait on; log %s"
                    % (
                        fix,
                        rc,
                        log_path,
                    ),
                    fix,
                )
            if rc == RC_BUSY and attempt == RESTART_ATTEMPTS:
                break
            wait = ["./rdc.sh", "--config", config, "job", "wait", job.group(0)]
            wait += ["--machine", machine, "--timeout", RESTART_WAIT]
            wrc, wout = _logged(tree, wait, RESTART_TIMEOUT_S, sink)
            if wrc != 0:
                return (
                    1,
                    "waiting on job %s of %s ended rc=%d: %s; log %s"
                    % (
                        job.group(0),
                        machine,
                        wrc,
                        (first_refusal(wout) or "no output")[:200],
                        log_path,
                    ),
                    shlex.join(wait),
                )
            if rc != RC_BUSY:
                return 0, "daemons on %s restarted (job %s)" % (machine, job.group(0)), fix
            # The holder finished; the restart itself has not run yet, and the wait may have outlasted the night window.
            why = protected.refusal(restart, _utc_now())
            if why:
                return (
                    RC_PROTECTED,
                    "the daemons of %s are not restarted now: %s" % (machine, why),
                    fix,
                )
            rc, out = _logged(tree, restart, RESTART_TIMEOUT_S, sink)
    return (
        1,
        "`%s` still answered rc=%d (busy) after %d wait(s); log %s"
        % (
            fix,
            rc,
            RESTART_ATTEMPTS,
            log_path,
        ),
        fix,
    )


def run_preflight(tree, main, target, machine=None, probe=None):
    """`(rc, cause, fix)` of one preflight of `target`: the account call when `machine` is None, else the daemon check of `machine`. rc 0 has an empty cause. A probe that itself fails is a red answer that says so; nothing passes silently."""
    if machine is None:
        return _account_preflight(tree, main, target, probe or edge_status)
    return _daemon_preflight(tree, main, target, machine)


def preflight_item(me, target, cause, fix):
    """The one ready `worklist.py --add` line of a target's red preflight."""
    text = "(%s) proof cycle preflight red for %s: %s; fix: %s" % (me, target, cause, fix)
    return "%s --add %s %s" % (WORKLIST, me, shlex.quote(text))


# What reading the plan graph raises (`open_prerequisites`).
GRAPH_ERRORS = (OSError, ValueError, RuntimeError, ImportError, AttributeError, KeyError, TypeError)


def open_prerequisites(main, rows):
    """`{(plan, sig): refusal}` of the VERIFIED `rows` whose box `--plan-tick` refuses for an unfinished prerequisite, judged by that verb's own gate (`wl_tickproven.dep_refusal`). A gate that cannot be read holds nothing back: `--plan-tick` judges the printed line again."""
    held = {}
    for row in rows:
        key = (str(row.get("plan")), str(row.get("box")))
        if key in held:
            continue
        try:
            why = _hooks_module("wl_tickproven").dep_refusal(main, *key)
        except GRAPH_ERRORS as exc:
            log.error(
                "proof cycle: the prerequisites of %s#%s cannot be read (%s: %s); --plan-tick judges them"
                % (*key, type(exc).__name__, exc)
            )
            continue
        if why:
            held[key] = why
    return held


def default_freeze(main, at, pr_head=None):
    return worktree_proof.make_proof(
        main,
        at,
        seed=worktree_proof._default_seed,
        procs=worktree_proof.live_processes,
        pr_head=pr_head,
    )


@dataclasses.dataclass
class Runners:
    """Every outside effect of a cycle, injectable: the tests fake each one."""

    freeze: Callable[[Any, Any], str] = default_freeze
    is_proof: Callable[[Any], bool] = worktree_proof.is_proof_tree
    fresh: Callable[[Any], Any] = worktree_proof.assert_fresh
    collect: Callable[[Any, Sequence[str]], list[LiveBox]] = collect_boxes
    # `ticked(main, boxes)` answers the `(plan, sig)` pairs the main checkout already ticks.
    ticked: Callable[[Any, Sequence[LiveBox]], set] = ticked_on_live
    # `verified(tree, main, boxes, sha)` answers `{(plan, sig): row}` of the boxes the ledger already holds a VERIFIED row of at the snapshot or an equal-input ancestor.
    verified: Callable[[Any, Any, Sequence[LiveBox], str], dict] = verified_on_ledger
    # `accepted(main, boxes)` answers `{(plan, sig): row}` of the boxes whose proof the tick tool takes already.
    accepted: Callable[[Any, Sequence[LiveBox]], dict] = accepted_by_tick
    prepare: Callable[[Any], int] = run_prepare
    # `vm(tree, sha)` is the full `--changed` run; `vm(tree, sha, sides)` is the same narrowed to `sides`.
    vm: Callable[..., int] = run_vm
    # `repair(tree, sha)` is the one `vm_check --commit <sha> --failed` after a red vm step; `archive(tree)` answers `(the receipt that run reads, the snapshot tree)`.
    repair: Callable[[Any, str], int] = run_vm_failed
    archive: Callable[[Any], tuple[dict | None, str]] = snapshot_archive
    receipt: Callable[[Any, str], tuple[bool, str]] = backup_receipt
    # `drill` answers `(rc, first refusal line)`.
    drill: Callable[[Any, str], Any] = run_drill
    deploy: Callable[[Any, str], int] = run_deploy
    bench_preflight: Callable[[Any], int] = run_bench_preflight
    # `record` answers `(rc, first refusal line)`; a bare rc is read as a red box with no reason. A box after the first VERIFIED one of its `share_key` is called with `ran_by=<that row id>`.
    record: Callable[[Any, Any, LiveBox, str], Any] = run_record
    seat: Callable[[Any, str], int] = run_seat
    phases: Callable[[Any, LiveBox], Collection[str]] = box_phases
    admit: Callable[[Any, Any, Collection[str]], tuple[bool, str]] = ladder_admit
    # `full(tree, sha)` answers `(ok, why)`: the snapshot holds one full VERIFIED proof of `sha`.
    full: Callable[[Any, str], tuple[bool, str]] = full_receipt
    rows: Callable[[Any], list[dict]] = ledger_rows
    snapshot: Callable[[Any], dict | None] = worktree_proof.read_snapshot
    lock: Callable[[str], Any] = worktree_proof.proof_lock
    # `owed(tree, main, box)` answers why the box is skipped ("" proves it): its plan's feature code is absent or owed.
    owed: Callable[[Any, Any, LiveBox], str] = run_owed
    # `procs` answers `[(pid, cwd)]` of the live processes: the cycle stops what started under the proof tree during it.
    procs: Callable[[], list] = worktree_proof.live_processes
    # `deps_open(main, rows)` answers `{(plan, sig): refusal}` of the VERIFIED rows whose box waits on an unfinished prerequisite.
    deps_open: Callable[[Any, Sequence[dict]], dict] = open_prerequisites
    # `provision(tree, main, target, machine)` answers `(rc, detail)`: the machine's renet made the proof tree's before its first renet-hash box.
    provision: Callable[[Any, Any, str, str], tuple[int, str]] = run_provision
    # `preflight(tree, main, target, machine)` answers `(rc, cause, fix)`: the account call of the target (machine None) or the daemon check of one machine, before the target's boxes.
    preflight: Callable[[Any, Any, str, Any], tuple[int, str, str]] = run_preflight
    # `restart(tree, main, target, machine)` answers `(rc, cause, fix)`: the machine's docker daemons restarted after a provision replaced its renet.
    restart: Callable[[Any, Any, str, str], tuple[int, str, str]] = run_restart


@dataclasses.dataclass
class Context:
    main: pathlib.Path
    me: str
    runners: Runners
    tree: str = ""
    sha: str = ""
    pr_head: str | None = None
    # The boxes `_freeze` dropped: ticked on the live tip already, or waiting on an unfinished step.
    dropped: int = 0
    # The VERIFIED ledger rows of the boxes `_freeze` skipped as already proven (`Runners.verified`): their tick lines are printed again.
    reticked: list = dataclasses.field(default_factory=list)
    # True once the vm lane spent its one `--failed` repair (`_repair`).
    repaired: bool = False


# --------------------------------------------------------------------------- the lanes


class VmGate:
    """The vm lane's verdicts, awaited by the ladder-charged boxes. One verdict per ladder (`open_ladder`, first one wins) lets a box start the moment its own phase set is admitted; `open` is the lane's overall verdict, which answers every ladder with no verdict of its own."""

    def __init__(self, green=None):
        self.cond = threading.Condition()
        self.ladders = {}
        self.overall = None
        if green is not None:
            self.open(green)

    @property
    def green(self):
        return bool(self.overall)

    def open(self, green):
        with self.cond:
            if self.overall is None:
                self.overall = bool(green)
            self.cond.notify_all()

    def open_ladder(self, phases, green):
        with self.cond:
            self.ladders.setdefault(frozenset(phases), bool(green))
            self.cond.notify_all()

    def wait(self, phases=None):
        key = frozenset(phases or ())
        with self.cond:
            self.cond.wait_for(lambda: key in self.ladders or self.overall is not None)
            return self.ladders.get(key, self.overall)


def pin_refusal(ctx):
    """Why the proof tree's snapshot is no longer the one this cycle froze, or None."""
    snap = ctx.runners.snapshot(ctx.tree) or {}
    now = str(snap.get("sha") or "")
    if now == ctx.sha:
        return None
    return "snapshot moved under the cycle: the snapshot file names %s, the cycle froze %s" % (
        now[:12] or "nothing",
        ctx.sha[:12],
    )


def _checked(ctx):
    """The bound (`fresh`) and the pin, as one `ProofRefusedError`."""
    ctx.runners.fresh(ctx.tree)
    why = pin_refusal(ctx)
    if why:
        raise worktree_proof.ProofStaleError(why)


def vm_red_split(charged):
    """`(run, skipped)` of the ladder-charged boxes once the vm lane is red (consultant ruling 2026-12-07, worklist #e2b7df2d): a box whose `Needs:` does not name the VM (VM_FREE_NEEDS) still runs and the recorder judges its ladder itself; a `verified-vmcheck` box, and one whose need is unknown, is skipped. A box VM-free by code (`live_tier.vm_free`) never reaches here: `collect_boxes` and `box_phases` charge it no phase (review 76f6e6ed.3)."""
    run = [b for b in charged if b.need in VM_FREE_NEEDS]
    skipped = [b for b in charged if b.need not in VM_FREE_NEEDS]
    return run, skipped


def _machines_of(box):
    """The machine aliases a box's run covers: its own, or every alias of its target the registry names; () when the registry cannot say (the recorder refuses that box itself)."""
    if box.machine:
        return (box.machine,)
    try:
        check = LT.registry().get(box.check)
        return tuple(m for m in LT.machines_for(check, box.target, None) if m) if check else ()
    except ValueError:
        return ()


def run_target(target, boxes, ctx, gate=None, provisions=None):
    """Every box of one target, in order, the ladder-charged ones after the vm lane is green (`gate`, default green); on a red vm only `vm_red_split`'s run list (needs `none` or `bench-deploy`) still runs and the rest are skipped; a red box does not stop the next, except that once a box answers `not-live` (the deploy is not the head) or `held` (a standing guard) the later boxes of the same check and machine get that verdict, not run, and the carried verdict named (a red or held box writes nothing to the ledger).
    A `held` box (`live_proof.CODE_HELD`) is printed on its own `held live:<target>` line and does not red the target. With `provisions` (a list), the first renet-hash box of each machine whose ladder is admitted (no phase, or a green gate for its phases) first runs `Runners.provision` for it, once, and each `(machine, rc, detail)` is appended there. The bound and the pin are re-checked first, and the pin again before every box: once the snapshot moved, no further box of the target runs."""
    try:
        _checked(ctx)
    except worktree_proof.ProofRefusedError as exc:
        return Outcome(1, "snapshot refused: %s" % exc)
    mine = [b for b in boxes if b.target == target]
    moved: list[str] = []
    unrun: list[str] = []
    red: list[tuple[str, str]] = []
    held: list[tuple[str, str]] = []
    carried: dict[tuple[str, str | None], tuple[str, str]] = {}
    # THE SHARED RUN (operator ruling ASKED:2026-12-15T11:48Z): the first VERIFIED row id of each `share_key`, and the first red one the steps gave.
    shared: dict[tuple, str] = {}
    shared_red: dict[tuple, tuple[str, str]] = {}
    provisioned: set[str] = set()
    # `{machine: why}`: a machine the do-not-touch list kept as it is, whose renet-hash boxes are held.
    kept: dict[str, str] = {}
    # The `vm` recorder run of each check a hostinger box needed first: `{check id: (rc, reason)}`.
    vm_runs: dict[str, tuple[int, str]] = {}
    # The first red preflight `(cause, fix)` of the target; once set, no box of the target runs and none is held on its own.
    pre_red: list[tuple[str, str]] = []
    pre_skipped: list[str] = []

    def preflight(machine=None):
        if pre_red:
            return
        rc, cause, fix = ctx.runners.preflight(ctx.tree, ctx.main, target, machine)
        if rc != 0 and fix == ALLOWLIST_PREFLIGHT:
            # This machine's address rotates nightly, and the fix is one routine command. Run it and ask once more: on 2026-12-23 a night cycle ended with its bench boxes unrun for want of it.
            ctx.runners.bench_preflight(ctx.tree)
            rc, cause, fix = ctx.runners.preflight(ctx.tree, ctx.main, target, machine)
        if rc != 0:
            pre_red.append((cause, fix))

    def provision(box):
        if provisions is None or box.deploy != LT.RENET_HASH:
            return
        if box.phases and gate is not None and not gate.wait(box.phases):
            # An unadmitted ladder: the recorder refuses the box before any step, so its machine's renet is not replaced and its daemons are not restarted for it (the restart is 36 minutes of production docker restarts).
            return
        for machine in _machines_of(box):
            if machine in provisioned:
                continue
            if pre_red:
                # A machine of this box already reded the target: no further machine is mutated, and `record` skips the box.
                return
            provisioned.add(machine)
            rc, detail = ctx.runners.provision(ctx.tree, ctx.main, target, machine)
            provisions.append((machine, rc, detail))
            if rc == RC_PROTECTED:
                kept[machine] = detail
            if rc != 0:
                continue
            if provision_replaced(detail):
                rrc, cause, fix = ctx.runners.restart(ctx.tree, ctx.main, target, machine)
                provisions.append((machine, rrc, cause))
                if rrc == RC_PROTECTED:
                    kept[machine] = cause
                    continue
                if rrc != 0:
                    pre_red.append((cause, fix))
                    continue
            preflight(machine)

    def record(box):
        why = moved[0] if moved else pin_refusal(ctx)
        if why:
            moved[:] = [why]
            unrun.append(box.sig)
            return
        if pre_red:
            pre_skipped.append(box.sig)
            return
        key = (box.check, box.machine)
        share = share_key(box, ctx.sha)
        if key in carried or share in shared_red:
            first, first_reason = carried[key] if key in carried else shared_red[share]
            into = held if HELD_RE.match(first_reason) else red
            into.append(
                (box.sig, "%s (verdict carried from box %s, not run)" % (first_reason, first))
            )
            return
        provision(box)
        if pre_red:
            pre_skipped.append(box.sig)
            return
        if kept and box.deploy == LT.RENET_HASH:
            why = next((kept[m] for m in _machines_of(box) if m in kept), "")
            if why:
                held.append((box.sig, "%s %s: %s" % (R.NOT_VERIFIED, CODE_HELD, why)))
                return
        ran_by = shared.get(share)
        if ran_by:
            answer = ctx.runners.record(ctx.tree, ctx.main, box, ctx.me, ran_by=ran_by)
        else:
            answer = ctx.runners.record(ctx.tree, ctx.main, box, ctx.me)
        rc, reason = answer if isinstance(answer, tuple) else (answer, "")
        if rc != 0 and box.target in LT.VM_FIRST_TARGETS and VM_FIRST_RE.match(reason or ""):
            if box.check not in vm_runs:
                vm_box = dataclasses.replace(
                    box, target=LT.VM_TARGET, machine=None, phases=frozenset()
                )
                vm_answer = ctx.runners.record(ctx.tree, ctx.main, vm_box, ctx.me)
                vm_runs[box.check] = vm_answer if isinstance(vm_answer, tuple) else (vm_answer, "")
            vm_rc, vm_reason = vm_runs[box.check]
            if vm_rc != 0:
                rc, reason = (
                    vm_rc,
                    "%s (the vm run of check %s on the ops VMs is red)"
                    % (
                        vm_reason or "rc=%d, no refusal line in its log" % vm_rc,
                        box.check,
                    ),
                )
            elif ran_by:
                answer = ctx.runners.record(ctx.tree, ctx.main, box, ctx.me, ran_by=ran_by)
                rc, reason = answer if isinstance(answer, tuple) else (answer, "")
            else:
                answer = ctx.runners.record(ctx.tree, ctx.main, box, ctx.me)
                rc, reason = answer if isinstance(answer, tuple) else (answer, "")
        if rc == 0 and not ran_by:
            rid = _row_id_of(ctx, box)
            if rid:
                shared[share] = rid
        if rc != 0:
            if HELD_RE.match(reason or ""):
                held.append((box.sig, reason))
                carried[key] = (box.sig, reason)
                return
            red.append((box.sig, reason or "rc=%d, no refusal line in its log" % rc))
            if NOT_LIVE_RE.match(reason or ""):
                carried[key] = (box.sig, reason)
            elif not ran_by and SHARED_RED_RE.match(reason or ""):
                shared_red[share] = (box.sig, reason)

    if mine:
        preflight()
    for box in mine:
        if not box.phases:
            record(box)
    blocked = []
    charged = [b for b in mine if b.phases]
    # The boxes whose ladder is admitted earliest (the account side) go first.
    charged.sort(key=lambda b: "renet" in b.phases)
    for box in charged:
        if gate is None or gate.wait(box.phases) or vm_red_split([box])[0]:
            record(box)
        else:
            blocked.append(box.sig)
    detail = "%d box(es), %d red" % (len(mine), len(red) + len(blocked) + len(unrun))
    if held:
        detail += ", %d held" % len(held)
    if blocked:
        detail += "; vm red, not run: %s" % " ".join(blocked)
    if moved:
        detail += "; %s, not run: %s" % (moved[0], " ".join(unrun))
    name = "live:%s" % target
    lines = reason_lines(name, red) + reason_lines(name, held, kind="held")
    if pre_red:
        cause, fix = pre_red[0]
        detail += "; preflight red, %d box(es) not run: %s" % (
            len(pre_skipped),
            " ".join(pre_skipped),
        )
        lines.append(preflight_item(ctx.me, target, cause, fix))
    return Outcome(1 if red or blocked or moved or pre_red else 0, detail, lines)


def share_key(box, sha):
    """The key boxes of one cycle share a run by (THE SHARED RUN): target, check, machine, region (a cycle names none) and head."""
    return (box.target, box.check, box.machine, None, sha)


def _row_id_of(ctx, box):
    """The id of the newest VERIFIED ledger row of `box` (its plan, signature, target and check), or None."""
    try:
        rows = ctx.runners.rows(ctx.main)
    except (CycleRefusedError, OSError, ValueError):
        return None
    for row in reversed(rows):
        if (
            row.get("status") == R.VERIFIED
            and row.get("plan") == box.plan
            and row.get("box") == box.sig
            and row.get("target") == box.target
            and (row.get("check") or {}).get("id") == box.check
        ):
            return row.get("id")
    return None


def provision_outcome(provisions):
    """The `provision:<target>` step of the renet provisions a target ran (`(machine, rc, detail)`, run_target): red when any is red. A provision the do-not-touch list refused is held, not red."""
    if not provisions:
        return Outcome(0, "not run: no renet-hash box of the target started")
    rc = next((rc for _m, rc, _d in provisions if rc not in (0, RC_PROTECTED)), 0)
    return Outcome(rc, "; ".join(detail for _m, _rc, detail in provisions))


def reason_lines(name, red, kind="red"):
    """One `<kind> <name> <n> box(es): <reason> [<sigs>]` line per distinct reason of `red` (`(sig, reason)` pairs), in first-seen order; `kind` is `red` or `held`."""
    by_reason: dict[Any, list[Any]] = {}
    for sig, why in red:
        by_reason.setdefault(why, []).append(sig)
    return [
        "%s %s %d box(es): %s [%s]" % (kind, name, len(sigs), why, " ".join(sigs))
        for why, sigs in by_reason.items()
    ]


class Lane:
    """One lane: `names` are the step lines it yields, and calling it runs the lane and returns `[(name, Outcome)]`."""

    def __init__(self, names, body):
        self.names = list(names)
        self._body = body

    def __call__(self):
        return self._body()


def _vm_lane(ctx, targets, gate, missing):
    asked = VM in targets

    def body():
        if not (asked or missing):
            gate.open(True)
            return [
                (VM, Outcome(0, "skipped: vm not in --targets and no box waits on a VM receipt"))
            ]
        out, green = [], False
        try:
            drills = _drills_step(ctx)
            if drills is not None:
                out.append(("drills", drills))
                if drills.rc != 0:
                    return out
            early = _account_first(ctx, asked, missing, gate)
            if early is not None and early.rc != 0:
                if not asked:
                    early = _renet_beside_red_account(ctx, asked, missing, early, gate)
                out.append((VM, early))
                return out
            if early is not None and not asked and all(ladder.ok for ladder in missing):
                out.append((VM, early))
                green = True
                return out
            result = _renet_after(ctx, asked, missing, early)
            out.append((VM, result))
            if result.rc != 0:
                return out
            still = _judge(ctx, missing)
            for ladder in missing:
                gate.open_ladder(ladder.phases, ladder.ok)
            if still:
                why = "%s after a green vm:check --changed; the full run takes every phase: %s" % (
                    _ladder_text(still),
                    vm_full_command(ctx.tree, ctx.sha),
                )
                out.append(("ladder", Outcome(1, why)))
                return out
            green = True
            return out
        finally:
            gate.open(green)

    return Lane([VM], body)


def _bench_lane(ctx, live_names, boxes, gate):
    needed = {BENCH_DEPLOYS.get(b.deploy) for b in boxes if b.target == BENCH}
    kinds = sorted(k for k in needed if k)
    names = [BENCH] + (["live:%s" % BENCH] if BENCH in live_names else [])

    def body():
        rc = 0
        if kinds:
            ctx.runners.bench_preflight(ctx.tree)
        failed = ""
        for kind in kinds:
            rc = ctx.runners.deploy(ctx.tree, kind)
            if rc != 0:
                failed = kind
                break
        detail = (
            "%s from %s" % (", ".join(kinds), ctx.sha[:12])
            if kinds
            else "no bench box needs a deploy"
        )
        if rc != 0:
            last = LAST_DEPLOY_LINE.get(failed, "")
            if last:
                detail += ": %s" % last
            # The stdout step lines print in fixed order once every lane ends (after the vm lane); this stderr line tells the operator now.
            sys.stderr.write(
                "step bench rc=%d %s (lane finished; stdout line follows at the end)\n"
                % (rc, detail)
            )
        out = [(BENCH, Outcome(rc, detail))]
        if BENCH not in live_names:
            return out
        if rc != 0:
            mine = [b.sig for b in boxes if b.target == BENCH]
            why = "bench deploy red, %d box(es) not run: %s" % (len(mine), " ".join(mine))
            return [*out, ("live:%s" % BENCH, Outcome(1, why))]
        return [*out, ("live:%s" % BENCH, run_target(BENCH, boxes, ctx, gate))]

    return Lane(names, body)


def lanes_of(targets, boxes, ctx, missing=()):
    """The cycle's lanes in step-line order: vm, bench (the deploy, then the bench boxes), then one per other live target."""
    live_names = [t for t in targets if t != VM]
    gate = VmGate()
    lanes = [_vm_lane(ctx, targets, gate, list(missing)), _bench_lane(ctx, live_names, boxes, gate)]
    for target in live_names:
        if target == BENCH:
            continue
        lanes.append(_target_lane(target, boxes, ctx, gate))
    return lanes


def _target_lane(target, boxes, ctx, gate):
    """The lane of one live target other than bench: `provision:<target>` first when a renet-hash box of it is collected (the renet provisions run_target ran before that machine's first such box), then `live:<target>`."""
    name = "live:%s" % target
    renet = any(b.target == target and b.deploy == LT.RENET_HASH for b in boxes)
    names = (["provision:%s" % target] if renet else []) + [name]

    def body():
        provisions: list[Any] | None = [] if renet else None
        result = run_target(target, boxes, ctx, gate, provisions)
        out = [("provision:%s" % target, provision_outcome(provisions))] if renet else []
        return [*out, (name, result)]

    return Lane(names, body)


# What a lane's runners raise (a subprocess that cannot start, a broken ledger line, a refused snapshot): reported as that lane's red, so a crashed lane never stops the tick lines of the others.
LANE_ERRORS = (*worktree_proof.ERRORS, ImportError, KeyError, TypeError)


def _lane_result(lane, future):
    try:
        return future.result()
    except LANE_ERRORS as exc:
        why = "the lane raised %s: %s" % (type(exc).__name__, exc)
        return [(name, Outcome(1, why)) for name in lane.names]


def run_parallel(lanes):
    """Each lane in its own worker, so a slow or red lane neither waits for nor stops another. Results in `lanes` order."""
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(lanes)) as pool:
        futures = [pool.submit(lane) for lane in lanes]
        return [_lane_result(lane, f) for lane, f in zip(lanes, futures, strict=True)]


# --------------------------------------------------------------------------- the printed lines


def tick_lines(rows, me, sha):
    """`(lines, plans)`: one ready `--plan-tick` line per VERIFIED row, and the plans they tick in first-seen order."""
    lines, plans = [], []
    for row in rows:
        check = row.get("check")
        check_id = check.get("id", "") if isinstance(check, dict) else str(check or "")
        evidence = "live-proof %s VERIFIED %s %s rc=0 at proof snapshot %s" % (
            row.get("id"),
            row.get("target"),
            check_id,
            sha[:12],
        )
        plan = str(row.get("plan"))
        lines.append(
            "%s --plan-tick %s %s %s %s --write"
            % (WORKLIST, me, shlex.quote(plan), row.get("box"), shlex.quote(evidence))
        )
        if plan not in plans:
            plans.append(plan)
    return lines, plans


def prerequisite_text(why):
    """The prerequisites a `--plan-tick` refusal names, without its list of exits: the waiver among them is ruled out here."""
    return why.split(" Exits", 1)[0].strip()


def commit_line(count, plans, sha, task):
    """The one pathspec-form commit of the whole tick batch."""
    subject = "chore(plans): tick %d live box(es) proved at proof snapshot %s" % (count, sha[:12])
    trailer = "PR-TASK: %s" % (task or "<PR-TASK id>")
    files = " ".join(shlex.quote(p) for p in (*TICKED_FILES, *plans))
    return "git commit -m %s -m %s -- %s" % (shlex.quote(subject), shlex.quote(trailer), files)


# --------------------------------------------------------------------------- the cycle


def _print(line):
    sys.stdout.write(line + "\n")
    sys.stdout.flush()


STEP_STAMPED = re.compile(r"^step \S+ rc=-?\d+\b")


def _utc_now():
    return datetime.datetime.now(datetime.UTC)


def _stamp(moment):
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def _step_file_emit(main, clock=_utc_now):
    """The default `emit`: each line to stdout, and each `step ...` line also to `steps-<UTC stamp>.log` under the main checkout's proof-cycle cache folder, so a reader finds the newest cycle's steps without the terminal. A saved `step <name> rc=<n>` line carries ` gap=<n>s start=<UTC> end=<UTC>`: its end is the moment the line is emitted and its start the previous step line's end (this emitter's creation for the first). It is the time between two reports, never a step's own wall: the live lanes run side by side and their step lines are emitted together once every lane is back, so the first of them carries the whole parallel stretch and the rest about none (review cb73f577.1).
    Stdout keeps the plain line, and a lock keeps the stamps whole if a lane ever emits from its worker (review cb73f577.2)."""
    begun = clock()
    path = main / LOG_REL / ("steps-%s.log" % begun.strftime("%Y%m%dT%H%M%SZ"))
    state = {"last": begun}
    guard = threading.Lock()

    def emit(line):
        _print(line)
        if line.startswith("step "):
            with guard:
                text = line
                if STEP_STAMPED.match(line):
                    end = clock()
                    start, state["last"] = state["last"], end
                    text = "%s gap=%ds start=%s end=%s" % (
                        line,
                        max(0, round((end - start).total_seconds())),
                        _stamp(start),
                        _stamp(end),
                    )
                try:
                    path.parent.mkdir(parents=True, exist_ok=True)
                    with open(path, "a", encoding="utf-8") as sink:
                        sink.write(text + "\n")
                except OSError as exc:
                    log.error("proof cycle step file %s: %s" % (path, exc))

    return emit


def _freeze(ctx, at, live_names):
    """`(Outcome, boxes)` of the freeze: the proof tree synced to `at` and the live boxes of its snapshot collected."""
    runners, main = ctx.runners, ctx.main
    try:
        tree = (
            runners.freeze(main, at, pr_head=ctx.pr_head)
            if ctx.pr_head is not None
            else runners.freeze(main, at)
        )
    except worktree_proof.ERRORS as exc:
        return Outcome(1, "refused: %s" % exc), []
    if os.path.realpath(tree) == os.path.realpath(main):
        why = "refused: %s is the main checkout's own tree, never a proof tree" % tree
        return Outcome(1, why), []
    if not runners.is_proof(tree):
        return Outcome(1, "refused: %s is no proof tree" % tree), []
    snap = runners.snapshot(tree) or {}
    ctx.tree, ctx.sha = str(tree), str(snap.get("sha") or "")
    if not ctx.sha:
        return Outcome(1, "refused: the proof tree %s has no snapshot" % tree), []
    try:
        boxes = runners.collect(tree, live_names)
        ticked = runners.ticked(main, boxes)
        boxes = [b for b in boxes if (b.plan, b.sig) not in ticked]
        # A proof of a box that waits on an unfinished step ticks nothing, so the step comes first and the box is not run.
        waiting = runners.deps_open(main, [{"plan": b.plan, "box": b.sig} for b in boxes])
        boxes = [b for b in boxes if (b.plan, b.sig) not in waiting]
    except (OSError, ValueError, ImportError, CycleRefusedError) as exc:
        return Outcome(1, "the live boxes cannot be collected: %s" % exc), []
    try:
        proven = runners.verified(tree, main, boxes, ctx.sha)
    except (OSError, ValueError, ImportError, CycleRefusedError) as exc:
        why = "the ledger cannot be read to skip the boxes it already holds VERIFIED: %s"
        return Outcome(1, why % exc), []
    boxes = [b for b in boxes if (b.plan, b.sig) not in proven]
    try:
        accepted = runners.accepted(main, boxes)
    except GRAPH_ERRORS as exc:
        # Proving a box once more is the safe side of an unread judgment.
        log.error("proof cycle: the tick tool cannot judge the existing proofs: %s" % exc)
        accepted = {}
    boxes = [b for b in boxes if (b.plan, b.sig) not in accepted]
    ctx.reticked = [*proven.values(), *accepted.values()]
    detail = "snapshot %s behind %s, %d live box(es)" % (
        ctx.sha[:12],
        snap.get("behind"),
        len(boxes),
    )
    if ticked:
        detail += ", %d already ticked on the live tip (not re-proved)" % len(ticked)
    if proven:
        detail += (
            ", %d already VERIFIED on the ledger (not re-proved, tick lines printed again)"
            % len(proven)
        )
    if accepted:
        detail += (
            ", %d with a proof the tick tool accepts (not re-proved, tick lines printed again)"
            % len(accepted)
        )
    if waiting:
        named = ", ".join(sorted("%s#%s" % (p.rsplit("/", 1)[-1], sig) for p, sig in waiting))
        detail += ", %d wait on an unfinished step (not proved): %s" % (len(waiting), named)
    ctx.dropped = len(ticked) + len(waiting)
    if snap.get("mode") == worktree_proof.MODE_PR_HEAD:
        detail += ", pr-head #%s" % snap.get("pr")
    return Outcome(0, detail), boxes


def _judge(ctx, ladders):
    """Judge each ladder again; the ones still unadmitted."""
    for ladder in ladders:
        try:
            ladder.ok, ladder.why = ctx.runners.admit(ctx.tree, ctx.main, ladder.phases)
        except (OSError, ValueError) as exc:
            ladder.ok, ladder.why = False, "cannot-judge: %s" % exc
    return [ladder for ladder in ladders if not ladder.ok]


def _ladder_text(missing):
    """What the unadmitted ladders wait on, one clause each."""
    clauses = []
    for ladder in missing:
        where = ", ".join(sorted({b.target for b in ladder.boxes}))
        clauses.append(
            "no VM receipt admits the snapshot tree for the %s phase (%s), and %d box(es) of %s need it"
            % (" and ".join(sorted(ladder.phases)), ladder.why, len(ladder.boxes), where)
        )
    return "; ".join(clauses)


def _preflight(ctx, boxes, vm_asked):
    """`(Outcome, boxes to run, unadmitted ladders)`, before anything is deployed: the boxes no run can verify are held, and the VM ladder of every other box is judged over the snapshot tree."""
    held = [b for b in boxes if b.deploy == LT.UNRECORDED]
    rest = [b for b in boxes if b.deploy != LT.UNRECORDED]
    owed = {(b.plan, b.sig): ctx.runners.owed(ctx.tree, ctx.main, b) for b in rest}
    skipped = [b for b in rest if owed[(b.plan, b.sig)]]
    rest = [b for b in rest if not owed[(b.plan, b.sig)]]
    memo: dict[Any, Any] = {}
    ladders: dict[Any, Any] = {}
    for box in rest:
        key = (box.plan, box.check, box.target)
        if key not in memo:
            try:
                memo[key] = frozenset(ctx.runners.phases(ctx.tree, box))
            except (OSError, ValueError, ImportError, AttributeError):
                # An unreadable plan or registry: the recorder refuses the box itself, with its own reason.
                memo[key] = frozenset()
        if memo[key]:
            ladders.setdefault(memo[key], Ladder(memo[key])).boxes.append(box)
    missing = _judge(ctx, list(ladders.values()))
    parts = ["%d box(es) to prove" % len(rest)]
    if skipped:
        plans = sorted({b.plan.rsplit("/", 1)[-1] for b in skipped})
        parts.append(
            "%d skipped, never run: the feature code of %d plan(s) is absent or owed (%s), until a newer investigation row or a commit in the plan's Owns"
            % (len(skipped), len(plans), ", ".join(plans))
        )
    if held:
        checks = ", ".join(sorted({b.check for b in held}))
        parts.append(
            "%d held, never run: check %s has deploy `%s`, so no deploy record ties a served version to a head and no run can be VERIFIED"
            % (len(held), checks, LT.UNRECORDED)
        )
    if missing:
        how = "the vm step takes it" if vm_asked else "vm added to this cycle"
        parts.append("ladder: %s; %s" % (_ladder_text(missing), how))
    elif ladders:
        parts.append("ladder: a VM receipt admits the snapshot tree for every phase set charged")
    else:
        parts.append("ladder: no box charges a VM phase")
    # A box waits on the vm lane exactly when its ladder charges a VM phase, read as the recorder reads it.
    rest = [
        dataclasses.replace(b, phases=memo.get((b.plan, b.check, b.target), frozenset()))
        for b in rest
    ]
    return Outcome(0, "; ".join(parts)), rest, missing


def _account_first(ctx, asked, missing, gate):
    """None when no missing ladder needs the account side alone; else the Outcome of `vm_check --commit <sha> --changed --sides account`, run first so the ladders that need only that side open their gate (`gate.open_ladder`) before the renet battery. `_vm_lane` returns on a red account run with nothing more; on a green one it stops there when vm is not in --targets and every waiting ladder is now admitted, and otherwise runs the renet side alone (`_renet_after`)."""
    early = [ladder for ladder in missing if ladder.phases == ACCOUNT_SIDE]
    if not early:
        return None
    result = _vm_step(ctx, asked, early, sides=ACCOUNT_SIDE)
    if result.rc != 0:
        return result
    _judge(ctx, early)
    for ladder in early:
        gate.open_ladder(ladder.phases, ladder.ok)
    return result


def renet_only(ladders):
    """The ladders whose phase set is the renet side alone."""
    return [ladder for ladder in ladders if ladder.phases == RENET_SIDE]


def _renet_beside_red_account(ctx, asked, missing, early, gate):
    """The vm step's Outcome after a red account run `early`: the renet-only ladders still take `vm_check --commit <sha> --changed --sides renet` and open their own gate on its receipt (a narrowed receipt reads phase-missing for account, so an account-charged box still refuses); the step stays red."""
    renet = renet_only(missing)
    if not renet:
        return early
    result = _vm_step(ctx, asked, renet, sides=RENET_SIDE)
    if result.rc == 0:
        _judge(ctx, renet)
        for ladder in renet:
            gate.open_ladder(ladder.phases, ladder.ok)
    return Outcome(early.rc, "%s; the renet side alone: %s" % (early.detail, result.detail))


def _renet_after(ctx, asked, missing, early):
    """The vm step's Outcome after the account run `early` (None: no account run, so the full `--changed` run as before, except that when vm is not in --targets and every waiting ladder is renet-only, `--sides renet` alone runs, so the hostinger boxes start on the renet half). After a green account run, `vm_check --commit <sha> --changed --sides renet`: its VERIFIED receipt pairs with the account run's into one full proof of the snapshot (operator ruling ASKED:2026-12-09T08:20Z, vm_tier A NARROWED PAIR), so the account legs run once. When the snapshot then holds no full proof of the sha (`Runners.full`: the pair was refused, as for two runs of different commits), the full run follows, as it did before the pair."""
    if early is None:
        if not asked and missing and len(renet_only(missing)) == len(missing):
            return _vm_step(ctx, asked, missing, sides=RENET_SIDE)
        return _vm_step(ctx, asked, missing)
    renet = _vm_step(ctx, asked, missing, sides=RENET_SIDE)
    detail = "%s, then %s" % (early.detail, renet.detail)
    if renet.rc != 0:
        return Outcome(renet.rc, detail)
    whole, why = ctx.runners.full(ctx.tree, ctx.sha)
    if whole:
        return Outcome(0, "%s; %s" % (detail, why))
    full = _vm_step(ctx, asked, missing)
    return Outcome(
        full.rc, "%s; no full proof of the pair (%s), so %s" % (detail, why, full.detail)
    )


def _vm_step(ctx, asked, missing, sides=None):
    """The vm step's Outcome: the kept clone seated at the snapshot, then the pinned vm:check (narrowed to `sides` for the early account run)."""
    sha = ctx.sha[:12]
    waits = sum(len(ladder.boxes) for ladder in missing)
    tail = "" if asked else " (added: the ladder of %d box(es) needs its receipt)" % waits
    if ctx.runners.seat(ctx.tree, ctx.sha) != 0:
        why = "the kept clone of %s could not be seated at %s, so vm:check --commit cannot start; the seat's own lines above say why"
        return Outcome(1, why % (ctx.tree, sha) + tail)
    rc = ctx.runners.vm(ctx.tree, ctx.sha, sides) if sides else ctx.runners.vm(ctx.tree, ctx.sha)
    narrowed = " --sides %s" % ",".join(sorted(sides)) if sides else ""
    detail = "vm:check --commit %s --changed%s%s" % (sha, narrowed, tail)
    if rc != 0:
        rc, note = _repair(ctx, rc)
        detail += note
    if rc != 0 and waits:
        detail += "; %d live box(es) wait on its receipt" % waits
    if rc == 0:
        detail += vm_deferred_note(ctx.tree)
    return Outcome(rc, detail)


def _repair(ctx, red):
    """`(rc, clause)` after a vm step that answered `red`: once per cycle, when the snapshot tree's archive takes a repair (`repair_ids`), `vm_check --commit <sha> --failed` reruns its failed steps and its rc is the step's. `(red, clause)` with no run when the repair is spent or the archive takes none."""
    if ctx.repaired:
        return red, "; red again after its one --failed repair"
    try:
        receipt, tree = ctx.runners.archive(ctx.tree)
    except (OSError, ValueError, CycleRefusedError) as exc:
        return red, "; no --failed repair: the receipt cannot be read (%s)" % exc
    ids = repair_ids(receipt, tree)
    if ids is None:
        return red, ""
    ctx.repaired = True
    rc = ctx.runners.repair(ctx.tree, ctx.sha)
    named = ", ".join(sorted(ids))
    verdict = "green" if rc == 0 else "still red (rc=%d)" % rc
    return rc, "; red, then vm:check --commit %s --failed reran %s once: %s" % (
        ctx.sha[:12],
        named,
        verdict,
    )


def vm_deferred_note(tree):
    """The vm step's clause for the external legs the snapshot's receipt left to GitHub under `vm_legs=github` (agent/plans/PLAN-local-load-github-feed.md R3): the legs, each with its local `--only` command, since the ladder does not wait on them and the ready flip judges them against the PR head's e2e jobs. "" when the receipt deferred none."""
    root = pathlib.Path(tree)
    try:
        head = head_tree_of(root)
    except CycleRefusedError as exc:
        return "; the receipt's deferred legs could not be read: %s" % exc
    receipt = vm_tier.read_archive(root, head) if head else None
    legs = vm_tier.deferred_legs(receipt) if receipt else []
    if not legs:
        return ""
    return "; vm_legs=github left %d external leg(s) to GitHub, judged at the ready flip: %s" % (
        len(legs),
        ", ".join("%s (`%s`)" % (e["leg"], e.get("command")) for e in legs),
    )


def _drills_step(ctx):
    """The `drills` Outcome, or None when vm:check's receipt-first precondition already holds for the snapshot tree. A missing backup receipt runs every producing drill in order: each boots its own server over its own throwaway data, so a red one stops none of the others, and the detail names every red one with the first one's rc."""
    ok, _text = ctx.runners.receipt(ctx.tree, head_tree_of(ctx.tree))
    if ok:
        return None
    reds: list[tuple[int, str]] = []
    for name in BACKUP_DRILLS:
        got = ctx.runners.drill(ctx.tree, name)
        rc, why = got if isinstance(got, tuple) else (got, "")
        if rc != 0:
            reds.append((rc, "drill %s" % name + (": %s" % why if why else "")))
    if reds:
        return Outcome(reds[0][0], "; ".join(detail for _rc, detail in reds))
    ok, text = ctx.runners.receipt(ctx.tree, head_tree_of(ctx.tree))
    if not ok:
        return Outcome(
            1,
            "drill %s green, but the receipt is still missing: %s"
            % (" && drill ".join(BACKUP_DRILLS), text),
        )
    return Outcome(0, "drill %s" % " && drill ".join(BACKUP_DRILLS))


def _fresh_or_resync(ctx, live_names, boxes, step):
    """`(ok, boxes)`: the snapshot re-checked after the prepare, re-synced and prepared again once when the bound or the pin fails."""
    try:
        _checked(ctx)
        return True, boxes
    except worktree_proof.ProofRefusedError:
        pass
    outcome, boxes = _freeze(ctx, None, live_names)
    if outcome.rc == 0:
        rc = ctx.runners.prepare(ctx.tree)
        if rc != 0:
            outcome = Outcome(rc, "the prepare after the resync is red")
    if outcome.rc == 0:
        try:
            _checked(ctx)
        except worktree_proof.ProofRefusedError as exc:
            outcome = Outcome(1, "still stale after the resync: %s" % exc)
    return step("resync", outcome), boxes


def run_cycle(
    root,
    *,
    me,
    at=None,
    targets=None,
    task=None,
    runners=None,
    emit=None,
    live=None,
    pr_head=None,
):
    """Run one cycle and return its exit code; `emit` takes each stdout line. `live` runs the lanes (default `run_parallel`; it takes the `Lane` list and returns each lane's `[(name, Outcome)]` in order). Raises CycleRefusedError or ProofRefusedError before any step."""
    runners = runners or Runners()
    emit = emit or _step_file_emit(pathlib.Path(worktree_proof.main_of(root)))
    live = live or run_parallel
    known = known_targets()
    targets = list(targets) if targets else known
    unknown = [t for t in targets if t not in known]
    if unknown:
        message = "unknown target(s) %s; known: %s" % (", ".join(unknown), ", ".join(known))
        raise CycleRefusedError(message)
    ctx = Context(pathlib.Path(worktree_proof.main_of(root)), me, runners, pr_head=pr_head)
    with runners.lock("proof cycle"):
        return _run_locked(ctx, at, targets, task, emit, live)


STOP_GRACE_SECONDS = 5.0


def _cmdline(pid):
    try:
        raw = pathlib.Path("/proc/%d/cmdline" % pid).read_bytes()
    except OSError:
        return "?"
    return " ".join(raw.decode("utf-8", "replace").split("\0")).strip() or "?"


def _pgid(pid):
    try:
        return os.getpgid(pid)
    except OSError:
        return None


def _signal(pid, group, sig):
    try:
        if group is None:
            os.kill(pid, sig)
        else:
            os.killpg(group, sig)
    except ProcessLookupError:
        return
    except OSError as exc:
        log.error("proof cycle cleanup: signal %d to %d: %s" % (sig, pid, exc))


def _rows_in(tree, runners):
    return dict(worktree_proof.runs_in(tree, runners.procs))


def _group_members(group):
    """Every pid whose process group is `group`, read from /proc whatever its cwd."""
    members = set()
    for entry in pathlib.Path("/proc").iterdir():
        if not entry.name.isdigit():
            continue
        try:
            stat = (entry / "stat").read_text()
        except OSError:
            continue
        fields = stat[stat.rindex(")") + 2 :].split()
        if len(fields) > 2 and int(fields[2]) == group:
            members.add(int(entry.name))
    return members


def _own_group(pid, new):
    """The group to signal for `pid`, or None to signal the pid alone: a group is signalled only when every member of it is new, so a pre-existing process or one outside the tree never receives the signal."""
    group = _pgid(pid)
    if group is None or group == os.getpgrp():
        return None
    return group if _group_members(group) <= set(new) else None


def _foreign(pid):
    """Whether another agent's shell started `pid`: its environment names an agent session (`AGENT_ENV`) and lacks the mark `_env` gives every child of a cycle. A process that carries neither, or whose environment cannot be read, is not foreign, so a stray of the cycle is still stopped."""
    try:
        raw = pathlib.Path("/proc/%d/environ" % pid).read_bytes()
    except OSError:
        return False
    names = {item.partition(b"=")[0].decode("utf-8", "replace") for item in raw.split(b"\0")}
    return AGENT_ENV in names and vm_check.PROOF_CYCLE_ENV not in names


def stop_started(tree, before, runners, emit):
    """Stop every process now living in `tree` that was not in `before` (a set of pids) and that no other agent started (`_foreign`; on 2026-12-23 the end of a cycle stopped the browsers of a bench runner, whose spec then read as failed): its process group when every member of the group is new, else the process alone. One `stopped: <pid> <cmd>` line each; SIGKILL after STOP_GRACE_SECONDS. A process in `before` is never signalled. Returns the `(pid, cmd)` pairs still alive afterwards, each also emitted as a `not stopped:` line."""
    new = []
    for pid in _rows_in(tree, runners):
        if pid in before:
            continue
        if _foreign(pid):
            emit("left alone, another agent started it: %d %s" % (pid, _cmdline(pid)))
        else:
            new.append(pid)
    if not new:
        return []
    targets = []
    for pid in new:
        targets.append((pid, _own_group(pid, new)))
        emit("stopped: %d %s" % (pid, _cmdline(pid)))
    for pid, group in targets:
        _signal(pid, group, signal.SIGTERM)
    deadline = time.monotonic() + STOP_GRACE_SECONDS
    while time.monotonic() < deadline:
        if not [p for p in _rows_in(tree, runners) if p in new]:
            return []
        time.sleep(0.1)
    alive = {p for p in _rows_in(tree, runners) if p in new}
    for pid, group in targets:
        if pid in alive:
            _signal(pid, group, signal.SIGKILL)
    time.sleep(min(1.0, STOP_GRACE_SECONDS))
    left = [(p, _cmdline(p)) for p in _rows_in(tree, runners) if p in new]
    for pid, cmd in left:
        emit("not stopped: %d %s" % (pid, cmd))
    return left


CLEANUP_ERRORS = (
    OSError,
    ValueError,
    RuntimeError,
    LookupError,
    TypeError,
    AttributeError,
    subprocess.SubprocessError,
)


def _stop_after_failure(ctx, before, emit):
    """Stop the cycle's processes while an exception is already on its way out: a failure here is logged and never replaces the original one. The ordinary failure classes of a cleanup (`CLEANUP_ERRORS`: OS, value, runtime, lookup, type, attribute and subprocess errors) are caught; a `KeyboardInterrupt` or `SystemExit` during the cleanup still propagates, since the operator or the runtime asked for it."""
    try:
        stop_started(ctx.tree, before, ctx.runners, emit)
    except CLEANUP_ERRORS as exc:
        log.error(
            "proof cycle cleanup failed while another error was raised: %s: %s"
            % (type(exc).__name__, exc)
        )


# The signals whose default action ends the cycle with no `finally` run: the harness's stop of a background task, a closed terminal. SIGINT already arrives as KeyboardInterrupt.
CYCLE_SIGNALS = (signal.SIGTERM, signal.SIGHUP)


class CycleSignalledError(BaseException):
    """A `CYCLE_SIGNALS` signal ended the cycle after its handler stopped what the cycle started; `code` is the conventional 128 + signal number."""

    def __init__(self, signum):
        super().__init__("signal %d" % signum)
        self.code = 128 + signum


@contextlib.contextmanager
def _stop_on_signal(ctx, before, emit):
    """While the lanes run, SIGTERM and SIGHUP stop every process the cycle started in the proof tree (`_stop_after_failure`), then end the cycle with `CycleSignalledError`. The default action of both ends Python with no `finally`, which left `./run.sh account dev`, started detached by vm:check's A0, running in the proof tree for a day (worklist #3439da4f). The handler stops the processes itself before raising, because the lane pool waits for its lanes on the way out and a lane may be blocked on the very vm:check the stop ends. Signal handlers are the main thread's alone; a cycle started from another thread is refused here rather than run untrapped."""
    if threading.current_thread() is not threading.main_thread():
        message = "a proof cycle runs on the main thread only: SIGTERM and SIGHUP must stop what it starts"
        raise CycleRefusedError(message)

    def handler(signum, _frame):
        emit("signal %d: stopping what the cycle started in %s" % (signum, ctx.tree))
        _stop_after_failure(ctx, before, emit)
        raise CycleSignalledError(signum)

    previous = {sig: signal.signal(sig, handler) for sig in CYCLE_SIGNALS}
    try:
        yield
    finally:
        for sig, old in previous.items():
            signal.signal(sig, old)


def _run_locked(ctx, at, targets, task, emit, live):
    live_names = [t for t in targets if t != VM]
    if at == GREEN:
        at = green_sha(ctx.main)
    outcome, boxes = _freeze(ctx, at, live_names)
    if outcome.rc != 0:
        # No process of the cycle exists yet: the tree is unknown until the freeze returns, and the lanes start only after it.
        return _lines_after_freeze(ctx, outcome, boxes, targets, task, emit, live, live_names)
    before = set(_rows_in(ctx.tree, ctx.runners))
    try:
        with _stop_on_signal(ctx, before, emit):
            rc = _lines_after_freeze(ctx, outcome, boxes, targets, task, emit, live, live_names)
    except CycleSignalledError:
        # The handler already stopped the cycle's processes.
        raise
    except BaseException:
        _stop_after_failure(ctx, before, emit)
        raise
    survivors = stop_started(ctx.tree, before, ctx.runners, emit)
    return 1 if survivors and rc == 0 else rc


def _lines_after_freeze(ctx, outcome, boxes, targets, task, emit, live, live_names):
    runners = ctx.runners

    def step(name, outcome):
        tail = (" " + outcome.detail) if outcome.detail else ""
        emit("step %s rc=%d%s" % (name, outcome.rc, tail))
        for line in outcome.lines:
            emit(line)
        return outcome.rc == 0

    if not step("freeze", outcome):
        return 1
    if not boxes and (ctx.dropped or ctx.reticked):
        emit(
            "nothing to prove: every open live box of the snapshot is already ticked on the live tip, proven on the ledger, or waits on an unfinished step"
        )
        if ctx.reticked:
            _emit_ticks(ctx, ctx.reticked, task, emit)
        return 0
    before = {row.get("id") for row in runners.rows(ctx.main)}

    outcome, boxes, missing = _preflight(ctx, boxes, VM in targets)
    step("preflight", outcome)
    if not step("prepare", Outcome(runners.prepare(ctx.tree), "shared, CLI and renet builds")):
        return 1
    fresh, boxes_now = _fresh_or_resync(ctx, live_names, boxes, step)
    if not fresh:
        return 1
    if boxes_now is not boxes:
        # Re-synced: the held boxes stay held at the new snapshot, and the ladders are judged there.
        _, boxes, missing = _preflight(ctx, boxes_now, VM in targets)
    worst = 0
    for lane in live(lanes_of(targets, boxes, ctx, missing)):
        for name, result in lane:
            step(name, result)
            worst = worst or result.rc

    ran = {(b.plan, b.sig, b.target) for b in boxes}
    verified = [
        row
        for row in runners.rows(ctx.main)
        if row.get("id") not in before
        and row.get("status") == "VERIFIED"
        and (row.get("plan"), row.get("box"), row.get("target")) in ran
    ]
    _emit_ticks(ctx, ctx.reticked + verified, task, emit)
    return 1 if worst else 0


def _emit_ticks(ctx, verified, task, emit):
    """One ready `--plan-tick` line per VERIFIED row (the skipped boxes' rows first), a `waits:` line instead for a row whose box waits on an unfinished prerequisite, then the one commit line."""
    held = ctx.runners.deps_open(ctx.main, verified)
    ready = []
    for row in verified:
        why = held.get((str(row.get("plan")), str(row.get("box"))))
        if why is None:
            ready.append(row)
            continue
        emit(
            "waits: %s#%s is VERIFIED (live-proof %s) and is not ticked before its unfinished prerequisite, which is the next work: %s"
            % (row.get("plan"), row.get("box"), row.get("id"), prerequisite_text(why))
        )
    lines, plans = tick_lines(ready, ctx.me, ctx.sha)
    for line in lines:
        emit(line)
    if lines:
        emit(commit_line(len(lines), plans, ctx.sha, task))
    else:
        emit(
            "every VERIFIED row waits on a prerequisite: nothing to tick"
            if verified
            else "no VERIFIED row: nothing to tick"
        )


# --------------------------------------------------------------------------- the verb


def parse(args):
    opts: dict[str, Any] = {
        "me": None,
        "at": None,
        "targets": None,
        "task": None,
        "pr_head": None,
        "protected_stop_asked": None,
    }
    rest = list(args)
    while rest:
        arg = rest.pop(0)
        key = arg[2:].replace("-", "_") if arg.startswith("--") else None
        if key in opts and rest and opts[key] is None:
            value = rest.pop(0)
            opts[key] = [t for t in value.split(",") if t] if key == "targets" else value
        else:
            message = "Unknown or incomplete option: %s" % arg
            raise CycleRefusedError(message)
    if not opts["me"] or not PREFIX_RE.match(opts["me"]):
        message = "--me <session prefix> is needed (hex, 4 to 16 characters)"
        raise CycleRefusedError(message)
    if opts["protected_stop_asked"] is not None:
        why = enterprise_proof.asked_shape_refusal(opts["protected_stop_asked"])
        if why:
            raise CycleRefusedError("--protected-stop-asked: %s" % why)
    return opts


def cmd_cycle(args, runners=None):
    try:
        opts = parse(args)
    except CycleRefusedError as exc:
        log.error(str(exc))
        return 2
    asked = opts.pop("protected_stop_asked")
    env_name = enterprise_proof.PROTECTED_STOP_ASKED_ENV
    before = os.environ.get(env_name)
    if asked:
        os.environ[env_name] = asked
    else:
        # Only the flag carries an answer: one exported in the operator's shell never reaches the cycle's signer steps.
        os.environ.pop(env_name, None)
    try:
        return run_cycle(paths.repo_root(), runners=runners, **opts)
    except (CycleRefusedError, worktree_proof.ProofRefusedError) as exc:
        log.error("refused: %s" % exc)
        return 1
    except CycleSignalledError as exc:
        log.error("proof cycle ended by %s" % exc)
        return exc.code
    finally:
        # The answer reaches the cycle's children only for this run.
        if before is None:
            os.environ.pop(env_name, None)
        else:
            os.environ[env_name] = before
