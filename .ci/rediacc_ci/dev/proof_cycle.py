"""`./run.sh worktree proof cycle`: one batch of proofs from one snapshot of the development tip (agent/plans/PLAN-proof-tree.md D7, box PT11, rulings R4 and R5).

    ./run.sh worktree proof cycle --me <prefix> [--at <sha>] [--targets vm,bench,hostinger] [--task <PR-TASK id>]

THE STEPS, one `step <name> rc=<n> [detail]` stdout line each, in this order:

  1. `freeze`: `worktree_proof.make_proof` makes or moves the proof tree to `--at` (default the development tip, re-read now: a cycle never reuses the previous cycle's snapshot), then the open live boxes of the snapshot's plans are collected (an `Accept: live-proof <target> <check> [args]` sub-line naming a target of `--targets`, the plan live, not finished, not a stub, declaring that target in `Live-Proof:`, the box not post-merge).
  2. `vm`: one pinned `vm_check --commit <snapshot> --changed` in the proof tree, when `vm` is a target.
  3. `bench`: `deploy_bench` (for a `bench-cache` check) and `deploy_proxy --target bench` (for a `bench-proxy-cache` check) from the proof tree, when a collected bench box needs one.
  4. `live:<target>`, one line per live target of `--targets`, in that order: the target's boxes recorded one by one with `live_proof record --write --ledger-root <main checkout>` from the proof tree. The targets run in PARALLEL and a red target does not stop another; a red box does not stop its target's other boxes.

A red `freeze`, `vm` or `bench` stops the cycle there: no later step runs and no later line is printed. Before the live targets start, the snapshot's bound is re-checked (`worktree_proof.assert_fresh`); a snapshot past it is re-synced first (`step resync rc=<n>`) when neither the vm nor the bench step consumed it, else every live target is red. Each target re-checks the bound again as it starts.

THEN the VERIFIED rows the live step appended to the main checkout's ledger yield one ready `worklist.py --plan-tick` line each, and the one combined commit line for the tick batch (the ledger, `.ci/config/plan-boxes.json` and every ticked plan). The cycle NEVER COMMITS: the lead runs the tick lines and the commit line.

REFUSED before any step: a run from a lease (`worktree_proof.main_of`), an unknown target, a missing `--me`. Refused at `freeze`: a tree that is the main checkout's own tree, or no proof tree: every proof runs from the frozen snapshot, never from the checkout writers keep landing in.

Exit 0 when every step is green, else 1; 2 for a usage error.
"""

from __future__ import annotations

import concurrent.futures
import dataclasses
import datetime
import importlib
import json
import os
import pathlib
import re
import shlex
import subprocess
import sys
from typing import TYPE_CHECKING, Any

from rediacc_ci import log, paths
from rediacc_ci.dev import worktree_proof
from rediacc_ci.proof import live_tier as LT
from rediacc_ci.proof import surfaces as S

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

VM = "vm"
BENCH = "bench"
# The deploy a bench check's record comes from (`Check.deploy` of the live registry), and the module that writes it.
BENCH_DEPLOYS = {"bench-cache": "deploy_bench", "bench-proxy-cache": "deploy_proxy"}
PLANS_GLOB = "agent/plans/PLAN-*.md"
LOG_REL = pathlib.PurePath(".ci", "cache", "proof-cycle")
TICKED_FILES = ("agent/ledgers/live-proof.jsonl", ".ci/config/plan-boxes.json")
WORKLIST = "python3 .claude/hooks/stop/worklist.py"
PREFIX_RE = re.compile(r"^[0-9a-f]{4,16}$")

CYCLE_HELP = """\
Usage: ./run.sh worktree proof cycle --me <prefix> [--at <sha>] [--targets vm,bench,hostinger] [--task <id>]

One batch of proofs from one snapshot (agent/plans/PLAN-proof-tree.md D7), one
`step <name> rc=<n>` line per step:
  freeze         sync the proof tree to --at (default the development tip) and
                 collect the open live boxes of the snapshot's plans
  vm             one pinned vm:check --commit <snapshot> --changed (target vm)
  bench          deploy_bench / deploy_proxy --target bench when a bench box needs it
  live:<target>  each live target's boxes recorded with --ledger-root <main checkout>,
                 the targets in parallel; a red target does not stop the others
A red freeze, vm or bench stops the cycle. Then one ready `worklist.py --plan-tick`
line per VERIFIED row and the one combined commit line. Nothing is committed.

--targets  the targets the cycle proves (default every one: vm and each live target)
--task     the PR-TASK id the printed commit line carries
Refused: a run from a lease, and a freeze that answers the main checkout's own tree.
"""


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


@dataclasses.dataclass
class Outcome:
    rc: int
    detail: str = ""


def live_targets():
    """The live-proof recorder's targets (`tiers.live.targets` of the proof map), in map order."""
    return list(S.MAP.live.get("targets") or {})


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
        declared = header.live_proof.targets if header.live_proof is not None else ()
        lines = text.splitlines()
        for box in deps.plan_boxes(text):
            if box.done:
                continue
            accept = LT.accept_of(text, box.line)
            if accept is None or accept.target not in targets or accept.target not in declared:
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
            found.append(LiveBox(rel, box.sig, accept.target, accept.check, machine, deploy))
    return found


def _env(tree):
    env = dict(os.environ)
    env["PYTHONPATH"] = str(pathlib.Path(tree) / ".ci")
    env[paths.ROOT_ENV] = str(tree)
    return env


def _module(tree, module, *args, log_path=None):
    """Run `python3 -m <module> <args>` from the proof tree with its own `.ci` on the path. The child's stdout goes to stderr (stdout carries only the cycle's lines), or both streams to `log_path`."""
    argv = [sys.executable, "-m", module, *args]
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


def run_vm(tree, sha):
    return _module(tree, "rediacc_ci.drills.vm_check", "--commit", sha, "--changed")


def run_deploy(tree, kind):
    if kind == "deploy_bench":
        return _module(tree, "rediacc_ci.ops.deploy_bench")
    return _module(tree, "rediacc_ci.deploy.deploy_proxy", "--target", "bench")


def run_record(tree, main, box, me):
    args = ["record", "--plan", box.plan, "--box", box.sig, "--target", box.target]
    args += ["--check", box.check]
    if box.machine:
        args += ["--machine", box.machine]
    args += ["--by", me, "--write", "--ledger-root", str(main)]
    stamp = datetime.datetime.now(datetime.UTC).strftime("%Y%m%dT%H%M%SZ")
    log_path = pathlib.Path(main) / LOG_REL / ("%s-%s-%s.log" % (stamp, box.target, box.sig))
    return _module(tree, "rediacc_ci.ops.live_proof", *args, log_path=log_path)


def ledger_rows(main):
    try:
        text = LT.ledger_path(pathlib.Path(main)).read_text(encoding="utf-8")
    except OSError:
        return []
    rows = []
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            rows.append(row)
    return rows


def default_freeze(main, at):
    return worktree_proof.make_proof(
        main, at, seed=worktree_proof._default_seed, procs=worktree_proof.live_processes
    )


@dataclasses.dataclass
class Runners:
    """Every outside effect of a cycle, injectable: the tests fake each one."""

    freeze: Callable[[Any, Any], str] = default_freeze
    is_proof: Callable[[Any], bool] = worktree_proof.is_proof_tree
    fresh: Callable[[Any], Any] = worktree_proof.assert_fresh
    collect: Callable[[Any, Sequence[str]], list[LiveBox]] = collect_boxes
    vm: Callable[[Any, str], int] = run_vm
    deploy: Callable[[Any, str], int] = run_deploy
    record: Callable[[Any, Any, LiveBox, str], int] = run_record
    rows: Callable[[Any], list[dict]] = ledger_rows
    snapshot: Callable[[Any], dict | None] = worktree_proof.read_snapshot


@dataclasses.dataclass
class Context:
    main: pathlib.Path
    me: str
    runners: Runners
    tree: str = ""
    sha: str = ""


# --------------------------------------------------------------------------- the live step


def run_target(target, boxes, ctx):
    """Every box of one target, in order; a red box does not stop the next. The bound is re-checked first."""
    try:
        ctx.runners.fresh(ctx.tree)
    except worktree_proof.ProofRefusedError as exc:
        return Outcome(1, "snapshot refused: %s" % exc)
    mine = [b for b in boxes if b.target == target]
    red = [b.sig for b in mine if ctx.runners.record(ctx.tree, ctx.main, b, ctx.me) != 0]
    detail = "%d box(es), %d red" % (len(mine), len(red))
    if red:
        detail += ": %s" % " ".join(red)
    return Outcome(1 if red else 0, detail)


def run_live_parallel(targets, boxes, ctx):
    """Each target in its own worker, so a slow or red target neither waits for nor stops another. Results in `targets` order."""
    if not targets:
        return []
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(targets)) as pool:
        futures = [pool.submit(run_target, t, boxes, ctx) for t in targets]
        return [f.result() for f in futures]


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


def _freeze(ctx, at, live_names):
    """`(Outcome, boxes)` of the freeze: the proof tree synced to `at` and the live boxes of its snapshot collected."""
    runners, main = ctx.runners, ctx.main
    try:
        tree = runners.freeze(main, at)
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
    except (OSError, ValueError, ImportError) as exc:
        return Outcome(1, "the live boxes cannot be collected: %s" % exc), []
    detail = "snapshot %s behind %s, %d live box(es)" % (
        ctx.sha[:12],
        snap.get("behind"),
        len(boxes),
    )
    return Outcome(0, detail), boxes


def run_cycle(root, *, me, at=None, targets=None, task=None, runners=None, emit=None, live=None):
    """Run one cycle and return its exit code; `emit` takes each stdout line. `live` runs the live targets (default `run_live_parallel`). Raises CycleRefusedError or ProofRefusedError before any step."""
    runners = runners or Runners()
    emit = emit or _print
    live = live or run_live_parallel
    known = known_targets()
    targets = list(targets) if targets else known
    unknown = [t for t in targets if t not in known]
    if unknown:
        message = "unknown target(s) %s; known: %s" % (", ".join(unknown), ", ".join(known))
        raise CycleRefusedError(message)
    ctx = Context(pathlib.Path(worktree_proof.main_of(root)), me, runners)
    live_names = [t for t in targets if t != VM]

    def step(name, outcome):
        tail = (" " + outcome.detail) if outcome.detail else ""
        emit("step %s rc=%d%s" % (name, outcome.rc, tail))
        return outcome.rc == 0

    outcome, boxes = _freeze(ctx, at, live_names)
    if not step("freeze", outcome):
        return 1
    before = {row.get("id") for row in runners.rows(ctx.main)}

    consumed = VM in targets
    if consumed:
        rc = runners.vm(ctx.tree, ctx.sha)
        if not step(VM, Outcome(rc, "vm:check --commit %s --changed" % ctx.sha[:12])):
            return 1
    else:
        step(VM, Outcome(0, "skipped: vm not in --targets"))

    needed = {BENCH_DEPLOYS.get(b.deploy) for b in boxes if b.target == BENCH}
    kinds = sorted(k for k in needed if k)
    rc = 0
    for kind in kinds:
        consumed = True
        rc = runners.deploy(ctx.tree, kind)
        if rc != 0:
            break
    detail = (
        "%s from %s" % (", ".join(kinds), ctx.sha[:12]) if kinds else "no bench box needs a deploy"
    )
    if not step(BENCH, Outcome(rc, detail)):
        return 1

    try:
        runners.fresh(ctx.tree)
    except worktree_proof.ProofRefusedError as exc:
        if consumed:
            why = "snapshot past the bound after the vm/bench steps consumed it: %s" % exc
            for target in live_names:
                step("live:%s" % target, Outcome(1, why))
            return 1
        outcome, boxes = _freeze(ctx, None, live_names)
        if not step("resync", outcome):
            return 1
    worst = 0
    for target, result in zip(live_names, live(live_names, boxes, ctx), strict=True):
        step("live:%s" % target, result)
        worst = worst or result.rc

    ran = {(b.plan, b.sig, b.target) for b in boxes}
    verified = [
        row
        for row in runners.rows(ctx.main)
        if row.get("id") not in before
        and row.get("status") == "VERIFIED"
        and (row.get("plan"), row.get("box"), row.get("target")) in ran
    ]
    lines, plans = tick_lines(verified, me, ctx.sha)
    for line in lines:
        emit(line)
    emit(
        commit_line(len(lines), plans, ctx.sha, task)
        if lines
        else "no VERIFIED row: nothing to tick"
    )
    return 1 if worst else 0


# --------------------------------------------------------------------------- the verb


def parse(args):
    opts = {"me": None, "at": None, "targets": None, "task": None}
    rest = list(args)
    while rest:
        arg = rest.pop(0)
        key = arg[2:] if arg.startswith("--") else None
        if key in opts and rest and opts[key] is None:
            value = rest.pop(0)
            opts[key] = [t for t in value.split(",") if t] if key == "targets" else value
        else:
            message = "Unknown or incomplete option: %s" % arg
            raise CycleRefusedError(message)
    if not opts["me"] or not PREFIX_RE.match(opts["me"]):
        message = "--me <session prefix> is needed (hex, 4 to 16 characters)"
        raise CycleRefusedError(message)
    return opts


def cmd_cycle(args, runners=None):
    try:
        opts = parse(args)
    except CycleRefusedError as exc:
        log.error(str(exc))
        return 2
    try:
        return run_cycle(paths.repo_root(), runners=runners, **opts)
    except (CycleRefusedError, worktree_proof.ProofRefusedError) as exc:
        log.error("refused: %s" % exc)
        return 1
