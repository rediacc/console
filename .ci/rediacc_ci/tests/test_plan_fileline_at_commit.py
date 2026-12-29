"""A proof that names a line of a file is read as the file was then, in this repository and in a submodule."""

import subprocess

from rediacc_ci.quality.plan_implementation import fileline_at_commit


def _git(cwd, *args):
    return subprocess.run(
        ["git", "-C", str(cwd), "-c", "user.name=t", "-c", "user.email=t@t", *args],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()


def _commit(cwd, name, text):
    (cwd / name).parent.mkdir(parents=True, exist_ok=True)
    (cwd / name).write_text(text, encoding="utf-8")
    _git(cwd, "add", name)
    _git(cwd, "commit", "-q", "-m", name)
    return _git(cwd, "rev-parse", "HEAD")


def test_a_line_of_a_submodule_is_read_at_the_commit_the_outer_one_points_to(tmp_path):
    _git(tmp_path, "init", "-q")
    sub = tmp_path / "private" / "sm"
    sub.mkdir(parents=True)
    _git(sub, "init", "-q")
    old = _commit(sub, "src/card.ts", "one\ntwo\n")
    _commit(tmp_path, "own.txt", "one\n")
    _git(tmp_path, "update-index", "--add", "--cacheinfo", "160000,%s,private/sm" % old)
    _git(tmp_path, "commit", "-q", "-m", "pointer")
    then = _git(tmp_path, "rev-parse", "HEAD")
    _git(sub, "mv", "src/card.ts", "card.ts")
    _git(sub, "commit", "-q", "-m", "moved")

    assert fileline_at_commit(tmp_path, then, "private/sm/src/card.ts:2")
    assert not fileline_at_commit(tmp_path, then, "private/sm/src/card.ts:3")
    assert not fileline_at_commit(tmp_path, then, "private/sm/card.ts:1")
    assert fileline_at_commit(tmp_path, then, "own.txt:1")
    assert not fileline_at_commit(tmp_path, then, "private/none/card.ts:1")
