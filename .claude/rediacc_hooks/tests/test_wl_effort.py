"""The effort level through the real Stop hook (agent/plans/PLAN-stop-hook-effort.md boxes E3 and E4; two levels by operator ruling ASKED:2026-12-04, item #57610e77).

E3: one key of each family is driven through both levels, `on` (an `on` row blocks, an `advise` row rides the advisory digest) and `off` (the FLOOR alone), and the FLOOR blocks at `off`. No level turns a block into an advisory: the mark of a row does (`advise`, operator ruling 2026-12-18; its own suite is test_wl_effort_advise.py). `quiet`, `smart`, `high` and `low` are retired as level names, and a QUEUE.md naming one runs as `on`. The table verdicts are read from the real table.

THE STAFFING FLOOR: `ready-unstaffed` is a FLOOR key, so ready work with no writer or runner blocks at `on` and at `off`; only a pause (effort `off` with a `pause:` note), the landing tree, the merge phase and a roster that cannot count stand it down. Its segment-level controls (the survey worlds) are in .claude/hooks/stop/test-wl_writersnow-refill.py.

E4: `--focus` is gone (an unknown verb, exit 2), and so is its successor, the phase verb (agent/plans/PLAN-simple-two-tree-loop.md B10): a wind-down phase event left in the append-only store parks nothing.
"""

from __future__ import annotations

import json
import time

import pytest

from rediacc_hooks.tests import wlfix

E = wlfix.import_wl("wl_effort")
FLOOR = wlfix.import_wl("wl_floor")
K = wlfix.import_wl("wl_checks")
M = wlfix.import_wl("worklist_messages")
LEVELS = ("off", "proof", "on")
PAUSE = "pause: an operator restart"


@pytest.fixture
def world(tmp_path):
    fixture = wlfix.Fixture(tmp_path / "hookfix")
    fixture.setup()
    return fixture


def blocked_keys(fx) -> set[str]:
    """Every key the newest blocked stop led with or named, from `.blocklog-<me8>.jsonl`; empty when the stop allowed. Each read clears the log, so the next stop starts from nothing."""
    keys: set[str] = set()
    for path in fx.base.rglob("*blocklog-*.jsonl"):
        rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
        if rows:
            keys |= {rows[-1]["key"], *rows[-1].get("named", [])}
        path.unlink()
    return keys


# ---- the dial -----------------------------------------------------------------------------------


def test_the_dial_has_three_levels_and_on_is_the_fail_safe():
    assert E.LEVELS == LEVELS
    assert E.FAILSAFE == "on"
    assert (E.BLOCK, E.ADVISE, E.OFF) == ("block", "advise", "off")
    table = E.load()[0]
    assert table["levels"] == list(LEVELS)
    assert set(table["bundles"]) == set(LEVELS)
    assert table["bundles"]["on"]["judge"] == "full"
    assert table["bundles"]["off"]["judge"] == "off"
    # `proof` asks for nothing, so it judges and hints at nothing.
    assert table["bundles"]["proof"] == table["bundles"]["off"]


@pytest.mark.parametrize("retired", ["smart", "high", "low", "quiet"])
def test_a_retired_name_is_no_level_and_nothing_reads_it_as_one(retired):
    assert retired in E.RETIRED
    assert retired not in E.LEVELS
    assert not hasattr(E, "stored")


def test_paused_needs_the_off_level_and_a_pause_note_with_a_reason():
    assert E.paused("off", PAUSE)
    assert not E.paused("off", None)
    assert not E.paused("off", "the operator said so")
    assert not E.paused("off", "pause:")
    assert not E.paused("on", PAUSE)


def test_a_level_that_starts_nothing_is_a_pause_or_proof():
    """Ruling ASKED:2026-12-22T09:54Z: at `proof` the hook asks for no writer and no runner; the proofs start by themselves."""
    assert E.starts_nothing("proof", None)
    assert E.starts_nothing("off", PAUSE)
    assert not E.starts_nothing("off", None)
    assert not E.starts_nothing("on", None)
    # The one demand left at `proof` is the hand-run checks (operator order 2026-12-23).
    assert E.asks_for_drills("proof")
    assert not any(E.asks_for_drills(level) for level in ("on", "off", None))
    # `proof` is no pause: the hook still runs and the FLOOR still blocks.
    assert not E.paused("proof", PAUSE)


# ---- the table, one key per family --------------------------------------------------------------

# (family, key, verdict at off and proof, on)
FAMILIES = [
    ("floor", "ci-red", ("block", "block")),
    ("staffing-floor", "ready-unstaffed", ("block", "block")),
    ("mission", "open-items", ("off", "advise")),
    ("owed", "bg-report", ("off", "block")),
    ("integrity", "completion", ("off", "block")),
    ("report", "no-remaining", ("off", "block")),
    ("hygiene", "plan-drift", ("off", "block")),
    ("cadence", "writers-now-due", ("off", "block")),
]


@pytest.mark.parametrize(("family", "key", "want"), FAMILIES, ids=[f[0] for f in FAMILIES])
def test_one_key_per_family_through_both_levels(family, key, want):
    del family
    assert tuple(E.verdict(key, level) for level in LEVELS) == (want[0], *want)
    # A `:<subject>` suffix is the same check class.
    assert E.verdict(key + ":x", "on") == want[1]


def test_only_an_advise_row_advises_and_only_at_on():
    """Every key of the shipped table blocks, advises or is off; the advisories are exactly the `advise` rows at `on`, and `off` has none."""
    table = E.load()[0]
    got = {E.verdict(key, level, table) for key in table["checks"] for level in LEVELS}
    assert got == {E.BLOCK, E.ADVISE, E.OFF}
    advised = {key for key in table["checks"] if E.verdict(key, "on", table) == E.ADVISE}
    assert advised == {k for k, row in table["checks"].items() if row == {"block": "advise"}}
    assert advised
    assert not [key for key in table["checks"] if E.verdict(key, "off", table) == E.ADVISE]


def test_a_none_row_is_off_at_every_level_and_never_shown():
    planted = {"checks": {"plan-drift": {"block": "none"}, "agent-hint": {"block": "none"}}}
    assert [E.verdict("plan-drift", lv, planted) for lv in LEVELS] == ["off", "off", "off"]
    assert [E.advises("agent-hint", lv, planted) for lv in LEVELS] == [False, False, False]
    # CONTROL: the same keys as `on` rows block and show at `on`.
    planted = {"checks": {"plan-drift": {"block": "on"}, "agent-hint": {"block": "on"}}}
    assert [E.verdict("plan-drift", lv, planted) for lv in LEVELS] == ["off", "off", "block"]
    assert [E.advises("agent-hint", lv, planted) for lv in LEVELS] == [False, False, True]


def test_the_floor_blocks_at_off_whatever_the_table_says():
    planted = {"checks": {k: {"block": "none"} for k in FLOOR.FLOOR}}
    for key in FLOOR.FLOOR:
        assert E.verdict(key, "off", planted) == "block", key
    assert "ready-unstaffed" in FLOOR.FLOOR
    # STATE.md joins the floor only while compaction is due.
    assert E.verdict("agent-state", "off") == "off"
    assert E.verdict("agent-state", "off", compaction_due=True) == "block"


def test_an_unreadable_table_an_unlisted_key_a_malformed_row_or_an_unknown_level_blocks():
    assert E.verdict("open-items", "off", {"checks": {}}) == "block"
    assert E.verdict("anything", "off", None) == "block"  # the real table: unlisted
    assert E.advises("anything-new", "off") is True
    # A row of the retired three-level dial is malformed now, and a level the dial retired is unknown: both block rather than quiet the hook.
    old_row = {"checks": {"open-items": {"block": "high", "advise": "smart"}}}
    assert E.verdict("open-items", "off", old_row) == "block"
    assert E.verdict("open-items", "smart") == "block"
    assert E.verdict("open-items", "quiet") == "block"


def test_advisory_keys_are_shown_at_on_and_hidden_at_off():
    # A key the tuner never demotes, so the live table keeps it `on`.
    assert [E.advises("commit-remind", lv) for lv in LEVELS] == [False, False, True]
    assert [E.advises("ci-report:pr-review", lv) for lv in LEVELS] == [False, False, True]
    assert E.advises("unread-reports", "off") is True  # a FLOOR key is shown at every level too
    assert E.advises("commit-remind", None) is True  # no stop in progress: everything passes


def test_the_table_rule_takes_the_four_row_values_and_refuses_the_rest():
    table = E.load()[0]
    blocking, advisory = E.produced_keys()
    assert E.table_problems(table, blocking, advisory) == []
    assert "ready-unstaffed" in blocking

    def problems(key, row):
        planted = {**table, "checks": {**table["checks"], key: row}}
        return "\n".join(E.table_problems(planted, blocking, advisory))

    assert problems("open-items", {"block": "none"}) == ""
    assert problems("open-items", {"block": "on"}) == ""
    assert problems("open-items", {"block": "advise"}) == ""
    assert 'open-items: expected {"block": "on|advise|none"}' in problems(
        "open-items", {"block": "high"}
    )
    assert 'open-items: expected {"block": "on|advise|none"}' in problems(
        "open-items", {"block": "on", "advise": "on"}
    )
    assert "open-items is marked floor but is not in wl_floor.FLOOR" in problems(
        "open-items", {"block": "floor"}
    )
    assert "ready-unstaffed is a FLOOR key" in problems("ready-unstaffed", {"block": "on"})
    assert "ready-unstaffed is a FLOOR key" in problems("ready-unstaffed", "floor")


LOOP_SRC = """
PAIRS = (("a", "alpha-key"), ("b", "beta-key"))


def f(outq_add, xs):
    for field, key in PAIRS:
        %s
"""


def _scan(tmp_path, body):
    (tmp_path / "wl_x.py").write_text(LOOP_SRC % body, encoding="utf-8")
    return E.produced_keys(tmp_path)


def test_a_key_loop_variable_is_counted_through_an_inner_loop(tmp_path):
    """Review 1af43f7f.1: an inner `for x in xs:` between the pair loop and `outq_add` must not hide the keys."""
    direct = "outq_add(1, 2, 3, key)"
    nested = "for x in xs:\n            outq_add(1, 2, 3, key)"
    assert _scan(tmp_path, direct)[1] == {"alpha-key", "beta-key"}
    assert _scan(tmp_path, nested)[1] == {"alpha-key", "beta-key"}


def test_an_inner_loop_that_rebinds_the_key_variable_hides_the_pair_keys(tmp_path):
    """Review bef13cdd.1-.3: `for key in xs:` nearer than the PAIRS loop binds `key`, so the call is not credited with the PAIRS keys."""
    shadow = "for key in xs:\n            outq_add(1, 2, 3, key)"
    assert _scan(tmp_path, shadow)[1] == set()


def test_control_an_inner_loop_over_another_name_keeps_the_pair_keys(tmp_path):
    """Silent control for the rebind rule: an inner loop binding a different name leaves `key` to the PAIRS loop."""
    inner = "for other in xs:\n            outq_add(1, 2, 3, key)"
    assert _scan(tmp_path, inner)[1] == {"alpha-key", "beta-key"}


def test_control_a_loop_variable_no_enclosing_loop_binds_yields_no_keys(tmp_path):
    """Silent control: a name that no enclosing `for` binds is still read as nothing."""
    assert _scan(tmp_path, "for x in xs:\n            outq_add(1, 2, 3, x)")[1] == set()


def test_level_keys_sorts_blocking_checks_and_advisories():
    rows = E.level_keys(E.load()[0], "off")
    assert sorted(rows) == ["advise", "block", "hidden", "off", "shown"]
    assert set(rows["block"]) == set(FLOOR.FLOOR)
    assert rows["advise"] == []
    assert "open-items" in rows["off"]
    assert "completion" in rows["off"]
    assert "commit-remind" in rows["hidden"]
    at_on = E.level_keys(E.load()[0], "on")
    none_rows = {k for k, row in E.load()[0]["checks"].items() if row == {"block": "none"}}
    assert set(at_on["off"]) | set(at_on["hidden"]) == none_rows
    assert "completion" in at_on["block"]
    assert "open-items" in at_on["advise"]
    assert "commit-remind" in at_on["shown"]


# ---- the staffing floor's own reading ------------------------------------------------------------

TARGET = {"target": "bench", "startable": 3, "needs": {}, "state": "unstaffed", "note": ""}
CLUSTER = {"id": "CL-A", "sigs": ["a1a1a1a1"], "head": "plan-a A1", "files": "a.py"}


def cap(**kw):
    base = {
        "read": True,
        "live": 2,
        "free": [dict(CLUSTER)],
        "targets": [dict(TARGET)],
        "mem_room": None,
        "round": "feedf00d",
        "survey": "/tmp/survey.md",
    }
    return {**base, **kw}


def test_ready_unstaffed_names_the_unstaffed_target_and_the_free_cluster():
    assert K.ready_unstaffed(cap()) == {"clusters": ["CL-A"], "targets": ["bench"], "lanes": []}
    text = K.staffing_text(cap(), "deadbeef")
    assert text.startswith("READY WORK UNSTAFFED (blocks at effort `on`)")
    assert "effort=off -- pause: <why>" in text
    assert "CL-A" in text
    assert "bench" in text


@pytest.mark.parametrize(
    ("label", "kw", "want"),
    [
        ("a staffed target", {"targets": [{**TARGET, "state": "staffed"}], "free": []}, ([], [])),
        ("a held target", {"targets": [{**TARGET, "state": "held"}], "free": []}, ([], [])),
        (
            "a target with no startable box",
            {"targets": [{**TARGET, "startable": 0}], "free": []},
            ([], []),
        ),
        ("no memory room", {"targets": [], "mem_room": 0}, ([], [])),
        ("memory room for one", {"targets": [], "mem_room": 1}, (["CL-A"], [])),
        ("a blind roster", {"live": None}, ([], [])),
        ("no model", None, ([], [])),
    ],
)
def test_ready_unstaffed_stand_downs(label, kw, want):
    got = K.ready_unstaffed(None if kw is None else cap(**kw))
    assert (got["clusters"], got["targets"]) == want, label


def test_regression_three_released_holds_block_and_the_text_names_the_three_items():
    """The 2026-12-04 shape: three targets held on a lease that has landed. Each hold reads `released`, which counts as unstaffed, and the order names each hold's item."""
    released = [
        {
            "target": target,
            "startable": 5,
            "needs": {},
            "state": "released",
            "note": "#%s: until lease:320 landed, hold released" % item,
        }
        for target, item in (("bench", "aa11aa11"), ("hostinger", "bb22bb22"), ("vm", "cc33cc33"))
    ]
    model = cap(free=[], targets=released)
    assert K.ready_unstaffed(model) == {
        "clusters": [],
        "targets": ["bench", "hostinger", "vm"],
        "lanes": [],
    }
    text = K.staffing_text(model, "deadbeef")
    for item in ("aa11aa11", "bb22bb22", "cc33cc33"):
        assert item in text, text
    # CONTROL: the same three still held order nothing.
    held = [{**t, "state": "held"} for t in released]
    assert K.ready_unstaffed(cap(free=[], targets=held)) == {
        "clusters": [],
        "targets": [],
        "lanes": [],
    }


def test_at_proof_only_the_hand_run_checks_are_asked_for():
    """Operator order 2026-12-23: the hand-run checks of landed work are asked for at `proof` too; a code cluster and the proof cycle's own boxes are not."""
    drills = [{**TARGET, "drill": 2}, {**TARGET, "target": "vm", "drill": 0}]
    got = K.staffing_demand(cap(targets=drills), "proof", None, "deadbeef")
    assert got is not None
    assert got["subject"] == ["drill:bench"]
    assert got["targets"] is True
    assert "/r-drill bench" in got["text"]
    assert "CL-A" not in got["text"]
    # CONTROL: no hand-run check, a blind roster and no model ask nothing at `proof`.
    assert K.staffing_demand(cap(targets=[drills[1]]), "proof", None, "deadbeef") is None
    assert K.staffing_demand(cap(targets=drills, live=None), "proof", None, "deadbeef") is None
    assert K.staffing_demand(None, "proof", None, "deadbeef") is None


def test_control_on_asks_for_everything_and_a_pause_for_nothing():
    model = cap(targets=[{**TARGET, "drill": 2}])
    got = K.staffing_demand(model, "on", None, "deadbeef")
    assert got is not None
    assert got["subject"] == ["target:bench", "cluster:CL-A"]
    assert K.staffing_demand(model, "off", PAUSE, "deadbeef") is None


def test_a_live_full_check_leaves_the_vm_out_and_keeps_the_other_targets(tmp_path):
    """The VM fleet and a full check share this computer (blocks of 2026-12-23T23:33Z and 12-25T05:23Z asked for a VM run during one)."""
    script = tmp_path / "full.sh"
    script.write_text("cd /srv/x\nnpm run ci:quick > out 2>&1; echo done\n", encoding="utf-8")
    model = cap(targets=[{**TARGET, "drill": 2}, {**TARGET, "target": "vm", "drill": 1}])

    def subject(level, command):
        live = [{"id": "b1", "command": command}]
        got = K.staffing_demand(model, level, None, "deadbeef", live_bg=live, root=tmp_path)
        return got["subject"] if got else None

    for command in ("npm run ci:quick", "bash full.sh 31", "bash %s" % script):
        assert subject("proof", command) == ["drill:bench"], command
        assert subject("on", command) == ["target:bench", "cluster:CL-A"], command
    # CONTROLS: a narrowed run, a script without a full check and one that cannot be read keep the VM demand.
    (tmp_path / "other.sh").write_text("npm run ci:quick -- --only check:x\n", encoding="utf-8")
    for command in ("npm run ci:quick -- --narrow", "bash other.sh", "bash gone.sh", "sleep 5"):
        assert subject("proof", command) == ["drill:bench", "drill:vm"], command
    # The vm lane leaves with its target.
    lane = {"id": "drill-vm", "n": 1, "state": "unstaffed", "what": "x", "rows": []}
    only_vm = cap(free=[], targets=[], lanes=[lane])
    live = [{"id": "b1", "command": "npm run ci:quick"}]
    assert K.staffing_demand(only_vm, "on", None, "deadbeef", live_bg=live, root=tmp_path) is None
    assert K.staffing_demand(only_vm, "on", None, "deadbeef", live_bg=[], root=tmp_path)


# ---- through the real Stop hook ------------------------------------------------------------------


# The two report checks this world trips besides `open-items`.
REPORT_KEYS = ("no-remaining", "agent-state")


def stop_at(world, level, note=None):
    """One fresh stop of this world (an open item, no `## Remaining`) at `level`: (decision, blocked keys, queued keys)."""
    world.setup()
    # This suite reads the shipped marks, so the world runs the shipped table, not the fixture's all-`on` one.
    world.shipped_table()
    assert world.cli("--add", wlfix.ME, "(%s) do the thing" % wlfix.ME).rc == 0
    world.say("done for now")
    world.settings(note, effort=level)
    got = world.run()
    return got.decision, blocked_keys(world), queued_keys(world)


def queued_keys(fx) -> set[str]:
    """The advisory-queue keys of this session's state doc (wl_checks.outq_add)."""
    path = fx.wl.with_suffix(".state-%s.json" % wlfix.ME)
    doc = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    return {str(e.get("key")) for e in ((doc.get("outq") or {}).get("items") or [])}


def test_e3_one_world_through_both_levels(world):
    """An open item and a message with no `## Remaining`: `open-items` (mission), `no-remaining` and `agent-state` fire. `on` blocks on what the table marks `on` and leaves `open-items`, an `advise` row, to the digest; `off` blocks on none and queues none in their place."""
    watched = ("open-items", *REPORT_KEYS)
    decision, blocked, queued = stop_at(world, "on")
    want = {key for key in watched if E.verdict(key, "on") == "block"}
    assert "no-remaining" in want
    assert E.verdict("open-items", "on") == "advise"
    assert blocked == want, (want, blocked)
    assert decision == "block"
    assert not set(watched) & queued, queued
    # At `off` and at `proof` the same world allows: nothing blocks, and no check rides the advisory queue in a block's place.
    for level, note in (("off", PAUSE), ("proof", None)):
        decision, blocked, queued = stop_at(world, level, note)
        assert (decision, blocked) == ("allow", set()), level
        assert not set(watched) & queued, (level, queued)


def test_e3_a_retired_level_is_refused_and_blocks_like_on(world):
    """A QUEUE.md still naming `smart`, `high` or `low` is refused (test_wl_queue_settings pins the message) and runs every check: the hook is never quieted by a word the dial dropped."""
    path = world.proj / "agent" / "plans" / "QUEUE.md"
    for retired in ("smart", "high", "low"):
        world.setup()
        assert world.cli("--add", wlfix.ME, "(%s) do the thing" % wlfix.ME).rc == 0
        world.say("done for now")
        text = path.read_text(encoding="utf-8")
        assert "effort: on" in text
        path.write_text(text.replace("effort: on", "effort: %s" % retired), encoding="utf-8")
        got = world.run()
        assert got.decision == "block", (retired, got.out[:300])
        assert "no-remaining" in blocked_keys(world), retired


@pytest.mark.parametrize(("level", "note"), [("off", PAUSE), ("proof", None)])
@pytest.mark.parametrize(
    ("label", "kw"),
    [
        ("unparseable event", {"event": "not json at all"}),
        ("background wait with no wake-up timer", {}),
    ],
)
def test_e3_the_floor_blocks_at_off_and_at_proof(world, label, kw, level, note):
    world.settings(note, effort=level)
    if not kw:
        world.bg = json.dumps(
            [{"id": "b1", "type": "shell", "status": "running", "description": "x"}]
        )
        world.waker = False
    got = world.run(event=kw.get("event"))
    assert got.decision == "block", (label, got.out[:300])
    assert blocked_keys(world) & FLOOR.FLOOR, label
    # CONTROL: the same world with the floor's cause removed allows at off.
    world.bg, world.waker = "[]", True
    assert world.run().decision == "allow"


def test_off_replaces_the_off_switch_and_stop_hook_is_refused(world):
    """`stop_hook: off` is an unknown key now: it never quiets the hook, and the settings problem rides the stop."""
    assert world.cli("--add", wlfix.ME, "(%s) do the thing" % wlfix.ME).rc == 0
    world.say("done")
    path = world.proj / "agent" / "plans" / "QUEUE.md"
    text = path.read_text(encoding="utf-8")
    assert "effort: on" in text
    path.write_text(text.replace("effort: on", "effort: on\nstop_hook: off"), encoding="utf-8")
    got = world.run()
    assert got.decision == "block", got.out[:300]
    assert "no-remaining" in blocked_keys(world)


# ---- the item verb reads a hold's `until:` --------------------------------------------------------


def test_add_warns_on_a_hold_with_no_until_and_still_tracks_it(world):
    got = world.cli("--add", wlfix.ME, "(%s) runner-hold:bench -- the fleet is busy" % wlfix.ME)
    assert got.rc == 0, got.err
    assert "added #" in got.out
    assert "`runner-hold:bench` carries no `until:` clause" in got.err


def test_add_refuses_a_hold_waiting_on_an_unknown_item_or_lease(world):
    for clause in ("item:0badc0de", "lease:99999"):
        got = world.cli(
            "--add", wlfix.ME, "(%s) runner-hold:bench until:%s -- waiting" % (wlfix.ME, clause)
        )
        assert got.rc == 2, (clause, got.rc, got.out, got.err)
        assert "REFUSED: the hold's `until:%s`" % clause in got.err, got.err
        assert "added #" not in got.out
    # CONTROL: a hold on an item the store holds is tracked, with no warning.
    rid = world.cli("--add", wlfix.ME, "--id-only", "(%s) the blocker" % wlfix.ME).out.strip()
    assert rid
    got = world.cli(
        "--add", wlfix.ME, "(%s) runner-hold:bench until:item:%s -- waiting" % (wlfix.ME, rid)
    )
    assert got.rc == 0, got.err
    assert "carries no `until:`" not in got.err


# ---- E4: no wind-down verb ----------------------------------------------------------------------


def test_e4_focus_is_an_unknown_verb(world):
    got = world.cli("--focus", wlfix.ME, "babysit")
    assert got.rc == 2, (got.rc, got.out, got.err)
    assert "--focus" in got.err


def _plant_phase(world, mode):
    """A `phase` event as the deleted verb wrote it (the event builder it used went with it): the store is append-only, so old ones stay in the log."""
    event = {
        "ev": "phase",
        "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "by": wlfix.ME,
        "o": wlfix.ME,
        "mode": mode,
        "branch": "1014-1",
        "pr": 77,
        "why": "operator",
    }
    with world.events.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(event) + "\n")


def test_e4_a_babysit_phase_left_in_the_store_parks_nothing(world):
    """At effort on the stop blocks on its missing `## Remaining`; a fresh babysit phase event of this session (which once parked the open item's check, since the item carries no pr:77) changes nothing."""
    assert world.cli("--add", wlfix.ME, "(%s) unrelated work" % wlfix.ME).rc == 0
    world.say("done")
    world.settings(effort="on")
    assert world.run().decision == "block"
    assert "no-remaining" in blocked_keys(world)
    _plant_phase(world, "babysit")
    got = world.run()
    assert got.decision == "block", got.out[:300]
    assert "no-remaining" in blocked_keys(world), got.out[:300]
    assert "PHASE babysit" not in got.out
