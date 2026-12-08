"""Every refusal of `check_existing_release` and its `local_gates` caller names its cause (finding #60d1e3f: "refused v4.0.2: exit 1 with no output")."""

from __future__ import annotations

import subprocess
from typing import TYPE_CHECKING, Any

from rediacc_ci.core import gh_retry
from rediacc_ci.release import check_existing_release, local_gates

if TYPE_CHECKING:
    import pathlib

    import pytest


def _done(rc: int, out: str = "", err: str = "") -> subprocess.CompletedProcess[str]:
    return subprocess.CompletedProcess([], rc, out, err)


def _fake_run(
    monkeypatch: pytest.MonkeyPatch, answers: list[subprocess.CompletedProcess[str]]
) -> list[list[str]]:
    calls: list[list[str]] = []

    def run(cmd: list[str], **_kw: Any) -> subprocess.CompletedProcess[str]:
        calls.append(list(cmd))
        return answers.pop(0)

    monkeypatch.setattr(check_existing_release.subprocess, "run", run)
    monkeypatch.setenv("VERSION", "4.0.2")
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    return calls


def test_a_silent_quiet_fetch_failure_is_retried_loudly_and_named(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    calls = _fake_run(
        monkeypatch,
        [_done(1), _done(1, err="! [rejected] v4.0.1 -> v4.0.1 (would clobber existing tag)")],
    )
    assert check_existing_release.main([]) == 1
    out = capsys.readouterr().out
    assert "would clobber existing tag" in out
    assert "exit 1" in out
    assert calls[1] == ["git", "fetch", "--tags"]


def test_a_quiet_failure_that_passes_on_the_loud_retry_goes_on_to_the_checks(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(1), _done(0), _done(0, out="v4.0.2\n")])
    assert check_existing_release.main([]) == 1
    out = capsys.readouterr().out
    assert "fetch --tags failed" not in out
    assert "Git tag v4.0.2 already exists" in out


def test_a_successful_fetch_passes_its_stderr_to_the_log(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(0, err="From origin: new tag"), _done(0, out="v4.0.2\n")])
    assert check_existing_release.main([]) == 1
    assert "From origin: new tag" in capsys.readouterr().err


def test_a_fetch_failure_with_stderr_prints_it(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(128, err="fatal: no remote")])
    assert check_existing_release.main([]) == 128
    assert "fatal: no remote" in capsys.readouterr().out


def test_a_fetch_failure_that_stays_silent_says_so(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(1), _done(1)])
    assert check_existing_release.main([]) == 1
    assert "git printed nothing" in capsys.readouterr().out


def test_a_failing_tag_list_names_its_cause(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(0), _done(2, err="fatal: not a git repository")])
    assert check_existing_release.main([]) == 2
    assert "not a git repository" in capsys.readouterr().out


def test_an_existing_tag_names_the_tag(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(0), _done(0, out="v4.0.2\n")])
    assert check_existing_release.main([]) == 1
    assert "Git tag v4.0.2 already exists" in capsys.readouterr().out


def test_control_a_free_version_prints_only_the_available_line(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _fake_run(monkeypatch, [_done(0), _done(0)])
    monkeypatch.setattr(
        gh_retry,
        "gh",
        lambda *_a, **_k: type("V", (), {"ok": False, "stderr": "release not found"})(),
    )
    assert check_existing_release.main([]) == 0
    assert capsys.readouterr().out == "Version v4.0.2 is available for publishing.\n"


def test_live_existing_names_an_unstartable_check(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")

    def boom(*_a: Any, **_k: Any) -> None:
        raise FileNotFoundError("no such interpreter")

    monkeypatch.setattr(local_gates.subprocess, "run", boom)
    free, said = local_gates.live_existing(tmp_path, "4.0.2")
    assert not free
    assert "could not be started" in said
    assert "no such interpreter" in said


def test_live_existing_an_empty_answer_says_nothing_was_printed(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    monkeypatch.setattr(local_gates.subprocess, "run", lambda *_a, **_k: _done(1))
    free, said = local_gates.live_existing(tmp_path, "4.0.2")
    assert not free
    assert "exit 1" in said
    assert "printed nothing" in said


def test_live_existing_passes_the_reason_through(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    monkeypatch.setattr(
        local_gates.subprocess,
        "run",
        lambda *_a, **_k: _done(1, "::error::Git tag v4.0.2 already exists.\n"),
    )
    assert local_gates.live_existing(tmp_path, "4.0.2") == (
        False,
        "::error::Git tag v4.0.2 already exists.",
    )


def test_live_existing_control_free_prints_its_line(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setenv("GITHUB_REPOSITORY", "o/r")
    monkeypatch.setattr(
        local_gates.subprocess,
        "run",
        lambda *_a, **_k: _done(0, "Version v4.0.2 is available for publishing.\n"),
    )
    assert local_gates.live_existing(tmp_path, "4.0.2")[0] is True
