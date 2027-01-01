#!/usr/bin/env python3
"""One agent, one item: a writer whose brief names an open item of the session rides THAT item from spawn to report, and no second item carries its agent id (finding #b117f1d8).

    python3 .claude/hooks/stop/test-oneagent-oneitem.py

Auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py (glob over test-*.py under .claude/hooks/stop/).

Found 2026-12-04: a writer whose one-line brief named #426181ec beside the word "elsewhere" got a second item (#d508b912) from spawn tracking, because `wl_checks.claimed_text` dropped the whole line, and the report fold released only one of the two. Both rails run here for real against a disposable store: the post-tool member `agent_spawn.track` on the Agent payload, then `wl_reportfold.fold_report` on the SubagentStop report.

TWIN: the same flow with an excluding sentence about the item ("Do not touch #<id>.") must NOT ride it, so the claim reading is what decides, not a bare id match.
"""

import importlib
import importlib.util
import os
import pathlib
import subprocess
import tempfile

_REAL = pathlib.Path(__file__).resolve()
_CI = _REAL.parents[3] / ".ci" / "rediacc_ci"
_spec = importlib.util.spec_from_file_location("controls", _CI / "controls.py")
if _spec is None or _spec.loader is None:
    raise SystemExit("%s: .ci/rediacc_ci/controls.py is missing" % __file__)
controls = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(controls)

T = controls.Controls("oneagent-oneitem", floor=8)
check = T.check

ME = "cafe0001"
SID = ME + "-0000-4000-8000-000000000000"
MEMBER = _REAL.parents[1] / "post-tool" / "agent_spawn.py"

_tmp = tempfile.TemporaryDirectory()
TMP = pathlib.Path(_tmp.name)
ROOT = TMP / "root"
ROOT.mkdir()
subprocess.run(["git", "init", "-q", str(ROOT)], check=True)
(TMP / "store").mkdir()
(TMP / "t").mkdir()
# The store, the session and the root are pinned before any wl_* module loads: several read a WORKLIST_* knob at import, so they are imported by name below rather than at the top.
os.environ.update(
    CLAUDE_PROJECT_DIR=str(ROOT),
    WORKLIST_STORE_DIR=str(TMP / "store"),
    WORKLIST_SESSION_ID=SID,
    WORKLIST_READ_MEMO="off",
    TMPDIR=str(TMP / "t"),
)
C = importlib.import_module("wl_core")
RF = importlib.import_module("wl_reportfold")
S = importlib.import_module("wl_store")

_mspec = importlib.util.spec_from_file_location("agent_spawn_t", MEMBER)
if _mspec is None or _mspec.loader is None:
    raise SystemExit("%s: %s is missing" % (__file__, MEMBER))
member = importlib.util.module_from_spec(_mspec)
_mspec.loader.exec_module(member)

WL = C.worklist_for(C.project_start())


def payload(prompt, aid):
    return {
        "session_id": SID,
        "tool_name": "Agent",
        "tool_input": {
            "description": "writer wave",
            "prompt": prompt,
            "subagent_type": "general-purpose",
        },
        "tool_response": {"agentId": aid, "isAsync": True, "status": "async_launched"},
    }


def carries(rec, aid):
    """Whether an item names the agent: its worker, its lease history or an `agent <id>` text token."""
    return (
        rec.get("worker") == aid
        or aid in (rec.get("lease_workers") or ())
        or ("agent %s" % aid) in str(rec.get("text") or "")
    )


def run(brief_fmt, aid):
    """Add one open item, spawn an agent whose brief is `brief_fmt % item`, fold its report; returns (item id, the open rows naming the agent)."""
    rid = S.add_item(WL, ME, "(%s) gen step fix" % ME, root=ROOT)
    member.track(payload(brief_fmt % rid, aid))
    RF.fold_report(ROOT, WL, ME, aid, "Finished. No lease commits.", "", unlanded=lambda *_a: {})
    rows = [
        r for r in S.load(WL, sync=False).items if r.get("state") in (" ", ">") and carries(r, aid)
    ]
    return rid, rows


ONE_LINE = (
    "Follow the brief. Finding #%s: the gen step fails. Invoke it the way the repo runs "
    "gen-docs elsewhere; sweep siblings."
)
rid, rows = run(ONE_LINE, "a0a0a0a0a0a0a0a01")
check("one-line brief: exactly one open row carries the agent", len(rows), 1)
check("one-line brief: that row is the named item", [r["id"] for r in rows], [rid])
check(
    "one-line brief: the named item is released after the report",
    rows[0]["state"] if rows else None,
    " ",
)

rid2, rows2 = run("Item #%s: fix the gen step.", "b0b0b0b0b0b0b0b02")
check("control: a plain claiming brief rides the named item", [r["id"] for r in rows2], [rid2])
check("control: released after the report", rows2[0]["state"] if rows2 else None, " ")

rid3, rows3 = run("Survey the gen step. Do not touch #%s.", "c0c0c0c0c0c0c0c03")
check("twin: an excluding sentence never rides the item", rid3 in [r["id"] for r in rows3], False)
check("twin: the agent rides one new item instead", len(rows3), 1)
check("twin: that new item is released too", rows3[0]["state"] if rows3 else None, " ")

_tmp.cleanup()
T.exit()
