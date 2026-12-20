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
