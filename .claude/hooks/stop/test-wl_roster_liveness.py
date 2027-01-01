#!/usr/bin/env python3
"""Controls for one notion of "live" across the roster's two checks.

    python3 .claude/hooks/stop/test-wl_roster_liveness.py

Auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py. The Stop hook's "LEASED TO A FINISHED WORKER" (`leased_dead`) and "UNLEASED WRITER" (`unleased`) rows both come from `wl_roster.roster`, and `live_estimate` is the cap check's reading. An agent that ended its turn to wait on its own background shell is live to all of them, whether the harness event lists it as running or not (2026-12-12: agent a559914919e1332ce read as finished, then as an unleased writer one stop later). A finished agent with no armed shell, one whose armed shell already reported back, and one quiet past WAIT_HORIZON_MIN stay finished. Nothing here touches the real store: the fold is in memory and the transcripts live in a temp config dir.
"""

import atexit
import datetime
import importlib.util
import json
import os
import pathlib
import shutil
import tempfile
import time

import wl_core as C
import wl_report as RPT
import wl_roster as R

_CI = pathlib.Path(__file__).resolve().parents[3] / ".ci" / "rediacc_ci"


def _by_file(name):
    spec = importlib.util.spec_from_file_location(name, _CI / ("%s.py" % name))
    if spec is None or spec.loader is None:
        raise SystemExit("%s: .ci/rediacc_ci/%s.py is missing" % (__file__, name))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


controls = _by_file("controls")
T = controls.Controls("wl_roster_liveness", floor=6)
check = T.check

ME = "deadbeef"
SID = "deadbeef-1111-2222-3333-444444444444"
AID = "a1b2c3d4e5f6a7b8c"
SHELL = "bshell001"


class Fold:
    def __init__(self, recs):
        self.items = recs
        self.by_id = {r["id"]: r for r in recs}


def leased_item(worker):
    text = "write the thing"
    until = (datetime.datetime.now(datetime.UTC) + datetime.timedelta(minutes=60)).strftime(
        "%Y-%m-%dT%H:%MZ"
    )
    line = "- [>] (%s) %s until:%s worker:%s" % (ME, text, until, worker)
    return {
        "id": "c3c3c3c3",
        "state": ">",
        "owner": ME,
        "text": text,
        "basetext": text,
        "line": line,
        "worker": worker,
        "first": "2026-12-12T00:00Z",
        "upd": "2026-12-12T00:00Z",
    }


def agent_lines(armed, reported):
    """The transcript of an agent that launched a background Bash call and ended its turn."""
    lines = [{"type": "user", "message": {"content": "go"}, "backgroundTaskId": SHELL}]
    if not armed:
        lines = [{"type": "user", "message": {"content": "go"}}]
    if reported:
        lines.append({"type": "user", "message": {"content": "<task-id>%s</task-id>" % SHELL}})
    lines.append(
        {
            "type": "assistant",
            "message": {
                "stop_reason": "end_turn",
                "content": [{"type": "text", "text": "waiting"}],
            },
        }
    )
    return lines


def verdict(armed=True, reported=False, age_s=60, listed=True, lead_notice=False):
    """`wl_roster.roster` for a lease on AID, the agent's transcript last written `age_s` seconds ago."""
    where = tempfile.mkdtemp(prefix="roster-liveness-")
    atexit.register(shutil.rmtree, where, ignore_errors=True)
    old = os.environ.get("CLAUDE_CONFIG_DIR")
    os.environ["CLAUDE_CONFIG_DIR"] = where
    try:
        proj = (
            pathlib.Path(where)
            / "projects"
            / RPT._munged(C.project_root(C.project_start({"cwd": where})))
        )
        sub = proj / SID / "subagents"
        sub.mkdir(parents=True)
        (sub / ("agent-%s.meta.json" % AID)).write_text(
            json.dumps({"agentType": "general-purpose", "description": "writer"})
        )
        jsonl = sub / ("agent-%s.jsonl" % AID)
        jsonl.write_text(
            "\n".join(json.dumps(x, separators=(",", ":")) for x in agent_lines(armed, reported))
            + "\n"
        )
        t = time.time() - age_s
        os.utime(jsonl, (t, t))
        lead = None
        if lead_notice:
            lead = pathlib.Path(where) / "lead.jsonl"
            lead.write_text(
                '<task-id>%s</task-id><summary>Agent "x" is waiting on its own background work</summary>\n'
                % AID
            )
        bg = [{"type": "shell", "id": SHELL, "status": "running"}]
        if listed:
            bg.append({"type": "subagent", "id": AID, "status": "running"})
        event = {
            "cwd": where,
            "session_id": SID,
            "background_tasks": bg,
            "transcript_path": str(lead) if lead else "",
        }
        return R.roster(
            event,
            Fold([leased_item(AID)]),
            SID,
            state_doc={},
            cwd=where,
            verdicts={},
        )
    finally:
        if old is None:
            os.environ.pop("CLAUDE_CONFIG_DIR", None)
        else:
            os.environ["CLAUDE_CONFIG_DIR"] = old
        shutil.rmtree(where, ignore_errors=True)


def dead(v):
    return [i for i, _w, _c in v["leased_dead"]]


# THE DISAGREEMENT: the event lists the agent as running, its turn ended, its own shell is armed. It is live: not a finished worker.
v = verdict(listed=True)
check("listed, turn ended, shell armed: not leased to a finished worker", dead(v), [])
# The same agent not listed, found through the shell the event lists (the unleased-writer reading): live as well, so the two readings agree.
v = verdict(listed=False)
check("unlisted, shell armed: not leased to a finished worker", dead(v), [])
# Controls: the roster still calls a truly finished agent finished.
v = verdict(armed=False, listed=True)
check("control: no armed shell, still finished", dead(v), ["c3c3c3c3"])
v = verdict(armed=True, reported=True, listed=True)
check("control: shell reported back, still finished", dead(v), ["c3c3c3c3"])
v = verdict(age_s=R.WAIT_HORIZON_MIN * 60 + 600, listed=True)
check("control: quiet past the wait horizon, still finished", dead(v), ["c3c3c3c3"])
v = verdict(listed=True, lead_notice=True)
check("harness notice, listed: not leased to a finished worker", dead(v), [])

T.exit()
