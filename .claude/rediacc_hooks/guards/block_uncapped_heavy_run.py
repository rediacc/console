"""Refuse a heavy run (vitest, pytest, tsc, esbuild, `astro build`, a gate or test npm script, `tsx scripts/gates/...`) that would run outside a memory-capped scope, and name the wrapped form.

WHY (2026-12-09, PR-TASK a43284ad). Agent shells run inside the terminal pane's own scope (`tmux-spawn-*.scope`), which carries no memory cap and, since the oomd cascade of that morning, `ManagedOOMPreference=avoid`. The orchestrating session's pane peaked at 50.9 GiB and two others at 26.3 and 10.9 GiB, because `npx vitest`, `pytest`, `npx tsc` and `npm run <gate>` started by writers and the lead ran there, uncapped, from the main checkout, the proof tree and leases alike (docs/workstation-resources.md). `lease_weight.py --heavy` puts a run inside a `run-*.scope` with `MemoryMax`, `MemorySwapMax` and its own systemd-oomd pressure policy, so a runaway dies inside its own scope instead of taking the desktop with it.

WHAT IS READ. Every command bash would run (`shellscan.every_run`: behind prefixes such as `timeout`, `env`, `nice`, `sudo`, inside `bash -c`, `eval` and a substitution, and the command `npx` or `npm exec` starts) is asked `lease_weight.heavy_reason`, the predicate the wrapper shares. A heavy run is refused when this shell is not already inside a capped `run-*.scope` (`lease_weight.in_capped_scope`, from `/proc/self/cgroup`) and the wrapper could cap it here (`lease_weight.cap_blocker` is None: systemd-run, a delegated memory controller, a user bus and a known MemTotal). Where no cap can be made (CI, a container, a host without a user manager) the guard allows, since the wrapper would run the command unscoped anyway.

WHAT PASSES. Light commands (git, grep, the worklist and land tools, a short python script, `--version` and `--help` asks), `npm run ci` and `npm run ci:quick` (their package.json body wraps itself), `vm` and `vm:check`, and any command already handed to the wrapper: `python3 <root>/.ci/rediacc_ci/dev/lease_weight.py --heavy <root> <command>` starts the heavy command as its own argv, which the walk does not open.

RESIDUE: a heavy tool reached through a script file, a Makefile or an npm script with an unrelated name is not read; `go test` is not counted heavy.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`); `test-block_uncapped_heavy_run.py` beside it is its suite, and its DEFECT is planted there.
"""

import os
import shlex
import shutil
import sys

from rediacc_hooks import hookio, shellscan, syspath
from rediacc_hooks.guards import tables

__getattr__ = tables("block_uncapped_heavy_run", "EDGE_CASES", "ENVS", "FIXTURES", "WORLD")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 78

# The heavy question is the whole guard: with it gone no run is refused.
DEFECT = (
    "        reason = lw.heavy_reason(one.name, list(one.argv), where)",
    "        reason = None",
)

# A test world names a probe directory instead of the live cgroup and host: `proc-self-cgroup`, a `sys-fs-cgroup` tree, and an `available` file when a cap can be made. Honoured only outside the live chain (`_live_chain`): an env var pointed at a crafted "capped" directory must not admit every heavy run (review 51ecdb82.1).
PROBE_ENV = "REDIACC_CAP_PROBE_ROOT"
# The one argv the hook wiring starts the dispatcher with (`lifecycle.PATTERNS`: `dispatch.py --chain <chain>`, as its own process or through `runpy` in the runner).
LIVE_ENTRY = "--chain"
LAUNCHERS = ("npx", "npm")

MESSAGE = (
    "BLOCKED: `%s` is a heavy run (%s), and this shell is not inside a memory-capped scope.\n"
    "\n"
    "Agent shells run in the terminal pane's scope, which has no memory cap; on 2026-12-09 heavy\n"
    "runs there pushed one pane to 50.9 GiB (docs/workstation-resources.md). Run it inside its own\n"
    "capped scope instead (MemoryMax, MemorySwapMax and its own systemd-oomd policy):\n"
    "\n"
    "  %s\n"
    "\n"
    "Inside a compound command, wrap that one run in place. `npm run ci` and `npm run ci:quick`\n"
    "wrap themselves; `vm` and `vm:check` are never refused.\n"
)


def _live_chain():
    """True inside the live hook: the dispatcher started as `dispatch.py --chain`. The guard's suite and the golden differential call it as one guard (`dispatch.py <stem>`, `dispatch.run_one`), never through the chain."""
    return sys.argv[1:2] == [LIVE_ENTRY]


def _probe(lw):
    """(capped, blocker): is this shell already inside a capped scope, and why no cap could be made (None when one can). The live chain always reads the real cgroup and host."""
    root = None if _live_chain() else os.environ.get(PROBE_ENV)
    if root:
        capped = lw.in_capped_scope(
            os.path.join(root, "proc-self-cgroup"), os.path.join(root, "sys-fs-cgroup")
        )
        available = os.path.exists(os.path.join(root, "available"))
        return capped, None if available else "probe: no cap available"
    blocker = lw.cap_blocker(
        dict(os.environ), shutil.which, lw.delegated_controllers(), lw.mem_total_bytes()
    )
    return lw.in_capped_scope(), blocker


WRAPPER = os.path.join(".ci", "rediacc_ci", "dev", "lease_weight.py")


def _tree_root(directory, fallback):
    """The checkout holding `directory` whose wrapper exists (the nearest parent with WRAPPER), else the nearest parent with a `.git`, else `fallback`.

    A submodule's root holds a `.git` but no `.ci`, so stopping at the first `.git` pasted a wrapper path that does not exist (2026-12-10, from private/account/web).
    """
    here = os.path.abspath(directory)
    first_git = None
    while True:
        if os.path.exists(os.path.join(here, WRAPPER)):
            return here
        if first_git is None and os.path.exists(os.path.join(here, ".git")):
            first_git = here
        parent = os.path.dirname(here)
        if parent == here:
            return first_git or fallback
        here = parent


def run(ev):
    cmd = ev.raw("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    lw = syspath.import_from_ci("rediacc_ci.dev.lease_weight")
    cwd = ev.field("cwd") or ev.cwd
    probed = None
    prev = None
    for one in shellscan.every_run(cmd):
        launcher, prev = prev, one
        where = os.path.join(cwd, one.cwd) if getattr(one, "cwd", None) else cwd
        reason = lw.heavy_reason(one.name, list(one.argv), where)
        if not reason:
            continue
        if probed is None:
            probed = _probe(lw)
        capped, blocker = probed
        if capped or blocker:
            return hookio.ALLOW
        root = _tree_root(where, ev.project_dir or cwd)
        words = [one.name, *one.argv]
        # `npx vitest` is listed as the npx run, then the vitest run it starts: the paste-ready form keeps the launcher, which is what finds the tool.
        if launcher is not None and launcher.name.rsplit("/", 1)[-1] in LAUNCHERS:
            outer = [launcher.name, *launcher.argv]
            if outer[len(outer) - len(words) :] == words:
                words = outer
        ev.warn(MESSAGE % (shlex.join(words), reason, lw.capped_form(root, words)))
        return hookio.DENY
    return hookio.ALLOW
