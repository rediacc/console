"""The Stop hook's gate-contract duty (agent/plans/PLAN-ciquick-gate-contract.md C3).

A scratch git repository holds the baseline at a base commit; the working copy then grows it, drains it or leaves it alone. A grown baseline blocks at on through the `gate-contract` effort row (the `phantom-gate` shape), advises where a row puts its advise level below its block level and is off at quiet, an unchanged or drained baseline is silent, and a base that predates the file is silent too.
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
TABLE = {"checks": {"gate-contract": {"block": "on"}}}
# A row the tuner demoted: recorded, never shown, at either level.
DEMOTED = {"checks": {"gate-contract": {"block": "none"}}}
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


def test_grown_baseline_blocks_at_on(repo):
    put(
        repo, {**BASE_DOC, "wholeTree": {**BASE_DOC["wholeTree"], "check:ci-new": "BLOCKER: x" * 5}}
    )
    level, text = GC.verdict(repo, "on", TABLE)
    assert level == "block"
    assert "check:ci-new" in text
    assert "wholeTree +1" in text
    assert "path-trace.ts --gate" in text
    assert "--write-baseline" in text


def test_same_fixture_is_off_at_off_and_under_a_demoted_row(repo):
    put(
        repo, {**BASE_DOC, "wholeTree": {**BASE_DOC["wholeTree"], "check:ci-new": "BLOCKER: x" * 5}}
    )
    level, text = GC.verdict(repo, "off", TABLE)
    assert level == "off"
    assert "check:ci-new" in text
    assert GC.verdict(repo, "on", TABLE)[0] == "block"
    assert GC.verdict(repo, "on", DEMOTED)[0] == "off"


def test_new_over_budget_gate_is_owed(repo):
    put(repo, {**BASE_DOC, "overBudget": {"check:ci-slowpoke": "BLOCKER: measured over"}})
    level, text = GC.verdict(repo, "on", TABLE)
    assert level == "block"
    assert "overBudget +1: check:ci-slowpoke" in text


def test_merge_base_found_through_main(repo):
    put(
        repo, {**BASE_DOC, "wholeTree": {**BASE_DOC["wholeTree"], "check:ci-new": "BLOCKER: x" * 5}}
    )
    assert GC.merge_base(repo) == head(repo)
    assert GC.grown(repo) == {"wholeTree": ["check:ci-new"]}


def test_control_unchanged_baseline_is_silent(repo):
    assert GC.verdict(repo, "on", TABLE) == (None, None)
    assert GC.verdict(repo, "on", TABLE) == (None, None)


def test_control_drained_baseline_is_silent(repo):
    put(repo, {**BASE_DOC, "wholeTree": {}})
    assert GC.verdict(repo, "on", TABLE) == (None, None)


def test_control_base_without_the_file_is_silent(tmp_path):
    git(tmp_path, "init", "-q", "-b", "work")
    (tmp_path / "README").write_text("x\n", encoding="utf-8")
    git(tmp_path, "add", ".")
    git(tmp_path, "commit", "-qm", "base")
    git(tmp_path, "branch", "main")
    put(tmp_path, BASE_DOC)
    assert GC.verdict(tmp_path, "on", TABLE) == (None, None)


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
    assert GC.verdict(repo, "off")[0] == "off"
    assert GC.verdict(repo, "on")[0] == "block"
    monkeypatch.setattr(GC.wl_effort, "load", lambda _path=None: (DEMOTED, ""))
    assert GC.verdict(repo, "on")[0] == "off"


def test_default_table_without_the_row_blocks_at_every_level(repo, monkeypatch):
    """The docstring's fail-closed clause: an effort table that does not carry `gate-contract` blocks even at off."""
    _grow(repo)
    monkeypatch.setattr(GC.wl_effort, "load", lambda _path=None: ({"checks": {}}, ""))
    assert GC.verdict(repo, "off")[0] == "block"


def test_unimportable_policy_seam_is_reported_not_silent(repo, monkeypatch):
    """Reviews 50e4cc01.1: with rediacc_ci not importable the duty says the baseline could not be measured; it never passes as a clean baseline."""
    _grow(repo)
    monkeypatch.setattr(GC, "_BASELINE_REL", [])
    monkeypatch.setitem(sys.modules, "rediacc_ci.policy_paths", None)
    with pytest.raises(ImportError):
        GC.grown(repo, head(repo))
    out = GC.text(repo, head(repo))
    assert out is not None
    assert "could not be measured" in out
    assert GC.verdict(repo, "on", TABLE)[0] == "block"


def test_hop_file_syntax_error_is_the_same_loud_failure(repo, monkeypatch, tmp_path):
    """Review 50e4cc01.3: a hop file that raises SyntaxError while loading folds into the unmeasured report."""
    bad = tmp_path / "syspath_bad.py"
    bad.write_text("def (:\n", encoding="utf-8")
    monkeypatch.setattr(GC, "_BASELINE_REL", [])
    monkeypatch.setattr(GC, "SYSPATH_HOP", bad)
    out = GC.text(repo, head(repo))
    assert out is not None
    assert "could not be measured" in out


@pytest.mark.parametrize(
    "hop",
    [
        "def import_from_ci(_name):\n    raise SyntaxError('policy_paths.py line 1')\n",
        (
            "import types\n"
            "def _bad(_name):\n    raise ValueError('no such policy file')\n"
            "def import_from_ci(_name):\n    return types.SimpleNamespace(policy_rel=_bad)\n"
        ),
    ],
    ids=["policy-paths-syntax-error", "policy-rel-raises"],
)
def test_a_policy_paths_failure_past_the_hop_is_the_same_loud_failure(
    repo, monkeypatch, tmp_path, hop
):
    """Review 916f0783.1: a SyntaxError from policy_paths.py or a raising policy_rel folds into the unmeasured report too."""
    planted = tmp_path / "syspath_hop.py"
    planted.write_text(hop, encoding="utf-8")
    monkeypatch.setattr(GC, "_BASELINE_REL", [])
    monkeypatch.setattr(GC, "SYSPATH_HOP", planted)
    with pytest.raises(ImportError):
        GC.baseline_rel()
    out = GC.text(repo, head(repo))
    assert out is not None
    assert "could not be measured" in out


def test_control_loadable_seam_unchanged_baseline_stays_silent(repo):
    assert GC.text(repo, head(repo)) is None
