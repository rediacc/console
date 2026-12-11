"""Blame confirmation of a batch landing: a new red blamed on two or more leases is run again once per blamed lease, alone (operator ruling ASKED:2026-12-09T14:23Z, worklist item #04927d5f).

WHY. A batch blames a new red on every lease whose paths select the gate (`land_delta.attribute`), and never tests the blame. Over the landing logs of 2026-12-09, 27 of 53 new reds were blamed on two or more leases (9 on five or more), so a lease whose change could not have turned the gate red kept its ticks and gc withheld and held the area open beside the one that did.

WHAT. `confirm` is called once by `worktree_land_run._land_batch_locked`, right after `land_delta.settle`. For each new red gate blamed on two or more leases it runs that gate once per blamed lease, each in a private copy pinned at the pre-pick base (`prepare_copy`, `scripts/ci-runner/quick-clone.ts` `prepareClone`) holding that lease's landed picks alone (`apply_picks`: each submodule's picks and its gitlink, then the console's picks). The runs go in parallel (`PARALLEL_ENV`, default 2) inside ONE memory-capped scope (`lease_weight.py --heavy`), so together they stay within the heavy cap, and with the land lock released, as every gate run of a batch. Then `judge`:

- some solo run is red: those leases keep the blame, and each lease whose solo run is green is cleared of that gate;
- every solo run is green: the red is a combination of the blamed leases, which all keep the blame, and the brief says so;
- otherwise (no solo red, at least one solo run without a verdict: killed, timed out, or picks that do not apply alone on the base) nothing is cleared, since the unjudged lease may hold the red alone or only in combination.

A cleared lease no longer counts for that gate: `confirm` returns the outcome `land_delta.settle` reaches with an `own` that leaves the cleared gates out of that lease's selection, so its ticks and gc proceed when nothing else holds it, and the repair brief (`land_delta.group_areas`, which the batch calls with the returned `own`) names only the leases that kept the blame. Each confirmation is recorded in `<git-common-dir>/rediacc-land-confirm.json` (`LEDGER`), which the Stop hook's repair-writer order reads into its brief (`brief_lines`).

LIMITS. A solo copy runs no generate and no shard placement, so a gate red only on stale generated outputs reads red alone too and keeps its blame (never a wrong clearing). The lease is matched by the identity of its `paths` tuple, the one object `settle` and `group_areas` pass to `own` for that lease; a selection asked for any other path list (a per-file read) is the runner's own.
"""

from __future__ import annotations

import concurrent.futures
import hashlib
import importlib
import json
import os
import pathlib
import shlex
import subprocess
import sys
import tempfile
import time
from types import MappingProxyType
from typing import TYPE_CHECKING, Any, NamedTuple

from rediacc_ci.dev import git_bounded, land_delta

if TYPE_CHECKING:
    from collections.abc import Mapping

GREEN = "green"
RED = "red"
UNJUDGED = "unjudged"
PARALLEL_ENV = "REDIACC_LAND_CONFIRM_PARALLEL"
TIMEOUT_ENV = "REDIACC_LAND_CONFIRM_TIMEOUT"
COPY_DIR_ENV = "REDIACC_LAND_CONFIRM_DIR"
DEFAULT_PARALLEL = 2
DEFAULT_TIMEOUT = 1800.0
# The whole set of solo runs, as one process inside one capped scope, gets this much over one run's bound for the copies' setup.
SETUP_ALLOWANCE = 900.0
LEDGER = "rediacc-land-confirm.json"
TAIL = 300
# A throwaway commit in a private copy: no hook of the repository judges it, and the identity is the copy's own.
COPY_GIT = (
    "-c",
    "core.hooksPath=/dev/null",
    "-c",
    "user.name=land-confirm",
    "-c",
    "user.email=land-confirm@localhost",
)
_EMPTY: Mapping = MappingProxyType({})


class Job(NamedTuple):
    """One solo run: `gate` over the base plus the landed `picks` of `lease` alone, `(repository, landed sha)` in landing order, the repository "." for the console or a submodule's path."""

    gate: str
    lease: str
    picks: tuple = ()


class Solo(NamedTuple):
    """The verdict of one solo run: GREEN, RED or UNJUDGED, and why when UNJUDGED."""

    status: str
    why: str = ""


class Verdict(NamedTuple):
    """What the solo runs settled. `cleared` is `{lease: gates}` each of which that lease no longer answers for; `kept` `{gate: leases}` whose solo run was red; `combination` `{gate: leases}` whose solo runs were all green; `unjudged` `{gate: {lease: why}}` of the solo runs that reached no verdict."""

    cleared: Mapping = _EMPTY
    kept: Mapping = _EMPTY
    combination: Mapping = _EMPTY
    unjudged: Mapping = _EMPTY


def _env_number(name, default, kind):
    text = os.environ.get(name, "").strip()
    if not text:
        return default
    try:
        value = kind(text)
    except ValueError:
        raise ValueError("%s=%r is not a number" % (name, text)) from None
    if value <= 0:
        raise ValueError("%s=%r must be above 0" % (name, text))
    return value


def contested(new_red, leases, selects, own=None) -> dict:
    """`{gate: lease ids}` of the new reds `land_delta.attribute` blames on two or more leases, in batch order."""
    by_gate, _loose = land_delta.attribute(new_red, leases, selects, own)
    return {gate: ids for gate, ids in by_gate.items() if len(ids) > 1}


def judge(blamed, solos) -> Verdict:
    """Read the solo runs (`{(gate, lease): Solo}`) of every contested gate (`{gate: lease ids}`) as the module docstring says. A pair with no solo run counts as UNJUDGED."""
    cleared: dict = {}
    kept, combination, unjudged = {}, {}, {}
    for gate, ids in blamed.items():
        read = {lease: solos.get((gate, lease), Solo(UNJUDGED, "no solo run")) for lease in ids}
        reds = tuple(lease for lease in ids if read[lease].status == RED)
        greens = tuple(lease for lease in ids if read[lease].status == GREEN)
        blind = {lease: read[lease].why for lease in ids if read[lease].status == UNJUDGED}
        if blind:
            unjudged[gate] = blind
        if reds:
            kept[gate] = reds
            for lease in greens:
                cleared.setdefault(lease, []).append(gate)
        elif not blind:
            combination[gate] = tuple(ids)
    return Verdict({k: tuple(v) for k, v in cleared.items()}, kept, combination, unjudged)


def own_without(own, leases, cleared):
    """`own` with each cleared gate left out of the selection of the lease it was cleared for. The lease is matched by the identity of its `paths` tuple (module docstring, LIMITS)."""
    drop = [(lease.paths, frozenset(cleared[lease.id])) for lease in leases if lease.id in cleared]

    def chosen(paths):
        found = tuple(own(paths) or ())
        for mine, gates in drop:
            if paths is mine:
                return tuple(g for g in found if g not in gates)
        return found

    return chosen


def lines(verdict: Verdict, blamed) -> list:
    """One line per contested gate saying what its solo runs settled."""
    out = []
    for gate, ids in blamed.items():
        if gate in verdict.kept:
            gone = [lease for lease in ids if gate in verdict.cleared.get(lease, ())]
            out.append(
                "confirm: %s was blamed on %s; red alone: %s%s"
                % (
                    gate,
                    ", ".join(ids),
                    ", ".join(verdict.kept[gate]),
                    "; green alone and cleared: %s" % ", ".join(gone) if gone else "",
                )
            )
        elif gate in verdict.combination:
            out.append(
                "confirm: %s was blamed on %s; each reads green alone, so the red is the combination of them and every one keeps the blame"
                % (gate, ", ".join(ids))
            )
        else:
            out.append(
                "confirm: %s was blamed on %s; no solo run read red, and %s reached no verdict, so nothing is cleared"
                % (
                    gate,
                    ", ".join(ids),
                    "; ".join(
                        "%s (%s)" % (lease, why)
                        for lease, why in verdict.unjudged.get(gate, {}).items()
                    ),
                )
            )
    return out


# ---------------------------------------------------------------- the solo runs


def solo_picks(entry) -> tuple:
    """`(repository, landed sha)` of one landed batch entry (`worktree_land_run._Landed`): each submodule's landed picks under its path, then the console's, in landing order. A pick skipped as empty landed nothing and is left out."""
    plan, landed = entry.item.plan, dict(entry.ctx.landed)
    skipped = set(getattr(entry.ctx, "skipped", ()) or ())
    picks = []
    for key, _sub, shas in plan.subs:
        picks += [(key.rstrip("/"), landed[s]) for s in shas if s in landed and s not in skipped]
    picks += [(".", landed[s]) for s in plan.console if s in landed and s not in skipped]
    return tuple(picks)


def _git(cwd, *args, timeout=600):
    return git_bounded.run(
        ["git", *args], cwd=str(cwd), capture_output=True, text=True, timeout=timeout
    )


def _fail(done) -> str:
    return "`git %s` exited %d: %s" % (
        " ".join(done.args[1:]),
        done.returncode,
        (done.stderr or done.stdout).strip()[-TAIL:],
    )


def apply_picks(live, copy, picks) -> str:
    """Apply `picks` on top of the copy's HEAD as ONE commit: each submodule's landed picks fetched from the live submodule and applied with `cherry-pick --no-commit`, then committed and staged as the gitlink, then the console's picks the same way. "" on success, else why the picks do not apply alone."""
    subs = list(dict.fromkeys(repo for repo, _sha in picks if repo != "."))
    for repo in subs:
        here = pathlib.Path(copy) / repo
        for _repo, sha in [p for p in picks if p[0] == repo]:
            for args in (
                ("fetch", "-q", "--no-tags", str(pathlib.Path(live) / repo), sha),
                ("cherry-pick", "--no-commit", "--allow-empty", sha),
            ):
                done = _git(here, *args)
                if done.returncode:
                    return "in %s: %s" % (repo, _fail(done))
        done = _git(here, *COPY_GIT, "commit", "-q", "--allow-empty", "-m", "land-confirm solo")
        if done.returncode:
            return "in %s: %s" % (repo, _fail(done))
        done = _git(copy, "add", "--", repo)
        if done.returncode:
            return _fail(done)
    for _repo, sha in [p for p in picks if p[0] == "."]:
        done = _git(copy, "cherry-pick", "--no-commit", "--allow-empty", sha)
        if done.returncode:
            return _fail(done)
    done = _git(copy, *COPY_GIT, "commit", "-q", "--allow-empty", "-m", "land-confirm solo")
    return _fail(done) if done.returncode else ""


PREPARE_SCRIPT = (
    "import {prepareClone} from './scripts/ci-runner/quick-clone.ts';"
    "const env = process.env;"
    "const p = prepareClone({live: env.LAND_CONFIRM_LIVE, clone: env.LAND_CONFIRM_COPY, commit: env.LAND_CONFIRM_BASE});"
    "console.log(JSON.stringify({head: p.head}));"
)


def prepare_copy(live, copy, base) -> str:
    """Make or refresh the private copy `copy` at `base` with `prepareClone` (full history, submodules at the gitlinks, dependencies, a clean tree). "" on success, else why."""
    env = dict(
        os.environ, LAND_CONFIRM_LIVE=str(live), LAND_CONFIRM_COPY=str(copy), LAND_CONFIRM_BASE=base
    )
    done = subprocess.run(
        ["npx", "tsx", "-e", PREPARE_SCRIPT],
        cwd=str(live),
        env=env,
        capture_output=True,
        text=True,
        timeout=SETUP_ALLOWANCE,
        check=False,
    )
    if done.returncode:
        return "prepareClone at %s exited %d: %s" % (
            base[:12],
            done.returncode,
            (done.stderr or done.stdout).strip()[-TAIL:],
        )
    return ""


def copy_root(live) -> pathlib.Path:
    """Where the private copies live: `COPY_DIR_ENV`, else `${XDG_CACHE_HOME:-~/.cache}/rediacc/land-confirm/<checkout name>-<sha8 of its real path>`, outside every tree (prepareClone refuses a copy inside the checkout it judges)."""
    named = os.environ.get(COPY_DIR_ENV, "").strip()
    if named:
        return pathlib.Path(named)
    real = os.path.realpath(str(live))
    cache = os.environ.get("XDG_CACHE_HOME") or os.path.join(os.path.expanduser("~"), ".cache")
    digest = hashlib.sha256(real.encode()).hexdigest()[:8]
    return pathlib.Path(
        cache, "rediacc", "land-confirm", "%s-%s" % (pathlib.Path(real).name, digest)
    )


def run_gate(copy, only, gate, timeout) -> Solo:
    """`<only> --only <gate> --json --report-file <file>` in the copy, read through `worktree_land_run.read_report`. A killed, timed-out or unreadable run is UNJUDGED."""
    wlr = importlib.import_module("rediacc_ci.dev.worktree_land_run")
    with tempfile.TemporaryDirectory(prefix="land-confirm-") as tmp:
        report = pathlib.Path(tmp, "report.jsonl")
        command = "%s --only %s --json --report-file %s" % (
            only,
            shlex.quote(gate),
            shlex.quote(str(report)),
        )
        try:
            done = subprocess.run(
                ["bash", "-c", command],
                cwd=str(copy),
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False,
                start_new_session=True,
            )
        except subprocess.TimeoutExpired:
            return Solo(UNJUDGED, "timed out after %d s (%s)" % (timeout, TIMEOUT_ENV))
        if land_delta.killed(done.returncode):
            return Solo(UNJUDGED, "was killed (rc %d)" % done.returncode)
        try:
            verdicts, _findings, ended = wlr.read_report(report.read_text(encoding="utf-8"))
        except OSError as exc:
            return Solo(UNJUDGED, "left no report (rc %d): %s" % (done.returncode, exc))
    status = (verdicts or {}).get(gate)
    if not ended or status is None:
        return Solo(UNJUDGED, "left no verdict for the gate (rc %d)" % done.returncode)
    if status == land_delta.GREEN_STATUS:
        return Solo(GREEN)
    if status in land_delta.RED_STATUSES:
        return Solo(RED)
    return Solo(UNJUDGED, "read %s" % status)


def solo_one(live, base, job, copy, only, timeout) -> Solo:
    """One job in the private copy `copy`: prepare it at `base`, apply the lease's picks, run the gate."""
    why = prepare_copy(live, copy, base)
    if why:
        return Solo(UNJUDGED, why)
    why = apply_picks(live, copy, job.picks)
    if why:
        return Solo(UNJUDGED, "its picks do not apply alone on the base %s: %s" % (base[:12], why))
    return run_gate(copy, only, job.gate, timeout)


def run_jobs(live, base, jobs, only, parallel, timeout, one=solo_one) -> dict:
    """`{(gate, lease): Solo}` of `jobs`, `parallel` at a time, each slot in its own kept copy under `copy_root(live)`. A job that raises reads UNJUDGED naming the exception."""
    root = copy_root(live)
    slots = list(range(parallel))
    out = {}

    def work(job, slot):
        return one(live, base, job, root / ("slot-%d" % slot), only, timeout)

    with concurrent.futures.ThreadPoolExecutor(max_workers=parallel) as pool:
        pending = list(jobs)
        running: dict[Any, Any] = {}
        while pending or running:
            while pending and slots:
                job, slot = pending.pop(0), slots.pop(0)
                running[pool.submit(work, job, slot)] = (job, slot)
            done, _rest = concurrent.futures.wait(
                running, return_when=concurrent.futures.FIRST_COMPLETED
            )
            for future in done:
                job, slot = running.pop(future)
                slots.append(slot)
                try:
                    out[(job.gate, job.lease)] = future.result()
                except (OSError, subprocess.SubprocessError, ValueError, RuntimeError) as exc:
                    out[(job.gate, job.lease)] = Solo(
                        UNJUDGED, "%s: %s" % (type(exc).__name__, exc)
                    )
    return out


def run_capped(live, base, jobs, only) -> dict:
    """Every solo run in ONE `lease_weight.py --heavy` scope: this module's `--solo` entry reads the jobs from a file and writes the verdicts to another. A scope that ends without that file leaves every job UNJUDGED naming why."""
    parallel = _env_number(PARALLEL_ENV, DEFAULT_PARALLEL, int)
    timeout = _env_number(TIMEOUT_ENV, DEFAULT_TIMEOUT, float)
    rounds = -(-len(jobs) // parallel)
    with tempfile.TemporaryDirectory(prefix="land-confirm-") as tmp:
        spec, result = pathlib.Path(tmp, "jobs.json"), pathlib.Path(tmp, "verdicts.json")
        spec.write_text(
            json.dumps(
                {
                    "live": str(live),
                    "base": base,
                    "only": only,
                    "parallel": parallel,
                    "timeout": timeout,
                    "jobs": [[j.gate, j.lease, [list(p) for p in j.picks]] for j in jobs],
                }
            ),
            encoding="utf-8",
        )
        weight = pathlib.Path(live, ".ci", "rediacc_ci", "dev", "lease_weight.py")
        argv = [sys.executable, str(weight), "--heavy", str(live), sys.executable, "-m"]
        argv += ["rediacc_ci.dev.land_confirm", "--solo", str(spec), str(result)]
        env = dict(os.environ)
        env["PYTHONPATH"] = os.pathsep.join(
            filter(None, (str(pathlib.Path(live, ".ci")), env.get("PYTHONPATH")))
        )
        bound = rounds * (timeout + SETUP_ALLOWANCE)
        try:
            done = subprocess.run(
                argv,
                cwd=str(live),
                env=env,
                capture_output=True,
                text=True,
                timeout=bound,
                check=False,
            )
            why = "the capped scope exited %d: %s" % (
                done.returncode,
                (done.stderr or done.stdout).strip()[-TAIL:],
            )
        except subprocess.TimeoutExpired:
            why = "the capped scope ran past %d s and was stopped" % bound
        try:
            rows = json.loads(result.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            return {(j.gate, j.lease): Solo(UNJUDGED, "%s (%s)" % (why, exc)) for j in jobs}
    return {(gate, lease): Solo(status, text) for gate, lease, status, text in rows}


def _solo_main(spec_path, result_path) -> int:
    spec = json.loads(pathlib.Path(spec_path).read_text(encoding="utf-8"))
    jobs = [Job(g, lease, tuple(tuple(p) for p in picks)) for g, lease, picks in spec["jobs"]]
    out = run_jobs(
        spec["live"], spec["base"], jobs, spec["only"], int(spec["parallel"]), spec["timeout"]
    )
    rows = [[gate, lease, solo.status, solo.why] for (gate, lease), solo in out.items()]
    pathlib.Path(result_path).write_text(json.dumps(rows), encoding="utf-8")
    return 0


# ---------------------------------------------------------------- the ledger the Stop hook reads


def ledger_path(live) -> pathlib.Path:
    """`<git-common-dir>/rediacc-land-confirm.json` of the checkout `live`."""
    done = _git(live, "rev-parse", "--path-format=absolute", "--git-common-dir", timeout=60)
    if done.returncode:
        raise RuntimeError(_fail(done))
    return pathlib.Path(done.stdout.strip()) / LEDGER


def record(path, verdict: Verdict, blamed, base) -> None:
    """Write one row per contested gate into the ledger at `path`, over the rows already there: `{gate: {"blamed", "kept", "cleared", "combination", "unjudged", "base"}}`."""
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        rows = {}
    if not isinstance(rows, dict):
        rows = {}
    for gate, ids in blamed.items():
        rows[gate] = {
            "blamed": list(ids),
            "kept": list(verdict.kept.get(gate, ())),
            "cleared": [lease for lease in ids if gate in verdict.cleared.get(lease, ())],
            "combination": gate in verdict.combination,
            "unjudged": dict(verdict.unjudged.get(gate, {})),
            "base": base,
        }
    tmp = path.with_name(path.name + ".%d.tmp" % os.getpid())
    tmp.write_text(json.dumps(rows, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    tmp.replace(path)


def brief_lines(rows, gates, leases) -> list:
    """The lines a repair brief carries for its `gates` from the ledger `rows` (`record`): each row whose blamed leases include the brief's `leases` (a row of an older red with other owners says nothing about this one)."""
    out = []
    for gate in gates:
        row = rows.get(gate) if isinstance(rows, dict) else None
        if not isinstance(row, dict) or not set(leases) <= set(row.get("blamed") or ()):
            continue
        if row.get("combination"):
            out.append(
                "confirmed: %s is red only as the combination of %s (each green alone)"
                % (gate, ", ".join(row["blamed"]))
            )
        elif row.get("kept"):
            cleared = row.get("cleared") or []
            out.append(
                "confirmed: %s is red alone with %s%s"
                % (
                    gate,
                    ", ".join(row["kept"]),
                    "; cleared (green alone): %s" % ", ".join(cleared) if cleared else "",
                )
            )
        else:
            out.append(
                "unconfirmed: %s blamed on %s; no solo run read red"
                % (gate, ", ".join(row["blamed"]))
            )
    return out


# ---------------------------------------------------------------- the batch's one call


def _retake(lock, emit) -> str:
    wlr = importlib.import_module("rediacc_ci.dev.worktree_land_run")
    why = lock.take(wlr.LAND_TAIL_WAIT)
    if why:
        emit("step lock rc=1 %s" % why)
    return why


def tie_keys(verdict: Verdict, leases, selects) -> dict:
    """`{gate: finding keys}` that tie each lease a solo run confirmed to its gate: `red-alone:<lease>:<path>` for a lease red alone, `red-in-combination:<lease>:<path>` for each lease of a combination, one key per path of the lease that selects the gate (every path of it when no single path does). The repair brief ties a lease to its gate by a finding key naming one of its paths (`worktree_land_run.tie_area`); a path-selected lease no key names reads untied, so a confirmed lease carries its own key."""
    by_id = {lease.id: lease for lease in leases}
    out: dict = {}
    for kind, rows in (("red-alone", verdict.kept), ("red-in-combination", verdict.combination)):
        for gate, ids in rows.items():
            for lease in (by_id[i] for i in ids if i in by_id):
                paths = [p for p in lease.paths if gate in set(selects((p,)))] or lease.paths
                out.setdefault(gate, []).extend("%s:%s:%s" % (kind, lease.id, p) for p in paths)
    return out


def confirm(
    gates, lock, base, landed, delta, cycle, outcome, own, accept_red, causes, findings, runner=None
):
    """The batch's call, right after `land_delta.settle`: `(outcome, own, selects)` once the contested new reds of `cycle` are confirmed, or the given `outcome` and `own` with `gates.selects` when no new red is blamed on two or more leases (nothing runs then). With a cleared lease, `own` and `selects` both leave its cleared gates out of its selection (`own_without`), and the batch hands both on to `land_delta.group_areas`.
    `gates` is the batch's `Gates` (its `live`, `emit`, `selects` and `commands.only`), `lock` its land lock, held on entry and on return, `base` the pre-pick HEAD, `landed` its `_Landed` entries, `delta` the `land_delta.Lease` rows `settle` read, `findings` the run's `{gate: finding keys}`, to which the keys of `tie_keys` are added in place so the repair brief names the confirmed leases.
    `runner(live, base, jobs, only)` returns `{(gate, lease): Solo}` (default `run_capped`). The land lock is released while the solo runs go; when it cannot be taken back every lease reads UNJUDGED, so no tail runs without it."""
    emit, selects = gates.emit, gates.selects
    blamed = contested(cycle.new_red, delta, selects, own)
    if not blamed:
        return outcome, own, selects
    picks = {entry.item.plan.lease_id: solo_picks(entry) for entry in landed}
    jobs = [Job(gate, lease, picks.get(lease, ())) for gate, ids in blamed.items() for lease in ids]
    emit(
        "confirm: %d new red gate(s) blamed on two or more leases (%s); %d solo run(s) on the base %s"
        % (len(blamed), ", ".join(blamed), len(jobs), base[:12])
    )
    started = time.monotonic()
    lock.begin_check()
    lock.release()
    try:
        solos = (runner or run_capped)(gates.live, base, jobs, gates.commands.only)
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        emit("note: the solo runs could not be started: %s: %s" % (type(exc).__name__, exc))
        solos = {(j.gate, j.lease): Solo(UNJUDGED, "not started: %s" % exc) for j in jobs}
    finally:
        why = _retake(lock, emit)
    if why:
        emit(
            "stop: the land lock could not be taken back after the blame confirmation (%s); every lease reads UNJUDGED and its ticks, after-picks and gc are withheld"
            % why
        )
        unjudged = {lease.id: "UNJUDGED: %s" % why for lease in delta}
        return land_delta.Outcome((), {}, unjudged), own, selects
    verdict = judge(blamed, solos)
    for line in lines(verdict, blamed):
        emit(line)
    emit("confirm: %d solo run(s) in %d s" % (len(jobs), time.monotonic() - started))
    try:
        record(ledger_path(gates.live), verdict, blamed, base)
    except (OSError, RuntimeError, ValueError) as exc:
        emit("note: the confirmation ledger could not be written: %s" % exc)
    for gate, keys in tie_keys(verdict, delta, selects).items():
        findings[gate] = tuple(dict.fromkeys([*findings.get(gate, ()), *keys]))
    if not verdict.cleared:
        return outcome, own, selects
    # Both selections drop the cleared gates: `attribute` falls back to the full `selects` when no lease's own paths select a gate (a red reached only through a global input), so a lease cleared of such a gate kept its blame through the fallback and its ticks, after-picks and gc stayed withheld (hole 1 of worklist #5fdb441a part 4).
    mine = own_without(own or selects, delta, verdict.cleared)
    full = own_without(selects, delta, verdict.cleared)
    return land_delta.settle(delta, cycle, full, accept_red, causes, own=mine), mine, full


def main(argv) -> int:
    if len(argv) == 3 and argv[0] == "--solo":
        return _solo_main(argv[1], argv[2])
    sys.stderr.write(
        "usage: python3 -m rediacc_ci.dev.land_confirm --solo <jobs.json> <out.json>\n"
    )
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
