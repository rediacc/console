#!/usr/bin/env python3
"""Controls for the context-band hooks, plus the controls on those controls.

A check that cannot fail is worse than no check, so this suite has two halves. The first half asserts the hooks behave (fires here, silent there, resets on PostCompact, never exits 2). The second half MUTATES the hooks -- breaks each behaviour on purpose in a scratch copy -- and asserts the first half goes RED. A green run therefore means both "the hooks work" and "these assertions
can detect them not working".

Everything runs against synthetic transcripts in a temp tree. It touches no live state, no live transcript, and nothing in the repo.

Run: python3 .claude/hooks/context/test-context-bands.py
"""

import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ctx_budget as B

HERE = Path(__file__).resolve().parent

# `rediacc_ci.runtmp`, loaded BY FILE rather than through a `sys.path` hop (test_canonical_sys_path_hop.py freezes those): a pid-stamped run directory, removed at exit and swept by the next run when this one was killed before `atexit` could fire, which is how /tmp hit its inode cap on 2026-09-24.
_RUNTMP = importlib.util.spec_from_file_location(
    "runtmp", HERE.parents[2] / ".ci" / "rediacc_ci" / "runtmp.py"
)
if _RUNTMP is None or _RUNTMP.loader is None:
    raise SystemExit(
        "%s: .ci/rediacc_ci/runtmp.py is missing; this suite cannot make its run dir" % __file__
    )
runtmp = importlib.util.module_from_spec(_RUNTMP)
_RUNTMP.loader.exec_module(runtmp)
# IN-PROCESS ONLY: every mkdtemp below lands in the run dir, and a killed run's fixtures go with the next run's sweep. TMPDIR itself is left alone, so the hooks this suite spawns see the environment they always did.
tempfile.tempdir = runtmp.run_dir("ctxband-suite-")
SESSION = "abcd1234-0000-0000-0000-000000000000"
SLUG = "abcd1234"

# A negative token count in the notice, e.g. "-226,179 tokens". Matching a bare "-" caught the hyphen in a temp directory name and made this control fail on the hooks it was meant to clear.
NEG_TOKENS = re.compile(r"-\d[\d,]*\s*tokens")
NEG_PCT = re.compile(r"-\d[\d,]*(?:\.\d+)?%")

FAILURES = []
CHECKS = [0]


def check(name, cond, detail=""):
    CHECKS[0] += 1
    if cond:
        print("  PASS  %s" % name)
    else:
        print("  FAIL  %s   %s" % (name, detail))
        FAILURES.append(name)
    return bool(cond)


class Sandbox:
    """A throwaway project + state dir + transcript."""

    def __init__(self, hooks_dir, window=900_000):
        self.root = Path(tempfile.mkdtemp(prefix="ctxband-"))
        self.hooks = hooks_dir
        self.project = self.root / "project"
        (self.project / ".claude").mkdir(parents=True)
        # `window=None` writes no pin at all, which is the ONLY way to exercise
        # the conservative default now that a pin overrules an assumed model cap.
        (self.project / ".claude" / "settings.json").write_text(
            json.dumps({} if window is None else {"autoCompactWindow": window}), encoding="utf-8"
        )
        self.state = self.root / "state"
        self.state.mkdir()
        self.home = self.root / "home"
        (self.home / ".claude").mkdir(parents=True)
        (self.home / ".claude" / "settings.json").write_text("{}", encoding="utf-8")
        self.transcript = self.root / "transcript.jsonl"

    def write_transcript(self, usage, model="claude-opus-5[1m]", sidechain_after=None):
        lines = [
            json.dumps(
                {
                    "type": "assistant",
                    "isSidechain": False,
                    "sessionId": SESSION,
                    "message": {
                        "model": model,
                        "usage": {
                            "input_tokens": 2,
                            "cache_creation_input_tokens": 500,
                            "cache_read_input_tokens": usage - 502,
                            "output_tokens": 900,
                        },
                    },
                }
            )
        ]
        if sidechain_after is not None:
            # A subagent entry after the real one: the hook must ignore it, or every Task call would look like the context collapsing.
            lines.append(
                json.dumps(
                    {
                        "type": "assistant",
                        "isSidechain": True,
                        "message": {
                            "model": model,
                            "usage": {
                                "input_tokens": 1,
                                "cache_creation_input_tokens": 0,
                                "cache_read_input_tokens": sidechain_after,
                                "output_tokens": 10,
                            },
                        },
                    }
                )
            )
        self.transcript.write_text("\n".join(lines) + "\n", encoding="utf-8")

    def write_state_md(self, text="# STATE\n\nsome recovery notes\n"):
        d = self.project / "agent" / SLUG
        d.mkdir(parents=True, exist_ok=True)
        (d / "STATE.md").write_text(text, encoding="utf-8")

    def env(self):
        return {
            "PATH": os.environ.get("PATH", ""),
            "HOME": str(self.home),
            "CTX_BAND_STATE_DIR": str(self.state),
            "LC_ALL": "C",
        }

    def run(self, script, event):
        return subprocess.run(
            [sys.executable, str(self.hooks / script)],
            input=json.dumps(event),
            capture_output=True,
            text=True,
            env=self.env(),
            timeout=60,
            check=False,
        )

    def post_tool(self, **over):
        ev = {
            "session_id": SESSION,
            "transcript_path": str(self.transcript),
            "cwd": str(self.project),
            "hook_event_name": "PostToolUse",
        }
        ev.update(over)
        return self.run("band-notice.py", ev)

    def post_compact(self, trigger="auto", summary="a summary"):
        return self.run(
            "epoch-reset.py",
            {
                "session_id": SESSION,
                "cwd": str(self.project),
                "hook_event_name": "PostCompact",
                "trigger": trigger,
                "compact_summary": summary,
            },
        )

    def pre_compact(self, trigger="auto"):
        return self.run(
            "precompact-floor.py",
            {
                "session_id": SESSION,
                "transcript_path": str(self.transcript),
                "cwd": str(self.project),
                "hook_event_name": "PreCompact",
                "trigger": trigger,
                "custom_instructions": "",
            },
        )

    def band_state(self):
        f = self.state / ("%s.json" % SLUG)
        return json.loads(f.read_text(encoding="utf-8")) if f.is_file() else {}

    def cleanup(self):
        shutil.rmtree(self.root, ignore_errors=True)


def fired(p):
    """Did the band hook return additionalContext?"""
    out = (p.stdout or "").strip()
    if not out:
        return None
    try:
        d = json.loads(out)
    except Exception:
        return None
    return (d.get("hookSpecificOutput") or {}).get("additionalContext")


# -------------------------------------------------------------------------- arithmetic --------------------------------------------------------------------------


def test_arithmetic():
    print("\n[arithmetic]")
    r = B.resolve_threshold("claude-opus-5[1m]", None)
    # No project dir and no env: falls back to the model's own max.
    check(
        "1M model with no pin resolves to 967,000",
        r["threshold"] == 967_000,
        "got %s" % r["threshold"],
    )

    sb = Sandbox(HERE)
    try:
        os.environ.pop("CLAUDE_CODE_AUTO_COMPACT_WINDOW", None)
        r = B.resolve_threshold("claude-opus-5[1m]", str(sb.project))
        check(
            "900k pin resolves to 867,000",
            r["threshold"] == 867_000,
            "got %s from %s" % (r["threshold"], r["source"]),
        )
        check(
            "project settings.json is the source",
            "settings.json" in str(r["source"]),
            r["source"],
        )
        # POLICY REVERSED ON 2026-08-24, and the reversal is the point. This used to assert that a 200K model with a 900K pin inherits the 200K cap, so the hook could not sit silent through a compaction at 167,000. It was the wrong trade: the transcript reports `claude-opus-5` for a 1M session too, so that rule fired the LATE band at 181,419 tokens on a session that was 21% full,
        # and went on doing it every turn for hours. A hook that cries wolf changes behaviour on every turn; a hook that goes quiet is covered by the PreCompact snapshot. So the pin wins, and the bet is DECLARED rather than hidden.
        r200 = B.resolve_threshold("claude-opus-5", str(sb.project))
        check(
            "a pin overrules a model cap that was only ASSUMED",
            r200["threshold"] == 867_000 and r200["assumed_cap_overruled"] is True,
            "got %s" % r200,
        )
        check(
            "and overruling an assumed cap is not reported as confident",
            r200["confident"] is False,
            str(r200),
        )
        # The same id WITH its marker is the id stating the number, so there is nothing to overrule and the answer is confident.
        r1m = B.resolve_threshold("claude-opus-5[1m]", str(sb.project))
        check(
            "an explicit [1m] marker needs no bet",
            r1m["confident"] is True and r1m["assumed_cap_overruled"] is False,
            str(r1m),
        )
        # No pin at all stays the conservative default. This is the check that keeps a genuine 200K session warned, and it is what the reversal above is allowed to cost nothing.
        rbare = B.resolve_threshold("claude-opus-5", None)
        check(
            "no pin falls back to the model cap",
            rbare["threshold"] == 167_000,
            "got %s" % rbare["threshold"],
        )
        runknown = B.resolve_threshold("some-gateway/mystery", str(sb.project))
        check(
            "unknown model is flagged as not confident",
            runknown["confident"] is False and runknown["threshold"] == 867_000,
            "%s" % runknown,
        )
        check(
            "band_for picks the highest crossed band",
            (
                B.band_for(100, 867_000) == -1
                and B.band_for(int(867_000 * 0.80), 867_000) == 0
                and B.band_for(int(867_000 * 0.99), 867_000) == 1
            ),
        )
    finally:
        sb.cleanup()


# -------------------------------------------------------------------------- band hook behaviour --------------------------------------------------------------------------


def test_bands(hooks_dir):
    """The behavioural half. The mutation half asserts that a broken hook makes specific checks fail via `must_fail` / `run_isolated`, not via an override here."""
    print("\n[band hook] %s" % hooks_dir)
    sb = Sandbox(hooks_dir)
    try:
        sb.write_state_md()

        # Below every band: silent.
        sb.write_transcript(400_000)
        p = sb.post_tool()
        check("silent below the early band", fired(p) is None, repr(p.stdout[:200]))
        check("exit 0 below the band", p.returncode == 0, str(p.returncode))

        # Early band (75% of 867,000 = 650,250).
        sb.write_transcript(670_000)
        p = sb.post_tool()
        ctx = fired(p)
        check("fires on the early band", ctx is not None)
        check(
            "early text carries the real numbers",
            bool(ctx) and "867,000" in ctx and "670,000" in ctx,
            repr(ctx)[:300] if ctx else "",
        )
        check(
            "early text names STATE.md",
            bool(ctx) and ("agent/%s/STATE.md" % SLUG) in ctx,
        )
        # DIRECTION, not just presence. 670,000 of 867,000 is 77.3% used and 22.7% remaining; both are one decimal place, so a check that merely looked for "%" would pass either way. The status line counts DOWN, so the notice must quote 22.7 and must not quote 77.3 anywhere.
        check(
            "early text quotes the REMAINING percentage",
            bool(ctx) and "22.7% until auto-compact" in ctx,
            repr(ctx)[:300] if ctx else "",
        )
        check(
            "early text never quotes the used percentage",
            bool(ctx) and "77.3%" not in ctx,
            repr(ctx)[:300] if ctx else "",
        )
        check(
            "text is factual, not an imperative",
            bool(ctx)
            and not any(
                w in ctx.lower() for w in ("you must", "you should", "rewrite now", "immediately")
            ),
        )

        # Debounce: same band, same epoch, nothing more to say.
        p = sb.post_tool()
        check("silent on a second call in the same epoch", fired(p) is None)
        sb.write_transcript(700_000)
        p = sb.post_tool()
        check("silent as usage grows inside the same band", fired(p) is None)

        # Late band (98% of 867,000 = 849,660). 852,000 leaves exactly the
        # 15,000 headroom the checks below name, and 1.7% remaining.
        sb.write_transcript(852_000)
        p = sb.post_tool()
        ctx = fired(p)
        check("fires on the late band", ctx is not None)
        check(
            "late text reports headroom",
            bool(ctx) and "15,000" in ctx,
            repr(ctx)[:300] if ctx else "",
        )
        check(
            "late text counts down to a small remainder",
            bool(ctx) and "1.7% until auto-compact" in ctx,
            repr(ctx)[:300] if ctx else "",
        )
        p = sb.post_tool()
        check("silent on a second call in the late band", fired(p) is None)

        # PostCompact opens a new epoch.
        before = sb.band_state()
        r = sb.post_compact()
        after = sb.band_state()
        check("PostCompact exits 0", r.returncode == 0)
        check(
            "PostCompact bumps the epoch",
            after.get("epoch", 0) == before.get("epoch", 0) + 1,
            "%s -> %s" % (before.get("epoch"), after.get("epoch")),
        )
        check("PostCompact clears the band ladder", after.get("band") == -1, str(after))
        check(
            "PostCompact records the summary size",
            after.get("compact_summary_chars") == len("a summary"),
            str(after),
        )

        # ...so the bands fire again on the way back up.
        sb.write_transcript(300_000)
        p = sb.post_tool()
        # Low in a new epoch the band ladder stays silent; the one line is the new-context reading (worklist a43284ad), and it carries no band text.
        low = fired(p) or ""
        check(
            "silent low in the new epoch",
            "Context budget:" not in low and low.startswith("New context (epoch"),
            repr(low[:200]),
        )
        sb.write_transcript(670_000)
        p = sb.post_tool()
        check("early band fires again in the new epoch", fired(p) is not None)

        # The backstop: a compaction the hooks never saw.
        sb2 = Sandbox(hooks_dir)
        sb2.write_state_md()
        sb2.write_transcript(850_000)
        sb2.post_tool()
        sb2.write_transcript(120_000)  # compacted, PostCompact missed
        p = sb2.post_tool()
        drop = fired(p) or ""
        check(
            "usage-drop backstop is silent on the drop itself",
            "Context budget:" not in drop and drop.startswith("New context (epoch 1,"),
            repr(drop[:200]),
        )
        check(
            "usage-drop backstop resets the ladder",
            sb2.band_state().get("reset_reason") == "usage_drop"
            and sb2.band_state().get("band") == -1,
            str(sb2.band_state()),
        )
        sb2.write_transcript(670_000)
        p = sb2.post_tool()
        check("bands fire again after the backstop reset", fired(p) is not None)
        sb2.cleanup()

        # THE MODEL CAP YIELDS TO THE PIN, which is what the deleted cap-disproof mechanism used to achieve the long way round. A session reporting `claude-opus-5` while carrying 395,590 tokens is on the 1M variant whatever the transcript says, and the 167,000 threshold that id implies is not merely imprecise, it is already behind us. This was a live bug caught on a real session;
        # it is now prevented by resolution order rather than detected after the fact.
        sb6 = Sandbox(hooks_dir)
        sb6.write_state_md()
        sb6.write_transcript(395_590, model="claude-opus-5")
        p = sb6.post_tool()
        ctx = fired(p)
        check(
            "an ambiguous model id does not fire a false late band",
            ctx is None,
            repr(ctx)[:200] if ctx else "",
        )
        check(
            "the pinned window is what gets recorded",
            sb6.band_state().get("threshold") == 867_000,
            str(sb6.band_state().get("threshold")),
        )
        # ...and it stays that way after a compaction, with no sticky flag to maintain: resolution order gives the same answer every time.
        sb6.post_compact()
        sb6.write_transcript(150_000, model="claude-opus-5")
        p = sb6.post_tool()
        pinned = fired(p) or ""
        check(
            "the pinned window survives a compaction",
            "Context budget:" not in pinned and "of 867,000 tokens in use" in pinned,
            repr(pinned[:200]),
        )
        check(
            "and is still the pinned one afterwards",
            sb6.band_state().get("threshold") == 867_000,
            str(sb6.band_state()),
        )
        sb6.cleanup()

        # EVIDENCE BEATS CONFIGURATION. This is the second live bug: the pin went into settings.json while sessions were already running, and Claude Code reads settings once at start. A session at 894,963 under a 900,000 pin is running on the old 1M window, and the only way to know that is that it got there without compacting.
        sb8 = Sandbox(hooks_dir)
        sb8.write_state_md()
        sb8.write_transcript(894_963, model="claude-opus-5")
        p = sb8.post_tool()
        stt = sb8.band_state()
        check(
            "usage above the derived threshold corrects the window upward",
            stt.get("window_floor") == 1_000_000 and stt.get("threshold_corrected") is True,
            str(stt),
        )
        ctx = fired(p)
        check(
            "corrected notice never prints a negative headroom",
            not ctx or NEG_TOKENS.search(ctx) is None,
            repr(ctx)[:300] if ctx else "",
        )
        check(
            "corrected band is re-seated, not replayed",
            stt.get("band") == 0,
            "band=%s" % stt.get("band"),
        )
        # The correction is sticky: a compaction drops usage back under the wrong threshold, and without stickiness the old denominator returns.
        sb8.post_compact()
        sb8.write_transcript(700_000, model="claude-opus-5")
        sb8.post_tool()
        check(
            "corrected window survives a compaction",
            sb8.band_state().get("window_floor") == 1_000_000,
            str(sb8.band_state()),
        )
        sb8.cleanup()

        # The invariant on its own, independent of how it got there: a session observed past the threshold must never be told it has negative room.
        sb8b = Sandbox(hooks_dir, window=1_000_000)
        sb8b.write_state_md()
        sb8b.write_transcript(999_500, model="claude-opus-5")
        p = sb8b.post_tool()
        ctx = fired(p) or ""
        check(
            "no negative headroom is ever printed",
            NEG_TOKENS.search(ctx) is None,
            repr(ctx)[:300],
        )
        # The percentage is derived from that same headroom, so it fails the same way and needs its own control: "-2.4% until auto-compact" would slip straight past NEG_TOKENS, which only matches a token count.
        check(
            "no negative percentage is ever printed",
            NEG_PCT.search(ctx) is None,
            repr(ctx)[:300],
        )
        sb8b.cleanup()

        # A subagent must not be told about the main session's budget.
        sb3 = Sandbox(hooks_dir)
        sb3.write_state_md()
        sb3.write_transcript(850_000)
        p = sb3.post_tool(agent_id="agent_01xyz", agent_type="Explore")
        check("silent for a subagent event", fired(p) is None)
        sb3.cleanup()

        # A sidechain entry at the tail must not be mistaken for the session.
        sb4 = Sandbox(hooks_dir)
        sb4.write_state_md()
        sb4.write_transcript(850_000, sidechain_after=9_000)
        p = sb4.post_tool()
        check("sidechain tail entry is ignored", fired(p) is not None)
        sb4.cleanup()

        # Degenerate inputs: silent, and never non-zero.
        sb5 = Sandbox(hooks_dir)
        p = sb5.post_tool(transcript_path="/nonexistent/nope.jsonl")
        check("missing transcript is silent and exit 0", fired(p) is None and p.returncode == 0)
        sb5.transcript.write_text("not json at all\n{oops\n", encoding="utf-8")
        p = sb5.post_tool()
        check("garbage transcript is silent and exit 0", fired(p) is None and p.returncode == 0)
        p = sb5.run("band-notice.py", {})
        check("empty event is silent and exit 0", fired(p) is None and p.returncode == 0)
        sb5.cleanup()
    finally:
        sb.cleanup()


# -------------------------------------------------------------------------- the retro order (R20260924.11) --------------------------------------------------------------------------


def retro_rows(sb):
    f = sb.project / "agent" / "ledgers" / "stop-hook-retros.jsonl"
    if not f.is_file():
        return []
    return [json.loads(ln) for ln in f.read_text(encoding="utf-8").splitlines() if ln.strip()]


def touch_state_md(sb, ahead):
    """Rewrite STATE.md with an mtime `ahead` seconds from now, so "written after the crossing" never rests on filesystem timestamp resolution."""
    sb.write_state_md("# STATE\n\nrewritten %d\n" % ahead)
    f = sb.project / "agent" / SLUG / "STATE.md"
    t = time.time() + ahead
    os.utime(f, (t, t))


def test_retro(hooks_dir):
    """agent/plans/PLAN-stop-hook-retro-20260924.md section 8: the order waits for a STATE.md write after the crossing, fires once per session per band, survives an epoch reset as a dedupe, and never reaches a subagent."""
    print("\n[retro order] %s" % hooks_dir)
    sb = Sandbox(hooks_dir)
    try:
        sb.write_state_md()
        sb.write_transcript(400_000)
        sb.post_tool()
        sb.write_transcript(670_000)
        ctx = fired(sb.post_tool()) or ""
        check(
            "retro: the crossing itself orders nothing",
            "--retro-brief" not in ctx and "(band: early)" in ctx,
            repr(ctx)[:200],
        )
        ctx = fired(sb.post_tool()) or ""
        check(
            "retro: a crossing with no STATE.md write orders nothing",
            "--retro-brief" not in ctx and retro_rows(sb) == [],
            "%r rows=%s" % (ctx[:200], retro_rows(sb)),
        )

        touch_state_md(sb, 5)
        ctx = fired(sb.post_tool()) or ""
        rows = retro_rows(sb)
        check(
            "retro: a STATE.md write after the crossing orders the early retro",
            "--retro-brief %s early" % SLUG in ctx and "Stop-hook retro due" in ctx,
            repr(ctx)[:300],
        )
        check(
            "retro: the order writes exactly one ordered row",
            len(rows) == 1
            and rows[0].get("ev") == "ordered"
            and rows[0].get("session") == SLUG
            and rows[0].get("band") == "early"
            and rows[0].get("from_off") == 0
            and rows[0].get("to_off") == sb.transcript.stat().st_size,
            str(rows),
        )
        check("retro: the next tool call is silent", fired(sb.post_tool()) is None)

        # A compaction epoch resets the band state file but not the ledger, so the band that was already ordered stays ordered.
        sb.post_compact()
        sb.write_transcript(300_000)
        sb.post_tool()
        sb.write_transcript(670_000)
        sb.post_tool()
        touch_state_md(sb, 10)
        ctx = fired(sb.post_tool()) or ""
        check(
            "retro: an epoch reset does not re-order a band already ordered",
            "--retro-brief" not in ctx and len(retro_rows(sb)) == 1,
            "%r rows=%d" % (ctx[:200], len(retro_rows(sb))),
        )

        # The early retro was reviewed: R20260924.17 starts the next window after the newest SAVED retro, not the newest order.
        with (sb.project / "agent" / "ledgers" / "stop-hook-retros.jsonl").open("a") as fh:
            fh.write(
                json.dumps({"ev": "saved", "session": SLUG, "band": "early", "item": "e0"}) + "\n"
            )
        sb.write_transcript(852_000)
        sb.post_tool()
        touch_state_md(sb, 15)
        ctx = fired(sb.post_tool()) or ""
        rows = [r for r in retro_rows(sb) if r.get("ev") == "ordered"]
        check(
            "retro: the late band orders its own retro",
            "--retro-brief %s late" % SLUG in ctx
            and len(rows) == 2
            and rows[1].get("band") == "late",
            "%r rows=%s" % (ctx[:200], rows),
        )
        check(
            "retro: the late range starts where the early one ended",
            len(rows) == 2 and rows[1].get("from_off") == rows[0].get("to_off"),
            str(rows),
        )
    finally:
        sb.cleanup()

    # Review finding on PR #590 (band-notice.py:267): usage climbing past "early" and then past "late" before STATE.md is rewritten once used to overwrite the unfired early order with the late one. Both must survive, one per rewrite, oldest first.
    jump = Sandbox(hooks_dir)
    try:
        jump.write_state_md()
        jump.write_transcript(400_000)
        jump.post_tool()
        jump.write_transcript(670_000)
        jump.post_tool()
        jump.write_transcript(852_000)
        jump.post_tool()
        touch_state_md(jump, 5)
        first = fired(jump.post_tool()) or ""
        touch_state_md(jump, 10)
        second = fired(jump.post_tool()) or ""
        bands = [r.get("band") for r in retro_rows(jump) if r.get("ev") == "ordered"]
        check(
            "retro: a late crossing before any STATE.md write queues behind the unfired early order, and both fire",
            "--retro-brief %s early" % SLUG in first
            and "--retro-brief %s late" % SLUG in second
            and bands == ["early", "late"],
            "first=%r second=%r bands=%s" % (first[:160], second[:160], bands),
        )
    finally:
        jump.cleanup()

    sub = Sandbox(hooks_dir)
    try:
        sub.write_state_md()
        sub.write_transcript(670_000)
        sub.post_tool()
        touch_state_md(sub, 5)
        p = sub.post_tool(agent_id="agent_01xyz", agent_type="Explore")
        check("retro: a subagent event orders nothing", fired(p) is None, repr(p.stdout[:200]))
        check("retro: a subagent event writes no row", retro_rows(sub) == [], str(retro_rows(sub)))
    finally:
        sub.cleanup()


# -------------------------------------------------------------------------- precompact floor --------------------------------------------------------------------------


RETRO_OP_WAITS = "retro-op: no order while a merge is halted in the project"


def test_retro_operation(hooks_dir):
    """worklist #b07162cf: the order is a row of the TRACKED agent/ledgers/stop-hook-retros.jsonl, and one unstaged tracked change makes `git rebase --continue` refuse. While a merge or rebase is halted in the project the order waits; the first tool call after the operation ends places it."""
    print("\n[retro order during a git operation] %s" % hooks_dir)
    sb = Sandbox(hooks_dir)
    try:
        subprocess.run(["git", "init", "-q", str(sb.project)], check=True, capture_output=True)
        marker = sb.project / ".git" / "MERGE_HEAD"
        marker.write_text("0" * 40 + "\n", encoding="utf-8")
        sb.write_state_md()
        sb.write_transcript(400_000)
        sb.post_tool()
        sb.write_transcript(670_000)
        sb.post_tool()
        touch_state_md(sb, 5)
        ctx = fired(sb.post_tool()) or ""
        check(
            RETRO_OP_WAITS,
            "--retro-brief" not in ctx and retro_rows(sb) == [],
            "%r rows=%s" % (ctx[:200], retro_rows(sb)),
        )
        marker.unlink()
        ctx = fired(sb.post_tool()) or ""
        check(
            "retro-op: the order is placed on the first tool call after the merge ends",
            "--retro-brief %s early" % SLUG in ctx and len(retro_rows(sb)) == 1,
            "%r rows=%s" % (ctx[:200], retro_rows(sb)),
        )
    finally:
        sb.cleanup()


def test_retro_operation_mutant():
    """The control on the control: with the guard removed from band-notice.py the waiting check goes RED, and an unmutated copy of the same layout stays green, so the red is the guard's. The layout is `<d>/context` beside `<d>/stop/wl_git.py`, which `ctx_budget.operation_in_progress` loads by path; `mutate()`'s flat copy has no `stop/`."""
    print("\n[retro order during a git operation: mutation control]")
    guard = "            and not B.operation_in_progress(project)\n"
    for label, strip, want_red in (("unmutated copy", False, False), ("guard removed", True, True)):
        d = Path(tempfile.mkdtemp(prefix="ctxband-opmutant-"))
        try:
            (d / "context").mkdir()
            (d / "stop").mkdir()
            for f in ("ctx_budget.py", "band-notice.py", "epoch-reset.py", "precompact-floor.py"):
                shutil.copy2(HERE / f, d / "context" / f)
            shutil.copy2(HERE.parent / "stop" / "wl_git.py", d / "stop" / "wl_git.py")
            p = d / "context" / "band-notice.py"
            src = p.read_text(encoding="utf-8")
            if src.count(guard) != 1:
                raise AssertionError("mutation anchor missing in band-notice.py: %r" % guard)
            if strip:
                p.write_text(src.replace(guard, ""), encoding="utf-8")
            failed = run_isolated(test_retro_operation, d / "context")
            check(
                "retro-op mutant (%s) %s"
                % (label, "turns the waiting check red" if want_red else "stays green"),
                (RETRO_OP_WAITS in failed) == want_red,
                "failed checks: %s" % sorted(failed),
            )
        finally:
            shutil.rmtree(d, ignore_errors=True)


def test_precompact(hooks_dir):
    print("\n[precompact floor] %s" % hooks_dir)
    sb = Sandbox(hooks_dir)
    try:
        sb.write_state_md()
        sb.write_transcript(850_000)
        p = sb.pre_compact()
        check("precompact exits 0", p.returncode == 0, str(p.returncode))
        check("precompact never exits 2", p.returncode != 2)
        snap = sb.state / ("%s-precompact-facts.md" % SLUG)
        check("precompact writes the facts snapshot", snap.is_file())
        body = snap.read_text(encoding="utf-8") if snap.is_file() else ""
        check(
            "snapshot records the trigger and the STATE.md path",
            "compaction trigger: auto" in body and ("agent/%s/STATE.md" % SLUG) in body,
            body[:300],
        )
        out = (p.stdout or "").strip()
        check("precompact prints summariser instructions", bool(out), repr(out[:200]))
        check(
            "instructions name the STATE.md path",
            ("agent/%s/STATE.md" % SLUG) in out,
            repr(out[:300]),
        )
        check(
            "precompact writes nothing to stderr",
            not (p.stderr or "").strip(),
            repr(p.stderr[:200]),
        )
        check(
            "instructions are not JSON (stdout becomes custom instructions)",
            not out.startswith("{"),
        )
        check(
            "instructions stay well under the 10,000-char hook output cap",
            len(out) < 10_000,
            "%d chars" % len(out),
        )

        # A session with a long worklist must not turn the instruction into a list. 41 ids on one live session is what prompted the cap.
        sb9 = Sandbox(hooks_dir)
        sb9.write_state_md()
        fake = sb9.root / "fakebin"
        fake.mkdir()
        (fake / "git").write_text("#!/bin/sh\nexit 0\n")
        (fake / "git").chmod(0o755)
        wl = sb9.project / ".claude" / "hooks" / "stop"
        wl.mkdir(parents=True, exist_ok=True)
        (wl / "worklist.py").write_text(
            "print('\\n'.join('  - [ ] #%08x item %d' % (i, i) for i in range(60)))\n",
            encoding="utf-8",
        )
        p9 = sb9.pre_compact()
        out9 = (p9.stdout or "").strip()
        check("long worklist still exits 0", p9.returncode == 0)
        check(
            "long worklist id list is capped",
            "+35 more in the snapshot below" in out9,
            repr(out9[:400]),
        )
        check(
            "capped instruction stays short",
            len(out9) < 2_000,
            "%d chars" % len(out9),
        )
        sb9.cleanup()

        # Nothing to say: no STATE.md, no worklist, no git. Must stay silent so the precompute cache is not invalidated for nothing.
        sb2 = Sandbox(hooks_dir)
        sb2.write_transcript(850_000)
        p2 = sb2.pre_compact()
        check(
            "precompact is silent with nothing to say",
            not (p2.stdout or "").strip(),
            repr(p2.stdout[:200]),
        )
        check("precompact still exits 0 with nothing to say", p2.returncode == 0)
        check(
            "precompact still writes the snapshot when silent",
            (sb2.state / ("%s-precompact-facts.md" % SLUG)).is_file(),
        )
        sb2.cleanup()

        # Hostile environment: no git binary, no worklist.py. Still exit 0.
        sb3 = Sandbox(hooks_dir)
        sb3.write_state_md()
        env = sb3.env()
        env["PATH"] = "/nonexistent"
        p3 = subprocess.run(
            [sys.executable, str(hooks_dir / "precompact-floor.py")],
            input=json.dumps(
                {
                    "session_id": SESSION,
                    "cwd": str(sb3.project),
                    "hook_event_name": "PreCompact",
                    "trigger": "auto",
                }
            ),
            capture_output=True,
            text=True,
            env=env,
            timeout=60,
            check=False,
        )
        check("precompact exits 0 with no git on PATH", p3.returncode == 0, str(p3.returncode))
        sb3.cleanup()
    finally:
        sb.cleanup()


# -------------------------------------------------------------------------- the controls on the controls --------------------------------------------------------------------------

MUTANTS = [
    (
        "compaction boundary ignored (the walk-back returns)",
        "ctx_budget.py",
        None,
        (
            "ctx_budget.py",
            "            if not hit_boundary and _is_compact_boundary(d):",
            "            if False:",
        ),
        [
            "a boundary with no assistant entry after it does NOT report the pre-compaction peak",
            "that window reports the boundary's own postTokens",
        ],
    ),
    (
        "bands fire always",
        "band-notice.py",
        None,
        (
            "ctx_budget.py",
            'BANDS = (("early", 0.75), ("late", 0.98))',
            'BANDS = (("early", 0.0), ("late", 0.0))',
        ),
        ["silent below the early band"],
    ),
    (
        "debounce removed",
        "band-notice.py",
        ('if band > int(st.get("band", -1)):', "if True:"),
        None,
        ["silent on a second call in the same epoch"],
    ),
    (
        "epoch reset neutered",
        "epoch-reset.py",
        ('"band": -1,', '"band": 1,'),
        None,
        ["PostCompact clears the band ladder", "early band fires again in the new epoch"],
    ),
    (
        "window-floor correction removed",
        "band-notice.py",
        ('        if high > res["threshold"]:', "        if False:"),
        None,
        [
            "usage above the derived threshold corrects the window upward",
            "corrected window survives a compaction",
        ],
    ),
    (
        "negative headroom printed anyway",
        "band-notice.py",
        ("    if headroom >= 0:", "    if True:"),
        None,
        ["no negative headroom is ever printed", "no negative percentage is ever printed"],
    ),
    (
        "percentage counts up again",
        "band-notice.py",
        ("            100.0 * headroom / threshold,", "            100.0 * usage / threshold,"),
        None,
        # Both legs, because either alone is satisfiable by an accident: the first would pass if the notice printed nothing at all, the second if it printed both numbers.
        [
            "early text quotes the REMAINING percentage",
            "early text never quotes the used percentage",
        ],
    ),
    (
        # The reverse of the old "model cap ignored" mutant, which anchored on a `min()` that no longer exists. Re-clipping the pin to the assumed cap is the regression now, and it is the exact shape of the false alarm that ran for hours on 2026-08-24.
        "assumed cap clips the pin again",
        "band-notice.py",
        None,
        (
            "ctx_budget.py",
            "    window = configured\n",
            "    window = min(configured, mmax) if mmax else configured\n",
        ),
        ["a pin overrules a model cap that was only ASSUMED"],
    ),
    (
        # The margin is the other half of the alignment with `/context`, which prints the buffer outright. Shrinking it back promises headroom that does not exist.
        "compaction margin shrunk back to 15,000",
        "band-notice.py",
        None,
        ("ctx_budget.py", "COMPACT_MARGIN = 33_000", "COMPACT_MARGIN = 15_000"),
        ["a pin overrules a model cap that was only ASSUMED"],
    ),
    # The three retro mutants R20260924.11 names. Each must turn a retro check red, or the retro checks cannot tell the feature from its absence.
    (
        "retro reaches a subagent",
        "band-notice.py",
        ('        if event.get("agent_id"):\n            return\n', "        pass\n"),
        None,
        ["retro: a subagent event orders nothing", "retro: a subagent event writes no row"],
    ),
    (
        "retro dedupe removed",
        "band-notice.py",
        (
            '            if not B.retro_ordered(B.retro_rows(project), me8, due.get("band")):',
            "            if True:",
        ),
        None,
        ["retro: an epoch reset does not re-order a band already ordered"],
    ),
    (
        "retro ordered at the crossing",
        "band-notice.py",
        (
            '            and mtime is not None\n            and mtime > float(due.get("at") or 0)\n',
            "",
        ),
        None,
        ["retro: a crossing with no STATE.md write orders nothing"],
    ),
]

PRECOMPACT_MUTANTS = [
    (
        "precompact exits 2",
        ("    sys.exit(0)\n", "    sys.exit(2)\n"),
        ["precompact exits 0", "precompact never exits 2"],
    ),
    (
        "precompact always speaks",
        (
            "        if not have_doc and not ids:\n            return\n",
            "        if False:\n            return\n",
        ),
        ["precompact is silent with nothing to say"],
    ),
    (
        "precompact writes no snapshot",
        ("        os.replace(tmp, snapshot)", "        pass"),
        ["precompact writes the facts snapshot"],
    ),
]


def mutate(target_file, replacement):
    d = Path(tempfile.mkdtemp(prefix="ctxband-mutant-"))
    for f in ("ctx_budget.py", "band-notice.py", "epoch-reset.py", "precompact-floor.py"):
        shutil.copy2(HERE / f, d / f)
    old, new = replacement
    p = d / target_file
    src = p.read_text(encoding="utf-8")
    if old not in src:
        raise AssertionError("mutation anchor missing in %s: %r" % (target_file, old[:60]))
    p.write_text(src.replace(old, new, 1), encoding="utf-8")
    return d


def run_isolated(fn, hooks_dir):
    """Run one behavioural pass and return the set of failed check names."""
    saved = list(FAILURES)
    saved_n = CHECKS[0]
    FAILURES.clear()
    try:
        fn(hooks_dir)
        got = set(FAILURES)
    finally:
        FAILURES.clear()
        FAILURES.extend(saved)
        CHECKS[0] = saved_n
    return got


def test_mutations():
    print("\n[mutation controls] each mutant must turn specific checks RED")
    for name, _script, direct, indirect, must_fail in MUTANTS:
        if direct:
            d = mutate(_script, direct)
        else:
            tgt, old, new = indirect
            d = mutate(tgt, (old, new))
        try:
            # Which behavioural pass a mutant is judged against. The name is the dispatch key, so renaming a check without renaming it HERE silently sends the mutant to the wrong pass -- which is what happened when this check was renamed on 2026-08-24, and both new mutants reported green because they were being run against test_bands instead.
            if "a pin overrules a model cap that was only ASSUMED" in must_fail:
                failed = run_isolated(test_arithmetic_in, d)
            elif "that window reports the boundary's own postTokens" in must_fail:
                failed = run_isolated(test_compact_boundary, d)
            elif any(m.startswith("retro: ") for m in must_fail):
                failed = run_isolated(test_retro, d)
            else:
                failed = run_isolated(test_bands, d)
            missing = [m for m in must_fail if m not in failed]
            check(
                "mutant %r turns %s red" % (name, must_fail),
                not missing,
                "these checks stayed green: %s" % missing,
            )
        finally:
            shutil.rmtree(d, ignore_errors=True)

    for name, direct, must_fail in PRECOMPACT_MUTANTS:
        d = mutate("precompact-floor.py", direct)
        try:
            failed = run_isolated(test_precompact, d)
            missing = [m for m in must_fail if m not in failed]
            check(
                "mutant %r turns %s red" % (name, must_fail),
                not missing,
                "these checks stayed green: %s" % missing,
            )
        finally:
            shutil.rmtree(d, ignore_errors=True)


def test_arithmetic_in(hooks_dir):
    """The arithmetic check, but against a (possibly mutated) copy, driven through a subprocess so the mutated module is the one imported."""
    code = (
        "import sys, json; sys.path.insert(0, %r); import ctx_budget as B; "
        "print(json.dumps(B.resolve_threshold('claude-opus-5', sys.argv[1])))" % str(hooks_dir)
    )
    sb = Sandbox(hooks_dir)
    try:
        p = subprocess.run(
            [sys.executable, "-c", code, str(sb.project)],
            capture_output=True,
            text=True,
            env=sb.env(),
            timeout=60,
            check=False,
        )
        try:
            r = json.loads(p.stdout)
        except Exception:
            r = {}
        check(
            "a pin overrules a model cap that was only ASSUMED",
            r.get("threshold") == 867_000,
            "got %s" % r.get("threshold"),
        )
    finally:
        sb.cleanup()


def test_compact_boundary(hooks_dir):
    """last_usage must never walk back PAST a compaction boundary.

    THE BUG THIS PINS, measured on this project's own transcript 2026-08-26. A PostToolUse hook fired in the gap between the `compact_boundary` entry and the first assistant entry after it. The backward scan sailed past the summary and returned the PRE-compaction peak: 958,036 against a 967,000 threshold, printed as "0.9% until auto-compact, a headroom of 8,964 tokens", while the
    real post-compaction size was 30,359.

    Wrong in the worst direction: the stale value is by construction the session's MAXIMUM, so the notice screams "nearly full" exactly when the context has just been emptied -- and the session then makes real decisions on it.
    """
    code = (
        "import sys, json; sys.path.insert(0, %r); import ctx_budget as B; "
        "print(json.dumps(B.last_usage(sys.argv[1])))" % str(hooks_dir)
    )

    def read(entries):
        d = Path(tempfile.mkdtemp(prefix="ctxboundary-"))
        try:
            t = d / "t.jsonl"
            t.write_text("\n".join(json.dumps(e) for e in entries) + "\n", encoding="utf-8")
            r = subprocess.run(
                [sys.executable, "-c", code, str(t)],
                capture_output=True,
                text=True,
                timeout=60,
                check=False,
            )
            try:
                return json.loads(r.stdout)
            except Exception:
                return None
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def asst(total, model="claude-opus-5"):
        return {
            "type": "assistant",
            "message": {"model": model, "usage": {"input_tokens": total}},
        }

    boundary: dict[str, Any] = {
        "type": "system",
        "subtype": "compact_boundary",
        "compactMetadata": {"trigger": "auto", "preTokens": 966912, "postTokens": 30359},
    }

    # The exact shape that produced the false reading.
    got = read([asst(958036), boundary])
    check(
        "a boundary with no assistant entry after it does NOT report the pre-compaction peak",
        got is not None and got[0] != 958036,
        "got %s" % (got,),
    )
    check(
        "that window reports the boundary's own postTokens",
        got is not None and got[0] == 30359,
        "got %s" % (got,),
    )
    check(
        "the model survives the boundary (compaction does not change it)",
        got is not None and got[1] == "claude-opus-5",
        "got %s" % (got,),
    )

    # Once a real entry lands after the boundary, IT wins -- the boundary is a floor for one window only, not a permanent override.
    got = read([asst(958036), boundary, asst(98043)])
    check(
        "an assistant entry after the boundary takes precedence over postTokens",
        got is not None and got[0] == 98043,
        "got %s" % (got,),
    )

    # ANTI-VACUITY: the ordinary path must be untouched. Without this, deleting the whole function body and returning a constant would satisfy the checks above.
    got = read([asst(111), asst(222)])
    check(
        "with no boundary at all, the newest assistant entry still wins",
        got is not None and got[0] == 222,
        "got %s" % (got,),
    )

    # A malformed boundary (no postTokens) must not be trusted as a reading, but must still block the walk-back -- silence beats the peak.
    got = read([asst(958036), {"type": "system", "subtype": "compact_boundary"}])
    check(
        "a boundary with no postTokens still never yields the pre-compaction peak",
        got is None or got[0] != 958036,
        "got %s" % (got,),
    )


def test_new_epoch_reading(hooks_dir):
    """A fresh context states its own budget once, whatever the band (operator request 2026-12-07, worklist a43284ad).

    THE DEFECT THIS PINS. The band notice spoke only at a band crossing, so a context fresh from compaction, below every band, heard nothing, and the last number in view was the pre-compaction late-band note. A session read "1.9% until auto-compact" as its present and wrapped up work at about 3% real use.
    """
    print("\n[new-epoch reading] %s" % hooks_dir)
    sb = Sandbox(hooks_dir, window=1_000_000)
    try:

        def asst(total, ts):
            return {
                "type": "assistant",
                "isSidechain": False,
                "sessionId": SESSION,
                "timestamp": ts,
                "message": {"model": "claude-opus-5[1m]", "usage": {"input_tokens": total}},
            }

        boundary: dict[str, Any] = {
            "type": "system",
            "subtype": "compact_boundary",
            "isSidechain": False,
            "sessionId": SESSION,
            "timestamp": "2026-12-07T10:00:00.000Z",
            "compactMetadata": {"trigger": "auto", "preTokens": 966912, "postTokens": 30359},
        }

        def write(entries):
            sb.transcript.write_text("\n".join(json.dumps(e) for e in entries) + "\n", "utf-8")

        write([asst(958036, "2026-12-07T09:59:00.000Z"), boundary])
        p = sb.post_tool()
        ctx = fired(p) or ""
        check(
            "a compaction in the tail yields a new-context reading below every band",
            "New context (epoch" in ctx,
            repr(p.stdout[:300]),
        )
        check(
            "the reading quotes the boundary's postTokens, not the pre-compaction peak",
            "30,359 of 967,000 tokens in use" in ctx and "958,036" not in ctx,
            repr(ctx[:300]),
        )
        check("the reading names the compaction minute", "compacted at 2026-12-07T10:00:00Z" in ctx)
        check(
            "the reading names the on-demand command",
            "ctx_budget.py --now %s" % SLUG in ctx,
            repr(ctx[:400]),
        )
        check(
            "the reading is factual, not an imperative",
            ctx and not any(w in ctx.lower() for w in ("you must", "you should", "immediately")),
        )
        p = sb.post_tool()
        check(
            "the reading is not repeated in the same epoch", fired(p) is None, repr(p.stdout[:200])
        )
        write(
            [
                asst(958036, "2026-12-07T09:59:00.000Z"),
                boundary,
                asst(98043, "2026-12-07T10:01:00Z"),
            ]
        )
        p = sb.post_tool()
        check(
            "still silent once usage grows inside the epoch", fired(p) is None, repr(p.stdout[:200])
        )

        # PostCompact states it too, and the next epoch's first tool call states it once more.
        later = dict(boundary, timestamp="2026-12-07T12:00:00.000Z")
        later["compactMetadata"] = dict(boundary["compactMetadata"], postTokens=41000)
        write(
            [
                asst(958036, "2026-12-07T09:59:00Z"),
                boundary,
                asst(900000, "2026-12-07T11:59:00Z"),
                later,
            ]
        )
        p = sb.run(
            "epoch-reset.py",
            {
                "session_id": SESSION,
                "transcript_path": str(sb.transcript),
                "cwd": str(sb.project),
                "hook_event_name": "PostCompact",
                "trigger": "auto",
                "compact_summary": "s",
            },
        )
        pc = fired(p) or ""
        epoch = int(sb.band_state().get("epoch", -1))
        check(
            "PostCompact states the new epoch's reading",
            ("New context (epoch %d," % epoch) in pc and "41,000 of" in pc,
            repr(p.stdout[:300]),
        )
        p = sb.post_tool()
        ctx = fired(p) or ""
        check(
            "the first tool call of the next epoch states it once",
            ("New context (epoch %d, compacted at 2026-12-07T12:00:00Z)" % epoch) in ctx,
            repr(p.stdout[:300]),
        )
        p = sb.post_tool()
        check("and not again", fired(p) is None, repr(p.stdout[:200]))

        # --now reads the same figure from the transcript by session id.
        proj = sb.home / ".claude" / "projects" / "-x"
        proj.mkdir(parents=True)
        shutil.copy(sb.transcript, proj / ("%s.jsonl" % SESSION))
        env = dict(sb.env(), CLAUDE_CONFIG_DIR=str(sb.home / ".claude"))
        r = subprocess.run(
            [sys.executable, str(hooks_dir / "ctx_budget.py"), "--now", SLUG],
            capture_output=True,
            text=True,
            env=env,
            cwd=str(sb.project),
            timeout=60,
            check=False,
        )
        check(
            "--now prints the post-compaction figure",
            r.returncode == 0 and "41,000 of" in r.stdout and "900,000" not in r.stdout,
            "rc=%s out=%r err=%r" % (r.returncode, r.stdout[:300], r.stderr[-300:]),
        )
    finally:
        sb.cleanup()

    # CONTROL: a session with no compaction keeps today's behaviour, silent below every band.
    sb = Sandbox(hooks_dir)
    try:
        sb.write_transcript(400_000)
        p = sb.post_tool()
        check("no compaction: silent below every band", fired(p) is None, repr(p.stdout[:200]))
        sb.write_transcript(670_000)
        ctx = fired(sb.post_tool()) or ""
        check(
            "no compaction: the early band notice is unchanged",
            "Context budget:" in ctx and "New context" not in ctx,
            repr(ctx[:200]),
        )
    finally:
        sb.cleanup()


def test_cleanup_stale_state_files():
    print("\n[cleanup_stale_state_files]")
    sb = Sandbox(HERE)
    try:
        os.environ["CTX_BAND_STATE_DIR"] = str(sb.state)
        try:
            old = sb.state / "dead0001.json"
            old.write_text("{}", encoding="utf-8")
            fresh = sb.state / "live0001.json"
            fresh.write_text("{}", encoding="utf-8")
            now = time.time()
            os.utime(old, (now - 25 * 3600, now - 25 * 3600))
            os.utime(fresh, (now - 1 * 3600, now - 1 * 3600))

            deleted, total, names = B.cleanup_stale_state_files(grace_hours=24, now=now)
            check(
                "a file older than the grace window is deleted",
                deleted == 1 and names == ["dead0001.json"],
                "got %r" % (names,),
            )
            check(
                "a file younger than the grace window is kept",
                fresh.exists(),
                "fresh file was deleted",
            )
            check("the old file is actually gone", not old.exists())
            check("total counts every .json file scanned", total == 2, "got %d" % total)

            # CONTROL: the exact boundary. A file one second inside the window survives.
            boundary = sb.state / "boundary.json"
            boundary.write_text("{}", encoding="utf-8")
            os.utime(boundary, (now - 24 * 3600 + 1, now - 24 * 3600 + 1))
            deleted2, _total2, _names2 = B.cleanup_stale_state_files(grace_hours=24, now=now)
            check(
                "CONTROL: a file one second inside the grace window is not deleted",
                deleted2 == 0 and boundary.exists(),
            )

            # A live session's own file is refreshed by save_state on every call, so it never ages into the window while the session keeps running -- exercised via the real save_state path rather than by hand-setting mtimes.
            live_ancient = sb.state / "aabbccdd.json"
            live_ancient.write_text(json.dumps({"epoch": 0, "band": -1}), encoding="utf-8")
            os.utime(live_ancient, (now - 999 * 3600, now - 999 * 3600))
            B.save_state("aabbccdd", {"epoch": 1, "band": 0})
            check(
                "save_state refreshes mtime, keeping a running session out of the window",
                live_ancient.exists() and live_ancient.stat().st_mtime > now - 60,
            )
        finally:
            os.environ.pop("CTX_BAND_STATE_DIR", None)
            B._last_cleanup_time[0] = 0
    finally:
        sb.cleanup()


def test_epoch_reading_and_transcript_lookup():
    """A compacted epoch with no boundary in the tail is not told it was never compacted, and a session id with no usable character finds no transcript (reviews 5e3db558.1, 5e3db558.2)."""
    print("\n[epoch reading without a boundary; transcript lookup]")
    seen = B.epoch_reading(10_000, 100_000, 2, None, "abc")
    check(
        "epoch>0 with no stamp says the context is new",
        seen.startswith("New context (epoch 2"),
        seen,
    )
    check("epoch>0 with no stamp does not claim no compaction", "no compaction" not in seen, seen)
    fresh = B.epoch_reading(10_000, 100_000, 0, None, "abc")
    check(
        "control: epoch 0 with no stamp still says no compaction",
        "no compaction in this transcript" in fresh,
        fresh,
    )
    stamped = B.epoch_reading(10_000, 100_000, 1, "2026-12-07T10:00:00Z", "abc")
    check(
        "control: a stamped epoch names the minute",
        "compacted at 2026-12-07T10:00:00Z" in stamped,
        stamped,
    )
    tmp = Path(tempfile.mkdtemp())
    try:
        (tmp / "projects" / "p1").mkdir(parents=True)
        (tmp / "projects" / "p1" / "real.jsonl").write_text("{}\n", "utf-8")
        old = os.environ.get("CLAUDE_CONFIG_DIR")
        os.environ["CLAUDE_CONFIG_DIR"] = str(tmp)
        try:
            check("a symbol-only session id finds no transcript", B.find_transcript("!!!") is None)
            got = B.find_transcript("real")
            check(
                "control: a real id prefix finds its transcript",
                got is not None and got.name == "real.jsonl",
                str(got),
            )
        finally:
            if old is None:
                del os.environ["CLAUDE_CONFIG_DIR"]
            else:
                os.environ["CLAUDE_CONFIG_DIR"] = old
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def main():
    test_epoch_reading_and_transcript_lookup()
    test_arithmetic()
    test_arithmetic_in(HERE)
    test_bands(HERE)
    test_retro(HERE)
    test_retro_operation(HERE)
    test_retro_operation_mutant()
    test_precompact(HERE)
    test_compact_boundary(HERE)
    test_new_epoch_reading(HERE)
    test_mutations()
    test_cleanup_stale_state_files()
    print("\n%d checks, %d failures" % (CHECKS[0], len(FAILURES)))
    if FAILURES:
        for f in FAILURES:
            print("  FAILED: %s" % f)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
