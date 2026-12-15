"""The pre-bash chain refuses, once and ahead of every guard, a command shellscan left unread at its nesting cap (worklist 8de81fed).

The amend guard reads its verb through the shell walk and never asks `shellscan.not_fully_read`, so a `git commit --amend` nested past the cap reaches it as a command with no amend in it. Before the chain-level check the real chain allowed it (rc 0); the shallow rows show the guard still refuses what it can read, and an ordinary nested command under the cap is still allowed.
"""

import json

from rediacc_hooks import dispatch, shellscan

SESSION = "0123abcd-test-session"
AMEND = "git commit --amend --no-edit"


def payload(command):
    return json.dumps(
        {"session_id": SESSION, "tool_name": "Bash", "tool_input": {"command": command}}
    )


def _sh_c(depth, inner):
    for _ in range(depth):
        esc = (
            inner.replace("\\", "\\\\").replace('"', '\\"').replace("$", "\\$").replace("`", "\\`")
        )
        inner = 'sh -c "%s"' % esc
    return inner


# The amend guard alone allows these two (rc 0); a substitution chain it catches by its own text scan, so that row only proves the chain refuses first.
HIDDEN = ["eval " * 30 + AMEND, _sh_c(13, AMEND)]
DEEP = [*HIDDEN, "echo " + "$(" * 30 + AMEND + ")" * 30]


def test_deep_amend_is_unread_and_the_amend_guard_alone_misses_it():
    """The fixture provokes the hole: the walk is cut, and the guard by itself allows (rc 0)."""
    for cmd in HIDDEN:
        assert shellscan.not_fully_read(cmd), cmd[:60]
        assert dispatch.run_one("block_git_amend", payload(cmd))[0] == 0, cmd[:60]


def test_chain_refuses_a_command_nested_past_the_cap(tmp_path):
    for cmd in DEEP:
        ledger = tmp_path / "ledger.jsonl"
        rc, _out, err = dispatch.run_chain("pre-bash", payload(cmd), ledger=ledger)
        assert rc == 2, cmd[:60]
        assert "nesting limit (%d levels" % shellscan._MAX_DEPTH in err
        row = json.loads(ledger.read_text(encoding="utf-8").splitlines()[-1])
        assert row["refused_by"] == dispatch.UNREAD_STEM
        ledger.unlink()


def test_control_shallow_amend_is_left_to_the_guards(tmp_path):
    """Under the cap the chain-level check stays silent: the guards refuse it, as before."""
    cmd = _sh_c(3, AMEND)
    assert dispatch.run_one("block_git_amend", payload(cmd))[0] == 2
    ledger = tmp_path / "ledger.jsonl"
    rc, _out, _err = dispatch.run_chain("pre-bash", payload(cmd), ledger=ledger)
    assert rc == 2
    assert json.loads(ledger.read_text(encoding="utf-8"))["refused_by"] != dispatch.UNREAD_STEM


def test_control_nested_command_under_the_cap_is_allowed():
    for cmd in (_sh_c(4, "echo hi"), "eval eval echo hi", "echo $(echo $(echo hi))"):
        assert not shellscan.not_fully_read(cmd)
        rc, _out, err = dispatch.run_chain("pre-bash", payload(cmd))
        assert rc == 0, (cmd, err)


def test_missing_unread_check_fails_safe(monkeypatch, capsys):
    """A shellscan without `not_fully_read` must not break the chain: one stderr line, then the guards decide."""
    monkeypatch.delattr(shellscan, "not_fully_read", raising=False)
    rc, _out, _err = dispatch.run_chain("pre-bash", payload("echo hi"))
    assert rc == 0
    assert "dispatch_not_fully_read" in capsys.readouterr().err
    rc, _out, _err = dispatch.run_chain("pre-bash", payload(_sh_c(3, AMEND)))
    assert rc == 2


def test_raising_unread_check_fails_safe(monkeypatch, capsys):
    def boom(_cmd):
        raise RuntimeError("broken scan")

    monkeypatch.setattr(shellscan, "not_fully_read", boom, raising=False)
    rc, _out, _err = dispatch.run_chain("pre-bash", payload("echo hi"))
    assert rc == 0
    assert "RuntimeError: broken scan" in capsys.readouterr().err
