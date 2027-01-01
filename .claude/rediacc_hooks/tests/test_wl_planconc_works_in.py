"""`wl_planconc.box_verdict` admits a brief that finishes an in-flight box inside the lease holding it (operator ruling #9f7d2560).

Rule 8 of the spawn guard refused every brief naming a box IN-FLIGHT in an unlanded lease, so a half-done slice had to land before a follow-up writer could finish it. A brief whose `Works-In-Lease:` names exactly that lease is now admitted; another lease, a landed box, a lease held `do not land`, or no line still refuses. Plan names, signatures and lease ids here are synthetic.
"""

from __future__ import annotations

from rediacc_hooks.tests import wlfix

X = wlfix.import_wl("wl_planconc")

PLAN = "PLAN-zz-synthetic.md"
SIG = "0a1b2c3d"
LEASE = "feedf00d-001"
OTHER = "feedf00d-002"


def bindings(state=X.IN_FLIGHT, lease=LEASE, hold=None):
    row = {
        "state": state,
        "plan": "agent/plans/" + PLAN,
        "sig": SIG,
        "lease": lease,
        "commits": 1,
        "hold": hold,
    }
    if state == X.LANDED_AWAITING_TICK:
        row["landed"] = ["c0ffee00c0ffee00"]
    return lambda: {("agent/plans/" + PLAN, SIG): row}


def brief(works_in=None):
    text = "Plan-Box: %s#%s clauses=all\nOwns: docs/zz/**\n" % (PLAN, SIG)
    if works_in:
        text += "Works-In-Lease: %s\n" % works_in
    return text


def verdict(text, read):
    return X.box_verdict(X.brief_boxes(text), {PLAN}, read)


def test_brief_boxes_carries_the_works_in_lease_id():
    got = X.brief_boxes(brief(LEASE))
    assert got == {(PLAN, SIG)}
    assert got.works_in == LEASE
    assert X.brief_boxes(brief()).works_in == ""
    assert X.works_in_lease("Works-In-Lease: `%s`" % LEASE) == LEASE


def test_the_same_lease_is_admitted_with_a_note():
    got = verdict(brief(LEASE), bindings())
    assert got.allow, got
    assert LEASE in got.note
    assert "%s#%s" % (PLAN, SIG) in got.note


def test_the_same_lease_is_admitted_through_spawn_verdict():
    """The guard's call: `spawn_verdict` hands the brief's boxes, with their `works_in`, to `box_verdict`."""
    xi = {PLAN: X.PlanX(PLAN, owns=("docs/zz/**",))}
    text = brief(LEASE)
    got = X.spawn_verdict(
        {PLAN}, {}, xi.__getitem__, None, boxes=X.brief_boxes(text), bindings=bindings()
    )
    assert got.allow, got
    refused = X.spawn_verdict(
        {PLAN}, {}, xi.__getitem__, None, boxes=X.brief_boxes(brief()), bindings=bindings()
    )
    assert not refused.allow
    assert refused.kind == "box-bound"


def test_a_different_lease_is_refused():
    got = verdict(brief(OTHER), bindings())
    assert not got.allow
    assert got.kind == "box-bound"
    assert "land it first" in got.lines[0]


def test_a_landed_box_is_refused_even_naming_its_lease():
    got = verdict(brief(LEASE), bindings(state=X.LANDED_AWAITING_TICK))
    assert not got.allow
    assert got.kind == "box-bound"
    assert "judge it first" in got.lines[0]


def test_a_lease_held_do_not_land_still_admits_a_brief_working_in_it():
    """The writer is sent into the lease to do the work its hold waits on, so `land it first` cannot apply (item 755df452)."""
    got = verdict(
        brief(LEASE), bindings(hold={"item": "abcd1234", "reason": "do not land -- superseded"})
    )
    assert got.allow, got


def test_a_box_held_in_a_different_lease_is_refused_without_working_in_it():
    got = verdict(brief(OTHER), bindings(hold={"item": "abcd1234", "reason": "waiting on locales"}))
    assert not got.allow
    assert got.kind == "box-bound"


def test_header_boxes_reads_only_plan_box_lines():
    ref = "%s#%s" % (PLAN, SIG)
    quoted = "Plan-Box: none -- quotes %s in prose\nsee also %s here\n" % (ref, ref)
    assert X.header_boxes(quoted) == set()
    assert X.header_boxes("Plan-Box: %s clauses=all\n" % ref) == {(PLAN, SIG)}
    assert X.header_boxes("- `Plan-Box: %s`\n" % ref) == {(PLAN, SIG)}
    got = X.header_boxes(brief(LEASE) + "Works-In-Lease: %s\n" % LEASE)
    assert got.works_in == LEASE


def test_header_boxes_reads_a_serving_verb_in_prose():
    """Review 26b19d00.1: prose that sets out to serve, implement, tick or finish a box names it; a citation, a negated verb or a `Plan-Box: none` reason does not."""
    ref = "%s#%s" % (PLAN, SIG)
    for line in (
        "serve %s" % ref,
        "Implement the box %s now." % ref,
        "- tick %s with the landed sha" % ref,
        "Finish %s in the lease." % ref,
        "serves `%s`" % ref,
    ):
        assert X.header_boxes(line + "\n") == {(PLAN, SIG)}, line
    for line in (
        "see %s for context" % ref,
        "do not serve %s" % ref,
        "never implement %s" % ref,
        "Plan-Box: none -- serve %s later" % ref,
        "the reviewer served %s" % ref,
    ):
        assert X.header_boxes(line + "\n") == set(), line


def test_header_boxes_agrees_with_brief_boxes_on_a_header_brief():
    """Review 26b19d00.2: the Stop hook's readers (`brief_boxes` in wl_survey and wl_spawntrack) and the spawn guard's `header_boxes` name the same boxes, lease and superseded lease on a brief whose box sits on its `Plan-Box:` line, and differ only on a quoted reference."""
    ref = "%s#%s" % (PLAN, SIG)
    other = "PLAN-other.md#0123abcd"
    text = (
        "Plan-Box: %s clauses=all\nPlan-Box: %s clauses=B1\nWorks-In-Lease: %s\nSupersedes-Lease: %s\nOwns: a/**\n"
        % (ref, other, LEASE, OTHER)
    )
    head, full = X.header_boxes(text), X.brief_boxes(text)
    assert head == full == {(PLAN, SIG), ("PLAN-other.md", "0123abcd")}
    assert head.works_in == full.works_in == LEASE
    assert head.supersedes == full.supersedes == OTHER
    quoted = "Plan-Box: none -- quotes %s\n" % ref
    assert X.brief_boxes(quoted) == {(PLAN, SIG)}
    assert X.header_boxes(quoted) == set()


def test_a_none_brief_quoting_a_bound_box_is_admitted():
    quoted = "Plan-Box: none -- quotes %s#%s\nOwns: docs/zz/**\n" % (PLAN, SIG)
    assert X.box_verdict(X.header_boxes(quoted), set(), bindings()).allow


def test_an_ordinary_hold_still_admits_the_same_lease():
    got = verdict(brief(LEASE), bindings(hold={"item": "abcd1234", "reason": "waiting on locales"}))
    assert got.allow, got


def test_no_trailer_is_refused_as_before_and_names_the_way_in():
    got = verdict(brief(), bindings())
    assert not got.allow
    assert got.kind == "box-bound"
    assert "land it first" in got.lines[0]
    assert "Works-In-Lease: %s" % LEASE in got.lines[0]


def test_an_explicit_works_in_argument_wins_over_the_brief():
    named = X.brief_boxes(brief())
    assert X.box_verdict(named, {PLAN}, bindings(), works_in=LEASE).allow
    assert not X.box_verdict(X.brief_boxes(brief(LEASE)), {PLAN}, bindings(), works_in="").allow


NEVER = "do not land -- superseded by a synthetic redo"


def test_a_superseded_never_land_lease_frees_its_box():
    """A box in flight only in a lease held `do not land` is admitted when the brief names that lease in `Supersedes-Lease:`."""
    text = brief() + "Supersedes-Lease: %s\n" % LEASE
    assert X.brief_boxes(text).supersedes == LEASE
    got = verdict(text, bindings(hold=NEVER))
    assert got.allow, got
    assert LEASE in got.note


def test_supersedes_is_refused_for_a_lease_not_held_never_land_or_another_lease():
    """Control: the line frees nothing when the lease is live, or names a different lease."""
    live = verdict(brief() + "Supersedes-Lease: %s\n" % LEASE, bindings())
    assert not live.allow
    assert live.kind == "box-bound"
    other = verdict(brief() + "Supersedes-Lease: %s\n" % OTHER, bindings(hold=NEVER))
    assert not other.allow
    assert other.kind == "box-bound"


def test_a_brief_with_a_box_in_its_lease_and_a_superseded_box_names_both():
    """The note lists the superseded box too, so it is not admitted silently beside the inside one."""
    sig2 = "9f8e7d6c"
    base = "agent/plans/" + PLAN

    def row(sig, lease, hold):
        return {
            "state": X.IN_FLIGHT,
            "plan": base,
            "sig": sig,
            "lease": lease,
            "commits": 1,
            "hold": hold,
        }

    def read():
        return {(base, SIG): row(SIG, LEASE, None), (base, sig2): row(sig2, OTHER, NEVER)}

    text = (
        "Plan-Box: %s#%s clauses=all\nPlan-Box: %s#%s clauses=all\nOwns: docs/zz/**\n"
        "Works-In-Lease: %s\nSupersedes-Lease: %s\n" % (PLAN, SIG, PLAN, sig2, LEASE, OTHER)
    )
    got = verdict(text, read)
    assert got.allow, got
    assert "%s#%s" % (PLAN, SIG) in got.note
    assert "%s#%s" % (PLAN, sig2) in got.note
