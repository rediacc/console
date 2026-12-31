"""`rediacc_ci.quality.bao_map` driven through its real entry point, in both directions.

The module's own selftest proves the rule functions on in-memory text. This file proves the CLI: the `BAO_MAP_ROOT` seam reaches the same scan over a fixture tree (Bitwarden records, consumer profiles, workflows, the committed map and its rendered policies), each planted defect turns the exit code red and names its subject, the clean fixture and the real tree stay green, `--write` regenerates exactly what the gate demands, and a line moved between class lists moves the name's path.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest

from rediacc_ci import paths
from rediacc_ci.quality import bao_map as gate

ROOT = paths.repo_root()
MAIN_NAMES = ["MAIN_%02d" % i for i in range(10)]
LOCAL_NAMES = ["LOC_%02d" % i for i in range(20)]
NAMES = [
    *MAIN_NAMES,
    *LOCAL_NAMES,
    "DEP_ONE",
    "PR_ONE",
    "ENTERPRISE_PEPPER",
    "UNUSED_ONE",
    "OLD_ONE",
]

BWS = {"secrets": {n: {"id": "x", "project": "release"} for n in NAMES}}
PR_PATH = {"names": {n: {"class": "pr-safe" if n == "PR_ONE" else "release-only"} for n in NAMES}}
SUPPLY = {
    "consumers": {
        "dev": {"why": "fixture", "required": LOCAL_NAMES[:10], "optional": []},
        "e2e": {"why": "fixture", "required": [], "optional": LOCAL_NAMES[10:]},
        "adm": {
            "why": "fixture",
            "token_file": "bws-admin-token",
            "required": ["ROT_TOKEN"],
            "optional": [],
        },
    }
}
CLASSES = {"admin": ["ROT_TOKEN"], "archive": [], "bin": [], "local": [], "openbao_only": []}

WORKFLOW_OK = (
    """\
name: demo
on: push
jobs:
  ops:
    runs-on: ubuntu-latest
    steps:
      - uses: ./.github/actions/bws-secrets
        with:
          access-token: ${{ secrets.BWS_ACCESS_TOKEN }}
          secrets: |
"""
    + "".join("            %s\n" % n for n in MAIN_NAMES)
    + """\
      - uses: ./.github/actions/bao-secrets
        with:
          role: main
          secrets: |
            MAIN_01 > OUT_ONE
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: release
    steps:
      - uses: ./.github/actions/bao-secrets
        with:
          role: release
          secrets: |
            DEP_ONE
            PR_ONE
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
)


def _put(path: Path, doc: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


@pytest.fixture
def tree():
    with tempfile.TemporaryDirectory(prefix="bao-map-") as raw:
        root = Path(raw)
        cfg = root / ".ci" / "config"
        _put(cfg / "bws-secret-map.json", BWS)
        _put(cfg / "bws-pr-path.json", PR_PATH)
        _put(cfg / "secret-supply.json", SUPPLY)
        _put(cfg / "bao-secret-map.json", {"classes": CLASSES, "secrets": {}})
        wf = root / ".github" / "workflows" / "demo.yml"
        wf.parent.mkdir(parents=True)
        wf.write_text(WORKFLOW_OK, encoding="utf-8")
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


def _map(root: Path) -> dict:
    return json.loads((root / gate.MAP_REL).read_text())


def _edit_map(root: Path, edit) -> None:
    doc = _map(root)
    edit(doc)
    _put(root / gate.MAP_REL, doc)


def _red(root: Path, *needles: str) -> str:
    proc = _run(root)
    assert proc.returncode == 1, proc.stdout + proc.stderr
    for needle in needles:
        assert needle in proc.stderr, (needle, proc.stderr)
    return proc.stderr


def test_selftest_passes():
    proc = _run(None, "--selftest")
    assert proc.returncode == 0, proc.stdout + proc.stderr


def test_write_places_every_name_by_its_reader(tree):
    _write(tree)
    doc = _map(tree)
    s = doc["secrets"]
    assert s["MAIN_03"] == "ci/main/MAIN_03"
    assert s["DEP_ONE"] == "ci/deploy/DEP_ONE"
    assert s["PR_ONE"] == "ci/pr-safe/PR_ONE"
    assert s["LOC_04"] == "ci/local/LOC_04"
    assert s["ENTERPRISE_PEPPER"] == "enterprise/_shared/ENTERPRISE_PEPPER"
    assert s["ROT_TOKEN"] == "admin/ROT_TOKEN"
    assert doc["pending"] == ["OLD_ONE", "UNUSED_ONE"]
    assert doc["classes"] == {
        **CLASSES,
        "doors": {"enforced": False, "test_names": [], "test_profiles": []},
        "reasons": {},
    }
    assert list(s) == sorted(s)
    assert (tree / gate.POLICY_DIR_REL / "policies" / "main.hcl").is_file()
    assert (tree / gate.POLICY_DIR_REL / "roles" / "release.json").is_file()


def test_clean_fixture_is_green_and_prints_pending(tree):
    _write(tree)
    proc = _run(tree)
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "4 bao-secrets name request(s)" in proc.stdout
    assert "PENDING DECISION, 2 name(s)" in proc.stdout
    assert "    UNUSED_ONE" in proc.stdout


def test_missing_map_is_red(tree):
    (tree / gate.MAP_REL).unlink()
    _red(tree, "bao-secret-map.json")


def test_unmapped_requested_name_is_red(tree):
    _write(tree)
    wf = tree / ".github" / "workflows" / "demo.yml"
    wf.write_text(
        WORKFLOW_OK.replace("            PR_ONE  #", "            NOT_A_SECRET  #"),
        encoding="utf-8",
    )
    _red(tree, "NOT_A_SECRET", "demo.yml:")


def test_pending_requested_name_names_the_decision(tree):
    _write(tree)
    wf = tree / ".github" / "workflows" / "demo.yml"
    wf.write_text(WORKFLOW_OK.replace("PR_ONE  # pr-safe only", "UNUSED_ONE"), encoding="utf-8")
    # The request itself moves UNUSED_ONE out of pending (a job with no environment requests it), so the map is stale, and the committed map still has no path for it.
    _red(tree, "UNUSED_ONE leaves pending", "UNUSED_ONE is not in", "it is pending decision")


def test_class_mismatch_is_red(tree):
    _write(tree)
    _edit_map(tree, lambda d: d["secrets"].update(MAIN_02="ci/pr-safe/MAIN_02"))
    _red(tree, "MAIN_02", "must live at")


def test_new_name_lands_in_pending_and_write_clears_the_red(tree):
    _write(tree)
    bws = json.loads(json.dumps(BWS))
    bws["secrets"]["BRAND_NEW"] = {"id": "x", "project": "release"}
    _put(tree / ".ci" / "config" / "bws-secret-map.json", bws)
    _red(tree, "BRAND_NEW -> pending", "--write")
    _write(tree)
    assert _run(tree).returncode == 0
    assert "BRAND_NEW" in _map(tree)["pending"]


def test_pr_token_step_asking_for_a_main_name_is_red(tree):
    _write(tree)
    wf = tree / ".github" / "workflows" / "demo.yml"
    wf.write_text(WORKFLOW_OK.replace("PR_ONE  # pr-safe only", "MAIN_03"), encoding="utf-8")
    _red(tree, "MAIN_03 is read with BAO_PR_TOKEN", "ci/main/MAIN_03")


def test_role_bound_to_another_environment_is_red(tree):
    _write(tree)
    wf = tree / ".github" / "workflows" / "demo.yml"
    wf.write_text(WORKFLOW_OK.replace("role: release", "role: main"), encoding="utf-8")
    _red(tree, "role main binds environment '(none)' but job deploy runs under 'release'")


def test_profile_whose_token_cannot_read_is_red(tree):
    _write(tree)
    supply = json.loads(json.dumps(SUPPLY))
    supply["consumers"]["dev"]["optional"].append("ROT_TOKEN")
    _put(tree / ".ci" / "config" / "secret-supply.json", supply)
    _red(tree, "profile dev reads with the local release token", "ROT_TOKEN at admin/ROT_TOKEN")


def test_edited_and_extra_policy_files_are_red(tree):
    _write(tree)
    hcl = tree / gate.POLICY_DIR_REL / "policies" / "main.hcl"
    hcl.write_text(hcl.read_text().replace("ci/data/main/*", "ci/data/*"))
    (tree / gate.POLICY_DIR_REL / "policies" / "root.hcl").write_text('path "*" {}\n')
    _red(tree, "policies/main.hcl differs", "policies/root.hcl is rendered from nothing")
    _write(tree)
    assert not (tree / gate.POLICY_DIR_REL / "policies" / "root.hcl").exists()
    assert _run(tree).returncode == 0


def test_moving_a_line_between_class_lists_moves_the_path(tree):
    _write(tree)
    _edit_map(tree, lambda d: d["classes"]["archive"].append("OLD_ONE"))
    _red(tree, "OLD_ONE leaves pending")
    _write(tree)
    assert _map(tree)["secrets"]["OLD_ONE"] == "admin/archive/OLD_ONE"
    _red(tree, "OLD_ONE is in the archive list with no reason")
    _edit_map(tree, lambda d: d["classes"]["reasons"].update(OLD_ONE="kept for a later reader"))
    assert _run(tree).returncode == 0
    _edit_map(
        tree,
        lambda d: (
            d["classes"]["archive"].remove("OLD_ONE"),
            d["classes"]["local"].append("OLD_ONE"),
        ),
    )
    _write(tree)
    assert _map(tree)["secrets"]["OLD_ONE"] == "ci/local/OLD_ONE"
    _red(tree, "classes.reasons names OLD_ONE")
    _edit_map(
        tree,
        lambda d: (d["classes"]["local"].remove("OLD_ONE"), d["classes"]["bin"].append("OLD_ONE")),
    )
    _write(tree)
    assert _map(tree)["secrets"]["OLD_ONE"] == "admin/bin/OLD_ONE"
    assert "OLD_ONE" not in _map(tree)["pending"]
    assert _run(tree).returncode == 0


@pytest.mark.parametrize("cls", ["archive", "bin"])
def test_a_sealed_name_opened_to_another_reader_is_red(tree, cls):
    _edit_map(tree, lambda d: d["classes"][cls].append("OLD_ONE"))
    _write(tree)
    _edit_map(
        tree,
        lambda d: d["grants"].append(
            {"path": "admin/%s/OLD_ONE" % cls, "read": ["main"], "why": "x"}
        ),
    )
    _red(tree, "sealed OLD_ONE at admin/%s/OLD_ONE is readable by local-admin, main" % cls)


def test_a_workflow_requesting_a_binned_name_is_red(tree):
    _edit_map(tree, lambda d: d["classes"]["bin"].append("DEP_ONE"))
    _write(tree)
    _red(tree, "DEP_ONE is read with role release", "admin/bin/DEP_ONE")


def test_a_name_in_two_class_lists_is_red(tree):
    _edit_map(
        tree,
        lambda d: (
            d["classes"]["archive"].append("OLD_ONE"),
            d["classes"]["bin"].append("OLD_ONE"),
        ),
    )
    _write(tree)
    _red(tree, "OLD_ONE is in both the archive and the bin class lists")


def test_vacuous_map_is_red(tree):
    _put(tree / gate.MAP_REL, {"secrets": {}})
    _red(tree, "fewer than the floor")


def test_a_generator_that_sees_no_workflow_is_red(tree):
    _write(tree)
    (tree / ".github" / "workflows" / "demo.yml").unlink()
    _red(tree, "not seeing the tree")


def test_real_tree_is_green_and_accounts_for_every_name():
    proc = _run(None)
    assert proc.returncode == 0, proc.stdout + proc.stderr
    committed = json.loads((ROOT / gate.MAP_REL).read_text())
    bws = json.loads((ROOT / gate.BWS_MAP_REL).read_text())
    listed = {n for c in gate.CLASS_PREFIX for n in committed["classes"][c]}
    placed = set(committed["secrets"]) | set(committed["pending"])
    assert set(bws["secrets"]) | listed == placed
    assert not any(p.startswith("ci/release/") for p in committed["secrets"].values())


def test_a_name_held_by_openbao_alone_is_mapped_and_unknown_to_bitwarden(tree):
    _edit_map(tree, lambda d: d["classes"]["admin"].append("SEED_ONE"))
    _edit_map(tree, lambda d: d["classes"].update(openbao_only=["SEED_ONE"]))
    _write(tree)
    assert _run(tree).returncode == 0
    assert _map(tree)["classes"]["openbao_only"] == ["SEED_ONE"]
    # A name Bitwarden's map holds has a copy there, and a name without a path has no store at all.
    _edit_map(tree, lambda d: d["classes"]["openbao_only"].append("OLD_ONE"))
    _write(tree)
    _red(tree, "OLD_ONE is listed as held by OpenBao alone and .ci/config/bws-secret-map.json")
    _edit_map(tree, lambda d: d["classes"].update(openbao_only=["SEED_ONE", "GHOST_ONE"]))
    _write(tree)
    _red(tree, "GHOST_ONE is listed as held by OpenBao alone and has no path")


def test_a_name_of_openbao_alone_may_be_local_and_behind_the_test_door(tree):
    _doors(tree, test_names=["PERSON_ONE"])
    _edit_map(tree, lambda d: d["classes"].update(local=["PERSON_ONE"]))
    _write(tree)
    # In neither place it is nobody's name.
    _red(tree, "PERSON_ONE is in the local list but not in .ci/config/bws-secret-map.json")
    _edit_map(tree, lambda d: d["classes"].update(openbao_only=["PERSON_ONE"]))
    _write(tree)
    assert _run(tree).returncode == 0
    path = "ci/data/local/PERSON_ONE"
    assert _rules(tree, "agent-test") == [(path, '["read"]')]
    assert '"update"' in dict(_rules(tree, "agent-production"))["ci/data/local/*"]


def test_what_openbao_alone_may_hold_stays_as_narrow_as_it_was(tree):
    # An admin name stays out of the test door by hand, and a name that Bitwarden still holds is not OpenBao's alone.
    _edit_map(tree, lambda d: d["classes"]["admin"].append("SEED_ONE"))
    _edit_map(tree, lambda d: d["classes"].update(local=["LOC_15"]))
    _edit_map(tree, lambda d: d["classes"].update(openbao_only=["SEED_ONE", "LOC_15"]))
    _doors(tree, test_names=["SEED_ONE"])
    _write(tree)
    _red(
        tree,
        "test_names names SEED_ONE (admin/SEED_ONE)",
        "LOC_15 is listed as held by OpenBao alone and .ci/config/bws-secret-map.json holds it too",
    )


@pytest.mark.parametrize(
    "shape", [None, "SEED_ONE", {"SEED_ONE": ""}, [["SEED_ONE"]], ["SEED_ONE "]]
)
def test_a_list_of_openbao_alone_in_the_wrong_shape_is_red_and_never_written_over(tree, shape):
    """Read as an empty list it would let every private key into Bitwarden, and `--write` would make that the record."""

    def edit(doc):
        if shape is None:
            doc["classes"].pop("openbao_only")
        else:
            doc["classes"]["openbao_only"] = shape

    _write(tree)
    _edit_map(tree, edit)
    _red(tree, "classes.openbao_only")
    before = (tree / gate.MAP_REL).read_bytes()
    proc = _run(tree, "--write")
    assert proc.returncode == 1
    assert "classes.openbao_only" in proc.stderr
    assert (tree / gate.MAP_REL).read_bytes() == before


def test_the_real_map_marks_the_names_openbao_alone_holds():
    committed = json.loads((ROOT / gate.MAP_REL).read_text())
    alone = committed["classes"]["openbao_only"]
    persons = {"BENCH_PERSONS_%s" % region for region in ("EU", "US", "ASIA")}
    assert len(alone) == 26
    assert {n for n in alone if committed["secrets"][n] == gate.LOCAL + n} == persons
    assert {committed["secrets"][n] for n in set(alone) - persons} == {
        gate.ADMIN + n for n in set(alone) - persons
    }


def test_the_real_map_gives_every_archive_and_bin_name_a_reason():
    committed = json.loads((ROOT / gate.MAP_REL).read_text())
    sealed = {*committed["classes"]["archive"], *committed["classes"]["bin"]}
    assert len(sealed) >= 30, "the archive and bin lists emptied out"
    assert {n for n in sealed if not committed["classes"]["reasons"].get(n)} == set()
    assert gate.reason_problems(committed) == []


def test_a_name_listed_in_the_real_map_without_a_reason_is_red_and_named():
    committed = json.loads((ROOT / gate.MAP_REL).read_text())
    committed["classes"]["reasons"].pop("SMTP_HOST")
    assert any("SMTP_HOST" in p for p in gate.reason_problems(committed))


def test_the_why_command_runs_from_the_repo_root():
    cmd = next(line for line in gate.WHY if "rediacc_ci.core.bao_env classes" in line)
    assert "PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env classes" in cmd


def test_write_names_a_malformed_reason_before_it_blanks_it(tree):
    _edit_map(tree, lambda d: d["classes"].update(archive=["OLD_ONE"], reasons={"OLD_ONE": 7}))
    proc = _run(tree, "--write")
    assert proc.returncode == 0, proc.stderr
    assert "OLD_ONE" in proc.stderr
    assert "reason" in proc.stderr
    assert _map(tree)["classes"]["reasons"]["OLD_ONE"] == ""


def test_write_names_a_non_dict_reasons_block_before_it_drops_it(tree):
    _edit_map(tree, lambda d: d["classes"].update(reasons=["OLD_ONE"]))
    proc = _run(tree, "--write")
    assert proc.returncode == 0, proc.stderr
    assert "reasons" in proc.stderr
    assert "dropped" in proc.stderr


def test_write_is_quiet_about_well_formed_reasons(tree):
    _edit_map(tree, lambda d: d["classes"].update(archive=["OLD_ONE"], reasons={"OLD_ONE": "kept"}))
    proc = _run(tree, "--write")
    assert proc.returncode == 0, proc.stderr
    assert proc.stderr == ""


@pytest.mark.parametrize(
    "argv", [["--wrte"], ["--selftest", "--check"], ["extra"], ["--sel"], ["--writ"]]
)
def test_main_refuses_an_unknown_argument_naming_it(argv, capsys):
    """A typo for `--write` must exit 2 naming the argument, never run the gate and report its plain verdict.

    `--sel` is an unambiguous PREFIX of `--selftest`: a parser that expands prefixes would run the selftest here (and take `--writ` as `--write`, regenerating the map), so a prefix is refused like any other unknown argument.
    """
    with pytest.raises(SystemExit) as exc:
        gate.main(argv)
    assert exc.value.code == 2
    out, err = capsys.readouterr()
    assert argv[-1] in err
    assert out == "", "a refused argument still printed a verdict on stdout: %r" % out
    assert "✓" not in err


def test_main_accepts_its_two_flags():
    """Both declared flags parse; `--write` is checked at the parser, since driving it through `main` would rewrite the real map (the `--write` tests above drive it end to end on a fixture tree)."""
    assert gate.parse_args(["--selftest"]).selftest is True
    assert gate.parse_args(["--write"]).write is True
    assert not gate.parse_args([]).write
    assert gate.main(["--selftest"]) == 0


# ---------------------------------------------------------------- the doors


def _doors(root: Path, **kw: object) -> None:
    _edit_map(root, lambda d: d["classes"].setdefault("doors", {}).update(kw))


def _hcl(root: Path, policy: str) -> str:
    return (root / gate.POLICY_DIR_REL / "policies" / ("%s.hcl" % policy)).read_text()


def _rules(root: Path, policy: str) -> list[tuple[str, str]]:
    return re.findall(r'path "(.*?)" \{\n  capabilities = (.*)', _hcl(root, policy))


def test_the_test_door_reads_what_a_listed_profile_binds_and_nothing_else(tree):
    _doors(tree, test_profiles=["dev"], test_names=["LOC_15"])
    _write(tree)
    want = [*LOCAL_NAMES[:10], "LOC_15"]
    assert _rules(tree, "agent-test") == [("ci/data/local/" + n, '["read"]') for n in want]
    proc = _run(tree)
    assert proc.returncode == 0, proc.stderr
    assert "test reads 11 name(s) by exact path" in proc.stdout


def test_a_name_that_production_uses_too_is_printed(tree):
    _doors(tree, test_profiles=["dev"])
    supply = json.loads(json.dumps(SUPPLY))
    supply["consumers"]["ship"] = {"why": "f", "required": ["LOC_02"], "optional": []}
    _put(tree / gate.SUPPLY_REL, supply)
    _write(tree)
    assert "THE TEST DOOR OPENS 1 name(s) production uses too: LOC_02" in _run(tree).stdout


def test_a_profile_that_leaves_the_supply_or_reads_as_admin_is_red(tree):
    _doors(tree, test_profiles=["gone", "adm"])
    _write(tree)
    _red(tree, "gone, which is no profile", "adm, which reads with the admin token")


def test_an_edit_of_the_door_lists_without_a_write_is_red(tree):
    _write(tree)
    _doors(tree, test_profiles=["dev"])
    _red(tree, "stale")


def test_the_doors_of_the_real_tree():
    committed = json.loads((ROOT / gate.MAP_REL).read_text())
    assert _rules(ROOT, "agent-production") == _rules(ROOT, "local-release")
    names = gate.test_door_names(committed)
    assert len(names) == len(_rules(ROOT, "agent-test"))
    assert {caps for _path, caps in _rules(ROOT, "agent-test")} == {'["read"]'}
    for name in ("ROOT_PASSWORD", "ROOT_TOTP_SEED", "ROOT_API_TOKEN_EU", "LINODE_API_TOKEN"):
        assert name in committed["secrets"]
        assert name not in names
    # The bench deploys push the production X25519 key, so it is the one name of the production root material behind the test door. The logins of the bench root users (BENCH_ROOT_*) are there by purpose.
    assert [n for n in names if gate.ROOT_MATERIAL_RE.fullmatch(n)] == [
        "ACCOUNT_X25519_PRIVATE_KEY"
    ]
