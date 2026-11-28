"""History-sensitive gates declare their real inputs (agent/plans/PLAN-ciquick-gate-contract.md R2).

A gate whose input hash moves on every commit re-runs on every commit, however small. Diffing receipts one record-only commit apart on 2026-11-28 named two shapes: check:ci-swallowed-failures declared `.ci/**`, so a write to the record file `.ci/config/carried-reds.json` moved it; and the build producers build:packages and build:cli declared no paths, so their artifact hash moved on any tracked change and took every dependent gate (check:test-cli, check:test-shared, ...) with it. The i18n history gates (check:ci-i18n-ledger-growth, check:ci-i18n-locale-only) are asserted beside them, so a regression there is caught too.

The TS hasher is driven for real (`input-hash.ts --print-corpus <tree>`) on trees built from HEAD with one blob changed in a scratch index; nothing is mocked. For each gate: an unrelated one-file change leaves its input hash unchanged, and a change to a file it reads moves it.
"""

import json
import os
import shutil
import subprocess
import tempfile

import pytest

from rediacc_ci import paths

ROOT = paths.repo_root()
# The commit the trees are built from. A candidate is judged by building a commit-tree object and pointing this constant at it in a scratch copy; reading it from the environment would be an undeclared input (check:ci-env-registry).
BASE = "HEAD"

needs_node = pytest.mark.skipif(
    shutil.which("npx") is None or shutil.which("node") is None,
    reason="npx/node not installed: the TS hasher cannot run",
)

UNRELATED = "docs/agent-reference/TRAPS.md"
RECORD = ".ci/config/carried-reds.json"
# gate -> (an unrelated path whose change must not move it, a path it reads whose change must)
CASES = {
    "check:ci-swallowed-failures": (RECORD, ".ci/rediacc_ci/quality/swallowed_failures.py"),
    "check:test-cli": (UNRELATED, "packages/shared/package.json"),
    "check:ci-i18n-ledger-growth": (UNRELATED, "packages/www/src/i18n/translations/en.json"),
    "check:ci-i18n-locale-only": (UNRELATED, "packages/www/src/i18n/translations/en.json"),
}


def _git(*args, env=None, stdin=None):
    return subprocess.run(
        ["git", *args],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
        env=env,
        input=stdin,
    ).stdout.strip()


def _tree_with_change(rel):
    """BASE's tree with `rel`'s blob replaced by its text there plus one line."""
    blob = _git(
        "hash-object", "-w", "--stdin", stdin=_git("show", "%s:%s" % (BASE, rel)) + "\nprobe\n"
    )
    mode = _git("ls-tree", BASE, "--", rel).split()[0]
    with tempfile.TemporaryDirectory() as tmp:
        index = os.path.join(tmp, "index")
        env = {**os.environ, "GIT_INDEX_FILE": index}
        _git("read-tree", "--index-output=%s" % index, BASE)
        _git("update-index", "--cacheinfo", "%s,%s,%s" % (mode, blob, rel), env=env)
        return _git("write-tree", env=env)


def _corpus(tree):
    r = subprocess.run(
        ["npx", "tsx", "scripts/ci-runner/input-hash.ts", "--print-corpus", tree],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert r.returncode == 0, "--print-corpus rc=%d\n%s" % (r.returncode, r.stderr)
    return json.loads(r.stdout)


@pytest.fixture(scope="module")
def corpora():
    trees = {"head": _git("rev-parse", "%s^{tree}" % BASE)}
    for unrelated, read in CASES.values():
        for rel in (unrelated, read):
            if rel not in trees:
                trees[rel] = _tree_with_change(rel)
    return {k: _corpus(t) for k, t in trees.items()}


@needs_node
@pytest.mark.parametrize("gate", sorted(CASES))
def test_history_inputs_unrelated_commit_keeps_hash(corpora, gate):
    unrelated, _read = CASES[gate]
    before = corpora["head"][gate]["inputHash"]
    assert before is not None, "%s is uncarriable at HEAD (%s)" % (
        gate,
        corpora["head"][gate]["reason"],
    )
    assert corpora[unrelated][gate]["inputHash"] == before, (
        "%s: a change to %s, which it never reads, moved its input hash" % (gate, unrelated)
    )


@needs_node
@pytest.mark.parametrize("gate", sorted(CASES))
def test_history_inputs_read_file_moves_hash(corpora, gate):
    _unrelated, read = CASES[gate]
    assert corpora[read][gate]["inputHash"] != corpora["head"][gate]["inputHash"], (
        "%s: a change to %s, which it reads, left its input hash unchanged" % (gate, read)
    )
