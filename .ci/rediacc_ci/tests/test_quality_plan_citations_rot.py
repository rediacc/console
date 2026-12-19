"""`check:ci-plan-citations` judges rot apart from a dead-on-arrival pointer, driven as a process on real git fixtures.

The defect: "added" is everything since the merge base, so on a long-lived branch a citation that resolved when its commit wrote it and rotted later on the same branch (a gate split, a file deleted on purpose) read as a NEW dead pointer and redded the gate. The fix asks each failing citation again at the commit that wrote its line. These cases pin both directions through the gate's real entry point and exit code.
"""

import json
import os
import pathlib
import subprocess
import sys

from rediacc_ci import paths
from rediacc_ci.quality import plan_citations as P
from rediacc_ci.tests.gates.test_gate_plan_citations import _commit, _gate, _init, _write

PLAN = "agent/plans/PLAN-rot.md"
HEAD_TEXT = "# PLAN: rot\nStatus: in-progress\n"


def _with_script(root: pathlib.Path, name: str, present: bool) -> None:
    """Add or drop one key in the fixture's copy of the real package.json."""
    pkg = root / "package.json"
    data = json.loads(pkg.read_text(encoding="utf-8"))
    if present:
        data["scripts"][name] = "true"
    else:
        data["scripts"].pop(name, None)
    pkg.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def _based(tmp_path: pathlib.Path) -> tuple[pathlib.Path, str]:
    root = _init(tmp_path)
    _write(root, PLAN, HEAD_TEXT)
    return root, _commit(root, "base")


def test_a_gate_valid_when_written_and_removed_later_is_advisory_not_red(tmp_path):
    root, base = _based(tmp_path)
    _with_script(root, "check:ci-rot-zzz", True)
    _write(root, PLAN, HEAD_TEXT + "- [x] T1 (ticked) `check:ci-rot-zzz` rc=0\n")
    _commit(root, "tick with a gate that exists")
    _with_script(root, "check:ci-rot-zzz", False)
    _commit(root, "split the gate")
    result = _gate(root, base)
    assert result.rc == 0, result.out + result.err
    assert "ROT, advisory" in result.out, result.out
    assert "check:ci-rot-zzz" in result.out, result.out
    assert "1 rotted since" in result.out, result.out


def test_a_file_line_valid_when_written_and_deleted_later_is_advisory_not_red(tmp_path):
    root, base = _based(tmp_path)
    _write(root, "lib/thing.txt", "a\nb\nc\n")
    _write(root, PLAN, HEAD_TEXT + "See `lib/thing.txt:3`.\n")
    _commit(root, "cite a real line")
    (root / "lib" / "thing.txt").unlink()
    _commit(root, "delete it on purpose")
    result = _gate(root, base)
    assert result.rc == 0, result.out + result.err
    assert "lib/thing.txt:3" in result.out, result.out


def test_a_gate_dead_at_the_commit_that_wrote_it_still_reds(tmp_path):
    root, base = _based(tmp_path)
    _write(root, PLAN, HEAD_TEXT + "- [x] T1 (ticked) `check:ci-never-zzz` rc=0\n")
    _commit(root, "cite a gate that never existed")
    result = _gate(root, base)
    assert result.rc == 1, result.out + result.err
    assert "check:ci-never-zzz" in result.err, result.err
    assert "ROT, advisory" not in result.out, result.out


def test_an_uncommitted_line_citing_a_removed_gate_still_reds(tmp_path):
    root, base = _based(tmp_path)
    _with_script(root, "check:ci-rot-zzz", True)
    _commit(root, "the gate exists")
    _with_script(root, "check:ci-rot-zzz", False)
    _commit(root, "and is removed")
    _write(root, PLAN, HEAD_TEXT + "Run `check:ci-rot-zzz` next.\n")
    result = _gate(root, base)
    assert result.rc == 1, result.out + result.err
    assert "check:ci-rot-zzz" in result.err, result.err


def test_a_line_rewritten_after_the_rot_is_judged_at_the_rewrite(tmp_path):
    """A line re-committed after its gate was removed is judged at that later commit, where the gate is already gone: dead on arrival."""
    root, base = _based(tmp_path)
    _with_script(root, "check:ci-rot-zzz", True)
    _write(root, PLAN, HEAD_TEXT + "Ran `check:ci-rot-zzz`.\n")
    _commit(root, "valid then")
    _with_script(root, "check:ci-rot-zzz", False)
    _commit(root, "removed")
    _write(root, PLAN, HEAD_TEXT + "Ran `check:ci-rot-zzz` again.\n")
    _commit(root, "a new line naming the removed gate")
    result = _gate(root, base)
    assert result.rc == 1, result.out + result.err


def test_the_selftest_carries_the_rot_controls():
    result = subprocess.run(
        [sys.executable, "-m", "rediacc_ci.quality.plan_citations", "--selftest"],
        cwd=paths.repo_root(),
        env={**os.environ, "PYTHONPATH": str(paths.repo_root() / ".ci")},
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "is ROT, not red" in result.stdout, result.stdout
    assert "FAIL" not in result.stdout, result.stdout


def test_a_blob_none_clone_fetches_the_history_it_blames_and_judges_rot(tmp_path):
    """CI's quality-branch checks out `filter: blob:none`, where blame cannot read history with lazy fetching off. The rot check fetches the blobs in one batch and judges; without that fetch the finding would stay red by refusal."""

    def git(cwd, *args):
        return subprocess.run(
            ["git", "-C", str(cwd), "-c", "user.name=f", "-c", "user.email=f@invalid", *args],
            capture_output=True,
            text=True,
            check=False,
        )

    src = tmp_path / "src"
    src.mkdir()
    git(src, "init", "-q", ".")
    (src / "package.json").write_text(json.dumps({"scripts": {"check:ci-old-zzz": "true"}}))
    _write(src, PLAN, HEAD_TEXT + "Ran `check:ci-old-zzz` rc=0.\n")
    git(src, "add", "-A")
    git(src, "commit", "-qm", "write")
    for i in range(3):
        _write(src, PLAN, (src / PLAN).read_text(encoding="utf-8") + "filler %d\n" % i)
        git(src, "commit", "-qam", "filler %d" % i)
    (src / "package.json").write_text(json.dumps({"scripts": {}}))
    git(src, "commit", "-qam", "remove the gate")
    git(src, "config", "uploadpack.allowFilter", "true")
    git(src, "config", "uploadpack.allowAnySHA1InWant", "true")
    clone = tmp_path / "clone"
    got = subprocess.run(
        ["git", "clone", "-q", "--filter=blob:none", "--no-local", "file://%s" % src, str(clone)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert got.returncode == 0, got.stderr
    blind = subprocess.run(
        ["git", "-C", str(clone), "blame", "--porcelain", "-L3,3", "--", PLAN],
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
    )
    assert blind.returncode != 0, "the clone already holds the history; the control tests nothing"
    findings = P.findings_for(clone, [(PLAN, 3, "Ran `check:ci-old-zzz` rc=0.")])
    assert len(findings) == 1, findings
    red, rot, notes, shape = P.split_rot(clone, findings)
    assert (len(red), len(rot), notes) == (0, 1, []), (red, rot, notes)
    assert shape["fetched"] > 0, shape


def test_a_line_restored_verbatim_after_the_rot_is_judged_where_its_text_was_first_written(
    tmp_path,
):
    """Blame names the restore, where the gate is already gone; the same text written earlier, where it resolved, makes it rot (7f2b63ebce restored 78 such lines on 2026-12-18)."""
    root, base = _based(tmp_path)
    _with_script(root, "check:ci-rot-zzz", True)
    line = "- [x] T1 (ticked) `check:ci-rot-zzz` rc=0\n"
    _write(root, PLAN, HEAD_TEXT + line)
    _commit(root, "the record, true when written")
    _write(root, PLAN, HEAD_TEXT + "- [x] T1 (ticked) the retired aggregate rc=0\n")
    _commit(root, "reword it")
    _with_script(root, "check:ci-rot-zzz", False)
    _commit(root, "split the gate")
    _write(root, PLAN, HEAD_TEXT + line)
    _commit(root, "restore the record verbatim")
    result = _gate(root, base)
    assert result.rc == 0, result.out + result.err
    assert "ROT, advisory" in result.out, result.out
