"""The stop-gate judge obeys the effort table (operator ruling 2026-10-14T09:27Z, agent/plans/PLAN-stop-hook-effort-tuning.md).

A report key the table does not block (`no-remaining` advised at the then effort smart; since the two-level dial of 2026-12-04, a row the tuner demoted to `none`) must not block through the judge either, and the judge still blocked on exactly that demand. (`out-of-sync` left the bases with the missing-ids fact, agent/plans/PLAN-stop-hook-store-status.md J1; a status-table continue is read as stop at every level by `settle_status_demand`, test_wl_judge_facts.py.) A `continue` now names its `basis`; one resting only on a report key that does not block at the level is read as stop and its order rides the advisory queue under that key. At high the same answer blocks.

Three layers: `settle_by_effort` alone, `run_judge` through a canned `claude` that records its argv (the prompt and the schema it was handed), and the real Stop hook.
"""

from __future__ import annotations

import json
import os
import shutil
import stat
import sys
import types

import pytest

from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_roster import mk_sub, plant_lease

J = wlfix.import_wl("wl_judge")


@pytest.fixture
def wl(tmp_path):
    """One hook sandbox per test (wlfix.Fixture)."""
    fixture = wlfix.Fixture(tmp_path / "hookfix")
    fixture.setup()
    return fixture


REPORT_ONLY = {
    "verdict": "continue",
    "reason": "The wait is real, but the report gives no designation for the parked decision.",
    "next_action": "Add the designation line for the parked decision.",
    "basis": "no-remaining",
}


# The live effort.json moves with every tuner run, so nothing here reads it: in PINNED the report key is a demoted row (`none`: recorded, never shown, never blocking), which is the shape the judge's settle logic exists for; in PINNED_ON it blocks.
PINNED = {"checks": {"no-remaining": {"block": "none"}}}
PINNED_ON = {"checks": {"no-remaining": {"block": "on"}}}


@pytest.fixture(autouse=True)
def pinned_table(monkeypatch):
    """In-process `wl_effort.load()` answers PINNED (the subprocess layer gets the same table through `pinned_hook`)."""
    monkeypatch.setattr(J.wl_effort, "load", lambda *_args: (PINNED, ""))


def pinned_hook(fix, table=None):
    """Point `fix` at a copy of the Stop hook whose effort.json (at the copy's parents[2] / config) is `table` (PINNED by default)."""
    hooks = fix.base / "hooks"
    shutil.copytree(wlfix.STOP_DIR, hooks / "stop", ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copytree(
        wlfix.STOP_DIR.parent / "context",
        hooks / "context",
        ignore=shutil.ignore_patterns("__pycache__", "state"),
    )
    # wl_proc finds .ci/rediacc_ci/proc.py, and wl_prscope the rediacc_hooks package, at the copy's parents[2].
    (fix.base / ".ci").symlink_to(wlfix.STOP_DIR.parents[2] / ".ci")
    (fix.base / "rediacc_hooks").symlink_to(wlfix.STOP_DIR.parents[1] / "rediacc_hooks")
    (fix.base / "config").mkdir()
    (fix.base / "config" / "effort.json").write_text(json.dumps(table or PINNED), encoding="utf-8")
    fix.hook = hooks / "stop" / "worklist.py"


# ---- settle_by_effort ---------------------------------------------------------------------------


def test_smart_reads_a_report_only_continue_as_stop_and_hands_back_the_order():
    got = J.settle_by_effort(dict(REPORT_ONLY), "on")
    assert got["verdict"] == "stop", got
    assert got["next_action"] == ""
    assert "read as stop at effort on" in got["reason"]
    [(key, text)] = got["effort_advised"]
    assert key == "no-remaining"
    assert "no designation for the parked decision" in text
    assert "Add the designation line for the parked decision." in text


def test_a_blocking_row_keeps_the_block():
    got = J.settle_by_effort(dict(REPORT_ONLY), "on", PINNED_ON)
    assert got["verdict"] == "continue", got
    assert "effort_advised" not in got


def test_the_handed_back_order_is_sanitized_like_a_blocking_one():
    """settle_by_effort blanks `next_action`, so the closing sanitizer never sees it; an operator-only order must not reach the advisory queue unrewritten (19f83ada.1)."""
    answer = {**REPORT_ONLY, "next_action": "Merge 563 once the list is complete."}
    got = J.settle_by_effort(dict(answer), "on")
    [(_key, text)] = got["effort_advised"]
    assert "rejected by the stop gate" in text, text
    assert "Next: Merge 563" not in text, text
    control = J.settle_by_effort(dict(REPORT_ONLY), "on")["effort_advised"][0][1]
    assert "Add the designation line for the parked decision." in control


@pytest.mark.parametrize(
    ("label", "change"),
    [
        ("work basis", {"basis": "work"}),
        ("no basis", {"basis": None}),
        ("a stop", {"verdict": "stop"}),
    ],
)
def test_controls_that_stand_on_a_demoted_row(label, change):
    answer = {**REPORT_ONLY, **change}
    got = J.settle_by_effort(answer, "on")
    assert got["verdict"] == answer["verdict"], label
    assert "effort_advised" not in got, label


def test_the_table_decides_not_a_list_in_the_judge():
    """A planted table where no-remaining blocks keeps the continue: the row is read, not assumed."""
    assert J.settle_by_effort(dict(REPORT_ONLY), "on", PINNED_ON)["verdict"] == "continue"
    assert J.report_bases_quiet("on", PINNED_ON) == ()
    assert J.report_bases_quiet("on", PINNED) == ("no-remaining",)
    # At `off` no report key blocks.
    assert J.report_bases_quiet("off", PINNED_ON) == ("no-remaining",)
    # A key the table does not list blocks (wl_effort's fail-closed rule), so it is never quiet.
    assert J.report_bases_quiet("on", {"checks": {}}) == ()
    assert J.report_bases_quiet(None) == ()


# ---- run_judge through a canned claude ------------------------------------------------------------


@pytest.fixture
def judge(tmp_path, monkeypatch):
    """A canned `claude` that records its whole argv and answers `answer(...)`."""
    bindir = tmp_path / "bin"
    bindir.mkdir()
    seen = tmp_path / "argv.json"
    reply = tmp_path / "reply.json"
    script = bindir / "claude"
    script.write_text(
        "#!/usr/bin/env python3\nimport json, sys\n"
        "a = sys.argv[1:]; p = sys.stdin.read()  # the real CLI reads the prompt from stdin\n"
        "open(%r, 'w').write(json.dumps({'argv': a, 'stdin': p}))\n"
        "print(open(%r).read())\n" % (str(seen), str(reply)),
        encoding="utf-8",
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv("PATH", "%s:%s:/usr/bin:/bin" % (bindir, os.path.dirname(sys.executable)))
    monkeypatch.setenv("TMPDIR", str(tmp_path))

    def answer(out):
        reply.write_text(json.dumps({"is_error": False, "structured_output": out}), "utf-8")

    def argv():
        got = json.loads(seen.read_text(encoding="utf-8"))
        return got["stdin"], json.loads(got["argv"][got["argv"].index("--json-schema") + 1])

    def raw():
        return json.loads(seen.read_text(encoding="utf-8"))

    return types.SimpleNamespace(answer=answer, argv=argv, raw=raw)


def ask(level):
    return J.run_judge(
        ["[ ] (deadbeef) an open item"],
        0,
        "Waiting on the writer.",
        0,
        "none declared",
        with_riders=False,
        effort_level=level,
    )


def test_run_judge_on_a_demoted_row_asks_the_basis_and_settles(judge):
    judge.answer(dict(REPORT_ONLY))
    verdict, err = ask("on")
    assert err is None, err
    prompt, schema = judge.argv()
    assert "BASIS." in prompt
    assert "basis" in schema["required"]
    assert verdict["verdict"] == "stop", verdict
    assert verdict["effort_advised"][0][0] == "no-remaining"


def test_run_judge_sends_the_prompt_on_stdin_and_never_on_argv(judge):
    """The regression 28fe750138 fixed: a prompt on argv fails with E2BIG once it is long."""
    judge.answer(dict(REPORT_ONLY))
    _verdict, err = ask("on")
    assert err is None, err
    got = judge.raw()
    assert "BASIS." in got["stdin"]
    assert not any("BASIS." in a for a in got["argv"]), got["argv"]
    assert max(len(a) for a in got["argv"]) < len(got["stdin"])


def test_run_judge_with_a_blocking_row_asks_no_basis_and_blocks(judge, monkeypatch):
    monkeypatch.setattr(J.wl_effort, "load", lambda *_args: (PINNED_ON, ""))
    judge.answer(dict(REPORT_ONLY))
    verdict, err = ask("on")
    assert err is None, err
    prompt, schema = judge.argv()
    assert "BASIS." not in prompt
    assert "basis" not in schema["required"]
    assert verdict["verdict"] == "continue", verdict


# ---- the real Stop hook ---------------------------------------------------------------------------


def one_writer_world(fix, table):
    """One live leased writer, nothing else open: the stop reaches the judge, which answers REPORT_ONLY. Effort `on`, the hook's effort.json `table`."""
    pinned_hook(fix, table)
    fix.settings(effort="on")
    fix.brief_now()
    fix.hand_now()
    mk_sub(fix, "a1111111111111111", "general-purpose", 0)
    plant_lease(fix, "jw01", "a1111111111111111")
    script = fix.base / "binonly" / "claude"
    script.write_text(
        "#!/usr/bin/env python3\nprint(%r)\n"
        % json.dumps({"is_error": False, "structured_output": REPORT_ONLY}),
        encoding="utf-8",
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    fix.say("waiting on the writer\n\n## Remaining\n- the writer's item")


def queued(fix):
    path = fix.wl.with_suffix(".state-%s.json" % wlfix.ME)
    doc = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    return {
        str(e.get("key")): str(e.get("text")) for e in (doc.get("outq") or {}).get("items") or []
    }


def test_the_stop_hook_does_not_block_on_a_demoted_report_key(wl):
    one_writer_world(wl, PINNED)
    got = wl.runj()
    assert "judge says continue" not in got.out, got.out[:800]
    # A `none` row is recorded and never shown: the handed-back order is not queued either.
    assert "no-remaining" not in queued(wl), queued(wl)


def test_the_stop_hook_blocks_on_the_same_answer_when_the_row_blocks(wl):
    one_writer_world(wl, PINNED_ON)
    got = wl.runj()
    assert got.decision == "block", got.out[:800]
    assert "judge says continue" in got.out, got.out[:800]


def test_the_schema_no_longer_accepts_out_of_sync():
    """J1: `out-of-sync` left the basis enum and REPORT_BASES; `no-remaining` and `work` stay."""
    assert J.JUDGE_SCHEMA["properties"]["basis"]["enum"] == ["work", "no-remaining"]
    assert J.REPORT_BASES == ("no-remaining",)
    assert "out-of-sync" not in J.JUDGE_BASIS


def test_the_settle_chain_still_applies_settle_by_effort_to_no_remaining(judge):
    """Through run_judge: the status-demand rule sits beside the wait-only rule and does not swallow a no-remaining continue, which settle_by_effort still reads on a demoted row."""
    judge.answer(dict(REPORT_ONLY))
    verdict, err = ask("on")
    assert err is None, err
    assert verdict["verdict"] == "stop", verdict
    assert verdict["effort_advised"][0][0] == "no-remaining"
    assert "status_demand" not in verdict
