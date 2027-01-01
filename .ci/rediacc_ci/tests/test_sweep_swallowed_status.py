"""A failed helper must stop the run that feeds a remote database or a gate verdict.

Each defect is driven red against a fake binary on a scratch PATH (nothing real is called), and each has a silent control: the same call with a binary that succeeds must keep working, so a test that passes only because the fake always fails cannot hide.

* `clone_d1.build_import_sql` wrote `import.sql` from `sed` and `cat` and ignored both statuses, so a dump cut off by a failed `cat` was still run against the target D1 database.
* `editorconfig.tracked_files` read a failed `git ls-files` as an empty corpus, and an empty corpus has no findings.
"""

import os
import pathlib
import shutil
import subprocess

import pytest

from rediacc_ci.deploy import clone_d1
from rediacc_ci.quality import editorconfig


def _fake(bin_dir: pathlib.Path, name: str, body: str) -> None:
    path = bin_dir / name
    path.write_text("#!/bin/sh\n%s\n" % body, encoding="utf-8")
    path.chmod(0o755)


def _scratch_path(monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path) -> pathlib.Path:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    monkeypatch.setenv("PATH", "%s%s%s" % (bin_dir, os.pathsep, os.environ["PATH"]))
    return bin_dir


def _export(tmp_path: pathlib.Path) -> pathlib.Path:
    tmpdir = tmp_path / "work"
    tmpdir.mkdir()
    (tmpdir / "export.sql").write_text("CREATE TABLE t (id INTEGER);\nINSERT INTO t VALUES (1);\n")
    return tmpdir


@pytest.mark.parametrize("failing", ["cat", "sed"])
def test_a_failed_import_stage_stops_the_run(tmp_path, monkeypatch, capsys, failing) -> None:
    bin_dir = _scratch_path(monkeypatch, tmp_path)
    # The in-place strip also calls sed (`-i`); only the DROP-list read (`-n`) and the dump copy fail.
    real = shutil.which(failing)
    _fake(
        bin_dir,
        failing,
        'if [ "$1" = "-i" ]; then exec %s "$@"; fi\necho "%s: disk full (fixture)" >&2; exit 5'
        % (real, failing),
    )
    tmpdir = _export(tmp_path)
    with pytest.raises(clone_d1.BashExitError) as raised:
        clone_d1.build_import_sql(str(tmpdir))
    assert raised.value.code == 5
    assert "import.sql failed" in capsys.readouterr().err


def test_a_clean_import_build_still_completes(tmp_path) -> None:
    """The silent control: real sed and cat, the same call, no raise, and the dump is in the file."""
    tmpdir = _export(tmp_path)
    clone_d1.build_import_sql(str(tmpdir))
    text = (tmpdir / "import.sql").read_text()
    assert "INSERT INTO t VALUES (1);" in text


def test_a_failed_git_listing_is_not_an_empty_corpus(tmp_path, monkeypatch) -> None:
    bin_dir = _scratch_path(monkeypatch, tmp_path)
    _fake(bin_dir, "git", "echo 'fatal: not a git repository (fixture)' >&2; exit 128")
    with pytest.raises(editorconfig.TrackedFilesError, match="exited 128"):
        editorconfig.tracked_files(tmp_path)


def test_a_working_git_listing_still_lists(tmp_path) -> None:
    """The silent control: a real repository lists its tracked files."""
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    (tmp_path / "a.txt").write_text("x\n")
    subprocess.run(["git", "-C", str(tmp_path), "add", "a.txt"], check=True)
    assert editorconfig.tracked_files(tmp_path) == ["a.txt"]
