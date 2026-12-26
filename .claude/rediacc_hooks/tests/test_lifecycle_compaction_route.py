"""The compaction briefing reaches the model through SessionStart, not PostCompact.

Claude Code rejects `hookSpecificOutput` on a PostCompact answer ("Hook JSON output validation failed", compaction of 2026-12-20T07:50Z), so the STATE.md briefing was dropped and the operator had to ask for it after every compaction. `lifecycle.route_compaction` runs the post-compact members under SessionStart(source=compact) and makes the PostCompact call a no-op.
"""

from __future__ import annotations

import json
import subprocess
import sys

from rediacc_hooks import lifecycle

RUNNER = lifecycle.repo_root() / ".claude" / "rediacc_hooks" / "lifecycle.py"


def test_session_start_compact_runs_the_post_compact_members():
    payload = json.dumps({"source": "compact", "session_id": "d778be9d-0000"})
    key, event, lead = lifecycle.route_compaction("session-start", payload)
    assert key == "post-compact"
    assert event == "SessionStart"
    assert "agent/d778be9d/STATE.md" in lead


def test_other_session_starts_keep_their_own_pattern():
    for source in ("startup", "resume", "clear", ""):
        payload = json.dumps({"source": source, "session_id": "abc"})
        assert lifecycle.route_compaction("session-start", payload) == ("session-start", None, None)
    assert lifecycle.route_compaction("stop", "{}") == ("stop", None, None)


def test_post_compact_call_runs_nothing_and_prints_nothing():
    assert lifecycle.route_compaction("post-compact", "{}") == (None, None, None)
    proc = subprocess.run(
        [sys.executable, str(RUNNER), "post-compact"],
        input="{}",
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0
    assert proc.stdout == ""


def test_retarget_names_session_start_and_puts_the_lead_first():
    merged = json.dumps(
        {
            "systemMessage": "PostCompact: STATE.md fresh",
            "hookSpecificOutput": {"hookEventName": "PostCompact", "additionalContext": "BRIEFING"},
        }
    )
    doc = json.loads(lifecycle.retarget_event(merged, "SessionStart", "LEAD"))
    assert doc["hookSpecificOutput"]["hookEventName"] == "SessionStart"
    assert doc["hookSpecificOutput"]["additionalContext"] == "LEAD\n\nBRIEFING"
    assert doc["systemMessage"] == "PostCompact: STATE.md fresh"


def test_retarget_of_an_empty_answer_still_carries_the_lead():
    doc = json.loads(lifecycle.retarget_event("", "SessionStart", "LEAD"))
    assert doc["hookSpecificOutput"] == {
        "hookEventName": "SessionStart",
        "additionalContext": "LEAD",
    }


def test_answer_runs_the_post_compact_members_and_answers_as_session_start(monkeypatch):
    """Review abc7e197.1: the seam main() calls. A SessionStart(compact) call runs the post-compact pattern and its PostCompact answer comes back as SessionStart with the lead first; a PostCompact call runs nothing."""
    ran = []

    def fake(key, _payload, **_kwargs):
        ran.append(key)
        body = {
            "hookSpecificOutput": {"hookEventName": "PostCompact", "additionalContext": "BRIEFING"}
        }
        return 0, json.dumps(body) + "\n", ""

    monkeypatch.setattr(lifecycle, "run_pattern", fake)
    rc, out, _err = lifecycle.answer(
        "session-start", json.dumps({"source": "compact", "session_id": "d778be9d-x"}), {}
    )
    assert rc == 0
    assert ran == ["post-compact"]
    doc = json.loads(out)
    assert doc["hookSpecificOutput"]["hookEventName"] == "SessionStart"
    assert doc["hookSpecificOutput"]["additionalContext"].startswith("COMPACTION JUST HAPPENED")
    assert doc["hookSpecificOutput"]["additionalContext"].endswith("BRIEFING")
    # CONTROL: a plain session start runs its own pattern and is passed through untouched.
    ran.clear()
    _rc, out2, _ = lifecycle.answer("session-start", json.dumps({"source": "startup"}), {})
    assert ran == ["session-start"]
    assert json.loads(out2)["hookSpecificOutput"]["hookEventName"] == "PostCompact"
    ran.clear()
    assert lifecycle.answer("post-compact", "{}", {}) == (0, "", "")
    assert ran == []


def test_a_compaction_with_no_session_id_still_names_state_md():
    """Review abc7e197.4."""
    _key, _event, lead = lifecycle.route_compaction(
        "session-start", json.dumps({"source": "compact"})
    )
    assert "STATE.md" in lead


def test_a_non_object_specific_answer_is_kept_as_context():
    """Review abc7e197.3."""
    doc = json.loads(
        lifecycle.retarget_event(json.dumps({"hookSpecificOutput": "text"}), "SessionStart", "LEAD")
    )
    assert doc["hookSpecificOutput"]["hookEventName"] == "SessionStart"
    assert doc["hookSpecificOutput"]["additionalContext"] == "LEAD\n\ntext"


def _briefing(state_len, rest_len):
    state = "=== your agent/<you>/STATE.md (what is true now) ===\n" + ("S" * 79 + "\n") * (
        state_len // 80
    )
    rules = "=== agent/RULES.md (settled facts) ===\n" + ("R" * 79 + "\n") * (rest_len // 160)
    traps = "=== docs/agent-reference/TRAPS.md titles ===\n" + ("T" * 79 + "\n") * (rest_len // 160)
    return "preamble line\n\n" + state + rules + traps, state


def test_an_oversized_briefing_keeps_state_md_whole_under_the_inline_limit():
    # The compaction of 2026-12-21T06:28Z: a 57,872-character briefing passed the harness's 10,000-character inline limit, so only a 2 KB preview reached the model and STATE.md sat in a side file.
    text, state = _briefing(7200, 50000)
    merged = json.dumps({"hookSpecificOutput": {"additionalContext": text}})
    ctx = json.loads(lifecycle.retarget_event(merged, "SessionStart", "LEAD"))[
        "hookSpecificOutput"
    ]["additionalContext"]
    assert len(ctx) <= lifecycle.INLINE_LIMIT
    assert ctx.startswith("LEAD")
    assert state.strip() in ctx
    assert "agent/RULES.md" in ctx  # a dropped section is still named, with where to read it


def test_a_state_md_past_the_limit_is_cut_with_a_pointer():
    text, _ = _briefing(20000, 100)
    merged = json.dumps({"hookSpecificOutput": {"additionalContext": text}})
    ctx = json.loads(lifecycle.retarget_event(merged, "SessionStart", "LEAD"))[
        "hookSpecificOutput"
    ]["additionalContext"]
    assert len(ctx) <= lifecycle.INLINE_LIMIT
    assert "cut" in ctx.lower()


def test_a_small_briefing_passes_unchanged():
    text, _ = _briefing(800, 800)
    merged = json.dumps({"hookSpecificOutput": {"additionalContext": text}})
    ctx = json.loads(lifecycle.retarget_event(merged, "SessionStart", "LEAD"))[
        "hookSpecificOutput"
    ]["additionalContext"]
    assert ctx == "LEAD\n\n" + text


def test_every_dropped_section_is_named_even_when_their_headers_are_long():
    # Review 39f57830.1: a 400-character reserve let a long list of dropped headers be cut at the limit, so the last ones went unnamed.
    state = "=== your agent/<you>/STATE.md ===\n" + ("S" * 79 + "\n") * 110
    extra = "".join(
        "=== section %02d %s ===\n" % (i, "x" * (150 if i % 2 else 400)) + ("R" * 79 + "\n") * 60
        for i in range(12)
    )
    text = "preamble\n\n" + state + extra
    out = lifecycle.fit_inline(text)
    assert len(out) <= lifecycle.INLINE_LIMIT
    # 110 STATE lines (8,800 characters) plus the reserve for twelve headers pass the limit, so STATE.md is the one cut, with its pointer.
    assert "STATE.md cut" in out
    assert ("x" * 400) not in out  # a 400-character header is capped at HEADER_CAP
    for i in range(12):
        assert "=== section %02d" % i in out


def test_a_preamble_past_the_limit_still_stays_under_it():
    # Review c1696fe9.1: with no room left after the preamble, the STATE stub and the note must not push the text past the limit.
    text = "P" * 12000 + "\n=== your agent/<you>/STATE.md ===\nS\n=== agent/RULES.md ===\nR\n"
    out = lifecycle.fit_inline(text)
    assert len(out) <= lifecycle.INLINE_LIMIT
    assert out.endswith("read STATE.md with the Read tool]")  # the cut says so (review 90fecf3c.3)
