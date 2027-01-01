"""History-sensitive gates declare their real inputs (agent/plans/PLAN-ciquick-gate-contract.md R2).

A gate whose input hash moves on every commit re-runs on every commit, however small. Diffing receipts one record-only commit apart on 2026-11-28 named two shapes: check:ci-swallowed-failures declared `.ci/**`, so a write to the record file `.ci/config/carried-reds.json` moved it; and the build producers build:packages and build:cli declared no paths, so their artifact hash moved on any tracked change and took every dependent gate (check:test-cli, check:test-shared, ...) with it. The i18n history gates (check:ci-i18n-ledger-growth, check:ci-i18n-locale-only) are asserted beside them, so a regression there is caught too.

The TS hasher is driven for real (`input-hash.ts --print-corpus <tree>`) on trees built from HEAD with one blob changed in a scratch index; nothing is mocked. For each gate: an unrelated one-file change leaves its input hash unchanged, and a change to a file it reads moves it.
"""

import concurrent.futures
import json
import os
import shutil
import subprocess
import tempfile

import pytest

from rediacc_ci import core_lease, paths

ROOT = paths.repo_root()
# One worker for the whole module: `corpora` hashes eight whole trees, and without the group its twelve cases spread over the workers, each of which built it again. On 2026-12-23 four workers did, 32 hashers at once and about 1,600 CPU seconds, the memory peak of the whole gate.
XDIST_GROUP = "history-inputs"
# The commit the trees are built from. A candidate is judged by building a commit-tree object and pointing this constant at it in a scratch copy; reading it from the environment would be an undeclared input (check:ci-env-registry).
BASE = "HEAD"


UNRELATED = "docs/agent-reference/TRAPS.md"
RECORD = ".ci/config/carried-reds.json"
# gate -> (an unrelated path whose change must not move it, a path it reads whose change must)
CASES = {
    "check:ci-swallowed-failures": (RECORD, ".ci/rediacc_ci/quality/swallowed_failures.py"),
    "check:test-cli": (UNRELATED, "packages/shared/package.json"),
    "check:ci-i18n-ledger-growth": (UNRELATED, "packages/www/src/i18n/translations/en.json"),
    "check:ci-i18n-locale-only": (UNRELATED, "packages/www/src/i18n/translations/en.json"),
    # The two producers whose paths R2 rewrote: an undeclared input there moves every dependent gate's artifact hash.
    "build:packages": (UNRELATED, "packages/shared/src/index.ts"),
    "build:cli": (UNRELATED, "packages/cli/src/cli.ts"),
}


def _git(*args, env=None, stdin=None):
    r = subprocess.run(
        ["git", *args],
        cwd=ROOT,
        check=False,
        capture_output=True,
        text=True,
        env=env,
        input=stdin,
    )
    assert r.returncode == 0, "git %s rc=%d\n%s" % (" ".join(args), r.returncode, r.stderr)
    return r.stdout.strip()


def _tree_with_change(rel):
    """BASE's tree with `rel`'s blob replaced by its text there plus one line."""
    blob = _git(
        "hash-object", "-w", "--stdin", stdin=_git("show", "%s:%s" % (BASE, rel)) + "\nprobe\n"
    )
    mode = _git("ls-tree", BASE, "--", rel).split()[0]
    with tempfile.TemporaryDirectory() as tmp:
        index = os.path.join(tmp, "index")
        # The scratch index is named through GIT_INDEX_FILE, never `--index-output`: that flag still takes the checkout's own index.lock while it writes, so two xdist workers (or a commit running beside the suite) collided on it and read-tree died with rc=128.
        env = {**os.environ, "GIT_INDEX_FILE": index}
        _git("read-tree", BASE, env=env)
        _git("update-index", "--cacheinfo", "%s,%s,%s" % (mode, blob, rel), env=env)
        return _git("write-tree", env=env)


def _corpus(tree):
    # A missing node fails the module, never skips it: a skip would report the history-inputs check green with zero assertions run.
    assert shutil.which("npx"), "npx not installed: the TS hasher cannot run"
    assert shutil.which("node"), "node not installed: the TS hasher cannot run"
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
    # One hasher process per tree, side by side up to the cores this run was granted: each is tens of CPU seconds and some 400 MB, and they share nothing.
    workers = min(len(trees), core_lease.granted_cores())
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        done = {k: pool.submit(_corpus, t) for k, t in trees.items()}
        return {k: f.result() for k, f in done.items()}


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


@pytest.mark.parametrize("gate", sorted(CASES))
def test_history_inputs_read_file_moves_hash(corpora, gate):
    _unrelated, read = CASES[gate]
    before = corpora["head"][gate]["inputHash"]
    assert before is not None, "%s is uncarriable at HEAD (%s)" % (
        gate,
        corpora["head"][gate]["reason"],
    )
    after = corpora[read][gate]["inputHash"]
    assert after is not None, "%s: the changed-tree corpus left no input hash (%s)" % (
        gate,
        corpora[read][gate]["reason"],
    )
    assert after != before, "%s: a change to %s, which it reads, left its input hash unchanged" % (
        gate,
        read,
    )
