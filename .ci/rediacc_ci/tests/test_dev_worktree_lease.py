"""`./run.sh worktree lease` in throwaway repositories (PLAN-worktree-lease W2).

Nothing here touches a real checkout: `$REDIACC_CI_ROOT` points the verb at a fixture from W0's `worktree_spike.build_fixture`, whose submodule gitlink sits on a commit no remote holds. The code under test, `lease-seed.ts` and `tsx` still come from this checkout, so the seed is the real one.
"""

from __future__ import annotations

import datetime
import fcntl
import hashlib
import json
import os
import pathlib
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import types
from typing import Any, NamedTuple, cast

import pytest

from rediacc_ci import core_lease, paths
from rediacc_ci.dev import land_queue, lease_slim, lease_snapshot
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_spike as spike

SUB = "private/sub"
BRANCH = "0101-1"
LIVE_ONLY = "live-only"
ROOT_LOCK = {"packages": {"": {}, "node_modules/dep": {"version": "1.0.0"}}}
SUB_LOCK = {"packages": {"node_modules/z": {"version": "1.0.0"}}}
EMPTY_LOCK = {
    "name": "fx",
    "version": "1.0.0",
    "lockfileVersion": 3,
    "requires": True,
    "packages": {"": {"name": "fx", "version": "1.0.0"}},
}
# Every lease commit of a fixture carries both trailers `land` demands; this one serves no plan box (PLAN-tick-tracking T2).
RELEASE_NONE = "Release-Note: none -- fixture commit of the lease tests\n"
TRAILERS = (
    "PR-TASK: 1f877343\nPlan-Box: none -- fixture commit that serves no plan box\n" + RELEASE_NONE
)
# Past the old tree cap of 25, which agent/plans/PLAN-unlimited-writers.md removed: the lease verb now admits any number of trees.
CROWD = 30
BUILD_JS = (
    "const fs = require('fs');\n"
    "fs.mkdirSync('dist', { recursive: true });\n"
    "fs.writeFileSync('dist/built.txt', 'built\\n');\n"
)


def write_json(path, value):
    spike.write(path, json.dumps(value) + "\n")


def make_repo(base, *, live_branch=True, plant=False):
    """A console and submodule with tracked manifests, a live install, build output, caches and an e2e credential."""
    repo = spike.build_fixture(base, plant=plant)
    if plant:
        return repo
    root, live_sub = repo.root, repo.root / SUB
    write_json(live_sub / "package.json", {"name": "sub", "version": "1.0.0"})
    write_json(live_sub / "package-lock.json", SUB_LOCK)
    spike.commit_all(live_sub, "sub: manifest")
    write_json(live_sub / "node_modules" / ".package-lock.json", SUB_LOCK)
    write_json(live_sub / "node_modules" / "z" / "package.json", {"name": "z", "version": "1.0.0"})

    ignore = root / ".gitignore"
    spike.write(ignore, ignore.read_text(encoding="utf-8") + "dist/\n.env*\n.venv/\n.ci/cache/\n")
    # A landing always runs the narrow gates beside the lease's own checks; `ci` is their green stand-in.
    write_json(root / "package.json", {"name": "fx", "version": "1.0.0", "scripts": {"ci": "true"}})
    write_json(root / "package-lock.json", ROOT_LOCK)
    shared = root / "packages" / "shared"
    write_json(
        shared / "package.json",
        {
            "name": "@x/shared",
            "version": "1.0.0",
            "main": "index.js",
            "scripts": {"build": "node build.js"},
        },
    )
    spike.write(shared / "index.js", "module.exports = 'committed';\n")
    spike.write(shared / "build.js", BUILD_JS)
    spike.commit_all(root, "console: manifests")
    if live_branch:
        spike.must(root, "switch", "-q", "-c", BRANCH)
        spike.write(root / "second.txt", "on the live branch\n")
        spike.commit_all(root, "console: on the live branch")

    modules = root / "node_modules"
    spike.write(modules / "dep" / "index.js", "module.exports = 'dep';\n")
    write_json(modules / "dep" / "package.json", {"name": "dep", "version": "1.0.0"})
    write_json(modules / ".package-lock.json", {"packages": dict(ROOT_LOCK["packages"])})
    (modules / "@x").mkdir()
    (modules / "@x" / "shared").symlink_to("../../packages/shared")
    spike.write(shared / "dist" / "built.txt", "live\n")
    spike.write(root / ".venv" / "marker", "venv\n")
    spike.write(root / ".ci" / "cache" / "toolchain" / "marker", "tool\n")
    spike.write(root / "private" / "bin" / "tool", "binary\n")
    env_file = root / "packages" / "e2e-tests" / ".env"
    spike.write(env_file, "SECRET=1\n")
    env_file.chmod(0o600)
    return repo


def run_lease(root, *args, **extra):
    env = {
        **os.environ,
        "PYTHONPATH": str(paths.CI_DIR),
        paths.ROOT_ENV: str(root),
        **extra,
    }
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.dev.worktree", "lease", *args],
        cwd=str(paths.CI_DIR),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def shared_state(repo):
    """Everything a lease must leave alone in the main checkout. `info/exclude` is out: the box adds its three lines there on purpose."""
    store = repo.store(SUB)
    return {
        "console config": (repo.root / ".git" / "config").read_bytes(),
        "store config": (store / "config").read_bytes(),
        "console heads": spike.out(repo.root, "for-each-ref", "refs/heads"),
        "store heads": spike.out(store, "for-each-ref", "refs/heads"),
        "live status": spike.out(repo.root, "status", "--porcelain"),
        "live sub head": spike.out(repo.root / SUB, "rev-parse", "HEAD"),
    }


def holder_names(repo):
    return lease.trees_on_disk(repo.holder)


def leaves_nothing(repo, name):
    assert name not in holder_names(repo)
    assert not (repo.root / ".git" / lease.RECORD_DIR / ("%s.json" % name)).exists()
    assert spike.listed_trees(repo.root / ".git") == {str(repo.root)}
    store = repo.store(SUB)
    assert not [p for p in spike.listed_trees(store) if str(repo.holder) in p]


def locked_reason(store, tree):
    """The `locked` line of `tree` in `worktree list --porcelain`, or empty."""
    blocks = spike.out(store, "worktree", "list", "--porcelain").split("\n\n")
    for block in blocks:
        lines = block.splitlines()
        if lines and lines[0] == "worktree %s" % tree:
            return next((x for x in lines if x.startswith("locked")), "")
    return ""


def node_print(cwd, expression):
    return subprocess.run(
        ["node", "-p", expression],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        check=False,
    )


class Done(NamedTuple):
    repo: spike.Repo
    tree: pathlib.Path
    tip: str
    gitlink: str
    before: dict
    after: dict
    stdout: str


def _hermetic(patch: pytest.MonkeyPatch, tmp_path_factory) -> None:
    """The identity and config every git call here runs under; `hermetic_git` and the session-scoped `kept` both apply it."""
    identity = {
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.test",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.test",
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_CONFIG_GLOBAL": "/dev/null",
        "HOME": str(tmp_path_factory.mktemp("home")),
        "REDIACC_LEASE_TMP_BASE": str(tmp_path_factory.mktemp("lease-tmp")),
        "WORKLIST_SESSION_ID": "feedface99",
    }
    for key, value in identity.items():
        patch.setenv(key, value)
    patch.delenv("COMMIT_POLICY_OK", raising=False)


@pytest.fixture(scope="module", autouse=True)
def hermetic_git(tmp_path_factory):
    patch = pytest.MonkeyPatch()
    _hermetic(patch, tmp_path_factory)
    yield
    patch.undo()


@pytest.fixture(scope="module")
def done(tmp_path_factory):
    """One lease from a dirty live tree, read by every test that only looks at it.

    Module scope, built once per worker that draws a reader; the readers are many and cheap, so they stay spread rather than grouped (PLAN-ciquick-cpu.md W18 groups only `kept`, whose build is the expensive one).
    """
    repo = make_repo(tmp_path_factory.mktemp("done").resolve())
    spike.write(repo.root / "code.txt", "UNCOMMITTED\n")
    before = shared_state(repo)
    tip = spike.must(repo.root, "rev-parse", "HEAD")
    result = run_lease(repo.root, "--name", "proof")
    assert result.returncode == 0, result.stderr
    return Done(
        repo=repo,
        tree=pathlib.Path(result.stdout.splitlines()[-1]),
        tip=tip,
        gitlink=spike.must(repo.root, "rev-parse", "HEAD:%s" % SUB),
        before=before,
        after=shared_state(repo),
        stdout=result.stdout,
    )


@pytest.fixture
def repo(tmp_path):
    return make_repo(tmp_path.resolve())


def test_lease_head_is_detached_at_the_live_tip(done):
    assert spike.must(done.tree, "rev-parse", "HEAD") == done.tip
    assert spike.git(done.tree, "symbolic-ref", "-q", "HEAD").returncode != 0
    assert spike.out(done.tree, "branch", "--show-current") == ""


def test_lease_submodule_sits_at_a_gitlink_no_remote_holds(done):
    store = done.repo.store(SUB)
    held = spike.out(store, "for-each-ref", "--contains", done.gitlink, "refs/remotes")
    assert not held, "fixture control: this gitlink must be local-only"
    sub = done.tree / SUB
    assert spike.must(sub, "rev-parse", "HEAD") == done.gitlink
    assert spike.git(sub, "symbolic-ref", "-q", "HEAD").returncode != 0
    assert spike.must(sub, "rev-parse", "--show-toplevel") == str(sub)
    status = spike.must(done.tree, "submodule", "status", "--", SUB)
    assert status.split()[:2] == [done.gitlink, SUB]


def test_lease_shared_config_stays_byte_identical(done):
    for key in ("console config", "store config"):
        assert done.after[key] == done.before[key], key


def test_lease_config_control_a_shared_write_from_the_lease_goes_red(done):
    """Quick-clone's `git config submodule.<name>.url`, run in a lease, rewrites the live config: the reason the check above can fail."""
    config = done.repo.root / ".git" / "config"
    saved = config.read_bytes()
    try:
        spike.must(done.tree, "config", "submodule.%s.url" % SUB, "/somewhere")
        assert config.read_bytes() != saved
    finally:
        config.write_bytes(saved)


def test_lease_status_is_empty_with_every_seed_in_place(done):
    assert spike.git(done.tree, "status", "--porcelain").stdout == ""
    assert spike.git(done.tree / SUB, "status", "--porcelain").stdout == ""
    assert (done.tree / ".venv").is_symlink(), "the link only the exclude line hides"
    assert (done.repo.root / ".gitignore").read_text(encoding="utf-8").count(".venv/") == 1


def test_lease_leaves_refs_and_the_live_tree_alone(done):
    for key in ("console heads", "store heads", "live status", "live sub head"):
        assert done.after[key] == done.before[key], key
    assert (done.repo.root / "code.txt").read_text(encoding="utf-8") == "UNCOMMITTED\n"
    assert (done.tree / "code.txt").read_text(encoding="utf-8") == "console\n"


def test_lease_workspace_package_resolves_inside_the_tree(done):
    result = node_print(done.tree, "require.resolve('@x/shared')")
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == str(done.tree / "packages" / "shared" / "index.js")


def test_lease_seed_links_copies_and_hard_links_by_kind(done):
    root, tree = done.repo.root, done.tree
    for rel in ("node_modules/dep/index.js", "private/bin/tool", f"{SUB}/node_modules/z/c.js"):
        assert (tree / rel).stat().st_ino == (root / rel).stat().st_ino, rel
    assert not (tree / "node_modules").is_symlink()
    assert os.readlink(tree / ".venv") == str(root / ".venv")
    assert os.readlink(tree / ".ci" / "cache" / "toolchain") == str(
        root / ".ci" / "cache" / "toolchain"
    )
    built = pathlib.PurePath("packages", "shared", "dist", "built.txt")
    assert (tree / built).read_text(encoding="utf-8") == "live\n"
    assert (tree / built).stat().st_ino != (root / built).stat().st_ino
    copied = tree / "packages" / "e2e-tests" / ".env"
    assert copied.read_text(encoding="utf-8") == "SECRET=1\n"
    assert copied.stat().st_mode & 0o777 == 0o600
    assert (tree / "node_modules" / "node_modules").exists() is False


def test_lease_seed_state_files_do_not_outlive_the_seed(done):
    assert sorted(p.name for p in done.repo.holder.iterdir()) == ["proof"]


def test_lease_last_stdout_line_is_the_only_line_and_a_normalized_path(done):
    lines = done.stdout.splitlines()
    assert lines == [str(done.tree)]
    assert done.tree.is_absolute()
    assert str(done.tree) == os.path.realpath(done.tree)
    assert done.tree.parent == done.repo.holder


def test_lease_is_locked_in_both_stores(done):
    wanted = "locked lease:proof"
    assert locked_reason(done.repo.root / ".git", done.tree) == wanted
    assert locked_reason(done.repo.store(SUB), done.tree / SUB) == wanted


def test_lease_record_names_owner_and_every_base(done):
    path = done.repo.root / ".git" / lease.RECORD_DIR / "proof.json"
    record = json.loads(path.read_text(encoding="utf-8"))
    assert record["id"] == "proof"
    assert record["path"] == str(done.tree)
    assert record["owner"] == "feedface"
    assert record["agent"] == ""
    assert record["base"] == {".": done.tip, SUB: done.gitlink}
    assert record["created_at"].endswith("Z")


def test_lease_refuses_an_id_that_exists_and_keeps_the_tree(done):
    result = run_lease(done.repo.root, "--name", "proof")
    assert result.returncode == 1
    assert "already exists" in result.stderr
    assert result.stdout == ""
    assert spike.must(done.tree, "rev-parse", "HEAD") == done.tip


def test_lease_refuses_to_run_from_a_lease(done):
    result = run_lease(done.tree, "--name", "nested")
    assert result.returncode == 1
    assert "not a main checkout" in result.stderr
    assert not (done.tree / ".claude" / "worktrees").exists()


def test_lease_help_touches_nothing(done):
    before = sorted(p.name for p in done.repo.holder.iterdir())
    state = shared_state(done.repo)
    for flag in ("--help", "-h"):
        for root in (done.repo.root, done.repo.root / "no-such-directory"):
            result = run_lease(root, flag)
            assert result.returncode == 0
            assert result.stdout.startswith("Usage: ./run.sh worktree lease")
            assert result.stderr == ""
    assert sorted(p.name for p in done.repo.holder.iterdir()) == before
    assert shared_state(done.repo) == state


@pytest.mark.parametrize(
    "args",
    [
        ["--bogus"],
        ["surplus"],
        ["--name"],
        ["--name", "../x"],
        ["--name", "a/b"],
        ["--name", ".hidden"],
        ["--name", "spike-x"],
        ["--owner", "a/b"],
    ],
)
def test_lease_refuses_a_bad_argument_before_any_git(tmp_path, args):
    missing = tmp_path / "not-a-repository"
    missing.mkdir()
    result = run_lease(missing, *args)
    assert result.returncode == 1
    assert result.stdout == ""
    assert list(missing.iterdir()) == []


def fill_to(repo, n):
    """`n` plain directories in the holder: `trees_on_disk` counts every directory, so they stand in for trees without a git tree each."""
    holder = repo.root / spike.HOLDER
    for i in range(n):
        (holder / ("filler-%02d" % i)).mkdir(parents=True, exist_ok=True)


def test_lease_past_the_old_tree_cap_is_admitted(repo):
    fill_to(repo, CROWD)
    first = run_lease(repo.root, "--name", "one")
    assert first.returncode == 0, first.stderr
    second = run_lease(repo.root, "--name", "two")
    assert second.returncode == 0, second.stderr
    assert pathlib.Path(second.stdout.strip().splitlines()[-1]) == repo.root / spike.HOLDER / "two"
    names = holder_names(repo)
    assert "one" in names
    assert "two" in names
    assert len(names) == CROWD + 2, names


def test_lease_generated_ids_count_up_and_exclude_lines_land_once(repo):
    first = run_lease(repo.root, "--owner", "abcd1234")
    second = run_lease(repo.root, "--owner", "abcd1234")
    third = run_lease(repo.root)
    assert first.returncode == second.returncode == third.returncode == 0, third.stderr
    assert holder_names(repo) == ["abcd1234-1", "abcd1234-2", "feedface-1"]
    lines = (repo.root / ".git" / "info" / "exclude").read_text(encoding="utf-8").splitlines()
    for line in lease.EXCLUDE_LINES:
        assert lines.count(line) == 1, line


def test_lease_on_main_with_one_live_branch_takes_that_branchs_tip(repo):
    tip = spike.must(repo.root, "rev-parse", "HEAD")
    spike.must(repo.root, "switch", "-q", "main")
    assert spike.must(repo.root, "rev-parse", "HEAD") != tip, "fixture control"
    result = run_lease(repo.root, "--name", "t")
    assert result.returncode == 0, result.stderr
    assert spike.must(result.stdout.strip(), "rev-parse", "HEAD") == tip


def test_lease_between_branches_takes_main(tmp_path):
    repo = make_repo(tmp_path.resolve(), live_branch=False)
    result = run_lease(repo.root, "--name", "t")
    assert result.returncode == 0, result.stderr
    head = spike.must(result.stdout.strip(), "rev-parse", "HEAD")
    assert head == spike.must(repo.root, "rev-parse", "refs/heads/main")


def test_lease_dirty_shared_source_builds_in_the_tree_instead_of_copying(repo):
    shared = repo.root / "packages" / "shared"
    spike.write(shared / "index.js", "module.exports = 'DIRTY';\n")
    result = run_lease(repo.root, "--name", "t")
    assert result.returncode == 0, result.stderr
    tree = pathlib.Path(result.stdout.strip())
    assert (tree / "packages" / "shared" / "dist" / "built.txt").read_text(
        encoding="utf-8"
    ) == "built\n"
    assert (shared / "dist" / "built.txt").read_text(encoding="utf-8") == "live\n"


def test_lease_stale_seeded_dist_is_rebuilt_from_the_lease_source(repo):
    """Clean source with a dist older than it (the live build never re-ran) is built again in the lease."""
    shared = repo.root / "packages" / "shared"
    past = shared.joinpath("index.js").stat().st_mtime - 3600
    os.utime(shared / "dist" / "built.txt", (past, past))
    result = run_lease(repo.root, "--name", "t")
    assert result.returncode == 0, result.stderr
    tree = pathlib.Path(result.stdout.strip())
    assert (tree / "packages" / "shared" / "dist" / "built.txt").read_text(
        encoding="utf-8"
    ) == "built\n"
    assert "built in the lease" in result.stderr


def test_lease_current_seeded_dist_is_copied_without_a_build(repo):
    """Control: a dist newer than its source is copied, and no build runs."""
    shared = repo.root / "packages" / "shared"
    future = shared.joinpath("index.js").stat().st_mtime + 3600
    os.utime(shared / "dist" / "built.txt", (future, future))
    result = run_lease(repo.root, "--name", "t")
    assert result.returncode == 0, result.stderr
    tree = pathlib.Path(result.stdout.strip())
    assert (tree / "packages" / "shared" / "dist" / "built.txt").read_text(
        encoding="utf-8"
    ) == "live\n"
    assert "built in the lease" not in result.stderr


def test_lease_package_absent_from_the_tree_is_refused_not_read_from_live(repo):
    """The lockfile at the tip no longer holds what the live root has installed, so the real install leaves packages out and only the upward walk would find them."""
    root = repo.root
    write_json(root / "package-lock.json", EMPTY_LOCK)
    spike.commit_all(root, "console: lockfile moved past the live install")
    modules = root / "node_modules"
    spike.write(modules / LIVE_ONLY / "index.js", "module.exports = 'live';\n")
    hidden = {
        "packages": {**ROOT_LOCK["packages"], "node_modules/%s" % LIVE_ONLY: {"version": "1"}}
    }
    write_json(modules / ".package-lock.json", hidden)

    probe = repo.holder / "probe"
    probe.mkdir(parents=True)
    walked = node_print(probe, "require.resolve('%s')" % LIVE_ONLY)
    probe.rmdir()
    assert walked.stdout.strip() == str(modules / LIVE_ONLY / "index.js"), (
        "control: the upward walk reaches the live node_modules, so the refusal guards something"
    )

    before = shared_state(repo)
    result = run_lease(root, "--name", "t")
    assert result.returncode == 1, result.stdout
    assert "resolve upward" in result.stderr
    assert LIVE_ONLY in result.stderr
    assert result.stdout == ""
    leaves_nothing(repo, "t")
    assert shared_state(repo) == before


def test_lease_missing_gitlink_commit_is_refused_and_leaves_nothing(tmp_path):
    repo = make_repo(tmp_path.resolve(), plant=True)
    before = shared_state(repo)
    result = run_lease(repo.root, "--name", "t")
    assert result.returncode == 1, result.stdout
    assert spike.MISSING_SHA in result.stderr
    assert result.stdout == ""
    leaves_nothing(repo, "t")
    assert shared_state(repo) == before


# --------------------------------------------------------------------------- pins (W4) ---------------------------------------------------------------------------
#
# These run the repository's real hook directory, as `core.hooksPath` does on a real checkout, so a pin that moves came through the real `post-commit` shim and every other real hook admitted the commit.

HOOKS = paths.CI_DIR.parent / ".claude" / "rediacc_hooks" / "git"
PIN_ID = "p"
PIN_REF = spike.PIN_SPACE + PIN_ID


class Pinned(NamedTuple):
    repo: spike.Repo
    tree: pathlib.Path


def real_hooks(repo):
    for checkout in (repo.root, repo.root / SUB):
        spike.must(checkout, "config", "core.hooksPath", str(HOOKS))


def run_worktree_hook(root, verb, payload):
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.dev.worktree", verb],
        cwd=str(paths.CI_DIR),
        env=gc_env(root),
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        check=False,
    )


def test_lease_hook_prints_the_tree_and_records_the_agent(repo):
    done = run_worktree_hook(
        repo.root, "lease-hook", {"name": "agent-a123", "session_id": "abcd1234ffff"}
    )
    assert done.returncode == 0, done.stderr
    tree = pathlib.Path(done.stdout.strip().splitlines()[-1])
    assert tree == repo.root / spike.HOLDER / "agent-a123"
    assert spike.out(tree, "branch", "--show-current") == ""
    record = json.loads((repo.root / ".git" / lease.RECORD_DIR / "agent-a123.json").read_text())
    assert (record["owner"], record["agent"]) == ("abcd1234", "a123")


def test_lease_hook_past_the_old_tree_cap_prints_the_tree(repo):
    make_tree(repo, "first")
    fill_to(repo, CROWD)
    done = run_worktree_hook(repo.root, "lease-hook", {"name": "agent-b", "session_id": "abcd1234"})
    assert done.returncode == 0, done.stderr
    assert (
        pathlib.Path(done.stdout.strip().splitlines()[-1]) == repo.root / spike.HOLDER / "agent-b"
    )


def test_gc_hook_on_a_dirty_tree_exits_non_zero_with_the_tree_intact(repo):
    tree = make_tree(repo, "dirty-hook")
    spike.write(tree / "scratch.txt", "work\n")
    done = run_worktree_hook(repo.root, "gc-hook", {"worktree_path": str(tree)})
    assert done.returncode != 0
    assert (tree / "scratch.txt").is_file()


def test_gc_hook_on_a_clean_tree_exits_zero_with_the_tree_gone(repo):
    made = run_lease(repo.root, "--name", "clean-hook", "--owner", "cli")
    assert made.returncode == 0, made.stderr
    tree = pathlib.Path(made.stdout.strip())
    done = run_worktree_hook(repo.root, "gc-hook", {"worktree_path": str(tree)})
    assert done.returncode == 0, done.stderr
    assert not tree.exists()


def test_gc_hook_refuses_a_path_outside_the_holder(repo):
    done = run_worktree_hook(repo.root, "gc-hook", {"worktree_path": str(repo.root / "docs")})
    assert done.returncode != 0
    assert "no lease tree" in done.stderr


def age_record(root, name):
    """Move the record's `created_at` past the window in which a sweep expects a writer to show up."""
    path = root / ".git" / lease.RECORD_DIR / ("%s.json" % name)
    record = json.loads(path.read_text(encoding="utf-8"))
    record["created_at"] = "2020-01-01T00:00:00Z"
    path.write_text(json.dumps(record), encoding="utf-8")


def settle_snapshot(root, name, deadline_s=300.0):
    """Wait for the detached snapshot build the `lease` verb starts (`lease_snapshot.spawn_write`) to finish. It runs `git status` with its cwd inside every lease tree, and a gc run that reads the process list meanwhile keeps the tree under rule 2 (`1 process(es) work inside it`), which under load turned `deleted 1` and `1 not fully removed` into `KEEP`. The build is done once the snapshot names the lease, its lock is taken without blocking and no rebuild mark is pending; a lock held past `deadline_s` fails the wait instead of hanging it."""
    target = lease_snapshot.snapshot_path(root)
    lock = target.with_name(target.name + lease_snapshot.LOCK_SUFFIX)
    stop = time.monotonic() + deadline_s
    while time.monotonic() < stop:
        try:
            named = name in json.loads(target.read_text(encoding="utf-8"))["leases"]
        except (OSError, ValueError, KeyError):
            named = False
        if named and lock.exists():
            with open(lock, "a", encoding="utf-8") as handle:
                try:
                    fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    # A builder still holds the lock: the build is not done, so poll again within the deadline.
                    time.sleep(0.05)
                    continue
                if not target.with_name(target.name + lease_snapshot.PENDING_SUFFIX).exists():
                    return
        time.sleep(0.05)
    message = "the snapshot build for lease %s did not finish in %ss" % (name, deadline_s)
    raise AssertionError(message)


def test_settle_snapshot_fails_at_its_deadline_while_a_builder_holds_the_lock(tmp_path):
    """Review 2c4d4b90.1: the wait is bounded even when the build lock is never released."""
    target = lease_snapshot.snapshot_path(tmp_path)
    target.parent.mkdir(parents=True)
    target.write_text(json.dumps({"leases": {"held": {}}}), encoding="utf-8")
    lock = target.with_name(target.name + lease_snapshot.LOCK_SUFFIX)

    def hung(*_args):
        pytest.fail("settle_snapshot blocked on the lock past its deadline")

    previous = signal.signal(signal.SIGALRM, hung)
    signal.alarm(20)
    try:
        with open(lock, "a", encoding="utf-8") as builder:
            fcntl.flock(builder, fcntl.LOCK_EX)
            with pytest.raises(AssertionError, match="did not finish"):
                settle_snapshot(tmp_path, "held", deadline_s=0.5)
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, previous)


def test_settle_snapshot_is_not_done_while_a_rebuild_mark_is_pending(tmp_path):
    """Review 7afa9fed.1: a free lock with a `.pending` mark is a build about to run again."""
    target = lease_snapshot.snapshot_path(tmp_path)
    target.parent.mkdir(parents=True)
    target.write_text(json.dumps({"leases": {"held": {}}}), encoding="utf-8")
    lock = target.with_name(target.name + lease_snapshot.LOCK_SUFFIX)
    lock.touch()
    pending = target.with_name(target.name + lease_snapshot.PENDING_SUFFIX)
    pending.touch()
    with pytest.raises(AssertionError, match="did not finish"):
        settle_snapshot(tmp_path, "held", deadline_s=0.3)
    pending.unlink()
    settle_snapshot(tmp_path, "held", deadline_s=5)


def make_tree(repo, name, *, fresh=False):
    """A lease tree, aged by default, since most tests ask about the other rules and a fresh tree is kept whatever they say."""
    result = run_lease(repo.root, "--name", name)
    assert result.returncode == 0, result.stderr
    # The build first: it reads the record, and one it met half rewritten left the lease out of the snapshot for good, so the wait ran its whole 300 s.
    settle_snapshot(repo.root, name)
    if not fresh:
        age_record(repo.root, name)
    return pathlib.Path(result.stdout.strip())


def test_a_record_is_aged_only_after_the_snapshot_build_has_read_it(gc_repo, monkeypatch):
    seen = []
    real = age_record

    def aged(root, name):
        target = lease_snapshot.snapshot_path(root)
        seen.append(target.exists() and name in json.loads(target.read_text())["leases"])
        real(root, name)

    monkeypatch.setitem(globals(), "age_record", aged)
    make_tree(gc_repo, "order")
    assert seen == [True]


def commit_file(tree, name, *, env=None):
    """Commit one new file in `tree`. Returns the finished `git commit`, with its hooks' stderr."""
    spike.write(tree / name, "%s\n" % name)
    spike.must(tree, "add", "--", name)
    return spike.git(
        tree,
        *("commit", "--no-gpg-sign", "-m", "feat: %s\n\n%s" % (name, TRAILERS)),
        env=env,
    )


def committed(tree, name):
    done = commit_file(tree, name)
    assert done.returncode == 0, done.stderr
    assert "pin not moved" not in done.stderr, done.stderr
    return spike.must(tree, "rev-parse", "HEAD")


def pin_at(cwd, ref=PIN_REF):
    return spike.out(cwd, "rev-parse", "--verify", "-q", ref)


def run_pin_verb(cwd, *args):
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.dev.worktree_lease", "pin", *args],
        cwd=str(cwd),
        env={**os.environ, "PYTHONPATH": str(paths.CI_DIR)},
        capture_output=True,
        text=True,
        check=False,
    )


@pytest.fixture
def pinned(tmp_path, monkeypatch):
    # The lease is made in this process before the real hooks go live, and without the dependency seed and its verify: a pin reads none of them, and the two tree adds ran the hooks for about 1.7 s each.
    monkeypatch.setattr(lease, "_run_seed", lambda *_args: None)
    monkeypatch.setattr(lease, "_verify", lambda *_args: None)
    repo = make_repo(tmp_path.resolve())
    tree = pathlib.Path(lease.make_lease(repo.root, name=PIN_ID))
    age_record(repo.root, PIN_ID)
    real_hooks(repo)
    return Pinned(repo, tree)


def test_pin_shim_is_an_executable_copy_of_its_siblings():
    shim = HOOKS / "post-commit"
    assert os.access(shim, os.X_OK)
    assert shim.read_bytes() == (HOOKS / "pre-push").read_bytes()


def test_pin_commit_moves_it_and_main_and_another_lease_see_it(pinned):
    repo, tree = pinned
    other = make_tree(repo, "other")
    assert pin_at(repo.root) == "", "fixture control: making a lease pins nothing"
    first = committed(tree, "one.txt")
    assert pin_at(repo.root) == first
    assert pin_at(other) == first
    second = committed(tree, "two.txt")
    assert second != first
    assert pin_at(repo.root) == second
    assert pin_at(other) == second


def test_pin_control_a_commit_with_no_post_commit_hook_moves_nothing(tmp_path):
    """The fixture's own hook directory holds only `pre-commit`, so the moves above are the shim's work."""
    repo = make_repo(tmp_path.resolve())
    tree = make_tree(repo, PIN_ID)
    committed(tree, "one.txt")
    assert pin_at(repo.root) == ""


def test_pin_singular_spelling_is_invisible_from_main_the_reason_for_the_plural(pinned):
    repo, tree = pinned
    other = make_tree(repo, "other")
    singular = "refs/worktree/%s" % PIN_ID
    sha = spike.must(tree, "rev-parse", "HEAD")
    spike.must(tree, "update-ref", singular, sha)
    assert pin_at(tree, singular) == sha
    assert pin_at(repo.root, singular) == ""
    assert pin_at(other, singular) == ""


def test_pin_keeps_the_commit_through_tree_removal_and_gc(pinned):
    repo, tree = pinned
    sha = committed(tree, "kept.txt")
    blob = spike.must(tree, "rev-parse", "HEAD:kept.txt")
    unpinned = spike.must(repo.root, "commit-tree", "HEAD^{tree}", "-m", "control")
    spike.must(repo.root, "worktree", "unlock", str(tree))
    spike.must(repo.root, "worktree", "remove", "--force", str(tree))
    assert not tree.exists()
    assert str(tree) not in spike.listed_trees(repo.root / ".git")
    spike.must(repo.root, "gc", "--prune=now", "--quiet")
    assert pin_at(repo.root) == sha
    for held in (sha, blob):
        assert spike.git(repo.root, "cat-file", "-e", held).returncode == 0, held
    assert spike.git(repo.root, "cat-file", "-e", unpinned).returncode != 0, (
        "control: gc must collect an unreferenced commit, or this test proves nothing"
    )


def test_pin_reference_transaction_admits_it_with_the_hook_live(pinned):
    repo, tree = pinned
    sha = spike.must(tree, "rev-parse", "HEAD")
    moved = spike.git(tree, "update-ref", PIN_REF, sha)
    assert moved.returncode == 0, moved.stderr
    assert pin_at(repo.root) == sha
    refused = spike.git(tree, "branch", "second")
    assert refused.returncode != 0, "control: the hook is live, and it refuses a second branch"
    assert "commit-policy" in refused.stderr
    assert spike.out(repo.root, "rev-parse", "--verify", "-q", "refs/heads/second") == ""


def test_pin_commit_in_the_main_checkout_moves_nothing(pinned):
    repo, tree = pinned
    held = committed(tree, "lease.txt")
    live_sub = repo.root / SUB
    refs_of = "--format=%(refname) %(objectname)"
    console = spike.must(repo.root, "for-each-ref", refs_of, spike.PIN_SPACE)
    assert console == "%s %s" % (PIN_REF, held)
    committed(repo.root, "main.txt")
    # Setup, not the claim: the branch is cut with the hooks off, so the one commit below is the only hooked step in the module store.
    spike.must(live_sub, "-c", "core.hooksPath=/dev/null", "switch", "-q", "-c", BRANCH)
    committed(live_sub, "main-sub.txt")
    assert spike.must(repo.root, "for-each-ref", refs_of, spike.PIN_SPACE) == console
    assert spike.must(live_sub, "for-each-ref", refs_of, spike.PIN_SPACE) == ""


def test_pin_stays_when_head_does_not_descend_from_it(pinned):
    repo, tree = pinned
    base = spike.must(tree, "rev-parse", "HEAD")
    held = committed(tree, "held.txt")
    spike.must(tree, "reset", "-q", "--hard", base)
    done = commit_file(tree, "other.txt")
    assert done.returncode == 0, done.stderr
    head = spike.must(tree, "rev-parse", "HEAD")
    assert head != held
    assert spike.git(tree, "merge-base", "--is-ancestor", held, head).returncode != 0
    assert pin_at(repo.root) == held
    assert "stays at %s" % held in done.stderr
    assert "pin not moved" not in done.stderr


def test_pin_only_blob_is_in_log_all_and_not_reachable_in_a_clone(pinned, tmp_path):
    """The limit Design 3 writes down: a `git log --all` reader finds a blob cited only from an unlanded commit, and a clone does not, because no `refs/worktrees/*` crosses.

    `--local` hard-links the whole object directory, so the blob's bytes do arrive there, unreachable: `cat-file` answers and `log --all` does not. A transport clone, the shape of CI's checkout, lacks the bytes as well.
    """
    repo, tree = pinned
    sha = committed(tree, "only-here.txt")
    blob = spike.must(tree, "rev-parse", "HEAD:only-here.txt")
    finder = ("log", "--all", "--format=%H", "--find-object=%s" % blob)
    assert spike.must(repo.root, *finder) == sha
    local, transport = tmp_path / "local", tmp_path / "transport"
    spike.must(tmp_path, "clone", "-q", "--local", str(repo.root), str(local))
    spike.must(tmp_path, "clone", "-q", "--no-local", str(repo.root), str(transport))
    for clone in (local, transport):
        assert spike.must(clone, *finder) == "", clone
        assert spike.must(clone, "for-each-ref", spike.PIN_SPACE) == "", clone
        assert spike.git(clone, "rev-parse", "--verify", "-q", PIN_REF).returncode != 0, clone
    assert spike.git(local, "cat-file", "-e", blob).returncode == 0
    assert spike.git(transport, "cat-file", "-e", blob).returncode != 0


def test_pin_of_a_submodule_tree_lands_in_its_module_store(pinned):
    repo, tree = pinned
    sha = committed(tree / SUB, "sub.txt")
    assert pin_at(repo.store(SUB)) == sha
    assert pin_at(repo.root / SUB) == sha
    assert pin_at(repo.root) == "", "the console's own pin is the console tree's"
    console = committed(tree, "console.txt")
    assert pin_at(repo.root) == console
    assert pin_at(repo.store(SUB)) == sha


def test_pin_moves_under_the_operators_override(pinned):
    repo, tree = pinned
    done = commit_file(tree, "over.txt", env={"COMMIT_POLICY_OK": "1"})
    assert done.returncode == 0, done.stderr
    assert pin_at(repo.root) == spike.must(tree, "rev-parse", "HEAD")


def test_pin_verb_from_a_subdirectory_moves_it_and_a_repeat_changes_nothing(pinned):
    repo, tree = pinned
    head = spike.must(tree, "rev-parse", "HEAD")
    deeper = tree / "packages" / "shared"
    for _ in range(2):
        result = run_pin_verb(deeper)
        assert result.returncode == 0, result.stderr
        assert result.stdout == ""
        assert result.stderr == ""
        assert pin_at(repo.root) == head


@pytest.mark.parametrize("args", [(), ("surplus",)])
def test_pin_verb_refuses_outside_a_lease_or_with_an_argument(pinned, args):
    repo, tree = pinned
    where = repo.root if not args else tree
    result = run_pin_verb(where, *args)
    assert result.returncode == 1
    assert result.stdout == ""
    assert pin_at(repo.root) == ""


LAND_ID = "ld"


class Landing(NamedTuple):
    repo: spike.Repo
    tree: pathlib.Path
    sub_sha: str
    console_sha: str


def run_land(root, *args):
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.dev.worktree", "land", *args],
        cwd=str(paths.CI_DIR),
        env={**os.environ, "PYTHONPATH": str(paths.CI_DIR), paths.ROOT_ENV: str(root)},
        capture_output=True,
        text=True,
        check=False,
    )


def run_printed(root, lines, tmp_path):
    """Run each printed line as printed, with `<msg>` standing for a message file. Returns the finished runs."""
    message = tmp_path / "gitlink-msg.txt"
    message.write_text("chore: bump the gitlink\n\nPR-TASK: 1f877343\n", encoding="utf-8")
    runs = []
    for line in lines:
        words = [str(message) if w == "<msg>" else w for w in shlex.split(line)]
        assert words[0] == "git", line
        runs.append(spike.git(root, *words[1:]))
    return runs


def sub_commit(tree, name):
    sub = tree / SUB
    spike.write(sub / name, "%s\n" % name)
    spike.must(sub, "add", "--", name)
    spike.must(sub, "commit", "--no-gpg-sign", "-m", "sub: %s\n\n%s" % (name, TRAILERS))
    return spike.must(sub, "rev-parse", "HEAD")


def unlanded_in(repo, tree, key=".", pin=""):
    """What the lease tool reads as unlanded for one repo of lease LAND_ID."""
    live = repo.root if key == "." else repo.root / key
    where = tree if key == "." else tree / key
    tip = spike.must(live, "rev-parse", "HEAD")
    head = spike.must(where, "rev-parse", "HEAD")
    return lease.unlanded(where, head, pin, tip, "")


@pytest.fixture
def landing(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = make_tree(repo, LAND_ID)
    sub_sha = sub_commit(tree, "sub-new.txt")
    committed(tree, "feat.txt")
    return Landing(repo, tree, sub_sha, spike.must(tree, "rev-parse", "HEAD"))


def test_land_printed_lines_run_as_printed_land_the_submodule_first_and_rebump(landing, tmp_path):
    repo, _tree, sub_sha, console_sha = landing
    before = spike.must(repo.root, "rev-parse", "HEAD")
    result = run_land(repo.root, LAND_ID)
    assert result.returncode == 0, result.stderr
    lines = result.stdout.splitlines()
    assert lines == [
        "git -C %s cherry-pick -x %s" % (SUB, sub_sha),
        "git add -- %s" % SUB,
        "git commit -F <msg> -- %s" % SUB,
        "git cherry-pick -x %s" % console_sha,
    ]
    assert spike.must(repo.root, "rev-parse", "HEAD") == before
    for finished in run_printed(repo.root, lines, tmp_path):
        assert finished.returncode == 0, finished.stderr
    live_sub = spike.must(repo.root / SUB, "rev-parse", "HEAD")
    assert live_sub != sub_sha
    bump = spike.must(repo.root, "rev-parse", "HEAD~1:%s" % SUB)
    assert bump == live_sub
    assert (repo.root / "feat.txt").is_file()
    assert (repo.root / SUB / "sub-new.txt").is_file()


def test_land_with_a_submodule_commit_prints_the_gitlink_step_and_the_sha_reminder(landing):
    result = run_land(landing.repo.root, LAND_ID)
    assert result.returncode == 0, result.stderr
    assert "git commit -F <msg> -- %s" % SUB in result.stdout.splitlines()
    assert "%s: the gitlink commit" % SUB in result.stderr
    assert "bumped short sha" in result.stderr


def test_land_control_with_only_console_commits_prints_no_gitlink_step(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = make_tree(repo, LAND_ID)
    console_sha = committed(tree, "only.txt")
    result = run_land(repo.root, LAND_ID)
    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines() == ["git cherry-pick -x %s" % console_sha]
    assert "gitlink" not in result.stderr


def test_land_source_sha_reads_landed_afterwards_by_patch_id(landing, tmp_path):
    repo, tree, sub_sha, console_sha = landing
    assert unlanded_in(repo, tree) == [console_sha]
    assert unlanded_in(repo, tree, SUB) == [sub_sha]
    lines = run_land(repo.root, LAND_ID).stdout.splitlines()
    for finished in run_printed(repo.root, lines, tmp_path):
        assert finished.returncode == 0, finished.stderr
    tip = spike.must(repo.root, "rev-parse", "HEAD")
    assert spike.out(tree, "cherry", tip, console_sha).startswith("- ")
    assert unlanded_in(repo, tree) == []
    assert unlanded_in(repo, tree, SUB) == []
    again = run_land(repo.root, LAND_ID)
    assert again.returncode == 0
    assert again.stdout == ""


def conflicted(landing):
    """A lease commit and a live commit both rewriting second.txt, so the pick stops and the resolution differs from the source patch."""
    repo, tree, _, _ = landing
    spike.write(tree / "second.txt", "lease version\n")
    spike.must(tree, "add", "--", "second.txt")
    spike.must(tree, "commit", "--no-gpg-sign", "-m", "feat: edit\n\n" + TRAILERS)
    source = spike.must(tree, "rev-parse", "HEAD")
    spike.write(repo.root / "second.txt", "live version\n")
    spike.commit_all(repo.root, "console: live edit")
    return source


def pick_with_resolution(repo, source):
    stopped = spike.git(repo.root, "cherry-pick", "-x", source)
    assert stopped.returncode != 0
    spike.write(repo.root / "second.txt", "resolved by hand\n")
    spike.must(repo.root, "add", "--", "second.txt")
    return spike.git(repo.root, "-c", "core.editor=true", "cherry-pick", "--continue")


def test_land_conflict_resolved_pick_reads_landed_by_its_x_line_not_by_patch_id(landing):
    repo, tree, _, _ = landing
    source = conflicted(landing)
    done = pick_with_resolution(repo, source)
    assert done.returncode == 0, done.stderr
    tip = spike.must(repo.root, "rev-parse", "HEAD")
    assert "(cherry picked from commit %s)" % source in spike.must(
        repo.root, "log", "-1", "--format=%B"
    )
    assert "+ %s" % source in spike.out(tree, "cherry", tip, source)
    assert source not in unlanded_in(repo, tree)


def test_land_control_without_the_x_reader_the_resolved_pick_reads_unlanded(landing, monkeypatch):
    repo, tree, _, _ = landing
    source = conflicted(landing)
    assert pick_with_resolution(repo, source).returncode == 0
    monkeypatch.setattr(lease._hook_module("wl_worktrees"), "PICKED_LINE", "(no such line %s)")
    assert source in unlanded_in(repo, tree)


def test_land_without_x_the_resolved_pick_reads_unlanded_the_reason_for_the_flag(landing):
    repo, tree, _, _ = landing
    source = conflicted(landing)
    stopped = spike.git(repo.root, "cherry-pick", source)
    assert stopped.returncode != 0
    spike.write(repo.root / "second.txt", "resolved by hand\n")
    spike.must(repo.root, "add", "--", "second.txt")
    assert (
        spike.git(repo.root, "-c", "core.editor=true", "cherry-pick", "--continue").returncode == 0
    )
    assert source in unlanded_in(repo, tree)


def test_land_commit_without_a_pr_task_trailer_exits_1_with_no_lines(landing):
    repo, tree, _, _ = landing
    spike.write(tree / "bare.txt", "bare\n")
    spike.must(tree, "add", "--", "bare.txt")
    spike.must(tree, "commit", "--no-gpg-sign", "-m", "feat: no trailer")
    bare = spike.must(tree, "rev-parse", "HEAD")
    result = run_land(repo.root, LAND_ID)
    assert result.returncode == 1
    assert result.stdout == ""
    assert bare[:12] in result.stderr
    assert "PR-TASK" in result.stderr


def test_land_pr_task_trailer_stays_parseable_after_x(landing, tmp_path):
    repo, _, _, console_sha = landing
    lines = run_land(repo.root, LAND_ID).stdout.splitlines()
    for finished in run_printed(repo.root, lines, tmp_path):
        assert finished.returncode == 0, finished.stderr
    message = spike.must(repo.root, "log", "-1", "--format=%B")
    assert "(cherry picked from commit %s)" % console_sha in message
    parsed = subprocess.run(
        ["git", "interpret-trailers", "--parse"],
        input=message,
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    assert "PR-TASK: 1f877343" in parsed.splitlines()


# --------------------------------------------------------------------------- the Plan-Box trailer (PLAN-tick-tracking T2) ---------------------------------------------------------------------------

FX_PLAN = "PLAN-fx.md"
FX_PLAN_TEXT = """# PLAN: fx

Status: approved

## Tasks

- [ ] F1 the open box of the fixture plan
- [x] F2 the ticked box of the fixture plan
    (ticked) 2026-01-01 by x: commit:abc
- [ ] F3 the mapped box of the fixture plan
- [ ] F4 the uninvestigated box of the fixture plan
"""
FX_OPEN, FX_DONE, FX_MAPPED, FX_BARE = "fd66592c", "074be283", "c4b9e359", "0c8b4793"


def plant_plan(root):
    """The fixture plan in the main checkout, with a clause map for its third box."""
    spike.write(root / "agent" / "plans" / FX_PLAN, FX_PLAN_TEXT)
    row = {
        "kind": "define",
        "at": "2026-01-01T00:00:00Z",
        "by": "feedface",
        "plan": "agent/plans/" + FX_PLAN,
        "sig": FX_MAPPED,
        "clauses": [
            {"id": "C1", "half": "code", "text": "the code half"},
            {"id": "C2", "half": "live", "text": "the live half"},
        ],
    }
    spike.write(root / "agent" / "ledgers" / "plan-box-progress.jsonl", json.dumps(row) + "\n")


def lease_commit(tree, name, trailers, *, subject="feat", note=True):
    """One new file committed with `trailers`; `note` appends a `Release-Note: none` line (the Release-Note refusal is RN3's, so the other tests carry one)."""
    spike.write(tree / name, "%s\n" % name)
    spike.must(tree, "add", "--", name)
    body = trailers + (RELEASE_NONE if note else "")
    spike.must(tree, "commit", "--no-gpg-sign", "-m", "%s: %s\n\n%s" % (subject, name, body))
    return spike.must(tree, "rev-parse", "HEAD")


PR_TASK_ONLY = "PR-TASK: 1f877343\n"


@pytest.fixture
def boxed(landing):
    plant_plan(landing.repo.root)
    return landing


def test_land_plan_box_missing_exits_1_naming_the_sha_with_nothing_on_stdout(boxed):
    bare = lease_commit(boxed.tree, "bare.txt", PR_TASK_ONLY)
    result = run_land(boxed.repo.root, LAND_ID)
    assert result.returncode == 1
    assert result.stdout == ""
    assert bare[:12] in result.stderr
    assert "no Plan-Box trailer" in result.stderr


def test_land_plan_box_control_without_the_call_the_same_commit_is_admitted(boxed, monkeypatch):
    """The pairing the box names: the PR-TASK-only commit refused above passes `land_plan` once T2's call is removed."""
    bare = lease_commit(boxed.tree, "bare.txt", PR_TASK_ONLY)
    with pytest.raises(lease.LeaseRefusedError, match="no Plan-Box trailer"):
        lease.land_plan(boxed.repo.root, LAND_ID)
    monkeypatch.setattr(lease, "_plan_box_problems", lambda _root, _message: [])
    lines = lease.land_plan(boxed.repo.root, LAND_ID)
    assert any(bare in line for line in lines)


def test_trailer_rows_reads_every_commit_of_a_long_range(tmp_path):
    """bffdcba6.1: a pin that lagged more than 200 commits still records the oldest commit's Plan-Box trailer."""
    repo = tmp_path / "r"
    repo.mkdir()
    spike.must(repo, "init", "-q")
    spike.must(repo, "config", "user.email", "t@example.com")
    spike.must(repo, "config", "user.name", "t")
    spike.must(repo, "commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "base")
    base = spike.must(repo, "rev-parse", "HEAD")
    box = "Plan-Box: %s#%s clauses=all\n" % (FX_PLAN, FX_OPEN)
    spike.must(repo, "commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "old\n\n" + box)
    for n in range(210):
        spike.must(repo, "commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "plain %d" % n)
    head = spike.must(repo, "rev-parse", "HEAD")
    rows = lease._trailer_rows(repo, head, [base])
    assert [(r["plan"], r["sig"]) for r in rows] == [(FX_PLAN, FX_OPEN)]
    # Control: a range that excludes the commit carrying the trailer records nothing.
    old = spike.must(repo, "rev-parse", "HEAD~210")
    assert lease._trailer_rows(repo, head, [old]) == []


RN_BOX = "Plan-Box: none -- fixture commit that serves no plan box\n"
RN_NOTE = "Release-Note: Backups now resume after a dropped connection\n"


def test_land_release_note_missing_exits_1_naming_the_sha_and_the_trailer(boxed):
    bare = lease_commit(boxed.tree, "cust.txt", PR_TASK_ONLY + RN_BOX, note=False)
    result = run_land(boxed.repo.root, LAND_ID)
    assert result.returncode == 1
    assert result.stdout == ""
    assert bare[:12] in result.stderr
    assert "Release-Note:" in result.stderr


def test_land_release_note_control_without_the_call_the_same_commit_is_admitted(boxed, monkeypatch):
    bare = lease_commit(boxed.tree, "cust.txt", PR_TASK_ONLY + RN_BOX, note=False)
    with pytest.raises(lease.LeaseRefusedError, match="Release-Note:"):
        lease.land_plan(boxed.repo.root, LAND_ID)
    monkeypatch.setattr(lease.release_notes, "refusal", lambda *_a, **_k: "")
    assert any(bare in line for line in lease.land_plan(boxed.repo.root, LAND_ID))


def test_land_release_note_trailer_and_exempt_test_commit_are_admitted(boxed):
    noted = lease_commit(boxed.tree, "noted.txt", PR_TASK_ONLY + RN_BOX + RN_NOTE, note=False)
    exempt = lease_commit(
        boxed.tree, "exempt.txt", PR_TASK_ONLY + RN_BOX, subject="test", note=False
    )
    lines = lease.land_plan(boxed.repo.root, LAND_ID)
    assert any(noted in line and exempt in line for line in lines)


def test_land_release_note_missing_in_a_submodule_commit_is_refused(boxed, monkeypatch):
    # The fixture's submodule is `private/sub`; the live config knows `private/account` and `private/renet`, so the fixture is added as a repo with no internal paths.
    config = {
        **lease.release_notes.load_config(),
        "repos": {"private/sub": {"internal": [], "gitlinks": []}},
    }
    monkeypatch.setattr(lease.release_notes, "load_config", lambda: config)
    sub = boxed.tree / SUB
    spike.write(sub / "cust.txt", "x\n")
    spike.must(sub, "add", "--", "cust.txt")
    msg = "feat: sub cust\n\n" + PR_TASK_ONLY + RN_BOX
    spike.must(sub, "commit", "--no-gpg-sign", "-m", msg)
    with pytest.raises(lease.LeaseRefusedError, match="Release-Note:"):
        lease.land_plan(boxed.repo.root, LAND_ID)


def test_land_plan_box_none_and_an_open_box_are_admitted_and_listed(boxed):
    sha = lease_commit(
        boxed.tree, "boxed.txt", PR_TASK_ONLY + "Plan-Box: %s#%s clauses=all\n" % (FX_PLAN, FX_OPEN)
    )
    mapped = lease_commit(
        boxed.tree,
        "mapped.txt",
        PR_TASK_ONLY + "Plan-Box: %s#%s clauses=C1\n" % (FX_PLAN, FX_MAPPED),
    )
    result = run_land(boxed.repo.root, LAND_ID)
    assert result.returncode == 0, result.stderr
    assert "git cherry-pick -x %s %s %s" % (boxed.console_sha, sha, mapped) in result.stdout
    assert "%s serves %s#%s clauses=all" % (sha[:12], FX_PLAN, FX_OPEN) in result.stderr
    assert "%s serves %s#%s clauses=C1" % (mapped[:12], FX_PLAN, FX_MAPPED) in result.stderr
    assert "%s serves none -- fixture commit" % boxed.console_sha[:12] in result.stderr


@pytest.mark.parametrize(
    ("trailer", "why"),
    [
        ("Plan-Box: %s#%s clauses=all" % (FX_PLAN, "deadbeef"), "no open box"),
        ("Plan-Box: %s#%s clauses=C9" % (FX_PLAN, FX_MAPPED), "undefined clause(s) C9"),
        ("Plan-Box: %s#%s clauses=C1" % (FX_PLAN, FX_OPEN), "has no clause map"),
        ("Plan-Box: PLAN-nope.md#%s clauses=all" % FX_OPEN, "no plan under agent/plans/"),
        ("Plan-Box: %s#%s clauses=all" % (FX_PLAN, FX_OPEN[:7]), "8 lowercase hex"),
        ("Plan-Box: none -- short", "shorter than 12"),
    ],
)
def test_land_plan_box_ticked_box_undefined_clause_or_bad_grammar_is_refused(boxed, trailer, why):
    sha = lease_commit(boxed.tree, "bad.txt", PR_TASK_ONLY + trailer + "\n")
    result = run_land(boxed.repo.root, LAND_ID)
    assert result.returncode == 1
    assert result.stdout == ""
    assert sha[:12] in result.stderr
    assert why in result.stderr


def test_land_plan_box_ticked_box_is_admitted_as_a_follow_up_with_a_note(boxed):
    """Defect met in queue entries 290 and 313: a box ticked after the lease was cut no longer refuses its follow-up commit."""
    sha = lease_commit(
        boxed.tree, "late.txt", PR_TASK_ONLY + "Plan-Box: %s#%s clauses=all\n" % (FX_PLAN, FX_DONE)
    )
    notes: list[Any] = []
    lines = lease.land_plan(boxed.repo.root, LAND_ID, notes)
    assert any(sha in line for line in lines)
    want = "note: Plan-Box %s#%s is already ticked, so the commit lands as a follow-up and no tick follows"
    assert want % (FX_PLAN, FX_DONE) in notes, notes


def test_land_plan_box_open_box_is_not_a_follow_up_note(boxed):
    lease_commit(
        boxed.tree, "open.txt", PR_TASK_ONLY + "Plan-Box: %s#%s clauses=all\n" % (FX_PLAN, FX_OPEN)
    )
    notes: list[Any] = []
    lease.land_plan(boxed.repo.root, LAND_ID, notes)
    assert not [n for n in notes if "already ticked" in n], notes
    assert any("serves %s#%s" % (FX_PLAN, FX_OPEN) in n for n in notes), notes


def test_tick_report_skips_a_ticked_box_with_a_note(boxed, monkeypatch):
    """A follow-up on a ticked box queues no investigation and no tick."""
    landing_of = lease.BoxLanding(FX_PLAN, FX_DONE, [(".", "a" * 40, "b" * 40, "all")])
    monkeypatch.setattr(lease, "landed_boxes", lambda *_: [landing_of])
    lines, progress, ticks = lease.tick_report(boxed.repo.root, LAND_ID, "me")
    assert progress == []
    assert ticks == []
    assert len(lines) == 1, lines
    assert lines[0].startswith("note: Plan-Box %s#%s is already ticked" % (FX_PLAN, FX_DONE))


def test_land_plan_box_help_names_the_rule():
    assert "Plan-Box: <PLAN-file>.md#<sig8>" in lease.LAND_HELP


# --------------------------------------------------------------------------- land --ticks (PLAN-tick-tracking T4) ---------------------------------------------------------------------------


class Ticked(NamedTuple):
    repo: spike.Repo
    lease: dict  # box sig -> lease sha
    landed: dict  # box sig -> landed sha
    before: str  # the live tip the investigation rows record


@pytest.fixture
def ticked(boxed, tmp_path):
    """Three boxed lease commits, landed with the printed `-x` picks: FX_OPEN covered whole and investigated before the work, FX_MAPPED with C1 of C1,C2 and investigated, FX_BARE covered whole with no investigation row."""
    repo, tree = boxed.repo, boxed.tree
    shas = {
        FX_OPEN: lease_commit(
            tree, "open.txt", PR_TASK_ONLY + "Plan-Box: %s#%s clauses=all\n" % (FX_PLAN, FX_OPEN)
        ),
        FX_MAPPED: lease_commit(
            tree, "mapped.txt", PR_TASK_ONLY + "Plan-Box: %s#%s clauses=C1\n" % (FX_PLAN, FX_MAPPED)
        ),
        FX_BARE: lease_commit(
            tree, "bare.txt", PR_TASK_ONLY + "Plan-Box: %s#%s clauses=all\n" % (FX_PLAN, FX_BARE)
        ),
    }
    before = spike.must(repo.root, "rev-parse", "HEAD")
    rows = [
        {
            "plan": "agent/plans/" + FX_PLAN,
            "sig": sig,
            "verdict": "absent",
            "head": before,
            "at": "2026-01-01T00:00:00Z",
        }
        for sig in (FX_OPEN, FX_MAPPED)
    ]
    spike.write(
        repo.root / "agent" / "ledgers" / "plan-investigation.jsonl",
        "".join(json.dumps(r) + "\n" for r in rows),
    )
    result = run_land(repo.root, LAND_ID)
    assert result.returncode == 0, result.stderr
    for finished in run_printed(repo.root, result.stdout.splitlines(), tmp_path):
        assert finished.returncode == 0, finished.stderr
    mapping = lease._hook_module("wl_planbox").landed_map(repo.root, list(shas.values()))
    landed = {sig: mapping[sha] for sig, sha in shas.items()}
    assert not set(landed.values()) & set(shas.values()), "fixture control: a pick makes a new sha"
    return Ticked(repo, shas, landed, before)


def box_block(lines, sig):
    """The lines `land --ticks` prints under one box, its BOX line first."""
    start = next(i for i, x in enumerate(lines) if x.startswith("BOX %s#%s " % (FX_PLAN, sig)))
    end = next((i for i in range(start + 1, len(lines)) if lines[i].startswith("BOX ")), len(lines))
    return lines[start:end]


def tick_lines_hold_no_lease_sha(lines, lease_shas):
    """The Design 2 invariant: no printed tick line names a lease commit, full or short."""
    ticks = [x for x in lines if "--plan-tick" in x]
    return not any(sha[:12] in x for x in ticks for sha in lease_shas)


def test_land_ticks_names_each_box_with_the_landed_sha(ticked):
    result = run_land(ticked.repo.root, LAND_ID, "--ticks")
    assert result.returncode == 0, result.stderr
    lines = result.stdout.splitlines()
    for sig, landed in ticked.landed.items():
        assert box_block(lines, sig)[0].startswith(
            "BOX %s#%s landed %s" % (FX_PLAN, sig, landed[:12])
        )
    assert tick_lines_hold_no_lease_sha(lines, ticked.lease.values())


def test_land_ticks_covered_box_with_a_prior_row_gets_a_plan_tick_line(ticked):
    lines = run_land(ticked.repo.root, LAND_ID, "--ticks").stdout.splitlines()
    block = box_block(lines, FX_OPEN)
    assert "  progress %s all landed %s" % (FX_OPEN, ticked.landed[FX_OPEN][:12]) in block
    assert (
        "  worklist.py --plan-tick feedface agent/plans/%s %s 'commit:%s landed from lease %s' --write"
        % (FX_PLAN, FX_OPEN, ticked.landed[FX_OPEN][:12], LAND_ID)
    ) in block


def test_land_ticks_uncovered_clause_gets_only_the_progress_line(ticked):
    block = box_block(run_land(ticked.repo.root, LAND_ID, "--ticks").stdout.splitlines(), FX_MAPPED)
    assert "  progress %s C1 landed %s" % (FX_MAPPED, ticked.landed[FX_MAPPED][:12]) in block
    assert not [x for x in block if "--plan-tick" in x or "--plan-investigate" in x]
    assert any(x.startswith("  owed: C2") for x in block)


def test_land_ticks_partial_box_with_no_row_still_prints_the_owed_line(ticked, monkeypatch):
    """A box with a clause still uncovered and no investigation row printed only the investigate line, so the owed clauses stayed unnamed."""
    monkeypatch.setattr(lease._hook_module("wl_planrec"), "investigation_for", lambda *_a: None)
    lines, rc = lease.land_ticks(ticked.repo.root, LAND_ID, me="feedface")
    assert rc == 0, lines
    block = box_block(lines, FX_MAPPED)
    assert [x for x in block if "--plan-investigate" in x and " partial " in x]
    assert any(x.startswith("  owed: C2") for x in block)


def test_land_ticks_box_with_no_row_gets_the_post_landing_investigate_line(ticked):
    block = box_block(run_land(ticked.repo.root, LAND_ID, "--ticks").stdout.splitlines(), FX_BARE)
    invest = [x for x in block if "--plan-investigate" in x]
    assert len(invest) == 1
    assert "commit:%s" % ticked.landed[FX_BARE][:12] in invest[0]
    assert "fileline:bare.txt:1" in invest[0]
    assert "-- 'post-landing: " in invest[0]
    assert not [x for x in block if "--plan-tick" in x]


def test_land_ticks_printed_investigate_line_is_one_shell_word_per_argument(ticked):
    """The note carries `;` and parentheses; printed unquoted, bash split the copied line at the `;` (2026-11-23, six PLAN-rmcp-writeback boxes failed with `line 1: th`)."""
    block = box_block(run_land(ticked.repo.root, LAND_ID, "--ticks").stdout.splitlines(), FX_BARE)
    invest = [x for x in block if "--plan-investigate" in x]
    argv = shlex.split(invest[0])
    note = argv[argv.index("--") + 1]
    assert note.startswith("post-landing: ")
    assert ";" in note
    assert argv[-1] == "--write"
    # 438bb998.2: every argument is one word, not just the note and the final flag.
    sig = FX_BARE
    assert argv[:-1] == [
        "worklist.py",
        "--plan-investigate",
        "feedface",
        "agent/plans/%s" % FX_PLAN,
        sig,
        "present",
        "commit:%s" % ticked.landed[FX_BARE][:12],
        "fileline:bare.txt:1",
        "--",
        note,
    ]


def test_land_ticks_run_writes_progress_runs_the_printed_tick_and_no_investigation_row(ticked):
    root = ticked.repo.root
    inv = root / "agent" / "ledgers" / "plan-investigation.jsonl"
    before = inv.read_bytes()
    calls = []

    def tick(_root, me, rel, sig, evidence):
        calls.append((me, rel, sig, evidence))
        return 0

    lines, rc = lease.land_ticks(root, LAND_ID, run=True, me="feedface", tick=tick)
    assert rc == 0, lines
    assert calls == [
        (
            "feedface",
            "agent/plans/" + FX_PLAN,
            FX_OPEN,
            "commit:%s landed from lease %s" % (ticked.landed[FX_OPEN][:12], LAND_ID),
        )
    ]
    assert inv.read_bytes() == before
    rows = lease._hook_module("wl_planbox").read_progress(root)
    got = {(r["sig"], r["clause"], r["state"], r["ref"]) for r in rows if r["kind"] == "progress"}
    assert got == {
        (FX_OPEN, "all", "landed", ticked.landed[FX_OPEN]),
        (FX_MAPPED, "C1", "landed", ticked.landed[FX_MAPPED]),
        (FX_BARE, "all", "landed", ticked.landed[FX_BARE]),
    }
    again, _ = lease.land_ticks(root, LAND_ID, run=True, me="feedface", tick=tick)
    assert [x for x in again if x.startswith("wrote ")] == []
    assert len(lease._hook_module("wl_planbox").read_progress(root)) == len(rows)


def test_land_ticks_control_bypassing_the_map_puts_a_lease_sha_in_a_tick_line(ticked, monkeypatch):
    """The planted bypass: a map that answers each lease sha with itself. The invariant the tests above assert must then fail."""
    pb = lease._hook_module("wl_planbox")
    monkeypatch.setattr(pb, "landed_map", lambda _root, shas, **_kw: {s: s for s in shas})
    lines, _progress, _ticks = lease.tick_report(ticked.repo.root, LAND_ID, "feedface")
    assert not tick_lines_hold_no_lease_sha(lines, ticked.lease.values())


def test_land_ticks_before_the_picks_names_no_box_and_run_needs_ticks(boxed):
    lease_commit(
        boxed.tree, "open.txt", PR_TASK_ONLY + "Plan-Box: %s#%s clauses=all\n" % (FX_PLAN, FX_OPEN)
    )
    result = run_land(boxed.repo.root, LAND_ID, "--ticks")
    assert result.returncode == 0, result.stderr
    assert result.stdout == ""
    assert run_land(boxed.repo.root, LAND_ID, "--run").returncode == 1


def test_land_peer_staged_path_makes_the_pick_refuse_with_the_path_unmoved(landing):
    repo, _, _, console_sha = landing
    spike.write(repo.root / "peer.txt", "peer work\n")
    spike.must(repo.root, "add", "--", "peer.txt")
    head = spike.must(repo.root, "rev-parse", "HEAD")
    refused = spike.git(repo.root, "cherry-pick", "-x", console_sha)
    assert refused.returncode != 0
    assert spike.must(repo.root, "rev-parse", "HEAD") == head
    assert spike.must(repo.root, "diff", "--cached", "--name-only") == "peer.txt"
    assert (repo.root / "peer.txt").read_text(encoding="utf-8") == "peer work\n"
    assert not (repo.root / "feat.txt").exists()


def test_land_rebase_of_the_live_branch_keeps_the_source_landed(landing):
    repo, tree, _, _ = landing
    source = conflicted(landing)
    assert pick_with_resolution(repo, source).returncode == 0
    spike.must(repo.root, "switch", "-q", "main")
    spike.write(repo.root / "main-only.txt", "moved main\n")
    spike.commit_all(repo.root, "console: main moved")
    spike.must(repo.root, "switch", "-q", BRANCH)
    spike.must(repo.root, "rebase", "main")
    assert (repo.root / "main-only.txt").is_file()
    assert source not in unlanded_in(repo, tree)


def test_land_refuses_a_merge_commit(landing):
    repo, tree, _, _ = landing
    base = spike.must(tree, "rev-parse", "HEAD~1")
    side = spike.must(tree, "rev-parse", "HEAD")
    spike.must(tree, "checkout", "-q", "--detach", base)
    committed(tree, "side.txt")
    spike.must(tree, "merge", "--no-gpg-sign", "--no-ff", "-q", "-m", "m\n\n" + TRAILERS, side)
    result = run_land(repo.root, LAND_ID)
    assert result.returncode == 1
    assert result.stdout == ""
    assert "is a merge" in result.stderr


def test_land_checks_merges_against_the_live_tip_not_the_checkout_head(landing):
    repo, tree, _, _ = landing
    base = spike.must(tree, "rev-parse", "HEAD~1")
    side = spike.must(tree, "rev-parse", "HEAD")
    spike.must(tree, "checkout", "-q", "--detach", base)
    committed(tree, "side.txt")
    spike.must(tree, "merge", "--no-gpg-sign", "--no-ff", "-q", "-m", "m\n\n" + TRAILERS, side)
    merged = spike.must(tree, "rev-parse", "HEAD")
    # The live branch holds the merge, and the checkout sits on main: the merge is landed, so it is not refused.
    spike.must(repo.root, "reset", "-q", "--hard", merged)
    spike.must(repo.root, "switch", "-q", "main")
    result = run_land(repo.root, LAND_ID)
    assert "is a merge" not in result.stderr


def test_land_detached_submodule_gets_the_console_branch_first(landing, tmp_path):
    repo, _tree, sub_sha, _console_sha = landing
    sub = repo.root / SUB
    branch = spike.must(repo.root, "symbolic-ref", "--short", "HEAD")
    spike.must(sub, "checkout", "-q", "--detach")
    lines = run_land(repo.root, LAND_ID).stdout.splitlines()
    assert lines[:2] == [
        "git -C %s switch -c %s" % (SUB, branch),
        "git -C %s cherry-pick -x %s" % (SUB, sub_sha),
    ]
    for finished in run_printed(repo.root, lines, tmp_path):
        assert finished.returncode == 0, finished.stderr
    assert spike.must(sub, "symbolic-ref", "--short", "HEAD") == branch


@pytest.mark.parametrize("kind", ["gitlink", "agent"])
def test_land_refuses_a_commit_touching_a_gitlink_or_agent_path(landing, kind):
    repo, tree, _, _ = landing
    if kind == "gitlink":
        sub_commit(tree, "moved.txt")
        spike.must(tree, "add", "--", SUB)
        needle = "gitlink"
    else:
        spike.write(tree / "agent" / "note.md", "note\n")
        spike.must(tree, "add", "--", "agent/note.md")
        needle = "agent/note.md"
    spike.must(tree, "commit", "--no-gpg-sign", "-m", "feat: bad\n\n" + TRAILERS)
    result = run_land(repo.root, LAND_ID)
    assert result.returncode == 1
    assert result.stdout == ""
    assert needle in result.stderr


CHECK_TRUE = PR_TASK_ONLY + "Plan-Box: none -- fixture commit that serves no plan box\n"
ALL_ORDER = ["picks", "generate", "check", "judge", "after-picks", "review-commit", "gc"]


@pytest.fixture(autouse=True)
def stub_box_judge(monkeypatch):
    """The `judge` step runs `worklist.py --box-judge` (a model call over the real worklist), which the fixture repository lacks; the call is recorded and passes (its own wiring is tested in test_dev_worktree_land_run.py)."""
    calls: list[tuple] = []

    def judged(_root, me, lease_id, accepts):
        calls.append((me, lease_id, accepts))
        return [], 0

    monkeypatch.setattr(lease, "_box_judge", judged)
    return calls


def stub_followups(monkeypatch, seen):
    """Rail 4 (`land_followups`) reads the real worklist, boxes and generators, which the fixture lacks; its call is recorded instead."""

    def record(_live, me, landed_shas, _accepts, _refused, _emit):
        seen.setdefault("followups", []).append((me, list(landed_shas)))
        return 0

    monkeypatch.setattr(lease.worktree_land_run, "run_followups", record)
    # A fixed clock, so every step line reads `<s>s` as 0s whatever the host's load.
    monkeypatch.setattr(lease.worktree_land_run, "CLOCK", lambda: 0.0)


def land_all_in_process(repo, monkeypatch, capsys, *extra):
    """`land <id> --all --me feedface` run in this process against the fixture, with the two steps that run the real worklist and the shard gate recorded instead."""
    for key, value in gc_env(repo.root).items():
        monkeypatch.setenv(key, value)
    monkeypatch.setattr(paths, "repo_root", lambda: repo.root)
    plant_session(repo.root)
    seen: dict[str, list] = {"after": [], "review": []}

    def after(live, me, **kw):
        seen["after"].append((live, me, kw.get("agent")))
        return 0

    monkeypatch.setattr(lease.worktree_land_run, "after_picks", after)
    stub_followups(monkeypatch, seen)
    # The single land places new tests before its check, as the batch does; the fixture holds no coverage gate.
    monkeypatch.setattr(lease.worktree_land_run, "_coverage", lambda _live, _check: (0, ""))
    monkeypatch.setattr(
        lease, "_review_commit", lambda _root, me: cast("Any", seen["review"]).append(me) or (0, "")
    )
    rc = lease.cmd_land([LAND_ID, "--all", "--me", "feedface", *extra])
    return rc, capsys.readouterr(), seen


def picked_since(root, before):
    """The `-x` picks a land made on `root` since `before`, oldest first."""
    shas = spike.must(
        root, "log", "--reverse", "--format=%H", "--grep=cherry picked from", "%s..HEAD" % before
    )
    return shas.split()


def test_land_all_lands_the_lease_step_by_step_and_collects_the_tree(
    landing, monkeypatch, capsys, stub_box_judge
):
    repo, tree = landing.repo, landing.tree
    lease_commit(tree, "chk.txt", CHECK_TRUE + "Land-Check: test -f chk.txt\n")
    before = {d: spike.must(d, "rev-parse", "HEAD") for d in (repo.root, repo.root / SUB)}
    rc, out, seen = land_all_in_process(repo, monkeypatch, capsys)
    assert rc == 0, out.out + out.err
    tops = [re.match(r"^step (\S+) rc=\d+ \d+s$", line) for line in out.out.splitlines()]
    steps = [m.group(1) for m in tops if m and m.group(1) in ALL_ORDER]
    assert steps == ALL_ORDER, out.out
    assert (repo.root / "feat.txt").is_file()
    assert (repo.root / "chk.txt").is_file()
    assert (repo.root / SUB / "sub-new.txt").is_file()
    assert "step check test -f chk.txt rc=0 0s" in out.out.splitlines()
    assert not tree.exists(), "gc --write of this lease removes the landed tree"
    assert seen["review"] == ["feedface"]
    assert [s[1] for s in seen["after"]] == ["feedface"]
    # BB6: `_cmd_all` wires the judge to this session and this lease, over the accept rows the landing ran.
    assert [(me, lease_id) for me, lease_id, _a in stub_box_judge] == [("feedface", LAND_ID)]
    assert isinstance(stub_box_judge[0][2], list), "the judge is handed the run's accept rows"
    assert not (repo.root / ".git" / "rediacc-land.lock").exists()
    # Review 744ba39c.1: rail 4 runs once, with every landed pick, the submodule's included.
    landed = [sha for d, head in before.items() for sha in picked_since(d, head)]
    assert len(landed) == 3, landed
    assert len(seen["followups"]) == 1, seen.get("followups")
    me, shas = seen["followups"][0]
    assert me == "feedface"
    assert sorted(shas) == sorted(landed), (shas, landed)


def test_land_all_refuses_a_dirty_lease_and_lands_nothing(landing, monkeypatch, capsys):
    repo, tree = landing.repo, landing.tree
    spike.write(tree / "scratch.txt", "uncommitted\n")
    head = spike.must(repo.root, "rev-parse", "HEAD")
    rc, out, _seen = land_all_in_process(repo, monkeypatch, capsys)
    assert rc == 1
    assert "refused: the lease has uncommitted work" in out.out
    assert "scratch.txt" in out.out
    assert spike.must(repo.root, "rev-parse", "HEAD") == head
    assert tree.is_dir()


def test_land_all_refuses_inside_a_lease(tmp_path, monkeypatch, capsys):
    inner = tmp_path / "lease"
    inner.mkdir()
    (inner / ".git").write_text("gitdir: /nowhere\n")
    monkeypatch.setattr(paths, "repo_root", lambda: inner)
    assert lease.cmd_land(["abc", "--all", "--me", "feedface"]) == 1
    assert capsys.readouterr().out == ""


@pytest.mark.parametrize(
    "args",
    [
        ("ld", "--all"),
        ("ld", "--all", "--run", "--me", "feedface"),
        ("ld", "--all", "--ticks", "--me", "feedface"),
        ("ld", "--run", "--bench-unapplied", "0189_x"),
        ("ld", "--all", "--me", "feedface", "--bench-unapplied"),
    ],
)
def test_land_all_argument_refusals(args, capsys):
    assert lease.cmd_land(list(args)) == 1
    assert capsys.readouterr().out == ""


def test_land_help_names_all_as_the_routine():
    first = lease.LAND_HELP.splitlines()[0]
    assert "--all --me <prefix>" in first
    assert "rediacc-land.lock" in lease.LAND_HELP


# ---- land --batch (finding #401d5201) ----


def land_batch_in_process(repo, monkeypatch, capsys, *args):
    """`land <args>` in this process, with after-picks and review-commit recorded as `land_all_in_process` does."""
    for key, value in gc_env(repo.root).items():
        monkeypatch.setenv(key, value)
    monkeypatch.setattr(paths, "repo_root", lambda: repo.root)
    plant_session(repo.root)
    seen: dict[str, list] = {"after": [], "review": []}

    def after(_live, _me, **kw):
        seen["after"].append(kw.get("agent"))
        return 0

    monkeypatch.setattr(lease.worktree_land_run, "after_picks", after)
    stub_followups(monkeypatch, seen)
    # The batch places new tests before its gates (`_place_and_commit`); the fixture holds no coverage gate, so it reads green here.
    monkeypatch.setattr(lease.worktree_land_run, "_coverage", lambda _live, _check: (0, ""))
    # The fixture checkout holds no ci-runner. The select command is a stand-in that records every `--paths` list it is asked
    # about and names no gate, so the touched set is empty and `only` (a comment) never runs a gate.
    select_dir = pathlib.Path(tempfile.mkdtemp())
    select_log = select_dir / "select.log"
    recorder = (
        "python3 -c \"import sys; open(sys.argv[1], 'a').write(' '.join(sys.argv[2:]) + chr(10)); "
        'print(\'{\\"ids\\": []}\')" %s' % shlex.quote(str(select_log))
    )
    quiet = lease.worktree_land_run.GateCommands(recorder, "true #", "", "")
    monkeypatch.setattr(lease.worktree_land_run, "GATES", quiet)
    # The fixture checkout holds no coverage gate; a green stand-in keeps the batch's shard placement a no-op.
    monkeypatch.setattr(lease.worktree_land_run, "SHARD_CHECK", ("true",))
    monkeypatch.setattr(
        lease, "_review_commit", lambda _root, me: cast("Any", seen["review"]).append(me) or (0, "")
    )
    try:
        rc = lease.cmd_land(list(args))
        seen["select"] = select_log.read_text().split() if select_log.exists() else []
    finally:
        shutil.rmtree(select_dir, ignore_errors=True)
    return rc, capsys.readouterr(), seen


def test_land_batch_helper_removes_its_temp_dir_when_land_raises(landing, monkeypatch, capsys):
    """The helper's select-log directory goes even when `cmd_land` raises (review 93f3d9f0.1)."""
    made: list[str] = []
    real = tempfile.mkdtemp

    def spy(*a, **kw):
        made.append(real(*a, **kw))
        return made[-1]

    def boom(_args):
        raise RuntimeError("land blew up")

    monkeypatch.setattr(tempfile, "mkdtemp", spy)
    monkeypatch.setattr(lease, "cmd_land", boom)
    with pytest.raises(RuntimeError, match="land blew up"):
        land_batch_in_process(landing.repo, monkeypatch, capsys, "--batch")
    assert made
    assert not [d for d in made if pathlib.Path(d).exists()]


def second_lease(repo, land_check):
    tree = make_tree(repo, "ld2")
    lease_commit(tree, "two.txt", CHECK_TRUE + "Land-Check: %s\n" % land_check)
    return tree


def test_land_batch_lands_two_leases_and_collects_both(landing, monkeypatch, capsys):
    repo, tree = landing.repo, landing.tree
    lease_commit(tree, "chk.txt", CHECK_TRUE + "Land-Check: test -f chk.txt\n")
    tree2 = second_lease(repo, "test -f two.txt")
    before = {d: spike.must(d, "rev-parse", "HEAD") for d in (repo.root, repo.root / SUB)}
    rc, out, seen = land_batch_in_process(
        repo, monkeypatch, capsys, "--batch", LAND_ID, "ld2", "--all", "--me", "feedface"
    )
    assert rc == 0, out.out + out.err
    # Review 744ba39c.1: rail 4 runs once for the batch, with the picks of both leases.
    landed = [sha for d, head in before.items() for sha in picked_since(d, head)]
    assert len(landed) == 4, landed
    assert len(seen["followups"]) == 1, seen.get("followups")
    assert seen["followups"][0][0] == "feedface"
    assert sorted(seen["followups"][0][1]) == sorted(landed), (seen["followups"], landed)
    lines = out.out.splitlines()
    assert "step picks ld rc=0 0s" in lines, out.out
    assert "step picks ld2 rc=0 0s" in lines, out.out
    for name in ("feat.txt", "chk.txt", "two.txt", SUB + "/sub-new.txt"):
        assert (repo.root / name).is_file(), name
    assert not tree.exists(), "gc --write collects the first landed tree"
    assert not tree2.exists(), "gc --write collects the second landed tree"
    assert seen["review"] == ["feedface", "feedface"]
    assert len(seen["after"]) == 1, "ONE after-picks for the batch"
    # The touched set is read from the batch's own paths: every file the two leases landed is asked about.
    for name in ("feat.txt", "chk.txt", "two.txt", SUB + "/sub-new.txt"):
        assert name in seen["select"], (name, seen["select"])
    assert not (repo.root / ".git" / "rediacc-land.lock").exists()


def test_land_batch_defers_a_lease_whose_commit_is_refused_and_lands_the_rest(
    landing, monkeypatch, capsys
):
    """Item #bba81311: a lease whose commit carries no Plan-Box trailer (the same refusal as a closed box) is deferred alone with the refusal text; the other lease lands."""
    repo, tree = landing.repo, landing.tree
    lease_commit(tree, "chk.txt", CHECK_TRUE + "Land-Check: test -f chk.txt\n")
    bad = make_tree(repo, "ld2")
    lease_commit(bad, "two.txt", PR_TASK_ONLY)
    rc, out, _seen = land_batch_in_process(
        repo, monkeypatch, capsys, "--batch", LAND_ID, "ld2", "--all", "--me", "feedface"
    )
    lines = out.out.splitlines()
    assert rc == 1, out.out + out.err
    deferred = [x for x in lines if x.startswith("deferred: lease ld2: refused for landing: ")]
    assert deferred, out.out
    assert "no Plan-Box trailer" in deferred[0], out.out
    assert (repo.root / "chk.txt").is_file()
    assert not (repo.root / "two.txt").exists()
    assert not tree.exists()
    assert bad.is_dir()


def test_land_single_lease_still_refuses_a_refused_commit(landing, monkeypatch, capsys):
    """Control: `land <id> --all` on that same lease still refuses and lands nothing."""
    repo = landing.repo
    bad = make_tree(repo, "ld2")
    lease_commit(bad, "two.txt", PR_TASK_ONLY)
    rc, out, _seen = land_batch_in_process(
        repo, monkeypatch, capsys, "ld2", "--all", "--me", "feedface"
    )
    assert rc == 1
    assert "no Plan-Box trailer" in out.out + out.err
    assert not (repo.root / "two.txt").exists()


def test_land_batch_keeps_the_red_lease_and_collects_the_green_one(landing, monkeypatch, capsys):
    repo, tree = landing.repo, landing.tree
    lease_commit(tree, "chk.txt", CHECK_TRUE + "Land-Check: test -f chk.txt\n")
    tree2 = second_lease(repo, "exit 3")
    rc, out, seen = land_batch_in_process(
        repo, monkeypatch, capsys, "--batch", LAND_ID, "ld2", "--all", "--me", "feedface"
    )
    assert rc == 1, out.out
    assert any(line.startswith("red: lease ld2") for line in out.out.splitlines()), out.out
    assert not tree.exists(), "the green lease is collected"
    assert tree2.is_dir(), "the red lease is kept"
    assert (repo.root / "two.txt").is_file(), "its picks stay landed"
    assert seen["review"] == ["feedface"]
    # Review 744ba39c.1: the red lease's pick is not among the shas rail 4 is handed.
    red_pick = spike.must(repo.root, "log", "-1", "--format=%H", "--", "two.txt")
    assert len(seen["followups"]) == 1, seen.get("followups")
    assert red_pick not in seen["followups"][0][1], seen["followups"]
    assert seen["followups"][0][1], "the green lease's picks are handed on"


def test_land_batch_all_lands_what_the_selection_names(landing, monkeypatch, capsys):
    repo, tree = landing.repo, landing.tree
    lease_commit(tree, "chk.txt", CHECK_TRUE + "Land-Check: test -f chk.txt\n")
    monkeypatch.setattr(lease, "batch_all_ids", lambda _root, _me: ([LAND_ID], [("ox", "dirty")]))
    rc, out, _seen = land_batch_in_process(
        repo, monkeypatch, capsys, "--batch-all", "--all", "--me", "feedface"
    )
    assert rc == 0, out.out + out.err
    assert "skipped: lease ox: dirty" in out.out.splitlines()
    assert not tree.exists()


def test_batch_all_ids_reads_the_real_lease_rows(landing, monkeypatch):
    """The selection over `lease_rows` itself: the fixture lease (aged, clean, holding commits) is taken by its owner and by no other session; a dirty one is named and left out."""
    repo = landing.repo
    for key, value in gc_env(repo.root).items():
        monkeypatch.setenv(key, value)
    plant_session(repo.root)
    record = json.loads((repo.root / ".git" / lease.RECORD_DIR / "ld.json").read_text())
    owner = record["owner"]
    assert owner, record
    ids, skipped = lease.batch_all_ids(repo.root, owner)
    assert (ids, skipped) == ([LAND_ID], []), skipped
    assert lease.batch_all_ids(repo.root, "0ther5e5") == ([], [])
    spike.write(landing.tree / "scratch.txt", "uncommitted\n")
    ids, skipped = lease.batch_all_ids(repo.root, owner)
    assert ids == [], skipped
    assert [s[0] for s in skipped] == [LAND_ID], skipped


def test_land_batch_all_with_nothing_to_land_is_refused(landing, monkeypatch, capsys):
    monkeypatch.setattr(lease, "batch_all_ids", lambda _root, _me: ([], [("ox", "dirty")]))
    head = spike.must(landing.repo.root, "rev-parse", "HEAD")
    rc, out, _seen = land_batch_in_process(
        landing.repo, monkeypatch, capsys, "--batch-all", "--all", "--me", "feedface"
    )
    assert rc == 1
    assert "found no finished lease" in out.err
    assert spike.must(landing.repo.root, "rev-parse", "HEAD") == head


def test_land_batch_defers_a_lease_with_no_record_alone(landing, monkeypatch, capsys):
    """Batch 2900: one lease with no record refused the whole batch; it is deferred alone and the batch goes on without it."""
    rc, out, _seen = land_batch_in_process(
        landing.repo, monkeypatch, capsys, "--batch", LAND_ID, "nosuch", "--all", "--me", "feedface"
    )
    assert rc == 1, "a deferral is not a clean batch"
    assert "deferred: lease nosuch: refused for landing: no lease record nosuch" in out.out, out
    assert "refused: no lease record" not in out.err, out


@pytest.mark.parametrize(
    "args",
    [
        ("--batch", "a", "b", "--all"),
        ("--batch", "a", "b", "--me", "feedface"),
        ("--batch", "--all", "--me", "feedface"),
        ("--batch", "a", "a", "--all", "--me", "feedface"),
        ("--batch", "a", "--batch-all", "--all", "--me", "feedface"),
        ("--batch-all", "a", "--all", "--me", "feedface"),
        ("--batch", "a", "b", "--all", "--run", "--me", "feedface"),
        ("--batch", "a", "b", "--all", "--all", "--me", "feedface"),
    ],
)
def test_land_batch_argument_refusals(args, capsys, monkeypatch):
    monkeypatch.setattr(lease, "_cmd_batch", lambda *_a: pytest.fail("refused args must not run"))
    assert lease.cmd_land(list(args)) == 1
    assert capsys.readouterr().out == ""


def test_land_batch_routes_ids_and_bench_tags(monkeypatch):
    seen: list[Any] = []
    monkeypatch.setattr(
        lease, "_cmd_batch", lambda ids, me, bench: cast("Any", seen).append((ids, me, bench)) or 0
    )
    args = ["--batch", "a", "b", "--all", "--me", "feedface", "--bench-unapplied", "0189_x"]
    assert lease.cmd_land(args) == 0
    assert lease.cmd_land(["--batch-all", "--all", "--me", "feedface"]) == 0
    assert seen == [(["a", "b"], "feedface", ["0189_x"]), (None, "feedface", [])]


def test_control_land_one_id_all_does_not_route_to_the_batch(monkeypatch):
    monkeypatch.setattr(
        lease, "_cmd_batch", lambda *_a: pytest.fail("a single land is not a batch")
    )
    monkeypatch.setattr(lease, "_cmd_all", lambda _lease_id, _me, _bench: 7)
    assert lease.cmd_land(["ld", "--all", "--me", "feedface"]) == 7


def test_land_help_names_the_batch():
    assert "--batch <id> <id>... --all --me <prefix>" in lease.LAND_HELP
    assert "--batch-all --all --me <prefix>" in lease.LAND_HELP


def test_land_unknown_lease_and_bad_arguments_exit_1(landing):
    repo = landing.repo
    for args in ((), ("a", "b"), ("--x",), ("missing",)):
        result = run_land(repo.root, *args)
        assert result.returncode == 1
        assert result.stdout == ""


# --------------------------------------------------------------------------- gc (W10) ---------------------------------------------------------------------------
#
# One real tree per keep rule, with a clean control deleted in the same run, so a rule that stopped reading anything cannot pass. The hook modules read the fixture's own worklist and transcripts, which `gc_env` points them at.

GC_SESSION = "feedface99"
WORKLIST = paths.CI_DIR.parent / ".claude" / "hooks" / "stop" / "worklist.py"
IN_FLIGHT = {
    "type": "assistant",
    "message": {"content": [{"type": "tool_use", "id": "t1", "name": "Bash", "input": {}}]},
}
DAY_S = 86400


_GC_TMPS: set[pathlib.Path] = set()


@pytest.fixture(scope="session", autouse=True)
def _remove_gc_tmps():
    """b5b4e569.3: `gc_env` makes its TMPDIR directly under the shared temp root, outside pytest's basetemp pruning, so the session removes what the module made once it is over."""
    yield
    for made in _GC_TMPS:
        shutil.rmtree(made, ignore_errors=True)


def gc_env(root):
    base = root.parent
    # TMPDIR right under the temp root, one per fixture: tsx opens its IPC socket under TMPDIR, and `<basetemp>/popen-gwN/<test name>/gc-tmp/tsx-<uid>/<pid>.pipe` passed the 108-byte socket path limit under xdist (listen EINVAL).
    gc_tmp = pathlib.Path(tempfile.gettempdir()) / (
        "gc-" + hashlib.sha256(str(base).encode()).hexdigest()[:10]
    )
    gc_tmp.mkdir(exist_ok=True)
    _GC_TMPS.add(gc_tmp)
    return {
        **os.environ,
        "PYTHONPATH": str(paths.CI_DIR),
        paths.ROOT_ENV: str(root),
        "CLAUDE_PROJECT_DIR": str(root),
        "CLAUDE_CONFIG_DIR": str(base / "claude-config"),
        "TMPDIR": str(gc_tmp),
    }


def run_verb(root, verb, *args, session=""):
    env = gc_env(root)
    if session:
        env["WORKLIST_SESSION_ID"] = session
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.dev.worktree", verb, *args],
        cwd=str(paths.CI_DIR),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def run_gc(root, *args):
    return run_verb(root, "gc", *args)


def row_of(stdout, name):
    """The listing row of `name`: its verdict and its reasons."""
    for line in stdout.splitlines():
        words = line.split()
        if line.startswith("  ") and len(words) > 1 and words[1] == name:
            return line
    return ""


def kept_by(stdout, name, rule):
    row = row_of(stdout, name)
    assert row.split()[:1] == ["KEEP"], row or stdout
    assert "%s:" % rule in row, row


def project_dir(root):
    munged = "".join(c if c.isalnum() and c.isascii() else "-" for c in str(root))
    return root.parent / "claude-config" / "projects" / munged


def plant_session(root, session=GC_SESSION):
    """The transcript a session with no agents has, which makes its owner known and its roster an honest zero."""
    spike.write(project_dir(root) / ("%s.jsonl" % session), "{}\n")


def plant_agent(root, agent, *, tree="", prompt="brief", session=GC_SESSION, finished=False):
    """One agent of `session` as the harness lays it out, working: its last record is a tool call in flight. Returns its transcript."""
    subagents = project_dir(root) / session / "subagents"
    meta: dict[str, object] = {
        "agentType": "general-purpose",
        "description": "d",
        "worktreePath": str(tree),
    }
    if finished:
        meta["finished"] = True
    spike.write(subagents / ("agent-%s.meta.json" % agent), json.dumps(meta))
    first = {"type": "user", "message": {"content": prompt}}
    jsonl = subagents / ("agent-%s.jsonl" % agent)
    spike.write(jsonl, "%s\n%s\n" % (json.dumps(first), json.dumps(IN_FLIGHT)))
    return jsonl


def plant_leased_item(root, text):
    """A live `[>]` item, through the store's real verbs."""

    def verb(*args):
        done = subprocess.run(
            [sys.executable, str(WORKLIST), *args],
            env={**gc_env(root), "WORKLIST_SESSION_ID": GC_SESSION},
            cwd=str(root),
            capture_output=True,
            text=True,
            check=False,
        )
        assert done.returncode == 0, done.stdout + done.stderr
        return done.stdout

    added = verb("--add", GC_SESSION[:8], text)
    item = added.split("#", 1)[1].split()[0].strip(":,.)")
    verb("--lease", GC_SESSION[:8], item, "+60", "worker:abc123")


def gc_commit(tree, name):
    """A commit in `tree`, pinned the way the post-commit shim does. The fixture's hook directory has no such shim."""
    sha = committed(tree, name)
    pinned = run_pin_verb(tree)
    assert pinned.returncode == 0, pinned.stderr
    return sha


def land(repo, sha, key="."):
    spike.must(repo.root if key == "." else repo.root / key, "cherry-pick", "-x", sha)


def pin_of(cwd, name):
    return pin_at(cwd, spike.PIN_SPACE + name)


def snapshot(top):
    """Every entry below `top`, the `.git` file included: mode, mtime, inode, and content or link target. Symlinks are read, never followed. The link count is out: a removed sibling tree lowers it on purpose."""
    top = pathlib.Path(top)
    found: dict[str, tuple] = {}
    stack = [top]
    while stack:
        here = stack.pop()
        st = os.lstat(here)
        key = str(here.relative_to(top))
        if here.is_symlink():
            found[key] = (st.st_mode, os.readlink(here))
        elif here.is_dir():
            found[key] = (st.st_mode, st.st_mtime_ns)
            stack.extend(here.iterdir())
        else:
            found[key] = (st.st_mode, st.st_mtime_ns, st.st_ino, here.read_bytes())
    return found


def add_detached(root, tree):
    spike.must(root, "worktree", "add", "--detach", "--lock", str(tree), "HEAD")


def remove_by_hand(repo, tree):
    """A tree gone while its pin and record stay, as a removal by the harness leaves them."""
    store = repo.store(SUB)
    for where, target in ((store, tree / SUB), (repo.root, tree)):
        spike.must(where, "worktree", "unlock", str(target))
        spike.must(where, "worktree", "remove", "--force", str(target))
    assert not tree.exists()


def gone_everywhere(repo, name):
    """Nothing of lease `name` is left: no directory, record, pin, or admin entry in either store."""
    tree = repo.holder / name
    assert not os.path.lexists(tree)
    assert not (repo.root / ".git" / lease.RECORD_DIR / ("%s.json" % name)).exists()
    assert pin_of(repo.root, name) == ""
    store = repo.store(SUB)
    assert pin_of(store, name) == ""
    for where in (repo.root / ".git", store):
        assert not [p for p in spike.listed_trees(where) if p.startswith(str(tree))]


def admin_entries(store):
    admin = store / "worktrees"
    return sorted(p.name for p in admin.iterdir()) if admin.is_dir() else []


class Kept(NamedTuple):
    repo: spike.Repo
    trees: dict
    before: dict
    listing: subprocess.CompletedProcess
    written: subprocess.CompletedProcess


# (the tree's row name, the rule that keeps it)
KEPT_RULES = [
    ("dirty", "rule 3"),
    ("dirtysub", "rule 3"),
    ("untracked", "rule 3"),
    ("unlanded", "rule 4"),
    ("unlandedsub", "rule 4"),
    ("writer", "rule 2"),
    ("item", "rule 2"),
    ("cwd", "rule 2"),
    ("outside", "rule 1"),
    ("link", "rule 1"),
    ("0101-2", "rule 1"),
]


# ONE GC WORLD PER SESSION, ON ONE WORKER (PLAN-ciquick-cpu.md W18). `kept` builds eleven trees, holds a live process in one of them and runs gc twice; its fourteen readers only look. Under xdist every worker that drew one of them built the whole world again (measured 2026-11-20: 16-17 s on each worker for the parametrized case). The readers share one group so
# loadgroup sends them to one worker, and the session scope builds the world there once.
KEPT_GROUP = pytest.mark.xdist_group("dev-worktree-lease-kept")


@pytest.fixture(scope="session")
def kept(tmp_path_factory):
    # A session fixture is set up BEFORE this module's autouse `hermetic_git`, so it applies the same environment itself for the build; without it the world was built under the ambient identity and HOME, and gc kept the clean tree (measured on the first run of this change).
    with pytest.MonkeyPatch.context() as patch:
        _hermetic(patch, tmp_path_factory)
        return _build_kept(tmp_path_factory)


def _build_kept(tmp_path_factory):
    repo = make_repo(tmp_path_factory.mktemp("kept").resolve())
    root = repo.root
    plant_session(root)
    names = ("clean", "dirty", "dirtysub", "untracked", "unlanded", "unlandedsub", "writer")
    trees = {name: make_tree(repo, name) for name in (*names, "item", "cwd")}
    spike.write(trees["dirty"] / "code.txt", "edited\n")
    spike.write(trees["dirtysub"] / SUB / "code.txt", "edited\n")
    spike.write(trees["untracked"] / "new.txt", "new\n")
    gc_commit(trees["unlanded"], "only-here.txt")
    gc_commit(trees["unlandedsub"] / SUB, "only-here.txt")
    plant_agent(root, "aaaa1111", tree=trees["writer"])
    plant_leased_item(root, "gc fixture holds the tree named item")

    outside = root.parent / "elsewhere"
    add_detached(root, outside)
    lease._write_record(root, {"id": "outside", "path": str(outside), "owner": "feedface"})
    trees["outside"] = outside
    target = root.parent / "link-target"
    spike.write(target / "held.txt", "held\n")
    trees["link"] = repo.holder / "link"
    trees["link"].symlink_to(target)
    operator = root / ".worktrees" / "0101-2"
    add_detached(root, operator)
    trees["0101-2"] = operator

    before = {name: snapshot(tree) for name, tree in trees.items()}
    before["link-target"] = snapshot(target)
    occupant = subprocess.Popen(["sleep", "300"], cwd=str(trees["cwd"]))
    try:
        listing = run_gc(root)
        unmoved = {name: snapshot(tree) for name, tree in trees.items()}
        assert {name: unmoved[name] for name in trees} == {name: before[name] for name in trees}
        written = run_gc(root, "--write")
    finally:
        occupant.kill()
        occupant.wait()
    return Kept(repo, trees, before, listing, written)


@KEPT_GROUP
@pytest.mark.parametrize(("name", "rule"), KEPT_RULES)
def test_gc_keeps_the_tree_by_its_rule_and_leaves_it_byte_identical(kept, name, rule):
    assert kept.listing.returncode == 0, kept.listing.stderr
    assert kept.written.returncode == 0, kept.written.stderr
    kept_by(kept.listing.stdout, name, rule)
    kept_by(kept.written.stdout, name, rule)
    assert snapshot(kept.trees[name]) == kept.before[name]


@KEPT_GROUP
def test_gc_control_the_clean_tree_of_the_same_run_is_listed_and_then_deleted(kept):
    assert row_of(kept.listing.stdout, "clean").split()[0] == "DELETE"
    assert row_of(kept.written.stdout, "clean").split()[0] == "DELETE"
    assert not kept.trees["clean"].exists()
    assert "deleted 1" in kept.written.stdout.splitlines()[-1]


@KEPT_GROUP
def test_gc_symlink_target_outlives_the_run(kept):
    target = kept.repo.root.parent / "link-target"
    assert snapshot(target) == kept.before["link-target"]
    assert kept.trees["link"].is_symlink()


@KEPT_GROUP
def test_gc_kept_trees_keep_lock_pin_and_record(kept):
    root = kept.repo.root
    tree = kept.trees["unlanded"]
    assert locked_reason(root / ".git", tree) == "locked lease:unlanded"
    assert pin_of(root, "unlanded") == spike.must(tree, "rev-parse", "HEAD")
    assert (root / ".git" / lease.RECORD_DIR / "unlanded.json").is_file()
    sub_tree = kept.trees["unlandedsub"] / SUB
    assert pin_of(kept.repo.store(SUB), "unlandedsub") == spike.must(sub_tree, "rev-parse", "HEAD")


@pytest.fixture
def gc_repo(tmp_path):
    repo = make_repo(tmp_path.resolve())
    plant_session(repo.root)
    return repo


def test_gc_sc_gitlink_row_passes_and_only_write_deletes(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "sc")
    sha = gc_commit(tree / SUB, "landed.txt")
    land(repo, sha, SUB)
    status = spike.must(tree, "status", "--porcelain=v2")
    assert status.split()[:3] == ["1", ".M", "SC.."], "fixture control: %s" % status
    store = repo.store(SUB)
    before, admin = snapshot(tree), admin_entries(store)
    assert len(admin) == 1

    listing = run_gc(repo.root)
    assert listing.returncode == 0, listing.stderr
    assert row_of(listing.stdout, "sc").split()[0] == "DELETE", listing.stdout
    assert "listing only" in listing.stdout.splitlines()[-1]
    assert snapshot(tree) == before
    assert pin_of(store, "sc") == sha
    assert locked_reason(repo.root / ".git", tree) == "locked lease:sc"

    written = run_gc(repo.root, "--write")
    assert written.returncode == 0, written.stderr
    gone_everywhere(repo, "sc")
    assert admin_entries(store) == [], "the submodule's admin entry goes with its tree"
    assert spike.git(repo.root / SUB, "fsck", "--connectivity-only").returncode == 0


def test_gc_control_a_staged_gitlink_is_no_sc_row_and_keeps_the_tree(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "staged")
    land(repo, gc_commit(tree / SUB, "landed.txt"), SUB)
    spike.must(tree, "add", "--", SUB)
    kept_by(run_gc(repo.root).stdout, "staged", "rule 3")


def test_gc_control_a_staged_gitlink_moved_again_reads_sc_and_still_keeps_the_tree(gc_repo):
    """The field alone would excuse this row: `MM SC..` carries a staged change the `SC..` says nothing about."""
    repo = gc_repo
    tree = make_tree(repo, "mm")
    land(repo, gc_commit(tree / SUB, "first.txt"), SUB)
    spike.must(tree, "add", "--", SUB)
    land(repo, gc_commit(tree / SUB, "second.txt"), SUB)
    status = spike.must(tree, "status", "--porcelain=v2")
    assert status.split()[:3] == ["1", "MM", "SC.."], "fixture control: %s" % status
    kept_by(run_gc(repo.root, "--write").stdout, "mm", "rule 3")
    assert tree.is_dir()


def test_gc_submodule_commit_only_its_reflog_holds_keeps_the_tree(gc_repo):
    """Neither its pin nor HEAD reaches this commit, so only reading the submodule tree itself can see it."""
    repo = gc_repo
    tree = make_tree(repo, "sr")
    sub = tree / SUB
    base = spike.must(sub, "rev-parse", "HEAD")
    hidden = committed(sub, "hidden.txt")
    spike.must(sub, "reset", "-q", "--hard", base)
    row = row_of(run_gc(repo.root, "--write").stdout, "sr")
    assert row.split()[0] == "KEEP", row
    assert hidden[:12] in row
    assert tree.is_dir()


def test_gc_ignored_file_does_not_keep_a_tree_and_the_summary_says_so(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "ign")
    ignored = tree / "packages" / "shared" / "dist" / "own.log"
    spike.write(ignored, "a writer's own output\n")
    assert spike.out(tree, "status", "--porcelain") == "", "fixture control: the file is ignored"
    listing = run_gc(repo.root)
    assert row_of(listing.stdout, "ign").split()[0] == "DELETE", listing.stdout
    assert "ignored files do not keep a tree" in listing.stdout.splitlines()[-1]
    assert ignored.is_file()
    assert run_gc(repo.root, "--write").returncode == 0
    gone_everywhere(repo, "ign")


def test_gc_pin_of_a_removed_tree_goes_when_landed_and_stays_when_unlanded(gc_repo):
    repo = gc_repo
    landed_tree, unlanded_tree = make_tree(repo, "pl"), make_tree(repo, "pu")
    landed = gc_commit(landed_tree, "landed.txt")
    land(repo, landed)
    held = gc_commit(unlanded_tree, "held.txt")
    remove_by_hand(repo, landed_tree)
    remove_by_hand(repo, unlanded_tree)

    listing = run_gc(repo.root)
    assert row_of(listing.stdout, "pl").split()[0] == "DELETE", listing.stdout
    kept_by(listing.stdout, "pu", "rule 4")
    assert held[:12] in row_of(listing.stdout, "pu")
    assert pin_of(repo.root, "pl") == landed, "a listing deletes nothing"

    written = run_gc(repo.root, "--write")
    assert written.returncode == 0, written.stderr
    gone_everywhere(repo, "pl")
    kept_by(written.stdout, "pu", "rule 4")
    assert pin_of(repo.root, "pu") == held
    assert spike.git(repo.root, "cat-file", "-e", held).returncode == 0
    assert (repo.root / ".git" / lease.RECORD_DIR / "pu.json").is_file()


def test_gc_pin_with_no_record_and_no_tree_is_judged_the_same(gc_repo):
    repo = gc_repo
    a_tree, b_tree = make_tree(repo, "pa"), make_tree(repo, "pb")
    landed = gc_commit(a_tree, "landed.txt")
    land(repo, landed)
    sub_held = gc_commit(b_tree / SUB, "held.txt")
    for name, tree in (("pa", a_tree), ("pb", b_tree)):
        remove_by_hand(repo, tree)
        (repo.root / ".git" / lease.RECORD_DIR / ("%s.json" % name)).unlink()
    written = run_gc(repo.root, "--write")
    assert written.returncode == 0, written.stderr
    gone_everywhere(repo, "pa")
    kept_by(written.stdout, "pb", "rule 4")
    assert pin_of(repo.store(SUB), "pb") == sub_held


def test_gc_hard_link_in_the_main_tree_keeps_content_and_count_through_removal(gc_repo):
    repo = gc_repo
    live = repo.root / "node_modules" / "dep" / "index.js"
    content, inode, links = live.read_bytes(), live.stat().st_ino, live.stat().st_nlink
    tree = make_tree(repo, "hl")
    linked = tree / "node_modules" / "dep" / "index.js"
    assert linked.stat().st_ino == inode, "fixture control: the seed hard-linked it"
    assert live.stat().st_nlink == links + 1
    assert run_gc(repo.root, "--write", "--id", "hl").returncode == 0
    assert not tree.exists()
    assert live.read_bytes() == content
    assert live.stat().st_ino == inode
    assert live.stat().st_nlink == links


def diverged(repo, name):
    """A tree rewritten once: its pin holds the first commit and HEAD the second, on separate tips."""
    tree = make_tree(repo, name)
    base = spike.must(tree, "rev-parse", "HEAD")
    first = gc_commit(tree, "first.txt")
    spike.must(tree, "reset", "-q", "--hard", base)
    second = committed(tree, "second-attempt.txt")
    assert pin_of(repo.root, name) == first
    assert spike.git(tree, "merge-base", "--is-ancestor", first, second).returncode != 0
    return tree, first, second


def test_gc_diverged_head_and_pin_are_both_judged_while_either_is_unlanded(gc_repo):
    repo = gc_repo
    tree, first, second = diverged(repo, "dv")
    before = snapshot(tree)
    row = row_of(run_gc(repo.root, "--write").stdout, "dv")
    assert row.split()[0] == "KEEP", row
    assert first[:12] in row
    assert second[:12] in row
    assert "2 unlanded commit(s)" in row
    assert "does not descend" in row

    land(repo, second)
    row = row_of(run_gc(repo.root, "--write").stdout, "dv")
    assert row.split()[0] == "KEEP", "the pin's tip is unlanded: %s" % row
    assert "1 unlanded commit(s): %s" % first[:12] in row
    assert snapshot(tree) == before
    assert pin_of(repo.root, "dv") == first

    land(repo, first)
    assert row_of(run_gc(repo.root).stdout, "dv").split()[0] == "DELETE"
    assert run_gc(repo.root, "--write").returncode == 0
    gone_everywhere(repo, "dv")


def test_gc_diverged_with_only_the_pin_landed_keeps_heads_tip(gc_repo):
    repo = gc_repo
    _tree, first, second = diverged(repo, "dh")
    land(repo, first)
    row = row_of(run_gc(repo.root, "--write").stdout, "dh")
    assert row.split()[0] == "KEEP", row
    assert "1 unlanded commit(s): %s" % second[:12] in row


def test_gc_commit_only_the_reflog_holds_keeps_the_tree(gc_repo):
    repo = gc_repo
    tree, first, second = diverged(repo, "rl")
    base = spike.must(tree, "rev-parse", "HEAD~1")
    spike.must(tree, "reset", "-q", "--hard", base)
    third = committed(tree, "third-attempt.txt")
    land(repo, first)
    land(repo, third)
    row = row_of(run_gc(repo.root, "--write").stdout, "rl")
    assert row.split()[0] == "KEEP", row
    assert second[:12] in row
    land(repo, second)
    assert row_of(run_gc(repo.root).stdout, "rl").split()[0] == "DELETE"


def amended(tree, name, extra=None):
    """Rewrite the HEAD commit of `tree` in place: same author, author date and subject, a different patch that keeps every line the older commit added and adds one more (a rewrite that changed a line reads as unlanded, b354045b46), and `extra` as one more touched file."""
    spike.write(tree / name, "%s\n%s, rewritten\n" % (name, name))
    spike.must(tree, "add", "--", name)
    if extra:
        spike.write(tree / extra, "%s\n" % extra)
        spike.must(tree, "add", "--", extra)
    spike.must(tree, "commit", "--no-gpg-sign", "--amend", "--no-edit")
    return spike.must(tree, "rev-parse", "HEAD")


def test_gc_reflog_head_whose_rewritten_twin_landed_reads_landed(gc_repo):
    """Item c21b8105: a head the tree rewrote (a refresh's conflict resolution, an amend) has no `-x` line and another patch-id, yet the tip holds its twin, so land reads it landed and the listing and gc must too."""
    repo = gc_repo
    tree = make_tree(repo, "tw")
    first = committed(tree, "twin.txt")
    second = amended(tree, "twin.txt")
    assert first != second
    land(repo, second)
    row = row_of(run_gc(repo.root).stdout, "tw")
    assert row.split()[0] == "DELETE", row
    assert first[:12] not in row


def test_rewrite_in_place_excludes_the_rebase_start_and_finish_entries(monkeypatch):
    """Review 9d2de112.1: a head whose only move-off entry is `rebase (finish)` was replaced by nothing."""

    # Newest first: the first row is the entry that moved HEAD off `n0`, the second row is `n0` itself.
    def moved_off(message):
        monkeypatch.setattr(
            lease, "_quiet", lambda _tree, *_a: "new\0%s\nn0\0checkout: start" % message
        )
        return lease._rewritten_in_place("t", {"n0"})

    assert moved_off("commit (amend): x") == {"n0"}
    assert moved_off("rebase (pick): x") == {"n0"}
    assert moved_off("rebase (start): x") == set()
    assert moved_off("rebase (finish): returning to refs/heads/x") == set()


def test_gc_control_reflog_head_with_no_landed_twin_keeps_the_tree(gc_repo):
    """The twin reading needs the same files touched: a rewrite that added a file keeps the older head listed, and the tree."""
    repo = gc_repo
    tree = make_tree(repo, "tx")
    first = committed(tree, "twin.txt")
    second = amended(tree, "twin.txt", extra="more.txt")
    land(repo, second)
    row = row_of(run_gc(repo.root).stdout, "tx")
    assert row.split()[0] == "KEEP", row
    assert first[:12] in row


def test_gc_merge_keeps_the_tree_though_its_parents_read_landed(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "mg")
    base = spike.must(tree, "rev-parse", "HEAD")
    one = committed(tree, "one.txt")
    spike.must(tree, "checkout", "-q", "--detach", base)
    other = committed(tree, "other.txt")
    spike.must(tree, "merge", "--no-gpg-sign", "--no-ff", "-q", "-m", "m", one)
    land(repo, one)
    land(repo, other)
    row = row_of(run_gc(repo.root, "--write").stdout, "mg")
    assert row.split()[0] == "KEEP", row
    assert "merge" in row


def test_gc_gitlink_directory_with_files_and_no_git_keeps_the_tree(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "ng")
    (tree / SUB / ".git").unlink()
    spike.write(tree / SUB / "invisible.txt", "written by hand\n")
    kept_by(run_gc(repo.root, "--write").stdout, "ng", "rule 3")
    assert (tree / SUB / "invisible.txt").is_file()


def test_gc_live_writer_named_only_by_its_first_prompt_holds_the_tree(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "pr")
    plant_agent(repo.root, "bbbb2222", prompt="Your tree is %s, commit there." % tree)
    row = row_of(run_gc(repo.root, "--write").stdout, "pr")
    assert "the live writer bbbb2222" in row, row
    assert tree.is_dir()


def test_gc_control_a_finished_writer_holds_nothing(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "fw")
    jsonl = plant_agent(repo.root, "cccc3333", tree=tree)
    stale = jsonl.stat().st_mtime - DAY_S
    os.utime(jsonl, (stale, stale))
    assert row_of(run_gc(repo.root).stdout, "fw").split()[0] == "DELETE"


def end_the_turn(jsonl):
    """The transcript of an agent that ended a turn seconds ago, which `wl_roster.proven_finished` reads as gone."""
    idle = {"type": "assistant", "message": {"stop_reason": "end_turn", "content": []}}
    jsonl.write_text(json.dumps(idle) + "\n", encoding="utf-8")
    moved = jsonl.stat().st_mtime - 30
    os.utime(jsonl, (moved, moved))


def test_gc_sweep_keeps_a_tree_just_made_with_no_writer_on_file(gc_repo):
    """A record lands 1 to 3 seconds before the agent's meta, and a lead's own lease minutes before its writer. Before the doubt clause this row read DELETE, and `--write` removed the tree."""
    repo = gc_repo
    tree = make_tree(repo, "new", fresh=True)
    before = snapshot(tree)
    row = row_of(run_gc(repo.root, "--write").stdout, "new")
    assert row.split()[0] == "KEEP", row
    assert "may still be starting" in row, row
    assert snapshot(tree) == before


def test_gc_control_the_same_tree_past_the_window_is_deleted(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "old", fresh=True)
    age_record(repo.root, "old")
    assert row_of(run_gc(repo.root, "--write").stdout, "old").split()[0] == "DELETE"
    assert not tree.exists()


def test_gc_naming_a_fresh_tree_deletes_it(gc_repo):
    """The WorktreeRemove hook and a lead collecting a finished writer both name the tree, which is the claim the sweep has no one to make."""
    repo = gc_repo
    tree = make_tree(repo, "named", fresh=True)
    assert run_gc(repo.root, "--write", "--id", "named").returncode == 0
    assert not tree.exists()


def test_gc_sweep_keeps_a_tree_whose_unfinished_writer_the_roster_lost(gc_repo):
    """The roster reads an ended turn as gone within seconds, and the harness has not marked this writer finished."""
    repo = gc_repo
    tree = make_tree(repo, "lost")
    end_the_turn(plant_agent(repo.root, "dddd4444", tree=tree))
    row = row_of(run_gc(repo.root, "--write").stdout, "lost")
    assert row.split()[0] == "KEEP", row
    assert "dddd4444 has no finished mark" in row, row
    assert tree.is_dir()


def test_gc_control_the_harness_finished_mark_frees_a_fresh_tree_at_once(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "done", fresh=True)
    end_the_turn(plant_agent(repo.root, "eeee5555", tree=tree, finished=True))
    assert row_of(run_gc(repo.root, "--write").stdout, "done").split()[0] == "DELETE"
    assert not tree.exists()


def test_gc_a_record_with_no_readable_time_stays_in_a_sweep(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "undated")
    path = repo.root / ".git" / lease.RECORD_DIR / "undated.json"
    record = json.loads(path.read_text(encoding="utf-8"))
    del record["created_at"]
    path.write_text(json.dumps(record), encoding="utf-8")
    row = row_of(run_gc(repo.root, "--write").stdout, "undated")
    assert "names no time" in row, row
    assert tree.is_dir()


def test_gc_owner_nothing_can_vouch_for_keeps_the_tree_and_a_cli_owner_does_not(gc_repo):
    repo = gc_repo
    assert run_lease(repo.root, "--name", "gh", "--owner", "ghost123").returncode == 0
    assert run_lease(repo.root, "--name", "op", "--owner", lease.DEFAULT_OWNER).returncode == 0
    age_record(repo.root, "gh")
    age_record(repo.root, "op")
    listing = run_gc(repo.root).stdout
    kept_by(listing, "gh", "rule 2")
    assert "ghost123" in row_of(listing, "gh")
    assert row_of(listing, "op").split()[0] == "DELETE", listing


def test_gc_directory_with_no_record_may_be_a_lease_being_made(gc_repo):
    repo = gc_repo
    empty = repo.holder / "making"
    empty.mkdir(parents=True)
    written = run_gc(repo.root, "--write").stdout
    kept_by(written, "making", "rule 2")
    assert "no record" in row_of(written, "making")
    assert empty.is_dir()


def test_gc_unreadable_record_and_broken_git_file_keep_the_tree(gc_repo):
    repo = gc_repo
    bad_record, bad_git = make_tree(repo, "br"), make_tree(repo, "bg")
    (repo.root / ".git" / lease.RECORD_DIR / "br.json").write_text("{not json", encoding="utf-8")
    (bad_git / ".git").write_text("gitdir: /no/such/place\n", encoding="utf-8")
    written = run_gc(repo.root, "--write").stdout
    kept_by(written, "br", "rule 2")
    kept_by(written, "bg", "rule 1")
    assert bad_record.is_dir()
    assert bad_git.is_dir()


def test_gc_record_naming_another_path_is_never_followed(gc_repo):
    repo = gc_repo
    victim = repo.root.parent / "victim"
    spike.write(victim / "kept.txt", "kept\n")
    (repo.root / ".git" / lease.RECORD_DIR).mkdir(exist_ok=True)
    lease._write_record(repo.root, {"id": "far", "path": str(victim), "owner": "feedface"})
    kept_by(run_gc(repo.root, "--write").stdout, "far", "rule 1")
    assert (victim / "kept.txt").is_file()


def test_gc_id_narrows_the_run_and_exits_1_when_that_lease_was_kept(gc_repo):
    repo = gc_repo
    clean, dirty = make_tree(repo, "ca"), make_tree(repo, "db")
    spike.write(dirty / "code.txt", "edited\n")

    narrowed = run_gc(repo.root, "--id", "ca")
    assert narrowed.returncode == 0
    assert row_of(narrowed.stdout, "db") == ""

    refused = run_gc(repo.root, "--id", "db", "--write")
    assert refused.returncode == 1
    kept_by(refused.stdout, "db", "rule 3")
    assert clean.is_dir(), "`--id` names one lease"

    assert run_gc(repo.root, "--write", "--id", "ca").returncode == 0
    gone_everywhere(repo, "ca")
    assert dirty.is_dir()


@pytest.mark.parametrize(
    "args", [("--bogus",), ("surplus",), ("--id",), ("--id", "../x"), ("--id", "missing")]
)
def test_gc_bad_argument_exits_1_and_lists_nothing(gc_repo, args):
    tree = make_tree(gc_repo, "ba")
    before = snapshot(tree)
    result = run_gc(gc_repo.root, *args, "--write")
    assert result.returncode == 1
    assert result.stdout == ""
    assert snapshot(tree) == before


def test_gc_refuses_from_a_lease_and_with_a_symlinked_holder(gc_repo, tmp_path):
    repo = gc_repo
    tree = make_tree(repo, "ro")
    from_lease = run_gc(tree)
    assert from_lease.returncode == 1
    assert "not a main checkout" in from_lease.stderr

    other = tmp_path / "other-holder"
    moved = repo.holder.rename(other)
    repo.holder.symlink_to(moved)
    refused = run_gc(repo.root, "--write")
    assert refused.returncode == 1
    assert "symlink" in refused.stderr
    assert (other / "ro").is_dir()


def test_gc_several_live_branches_refuse_the_whole_run(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "lb")
    spike.must(repo.root, "switch", "-q", "main")
    spike.must(repo.root, "branch", "0101-2", BRANCH)
    result = run_gc(repo.root, "--write")
    assert result.returncode == 1, result.stdout
    assert "several live branches" in result.stderr
    assert tree.is_dir()


def test_gc_help_and_listing_of_nothing_touch_nothing(gc_repo):
    repo = gc_repo
    for flag in ("--help", "-h"):
        shown = run_gc(repo.root, flag)
        assert shown.returncode == 0
        assert shown.stdout.startswith("Usage: ./run.sh worktree gc")
    assert not repo.holder.exists() or list(repo.holder.iterdir()) == []
    empty = run_gc(repo.root)
    assert empty.returncode == 0
    assert empty.stdout.startswith("0 row(s)")
    for verb in ("land", "leases", "gc"):
        assert verb in run_verb(repo.root, "help").stdout


# --------------------------------------------------------------------------- leases ---------------------------------------------------------------------------


def test_leases_json_names_owner_base_dirty_and_unlanded_per_repo(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "ls")
    console = gc_commit(tree, "held.txt")
    sub = gc_commit(tree / SUB, "held-sub.txt")
    spike.write(tree / "code.txt", "edited\n")
    spike.write(tree / SUB / "code.txt", "edited\n")
    before = snapshot(tree)

    result = run_verb(repo.root, "leases", "--json")
    assert result.returncode == 0, result.stderr
    rows = json.loads(result.stdout)
    assert [row["id"] for row in rows] == ["ls"]
    row = rows[0]
    assert row["owner"] == "feedface"
    assert row["path"] == str(tree)
    assert row["exists"] is True
    assert row["base"]["."] == spike.must(tree, "rev-parse", "HEAD~1")
    assert row["unlanded"] == {".": [console], SUB: [sub]}
    assert row["dirty"] == 3, "one console path, one submodule path, and the gitlink's own row"
    assert snapshot(tree) == before


def test_leases_text_has_one_line_per_lease_and_says_when_the_tree_is_gone(gc_repo):
    repo = gc_repo
    assert run_verb(repo.root, "leases").stdout == "no leases\n"
    tree = make_tree(repo, "lt")
    held = gc_commit(tree, "held.txt")
    make_tree(repo, "lu")
    remove_by_hand(repo, tree)
    result = run_verb(repo.root, "leases")
    assert result.returncode == 0
    lines = result.stdout.splitlines()
    assert len(lines) == 2
    assert lines[0].split()[0] == "lt"
    assert "owner feedface" in lines[0]
    assert ". 1 (%s)" % held[:12] in lines[0]
    assert "no tree on disk" in lines[0]
    assert "unlanded: none" in lines[1]


def test_leases_refuses_an_unknown_option(gc_repo):
    result = run_verb(gc_repo.root, "leases", "--bogus")
    assert result.returncode == 1
    assert result.stdout == ""


# --------------------------------------------------------------------------- review findings of `make_lease` ---------------------------------------------------------------------------


def test_lease_submodule_with_no_module_store_is_refused_and_leaves_nothing(repo):
    """Review d52243fa.2: the help promises each submodule at its gitlink, so an empty directory is a refusal."""
    store = repo.store(SUB)
    spike.must(repo.root, "submodule", "deinit", "-q", "-f", "--", SUB)
    spike.remove_dir(store, repo.root / ".git")
    assert (repo.root / SUB).is_dir()
    assert list((repo.root / SUB).iterdir()) == [], "fixture control: an uninitialized submodule"
    result = run_lease(repo.root, "--name", "t")
    assert result.returncode == 1, result.stdout
    assert "no module store for %s" % SUB in result.stderr
    assert "git submodule update --init" in result.stderr
    assert result.stdout == ""
    assert holder_names(repo) == []
    assert not (repo.root / ".git" / lease.RECORD_DIR / "t.json").exists()


def test_lease_exclude_failure_leaves_no_directory_holding_a_slot(repo):
    """Review d52243fa.4: the reservation's last step is the directory, so a failure before it reserves nothing."""
    exclude = repo.root / ".git" / "info" / "exclude"
    exclude.unlink()
    exclude.mkdir()
    result = run_lease(repo.root, "--name", "t")
    assert result.returncode == 1, result.stdout
    assert "refused" in result.stderr
    assert holder_names(repo) == []


@pytest.mark.parametrize("session", ["../evil1", "a/b/c/d/", ".hidden1", "spike-x1"])
def test_lease_session_id_that_is_no_path_component_is_refused(repo, session):
    """Review d52243fa.5: the default owner names a directory exactly as `--owner` does."""
    result = run_lease(repo.root, WORKLIST_SESSION_ID=session)
    assert result.returncode == 1, result.stdout
    assert "--owner" in result.stderr
    assert result.stdout == ""
    assert holder_names(repo) == []
    assert not (repo.root / ".claude" / "evil1-1").exists()
    named = run_lease(repo.root, "--owner", "abcd1234", WORKLIST_SESSION_ID=session)
    assert named.returncode == 0, named.stderr


# --------------------------------------------------------------------------- review findings of `gc`, `leases` and the hooks ---------------------------------------------------------------------------


@pytest.mark.parametrize("flag", ["--skip-worktree", "--assume-unchanged"])
def test_gc_flagged_modified_file_keeps_the_tree(gc_repo, flag):
    """Review 0bc06f7c.1: `git status` hides a modified file carrying either flag, so the flag itself is rule 3's row."""
    repo = gc_repo
    tree = make_tree(repo, "fl")
    clean = make_tree(repo, "fc")
    spike.must(tree, "update-index", flag, "code.txt")
    spike.write(tree / "code.txt", "edited\n")
    assert spike.must(tree, "status", "--porcelain") == "", "fixture control: status is blind"
    before = snapshot(tree)

    written = run_gc(repo.root, "--write")
    assert written.returncode == 0, written.stderr
    kept_by(written.stdout, "fl", "rule 3")
    assert row_of(written.stdout, "fc").split()[0] == "DELETE", written.stdout
    assert snapshot(tree) == before
    assert not clean.exists()


def gc_in_process(monkeypatch, root):
    for name, value in gc_env(root).items():
        monkeypatch.setenv(name, value)


def test_gc_write_counts_a_tree_whose_removal_failed_as_not_deletable(gc_repo, monkeypatch):
    """Review 0bc06f7c.2."""
    repo = gc_repo
    make_tree(repo, "st")
    gc_in_process(monkeypatch, repo.root)
    monkeypatch.setattr(lease, "_rollback", lambda *_args: [])
    code, lines = lease.run_gc(repo.root, write=True)
    assert code == 1, lines
    assert lines[-1].startswith("1 row(s): 0 deletable, 0 kept, 1 not fully removed;"), lines[-1]


def test_gc_failed_removal_keeps_the_pin_and_record_of_the_tree_that_survived(gc_repo, monkeypatch):
    """Review 0bc06f7c.6: the pin is the ref protecting the HEAD of a tree still on disk."""
    repo = gc_repo
    tree = make_tree(repo, "sv")
    sha = gc_commit(tree, "landed.txt")
    land(repo, sha)
    gc_in_process(monkeypatch, repo.root)
    monkeypatch.setattr(lease, "_rollback", lambda *_args: [])
    code, _lines = lease.run_gc(repo.root, write=True)
    assert code == 1
    assert tree.is_dir()
    assert pin_of(repo.root, "sv") == sha
    assert (repo.root / ".git" / lease.RECORD_DIR / "sv.json").is_file()


def test_leases_lists_a_lease_that_exists_only_as_a_pin(gc_repo):
    """Review 0bc06f7c.3: `gc` lists a pin with no record and no tree, so `leases` does too."""
    repo = gc_repo
    tree = make_tree(repo, "po")
    held = gc_commit(tree, "held.txt")
    remove_by_hand(repo, tree)
    (repo.root / ".git" / lease.RECORD_DIR / "po.json").unlink()
    rows = json.loads(run_verb(repo.root, "leases", "--json").stdout)
    assert [row["id"] for row in rows] == ["po"]
    assert rows[0]["unlanded"] == {".": [held]}
    assert rows[0]["exists"] is False


def test_leases_never_runs_git_in_a_path_its_record_names(gc_repo, monkeypatch):
    """Review 0bc06f7c.4: a record naming a directory outside the holder is a rule 1 problem, read by no git."""
    repo = gc_repo
    outside = repo.root.parent / "elsewhere"
    add_detached(repo.root, outside)
    (repo.root / ".git" / lease.RECORD_DIR).mkdir(exist_ok=True)
    lease._write_record(repo.root, {"id": "rec", "path": str(outside), "owner": "feedface"})
    asked = []
    real = spike.git

    def watching(cwd, *args, **kwargs):
        asked.append(str(cwd))
        return real(cwd, *args, **kwargs)

    monkeypatch.setattr(spike, "git", watching)
    rows = lease.lease_rows(repo.root)
    assert [row["id"] for row in rows] == ["rec"]
    assert rows[0]["path"] == str(repo.holder / "rec")
    assert any("rule 1" in problem for problem in rows[0]["problems"]), rows[0]
    assert asked, "fixture control: the run asked git something"
    assert not [cwd for cwd in asked if cwd.startswith(str(outside))], asked


def test_gc_removed_tree_named_by_a_live_item_is_kept_though_its_commits_landed(gc_repo):
    """Review 0bc06f7c.5: a landed-commit check does not know that an open item still names the lease."""
    repo = gc_repo
    tree = make_tree(repo, "gi")
    land(repo, gc_commit(tree, "landed.txt"))
    plant_leased_item(repo.root, "gc fixture holds the tree named gi")
    remove_by_hand(repo, tree)
    listing = run_gc(repo.root, "--write")
    assert listing.returncode == 0, listing.stderr
    kept_by(listing.stdout, "gi", "rule 2")
    assert (repo.root / ".git" / lease.RECORD_DIR / "gi.json").is_file()
    assert pin_of(repo.root, "gi") != ""


@pytest.mark.parametrize("verb", ["lease-hook", "gc-hook"])
@pytest.mark.parametrize("payload", [[1], "text", 3, None])
def test_hooks_refuse_json_that_is_no_object_and_log_nothing(repo, verb, payload):
    """Review ae354f14.1 and .2."""
    cache = repo.root / ".ci" / "cache"
    cache.mkdir(parents=True, exist_ok=True)
    done = run_worktree_hook(repo.root, verb, payload)
    assert done.returncode == 1, done.stdout
    assert "refused:" in done.stderr
    assert "not a JSON object" in done.stderr
    assert "Traceback" not in done.stderr
    assert done.stdout == ""
    assert not (cache / "worktree-hook-input.jsonl").exists()
    assert not hasattr(lease, "HOOK_INPUT_LOG")


def test_leases_from_inside_a_lease_reads_the_main_checkout_and_gc_land_name_it(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "in")
    spike.write(tree / "code.txt", "edited\n")
    before = snapshot(tree)
    env = {**gc_env(repo.root), paths.ROOT_ENV: str(tree)}

    def inside(*args):
        return subprocess.run(
            [sys.executable, "-m", "rediacc_ci.dev.worktree", *args],
            cwd=str(paths.CI_DIR),
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )

    listed = inside("leases", "--json")
    assert listed.returncode == 0, listed.stderr
    assert [row["id"] for row in json.loads(listed.stdout)] == ["in"]
    for args in (("gc",), ("gc", "--write"), ("land", "in")):
        refused = inside(*args)
        assert refused.returncode == 1, args
        assert "refused:" in refused.stderr
        assert "not a main checkout" in refused.stderr
        assert str(repo.root) in refused.stderr, refused.stderr
    assert snapshot(tree) == before


def test_lease_seed_refuses_an_e2e_directory_that_lists_nothing(repo):
    """VACUOUS: an e2e directory without one entry is a wrong path, and the seed names it instead of copying nothing."""
    (repo.root / "packages" / "e2e-tests" / ".env").unlink()
    result = run_lease(repo.root, "--name", "empty")
    assert result.returncode == 1
    assert "VACUOUS" in result.stderr
    assert "lists no entry at all" in result.stderr
    assert result.stdout == ""
    assert holder_names(repo) == []


@pytest.mark.parametrize(
    ("shared_dirty", "dist"),
    [(False, "live\n"), (True, "built\n")],
    ids=["clean-shared-copies-the-live-dist", "dirty-shared-rebuilds-in-the-lease"],
)
def test_lease_seed_dist_of_a_dependant_follows_the_dirt_of_shared(tmp_path, shared_dirty, dist):
    """`packages/provisioning` is clean in both runs; only the dirt of `packages/shared` decides whether its dist is copied or built."""
    repo = make_repo(tmp_path.resolve())
    package = repo.root / "packages" / "provisioning"
    write_json(
        package / "package.json",
        {"name": "@x/provisioning", "version": "1.0.0", "scripts": {"build": "node build.js"}},
    )
    spike.write(package / "build.js", BUILD_JS)
    spike.commit_all(repo.root, "console: provisioning")
    spike.write(package / "dist" / "built.txt", "live\n")
    if shared_dirty:
        spike.write(repo.root / "packages" / "shared" / "index.js", "module.exports = 'dirty';\n")
    result = run_lease(repo.root, "--name", "dist")
    assert result.returncode == 0, result.stderr
    tree = pathlib.Path(result.stdout.splitlines()[-1])
    built = tree / "packages" / "provisioning" / "dist" / "built.txt"
    assert built.read_text(encoding="utf-8") == dist


SIGNUMS = (signal.SIGINT, signal.SIGTERM, signal.SIGHUP)


@pytest.mark.parametrize("raises", [False, True])
def test_remove_row_restores_the_signal_dispositions_it_found(monkeypatch, raises):
    """The removal holds the signals; afterwards each one is what it was, also when the removal raised."""
    sentinel: dict[signal.Signals, Any] = {
        signal.SIGINT: signal.SIG_DFL,
        signal.SIGTERM: signal.SIG_DFL,
        signal.SIGHUP: lambda *_a: None,
    }
    saved = {s: signal.getsignal(s) for s in SIGNUMS}
    try:
        for signum, handler in sentinel.items():
            signal.signal(signum, handler)
        seen = {}

        def held(_world, _row):
            seen.update({s: signal.getsignal(s) for s in SIGNUMS})
            if raises:
                raise RuntimeError("boom")
            return []

        monkeypatch.setattr(lease, "_remove_row_held", held)
        if raises:
            with pytest.raises(RuntimeError):
                lease._remove_row(None, None)
        else:
            assert lease._remove_row(None, None) == []
        assert set(seen.values()) == {signal.SIG_IGN}
        assert {s: signal.getsignal(s) for s in SIGNUMS} == sentinel
    finally:
        for signum, handler in saved.items():
            signal.signal(signum, handler)


@pytest.mark.parametrize("raises", [False, True])
def test_rollback_restores_the_signal_dispositions_it_found(monkeypatch, raises):
    """#feeca5b3: the rollback holds the signals and puts each back, so an ignored SIGTERM never outlives it."""
    sentinel: dict[signal.Signals, Any] = {
        signal.SIGINT: signal.SIG_DFL,
        signal.SIGTERM: signal.SIG_DFL,
        signal.SIGHUP: lambda *_a: None,
    }
    saved = {s: signal.getsignal(s) for s in SIGNUMS}
    try:
        for signum, handler in sentinel.items():
            signal.signal(signum, handler)
        seen = {}

        def held(_repo, _path):
            seen.update({s: signal.getsignal(s) for s in SIGNUMS})
            if raises:
                raise RuntimeError("boom")
            return []

        monkeypatch.setattr(lease, "_rollback_held", held)
        if raises:
            with pytest.raises(RuntimeError):
                lease._rollback(None, None)
        else:
            assert lease._rollback(None, None) == []
        assert set(seen.values()) == {signal.SIG_IGN}
        assert {s: signal.getsignal(s) for s in SIGNUMS} == sentinel
    finally:
        for signum, handler in saved.items():
            signal.signal(signum, handler)


def test_make_lease_restores_the_signal_dispositions_it_found(monkeypatch):
    """#feeca5b3: make_lease arms the lease's handler only for the build; the caller's handlers come back after."""
    sentinel: dict[signal.Signals, Any] = {
        signal.SIGINT: signal.SIG_DFL,
        signal.SIGTERM: signal.SIG_DFL,
        signal.SIGHUP: lambda *_a: None,
    }
    saved = {s: signal.getsignal(s) for s in SIGNUMS}
    try:
        for signum, handler in sentinel.items():
            signal.signal(signum, handler)
        seen = {}
        monkeypatch.setattr(lease, "_main_checkout", lambda root: root)
        monkeypatch.setattr(lease, "live_tip", lambda _root: "tip")
        monkeypatch.setattr(lease, "gitlinks_at", lambda _root, _tip: [])
        monkeypatch.setattr(lease, "_reserve", lambda _root, _name, _owner: ("id", "/tmp/x"))

        def armed(*_a):
            seen.update({s: signal.getsignal(s) for s in SIGNUMS})
            return "/tmp/x"

        monkeypatch.setattr(lease, "_make_lease_armed", armed)
        assert lease.make_lease("/root") == "/tmp/x"
        assert seen[signal.SIGTERM] is not signal.SIG_DFL
        assert {s: signal.getsignal(s) for s in SIGNUMS} == sentinel
    finally:
        for signum, handler in saved.items():
            signal.signal(signum, handler)


def test_lease_hidden_lock_package_missing_on_disk_forces_a_real_install(repo):
    """A package the hidden lockfile lists but the disk lacks makes the live install a difference, so the seed installs instead of linking it."""
    root = repo.root
    shutil.rmtree(root / "node_modules" / "dep")
    result = run_lease(root, "--name", "t")
    assert "node_modules/dep is in the hidden lockfile but not on disk" in result.stderr


def test_control_gc_keeps_a_dirty_tree_without_discard(repo):
    made = run_lease(repo.root, "--name", "dirty-keep", "--owner", "cli")
    assert made.returncode == 0, made.stderr
    tree = pathlib.Path(made.stdout.strip())
    spike.write(tree / "scratch.txt", "work\n")
    done = run_gc(repo.root, "--write", "--id", "dirty-keep")
    assert done.returncode == 1
    assert (tree / "scratch.txt").is_file()


def test_gc_waives_a_dirty_path_the_live_branch_already_holds(gc_repo):
    """Working-tree design 1: a finished tree whose only dirty path holds the blob the live tip holds there is removed, with no --discard-dirty."""
    repo = gc_repo
    tree = make_tree(repo, "same")
    spike.write(repo.root / "landed.txt", "landed elsewhere\n")
    spike.commit_all(repo.root, "console: landed through another commit")
    spike.write(tree / "landed.txt", "landed elsewhere\n")
    listing = run_gc(repo.root)
    assert row_of(listing.stdout, "same").split()[0] == "DELETE", listing.stdout


def test_land_refusal_waives_a_dirty_path_the_live_branch_holds(gc_repo, capsys):
    """The land's refusal reads dirt as gc does: a path whose content the live tip holds is waived and named in one line."""
    repo = gc_repo
    make_tree(repo, "same")
    spike.write(repo.root / "landed.txt", "landed elsewhere\n")
    spike.commit_all(repo.root, "console: landed through another commit")
    tree = pathlib.Path(lease._record_of(repo.root, "same")["path"])
    spike.write(tree / "landed.txt", "landed elsewhere\n")
    rows = lease._lease_dirty(repo.root, lease._record_of(repo.root, "same"))
    assert not any("landed.txt" in row for row in rows), rows
    assert "waived: same landed.txt (content equals the live branch)" in capsys.readouterr().out


def test_land_refusal_keeps_staged_and_worktree_paths_whose_content_differs(gc_repo, capsys):
    """Control: a staged-only and a worktree-only path with content the branch lacks still defer, and `leases` counts the same two."""
    repo = gc_repo
    tree = make_tree(repo, "differs2")
    spike.write(repo.root / "landed.txt", "landed elsewhere\n")
    spike.commit_all(repo.root, "console: landed through another commit")
    spike.write(tree / "staged.txt", "staged only\n")
    spike.must(tree, "add", "staged.txt")
    spike.write(tree / "code.txt", "edited in the worktree only\n")
    record = lease._record_of(repo.root, "differs2")
    rows = lease._lease_dirty(repo.root, record)
    assert any("staged.txt" in row for row in rows), rows
    assert any("code.txt" in row for row in rows), rows
    assert "waived:" not in capsys.readouterr().out
    listed = json.loads(run_verb(repo.root, "leases", "--json").stdout)
    assert listed[0]["dirty"] == len(rows)


def test_leases_listing_and_land_refusal_waive_a_staged_path_equal_to_the_branch(gc_repo):
    """Staged-only content the live tip holds byte for byte counts 0 in `leases` and in the land's refusal alike."""
    repo = gc_repo
    tree = make_tree(repo, "same2")
    spike.write(repo.root / "landed.txt", "landed elsewhere\n")
    spike.commit_all(repo.root, "console: landed through another commit")
    spike.write(tree / "landed.txt", "landed elsewhere\n")
    spike.must(tree, "add", "landed.txt")
    rows = lease._lease_dirty(repo.root, lease._record_of(repo.root, "same2"), emit=lambda _l: None)
    assert rows == []
    assert json.loads(run_verb(repo.root, "leases", "--json").stdout)[0]["dirty"] == 0


def _older_version_world(repo, name):
    """A lease tree cut from a root whose `landed.txt` then moves v1 to v2 on the live branch; the tree is returned with the path still absent there."""
    tree = make_tree(repo, name)
    spike.write(repo.root / "landed.txt", "v1\n")
    spike.commit_all(repo.root, "console: landed.txt v1")
    spike.write(repo.root / "landed.txt", "v2\n")
    spike.commit_all(repo.root, "console: landed.txt v2")
    return tree


def test_gc_keeps_a_tree_whose_dirty_path_equals_only_an_older_version(gc_repo):
    """#0231fb7f: a dirty path equal to an older version of the path on the live branch is content the tip lacks, so gc keeps the tree by rule 3 instead of removing the edit."""
    repo = gc_repo
    tree = _older_version_world(repo, "older")
    spike.write(tree / "landed.txt", "v1\n")
    kept_by(run_gc(repo.root).stdout, "older", "rule 3")
    written = run_gc(repo.root, "--write")
    assert "deleted 0" in written.stdout, written.stdout
    assert (tree / "landed.txt").read_text() == "v1\n"


def test_control_gc_collects_a_tree_whose_dirty_path_equals_the_tip_over_an_older_version(gc_repo):
    """Control: the same history with the dirty content equal to the tip's v2 is waived, and gc lists the tree for removal."""
    repo = gc_repo
    tree = _older_version_world(repo, "attip")
    spike.write(tree / "landed.txt", "v2\n")
    listing = run_gc(repo.root)
    assert row_of(listing.stdout, "attip").split()[0] == "DELETE", listing.stdout


def test_land_refusal_keeps_a_dirty_path_equal_only_to_an_older_version(gc_repo, capsys):
    """#0231fb7f: the land's refusal keeps the same row, so a lease whose only edit restores an older version defers instead of landing without it."""
    repo = gc_repo
    _older_version_world(repo, "older2")
    record = lease._record_of(repo.root, "older2")
    spike.write(pathlib.Path(record["path"]) / "landed.txt", "v1\n")
    rows = lease._lease_dirty(repo.root, record)
    assert any("landed.txt" in row for row in rows), rows
    assert "waived:" not in capsys.readouterr().out
    assert json.loads(run_verb(repo.root, "leases", "--json").stdout)[0]["dirty"] == 1


def test_control_land_refusal_waives_a_dirty_path_equal_to_the_tip_over_an_older_version(
    gc_repo, capsys
):
    repo = gc_repo
    _older_version_world(repo, "attip2")
    record = lease._record_of(repo.root, "attip2")
    spike.write(pathlib.Path(record["path"]) / "landed.txt", "v2\n")
    assert lease._lease_dirty(repo.root, record) == []
    assert "waived: attip2 landed.txt (content equals the live branch)" in capsys.readouterr().out


def test_control_gc_keeps_a_dirty_path_whose_blob_the_live_branch_lacks(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "differs")
    spike.write(repo.root / "landed.txt", "landed elsewhere\n")
    spike.commit_all(repo.root, "console: landed through another commit")
    spike.write(tree / "landed.txt", "a different edit\n")
    kept_by(run_gc(repo.root).stdout, "differs", "rule 3")


def test_gc_discard_dirty_removes_the_named_tree_and_prints_the_reason(repo):
    made = run_lease(repo.root, "--name", "dirty-done", "--owner", "cli")
    assert made.returncode == 0, made.stderr
    tree = pathlib.Path(made.stdout.strip())
    spike.write(tree / "scratch.txt", "work\n")
    reason = "already landed on the tip as a3-way apply"
    done = run_gc(repo.root, "--write", "--id", "dirty-done", "--discard-dirty", reason)
    assert done.returncode == 0, done.stdout + done.stderr
    assert not tree.exists()
    assert "WAIVE" in done.stdout
    assert reason in done.stdout


def test_gc_discard_dirty_marks_the_waiver_incomplete_when_the_removal_did_not_finish(
    gc_repo, monkeypatch
):
    """A removal that left survivors may still have discarded part of the dirty work, so the WAIVE line is printed and says the removal is incomplete."""
    repo = gc_repo
    tree = make_tree(repo, "wv")
    spike.write(tree / "scratch.txt", "work\n")
    gc_in_process(monkeypatch, repo.root)
    reason = "already landed on the tip as a 3-way apply"
    monkeypatch.setattr(lease, "_rollback", lambda *_args: [])
    code, lines = lease.run_gc(repo.root, write=True, only="wv", discard_dirty=reason)
    assert code == 1
    waived = [ln for ln in lines if "WAIVE" in ln]
    assert len(waived) == 1, lines
    assert "removal incomplete" in waived[0]
    assert reason in waived[0]
    assert "1 not fully removed" in lines[-1]


def test_gc_discard_dirty_refuses_a_sweep_or_a_short_reason(repo):
    make_tree(repo, "dirty-sweep")
    sweep = run_gc(repo.root, "--write", "--discard-dirty", "a long enough reason for this")
    assert sweep.returncode == 1
    assert "needs --write and --id" in sweep.stderr
    short = run_gc(repo.root, "--write", "--id", "dirty-sweep", "--discard-dirty", "landed")
    assert short.returncode == 1
    assert "at least 20 characters" in short.stderr
    for reason in ("", "   "):
        empty = run_gc(repo.root, "--write", "--id", "dirty-sweep", "--discard-dirty", reason)
        assert empty.returncode == 1, "an empty reason was ignored instead of refused"
        assert "at least 20 characters" in empty.stderr


def test_gc_discard_dirty_audits_no_waiver_for_a_tree_another_problem_keeps(repo):
    """The WAIVE line says the dirty paths were discarded; a tree that stays (here an unlanded commit) must not print it."""
    made = run_lease(repo.root, "--name", "dirty-kept", "--owner", "cli")
    assert made.returncode == 0, made.stderr
    tree = pathlib.Path(made.stdout.strip())
    committed(tree, "unlanded.txt")
    spike.write(tree / "scratch.txt", "work\n")
    done = run_gc(
        repo.root,
        "--write",
        "--id",
        "dirty-kept",
        "--discard-dirty",
        "already landed elsewhere, checked",
    )
    assert done.returncode == 1, done.stdout + done.stderr
    assert tree.exists()
    assert "KEEP" in done.stdout
    assert "WAIVE" not in done.stdout


def test_make_lease_restores_the_signal_dispositions_when_the_build_raises(monkeypatch):
    """The finally puts each caller handler back on the raising path too, and the original error surfaces."""
    sentinel: dict[signal.Signals, Any] = {
        signal.SIGINT: signal.SIG_DFL,
        signal.SIGTERM: signal.SIG_DFL,
        signal.SIGHUP: lambda *_a: None,
    }
    saved = {s: signal.getsignal(s) for s in SIGNUMS}
    try:
        for signum, handler in sentinel.items():
            signal.signal(signum, handler)
        monkeypatch.setattr(lease, "_main_checkout", lambda root: root)
        monkeypatch.setattr(lease, "live_tip", lambda _root: "tip")
        monkeypatch.setattr(lease, "gitlinks_at", lambda _root, _tip: [])
        monkeypatch.setattr(lease, "_reserve", lambda _root, _name, _owner: ("id", "/tmp/x"))

        def armed(*_a):
            raise RuntimeError("build failed")

        monkeypatch.setattr(lease, "_make_lease_armed", armed)
        with pytest.raises(RuntimeError, match="build failed"):
            lease.make_lease("/root")
        assert {s: signal.getsignal(s) for s in SIGNUMS} == sentinel
    finally:
        for signum, handler in saved.items():
            signal.signal(signum, handler)


def test_make_lease_restores_the_signals_when_arming_itself_raises(monkeypatch):
    """spike.arm_signals can fail after installing a handler; the restore must still run."""
    saved = {s: signal.getsignal(s) for s in SIGNUMS}
    try:
        for signum in SIGNUMS:
            signal.signal(signum, signal.SIG_DFL)
        monkeypatch.setattr(lease, "_main_checkout", lambda root: root)
        monkeypatch.setattr(lease, "live_tip", lambda _root: "tip")
        monkeypatch.setattr(lease, "gitlinks_at", lambda _root, _tip: [])
        monkeypatch.setattr(lease, "_reserve", lambda _root, _name, _owner: ("id", "/tmp/x"))

        def half_armed():
            signal.signal(signal.SIGTERM, signal.SIG_IGN)
            raise OSError("arming failed")

        monkeypatch.setattr(lease.spike, "arm_signals", half_armed)
        with pytest.raises(OSError, match="arming failed"):
            lease.make_lease("/root")
        assert signal.getsignal(signal.SIGTERM) == signal.SIG_DFL
    finally:
        for signum, handler in saved.items():
            signal.signal(signum, handler)


def test_a_handler_installed_outside_python_restores_as_the_default_and_the_rest_come_back():
    """getsignal answers None for such a handler, and signal.signal(signum, None) raises TypeError."""
    saved = {s: signal.getsignal(s) for s in SIGNUMS}
    try:
        for signum in SIGNUMS:
            signal.signal(signum, signal.SIG_IGN)

        def keep(*_a: object) -> None:
            return None

        lease._restore_signal_handlers(
            {signal.SIGINT: None, signal.SIGTERM: keep, signal.SIGHUP: signal.SIG_DFL}
        )
        assert signal.getsignal(signal.SIGINT) == signal.SIG_DFL
        assert signal.getsignal(signal.SIGTERM) is keep
        assert signal.getsignal(signal.SIGHUP) == signal.SIG_DFL
    finally:
        for signum, handler in saved.items():
            signal.signal(signum, handler)


def test_a_failed_restore_of_one_signal_still_restores_the_later_ones(monkeypatch):
    """The failure on SIGINT is collected and raised after the loop, so SIGTERM and SIGHUP still go back."""
    real = signal.signal
    calls: list[int] = []

    def flaky(signum, handler):
        calls.append(signum)
        if signum == signal.SIGINT:
            raise OSError("cannot set SIGINT")
        return real(signum, handler)

    saved = {s: signal.getsignal(s) for s in SIGNUMS}
    try:
        for signum in SIGNUMS:
            real(signum, signal.SIG_IGN)

        def keep(*_a: object) -> None:
            return None

        monkeypatch.setattr(lease.signal, "signal", flaky)
        with pytest.raises(OSError, match="cannot set SIGINT"):
            lease._restore_signal_handlers(
                {signal.SIGINT: keep, signal.SIGTERM: keep, signal.SIGHUP: signal.SIG_DFL}
            )
        monkeypatch.undo()
        assert calls == [signal.SIGINT, signal.SIGTERM, signal.SIGHUP]
        assert signal.getsignal(signal.SIGTERM) is keep
        assert signal.getsignal(signal.SIGHUP) == signal.SIG_DFL
    finally:
        for signum, handler in saved.items():
            real(signum, handler)


def superseded_fixture(repo, name):
    """A tree whose one commit never lands by pick, and a different commit already on the live tip standing for it."""
    tree = make_tree(repo, name)
    spike.write(tree / "dup.txt", "tree variant\n")
    spike.must(tree, "add", "--", "dup.txt")
    done = spike.git(tree, "commit", "--no-gpg-sign", "-m", "feat: dup variant\n\n%s" % TRAILERS)
    assert done.returncode == 0, done.stderr
    sha = spike.must(tree, "rev-parse", "HEAD")
    pinned = run_pin_verb(tree)
    assert pinned.returncode == 0, pinned.stderr
    landed = committed(repo.root, "dup.txt")
    return tree, sha, landed


def test_control_gc_keeps_a_tree_whose_unlanded_commit_is_not_named_superseded(gc_repo):
    tree, sha, _landed = superseded_fixture(gc_repo, "sup0")
    done = run_gc(gc_repo.root, "--write", "--id", "sup0")
    assert done.returncode == 1, done.stdout
    assert tree.exists()
    assert sha[:12] in row_of(done.stdout, "sup0")


def test_gc_superseded_by_removes_the_tree_prints_the_reason_and_the_stop_check_reads_it_landed(
    gc_repo,
):
    tree, sha, landed = superseded_fixture(gc_repo, "sup1")
    reason = "same test fix landed as the named commit"
    done = run_gc(
        gc_repo.root, "--write", "--id", "sup1", "--superseded-by", "%s=%s" % (sha, landed),
        "--reason", reason,
    )  # fmt: skip
    assert done.returncode == 0, done.stdout + done.stderr
    assert not tree.exists()
    assert reason in done.stdout
    assert "WAIVE" in done.stdout
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    assert sha in ledger.read_text()
    tip = spike.must(gc_repo.root, "rev-parse", "HEAD")
    watch = lease._hook_module("wl_worktrees")
    assert watch.superseded_commits(gc_repo.root, {sha}, tip) == {sha}


def test_gc_superseded_by_pending_refuses_a_lease_with_no_holder_and_no_unlanded_commit(gc_repo):
    """4d305588.1: `pending:<id>` waives a commit only while that lease is live, as the Stop hook reads it."""
    tree, sha, _landed = superseded_fixture(gc_repo, "pen1")
    idle = make_tree(gc_repo, "pen2")
    reason = "the change waits in another live lease"
    done = run_gc(
        gc_repo.root, "--write", "--id", "pen1", "--superseded-by", "%s=pending:pen2" % sha,
        "--reason", reason,
    )  # fmt: skip
    assert done.returncode == 1, done.stdout + done.stderr
    assert "pen2 is not live" in done.stderr
    assert tree.exists()
    assert idle.exists()
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    assert not ledger.exists() or sha not in ledger.read_text()


def test_control_gc_superseded_by_pending_accepts_a_lease_holding_unlanded_commits(gc_repo):
    tree, sha, _landed = superseded_fixture(gc_repo, "pen3")
    other = make_tree(gc_repo, "pen4")
    spike.write(other / "dup.txt", "other variant\n")
    spike.must(other, "add", "--", "dup.txt")
    done = spike.git(other, "commit", "--no-gpg-sign", "-m", "feat: other\n\n%s" % TRAILERS)
    assert done.returncode == 0, done.stderr
    assert run_pin_verb(other).returncode == 0
    done = run_gc(
        gc_repo.root, "--write", "--id", "pen3", "--superseded-by", "%s=pending:pen4" % sha,
        "--reason", "the change waits in another live lease",
    )  # fmt: skip
    assert done.returncode == 0, done.stdout + done.stderr
    assert not tree.exists()
    assert other.exists()


def test_gc_superseded_by_accepts_a_change_split_across_two_landed_commits(gc_repo):
    """A lease commit whose paths landed through two commits is waived by naming both with "+"; one alone is refused."""
    tree = make_tree(gc_repo, "sup5")
    spike.write(tree / "a.txt", "tree a\n")
    spike.write(tree / "b.txt", "tree b\n")
    spike.must(tree, "add", "--", "a.txt", "b.txt")
    done = spike.git(tree, "commit", "--no-gpg-sign", "-m", "feat: two halves\n\n%s" % TRAILERS)
    assert done.returncode == 0, done.stderr
    sha = spike.must(tree, "rev-parse", "HEAD")
    assert run_pin_verb(tree).returncode == 0
    first = committed(gc_repo.root, "a.txt")
    second = committed(gc_repo.root, "b.txt")
    reason = "landed split across the two named commits"
    alone = run_gc(gc_repo.root, "--write", "--id", "sup5", "--superseded-by", "%s=%s" % (sha, first), "--reason", reason)  # fmt: skip
    assert alone.returncode != 0
    assert tree.exists()
    both = run_gc(gc_repo.root, "--write", "--id", "sup5", "--superseded-by", "%s=%s+%s" % (sha, first, second), "--reason", reason)  # fmt: skip
    assert both.returncode == 0, both.stdout + both.stderr
    assert not tree.exists()
    tip = spike.must(gc_repo.root, "rev-parse", "HEAD")
    watch = lease._hook_module("wl_worktrees")
    assert watch.superseded_commits(gc_repo.root, {sha}, tip) == {sha}


def test_gc_superseded_by_bare_sha_names_the_single_unlanded_commit(gc_repo):
    tree, _sha, landed = superseded_fixture(gc_repo, "sup2")
    done = run_gc(
        gc_repo.root, "--write", "--id", "sup2", "--superseded-by", landed,
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert done.returncode == 0, done.stdout + done.stderr
    assert not tree.exists()


def test_gc_superseded_by_refuses_a_landed_sha_off_the_live_branch(gc_repo):
    tree, sha, _landed = superseded_fixture(gc_repo, "sup3")
    side = spike.must(
        gc_repo.root, "commit-tree", "HEAD^{tree}", "-p", "HEAD~1", "-m", "side"
    ).strip()
    spike.must(gc_repo.root, "branch", "side-work", side)
    done = run_gc(
        gc_repo.root, "--write", "--id", "sup3", "--superseded-by", "%s=%s" % (sha, side),
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert done.returncode == 1
    assert "not an ancestor" in done.stderr
    assert tree.exists()
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    assert not ledger.exists() or sha not in ledger.read_text()


def test_gc_superseded_by_refuses_a_short_reason_a_sweep_and_an_unnamed_commit(gc_repo):
    tree, sha, landed = superseded_fixture(gc_repo, "sup4")
    pair = "%s=%s" % (sha, landed)
    short = run_gc(
        gc_repo.root, "--write", "--id", "sup4", "--superseded-by", pair, "--reason", "dup"
    )
    assert short.returncode == 1
    assert "at least 20 characters" in short.stderr
    sweep = run_gc(
        gc_repo.root,
        "--write",
        "--superseded-by",
        pair,
        "--reason",
        "same test fix landed as named",
    )
    assert sweep.returncode == 1
    assert "needs --write and --id" in sweep.stderr
    extra = gc_commit(tree, "second.txt")
    partial = run_gc(
        gc_repo.root, "--write", "--id", "sup4", "--superseded-by", pair,
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert partial.returncode == 1
    assert "is not named" in partial.stderr
    assert extra[:12] in partial.stderr
    assert tree.exists()


def test_gc_superseded_by_refuses_a_landed_commit_that_shares_no_path_with_the_lease_commit(
    gc_repo,
):
    tree, sha, _landed = superseded_fixture(gc_repo, "sup5")
    unrelated = committed(gc_repo.root, "unrelated.txt")
    done = run_gc(
        gc_repo.root, "--write", "--id", "sup5", "--superseded-by", "%s=%s" % (sha, unrelated),
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert done.returncode == 1
    assert "does not change dup.txt" in done.stderr
    # 918cfd41.3: the landed commit is shown at the usual short width, not a longer slice of its full sha.
    assert "%s does not change" % unrelated[: lease.SHA_SHOWN] in done.stderr
    assert tree.exists()
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    assert not ledger.exists() or sha not in ledger.read_text()


def test_gc_superseded_by_names_an_empty_lease_commit_as_empty_not_unreadable(gc_repo):
    """97b56dda.2: an --allow-empty lease commit changes no path; the refusal says so instead of calling the diff unreadable."""
    tree = make_tree(gc_repo, "sup12")
    done = spike.git(
        tree, "commit", "--no-gpg-sign", "--allow-empty", "-m", "chore: empty\n\n%s" % TRAILERS
    )
    assert done.returncode == 0, done.stderr
    sha = spike.must(tree, "rev-parse", "HEAD")
    pinned = run_pin_verb(tree)
    assert pinned.returncode == 0, pinned.stderr
    landed = committed(gc_repo.root, "dup.txt")
    done = run_gc(
        gc_repo.root, "--write", "--id", "sup12", "--superseded-by", "%s=%s" % (sha, landed),
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert done.returncode == 1
    assert "%s changes no path" % sha[: lease.SHA_SHOWN] in done.stderr
    assert "could not be read" not in done.stderr
    assert tree.exists()


def test_control_gc_superseded_by_names_an_unreadable_landed_diff_as_unreadable(
    gc_repo, monkeypatch, capsys
):
    """The other half of 97b56dda.2: git failing on the diff still reads as unreadable, not as empty."""
    _tree, sha, landed = superseded_fixture(gc_repo, "sup13")
    gc_in_process(monkeypatch, gc_repo.root)
    monkeypatch.setattr(lease, "_touched", lambda _repo, _sha: None)
    rc, _lines = lease.run_gc(
        gc_repo.root,
        write=True,
        only="sup13",
        superseded=[(sha, landed)],
        reason="same test fix landed as the named commit",
    )
    assert rc == 1
    err = capsys.readouterr().err
    assert "could not be read" in err
    assert "changes no path" not in err


def test_du_bytes_is_none_for_a_partly_unreadable_tree_and_measures_a_readable_one(
    tmp_path, monkeypatch
):
    """05003da0.4: du exits non-zero with a partial total when it cannot read part of a tree; that is no measurement."""
    (tmp_path / "f").write_text("x" * 5000)
    assert lease._du_bytes(tmp_path) > 0
    partial = subprocess.CompletedProcess(["du"], 1, stdout="4\t%s\n" % tmp_path, stderr="denied")
    monkeypatch.setattr(lease.subprocess, "run", lambda *_a, **_k: partial)
    assert lease._du_bytes(tmp_path) is None


def test_gc_drop_refuses_an_unreadable_subject_once_and_keeps_the_tree(
    gc_repo, monkeypatch, capsys
):
    """010ac8a8.1 and .3: a commit whose subject git cannot read is refused, never written with an empty subject, and a sha named twice is refused once for it."""
    tree, sha, _landed = superseded_fixture(gc_repo, "drop4")
    gc_in_process(monkeypatch, gc_repo.root)
    real = lease._quiet
    monkeypatch.setattr(lease, "_quiet", lambda cwd, *a: None if a[0] == "log" else real(cwd, *a))
    rc, _lines = lease.run_gc(
        gc_repo.root, write=True, only="drop4", reason="replaced by another design entirely",
        drop=[sha, sha],
    )  # fmt: skip
    assert rc == 1
    err = capsys.readouterr().err
    assert err.count("could not read commit") == 1, err
    assert tree.exists()
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    assert not ledger.exists()


def test_control_gc_drop_reads_the_subject_when_git_can(gc_repo, monkeypatch, capsys):
    """Silent control of 010ac8a8.1: the same drop with a readable subject records it."""
    _tree, sha, _landed = superseded_fixture(gc_repo, "drop5")
    gc_in_process(monkeypatch, gc_repo.root)
    rc, _lines = lease.run_gc(
        gc_repo.root, write=True, only="drop5", reason="replaced by another design entirely",
        drop=[sha],
    )  # fmt: skip
    assert rc == 0, capsys.readouterr().err
    assert "could not read commit" not in capsys.readouterr().err


def test_gc_both_waivers_without_write_name_both_flags(gc_repo, monkeypatch, capsys):
    """010ac8a8.2: the refusal label joins the two waiver flags when both are given."""
    _tree, sha, landed = superseded_fixture(gc_repo, "drop6")
    gc_in_process(monkeypatch, gc_repo.root)
    rc, _lines = lease.run_gc(
        gc_repo.root, only="drop6", superseded=[(sha, landed)], drop=[sha],
        reason="replaced by another design entirely",
    )  # fmt: skip
    assert rc == 1
    assert "--superseded-by/--drop records a waiver" in capsys.readouterr().err


def test_control_gc_one_waiver_without_write_names_only_its_flag(gc_repo, monkeypatch, capsys):
    _tree, sha, _landed = superseded_fixture(gc_repo, "drop7")
    gc_in_process(monkeypatch, gc_repo.root)
    rc, _lines = lease.run_gc(
        gc_repo.root, only="drop7", drop=[sha], reason="replaced by another design entirely"
    )
    assert rc == 1
    err = capsys.readouterr().err
    assert "--drop records a waiver" in err
    assert "--superseded-by/" not in err


def test_gc_superseded_by_refuses_a_landed_commit_sharing_only_some_paths(gc_repo):
    """747e14b4.3: a landed commit that changes one of the lease commit's paths (a lockfile, a changelog) and misses another is no duplicate of it."""
    tree = make_tree(gc_repo, "sup10")
    for name in ("dup.txt", "feature.txt"):
        spike.write(tree / name, "tree variant\n")
    spike.must(tree, "add", "--", "dup.txt", "feature.txt")
    done = spike.git(tree, "commit", "--no-gpg-sign", "-m", "feat: two paths\n\n%s" % TRAILERS)
    assert done.returncode == 0, done.stderr
    sha = spike.must(tree, "rev-parse", "HEAD")
    assert run_pin_verb(tree).returncode == 0
    shared_only = committed(gc_repo.root, "dup.txt")
    refused = run_gc(
        gc_repo.root, "--write", "--id", "sup10", "--superseded-by", "%s=%s" % (sha, shared_only),
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert refused.returncode == 1
    assert "does not change feature.txt" in refused.stderr
    assert tree.exists()
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    assert not ledger.exists() or sha not in ledger.read_text()
    # The control: a landed commit changing every path, its content a different variant, is admitted.
    for name in ("dup.txt", "feature.txt"):
        spike.write(gc_repo.root / name, "landed variant\n")
    spike.must(gc_repo.root, "add", "--", "dup.txt", "feature.txt")
    both = spike.git(
        gc_repo.root, "commit", "--no-gpg-sign", "-m", "feat: both paths\n\n%s" % TRAILERS
    )
    assert both.returncode == 0, both.stderr
    covering = spike.must(gc_repo.root, "rev-parse", "HEAD")
    admitted = run_gc(
        gc_repo.root, "--write", "--id", "sup10", "--superseded-by", "%s=%s" % (sha, covering),
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert admitted.returncode == 0, admitted.stdout + admitted.stderr
    assert not tree.exists()


def test_gc_superseded_by_refusing_an_extra_path_names_the_drop_exit_that_retires_the_lease(
    gc_repo,
):
    """#935242e0: lease d778be9d-1257's commit was replaced by a landed commit of another design that lacks one of its files, and the refusal named no exit, so the lease looked unretirable. The refusal now names `--drop <sha>`, and that exact command retires the tree."""
    tree = make_tree(gc_repo, "sup11")
    for name in ("fix.txt", "obsolete_test.txt"):
        spike.write(tree / name, "lease design\n")
    spike.must(tree, "add", "--", "fix.txt", "obsolete_test.txt")
    done = spike.git(tree, "commit", "--no-gpg-sign", "-m", "fix: lease design\n\n%s" % TRAILERS)
    assert done.returncode == 0, done.stderr
    sha = spike.must(tree, "rev-parse", "HEAD")
    assert run_pin_verb(tree).returncode == 0
    other_design = committed(gc_repo.root, "fix.txt")
    refused = run_gc(
        gc_repo.root, "--write", "--id", "sup11", "--superseded-by", "%s=%s" % (sha, other_design),
        "--reason", "the same finding landed with another design",
    )  # fmt: skip
    assert refused.returncode == 1
    assert "does not change obsolete_test.txt" in refused.stderr
    assert "--drop %s" % sha[: lease.SHA_SHOWN] in refused.stderr
    assert tree.exists()
    retired = run_gc(
        gc_repo.root, "--write", "--id", "sup11", "--drop", sha[: lease.SHA_SHOWN],
        "--reason", "the same finding landed with another design",
    )  # fmt: skip
    assert retired.returncode == 0, retired.stdout + retired.stderr
    assert not tree.exists()


def test_gc_superseded_by_retracts_the_waiver_of_a_tree_another_rule_keeps(gc_repo):
    tree, sha, landed = superseded_fixture(gc_repo, "sup6")
    spike.write(tree / "scratch.txt", "uncommitted\n")
    done = run_gc(
        gc_repo.root, "--write", "--id", "sup6", "--superseded-by", "%s=%s" % (sha, landed),
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert done.returncode == 1, done.stdout
    assert tree.exists()
    assert row_of(done.stdout, "sup6").split()[:1] == ["KEEP"]
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    assert sha not in ledger.read_text()


def test_gc_superseded_by_keeps_the_waiver_of_a_tree_only_a_live_item_keeps(gc_repo):
    """Worklist #28379990: a tree kept by rule 2 alone (a live item names the lease) keeps the waiver, so that item's tick, which waits on the record, can pass; retracting it left the tick and gc each waiting on the other."""
    tree, sha, landed = superseded_fixture(gc_repo, "sup8")
    plant_leased_item(gc_repo.root, "gc fixture holds the tree named sup8")
    done = run_gc(
        gc_repo.root, "--write", "--id", "sup8", "--superseded-by", "%s=%s" % (sha, landed),
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert tree.exists()
    kept_by(done.stdout, "sup8", "rule 2")
    # The landed-twin naming lifts the unlanded commit off rule 4 (review 48f4fe84.1): rule 2 is the only keeping rule left.
    assert "rule 4" not in row_of(done.stdout, "sup8"), done.stdout
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    assert sha in ledger.read_text()


def test_gc_superseded_by_retracts_the_waiver_when_the_removal_leaves_survivors_or_raises(
    gc_repo, monkeypatch
):
    tree, sha, landed = superseded_fixture(gc_repo, "sup7")
    gc_in_process(monkeypatch, gc_repo.root)
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    pairs = [(sha, landed)]
    reason = "same test fix landed as the named commit"
    monkeypatch.setattr(lease, "_remove_row", lambda _world, _row: ["left-behind"])
    code, _lines = lease.run_gc(
        gc_repo.root, write=True, only="sup7", superseded=pairs, reason=reason
    )
    assert code == 1
    assert sha not in ledger.read_text()

    def explode(_world, _row):
        raise RuntimeError("boom")

    monkeypatch.setattr(lease, "_remove_row", explode)
    with pytest.raises(RuntimeError, match="boom"):
        lease.run_gc(gc_repo.root, write=True, only="sup7", superseded=pairs, reason=reason)
    assert sha not in ledger.read_text()
    assert tree.exists()


def test_control_gc_superseded_by_keeps_the_waiver_when_the_tree_is_removed(gc_repo, monkeypatch):
    tree, sha, landed = superseded_fixture(gc_repo, "sup8")
    gc_in_process(monkeypatch, gc_repo.root)
    code, _lines = lease.run_gc(
        gc_repo.root,
        write=True,
        only="sup8",
        superseded=[(sha, landed)],
        reason="same test fix landed as the named commit",
    )
    assert code == 0
    assert not tree.exists()
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    assert sha in ledger.read_text()


def test_gc_superseded_by_without_write_records_no_waiver(gc_repo, monkeypatch):
    _tree, sha, landed = superseded_fixture(gc_repo, "sup9")
    gc_in_process(monkeypatch, gc_repo.root)
    code, lines = lease.run_gc(
        gc_repo.root,
        write=False,
        only="sup9",
        superseded=[(sha, landed)],
        reason="same test fix landed as the named commit",
    )
    assert code == 1
    assert lines == []
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    assert not ledger.exists()


def test_ledger_retract_reports_a_ledger_it_cannot_read(tmp_path, capsys):
    (tmp_path / ".git" / lease.RECORD_DIR).mkdir(parents=True)
    lease._ledger_retract(tmp_path, [{"sha": "a"}])
    assert "could not retract" in capsys.readouterr().err


def test_ledger_retract_reports_a_ledger_it_cannot_rewrite(tmp_path, capsys, monkeypatch):
    """747e14b4.2: the ledger exists and reads, and the rewrite itself fails."""
    row = {"sha": "a"}
    lease._ledger_write(tmp_path, [row])
    ledger = lease._ledger_file(tmp_path)
    real_read = pathlib.Path.read_text

    def refuse_write(_self, *_a, **_k):
        raise OSError("read-only ledger")

    monkeypatch.setattr(pathlib.Path, "write_text", refuse_write)
    lease._ledger_retract(tmp_path, [row])
    err = capsys.readouterr().err
    assert "could not retract" in err
    assert "read-only ledger" in err
    assert '"sha": "a"' in real_read(ledger)


def test_control_ledger_retract_drops_its_rows_and_keeps_the_others(tmp_path):
    mine, other = {"sha": "a"}, {"sha": "b"}
    lease._ledger_write(tmp_path, [other, mine])
    lease._ledger_retract(tmp_path, [mine])
    assert lease._ledger_file(tmp_path).read_text() == json.dumps(other) + "\n"


def test_ledger_write_starts_on_a_fresh_line_after_a_torn_fragment(tmp_path):
    """97b56dda.1: a torn fragment a failed retract left has no newline; the next row must not glue onto it, so both still retract."""
    torn_row, row = {"sha": "torn"}, {"sha": "next"}
    ledger = lease._ledger_file(tmp_path)
    ledger.parent.mkdir(parents=True)
    whole = json.dumps(torn_row, sort_keys=True)
    ledger.write_text(whole[: len(whole) // 2], encoding="utf-8")
    lease._ledger_write(tmp_path, [row])
    lines = ledger.read_text(encoding="utf-8").splitlines()
    assert lines[-1] == json.dumps(row, sort_keys=True)
    lease._ledger_retract(tmp_path, [torn_row, row])
    assert ledger.read_text(encoding="utf-8") == ""


def test_ledger_write_of_no_rows_writes_nothing_after_a_torn_fragment(tmp_path):
    """d733cf18.1: an empty row list must not turn a torn fragment's missing newline into a bare line."""
    ledger = lease._ledger_file(tmp_path)
    ledger.parent.mkdir(parents=True)
    ledger.write_text('{"sha": "tor', encoding="utf-8")
    lease._ledger_write(tmp_path, [])
    assert ledger.read_text(encoding="utf-8") == '{"sha": "tor'


def test_control_ledger_write_adds_no_blank_line_after_a_whole_row(tmp_path):
    first, second = {"sha": "a"}, {"sha": "b"}
    lease._ledger_write(tmp_path, [first])
    lease._ledger_write(tmp_path, [second])
    assert lease._ledger_file(tmp_path).read_text(encoding="utf-8") == "".join(
        json.dumps(r, sort_keys=True) + "\n" for r in (first, second)
    )


def test_gc_superseded_by_retracts_a_ledger_write_that_fails_partway(gc_repo, monkeypatch):
    """747e14b4.1: the waiver write tears after part of a row, and that torn row is retracted, not left active."""
    tree, sha, landed = superseded_fixture(gc_repo, "sup11")
    gc_in_process(monkeypatch, gc_repo.root)
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"

    def torn(_root, rows):
        whole = json.dumps(rows[0], sort_keys=True)
        ledger.parent.mkdir(parents=True, exist_ok=True)
        with ledger.open("a", encoding="utf-8") as handle:
            handle.write(whole[: len(whole) // 2])
        raise OSError("disk full")

    monkeypatch.setattr(lease, "_ledger_write", torn)
    with pytest.raises(OSError, match="disk full"):
        lease.run_gc(
            gc_repo.root,
            write=True,
            only="sup11",
            superseded=[(sha, landed)],
            reason="same test fix landed as the named commit",
        )
    assert ledger.read_text() == ""
    assert tree.exists()


def test_gc_superseded_by_accepts_twelve_character_prefixes_of_both_shas(gc_repo):
    """The ids `leases` prints are 12 characters, so a pair typed from that listing names the commit."""
    tree, sha, landed = superseded_fixture(gc_repo, "pre1")
    done = run_gc(
        gc_repo.root, "--write", "--id", "pre1", "--superseded-by", "%s=%s" % (sha[:12], landed[:12]),
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert done.returncode == 0, done.stdout + done.stderr
    assert not tree.exists()


def test_gc_superseded_by_does_not_call_a_refused_pair_unnamed(gc_repo):
    """A pair refused for its paths already has a problem line; a second line saying the same commit is not named hid the real reason."""
    tree, sha, _landed = superseded_fixture(gc_repo, "pre2")
    unrelated = committed(gc_repo.root, "unrelated2.txt")
    done = run_gc(
        gc_repo.root, "--write", "--id", "pre2", "--superseded-by", "%s=%s" % (sha[:12], unrelated),
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert done.returncode == 1
    assert "does not change dup.txt" in done.stderr
    assert "is not named" not in done.stderr
    assert tree.exists()


def test_gc_pick_unlanded_refuses_an_ambiguous_prefix_by_name_and_an_unknown_one():
    flat = [(".", "ab12" + "0" * 36), (".", "ab34" + "0" * 36), (".", "cd56" + "0" * 36)]
    hit, why = lease._pick_unlanded(flat, "AB12", "L")
    assert hit == flat[0], why
    assert lease._pick_unlanded(flat, "cd", "L")[0] == flat[2]
    hit, why = lease._pick_unlanded(flat, "ab", "L")
    assert hit is None
    assert "ambiguous" in why
    assert "ab12" in why
    assert "ab34" in why
    hit, why = lease._pick_unlanded(flat, "ff", "L")
    assert hit is None
    assert "names no unlanded commit" in why


def test_gc_drop_removes_the_tree_and_records_the_sha_subject_reason_and_time(gc_repo):
    """A commit replaced by a different design has no landed twin, so --superseded-by refuses it and --drop gives it up on the record."""
    tree, sha, _landed = superseded_fixture(gc_repo, "drop1")
    unrelated = committed(gc_repo.root, "other-design.txt")
    refused = run_gc(
        gc_repo.root, "--write", "--id", "drop1", "--superseded-by", "%s=%s" % (sha[:12], unrelated),
        "--reason", "replaced by another design entirely",
    )  # fmt: skip
    assert refused.returncode == 1
    assert tree.exists()
    reason = "replaced by another design that already landed"
    done = run_gc(
        gc_repo.root, "--write", "--id", "drop1", "--drop", sha[:12], "--reason", reason,
    )  # fmt: skip
    assert done.returncode == 0, done.stdout + done.stderr
    assert not tree.exists()
    assert "DROP" in done.stdout
    assert reason in done.stdout
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    rows = [json.loads(ln) for ln in ledger.read_text().splitlines() if ln]
    assert len(rows) == 1
    assert rows[0]["sha"] == sha
    assert rows[0]["subject"] == "feat: dup variant"
    assert rows[0]["reason"] == reason
    assert rows[0]["dropped"] is True
    assert rows[0]["at"].endswith("Z")


def test_control_gc_drop_refuses_a_missing_reason_a_sweep_and_an_unnamed_commit(gc_repo):
    tree, sha, _landed = superseded_fixture(gc_repo, "drop2")
    plain = run_gc(gc_repo.root, "--write", "--id", "drop2")
    assert plain.returncode == 1
    assert tree.exists()
    short = run_gc(gc_repo.root, "--write", "--id", "drop2", "--drop", sha, "--reason", "no")
    assert short.returncode == 1
    assert "at least 20 characters" in short.stderr
    bare = run_gc(gc_repo.root, "--write", "--id", "drop2", "--drop", sha)
    assert bare.returncode == 1
    assert "at least 20 characters" in bare.stderr
    reason = "replaced by another design entirely"
    sweep = run_gc(gc_repo.root, "--write", "--drop", sha, "--reason", reason)
    assert sweep.returncode == 1
    assert "needs --write and --id" in sweep.stderr
    listing = run_gc(gc_repo.root, "--id", "drop2", "--drop", sha, "--reason", reason)
    assert listing.returncode == 1
    assert "needs --write" in listing.stderr
    gc_commit(tree, "second-drop.txt")
    partial = run_gc(gc_repo.root, "--write", "--id", "drop2", "--drop", sha, "--reason", reason)
    assert partial.returncode == 1
    assert "is not named" in partial.stderr
    assert tree.exists()
    ledger = gc_repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    assert not ledger.exists() or sha not in ledger.read_text()


def test_gc_drop_names_every_unlanded_commit_when_mixed_with_superseded_by(gc_repo):
    tree, sha, landed = superseded_fixture(gc_repo, "drop3")
    extra = gc_commit(tree, "second-mix.txt")
    done = run_gc(
        gc_repo.root, "--write", "--id", "drop3", "--superseded-by", "%s=%s" % (sha, landed),
        "--drop", extra, "--reason", "first landed as named, second replaced by a new design",
    )  # fmt: skip
    assert done.returncode == 0, done.stdout + done.stderr
    assert not tree.exists()
    assert "DROP" in done.stdout
    assert "WAIVE" in done.stdout


def test_gc_discard_dirty_names_the_rules_that_still_keep_the_tree(repo):
    """--discard-dirty waives rule 3's uncommitted paths only; a tree kept by another rule says which, so a kept tree is never a bare '1 kept'."""
    made = run_lease(repo.root, "--name", "dirty-note", "--owner", "cli")
    assert made.returncode == 0, made.stderr
    tree = pathlib.Path(made.stdout.strip())
    committed(tree, "unlanded-note.txt")
    spike.write(tree / "scratch.txt", "work\n")
    done = run_gc(
        repo.root, "--write", "--id", "dirty-note", "--discard-dirty",
        "already landed elsewhere, checked",
    )  # fmt: skip
    assert done.returncode == 1
    note = [ln for ln in done.stdout.splitlines() if ln.strip().startswith("NOTE")]
    assert len(note) == 1, done.stdout
    assert "waives only rule 3" in note[0]
    assert "kept by rule 4" in note[0]


# --- seedPublicKeys copies public keys only (review findings c29e799f.1 and c29e799f.2) ---

SEED_KEYS = "private/account/.cache/public-keys.env"
KEYS_SOURCE = (
    "# rediacc public-key cache v2: production store entries only\n"
    "# note: BWS_NOTE_SECRET=commented\n"
    "ACCOUNT_ED25519_PUBLIC_KEY=pubA\n"
    "ACCOUNT_X25519_PUBLIC_KEY=pubB\n"
    "ACCOUNT_ED25519_PRIVATE_KEY=secret\n"
    "BWS_ACCESS_TOKEN=token\n"
)


def _seed_public_keys(live: pathlib.Path, lease: pathlib.Path) -> str:
    code = (
        "import { seedPublicKeys } from './scripts/ci-runner/lease-seed.ts';"
        "process.stdout.write(seedPublicKeys(process.argv[1], process.argv[2]));"
    )
    root = pathlib.Path(__file__).resolve().parents[3]
    done = subprocess.run(
        ["npx", "tsx", "-e", code, str(lease), str(live)],
        cwd=root,
        capture_output=True,
        text=True,
        check=False,
        timeout=120,
    )
    assert done.returncode == 0, done.stderr
    return done.stdout


def test_seed_public_keys_copies_the_public_lines_and_drops_the_rest(tmp_path):
    live, lease = tmp_path / "live", tmp_path / "lease"
    (live / pathlib.Path(SEED_KEYS).parent).mkdir(parents=True)
    (live / SEED_KEYS).write_text(KEYS_SOURCE, encoding="utf-8")
    (lease / "private" / "account").mkdir(parents=True)
    assert "copied from the main checkout" in _seed_public_keys(live, lease)
    copied = (lease / SEED_KEYS).read_text(encoding="utf-8")
    assert "ACCOUNT_ED25519_PUBLIC_KEY=pubA" in copied
    assert "ACCOUNT_X25519_PUBLIC_KEY=pubB" in copied
    assert "secret" not in copied
    assert "BWS_ACCESS_TOKEN" not in copied
    assert copied.startswith("# rediacc public-key cache v2")
    assert "commented" not in copied, "a free comment line may carry a secret and does not travel"


def test_seed_public_keys_controls(tmp_path):
    """CONTROLS: no source file, and no private/account in the lease, each say so and copy nothing."""
    live, lease = tmp_path / "live", tmp_path / "lease"
    lease.mkdir()
    assert "none in the main checkout" in _seed_public_keys(live, lease)
    (live / pathlib.Path(SEED_KEYS).parent).mkdir(parents=True)
    (live / SEED_KEYS).write_text(KEYS_SOURCE, encoding="utf-8")
    assert "no private/account in this tree" in _seed_public_keys(live, lease)
    assert not (lease / SEED_KEYS).exists()


# --------------------------------------------------------------------------- hold ---------------------------------------------------------------------------
#
# A lease the lead parks on purpose (`hold`): gc keeps it, `leases` shows it, and the Stop hook's side lives in test-wl_worktrees.py. A hold is only as long as its worklist item is open.


def worklist_verb(root, *args, session=GC_SESSION):
    done = subprocess.run(
        [sys.executable, str(WORKLIST), *args],
        env={**gc_env(root), "WORKLIST_SESSION_ID": session},
        cwd=str(root),
        capture_output=True,
        text=True,
        check=False,
    )
    assert done.returncode == 0, done.stdout + done.stderr
    return done.stdout


def open_item(root, text="preview signer waits on its dependencies"):
    added = worklist_verb(root, "--add", GC_SESSION[:8], text)
    return added.split("#", 1)[1].split()[0].strip(":,.)")


def hold_file(repo, name):
    return repo.root / ".git" / lease.RECORD_DIR / ("%s.hold" % name)


@pytest.fixture
def unlanded_tree(gc_repo):
    """A lease the session `GC_SESSION` owns, with one unlanded commit."""
    made = run_lease(gc_repo.root, "--name", "parked", "--owner", GC_SESSION[:8])
    assert made.returncode == 0, made.stderr
    age_record(gc_repo.root, "parked")
    gc_commit(pathlib.Path(made.stdout.strip()), "work.txt")
    return gc_repo


def hold_as(repo, item, reason="r", session=GC_SESSION, lease_id="parked"):
    return run_verb(
        repo.root, "hold", lease_id, "--item", item, "--reason", reason, session=session
    )


def test_hold_writes_a_record_and_gc_keeps_the_tree_naming_item_and_reason(unlanded_tree):
    repo = unlanded_tree
    item = open_item(repo.root)
    before = run_gc(repo.root)
    assert "held for" not in row_of(before.stdout, "parked"), (
        "control: an unheld tree names no hold"
    )
    done = hold_as(repo, item, "waits on N2")
    assert done.returncode == 0, done.stderr
    record = json.loads(hold_file(repo, "parked").read_text(encoding="utf-8"))
    assert record["item"] == item
    assert record["reason"] == "waits on N2"
    assert record["session"] == GC_SESSION[:8]
    row = row_of(run_gc(repo.root).stdout, "parked")
    assert row.split()[0] == "KEEP", row
    assert "held for #%s: waits on N2" % record["item"] in row, row
    written = run_gc(repo.root, "--write", "--id", "parked")
    assert written.returncode == 1, written.stdout
    assert (repo.root / spike.HOLDER / "parked").is_dir()
    shown = run_verb(repo.root, "leases").stdout
    assert "held for #%s: waits on N2" % record["item"] in shown, shown


def test_hold_resolves_a_unique_prefix_to_the_full_id(unlanded_tree):
    repo = unlanded_tree
    item = open_item(repo.root)
    done = hold_as(repo, item[:5])
    assert done.returncode == 0, done.stderr
    record = json.loads(hold_file(repo, "parked").read_text(encoding="utf-8"))
    assert record["item"] == item, "the record carries the full id, never the prefix"


def test_hold_refuses_an_ambiguous_prefix():
    watch = lease._hook_module("wl_worktrees")
    items = [
        {"id": "ab01", "state": " ", "owner": "x"},
        {"id": "ab02", "state": " ", "owner": "x"},
        {"id": "ab03", "state": "x", "owner": "x"},
    ]
    found, why = watch.resolve_open_item(items, "ab")
    assert found is None
    assert "ambiguous" in why, why
    assert "#ab01" in why, why
    assert "#ab02" in why, why
    assert "ab03" not in why, "a ticked item is no candidate"
    found, why = watch.resolve_open_item(items, "ab01")
    assert found is items[0], "control: a full id resolves"
    assert why == ""
    found, why = watch.resolve_open_item(items, "ab0")
    assert found is None
    assert "ambiguous" in why
    found, why = watch.resolve_open_item([items[0]], "ab")
    assert found is items[0], "control: a unique prefix resolves"
    assert why == ""


def test_hold_refuses_a_session_that_does_not_own_the_lease(unlanded_tree):
    repo = unlanded_tree
    item = open_item(repo.root)
    done = hold_as(repo, item, session="babe0000cafe")
    assert done.returncode == 1, done.stdout
    assert "not the lease owner" in done.stderr, done.stderr
    assert not hold_file(repo, "parked").exists()
    assert hold_as(repo, item).returncode == 0, "control: the owner holds it"


def test_hold_refuses_an_item_of_another_session(unlanded_tree):
    repo = unlanded_tree
    done = worklist_verb(
        repo.root,
        "--add",
        "babe0000",
        "peer work waits on its dependencies",
        session="babe0000cafe",
    )
    peer_item = done.split("#", 1)[1].split()[0].strip(":,.)")
    refused = hold_as(repo, peer_item)
    assert refused.returncode == 1, refused.stdout
    assert "babe0000" in refused.stderr, refused.stderr
    assert "not the lease owner" in refused.stderr, refused.stderr
    assert not hold_file(repo, "parked").exists()


def test_gc_and_leases_do_not_honour_a_hand_written_foreign_hold(unlanded_tree):
    repo = unlanded_tree
    item = open_item(repo.root)
    store = repo.root / ".git" / lease.RECORD_DIR
    foreign = {"item": item, "reason": "parked by a peer", "session": "babe0000"}
    hold_file(repo, "parked").write_text(json.dumps(foreign), encoding="utf-8")
    assert store.is_dir()
    shown = run_verb(repo.root, "leases").stdout
    assert "not honoured" in shown, shown
    assert "(item closed" not in shown, shown
    ours = {**foreign, "session": GC_SESSION[:8]}
    hold_file(repo, "parked").write_text(json.dumps(ours), encoding="utf-8")
    shown = run_verb(repo.root, "leases").stdout
    assert "not honoured" not in shown, "control: the owner's own hold is honoured: " + shown
    assert "held for #%s" % item in shown, shown


def test_unreadable_hold_is_kept_by_gc_and_not_reported_as_closed(unlanded_tree):
    repo = unlanded_tree
    hold_file(repo, "parked").write_text("{", encoding="utf-8")
    shown = run_verb(repo.root, "leases").stdout
    assert "(item closed" not in shown, shown
    assert "unreadable" in shown, shown
    row = row_of(run_gc(repo.root).stdout, "parked")
    assert row.split()[0] == "KEEP", row
    assert "could not be read" in row, row


def test_a_worklist_that_cannot_be_read_keeps_the_held_tree_and_says_so():
    held = {"item": "ab01", "reason": "why", "session": "feedface"}
    world = types.SimpleNamespace(
        holds={"t": held}, items=None, records={"t": {"owner": "feedface"}}
    )
    problem = lease._hold_problem(world, "t")
    assert "the worklist could not be read" in problem, problem
    row = lease._hold_row(world, "t")
    assert row["open"] is True, row
    assert "unreadable" not in row["reason"], row
    assert "(item closed" not in lease._lease_line(
        {
            "id": "t",
            "owner": "feedface",
            "base": {},
            "dirty": 0,
            "unlanded": {},
            "exists": True,
            "hold": row,
        }
    )
    closed = types.SimpleNamespace(
        holds={"t": held},
        items=[{"id": "ab01", "state": "x", "owner": "feedface"}],
        records={"t": {"owner": "feedface"}},
    )
    assert lease._hold_problem(closed, "t") == "", "control: a closed item holds nothing"
    assert lease._hold_row(closed, "t")["open"] is False


def test_hold_ends_with_its_item_and_unhold_removes_it(unlanded_tree):
    repo = unlanded_tree
    item = open_item(repo.root)
    assert hold_as(repo, item).returncode == 0
    worklist_verb(repo.root, "--tick", GC_SESSION[:8], item, "exit 0 nocommit:no-tracked-change")
    row = row_of(run_gc(repo.root).stdout, "parked")
    assert "held for" not in row, "a ticked item no longer holds the tree: %s" % row
    assert "(item closed" in run_verb(repo.root, "leases").stdout
    again = hold_as(repo, item)
    assert again.returncode == 1
    assert "not an open worklist item" in again.stderr
    released = run_verb(repo.root, "unhold", "parked")
    assert released.returncode == 0, released.stderr
    assert not hold_file(repo, "parked").exists()
    assert run_verb(repo.root, "unhold", "parked").returncode == 1


@pytest.mark.parametrize(
    ("lease_id", "item", "reason", "message"),
    [
        ("nosuch", "open", "why", "no lease named nosuch"),
        ("parked", "open", "   ", "non-empty --reason"),
        ("parked", "deadbeef", "why", "not an open worklist item"),
    ],
)
def test_hold_refuses_unknown_lease_empty_reason_and_closed_item(
    unlanded_tree, lease_id, item, reason, message
):
    repo = unlanded_tree
    real = open_item(repo.root)
    given = real if item == "open" else item
    done = hold_as(repo, given, reason, lease_id=lease_id)
    assert done.returncode == 1, done.stdout
    assert message in done.stderr, done.stderr
    assert not hold_file(repo, lease_id).exists()


# --------------------------------------------------------------------------- disk floor (#24f87180) ---------------------------------------------------------------------------


def fake_free(monkeypatch, free_bytes):
    frsize = 4096
    monkeypatch.setattr(
        lease.os,
        "statvfs",
        lambda _path: types.SimpleNamespace(f_bavail=-(-free_bytes // frsize), f_frsize=frsize),
    )


def test_lease_refuses_below_the_disk_floor_and_leaves_nothing(repo, monkeypatch):
    fake_free(monkeypatch, lease.FREE_FLOOR_BYTES + 2 * lease.LEASE_ESTIMATE_BYTES - 1_000_000)
    with pytest.raises(lease.LeaseRefusedError) as raised:
        lease.make_lease(repo.root, name="low")
    message = str(raised.value)
    assert "GB free" in message
    assert "a lease costs about %.1f GB" % (lease.LEASE_ESTIMATE_BYTES / lease.GB) in message
    assert "./run.sh worktree gc --write" in message
    assert not (repo.root / spike.HOLDER / "low").exists()
    assert not (repo.root / ".git" / lease.RECORD_DIR / "low.json").exists()


def test_refusal_prints_each_reclaimable_source_with_its_command(repo, monkeypatch):
    fake_free(monkeypatch, 1_000_000)
    sizes = {"release": 24 * lease.GB}

    def du(path):
        return sizes.get(pathlib.Path(path).name)

    lines = lease.reclaim_sources(repo.root, du=du, docker=lambda: "62 GB (61 GB reclaimable)")
    text = "\n".join(lines)
    assert "24.0 GB: release:local clones" in text
    assert "python3 -m rediacc_ci.release.cache_prune" in text
    assert "go clean -cache" in text
    assert "docker image prune -a --filter until=168h" in text
    assert "62 GB (61 GB reclaimable)" in text
    assert "size not measured: lease trees" in text
    with pytest.raises(lease.LeaseRefusedError) as raised:
        lease._check_disk(repo.root, sources=lambda _root: lines)
    assert "python3 -m rediacc_ci.release.cache_prune" in str(raised.value)
    assert "./run.sh worktree gc --write" in str(raised.value)


def test_lease_is_made_at_the_disk_floor(repo, monkeypatch):
    """Control: the floor plus two leases, rounded up to a whole 4096-byte block as fake_free does, is enough, so the refusal reads the free space."""
    fake_free(monkeypatch, lease.FREE_FLOOR_BYTES + 2 * lease.LEASE_ESTIMATE_BYTES)
    path = lease.make_lease(repo.root, name="ok")
    assert pathlib.Path(path).is_dir()


def test_lease_refuses_one_block_below_the_floor(repo, monkeypatch):
    """The edge of the control above: one 4096-byte block less than the needed free space is refused, the stated floor in decimal GB."""
    fake_free(monkeypatch, lease.FREE_FLOOR_BYTES + 2 * lease.LEASE_ESTIMATE_BYTES - 4096)
    with pytest.raises(lease.LeaseRefusedError, match=r"the 10\.0 GB floor"):
        lease.make_lease(repo.root, name="edge")


def test_the_disk_floor_admits_exactly_the_needed_bytes_and_refuses_one_less(repo, monkeypatch):
    """13bfe1f8.1: fake_free rounds up to 4096-byte blocks, so only an exact byte count tells `<` from `<=` at the gate."""
    needed = lease.FREE_FLOOR_BYTES + 2 * lease.LEASE_ESTIMATE_BYTES
    monkeypatch.setattr(lease, "_free_bytes", lambda _root: needed)
    lease._check_disk(repo.root)
    monkeypatch.setattr(lease, "_free_bytes", lambda _root: needed - 1)
    with pytest.raises(lease.LeaseRefusedError):
        lease._check_disk(repo.root, sources=lambda _root: [])


@pytest.mark.parametrize("flag", ["--run", "--ticks", "-x"])
def test_land_me_refuses_a_following_flag_as_the_prefix(flag, capsys):
    """6f2bf605.5: `land <id> --me --run` took `--run` as the session prefix."""
    assert lease.cmd_land(["abc", "--me", flag]) == 1
    assert "--me takes a session id prefix" in capsys.readouterr().err


def test_failed_seed_removes_the_partial_tree(repo, monkeypatch):
    """The 2026-11-23 ENOSPC runs: a seed that dies after the trees exist leaves no tree, record or id directory."""
    fake_free(monkeypatch, 10**12)

    def broken(path, _root, _tip):
        (pathlib.Path(path) / "partial.txt").write_text("half a copy\n", encoding="utf-8")
        message = "lease-seed.ts exited 1"
        raise lease.LeaseRefusedError(message)

    monkeypatch.setattr(lease, "_run_seed", broken)
    with pytest.raises(lease.LeaseRefusedError, match="lease bad not made"):
        lease.make_lease(repo.root, name="bad")
    assert not (repo.root / spike.HOLDER / "bad").exists()
    assert not (repo.root / ".git" / lease.RECORD_DIR / "bad.json").exists()


def _satellites(repo, tree, name):
    """Plant the temp a lease owns outside its tree and return the three paths: its recorded tmpdir, its typecheck cache dir and its gen-docs pre-commit scratch."""
    record = json.loads(
        (repo.root / ".git" / lease.RECORD_DIR / ("%s.json" % name)).read_text(encoding="utf-8")
    )
    tmpdir = pathlib.Path(record["tmpdir"])
    assert tmpdir.is_dir(), "fixture control: the lease made no tmpdir"
    munged = str(tree).lstrip("/").replace("/", "-")
    cache = pathlib.Path(os.environ["HOME"]) / ".cache" / "rediacc-typecheck" / munged
    git_dir = spike.must(tree, "rev-parse", "--absolute-git-dir")
    key = hashlib.sha1(git_dir.encode("utf-8")).hexdigest()[:12]
    scratch = pathlib.Path(gc_env(repo.root)["TMPDIR"]) / ("gen-docs-precommit-%s" % key)
    for planted in (cache, scratch):
        planted.mkdir(parents=True)
        (planted / "leftover").write_text("x\n", encoding="utf-8")
    (tmpdir / "leftover").write_text("x\n", encoding="utf-8")
    return tmpdir, cache, scratch


def test_gc_satellite_dirs_go_with_the_tree(repo):
    plant_session(repo.root)
    tree = make_tree(repo, "sat")
    planted = _satellites(repo, tree, "sat")
    done = run_gc(repo.root, "--write", "--id", "sat")
    assert done.returncode == 0, done.stderr
    assert not tree.exists()
    assert [p.exists() for p in planted] == [False, False, False]


def test_gc_removes_the_gen_docs_scratch_under_slash_tmp(repo):
    """Review 6d1a26a3.4: the second base, /tmp itself, is removed too when TMPDIR names another directory."""
    plant_session(repo.root)
    tree = make_tree(repo, "slashtmp")
    git_dir = spike.must(tree, "rev-parse", "--absolute-git-dir")
    key = hashlib.sha1(git_dir.encode("utf-8")).hexdigest()[:12]
    scratch = pathlib.Path("/tmp") / ("gen-docs-precommit-%s" % key)
    assert gc_env(repo.root)["TMPDIR"] != "/tmp", (
        "fixture control: TMPDIR is /tmp, so the first base covers it"
    )
    scratch.mkdir()
    try:
        (scratch / "leftover").write_text("x\n", encoding="utf-8")
        done = run_gc(repo.root, "--write", "--id", "slashtmp")
        assert done.returncode == 0, done.stderr
        assert not scratch.exists()
    finally:
        shutil.rmtree(scratch, ignore_errors=True)


def test_gc_satellite_dirs_of_a_kept_tree_stay(repo):
    plant_session(repo.root)
    tree = make_tree(repo, "keep")
    planted = _satellites(repo, tree, "keep")
    spike.write(tree / "dirty.txt", "edited\n")
    done = run_gc(repo.root, "--write", "--id", "keep")
    assert row_of(done.stdout, "keep").split()[0] == "KEEP", done.stdout
    assert tree.exists()
    assert [p.exists() for p in planted] == [True, True, True]


def test_lease_tmpdir_is_made_private_and_recorded(repo):
    tree = make_tree(repo, "agent-0123456789abcdef", fresh=True)
    record = json.loads(
        (repo.root / ".git" / lease.RECORD_DIR / "agent-0123456789abcdef.json").read_text(
            encoding="utf-8"
        )
    )
    tmpdir = pathlib.Path(record["tmpdir"])
    assert tmpdir == pathlib.Path(os.environ["REDIACC_LEASE_TMP_BASE"]) / "01234567"
    assert tmpdir.is_dir()
    assert tmpdir.stat().st_mode & 0o777 == 0o700
    assert tree.is_dir()


def _fail_after_tmpdir(monkeypatch):
    """Fail the lease at `_write_record`, the step after `_make_tmpdir`, so the rollback has a tmpdir to judge (review 6d1a26a3.3: a failure at `_verify` ran before any tmpdir existed)."""
    fake_free(monkeypatch, 10**12)
    monkeypatch.setattr(lease, "_run_seed", lambda *_args: None)
    monkeypatch.setattr(lease, "_verify", lambda *_args: None)

    def broken(*_args):
        message = "record unwritable"
        raise OSError(message)

    monkeypatch.setattr(lease, "_write_record", broken)


def test_lease_tmpdir_is_removed_when_the_lease_fails(repo, monkeypatch):
    made = []
    real = lease._make_tmpdir

    def recording(lease_id):
        made.append(real(lease_id))
        return made[-1]

    monkeypatch.setattr(lease, "_make_tmpdir", recording)
    _fail_after_tmpdir(monkeypatch)
    with pytest.raises(lease.LeaseRefusedError, match="record unwritable"):
        lease.make_lease(repo.root, name="failing")
    assert made == [(str(lease.lease_tmpdir("failing")), True)], (
        "fixture control: no tmpdir was made"
    )
    assert not lease.lease_tmpdir("failing").exists()


def test_lease_tmpdir_found_there_survives_the_failed_lease(repo, monkeypatch):
    """Control for the test above: a tmpdir this lease did not create (a sibling id with the same first 8 characters) is not the rollback's to remove."""
    found = lease.lease_tmpdir("sharedid-2")
    found.mkdir(mode=0o700)
    (found / "sibling-file").write_text("x\n", encoding="utf-8")
    _fail_after_tmpdir(monkeypatch)
    with pytest.raises(lease.LeaseRefusedError, match="record unwritable"):
        lease.make_lease(repo.root, name="sharedid-2")
    assert (found / "sibling-file").exists()


def test_private_dir_creates_0700_and_accepts_its_own(tmp_path):
    """Control for the refusals below: a fresh name is made 0700, and this uid's own 0700 dir is accepted as found."""
    target = tmp_path / "own"
    assert lease._private_dir(target) is True
    assert target.stat().st_mode & 0o777 == 0o700
    assert lease._private_dir(target) is False


@pytest.mark.parametrize(
    ("plant", "problem"),
    [
        ("symlink", "is a symlink"),
        ("file", "is not a directory"),
        ("loose", "lets group or other in"),
    ],
)
def test_private_dir_refuses_a_planted_name(tmp_path, plant, problem):
    """Review 6d1a26a3.1: a name another user planted in the sticky /var/tmp is refused, never followed or chmodded."""
    target = tmp_path / "planted"
    elsewhere = tmp_path / "theirs"
    elsewhere.mkdir(mode=0o755)
    elsewhere.chmod(0o755)
    if plant == "symlink":
        target.symlink_to(elsewhere)
    elif plant == "file":
        target.write_text("x\n", encoding="utf-8")
    else:
        target.mkdir()
        target.chmod(0o755)
    with pytest.raises(lease.LeaseRefusedError, match=problem):
        lease._private_dir(target)
    assert elsewhere.stat().st_mode & 0o777 == 0o755


def test_private_dir_refuses_another_owner(tmp_path, monkeypatch):
    """The owner check, with this uid made to look like another one, since no test here can chown."""
    target = tmp_path / "owned"
    target.mkdir(mode=0o700)
    real = os.getuid()
    monkeypatch.setattr(lease.os, "getuid", lambda: real + 1)
    with pytest.raises(lease.LeaseRefusedError, match="is owned by uid"):
        lease._private_dir(target)


def test_lease_refuses_a_symlinked_tmp_base(repo, monkeypatch, tmp_path):
    """End to end: a base planted as a symlink refuses the lease, leaves no tree (no holder dir, no record, no git worktree in the console or submodule store: review 2fe49baf.2), and nothing lands in the symlink's target."""
    theirs = tmp_path / "theirs"
    theirs.mkdir(mode=0o755)
    base = tmp_path / "base"
    base.symlink_to(theirs)
    monkeypatch.setenv("REDIACC_LEASE_TMP_BASE", str(base))
    fake_free(monkeypatch, 10**12)
    monkeypatch.setattr(lease, "_run_seed", lambda *_args: None)
    monkeypatch.setattr(lease, "_verify", lambda *_args: None)
    with pytest.raises(lease.LeaseRefusedError, match="is a symlink"):
        lease.make_lease(repo.root, name="planted")
    assert list(theirs.iterdir()) == []
    assert not (repo.root / spike.HOLDER / "planted").exists()
    leaves_nothing(repo, "planted")


def test_gc_keeps_a_tmpdir_another_lease_shares(repo):
    """Review 6d1a26a3.2: `<owner>-<n>` ids share their first 8 characters and so one tmpdir; gc of one lease leaves it for the other, and gc of the last removes it."""
    plant_session(repo.root)
    first = make_tree(repo, "abcdefgh-1")
    make_tree(repo, "abcdefgh-2")
    shared = lease.lease_tmpdir("abcdefgh-1")
    assert shared == lease.lease_tmpdir("abcdefgh-2"), (
        "fixture control: the ids do not share a tmpdir"
    )
    done = run_gc(repo.root, "--write", "--id", "abcdefgh-1")
    assert done.returncode == 0, done.stderr
    assert not first.exists()
    assert shared.is_dir()
    done = run_gc(repo.root, "--write", "--id", "abcdefgh-2")
    assert done.returncode == 0, done.stderr
    assert not shared.exists()


# --------------------------------------------------------------------------- the cut on a moved gitlink (PLAN-landing-all LC1) ---------------------------------------------------------------------------


def _advance_sub(repo):
    """One more commit in the live submodule checkout, so it sits ahead of the committed gitlink."""
    sub = repo.root / SUB
    spike.write(sub / "ahead.txt", "ahead\n")
    spike.commit_all(sub, "sub: ahead")
    return spike.must(sub, "rev-parse", "HEAD")


def test_lease_commits_the_gitlink_of_a_clean_submodule_ahead_and_cuts_at_it(tmp_path):
    """Working-tree design 2: a submodule strictly ahead, clean and not mid-pick gets its gitlink committed by the cut, which then cuts at it."""
    repo = make_repo(tmp_path.resolve())
    committed = spike.must(repo.root, "rev-parse", "HEAD:%s" % SUB)
    head = _advance_sub(repo)
    result = run_lease(repo.root, "--name", "t")
    assert result.returncode == 0, result.stderr
    assert spike.must(repo.root, "rev-parse", "HEAD:%s" % SUB) == head
    assert committed != head
    tree = pathlib.Path(result.stdout.splitlines()[-1])
    assert spike.must(tree / SUB, "rev-parse", "HEAD") == head
    assert spike.out(repo.root, "status", "--porcelain", "--", SUB) == ""


def test_lease_refuses_a_dirty_submodule_ahead_of_its_gitlink_and_leaves_nothing(tmp_path):
    repo = make_repo(tmp_path.resolve())
    committed = spike.must(repo.root, "rev-parse", "HEAD:%s" % SUB)
    head = _advance_sub(repo)
    spike.write(repo.root / SUB / "wip.txt", "wip\n")
    before = shared_state(repo)
    result = run_lease(repo.root, "--name", "t")
    assert result.returncode == 1, result.stdout
    assert committed in result.stderr
    assert head in result.stderr
    assert "git commit -F <msg-file> -- %s" % SUB in result.stderr
    assert "the cut could not commit it" in result.stderr
    assert result.stdout == ""
    leaves_nothing(repo, "t")
    assert shared_state(repo) == before
    assert spike.must(repo.root, "rev-parse", "HEAD:%s" % SUB) == committed


def test_lease_refuses_a_staged_gitlink_that_differs_from_the_tip(tmp_path):
    repo = make_repo(tmp_path.resolve())
    spike.must(repo.root, "update-index", "--cacheinfo", "160000,%s,%s" % (spike.MISSING_SHA, SUB))
    result = run_lease(repo.root, "--name", "t")
    assert result.returncode == 1, result.stdout
    assert spike.MISSING_SHA in result.stderr
    # bb443030.1: the checkout equals the committed gitlink, so the message must not call it ahead.
    assert "staged but not committed" in result.stderr
    assert "ahead of its committed gitlink" not in result.stderr
    leaves_nothing(repo, "t")


def test_lease_at_committed_gitlinks_cuts_and_names_what_it_lacks(tmp_path):
    repo = make_repo(tmp_path.resolve())
    committed = spike.must(repo.root, "rev-parse", "HEAD:%s" % SUB)
    head = _advance_sub(repo)
    result = run_lease(repo.root, "--name", "t", "--at-committed-gitlinks")
    assert result.returncode == 0, result.stderr
    assert "lacks" in result.stderr
    assert head in result.stderr
    tree = pathlib.Path(result.stdout.splitlines()[-1])
    assert spike.must(tree / SUB, "rev-parse", "HEAD") == committed
    assert spike.must(repo.root, "rev-parse", "HEAD:%s" % SUB) == committed


def test_lease_hook_refuses_the_same_state(tmp_path):
    repo = make_repo(tmp_path.resolve())
    _advance_sub(repo)
    spike.write(repo.root / SUB / "wip.txt", "wip\n")
    result = subprocess.run(
        [sys.executable, "-m", "rediacc_ci.dev.worktree", "lease-hook"],
        cwd=str(paths.CI_DIR),
        env={**os.environ, "PYTHONPATH": str(paths.CI_DIR), paths.ROOT_ENV: str(repo.root)},
        input=json.dumps({"name": "agent-abc", "session_id": "s1234567"}),
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 1
    assert "ahead of its committed gitlink" in result.stderr
    assert result.stdout == ""


def test_lease_does_not_refuse_a_submodule_behind_or_diverged(tmp_path):
    repo = make_repo(tmp_path.resolve())
    sub = repo.root / SUB
    committed = spike.must(sub, "rev-parse", "HEAD")
    spike.must(sub, "checkout", "-q", "--detach", "HEAD~1")
    assert run_lease(repo.root, "--name", "behind").returncode == 0
    spike.write(sub / "side.txt", "side\n")
    spike.commit_all(sub, "sub: side")
    assert spike.git(sub, "merge-base", "--is-ancestor", committed, "HEAD").returncode != 0
    result = run_lease(repo.root, "--name", "diverged")
    assert result.returncode == 0, result.stderr


def test_make_lease_control_a_landing_cut_is_not_judged(monkeypatch):
    monkeypatch.setattr(lease, "_main_checkout", lambda root: root)
    monkeypatch.setattr(lease, "tree_tip", lambda _r, _t: "tip")
    monkeypatch.setattr(lease, "gitlinks_at", lambda _r, _t: [])
    monkeypatch.setattr(lease, "_check_disk", lambda _r: None)
    monkeypatch.setattr(lease, "_reserve", lambda *_a: ("id", "/tmp/x"))
    monkeypatch.setattr(lease, "_make_lease_armed", lambda *_a: "/tmp/x")
    called: list[Any] = []
    monkeypatch.setattr(
        lease,
        "_moved_gitlinks",
        lambda *_a: cast("Any", called).append(1) or [("s", "a", "b", "c")],
    )
    assert lease.make_lease("/root", tree=lease.TREE_LANDING) == "/tmp/x"
    assert not called


# ---- review finding d1b606f5.3: _box_text keeps the lines after a tick record ----


def test_box_text_skips_tick_records_but_keeps_the_lines_after_them(monkeypatch):
    plan = (
        "- [ ] box\n  Accept: `one` rc 0\n    (ticked) 2026 by x: note\n"
        "  more: `two` rc 0\n- [ ] next box\n"
    )

    class Planbox:
        @staticmethod
        def resolve_plan(_root, _name):
            return ("PLAN-x.md", plan)

    class Planrec:
        @staticmethod
        def open_boxes(_text):
            return [(0, "- [ ] box", "box", "abcd1234")]

    modules = {"wl_planbox": Planbox, "wl_planrec": Planrec}
    monkeypatch.setattr(lease, "_hook_module", lambda name: modules[name])
    text = lease._box_text("/nowhere", "PLAN-x.md", "abcd1234")
    assert "`two` rc 0" in text
    assert "(ticked)" not in text
    assert "next box" not in text


# --------------------------------------------------------------------------- the lease records its boxes (PLAN-box-lease-binding BB2, Design D2) ---------------------------------------------------------------------------

BOX_ID = "bx"


def unseeded(monkeypatch):
    """Leases made in this process without the dependency seed and its verify: a box row reads neither."""
    monkeypatch.setattr(lease, "_run_seed", lambda *_args: None)
    monkeypatch.setattr(lease, "_verify", lambda *_args: None)


def record_of(root, lease_id):
    return json.loads((root / ".git" / lease.RECORD_DIR / ("%s.json" % lease_id)).read_text())


def box_keys(record, source=None):
    return [
        (row["plan"], row["sig"], row["source"])
        for row in record.get("boxes", [])
        if source is None or row["source"] == source
    ]


@pytest.fixture
def box_repo(tmp_path, monkeypatch):
    unseeded(monkeypatch)
    repo = make_repo(tmp_path.resolve())
    plant_plan(repo.root)
    monkeypatch.setenv(paths.ROOT_ENV, str(repo.root))
    return repo


def test_lease_box_writes_a_declared_row(box_repo, capsys):
    spec = "%s#%s" % (FX_PLAN, FX_OPEN)
    assert lease.cmd_lease(["--name", BOX_ID, "--box", spec]) == 0, capsys.readouterr().err
    record = record_of(box_repo.root, BOX_ID)
    assert box_keys(record) == [(FX_PLAN, FX_OPEN, "declared")]
    assert record["boxes"][0]["at"].endswith("Z")


def test_lease_without_box_writes_an_empty_boxes_field(box_repo, capsys):
    assert lease.cmd_lease(["--name", BOX_ID]) == 0, capsys.readouterr().err
    assert record_of(box_repo.root, BOX_ID)["boxes"] == []


@pytest.mark.parametrize(
    ("spec", "why"),
    [
        ("%s#%s" % (FX_PLAN, FX_DONE), "no open box"),
        ("PLAN-nope.md#%s" % FX_OPEN, "no plan under agent/plans/"),
        ("%s#%s" % (FX_PLAN, FX_OPEN[:7]), "8 lowercase hex"),
        ("%s#%s clauses=all" % (FX_PLAN, FX_OPEN), "malformed"),
    ],
)
def test_lease_box_refuses_a_sig_that_is_no_open_box_and_leaves_nothing(
    box_repo, capsys, spec, why
):
    assert lease.cmd_lease(["--name", BOX_ID, "--box", spec]) == 1
    captured = capsys.readouterr()
    assert why in captured.err, captured.err
    assert captured.out == ""
    leaves_nothing(box_repo, BOX_ID)


def test_lease_box_needs_a_value(box_repo, capsys):
    assert lease.cmd_lease(["--name", BOX_ID, "--box"]) == 1
    assert "--box needs a value" in capsys.readouterr().err
    leaves_nothing(box_repo, BOX_ID)


def test_bind_adds_to_an_existing_record_once(box_repo, capsys):
    lease.make_lease(box_repo.root, name=BOX_ID)
    first = "%s#%s" % (FX_PLAN, FX_OPEN)
    second = "%s#%s" % (FX_PLAN, FX_MAPPED)
    assert lease.cmd_bind([BOX_ID, "--box", first]) == 0, capsys.readouterr().err
    assert lease.cmd_bind([BOX_ID, "--box", first, "--box", second]) == 0
    out = capsys.readouterr().out
    assert "%s binds %s" % (BOX_ID, second) in out, out
    assert box_keys(record_of(box_repo.root, BOX_ID)) == [
        (FX_PLAN, FX_OPEN, "declared"),
        (FX_PLAN, FX_MAPPED, "declared"),
    ]


def test_bind_through_the_worktree_dispatch(box_repo):
    lease.make_lease(box_repo.root, name=BOX_ID)
    done = run_verb(box_repo.root, "bind", BOX_ID, "--box", "%s#%s" % (FX_PLAN, FX_OPEN))
    assert done.returncode == 0, done.stderr
    assert box_keys(record_of(box_repo.root, BOX_ID)) == [(FX_PLAN, FX_OPEN, "declared")]
    assert "bind" in run_verb(box_repo.root, "help").stdout
    assert "--box" in run_verb(box_repo.root, "bind", "--help").stdout


@pytest.mark.parametrize(
    ("args", "why"),
    [
        (["nolease", "--box", "%s#%s" % (FX_PLAN, FX_OPEN)], "no lease named nolease"),
        ([BOX_ID, "--box", "%s#%s" % (FX_PLAN, FX_DONE)], "no open box"),
        ([BOX_ID], "bind needs <id> --box"),
        ([BOX_ID, "--bogus"], "Unknown or incomplete option"),
    ],
)
def test_bind_refuses_an_unknown_lease_or_box_and_writes_nothing(box_repo, capsys, args, why):
    lease.make_lease(box_repo.root, name=BOX_ID)
    before = record_of(box_repo.root, BOX_ID)
    assert lease.cmd_bind(args) == 1
    captured = capsys.readouterr()
    assert why in captured.err, captured.err
    assert captured.out == ""
    assert record_of(box_repo.root, BOX_ID) == before


def test_pin_move_adds_a_trailer_row_for_a_plan_box_commit(pinned):
    repo, tree = pinned
    plant_plan(repo.root)
    committed(tree, "none.txt")
    assert box_keys(record_of(repo.root, PIN_ID)) == [], "a `Plan-Box: none` commit binds nothing"
    trailers = "PR-TASK: 1f877343\nPlan-Box: %s#%s clauses=all\n" % (FX_PLAN, FX_OPEN)
    lease_commit(tree, "boxed.txt", trailers)
    lease_commit(tree, "again.txt", trailers)
    assert box_keys(record_of(repo.root, PIN_ID)) == [(FX_PLAN, FX_OPEN, "trailer")]
    assert pin_at(repo.root) == spike.must(tree, "rev-parse", "HEAD")


def test_pin_move_of_a_submodule_commit_adds_its_trailer_row(pinned):
    repo, tree = pinned
    plant_plan(repo.root)
    trailers = "PR-TASK: 1f877343\nPlan-Box: %s#%s clauses=all\n" % (FX_PLAN, FX_MAPPED)
    lease_commit(tree / SUB, "boxed-sub.txt", trailers)
    assert box_keys(record_of(repo.root, PIN_ID)) == [(FX_PLAN, FX_MAPPED, "trailer")]


def test_leases_json_and_text_carry_the_boxes(box_repo):
    lease.make_lease(box_repo.root, name=BOX_ID)
    age_record(box_repo.root, BOX_ID)
    assert lease.cmd_bind([BOX_ID, "--box", "%s#%s" % (FX_PLAN, FX_OPEN)]) == 0
    done = run_verb(box_repo.root, "leases", "--json")
    assert done.returncode == 0, done.stderr
    rows = json.loads(done.stdout)
    assert [(b["plan"], b["sig"], b["source"]) for b in rows[0]["boxes"]] == [
        (FX_PLAN, FX_OPEN, "declared")
    ]
    text = run_verb(box_repo.root, "leases").stdout
    assert "boxes: %s#%s (declared)" % (FX_PLAN, FX_OPEN) in text, text


# ---- operator ruling ASKED:2026-12-04T17:57Z: landing closes a writer's item by itself, citing the landed commit ----


def _item(item_id, text, worker="", state=">"):
    return {"id": item_id, "state": state, "text": text, "worker": worker}


def test_items_to_close_reads_the_land_placeholder_and_the_agent_naming_the_lease():
    items = [
        _item("a1", "writer for the land fixes", worker="land:d778be9d-387"),
        _item("b2", "lease d778be9d-387: fix the land tail", worker="agentabc"),
        _item("c3", "lease d778be9d-387: another writer's row", worker="agentother"),
        _item("d4", "lease d778be9d-3870: a longer id", worker="agentabc"),
        _item("e5", "lease d778be9d-387 already closed", worker="agentabc", state="x"),
        _item("f6", "placeholder of another lease", worker="land:d778be9d-38"),
    ]
    assert lease.items_to_close(items, "d778be9d-387", "agentabc") == ["a1", "b2"]


def test_control_items_to_close_names_nothing_without_an_agent_for_a_text_match():
    items = [_item("b2", "lease d778be9d-387: fix", worker="")]
    assert lease.items_to_close(items, "d778be9d-387", "") == []


def test_close_items_ticks_each_with_the_landed_shas_through_the_worklist_verb(tmp_path):
    root = tmp_path / "root"
    script = root / lease.WORKLIST_REL
    script.parent.mkdir(parents=True)
    log_file = tmp_path / "argv.log"
    script.write_text(
        "import sys, json\nopen(%r, 'a').write(json.dumps(sys.argv[1:]) + '\\n')\n" % str(log_file),
        encoding="utf-8",
    )
    items = [_item("a1", "writer", worker="land:ld")]
    shas = ["0123456789abcdef0123", "fedcbadead543210fedc"]
    rc, lines = lease.close_items(root, "feedface", "ld", "agent-x", shas, items=items)
    assert rc == 0, lines
    argv = [json.loads(line) for line in log_file.read_text().splitlines()]
    assert argv == [
        ["--tick", "feedface", "a1", "landed ld as commit:0123456789ab commit:fedcbadead54"]
    ]
    assert any("a1" in line for line in lines), lines


def test_close_items_a_refused_tick_is_rc_1_and_names_the_item(tmp_path):
    root = tmp_path / "root"
    script = root / lease.WORKLIST_REL
    script.parent.mkdir(parents=True)
    script.write_text("import sys\nprint('refused: nope')\nsys.exit(1)\n", encoding="utf-8")
    items = [_item("a1", "writer", worker="land:ld")]
    rc, lines = lease.close_items(root, "feedface", "ld", "", ["0123456789abcdef"], items=items)
    assert rc == 1
    assert any("a1" in line and "refused: nope" in line for line in lines), lines


# ---- landed-claim guard (operator rulings ASKED:2026-12-08, worklist #634790e4): the land closes its own items before gc, and gc records what it collected ----


def ledger_row(root, row):
    path = root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(row, sort_keys=True) + "\n")


def argv_recorder(root, log_file):
    script = root / lease.WORKLIST_REL
    script.parent.mkdir(parents=True, exist_ok=True)
    script.write_text(
        "import sys, json\nopen(%r, 'a').write(json.dumps(sys.argv[1:]) + '\\n')\n" % str(log_file),
        encoding="utf-8",
    )


def test_close_items_cites_the_ledger_shas_when_every_pick_was_superseded(tmp_path):
    """Every pick of the lease applied to nothing: the run landed no sha, so the tick cites the commits the superseded ledger names as holding the change, never an empty `landed <id> as `."""
    root = tmp_path / "root"
    log_file = tmp_path / "argv.log"
    argv_recorder(root, log_file)
    held = "abcdef0123456789abcdef0123456789abcdef01"
    ledger_row(root, {"sha": "1" * 40, "landed": held, "lease": "ld", "reason": "r"})
    ledger_row(root, {"sha": "2" * 40, "landed": "9" * 40, "lease": "other", "reason": "r"})
    ledger_row(root, {"sha": "3" * 40, "landed": "", "lease": "ld", "dropped": True})
    items = [_item("a1", "writer", worker="land:ld")]
    rc, lines = lease.close_items(root, "feedface", "ld", "", [], items=items)
    assert rc == 0, lines
    argv = [json.loads(line) for line in log_file.read_text().splitlines()]
    assert argv == [["--tick", "feedface", "a1", "landed ld as commit:%s" % held[:12]]], argv


def test_close_items_with_no_landed_sha_anywhere_refuses_without_a_tick(tmp_path):
    root = tmp_path / "root"
    log_file = tmp_path / "argv.log"
    argv_recorder(root, log_file)
    items = [_item("a1", "writer", worker="land:ld")]
    rc, lines = lease.close_items(root, "feedface", "ld", "", [], items=items)
    assert rc == 1, lines
    assert not log_file.exists(), "no tick runs with evidence that names no commit"
    assert any("#a1" in line and "no landed commit" in line for line in lines), lines


def land_item(root, monkeypatch, lease_id=LAND_ID):
    """A live item leased to the placeholder worker `land:<lease id>`, through the store's real verbs, and close-items pointed at the real tick verb."""
    monkeypatch.setattr(lease, "WORKLIST_REL", WORKLIST)
    item = open_item(root, "land the writer's lease %s" % lease_id)
    worklist_verb(root, "--lease", GC_SESSION[:8], item, "+60", "worker:land:%s" % lease_id)
    return item


def open_ids(root):
    return worklist_verb(root, "--list", "--open", GC_SESSION[:8])


def test_land_all_closes_its_land_item_then_gc_collects_the_tree(landing, monkeypatch, capsys):
    repo, tree = landing.repo, landing.tree
    lease_commit(tree, "chk.txt", CHECK_TRUE + "Land-Check: test -f chk.txt\n")
    plant_session(repo.root)
    item = land_item(repo.root, monkeypatch)
    assert item in open_ids(repo.root), "control: the item is open before the land"
    rc, out, _seen = land_all_in_process(repo, monkeypatch, capsys)
    assert rc == 0, out.out + out.err
    lines = out.out.splitlines()
    closing = next(i for i, ln in enumerate(lines) if ln.startswith("step close-items rc=0"))
    collected = next(i for i, ln in enumerate(lines) if ln.startswith("step gc rc=0"))
    assert closing < collected, out.out
    assert item not in open_ids(repo.root), out.out
    assert not tree.exists(), "gc collects the tree once its item is closed"


def test_land_batch_closes_with_the_real_tick_verb_then_collects_the_tree(
    landing, monkeypatch, capsys
):
    repo, tree = landing.repo, landing.tree
    lease_commit(tree, "chk.txt", CHECK_TRUE + "Land-Check: test -f chk.txt\n")
    plant_session(repo.root)
    item = land_item(repo.root, monkeypatch)
    rc, out, _seen = land_batch_in_process(
        repo, monkeypatch, capsys, "--batch", LAND_ID, "--all", "--me", "feedface"
    )
    assert rc == 0, out.out + out.err
    lines = out.out.splitlines()
    closing = lines.index("step close-items %s rc=0 0s" % LAND_ID)
    collected = lines.index("step gc %s rc=0 0s" % LAND_ID)
    assert closing < collected, out.out
    assert any(ln.startswith("close-items: ticked #%s" % item) for ln in lines), out.out
    assert item not in open_ids(repo.root), out.out
    assert not tree.exists(), "the batch's gc collects the tree, not a later sweep"


def collected_rows(root):
    path = root / ".git" / lease.COLLECTED_LEDGER
    return [json.loads(ln) for ln in path.read_text(encoding="utf-8").splitlines() if ln]


def test_gc_writes_one_collected_row_per_deleted_lease_with_its_landed_shas(gc_repo):
    repo = gc_repo
    tree = make_tree(repo, "col1")
    sha = gc_commit(tree, "col.txt")
    land(repo, sha)
    landed = spike.must(repo.root, "rev-parse", "HEAD")
    kept = make_tree(repo, "col2")
    spike.write(kept / "code.txt", "edited\n")
    assert run_gc(repo.root, "--id", "col1").returncode == 0
    assert not (repo.root / ".git" / lease.COLLECTED_LEDGER).exists(), "a listing writes no row"
    done = run_gc(repo.root, "--write")
    assert not tree.exists(), done.stdout + done.stderr
    rows = collected_rows(repo.root)
    assert [r["id"] for r in rows] == ["col1"], rows
    row = rows[0]
    assert row["why"] == "landed", row
    assert row["landed"] == [landed], row
    assert re.match(r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$", row["time"]), row


def test_gc_collected_row_names_a_superseded_lease_landed_with_the_ledger_sha(gc_repo):
    tree, sha, held = superseded_fixture(gc_repo, "col3")
    done = run_gc(
        gc_repo.root, "--write", "--id", "col3", "--superseded-by", "%s=%s" % (sha, held),
        "--reason", "same test fix landed as the named commit",
    )  # fmt: skip
    assert done.returncode == 0, done.stdout + done.stderr
    assert not tree.exists()
    rows = collected_rows(gc_repo.root)
    assert [(r["id"], r["why"], r["landed"]) for r in rows] == [("col3", "landed", [held])], rows


def test_gc_collected_row_names_a_dropped_lease(gc_repo):
    tree = make_tree(gc_repo, "col4")
    sha = gc_commit(tree, "gone.txt")
    done = run_gc(
        gc_repo.root, "--write", "--id", "col4", "--drop", sha,
        "--reason", "abandoned on purpose, the design moved elsewhere",
    )  # fmt: skip
    assert done.returncode == 0, done.stdout + done.stderr
    rows = collected_rows(gc_repo.root)
    assert [(r["id"], r["why"]) for r in rows] == [("col4", "dropped")], rows


def test_gc_collected_row_names_a_discarded_tree(repo):
    made = run_lease(repo.root, "--name", "col5", "--owner", "cli")
    assert made.returncode == 0, made.stderr
    tree = pathlib.Path(made.stdout.strip())
    spike.write(tree / "code.txt", "edited\n")
    done = run_gc(
        repo.root, "--write", "--id", "col5", "--discard-dirty",
        "the edit is a scratch probe nobody needs any more",
    )  # fmt: skip
    assert done.returncode == 0, done.stdout + done.stderr
    rows = collected_rows(repo.root)
    assert [(r["id"], r["why"]) for r in rows] == [("col5", "discarded")], rows


def test_collected_ledger_is_one_name_under_the_common_git_dir(gc_repo):
    """Review 53a82fc2.3: the row is written to that name directly under `git rev-parse --git-common-dir`, where the worklist tick reads it."""
    assert lease.COLLECTED_LEDGER == "rediacc-lease-collected.jsonl"
    tree = make_tree(gc_repo, "colx")
    land(gc_repo, gc_commit(tree, "colx.txt"))
    done = run_gc(gc_repo.root, "--write")
    common = pathlib.Path(
        spike.must(gc_repo.root, "rev-parse", "--path-format=absolute", "--git-common-dir")
    )
    assert (common / lease.COLLECTED_LEDGER).is_file(), done.stdout + done.stderr


def test_superseded_landed_names_no_pending_row(repo):
    """Review 53a82fc2.1: a `pending:` landed value names no commit, so a tick never cites `commit:pending:...`."""
    path = lease._ledger_file(repo.root)
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = [
        {"lease": "sp1", "landed": "a" * 40},
        {"lease": "sp1", "landed": "pending:sp2"},
        {"lease": "sp1", "landed": "b" * 40, "dropped": True},
        {"lease": "sp1", "landed": ""},
        {"lease": "sp3", "landed": "c" * 40},
        {"lease": "sp1", "landed": "a" * 40},
    ]
    path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    assert lease.superseded_landed(repo.root, "sp1") == ["a" * 40]


def test_lease_dirty_names_a_rebase_in_progress_in_the_lease_tree(repo):
    """A lease stopped mid-rebase (`worktree refresh --resolve`) is not landable: `_lease_dirty` names it, so a batch defers it."""
    made = run_lease(repo.root, "--name", "mid", "--owner", "cli")
    assert made.returncode == 0, made.stderr
    tree = pathlib.Path(made.stdout.strip())
    git_dir = pathlib.Path(spike.must(tree, "rev-parse", "--absolute-git-dir"))
    (git_dir / "rebase-merge").mkdir()
    record = lease._record_of(repo.root, "mid")
    rows = lease._lease_dirty(repo.root, record)
    assert any("rebase" in row for row in rows), rows


@pytest.mark.parametrize(
    "marker", ["CHERRY_PICK_HEAD", "MERGE_HEAD", "sequencer", "rebase-merge", "rebase-apply"]
)
def test_lease_dirty_names_each_operation_in_progress(repo, marker):
    """Each git operation `_in_progress` reads, a cherry-pick and a merge included, makes `_lease_dirty` name the tree (review 4f977b04.2)."""
    made = run_lease(repo.root, "--name", "mid", "--owner", "cli")
    assert made.returncode == 0, made.stderr
    tree = pathlib.Path(made.stdout.strip())
    record = lease._record_of(repo.root, "mid")
    row = "a cherry-pick, merge or rebase in progress"
    assert row not in lease._lease_dirty(repo.root, record), (
        "control: a clean lease names no operation"
    )
    git_dir = pathlib.Path(spike.must(tree, "rev-parse", "--absolute-git-dir"))
    if marker in ("CHERRY_PICK_HEAD", "MERGE_HEAD"):
        (git_dir / marker).write_text(spike.must(tree, "rev-parse", "HEAD") + "\n")
    else:
        (git_dir / marker).mkdir()
    assert row in lease._lease_dirty(repo.root, record)


# --------------------------------------------------------------------------- holds with targets (bookkeeping rails rail 5, operator rulings ASKED:2026-12-04T18:10Z) ---------------------------------------------------------------------------


def hold_until(repo, *args, lease_id="parked", session=GC_SESSION):
    return run_verb(repo.root, "hold", lease_id, *args, session=session)


def hold_record(repo, name="parked"):
    return json.loads(hold_file(repo, name).read_text(encoding="utf-8"))


def live_sha(repo, name):
    """A commit on the live branch."""
    spike.write(repo.root / name, "%s\n" % name)
    spike.commit_all(repo.root, "console: %s" % name)
    return spike.must(repo.root, "rev-parse", "HEAD")


def release(repo, now=None, landed=()):
    lines: list[str] = []
    with lease._project_env(repo.root):
        rc = lease.release_holds(repo.root, GC_SESSION[:8], lines.append, landed=landed, now=now)
    return rc, lines


def test_hold_refuses_a_prose_only_hold(unlanded_tree):
    done = hold_until(unlanded_tree, "--reason", "waits on something")
    assert done.returncode == 1, done.stdout
    assert "names no target" in done.stderr, done.stderr
    assert not hold_file(unlanded_tree, "parked").exists()


@pytest.mark.parametrize(
    ("spec", "message"),
    [
        ("commit:abc1234", "commit:abc1234"),
        ("lease:parked", "leads back to its own lease"),
        ("tide:high", "tide:high"),
    ],
)
def test_hold_refuses_a_bad_target(unlanded_tree, spec, message):
    done = hold_until(unlanded_tree, "--until", spec, "--reason", "r")
    assert done.returncode == 1, done.stdout
    assert message in done.stderr, done.stderr
    assert not hold_file(unlanded_tree, "parked").exists()


def test_hold_refuses_a_clause_chain_back_to_its_own_lease(unlanded_tree):
    repo = unlanded_tree
    made = run_lease(repo.root, "--name", "other", "--owner", GC_SESSION[:8])
    assert made.returncode == 0, made.stderr
    first = hold_until(repo, "--until", "lease:parked", "--reason", "r", lease_id="other")
    assert first.returncode == 0, first.stderr
    done = hold_until(repo, "--until", "lease:other", "--reason", "r")
    assert done.returncode == 1, done.stdout
    assert "leads back to its own lease" in done.stderr, done.stderr


def test_hold_until_a_landed_commit_is_released_in_the_land_tail(unlanded_tree):
    repo = unlanded_tree
    sha = live_sha(repo, "target.txt")
    done = hold_until(repo, "--until", "commit:%s" % sha[:12], "--reason", "waits on it")
    assert done.returncode == 0, done.stderr
    assert hold_record(repo)["until"] == "commit:%s" % sha[:12]
    held = row_of(run_gc(repo.root).stdout, "parked")
    assert "held" in held, held
    rc, lines = release(repo)
    assert rc == 0, lines
    assert any(line.startswith("hold released: parked (") for line in lines), lines
    assert hold_record(repo)["state"] == "released"
    assert "held" not in row_of(run_gc(repo.root).stdout, "parked")


def test_hold_until_an_unlanded_commit_stays_and_lifts_after_24_hours(unlanded_tree):
    repo = unlanded_tree
    absent = "ab" * 20
    assert hold_until(repo, "--until", "commit:%s" % absent, "--reason", "r").returncode == 0
    rc, lines = release(repo)
    assert rc == 0, lines
    assert not any(line.startswith("hold released") for line in lines), lines
    assert hold_record(repo).get("state", "held") == "held"
    later = datetime.datetime.now(datetime.UTC) + datetime.timedelta(hours=25)
    rc, lines = release(repo, now=later)
    assert any(line.startswith("hold released: parked (") and "24 h" in line for line in lines)
    assert hold_record(repo)["state"] == "released"


def test_hold_until_operator_lifts_only_with_a_recorded_answer(unlanded_tree):
    repo = unlanded_tree
    assert hold_until(repo, "--until", "operator", "--reason", "r").returncode == 0
    later = datetime.datetime.now(datetime.UTC) + datetime.timedelta(hours=48)
    _rc, lines = release(repo, now=later)
    assert not any(line.startswith("hold released") for line in lines), lines
    bad = hold_until(repo, "--answer", "yes please")
    assert bad.returncode == 1, bad.stdout
    good = hold_until(repo, "--answer", "ASKED:2026-12-04T18:10Z")
    assert good.returncode == 0, good.stderr
    _rc, lines = release(repo)
    assert any(line.startswith("hold released: parked (") for line in lines), lines


def test_a_dropped_target_lease_turns_the_hold_needs_decision_and_age_does_not_release(
    unlanded_tree,
):
    repo = unlanded_tree
    assert hold_until(repo, "--until", "lease:d778be9d-9", "--reason", "r").returncode == 0
    ledger = repo.root / ".git" / lease.RECORD_DIR / "superseded.jsonl"
    ledger.write_text(
        json.dumps({"sha": "ab" * 20, "landed": "", "dropped": True, "lease": "d778be9d-9"}) + "\n",
        encoding="utf-8",
    )
    later = datetime.datetime.now(datetime.UTC) + datetime.timedelta(hours=48)
    rc, lines = release(repo, now=later)
    assert rc == 0, lines
    assert any(
        line.startswith("hold needs-decision: parked (") and "dropped" in line for line in lines
    ), lines
    assert hold_record(repo)["state"] == "needs-decision"
    row = row_of(run_gc(repo.root).stdout, "parked")
    assert "needs-decision" in row, row


def test_a_reverted_target_commit_turns_the_hold_needs_decision(unlanded_tree):
    repo = unlanded_tree
    sha = live_sha(repo, "gone.txt")
    spike.must(repo.root, "rm", "-q", "gone.txt")
    spike.must(repo.root, "commit", "-q", "--no-verify", "-m", "console: revert")
    assert hold_until(repo, "--until", "commit:%s" % sha, "--reason", "r").returncode == 0
    _rc, lines = release(repo)
    assert any(
        line.startswith("hold needs-decision: parked (") and "reverted" in line for line in lines
    ), lines


def test_a_removed_item_target_is_needs_decision_not_released():
    watch = lease._hook_module("wl_worktrees")
    hold = {"item": "ab01", "reason": "r", "session": "feedface", "until": "item:ab01"}
    found, why = watch.hold_check(hold, [], {"owner": "feedface"})
    assert found is None
    assert why.startswith("needs-decision: item #ab01 is gone"), why
    world = types.SimpleNamespace(holds={"t": hold}, items=[], records={"t": {"owner": "feedface"}})
    assert lease._hold_row(world, "t")["open"] is True, (
        "a needs-decision hold keeps the lease out of a batch"
    )
    assert "needs-decision" in lease._hold_problem(world, "t")
    closed = [{"id": "ab01", "state": "x", "owner": "feedface"}]
    assert watch.hold_check(hold, closed, {"owner": "feedface"}) == (None, ""), "control"


def test_never_is_skipped_by_batch_all_and_collected_once_a_superseder_is_named(unlanded_tree):
    repo = unlanded_tree
    done = hold_until(repo, "--never", "--reason", "a superseded copy")
    assert done.returncode == 0, done.stderr
    later = datetime.datetime.now(datetime.UTC) + datetime.timedelta(hours=48)
    _rc, lines = release(repo, now=later)
    assert not any("released" in line for line in lines), lines
    row = row_of(run_gc(repo.root).stdout, "parked")
    assert row.split()[0] == "KEEP", row
    rows = lease.lease_rows(repo.root)
    ids, skipped = lease.worktree_land_run.select_batch(rows, GC_SESSION[:8], lambda _r: "")
    assert "parked" not in ids
    assert any(name == "parked" for name, _why in skipped), skipped
    named = hold_until(repo, "--never", "--by", "ASKED:2026-12-04T18:10Z", "--reason", "superseded")
    assert named.returncode == 0, named.stderr
    row = row_of(run_gc(repo.root).stdout, "parked")
    assert row.split()[0] == "DELETE", row


def test_a_landed_supersedes_lease_commit_names_a_never_holds_superseder(unlanded_tree):
    """PLAN-lease-backlog.md LB7: a never hold with no `--by` is collected once a commit on the live branch carries `Supersedes-Lease: <id>`; on 2026-12-20 nine such holds kept their trees while the disk filled."""
    repo = unlanded_tree
    done = hold_until(repo, "--never", "--reason", "a superseded copy")
    assert done.returncode == 0, done.stderr
    row = row_of(run_gc(repo.root).stdout, "parked")
    assert row.split()[0] == "KEEP", row
    # CONTROL: a trailer naming another lease names no superseder of this one.
    spike.git(
        repo.root, "commit", "-q", "--allow-empty", "-m", "fix: y\n\nSupersedes-Lease: parked-2"
    )
    row = row_of(run_gc(repo.root).stdout, "parked")
    assert row.split()[0] == "KEEP", row
    spike.git(
        repo.root, "commit", "-q", "--allow-empty", "-m", "fix: x\n\nSupersedes-Lease: parked"
    )
    row = row_of(run_gc(repo.root).stdout, "parked")
    assert row.split()[0] == "DELETE", row
    # Review f02bda22.1: the collected ledger records the reason and the superseding commit.
    head = spike.git(repo.root, "rev-parse", "HEAD").stdout.strip()
    done = run_gc(repo.root, "--write")
    assert done.returncode == 0, done.stdout + done.stderr
    rows = [r for r in collected_rows(repo.root) if r["id"] == "parked"]
    assert rows, collected_rows(repo.root)
    assert rows[-1]["why"] == "never-by"
    assert rows[-1]["by"] == "commit:%s" % head


def test_a_supersedes_lease_trailer_puts_the_named_lease_in_never(unlanded_tree):
    repo = unlanded_tree
    message = "fix: x\n\nSupersedes-Lease: parked\n"
    rc, lines = release(repo, landed=[("d778be9d-12", [message])])
    assert rc == 0, lines
    record = hold_record(repo)
    assert record["never"] is True
    assert record["by"] == "d778be9d-12"
    assert any("never" in line and "parked" in line for line in lines), lines


def test_gc_removes_a_hold_file_whose_lease_and_item_are_gone(gc_repo):
    repo = gc_repo
    ghost = hold_file(repo, "ghost")
    ghost.parent.mkdir(parents=True, exist_ok=True)
    ghost.write_text(
        json.dumps({"item": "deadbeef", "reason": "r", "session": GC_SESSION[:8]}),
        encoding="utf-8",
    )
    done = run_gc(repo.root, "--write")
    assert not ghost.exists(), done.stdout + done.stderr
    assert "ghost" in done.stdout, done.stdout


@pytest.mark.parametrize(
    "value", ["../../escape", "parked/../../escape", "parked/../parked", "parked/x"]
)
def test_supersedes_trailer_with_a_path_like_id_writes_no_hold(unlanded_tree, value):
    """A `Supersedes-Lease:` value that is not a lease id writes no hold file, a value that opens with a real lease id included (reviews e65f3e2f.1, 22225406.2, 22225406.3)."""
    before = sorted(unlanded_tree.root.rglob("*.hold"))
    rc, lines = release(unlanded_tree, landed=[("redo", ["fix\n\nSupersedes-Lease: %s\n" % value])])
    assert rc == 1, lines
    assert any("not a lease id" in ln and value in ln for ln in lines), lines
    assert sorted(unlanded_tree.root.rglob("*.hold")) == before
    assert not list(unlanded_tree.root.parent.rglob("*escape*.hold"))


@pytest.mark.parametrize("bad", ["../x", "a/b", ".hidden", ""])
def test_every_hold_path_refuses_a_non_lease_id(tmp_path, bad):
    """The one hold path builder refuses an id outside ID_RE, so no caller can name a path outside the record dir."""
    with pytest.raises(ValueError, match="not a lease id"):
        lease._hold_file(tmp_path, bad)


# ---- review findings e65f3e2f.2-.4: --by names a real superseder, nested lease refs, --answer by the owner ----


@pytest.mark.parametrize("by", ["d778be9d-99", "parked", "not a lease", "a/b", "ASKED:yesterday"])
def test_never_by_refuses_a_superseder_that_names_no_lease_or_ruling(unlanded_tree, by):
    """A mistyped --by would let gc collect the copy's unlanded commits, so it is refused (review e65f3e2f.2)."""
    done = hold_until(unlanded_tree, "--never", "--by", by, "--reason", "superseded")
    assert done.returncode == 1, done.stdout
    assert "--by" in done.stderr, done.stderr
    assert not hold_file(unlanded_tree, "parked").exists()
    row = row_of(run_gc(unlanded_tree.root).stdout, "parked")
    assert row.split()[0] == "KEEP", row


def test_never_by_a_live_lease_is_recorded(unlanded_tree):
    repo = unlanded_tree
    made = run_lease(repo.root, "--name", "other", "--owner", GC_SESSION[:8])
    assert made.returncode == 0, made.stderr
    done = hold_until(repo, "--never", "--by", "other", "--reason", "superseded")
    assert done.returncode == 0, done.stderr
    assert hold_record(repo)["by"] == "other"


def _collect_row(repo, lease_id, why):
    path = repo.root / ".git" / lease.COLLECTED_LEDGER
    with path.open("a", encoding="utf-8") as out:
        out.write(json.dumps({"id": lease_id, "why": why, "landed": []}) + "\n")


def test_never_by_a_collected_lease_that_landed_is_recorded(unlanded_tree):
    """A superseder gc already collected is named by its id when the collection record shows it landed (item 4bd85487)."""
    repo = unlanded_tree
    _collect_row(repo, "d778be9d-922", "landed")
    done = hold_until(repo, "--never", "--by", "d778be9d-922", "--reason", "superseded")
    assert done.returncode == 0, done.stderr
    assert hold_record(repo)["by"] == "d778be9d-922"


@pytest.mark.parametrize("why", ["discarded", "dropped", "never-by"])
def test_never_by_a_collected_lease_that_never_landed_is_refused(unlanded_tree, why):
    repo = unlanded_tree
    _collect_row(repo, "d778be9d-923", why)
    done = hold_until(repo, "--never", "--by", "d778be9d-923", "--reason", "superseded")
    assert done.returncode == 1, done.stdout
    assert "names no lease" in done.stderr, done.stderr
    assert not hold_file(repo, "parked").exists()


def test_never_by_a_lease_that_never_landed_and_was_never_collected_is_refused(unlanded_tree):
    done = hold_until(unlanded_tree, "--never", "--by", "d778be9d-924", "--reason", "superseded")
    assert done.returncode == 1, done.stdout
    assert not hold_file(unlanded_tree, "parked").exists()


def test_never_by_a_landed_commit_is_recorded(unlanded_tree):
    repo = unlanded_tree
    spike.write(repo.root / "picked", "x\n")
    spike.commit_all(repo.root, "fix: x\n\n(cherry picked from commit %s)" % ("a" * 40))
    sha = spike.must(repo.root, "rev-parse", "HEAD")
    done = hold_until(repo, "--never", "--by", "commit:" + sha[:12], "--reason", "superseded")
    assert done.returncode == 0, done.stderr
    assert hold_record(repo)["by"] == "commit:" + sha[:12]


def test_never_by_a_commit_without_a_landing_record_or_off_the_tip_is_refused(unlanded_tree):
    repo = unlanded_tree
    plain = live_sha(repo, "plain")
    done = hold_until(repo, "--never", "--by", "commit:" + plain[:12], "--reason", "superseded")
    assert done.returncode == 1, done.stdout
    assert "no landing" in done.stderr, done.stderr
    done = hold_until(repo, "--never", "--by", "commit:" + "f" * 12, "--reason", "superseded")
    assert done.returncode == 1, done.stdout
    assert not hold_file(repo, "parked").exists()


def test_hold_refuses_a_numeric_lease_chain_back_to_its_own_lease(gc_repo):
    """A bare-number lease clause two holds deep names its writer's lease too (review e65f3e2f.3)."""
    repo = gc_repo
    me = GC_SESSION[:8]
    for n in (5, 6):
        made = run_lease(repo.root, "--name", "%s-%d" % (me, n), "--owner", me)
        assert made.returncode == 0, made.stderr
    first = hold_until(repo, "--until", "lease:5", "--reason", "r", lease_id="%s-6" % me)
    assert first.returncode == 0, first.stderr
    done = hold_until(repo, "--until", "lease:6", "--reason", "r", lease_id="%s-5" % me)
    assert done.returncode == 1, done.stdout
    assert "leads back to its own lease" in done.stderr, done.stderr
    assert not hold_file(repo, "%s-5" % me).exists()


def test_answer_refuses_a_session_that_does_not_own_the_lease(unlanded_tree):
    """HOLD_HELP: the session must own the lease, an --answer included (review e65f3e2f.4)."""
    repo = unlanded_tree
    assert hold_until(repo, "--until", "operator", "--reason", "r").returncode == 0
    peer = hold_until(repo, "--answer", "ASKED:2026-12-04T18:10Z", session="0badc0de99")
    assert peer.returncode == 1, peer.stdout
    assert "not the lease owner" in peer.stderr, peer.stderr
    assert "answer" not in hold_record(repo)
    own = hold_until(repo, "--answer", "ASKED:2026-12-04T18:10Z")
    assert own.returncode == 0, own.stderr
    assert hold_record(repo)["answer"] == "ASKED:2026-12-04T18:10Z"


def test_gc_reflog_head_whose_rewrite_changed_a_line_stays_unlanded(gc_repo):
    """Control for b354045b46: a rewrite that changed a line instead of keeping it is no twin, so gc keeps the older head."""
    repo = gc_repo
    tree = make_tree(repo, "tc")
    first = committed(tree, "chg.txt")
    spike.write(tree / "chg.txt", "chg.txt, changed\n")
    spike.must(tree, "add", "--", "chg.txt")
    spike.must(tree, "commit", "--no-gpg-sign", "--amend", "--no-edit")
    second = spike.must(tree, "rev-parse", "HEAD")
    assert first != second
    land(repo, second)
    row = row_of(run_gc(repo.root).stdout, "tc")
    assert row.split()[0] == "KEEP", row


def test_record_deferrals_writes_the_hand_batch_deferrals_to_the_land_queue(tmp_path, monkeypatch):
    """Worklist #3804ab34: a `land --batch-all` started by hand left no record of what it deferred, so the Stop hook ordered it again."""
    monkeypatch.setattr(land_queue, "common_dir", lambda _root: tmp_path)
    lease._record_deferrals(
        tmp_path,
        [
            "step picks A rc=0 1s",
            "deferred: lease B: touches the open area x (gate(s) g) and waits for that area's repair batch",
        ],
    )
    events = [json.loads(line) for line in (tmp_path / land_queue.QUEUE).read_text().splitlines()]
    assert [(e["event"], e["id"]) for e in events] == [("deferred", "B")]
    assert land_queue.AREA_HOLD_RE.match(events[0]["why"])


def test_needs_seed_names_a_nested_install_the_lockfile_outgrew(tmp_path):
    """A refresh moves a lease onto a lockfile that names a package the old seed never installed (`@axe-core/playwright` in private/account/e2e, defect 9df61fc7): `needs_seed` reads each seeded lockfile directory's hidden lockfile, so the nested directory is seeded again while a matching one is left alone."""
    tree = tmp_path / "tree"
    nested = tree / "sub" / "e2e"
    (nested / "node_modules").mkdir(parents=True)
    spike.must(tree, "init", "-q")
    lock = {
        "packages": {
            "": {},
            "node_modules/a": {"version": "1.0.0"},
            "node_modules/@axe-core/playwright": {"version": "4.14.1"},
        }
    }
    (nested / "package-lock.json").write_text(json.dumps(lock), encoding="utf-8")
    seeded = {"packages": {"node_modules/a": {"version": "1.0.0"}}}
    (nested / "node_modules" / ".package-lock.json").write_text(
        json.dumps(seeded), encoding="utf-8"
    )
    spike.must(tree, "add", "-A")
    root = tmp_path / "live"
    root.mkdir()
    why = lease_slim.needs_seed(root, tree, {})
    assert "sub/e2e" in why, why
    assert "@axe-core/playwright is locked but not installed" in why, why
    (nested / "node_modules" / ".package-lock.json").write_text(
        json.dumps({"packages": lock["packages"]}), encoding="utf-8"
    )
    assert lease_slim.needs_seed(root, tree, {}) == ""


@pytest.mark.parametrize("which", ["lock", "hidden"])
def test_needs_seed_treats_an_unreadable_lockfile_as_stale(tmp_path, which):
    """A seeded directory whose lockfile (or hidden lockfile) is malformed cannot be judged, which is exactly when a reseed repairs it: `needs_seed` names it instead of skipping it (review 7b7b88c6.1)."""
    tree = tmp_path / "tree"
    nested = tree / "sub" / "e2e"
    (nested / "node_modules").mkdir(parents=True)
    spike.must(tree, "init", "-q")
    good = json.dumps({"packages": {"node_modules/a": {"version": "1.0.0"}}})
    bad = "{not json"
    (nested / "package-lock.json").write_text(bad if which == "lock" else good, encoding="utf-8")
    (nested / "node_modules" / ".package-lock.json").write_text(
        bad if which == "hidden" else good, encoding="utf-8"
    )
    spike.must(tree, "add", "-A")
    root = tmp_path / "live"
    root.mkdir()
    why = lease_slim.needs_seed(root, tree, {})
    assert "sub/e2e" in why, why
    assert "unreadable" in why, why


def _gitlink_message(lease_id="d778be9d-1594", sub="private/account"):
    """The message `worktree_land_run._gitlink_message` writes."""
    return (
        "chore(account): land lease %s commits\n\nSubmodule %s landed 0123456789ab from lease %s.\n"
        % (lease_id, sub, lease_id)
    )


def test_never_by_a_gitlink_landing_commit_is_admitted_and_an_unrelated_chore_is_not(unlanded_tree):
    """The gitlink commit a land writes (subject and `Submodule ... landed ... from lease <id>.` body) carries no pick record, yet it is a landing; a plain `chore:` subject, the phrase outside the first line, the bare subject forged without the body, and a body naming another lease are not."""
    repo = unlanded_tree
    spike.write(repo.root / "gitlink", "x\n")
    spike.commit_all(repo.root, _gitlink_message())
    landing = spike.must(repo.root, "rev-parse", "HEAD")
    forged = [
        "chore: tidy",
        "chore: tidy\n\nchore(account): land lease d778be9d-1594 commits",
        "chore(account): land lease d778be9d-1594 commits",
        _gitlink_message().replace("from lease d778be9d-1594.", "from lease other-1."),
    ]
    for n, message in enumerate(forged):
        spike.write(repo.root / ("other%d" % n), "x\n")
        spike.commit_all(repo.root, message)
        other = spike.must(repo.root, "rev-parse", "HEAD")
        done = hold_until(repo, "--never", "--by", "commit:" + other[:12], "--reason", "superseded")
        assert done.returncode == 1, (message, done.stdout)
        assert "no landing" in done.stderr, done.stderr
    done = hold_until(repo, "--never", "--by", "commit:" + landing[:12], "--reason", "superseded")
    assert done.returncode == 0, done.stderr


def test_the_stop_hook_and_the_hold_command_share_one_landing_mark():
    """`wl_landclaim` holds the Stop hook's copy of `LANDED_MARK_RE`; a drift between the two admits a superseder in one place and refuses it in the other (review 85fa3e3d.2)."""
    hook = lease._hook_module("wl_landclaim")
    assert hook.LANDED_MARK_RE.pattern == lease.LANDED_MARK_RE.pattern
    assert hook.LANDED_MARK_RE.flags == lease.LANDED_MARK_RE.flags
    assert hook.LANDED_MARK_RE.search(_gitlink_message())
    assert not hook.LANDED_MARK_RE.search("chore: tidy")


def test_bb6_land_all_wires_the_judge_for_its_lease_and_session(
    landing, monkeypatch, capsys, stub_box_judge
):
    lease_commit(landing.tree, "chk.txt", CHECK_TRUE + "Land-Check: test -f chk.txt\n")
    rc, out, _seen = land_all_in_process(landing.repo, monkeypatch, capsys)
    assert rc == 0, out.out + out.err
    assert [(me, lid) for me, lid, _accepts in stub_box_judge] == [("feedface", LAND_ID)]
    # The accept rows themselves (a `Plan-Box: none` commit has none) are asserted in test_dev_worktree_land_run.py.
    assert isinstance(stub_box_judge[0][2], list)


def test_bb6_land_batch_wires_the_judge_per_green_lease_and_none_for_the_red_one(
    landing, monkeypatch, capsys, stub_box_judge
):
    lease_commit(landing.tree, "chk.txt", CHECK_TRUE + "Land-Check: test -f chk.txt\n")
    second_lease(landing.repo, "exit 3")
    rc, out, _seen = land_batch_in_process(
        landing.repo, monkeypatch, capsys, "--batch", LAND_ID, "ld2", "--all", "--me", "feedface"
    )
    assert rc == 1, out.out
    assert [(me, lid) for me, lid, _accepts in stub_box_judge] == [("feedface", LAND_ID)], (
        "the judge runs for the green lease alone, with this session's id"
    )


def _parallel_world(tmp_path, ids):
    return lease.World(
        root=tmp_path,
        tip="t",
        stores={},
        pins={},
        listed={},
        records={i: {"owner": "o-" + i} for i in ids},
        policy=None,
        holds={},
        items=[],
    )


def _patch_rows(monkeypatch, tmp_path, ids, facts_of):
    monkeypatch.setattr(lease, "_holding_checkout", lambda _root: None)
    monkeypatch.setattr(lease, "_main_checkout", lambda _root: tmp_path)
    monkeypatch.setattr(lease, "_read_world", lambda _root: _parallel_world(tmp_path, ids))
    monkeypatch.setattr(lease, "_holder_entries", lambda _root: [])
    monkeypatch.setattr(lease, "_place_problem", lambda *_a: "")
    monkeypatch.setattr(lease, "_lease_facts", facts_of)


def test_lease_rows_read_in_parallel_keep_sorted_order_and_each_lease_facts(monkeypatch, tmp_path):
    # Review 4b0a73b6.1: the 8-thread read of lease facts must give the same rows, in sorted order, as one after another; later ids finish first here, so an order bug shows.
    ids = ["lease-%02d" % i for i in range(20)]
    lock = __import__("threading").Lock()
    live = {"now": 0, "peak": 0}

    def facts_of(_world, lease_id, _path, _record):
        with lock:
            live["now"] += 1
            live["peak"] = max(live["peak"], live["now"])
        time.sleep(0.05 - int(lease_id[-2:]) * 0.002)
        with lock:
            live["now"] -= 1
        n = int(lease_id[-2:])
        return lease.Facts(
            repos={"console": {"dirty": n, "commits": ["c"] * n}}, problems=[], subs=[]
        )

    _patch_rows(monkeypatch, tmp_path, list(reversed(ids)), facts_of)
    rows = lease.lease_rows(tmp_path)
    assert [r["id"] for r in rows] == ids
    for r in rows:
        n = int(r["id"][-2:])
        assert r["dirty"] == n
        assert r["owner"] == "o-" + r["id"]
        assert r["unlanded"] == ({"console": ["c"] * n} if n else {})
    assert live["peak"] > 1  # the reads did overlap


def test_lease_rows_raise_a_worker_failure(monkeypatch, tmp_path):
    def facts_of(_world, lease_id, _path, _record):
        if lease_id == "lease-03":
            raise RuntimeError("git failed in lease-03")
        return lease.Facts(repos={}, problems=[], subs=[])

    _patch_rows(monkeypatch, tmp_path, ["lease-%02d" % i for i in range(6)], facts_of)
    with pytest.raises(RuntimeError, match="lease-03"):
        lease.lease_rows(tmp_path)


def test_lease_row_workers_follow_the_grant_with_a_floor_of_two():
    # Review 73570784.1: the width is the core grant, never under 2 (a zero or missing grant reads the host's cores).
    env = core_lease.ENV
    assert lease.lease_row_workers({env: "6"}) == 6
    assert lease.lease_row_workers({env: "1"}) == 2
    assert lease.lease_row_workers({}) == max(2, core_lease.granted_cores({}))
