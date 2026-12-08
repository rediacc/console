"""`rediacc_ci.quality.bao_map` driven through its real entry point, in both directions.

The module's own selftest proves the rule functions on in-memory text. This file proves the CLI: the `BAO_MAP_ROOT` seam reaches the same scan over a fixture tree, each planted defect (an unmapped requested name, a path whose class disagrees with its pr-path class, a stale map, a pull-request token step asking for a release name) turns the exit code red and names its subject, the clean fixture and the real tree stay green, and `--write` regenerates exactly what the gate demands.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest

from rediacc_ci import paths
from rediacc_ci.quality import bao_map as gate

ROOT = paths.repo_root()

BWS = {
    "secrets": {
        **{"REL_%02d" % i: {"id": "x", "project": "release"} for i in range(30)},
        "PR_ONE": {"id": "x", "project": "release"},
        "ENTERPRISE_PEPPER": {"id": "x", "project": "release"},
    }
}
PR_PATH = {
    "names": {
        **{"REL_%02d" % i: {"class": "release-only", "reason": "BLOCKER: x"} for i in range(30)},
        "PR_ONE": {"class": "pr-safe"},
        "ENTERPRISE_PEPPER": {"class": "release-only", "reason": "BLOCKER: x"},
    }
}

WORKFLOW_OK = """\
name: demo
on: push
jobs:
  release:
    runs-on: ubuntu-latest
    steps:
      - uses: ./.github/actions/bao-secrets
        with:
          role: release
          secrets: |
            REL_01 > OUT_ONE
            PR_ONE
      - run: echo done
  pr:
    runs-on: ubuntu-latest
    steps:
      - name: fetch
        uses: ./.github/actions/bao-secrets
        with:
          token: ${{ secrets.BAO_PR_TOKEN }}
          secrets: |
            PR_ONE  # pr-safe only
"""


@pytest.fixture
def tree():
    with tempfile.TemporaryDirectory(prefix="bao-map-") as raw:
        root = Path(raw)
        cfg = root / ".ci" / "config"
        cfg.mkdir(parents=True)
        (root / ".github" / "workflows").mkdir(parents=True)
        (cfg / "bws-secret-map.json").write_text(json.dumps(BWS), encoding="utf-8")
        (cfg / "bws-pr-path.json").write_text(json.dumps(PR_PATH), encoding="utf-8")
        (root / ".github" / "workflows" / "demo.yml").write_text(WORKFLOW_OK, encoding="utf-8")
        yield root


def _run(root: Path | None, *args: str) -> subprocess.CompletedProcess:
    env = dict(os.environ, PYTHONPATH=str(ROOT / ".ci"))
    env.pop("BAO_MAP_ROOT", None)
    if root is not None:
        env["BAO_MAP_ROOT"] = str(root)
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.quality.bao_map", *args],
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
        check=False,
    )


def _write(root: Path) -> None:
    proc = _run(root, "--write")
    assert proc.returncode == 0, proc.stderr


def test_generate_classes():
    doc = gate.generate(BWS, PR_PATH)
    assert doc["secrets"]["REL_01"] == "ci/release/REL_01"
    assert doc["secrets"]["PR_ONE"] == "ci/pr-safe/PR_ONE"
    assert doc["secrets"]["ENTERPRISE_PEPPER"] == "enterprise/_shared/ENTERPRISE_PEPPER"
    assert "$why" in doc
    assert doc["addr"] == "https://bao.rediacc.io"
    assert list(doc["secrets"]) == sorted(doc["secrets"])


def test_selftest_passes():
    proc = _run(None, "--selftest")
    assert proc.returncode == 0, proc.stdout + proc.stderr


def test_clean_fixture_is_green(tree):
    _write(tree)
    proc = _run(tree)
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "3 requested name(s)" in proc.stdout


def test_missing_map_is_red(tree):
    proc = _run(tree)
    assert proc.returncode == 1
    assert "bao-secret-map.json" in proc.stderr


def test_unmapped_requested_name_is_red(tree):
    _write(tree)
    wf = tree / ".github" / "workflows" / "demo.yml"
    wf.write_text(
        WORKFLOW_OK.replace("PR_ONE\n      - run", "PR_ONE\n            NOT_A_SECRET\n      - run"),
        encoding="utf-8",
    )
    proc = _run(tree)
    assert proc.returncode == 1
    assert "NOT_A_SECRET" in proc.stderr
    assert "demo.yml:" in proc.stderr


def test_class_mismatch_is_red(tree):
    _write(tree)
    path = tree / ".ci" / "config" / "bao-secret-map.json"
    doc = json.loads(path.read_text())
    doc["secrets"]["REL_02"] = "ci/pr-safe/REL_02"
    path.write_text(json.dumps(doc))
    proc = _run(tree)
    assert proc.returncode == 1
    assert "REL_02" in proc.stderr
    assert "release-only" in proc.stderr


def test_stale_map_is_red(tree):
    _write(tree)
    bws = json.loads(json.dumps(BWS))
    bws["secrets"]["BRAND_NEW"] = {"id": "x", "project": "release"}
    (tree / ".ci" / "config" / "bws-secret-map.json").write_text(json.dumps(bws))
    pr = json.loads(json.dumps(PR_PATH))
    pr["names"]["BRAND_NEW"] = {"class": "release-only", "reason": "BLOCKER: x"}
    (tree / ".ci" / "config" / "bws-pr-path.json").write_text(json.dumps(pr))
    proc = _run(tree)
    assert proc.returncode == 1
    assert "BRAND_NEW" in proc.stderr
    assert "--write" in proc.stderr
    _write(tree)
    assert _run(tree).returncode == 0


def test_pr_token_step_asking_for_a_release_name_is_red(tree):
    _write(tree)
    wf = tree / ".github" / "workflows" / "demo.yml"
    wf.write_text(WORKFLOW_OK.replace("PR_ONE  # pr-safe only", "REL_03"), encoding="utf-8")
    proc = _run(tree)
    assert proc.returncode == 1
    assert "REL_03" in proc.stderr
    assert "BAO_PR_TOKEN" in proc.stderr


def test_vacuous_map_is_red(tree):
    (tree / ".ci" / "config" / "bao-secret-map.json").write_text(json.dumps({"secrets": {}}))
    proc = _run(tree)
    assert proc.returncode == 1


def test_real_tree_is_green():
    proc = _run(None)
    assert proc.returncode == 0, proc.stdout + proc.stderr
    committed = json.loads((ROOT / ".ci" / "config" / "bao-secret-map.json").read_text())
    bws = json.loads((ROOT / ".ci" / "config" / "bws-secret-map.json").read_text())
    assert set(committed["secrets"]) == set(bws["secrets"])
