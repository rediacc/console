"""wl_roster: the parallel-writer roster the Stop hook and the lead session supervise together.

THE ASK (operator, 2026-09-24, quoted in full in agent/plans/PLAN-parallel-writer-roster.md): the Stop hook may skip pushing the lead when the lead is honest about its parallel writers; there must be a limit of 4 writers; a status report older than 20 minutes gets a ping; "there should be no escape hatches."

ONE VERDICT FROM THREE SOURCES THE LEAD CANNOT EDIT. The Stop event (the harness's own running list), the subagent metas and transcripts under the session's `subagents/` directory, and the append-only store. The lead has no way to DECLARE the roster; it can only make the roster true. `roster()` returns the rows and the five defect lists, and a `state`:

  HONEST     no plain open item owned by the session, no defect, and every `[>]` it owns is a
             subagent lease some live agent in its lineage covers, or a live shell lease the OS
             did not flag `suspect`. At least one covered subagent lease is required: an empty
             roster is not a supervised one, and calling it honest would stand the stuck detector
             down for a session that has nothing running at all.
  DISHONEST  at least one defect.
  UNKNOWN    anything the roster cannot judge (a teammate leased by name, a suspect shell, an
             open item, a store it cannot see). UNKNOWN changes nothing: the battery runs as before.

THE PING IS COMPUTED IN EVERY STATE. Honesty only decides whether some pushes are dropped; it never turns enforcement off.

NO ESCAPE HATCHES, and this module is where that is enforced. It reads NO environment variable, and every threshold is a module-level literal. `.ci/policy/worklist-env-registry.json` lists this file under `sealed_modules`, so an environment read added here is CI red that registering the variable cannot clear. Thresholds borrowed from `wl_liveness` would inherit its `WORKLIST_*` overrides, so
the few this module needs are restated here as literals rather than imported: `FINISHED_QUIET_S` stands in for `IDLE_EDGE_EPSILON_S`, and every tail read passes an explicit byte bound instead of `TEAMMATE_TAIL_BYTES`. An override that made no transcript ever "proven finished" would turn every dead lease into a covered one, which is an escape hatch by another name.

WHAT IS AND IS NOT A WRITER. Plan and Explore agents never wrote across 131 transcripts (plan F6), so their type is enough. Every other type is a writer, and so is ANY agent whose transcript shows an edit tool call, whatever its type claims. A reader promoted by evidence is never demoted again, which is the conservative direction for supervision.
"""

import collections.abc
import contextlib
import datetime
import functools
import hashlib
import json
import os
import pathlib
import posixpath
import re
import sys
import tempfile
import time
from typing import Any

import wl_common
import wl_core as C
import wl_leasehelp as LH

# ---- the sealed constants ---------------------------------------------------

# NO WRITER LIMIT (operator ruling #3ca908ee, 2026-11-23; agent/plans/PLAN-unlimited-writers.md): the roster counts writers to supervise them, never to refuse one. The harness's own concurrent-subagent ceiling is the only bound, and file ownership (block_plan_concurrency) still decides who edits what.

# The operator's number. A leased worker whose newest evidence (a transcript write, a tool call in flight, a lease, a --status, its own SendMessage or SubagentStop) is this old is `roster-silent`. Evidence counts as status since 2026-09-24 (operator ruling "Evidence counts as status"), so the separate `roster-status` ping is merged into it.
STATUS_PING_MIN = 20
# A lease on `worker:queue` holds writer work block_plan_concurrency refuses (a live plan's mutex or Owns). It is covered ONLY while such a hold exists; the moment the holder finishes it is a defect naming the item to start, so it can never park work nothing holds.
QUEUE_WORKER = LH.QUEUE_WORKER
# The tool calls that prove an agent writes, whatever its declared type says.
EDIT_TOOLS = frozenset({"Edit", "Write", "MultiEdit", "NotebookEdit"})
# The harness types that never write (plan F6: 0 edit calls in 66 Plan and 65 Explore transcripts). Custom read-only types are ADDED from `.claude/agents/*.md` by `read_only_types`, never subtracted.
READ_ONLY_AGENT_TYPES = frozenset({"Plan", "Explore"})
# The pushes an HONEST roster answers. The ladder keys are deliberately ABSENT, and that is a narrowing of the plan's list rather than an omission: `wl_liveness.ladder` skips every subject whose worker is a known subagent, so a ladder key that reaches the filter is BY CONSTRUCTION about a shell lease, a teammate or a harness task, which the plan says must keep firing. `agent-state`
# is dropped only for its `stale` verdict; the caller enforces that.
ROSTER_SUPPRESSES = frozenset({"bg-report", "stuck", "idle-stall", "solo-grind", "agent-state"})
# The defect keys. `roster-status` was merged into `roster-silent` on 2026-09-24 ("Evidence counts as status"). `roster-concurrency` is the Stop-side backstop of the plan-concurrency spawn guard (agent/plans/PLAN-plan-priority-concurrency.md section 5c): two live writers whose plans already break a mutex or share files.
ROSTER_KEYS = (
    "roster-silent",
    "roster-unleased",
    "roster-dead",
    "queue-slot",
    "roster-concurrency",
)

# THE CONCURRENCY-SATURATED WAIT (agent/plans/PLAN-stop-hook-cap-saturated-wait.md, narrowed to file-clash queues by agent/plans/PLAN-unlimited-writers.md). Its keep-list lives in wl_standdown.CONC_WAIT beside the focus profile that generalises it; the predicate stays here because it needs the roster's queue holds.


def concurrency_wait(verdict, open_items, actionable_tasks):
    """True when every queued item is held by a live plan and this session has nothing it could start.

    `verdict` is this stop's `roster()` result; `open_items` is `classify_items`' open list (a plain `[ ]`, an expired lease, a `worker:lead` lease with nothing live); `actionable_tasks` is the harness tasks the session could do now. Every other disallowed item state surfaces as a KEPT key instead (see wl_standdown.CONC_WAIT), so an exception arrives as one focused block rather than the whole battery.
    """
    if not verdict or verdict.get("blind") or open_items or actionable_tasks:
        return False
    return concurrency_saturated(verdict)


def background_wait(verdict, in_pure_wait, actionable_tasks):
    """True when the session waits only on its own live background work and has nothing it could start, so the work orders stand down under the same CONC_WAIT profile.

    `in_pure_wait` is the hook's pure background wait (live background work that is not the wake timer, no open item, no expired deferral); `actionable_tasks` is the harness tasks the session could do now; `verdict` is this stop's `roster()` result. A blind roster, a queue item ready to start, or any queued item (the concurrency wait's case) keeps the full battery. The FLOOR (ready work with no writer, a dead writer, a red build, the wake timer) still blocks: the stop keeps it for this wait (`wl_checks.wait_keeps`), since the CONC_WAIT profile alone keeps only CORE. A lease deferred behind an open area is reported, not ordered (`wl_checks.worktree_check`), because it lands with that area's repair batch.

    Why (operator, 2026-12-11): during a 90-minute direct repair landing the hook blocked about 15 stops in a row on work orders the landing itself would resolve (writers-now rounds with nothing to staff, the leases deferred behind the area being repaired, a box awaiting a judge), while the pure wait only ever added a check-in.
    """
    if not in_pure_wait or actionable_tasks or not verdict or verdict.get("blind"):
        return False
    # A queued item belongs to the concurrency wait, which knows its holder; the two never overlap.
    return not verdict.get("queue_start") and not int(verdict.get("queued") or 0)


def concurrency_saturated(verdict):
    """True when EVERY queued item is held by a live plan's mutex or Owns (agent/plans/PLAN-plan-priority-concurrency.md section 5c). A queued item that is waiting on a blocker is not held, so one of those keeps the ordinary battery."""
    held = verdict.get("queue_conc_held") or ()
    return (
        bool(held)
        and not verdict.get("queue_start")
        and len(held) == int(verdict.get("queued") or 0)
    )


# How long an agent that ended its turn with a background shell still armed counts as WAITING rather than finished, when no fresh Stop event can confirm the shell. The lease cap: a wait longer than any lease is not supervision the estimate should vouch for.
WAIT_HORIZON_MIN = 120

# A transcript whose last record ended the turn must also have been quiet this long to count as finished; the harness appends the final record and then stops.
FINISHED_QUIET_S = 2
# How far back the last-record probe reads. One record can be large (a pasted file), so generous.
TAIL_BYTES = 262144
# The incremental edit and SendMessage scan reads at most this much of one transcript per stop and resumes from its byte offset on the next, so a 30 MB transcript costs one pass in total rather than one pass per stop.
SCAN_STEP_BYTES = 8 * 1024 * 1024
# `--status` prints at most this much of the worker's last text.
STATUS_TEXT_MAX = 600
# Rows printed in the HONEST summary before a counted remainder line.
SUMMARY_ROWS_MAX = 8
# The directory under the git COMMON dir holding one `RosterCache` file per session, shared by the main checkout and every lease of it.
ROSTER_CACHE_DIR = "rediacc-roster-cache"
# Bumped when the file's shape changes; a file of another schema is read as empty, never migrated.
ROSTER_CACHE_SCHEMA = 2


def queue_order(rec):
    """The queue's AGE term: oldest queue lease first, then id. `roster` ranks by `wl_planorder.item_key` with this as its age (agent/plans/PLAN-plan-priority-concurrency.md section 2: dependencies, operator priority, AI priority, then this), and falls back to it alone when the plans cannot be read."""
    return (_epoch(rec.get("lease_at")) or 0, rec["id"])


def queue_waiting(rec, by_id, _session_id):
    """The skip reason for a queued item still waiting on an open BLOCKED_BY blocker, or "". Only the explicit token counts, never prose (agent/plans/PLAN-stop-hook-retro-20260925.md, Decision 4)."""
    blockers = LH.waiting_on(rec, by_id)
    return "waiting on %s" % ", ".join("#" + b for b in blockers) if blockers else ""


# The reasons a queued item is NOT startable, tried in order; the first non-empty reason wins. Each is `(rec, by_id, session_id) -> reason or ""`. A concurrency hold (agent/plans/PLAN-plan-priority-concurrency.md section 5c) is one more entry, not a new code path: `roster` appends `queue_held_skip(...)`, which needs this stop's live plans.
QUEUE_SKIPS = (queue_waiting,)


def queue_holder_plans(verdict):
    """The plans holding this stop's queue, in first-seen order, parsed from the recorded hold reasons (for the concurrency-saturated wait's allow line)."""
    out: list[str] = []
    for _rid, why in verdict.get("queue_conc_held") or ():
        for plan in re.findall(r"(PLAN-[A-Za-z0-9._-]+\.md) is (?:exclusive|parallel)\b", why):
            if plan not in out:
                out.append(plan)
    return out


def queue_held_skip(live, xinfo, held):
    """The concurrency skip for one stop: a queued item whose writer the plan-concurrency spawn guard would refuse right now (a live exclusive plan, or a live plan owning the same files). Each hold is recorded in `held` ({id: reason}) for queue-slot's "held back" lines and the concurrency-saturated wait. `live` None (the plans could not be read) holds nothing."""
    import wl_planorder as PO

    def skip(rec, _by_id, _session_id):
        got = PO.hold(rec, live, xinfo) if live is not None else None
        if got is None:
            return ""
        held[rec["id"]] = PO.reason(got)
        return "held: " + held[rec["id"]]

    return skip


def queue_pick(queued, by_id, session_id, order_key=None, skips=QUEUE_SKIPS):
    """Which queued items to start now. THE QUEUE IS NOT A FINISHED WORKER.

    With no writer limit (agent/plans/PLAN-unlimited-writers.md) a queue lease exists only for work a `skips` predicate still refuses: a live plan's mutex or Owns, or an open BLOCKED_BY blocker. Every queued item no predicate refuses is named to start; a refused one stays covered, waiting rather than dead or open (R20260925.5, agent/plans/PLAN-stop-hook-retro-20260925.md).

    Returns {"start": [id], "covered": [id], "skipped": [(id, reason)]}, each in queue order.
    """
    order_key = order_key or queue_order
    start: list[str] = []
    covered: list[str] = []
    skipped: list[tuple[str, str]] = []
    for r in sorted(queued, key=order_key):
        reason = next((why for why in (fn(r, by_id, session_id) for fn in skips) if why), "")
        if reason:
            skipped.append((r["id"], reason))
            covered.append(r["id"])
        else:
            start.append(r["id"])
    return {"start": start, "covered": covered, "skipped": skipped}


# ---- locating the session's agents -------------------------------------------


def session_subagents_dir(cwd, session_id):
    """`<projects>/<munged root>/<session>/subagents`, or None when it cannot be located.

    A PREFIX resolves only when exactly one session directory carries it; an ambiguous prefix is "cannot tell", never a guess. A full session id whose directory does not exist yet is a session that has spawned nothing, which is an honest zero and is returned as the (absent) path.
    """
    import wl_report as RPT

    if not session_id:
        return None
    try:
        projs = [
            p
            for p in C.projects_dirs(
                C.project_root(C.project_start({"cwd": cwd})), base=RPT._projects_dir()
            )
            if p.is_dir()
        ]
    except (OSError, ValueError, TypeError, RuntimeError):
        return None
    if not projs:
        return None
    for proj in projs:
        if (proj / session_id).is_dir():
            return proj / session_id / "subagents"
    if len(session_id) >= 36:
        return projs[0] / session_id / "subagents"
    hits = [p for proj in projs for p in proj.glob(session_id + "*") if p.is_dir()]
    if len(hits) != 1:
        return None
    return hits[0] / "subagents"


# {meta path: ((st_mtime_ns, st_size), (agent id, entry) or None)}: one parse per meta file per process. A stop called load_metas seven times over 4,334 metas, about 1 s of reads and JSON (agent/plans/PLAN-tooling-speed.md SP8, measured 2026-11-24); a file whose mtime, size, inode or ctime moved is read again, so a rewritten meta (a resume, a finish) is not served stale. The ctime is the part a same-size rewrite cannot hide: it moves on every write and no utime call can set it back, where mtime and size alone miss a same-size rewrite on a coarse-timestamp filesystem (review 6d74ad12.1).
_META_MEMO: dict[str, Any] = {}


def _pingable_workers(covered):
    """The workers of `covered` ((item, worker, coverer) rows) a status ping can reach: a coverer-less row (None or "") and an armed-action coverer (`ARMED_COVERER`) are skipped, the same test the supervised and verified sets apply (review 11e2a380.1)."""
    return {w for _i, w, c in covered if c and not c.startswith(ARMED_COVERER)}


def load_metas(sub_dir):
    """{agent_id: meta} for every `agent-<id>.meta.json` in the directory, read once per stop and again only when the file's (mtime, size, inode, ctime) moved.

    Each meta carries `type`, `parent` (the `parentAgentId`, or ""), `depth`, `desc`, `name`, the `jsonl` path and `spawned`: the meta file's mtime, which is the agent's last (re)START rather than its first spawn. Measured 2026-09-24: an agent listed in a 07:16Z Stop event carried a meta mtime of 08:05Z, because the harness rewrites the meta when an agent is resumed. That is the right clock for both
    consumers -- the newest (re)started writer is the last row the roster lists, and an agent (re)started after the last Stop event is exactly one that event cannot list.
    """
    return {aid: dict(row) for aid, row in metas_view(sub_dir).items()}


def metas_view(sub_dir):
    """`load_metas` without the copy, for a caller that only looks: one reading per run (`wl_core.run_memo`) of a directory of 18,006 entries that one stop listed 55 times. Neither the map nor a row may be changed."""
    if sub_dir is None:
        return {}
    return C.memoized(("load-metas", str(sub_dir)), lambda: _load_metas(sub_dir))


def _load_metas(sub_dir):
    """`load_metas`, read from disk."""
    out: dict[Any, Any] = {}
    try:
        # WORKFLOW AGENTS TOO (agent/plans/PLAN-stop-hook-continuity.md P1.9): a workflow's agents write under `subagents/workflows/<runId>/`, and a workflow agent that edits is a writer the roster must supervise.
        paths = list(sub_dir.glob("agent-*.meta.json")) + list(
            sub_dir.glob("workflows/*/agent-*.meta.json")
        )
    except OSError:
        return out
    for meta in paths:
        try:
            st = meta.stat()
        except OSError:
            continue
        sig = (st.st_mtime_ns, st.st_size, st.st_ino, st.st_ctime_ns)
        hit = _META_MEMO.get(str(meta))
        if hit is not None and hit[0] == sig:
            if hit[1] is not None:
                out[hit[1][0]] = dict(hit[1][1])
            continue
        try:
            info = json.loads(meta.read_text(encoding="utf-8", errors="replace"))
        except (OSError, ValueError):
            continue
        spawned = st.st_mtime
        if not isinstance(info, dict):
            _META_MEMO[str(meta)] = (sig, None)
            continue
        aid = meta.name[len("agent-") : -len(".meta.json")]
        out[aid] = {
            "type": str(info.get("agentType") or ""),
            "parent": str(info.get("parentAgentId") or ""),
            "depth": info.get("spawnDepth") if isinstance(info.get("spawnDepth"), int) else 1,
            "desc": str(info.get("description") or ""),
            "name": str(info.get("name") or ""),
            "jsonl": meta.with_name("agent-%s.jsonl" % aid),
            "spawned": spawned,
            # The harness records the writer's own tree here when it spawned one; "" is a main-tree writer.
            "worktree": str(info.get("worktreePath") or ""),
            # The harness's own mark, written as an agent ends and gone from the meta it rewrites on a resume.
            "finished": info.get("finished") is True,
        }
        _META_MEMO[str(meta)] = (sig, (aid, dict(out[aid])))
    return out


def children_map(metas):
    kids: dict[Any, Any] = {}
    for aid, m in metas.items():
        if m["parent"]:
            kids.setdefault(m["parent"], []).append(aid)
    return kids


def ancestors(aid, metas):
    """The `parentAgentId` chain upward, nearest first. Bounded, so a cycle cannot hang a stop."""
    out, cur = [], aid
    for _ in range(len(metas) + 1):
        parent = (metas.get(cur) or {}).get("parent") or ""
        if not parent or parent in out or parent == aid:
            break
        out.append(parent)
        cur = parent
    return out


def descendants(aid, kids):
    out, stack = [], list(kids.get(aid, ()))
    while stack:
        nxt = stack.pop()
        if nxt in out or nxt == aid:
            continue
        out.append(nxt)
        stack.extend(kids.get(nxt, ()))
    return out


def read_only_types(root):
    """READ_ONLY_AGENT_TYPES plus every `.claude/agents/*.md` whose `tools:` line names no edit tool.

    An agent definition with NO `tools:` line inherits every tool, so it is a writer. Only ever adds to the literal set.
    """
    out = set(READ_ONLY_AGENT_TYPES)
    try:
        defs = sorted((pathlib.Path(root) / ".claude" / "agents").glob("*.md"))
    except (OSError, TypeError):
        return frozenset(out)
    for path in defs:
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        if not text.startswith("---"):
            continue
        head = text.split("\n---", 1)[0]
        name = re.search(r"(?m)^name:\s*(\S+)", head)
        tools = re.search(r"(?m)^tools:\s*(.*)$", head)
        if not name or not tools:
            continue
        listed = {t for t in re.split(r"[\s,]+", tools.group(1)) if t}
        if listed and not (listed & EDIT_TOOLS):
            out.add(name.group(1))
    return frozenset(out)


# ---- reading a transcript -----------------------------------------------------


def _mtime(path):
    try:
        return path.stat().st_mtime
    except (OSError, AttributeError):
        return None


def _epoch(stamp):
    """Epoch seconds from an ISO8601 stamp (`Z`, fractional seconds, or the store's form), or None."""
    if not stamp:
        return None
    when = C.parse_stamp(str(stamp))
    if when is not None:
        return when.timestamp()
    try:
        return datetime.datetime.fromisoformat(str(stamp)).timestamp()
    except ValueError:
        return None


def last_record(jsonl):
    import wl_liveness as L

    if jsonl is None:
        return None
    return L._last_record(jsonl, tail_bytes=TAIL_BYTES)


def inflight_tool(rec):
    """The tool name when the record is an assistant turn ending in a tool call, else "".

    A worker sitting in a 25-minute gate run writes nothing while it waits, and that is not silence.
    """
    if not isinstance(rec, dict) or rec.get("type") != "assistant":
        return ""
    content = (rec.get("message") or {}).get("content")
    name = ""
    if isinstance(content, list):
        for block in content:
            if isinstance(block, dict) and block.get("type") == "tool_use":
                name = str(block.get("name") or "tool")
    return name


INTERRUPTED_MARK = "[Request interrupted by user"


def interrupted(rec):
    """True when the record is the harness's interrupt marker: the turn was cut and nothing runs after it (a workflow retry writes a NEW transcript)."""
    if not isinstance(rec, dict) or rec.get("type") != "user":
        return False
    content = (rec.get("message") or {}).get("content")
    if isinstance(content, str):
        return content.startswith(INTERRUPTED_MARK)
    if isinstance(content, list):
        return any(
            isinstance(b, dict)
            and b.get("type") == "text"
            and str(b.get("text") or "").startswith(INTERRUPTED_MARK)
            for b in content
        )
    return False


class RosterCache:
    """What one session's transcripts already proved, kept across processes so a hot guard reads only what changed (PR-TASK 79b7e92e, operator 2026-11-24: load 134 on 24 cores).

    MEASURED on the lead session of 2026-11-24 (8,767 roster files, 4.8 GB of subagent transcripts, a 1.9 GB lead transcript): block_commit_of_live_writer_file spent 1.33 s of every `git commit` re-proving 4,472 finished agents finished by reading each tail, and 0.79 s re-parsing live writers' whole transcripts; block_plan_concurrency spent 7.0 s of every spawn re-reading the lead transcript for completion notifications.

    THREE MAPS, each keyed by the transcript's path:
      `finished`   [inode, size, mtime_ns, offset] at which `proven_finished` said a DURABLE True (`_finished_verdict`), the offset being where the transcript's final line starts. Only that is kept: a True resting on the transcript and the clock stays True while the bytes do not move, since the clock only advances; a False can turn True with time alone, and a True resting on a teammate's idle edge rests on a file outside the transcript. A transcript that grew, shrank or was replaced has a new signature and is judged again, so a resumed agent is never served a stale "finished".
                   THE ENTRY IS A HINT, NEVER A VERDICT (review 05db4e68.1). The file sits under the git common dir, where any Bash-capable agent can write it, so an entry that alone said "finished" would let a live writer mark itself finished and get its files committed past block_commit_of_live_writer_file. Every use re-reads the final line from the offset the entry names (`_verified_finished`: the transcript's own bytes, `[offset - 1, size)`, pinned to a line start and to the end of the file) and re-applies the same durable predicate the full proof used (`_durable_finished`). A forged or stale entry fails that and is dropped, and the transcript is judged in full. What the entry saves is locating that line and the bounded tail read, not the judgement.
      `edits`      the incremental `edit_paths` state: byte offset, inode, the reading (`root`, `strict`, the generator registry's signature) and the raw paths of the complete lines already read.
      `delivered`  the `wl_report.delivered_ids` cursor of the lead transcript, per `require_result` reading; that function already restarts at 0 on a shrink or a new inode.

    WHERE. `<git common dir>/rediacc-roster-cache/<session dir name>.json`: the common dir is shared by the main checkout and every lease, so a writer's commit in a lease reuses what the lead's guards proved. A tree with no git dir keeps the cache in memory for the one process.

    CONCURRENT WRITERS. The write is a temp file in the same directory and an `os.replace`, so a reader sees a whole old file or a whole new one. Two processes that both add entries race and the later replace wins; the loser's entries are simply proved again next time, since every entry is an optimisation whose absence only costs a read. A file that does not parse is read as empty.
    """

    def __init__(self, path=None):
        self.path = path
        self.dirty = False
        self.doc: dict[str, Any] = {
            "v": ROSTER_CACHE_SCHEMA,
            "finished": {},
            "edits": {},
            "delivered": {},
        }
        if path is None:
            return
        try:
            doc = json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return
        if isinstance(doc, dict) and doc.get("v") == ROSTER_CACHE_SCHEMA:
            for key in ("finished", "edits", "delivered"):
                if isinstance(doc.get(key), dict):
                    self.doc[key] = doc[key]

    @staticmethod
    def signature(st):
        return [st.st_ino, st.st_size, st.st_mtime_ns]

    def finished_hint(self, jsonl, st):
        """The final-line offset an entry claims for this exact transcript state, else None. A claim only: `_verified_finished` decides."""
        ent = self.doc["finished"].get(str(jsonl))
        if not isinstance(ent, list) or len(ent) != 4 or ent[:3] != self.signature(st):
            return None
        off = ent[3]
        return off if type(off) is int else None

    def mark_finished(self, jsonl, st, off):
        self.doc["finished"][str(jsonl)] = [*self.signature(st), off]
        self.dirty = True

    def forget_finished(self, jsonl):
        if self.doc["finished"].pop(str(jsonl), None) is not None:
            self.dirty = True

    def get(self, kind, key):
        return self.doc[kind].get(key)

    def put(self, kind, key, value):
        if self.doc[kind].get(key) != value:
            self.doc[kind][key] = value
            self.dirty = True

    def save(self):
        """Write the file when anything changed. An OSError (no directory, no space, no permission) costs only the next process a re-read, so it is swallowed and the doc stays dirty. Any other error means the doc holds something unserialisable, a bug in the writer, so it propagates after the temp file is removed."""
        if not self.dirty or self.path is None:
            return
        path = pathlib.Path(self.path)
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            fd, tmp = tempfile.mkstemp(prefix=path.name + ".", suffix=".tmp", dir=str(path.parent))
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as fh:
                    json.dump(self.doc, fh, separators=(",", ":"))
                os.replace(tmp, path)
            except BaseException:
                with contextlib.suppress(OSError):
                    os.unlink(tmp)
                raise
        except OSError:
            return
        self.dirty = False


def roster_cache(root, sub_dir):
    """The `RosterCache` of the session whose `subagents/` directory is `sub_dir`, persisted under `root`'s git common dir; an in-memory one when either cannot be located."""
    if sub_dir is None:
        return RosterCache()
    dirs = C._git_dirs(pathlib.Path(root))
    if dirs is None:
        return RosterCache()
    return RosterCache(dirs[1] / ROSTER_CACHE_DIR / ("%s.json" % pathlib.Path(sub_dir).parent.name))


def finished_cached(cache, jsonl, now, name="", cwd="", session_id=""):
    """`proven_finished`, answered from `cache` when the transcript has not moved since it was last proven finished AND its final line still proves it, and recorded there when it is proven now.

    A cache entry is never trusted on its own (review 05db4e68.1): `_verified_finished` re-reads the final line the entry points at and re-applies the durable predicate. An entry that fails is dropped and the transcript is judged in full, so a forged entry costs one read and changes no verdict.
    """
    try:
        st = jsonl.stat()
    except (OSError, AttributeError):
        return False
    off = cache.finished_hint(jsonl, st)
    if off is not None and _verified_finished(jsonl, st, off, now):
        return True
    # Stale, malformed or forged: whatever the entry said is dropped before the full judgement.
    cache.forget_finished(jsonl)
    done, durable = _finished_verdict(jsonl, now, name, cwd, session_id)
    if done and durable:
        # Recorded only when the bounded check that will serve it agrees NOW, on the signature taken before the tail was read: a transcript that grew in between carries a newer one and misses next time.
        off = _final_line_offset(jsonl, st.st_size)
        if off is not None and _verified_finished(jsonl, st, off, now):
            cache.mark_finished(jsonl, st, off)
    return done


def _final_line_offset(jsonl, size):
    """Where the transcript's final non-blank line starts, looked for within the last TAIL_BYTES; None when it starts earlier or cannot be read."""
    start = max(0, size - TAIL_BYTES)
    try:
        with jsonl.open("rb") as fh:
            fh.seek(start)
            blob = fh.read(size - start)
    except OSError:
        return None
    body = blob.rstrip()
    if not body:
        return None
    cut = body.rfind(b"\n")
    if cut < 0:
        return 0 if start == 0 else None
    return start + cut + 1


def _verified_finished(jsonl, st, off, now):
    """Whether the transcript, read from its own bytes, is still durably finished: the line starting at `off` is the file's final line and `_durable_finished` holds for it.

    Reads `[off - 1, size)` of a file whose (inode, size, mtime_ns) still equal `st`'s, checked on the open descriptor. The byte before `off` must be a newline (or `off` is 0) and the slice must hold exactly one line, so an offset into the middle of a record or before the end of the file proves nothing.
    """
    if type(off) is not int or off < 0:
        return False
    try:
        with jsonl.open("rb") as fh:
            now_st = os.fstat(fh.fileno())
            if RosterCache.signature(now_st) != RosterCache.signature(st):
                return False
            size = now_st.st_size
            if off >= size or size - off > TAIL_BYTES:
                return False
            lead = 1 if off else 0
            fh.seek(off - lead)
            blob = fh.read(size - off + lead)
    except OSError:
        return False
    if lead and blob[:1] != b"\n":
        return False
    line = blob[lead:].strip()
    if not line or b"\n" in line:
        return False
    try:
        rec = json.loads(line)
    except ValueError:
        return False
    return isinstance(rec, dict) and _durable_finished(rec, now_st.st_mtime, now)


def proven_finished(jsonl, now, name="", cwd="", session_id=""):
    """True only when the transcript's last record ENDED THE TURN and nothing was written after.

    The same one-directional test `wl_liveness._record_is_idle` makes: every ambiguous shape reads as working, because a false "finished" would hide a live writer from the roster.
    """
    return _finished_verdict(jsonl, now, name, cwd, session_id)[0]


def _finished_verdict(jsonl, now, name="", cwd="", session_id=""):
    """(`proven_finished`'s answer, whether a True answer is DURABLE). Durable means it rests on the transcript and the clock alone, so it holds for as long as the bytes do not move (`RosterCache`); a True resting on a teammate's idle edge, a file outside the transcript, is not."""
    import wl_liveness as L

    mtime = _mtime(jsonl)
    if mtime is None:
        return False, False
    rec = last_record(jsonl)
    # ONE durable predicate, the cache re-check's own (`_durable_finished`), so the full proof and the re-check cannot disagree. An idle or interrupted last record is durable whichever way it answers.
    if _durable_finished(rec, mtime, now):
        return True, True
    if L._record_is_idle(rec) or interrupted(rec):
        return False, True
    if name:
        edge = L.idle_edge(cwd, session_id, name)
        if edge is not None and mtime <= edge + FINISHED_QUIET_S:
            return True, False
    return False, False


def _durable_finished(rec, mtime, now):
    """The part of `_finished_verdict` that rests on the last record and the clock alone, shared with the cache's re-check so the two cannot drift."""
    import wl_liveness as L

    if L._record_is_idle(rec) or interrupted(rec):
        return now - mtime >= FINISHED_QUIET_S
    # KILLED MID-TURN: a transcript whose last record is not a tool call in flight (a tool_result nobody answered, a streaming partial) and that has not moved for WAIT_HORIZON_MIN is a dead agent. No live turn sits that long between records without a tool running; on 2026-09-27 nine workflow agents killed at 17:48Z the day before still counted as nine live writers at 02:08Z, because the last Stop event (the hook was off) predated all of them (#2a252641).
    return not inflight_tool(rec) and now - mtime > WAIT_HORIZON_MIN * 60


def scan_transcript(jsonl, ent):
    """Advance the incremental scan of one transcript. Returns the updated cache entry.

    Cached per agent as {"off", "ino", "edits", "send"}: the byte offset already read, the inode it was read from (a replaced file restarts at 0), the count of edit tool calls, and the newest SendMessage timestamp. Only complete lines are consumed, so a half-flushed final line is read on the next stop.
    """
    ent = dict(ent or {})
    try:
        st = jsonl.stat()
    except (OSError, AttributeError):
        return ent
    off = int(ent.get("off") or 0)
    if ent.get("ino") != st.st_ino or off > st.st_size:
        ent = {"ino": st.st_ino, "off": 0, "edits": 0, "send": ""}
        off = 0
    if off >= st.st_size:
        return ent
    try:
        with jsonl.open("rb") as fh:
            fh.seek(off)
            blob = fh.read(SCAN_STEP_BYTES)
    except OSError as exc:
        wl_common.name_failure("wl_roster.scan_transcript", exc, jsonl)
        return ent
    cut = blob.rfind(b"\n")
    if cut < 0:
        if len(blob) >= SCAN_STEP_BYTES:
            ent["off"] = off + len(blob)  # one record larger than a step: skip it rather than stall
        return ent
    edits = int(ent.get("edits") or 0)
    send = str(ent.get("send") or "")
    for rec in wl_common.records(blob[: cut + 1].splitlines(), need=b'"tool_use"'):
        if rec.get("type") != "assistant":
            continue
        content = (rec.get("message") or {}).get("content")
        if not isinstance(content, list):
            continue
        for block in content:
            if not isinstance(block, dict) or block.get("type") != "tool_use":
                continue
            name = block.get("name")
            if name in EDIT_TOOLS:
                edits += 1
            elif name == "SendMessage":
                at = str(rec.get("timestamp") or "")
                if at and (not send or (_epoch(at) or 0) >= (_epoch(send) or 0)):
                    send = at
    ent.update({"ino": st.st_ino, "off": off + cut + 1, "edits": edits, "send": send})
    return ent


def subagent_stop_at(start, aid, problems=None):
    """Epoch of the newest SubagentStop capture for this agent in the report store, or None."""
    import wl_report as RPT

    rid = RPT.short_id(aid)
    newest = None
    try:
        entries = RPT.read_index(RPT.store_root(start))
    except Exception as exc:
        if problems is not None:
            problems.append("report index: %s: %s" % (type(exc).__name__, exc))
        return None
    for e in entries:
        ident = str(e.get("id") or "")
        if ident != rid and not ident.startswith(rid + "-"):
            continue
        at = _epoch(e.get("at"))
        if at is not None and (newest is None or at > newest):
            newest = at
    return newest


# ---- the verdict ---------------------------------------------------------------


def _worker_of(rec):
    wm = C.WORKER.search(rec.get("line") or "")
    return rec.get("worker") or (wm.group(1) if wm else "")


def _running(event):
    return [
        b
        for b in (event.get("background_tasks") or [])
        if isinstance(b, dict) and b.get("status") == "running"
    ]


def shell_waiters(running, metas, now=None, start=None, lead=None, work=None):
    """{agent id: shell id} for every LIVE shell waiter: the `armed_waiters` minus each agent `wl_stuckshell` calls stuck.

    A waiter whose final report is already captured, or whose shell has run past `wl_stuckshell.STUCK_SHELL_MIN`, is stuck and not live (agent/plans/PLAN-writers-now-cadence.md WN4): on 2026-11-23 writer a7f511c739e4aa739 reported a final TICK block and still counted live for hours behind its own narrow-CI shell. `start` is the project start the report store is found from; with None only the runtime bound applies.

    The runtime bound spares two kinds of waiter (R20261202.1). A shell with a working descendant (`wl_stuckshell.shell_work`, the same reading as the stuck-shell block's TaskStop exemption): a 3-hour sha256 verify is work, not a hang. A waiter the harness itself reported as `is waiting on its own background work` in the lead transcript `lead`: it holds a Monitor, which has no process of its own to look for. `work` is the seam a test plants, `work({shell ids}) -> {shell id: command}`.
    """
    import wl_stuckshell as S

    said = waiting_notices(lead)
    out = armed_waiters(running, metas, now, lead=lead, said=said)
    if out:
        entries = S.report_entries(start)
        harness = {out[aid] for aid in said if aid in out}
        busy: dict[str, Any] = {}
        probed = [False]

        def live(sid):
            if sid in harness:
                return True
            # One probe per call, a failed one included: an empty `busy` alone would re-run it and re-print its stderr line for every later waiter (review 89ef4cd0.1).
            if not probed[0]:
                probed[0] = True
                try:
                    busy.update((work or S.shell_work)(set(out.values())) or {})
                except Exception as exc:
                    # THE SAME CHOICE AS THE LADDER'S shell-work read (wl_liveness.ladder): a probe that fails reads as "no shell does real work", so a runtime-stuck waiter is called stuck, and the failure is SAID on stderr rather than swallowed (review aa62dfb4.1). Only the work exemption is lost: a waiter under the runtime bound, and one the harness reported waiting, stay live.
                    print(
                        "wl_roster: shell-work read failed (%s: %s); no shell counts as working"
                        % (type(exc).__name__, exc),
                        file=sys.stderr,
                    )
            return sid in busy

        for aid in S.classify(out, metas, entries, now, live=live):
            out.pop(aid)
    return out


# The harness's own notice that an agent ended its turn with background work still running (R20261202.1): `<summary>Agent "<name>" is waiting on its own background work</summary>` inside a `<task-notification>` whose `<task-id>` is the agent id. A later notice for the same agent with any other summary (completed, failed) supersedes it.
_NOTICE = re.compile(rb"<task-id>([A-Za-z0-9_-]+)</task-id>.{0,600}?<summary>(.*?)</summary>")
_NOTICE_WAITING = b"is waiting on its own background work"
NOTICE_TAIL_BYTES = 16 * 1024 * 1024


def waiting_notices(lead):
    """The agent ids whose NEWEST `<task-notification>` in the lead transcript `lead` says `is waiting on its own background work`, read from the last NOTICE_TAIL_BYTES of it. An unreadable or absent transcript answers an empty set."""
    if not lead:
        return set()
    got = C.tail_bytes(lead, NOTICE_TAIL_BYTES)
    if got is None:
        return set()
    data = got[2]
    state: dict[bytes, bool] = {}
    for m in _NOTICE.finditer(data):
        state[m.group(1)] = _NOTICE_WAITING in m.group(2)
    return {k.decode() for k, waiting in state.items() if waiting}


def armed_waiters(running, metas, now=None, lead=None, said=None):
    """{agent id: shell id} for every agent the event does NOT list as running whose own transcript launched a shell that still runs.

    An agent that armed a background command and ended its turn is WAITING, not finished: the harness resumes it when that shell exits, yet the event reports the agent itself as completed. Its launch leaves `"backgroundTaskId":"<id>"` (a Bash call) or `"taskId":"<id>"` (a Monitor) in the agent's transcript, and that is the only link between the two, since the event's shell rows carry no owner. Stuck waiters are included; `shell_waiters` is the live subset.

    An agent the lead transcript's newest notice calls `waiting on its own background work` (`said`, or read from `lead`) is a waiter too while its transcript moved within WAIT_HORIZON_MIN and it still holds an armed task whose stream has not ended, listed by the event or not (R20261202.1).
    """
    listed = {str(b.get("id") or "") for b in running if b.get("type") == "subagent"}
    shell_ids = [
        str(b.get("id") or "") for b in running if b.get("type") == "shell" and b.get("id")
    ]
    out: dict[Any, Any] = {}
    if said is None:
        said = waiting_notices(lead)
    if not shell_ids and not said:
        return out
    now = time.time() if now is None else now
    for aid, m in metas.items():
        if aid in listed or m.get("jsonl") is None:
            continue
        # BOUNDED LIKE transcript_waiting: an agent that armed a daemon (`./run.sh account dev`) and ended its turn is "waiting" on a shell that never exits. Past WAIT_HORIZON_MIN of transcript silence it is finished, not waiting; without the bound a completed writer held a slot and raised UNLEASED WRITER 1010 minutes later (2026-09-25, a5469082799b4a5af on bi06trcl0).
        mt = _mtime(m["jsonl"])
        if mt is None or now - mt > WAIT_HORIZON_MIN * 60:
            # Past the horizon the agent is no waiter for liveness, but a shell it still has armed is not forgotten: wl_stucksub reports it at every effort level (a daemon with a live holder, an orphan with none, a Monitor past the horizon) until its stream ends (operator ruling 2026-12-05, agent a3f15bad3fb0a0e0d).
            continue
        # ARMED, not merely launched (agent/plans/PLAN-stop-hook-retro-20260924.md R.6): a shell whose `<task-id>` notification already reached the agent's own transcript is one it is no longer waiting on, even while the event still lists that shell as running. Without this a finished writer held a slot (2026-09-24 15:08, a9130421).
        armed = armed_shells(m["jsonl"])
        for sid in shell_ids:
            if sid in armed:
                out[aid] = sid
                break
        else:
            if aid in said and armed:
                out[aid] = armed[-1]
    return out


_ARMED = re.compile(rb'"(?:backgroundTaskId|taskId)":"([A-Za-z0-9_-]+)"')


def armed_shells(jsonl):
    """Background shells this transcript launched that no later task notification IN IT has reported back, in launch order.

    The harness resumes a waiting agent by appending `<task-notification>` carrying `<task-id>X</task-id>` to that agent's own transcript (measured 2026-09-24 on real subagent transcripts: both the queued_command attachment and the SYSTEM NOTIFICATION user record carry it). A launch with no such record after it is a shell the agent is still waiting on."""
    try:
        data = jsonl.read_bytes()
    except (OSError, AttributeError):
        return []
    out: list[bytes] = []
    for m in _ARMED.finditer(data):
        sid = m.group(1)
        if sid in out:
            out.remove(sid)
        if b"<task-id>%s</task-id>" % sid not in data[m.end() :]:
            out.append(sid)
    return [x.decode() for x in out if not shell_ended(jsonl, x.decode())]


# The harness's last line in a finished shell's `tasks/<id>.output`: `[killed]`, or `[exited with code N]`.
_SHELL_END = re.compile(rb"\[(?:killed|exited with code -?\d+)\]\s*$")


def shell_ended(jsonl, sid):
    """True when shell `sid`'s own output stream ends with the harness's terminal marker.

    THE STREAM IS THE AUTHORITY, not the agent's transcript. A shell that ends after its agent already finished never gets its `<task-id>` notification into that transcript, so `armed_shells` read it as armed forever and the agent counted as a live writer: on 2026-09-25 the finished harness writer a9fb71e0 (quiet 67 minutes) blocked a spawn at 4 of 4 on `br7n2v42t`, whose stream read `[killed]`. The stream sits at `<tmp>/claude-<uid>/<project>/<session>/tasks/<id>.output`, and the agent transcript at `<projects>/<project>/<session>/subagents/agent-<id>.jsonl` names both segments. A stream that cannot be found or read proves nothing, so the shell stays armed (the safe side for a cap).
    """
    for p in stream_paths(jsonl, sid):
        try:
            with open(p, "rb") as fh:
                fh.seek(0, os.SEEK_END)
                fh.seek(max(0, fh.tell() - 256))
                return bool(_SHELL_END.search(fh.read()))
        except OSError:
            continue
    return False


def stream_paths(jsonl, sid):
    """The candidate paths of background task `sid`'s output stream, derived from the agent transcript `jsonl` (`<projects>/<project>/<session>/subagents/agent-<id>.jsonl`): `<tmp>/claude-<uid>/<project>/<session>/tasks/<sid>.output`, then the same without the `claude-<uid>` segment. Empty when the transcript path has too few parents."""
    try:
        path = pathlib.Path(jsonl)
        session, project = path.parents[1].name, path.parents[2].name
    except (IndexError, TypeError):
        return []
    # No environment override, on purpose: this module is sealed against env reads (test_r6b), so no knob can hide a live writer.
    return [
        os.path.join(
            tempfile.gettempdir(),
            "claude-%d" % os.getuid(),
            project,
            session,
            "tasks",
            sid + ".output",
        ),
        os.path.join(tempfile.gettempdir(), project, session, "tasks", sid + ".output"),
    ]


def transcript_waiting(jsonl, now):
    """The shell id an agent is WAITING on, read from its transcript alone, or "".

    For the callers with no fresh Stop event (the spawn guard, `--lease worker:queue`, `--status`): an agent whose last record ended the turn, written inside WAIT_HORIZON_MIN, with a background shell still armed. 2026-09-24: without this the estimate counted such an agent as finished until the next stop refreshed the event, so `--lease worker:queue` refused ("3 of 4 busy") in the same minute the spawn guard blocked at 4 of 4."""
    import wl_liveness as L

    # THE HORIZON FIRST, from one stat: `transcript_armed` answers "" past it whatever the tail says, and the spawn guard asks this of every agent the event does not list (8,944 tail reads, 2.7 s per spawn on the 2026-11-24 lead session, nearly all of them agents quiet for hours).
    mt = _mtime(jsonl)
    if mt is None or now - mt > WAIT_HORIZON_MIN * 60:
        return ""
    if not L._record_is_idle(last_record(jsonl)):
        return ""
    return transcript_armed(jsonl, now)


def transcript_armed(jsonl, now):
    """The shell id an agent still has armed, or "", WITHOUT asking whether its last record ended the turn.

    For a caller whose own event proves the turn ended (the SubagentStop capture): the transcript's tail may not be flushed yet, so its last record can be an `api-request`, which `transcript_waiting`'s idle test reads as working. The WAIT_HORIZON_MIN and `armed_shells` checks are the same as `transcript_waiting`'s."""
    mt = _mtime(jsonl)
    if mt is None or now - mt > WAIT_HORIZON_MIN * 60:
        return ""
    armed = armed_shells(jsonl)
    return armed[-1] if armed else ""


ARMED_COVERER = "armed:"


def armed_coverer(rec, worker, start, now, armed_blocks=True):
    """`armed:<aid>` for a finished worker's item whose arm still covers it AND whose final report is captured, else "" (agent/plans/PLAN-armed-actions.md Design 6).

    The report is the evidence the work was handed over, so a worker that died without one stays `leased_dead`; an expired, void or started arm covers nothing (`wl_armed.covers`)."""
    import wl_armed as A
    import wl_stuckshell as S

    arm = rec.get("arm")
    if not isinstance(arm, dict) or not arm.get("aid"):
        return ""
    if not A.covers(arm, datetime.datetime.fromtimestamp(now, datetime.UTC), armed_blocks):
        return ""
    entries = S.report_entries(start)
    if not entries or latest_report(entries, worker) is None:
        return ""
    return ARMED_COVERER + str(arm["aid"])


def _own_wait(aid, m, metas, start, now):
    """The shell agent `aid` waits on per its own transcript (`transcript_waiting`), or "" when none is armed or `wl_stuckshell` calls the wait stuck: `live_estimate`'s `live_wait`, for the roster's listed agents."""
    wshell = transcript_waiting(m["jsonl"], now)
    if not wshell:
        return ""
    import wl_stuckshell as S

    return "" if S.classify({aid: wshell}, metas, S.report_entries(start), now) else wshell


def roster(
    event, fold, session_id, state_doc=None, cwd=None, verdicts=None, now=None, armed_blocks=True
):
    """The roster verdict for one stop. Never raises for a missing input; it degrades to UNKNOWN.

    `armed_blocks` is whether `armed-action-due` blocks at the current effort level; it bounds how long a FIRED arm still covers its item."""
    now = time.time() if now is None else now
    cwd = cwd or event.get("cwd") or ""
    start = C.project_start({"cwd": cwd})
    root = C.project_root(start)
    sub_dir = session_subagents_dir(cwd, session_id)
    blind = sub_dir is None
    metas = load_metas(sub_dir)
    kids = children_map(metas)
    ro_types = read_only_types(root)
    running = _running(event)
    shells = {str(b.get("id") or ""): b for b in running if b.get("type") == "shell"}
    workflows = {str(b.get("id") or ""): b for b in running if b.get("type") == "workflow"}
    waiters = shell_waiters(running, metas, now, start, lead=event.get("transcript_path"))
    running = running + [{"id": aid, "type": "subagent", "status": "running"} for aid in waiters]

    # LIVE: the harness lists it AND its transcript is not proven finished. The `--reap` list is not consulted: a reaped id whose transcript is not proven finished is still a live writer, and one that is proven finished is excluded here anyway.
    live, finished = {}, set()
    for b in running:
        if b.get("type") != "subagent":
            continue
        aid = str(b.get("id") or "")
        if not aid:
            continue
        m = metas.get(aid) or {}
        jsonl = m.get("jsonl")
        if (
            aid not in waiters
            and jsonl is not None
            and proven_finished(jsonl, now, m.get("name", ""), cwd, session_id)
        ):
            # A LISTED AGENT THAT ENDED ITS TURN TO WAIT ON ITS OWN SHELL is live, the reading `live_estimate` gives the cap check: `armed_waiters` skips every agent the event lists, so without this the lease check called it a finished worker while the next stop, with the event no longer listing it, called it an unleased writer (2026-12-12, a559914919e1332ce).
            wshell = _own_wait(aid, m, metas, start, now)
            if not wshell:
                finished.add(aid)
                continue
            waiters[aid] = wshell
        live[aid] = {
            "id": aid,
            "type": str(b.get("agent_type") or m.get("type") or "?"),
            "desc": str(b.get("description") or m.get("desc") or "")[:60],
            "parent": m.get("parent", ""),
            "depth": m.get("depth", 1),
            "spawned": m.get("spawned"),
            "jsonl": jsonl,
            "known": bool(m),
        }

    # Writer classification, with the incremental evidence scan cached in the state doc.
    cache = {}
    if isinstance(state_doc, dict):
        cache = state_doc.setdefault("roster", {}).setdefault("scan", {})
        for stale in [k for k in cache if k not in live]:
            del cache[stale]
    row: Any
    for aid, row in live.items():
        ent = cache.get(aid) or {}
        if row["jsonl"] is not None:
            ent = scan_transcript(row["jsonl"], ent)
            cache[aid] = ent
        row["edits"] = int(ent.get("edits") or 0)
        row["send"] = str(ent.get("send") or "")
        row["writer"] = row["type"] not in ro_types or row["edits"] > 0
        mt = _mtime(row["jsonl"])
        row["quiet_min"] = None if mt is None else max(0.0, (now - mt) / 60.0)
        rec = last_record(row["jsonl"])
        row["inflight"] = inflight_tool(rec)
        row["size"] = row["jsonl"].stat().st_size if mt is not None else 0

    writers = sorted(
        (a for a, r in live.items() if r["writer"]),
        key=lambda a: (live[a]["spawned"] or 0, a),
    )
    readers = sorted(a for a, r in live.items() if not r["writer"])

    # The session's own items: plain open, and the leases grouped by worker.
    mine = [
        r for r in getattr(fold, "items", []) or [] if C.owned_by_me(r.get("owner"), session_id)
    ]
    live_ids = {str(b.get("id") or "") for b in running}
    by_id = {r["id"]: r for r in getattr(fold, "items", []) or []}
    # A `waiting` item (BLOCKED_BY, P2.4) is not open work in hand; its chain's root is, and it is counted.
    open_ids = [
        r["id"]
        for r in mine
        if r.get("state") == " " and not LH.waiting_on(r, by_id) and not r.get("waiting_plans")
    ]
    leases: dict[Any, Any] = {}
    for r in mine:
        if r.get("state") != ">":
            continue
        ls = C.lease_state(r.get("line") or "")
        w = _worker_of(r)
        if w == LH.LEAD_WORKER:
            # worker:lead (P2.1) is no agent and counts as no writer; it is covered exactly while a task of this session is live, the same fact classify_items reads.
            if verdicts is None:
                import wl_liveness as L

                verdicts = L.verify_background(list(shells.values()))
            if ls in ("fresh", "expired") and LH.lead_covered(running, verdicts):
                leases.setdefault(w, []).append(r)
            else:
                open_ids.append(r["id"])
            continue
        if ls != "fresh" and not (ls == "expired" and w and w in live_ids):
            if ls == "expired" and r.get("land_waiting"):
                # The land queue still lists the lease of a `land:<lease>` item (classify_items stamped it, wl_landqueue.land_waiting): it is in flight, not open.
                leases.setdefault(w, []).append(r)
                continue
            if ls == "expired" and w == QUEUE_WORKER and LH.waiting_on(r, by_id):
                # R20260925.5: an expired queue lease on an item still waiting on its BLOCKED_BY blocker reads as `waiting`, exactly as classify_items; queue_pick below skips it.
                leases.setdefault(w, []).append(r)
                continue
            open_ids.append(r["id"])  # fails closed into an open item, exactly as classify_items
            continue
        leases.setdefault(w, []).append(r)

    def covered_by(w):
        if w in live:
            return w
        for d in descendants(w, kids):
            if d in live:
                return d
        return ""

    # PLAN ORDER AND PLAN CONCURRENCY (agent/plans/PLAN-plan-priority-concurrency.md sections 2 and 5c), judged against the writers the harness's own event proves live plus every session's fresh leases. A plan read that fails leaves the queue in age order with nothing held, and says why in `plan_error`: never a crashed roster.
    plan_holders: dict[str, list[str]] | None = None
    plan_serving: dict[str, set[str]] = {}
    plan_declared: dict[str, tuple[str, ...] | None] = {}
    plan_isolated: set[str] = set()
    plan_error = ""
    xinfo = None
    order_key = queue_order
    try:
        import wl_planconc as X
        import wl_planorder as PO

        order_ctx, plan_error = PO.context(root)
        order_key = PO.item_key(order_ctx, age=queue_order)
        texts = []
        for aid in writers:
            row = live[aid]
            prompt = LH.first_prompt(row["jsonl"]) if row["jsonl"] is not None else ""
            texts.append((aid, row["type"], "%s\n%s" % (row["desc"], prompt)))
        plan_holders = PO.holders(texts, fold, session_id)
        xinfo = PO.xinfo_for(root)
        for aid, _kind, text in texts:
            served = set(X.spawn_plans(text, by_id))
            for w in [aid, *ancestors(aid, metas)]:
                served.update(p for p in (X.item_plan(r) for r in leases.get(w, ())) if p)
            plan_serving[aid] = served
            plan_declared[aid] = X.declared_owns(text)
            if (metas.get(aid) or {}).get("worktree"):
                plan_isolated.add(aid)
    except Exception as exc:
        plan_holders = None
        plan_error = "%s: %s" % (type(exc).__name__, str(exc)[:160])
    conc_held: dict[str, str] = {}
    plan_conflicts: list[tuple[str, list[str], list[str]]] = []
    if plan_holders is not None:
        plan_conflicts = [
            (aid, sorted(plan_serving[aid]), list(v.lines))
            for aid, v in PO.conflicts(
                plan_serving, plan_holders, xinfo, plan_declared, isolated=plan_isolated
            )
        ]

    covered: list[Any] = []
    leased_dead: list[Any] = []
    unknown: list[Any] = []
    queued = list(leases.get(QUEUE_WORKER, ()))
    pick = queue_pick(
        queued,
        by_id,
        session_id,
        order_key=order_key,
        skips=(*QUEUE_SKIPS, queue_held_skip(plan_holders, xinfo, conc_held)),
    )
    queue_start = pick["start"]
    covered.extend((i, QUEUE_WORKER, QUEUE_WORKER) for i in pick["covered"])
    for w, recs in leases.items():
        if w == LH.LEAD_WORKER:
            covered.extend((r["id"], w, w) for r in recs)
            continue
        if w == QUEUE_WORKER:
            continue
        if LH.is_land_worker(w) and land_staffed(root, w, recs):
            # A `land:<lease>` WORKER IS NO AGENT: its work is committed in the lease and waits in the land queue. While the queue holds the lease (a pending or running entry with a drainer alive, wl_landqueue.live_entries_at, or the classify_items stamp for a deferral) it is staffed by that entry, so it reads covered, with no coverer to ping, rather than `unknown: no meta and not in the event`. In no live entry it falls through and stays unknown.
            covered.extend((r["id"], w, "") for r in recs)
            continue
        if w and (w in metas or w in live):
            coverer = covered_by(w)
            for r in recs:
                own = coverer or armed_coverer(r, w, start, now, armed_blocks)
                (covered if own else leased_dead).append((r["id"], w, own))
        elif w and w in workflows:
            # A WORKFLOW LEASE is covered by its agents' stream (agent/plans/PLAN-stop-hook-continuity.md P1.9). It is in the event, so "no meta and not in the event" was simply false and dropped the roster to UNKNOWN.
            import wl_liveness as L

            wf = L.workflow_stream(cwd, session_id, workflows[w].get("name"))
            if wf is not None and wf[0] < STATUS_PING_MIN:
                covered.extend((r["id"], w, w) for r in recs)
            else:
                unknown.extend((r["id"], w, "workflow with no fresh agent stream") for r in recs)
        elif w and w in shells:
            if verdicts is None:
                import wl_liveness as L

                verdicts = L.verify_background(list(shells.values()))
            if (verdicts or {}).get(w) == "suspect":
                unknown.extend((r["id"], w, "suspect shell") for r in recs)
        else:
            unknown.extend((r["id"], w, "no meta and not in the event") for r in recs)

    # A writer is leased when it, or any ancestor, holds one of the session's leases.
    unleased = [a for a in writers if not any(x in leases for x in [a, *ancestors(a, metas)])]

    # Status time, per leased worker, over its whole lineage.
    statuses = getattr(fold, "statuses", None) or {}
    stop_cache = {}
    stop_problems: list[str] = []

    def status_at(w):
        family = [w, *ancestors(w, metas), *descendants(w, kids)]
        best, src = None, "none"
        lease_family = {w, *ancestors(w, metas)}
        for lw in lease_family:
            for r in leases.get(lw, ()):
                at = _epoch(r.get("lease_at") or r.get("upd"))
                if at is not None and (best is None or at > best):
                    best, src = at, "lease of #%s" % r["id"]
        for f in family:
            st = statuses.get(f) or {}
            at = _epoch(st.get("reset_at"))
            if at is not None and (best is None or at > best):
                best, src = at, "--status on %s" % f
            send = (live.get(f) or {}).get("send") or (cache.get(f) or {}).get("send")
            at = _epoch(send)
            if at is not None and (best is None or at > best):
                best, src = at, "SendMessage from %s" % f
            if f not in stop_cache:
                stop_cache[f] = subagent_stop_at(start, f, stop_problems)
            at = stop_cache[f]
            if at is not None and (best is None or at > best):
                best, src = at, "SubagentStop of %s" % f
            # EVIDENCE COUNTS AS STATUS (operator ruling 2026-09-24). A transcript write is the growth a `--status` would have recorded, and a tool call in flight is the other half of the same test; asking the lead to restate either was churn the hook could answer itself. A shell waiter is live by its running shell.
            row_f = live.get(f)
            if row_f is not None:
                if row_f.get("inflight") or f in waiters:
                    best, src = (
                        now,
                        (
                            "tool call in flight in %s" % f
                            if row_f.get("inflight")
                            else "%s waiting on shell %s" % (f, waiters[f])
                        ),
                    )
                elif row_f.get("quiet_min") is not None:
                    at = now - row_f["quiet_min"] * 60
                    if best is None or at > best:
                        best, src = at, "transcript growth of %s" % f
        if stop_problems:
            # The SubagentStop store could not be read, so its evidence may be newer than `best`: say so in the source label the status rows print.
            src = "%s [SubagentStop evidence unreadable: %s]" % (src, stop_problems[0])
        return best, src

    status_due, status_rows = [], {}
    # `worker:queue` is a placeholder, not an agent: nothing can report for it, and it is covered only while a live plan holds it, so its own lease expiry bounds it.
    # A workflow lease is covered only while its agents' stream is fresh, which is its evidence already.
    for w in sorted(_pingable_workers(covered) - {QUEUE_WORKER, LH.LEAD_WORKER} - set(workflows)):
        at, src = status_at(w)
        age = None if at is None else max(0.0, (now - at) / 60.0)
        status_rows[w] = (age, src)
        if age is None or age >= STATUS_PING_MIN:
            status_due.append(w)

    # Silence: a supervised live agent whose transcript stopped growing with nothing in flight, or whose last --status found no growth.
    supervised = set(writers) | {
        c for _i, _w, c in covered if c and not c.startswith(ARMED_COVERER)
    }
    silent = []
    for aid in sorted(supervised):
        row = live.get(aid)
        if row is None or aid in waiters:
            # A SHELL WAITER is not silent (agent/plans/PLAN-stop-hook-continuity.md P1.7): it ended its turn by definition, so its transcript cannot grow, and the harness resumes it when the shell it is waiting on exits.
            continue
        quiet = row["quiet_min"]
        last = (statuses.get(aid) or {}).get("last") or {}
        said_silent = bool(last.get("silent")) and int(last.get("size") or -1) == row["size"]
        if said_silent or (quiet is not None and quiet >= STATUS_PING_MIN and not row["inflight"]):
            silent.append(aid)

    # VERIFIED: a live agent the roster itself is supervising -- leased directly or through an ancestor, or the live descendant covering a lease -- that is neither silent nor owing a status. This, and not "live", is what may stand the 15-minute check-in down: an unleased reader is pinged by nothing here, so a stale one must keep the check-in (1.3's control 13h caught
    # the looser version).
    owing = set(silent) | set(status_due) | {c for _i, w, c in covered if w in status_due}
    leased_live = {a for a in live if any(x in leases for x in [a, *ancestors(a, metas)])}
    # An UNSUPERVISED reader is answered by its own transcript alone, the same evidence 1.3's stream check accepts: verified while it moved inside the ping window, and not once it has been quiet that long. An unleased WRITER is never verified; it is a defect of its own.
    fresh_readers = {
        a
        for a in readers
        if a not in leased_live
        and live[a]["quiet_min"] is not None
        and live[a]["quiet_min"] < STATUS_PING_MIN
    }
    verified = sorted(
        (
            ({c for _i, _w, c in covered if c and not c.startswith(ARMED_COVERER)} | leased_live)
            - owing
        )
        | fresh_readers
    )

    defects = bool(unleased or leased_dead or status_due or silent or queue_start or plan_conflicts)
    if defects:
        state = "DISHONEST"
    elif blind or open_ids or unknown or not covered:
        state = "UNKNOWN"
    else:
        state = "HONEST"

    lease_of: dict[Any, Any] = {}
    for w, recs in leases.items():
        for r in recs:
            lease_of.setdefault(w, []).append(r["id"])
    for aid, row in live.items():
        row["leased"] = [i for x in [aid, *ancestors(aid, metas)] for i in lease_of.get(x, [])]
        age, src = status_rows.get(aid, (None, ""))
        if age is None and row["leased"]:
            for x in ancestors(aid, metas):
                if x in status_rows:
                    age, src = status_rows[x]
                    break
        row["status_age"], row["status_src"] = age, src
        row["age_min"] = None if not row["spawned"] else max(0.0, (now - row["spawned"]) / 60.0)
        row.pop("jsonl", None)

    # THE REPORT EACH FINISHED WORKER LEFT (agent/plans/PLAN-tick-tracking.md Design 5, box T7): every dead row cites the worker's captured report id and the box sigs it names, and a coordinator's row lists each child (metas whose `parentAgentId` is that worker) the same way. A store that cannot be read cites nothing.
    dead_cites = {}
    if leased_dead:
        try:
            dead_cites = report_citations([(i, w) for i, w, _c in leased_dead], metas, start)
        except (OSError, ValueError, ImportError, AttributeError, TypeError):
            dead_cites = {}

    return {
        "dead_cites": dead_cites,
        "state": state,
        "blind": blind,
        "rows": live,
        "writers": writers,
        "readers": readers,
        "finished": sorted(finished),
        "unleased": unleased,
        "leased_dead": leased_dead,
        "queue_start": queue_start,
        "queue_skipped": pick["skipped"],
        "queue_conc_held": [(i, conc_held[i]) for i, _why in pick["skipped"] if i in conc_held],
        "plan_holders": plan_holders,
        "plan_conflicts": plan_conflicts,
        "plan_error": plan_error,
        "queued": len(queued),
        "status_due": status_due,
        "status_rows": status_rows,
        "silent": silent,
        "verified": verified,
        "covered": covered,
        "unknown": unknown,
        "open": open_ids,
        "known_ids": set(metas),
    }


# ---- what a writer changed on disk -------------------------------------------------

# The commands whose PATH OPERANDS a Bash call writes, deletes or moves (agent/plans/PLAN-stop-hook-retro-20260925.md R20260925.1). A3 made 330 Bash calls against 78 Edits on 2026-09-24, and every edit the judge then asked the lead to sweep went through Bash: `sed -i` over the guards, two Python rewrites of baseline files, `git rm -r --cached` plus `rm -rf` of a directory.
# NO `sed` HERE: an in-place editor (sed, gsed, `perl -i`) is read by `shellscan.in_place_edit` first in `_run_operands` (#6378e10e), and a sed that edits nothing in place writes nothing, so the generic arm must never see one.
BASH_WRITE_VERBS = frozenset({"rm", "mv", "cp", "tee", "truncate", "install", "touch"})
# `git <sub>` spellings whose operands are written.
GIT_WRITE_SUBS = frozenset({"rm", "mv"})
# A cheap prefilter: a command with none of these cannot write a file by any route read below, so the lexer never sees it.
_BASH_MAYBE_WRITES = re.compile(
    r">|\b(?:rm|mv|cp|sed|gsed|perl|tee|truncate|install|touch|python3?|git|npm|npx|tsx|node)\b"
    r"|--(?:update|write|fix)\b"
)
# The registry of generated-and-committed artifacts: each entry's `generator` command rewrites its `outputs`, so a run of it writes them though no path of theirs appears in the command (#862b2aed: `npm run check:ci-plan-record -- --update` rewrites agent/plans/QUEUE.md and agent/INDEX.md).
GENERATED_ARTIFACTS = ".ci/config/generated-artifacts.json"
# Launchers in front of the program a generator names: `npx tsx scripts/gen/gen-docs.ts --write` and `tsx scripts/gen/gen-docs.ts --write` are one generator.
_LAUNCHERS = frozenset({"npx", "tsx", "node", "python", "python3", "bash", "sh", "uv", "exec"})
# The options of a generator that make it WRITE. A run must carry each the generator carries; a generator with none of them must be matched on all its options. `--rendered-only` narrows what `check:ci-plan-record -- --update` writes and is not required.
_WRITE_OPTION = re.compile(r"^--(?:update|write|fix)")
# A Python body that writes, deletes or moves a file. Its presence makes every repo-path literal in the body count as written, which errs toward subtracting (Decision 2): a missed subtraction costs the lead a blocked turn, an extra one only defers the question to the writer's own tick.
_PY_WRITES = re.compile(
    r"open\((?:[^()]|\([^()]*\))*?,\s*(?:mode\s*=\s*)?['\"][rbt]*[wax+][rbtwax+]*(?::\w*)?['\"]"
    r"|\.write_(?:text|bytes)\(|\.unlink\(|\.rename\(|\.touch\(|\.rmdir\(|\.mkdir\("
    r"|\bos\.(?:open|remove|unlink|rename|replace|rmdir|mkdir|makedirs|removedirs|symlink|link|truncate)\("
    r"|\bshutil\.(?:rmtree|move|copy\w*)\("
    r"|\.(?:to_(?:csv|json|pickle|parquet|excel|feather|hdf|html|xml|latex|markdown)|savefig|symlink_to|hardlink_to)\("
    r"|\b(?:copy|copy2|copyfile|copytree|move|rmtree)\(|\bsubprocess\.\w+\("
)
# A string literal that reads as a repo path: path characters only, with a `/` or a file extension. `HEAD:x` and `utf-8` are not.
_PY_PATH_LIT = re.compile(r"""['"]([A-Za-z0-9_.@+-][A-Za-z0-9_./@+-]*)['"]""")
# Shell characters that make an operand's value unknowable before it runs (`"$f"`, `*.py`): the literal directory in front of the first one is what the operand can touch.
_UNEXPANDABLE = re.compile(r"[$*?\[`{~]")


def _operands(argv, takes_value=()):
    """The non-option arguments of `argv`, with each option in `takes_value` consuming the next word. `--` ends the options."""
    out, skip, ended = [], False, False
    for arg in argv:
        if skip:
            skip = False
            continue
        if ended or not arg.startswith("-") or arg == "-":
            out.append(arg)
        elif arg == "--":
            ended = True
        elif arg in takes_value:
            skip = True
    return out


def _target_dir(argv):
    """The `-t DIR` / `--target-directory=DIR` of cp, mv and install, or ""."""
    for k, arg in enumerate(argv):
        if arg == "-t" and k + 1 < len(argv):
            return argv[k + 1]
        if arg.startswith("--target-directory="):
            return arg.split("=", 1)[1]
    return ""


def _run_operands(run, shellscan):
    """The path operands one simple command writes, deletes or moves, as the lexer quote-removed them.

    AN IN-PLACE EDIT IS ASKED OF `shellscan.in_place_edit` (#6378e10e), the guards' own option parse for sed, gsed and perl. The hand-rolled sed reader this replaces counted any `i` in any single-dash word, so `sed -e 's/i/x/' f` (an `i` inside an attached script) read as in place, while `perl -pi -e ... f` was never asked at all and its file never reached the fix-set.
    """
    import posixpath

    name = posixpath.basename(str(run.name or ""))
    argv = [str(a) for a in run.argv or []]
    edit = shellscan.in_place_edit(run)
    if edit is not None:
        return [str(f) for f in edit[1]]
    if name == "git" and run.git_sub in GIT_WRITE_SUBS:
        at = argv.index(run.git_sub) if run.git_sub in argv else 0
        return _operands(argv[at + 1 :])
    if name not in BASH_WRITE_VERBS:
        return []
    if name == "truncate":
        return _operands(argv, takes_value=("-s", "-r"))
    if name == "touch":
        return _operands(argv, takes_value=("-d", "-t", "-r", "--date", "--reference"))
    if name in ("cp", "install"):
        target = _target_dir(argv)
        if target:
            return [target]
        if name == "install" and any(a in {"-d", "--directory"} for a in argv):
            return _operands(argv, takes_value=("-m", "-o", "-g"))
        ops = _operands(argv, takes_value=("-m", "-o", "-g", "-S"))
        return ops[-1:] if len(ops) > 1 else []
    # rm, mv (sources vanish, the destination appears), tee.
    return _operands(argv, takes_value=("-t",)) + ([_target_dir(argv)] if _target_dir(argv) else [])


def _norm_under(path, base, root):
    """`path` joined to the absolute directory `base`, normalised, and made relative to `root`; None for a path that cannot name a repo file (the root itself, or an unknowable operand whose literal part is the root)."""
    import posixpath

    m = _UNEXPANDABLE.search(path)
    if m:
        # The directory in front of the first unknowable character covers whatever the operand expands to (`"$f"` from a `cd` into the guards directory covers the guards directory).
        path = posixpath.dirname(path[: m.start()])
    full = posixpath.normpath(path if path.startswith("/") else posixpath.join(base, path))
    root = str(root).rstrip("/")
    if full == root:
        return None  # never the whole tree: that would subtract every lead edit with it
    if full.startswith(root + "/"):
        return full[len(root) + 1 :]
    return full  # outside the repo: kept absolute, which matches no `git status` line


_LOOP_REF = re.compile(r"\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))")
_LOOP_CAP = 64


def _loop_values(word, run):
    """`word` once per combination of the values its `for`/`select` variables take (`shellscan._Run.loop_vars`), each `$NAME` or `${NAME}` replaced by one word of the list its loop walks (#b53f586d); [] when the word names no loop variable. Past `_LOOP_CAP` combinations only the word's first reference is replaced, once per value of its variable, and the rest stay as typed, so each answer is cut back to its literal directory as any unknowable word is.

    The walk keeps a loop variable unknown, since one value cannot stand for every iteration, so `D=other; for D in src; do echo x > $D/a.md; done` reached the fix-set as `$D/a.md`, whose literal directory is the root, and wrote nothing (`[]`) while bash writes `src/a.md`.
    """
    import itertools

    loop = getattr(run, "loop_vars", None) or {}
    refs = [m for m in _LOOP_REF.finditer(str(word)) if (m.group(1) or m.group(2)) in loop]
    if not refs:
        return []
    names = sorted({m.group(1) or m.group(2) for m in refs})
    combos = 1
    for name in names:
        combos *= max(1, len(loop[name]))
    if combos > _LOOP_CAP:
        # Past the cap only the first loop variable the word names is read once per value, and every later one is left as typed for `_norm_under` to cut back to the directory in front of it (8ef78586.2): `$D/$f` over 65 x 2 values covers each `D`. Answering [] cut `$D/$f` to the root, which is never returned, so the loop's writes were not subtracted from the lead's fix-set.
        lead = refs[0].group(1) or refs[0].group(2)
        return [
            str(word)[: refs[0].start()] + value + str(word)[refs[0].end() :]
            for value in loop[lead] or [""]
        ]

    def substituted(value):
        return _LOOP_REF.sub(lambda m: value.get(m.group(1) or m.group(2), m.group(0)), str(word))

    return [
        substituted(dict(zip(names, pick, strict=True)))
        for pick in itertools.product(*[loop[name] or [""] for name in names])
    ]


def _identity(words):
    """`(program words, options)` of one command line: the leading launchers dropped (`_LAUNCHERS`), a `./` stripped, the `--` separator dropped, and every other `-`-word an option."""
    words = [w for w in words if w != "--"]
    while words and words[0].rsplit("/", 1)[-1] in _LAUNCHERS and len(words) > 1:
        words = words[1:]
    prog = [w.removeprefix("./") for w in words if not w.startswith("-")]
    return prog, [w for w in words if w.startswith("-")]


@functools.lru_cache(maxsize=8)
def _generators(root):
    """`[(program words, required options, outputs)]` from `GENERATED_ARTIFACTS` under `root`, each `npm run <script>` generator also under the root package.json command its script runs. Empty when the registry cannot be read: the regenerate route then proves no write."""
    import shlex

    base = pathlib.Path(root)
    try:
        reg = json.loads((base / GENERATED_ARTIFACTS).read_text(encoding="utf-8"))
        artifacts = list(reg.get("artifacts") or [])
    except (OSError, ValueError, AttributeError):
        return ()
    try:
        scripts = (
            json.loads((base / "package.json").read_text(encoding="utf-8")).get("scripts") or {}
        )
    except (OSError, ValueError, AttributeError):
        scripts = {}
    out = []
    for art in artifacts:
        outputs = [str(o) for o in (art.get("outputs") or []) if isinstance(o, str)]
        try:
            words = shlex.split(str(art.get("generator") or ""))
        except ValueError:
            continue
        if not outputs or not words or words[0] == "hand-edited:":
            continue
        spellings = [words]
        if words[:2] == ["npm", "run"] and len(words) > 2 and "-w" not in words:
            body = str(scripts.get(words[2]) or "")
            extra = words[words.index("--") + 1 :] if "--" in words else []
            if body and not re.search(r"[;&|<>`$]", body):
                spellings.append(shlex.split(body) + extra)
        for spelling in spellings:
            prog, opts = _identity(spelling)
            if not prog:
                continue
            need = [o for o in opts if _WRITE_OPTION.match(o)] or opts
            out.append((tuple(prog), tuple(need), tuple(outputs)))
    return tuple(out)


def _tree_of(base, root):
    """The root of the tree a run in the absolute directory `base` belongs to: the lease tree (`<root>/.claude/worktrees/<name>`) holding it, and `root` for any other directory, the main checkout's and one outside the repository alike: a registered generator matched from outside the repository was named by an absolute path under `root`, so its outputs are the main checkout's."""
    import posixpath

    root = str(root).rstrip("/")
    full = posixpath.normpath(str(base))
    if full != root and not full.startswith(root + "/"):
        return root
    m = re.match(r"^(\.claude/worktrees/[^/]+)(?:/|$)", full[len(root) + 1 :])
    return posixpath.join(root, m.group(1)) if m else root


def _regen_outputs(run, base, root):
    """The output paths (absolute or relative to `base`) of every registered generator `run` is a run of: its program words start with the generator's, and it carries the generator's write options."""
    import glob

    prog, opts = _identity([str(run.name or ""), *[str(a) for a in run.argv or []]])
    prefix = str(root).rstrip("/") + "/"
    prog = [w.removeprefix(prefix) for w in prog]
    out = []
    for gen_prog, need, outputs in _generators(str(root)):
        if tuple(prog[: len(gen_prog)]) != gen_prog or not all(o in opts for o in need):
            continue
        for pattern in outputs:
            if not _UNEXPANDABLE.search(pattern):
                out.append(pattern)
                continue
            hits = sorted(glob.glob(os.path.join(base, pattern), recursive=True))
            out.extend(h for h in hits if os.path.isfile(h)) if hits else out.append(pattern)
    return out


# The read failures this process has already said, one (read, exception type) each: a broken lexer fails on every Bash call of every transcript, and one line names it.
_SAID: set = set()


def _say_read_failure(what, exc, consequence):
    """One stderr line naming a failed lexer read and what the reader answers instead, once per read and exception type in a process. The readers below keep their safe answer (a command that cannot be read proves no write), and the failure is SAID rather than swallowed, the choice the shell-work read above makes (review aa62dfb4.1): a lexer bug or a lost import otherwise reads as "no writer wrote anything" on every stop."""
    key = (what, type(exc).__name__)
    if key in _SAID:
        return
    _SAID.add(key)
    print(
        "wl_roster: %s failed (%s: %s); %s"
        % (what, type(exc).__name__, str(exc)[:200], consequence),
        file=sys.stderr,
    )


def _script_args(run, shellscan):
    """The words a Python run passes its program as `sys.argv[1:]`, or [] when they cannot be located. A parse that raises is named on stderr (`_say_read_failure`) and answers []."""
    import posixpath

    argv = [str(a) for a in run.argv or []]
    try:
        kind, value = shellscan.program_parse(posixpath.basename(str(run.name or "")), argv)
    except Exception as exc:
        # The safe answer stands: a command the lexer cannot parse names no script argument, the contract of `bash_write_paths` ("an unlexable command writes nothing it can prove"), and the fix-set subtraction it feeds only shrinks.
        _say_read_failure(
            "the script-argument read",
            exc,
            "the Python run counts as passing its program no argument",
        )
        return []
    anchor = "-" if kind == "stdin" else value
    if kind not in ("file", "inline", "stdin") or anchor not in argv:
        return []
    return argv[argv.index(anchor) + 1 :]


def bash_write_paths(cmd, cwd, root, strict=False, _depth=0):
    """Every repo-relative path a Bash command writes, deletes or moves, read from what bash would RUN (agent/plans/PLAN-stop-hook-retro-20260925.md R20260925.1).

    Three routes: an output redirect (the lexer's per-run writes, the same answer `shellscan.write_targets` gives, with the run's own directory), the path operands of `BASH_WRITE_VERBS` and `git rm|mv`, and the repo-path string literals of a Python program (its `-c` value, the heredoc it reads as stdin, or a script it runs by path, `_python_text`) that writes, unlinks or moves a file. Every path is joined to the `cd` in force for its clause and then to `cwd`, the directory the call ran in. A directory operand is returned as the directory and covers its subtree (`wl_reggate._covers`). A word holding the variable of an enclosing `for` loop is also read once per word the loop walks (`_loop_values`), so `for D in src; do echo x > $D/a.md; done` writes `src/a.md`. Any other unknowable operand (`"$f"` that `read` assigned, `*.json`) is cut back to its literal directory, and to nothing when that directory is the repository root, which would cover every path the lead changed (`_norm_under`). Never raises: an unlexable command writes nothing it can prove, and a lexer that raises is named on stderr once (`_say_read_failure`).

    A fourth route: a run of a registered generator (`GENERATED_ARTIFACTS`, `_regen_outputs`) writes that generator's outputs, which its command line never names.

    `strict` is the reading for a caller that REFUSES on a write, `block_commit_of_live_writer_file` (#862b2aed). The default errs toward counting a write, because the judge SUBTRACTS what a writer wrote and a missed subtraction blocks the lead's turn. A refusal runs the other way: an extra path refuses a commit of a file the writer never touched. On 2026-11-16 a read-only survey agent wrote `derive.py` under /tmp holding `json.dump(out, open(sys.argv[1], 'w'))` beside the literals `agent/INDEX.md`, `agent/plans/QUEUE.md` and `.ci/config/plan-boxes.json` (inputs it READ), and ran it: the unresolvable `sys.argv[1]` target made every literal count as written, and the guard refused the lead's commit of those three files. Strict reads a Python program's write targets only (`_py_written_paths(strict=True)`), with `sys.argv[N]` taken from the run's own words, and walks the command line a `subprocess` call runs as a command of its own.
    """
    import posixpath

    if not cmd or not _BASH_MAYBE_WRITES.search(cmd):
        return set()
    try:
        shellscan = _shellscan()
        analysis = shellscan._analyse(
            cmd
        )  # the lexer's own walk, the same entry commit_policy.git_runs reads
        runs = list(analysis.runs)
        loose = shellscan.write_targets(cmd)
    except Exception as exc:
        # The lexer returns an analysis for any text, so a raise here is a lexer bug or a lost import, not an odd command. The empty set stays the answer in both readings: the judge's subtraction only shrinks (the lead's turn is held, never excused), and the strict caller refuses on a path it can name and has none to name.
        _say_read_failure(
            "the Bash write read",
            exc,
            "the command counts as writing nothing, so no writer path is subtracted or refused for it",
        )
        return set()
    base_cwd = str(cwd or root)
    out, seen_writes = set(), []

    def add(raw, run_cwd):
        base = base_cwd if run_cwd is None else posixpath.join(base_cwd, str(run_cwd))
        rel = _norm_under(str(raw), base, root)
        if rel:
            out.add(rel)

    py_bodies = []
    for run in runs:
        for target in shellscan.redirect_targets(run):
            seen_writes.append(target)
            add(target, run.cwd)
            for value in _loop_values(target, run):
                add(value, run.cwd)
        for operand in _run_operands(run, shellscan):
            add(operand, run.cwd)
            for value in _loop_values(operand, run):
                add(value, run.cwd)
        run_base = base_cwd if run.cwd is None else posixpath.join(base_cwd, str(run.cwd))
        tree = _tree_of(run_base, root)
        for output in _regen_outputs(run, run_base, root):
            # A registered output is relative to the root of the tree the run is in, whatever directory it `cd`ed to (an `npm run` finds the root package.json from a subdirectory): the main checkout's root, or a lease tree's, whose paths in_lease_tree then drops (2026-11-20: a lease writer's `gen-docs.ts --write` was recorded as an edit of the main checkout's scripts/data/doc-registry.md and refused the lead's commit of it).
            rel = _norm_under(str(output), tree, root)
            if rel:
                out.add(rel)
        if posixpath.basename(str(run.name or "")).startswith("python"):
            py_bodies.append(
                (_python_text(shellscan, run, cmd, base_cwd), run.cwd, _script_args(run, shellscan))
            )
    for target in loose:
        # A redirect on a brace group or a subshell belongs to no simple command, so only write_targets sees it.
        if target not in seen_writes:
            add(target, None)
    for text, run_cwd, args in py_bodies:
        if not text or not _PY_WRITES.search(text):
            continue
        if not strict:
            for lit in _py_written_paths(text):
                add(lit, run_cwd)
            continue
        subcommands: list[str] = []
        for lit in _py_written_paths(text, strict=True, argv=args, subcommands=subcommands):
            add(lit, run_cwd)
        if _depth < 2:
            run_dir = base_cwd if run_cwd is None else posixpath.join(base_cwd, str(run_cwd))
            for sub in subcommands:
                out.update(bash_write_paths(sub, run_dir, root, strict=True, _depth=_depth + 1))
    return {p for p in out if p not in ("/dev/null", "/dev/stdout", "/dev/stderr")}


def _is_path_lit(lit):
    return "/" in lit or re.search(r"\.[A-Za-z0-9]{1,8}$", lit) is not None


# Write-shaped calls `_py_written_paths` does not resolve to a target. One of them in a body means the targets are unknowable, so the old reading stands (every path literal counts) rather than the literal being dropped.
_WRITE_LIKE_ATTRS = frozenset(
    {
        "to_csv",
        "to_json",
        "to_pickle",
        "to_parquet",
        "to_excel",
        "to_feather",
        "to_hdf",
        "to_html",
        "to_xml",
        "to_latex",
        "to_markdown",
        "savefig",
        "symlink_to",
        "hardlink_to",
        "symlink",
        "link",
    }
)
# The same, imported by name (`from shutil import copy`).
_WRITE_LIKE_NAMES = frozenset({"copy", "copy2", "copyfile", "copytree", "move", "rmtree"})


def _is_subprocess_call(node):
    """Whether the call is `subprocess.<anything>(...)`: strict reading walks its literal command line whether or not the line looks write-shaped, because a registered generator (`npm run check:ci-plan-boxes -- --update`) writes files no verb or redirect in its words shows."""
    import ast

    f = node.func
    return (
        isinstance(f, ast.Attribute)
        and isinstance(f.value, ast.Name)
        and f.value.id == "subprocess"
    )


def _unlisted_write(node):
    """Whether the call is a write whose target `_py_written_paths` cannot name: a pandas or matplotlib writer, a symlink, a shutil function imported bare, or a subprocess carrying a write verb or a redirect."""
    import ast

    f = node.func
    if isinstance(f, ast.Name):
        return f.id in _WRITE_LIKE_NAMES
    if not isinstance(f, ast.Attribute):
        return False
    owner = f.value.id if isinstance(f.value, ast.Name) else None
    if owner == "subprocess" and node.args:
        for sub in ast.walk(node.args[0]):
            if isinstance(sub, ast.Constant) and isinstance(sub.value, str):
                words = sub.value.split()
                if ">" in sub.value or any(w in BASH_WRITE_VERBS or w == "sed" for w in words):
                    return True
        return False
    return f.attr in _WRITE_LIKE_ATTRS


def _py_written_paths(text, strict=False, argv=None, subcommands=None):
    """The repo-path literals a Python body writes, deletes or moves.

    The body is parsed, and a path counts only as the target of a write-shaped call (`open(x, 'w')`, `Path(x).write_text`, `os.replace`, `shutil.move|copy*|rmtree`) where `x` is a literal, or a name bound once to a literal (or to `Path(<literal>)`, or a literal list a `for` walks). A path named only inside a string being written (a replacement text mentioning `agent/INDEX.md`) is not a target. When a write target cannot be resolved this way, or the body does not parse, the old reading stands: every path-shaped literal in the body counts, because a missed subtraction blocks the lead's turn while an extra one only defers the question to the writer's own tick.

    `strict` (#862b2aed, `bash_write_paths`) never falls back to every literal: a body that does not parse writes nothing it can prove, and an unresolvable target is dropped while the resolved ones still count. `sys.argv[N]` resolves to `argv[N - 1]`, the words the run passes the program. The write calls the default leaves unresolved are resolved too (`shutil` functions imported bare, the pandas and matplotlib writers, symlinks), and the command line of a `subprocess` call whose first argument is literal is appended to `subcommands` for the caller to read as a Bash command."""
    import ast
    import shlex

    every = [lit for lit in _PY_PATH_LIT.findall(text) if _is_path_lit(lit)]
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError):
        return [] if strict else every
    bound: dict[str, list[ast.expr]] = {}
    for node in ast.walk(tree):
        if (
            isinstance(node, ast.Assign)
            and len(node.targets) == 1
            and isinstance(node.targets[0], ast.Name)
        ):
            bound.setdefault(node.targets[0].id, []).append(node.value)
        elif isinstance(node, ast.For) and isinstance(node.target, ast.Name):
            bound.setdefault(node.target.id, []).append(node.iter)

    def strs(node, depth=0):
        """Every string `node` can be, or None when any part is unknowable."""
        if depth > 6:
            return None
        if isinstance(node, ast.Constant):
            return [node.value] if isinstance(node.value, str) else None
        if isinstance(node, (ast.List, ast.Tuple, ast.Set)):
            out = []
            for el in node.elts:
                got = strs(el, depth + 1)
                if got is None:
                    return None
                out += got
            return out
        if (
            strict
            and argv is not None
            and isinstance(node, ast.Subscript)
            and isinstance(node.value, ast.Attribute)
            and node.value.attr == "argv"
            and isinstance(node.value.value, ast.Name)
            and node.value.value.id == "sys"
            and isinstance(node.slice, ast.Constant)
            and isinstance(node.slice.value, int)
            and 1 <= node.slice.value <= len(argv)
        ):
            return [argv[node.slice.value - 1]]
        if isinstance(node, ast.Name):
            values = bound.get(node.id)
            if not values:
                return None
            out = []
            for v in values:
                got = strs(v, depth + 1)
                if got is None:
                    return None
                out += got
            return out
        if isinstance(node, ast.Call):
            f = node.func
            fname = (
                f.id if isinstance(f, ast.Name) else f.attr if isinstance(f, ast.Attribute) else ""
            )
            if (
                fname in ("Path", "PurePath", "str", "fspath")
                and len(node.args) == 1
                and not node.keywords
            ):
                return strs(node.args[0], depth + 1)
            return None
        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Div)):
            left, right = strs(node.left, depth + 1), strs(node.right, depth + 1)
            if left is None or right is None:
                return None
            sep = "/" if isinstance(node.op, ast.Div) else ""
            return [a + sep + b for a in left for b in right]
        return None

    def mode_writes(call, pos):
        mode = call.args[pos] if len(call.args) > pos else None
        for kw in call.keywords:
            if kw.arg == "mode":
                mode = kw.value
        if mode is None:
            return False
        if isinstance(mode, ast.Constant) and isinstance(mode.value, str):
            # The part before `:` is the access mode; after it comes the compression of `tarfile.open` (`r:xz` reads, `w:gz` writes).
            return any(c in mode.value.split(":", 1)[0] for c in "wax+")
        return True  # a computed mode may write

    found, unresolved = [], False

    def take(node):
        nonlocal unresolved
        got = strs(node)
        if got is None:
            unresolved = True
        else:
            found.extend(got)

    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        f = node.func
        attr = f.attr if isinstance(f, ast.Attribute) else None
        owner = (
            f.value.id if isinstance(f, ast.Attribute) and isinstance(f.value, ast.Name) else None
        )
        # `attr` is set only for an Attribute, so `recv` is its receiver wherever `attr` is read below.
        recv = f.value if isinstance(f, ast.Attribute) else f
        args = node.args
        if isinstance(f, ast.Name) and f.id == "open" and args:
            if mode_writes(node, 1):
                take(args[0])
        elif (
            attr == "open"
            and owner in ("io", "codecs", "gzip", "bz2", "lzma", "tarfile", "zipfile")
            and args
        ):
            # Module-level opens take (path, mode, ...) like the builtin.
            if mode_writes(node, 1):
                take(args[0])
        elif attr == "open" and owner == "os" and args:
            # os.open takes integer flags, not a mode string: count the target, conservatively.
            take(args[0])
        elif attr == "open" and owner not in (
            "os",
            "io",
            "codecs",
            "gzip",
            "bz2",
            "lzma",
            "tarfile",
            "zipfile",
        ):
            if mode_writes(node, 0):
                take(recv)
        elif (
            attr in ("write_text", "write_bytes", "unlink", "touch", "rmdir", "mkdir")
            and owner != "os"
        ):
            # `os.unlink(x)` and `os.rmdir(x)` carry the path as an argument, handled below, not as the receiver (`os` is no path).
            take(recv)
        elif attr in ("rename", "replace") and len(args) == 1 and owner not in ("os", "shutil"):
            take(recv)
            take(args[0])
        elif owner == "os" and attr in (
            "remove",
            "unlink",
            "rmdir",
            "rename",
            "replace",
            "mkdir",
            "makedirs",
            "removedirs",
            "truncate",
        ):
            for a in args[:2]:
                take(a)
        elif owner == "shutil" and (attr in ("rmtree", "move") or (attr or "").startswith("copy")):
            if attr == "rmtree" and args:
                take(args[0])
            elif attr == "move":
                for a in args[:2]:
                    take(a)
            elif len(args) > 1:
                take(args[1])
    if strict:
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and (_unlisted_write(node) or _is_subprocess_call(node)):
                _strict_unlisted(node, strs, found, subcommands, shlex)
        here = _py_first_chdir(tree)
        return [posixpath.join(here, lit) for lit in found if _is_path_lit(lit)]
    if unresolved or any(_unlisted_write(n) for n in ast.walk(tree) if isinstance(n, ast.Call)):
        return every
    return [lit for lit in found if _is_path_lit(lit)]


def _py_first_chdir(tree):
    """The absolute directory a program moves to before it does anything else, or "". Only the one shape that leaves no doubt counts: a single call named `chdir` in the program, `os.chdir("<absolute path>")`, a statement of its own with nothing but imports and constants in front of it. On 2026-12-24 a writer's script did that in its lease, its relative paths read as the main checkout's, and the lead's commit of the same two files was refused."""
    import ast

    def is_chdir(node):
        f = node.func if isinstance(node, ast.Call) else None
        return (f.attr if isinstance(f, ast.Attribute) else getattr(f, "id", "")) == "chdir"

    if sum(is_chdir(n) for n in ast.walk(tree)) != 1:
        return ""
    for stmt in tree.body:
        call = stmt.value if isinstance(stmt, ast.Expr) else None
        if isinstance(call, ast.Call) and is_chdir(call):
            args = call.args
            where = args[0].value if args and isinstance(args[0], ast.Constant) else ""
            return where if isinstance(where, str) and where.startswith("/") else ""
        plain = isinstance(stmt, (ast.Expr, ast.Assign)) and isinstance(stmt.value, ast.Constant)
        if not plain and not isinstance(stmt, (ast.Import, ast.ImportFrom)):
            return ""
    return ""


def _strict_unlisted(node, strs, found, subcommands, shlex):
    """`_py_written_paths(strict=True)` for one call `_unlisted_write` names: its target when `strs` resolves it, and a literal `subprocess` command line appended to `subcommands`. An unresolvable target adds nothing."""
    import ast

    f = node.func
    args = node.args

    def take(expr):
        got = strs(expr) if expr is not None else None
        if got:
            found.extend(got)

    def arg(n, *names):
        for kw in node.keywords:
            if kw.arg in names:
                return kw.value
        return args[n] if len(args) > n else None

    if isinstance(f, ast.Name):
        if f.id == "move":
            take(arg(0, "src"))
        take(arg(0, "path") if f.id == "rmtree" else arg(1, "dst"))
        return
    if not isinstance(f, ast.Attribute):
        return
    owner = f.value.id if isinstance(f.value, ast.Name) else None
    if owner == "subprocess":
        first = arg(0, "args")
        words = strs(first) if first is not None else None
        if words and subcommands is not None:
            shell = isinstance(first, ast.Constant)
            subcommands.append(words[0] if shell else shlex.join(words))
        return
    if f.attr in ("symlink_to", "hardlink_to"):
        take(f.value)
    elif f.attr in ("symlink", "link"):
        take(arg(1, "dst"))
    else:
        take(arg(0, "path_or_buf", "fname", "path", "excel_writer", "buf"))


def _python_text(shellscan, run, cmd, cwd):
    """The program a Python run executes, as `shellscan.interpreter_program` reads it for the guards (#78afdc0b): the `-c` value in any spelling (`-Ic`, `-cCODE`), the heredocs only when it reads its program from stdin, or a script passed BY PATH. The reader this replaced took a bare `-c` only and added every heredoc in the command to every Python run, so `cat > notes.md <<EOF` quoting a write counted for `python3 tool.py`, while the script itself was never read. "" for a program it cannot read, with a read that raises named on stderr (`_say_read_failure`)."""
    try:
        text, _kind = shellscan.interpreter_program(run, cmd, cwd)
    except Exception as exc:
        # The safe answer stands, for the reason in `_script_args`: an unparseable program proves no write, and the writer-path subtraction it feeds only shrinks.
        _say_read_failure(
            "the Python program read",
            exc,
            "the run counts as executing a program that writes nothing",
        )
        return ""
    return text or ""


# Once per process: every Bash call of every transcript asks for the lexer, and each uncached ask re-executed syspath.py from disk (415 loads, 0.12 s of one commit-guard run, measured 2026-11-24).
@functools.lru_cache(maxsize=1)
def _shellscan():
    """`rediacc_hooks.shellscan`, the guards' lexer, reached with `.claude` on sys.path the way that package expects."""
    import importlib.util

    # The ONE canonical hop for .claude code (.claude/rediacc_hooks/syspath.py), loaded by file path because
    # this module lives outside the rediacc_hooks package (test_canonical_sys_path_hop).
    helper = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"
    spec = importlib.util.spec_from_file_location("_rediacc_syspath", helper)
    if spec is None or spec.loader is None:
        raise ImportError("cannot load %s" % helper)
    syspath = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(syspath)
    syspath.on_sys_path(syspath.CLAUDE_DIR)
    from rediacc_hooks import shellscan

    return shellscan


_LEASE_TREE = re.compile(r"^\.claude/worktrees/[^/]+/.")


def in_lease_tree(path):
    """A path inside a lease tree (`.claude/worktrees/<name>/...`): a writer's edit there is not dirt in the main tree. A path outside the repo, and the tree directory itself, are not."""
    return bool(_LEASE_TREE.match(path))


def edit_paths(jsonl, root, strict=False):
    """Every repo-relative path one transcript's tool calls changed: the `file_path` (or `notebook_path`) of every edit tool call, and since R20260925.1 every path a Bash call wrote, deleted or moved (`bash_write_paths`, joined to the record's own `cwd`). A path inside a lease tree (`.claude/worktrees/<name>/`) is dropped (`in_lease_tree`), so it subtracts nothing from the lead's fix-set. Paths outside `root` are kept absolute, which never matches a `git status` line and so subtracts nothing. `strict` is `bash_write_paths`'s reading for a caller that refuses on a write (block_commit_of_live_writer_file, #862b2aed)."""
    try:
        data = jsonl.read_bytes()
    except (OSError, AttributeError):
        return set()
    return {p for p in _edit_paths_in(data, root, strict) if not in_lease_tree(p)}


def _edit_paths_in(data, root, strict):
    """The raw `edit_paths` set of the JSONL bytes `data`, before the lease-tree filter."""
    base = str(root).rstrip("/") + "/"
    out = set()
    for rec in wl_common.records(data.splitlines(), need=b'"tool_use"'):
        if rec.get("type") != "assistant":
            continue
        content = (rec.get("message") or {}).get("content")
        if not isinstance(content, list):
            continue
        for block in content:
            if not isinstance(block, dict) or block.get("type") != "tool_use":
                continue
            raw = block.get("input")
            inp = raw if isinstance(raw, dict) else {}
            if block.get("name") == "Bash":
                out |= bash_write_paths(
                    str(inp.get("command") or ""), rec.get("cwd"), root, strict=strict
                )
                continue
            if block.get("name") not in EDIT_TOOLS:
                continue
            path = str(inp.get("file_path") or inp.get("notebook_path") or "")
            if path:
                # NORMALIZED FIRST: `<root>/.claude/x/../../../.claude/worktrees/<id>/f` names a lease file, and unnormalized it kept its `.claude/x/..` head, dodged `in_lease_tree`, and made block_commit_of_live_writer_file refuse a lease writer's own commit (2026-11-05).
                # A relative spelling is normalized too: a `..` path that climbs back into a lease tree dodged the lease filter the same way.
                out.add(os.path.normpath(path).removeprefix(base))
    return out


def _registry_signature(root):
    """What `bash_write_paths`' regenerate route reads besides the transcript (the generator registry and the root package.json), as the hash of the generator list the two parse to: a cached edit set read under another list is read again, and a landing that only touches package.json costs no second reading of every transcript (58 s on 2026-12-22)."""
    return hashlib.sha1(repr(_generators(str(root))).encode("utf-8")).hexdigest()[:16]


# Part of every cached reading: raised when the reader learns a shape, so a set read by the old one is read again.
READER = 2


def edit_paths_cached(jsonl, root, cache, strict=False):
    """`edit_paths`, reading only the bytes appended since `cache` last read this transcript.

    The complete lines already read are kept as their raw path set with the byte offset after them; a transcript that shrank or was replaced, or one read under another `root`, `strict` or generator registry, is read again from 0. A trailing line with no newline yet is read every time and never consumed, exactly as the whole-file read sees it."""
    try:
        st = jsonl.stat()
    except (OSError, AttributeError):
        return set()
    # The two readings keep an entry each: the commit guard's strict one and the judge's would otherwise replace each other on every use.
    key = str(jsonl) if strict else str(jsonl) + "#loose"
    reading = [str(root), bool(strict), _registry_signature(root), READER]
    ent = cache.get("edits", key)
    if (
        not isinstance(ent, dict)
        or ent.get("ino") != st.st_ino
        or not isinstance(ent.get("off"), int)
        or ent["off"] > st.st_size
        or ent.get("reading") != reading
    ):
        ent = {"ino": st.st_ino, "off": 0, "reading": reading, "paths": []}
    paths = set(ent.get("paths") or ())
    off = ent["off"]
    tail = b""
    if off < st.st_size:
        try:
            with jsonl.open("rb") as fh:
                fh.seek(off)
                blob = fh.read()
        except OSError:
            return set()
        cut = blob.rfind(b"\n")
        if cut >= 0:
            paths |= _edit_paths_in(blob[: cut + 1], root, strict)
            off += cut + 1
        tail = blob[cut + 1 :]
        cache.put(
            "edits",
            key,
            {"ino": st.st_ino, "off": off, "reading": reading, "paths": sorted(paths)},
        )
    if tail.strip():
        paths |= _edit_paths_in(tail, root, strict)
    return {p for p in paths if not in_lease_tree(p)}


class TickPaths(collections.abc.Mapping):
    """{tick id: the paths of that ticked item's own leased agents}, each entry read when it is asked for.

    WHY LAZY (PR-TASK a43284ad). The judge asks about the few ticks of ONE fix-set, and building the whole map read the transcripts of every agent any ticked item was ever leased to: about 4,000 items and 11 GB on 2026-12-22, 336 to 669 s of every judged stop at `on`, against 26 s for the model call itself.
    An entry that cannot be read is not a member, which keeps the demand on the lead, and the failure is named (`wl_common.name_failure`)."""

    def __init__(self, workers, read):
        self._workers = workers
        self._read = read
        self._got: dict[str, frozenset | None] = {}

    def _entry(self, tick):
        if tick not in self._got:
            try:
                self._got[tick] = frozenset(self._read(self._workers[tick]))
            except Exception as exc:
                wl_common.name_failure("wl_roster.TickPaths", exc, tick)
                self._got[tick] = None
        return self._got[tick]

    def __contains__(self, tick):
        return tick in self._workers and self._entry(tick) is not None

    def __getitem__(self, tick):
        if tick not in self._workers or self._entry(tick) is None:
            raise KeyError(tick)
        return self._entry(tick)

    def __iter__(self):
        return (tick for tick in self._workers if tick in self)

    def __len__(self):
        return sum(1 for _ in self)

    def __bool__(self):
        # Whether any tick has workers; the default would size the map and read every transcript.
        return bool(self._workers)


class WriterPaths(set):
    """The paths the judge's tick-based fix-set subtracts, plus `by_tick`: {tick id: the paths of that ticked item's own leased agents}, with the paths each agent edited inside a worktree lease tree left out (`in_lease_tree`: they are not dirt in the main tree). A plain set to every caller that only subtracts; `wl_reggate.fixset_files` reads `by_tick` to answer a tick with its own writers' files (R20260925.2)."""

    by_tick: collections.abc.Mapping

    def __init__(self, paths=(), by_tick=None):
        super().__init__(paths)
        self.by_tick = {} if by_tick is None else by_tick


def _agent_workers(rec, metas):
    """The agents this item was ever leased to, oldest first: the fold's lease history, or the current worker for a record folded before that history existed. `queue` and `lead` are no agents."""
    hist = list(rec.get("lease_workers") or ())
    if not hist and rec.get("worker"):
        hist = [str(rec["worker"])]
    return [w for w in hist if w in metas]


def live_writer_paths(cwd, session_id, event, now=None, fold=None):
    """Every path the lead's tick-based fix-set must NOT carry, repo-relative, as a `WriterPaths`.

    agent/plans/PLAN-stop-hook-retro-20260924.md R.1: the judge's tick-based fix-set is the whole dirty tree, which carries every in-flight writer's uncommitted edits; on 2026-09-24 six of ten judge blocks demanded a sweep or a proof for work a writer still had in flight. Live is the roster's own predicate: listed running by the event (or a shell waiter) and not proven finished.

    agent/plans/PLAN-stop-hook-retro-20260925.md R20260925.2 (Decision 1): a FINISHED writer's edits stay subtracted while any item ever leased to it (or to an agent above it) is not ticked. Uncommitted edits the lead has not verified have not landed: at 19:50:04 on 2026-09-24 A3 had finished 41 seconds earlier and its baseline rewrites drew a sweep the lead could not own. Once every such item is ticked the writer's paths are the lead's again. A finished writer that never held a lease is the lead's at once, as before.

    `by_tick` maps each ticked item of this session that had agent lease workers to those workers' paths (their descendants included), keyed by `wl_reggate._tick_id` of its line, each read when asked for (`TickPaths`). Transcripts are read through the session's `RosterCache`, so only what was appended since the last reading is parsed. `fold` is the stop's own fold when the caller has one; it is loaded without syncing otherwise. Never raises: an unreadable roster subtracts nothing, which keeps the demand.
    """
    now = time.time() if now is None else now
    try:
        sub_dir = session_subagents_dir(cwd, session_id)
        metas = load_metas(sub_dir)
        if not metas:
            return WriterPaths()
        kids = children_map(metas)
        running = _running(event or {})
        start = C.project_start({"cwd": cwd})
        waiters = shell_waiters(
            running, metas, now, start, lead=(event or {}).get("transcript_path")
        )
        listed = {str(b.get("id") or "") for b in running if b.get("type") == "subagent"} | set(
            waiters
        )
        root = C.project_root(start)
        cache: dict[str, set] = {}
        kept = roster_cache(root, sub_dir)

        def paths_of(aids):
            out = set()
            for aid in aids:
                m = metas.get(aid)
                if not m or m.get("jsonl") is None:
                    continue
                if aid not in cache:
                    cache[aid] = edit_paths_cached(m["jsonl"], root, kept)
                out |= cache[aid]
            kept.save()
            return out

        def lineage(aids):
            return {d for a in aids for d in [a, *descendants(a, kids)]}

        live = set()
        for aid in listed:
            m = metas.get(aid)
            if not m or m.get("jsonl") is None:
                continue
            if aid not in waiters and proven_finished(
                m["jsonl"], now, m.get("name", ""), cwd, session_id
            ):
                continue
            live.add(aid)
        if fold is None:
            import wl_store as S

            fold = S.load(C.worklist_for(start), sync=False)
        import wl_reggate as RG

        pending, by_tick = set(), {}
        for rec in getattr(fold, "items", None) or []:
            if not C.owned_by_me(rec.get("owner"), session_id):
                continue
            workers = _agent_workers(rec, metas)
            if not workers:
                continue
            if rec.get("state") == "x":
                by_tick[RG._tick_id(rec.get("line") or "")] = workers
            elif rec.get("state") not in LH.CLOSED_STATES:
                pending |= set(workers)
        return WriterPaths(
            paths_of(lineage(live | pending)),
            TickPaths(by_tick, lambda workers: paths_of(lineage(workers))),
        )
    except Exception:
        return WriterPaths()


def known_subagent_ids(cwd, session_id):
    """Every agent id with a meta in this session. The liveness ladder skips their leases."""
    return set(load_metas(session_subagents_dir(cwd, session_id)))


def roster_covers_all(live_bg, verdict):
    """True when every live background task is a roster-verified subagent.

    Roster-verified means SUPERVISED by the roster (leased directly, through an ancestor, or covering a lease as a live descendant), not silent and not owing a status. A shell keeps its 15-minute check-in, and so does a teammate: the roster cannot read either one's clock. An OS-confirmed shell is still covered, by `wl_liveness.all_waits_live`, the other term of the same predicate in run_stop.
    """
    bg = [b for b in live_bg or [] if isinstance(b, dict)]
    if not bg or not verdict or verdict.get("blind"):
        return False
    verified = set(verdict.get("verified") or ())
    return all(b.get("type") == "subagent" and str(b.get("id") or "") in verified for b in bg)


def lastevent_path(cwd, session_id):
    wl = C.worklist_for(C.project_start({"cwd": cwd}))
    return wl.with_suffix(".lastevent-%s.json" % (session_id or "unknown")[:8])


# {(cwd, session_id): (rows, metas)} while a `pinned_estimate` block is open.
_PINNED: dict[Any, Any] = {}


@contextlib.contextmanager
def pinned_estimate(cwd, session_id):
    """Compute `live_estimate(cwd, session_id)` once and serve it to every clock-free call for the same session inside the block.

    block_plan_concurrency asks twice per spawn, once itself and once through `wl_planconc.live_plans`, and each ask cost 5 to 8 s on the 2026-11-24 lead session. The pin lives exactly as long as the `with`, so nothing outside the one guard run is ever answered from it; a call passing its own `now` is a different question and is computed."""
    key = (str(cwd), str(session_id))
    est = live_estimate(cwd, session_id)
    _PINNED[key] = est
    try:
        yield est
    finally:
        _PINNED.pop(key, None)


def live_estimate(cwd, session_id, now=None):
    """(rows, metas) for every agent the session is running right now, readers included; rows is None when it cannot tell.

    A PreToolUse payload or a CLI call carries no background-task list, so this ESTIMATES: the last Stop event's running subagents, plus every agent whose meta was written after that event (started this turn, which the event cannot know yet), minus any whose transcript is proven finished. With no event on disk at all, an agent counts when its transcript moved in the last STATUS_PING_MIN minutes.
    Each row carries `id`, `type`, `desc` and `writer`, by type only: there is no state doc here to cache an evidence scan in. The Stop hook recomputes from the authoritative event on the next stop either way.
    The lead-transcript read and the durable finished verdicts go through the session's `RosterCache`.
    """
    if now is None:
        pinned = _PINNED.get((str(cwd), str(session_id)))
        if pinned is not None:
            return pinned
    now = time.time() if now is None else now
    sub_dir = session_subagents_dir(cwd, session_id)
    if sub_dir is None:
        return None, {}
    metas = load_metas(sub_dir)
    start = C.project_start({"cwd": cwd})
    root = C.project_root(start)
    ro_types = read_only_types(root)
    cache = roster_cache(root, sub_dir)
    types, since, waiters = {}, None, {}
    stuck_memo: dict[Any, Any] = {}

    def live_wait(aid, m):
        """The shell `aid` waits on per its transcript alone, or "" when none is armed or `wl_stuckshell` calls the wait stuck (WN4)."""
        wshell = transcript_waiting(m["jsonl"], now)
        if not wshell:
            return ""
        import wl_stuckshell as S

        if "entries" not in stuck_memo:
            stuck_memo["entries"] = S.report_entries(start)
        return "" if S.classify({aid: wshell}, metas, stuck_memo["entries"], now) else wshell

    try:
        p = lastevent_path(cwd, session_id)
        doc = json.loads(p.read_text(encoding="utf-8"))
        since = p.stat().st_mtime
        for b in _running(doc):
            if b.get("type") == "subagent" and b.get("id"):
                types[str(b["id"])] = str(b.get("agent_type") or "")
        waiters = shell_waiters(_running(doc), metas, now, start, lead=doc.get("transcript_path"))
        for aid in waiters:
            types.setdefault(aid, metas[aid]["type"])
    except (OSError, ValueError, AttributeError, TypeError):
        types, since, waiters = {}, None, {}
    for aid, m in metas.items():
        if since is not None:
            fresh = m["spawned"] > since
        else:
            mt = _mtime(m["jsonl"])
            fresh = mt is not None and now - mt <= STATUS_PING_MIN * 60
        if fresh and aid not in types:
            types[aid] = m["type"]
        elif aid not in types and aid not in waiters:
            # WAITING SINCE THE EVENT: the last Stop event may already call it completed while the shell it armed after that event still runs. Its own transcript says so.
            wshell = live_wait(aid, m)
            # "After that event" is checked, not assumed: a transcript that has not moved since the event was written armed its shell BEFORE it, and the event (which lists every running shell) did not list the agent's. A TaskStop-ped agent is exactly that shape -- its transcript still ends waiting on a shell that died with it -- and this branch kept it live for WAIT_HORIZON_MIN, counting a writer the Stop hook already saw finished (2026-09-24, pr-babysitter a149262d8b6a1601f, #b9d4dcb2).
            mt_agent = _mtime(m["jsonl"])
            if wshell and since is not None and (mt_agent is None or mt_agent <= since):
                wshell = ""
            if wshell:
                waiters[aid] = wshell
                types[aid] = m["type"]
    done = _completed_since(sub_dir, since, cache=cache)
    rows = []
    for aid, typ in sorted(types.items()):
        m = metas.get(aid) or {}
        kind = typ or m.get("type") or "?"
        if (
            m
            and aid not in waiters
            and (
                finished_cached(cache, m["jsonl"], now, m.get("name", ""), cwd, session_id)
                or _done_after(done.get(_short(aid)), m)
            )
        ):
            # ONE NUMBER FOR BOTH CALLERS: an agent listed as running by the last event that has since ended its turn to wait on a shell is a live writer, not a finished one. The spawn guard and `--lease worker:queue` both read this function, so they now agree.
            wshell = live_wait(aid, m)
            if not wshell:
                continue
            waiters[aid] = wshell
        rows.append(
            {
                "id": aid,
                "type": kind,
                "desc": (m.get("desc") or "")[:60],
                "writer": kind not in ro_types,
                "waiting": waiters.get(aid, ""),
            }
        )
    cache.save()
    return rows, metas


def _short(aid):
    import wl_report as RPT

    return RPT.short_id(aid)


def _completed_since(sub_dir, since, problems=None, cache=None):
    """{short agent id: epoch} of every COMPLETED task notification that reached the LEAD's transcript after `since` (the last Stop event's mtime), result or not. {} when there is no event or no transcript.

    The lead transcript sits beside the session's `subagents/` directory as `<session>.jsonl`. Reuses `wl_report.delivered_ids` without its non-empty `<result>` filter (agent/plans/PLAN-stop-hook-retro-20260924.md R.6).

    INCREMENTAL through `cache` (a `RosterCache`): the cursor `delivered_ids` returns ({"ino", "off", "ids"}) is saved, so the next call reads only the bytes appended since. The lead transcript reached 1.9 GB on 2026-11-24 and a whole read cost 3.5 s, twice per spawn. `delivered_ids` itself restarts from 0 when the file shrank below the saved offset or carries another inode, so a replaced transcript is never answered from the old one's ids.
    """
    if since is None or sub_dir is None:
        return {}
    import wl_report as RPT

    lead = sub_dir.parent.with_suffix(".jsonl")
    key = "%s|all" % lead
    cursor = cache.get("delivered", key) if cache is not None else None
    try:
        ids, cur = RPT.delivered_ids(
            lead, cursor=cursor if isinstance(cursor, dict) else None, require_result=False
        )
    except Exception as exc:
        if problems is not None:
            problems.append("lead transcript: %s: %s" % (type(exc).__name__, exc))
        return {}
    if cache is not None and cur.get("ino") is not None:
        cache.put("delivered", key, cur)
    return {k: v for k, v in ids.items() if v > since}


def _done_after(done_at, meta):
    """True when the harness reported this agent completed AFTER its last (re)start. A resumed agent rewrites its meta, so a later `spawned` means the completion is history."""
    return done_at is not None and (meta.get("spawned") or 0) <= done_at


def live_writers_estimate(cwd, session_id, now=None):
    """The live WRITER rows a verb with no Stop event estimates (the QUEUE.md in-flight block), or None when it cannot count. See `live_estimate`."""
    rows, _metas = live_estimate(cwd, session_id, now=now)
    if rows is None:
        return None
    return [r for r in rows if r["writer"]]


def _tail_facts(jsonl):
    """(last assistant text, last tool call with its target) from a bounded tail of the transcript."""
    import wl_report as RPT

    text, tool = "", ""
    for raw in reversed(RPT._bounded_lines(jsonl, TAIL_BYTES)):
        try:
            rec = json.loads(raw)
        except ValueError:
            continue
        if not isinstance(rec, dict) or rec.get("type") != "assistant":
            continue
        content = (rec.get("message") or {}).get("content")
        if not isinstance(content, list):
            continue
        for block in reversed(content):
            if not isinstance(block, dict):
                continue
            if not tool and block.get("type") == "tool_use":
                raw_inp = block.get("input")
                inp = raw_inp if isinstance(raw_inp, dict) else {}
                target = next(
                    (
                        str(inp[k])
                        for k in ("file_path", "command", "description", "pattern", "to")
                        if inp.get(k)
                    ),
                    "",
                )
                tool = "%s %s" % (block.get("name") or "?", " ".join(target.split())[:160])
            if not text and block.get("type") == "text" and str(block.get("text") or "").strip():
                text = " ".join(str(block["text"]).split())
        if text and tool:
            break
    return text[:STATUS_TEXT_MAX] or "(none in the tail)", tool or "(none in the tail)"


def full_edit_count(jsonl):
    """Edit tool calls across the WHOLE transcript, read in SCAN_STEP_BYTES steps."""
    ent: dict[Any, Any] = {}
    for _ in range(100000):
        before = int(ent.get("off") or 0)
        ent = scan_transcript(jsonl, ent)
        if int(ent.get("off") or 0) == before:
            break
    return int(ent.get("edits") or 0)


def status_verb(worklist, me, target, session_id=None, cwd=None, now=None):
    """`worklist.py --status <me> [<id>|all]`: read each worker's transcript and record what it showed.

    Returns (text, rc). A status RESETS the 20-minute clock only when the transcript grew since the previous status (or, with no previous one, moved inside the ping window) or a tool call is in flight; otherwise it is recorded `silent` and the next stop raises `roster-silent`. The lead reads; the hook decides what the read proves.
    """
    import wl_store as S
    import worklist_messages as M

    now = time.time() if now is None else now
    session_id = session_id or me
    cwd = cwd or str(C.project_start())
    rows, metas = live_estimate(cwd, session_id, now=now)
    if rows is None:
        return M.CLI_STATUS_BLIND % session_id, 1
    if target in ("all", "", None):
        picked = [r["id"] for r in rows]
    elif target in metas:
        picked = [target]
    else:
        picked = []
    if not picked:
        return M.CLI_STATUS_NONE % target, 1
    fold = S.load(worklist, sync=False)
    kids = children_map(metas)
    out = []
    for aid in picked:
        m = metas.get(aid) or {}
        jsonl: Any = m.get("jsonl")
        try:
            st = jsonl.stat()
        except (OSError, AttributeError):
            out.append("%s: no transcript on disk, nothing recorded" % aid)
            continue
        prev = ((fold.statuses or {}).get(aid) or {}).get("last") or {}
        if prev:
            grew = st.st_size != int(prev.get("size") or -1)
        else:
            grew = now - st.st_mtime < STATUS_PING_MIN * 60
        inflight = inflight_tool(last_record(jsonl))
        waiting = next((r.get("waiting") for r in rows if r["id"] == aid), "") or ""
        # A SHELL WAITER is not silent (P1.7): its turn ended by definition and the harness resumes it when the shell exits.
        silent = not grew and not inflight and not waiting
        S.status_event(worklist, me, aid, st.st_size, st.st_mtime, inflight, silent)
        text, tool = _tail_facts(jsonl)
        lineage = "depth %s" % m.get("depth", 1)
        if m.get("parent"):
            lineage += ", child of %s" % m["parent"]
        live_kids = [k for k in descendants(aid, kids) if k in {r["id"] for r in rows}]
        out.append(
            M.CLI_STATUS_ROW
            % {
                "id": aid,
                "type": m.get("type") or "?",
                "desc": m.get("desc", "")[:60],
                "lineage": lineage,
                "children": ", ".join(live_kids) or "none",
                "size": st.st_size,
                "quiet": _mins(max(0.0, (now - st.st_mtime) / 60.0)),
                "edits": full_edit_count(jsonl),
                "tool": tool + ("  (IN FLIGHT)" if inflight else ""),
                "text": text,
                "verdict": (
                    "SILENT: the transcript has not grown and nothing is in flight; the clock was "
                    "NOT reset and the next stop raises roster-silent"
                    if silent
                    else "WAITING on shell %s: the harness resumes it when that shell exits"
                    % waiting
                    if waiting and not grew and not inflight
                    else "status recorded; the 20-minute clock restarts"
                ),
            }
        )
    return "\n\n".join(out), 0


# ---- rendering -----------------------------------------------------------------


def _mins(v):
    return "?" if v is None else "%dm" % v


def row_line(row):
    """One worker, the way every roster message prints it."""
    lineage = "depth %s" % row.get("depth", 1)
    if row.get("parent"):
        lineage += ", child of %s" % row["parent"]
    return "%s %s (%s) %r, %s, started %s ago, quiet %s%s, items: %s, status %s ago via %s" % (
        "WRITER" if row.get("writer") else "reader",
        row["id"],
        row.get("type") or "?",
        row.get("desc") or "",
        lineage,
        _mins(row.get("age_min")),
        _mins(row.get("quiet_min")),
        ", in tool %s" % row["inflight"] if row.get("inflight") else "",
        ",".join("#" + i for i in row.get("leased") or []) or "none",
        _mins(row.get("status_age")),
        row.get("status_src") or "none",
    )


def _report_boxes(store, entry):
    """[(sig, state, owed halves)] of one report index entry: its `boxes` field (T6), else its body through `wl_planbox.parse_tick`. None when the body had to be read and could not be, so a caller never reads an unread body as one naming no box."""
    import wl_planbox

    boxes = entry.get("boxes")
    # A capped list (`boxes_capped`) lost a box; the body holds them all.
    if not isinstance(boxes, list) or entry.get("boxes_capped"):
        try:
            body = (store / str(entry.get("body") or "")).read_text(
                encoding="utf-8", errors="replace"
            )
        except OSError:
            return None
        boxes = [
            {"sig": r.sig, "state": r.state, "owed": [list(x) for x in r.owed]}
            for r in wl_planbox.parse_tick(body)
        ]
    out = []
    for b in boxes:
        if isinstance(b, dict) and b.get("sig"):
            halves = sorted({str(x[1]) for x in b.get("owed") or [] if len(x) > 1})
            out.append((str(b["sig"]), str(b.get("state") or "?"), halves))
    return out


def latest_report(entries, agent_id):
    """The newest index entry captured for `agent_id` (its id is the agent's short id, or that id with a `-N` suffix), or None."""
    import wl_report

    rid = wl_report.short_id(agent_id)
    hits = [e for e in entries if str(e["id"]) == rid or str(e["id"]).startswith(rid + "-")]
    return hits[-1] if hits else None


def _cite(store, entries, agent_id):
    entry = latest_report(entries, agent_id)
    if entry is None:
        return "%s: no captured report" % agent_id, []
    boxes = _report_boxes(store, entry)
    if boxes is None:
        return "%s: report %s, boxes unread (body %s could not be read)" % (
            agent_id,
            entry["id"],
            entry.get("body") or "(none)",
        ), []
    sigs = " ".join(sig for sig, _st, _h in boxes) or "no box named"
    return "%s: report %s, boxes %s" % (agent_id, entry["id"], sigs), boxes


def report_citations(dead, metas, start, entries=None, store=None):
    """{item id: [citation line]} for `[(item id, worker id)]`: the worker's report id and box sigs, then one line per child of a coordinator (a meta whose parent is the worker)."""
    import wl_report

    store = wl_report.store_root(start) if store is None else store
    entries = wl_report.read_index(store) if entries is None else entries
    kids = children_map(metas)
    out = {}
    for item, worker in dead:
        lines = [_cite(store, entries, worker)[0]]
        lines += ["child " + _cite(store, entries, k)[0] for k in sorted(kids.get(worker, []))]
        out[item] = lines
    return out


_SIG_INDEX: dict[Any, Any] = {}


def _sig_index(entries, store):
    """{box sig: (report id, state, owed halves)} of the newest report naming each sig, built once per (store, index length, last id) and reused within the process. The key assumes the index is append-only and a captured report body is written once, so an in-place rewrite of an earlier body in the same process is not seen (a hook run is one process and a report is never rewritten). A Stop hook run calls item_box_citations once per item it cites; without the index each call re-read and re-parsed every captured report body (measured 2026-11-18: 6 calls, 35,220 report reads, 25,992 parse_tick calls, 35 s of a 90 s stop on a weeks-old session)."""
    key = (str(store), len(entries), str(entries[-1].get("id")) if entries else "")
    hit = _SIG_INDEX.get(key)
    if hit is not None:
        return hit
    found = {}
    for entry in entries:
        for sig, state, halves in _report_boxes(store, entry) or []:
            found[sig] = (entry["id"], state, halves)
    _SIG_INDEX.clear()
    _SIG_INDEX[key] = found
    return found


def item_box_citations(text, entries, store):
    """["report <rid> names box <sig> (<state>, owed <halves>)"] for each box sig `text` names that a captured report's TICK line names (the newest report per sig)."""
    named = set(re.findall(r"(?<![0-9a-z])([0-9a-f]{8})(?![0-9a-z])", text or ""))
    if not named:
        return []
    index = _sig_index(entries, store)
    found = {sig: index[sig] for sig in named if sig in index}
    return [
        "report %s names box %s (%s, owed %s)" % (rid, sig, state, ",".join(halves) or "nothing")
        for sig, (rid, state, halves) in sorted(found.items())
    ]


def land_staffed(root, worker, recs):
    """True when every record of `recs` (leased to the `land:<lease>` `worker`) waits on a lease the land queue holds: stamped `land_waiting` by classify_items, or listed in a pending or running entry while a drainer lives (`wl_landqueue.live_entries_at`, one queue fold per stop). An unreadable queue (None) staffs nothing."""
    lease_id = worker[len(LH.LAND_WORKER_PREFIX) :]
    if all(r.get("land_waiting") for r in recs):
        return True
    try:
        import wl_landqueue as LQ

        got = LQ.live_entries_at(root)
    except (ImportError, OSError, ValueError, RuntimeError):
        return False
    if not got:
        return False
    entries, drainer = got
    return bool(drainer) and lease_id in (entries or {})


def defect_rows(verdict):
    """{"writers", "silent", "unleased", "dead"}: the rendered rows each roster block quotes. Never truncated: a defect list is short by nature, and a capped one would hide the id the remedy needs."""
    rows = verdict.get("rows") or {}

    def lines(ids):
        return "\n".join("    " + row_line(rows[a]) for a in ids if a in rows) or "    (none)"

    status = []
    for w in verdict.get("status_due") or []:
        age, src = (verdict.get("status_rows") or {}).get(w, (None, "none"))
        coverer = next((c for _i, lw, c in verdict.get("covered") or [] if lw == w), w)
        status.append(
            "    %s: last status %s ago via %s%s"
            % (w, _mins(age), src, "" if coverer == w else "; its live descendant is %s" % coverer)
        )
    cites = verdict.get("dead_cites") or {}
    dead = [
        "    #%s leased to worker:%s, which is not live and has no live descendant%s"
        % (i, w, "".join("\n      " + c for c in cites.get(i) or []))
        for i, w, _c in verdict.get("leased_dead") or []
    ]
    # MERGED (operator ruling 2026-09-24, "Evidence counts as status"): a worker whose newest evidence is STATUS_PING_MIN old is the same fact as a silent one, so its status row rides the silent block rather than a second key.
    silent_ids = list(verdict.get("silent") or [])
    silent_rows = ["    " + row_line(rows[a]) for a in silent_ids if a in rows] + [
        ln
        for ln, w in zip(status, verdict.get("status_due") or [], strict=True)
        if w not in silent_ids
    ]
    return {
        "writers": lines(verdict.get("writers") or []),
        "silent": "\n".join(silent_rows) or "    (none)",
        "unleased": lines(verdict.get("unleased") or []),
        "dead": "\n".join(dead) or "    (none)",
    }


def summary_lines(verdict, limit=SUMMARY_ROWS_MAX):
    rows = verdict.get("rows") or {}
    order = list(verdict.get("writers") or []) + list(verdict.get("readers") or [])
    out = ["  " + row_line(rows[a]) for a in order[:limit] if a in rows]
    if len(order) > limit:
        out.append("  + %d more worker(s), all counted above" % (len(order) - limit))
    return out


def next_status_due(verdict, now=None):
    """HH:MMZ when the earliest leased worker next owes a status, or "now"."""
    now = time.time() if now is None else now
    ages = [a for a, _s in (verdict.get("status_rows") or {}).values() if a is not None]
    if not ages:
        return "now"
    left = STATUS_PING_MIN - max(ages)
    if left <= 0:
        return "now"
    return time.strftime("%H:%MZ", time.gmtime(now + left * 60))


def explain_lastevent(prefix):
    """The roster verdict for the last FULL Stop event of `prefix`, rendered. Read-only.

    The in-tree way to rerun an incident: it reads the `.lastevent-<prefix>.json` sidecar the Stop hook wrote, folds the store without syncing, loads the state doc without saving it, and prints what `roster()` concludes.
    """
    import wl_store as S

    start = C.project_start()
    worklist = C.worklist_for(start)
    side = worklist.with_suffix(".lastevent-%s.json" % prefix[:8])
    try:
        event = json.loads(side.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        return "ROSTER: cannot read %s (%s); no verdict" % (side, exc)
    sid = str(event.get("session_id") or prefix)
    fold = S.load(worklist, sync=False)
    state_doc = S.load_state(worklist, sid)
    v = roster(event, fold, sid, state_doc=state_doc, cwd=event.get("cwd") or str(start))
    lines = [
        "ROSTER %s: %d writer(s), %d reader(s), %d finished-but-listed, %d open item(s), from %s"
        % (
            v["state"],
            len(v["writers"]),
            len(v["readers"]),
            len(v["finished"]),
            len(v["open"]),
            side,
        )
    ]
    lines.extend(summary_lines(v, limit=len(v["rows"]) or 1))
    for label, items in (
        ("unleased writers", v["unleased"]),
        ("silent or no evidence", sorted(set(v["silent"]) | set(v["status_due"]))),
    ):
        if items:
            lines.append("  %s: %s" % (label, ", ".join(items)))
    lines.extend(
        "  leased dead: #%s on worker:%s (no live agent in its lineage)" % (i, w)
        for i, w, _c in v["leased_dead"]
    )
    lines.extend("  unknown: #%s on worker:%s (%s)" % (i, w, why) for i, w, why in v["unknown"])
    # THE REPLAY IS OLDER THAN THE TREE IT READS. The sidecar is the last stop's event, while the metas and transcripts are read as they are now, so an agent spawned after that stop is absent from the event and its lease reads as dead here. Said out loud rather than left to be mistaken for a verdict about the agent.
    try:
        since = side.stat().st_mtime
        later = sorted(
            aid
            for aid, m in load_metas(session_subagents_dir(event.get("cwd") or "", sid)).items()
            if m["spawned"] > since
        )
    except OSError:
        later = []
    if later:
        lines.append(
            "  NOTE: %d agent(s) were spawned or resumed after this event was written (%s), so "
            "the event may not list them and a lease on one can read as dead in this replay: %s"
            % (len(later), time.strftime("%H:%MZ", time.gmtime(since)), ", ".join(later))
        )
    return "\n".join(lines)


if __name__ == "__main__":
    # `python3 .claude/hooks/stop/wl_roster.py <session-prefix>`: the read-only incident replay.
    import sys

    if len(sys.argv) != 2:
        sys.exit("usage: wl_roster.py <session-prefix>   (replays the last full Stop event)")
    print(explain_lastevent(sys.argv[1]))
