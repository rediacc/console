"""wl_stucksub: the OS oracle for background shells, and the sub-agents it proves stuck on them.

THE SHAPE (2026-12-05, operator report). Sub-agent a3f15bad3fb0a0e0d ("Diagnose and fix three failed VM test legs") armed background shell bij5nzcn2 (`./run.sh account dev`, a daemon that never exits), delivered an interim report and ended its turn. It sat in the harness state "waiting on 1 shell" from 10:35 to about 16:20 UTC and no check fired:

  * `wl_roster.armed_waiters` drops any agent whose transcript is quiet past WAIT_HORIZON_MIN (120 minutes), so after two hours the agent left the waiter set, and `wl_stuckshell` builds its stuck rows from that set only;
  * the roster and `wl_liveness.worker_facts` printed "no OS-level check possible for this task type", a fact and not a verdict;
  * the 45/90/120 ladder follows items, and the items the agent held had been re-leased elsewhere.

THE ORACLE. A background Bash call is a child of the harness process, and its stdout and stderr are `.../tasks/<id>.output`; every descendant inherits them. So the process that HOLDS a task's stream is found exactly by reading `/proc/<pid>/fd/1` and `fd/2` under the harness pid (`holders`), with no command-text matching. `session_holders` anchors that scan at the harness pid `wl_bgsweep.resolve_anchor` proves (`CLAUDE_PID` agreeing with a comm walk, or `WORKLIST_HARNESS_PID` in tests); `wl_liveness.verify_background` uses the same scan for the lead's own shells. Ownership of a shell lives only in the agent's transcript (`"backgroundTaskId"`), joined here through `wl_roster.armed_shells`: launched, no `<task-id>` notification back, no end marker in the stream.

THE VERDICTS, per armed task of a sub-agent of this session that the harness has not marked `finished` and whose transcript moved within TERMINAL_SCAN_MIN:

  * `working`: a holder is alive and the agent is neither final (no final report captured since the launch, `wl_stuckshell.final_report`) nor past WAIT_HORIZON_MIN of silence; or no holder, but the agent is still mid-turn or wrote inside ORPHAN_GRACE_MIN. Nothing is reported.
  * `daemon`: a holder is alive and the agent is final or past the horizon. Nothing will end that shell, so nothing will wake the agent.
  * `orphan`: no holder and no end marker, while the agent's turn has ended. Worded as SUSPECT: the harness writes the end marker when a shell exits, so a stream with neither a holder nor a marker means the holder vanished outside the harness (a child may also have reopened its fds elsewhere, which this scan cannot see).
  * `horizon`: a Monitor (`"taskId"`, no process of its own) still armed past the horizon.

A sub-agent with any `daemon`, `orphan` or `horizon` task is a STUCK SUB-AGENT row, filed under `roster-dead`, the dead-writer class: a FLOOR key (`wl_floor.FLOOR`) that no effort level turns off and every stand-down profile keeps (`wl_standdown.CORE`). The row clears when the stream gets its end marker or the notification reaches the agent. An agent the `stuck-shell` rows already name is left to them.

NOTHING UNREAD PASSES. A transcript that cannot be read, a meta with no transcript path, a report index that cannot be read and a process table or harness pid that cannot be resolved are each appended to `problems`, which the Stop hook reports as a read failure. A blind oracle answers no rows rather than calling every shell dead.

Like wl_roster and wl_stuckshell this module reads no environment variable: every bound is a literal.
"""

import json
import os
import re
import time

import wl_core as C

# Minutes an agent must have been quiet, with its turn ended, before an armed shell with no holder counts as an orphan: the harness writes the end marker as the shell exits, and this covers that write and the notification behind it.
ORPHAN_GRACE_MIN = 5
# Minutes of transcript silence past which an unfinished agent is no longer scanned at all: the bound on one stop's reads over a session's whole subagents directory.
TERMINAL_SCAN_MIN = 24 * 60

_STREAM = re.compile(r"/tasks/([A-Za-z0-9_-]+)\.output$")


class ProbeBlindError(Exception):
    """The process table or the harness pid could not be read, so no shell can be called dead."""


def fd_streams(pid, proc_root="/proc"):
    """The task ids whose `tasks/<id>.output` process `pid` holds as fd 1 or fd 2. A pid whose fds cannot be read (another user's, or one that exited mid-read) holds none: only this user's processes write this user's task streams."""
    out = set()
    for fd in (1, 2):
        try:
            target = os.readlink(os.path.join(proc_root, str(pid), "fd", str(fd)))
        except OSError:
            continue
        m = _STREAM.search(target)
        if m:
            out.add(m.group(1))
    return out


def holders(roots, table, stream_of=None):
    """{task id: [pid, ...]} for every transitive descendant of the pids in `roots` (`table` rows are (pid, ppid, cmdline)) that holds a task stream (`stream_of(pid)`, default `fd_streams`)."""
    stream_of = stream_of or fd_streams
    children: dict[int, list[int]] = {}
    for row in table or ():
        children.setdefault(int(row[1]), []).append(int(row[0]))
    seen = {int(r) for r in roots or ()}
    queue = list(seen)
    out: dict[str, list[int]] = {}
    while queue:
        cur = queue.pop()
        for pid in children.get(cur, ()):
            if pid in seen:
                continue
            seen.add(pid)
            queue.append(pid)
            for sid in stream_of(pid):
                out.setdefault(sid, []).append(pid)
    return out


def session_holders(table=None, stream_of=None):
    """`holders` under this session's harness pid (`wl_bgsweep.resolve_anchor`). Raises ProbeBlindError when the process table cannot be read or the harness pid cannot be proven."""
    import wl_bgsweep as B
    import wl_liveness as L

    table = L.proc_table() if table is None else table
    if not table:
        raise ProbeBlindError("the process table cannot be read")
    anchor = B.resolve_anchor(table)
    if anchor is None:
        raise ProbeBlindError(
            "the harness pid cannot be proven (CLAUDE_PID and the comm walk disagree)"
        )
    return holders({anchor}, table, stream_of)


def _last_record_of(data):
    for raw in reversed(data.splitlines()):
        line = raw.strip()
        if not line:
            continue
        try:
            rec = json.loads(line)
        except ValueError:
            continue
        if isinstance(rec, dict):
            return rec
    return None


def stage(metas, now, said, skip, problems):
    """{agent id: (transcript, quiet minutes, turn ended, [(task id, kind)])} for every sub-agent in `metas` with an armed task (`wl_roster.armed_shells`), less `skip` and the metas the harness marked `finished`. `kind` is "shell" for a background Bash call and "monitor" otherwise; the turn has ended when `said` names the agent or its last record is an ended turn."""
    import wl_liveness as L
    import wl_roster as R

    out = {}
    for aid in sorted(metas):
        m = metas[aid] or {}
        if aid in skip or m.get("finished"):
            continue
        jsonl = m.get("jsonl")
        if jsonl is None:
            problems.append("sub-agent %s: no transcript path in its meta" % aid)
            continue
        try:
            mtime = os.stat(jsonl).st_mtime
        except FileNotFoundError:
            continue  # a meta written before its first transcript record: nothing is armed yet
        except OSError as exc:
            problems.append("sub-agent %s transcript %s: %s" % (aid, jsonl, exc))
            continue
        quiet = max(0.0, (now - mtime) / 60.0)
        if quiet > TERMINAL_SCAN_MIN:
            continue
        try:
            with open(jsonl, "rb") as fh:
                data = fh.read()
        except OSError as exc:
            problems.append("sub-agent %s transcript %s: %s" % (aid, jsonl, exc))
            continue
        armed = R.armed_shells(jsonl)
        if not armed:
            continue
        ended = aid in said or L._record_is_idle(_last_record_of(data))
        tasks = [
            (sid, "shell" if (b'"backgroundTaskId":"%s"' % sid.encode()) in data else "monitor")
            for sid in armed
        ]
        out[aid] = (jsonl, quiet, ended, tasks)
    return out


def verdict(kind, held, quiet, ended, final):
    """One armed task's verdict: "working", "daemon", "orphan" or "horizon" (see the module docstring)."""
    import wl_roster as R

    past = quiet > R.WAIT_HORIZON_MIN
    if kind != "shell":
        return "horizon" if past else "working"
    if held:
        return "daemon" if (final or past) else "working"
    if ended and quiet >= ORPHAN_GRACE_MIN:
        return "orphan"
    return "working"


def classify(staged, held, entries):
    """{agent id: row} for each staged sub-agent with a `daemon`, `orphan` or `horizon` task. `held` is the oracle's {task id: [pid]}; `entries` the report index, or None when it could not be read (then no agent counts as final). Each row carries `tasks` ([(task id, kind, verdict, pids)]), `quiet_min` and `transcript`."""
    import wl_stuckshell as S

    out = {}
    for aid, (jsonl, quiet, ended, tasks) in staged.items():
        rows = []
        for sid, kind in tasks:
            final = False
            if entries is not None:
                at = S.launched_at(jsonl, sid)
                final = at is not None and S.final_report(entries, aid, at) is not None
            v = verdict(kind, bool(held.get(sid)), quiet, ended, final)
            rows.append((sid, kind, v, list(held.get(sid) or ())))
        if any(v != "working" for _s, _k, v, _p in rows):
            out[aid] = {"tasks": rows, "quiet_min": quiet, "transcript": str(jsonl)}
    return out


def stop_rows(event, session_id, now=None, problems=None, probe=None, skip=()):
    """[(agent id, row)] sorted by agent id: the stuck sub-agents of this stop (`classify`), less those in `skip`. `probe()` returns the oracle's {task id: [pid]} (default `session_holders`); a ProbeBlindError from it is appended to `problems` and answers no rows. Each row also carries `desc` and `report` (the newest captured report id, or "")."""
    import wl_roster as R
    import wl_stuckshell as S

    problems = [] if problems is None else problems
    now = time.time() if now is None else now
    cwd = event.get("cwd") or ""
    metas = R.load_metas(R.session_subagents_dir(cwd, session_id))
    said = R.waiting_notices(event.get("transcript_path"))
    staged = stage(metas, now, said, {str(s) for s in skip or ()}, problems)
    if not staged:
        return []
    try:
        held = (probe or session_holders)()
    except ProbeBlindError as exc:
        problems.append("shell oracle: %s; no sub-agent's shell can be called dead" % exc)
        return []
    entries = S.report_entries(C.project_start({"cwd": cwd}), problems)
    found = classify(staged, held, entries)
    for aid, row in found.items():
        row["desc"] = str((metas.get(aid) or {}).get("desc") or "")[:60]
        rep = R.latest_report(entries, aid) if entries else None
        row["report"] = str(rep["id"]) if rep else ""
    return sorted(found.items())


HEAD = (
    "STUCK SUB-AGENT: %d sub-agent(s) of this session wait on background work of their own that "
    "will never wake them:"
)

_SAY = {
    "daemon": "%s %s is still held by pid %s while the agent is final or quiet past %d minutes",
    "orphan": "%s %s is SUSPECT: armed, no process holds its stream and it has no end marker",
    "horizon": "%s %s is still armed with the agent quiet past %d minutes",
}


def render(rows, me):
    """The block text for `rows` (`stop_rows`), with the session prefix `me` in the tick line. A daemon shell is the thing to stop; with none, the agent is."""
    import wl_roster as R

    lines = [HEAD % len(rows)]
    for aid, row in rows:
        lines.append(
            "    agent %s (%s), transcript quiet %dm:"
            % (aid, row.get("desc") or "?", int(row["quiet_min"]))
        )
        daemons = []
        for sid, kind, v, pids in row["tasks"]:
            if v == "working":
                continue
            if v == "daemon":
                daemons.append(sid)
                said = _SAY[v] % (kind, sid, ",".join(str(p) for p in pids), R.WAIT_HORIZON_MIN)
            elif v == "horizon":
                said = _SAY[v] % (kind, sid, R.WAIT_HORIZON_MIN)
            else:
                said = _SAY[v] % (kind, sid)
            lines.append("      %s" % said)
        read = (
            ".claude/hooks/stop/worklist.py --reports --show %s" % row["report"]
            if row.get("report")
            else "its transcript %s" % row["transcript"]
        )
        lines.append("      read: %s" % read)
        stop = "TaskStop %s" % (" and ".join(daemons) if daemons else aid)
        lines.append(
            "      move: %s if the work is delivered, then land it; "
            "or SendMessage to %s to continue it" % (stop, aid)
        )
    lines.append(
        "  Then close each item it held:\n    .claude/hooks/stop/worklist.py --tick %s <id> <evidence>"
        % me
    )
    return "\n".join(lines)
