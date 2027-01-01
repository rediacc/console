"""`pane_scope.py`: the tmux pane scopes, and everything their shells start, run on the efficient cores (agent/plans/PLAN-local-load-github-feed.md R2, box LG4)."""

from __future__ import annotations

import subprocess
from typing import Any, cast

import pytest

from rediacc_ci.dev import lease_weight as lw
from rediacc_ci.dev import pane_scope as ps

POOLS = lw.Pools(heavy="0-15", pane="16-23")
CPUSET = frozenset({"cpu", "memory", "pids", "cpuset"})
NO_CPUSET = frozenset({"cpu", "memory", "pids"})
USER = "/user.slice/user-1000.slice/user@1000.service"
PANE = "tmux-spawn-6cee37e2-1610-4f19-9c1d-3a0356fbeaec.scope"


def _proc(tmp_path, path):
    proc = tmp_path / "cgroup"
    proc.write_text("0::%s\n" % path)
    return proc


def test_a_tmux_pane_scope_is_read_from_its_proc_cgroup(tmp_path):
    assert ps.pane_scope(_proc(tmp_path, USER + "/app.slice/" + PANE)) == PANE


@pytest.mark.parametrize(
    "path",
    [
        USER + "/app.slice/run-p1-i2.scope",
        USER + "/app.slice/app-gnome-org.gnome.Terminal.slice/vte-spawn-1.scope",
        USER + "/rediacc.slice/rediacc-heavy.slice/run-p1-i2.scope",
        "/system.slice/ssh.service",
    ],
)
def test_a_process_outside_a_pane_has_no_pane_scope(tmp_path, path):
    assert ps.pane_scope(_proc(tmp_path, path)) is None


def test_an_unreadable_cgroup_has_no_pane_scope(tmp_path):
    assert ps.pane_scope(tmp_path / "missing") is None


def test_a_pane_gets_the_pane_pool_when_cpuset_is_delegated():
    argv, note = ps.confine([PANE], CPUSET, POOLS)
    assert argv == [["systemctl", "--user", "set-property", "--runtime", PANE, "AllowedCPUs=16-23"]]
    assert note is None


def test_without_cpuset_a_pane_is_left_alone_and_one_line_says_so():
    argv, note = ps.confine([PANE], NO_CPUSET, POOLS)
    assert argv == []
    assert note is not None
    assert "\n" not in note
    assert "cpuset" in note
    assert "docs/workstation-resources.md" in note


def test_a_host_with_no_core_split_leaves_the_panes_alone():
    argv, note = ps.confine([PANE], CPUSET, None)
    assert argv == []
    assert "core split" in note


def test_no_pane_found_says_so():
    argv, note = ps.confine([], CPUSET, POOLS)
    assert argv == []
    assert "no tmux pane scope" in note


def test_every_pane_scope_under_the_user_manager_is_found(tmp_path):
    for rel in (
        "app.slice/" + PANE,
        "app.slice/tmux-spawn-00000000-0000-0000-0000-000000000001.scope",
        "app.slice/run-p1-i2.scope",
        "rediacc.slice/rediacc-heavy.slice/run-p3-i4.scope",
        "session.slice/tmux-spawn-00000000-0000-0000-0000-000000000002.scope",
    ):
        (tmp_path / rel).mkdir(parents=True)
    assert ps.all_pane_scopes(tmp_path) == [
        "tmux-spawn-00000000-0000-0000-0000-000000000001.scope",
        "tmux-spawn-00000000-0000-0000-0000-000000000002.scope",
        PANE,
    ]


def test_the_tmux_hooks_confine_each_new_pane_by_its_pid():
    lines = ps.tmux_hooks("/repo/.ci/rediacc_ci/dev/pane_scope.py")
    assert len(lines) == len(ps.TMUX_EVENTS)
    for event, line in zip(ps.TMUX_EVENTS, lines, strict=True):
        assert line.startswith("set-hook -ga %s " % event)
        assert "--pid #{pane_pid}" in line
        assert "/repo/.ci/rediacc_ci/dev/pane_scope.py" in line


def test_main_runs_systemctl_per_pane_and_exits_0(monkeypatch):
    ran: list[Any] = []
    monkeypatch.setattr(ps, "pane_scope", lambda _path=None: PANE)
    monkeypatch.setattr(ps.lw, "delegated_controllers", lambda: CPUSET)
    monkeypatch.setattr(ps.lw, "core_pools", lambda _env: POOLS)
    monkeypatch.setattr(
        ps.subprocess,
        "run",
        lambda argv, **_k: cast("Any", ran).append(argv) or subprocess.CompletedProcess(argv, 0),
    )
    assert ps.main(["pane_scope.py"]) == 0
    assert ran == [["systemctl", "--user", "set-property", "--runtime", PANE, "AllowedCPUs=16-23"]]


def test_main_without_cpuset_exits_0_with_one_line(monkeypatch, capsys):
    monkeypatch.setattr(ps, "pane_scope", lambda _path=None: PANE)
    monkeypatch.setattr(ps.lw, "delegated_controllers", lambda: NO_CPUSET)
    monkeypatch.setattr(ps.lw, "core_pools", lambda _env: POOLS)
    monkeypatch.setattr(ps.subprocess, "run", lambda *_a, **_k: pytest.fail("systemctl ran"))
    assert ps.main(["pane_scope.py"]) == 0
    err = capsys.readouterr().err
    assert err.count("\n") == 1
    assert "cpuset" in err


def test_main_reports_a_failed_systemctl(monkeypatch, capsys):
    monkeypatch.setattr(ps, "pane_scope", lambda _path=None: PANE)
    monkeypatch.setattr(ps.lw, "delegated_controllers", lambda: CPUSET)
    monkeypatch.setattr(ps.lw, "core_pools", lambda _env: POOLS)
    monkeypatch.setattr(
        ps.subprocess, "run", lambda argv, **_k: subprocess.CompletedProcess(argv, 1)
    )
    assert ps.main(["pane_scope.py"]) == 1
    assert PANE in capsys.readouterr().err
