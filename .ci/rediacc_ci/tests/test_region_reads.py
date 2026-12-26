"""DI5: regions.json is the one source of every region list in the CI tooling.

Two halves. A fixture regions.json with a fourth region must reach every call site that used to hand-copy `("eu", "us", "asia")`, and a scan for a literal region tuple in non-test source must name only the two exempt files. The scan has a control: a planted tuple in a fixture file makes it fail.
"""

from __future__ import annotations

import importlib
import importlib.util
import json
import re
import subprocess
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.core import regions as region_reader
from rediacc_ci.enterprise import registry
from rediacc_ci.proof import live_tier

if TYPE_CHECKING:
    import pathlib

# A literal of the three shared regions in any bracket and quote style.
LITERAL = re.compile(r"""[(\[]\s*(["'])eu\1\s*,\s*(["'])us\2\s*,\s*(["'])asia\3\s*[,)\]]""")
SCAN_ROOTS = (".ci/rediacc_ci", ".ci/scripts", ".claude/hooks", ".claude/rediacc_hooks")
# control_db.py keeps the SQL CHECK under its BLOCKER exemption; region_consistency_controls.py plants the literal on purpose.
EXEMPT = {
    ".ci/rediacc_ci/enterprise/control_db.py",
    ".ci/rediacc_ci/quality/region_consistency_controls.py",
}


# A region id the real regions.json never carries: the row-tree test plants it in the checkout only.
PROBE = "zz-row-tree-probe"


def literal_hits(root: pathlib.Path, roots: tuple[str, ...] = SCAN_ROOTS) -> list[str]:
    hits = []
    for sub in roots:
        base = root / sub
        if not base.is_dir():
            continue
        for path in sorted(base.rglob("*.py")):
            rel = path.relative_to(root).as_posix()
            parts = path.relative_to(base).parts
            if rel in EXEMPT or "tests" in parts or path.name.startswith(("test_", "test-")):
                continue
            if LITERAL.search(path.read_text(encoding="utf-8", errors="replace")):
                hits.append(rel)
    return hits


def fixture_root(tmp_path: pathlib.Path, extra_id: str = "oc") -> pathlib.Path:
    """A repo root whose regions.json is the real one plus one more region (`oc` unless `extra_id` says otherwise), with a bench."""
    doc = json.loads(paths.from_root("regions.json").read_text(encoding="utf-8"))
    extra = json.loads(json.dumps(doc["regions"][0]))
    extra["id"] = extra_id
    extra["default"] = False
    extra["d1"]["name"] = "account-%s" % extra_id
    extra["bench"]["deployable"] = True
    doc["regions"].append(extra)
    root = tmp_path / "root"
    root.mkdir()
    (root / "regions.json").write_text(json.dumps(doc), encoding="utf-8")
    return root


def test_real_tree_has_no_literal_region_tuple():
    assert literal_hits(paths.repo_root()) == []


def test_control_planted_tuple_is_found(tmp_path):
    planted = tmp_path / ".ci" / "rediacc_ci" / "ops"
    planted.mkdir(parents=True)
    (planted / "hand_copied.py").write_text('REGIONS = ("eu", "us", "asia")\n', encoding="utf-8")
    (planted / "listy.py").write_text("R = ['eu', 'us', 'asia']\n", encoding="utf-8")
    assert literal_hits(tmp_path) == [
        ".ci/rediacc_ci/ops/hand_copied.py",
        ".ci/rediacc_ci/ops/listy.py",
    ]
    # the exempt files and test files stay unflagged
    exempt = tmp_path / ".ci/rediacc_ci/enterprise"
    exempt.mkdir(parents=True)
    (exempt / "control_db.py").write_text('X = ("eu", "us", "asia")\n', encoding="utf-8")
    (planted / "test_x.py").write_text('X = ("eu", "us", "asia")\n', encoding="utf-8")
    assert len(literal_hits(tmp_path)) == 2


def test_reader_matches_the_real_file():
    ids = region_reader.region_ids()
    assert ids[:3] == ["eu", "us", "asia"]
    assert region_reader.deployable() == [
        r["id"] for r in region_reader.rows() if r.get("bench", {}).get("deployable")
    ]
    assert region_reader.proxy_target_keys()[-1] == "dev"


def test_fourth_region_reaches_the_reader(tmp_path):
    text = (fixture_root(tmp_path) / "regions.json").read_text(encoding="utf-8")
    assert region_reader.region_ids(text)[-1] == "oc"
    assert "oc" in region_reader.deployable(text)
    assert "account-oc" in region_reader.database_names(text)
    assert "bench-oc" in region_reader.proxy_target_keys(text)


CALL_SITES = (
    ("rediacc_ci.ops.login_bench", "REGIONS"),
    ("rediacc_ci.ops.root_login", "REGIONS"),
    ("rediacc_ci.ops.backup_d1", "REGIONS"),
    ("rediacc_ci.housekeeping.cf_retire", "REGIONS"),
    ("rediacc_ci.quality.backup_credential_isolation", "BENCH_REGIONS"),
    ("rediacc_ci.deploy.proxy_configs", "TARGET_KEYS"),
)


def fresh_copy(module):
    """The module's code executed again in an object of its own. Never `importlib.reload`: a reload gives the shared module new classes, and a later test in the same worker that catches `login_bench.LoginError` misses the one its caller imported before (ci:quick run 37, 2026-12-24)."""
    spec = importlib.util.find_spec(module)
    assert spec is not None
    assert spec.loader is not None
    copy = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(copy)
    return copy


@pytest.mark.parametrize(("module", "name"), CALL_SITES)
def test_fourth_region_reaches_call_site(tmp_path, monkeypatch, module, name):
    root = fixture_root(tmp_path)
    shared = importlib.import_module(module)
    before = dict(vars(shared))
    regions = tuple(getattr(shared, name))
    assert not {"oc", "bench-oc"} & set(regions)
    monkeypatch.setenv(paths.ROOT_ENV, str(root))
    copy = fresh_copy(module)
    assert "oc" in getattr(copy, name) or "bench-oc" in getattr(copy, name)
    monkeypatch.delenv(paths.ROOT_ENV)
    assert importlib.import_module(module) is shared
    assert {k for k, v in vars(shared).items() if before.get(k) is not v} == set()
    assert tuple(getattr(shared, name)) == regions


def test_registry_readers_follow_the_fixture(tmp_path, monkeypatch):
    monkeypatch.setenv(paths.ROOT_ENV, str(fixture_root(tmp_path)))
    assert registry.region_ids()[-1] == "oc"
    assert "oc" in registry.bench_region_ids()
    assert "oc" in registry.databases()
    assert "oc" in registry.databases(bench=True)


def test_live_tier_region_check_reads_the_row_tree(tmp_path, monkeypatch):
    monkeypatch.setenv(paths.ROOT_ENV, str(fixture_root(tmp_path)))
    problems = live_tier.validate_row({"region": "oc"}, checks={})
    assert not any("region 'oc'" in p for p in problems)
    bad = live_tier.validate_row({"region": "zz"}, checks={})
    assert any("region 'zz' is not null or one of eu, us, asia, oc" in p for p in bad)


def test_live_tier_region_check_reads_the_row_tree_not_the_checkout(tmp_path, monkeypatch):
    """With `root`, the region list comes from the row's own tree (`at.regions()`), never the checkout's (review 7938d3d6.2).

    The row names HEAD of the real repository; the checkout (ROOT_ENV) is a fixture that adds a region no real regions.json will ever carry (`PROBE`), so the test does not turn red when the real file legitimately gains a region of its own. A check that read the checkout would accept `PROBE`; the row's tree must refuse it. The no-root call beside it is the control that the checkout really does carry it.
    """
    repo = paths.repo_root()

    def rev(spec):
        return subprocess.run(
            ["git", "-C", str(repo), "rev-parse", spec], capture_output=True, text=True, check=True
        ).stdout.strip()

    row = {"region": PROBE, "head": rev("HEAD"), "tree": rev("HEAD^{tree}")}
    monkeypatch.setenv(paths.ROOT_ENV, str(fixture_root(tmp_path, PROBE)))
    assert not any(f"region '{PROBE}'" in p for p in live_tier.validate_row(dict(row), checks={}))
    at_tree = live_tier.validate_row(dict(row), checks={}, root=repo)
    # The listed names are the real file's and are not spelled here: the claim is that the row's tree refuses PROBE, not which regions the file carries (review c4ee3896.1).
    assert any(f"region '{PROBE}' is not null or one of " in p for p in at_tree), at_tree
