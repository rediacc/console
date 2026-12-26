"""The `advise` mark, the advisory digest and the quiet level (operator ruling 2026-12-18).

THE MARK: `.claude/config/effort.json` marks the noisy checks of the 2026-12-17 outcome record `advise`. At `on` such a check never blocks by itself; at `off` it is off.

THE DIGEST: every advisory of a stop rides one digest of at most five lines, at most once in 30 minutes per session, and an advisory whose content stood unchanged for 24 hours blocks once and then advises again.

THE QUIET LEVEL: `effort: off` with no `pause:` note runs the FLOOR alone; with a `pause:` note it is a pause.

Each test names its control: the same world with the change's cause removed stays silent, or stays blocking.
"""

from __future__ import annotations

import datetime
import json

import pytest

from rediacc_hooks.tests import wlfix

E = wlfix.import_wl("wl_effort")
FLOOR = wlfix.import_wl("wl_floor")
K = wlfix.import_wl("wl_checks")
PAUSE = "pause: an operator restart"

# The checks the ruling moved to the digest, and the ones it named as worth a block.
NOISY = (
    "cl-waves",
    "commit-review-note",
    "worktree-orphan",
    "wl-stale",
    "deploy-inventory",
    "ladder",
    "ladder-investigate",
    "plan-pr-open",
    "open-items",
    "red-unrouted",
    "plan-tasks",
    "plan-unimplemented",
    "lessons-weekly",
    "plain-words",
    "scheduled-stale",
    "soaked-pins",
    "feedback-triage-due",
    "host-temp",
)
VALUABLE = (
    "ready-unstaffed",
    "writers-now-due",
    "idle-capacity",
    "roster-dead",
    "unread-reports",
    "ci-hold",
    "receipt-behind",
    "ciquick-on-red",
)


def ago(**kw) -> str:
    when = datetime.datetime.now(datetime.UTC) - datetime.timedelta(**kw)
    return when.strftime("%Y-%m-%dT%H:%M:%SZ")


@pytest.fixture
def stop(tmp_path):
    """An in-process stop at effort `on`: (worklist path, session id, state doc), with this stop's advise keys cleared before and after."""
    K._ADVISE_LIVE.clear()
    E.activate("on")
    yield tmp_path / "worklist.md", wlfix.ME, {}
    E.activate(None)
    K._ADVISE_LIVE.clear()


@pytest.fixture
def world(tmp_path):
    fixture = wlfix.Fixture(tmp_path / "hookfix")
    fixture.setup()
    # These cases are about the shipped marks, not the fixture's all-`on` table.
    fixture.shipped_table()
    return fixture


def blocked_keys(fx) -> set[str]:
    """Every key the newest blocked stop led with or named; each read clears the log."""
    keys: set[str] = set()
    for path in fx.base.rglob("*blocklog-*.jsonl"):
        rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
        if rows:
            keys |= {rows[-1]["key"], *rows[-1].get("named", [])}
        path.unlink()
    return keys


def state_path(fx):
    return fx.wl.with_suffix(".state-%s.json" % wlfix.ME)


# ---- the mark -----------------------------------------------------------------------------------


@pytest.mark.parametrize("key", NOISY)
def test_a_noisy_check_is_marked_advise_and_never_blocks_by_itself(key):
    table = E.load()[0]
    assert table["checks"][key] == {"block": "advise"}, key
    assert E.verdict(key, "on") == E.ADVISE
    assert E.verdict(key, "off") == E.OFF


@pytest.mark.parametrize("key", VALUABLE)
def test_control_a_valuable_check_still_blocks_at_on(key):
    table = E.load()[0]
    assert key in table["checks"], key
    assert table["checks"][key]["block"] in ("on", "floor"), key
    assert E.verdict(key, "on") == E.BLOCK


def test_an_advise_row_is_a_legal_row_and_an_unknown_mark_is_not():
    table = E.load()[0]
    blocking, advisory = E.produced_keys()
    assert E.table_problems(table, blocking, advisory) == []
    planted = {**table, "checks": {**table["checks"], "completion": {"block": "sometimes"}}}
    got = "\n".join(E.table_problems(planted, blocking, advisory))
    assert 'completion: expected {"block": "on|advise|none"}' in got
    # A FLOOR key takes no mark but `floor`.
    planted = {**table, "checks": {**table["checks"], "ci-red": {"block": "advise"}}}
    assert "ci-red is a FLOOR key" in "\n".join(E.table_problems(planted, blocking, advisory))


def test_an_advisory_only_key_marked_advise_rides_the_digest_not_the_queue():
    planted = {"checks": {"host-temp": {"block": "advise"}, "agent-hint": {"block": "on"}}}
    assert E.digested("host-temp", "on", planted) is True
    assert E.advises("host-temp", "on", planted) is True
    # At off it is neither shown nor digested, and with no stop in progress it goes to the queue.
    assert (E.digested("host-temp", "off", planted), E.advises("host-temp", "off", planted)) == (
        False,
        False,
    )
    assert E.digested("host-temp", None, planted) is False
    # CONTROL: an `on` row is queued, never digested.
    assert E.digested("agent-hint", "on", planted) is False
    assert E.advises("agent-hint", "on", planted) is True


def test_level_keys_lists_the_advise_rows_apart():
    at_on = E.level_keys(E.load()[0], "on")
    assert set(NOISY) <= set(at_on[E.ADVISE])
    assert not set(NOISY) & set(at_on[E.BLOCK])
    assert "ready-unstaffed" in at_on[E.BLOCK]
    assert E.level_keys(E.load()[0], "off")[E.ADVISE] == []


# ---- the split and the digest, in process -----------------------------------------------------


def test_the_split_drops_an_advise_violation_and_keeps_a_block(stop):
    _wl, _sid, doc = stop
    violations = [
        ("open-items", False, "3 open items"),
        ("completion", False, "the message claims done"),
        ("ci-red", False, "CI is red"),
    ]
    kept = K.advise_split(doc, violations, "on")
    assert [k for k, _a, _t in kept] == ["completion", "ci-red"]
    assert set(K._ADVISE_LIVE) == {"open-items"}
    assert doc["advise"]["rows"]["open-items"]["origin"] == "check"
    # CONTROL: at off the advise key is dropped and nothing is recorded; the FLOOR still blocks.
    K._ADVISE_LIVE.clear()
    quiet_doc: dict = {}
    assert [k for k, _a, _t in K.advise_split(quiet_doc, violations, "off")] == ["ci-red"]
    assert K._ADVISE_LIVE == {}
    assert "advise" not in quiet_doc


def test_the_digest_is_five_lines_at_most_and_once_in_thirty_minutes(stop):
    wl, sid, doc = stop
    for n in range(7):
        K.advise_note(doc, "key-%d" % n, "advisory %d\nsecond line" % n, "check")
    text = K.advise_digest(wl, sid, doc)
    lines = text.splitlines()
    assert len(lines) == E.ADVISE_DIGEST_LINES == 5, text
    assert lines[0].startswith("ADVISORIES (7 open; none blocks.")
    assert lines[-1].strip().startswith("(+4 more: key-3, key-4, key-5, key-6")
    assert "second line" not in text
    # Inside the window nothing is printed again.
    assert K.advise_digest(wl, sid, doc) == ""
    doc["advise"]["digest_at"] = ago(minutes=E.ADVISE_DIGEST_MIN - 1)
    assert K.advise_digest(wl, sid, doc) == ""
    # CONTROL: past the window the same advisories print again.
    doc["advise"]["digest_at"] = ago(minutes=E.ADVISE_DIGEST_MIN + 1)
    assert K.advise_digest(wl, sid, doc).splitlines()[0].startswith("ADVISORIES (7 open")


def test_the_digest_is_silent_with_no_advisory_and_skips_a_key_the_stop_blocks_on(stop):
    wl, sid, doc = stop
    assert K.advise_digest(wl, sid, doc) == ""
    assert "digest_at" not in doc.get("advise", {})
    K.advise_note(doc, "open-items", "3 open items", "check")
    assert K.advise_digest(wl, sid, doc, skip={"open-items"}) == ""
    # A digest that printed nothing spends no window.
    assert "open-items: 3 open items" in K.advise_digest(wl, sid, doc)


def test_an_advisory_unchanged_for_a_day_blocks_once_then_advises_again(stop):
    _wl, _sid, doc = stop
    K.advise_note(doc, "red-unrouted", "2 red areas with no repair writer", "check")
    assert K.advise_stale(doc) == []
    row = doc["advise"]["rows"]["red-unrouted"]
    row["since"] = ago(hours=E.ADVISE_STALE_HOURS, minutes=5)
    # A grown count is the same content: the clock keeps running.
    assert K.advise_note(doc, "red-unrouted", "3 red areas with no repair writer", "check") is False
    got = K.advise_stale(doc)
    assert [(k, a) for k, a, _t in got] == [("red-unrouted", False)]
    assert got[0][2].startswith("ADVISORY UNCHANGED FOR 24 HOURS (`red-unrouted`")
    assert "3 red areas with no repair writer" in got[0][2]
    # Once: the same stop asked again, and the next stop, advise.
    assert K.advise_stale(doc) == []
    assert K.advise_note(doc, "red-unrouted", "3 red areas with no repair writer", "check") is False
    assert K.advise_stale(doc) == []


def test_control_a_younger_or_a_changed_advisory_never_blocks(stop):
    _wl, _sid, doc = stop
    K.advise_note(doc, "wl-stale", "item #aa11 is stale", "check")
    doc["advise"]["rows"]["wl-stale"]["since"] = ago(hours=E.ADVISE_STALE_HOURS - 1)
    assert K.advise_stale(doc) == []
    # Changed words restart the clock, however old the row was.
    doc["advise"]["rows"]["wl-stale"]["since"] = ago(hours=E.ADVISE_STALE_HOURS + 1)
    assert K.advise_note(doc, "wl-stale", "item #bb22 is orphaned", "check") is True
    assert K.advise_stale(doc) == []
    # An old row whose check did not fire this stop is not live, so it blocks nothing.
    K._ADVISE_LIVE.clear()
    doc["advise"]["rows"]["wl-stale"]["since"] = ago(hours=E.ADVISE_STALE_HOURS + 1)
    assert K.advise_stale(doc) == []


def test_a_row_that_stopped_firing_for_a_day_starts_over(stop):
    _wl, _sid, doc = stop
    K.advise_note(doc, "plan-tasks", "plan X has open tasks", "queue")
    row = doc["advise"]["rows"]["plan-tasks"]
    row["since"], row["seen"] = ago(hours=60), ago(hours=E.ADVISE_STALE_HOURS + 1)
    assert K.advise_note(doc, "plan-tasks", "plan X has open tasks", "queue") is True
    assert K.advise_stale(doc) == []


def test_a_row_idle_for_two_windows_is_dropped_and_a_younger_one_is_kept(stop):
    _wl, _sid, doc = stop
    K.advise_note(doc, "cl-waves:old-program", "wave 3 is not covered", "check")
    K.advise_note(doc, "cl-waves:new-program", "wave 1 is not covered", "check")
    K.advise_note(doc, "wl-stale", "item #aa11 is stale", "check")
    K._ADVISE_LIVE.clear()
    K.advise_note(doc, "wl-stale", "item #aa11 is stale", "check")
    rows = doc["advise"]["rows"]
    rows["cl-waves:old-program"]["seen"] = ago(hours=2 * E.ADVISE_STALE_HOURS, minutes=1)
    rows["cl-waves:new-program"]["seen"] = ago(hours=2 * E.ADVISE_STALE_HOURS - 1)
    assert K.advise_stale(doc) == []
    assert sorted(rows) == ["cl-waves:new-program", "wl-stale"]


def test_a_row_with_an_unreadable_clock_is_named_and_restarted_not_taken_for_stale(stop):
    _wl, _sid, doc = stop
    K.advise_note(doc, "plain-words", "the message used a code", "check")
    doc["advise"]["rows"]["plain-words"]["since"] = "yesterday"
    K.READ_FAILURES.pop("advise-digest", None)
    assert K.advise_stale(doc) == []
    assert "plain-words" in K.READ_FAILURES["advise-digest"]
    assert K.C.parse_stamp(doc["advise"]["rows"]["plain-words"]["since"]) is not None
    K.READ_FAILURES.pop("advise-digest", None)


def test_outq_add_sends_an_advise_key_to_the_digest_and_an_on_key_to_the_queue(stop):
    wl, sid, doc = stop
    assert K.outq_add(wl, sid, doc, "host-temp", "swept 3 trees", 1) is True
    assert K.outq_add(wl, sid, doc, "host-temp", "swept 4 trees", 1) is False
    assert doc.get("outq", {}).get("items", []) == []
    assert doc["advise"]["rows"]["host-temp"]["origin"] == "queue"
    assert "host-temp: swept 4 trees" in K.advise_digest(wl, sid, doc)
    # CONTROL: a key the table marks `on` is queued and stays out of the digest rows. It is one the tuner never demotes, so the live table keeps it.
    assert E.load()[0]["checks"]["commit-remind"] == {"block": "on"}
    assert K.outq_add(wl, sid, doc, "commit-remind", "commit the unit", 3) is True
    assert [e["key"] for e in doc["outq"]["items"]] == ["commit-remind"]
    assert "commit-remind" not in doc["advise"]["rows"]
    # With no stop in progress (a verb) an advise key goes to the queue like any other.
    E.activate(None)
    assert K.outq_add(wl, sid, doc, "host-temp", "swept 5 trees", 1) is True
    assert "host-temp" in [e["key"] for e in doc["outq"]["items"]]


def test_outq_add_persists_on_every_call_even_when_an_advise_key_is_unchanged(stop, monkeypatch):
    wl, sid, doc = stop
    saved = []
    monkeypatch.setattr(K.S, "save_state", lambda *_a, **_k: saved.append(1))
    assert K.outq_add(wl, sid, doc, "host-temp", "swept 3 trees", 1) is True
    assert K.outq_add(wl, sid, doc, "host-temp", "swept 3 trees", 1) is False
    assert len(saved) == 2


# ---- through the real Stop hook ------------------------------------------------------------------


def stop_at(world, level, note=None, fresh=True):
    """One stop of a world holding an open item and a message with no `## Remaining`."""
    if fresh:
        world.setup()
        world.shipped_table()
        assert world.cli("--add", wlfix.ME, "(%s) do the thing" % wlfix.ME).rc == 0
    world.say("done for now")
    world.settings(note, effort=level)
    got = world.run()
    return got, blocked_keys(world)


def test_at_on_an_open_item_advises_in_the_digest_and_does_not_block(world):
    got, blocked = stop_at(world, "on")
    assert "open-items" not in blocked, blocked
    assert "ADVISORIES (" in got.out, got.out[:600]
    assert "open-items:" in got.out
    # CONTROL: the checks the table still marks `on` block the same stop.
    assert got.decision == "block"
    assert "no-remaining" in blocked
    # The second stop is inside the 30-minute window: no second digest.
    got, blocked = stop_at(world, "on", fresh=False)
    assert "ADVISORIES (" not in got.out, got.out[:600]
    assert "open-items" not in blocked


def test_through_the_hook_a_day_old_advisory_blocks_one_stop(world):
    got, blocked = stop_at(world, "on")
    assert "open-items" not in blocked
    doc = json.loads(state_path(world).read_text(encoding="utf-8"))
    doc["advise"]["rows"]["open-items"]["since"] = ago(hours=E.ADVISE_STALE_HOURS, minutes=5)
    state_path(world).write_text(json.dumps(doc), encoding="utf-8")
    got, blocked = stop_at(world, "on", fresh=False)
    assert got.decision == "block"
    assert "open-items" in blocked, (blocked, got.out[:600])
    # Once: the stop after it advises again.
    got, blocked = stop_at(world, "on", fresh=False)
    assert "open-items" not in blocked, blocked


# ---- the quiet level -----------------------------------------------------------------------------


def test_quiet_is_off_without_a_pause_note_and_a_pause_is_off_with_one():
    assert E.quiet("off", None)
    assert E.quiet("off", "the operator wants quiet")
    assert E.quiet("off", "pause:")  # a pause note needs its reason
    assert not E.quiet("off", PAUSE)
    assert not E.quiet("on", None)
    # Never both: `off` is a pause or the quiet level, `proof` is quiet about everything but the FLOOR, and `on` is neither.
    for level, note in (
        ("off", None),
        ("off", PAUSE),
        ("proof", None),
        ("on", None),
        ("on", PAUSE),
    ):
        assert not (E.quiet(level, note) and E.paused(level, note))
        assert (E.quiet(level, note) or E.paused(level, note)) is (level != "on")


def test_the_hook_reads_the_projects_own_table_before_the_one_beside_it(tmp_path):
    try:
        assert E.use(tmp_path) == E.TABLE_PATH
        assert E.verdict("open-items", "on") == E.ADVISE
        own = tmp_path / E.TABLE_REL
        own.parent.mkdir(parents=True)
        own.write_text(json.dumps({"checks": {"open-items": {"block": "on"}}}), encoding="utf-8")
        assert E.use(tmp_path) == own
        assert E.verdict("open-items", "on") == E.BLOCK
        # A project table that cannot be parsed is reported and blocks; it is never skipped for the hook's own.
        own.write_text("{ not json", encoding="utf-8")
        E._CACHE.clear()
        assert E.use(tmp_path) == own
        table, why = E.load()
        assert table is None
        assert "is unreadable" in why
        assert E.verdict("agent-hint", "off") == E.BLOCK
    finally:
        E.use(None)
        E._CACHE.clear()
    # CONTROL: with no project the hook's own table answers again.
    assert E.verdict("open-items", "on") == E.ADVISE


def test_at_the_quiet_level_the_floor_blocks_and_everything_else_is_silent(world):
    """A plain `effort: off`: an open item and a missing `## Remaining` say nothing at all, not even a digest, and a FLOOR cause still blocks."""
    got, blocked = stop_at(world, "off")
    assert (got.decision, blocked) == ("allow", set())
    assert got.out.strip() == "", got.out[:600]
    doc = json.loads(state_path(world).read_text(encoding="utf-8"))
    assert not (doc.get("advise") or {}).get("rows"), doc.get("advise")
    # The FLOOR: a background wait with no wake-up timer blocks at the quiet level.
    world.bg = json.dumps([{"id": "b1", "type": "shell", "status": "running", "description": "x"}])
    world.waker = False
    got = world.run()
    assert got.decision == "block", got.out[:300]
    assert blocked_keys(world) & FLOOR.FLOOR
    # CONTROL: the same open-item world at `on` is not silent.
    world.bg, world.waker = "[]", True
    got, blocked = stop_at(world, "on")
    assert got.decision == "block"
    assert "ADVISORIES (" in got.out
