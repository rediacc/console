"""The pre-bash chain refuses, once and ahead of every guard, a command shellscan left unread at its nesting cap (worklist 8de81fed).

The amend guard reads its verb through the shell walk and never asks `shellscan.not_fully_read`, so a `git commit --amend` nested past the cap reaches it as a command with no amend in it. Before the chain-level check the real chain allowed it (rc 0); the shallow rows show the guard still refuses what it can read, and an ordinary nested command under the cap is still allowed.
"""

import json
import pathlib

import pytest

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


def test_raising_unread_check_fails_safe(monkeypatch, capsys):
    """A raising chain-level check names itself on stderr and leaves the decision to the guards, which keep the real `shellscan.not_fully_read`."""

    def boom(_cmd):
        raise RuntimeError("broken scan")

    monkeypatch.setattr(dispatch, "_not_fully_read", boom)
    rc, _out, _err = dispatch.run_chain("pre-bash", payload("echo hi"))
    assert rc == 0
    assert "RuntimeError: broken scan" in capsys.readouterr().err
    rc, _out, _err = dispatch.run_chain("pre-bash", payload(_sh_c(3, AMEND)))
    assert rc == 2


REPO = pathlib.Path(__file__).resolve().parents[3]
# The verb block_worktree_add refuses and the lock a guard protects, joined from parts so this text never holds either.
WORKTREE_ADD = " ".join(("git", "work" + "tree", "add", "/tmp/nest-probe"))
LOCK_WRITE = "cp /tmp/nest-probe scripts/ci-runner/" + "gates.lock.json"
# Each `eval` costs the walk two levels, so eleven are read to the end and twelve are cut.
AT_CAP = 11


def _chain_in_repo(command):
    return dispatch.run_chain("pre-bash", payload(command), cwd=str(REPO))


def test_the_cap_falls_between_the_two_depths():
    assert not shellscan.not_fully_read("eval " * AT_CAP + "ls")
    assert shellscan.not_fully_read("eval " * (AT_CAP + 1) + "ls")


@pytest.mark.parametrize("inner", [WORKTREE_ADD, LOCK_WRITE], ids=["worktree-add", "lock-write"])
def test_a_hidden_verb_or_write_past_the_cap_is_refused_by_the_chain(inner):
    rc, _out, err = _chain_in_repo("eval " * (AT_CAP + 1) + inner)
    assert rc == 2, err
    assert err == dispatch.UNREAD % shellscan._MAX_DEPTH


def test_control_a_harmful_command_at_the_cap_is_judged_by_its_guard():
    rc, _out, err = _chain_in_repo("eval " * AT_CAP + WORKTREE_ADD)
    assert rc == 2, err
    assert "nesting limit" not in err, err
