"""A review record and the security ledger land in the main checkout, never in a lease tree (PR-TASK a43284ad, measured 2026-12-19).

THE DEFECT. A lease is a linked tree at `<main>/.claude/worktrees/<id>` that never commits `agent/**` (`block_lease_boundary`). `wl_review.py` and `wl_reviewsec.py` took their root from the copy of the file that ran (`CONSOLE_ROOT = HERE.parents[2]`) and from the cwd, so a `--run` typed in lease agent-a16795fe912a4c49c, from the lease's own copy, wrote `agent/reviews/1121-1/9cfa34e9...md` and a 255-row `agent/ledgers/review-security.jsonl` under the lease. `./run.sh worktree refresh` then refused the lease as dirty.

THE WORLD. A fixture main checkout on a branch, holding the real security checklist and one committed review record with a `security` finding a person closed `not-a-bug` (so a learning pass has a row to write), and a real detached linked tree at `<main>/.claude/worktrees/agent-x` with one commit of its own: the layout `wl_core.lease_main` recognises. Every writer is driven from the lease, and each case asserts the lease stays clean and the record lands in the main checkout.

THE CONTROLS. The main checkout, a plain directory and a non-linked repository at a lease-shaped path each answer themselves.
"""

from __future__ import annotations

import json
import pathlib
import shutil
import subprocess

import pytest

from rediacc_hooks.tests import wlfix

R = wlfix.import_wl("wl_review")
S = wlfix.import_wl("wl_reviewsec")

DEV = "0101-2"
ISO = "2026-12-19T10:00:00Z"
NAB = "not-a-bug | src/app.py:3 the value is a public digest, not a secret | 1234abcd %s" % ISO
GIT_ENV = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
}
STRIP = ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "COMMIT_REVIEW_CHILD", "STOPHOOK_CHILD")


@pytest.fixture(autouse=True)
def env(monkeypatch, tmp_path):
    for key in STRIP:
        monkeypatch.delenv(key, raising=False)
    for key, value in GIT_ENV.items():
        monkeypatch.setenv(key, value)
    scratch = tmp_path / "tmp"
    scratch.mkdir()
    monkeypatch.setenv("TMPDIR", str(scratch))
    # The commit_policy module is cached per process from the file's own tree: load it before any case points CONSOLE_ROOT at a fixture that holds none.
    R._policy()


def _git(cwd, *args):
    return subprocess.run(
        ["git", "-c", "core.hooksPath=/dev/null", *args],
        cwd=str(cwd),
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()


def _commit(tree, name, text):
    path = tree / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    _git(tree, "add", "--", name)
    _git(tree, "commit", "-q", "--no-gpg-sign", "-m", "feat: %s" % name)
    return _git(tree, "rev-parse", "HEAD")


def _security_record(main):
    """A committed findings record holding one `security` finding a person closed not-a-bug: the learner turns it into an fp-note row."""
    sha = "f" * 40
    finding = R.Finding(
        id="%s.1" % sha[:8],
        severity="low",
        file="src/app.py",
        line=3,
        anchor="in-diff",
        claim="the value printed here is a secret.",
        resolution=NAB,
        klass="security",
    )
    review = R.Review(
        sha=sha,
        subject="s",
        branch=DEV,
        reviewed_at=ISO,
        model="m",
        verdict="findings",
        findings=[finding],
    )
    path = R.review_path(main, DEV, sha)
    R.write_atomic(path, R.render(review))
    _git(main, "add", "--", str(path.relative_to(main)))
    _git(main, "commit", "-q", "--no-gpg-sign", "-m", "chore(reviews): record")


@pytest.fixture
def world(tmp_path):
    """(main checkout, lease tree, the lease's own commit)."""
    main = (tmp_path / "console").resolve()
    main.mkdir()
    _git(main, "init", "-q", "-b", DEV)
    (main / ".gitignore").write_text(".claude/worktrees/\n", encoding="utf-8")
    _git(main, "add", "--", ".gitignore")
    checklist = main / S.CONFIG_REL
    checklist.parent.mkdir(parents=True)
    shutil.copyfile(pathlib.Path(S.CONSOLE_ROOT) / S.CONFIG_REL, checklist)
    _git(main, "add", "--", S.CONFIG_REL)
    _commit(main, "seed.txt", "seed\n")
    _security_record(main)
    lease = main / ".claude" / "worktrees" / "agent-x"
    _git(main, "worktree", "add", "-q", "--detach", str(lease), "HEAD")
    sha = _commit(lease, "src/app.py", "a = 1\n")
    return main, lease, sha


def _clean(*_a):
    return {"verdict": "clean", "findings": [], "labels": None}, ""


def _lease_dirt(lease):
    return _git(lease, "status", "--porcelain", "--untracked-files=all")


def _ledger_shas(main):
    reviews, _bad = R.read_ledger(R.ledger_path(main, DEV))
    return [r.sha for r in reviews]


def _security_rows(root):
    path = pathlib.Path(root) / S.LEDGER_REL
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


# ---- the roots


def test_a_lease_tree_answers_its_main_checkout(world):
    main, lease, _sha = world
    assert R.records_root(lease) == main
    assert S.store_root(lease) == main


def test_control_the_main_checkout_and_a_plain_directory_answer_themselves(world, tmp_path):
    main, _lease, _sha = world
    assert R.records_root(main) == main
    plain = tmp_path / "plain"
    plain.mkdir()
    assert R.records_root(plain) == plain
    assert S.store_root(plain) == plain


def test_control_a_repository_at_a_lease_shaped_path_is_no_lease(world):
    """A repository of its own at `.claude/worktrees/<id>` shares no common dir with the checkout above it, so it keeps its own root."""
    main, _lease, _sha = world
    other = main / ".claude" / "worktrees" / "own-repo"
    other.mkdir(parents=True)
    _git(other, "init", "-q", "-b", "x")
    assert R.records_root(other) == other


def test_review_root_from_the_lease_copy_typed_in_the_lease_is_the_main_checkout(
    world, monkeypatch
):
    main, lease, _sha = world
    monkeypatch.chdir(lease)
    assert R.review_root(lease) == main
    assert R.review_root(main, cwd=str(lease)) == main


# ---- the writers, driven from the lease


def test_run_from_the_lease_copy_records_in_the_main_checkout(world, monkeypatch, capsys):
    """The 2026-12-17 shape: the lease's own copy of wl_review.py, `--run <sha> --branch <branch>` typed in the lease. The record and the security ledger land in the main checkout, and the lease stays clean."""
    main, lease, sha = world
    monkeypatch.setattr(R, "CONSOLE_ROOT", lease)
    monkeypatch.setattr(S, "CONSOLE_ROOT", lease)
    monkeypatch.setattr(R, "claude_reviewer", _clean)
    monkeypatch.chdir(lease)
    assert R.main(["--run", sha, "--branch", DEV, "--repo", "console"]) == 0
    out = capsys.readouterr().out
    assert str(R.ledger_path(main, DEV)) in out, out
    assert _lease_dirt(lease) == "", "a record landed in the lease"
    assert not (lease / R.REVIEWS_REL / DEV / R.LEDGER_NAME).exists()
    assert not (lease / S.LEDGER_REL).exists()
    assert sha in _ledger_shas(main)
    rows = _security_rows(main)
    assert any(r["type"] == "fp-note" for r in rows), rows
    assert (main / S.CACHE_REL / "stamp.json").exists()


def test_an_explicit_root_naming_the_lease_records_in_the_main_checkout(world, monkeypatch):
    """`--root <lease>`, the form spawn_detached hands the detached child, is the main checkout too."""
    main, lease, sha = world
    monkeypatch.setattr(R, "claude_reviewer", _clean)
    monkeypatch.chdir(lease)
    assert R.main(["--run", sha, "--branch", DEV, "--root", str(lease)]) == 0
    assert _lease_dirt(lease) == ""
    assert sha in _ledger_shas(main)


def test_run_review_handed_the_lease_records_in_the_main_checkout(world):
    main, lease, sha = world
    path = R.run_review(lease, "console", sha, DEV, reviewer=_clean, log=lambda _m: None)
    assert path == R.ledger_path(main, DEV)
    assert _lease_dirt(lease) == ""
    assert sha in _ledger_shas(main)


def test_the_review_run_verb_handed_the_lease_records_in_the_main_checkout(world, monkeypatch):
    main, lease, sha = world
    monkeypatch.setattr(R, "claude_reviewer", _clean)
    rc, text = R.verb("--review-run", "1234abcd", [sha], lease, dict, branch=DEV)
    assert rc == 0, text
    assert _lease_dirt(lease) == ""
    assert sha in _ledger_shas(main)


def test_control_run_review_in_the_main_checkout_records_there(world):
    main, lease, _sha = world
    sha = _commit(main, "b.txt", "b\n")
    path = R.run_review(main, "console", sha, DEV, reviewer=_clean, log=lambda _m: None)
    assert path == R.ledger_path(main, DEV)
    assert _lease_dirt(lease) == ""


def test_the_security_learner_handed_the_lease_writes_the_main_ledger(world):
    main, lease, _sha = world
    summary = S.maybe_learn(lease, log=lambda _m: None)
    assert summary is not None
    assert summary["new"], summary
    assert _lease_dirt(lease) == "", "the learner wrote under the lease"
    assert not (lease / S.LEDGER_REL).exists()
    assert not (lease / S.CACHE_REL).exists()
    assert _security_rows(main) == summary["new"]
    assert (main / S.CACHE_REL / "stamp.json").exists()


def test_the_security_cli_from_the_lease_copy_writes_the_main_ledger(world, monkeypatch, capsys):
    main, lease, _sha = world
    monkeypatch.setattr(S, "CONSOLE_ROOT", lease)
    assert S.main(["--learn", "--write"]) == 0
    capsys.readouterr()
    assert _lease_dirt(lease) == ""
    assert any(r["type"] == "fp-note" for r in _security_rows(main))
    assert S.main(["--status"]) == 0
    assert "active learned row" in capsys.readouterr().out


def test_the_security_render_from_the_lease_reads_the_main_ledger(world):
    """The learned layer is read where it is written: a render handed the lease sees the main checkout's notes."""
    main, lease, _sha = world
    S.learn(main, write=True, log=lambda _m: None)
    text = S.security_text(lease, ["src/app.py"], log=lambda _m: None)
    assert "refuted before" in text, text
