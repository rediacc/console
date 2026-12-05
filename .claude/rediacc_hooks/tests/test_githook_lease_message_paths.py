"""The lease commit-msg arm `lease_message_paths_refusal` (PR-TASK 29d3123a), driven in process.

9226677582 landed with another lease's message file. In a lease the message's `Owns-Reported:` globs must match a staged path, or, with no such line, a staged path's file name or parent directory must appear in the message. Each refusal has a silent control beside it.
"""

from __future__ import annotations

import importlib.util
import pathlib

import pytest

HOOKS = pathlib.Path(__file__).resolve().parents[1] / "git"
TRAILERS = "PR-TASK: 29d3123a\nPlan-Box: none -- a fixture commit serving no plan box\n"


@pytest.fixture
def githooks(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("githooks_lease_msg_paths", HOOKS / "githooks.py")
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    lease = tmp_path / "lease"
    lease.mkdir()
    monkeypatch.setattr(module.cp, "lease_root", lambda repo: str(lease) if repo else "")
    monkeypatch.setattr(module, "_release_repo", lambda _repo: "console")
    return module


def _msg(subject, owns=None):
    return "%s\n\n%s%s" % (subject, TRAILERS, "Owns-Reported: %s\n" % owns if owns else "")


def test_owns_reported_naming_other_dirs_is_refused(githooks, capfd):
    msg = _msg("feat(www): other work", owns="packages/www/**, docs/x.md")
    assert githooks.lease_message_paths_refusal(msg, "repo", [".ci/a/b.py"]) == 1
    err = capfd.readouterr().err
    assert "does not describe its diff" in err
    assert "packages/www/**" in err
    assert ".ci/a/b.py" in err


@pytest.mark.parametrize("owns", [".ci/a/b.py", ".ci/**", ".ci/a/", "packages/www/**, .ci/a/*.py"])
def test_control_owns_reported_matching_a_staged_path_admits(githooks, capfd, owns):
    msg = _msg("feat(www): other work", owns=owns)
    assert githooks.lease_message_paths_refusal(msg, "repo", [".ci/a/b.py", "x/y.md"]) == 0
    assert capfd.readouterr().err == ""


def test_a_submodule_lease_matches_a_console_relative_glob(githooks, monkeypatch):
    monkeypatch.setattr(githooks, "_release_repo", lambda _repo: "private/account")
    msg = _msg("fix: worker", owns="private/account/src/**")
    assert githooks.lease_message_paths_refusal(msg, "repo", ["src/w.ts"]) == 0
    other = _msg("fix: worker", owns="private/renet/**")
    assert githooks.lease_message_paths_refusal(other, "repo", ["src/w.ts"]) == 1


def test_no_owns_reported_and_no_path_named_is_refused(githooks, capfd):
    msg = _msg("feat: unrelated work")
    assert githooks.lease_message_paths_refusal(msg, "repo", ["pkg/sub/mod.py"]) == 1
    assert "no staged path's file name or parent directory" in capfd.readouterr().err


@pytest.mark.parametrize(
    "subject", ["fix: mod.py drops a key", "fix(sub): a key", "fix: pkg/sub reads twice"]
)
def test_control_a_named_basename_or_parent_admits(githooks, capfd, subject):
    assert githooks.lease_message_paths_refusal(_msg(subject), "repo", ["pkg/sub/mod.py"]) == 0
    assert capfd.readouterr().err == ""


def test_a_name_glued_inside_a_longer_word_is_not_a_mention(githooks):
    msg = _msg("fix: submod.py and pkg/subway")
    assert githooks.lease_message_paths_refusal(msg, "repo", ["pkg/sub/mod.py"]) == 1


def test_no_lease_or_no_staged_path_is_not_judged(githooks, monkeypatch):
    msg = _msg("feat: unrelated", owns="elsewhere/**")
    assert githooks.lease_message_paths_refusal(msg, "repo", []) == 0
    monkeypatch.setattr(githooks.cp, "lease_root", lambda _repo: "")
    assert githooks.lease_message_paths_refusal(msg, "repo", ["a.py"]) == 0


def test_a_reader_that_cannot_load_refuses_as_unchecked(githooks, monkeypatch, capfd):
    def boom():
        raise ImportError("no wl_planconc")

    monkeypatch.setattr(githooks, "_planconc", boom)
    assert githooks.lease_message_paths_refusal(_msg("fix: a.py"), "repo", ["a.py"]) == 1
    assert "UNCHECKED" in capfd.readouterr().err


def test_the_arm_sits_in_the_commit_msg_chain_after_every_earlier_refusal():
    src = (HOOKS / "githooks.py").read_text(encoding="utf-8")
    chain = src[src.index("lease_trailer_block_refusal(msg, repo)\n        or") :]
    chain = chain[: chain.index("\n\n")]
    order = [
        "lease_trailer_block_refusal",
        "lease_pr_task_refusal",
        "lease_plan_box_refusal",
        "lease_owns_reported_refusal",
        "lease_message_paths_refusal",
        "release_note_refusal",
        "pr_freeze_refusal",
    ]
    assert [chain.index(name) for name in order] == sorted(chain.index(name) for name in order)
