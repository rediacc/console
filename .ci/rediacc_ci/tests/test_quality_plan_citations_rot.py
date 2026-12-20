"""`check:ci-plan-citations` judges rot apart from a dead-on-arrival pointer, driven as a process on real git fixtures.

The defect 0f9d57b4d2 fixed: "added" is everything since the merge base, so on a long-lived branch a citation that resolved when its commit wrote it and rotted later read as a NEW dead pointer and redded the gate. Its review (0f9d57b4.1, .2) found the fix too wide: a branch could cite a gate, remove the gate in a later commit of its own and pass, and a fresh line copying old once-valid text passed too. ROT is now only a line this change MOVED (the same text, in the same file, at the merge base, no new copy) whose citation was already dead at the merge base and resolved at the commit that first wrote that text there. These cases pin both directions through the gate's real entry point and exit code.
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
# Enough unchanged lines that moving one cited line past them can only diff as that line deleted and re-added, never as the block moving around it.
FILLER = "".join("filler %d\n" % i for i in range(6))
LINE = "- [x] T1 (ticked) `check:ci-rot-zzz` rc=0\n"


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


def _written_before_the_branch(tmp_path: pathlib.Path, gate_alive_at_base: bool):
    """A line citing a gate, committed while the gate exists, BEFORE the merge base; the gate removed before the base too unless `gate_alive_at_base`. Returns (root, base)."""
    root = _init(tmp_path)
    _with_script(root, "check:ci-rot-zzz", True)
    _write(root, PLAN, HEAD_TEXT + LINE + FILLER)
    _commit(root, "the record, true when written, before the branch")
    if gate_alive_at_base:
        _write(root, "lib/unrelated.txt", "another change\n")
    else:
        _with_script(root, "check:ci-rot-zzz", False)
    return root, _commit(root, "the merge base")


def _move_the_line(root: pathlib.Path) -> None:
    _write(root, PLAN, HEAD_TEXT + FILLER + LINE)


def test_a_gate_cited_and_removed_inside_the_branch_reds(tmp_path):
    """CONTROL (a), finding 0f9d57b4.1: the branch cites a gate that exists, then removes it in a later commit of its own; the dead pointer lands with the branch, so it reds."""
    root, base = _based(tmp_path)
    _with_script(root, "check:ci-rot-zzz", True)
    _write(root, PLAN, HEAD_TEXT + LINE)
    _commit(root, "tick with a gate that exists")
    _with_script(root, "check:ci-rot-zzz", False)
    _commit(root, "split the gate")
    result = _gate(root, base)
    assert result.rc == 1, result.out + result.err
    assert "check:ci-rot-zzz" in result.err, result.err
    assert "written by this change" in result.err, result.err
    assert "ROT, advisory" not in result.out, result.out


def test_a_file_line_cited_and_deleted_inside_the_branch_reds(tmp_path):
    """CONTROL (a), the file:line kind: the file was real when the branch cited it and the branch deleted it."""
    root, base = _based(tmp_path)
    _write(root, "lib/thing.txt", "a\nb\nc\n")
    _write(root, PLAN, HEAD_TEXT + "See `lib/thing.txt:3`.\n")
    _commit(root, "cite a real line")
    (root / "lib" / "thing.txt").unlink()
    _commit(root, "delete it on purpose")
    result = _gate(root, base)
    assert result.rc == 1, result.out + result.err
    assert "lib/thing.txt:3" in result.err, result.err


def test_a_line_the_branch_only_moved_whose_gate_died_before_it_is_advisory(tmp_path):
    """CONTROL (b): written while the gate existed, the gate removed by another change before the merge base, and the branch only moves the line. Not this change's pointer, so advisory."""
    root, base = _written_before_the_branch(tmp_path, gate_alive_at_base=False)
    _move_the_line(root)
    _commit(root, "the branch moves the line")
    result = _gate(root, base)
    assert result.rc == 0, result.out + result.err
    assert "ROT, advisory" in result.out, result.out
    assert "check:ci-rot-zzz" in result.out, result.out
    assert "1 rotted before the merge base" in result.out, result.out


def test_a_moved_line_whose_gate_the_branch_removed_reds(tmp_path):
    """CONTROL (a), carried variant: the line predates the branch and the gate was alive at the merge base, so this change killed the pointer it moves."""
    root, base = _written_before_the_branch(tmp_path, gate_alive_at_base=True)
    _move_the_line(root)
    _with_script(root, "check:ci-rot-zzz", False)
    _commit(root, "the branch moves the line and removes its gate")
    result = _gate(root, base)
    assert result.rc == 1, result.out + result.err
    assert "killed by this change" in result.err, result.err


def test_a_new_copy_of_an_old_once_valid_line_reds(tmp_path):
    """CONTROL (c), finding 0f9d57b4.2: the text was true when first written and still sits in the file, and the branch adds a SECOND copy. The copy is a new dead pointer."""
    root, base = _written_before_the_branch(tmp_path, gate_alive_at_base=False)
    _write(root, PLAN, HEAD_TEXT + LINE + FILLER + LINE)
    _commit(root, "copy the old line")
    result = _gate(root, base)
    assert result.rc == 1, result.out + result.err
    assert "written by this change" in result.err, result.err
    assert "ROT, advisory" not in result.out, result.out


def test_old_text_put_back_after_the_merge_base_reds(tmp_path):
    """CONTROL (c), the restore shape: the text was true when first written, gone from the file at the merge base, and written back by the branch. Re-adding a dead pointer is adding one."""
    root = _init(tmp_path)
    _with_script(root, "check:ci-rot-zzz", True)
    _write(root, PLAN, HEAD_TEXT + LINE)
    _commit(root, "the record, true when written")
    _write(root, PLAN, HEAD_TEXT + "- [x] T1 (ticked) the retired aggregate rc=0\n")
    _with_script(root, "check:ci-rot-zzz", False)
    base = _commit(root, "reworded and the gate split, before the branch")
    _write(root, PLAN, HEAD_TEXT + LINE)
    _commit(root, "the branch restores the old text verbatim")
    result = _gate(root, base)
    assert result.rc == 1, result.out + result.err
    assert "ROT, advisory" not in result.out, result.out


def test_a_restore_before_the_merge_base_is_judged_where_its_text_was_first_written(tmp_path):
    """The last commit to write the line before the base is a verbatim RESTORE made after the gate was gone (7f2b63ebce restored 78 such lines on 2026-12-18); the same text written earlier, where it resolved, is the record, so a move of it is advisory."""
    root = _init(tmp_path)
    _with_script(root, "check:ci-rot-zzz", True)
    _write(root, PLAN, HEAD_TEXT + LINE + FILLER)
    _commit(root, "the record, true when written")
    _write(root, PLAN, HEAD_TEXT + "- [x] T1 (ticked) reworded\n" + FILLER)
    _with_script(root, "check:ci-rot-zzz", False)
    _commit(root, "reword it and split the gate")
    _write(root, PLAN, HEAD_TEXT + LINE + FILLER)
    base = _commit(root, "restore the record verbatim, still before the branch")
    _move_the_line(root)
    _commit(root, "the branch moves the line")
    result = _gate(root, base)
    assert result.rc == 0, result.out + result.err
    assert "ROT, advisory" in result.out, result.out


def test_a_gate_dead_at_the_commit_that_wrote_it_still_reds(tmp_path):
    root, base = _based(tmp_path)
    _write(root, PLAN, HEAD_TEXT + "- [x] T1 (ticked) `check:ci-never-zzz` rc=0\n")
    _commit(root, "cite a gate that never existed")
    result = _gate(root, base)
    assert result.rc == 1, result.out + result.err
    assert "check:ci-never-zzz" in result.err, result.err
    assert "ROT, advisory" not in result.out, result.out


def test_a_moved_line_dead_when_first_written_still_reds(tmp_path):
    """CONTROL: carried and dead at the merge base, but it never resolved; a move does not turn a dead-on-arrival pointer into rot."""
    root = _init(tmp_path)
    _write(root, PLAN, HEAD_TEXT + "- [x] T2 (ticked) `check:ci-never-zzz` rc=0\n" + FILLER)
    base = _commit(root, "dead on arrival, before the branch")
    _write(root, PLAN, HEAD_TEXT + FILLER + "- [x] T2 (ticked) `check:ci-never-zzz` rc=0\n")
    _commit(root, "the branch moves it")
    result = _gate(root, base)
    assert result.rc == 1, result.out + result.err
    assert "dead when first written" in result.err, result.err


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
    """A line re-committed after its gate was removed is a new line: dead on arrival."""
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
    assert "killed by this change" in result.stdout, result.stdout
    assert "FAIL" not in result.stdout, result.stdout


def test_a_blob_none_clone_fetches_what_it_reads_in_counted_batches_and_judges_rot(tmp_path):
    """CI's quality-branch checks out `filter: blob:none`, where history cannot be read with lazy fetching off. The rot check fetches each stage's missing blobs in one batch (0f9d57b4.3: the count is the number of `git fetch` calls) and judges; without the fetch the finding would stay red by refusal."""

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
    (src / "package.json").write_text(json.dumps({"scripts": {"check:ci-rot-zzz": "true"}}))
    _write(src, PLAN, HEAD_TEXT + LINE + FILLER)
    git(src, "add", "-A")
    git(src, "commit", "-qm", "write")
    (src / "package.json").write_text(json.dumps({"scripts": {}}))
    git(src, "commit", "-qam", "remove the gate")
    base = git(src, "rev-parse", "HEAD").stdout.strip()
    _write(src, PLAN, HEAD_TEXT + FILLER + LINE)
    git(src, "commit", "-qam", "move the line")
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
        ["git", "-C", str(clone), "log", "-p", base, "--", PLAN],
        capture_output=True,
        text=True,
        check=False,
        env={**os.environ, "GIT_NO_LAZY_FETCH": "1"},
    )
    assert blind.returncode != 0, "the clone already holds the history; the control tests nothing"
    lineno = 2 + FILLER.count("\n") + 1
    findings = P.findings_for(clone, [(PLAN, lineno, LINE.rstrip("\n"))])
    assert len(findings) == 1, findings
    red, rot, notes, shape = P.split_rot(clone, findings, base)
    assert (len(red), len(rot), notes) == (0, 1, []), (red, rot, notes)
    assert shape["fetched"] > 0, shape
    assert 1 <= shape["fetches"] <= 3, shape
