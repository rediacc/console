"""`vm:status`: the `VM Receipt` commit status of a PR head. A fake `gh`, a real throwaway git repo and real receipts.

Each refusal case has a silent control beside it: the same repo with the one input changed that makes the verdict flip.
"""

from __future__ import annotations

import subprocess
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci.core import ghx
from rediacc_ci.proof import receipt as R
from rediacc_ci.proof import surfaces as S
from rediacc_ci.proof import vm_status as vs
from rediacc_ci.proof import vm_tier as rc
from rediacc_ci.tests.test_proof_vm_tier import make

if TYPE_CHECKING:
    import pathlib

PR = "707"


def git(root: pathlib.Path, *args: str) -> str:
    done = subprocess.run(
        ["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t", *args],
        capture_output=True,
        text=True,
        check=True,
    )
    return done.stdout.strip()


class FakeGh:
    """Answers `pr view` with `head` and a status read with `standing` (the state the head already carries), records every POST, and fails a POST when `post_rc` is set and a status read when `read_rc` is."""

    def __init__(
        self,
        head: str,
        post_rc: int = 0,
        view_rc: int = 0,
        standing: str = "",
        read_rc: int = 0,
    ) -> None:
        self.head, self.post_rc, self.view_rc = head, post_rc, view_rc
        self.standing, self.read_rc = standing, read_rc
        self.posts: list[list[str]] = []

    def __call__(self, args: list[str], **_kw: Any) -> ghx.GhResult:
        if args[:2] == ["pr", "view"]:
            if self.view_rc:
                return ghx.GhResult(["gh", *args], self.view_rc, "", "gh: Not Found (HTTP 404)")
            return ghx.GhResult(["gh", *args], 0, self.head + "\n", "")
        if args[0] == "api" and "POST" not in args:
            assert args[1].endswith("/commits/%s/status" % self.head), args
            if self.read_rc:
                return ghx.GhResult(["gh", *args], self.read_rc, "", "gh: Not Found (HTTP 404)")
            return ghx.GhResult(["gh", *args], 0, self.standing + "\n", "")
        if args[0] == "api":
            self.posts.append(args)
            return ghx.GhResult(
                ["gh", *args],
                self.post_rc,
                "{}",
                "gh: Forbidden (HTTP 403)" if self.post_rc else "",
            )
        raise AssertionError("unexpected gh call %r" % args)

    def fields(self) -> dict[str, str]:
        assert len(self.posts) == 1, self.posts
        raw = self.posts[0]
        return {
            raw[i + 1].split("=", 1)[0]: raw[i + 1].split("=", 1)[1]
            for i, a in enumerate(raw)
            if a == "-f"
        }


@pytest.fixture
def repo(tmp_path: pathlib.Path) -> pathlib.Path:
    git(tmp_path, "init", "-q", "-b", "main")
    (tmp_path / "README.md").write_text("base\n")
    git(tmp_path, "add", ".")
    git(tmp_path, "commit", "-q", "-m", "base")
    git(tmp_path, "update-ref", "refs/remotes/origin/main", "HEAD")
    return tmp_path


def commit(root: pathlib.Path, rel: str) -> str:
    target = root / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("change %s\n" % rel)
    git(root, "add", ".")
    git(root, "commit", "-q", "-m", "change " + rel)
    return git(root, "rev-parse", "HEAD")


def tree_of(root: pathlib.Path, sha: str) -> str:
    return git(root, "rev-parse", sha + "^{tree}")


def verified_receipt(root: pathlib.Path, tree: str, **over: Any) -> dict[str, Any]:
    return make(
        tree=tree,
        inputs=S.inputs(root, tree),
        inputsBy=S.inputs_by(root, tree),
        runId="run-77",
        **over,
    )


VM_PATH = "packages/cli/src/remote/probe.ts"


@pytest.fixture(autouse=True)
def _identity_is_not_under_test(monkeypatch: pytest.MonkeyPatch) -> None:
    # The build identity of a receipt is judged by test_proof_receipt against a real checkout; this file judges the status verb.
    monkeypatch.setattr(R, "identity_refusal", lambda *_a, **_k: None)


def run_main(repo: pathlib.Path, gh: FakeGh, *flags: str) -> int:
    return vs.main(["--pr", PR, *flags], run=gh, root=repo)


def test_untouched_head_posts_success_in_both_modes(repo: pathlib.Path) -> None:
    head = commit(repo, "docs/note.md")
    for flags in ((), ("--auto",)):
        gh = FakeGh(head)
        assert run_main(repo, gh, *flags) == 0
        fields = gh.fields()
        assert fields["state"] == "success"
        assert fields["context"] == "VM Receipt"
        assert tree_of(repo, head)[:12] in fields["description"]
        assert "repos/rediacc/console/statuses/%s" % head in " ".join(
            gh.posts[0]
        ) or "statuses/%s" % head in " ".join(gh.posts[0])


def test_touched_head_without_receipt_is_pending_under_auto_never_success(
    repo: pathlib.Path,
) -> None:
    head = commit(repo, VM_PATH)
    gh = FakeGh(head)
    assert run_main(repo, gh, "--auto") == 0
    fields = gh.fields()
    assert fields["state"] == "pending"
    assert (
        fields["description"]
        == "npm run vm:check -- --changed && npm run vm:status -- --pr %s" % PR
    )


def test_touched_head_without_receipt_is_refused_without_auto_and_posts_nothing(
    repo: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    head = commit(repo, VM_PATH)
    gh = FakeGh(head)
    assert run_main(repo, gh) == 1
    assert gh.posts == []
    assert "no-receipt" in capsys.readouterr().err


def test_verified_receipt_for_the_head_posts_success_with_tree_sides_and_receipt_id(
    repo: pathlib.Path,
) -> None:
    head = commit(repo, VM_PATH)
    tree = tree_of(repo, head)
    rc.write(repo, verified_receipt(repo, tree))
    gh = FakeGh(head)
    assert run_main(repo, gh) == 0
    fields = gh.fields()
    assert fields["state"] == "success"
    assert tree[:12] in fields["description"]
    assert "renet" in fields["description"]
    assert "run-77" in fields["description"]


def test_receipt_for_another_tree_is_refused_and_posts_nothing(
    repo: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    head = commit(repo, VM_PATH)
    first_tree = tree_of(repo, head)
    rc.write(repo, verified_receipt(repo, first_tree))
    later = commit(repo, "packages/cli/src/remote/second.ts")
    assert tree_of(repo, later) != first_tree
    gh = FakeGh(later)
    assert run_main(repo, gh) == 1
    assert gh.posts == []
    assert "other-inputs" in capsys.readouterr().err


def test_a_failed_receipt_for_the_head_is_refused(repo: pathlib.Path) -> None:
    head = commit(repo, VM_PATH)
    tree = tree_of(repo, head)
    rc.write(
        repo,
        verified_receipt(
            repo, tree, status=rc.NOT_VERIFIED, reason={"class": "fleet-unavailable", "detail": "x"}
        ),
    )
    gh = FakeGh(head)
    assert run_main(repo, gh) == 1
    assert gh.posts == []


def test_the_auto_mode_ignores_a_local_receipt_on_a_touched_head(repo: pathlib.Path) -> None:
    head = commit(repo, VM_PATH)
    rc.write(repo, verified_receipt(repo, tree_of(repo, head)))
    gh = FakeGh(head)
    assert run_main(repo, gh, "--auto") == 0
    assert gh.fields()["state"] == "pending"


def test_the_auto_mode_leaves_a_success_already_on_the_head(repo: pathlib.Path) -> None:
    """`npm run vm:status` posts success on a draft's head, then the ready flip starts the workflow on the same sha: its `pending` would take the success back and hold the merge. Any other standing state is replaced."""
    head = commit(repo, VM_PATH)
    gh = FakeGh(head, standing="success")
    assert run_main(repo, gh, "--auto") == 0
    assert gh.posts == []
    for standing in ("", "pending", "failure", "error"):
        gh = FakeGh(head, standing=standing)
        assert run_main(repo, gh, "--auto") == 0
        assert gh.fields()["state"] == "pending"


def test_an_unread_standing_status_is_named_and_posts_nothing(
    repo: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = FakeGh(commit(repo, VM_PATH), read_rc=1)
    assert run_main(repo, gh, "--auto") == 1
    assert gh.posts == []
    assert "reading the VM Receipt status" in capsys.readouterr().err


def test_unreadable_head_fails_loudly_and_posts_nothing(
    repo: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = FakeGh("f" * 40)
    assert run_main(repo, gh) == 1
    assert gh.posts == []
    assert "is not in" in capsys.readouterr().err


def test_gh_view_failure_is_named_not_swallowed(
    repo: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = FakeGh("", view_rc=1)
    assert run_main(repo, gh, "--auto") == 1
    assert gh.posts == []
    assert "gh pr view %s failed" % PR in capsys.readouterr().err


def test_a_malformed_head_sha_is_named(
    repo: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    gh = FakeGh("abc")
    assert run_main(repo, gh, "--auto") == 1
    assert "no full head sha" in capsys.readouterr().err


def test_a_refused_post_exits_nonzero_naming_the_status(
    repo: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    head = commit(repo, "docs/note.md")
    gh = FakeGh(head, post_rc=1)
    assert run_main(repo, gh) == 1
    assert "posting the VM Receipt status" in capsys.readouterr().err


def test_dry_run_posts_nothing(repo: pathlib.Path) -> None:
    head = commit(repo, "docs/note.md")
    gh = FakeGh(head)
    assert run_main(repo, gh, "--dry-run") == 0
    assert gh.posts == []


def test_a_non_numeric_pr_is_refused(repo: pathlib.Path) -> None:
    gh = FakeGh("a" * 40)
    assert vs.main(["--pr", "x1"], run=gh, root=repo) == 2


def test_description_is_clipped_to_github_limit() -> None:
    long = vs.decide(vs.Judged("", False, "t" * 40, (), ""), PR, auto=False)
    assert long is not None
    assert len(vs._clip("x" * 400)) == vs.DESCRIPTION_MAX
