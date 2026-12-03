"""`lease_weight.py`: commands started from a lease root re-exec under a low CPU weight."""

from __future__ import annotations

import pathlib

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


def test_a_runtime_dir_without_a_bus_socket_falls_back(tmp_path):
    assert not lw.has_bus({"XDG_RUNTIME_DIR": str(tmp_path)})
    (tmp_path / "bus").write_text("", encoding="utf-8")
    assert lw.has_bus({"XDG_RUNTIME_DIR": str(tmp_path)})
