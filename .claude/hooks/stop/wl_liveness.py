"""wl_liveness: worker verification and the 45/90/120 ladder (v10).

THE ASK (operator, 2026-07-30): "stale background shells and stale 'ongoing' statements... catch the gaps like 'ongoing' but there is no working background agent or background shell to trace... 45 mins check that ping, 90 mins investigate, 120 think about stopping it."

WHAT IS ACTUALLY VERIFIABLE, measured on this machine rather than assumed:

  * Background SHELL tasks are direct children of the harness process, and
    each one's stdout and stderr are its `tasks/<id>.output` stream, which
    every descendant inherits. The harness is found by walking /proc ppid
    ancestry from this very hook (hook -> sh -> claude). So a shell task's
    claim to be running is CHECKABLE: a descendant holding that stream as
    fd 1 or fd 2 exists or not (`wl_stucksub.holders`).
  * Teammate/agent tasks have NO OS process (they run inside the node
    harness). Their only oracle is the task output file in the session task
    dir (a symlink to the subagent transcript), whose mtime advances while
    the agent works.
  * On a machine without /proc, `ps -axo pid=,ppid=,args=` substitutes; if
    that also fails, the OS layer is honestly blind.

THE HONESTY RULE, which is the whole design: the event payload is authoritative for EXISTENCE (a task the harness lists as running will wake the session when it ends, whatever the OS says), and the OS layer only ever
ADDS facts. A worker the OS cannot find is SUSPECT, reported in those words;
it is never demoted to dead, because "your worker is dead" said wrongly is worse than no check at all. The only verdict that says a delegate is gone -- GONE -- requires the harness itself to no longer list the declared worker id, which the OS cannot contradict into a false accusation.

THE LADDER, and why it cannot deadlock (the lesson fixed by operator decision in 860f47b04: a gate needing a state only an allowed stop could write pinned a session all night):
  * every rung's exit is an action the session completes ALONE: refresh the
    item with evidence (--update), restart or replace the worker, or defer
    with a DEFAULT -- the last is unconditionally executable;
  * all bookkeeping is written on EVERY stop, blocked or allowed;
  * each blocking rung fires ONCE per (item, updated-stamp): any update
    resets the clock, and an ignored top rung hands over to the stuck and
    idle detectors rather than repeating forever;
  * rung 1 (45 min) never blocks. A blocking ping would burn a turn every
    45 minutes per long-running delegate; it rides the report instead.
"""

import json
import os
import re
import sys
import tempfile
import time
from typing import Any

import wl_common
import wl_core as C
import wl_leasehelp

LADDER_PING_MIN = int(os.environ.get("WORKLIST_LADDER_PING_MIN", "45"))
LADDER_INVESTIGATE_MIN = int(os.environ.get("WORKLIST_LADDER_INVESTIGATE_MIN", "90"))
LADDER_RESOLVE_MIN = int(os.environ.get("WORKLIST_LADDER_RESOLVE_MIN", "120"))


# ---- process inspection -----------------------------------------------------


def _proc_table_linux():
    """[(pid, ppid, cmdline)] for every readable /proc entry. A few ms for a few hundred processes; never raises."""
    out = []
    try:
        entries = os.listdir("/proc")
    except OSError:
        return None
    for name in entries:
        if not name.isdigit():
            continue
        try:
            with open("/proc/%s/stat" % name, "rb") as f:
                stat = f.read().decode("utf-8", "replace")
            # field 4 is ppid; the comm field (2) may contain spaces inside parens, so split after the LAST ')'.
            after = stat.rsplit(")", 1)[-1].split()
            ppid = int(after[1])
            with open("/proc/%s/cmdline" % name, "rb") as f:
                cmd = f.read().replace(b"\0", b" ").decode("utf-8", "replace")
        except (OSError, ValueError, IndexError):
            continue
        out.append((int(name), ppid, cmd))
    return out


def _proc_table_ps():
    """The no-/proc fallback (macOS). One bounded subprocess; None on failure."""
    r = wl_common.run_quiet(["ps", "-axo", "pid=,ppid=,args="])
    if r is None or r.returncode != 0:
        return None
    out = []
    for line in r.stdout.splitlines():
        parts = line.split(None, 2)
        if len(parts) < 2 or not parts[0].isdigit() or not parts[1].isdigit():
            continue
        out.append((int(parts[0]), int(parts[1]), parts[2] if len(parts) > 2 else ""))
    return out


def proc_table():
    """The process table, read once per run (`wl_core.run_memo`): one stop read every process five times over."""
    table = C.memoized(("proc-table",), _proc_table)
    return None if table is None else list(table)


def _proc_table():
    if os.path.isdir("/proc"):
        t = _proc_table_linux()
        if t is not None:
            return t
    return _proc_table_ps()


def harness_ancestors(table):
    """The pid set of this process's ancestors (a few hops: hook -> sh -> harness -> ...). WORKLIST_HARNESS_PID overrides for tests and for setups where the walk cannot see the harness. Descending from ANY ancestor is deliberate: it needs no knowledge of which ancestor is the harness binary, and a false positive requires an unrelated process under one of them to hold this session's own `tasks/<id>.output` stream."""
    override = os.environ.get("WORKLIST_HARNESS_PID", "")
    if override.isdigit():
        return {int(override)}
    if table is None:
        return set()
    parents = {pid: ppid for pid, ppid, _cmd in table}
    out, cur = set(), os.getpid()
    for _ in range(8):
        cur = parents.get(cur)
        if not cur or cur <= 1:
            break
        out.add(cur)
    return out


def bg_output_facts(cwd, session_id, live_bg):
    """[(id, desc, age_min, size, stale)] for each running background task.

    v15 (operator, 2026-07-31): a session whose only remaining work is waiting on background jobs is in a LEGITIMATE state, but the hook must still know whether those jobs are alive. The harness writes each task's stream to <tmp>/<munged-cwd>/<session>/tasks/<id>.output; the mtime of that file is direct evidence of progress no self-report can fake. age is minutes since the last
    write (None when the file does not exist, e.g. a teammate agent that reports only at completion); stale is True when the file exists and has not grown for BG_STALE_MIN minutes.
    """
    base = os.environ.get("WORKLIST_BG_OUTPUT_DIR")
    if not base:
        munged = re.sub(r"[^A-Za-z0-9]", "-", str(cwd or ""))
        # The harness scratch root is <tmp>/claude-<uid>/ on this platform, not <tmp>/ itself; the plain-gettempdir form is kept as a fallback
        # for setups where TMPDIR already points inside the scratch root.
        # Found live on the check-in's FIRST real firing: a shell task with a growing output stream read as "no output stream yet" because the derivation missed the claude-<uid> segment.
        tails = [str(session_id or ""), "tasks"]
        candidates = [
            os.path.join(tempfile.gettempdir(), "claude-%d" % os.getuid(), munged, *tails),
            os.path.join(tempfile.gettempdir(), munged, *tails),
        ]
        base = next((c for c in candidates if os.path.isdir(c)), candidates[0])
    rows: list[tuple[Any, ...]] = []
    for b in live_bg or []:
        tid = str(b.get("id") or "?")
        desc = (b.get("description") or b.get("command") or "")[:70]
        if b.get("type") == "workflow":
            wf = workflow_stream(cwd, session_id, b.get("name"))
            if wf is not None:
                age, size = wf
                rows.append((tid, desc, int(age), size, age >= BG_STALE_MIN))
                continue
        p = os.path.join(base, tid + ".output")
        if not os.path.exists(p) and not os.environ.get("WORKLIST_BG_OUTPUT_DIR"):
            p = sibling_session_output(base, tid) or p
        try:
            st = os.stat(p)
            age = (time.time() - st.st_mtime) / 60.0
            rows.append((tid, desc, int(age), st.st_size, age >= BG_STALE_MIN))
        except OSError:
            rows.append((tid, desc, None, 0, False))
    return rows


def sibling_session_output(session_tasks_dir, task_id):
    """`<task_id>.output` under ANOTHER session directory of the same project, or None.

    A conversation continued after a compaction keeps CLAUDE_CODE_SESSION_ID (the id the worklist knows it by) while the harness writes its new tasks under the continuation's own session directory. Seen live 2026-10-06: env d778be9d, streams under 455e9445/tasks/, so every running task read as "no output stream" and four live agents were reported POSSIBLY STUCK. Task ids are random and unique per spawn, so a match in a sibling directory is that task's own stream, not a neighbour's.
    """
    project_dir = os.path.dirname(os.path.dirname(session_tasks_dir))
    try:
        sessions = os.listdir(project_dir)
    except OSError:
        return None
    for s in sessions:
        cand = os.path.join(project_dir, s, "tasks", task_id + ".output")
        if os.path.exists(cand):
            return cand
    return None


def workflow_stream(cwd, session_id, name):
    """(age_min, total_bytes) of a RUNNING workflow's agent transcripts, or None when its run directory cannot be found.

    A workflow task's own `<id>.output` stays empty until the workflow returns, so reading it made every live workflow look POSSIBLY STUCK (2026-09-24: wf_887c90a5-909 read 27 minutes quiet while three of its agents wrote to their transcripts that minute). The event row carries the workflow's `name`, and each run persists its script as `workflows/scripts/<name>-<runId>.js`; the run's agents write under `subagents/workflows/<runId>/`. The newest such script names the run.
    """
    import wl_roster as R

    if not name:
        return None
    sub = R.session_subagents_dir(cwd, session_id)
    if sub is None:
        return None
    scripts = sorted(
        (sub.parent / "workflows" / "scripts").glob("%s-wf_*.js" % name),
        key=lambda q: q.stat().st_mtime,
    )
    if not scripts:
        return None
    run_id = scripts[-1].stem[len(name) + 1 :]
    run_dir = sub / "workflows" / run_id
    try:
        files = [q for q in run_dir.iterdir() if q.is_file()]
    except OSError:
        return None
    if not files:
        return None
    newest = max(q.stat().st_mtime for q in files)
    return (time.time() - newest) / 60.0, sum(q.stat().st_size for q in files)


BG_STALE_MIN = int(os.environ.get("WORKLIST_BG_STALE_MIN", "15"))
BG_REPORT_MIN = int(os.environ.get("WORKLIST_BG_REPORT_MIN", "15"))


def verify_background(event_bg, table=None, ancestors=None, stream_of=None):
    """{task_id: verdict} for RUNNING background tasks.

    Verdicts: 'confirmed' (a descendant of the harness holds the task's `tasks/<id>.output` as its stdout or stderr, `wl_stucksub.holders`), 'suspect' (a shell task, the OS visible, and no process holds its stream; a child may have reopened its fds, so never "dead"), 'unverifiable' (a teammate or agent task, or no OS view). Only ever ADDS information; existence remains the event's word.

    THE STREAM, NOT THE COMMAND TEXT (operator ruling 2026-12-05). The harness opens each background shell's stream as its fd 1 and fd 2, and every descendant inherits them, so the holder is found exactly; the old match of a quote-free command segment against cmdlines could confirm an unrelated process carrying the same text and missed a shell whose command the eval wrapper rewrote. `stream_of(pid)` is the seam a test plants (default `wl_stucksub.fd_streams`).
    """
    import wl_stucksub

    if table is None:
        table = proc_table()
    if ancestors is None:
        ancestors = harness_ancestors(table)
    held = wl_stucksub.holders(ancestors, table, stream_of) if table and ancestors else None
    out = {}
    for b in event_bg or []:
        tid = str(b.get("id") or "")
        if not tid:
            continue
        if b.get("type") != "shell" or held is None:
            out[tid] = "unverifiable"
            continue
        out[tid] = "confirmed" if held.get(tid) else "suspect"
    return out


TEAMMATE_FRESH_MIN = float(os.environ.get("WORKLIST_TEAMMATE_FRESH_MIN", "15"))


def live_teammate_transcripts(cwd, fresh_min=None, session_id=""):
    """How many in-process teammates have a transcript that is still growing.

    THE ONLY AUTOMATIC LIVENESS SIGNAL THAT EXISTS FOR TEAMMATES, and it exists because `verify_background` cannot help: it returns `unverifiable` for anything whose type is not "shell", and a teammate has no OS process of its own to find. A teammate that is working writes to its transcript; one that stopped does not.

    Deliberately a COUNT and not a mapping. There is no join from a background
    task id to an agent: the task carries only {id, type, status, description},
    the description is the PROMPT truncated to ~50 characters, and that prefix is provably not unique -- measured on a live roster, 10 of 19 teammate tasks collided on it ("You are an Opus writer sub-agent in /home/muh..." matched five different agents). The disambiguating text is exactly what the truncation removes, so no amount of care recovers it.

    Reads the filesystem, never the session's memory, so it is unaffected by a compaction -- which is the case this exists for.
    """
    import wl_report as RPT

    fresh_min = TEAMMATE_FRESH_MIN if fresh_min is None else fresh_min
    root = C.project_root(C.project_start({"cwd": cwd}))
    projs = [p for p in C.projects_dirs(root, base=RPT._projects_dir()) if p.is_dir()]
    if not projs:
        return None  # cannot tell: NOT the same as zero, and callers must differ
    # SCOPED TO THE CALLING SESSION. It previously globbed `*/subagents/*` -- every session directory under the project -- so ANY unrelated session with a teammate transcript touched in the last fresh_min made `fresh > 0` here,
    # for a session whose own roster might be 100% phantom. That silently
    # defeated the certainty branch in prune_background (fresh == 0 is what
    # licenses the auto-reap) in exactly the situation it was built for: a session resumed after compaction, which is when OTHER sessions are most likely to be active in the same tree. It also deflated the `unknown` overclaim count reported to the operator. This tree runs concurrent sessions as a matter of course, so the collision was routine, not exotic.
    # One session writes under ONE of the transcript directories (the main checkout's, or the landing tree's for a landing session), so the scope is whichever holds its directory.
    scopes = [p / session_id / "subagents" for p in projs] if session_id else []
    scopes = [sc for sc in scopes if sc.is_dir()]
    if session_id and not scopes:
        # FAIL TO "CANNOT TELL", NEVER TO ZERO. Zero is the value that licenses reaping the whole teammate roster, so a session id that does not resolve to a directory (a prefix instead of a full uuid, a store not yet created) must not be read as "no teammates are alive".
        return None
    if session_id:
        metas = [m for sc in scopes for m in sc.glob("*.meta.json")]
    else:
        metas = [m for p in projs for m in p.glob("*/subagents/*.meta.json")]
    now, fresh = time.time(), 0
    for meta in metas:
        try:
            info = json.loads(meta.read_text(encoding="utf-8", errors="replace"))
        except (OSError, ValueError):
            continue
        if not isinstance(info, dict) or info.get("taskKind") != "in_process_teammate":
            continue
        jsonl = meta.with_name(meta.name[: -len(".meta.json")] + ".jsonl")
        try:
            if (now - jsonl.stat().st_mtime) / 60.0 <= fresh_min:
                fresh += 1
        except OSError:
            continue
    return fresh


def live_worker_ids(event, live_bg, cwd, session_id, problems=None):
    """Every worker id that is live this stop: the running background tasks, PLUS each agent waiting on a shell it armed (`wl_roster.shell_waiters`), minus a waiter `wl_stuckshell` calls stuck (its final report captured, or its shell past STUCK_SHELL_MIN; agent/plans/PLAN-writers-now-cadence.md WN4).

    A waiter ended its turn, so the event lists only its shell and calls the agent completed; the harness resumes it when that shell exits. Before 2026-09-24 (agent/plans/PLAN-stop-hook-continuity.md P1.8) an expired lease on a waiter therefore failed closed into an open item, and the stuck detector did not count the lease as supervision, while the roster called the same agent live."""
    import wl_roster as R

    ids = {str(b.get("id") or "") for b in live_bg or [] if isinstance(b, dict)}
    try:
        running = [
            b
            for b in (event.get("background_tasks") or [])
            if isinstance(b, dict) and b.get("status") == "running"
        ]
        metas = R.load_metas(R.session_subagents_dir(cwd, session_id))
        ids |= set(
            R.shell_waiters(
                running,
                metas,
                None,
                C.project_start({"cwd": cwd}),
                lead=event.get("transcript_path"),
            )
        )
    except Exception as exc:
        # The shell waiters are missing from `ids`. A caller that passes `problems` collects the failure; one that does not (the Stop hook's own call) gets it on stderr, never silence (review 91ecf84b.1).
        note = "shell waiters: %s: %s" % (type(exc).__name__, exc)
        if problems is not None:
            problems.append(note)
        else:
            print("wl_liveness: %s" % note, file=sys.stderr)
    ids.discard("")
    return ids


def all_waits_live(live_bg, verdicts, fresh_mates, facts=None):
    """True only when EVERY running background task carries a POSITIVE automatic liveness answer.

    This is the predicate that lets the pure-wait check-in stand down (plan stop-hook-overhaul section 1.3). The check-in exists to learn whether a worker is still alive; where the hook can already answer that itself, a demand to confirm it buys nothing but ritual. One answer per task shape:

    - `shell`: `verify_background` CONFIRMED the OS process (its exit is the harness notification). `suspect` and `unverifiable` answer nothing.
    - `subagent`: the harness's `tasks/<id>.output` is a symlink to `subagents/agent-<id>.jsonl`, so the task id JOINS to its own transcript and `bg_output_facts` (`facts`) already carries its age. Answered when that stream exists and is not stale (BG_STALE_MIN). These metas carry no `taskKind`, so `live_teammate_transcripts` never counts them; measured 2026-09-24, 0 of 306 metas in a live session did.
    - `workflow`: the same answer through `workflow_stream`, which `bg_output_facts` already folded into `facts`.
    - `teammate`: counted, because a teammate has no such join (see `live_teammate_transcripts`). Covered only when the fresh-transcript count reaches the claimed count; `None` (store unreadable) is "cannot tell".

    Any other task type has no automatic answer. An empty roster is not a live wait.
    """
    bg = [b for b in live_bg or [] if isinstance(b, dict)]
    if not bg:
        return False
    streams = {str(tid): (age, stale) for tid, _desc, age, _size, stale in facts or []}
    mates = 0
    for b in bg:
        kind, tid = b.get("type"), str(b.get("id") or "")
        if kind == "teammate":
            mates += 1
        elif kind in ("subagent", "workflow"):
            # A WORKFLOW is answered the same way since 2026-09-24 (agent/plans/PLAN-stop-hook-continuity.md P1.6): `bg_output_facts` has already read its agents' transcripts through `workflow_stream`, so a fresh stream is the same positive answer a subagent's is. Before, any workflow made the wait "unanswered" and the 15-minute check-in fired on a healthy, streaming one.
            age, stale = streams.get(tid, (None, True))
            if age is None or stale:
                return False
        elif kind != "shell" or (verdicts or {}).get(tid) != "confirmed":
            return False
    return mates == 0 or (fresh_mates is not None and fresh_mates >= mates)


# ---- teammate idle detection ------------------------------------------------

# Stop reasons that mean the model ENDED ITS TURN rather than paused inside one. `tool_use` is deliberately absent: that is the mid-turn reason.
IDLE_STOP_REASONS = frozenset({"end_turn", "stop_sequence", "max_tokens"})

# How far back to read for the last parseable record. A teammate transcript's final record is small, but a single record can be large (a pasted file, a long tool result), so this is generous rather than tight.
TEAMMATE_TAIL_BYTES = int(os.environ.get("WORKLIST_TEAMMATE_TAIL_BYTES", "262144"))

# Minutes a PROVEN-idle worker must stay quiet before the ladder escalates from reporting to blocking. Operator-set, 2026-08-23; the plan proposed 15 and the operator confirmed it. The report itself is non-blocking and fires on the FIRST stop the worker is idle, so this only governs the escalation.
WORKER_IDLE_BLOCK_MIN = int(os.environ.get("WORKER_IDLE_BLOCK_MIN", "15"))

# How far a transcript's mtime may sit AFTER a recorded idle edge and still count as "nothing was written since". Two different clocks-of-record are being compared (the hook's time.time() against a filesystem mtime); the measured delta on a genuinely idle agent was -0.1s, and a resume writes a whole turn.
IDLE_EDGE_EPSILON_S = float(os.environ.get("WORKLIST_IDLE_EDGE_EPSILON_S", "2"))


def _named_metas(scopes):
    """{agent name: [its meta files]} over the `subagents` directories `scopes`, in directory order. Read once per run: one stop looked up each teammate by reading every meta again."""
    import wl_roster

    out: dict[str, list] = {}
    for scope in scopes:
        for aid, row in wl_roster.metas_view(scope).items():
            # The scope's own agents only: a workflow's agents sit below it and are never leased by name.
            if row["name"] and row["jsonl"].parent == scope:
                out.setdefault(row["name"], []).append(scope / ("agent-%s.meta.json" % aid))
    return out


def _teammate_meta(cwd, session_id, name):
    """Resolve a teammate NAME to (jsonl path, agent id), or (None, None).

    THE JOIN THAT `live_teammate_transcripts` SAYS DOES NOT EXIST -- and its docstring is right about the case it describes and wrong as a general claim. There is no join from a BACKGROUND TASK to an agent, because the task's only human-readable field is the prompt truncated to ~50 characters and that prefix provably collides. But a NAMED teammate is a different object: the harness
    writes `subagents/agent-a<hex>.meta.json` carrying `"name"` verbatim, and that is the same string a `--lease` records as `worker:<name>`. Measured on this machine: 970 of 2260 meta files carry a name, every one of them `taskKind: in_process_teammate`.

    On collision (a name reused across spawns) take the NEWEST sibling .jsonl by mtime. That is the only defensible choice: the lease names a worker that is supposed to be current, and an older transcript would answer about a dead predecessor -- reporting idle for a name whose live agent is working, which is the one direction this design refuses to fail in.
    """
    import wl_report as RPT

    if not name:
        return None, None
    if not session_id:
        return None, None
    root = C.project_root(C.project_start({"cwd": cwd}))
    projs = C.projects_dirs(root, base=RPT._projects_dir())
    scopes = [
        p / session_id / "subagents" for p in projs if (p / session_id / "subagents").is_dir()
    ]
    if not scopes:
        return None, None
    best, best_mtime, best_id = None, -1.0, None
    named = C.memoized(("named-metas", *map(str, scopes)), lambda: _named_metas(scopes))
    for meta in named.get(name, ()):
        jsonl = meta.with_name(meta.name[: -len(".meta.json")] + ".jsonl")
        try:
            mtime = jsonl.stat().st_mtime
        except OSError:
            continue
        if mtime > best_mtime:
            best, best_mtime, best_id = jsonl, mtime, meta.name[len("agent-") : -len(".meta.json")]
    return best, best_id


def _last_record(jsonl, tail_bytes=None):
    """The last parseable JSON object in a .jsonl, or None.

    Reads a bounded TAIL rather than the file: a teammate transcript reaches tens of megabytes and the Stop hook runs on every turn. Scans upward from the end because the last line can be a partial write -- the harness appends
    while this reads, and a half-flushed final line must not be read as "no
    parseable record" (which would report `unverifiable` for a live agent).
    """
    tail_bytes = TEAMMATE_TAIL_BYTES if tail_bytes is None else tail_bytes
    try:
        size = jsonl.stat().st_size
        with jsonl.open("rb") as fh:
            if size > tail_bytes:
                fh.seek(size - tail_bytes)
                fh.readline()  # discard the partial line the seek landed inside
            blob = fh.read()
    except OSError:
        return None
    for raw in reversed(blob.decode("utf-8", errors="replace").splitlines()):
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


def _record_is_idle(rec):
    """Does this record say the agent ENDED ITS TURN?

    THE FAILURE DIRECTION IS THE WHOLE DESIGN. A false `working` is the status quo -- exactly what happens today, and nothing regresses. A false `idle` would be NEW harm: it is the claim that licenses a blocking rung. So every ambiguous shape falls through to not-idle:

      - `type` other than "assistant"          -> a user/tool_result record, mid-turn
      - `stop_reason: None`                    -> streaming partial. 410 of 701
                                                  assistant records in the live
                                                  sample look like this.
      - a `tool_use` block in the content      -> the turn continues into a tool
                                                  call regardless of stop_reason
    """
    if not isinstance(rec, dict) or rec.get("type") != "assistant":
        return False
    msg = rec.get("message")
    if not isinstance(msg, dict) or msg.get("stop_reason") not in IDLE_STOP_REASONS:
        return False
    content = msg.get("content")
    if isinstance(content, list):
        for block in content:
            if isinstance(block, dict) and block.get("type") == "tool_use":
                return False
    return True


def teammate_state(cwd, session_id, name, now=None):
    """(verdict, quiet_min, last_ts, agent_id) for a NAME-leased teammate.

    THE BLINDNESS THIS CLOSES. `ladder()` computes
    `gone = wid and wid not in now_bg and rec.get("worker_verified")`, and
    `worker_verified` is set only when the worker id appears in the harness's running list. A NAME never appears there, so for a name-leased teammate `gone` is unreachable BY CONSTRUCTION and the item falls through to the raw 45/90/120 age ladder. Four items once sat `[>]` on a stopped worker for 3.5 hours, their leases running 110 minutes past the point the work was done and the
    report filed.

    `gone` is NOT loosened here -- it was deliberately tightened after a false death, and loosening it would re-open that. This adds a verdict that is POSITIVELY PROVEN from a record the agent wrote about ITSELF, rather than inferred from absence:

      idle          last record ended the turn. Positively proven not working.
      working       mid-turn, and quiet for less than BG_STALE_MIN.
      stalled       mid-turn, and quiet for BG_STALE_MIN or more. SUSPECT --
                    reported in those words, never as dead or gone.
      unverifiable  no meta matched, unreadable, or no parseable record.
                    UNCHANGED, and never reported as death.

    `idle` IS NOT A DEATH CLAIM. It says the worker finished its turn, which is true whether it is resumable or terminated. This reads a LEVEL, not a transition, so a teammate that resumes flips straight back to `working` on the next stop -- which one proved in live use by resuming 11 minutes later.

    THE SIDECAR (see the plan's 2026-08-23 addendum) only sharpens `quiet_min`. A `TeammateIdle` hook records the exact moment a teammate went idle, which an mtime can only lower-bound. It CANNOT manufacture the verdict: there is no un-idle event, so a journal read alone would report idle forever once written, and the transcript is what sees the resume. Where the two disagree the
    transcript wins toward `working`.
    """
    now = time.time() if now is None else now
    jsonl, agent_id = _teammate_meta(cwd, session_id, name)
    if jsonl is None:
        return "unverifiable", None, None, None
    try:
        last_ts = jsonl.stat().st_mtime
    except OSError:
        return "unverifiable", None, None, agent_id
    rec = _last_record(jsonl)
    if rec is None:
        return "unverifiable", None, last_ts, agent_id
    quiet_min = max(0.0, (now - last_ts) / 60.0)
    if _record_is_idle(rec):
        edge = idle_edge(cwd, session_id, name)
        if edge is not None:
            # The hook stamped the edge itself, so prefer it unconditionally.
            #
            # AN EARLIER VERSION GUARDED THIS WITH `edge >= last_ts` AND THAT WAS
            # BACKWARDS -- caught by Control 6c. The edge is normally OLDER than the mtime (the file gets touched after the turn ends), so that guard discarded the edge in exactly the case the sidecar exists
            # for, silently falling back to the mtime it was meant to sharpen.
            #
            # No staleness guard is needed and one would be wrong. `idle_edge` returns the NEWEST edge for this name, so a superseded edge from a previous idle->resume->idle cycle cannot be returned once the hook fires again. And if the hook never fires again, the teammate is either still idle (the old edge is the correct answer) or it resumed -- in which case the transcript reads
            # mid-turn and this branch is never reached at all.
            quiet_min, last_ts = max(0.0, (now - edge) / 60.0), edge
        return "idle", quiet_min, last_ts, agent_id
    # THE TRANSCRIPT CANNOT ALWAYS SEE THE END OF A TURN, and a live probe is what proved it (2026-08-23, agent `idle-probe3`). Its final record was `assistant / stop_reason: None / ['text']` -- a streaming partial, which this classifier deliberately calls `working` because 410 of 701 assistant records in the sample look like that mid-turn. The agent had FINISHED. Its transcript
    # would have said `working` forever, which is the very blindness this whole item exists to remove, wearing a safer-looking hat.
    #
    # The journal resolves it, and NOT as a guess: `TeammateIdle` is the harness stating the teammate went idle, self-recorded, which is strictly stronger evidence than a tail read. The resume case is what makes it safe to trust -- a teammate that resumes WRITES, so its transcript mtime moves past the edge. So the edge decides only while nothing has been written after it.
    #
    # EPSILON, not equality: the two stamps come from different clocks-of-record (the hook's `time.time()` and the filesystem's mtime) and the observed delta on a genuinely-idle agent was -0.1s. A resume is a whole turn of writing, orders of magnitude past this.
    edge = idle_edge(cwd, session_id, name)
    if edge is not None and last_ts <= edge + IDLE_EDGE_EPSILON_S:
        return "idle", max(0.0, (now - edge) / 60.0), edge, agent_id
    return ("working" if quiet_min < BG_STALE_MIN else "stalled"), quiet_min, last_ts, agent_id


def idle_edge(cwd, session_id, name):
    """Epoch seconds of the newest recorded TeammateIdle edge for `name`, or None.

    Absence is NOT a signal. It means the hook has not fired for this teammate -- which is indistinguishable from a teammate that never went idle, and may simply mean `TeammateIdle` does not fire for this class of agent in this harness at all (unobserved as of 2026-08-23). Reading absence as evidence is the exact `ListAgents` error this whole item exists to replace, so the caller
    degrades to the transcript rather than changing its verdict.
    """
    import wl_store as S

    start = C.project_start({"cwd": cwd})
    try:
        path = S.teammate_idle_path(C.worklist_for(start))
    except (OSError, AttributeError):
        return None
    newest = None
    try:
        with path.open("r", encoding="utf-8", errors="replace") as fh:
            for raw in fh:
                line = raw.strip()
                if not line:
                    continue
                try:
                    rec = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(rec, dict) or rec.get("name") != name:
                    continue
                if session_id and rec.get("session") and rec["session"] != session_id:
                    continue
                at = rec.get("at")
                if isinstance(at, (int, float)) and (newest is None or at > newest):
                    newest = float(at)
    except OSError:
        return None
    return newest


def reaped_path(worklist, session_id):
    return worklist.with_suffix(".reaped-%s" % (session_id or "unknown")[:8])


def read_reaped(worklist, session_id):
    """Task ids this session has declared dead. Append-only, one id per line."""
    try:
        return {
            ln.strip()
            for ln in reaped_path(worklist, session_id)
            .read_text(encoding="utf-8", errors="replace")
            .splitlines()
            if ln.strip()
        }
    except OSError:
        return set()


def prune_background(event_bg, worklist, session_id, cwd):
    """(live, dropped, unknown) -- the roster with provably-dead entries removed.

    TWO MECHANISMS, and the split is the whole safety argument.

    AUTOMATIC, and only where it is a CERTAINTY: when NOT ONE teammate transcript is fresh, every teammate task in the roster is dead, whatever its id. No join is needed to know that, and nothing live can be hidden by it -- if even one teammate were working, its transcript would be growing and this branch would not be taken. This is the compaction case: a session reopened hours
    later inherits a roster of twenty and none of them exist.

    MANUAL for the in-between. With some transcripts fresh but fewer than the roster claims, at least (claimed - fresh) are dead and NOTHING CAN SAY WHICH. Guessing there would mean dropping a live worker's supervision, which is worse than a stale entry, so those are KEPT and reported as `unknown` -- and the session can retire specific ids by hand with `worklist.py --reap`.
    """
    bg = [b for b in (event_bg or []) if isinstance(b, dict)]
    reaped = read_reaped(worklist, session_id)
    bg = [b for b in bg if str(b.get("id") or "") not in reaped]
    mates = [b for b in bg if b.get("type") == "teammate"]
    if not mates:
        return bg, [], 0
    fresh = live_teammate_transcripts(cwd, session_id=session_id)
    if fresh is None:
        return bg, [], 0  # cannot see the store: claim nothing, change nothing
    if fresh == 0:
        return [b for b in bg if b.get("type") != "teammate"], mates, 0
    unknown = max(0, len(mates) - fresh)
    return bg, [], unknown


def output_quiet_min(session_id, task_id):
    """Minutes since the task's output file (or its symlink target, the subagent transcript) last grew, or None if unreadable. The freshest signal wins; a symlink whose target moved is read through."""
    if not session_id or not task_id:
        return None
    scratch_roots = []
    tmp = os.environ.get("TMPDIR", "/tmp")
    # The observed layout: $TMPDIR/claude-<uid>/<proj-slug>/<session-id>/tasks/<id>.output
    try:
        uid = os.getuid()
    except AttributeError:
        uid = ""
    base = os.path.join(tmp, "claude-%s" % uid)
    if os.path.isdir(base):
        scratch_roots.append(base)
    newest = None
    for root in scratch_roots:
        try:
            for proj in os.listdir(root):
                p = os.path.join(root, proj, session_id, "tasks", task_id + ".output")
                if not os.path.exists(p):
                    p = (
                        sibling_session_output(
                            os.path.join(root, proj, session_id, "tasks"), task_id
                        )
                        or p
                    )
                try:
                    mtime = os.stat(p).st_mtime  # stat() follows symlinks
                except OSError:
                    continue
                if newest is None or mtime > newest:
                    newest = mtime
        except OSError:
            continue
    if newest is None:
        return None
    return (time.time() - newest) / 60.0


ROSTER_MAX = int(os.environ.get("WORKLIST_ROSTER_MAX", "6"))


def worker_facts(event, session_id):
    """One human line per RUNNING background task, with everything the OS could add. This is the raw material for the ladder messages: facts, not verdicts, in the submodule_pointer_moves handover style.

    CAPPED since v19, and the cap is ordered by usefulness rather than by arrival. A session running ~48 agents printed ~48 lines into EVERY ladder message and every bg-report, which is a context bill charged on the stop that can least afford it -- and the rows that matter are always the few that are suspect, quiet, or gone, never the forty that are streaming normally. So:
    actionable rows first and in full, ordinary ones only until the budget runs out, then ONE counted summary line.

    The summary line is not decoration. A silent truncation reads as "that is everything", which is the failure this file's own doctrine names; the count is what keeps a capped list honest."""
    live_bg = [b for b in (event.get("background_tasks") or []) if b.get("status") == "running"]
    verdicts = verify_background(live_bg)
    hot, cold = [], []
    for b in live_bg:
        tid = str(b.get("id") or "?")
        v = verdicts.get(tid, "unverifiable")
        # The PARAMETER, not a second read of the event. Both carry the same value today (wl_checks.py:1471 derives it from this very event), but one source at the call boundary cannot drift from the other.
        quiet = output_quiet_min(session_id, tid)
        if b.get("type") == "workflow":
            wf = workflow_stream(event.get("cwd") or "", session_id, b.get("name"))
            if wf is not None:
                quiet = int(wf[0])
        if v == "confirmed":
            osword = "OS process confirmed"
        elif v == "suspect":
            osword = "SUSPECT: the harness lists it as running but no process holds its output stream (it may have just finished; check its output)"
        else:
            osword = "no OS-level check possible for this task type"
        line = "%s (%s) %s; %s%s" % (
            tid,
            b.get("type") or "?",
            (b.get("description") or "")[:60],
            osword,
            "" if quiet is None else "; output quiet %dm" % quiet,
        )
        # Actionable = the OS is unsure, or the worker has gone quiet. Those are
        # the rows a reader can act on; the rest are noise at scale.
        actionable = v == "suspect" or (quiet is not None and quiet >= BG_STALE_MIN)
        (hot if actionable else cold).append(line)

    rows = hot + cold[: max(0, ROSTER_MAX - len(hot))]
    hidden = len(hot) + len(cold) - len(rows)
    if hidden > 0:
        rows.append(
            "+ %d other worker(s) not shown, all OS-confirmed or streaming; "
            "raise WORKLIST_ROSTER_MAX to see them" % hidden
        )
    return rows, verdicts


# ---- the ladder -------------------------------------------------------------


def _age_min(stamp):
    a = C.stamp_age_min(stamp)
    return a if a is not None else 0.0


def _arm_covers(rec, armed_blocks=True):
    """True when the item carries an arm (with an `aid`) that covers it right now. `armed_blocks` is whether `armed-action-due` blocks at this stop's effort level: a fired arm covers only then, the same reading the roster takes. A wl_armed that is not installed (ModuleNotFoundError on that module) covers nothing; any other import failure is a defect and propagates."""
    arm = rec.get("arm")
    if not isinstance(arm, dict) or not arm.get("aid"):
        return False
    import datetime

    try:
        import wl_armed as A
    except ModuleNotFoundError as exc:
        if exc.name != "wl_armed":
            raise
        return False
    # An error inside covers() is a defect to surface, not a reason to read the arm as not covering (swallowed-failures gate).
    return A.covers(arm, datetime.datetime.now(datetime.UTC), armed_blocks)


def ladder(fold, session_id, event, state_doc, armed_blocks=True, shell_work=None):
    """(pings, investigates, resolves, gones, idles, doc_changed).

    `gones` is kept apart from `investigates` because a verifiably dead worker needs a different remedy than a merely quiet one; see the gone branch.

    Subjects: my fresh [>] items (age = minutes since their last store
    event) and my in_progress harness tasks (age = minutes since the status
    was first seen by this session, tracked in the state doc). A [>] whose declared worker: id is no longer listed by the harness enters investigate immediately, whatever its age -- that is the "ongoing with no worker to trace" gap this exists to catch.

    Once-per-rung: fired rungs are recorded against the stamp they fired at;
    the same rung re-fires only after the item's stamp moves (which also resets its age, so in practice it fires once per generation).
    """
    now_bg = {
        str(b.get("id") or ""): b
        for b in (event.get("background_tasks") or [])
        if b.get("status") == "running"
    }
    tasks_seen = state_doc.setdefault("tasks_seen", {})
    fired = state_doc.setdefault("ladder", {})
    changed = False

    # PARALLEL-WRITER ROSTER: a lease on a KNOWN SUBAGENT (a meta exists in this session) belongs to wl_roster, whose 20-minute status ping and lineage-aware dead check replace this ladder for it. Nesting the two was rejected in the plan: the same item would be reported at 45, blocked at 90 and at 120 on top of the ping, and the `gone` branch below would keep accusing a parent whose
    # child is still working (plan F4). Shell workers, teammates leased by name and harness tasks stay here, because the roster cannot read their clocks. A roster that cannot be imported or cannot see the store skips nothing.
    try:
        import wl_roster

        roster_ids = wl_roster.known_subagent_ids(event.get("cwd") or "", session_id)
        queue_w = wl_roster.QUEUE_WORKER
    except Exception:
        roster_ids = set()
        queue_w = "queue"

    running = [b for b in (event.get("background_tasks") or []) if b.get("status") == "running"]
    lead_live = bool(running) and wl_leasehelp.lead_covered(running, verify_background(running))
    subjects = []  # (key, label, age_min, stampkey, gone_worker)
    for rec in fold.items:
        if rec["state"] != ">" or not C.owned_by_me(rec["owner"], session_id):
            continue
        if C.lease_state(rec["line"]) != "fresh":
            continue  # expired leases are open items already
        # AN ARMED HOLD IS NOT A QUIET WORKER (agent/plans/PLAN-armed-actions.md Design 6): while the item's arm covers it, the arm's own check owns the nag, so no rung fires.
        if _arm_covers(rec, armed_blocks):
            continue
        wm = C.WORKER.search(rec["line"])
        wid = rec.get("worker") or (wm.group(1) if wm else "")
        # A QUEUE LEASE IS NOT A WORKER THAT CAN GO QUIET (agent/plans/PLAN-stop-hook-cap-saturated-wait.md step 1). Nothing runs it: it waits behind a live plan's mutex or Owns, which wl_roster reports (`queue-slot` names it once the holder finishes), and its own lease expiry fails it closed into an open item. On the age ladder it read as "unverifiable" and was ordered to be investigated every 90 minutes while it waited.
        if wid and (wid in roster_ids or wid == queue_w):
            continue
        # A LAND PLACEHOLDER IS NOT A DEAD WORKER (wl_reportfold, rail 2). `land:<lease>` names a finished writer's unlanded lease, not a process: nothing can go quiet, and the lead's `worktree land` is what moves it. Its own expiry fails it closed into an open item.
        if wl_leasehelp.is_land_worker(rec.get("worker") or wid):
            continue
        # GONE means DROPPED, not merely unconfirmable. A worker only counts as gone if the harness could see it when the lease was taken and cannot see it now. An Agent leased by NAME never appears in a background-task list at all, and reporting that as "finished or stopped" sent this session chasing a worker that was actively writing files. Unverifiable workers fall through to
        # the age ladder, which catches a real stall without inventing a death.
        gone = bool(wid) and wid not in now_bg and bool(rec.get("worker_verified"))
        # worker:lead IS NO HARNESS TASK, so absence from the list proves nothing. It is live exactly while `wl_leasehelp.lead_covered` holds over `running`, the one rule the classifier and the roster read: a live background task will wake the lead, and the wake timer counts because it is itself a background shell task in the event's list (`wl_wake.split_wakers` splits it from that same list); a shell no process holds the stream of reads `suspect` and covers nothing, and with nothing live the lead stays gone.
        if wid == wl_leasehelp.LEAD_WORKER and gone and lead_live:
            gone = False
        subjects.append(
            (
                "item:" + rec["id"],
                # THE ID LEADS: the ping's own remedy is `--update <me> <id>`, and a rendered line carries no id (agent/plans/PLAN-stop-hook-retro-20260924.md R.9, whose digest line names the quiet subjects by it).
                "#%s %s" % (rec["id"], rec["line"][:110]),
                _age_min(rec.get("upd", "")),
                rec.get("upd", ""),
                gone,
                wid,
            )
        )
    for tid, (status, subject) in sorted(
        C.task_statuses(event.get("session_id", ""), event.get("transcript_path")).items()
    ):
        prev = tasks_seen.get(tid)
        if prev is None or prev.get("status") != status:
            tasks_seen[tid] = {"status": status, "since": C.stamp_now()}
            changed = True
            prev = tasks_seen[tid]
        if status == "in_progress":
            subjects.append(
                (
                    "task:" + tid,
                    "task #%s %s" % (tid, subject),
                    _age_min(prev.get("since", "")),
                    prev.get("since", ""),
                    False,
                    "",
                )
            )

    pings, investigates, resolves, gones, idles = [], [], [], [], []
    # A RUNNING SHELL DOING REAL WORK IS NOT A STALL (the wl_bgsweep live-work rule, the sibling of the stuck-shell owned-work guard). An item leased to a shell the harness lists as running, with a descendant process doing real work, stays at the ping rung: quiet output is how a long hash verify looks, and the resolve rung's TaskStop remedy would kill it.
    _bg_wids = sorted({wid for _k, _l, _a, _s, _g, wid in subjects if wid and wid in now_bg})
    working = set()
    if _bg_wids:
        try:
            if shell_work is None:
                import wl_stuckshell

                shell_work = wl_stuckshell.shell_work
            working = set(shell_work(_bg_wids) or ())
        except Exception as exc:
            # Fail toward the age ladder (no shell counts as working), and say so: a silent empty set would read as "no shell does real work".
            print(
                "wl_liveness: shell-work read failed (%s: %s); quiet shells stay on the age ladder"
                % (type(exc).__name__, exc),
                file=sys.stderr,
            )
            working = set()
    for key, label, age, stampkey, gone, wid in subjects:
        rung_rec = fired.get(key) or {}

        # The loop variables are bound as DEFAULTS, not closed over. B023 is a false positive at this particular site -- fire_once is only ever called inside the same iteration that defines it, never stored or deferred, so the late-binding bug it warns about cannot happen here. Binding them anyway is free and provably equivalent, and it keeps B023 enabled for the sites where the
        # warning WOULD be real; turning the rule off to clear six known-safe uses is how the next genuine late-binding bug ships unnoticed.
        def fire_once(rung, rung_rec=rung_rec, stampkey=stampkey, key=key):
            nonlocal changed
            if rung_rec.get(rung) == stampkey:
                return False
            rung_rec[rung] = stampkey
            fired[key] = rung_rec
            changed = True
            return True

        if gone:
            # SEPARATE from `investigates` on purpose. Both are 90-minute-rung blocks, but they have DIFFERENT remedies, and merging them meant the caller printed one footer for both: `--update`, which is the one command that cannot resolve a dead worker. It refreshes the text and the liveness clock and leaves the false worker:<id> in place, so the identical complaint fires on the
            # very next stop. Measured, not theorised: it cost a session a full round trip.
            if fire_once("gone"):
                gones.append(
                    "%s   <- its declared worker:%s is NOT in the harness background list any more "
                    "(finished or stopped); read its output, then finish the item, re-delegate with "
                    "a new worker id, or reclassify it" % (label, wid)
                )
            continue
        # THE CASE THAT USED TO FALL THROUGH TO PURE AGE. `gone` above needs `worker_verified`, which a NAME-leased teammate never gets, so a teammate that has verifiably stopped reached here and was treated as merely quiet -- for up to 120 minutes. Ask the teammate's own transcript instead of inferring from absence.
        #
        # Only for a worker the harness cannot see. A wid still in `now_bg` is running by the harness's own account, and second-guessing that from a transcript tail could only ever manufacture a false idle.
        if wid and wid not in now_bg:
            verdict, quiet, _ts, _aid = teammate_state(event.get("cwd") or "", session_id, wid)
            if verdict == "idle":
                # REPORT ON THE FIRST STOP, block only after WORKER_IDLE_BLOCK_MIN. The report is the cheap half and it is what would have saved the 3.5 hours; the block is the escalation for when nobody read it.
                if fire_once("idle") if quiet >= WORKER_IDLE_BLOCK_MIN else True:
                    idles.append(
                        "%s   <- worker:%s has FINISHED ITS TURN (idle %dm, by its own transcript, "
                        "not inferred from silence). It may still be resumable. Read what it left, "
                        "then --tick with evidence, --lease <id> release, or re-lease to a new "
                        "worker; nothing here ticks or unleases on its own" % (label, wid, quiet)
                    )
                continue
            if verdict == "stalled":
                # SUSPECT, and said in those words. Never dead, never gone -- `unverifiable` falls through untouched for the same reason.
                if fire_once("investigate"):
                    investigates.append(
                        "%s   <- worker:%s is mid-turn but has written nothing for %dm; it may be "
                        "on a long tool call or it may be wedged. Check before assuming either"
                        % (label, wid, quiet)
                    )
                continue
        if wid and wid in working:
            if age >= LADDER_PING_MIN:
                pings.append(
                    "%s   (no update for %dm; its shell is doing real work)" % (label, age)
                )
            continue
        if age >= LADDER_RESOLVE_MIN:
            if fire_once("resolve"):
                resolves.append("%s   (no update for %dm)" % (label, age))
        elif age >= LADDER_INVESTIGATE_MIN:
            if fire_once("investigate"):
                investigates.append("%s   (no update for %dm)" % (label, age))
        elif age >= LADDER_PING_MIN:
            pings.append("%s   (no update for %dm)" % (label, age))
    return pings, investigates, resolves, gones, idles, changed
