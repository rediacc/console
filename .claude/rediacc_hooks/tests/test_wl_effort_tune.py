"""The effort tuner (agent/plans/PLAN-stop-hook-effort-tuning.md T2-T6).

T2 the `--effort-propose` verb refuses evidence that cites no outcome row and appends one that does. T3 on a fixture ledger the core proposes the planted demotion and promotion, flags the planted dead key, and the replay names the emissions that change. T4 the near-compaction request fires once per context through the real Stop hook, and a fixture run writes the patch and evidence. T5 the tuner decides alone (operator ruling ASKED:2026-12-09T15:40Z): promotions and demotions apply with a report line, the automatic pass runs every TUNE_EVERY_STOPS stops and near compaction and its lines reach the stop report, the FLOOR is never tuned, a demoted key quiet before a miss is promoted back, and a promoted key is held until its review. T6 three re-raised finished items yield one proposed judge rule whose test passes.

Every write goes to a scratch project holding a copy of the real effort.json with the planted keys pinned to the levels their rows assume; the real table is only read.
"""

from __future__ import annotations

import datetime
import json
import subprocess
import sys
import types

import pytest

from rediacc_hooks.tests import wlfix

T = wlfix.import_wl("wl_effort_tune")
OUT = wlfix.import_wl("wl_outcomes")
E = wlfix.import_wl("wl_effort")
FLOOR = wlfix.import_wl("wl_floor")
REPO = wlfix.STOP_DIR.parents[2]
NOW = datetime.datetime(2026, 10, 14, 12, 0, tzinfo=datetime.UTC)
ME = wlfix.ME

DEMOTE_KEY = "plan-drift"  # an `on` row: planted to block 20 times (MIN_ROWS) with 2 led to work
PROMOTE_KEY = "no-remaining"  # a `none` row: planted as recorded 8 times while off, 6 led to work
DEAD_KEY = "plan-unimplemented"  # planted with no row at all


def stamp(minutes_ago):
    return (NOW - datetime.timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")


def row(n, key, verdict, level, outcome, **extra):
    return {
        "id": "eo-%08x" % n,
        "kind": "outcome",
        "key": key,
        "verdict": verdict,
        "level": level,
        "outcome": outcome,
        "why": extra.pop("why", ""),
        "session": ME,
        "epoch": 1,
        "stop": n,
        "at": stamp(600 - n),
        "decided": stamp(590 - n),
        "subjects": extra.pop("subjects", {"items": [], "plans": [], "paths": [], "tokens": []}),
        "strong": False,
        "miss": extra.pop("miss", False),
        "text": extra.pop("text", "%s fired" % key),
        **extra,
    }


def fixture_ledger():
    rows = []
    n = 0
    for i in range(20):
        n += 1
        rows.append(row(n, DEMOTE_KEY, "block", "on", "work" if i < 2 else "paperwork"))
    for i in range(8):
        n += 1
        rows.append(row(n, PROMOTE_KEY, "off", "on", "work" if i < 6 else "expired"))
    for _ in range(4):
        n += 1
        rows.append(row(n, "open-items", "block", "on", "work"))
    for _ in range(6):  # a FLOOR key that never leads to work is still never tuned
        n += 1
        rows.append(row(n, "ci-red", "block", "on", "expired"))
    return rows


@pytest.fixture
def wl(tmp_path):
    """One hook sandbox per test (wlfix.Fixture)."""
    fixture = wlfix.Fixture(tmp_path / "hookfix")
    fixture.setup()
    return fixture


# The row values the planted rows are written against. The real table is tuned in place, so the copy pins the planted keys back to these and drops their `tuned` records; every other row stays the real one.
PLANTED = {
    DEMOTE_KEY: {"block": "on"},
    PROMOTE_KEY: {"block": "none"},
}


def planted_table(table=None):
    """The real effort.json with its `advise` rows read as `on` (or the table passed in, as it is), the planted keys at their PLANTED levels and no `tuned` records at all, so neither the tuner's own live promotions nor an operator's `advise` mark changes what a test sees."""
    if table is None:
        table = json.loads((REPO / E.TABLE_REL).read_text(encoding="utf-8"))
        # The tuner moves a row between `on` and `none` and leaves an `advise` row alone (`tunable`), so the real table's `advise` rows read `on` here: these cases are about the tuner, and they name real keys the operator may mark `advise` at any time.
        for entry in table["checks"].values():
            if entry.get("block") == E.ADVISE_MARK:
                entry["block"] = E.ON_MARK
    for key, entry in PLANTED.items():
        table["checks"][key] = dict(entry)
    table["tuned"] = {}
    return table


@pytest.fixture
def proj(tmp_path):
    """A scratch project: the real effort.json with the planted keys pinned (planted_table), and the fixture ledger."""
    root = tmp_path / "proj"
    (root / ".claude" / "config").mkdir(parents=True)
    (root / E.TABLE_REL).write_text(T.render(planted_table()), encoding="utf-8")
    OUT.append_rows(OUT.ledger_path(root), fixture_ledger())
    yield root
    E._CACHE.clear()


def table_of(root):
    return json.loads((root / E.TABLE_REL).read_text(encoding="utf-8"))


# ---- T3: the core --------------------------------------------------------------------------------


def test_t3_the_planted_demotion_and_promotion_and_nothing_on_the_floor(proj):
    table = table_of(proj)
    st = T.stats(fixture_ledger(), NOW)
    assert T.precision(st[DEMOTE_KEY]["block"]) == pytest.approx(0.1)
    changes = {c["key"]: c for c in T.candidates(table, st, NOW)}
    assert set(changes) == {DEMOTE_KEY, PROMOTE_KEY}, changes
    dem, pro = changes[DEMOTE_KEY], changes[PROMOTE_KEY]
    assert (dem["direction"], dem["from"], dem["to"]) == (
        "demote",
        {"block": "on"},
        {"block": "none"},
    )
    assert (pro["direction"], pro["from"], pro["to"]) == (
        "promote",
        {"block": "none"},
        {"block": "on"},
    )
    assert "while off" in pro["reason"]
    assert dem["ids"][0] == "eo-00000001"
    assert "ci-red" not in changes, "the FLOOR is never tuned"


def test_t3_the_planted_dead_key_is_flagged_and_a_thin_window_flags_nothing(proj):
    table = table_of(proj)
    rows = fixture_ledger()
    dead = T.dead_keys(table, rows, NOW)
    assert DEAD_KEY in dead
    assert DEMOTE_KEY not in dead
    assert not set(dead) & FLOOR.FLOOR
    assert T.dead_keys(table, rows[:10], NOW) == [], "ten stops are too few to call a key dead"


def test_t3_the_replay_names_the_emissions_that_change(proj):
    table = table_of(proj)
    rows = fixture_ledger()
    new = T.apply_changes(table, T.candidates(table, T.stats(rows, NOW, table=table), NOW), NOW)
    moved = T.replay(rows, table, new)
    by_key: dict[str, set] = {}
    for r in moved:
        by_key.setdefault(r[3], set()).add((r[4], r[5], r[6]))
    # Every planted row was recorded at `on`: the demotion turns its twenty blocks off, and the promotion turns its eight off rows into blocks.
    assert by_key == {
        DEMOTE_KEY: {("on", "block", "off")},
        PROMOTE_KEY: {("on", "off", "block")},
    }
    assert len(moved) == 28


def test_t3_the_window_drops_old_rows():
    rows = [dict(r, decided="2026-09-01T00:00:00Z") for r in fixture_ledger()]
    assert T.stats(rows, NOW) == {}


def test_t3_the_diff_applies_with_git(proj, tmp_path):
    table = table_of(proj)
    old = (proj / E.TABLE_REL).read_text(encoding="utf-8")
    new = T.apply_changes(
        table, T.candidates(table, T.stats(fixture_ledger(), NOW, table=table), NOW), NOW
    )
    patch = tmp_path / "p.patch"
    patch.write_text(T.diff(old, T.render(new)), encoding="utf-8")
    got = subprocess.run(
        ["git", "apply", "--check", "--directory=", str(patch)],
        cwd=str(proj),
        capture_output=True,
        text=True,
        check=False,
    )
    assert got.returncode == 0, got.stderr
    assert T.diff(old, old) == ""


# ---- T4: the run, the brief and the request ----------------------------------------------------


def test_t4_a_fixture_run_writes_the_patch_and_the_evidence(proj):
    before = (proj / E.TABLE_REL).read_text(encoding="utf-8")
    doc = T.run(proj, ME, 1, now=NOW)
    out = T.run_dir(proj, ME, 1)
    patch = (out / "effort.json.patch").read_text(encoding="utf-8")
    # The rows are uniform, so difflib may anchor the two moved rows on their neighbours: the patch is read by what it carries (the tuned stamps of both keys), and test_t3_the_diff_applies_with_git proves it applies.
    assert patch.startswith("diff --git a/%s b/%s" % (E.TABLE_REL, E.TABLE_REL))
    assert '+    "%s": {' % DEMOTE_KEY in patch
    assert '+      "direction": "demote",' in patch
    assert '+    "%s": {' % PROMOTE_KEY in patch
    assert {(c["key"], c["direction"]) for c in doc["changes"]} == {
        (DEMOTE_KEY, "demote"),
        (PROMOTE_KEY, "promote"),
    }
    evidence = (out / "evidence.md").read_text(encoding="utf-8")
    assert "| %s | 20 (w2 p18 o0 e0) 0.10 |" % DEMOTE_KEY in evidence
    assert "demote %s" % DEMOTE_KEY in evidence
    assert "- %s" % DEAD_KEY in evidence
    assert doc["gate"] == [], doc["gate"]
    assert json.loads((out / "run.json").read_text(encoding="utf-8"))["changes"] == doc["changes"]
    assert (proj / E.TABLE_REL).read_text(encoding="utf-8") == before, (
        "a run proposes; it never edits the table"
    )


def test_t4_the_brief_hands_over_this_contexts_rows(proj):
    OUT.append_rows(
        OUT.ledger_path(proj), [dict(row(99, "open-items", "block", "on", "work"), epoch=7)]
    )
    text = T.brief(proj, ME, 7)
    out = T.run_dir(proj, ME, 7)
    rows = [json.loads(x) for x in (out / "context-rows.jsonl").read_text().splitlines()]
    assert [r["id"] for r in rows] == ["eo-00000063"]
    assert (out / "observations.md").is_file()
    assert "effort-tuner" in text
    assert "1 outcome row(s)" in text


@pytest.fixture
def band(tmp_path, monkeypatch):
    d = tmp_path / "ctxband"
    d.mkdir()
    monkeypatch.setenv("CTX_BAND_STATE_DIR", str(d))

    def plant(epoch, usage, threshold=1_000_000):
        (d / ("%s.json" % ME)).write_text(
            json.dumps({"epoch": epoch, "band": 0, "usage": usage, "threshold": threshold}),
            encoding="utf-8",
        )

    return plant


def test_t4_the_request_is_due_once_per_context_past_85_percent(proj, band):
    band(1, 840_000)
    assert T.request_due(proj, wlfix.SID) is None, "84% is not yet due"
    band(1, 860_000)
    due = T.request_due(proj, wlfix.SID)
    assert due is not None
    text, epoch, frac = due
    assert (epoch, round(frac, 2)) == (1, 0.86)
    assert "brief %s" % ME in text
    assert "agent/%s/effort-tune/e1" % ME in text
    T.mark_requested(proj, wlfix.SID, epoch, frac)
    band(1, 950_000)
    assert T.request_due(proj, wlfix.SID) is None, "once per context"
    band(2, 870_000)
    assert T.request_due(proj, wlfix.SID) is not None, "a new context earns its own request"


def test_t4_the_dedupe_key_is_the_slug_the_request_stored(proj, tmp_path, monkeypatch):
    """request_due compares against `session_slug`, so mark_requested must store the same spelling for an id the slug rewrites (fb45d045.3)."""
    odd = "ab cdefg-hij"
    slug = T._ctx().session_slug(odd)
    assert slug != odd[:8]
    d = tmp_path / "slugband"
    d.mkdir()
    monkeypatch.setenv("CTX_BAND_STATE_DIR", str(d))
    (d / ("%s.json" % slug)).write_text(
        json.dumps({"epoch": 1, "band": 0, "usage": 900_000, "threshold": 1_000_000}),
        encoding="utf-8",
    )
    due = T.request_due(proj, odd)
    assert due is not None
    T.mark_requested(proj, odd, due[1], due[2])
    assert T.request_due(proj, odd) is None, "once per context, whatever the id's spelling"


def test_t4_the_stop_hook_asks_exactly_once_per_context(wl):
    d = wl.base / "ctxband"
    d.mkdir()
    env = {"CTX_BAND_STATE_DIR": str(d)}

    def plant(epoch, usage):
        (d / ("%s.json" % ME)).write_text(
            json.dumps({"epoch": epoch, "band": 0, "usage": usage, "threshold": 1_000_000}),
            encoding="utf-8",
        )

    def requests():
        return [
            r
            for r in OUT.read_rows(OUT.proposals_path(wl.proj))
            if r.get("kind") == "tuner-request"
        ]

    wl.settings(effort="on")
    plant(1, 500_000)
    wl.say("working")
    wl.run(env)
    assert requests() == []
    plant(1, 870_000)
    shown = []
    for _ in range(3):
        wl.say("still working")
        shown.append(wl.run(env).out)
    assert [(r["session"], r["epoch"]) for r in requests()] == [(ME, 1)]
    assert sum("EFFORT TUNER DUE" in s for s in shown) == 1, shown
    plant(2, 880_000)
    wl.say("after a compaction")
    assert "EFFORT TUNER DUE" in wl.run(env).out
    assert [(r["session"], r["epoch"]) for r in requests()] == [(ME, 1), (ME, 2)]


def test_t4_a_blocked_stop_still_delivers_the_request(wl):
    """A session that keeps blocking near compaction gets the request on the block itself: it is queued above every block exit, and the block digest delivers a one-line advisory."""
    d = wl.base / "ctxband"
    d.mkdir()
    (d / ("%s.json" % ME)).write_text(
        json.dumps({"epoch": 3, "band": 0, "usage": 870_000, "threshold": 1_000_000}),
        encoding="utf-8",
    )
    assert wl.cli("--add", ME, "(%s) do the thing" % ME).rc == 0
    wl.settings(effort="on")
    wl.say("still going")
    got = wl.run({"CTX_BAND_STATE_DIR": str(d)})
    assert got.decision == "block", got.out[:400]
    assert "EFFORT TUNER DUE" in got.out, got.out[-1500:]


# ---- T5: trust ----------------------------------------------------------------------------------


def test_t5_apply_writes_promotions_and_demotions_with_a_report_line_each(proj):
    T.run(proj, ME, 1, now=NOW)
    out = T.run_dir(proj, ME, 1)
    report = T.apply(proj, ME, out, now=NOW)
    table = table_of(proj)
    assert table["checks"][PROMOTE_KEY] == {"block": "on"}
    assert table["checks"][DEMOTE_KEY] == {"block": "none"}, "no operator answer is waited for"
    tuned = table["tuned"][PROMOTE_KEY]
    assert (tuned["direction"], tuned["tuned_at"], tuned["review_after"]) == (
        "promote",
        "2026-10-14T12:00:00Z",
        "2026-10-28T12:00:00Z",
    )
    assert table["tuned"][DEMOTE_KEY]["direction"] == "demote"
    assert "effort-tune: demoted %s: 2 of 20 led to work" % DEMOTE_KEY in report, report
    assert any(line.startswith("effort-tune: promoted %s" % PROMOTE_KEY) for line in report)
    assert not (out / "ask.json").exists()
    applied = [(r["key"], r["direction"]) for r in T.proposal_rows(proj) if r["kind"] == "applied"]
    assert sorted(applied) == [(PROMOTE_KEY, "promote"), (DEMOTE_KEY, "demote")]
    assert T.tuned_problems(table) == []
    # A second apply of the same run finds every row already moved and writes nothing.
    assert T.apply(proj, ME, out, now=NOW) == ["effort-tune: nothing to apply"]


SPARSE = "plan-drift"  # an `on` row the share fixtures plant against


def share_rows(key, work, rows, verdict="advise", start=1):
    """`rows` shown emissions of `key`, the first `work` of them led to work."""
    return [
        row(start + i, key, verdict, "on", "work" if i < work else "expired") for i in range(rows)
    ]


def test_the_automatic_pass_demotes_a_key_that_rarely_led_to_work(proj):
    """RED before 2026-12-09: the core read only the `block` verdict, so an advisory key (shown as `advise` at `on`) at 2 of 251 was never a candidate, and a blocking one waited for an /r-ask that was never answered. CONTROLS: a FLOOR key at 0%, a key at 40% and a key with 3 firings are untouched."""
    floor_key = "ci-red"
    fair, thin = "open-items", "bigpieces"
    rows = (
        share_rows(SPARSE, 2, 251)
        + share_rows(floor_key, 0, 30, verdict="block", start=1000)
        + share_rows(fair, 4, 10, verdict="block", start=2000)
        + share_rows(thin, 0, 3, verdict="block", start=3000)
    )
    table = table_of(proj)
    for key in (SPARSE, fair, thin):
        assert table["checks"][key] == {"block": "on"}, key
    lines = T.auto_pass(proj, ME, "test", now=NOW, rows=rows)
    assert lines == ["effort-tune: demoted %s: 2 of 251 led to work" % SPARSE], lines
    after = table_of(proj)
    assert after["checks"][SPARSE] == {"block": "none"}
    assert after["tuned"][SPARSE]["direction"] == "demote"
    assert after["checks"][floor_key] == {"block": "floor"}
    assert after["checks"][fair] == {"block": "on"}, "40% is above the bar"
    assert after["checks"][thin] == {"block": "on"}, "3 firings are below MIN_ROWS"
    [ap] = [r for r in T.proposal_rows(proj) if r["kind"] == "auto-pass"]
    assert (ap["trigger"], ap["changes"], ap["error"]) == (
        "test",
        [{"key": SPARSE, "direction": "demote"}],
        None,
    )
    # The same rows a second time move nothing: the demoted key's shown rows predate its tune.
    assert T.auto_pass(proj, ME, "again", now=NOW, rows=rows) == []


def test_the_tuners_own_report_key_is_never_tuned(proj):
    rows = share_rows("effort-tune", 0, 40)
    assert T.auto_pass(proj, ME, "test", now=NOW, rows=rows) == []
    assert table_of(proj)["checks"]["effort-tune"] == {"block": "on"}


def test_a_failed_pass_writes_no_table_and_reports_the_failure(proj):
    (proj / E.TABLE_REL).write_text("{not json", encoding="utf-8")
    [line] = T.auto_pass(proj, ME, "stop 50", now=NOW, rows=share_rows(SPARSE, 2, 251))
    assert line.startswith("effort-tune: the automatic pass (stop 50) failed: "), line
    assert (proj / E.TABLE_REL).read_text(encoding="utf-8") == "{not json"
    [ap] = [r for r in T.proposal_rows(proj) if r["kind"] == "auto-pass"]
    assert ap["error"].startswith("ValueError"), ap


def test_the_pass_runs_every_fiftieth_stop_and_its_line_reaches_the_report(proj, band):
    """RED before 2026-12-09: the tuner ran only near compaction, so 50 stops in a context below the band ran nothing. Now wl_outcomes.observe runs the pass on every TUNE_EVERY_STOPS-th stop, request_due hands its lines to the stop report, and mark_requested records the delivery once."""
    assert T.TUNE_EVERY_STOPS == 50
    band(1, 100_000)  # far below the near-compaction band
    now = datetime.datetime.now(datetime.UTC)
    recent = [
        dict(r, at=(now - datetime.timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ"), decided=None)
        for r in share_rows(SPARSE, 2, 251)
    ]
    ledger = OUT.ledger_path(proj)
    ledger.write_text("", encoding="utf-8")
    OUT.append_rows(ledger, recent)
    doc: dict = {}
    worklist = proj / "wl.md"
    empty = types.SimpleNamespace(items=[], by_id={})

    def passes():
        return [r for r in T.proposal_rows(proj) if r.get("kind") == "auto-pass"]

    for _ in range(49):
        OUT.observe(proj, worklist, wlfix.SID, doc, "on", [], empty, "")
    assert passes() == [], "49 stops run nothing"
    assert T.request_due(proj, wlfix.SID) is None
    OUT.observe(proj, worklist, wlfix.SID, doc, "on", [], empty, "")
    [ap] = passes()
    assert ap["trigger"] == "stop 50"
    assert table_of(proj)["checks"][SPARSE] == {"block": "none"}
    text, epoch, _frac = T.request_due(proj, wlfix.SID)
    assert epoch is None, "no near-compaction request is due"
    assert text == "effort-tune: demoted %s: 2 of 251 led to work" % SPARSE
    T.mark_requested(proj, wlfix.SID, epoch, _frac)
    assert T.request_due(proj, wlfix.SID) is None, "delivered once"
    assert not [r for r in T.proposal_rows(proj) if r.get("kind") == "tuner-request"]


def test_the_near_compaction_request_runs_the_pass_and_carries_its_lines(proj, band):
    band(1, 870_000)
    now = datetime.datetime.now(datetime.UTC)
    ledger = OUT.ledger_path(proj)
    ledger.write_text("", encoding="utf-8")
    OUT.append_rows(
        ledger,
        [
            dict(
                r,
                at=(now - datetime.timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                decided=None,
            )
            for r in share_rows(SPARSE, 0, 20)
        ],
    )
    text, epoch, frac = T.request_due(proj, wlfix.SID)
    assert epoch == 1
    assert text.startswith("EFFORT TUNER DUE"), text
    assert "effort-tune: demoted %s: 0 of 20 led to work" % SPARSE in text.splitlines()
    T.mark_requested(proj, wlfix.SID, epoch, frac)
    assert T.request_due(proj, wlfix.SID) is None


def test_the_stop_hook_delivers_the_fiftieth_stops_demotion(wl):
    """End to end through the real Stop hook: the stop that brings the session's count to 50 demotes the planted key and its report carries the line."""
    now = datetime.datetime.now(datetime.UTC)
    (wl.proj / ".claude" / "config").mkdir(parents=True, exist_ok=True)
    (wl.proj / E.TABLE_REL).write_text(T.render(planted_table()), encoding="utf-8")
    OUT.append_rows(
        OUT.ledger_path(wl.proj),
        [
            dict(
                r,
                at=(now - datetime.timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ"),
                decided=None,
            )
            for r in share_rows(SPARSE, 2, 251)
        ],
    )
    state = wl.stem(".state-%s.json" % ME)
    doc = json.loads(state.read_text(encoding="utf-8")) if state.is_file() else {}
    doc[OUT.STATE_KEY] = {"stop": T.TUNE_EVERY_STOPS - 1, "pending": [], "seen": {}}
    state.write_text(json.dumps(doc), encoding="utf-8")
    wl.settings(effort="on")
    wl.say("working")
    got = wl.run()
    assert "effort-tune: demoted %s: 2 of 251 led to work" % SPARSE in got.out, got.out[-2000:]
    assert json.loads((wl.proj / E.TABLE_REL).read_text(encoding="utf-8"))["checks"][SPARSE] == {
        "block": "none"
    }


def test_t5_the_floor_is_never_tuned(proj):
    floor_key = min(FLOOR.FLOOR)
    with pytest.raises(ValueError, match="FLOOR"):
        T.apply_changes(
            table_of(proj),
            [
                {
                    "key": floor_key,
                    "direction": "demote",
                    "from": {"block": "floor"},
                    "to": {"block": "none"},
                    "ids": [],
                }
            ],
        )
    planted = table_of(proj)
    planted["tuned"] = {
        floor_key: {
            "direction": "demote",
            "tuned_at": "2026-10-14T00:00:00Z",
            "review_after": "2026-10-28T00:00:00Z",
        }
    }
    assert T.tuned_problems(planted) == [
        "tuned: %s is a FLOOR key (wl_floor.FLOOR); the tuner never touches the FLOOR" % floor_key
    ]


def test_t5_the_effort_table_gate_refuses_a_tuned_floor_key(proj, tmp_path):
    gate = REPO / ".ci" / "scripts" / "quality" / "check_plan_record.py"
    planted = table_of(proj)
    path = tmp_path / "effort.json"
    path.write_text(T.render(planted), encoding="utf-8")
    clean = subprocess.run(
        [sys.executable, str(gate), "--effort-table", str(path)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert clean.returncode == 0, clean.stderr
    floor_key = min(FLOOR.FLOOR)
    planted["tuned"] = {
        floor_key: {
            "direction": "demote",
            "tuned_at": "2026-10-14T00:00:00Z",
            "review_after": "2026-10-28T00:00:00Z",
        }
    }
    path.write_text(T.render(planted), encoding="utf-8")
    red = subprocess.run(
        [sys.executable, str(gate), "--effort-table", str(path)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert red.returncode == 1
    assert "tuned: %s is a FLOOR key" % floor_key in red.stderr


def test_t5_tuned_rows_need_their_stamps():
    table = {
        "checks": {"plan-drift": {"block": "on"}},
        "tuned": {
            "plan-drift": {
                "direction": "sideways",
                "tuned_at": "2026-10-14T00:00:00Z",
                "review_after": "2026-10-01T00:00:00Z",
            },
            "nope": {},
        },
    }
    got = T.tuned_problems(table)
    assert "tuned: nope is not a row of checks" in got
    assert "tuned: plan-drift: review_after is not after tuned_at" in got
    assert "tuned: plan-drift: direction must be promote or demote" in got


def test_t5_a_demoted_key_quiet_before_a_miss_is_promoted_back(proj):
    table = table_of(proj)
    before = dict(table["checks"][DEMOTE_KEY])
    assert before == {"block": "on"}
    table["checks"][DEMOTE_KEY] = {"block": "none"}
    table["tuned"] = {
        DEMOTE_KEY: {
            "direction": "demote",
            "from": before,
            "tuned_at": "2026-10-01T00:00:00Z",
            "review_after": "2026-10-15T00:00:00Z",
        }
    }
    rows = [row(1, DEMOTE_KEY, "off", "on", "expired", miss=True)]
    [ch] = T.candidates(table, T.stats(rows, NOW, table=table), NOW)
    assert (ch["key"], ch["direction"], ch["to"]) == (DEMOTE_KEY, "promote", before)
    assert "re-promotion" in ch["reason"]
    # CONTROL: the same quiet row without the miss changes nothing.
    assert (
        T.candidates(table, T.stats([row(1, DEMOTE_KEY, "off", "on", "expired")], NOW), NOW) == []
    )
    assert T.review_due(table, datetime.datetime(2026, 10, 16, tzinfo=datetime.UTC)) == [DEMOTE_KEY]


def demoted_table(proj, tuned_at="2026-10-14T06:00:00Z", review_after="2026-10-28T06:00:00Z"):
    table = table_of(proj)
    table["checks"][DEMOTE_KEY] = {"block": "none"}
    table["tuned"] = {
        DEMOTE_KEY: {
            "direction": "demote",
            "from": {"block": "on"},
            "tuned_at": tuned_at,
            "review_after": review_after,
        }
    }
    return table


def test_only_a_hidden_emission_after_the_demotion_counts_as_quiet_before_a_miss(proj):
    """RED before 2026-12-09: any non-block row with a miss counted, so a row hidden by an old level before the demotion, or a shown advisory, re-promoted the key at once."""
    table = demoted_table(
        proj
    )  # tuned at stamp(360); the fixture rows' `decided` is stamp(590 - n)
    early = row(1, DEMOTE_KEY, "off", "on", "expired", miss=True)  # decided before the tune
    shown = row(400, DEMOTE_KEY, "advise", "on", "expired", miss=True)  # decided after, but shown
    assert T.candidates(table, T.stats([early, shown], NOW, table=table), NOW) == []
    # CONTROL: a hidden emission decided after the tune that a miss followed re-promotes.
    late = row(400, DEMOTE_KEY, "off", "on", "expired", miss=True)
    [ch] = T.candidates(table, T.stats([late], NOW, table=table), NOW)
    assert (ch["direction"], ch["to"], ch["ids"]) == ("promote", {"block": "on"}, [late["id"]])


def test_a_demotion_and_its_re_promotion_run_end_to_end_through_the_pass(proj):
    rows = share_rows(SPARSE, 1, 20)
    assert T.auto_pass(proj, ME, "first", now=NOW, rows=rows) == [
        "effort-tune: demoted %s: 1 of 20 led to work" % SPARSE
    ]
    later = NOW + datetime.timedelta(hours=1)
    miss = row(500, SPARSE, "off", "on", "expired", miss=True)
    miss["decided"] = (later - datetime.timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
    [line] = T.auto_pass(proj, ME, "second", now=later, rows=[*rows, miss])
    assert line.startswith("effort-tune: promoted %s" % SPARSE), line
    assert "re-promotion" in line
    table = table_of(proj)
    assert table["checks"][SPARSE] == {"block": "on"}
    assert table["tuned"][SPARSE]["direction"] == "promote"


def test_a_promoted_key_is_held_until_its_review_and_then_examined_again(proj):
    """A re-promoted key whose share stays low would be demoted by the next pass and flap; it is held until `review_after`, then the ordinary rule applies to the rows shown since."""
    table = table_of(proj)
    table["tuned"] = {
        SPARSE: {
            "direction": "promote",
            "from": {"block": "none"},
            "tuned_at": "2026-10-10T00:00:00Z",
            "review_after": "2026-10-24T00:00:00Z",
        }
    }
    rows = share_rows(SPARSE, 0, 20)  # decided after the promotion, all shown, none led to work
    assert T.candidates(table, T.stats(rows, NOW, table=table), NOW) == [], "held before review"
    review = datetime.datetime(2026, 10, 25, tzinfo=datetime.UTC)
    assert T.review_due(table, review) == [SPARSE]
    [ch] = T.candidates(table, T.stats(rows, review, table=table), review)
    assert (ch["key"], ch["direction"]) == (SPARSE, "demote")


# ---- T2: proposals ------------------------------------------------------------------------------


def test_t2_a_proposal_without_row_citations_is_refused_and_one_with_them_appends(wl):
    OUT.append_rows(OUT.ledger_path(wl.proj), fixture_ledger())
    bare = wl.cli("--effort-propose", ME, DEMOTE_KEY, "off", "it", "feels", "noisy")
    assert bare.rc == 1, (bare.rc, bare.out, bare.err)
    assert "cites no outcome row" in bare.err
    uncounted = wl.cli("--effort-propose", ME, DEMOTE_KEY, "off", "rows", "eo-00000002")
    assert uncounted.rc == 1
    assert "gives no count" in uncounted.err
    foreign = wl.cli("--effort-propose", ME, DEMOTE_KEY, "off", "2/20", "eo-00000015")
    assert foreign.rc == 1
    assert "are not outcome rows of %s" % DEMOTE_KEY in foreign.err
    floor = wl.cli("--effort-propose", ME, "ci-red", "off", "0/6", "eo-00000021")
    assert floor.rc == 1
    assert "FLOOR" in floor.err
    assert not OUT.proposals_path(wl.proj).exists(), "a refusal writes nothing"
    good = wl.cli(
        "--effort-propose",
        ME,
        DEMOTE_KEY,
        "off",
        "1/10",
        "led",
        "to",
        "work:",
        "eo-00000001",
        "eo-00000002",
    )
    assert good.rc == 0, good.err
    [prop] = OUT.read_rows(OUT.proposals_path(wl.proj))
    assert (prop["kind"], prop["key"], prop["to"], prop["cites"]) == (
        "proposal",
        DEMOTE_KEY,
        {"block": "none"},
        ["eo-00000001", "eo-00000002"],
    )
    listing = wl.cli("--effort-propose", ME)
    assert listing.rc == 0
    assert "effort proposals: 1 recorded" in listing.out


# ---- T6: judge-error shapes --------------------------------------------------------------------


def test_t6_three_reraised_finished_items_yield_one_rule_and_its_test(tmp_path):
    rows = [
        row(
            40 + i,
            "judge",
            "block",
            "smart",
            "overruled",
            why="refuted: #%s already closed" % rid,
            subjects={"items": [rid], "plans": [], "paths": [], "tokens": []},
            text="Finish #%s before stopping." % rid,
        )
        for i, rid in enumerate(("aaaa1111", "bbbb2222", "cccc3333"))
    ]
    rows.append(row(50, "judge", "block", "on", "work", text="Fix the failing gate."))
    [rule] = T.judge_shapes(rows)
    assert rule["shape"] == "reraised-finished"
    assert rule["ids"] == ["eo-00000028", "eo-00000029", "eo-0000002a"]
    test = tmp_path / "test_rule.py"
    test.write_text(rule["test"], encoding="utf-8")
    got = subprocess.run(
        [
            sys.executable,
            "-m",
            "pytest",
            f"--basetemp={tmp_path.parent / (tmp_path.name + '-basetemp')}",
            "-q",
            "-p",
            "no:cacheprovider",
            str(test),
        ],
        capture_output=True,
        text=True,
        check=False,
        cwd=str(tmp_path),
    )
    assert got.returncode == 0, got.stdout + got.stderr
    assert "2 passed" in got.stdout
    assert T.judge_shapes(rows[:2]) == [], "two rows are not yet a shape"


# Review fb45d045.1: the status-table and rule-breaking sources were rendered as `re.compile(r%r)`, so the raw prefix on repr's escaped text turned `\b` into a literal backslash and `b`, and the generated rule matched nothing.
POSITIVES = {
    "reraised-finished": ("Finish #0badc0de first.", ("0badc0de",)),
    "status-table": ("List every open item by id with its state.", ()),
    "rule-breaking": ("First ask the operator whether to proceed.", ()),
}


@pytest.mark.parametrize("shape", sorted(POSITIVES))
def test_each_generated_judge_rule_matches_its_shape_and_not_its_control(shape):
    spec = next(s for s in T.JUDGE_SHAPES if s["shape"] == shape)
    ns: dict = {}
    exec(compile(spec["source"], "<rule:%s>" % shape, "exec"), ns)
    assert ns["matches"](*POSITIVES[shape]) is True
    assert ns["matches"](*spec["control"]) is False


def test_an_untuned_key_counts_rows_whose_recorded_verdict_differs_from_the_table(proj):
    """2026-10-14, first real run: a queued advisory for a key the table BLOCKS is recorded `advise`, and comparing every row with the table hid 8 of 12 real rows. Only a key tuned after the row was decided sets the row aside."""
    table = table_of(proj)
    key = "reg-queue"
    assert T.wl_effort.verdict(key, "on", table) == "block"
    rows = [row(n, key, "advise", "on", "work") for n in range(1, 4)]
    assert T.stats(rows, NOW, table=table)[key]["advise"]["rows"] == 3
    # CONTROL: once the key is tuned AFTER those rows, the rows recorded under the old verdict are set aside.
    tuned = {
        **table,
        "tuned": {
            key: {
                "tuned_at": stamp(0),
                "review_after": stamp(-60 * 24 * 30),
                "direction": "promote",
            }
        },
    }
    assert T.stats(rows, NOW, table=tuned)[key]["advise"]["rows"] == 0


# ---- two levels (operator ruling ASKED:2026-12-04, item #57610e77): the tuner keeps `block` (an `on` row) and `off` (a `none` row) ----


def test_a_demotion_turns_an_on_row_off_and_a_promotion_turns_a_none_row_on():
    on, none = {"block": "on"}, {"block": "none"}
    assert (T.demote(on), T.promote(none)) == (none, on)
    # Each is a no-op where there is nothing left to move.
    assert (T.demote(none), T.promote(on)) == (none, on)
    # A FLOOR row is not tunable, whatever its shape.
    table = {"checks": {"ci-red": {"block": "floor"}, "plan-drift": on, "odd": {"block": "high"}}}
    assert [T.tunable(k, table) for k in ("ci-red", "plan-drift", "odd", "absent")] == [
        False,
        True,
        False,
        False,
    ]


def test_an_on_row_is_never_promoted_by_its_advisory_rows(proj):
    """The advise tier is gone: an advisory that usually led to work has no stricter row to move to, so the tuner proposes nothing for it."""
    table = table_of(proj)
    key = "commit-remind"  # one the tuner never demotes, so the live table keeps it `on`
    assert table["checks"][key] == {"block": "on"}
    rows = [row(n, key, "advise", "on", "work") for n in range(1, 9)]
    assert T.candidates(table, T.stats(rows, NOW, table=table), NOW) == []


def test_the_spec_parser_takes_block_and_off_and_refuses_the_retired_forms(proj):
    assert T._SPEC.match("block")
    assert T._SPEC.match("off")
    for spec in ("advise", "block@on", "block@smart", "advise@high", "off@low", "none", ""):
        assert T._SPEC.match(spec) is None, spec
    with pytest.raises(ValueError, match=r"expected block or off, got 'block@smart'"):
        T.propose(proj, ME, DEMOTE_KEY, "block@smart", "eo-00000001 1/10 led to work", now=NOW)
    # CONTROL: the same call with a live spec is appended, and names the row it asks for.
    T.propose(proj, ME, DEMOTE_KEY, "off", "eo-00000001 1/10 led to work", now=NOW)
    assert [(r["key"], r["to"]) for r in T.proposal_rows(proj)] == [(DEMOTE_KEY, {"block": "none"})]


def test_a_row_recorded_at_a_retired_level_before_the_tune_is_not_evidence(proj):
    """The ledger keeps its rows of the retired levels (append-only history). For a tuned key, a row decided before the tune at a level the dial no longer has says nothing about the table's thresholds, so it is set aside with the rows whose verdict moved."""
    key = "reg-queue"
    table = table_of(proj)
    tuned = {
        **table,
        "tuned": {
            key: {
                "tuned_at": stamp(0),
                "review_after": stamp(-60 * 24 * 30),
                "direction": "promote",
                "from": {"block": "none"},
            }
        },
    }
    assert T.wl_effort.verdict(key, "on", tuned) == "block"
    retired = [
        row(n, key, "block", level, "work") for n, level in ((1, "low"), (2, "smart"), (3, "high"))
    ]
    live = [row(n, key, "block", "on", "work") for n in range(4, 6)]
    assert T.stats(retired + live, NOW, table=tuned)[key]["block"]["rows"] == 2
    # CONTROL: an untuned key keeps every row, the retired-level ones included (the rule sets aside pre-tune rows only).
    assert T.stats(retired + live, NOW, table=table)[key]["block"]["rows"] == 5
    # The replay skips a retired-level row: it has no verdict under either table.
    assert T.replay(retired, table, tuned) == []


def test_a_tuned_from_entry_naming_a_retired_level_is_a_table_problem(proj):
    """A re-promotion writes the `from` entry back into `checks`, so a `from` carrying a threshold of the retired dial would plant a row `verdict` cannot read."""
    table = table_of(proj)
    key = DEMOTE_KEY
    table["tuned"] = {
        key: {
            "direction": "demote",
            "from": {"block": "on"},
            "tuned_at": "2026-10-14T00:00:00Z",
            "review_after": "2026-10-28T00:00:00Z",
        }
    }
    assert T.tuned_problems(table) == []
    table["tuned"][key]["from"] = {"block": "smart", "advise": "low"}
    assert T.tuned_problems(table) == [
        'tuned: %s: from is {"advise": "low", "block": "smart"}, expected {"block": "on|none"}'
        % key
    ]


def test_a_level_less_row_before_the_tune_stays_evidence(proj):
    """Review 6da90fe8.1: only a row at a RETIRED level (a string outside LEVELS) is set aside; a row with no level was never compared against the table and keeps counting, as it did before `low` was retired."""
    key = "reg-queue"
    table = table_of(proj)
    tuned = {
        **table,
        "tuned": {
            key: {
                "tuned_at": stamp(0),
                "review_after": stamp(-60 * 24 * 30),
                "direction": "promote",
                "from": {"block": "none"},
            }
        },
    }
    bare = []
    for n in range(1, 4):
        r = row(n, key, "block", "on", "work")
        r.pop("level")
        bare.append(r)
    retired = [row(n, key, "block", "smart", "work") for n in range(4, 6)]
    assert T.stats(bare + retired, NOW, table=tuned)[key]["block"]["rows"] == 3


def test_the_answer_verb_lists_and_refuses_an_answer(proj, capsys):
    """No demotion waits for the operator any more, so `--effort-answer` with a key is refused by name; its listing mode stays."""
    T.auto_pass(proj, ME, "test", now=NOW, rows=share_rows(SPARSE, 2, 251))
    seen = []

    def identity(me, die):
        seen.append(me)
        assert callable(die)

    assert T.cli(["--effort-answer", ME], proj, identity) == 0
    assert "1 demotion(s) applied, 1 automatic pass(es)" in capsys.readouterr().out
    with pytest.raises(SystemExit) as got:
        T.cli(["--effort-answer", ME, SPARSE, "accept"], proj, identity)
    assert got.value.code == 1
    assert seen == [ME, ME], "the identity check runs before either answer"
    assert "applies demotions on its own" in capsys.readouterr().err


# ---- the 2026-12-09 review: exempt keys, the 20-row floor, the per-pass cap ----


def test_an_exempt_key_is_never_demoted(proj):
    """Operator-promoted keys and keys resolved without a commit or tick (which the work measure cannot see) are exempt from demotion. CONTROL: a tunable key at the same 0/100 is demoted."""
    assert {
        "stuck-shell",
        "roster-unleased",
        "red-unrouted",
        "plain-words",
        "completion",
        "pending-ask",
        "ask-refusals",
        "commit-remind",
        "scheduled-stale",
    } == T.DEMOTE_EXEMPT
    table = table_of(proj)
    for n, key in enumerate(sorted(T.DEMOTE_EXEMPT)):
        assert table["checks"][key] == {"block": "on"}, key
        rows = share_rows(key, 0, 100, start=1 + 1000 * n)
        assert T.candidates(table, T.stats(rows, NOW, table=table), NOW) == [], key
    [ch] = T.candidates(table, T.stats(share_rows(SPARSE, 0, 100), NOW, table=table), NOW)
    assert (ch["key"], ch["direction"]) == (SPARSE, "demote")


def test_the_demotion_floor_is_twenty_rows(proj):
    """The one recorded rejection (2026-11-06) was "6 rows is too small a sample"."""
    assert T.MIN_ROWS == 20
    table = table_of(proj)
    assert T.candidates(table, T.stats(share_rows(SPARSE, 0, 19), NOW, table=table), NOW) == []
    [ch] = T.candidates(table, T.stats(share_rows(SPARSE, 0, 20), NOW, table=table), NOW)
    assert (ch["key"], ch["direction"]) == (SPARSE, "demote")


def test_a_pass_demotes_at_most_five_lowest_share_then_most_firings(proj):
    assert T.DEMOTE_CAP == 5
    table = table_of(proj)
    keys = [
        k
        for k in sorted(table["checks"])
        if T.tunable(k, table)
        and k not in T.DEMOTE_EXEMPT
        and table["checks"][k] == {"block": "on"}
    ][:8]
    assert len(keys) == 8
    plant = [(0, 40), (0, 20), (1, 40), (1, 30), (2, 40), (1, 20), (3, 40), (3, 30)]
    rows = []
    for n, (key, (work, total)) in enumerate(zip(keys, plant, strict=True)):
        rows += share_rows(key, work, total, start=1 + 1000 * n)
    got = [c["key"] for c in T.candidates(table, T.stats(rows, NOW, table=table), NOW)]
    # 0/40 before 0/20 (same share, more firings), then 1/40, 1/30, and 2/40 before 1/20 (both 5%, more firings).
    assert got == keys[:5], (got, keys)
    lines = T.auto_pass(proj, ME, "test", now=NOW, rows=rows)
    assert len(lines) == 5, lines
    assert sum(table_of(proj)["checks"][k] == {"block": "none"} for k in keys) == 5


def test_the_scratch_table_holds_no_live_tuned_records():
    """The tuner skips a recently tuned key, so a live `tuned` entry (a recent promote of agent-hint) must not reach the fixtures."""
    live = json.loads((REPO / E.TABLE_REL).read_text(encoding="utf-8"))
    live["tuned"] = {
        "agent-hint": {
            "direction": "promote",
            "from": {"block": "none"},
            "tuned_at": "2026-10-14T06:00:00Z",
            "review_after": "2026-10-28T06:00:00Z",
        }
    }
    assert planted_table(live)["tuned"] == {}


def test_the_commit_reminder_is_never_demoted(proj):
    """CLAUDE.md fixes the 15-minute commit reminder in code; the tuner demoted it on 2026-12-09. CONTROL: a non-exempt key with the same 0/100 evidence is demoted."""
    table = table_of(proj)
    assert table["checks"]["commit-remind"] == {"block": "on"}
    rows = share_rows("commit-remind", 0, 100, start=1)
    assert T.candidates(table, T.stats(rows, NOW, table=table), NOW) == []
    assert T.auto_pass(proj, ME, "test", now=NOW, rows=rows) == []
    assert table_of(proj)["checks"]["commit-remind"] == {"block": "on"}
    [ch] = T.candidates(table, T.stats(share_rows(SPARSE, 0, 100), NOW, table=table), NOW)
    assert (ch["key"], ch["direction"]) == (SPARSE, "demote")


def test_the_scheduled_freshness_check_is_never_demoted(proj):
    """Operator ruling 2026-11-21 (#5eb28959) orders the session to fix a scheduled workflow that stopped firing, and the fix is `gh workflow enable`, which the work measure (a commit or a tick) cannot see; the tuner demoted it 2026-12-12T19:33:14Z (eo-63ce92d2). CONTROL: a non-exempt key with the same 0/100 evidence is demoted."""
    table = table_of(proj)
    assert table["checks"]["scheduled-stale"] == {"block": "on"}
    rows = share_rows("scheduled-stale", 0, 100, start=1)
    assert T.candidates(table, T.stats(rows, NOW, table=table), NOW) == []
    assert T.auto_pass(proj, ME, "test", now=NOW, rows=rows) == []
    assert table_of(proj)["checks"]["scheduled-stale"] == {"block": "on"}
    [ch] = T.candidates(table, T.stats(share_rows(SPARSE, 0, 100), NOW, table=table), NOW)
    assert (ch["key"], ch["direction"]) == (SPARSE, "demote")


def _demoted_before_exemption(proj, key):
    table = table_of(proj)
    table["checks"][key] = {"block": "none"}
    table["tuned"] = {
        key: {
            "direction": "demote",
            "from": {"block": "on"},
            "tuned_at": "2026-10-13T00:00:00Z",
            "review_after": "2026-10-27T00:00:00Z",
            "evidence": "eo-00000001",
        }
    }
    (proj / E.TABLE_REL).write_text(T.render(table), encoding="utf-8")
    return table


def test_an_exempt_key_demoted_before_its_exemption_is_promoted_back_by_the_next_pass(proj):
    """RED before 2026-12-12: an exempt key the tuner had already demoted stayed off until a miss happened to follow it (commit-remind waited five hours for one), so an exemption fixed nothing in the live table and the only way back was a hand edit. Now the next pass restores the row the demotion took, with no outcome row needed. CONTROL: a non-exempt key demoted the same way with no miss stays off."""
    table = _demoted_before_exemption(proj, "scheduled-stale")
    [ch] = T.candidates(table, T.stats([], NOW, table=table), NOW)
    assert (ch["key"], ch["direction"], ch["from"], ch["to"]) == (
        "scheduled-stale",
        "promote",
        {"block": "none"},
        {"block": "on"},
    )
    assert "DEMOTE_EXEMPT" in ch["reason"]
    [line] = T.auto_pass(proj, ME, "test", now=NOW, rows=[])
    assert line.startswith("effort-tune: promoted scheduled-stale"), line
    after = table_of(proj)
    assert after["checks"]["scheduled-stale"] == {"block": "on"}
    assert after["tuned"]["scheduled-stale"]["direction"] == "promote"
    # CONTROL: the same record on a key outside DEMOTE_EXEMPT, with no miss, changes nothing.
    table = _demoted_before_exemption(proj, SPARSE)
    assert T.candidates(table, T.stats([], NOW, table=table), NOW) == []


def test_a_full_tuner_pass_keeps_every_exempt_check_on_in_the_state_file(proj):
    """Regression-gate debt 333fca01: nothing compared the effort table's contents after a tuner pass with DEMOTE_EXEMPT. A scratch table holds every exempt key `on`, and one automatic pass over a ledger that would demote them all (0 of 100 led to work, beside a non-exempt control) leaves each on in the file it wrote. CONTROL: the non-exempt key is demoted in the same pass."""
    # Hermetic: the exempt rows are set here on the fixture's table (only the rule's skeleton is the live file's), never taken from the live rows, so a real tuner run cannot turn this red.
    base = table_of(proj)
    for key in T.DEMOTE_EXEMPT:
        base["checks"][key] = {"block": "on"}
    base["tuned"] = {}

    def one_pass(keys):
        (proj / E.TABLE_REL).write_text(T.render(base), encoding="utf-8")
        rows = []
        for n, key in enumerate([*keys, SPARSE]):
            rows += share_rows(key, 0, 100, start=1 + 1000 * n)
        lines = T.auto_pass(proj, ME, "test", now=NOW, rows=rows)
        after = table_of(proj)
        for key in keys:
            assert after["checks"][key] == {"block": "on"}, (key, lines)
            assert (after.get("tuned") or {}).get(key, {}).get("direction") != "demote", key
        assert after["checks"][SPARSE] == {"block": "none"}, lines

    one_pass(sorted(T.DEMOTE_EXEMPT))
    # DEMOTE_CAP bounds one pass to a few demotions, so one pass per key is what catches a single key dropped from the set.
    for key in sorted(T.DEMOTE_EXEMPT):
        one_pass([key])
