"""`lease_weight.py`: commands started from a lease root re-exec under a low CPU weight."""

from __future__ import annotations

import os
import pathlib
import shutil
import socket
import subprocess
import tempfile

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import lease_weight as lw

BUS = {}
LEASE = pathlib.Path("/repo/.claude/worktrees/agent-abc123")
CMD = ["/repo/.claude/worktrees/agent-abc123/run.sh", "worktree", "leases"]


def _which(found):
    return lambda _name: "/usr/bin/systemd-run" if found else None


def test_lease_root_detection():
    assert lw.is_lease_root(LEASE)
    assert not lw.is_lease_root(pathlib.Path("/repo"))
    assert not lw.is_lease_root(pathlib.Path("/home/developer/console-proof"))
    assert not lw.is_lease_root(pathlib.Path("/home/developer/console-landing"))
    assert not lw.is_lease_root(pathlib.Path("/repo/.claude/worktrees"))


def test_lease_root_is_wrapped_in_a_low_weight_scope():
    argv, env, note = lw.plan(CMD, LEASE, BUS, _which(True), True, bus=True)
    assert argv[:4] == ["/usr/bin/systemd-run", "--user", "--scope", "-p"]
    assert argv[4] == "CPUWeight=20"
    assert argv[-3:] == CMD
    assert env["VITEST_MAX_WORKERS"] == "4"
    assert env[lw.MARK] == "1"
    assert note is None


def test_control_with_lease_detection_off_the_first_case_fails():
    argv, env, _ = lw.plan(
        CMD, LEASE, BUS, _which(True), True, is_lease=lambda _root: False, bus=True
    )
    assert argv == CMD
    assert "VITEST_MAX_WORKERS" not in env


def test_main_checkout_and_proof_tree_are_unchanged():
    for root in (pathlib.Path("/repo"), pathlib.Path("/home/developer/console-proof")):
        argv, env, note = lw.plan(CMD, root, {"A": "b"}, _which(True), True)
        assert argv == CMD
        assert env == {"A": "b"}
        assert note is None


def test_vm_check_and_an_already_weighted_run_are_unchanged():
    argv, _, _ = lw.plan(["run.sh", "vm:check"], LEASE, BUS, _which(True), True, bus=True)
    assert argv == ["run.sh", "vm:check"]
    argv, _, _ = lw.plan(CMD, LEASE, {**BUS, lw.MARK: "1"}, _which(True), True, bus=True)
    assert argv == CMD


def test_a_caller_set_worker_count_is_kept():
    _, env, _ = lw.plan(
        CMD, LEASE, {**BUS, "VITEST_MAX_WORKERS": "2"}, _which(True), True, bus=True
    )
    assert env["VITEST_MAX_WORKERS"] == "2"


def test_missing_systemd_run_falls_back_with_one_line():
    argv, env, note = lw.plan(CMD, LEASE, BUS, _which(False), True, bus=True)
    assert argv == CMD
    assert env["VITEST_MAX_WORKERS"] == "4"
    assert note.count("\n") == 0
    assert "systemd-run" in note


def test_undelegated_cpu_controller_falls_back_with_one_line():
    argv, _, note = lw.plan(CMD, LEASE, BUS, _which(True), False, bus=True)
    assert argv == CMD
    assert note.count("\n") == 0
    assert "cpu controller" in note


def test_cpu_delegated_reads_the_controllers_file(tmp_path):
    f = tmp_path / "cgroup.controllers"
    f.write_text("memory pids\n", encoding="utf-8")
    assert not lw.cpu_delegated(f)
    f.write_text("cpu memory pids\n", encoding="utf-8")
    assert lw.cpu_delegated(f)
    assert not lw.cpu_delegated(tmp_path / "missing")


def test_no_user_session_bus_falls_back_with_one_line():
    argv, env, note = lw.plan(CMD, LEASE, {}, _which(True), True, bus=False)
    assert argv == CMD
    assert env["VITEST_MAX_WORKERS"] == "4"
    assert note.count("\n") == 0
    assert "session bus" in note


def test_a_runtime_dir_without_a_bus_socket_falls_back():
    """Review bb0c83a3.4: a regular file named `bus` is no socket systemd-run can reach; a real one is the control. A short /tmp directory, since a unix socket path is capped near 108 bytes."""
    run = tempfile.mkdtemp(prefix="lw-", dir="/tmp")
    try:
        env = {"XDG_RUNTIME_DIR": run}
        assert not lw.has_bus(env)
        bus = pathlib.Path(run) / "bus"
        bus.write_text("", encoding="utf-8")
        assert not lw.has_bus(env), "a regular file is no bus socket"
        bus.unlink()
        with socket.socket(socket.AF_UNIX) as sock:
            sock.bind(str(bus))
            assert lw.has_bus(env)
    finally:
        shutil.rmtree(run, ignore_errors=True)


def test_every_fallback_note_names_the_worker_cap_it_still_applies():
    """Review bb0c83a3.1: a fallback runs at full CPU weight but keeps VITEST_MAX_WORKERS, and its one line says both."""
    cases = [
        lw.plan(CMD, LEASE, BUS, _which(False), True, bus=True),
        lw.plan(CMD, LEASE, BUS, _which(True), False, bus=True),
        lw.plan(CMD, LEASE, BUS, _which(True), True, bus=False),
        lw.plan(CMD, LEASE, {**BUS, "VITEST_MAX_WORKERS": "2"}, _which(False), True, bus=True),
    ]
    for _argv, env, note in cases:
        assert note is not None
        assert "full CPU weight" in note, note
        assert "VITEST_MAX_WORKERS=%s" % env["VITEST_MAX_WORKERS"] in note, note


# --------------------------------------------------------------------------- run.sh's re-exec (review bb0c83a3.3)

STUB_WEIGHT = "import sys\nprint('WEIGHTED ' + ' '.join(sys.argv[1:]))\n"
STUB_ROUTER = "import sys\nprint('ROUTED ' + ' '.join(sys.argv[1:]))\n"


def _tree(where):
    """A copy of the real run.sh with stub `lease_weight.py` and `rediacc_ci` router beside it, so the case reads which way run.sh's own condition sends a verb."""
    where.mkdir(parents=True)
    shutil.copy2(paths.repo_root() / "run.sh", where / "run.sh")
    pkg = where / ".ci" / "rediacc_ci"
    (pkg / "dev").mkdir(parents=True)
    (pkg / "__init__.py").write_text("", encoding="utf-8")
    (pkg / "__main__.py").write_text(STUB_ROUTER, encoding="utf-8")
    (pkg / "dev" / "lease_weight.py").write_text(STUB_WEIGHT, encoding="utf-8")
    return where


def _run(tree, *args, env=None):
    base = {k: v for k, v in os.environ.items() if k not in (lw.MARK, "PYTHONPATH")}
    proc = subprocess.run(
        ["bash", str(tree / "run.sh"), *args],
        capture_output=True,
        text=True,
        check=False,
        env={**base, **(env or {})},
    )
    assert proc.returncode == 0, proc.stderr
    return proc.stdout.strip()


@pytest.mark.skipif(shutil.which("python3") is None, reason="run.sh's re-exec needs python3")
def test_run_sh_reexecs_a_lease_root_once_and_nothing_else(tmp_path):
    lease = _tree(tmp_path / "repo" / ".claude" / "worktrees" / "agent-abc")
    out = _run(lease, "worktree", "leases")
    assert out == "WEIGHTED %s %s worktree leases" % (lease, lease / "run.sh"), out
    assert _run(lease, "worktree", "leases", env={lw.MARK: "1"}) == "ROUTED worktree leases"
    main = _tree(tmp_path / "main")
    assert _run(main, "worktree", "leases") == "ROUTED worktree leases"
    other = _tree(tmp_path / "repo" / ".claude" / "worktrees" / "landing")
    assert _run(other, "worktree", "leases") == "ROUTED worktree leases"
