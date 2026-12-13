"""Confine the tmux pane scopes, and everything their shells start, to the efficient cores.

    python3 .ci/rediacc_ci/dev/pane_scope.py              the pane this runs in
    python3 .ci/rediacc_ci/dev/pane_scope.py --pid <pid>  the pane holding <pid> (a tmux hook)
    python3 .ci/rediacc_ci/dev/pane_scope.py --all        every tmux pane under the user manager
    python3 .ci/rediacc_ci/dev/pane_scope.py --tmux-hooks the tmux.conf lines that confine each new pane

WHY. The core split of agent/plans/PLAN-local-load-github-feed.md R2: the agent panes and what they start run on the efficient cores (16-23 on the i9-12900), and the CI run, lease writers, proof builds and the VMs on the performance threads (0-15). `lease_weight.py` places every scope it makes in the heavy pool (`rediacc-heavy.slice`, module docstring CORE SPLIT); this module is the other half.

HOW PANES START. tmux 3.x built with systemd support moves each new pane's first process into its own transient scope, `tmux-spawn-<uuid>.scope`, in the slice of the tmux server (`app.slice` here, read from `/proc/self/cgroup` on 2026-12-09); no tmux option and no run.sh entry makes it. So the pane pool is set per scope, `systemctl --user set-property --runtime tmux-spawn-<uuid>.scope AllowedCPUs=<pane>`, which writes no unit file and ends with the pane. Every process the pane starts inherits it; a `systemd-run --user --scope` run (lease_weight.py) leaves the pane's cgroup for the heavy pool. New panes are confined by the tmux hooks `--tmux-hooks` prints (one `run-shell -b` per new pane), which belong in the operator's tmux.conf with the host steps of box LG3; `--all` confines the panes that exist.

FALLBACK. `AllowedCPUs` takes effect only once the user manager delegates the cpuset controller (box LG3, docs/workstation-resources.md). Until `cpuset` appears in its `cgroup.controllers`, nothing is changed and one stderr line says cpuset is not delegated, exit 0. A host with no core split (`lease_weight.core_pools` is None) and a process outside any tmux pane get one line each too, exit 0. A `systemctl` that fails is named with its exit code, and the run exits 1.
"""

from __future__ import annotations

import importlib.util
import os
import pathlib
import re
import shlex
import subprocess
import sys

try:
    from rediacc_ci.dev import lease_weight as lw
except ImportError:
    # Run as a script from a tmux hook: `.ci` is not on the path, so put it there.
    _SPEC = importlib.util.spec_from_file_location(
        "_rediacc_paths", pathlib.Path(__file__).resolve().parents[1] / "paths.py"
    )
    if _SPEC is None or _SPEC.loader is None:
        raise ImportError("cannot load the bootstrap module") from None
    _PATHS = importlib.util.module_from_spec(_SPEC)
    _SPEC.loader.exec_module(_PATHS)
    _PATHS.on_sys_path(pathlib.Path(__file__).resolve().parents[2])
    from rediacc_ci.dev import lease_weight as lw

PANE_SCOPE = re.compile(r"^tmux-spawn-[0-9a-f-]+\.scope$")
TMUX_EVENTS = ("after-new-session", "after-new-window", "after-split-window")
NO_CPUSET = (
    "pane_scope: cpuset not delegated to the user manager; the panes keep every CPU instead of the pane pool %s"
    " (docs/workstation-resources.md names the drop-in)"
)


def pane_scope(proc_cgroup="/proc/self/cgroup"):
    """The `tmux-spawn-<uuid>.scope` unit the process of `proc_cgroup` runs in, None outside a tmux pane or when unreadable."""
    try:
        lines = pathlib.Path(proc_cgroup).read_text(encoding="utf-8").splitlines()
    except OSError:
        return None
    path = next((ln.split(":", 2)[2] for ln in lines if ln.startswith("0::")), "")
    return next((p for p in path.split("/") if PANE_SCOPE.match(p)), None)


def all_pane_scopes(user_dir=None):
    """Every `tmux-spawn-<uuid>.scope` in a slice directly under the user manager's cgroup, sorted."""
    root = pathlib.Path(user_dir or lw.user_cgroup_dir())
    return sorted(d.name for d in root.glob("*.slice/*.scope") if PANE_SCOPE.match(d.name))


def confine(scopes, controllers, pools):
    """(the `systemctl` argv per scope, note): one `set-property --runtime <scope> AllowedCPUs=<pane>` per scope when `pools` is known and cpuset is delegated, else none and the one line saying why."""
    if pools is None:
        return (
            [],
            "pane_scope: this host has no core split (one core type); the panes keep every CPU",
        )
    if "cpuset" not in controllers:
        return [], NO_CPUSET % pools.pane
    if not scopes:
        return [], "pane_scope: no tmux pane scope found; nothing to confine"
    allowed = "AllowedCPUs=" + pools.pane
    return [["systemctl", "--user", "set-property", "--runtime", s, allowed] for s in scopes], None


def tmux_hooks(script):
    """The tmux.conf lines that confine each new pane by its first process (`#{pane_pid}`)."""
    run = "python3 %s --pid #{pane_pid}" % shlex.quote(str(script))
    return ["set-hook -ga %s 'run-shell -b \"%s\"'" % (event, run) for event in TMUX_EVENTS]


def _scopes(args):
    if args == ["--all"]:
        return all_pane_scopes()
    if args[:1] == ["--pid"] and len(args) == 2 and args[1].isdigit():
        scope = pane_scope("/proc/%s/cgroup" % args[1])
    elif not args:
        scope = pane_scope()
    else:
        raise ValueError("unknown arguments: %s" % " ".join(args))
    return [scope] if scope else []


def main(argv):
    args = argv[1:]
    if args == ["--tmux-hooks"]:
        print("\n".join(tmux_hooks(pathlib.Path(__file__).resolve())))
        return 0
    try:
        scopes = _scopes(args)
        pools = lw.core_pools(os.environ)
    except ValueError as exc:
        sys.stderr.write("pane_scope: %s\n" % exc)
        sys.stderr.write("Usage: pane_scope.py [--pid <pid> | --all | --tmux-hooks]\n")
        return 2
    commands, note = confine(scopes, lw.delegated_controllers(), pools)
    if note:
        sys.stderr.write(note + "\n")
    rc = 0
    for cmd in commands:
        done = subprocess.run(cmd, check=False)
        if done.returncode != 0:
            sys.stderr.write("pane_scope: %s exited %d\n" % (shlex.join(cmd), done.returncode))
            rc = 1
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv))
