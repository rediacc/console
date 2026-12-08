"""`scripts/ops/bao-map-refresh.py`: regenerates the OpenBao secret map from the two committed Bitwarden records and reports what moved.

Everything runs on a scratch root: no network, no token, no value.
"""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

import pytest

from rediacc_ci.quality import bao_map

SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "ops" / "bao-map-refresh.py"
N = bao_map.MIN_MAP_ENTRIES


def _mod():
    spec = importlib.util.spec_from_file_location("bao_map_refresh_under_test", SCRIPT)
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _root(tmp_path: Path, names: list[str], pr_safe: tuple[str, ...] = ()) -> Path:
    cfg = tmp_path / ".ci" / "config"
    cfg.mkdir(parents=True)
    (cfg / "bws-secret-map.json").write_text(json.dumps({"secrets": {n: {} for n in names}}))
    (cfg / "bws-pr-path.json").write_text(
        json.dumps({"names": {n: {"class": "pr-safe"} for n in pr_safe}})
    )
    return tmp_path


def _names(count: int = N + 2) -> list[str]:
    return ["NAME_%03d" % i for i in range(count)]


def test_a_missing_map_is_written_from_the_records_with_class_prefixes(tmp_path, capsys):
    root = _root(tmp_path, [*_names(), "ENTERPRISE_X"], pr_safe=("NAME_000",))
    assert _mod().run(root, dry_run=False) == 0
    doc = json.loads((root / bao_map.MAP_REL).read_text())
    assert doc["secrets"]["NAME_000"] == "ci/pr-safe/NAME_000"
    assert doc["secrets"]["NAME_001"] == "ci/release/NAME_001"
    assert doc["secrets"]["ENTERPRISE_X"] == "enterprise/_shared/ENTERPRISE_X"
    assert "wrote .ci/config/bao-secret-map.json" in capsys.readouterr().out


def test_dry_run_reports_a_stale_map_and_changes_nothing(tmp_path, capsys):
    root = _root(tmp_path, _names())
    mod = _mod()
    assert mod.run(root, dry_run=False) == 0
    capsys.readouterr()
    before = (root / bao_map.MAP_REL).read_text()
    bws = root / ".ci/config/bws-secret-map.json"
    doc = json.loads(bws.read_text())
    doc["secrets"]["NEW_ONE"] = {}
    bws.write_text(json.dumps(doc))
    assert mod.run(root, dry_run=True) == 1
    out = capsys.readouterr().out
    assert "added: 1 NEW_ONE" in out
    assert "stale" in out
    assert (root / bao_map.MAP_REL).read_text() == before
    assert mod.run(root, dry_run=False) == 0
    assert mod.run(root, dry_run=True) == 0
    assert "current:" in capsys.readouterr().out


def test_removed_and_moved_names_are_counted(tmp_path, capsys):
    root = _root(tmp_path, _names())
    mod = _mod()
    mod.run(root, dry_run=False)
    capsys.readouterr()
    (root / ".ci/config/bws-pr-path.json").write_text(
        json.dumps({"names": {"NAME_002": {"class": "pr-safe"}}})
    )
    bws = root / ".ci/config/bws-secret-map.json"
    doc = json.loads(bws.read_text())
    del doc["secrets"]["NAME_003"]
    bws.write_text(json.dumps(doc))
    assert mod.run(root, dry_run=True) == 1
    out = capsys.readouterr().out
    assert "removed: 1 NAME_003" in out
    assert "moved: 1 NAME_002" in out


def test_a_vacuous_map_is_refused_and_never_written(tmp_path, capsys):
    root = _root(tmp_path, _names(N - 1))
    assert _mod().run(root, dry_run=False) == 1
    assert "vacuous" in capsys.readouterr().err
    assert not (root / bao_map.MAP_REL).exists()


def test_an_unreadable_record_is_a_refusal_naming_it(tmp_path, capsys):
    root = _root(tmp_path, _names())
    (root / ".ci/config/bws-pr-path.json").write_text("{not json")
    assert _mod().run(root, dry_run=False) == 1
    assert "cannot read the records" in capsys.readouterr().err


def test_an_unknown_argument_is_a_usage_error():
    assert _mod().main(["--token", "x"]) == 2


def test_the_committed_map_is_current_with_the_committed_records(capsys):
    """The real tree: the refresh finds nothing to change, so the script and the gate agree."""
    assert _mod().main(["--dry-run"]) == 0
    assert "current:" in capsys.readouterr().out


@pytest.mark.parametrize("flag", ["--write", "--check"])
def test_flags_other_than_dry_run_are_refused(flag):
    assert _mod().main([flag]) == 2
