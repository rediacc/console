"""`worklist.py --plan-boxes <plan>` lists a plan's open boxes with their ready trailers (PLAN-landing-all.md D7, box WL2).

Read-only: per open box in file order, `sig8  clause-ids|all  <first 88 characters>`, then the `Plan-Box:` trailer to paste. An unknown plan and a plan with no open box exit 2.
"""

from __future__ import annotations

import json
import re

from rediacc_hooks.tests import wlfix

PLAN = "PLAN-pbx.md"
LONG = "LA1 [writer] " + "a very long first line that runs well past the eighty-eight cut " * 3

TEXT = (
    """# PLAN-pbx

Status: in-progress

## Boxes

- [ ] BX1 [writer] first open box of the fixture plan
- [x] BX2 [writer] a ticked box that must not be listed
- [ ] BX3 [writer] third box with a clause map
- [ ] %s
"""
    % LONG
)


def plant(fix, text: str = TEXT, name: str = PLAN) -> None:
    folder = fix.proj / "agent" / "plans"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_text(text, encoding="utf-8")


def sigs(text: str) -> list[str]:
    return [b[3] for b in wlfix.import_wl("wl_planrec").open_boxes(text)]


def test_three_open_boxes_print_in_file_order_with_trailers_and_the_ticked_one_is_absent(wl):
    plant(wl)
    got = wl.cli("--plan-boxes", PLAN)
    assert got.rc == 0, got.err[:400]
    want = sigs(TEXT)
    assert len(want) == 3, want
    lines = got.out.splitlines()
    assert len(lines) == 6, got.out
    for i, sig in enumerate(want):
        row, trailer = lines[2 * i], lines[2 * i + 1]
        assert re.match(r"^%s +all +\S" % sig, row), row
        assert trailer.strip() == "Plan-Box: %s#%s clauses=all" % (PLAN, sig), trailer
    assert "first open box of the fixture plan" in lines[0]
    assert "third box with a clause map" in lines[2]
    assert "ticked box" not in got.out


def test_the_first_line_is_cut_at_88_characters(wl):
    plant(wl)
    row = wl.cli("--plan-boxes", PLAN).out.splitlines()[4]
    first_match = re.match(r"^(\S+) +(\S+) +(.*)$", row)
    assert first_match is not None
    first = first_match.group(3)
    assert len(first) <= 88, (len(first), first)
    assert first.startswith("LA1 [writer] a very long"), first


def test_a_box_with_a_clause_map_prints_its_ids_and_the_trailer_names_them(wl):
    plant(wl)
    sig = sigs(TEXT)[1]
    ledger = wl.proj / "agent" / "ledgers"
    ledger.mkdir(parents=True, exist_ok=True)
    row = {
        "kind": "define",
        "plan": PLAN,
        "sig": sig,
        "clauses": [{"id": "C1", "half": "a", "text": "x"}, {"id": "C2", "half": "b", "text": "y"}],
    }
    (ledger / "plan-box-progress.jsonl").write_text(json.dumps(row) + "\n", encoding="utf-8")
    lines = wl.cli("--plan-boxes", PLAN).out.splitlines()
    assert re.match(r"^%s +C1,C2 +\S" % sig, lines[2]), lines[2]
    assert lines[3].strip() == "Plan-Box: %s#%s clauses=C1,C2" % (PLAN, sig), lines[3]
    assert " all " in lines[0]


def test_an_unknown_plan_exits_2_and_a_plan_with_no_open_box_exits_2(wl):
    got = wl.cli("--plan-boxes", "PLAN-nothing-here.md")
    assert got.rc == 2, (got.rc, got.out, got.err)
    assert got.out == ""
    plant(wl, "# PLAN-done\n\n- [x] DN1 [writer] already ticked\n", "PLAN-done.md")
    got = wl.cli("--plan-boxes", "PLAN-done.md")
    assert got.rc == 2, (got.rc, got.out, got.err)
    assert got.out == ""
    assert got.err.strip(), "an exit 2 names its reason"


def test_nothing_is_written(wl):
    plant(wl)
    path = wl.proj / "agent" / "plans" / PLAN
    before = path.read_bytes()
    events = wl.wl_events()
    assert wl.cli("--plan-boxes", PLAN).rc == 0
    assert path.read_bytes() == before
    assert wl.wl_events() == events
    assert not (wl.proj / "agent" / "ledgers" / "plan-box-progress.jsonl").exists()
