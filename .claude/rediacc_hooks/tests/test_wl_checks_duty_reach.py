"""The Stop hook's duty checks reached through the real hook, not through their own modules.

A module test (`test_wl_gatecontract.py`, `test-wl_deployinv.py`) proves what a duty says once it is called; deleting the call from `wl_checks.py` leaves it green. Each case here drives the whole hook over a fixture project and reads the verdict it prints, so a duty that is no longer raised turns it red (reviews d8277c5e.1, 63610d40.2, 63610d40.3). Every case has its negation: the same project with the duty's cause removed must not print it.
"""

from __future__ import annotations

import json

from rediacc_hooks.tests import wlfix

GC = wlfix.import_wl("wl_gatecontract")
DI = wlfix.import_wl("wl_deployinv")
GATE = DI.wl_gh.import_ci("rediacc_ci.quality.deploy_inventory")

BASE_WHOLE_TREE = {"check:ci-old": "BLOCKER: reads every tracked file by design"}
BASE_DOC = {"schema": 1, "wholeTree": BASE_WHOLE_TREE, "overBudget": {}}


def _put_baseline(root, doc):
    path = root / GC.baseline_rel()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def _gate_contract_world(tmp_path, grown):
    fix = wlfix.Fixture(tmp_path / "fx")
    fix.setup()
    fix.brief_now()
    fix.git("init", "-q", "-b", "work")
    fix.git("config", "user.email", "t@t")
    fix.git("config", "user.name", "t")
    _put_baseline(fix.proj, BASE_DOC)
    fix.git("add", "-A")
    fix.git("commit", "-qm", "base")
    fix.git("branch", "main")
    if grown:
        _put_baseline(
            fix.proj,
            dict(BASE_DOC, wholeTree={**BASE_WHOLE_TREE, "check:ci-new": "BLOCKER: planted"}),
        )
    return fix


def test_gate_contract_duty_is_raised_by_the_hook(tmp_path):
    fix = _gate_contract_world(tmp_path, grown=True)
    got = fix.run()
    assert "GATE CONTRACT" in got.out, got.out[:600] + got.err[:300]
    assert "check:ci-new" in got.out, got.out[:600]


def test_control_unchanged_baseline_raises_no_gate_contract(tmp_path):
    fix = _gate_contract_world(tmp_path / "ctl", grown=False)
    got = fix.run()
    assert "GATE CONTRACT" not in got.out, got.out[:600]


def _inventory_world(tmp_path, missing):
    fix = wlfix.Fixture(tmp_path / "fx")
    fix.setup()
    fix.brief_now()
    GATE._fixture(fix.proj)
    GATE.write_baseline(fix.proj / ".ci/policy" / GATE.BASELINE_NAME, {})
    if missing:
        GATE._edit_inventory(fix.proj, lambda d: d["targets"][0].pop("capabilities"))
    return fix


def test_deploy_inventory_duty_is_raised_by_the_hook(tmp_path):
    fix = _inventory_world(tmp_path, missing=True)
    got = fix.run()
    assert "NEW " in got.out, got.out[:800] + got.err[:300]
    assert "closes with" in got.out, got.out[:800]


def test_control_covered_inventory_raises_no_deploy_inventory(tmp_path):
    fix = _inventory_world(tmp_path / "ctl", missing=False)
    got = fix.run()
    assert "closes with" not in got.out, got.out[:800]
