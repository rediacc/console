"""`block_prose_style_edit` judges an edit by its path inside the tree it lands in, so a lease under `<main>/.claude/worktrees/<id>` is judged like the checkout it was cut from (worklist #63795af3).

THE DEFECT. The hook runs from the main checkout while a writer edits a lease, so the guard read `<main>/.claude/worktrees/<id>/private/renet/pkg/x/y.go` as the repo-relative path `.claude/worktrees/<id>/private/renet/pkg/x/y.go`. The gate's corpus entry `private/renet` in `exclude_dirs` names a directory at the repository root, so it never matched, and a Go comment the gate never scans was refused for R19 while `check_prose_style.py check` on the same file said "outside the prose corpus; not scanned". The same prefix also missed every baseline id, which is keyed on the repo-relative path.

A REAL LEASE, a real main checkout, and the real dispatcher entry (`dispatch.run_one`), with `hookio.repo_root` pointed at the scratch main so the lease path is the one shape the live hook sees from the main checkout. Nothing is created inside the live checkout.
"""

from __future__ import annotations

import json
import os
import subprocess

import pytest

from rediacc_hooks import dispatch, guards, hookio

STEM = "block_prose_style_edit"
GIT_ENV = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
}

# Three lines at one narrow width: the fixed-column signature R19 exists to refuse, in the comment syntax of a Go file.
NARROW = (
    "// This paragraph is hard-wrapped at a narrow column width for no\n"
    "// real reason and every line here sits close to the same length\n"
    "// which is the classic fixed-width wrap signature to look for.\n"
)
NARROW_MD = NARROW.replace("// ", "")
# The same words as ONE line, the form R19 admits.
WIDE_MD = (
    "This paragraph is wrapped at no column width at all and every word sits on one line, "
    "which is the form the style asks for.\n"
)
GO_FILE = "private/renet/pkg/x/y.go"


def _git(cwd, *args):
    env = {k: v for k, v in os.environ.items() if k not in ("GIT_DIR", "GIT_WORK_TREE")}
    env.update(GIT_ENV)
    return subprocess.run(
        ["git", *args], cwd=str(cwd), capture_output=True, text=True, check=True, env=env
    ).stdout.strip()


@pytest.fixture
def world(tmp_path, monkeypatch):
    """`(main, lease)`: a scratch main checkout wearing the live `.ci`, and a real linked tree of it under `.claude/worktrees/t`."""
    main = (tmp_path / "main").resolve()
    main.mkdir()
    _git(main, "init", "-q", "-b", "main")
    (main / ".gitignore").write_text(".claude/worktrees/\n.ci\n", encoding="utf-8")
    _git(main, "add", ".gitignore")
    _git(main, "commit", "-q", "--no-gpg-sign", "-m", "init")
    (main / ".ci").symlink_to(hookio.repo_root() / ".ci", target_is_directory=True)
    lease = main / ".claude" / "worktrees" / "t"
    _git(main, "worktree", "add", "-q", "--detach", str(lease))
    monkeypatch.setattr(hookio, "repo_root", lambda: main)
    return main, lease


def _verdict(path, text, cwd):
    """`(refused, stderr)` for an Edit of `path` carrying `text`, run through the guard the way the dispatcher runs it."""
    env = {k: v for k, v in os.environ.items() if k not in ("CLAUDE_PROJECT_DIR", "PROSE_STYLE")}
    payload = {
        "tool_name": "Edit",
        "cwd": str(cwd),
        "tool_input": {"file_path": str(path), "new_string": text},
    }
    rc, _out, err = dispatch.run_one(STEM, json.dumps(payload), env=env)
    assert rc in (hookio.ALLOW, hookio.DENY), (rc, err)
    return rc == hookio.DENY, err


def test_a_narrow_comment_in_a_submodule_go_file_of_a_lease_is_outside_the_corpus(world):
    _main, lease = world
    refused, err = _verdict(lease / GO_FILE, NARROW, lease)
    assert not refused, "a Go file under private/renet is outside the gate's corpus:\n%s" % err


def test_a_relative_path_typed_inside_the_lease_is_judged_the_same_way(world):
    _main, lease = world
    refused, err = _verdict(GO_FILE, NARROW, lease)
    assert not refused, err


def test_the_same_paragraph_in_a_corpus_file_of_the_lease_is_still_refused(world):
    _main, lease = world
    refused, err = _verdict(lease / "docs" / "probe.md", NARROW_MD, lease)
    assert refused, "a lease edit must not become an unexamined edit"
    assert "\ndocs/probe.md\n" in err, "the refusal names the path inside the lease:\n%s" % err
    assert ".claude/worktrees" not in err


def test_good_prose_in_a_corpus_file_of_the_lease_is_admitted(world):
    _main, lease = world
    refused, err = _verdict(lease / "docs" / "probe.md", WIDE_MD, lease)
    assert not refused, err


def test_a_not_yet_created_directory_of_the_lease_is_judged_in_the_lease(world):
    _main, lease = world
    assert not (lease / "private" / "renet" / "pkg" / "new").exists()
    refused, err = _verdict(lease / "private" / "renet" / "pkg" / "new" / "y.go", NARROW, lease)
    assert not refused, err
    refused, err = _verdict(lease / "docs" / "new" / "probe.md", NARROW_MD, lease)
    assert refused, err


def test_the_main_checkout_reads_as_before(world):
    main, _lease = world
    refused, err = _verdict(main / GO_FILE, NARROW, main)
    assert not refused, err
    refused, err = _verdict(main / "docs" / "probe.md", NARROW_MD, main)
    assert refused, err


def test_a_directory_that_is_not_a_linked_tree_keeps_its_path_as_typed(world):
    """The holder in the path is not the test: `lease_root` asks git, so a plain directory at the same place is no lease."""
    main, _lease = world
    fake = main / ".claude" / "worktrees" / "plain"
    fake.mkdir()
    module = guards.load(STEM)
    assert module._relative(main, str(fake / "docs" / "probe.md"), str(fake)) == (
        ".claude/worktrees/plain/docs/probe.md"
    )


def test_relative_reads_the_path_inside_the_lease(world):
    main, lease = world
    module = guards.load(STEM)
    assert module._relative(main, str(lease / GO_FILE), str(lease)) == GO_FILE
    assert module._relative(main, str(main / GO_FILE), str(main)) == GO_FILE
    assert module._relative(main, "docs/probe.md", str(lease)) == "docs/probe.md"
    assert module._relative(main, "/tmp/outside-the-tree.md", str(main)).startswith("..")


@pytest.mark.parametrize(
    "rel",
    [
        "docs/probe.md",
        "private/renet/pkg/x/y.go",
        "private/account/src/a.ts",
        "private/ai-lab/src/a.py",
        "packages/www/src/probe.md",
        "packages/app/dist/a.ts",
        ".ci/rediacc_ci/build/a.py",
        ".ci/config/rules.json",
        ".ci/config/notes.txt",
        "scripts/probe.sh",
        "src/data.json",
        "README",
    ],
)
def test_the_guard_scope_is_the_gate_corpus(rel):
    """One predicate: the guard asks the engine's `admitted`, the question `check_prose_style.py check <path>` answers, rather than keeping a second copy of `include` and `exclude_dirs`."""
    module = guards.load(STEM)
    root = hookio.repo_root()
    engine = module._engine(root)
    globals_, _rules = engine.load_rules_file(root)
    assert module._in_scope(engine, globals_, rel) == engine.admitted(rel, globals_), rel


def test_an_empty_include_admits_nothing_as_in_the_gate():
    """The one input on which the old copy and the engine disagreed: no `include` pattern at all."""
    module = guards.load(STEM)
    engine = module._engine(hookio.repo_root())
    assert engine.admitted("docs/probe.md", {"include": [], "exclude_dirs": []}) is False
    assert module._in_scope(engine, {"include": [], "exclude_dirs": []}, "docs/probe.md") is False
