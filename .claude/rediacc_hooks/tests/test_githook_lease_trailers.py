"""The lease commit-msg arms `lease_trailer_block_refusal` (review baea99af) and `lease_owns_reported_refusal` (review c67c77b6), driven in process.

The trailer arm runs the REAL `git interpret-trailers --parse` in a fixture directory that stands in for the lease; the Owns-Reported arm is driven with a stand-in for its `owns-check` process, so every exit-code mapping is reached. Each refusal has a silent control: the same message in the blessed shape, or the exit that admits.
"""

from __future__ import annotations

import importlib.util
import pathlib
import subprocess

import pytest

HOOKS = pathlib.Path(__file__).resolve().parents[1] / "git"
BODY = "fix(x): a change\n\nA body line.\n"
TRAILERS = {
    "PR-TASK:": "PR-TASK: 29d3123a",
    "Plan-Box:": "Plan-Box: none -- a fixture commit serving no plan box",
    "Release-Note:": "Release-Note: none -- a fixture commit with no customer text",
    "Owns-Reported:": "Owns-Reported: a/b.py",
}


@pytest.fixture
def githooks(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("githooks_lease_trailers", HOOKS / "githooks.py")
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    lease = tmp_path / "lease"
    lease.mkdir()
    monkeypatch.setattr(module.cp, "lease_root", lambda repo: str(lease) if repo else "")
    return module


def _message(*, key, stray):
    """BODY plus the one trailer of `key`, directly after the body (stray) or after a blank line."""
    line = TRAILERS[key]
    return BODY + line + "\n" if stray else BODY + "\n" + line + "\n"


@pytest.mark.parametrize("key", list(TRAILERS))
def test_every_lease_trailer_key_outside_the_block_is_refused(githooks, capfd, key):
    assert githooks.lease_trailer_block_refusal(_message(key=key, stray=True), "repo") == 1
    assert "`%s`" % key in capfd.readouterr().err


@pytest.mark.parametrize("key", list(TRAILERS))
def test_every_lease_trailer_key_in_the_block_is_admitted(githooks, capfd, key):
    assert githooks.lease_trailer_block_refusal(_message(key=key, stray=False), "repo") == 0
    assert capfd.readouterr().err == ""


def test_a_trailer_parse_that_cannot_start_refuses(githooks, capfd, monkeypatch):
    def boom(*_a, **_k):
        raise OSError("no git here")

    monkeypatch.setattr(githooks.subprocess, "run", boom)
    assert githooks.lease_trailer_block_refusal(_message(key="PR-TASK:", stray=False), "repo") == 1
    assert "UNCHECKED: the commit trailers could not be parsed" in capfd.readouterr().err


def test_a_trailer_parse_that_times_out_refuses(githooks, capfd, monkeypatch):
    def slow(*a, **_k):
        raise subprocess.TimeoutExpired(a[0], 1)

    monkeypatch.setattr(githooks.subprocess, "run", slow)
    assert githooks.lease_trailer_block_refusal(_message(key="PR-TASK:", stray=False), "repo") == 1
    assert "UNCHECKED" in capfd.readouterr().err


def test_a_trailer_parse_with_a_nonzero_rc_refuses(githooks, capfd, monkeypatch):
    done = subprocess.CompletedProcess([], 128, stdout="", stderr="fatal: not a repository")
    monkeypatch.setattr(githooks.subprocess, "run", lambda *_a, **_k: done)
    assert githooks.lease_trailer_block_refusal(_message(key="PR-TASK:", stray=False), "repo") == 1
    assert "cannot be parsed: fatal: not a repository" in capfd.readouterr().err


def test_no_lease_means_no_trailer_check(githooks, monkeypatch):
    monkeypatch.setattr(githooks.cp, "lease_root", lambda _repo: "")
    assert githooks.lease_trailer_block_refusal(_message(key="PR-TASK:", stray=True), "repo") == 0


# ---------------------------------------------------------------- the Owns-Reported arm


def _owns(githooks, monkeypatch, *, rc=None, stderr="", exc=None):
    calls = []

    def fake(argv, **kw):
        calls.append((argv, kw))
        if exc is not None:
            raise exc
        return subprocess.CompletedProcess(argv, rc, stdout="", stderr=stderr)

    monkeypatch.setattr(githooks.subprocess, "run", fake)
    return calls


def test_owns_check_exit_zero_admits_and_runs_with_a_clean_env(githooks, monkeypatch):
    monkeypatch.setenv("GIT_DIR", "/should/be/stripped")
    calls = _owns(githooks, monkeypatch, rc=0)
    assert githooks.lease_owns_reported_refusal(BODY, "repo") == 0
    ((argv, kw),) = calls
    assert argv[1:3] == ["-m", githooks.OWNS_CHECK_MODULE]
    assert "GIT_DIR" not in kw["env"]
    assert kw["env"]["PYTHONPATH"].endswith(".ci")


def test_owns_check_exit_one_is_its_printed_refusal(githooks, monkeypatch, capfd):
    _owns(githooks, monkeypatch, rc=1, stderr="the lease owes an Owns-Reported line")
    assert githooks.lease_owns_reported_refusal(BODY, "repo") == 1
    assert "the lease owes an Owns-Reported line" in capfd.readouterr().err


def test_owns_check_crash_refuses_as_unchecked(githooks, monkeypatch, capfd):
    _owns(
        githooks,
        monkeypatch,
        rc=1,
        stderr="Traceback (most recent call last):\n  boom\nKeyError: 'x'",
    )
    assert githooks.lease_owns_reported_refusal(BODY, "repo") == 1
    assert "UNCHECKED: the Owns-Reported check crashed" in capfd.readouterr().err


@pytest.mark.parametrize("rc", [2, 3, 127])
def test_owns_check_other_exits_admit_with_a_note(githooks, monkeypatch, capfd, rc):
    _owns(githooks, monkeypatch, rc=rc, stderr="odd")
    assert githooks.lease_owns_reported_refusal(BODY, "repo") == 0
    assert "note: the Owns-Reported check exited %d" % rc in capfd.readouterr().err


def test_owns_check_that_does_not_start_admits_with_a_note(githooks, monkeypatch, capfd):
    _owns(githooks, monkeypatch, exc=OSError("no python"))
    assert githooks.lease_owns_reported_refusal(BODY, "repo") == 0
    assert "did not run" in capfd.readouterr().err


def test_a_message_with_the_line_starts_no_process(githooks, monkeypatch):
    calls = _owns(githooks, monkeypatch, rc=1, stderr="refuse")
    assert githooks.lease_owns_reported_refusal(BODY + "\nOwns-Reported: a/b.py\n", "repo") == 0
    assert calls == []
