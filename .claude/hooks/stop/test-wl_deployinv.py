#!/usr/bin/env python3
"""Controls for the Stop hook's deploy-inventory report (agent/plans/PLAN-cloud-inventory.md DI7).

    python3 .claude/hooks/stop/test-wl_deployinv.py

Auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py (glob over test-*.py under .claude/hooks/stop/).

Every case builds the gate's own fixture tree (rediacc_ci.quality.deploy_inventory._fixture: two covered regions, a covered company family row, one cron row) with an empty baseline, so the static half is clean and each report is the plant's. The effort table is passed in (`deploy-inventory` blocks at high, advises at low), the shape DI8 wires.

WHAT EACH SECTION PINS, and what turns it red:
  1. one held, one new  a cache holding one baselined and one new company cell advises at low and blocks at high, naming the new one. Red when `verdict` stops telling the new cell from the held one.
  2. held only          the same cache with the new cell gone advises at high and never blocks. Red when a held cell can block.
  3. masked             a company cell prints as enterprise-company:<sha8>, never a label.
  4. no cache           a static missing cell is reported from the static half alone, and the report says so.
  5. clean              a clean tree with a clean cache is silent.
  6. cannot run         an inventory with zero rows reports the gate's CANNOT RUN reason.
"""

import atexit
import json
import pathlib
import shutil
import sys
import tempfile
from typing import Any

import wl_deployinv as D
import wl_gh

GATE = wl_gh.import_ci("rediacc_ci.quality.deploy_inventory")
SCRATCH = pathlib.Path(tempfile.mkdtemp(prefix="wl-deployinv-"))
atexit.register(shutil.rmtree, SCRATCH, True)
TABLE = {"checks": {"deploy-inventory": {"block": "high", "advise": "low"}}}
HELD_KEY = "1a2b3c4d"
NEW_KEY = "5e6f7a8b"
PLANTED = "zqplantedco"


class Tally:
    count = 0
    fails = 0


def control(label, got, want):
    Tally.count += 1
    if got != want:
        Tally.fails += 1
        print("FAIL  %s: got %r, wanted %r" % (label, got, want), file=sys.stderr)


def check(label, ok, detail=""):
    control(label, bool(ok), True)
    if not ok and detail:
        print("      %s" % detail[:1500], file=sys.stderr)


def tree(name):
    root = SCRATCH / name
    GATE._fixture(root)
    GATE.write_baseline(root / ".ci/policy" / GATE.BASELINE_NAME, {})
    return root


def company_cell(key, baselined):
    return {
        "id": GATE.finding_id("M1", "enterprise-company:%s" % key, "probe"),
        "rule": "M1",
        "row": "enterprise-company:%s" % key,
        "capability": "probe",
        "company": True,
        "detail": "no live probe evidence",
        "closes": "cf_inventory target set enterprise-company:control-d1 --capability probe and the company's evidence",
        "baselined": baselined,
    }


def cache(root, cells):
    path = root / D.CACHE_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(
            {"schema": 1, "at": "2026-11-29T10:00:00Z", "verdict": "red", "findings": cells}
        ),
        encoding="utf-8",
    )


def main():
    # 1. one held, one new
    root = tree("mixed")
    cache(root, [company_cell(HELD_KEY, True), company_cell(NEW_KEY, False)])
    v_low, _t_low = D.verdict(root, "low", TABLE, GATE)
    v_high, t_high = D.verdict(root, "high", TABLE, GATE)
    control("one held + one new advises at low", v_low, "advise")
    control("one held + one new blocks at high", v_high, "block")
    check(
        "the block names the new cell as NEW",
        "NEW M1 probe" in (t_high or "") and "enterprise-company:%s:" % NEW_KEY in (t_high or ""),
        t_high or "",
    )
    check("the held cell is marked held", "held M1 probe" in (t_high or ""), t_high or "")
    check(
        "the counts say 1 new and 1 held",
        "1 missing cell(s) the baseline does not hold, 1 held" in (t_high or ""),
        t_high or "",
    )

    # 2. held only
    root = tree("held")
    cache(root, [company_cell(HELD_KEY, True)])
    control(
        "a held-only report advises at high, never blocks",
        D.verdict(root, "high", TABLE, GATE)[0],
        "advise",
    )
    control("a held-only report advises at low", D.verdict(root, "low", TABLE, GATE)[0], "advise")
    control(
        "below the advise level a held-only report is off",
        D.verdict(root, "quiet", TABLE, GATE)[0],
        "off",
    )

    # 3. masked
    check(
        "a company cell prints by its sha8 key",
        "enterprise-company:%s" % HELD_KEY in (D.verdict(root, "high", TABLE, GATE)[1] or ""),
    )
    check(
        "no company label reaches the report",
        GATE.COVERED["name"] not in (t_high or "") and GATE.UNCOVERED["name"] not in (t_high or ""),
    )

    # 3b. a company label planted in every free-text field of a cache cell is masked (review 236536d4.1)
    leak = wl_gh.import_ci("rediacc_ci.quality.enterprise_leak")
    host = "%s.%s" % (PLANTED, leak.well_known.PRODUCT_DOMAIN)
    root = tree("planted")
    cell = company_cell(NEW_KEY, False)
    cell["closes"] = (
        "redeploy account-%s and proxy-%s, probe %s, then cf_inventory target set enterprise-company:control-d1"
        % (PLANTED, PLANTED, host)
    )
    cell["detail"] = "account-%s answered 500" % PLANTED
    cache(root, [cell])
    _v, t = D.verdict(root, "high", TABLE, GATE)
    check(
        "a company label planted in closes and detail never prints",
        PLANTED not in (t or ""),
        t or "",
    )
    check("the planted label prints as a masked token", "account-<company-" in (t or ""), t or "")
    check("the family id stays readable", "enterprise-company:control-d1" in (t or ""), t or "")
    # The control's other half: with no masker the same text is withheld, never printed raw.
    real = wl_gh.import_ci

    def _no_masker(name: str) -> Any:
        if name.endswith("enterprise_leak"):
            raise ImportError("planted")
        return real(name)

    gh: Any = wl_gh  # the cached import_ci is swapped for one control run, so the module is typed loosely here
    gh.import_ci = _no_masker
    try:
        _v, t = D.verdict(root, "high", TABLE, GATE)
    finally:
        gh.import_ci = real
    check(
        "an unbuildable masker withholds the text",
        PLANTED not in (t or "") and "withheld" in (t or ""),
        t or "",
    )

    # 4. no cache: the static half alone, said so
    root = tree("nocache")
    GATE._edit_inventory(root, lambda d: d["targets"][0].pop("capabilities"))
    v, t = D.verdict(root, "high", TABLE, GATE)
    control("a static new cell with no cache blocks at high", v, "block")
    check(
        "the report names the static cell",
        "shared-region:north:" in (t or "") and "NEW M1 probe" in (t or ""),
        t or "",
    )
    check(
        "the report says the static half spoke alone", "the static half alone" in (t or ""), t or ""
    )

    # 5. clean
    root = tree("clean")
    cache(root, [])
    control(
        "a clean tree with a clean cache is silent",
        D.verdict(root, "high", TABLE, GATE),
        (None, None),
    )
    root = tree("clean-nocache")
    control(
        "a clean tree with no cache is silent", D.verdict(root, "high", TABLE, GATE), (None, None)
    )

    # 6. cannot run
    root = tree("empty")
    GATE._edit_inventory(root, lambda d: d.update(targets=[]))
    v, t = D.verdict(root, "high", TABLE, GATE)
    control("an inventory with zero rows blocks at high", v, "block")
    check("the report carries the CANNOT RUN reason", "zero target rows" in (t or ""), t or "")

    # 7. a tree with no inventory file is not measured: silence, never a CANNOT RUN block (every Stop fixture is such a tree)
    bare = SCRATCH / "bare"
    bare.mkdir()
    control(
        "a tree with no inventory is silent", D.verdict(bare, "high", TABLE, GATE), (None, None)
    )

    # 8. the DI8 wiring: the shipped effort table carries the key (block at high, advise at low), wl_checks raises it and the advisory twin, and neither loop profile parks it
    import wl_effort
    import wl_standdown

    shipped = wl_effort.load()[0]
    control(
        "the shipped effort table blocks deploy-inventory at high",
        wl_effort.verdict(D.KEY, "high", shipped),
        "block",
    )
    control(
        "the shipped effort table advises deploy-inventory at low",
        wl_effort.verdict(D.KEY, "low", shipped),
        "advise",
    )
    control(
        "the shipped effort table advises inventory-orphan at low",
        wl_effort.advises("inventory-orphan", "low", shipped),
        True,
    )
    checks_src = (pathlib.Path(D.__file__).with_name("wl_checks.py")).read_text(encoding="utf-8")
    check(
        "wl_checks raises deploy-inventory from wl_deployinv.text",
        "wl_deployinv.text(root)" in checks_src
        and 'vadd("deploy-inventory", False, _di)' in checks_src,
    )
    check(
        "wl_checks renders the stale duties and the orphans",
        "wl_schedred.duty_text(" in checks_src and '"inventory-orphan"' in checks_src,
    )
    check(
        "neither loop profile parks deploy-inventory", "deploy-inventory" in wl_standdown._PR_GUARD
    )

    print("%d control(s), %d failed" % (Tally.count, Tally.fails))
    return 1 if Tally.fails else 0


if __name__ == "__main__":
    sys.exit(main())
