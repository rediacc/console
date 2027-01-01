"""The red delta of a batch landing (`rediacc_ci.dev.land_delta`), judged over planted reports.

Nothing here runs git or a gate: the first-parent walk, the diff and the gate selection are callables each test plants. Every refusal has its control beside it, the same input with the one fact changed.
"""

from __future__ import annotations

import json

import pytest

from rediacc_ci.dev import land_delta as ld
from rediacc_ci.dev import land_queue as lq

# Which gates a path selects, the stand-in for the runner's touched list.
SELECT = {
    "private/account/web/src/pages/a.tsx": {"check:ci-account-web", "check:lint"},
    "private/account/src/routes/b.ts": {"check:ci-account-server"},
    "packages/cli/src/x.ts": {"check:test-cli", "check:lint"},
    "packages/www/src/y.astro": {"check:www-build"},
    ".ci/rediacc_ci/dev/z.py": {"check:ci-pytest"},
    "scripts/ci-runner/run.ts": {"check:ci-gate-contract"},
    "docs/a.md": {"check:docs-proof"},
    "package.json": {"check:ci-review-resolutions", "check:ci-gate-contract"},
    ".ci/rediacc_ci/proc.py": {"check:ci-review-resolutions", "check:ci-pytest"},
}


def selects(paths):
    out = set()
    for path in paths:
        out |= SELECT.get(path, set())
    return out


WEB = ld.Lease("s-1", ("private/account/web/src/pages/a.tsx",), ("aaa1111",), ("PLAN-ui.md",))
CLI = ld.Lease("s-2", ("packages/cli/src/x.ts",), ("bbb2222", "bbb3333"), ("PLAN-cli.md",))
WWW = ld.Lease("s-3", ("packages/www/src/y.astro",), ("ccc4444",), ())
TOUCHED = ("check:ci-account-web", "check:lint", "check:test-cli", "check:www-build")


def ok(*ids):
    return dict.fromkeys(ids, "ok")


# ---------------------------------------------------------------- the marker file


def test_marker_round_trips_and_an_unreadable_file_is_the_empty_marker():
    marker = ld.Marker("abc", {"check:lint": "fail"}, {"check:test-cli": "pkg:packages/cli"})
    assert ld.parse_marker(ld.render_marker(marker)) == marker
    assert json.loads(ld.render_marker(marker))["open_delta"] == {
        "check:test-cli": "pkg:packages/cli"
    }
    for text in ("", "not json", "[]", '{"sha": 7}', '{"sha": "x", "known": []}'):
        assert ld.parse_marker(text) == ld.Marker()


def test_a_mis_shaped_marker_keeps_its_open_delta_so_the_red_limit_still_holds():
    shaped = '{"sha": "abc", "known": {"check:a": 7}, "open_delta": {"check:b": "pkg:x"}}'
    assert ld.parse_marker(shaped) == ld.Marker("", {}, {"check:b": "pkg:x"})
    no_sha = '{"known": {}, "open_delta": {"check:b": "pkg:x", "check:c": 3}}'
    assert ld.parse_marker(no_sha) == ld.Marker("", {}, {"check:b": "pkg:x", "check:c": "3"})


def test_control_a_mis_shaped_marker_with_no_open_delta_is_the_empty_marker():
    assert ld.parse_marker('{"sha": "abc", "known": {"check:a": 7}}') == ld.Marker()
    assert ld.parse_marker('{"sha": "abc", "open_delta": []}') == ld.Marker("abc")


# ---------------------------------------------------------------- the cached base and its staleness


def walk(*shas):
    return lambda: iter(shas)


def test_base_at_the_marker_sha_keeps_every_known_gate_and_runs_only_the_unknown():
    marker = ld.Marker("m1", {"check:lint": "fail", "check:test-cli": "ok"}, {})
    base = ld.valid_base(marker, walk("m1", "m0"), lambda _sha: (), selects)
    assert base.sha == "m1"
    assert base.stale == frozenset()
    assert base.known == {"check:lint": "fail", "check:test-cli": "ok"}
    assert ld.base_run_ids(TOUCHED, base) == ["check:ci-account-web", "check:www-build"]


def test_a_diff_since_the_marker_that_touches_a_gate_makes_that_gate_stale():
    marker = ld.Marker("m1", {"check:lint": "fail", "check:www-build": "ok"}, {})
    seen = []

    def diff(sha):
        seen.append(sha)
        return ("packages/cli/src/x.ts",)

    base = ld.valid_base(marker, walk("h2", "h1", "m1", "m0"), diff, selects)
    assert seen == ["m1"]
    assert base.stale == frozenset({"check:lint"})
    assert base.known == {"check:www-build": "ok"}
    assert "check:lint" in ld.base_run_ids(TOUCHED, base)
    # CONTROL: the same walk with a diff that selects no known gate keeps the whole cache.
    kept = ld.valid_base(marker, walk("h2", "h1", "m1"), lambda _sha: ("docs/a.md",), selects)
    assert kept.stale == frozenset()
    assert kept.known == marker.known


def test_a_marker_off_the_first_parent_line_or_absent_is_no_base_at_all():
    marker = ld.Marker("gone", {"check:lint": "fail"}, {})
    base = ld.valid_base(marker, walk("h2", "h1"), lambda _sha: pytest.fail("no diff"), selects)
    assert base.sha == ""
    assert base.known == {}
    assert base.stale == frozenset({"check:lint"})
    assert "gone" in base.why
    assert ld.base_run_ids(TOUCHED, base) == sorted(TOUCHED)
    empty = ld.valid_base(ld.Marker(), walk("h1"), lambda _sha: (), selects)
    assert empty.known == {}
    assert "no green marker" in empty.why


def test_the_walk_stops_at_its_limit():
    marker = ld.Marker("m1", {"check:lint": "ok"}, {})
    far = ld.valid_base(marker, walk("a", "b", "c", "m1"), lambda _sha: (), selects, limit=3)
    assert far.sha == ""
    assert far.known == {}
    near = ld.valid_base(marker, walk("a", "b", "c", "m1"), lambda _sha: (), selects, limit=4)
    assert near.sha == "m1"


def test_the_pre_pick_run_fills_the_base_and_a_gate_it_never_finished_stays_unknown():
    base = ld.valid_base(ld.Marker("m1", {"check:lint": "fail"}, {}), walk("m1"), None, selects)
    filled = ld.with_base_run(base, {"check:www-build": "fail", "check:test-cli": "ok"})
    assert filled.known == {
        "check:lint": "fail",
        "check:www-build": "fail",
        "check:test-cli": "ok",
    }
    assert ld.with_base_run(base, None).known == base.known


# ---------------------------------------------------------------- known, new and unjudged


def test_only_a_red_the_base_did_not_have_is_new():
    known = {"check:lint": "fail", "check:test-cli": "ok"}
    after = {**ok("check:ci-account-web", "check:www-build"), "check:lint": "fail"}
    after["check:test-cli"] = "fail"
    cycle = ld.judge(TOUCHED, known, {}, after, 1)
    assert cycle.new_red == ("check:test-cli",)
    assert cycle.known_red == ("check:lint",)
    assert cycle.green == ("check:ci-account-web", "check:www-build")
    assert cycle.unjudged == ()
    # CONTROL: with the base red on that gate too, the same report holds no new red.
    assert ld.judge(TOUCHED, {**known, "check:test-cli": "fail"}, {}, after, 1).new_red == ()


def test_a_skipped_gate_is_red_and_a_gate_already_in_the_open_delta_is_not_new_again():
    after = {**ok("check:ci-account-web", "check:lint"), "check:test-cli": "skipped"}
    after["check:www-build"] = "fail"
    cycle = ld.judge(TOUCHED, {}, {"check:www-build": "pkg:packages/www"}, after, 1)
    assert cycle.new_red == ("check:test-cli",)
    assert cycle.open_red == ("check:www-build",)


@pytest.mark.parametrize("rc", [-9, 137, 247])
def test_a_killed_run_reads_unjudged_and_keeps_the_gates_that_finished(rc):
    assert ld.killed(rc)
    finished = {"check:lint": "ok", "check:test-cli": "fail"}
    cycle = ld.judge(TOUCHED, {}, {}, finished, rc)
    assert cycle.unjudged == ("check:ci-account-web", "check:www-build")
    assert cycle.new_red == ("check:test-cli",)
    assert cycle.green == ("check:lint",)
    assert ld.rerun_ids(cycle) == ["check:ci-account-web", "check:www-build"]
    # No report at all: every gate is unjudged and none is red.
    blind = ld.judge(TOUCHED, {}, {}, None, rc)
    assert blind.unjudged == tuple(sorted(TOUCHED))
    assert blind.new_red == ()


def test_a_run_that_was_not_killed_is_not_read_as_killed():
    assert not any(ld.killed(rc) for rc in (0, 1, 2, 124))
    # An unreadable report from a run that exited by itself is still no verdict, never a green.
    cycle = ld.judge(TOUCHED, {}, {}, None, 1)
    assert cycle.unjudged == tuple(sorted(TOUCHED))
    assert cycle.green == ()


def test_the_one_rerun_settles_the_unjudged_gates_and_a_second_kill_leaves_them_unjudged():
    first = ld.judge(TOUCHED, {}, {}, {"check:lint": "ok", "check:test-cli": "ok"}, 247)
    again = ld.judge(
        ld.rerun_ids(first), {}, {}, {"check:ci-account-web": "fail", "check:www-build": "ok"}, 1
    )
    whole = ld.merge(first, again)
    assert whole.unjudged == ()
    assert whole.new_red == ("check:ci-account-web",)
    assert whole.green == ("check:lint", "check:test-cli", "check:www-build")
    killed_twice = ld.merge(first, ld.judge(ld.rerun_ids(first), {}, {}, None, 137))
    assert killed_twice.unjudged == ("check:ci-account-web", "check:www-build")
    assert killed_twice.new_red == ()


# ---------------------------------------------------------------- attribution without a bisect


def test_a_new_red_goes_to_every_lease_whose_paths_select_the_gate():
    by_gate, loose = ld.attribute(
        ("check:lint", "check:www-build", "check:ci-pytest"), (WEB, CLI, WWW), selects
    )
    assert by_gate == {"check:lint": ("s-1", "s-2"), "check:www-build": ("s-3",)}
    assert loose == ("check:ci-pytest",)


def test_settle_withholds_the_red_and_the_unjudged_lease_and_lands_the_rest():
    cycle = ld.Cycle(new_red=("check:test-cli",), unjudged=("check:www-build",))
    out = ld.settle((WEB, CLI, WWW), cycle, selects)
    assert out.landed == ("s-1",)
    assert list(out.red) == ["s-2"]
    assert "check:test-cli" in out.red["s-2"]
    assert list(out.unjudged) == ["s-3"]
    assert "UNJUDGED" in out.unjudged["s-3"]
    assert "red" not in out.unjudged["s-3"].lower()
    # CONTROL: a clean cycle lands all three.
    assert ld.settle((WEB, CLI, WWW), ld.Cycle(), selects).landed == ("s-1", "s-2", "s-3")


def test_a_red_accept_withholds_its_lease_and_a_known_red_withholds_nobody():
    cycle = ld.Cycle(known_red=("check:lint",), open_red=("check:www-build",))
    out = ld.settle((WEB, CLI, WWW), cycle, selects, accept_red={"s-1": "npx vitest run rc=1"})
    assert out.landed == ("s-2", "s-3")
    assert out.red == {"s-1": "accept red: npx vitest run rc=1"}


# ---------------------------------------------------------------- areas and repair briefs


@pytest.mark.parametrize(
    ("gate", "paths", "plans", "area"),
    [
        ("check:ci-account-web", ("private/account/web/src/a.tsx",), ("PLAN-ui.md",), "pkg:private/account"),
        ("check:test-cli", ("packages/cli/src/x.ts", "packages/cli/t.ts"), (), "pkg:packages/cli"),
        # Two packages: the package does not name one area, so the plan does.
        ("check:lint", ("packages/cli/a.ts", "private/account/b.ts"), ("PLAN-ui.md",), "plan:PLAN-ui.md"),
        # Outside any submodule or package, one plan.
        ("check:ci-pytest", (".ci/rediacc_ci/dev/z.py",), ("PLAN-x.md", "PLAN-x.md"), "plan:PLAN-x.md"),
        # No single package and no single plan: the gate-id family.
        ("check:ci-gate-contract", ("scripts/a.ts",), ("PLAN-a.md", "PLAN-b.md"), "family:ci-gate"),
        ("check:lint", (), (), "family:lint"),
        ("quality:i18n-hashes-fresh", ("docs/a.md",), (), "family:i18n-hashes"),
    ],
)  # fmt: skip
def test_area_is_the_package_then_the_plan_then_the_gate_family(gate, paths, plans, area):
    assert ld.area_of(gate, paths, plans) == area


def test_reds_group_by_area_into_one_brief_each():
    areas = ld.group_areas(
        ("check:ci-account-web", "check:test-cli", "check:www-build", "check:ci-pytest"),
        (WEB, CLI, WWW),
        selects,
        findings={"check:test-cli": ("src/x.test.ts::refuses", "src/x.test.ts::accepts")},
    )
    assert [a.name for a in areas] == [
        "family:ci-pytest",
        "pkg:packages/cli",
        "pkg:packages/www",
        "pkg:private/account",
    ]
    cli = areas[1]
    assert cli.gates == ("check:test-cli",)
    assert cli.leases == ("s-2",)
    assert cli.commits == ("bbb2222", "bbb3333")
    assert cli.files == ("packages/cli/src/x.ts",)
    assert cli.rerun == "npm run ci -- --only check:test-cli"
    assert cli.cwd == "."
    text = ld.brief(cli)
    for needle in (
        "pkg:packages/cli",
        "check:test-cli",
        "src/x.test.ts::refuses",
        "s-2",
        "bbb2222",
        "packages/cli/src/x.ts",
        "cwd: .",
        "npm run ci -- --only check:test-cli",
    ):
        assert needle in text, needle
    # A red no lease selects still gets a brief, and says nobody was attributed.
    assert areas[0].leases == ()
    assert "no lease" in ld.brief(areas[0])


def test_two_gates_of_one_package_share_one_area_and_one_rerun_command():
    both = ld.Lease(
        "s-9",
        ("private/account/web/src/pages/a.tsx", "private/account/src/routes/b.ts"),
        ("ddd5555",),
        (),
    )
    areas = ld.group_areas(("check:ci-account-server", "check:ci-account-web"), (both,), selects)
    assert len(areas) == 1
    assert areas[0].name == "pkg:private/account"
    assert areas[0].rerun == "npm run ci -- --only check:ci-account-server,check:ci-account-web"
    assert ld.delta_of(areas) == {
        "check:ci-account-server": "pkg:private/account",
        "check:ci-account-web": "pkg:private/account",
    }


# ---------------------------------------------------------------- the red limit: area blocking


def test_a_later_lease_that_touches_an_open_area_waits_for_its_repair():
    open_delta = {"check:ci-account-web": "pkg:private/account"}
    server = ld.Lease("s-7", ("private/account/src/routes/b.ts",), ("eee",), ())
    held = ld.blocked(
        (server, CLI), open_delta, selects, items={"pkg:private/account": "#ab12cd34"}
    )
    assert list(held) == ["s-7"]
    assert "pkg:private/account" in held["s-7"]
    assert "#ab12cd34" in held["s-7"]
    assert "private/account/src/routes/b.ts" in held["s-7"]
    # CONTROL: with the area repaired, the same lease is not held.
    assert ld.blocked((server, CLI), {}, selects) == {}


def test_a_lease_touching_two_open_areas_names_both_so_the_queue_waits_for_both():
    """Worklist #a43284ad: the line named only the first area, so the queue released the lease when that one closed while the second still held it."""
    lease = ld.Lease("s-6", ("docs/a.md",), (), ("PLAN-ui.md", "PLAN-run.md"))
    open_delta = {"check:lint": "plan:PLAN-ui.md", "check:i18n": "plan:PLAN-run.md"}
    line = ld.blocked((lease,), open_delta, selects)["s-6"]
    assert line.startswith(
        "deferred: lease s-6 touches the open area plan:PLAN-run.md (plan PLAN-run.md)"
    ), line
    assert (
        "; it also touches the open area(s) plan:PLAN-ui.md (plan PLAN-ui.md); the trailer `Land-Repair: plan:PLAN-run.md`"
        in line
    ), line
    assert lq.hold_areas(line[len("deferred: lease s-6 ") :]) == [
        "plan:PLAN-run.md",
        "plan:PLAN-ui.md",
    ]
    # CONTROL: one open area keeps the line as it was, with no `also` clause.
    one = ld.blocked((lease,), {"check:lint": "plan:PLAN-ui.md"}, selects)["s-6"]
    assert "also touches" not in one, one


def test_a_package_area_does_not_hold_a_sibling_whose_name_it_prefixes():
    open_delta = {"check:test-cli": "pkg:packages/cli"}
    sibling = ld.Lease("s-8", ("packages/cli-extra/a.ts",), (), ())
    assert ld.blocked((sibling,), open_delta, selects) == {}


def test_a_plan_area_holds_by_trailer_and_a_family_area_by_the_gate_it_selects():
    by_plan = ld.blocked(
        (ld.Lease("s-4", ("docs/a.md",), (), ("PLAN-ui.md",)), WWW),
        {"check:lint": "plan:PLAN-ui.md"},
        selects,
    )
    assert list(by_plan) == ["s-4"]
    runner = ld.Lease("s-5", ("scripts/ci-runner/run.ts",), (), ())
    by_gate = ld.blocked((runner, WWW), {"check:ci-gate-contract": "family:ci-gate"}, selects)
    assert list(by_gate) == ["s-5"]
    assert "check:ci-gate-contract" in by_gate["s-5"]
    assert "no repair item recorded" in by_gate["s-5"]


REVIEW_GATE = "check:ci-review-resolutions"


def test_a_lease_selecting_only_an_open_record_state_gate_lands_trailer_or_not():
    # Worklist #29d3123a: the review gate's red is open findings, the fixes carry `Fixes-Review:` and select the gate through a shared module, and the limit held them behind the red they fix. `blocked` reads no trailer, so ANY lease that selects only a record-state gate lands (review 47e041c5.3): the lease here carries none.
    open_delta = {REVIEW_GATE: "family:ci-review"}
    fix = ld.Lease("d-558", (".ci/rediacc_ci/proc.py",), ("fff5580",), ())
    assert REVIEW_GATE in selects(fix.paths)
    assert ld.blocked((fix,), open_delta, selects) == {}
    # CONTROL: a lease without the trailer touching another open area of the same marker stays deferred, by the code gate it selects.
    runner = ld.Lease("d-559", ("scripts/ci-runner/run.ts",), (), ())
    both = {**open_delta, "check:ci-gate-contract": "family:ci-gate"}
    held = ld.blocked((fix, runner), both, selects)
    assert list(held) == ["d-559"]
    assert "family:ci-gate" in held["d-559"]
    assert REVIEW_GATE not in held["d-559"]


def test_a_record_state_gate_drops_out_of_an_area_and_a_code_gate_of_it_still_holds():
    # `package.json` selects the review gate and the gate-contract gate; only the second holds.
    lease = ld.Lease("d-514", ("package.json",), (), ())
    mixed = {REVIEW_GATE: "family:ci-x", "check:ci-gate-contract": "family:ci-x"}
    held = ld.blocked((lease,), mixed, selects)
    assert list(held) == ["d-514"]
    assert "gate(s) check:ci-gate-contract)" in held["d-514"]
    assert ld.blocked((lease,), {REVIEW_GATE: "family:ci-x"}, selects) == {}
    # A plan area whose one open gate is the review gate holds no lease of that plan; CONTROL: with a code gate open beside it, the plan trailer holds again.
    planned = ld.Lease("d-560", ("docs/a.md",), (), ("PLAN-ui.md",))
    assert ld.blocked((planned,), {REVIEW_GATE: "plan:PLAN-ui.md"}, selects) == {}
    code = {REVIEW_GATE: "plan:PLAN-ui.md", "check:lint": "plan:PLAN-ui.md"}
    assert list(ld.blocked((planned,), code, selects)) == ["d-560"]
    assert REVIEW_GATE in ld.RECORD_STATE_GATES


# ---------------------------------------------------------------- the green marker


def base_at(sha, known):
    return ld.Base(sha, dict(known), frozenset(), "")


def test_the_marker_advances_to_head_only_with_an_empty_open_delta_and_no_held_lease():
    marker = ld.Marker("m1", {"check:lint": "fail"}, {})
    base = base_at("m1", marker.known)
    after = {**ok("check:test-cli", "check:www-build"), "check:lint": "fail"}
    clean = ld.next_marker(marker, base, "h9", after, areas=(), held=())
    assert clean.sha == "h9"
    assert clean.open_delta == {}
    assert clean.known == {"check:lint": "fail", "check:test-cli": "ok", "check:www-build": "ok"}

    areas = ld.group_areas(("check:test-cli",), (CLI,), selects)
    red = ld.next_marker(marker, base, "h9", {**after, "check:test-cli": "fail"}, areas, held=())
    assert red.sha == "m1"
    assert red.known == marker.known
    assert red.open_delta == {"check:test-cli": "pkg:packages/cli"}

    held = ld.next_marker(marker, base, "h9", after, areas=(), held=("s-3",))
    assert held.sha == "m1"
    assert held.open_delta == {}


def test_a_repaired_gate_leaves_the_open_delta_and_the_marker_then_advances():
    marker = ld.Marker(
        "m1", {}, {"check:test-cli": "pkg:packages/cli", "check:lint": "family:lint"}
    )
    base = base_at("m1", {})
    half = ld.next_marker(marker, base, "h2", {"check:test-cli": "ok"}, areas=(), held=())
    assert half.open_delta == {"check:lint": "family:lint"}
    assert half.sha == "m1"
    # A gate the cycle never judged stays open: silence is not a repair.
    done = ld.next_marker(half, base, "h3", {"check:lint": "ok"}, areas=(), held=())
    assert done.open_delta == {}
    assert done.sha == "h3"


def test_a_stale_cached_status_is_not_carried_into_the_advanced_marker():
    marker = ld.Marker("m1", {"check:lint": "fail", "check:www-build": "ok"}, {})
    base = ld.valid_base(
        marker, walk("h1", "m1"), lambda _sha: ("packages/www/src/y.astro",), selects
    )
    out = ld.next_marker(marker, base, "h2", {"check:lint": "fail"}, areas=(), held=())
    assert out.sha == "h2"
    assert out.known == {"check:lint": "fail"}


# ---- operator ruling #d0255524: declared dependencies and all-or-nothing groups ----

DEFERRED = "deferred in this batch"


def links(*rows):
    return {row[0]: ld.Link(row[0], tuple(row[1]), row[2] if len(row) > 2 else "") for row in rows}


def test_link_of_reads_both_trailers_from_every_commit_of_the_lease():
    messages = [
        "feat: a\n\nPR-TASK: 1\nDepends-On-Lease: s-334\nLand-Group: effort-levels\n",
        "feat: b\n\nDepends-On-Lease: s-335\nDepends-On-Lease: s-334\n",
        "",
    ]
    assert ld.link_of("s-336", messages) == ld.Link("s-336", ("s-334", "s-335"), "effort-levels")
    # Control: a mention in prose is no trailer, and a lease never depends on itself.
    plain = ["docs: x\n\nsee Depends-On-Lease: s-1 in the brief\nDepends-On-Lease: s-9\n"]
    assert ld.link_of("s-9", plain) == ld.Link("s-9")


def test_a_lease_whose_dependency_is_deferred_is_held_with_a_line_naming_it():
    order, held = ld.hold_linked(
        ["s-336"], links(("s-334", ()), ("s-336", ("s-334",))), {"s-334": DEFERRED}
    )
    assert order == []
    assert held["s-336"].startswith("deferred: lease s-336: it depends on lease s-334")
    assert DEFERRED in held["s-336"]


def test_a_lease_whose_dependency_is_unlanded_outside_the_batch_is_held():
    why = "unlanded and not in this batch"
    order, held = ld.hold_linked(
        ["s-336"], links(("s-336", ("s-334",))), {}, pending={"s-334": why}
    )
    assert order == []
    assert "s-334" in held["s-336"]
    assert why in held["s-336"]


def test_control_a_dependency_that_lands_in_the_batch_is_picked_first():
    order, held = ld.hold_linked(
        ["s-336", "s-334", "s-9"], links(("s-334", ()), ("s-336", ("s-334",)), ("s-9", ())), {}
    )
    assert held == {}
    assert order == ["s-334", "s-336", "s-9"]
    # A dependency that is in no batch and holds nothing unlanded has landed already.
    assert ld.hold_linked(["s-336"], links(("s-336", ("s-1",))), {}) == (["s-336"], {})


def test_a_deferral_runs_down_the_chain_of_dependents():
    made = links(("a", ()), ("b", ("a",)), ("c", ("b",)), ("d", ()))
    order, held = ld.hold_linked(["b", "c", "d"], made, {"a": DEFERRED})
    assert order == ["d"]
    assert sorted(held) == ["b", "c"]
    assert "lease b" in held["c"]


def test_one_deferred_member_holds_the_whole_group():
    made = links(("a", (), "g"), ("b", (), "g"), ("c", (), "g"), ("d", ()))
    order, held = ld.hold_linked(["b", "c", "d"], made, {"a": DEFERRED})
    assert order == ["d"]
    assert held["b"].startswith("deferred: lease b: its group g")
    assert "lease a" in held["b"]
    assert "lease a" in held["c"]


def test_a_group_member_outside_the_batch_holds_the_members_in_it():
    made = links(("a", (), "g"), ("d", ()))
    order, held = ld.hold_linked(["a", "d"], made, {}, absent={"g": ("z",)})
    assert order == ["d"]
    assert "lease z" in held["a"]


def test_control_a_whole_group_is_picked_side_by_side():
    made = links(("a", (), "g"), ("x", ()), ("b", (), "g"), ("y", ("b",)))
    order, held = ld.hold_linked(["a", "x", "b", "y"], made, {})
    assert held == {}
    assert order == ["a", "b", "x", "y"], "no other lease is picked between two members"


def test_a_dependency_cycle_holds_every_lease_in_it():
    made = links(("a", ("b",)), ("b", ("a",)), ("c", ()))
    order, held = ld.hold_linked(["a", "b", "c"], made, {})
    assert order == ["c"]
    assert "cycle" in held["a"]
    assert "cycle" in held["b"]


def test_link_block_names_a_dependency_or_a_group_mate_deferred_at_its_pick():
    made = links(("a", (), "g"), ("b", (), "g"), ("c", ("b",)), ("d", ()))
    assert "its group g" in ld.link_block(made["b"], {"a": DEFERRED}, made)
    assert "depends on lease b" in ld.link_block(made["c"], {"b": DEFERRED}, made)
    assert ld.link_block(made["d"], {"a": DEFERRED, "b": DEFERRED}, made) == ""


# ---------------------------------------------------------------- one lease, several areas


def test_a_lease_that_opens_two_areas_gives_briefs_naming_both_and_the_combined_trailer():
    both = ld.Lease("s-9", ("packages/cli/src/x.ts", "packages/www/src/y.astro"), ("ddd",), ())
    areas = ld.group_areas(("check:test-cli", "check:www-build"), (both,), selects)
    assert [a.name for a in areas] == ["pkg:packages/cli", "pkg:packages/www"]
    for area in areas:
        text = ld.brief(area)
        assert "areas opened by the same lease(s): pkg:packages/cli, pkg:packages/www" in text, text
        assert "Land-Repair: pkg:packages/cli" in text.splitlines(), text
        assert "Land-Repair: pkg:packages/www" in text.splitlines(), text


def test_a_single_area_brief_only_gains_its_trailer_line():
    areas = ld.group_areas(("check:test-cli", "check:www-build"), (CLI, WWW), selects)
    # Two leases, one area each: no area names another.
    assert [a.opened for a in areas] == [("pkg:packages/cli",), ("pkg:packages/www",)]
    text = ld.brief(areas[0])
    assert "areas opened" not in text
    assert text.splitlines()[-1] == "repair lease trailer: Land-Repair: pkg:packages/cli"


def test_the_deferral_line_names_the_trailer_that_admits_the_lease():
    server = ld.Lease("s-7", ("private/account/src/routes/b.ts",), ("eee",), ())
    held = ld.blocked((server,), {"check:ci-account-web": "pkg:private/account"}, selects)
    assert "`Land-Repair: pkg:private/account`" in held["s-7"], held


# ---- operator ruling #c5ade565 (c): a repair brief names the writers to resume ----


def test_a_brief_names_the_writers_of_the_leases_its_reds_belong_to():
    first = ld.Lease("s-2", ("packages/cli/src/x.ts",), ("bbb2222",), (), "aw1")
    second = ld.Lease("s-4", ("packages/cli/src/x.ts",), ("bbb4444",), (), "aw2")
    lead = ld.Lease("s-5", ("packages/cli/src/x.ts",), ("bbb5555",), (), "lead")
    areas = ld.group_areas(("check:test-cli",), (first, second, lead, WWW), selects)
    assert areas[0].writers == ("aw1", "aw2")
    assert "writers: aw1, aw2" in ld.brief(areas[0]).splitlines()


def test_control_a_brief_with_no_named_writer_says_so():
    areas = ld.group_areas(("check:test-cli",), (CLI,), selects)
    assert areas[0].writers == ()
    lines = ld.brief(areas[0]).splitlines()
    assert [line for line in lines if line.startswith("writers:")] == [ld.NO_WRITERS_LINE]
    # A red no lease selects names no writer line at all.
    lone = ld.group_areas(("check:ci-pytest",), (CLI,), selects)
    assert not any(line.startswith("writers:") for line in ld.brief(lone[0]).splitlines())


# ---- worklist #8d7d86a5: a gate reading state outside the tree is never carried by the marker ----
#
# `check:ci-review-resolutions` reads `agent/reviews/<branch>/` and the branch name, which its `paths` do not name. The marker cached `ok` for it 260 commits back, the branch then gained open high findings, and the next batch selecting it read the red as NEW, blamed lease d778be9d-514 (only `package.json`) and wrote a repair brief that three resumed writers could not act on.

LOCK_ROWS = [
    {"id": "check:state", "env": {"GITHUB_HEAD_REF": "${{ github.head_ref }}"}},
    {"id": "check:clock"},
    {"id": "check:on-state", "needs": ["check:state"]},
    {"id": "check:on-on-state", "needs": ["check:on-state"]},
    {"id": "build:token", "gate": False, "env": {"TOKEN": "${{ secrets.T }}"}},
    {"id": "check:on-build", "needs": ["build:token"]},
    {"id": "check:plain"},
]


def test_uncached_gates_are_the_env_the_exempt_and_their_verdict_dependents():
    found = ld.uncached_gates(LOCK_ROWS, ["check:clock"])
    assert found == {
        "check:state",
        "check:clock",
        "check:on-state",
        "check:on-on-state",
        "build:token",
    }


def test_control_a_needs_on_a_producer_and_a_plain_gate_stay_carried():
    found = ld.uncached_gates(LOCK_ROWS, ["check:clock"])
    assert "check:on-build" not in found, (
        "the artifact edge of input-hash.ts: a producer passes nothing on"
    )
    assert "check:plain" not in found


def test_an_uncached_gate_is_stale_at_the_marker_and_runs_on_the_pre_pick_tree():
    marker = ld.Marker("m1", {"check:state": "ok", "check:plain": "ok"}, {})
    base = ld.valid_base(
        marker, lambda: iter(("m1",)), lambda _sha: (), lambda _p: (), uncached={"check:state"}
    )
    assert base.known == {"check:plain": "ok"}
    assert base.stale == {"check:state"}
    assert "never carried" in base.why
    assert ld.base_run_ids(("check:state", "check:plain"), base) == ["check:state"]


def test_a_dropped_cache_names_its_own_cause_in_the_base_why():
    """Review 32454e61.1: a cache dropped because the carry rules could not be read is not said to read state outside the tree."""
    marker = ld.Marker("m1", {"check:plain": "ok"}, {})
    base = ld.valid_base(
        marker,
        lambda: iter(("m1",)),
        lambda _sha: (),
        lambda _p: (),
        uncached={"check:plain"},
        uncached_why="are dropped because the carry rules could not be read",
    )
    assert "carry rules could not be read" in base.why, base.why
    assert "outside the tree" not in base.why, base.why


def test_a_red_the_pre_pick_tree_already_had_opens_no_area_once_the_gate_is_not_carried():
    marker = ld.Marker("m1", {"check:state": "ok"}, {})
    lease = ld.Lease("s-514", ("package.json",), ("b5b90b3d14",), (), "aw514")
    base = ld.valid_base(
        marker, lambda: iter(("m1",)), lambda _sha: (), lambda _p: (), uncached={"check:state"}
    )
    base = ld.with_base_run(base, {"check:state": "fail"})
    cycle = ld.judge(("check:state",), base.known, {}, {"check:state": "fail"})
    assert cycle.new_red == ()
    assert cycle.known_red == ("check:state",)
    assert ld.group_areas(cycle.new_red, (lease,), lambda _p: {"check:state"}) == []


def test_control_the_carried_ok_made_the_same_red_new_and_opened_an_area():
    marker = ld.Marker("m1", {"check:state": "ok"}, {})
    lease = ld.Lease("s-514", ("package.json",), ("b5b90b3d14",), (), "aw514")
    base = ld.valid_base(marker, lambda: iter(("m1",)), lambda _sha: (), lambda _p: ())
    assert ld.base_run_ids(("check:state",), base) == [], "the cache answers, nothing runs"
    cycle = ld.judge(("check:state",), base.known, {}, {"check:state": "fail"})
    assert cycle.new_red == ("check:state",)
    areas = ld.group_areas(cycle.new_red, (lease,), lambda _p: {"check:state"})
    assert [a.name for a in areas] == ["family:state"]


def test_a_brief_of_an_uncached_gate_says_a_lease_cannot_rerun_it():
    lease = ld.Lease("s-9", ("package.json",), ("c1",), (), "aw9")
    areas = ld.group_areas(
        ("check:state",), (lease,), lambda _p: {"check:state"}, uncached={"check:state"}
    )
    assert areas[0].outside == ("check:state",)
    assert ld.OUTSIDE_LINE % "check:state" in ld.brief(areas[0]).splitlines()


def test_control_a_brief_of_a_carried_gate_has_no_outside_line():
    areas = ld.group_areas(("check:test-cli",), (CLI,), selects, uncached={"check:state"})
    assert areas[0].outside == ()
    assert not any(line.startswith("outside the tree:") for line in ld.brief(areas[0]).splitlines())


# ---- worklist #a43284ad: a gate read outside the tree keeps no area open ----
#
# `check:ci-cf-inventory` read the live Cloudflare account red after the free-budget worker declared a Durable Object that only bench-eu had deployed; its area plan:PLAN-sma-executor-cost.md deferred every lease selecting it, though no lease could turn it green.

CF = "check:ci-cf-inventory"
CF_OPEN = {CF: "plan:PLAN-sma-executor-cost.md", "check:ci-i18n-hashes": "family:ci-i18n"}


def test_outside_areas_names_only_the_open_rows_of_outside_gates():
    assert ld.outside_areas(CF_OPEN, {CF, "check:not-open"}) == {
        "plan:PLAN-sma-executor-cost.md": [CF]
    }


def test_control_outside_areas_with_no_outside_gate_is_empty():
    assert ld.outside_areas(CF_OPEN, ()) == {}


def test_next_marker_drops_an_open_outside_gate_that_still_reads_red():
    marker = ld.Marker("m1", {}, dict(CF_OPEN))
    after = ld.next_marker(
        marker, ld.Base(), "h2", {CF: "fail", "check:ci-i18n-hashes": "fail"}, outside={CF}
    )
    assert after.open_delta == {"check:ci-i18n-hashes": "family:ci-i18n"}, after
    assert after.sha == "m1", "the in-tree area still open holds the marker"


def test_control_next_marker_keeps_an_open_red_gate_that_is_not_outside():
    marker = ld.Marker("m1", {}, dict(CF_OPEN))
    after = ld.next_marker(marker, ld.Base(), "h2", {CF: "fail", "check:ci-i18n-hashes": "fail"})
    assert after.open_delta == CF_OPEN, after


def test_next_marker_opens_no_area_row_for_a_new_outside_red_and_moves_when_nothing_else_holds():
    lease = ld.Lease("s-9", ("workers/account/wrangler.toml",), ("c1",), ("PLAN-x.md",))
    areas = ld.group_areas((CF,), (lease,), lambda _p: {CF}, uncached={CF})
    assert areas[0].outside == (CF,), "the brief still names it"
    after = ld.next_marker(ld.Marker("m1"), ld.Base(), "h2", {CF: "fail"}, areas, outside={CF})
    assert after == ld.Marker("h2", {CF: "fail"}, {}), after


def test_control_next_marker_opens_the_area_of_a_new_red_that_is_not_outside():
    lease = ld.Lease("s-9", ("workers/account/wrangler.toml",), ("c1",), ("PLAN-x.md",))
    areas = ld.group_areas((CF,), (lease,), lambda _p: {CF})
    after = ld.next_marker(ld.Marker("m1"), ld.Base(), "h2", {CF: "fail"}, areas)
    assert after.open_delta == {CF: "plan:PLAN-x.md"}, after
    assert after.sha == "m1"


# ---- the coordinator's narrowing of #a43284ad: only outside state releases a gate ----

KIND_ROWS = [
    {"id": "check:cf", "env": {"CLOUDFLARE_API_TOKEN": "x"}},
    {"id": "check:net"},
    {"id": "check:clock"},
    {"id": "check:hist"},
    {"id": "check:ci-pytest"},
    {"id": "check:ci-no-rclone-embedded", "env": {"RCLONE_GATE_REQUIRE_BINARIES": "1"}},
    {"id": "check:ci-renet"},
    {"id": "build:www", "env": {"GITHUB_TOKEN": "x"}},
    {"id": "check:on-cf", "needs": ["check:cf"]},
    {"id": "check:on-pytest", "needs": ["check:ci-pytest"]},
    {"id": "check:on-renet", "needs": ["check:ci-renet"]},
    {"id": "build:net", "gate": False, "env": {"T": "x"}},
    {"id": "check:on-build", "needs": ["build:net"]},
    {"id": "check:plain"},
]
KINDS = {
    "check:net": "network",
    "check:clock": "clock",
    "check:hist": "history",
    "check:ci-pytest": "cache",
    "check:ci-no-rclone-embedded": "cache",
    "check:ci-renet": "network",
}


def test_outside_state_gates_are_env_and_network_clock_history_kinds_and_their_dependents():
    assert ld.outside_state_gates(KIND_ROWS, KINDS) == {
        "check:cf",
        "check:net",
        "check:clock",
        "check:hist",
        "check:on-cf",
        "build:net",
    }


def test_control_cache_kinds_and_code_verdict_gates_stay_in_tree_where_uncached_holds_them():
    found = ld.outside_state_gates(KIND_ROWS, KINDS)
    held = {"check:ci-pytest", "check:ci-no-rclone-embedded", "check:ci-renet", "build:www"}
    assert not found & held, "an env entry on a cache-kind gate, a code-verdict gate: both hold"
    assert not found & {"check:on-pytest", "check:on-renet", "check:on-build"}
    assert held <= ld.uncached_gates(KIND_ROWS, list(KINDS)), "the cache rule is unchanged"
    assert {
        "check:ci-renet",
        "check:ci-lockfile",
        "check:ci-account-portal",
    } <= ld.CODE_VERDICT_GATES


HISTORY_CODE = (
    "check:ci-runner-selftest",
    "check:ci-guard-mutations",
    "check:ci-guard-mention-anchoring",
    "check:ci-paths-origin",
    "check:ci-renet-types",
    "check:ci-commit-citations",
    "check:ci-gate-paths-honest",
)
HISTORY_RECORD = ("check:ci-plan-boxes", "check:ci-pr-task-trailers", "check:ci-review-resolutions")


def test_history_gates_whose_red_a_lease_writes_hold_and_record_only_ones_are_released():
    rows = [{"id": g} for g in HISTORY_CODE + HISTORY_RECORD]
    found = ld.outside_state_gates(rows, dict.fromkeys(HISTORY_CODE + HISTORY_RECORD, "history"))
    assert found == set(HISTORY_RECORD), found


# ---- the base pair (operator task 2026-12-07, worklist #a43284ad) ----
#
# The green pair (`sha`, `known`) moves only on a batch that leaves nothing open. With areas open for days, the marker 5c61240cf623 fell past WALK_LIMIT first-parent commits, `valid_base` dropped the whole cache, and 61% of the landing gate runs were pre-pick base runs re-reading what the batch before had just read. Every batch now writes its base reading at the commit it was read at (`base_sha`, `base_known`), and `valid_base` reads that newer pair under the same staleness rule.

FAR = "far-green"  # a green marker sha no walk reaches


def held_marker(base_known, base_sha="b1", **kw):
    """A marker whose green pair is out of reach and whose base pair is at `base_sha`."""
    return ld.Marker(FAR, {}, {"check:x": "family:x"}, base_sha, dict(base_known), **kw)


def test_a_carried_green_that_goes_red_after_the_picks_is_new_and_blamed_on_its_lease():
    marker = held_marker(ok("check:test-cli"))
    base = ld.valid_base(marker, walk("h1", "b1"), lambda _sha: ("docs/a.md",), selects)
    assert base.known == ok("check:test-cli"), "carried from the base pair"
    assert ld.base_run_ids(("check:test-cli",), base) == [], "a carried status runs no base"
    cycle = ld.judge(("check:test-cli",), base.known, marker.open_delta, {"check:test-cli": "fail"})
    assert cycle.new_red == ("check:test-cli",)
    outcome = ld.settle((CLI, WWW), cycle, selects)
    assert dict(outcome.red) == {"s-2": "new red: check:test-cli"}
    assert outcome.landed == ("s-3",)


def test_a_carried_gate_whose_inputs_changed_since_the_base_sha_is_stale_and_runs():
    asked = []

    def diff(sha):
        asked.append(sha)
        return ("packages/cli/src/x.ts",)

    marker = held_marker(ok("check:test-cli", "check:www-build"))
    base = ld.valid_base(marker, walk("h2", "h1", "b1"), diff, selects)
    assert asked == ["b1"], "staleness is read from the base pair's own sha"
    assert base.stale == frozenset({"check:test-cli"})
    assert base.known == ok("check:www-build"), "control: the untouched carried gate stays"
    assert ld.base_run_ids(("check:test-cli", "check:www-build"), base) == ["check:test-cli"]


def test_a_carried_red_whose_inputs_are_touched_is_read_again_on_the_base():
    marker = held_marker({"check:test-cli": "fail"})
    base = ld.valid_base(marker, walk("h1", "b1"), lambda _sha: ("packages/cli/src/x.ts",), selects)
    assert ld.base_run_ids(("check:test-cli",), base) == ["check:test-cli"]
    base = ld.with_base_run(base, ok("check:test-cli"))
    cycle = ld.judge(("check:test-cli",), base.known, {}, {"check:test-cli": "fail"})
    assert cycle.new_red == ("check:test-cli",), "the fresh green reading, not the carried red"


def test_control_an_untouched_carried_red_stays_known_red():
    marker = held_marker({"check:test-cli": "fail"})
    base = ld.valid_base(marker, walk("h1", "b1"), lambda _sha: ("docs/a.md",), selects)
    cycle = ld.judge(("check:test-cli",), base.known, {}, {"check:test-cli": "fail"})
    assert (cycle.known_red, cycle.new_red) == (("check:test-cli",), ())


def test_a_killed_blind_or_verdictless_reading_is_not_persisted():
    base = ld.Base("b1", {"g:a": "ok", "g:b": "fail", "g:c": "ok", "g:d": "blocked"})
    at, known = ld.base_reading(base, "h1", dropped={"g:c"})
    assert at == "h1"
    assert known == {"g:a": "ok", "g:b": "fail"}, "g:c dropped, a blocked status never kept"


def test_control_every_red_or_green_reading_is_persisted_when_nothing_is_dropped():
    base = ld.Base("b1", {"g:a": "ok", "g:b": "fail"})
    assert ld.base_reading(base, "h1") == ("h1", {"g:a": "ok", "g:b": "fail"})


def test_an_outside_state_gate_is_never_carried_nor_persisted():
    marker = held_marker(ok("check:ci-review-resolutions", "check:lint"))
    never = frozenset({"check:ci-review-resolutions"})
    base = ld.valid_base(marker, walk("b1"), None, selects, uncached=never)
    assert base.known == ok("check:lint")
    assert "check:ci-review-resolutions" in base.stale
    assert ld.base_run_ids(("check:ci-review-resolutions",), base) == [
        "check:ci-review-resolutions"
    ]
    full = ld.with_base_run(base, ok("check:ci-review-resolutions"))
    assert ld.base_reading(full, "b1", never=never) == ("b1", ok("check:lint"))


def test_valid_base_reads_the_base_pair_over_an_unreachable_green_pair():
    marker = held_marker(ok("check:lint"))
    assert ld.valid_base(marker, walk("b1"), None, selects).known == ok("check:lint")
    no_pair = marker._replace(base_sha="", base_known={})
    assert ld.valid_base(no_pair, walk("b1"), None, selects).known == {}, (
        "control: without the base pair the far green marker drops the cache"
    )


def test_next_marker_writes_the_base_pair_while_held_and_clears_it_when_the_green_pair_moves():
    marker = held_marker(ok("check:lint"))
    reading = ("h1", ok("check:lint", "check:test-cli"))
    held = ld.next_marker(marker, ld.Base(), "h2", {}, held=("s-1",), reading=reading)
    assert (held.sha, held.base_sha, dict(held.base_known)) == (FAR, "h1", reading[1])
    assert held.open_delta == marker.open_delta
    kept = ld.next_marker(marker, ld.Base(), "h2", {}, held=("s-1",))
    assert (kept.base_sha, dict(kept.base_known)) == ("b1", ok("check:lint")), (
        "control: no reading keeps the marker's own pair"
    )
    green = ld.next_marker(marker, ld.Base(), "h2", ok("check:x"), reading=reading)
    assert (green.sha, green.base_sha, dict(green.base_known)) == ("h2", "", {})


def test_the_base_pair_round_trips_and_a_mis_shaped_pair_is_none():
    marker = held_marker(ok("check:lint"))
    assert ld.parse_marker(ld.render_marker(marker)) == marker
    doc = json.loads(ld.render_marker(marker))
    doc["base_known"] = ["not", "a", "map"]
    parsed = ld.parse_marker(json.dumps(doc))
    assert (parsed.base_sha, parsed.base_known, parsed.sha) == ("", {}, FAR)


def test_an_iteration_1_marker_with_path_doubt_reads_and_the_field_is_not_written_back():
    doc = json.loads(ld.render_marker(held_marker(ok("check:lint"))))
    assert "path_doubt" not in doc
    doc["path_doubt"] = ["check:ci-gate-paths-honest", "check:ci-paths-origin"]
    parsed = ld.parse_marker(json.dumps(doc))
    assert parsed == held_marker(ok("check:lint")), "the old field neither breaks nor gates a read"
    assert "path_doubt" not in json.loads(ld.render_marker(parsed))


# ---------------------------------------------------------------- the carry is per gate: trace receipts (operator faster-checks task, iteration 2)


def test_a_cached_gate_with_no_matching_receipt_is_not_carried():
    marker = held_marker(ok("check:lint", "check:test-cli", "check:env"))
    never = frozenset({"check:env"})
    carried, why = ld.unreceipted(marker, never, frozenset({"check:lint"}))
    assert carried == frozenset({"check:env", "check:test-cli"})
    assert "(1)" in why, why
    assert "no trace receipt" in why, why
    base = ld.valid_base(marker, walk("b1"), None, selects, uncached=carried, uncached_why=why)
    assert base.known == ok("check:lint")
    assert ld.base_run_ids(("check:lint", "check:test-cli"), base) == ["check:test-cli"], (
        "the touched gate with no receipt runs on the base"
    )


def test_control_every_gate_receipted_carries_all_but_the_uncached():
    marker = held_marker(ok("check:lint", "check:test-cli", "check:env"))
    never = frozenset({"check:env"})
    carried, _why = ld.unreceipted(marker, never, frozenset({"check:lint", "check:test-cli"}))
    assert carried == never
    base = ld.valid_base(marker, walk("b1"), None, selects, uncached=carried)
    assert base.known == ok("check:lint", "check:test-cli")


def test_unreadable_receipts_carry_nothing():
    marker = held_marker(ok("check:lint"))
    carried, why = ld.unreceipted(marker, frozenset({"check:env"}), None)
    assert carried == frozenset({"check:lint", "check:env"})
    assert "could not be read" in why
    assert ld.valid_base(marker, walk("b1"), None, selects, uncached=carried).known == {}


def test_a_red_estate_path_checker_no_longer_gates_a_receipted_gate():
    marker = held_marker(
        {"check:lint": "ok", "check:ci-gate-paths-honest": "fail", "check:ci-paths-origin": "fail"}
    )
    carried, _why = ld.unreceipted(marker, frozenset(), frozenset({"check:lint"}))
    base = ld.valid_base(marker, walk("b1"), None, selects, uncached=carried)
    assert base.known == ok("check:lint"), (
        "the two whole-estate checkers read red and the receipted gate is still carried"
    )


def test_a_reading_of_a_gate_with_no_receipt_is_still_persisted():
    base = ld.Base("b1", ok("check:lint", "check:test-cli"))
    assert ld.base_reading(base, "b1", never=frozenset({"check:env"})) == (
        "b1",
        ok("check:lint", "check:test-cli"),
    ), "only the uncached gates are never persisted; the receipt is checked when the pair is read"


# ---------------------------------------------------------------- global inputs: own selection (worklist #3badcf51)

# The runner's selection of a global input names every scoped gate (input-hash.ts GLOBAL_INPUTS); a lease registering its own gate edits `gates.lock.json` and so selected the open `check:ci-swallowed-failures` of another lease's red.
LOCK = "scripts/ci-runner/gates.lock.json"
SWALLOWED = "check:ci-swallowed-failures"
HOOK = ".claude/hooks/stop/wl_checks.py"
GLOBAL_SELECT = {
    LOCK: {SWALLOWED, "check:ci-gate-contract", "check:lint"},
    HOOK: {SWALLOWED},
    "docs/a.md": {"check:docs-proof"},
}
# The lock rows' declared paths: only the gate-contract gate declares the lock itself.
DECLARED = {"check:ci-gate-contract": (LOCK,), SWALLOWED: (".claude/hooks/**",)}


def global_selects(paths):
    out = set()
    for path in paths:
        out |= GLOBAL_SELECT.get(path, set())
    return out


def is_global(path):
    return path.startswith("scripts/ci-runner/")


def declares(path):
    return [g for g, globs in DECLARED.items() if path in globs]


OWN = ld.own_selects(global_selects, is_global, declares)


def test_own_selection_keeps_a_global_input_only_for_the_gates_that_declare_it():
    assert set(global_selects((LOCK,))) >= {SWALLOWED, "check:lint"}
    assert set(OWN((LOCK,))) == {"check:ci-gate-contract"}
    # CONTROL: a path that is no global input reaches the runner's selection unchanged.
    assert set(OWN((HOOK, "docs/a.md"))) == {SWALLOWED, "check:docs-proof"}
    assert set(OWN((LOCK, HOOK))) == {"check:ci-gate-contract", SWALLOWED}


def test_a_lease_editing_only_a_global_input_waits_behind_no_area_its_gate_does_not_declare():
    open_delta = {SWALLOWED: "family:ci-swallowed"}
    register = ld.Lease("d-532", (LOCK, "docs/a.md"), ("aaa5320",), ())
    # The defect: the runner's selection holds it behind a red no edit of it could end.
    assert list(ld.blocked((register,), open_delta, global_selects)) == ["d-532"]
    assert ld.blocked((register,), open_delta, OWN) == {}
    # CONTROL: a lease whose own path selects the open gate still waits.
    hook = ld.Lease("d-1010", (HOOK,), ("bbb1010",), ())
    assert list(ld.blocked((register, hook), open_delta, OWN)) == ["d-1010"]
    # CONTROL: an open gate that declares the global input itself still holds the lease editing it.
    held = ld.blocked((register,), {"check:ci-gate-contract": "family:ci-gate"}, OWN)
    assert list(held) == ["d-532"]


def test_a_new_red_goes_to_the_lease_whose_own_path_selects_it_and_falls_back_to_the_global_one():
    register = ld.Lease("d-532", (LOCK,), ("aaa5320",), ())
    hook = ld.Lease("d-1010", (HOOK,), ("bbb1010",), ())
    cycle = ld.Cycle(new_red=(SWALLOWED,))
    outcome = ld.settle((register, hook), cycle, global_selects, own=OWN)
    assert list(outcome.red) == ["d-1010"]
    assert outcome.landed == ("d-532",)
    areas = ld.group_areas(cycle.new_red, (register, hook), global_selects, own=OWN)
    assert [(a.leases, a.files) for a in areas] == [(("d-1010",), (HOOK,))]
    # CONTROL: with no lease whose own path selects the red, the lease reaching it through the global input owns it, so a red is never left unowned by the narrowing.
    alone = ld.settle((register,), cycle, global_selects, own=OWN)
    assert list(alone.red) == ["d-532"]
    lone = ld.group_areas(cycle.new_red, (register,), global_selects, own=OWN)
    assert [(a.leases, a.files) for a in lone] == [(("d-532",), (LOCK,))]
    # CONTROL: with no `own`, the old blame (every selecting lease) stands.
    both = ld.settle((register, hook), cycle, global_selects)
    assert sorted(both.red) == ["d-1010", "d-532"]


def test_a_global_input_only_lease_is_not_held_unjudged_behind_a_gate_that_does_not_declare_it():
    # a5fe0135.1: `settle` read the unjudged hold from the full selection, so the lock edit waited on every unjudged gate.
    register = ld.Lease("d-532", (LOCK,), ("aaa5320",), ())
    cycle = ld.Cycle(unjudged=(SWALLOWED,))
    assert list(ld.settle((register,), cycle, global_selects).unjudged) == ["d-532"], (
        "the old reading"
    )
    outcome = ld.settle((register,), cycle, global_selects, own=OWN)
    assert outcome.landed == ("d-532",)
    assert outcome.unjudged == {}
    # CONTROL: an unjudged gate that declares the global input still holds it.
    declared = ld.settle(
        (register,), ld.Cycle(unjudged=("check:ci-gate-contract",)), global_selects, own=OWN
    )
    assert list(declared.unjudged) == ["d-532"]
    # CONTROL: a lease whose own path selects the unjudged gate is held.
    hook = ld.Lease("d-1010", (HOOK,), ("bbb1010",), ())
    assert list(ld.settle((hook,), cycle, global_selects, own=OWN).unjudged) == ["d-1010"]


def test_the_loosening_counts_what_a_global_input_lease_adds_to_an_undeclaring_gate_as_already_open():
    # a5fe0135.2, the disclosed cost of `own_selects`: the lease lands beside an open gate it does not declare, and a red it adds to that gate is not blamed on it.
    register = ld.Lease("d-532", (LOCK,), ("aaa5320",), ())
    open_delta = {SWALLOWED: "family:ci-swallowed"}
    cycle = ld.Cycle(open_red=(SWALLOWED,))
    assert ld.blocked((register,), open_delta, OWN) == {}
    assert ld.settle((register,), cycle, global_selects, own=OWN).landed == ("d-532",)
    # CONTROL: the same open red held against a lease whose own path selects it.
    hook = ld.Lease("d-1010", (HOOK,), ("bbb1010",), ())
    assert list(ld.blocked((hook,), open_delta, OWN)) == ["d-1010"]
