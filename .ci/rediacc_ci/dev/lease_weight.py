"""Run a command from a lease root at low CPU weight.

    python3 lease_weight.py <root> <command> [<args>...]

WHY. Writers in leases, gates and a fleet `vm:check` share the same CPUs, and writers beside a fleet run made load 70-90 and false timeouts. A command started from a lease root (`.claude/worktrees/agent-*`) re-execs under `systemd-run --user --scope -p CPUWeight=20` with `VITEST_MAX_WORKERS=4`, so the fleet run keeps its share and the writers keep landing. The main checkout, the proof tree, the landing tree and `vm:check` keep full weight. When `systemd-run` is missing or the cpu controller is not delegated to the user manager, the command runs unwrapped at full CPU weight, still with the worker cap, and one line on stderr says why and names the cap.
"""

from __future__ import annotations

import os
import pathlib
import shutil
import subprocess
import sys

WEIGHT = "CPUWeight=20"
WORKERS = "4"
MARK = "REDIACC_LEASE_WEIGHTED"
UNWEIGHTED_VERBS = ("vm:check", "vm")


def is_lease_root(root):
    """True when `root` is a lease tree: `.claude/worktrees/agent-<id>`."""
    parts = pathlib.PurePath(root).parts
    return any(
        parts[i] == ".claude" and parts[i + 1] == "worktrees" and parts[i + 2].startswith("agent-")
        for i in range(len(parts) - 2)
    )


def cpu_controllers_file():
    uid = os.getuid()
    return pathlib.Path(
        f"/sys/fs/cgroup/user.slice/user-{uid}.slice/user@{uid}.service/cgroup.controllers"
    )


def cpu_delegated(path=None):
    """True when the user manager's cgroup lists the cpu controller."""
    try:
        return "cpu" in (path or cpu_controllers_file()).read_text(encoding="utf-8").split()
    except OSError:
        return False


def has_bus(env):
    """True when `systemd-run --user` can reach the user manager: systemd-run reads `$XDG_RUNTIME_DIR/bus`, so a runtime directory without that socket cannot be used whatever DBUS_SESSION_BUS_ADDRESS says."""
    run = env.get("XDG_RUNTIME_DIR")
    return bool(run) and (pathlib.Path(run) / "bus").is_socket()


def plan(argv, root, env, which, delegated, is_lease=is_lease_root, bus=None):
    """The (argv, env, note) to run: wrapped in a low-weight scope from a lease root, unchanged elsewhere. `note` is the one stderr line of a fallback, else None."""
    env = dict(env)
    if env.get(MARK) or not is_lease(root) or any(a in UNWEIGHTED_VERBS for a in argv[1:2]):
        return list(argv), env, None
    env[MARK] = "1"
    env.setdefault("VITEST_MAX_WORKERS", WORKERS)
    tail = (
        "; running at full CPU weight, VITEST_MAX_WORKERS=%s still applies"
        % env["VITEST_MAX_WORKERS"]
    )
    runner = which("systemd-run")
    if not runner:
        return list(argv), env, "lease_weight: systemd-run not found" + tail
    if not delegated:
        return (
            list(argv),
            env,
            "lease_weight: cpu controller not delegated to the user manager" + tail,
        )
    if not (has_bus(env) if bus is None else bus):
        return list(argv), env, "lease_weight: no user session bus" + tail
    return [runner, "--user", "--scope", "-p", WEIGHT, *argv], env, None


def main(argv):
    if len(argv) < 3:
        sys.stderr.write("Usage: lease_weight.py <root> <command> [<args>...]\n")
        return 2
    cmd, env, note = plan(
        argv[2:], pathlib.Path(argv[1]), dict(os.environ), shutil.which, cpu_delegated()
    )
    if note:
        sys.stderr.write(note + "\n")
    try:
        return subprocess.run(cmd, env=env, check=False).returncode
    except OSError as exc:
        sys.stderr.write(f"lease_weight: cannot run {cmd[0]}: {exc}\n")
        return 127


if __name__ == "__main__":
    sys.exit(main(sys.argv))
