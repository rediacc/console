"""`scripts/dev/step_order.py`: which open code steps can be written in one shared worktree, and in which order."""

from __future__ import annotations

import importlib.util
import json
import re
import sys
from typing import TYPE_CHECKING

from rediacc_ci import paths

if TYPE_CHECKING:
    import pathlib

_SPEC = importlib.util.spec_from_file_location(
    "step_order", paths.from_root("scripts", "dev", "step_order.py")
)
assert _SPEC is not None
assert _SPEC.loader is not None
step_order = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(step_order)

A = "PLAN-a.md"
B = "PLAN-b.md"
PLAN_A = """# PLAN: a

- [x] S1 [writer] Done before.
  Depends on: none.
- [ ] S2 [writer] Next.
  Depends on: S1.
- [ ] S3 [writer] After it.
  Owns: x.py. Depends on: S2. Accept: `true` rc 0
- [ ] S4 [live] A run on bench.
  Depends on: S3.
- [ ] S5 [writer] Needs the run.
  Depends on: S4.
- [ ] S6 [writer] Names a step no plan holds.
  Depends on: S99.
- [ ] S7 [lead] The lead's own.
  Depends on: none.
- [ ] S8 [writer] Waits for a whole plan.
  Depends on: PLAN-c.md.
- [ ] S9 [writer] Waits for something in words.
  Depends on: the new design.
- [ ] S10 [writer] Behind a held step.
  Depends on: S5.
"""
PLAN_B = """# PLAN: b

- [ ] T1 [writer] Waits on the other plan.
  Depends on: PLAN-a.md#S3.
"""
CLASSES = {"S2": "CODE (CODE-START)", "S7": "CODE (CODE-LEAD)", "S4": "HAND-DRILL (on bench)"}


def _run(tmp_path: pathlib.Path, capsys, *extra: str) -> tuple[str, list[list[str]]]:
    survey = ["## tables"]
    for name, text in ((A, PLAN_A), (B, PLAN_B)):
        (tmp_path / name).write_text(text, encoding="utf-8")
        survey.append("### %s" % name)
        for (_plan, step), sig in step_order.signatures(name, text).items():
            survey.append(
                "| %s | %s | %s | none | e |" % (sig, step, CLASSES.get(step, "CODE (HELD)"))
            )
    (tmp_path / "survey.md").write_text("\n".join(survey) + "\n## Totals\n", encoding="utf-8")
    out = tmp_path / "out.json"
    argv = [str(tmp_path / "survey.md"), "--plans", str(tmp_path), "--json", str(out), *extra]
    assert step_order.main(argv) == 0
    rows = json.loads(out.read_text(encoding="utf-8"))
    assert all(re.fullmatch(r"[0-9a-f]{8}", r["sig"]) for wave in rows for r in wave)
    return capsys.readouterr().out, [[r["step"] for r in wave] for wave in rows]


def test_a_step_follows_the_one_before_it_without_a_landing(tmp_path, capsys):
    """S3 and T1 are HELD in the survey because S2 has not landed; in one tree they are the next waves."""
    text, found = _run(tmp_path, capsys)
    assert found == [["S2"], ["S3"], ["T1"]]
    assert "8 code steps: 3 writable in 3 waves, 5 held" in text


def test_a_step_behind_a_live_run_or_an_unknown_name_is_held_and_says_by_what(tmp_path, capsys):
    text, found = _run(tmp_path, capsys)
    assert not {"S5", "S6"} & {s for wave in found for s in wave}
    assert "held by PLAN-a.md#S4: 2" in text, "S10 waits for it through S5"
    assert "held by PLAN-a.md#S99: 1" in text
    assert "held by PLAN-c.md#?: 1" in text
    assert "held by PLAN-a.md#?: 1" in text


def test_the_hook_folder_does_not_stay_on_the_import_path():
    before = list(sys.path)
    step_order.signatures(A, PLAN_A)
    assert sys.path == before


def test_a_step_of_another_session_is_left_out_with_what_waits_for_it(tmp_path, capsys):
    mine = tmp_path / "without.txt"
    mine.write_text("PLAN-a.md#S3\n", encoding="utf-8")
    text, found = _run(tmp_path, capsys, "--without", str(mine))
    assert found == [["S2"]]
    assert "held by PLAN-a.md#S3: 1" in text


def test_a_verdict_outranks_the_class_of_the_survey(tmp_path, capsys):
    sig = step_order.signatures(A, PLAN_A)
    steps = [
        {"plan": "agent/plans/" + A, "sig": sig[(A, "S2")], "verdict": "waits-operator"},
        {"plan": A, "sig": sig[(A, "S7")], "verdict": "code-to-write"},
    ]
    journal = tmp_path / "journal.jsonl"
    rows = [{"type": "started"}, {"type": "result", "result": {"steps": steps}}]
    journal.write_text("\n".join(map(json.dumps, rows)) + "\n", encoding="utf-8")
    _text, found = _run(tmp_path, capsys, "--verdicts", str(journal))
    assert found == [["S7"]]


def test_only_a_plain_none_means_no_dependency():
    """`none until ...` is a dependency in words, and an empty line is none at all (review findings 774d0fa8.1 and .2)."""

    def needs(value: str) -> set:
        return step_order.read_plan(A, "- [ ] S1 [writer] x\n  Depends on: %s\n" % value)[1].get(
            (A, "S1"), set()
        )

    for free in ("none.", "None", "nothing", "", "none (the first step)."):
        assert needs(free) == set(), free
    for held in ("none until the new design lands", "the new design"):
        assert needs(held) == {(A, "?")}, held


def test_a_survey_without_steps_is_refused(tmp_path, capsys):
    (tmp_path / A).write_text(PLAN_A, encoding="utf-8")
    (tmp_path / "survey.md").write_text("## Totals\n", encoding="utf-8")
    assert step_order.main([str(tmp_path / "survey.md"), "--plans", str(tmp_path)]) == 2
    assert "VACUOUS" in capsys.readouterr().err


def test_a_survey_without_a_step_table_is_refused_and_never_read_as_nothing_to_do(tmp_path, capsys):
    (tmp_path / A).write_text(PLAN_A, encoding="utf-8")
    survey = tmp_path / "survey.md"
    survey.write_text("## tables\nno row here\n", encoding="utf-8")
    assert step_order.main([str(survey), "--plans", str(tmp_path)]) == 2
    assert "VACUOUS" in capsys.readouterr().err
