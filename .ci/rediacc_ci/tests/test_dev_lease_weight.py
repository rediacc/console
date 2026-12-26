"""`lease_weight.py`: lease roots and heavy runs re-exec inside one memory-capped user scope."""

from __future__ import annotations

import json
import os
import pathlib
import shutil
import socket
import subprocess
import tempfile
from typing import Any

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import lease_weight as lw

BUS: dict[Any, Any] = {}
LEASE = pathlib.Path("/repo/.claude/worktrees/d778be9d-260")
CMD = ["/repo/.claude/worktrees/d778be9d-260/run.sh", "worktree", "leases"]
ALL = frozenset({"cpu", "memory", "pids"})
GIB = 1024**3
# A fake 64 GiB host: 40% / 6.25% of 65536 MiB, then the scope's own oomd policy.
FAKE_TOTAL = 64 * GIB
OOMD = [
    "ManagedOOMMemoryPressure=kill",
    "ManagedOOMMemoryPressureLimit=50%",
    "ManagedOOMMemoryPressureDurationSec=15s",
]
FAKE_LIMITS = ["MemoryMax=26214M", "MemorySwapMax=4096M", *OOMD]
# The floor of the scope's own oomd kill (operator ruling ASKED:2026-12-20T06:02Z, #2cc3cf80): at 20% for 10 s oomd killed light runs on a loaded host.
PRESSURE_FLOOR_PERCENT = 50
PRESSURE_FLOOR_SECONDS = 15


def _which(found):
    return lambda _name: "/usr/bin/systemd-run" if found else None


def _plan(argv=CMD, root=LEASE, env=BUS, found=True, controllers=ALL, total=FAKE_TOTAL, **kw):
    kw.setdefault("bus", True)
    return lw.plan(argv, root, env, _which(found), controllers, total, **kw)


def _props(argv):
    """The `-p` values of a scope argv, in order."""
    return [argv[i + 1] for i, a in enumerate(argv) if a == "-p"]


def test_lease_root_detection():
    assert lw.is_lease_root(LEASE)
    assert lw.is_lease_root(pathlib.Path("/repo/.claude/worktrees/agent-abc123"))
    assert not lw.is_lease_root(pathlib.Path("/repo"))
    assert not lw.is_lease_root(pathlib.Path("/home/developer/console-proof"))
    assert not lw.is_lease_root(pathlib.Path("/home/developer/console-landing"))
    assert not lw.is_lease_root(pathlib.Path("/repo/.claude/worktrees"))
    assert not lw.is_lease_root(pathlib.Path("/repo/.claude/worktrees/landing"))
    assert not lw.is_lease_root(pathlib.Path("/repo/.claude/worktrees/d778be9d-260/packages"))


def test_lease_root_is_wrapped_in_one_low_weight_memory_capped_scope():
    argv, env, note = _plan()
    assert argv[:4] == ["/usr/bin/systemd-run", "--user", "--scope", "--quiet"]
    assert _props(argv) == ["CPUWeight=20", *FAKE_LIMITS]
    assert argv[-3:] == CMD
    assert env["VITEST_MAX_WORKERS"] == "4"
    assert env[lw.MARK] == "1"
    assert note is None


def test_limits_scale_with_memtotal():
    """The limits follow MemTotal, not a constant: a 16 GiB host gets a quarter of the 64 GiB figures."""
    argv, _, _ = _plan(total=16 * GIB)
    assert _props(argv)[1:] == ["MemoryMax=6553M", "MemorySwapMax=1024M", *OOMD]


def test_heavy_run_from_the_main_checkout_gets_memory_limits_only():
    argv, env, note = _plan(
        ["sh", "-c", "tsx run.ts"], pathlib.Path("/repo"), {"A": "b"}, heavy=True
    )
    assert _props(argv) == FAKE_LIMITS
    assert argv[-3:] == ["sh", "-c", "tsx run.ts"]
    assert "VITEST_MAX_WORKERS" not in env
    assert env[lw.MARK] == "1"
    assert note is None


def test_heavy_run_with_the_cpu_weight_env_carries_it():
    argv, _, _ = _plan(
        ["sh", "-c", "tsx run.ts"],
        pathlib.Path("/repo"),
        {"A": "b", "REDIACC_SCOPE_CPU_WEIGHT": "1000"},
        heavy=True,
    )
    assert _props(argv) == ["CPUWeight=1000", *FAKE_LIMITS]


@pytest.mark.parametrize("bad", ["0", "10001", "-5", "abc", "1.5", "1e3"])
def test_an_invalid_cpu_weight_is_refused_by_name(bad):
    with pytest.raises(ValueError, match="REDIACC_SCOPE_CPU_WEIGHT"):
        _plan(
            ["sh", "-c", "x"], pathlib.Path("/repo"), {"REDIACC_SCOPE_CPU_WEIGHT": bad}, heavy=True
        )


def test_a_lease_run_keeps_weight_20_whatever_the_env_says():
    argv, _, _ = _plan(env={**BUS, "REDIACC_SCOPE_CPU_WEIGHT": "1000"}, heavy=True)
    assert _props(argv)[0] == "CPUWeight=20"


def test_control_the_same_run_without_heavy_is_unchanged():
    argv, env, note = _plan(["sh", "-c", "tsx run.ts"], pathlib.Path("/repo"), {"A": "b"})
    assert argv == ["sh", "-c", "tsx run.ts"]
    assert env == {"A": "b"}
    assert note is None


def test_overrides_replace_the_derived_limits_one_by_one():
    env = {"REDIACC_SCOPE_MEMORY_MAX": "20G", "REDIACC_SCOPE_MEMORY_SWAP_MAX": "infinity"}
    argv, _, _ = _plan(env=env)
    assert _props(argv)[1:] == ["MemoryMax=20G", "MemorySwapMax=infinity", *OOMD]


def test_a_malformed_override_is_refused():
    with pytest.raises(ValueError, match="REDIACC_SCOPE_MEMORY_MAX"):
        _plan(env={"REDIACC_SCOPE_MEMORY_MAX": "20 GB"})


def test_unknown_memtotal_keeps_a_lease_scope_without_memory_limits_and_says_so():
    """Review 0b1a77bd.1: the memory guard no longer fails open silently."""
    argv, _, note = _plan(total=None)
    assert _props(argv) == ["CPUWeight=20"]
    assert note is not None
    assert "MemTotal unreadable" in note
    assert "no memory cap" in note


def test_unknown_memtotal_runs_a_heavy_run_unscoped_and_says_so():
    argv, env, note = _plan(
        ["sh", "-c", "x"], pathlib.Path("/repo"), {"A": "b"}, heavy=True, total=None
    )
    assert argv == ["sh", "-c", "x"]
    assert env[lw.MARK] == "1"
    assert "MemTotal unreadable" in note
    assert "unscoped" in note


def test_unknown_memtotal_with_an_override_is_silent():
    """Silent control: one override is a known limit, so the scope carries it and no line is printed."""
    argv, _, note = _plan(total=None, env={"REDIACC_SCOPE_MEMORY_MAX": "20G"})
    assert _props(argv) == ["CPUWeight=20", "MemoryMax=20G", *OOMD]
    assert note is None


def test_mem_total_reads_meminfo(tmp_path):
    f = tmp_path / "meminfo"
    f.write_text("MemTotal:       64091840 kB\nMemFree: 1 kB\n", encoding="utf-8")
    assert lw.mem_total_bytes(f) == 64091840 * 1024
    f.write_text("MemFree: 1 kB\n", encoding="utf-8")
    assert lw.mem_total_bytes(f) is None
    assert lw.mem_total_bytes(tmp_path / "missing") is None


def test_control_with_lease_detection_off_the_first_case_fails():
    argv, env, _ = _plan(is_lease=lambda _root: False)
    assert argv == CMD
    assert "VITEST_MAX_WORKERS" not in env


def test_main_checkout_and_proof_tree_are_unchanged():
    for root in (pathlib.Path("/repo"), pathlib.Path("/home/developer/console-proof")):
        argv, env, note = _plan(root=root, env={"A": "b"})
        assert argv == CMD
        assert env == {"A": "b"}
        assert note is None


def test_vm_check_and_an_already_scoped_run_are_unchanged():
    argv, _, _ = _plan(["run.sh", "vm:check"])
    assert argv == ["run.sh", "vm:check"]
    argv, env, _ = _plan(env={**BUS, lw.MARK: "1"})
    assert argv == CMD
    assert env["VITEST_MAX_WORKERS"] == "4", "a lease run inside a scope keeps the lease worker cap"
    argv, _, _ = _plan(env={lw.MARK: "1"}, heavy=True)
    assert argv == CMD, "a heavy entry inside a scope does not nest a second one"


def test_a_caller_set_worker_count_is_kept():
    _, env, _ = _plan(env={**BUS, "VITEST_MAX_WORKERS": "2"})
    assert env["VITEST_MAX_WORKERS"] == "2"


def test_missing_systemd_run_falls_back_with_one_line():
    argv, env, note = _plan(found=False)
    assert argv == CMD
    assert env["VITEST_MAX_WORKERS"] == "4"
    assert note.count("\n") == 0
    assert "systemd-run" in note


def test_heavy_fallback_runs_unscoped_with_one_line():
    for kw in ({"found": False}, {"bus": False}, {"controllers": frozenset({"cpu"})}):
        argv, env, note = _plan(["sh", "-c", "x"], pathlib.Path("/repo"), {}, heavy=True, **kw)
        assert argv == ["sh", "-c", "x"], kw
        assert note is not None, kw
        assert note.count("\n") == 0, kw
        assert "without a memory cap" in note, note
        assert "VITEST_MAX_WORKERS" not in env


def test_undelegated_controllers_fall_back_with_one_line():
    argv, _, note = _plan(controllers=frozenset({"memory"}))
    assert argv == CMD
    assert note.count("\n") == 0
    assert "cpu controller" in note
    argv, _, note = _plan(controllers=frozenset({"cpu"}))
    assert argv == CMD
    assert "memory controller" in note


def test_delegated_controllers_read_the_controllers_file(tmp_path):
    f = tmp_path / "cgroup.controllers"
    f.write_text("memory pids\n", encoding="utf-8")
    assert not lw.cpu_delegated(f)
    assert lw.delegated_controllers(f) == {"memory", "pids"}
    f.write_text("cpu memory pids\n", encoding="utf-8")
    assert lw.cpu_delegated(f)
    assert not lw.cpu_delegated(tmp_path / "missing")
    assert lw.delegated_controllers(tmp_path / "missing") == frozenset()


def test_no_user_session_bus_falls_back_with_one_line():
    argv, env, note = _plan(env={}, bus=False)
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


def test_every_lease_fallback_note_names_the_worker_cap_it_still_applies():
    """Review bb0c83a3.1: a fallback runs at full CPU weight but keeps VITEST_MAX_WORKERS, and its one line says both."""
    cases = [
        _plan(found=False),
        _plan(controllers=frozenset({"memory"})),
        _plan(bus=False),
        _plan(env={**BUS, "VITEST_MAX_WORKERS": "2"}, found=False),
    ]
    for _argv, env, note in cases:
        assert note is not None
        assert "full CPU weight" in note, note
        assert "VITEST_MAX_WORKERS=%s" % env["VITEST_MAX_WORKERS"] in note, note


def test_main_runs_the_fallback_unscoped_and_returns_the_exit_code(tmp_path, capfd, monkeypatch):
    """The real entry with no systemd-run on PATH: the command runs, its exit code comes back, and stderr holds exactly the one fallback line."""
    monkeypatch.setattr(lw.shutil, "which", lambda _n: None)
    monkeypatch.delenv(lw.MARK, raising=False)
    # The suite itself may run inside a capped scope (a landing check, a wrapped pytest), where main() never wraps.
    monkeypatch.setattr(lw, "capped_scope", lambda: None)
    rc = lw.main(["lease_weight.py", "--heavy", str(tmp_path), "sh", "-c", "exit 7"])
    assert rc == 7
    err = capfd.readouterr().err
    assert err.splitlines() == ["lease_weight: systemd-run not found; running without a memory cap"]


def test_main_refuses_a_malformed_override(tmp_path, capfd, monkeypatch):
    monkeypatch.setenv("REDIACC_SCOPE_MEMORY_MAX", "lots")
    monkeypatch.delenv(lw.MARK, raising=False)
    monkeypatch.setattr(lw, "capped_scope", lambda: None)
    assert lw.main(["lease_weight.py", "--heavy", str(tmp_path), "true"]) == 2
    assert "REDIACC_SCOPE_MEMORY_MAX" in capfd.readouterr().err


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
        cwd=tree,
        env={**base, **(env or {})},
    )
    assert proc.returncode == 0, proc.stderr
    return proc.stdout.strip()


def test_run_sh_reexecs_a_lease_root_once_and_nothing_else(tmp_path):
    lease = _tree(tmp_path / "repo" / ".claude" / "worktrees" / "abc-1")
    out = _run(lease, "worktree", "leases")
    assert out == "WEIGHTED %s %s worktree leases" % (lease, lease / "run.sh"), out
    assert _run(lease, "worktree", "leases", env={lw.MARK: "1"}) == "ROUTED worktree leases"
    main = _tree(tmp_path / "main")
    assert _run(main, "worktree", "leases") == "ROUTED worktree leases"
    other = _tree(tmp_path / "repo" / ".claude" / "worktrees" / "landing")
    assert _run(other, "worktree", "leases") == "ROUTED worktree leases"


def test_sigkill_reads_137_with_one_stderr_line(capsys):
    assert lw.finish(-9, ["vitest"]) == 137
    err = capsys.readouterr().err
    assert err.count("\n") == 1
    assert "SIGKILL" in err
    assert "vitest" in err


def test_ordinary_rc_passes_through_silently(capsys):
    assert lw.finish(3, ["x"]) == 3
    assert lw.finish(0, ["x"]) == 0
    assert capsys.readouterr().err == ""


def test_main_maps_a_killed_child_to_137(monkeypatch, capsys):
    monkeypatch.setattr(lw.subprocess, "run", lambda *a, **_k: subprocess.CompletedProcess(a, -9))
    assert lw.main(["lw", "/tmp/x", "true"]) == 137
    assert "137" in capsys.readouterr().err


def test_a_memory_capped_scope_never_asks_systemd_oomd_to_spare_it():
    """2026-12-09: with ManagedOOMPreference=avoid on the landing scope, systemd-oomd killed the operator's desktop app and the session bus instead; the check must stay an ordinary oomd candidate."""
    argv, _, _ = _plan()
    assert not any(p.startswith("ManagedOOMPreference") for p in _props(argv))
    argv, _, _ = _plan(total=None, env={})
    assert not any(p.startswith("ManagedOOMPreference") for p in _props(argv))


def test_no_scope_carries_a_memory_high_mark():
    """2026-12-09: a scope pinned at its MemoryHigh is throttled, the throttling counts as memory pressure for user@1000.service (77-90% some against oomd's 50% for 20 s), and oomd killed firefox, chromium, the desktop app and the session bus instead of the run. A runaway now meets MemoryMax and a cgroup-local OOM kill at once, with no long throttle."""
    for argv, _, _ in (
        _plan(),
        _plan(["sh", "-c", "x"], pathlib.Path("/repo"), {}, heavy=True),
        _plan(env={"REDIACC_SCOPE_MEMORY_HIGH": "20G"}),
    ):
        assert not any(p.startswith("MemoryHigh") for p in _props(argv)), argv
    assert all(name != "MemoryHigh" for name, _var, _f in lw.LIMIT_ENV)


def _below_pressure_floor(props):
    """True when the oomd policy among the `-p` values `props` kills at a pressure under PRESSURE_FLOOR_PERCENT or after less than PRESSURE_FLOOR_SECONDS."""
    policy = dict(p.split("=", 1) for p in props if p.startswith("ManagedOOMMemoryPressure"))
    assert policy["ManagedOOMMemoryPressure"] == "kill", props
    limit = int(policy["ManagedOOMMemoryPressureLimit"].removesuffix("%"))
    seconds = int(policy["ManagedOOMMemoryPressureDurationSec"].removesuffix("s"))
    return limit < PRESSURE_FLOOR_PERCENT or seconds < PRESSURE_FLOOR_SECONDS


def test_a_memory_capped_scope_kills_on_oomd_pressure_no_sooner_than_50_percent_for_30_s():
    """The scope carries its own oomd kill at 50% pressure for 15 s, so oomd kills a run whose own tasks stall on memory, and a light run on a loaded host rides out pressure it did not cause. At the earlier 20% for 10 s, 10 of the 13 scope kills between 2026-12-17T23:32Z and 2026-12-20T06:29Z were at 20-42% pressure, two of them `deploy_bench` runs (peak about 806 MB) at 41.59% and 33.12%, 33 and 34 s after their start at host load about 47 (#2cc3cf80). MemoryMax and MemorySwapMax still stop a runaway inside its own scope."""
    for argv, _, _ in (_plan(), _plan(["sh", "-c", "x"], pathlib.Path("/repo"), {}, heavy=True)):
        props = _props(argv)
        assert props[-3:] == OOMD, props
        assert not _below_pressure_floor(props), props
    assert (lw.OOMD_PRESSURE_LIMIT, lw.OOMD_PRESSURE_DURATION) == ("50%", "15s")


@pytest.mark.parametrize(
    ("limit", "duration"),
    [("20%", "10s"), ("49%", "15s"), ("50%", "14s"), ("20%", "15s"), ("50%", "10s")],
)
def test_an_oomd_kill_below_the_floor_fails_the_pin(monkeypatch, limit, duration):
    """Control: a scope planned with the 2026-12-19 policy (20% for 10 s), or one step under the floor in either value, fails the floor check, so the pin above cannot pass by construction."""
    tighter = (
        "ManagedOOMMemoryPressure=kill",
        "ManagedOOMMemoryPressureLimit=" + limit,
        "ManagedOOMMemoryPressureDurationSec=" + duration,
    )
    monkeypatch.setattr(lw, "OOMD", tighter)
    argv, _, _ = _plan()
    assert _props(argv)[-3:] == list(tighter)
    assert _below_pressure_floor(_props(argv))


# user@.service's own oomd policy on this host (Ubuntu's 10-oomd-user-service-defaults.conf: 50% for oomd.conf's default 20 s).
USER_MANAGER_PRESSURE_PERCENT = 50
USER_MANAGER_PRESSURE_SECONDS = 20


def test_the_scope_is_killed_before_the_user_manager_on_the_same_pressure():
    """Review 62e45207.1: at the same 50% limit the scope's duration stays strictly under user@.service's, so oomd sheds the heavy scope before the whole user manager (and the desktop under it)."""
    for argv, _, _ in (_plan(), _plan(["sh", "-c", "x"], pathlib.Path("/repo"), {}, heavy=True)):
        policy = dict(
            p.split("=", 1) for p in _props(argv) if p.startswith("ManagedOOMMemoryPressure")
        )
        assert (
            int(policy["ManagedOOMMemoryPressureLimit"].removesuffix("%"))
            >= USER_MANAGER_PRESSURE_PERCENT
        )
        assert (
            int(policy["ManagedOOMMemoryPressureDurationSec"].removesuffix("s"))
            < USER_MANAGER_PRESSURE_SECONDS
        )


def test_a_scope_without_a_memory_cap_carries_no_oomd_policy():
    """Control: a lease with MemTotal unreadable keeps its CPU-weight scope only; the pressure policy rides the memory cap."""
    argv, _, _ = _plan(total=None, env={})
    assert _props(argv) == ["CPUWeight=20"]


def test_run_sh_reexecs_a_proof_run_once_from_any_root(tmp_path):
    """A `worktree proof` run (the proof cycle's builds) joins the heavy pool through the wrapper, since the pane it starts from runs on the efficient cores (agent/plans/PLAN-local-load-github-feed.md R2)."""
    main = _tree(tmp_path / "main")
    out = _run(main, "worktree", "proof", "cycle")
    assert out == "WEIGHTED %s %s worktree proof cycle" % (main, main / "run.sh"), out
    placed = {lw.POOL_MARK: "1"}
    assert _run(main, "worktree", "proof", "cycle", env=placed) == "ROUTED worktree proof cycle"
    assert _run(main, "worktree", "proofs") == "ROUTED worktree proofs"


# --- heavy_reason gaps (finding #5fc80549): go, script files, oddly named npm scripts ---


@pytest.mark.parametrize(
    ("argv", "want"),
    [
        (["test", "./..."], "go test"),
        (["build", "./cmd/renet"], "go build"),
        (["vet", "./..."], "go vet"),
        (["version"], None),
        (["env", "GOPATH"], None),
        (["mod", "tidy"], None),
    ],
)
def test_go_compiles_and_tests_are_heavy(argv, want):
    assert lw.heavy_reason("go", argv) == want


def _script(tmp_path, name, body):
    path = tmp_path / name
    path.write_text(body, encoding="utf-8")
    return path


@pytest.mark.parametrize(
    ("body", "tool"),
    [
        ("#!/bin/bash\nset -e\npytest -q tests\n", "pytest"),
        ("echo hi\ncd x && npx vitest run\n", "vitest"),
        ("FOO=1 tsc --noEmit | tee out\n", "tsc"),
        ("timeout 60 go test ./...\n", "go test"),
    ],
)
def test_a_script_file_is_heavy_for_the_tool_it_runs(tmp_path, body, tool):
    _script(tmp_path, "x.sh", body)
    for name, args in (("bash", ["x.sh"]), ("sh", ["-e", "x.sh"]), (str(tmp_path / "x.sh"), [])):
        reason = lw.heavy_reason(name, args, str(tmp_path))
        assert reason, (name, reason)
        assert tool in reason, (name, reason)
        assert "x.sh" in reason, (name, reason)


@pytest.mark.parametrize(
    "body", ["echo pytest\n", "# vitest run\nls\n", "grep -n tsc file\n", "git status\n"]
)
def test_a_script_that_runs_nothing_heavy_stays_light(tmp_path, body):
    _script(tmp_path, "x.sh", body)
    assert lw.heavy_reason("bash", ["x.sh"], str(tmp_path)) is None
    assert lw.heavy_reason(str(tmp_path / "x.sh"), [], str(tmp_path)) is None


def test_unreadable_oversized_or_binary_scripts_are_light(tmp_path):
    """Unknowable means light, the guard's rule for anything it cannot read (it allows)."""
    assert lw.heavy_reason("bash", ["missing.sh"], str(tmp_path)) is None
    (tmp_path / "big.sh").write_text("#\n" * lw.READ_LIMIT + "pytest\n", encoding="utf-8")
    assert lw.heavy_reason("bash", ["big.sh"], str(tmp_path)) is None
    (tmp_path / "bin.sh").write_bytes(b"\xff\xfe\x00pytest")
    assert lw.heavy_reason("bash", ["bin.sh"], str(tmp_path)) is None


def test_a_script_calling_a_script_is_followed_and_a_loop_ends(tmp_path):
    _script(tmp_path, "outer.sh", "bash inner.sh\n")
    _script(tmp_path, "inner.sh", "pytest\n")
    assert "pytest" in lw.heavy_reason("bash", ["outer.sh"], str(tmp_path))
    _script(tmp_path, "loop.sh", "bash loop.sh\n")
    assert lw.heavy_reason("bash", ["loop.sh"], str(tmp_path)) is None


def test_an_oddly_named_npm_script_is_heavy_by_its_body(tmp_path):
    scripts = {
        "foo": "vitest run --config x",
        "bar": "npm run foo",
        "dev": "astro dev",
        "hello": "echo vitest",
        "ci": "python3 lease_weight.py --heavy . pytest",
    }
    (tmp_path / "package.json").write_text(json.dumps({"scripts": scripts}), encoding="utf-8")
    sub = tmp_path / "sub"
    sub.mkdir()
    assert lw.heavy_reason("npm", ["run", "foo"], str(tmp_path)) == "npm run foo (runs vitest)"
    assert "vitest" in lw.heavy_reason("npm", ["run", "bar"], str(sub))
    for light in ("dev", "hello", "ci", "nope"):
        assert lw.heavy_reason("npm", ["run", light], str(tmp_path)) is None, light
    assert lw.heavy_reason("npm", ["run", "foo"]) is None


def test_the_name_families_stay_heavy_without_a_package_json(tmp_path):
    assert lw.heavy_reason("npm", ["run", "check:x"], str(tmp_path)) == "npm run check:x"


def test_quoted_text_in_a_script_is_not_a_command(tmp_path):
    """`.ci/bootstrap.sh doctor` only reports: its `report_row pytest "... (pytest of unknown version ...)"` lines were read as a pytest run when a parenthesis ended a statement inside quotes."""
    body = 'report_row lease "-" "${Y}ABSENT (pytest ${v:-unknown} found)"\necho "a; pytest -q"\n'
    _script(tmp_path, "r.sh", body)
    assert lw.heavy_reason("bash", ["r.sh"], str(tmp_path)) is None
    _script(tmp_path, "s.sh", 'echo "(x)" && pytest -q\n')
    assert "pytest" in lw.heavy_reason("bash", ["s.sh"], str(tmp_path))


def test_the_bootstrap_doctor_report_is_light():
    root = pathlib.Path(__file__).resolve().parents[3]
    assert lw.heavy_reason(".ci/bootstrap.sh", ["doctor"], str(root)) is None
    assert lw.heavy_reason("bash", [".ci/bootstrap.sh", "doctor"], str(root)) is None


@pytest.mark.parametrize(
    ("line", "heavy"),
    [
        ("[ $# -gt 0 ] && pytest -q", True),
        ('pytest -q; echo "', True),
        ("echo ';' pytest -q", False),
        ('echo ";" pytest -q', False),
        ("echo hi # pytest -q", False),
        ("cd x&&npx vitest run", True),
        ("echo $(pytest -q)", True),
    ],
)
def test_script_lines_split_like_the_shell(tmp_path, line, heavy):
    """Review 579e078a.1/.2/.5: `$#` is no comment, an open quote keeps the statements before it, a quoted `;` splits nothing."""
    _script(tmp_path, "l.sh", line + "\n")
    assert bool(lw.heavy_reason("bash", ["l.sh"], str(tmp_path))) is heavy, line


@pytest.mark.parametrize(
    ("line", "heavy"),
    [
        ('echo "$(pytest -q)"', True),
        ('echo "`pytest -q`"', True),
        ('echo "a $(echo b) c"', False),
        ("echo '$(pytest -q)'", False),
        ("echo \"$(echo ')'; pytest -q)\"", True),
        ('echo "$(echo ")"; pytest -q)"', True),
        ('echo "$(echo $(echo x); pytest -q)"', True),
        ("echo \"`echo ')'; pytest -q`\"", True),
        ("echo \"$(echo ')' pytest)\"", False),
        ('echo "$(echo a) pytest -q"', False),
        ('echo "$(echo \\); pytest -q)"', True),
        ('echo "`echo \\`x\\`; pytest -q`"', True),
    ],
)
def test_a_substitution_inside_double_quotes_runs(tmp_path, line, heavy):
    """Review 6c80ccd9.1."""
    _script(tmp_path, "q.sh", line + "\n")
    assert bool(lw.heavy_reason("bash", ["q.sh"], str(tmp_path))) is heavy, line


FLOOR = ["npx", "tsx", "scripts/ci-runner/verify-changed.ts", "--changed", "--timeout", "1500"]


def test_a_floor_run_from_a_lease_gets_the_floor_weight_and_workers_sized_to_free_cores(
    monkeypatch,
):
    """#c92d436f: a writer's floor gets CPUWeight=200 (above a lease's 20, below ci:quick's 1000) and workers sized to the free cores."""
    monkeypatch.setenv("CI_RUNNER_CORES", "24")
    argv, env, _ = _plan(FLOOR, capacity=(16, 2.0))
    assert _props(argv) == ["CPUWeight=200", *FAKE_LIMITS]
    assert env["VITEST_MAX_WORKERS"] == "8"
    assert lw.WEIGHT == "CPUWeight=20"
    assert lw.FLOOR_WEIGHT < lw.QUICK_WEIGHT


def test_floor_workers_cap_follows_the_granted_cores(monkeypatch):
    assert lw.floor_workers(48, 0.0, 24) == 8
    assert lw.floor_workers(48, 0.0, 48) == 16
    assert lw.floor_workers(48, 0.0, 12) == 4
    monkeypatch.setenv("CI_RUNNER_CORES", "30")
    assert lw.floor_workers(48, 0.0) == 10


def test_floor_workers_never_drop_below_a_lease_nor_pass_half_the_cores():
    assert lw.floor_workers(16, 30.0, 24) == 4
    assert lw.floor_workers(16, 10.5, 24) == 5
    assert lw.floor_workers(16, 0.0, 24) == 8
    assert lw.floor_workers(24, 0.0, 24) == 8
    assert lw.floor_workers(6, 0.0, 24) == 4
    assert lw.cpu_count("0-15") == 16
    assert lw.cpu_count("0-3,8") == 5


def test_control_other_lease_runs_and_an_explicit_worker_cap_are_unchanged():
    argv, env, _ = _plan(capacity=(16, 0.0))
    assert _props(argv) == ["CPUWeight=20", *FAKE_LIMITS]
    assert env["VITEST_MAX_WORKERS"] == "4"
    _, env2, _ = _plan(FLOOR, env={**BUS, "VITEST_MAX_WORKERS": "2"}, capacity=(16, 0.0))
    assert env2["VITEST_MAX_WORKERS"] == "2"
    argv3, _, _ = _plan(FLOOR, root=pathlib.Path("/repo"), heavy=True, capacity=(16, 0.0))
    assert "CPUWeight=200" not in _props(argv3)


def test_the_trees_node_modules_bin_leads_the_path_of_a_wrapped_run(tmp_path):
    """A caller's PATH without the tree's tool dir still resolves `tsx` inside the scope (lease 1701: `Failed to find executable tsx`)."""
    bindir = tmp_path / "node_modules" / ".bin"
    bindir.mkdir(parents=True)
    argv = ["npx", "tsx", "x.ts"]
    _cmd, env, _note = _plan(argv, root=tmp_path, env={"PATH": "/usr/bin"}, heavy=True)
    assert env["PATH"].split(os.pathsep) == [str(bindir), "/usr/bin"]
    # already there: unchanged; no such directory: unchanged
    have = {"PATH": "%s%s/usr/bin" % (bindir, os.pathsep)}
    assert _plan(argv, root=tmp_path, env=have, heavy=True)[1]["PATH"] == have["PATH"]
    assert (
        _plan(argv, root=tmp_path / "none", env={"PATH": "/usr/bin"}, heavy=True)[1]["PATH"]
        == "/usr/bin"
    )


def test_an_unreadable_load_average_does_not_raise_the_floor_to_its_maximum(monkeypatch):
    def broken():
        raise OSError("no loadavg")

    monkeypatch.setattr(lw.os, "getloadavg", broken)
    monkeypatch.setattr(lw.os, "cpu_count", lambda: 24)
    cores, load = lw.host_capacity(None)
    assert cores == 24
    assert lw.floor_workers(cores, load) == int(lw.WORKERS)
