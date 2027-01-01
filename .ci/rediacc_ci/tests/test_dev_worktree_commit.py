"""`./run.sh worktree commit --msg <file> -- <paths>` in throwaway repositories (PLAN-landing-all WC1)."""

from __future__ import annotations

import contextlib
import io
import os
import pathlib
import subprocess
import sys
import tempfile
import types

import pytest

from rediacc_ci import log, paths
from rediacc_ci.dev import worktree_commit as wc
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_spike as spike
from rediacc_ci.tests.test_dev_worktree_lease import (
    HOOKS,
    SUB,
    TRAILERS,
    _hermetic,
    age_record,
    make_repo,
    real_hooks,
)


@pytest.fixture(scope="module", autouse=True)
def hermetic_git(tmp_path_factory):
    patch = pytest.MonkeyPatch()
    _hermetic(patch, tmp_path_factory)
    yield
    patch.undo()


@pytest.fixture
def leased(tmp_path, monkeypatch):
    monkeypatch.setattr(lease, "_run_seed", lambda *_args: None)
    monkeypatch.setattr(lease, "_verify", lambda *_args: None)
    repo = make_repo(tmp_path.resolve())
    tree = pathlib.Path(lease.make_lease(repo.root, name="w"))
    age_record(repo.root, "w")
    real_hooks(repo)
    return repo, tree


def run_commit(cwd, *args, stdin=""):
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.dev.worktree", "commit", *args],
        cwd=str(cwd),
        env={**os.environ, "PYTHONPATH": str(paths.CI_DIR)},
        input=stdin,
        capture_output=True,
        text=True,
        check=False,
    )


def message(tree, body, name="msg.txt"):
    """`body` written where the verb admits a message file: the tree's own `<git dir>/lease-msg/`."""
    path = (
        pathlib.Path(spike.must(tree, "rev-parse", "--absolute-git-dir")) / wc.LEASE_MSG_DIR / name
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body, encoding="utf-8")
    return str(path)


def test_commit_in_a_lease_commits_exactly_the_named_paths(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    spike.write(tree / "b.txt", "b\n")
    msg = message(tree, "feat: add a.txt\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "a.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "show", "--name-only", "--format=", "HEAD") == "a.txt"
    assert spike.must(tree, "status", "--porcelain") == "?? b.txt"


def test_commit_keeps_every_commit_hook_so_a_missing_plan_box_is_refused(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    before = spike.must(tree, "rev-parse", "HEAD")
    msg = message(tree, "feat: a\n\nPR-TASK: 1f877343\n")
    result = run_commit(tree, "--msg", msg, "--", "a.txt")
    assert result.returncode != 0
    assert "Plan-Box" in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before


def test_commit_outside_a_lease_refuses_and_writes_nothing(tmp_path):
    repo = make_repo(tmp_path.resolve())
    spike.write(repo.root / "a.txt", "a\n")
    before = spike.must(repo.root, "rev-parse", "HEAD")
    msg = message(repo.root, "feat: a\n\n%s" % TRAILERS)
    result = run_commit(repo.root, "--msg", msg, "--", "a.txt")
    assert result.returncode == 1
    assert "no lease tree" in result.stderr
    assert spike.must(repo.root, "rev-parse", "HEAD") == before
    assert spike.must(repo.root, "status", "--porcelain") == "?? a.txt"


def test_commit_with_no_paths_refuses_and_stages_nothing(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    msg = message(tree, "feat: a\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg)
    assert result.returncode == 1
    assert "paths" in result.stderr
    assert spike.must(tree, "status", "--porcelain") == "?? a.txt"


def test_commit_with_a_missing_message_file_refuses_and_stages_nothing(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    absent = pathlib.Path(message(tree, "x\n")).with_name("absent.txt")
    result = run_commit(tree, "--msg", str(absent), "--", "a.txt")
    assert result.returncode == 1
    assert "does not exist" in result.stderr
    assert spike.must(tree, "status", "--porcelain") == "?? a.txt"


IDENTITY_ENV = ("GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL")


def test_commit_author_and_committer_are_the_configured_identity(leased, monkeypatch):
    """With no identity in the environment the commit carries `user.email`, never the fixture helper's `spike@example.invalid` (PR-TASK 29d3123a: 79 of 400 commits on 1121-1 carried it)."""
    repo, tree = leased
    spike.must(repo.root, "config", "user.name", "Dev Person")
    spike.must(repo.root, "config", "user.email", "dev@rediacc.test")
    for key in IDENTITY_ENV:
        monkeypatch.delenv(key, raising=False)
    spike.write(tree / "a.txt", "a\n")
    msg = message(tree, "feat: add a.txt\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "a.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "log", "-1", "--format=%an <%ae> / %cn <%ce>") == (
        "Dev Person <dev@rediacc.test> / Dev Person <dev@rediacc.test>"
    )


def test_commit_keeps_an_identity_the_environment_sets(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    msg = message(tree, "feat: add a.txt\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "a.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "log", "-1", "--format=%ae %ce") == "t@example.test t@example.test"


def test_commit_step_that_times_out_is_a_refusal_not_a_traceback(leased, monkeypatch, capsys):
    _repo, tree = leased
    monkeypatch.chdir(tree)

    def hang(*_args, **_kwargs):
        raise subprocess.TimeoutExpired(cmd="git", timeout=1)

    monkeypatch.setattr(
        wc.spike, "load_commit_policy", lambda: types.SimpleNamespace(lease_root=lambda _cwd: True)
    )
    monkeypatch.setattr(subprocess, "run", hang)
    monkeypatch.setattr(sys, "stdin", io.StringIO("feat: x\n"))
    (tree / "f.txt").write_text("x", encoding="utf-8")
    code = wc.cmd_commit(["--msg", "-", "--", "f.txt"])
    assert code == 1
    err = capsys.readouterr().err
    assert "timed out" in err
    # The add timed out first here, so no commit can exist yet and no warning is owed.
    assert "may already have written" not in err


def test_commit_timeout_after_the_add_warns_the_commit_may_exist(leased, monkeypatch, capsys):
    """The commit step is killed after git may have written the commit: a retry could make a second one, so the message says to read the log first."""
    _repo, tree = leased
    monkeypatch.chdir(tree)
    seen = []

    def run(argv, **_kwargs):
        seen.append(argv[1])
        if argv[1] == "commit":
            raise subprocess.TimeoutExpired(cmd="git", timeout=1)
        return subprocess.CompletedProcess(argv, 0, "", "")

    monkeypatch.setattr(
        wc.spike, "load_commit_policy", lambda: types.SimpleNamespace(lease_root=lambda _cwd: True)
    )
    monkeypatch.setattr(subprocess, "run", run)
    monkeypatch.setattr(sys, "stdin", io.StringIO("feat: x\n"))
    code = wc.cmd_commit(["--msg", "-", "--", "f.txt"])
    assert code == 1
    assert [v for v in seen if v != "ls-files"][:2] == ["add", "commit"]
    assert "may already have written" in capsys.readouterr().err


def test_commit_of_a_git_rm_deleted_path_goes_through_and_stages_nothing_unnamed(leased):
    _repo, tree = leased
    spike.write(tree / "gone.txt", "g\n")
    spike.write(tree / "keep.txt", "k\n")
    seed = message(tree, "feat: seed gone.txt\n\n%s" % TRAILERS)
    assert run_commit(tree, "--msg", seed, "--", "gone.txt", "keep.txt").returncode == 0
    spike.must(tree, "rm", "-q", "--", "gone.txt")
    spike.write(tree / "keep.txt", "changed\n")
    msg = message(tree, "chore: drop gone.txt\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "gone.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "show", "--name-status", "--format=", "HEAD") == "D\tgone.txt"
    assert spike.must(tree, "status", "--porcelain") == "M keep.txt"


def test_a_timeout_in_the_deletion_probe_is_a_clean_refusal(leased, monkeypatch, capsys):
    """The ls-files probe for a path absent from disk sits under the same timeout handling as add and commit."""
    _repo, tree = leased
    monkeypatch.chdir(tree)

    def hang(*_argv, **_kwargs):
        raise subprocess.TimeoutExpired(cmd="git", timeout=1)

    monkeypatch.setattr(
        wc.spike, "load_commit_policy", lambda: types.SimpleNamespace(lease_root=lambda _cwd: True)
    )
    monkeypatch.setattr(subprocess, "run", hang)
    monkeypatch.setattr(sys, "stdin", io.StringIO("feat: x\n"))
    code = wc.cmd_commit(["--msg", "-", "--", "absent.txt"])
    assert code == 1
    assert "refused: git ls-files timed out" in capsys.readouterr().err


def test_commit_of_a_path_deleted_without_git_rm_records_the_deletion(leased):
    _repo, tree = leased
    spike.write(tree / "gone.txt", "g\n")
    seed = message(tree, "feat: seed gone.txt\n\n%s" % TRAILERS)
    assert run_commit(tree, "--msg", seed, "--", "gone.txt").returncode == 0
    (tree / "gone.txt").unlink()
    msg = message(tree, "chore: drop gone.txt\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "gone.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "show", "--name-status", "--format=", "HEAD") == "D\tgone.txt"


# ---------------------------------------------------------------- the message is bound to the lease (PR-TASK 29d3123a)
# 9226677582 landed with another writer's message: every lease of a session shares one temp dir, and the verb took any path. Each refusal below has a silent control beside it.


def test_a_foreign_message_whose_owns_reported_names_other_dirs_is_refused(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    before = spike.must(tree, "rev-parse", "HEAD")
    msg = message(
        tree, "feat: other work\n\n%sOwns-Reported: packages/www/**, docs/x.md\n" % TRAILERS
    )
    result = run_commit(tree, "--msg", msg, "--", "a.txt")
    assert result.returncode != 0
    assert "does not describe its diff" in result.stderr
    assert "packages/www/**" in result.stderr
    assert "a.txt" in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before
    assert pathlib.Path(msg).is_file(), "a refused commit keeps its message file for the fix"


def test_control_an_owns_reported_glob_matching_the_staged_path_commits(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    msg = message(tree, "feat: other work\n\n%sOwns-Reported: packages/www/**, *.txt\n" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "a.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "show", "--name-only", "--format=", "HEAD") == "a.txt"


def test_a_message_naming_no_staged_path_and_no_owns_reported_is_refused(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    before = spike.must(tree, "rev-parse", "HEAD")
    result = run_commit(tree, "--msg", "-", "--", "a.txt", stdin="feat: unrelated\n\n%s" % TRAILERS)
    assert result.returncode != 0
    assert "no staged path's file name or parent directory" in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before


def test_control_a_message_naming_the_parent_directory_commits(leased):
    _repo, tree = leased
    spike.write(tree / "sub" / "deep" / "f.py", "x = 1\n")
    result = run_commit(
        tree, "--msg", "-", "--", "sub/deep/f.py", stdin="feat: touch deep\n\n%s" % TRAILERS
    )
    assert result.returncode == 0, result.stderr


NOTED_LINE = "landing-owned: doc-regions (CLAUDE.md) is regenerated by land --all\n"


def noted_hooks(repo, tmp_path):
    """The real hooks, with a pre-commit that first prints the landing-owned note a lease commit of a gen-docs input prints (#f7e17ee6), then runs the real one."""
    shim = tmp_path / "noted-hooks"
    shim.mkdir()
    for hook in HOOKS.iterdir():
        if hook.is_file() and os.access(hook, os.X_OK) and hook.name != "pre-commit":
            (shim / hook.name).symlink_to(hook)
    pre = shim / "pre-commit"
    pre.write_text(
        "#!/bin/sh\nprintf %%s '%s' >&2\nexec '%s' \"$@\"\n"
        % (NOTED_LINE.rstrip("\n") + "\n", HOOKS / "pre-commit"),
        encoding="utf-8",
    )
    pre.chmod(0o755)
    for checkout in (repo.root, repo.root / SUB):
        spike.must(checkout, "config", "core.hooksPath", str(shim))


def test_a_refusal_after_an_admitting_note_is_headlined_by_the_refusal(leased, tmp_path):
    """#f7e17ee6: a pre-commit note that admits printed before the commit-msg refusal, and the verb headlined the note, so a missing `Owns-Reported:` line read as a landing-owned refusal."""
    repo, tree = leased
    noted_hooks(repo, tmp_path)
    spike.write(tree / "a.txt", "a\n")
    before = spike.must(tree, "rev-parse", "HEAD")
    result = run_commit(tree, "--msg", "-", "--", "a.txt", stdin="feat: unrelated\n\n%s" % TRAILERS)
    assert result.returncode != 0
    assert spike.must(tree, "rev-parse", "HEAD") == before
    headline = next(line for line in result.stderr.splitlines() if "refused:" in line)
    assert "landing-owned" not in headline, result.stderr
    assert "an `Owns-Reported:` line naming its paths admits it" in headline, result.stderr
    assert "landing-owned: doc-regions" in result.stderr, "the note is still shown, below the cause"


def test_a_refusal_after_an_admitting_note_is_the_last_stderr_line(leased, tmp_path):
    """#9a13ef98: the cause was first but the admitted notes followed it, so `| tail -1` showed a landing-owned note for a refused commit."""
    repo, tree = leased
    noted_hooks(repo, tmp_path)
    spike.write(tree / "a.txt", "a\n")
    result = run_commit(tree, "--msg", "-", "--", "a.txt", stdin="feat: unrelated\n\n%s" % TRAILERS)
    assert result.returncode != 0
    last = result.stderr.strip().splitlines()[-1]
    assert "refused: " in last, result.stderr
    assert "an `Owns-Reported:` line naming its paths admits it" in last, result.stderr
    assert "landing-owned" not in last, result.stderr
    assert "landing-owned: doc-regions" in result.stderr, "the note is still shown, above the cause"
    assert "notes printed before the refusal:\n" in result.stderr, result.stderr
    assert "each admitted" not in result.stderr, result.stderr


def test_a_multi_line_refusal_ends_on_a_refused_line():
    """A reason of several lines is followed by one closing `refused:` line, so the outcome is the last line."""
    err = io.StringIO()
    with contextlib.redirect_stderr(err):
        log.refused("first cause\nsecond line\nthird line")
    last = err.getvalue().strip().splitlines()[-1]
    assert last.endswith("refused: first cause"), err.getvalue()


def test_control_the_noted_commit_with_owns_reported_commits(leased, tmp_path):
    repo, tree = leased
    noted_hooks(repo, tmp_path)
    spike.write(tree / "a.txt", "a\n")
    result = run_commit(
        tree,
        "--msg",
        "-",
        "--",
        "a.txt",
        stdin="feat: unrelated\n\n%sOwns-Reported: *.txt\n" % TRAILERS,
    )
    assert result.returncode == 0, result.stderr


def test_split_failure_separates_notes_from_the_cause():
    """Silent control: output with no commit-policy refusal line is all cause, and a refusal line first leaves no notes."""
    assert wc.split_failure("fatal: first\nsecond\n") == ("", "fatal: first\nsecond")
    assert wc.split_failure("commit-policy: note: x\nfatal: y\n") == (
        "",
        "commit-policy: note: x\nfatal: y",
    )
    assert wc.split_failure("landing-owned: a\ncommit-policy: refused\nmore\n") == (
        "landing-owned: a",
        "commit-policy: refused\nmore",
    )


def test_a_message_path_in_var_tmp_is_refused_with_the_allowed_forms(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    fd, shared = tempfile.mkstemp(dir="/var/tmp", suffix=".txt")
    os.close(fd)
    try:
        pathlib.Path(shared).write_text("feat: add a.txt\n\n%s" % TRAILERS, encoding="utf-8")
        result = run_commit(tree, "--msg", shared, "--", "a.txt")
    finally:
        os.unlink(shared)
    assert result.returncode == 1
    assert "--msg -" in result.stderr
    assert "lease-msg/<name>" in result.stderr
    assert spike.must(tree, "status", "--porcelain") == "?? a.txt", "nothing is staged"


def test_a_symlink_in_lease_msg_is_refused(leased, tmp_path):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    outside = tmp_path / "outside.txt"
    outside.write_text("feat: add a.txt\n\n%s" % TRAILERS, encoding="utf-8")
    link = pathlib.Path(message(tree, "x\n")).with_name("link.txt")
    link.symlink_to(outside)
    result = run_commit(tree, "--msg", str(link), "--", "a.txt")
    assert result.returncode == 1
    assert "lease-msg/<name>" in result.stderr
    assert spike.must(tree, "status", "--porcelain") == "?? a.txt"


def test_a_dotdot_path_leaving_lease_msg_is_refused(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    inside = pathlib.Path(message(tree, "feat: add a.txt\n\n%s" % TRAILERS))
    escaped = inside.parent.parent / "escaped.txt"
    escaped.write_text(inside.read_text(encoding="utf-8"), encoding="utf-8")
    result = run_commit(tree, "--msg", str(inside.parent / ".." / "escaped.txt"), "--", "a.txt")
    assert result.returncode == 1
    assert "lease-msg/<name>" in result.stderr
    assert spike.must(tree, "status", "--porcelain") == "?? a.txt"


def test_control_a_message_on_stdin_commits(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    result = run_commit(tree, "--msg", "-", "--", "a.txt", stdin="feat: add a.txt\n\n%s" % TRAILERS)
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "log", "-1", "--format=%s") == "feat: add a.txt"


def test_an_empty_stdin_message_is_refused(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    result = run_commit(tree, "--msg", "-", "--", "a.txt", stdin="")
    assert result.returncode == 1
    assert "empty message" in result.stderr
    assert spike.must(tree, "status", "--porcelain") == "?? a.txt"


def test_a_lease_msg_file_commits_and_is_removed_after_success(leased):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    msg = message(tree, "feat: add a.txt\n\n%s" % TRAILERS, name="w1.txt")
    result = run_commit(tree, "--msg", msg, "--", "a.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "log", "-1", "--format=%s") == "feat: add a.txt"
    assert not pathlib.Path(msg).exists()


def test_commit_of_a_submodule_path_lands_in_the_submodule_not_the_gitlink(leased):
    _repo, tree = leased
    spike.write(tree / SUB / "s.txt", "s\n")
    gitlink = spike.must(tree, "rev-parse", "HEAD:%s" % SUB)
    console_head = spike.must(tree, "rev-parse", "HEAD")
    sub_before = spike.must(tree / SUB, "rev-parse", "HEAD")
    msg = message(tree, "feat: add s.txt\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "%s/s.txt" % SUB)
    assert result.returncode == 0, result.stderr
    assert spike.must(tree / SUB, "rev-parse", "HEAD") != sub_before
    assert spike.must(tree / SUB, "show", "--name-only", "--format=", "HEAD") == "s.txt"
    assert spike.must(tree, "rev-parse", "HEAD") == console_head, "the console is not committed"
    assert spike.must(tree, "rev-parse", "HEAD:%s" % SUB) == gitlink, "the gitlink is untouched"
    assert len(result.stdout.strip().splitlines()) == 1


def test_commit_of_mixed_paths_makes_one_commit_per_repository(leased):
    _repo, tree = leased
    spike.write(tree / SUB / "s.txt", "s\n")
    spike.write(tree / "a.txt", "a\n")
    sub_before = spike.must(tree / SUB, "rev-parse", "HEAD")
    msg = message(tree, "feat: add a.txt and s.txt\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "a.txt", "%s/s.txt" % SUB)
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "show", "--name-only", "--format=", "HEAD") == "a.txt"
    assert spike.must(tree / SUB, "show", "--name-only", "--format=", "HEAD") == "s.txt"
    assert spike.must(tree / SUB, "rev-parse", "HEAD") != sub_before
    lines = result.stdout.strip().splitlines()
    assert len(lines) == 2
    assert lines[0].startswith(SUB)
    assert lines[1].startswith(".")


def test_commit_of_the_gitlink_itself_is_refused(leased):
    _repo, tree = leased
    before = spike.must(tree, "rev-parse", "HEAD")
    msg = message(tree, "feat: x\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", SUB)
    assert result.returncode == 1
    assert "gitlink" in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before


def test_submodule_commit_keeps_its_hooks_so_a_missing_plan_box_is_refused(leased):
    _repo, tree = leased
    spike.write(tree / SUB / "s.txt", "s\n")
    before = spike.must(tree / SUB, "rev-parse", "HEAD")
    msg = message(tree, "feat: s\n\nPR-TASK: 1f877343\n")
    result = run_commit(tree, "--msg", msg, "--", "%s/s.txt" % SUB)
    assert result.returncode != 0
    assert spike.must(tree / SUB, "rev-parse", "HEAD") == before


def _note_hook(tree, tmp_path, note):
    """A pre-commit hook that admits the commit and says `note` on stderr, in place of the real hooks."""
    hooks = tmp_path / "note-hooks"
    hooks.mkdir()
    hook = hooks / "pre-commit"
    hook.write_text("#!/bin/sh\necho '%s' >&2\nexit 0\n" % note, encoding="utf-8")
    hook.chmod(0o755)
    spike.must(tree, "config", "core.hooksPath", str(hooks))


def test_an_admitted_pre_commit_note_is_shown_when_the_commit_succeeds(leased, tmp_path):
    _repo, tree = leased
    _note_hook(tree, tmp_path, "NOTE-admitted-by-hook")
    spike.write(tree / "a.txt", "a\n")
    result = run_commit(tree, "--msg", message(tree, "feat: a\n"), "--", "a.txt")
    assert result.returncode == 0, result.stderr
    assert "NOTE-admitted-by-hook" in result.stderr
    assert result.stdout.strip().endswith(spike.must(tree, "rev-parse", "--short", "HEAD"))


def test_control_a_silent_hook_leaves_a_successful_commit_silent_on_stderr(leased, tmp_path):
    _repo, tree = leased
    _note_hook(tree, tmp_path, "")
    spike.write(tree / "a.txt", "a\n")
    result = run_commit(tree, "--msg", message(tree, "feat: a\n"), "--", "a.txt")
    assert result.returncode == 0, result.stderr
    assert result.stderr.strip() == ""
