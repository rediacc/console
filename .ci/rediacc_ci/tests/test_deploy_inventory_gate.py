"""check:ci-deploy-inventory (rediacc_ci.quality.deploy_inventory, PLAN-cloud-inventory DI2): the planted controls, each beside its removal.

Every case builds the gate's own fixture tree (`deploy_inventory._fixture`: two regions, one account config with one cron, a consumer that reads the inventory, a covered inventory) and plants one defect: a shared-region row lacking `probe`, a cron string with no cron row, an uncovered company, a consumer iterating its own list, a region tuple, a baselined cell beside a new one, a drain that would add a row, zero rows. The clean fixture is green, so each red is the plant's.
"""

from __future__ import annotations

import json
import os
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bao_env, bws_env
from rediacc_ci.enterprise import company_probe, control_db, registry
from rediacc_ci.housekeeping import cf_inventory, cf_leftovers
from rediacc_ci.quality import deploy_inventory as DI

if TYPE_CHECKING:
    import pathlib


def fixture(tmp_path: pathlib.Path, baseline: dict | None = None) -> pathlib.Path:
    root = tmp_path / "root"
    DI._fixture(root)
    DI.write_baseline(root / ".ci/policy" / DI.BASELINE_NAME, baseline or {})
    return root


def edit(root: pathlib.Path, fn) -> None:
    DI._edit_inventory(root, fn)


def test_the_clean_fixture_is_green_and_writes_the_cache(tmp_path):
    root = fixture(tmp_path)
    rc, text = DI.run_fixture(root)
    assert rc == 0, text
    assert "GREEN" in text
    cache = json.loads((root / DI.CACHE_REL).read_text(encoding="utf-8"))
    assert cache["verdict"] == "green"
    assert cache["shape"]["companies"] == 1
    assert cache["findings"] == []


def test_a_shared_region_row_lacking_probe_is_red_naming_row_and_capability(tmp_path):
    root = fixture(tmp_path)
    edit(root, lambda d: d["targets"][0].pop("capabilities"))
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "RED M1 shared-region:north probe: not declared" in text
    assert "cf_inventory target set shared-region:north --capability probe" in text
    cache = json.loads((root / DI.CACHE_REL).read_text(encoding="utf-8"))
    assert [(f["rule"], f["row"], f["capability"], f["baselined"]) for f in cache["findings"]] == [
        ("M1", "shared-region:north", "probe", False)
    ]


def test_a_declared_capability_missing_a_parameter_is_red(tmp_path):
    root = fixture(tmp_path)
    edit(root, lambda d: d["targets"][0]["capabilities"]["probe"].pop("expect"))
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "M1 shared-region:north probe: declared without expect" in text


def test_a_cron_string_with_no_cron_row_is_red(tmp_path):
    root = fixture(tmp_path)
    (root / "workers/account/wrangler.south.toml").write_text(
        'name = "acct-s"\n[triggers]\ncrons = ["0 4 * * *"]\n', encoding="utf-8"
    )
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "M3 cron '0 4 * * *' of workers/account/wrangler.south.toml has no cron row" in text


def test_a_row_naming_a_missing_config_is_m3_red(tmp_path):
    root = fixture(tmp_path)
    edit(root, lambda d: d["targets"][1].update(configs=["workers/account/wrangler.gone.toml"]))
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "M3 shared-region:south" in text
    assert "wrangler.gone.toml" in text


def test_an_uncovered_company_is_red_and_printed_masked(tmp_path):
    root = fixture(tmp_path)
    rc, text = DI.run_fixture(root, companies=(DI.COVERED, DI.UNCOVERED))
    key = cf_inventory.company_id_key(DI.UNCOVERED["id"])
    assert rc == 1
    assert "M1 enterprise-company:%s probe" % key in text
    assert DI.UNCOVERED["name"] not in text
    assert DI.UNCOVERED["id"] not in text
    cache = (root / DI.CACHE_REL).read_text(encoding="utf-8")
    assert DI.UNCOVERED["name"] not in cache
    assert DI.UNCOVERED["id"] not in cache
    # Control: the covered company alone is green.
    assert DI.run_fixture(fixture(tmp_path / "c"), companies=(DI.COVERED,))[0] == 0


def test_a_family_row_without_the_declaration_reds_every_company(tmp_path):
    root = fixture(tmp_path)
    edit(root, lambda d: d["targets"][2].pop("capabilities"))
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "M1 enterprise-company:control-d1 probe" in text
    assert "the company family row does not declare it" in text


def test_a_consumer_iterating_its_own_list_is_m2_red(tmp_path):
    root = fixture(tmp_path)
    (root / "tools/consumer.py").write_text("TARGETS = ['north', 'south']\n", encoding="utf-8")
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "M2 matrix probe: its consumer tools/consumer.py iterates its own list" in text


def test_a_capability_naming_no_consumer_is_m2_red(tmp_path):
    root = fixture(tmp_path)
    edit(root, lambda d: d["matrix"]["probe"].pop("consumer"))
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "M2 matrix probe: no consumer reads it from the inventory" in text


def test_a_planted_region_tuple_is_m4_red(tmp_path):
    root = fixture(tmp_path)
    (root / "scripts/reader.py").write_text('IDS = ("north", "south")\n', encoding="utf-8")
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "M4 scripts/reader.py" in text


def test_a_region_tuple_in_a_test_file_or_the_reader_is_not_m4(tmp_path):
    root = fixture(tmp_path)
    (root / "scripts/tests").mkdir(parents=True)
    (root / "scripts/tests/test_x.py").write_text('IDS = ["north", "south"]\n', encoding="utf-8")
    (root / ".ci/rediacc_ci/core").mkdir(parents=True)
    (root / ".ci/rediacc_ci/core/regions.py").write_text(
        'X = ("north", "south")\n', encoding="utf-8"
    )
    assert DI.run_fixture(root)[0] == 0


def test_the_real_tree_has_no_m4_literal():
    root = paths.repo_root()
    ids = [str(r["id"]) for r in cf_inventory.read_regions(root)]
    assert DI.literal_hits(root, ids) == []


def test_a_baselined_cell_is_green_and_a_new_cell_beside_it_red(tmp_path):
    north = DI.Finding("M1", "shared-region:north", "probe", "", "")
    root = fixture(tmp_path, {north.id: DI.held_row(north)})
    edit(root, lambda d: d["targets"][0].pop("capabilities"))
    rc, text = DI.run_fixture(root)
    assert rc == 0, text
    edit(root, lambda d: d["targets"][1].pop("capabilities"))
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "RED M1 shared-region:south probe" in text
    assert "RED M1 shared-region:north" not in text


def test_a_drain_that_adds_a_row_is_refused(tmp_path):
    north = DI.Finding("M1", "shared-region:north", "probe", "", "")
    root = fixture(tmp_path, {north.id: DI.held_row(north)})
    bl = root / ".ci/policy" / DI.BASELINE_NAME
    edit(root, lambda d: [t.pop("capabilities") for t in d["targets"][:2]])
    before = bl.read_text(encoding="utf-8")
    rc, text = DI.run_fixture(root, drain=True)
    assert rc == 1
    assert "RED would add M1 shared-region:south probe" in text
    assert bl.read_text(encoding="utf-8") == before


def test_a_held_cell_that_turns_green_is_red_until_drained(tmp_path):
    north = DI.Finding("M1", "shared-region:north", "probe", "", "")
    root = fixture(tmp_path, {north.id: DI.held_row(north)})
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "is gone: drain it with `--write-baseline`" in text
    rc, text = DI.run_fixture(root, drain=True)
    assert rc == 0, text
    assert DI.read_baseline(root / ".ci/policy" / DI.BASELINE_NAME) == {}
    assert DI.run_fixture(root)[0] == 0


def test_a_static_run_leaves_held_company_rows_unjudged(tmp_path):
    held = DI.Finding("M1", "enterprise-company:deadbeef", "probe", "", "", company=True)
    root = fixture(tmp_path, {held.id: DI.held_row(held)})
    buf = DI._Buf()
    assert (
        DI.check(
            root, companies=None, baseline_path=root / ".ci/policy" / DI.BASELINE_NAME, out=buf
        )
        == 0
    ), buf.text
    # Control: with the company half judged, the same held row is gone.
    assert DI.run_fixture(root)[0] == 1


def test_the_static_half_alone_is_red_on_a_planted_defect(tmp_path):
    """The CI half (check:ci-deploy-inventory-static, `--static`, no network): a planted M1 defect is red with no company listing, and the clean fixture is green."""
    root = fixture(tmp_path)
    baseline = root / ".ci/policy" / DI.BASELINE_NAME
    buf = DI._Buf()
    assert DI.check(root, companies=None, baseline_path=baseline, out=buf) == 0, buf.text
    edit(root, lambda d: d["targets"][0].pop("capabilities"))
    buf = DI._Buf()
    assert DI.check(root, companies=None, baseline_path=baseline, out=buf) == 1
    assert "RED M1 shared-region:north probe: not declared" in buf.text


def test_a_write_without_the_company_half_is_refused(tmp_path):
    root = fixture(tmp_path)
    buf = DI._Buf()
    rc = DI.check(
        root,
        companies=None,
        baseline_path=root / ".ci/policy" / DI.BASELINE_NAME,
        drain=True,
        out=buf,
    )
    assert rc == 2
    assert "needs the company half judged" in buf.text


def test_an_unreadable_company_listing_is_exit_2_after_the_static_verdict(tmp_path):
    root = fixture(tmp_path)

    def refuse():
        raise DI.CompanyUnreadableError("the fixture refuses")

    buf = DI._Buf()
    rc = DI.check(
        root,
        companies=refuse,
        evidence=DI._evidence,
        baseline_path=root / ".ci/policy" / DI.BASELINE_NAME,
        out=buf,
    )
    assert rc == 2
    assert "UNCHECKED" in buf.text
    # A static red still wins: exit 1, not 2.
    edit(root, lambda d: d["targets"][0].pop("capabilities"))
    buf = DI._Buf()
    rc = DI.check(
        root,
        companies=refuse,
        evidence=DI._evidence,
        baseline_path=root / ".ci/policy" / DI.BASELINE_NAME,
        out=buf,
    )
    assert rc == 1


def test_zero_rows_is_cannot_run(tmp_path):
    root = fixture(tmp_path)
    edit(root, lambda d: d.update(targets=[]))
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "CANNOT RUN" in text
    assert "zero target rows" in text


def test_zero_capabilities_and_no_baseline_are_never_green(tmp_path):
    root = fixture(tmp_path)
    edit(root, lambda d: d.update(matrix={}))
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "zero capabilities" in text
    root = tmp_path / "nobl"
    DI._fixture(root)
    rc, text = DI.run_fixture(root)
    assert rc == 1
    assert "no baseline" in text


def test_the_selftest_holds():
    assert DI.selftest() == 0


def test_a_refused_shared_region_row_is_not_also_reported_as_missing(tmp_path):
    """Review f90b52f7.2: a row validate_target refuses exists, so the region check must not add a misleading 'a regions.json id with no row' beside its own M3."""
    root = fixture(tmp_path)

    def refuse(doc):
        row = next(t for t in doc["targets"] if str(t.get("id", "")).startswith("shared-region:"))
        row["kind"] = "no-such-kind"

    edit(root, refuse)
    buf = DI._Buf()
    assert DI.check(root, baseline_path=root / ".ci/policy" / DI.BASELINE_NAME, out=buf) == 1
    assert "a regions.json id with no row" not in buf.text
    assert "RED M3 shared-region:" in buf.text


def test_the_coverage_gap_message_names_the_verb_and_the_plan_only(tmp_path, monkeypatch):
    """Review f90b52f7.6: the closing text of a coverage gap read `(PLAN-cloud-inventory, The hook)`."""
    root = fixture(tmp_path)
    monkeypatch.setattr(cf_inventory, "coverage_gaps", lambda _doc, _root: ["worker:orphan"])
    buf = DI._Buf()
    DI.check(root, baseline_path=root / ".ci/policy" / DI.BASELINE_NAME, out=buf)
    assert "cf_inventory target add ... (%s)" % DI.PLAN in buf.text
    assert "The hook" not in buf.text


class _Store:
    """The bws seams `_hydrate` reaches, as the module names them."""

    def __init__(self, monkeypatch, refusal):
        self.bws_env = bws_env
        monkeypatch.delenv("CLOUDFLARE_API_TOKEN", raising=False)
        monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
        self.asked: list[str] = []

        def hydrate(profile):
            self.asked.append(profile)
            if refusal is None:
                return {"CLOUDFLARE_API_TOKEN": "t", "CLOUDFLARE_ACCOUNT_ID": "a"}
            raise bws_env.RefusalError(list(refusal))

        monkeypatch.setattr(cf_leftovers, "hydrate_credentials", hydrate)


def test_hydrate_with_no_bws_store_is_cannot_run(monkeypatch):
    """Review f90b52f7.4: no token or no binary is exit 77, never a refusal that reads as unchecked."""
    no_openbao = bao_env.OpenBaoSource().no_token(dict(os.environ))
    for which in (bws_env.NO_TOKEN, bws_env.NO_BINARY, no_openbao):
        _Store(monkeypatch, which)
        assert DI._hydrate() == DI.CANNOT_RUN_EXIT


def test_hydrate_behind_a_closed_production_door_is_cannot_run_and_takes_no_other_token(
    monkeypatch,
):
    """The test door of the secret safe refuses the inventory token. Only a person opens the other door, so the gate says that it could not ask."""
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN", raising=False)
    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
    asked = []

    def refuse(profile):
        asked.append(profile)
        raise bao_env._beyond_test_door(["CLOUDFLARE_INVENTORY_TOKEN"])

    monkeypatch.setattr(cf_leftovers, "hydrate_credentials", refuse)
    assert DI._hydrate() == DI.CANNOT_RUN_EXIT
    assert asked == ["cf-inventory"]
    # Any other refusal of the store stays what it was.
    assert not bws_env.nothing_to_ask(bao_env.RefusalError("the token is refused"))


def test_hydrate_refused_by_every_profile_is_2_and_a_filled_one_is_none(monkeypatch):
    # `_hydrate` writes the credential names into os.environ itself. The monkeypatch must record them ABSENT before that happens (setenv, then delenv), or teardown restores the filled values into later tests (review b930a232.1).
    for name in ("CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"):
        monkeypatch.setenv(name, "unset")
        monkeypatch.delenv(name)
    store = _Store(monkeypatch, bws_env.LIST_FAILED)
    assert DI._hydrate() == 2
    assert len(store.asked) >= 1
    _Store(monkeypatch, None)
    assert DI._hydrate() is None
    assert DI.os.environ["CLOUDFLARE_API_TOKEN"] == "t"


def test_the_hydrate_test_leaves_no_credentials_in_the_environment():
    """Control for review b930a232.1: the test above runs first in this file and its teardown restores the names to absent."""
    # The leaked values are the fake store's "t" and "a" (review 695372b3.1); an ambient value is not this test's concern.
    assert DI.os.environ.get("CLOUDFLARE_API_TOKEN") != "t"
    assert DI.os.environ.get("CLOUDFLARE_ACCOUNT_ID") != "a"


@pytest.mark.parametrize(
    ("hydrated", "static_red", "want"),
    [(DI.CANNOT_RUN_EXIT, False, DI.CANNOT_RUN_EXIT), (DI.CANNOT_RUN_EXIT, True, 1), (2, False, 2)],
)
def test_main_exit_codes_for_the_company_half_that_cannot_run(
    tmp_path, monkeypatch, hydrated, static_red, want
):
    """Review f90b52f7.4: no store is 77 (blocked), an unhydratable store is 2 (unchecked), and a static red wins with 1."""
    root = fixture(tmp_path)
    if static_red:
        edit(root, lambda d: d["targets"][0].pop("capabilities"))
    monkeypatch.setattr(DI.paths, "repo_root", lambda: root)
    monkeypatch.setattr(DI, "_hydrate", lambda: hydrated)
    assert DI.main([]) == want


def test_main_static_never_asks_the_store(tmp_path, monkeypatch):
    root = fixture(tmp_path)
    monkeypatch.setattr(DI.paths, "repo_root", lambda: root)

    def forbidden():
        raise AssertionError("--static asked the bws store")

    monkeypatch.setattr(DI, "_hydrate", forbidden)
    assert DI.main(["--static"]) == 0


# --------------------------------------------------------------------------- held by box, bench exemptions, the tree's evidence


def test_a_company_cell_behind_an_open_box_is_held_and_printed(tmp_path):
    root = fixture(tmp_path)
    DI.hold_box(root, " ")
    rc, text = DI.run_fixture(root, companies=(DI.COVERED, DI.UNCOVERED))
    assert rc == 0, text
    assert "HELD probe of 2 company(ies)" in text
    assert "until %s DI99 ticks" % DI.PLAN in text
    assert "2 judged (2 covered), 2 held by an open box" in text
    cache = json.loads((root / DI.CACHE_REL).read_text(encoding="utf-8"))
    assert cache["shape"]["company_cells"] == {"judged": 2, "covered": 2, "held": 2, "exempt": 0}


def test_without_the_hold_rule_the_same_cell_is_red(tmp_path, monkeypatch):
    """Control: the hold, and nothing else, is what greens the open-box case."""
    root = fixture(tmp_path)
    DI.hold_box(root, " ")
    monkeypatch.setattr(DI, "company_holds", lambda *_a: ({}, {}))
    rc, text = DI.run_fixture(root, companies=(DI.COVERED, DI.UNCOVERED))
    assert rc == 1
    key = cf_inventory.company_id_key(DI.UNCOVERED["id"])
    assert "M1 enterprise-company:%s probe" % key in text


def test_a_ticked_box_releases_the_hold_and_the_cell_is_judged(tmp_path):
    root = fixture(tmp_path)
    DI.hold_box(root, "x")
    rc, text = DI.run_fixture(root, companies=(DI.COVERED, DI.UNCOVERED))
    assert rc == 1
    assert "HELD" not in text
    key = cf_inventory.company_id_key(DI.UNCOVERED["id"])
    assert "M1 enterprise-company:%s probe" % key in text


def test_a_box_the_plan_does_not_carry_holds_nothing(tmp_path):
    root = fixture(tmp_path)
    DI.hold_box(root, " ")
    (root / DI.PLAN_FILES[0]).write_text("- [ ] DI1 another box\n", encoding="utf-8")
    rc, text = DI.run_fixture(root, companies=(DI.COVERED, DI.UNCOVERED))
    assert rc == 1
    assert "its box DI99 is not in %s, so no hold applies" % DI.PLAN in text


def test_the_closed_plan_under_done_is_read_when_the_live_one_is_a_stub(tmp_path):
    root = fixture(tmp_path)
    DI.hold_box(root, " ")
    live = root / DI.PLAN_FILES[0]
    done = root / DI.PLAN_FILES[1]
    done.parent.mkdir(parents=True, exist_ok=True)
    done.write_text(live.read_text(encoding="utf-8"), encoding="utf-8")
    live.write_text("moved to _done/\n", encoding="utf-8")
    assert DI.plan_box_marks(root) == {"DI99": " "}


def test_a_company_half_whose_every_cell_is_held_is_red(tmp_path):
    root = fixture(tmp_path)
    edit(root, lambda d: d["matrix"]["probe"].update(supplied_by="DI99"))
    DI.hold_box_plan(root, " ")
    rc, text = DI.run_fixture(root, companies=(DI.UNCOVERED,))
    assert rc == 1
    assert "judged zero cells" in text
    # Control: zero companies listed is not the vacuous case.
    assert DI.run_fixture(root, companies=())[0] == 0


def test_a_bench_company_probe_is_exempt_and_the_same_company_off_bench_is_red(tmp_path):
    root = fixture(tmp_path)
    key = cf_inventory.company_id_key(DI.UNCOVERED["id"])
    rc, text = DI.run_fixture(root, companies=(DI.COVERED, dict(DI.UNCOVERED, bench=True)))
    assert rc == 0, text
    assert "EXEMPT probe of 1 bench lab company(ies) (%s): BLOCKER:" % key in text
    rc, text = DI.run_fixture(root, companies=(DI.COVERED, DI.UNCOVERED))
    assert rc == 1
    assert "M1 enterprise-company:%s probe" % key in text


def test_a_void_bench_exemption_is_judged(tmp_path, monkeypatch):
    root = fixture(tmp_path)
    reason, _alive = DI.BENCH_COMPANY_EXEMPT["probe"]
    monkeypatch.setitem(DI.BENCH_COMPANY_EXEMPT, "probe", (reason, lambda: False))
    rc, text = DI.run_fixture(root, companies=(DI.COVERED, dict(DI.UNCOVERED, bench=True)))
    assert rc == 1
    assert "EXEMPTION VOID, so the cell is judged: probe" in text

    def broken():
        raise ImportError("gone")

    monkeypatch.setitem(DI.BENCH_COMPANY_EXEMPT, "probe", (reason, broken))
    rc, text = DI.run_fixture(root, companies=(DI.COVERED, dict(DI.UNCOVERED, bench=True)))
    assert rc == 1
    assert "its liveness read failed: ImportError" in text


def test_the_bench_exemptions_are_live_on_the_real_tree():
    live, void = DI.bench_exemptions()
    assert void == []
    assert set(live) == {"probe", "alert"}
    assert all(reason.startswith("BLOCKER: ") for reason in live.values())


def test_the_probe_liveness_reds_a_probe_that_reads_bench(monkeypatch):
    """Control of the liveness read itself: a company_probe that lists the bench databases voids the exemption."""
    monkeypatch.setattr(
        company_probe,
        "live_companies",
        lambda query: registry.Registry(query, bench=True).companies(),
    )
    assert DI._probe_reads_production_only() is False


def _family_caps(root) -> dict:
    doc = json.loads(cf_inventory.inventory_path(root).read_text(encoding="utf-8"))
    family = next(t for t in doc["targets"] if t["kind"] == "enterprise-company")
    return family.get("capabilities") or {}


def test_the_tree_evidences_the_company_boot_test(tmp_path):
    root = paths.repo_root()
    evidence = DI.repo_company_evidence(root, _family_caps(root))
    assert evidence("boot-test", "deadbeef") == ""
    # Controls: another config, and a tree with no enterprise boot case, are red.
    other = {"boot-test": {"config": "workers/account/wrangler.eu.toml"}}
    wrong = DI.repo_company_evidence(root, other)
    assert "not the template onboarding renders" in wrong("boot-test", "deadbeef")
    bare = tmp_path / "bare"
    (bare / "workers/account").mkdir(parents=True)
    (bare / "workers/account/enterprise.template.toml").write_text("", encoding="utf-8")
    missing = DI.repo_company_evidence(bare, _family_caps(root))
    assert "the enterprise boot case" in missing("boot-test", "deadbeef")
    # Every other capability has no reader in the tree, so a judged cell of it is red.
    assert "enterprise-deadbeef" in evidence("probe", "deadbeef")
    assert "no reader" in evidence("release-smoke", "deadbeef")


def test_the_real_holds_name_only_open_boxes():
    root = paths.repo_root()
    doc = json.loads(cf_inventory.inventory_path(root).read_text(encoding="utf-8"))
    marks = DI.plan_box_marks(root)
    assert marks, "the plan carries no DI box: every hold would lapse"
    required = [
        c for c, s in doc["matrix"].items() if "enterprise-company" in s["kinds"] and c != "owner"
    ]
    held, lapsed = DI.company_holds(doc["matrix"], required, marks)
    assert lapsed == {}
    for boxes in held.values():
        assert all(marks[b] != "x" for b in boxes.split(", "))


def test_the_live_listing_tags_each_company_with_its_bench_flag(monkeypatch):
    monkeypatch.setattr(control_db, "transport", lambda: "q")

    class Fake:
        def __init__(self, _query, bench=False):
            self.bench = bench

        def companies(self):
            return [
                {"id": "b" if self.bench else "p", "state": "active"},
                {"id": "gone", "state": "removed"},
            ]

    monkeypatch.setattr(registry, "Registry", Fake)
    assert DI._live_companies() == [
        {"id": "p", "state": "active", "bench": False},
        {"id": "b", "state": "active", "bench": True},
    ]


def test_a_lapsed_cell_never_passes_on_tree_evidence(tmp_path):
    root = fixture(tmp_path)
    static = DI.static_half(root, literals=False)
    cap = static.required_company_caps[0]
    companies = [{"id": "c1", "bench": False}]

    def covered(_cap, _key):
        return ""

    lapsed = DI.company_findings(
        companies, static, covered, lapsed={cap: "its box DI0 is not in the plan"}
    )
    assert [f for f in lapsed if f.capability == cap], "a lapsed cell with empty evidence is red"
    # Control: the same evidence without a lapse passes the cell.
    clean = DI.company_findings(companies, static, covered)
    assert not [f for f in clean if f.capability == cap]


@pytest.mark.parametrize(
    "error",
    [
        registry.RegistryUnreachableError(["eu"], {"eu": "down"}),
        control_db.ControlDbError("CLOUDFLARE_API_TOKEN is not set"),
        OSError("no wrangler"),
    ],
)
def test_an_unreadable_listing_becomes_company_unreadable(monkeypatch, error):
    def refuse():
        raise error

    monkeypatch.setattr(control_db, "transport", refuse)
    with pytest.raises(DI.CompanyUnreadableError, match="cannot be read"):
        DI._live_companies()


def test_a_control_error_of_another_type_is_not_swallowed(monkeypatch):
    def refuse():
        raise KeyError("x")

    monkeypatch.setattr(control_db, "transport", refuse)
    with pytest.raises(KeyError):
        DI._live_companies()
