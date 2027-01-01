#!/usr/bin/env python3
"""Controls for wl_plandeps, the `Depends-On:` grammar and plan graph (agent/plans/PLAN-plan-dependencies.md section 5a).

    python3 .claude/hooks/stop/test-plandeps.py

Auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py (glob over test-*.py under .claude/hooks/stop/), so no table edit is needed to wire this file in.

EVERY REFUSAL HAS A PASSING TWIN built from the same fixture with one fact changed, because a parser that rejects everything passes every malformed case and one that accepts everything passes every valid case. The graph cases run on `Graph.from_texts` (pure); one case drives `Graph.load` against a directory on disk, with an override, because that is the door the guard uses.
"""

import importlib.util
import json
import pathlib
import tempfile
import typing

import wl_planconc as X
import wl_plandeps as D
import wl_planfile

_CI = pathlib.Path(__file__).resolve().parents[3] / ".ci" / "rediacc_ci"


def _by_file(name):
    """A `.ci/rediacc_ci` module loaded BY FILE, not through a `sys.path` hop (test_canonical_sys_path_hop.py freezes those)."""
    spec = importlib.util.spec_from_file_location(name, _CI / ("%s.py" % name))
    if spec is None or spec.loader is None:
        raise SystemExit("%s: .ci/rediacc_ci/%s.py is missing" % (__file__, name))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


controls = _by_file("controls")
runtmp = _by_file("runtmp")

CONTROL_FLOOR = 405  # 376 before the PLAN-box-lease-binding BB8 box-rule controls (brief_boxes, the land and judge refusals, the plan-only note, JUDGED-PARTIAL admitted, a raising reader failing open, the rule-off control); 336 before the PLAN-push-decoupling N1 `Needs:` controls; 330 before the #55b1f90b controls (Plan none serves no plan, owns_line_problem both ways, a disjoint planless spawn beside a live exclusive); 320 before the review 9450761b and dfb34f9d controls (submodule overlap, one .gitmodules read, the serving-plan mutex and Owns-none exclusive); 319 before the 2026-10-28 disjoint-writer control (an exclusive plan refuses only an overlap); 271 before PLAN-tested-on-bench V3 added the 48 Live-Proof grammar and waiver controls; 253 before PLAN-plan-preflight PF1 added the eight Revalidated controls; 90 before PLAN-plan-priority-concurrency T1/T2 added the X grammar, set_x, linked_plan (now read by wl_planconc.item_plan), the overlap table, spawn_verdict and order_key controls; 216 before the X_FIELDS_REQUIRED migration flag and its "not judged before the migration" control were deleted
T = controls.Controls("plandeps", floor=CONTROL_FLOOR)
check = T.check


def plan(status="in-progress", dep=None, extra=""):
    head = "# PLAN: x\n\nStatus: %s\nOwner: cafe0000\n" % status
    if dep is not None:
        head += "Depends-On: %s\n" % dep
    return head + extra + "\n## Tasks\n\n- [ ] T1 a box\n"


def errs(value):
    return D.parse_depends(value)[1]


def ok(value):
    parsed, e = D.parse_depends(value)
    return parsed is not None and not e


def dep(value):
    """The parsed value, or a loud stop: a None here is a parser regression, not a control result."""
    got, e = D.parse_depends(value)
    if got is None:
        raise SystemExit("parse_depends(%r) refused a valid value: %s" % (value, e))
    return got


def hdep(header):
    got = header.depends
    if got is None:
        raise SystemExit("the header carries no valid Depends-On: %r" % (header,))
    return got


def some[V](value: V | None) -> V:
    """The parsed value, or a loud stop: a None here is a parser regression, not a control result (the shape of `dep` above, typed so the checker sees the narrowing)."""
    if value is None:
        raise SystemExit("expected a parsed value, got None")
    return value


def fget(header, name):
    """(lineno, parsed) of a header field, or None when absent."""
    f = header.get(name)
    return None if f is None else (f.lineno, f.parsed)


# --------------------------------------------------------------------------- parse: accepted shapes, each against its malformed twins.

check("parse: a list", ok("PLAN-a.md, PLAN-b.md"), True)
check(
    "parse: the list's edges",
    [str(e) for e in dep("PLAN-a.md, PLAN-b.md").edges],
    ["PLAN-a.md", "PLAN-b.md"],
)
check("parse: no-dep --", ok("no-dep -- touches only the account portal"), True)
check("parse: no-dep em dash", ok("no-dep \u2014 touches only the account portal"), True)
check(
    "parse: no-dep reason kept",
    dep("no-dep -- touches only the account portal").no_dep,
    "touches only the account portal",
)
check(
    "parse: a list with a trailing note",
    dep("PLAN-a.md -- shares device-codes.ts").note,
    "shares device-codes.ts",
)
check(
    "parse: a task edge by id",
    dep("PLAN-y.md#T3").edges,
    (D.Edge("PLAN-y.md", "T3"),),
)
check(
    "parse: a task edge by dotted id",
    dep("PLAN-y.md#R20260925.5").edges[0].task,
    "R20260925.5",
)
check("parse: a path token is refused", bool(errs("agent/plans/PLAN-a.md")), True)
check(
    "parse: the path message names the basename",
    "'PLAN-a.md'" in errs("agent/plans/PLAN-a.md")[0],
    True,
)
check("parse: a non-PLAN name is refused", bool(errs("README.md")), True)
check("parse: free text is refused", bool(errs("the spec-X plan")), True)
check("parse: a backticked token is refused (one spelling)", bool(errs("`PLAN-a.md`")), True)
check("parse: a trailing comma is refused", bool(errs("PLAN-a.md,")), True)
check("parse: a leading comma is refused", bool(errs(", PLAN-a.md")), True)
check("parse: a doubled comma is refused", bool(errs("PLAN-a.md,, PLAN-b.md")), True)
check("parse: an empty value is refused", bool(errs("")), True)
check("parse: no-dep without a reason is refused", bool(errs("no-dep")), True)
check("parse: no-dep -- with nothing after is refused", bool(errs("no-dep --")), True)
check("parse: a reason under 12 chars is refused", bool(errs("no-dep -- too short")), True)
check("parse: a reason of exactly 12 chars passes", ok("no-dep -- abcdefghijkl"), True)
check("parse: a vague reason is refused", bool(errs("no-dep -- none")), True)
check("parse: n/a is refused", bool(errs("no-dep -- n/a")), True)
check(
    "parse: no-dep mixed into a list is refused",
    bool(errs("PLAN-a.md, no-dep -- a real reason here")),
    True,
)
check("parse: a duplicate token is refused", bool(errs("PLAN-a.md, PLAN-a.md")), True)

# --------------------------------------------------------------------------- parse_header: window, second line, emphasis.

h = D.parse_header(plan(dep="PLAN-a.md"))
check(
    "header: the field is found", fget(h, D.FIELD), (5, D.DependsOn(edges=(D.Edge("PLAN-a.md"),)))
)
check("header: status is read", h.status, "in-progress")
check("header: no structural errors", h.errors, ())
# The memoized header shares `errors` and every `Field` with the cache; that is safe only while they are immutable, so the control pins it (9983a85c.1).
_shared = D.parse_header(plan(dep="PLAN-a.md", extra="Depends-On: PLAN-b.md\n"))
check("header: errors is an immutable tuple", isinstance(_shared.errors, tuple), True)
try:
    _field: typing.Any = _shared.fields[D.FIELD]
    _field.errors = ("x",)
    _frozen = False
except AttributeError:
    _frozen = True
check("header: a Field cannot be edited in place", _frozen, True)
_shared.fields.clear()
check(
    "header: clearing one caller's fields leaves the next caller's header whole",
    D.FIELD in D.parse_header(plan(dep="PLAN-a.md", extra="Depends-On: PLAN-b.md\n")).fields,
    True,
)
h = D.parse_header(plan(dep="PLAN-a.md", extra="Depends-On: PLAN-b.md\n"))
check("header: a second line is a structural error", len(h.field_errors(D.FIELD)), 1)
check("header: the first line still parses", str(hdep(h).edges[0]), "PLAN-a.md")
late = (
    "# PLAN: x\n\nStatus: draft\n"
    + "".join("Note-%d: x\n" % i for i in range(7))
    + "Depends-On: PLAN-a.md\n\n## Tasks\n"
)
h = D.parse_header(late)
check(
    "header: line 11 is outside the window",
    (h.get(D.FIELD), len(h.field_errors(D.FIELD))),
    (None, 1),
)
at10 = (
    "# PLAN: x\n\nStatus: draft\n"
    + "".join("Note-%d: x\n" % i for i in range(6))
    + "Depends-On: PLAN-a.md\n\n## Tasks\n"
)
check("header: line 10 is inside it (twin)", (fget(D.parse_header(at10), D.FIELD) or (0,))[0], 10)
check(
    "header: an emphasised key is an error",
    bool(D.parse_header("Status: draft\n**Depends-On:** PLAN-a.md\n").field_errors(D.FIELD)),
    True,
)
body = "Status: draft\nDepends-On: no-dep -- stands alone for this test\n\n## 1\n\n```\nDepends-On: PLAN-a.md\n```\n"
check(
    "header: a body quote after a heading is not a second line",
    D.parse_header(body).field_errors(D.FIELD),
    [],
)
check(
    "header: stub shape",
    D.is_stub_header(D.parse_header("Status: moved\nMoved-To: agent/plans/_done/PLAN-a.md\n")),
    True,
)
check(
    "header: moved without Moved-To is not a stub",
    D.is_stub_header(D.parse_header("Status: moved\n")),
    False,
)

# Extensibility: a spec table passed in is scanned with its own window (the door PLAN-plan-priority-concurrency.md T1 uses).
spec = D.FieldSpec("Priority", 12, lambda v: (v, [] if v in ("P0", "P1") else ["bad"]))
specs = dict(D.FIELD_SPECS, Priority=spec)
h = D.parse_header(late.replace("Depends-On: PLAN-a.md", "Priority: P1"), specs)
check(
    "header: an added spec with a wider window parses at line 11",
    fget(h, "Priority"),
    (11, "P1"),
)
check(
    "header: the added spec's errors surface",
    D.parse_header("Status: x\nPriority: P9\n", specs).field_errors("Priority"),
    ["bad"],
)

# --------------------------------------------------------------------------- resolve and complete.

INDEX = (
    "## Expired plans\n\n| Plan | Title | First seen | Expired | Full-Text-Blob |\n|---|---|---|---|---|\n"
    "| `agent/plans/_done/PLAN-gone-done.md` | t | 2026-01-01 | 2026-03-01 | `%s` |\n"
    "| `agent/plans/PLAN-gone-backlog.md` | t | 2026-01-01 | 2026-03-01 | `%s` |\n"
    % ("a" * 40, "b" * 40)
)
TEXTS = {
    "agent/plans/PLAN-x.md": plan(dep="PLAN-y.md"),
    "agent/plans/PLAN-y.md": plan(dep="PLAN-z.md"),
    "agent/plans/PLAN-z.md": plan(status="draft", dep="no-dep -- nothing upstream of this one"),
    "agent/plans/PLAN-rec.md": plan(status="compacted"),
    "agent/plans/PLAN-parked.md": plan(status="parked", dep="no-dep -- parked record for the test"),
    "agent/plans/_done/PLAN-fin.md": plan(status="done"),
    "agent/plans/_done/PLAN-draftdone.md": plan(status="draft"),
    "agent/plans/PLAN-fin.md": "# stub\n\nStatus: moved\nMoved-To: agent/plans/_done/PLAN-fin.md\n",
    "agent/plans/PLAN-moved.md": "# stub\n\nStatus: moved\nMoved-To: agent/plans/_done/PLAN-renamed.md\n",
    "agent/plans/_done/PLAN-renamed.md": plan(status="landed"),
    "agent/plans/_removed/PLAN-rm.md": plan(status="removed"),
    "agent/plans/PLAN-dup.md": plan(),
    "agent/plans/_done/PLAN-dup.md": plan(status="done"),
    "agent/plans/PLAN-nostatus.A0.md": "# appendix\n\nsome text\n",
}
G = D.Graph.from_texts(TEXTS, INDEX)
check("resolve: active is live", G.resolve("PLAN-y.md").state, D.LIVE)
check("resolve: _done is complete", G.resolve("PLAN-fin.md").state, D.COMPLETE)
check(
    "resolve: a stub beside a real file resolves to the real file",
    G.resolve("PLAN-fin.md").rel,
    "agent/plans/_done/PLAN-fin.md",
)
check(
    "resolve: a stub is followed once",
    (G.resolve("PLAN-moved.md").state, G.resolve("PLAN-moved.md").rel),
    (D.COMPLETE, "agent/plans/_done/PLAN-renamed.md"),
)
check("resolve: a _done tombstone is complete", G.resolve("PLAN-gone-done.md").state, D.COMPLETE)
check(
    "resolve: a backlog tombstone is withdrawn",
    G.resolve("PLAN-gone-backlog.md").state,
    D.WITHDRAWN,
)
check("resolve: _removed is withdrawn", G.resolve("PLAN-rm.md").state, D.WITHDRAWN)
check("resolve: missing is dangling", G.resolve("PLAN-nope.md").state, D.DANGLING)
check("resolve: two real files is ambiguous", G.resolve("PLAN-dup.md").state, D.AMBIGUOUS)
check("resolve: a task edge resolves at plan level", G.resolve("PLAN-y.md#T3").state, D.LIVE)
not_complete = [
    w
    for w in sorted(D.finished_states())
    if not D.Graph.from_texts({"agent/plans/PLAN-w.md": plan(status=w)}).is_complete("PLAN-w.md")
]
check("complete: no FINISHED_STATES word reads as incomplete", not_complete, [])
check(
    "complete: every FINISHED_STATES word (%d) is complete" % len(D.finished_states()),
    all(
        D.Graph.from_texts({"agent/plans/PLAN-w.md": plan(status=w)}).is_complete("PLAN-w.md")
        for w in D.finished_states()
    ),
    True,
)
check("complete: compacted in agent/plans is complete", G.is_complete("PLAN-rec.md"), True)
check(
    "complete: draft in _done is NOT complete (Status wins)",
    G.is_complete("PLAN-draftdone.md"),
    False,
)
check("complete: parked is not complete", G.is_complete("PLAN-parked.md"), False)
check("complete: a live plan is not complete", G.is_complete("PLAN-y.md"), False)

# --------------------------------------------------------------------------- required set.

check("required: a live plan", G.is_required("agent/plans/PLAN-x.md"), True)
check("required: parked is required", G.is_required("agent/plans/PLAN-parked.md"), True)
check(
    "required: a plan with no Status is required",
    G.is_required("agent/plans/PLAN-nostatus.A0.md"),
    True,
)
check("required: a compacted record is exempt", G.is_required("agent/plans/PLAN-rec.md"), False)
check("required: a stub is exempt", G.is_required("agent/plans/PLAN-fin.md"), False)
check("required: _done is exempt", G.is_required("agent/plans/_done/PLAN-draftdone.md"), False)

# --------------------------------------------------------------------------- check(): the shared D1-D7 verdict.


def codes(g, rel):
    return sorted({c for c, _ in g.check(rel)})


check("check: a clean plan", codes(G, "agent/plans/PLAN-x.md"), [])
check("check: D1 missing", codes(G, "agent/plans/PLAN-nostatus.A0.md"), ["D1"])
g2 = D.Graph.from_texts(dict(TEXTS, **{"agent/plans/PLAN-x.md": plan(dep="PLAN-nope.md")}), INDEX)
check("check: D3 dangling", codes(g2, "agent/plans/PLAN-x.md"), ["D3"])
g2 = D.Graph.from_texts(
    dict(TEXTS, **{"agent/plans/PLAN-x.md": plan(dep="PLAN-rm.md, PLAN-gone-backlog.md")}), INDEX
)
check("check: D4 withdrawn", codes(g2, "agent/plans/PLAN-x.md"), ["D4"])
g2 = D.Graph.from_texts(dict(TEXTS, **{"agent/plans/PLAN-x.md": plan(dep="PLAN-x.md")}), INDEX)
check("check: D5 self", codes(g2, "agent/plans/PLAN-x.md"), ["D5"])
g2 = D.Graph.from_texts(dict(TEXTS, **{"agent/plans/PLAN-x.md": plan(dep="PLAN-dup.md")}), INDEX)
check("check: D7 ambiguous", codes(g2, "agent/plans/PLAN-x.md"), ["D7"])
g2 = D.Graph.from_texts(
    dict(TEXTS, **{"agent/plans/PLAN-x.md": plan(dep="agent/plans/PLAN-y.md")}), INDEX
)
check("check: D2 malformed", codes(g2, "agent/plans/PLAN-x.md"), ["D2"])
check(
    "check: a tombstoned _done target is fine",
    codes(
        D.Graph.from_texts(
            dict(TEXTS, **{"agent/plans/PLAN-x.md": plan(dep="PLAN-gone-done.md")}), INDEX
        ),
        "agent/plans/PLAN-x.md",
    ),
    [],
)

# --------------------------------------------------------------------------- cycles.

cyc2 = D.Graph.from_texts(
    {"agent/plans/PLAN-a.md": plan(dep="PLAN-b.md"), "agent/plans/PLAN-b.md": plan(dep="PLAN-a.md")}
)
check("cycles: a 2-cycle with its path", cyc2.cycles(), [["PLAN-a.md", "PLAN-b.md", "PLAN-a.md"]])
check(
    "cycles: D6 on both members",
    (codes(cyc2, "agent/plans/PLAN-a.md"), codes(cyc2, "agent/plans/PLAN-b.md")),
    (["D6"], ["D6"]),
)
cyc3 = D.Graph.from_texts(
    {
        "agent/plans/PLAN-a.md": plan(dep="PLAN-b.md"),
        "agent/plans/PLAN-b.md": plan(dep="PLAN-c.md"),
        "agent/plans/PLAN-c.md": plan(dep="PLAN-a.md"),
    }
)
check(
    "cycles: a 3-cycle with its path",
    cyc3.cycles(),
    [["PLAN-a.md", "PLAN-b.md", "PLAN-c.md", "PLAN-a.md"]],
)
diamond = D.Graph.from_texts({
    "agent/plans/PLAN-x.md": plan(dep="PLAN-a.md, PLAN-b.md"),
    "agent/plans/PLAN-a.md": plan(dep="PLAN-z.md"),
    "agent/plans/PLAN-b.md": plan(dep="PLAN-z.md"),
    "agent/plans/PLAN-z.md": plan(dep="no-dep -- the bottom of the diamond"),
})  # fmt: skip
check("cycles: a diamond is not a cycle", diamond.cycles(), [])

# --------------------------------------------------------------------------- roots and chain.

check("roots: X->Y->Z, both incomplete, gives Z", G.roots("agent/plans/PLAN-x.md"), ["PLAN-z.md"])
check(
    "chain: X to Z",
    G.chain("agent/plans/PLAN-x.md", "PLAN-z.md"),
    ["PLAN-x.md", "PLAN-y.md", "PLAN-z.md"],
)
gz = D.Graph.from_texts(dict(TEXTS, **{"agent/plans/PLAN-z.md": plan(status="done")}), INDEX)
check("roots: Z complete gives Y", gz.roots("agent/plans/PLAN-x.md"), ["PLAN-y.md"])
gy = D.Graph.from_texts(
    dict(TEXTS, **{"agent/plans/PLAN-y.md": plan(status="done", dep="PLAN-z.md")}), INDEX
)
check(
    "roots: nothing incomplete on the direct edge gives none", gy.roots("agent/plans/PLAN-x.md"), []
)
check(
    "roots: a diamond names its bottom once, and not the arms",
    diamond.roots("agent/plans/PLAN-x.md"),
    ["PLAN-z.md"],
)
check(
    "roots: a dangling dependency is its own root (fail closed)",
    D.Graph.from_texts({"agent/plans/PLAN-x.md": plan(dep="PLAN-nope.md")}).roots(
        "agent/plans/PLAN-x.md"
    ),
    ["PLAN-nope.md"],
)
check("roots: a no-dep plan has none", G.roots("agent/plans/PLAN-z.md"), [])

# --------------------------------------------------------------------------- set_header.

src = "# PLAN: x\n\nStatus: draft\nOwner: cafe0000\n\nbody\n"
out = D.set_header(src, "no-dep -- stands alone for this test")
check(
    "set_header: inserts right after Status",
    out.splitlines()[3],
    "Depends-On: no-dep -- stands alone for this test",
)
check("set_header: one added line", len(out.splitlines()) - len(src.splitlines()), 1)
out2 = D.set_header(out, "PLAN-a.md")
check(
    "set_header: replaces an existing line in place",
    (out2.splitlines()[3], len(out2.splitlines())),
    ("Depends-On: PLAN-a.md", len(out.splitlines())),
)
check("set_header: the result parses", str(hdep(D.parse_header(out2)).edges[0]), "PLAN-a.md")
dup = src.replace("Owner:", "Depends-On: PLAN-a.md\nDepends-On: PLAN-b.md\nOwner:")
check(
    "set_header: a duplicate line is removed as part of the fix",
    D.parse_header(D.set_header(dup, "PLAN-c.md")).field_errors(D.FIELD),
    [],
)
try:
    D.set_header("no status and no title\n", "PLAN-a.md")
    check("set_header: refuses with neither Status nor a # title", "no raise", "ValueError")
except ValueError:
    check("set_header: refuses with neither Status nor a # title", "ValueError", "ValueError")
companion = "<!-- provenance -->\n\n# A0 appendix\n\nbody\n"
check(
    "set_header: a Status-less companion anchors on its # title",
    D.set_header(companion, "no-dep -- appendix").splitlines()[3],
    "Depends-On: no-dep -- appendix",
)

# --------------------------------------------------------------------------- Graph.load: disk, override, INDEX.

root = pathlib.Path(runtmp.run_dir("plandeps-suite-"))
for rel, text in TEXTS.items():
    p = root / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")
(root / "agent" / "INDEX.md").write_text(INDEX, encoding="utf-8")
GL = D.Graph.load(root)
check("load: every plan on disk", sorted(GL.plans), sorted(TEXTS))
check("load: tombstones from INDEX.md", GL.resolve("PLAN-gone-done.md").state, D.COMPLETE)
GO = D.Graph.load(root, override={"agent/plans/PLAN-z.md": plan(dep="PLAN-x.md")})
check(
    "load: an override replaces the on-disk text (cycle appears)",
    codes(GO, "agent/plans/PLAN-z.md"),
    ["D6"],
)
check("load: the on-disk graph without it has no cycle", GL.cycles(), [])
check("load: a missing tree loads empty rather than raising", D.Graph.load(root / "nope").plans, {})

# --------------------------------------------------------------------------- X grammar (PLAN-plan-priority-concurrency.md section 1).


def px(value):
    return D.parse_priority(value)


check("x: P0-P3 parse", [some(px("P%d" % n)[0]).level for n in range(4)], [0, 1, 2, 3])
check("x: the operator marker", px("P1 (operator)")[0], D.Priority(1, True, ""))
check(
    "x: marker and reason",
    px("P1 (operator) -- ruled 2026-09-25")[0],
    D.Priority(1, True, "ruled 2026-09-25"),
)
check("x: an AI reason", px("P2 -- proposed by AI")[0], D.Priority(2, False, "proposed by AI"))
check("x: an em-dash reason", some(px("P2 \u2014 proposed by AI")[0]).reason, "proposed by AI")
check("x: P4 is refused", bool(px("P4")[1]), True)
check("x: a period separator is refused", bool(px("P0. an operator ruling")[1]), True)
check("x: another marker is refused", bool(px("P1 (lead)")[1]), True)
check("x: a lowercase level is refused", bool(px("p1")[1]), True)
check("x: str round-trips", str(px("P1 (operator) -- why")[0]), "P1 (operator) -- why")
check("x: parallel", D.parse_concurrency("parallel")[0], D.Concurrency("parallel", ""))
check(
    "x: parallel with a reason",
    some(D.parse_concurrency("parallel -- four writers")[0]).reason,
    "four writers",
)
check("x: exclusive needs a reason", bool(D.parse_concurrency("exclusive")[1]), True)
check(
    "x: exclusive with a short reason is refused",
    bool(D.parse_concurrency("exclusive -- too short")[1]),
    True,
)
check(
    "x: exclusive with a placeholder is refused",
    bool(D.parse_concurrency("exclusive -- none")[1]),
    True,
)
check(
    "x: exclusive with a reason",
    some(D.parse_concurrency("exclusive -- regenerates every golden")[0]).exclusive,
    True,
)
check("x: an unknown mode is refused", bool(D.parse_concurrency("serial")[1]), True)
check("x: owns list", some(D.parse_owns("a/**, b/*.py")[0]).globs, ("a/**", "b/*.py"))
check(
    "x: owns keeps braces whole", some(D.parse_owns("a/{b,c}.py, d")[0]).globs, ("a/{b,c}.py", "d")
)
check(
    "x: owns strips a note",
    (
        some(D.parse_owns("x.ts (one mount line, only), y")[0]).globs,
        some(D.parse_owns("x.ts (one mount line, only)")[0]).notes,
    ),
    (("x.ts", "y"), (("x.ts", "one mount line, only"),)),
)
check(
    "x: owns none with a reason",
    some(D.parse_owns("none -- an operator-action plan")[0]).none,
    "an operator-action plan",
)
check("x: owns none without a reason is refused", bool(D.parse_owns("none")[1]), True)
check("x: owns empty item is refused", bool(D.parse_owns("a,,b")[1]), True)
check("x: owns two globs without a comma is refused", bool(D.parse_owns("a/** b/**")[1]), True)
check("x: owns duplicate is refused", bool(D.parse_owns("a, a")[1]), True)
check(
    "x: owns none mixed into a list is refused",
    bool(D.parse_owns("a, none -- whatever it is")[1]),
    True,
)

xh = D.parse_header(
    "# P\n\nStatus: draft\nOwner: x\nDepends-On: no-dep -- the fixture stands alone\n"
    "Priority: P1 (operator)\nConcurrency: parallel\nOwns: a/**\n\n## Tasks\n"
)
check(
    "x: header carries the triple",
    (some(xh.priority).level, some(xh.concurrency).mode, some(xh.owns).globs),
    (1, "parallel", ("a/**",)),
)
check("x: the triple sits at 6-8", [some(xh.get(n)).lineno for n in D.X_FIELDS], [6, 7, 8])
at12 = "Status: draft\n" + "".join("N%d: x\n" % i for i in range(10)) + "Priority: P1\n"
check("x: line 12 is inside the X window", fget(D.parse_header(at12), D.PRIORITY)[0], 12)
at13 = "Status: draft\n" + "".join("N%d: x\n" % i for i in range(11)) + "Priority: P1\n"
check(
    "x: line 13 is outside it",
    (D.parse_header(at13).priority, len(D.parse_header(at13).field_errors(D.PRIORITY))),
    (None, 1),
)

# --------------------------------------------------------------------------- Revalidated (PLAN-plan-preflight.md PF1): `YYYY-MM-DD @ <12-40 hex> [-- note]`, optional, X window.

RV_SHA = "0123456789abcdef0123"
RV_HEAD = "# P\n\nStatus: draft\nOwner: x\nOwns: a/**\n"


def rv(line):
    return D.parse_header(RV_HEAD + line + "\n## Tasks\n")


rv_ok = rv("Revalidated: 2026-10-23 @ %s -- merge base of 1023-1\n" % RV_SHA)
check(
    "revalidated: valid parses date, sha and note",
    (
        fget(rv_ok, D.REVALIDATED),
        rv_ok.field_errors(D.REVALIDATED),
    ),
    ((6, D.Revalidated("2026-10-23", RV_SHA, "merge base of 1023-1")), []),
)
check(
    "revalidated: valid without a note",
    rv("Revalidated: 2026-10-23 @ %s\n" % RV_SHA[:12]).revalidated,
    D.Revalidated("2026-10-23", RV_SHA[:12], ""),
)
rv_bad_date = rv("Revalidated: 2026-13-40 @ %s\n" % RV_SHA)
check(
    "revalidated: bad date is refused",
    (rv_bad_date.revalidated, bool(rv_bad_date.field_errors(D.REVALIDATED))),
    (None, True),
)
rv_short = rv("Revalidated: 2026-10-23 @ %s\n" % RV_SHA[:11])
check(
    "revalidated: short sha is refused",
    (rv_short.revalidated, bool(rv_short.field_errors(D.REVALIDATED))),
    (None, True),
)
rv_dup = rv("Revalidated: 2026-10-23 @ %s\nRevalidated: 2026-10-24 @ %s\n" % (RV_SHA, RV_SHA[:12]))
check(
    "revalidated: duplicate line is a structural error, the first is kept",
    (
        (fget(rv_dup, D.REVALIDATED) or (None,))[0],
        ["second" in m for m in rv_dup.field_errors(D.REVALIDATED)],
    ),
    (6, [True]),
)
rv13 = D.parse_header(
    "Status: draft\n"
    + "".join("N%d: x\n" % i for i in range(11))
    + "Revalidated: 2026-10-23 @ %s\n" % RV_SHA
)
check(
    "revalidated: line 13 is outside the window",
    (rv13.revalidated, ["outside" in m for m in rv13.field_errors(D.REVALIDATED)]),
    (None, [True]),
)
rv_absent = rv("")
check(
    "revalidated: absent field yields no finding",
    (rv_absent.revalidated, rv_absent.field_errors(D.REVALIDATED), D.REVALIDATED in D.FIELD_SPECS),
    (None, [], True),
)

# --------------------------------------------------------------------------- set_x: append after the header block, replace in place.

base = "# PLAN: x\nStatus: draft\nDepends-On: no-dep -- stands alone for this test\nOwner: cafe\nScope: wrapped\ncontinued here\n\n## Tasks\n"
out = D.set_x(base, {"Priority": "P2", "Concurrency": "parallel", "Owns": "a/**"})
check(
    "set_x: three lines after the block, continuation kept whole",
    out.splitlines()[5:9],
    ["continued here", "Priority: P2", "Concurrency: parallel", "Owns: a/**"],
)
check("set_x: every old line keeps its number", out.splitlines()[:6], base.splitlines()[:6])
check("set_x: exactly three added", len(out.splitlines()) - len(base.splitlines()), 3)
out2 = D.set_x(out, {"Priority": "P1 -- moved up"})
check(
    "set_x: replaces in place",
    (out2.splitlines()[6], len(out2.splitlines())),
    ("Priority: P1 -- moved up", len(out.splitlines())),
)
dupx = out.replace("Owns: a/**\n", "Owns: a/**\n**Priority:** P3\n")
check(
    "set_x: an emphasised duplicate is removed",
    D.parse_header(D.set_x(dupx, {"Priority": "P0"})).field_errors(D.PRIORITY),
    [],
)
record = (
    "# rec\nStatus: parked\nDepends-On: no-dep -- cites no other plan\nFirst-Seen: x\nOwner: y\nFull-Text: abc1234 p\nFull-Text-Blob: %s\nRecord-Sig: 823c73dd\n\n## Why\n"
    % ("0" * 40)
)
rout = D.set_x(
    record, {"Priority": "P3", "Concurrency": "parallel", "Owns": "none -- a parked record here"}
)
check("set_x: a record's spine stays at lines 1-8", rout.splitlines()[:8], record.splitlines()[:8])
check(
    "set_x: its fields land at 9-11",
    [some(D.parse_header(rout).get(n)).lineno for n in D.X_FIELDS],
    [9, 10, 11],
)
long_head = "Status: d\n" + "".join("N%d: x\n" % i for i in range(10)) + "\nbody\n"
try:
    D.set_x(long_head, {"Priority": "P1", "Concurrency": "parallel"})
    check("set_x: refuses to write past the window", "no raise", "ValueError")
except ValueError:
    check("set_x: refuses to write past the window", "ValueError", "ValueError")
try:
    D.set_x(base, {"Depends-On": "x"})
    check("set_x: refuses a non-X field", "no raise", "ValueError")
except ValueError:
    check("set_x: refuses a non-X field", "ValueError", "ValueError")
check("linked_plan: the item convention", D.linked_plan("do PLAN-a.md [41f56150] box"), "PLAN-a.md")
check("linked_plan: a bare mention links nothing", D.linked_plan("see PLAN-a.md for why"), None)

# --------------------------------------------------------------------------- owns_overlap: the unit table (section 8), a witness for every yes.

TABLE = [
    ("a/*.py", "a/b.py", True),
    ("a/**", "a/b/c.ts", True),
    ("a/*.py", "a/b/c.py", False),
    ("**/*.md", "docs/x.ts", False),
    ("{x,y}/z", "y/*", True),
    ("wl_[a-c]*.py", "wl_roster.py", False),
    ("wl_[p-s]*.py", "wl_roster.py", True),
    ("dir/", "dir/f", True),
    ("a/?.py", "a/bc.py", False),
    ("a/?.py", "a/[bc].py", True),
    ("a/[!b].py", "a/b.py", False),
    ("**", "anything/at/all", True),
    ("a/**/z.py", "a/b/c/z.py", True),
    ("a/**/z.py", "a/b/c/y.py", False),
    ("*.md", "x/y.md", False),
]
for ga, gb, want in TABLE:
    hits = X.owns_overlap([ga], [gb])
    check("overlap: %s vs %s" % (ga, gb), bool(hits), want)
    if hits:
        w = hits[0][2]
        check(
            "overlap: %s vs %s witness %r matches both" % (ga, gb, w),
            bool(X.glob_regex(hits[0][0]).match(w) and X.glob_regex(hits[0][1]).match(w)),
            True,
        )
check("overlap: symmetric", bool(X.owns_overlap(["a/b.py"], ["a/*.py"])), True)
check(
    "overlap: verb-written state is ignored",
    X.owns_overlap(["agent/worklist/**"], ["agent/**"]),
    [],
)
check(
    "overlap: a STATE.md cursor is ignored",
    X.owns_overlap(["agent/*/STATE.md"], ["agent/*/STATE.md"]),
    [],
)
check("normalize: a trailing slash", X.normalize_owns(["dir/"])[0], ["dir/**"])
check("normalize: ./ and // dropped", X.normalize_owns(["./a//b"])[0], ["a/b"])
with tempfile.TemporaryDirectory() as _d:
    (pathlib.Path(_d) / "sub/inner").mkdir(parents=True)
    (pathlib.Path(_d) / "plain").mkdir()
    (pathlib.Path(_d) / ".gitmodules").write_text('[submodule "sub"]\n\tpath = sub\n\turl = x\n')
    check(
        "normalize: a submodule root stays its gitlink, a plain directory widens",
        X.normalize_owns(["sub", "plain", "sub/inner"], _d)[0],
        ["sub", "plain/**", "sub/inner/**"],
    )
    # Review 9450761b.1: the overlap a bare submodule root yields. It claims the gitlink, so a writer editing files inside the submodule is not refused beside it; `sub/` (or `sub/**`) is how a plan claims the whole submodule, and then it is.
    _gitlink = X.normalize_owns(["sub"], _d)[0]
    _whole = X.normalize_owns(["sub/"], _d)[0]
    check(
        "overlap: a bare submodule root misses files inside it",
        X.owns_overlap(_gitlink, ["sub/x.go"]),
        [],
    )
    check(
        "overlap: the bare root meets its own gitlink",
        bool(X.owns_overlap(_gitlink, ["sub"])),
        True,
    )
    check(
        "overlap: CONTROL, sub/ claims the whole submodule",
        bool(X.owns_overlap(_whole, ["sub/x.go"])),
        True,
    )
    # Review 9450761b.2: `.gitmodules` is read once per call, not once per glob.
    _reads: list[object] = []
    _orig = X._submodule_roots

    def _counting_roots(root):
        _reads.append(root)
        return _orig(root)

    X._submodule_roots = _counting_roots
    try:
        X.normalize_owns(["sub", "plain", "a", "b", "c"], _d)
    finally:
        X._submodule_roots = _orig
    check("normalize: .gitmodules is read once per call", len(_reads), 1)
for bad in ("/etc/x", "a/../b", "!a", "a\\b", "{a,b}/{c,d}/{e,f}/{g,h}/{i,j}/{k,l}", "a/{b"):
    check("normalize: refuses %r" % bad, bool(X.normalize_owns([bad])[1]), True)
check(
    "normalize: 32 expansions pass", len(X.normalize_owns(["{a,b}/{c,d}/{e,f}/{g,h}/{i,j}"])[0]), 32
)
check("universal: **", X.is_universal("**"), True)
check("universal: a/** is not", X.is_universal("a/**"), False)
check(
    "materialise",
    X.materialise(["a/**", "b/*.py"], ["a/x/y", "b/q.py", "b/c/q.py"]),
    ["a/x/y", "b/q.py"],
)

# --------------------------------------------------------------------------- item_plan / spawn_plans / declared_owns (section 3).

ITEM = {
    "id": "abcd1234",
    "text": "(cafe) do it PLAN-e.md [41f56150]",
    "basetext": "do it PLAN-e.md [41f56150]",
}
TRI = {
    "id": "beef5678",
    "text": "a finding",
    "triage": {"v": "plan-subagent", "plan": "agent/plans/PLAN-t.md"},
}
BY_ID: dict[str, dict] = {
    "abcd1234": ITEM,
    "beef5678": TRI,
    "00001111": {"id": "00001111", "text": "unlinked"},
}
check("item_plan: the link", X.item_plan(ITEM), "PLAN-e.md")
check("item_plan: the triage plan", X.item_plan(TRI), "PLAN-t.md")
check(
    "item_plan: a non-plan triage is none",
    X.item_plan({"text": "x", "triage": {"v": "inline", "plan": "agent/plans/PLAN-t.md"}}),
    None,
)
check("item_plan: unlinked", X.item_plan(BY_ID["00001111"]), None)
check(
    "spawn_plans: an explicit Plan: line wins",
    X.spawn_plans("Plan: PLAN-a.md, PLAN-b.md\n#abcd1234", BY_ID),
    {"PLAN-a.md", "PLAN-b.md"},
)
# Review 499fb754.1: the documented rule, pinned. A `Plan: none` line serves none, whatever else the brief names.
check(
    "spawn_plans: a Plan: none line wins over an explicit plan line",
    X.spawn_plans("Plan: PLAN-e.md\nPlan: none -- a reader", BY_ID),
    set(),
)
check(
    "spawn_plans: #refs resolve through items",
    X.spawn_plans("work #abcd1234 and #beef5678", BY_ID),
    {"PLAN-e.md", "PLAN-t.md"},
)
check("spawn_plans: an unlinked ref serves nothing", X.spawn_plans("work #00001111", BY_ID), set())
check("spawn_plans: a bare link token", X.spawn_plans("PLAN-z.md [0badcafe]"), {"PLAN-z.md"})
check("spawn_plans: a bare mention is nothing", X.spawn_plans("read PLAN-z.md first"), set())
check("declared_owns: a prompt line", X.declared_owns("do x\nOwns: a/**, b.py\n"), ("a/**", "b.py"))
check("declared_owns: none declared", X.declared_owns("do x"), None)
check(
    "spawn_plans: Plan none ignores a plan-linked item ref",
    X.spawn_plans("Plan: none -- tracked finding #abcd1234", BY_ID),
    set(),
)
check(
    "spawn_plans: Plan none ignores a plan-link token",
    X.spawn_plans("Plan: none -- a finding\nsee PLAN-z.md [0badcafe]", BY_ID),
    set(),
)
check(
    "owns_line_problem: a prose line is named",
    X.owns_line_problem("Owns: whatever files") is not None,
    True,
)
check("owns_line_problem: a glob list reads", X.owns_line_problem("Owns: a/**, b.py"), None)
check("owns_line_problem: no line is no problem", X.owns_line_problem("no line"), None)

# --------------------------------------------------------------------------- spawn_verdict (section 5a), pure.


def px_(base, excl=False, owns=("src/%s/**",), none=False):
    return X.PlanX(
        base,
        exclusive=excl,
        reason="regenerates every golden" if excl else "",
        owns=None if owns is None else tuple(o % base[5:-3] if "%s" in o else o for o in owns),
        owns_none=none,
    )


XI = {
    "PLAN-e.md": px_("PLAN-e.md", excl=True),
    "PLAN-f.md": px_("PLAN-f.md"),
    "PLAN-g.md": px_("PLAN-g.md", owns=("src/f/b.py",)),
    "PLAN-h.md": px_("PLAN-h.md", owns=None),
    "PLAN-n.md": px_("PLAN-n.md", owns=(), none=True),
    "PLAN-o.md": px_("PLAN-o.md", owns=("src/e/x.py",)),
}
xi = XI.__getitem__


def sv(serving, live, declared=None):
    return X.spawn_verdict(serving, live, xi, declared)


LIVE_E = {"PLAN-e.md": ["writer a1b2c3d4 (general-purpose)"]}
LIVE_F = {"PLAN-f.md": ["lease #abcd1234 worker:w1"]}
check(
    "verdict: a planless spawn with disjoint Owns starts beside a live exclusive",
    sv(set(), LIVE_E, declared=("c/x.py",)).allow,
    True,
)
check(
    "verdict m1: a live exclusive refuses a plan whose Owns overlap its own",
    sv({"PLAN-o.md"}, LIVE_E).kind,
    "mutex",
)
check(
    "verdict m1: the refusal names the holder",
    "a1b2c3d4" in sv({"PLAN-o.md"}, LIVE_E).lines[0],
    True,
)
check(
    "verdict m1b: a live exclusive admits a plan whose Owns are disjoint (operator ruling 2026-10-28)",
    sv({"PLAN-f.md"}, LIVE_E).allow,
    True,
)
check("verdict m1c: nothing live allows", sv({"PLAN-f.md"}, {}).allow, True)
check(
    "verdict m1d: a second writer for the exclusive plan itself",
    sv({"PLAN-e.md"}, LIVE_E).allow,
    True,
)
check(
    "verdict m2: exclusive cannot start while another is live",
    sv({"PLAN-e.md"}, LIVE_F).kind,
    "mutex-own",
)
check("verdict v1: overlapping Owns refuse", sv({"PLAN-g.md"}, LIVE_F).kind, "overlap")
check(
    "verdict v1: the witness is printed", "src/f/b.py" in sv({"PLAN-g.md"}, LIVE_F).lines[1], True
)
check("verdict v1c: disjoint Owns allow", sv({"PLAN-g.md"}, {"PLAN-n.md": ["x"]}).allow, True)
check(
    "verdict n1: a plan with no Owns fails closed once required",
    sv({"PLAN-h.md"}, {}).kind,
    "no-owns",
)
check(
    "verdict n1: a live plan with no Owns is ** once required",
    sv({"PLAN-g.md"}, {"PLAN-h.md": ["x"]}).kind,
    "overlap",
)
check("verdict n1: Owns none refuses a writer", sv({"PLAN-n.md"}, {}).kind, "owns-none")

# The stop-side backstop (wl_planorder.conflicts): an overlap is a note when EITHER writer has its own tree, a mutex holds regardless.
_po_spec = importlib.util.spec_from_file_location(
    "wl_planorder", pathlib.Path(__file__).with_name("wl_planorder.py")
)
if _po_spec is None or _po_spec.loader is None:
    raise AssertionError("wl_planorder.py is not importable beside this suite")
PO = importlib.util.module_from_spec(_po_spec)
_po_spec.loader.exec_module(PO)
_LIVE_FG = {
    "PLAN-f.md": ["writer aaaa1111 (general-purpose)"],
    "PLAN-g.md": ["writer bbbb2222 (general-purpose)"],
}
_SERV_FG = {"aaaa1111": {"PLAN-f.md"}, "bbbb2222": {"PLAN-g.md"}}
check(
    "backstop c1: two writers sharing a tree with overlapping Owns are both named",
    sorted(a for a, _ in PO.conflicts(_SERV_FG, _LIVE_FG, xi)),
    ["aaaa1111", "bbbb2222"],
)
check(
    "backstop c2: a main-checkout writer overlapping an isolated one is not named",
    PO.conflicts(_SERV_FG, _LIVE_FG, xi, isolated={"bbbb2222"}),
    [],
)
check(
    "backstop c3: a live exclusive still holds a writer even when it is isolated",
    [
        (a, v.kind)
        for a, v in PO.conflicts(
            {"aaaa1111": {"PLAN-o.md"}, "cccc3333": {"PLAN-e.md"}},
            {
                "PLAN-o.md": ["writer aaaa1111 (general-purpose)"],
                "PLAN-e.md": ["writer cccc3333 (general-purpose)"],
            },
            xi,
            isolated={"cccc3333"},
        )
        if a == "aaaa1111"
    ],
    [("aaaa1111", "mutex")],
)
check(
    "backstop c4: a shared-tree overlap beside an isolated exclusive still reports the mutex",
    [
        (a, v.kind)
        for a, v in PO.conflicts(
            {"aaaa1111": {"PLAN-o.md"}, "bbbb2222": {"PLAN-o.md"}, "cccc3333": {"PLAN-e.md"}},
            {
                "PLAN-o.md": [
                    "writer aaaa1111 (general-purpose)",
                    "writer bbbb2222 (general-purpose)",
                ],
                "PLAN-e.md": ["writer cccc3333 (general-purpose)"],
            },
            xi,
            isolated={"cccc3333"},
        )
        if a == "aaaa1111"
    ],
    [("aaaa1111", "mutex")],
)
check(
    "verdict D4: planless, nothing declared, no exclusive: allow with a note",
    (sv(set(), LIVE_F).allow, bool(sv(set(), LIVE_F).note)),
    (True, True),
)
check(
    "verdict D4: planless under a live exclusive, nothing declared", sv(set(), LIVE_E).kind, "mutex"
)
check(
    "verdict D4: planless, declared Owns overlapping",
    sv(set(), LIVE_F, declared=("src/f/x.py",)).kind,
    "overlap",
)
check(
    "verdict D4: planless, declared Owns disjoint",
    sv(set(), LIVE_F, declared=("docs/y.md",)).allow,
    True,
)

# #f412fdb8: a spawn serving a plan, and a live plan's writers, are judged on a declared Owns subset that lies inside the plan's Owns.
XI.update({
    "PLAN-t.md": px_("PLAN-t.md", owns=("src/t/**", "src/proxy/**")),
    "PLAN-p.md": px_("PLAN-p.md", owns=("src/proxy/**",)),
})  # fmt: skip
LIVE_P = {"PLAN-p.md": ["writer p1p1p1p1 (general-purpose)"]}
check(
    "narrow s0: the whole plan Owns overlap a live plan, as before",
    sv({"PLAN-t.md"}, LIVE_P).kind,
    "overlap",
)
check(
    "narrow s1: a declared subset inside the plan, disjoint from the live plan, is allowed",
    sv({"PLAN-t.md"}, LIVE_P, declared=("src/t/a.py", "src/t/sub/**")).allow,
    True,
)
check(
    "narrow s1: the allow says it was judged on the declared Owns",
    "declared Owns" in sv({"PLAN-t.md"}, LIVE_P, declared=("src/t/**",)).note,
    True,
)
check(
    "narrow s2: a declared subset that still meets the live plan is refused",
    sv({"PLAN-t.md"}, LIVE_P, declared=("src/proxy/x.py",)).kind,
    "overlap",
)
check(
    "narrow s3: a declared Owns reaching outside the plan's Owns is judged as declared (operator ruling 2026-10-28)",
    sv({"PLAN-t.md"}, LIVE_P, declared=("src/t/**", "docs/elsewhere.md")).allow,
    True,
)
check(
    "narrow s4: a wildcard under a literal dir that the plan does not own as `dir/**` narrows nothing",
    X.narrowed_owns(("src/*/a.py",), ("src/t/**",)),
    None,
)
check(
    "narrow s4: a wildcard-free path is matched against the plan's glob",
    X.narrowed_owns(("src/t/deep/a.py",), ("src/*/deep/*.py",)),
    ("src/t/deep/a.py",),
)
LIVE_T = X.LivePlans({"PLAN-t.md": ["writer t1t1t1t1 (general-purpose)"]})
check(
    "narrow l0: a live plan with no declared holder Owns overlaps on its whole Owns",
    sv({"PLAN-p.md"}, LIVE_T).kind,
    "overlap",
)
LIVE_T.owns["PLAN-t.md"] = ("src/t/**",)
check(
    "narrow l1: a live plan whose writers declared a disjoint subset is allowed beside",
    sv({"PLAN-p.md"}, LIVE_T).allow,
    True,
)
LIVE_T.owns["PLAN-t.md"] = ("src/t/**", "src/proxy/api.py")
check(
    "narrow l2: a live subset that meets the spawn is refused",
    sv({"PLAN-p.md"}, LIVE_T).kind,
    "overlap",
)
check(
    "narrow m: an exclusive plan's mutex is judged on its whole Owns, so a declared path inside them is refused",
    sv(set(), LIVE_E, declared=("src/e/zz.py",)).kind,
    "mutex",
)
# Review dfb34f9d.1: the same mutex for a spawn SERVING a plan, whose declared narrowing is judged against the live exclusive plan's WHOLE Owns, even where that plan's live writers declared a narrower set; and its passing twin, a declared narrowing disjoint from those Owns.
LIVE_EN = X.LivePlans(LIVE_E)
LIVE_EN.owns["PLAN-e.md"] = ("src/e/only.py",)
check(
    "narrow m2: a serving plan's declared path inside a live exclusive plan's whole Owns is refused, though its writers declared less",
    sv({"PLAN-o.md"}, LIVE_EN, declared=("src/e/x.py",)).kind,
    "mutex",
)
XI["PLAN-oe.md"] = px_("PLAN-oe.md", owns=("src/e/**", "src/oe/**"))
check(
    "narrow m2: CONTROL, a serving plan overlapping the exclusive plan on paper but declaring a disjoint narrowing is allowed",
    sv({"PLAN-oe.md"}, LIVE_EN, declared=("src/oe/a.py",)).allow,
    True,
)
check(
    "narrow m2: CONTROL, the same serving plan with no declared narrowing is refused on its whole Owns",
    sv({"PLAN-oe.md"}, LIVE_EN).kind,
    "mutex",
)
# Review dfb34f9d.2: an exclusive plan is a mutex over ITS files, so one declaring `Owns: none` excludes nothing a spawn declares. A writer serving it is refused (`owns-none`, above), so only a lease can make it live.
XI["PLAN-en.md"] = px_("PLAN-en.md", excl=True, owns=(), none=True)
check(
    "narrow m3: a live exclusive plan with Owns none admits a spawn with declared files",
    sv(set(), {"PLAN-en.md": ["lease #e0e0e0e0 worker:w9"]}, declared=("src/q/a.py",)).allow,
    True,
)
check(
    "narrow m3: CONTROL, the same live plan still refuses a spawn whose files are unknown",
    sv(set(), {"PLAN-en.md": ["lease #e0e0e0e0 worker:w9"]}).kind,
    "mutex",
)

# --------------------------------------------------------------------------- the box rule (PLAN-box-lease-binding D5 / BB8).
# `bindings` is a fake of `wl_boxaudit.bindings`: {(plan rel, sig): row}. Every refusal has its admitted twin, and the control is the rule off (no reader).
BOUND = {
    ("agent/plans/PLAN-f.md", "aaaa1111"): {
        "state": "IN-FLIGHT",
        "lease": "d778be9d-7",
        "commits": 2,
        "live": False,
    },
    ("agent/plans/PLAN-f.md", "bbbb2222"): {
        "state": "LANDED-AWAITING-TICK",
        "landed": ["0123456789abcdef0123"],
    },
    ("agent/plans/PLAN-f.md", "cccc3333"): {
        "state": "JUDGED-PARTIAL",
        "remaining": ["the docs clause"],
        "owed": "code",
    },
}


def bread():
    return BOUND


def braise():
    raise RuntimeError("no lease store")


def svb(text, read=bread, serving=("PLAN-f.md",)):
    return X.spawn_verdict(set(serving), {}, xi, None, boxes=X.brief_boxes(text), bindings=read)


check(
    "box: brief_boxes reads the trailer and the item-link forms",
    sorted(
        X.brief_boxes(
            "Plan-Box: PLAN-f.md#aaaa1111 clauses=all; PLAN-g.md [bbbb2222]; PLAN-h.md#zz"
        )
    ),
    [("PLAN-f.md", "aaaa1111"), ("PLAN-g.md", "bbbb2222")],
)
_b_in = svb("box PLAN-f.md#aaaa1111")
check("box b1: a box bound to an unlanded lease refuses the writer", _b_in.kind, "box-bound")
check(
    "box b1: the refusal carries the land command",
    "./run.sh worktree land d778be9d-7 --all --me <me>" in _b_in.lines[0],
    True,
)
check(
    "box b1: CONTROL, the rule off (no reader) admits the same brief",
    X.spawn_verdict(
        {"PLAN-f.md"}, {}, xi, None, boxes=X.brief_boxes("box PLAN-f.md#aaaa1111")
    ).allow,
    True,
)
_b_landed = svb("box PLAN-f.md [bbbb2222]")
check("box b2: a landed unticked box refuses the writer", _b_landed.kind, "box-bound")
check(
    "box b2: the refusal carries the judge command and the landed sha",
    (
        "--plan-tick <me> agent/plans/PLAN-f.md bbbb2222 <evidence> --investigate present <kind>:<token> <kind>:<token> --write"
        in _b_landed.lines[0]
        and "--plan-investigate <me> agent/plans/PLAN-f.md bbbb2222 partial --owed code <kind>:<token> <kind>:<token> -- <note> --write"
        in _b_landed.lines[0],
        "0123456789ab" in _b_landed.lines[0],
    ),
    (True, True),
)
_b_plan = svb("Plan: PLAN-f.md")
check("box b3: a brief naming only the plan is admitted", _b_plan.allow, True)
check(
    "box b3: its note lists the plan's bound boxes and not the judged-partial one",
    (
        "PLAN-f.md#aaaa1111 IN-FLIGHT" in _b_plan.note,
        "PLAN-f.md#bbbb2222 LANDED-AWAITING-TICK" in _b_plan.note,
        "cccc3333" in _b_plan.note,
    ),
    (True, True, False),
)
check(
    "box b3: CONTROL, a plan with no bound box carries no note",
    svb("Plan: PLAN-g.md", serving=("PLAN-g.md",)).note,
    "",
)
check("box b4: a JUDGED-PARTIAL box is admitted", svb("box PLAN-f.md#cccc3333").allow, True)
check("box b4: an unbound box is admitted", svb("box PLAN-f.md#dddd4444").allow, True)
_b_raise = svb("box PLAN-f.md#aaaa1111", read=braise)
check(
    "box b5: a reader that raises admits, and the note says why",
    (_b_raise.allow, "could not be read (RuntimeError: no lease store)" in _b_raise.note),
    (True, True),
)
check(
    "box b6: a planless brief naming a bound box is refused too",
    svb("box PLAN-f.md#aaaa1111", serving=()).kind,
    "box-bound",
)
check(
    "box b7: the box rule refuses before the file rules, also for an isolated spawn",
    X.spawn_verdict(
        {"PLAN-f.md"},
        LIVE_F,
        xi,
        None,
        isolated=True,
        boxes=X.brief_boxes("PLAN-f.md#bbbb2222"),
        bindings=bread,
    ).kind,
    "box-bound",
)
check(
    "box b8: a plan-only brief with a note still meets the file rules",
    X.spawn_verdict(
        {"PLAN-f.md"}, {"PLAN-g.md": ["writer g1g1g1g1"]}, xi, None, boxes=set(), bindings=bread
    ).kind,
    "overlap",
)


def _read_twice():
    import sys
    import types

    calls = []

    def fake_bindings(root):
        calls.append(root)
        raise OSError("lease store unreadable")

    fake: typing.Any = types.ModuleType("wl_boxaudit")
    fake.bindings = fake_bindings
    saved = sys.modules.get("wl_boxaudit")
    sys.modules["wl_boxaudit"] = fake
    raised = 0
    try:
        read = X.box_reader("/fixture/root")
        for _ in range(2):
            try:
                read()
            except OSError:
                raised += 1
    finally:
        if saved is None:
            sys.modules.pop("wl_boxaudit", None)
        else:
            sys.modules["wl_boxaudit"] = saved
    return raised, len(calls)


check(
    "box b9: the guard's reader calls bindings once and keeps its exception for the second read",
    _read_twice(),
    (2, 1),
)

# --------------------------------------------------------------------------- rank and order_key (section 2).


def rp(pri, dep="no-dep -- the fixture stands alone", status="in-progress"):
    return plan(status=status, dep=dep, extra="Priority: %s\n" % pri)


RG = D.Graph.from_texts({
    "agent/plans/PLAN-x.md": rp("P0 (operator)", dep="PLAN-y.md"),
    "agent/plans/PLAN-y.md": rp("P3"),
    "agent/plans/PLAN-z.md": rp("P1"),
    "agent/plans/PLAN-a.md": rp("P2 (operator)"),
    "agent/plans/PLAN-b.md": rp("P0"),
    "agent/plans/PLAN-bad.md": rp("P9"),
})  # fmt: skip
check("rank: operator is (n, 4)", X.rank("agent/plans/PLAN-a.md", RG), (2, 4))
check("rank: AI is (4, n)", X.rank("agent/plans/PLAN-b.md", RG), (4, 0))
check("rank: malformed is (4, 4)", X.rank("agent/plans/PLAN-bad.md", RG), (4, 4))
check(
    "rank: a dependency inherits its dependent's rank", X.rank("agent/plans/PLAN-y.md", RG), (0, 4)
)
CTX = X.order_ctx(RG)


def item(plan_base, first):
    return {
        "id": plan_base[5:9] or "none",
        "text": "t %s [41f56150]" % plan_base if plan_base else "t",
        "first": first,
    }


keys = sorted(
    [
        item("PLAN-x.md", "1"),
        item("PLAN-y.md", "2"),
        item("PLAN-z.md", "3"),
        item("", "4"),
        item("PLAN-a.md", "5"),
        item("PLAN-b.md", "6"),
    ],
    key=lambda r: X.order_key(r, CTX),
)
check(
    "order: deps, then operator, then AI, then age",
    [X.item_plan(r) or "unlinked" for r in keys],
    ["PLAN-y.md", "PLAN-a.md", "PLAN-b.md", "PLAN-z.md", "unlinked", "PLAN-x.md"],
)
check(
    "order o1: the blocked plan sorts after its unblocked dependency",
    X.order_key(item("PLAN-x.md", "1"), CTX)[0],
    1,
)
check(
    "order o1: the dependency is unblocked and inherits P0 op",
    X.order_key(item("PLAN-y.md", "2"), CTX)[:4],
    (0, 0, 0, 4),
)
check(
    "order o2: an operator P2 beats an AI P0",
    X.order_key(item("PLAN-a.md", "9"), CTX) < X.order_key(item("PLAN-b.md", "0"), CTX),
    True,
)
check(
    "order o3: equal rank, the older first wins",
    X.order_key(item("PLAN-z.md", "1"), CTX) < X.order_key(item("PLAN-z.md", "2"), CTX),
    True,
)
check("order o4: an unlinked item is an AI P2", X.order_key(item("", "1"), CTX)[:4], (0, 0, 4, 2))
check(
    "order o4: between an AI P1 and an AI P3",
    X.order_key(item("PLAN-z.md", "9"), CTX)
    < X.order_key(item("", "1"), CTX)
    < X.order_key({"text": "PLAN-bad.md [41f56150]", "first": "0"}, CTX),
    True,
)
check("order: a picker's own age term", X.order_key(item("", "1"), CTX, age=-5)[4], -5)
check("label: operator", X.rank_label(1, 4), "[P1 op]")
check("label: AI", X.rank_label(4, 3), "[P3]")
check("label: unranked", X.rank_label(4, 4), "[P-]")

# --------------------------------------------------------------------------- x_findings (section 6b), the shared verdict.


def xcodes(text):
    return sorted({f.code for f in X.x_findings(D.parse_header(text), text)})


GOOD = "# P\nStatus: draft\nOwner: x\nPriority: P2\nConcurrency: parallel\nOwns: a/**\n\n## T\n"
check("x_findings: a valid triple", xcodes(GOOD), [])
check(
    "x_findings: D10 missing, flagged missing",
    [(f.code, f.missing) for f in X.x_findings(D.parse_header(GOOD.replace("Priority: P2\n", "")))],
    [("D10", True)],
)
check("x_findings: D15 universal parallel", xcodes(GOOD.replace("Owns: a/**", "Owns: **")), ["D15"])
check("x_findings: D14 a bad glob", xcodes(GOOD.replace("Owns: a/**", "Owns: ../a")), ["D14"])

# --------------------------------------------------------------------------- task edges (operator ruling 2026-09-24, T12): a stable id, D9, task-level completion.

Y_BOXES = (
    "\n## Tasks\n\n"
    "- [x] T1 a box ticked with evidence\n    (ticked) 2026-10-08T00:00Z by cafe0000: abc1234\n"
    "- [x] T2 a box ticked by hand with no evidence line\n"
    "- [ ] T3 the open box another plan waits for\n"
    "- [ ] **R20260924.3** a retro-style id on the box\n"
)


def ytext(boxes=Y_BOXES, status="in-progress"):
    return (
        "# PLAN: y\n\nStatus: %s\nOwner: cafe0000\nDepends-On: no-dep -- the task fixture stands alone\n%s"
        % (
            status,
            boxes,
        )
    )


def tgraph(dep, boxes=Y_BOXES, ystatus="in-progress"):
    return D.Graph.from_texts(
        {
            "agent/plans/PLAN-x.md": plan(dep=dep),
            "agent/plans/PLAN-y.md": ytext(boxes, ystatus),
        }
    )


def tstate(dep, **kw):
    return tgraph(dep, **kw).resolve(dep.split(",")[0].strip()).state


check("task: an open box keeps the edge live", tstate("PLAN-y.md#T3"), D.LIVE)
check("task: a box ticked with evidence completes the edge", tstate("PLAN-y.md#T1"), D.COMPLETE)
check(
    "task: a box ticked by hand with no evidence line does not",
    tstate("PLAN-y.md#T2"),
    D.LIVE,
)
LONG_BOXES = (
    "\n## Tasks\n\n"
    "- [x] T1 a box whose evidence sits under a longer body\n"
    "    Depends on: none.\n    Owns: a/**.\n    Accept: true rc 0\n"
    "    (ticked) 2026-12-20T15:53Z by cafe0000: abc1234\n"
    "- [x] T2 a box ticked by hand, its neighbour's evidence below the next box\n"
    "- [ ] T3 open\n    (ticked) 2026-12-20T15:53Z by cafe0000: belongs to nobody\n"
    "- [x] T4 a box whose evidence follows a blank line\n\n"
    "    (ticked) 2026-12-20T15:53Z by cafe0000: def5678\n"
)
check(
    "task: an evidence line four lines under its box still completes the edge",
    tstate("PLAN-y.md#T1", boxes=LONG_BOXES),
    D.COMPLETE,
)
check(
    "task: a ticked line under the NEXT box does not count for the box above it",
    tstate("PLAN-y.md#T2", boxes=LONG_BOXES),
    D.LIVE,
)
check(
    "task: an evidence line after a blank line under its box still completes the edge",
    tstate("PLAN-y.md#T4", boxes=LONG_BOXES),
    D.COMPLETE,
)
check("task: the whole-plan twin of the open box is live too", tstate("PLAN-y.md"), D.LIVE)
check("task: a retro-style id resolves", tstate("PLAN-y.md#R20260924.3"), D.LIVE)
sig_t3 = next(b.sig for b in D.plan_boxes(ytext()) if b.id == "T3")
check("task: an edge by content signature resolves", tstate("PLAN-y.md#%s" % sig_t3), D.LIVE)
check(
    "task: a finished plan completes any task edge",
    tstate("PLAN-y.md#T3", ystatus="done"),
    D.COMPLETE,
)
check(
    "task: roots name the plan and remember the task",
    tgraph("PLAN-y.md#T3").roots_with_tasks("agent/plans/PLAN-x.md"),
    (["PLAN-y.md"], {"PLAN-y.md": "T3"}),
)
check(
    "task: a completed task edge leaves no root",
    tgraph("PLAN-y.md#T1").roots("agent/plans/PLAN-x.md"),
    [],
)
check(
    "task: the chain names the task",
    tgraph("PLAN-y.md#T3").chain("agent/plans/PLAN-x.md", "PLAN-y.md"),
    ["PLAN-x.md", "PLAN-y.md#T3"],
)
check("task: a present edge is not D9", codes(tgraph("PLAN-y.md#T3"), "agent/plans/PLAN-x.md"), [])
reworded = Y_BOXES.replace("T3 the open box another plan waits for", "T4 a renumbered box")
check(
    "task D9: a renumbered box is reported",
    codes(tgraph("PLAN-y.md#T3", boxes=reworded), "agent/plans/PLAN-x.md"),
    ["D9"],
)
d9 = [
    m for c, m in tgraph("PLAN-y.md#T3", boxes=reworded).check("agent/plans/PLAN-x.md") if c == "D9"
]
check(
    "task D9: the message names the closest box by id and text",
    "T4 a renumbered box" in d9[0],
    True,
)
check(
    "task id: an id edge survives a reworded body",
    codes(
        tgraph(
            "PLAN-y.md#T3",
            boxes=Y_BOXES.replace("the open box another plan waits for", "reworded entirely"),
        ),
        "agent/plans/PLAN-x.md",
    ),
    [],
)
reword_sig = Y_BOXES.replace("the open box another plan waits for", "reworded entirely")
check(
    "task id: ...while the signature edge breaks on the same reword, and says so",
    codes(tgraph("PLAN-y.md#%s" % sig_t3, boxes=reword_sig), "agent/plans/PLAN-x.md"),
    ["D9"],
)
check(
    "task D9: a finished plan's missing box is not reported",
    codes(tgraph("PLAN-y.md#T9", ystatus="done"), "agent/plans/PLAN-x.md"),
    [],
)
check(
    "task: box ids are the first token only",
    [
        D.box_id(b)
        for b in ("T3 a box", "R20260924.3 retro", "W11-B port", "write the T3 part", "a box")
    ],
    ["T3", "R20260924.3", "W11-B", "", ""],
)

# --------------------------------------------------------------------------- tracked_by, waiver, item_deps (section 2c; T1, T6).

DG = D.Graph.from_texts(
    {
        "agent/plans/PLAN-x.md": plan(dep="PLAN-y.md"),
        "agent/plans/PLAN-y.md": plan(dep="PLAN-z.md"),
        "agent/plans/PLAN-z.md": plan(dep="no-dep -- the root stands alone"),
        "agent/plans/PLAN-f.md": plan(status="done", dep="PLAN-z.md"),
        "agent/plans/PLAN-free.md": plan(dep="no-dep -- the plan stands alone"),
        "agent/plans/PLAN-ca.md": plan(dep="PLAN-cb.md"),
        "agent/plans/PLAN-cb.md": plan(dep="PLAN-ca.md"),
    }
)


def rec(rid, text, state=" "):
    return {"id": rid, "state": state, "text": text}


F_ZOPEN = [rec("a1a1a1a1", "PLAN-z.md [41f56150] port it")]
check(
    "tracked_by: an open item naming the plan tracks it",
    D.tracked_by("PLAN-z.md", F_ZOPEN),
    ["a1a1a1a1"],
)
check(
    "tracked_by: a leased item tracks it",
    D.tracked_by("PLAN-z.md", [rec("b2", "PLAN-z.md x", ">")]),
    ["b2"],
)
check(
    "tracked_by: a deferred item tracks it",
    D.tracked_by("PLAN-z.md", [rec("b3", "PLAN-z.md x", "?")]),
    ["b3"],
)
check(
    "tracked_by: a ticked item does not",
    D.tracked_by("PLAN-z.md", [rec("c3", "PLAN-z.md x", "x")]),
    [],
)
check(
    "tracked_by: a longer basename is another plan",
    D.tracked_by("PLAN-z.md", [rec("d4", "PLAN-zz.md x")]),
    [],
)
check("tracked_by: a task suffix is dropped", D.tracked_by("PLAN-z.md#T3", F_ZOPEN), ["a1a1a1a1"])
check("waiver: absent", D.waiver("PLAN-z.md x"), ("", ""))
check(
    "waiver: a real reason",
    D.waiver("DEPS-WAIVED: the order is moot, z is replaced"),
    ("the order is moot, z is replaced", ""),
)
check("waiver: a short reason is an error", D.waiver("DEPS-WAIVED: skip")[0], "")
check("waiver: a short reason names why", bool(D.waiver("DEPS-WAIVED: skip")[1]), True)
LINK_X = "PLAN-x.md [41f56150] a box of x"
idp = D.item_deps(DG, LINK_X, F_ZOPEN)
check("item_deps: the root of the chain is z", None if idp is None else idp.roots, ("PLAN-z.md",))
check("item_deps: a tracked root is waiting", None if idp is None else idp.waiting, True)
check(
    "item_deps: the chain is x -> y -> z",
    None if idp is None else idp.chains["PLAN-z.md"],
    ("PLAN-x.md", "PLAN-y.md", "PLAN-z.md"),
)
idu = D.item_deps(DG, LINK_X, [])
check("item_deps: an untracked root is not waiting", None if idu is None else idu.waiting, False)
check(
    "item_deps: an untracked root is named", None if idu is None else idu.untracked, ("PLAN-z.md",)
)
check("item_deps: an unlinked item is free", D.item_deps(DG, "write PLAN-x.md", []), None)
check(
    "item_deps: a plan with no dependencies is free",
    D.item_deps(DG, "PLAN-free.md [41f56150] b", []),
    None,
)
check(
    "item_deps: a finished linked plan is free", D.item_deps(DG, "PLAN-f.md [41f56150] b", []), None
)
check(
    "item_deps: a dependency that is complete does not block",
    D.item_deps(
        D.Graph.from_texts(
            {
                "agent/plans/PLAN-x.md": plan(dep="PLAN-y.md"),
                "agent/plans/PLAN-y.md": plan(status="done", dep="no-dep -- the plan is finished"),
            }
        ),
        LINK_X,
        [],
    ),
    None,
)
idc = D.item_deps(DG, "PLAN-ca.md [41f56150] b", [rec("e5", "PLAN-cb.md y")])
check(
    "item_deps: a cycle in the chain is cyclic and not waiting",
    None if idc is None else (idc.cyclic, idc.waiting),
    (True, False),
)
check("item_deps: no graph is no verdict", D.item_deps(None, LINK_X, []), None)


# --------------------------------------------------------------------------- Live-Proof (PLAN-tested-on-bench.md V3): X-field shape, X window, a `none` only under a cited ruling.

LP_HEAD = "# P\n\nStatus: draft\nOwner: x\nOwns: private/renet/cmd/**\n"
LP_ITEM = "0123abcd"
LP_QUOTE = "Yes, bench + hostinger via eu-bench"


def lp(line, required=True):
    """(parsed, [finding code, ...]) for a plan whose header carries `line` after the fixture head."""
    h = D.parse_header(LP_HEAD + line + "\n## Tasks\n")
    return h.live_proof, [code for code, _msg in D.live_proof_findings(h, required)]


def lpv(value):
    return D.parse_live_proof(value)


check(
    "live-proof: one target",
    lp("Live-Proof: bench -- the account smoke on the bench origin\n"),
    (D.LiveProof(("bench",), "the account smoke on the bench origin"), []),
)
check(
    "live-proof: the other target",
    some(lpv("hostinger -- the renet binary served on hostinger")[0]).targets,
    ("hostinger",),
)
check(
    "live-proof: both targets, list order kept",
    some(lpv("hostinger, bench -- the cli and renet halves together")[0]).targets,
    ("hostinger", "bench"),
)
check(
    "live-proof: an em-dash reason",
    some(lpv("bench \u2014 the proxy readiness check")[0]).reason,
    "the proxy readiness check",
)
check(
    "live-proof: none citing a worklist item",
    lp("Live-Proof: none -- a write-up only, ruled in #%s\n" % LP_ITEM),
    (D.LiveProof((), "a write-up only, ruled in #%s" % LP_ITEM, (LP_ITEM,)), []),
)
check(
    "live-proof: none citing a 12-hex migrated item",
    some(lpv("none -- tooling only, ruled in #0123456789ab")[0]).ruling_ids,
    ("0123456789ab",),
)
check(
    "live-proof: none citing an operator quote",
    some(lpv('none -- the operator said "%s" in agent/rulings/x.md' % LP_QUOTE)[0]).ruling_quotes,
    ((LP_QUOTE, "agent/rulings/x.md"),),
)
check(
    "live-proof: none is .none, targets are not",
    (
        some(lpv("none -- tooling only, see #%s" % LP_ITEM)[0]).none,
        some(lpv("bench -- the account smoke check")[0]).none,
    ),
    (True, False),
)
check("live-proof: absent and not required is no finding", lp("", required=False), (None, []))
check("live-proof: absent and required is LP1", lp(""), (None, ["LP1"]))
check(
    "live-proof: a present valid line is not missing when required",
    lp("Live-Proof: bench -- the account smoke check\n")[1],
    [],
)
check(
    "live-proof: a malformed line is LP1 even when not required",
    lp("Live-Proof: bench\n", required=False),
    (None, ["LP1"]),
)
check("live-proof: an empty value is refused", bool(lpv("")[1]), True)
check("live-proof: a target list needs a reason", bool(lpv("bench")[1]), True)
check("live-proof: a short reason is refused", bool(lpv("bench -- too short")[1]), True)
check("live-proof: a placeholder reason is refused", bool(lpv("bench -- tbd")[1]), True)
check(
    "live-proof: an unknown target is refused",
    bool(lpv("staging -- the staging smoke check")[1]),
    True,
)
check(
    "live-proof: a capitalised target is refused",
    bool(lpv("Bench -- the account smoke check")[1]),
    True,
)
check(
    "live-proof: edge is refused by name",
    any("edge is not a live-proof target" in e for e in lpv("edge -- the edge rollout check")[1]),
    True,
)
check(
    "live-proof: stable is refused by name",
    any("CI/CD-only" in e for e in lpv("bench, stable -- the promoted release check")[1]),
    True,
)
check(
    "live-proof: a duplicate target is refused",
    bool(lpv("bench, bench -- the account smoke check")[1]),
    True,
)
check(
    "live-proof: an empty target is refused",
    bool(lpv("bench,, hostinger -- the two halves of it")[1]),
    True,
)
check(
    "live-proof: two targets without a comma are refused",
    bool(lpv("bench hostinger -- the two halves of it")[1]),
    True,
)
check(
    "live-proof: none mixed with a target is refused",
    bool(lpv("bench, none -- tooling only, see #%s" % LP_ITEM)[1]),
    True,
)
check(
    "live-proof: a rulingless none is refused",
    any("cites no ruling" in e for e in lpv("none -- CI and agent tooling only, no surface")[1]),
    True,
)
check(
    "live-proof: a rulingless none in a header is LP1",
    lp("Live-Proof: none -- CI and agent tooling only, no surface\n"),
    (None, ["LP1"]),
)
check("live-proof: none without a reason is refused", bool(lpv("none")[1]), True)
check(
    "live-proof: a short-hex citation is not a ruling",
    bool(lpv("none -- tooling only, see #0123abc")[1]),
    True,
)
check(
    "live-proof: a short quote is not a ruling",
    bool(lpv('none -- the operator said "yes, go" in agent/rulings/x.md')[1]),
    True,
)
lp_emph = D.parse_header(LP_HEAD + "**Live-Proof:** bench -- the account smoke check\n\n## Tasks\n")
check(
    "live-proof: an emphasised key is LP1 and parses nothing",
    (lp_emph.live_proof, [c for c, _m in D.live_proof_findings(lp_emph, True)]),
    (None, ["LP1"]),
)
check(
    "live-proof: an emphasised value-side key is refused too",
    lp("Live-Proof**: bench -- the account smoke check\n"),
    (None, ["LP1"]),
)
LP_OK = "Live-Proof: bench -- the account smoke check\n"
lp12 = "Status: draft\n" + "".join("N%d: x\n" % i for i in range(10)) + LP_OK
check("live-proof: line 12 is inside the window", fget(D.parse_header(lp12), D.LIVE_PROOF)[0], 12)
lp13 = "Status: draft\n" + "".join("N%d: x\n" % i for i in range(11)) + LP_OK
lp13f = D.live_proof_findings(D.parse_header(lp13), True)
check(
    "live-proof: line 13 is outside it, LP1 and not a missing line",
    (
        D.parse_header(lp13).live_proof,
        [c for c, _m in lp13f],
        all("outside the 12-line header window" in m for _c, m in lp13f),
    ),
    (None, ["LP1"], True),
)
lpdup = D.parse_header(
    LP_HEAD + LP_OK + "Live-Proof: hostinger -- the renet binary check\n\n## Tasks\n"
)
check(
    "live-proof: a second line is LP1, the first still parses",
    (some(lpdup.live_proof).targets, [c for c, _m in D.live_proof_findings(lpdup, True)]),
    (("bench",), ["LP1"]),
)
check(
    "live-proof: a line quoted in the body is not a header line",
    lp("\n## Design\n\n    Live-Proof: none -- quoted in a fence\n", required=False),
    (None, []),
)
check(
    "live-proof: the citation patterns mirror wl_planfile's",
    (D.LIVE_RULING_ID_RE.pattern, D.LIVE_RULING_QUOTE_RE.pattern),
    (wl_planfile.RULING_ID_RE.pattern, wl_planfile.RULING_QUOTE_RE.pattern),
)
_tiers = json.loads((_CI.parent / "config" / "proof-tiers.json").read_text(encoding="utf-8"))
check(
    "live-proof: LIVE_TARGETS is exactly the map's live targets",
    sorted(D.LIVE_TARGETS),
    sorted({t for s in _tiers["surfaces"].values() for t in s["live"]}),
)
check(
    "live-proof: the field is read in the X window",
    D.FIELD_SPECS[D.LIVE_PROOF].window,
    D.X_HEADER_LINES,
)

# The waiver resolves through wl_planfile.resolve_ruling: a closed item, or a quote in a non-plan file.
lp_root = root / "lp"
(lp_root / "agent" / "rulings").mkdir(parents=True)
(lp_root / "agent" / "rulings" / "x.md").write_text("operator: %s.\n" % LP_QUOTE, encoding="utf-8")
(lp_root / "agent" / "plans").mkdir(parents=True)
(lp_root / "agent" / "plans" / "PLAN-q.md").write_text("%s\n" % LP_QUOTE, encoding="utf-8")
LP_STATES = {LP_ITEM: "x", "0123abce": " ", "0123abcf": "?"}


def waive(reason, states=LP_STATES):
    """(ok, why) of the waiver a `none -- <reason>` line carries."""
    proof = some(lpv("none -- " + reason)[0])
    return D.resolve_live_proof_waiver(lp_root, "agent/plans/PLAN-w.md", proof, states)


check(
    "live-proof waiver: a closed item resolves",
    waive("tooling only, ruled in #%s" % LP_ITEM)[0],
    True,
)
check(
    "live-proof waiver: an open item does not", waive("tooling only, ruled in #0123abce")[0], False
)
check(
    "live-proof waiver: a deferred item does not",
    waive("tooling only, ruled in #0123abcf")[0],
    False,
)
check(
    "live-proof waiver: an unknown item does not",
    waive("tooling only, ruled in #deadbeef")[0],
    False,
)
check(
    "live-proof waiver: one dangling citation beside a good one does not",
    waive("tooling only, ruled in #%s and #deadbeef" % LP_ITEM)[0],
    False,
)
check(
    "live-proof waiver: a quote present in its file resolves",
    waive('the operator said "%s" in agent/rulings/x.md' % LP_QUOTE)[0],
    True,
)
check(
    "live-proof waiver: a quote absent from its file does not",
    waive('the operator said "something nobody said here" in agent/rulings/x.md')[0],
    False,
)
check(
    "live-proof waiver: a quote from a plan does not",
    waive('the operator said "%s" in agent/plans/PLAN-q.md' % LP_QUOTE)[0],
    False,
)
check(
    "live-proof waiver: the refusal names the field, not Ruling:",
    "`Live-Proof: none`" in waive("tooling only, ruled in #deadbeef")[1],
    True,
)
check(
    "live-proof waiver: a target list needs none",
    D.resolve_live_proof_waiver(
        lp_root, "agent/plans/PLAN-w.md", some(lpv("bench -- the account smoke check")[0]), {}
    )[0],
    True,
)

# dd7d6799.2: an empty runner list means no runner is known, so a route is refused; None leaves the names unchecked.
LP8_ROUTE_BOX = (
    "- [ ] T9 the edge check after the merge\n"
    "  (corrected 2026-11-12) Local-route: nowhere -- the branch proves it from this machine\n"
)
check(
    "LP8: no known runner (empty list) refuses a Local-route",
    len(D.github_wait_findings(LP8_ROUTE_BOX, ["after the merge"], [])),
    1,
)
check(
    "LP8: runners None leaves the route names unchecked",
    D.github_wait_findings(LP8_ROUTE_BOX, ["after the merge"], None),
    [],
)
check(
    "LP8: a listed runner clears the route",
    D.github_wait_findings(LP8_ROUTE_BOX, ["after the merge"], ["nowhere"]),
    [],
)

# PLAN-push-decoupling N1: the `Needs:` sub-line, read beside the two LP8 tags. Every refusal beside its passing twin.
NEEDS_BOX = "- [ ] N9 [writer] the parser change\n"
NEEDS_WHY = " -- only the CD pipeline deploys the edge channel"


def needs_of(block):
    return D.box_needs(block)


for _value in D.NEEDS_VALUES:
    check(
        "Needs: %s on an indented sub-line is read" % _value,
        (
            needs_of(NEEDS_BOX + "    Needs: %s\n" % _value).needs,
            needs_of(NEEDS_BOX + "    Needs: %s\n" % _value).errors,
        ),
        (_value, ()),
    )
check(
    "Needs: an unknown value is a finding",
    len(D.github_wait_findings(NEEDS_BOX + "    Needs: later\n", ["after the merge"], [])),
    1,
)
check(
    "Needs: a known value is no finding (twin)",
    D.github_wait_findings(NEEDS_BOX + "    Needs: none\n", ["after the merge"], []),
    [],
)
check(
    "Needs: on the box line is a finding",
    len(D.github_wait_findings("- [ ] N9 [writer] x Needs: none\n", ["after the merge"], [])),
    1,
)
check(
    "Needs: the tag named in box-line prose is no finding (twin)",
    D.github_wait_findings(
        "- [ ] N9 [writer] parse `Needs:` beside the tags\n", ["after the merge"], []
    ),
    [],
)
check(
    "Needs: the value is not searched for a phrase",
    needs_of(NEEDS_BOX + "    Needs: pushed-head\n").phrases
    + D.box_github_wait(NEEDS_BOX + "    Needs: pushed-head\n", ["pushed-head"]).phrases,
    (),
)
check(
    "Needs: the same word outside the value is searched (twin)",
    D.box_github_wait(NEEDS_BOX + "    waits on the pushed-head\n", ["pushed-head"]).phrases,
    ("pushed-head",),
)
for _kind in D.GITHUB_ONLY_KINDS:
    check(
        "Needs: GitHub-only: %s derives pushed-head" % _kind,
        needs_of(
            NEEDS_BOX + "  (corrected) GitHub-only: %s%s\n" % (_kind, NEEDS_WHY)
        ).effective_needs,
        "pushed-head",
    )
for _runner, _class in D.RUNNER_NEEDS.items():
    check(
        "Needs: Local-route: %s derives %s" % (_runner, _class),
        needs_of(
            NEEDS_BOX + "  (corrected) Local-route: %s%s\n" % (_runner, NEEDS_WHY)
        ).effective_needs,
        _class,
    )
check(
    "Needs: a route takes its most demanding runner",
    needs_of(
        NEEDS_BOX + "  (corrected) Local-route: www-local, vm-check%s\n" % NEEDS_WHY
    ).effective_needs,
    "verified-vmcheck",
)
check(
    "Needs: an untagged box with no line derives nothing", needs_of(NEEDS_BOX).effective_needs, ""
)
check(
    "Needs: a stated value that contradicts a valid tag is a finding",
    len(
        D.github_wait_findings(
            NEEDS_BOX + "  (corrected) GitHub-only: CD%s\n    Needs: none\n" % NEEDS_WHY,
            ["after the merge"],
            [],
        )
    ),
    1,
)
check(
    "Needs: a stated value equal to the derived one is no finding (twin)",
    D.github_wait_findings(
        NEEDS_BOX + "  (corrected) GitHub-only: CD%s\n    Needs: pushed-head\n" % NEEDS_WHY,
        ["after the merge"],
        [],
    ),
    [],
)
check(
    "Needs: a later (corrected ...) line supersedes an earlier sub-line",
    needs_of(
        NEEDS_BOX + "    Needs: none\n  (corrected 2026-11-18) Needs: verified-vmcheck)\n"
    ).needs,
    "verified-vmcheck",
)
check(
    "Needs: a Needs sharing a corrected line leaves the tag's why intact",
    needs_of(NEEDS_BOX + "  (corrected) GitHub-only: CD%s Needs: pushed-head\n" % NEEDS_WHY).errors,
    (),
)
check(
    "Needs: a tag written AFTER a Needs on the same corrected line is still read",
    D.box_github_wait(
        NEEDS_BOX + "  (corrected) Needs: pushed-head GitHub-only: CD%s\n" % NEEDS_WHY, ()
    ).kind,
    "CD",
)
check(
    "Needs: a Needs value on the corrected line is still read beside the tag after it",
    needs_of(NEEDS_BOX + "  (corrected) Needs: pushed-head GitHub-only: CD%s\n" % NEEDS_WHY).needs,
    "pushed-head",
)
_proof_map = json.loads((_CI.parent / "config" / "proof-tiers.json").read_text(encoding="utf-8"))
check(
    "Needs: RUNNER_NEEDS classes every tiers.live.local_runners id, and nothing else",
    sorted(D.RUNNER_NEEDS),
    sorted(_proof_map["tiers"]["live"]["local_runners"]),
)
check(
    "Needs: every runner class is a Needs value",
    sorted(set(D.RUNNER_NEEDS.values()) - set(D.NEEDS_VALUES)),
    [],
)

# Review 5749d81e: the proof-tiers.json search from a private hook copy (found at cwd, found in an ancestor of the same repository, refused outside it, not found raising).
_PT = pathlib.Path(".ci") / "config" / "proof-tiers.json"


def _pt_tree(root, repo=True, with_map=True):
    root = pathlib.Path(root).resolve()
    if repo:
        (root / ".git").mkdir(parents=True, exist_ok=True)
    if with_map:
        (root / _PT).parent.mkdir(parents=True, exist_ok=True)
        (root / _PT).write_text(
            json.dumps({"surfaces": {"a": {"live": ["bench", "vm"]}}}), encoding="utf-8"
        )
    return root


def _pt_found(hook_file, cwd):
    try:
        return D._find_proof_tiers(hook_file, cwd)
    except FileNotFoundError:
        return "raised"


with tempfile.TemporaryDirectory() as _td:
    _r = _pt_tree(pathlib.Path(_td) / "repo")
    _hook = pathlib.Path(_td) / "private-hook" / "wl_plandeps.py"
    check("proof-tiers: found at the cwd itself", _pt_found(_hook, _r), _r / _PT)
    (_r / "sub" / "deep").mkdir(parents=True)
    check(
        "proof-tiers: found in an ancestor of the cwd inside the same repository",
        _pt_found(_hook, _r / "sub" / "deep"),
        _r / _PT,
    )
    check(
        "proof-tiers: LIVE_TARGETS read through the cwd copy",
        D._live_targets(_hook, _r),
        ("bench", "vm"),
    )
    _outer = _pt_tree(pathlib.Path(_td) / "outer", repo=False)
    (_outer / "norepo").mkdir()
    check(
        "proof-tiers: a map above a cwd with no repository is refused",
        _pt_found(_hook, _outer / "norepo"),
        "raised",
    )
    _inner = _pt_tree(_outer / "inner", with_map=False)
    check(
        "proof-tiers: a map beyond the cwd's repository root is refused",
        _pt_found(_hook, _inner),
        "raised",
    )
    _hook_in_repo = (
        _pt_tree(pathlib.Path(_td) / "other", with_map=False) / "hooks" / "wl_plandeps.py"
    )
    check(
        "proof-tiers: a cwd in a different repository than the hook is refused",
        _pt_found(_hook_in_repo, _r),
        "raised",
    )
    _empty = _pt_tree(pathlib.Path(_td) / "empty", with_map=False)
    check("proof-tiers: not found raises FileNotFoundError", _pt_found(_hook, _empty), "raised")

T.exit()
