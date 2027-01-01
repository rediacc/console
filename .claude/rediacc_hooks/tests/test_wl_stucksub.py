"""Stuck sub-agents and the background-shell OS oracle (wl_stucksub, operator ruling 2026-12-05).

Sub-agent a3f15bad3fb0a0e0d armed daemon shell bij5nzcn2 (`./run.sh account dev`), delivered an interim report and ended its turn; it sat "waiting on 1 shell" for six hours while `wl_roster.armed_waiters` dropped it past the 120-minute horizon and no check fired. Three fixes are pinned here:

  1. the OS oracle: a task's holder is the process whose fd 1 or 2 is its `tasks/<id>.output`, under the harness pid; `wl_liveness.verify_background` uses it for the lead's shells too;
  2. a STUCK SUB-AGENT row (FLOOR, `roster-dead`) for an armed shell the oracle calls a daemon (holder alive, agent final or past the horizon) or an orphan (no holder, no end marker, turn ended), and for a Monitor armed past the horizon;
  3. SubagentStop blocks once on a final-shaped report whose own shell is still armed.

Every fire case has a control differing by one planted fact: a live holder, a transcript inside the grace, an end marker, a notification, an interim report.
"""

from __future__ import annotations

import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import time

import pytest

from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_roster import mk_sub, subagents_dir
from rediacc_hooks.tests.test_wl_stuckshell import (
    TICK_BODY,
    plant_launch,
    plant_notified,
    plant_report,
)

AID = "a3f15bad3fb0a0e0d"
SHELL = "bij5nzcn2"

ROWS_SNIPPET = r"""
import json, sys
sys.path.insert(0, sys.argv[1])
import wl_stucksub as S
ev = json.loads(sys.stdin.read())
problems = []
probe = None
if sys.argv[2] == "blind":
    def probe():
        raise S.ProbeBlindError("planted")
rows = S.stop_rows(ev, ev["session_id"], problems=problems, probe=probe)
print(json.dumps({"rows": rows, "problems": problems}))
"""


def harness_env() -> dict:
    """The oracle anchored at this test process, so a child it spawns is a descendant of the 'harness'."""
    return {"WORKLIST_HARNESS_PID": str(os.getpid())}


def rows_of(fix, probe: str = "real") -> tuple[dict, list]:
    proc = subprocess.run(
        [sys.executable, "-c", ROWS_SNIPPET, str(wlfix.STOP_DIR), probe],
        input=fix.event(),
        capture_output=True,
        text=True,
        env=fix.stop_env(harness_env()),
        check=False,
    )
    assert proc.returncode == 0, proc.stderr[-800:]
    got = json.loads(proc.stdout)
    return dict(got["rows"]), got["problems"]


def verdicts(rows: dict) -> dict:
    return {aid: [(t[0], t[2]) for t in row["tasks"]] for aid, row in rows.items()}


def armed_agent(fix, quiet_min: float, last: str = "end_turn", sid: str = SHELL) -> None:
    """A sub-agent whose turn ended (or not, `last`) `quiet_min` ago, with background shell `sid` launched before that and never notified back."""
    mk_sub(fix, AID, "general-purpose", quiet_min, last=last, running=False)
    plant_launch(fix, AID, sid, quiet_min + 5, running=False)


class Holder:
    """A real process whose stdout is `tasks/<sid>.output`: the shape the harness gives a background Bash call."""

    def __init__(self, base: pathlib.Path, sid: str = SHELL):
        tasks = base / "streams" / "tasks"
        tasks.mkdir(parents=True, exist_ok=True)
        with open(tasks / ("%s.output" % sid), "wb") as out:
            self.proc = subprocess.Popen(["sleep", "300"], stdout=out, stderr=subprocess.DEVNULL)

    def __enter__(self):
        return self.proc

    def __exit__(self, *_exc):
        self.proc.kill()
        self.proc.wait()


def stamp(minutes_ago: float) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() - minutes_ago * 60))


def plant_monitor(fix, sid: str, minutes_ago: float) -> None:
    """A Monitor launch record (`toolUseResult.taskId`) before the transcript's final record, mtime kept."""
    tx = subagents_dir(fix) / ("agent-%s.jsonl" % AID)
    st = tx.stat()
    rec = {"type": "user", "timestamp": stamp(minutes_ago), "toolUseResult": {"taskId": sid}}
    lines = tx.read_text(encoding="utf-8").splitlines(keepends=True)
    tx.write_text(
        "".join(lines[:-1]) + json.dumps(rec, separators=(",", ":")) + "\n" + lines[-1],
        encoding="utf-8",
    )
    os.utime(tx, (st.st_atime, st.st_mtime))


# ---- (2) orphan: armed, no holder, no end marker, turn ended -----------------------------------


def test_orphan_shell_of_an_ended_agent_is_flagged(wl):
    armed_agent(wl, 60)
    rows, problems = rows_of(wl)
    assert problems == [], problems
    assert verdicts(rows) == {AID: [(SHELL, "orphan")]}, rows


def test_control_a_live_holder_keeps_the_waiter_working(wl, tmp_path):
    armed_agent(wl, 60)
    with Holder(tmp_path):
        rows, problems = rows_of(wl)
    assert problems == [], problems
    assert rows == {}, rows


def test_control_a_transcript_that_grew_inside_the_grace_is_not_flagged(wl):
    armed_agent(wl, 2)
    assert rows_of(wl) == ({}, [])


def test_control_an_agent_mid_tool_call_is_not_flagged(wl):
    armed_agent(wl, 60, last="tool_use")
    assert rows_of(wl) == ({}, [])


def test_control_a_notified_shell_is_not_armed(wl):
    armed_agent(wl, 60)
    plant_notified(wl, AID, SHELL)
    assert rows_of(wl) == ({}, [])


@pytest.fixture
def real_stream(wl):
    """The shell's real stream path, `<tmp>/claude-<uid>/<project>/<session>/tasks/<sid>.output`, removed afterwards."""
    folder = subagents_dir(wl)
    project, session = folder.parents[1].name, folder.parent.name
    tmp = wl.stop_env().get("TMPDIR") or tempfile.gettempdir()
    top = pathlib.Path(tmp, "claude-%d" % os.getuid(), project)
    path = top / session / "tasks" / ("%s.output" % SHELL)
    path.parent.mkdir(parents=True, exist_ok=True)
    yield path
    shutil.rmtree(top, ignore_errors=True)


def test_control_an_end_marker_clears_the_orphan(wl, real_stream):
    armed_agent(wl, 60)
    real_stream.write_text("done\n[exited with code 0]\n", encoding="utf-8")
    assert rows_of(wl) == ({}, [])


def test_the_same_stream_without_its_end_marker_is_an_orphan(wl, real_stream):
    armed_agent(wl, 60)
    real_stream.write_text("still going\n", encoding="utf-8")
    assert verdicts(rows_of(wl)[0]) == {AID: [(SHELL, "orphan")]}


# ---- (2) daemon: holder alive, agent final or past the horizon ---------------------------------


def test_daemon_past_the_horizon_is_flagged_with_its_holder(wl, tmp_path):
    """The a3f15bad3fb0a0e0d shape: `./run.sh account dev` held its stream for six hours."""
    armed_agent(wl, 130)
    with Holder(tmp_path) as proc:
        rows, problems = rows_of(wl)
    assert problems == [], problems
    assert verdicts(rows) == {AID: [(SHELL, "daemon")]}, rows
    assert rows[AID]["tasks"][0][3] == [proc.pid], rows


def test_daemon_of_an_agent_whose_final_report_is_captured(wl, tmp_path):
    armed_agent(wl, 60)
    plant_report(wl, AID, 59, TICK_BODY)
    with Holder(tmp_path):
        rows, _problems = rows_of(wl)
    assert verdicts(rows) == {AID: [(SHELL, "daemon")]}, rows


def test_control_an_interim_report_keeps_a_held_shell_working(wl, tmp_path):
    armed_agent(wl, 60)
    plant_report(wl, AID, 59, "Waiting on the account dev server in its shell. " * 3)
    with Holder(tmp_path):
        assert rows_of(wl) == ({}, [])


# ---- (2) a Monitor armed past the horizon ------------------------------------------------------


def test_a_monitor_armed_past_the_horizon_is_flagged(wl):
    mk_sub(wl, AID, "general-purpose", 130, last="end_turn", running=False)
    plant_monitor(wl, "mwatch01", 135)
    assert verdicts(rows_of(wl)[0]) == {AID: [("mwatch01", "horizon")]}


def test_control_a_monitor_inside_the_horizon_is_waiting(wl):
    mk_sub(wl, AID, "general-purpose", 60, last="end_turn", running=False)
    plant_monitor(wl, "mwatch01", 65)
    assert rows_of(wl) == ({}, [])


# ---- nothing unread passes ---------------------------------------------------------------------


def test_a_blind_oracle_is_reported_not_passed(wl):
    armed_agent(wl, 60)
    rows, problems = rows_of(wl, probe="blind")
    assert rows == {}, rows
    assert len(problems) == 1, problems
    assert "shell oracle: planted" in problems[0], problems


def test_an_unreadable_transcript_is_reported_not_passed(wl):
    armed_agent(wl, 60)
    tx = subagents_dir(wl) / ("agent-%s.jsonl" % AID)
    tx.unlink()
    tx.mkdir()
    rows, problems = rows_of(wl)
    assert rows == {}, rows
    assert len(problems) == 1, problems
    assert AID in problems[0], problems


def test_session_holders_refuses_an_unreadable_table() -> None:
    stucksub = wlfix.import_wl("wl_stucksub")
    with pytest.raises(stucksub.ProbeBlindError):
        stucksub.session_holders(table=[])


# ---- through the whole Stop hook ---------------------------------------------------------------


def test_the_stuck_agent_blocks_the_stop_with_the_remedy(wl):
    armed_agent(wl, 60)
    wl.say("working\n\n## Remaining\n- the vm legs report")
    got = wl.run(harness_env())
    assert "STUCK SUB-AGENT: 1 sub-agent(s)" in got.out, got.out[:4000]
    assert "shell %s is SUSPECT" % SHELL in got.out, got.out[:4000]
    assert "TaskStop %s" % AID in got.out, got.out[:4000]
    assert "SendMessage to %s" % AID in got.out, got.out[:4000]


def test_a_daemon_names_the_shell_to_stop(wl, tmp_path):
    armed_agent(wl, 130)
    wl.say("working\n\n## Remaining\n- the vm legs report")
    with Holder(tmp_path):
        got = wl.run(harness_env())
    assert "TaskStop %s" % SHELL in got.out, got.out[:4000]


def test_control_the_same_agent_inside_the_grace_does_not_block(wl):
    armed_agent(wl, 2)
    wl.say("working\n\n## Remaining\n- the vm legs report")
    got = wl.run(harness_env())
    assert "STUCK SUB-AGENT" not in got.out, got.out[:4000]


def test_the_key_is_floor_and_survives_every_stand_down_profile() -> None:
    eff = wlfix.import_wl("wl_effort")
    std = wlfix.import_wl("wl_standdown")
    checks = wlfix.import_wl("wl_checks")
    for level in ("off", "on"):
        assert eff.verdict("roster-dead", level, table={}) == eff.BLOCK, level
    for profile in std.PROFILES:
        assert checks.stand_down_keeps(profile, "roster-dead", True, False), profile
    # Control: a key with no floor row is off at `off`, so the loop above can fail.
    assert eff.verdict("stuck-shell-live", "off", table=eff.load()[0]) != eff.BLOCK


# ---- (1) verify_background reads the stream holder, not the command text -----------------------


def test_verify_background_confirms_the_stream_holder_and_not_a_lookalike(tmp_path):
    liveness = wlfix.import_wl("wl_liveness")
    command = "sleep 987654321098"
    rows = [
        {"id": "sh1", "type": "shell", "status": "running", "command": command},
        {"id": "tm1", "type": "teammate", "status": "running"},
    ]
    tasks = tmp_path / "tasks"
    tasks.mkdir()
    lookalike = subprocess.Popen(command.split(), stdout=subprocess.DEVNULL)
    try:
        time.sleep(0.1)
        # The same command text with no hold on sh1's stream: the old command match confirmed it.
        first = liveness.verify_background(rows, ancestors={os.getpid()})
        with open(tasks / "sh1.output", "wb") as out:
            holder = subprocess.Popen(command.split(), stdout=out)
        try:
            time.sleep(0.1)
            second = liveness.verify_background(rows, ancestors={os.getpid()})
        finally:
            holder.kill()
            holder.wait()
        third = liveness.verify_background(rows, ancestors={os.getpid()})
    finally:
        lookalike.kill()
        lookalike.wait()
    assert first == {"sh1": "suspect", "tm1": "unverifiable"}, first
    assert second == {"sh1": "confirmed", "tm1": "unverifiable"}, second
    assert third["sh1"] == "suspect", third


# ---- (3) SubagentStop holds a final report whose own shell is still armed, once ------------------

STOP_SNIPPET = r"""
import json, sys
sys.path.insert(0, sys.argv[1])
import wl_report as RPT
print(json.dumps(RPT.handle_subagent_stop(json.loads(sys.stdin.read()))))
"""


def subagent_stop(fix, final: str) -> str:
    tx = subagents_dir(fix) / ("agent-%s.jsonl" % AID)
    ev = {
        "agent_id": AID,
        "agent_type": "general-purpose",
        "session_id": wlfix.SID,
        "cwd": str(fix.proj),
        "agent_transcript_path": str(tx),
        "last_assistant_message": final,
        "stop_hook_active": False,
    }
    proc = subprocess.run(
        [sys.executable, "-c", STOP_SNIPPET, str(wlfix.STOP_DIR)],
        input=json.dumps(ev),
        capture_output=True,
        text=True,
        env=fix.stop_env(),
        check=False,
    )
    assert proc.returncode == 0, proc.stderr[-800:]
    return json.loads(proc.stdout)


CLOSING = "All three VM legs are fixed, committed and green on their named tests. " * 12


def test_a_final_report_with_its_shell_armed_is_held_once(wl):
    armed_agent(wl, 1)
    first = subagent_stop(wl, TICK_BODY)
    assert SHELL in first, first
    assert "interim" in first, first
    second = subagent_stop(wl, CLOSING)
    assert second == "", second


def test_control_an_interim_report_with_its_shell_armed_is_not_held(wl):
    armed_agent(wl, 1)
    assert subagent_stop(wl, "Waiting on shell %s; the report follows." % SHELL) == ""


def test_control_a_final_report_with_no_shell_armed_is_not_held(wl):
    armed_agent(wl, 1)
    plant_notified(wl, AID, SHELL)
    assert subagent_stop(wl, TICK_BODY) == ""


def test_control_a_final_report_waiting_on_a_monitor_is_not_held(wl):
    mk_sub(wl, AID, "general-purpose", 1, last="end_turn", running=False)
    plant_monitor(wl, "mwatch01", 2)
    assert subagent_stop(wl, TICK_BODY) == ""
