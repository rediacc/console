"""When an owed proof run may start with nobody watching (operator order 2026-12-22, worklist #1b687786).

`decide` is pure: a `State` and the owed targets in, one `Decision` out. The readers beside it fill the `State` from the host. Every limit fails closed: an input that cannot be read refuses the start, so a broken reader costs a run and never starts one on a loaded or paused machine.

LEVEL. Runs start by themselves only at `effort: proof` in agent/plans/QUEUE.md (operator ruling ASKED:2026-12-22T09:54Z).

PAUSE. The marker `/r-pause` writes (`<git-common-dir>/rediacc-stop-off.json`) refuses on its own, whatever it holds and whatever the `effort:` line says. The common dir is shared, so a pause in any checkout counts in every one.

The one None that passes is the age of the last cycle, which means that no cycle has run yet.

LOAD. The performance cores are what landings, gates and proofs share; the panes and most agent work run on the efficiency cores, so the host-wide load average says little. Three readings stand for it: the average use of the performance cores since the previous tick, the CPU pressure of the heavy slice, and the free core tokens of the pool the heavy runs draw from.

Usage: PYTHONPATH=.ci python3 -m rediacc_ci.dev.proof_auto --dry-run
"""

from __future__ import annotations

import argparse
import dataclasses
import importlib
import json
import os
import pathlib
import shutil
import sys
import time

from rediacc_ci import core_lease, paths
from rediacc_ci.core import resource_lock
from rediacc_ci.dev import git_bounded, lease_weight, worktree_proof

P_BUSY_MAX = 60.0  # percent, the average since the previous tick
P_BUSY_AFTER_REFUSAL = 50.0  # after a load refusal the host must be clearly quieter, so a start does not flap on the limit
PSI_MAX = 10.0  # percent, `some avg60` of the heavy slice
MEM_MIN_GIB = 24.0  # the full VM fleet beside a landing's gates
TOKENS_MIN = 4  # what vm_check takes
FLOORS_MAX = 1  # writer checks running at once; the worst neighbour measured on 2026-12-22
DISK_MIN_GIB = 40.0
IDLE_MIN = 20.0  # minutes since the last cycle ended
SAMPLE_S = 3.0  # how long the cores are watched when no earlier tick is there to measure from
LOCKS = (worktree_proof.LOCK_RESOURCE, "fleet")
CPU_LIST = pathlib.Path("/sys/devices/cpu_core/cpus")
TICKS_REL = pathlib.PurePath(".ci", "cache", "proof-auto", "ticks.jsonl")
MARKER = "rediacc-stop-off.json"


@dataclasses.dataclass(frozen=True)
class State:
    """What the host and the checkout say now. None is "could not be read", except `idle_min`, where it is "no cycle has run yet"."""

    effort: str | None
    paused: bool | None
    holder: str | None  # who holds the proof tree or the fleet; "" when both are free
    p_busy: float | None
    psi: float | None
    mem_gib: float | None
    tokens: int | None
    floors: int | None
    disk_gib: float | None
    idle_min: float | None
    load_refused: bool  # whether the previous tick was refused for a busy host: cores, pressure, memory, tokens or writer checks


@dataclasses.dataclass(frozen=True)
class Decision:
    start: bool
    targets: tuple[str, ...]
    reason: str
    load: bool = False


def _refuse(reason, load=False):
    return Decision(False, (), reason, load)


def refusal(state: State) -> Decision | None:
    """The first reason no run may start now, or None. Permission first, then the locks, then the host."""
    if state.effort != "proof":
        return _refuse("effort is %s" % (state.effort or "unreadable"))
    if state.paused is not False:
        return _refuse("the pause marker %s" % ("stands" if state.paused else "cannot be read"))
    if state.holder != "":
        return _refuse(
            "in use: %s" % (state.holder or "the proof-tree and fleet locks are unreadable")
        )
    if state.idle_min is not None and state.idle_min < IDLE_MIN:
        return _refuse("the last run ended %.0f min ago, below %.0f" % (state.idle_min, IDLE_MIN))
    if state.disk_gib is None or state.disk_gib < DISK_MIN_GIB:
        return _refuse(
            "free disk is %s, below %.0f GiB" % (_shown(state.disk_gib, " GiB"), DISK_MIN_GIB)
        )
    return _load_refusal(state)


def _load_refusal(state):
    limit = P_BUSY_AFTER_REFUSAL if state.load_refused else P_BUSY_MAX
    checks = (
        (
            state.p_busy,
            lambda v: v < limit,
            "the performance cores are %s busy, limit %.0f%%",
            "%",
            limit,
        ),
        (
            state.psi,
            lambda v: v < PSI_MAX,
            "the heavy slice's CPU pressure is %s, limit %.0f%%",
            "%",
            PSI_MAX,
        ),
        (
            state.mem_gib,
            lambda v: v >= MEM_MIN_GIB,
            "free memory is %s, below %.0f GiB",
            " GiB",
            MEM_MIN_GIB,
        ),
        (
            state.tokens,
            lambda v: v >= TOKENS_MIN,
            "free core tokens: %s, below %.0f",
            "",
            TOKENS_MIN,
        ),
        (
            state.floors,
            lambda v: v <= FLOORS_MAX,
            "writer checks running: %s, limit %.0f",
            "",
            FLOORS_MAX,
        ),
    )
    for value, holds, text, unit, bound in checks:
        if value is None or not holds(value):
            return _refuse(text % (_shown(value, unit), bound), load=value is not None)
    return None


def _shown(value, unit):
    return "unreadable" if value is None else "%.0f%s" % (value, unit)


def decide(state: State, owed: tuple[str, ...]) -> Decision:
    """Start the `owed` targets, or say why not."""
    no = refusal(state)
    if no is not None:
        return no
    if not owed:
        return _refuse("no proof is owed")
    return Decision(True, tuple(owed), "owed: %s" % ", ".join(owed))


def read_paused(root) -> bool | None:
    try:
        done = git_bounded.run(
            ["git", "-C", str(root), "rev-parse", "--path-format=absolute", "--git-common-dir"],
            capture_output=True,
            text=True,
            timeout=20,
        )
    except OSError:
        return None
    common = done.stdout.strip()
    if done.returncode != 0 or not common:
        return None
    try:
        (pathlib.Path(common) / MARKER).lstat()
    except FileNotFoundError:
        return False
    except OSError:
        return None
    return True


def read_effort(root) -> str | None:
    """The `effort` level of the checkout's QUEUE.md. A file with any settings problem reads as unreadable: a doubted switchboard starts nothing."""
    paths.on_sys_path(paths.hooks_stop_dir(paths.CI_DIR.parent))
    wl_planqueue = importlib.import_module("wl_planqueue")

    if not (pathlib.Path(root) / wl_planqueue.QUEUE_REL).exists():
        return None
    got, problems = wl_planqueue.settings_for(root)
    return None if problems else got.effort


def read_holder() -> str | None:
    """Who holds a lock a cycle needs, or "". Each lock is taken and released at once; the cycle takes it again itself, so a race only costs that start."""
    for name in LOCKS:
        lock = resource_lock.ResourceLock(name)
        try:
            lock.acquire("proof-auto check", 0)
        except resource_lock.ResourceBusyError as exc:
            return "%s: %s" % (name, exc)
        except OSError:
            return None
        lock.release()
    return ""


def p_cores(source=CPU_LIST) -> set[int] | None:
    """The performance threads, or every CPU on a host with one kind of core."""
    try:
        text = source.read_text().strip()
    except FileNotFoundError:
        return set(range(os.cpu_count() or 1))
    except OSError:
        return None
    out: set[int] = set()
    for part in text.split(","):
        first, _dash, last = part.partition("-")
        out |= set(range(int(first), int(last or first) + 1))
    return out


def read_counters(cpus, source=pathlib.Path("/proc/stat")) -> list[int] | None:
    """`[busy, total]` jiffies of `cpus` since boot. Waiting for the disk is not busy."""
    busy = total = 0
    try:
        lines = source.read_text().splitlines()
    except OSError:
        return None
    for line in lines:
        name, *rest = line.split()
        if not name.startswith("cpu") or not name[3:].isdigit() or int(name[3:]) not in cpus:
            continue
        # Guest time (fields 9 and 10) is already inside user and nice.
        ticks = [int(x) for x in rest[:8]]
        total += sum(ticks)
        busy += sum(ticks) - ticks[3] - ticks[4]
    return [busy, total] if total else None


def busy_percent(before, after) -> float | None:
    """The use between two counter readings; None without a previous one or after a reboot."""
    if not before or not after or after[1] <= before[1] or after[0] < before[0]:
        return None
    return 100.0 * (after[0] - before[0]) / (after[1] - before[1])


def core_use(before, cpus, sleep=time.sleep):
    """(percent busy, counters) of `cpus`: the average since the reading `before`, or over a short sample when there is none."""
    if not cpus:
        return None, None
    if not before:
        before = read_counters(cpus)
        sleep(SAMPLE_S)
    counters = read_counters(cpus)
    return busy_percent(before, counters), counters


def heavy_pressure_file(base=None) -> pathlib.Path:
    """The CPU pressure of every wrapped run: `rediacc.slice` is the parent of the heavy runs and the check runs, so either kind keeps a proof from starting by itself. `base` is the user's cgroup directory (a test plants one)."""
    return (base or lease_weight.user_cgroup_dir()) / "rediacc.slice" / "cpu.pressure"


def read_psi(source) -> float | None:
    """`some avg60` in percent. No file means no heavy slice, so no heavy run: 0."""
    try:
        text = source.read_text()
    except FileNotFoundError:
        return 0.0
    except OSError:
        return None
    for line in text.splitlines():
        if line.startswith("some "):
            for part in line.split():
                if part.startswith("avg60="):
                    return float(part[6:])
    return None


def read_mem_gib(source=pathlib.Path("/proc/meminfo")) -> float | None:
    try:
        for line in source.read_text().splitlines():
            if line.startswith("MemAvailable:"):
                return int(line.split()[1]) / 1048576
    except (OSError, ValueError, IndexError):
        pass
    return None


def read_tokens(cpus) -> int | None:
    """Free tokens of the pool as a heavy run sees it: one per performance thread. The default size follows this process's own cores, which are the efficiency ones when a timer starts it."""
    if not cpus:
        return None
    try:
        pool = core_lease.Pool(core_lease.lease_dir(), len(cpus))
        pool.ensure()
        return pool.free_count()
    except (OSError, RuntimeError, ValueError):
        return None


def read_floors(proc=pathlib.Path("/proc")) -> int | None:
    """Writer checks (`verify-changed.ts`) running now, counted by the tree each runs in."""
    trees = set()
    try:
        pids = [p for p in proc.iterdir() if p.name.isdigit()]
    except OSError:
        return None
    for pid in pids:
        try:
            argv = (pid / "cmdline").read_bytes().split(b"\0")
            if any(a.endswith(b"verify-changed.ts") for a in argv):
                trees.add(os.readlink(pid / "cwd"))
        except OSError:
            continue  # it ended, or belongs to another user
    return len(trees)


def last_tick(log) -> dict:
    """The last readable row of the tick log, or {}."""
    try:
        lines = log.read_text().splitlines()
    except OSError:
        return {}
    for line in reversed(lines):
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            return row
    return {}


def last_cycle_end(root) -> float | None:
    """When the newest cycle wrote its last step line, as epoch seconds."""
    logs = (pathlib.Path(root) / ".ci" / "cache" / "proof-cycle").glob("steps-*.log")
    return max((p.stat().st_mtime for p in logs), default=None)


def read_state(root, now=None) -> tuple[State, list[int] | None]:
    """The `State` now, and the core counters the next tick measures from."""
    now = time.time() if now is None else now
    before = last_tick(pathlib.Path(root) / TICKS_REL)
    cpus = p_cores()
    p_busy, counters = core_use(before.get("counters"), cpus)
    ended = last_cycle_end(root)
    state = State(
        effort=read_effort(root),
        paused=read_paused(root),
        holder=read_holder(),
        p_busy=p_busy,
        psi=read_psi(heavy_pressure_file()),
        mem_gib=read_mem_gib(),
        tokens=read_tokens(cpus),
        floors=read_floors(),
        disk_gib=shutil.disk_usage(root).free / 1024**3,
        idle_min=None if ended is None else (now - ended) / 60,
        load_refused=bool(before.get("load")),
    )
    return state, counters


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="rediacc_ci.dev.proof_auto")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        required=True,
        help="print the readings and the first refusal; start and write nothing",
    )
    parser.add_argument("--root", type=pathlib.Path, default=paths.CI_DIR.parent)
    args = parser.parse_args(argv)
    state, _counters = read_state(args.root)
    for field in dataclasses.fields(state):
        print("%s: %s" % (field.name, getattr(state, field.name)))
    no = refusal(state)
    print("start: %s" % ("allowed when a proof is owed" if no is None else "no, " + no.reason))
    return 0


if __name__ == "__main__":
    sys.exit(main())
