"""The main-checkout `commit-msg` PR-TASK epic check (worklist #dca1e56b): `githooks.main_checkout_pr_task_refusal`.

Three commits on branch 1121-1 (61c2e10e04, c80936c358, cf16d7f5ba) carried `PR-TASK: 7aa9c2ed`, a worklist item id rather than an epic id. A lease commit with that trailer is refused by `lease_pr_task_refusal` ("names no declared epic"); in the main checkout only the pre-bash guard `block_untagged_commit` judged the id, and it never sees a commit made from a subprocess (a review commit, a land step). The main-checkout arm reuses the lease arm's parser and refusal text, so an undeclared id is refused at the git layer wherever the commit comes from.

A fixture main checkout on a `MMDD-N` branch holds an epic ledger; `githooks.commit_msg` runs in process with the cwd in it, against a message file, exactly as git hands it to the hook. THE CONTROL is the old hook: with the new arm stubbed out, the undeclared id is admitted.
"""

from __future__ import annotations

import importlib.util
import os
import pathlib
import subprocess
import sys

import pytest

REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]
HOOKS = REPO_ROOT / ".claude" / "rediacc_hooks" / "git"
GIT_ENV = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
}
STRIP = ("COMMIT_POLICY_OK", "GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE")
BODY = "chore(x): a subject\n\nA body paragraph.\n\n"
EPIC, LEDGER_EPIC, ITEM = "1d805023", "0f9e8d7c", "7aa9c2ed"


def _load(name: str, path: pathlib.Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None, path
    assert spec.loader is not None, path
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


GH = _load("githooks_pr_task_under_test", HOOKS / "githooks.py")


def _git(cwd, *args):
    return subprocess.run(
        ["git", *args], cwd=str(cwd), capture_output=True, text=True, check=True
    ).stdout.strip()


@pytest.fixture(autouse=True)
def env(monkeypatch):
    for key in STRIP:
        monkeypatch.delenv(key, raising=False)
    for key, value in GIT_ENV.items():
        monkeypatch.setenv(key, value)


@pytest.fixture
def main(tmp_path):
    """A fixture main checkout on branch 0101-1: EPIC in its `agent/pr/0101-1.md`, LEDGER_EPIC only in the ledger."""
    root = (tmp_path / "main").resolve()
    root.mkdir()
    _git(root, "init", "-q", "-b", "main")
    (root / ".gitignore").write_text(".claude/worktrees/\n", encoding="utf-8")
    (root / "agent" / "pr").mkdir(parents=True)
    (root / "agent" / "pr" / "0101-1.md").write_text(
        "### Port the guards\n\n`PR-TASK: %s`\n" % EPIC, encoding="utf-8"
    )
    (root / "agent" / "worklist").mkdir(parents=True)
    (root / "agent" / "worklist" / "epics.jsonl").write_text(
        '{"id": "%s", "title": "an older epic"}\n' % LEDGER_EPIC, encoding="utf-8"
    )
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "--no-gpg-sign", "-m", "init")
    _git(root, "switch", "-q", "-c", "0101-1")
    return root


def _run(monkeypatch, tmp_path, cwd, message):
    path = tmp_path / "COMMIT_EDITMSG"
    path.write_text(message, encoding="utf-8")
    monkeypatch.chdir(cwd)
    return GH.commit_msg([str(path)])


def test_undeclared_pr_task_in_the_main_checkout_exits_1_with_the_lease_text(
    main, monkeypatch, tmp_path, capsys
):
    rc = _run(monkeypatch, tmp_path, main, BODY + "PR-TASK: %s\n" % ITEM)
    assert rc == 1
    err = capsys.readouterr().err
    assert "names no declared epic" in err
    assert "PR-TASK id '%s' names no epic" % ITEM in err
    assert "Epics declared for this branch (agent/pr/0101-1.md):" in err


@pytest.mark.parametrize("epic", [EPIC, LEDGER_EPIC])
def test_declared_pr_task_in_the_main_checkout_exits_0(main, monkeypatch, tmp_path, epic):
    assert _run(monkeypatch, tmp_path, main, BODY + "PR-TASK: %s\n" % epic) == 0


def test_main_branch_is_left_to_the_hotfix_rules(main):
    """On `main` a commit is judged by `hotfix_ok`, which runs first and refuses this message for its own reason; the epic arm adds nothing there."""
    _git(main, "switch", "-q", "main")
    assert GH.main_checkout_pr_task_refusal(BODY + "PR-TASK: %s\n" % ITEM, str(main), "main") == 0


def test_a_repository_with_no_epic_set_is_not_judged(tmp_path, monkeypatch):
    plain = (tmp_path / "plain").resolve()
    plain.mkdir()
    _git(plain, "init", "-q", "-b", "0101-1")
    assert _run(monkeypatch, tmp_path, plain, BODY + "PR-TASK: %s\n" % ITEM) == 0


def test_a_repository_with_no_epic_set_never_loads_the_guard(tmp_path, monkeypatch):
    """The early return before `_untagged_guard()`: a fixture world copying only the hooks has no guard package to import (de035824.1)."""
    plain = (tmp_path / "plain").resolve()
    plain.mkdir()
    _git(plain, "init", "-q", "-b", "0101-1")

    def boom():
        raise ModuleNotFoundError("the guard package is absent")

    monkeypatch.setattr(GH, "_untagged_guard", boom)
    assert (
        GH.main_checkout_pr_task_refusal(BODY + "PR-TASK: %s\n" % ITEM, str(plain), "0101-1") == 0
    )


def test_control_the_old_hook_admits_the_undeclared_id(main, monkeypatch, tmp_path):
    message = BODY + "PR-TASK: %s\n" % ITEM
    assert _run(monkeypatch, tmp_path, main, message) == 1
    with monkeypatch.context() as m:
        m.setattr(GH, "main_checkout_pr_task_refusal", lambda _msg, _repo, _branch: 0)
        assert _run(monkeypatch, tmp_path, main, message) == 0


def test_the_hook_refuses_under_a_real_git_commit(main):
    (main / "g.txt").write_text("g\n", encoding="utf-8")
    _git(main, "add", "--", "g.txt")
    env = {k: v for k, v in os.environ.items() if k not in STRIP}
    base = ["git", "-c", "core.hooksPath=%s" % HOOKS, "commit", "-q", "--no-gpg-sign", "-m"]
    refused = subprocess.run(
        [*base, BODY + "PR-TASK: %s\n" % ITEM],
        cwd=str(main),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert refused.returncode != 0
    assert "names no declared epic" in refused.stderr
    admitted = subprocess.run(
        [*base, BODY + "PR-TASK: %s\n" % EPIC],
        cwd=str(main),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert admitted.returncode == 0, admitted.stderr
