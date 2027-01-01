"""`scripts/ops/bao-map-refresh.py`: regenerates the OpenBao secret map and its policy files from the committed records (Bitwarden names, pr-path classes, workflow requests, consumer profiles and the map's own class lists) and reports what moved.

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

# NAME_001 is requested by a job with no environment (ci/main/), NAME_002 by a job under `release` (ci/deploy/).
WORKFLOW = """name: ci
on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: ./.github/actions/bws-secrets
        with:
          secrets: |
            NAME_001
  ship:
    runs-on: ubuntu-latest
    environment: release
    steps:
      - uses: ./.github/actions/bws-secrets
        with:
          secrets: |
            NAME_002
"""


def _mod():
    spec = importlib.util.spec_from_file_location("bao_map_refresh_under_test", SCRIPT)
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _root(
    tmp_path: Path,
    names: list[str],
    pr_safe: tuple[str, ...] = (),
    unread: tuple[str, ...] = (),
) -> Path:
    """A scratch tree: every name but the `unread` ones is bound by one consumer profile, so it lands under ci/local/ unless a stronger rule places it."""
    cfg = tmp_path / ".ci" / "config"
    cfg.mkdir(parents=True)
    (cfg / "bws-secret-map.json").write_text(
        json.dumps({"secrets": {n: {} for n in [*names, *unread]}})
    )
    (cfg / "bws-pr-path.json").write_text(
        json.dumps({"names": {n: {"class": "pr-safe"} for n in pr_safe}})
    )
    _profile(tmp_path, names)
    wf = tmp_path / ".github" / "workflows"
    wf.mkdir(parents=True)
    (wf / "ci.yml").write_text(WORKFLOW)
    return tmp_path


def _profile(root: Path, names: list[str]) -> None:
    (root / bao_map.SUPPLY_REL).write_text(json.dumps({"consumers": {"ops": {"required": names}}}))


def _names(count: int = N + 2) -> list[str]:
    return ["NAME_%03d" % i for i in range(count)]


def test_a_missing_map_is_written_with_every_placement_rule_and_its_policies(tmp_path, capsys):
    root = _root(tmp_path, [*_names(), "ENTERPRISE_X"], pr_safe=("NAME_000",), unread=("UNREAD",))
    assert _mod().run(root, dry_run=False) == 0
    doc = json.loads((root / bao_map.MAP_REL).read_text())
    assert doc["secrets"]["NAME_000"] == "ci/pr-safe/NAME_000"
    assert doc["secrets"]["NAME_001"] == "ci/main/NAME_001"
    assert doc["secrets"]["NAME_002"] == "ci/deploy/NAME_002"
    assert doc["secrets"]["NAME_003"] == "ci/local/NAME_003"
    assert doc["secrets"]["ENTERPRISE_X"] == "enterprise/_shared/ENTERPRISE_X"
    assert "UNREAD" not in doc["secrets"]
    assert doc["pending"] == ["UNREAD"]
    assert not any(p.startswith("ci/release/") for p in doc["secrets"].values())
    assert bao_map.committed_policy_files(root) == bao_map.render_policy_files(doc)
    out = capsys.readouterr().out
    assert "wrote .ci/config/bao-secret-map.json" in out
    assert "1 pending decision" in out


def test_the_committed_class_lists_under_the_root_are_read(tmp_path, capsys):
    """A pending name moved into the scratch map's `bin` list lands under admin/bin/: the classes come from the root given, not the live tree."""
    root = _root(tmp_path, _names(), unread=("UNREAD",))
    mod = _mod()
    assert mod.run(root, dry_run=False) == 0
    target = root / bao_map.MAP_REL
    doc = json.loads(target.read_text())
    doc["classes"]["bin"] = ["UNREAD"]
    target.write_text(json.dumps(doc))
    capsys.readouterr()
    assert mod.run(root, dry_run=True) == 1
    assert "added: 1 UNREAD" in capsys.readouterr().out
    assert mod.run(root, dry_run=False) == 0
    doc = json.loads(target.read_text())
    assert doc["secrets"]["UNREAD"] == "admin/bin/UNREAD"
    assert doc["pending"] == []
    assert mod.run(root, dry_run=True) == 0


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
    _profile(root, [*_names(), "NEW_ONE"])
    assert mod.run(root, dry_run=True) == 1
    out = capsys.readouterr().out
    assert "added: 1 NEW_ONE" in out
    assert "stale" in out
    assert (root / bao_map.MAP_REL).read_text() == before
    assert mod.run(root, dry_run=False) == 0
    assert mod.run(root, dry_run=True) == 0
    assert "current:" in capsys.readouterr().out


def test_a_stale_policy_file_alone_is_stale(tmp_path, capsys):
    root = _root(tmp_path, _names())
    mod = _mod()
    assert mod.run(root, dry_run=False) == 0
    hcl = root / bao_map.POLICY_DIR_REL / "policies" / "local-release.hcl"
    hcl.write_text(hcl.read_text() + "# hand edit\n")
    capsys.readouterr()
    assert mod.run(root, dry_run=True) == 1
    assert "stale" in capsys.readouterr().out
    assert mod.run(root, dry_run=False) == 0
    assert "# hand edit" not in hcl.read_text()


def test_removed_and_moved_names_are_counted(tmp_path, capsys):
    root = _root(tmp_path, _names())
    mod = _mod()
    mod.run(root, dry_run=False)
    capsys.readouterr()
    (root / ".ci/config/bws-pr-path.json").write_text(
        json.dumps({"names": {"NAME_003": {"class": "pr-safe"}}})
    )
    bws = root / ".ci/config/bws-secret-map.json"
    doc = json.loads(bws.read_text())
    del doc["secrets"]["NAME_004"]
    bws.write_text(json.dumps(doc))
    assert mod.run(root, dry_run=True) == 1
    out = capsys.readouterr().out
    assert "removed: 1 NAME_004" in out
    assert "moved: 1 NAME_003" in out


def test_a_workflow_request_moves_a_profiled_name_to_main(tmp_path, capsys):
    root = _root(tmp_path, _names())
    mod = _mod()
    mod.run(root, dry_run=False)
    capsys.readouterr()
    wf = root / ".github/workflows/ci.yml"
    wf.write_text(
        wf.read_text().replace(
            "            NAME_001\n", "            NAME_001\n            NAME_005\n", 1
        )
    )
    assert mod.run(root, dry_run=True) == 1
    assert "moved: 1 NAME_005" in capsys.readouterr().out


def test_a_vacuous_map_is_refused_and_never_written(tmp_path, capsys):
    root = _root(tmp_path, _names(N - 1))
    assert _mod().run(root, dry_run=False) == 1
    assert "vacuous" in capsys.readouterr().err
    assert not (root / bao_map.MAP_REL).exists()


@pytest.mark.parametrize(
    ("rel", "text"),
    [
        (".ci/config/bws-pr-path.json", "{not json"),
        (bao_map.SUPPLY_REL, "{not json"),
        (bao_map.SUPPLY_REL, "{}"),
    ],
)
def test_an_unreadable_record_is_a_refusal_naming_it(tmp_path, capsys, rel, text):
    root = _root(tmp_path, _names())
    (root / rel).write_text(text)
    assert _mod().run(root, dry_run=False) == 1
    assert "cannot read the records" in capsys.readouterr().err
    assert not (root / bao_map.MAP_REL).exists()


def test_an_unknown_argument_is_a_usage_error():
    assert _mod().main(["--token", "x"]) == 2


def test_the_committed_map_is_current_with_the_committed_records(capsys):
    """The real tree: the refresh finds nothing to change, so the script and the gate agree."""
    assert _mod().main(["--dry-run"]) == 0
    assert "current:" in capsys.readouterr().out


@pytest.mark.parametrize("flag", ["--write", "--check"])
def test_flags_other_than_dry_run_are_refused(flag):
    assert _mod().main([flag]) == 2
