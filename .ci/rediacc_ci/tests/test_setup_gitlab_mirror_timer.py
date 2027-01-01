"""`rediacc_ci.setup.gitlab_mirror_timer`: unit files and systemctl calls, with an injected runner so no real user manager is touched."""

from __future__ import annotations

import io
import pathlib
import subprocess

from rediacc_ci.setup import gitlab_mirror_timer as t


class Runner:
    def __init__(self, rc=0, stderr=""):
        self.calls = []
        self.rc, self.stderr = rc, stderr

    def __call__(self, argv, **_kw):
        self.calls.append(argv)
        return subprocess.CompletedProcess(argv, self.rc, "ActiveState=active\n", self.stderr)


def test_install_writes_units_and_enables(tmp_path):
    r, out = Runner(), io.StringIO()
    root = pathlib.Path("/srv/console")
    assert t.install(root, tmp_path, "/usr/bin/python3", out, r) == 0
    timer = (tmp_path / "rediacc-gitlab-mirror.timer").read_text()
    assert "OnCalendar=hourly" in timer
    assert "Persistent=true" in timer
    service = (tmp_path / "rediacc-gitlab-mirror.service").read_text()
    assert (
        "ExecStart=/usr/bin/python3 -m rediacc_ci.ops.gitlab_mirror --run --root /srv/console"
        in service
    )
    assert ["systemctl", "--user", "enable", "--now", "rediacc-gitlab-mirror.timer"] in r.calls


def test_install_is_idempotent(tmp_path):
    root = pathlib.Path("/srv/console")
    t.install(root, tmp_path, "/usr/bin/python3", io.StringIO(), Runner())
    r, out = Runner(), io.StringIO()
    assert t.install(root, tmp_path, "/usr/bin/python3", out, r) == 0
    assert "already current" in out.getvalue()
    assert ["systemctl", "--user", "daemon-reload"] not in r.calls


def test_install_names_a_systemctl_failure(tmp_path):
    out = io.StringIO()
    code = t.install(
        pathlib.Path("/srv/console"),
        tmp_path,
        "python3",
        out,
        Runner(rc=1, stderr="Failed to connect to bus"),
    )
    assert code == 1
    assert "daemon-reload failed rc=1: Failed to connect to bus" in out.getvalue()


def test_install_refuses_a_lease_tree(tmp_path):
    out = io.StringIO()
    code = t.install(
        pathlib.Path("/srv/console/.claude/worktrees/x"), tmp_path, "python3", out, Runner()
    )
    assert code == 1
    assert "lease tree" in out.getvalue()
    assert not list(tmp_path.iterdir())


def test_remove_deletes_the_units(tmp_path):
    t.install(pathlib.Path("/srv/console"), tmp_path, "python3", io.StringIO(), Runner())
    assert t.remove(tmp_path, io.StringIO(), Runner()) == 0
    assert not list(tmp_path.iterdir())


def test_status_not_installed_is_rc1(tmp_path, monkeypatch):
    monkeypatch.setattr(t.gitlab_mirror, "status_lines", lambda *_a: ["development: x"])
    out = io.StringIO()
    assert t.status(pathlib.Path("/srv/console"), tmp_path, out, Runner()) == 1
    assert "NOT installed" in out.getvalue()
    assert "development: x" in out.getvalue()


def test_status_installed_prints_timer_and_branches(tmp_path, monkeypatch):
    t.install(pathlib.Path("/srv/console"), tmp_path, "python3", io.StringIO(), Runner())
    monkeypatch.setattr(
        t.gitlab_mirror,
        "status_lines",
        lambda *_a: ["development: dev last backed-up sha abc, 0 commit(s) behind"],
    )
    out = io.StringIO()
    assert t.status(pathlib.Path("/srv/console"), tmp_path, out, Runner()) == 0
    assert "timer: ActiveState=active" in out.getvalue()
    assert "0 commit(s) behind" in out.getvalue()
