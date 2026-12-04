"""The Stop hook's gate-contract duty (agent/plans/PLAN-ciquick-gate-contract.md C3).

A scratch git repository holds the baseline at a base commit; the working copy then grows it, drains it or leaves it alone. A grown baseline blocks at smart through the `gate-contract` effort row (the `phantom-gate` shape), advises where a row puts its advise level below its block level and is off at quiet, an unchanged or drained baseline is silent, and a base that predates the file is silent too.
"""

from __future__ import annotations

import json
import subprocess
import sys
from typing import Any

import pytest

from rediacc_hooks.tests import wlfix

GC = wlfix.import_wl("wl_gatecontract")

# The row C3 asks for in .claude/config/effort.json, given here so the verdict does not depend on whether the table already carries it.
TABLE = {"checks": {"gate-contract": {"block": "smart", "advise": "smart"}}}
# A row whose advise level sits below its block level, for the advise verdict (`low` is retired, so the shipped row has no such gap).
ADVISING = {"checks": {"gate-contract": {"block": "high", "advise": "smart"}}}
BASE_DOC: dict[str, Any] = {
    "schema": 1,
    "wholeTree": {"check:ci-old": "BLOCKER: reads every tracked file by design"},
    "overBudget": {},
}


def git(root, *args):
    subprocess.run(
        ["git", "-C", str(root), "-c", "user.name=t", "-c", "user.email=t@t", *args],
        check=True,
        capture_output=True,
    )


def put(root, doc):
    path = root / GC.baseline_rel()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


@pytest.fixture
def repo(tmp_path):
    git(tmp_path, "init", "-q", "-b", "work")
    put(tmp_path, BASE_DOC)
    git(tmp_path, "add", ".")
    git(tmp_path, "commit", "-qm", "base")
    git(tmp_path, "branch", "main")
    return tmp_path


def head(root):
    return subprocess.run(
        ["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()


def test_grown_baseline_blocks_at_smart(repo):
    put(
        repo, {**BASE_DOC, "wholeTree": {**BASE_DOC["wholeTree"], "check:ci-new": "BLOCKER: x" * 5}}
    )
    level, text = GC.verdict(repo, "smart", TABLE)
    assert level == "block"
    assert "check:ci-new" in text
    assert "wholeTree +1" in text
    assert "path-trace.ts --gate" in text
    assert "--write-baseline" in text


def test_same_fixture_only_advises_below_the_block_level_and_is_off_at_quiet(repo):
    put(
        repo, {**BASE_DOC, "wholeTree": {**BASE_DOC["wholeTree"], "check:ci-new": "BLOCKER: x" * 5}}
    )
    level, text = GC.verdict(repo, "smart", ADVISING)
    assert level == "advise"
    assert "check:ci-new" in text
    assert GC.verdict(repo, "high", ADVISING)[0] == "block"
    assert GC.verdict(repo, "quiet", TABLE)[0] == "off"


def test_new_over_budget_gate_is_owed(repo):
    put(repo, {**BASE_DOC, "overBudget": {"check:ci-slowpoke": "BLOCKER: measured over"}})
    level, text = GC.verdict(repo, "smart", TABLE)
    assert level == "block"
    assert "overBudget +1: check:ci-slowpoke" in text


def test_merge_base_found_through_main(repo):
    put(
        repo, {**BASE_DOC, "wholeTree": {**BASE_DOC["wholeTree"], "check:ci-new": "BLOCKER: x" * 5}}
    )
    assert GC.merge_base(repo) == head(repo)
    assert GC.grown(repo) == {"wholeTree": ["check:ci-new"]}


def test_control_unchanged_baseline_is_silent(repo):
    assert GC.verdict(repo, "smart", TABLE) == (None, None)
    assert GC.verdict(repo, "high", TABLE) == (None, None)


def test_control_drained_baseline_is_silent(repo):
    put(repo, {**BASE_DOC, "wholeTree": {}})
    assert GC.verdict(repo, "smart", TABLE) == (None, None)


def test_control_base_without_the_file_is_silent(tmp_path):
    git(tmp_path, "init", "-q", "-b", "work")
    (tmp_path / "README").write_text("x\n", encoding="utf-8")
    git(tmp_path, "add", ".")
    git(tmp_path, "commit", "-qm", "base")
    git(tmp_path, "branch", "main")
    put(tmp_path, BASE_DOC)
    assert GC.verdict(tmp_path, "smart", TABLE) == (None, None)


def test_control_no_merge_base_is_silent(tmp_path):
    put(tmp_path, BASE_DOC)
    assert GC.grown(tmp_path) == {}


def _grow(repo):
    put(
        repo, {**BASE_DOC, "wholeTree": {**BASE_DOC["wholeTree"], "check:ci-new": "BLOCKER: x" * 5}}
    )


def test_default_table_is_read_through_wl_effort(repo, monkeypatch):
    """Review 4e58e902.2: the production call passes no table, so the verdict comes from the table wl_effort.load reads, not a fixture argument."""
    _grow(repo)
    monkeypatch.setattr(GC.wl_effort, "load", lambda _path=None: (TABLE, ""))
    assert GC.verdict(repo, "quiet")[0] == "off"
    assert GC.verdict(repo, "smart")[0] == "block"
    monkeypatch.setattr(GC.wl_effort, "load", lambda _path=None: (ADVISING, ""))
    assert GC.verdict(repo, "smart")[0] == "advise"


def test_default_table_without_the_row_blocks_at_every_level(repo, monkeypatch):
    """The docstring's fail-closed clause: an effort table that does not carry `gate-contract` blocks even at quiet."""
    _grow(repo)
    monkeypatch.setattr(GC.wl_effort, "load", lambda _path=None: ({"checks": {}}, ""))
    assert GC.verdict(repo, "quiet")[0] == "block"


def test_control_unimportable_policy_seam_is_silent(repo, monkeypatch):
    """Review 6a9b9cc1.1: with rediacc_ci not importable the duty is silence ("not measured"), never an ImportError out of the Stop hook."""
    _grow(repo)
    monkeypatch.setattr(GC, "_BASELINE_REL", [])
    monkeypatch.setitem(sys.modules, "rediacc_ci.policy_paths", None)
    assert GC.grown(repo, head(repo)) == {}
    assert GC.verdict(repo, "smart", TABLE) == (None, None)
