"""Contingency boxes: the `Trigger:` sub-line and the `trigger` row (agent/plans/PLAN-box-lease-binding.md D6, box BB9).

A `[writer]` box written "CONTINGENCY, opened only if ..." was listed READY with its trigger unfired (netaudit NC6, 2026-12-03). A `Trigger:` sub-line now holds it until `worklist.py --box-trigger` records `fired` or `not-fired` with a pointer that resolves.

Control: with the hold removed, the untriggered box is listed READY.
"""

from __future__ import annotations

import pathlib

from rediacc_hooks import plan_gate, syspath
from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_plan_gate import _plan_root, _t

syspath.on_sys_path(plan_gate.STOP_DIR)
B = wlfix.import_wl("wl_boxready")
D = wlfix.import_wl("wl_plandeps")
PB = wlfix.import_wl("wl_planbox")
PR = wlfix.import_wl("wl_planrec")
S = wlfix.import_wl("wl_survey")
W = wlfix.import_wl("wl_writersnow")
E = wlfix.import_wl("wl_effort")
STD = wlfix.import_wl("wl_standdown")

TICKED = "    (ticked) 2026-12-03T08:00:00Z by d778be9d: commit:abc1234567 the evidence line\n"
TRIGGER = "  Trigger: N1's loopback bound exceeds 2.5% after N2\n"


def _plan(boxes):
    return (
        "# PLAN\nStatus: approved\nOwner: d778be9d\nDepends-On: no-dep -- x\nPriority: P2 -- s\n"
        "Concurrency: parallel\nOwns: docs/{name}/**\n\n## Boxes\n%s" % boxes
    )


BOX = "- [ ] N6 [writer] CONTINGENCY, opened only if the bound is high: move the accounting\n"
FX = _plan(
    "- [x] N1 [writer] measure\n" + TICKED + "- [x] N2 [writer] tune\n" + TICKED + BOX + TRIGGER
)
REL = _t("fx")


def _sig(text, box_id):
    return next(b.sig for b in D.plan_boxes(text) if b.id == box_id)


def _root(tmp_path, text=FX):
    root = _plan_root(tmp_path, {"fx": text}, ["fx"])
    (tmp_path / "docs").mkdir(exist_ok=True)
    (tmp_path / "docs" / "m.md").write_text("bound 3.1%\n", encoding="utf-8")
    return root


def _record(
    root, state, text=FX, note="measured 3.1% on the loopback floor", ref="fileline:docs/m.md:1"
):
    row = PB.trigger_row(root, REL, _sig(text, "N6"), state, [ref], note, "d778be9d")
    PB.append_progress(root, row)
    return row


def _read(root):
    ready, skipped = B.ready_boxes(root, probe=S.static_probe())
    return {b.id: b for b in ready}, {k.id: k for k in skipped}


def test_an_untriggered_box_is_held_with_the_contingency_reason(tmp_path):
    ready, skipped = _read(_root(tmp_path))
    assert "N6" not in ready
    assert skipped["N6"].why.startswith("contingency: trigger not recorded")
    assert skipped["N6"].state == B.CONTINGENT


def test_control_without_the_hold_the_untriggered_box_is_ready(tmp_path, monkeypatch):
    monkeypatch.setattr(B, "trigger_hold", lambda *_a, **_k: ("", ""))
    ready, _skipped = _read(_root(tmp_path))
    assert "N6" in ready


def test_a_fired_trigger_makes_the_box_ready(tmp_path):
    root = _root(tmp_path)
    _record(root, "fired")
    ready, _skipped = _read(root)
    assert "N6" in ready


def test_a_not_fired_trigger_leaves_the_box_to_the_leads_tick(tmp_path):
    root = _root(tmp_path)
    _record(root, "not-fired")
    ready, skipped = _read(root)
    assert "N6" not in ready
    assert skipped["N6"].state == B.NOT_FIRED
    assert "no commit" in skipped["N6"].why


def test_a_fired_box_that_names_a_ruling_waits_on_the_operator(tmp_path):
    text = FX.replace("after N2\n", "after N2, with an operator ruling\n")
    root = _root(tmp_path, text)
    _record(root, "fired", text=text)
    ready, skipped = _read(root)
    assert "N6" not in ready
    assert skipped["N6"].state == B.OPERATOR


def test_the_newest_row_wins(tmp_path):
    root = _root(tmp_path)
    _record(root, "fired")
    _record(root, "not-fired", note="remeasured after the tuning landed")
    ready, _skipped = _read(root)
    assert "N6" not in ready


def test_an_unresolvable_pointer_is_refused(tmp_path):
    root = _root(tmp_path)
    for ref in ("fileline:docs/missing.md:1", "nonsense", "commit:0000000000"):
        try:
            PB.trigger_row(root, REL, _sig(FX, "N6"), "fired", [ref], "a note", "d778be9d")
        except (PB.PlanBoxError, PR.RecordError):
            continue
        raise AssertionError("%s was accepted" % ref)
    assert PB.read_progress(root) == []


def test_a_row_needs_a_trigger_line_a_known_state_a_pointer_and_a_note(tmp_path):
    root = _root(tmp_path, FX.replace(TRIGGER, ""))
    bare = FX.replace(TRIGGER, "")
    good = ["fileline:docs/m.md:1"]
    cases: tuple[tuple[str, str, list[str], str], ...] = (
        (bare, "fired", good, "a note"),
        (FX, "maybe", good, "a note"),
        (FX, "fired", [], "a note"),
        (FX, "fired", good, " "),
    )
    for text, state, pointers, note in cases:
        (pathlib.Path(root) / REL).write_text(text, encoding="utf-8")
        try:
            PB.trigger_row(root, REL, _sig(text, "N6"), state, pointers, note, "d778be9d")
        except PB.PlanBoxError:
            continue
        raise AssertionError("accepted %r" % ((state, pointers, note),))


def test_adding_the_sub_line_leaves_the_sig_unchanged():
    assert _sig(FX, "N6") == _sig(FX.replace(TRIGGER, ""), "N6")
    block = D.box_block(FX, next(b.line for b in D.plan_boxes(FX) if b.id == "N6"))
    assert D.box_trigger(block) == "N1's loopback bound exceeds 2.5% after N2"
    assert D.box_trigger(BOX) == ""


def test_the_missing_sub_line_is_a_finding():
    bare = FX.replace(TRIGGER, "")
    ((code, msg),) = D.contingency_findings(bare)
    assert code == D.CONTINGENCY_FINDING
    assert "N6" in msg
    assert "Trigger:" in msg
    assert D.contingency_findings(FX) == []


def test_the_finding_reads_the_head_of_a_box_and_not_an_inner_branch():
    for head in (
        "[writer] (optional, after V3) add the merge flag",
        "[writer] Conditional: only when a newer release fixes it, bump",
        "[writer] Only if M1 refutes sharing: keep extents shared",
        "[operator] Only when W1 shows it: create the identity",
        "[writer] If and only if phase two passed: flip the tier",
    ):
        assert D.contingency_findings(_plan("- [ ] Q1 %s\n" % head)), head
    for inner in (
        "[live] A writer spawned into a lease runs `mktemp -d` and gets a path under the lease root, which proves the harness starts there; if it does not, D1 falls back and only when that happens this box records it.",
        "[writer] renet enforcement opt-in: an org setting carried to renet turns a missing receipt into a refusal, only when the certificate carries a forced command.",
        "[writer] The proposer's 2FA is asked only when a change is held: classify first.",
        "[writer] Contingency boxes per D6: hold a box until its trigger is recorded.",
        "[lead] Read the log retention for each gateway and record it; operator-only if the token lacks the scope.",
    ):
        assert D.contingency_findings(_plan("- [ ] Q1 %s\n" % inner)) == [], inner
    assert D.contingency_findings(_plan("- [x] Q1 [writer] CONTINGENCY: done\n" + TICKED)) == []


def test_a_verdict_is_due_once_every_deciding_box_is_ticked_and_no_row_exists(tmp_path):
    # The planted control: OP1 of PLAN-pr-path-ephemeral-credentials.md, "Only if W1 shows the Worker needs mail credentials".
    text = _plan(
        "- [x] W1 [writer] measure the preview\n"
        + TICKED
        + "- [ ] OP1 [operator] Only if W1 shows the Worker needs mail credentials: create an identity\n"
        "  Trigger: W1 shows the Worker needs mail credentials\n"
    )
    root = _root(tmp_path, text)
    ((key, line, cmd),) = B.verdicts_due(root, "d778be9d")
    assert key == "PLAN-fx.md#%s" % _sig(text, "OP1")
    assert "W1" in line
    assert "--box-trigger d778be9d" in cmd
    PB.append_progress(
        root,
        PB.trigger_row(
            root,
            REL,
            _sig(text, "OP1"),
            "not-fired",
            ["fileline:docs/m.md:1"],
            "not needed",
            "d778be9d",
        ),
    )
    assert B.verdicts_due(root, "d778be9d") == []


def test_no_verdict_is_due_while_a_deciding_box_is_open(tmp_path):
    text = FX.replace("- [x] N2 [writer] tune\n" + TICKED, "- [ ] N2 [writer] tune\n")
    assert B.verdicts_due(_root(tmp_path, text), "d778be9d") == []


def test_the_survey_routes_the_three_states(tmp_path):
    root = _root(tmp_path)
    key = (REL, _sig(FX, "N6"))
    assert S.classify_boxes(root, [REL], judgments=[])[key] == S.CONTINGENT
    assert S.GROUP_OF[S.CONTINGENT] == "CONTINGENT"
    assert "CONTINGENT" in W.SURVEY_GROUPS
    assert "CONTINGENT" in W.NOT_WRITER_GROUPS
    _record(root, "fired")
    assert S.classify_boxes(root, [REL], judgments=[])[key] == S.CODE_START
    _record(root, "not-fired", note="remeasured after the tuning")
    assert S.classify_boxes(root, [REL], judgments=[])[key] == S.PRESENT


def test_a_trigger_row_retires_the_cached_class_and_ready_answers(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    root = _root(tmp_path)
    key = (REL, _sig(FX, "N6"))
    before = S._class_key(root, [REL])
    assert S.box_classes(root, [REL])[key] == S.CONTINGENT
    _record(root, "fired")
    assert S._class_key(root, [REL]) != before
    assert S.box_classes(root, [REL])[key] == S.CODE_START


def test_the_duty_blocks_at_on_and_the_development_tree_keeps_it():
    assert E.verdict("contingency-verdict-due", "on") == "block"
    assert "contingency-verdict-due" in STD.PR_LOOP.keeps
    assert "contingency-verdict-due" not in STD.LANDING_TREE.keeps


def test_the_verb_records_on_write_only_and_refuses_an_unresolvable_pointer(wl):
    wl.reg_repo()
    plan = wl.proj / REL
    plan.parent.mkdir(parents=True, exist_ok=True)
    plan.write_text(FX, encoding="utf-8")
    (wl.proj / "docs").mkdir(exist_ok=True)
    (wl.proj / "docs" / "m.md").write_text("bound 3.1%\n", encoding="utf-8")
    sig = _sig(FX, "N6")
    args = ("--box-trigger", wlfix.ME, REL, sig)
    note = ("--", "measured 3.1% on the loopback floor")

    bad = wl.cli(*args, "fired", "fileline:docs/missing.md:1", *note, "--write")
    assert bad.rc == 2, (bad.out, bad.err)
    dry = wl.cli(*args, "fired", "fileline:docs/m.md:1", *note)
    assert dry.rc == 0, (dry.out, dry.err)
    assert PB.read_progress(wl.proj) == []

    got = wl.cli(*args, "fired", "fileline:docs/m.md:1", *note, "--write")
    assert got.rc == 0, (got.out, got.err)
    ((row),) = PB.read_progress(wl.proj)
    assert (row["kind"], row["state"], row["sig"]) == ("trigger", "fired", sig)


def test_the_finding_reads_contingency_in_any_case_and_not_a_box_about_contingency_boxes():
    for head in (
        "[writer] Contingency, opened only if the bound is high: move the accounting",
        "[writer] contingency: move the accounting",
        "[writer] Move the accounting, opened only when the bound is high",
    ):
        assert D.contingency_findings(_plan("- [ ] Q1 %s\n" % head)), head
    for about in (
        "[writer] Contingency boxes per D6: hold a box until its trigger is recorded.",
        "[lead] Docs and the first contingency box: the survey brief.",
    ):
        assert D.contingency_findings(_plan("- [ ] Q1 %s\n" % about)) == [], about


def test_the_stop_hook_raises_the_duty_with_the_verb_line(monkeypatch):
    checks = wlfix.import_wl("wl_checks")
    wl_ci = wlfix.import_wl("wl_ci")
    audit = wlfix.import_wl("wl_boxaudit")
    monkeypatch.setattr(audit, "uninvestigated_cached", lambda _root, _me: [])
    monkeypatch.setattr(wl_ci, "publish_divergence", lambda _root: ("ok", 0, ""))
    monkeypatch.setattr(wl_ci, "submodule_pointer_moves", lambda _root: [])

    def raised(due):
        monkeypatch.setattr(B, "verdicts_due", lambda _root, _me="": due)
        got = []
        checks._stop_landed_work(
            {
                "me8": wlfix.ME,
                "root": ".",
                "state_doc": {},
                "vadd": lambda key, _always, text, **_k: got.append((key, text)),
                "vsig_clear": lambda *_a, **_k: None,
                "worklist": None,
                "session_id": wlfix.ME,
            }
        )
        return [text for key, text in got if key == "contingency-verdict-due"]

    (text,) = raised(
        [("PLAN-fx.md#aa", "PLAN-fx.md#aa N6: the bound", "worklist.py --box-trigger x")]
    )
    assert "THIS IS A HOOK BUG" not in text
    assert "worklist.py --box-trigger x" in text
    assert raised([]) == []


def test_a_box_whose_trigger_did_not_fire_ticks_with_the_measurement_and_no_commit(wl):
    wl.reg_repo()
    for rel, text in (
        (REL, FX),
        ("docs/m.md", "bound 1.1%\n"),
        (".ci/config/plan-boxes.json", '{"plans": {}}\n'),
    ):
        path = wl.proj / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    wl.git("add", "-A")
    wl.git("commit", "-qm", "docs: the plan and its measurement")
    sig = _sig(FX, "N6")
    where = ("fileline:docs/m.md:1",)
    got = wl.cli(
        "--box-trigger", wlfix.ME, REL, sig, "not-fired", *where, "--", "measured 1.1%", "--write"
    )
    assert got.rc == 0, (got.out, got.err)
    evidence = "docs/m.md:1 reads 1.1%, so the trigger did not fire and no code is needed"
    got = wl.cli(
        "--plan-tick",
        wlfix.ME,
        REL,
        sig,
        evidence,
        "--investigate",
        "present",
        *where,
        "plan:" + REL,
        "--write",
    )
    assert got.rc == 0, (got.out, got.err)
    assert "- [x] N6" in (wl.proj / REL).read_text(encoding="utf-8")
