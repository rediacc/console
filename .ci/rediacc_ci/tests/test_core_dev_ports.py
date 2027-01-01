"""The ports of a dev stack: claimed once, named when taken, and never freed by killing another worktree's process.

Real processes and real locks; the lock directory is the test's own.
"""

from __future__ import annotations

import os
import signal
import subprocess
import sys

import pytest

from rediacc_ci import paths
from rediacc_ci.core import account, account_lifecycle, dev_ports, ports

pytestmark = pytest.mark.skipif(sys.platform != "linux", reason="reads /proc")

HOLD = "import sys\nfrom rediacc_ci.core import dev_ports\nprint(dev_ports.claim(int(sys.argv[1]), 3), flush=True)\nsys.stdin.read()"
LISTEN = "import socket, sys\ns = socket.socket()\ns.bind(('127.0.0.1', 0))\ns.listen(1)\nprint(s.getsockname()[1], flush=True)\nsys.stdin.read()"
BASE = 4800


@pytest.fixture
def spawn(monkeypatch, tmp_path):
    """Start a Python child in a directory and answer it with the first line it prints."""
    runtime = tmp_path / "runtime"
    runtime.mkdir()
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(runtime))
    children = []

    def start(code, cwd, *argv):
        env = {**os.environ, "PYTHONPATH": str(paths.repo_root() / ".ci")}
        child = subprocess.Popen(
            [sys.executable, "-c", code, *argv],
            cwd=cwd,
            env=env,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
        )
        children.append(child)
        assert child.stdout is not None
        return child, child.stdout.readline().strip()

    yield start
    dev_ports.release()
    for child in children:
        child.kill()
        child.communicate()


def _tree(root):
    root.mkdir(parents=True)
    (root / "run.sh").write_text("")
    return root


def test_a_second_start_takes_the_next_ports_and_says_who_has_the_first(
    spawn, monkeypatch, tmp_path, capsys
) -> None:
    other = _tree(tmp_path / "other")
    child, said = spawn(HOLD, other, str(BASE))
    assert said == "None"
    monkeypatch.setattr(ports, "is_port_in_use", lambda _port: False)
    # Nobody listens yet, as in the time between the choice and the start of the gateway.
    assert account.allocate_ports({}) == (BASE + 3, BASE + 4, BASE + 5)
    err = capsys.readouterr().err
    assert "port %d is taken by pid %d of %s since 20" % (BASE, child.pid, other) in err


def test_a_stack_that_was_killed_leaves_no_lock(spawn, monkeypatch, tmp_path) -> None:
    child, _ = spawn(HOLD, tmp_path, str(BASE))
    assert dev_ports.claim(BASE + 2, 1) == BASE + 2
    child.send_signal(signal.SIGKILL)
    child.wait(timeout=10)
    monkeypatch.setattr(ports, "is_port_in_use", lambda _port: False)
    assert account.allocate_ports({}) == (BASE, BASE + 1, BASE + 2)


def test_a_claim_that_fails_half_way_keeps_nothing(spawn, tmp_path) -> None:
    spawn(HOLD, tmp_path, str(BASE + 2))
    assert dev_ports.claim(BASE, 3) == BASE + 2
    _, said = spawn(HOLD, tmp_path, str(BASE - 1))
    assert said == "None", "the ports before the held one were kept"


def test_pinned_ports_are_refused_with_the_holder(spawn, monkeypatch, tmp_path, capsys) -> None:
    child, _ = spawn(HOLD, tmp_path, str(BASE))
    monkeypatch.setattr(ports, "is_port_in_use", lambda _port: False)
    with pytest.raises(account.AccountError):
        account.allocate_ports({"REDIACC_DEV_PORT_BASE": str(BASE)})
    assert "pid %d" % child.pid in capsys.readouterr().err


@pytest.mark.parametrize("where", ["beside", "inside"])
def test_the_ports_of_an_old_state_do_not_cost_another_worktree_its_server(
    spawn, monkeypatch, tmp_path, where
) -> None:
    mine = _tree(tmp_path / "mine")
    other = _tree(mine / "worktrees" / "other" if where == "inside" else tmp_path / "other")
    monkeypatch.setenv("CONSOLE_ROOT_DIR", str(mine))
    monkeypatch.setattr(account_lifecycle, "_sleep", lambda _s: None)
    state = mine / ".account-state"
    for tree, survives in ((other, True), (mine, False)):
        child, port = spawn(LISTEN, tree)
        state.write_text("gateway_port=%s\n" % port)
        account_lifecycle._stop_previous(str(state))
        if survives:
            assert child.poll() is None, "a server of another worktree was killed"
        else:
            assert child.wait(timeout=10) == -signal.SIGKILL
