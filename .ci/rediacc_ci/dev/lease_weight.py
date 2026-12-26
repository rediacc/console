"""Run a heavy command, or any command from a lease root, inside one memory-capped user scope.

    python3 lease_weight.py <root> <command> [<args>...]
    python3 lease_weight.py --heavy <root> <command> [<args>...]

WHY. Writers in leases, gates and a fleet `vm:check` share the same CPUs and the same RAM. Writers beside a fleet run made load 70-90 and false timeouts, and on 2026-12-03 one agent pane's vitest, tsc, esbuild and pytest workers reached 31 GB and set off a global OOM that took a VM and the desktop app (docs/workstation-resources.md, the third incident). Peak memory is workers x per-worker size, so the cure is a cap the kernel enforces on the whole tree of a run, not a hope that each tool sizes itself.

WHAT IT DOES. Every scope this module makes is `systemd-run --user --scope` with `MemoryMax` and `MemorySwapMax`, so a runaway run is OOM-killed inside its own scope at the max, and with its own systemd-oomd pressure policy (`ManagedOOMMemoryPressure=kill`, a limit of 50% for 15 s, under user@.service's 50% for 20 s), so oomd kills a run whose own tasks stall on memory and a light run on a loaded host rides out pressure it did not cause: at the earlier 20% for 10 s, 10 of the 13 scope kills between 2026-12-17T23:32Z and 2026-12-20T06:29Z were at 20-42% pressure, two of them `deploy_bench` runs (peak about 806 MB) at 41.59% and 33.12% 33 and 34 s after their start at host load about 47 (#2cc3cf80, operator ruling ASKED:2026-12-20T06:02Z). The scope carries no `MemoryHigh`: on 2026-12-09 a `npm run ci -- --narrow` scope sat pinned at its high mark from 05:44 to 06:05Z (24 GiB plus 3.8 GiB swap), the throttling counted as memory pressure for user@1000.service (77-90% some against Ubuntu's oomd limit of 50% for 20 s), and oomd killed firefox, chromium, the Claude desktop app and the session bus, never the run; the journal holds 34 oomd kills since 2026-12-04, mostly CI scopes at 21-24 GiB. A command started from a lease root (`.claude/worktrees/<id>`, any child but `landing`) also gets `CPUWeight=20` and `VITEST_MAX_WORKERS=4`, so a fleet run keeps its share, except a writer's floor (`verify-changed.ts`), which gets `CPUWeight=200` and workers sized to the free cores (FLOOR_WEIGHT); `vm:check` from a lease keeps full weight. `--heavy` (the `ci` and `ci:quick` npm entries) wraps from any root. The main checkout, the proof tree and the landing tree run plain commands unwrapped.

LIMITS. Derived from MemTotal unless set: `MemoryMax` = 40%, `MemorySwapMax` = 6.25% (24.4 / 3.8 GiB on a 61 GiB host); the scope carries no ManagedOOMPreference: on 2026-12-09 `avoid` made systemd-oomd kill the operator's desktop app and the session bus instead of the landing check. The oomd policy rides the memory cap and is measured on systemd 259: `systemd-run --user --scope` accepts all three properties, `oomctl` lists the scope as monitored, a test scope throttled to 48% pressure was killed by oomd on its own limit, then 20% for 5 s (journal: `Killed .../run-p2277167-i203480381.scope due to memory pressure for ... being 48.81% > 20.00% for > 5s`), and on 2026-12-20 `oomctl` listed a `--heavy` scope at `Memory Pressure Limit: 50.00%`, `Memory Pressure Duration: 30s`; a leaf scope is its own kill candidate. The measurement behind the caps: libvirt's `machine.slice` is capped at 28 GiB (about 46% of that host), the largest single gate peak in `.ci/cache/gate-durations.json` is 8.4 GiB (`check:ci-account-backup` at 24 workers; `check:test-cli` 7.3 GiB at 13), and the 24 largest gate peaks sum to 76 GiB, which is why an uncapped full run can overrun the host. The ci runner reads the scope's limit back (`scripts/lib/host-memory.mjs`), admits gates only into 75% of the headroom left under it, and sizes an elastic gate's worker grant by memory as well as cores (`scripts/ci-runner/pool.ts`, `WORKER_MB` per granted worker). `REDIACC_SCOPE_MEMORY_MAX` and `REDIACC_SCOPE_MEMORY_SWAP_MAX` override one each, in systemd's syntax (`20G`, `512M`, a byte count, or `infinity`).

CORE SPLIT. On a hybrid CPU the runs are split by core type (agent/plans/PLAN-local-load-github-feed.md R2): every scope this module makes lands in the heavy pool, `rediacc-heavy.slice` (systemd nests it under `rediacc.slice`) with `AllowedCPUs` on the performance threads (`/sys/devices/cpu_core/cpus`, 0-15 on the i9-12900), and the agent panes belong on the efficient cores (`/sys/devices/cpu_atom/cpus`, 16-23; `pane_scope.py` confines them). The scopes of the heavy pool are siblings in one slice, so their `CPUWeight` decides the share: a lease run keeps 20, a `--heavy` run the default 100, and a ci:quick run (`scripts/ci-runner/quick-clone.ts`) gets 1000. A `./run.sh worktree proof` run, which builds and drives the proof tree, lands among the check runs (run.sh re-execs it here from any root), with no memory cap and no weight change. `REDIACC_HEAVY_CPUS` and `REDIACC_PANE_CPUS` override the two sets in cpuset list syntax (`0-7`, `0-3,8`). `AllowedCPUs` takes effect only once the user manager delegates the cpuset controller (a root drop-in, docs/workstation-resources.md); until `cpuset` appears in its `cgroup.controllers`, every run keeps the scope it had before the split, and one stderr line says cpuset is not delegated. A host with no core split keeps that scope silently.

CHECKS FIRST (operator ruling 2026-12-23). A session never has to stop for a check run: the kernel gives the checks what they need at once and everybody else the rest. ci:quick runs, land batches and proof runs share `rediacc-gate.slice` on every performance thread; other wrapped runs stay in `rediacc-heavy.slice` without the threads kept for checks (`REDIACC_GATE_ONLY_CPUS`, 0-3, or `none`). Weights count only between siblings, and until that day `rediacc.slice` stood at 100 beside the sessions' `app.slice` at 100, so a check run got half of a contended thread whatever its own weight said. Every start sets the slice weights (`slice_weights`); `REDIACC_GATE_PRIORITY=off` leaves them alone, and `systemctl --user set-property --runtime rediacc.slice CPUWeight=100` takes the priority back.

FALLBACK. When MemTotal is unreadable and no override is set, no memory cap can be derived: a lease keeps its CPU-weight scope, a `--heavy` run goes unscoped, and one stderr line says so. When `systemd-run` is missing, the user manager does not delegate the controllers the scope needs, or there is no user session bus (CI runners, containers), the command runs unwrapped, still with the worker cap of a lease, and one line on stderr says why.

NESTING AND THE GUARD. A run already inside a memory-capped `run-*.scope` (read from `/proc/self/cgroup` and that scope's `memory.max`, `capped_scope`) or carrying `REDIACC_LEASE_WEIGHTED` is not wrapped again, so a wrapped command that starts another wrapped command makes one scope, not two: a second `systemd-run --scope` would move the run out of the enclosing cap into a cap of its own, doubling the budget. A lease run there still gets the lease limits (51ecdb82.3): `VITEST_MAX_WORKERS=4` in its environment, and `CPUWeight=20` set on the enclosing user scope with `systemctl --user set-property --runtime` (`nested_weight`), the one cgroup it can have without leaving that cap. Agent shells run in the terminal pane's own scope, which carries no cap, so a bare `npx vitest` there runs uncapped: the pre-bash guard `block_uncapped_heavy_run` refuses each heavy run (`heavy_reason`: vitest, pytest, tsc, esbuild, `astro build`, `go test`, an npm script with a check, test, build, typecheck or lint name segment, `tsx scripts/gates/...`, each read past its tool's value-taking options) whenever this module could cap it (`cap_blocker` is None) and the agent's shell is not already capped, and names the wrapped form `python3 <root>/.ci/rediacc_ci/dev/lease_weight.py --heavy <root> <command>` (`capped_form`). `npm run ci` and `npm run ci:quick` wrap themselves in package.json; `vm` and `vm:check` are never heavy.
"""

from __future__ import annotations

import json
import os
import pathlib
import re
import shlex
import shutil
import subprocess
import sys
from typing import NamedTuple

WEIGHT = "CPUWeight=20"
WORKERS = "4"
MARK = "REDIACC_LEASE_WEIGHTED"
UNWEIGHTED_VERBS = ("vm:check", "vm")
NOT_LEASES = ("landing",)

# The core split (module docstring, CORE SPLIT): the slice every scope of the heavy pool joins through `systemd-run --slice`.
HEAVY_SLICE = "rediacc-heavy.slice"
# Check runs (ci:quick, a land batch, a proof run) join a slice of their own (module docstring, CHECKS FIRST).
GATE_SLICE = "rediacc-gate.slice"
# Weight decides only between siblings, so each level names its own: the runs over the sessions in app.slice (100), and the checks over every other run.
SLICE_WEIGHTS = (("rediacc.slice", 10000), (GATE_SLICE, 10000), (HEAVY_SLICE, 100))
PRIORITY_ENV = "REDIACC_GATE_PRIORITY"
# The threads only a check run may use: two whole performance cores of the i9-12900. An override names whole cores.
GATE_ONLY_ENV = "REDIACC_GATE_ONLY_CPUS"
GATE_ONLY = "0-3"
# The share of the machine-wide core tokens a ci:quick run asks for (core_lease.py WEIGHT_ENV), the one a land batch has.
RUN_WEIGHT_ENV = "REDIACC_RUN_WEIGHT"
GATE_RUN_WEIGHT = "16"
QUICK_WEIGHT = 1000
# A heavy run outside a lease takes its CPUWeight from this variable when set (the land batch's gate cycle and blame runs).
CPU_WEIGHT_ENV = "REDIACC_SCOPE_CPU_WEIGHT"
QUICK_ENTRY = "scripts/ci-runner/quick-clone.ts"
# A writer's verification floor (scripts/ci-runner/verify-changed.ts) from a lease: a higher share than other lease runs, still a fifth of a ci:quick run's QUICK_WEIGHT, and workers sized to the free cores (`floor_workers`). At CPUWeight=20 and 4 workers its pytest step took 1398 s of a 1500 s bound at load 15-33 (#99bb9b17, #c92d436f, lease d778be9d-1638). The weight is relative to the scope's siblings in its own slice (the heavy pool, else the user's), so libvirt's machine.slice keeps its share.
FLOOR_ENTRY = "scripts/ci-runner/verify-changed.ts"
FLOOR_WEIGHT = 200
FLOOR_GRANT_DIVISOR = 3
PROOF_VERB = ("worktree", "proof")
# Set on a proof run once it is placed (or found unplaceable), so run.sh's re-exec of that run happens once.
POOL_MARK = "REDIACC_HEAVY_POOL"
POOL_ENV = (("heavy", "REDIACC_HEAVY_CPUS", "cpu_core"), ("pane", "REDIACC_PANE_CPUS", "cpu_atom"))
CPU_LIST = re.compile(r"^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$")
CPUSET_NOTE = (
    "lease_weight: cpuset not delegated to the user manager; the run keeps every CPU instead of the heavy pool %s"
    " (docs/workstation-resources.md names the drop-in)"
)

# Fractions of MemTotal; the module docstring gives the measurement behind each. No MemoryHigh: its throttling is the pressure that made oomd kill the desktop.
MAX_FRACTION = 0.40
SWAP_FRACTION = 0.0625
# The scope's own systemd-oomd policy: a kill only for a run whose own tasks stall on memory half the time for 15 s. At 20% for 10 s oomd killed light runs on a loaded host (#2cc3cf80, operator ruling ASKED:2026-12-20T06:02Z). user@.service carries 50% for 20 s (Ubuntu's 10-oomd-user-service-defaults.conf and oomd.conf's default duration), so the scope keeps the same limit and a shorter duration: under shared pressure oomd then reaches the scope before the whole user manager and the desktop under it (review 62e45207.1).
OOMD_PRESSURE_LIMIT = "50%"
OOMD_PRESSURE_DURATION = "15s"
OOMD = (
    "ManagedOOMMemoryPressure=kill",
    "ManagedOOMMemoryPressureLimit=" + OOMD_PRESSURE_LIMIT,
    "ManagedOOMMemoryPressureDurationSec=" + OOMD_PRESSURE_DURATION,
)
LIMIT_ENV = (
    ("MemoryMax", "REDIACC_SCOPE_MEMORY_MAX", MAX_FRACTION),
    ("MemorySwapMax", "REDIACC_SCOPE_MEMORY_SWAP_MAX", SWAP_FRACTION),
)
SIZE = re.compile(r"^(?:\d+[KMGT]?|infinity)$")


def is_lease_root(root):
    """True when `root` is a lease tree: a direct child of `.claude/worktrees` other than `landing` (`<owner>-<n>` from `./run.sh worktree lease`, or a harness `agent-<id>`)."""
    parts = pathlib.PurePath(root).parts
    return (
        len(parts) >= 3
        and parts[-3] == ".claude"
        and parts[-2] == "worktrees"
        and parts[-1] not in NOT_LEASES
    )


def user_cgroup_dir():
    uid = os.getuid()
    return pathlib.Path(f"/sys/fs/cgroup/user.slice/user-{uid}.slice/user@{uid}.service")


def cpu_controllers_file():
    return user_cgroup_dir() / "cgroup.controllers"


def delegated_controllers(path=None):
    """The controllers the user manager's cgroup lists, empty when unreadable."""
    try:
        return frozenset((path or cpu_controllers_file()).read_text(encoding="utf-8").split())
    except OSError:
        return frozenset()


def cpu_delegated(path=None):
    """True when the user manager's cgroup lists the cpu controller."""
    return "cpu" in delegated_controllers(path)


class Pools(NamedTuple):
    """The CPU sets of the core split, each in cpuset list syntax. `only` is the part of `heavy` kept for check runs, empty when none is."""

    heavy: str
    pane: str
    only: str = ""


def cpu_set(cpu_list):
    """The CPUs a cpuset list names."""
    found: set[int] = set()
    for part in filter(None, cpu_list.split(",")):
        lo, _, hi = part.partition("-")
        found.update(range(int(lo), int(hi or lo) + 1))
    return found


def cpu_list(cpus):
    """The cpuset list of a set of CPUs, ranges folded."""
    parts, ordered = [], sorted(cpus)
    while ordered:
        end = start = ordered.pop(0)
        while ordered and ordered[0] == end + 1:
            end = ordered.pop(0)
        parts.append(str(start) if start == end else "%d-%d" % (start, end))
    return ",".join(parts)


def gate_only_cpus(env, heavy, sysfs="/sys/devices"):
    """The CPUs of `heavy` that only check runs use: GATE_ONLY, or its override, which must lie in `heavy`, leave some of it and name whole cores (a sibling thread outside would share a core with other work). A default that does not fit this host is dropped; an override that does not fit is refused."""
    raw = env.get(GATE_ONLY_ENV, "").strip()
    if raw == "none":
        return ""
    if raw and not CPU_LIST.match(raw):
        raise ValueError("%s=%r is not a CPU list (e.g. 0-3) or none" % (GATE_ONLY_ENV, raw))
    want, pool = cpu_set(raw or GATE_ONLY), cpu_set(heavy)
    whole = set()
    for cpu in want:
        try:
            siblings = pathlib.Path(
                sysfs, "system/cpu/cpu%d/topology/thread_siblings_list" % cpu
            ).read_text(encoding="utf-8")
            whole |= cpu_set(siblings.strip())
        except (OSError, ValueError):
            whole.add(cpu)
    if want < pool and whole <= want:
        return cpu_list(want)
    if raw:
        raise ValueError(
            "%s=%s must name whole cores inside %s and leave some of it (whole cores: %s)"
            % (GATE_ONLY_ENV, raw, heavy, cpu_list(whole))
        )
    return ""


def core_pools(env, sysfs="/sys/devices"):
    """The `Pools` of this host: each set from its override in `env`, else from the kernel's hybrid core list (`cpu_core/cpus`, `cpu_atom/cpus` under `sysfs`). None when either set is unknown, as on a host with one core type. Raises ValueError on an override that is no CPU list."""
    sets = {}
    for name, var, pmu in POOL_ENV:
        value = env.get(var, "").strip()
        if value:
            if not CPU_LIST.match(value):
                raise ValueError("%s=%r is not a CPU list (e.g. 0-15, 0-3,8)" % (var, value))
        else:
            try:
                value = pathlib.Path(sysfs, pmu, "cpus").read_text(encoding="utf-8").strip()
            except OSError:
                value = ""
        if not CPU_LIST.match(value):
            return None
        sets[name] = value
    return Pools(**sets, only=gate_only_cpus(env, sets["heavy"], sysfs))


def mem_total_bytes(path="/proc/meminfo"):
    """MemTotal in bytes, None when unreadable."""
    try:
        m = re.search(
            r"^MemTotal:\s+(\d+) kB", pathlib.Path(path).read_text(encoding="utf-8"), re.MULTILINE
        )
    except OSError:
        return None
    return int(m.group(1)) * 1024 if m else None


def memory_limits(env, mem_total):
    """The `-p Name=value` memory properties: each limit from its override in `env`, else its fraction of `mem_total` in whole MiB, then the scope's oomd pressure policy. Raises ValueError on an override systemd would not parse. Empty when neither an override nor MemTotal is known."""
    props = []
    for name, var, fraction in LIMIT_ENV:
        value = env.get(var, "").strip()
        if value:
            if not SIZE.match(value):
                raise ValueError(
                    "%s=%r is not a systemd size (e.g. 20G, 512M, a byte count, infinity)"
                    % (var, value)
                )
        elif mem_total:
            value = "%dM" % int(mem_total * fraction // (1024 * 1024))
        else:
            continue
        props.append("%s=%s" % (name, value))
    return props + list(OOMD) if props else props


def env_cpu_weight(env):
    """The CPUWeight from `REDIACC_SCOPE_CPU_WEIGHT`: an integer 1..10000, or None when unset. Raises ValueError on anything else."""
    value = env.get(CPU_WEIGHT_ENV, "").strip()
    if not value:
        return None
    if not (value.isascii() and value.isdigit() and 1 <= int(value) <= 10000):
        raise ValueError("%s=%r is not an integer from 1 to 10000" % (CPU_WEIGHT_ENV, value))
    return int(value)


def has_bus(env):
    """True when `systemd-run --user` can reach the user manager: systemd-run reads `$XDG_RUNTIME_DIR/bus`, so a runtime directory without that socket cannot be used whatever DBUS_SESSION_BUS_ADDRESS says."""
    run = env.get("XDG_RUNTIME_DIR")
    return bool(run) and (pathlib.Path(run) / "bus").is_socket()


# --- the one predicate the wrapper and block_uncapped_heavy_run share: what is heavy, and what is already capped ---

SCOPE_NAME = re.compile(r"^run-[A-Za-z0-9_.-]+\.scope$")
HEAVY_TOOLS = ("vitest", "pytest", "tsc", "esbuild")
# `go` subcommands that compile or run test binaries (`go version`, `go env`, `go mod` are light).
GO_HEAVY = ("test", "build", "vet")
# Build-like subcommands of a site, bundle or Go tool; `astro dev` and `vite preview` are servers, not runs to cap, and `go test` builds and runs every package's tests.
HEAVY_SUBCOMMANDS = {"astro": ("build", "check"), "vite": ("build",), "go": GO_HEAVY}
# Options that take the next word as their value, per tool, so that word is never read as the subcommand, script or module (51ecdb82.2: `tsx --tsconfig tsconfig.json scripts/gates/x.ts` was read as the script `tsconfig.json`). An `--opt=value` spelling is one word and needs no entry.
VALUE_OPTIONS = {
    "astro": frozenset({"--root", "--config", "--site", "--base", "--mode"}),
    "vite": frozenset({"-c", "--config", "-m", "--mode", "--base", "-l", "--logLevel"}),
    "go": frozenset({"-C"}),
    "node": frozenset(
        {
            "-r",
            "--require",
            "--import",
            "--loader",
            "--experimental-loader",
            "-C",
            "--conditions",
            "--env-file",
            "--input-type",
            "--title",
            "--tsconfig",
        }
    ),
    "python": frozenset({"-W", "-X", "--check-hash-based-pycs"}),
    "uv": frozenset(
        {
            "--with",
            "-w",
            "--with-editable",
            "--with-requirements",
            "--python",
            "-p",
            "--project",
            "--directory",
            "--package",
            "--extra",
            "--group",
            "--only-group",
            "--no-group",
            "--env-file",
            "--index",
            "--default-index",
            "--index-url",
            "--extra-index-url",
            "--find-links",
            "-f",
            "--from",
        }
    ),
}
# Options after which no script follows: the code is inline.
INLINE_CODE = {"node": frozenset({"-e", "--eval", "-p", "--print"}), "python": frozenset({"-c"})}
# An npm script by name: a `:`-separated segment in the gate, test, build, typecheck, lint or ci family, alone or before `:` or `-` (`check:x`, `type-check`, `i18n:check-hashes`). `vm` and `vm:check` stay unwrapped (UNWEIGHTED_VERBS's reason).
HEAVY_SCRIPT = re.compile(
    r"^(?:[^:]+:)*(?:check|test|build|typecheck|type-check|lint|ci)(?:[:-].*)?$"
)
# Scripts whose package.json body already runs through `lease_weight.py --heavy`.
SELF_CAPPED_SCRIPTS = ("ci", "ci:quick")
HEAVY_SCRIPT_PATHS = ("scripts/gates/", "scripts/ci-runner/run.ts")
SHELLS = frozenset({"bash", "sh", "zsh", "dash"})
# A script or package.json is read only up to this size and this nesting; unreadable, oversized or binary means "not heavy" (the guard's rule for anything it cannot know: allow).
READ_LIMIT = 65536
READ_DEPTH = 3
LIGHT_FLAGS = frozenset({"--version", "-v", "-V", "--help", "-h"})
# A help ask after a heavy subcommand (`go test -h`) runs nothing.
HELP_FLAGS = frozenset({"--help", "-h"})
# Modules that build and deploy a Worker from `python -m` (deploy_bench runs `vite build` on the account portal, about 806 MB at peak, 2026-12-19). `rediacc_ci.release.local` is left out: its entry shape is fixed by release_run.entry_refusal, and it runs from the release clone.
HEAVY_MODULES = ("rediacc_ci.ops.deploy_bench",)
# `uv run -m <module>` starts a module the way `python -m` does.
UV_MODULE = frozenset({"-m", "--module"})
# npm options that take a value, so the word after them is not the subcommand.
NPM_VALUE_OPTIONS = frozenset({"--prefix", "-C", "--workspace", "-w", "--loglevel", "--cache"})


def capped_scope(proc_cgroup="/proc/self/cgroup", cgroup_root="/sys/fs/cgroup"):
    """The cgroup path (`/user.slice/.../run-p1-i2.scope`) of the `run-*.scope` (what `systemd-run --scope` makes) this process sits inside whose cgroup carries a memory limit (`memory.max` other than `max`), at its own level or in a parent scope; None when there is none or the cgroup is unreadable."""
    try:
        line = pathlib.Path(proc_cgroup).read_text(encoding="utf-8").splitlines()
    except OSError:
        return None
    path = next((ln.split(":", 2)[2] for ln in line if ln.startswith("0::")), "")
    parts = [p for p in path.split("/") if p]
    for depth in range(len(parts), 0, -1):
        if not SCOPE_NAME.match(parts[depth - 1]):
            continue
        try:
            limit = (pathlib.Path(cgroup_root, *parts[:depth]) / "memory.max").read_text().strip()
        except OSError:
            continue
        if limit and limit != "max":
            return "/" + "/".join(parts[:depth])
    return None


def in_capped_scope(proc_cgroup="/proc/self/cgroup", cgroup_root="/sys/fs/cgroup"):
    """True when `capped_scope` finds a memory-capped `run-*.scope` around this process."""
    return capped_scope(proc_cgroup, cgroup_root) is not None


def cap_blocker(env, which, controllers, mem_total, bus=None):
    """None when a `--heavy` run would get a memory-capped scope here, else the reason it would run unscoped: the same conditions `plan` falls back on, so the guard never demands a wrap the wrapper cannot make."""
    try:
        if not memory_limits(env, mem_total):
            return "no memory limit is known (MemTotal unreadable, no override)"
    except ValueError as exc:
        return str(exc)
    if not which("systemd-run"):
        return "systemd-run not found"
    if "memory" not in controllers:
        return "memory controller not delegated to the user manager"
    if not (has_bus(env) if bus is None else bus):
        return "no user session bus"
    return None


# Prefix commands that run the next command word: per wrapper, the short options that take a value and whether the first operand is a value too (`timeout 60 cmd`). The shell scan does not open `time` reached by path or with flags, nor `ionice` (`/usr/bin/time -f %e npx tsx scripts/gates/x.ts` was read as one `/usr/bin/time` run and allowed uncapped, 2026-12-09, #2ab5e019), so `heavy_reason` opens every one itself.
WRAPPERS = {
    "time": ("fo", False),
    "env": ("uCSaf", False),
    "nice": ("n", False),
    "ionice": ("cnp", False),
    "timeout": ("sk", True),
    "stdbuf": ("ioe", False),
    "nohup": ("", False),
}
# Long wrapper options that take their value as the next word (`--format fmt`); `--opt=value` is one word.
WRAPPER_LONG_VALUES = frozenset(
    {"--format", "--output", "--adjustment", "--class", "--classdata", "--signal", "--kill-after"}
)
ENV_ASSIGN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")
LAUNCHER_FLAGS = frozenset({"-y", "--yes", "--no", "--no-install", "--", "exec"})


def _short_takes_next(word, letters):
    """True when a short-option word takes its value from the next word, read as getopt bundles it: `-vo` is `-v -o`, and `o` takes a value, so the value is the next word (`-vo /tmp/t`); `-ofile` or `-vofile` carry the value inside the word (review finding 756be94d.1)."""
    for i, ch in enumerate(word[1:], start=1):
        if ch in letters:
            return i == len(word) - 1
    return False


def unwrap(name, argv):
    """The (name, argv) a wrapper prefix runs: `/usr/bin/time -f %e npx tsx x.ts` gives `tsx x.ts`, `ionice -c 3 vitest` gives `vitest`, `env A=1 pytest` gives `pytest`, `timeout 60 tsc` gives `tsc`; a launcher (`npx`, `npm exec`) is opened the same way. The input unchanged when `name` is neither, and None when a wrapper runs nothing."""
    for _ in range(8):
        base = name.rsplit("/", 1)[-1]
        args = list(argv)
        if base in WRAPPERS:
            letters, operand = WRAPPERS[base]
            k = 0
            while k < len(args) and args[k].startswith("-") and args[k] != "-":
                word = args[k]
                if word == "--":
                    k += 1
                    break
                if word.startswith("--"):
                    k += 2 if word in WRAPPER_LONG_VALUES else 1
                else:
                    k += 2 if _short_takes_next(word, letters) else 1
            while base == "env" and k < len(args) and ENV_ASSIGN.match(args[k]):
                k += 1
            if operand:
                k += 1
            if k >= len(args):
                return None
            name, argv = args[k], args[k + 1 :]
        elif base == "npx" or (base == "npm" and args[:1] == ["exec"]):
            k = 0
            while k < len(args) and args[k] in LAUNCHER_FLAGS:
                k += 1
            if k >= len(args):
                return None
            name, argv = args[k], args[k + 1 :]
        else:
            break
    return name, list(argv)


def _read_text(path):
    """The text of a small file, None when it is missing, oversized or not text."""
    try:
        if os.path.getsize(path) > READ_LIMIT:
            return None
        return pathlib.Path(path).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return None


def _sub_end(line, start, backtick):
    """The index where a substitution that opened before `start` closes: the unescaped backtick, or the `)` that matches the `$(`. A `)` inside single or double quotes, or behind a backslash, does not close it. `len(line)` when it never closes."""
    n, k, depth, quote = len(line), start, 0, None
    while k < n:
        ch = line[k]
        if ch == "\\" and quote != "'":
            k += 2
            continue
        if quote:
            if ch == quote:
                quote = None
        elif backtick:
            if ch == "`":
                return k
            if ch in "'\"":
                quote = ch
        elif ch in "'\"":
            quote = ch
        elif ch == "(":
            depth += 1
        elif ch == ")":
            if depth == 0:
                return k
            depth -= 1
        k += 1
    return n


def _statements(line):
    """The statements of one shell line as word lists. Quoted text stays inside one word (`report_row x "(pytest here)"` and `echo ";" pytest` start no pytest run); `;`, `&&`, `||`, `|`, `&`, `(`, `)` and redirections end a statement only when unquoted; a `#` begins a comment only at the start of a word (`$#` does not); an unterminated quote runs to the end of the line, so what stands before it is still judged; a `$(...)` or backtick substitution inside double quotes is judged as a line of its own."""
    statements, words, word = [], [], None
    nested = []
    quote = None
    k, n = 0, len(line)
    while k < n:
        ch = line[k]
        if quote == "'":
            if ch == "'":
                quote = None
            else:
                word += ch
        elif quote == '"':
            if ch == "\\" and k + 1 < n and line[k + 1] in '"\\$`':
                k += 1
                word += line[k]
            elif ch == '"':
                quote = None
            elif ch == "`" or line.startswith("$(", k):
                # A substitution inside double quotes still runs: judge its text as its own line.
                start = k + (1 if ch == "`" else 2)
                end = _sub_end(line, start, ch == "`")
                inner = line[start:end]
                if ch == "`":
                    inner = inner.replace("\\`", "`")
                nested.extend(_statements(inner))
                k = end
            else:
                word += ch
        elif ch in "'\"":
            quote = ch
            word = word or ""
        elif ch == "\\" and k + 1 < n:
            k += 1
            word = (word or "") + line[k]
        elif ch in " \t":
            if word is not None:
                words.append(word)
            word = None
        elif ch == "#" and word is None:
            break
        elif ch in ";&|()<>":
            if word is not None:
                words.append(word)
            word = None
            if words:
                statements.append(words)
            words = []
        else:
            word = (word or "") + ch
        k += 1
    if word is not None:
        words.append(word)
    if words:
        statements.append(words)
    return statements + nested


def _body_reason(text, cwd, depth):
    """The heavy tool a shell body runs as the first word of any statement, or None. Each statement is judged by `heavy_reason`, so wrappers, `npx`, `go test` and `npm run` inside the body count."""
    for line in text.splitlines():
        for words in _statements(line):
            while words and ENV_ASSIGN.match(words[0]):
                words.pop(0)
            if not words:
                continue
            # A body is not tokenised by the guard, so a launcher (`npx vitest`) is opened here.
            inner = unwrap(words[0], words[1:])
            found = heavy_reason(inner[0], inner[1], cwd, depth + 1) if inner else None
            if found:
                return found
    return None


def _script_reason(base, name, args, cwd, depth):
    """`bash x.sh`, `sh x.sh` or `./x.sh` (a `.sh` path): the heavy tool the script file runs, named with the script. None for anything else or an unreadable file."""
    if base in SHELLS:
        target = next((a for a in args if not a.startswith("-")), "")
        if "-c" in args or not target:
            return None
    elif "/" in name and name.endswith(".sh"):
        target = name
    else:
        return None
    path = pathlib.Path(cwd or ".", target)
    text = _read_text(path)
    found = _body_reason(text, cwd, depth) if text else None
    return "%s (script %s runs %s)" % (base, target, found) if found else None


def _package_script_reason(script, cwd, depth):
    """`npm run <script>` whose body in the nearest package.json (from `cwd` upward) runs a heavy tool, whatever the script is called."""
    here = pathlib.Path(cwd or ".").resolve()
    for folder in (here, *here.parents)[:8]:
        text = _read_text(folder / "package.json")
        if text is None:
            continue
        try:
            body = json.loads(text).get("scripts", {}).get(script)
        except (ValueError, AttributeError):
            return None
        found = _body_reason(body, str(folder), depth) if isinstance(body, str) else None
        return "npm run %s (runs %s)" % (script, found) if found else None
    return None


def first_word(args, takes_value=frozenset(), inline=frozenset()):
    """The index in `args` of the first word that is neither an option nor an option's value, or None. An option in `takes_value` consumes the word after it, `--` ends the options, and an option in `inline` (inline code, `-c`, `-e`) means no such word follows."""
    k = 0
    while k < len(args):
        word = args[k]
        if word == "--":
            return k + 1 if k + 1 < len(args) else None
        if word in inline:
            return None
        if not word.startswith("-") or word == "-":
            return k
        k += 2 if word in takes_value else 1
    return None


def _python_module(args):
    """The module a `python -m <module>` run starts (`-mpytest` included), else None; inline code (`-c`) and a script file start none."""
    k = 0
    while k < len(args):
        word = args[k]
        if word == "-m":
            return args[k + 1] if k + 1 < len(args) else None
        if word.startswith("-m") and len(word) > 2:
            return word[2:]
        if word in INLINE_CODE["python"] or not word.startswith("-"):
            return None
        k += 2 if word in VALUE_OPTIONS["python"] else 1
    return None


def _module_reason(module, args=()):
    """The reason a `python -m <module>` run is heavy: pytest, or one of HEAVY_MODULES; None otherwise."""
    if module == "pytest":
        return "pytest"
    if module in HEAVY_MODULES and not HELP_FLAGS & set(args):
        return "python -m %s" % module
    return None


def heavy_reason(name, argv, cwd=None, depth=0):
    """What makes one run heavy (`vitest`, `pytest`, `tsc`, `esbuild`, `astro build`, `go test`, `npm run check:x`, `tsx scripts/gates/x.ts`), or None for a light one. `name` is the run's command word as typed (a path keeps its basename), `argv` the words after it; launchers (`npx`, `npm exec`) are not judged here, the command they start is. A run asking only for a version or help is light. With `cwd`, a shell script file (`bash x.sh`, `./x.sh`) and an `npm run` script outside the name families are opened (at most READ_DEPTH levels, READ_LIMIT bytes each) and judged by what their body runs; the reason names the tool found."""
    if depth > READ_DEPTH:
        return None
    base = name.rsplit("/", 1)[-1]
    if base in WRAPPERS:
        inner = unwrap(name, argv)
        return heavy_reason(inner[0], inner[1], cwd, depth) if inner else None
    args = list(argv)
    if args and set(args) <= LIGHT_FLAGS:
        return None
    if base in HEAVY_TOOLS:
        return base
    if base in SHELLS or ("/" in name and name.endswith(".sh")):
        return _script_reason(base, name, args, cwd, depth)
    if base in HEAVY_SUBCOMMANDS:
        k = first_word(args, VALUE_OPTIONS.get(base, frozenset()))
        sub = args[k] if k is not None else ""
        if sub not in HEAVY_SUBCOMMANDS[base] or HELP_FLAGS & set(args[k + 1 :]):
            return None
        return "%s %s" % (base, sub)
    if re.match(r"^python[0-9.]*$", base):
        return _module_reason(_python_module(args), args)
    if base == "uv" and args[:1] == ["run"]:
        rest = args[1:]
        k = first_word(rest, VALUE_OPTIONS["uv"] | UV_MODULE)
        options = rest[: len(rest) if k is None else k]
        for i, word in enumerate(options):
            if word in UV_MODULE:
                return _module_reason(options[i + 1] if i + 1 < len(options) else None, rest)
        return heavy_reason(rest[k], rest[k + 1 :], cwd, depth + 1) if k is not None else None
    if base in ("tsx", "node"):
        k = first_word(args, VALUE_OPTIONS["node"], INLINE_CODE["node"])
        script = args[k] if k is not None else ""
        return "%s %s" % (base, script) if script.startswith(HEAVY_SCRIPT_PATHS) else None
    if base != "npm":
        return None
    k = first_word(args, NPM_VALUE_OPTIONS)
    if k is None:
        return None
    verb = args[k]
    if verb in ("test", "t", "tst"):
        return "npm test"
    if verb in ("run", "run-script", "rum", "urn"):
        j = first_word(args[k + 1 :], NPM_VALUE_OPTIONS)
        script = args[k + 1 + j] if j is not None else ""
        if script in SELF_CAPPED_SCRIPTS or script in UNWEIGHTED_VERBS:
            return None
        if HEAVY_SCRIPT.match(script):
            return "npm run %s" % script
        return _package_script_reason(script, cwd, depth) if script and cwd else None
    return None


def capped_form(root, words):
    """The wrapped spelling of one run, ready to paste: `python3 <root>/.ci/rediacc_ci/dev/lease_weight.py --heavy <root> <words>`."""
    script = str(pathlib.Path(root, ".ci/rediacc_ci/dev/lease_weight.py"))
    return shlex.join(["python3", script, "--heavy", str(root), *words])


def lease_run(argv, root, is_lease=is_lease_root):
    """True when `argv` from `root` gets the lease limits: a lease root, and a verb other than `vm:check` or `vm`."""
    return is_lease(root) and not any(a in UNWEIGHTED_VERBS for a in argv[1:2])


def nested_weight(argv, root, scope, which, is_lease=is_lease_root):
    """The `systemctl --user set-property --runtime <scope> CPUWeight=20` argv that gives a lease run inside the memory-capped `scope` (a cgroup path from `capped_scope`) the lease CPU weight (FLOOR_WEIGHT for a floor run), or None: not a lease run, no scope, a scope outside this user's manager (`systemctl --user` cannot reach it), or no systemctl. The weight lands on the enclosing scope, the one cgroup the run can have without leaving that scope's cap; a transient `run-*.scope` lives as long as the run that made it, and a lower CPU weight never costs memory."""
    if not (scope and lease_run(argv, root, is_lease)):
        return None
    if "/user@%d.service/" % os.getuid() not in str(scope):
        return None
    systemctl = which("systemctl")
    if not systemctl:
        return None
    weight = "CPUWeight=%d" % FLOOR_WEIGHT if any(a.endswith(FLOOR_ENTRY) for a in argv) else WEIGHT
    return [systemctl, "--user", "set-property", "--runtime", str(scope).rsplit("/", 1)[-1], weight]


def cpu_count(cpu_list):
    """The number of CPUs a cpuset list names (`0-15`, `0-3,8` -> 16, 5)."""
    total = 0
    for part in cpu_list.split(","):
        lo, _, hi = part.partition("-")
        total += int(hi or lo) - int(lo) + 1
    return total


def granted_cores(environ=None):
    """The cores this process is granted, as `rediacc_ci.core_lease.granted_cores` reads them (this file runs as a bare script, so it cannot import that module): the runner's `CI_RUNNER_CORES` grant, else the CPUs it may run on."""
    try:
        grant = int((os.environ if environ is None else environ).get("CI_RUNNER_CORES", ""))
    except ValueError:
        grant = 0
    if grant > 0:
        return grant
    try:
        return len(os.sched_getaffinity(0)) or 1
    except (AttributeError, OSError):
        return os.cpu_count() or 1


def floor_workers(cores, load, granted=None):
    """The xdist and vitest worker count of a floor run: the cores the load average leaves free, at most half the cores and a third of the cores this process is granted (`granted_cores`, 8 on a 24-core host), never below a lease's WORKERS."""
    grant = granted_cores() if granted is None else granted
    return max(
        int(WORKERS), min(max(1, grant // FLOOR_GRANT_DIVISOR), cores // 2, int(cores - load))
    )


def host_capacity(pools):
    """(cores, one-minute load) for `floor_workers`: the heavy pool's cores when the host has a core split, else every CPU. An unreadable load average counts as a fully busy host (all but a lease's WORKERS cores in use), so the floor falls back to the lease's own worker count rather than the maximum."""
    cores = cpu_count(pools.heavy) if pools else os.cpu_count() or int(WORKERS)
    try:
        load = os.getloadavg()[0]
    except OSError:
        load = float(max(0, cores - int(WORKERS)))
    return cores, load


def plan(
    argv,
    root,
    env,
    which,
    controllers,
    mem_total,
    heavy=False,
    is_lease=is_lease_root,
    bus=None,
    scoped=False,
    pools=None,
    capacity=None,
):
    """The (argv, env, note) to run.

    A lease root (unless the verb is `vm:check`) or a `heavy` run is wrapped in one user scope carrying the memory limits, plus the low CPU weight for a lease; anything else is unchanged. With `pools` and a delegated cpuset controller the scope lands in the heavy pool (`pool_placement`), and a proof run gets a scope carrying only that placement.
    A run already inside such a scope (`scoped`, the enclosing scope's cgroup path or True, or `MARK` in `env`) is not wrapped again, since a second `systemd-run --scope` would leave the enclosing cap for a cap of its own; a lease run there still gets `VITEST_MAX_WORKERS`, and `nested_weight` names the call that lowers the enclosing scope's CPU weight. `note` is the one stderr line of a fallback, else None; it is also set when no memory limit is known (MemTotal unreadable, no override), where a heavy run goes unscoped and a lease keeps its CPU-weight scope without a memory cap, and when the cpuset controller is not delegated.
    """
    env = dict(env)
    lease = lease_run(argv, root, is_lease)
    floor = lease and any(a.endswith(FLOOR_ENTRY) for a in argv)
    if floor and capacity:
        env.setdefault("VITEST_MAX_WORKERS", str(floor_workers(*capacity)))
    if lease or heavy:
        env = with_tree_bin(env, root)
    if lease:
        env.setdefault("VITEST_MAX_WORKERS", WORKERS)
    if env.get(MARK) or scoped:
        return list(argv), env, None
    if not (lease or heavy):
        if tuple(argv[1:3]) == PROOF_VERB and not env.get(POOL_MARK):
            return proof_plan(argv, env, which, controllers, pools, bus)
        return list(argv), env, None
    env[MARK] = "1"
    if lease:
        tail = (
            "; running unscoped at full CPU weight, VITEST_MAX_WORKERS=%s still applies"
            % env["VITEST_MAX_WORKERS"]
        )
    else:
        tail = "; running without a memory cap"
    memory = memory_limits(env, mem_total)
    env_weight = None if lease else env_cpu_weight(env) if heavy else None
    uncapped = (
        None
        if memory
        else "lease_weight: MemTotal unreadable and no REDIACC_SCOPE_MEMORY_* override set; no memory cap applies"
    )
    if uncapped and not lease:
        return list(argv), env, uncapped + "; running unscoped"
    needed = (("cpu",) if lease or env_weight else ()) + (("memory",) if memory else ())
    runner = which("systemd-run")
    if not runner:
        return list(argv), env, "lease_weight: systemd-run not found" + tail
    missing = [c for c in needed if c not in controllers]
    if missing:
        return (
            list(argv),
            env,
            "lease_weight: %s controller not delegated to the user manager" % "/".join(missing)
            + tail,
        )
    if not (has_bus(env) if bus is None else bus):
        return list(argv), env, "lease_weight: no user session bus" + tail
    quick = heavy and any(a.endswith(QUICK_ENTRY) for a in argv)
    pool_slice, cpus, pool_note = pool_placement(
        controllers, pools, gate=not lease and bool(quick or env_weight)
    )
    weight = ["CPUWeight=%d" % FLOOR_WEIGHT] if floor else [WEIGHT] if lease else []
    if cpus and quick:
        weight = ["CPUWeight=%d" % QUICK_WEIGHT]
        env.setdefault(RUN_WEIGHT_ENV, GATE_RUN_WEIGHT)
    if env_weight:
        weight = ["CPUWeight=%d" % env_weight]
    notes = [n for n in (uncapped, pool_note) if n]
    return _scope(runner, pool_slice, weight + cpus + memory, argv), env, "\n".join(notes) or None


def with_tree_bin(env, root):
    """`env` (a copy) with the tree's `node_modules/.bin` first on PATH when it exists and is not there yet, so `npx tsx` and the other installed tools resolve from a lease whose caller's PATH lacks them (lease 1701: `Failed to find executable tsx`, rc 1)."""
    env = dict(env)
    bindir = str(pathlib.Path(root) / "node_modules" / ".bin")
    parts = env.get("PATH", "").split(os.pathsep) if env.get("PATH") else []
    if os.path.isdir(bindir) and bindir not in parts:
        env["PATH"] = os.pathsep.join([bindir, *parts])
    return env


def pool_placement(controllers, pools, gate=False):
    """(slice flags, properties, note) placing a scope in the heavy pool: `["--slice=rediacc-heavy.slice"]` and `["AllowedCPUs=<heavy>"]` when `pools` is known and the cpuset controller is delegated, nothing and the cpuset note when it is not delegated, nothing at all on a host with no core split."""
    if pools is None:
        return [], [], None
    if "cpuset" not in controllers:
        return [], [], CPUSET_NOTE % pools.heavy
    if gate:
        return ["--slice=" + GATE_SLICE], ["AllowedCPUs=" + pools.heavy], None
    shared = cpu_list(cpu_set(pools.heavy) - cpu_set(pools.only))
    return ["--slice=" + HEAVY_SLICE], ["AllowedCPUs=" + shared], None


def slice_weights(env, which, base=None):
    """The `systemctl --user set-property --runtime` argvs that give the slices their weights: one per slice whose weight is not the wanted one yet, none with `REDIACC_GATE_PRIORITY=off` or without systemctl. `--runtime`, so a reboot forgets them and the next run sets them again."""
    systemctl = which("systemctl")
    if not systemctl or env.get(PRIORITY_ENV, "").strip().lower() == "off":
        return []
    top = (base or user_cgroup_dir()) / "rediacc.slice"
    todo = []
    for name, weight in SLICE_WEIGHTS:
        path = top if name == "rediacc.slice" else top / name
        try:
            now = int((path / "cpu.weight").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            now = None
        if now != weight:
            todo.append(
                [systemctl, "--user", "set-property", "--runtime", name, "CPUWeight=%d" % weight]
            )
    return todo


def proof_plan(argv, env, which, controllers, pools, bus):
    """A `./run.sh worktree proof` run: a scope in the heavy pool carrying nothing else, or the run unchanged with the fallback's note. `POOL_MARK` is set either way, so the run.sh this re-runs does not re-exec into the wrapper again; `MARK` is not, so a `--heavy` run inside it still gets its memory cap."""
    env[POOL_MARK] = "1"
    pool_slice, cpus, note = pool_placement(controllers, pools, gate=True)
    if not cpus:
        return list(argv), env, note
    runner = which("systemd-run")
    if not runner:
        return list(argv), env, "lease_weight: systemd-run not found; the proof run keeps every CPU"
    if not (has_bus(env) if bus is None else bus):
        return list(argv), env, "lease_weight: no user session bus; the proof run keeps every CPU"
    return _scope(runner, pool_slice, cpus, argv), env, None


def _scope(runner, options, props, argv):
    """The `systemd-run --user --scope` argv starting `argv` with `options` and one `-p` per property of `props`."""
    flags = [x for p in props for x in ("-p", p)]
    # `--expand-environment=no`: systemd-run otherwise expands `${...}` in the command (systemd 254+), corrupting a wrapped `sh -c` script.
    return [
        runner,
        "--user",
        "--scope",
        "--quiet",
        "--expand-environment=no",
        *options,
        *flags,
        *argv,
    ]


def finish(rc, cmd):
    """The exit code to hand back: a child killed by a signal (a negative rc, which `sys.exit` would wrap to 247 for SIGKILL) reads 128 + signal, 137 for SIGKILL, with one stderr line so a kill never looks like a failed check."""
    if rc < 0:
        sig = -rc
        name = "SIGKILL" if sig == 9 else "signal %d" % sig
        sys.stderr.write("lease_weight: %s killed by %s (rc %d)\n" % (cmd[0], name, 128 + sig))
        return 128 + sig
    return rc


def main(argv):
    args = argv[1:]
    heavy = bool(args) and args[0] == "--heavy"
    if heavy:
        args = args[1:]
    if len(args) < 2:
        sys.stderr.write("Usage: lease_weight.py [--heavy] <root> <command> [<args>...]\n")
        return 2
    root = pathlib.Path(args[0]).resolve()
    scope = capped_scope()
    try:
        pools = core_pools(os.environ)
        cmd, env, note = plan(
            args[1:],
            root,
            dict(os.environ),
            shutil.which,
            delegated_controllers(),
            mem_total_bytes(),
            heavy=heavy,
            scoped=scope,
            pools=pools,
            capacity=host_capacity(pools),
        )
    except ValueError as exc:
        sys.stderr.write("lease_weight: %s\n" % exc)
        return 2
    if note:
        sys.stderr.write(note + "\n")
    if any(a.startswith("--slice=") for a in cmd):
        for set_weight in slice_weights(env, shutil.which):
            try:
                done = subprocess.run(set_weight, env=env, check=False).returncode == 0
            except OSError:
                done = False
            if not done:
                sys.stderr.write(
                    "lease_weight: could not set %s of %s; the run starts at the present weight\n"
                    % (set_weight[5], set_weight[4])
                )
    weigh = nested_weight(args[1:], root, scope, shutil.which)
    if weigh:
        try:
            lowered = subprocess.run(weigh, env=env, check=False).returncode == 0
        except OSError:
            lowered = False
        if not lowered:
            sys.stderr.write(
                "lease_weight: could not lower %s to %s; running at its weight\n"
                % (weigh[4], weigh[5])
            )
    try:
        return finish(subprocess.run(cmd, env=env, check=False).returncode, cmd)
    except OSError as exc:
        sys.stderr.write(f"lease_weight: cannot run {cmd[0]}: {exc}\n")
        return 127
    except KeyboardInterrupt:
        return 130


if __name__ == "__main__":
    sys.exit(main(sys.argv))
