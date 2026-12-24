"""rediacc_ci.quality.plan_renames against `git log --follow`, on a history with a move, a move that leaves a stub, two moves in a row and a file that never moved."""

import subprocess

import pytest

from rediacc_ci.quality import plan_renames


def _git(root, *args):
    return subprocess.run(
        ["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t", *args],
        capture_output=True,
        text=True,
        check=True,
    ).stdout


@pytest.fixture
def repo(tmp_path):
    _git(tmp_path, "init", "-q", "-b", "main")

    def write(rel, text):
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / rel).write_text(text, encoding="utf-8")

    def commit():
        _git(tmp_path, "add", "-A")
        _git(tmp_path, "commit", "-q", "-m", "step")

    def body(name):
        return "".join("%s line %d\n" % (name, i) for i in range(30))

    write("src/code.ts", "code\n")
    for name in ("moved", "stubbed", "twice", "still"):
        write("agent/PLAN-%s.md" % name, body(name))
    commit()
    write("agent/plans/PLAN-stubbed.md", body("stubbed"))
    write("agent/PLAN-stubbed.md", "Status: moved\n")
    write("agent/plans/PLAN-twice.md", body("twice"))
    (tmp_path / "agent/PLAN-twice.md").unlink()
    write("agent/plans/PLAN-moved.md", body("moved") + "edited\n")
    (tmp_path / "agent/PLAN-moved.md").unlink()
    commit()
    write("agent/plans/_done/PLAN-twice.md", body("twice"))
    (tmp_path / "agent/plans/PLAN-twice.md").unlink()
    write("agent/plans/PLAN-new.md", body("new"))
    commit()
    return tmp_path


@pytest.mark.parametrize(
    ("rel", "former"),
    [
        ("agent/plans/PLAN-moved.md", ("agent/PLAN-moved.md",)),
        ("agent/plans/PLAN-stubbed.md", ("agent/PLAN-stubbed.md",)),
        (
            "agent/plans/_done/PLAN-twice.md",
            ("agent/PLAN-twice.md", "agent/plans/PLAN-twice.md"),
        ),
        ("agent/PLAN-still.md", ()),
        ("agent/plans/PLAN-new.md", ()),
        ("agent/plans/PLAN-not-there.md", ()),
    ],
)
def test_the_names_are_the_ones_follow_gives(repo, rel, former):
    followed = _git(repo, "log", "--follow", "--name-only", "--format=", "--", rel).split()
    assert plan_renames.former_names(repo, rel) == former == tuple(sorted(set(followed) - {rel}))


def test_a_new_commit_is_seen(repo):
    rel = "agent/plans/_done/PLAN-new.md"
    assert plan_renames.former_names(repo, rel) == ()
    _git(repo, "mv", "agent/plans/PLAN-new.md", rel)
    _git(repo, "commit", "-q", "-m", "move")
    assert plan_renames.former_names(repo, rel) == ("agent/plans/PLAN-new.md",)


def test_a_history_git_cannot_read_is_an_error_not_an_empty_answer(tmp_path):
    with pytest.raises(plan_renames.RenamesUnreadableError):
        plan_renames.former_names(tmp_path / "not-a-repo", "agent/plans/PLAN-x.md")
