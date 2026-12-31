#!/usr/bin/env python3
"""wl_report: durable capture of sub-agent reports, and a pushed unread inbox.

THE DEFECT THIS CLOSES. A teammate's report arrives by SendMessage into the lead's conversation and nowhere the lead can look afterwards. After a compaction or a restart, a substantive report and an agent that went idle saying nothing are INDISTINGUISHABLE -- there is no artifact to consult and no record that the agent ever spoke. That is not a persistence problem in the abstract:
it is capture at a known moment, addressing that survives a restart, and unread-ness.

All three have an answer here:

  capture     `SubagentStop` hands over `last_assistant_message` verbatim, with
              `agent_id`, `agent_type` and `agent_transcript_path`, at the exact
              moment the agent finishes. PROBED LIVE, not inferred: it fires for
              plain `Task` sub-agents AND for `in_process_teammate` teammates,
              which was the single largest open question in the design.
  addressing  BRANCH, never session. `C.same_session` (wl_core.py:144) matches by
              PREFIX and a restarted session has a new id, so anything addressed
              session-to-session is unreachable after exactly the event this
              mechanism exists to survive.
  unread-ness a separate append-only `read.jsonl`, keyed PER READER. There is NO
              existing read marker anywhere in this system to copy, so the
              semantics are stated
              deliberately in `read_marks()` rather than inherited from a
              precedent that does not exist. Note the two keys are different on
              purpose: a REPORT is addressed by branch, a READ MARK is scoped by
              reader.

NO LOCK, ANYWHERE IN THIS MODULE, AND THAT IS LOAD-BEARING. One `os.write` of a single line under 1024 bytes onto an `O_APPEND` handle is atomic on POSIX (below PIPE_BUF) and serialised by the OS on Windows. Because it needs no lock it imports no `fcntl`, so it does not inherit the Windows import death that kills `wl_store.py` (line 46) and `worklist.py` (line 109) before they run
a single check. The 1024-byte cap enforced by `_fit` is what keeps that guarantee true, and it is enforced by SHRINKING values, never by dropping fields -- a reader that must tolerate missing keys cannot tell a capped line from a corrupt one.

Bodies never go in the index and never go in the worklist event log. Measured
over n=47 authored reports: min 3 938 B, median 17 575 B, max 115 720 B. The
MEDIAN is over 4x `AGENT_STATE_MAX_CHARS` (wl_store.py:82), so every existing carrier is disqualified at the middle of the distribution, not at its tail; and a 115 KB record inlined into the event log would be re-read IN FULL by `S.load` on every future stop, making it a permanent tax rather than a one-time write.

Stdlib only, no sibling imports beyond `wl_core` (which is itself stdlib-only and fcntl-free). Portable to linux, macOS and Windows on amd64 and arm64.
"""

import contextlib
import datetime
import hashlib
import json
import os
import pathlib
import re
import sys
import time
from typing import Any

import wl_common
import wl_core as C
import wl_store as S

# One index line must fit in a single atomic append. 4096 is PIPE_BUF on Linux;
# 1024 leaves headroom for every platform's weaker guarantee and is still ~5x a typical line.
INDEX_LINE_MAX = 1024
# The harness's own answer to an accepted StructuredOutput call, and how much of a transcript's end is read for it.
WORKFLOW_ACCEPTED = "Structured output provided successfully"
# One attachment row of up to 32 KB can stand behind the answer (17 transcripts of 2026-12-29), so the tail holds four such rows.
WORKFLOW_TAIL_BYTES = 131072
# Below this many characters, an agent's final message is an acknowledgement rather than a report. Calibrated against a measured capture: a real teammate's in-transcript final message runs 1.5-6 KB, so 200 separates "said nothing" from "said something terse" without mislabelling either.
SILENT_FLOOR = int(os.environ.get("WORKLIST_REPORT_SILENT_FLOOR", "200"))
# The SendMessage recipients that are the lead (agent/plans/PLAN-tick-tracking.md, Design 5). A send to anyone else is an order or a reply between sub-agents: it is counted as `out`, so the row still shows the agent ran, and it is never stored as the agent's report.
LEAD_RECIPIENTS = frozenset({"main", "team-lead", "lead"})
# A RELAY is an agent that talked only to other agents and handed the lead nothing but a short turn-end line. Calibrated on the 52 stored rows (2026-11-05) whose every send went to another agent: the 19 coordinator turns ended on 31-379 characters of status ("Waiting for the remaining nine."), and the 33 real reports on 854-8 580. 600 sits in that gap. Such a row is neither a report nor silent: the agent ran, and nothing in it is addressed to the lead.
RELAY_FLOOR = int(os.environ.get("WORKLIST_REPORT_RELAY_FLOOR", "600"))
TITLE_MAX = 120
# Surfacing is a context cost paid on every session start and every compaction.
SURFACE_MAX_LINES = int(os.environ.get("WORKLIST_REPORT_SURFACE_MAX", "25"))
# `--scan` only indexes an agent whose transcript has stopped growing, so a still-running agent is never captured mid-flight with a partial answer.
#
# THIS IS A PRE-FILTER, NOT THE VERDICT, and the distinction is the whole of `running_agent_ids` below. mtime is evidence about whether an agent is WRITING; the sentence above needs evidence about whether it is ALIVE. An agent blocked in one Bash call is silent by construction for the length of that call, so on 2026-09-07 two live agents -- one waiting on `check:ci-pytest` (661 s
# in this repo's own receipt), one on the bash gate battery (606 s) -- sailed past this check and were captured mid-thought. Raising the number cannot fix it: a full local run here is 785 s, so any threshold that survives a real gate makes the self-heal useless.
SCAN_IDLE_MIN = float(os.environ.get("WORKLIST_REPORT_SCAN_IDLE_MIN", "5"))
# How fresh a `.lastevent-<prefix>.json` sidecar must be for its roster to be believed. A DEAD session's sidecar freezes with its tasks still "running", so without this bound those ids would be protected forever and the self-heal `scan()` exists for would starve permanently and silently. 30 is not a fresh hand-picked number: `wl_store.py:1563` already answers "is this session
# live?"
# with `LIVE_MIN = 30` against the same file, and two answers to one question
# are how a codebase starts disagreeing with itself.
SCAN_LIVE_MIN = float(os.environ.get("WORKLIST_REPORT_SCAN_LIVE_MIN", "30"))
# `--scan` walks EVERY session's subagents dir under this project, and reads each candidate transcript whole (they run to 1.4 MB). Unbounded, the first run on a long-lived project would read gigabytes and resurrect months of finished agents as "unread". The window bounds both costs; anything older is history the index was never going to surface anyway.
SCAN_LOOKBACK_DAYS = float(os.environ.get("WORKLIST_REPORT_SCAN_LOOKBACK_DAYS", "7"))
# Transcripts here already reach 1.4 MB and nothing bounds them. Read at most this much (the tail, where the report is) so neither the stop hook nor a scan can be wedged by one pathological file.
TRANSCRIPT_MAX_BYTES = int(
    os.environ.get("WORKLIST_REPORT_TRANSCRIPT_MAX_BYTES", str(16 * 1024 * 1024))
)
# How much of the index the hook paths read. See read_index: the file is read on every stop and never pruned, so the read is bounded to its recent tail. 4 MB is roughly 20 000 reports, well past any window a session cares about.
INDEX_READ_MAX_BYTES = int(
    os.environ.get("WORKLIST_REPORT_INDEX_READ_MAX_BYTES", str(4 * 1024 * 1024))
)
# Bodies are pruned; index lines are kept forever. The index is the history and it is small (~200 B a line); the bodies are what actually costs disk.
RETENTION_DAYS = float(os.environ.get("WORKLIST_REPORT_RETENTION_DAYS", "30"))

# HEAD is detached often enough here (`private/renet` lives that way) that the empty branch needs a real directory name rather than an empty path segment.
NO_BRANCH = "_detached"

_SLUG_RE = re.compile(r"[^A-Za-z0-9._-]")
_FS_RE = re.compile(r"[^A-Za-z0-9._-]+")


# ---- locations --------------------------------------------------------------


def store_root(start):
    """`$HOME/.claude/agent-reports/<repo-slug>/`, or `WORKLIST_REPORTS_DIR`.

    The slug is the one `C.worklist_for` (wl_core.py:161) already derives from the repo root, so two worktrees of one repo stay separate WITHOUT inventing a second naming scheme that could disagree with the first.

    Not `/tmp`: reboot deletes it.

    Not the repo's `agent/<session>/` tree either, and the migration of 2026-08-14 STRENGTHENED that rather than weakening it. There used to be two objections to two different trees: a tracked `docs/agent/<branch>/` would put roughly 142 machine-written files per session into every PR diff, and a gitignored `.agent/<branch>/` would die with the worktree while a report is most
    wanted after the branch is gone. Those trees are now ONE tree, and it is tracked -- so the diff-noise objection applies to all of it, with nothing left to trade against. Reports stay outside the repo.
    """
    env = os.environ.get("WORKLIST_REPORTS_DIR")
    if env:
        return pathlib.Path(env)
    slug = _SLUG_RE.sub("_", str(C.project_root(start))).strip("_")
    return pathlib.Path.home() / ".claude" / "agent-reports" / slug


def index_path(store):
    return store / "index.jsonl"


def read_path(store):
    return store / "read.jsonl"


def short_id(agent_id):
    """The LAST 12 characters of the agent id, never the first.

    Both id shapes end in a random hex run (`a<17hex>` for a Task sub-agent, `a<name>-<16hex>` for a teammate), and only the tail is unique: two teammates named `design-statesplit` and `design-statefoo` share their first 12 characters exactly, so a leading truncation would collide on precisely the long-lived named agents this mechanism is for.
    """
    a = str(agent_id or "")
    return a[-12:] if len(a) > 12 else a


def _fs_safe(text, fallback):
    s = _FS_RE.sub("-", str(text or "")).strip("-")
    return s[:60] or fallback


# ---- the index --------------------------------------------------------------


def _append_line(path, obj):
    """ONE `os.write` of ONE line on an O_APPEND handle. No lock (see module docstring). O_BINARY where it exists, so Windows does not rewrite the `\\n` into `\\r\\n` and push a line that was measured at 1024 bytes over the cap."""
    line = json.dumps(obj, separators=(",", ":"), ensure_ascii=False)
    data = (line + "\n").encode("utf-8")
    if len(data) > INDEX_LINE_MAX:
        raise ValueError("index line %d bytes exceeds %d" % (len(data), INDEX_LINE_MAX))
    path.parent.mkdir(parents=True, exist_ok=True)
    flags = os.O_WRONLY | os.O_CREAT | os.O_APPEND | getattr(os, "O_BINARY", 0)
    fd = os.open(str(path), flags, 0o644)
    try:
        os.write(fd, data)
    finally:
        os.close(fd)


def _fit(obj):
    """Shrink VALUES until the line fits; never drop a KEY.

    A reader forced to tolerate absent keys cannot distinguish a deliberately capped line from a torn one, which would make the torn-tail rule below unenforceable. So `title` shrinks first (it is a convenience), then the transcript path (recoverable from `agent_transcript_path` conventions), and only a pathological id/agent pair could still overflow -- which raises, and the caller
    drops the whole capture rather than writing a malformed index.
    """
    for shrink in (TITLE_MAX, 80, 40, 20, 0):
        obj["title"] = obj["title"][:shrink]
        if (
            len(json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
            < INDEX_LINE_MAX
        ):
            return obj
    # `boxes` (PLAN-tick-tracking T6) shrinks next, last entry first: the body keeps every TICK line, so a capped list loses nothing a reader cannot re-derive, and `boxes_capped` says so (a reader then re-reads the body). The marker is set BEFORE the loop on purpose: the loop starts only for a line the title shrink left over the cap, and its first pass always removes one box, so the marker is true whenever the list changes; a loop made conditional must move the marker with it.
    if obj.get("boxes"):
        obj["boxes_capped"] = True
    while obj.get("boxes"):
        obj["boxes"] = obj["boxes"][:-1]
        if (
            len(json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
            < INDEX_LINE_MAX
        ):
            return obj
    for shrink in (200, 80, 0):
        obj["transcript"] = obj["transcript"][-shrink:] if shrink else ""
        if (
            len(json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
            < INDEX_LINE_MAX
        ):
            return obj
    # LAST RESORT: the remaining fields are not "pathological id/agent" only -- `branch` is attacker-shaped in the ordinary sense that a git branch name can be arbitrarily long, and `body` embeds it. So shrink those too rather than returning a line that is still over the cap. Returning an oversized object here is what let a single long-branch entry raise inside scan()'s loop and
    # abort the whole self-healing pass; the entry was never marked known, so every later scan aborted at the same place, permanently and silently. Found in review, not by a test.
    for field, keep in (("agent", 64), ("type", 64), ("body", 200), ("branch", 120)):
        val = obj.get(field)
        if isinstance(val, str) and len(val) > keep:
            obj[field] = val[:keep]
            if (
                len(json.dumps(obj, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
                < INDEX_LINE_MAX
            ):
                return obj
    return obj


def is_phantom(agent_type, transcript):
    """Is this SubagentStop something other than a finished sub-agent?

    THE LOOP THIS CLOSES, and it inverted the feature. `SubagentStop` also fires
    for the session's own main-loop turns, which the design never modelled. Each
    such turn was captured as a "report"; the inbox waiter (since removed) saw a new report and fired;
    the session spent a turn reading and re-arming; THAT turn was captured; the waiter fired again. Two consecutive firings served the lead its own session summary three minutes apart. It does not converge, and every cycle costs the exact turn the waiter exists to save.

    REJECTS ONLY WHEN BOTH SIGNALS FAIL, which is the safe direction and is the opposite of over-strict. A real agent whose transcript has not flushed yet still has a type; a hypothetical typeless agent kind still has a transcript. Only the phantom class fails both.

    Measured over the live store before choosing: 181 records partition exactly
    181 = 44 (no type, no transcript) + 137 (type, transcript). Not one mixed
    case. And across 1885 real `*.meta.json` sidecars, ZERO lack `agentType`, so
    type-emptiness does not exclude any real agent kind that exists today.
    """
    return not str(agent_type or "").strip() and not _resolves(transcript)


def _is_accepted_output(line):
    """Is this transcript line the harness's acceptance itself? A result that only quotes the sentence, such as a read of this file, is longer than it."""
    try:
        content = json.loads(line)["message"]["content"]
    except (ValueError, KeyError, TypeError):
        return False
    return isinstance(content, list) and any(
        isinstance(c, dict)
        and c.get("type") == "tool_result"
        and c.get("content") == WORKFLOW_ACCEPTED
        for c in content
    )


def is_workflow_return(transcript):
    """Did this agent hand its result to the workflow that started it?

    A workflow agent with a schema answers through its StructuredOutput tool and ends with no text, so its stop read as `[SILENT]` and blocked the lead once per agent (2026-12-24, seven of eight still running). The workflow holds the result and reports it in its own notification. One whose output was never accepted is still captured: the marker is the harness's acceptance, read from the transcript's tail."""
    path = str(transcript or "")
    if "/subagents/workflows/" not in path:
        return False
    try:
        with open(path, "rb") as fh:
            fh.seek(0, os.SEEK_END)
            fh.seek(max(0, fh.tell() - WORKFLOW_TAIL_BYTES))
            lines = fh.read().splitlines()
    except OSError:
        return False
    return any(_is_accepted_output(ln) for ln in lines[-4:])


def read_index(store, max_bytes=INDEX_READ_MAX_BYTES):
    """Parseable index lines, oldest first. An UNPARSEABLE line is skipped, never fatal -- same rule every event-log reader follows, and the reason a crash mid-append cannot wedge the inbox.

    BOUNDED BY DEFAULT, because since v18 this file is read on EVERY stop and it grows forever by design (a line is the durable record that an agent ran and whether it said anything, so nothing prunes it; only bodies are pruned). At roughly 200 bytes a line and ~140 agents a session, an unbounded read would be a few megabytes per stop within months. The index is append-ordered, so
    the tail is the recent end -- exactly what every hook path wants. `--list --all` passes None to see the whole history.
    """
    p = index_path(store)
    out = []
    try:
        lines = (
            _bounded_lines(p, max_bytes)
            if max_bytes
            else p.read_text(encoding="utf-8", errors="replace").splitlines()
        )
    except OSError:
        return out
    retired = set()
    for line in lines:
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if not isinstance(ev, dict) or not ev.get("id"):
            continue
        if ev.get("ev") == "retire":
            # APPENDED, never edited. Retirement keeps the log append-only, which is what makes the lock-free single-write design sound; rewriting lines to remove them would give that up for a tidier file.
            retired.add(str(ev["id"]))
        elif ev.get("ev") == "report":
            out.append(ev)
    return [e for e in out if str(e["id"]) not in retired]


def reader_id(explicit=None):
    """This reader's identity: an explicit prefix, else the session id.

    THE ENV LOOKUP MOVED to wl_core.resolve_session_id, which carries this
    function's hard-won note verbatim: the variable is CLAUDE_CODE_SESSION_ID
    and CLAUDE_SESSION_ID does not exist, checked against a live environment rather than assumed, because a wrong name resolves to the empty reader forever -- which reads as "has read nothing" and would surface every report on every stop while looking like it worked.

    It moved because this was the ONLY place in the CLI that ever asked the environment who it was, and the answer was never generalised past this one verb. Two definitions of "which session is this" is how the drift starts; there is now one, and every `<me>` argument is checked against it."""
    if explicit:
        return str(explicit)
    return C.resolve_session_id()


def read_marks(store, reader):
    """Report ids marked read BY THIS READER. Empty when the reader is unknown.

    A READ MARK IS PER-READER, KEYED ON SESSION ID (operator decision, overriding this design's own earlier recommendation of a branch-level mark). `by` is a SCOPING KEY here, not provenance.

    WHY, because the rejected option is the tempting one. Branch-level means ONE ledger shared by every session in the worktree, so if session A reads a report, session B never learns it existed. Two concurrent sessions per worktree is this repo's normal state, so that is not a corner case -- and it is a quieter restatement of the exact failure this whole file exists to fix: a
    report that was written and that nobody sees.

    THE ACCEPTED COST, stated so nobody later mistakes it for a bug and "fixes" it: `C.same_session` matches by PREFIX (wl_core.py:20-26), so a restarted session is a different reader and re-sees every report on the branch. That resurfacing IS the compaction-recovery case working. A fresh session inheriting the branch's reports is the entire point of the feature. Do NOT add
    machinery to suppress it; if the list is long the correct lever is PRESENTATION (surface_block already collapses to a bounded count), never suppression. Surfacing less than exists is the thing being fixed.

    An UNKNOWN reader returns no marks, so everything reads as unread. That is the safe direction under the same rule: too much is recoverable, too little is the defect.
    """
    if not reader:
        return set()
    p = read_path(store)
    marks = set()
    try:
        # Bounded like read_index, and with the SAME byte budget on a strictly smaller file -- so the marks always cover at least as much history as the index does. The other way round, an old-but-still-indexed report whose mark had scrolled out would resurrect as unread.
        lines = _bounded_lines(p, INDEX_READ_MAX_BYTES)
    except OSError:
        return marks
    for line in lines:
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if not isinstance(ev, dict) or ev.get("ev") != "read" or not ev.get("id"):
            continue
        if C.same_session(str(ev.get("by") or ""), reader):
            marks.add(str(ev["id"]))
    return marks


def unread(store, branch=None, reader=None, peer_live=None, record=True):
    """Reports this READER has not marked read, oldest first, on `branch`.

    Branch filtering is on the REPORT, not on the read mark: a report captured
    while the tree was on branch X is about work on X, and surfacing it to a
    session that has since moved to Y is noise, not memory.

    `record=False` is the read-only form a listing uses (review 89ef4cd0.3): the superseded interim captures are skipped the same way but no `read` mark is written.

    AN INTERIM WAIT IS HELD, NOT DROPPED (agent/plans/PLAN-stop-hook-retro-20260924.md R.7). A silent capture carrying `interim` was an agent ending its turn to wait on its own shell. While that agent is still waiting it is not a report yet; once a later capture from the same agent exists it is `superseded` and marked read. If the agent stops waiting with no later capture, the entry is unread again: it fails closed."""
    marks = read_marks(store, reader)
    entries = read_index(store)
    out = []
    for pos, row in enumerate(entries):
        if str(row["id"]) in marks:
            continue
        if branch is not None and str(row.get("branch", "")) != branch:
            continue
        if _foreign_and_stale(row, reader) or _foreign_and_live(row, reader, peer_live):
            continue
        # A relay holds nothing addressed to the lead (rejudge), so it is not a report to read.
        ev = rejudge(store, row)
        if ev.get("relay"):
            continue
        if _held_by_parent(ev):
            continue
        if ev.get("interim"):
            base = str(ev["id"]).split("-", 1)[0]
            if any(str(e.get("id") or "").split("-", 1)[0] == base for e in entries[pos + 1 :]):
                if reader and record:
                    _append_line(
                        read_path(store),
                        {
                            "ev": "read",
                            "id": ev["id"],
                            "by": str(reader)[:32],
                            "at": C.stamp_now(),
                            "branch": ev.get("branch", ""),
                            "via": "superseded",
                        },
                    )
                continue
            if _still_waiting(ev):
                continue
        out.append(ev)
    return out


def _foreign_and_stale(entry, reader):
    """True for a report another session spawned, captured longer ago than a session lives.

    A SHARED BRANCH IS NOT A SHARED INBOX (2026-10-03). The branch filter keeps a restarted session's view of its predecessor's reports, which is the point of per-reader marks. On `main`, though, the branch is everyone's: after a merge left this checkout on `main`, 82 reports captured 2026-08-26..09-06 by seven other sessions blocked a stop as this session's unread duty. A report this session spawned, or one with no session recorded, always counts; a foreign one counts while it is younger than WORKLIST_DEAD_HOURS, the horizon this repo already uses for "that session could still be running or was just restarted".
    """
    owner = str(entry.get("session") or "")[:8]
    me = str(reader or "")[:8]
    if not owner or not me or owner == me:
        return False
    age = C.stamp_age_min(entry.get("at"))
    if age is None:
        return False
    return age >= S.dead_hours() * 60


def _foreign_and_live(entry, reader, peer_live):
    """True for a report another session spawned while that session is still running: it is that session's to read, and its own stop shows it there. A dead or unknown owner stays visible, so a restarted session still sees its predecessor's reports (the 24 h `_foreign_and_stale` window keeps that). `peer_live(prefix) -> bool` is the Stop hook's session-liveness reading; None keeps today's behaviour. Seen 2026-11-20: seven fork and research reports of live session 6c87d631 blocked d778be9d's stops on the shared branch. A reading that fails with OSError or ValueError keeps the report visible; any other error propagates, because a broken liveness reader is a hook defect to surface, not to hide."""
    if peer_live is None:
        return False
    owner = str(entry.get("session") or "")[:8]
    me = str(reader or "")[:8]
    if not owner or not me or owner == me:
        return False
    try:
        return bool(peer_live(owner))
    except (OSError, ValueError):
        return False


def _lineage(entry):
    """(agent id, metas of its directory) for an entry whose transcript is `<dir>/agent-<id>.jsonl`, else ("", {}).

    The meta files sit beside the transcript, so the report's own `transcript` field is the whole path to them: no roster scan and no session id. A transcript that is not an agent's, or a directory that cannot be read, answers an empty lineage, which holds nothing (the entry stays visible)."""
    import wl_roster

    path = pathlib.Path(str(entry.get("transcript") or ""))
    name = path.name
    if not (name.startswith("agent-") and name.endswith(".jsonl")):
        return "", {}
    return name[len("agent-") : -len(".jsonl")], wl_roster.metas_view(path.parent)


def _unfinished_children(entry):
    """The ids of the agents whose meta names this entry's agent as parent and is not marked finished."""
    aid, metas = _lineage(entry)
    if not aid:
        return []
    return [k for k, m in metas.items() if m.get("parent") == aid and not m.get("finished")]


def _held_by_parent(entry):
    """True for the report of a depth-2 agent that its parent has not taken yet (agent/plans/PLAN-stop-hook-retro-20261202.md R20261202.7).

    A sub-agent's own sub-agents report to it, and it relays what matters to the lead, so the child's report is the parent's inbox item. It is held while the parent is not `finished`, and while the parent's transcript holds a completed notification for the child (the parent has it in hand). A parent that finished without such a notification will never relay it, so the report is the lead's: visible. An entry with no meta, a depth-1 agent, or a parent with no meta of its own is never held."""
    aid, metas = _lineage(entry)
    meta = metas.get(aid) if aid else None
    if not meta or not isinstance(meta.get("depth"), int) or meta["depth"] < 2:
        return False
    parent = metas.get(meta.get("parent") or "")
    if not parent:
        return False
    if not parent.get("finished"):
        return True
    delivered, _cur = delivered_ids(parent.get("jsonl"), require_result=False)
    return short_id(aid) in delivered


def _still_waiting(entry, now=None):
    """True while the agent behind an interim capture is still alive on work of its own, read from its transcript alone.

    TWO SHAPES COUNT AS ALIVE, and the second is the one R.7 missed (agent/plans/PLAN-stop-hook-retro-20261110.md, recount residue #819c9be9). (1) A background child is still armed: a shell (`wl_roster.transcript_armed`) or a Monitor (`armed_monitors`), whether or not the agent's last record ended a turn. (2) The agent was resumed and is mid-turn: its last record is not idle and the transcript is fresh. On 2026-11-10 at 16:37Z a Monitor event resumed agent a5d362329446575d0 at 16:36:45Z and it sat in a Bash call until 16:38:49Z; R.7 asked only "idle with a shell armed", read the in-flight tool_use as finished, and the [SILENT] capture blocked the stop two minutes before the agent's real report.

    An agent that truly finished (idle last record, nothing armed) is not waiting, so its silent capture is returned: it fails closed."""
    import wl_liveness as L
    import wl_roster

    path = str(entry.get("transcript") or "")
    if not path:
        return False
    # An agent whose own sub-agents are unfinished is waiting on them (R20261202.7).
    if _unfinished_children(entry):
        return True
    jsonl = pathlib.Path(path)
    now = time.time() if now is None else now
    if wl_roster.transcript_armed(jsonl, now) or armed_monitors(jsonl, now):
        return True
    rec = wl_roster.last_record(jsonl)
    if rec is None or L._record_is_idle(rec):
        return False
    try:
        age = now - jsonl.stat().st_mtime
    except OSError:
        return False
    # AN `api-request` TAIL READS AS MID-TURN HERE, ON PURPOSE (review finding 418a8095.3). This runs only for an interim entry, whose capture saw a child armed; the only way that child ends is a notification that RESUMES the agent, which writes after the capture. A resumed turn that finishes fires its own SubagentStop, and that second capture supersedes this entry (`unread`), so an api-request tail with no later capture is a turn still in flight, and one the harness never flushed ages out at TEAMMATE_FRESH_MIN. The SubagentStop site is different: its event proves the turn ended, so it does not ask the tail.
    # A tool call writes nothing while it runs (a gate run takes 25 minutes), so an in-flight tool gets the wait horizon; any other mid-turn shape must have written recently.
    horizon = wl_roster.WAIT_HORIZON_MIN if wl_roster.inflight_tool(rec) else L.TEAMMATE_FRESH_MIN
    return age <= horizon * 60


# A Monitor launch records a `toolUseResult` object with a `taskId` (and its own `timeoutMs` / `persistent`), not the shells' `backgroundTaskId`, so `wl_roster.armed_shells` never saw one. The record is parsed as JSON, so the key order inside `toolUseResult` is not part of the match. Measured on the 2026-11-10 transcript of agent a5d362329446575d0: six launches.
_TASK_ID = re.compile(r"[A-Za-z0-9_-]+\Z")
# A Monitor sends one notification per event; only a terminal status ends it ("stream ended" arrives as `<status>completed</status>`).
_MONITOR_END = re.compile(
    rb"<task-id>([A-Za-z0-9_-]+)</task-id>(?:(?!</task-notification>).){0,2000}?"
    rb"<status>(?:completed|failed|killed|stopped|timeout|expired)</status>",
    re.DOTALL,
)
# A Monitor stops itself at its own `timeoutMs`, and the notification that says so is a record in the transcript. A transcript quiet for longer than that timeout plus this grace therefore belongs to an agent that is gone; a Monitor launched without a timeout (or a persistent one) falls back to `wl_roster.WAIT_HORIZON_MIN`. Review finding 418a8095.1: a flat 120-minute horizon released an agent waiting on a quiet 3-hour build Monitor.
MONITOR_GRACE_SEC = 300


def _monitor_launch(line):
    """(task id, silence horizon in seconds) for a transcript line that launched a Monitor, else None."""
    import wl_roster

    try:
        rec = json.loads(line)
    except ValueError:
        return None
    res = rec.get("toolUseResult") if isinstance(rec, dict) else None
    if not isinstance(res, dict):
        return None
    tid = res.get("taskId")
    if not isinstance(tid, str) or not _TASK_ID.match(tid):
        return None
    # A Monitor's launch record carries its own `persistent` flag; another tool's result with a `taskId` (a workflow run: `status`, `runId`, `summary`) does not, and arms nothing (8a7f7ac1.2).
    if not isinstance(res.get("persistent"), bool):
        return None
    timeout = res.get("timeoutMs")
    horizon: float = wl_roster.WAIT_HORIZON_MIN * 60
    if (
        not res.get("persistent")
        and isinstance(timeout, int | float)
        and not isinstance(timeout, bool)
        and timeout > 0
    ):
        horizon = timeout / 1000.0 + MONITOR_GRACE_SEC
    return tid, horizon


def armed_monitors(jsonl, now):
    """Monitor task ids this transcript started that no terminal notification IN IT has ended, newest last.

    The transcript is read once and scanned in one pass: launch lines are parsed as JSON, and every terminal notification id is collected by one regex sweep. A Monitor counts as armed while the transcript's silence is inside ITS OWN horizon (`_monitor_launch`), not a flat one."""
    try:
        silence = now - jsonl.stat().st_mtime
        data = jsonl.read_bytes()
    except (OSError, AttributeError):
        return []
    # The offset of each id's last terminal notification: only one written AFTER a launch ends that launch, so a notice that precedes a launch carrying the same id ends nothing (8a7f7ac1.3).
    ended_at: dict[bytes, int] = {}
    for m in _MONITOR_END.finditer(data):
        ended_at[m.group(1)] = m.end()
    out = []
    pos = 0
    for line in data.split(b"\n"):
        start = pos
        pos += len(line) + 1
        if b'"taskId"' not in line:
            continue
        launch = _monitor_launch(line)
        if launch is None or ended_at.get(launch[0].encode(), -1) > start or silence > launch[1]:
            continue
        if launch[0] not in out:
            out.append(launch[0])
    return out


# ---- lead-bound substance (agent/plans/PLAN-tick-tracking.md, Design 5) ------

# A lead-bound send is stored under `## SendMessage N -> <to>`; a send to anyone else under `## Outgoing N -> <to>`. Both are kept whole, because a writer under a coordinator delivers its report by SendMessage to the coordinator's id, and dropping that send lost the report (review finding 0009f584.1). Only the first kind counts toward `sends`, the title and substance.
_SEND_HEAD = re.compile(
    r"^## (SendMessage|Outgoing) \d+ -> (\S+)[^\n]*\n(?:_[^\n]*_\n)?", re.MULTILINE
)
_FINAL_HEAD = "## Final message\n\n"
LEAD_SECTION = "SendMessage"
OUTGOING_SECTION = "Outgoing"


def is_lead(to):
    """Is this SendMessage recipient the lead?"""
    return str(to or "").strip().lower() in LEAD_RECIPIENTS


# ---- direction of a send, from the spawn lineage (review findings 4e34cbde.2, 862dd224.1) ----

# Shape cannot tell an order from a report: a coordinator's one long brief to its one writer and a writer's long report to its coordinator are the same shape, and so are a short order and a short report. The harness records who spawned whom (`parentAgentId` in each agent's meta sidecar, beside its transcript), and a SendMessage `to` is the recipient's full agent id. Measured
# 2026-11-06 over the live store: of 93 non-lead sends, 68 went to an agent the sender spawned, 19 to the sender's own parent, and 6 to a sibling or a name the lineage does not settle.
KIN_PARENT = "parent"
KIN_CHILD = "child"
# The `dir` field of an index row: written on every capture since this field, so an absent key marks a row captured before it.
DIR_UP = "up"  # some non-lead send went to the sender's parent: a report
DIR_DOWN = "down"  # every non-lead send went to an agent the sender spawned: orders
DIR_UNKNOWN = "?"  # non-lead sends the lineage does not settle: the shape rule decides
DIR_NONE = "-"  # no non-lead send at all
_AGENT_ID = re.compile(r"^[A-Za-z0-9_-]{1,64}\Z")


def _subagents_root(transcript):
    """The `<session>/subagents` directory a sub-agent transcript sits in (directly, or under `workflows/<run>/`), or None."""
    if not transcript:
        return None
    try:
        for anc in pathlib.Path(transcript).parents:
            if anc.name == "subagents":
                return anc
    except (OSError, ValueError):
        return None
    return None


def _read_meta(path):
    try:
        info = json.loads(path.read_text(encoding="utf-8", errors="replace"))
    except (OSError, ValueError):
        return None
    return info if isinstance(info, dict) else None


def _meta(root, aid):
    """`aid`'s meta sidecar as a dict, or None when none can be read. The id is checked before it touches a path, because a `to` is whatever the sender typed."""
    if root is None or not _AGENT_ID.match(str(aid or "")):
        return None
    try:
        paths = [
            root / ("agent-%s.meta.json" % aid),
            *sorted(root.glob("workflows/*/agent-%s.meta.json" % aid)),
        ]
    except (OSError, ValueError):
        return None
    for path in paths:
        info = _read_meta(path)
        if info is not None:
            return info
    return None


def _named(root, name):
    """{agent id: meta} for every sidecar whose `name` is `name`: a teammate is addressed by its name, not its id. Read only when the id lookup missed."""
    out: dict[str, Any] = {}
    try:
        paths = list(root.glob("agent-*.meta.json")) + list(
            root.glob("workflows/*/agent-*.meta.json")
        )
    except (OSError, ValueError):
        return out
    for path in paths:
        info = _read_meta(path)
        if info is not None and str(info.get("name") or "") == name:
            out[path.name[len("agent-") : -len(".meta.json")]] = info
    return out


def kin_of(agent_id, transcript, tos):
    """{recipient: KIN_PARENT | KIN_CHILD} for the non-lead recipients `tos` of agent `agent_id`, read from the meta sidecars beside `transcript`.

    A recipient is the sender's PARENT when the sender's `parentAgentId` is it (or the parent's meta `name` is it), its CHILD when the recipient's `parentAgentId` is the sender (the recipient found by id, or by a meta `name` naming exactly agents the sender spawned). Any other recipient (a sibling, an agent with no meta, a name the sidecars do not hold) is left out, which is "unknown", never a guess."""
    root = _subagents_root(transcript)
    if root is None:
        return {}
    mine = str((_meta(root, agent_id) or {}).get("parentAgentId") or "")
    parent_name = str((_meta(root, mine) or {}).get("name") or "") if mine else ""
    out = {}
    # `_named` walks every sidecar, so each name is read once per call, however many recipients repeat it (review 1468d197.2).
    named_cache: dict[str, dict[str, Any]] = {}
    for to in tos:
        if not to or is_lead(to):
            continue
        if mine and to in (mine, parent_name):
            out[to] = KIN_PARENT
            continue
        info = _meta(root, to)
        if info is not None:
            if str(info.get("parentAgentId") or "") == agent_id:
                out[to] = KIN_CHILD
            continue
        if to not in named_cache:
            named_cache[to] = _named(root, to)
        named = named_cache[to]
        if named and all(str(m.get("parentAgentId") or "") == agent_id for m in named.values()):
            out[to] = KIN_CHILD
    return out


def direction(outgoing, kin):
    """DIR_UP, DIR_DOWN, DIR_UNKNOWN or DIR_NONE for the (to, message) pairs `outgoing`.

    ASYMMETRIC ON PURPOSE. DIR_DOWN hides the row, so it needs EVERY send to go to a child; DIR_UP shows it, so ONE send to the parent is enough. Surfacing an order is a nuisance, hiding a report is the defect this module exists to close, so a coordinator that both reports up and orders down reads as a report."""
    if not outgoing:
        return DIR_NONE
    kin = kin or {}
    if any(kin.get(to) == KIN_PARENT for to, _msg in outgoing):
        return DIR_UP
    if all(kin.get(to) == KIN_CHILD for to, _msg in outgoing):
        return DIR_DOWN
    return DIR_UNKNOWN


def judge(lead, outgoing, final, kin=None):
    """(relay, title) for one capture: `lead` the lead-bound messages, `outgoing` the (to, message) pairs sent to anyone else, `final` the final text, `kin` the {recipient: KIN_PARENT | KIN_CHILD} map `kin_of` read from the spawn lineage (None or {} when unknown).

    DIRECTION FIRST, when the lineage settles it (`direction`):
      up           a send to the agent that spawned this one is a report to its parent: not a relay, titled from the last such send, however short (review finding 862dd224.1).
      down         every non-lead send went to an agent this one spawned: orders, so a relay unless the final text clears RELAY_FLOOR, however long one order runs (review finding 4e34cbde.2: a coordinator's single long brief to its one writer surfaced as a report titled "Coordinator ruling: ...").

    THE SHAPE RULE when the lineage is unknown (a row whose metas are gone, a send to a sibling or to a name, no transcript), three shapes told apart by who the agent talked to:
      lead-bound   any send to the lead is the report: not a relay, titled from the last one.
      one peer     every send went to ONE recipient: a writer reporting to its coordinator. That is miss 1 of agent/plans/PLAN-tick-tracking.md (a coordinator's writers' reports never reaching the lead), so the longest outgoing message is the substance: a report when it reaches SILENT_FLOOR, titled from it.
      fan-out      sends to TWO OR MORE recipients: a coordinator handing out orders. A relay unless the final text clears RELAY_FLOOR; every measured coordinator turn (11 recipients each) is a relay.
    """
    final = str(final or "")
    if lead:
        return False, _first_line(lead[-1]) or _first_line(final)
    short_final = len(final.strip()) < RELAY_FLOOR
    way = direction(outgoing, kin)
    if way == DIR_UP:
        up = [msg for to, msg in outgoing if (kin or {}).get(to) == KIN_PARENT]
        return False, _first_line(up[-1]) or _first_line(final)
    if way == DIR_DOWN:
        return short_final, _first_line(final) or _first_line(outgoing[-1][1])
    tos = {to for to, _msg in outgoing}
    if len(tos) == 1:
        longest = max((msg for _to, msg in outgoing), key=lambda m: len(m.strip()))
        if len(longest.strip()) >= SILENT_FLOOR:
            return False, _first_line(longest)
        return short_final, _first_line(final) or _first_line(longest)
    return len(tos) >= 2 and short_final, _first_line(final)


def split_parts(parts):
    """(lead messages, outgoing (to, message) pairs) from `body_parts` triples. An `## Outgoing` section is never lead-bound; a `## SendMessage` section is lead-bound only when its `to` is the lead, which is what re-reads a legacy body that filed every send under that heading."""
    lead, outgoing = [], []
    for kind, to, msg in parts:
        if kind == LEAD_SECTION and is_lead(to):
            lead.append(msg)
        else:
            outgoing.append((to, msg))
    return lead, outgoing


def body_parts(body):
    """([(kind, to, message)], final) read back from a body `assemble_body` wrote: one triple per `## SendMessage N -> <to>` or `## Outgoing N -> <to>` section (`kind` is the section word), then the `## Final message` text ("" when absent)."""
    text = body or ""
    cut = text.rfind(_FINAL_HEAD)
    final = ""
    if cut >= 0 and (cut == 0 or text[cut - 1] == "\n"):
        final, text = _refang(text[cut + len(_FINAL_HEAD) :]), text[:cut]
    heads = list(_SEND_HEAD.finditer(text))
    sends = []
    for i, m in enumerate(heads):
        end = heads[i + 1].start() if i + 1 < len(heads) else len(text)
        sends.append((m.group(1), m.group(2), _refang(text[m.end() : end]).strip()))
    return sends, final


def judge_body(body):
    """(lead messages, outgoing pairs, final) of a body. A raw body with no sections at all is all final text."""
    text = body or ""
    if _FINAL_HEAD in text or _SEND_HEAD.search(text):
        parts, final = body_parts(text)
        lead, outgoing = split_parts(parts)
        return lead, outgoing, final
    return [], [], text


def _first_line(text):
    for line in str(text or "").splitlines():
        if line.strip():
            return line.strip()[:TITLE_MAX]
    return ""


def rejudge(store, entry):
    """The entry as the lead-only capture would have written it.

    A row captured since the lead-only rule carries `out` and was judged at capture; it is returned as it is. A LEGACY row (no `out`) with sends kept every SendMessage, whatever its `to`, and was titled from the last of them: one coordinator (a465aa7e2ca09a227) became fifteen unread rows titled from its orders to writers ("Coordinator ruling: ..."). Such a row is re-read from the `## SendMessage N -> <to>` (and `## Outgoing N -> <to>`) headers of its body: a send to anyone but the lead adds no substance, the title comes from the last lead-bound send or else the final message, and `relay` marks a row that holds nothing for the lead (`unread` skips it).

    Returns a COPY, never edits the index (it is append-only). A body that cannot be read leaves the row as it was: surfacing too much is recoverable, hiding a report is the defect this module exists to close."""
    if "out" in entry or not int(entry.get("sends") or 0):
        return entry
    try:
        raw = (store / str(entry.get("body") or "")).read_text(encoding="utf-8", errors="replace")
    except (OSError, ValueError):
        return entry
    body = raw.split("---\n\n", 1)[1] if raw.startswith("---\n") and "---\n\n" in raw else raw
    lead, outgoing, final = judge_body(body)
    if not outgoing:
        return entry
    out = dict(entry)
    out["sends"] = len(lead)
    out["out"] = len(lead) + len(outgoing)
    out["relay"], out["title"] = judge(lead, outgoing, final)
    return out


# ---- delivery the lead already received (agent/plans/PLAN-stop-hook-continuity.md P1.5) --------

_NOTE_TASK = re.compile(rb"<task-id>([A-Za-z0-9_-]+)</task-id>")
_NOTE_RESULT = re.compile(rb"<result>((?:\s|\\n)*)(</result>)?")
# Clock skew allowed between a report's capture stamp and the notification that delivered the same stop: the SubagentStop capture and the harness notification are written within a second or two of each other, in either order.
DELIVERY_SLACK_S = 120


def _iso_epoch(stamp):
    """Epoch seconds from an ISO8601 stamp with or without fractional seconds, or None."""
    try:
        return datetime.datetime.fromisoformat(str(stamp or "")).timestamp()
    except ValueError:
        return None


def _record_epoch(raw):
    try:
        rec = json.loads(raw)
    except ValueError:
        return None
    return _iso_epoch(rec.get("timestamp")) if isinstance(rec, dict) else None


def delivered_ids(transcript_path, cursor=None, require_result=True):
    """(({short id: newest delivery epoch}, cursor)): the sub-agents whose COMPLETED task notification, with a non-empty `<result>`, reached the lead's own transcript.

    `require_result=False` drops the `<result>` filter and answers "whose completion reached the lead at all", which is what the writer-cap estimate needs (wl_roster.live_estimate, agent/plans/PLAN-stop-hook-retro-20260924.md R.6): a silent finish still frees its slot.

    The lead's transcript already holds `<task-notification>` records carrying `<task-id><agent id></task-id>`, `<status>completed</status>` and the agent's final text in `<result>` (measured 2026-09-24: 3,457 of them in one lead transcript), while the report store kept demanding `--read` for the same text. An EMPTY `<result>` is not a delivery: that is the [SILENT] case, which stays a real signal.

    Incremental: `cursor` is {"ino", "off", "ids"} from the previous call; only complete lines past `off` are read, and a replaced file restarts at 0."""
    cur = dict(cursor or {})
    ids = dict(cur.get("ids") or {})
    try:
        path = pathlib.Path(transcript_path or "")
        st = path.stat()
    except (OSError, TypeError, ValueError):
        return ids, cur
    off = int(cur.get("off") or 0)
    if cur.get("ino") != st.st_ino or off > st.st_size:
        off, ids = 0, {}
    try:
        with path.open("rb") as fh:
            fh.seek(off)
            blob = fh.read()
    except OSError as exc:
        wl_common.name_failure("wl_report.delivered_ids", exc, path)
        return ids, cur
    cut = blob.rfind(b"\n")
    if cut >= 0:
        for raw in blob[: cut + 1].splitlines():
            if b"<status>completed</status>" not in raw or (
                require_result and b"<result>" not in raw
            ):
                continue
            marks = list(_NOTE_TASK.finditer(raw))
            for i, m in enumerate(marks):
                seg = raw[m.end() : marks[i + 1].start() if i + 1 < len(marks) else len(raw)]
                if b"<status>completed</status>" not in seg:
                    continue
                res = _NOTE_RESULT.search(seg)
                if require_result and (res is None or res.group(2) is not None):
                    continue  # no result, or an empty one: the [SILENT] shape
                at = _record_epoch(raw)
                if at is None:
                    continue
                sid = short_id(m.group(1).decode())
                ids[sid] = max(at, ids.get(sid, 0.0))
        off += cut + 1
    return ids, {"ino": st.st_ino, "off": off, "ids": ids}


def mark_delivered(store, reader, entries, delivered):
    """Append a `read` event (`via: task-notification`) for every non-silent entry whose agent's completed notification reached the lead at or after its capture; returns the entries still unread."""
    left = []
    for e in entries:
        base = str(e.get("id") or "").split("-", 1)[0]
        cap = _iso_epoch(e.get("at"))
        got = delivered.get(base)
        if e.get("silent") or got is None or cap is None or got < cap - DELIVERY_SLACK_S:
            left.append(e)
            continue
        _append_line(
            read_path(store),
            {
                "ev": "read",
                "id": e["id"],
                "by": str(reader or "")[:32],
                "at": C.stamp_now(),
                "branch": e.get("branch", ""),
                "via": "task-notification",
            },
        )
    return left


def resolve(store, ident):
    """An index entry by exact id, else by unique prefix. An AMBIGUOUS prefix returns nothing rather than an arbitrary winner: showing the wrong report is worse than saying the id was not specific enough."""
    entries = read_index(store)
    exact = [e for e in entries if str(e["id"]) == ident]
    if exact:
        return exact[-1]
    pref = [e for e in entries if str(e["id"]).startswith(ident)]
    return pref[-1] if len(pref) == 1 else None


# ---- capture ----------------------------------------------------------------

# The four states of `docs`/CLAUDE.md's worklist convention, as they appear in a
# report's own `## Remaining` section. `[x]` is done and `[~]` is a tombstone;
# everything else is an item the agent is handing back UNFINISHED.
OPEN_BOX_STATES = frozenset(" ?>")
# Bounded so a pathological body cannot make the index line grow: the marker is "did it hand work back, and roughly how much", not an exact census.
OPEN_BOX_CAP = 99


def open_boxes(body):
    """How many UNFINISHED worklist boxes the sub-agent's own report declares.

    WHY THIS IS THE SIGNAL, and why nothing better exists at SubagentStop. Every rule the Stop hook enforces on the main loop -- drain the queue, end with `## Remaining`, do not stop with work in hand -- is structurally unenforceable for a sub-agent, because `SubagentStop` is a CAPTURE hook that can never refuse a turn (dispatch wraps this whole path in `contextlib.suppress` and
    returns 0, deliberately; see `handle_subagent_stop`). Making it blocking would be the wrong fix: a wedged sub-agent costs more than a lost report. So the middle path is to RECORD the condition where it is visible and let the PARENT's blocking Stop surface it.

    THE STORE CANNOT ANSWER THIS. Worklist items are owned per session (`agent/worklist/<owner>.jsonl`), and a sub-agent has no owner file -- it reports to its principal instead of tracking its own items. So the only honest source is what the agent itself wrote, and the repo already has one machine-readable convention for that: the same box syntax `wl_core.ITEM` parses. This counts
    it and claims nothing more than "the report declares N unfinished boxes", which is exactly what a reader needs to know before assuming the delegated work landed.

    Counted over the WHOLE body rather than under a `## Remaining` heading: agents write that heading a dozen ways ("Remaining", "## Remaining work", "Still open"), and a heading matcher that misses is a marker that silently reads zero -- the vacuous-check class. Over-counting a quoted box is visible and harmless; under-counting is the failure this exists to prevent.
    """
    n = 0
    for line in (body or "").splitlines():
        m = C.ITEM_ANY.match(line)
        if m and m.group("state") in OPEN_BOX_STATES:
            n += 1
            if n >= OPEN_BOX_CAP:
                break
    return n


BOXES_MAX = 6
BOX_COMMITS_MAX = 4


def boxes_capped(body):
    """Does `boxes_of(body)` drop anything: more than BOXES_MAX boxes, or a box with more than BOX_COMMITS_MAX commits? A capped row carries `boxes_capped`, and its readers (the box audit's report rows, the roster's report boxes) re-read the body rather than trust a list that silently lost a box (review 9079c2c0.1)."""
    import wl_planbox

    rows = wl_planbox.parse_tick(body)
    return len(rows) > BOXES_MAX or any(len(r.commits) > BOX_COMMITS_MAX for r in rows)


def boxes_of(body):
    """The `boxes` index field (PLAN-tick-tracking Design 5, box T6): one dict per box the body's TICK lines name, through `wl_planbox.parse_tick` (the legacy prose reader included), bounded here and again by `_fit`; `boxes_capped` says when the bound dropped anything."""
    import wl_planbox

    return [
        {
            "plan": row.plan,
            "sig": row.sig,
            "state": row.state,
            "commits": list(row.commits[:BOX_COMMITS_MAX]),
            "landed": row.landed if row.landed == "all" else list(row.landed),
            "owed": [list(x) for x in row.owed],
            **({"legacy": True} if row.legacy else {}),
        }
        for row in wl_planbox.parse_tick(body)[:BOXES_MAX]
    ]


def _body_key(body):
    """A short content key for one report body.

    Not the whole body and not its length: length collides trivially across an agent's own sign-offs ("Done." twice is two different stops), and the whole body cannot live on a 1024-byte index line. 16 hex characters of sha256 is 64 bits, which is not a security claim -- it only has to separate one agent's successive reports from a re-scan of the same one.
    """
    return hashlib.sha256((body or "").encode("utf-8")).hexdigest()[:16]


def capture(
    store,
    branch,
    *,
    agent_id,
    agent_type,
    agent_name,
    session,
    body,
    transcript,
    source="hook",
    at=None,
    title=None,
    sends=0,
    out=0,
    tx="ok",
    interim="",
):
    """Write the body whole, then append one index line. Returns the entry, or None when this exact report is already indexed, so the hook and `--scan` can both run over the same agent without producing a duplicate.

    DEDUP IS ON (agent, BODY), NOT ON AGENT ALONE, and the difference is a whole
    class of lost report. An agent stops MANY times here: `SendMessage` resumes
    it, and every resume ends in another `SubagentStop`. Keying on the id alone meant only an agent's FIRST stop was ever recorded and every later one hit `return None`. Measured live 2026-09-07 on `a41545ec804647d3b`: the store holds its 75-byte SILENT sign-off from 20:06Z, and DISCARDED both substantive reports that followed -- the full batch-9 delivery and the stand-down -- from
    a transcript that had meanwhile grown to 2.1 MB. That is this module's own stated purpose running backwards: it exists so that "reported substantively" and "went idle saying nothing" stop being indistinguishable, and it was keeping the silence and dropping the substance.

    A LATER STOP THEREFORE GETS ITS OWN ID, `<rid>-2`, `<rid>-3`. It cannot share the base id: `unread()` suppresses by id, so a second capture under a read id would be born already-read and never surface -- the same bug wearing a different hat. `resolve()` still answers the bare `rid` exactly, because it checks exact matches before prefixes.
    """
    rid = short_id(agent_id)
    if not rid:
        return None
    if is_phantom(agent_type, transcript):
        return None  # a main-loop turn, not a sub-agent report; see is_phantom
    if is_workflow_return(transcript):
        return None  # its result is the workflow's to report; see is_workflow_return
    body_key = _body_key(body)
    captured = 0
    for ev in read_index(store):
        ident = str(ev["id"])
        if ident == rid or ident.startswith(rid + "-"):
            captured += 1
            prior = str(ev.get("bkey", ""))
            if not prior:
                # A LEGACY ENTRY, written before bodies were keyed. It cannot be compared, so it keeps the OLD id-only dedup. Without this the first `--scan` after this change would re-capture every one of the 349 reports already indexed, as `-2` duplicates.
                return None
            # THE SAME REPORT ARRIVING TWICE is what dedup is for: the hook captures at the stop, `--scan` self-heals over the same agent later, and both produce byte-identical bodies.
            if prior == body_key:
                return None
    if captured:
        rid = "%s-%d" % (rid, captured + 1)
    for ev in read_index(store):
        if str(ev["id"]) == rid:
            return None
    body = body or ""
    stamp = at or C.stamp_now()
    name = agent_name or agent_type or "agent"
    fname = "%s-%s-%s.md" % (
        _FS_RE.sub("", stamp) or "unknown",
        _fs_safe(name, "agent"),
        rid,
    )
    rel = "%s/%s" % (branch, fname)
    target = store / branch / fname
    # DERIVED HERE, NOT PASSED IN, so every capture path records it: the `SubagentStop` hook and `--scan`'s self-healing pass both land in this one
    # function, and a kwarg would have left the scanned half of the store blind.
    opens = open_boxes(body)
    # `sends` counts the lead-bound sends the body holds, `out` every send the agent made. An agent that sent anything ran and spoke, so it is never `silent`; one that sent only to other agents is a `relay` when `judge` says so: by the spawn lineage when it settles the direction (a send to the sender's parent is a report, sends only to its own children are orders with a final under RELAY_FLOOR), else by shape: sends to two or more recipients with a final under RELAY_FLOOR, or sends to one recipient whose longest stays under SILENT_FLOOR with such a final (a one-recipient send reaching SILENT_FLOOR is a report, whatever the final).
    out = max(int(out or 0), int(sends or 0))
    silent = out == 0 and len(body.strip()) < SILENT_FLOOR
    # THE DIRECTION OF THOSE SENDS, read here from the spawn lineage beside the transcript (`kin_of`), so the hook and `--scan` both record it. When it settles the question it outranks the shape rule, and the title follows it too: an order is not titled as a report, and a short report to the parent is titled from that report rather than from the sign-off.
    lead_msgs, outgoing, final_msg = judge_body(body)
    kin = kin_of(agent_id, transcript, {to for to, _msg in outgoing}) if outgoing else {}
    way = direction(outgoing, kin)
    relay = False
    if out > sends:
        relay, judged_title = judge(lead_msgs, outgoing, final_msg, kin)
        if way in (DIR_UP, DIR_DOWN) and judged_title:
            title = judged_title
    front = (
        "---\n"
        "agent_id: %s\nagent_type: %s\nagent_name: %s\nsession: %s\nbranch: %s\n"
        "at: %s\nsource: %s\nsends: %d\nout: %d\nopen_boxes: %d\ntranscript: %s%s\nbytes: %d\n"
        "---\n\n"
        % (
            agent_id,
            agent_type or "",
            name,
            session or "",
            branch,
            stamp,
            source,
            sends,
            out,
            opens,
            transcript or "(none)",
            "" if tx == "ok" else "   <- DID NOT EXIST AT CAPTURE TIME",
            len(body.encode("utf-8")),
        )
    )
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(front + body, encoding="utf-8")

    if title is None:
        title = ""
        for line in body.splitlines():
            if line.strip():
                title = line.strip()[:TITLE_MAX]
                break
    entry = _fit(
        {
            "ev": "report",
            "id": rid,
            "at": stamp,
            "branch": branch,
            "agent": str(name)[:48],
            "type": str(agent_type or "")[:48],
            "session": str(session or "")[:8],
            "body": rel,
            "bytes": len(body.encode("utf-8")),
            # THE WHOLE POINT OF (A) IS THIS FIELD. "Reported substantively" and "went idle saying nothing" stop being indistinguishable the moment one of them is recorded, at the moment it happens, from the harness's own account of what the agent said. A SendMessage payload is a report even when it is short, so any send at all rules out `silent`. Without this an agent that
            # delivered 8 KB by SendMessage and signed off with "Done." would be indexed as having said nothing -- inverting the exact distinction this field exists to draw.
            "silent": silent,
            "sends": sends,
            # Every send the agent made, lead-bound or not. Its presence is also what marks a row as judged by the lead-only rule, so `rejudge` leaves it alone.
            "out": out,
            "relay": relay,
            # Which way the non-lead sends went (`direction`): "up" to the sender's parent, "down" only to agents it spawned, "?" unsettled (the shape rule judged `relay`), "-" none. Always written, so an absent key marks a row captured before it.
            "dir": way,
            # THE SUB-AGENT'S OWN TURN DISCIPLINE, recorded because it cannot be enforced. See `open_boxes`. Zero is a real answer ("handed nothing back"), which is why this is always written rather than only when non-zero: an absent key would be indistinguishable from a capture taken before this field existed.
            "opens": opens,
            # The content key this capture deduped against. Present from the moment bodies were keyed; ABSENT on every line written before, which is exactly how `capture` tells a legacy entry apart.
            "bkey": body_key,
            # The boxes the report's TICK lines name (T6). Always written, [] included, so an absent key marks a capture taken before the field existed.
            "boxes": boxes_of(body),
            # Written only when the bound dropped a box or a commit; `_fit` sets it too when it shrinks `boxes`.
            **({"boxes_capped": True} if boxes_capped(body) else {}),
            # WHETHER THE TRANSCRIPT PATH ACTUALLY RESOLVED, checked at capture. A stored path that silently does not exist is worse than a null: every reader treats it as readable and quietly gets nothing, which is the vacuous-check class -- a lookup that cannot succeed and never says so. Found live: a stop fired with a well-formed path to a file that was never written, and the
            # SendMessage harvest read nothing from it without anybody being able to tell that from an agent that simply sent nothing.
            "tx": tx,
            # The shell a SILENT capture's agent ended its turn to wait on (agent/plans/PLAN-stop-hook-retro-20260924.md R.7); `unread` holds such an entry while that wait lasts. Only a silent capture carries it: a report with substance is never held.
            **({"interim": interim} if interim and silent else {}),
            # A report WITH substance whose agent still had a shell or Monitor armed at capture is a mid-wait message ("waiting on X"), not a closing summary; wl_stuckshell reads this so it never calls such an agent finished (2026-11-23 hostinger runner false positive).
            **({"armed": interim} if interim and not silent else {}),
            "title": title,
            "transcript": str(transcript or ""),
            "src": source,
        }
    )
    _append_line(index_path(store), entry)
    return entry


# ---- hook modes -------------------------------------------------------------


def _stdin_event():
    try:
        raw = sys.stdin.read()
    except (OSError, ValueError):
        return {}
    try:
        ev = json.loads(raw)
    except ValueError:
        return {}
    return ev if isinstance(ev, dict) else {}


def _branch_of(start):
    return C.git_branch(C.checkout_root(start)) or NO_BRANCH


def handle_subagent_stop(event):
    """A CAPTURE HOOK MUST NEVER WEDGE A SUB-AGENT'S STOP. Every failure path here exits 0 with no output: an unwritable store, a full disk or a malformed payload costs a lost report, while raising would cost the agent its exit. Returns the block reason of `subagent_resume` ("" for none)."""
    agent_id = event.get("agent_id")
    if not agent_id:
        return ""  # main thread, not a subagent
    start = C.project_start(event)
    store = store_root(start)
    transcript = event.get("agent_transcript_path") or ""
    final = event.get("last_assistant_message") or ""
    # The event's own `last_assistant_message` is authoritative for the sign-off
    # (it needs no file to exist and cannot race the transcript's last flush);
    # the transcript is read ONLY for the SendMessage payloads, which the event does not carry and which are usually the actual report. RESOLVE THE PATH BEFORE TRUSTING IT. Proven necessary by a live capture: `SubagentStop` fired for an agent id whose transcript was never written at all -- no `.jsonl`, no `.meta.json`, and no record of it anywhere in the parent session either. Not
    # a race (still absent 30 minutes later) and not an id-to-filename mismatch (the name matched the convention exactly); the agent simply produced no turn, so nothing was ever flushed. The harvest then read an absent file and reported `sends: 0`, which is indistinguishable
    # from an agent that genuinely sent nothing.
    sends, others = [], []
    tx = "ok" if transcript and _resolves(transcript) else "absent"
    if tx == "ok":
        sends, t_final, _rec, others = harvest_transcript(pathlib.Path(transcript))
        final = final or t_final
    body = assemble_body(sends, final, others)
    interim = ""
    if tx == "ok":
        import wl_roster

        with contextlib.suppress(Exception):
            # The SubagentStop event proves the turn ended, so the transcript's last record (often an `api-request`) is not asked to say so.
            interim = wl_roster.transcript_armed(pathlib.Path(transcript), time.time())
        if not interim:
            # `armed_monitors` reports an unreadable transcript (OSError on the stat or the read) as [] itself; the one error that still reaches here is the ValueError a path holding a NUL byte raises from `stat`, and anything else is a bug that must surface.
            with contextlib.suppress(ValueError):
                # An agent that ended its turn to wait on a Monitor alone is interim too.
                mons = armed_monitors(pathlib.Path(transcript), time.time())
                interim = mons[-1] if mons else ""
    if tx == "ok" and not interim:
        # An agent that ended its turn while its own sub-agents still run is waiting on them. The reads inside are guarded for OSError and ValueError already (`load_metas`); any other error is a defect that must surface, as the Monitor read above says (review 89ef4cd0.2).
        with contextlib.suppress(OSError, ValueError):
            kids = _unfinished_children({"transcript": transcript})
            if kids:
                interim = "agents:%d" % len(kids)
    entry = capture(
        store,
        _branch_of(start),
        agent_id=agent_id,
        agent_type=event.get("agent_type"),
        agent_name=event.get("agent_type"),
        session=str(event.get("session_id") or "")[:8],
        body=body,
        transcript=transcript,
        source="hook",
        title=_title_of(sends, final, others),
        sends=len(sends),
        out=len(sends) + len(others),
        tx=tx,
        interim=interim,
    )
    me8 = str(event.get("session_id") or "")[:8]
    root = C.project_root(start)
    with contextlib.suppress(Exception):
        # The finished marker host_temp.py sweeps after its grace (PLAN-host-temp-disposal D6); swallowed like every follow-up here.
        import wl_worktrees

        wl_worktrees.mark_finished(root, agent_id, transcript, interim)
    queued = 0
    tick_error = ""
    if me8:
        # Each follow-up is swallowed on its own, after the capture: a broken queue must not cost the report, and a broken log must not cost the queue. A queue that fails is NAMED, on stderr and in the stop-log row, so the lost TICK row is findable (review e31b42fa.2).
        try:
            queued = queue_report_ticks(root, me8, agent_id, final, body)
        except Exception as exc:
            tick_error = "%s: %s" % (type(exc).__name__, exc)
            print(
                "wl_report: the TICK rows of agent %s were not queued (%s)"
                % (str(agent_id)[:64], tick_error),
                file=sys.stderr,
            )
    fold_error = _fold(root, me8, agent_id, final, body, transcript, interim) if me8 else ""
    armed = ""
    with contextlib.suppress(Exception):
        armed = armed_final_shell(entry, interim, transcript)
    return subagent_resume(root, me8, event, final, queued, tick_error, fold_error, armed)


def _fold(root, me8, agent_id, final, body, transcript, interim):
    """Rail 2: fold the finished report onto the agent's leased item (wl_reportfold); the failure string for the stop-log row, never a raise."""
    try:
        import wl_reportfold

        return wl_reportfold.fold_safely(root, me8, agent_id, final, body, transcript, interim)
    except Exception as exc:
        return "%s: %s" % (type(exc).__name__, exc)


# ---- SubagentStop follow-ups: the pending-tick queue and the API-error resume ----

# The text an API-error death leaves as the agent's last message, measured on 2026-11-19 (agent a7795c6bbb38b95da: `API Error: No response from API (waited 3m, then 10m on the retry)...`) and in the parent's task-notification (`Agent terminated early due to an API error: ...`). Anchored at the START: a report that merely QUOTES one of these phrases is a report, not a death.
API_ERROR_RE = re.compile(
    r"^\s*(?:API Error\b|Agent terminated early due to an API error|No response from API)",
    re.IGNORECASE,
)
# How many times the hook itself sends one agent back to work after an API-error stop. Each block costs a turn, and an outage that kills the agent twice is an outage the lead should see rather than a loop the hook keeps feeding.
RESUME_SELF_MAX = int(os.environ.get("WORKLIST_RESUME_SELF_MAX", "2"))
RESUME_REASON = (
    "Your run was cut by an API error; check your tree state, commit verified work, finish, "
    "and send the report."
)


def looks_api_error(text):
    """True when `text` is an API-error stop rather than a report (API_ERROR_RE)."""
    return bool(API_ERROR_RE.match(str(text or "")))


def stop_log_path(root, me8):
    """`<root>/.claude/hooks/context/state/<me8>-subagent-stop.jsonl` (gitignored): one row per SubagentStop this session's agents fire, which is what MEASURES whether the event fires on an API-error death at all."""
    return pathlib.Path(
        root, ".claude", "hooks", "context", "state", "%s-subagent-stop.jsonl" % me8
    )


def queue_report_ticks(root, me8, agent_id, final, body):
    """Queue the `present`/`done` TICK rows of the agent's final message (else of the assembled body, which holds its SendMessage reports) for `worklist.py --apply-ticks`. Returns how many rows were queued."""
    import wl_planbox

    rows = wl_planbox.parse_tick(final)
    if not wl_planbox.queueable(rows):
        rows = wl_planbox.parse_tick(body)
    return len(wl_planbox.queue_ticks(root, me8, agent_id, rows, C.stamp_now()))


# A FINAL REPORT WITH ITS OWN SHELL STILL ARMED (operator ruling 2026-12-05, wl_stucksub). Sub-agent a3f15bad3fb0a0e0d delivered its report with daemon shell bij5nzcn2 (`./run.sh account dev`) still armed and sat "waiting on 1 shell" for six hours: the harness holds an agent until every shell it armed notifies, and a daemon never does. The stop is blocked ONCE (ARMED_FINAL_MAX, counted like the API-error resumes in the stop log), so the agent either stops the shell or says the report is interim; a second stop passes whatever it says, because a wedged sub-agent costs more than a held one.
ARMED_FINAL_MAX = 1
ARMED_FINAL_REASON = (
    "This report reads as final, yet background shell %s that this agent started is still "
    "armed, so the harness keeps the agent waiting until it exits. Stop it (KillShell or "
    "TaskStop %s) if the work is done, or state in the report that it is interim and what it "
    "waits on."
)


def armed_final_shell(entry, interim, transcript):
    """The id of the background Bash shell `interim` when the captured index row `entry` would be a final report (`wl_stuckshell.is_final`) but for that armed shell; "" otherwise. A Monitor (no `"backgroundTaskId"` launch in the transcript) and the agent's own sub-agents (`agents:N`) are the agent's declared ways to wait, and answer ""."""
    if not isinstance(entry, dict) or not interim or str(interim).startswith("agents:"):
        return ""
    import wl_stuckshell as S

    # `armed` (a report with substance) and `interim` (a silent one) both record the very shell asked about here, so the row is judged without them.
    if not S.is_final({k: v for k, v in entry.items() if k not in ("armed", "interim")}):
        return ""
    data = pathlib.Path(transcript).read_bytes()
    return interim if (b'"backgroundTaskId":"%s"' % str(interim).encode()) in data else ""


def _stop_log_count(root, me8, agent_id, field):
    """How many stop-log rows for `agent_id` carry a true `field`."""
    n = 0
    try:
        text = stop_log_path(root, me8).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return 0
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict) and row.get("agent") == agent_id and row.get(field):
            n += 1
    return n


def self_resumes(root, me8, agent_id):
    """How many times this hook already blocked `agent_id`'s stop to resume it."""
    return _stop_log_count(root, me8, agent_id, "resumed")


def armed_final_blocks(root, me8, agent_id):
    """How many times this hook already blocked `agent_id`'s stop on a final report with a shell armed."""
    return _stop_log_count(root, me8, agent_id, "armed_final")


def subagent_resume(root, me8, event, final, queued=0, tick_error="", fold_error="", armed=""):
    """Log this SubagentStop, and return the block reason, or "" for none. Never raises.

    Two reasons block, both only while `stop_hook_active` is false: an API-error stop the hook has resumed fewer than RESUME_SELF_MAX times (RESUME_REASON), and a final-shaped report whose agent still has background shell `armed` (`armed_final_shell`) that the hook has blocked on fewer than ARMED_FINAL_MAX times (ARMED_FINAL_REASON), returned only once its stop-log row is written, since that row is the cap. The API-error resume wins when both apply."""
    agent_id = str(event.get("agent_id") or "")
    api = looks_api_error(final)
    active = bool(event.get("stop_hook_active"))
    resume = False
    hold = False
    with contextlib.suppress(Exception):
        resume = bool(
            api and not active and me8 and self_resumes(root, me8, agent_id) < RESUME_SELF_MAX
        )
    with contextlib.suppress(Exception):
        hold = bool(
            armed
            and not resume
            and not active
            and me8
            and armed_final_blocks(root, me8, agent_id) < ARMED_FINAL_MAX
        )
    logged = False
    if me8:
        with contextlib.suppress(Exception):
            _append_line(
                stop_log_path(root, me8),
                {
                    "ev": "subagent-stop",
                    "at": C.stamp_now(),
                    "agent": agent_id[:64],
                    "api_error": api,
                    "active": active,
                    "ticks": int(queued),
                    "tick_error": str(tick_error or "")[:300],
                    # Rail 2's report fold, named like a lost TICK row: "" when it ran or had nothing to do.
                    "fold_error": str(fold_error or "")[:300],
                    "resumed": resume,
                    "armed_final": hold,
                },
            )
            logged = True
    if resume:
        return RESUME_REASON
    # Only a block the log recorded is returned: the log is what caps it, so an unwritable log must not turn the one block into a wedge.
    return ARMED_FINAL_REASON % (armed, armed) if hold and logged else ""


def surface_block(store, branch, hook_path, reader):
    """The unread index, COLLAPSED. Bodies are never inlined: at a median of 17.5 KB and a max of 115 KB, even a handful would be a context bomb on every single compaction, which is the moment context is scarcest.

    The collapse matters more under per-reader marks than it would have under branch-level ones: a restarted session legitimately re-sees every report on its branch, so this is the lever that keeps that honest rather than overwhelming. It bounds the LINES, never the SET -- the count always names the full total."""
    items = unread(store, branch, reader)
    if not items:
        return ""
    shown = items[-SURFACE_MAX_LINES:]
    lines = [
        "UNREAD SUB-AGENT REPORTS (%d) on branch %s -- captured at SubagentStop, "
        "durable across restart and compaction." % (len(items), branch)
    ]
    if len(items) > len(shown):
        lines.append(
            "  (%d older not shown; %s --list --unread for all)"
            % (len(items) - len(shown), hook_path)
        )
    handed_back = 0
    for e in shown:
        age = C.stamp_age_min(e.get("at"))
        age_s = "%dm" % age if age is not None else "?"
        # SILENT WINS THE COLUMN when both could apply, and they barely can: a silent capture has no body, so it declares no boxes. Both flags are exactly 7 characters so the id column stays aligned either way.
        opens = int(e.get("opens") or 0)
        if e.get("silent"):
            flag = "SILENT "
        elif opens:
            flag = "OPEN:%-2d" % min(opens, OPEN_BOX_CAP)
            handed_back += 1
        else:
            flag = ""
        title = e.get("title") or (
            "(no body: this agent stopped without reporting)" if e.get("silent") else "(untitled)"
        )
        lines.append(
            "  %s%-12s %5s  %-22s %s" % (flag, e["id"], age_s, str(e.get("agent"))[:22], title)
        )
    if handed_back:
        # A LEGEND, not a per-report row: the collapse above bounds rows, and this line does not scale with the set. Without it the marker is a bare number whose meaning the reader has to guess, and a marker nobody acts on is the same as no marker.
        lines.append(
            "  OPEN:n = the agent ENDED ITS TURN declaring n unfinished item(s). "
            "SubagentStop cannot refuse a turn, so this is the only place that "
            "surfaces; read those %d before assuming the work landed." % handed_back
        )
    lines.append("  read one:  %s --show <id>" % hook_path)
    # The prefix is BAKED IN rather than left as a placeholder: read marks are per-reader now, so a command copied without it would record a mark under the empty reader and clear nothing.
    lines.append("  mark read: %s --read %s <id> [<id>...]" % (hook_path, (reader or "<me>")[:8]))
    return "\n".join(lines)


def handle_surface(event, hook_event, hook_path):
    """SessionStart and PostCompact both emit; SessionStart declines the `compact` source. Claude Code fires SessionStart *and* PostCompact on every compaction, and emitting from both was a real, shipped defect in the sibling handler (`wl_checks.py:1232-1241`) -- the duplicate is not hypothetical."""
    if hook_event == "SessionStart" and str(event.get("source") or "") == "compact":
        return
    start = C.project_start(event)
    store = store_root(start)
    block = surface_block(store, _branch_of(start), hook_path, reader_id(event.get("session_id")))
    if not block:
        return
    print(
        json.dumps(
            {
                "systemMessage": block.splitlines()[0],
                "hookSpecificOutput": {"hookEventName": hook_event, "additionalContext": block},
            }
        )
    )


# ---- scan (self-healing capture) --------------------------------------------


def running_agent_ids(start):
    """(ids, evidence) -- the sub-agents the HARNESS says are running right now.

    THE ORACLE `scan()` WAS MISSING. mtime answers "is it writing?"; this answers "is it alive?", and only the second one licenses the word "finished". The harness records the answer already: `wl_checks.py` dumps the whole Stop event to `<worklist>.lastevent-<prefix>.json` on every full stop, and its `background_tasks` array carries one entry per task with `type`, `status` and
    `id`.

    THE JOIN IS THE WHOLE CLAIM, and it is exact rather than heuristic: for a
    `type: "subagent"` entry the harness's `id` is byte-identical to the stem of
    the transcript `scan()` globs. Verified live 2026-09-07 --
    `background_tasks[].id == "ad7126a7fed2d4a5e"` beside
    `agent-ad7126a7fed2d4a5e.jsonl` -- so `jsonl.stem.removeprefix("agent-")` already produces the lookup key with no mapping in between. Case 13b in test-report-inbox.sh pins that, so if the convention ever changes CI goes red instead of quietly restoring the defect.

    EVERY SESSION, NOT JUST THIS ONE. `scan()` walks all sessions' `subagents/` dirs, so one session's roster is not enough; all sessions of a repo write their sidecar beside the same worklist, which is why this globs.

    FAIL-OPEN, AND THE DIRECTION MATTERS. The roster may only ever add a reason to SKIP, never a reason to CAPTURE. An id in no roster, a stale roster, or no readable sidecar at all all fall through to the mtime rule -- i.e. to exactly today's behaviour. Refusing to capture when the oracle cannot see would be fail-OFF, not fail-open, and would turn `scan()` into a permanent no-op.
    Blindness is therefore RETURNED IN WORDS rather than as an innocent empty set, because a check that cannot fail must say so.
    """
    try:
        wl = C.worklist_for(start)
    except (OSError, ValueError, TypeError, AttributeError):
        return set(), "BLIND: no worklist path for this project"
    try:
        sidecars = sorted(wl.parent.glob(wl.stem + ".lastevent-*.json"))
    except OSError as exc:
        return set(), "BLIND: cannot list %s (%s)" % (wl.parent, exc)
    if not sidecars:
        return set(), "BLIND: no .lastevent-*.json beside %s" % wl
    ids, fresh, stale, bad = set(), 0, 0, 0
    now = time.time()
    for p in sidecars:
        # ONE CORRUPT SIDECAR MUST NOT BLIND THE WHOLE ORACLE. This is case 12b's lesson applied a level up: there, one unreadable transcript used to kill the loop before everything sorted after it.
        try:
            if (now - p.stat().st_mtime) / 60.0 > SCAN_LIVE_MIN:
                stale += 1
                continue
            doc = json.loads(p.read_text(encoding="utf-8"))
            fresh += 1
            for b in doc.get("background_tasks") or []:
                if b.get("type") == "subagent" and b.get("status") == "running":
                    ids.add(str(b.get("id") or ""))
        except (OSError, ValueError, TypeError, AttributeError):
            bad += 1
    ids.discard("")
    return ids, "%d fresh sidecar(s), %d stale, %d unreadable, %d running sub-agent(s)" % (
        fresh,
        stale,
        bad,
        len(ids),
    )


def _projects_dir():
    base = os.environ.get("CLAUDE_CONFIG_DIR")
    return (pathlib.Path(base) if base else pathlib.Path.home() / ".claude") / "projects"


def _munged(root):
    """Claude Code's own project-directory naming: every non-alphanumeric run in the absolute path becomes a `-`. Verified against this repo's live directory (`/home/muhammed/monorepo/console` -> `-home-muhammed-monorepo-console`)."""
    return re.sub(r"[^A-Za-z0-9]", "-", str(root))


def _resolves(path):
    """Does this path name an existing file? False for ANY failure to find out.

    NOT `Path.is_file()`. That only swallows a WHITELIST of errnos (ENOENT, ENOTDIR, EBADF, ELOOP) and lets everything else propagate -- so a 3 KB path raises ENAMETOOLONG, which crashed the whole capture and LOST the report, strictly worse than the unresolved-path bug this check exists to catch. Caught by the suite's own long-path case, which is why that case exists.
    """
    try:
        return pathlib.Path(path).is_file()
    except (OSError, ValueError):
        return False


def _bounded_lines(path, max_bytes=TRANSCRIPT_MAX_BYTES):
    """Every line of a JSONL file, or the last `max_bytes` worth of them.

    A transcript here already reaches 1.4 MB and nothing bounds its growth, so an unconditional read_text() puts an unbounded file in memory inside a hook that must never wedge a sub-agent's stop. On overflow the first (necessarily partial) line is dropped, which the callers already tolerate: both of them skip unparseable lines by rule."""
    try:
        size = path.stat().st_size
        with open(path, "rb") as f:
            if size > max_bytes:
                f.seek(size - max_bytes)
                f.readline()  # discard the partial line the seek landed inside
            raw = f.read()
    except OSError:
        return []
    return raw.decode("utf-8", errors="replace").splitlines()


def harvest_transcript(jsonl):
    """(sends, final_text, last_record, others) from an agent's transcript.

    TWO LISTS, SPLIT BY RECIPIENT (agent/plans/PLAN-tick-tracking.md, Design 5). `sends` holds the SendMessage payloads addressed to the lead (LEAD_RECIPIENTS); `others` holds every other send. Counting them all as the report made a coordinator's orders to its writers into its report: agent a465aa7e2ca09a227 sent 21 instructions to 11 writer ids, and each of its 15 stops became an unread row titled from its last order. Dropping `others` instead lost a writer's report sent to its coordinator's id (review finding 0009f584.1), so both are stored and only `sends` counts toward the title and substance. The final text is always kept.

    WHY THIS READS SendMessage AND NOT JUST THE FINAL MESSAGE -- this is the whole defect, one layer deeper than it first appears. A teammate delivers its report by CALLING SendMessage and then signs off in prose. The harness's `last_assistant_message` therefore hands over the SIGN-OFF, not the report. Measured on a real teammate (`rm-deployments`): `last_assistant_message` was
    "Released. Task complete." -- 24 characters -- while the two SendMessage payloads it had just sent ran 8 646 and 6 331 characters. Capturing only the final message would have indexed that agent as having said essentially nothing, and would have marked several genuinely substantive agents `silent`.

    That is not a corner case: "the report arrives by SendMessage and nowhere the lead can look afterwards" is the literal statement of the problem this file exists to solve, so the SendMessage payload is the PRIMARY artifact and the final message is the postscript.
    """
    sends: list[Any] = []
    others: list[Any] = []
    final, rec = "", {}
    for line in _bounded_lines(jsonl):
        try:
            r = json.loads(line)
        except ValueError:
            continue
        if not isinstance(r, dict) or r.get("type") != "assistant":
            continue
        rec = r
        content = (r.get("message") or {}).get("content")
        if isinstance(content, str):
            if content.strip():
                final = content
            continue
        if not isinstance(content, list):
            continue
        texts = []
        for c in content:
            if not isinstance(c, dict):
                continue
            if c.get("type") == "text" and str(c.get("text") or "").strip():
                texts.append(str(c["text"]))
            elif c.get("type") == "tool_use" and c.get("name") == "SendMessage":
                inp = c.get("input") or {}
                msg = inp.get("message")
                if not isinstance(msg, str):
                    msg = json.dumps(msg, ensure_ascii=False)
                if not str(msg).strip():
                    continue
                to = str(inp.get("to") or inp.get("recipient") or "?")
                (sends if is_lead(to) else others).append(
                    {
                        "to": to,
                        "at": str(r.get("timestamp") or ""),
                        "summary": str(inp.get("summary") or ""),
                        "message": str(msg),
                    }
                )
        if texts:
            final = "\n".join(texts)
    return sends, final, rec, others


_SECTION_HEADS = r"## (?:(?:SendMessage|Outgoing) \d+ -> |Final message$)"
_SECTION_LINE = re.compile(r"^(?=\\*" + _SECTION_HEADS + ")", re.MULTILINE)
_DEFANGED_LINE = re.compile(r"^\\(?=\\*" + _SECTION_HEADS + ")", re.MULTILINE)


def _defang(text):
    """`text` with a line that spells a body section heading (or such a heading already behind backslashes) backslash-escaped, so a payload that quotes this file's own format stays inside its section (review 862dd224.3). `_refang` takes exactly one backslash back off on read, so the round trip is exact."""
    return _SECTION_LINE.sub(lambda _m: "\\", str(text or ""))


def _refang(text):
    """The payload `_defang` escaped, as it was written."""
    return _DEFANGED_LINE.sub("", str(text or ""))


def _one_line(text):
    """`text` on one line: a newline in a header field would start a line of its own and could spell a section heading (review c2b9c8a5.1)."""
    return " ".join(str(text or "").split())


def assemble_body(sends, final, others=()):
    """The durable artifact: every lead-bound send under `## SendMessage N`, every other send under `## Outgoing N`, then the sign-off. Whole and uncapped -- that is the point of storing bodies in their own files rather than in any of the existing capped carriers."""
    parts = []
    for word, group in ((LEAD_SECTION, sends), (OUTGOING_SECTION, others)):
        for i, s in enumerate(group, 1):
            head = "## %s %d -> %s" % (word, i, _one_line(s["to"]))
            if s.get("at"):
                head += "  (%s)" % _one_line(s["at"])
            if _one_line(s.get("summary")):
                head += "\n_%s_" % _one_line(s["summary"])
            parts.append("%s\n\n%s" % (head, _defang(s["message"])))
    if str(final or "").strip():
        parts.append("## Final message\n\n%s" % _defang(final))
    return "\n\n".join(parts)


def _title_of(sends, final, others=()):
    """The LAST lead-bound SendMessage's opening line, else (for a writer reporting to one peer) its longest outgoing message's, else the final message's; see `judge`.

    Deliberately the last send and not the first: an agent that reports progress and then reports its conclusion should be indexed by the conclusion. Falling back to the final message keeps a plain `Task` sub-agent (which returns its report AS its final message and may never call SendMessage) titled properly.
    """
    _relay, title = judge(
        [s["message"] for s in sends], [(s["to"], s["message"]) for s in others], final
    )
    return title


def scan(store, start, idle_min=None):
    """Index every finished agent the hook did not capture, and prune old bodies.

    THIS IS WHAT MAKES THE INDEX CORRECT RATHER THAN MERELY LIKELY. The hook is the fast path; this is the one that survives a crash, an interrupt, a settings.json that lost its wiring, and any task kind whose stop event turns out not to fire. It reads the same `subagents/` directory the hook's own `agent_transcript_path` points into, so the two agree on naming by construction
    rather than by convention.

    The meta sidecar's shape DIFFERS BY TASK KIND and every field but `agentType` is optional here. Measured over one live session: 74 sidecars, 44 teammates carrying `name`/`taskKind`/`teamName`, and 30 plain `Task` sub-agents carrying NONE of them. Keying on `name` or `taskKind` would therefore skip 40% of the population in silence -- which is the "capture everything" requirement
    failing invisibly, the exact failure mode this file exists for.
    """
    idle_min = SCAN_IDLE_MIN if idle_min is None else idle_min
    root = C.project_root(start)
    projs = [p for p in C.projects_dirs(root, base=_projects_dir()) if p.is_dir()]
    known = {str(e["id"]) for e in read_index(store)}
    now = C.utcnow()
    added = []
    # ONCE PER SCAN, not once per agent: one glob and a few small reads, against a loop that already reads whole transcripts up to TRANSCRIPT_MAX_BYTES.
    live_ids, _live_evidence = running_agent_ids(start)
    if projs:
        for meta in sorted(m for proj in projs for m in proj.glob("*/subagents/*.meta.json")):
            jsonl = meta.with_name(meta.name[: -len(".meta.json")] + ".jsonl")
            if not jsonl.exists():
                continue
            agent_id = jsonl.stem.removeprefix("agent-")
            if short_id(agent_id) in known:
                continue
            # THE HARNESS OUTRANKS THE CLOCK. Before the stat(), so a live agent costs one set lookup rather than a syscall. Capturing here does not merely record early: capture() returns None once an id is indexed, so a mid-flight row PERMANENTLY shadows the real report that arrives at SubagentStop. The half-answer becomes the only artifact.
            if agent_id in live_ids:
                continue
            try:
                idle = (now.timestamp() - jsonl.stat().st_mtime) / 60.0
            except OSError:
                continue
            if idle < idle_min:
                continue  # still running: capturing now would record a half-answer
            if SCAN_LOOKBACK_DAYS > 0 and idle > SCAN_LOOKBACK_DAYS * 1440:
                continue  # older than the window; see SCAN_LOOKBACK_DAYS
            try:
                info = json.loads(meta.read_text(encoding="utf-8", errors="replace"))
            except (OSError, ValueError):
                info = {}
            if not isinstance(info, dict):
                info = {}
            # ONE BAD AGENT MUST NOT ABORT THE WHOLE PASS. Without this guard a single entry that raises -- an oversized index line, an unreadable transcript, a surprise in the meta shape -- kills the loop before it reaches anything sorted after it. And because a failed entry is never recorded as `known`, the NEXT scan hits the same wall at the same place: the self-heal starves
            # permanently, silently, and worst of all invisibly, since a caller may wrap this in a blanket except of its own. Isolating per agent means a bad entry costs exactly itself.
            entry = None
            with contextlib.suppress(Exception):
                sends, final, rec, others = harvest_transcript(jsonl)
                entry = capture(
                    store,
                    str(rec.get("gitBranch") or "") or _branch_of(start) or NO_BRANCH,
                    agent_id=agent_id,
                    agent_type=info.get("agentType") or rec.get("attributionAgent"),
                    agent_name=info.get("name") or info.get("agentType"),
                    session=str(rec.get("sessionId") or meta.parent.parent.name or "")[:8],
                    body=assemble_body(sends, final, others),
                    transcript=str(jsonl),
                    source="scan",
                    at=_iso_of(rec.get("timestamp")) or C.stamp_now(),
                    title=_title_of(sends, final, others),
                    sends=len(sends),
                    out=len(sends) + len(others),
                    tx="ok",  # scan globbed this file, so it resolves by construction
                )
            if entry:
                known.add(entry["id"])
                added.append(entry)
    return added, prune(store)


def _iso_of(stamp):
    """`2026-08-05T12:48:41.505Z` -> `2026-08-05T12:48:41Z`, the one format `C.parse_stamp` accepts. A transcript timestamp carries milliseconds and would otherwise parse as None and render every scanned report's age as `?`."""
    s = str(stamp or "")
    m = re.match(r"^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})", s)
    return m.group(1) + "Z" if m else ""


def prune(store):
    """Delete BODIES past the retention window; keep index lines forever.

    The asymmetry is deliberate: a line is ~200 bytes and IS the history (it is what proves an agent ran and whether it said anything), while the bodies are the only part that costs real disk. A pruned body's index line still answers the question (A) is about."""
    if RETENTION_DAYS <= 0:
        return []
    cutoff = C.utcnow() - datetime.timedelta(days=RETENTION_DAYS)
    removed = []
    for e in read_index(store):
        when = C.parse_stamp(e.get("at"))
        if when is None or when >= cutoff:
            continue
        body = store / str(e.get("body") or "")
        try:
            if body.is_file():
                body.unlink()
                removed.append(str(e["id"]))
        except OSError:
            continue
    return removed


# ---- CLI --------------------------------------------------------------------

# The verbs main() dispatches on. Exported so worklist.py's `--reports` door can tell a MODE from a MODIFIER without duplicating the list.
MODES = (
    "--subagent-stop",
    "--session-start",
    "--post-compact",
    "--list",
    "--show",
    "--read",
    "--scan",
    "--retire-phantoms",
)


def _peer_live(start):
    """The Stop hook's session-liveness reading as `unread` takes it, or None when it cannot be built (every report then stays visible)."""
    try:
        worklist = C.worklist_for(start)
    except (OSError, ValueError):
        # No temp directory to hold the worklist path, or a start path that resolves to nothing: the liveness cannot be built, and None keeps every report visible.
        # The set is complete for worklist_for (mkdir: OSError; resolve of a NUL path: ValueError; a symlink loop does not raise on 3.13+); anything else is a defect and must surface. Proof: test_pl1..4 in test_wl_report_scope.py.
        return None
    # THE TRANSCRIPT SOURCE NEEDS ITS DIRECTORY (2026-12-07): with no `projects_dir` session_liveness skips a peer's transcript, so a running peer whose worklist artifacts were older than LIVE_MIN read `idle` and its 8 writer reports blocked another session's stop.
    projects = C.projects_dirs(C.project_root(start))
    return lambda owner: S.session_reads_its_reports(worklist, owner, projects)


def _hook_path():
    return "python3 %s" % pathlib.Path(__file__).resolve()


USAGE = (
    "usage: wl_report.py --subagent-stop | --session-start | --post-compact"
    " | --list [--unread|--all] [--as <me>] | --show <id>"
    " | --read <me> <id>... | --scan | --retire-phantoms [--dry-run]"
)


def main(argv):
    if not argv:
        print(__doc__.strip().splitlines()[0], file=sys.stderr)
        print(USAGE, file=sys.stderr)
        return 2
    mode = argv[0]

    if mode == "--subagent-stop":
        # Swallowed on purpose -- see handle_subagent_stop's docstring. The one output is the documented SubagentStop `decision: block`, which keeps an agent cut by an API error running, or holds once a final report whose own shell is still armed, with the reason as its next instruction (subagent_resume).
        reason = ""
        with contextlib.suppress(Exception):
            reason = handle_subagent_stop(_stdin_event()) or ""
        if reason:
            sys.stdout.write(json.dumps({"decision": "block", "reason": reason}) + "\n")
        return 0
    if mode in ("--session-start", "--post-compact"):
        hook_event = "SessionStart" if mode == "--session-start" else "PostCompact"
        # Surfacing must never block a start, so every failure is swallowed.
        with contextlib.suppress(Exception):
            handle_surface(_stdin_event(), hook_event, _hook_path())
        return 0

    start = C.project_start()
    store = store_root(start)
    branch = _branch_of(start)

    if mode == "--list":
        rest = set(argv[1:])
        # --all reads the WHOLE index, unbounded: it is the history door, and a tail-bounded history is not a history.
        entries = (
            read_index(store, None)
            if "--all" in rest
            else [e for e in read_index(store) if str(e.get("branch", "")) == branch]
        )
        explicit = argv[argv.index("--as") + 1] if "--as" in argv[1:-1] else None
        if explicit:
            # Only the EXPLICIT one is checked. The env default is correct by construction -- it IS the resolved identity -- so checking it would compare a value to itself.
            ok, why = C.check_me(explicit)
            if not ok:
                print(why, file=sys.stderr)
                return 2
        who = reader_id(explicit)
        marks = read_marks(store, who)
        # The same lead-only reading `unread` applies, so the listing and the Stop hook agree on what is a report. A relay is listed as history and never as unread.
        entries = [rejudge(store, e) for e in entries]
        if "--unread" in rest:
            before = len(entries)
            # THE HOOK'S OWN READING (R20261122.2): `unread` also holds a live peer's reports, other sessions' stale ones, interim waits and a child its parent has not taken, so the CLI lists exactly the reports the Stop hook counts and says how many it held back.
            here = {str(e["id"]) for e in entries}
            counted = [
                e
                for e in unread(
                    store,
                    None if "--all" in rest else branch,
                    who,
                    peer_live=_peer_live(start),
                    record=False,
                )
                if str(e["id"]) in here
            ]
            held = len(
                [e for e in entries if str(e["id"]) not in marks and not e.get("relay")]
            ) - len(counted)
            entries = counted
            if held > 0:
                print(
                    "(%d unread held back: a live peer's report, an interim wait, a child its parent has not taken, or a stale foreign one)"
                    % held
                )
        if not entries:
            # TWO DIFFERENT FACTS, and one sentence used to state both. "no reports indexed" was printed for an index holding 349 entries all of which this reader had read, which reads as "the capture mechanism is broken" when the truth is "you are up to date" -- exactly the wrong direction to be wrong in for a mechanism whose whole job is to prove an agent said something.
            if "--unread" in rest and before:
                print("no UNREAD reports for %s (%d indexed, all read)" % (who or "<me>", before))
            else:
                print("no reports indexed (%s)" % index_path(store))
            return 0
        for e in entries:
            age = C.stamp_age_min(e.get("at"))
            print(
                "%-12s %s (%s) %-18s %-10s %s%s%s%s%s"
                % (
                    e["id"],
                    e.get("at", "?"),
                    "?" if age is None else "%dm" % age,
                    str(e.get("agent"))[:18],
                    e.get("branch", "?"),
                    "[read] " if str(e["id"]) in marks else "",
                    "[relay] " if e.get("relay") else "",
                    "[SILENT] " if e.get("silent") else "",
                    "[OPEN:%d] " % int(e["opens"]) if int(e.get("opens") or 0) else "",
                    e.get("title") or "",
                )
            )
        return 0

    if mode == "--show":
        if len(argv) < 2:
            print("usage: --show <id>", file=sys.stderr)
            return 2
        e = resolve(store, argv[1])
        if e is None:
            print("no report %r here (list them with --list --all)" % argv[1], file=sys.stderr)
            return 2
        body = store / str(e.get("body") or "")
        try:
            sys.stdout.write(body.read_text(encoding="utf-8", errors="replace"))
        except OSError:
            print(
                "report %s is indexed but its body is gone (pruned after %d days); "
                "transcript: %s" % (e["id"], int(RETENTION_DAYS), e.get("transcript") or "unknown"),
                file=sys.stderr,
            )
            return 2
        return 0

    if mode == "--read":
        # `<me>` FIRST and REQUIRED, matching every other worklist verb (--tick/--defer/--lease all take the owner first). Read marks are per-reader, so a mark with no reader clears nothing for anybody; making it positional means that cannot happen by omission.
        me = argv[1] if len(argv) > 1 else ""
        if not C.PREFIX_RE.match(me or ""):
            print("usage: --read <your-session-id-prefix> <id> [<id>...]", file=sys.stderr)
            return 2
        ok, why = C.check_me(me)
        if not ok:
            # A read mark under the wrong identity clears nothing for the reader who filed it and hides the report from nobody -- the same write-here-read-there split, in the report inbox.
            print(why, file=sys.stderr)
            return 2
        ids = argv[2:]
        if not ids:
            print("usage: --read <your-session-id-prefix> <id> [<id>...]", file=sys.stderr)
            return 2
        marked = 0
        for ident in ids:
            e = resolve(store, ident)
            if e is None:
                print("no report %r here; not marking it read" % ident, file=sys.stderr)
                continue
            _append_line(
                read_path(store),
                {
                    "ev": "read",
                    "id": e["id"],
                    "by": me[:32],  # a SCOPING key since the per-reader decision
                    "at": C.stamp_now(),
                    "branch": branch,
                },
            )
            marked += 1
        if not marked:
            return 2
        print("marked %d report(s) read" % marked)
        return 0

    if mode == "--retire-phantoms":
        # One-off (and re-runnable) cleanup for records captured before the phantom filter existed. Appends a `retire` event per offender; the report lines themselves are never touched.
        dry = "--dry-run" in argv[1:]
        entries = read_index(store, None)
        doomed = [e for e in entries if is_phantom(e.get("type"), e.get("transcript"))]
        if not doomed:
            print("nothing to retire (%d live record(s))" % len(entries))
            return 0
        for e in doomed:
            print(
                "%s %-10s %s%s"
                % (
                    e["id"],
                    e.get("agent") or "?",
                    "[would retire] " if dry else "[retired] ",
                    (e.get("title") or "")[:70],
                )
            )
            if not dry:
                _append_line(
                    index_path(store),
                    {
                        "ev": "retire",
                        "id": e["id"],
                        "at": C.stamp_now(),
                        "why": "phantom: main-loop turn, not a sub-agent report",
                    },
                )
                body = store / str(e.get("body") or "")
                try:
                    if body.is_file():
                        body.unlink()
                except OSError:
                    pass
        print(
            "%s %d of %d record(s); %d real report(s) untouched"
            % (
                "would retire" if dry else "retired",
                len(doomed),
                len(entries),
                len(entries) - len(doomed),
            )
        )
        return 0

    if mode == "--scan":
        added, pruned = scan(store, start)
        for e in added:
            print(
                "indexed %s %s %s%s%s"
                % (
                    e["id"],
                    e.get("agent"),
                    "[SILENT] " if e.get("silent") else "",
                    "[OPEN:%d] " % int(e["opens"]) if int(e.get("opens") or 0) else "",
                    e.get("title") or "",
                )
            )
        if pruned:
            print("pruned %d body file(s) past %d days" % (len(pruned), int(RETENTION_DAYS)))
        # THE ORACLE REPORTS ITS OWN STATE, always, including when it is blind. Without this line a blind scan and a working one are indistinguishable
        # from the outside -- the check-that-cannot-fail class -- and "why was
        # this agent captured?" has no answer anywhere. One bounded line.
        live_ids, live_evidence = running_agent_ids(start)
        print(
            "liveness oracle: %s%s"
            % (
                live_evidence,
                "" if not live_ids else "; held back " + " ".join(sorted(live_ids)),
            )
        )
        if not added and not pruned:
            print("nothing to index (%s)" % index_path(store))
        return 0

    print("unknown mode %s\n%s" % (mode, USAGE), file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
