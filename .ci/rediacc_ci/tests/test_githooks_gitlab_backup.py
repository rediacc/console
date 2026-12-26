"""The GitLab branch backup (operator ruling ASKED:2026-12-16T09:07Z): `gitlab_backup.plan` and the pre-push rules that admit its pushes."""

from __future__ import annotations

import datetime
import errno
import fcntl
import importlib
import pathlib
import subprocess

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import gitlab_backup as gb

NOW = datetime.datetime(2026, 12, 16, 10, 0, tzinfo=datetime.UTC)
ENV = ["-c", "user.name=t", "-c", "user.email=t@example.invalid"]


def _git(repo, *args):
    return subprocess.run(
        ["git", *ENV, "-C", str(repo), *args], capture_output=True, text=True, check=True
    ).stdout.strip()


def _repo(tmp_path):
    repo = tmp_path / "r"
    subprocess.run(["git", "init", "-q", "-b", "main", str(repo)], check=True)
    _git(repo, "commit", "-q", "--allow-empty", "-m", "a")
    return repo, _git(repo, "rev-parse", "HEAD")


def _commit(repo, msg):
    _git(repo, "commit", "-q", "--allow-empty", "-m", msg)
    return _git(repo, "rev-parse", "HEAD")


def test_a_missing_branch_is_created(tmp_path):
    repo, a = _repo(tmp_path)
    moves, why = gb.plan(repo, {"development": a}, {}, NOW)
    assert why == ""
    assert moves == [{"ref": "development", "old": gb.ZERO, "new": a, "action": "create"}]


def test_a_forward_move_fast_forwards(tmp_path):
    repo, a = _repo(tmp_path)
    b = _commit(repo, "b")
    moves, _ = gb.plan(repo, {"development": b}, {"development": a}, NOW)
    assert [m["action"] for m in moves] == ["fast-forward"]


def test_a_rewrite_keeps_the_old_tip_as_a_snapshot(tmp_path):
    repo, a = _repo(tmp_path)
    b = _commit(repo, "b")
    _git(repo, "reset", "-q", "--hard", a)
    c = _commit(repo, "c")
    moves, _ = gb.plan(repo, {"development": c}, {"development": b}, NOW)
    assert moves[0] == {
        "ref": "snapshot/development/20261216T1000Z",
        "old": gb.ZERO,
        "new": b,
        "action": "snapshot",
    }
    assert moves[1] == {"ref": "development", "old": b, "new": c, "action": "rewrite"}


def test_main_is_never_forced(tmp_path):
    repo, a = _repo(tmp_path)
    b = _commit(repo, "b")
    _git(repo, "reset", "-q", "--hard", a)
    c = _commit(repo, "c")
    moves, why = gb.plan(repo, {"main": c}, {"main": b}, NOW)
    assert moves == []
    assert "never forced" in why


def test_a_landed_wip_ref_is_retired_with_a_snapshot(tmp_path):
    repo, a = _repo(tmp_path)
    moves, _ = gb.plan(repo, {}, {"wip/lease-1": a}, NOW)
    assert [m["action"] for m in moves] == ["snapshot", "retire"]
    assert moves[0]["new"] == a
    assert moves[1]["new"] == gb.ZERO


def test_an_expired_snapshot_is_deleted_and_a_fresh_one_kept(tmp_path):
    repo, a = _repo(tmp_path)
    have = {"snapshot/development/20261101T0000Z": a, "snapshot/development/20261215T0000Z": a}
    moves, _ = gb.plan(repo, {}, have, NOW)
    assert [(m["ref"], m["action"]) for m in moves] == [
        ("snapshot/development/20261101T0000Z", "expire")
    ]


def _hooks():
    root = pathlib.Path(__file__).resolve().parents[3]
    for extra in (root / ".claude" / "rediacc_hooks" / "git", root / ".claude"):
        paths.on_sys_path(extra)
    return importlib.import_module("githooks")


def test_the_hook_names_only_the_backup_branches():
    gh = _hooks()
    for ref in (
        "development",
        "landing",
        "main",
        "1121-1",
        "wip/d778be9d-1",
        "snapshot/development/20261216T1000Z",
    ):
        assert gh.gitlab_branch_name("refs/heads/" + ref) == ref
    for ref in (
        "refs/heads/feature",
        "refs/heads/wip/a/b",
        "refs/heads/snapshot/x",
        "refs/tags/v1",
        "refs/backup/x/live",
    ):
        assert gh.gitlab_branch_name(ref) == ""
    assert gh.is_gitlab_branch_push("gitlab", [["x", "a", "refs/heads/development", "b"]])
    assert not gh.is_gitlab_branch_push("origin", [["x", "a", "refs/heads/development", "b"]])


def test_the_hook_refuses_a_rewrite_without_its_snapshot_and_admits_it_with_one(
    tmp_path, monkeypatch
):
    gh = _hooks()
    repo, a = _repo(tmp_path)
    b = _commit(repo, "b")
    _git(repo, "reset", "-q", "--hard", a)
    c = _commit(repo, "c")
    monkeypatch.setattr(gh, "backup_url_refusal", lambda _repo, _url: "")
    bare = [["x", c, "refs/heads/development", b]]
    assert "no fast-forward" in gh.gitlab_branch_refusal(str(repo), "u", bare)
    kept = [["x", b, "refs/heads/snapshot/development/20261216T1000Z", gh.cp.ZERO_OID], *bare]
    assert gh.gitlab_branch_refusal(str(repo), "u", kept) == ""
    assert "only fast-forwards" in gh.gitlab_branch_refusal(
        str(repo), "u", [["x", c, "refs/heads/main", b]]
    )


def test_the_hook_refuses_each_unsafe_ref_change(tmp_path, monkeypatch):
    gh = _hooks()
    repo, a = _repo(tmp_path)
    b = _commit(repo, "b")
    _git(repo, "reset", "-q", "--hard", a)
    c = _commit(repo, "c")
    zero = gh.cp.ZERO_OID
    monkeypatch.setattr(gh, "backup_url_refusal", lambda _repo, _url: "")
    fresh = "refs/heads/snapshot/development/" + datetime.datetime.now(datetime.UTC).strftime(
        "%Y%m%dT%H%MZ"
    )
    assert "retention" in gh.gitlab_branch_refusal(str(repo), "u", [["x", zero, fresh, a]])
    assert (
        gh.gitlab_branch_refusal(
            str(repo), "u", [["x", zero, "refs/heads/snapshot/development/20200101T0000Z", a]]
        )
        == ""
    )
    assert "wip/" in gh.gitlab_branch_refusal(str(repo), "u", [["x", zero, "refs/heads/wip/l1", a]])
    assert "deleted only" in gh.gitlab_branch_refusal(
        str(repo), "u", [["x", zero, "refs/heads/development", a]]
    )
    assert "no fast-forward" in gh.gitlab_branch_refusal(
        str(repo), "u", [["x", c, "refs/heads/landing", b]]
    )
    assert "never moved" in gh.gitlab_branch_refusal(str(repo), "u", [["x", c, fresh, b]])


def test_a_hung_git_call_fails_the_call_instead_of_escaping(tmp_path, monkeypatch):
    def _hang(*_args, **_kwargs):
        raise subprocess.TimeoutExpired(cmd="git", timeout=1)

    monkeypatch.setattr(gb.git_bounded.subprocess, "run", _hang)
    proc = gb.git(tmp_path, "push")
    assert proc.returncode == 124
    assert "timed out" in proc.stderr


def test_a_second_run_beside_a_live_one_does_nothing(tmp_path):
    repo, _a = _repo(tmp_path)
    with (repo / ".git" / gb.LOCK).open("a") as held:
        fcntl.flock(held, fcntl.LOCK_EX)
        assert gb.run(repo) == 0
    assert not (repo / ".git" / gb.LAST).exists()


def test_the_root_defaults_to_the_working_directory_repo(tmp_path, monkeypatch):
    """Review da3ef980.1: without --root the run targets the repo the working directory sits in, not CLAUDE_PROJECT_DIR (the root conftest pops it)."""
    repo, _a = _repo(tmp_path)
    other = tmp_path / "other"
    other.mkdir()
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(other))
    seen: list[pathlib.Path] = []

    def fake_run(root, **_):
        seen.append(root)
        return 0

    monkeypatch.setattr(gb, "run", fake_run)
    monkeypatch.chdir(repo)
    assert gb.main(["--dry-run"]) == 0
    assert seen == [repo.resolve()]
    # CONTROL: an explicit --root wins over the working directory.
    monkeypatch.chdir(tmp_path)
    assert gb.main(["--dry-run", "--root", str(repo)]) == 0
    assert seen[-1] == repo.resolve()


def test_a_failing_lock_call_is_an_error_not_a_held_lock(tmp_path, monkeypatch):
    repo, _a = _repo(tmp_path)

    def _enolck(*_args, **_kwargs):
        raise OSError(errno.ENOLCK, "No locks available")

    monkeypatch.setattr(gb.fcntl, "flock", _enolck)
    with pytest.raises(OSError, match="No locks"):
        gb.run(repo)
