"""A conflicted index counts each path once (review finding e77a7b1b.1).

`git ls-files` lists an unmerged path once per stage (1, 2 and 3), so a `gen-docs.ts --write` run while a rebase stood at a conflict counted the conflicted file three times: lease 494's first commit landed `.ci/rediacc_ci/tests | 753` against a real 751, and the next commit's regeneration corrected it. `doc-providers.ts` (`lsFilesIndexed`) and the pins driver's `listFiles` now keep one entry per path.

Each case builds a fixture repository whose index holds one unmerged `.py` file and runs the exported reader under tsx. The control is the same repository with the conflict resolved.
"""

import json
import subprocess

import pytest

from rediacc_ci import paths

ROOT = paths.repo_root()
TSX = ROOT / "node_modules" / ".bin" / "tsx"

CI_TREE = """
import { ciTreeProvider } from %s;
process.stdout.write(JSON.stringify(ciTreeProvider.rows(%s)));
"""
LIST_FILES = """
import { listFiles } from %s;
process.stdout.write(JSON.stringify(listFiles(%s, '.', ['**/*.py'])));
"""


def _git(cwd, *args):
    return subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True, check=False)


def _conflicted(tmp_path):
    repo = tmp_path / "repo"
    (repo / ".ci" / "t").mkdir(parents=True)
    _git(repo, "init", "-q", "-b", "live")
    _git(repo, "config", "user.email", "t@example.invalid")
    _git(repo, "config", "user.name", "t")
    (repo / ".ci" / "t" / "a.py").write_text("a\n")
    (repo / ".ci" / "t" / "b.py").write_text("b\n")
    _git(repo, "add", "--", ".")
    _git(repo, "commit", "-q", "-m", "base")
    _git(repo, "switch", "-q", "-c", "side")
    (repo / ".ci" / "t" / "a.py").write_text("side\n")
    _git(repo, "commit", "-q", "-am", "side")
    _git(repo, "switch", "-q", "live")
    (repo / ".ci" / "t" / "a.py").write_text("live\n")
    _git(repo, "commit", "-q", "-am", "live")
    assert _git(repo, "merge", "-q", "side").returncode != 0, "SETUP: the merge must conflict"
    stages = _git(repo, "ls-files", "-s", "--", ".ci/t/a.py").stdout.splitlines()
    assert len(stages) == 3, "SETUP: the index holds the three stages of a.py: %r" % stages
    return repo


def _run(source, module, repo):
    script = source % (json.dumps(str(ROOT / module)), json.dumps(str(repo)))
    done = subprocess.run(
        [str(TSX), "--eval", script], cwd=str(ROOT), capture_output=True, text=True, check=False
    )
    assert done.returncode == 0, done.stderr
    return json.loads(done.stdout)


@pytest.fixture
def conflicted(tmp_path):
    return _conflicted(tmp_path)


def test_the_ci_tree_counts_a_conflicted_file_once(conflicted):
    rows = _run(CI_TREE, "scripts/lib/doc-providers.ts", conflicted)
    assert rows == [{"key": ".ci/t", "cells": [".ci/t", "2", ".py 2"]}], rows


def test_the_pins_listing_names_a_conflicted_file_once(conflicted):
    assert _run(LIST_FILES, "scripts/lib/pins/drivers/shared.ts", conflicted) == [
        ".ci/t/a.py",
        ".ci/t/b.py",
    ]


def test_control_a_resolved_index_counts_the_same(conflicted):
    (conflicted / ".ci" / "t" / "a.py").write_text("resolved\n")
    _git(conflicted, "add", "--", ".ci/t/a.py")
    rows = _run(CI_TREE, "scripts/lib/doc-providers.ts", conflicted)
    assert rows == [{"key": ".ci/t", "cells": [".ci/t", "2", ".py 2"]}], rows
