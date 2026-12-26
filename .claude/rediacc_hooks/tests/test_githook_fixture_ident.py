"""The `commit-msg` identity refusal (PR-TASK 29d3123a): `githooks.fixture_ident_refusal`.

A commit authored or committed under the reserved `.invalid` domain is refused in the checkout's own repositories and passes in a fixture repository. Two facts tell them apart, and both must hold for a refusal: the commit's common git directory is the one of the checkout the hook file lives in (or below it), and the repository names a remote that leaves the machine.

Real `git commit` runs. `checkout` is a throwaway console that carries a COPY of the hook files at `.claude/rediacc_hooks/` and an `origin` on another host (never contacted), so the hook's own checkout is that console and a commit there is a real one to it; `fixture` is a repository elsewhere hooked to the same copy.

THE CONTROLS are the two fixture shapes: the same hook and identity with a store that is not the checkout's (test_a_fixture_repository_keeps_its_fixture_identity), and the checkout itself with no remote that leaves the machine (test_a_self_hosted_fixture_without_a_remote_keeps_its_fixture_identity). Both commits land.
"""

from __future__ import annotations

import os
import pathlib
import shutil
import subprocess

import pytest

REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]
HOOKS = REPO_ROOT / ".claude" / "rediacc_hooks"
FIXTURE = "spike@example.invalid"
PERSON = "dev@rediacc.test"
REMOTE = "https://git.example.test/org/console.git"
BASE_ENV = {
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
    "GIT_CONFIG_COUNT": "1",
    "GIT_CONFIG_KEY_0": "protocol.file.allow",
    "GIT_CONFIG_VALUE_0": "always",
}


def _env(author: str, committer: str) -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.pop("COMMIT_POLICY_OK", None)
    env.update(BASE_ENV)
    env.update(
        GIT_AUTHOR_NAME="a",
        GIT_AUTHOR_EMAIL=author,
        GIT_COMMITTER_NAME="c",
        GIT_COMMITTER_EMAIL=committer,
    )
    return env


def _git(cwd, *args, author=PERSON, committer=PERSON, check=True):
    return subprocess.run(
        ["git", "-C", str(cwd), *args],
        capture_output=True,
        text=True,
        check=check,
        env=_env(author, committer),
    )


def _seeded(path: pathlib.Path) -> pathlib.Path:
    path.mkdir(parents=True)
    _git(path, "init", "-q", "-b", "0101-1")
    _git(path, "commit", "-q", "--allow-empty", "-m", "chore: seed")
    return path


def _commit(repo, subject="chore: tidy", **who):
    (pathlib.Path(repo) / "x.txt").write_text(subject + "\n", encoding="utf-8")
    _git(repo, "add", "--", "x.txt")
    return _git(repo, "commit", "-q", "-m", subject + "\n", check=False, **who)


def _count(repo) -> str:
    return _git(repo, "rev-list", "--count", "HEAD").stdout.strip()


@pytest.fixture
def checkout(tmp_path):
    """A console whose `.claude/rediacc_hooks/` is a copy of the live one and whose `core.hooksPath` is that copy's `git/`."""
    root = _seeded(tmp_path / "console")
    shutil.copytree(
        HOOKS,
        root / ".claude" / "rediacc_hooks",
        ignore=shutil.ignore_patterns("tests", "__pycache__", "*.pyc"),
    )
    # The rest of `commit-msg` reads these from the hook's own checkout.
    for rel in (".ci/rediacc_ci/release/release_notes.py", ".ci/config/release-notes.json"):
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(REPO_ROOT / rel, root / rel)
    _git(root, "config", "core.hooksPath", str(root / ".claude" / "rediacc_hooks" / "git"))
    _git(root, "remote", "add", "origin", REMOTE)
    return root


@pytest.fixture
def fixture(tmp_path, checkout):
    """A repository outside the checkout's store, hooked to the checkout's hook copy, with the same remote."""
    repo = _seeded(tmp_path / "fixture")
    _git(repo, "remote", "add", "origin", REMOTE)
    _git(repo, "config", "core.hooksPath", str(checkout / ".claude" / "rediacc_hooks" / "git"))
    return repo


def test_a_fixture_author_in_the_checkout_is_refused(checkout):
    done = _commit(checkout, author=FIXTURE)
    assert done.returncode != 0
    assert "author is <%s>" % FIXTURE in done.stderr
    assert "committer" not in done.stderr.split("fixture's identity")[0]
    assert _count(checkout) == "1"


def test_a_fixture_committer_in_the_checkout_is_refused(checkout):
    done = _commit(checkout, committer=FIXTURE)
    assert done.returncode != 0
    assert "committer is <%s>" % FIXTURE in done.stderr
    assert _count(checkout) == "1"


def test_an_author_flag_naming_a_fixture_is_refused(checkout):
    (checkout / "x.txt").write_text("x\n", encoding="utf-8")
    _git(checkout, "add", "--", "x.txt")
    done = _git(
        checkout, "commit", "-q", "-m", "chore: tidy\n", "--author=s <%s>" % FIXTURE, check=False
    )
    assert done.returncode != 0
    assert "author is <%s>" % FIXTURE in done.stderr
    assert _count(checkout) == "1"


def test_a_person_commits_in_the_checkout(checkout):
    done = _commit(checkout)
    assert done.returncode == 0, done.stderr
    assert _git(checkout, "log", "-1", "--format=%ae %ce").stdout.strip() == "%s %s" % (
        PERSON,
        PERSON,
    )


def test_a_linked_tree_of_the_checkout_is_refused(checkout, tmp_path):
    """A lease is a linked tree: its common git directory is the checkout's own."""
    tree = tmp_path / "linked"
    _git(checkout, "worktree", "add", "-q", "--detach", str(tree))
    done = _commit(tree, author=FIXTURE, committer=FIXTURE)
    assert done.returncode != 0
    assert "author is <%s> and committer is <%s>" % (FIXTURE, FIXTURE) in done.stderr
    assert _count(tree) == "1"


def test_a_submodule_of_the_checkout_is_refused(checkout, tmp_path):
    """A submodule's store is `<checkout>/.git/modules/<path>`, below the checkout's own."""
    origin = _seeded(tmp_path / "origin")
    _git(checkout, "submodule", "add", "-q", str(origin), "private/account")
    sub = checkout / "private" / "account"
    _git(sub, "config", "core.hooksPath", str(checkout / ".claude" / "rediacc_hooks" / "git"))
    assert _commit(sub, "chore: local origin", author=FIXTURE).returncode == 0
    _git(sub, "remote", "set-url", "origin", "git@git.example.test:org/account.git")
    done = _commit(sub, author=FIXTURE)
    assert done.returncode != 0
    assert "author is <%s>" % FIXTURE in done.stderr
    assert _count(sub) == "2"


def test_a_fixture_repository_keeps_its_fixture_identity(fixture):
    done = _commit(fixture, author=FIXTURE, committer=FIXTURE)
    assert done.returncode == 0, done.stderr
    assert _git(fixture, "log", "-1", "--format=%ae").stdout.strip() == FIXTURE


def test_a_self_hosted_fixture_without_a_remote_keeps_its_fixture_identity(checkout, tmp_path):
    """A full console copy a test builds carries its own hooks and no remote on another host (`World` in test_githook_gen_docs.py); a local path is not one."""
    for url in (None, str(tmp_path / "elsewhere.git"), "file://" + str(tmp_path / "elsewhere.git")):
        _git(checkout, "remote", "remove", "origin", check=False)
        if url:
            _git(checkout, "remote", "add", "origin", url)
        done = _commit(checkout, "chore: %s" % url, author=FIXTURE, committer=FIXTURE)
        assert done.returncode == 0, done.stderr
    assert _count(checkout) == "4"


def test_a_conflicted_pick_keeps_the_picked_author_and_judges_the_committer(checkout):
    """History already authored by the fixture is not stranded mid-pick; the committer of the new commit is still judged."""
    _git(checkout, "config", "core.hooksPath", "/dev/null")
    _git(checkout, "switch", "-q", "-c", "side")
    assert _commit(checkout, "chore: side", author=FIXTURE).returncode == 0
    _git(checkout, "switch", "-q", "0101-1")
    assert _commit(checkout, "chore: main").returncode == 0
    _git(checkout, "config", "core.hooksPath", str(checkout / ".claude" / "rediacc_hooks" / "git"))
    assert _git(checkout, "cherry-pick", "side", check=False).returncode != 0
    (checkout / "x.txt").write_text("resolved\n", encoding="utf-8")
    _git(checkout, "add", "--", "x.txt")
    refused = _git(checkout, "commit", "-q", "--no-edit", committer=FIXTURE, check=False)
    assert refused.returncode != 0
    assert "committer is <%s>" % FIXTURE in refused.stderr
    assert "author is" not in refused.stderr
    done = _git(checkout, "commit", "-q", "--no-edit", check=False)
    assert done.returncode == 0, done.stderr
    assert _git(checkout, "log", "-1", "--format=%ae %ce").stdout.strip() == "%s %s" % (
        FIXTURE,
        PERSON,
    )
