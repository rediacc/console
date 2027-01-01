"""`lease_gitlinks.heal`: a submodule strictly ahead of its committed gitlink, clean and not mid-pick, gets its gitlink committed by path under the land lock; a diverged, behind, dirty or mid-pick one is refused and nothing is committed (working-tree design section 2)."""

from __future__ import annotations

import os
import pathlib
import subprocess

from rediacc_ci.dev import lease_gitlinks
from rediacc_ci.dev import worktree_land_run as land_run


def _git(cwd: pathlib.Path, *args: str) -> str:
    return subprocess.run(
        [
            "git",
            "-C",
            str(cwd),
            "-c",
            "user.email=t@example.com",
            "-c",
            "user.name=t",
            "-c",
            "protocol.file.allow=always",
            *args,
        ],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()


def _commit(repo: pathlib.Path, name: str, text: str, message: str) -> str:
    (repo / name).write_text(text)
    _git(repo, "add", name)
    _git(repo, "commit", "-q", "-m", message)
    return _git(repo, "rev-parse", "HEAD")


def _world(tmp_path: pathlib.Path, subs: tuple[str, ...] = ("mod",)) -> pathlib.Path:
    """A main checkout holding `subs`, each checked out at its committed gitlink."""
    root = tmp_path / "main"
    root.mkdir()
    _git(root, "init", "-q")
    _git(root, "config", "user.email", "t@example.com")
    _git(root, "config", "user.name", "t")
    _commit(root, "a", "a", "a")
    for sub in subs:
        origin = tmp_path / ("origin-" + sub)
        origin.mkdir()
        _git(origin, "init", "-q")
        _commit(origin, "s", "s", "s")
        _git(root, "submodule", "add", "-q", str(origin), sub)
        _git(root / sub, "config", "user.email", "t@example.com")
        _git(root / sub, "config", "user.name", "t")
    _git(root, "commit", "-q", "-m", "subs")
    return root


def _gitlink(root: pathlib.Path, sub: str) -> str:
    return _git(root, "ls-tree", "HEAD", "--", sub).split()[2]


def _moved(root: pathlib.Path, sub: str) -> tuple[str, str, str, str]:
    """The `_moved_gitlinks` row of `sub`: (path, committed, checkout, index)."""
    staged = _git(root, "ls-files", "-s", "--", sub).split()
    return (sub, _gitlink(root, sub), _git(root / sub, "rev-parse", "HEAD"), staged[1])


def test_a_submodule_strictly_ahead_gets_its_gitlink_committed(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path)
    before = _git(root, "rev-parse", "HEAD")
    head = _commit(root / "mod", "t", "t", "work\n\nPR-TASK: 29d3123a")
    got = lease_gitlinks.heal(root, [_moved(root, "mod")], wait=0)
    assert got == [("mod", _git(root, "rev-parse", "HEAD~1:mod"), head)], got
    assert _gitlink(root, "mod") == head
    assert _git(root, "rev-parse", "HEAD~1") == before
    message = _git(root, "log", "-1", "--format=%B")
    assert message.startswith("chore(mod): commit the gitlink at %s" % head[:12]), message
    assert "PR-TASK: 29d3123a" in message
    assert _git(root, "status", "--porcelain") == ""
    assert not land_run.land_lock_path(root).exists()


def test_a_dirty_submodule_is_refused_and_nothing_is_committed(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path)
    before = _git(root, "rev-parse", "HEAD")
    _commit(root / "mod", "t", "t", "work")
    (root / "mod" / "s").write_text("changed")
    got = lease_gitlinks.heal(root, [_moved(root, "mod")], wait=0)
    assert isinstance(got, str), got
    assert "mod" in got
    assert "uncommitted" in got
    assert _git(root, "rev-parse", "HEAD") == before


def test_an_untracked_path_in_the_submodule_is_refused(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path)
    _commit(root / "mod", "t", "t", "work")
    (root / "mod" / "stray").write_text("x")
    got = lease_gitlinks.heal(root, [_moved(root, "mod")], wait=0)
    assert isinstance(got, str), got
    assert "uncommitted" in got


def test_a_diverged_submodule_is_refused(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path)
    sub = root / "mod"
    _commit(sub, "t", "t", "work")
    # The committed gitlink moves to a sibling commit, so the checkout is no descendant of it.
    _git(sub, "checkout", "-q", "--detach", "HEAD~1")
    sibling = _commit(sub, "u", "u", "sibling")
    _git(root, "add", "mod")
    _git(root, "commit", "-q", "-m", "sibling gitlink")
    before = _git(root, "rev-parse", "HEAD")
    _git(sub, "checkout", "-q", "--detach", "HEAD@{2}")
    assert _git(sub, "rev-parse", "HEAD") != sibling
    got = lease_gitlinks.heal(root, [_moved(root, "mod")], wait=0)
    assert isinstance(got, str), got
    assert "not strictly ahead" in got
    assert _git(root, "rev-parse", "HEAD") == before


def test_a_submodule_mid_pick_is_refused(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path)
    sub = root / "mod"
    base = _git(sub, "rev-parse", "HEAD")
    _git(sub, "checkout", "-q", "-b", "side")
    other = _commit(sub, "s", "side", "side")
    _git(sub, "checkout", "-q", "--detach", base)
    _commit(sub, "s", "main", "work")
    subprocess.run(["git", "-C", str(sub), "cherry-pick", other], capture_output=True, check=False)
    # The conflicted path itself is dirty, so the status row is cleared to isolate the pick check.
    _git(sub, "checkout", "-q", "HEAD", "--", "s")
    got = lease_gitlinks.heal(root, [_moved(root, "mod")], wait=0)
    assert isinstance(got, str), got
    assert "in progress" in got


def test_one_refusal_commits_no_gitlink_at_all(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path, subs=("one", "two"))
    before = _git(root, "rev-parse", "HEAD")
    _commit(root / "one", "t", "t", "work")
    _commit(root / "two", "t", "t", "work")
    (root / "two" / "s").write_text("changed")
    got = lease_gitlinks.heal(root, [_moved(root, "one"), _moved(root, "two")], wait=0)
    assert isinstance(got, str), got
    assert "two" in got
    assert _git(root, "rev-parse", "HEAD") == before


def test_two_submodules_ahead_are_committed_together(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path, subs=("one", "two"))
    one = _commit(root / "one", "t", "t", "work one")
    two = _commit(root / "two", "t", "t", "work two")
    got = lease_gitlinks.heal(root, [_moved(root, "one"), _moved(root, "two")], wait=0)
    assert isinstance(got, list), got
    assert [row[0] for row in got] == ["one", "two"]
    assert (_gitlink(root, "one"), _gitlink(root, "two")) == (one, two)
    assert _git(root, "rev-list", "--count", "HEAD") == "3"


def test_a_held_land_lock_refuses_after_the_wait(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path)
    before = _git(root, "rev-parse", "HEAD")
    _commit(root / "mod", "t", "t", "work")
    lock = land_run.land_lock_path(root)
    lock.write_text("%d other-land\n" % os.getpid())
    got = lease_gitlinks.heal(root, [_moved(root, "mod")], wait=0)
    assert isinstance(got, str), got
    assert "another land holds" in got
    assert lock.read_text().startswith("%d other-land" % os.getpid())
    assert _git(root, "rev-parse", "HEAD") == before


def test_a_gitlink_committed_meanwhile_commits_nothing(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path)
    _commit(root / "mod", "t", "t", "work")
    row = _moved(root, "mod")
    _git(root, "add", "mod")
    _git(root, "commit", "-q", "-m", "by hand")
    before = _git(root, "rev-parse", "HEAD")
    assert lease_gitlinks.heal(root, [row], wait=0) == []
    assert _git(root, "rev-parse", "HEAD") == before


def test_an_index_gitlink_on_a_third_commit_is_refused(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path)
    sub = root / "mod"
    _commit(sub, "t", "t", "one")
    _git(root, "add", "mod")
    _commit(sub, "u", "u", "two")
    got = lease_gitlinks.heal(root, [_moved(root, "mod")], wait=0)
    assert isinstance(got, str), got
    assert "index" in got


def test_a_superproject_mid_pick_is_refused(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path)
    _commit(root / "mod", "t", "t", "work")
    (pathlib.Path(_git(root, "rev-parse", "--absolute-git-dir")) / "CHERRY_PICK_HEAD").write_text(
        _git(root, "rev-parse", "HEAD") + "\n"
    )
    got = lease_gitlinks.heal(root, [_moved(root, "mod")], wait=0)
    assert isinstance(got, str), got
    assert "in progress" in got


def test_an_unpopulated_submodule_directory_reads_as_no_checkout(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path)
    row = _moved(root, "mod")
    before = _git(root, "rev-parse", "HEAD")
    # `submodule deinit` leaves the directory empty, so a rev-parse inside it walks up to the superproject.
    _git(root, "submodule", "deinit", "-q", "-f", "mod")
    assert (root / "mod").is_dir()
    assert not any((root / "mod").iterdir())
    got = lease_gitlinks.heal(root, [row], wait=0)
    assert isinstance(got, str), got
    assert "mod has no readable checkout" in got, got
    assert _git(root, "rev-parse", "HEAD") == before


def test_a_failed_trailer_read_commits_nothing(tmp_path: pathlib.Path, monkeypatch) -> None:
    root = _world(tmp_path)
    before = _git(root, "rev-parse", "HEAD")
    _commit(root / "mod", "t", "t", "work\n\nPR-TASK: 29d3123a")
    real = land_run.git

    def failing_log(cwd, *args, env=None):
        if args and args[0] == "log":
            return subprocess.CompletedProcess(["git", *args], 128, "", "fatal: log broke")
        return real(cwd, *args, env=env)

    monkeypatch.setattr(land_run, "git", failing_log)
    got = lease_gitlinks.heal(root, [_moved(root, "mod")], wait=0)
    assert isinstance(got, str), got
    assert "log of mod" in got, got
    assert _git(root, "rev-parse", "HEAD") == before
    assert not land_run.land_lock_path(root).exists()


def test_a_nested_change_hidden_by_an_ignore_setting_is_refused(tmp_path: pathlib.Path) -> None:
    root = _world(tmp_path)
    sub = root / "mod"
    inner = tmp_path / "origin-inner"
    inner.mkdir()
    _git(inner, "init", "-q")
    _commit(inner, "i", "i", "i")
    _git(sub, "submodule", "add", "-q", str(inner), "inner")
    _git(sub, "commit", "-q", "-m", "inner")
    # `ignore = all` hides the nested change from a plain status; only `--ignore-submodules=none` shows it.
    _git(sub, "config", "submodule.inner.ignore", "all")
    (sub / "inner" / "i").write_text("changed")
    assert _git(sub, "status", "--porcelain") == ""
    before = _git(root, "rev-parse", "HEAD")
    got = lease_gitlinks.heal(root, [_moved(root, "mod")], wait=0)
    assert isinstance(got, str), got
    assert "uncommitted" in got, got
    assert "inner" in got, got
    assert _git(root, "rev-parse", "HEAD") == before
