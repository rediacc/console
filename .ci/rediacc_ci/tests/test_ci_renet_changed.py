"""PLAN-backup-program J9: the renet_changed decision, driven against real throwaway git repositories."""

from __future__ import annotations

import subprocess
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.ci import mobile_changed, renet_changed

if TYPE_CHECKING:
    import pathlib

ZERO = "0" * 40


def _run(cwd: pathlib.Path, *args: str) -> str:
    return subprocess.run(args, cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()


def _commit(repo: pathlib.Path, name: str, content: str) -> str:
    path = repo / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content)
    _run(repo, "git", "add", "-A")
    _run(repo, "git", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", name)
    return _run(repo, "git", "rev-parse", "HEAD")


@pytest.fixture
def repo(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> pathlib.Path:
    _run(tmp_path, "git", "init", "-q", "-b", "main")
    monkeypatch.chdir(tmp_path)
    return tmp_path


def test_push_detects_a_renet_path_change(repo: pathlib.Path) -> None:
    base = _commit(repo, "a.txt", "1")
    _commit(repo, "private/renet/x", "2")
    assert renet_changed.decide("push", base, "") is True


def test_push_without_a_renet_change_is_false(repo: pathlib.Path) -> None:
    base = _commit(repo, "private/renet/x", "1")
    _commit(repo, "b.txt", "2")
    assert renet_changed.decide("push", base, "") is False


def test_branch_creating_push_fails_open(repo: pathlib.Path) -> None:
    _commit(repo, "a.txt", "1")
    assert renet_changed.decide("push", ZERO, "") is True


def test_pull_request_uses_the_merge_base(repo: pathlib.Path) -> None:
    root = _commit(repo, "a.txt", "1")
    _run(repo, "git", "checkout", "-q", "-b", "pr")
    _commit(repo, "private/renet/x", "pr")
    pr_head = _run(repo, "git", "rev-parse", "HEAD")
    _run(repo, "git", "checkout", "-q", "main")
    # main moves on without touching renet, then the PR head is checked out
    main_tip = _commit(repo, "c.txt", "main")
    _run(repo, "git", "checkout", "-q", pr_head)
    assert renet_changed.decide("pull_request", main_tip, main_tip) is True
    assert root


def test_pull_request_untouched_renet_is_false_even_when_base_moved_renet(
    repo: pathlib.Path,
) -> None:
    _commit(repo, "a.txt", "1")
    _run(repo, "git", "checkout", "-q", "-b", "pr")
    _commit(repo, "b.txt", "pr")
    pr_head = _run(repo, "git", "rev-parse", "HEAD")
    _run(repo, "git", "checkout", "-q", "main")
    main_tip = _commit(repo, "private/renet/x", "main moved renet")
    _run(repo, "git", "checkout", "-q", pr_head)
    assert renet_changed.decide("pull_request", main_tip, main_tip) is False


def test_missing_base_fails_open(repo: pathlib.Path) -> None:
    _commit(repo, "a.txt", "1")
    assert renet_changed.decide("pull_request", "", "") is True
    assert renet_changed.decide("pull_request", "", "1" * 40) is True


def test_other_events_are_false(repo: pathlib.Path) -> None:
    _commit(repo, "private/renet/x", "1")
    assert renet_changed.decide("schedule", "", "") is False


def test_a_base_with_no_merge_base_fails_open(repo: pathlib.Path) -> None:
    _commit(repo, "a.txt", "1")
    _run(repo, "git", "checkout", "-q", "--orphan", "unrelated")
    unrelated = _commit(repo, "u.txt", "orphan")
    _run(repo, "git", "checkout", "-q", "main")
    assert renet_changed.decide("pull_request", unrelated, unrelated) is True


@pytest.mark.usefixtures("repo")
def test_a_missing_git_binary_answers_true_not_a_crash(monkeypatch: pytest.MonkeyPatch) -> None:
    def no_git(*_a: object, **_k: object) -> None:
        raise FileNotFoundError("git")

    monkeypatch.setattr(renet_changed.subprocess, "run", no_git)
    assert renet_changed.decide("push", "1" * 40, "") is True
    assert renet_changed.decide("pull_request", "", "1" * 40) is True


def test_push_to_the_default_branch_is_false_even_with_a_renet_change(repo: pathlib.Path) -> None:
    base = _commit(repo, "a.txt", "1")
    _commit(repo, "private/renet/x", "2")
    assert renet_changed.decide("push", base, "", "refs/heads/main", "main") is False


def test_push_to_another_branch_still_diffs(repo: pathlib.Path) -> None:
    base = _commit(repo, "a.txt", "1")
    _commit(repo, "private/renet/x", "2")
    assert renet_changed.decide("push", base, "", "refs/heads/0101-1", "main") is True


def test_an_unset_ref_or_default_branch_still_diffs(repo: pathlib.Path) -> None:
    base = _commit(repo, "a.txt", "1")
    _commit(repo, "private/renet/x", "2")
    assert renet_changed.decide("push", base, "", "refs/heads/main", "") is True
    assert renet_changed.decide("push", base, "", "", "main") is True


@pytest.mark.parametrize(
    ("name", "changed"),
    [
        ("packages/mobile/src/main.ts", True),
        ("packages/shared/src/i18n/types.ts", True),
        (".github/workflows/ci-mobile.yml", True),
        ("packages/mobile-docs/a.md", False),
        ("packages/cli/src/a.ts", False),
    ],
)
def test_the_phone_builds_ask_for_their_own_sources(
    repo: pathlib.Path, name: str, changed: bool
) -> None:
    base = _commit(repo, "a.txt", "1")
    _commit(repo, name, "2")
    assert mobile_changed.decide("push", base, "") is changed
    assert mobile_changed.decide("pull_request", "", base) is changed
    assert mobile_changed.decide("schedule", base, base) is False
    assert mobile_changed.decide("push", ZERO, "") is True


def test_a_push_to_main_builds_the_phone_apps_for_the_download_page(
    repo: pathlib.Path, monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    base = _commit(repo, "a.txt", "1")
    _commit(repo, "packages/mobile/x", "2")
    out = tmp_path / "out"
    values = {"EVENT_NAME": "push", "BEFORE_SHA": base, "REF": "refs/heads/main"}
    values |= {"DEFAULT_BRANCH": "main", "GITHUB_OUTPUT": str(out)}
    for key, value in values.items():
        monkeypatch.setenv(key, value)
    assert mobile_changed.main() == 0
    assert out.read_text() == "changed=true\n"
    # Control: the engine's own tests are not repeated for a push to main.
    assert renet_changed.decide("push", base, "", "refs/heads/main", "main") is False


def test_every_path_of_the_phone_builds_exists() -> None:
    root = paths.repo_root()
    assert [p for p in mobile_changed.PATHS if not (root / p).exists()] == []
