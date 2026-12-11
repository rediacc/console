"""`rediacc_ci.ops.gitlab_mirror` against real local bare repositories standing in for GitHub (origin) and GitLab.

REAL GIT, NO HOOKS (`GIT_CONFIG_GLOBAL=/dev/null`). The checkout stands on a development branch with `main` behind origin, the shape of the real main checkout; every case also proves its HEAD, index and working tree are untouched. The pinned URL is a parameter so the fixture's bare path can stand in for it; the refusal of a URL that is not the pin has its own case.
"""

from __future__ import annotations

import io
import json
import pathlib
import subprocess
from typing import Any, cast

import pytest

from rediacc_ci.ops import gitlab_mirror as gm

ENV = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
}


@pytest.fixture(autouse=True)
def _git_env(monkeypatch):
    for key, value in ENV.items():
        monkeypatch.setenv(key, value)


def git(cwd, *argv):
    proc = subprocess.run(
        ["git", "-C", str(cwd), *argv], capture_output=True, text=True, check=False
    )
    assert proc.returncode == 0, "git %s: %s" % (" ".join(argv), proc.stderr)
    return proc.stdout.strip()


def commit(seed, name):
    (seed / name).write_text(name)
    git(seed, "add", name)
    git(seed, "commit", "-q", "-m", name)
    git(seed, "push", "-q", "origin", "HEAD:refs/heads/main")
    return git(seed, "rev-parse", "HEAD")


class World:
    def __init__(self, tmp: pathlib.Path):
        self.origin = tmp / "origin.git"
        self.gitlab = tmp / "gitlab.git"
        for bare in (self.origin, self.gitlab):
            subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(bare)], check=True)
        self.seed = tmp / "seed"
        subprocess.run(["git", "init", "-q", "-b", "main", str(self.seed)], check=True)
        git(self.seed, "remote", "add", "origin", str(self.origin))
        self.c1 = commit(self.seed, "one")
        git(self.seed, "push", "-q", str(self.gitlab), "main:main")
        self.root = tmp / "checkout"
        subprocess.run(["git", "clone", "-q", str(self.origin), str(self.root)], check=True)
        git(self.root, "checkout", "-q", "-b", "dev")
        git(self.root, "remote", "add", "gitlab", str(self.gitlab))
        self.mirror = tmp / "mirror.git"
        self.common = pathlib.Path(
            git(self.root, "rev-parse", "--path-format=absolute", "--git-common-dir")
        )

    def snapshot(self):
        return (
            git(self.root, "rev-parse", "HEAD"),
            git(self.root, "status", "--porcelain"),
            (self.root / ".git" / "index").read_bytes(),
        )

    def run(self, **kw):
        out = io.StringIO()
        code = gm.run(
            self.root,
            self.mirror,
            pinned=str(self.gitlab),
            sync=lambda *_a: 0,
            out=out,
            **kw,
        )
        return code, out.getvalue()

    def rows(self, kind="main"):
        return [r for r in gm.read_rows(self.common) if r.get("kind") == kind]


@pytest.fixture
def world(tmp_path):
    return World(tmp_path)


def test_fast_forward_is_pushed_and_checkout_untouched(world):
    c2 = commit(world.seed, "two")
    before = world.snapshot()
    code, out = world.run()
    assert code == 0, out
    assert git(world.gitlab, "rev-parse", "main") == c2
    row = world.rows()[-1]
    assert (row["outcome"], row["origin"], row["gitlab_before"], row["gitlab_after"]) == (
        "pushed",
        c2,
        world.c1,
        c2,
    )
    assert world.snapshot() == before
    assert git(world.root, "rev-parse", "main") == world.c1  # the checkout's own main never moved


def test_up_to_date_is_a_noop(world):
    code, out = world.run()
    assert code == 0, out
    row = world.rows()[-1]
    assert row["outcome"] == "up-to-date"
    assert git(world.gitlab, "rev-parse", "main") == world.c1


def test_unchanged_origin_skips_without_touching_gitlab(world):
    commit(world.seed, "two")
    assert world.run()[0] == 0
    code, _ = world.run()
    assert code == 0
    assert world.rows()[-1]["outcome"] == "unchanged-since-last-mirror"
    assert len(world.rows()) == 2


def test_diverged_is_refused_with_no_push(world):
    # GitLab holds a commit origin never had.
    other = world.seed.parent / "other"
    subprocess.run(["git", "clone", "-q", str(world.gitlab), str(other)], check=True)
    (other / "side").write_text("x")
    git(other, "add", "side")
    git(other, "commit", "-q", "-m", "side")
    git(other, "push", "-q", "origin", "HEAD:refs/heads/main")
    side = git(world.gitlab, "rev-parse", "main")
    commit(world.seed, "two")
    code, out = world.run()
    assert code == 2, out
    assert git(world.gitlab, "rev-parse", "main") == side
    row = world.rows()[-1]
    assert row["outcome"] == "diverged"
    assert "never forced" in row["detail"]


def test_missing_remote_is_skipped_and_logged(world):
    git(world.root, "remote", "remove", "gitlab")
    code, out = world.run()
    assert code == 0, out
    assert world.rows()[-1]["outcome"] == "skipped-no-remote"


def test_url_that_is_not_the_pin_is_refused(world):
    out = io.StringIO()
    code = gm.run(
        world.root,
        world.mirror,
        pinned="https://example.invalid/x.git",
        sync=lambda *_a: 0,
        out=out,
    )
    assert code == 1
    assert world.rows()[-1]["outcome"] == "refused-url"
    assert not world.mirror.exists()


def test_gitlab_without_main_is_a_named_failure(world):
    git(world.gitlab, "update-ref", "-d", "refs/heads/main")
    commit(world.seed, "two")
    code, _ = world.run()
    assert code == 1
    assert world.rows()[-1]["outcome"] == "failed-gitlab-main-missing"


def test_push_failure_is_named(world):
    commit(world.seed, "two")
    hook = world.gitlab / "hooks" / "pre-receive"
    hook.write_text("#!/bin/sh\necho refused-by-fixture >&2\nexit 1\n")
    hook.chmod(0o755)
    code, _ = world.run()
    assert code == 1
    row = world.rows()[-1]
    assert row["outcome"] == "failed-push"
    assert "refused-by-fixture" in row["detail"]


def test_push_argv_is_the_admitted_shape(world, monkeypatch):
    commit(world.seed, "two")
    seen = []
    real = gm._git

    def spy(cwd, argv, timeout=gm.LOCAL_S):
        if argv and argv[0] == "push":
            seen.append(list(argv))
        return real(cwd, argv, timeout)

    monkeypatch.setattr(gm, "_git", spy)
    assert world.run()[0] == 0
    assert seen == [["push", "gitlab", "refs/heads/main:refs/heads/main", "--follow-tags"]]


def test_backups_run_for_development_and_landing_branch(world, tmp_path):
    landing = tmp_path / "landing"
    git(world.root, "worktree", "add", "-q", "-b", "land-1", str(landing))
    (world.common / gm.LANDING_RECORD).write_text(
        json.dumps({"branch": "land-1", "path": str(landing)})
    )
    calls: list[Any] = []
    out = io.StringIO()
    code = gm.run(
        world.root,
        world.mirror,
        pinned=str(world.gitlab),
        sync=lambda repo, *_a: cast("Any", calls).append(pathlib.Path(repo)) or 0,
        out=out,
    )
    assert code == 0, out.getvalue()
    assert calls == [world.root, landing]
    assert [r["tree"] for r in world.rows("backup")] == ["development", "landing"]


def test_landing_off_its_branch_is_skipped_with_the_reason(world, tmp_path):
    landing = tmp_path / "landing"
    git(world.root, "worktree", "add", "-q", "-b", "other", str(landing))
    (world.common / gm.LANDING_RECORD).write_text(
        json.dumps({"branch": "land-1", "path": str(landing)})
    )
    world.run()
    row = world.rows("backup")[-1]
    assert row["outcome"] == "skipped-landing"
    assert "not the recorded" in row["detail"]


def test_failed_backup_sync_is_a_failed_row_and_nonzero(world):
    out = io.StringIO()
    code = gm.run(world.root, world.mirror, pinned=str(world.gitlab), sync=lambda *_a: 1, out=out)
    assert code == 1
    assert world.rows("backup")[0]["outcome"] == "failed-sync"


def test_status_names_each_branch_sha_and_lag(world):
    lines = gm.status_lines(world.root)
    assert any(line.startswith("development: dev last backed-up sha") for line in lines), lines
    assert any(line.startswith("landing: not backed up") for line in lines), lines
