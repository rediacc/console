"""The stop-hook retro's inputs (agent/plans/PLAN-stop-hook-retro-20260924.md, section 8).

R.10: `.blocklog-<me8>.jsonl` carries one row per BLOCKED stop, with the key the block led with, every other outstanding key it named, and the judge's flags when the judge blocked. The first retro had to grep a 222 MB transcript to count blocks per key; the next one reads this file.

The retro-order cases (R.11 to R.13) belong in this module as well.
"""

from __future__ import annotations

import importlib.util
import json
import shutil
import time

from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_judge_fixset_scope import timeout_fix_world


def blocklog_rows(fix) -> list[dict]:
    path = fix.stem(".blocklog-deadbeef.jsonl")
    if not path.is_file():
        return []
    return [json.loads(ln) for ln in path.read_text(encoding="utf-8").splitlines() if ln.strip()]


def test_r10_a_battery_block_writes_one_row_naming_its_keys(wl):
    """CONTROL: before R.10 no block left a row."""
    wl.brief_now()
    wl.hand_now()
    wl.add_item("- [ ] (deadbeef) open thing")
    wl.say("answer with no report section")
    got = wl.run()
    assert got.decision == "block", got.out[:300]
    rows = blocklog_rows(wl)
    assert len(rows) == 1, rows
    keys = {rows[0]["key"], *rows[0]["named"]}
    assert "open-items" in keys, rows[0]
    assert "no-remaining" in keys, rows[0]


def test_r10_inverse_an_allowed_stop_writes_no_row(wl):
    wl.brief_now()
    wl.hand_now()
    wl.say("all done")
    got = wl.run()
    assert got.decision == "allow", got.out[:300]
    assert blocklog_rows(wl) == []


def test_r10_a_judge_block_carries_the_judge_flags(wl):
    timeout_fix_world(wl, "grep -rn '\"timeout\"' .claude/settings.json")
    got = wl.runj()
    assert got.decision == "block", got.out[:300]
    rows = blocklog_rows(wl)
    judged = [r for r in rows if r["judge"]]
    assert judged, rows
    assert judged[-1]["judge"]["sweep"] is True, judged[-1]
    assert judged[-1]["judge"]["verdict"] == "continue", judged[-1]


# ---- R.12 and R.13: the retro order at PostCompact, the tracking item, and the brief ----------

RETRO_PLAN = "agent/plans/PLAN-stop-hook-retro-20260924.md"
# The planted rows' day: yesterday, so an order stays inside RETRO_REARM_DAYS (PLAN-experience-feedback.md P2). A fixed calendar date ages out of the window and the pair is ordered again.
DAY = time.strftime("%Y-%m-%d", time.gmtime(time.time() - 86400))


def day_at(hhmm: str) -> str:
    """A stamp on DAY at hh:mm."""
    return "%sT%s:00Z" % (DAY, hhmm)


def ledger(fix):
    return fix.proj / "agent" / "ledgers" / "stop-hook-retros.jsonl"


def ledger_rows(fix) -> list[dict]:
    path = ledger(fix)
    if not path.is_file():
        return []
    return [json.loads(ln) for ln in path.read_text(encoding="utf-8").splitlines() if ln.strip()]


def plant_rows(fix, *rows: dict) -> None:
    path = ledger(fix)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        for row in rows:
            fh.write(json.dumps(row) + "\n")


def ordered(band: str, from_off: int, to_off: int, at: str = "") -> dict:
    return {
        "ev": "ordered",
        "at": at or day_at("10:00"),
        "session": "deadbeef",
        "band": band,
        "transcript": "/t/lead.jsonl",
        "from_off": from_off,
        "to_off": to_off,
    }


def compact(fix, **extra):
    payload = {"session_id": fix.sid, "cwd": str(fix.proj), "transcript_path": str(fix.transcript)}
    payload.update(extra)
    env = dict(fix.env)
    env["CLAUDE_PROJECT_DIR"] = str(fix.proj)
    got = fix.python(["--post-compact"], stdin=json.dumps(payload), env=env)
    assert got.rc == 0, got.err[:300]
    return json.loads(got.out)["hookSpecificOutput"]["additionalContext"]


def retro_items(fix) -> list[str]:
    return [ln for ln in fix.wl_events().splitlines() if "stop-hook retro" in ln and '"add"' in ln]


def test_r12_post_compact_orders_the_retro_once(wl):
    """CONTROL: before R.12 the PostCompact briefing carried no retro order and wrote no row."""
    wl.plant_state("## Next action\n\nkeep going")
    wl.append_transcript(boundary(False))
    first = compact(wl)
    assert "STOP-HOOK RETRO" in first, first[-600:]
    assert "--retro-brief deadbeef post-compact" in first, first[-600:]
    assert "After reading the briefing above" in first, first[-600:]
    rows = ledger_rows(wl)
    assert [(r["ev"], r["band"], r["session"]) for r in rows] == [
        ("ordered", "post-compact", "deadbeef")
    ], rows
    assert rows[0]["to_off"] == wl.transcript.stat().st_size, rows
    assert "bytes 0-%d" % rows[0]["to_off"] in first, first[-600:]
    second = compact(wl)
    assert "STOP-HOOK RETRO" not in second, second[-600:]
    assert len(ledger_rows(wl)) == 1


def test_r12_the_missing_state_arm_orders_after_the_write(wl):
    wl.append_transcript(boundary(False))
    text = compact(wl)
    assert "After you write STATE.md" in text, text[-600:]


def test_r12_a_subagent_event_orders_nothing(wl):
    """CONTROL: the agent_id guard. Without it this event writes a row and carries the order."""
    wl.plant_state("## Next action\n\nkeep going")
    text = compact(wl, agent_id="agent_01xyz", agent_type="Explore")
    assert "STOP-HOOK RETRO" not in text, text[-600:]
    assert ledger_rows(wl) == []


def test_r13_one_ordered_row_is_one_owned_item_across_two_stops(wl):
    """CONTROL: before R.13 an ordered row produced no item at all."""
    wl.brief_now()
    wl.hand_now()
    plant_rows(wl, ordered("early", 0, 500))
    wl.say("all done")
    got = wl.run()
    assert got.decision == "block", got.out[:300]
    assert "stop-hook retro early %s" % DAY.replace("-", "") in got.out, got.out[:600]
    wl.run()
    items = retro_items(wl)
    assert len(items) == 1, items
    assert json.loads(items[0])["o"] == "deadbeef", items[0]
    tracked = [r for r in ledger_rows(wl) if r["ev"] == "tracked"]
    assert len(tracked) == 1, tracked
    assert tracked[0]["band"] == "early", tracked


def test_r13_an_allowed_world_without_a_ledger_adds_nothing(wl):
    """INVERSE: no ordered row, no item, no ledger file."""
    wl.brief_now()
    wl.hand_now()
    wl.say("all done")
    assert wl.run().decision == "allow"
    assert retro_items(wl) == []
    assert not ledger(wl).exists()


def test_r13_retro_brief_prints_the_id_and_the_previous_range_end(wl):
    """CONTROL: before R.13 the verb did not exist."""
    plan = wl.proj / "agent" / "plans" / "PLAN-stop-hook-demo.md"
    plan.parent.mkdir(parents=True, exist_ok=True)
    plan.write_text("# demo\n\n- [x] **D1** a landed box\n- [ ] **D2** an open box\n")
    wl.stem(".blocklog-deadbeef.jsonl").write_text(
        json.dumps(
            {
                "at": day_at("11:00"),
                "key": "no-remaining",
                "named": ["open-items"],
                "judge": {},
            }
        )
        + "\n"
        + json.dumps({"at": day_at("09:00"), "key": "before-the-range", "named": [], "judge": {}})
        + "\n"
    )
    plant_rows(
        wl,
        ordered("early", 0, 100),
        {"ev": "saved", "session": "deadbeef", "band": "early", "item": "aaaa0001"},
        ordered("late", 100, 250, at=day_at("12:00")),
    )
    got = wl.cli("--retro-brief", "deadbeef", "late")
    assert got.rc == 0, got.err[:300]
    tracked = [r for r in ledger_rows(wl) if r["ev"] == "tracked"]
    assert len(tracked) == 1, tracked
    assert tracked[0]["band"] == "late", tracked
    assert "#%s" % tracked[0]["item"] in got.out, got.out[:400]
    assert "bytes 100-250" in got.out, got.out[:800]
    assert "PLAN-stop-hook-demo.md [ ] D2" in got.out, got.out
    assert "[x] D1" in got.out, got.out
    assert "led by no-remaining: 1" in got.out, got.out
    assert "before-the-range" not in got.out, got.out
    again = wl.cli("--retro-brief", "deadbeef", "late")
    assert len([r for r in ledger_rows(wl) if r["ev"] == "tracked"]) == 1, again.out[:200]
    assert len(retro_items(wl)) == 1


def test_r13_retro_brief_refuses_an_unknown_band(wl):
    got = wl.cli("--retro-brief", "deadbeef", "sometime")
    assert got.rc == 2, got.err
    assert "early, late, post-compact" in got.err, got.err
    assert not ledger(wl).exists()


def test_r13_a_tick_with_the_plan_path_writes_the_saved_row(wl):
    """CONTROL: before R.13 a ticked retro item left no saved row."""
    plan = wl.proj / RETRO_PLAN
    plan.parent.mkdir(parents=True, exist_ok=True)
    plan.write_text(
        "# retro\n\n- [ ] **R20260924.1** one\n- [ ] **R20260924.2** two\n- [x] **R20260924.3** three\n"
    )
    plant_rows(wl, ordered("early", 0, 500))
    wl.cli("--retro-brief", "deadbeef", "early")
    item = next(r["item"] for r in ledger_rows(wl) if r["ev"] == "tracked")
    ticked = wl.cli("--tick", "deadbeef", item, "%s:1 nocommit:research" % RETRO_PLAN)
    assert ticked.rc == 0, ticked.err[:300]
    wl.brief_now()
    wl.hand_now()
    wl.say("all done")
    wl.run()
    saved = [r for r in ledger_rows(wl) if r["ev"] == "saved"]
    assert len(saved) == 1, ledger_rows(wl)
    assert (saved[0]["plan"], saved[0]["tasks_open"], saved[0]["tasks_total"]) == (RETRO_PLAN, 2, 3)
    wl.run()
    assert len([r for r in ledger_rows(wl) if r["ev"] == "saved"]) == 1


def test_r13_a_leased_item_writes_the_dispatched_row_once(wl):
    """CONTROL: before R.13 a lease on the retro item left no dispatched row."""
    plant_rows(wl, ordered("early", 0, 500))
    wl.cli("--retro-brief", "deadbeef", "early")
    item = next(r["item"] for r in ledger_rows(wl) if r["ev"] == "tracked")
    leased = wl.cli("--lease", "deadbeef", item, "+60", "worker:bw9", "the retro Plan agent")
    assert leased.rc == 0, leased.err[:300]
    wl.say("waiting on the retro agent")
    wl.run()
    wl.run()
    dispatched = [r for r in ledger_rows(wl) if r["ev"] == "dispatched"]
    assert [(r["item"], r["agent"]) for r in dispatched] == [(item, "bw9")], ledger_rows(wl)


# ---- R.16 and R.17: attribute the compaction, window from the last reviewed retro, `voided` ----------


def _now_stamp(ago: float = 0.0) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() - ago))


def boundary(sidechain: bool, agent: str = "", ago: float = 2.0) -> dict:
    """The `compact_boundary` record, in the shape measured in agent-a149262d8b6a1601f.jsonl line 7512."""
    rec = {
        "type": "system",
        "subtype": "compact_boundary",
        "isSidechain": sidechain,
        "timestamp": _now_stamp(ago),
        "sessionId": "deadbeef",
        "compactMetadata": {"trigger": "auto", "postTokens": 5941},
    }
    if agent:
        rec["agentId"] = agent
    return rec


def plant_subagent_boundary(fix, agent: str = "a149262d8b6a1601f") -> None:
    sub = fix.transcript.with_suffix("") / "subagents"
    sub.mkdir(parents=True, exist_ok=True)
    (sub / ("agent-%s.jsonl" % agent)).write_text(
        json.dumps({"type": "user", "isSidechain": True, "message": {"content": "go"}})
        + "\n"
        + json.dumps(boundary(True, agent))
        + "\n",
        encoding="utf-8",
    )


def ctx_fresh(fix):
    path = fix.stem(".state-deadbeef.json")
    if not path.is_file():
        return None
    return json.loads(path.read_text(encoding="utf-8")).get("ctx_fresh")


def test_r16_a_subagent_compaction_in_the_measured_shape_orders_nothing(wl):
    """CONTROL, the payload measured at 19:01:44Z: the LEAD's session_id and transcript_path, NO agent_id, and the boundary only in a subagents/agent-X.jsonl. Before R.16 this wrote the lead's post-compact row, carried the order and stamped the lead's ctx_fresh."""
    wl.plant_state("## Next action\n\nkeep going")
    plant_subagent_boundary(wl)
    text = compact(wl)
    assert "STOP-HOOK RETRO" not in text, text[-600:]
    assert ledger_rows(wl) == [], ledger_rows(wl)
    assert ctx_fresh(wl) is None, ctx_fresh(wl)
    assert text.startswith("This compaction is sub-agent a149262d8b6a1601f's"), text[:300]


def test_r16_inverse_a_lead_boundary_orders_one_row(wl):
    wl.plant_state("## Next action\n\nkeep going")
    plant_subagent_boundary(wl)
    wl.append_transcript(boundary(False))
    text = compact(wl)
    assert "--retro-brief deadbeef post-compact" in text, text[-600:]
    assert [(r["ev"], r["band"]) for r in ledger_rows(wl)] == [("ordered", "post-compact")]
    assert (ctx_fresh(wl) or {}).get("why") == "post-compact", ctx_fresh(wl)
    assert "sub-agent" not in text[:200], text[:200]


def test_r16_an_old_lead_boundary_is_unknown_and_orders_nothing(wl):
    """The Decision: an owner that cannot be determined orders no retro and leaves ctx_fresh alone. The lead's own boundary 16:25Z was 2.5 hours old at 19:01Z."""
    wl.plant_state("## Next action\n\nkeep going")
    wl.append_transcript(boundary(False, ago=9000))
    text = compact(wl)
    assert "STOP-HOOK RETRO" not in text, text[-600:]
    assert ledger_rows(wl) == []
    assert ctx_fresh(wl) is None
    assert "sub-agent" not in text[:200], text[:200]


def test_r16_mutant_the_agent_id_only_guard_lets_the_control_write_a_row(wl, tmp_path):
    """MUTANT: revert handle_post_compact's attribution to R.12's `not event.get("agent_id")` guard in a copy of the stop directory; the measured-shape control then writes the lead's row again."""
    src = wl.hook.parent
    dst = tmp_path / "hooks" / "stop"
    shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copytree(
        src.parent / "context", dst.parent / "context", ignore=shutil.ignore_patterns("__pycache__")
    )
    checks = dst / "wl_checks.py"
    body = checks.read_text(encoding="utf-8")
    real = "owner = _compaction_owner(event, sid)"
    assert real in body, "the attribution call moved; update the mutant"
    checks.write_text(
        body.replace(real, 'owner = "agent:x" if event.get("agent_id") else "lead"', 1),
        encoding="utf-8",
    )
    wl.hook = dst / wl.hook.name
    wl.plant_state("## Next action\n\nkeep going")
    plant_subagent_boundary(wl)
    text = compact(wl)
    assert "STOP-HOOK RETRO" in text, text[-600:]
    assert [(r["ev"], r["band"]) for r in ledger_rows(wl)] == [("ordered", "post-compact")]


def test_r17_the_brief_window_starts_at_the_last_saved_retro(wl):
    """CONTROL: before R.17 the window and `since` started at the newest `ordered` row, here the unreviewed post-compact at 12:00Z, which hid the 11:00Z block."""
    wl.stem(".blocklog-deadbeef.jsonl").write_text(
        json.dumps({"at": day_at("11:00"), "key": "unreviewed", "named": [], "judge": {}})
        + "\n"
        + json.dumps({"at": day_at("09:00"), "key": "reviewed", "named": [], "judge": {}})
        + "\n"
    )
    plant_rows(
        wl,
        ordered("late", 0, 100, at=day_at("10:00")),
        {"ev": "saved", "session": "deadbeef", "band": "late", "item": "aaaa0001"},
        ordered("post-compact", 100, 300, at=day_at("12:00")),
        ordered("early", 300, 400, at=day_at("13:00")),
    )
    got = wl.cli("--retro-brief", "deadbeef", "early")
    assert got.rc == 0, got.err[:300]
    assert "bytes 100-400" in got.out, got.out[:800]
    assert "led by unreviewed: 1" in got.out, got.out
    assert "reviewed: 1" not in got.out.replace("unreviewed: 1", ""), got.out


def test_r17_a_voided_pair_gets_no_item_and_can_be_ordered_again(wl):
    """CONTROL: before R.17 there was no `voided` event, so sync tracked the misattributed row and the dedupe key stayed taken."""
    plant_rows(wl, ordered("post-compact", 0, 500))
    spec = importlib.util.spec_from_file_location(
        "_t_ctx_budget", wl.hook.parents[1] / "context" / "ctx_budget.py"
    )
    assert spec is not None
    assert spec.loader is not None
    cb = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(cb)
    cb.retro_void(wl.proj, "deadbeef", "post-compact", "sub-agent X compaction")
    assert ledger_rows(wl)[-1]["ev"] == "voided", ledger_rows(wl)
    assert cb.retro_ordered(cb.retro_rows(wl.proj), "deadbeef", "post-compact") is None
    wl.brief_now()
    wl.hand_now()
    wl.say("all done")
    got = wl.run()
    assert retro_items(wl) == [], got.out[:400]
    assert not [r for r in ledger_rows(wl) if r["ev"] == "tracked"], ledger_rows(wl)
    wl.plant_state("## Next action\n\nkeep going")
    wl.append_transcript(boundary(False))
    text = compact(wl)
    assert "--retro-brief deadbeef post-compact" in text, text[-600:]
    live = [r for r in ledger_rows(wl) if r["ev"] == "ordered"]
    assert len(live) == 2, live
    assert live[-1]["from_off"] == 0, live[-1]


# ---- the rearm: a covered band is due again after RETRO_REARM_DAYS (PLAN-experience-feedback.md P2) ----------


def _days_ago(days: float) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - days * 86400))


def load_ctx(fix):
    spec = importlib.util.spec_from_file_location(
        "_t_ctx_budget_rearm", fix.hook.parents[1] / "context" / "ctx_budget.py"
    )
    assert spec is not None
    assert spec.loader is not None
    cb = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(cb)
    return cb


def test_rearm_control_a_six_day_old_order_still_dedupes(wl):
    """CONTROL: a covered band inside the window orders nothing, as before the rearm."""
    plant_rows(
        wl,
        ordered("post-compact", 0, 10, at=_days_ago(6)),
        {"ev": "tracked", "session": "deadbeef", "band": "post-compact", "item": "aaaa0001"},
        {"ev": "saved", "session": "deadbeef", "band": "post-compact", "item": "aaaa0001"},
    )
    wl.plant_state("## Next action\n\nkeep going")
    wl.append_transcript(boundary(False))
    text = compact(wl)
    assert "STOP-HOOK RETRO" not in text, text[-600:]
    assert [r["ev"] for r in ledger_rows(wl)] == ["ordered", "tracked", "saved"], ledger_rows(wl)


def test_rearm_an_eight_day_old_order_orders_again_after_the_saved_window(wl):
    """An order older than RETRO_REARM_DAYS frees its pair: a `rearmed` row retires the old generation, the new order's window starts after the retired `saved` retro, and the next stop tracks it with a fresh item."""
    plant_rows(
        wl,
        ordered("post-compact", 0, 10, at=_days_ago(8)),
        {"ev": "tracked", "session": "deadbeef", "band": "post-compact", "item": "aaaa0001"},
        {"ev": "saved", "session": "deadbeef", "band": "post-compact", "item": "aaaa0001"},
    )
    wl.plant_state("## Next action\n\nkeep going")
    wl.append_transcript(boundary(False))
    text = compact(wl)
    assert "--retro-brief deadbeef post-compact" in text, text[-600:]
    rows = ledger_rows(wl)
    assert [r["ev"] for r in rows] == ["ordered", "tracked", "saved", "rearmed", "ordered"], rows
    assert rows[-1]["from_off"] == 10, rows[-1]
    assert "bytes 10-%d" % rows[-1]["to_off"] in text, text[-600:]
    again = compact(wl)
    assert "STOP-HOOK RETRO" not in again, again[-600:]
    wl.brief_now()
    wl.hand_now()
    wl.say("all done")
    wl.run()
    tracked = [r for r in ledger_rows(wl) if r["ev"] == "tracked"]
    assert len(tracked) == 2, tracked
    assert tracked[-1]["item"] != "aaaa0001", tracked


def test_rearm_retro_live_is_idempotent_and_keeps_the_retired_generation(wl):
    cb = load_ctx(wl)
    rows = [
        ordered("early", 0, 10, at=_days_ago(9)),
        {"ev": "saved", "session": "deadbeef", "band": "early", "item": "aaaa0001"},
        {"ev": "rearmed", "session": "deadbeef", "band": "early"},
        ordered("early", 10, 20),
    ]
    once = cb.retro_live(rows)
    assert [(r["ev"], r["band"]) for r in once] == [
        ("ordered", "early#1"),
        ("saved", "early#1"),
        ("ordered", "early"),
    ], once
    assert cb.retro_live(once) == once
    assert cb.retro_ordered(rows, "deadbeef", "early") is rows[3]
    start = cb.retro_window_start(once, "deadbeef", before=once[-1])
    assert start is not None
    assert start["to_off"] == 10, start


def test_rearm_an_unparseable_stamp_dedupes(wl):
    cb = load_ctx(wl)
    rows = [ordered("late", 0, 10, at="not-a-stamp")]
    assert cb.retro_ordered(rows, "deadbeef", "late") is rows[0]


def test_rearm_a_stale_order_is_none(wl):
    cb = load_ctx(wl)
    assert (
        cb.retro_ordered([ordered("late", 0, 10, at=_days_ago(7.01))], "deadbeef", "late") is None
    )


def test_rearm_a_rearmed_row_with_no_earlier_rows_makes_no_generation(wl):
    """A `rearmed` row that retires nothing must not bump the generation: the next real rearm is `#1`."""
    cb = load_ctx(wl)
    rows = [
        {"ev": "rearmed", "session": "deadbeef", "band": "early"},
        ordered("early", 0, 10, at=_days_ago(9)),
        {"ev": "rearmed", "session": "deadbeef", "band": "early"},
        ordered("early", 10, 20),
    ]
    got = cb.retro_live(rows)
    assert [(r["ev"], r["band"]) for r in got] == [("ordered", "early#1"), ("ordered", "early")], (
        got
    )
    control = cb.retro_live(rows[1:])
    assert [r["band"] for r in control] == ["early#1", "early"], control


def test_rearm_order_row_inside_the_window_appends_nothing(wl):
    cb = load_ctx(wl)
    first = cb.retro_order_row(wl.proj, "deadbeef", "early", wl.transcript)
    second = cb.retro_order_row(wl.proj, "deadbeef", "early", wl.transcript)
    assert second == first
    assert [r["ev"] for r in ledger_rows(wl)] == ["ordered"], ledger_rows(wl)


# ---- SessionStart source=compact is attributed too (retro writer A's finding #d85ee, second retro) ----


def session_start(fix, source: str) -> None:
    """The SessionStart payload in the measured PostCompact shape: the LEAD's session_id and transcript_path, no agent_id."""
    payload = {
        "session_id": fix.sid,
        "cwd": str(fix.proj),
        "transcript_path": str(fix.transcript),
        "source": source,
    }
    env = dict(fix.env)
    env["CLAUDE_PROJECT_DIR"] = str(fix.proj)
    got = fix.python(["--session-start"], stdin=json.dumps(payload), env=env)
    assert got.rc == 0, got.err[:300]


def test_session_start_compact_of_a_subagent_leaves_ctx_fresh_alone(wl):
    """CONTROL: before the fix handle_session_start called mark_context_fresh for source=compact with no attribution, so a sub-agent's compaction stamped the lead's ctx_fresh here even after R.16 gated handle_post_compact."""
    plant_subagent_boundary(wl)
    session_start(wl, "compact")
    assert ctx_fresh(wl) is None, ctx_fresh(wl)


def test_session_start_compact_of_the_lead_marks_ctx_fresh(wl):
    plant_subagent_boundary(wl)
    wl.append_transcript(boundary(False))
    session_start(wl, "compact")
    assert (ctx_fresh(wl) or {}).get("why") == "session-start:compact", ctx_fresh(wl)


def test_session_start_of_a_new_session_still_marks_ctx_fresh(wl):
    """A startup or resume is always the lead's own: no attribution is asked for."""
    plant_subagent_boundary(wl)
    session_start(wl, "startup")
    assert (ctx_fresh(wl) or {}).get("why") == "session-start:startup", ctx_fresh(wl)


# ---- the ledgers' new home, <git-common-dir>/rediacc-worklist/ (R20261117.8) ----------------------


def ledger_world(tmp_path, monkeypatch):
    """A repository with a `.git` directory, a worklist directory beside it, and no store override."""
    repo = tmp_path / "repo"
    (repo / ".git").mkdir(parents=True)
    wl_dir = tmp_path / "tmp" / "claude-worklist"
    wl_dir.mkdir(parents=True)
    monkeypatch.delenv("WORKLIST_STORE_DIR", raising=False)
    monkeypatch.chdir(repo)
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(repo))
    return repo, wl_dir / "wl.md"


def row(at, key):
    return json.dumps({"at": at, "key": key, "named": [], "judge": {}}) + "\n"


def test_r8_the_ledger_path_moves_into_the_common_git_dir_and_keeps_its_name(tmp_path, monkeypatch):
    store = wlfix.import_wl("wl_store")
    repo, worklist = ledger_world(tmp_path, monkeypatch)
    legacy = worklist.with_suffix(".blocklog-deadbeef.jsonl")
    assert store.ledger_path(legacy, repo) == repo / ".git" / "rediacc-worklist" / legacy.name
    assert store.ledger_paths(legacy, repo) == [
        legacy,
        repo / ".git" / "rediacc-worklist" / legacy.name,
    ]
    # CONTROL: a store override (a fixture, another tree) keeps the old path, and so does a tree with no git dir.
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path))
    assert store.ledger_path(legacy, repo) == legacy
    assert store.ledger_paths(legacy, repo) == [legacy]
    monkeypatch.delenv("WORKLIST_STORE_DIR")
    bare = tmp_path / "bare"
    bare.mkdir()
    assert store.ledger_path(legacy, bare) == legacy


def test_r8_a_linked_trees_ledger_is_the_common_dirs(tmp_path, monkeypatch):
    store = wlfix.import_wl("wl_store")
    repo, worklist = ledger_world(tmp_path, monkeypatch)
    admin = repo / ".git" / "worktrees" / "lease1"
    admin.mkdir(parents=True)
    (admin / "commondir").write_text("../..\n")
    tree = tmp_path / "lease1"
    tree.mkdir()
    (tree / ".git").write_text("gitdir: %s\n" % admin)
    legacy = worklist.with_suffix(".judge-deadbeef.jsonl")
    assert store.ledger_path(legacy, tree) == store.ledger_path(legacy, repo)


def test_r8_the_block_log_and_the_judge_log_are_written_to_the_new_path(tmp_path, monkeypatch):
    checks = wlfix.import_wl("wl_checks")
    judge = wlfix.import_wl("wl_judge")
    repo, worklist = ledger_world(tmp_path, monkeypatch)
    checks.blocklog(worklist, "deadbeef", "no-remaining")
    new = repo / ".git" / "rediacc-worklist" / worklist.with_suffix(".blocklog-deadbeef.jsonl").name
    assert [json.loads(ln)["key"] for ln in new.read_text().splitlines()] == ["no-remaining"]
    assert not worklist.with_suffix(".blocklog-deadbeef.jsonl").exists()
    path = judge.judge_log_path(worklist, "deadbeef")
    assert path.parent == repo / ".git" / "rediacc-worklist"
    judge.log_verdict(path, "continue", "work remains")
    assert judge.continue_streak(path) == 1
    assert not worklist.with_suffix(".judge-deadbeef.jsonl").exists()


def test_r8_the_retro_counts_rows_from_both_paths_once_each_in_time_order(tmp_path, monkeypatch):
    retro = wlfix.import_wl("wl_retro")
    store = wlfix.import_wl("wl_store")
    repo, worklist = ledger_world(tmp_path, monkeypatch)
    legacy = worklist.with_suffix(".blocklog-deadbeef.jsonl")
    legacy.write_text(row("2026-12-02T10:00:00Z", "old-a") + row("2026-12-02T12:00:00Z", "old-b"))
    new = store.ledger_path(legacy, repo)
    new.parent.mkdir(parents=True)
    new.write_text(row("2026-12-02T11:00:00Z", "new-a") + row("2026-12-02T13:00:00Z", "new-b"))
    got = retro._ledger_since(legacy, "2026-12-02T09:00:00Z", repo)
    assert [r["key"] for r in got] == ["old-a", "new-a", "old-b", "new-b"]
    # The window start still cuts both paths.
    assert [r["key"] for r in retro._ledger_since(legacy, "2026-12-02T11:30:00Z", repo)] == [
        "old-b",
        "new-b",
    ]
    shown = retro._ledger_shown(legacy, repo)
    assert str(new) in shown
    assert str(legacy) in shown


def test_r8_with_only_the_old_path_the_retro_reads_it_and_names_one_path(tmp_path, monkeypatch):
    retro = wlfix.import_wl("wl_retro")
    repo, worklist = ledger_world(tmp_path, monkeypatch)
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path))
    legacy = worklist.with_suffix(".blocklog-deadbeef.jsonl")
    legacy.write_text(row("2026-12-02T10:00:00Z", "old-a"))
    assert [r["key"] for r in retro._ledger_since(legacy, "", repo)] == ["old-a"]
    assert retro._ledger_shown(legacy, repo) == str(legacy)


def lease_of(repo):
    """A linked tree of `repo` the way a lease is cut: a `.git` file naming an admin dir with a `commondir`."""
    admin = repo / ".git" / "worktrees" / "lease1"
    admin.mkdir(parents=True)
    (admin / "commondir").write_text("../..\n")
    tree = repo / ".claude" / "worktrees" / "lease1"
    tree.mkdir(parents=True)
    (tree / ".git").write_text("gitdir: %s\n" % admin)
    return tree


def test_r8_the_admissions_and_tick_refusal_logs_land_in_the_common_git_dir_from_a_lease(
    tmp_path, monkeypatch
):
    admit = wlfix.import_wl("wl_admit")
    cli = wlfix.import_wl("wl_cli")
    monkeypatch.setattr(cli, "C", wlfix.import_wl("wl_core"))
    repo, worklist = ledger_world(tmp_path, monkeypatch)
    tree = lease_of(repo)
    monkeypatch.chdir(tree)
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(tree))
    home = repo / ".git" / "rediacc-worklist"
    assert admit.record_hits(worklist, "deadbeef", [("fam", "span")], "sig1")
    cli._log_tick_refusal(worklist, "deadbeef", "abc12345", "evidence", "why")
    assert (home / "wl.md.admissions-deadbeef.jsonl").is_file()
    assert (home / "wl.tick-refusals-deadbeef.jsonl").is_file()
    assert not list(worklist.parent.glob("*admissions*"))
    assert not list(worklist.parent.glob("*tick-refusals*"))
    rows = [
        json.loads(ln) for ln in (home / "wl.tick-refusals-deadbeef.jsonl").read_text().splitlines()
    ]
    assert [r["id"] for r in rows] == ["abc12345"]


def test_r8_with_a_store_override_both_logs_stay_beside_the_worklist(tmp_path, monkeypatch):
    admit = wlfix.import_wl("wl_admit")
    cli = wlfix.import_wl("wl_cli")
    monkeypatch.setattr(cli, "C", wlfix.import_wl("wl_core"))
    repo, worklist = ledger_world(tmp_path, monkeypatch)
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path))
    assert admit.record_hits(worklist, "deadbeef", [("fam", "span")], "sig1")
    cli._log_tick_refusal(worklist, "deadbeef", "abc12345", "evidence", "why")
    assert (worklist.parent / "wl.md.admissions-deadbeef.jsonl").is_file()
    assert (worklist.parent / "wl.tick-refusals-deadbeef.jsonl").is_file()
    assert not (repo / ".git" / "rediacc-worklist").exists()
