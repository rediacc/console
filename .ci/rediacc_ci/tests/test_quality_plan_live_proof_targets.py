"""`check:ci-plan-live-proof` reads an LP box's target from its label, and from its `Accept:` line when the label suffix is not a live target.

The shape is agent/plans/PLAN-settings-ui-migration.md's `LP-benchm` (sig dd264104): the `m` suffix keeps the label unique after a move between plans, the ledgers cite its sig, so the label stays, and its `Accept: live-proof bench account-smoke` line names the target. The cases go through the gate's own `_fixture` and `box_findings` with the committed proof map.

THE CONTROLS: a label that IS a live target and disagrees with its Accept line stays LP3, and an unknown suffix whose Accept names a target the header does not declare stays LP3. A ticked box its own block retires runs nowhere, so its label is not judged, while the same box open, or ticked with plain evidence, stays LP3.
"""

from __future__ import annotations

import importlib.util
import pathlib
import sys
from typing import Any

import pytest

from rediacc_ci import paths

GATE_PATH = paths.repo_root() / ".ci" / "scripts" / "quality" / "check_plan_live_proof.py"


@pytest.fixture(scope="module")
def gate() -> Any:
    assert GATE_PATH.is_file(), "the gate moved: %s" % GATE_PATH
    paths.on_sys_path(pathlib.Path(GATE_PATH).parent)
    spec = importlib.util.spec_from_file_location("check_plan_live_proof_targets", GATE_PATH)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    # dataclasses resolves the gate's string annotations through sys.modules, so the module is registered before it runs.
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _findings(gate: Any, boxes: str) -> list[str]:
    plan = gate._fixture(boxes=boxes)
    view = gate.map_view(gate._complete_map())
    return [
        "%s %s" % (f.code, f.message) for f in gate.box_findings(plan, view.checks, view.live_of)
    ]


def _box(label: str, target: str) -> str:
    return "- [ ] %s [live] the bench smoke\n  Accept: live-proof %s account-smoke\n" % (
        label,
        target,
    )


def test_a_suffixed_label_takes_its_target_from_the_accept_line(gate: Any) -> None:
    plan = gate._fixture(boxes=_box("LP-benchm", "bench"))
    assert [t for t, _b in gate.lp_boxes(plan)] == ["bench"]
    assert _findings(gate, _box("LP-benchm", "bench")) == []


def test_control_the_unsuffixed_label_passes_the_same_way(gate: Any) -> None:
    assert _findings(gate, _box("LP-bench", "bench")) == []


def test_control_a_known_label_disagreeing_with_its_accept_line_stays_red(gate: Any) -> None:
    found = _findings(gate, _box("LP-bench", "hostinger"))
    assert any(f.startswith("LP3 ") and "accepts a run on hostinger" in f for f in found), found


def test_control_a_suffixed_label_accepting_an_undeclared_target_stays_red(gate: Any) -> None:
    found = _findings(gate, _box("LP-benchm", "hostinger"))
    assert any("does not declare" in f for f in found), found
    assert any("declares bench but has no" in f for f in found), found


def test_a_suffixed_label_with_no_accept_line_keeps_its_label(gate: Any) -> None:
    plan = gate._fixture(boxes="- [ ] LP-benchm [live] the bench smoke\n")
    assert [t for t, _b in gate.lp_boxes(plan)] == ["benchm"]
    found = _findings(gate, "- [ ] LP-benchm [live] the bench smoke\n")
    assert any("does not declare" in f for f in found), found


RETIRED = "  (ticked) 2026-12-27 by cafe0000: Superseded: renamed to BV1, not done\n"
PLAIN = "  (ticked) 2026-12-27 by cafe0000: the smoke passed\n"


def test_a_ticked_and_retired_box_with_an_unknown_label_is_not_judged(gate: Any) -> None:
    boxes = _box("LP-bench", "bench") + "- [x] LP-vm-simple [live] two apps\n" + RETIRED
    assert _findings(gate, boxes) == []


@pytest.mark.parametrize(("mark", "under"), [(" ", RETIRED), ("x", PLAIN), ("x", "")])
def test_control_an_unknown_label_that_is_open_or_not_retired_stays_red(
    gate: Any, mark: str, under: str
) -> None:
    boxes = _box("LP-bench", "bench") + "- [%s] LP-vm-simple [live] two apps\n" % mark + under
    found = _findings(gate, boxes)
    assert any("does not declare" in f for f in found), found


def test_control_a_retired_box_does_not_stand_in_for_a_declared_target(gate: Any) -> None:
    found = _findings(gate, "- [x] LP-vm-simple [live] two apps\n" + RETIRED)
    assert any("declares bench but has no" in f for f in found), found
