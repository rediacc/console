"""wl_writersnow: the /r-writers round record, its half-hourly cadence check and the self-review seeds a repeat round hands its survey (agent/plans/PLAN-writers-now-cadence.md WN1-WN3, operator ruling #ac2de21f).

THE ROUND RECORD (WN1). `worklist.py --writers-now-start <me> <survey>` appends one JSON line to `agent/ledgers/writers-now-rounds.jsonl` at the start of every round: the round id, the session, the UTC start, the survey path, the seeds path and the seed count. Nothing else writes the ledger, and nothing rewrites a line.

THE CADENCE (WN2). `writers-now-due` (effort.json: an `on` row, so it blocks at `on` and is off at `off`) fires when this session has no COUNTING round younger than WINDOW_MIN minutes while the Promoted queue holds an open box. A row alone is not a round (operator report 2026-11-24: five hourly rows each copied the first round's survey with `cp` and ran none): a round counts once its survey file exists, was last written after the round's start, and differs from the previous round's survey, and a round whose survey is still missing counts as in progress for SURVEY_GRACE_MIN minutes, then stops counting (`judge_round`). `--writers-now-start` refuses a survey path that already holds the previous round's survey bytes, so the copy fails at the source. It stands down in the landing tree, whose babysit and merge phases work the one open PR and read no queue, in the merge phase of the development tree (the loop state `merged`, where the hook names the next branch first), and inside the window.

THE CAPACITY REFILL (operator asks 2026-11-25 and 2026-11-26). The clock alone left writer capacity idle for most of each window. `capacity` reads the newest round's survey (its section 4 `### Startable now` clusters, the CODE work presumed independent unless their file lists overlap), drops the clusters a box tick, an item of this session leased to a live agent, or an IN-FLIGHT lease binding already covers (`named_sigs`; operator ruling #48709b8c, F1), and `assess` turns that into one of two messages under the same `writers-now-due` key: REFILL (start a writer on EVERY free cluster from the existing survey, no new survey) while the roster counts fewer than CAPACITY_FLOOR live writers and a free cluster remains, whatever the clock says; and a new round due, by the clock above, or once a survey at least REFRESH_GAP_MIN minutes old has no free cluster left or REFRESH_TICKS of its boxes were ticked. A clock-due round below the floor also names the free slots and the current survey's unstaffed clusters (`short`), so writers start from the old survey while the new one runs.

THE LIVE STAFFING (operator order 2026-11-27). Rounds r77 to r81 each ended "no startable cluster" over 230 startable live boxes with no runner staffed for six hours, because the check read only the CODE clusters. `capacity` also counts each live target's startable boxes from the survey's section 1 rows (or its `## Staffing` table) and reads the worklist tokens `runner:<target>` (staffed) and `runner-hold:<target> [until:<clauses>] -- <reason>` (held for HOLD_MAX_MIN minutes from the item's creation, or with `until:` until every clause holds, when it reads `released` and counts as unstaffed: THE HOLD GRAMMAR below), target one of bench, hostinger, vm, prod, or a cluster id (`CL-<id>`, `READY-<plan>`) whose standing hold leaves the cluster out of `free`; `assess` orders STAFF RUNNERS for every unstaffed target ahead of any new survey. A cluster of a "blocked behind" subsection whose named blocker boxes have all closed joins the free clusters.

THE MECHANICAL READY VERDICT (operator order 2026-12-02). A survey's held clusters are its agent's reading, and on 2026-12-02 six rounds held or dropped eleven pricing `[writer]` boxes that `wl_boxready.ready_boxes` named ready. `start_round` writes that verdict beside the survey (`<survey stem>-ready.md`) for the survey agent, and `capacity` adds every ready box the survey left out of its startable clusters to the free work, one `READY-<plan>` cluster per plan (`missed_ready`). A box the survey's section 1 routed to a non-writer group (PRESENT, LIVE-*, GITHUB, TIME, OPERATOR) stays with that group, and a plan the survey names nowhere is outside a filtered round's scope (review 7d8f46bb.2, .4).

THE MOVEMENT TEST (agent/plans/PLAN-stop-hook-retro-20261202.md R20261202.2). An exhausted survey, or one REFRESH_TICKS of whose boxes read ticked, asks for a new round only once something moved since its round started: a change in the queue signature `start_round` records as `open_sig` (a sha256 over the sorted open Promoted sigs and the sorted ids of the open review findings), which every tick since the start changes. A landing that ticks nothing and brings no finding is not movement; HEAD time no longer counts, since 11 rounds of 2026-11-26 re-sorted 347 unchanged boxes while HEAD moved on every one; and a tick the survey's tables still list is no movement by itself, since a box ticked before the round started (a working-tree tick the survey read as IN-LEASE) ordered four re-surveys of an unchanged queue on 2026-12-03. The signature still moved on every tick and every finding, and 171 turns re-ordered a round over an exhausted survey in the window of agent/plans/PLAN-stop-hook-retro-20261209.md, so a round now also writes its sets beside its survey (`<survey stem>.sigs`: open sigs, threshold findings, standing holds) and `capacity` reads movement from them alone (`sets_moved`): an added sig, an added threshold finding or a released hold; the signature test remains for a row with no sidecar. An added finding is no movement while the review cluster it joins (CL-RF1) stands held or staffed (`review_cluster_held`, #4153c185).

THE STEERING (operator ruling ASKED:2026-12-09T13:53Z, item #98a26e6f). A free cluster the land's red limit would hold back (`steer_red`, an open area of the green marker) or whose files an unlanded lease already changed (`steer_overlap`, the lease snapshot the spawn guard reads), or that `block_plan_concurrency` would refuse on a live plan's Owns or mutex (`steer_plans`, its own `wl_planconc.spawn_verdict` over its own live-plan reading; worklist item #5fdb441a), is not offered, and an open area whose repair nothing carries is offered as a `REPAIR-<area>` cluster. The refill floor and the writer cap are unchanged.

THE MEMORY CAP (hint 4ae3cc79, 2026-12-03: a 9-agent wave in one 31 GB pane made systemd-oomd kill the desktop app). The floor of CAPACITY_FLOOR live writers is a trigger sized for slots, not for RAM, so the REFILL demand also reads MemAvailable: it asks for at most (available GB - MEM_SPARE_GB) / WRITER_MEM_GB more writers, and for none below that (docs/workstation-resources.md section 9).

THE COMPILED ROUND AND THE SKIP (operator ruling ASKED:2026-12-04T05:47Z). The survey compiler writes its survey with no agent, and a round whose compiled state is unchanged is recorded as a skip: the row reads `compiled: true, skip: true, state_sig, same_as, open_sig`, and its survey holds the previous round's bytes by construction. A compiled row is therefore judged by what it embeds, not by the copy tests: `judge_round` counts it when its survey file embeds the row's `state_sig` (`state_sig_line`, `embedded_state_sig`), and a skip row also needs `current_queue_sig(root)` to equal its `open_sig` and at most SKIP_CAP consecutive skip rows up to and including it, so the round after SKIP_CAP skips is a judged one (the UNSURE set is re-judged, about every 3 hours). `round_fields` gives the compiler the row fields of its next round, and `start_round(compiled=...)` records them; the copy tests of `judge_round` and the copy refusal of `start_round` stand for every row without `compiled`.

THE SEEDS (WN3). A repeat round re-surveys the same plan text, so work that surfaced only in this session's own records stays invisible to it. `collect_seeds` lists, since the previous round of this session (or LOOKBACK_H hours without one): the open items this session added or updated (not the ones a worker holds), the `BLOCKED_BY:` items whose every blocker is now closed (at any age), the per-commit review findings still open that were reviewed in the window, and the "owed", "outside Owns" and "for the lead" lines of the sub-agent reports `wl_report` captured for this session in the window. `--writers-now-start` writes them to `<survey stem>-seeds.md`, and the skill hands that file to the survey agent, which classifies every seed.
"""

from __future__ import annotations

import datetime
import hashlib
import json
import os
import pathlib
import re
import secrets
import sys
from typing import Any

import wl_core as C

LEDGER_REL = "agent/ledgers/writers-now-rounds.jsonl"
# The cadence: a round at least this often while Promoted boxes are open (operator ruling #ac2de21f set once per hour; operator request 2026-11-26 halved it, "make writers-now 2x more aggressive"; a second request the same day asked for 1.5x more, "Increase the writers-now pushing 1.5 times more").
WINDOW_MIN = 20
# How long a round whose survey file does not exist yet still counts with no liveness witness: 15 minutes at the 20-minute window (it was 50 at the hour window, 25 at the half-hour one, and shrank with each request, not by a fixed ratio), and a survey agent the hook sees running keeps its round counting up to SURVEY_LIVE_MAX_MIN.
SURVEY_GRACE_MIN = 15
# The most a liveness witness extends a missing survey: a surveyor measured at 21 to 48 minutes, so a task still naming the file after this long is a watcher or a reader, not the producer.
SURVEY_LIVE_MAX_MIN = 180
# Why a round does not count toward the cadence (judge_round), shown in the writers-now-due message.
WHY_COPIED_OLD = "its survey was written before the round started (a copied survey is not a round)"
WHY_COPIED_SAME = (
    "its survey has the same content as the previous round's (a copied survey is not a round)"
)
WHY_STATE_SIG = "its compiled survey does not embed the round's state_sig"
WHY_SKIP_MOVED = "it is a skip round and the queue signature moved since it was recorded"
# The most consecutive skip rounds (about 3 hours at the 20-minute window): the round after them is compiled and judged again, never skipped.
SKIP_CAP = 9
WHY_SKIP_CAP = (
    "it is a skip round after %d consecutive skip rounds (the next round is judged again)"
    % SKIP_CAP
)
# The line a compiled survey embeds (`state_sig_line`), read back whole: a 64-hex run after the key, with at most a few punctuation characters between (a colon, a backtick, an HTML comment's spacing).
STATE_SIG_RE = re.compile(r"\bstate_sig\b[^\w\n]{1,8}([0-9a-f]{64})(?![0-9A-Za-z])")
WHY_NEVER_WRITTEN = "survey never written within %d min of the start" % SURVEY_GRACE_MIN
WHY_TOO_OLD = "older than %d min" % WINDOW_MIN
COPIED_SURVEY_REFUSED = (
    "--writers-now-start: a copied survey is not a round. %(survey)s already holds the same bytes "
    "as the previous round's survey %(prev)s (sha256 %(digest)s). The writers-now-due check counts "
    "a round only once its survey agent writes a fresh survey after the start; name a new survey "
    "path and run the survey.\n"
)


class CopiedSurveyError(ValueError):
    """`--writers-now-start` was handed a survey path that already holds the previous round's survey."""


# The loop states the cadence stands down in (wl_prscope.LANDING and wl_prscope.MERGED, restated so this module imports no loop resolver).
LANDING_ROLE = "landing"
MERGED_KIND = "merged"
# How far back the seeds reach when this session has no earlier round.
LOOKBACK_H = 12
# Bounds on the seeds file, so one chatty report cannot bury the rest, and one source cannot bury the other two: past KIND_MAX a source gives one `more` seed naming how many it held back and where they are read.
REPORT_LINES_MAX = 8
KIND_MAX = 40
# Where the held-back seeds of each source are read in full.
MORE_WHERE = {
    "armed": "worklist.py --armed-list <me>",
    "report": "worklist.py --reports --list --all",
    "item": "worklist.py --list --open <me>",
    "unblocked": "worklist.py --list --open <me>",
    "review": "worklist.py --review-mark <me>",
}
SEED_TEXT_MAX = 240

# The report lines a seed is made from: an owed half (a TICK line's `owed=` that is not `-` counts, `owed=-` does not), an edit outside the writer's Owns, and anything addressed to the lead.
REPORT_SEED_RE = re.compile(
    r"\bowed=(?!-)|\boutside\s+(?:\w+\s+)?owns\b|\bfor\s+the\s+lead\b", re.IGNORECASE
)
# A line that reports nothing outside the Owns ("Outside Owns: nothing.", "Nothing was needed outside the Owns list.") names no work, so it is no seed (2026-12-08: three such lines were UNSURE rows of one round).
REPORT_NIL_RE = re.compile(
    r"\boutside\s+(?:\w+\s+)?owns\b\W*(?:nothing|none)\b|\b(?:nothing|none)\b[^.]{0,40}\boutside\s+(?:\w+\s+){0,2}owns\b",
    re.IGNORECASE,
)
# A matched line that is a markdown heading, ends with a colon (a trailing `**` allowed) or is wholly bold (`**...**`, `__...__`) owns the block under it, up to the next heading.
REPORT_HEAD_RE = re.compile(
    r"^\s*#{1,6}\s|:\s*(?:\*\*|__)?\s*$|^\s*(?:\*\*[^*].*\*\*|__[^_].*__)\s*$"
)
OPEN_FINDING = "open"
# An item a worker holds (`[>]`) is in flight, not missed work; `[ ]` and `[?]` are the open states a seed comes from.
SEED_ITEM_STATES = (" ", "?")


# ---- the round ledger -------------------------------------------------------------


def ledger_path(root) -> pathlib.Path:
    return pathlib.Path(root) / LEDGER_REL


def read_rounds(root) -> list[dict]:
    """Every parseable round row, oldest first. An absent ledger is no round yet ([]); an unparseable line is skipped, as every event-log reader here does; any other read failure raises."""
    path = ledger_path(root)
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return []
    rows = []
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict) and row.get("session") and C.parse_stamp(row.get("at")):
            rows.append(row)
    return rows


def last_round(rows, session) -> dict | None:
    """The newest row of `session`, or None. A row counts when its session prefix-matches either way (wl_core.same_session) or names a proven pre-compaction id of this session (wl_core.owned_by_me), so a compaction does not make the hour's round vanish."""
    mine = [
        r
        for r in rows
        if C.same_session(str(r["session"]), str(session))
        or C.owned_by_me(str(r["session"]), str(session))
    ]
    return max(mine, key=lambda r: C.parse_stamp(r["at"])) if mine else None


def seeds_path_for(survey) -> pathlib.Path:
    """`<survey stem>-seeds.md` beside the survey: `/tmp/writers-now/<branch>-<stamp>.md` gives `/tmp/writers-now/<branch>-<stamp>-seeds.md`."""
    p = pathlib.Path(survey)
    return p.with_name(p.stem + "-seeds.md")


def survey_file(root, survey) -> pathlib.Path:
    """The survey path of a round row, a relative one read against the project root."""
    p = pathlib.Path(str(survey))
    return p if p.is_absolute() else pathlib.Path(root) / p


def survey_digest(path) -> str | None:
    """The sha256 of a survey file's bytes, or None when it does not exist. Any other read failure raises."""
    try:
        return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()
    except FileNotFoundError:
        return None


def _mine(rows, session) -> list[dict]:
    """The rows of `session` (prefix match either way, or a proven pre-compaction id), oldest first."""
    return sorted(
        (
            r
            for r in rows
            if C.same_session(str(r["session"]), str(session))
            or C.owned_by_me(str(r["session"]), str(session))
        ),
        key=lambda r: C.parse_stamp(r["at"]),
    )


def _started(row) -> float:
    """The round's start as an epoch float: the exact `started` the verb records, else the second-resolution `at`."""
    got = row.get("started")
    if isinstance(got, (int, float)):
        return float(got)
    return C.parse_stamp(row["at"]).timestamp()


def _prev_digest(root, row, prev) -> str | None:
    """The previous round's survey digest: the one recorded at this round's start, else the previous survey file read now (rows written before the digest was recorded)."""
    got = row.get("prev_survey_digest")
    if got:
        return str(got)
    if prev is None:
        return None
    return survey_digest(survey_file(root, prev["survey"]))


def _names_file(name, text) -> bool:
    """True when `text` names the file `name` as a whole file name: not as the tail or head of a longer one (`s-r4.md` inside `s-r40.md`, or `my-s.md` for `s.md`). A task that merely reads the survey still matches, which SURVEY_LIVE_MAX_MIN bounds (review ec1021d6.4)."""
    return re.search(r"(?<![\w.-])%s(?![\w-])" % re.escape(name), text) is not None


def survey_live(row, prompts, items, live_worker_ids) -> bool:
    """True when something verifiably live is still producing `row`'s survey.

    Two witnesses, either enough: a live task whose first prompt (an agent) or description (a shell) names the survey file, matched on its basename so a relative and an absolute spelling both hit; or a `[>]` item leased to a live worker whose text, last note or lease note names the round id. `prompts` is {task_id: text} for the live tasks of this session, every agent type included (the survey agent is read-only by brief), `items` the worklist fold's records.
    """
    name = pathlib.Path(str(row.get("survey") or "")).name
    if name and any(_names_file(name, str(text or "")) for text in (prompts or {}).values()):
        return True
    rid = str(row.get("round") or "")
    if not rid:
        return False
    live = set(live_worker_ids or ())
    for rec in items or ():
        if rec.get("state") != ">" or rec.get("worker") not in live:
            continue
        if any(rid in str(rec.get(k) or "") for k in ("text", "lastnote", "lease_note")):
            return True
    return False


def state_sig_line(state_sig) -> str:
    """The line a compiled survey embeds so `judge_round` can tie the file to its round row."""
    return "state_sig: %s" % state_sig


def embedded_state_sig(text) -> str | None:
    """The state_sig a survey text embeds (the first `state_sig` key followed by a whole 64-hex run), or None."""
    got = STATE_SIG_RE.search(text or "")
    return got.group(1) if got else None


def is_compiled(row) -> bool:
    return row.get("compiled") is True


def is_skip(row) -> bool:
    """True for a compiled skip row. The `skip` flag on a row that is not `compiled` buys nothing."""
    return is_compiled(row) and row.get("skip") is True


def skip_run(rows) -> int:
    """How many consecutive skip rows end `rows` (one session's rows, oldest first)."""
    n = 0
    for row in reversed(list(rows or ())):
        if not is_skip(row):
            break
        n += 1
    return n


# The read failures this process has already said, one (read, exception type) each: a stop judges several rows against the same unreadable queue, and one line names it.
_SAID: set = set()


def _failure(exc) -> str:
    """ "<Type>: <message>" of a caught read failure, the form `ready_error` records."""
    return "%s: %s" % (type(exc).__name__, str(exc)[:200])


def _say_read_failure(what, exc, consequence) -> str:
    """One stderr line naming a failed read and the answer taken instead, once per read and exception type in a process; returns `_failure(exc)` for the caller's own record. Every reader below keeps the answer that errs toward work (an unknown queue signature counts as moved, so no round is skipped on a guess), and the failure is said instead of swallowed: a queue that never reads otherwise looks like one that moves every round."""
    text = _failure(exc)
    key = (what, type(exc).__name__)
    if key not in _SAID:
        _SAID.add(key)
        print("wl_writersnow: %s failed (%s); %s" % (what, text, consequence), file=sys.stderr)
    return text


def _queue_sig_now(root) -> str | None:
    """The queue signature as it stands, for a compiled row's skip judgment: `current_queue_sig(root, None)`, the two-argument call `start_round` makes (None reads the review records), and None when the read raises, as `start_round` treats it: an unknown signature counts as moved, and the exception is named on stderr (`_say_read_failure`)."""
    try:
        return current_queue_sig(root, None)
    except Exception as exc:
        _say_read_failure(
            "the skip judgment's queue signature read",
            exc,
            "the signature counts as moved, so the compiled round is judged and never skipped",
        )
        return None


def _judge_compiled(root, row, before) -> str:
    """`judge_round` for a compiled row: the survey file must embed the row's state_sig (a missing file embeds none, and no grace applies, since no agent is producing it); a skip row must also sit within SKIP_CAP consecutive skips and on an unmoved queue signature (unknown on either side counts as moved)."""
    want = row.get("state_sig")
    try:
        text = survey_file(root, row["survey"]).read_text(encoding="utf-8")
    except (FileNotFoundError, UnicodeDecodeError):
        return WHY_STATE_SIG
    if not want or embedded_state_sig(text) != str(want):
        return WHY_STATE_SIG
    if not is_skip(row):
        return ""
    if skip_run(before) >= SKIP_CAP:
        return WHY_SKIP_CAP
    then = row.get("open_sig")
    if not then or _queue_sig_now(root) != then:
        return WHY_SKIP_MOVED
    return ""


def round_fields(root, session, state_sig, now, quiet=True, rows=None) -> dict:
    """The contract fields of the compiler's next round row, for `start_round(compiled=...)`: `compiled: true`, `skip`, `state_sig` and `same_as` (`open_sig` is recorded by `start_round`).

    `skip` is True when all of these hold: `quiet` (the compiler found no free startable cluster, no unstaffed target and no unjudged UNSURE row); this session's previous round is a compiled one with the same `state_sig` that still counts (`judge_round`) on the queue signature it recorded; and fewer than SKIP_CAP consecutive skip rows end the session's rounds. `same_as` then names the judged round the state was last compiled in (the previous row's own `same_as` when that row is a skip), and is None otherwise. `rows` defaults to the ledger read now.
    """
    mine = _mine(read_rounds(root) if rows is None else rows, session)
    fields = {"compiled": True, "skip": False, "state_sig": state_sig, "same_as": None}
    if not quiet or not mine or not state_sig:
        return fields
    prev = mine[-1]
    if not is_compiled(prev) or prev.get("state_sig") != state_sig:
        return fields
    if skip_run(mine) >= SKIP_CAP:
        return fields
    if judge_round(root, prev, mine[-2] if len(mine) > 1 else None, now, before=mine[:-1]):
        return fields
    then = prev.get("open_sig")
    if not then or _queue_sig_now(root) != then:
        return fields
    fields["skip"] = True
    fields["same_as"] = (prev.get("same_as") if is_skip(prev) else None) or prev.get("round")
    return fields


def judge_round(root, row, prev, now, survey_live=False, before=None) -> str:
    """Why `row` does not count toward the cadence, or "" when it counts. `prev` is this session's round before it (or None), `before` every round of the session before it, oldest first (None reads as `prev` alone, which cannot reach the skip cap). A compiled row is judged by `_judge_compiled` and by nothing below. A missing survey counts while `survey_live` holds for up to SURVEY_LIVE_MAX_MIN minutes (a live agent or a live-leased item is still producing it), and otherwise for SURVEY_GRACE_MIN minutes after the start, then stops; a survey last written at or before the start is a copy; a survey with the previous round's bytes is a copy.

    Liveness first, the timer as fallback: surveys were measured at 21 to 48 minutes, so a 50-minute grace left a 2-minute margin over a load-dependent duration, and a slower survey fired the check while its agent was visibly working (agent/plans/PLAN-stop-hook-retro-20261125.md friction 3).
    """
    if is_compiled(row):
        return _judge_compiled(root, row, ([prev] if prev else []) if before is None else before)
    path = survey_file(root, row["survey"])
    try:
        mtime = path.stat().st_mtime
    except FileNotFoundError:
        age = (now - C.parse_stamp(row["at"])).total_seconds() / 60.0
        if survey_live and age < SURVEY_LIVE_MAX_MIN:
            return ""
        return "" if age < SURVEY_GRACE_MIN else WHY_NEVER_WRITTEN
    if mtime <= _started(row):
        return WHY_COPIED_OLD
    prev_digest = _prev_digest(root, row, prev)
    if prev_digest and survey_digest(path) == prev_digest:
        return WHY_COPIED_SAME
    return ""


def new_round_id() -> str:
    return secrets.token_hex(4)


def append_round(root, session, survey, now, round_id=None, **extra) -> dict:
    """Append one round row and return it. One `os.write` of one line onto an O_APPEND handle, so two sessions starting rounds at once each keep their own line whenever the write goes down whole. Only a SHORT write (a disk filling mid-line) is continued with further writes, and a second session's append may land between those, so that one row can come out split across lines; `read_rounds` then skips both fragments, the same as any torn line (review 66ac6d0f.1)."""
    row = {
        "round": round_id or new_round_id(),
        "session": str(session),
        "at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "survey": str(survey),
        **extra,
    }
    path = ledger_path(root)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o644)
    try:
        # A short write (a disk filling mid-line) would leave the line unterminated and join the next append onto it, so the rest is written until the whole line is down.
        pending = (json.dumps(row, separators=(",", ":")) + "\n").encode("utf-8")
        while pending:
            pending = pending[os.write(fd, pending) :]
    finally:
        os.close(fd)
    return row


# ---- the cadence check (WN2) ------------------------------------------------------


def stand_down(loop) -> str:
    """Why the cadence is silent for this loop state (a wl_prscope.LoopState or None), or "": the landing tree, or the merge phase."""
    if loop is None:
        return ""
    if getattr(loop, "role", "") == LANDING_ROLE:
        return "the landing tree"
    if getattr(loop, "kind", "") == MERGED_KIND:
        return "the merge phase"
    return ""


def due(rows, session, now, open_boxes, loop=None, root=None, live=None) -> tuple[bool, dict]:
    """(fires, facts) for `writers-now-due`: fires when `open_boxes` (the Promoted queue's open boxes) is above zero, no stand-down applies, and this session has no round younger than WINDOW_MIN minutes that counts (judge_round; survey paths read against `root`, default the project root). `live`, when given, is a callable row -> bool (survey_live bound to the stop's live tasks and fold); without it every round falls back to the timer. `facts` carries the newest round, its age in minutes (None without one), why it does not count (`not_counted`), the open count and the stand-down reason."""
    if root is None:
        root = C.project_root(C.project_start()) or os.getcwd()
    root = pathlib.Path(root)
    mine = _mine(rows, session)
    last = mine[-1] if mine else None
    age = None if last is None else (now - C.parse_stamp(last["at"])).total_seconds() / 60.0
    facts = {
        "last": last,
        "age": age,
        "open": int(open_boxes),
        "why": stand_down(loop),
        "not_counted": "",
    }
    if facts["why"] or open_boxes <= 0:
        return False, facts
    if last is None:
        return True, facts
    # Newest first, only the rounds inside the window: the first that counts clears the check.
    for i in range(len(mine) - 1, -1, -1):
        row = mine[i]
        if (now - C.parse_stamp(row["at"])).total_seconds() / 60.0 >= WINDOW_MIN:
            break
        why = judge_round(
            root,
            row,
            mine[i - 1] if i else None,
            now,
            bool(live(row)) if live else False,
            before=mine[:i],
        )
        if not why:
            return False, facts
        if row is last:
            facts["not_counted"] = why
    if not facts["not_counted"]:
        facts["not_counted"] = WHY_TOO_OLD
    return True, facts


# The persisted answers of `promoted_open` and of the review half of `current_queue_sig` (`wl_boxready.verdict_get`), each under the sha256 of what it reads.
OPEN_COUNT_FILE = "promoted-open"
BOX_SIGS_FILE = "promoted-box-sigs"
REVIEW_IDS_FILE = "review-open-ids"
BLOCKING_IDS_FILE = "review-blocking-ids"
PERSISTED_KEEP = 8


def _plans_key(root) -> str:
    """The sha256 a reading of the Promoted plans is kept under: the entries of agent/plans (QUEUE.md included) and its `_done/` by name, size and mtime, and `wl_boxready.code_stamp`."""
    import wl_boxready as BR
    import wl_planqueue as PQ

    where = pathlib.Path(root)
    return BR.verdict_digest(
        [
            BR.VERDICT_KEY_VERSION,
            os.path.realpath(str(root)),
            BR.stat_rows(where / "agent" / "plans"),
            BR.stat_rows(where / PQ.PROGRESS_DONE_DIR),
            BR.code_stamp(),
        ]
    )


def promoted_open(root) -> int:
    """The open boxes of the Promoted entries of agent/plans/QUEUE.md, each plan counted once (wl_planqueue.promoted_progress). A QUEUE.md that cannot be read raises, and so does a Promoted plan whose counts cannot be read (ValueError naming each): a plan that adds 0 would let the cadence stay silent over open boxes, and the callers send a raise to the read-failure note (review bd9a688e.1).

    The count reads QUEUE.md and the plan files under agent/plans and its `_done/`, so it is kept under `_plans_key`, and an unchanged queue counts nothing again. A raise is never kept."""
    import wl_boxready as BR

    key = _plans_key(root)
    kept = BR.verdict_get(OPEN_COUNT_FILE, root, key)
    if isinstance(kept, int):
        return kept
    count = _promoted_open(root)
    BR.verdict_put(OPEN_COUNT_FILE, root, key, count, keep=PERSISTED_KEEP)
    return count


def _promoted_open(root) -> int:
    import wl_planqueue as PQ

    text = (pathlib.Path(root) / PQ.QUEUE_REL).read_text(encoding="utf-8")
    seen: dict[str, int] = {}
    unreadable: dict[str, str] = {}
    for row in PQ.promoted_progress(root, text):
        if row.why:
            unreadable.setdefault(row.rel, row.why)
        else:
            seen.setdefault(row.rel, row.opened)
    if unreadable:
        raise ValueError(
            "Promoted plan counts cannot be read: %s"
            % "; ".join("%s (%s)" % (rel, why) for rel, why in sorted(unreadable.items()))
        )
    return sum(seen.values())


def due_fields(facts, me8) -> dict:
    """The fields of worklist_messages.V_WRITERS_NOW_DUE for a firing `due`."""
    last = facts["last"]
    if last is None:
        shown = "none this session"
    else:
        shown = "round %s at %s, %d min ago, not counted: %s" % (
            last.get("round"),
            last["at"],
            int(facts["age"]),
            facts.get("not_counted") or WHY_TOO_OLD,
        )
    return {"last": shown, "open": facts["open"], "window": WINDOW_MIN, "who": me8}


def refresh_fields(facts, cap, why, me8) -> dict:
    """The fields of worklist_messages.V_WRITERS_NOW_REFRESH for a round due by `assess`'s survey rules (exhaustion or ticks), where the newest round still counts: `last` names it and its survey's age, without a `not counted` reason."""
    last = facts.get("last") or {}
    return {
        "last": "round %s at %s, survey %d min old"
        % (cap.get("round"), last.get("at", "?"), int(cap.get("age") or 0)),
        "open": facts["open"],
        "who": me8,
        "reason": why,
    }


# ---- the capacity refill -------------------------------------------------------
#
# WHY (operator ask 2026-11-25: many writers started in the last round, and almost all had already finished). Writers finish in 5 to 25 minutes, so a clock that asks for a round only once per window leaves capacity idle for most of it. The survey a round already wrote still names startable clusters nobody took; `capacity` reads them, and the check asks for writers from that survey (REFILL) before it asks for a new survey. Operator request 2026-11-26 ("we still have hundreds of waiting tasks ... they're mostly independent already") raised the floor from 6 to 8, made the refill staff every free cluster rather than only up to the floor, and cut the refresh numbers from 15 boxes and 15 minutes to 8 and 8. The request of the same day asking for 1.5 times more pushing then moved the floor to 12 (CAPACITY_FLOOR), the refresh numbers to 5 boxes and 5 minutes (REFRESH_TICKS, REFRESH_GAP_MIN) and the window to 20 minutes.

# The live-writer floor: below it, every unstaffed startable cluster of the current survey is named to start, clock or no clock. A trigger, not a ceiling: there is no writer limit (agent/plans/PLAN-unlimited-writers.md).
CAPACITY_FLOOR = 12
# Boxes ticked in the Promoted plans since the newest survey was written that make it stale enough to re-survey before the window closes (was 15).
REFRESH_TICKS = 5
# How long a survey stands before its exhaustion or its tick count asks for the next one (was 15): without the floor, a survey whose every startable cluster is already staffed or blocked would ask for a new survey at every stop.
REFRESH_GAP_MIN = 5
# How many free clusters one message lists before it says how many more the survey holds.
REFILL_LIST_MAX = 16
# The memory cap on a REFILL (hint 4ae3cc79): a writer sub-agent with its test runner costs about 3 GB, and the host keeps 6 GB spare, so the demand is at most (MemAvailable in GB - MEM_SPARE_GB) // WRITER_MEM_GB more writers (docs/workstation-resources.md section 9). MemAvailable already holds back what the live writers use, so the room is for NEW writers.
WRITER_MEM_GB = 3
MEM_SPARE_GB = 6
MEMINFO_PATH = "/proc/meminfo"
MEM_AVAILABLE_RE = re.compile(r"^MemAvailable:\s+(\d+)\s+kB\s*$", re.MULTILINE)
# The survey's cluster section (`## 4. CODE boxes ...`, or `## CODE boxes ...` with no number, the shape every survey of 2026-12-02 wrote) and the rows of its startable run: a bullet (`- **CL-<id> (...)**: <plan> <BOX> <sig8> + ... Files: ...`) or a table row (`| CL-<id> | <plan> | <boxes> | <files> | ... |`).
CLUSTERS_HEAD_RE = re.compile(
    r"^## (?:\d+\.\s*)?CODE boxes clustered by shared files", re.MULTILINE | re.IGNORECASE
)
# A startable run opens at a `###` heading that starts with "Startable now" in any case (`### STARTABLE now (not staffed, blockers closed)`) and ends at the next heading.
STARTABLE_HEAD_RE = re.compile(r"^###\s+startable[- ]now\b", re.IGNORECASE)
CLUSTER_RE = re.compile(r"^- \*\*(CL-[A-Za-z0-9_.-]+)[^*]*\*\*:\s*(.*)$")
TABLE_CLUSTER_RE = re.compile(r"^\|\s*(CL-[A-Za-z0-9_.-]+)\s*\|(.*)$")
# A table column whose header names files: its cells list paths, never the cluster's boxes.
FILES_COLUMN_RE = re.compile(r"files|shared", re.IGNORECASE)
# A box row of the survey's plan tables, whose first cell is the box sig.
TABLE_SIG_RE = re.compile(r"^\|\s*([0-9a-f]{8})\s*\|", re.MULTILINE)
# An 8-hex token; a `#` in front makes it an item id, not a box sig.
SIG_TOKEN_RE = re.compile(r"(?<![#0-9A-Za-z])([0-9a-f]{8})(?![0-9A-Za-z])")
# The one item state that staffs a cluster: leased, and only to a live agent (`named_sigs`). An open or deferred item is a note, not a writer: three stale notes of 2026-12-03 (#992e3ad0, #e1ebd1c7, #51edd9b7) named the sigs of 7 clusters and kept `ready-unstaffed` silent over them (operator ruling #48709b8c, F1).
STAFFING_STATES = (">",)
CLUSTER_HEAD_MAX = 140
FILES_MAX = 300
WHY_EXHAUSTED = "the survey of round %s has no unstaffed startable cluster left"
WHY_TICKED = "%d box(es) ticked in the Promoted plans since round %s's survey (refresh at %d)"
WHY_CLOCK = "no counting round in the last %d minutes" % WINDOW_MIN


def parse_survey(text) -> tuple[list[dict] | None, set[str]]:
    """(startable clusters, box sigs of the plan tables) of one survey.

    The clusters are the `CL-` rows of each startable run under section 4 (`STARTABLE_HEAD_RE`), up to the first bold paragraph (the review-finding, in-flight and lead blocks) or the next heading, bullets and table rows alike (`cluster_rows`); an id seen twice counts once. Each carries its id, its `files` as written (`cluster_files`, "" when the row names none), the sigs named before `Files:` (outside a table's files column) that a plan table lists (so a commit sha or a date is never read as a box), and that head clipped. None when the section or a startable heading is missing: an unreadable layout is unknown, never an empty survey.
    """
    text = text or ""
    sigs = set(TABLE_SIG_RE.findall(text))
    body = _section(text, CLUSTERS_HEAD_RE)
    if body is None:
        return None, sigs
    runs = [rows for heading, rows in cluster_rows(body) if STARTABLE_HEAD_RE.match(heading)]
    if not runs:
        return None, sigs
    files = cluster_files(body)
    clusters: list[dict[str, Any]] = []
    seen: set[str] = set()
    for cid, head in (row for rows in runs for row in rows):
        if cid in seen:
            continue
        seen.add(cid)
        named = list(dict.fromkeys(t for t in SIG_TOKEN_RE.findall(head) if t in sigs))
        shape = {"id": cid, "sigs": named, "head": _clip_to(head), "files": files.get(cid, "")}
        if named:
            clusters.append(shape)
        elif REVIEW_BOX_RE.search(head):
            # A review-finding cluster (`box none`) names no plan sig; it is staffed by an item naming its id (see `capacity`).
            clusters.append({**shape, "review": True, "findings": FINDING_ID_RE.findall(head)})
    return clusters, sigs


def cluster_files(body) -> dict[str, str]:
    """{cluster id: its files as written} of section 4's body: the text after `Files:` of a bullet, or the cells of a table row under each column whose header names files (the part `cluster_rows` cuts from the head). The first row of an id wins."""
    out: dict[str, str] = {}
    files_cols: set[int] = set()
    for ln in (body or "").splitlines():
        if ln.startswith("#"):
            files_cols = set()
            continue
        if ln.startswith("|"):
            cells = [c.strip() for c in ln.strip().strip("|").split("|")]
            if TABLE_CLUSTER_RE.match(ln.strip()) is None:
                if cells and cells[0].lower() == "id":
                    files_cols = {i for i, c in enumerate(cells) if FILES_COLUMN_RE.search(c)}
                continue
            cid = cells[0]
            got = "; ".join(c for i, c in enumerate(cells) if i in files_cols and c)
            if not got and "Files:" in ln:
                got = ln.split("Files:", 1)[1].strip().strip("|").strip()
        else:
            hit = CLUSTER_RE.match(ln) or HELD_BULLET_RE.match(ln)
            if not hit:
                continue
            cid = hit.group(1)
            got = ln.split("Files:", 1)[1].strip() if "Files:" in ln else ""
        out.setdefault(cid, _clip_to(got, FILES_MAX))
    return out


def cluster_rows(body) -> list[tuple[str, list[tuple[str, str]]]]:
    """[(`###` heading, [(cluster id, head)])] of section 4's body, one entry per subsection. A row is a bullet (`- **CL-X ...**: head`, `- CL-X: head`, the head cut at `Files:`) or a table row (`| CL-X | cell | ... |`, the head its cells joined with every column whose header names files or shared files left out). A run ends at a heading or a bold paragraph."""
    out: list[tuple[str, list[tuple[str, str]]]] = []
    rows: list[tuple[str, str]] | None = None
    files_cols: set[int] = set()
    for ln in body.splitlines():
        if ln.startswith("#"):
            rows = []
            files_cols = set()
            out.append((ln.strip(), rows))
            continue
        if rows is None:
            continue
        if ln.startswith("**"):
            rows = None
            continue
        if ln.startswith("|"):
            cells = [c.strip() for c in ln.strip().strip("|").split("|")]
            got = TABLE_CLUSTER_RE.match(ln.strip())
            if got is None:
                if cells and cells[0].lower() == "id":
                    files_cols = {i for i, c in enumerate(cells) if FILES_COLUMN_RE.search(c)}
                continue
            head = " | ".join(c for i, c in enumerate(cells[1:], 1) if i not in files_cols)
            rows.append((cells[0], head.split("Files:", 1)[0].strip()))
            continue
        got = CLUSTER_RE.match(ln) or HELD_BULLET_RE.match(ln)
        if got:
            rows.append((got.group(1), got.group(2).split("Files:", 1)[0].lstrip("*: ").strip()))
    return out


REVIEW_BOX_RE = re.compile(r"\bbox none\b", re.IGNORECASE)
# A per-commit review finding id (`0badc0de.1`) in a review cluster's row.
FINDING_ID_RE = re.compile(r"(?<![0-9a-f.])[0-9a-f]{8}\.\d+(?!\d|\.\d)")


def review_staffed(items, session, since) -> list[str]:
    """The text, one string per item, of this session's items of any state first written at or after `since` (the round's start): a review cluster an item of the round names is staffed or done, never free."""
    out = []
    for rec in items or ():
        if not C.owned_by_me(rec.get("owner"), session):
            continue
        first = C.parse_stamp(rec.get("first"))
        if first is None or first < since:
            continue
        out.append(" ".join(str(rec.get(k) or "") for k in ("text", "lastnote", "lease_note")))
    return out


def findings_staffed(items, session, findings) -> bool:
    """Whether one in-flight item of this session, written at any time, names every finding id of a review cluster. A rerun of a round's final write records a new round, and `review_staffed` counts only items first written after the latest round began, so the item that staffed the cluster just before the rerun stopped counting (2026-12-07, round 5cfd42b2's refill of CL-RF1 beside #c06a1f3b)."""
    wanted = [f for f in findings or () if f]
    if not wanted:
        return False
    for rec in items or ():
        if rec.get("state") not in STAFFING_STATES or not C.owned_by_me(rec.get("owner"), session):
            continue
        text = " ".join(str(rec.get(k) or "") for k in ("text", "lastnote", "lease_note"))
        if all(re.search(r"(?<![0-9a-f.])" + re.escape(f) + r"(?!\d|\.\d)", text) for f in wanted):
            return True
    return False


def review_cluster_staffed(staffed, items, session, cluster, review_ids=()) -> bool:
    """Whether the review cluster `cluster` (a `parse_survey` dict with `id` and `findings`) is staffed: an item written since the round began names its id (`staffed`, the texts `review_staffed` returns), or one in-flight item of this session names every one of its finding ids (`findings_staffed`). The one decision `capacity` and the survey compiler (`wl_survey.compile_survey`, which lists the review cluster as free) both make, so the verb and the hook cannot disagree on the same items."""
    return _names_cluster(staffed, cluster["id"], review_ids) or findings_staffed(
        items, session, cluster.get("findings")
    )


def _id_re(raw, extendable=False):
    """A pattern for the cluster id `raw` in any spelling (`CL-W-CI`, `CL W CI`, `cl_w_ci`): its alphanumeric tokens in order, any run of other characters between them, and no letter or digit on either side. Unless `extendable`, an id continued by a hyphen or underscore and one more token (`CL-W-CI` inside `CL-W-CI-PY-1`) is the start of a longer id and does not match."""
    tokens = re.findall(r"[A-Za-z0-9]+", str(raw or ""))
    tail = r"(?![A-Za-z0-9])" + ("" if extendable else r"(?![-_][A-Za-z0-9])")
    return re.compile(
        r"(?<![A-Za-z0-9])" + r"[^A-Za-z0-9]+".join(map(re.escape, tokens)) + tail, re.IGNORECASE
    )


def _names_cluster(texts, own, all_review) -> bool:
    """Whether one of `texts` (the text of one item each) names the review cluster id `own`. An occurrence of `own` that continues into a longer id does not name it: by a hyphen or underscore and another token (`CL-W-CI-PY-1` beside `CL-W-CI`, whether or not the survey lists the longer one, ac243a48.2), or by the spelling of a longer survey cluster id (`CL W CI PY 1`). Another occurrence in the same text still names it (`CL-W-CI and CL-W-CI-PY-1`, ac243a48.3). A longer id is one `own` begins at the start of, with whole tokens only (f6904b91.1)."""
    own_tokens = re.findall(r"[A-Za-z0-9]+", str(own or ""))
    if not own_tokens:
        return False
    longer = [
        _id_re(o, extendable=True)
        for o in all_review
        if o != own and re.findall(r"[A-Za-z0-9]+", str(o))[: len(own_tokens)] == own_tokens
    ]
    pattern = _id_re(own)
    for text in texts:
        for hit in pattern.finditer(text):
            if not any(m.start() == hit.start() for rx in longer for m in rx.finditer(text)):
                return True
    return False


def _clip_to(text, limit=CLUSTER_HEAD_MAX) -> str:
    one = " ".join(str(text or "").split())
    return one if len(one) <= limit else one[: limit - 3] + "..."


def named_sigs(items, session, agents=(), bound=()) -> set[str]:
    """The box sigs that staff a cluster: the 8-hex tokens (text, last note, lease note) of this session's `[>]` items whose worker is one of `agents` (the live agent ids, `live_agent_ids`), and every sig of `bound` (the boxes an IN-FLIGHT lease binding holds, `bound_sigs`).

    Nothing else staffs: an open or deferred item, an item leased to a shell, to `lead`, to a `land:<lease>` or `queue` placeholder or to a worker that is gone names a sig without anyone working it (operator ruling #48709b8c, F1).
    """
    agents = {str(a) for a in agents or () if a}
    out: set[str] = set(bound or ())
    for rec in items or ():
        if rec.get("state") not in STAFFING_STATES or not C.owned_by_me(rec.get("owner"), session):
            continue
        if str(rec.get("worker") or "") not in agents:
            continue
        for k in ("text", "lastnote", "lease_note"):
            out.update(SIG_TOKEN_RE.findall(str(rec.get(k) or "")))
    return out


def live_agent_ids(root, session, live_ids) -> set[str]:
    """The ids of `live_ids` that are agents: the ones with a subagent meta file of `session` (`wl_roster.load_metas` over `wl_roster.session_subagents_dir`, workflow agents included). A shell id, `lead` and a placeholder have none; a subagents directory that cannot be located gives no agent."""
    ids = {str(i) for i in live_ids or () if i}
    if not ids:
        return set()
    import wl_roster as R

    return ids & set(R.load_metas(R.session_subagents_dir(str(root), session)))


def in_flight_sigs(bindings) -> set[str]:
    """The sigs of the boxes whose lease binding is IN-FLIGHT, from `wl_boxaudit.bindings` rows; the state is compared against `wl_boxaudit.IN_FLIGHT`, never a copy of its spelling."""
    import wl_boxaudit as BA

    return {
        str(row.get("sig") or sig)
        for (_rel, sig), row in (bindings or {}).items()
        if row.get("state") == BA.IN_FLIGHT
    }


def bound_sigs(root, items) -> set[str]:
    """The sigs of the open boxes an IN-FLIGHT lease binding holds (`wl_boxaudit.bindings`): an unlanded lease commit's `Plan-Box:` trailer, or a live, dirty or held lease that declares the box (agent/plans/PLAN-box-lease-binding.md D1)."""
    import wl_boxaudit as BA

    return in_flight_sigs(BA.bindings(root, items=list(items or ())))


def settled_sigs(bindings) -> set[str]:
    """The sigs of the open boxes whose code is bound but whose next step is no writer: LANDED-AWAITING-TICK (the judge reads it) and JUDGED-PARTIAL with a non-code remainder (it owes a live run, CI, a push or the operator). `capacity` drops them from every cluster's unticked sigs, so the refill never frees a box only a judgement or a tick closes (agent/plans/PLAN-box-lease-binding.md D3). A JUDGED-PARTIAL box with a code remainder is ready work again and is not settled; the rule is `wl_boxready.binding_skip`'s, so the two readings cannot drift."""
    import wl_boxaudit as BA
    import wl_boxready

    return {
        str(row.get("sig") or sig)
        for (_rel, sig), row in (bindings or {}).items()
        if row.get("state") in (BA.LANDED_AWAITING_TICK, BA.JUDGED_PARTIAL)
        and wl_boxready.binding_skip(row)
    }


def settled_bound_sigs(root, items) -> set[str]:
    """`settled_sigs` of `wl_boxaudit.bindings` read for `items`."""
    import wl_boxaudit as BA

    return settled_sigs(BA.bindings(root, items=list(items or ())))


def promoted_box_sigs(root) -> tuple[set[str], set[str]]:
    """(done, open): the sigs of every ticked box of the Promoted plans (a plan moved to `_done/` is read there) minus any sig still open in one of them, and the sigs still open in one of them.

    Boxes with identical text in two plans (the `LP-bench [live]` receipts) share one sig: ticked in one plan and open in another, it is not done, and counting it as done made every survey that lists the open one read as "ticked since". A QUEUE.md that cannot be read raises; a plan file that is gone adds nothing. Read once per `wl_worktrees.run_memo()` scope per checkout (the done sigs, the open sigs and the queue signature each asked for it), each caller getting its own sets, and kept under `_plans_key` (BOX_SIGS_FILE), so an unchanged queue parses nothing again. A raise is never kept.
    """
    import wl_worktrees as W

    done, still_open = W.memoized(
        ("promoted_box_sigs", os.path.realpath(str(root))), lambda: _kept_box_sigs(root)
    )
    return set(done), set(still_open)


def _kept_box_sigs(root) -> tuple[frozenset[str], frozenset[str]]:
    """`_promoted_box_sigs`, served from BOX_SIGS_FILE under `_plans_key` when it holds this key."""
    import wl_boxready as BR

    key = _plans_key(root)
    kept = BR.verdict_get(BOX_SIGS_FILE, root, key)
    if isinstance(kept, list) and len(kept) == 2 and all(isinstance(part, list) for part in kept):
        return frozenset(map(str, kept[0])), frozenset(map(str, kept[1]))
    done, still_open = _promoted_box_sigs(root)
    BR.verdict_put(
        BOX_SIGS_FILE, root, key, [sorted(done), sorted(still_open)], keep=PERSISTED_KEEP
    )
    return done, still_open


def _promoted_box_sigs(root) -> tuple[frozenset[str], frozenset[str]]:
    import wl_planqueue as PQ
    import wl_planrec as PR

    root = pathlib.Path(root)
    text = (root / PQ.QUEUE_REL).read_text(encoding="utf-8")
    done: set[str] = set()
    still_open: set[str] = set()
    for rel in dict.fromkeys(rel for _num, rel in PQ.promoted_numbered(text)):
        path = root / rel
        if not path.is_file():
            path = root / PQ.PROGRESS_DONE_DIR / path.name
        if path.is_file():
            body = path.read_text(encoding="utf-8")
            done.update(sig for _i, _l, _b, sig in PR.done_boxes(body))
            still_open.update(sig for _i, _l, _b, sig in PR.open_boxes(body))
    return frozenset(done - still_open), frozenset(still_open)


def promoted_done_sigs(root) -> set[str]:
    """The ticked sigs of `promoted_box_sigs`: what a survey's table sig counts as ticked since."""
    return promoted_box_sigs(root)[0]


def promoted_open_sigs(root) -> set[str]:
    """The open sigs of `promoted_box_sigs`: what a held cluster's blocker counts as still open (`held_clusters`)."""
    return promoted_box_sigs(root)[1]


# ---- the live staffing and the held clusters ------------------------------------
#
# WHY (operator order 2026-11-27T03:3xZ, "fix the writers-now for also future sessions so when we have hundreds of boxes, we should not make the same mistake(s)"). The Promoted queue held 347 open boxes, 56 of them CODE and every CODE cluster held, 104 LIVE-BENCH, 52 LIVE-VM, 40 LIVE-HOSTINGER and 34 LIVE-PROD. The check read only the CODE clusters, so rounds r77 to r81 each closed as "no startable cluster" and ordered another survey while no live runner had been staffed for about six hours, and the box count did not move. Held clusters stayed held round after round because each survey copied the table forward and nothing re-checked whether the blocker had closed. So the live targets are first-class here: a target with startable boxes that no runner item staffs and no fresh hold holds orders STAFF RUNNERS ahead of any new survey, and a held cluster whose every named blocker box has closed counts as free.

# The live targets and the survey group each reads; a runner is briefed from the section 5 list of that group.
LIVE_TARGETS = ("bench", "hostinger", "vm", "prod")
TARGET_GROUP = {
    "bench": "LIVE-BENCH",
    "hostinger": "LIVE-HOSTINGER",
    "vm": "LIVE-VM",
    "prod": "LIVE-PROD",
}
GROUP_TARGET = {g: t for t, g in TARGET_GROUP.items()}
# The two groups a live box of any target takes when the proof cycle cannot collect it (`wl_survey`, THE ACCEPT ROUTE, worklist #e1ff7b2e): VMCHECK-SUITE is owed to the vm:check receipt the proof cycle's vm lane writes, HAND-DRILL is run by hand on the target its group cell names (`HAND-DRILL (on bench)`). Neither is in GROUP_TARGET, so `target_counts` reads neither; the compiled `## Staffing` table, which the hook reads first, counts the free VMCHECK-SUITE boxes under vm (operator ruling ASKED:2026-12-17T05:50Z, `wl_survey._targets`).
OFF_RUNNER_GROUPS = ("VMCHECK-SUITE", "HAND-DRILL")
# THE HAND DRILLS ARE STAFFED (operator order ASKED:2026-12-17T13:26Z: an idle session is reminded to run the open hand drills, and one failure never stops the rest). A startable HAND-DRILL box raises its target's demand like a LIVE box: `drill_counts` reads it from section 1 by the `(on <target>)` behind the token, the compiled `## Staffing` cell carries it as DRILL_CELL, and `staffing_order` names the survey's `### HAND-DRILL` list as the runner's brief. A `runner:<target>` or `runner-hold:<target>` item settles it the same way. Before this, 289 HAND-DRILL boxes raised no demand and an idle lead waiting on writers stopped with all of them untouched.
DRILL_GROUP_ON_RE = re.compile(r"^\s*HAND-DRILL\s*\(on\s+([a-z]+)\)")
# The `## Staffing` cell fragment of a target's startable hand drills, written by `wl_survey.render` and read back by `staffing_table`.
DRILL_CELL = "%d run by hand"
DRILL_CELL_RE = re.compile(r"(\d+) run by hand")
# The line `staffing_order` and `staff_fields` print under a target with startable hand drills.
DRILL_BRIEF = (
    "    %d of them run by hand: brief from the survey's `### HAND-DRILL` list, the rows `(on %s)`; "
    "the runner records evidence per box (--box-note, the TICK line), never ticks or commits, and "
    "on a failure records it and continues with the next box"
)
# The other spellings a `## Staffing` table's first cell may use.
TARGET_ALIASES = {
    "bench": "bench",
    "hostinger": "hostinger",
    "vm": "vm",
    "vm fleet": "vm",
    "fleet": "vm",
    "prod": "prod",
    "production": "prod",
}
SURVEY_GROUPS = (
    "CODE",
    "PRESENT",
    "LIVE-BENCH",
    "LIVE-VM",
    "LIVE-HOSTINGER",
    "LIVE-PROD",
    *OFF_RUNNER_GROUPS,
    "GITHUB",
    "TIME",
    "OPERATOR",
    "CONTINGENT",
)
# A section 1 row: `| sig8 | box | group | needs | evidence |`; the group and needs cells are read by their first token.
ROW_RE = re.compile(r"^\|\s*([0-9a-f]{8})\s*\|[^|]*\|([^|]*)\|([^|]*)\|", re.MULTILINE)
GROUP_TOKEN_RE = re.compile(r"^\s*(%s)(?![\w-])" % "|".join(re.escape(g) for g in SURVEY_GROUPS))
NEEDS_TOKEN_RE = re.compile(r"^\s*(none|bench-deploy|verified-vmcheck|pushed-head)(?![\w-])")
SECTION1_RE = re.compile(r"^## 1\.[^\n]*$", re.MULTILINE)
STAFFING_HEAD_RE = re.compile(r"^## Staffing\b[^\n]*$", re.MULTILINE)
NEXT_H2_RE = re.compile(r"^## ", re.MULTILINE)
# The worklist tokens (r-writers.md, "An empty round"). `runner:<target>` on an open or leased item of this session staffs the target while its worker is live or the item moved in the last RUNNER_RECENT_MIN minutes; `runner-hold:<target> -- <reason>` on an open, deferred or leased item holds it for HOLD_MAX_MIN minutes after the item's creation, so a hold expires and never parks a target for good.
# A token followed by an item id (`runner:vm #b201a49d`) names another item's runner, as a note citing it does, and staffs nothing (measured on r81: a ci:quick item's note "the VERIFIED vm:check comes from runner:vm #b201a49d" read as a vm runner). The fold keeps an item's text and only its LAST note, so the claim belongs in the `--add` text, where a later note or an auto-lease cannot overwrite it.
# A token counts only when it opens the text, after an optional `(prefix)` session tag: a token quoted mid-sentence by a report (item #b70b434e) is prose, not a runner or a hold.
TEXT_OPEN_RE = r"\A\s*(?:\([^)\n]*\)\s*)?"
RUNNER_TOKEN_RE = re.compile(
    TEXT_OPEN_RE + r"runner:(bench|hostinger|vm|prod)(?![\w-])(?!\s+#[0-9a-f]{6,})"
)
# A cluster the survey or `capacity` names (`CL-<id>`, `READY-<plan>`, `REPAIR-<area>`) takes the same hold when it cannot start (another lease owns its files, or its box is not doable in a lease): the `ready-unstaffed` check then leaves it out of `free` while the hold stands (`held_cluster_ids`), where an open note no longer staffs it.
HOLD_CLUSTER_RE = r"(?:CL|READY|REPAIR)-[A-Za-z0-9_.-]+"
# Any other name holds only itself (item #4eac7404: `runner-hold:ciquick-measurements until:item:8f3901c5 -- ...`, item #53463464, never parsed): `runner_status` keys it by its name, which no live target and no cluster id equals, so it never staffs or holds a target it does not name. A name starts and ends with a letter or digit, so `CL-` is none.
HOLD_NAME_RE = r"[A-Za-z0-9](?:[A-Za-z0-9_.-]*[A-Za-z0-9])?"
# THE HOLD GRAMMAR (operator rulings ASKED:2026-12-04, item #57610e77). `runner-hold:<target> until:<clause>[,<clause>] -- <reason>`, the target a live target, a cluster id (HOLD_CLUSTER_RE) or any other name (HOLD_NAME_RE), the clauses `lease:<id>` (the lease landed), `commit:<sha7-40>` (on the branch, as an ancestor of HEAD or through a `cherry picked from commit <sha>` line), `item:<id>` (the worklist item closed) and `box:<plan>#<sig8>` (the box ticked). A hold was prose before: its age was the only release, and a note re-stamped that age, so a stale hold could park a target for good. The groups are (target, the `until:` spec or "", reason).


def near_target(name) -> str:
    """The live target `name` misspells, else "": one insertion, deletion, substitution or adjacent swap away, or equal ignoring case (review d673d86d.1). Such a named hold holds nothing, so `--add` refuses it; `bench-proof` and `vmcheck` are no near miss."""
    if name in LIVE_TARGETS:
        return ""
    low = name.lower()
    for target in LIVE_TARGETS:
        if low == target:
            return target
        if abs(len(low) - len(target)) > 1:
            continue
        if len(low) == len(target):
            diff = [i for i, (a, b) in enumerate(zip(low, target, strict=True)) if a != b]
            if len(diff) == 1 or (
                len(diff) == 2
                and diff[1] == diff[0] + 1
                and low[diff[0]] == target[diff[1]]
                and low[diff[1]] == target[diff[0]]
            ):
                return target
            continue
        short, long_ = sorted((low, target), key=len)
        if any(long_[:i] + long_[i + 1 :] == short for i in range(len(long_))):
            return target
    return ""


HOLD_TOKEN_RE = re.compile(
    TEXT_OPEN_RE
    + r"runner-hold:(%s)(?:\s+until:(\S+))?\s+--\s+(\S[^\n]*?)(?=\s+runner(?:-hold)?:|$)"
    % HOLD_NAME_RE,
    re.MULTILINE,
)
UNTIL_REF_RES = {
    # A lease is `<session8>-<n>`, a bare `<n>`, or an agent-named lease `agent-<hex>` (the harness names an isolated writer's tree that way).
    "lease": re.compile(r"(?:[0-9a-f]{8}-)?\d+|agent-[0-9a-f]{12,20}"),
    "commit": re.compile(r"[0-9a-f]{7,40}"),
    "item": re.compile(r"#?[0-9a-f]{6,16}"),
    "box": re.compile(r"[^\s#,]+#[0-9a-f]{8}"),
}
# What a clause reads as once it holds, and while it does not.
UNTIL_WORDS = {
    "lease": ("landed", "not landed"),
    "commit": ("on the branch", "not on the branch"),
    "item": ("closed", "open"),
    "box": ("ticked", "open"),
}
# The kind of a clause no reader knows: it never resolves, so its hold stays held and says so.
UNTIL_UNKNOWN = "?"
UNTIL_GRAMMAR = "lease:<id>, commit:<sha>, item:<id> or box:<plan>#<sig8>"
RUNNER_RECENT_MIN = 45
# A prose hold (no `until:`) lives HOLD_MAX_MIN minutes from the item's creation; a hold with `until:` lives until its clauses hold, HOLD_UNTIL_MAX_MIN minutes at most.
HOLD_MAX_MIN = 120
HOLD_UNTIL_MAX_MIN = 24 * 60
HOLD_REASON_MAX = 100
# How far back the `cherry picked from commit` lines of the branch are read for a `commit:` clause.
CHERRY_SINCE = "120.days.ago"
PLAN_DIRS = ("agent/plans", "agent/plans/_done", "agent/plans/_removed")
RUNNER_STATES = (" ", ">")
HOLD_STATES = (" ", "?", ">")
# Production is counted like every other live target (operator ruling ASKED:2026-12-17T05:50Z, "All of production", after ASKED:2026-12-08T05:52Z allowed every target): no held-by-default state, so a startable prod box with no `runner:prod` item and no live hold is unstaffed.
# A held cluster's blockers: its `BOX:<plan>#<sig8>` tokens when it names any, else its bare 8-hex tokens that are not its own CODE boxes.
BOX_TOKEN_RE = re.compile(r"\bBOX:[^\s#]*#([0-9a-f]{8})(?![0-9A-Za-z])")
HELD_HEAD_RE = re.compile(r"^###\s.*\bblocked behind\b", re.IGNORECASE)
HELD_BULLET_RE = re.compile(r"^- (?:\*\*)?(CL-[A-Za-z0-9_-]+)(.*)$")


def _section(text, head_re) -> str | None:
    """The body of the level-2 section `head_re` opens, up to the next level-2 heading; None when the heading is absent."""
    text = text or ""
    m = head_re.search(text)
    if not m:
        return None
    nxt = NEXT_H2_RE.search(text, m.end())
    return text[m.end() : nxt.start() if nxt else len(text)]


def survey_rows(text) -> dict[str, tuple[str, str]]:
    """{sig: (group, needs)} of the survey's section 1 plan tables (the whole text when the survey has no `## 1.` heading). A row whose group cell names no survey group is not a plan row (the section 4 cluster table shares the first column); a needs cell with no known value reads as "". The first row of a sig wins."""
    body = _section(text, SECTION1_RE)
    if body is None:
        body = text or ""
    out: dict[str, tuple[str, str]] = {}
    for sig, group_cell, needs_cell in ROW_RE.findall(body):
        g = GROUP_TOKEN_RE.match(group_cell)
        if not g or sig in out:
            continue
        n = NEEDS_TOKEN_RE.match(needs_cell)
        out[sig] = (g.group(1), n.group(1) if n else "")
    return out


def drill_counts(text, done, vm_verified=None) -> dict[str, int]:
    """{target: count} of the startable HAND-DRILL boxes of the survey's section 1 (the whole text when it has no `## 1.` heading), each read by the `(on <target>)` behind its group token and its needs cell, the ticked `done` sigs left out; startable by `startable_for` as a LIVE box of that target is. The first row of a sig wins, as in `survey_rows`."""
    body = _section(text, SECTION1_RE)
    if body is None:
        body = text or ""
    out = dict.fromkeys(LIVE_TARGETS, 0)
    seen: set[str] = set()
    for sig, group_cell, needs_cell in ROW_RE.findall(body):
        if sig in seen or not GROUP_TOKEN_RE.match(group_cell):
            continue
        seen.add(sig)
        m = DRILL_GROUP_ON_RE.match(group_cell)
        if not m or sig in done:
            continue
        target = TARGET_ALIASES.get(m.group(1))
        n = NEEDS_TOKEN_RE.match(needs_cell)
        if target and startable_for(target, n.group(1) if n else "", vm_verified):
            out[target] += 1
    return out


def startable_for(target, needs, vm_verified) -> bool:
    """Whether a box of `target` whose `Needs:` is `needs` can start now: `none` for every target; `bench-deploy` for bench, whose runner deploys first; `verified-vmcheck` for vm, whose runner runs vm:check first, and for the others once `vm_verified()` answers that a VERIFIED vm:check receipt covers HEAD; `pushed-head` (and an unreadable value) never."""
    if needs == "none":
        return True
    if needs == "bench-deploy":
        return target == "bench"
    if needs == "verified-vmcheck":
        return target == "vm" or bool(vm_verified and vm_verified())
    return False


def target_counts(rows, done, vm_verified=None) -> dict[str, dict[str, int]]:
    """{target: {needs: count}} of the startable live boxes among `rows` (survey_rows), the ticked `done` sigs left out. `vm_verified` is asked at most once, and only for a non-vm `verified-vmcheck` row."""
    cached: dict[str, bool] = {}

    def verified() -> bool:
        if "v" not in cached:
            cached["v"] = bool(vm_verified and vm_verified())
        return cached["v"]

    out: dict[str, dict[str, int]] = {t: {} for t in LIVE_TARGETS}
    for sig, (group, needs) in rows.items():
        target = GROUP_TARGET.get(group)
        if target is None or sig in done:
            continue
        if startable_for(target, needs, verified):
            out[target][needs] = out[target].get(needs, 0) + 1
    return out


def staffing_table(text, drills=None) -> dict[str, int] | None:
    """{target: startable} of the survey's `## Staffing` table (`target | startable | runner item or hold reason`), or None without the section. Only the startable counts are read: whether a target is staffed or held is always derived from the worklist items, never from a survey that may have copied it forward. `drills`, a dict, takes {target: the DRILL_CELL count} of each row that carries one."""
    body = _section(text, STAFFING_HEAD_RE)
    if body is None:
        return None
    out: dict[str, int] = {}
    for line in body.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) < 2:
            continue
        name = cells[0].strip("*` ").lower()
        target = TARGET_ALIASES.get(name) or GROUP_TARGET.get(name.upper())
        num = re.match(r"\d+", cells[1])
        if target and num:
            out[target] = int(num.group(0))
            drill = DRILL_CELL_RE.search(cells[1])
            if drill and drills is not None:
                drills[target] = int(drill.group(1))
    return out


def _upd_min(rec, now) -> float | None:
    """Minutes since the item's last update (its first write when it has none); None when neither stamp reads."""
    stamp = C.parse_stamp(rec.get("upd")) or C.parse_stamp(rec.get("first"))
    return None if stamp is None else (now - stamp).total_seconds() / 60.0


def parse_until(spec) -> list[tuple[str, str]]:
    """[(kind, ref)] of a hold's `until:` spec (`lease:320,item:#ab12cd34`), a leading `#` of an item ref dropped. A clause whose kind or ref no reader knows comes back as (UNTIL_UNKNOWN, <the clause as written>)."""
    out = []
    for part in str(spec or "").split(","):
        raw = part.strip()
        if not raw:
            continue
        kind, _sep, ref = raw.partition(":")
        ref_re = UNTIL_REF_RES.get(kind)
        if ref_re is None or not ref_re.fullmatch(ref):
            out.append((UNTIL_UNKNOWN, raw))
        else:
            out.append((kind, ref.lstrip("#") if kind == "item" else ref))
    return out


def hold_tokens(text) -> list[tuple[str, list[tuple[str, str]], str]]:
    """[(target, clauses, reason)] of every `runner-hold:` token in `text`, `clauses` the `parse_until` rows of its `until:` spec ([] for a prose hold). The reader `--add` uses to warn about a hold with no `until:` and to refuse one naming an unknown lease or item (`hold_resolver` answers None for those)."""
    return [(t, parse_until(spec), reason) for t, spec, reason in HOLD_TOKEN_RE.findall(text or "")]


def _answer(got) -> tuple[bool | None, str]:
    """A resolver's answer as (verdict, why): it may return the bare verdict or the pair."""
    if isinstance(got, tuple):
        verdict, why = (*got, "")[:2]
    else:
        verdict, why = got, ""
    return (verdict if isinstance(verdict, bool) else None), str(why or "")


def judge_until(clauses, resolve=None) -> tuple[bool | None, str]:
    """(verdict, text) of a hold's clauses: (True, "lease:320 landed, item:ab closed") when every clause holds; (None, ...) when one cannot be read, naming each such clause and why; else (False, ...) naming each clause that does not hold yet. `resolve(kind, ref)` is the reader (`hold_resolver`); without one, and for a clause of an unknown kind, the clause is unreadable. A resolver that raises is an unreadable clause, never a released hold."""
    done, waiting, unread = [], [], []
    for kind, ref in clauses:
        name = ref if kind == UNTIL_UNKNOWN else "%s:%s" % (kind, ref)
        if kind == UNTIL_UNKNOWN:
            verdict, why = None, "not a clause (%s)" % UNTIL_GRAMMAR
        elif resolve is None:
            verdict, why = None, "no reader was handed in"
        else:
            try:
                verdict, why = _answer(resolve(kind, ref))
            except Exception as exc:
                verdict, why = None, "%s: %s" % (type(exc).__name__, str(exc)[:80])
        if verdict is True:
            # A reader may name what made the clause hold (a landed lease's commit), which the close line then carries as `--tick` evidence.
            done.append("%s %s%s" % (name, UNTIL_WORDS[kind][0], " (%s)" % why if why else ""))
        elif verdict is False:
            waiting.append("%s %s%s" % (name, UNTIL_WORDS[kind][1], " (%s)" % why if why else ""))
        else:
            unread.append("%s unreadable%s" % (name, ": %s" % why if why else ""))
    if unread:
        return None, ", ".join(unread + waiting)
    if waiting:
        return False, ", ".join(waiting)
    return (True, ", ".join(done)) if done else (None, "no clause")


def _hold_age(rec, now, in_own, has_until) -> float | None:
    """Minutes a hold has stood. A hold in the item's own text ages from the item's creation, and so does a prose hold wherever it is written, so a later note never extends it. A hold with `until:` written in a note ages from the item's last update: the fold keeps only the last note, so that stamp is the note that carries it."""
    if has_until and not in_own:
        return _upd_min(rec, now)
    stamp = C.parse_stamp(rec.get("first")) or C.parse_stamp(rec.get("upd"))
    return None if stamp is None else (now - stamp).total_seconds() / 60.0


def lapsed_holds(items, session, now, resolve=None) -> dict[str, list[dict]]:
    """{live target: [{id, until, why}]} of this session's holds that reached HOLD_UNTIL_MAX_MIN while a clause still reads as not met. The cap ends such a hold once a day because its reason may have changed; the item stays open, so a note with a fresh reason renews it (`_hold_age`). A hold whose clauses are met, one with an unreadable clause and a prose hold are left out: nothing shows that they still hold."""
    out: dict[str, dict[str, dict]] = {}
    for rec in items or ():
        if rec.get("state") not in HOLD_STATES or not C.owned_by_me(rec.get("owner"), session):
            continue
        own = str(rec.get("basetext") or rec.get("text") or "")
        notes = "\n".join(str(rec.get(k) or "") for k in ("lastnote", "lease_note"))
        for in_own, part in ((True, own), (False, notes)):
            for target, clauses, _reason in hold_tokens(part):
                if target not in LIVE_TARGETS or not clauses:
                    continue
                stood = _hold_age(rec, now, in_own, True)
                if stood is None or stood < HOLD_UNTIL_MAX_MIN:
                    continue
                verdict, why = judge_until(clauses, resolve)
                if verdict is False:
                    iid = str(rec.get("id"))
                    until = ",".join("%s:%s" % c for c in clauses)
                    out.setdefault(target, {})[iid] = {"id": iid, "until": until, "why": why}
    return {target: list(rows.values()) for target, rows in out.items()}


def renewals(cap, targets, me8) -> str:
    """The `N_HOLD_RENEW` lines of the lapsed holds (`cap["lapsed"]`) on `targets`, "" with none."""
    import worklist_messages as M

    lapsed = (cap or {}).get("lapsed") or {}
    return "".join(
        M.N_HOLD_RENEW % {**row, "target": t, "me": me8, "hours": HOLD_UNTIL_MAX_MIN // 60}
        for t in targets
        for row in lapsed.get(t) or ()
    )


def _git_rc(root, *args) -> tuple[int, str]:
    """(exit code, stdout) of one read-only git call in `root`, run through `wl_core.git_run` (its HEAD-keyed cache answers a cacheable query while the state it was read at holds); (-1, "") when git cannot run."""
    got = C.git_run(root, args, timeout=20, opts=("--no-optional-locks",))
    if got is None:
        return -1, ""
    return got[0], got[1].decode("utf-8", errors="replace")


def _lease_untouched(root, lease_id) -> bool:
    """True when the lease's tree still stands and every repository in it sits at the commit it was cut at: no writer has committed there yet, so it has landed nothing."""
    import wl_worktrees

    world = wl_worktrees.read_world(root)
    repos = world["leases"].get(lease_id) or {}
    base = (world["records"].get(lease_id) or {}).get("base") or {}
    return (
        bool(repos)
        and bool(base)
        and all(
            row.get("head") and row.get("head") == base.get(repo) for repo, row in repos.items()
        )
    )


LEASE_ID_RE = re.compile(r"^([0-9a-f]{8})-(\d+)$")


def _lease_collected(root, lease_id) -> bool:
    """True when the lease has neither tree nor record left and the same session holds a lease or a record with a higher number: it was cut and then collected. Only the collector removes a lease, and it keeps any tree holding an unlanded commit or a dirty path, so a collected lease has landed whatever it held. A number above every known one is a lease not cut yet, which stays unknown."""
    import wl_worktrees

    got = LEASE_ID_RE.match(lease_id)
    if not got:
        return False
    world = wl_worktrees.read_world(root)
    known = set(world["leases"]) | set(world["records"])
    if lease_id in known or lease_id in set(world["dirs"]):
        return False
    numbers = [
        int(m.group(2)) for m in map(LEASE_ID_RE.match, known) if m and m.group(1) == got.group(1)
    ]
    return any(n > int(got.group(2)) for n in numbers)


# The `why` of a landed lease whose landed commit no console commit names: `staffing_order`'s close line then carries this template instead of a line `--tick` refuses for naming no commit.
LANDED_SHA_UNKNOWN = "commit:<landed sha>"


def _lease_landed_sha(root, lease_id) -> str:
    """The 12-hex sha of the newest console commit of the last CHERRY_SINCE that landed `lease_id`: one carrying the `Lease: <id>` trailer the lander stamps on each pick (rediacc_ci/dev/land_blame.py), or the `chore(<sm>): land lease <id> commits` gitlink commit of a submodule-only lease. "" when none does or git does not read. Both patterns are anchored to a whole line, so `Depends-On-Lease: <id>` and a longer id sharing the prefix never match."""
    lid = re.escape(lease_id)
    rc, out = _git_rc(
        root,
        "log",
        "-1",
        "--format=%H",
        "--since=%s" % CHERRY_SINCE,
        "-E",
        "--grep=^Lease: %s$" % lid,
        "--grep=^chore\\([^)]*\\): land lease %s commits$" % lid,
        "HEAD",
    )
    sha = out.strip() if rc == 0 else ""
    return sha[:12] if re.fullmatch(r"[0-9a-f]{40,64}", sha) else ""


def _landed(root, lease_id) -> tuple[bool, str]:
    """(True, "commit:<sha12>") for a landed lease, the commit `--tick` reads as the evidence that closes its hold (2026-12-07: a close line naming no commit was refused by `--tick`); LANDED_SHA_UNKNOWN when no commit names the lease."""
    sha = _lease_landed_sha(root, lease_id)
    return True, ("commit:%s" % sha) if sha else LANDED_SHA_UNKNOWN


def landing_entry(root, lease_id) -> int | None:
    """The number of the land-queue entry whose batch over `lease_id` runs now (`land_queue.fold` state running with no `batch` event, and `entry_phase` running or starting, so a live drainer holds it), else None. A root with no git common dir holds no queue, so nothing lands there (None); a queue file that does not read raises, which the resolver turns into an unreadable clause."""
    import wl_landqueue

    lq = wl_landqueue._land_queue()
    try:
        common = lq.common_dir(root)
    except RuntimeError:
        return None
    for n, entry in wl_landqueue.reading(lq, "fold", common).items():
        if entry.get("state") != "running" or "batch_rc" in entry:
            continue
        if lease_id in (entry.get("ids") or ()) and lq.entry_phase(common, entry) in (
            "running",
            "starting",
        ):
            return n
    return None


def _not_while_landing(root, lease_id, landed) -> tuple[bool | None, str]:
    """`landed` unless a land-queue entry over `lease_id` still runs (`landing_entry`): its picks reach HEAD minutes before the batch's gates, accept commands and gc end, and `lease_landed` reads "holds nothing to land" from the first pick on (Stop-hook misfire #4e3efd3b: lease d778be9d-849's picks landed at 12:31:32Z, entry 1254 ran until 12:34:33Z, and at 12:32:49Z the IDLE CAPACITY block and the survey read three `until:lease:d778be9d-849` holds as released)."""
    n = landing_entry(root, lease_id)
    if n is not None:
        return False, "lease %s is landing (land-queue entry %d runs)" % (lease_id, n)
    return landed


def _read_lease(root, session, ref) -> tuple[bool | None, str]:
    import wl_handover

    lease_id = ref if "-" in ref else "%s-%s" % (str(session or "")[:8], ref)
    got = wl_handover.lease_landed(root, lease_id)
    if got is None:
        why = wl_handover.UNREADABLE.get(lease_id)
        if not why and _lease_collected(root, lease_id):
            return _not_while_landing(root, lease_id, _landed(root, lease_id))
        # A harness lease (`agent-<hex>`) has no number for `_lease_collected` to compare, so once landed and collected it left no record at all; a landed commit naming it (`Lease: <id>`) is the landing record (2026-12-17: lease agent-a406bba01d6371011, landed as 2524b589c4, starved its bench hold as unreadable).
        if not why and _lease_landed_sha(root, lease_id):
            return _not_while_landing(root, lease_id, _landed(root, lease_id))
        why = why or "no such lease is known, or its state does not read"
        return None, "lease %s: %s" % (lease_id, why)
    # `lease_landed` answers "holds nothing to land", which a lease cut a minute ago also does.
    if got and _lease_untouched(root, lease_id):
        return False, "lease %s has no commit yet" % lease_id
    return _not_while_landing(root, lease_id, _landed(root, lease_id)) if got else (got, "")


def _read_commit(root, ref) -> tuple[bool | None, str]:
    rc, _out = _git_rc(root, "merge-base", "--is-ancestor", ref, "HEAD")
    if rc == 0:
        return True, ""
    if rc < 0 or _git_rc(root, "rev-parse", "--verify", "--quiet", "HEAD^{commit}")[0] != 0:
        return None, "git does not read HEAD here"
    rc, out = _git_rc(
        root,
        "log",
        "-1",
        "--format=%H",
        "--since=%s" % CHERRY_SINCE,
        "-F",
        "--grep=cherry picked from commit %s" % ref,
        "HEAD",
    )
    if rc != 0:
        return None, "git log failed"
    return bool(out.strip()), ""


def _read_item(items, ref) -> tuple[bool | None, str]:
    import wl_leasehelp

    ref = ref.lstrip("#")
    hits = [r for r in items or () if str(r.get("id") or "") == ref]
    if not hits:
        hits = [r for r in items or () if str(r.get("id") or "").startswith(ref)]
    if len(hits) != 1:
        return None, "%s item matches #%s" % ("no" if not hits else "more than one", ref)
    return hits[0].get("state") in wl_leasehelp.CLOSED_STATES, ""


def _read_box(root, ref) -> tuple[bool | None, str]:
    import wl_armed

    plan, _sep, sig = ref.rpartition("#")
    name = pathlib.PurePosixPath(plan).name
    name = name if name.startswith("PLAN-") else "PLAN-" + name
    name = name if name.endswith(".md") else name + ".md"
    paths = [pathlib.Path(root) / d / name for d in PLAN_DIRS]
    if "/" in plan:
        paths.insert(0, pathlib.Path(root) / plan)
    found = False
    for path in paths:
        try:
            text = path.read_text(encoding="utf-8")
        except OSError:
            continue
        found = True
        # A plan moved to `_done/` leaves a stub with no box behind, so an absent sig reads on.
        state = wl_armed.box_state(text, sig)
        if state != "absent":
            return state == "done", ""
    return None, ("%s holds no box %s" % (name, sig)) if found else ("no plan file %s" % name)


def hold_resolver(root, items=(), session=""):
    """The real reader of a hold's `until:` clauses: `resolve(kind, ref) -> (verdict, why)`, the callable `runner_status(..., resolve=)`, `live_targets` and `wl_survey.compile_survey` take. Each answer is read once per resolver and nothing is read before the first call, so a world with no `until:` hold costs nothing.

    - `lease`, ref `<session8>-<n>` or the bare `<n>` of this `session`: `wl_handover.lease_landed`, True once the lease holds nothing to land, with `commit:<sha12>` of the commit that landed it as the why (`_landed`). A lease whose tree still sits at its cut point is False ("no commit yet"); an unknown or unreadable lease is None.
    - `commit`, ref 7 to 40 hex: True when it is an ancestor of the console HEAD at `root` or a `cherry picked from commit <sha>` line of the last CHERRY_SINCE names it (how a lease's commits are picked); else False; None when git does not read. A submodule commit is not read: name its lease or its box.
    - `item`, ref a worklist id or a unique prefix of one, any session's: True when its state is closed (`wl_leasehelp.CLOSED_STATES`), False while open, None when no item or several match.
    - `box`, ref `<plan>#<sig8>` with the plan as `PLAN-x.md`, `PLAN-x`, `x` or a path: True when ticked (`wl_armed.box_state`), False while open, None when no plan file under PLAN_DIRS holds the sig.

    A reader that raises answers (None, "<Error>: <text>")."""
    items = list(items or ())
    cache: dict[tuple[str, str], tuple[bool | None, str]] = {}

    def resolve(kind, ref):
        key = (kind, ref)
        if key not in cache:
            try:
                if kind == "lease":
                    cache[key] = _read_lease(root, session, ref)
                elif kind == "commit":
                    cache[key] = _read_commit(root, ref)
                elif kind == "item":
                    cache[key] = _read_item(items, ref)
                elif kind == "box":
                    cache[key] = _read_box(root, ref)
                else:
                    cache[key] = (None, "not a clause (%s)" % UNTIL_GRAMMAR)
            except Exception as exc:
                cache[key] = (None, "%s: %s" % (type(exc).__name__, str(exc)[:120]))
        return cache[key]

    return resolve


def runner_status(items, session, now, live_ids=(), resolve=None) -> dict[str, tuple[str, str]]:
    """{target: (state, note)} from this session's items, a held cluster keyed by its id (HOLD_CLUSTER_RE) and any other named hold by its name (HOLD_NAME_RE) beside the live targets. A target with no live token is absent. The states, strongest first:

    - ("staffed", "#<id>"): a `runner:<target>` item open or leased whose worker is live (`live_ids`) or which moved in the last RUNNER_RECENT_MIN minutes. An item carrying the token in its own text is named before one carrying it only in a note.
    - ("held", "#<id>: <reason>"): a `runner-hold:<target> -- <reason>` item open, deferred or leased, created less than HOLD_MAX_MIN minutes ago (`_hold_age`: a note does not extend it). With `until:<clauses>` the hold stands while a clause does not hold or cannot be read, HOLD_UNTIL_MAX_MIN minutes at most, and the note ends "(until <each such clause and why>)".
    - ("released", "#<id>: until <clauses>, hold released"): a hold whose every `until:` clause holds; a landed lease clause reads `lease:<n> landed (commit:<sha12>)`, so the text is `--tick` evidence. The target counts as unstaffed (`unstaffed`), and the item is ready to tick with the text after "#<id>: " as evidence (`staffing_order` prints the line).

    `resolve(kind, ref)` answers one clause: True, False or None, or the pair (verdict, why); kind is `lease`, `commit`, `item` or `box` and ref is as written after the kind (`parse_until`). It is injected so this function stays pure: `capacity` and `wl_survey.compile_survey` pass `hold_resolver(root, items, session)`. With `resolve=None` no clause reads, so a hold with `until:` is held and never released.

    The item's own text is `basetext` (the fold's `text` of a leased item has the lease note appended), then the last note, then the lease note, each on its own line so a hold's reason ends with its line.
    """
    live = set(live_ids or ())
    staffed: dict[str, tuple[int, str]] = {}
    held: dict[str, str] = {}
    released: dict[str, str] = {}
    for rec in items or ():
        if not C.owned_by_me(rec.get("owner"), session):
            continue
        state = rec.get("state")
        # Every runner state is a hold state, so a record in neither can name nothing; its age, a date parse per record, is read only for a record whose text names a runner.
        if state not in HOLD_STATES:
            continue
        own = str(rec.get("basetext") or rec.get("text") or "")
        notes = "\n".join(str(rec.get(k) or "") for k in ("lastnote", "lease_note"))
        if state in RUNNER_STATES and (
            RUNNER_TOKEN_RE.search(own) or RUNNER_TOKEN_RE.search(notes)
        ):
            age = _upd_min(rec, now)
            fresh = age is not None and age < RUNNER_RECENT_MIN
            alive = state == ">" and rec.get("worker") in live
            if fresh or alive:
                for rank, part in ((0, own), (1, notes)):
                    for target in RUNNER_TOKEN_RE.findall(part):
                        if target not in staffed or rank < staffed[target][0]:
                            staffed[target] = (rank, "#%s" % rec.get("id"))
        for in_own, part in ((True, own), (False, notes)):
            for target, clauses, reason in hold_tokens(part):
                stood = _hold_age(rec, now, in_own, bool(clauses))
                limit = HOLD_UNTIL_MAX_MIN if clauses else HOLD_MAX_MIN
                if stood is None or stood >= limit:
                    continue
                why = _clip_to(reason, HOLD_REASON_MAX)
                if not clauses:
                    held.setdefault(target, "#%s: %s" % (rec.get("id"), why))
                    continue
                verdict, said = judge_until(clauses, resolve)
                if verdict is True:
                    released.setdefault(
                        target, "#%s: until %s, hold released" % (rec.get("id"), said)
                    )
                else:
                    held.setdefault(target, "#%s: %s (until %s)" % (rec.get("id"), why, said))
    out = {t: ("released", n) for t, n in released.items()}
    out.update({t: ("held", n) for t, n in held.items()})
    out.update({t: ("staffed", n) for t, (_rank, n) in staffed.items()})
    return out


def live_targets(
    text, done, items, session, now, live_ids=(), vm_verified=None, resolve=None, status=None
) -> list[dict]:
    """One row per live target, in LIVE_TARGETS order: `target`, `startable` (the `## Staffing` table's count when the survey has one, else the section 1 rows counted by `target_counts` plus the startable hand drills `drill_counts` reads), `needs` (the per-value counts of the LIVE rows, {} when the table decided), `drill` (the startable HAND-DRILL boxes among `startable`), `state` (`staffed`, `held`, `released` or `unstaffed`, production like every other target) and `note`. `resolve` is `runner_status`'s clause reader; `status` is `runner_status`'s answer when the caller already holds it for the same items, session, clock, live ids and resolver (`capacity` reads it once for both uses), None to read it here."""
    drills: dict[str, int] = {}
    table = staffing_table(text, drills)
    counts = target_counts(survey_rows(text), done, vm_verified) if table is None else None
    if table is None:
        drills = drill_counts(text, done, vm_verified)
    if status is None:
        status = runner_status(items, session, now, live_ids, resolve=resolve)
    out = []
    for target in LIVE_TARGETS:
        drill = drills.get(target, 0)
        if counts is None:
            needs: dict[str, int] = {}
            startable = (table or {}).get(target, 0)
        else:
            needs = counts[target]
            startable = sum(needs.values()) + drill
        state, note = status.get(target, ("unstaffed", ""))
        out.append(
            {
                "target": target,
                "startable": startable,
                "needs": needs,
                "drill": drill,
                "state": state,
                "note": note,
            }
        )
    return out


# The states of a live target nobody is on: no token at all, or a hold whose `until:` clauses all hold.
UNSTAFFED_STATES = ("unstaffed", "released")


def unstaffed(cap) -> list[dict]:
    """The live-target rows of `cap` (`capacity`'s facts, or any dict whose `targets` are `live_targets` rows) with startable boxes that are neither staffed nor held: state `unstaffed`, or `released` (a hold whose every `until:` clause holds, which no longer holds anything). Each row is the `live_targets` dict (`target`, `startable`, `needs`, `state`, `note`), in LIVE_TARGETS order; [] for an empty or missing `cap`."""
    return [
        t
        for t in (cap or {}).get("targets") or ()
        if t["startable"] > 0 and t["state"] in UNSTAFFED_STATES
    ]


def held_clusters(text, rows) -> list[dict]:
    """The clusters of section 4's "blocked behind" subsections (any `###` heading naming "blocked behind"): each carries its id, `own` (the sigs it names that section 1 lists as CODE), `blockers` (its `BOX:<plan>#<sig8>` tokens when it names any, else every other 8-hex token it names before `Files:`) and its head clipped. A bullet may be bold or plain (`- **CL-X**: ...` or `- CL-X: ...`)."""
    body = _section(text, CLUSTERS_HEAD_RE)
    if body is None:
        return []
    out = []
    held_rows = [
        row for heading, rows in cluster_rows(body) if HELD_HEAD_RE.match(heading) for row in rows
    ]
    for cid, head in held_rows:
        tokens = list(dict.fromkeys(SIG_TOKEN_RE.findall(head)))
        own = [t for t in tokens if rows.get(t, ("", ""))[0] == "CODE"]
        boxed = list(dict.fromkeys(BOX_TOKEN_RE.findall(head)))
        blockers = [b for b in (boxed or tokens) if b not in own]
        out.append(
            {
                "id": cid,
                "own": own,
                "blockers": blockers,
                "boxed": bool(boxed),
                "head": _clip_to(head.lstrip("*: ")),
            }
        )
    return out


def blocker_open(blockers, opened) -> bool:
    """True while one of `blockers` is still an open box (`opened`): the one clause that keeps a held cluster held."""
    return any(b in opened for b in blockers)


def unblocked(held, done, open_sigs, named) -> list[dict]:
    """The held clusters whose blockers have all closed, as free clusters: a cluster with an own CODE sig neither ticked nor staffed (`named`, `named_sigs`), at least one blocker that is a known box (open or ticked in the Promoted plans), no blocker still open, and, when it names its blockers as `BOX:` tokens, every one of them known. `open_sigs` is called once, and only when a cluster has a blocker to judge; without it, or with no known blocker, a cluster stays held."""
    out = []
    opened: set[str] | None = None
    for cl in held:
        left = [s for s in cl["own"] if s not in done]
        if not left or any(s in named for s in cl["own"]) or not cl["blockers"] or not open_sigs:
            continue
        if opened is None:
            opened = set(open_sigs())
        known = [b for b in cl["blockers"] if b in opened or b in done]
        if not known or blocker_open(known, opened):
            continue
        # An explicit `BOX:` token names a real box, so one no Promoted plan knows is a blocker nobody can judge closed: the cluster stays held. A bare token may be any 8-hex word, so an unknown one is ignored.
        if cl.get("boxed") and len(known) < len(cl["blockers"]):
            continue
        out.append(
            {
                "id": cl["id"],
                "sigs": left,
                "head": _clip_to("(blocker %s closed) %s" % (" ".join(known), cl["head"])),
                "unblocked": known,
            }
        )
    return out


# ---- the mechanical ready verdict -------------------------------------------------
#
# WHY (operator order 2026-12-02: fix the writers-now analyzer and find why it missed the rest of the ready work). Six rounds that day (surveys 1148Z to 1414Z) never staffed the code boxes of PLAN-pricing-free-professional (FP1-FP3), PLAN-pricing-billing-upgrade (BU1-BU6) and PLAN-pricing-public-calculator (PC3, PC5), although `wl_boxready.ready_boxes` named all eleven ready. The survey agent held them by its own reading (a plan edge whose prerequisite had only `[live]` and `[lead]` boxes left, a `[lead]` box, a shared schema.ts or migration number, a tick still owed), the 1414Z survey dropped the clusters altogether, and `capacity` read only the clusters the survey called startable. The IDLE CAPACITY block, which does run `ready_boxes`, reads only the open PR's plan set, so no check compared the survey's verdict with the machine's. So the verdict is mechanical twice: `start_round` writes it beside the survey for the survey agent (`<survey stem>-ready.md`), and `capacity` adds every ready box the survey left out of its startable clusters to the free work, one cluster per plan (`missed_ready`).

READY_CLUSTER_PREFIX = "READY-"
# The survey groups that leave a machine-ready box with someone other than a writer: the lead's tick batch, a runner, the vm:check receipt, the lead's hand drill, the PR, the operator, an unrecorded contingency trigger.
NOT_WRITER_GROUPS = frozenset(
    {
        "PRESENT",
        "LIVE-BENCH",
        "LIVE-VM",
        "LIVE-HOSTINGER",
        "LIVE-PROD",
        *OFF_RUNNER_GROUPS,
        "GITHUB",
        "TIME",
        "OPERATOR",
        "CONTINGENT",
    }
)


def ready_path_for(survey) -> pathlib.Path:
    """`<survey stem>-ready.md` beside the survey, the seeds file's sibling."""
    p = pathlib.Path(survey)
    return p.with_name(p.stem + "-ready.md")


def promoted_ready(root, items, session="", live_ids=()):
    """(ready, skipped) of `wl_boxready.ready_boxes` over every Promoted plan, through `wl_boxready.promoted_ready_boxes`, which reuses the verdict kept for unchanged inputs, `items` the worklist records (a box a `[>]` item leased to a live agent of `session` names, or an IN-FLIGHT lease binding holds, is skipped there as tracked; `live_ids` are the live worker ids). ([], []) without a QUEUE.md, before any graph is loaded."""
    import wl_boxaudit
    import wl_boxready
    import wl_planqueue as PQ

    if not (pathlib.Path(root) / PQ.QUEUE_REL).is_file():
        return [], []
    items = list(items or ())
    return wl_boxready.promoted_ready_boxes(
        str(root),
        items=items,
        live_agents=wl_boxready.live_agent_ids(root, session, live_ids),
        bindings=wl_boxaudit.bindings(root, items=items),
        me=str(session or "")[:8],
    )


# The section 1 classes that settle a machine-ready box without a new writer: a judged hold, a ruling that closed it, a live lease, landed code awaiting its tick. Round b6238525 (2026-12-06T04:15Z) classed eight boxes `CODE (HELD, judged)` and the staffing order still named all eight as READY clusters, which taught the lead to ignore the order.
SETTLED_CLASSES = frozenset({"HELD", "CLOSED-BY-RULING", "IN-LEASE", "LANDED-UNTICKED"})
PLAN_HEAD_RE = re.compile(r"^###\s+(PLAN-[A-Za-z0-9_.-]+\.md)\s*$")
CLASS_ROW_RE = re.compile(r"^\|\s*([0-9a-f]{8})\s*\|[^|]*\|([^|]*)\|")
CLASS_CELL_RE = re.compile(r"\(\s*([A-Z][A-Z-]*)")


def survey_classes(text) -> dict[tuple[str, str], str]:
    """{(plan file name, sig): class} of the survey's section 1 rows: the first token inside the group cell's parentheses (`CODE (HELD, judged)` -> HELD), keyed by the `### PLAN-<x>.md` heading the row sits under ("" above any heading). A row with no parenthesised class is absent."""
    body = _section(text, SECTION1_RE)
    if body is None:
        body = text or ""
    out: dict[tuple[str, str], str] = {}
    plan = ""
    for line in body.splitlines():
        h = PLAN_HEAD_RE.match(line)
        if h:
            plan = h.group(1)
            continue
        m = CLASS_ROW_RE.match(line)
        if not m:
            continue
        c = CLASS_CELL_RE.search(m.group(2))
        if c:
            out.setdefault((plan, m.group(1)), c.group(1))
    return out


def missed_ready(ready, clusters, rows, done, named, classes=None) -> list[dict]:
    """The machine-ready boxes the survey left out of its startable clusters, as free clusters, one per plan in `ready` order.

    A box counts when no startable cluster names its sig (staffed or not), it is not ticked (`done`) or staffed (`named`, `named_sigs`), the survey's section 1 did not route it to a non-writer group (`rows`; a box the tables never listed counts as dropped), and its section 1 row under its own plan's heading carries no SETTLED_CLASSES class (`classes`, `survey_classes`: a judged HELD box stays with its reason). Each cluster carries `ready: True` and the box ids in its head."""
    covered = {s for cl in clusters or () for s in cl.get("sigs") or ()}
    classes = classes or {}
    per: dict[str, list] = {}
    for b in ready or ():
        if b.sig in covered or b.sig in done or b.sig in named:
            continue
        if rows.get(b.sig, ("", ""))[0] in NOT_WRITER_GROUPS:
            continue
        cls = classes.get((pathlib.Path(b.rel).name, b.sig)) or classes.get(("", b.sig))
        if cls in SETTLED_CLASSES:
            continue
        per.setdefault(b.rel, []).append(b)
    out = []
    for rel, boxes in per.items():
        base = pathlib.Path(rel).name
        stem = base.removesuffix(".md").removeprefix("PLAN-")
        ids = " ".join(b.id or b.sig for b in boxes)
        out.append(
            {
                "id": READY_CLUSTER_PREFIX + stem,
                "sigs": [b.sig for b in boxes],
                "head": _clip_to(
                    "(ready by wl_boxready, not startable in the survey) %s %s" % (base, ids)
                ),
                "ready": True,
            }
        )
    return out


def _cell(text, limit) -> str:
    return " ".join(str(text or "").split())[:limit].replace("|", "/")


def render_ready(ready, skipped, round_id) -> str:
    """The `<survey stem>-ready.md` text: every `[writer]` box of the Promoted plans with the mechanical verdict, the ready ones first, then the boxes a lease binding holds in two tables (`## IN-FLIGHT`, `## LANDED-AWAITING-TICK`, from each Skip's `state`; agent/plans/PLAN-box-lease-binding.md D3), then each other held one with the reason `ready_boxes` gives."""
    import wl_boxaudit as BA

    bound: dict[Any, list[Any]] = {BA.IN_FLIGHT: [], BA.LANDED_AWAITING_TICK: []}
    held: list[Any] = []
    for k in skipped:
        bound.get(getattr(k, "state", ""), held).append(k)
    lines = [
        "# writers-now round %s: the mechanical ready verdict" % round_id,
        "",
        "Written by `worklist.py --writers-now-start` from `wl_boxready.ready_boxes` over every Promoted plan, the rule the IDLE CAPACITY block, `--lease` and `--plan-tick` read. A READY box is startable CODE: the survey puts it in a startable cluster (boxes sharing a file share one writer, in order) or routes it to PRESENT with the evidence, and never marks it blocked. An IN-FLIGHT box has its code in an unlanded lease and a LANDED-AWAITING-TICK box has its code landed with no judgement read on it: a box in either table is never CODE and never PRESENT, and its row names the land or the judge command. A HELD box waits for exactly the reason given.",
        "",
        "## READY (%d)" % len(ready),
        "",
        "| plan | sig8 | box |",
        "|---|---|---|",
    ]
    lines += [
        "| %s | %s | %s |" % (pathlib.Path(b.rel).name, b.sig, _cell(b.text, 90)) for b in ready
    ]
    for title, rows in (
        (BA.IN_FLIGHT, bound[BA.IN_FLIGHT]),
        (BA.LANDED_AWAITING_TICK, bound[BA.LANDED_AWAITING_TICK]),
        ("HELD", held),
    ):
        lines += [
            "",
            "## %s (%d)" % (title, len(rows)),
            "",
            "| plan | sig8 | box | why |",
            "|---|---|---|---|",
        ]
        lines += [
            "| %s | %s | %s | %s |" % (pathlib.Path(k.rel).name, k.sig, k.id, _cell(k.why, 160))
            for k in rows
        ]
    return "\n".join(lines) + "\n"


def mem_available_gb(path=MEMINFO_PATH) -> float | None:
    """MemAvailable of `path` (the kernel's /proc/meminfo) in GB (1024**2 kB), or None when the file or the line cannot be read (a host without /proc: no cap)."""
    try:
        text = pathlib.Path(path).read_text(encoding="ascii", errors="replace")
    except OSError:
        return None
    got = MEM_AVAILABLE_RE.search(text)
    return None if got is None else int(got.group(1)) / (1024.0 * 1024.0)


def mem_room(avail_gb) -> int | None:
    """How many more writers the host's free memory covers: (avail_gb - MEM_SPARE_GB) // WRITER_MEM_GB, never below 0; None when the memory is unknown."""
    if avail_gb is None:
        return None
    return max(0, int((float(avail_gb) - MEM_SPARE_GB) // WRITER_MEM_GB))


def open_finding_ids(records) -> list[str]:
    """The sorted ids of every finding still `open` in `records` (`wl_review.dir_records` pairs), of any age."""
    out = set()
    for _path, review in records or ():
        for f in getattr(review, "findings", None) or ():
            if getattr(f, "resolution", OPEN_FINDING) == OPEN_FINDING:
                out.add(str(f.id))
    return sorted(out)


def queue_sig(open_sigs, finding_ids) -> str:
    """The queue signature R20261202.2 compares: a sha256 over the sorted open Promoted sigs and, after a separator, the sorted open review-finding ids."""
    body = "\n".join(sorted(set(open_sigs))) + "\n--\n" + "\n".join(sorted(set(finding_ids)))
    return hashlib.sha256(body.encode("utf-8")).hexdigest()


def current_queue_sig(root, records=None) -> str | None:
    """`queue_sig` of the queue as it stands (`records` the review records, read through `gather_reviews` when None), or None when the Promoted queue cannot be read (unknown counts as moved), with the exception named on stderr (`_say_read_failure`)."""
    try:
        sigs = promoted_open_sigs(root)
        ids = open_review_ids(root) if records is None else open_finding_ids(records)
    except Exception as exc:
        _say_read_failure(
            "the queue signature read",
            exc,
            "the queue counts as moved, so no round is skipped on a queue this read could not see",
        )
        return None
    return queue_sig(sigs, ids)


def open_review_ids(root) -> list[str]:
    """`open_finding_ids` of `gather_reviews(root)`, kept under the sha256 of the branch and every entry of its review directory (name, size, mtime) and `wl_boxready.code_stamp`: a directory nothing was written to is not parsed again (3648 review files, 1.3 s, on 2026-12-07)."""
    return _kept_review_ids(root, REVIEW_IDS_FILE, "", open_finding_ids)


def open_blocking_review_ids(root) -> list[str]:
    """`blocking_finding_ids` of `gather_reviews(root)` at the review config's `block_at`, kept the way `open_review_ids` is, the threshold part of the key."""
    import wl_review

    cfg = wl_review.load_config(root)
    return _kept_review_ids(
        root,
        BLOCKING_IDS_FILE,
        str(cfg.get("block_at")),
        lambda records: blocking_finding_ids(records, cfg),
    )


def _kept_review_ids(root, name, extra, pick) -> list[str]:
    """`pick(gather_reviews(root))`, kept in the verdict store `name` under the sha256 of the branch, every entry of its review directory (name, size, mtime), `extra` and `wl_boxready.code_stamp`."""
    import wl_boxready as BR
    import wl_review

    branch = C.git_branch(root)
    folder = wl_review.branch_dir(root, branch) if branch else None
    key = BR.verdict_digest(
        [
            BR.VERDICT_KEY_VERSION,
            os.path.realpath(str(root)),
            branch,
            BR.stat_rows(folder) if folder is not None else [],
            extra,
            BR.code_stamp(),
        ]
    )
    kept = BR.verdict_get(name, root, key)
    if isinstance(kept, list):
        return [str(i) for i in kept]
    ids = list(pick(gather_reviews(root)))
    BR.verdict_put(name, root, key, ids, keep=PERSISTED_KEEP)
    return ids


def blocking_finding_ids(records, cfg) -> list[str]:
    """The sorted ids of the open findings of `records` (`wl_review.dir_records` pairs) that block at `cfg["block_at"]` (`wl_review.finding_blocks`: at or above that severity, or of class `security` at any)."""
    import wl_review

    rank = wl_review.SEV_RANK.get(str(cfg.get("block_at")), wl_review.SEV_RANK["high"])
    out = set()
    for _path, review in records or ():
        for f in getattr(review, "findings", None) or ():
            if getattr(f, "resolution", OPEN_FINDING) != OPEN_FINDING:
                continue
            if f.severity in wl_review.SEV_RANK and wl_review.finding_blocks(f, rank):
                out.add(str(f.id))
    return sorted(out)


# ---- the round skip (agent/plans/PLAN-stop-hook-retro-20261209.md R20261209.5) ----------------
# The queue signature moves on every tick and every finding, and an exhausted survey re-ordered a round on it 171 times in one window while nothing new could start. A round now keeps its sets beside its survey, and only what can add startable work counts as movement: an added sig, an added threshold finding, a released hold.


def sets_path_for(survey) -> pathlib.Path:
    """`<survey stem>.sigs` beside the survey: the round's open sigs, threshold findings and standing holds."""
    p = pathlib.Path(survey)
    return p.with_name(p.stem + ".sigs")


def queue_sets(root, records=None) -> dict[str, list[str]]:
    """{"sigs": the sorted open Promoted sigs, "findings": the sorted open finding ids at or above the block threshold} as they stand (`records` the review records, read through the kept `open_blocking_review_ids` when None). Raises when either cannot be read."""
    import wl_review

    sigs = sorted(promoted_open_sigs(root))
    if records is None:
        findings = open_blocking_review_ids(root)
    else:
        findings = blocking_finding_ids(records, wl_review.load_config(root))
    return {"sigs": sigs, "findings": sorted(findings)}


def standing_holds(status) -> list[str]:
    """The sorted names a `runner_status` reading holds (state `held`): live targets, cluster ids and other named holds."""
    return sorted(n for n, (state, _note) in (status or {}).items() if state == "held")


def review_cluster_held(status) -> str | None:
    """The review cluster id (`wl_survey.REVIEW_CLUSTER_ID`, the one cluster every compiled survey files the open findings under) when `status` (`runner_status`) reads it held or staffed, else None. A new threshold finding joins that cluster in the next survey, so while it stands held or staffed the finding adds no startable work a new round could offer."""
    import wl_survey

    rid = wl_survey.REVIEW_CLUSTER_ID
    return rid if (status or {}).get(rid, ("",))[0] in ("held", "staffed") else None


def sets_moved(root, rel, status, sets_now) -> tuple[bool, str]:
    """(moved, why) of a round whose sidecar is `rel` (a path `survey_file` resolves), against the queue as `sets_now()` reads it and the holds of `status` (`runner_status`). Moved on a sig or a threshold finding the sidecar does not hold, or on a hold it held that now reads neither held nor staffed (released, expired or closed). A removed sig or finding is no movement, and neither is an added finding while the review cluster it joins stands held or staffed (`review_cluster_held`): two per-commit reviews landing a [high] finding into a held CL-RF1 ordered rounds 1aab7ffe and a460d9a4 over an unchanged queue on 2026-12-09 (#4153c185); `why` still names such findings. A sidecar that cannot be read, or a current read that raises, counts as moved."""
    path = survey_file(root, rel)
    try:
        then = json.loads(path.read_text(encoding="utf-8"))
        then_sigs, then_findings, then_holds = (
            set(map(str, then[k])) for k in ("sigs", "findings", "holds")
        )
    except (OSError, ValueError, TypeError, KeyError) as exc:
        return True, "the round's sidecar %s cannot be read (%s)" % (path, type(exc).__name__)
    try:
        now = sets_now() or {}
        now_sigs = set(map(str, now["sigs"]))
        now_findings = set(map(str, now["findings"]))
    except Exception as exc:
        return True, _say_read_failure(
            "the round skip's queue read", exc, "the queue counts as moved"
        )
    added = sorted(now_sigs - then_sigs)
    found = sorted(now_findings - then_findings)
    released = sorted(
        h for h in then_holds if (status or {}).get(h, ("",))[0] not in ("held", "staffed")
    )
    held_review = review_cluster_held(status) if found else None
    parts = [
        "%s %s" % (what, ", ".join(ids))
        for what, ids in (
            ("added sig(s)", added),
            ("added threshold finding(s)", [] if held_review else found),
            ("released hold(s)", released),
        )
        if ids
    ]
    why = "; ".join(parts) or "no added sig, threshold finding or released hold"
    if held_review:
        why += "; added threshold finding(s) %s join held review cluster %s" % (
            ", ".join(found),
            held_review,
        )
    return bool(parts), why


def producing(cap, rows, live) -> bool:
    """True when the round `cap` reads (`cap["round"]`) is still producing its survey: its row in `rows` passes `live` (`survey_live` bound to the stop's live tasks and fold). An unread survey, a round no row names, or no `live` is never producing. The suppression it buys in `assess` is bounded by the clock: a round older than WINDOW_MIN no longer counts in `due`, which then fires whatever `producing` says (review e60d5609.2)."""
    if not cap or not cap.get("read") or live is None:
        return False
    row = next((r for r in rows or () if r.get("round") == cap.get("round")), None)
    return bool(row is not None and live(row))


def capacity(
    rows,
    session,
    root,
    items,
    live_writers,
    done_sigs,
    now=None,
    sig_now=None,
    live_ids=(),
    open_sigs=None,
    vm_verified=None,
    ready=None,
    mem_gb=None,
    resolve=None,
    agents=None,
    bound=None,
    settled=None,
    red=None,
    overlap=None,
    sets_now=None,
    plans_live=None,
    load=None,
    setaside=None,
    verdict=None,
) -> dict:
    """The refill facts of this session's newest round.

    `who` is the session's first 8 characters, for the commands `staffing_order` prints. `resolve` is the hold-clause reader `runner_status` takes (None: `hold_resolver(root, items, session)`, the real one).

    `live_writers` is the count of live writers the roster sees (code writers and live runners alike; None when it cannot count, which never refills). `done_sigs` is a callable returning the Promoted plans' ticked sigs, called once the survey file reads (the live targets need it even when section 4 does not parse), so an unreadable queue raises there and the callers catch it. In the facts, `free` lists the startable clusters with at least one unticked sig and no staffed sig (`named_sigs`: a sig a `[>]` item of this session leased to a live agent names, or one an IN-FLIGHT lease binding holds; each cluster carrying only its unticked sigs) and no standing `runner-hold:<cluster-id>` item (`held_clusters`, {id: note}, `held_cluster_ids`), `ticked` counts the survey's table sigs ticked since, `age` is the survey file's age in minutes, and `moved` is True when the queue signature changed since the round recorded its `open_sig` (an unknown signature on either side counts as moved; `sig_now` a callable returning the current one, None reading `current_queue_sig(root)`, asked only when the survey has no free cluster or REFRESH_TICKS ticked sigs, the cases `assess` reads `moved`); `read` is False when there is no round, no survey file or no parseable cluster section.

    The live half: `targets` holds one `live_targets` row per target whenever the survey file reads, section 4 or not (`live_ids` the live worker ids, `vm_verified` the VERIFIED vm:check probe); and a cluster of a "blocked behind" subsection joins `free` once every blocker it names has closed (`held_clusters`, `unblocked`: a `BOX:` blocker no Promoted plan knows keeps it held; `open_sigs` a callable returning the Promoted plans' open sigs, asked only when a held cluster names a blocker).

    The mechanical half: `ready` is a callable returning the `wl_boxready.ReadyBox` list of the Promoted plans (None reads it through `promoted_ready(root, items)`), and every ready box the survey left out of its startable clusters joins `free` as one `READY-<plan>` cluster per plan (`missed_ready`), counted in `missed`. A read that raises leaves the survey's verdict standing and names the error in `ready_error`. A section 4 that does not parse no longer hides the machine's verdict: `layout` names it, and the missed boxes alone make the facts `read`. A plan the survey text names nowhere (neither `PLAN-<stem>.md` nor `<stem>`) is outside the round's filter and adds no missed box (review 7d8f46bb.2), unless the survey names none of the ready plans at all.

    The staffing half: `agents` is a callable returning the live agent ids (None: `live_agent_ids(root, session, live_ids)`, the members of `live_ids` with a subagent meta) and `bound` one returning the bound sigs (None: `bound_sigs(root, items)`). A read that raises staffs nothing through that source and names the error in `staffing_error`, so a cluster it would have staffed is offered as free, never hidden. `settled` is a callable returning the sigs a lease binding settles without a writer (`settled_sigs`: LANDED-AWAITING-TICK, and JUDGED-PARTIAL owing no code; None: `settled_bound_sigs(root, items)`): they leave every cluster's unticked sigs like a ticked sig, so a cluster whose only unticked sig is settled is not free (agent/plans/PLAN-box-lease-binding.md D3). A read that raises settles nothing and is named in `staffing_error` the same way.

    The red-area half (operator ruling ASKED:2026-12-09T13:53Z, item #98a26e6f): `red` is a callable returning the land's open red areas in the `red_areas` shape (None: `red_areas(root)`, the land queue's own readers). `steer_red` takes every free cluster the red limit would hold at the land out of `free`, lists each under `red_steered` with its area, and adds one `REPAIR-<area>` cluster per such area that no open item names and no queued repair entry covers. A read that raises steers nothing and is named in `steer_error`, so a blind reader offers every cluster as before.

    The overlap half (the same ruling): `overlap` is a callable taking the free clusters and returning {cluster id: the leases and paths it shares} (None: `lease_overlaps(root, clusters)`, the spawn guard's own reading of the lease snapshot). `steer_overlap` takes every cluster it names out of `free` and lists it under `overlap_steered`; a `REPAIR-` cluster is never steered, since a repair edits what the held leases changed. A read that raises steers nothing and is named in `steer_error`.

    The plan-concurrency half (worklist item #5fdb441a): `plans_live` is a callable returning the live plan map `block_plan_concurrency` judges a spawn against (None: `live_plan_map(root, session, items)`, its own readers: live writers' plans and declared Owns, fresh plan-linked leases of every session, unconsumed spawn claims). `steer_plans` takes every free cluster that guard would refuse on files (a live exclusive plan, an exclusive plan beside live ones, an Owns overlap; `plan_conflicts`, which calls the guard's `wl_planconc.spawn_verdict`) out of `free` and lists it under `plan_steered`. A read that raises steers nothing and is named in `steer_error`. The three steerings run through `steer_free`.

    The round skip (agent/plans/PLAN-stop-hook-retro-20261209.md R20261209.5): a round whose row names a sidecar (`sets`, written by `start_round`) reads `moved` from it alone (`sets_moved`): an added sig, an added threshold finding or a released hold, so a tick alone orders no new round. `sets_now` is a callable returning the current sets (None: `queue_sets(root)`); `moved_why` names what moved. A row without `sets` (a round recorded before the sidecar) keeps the signature test.

    The lane half (operator ruling 2026-12-18): `lanes` holds one `lanes` row per lane with work (the free hand-run checks per target, the free lead steps, the UNSURE rows) whenever the survey file reads, and `lane_layout` says when the survey carries none of those sections. `load` is a callable returning `host_load`'s dict (None reads `host_load()`); `load` and `lane_gate` (`lane_gate`: why no lane is ordered now, "" when the host has room) land in the facts, and a probe that raises reads as unknown, withholds nothing and is named in `load_error`. `lanes_ready` applies the gate and LANE_CAP.

    The memory half: `mem_gb` is a callable returning MemAvailable in GB (None reads `mem_available_gb()`); `mem_gb` and `mem_room` (`mem_room`, None when unknown) land in the facts, and `short` and `refill_fields` cap the REFILL demand by `mem_room`. A probe that raises reads as unknown and is named in `mem_error`, and a signature read that raises is named in `sig_error`; both go to stderr as well (`_say_read_failure`).
    """
    now = now or C.utcnow()
    mine = _mine(rows, session)
    last = mine[-1] if mine else None
    facts = {
        "round": None if last is None else last.get("round"),
        "survey": None if last is None else str(last["survey"]),
        "read": False,
        "free": [],
        "live": live_writers,
        "floor": CAPACITY_FLOOR,
        "ticked": 0,
        "age": None,
        "moved": True,
        "targets": [],
        "mem_gb": None,
        "mem_room": None,
        "who": str(session or "")[:8],
        "lanes": [],
        "lane_gate": "",
        "load": None,
    }
    if last is None:
        return facts
    try:
        facts["mem_gb"] = (mem_gb or mem_available_gb)()
    except Exception as exc:
        # None stays the reading: unknown memory is the probe's own documented answer for a host without /proc (no cap), and a cap of 0 on a probe bug would stop every refill on a guess. The facts carry the reason, so "no cap" is never taken for "plenty of room".
        facts["mem_gb"] = None
        facts["mem_error"] = _say_read_failure(
            "the memory probe",
            exc,
            "available memory is unknown, so the refill is not capped by memory",
        )
    facts["mem_room"] = mem_room(facts["mem_gb"])
    try:
        facts["load"] = (load or host_load)()
    except Exception as exc:
        # None stays the reading, as for the memory probe above: an unknown load withholds no lane, and the facts carry the reason, which `lane_order` prints.
        facts["load"] = None
        facts["load_error"] = _say_read_failure(
            "the host load probe", exc, "the load is unknown, so no lane is withheld by load"
        )
    facts["lane_gate"] = lane_gate(facts["load"])
    path = survey_file(root, last["survey"])
    try:
        text = path.read_text(encoding="utf-8")
        mtime = path.stat().st_mtime
    except FileNotFoundError:
        return facts
    clusters, table = parse_survey(text)
    done = set(done_sigs())
    resolve = resolve or hold_resolver(root, items, session)
    # One reading of the runner and hold items serves the live targets here and the held clusters below.
    status = runner_status(items, session, now, live_ids, resolve=resolve)
    facts["targets"] = live_targets(
        text,
        done,
        items,
        session,
        now,
        live_ids,
        vm_verified,
        resolve=resolve,
        status=status,
    )
    facts["lapsed"] = lapsed_holds(items, session, now, resolve)
    # The lanes read whenever the survey file reads, like the live targets: a section 4 that does not parse hides neither.
    facts["lanes"], facts["lane_layout"] = lanes(
        text, done, items, session, now, live_ids, status=status
    )
    named = named_sigs(
        items,
        session,
        _staffing_read(
            facts, "agents", agents or (lambda: live_agent_ids(root, session, live_ids))
        ),
        _staffing_read(facts, "bound", bound or (lambda: bound_sigs(root, items))),
    )
    gone = done | _staffing_read(
        facts, "settled", settled or (lambda: settled_bound_sigs(root, items))
    )
    table_rows = survey_rows(text)
    try:
        boxes = ready() if ready is not None else promoted_ready(root, items, session, live_ids)[0]
    except Exception as exc:
        facts["ready_error"] = "%s: %s" % (type(exc).__name__, str(exc)[:120])
        boxes = []
    if clusters is None:
        # An unreadable section 4 leaves the survey's clusters unknown, but not the machine's verdict: every ready box the survey's tables did not route away from a writer is free work.
        facts["layout"] = "section 4 or its startable run is unreadable"
        missed = missed_ready(
            in_scope(boxes, text), [], table_rows, gone, named, survey_classes(text)
        )
        facts["missed"] = sum(len(cl["sigs"]) for cl in missed)
        if not missed:
            return facts
        clusters = []
    facts["read"] = True
    facts["age"] = (now.timestamp() - mtime) / 60.0
    # The survey's plan tables list the OPEN boxes of its round (the /r-writers survey sorts every open box), so a table sig ticked now was ticked after the survey was written, which is what WHY_TICKED and REFRESH_TICKS count (review 7d036d68.1).
    facts["ticked"] = len(table & done)
    staffed = review_staffed(items, session, C.parse_stamp(last["at"]))
    review_ids = [c["id"] for c in clusters if c.get("review")]
    for cl in clusters:
        if cl.get("review"):
            if not review_cluster_staffed(staffed, items, session, cl, review_ids):
                facts["free"].append(cl)
            continue
        left = [s for s in cl["sigs"] if s not in gone]
        if left and not any(s in named for s in cl["sigs"]):
            facts["free"].append({**cl, "sigs": left})
    held = held_clusters(text, table_rows)
    # A settled sig leaves an unblocked cluster's own sigs too; its blockers are still judged against the ticks alone.
    for cl in unblocked(held, done, open_sigs, named):
        left = [s for s in cl["sigs"] if s not in gone]
        if left:
            facts["free"].append({**cl, "sigs": left})
    seen = {s for cl in facts["free"] for s in cl.get("sigs") or ()}
    missed = missed_ready(
        in_scope(boxes, text), clusters, table_rows, gone, named | seen, survey_classes(text)
    )
    facts["free"].extend(missed)
    facts["missed"] = sum(len(cl["sigs"]) for cl in missed)
    facts["free"] = steer_free(
        facts,
        facts["free"],
        root,
        session,
        items,
        survey_classes(text),
        red=red,
        overlap=overlap,
        plans_live=plans_live,
        setaside=setaside,
        verdict=verdict,
    )
    # A cluster that cannot start carries a `runner-hold:<cluster-id>` item; while the hold stands the cluster is no free work, and a released or expired hold puts it back.
    facts["held_clusters"] = held_cluster_ids(status)
    # The free clusters a standing hold sets aside, kept so `wl_starve` can name a starving hold's boxes and put them back.
    facts["held_out"] = [cl for cl in facts["free"] if str(cl.get("id")) in facts["held_clusters"]]
    facts["free"] = [cl for cl in facts["free"] if str(cl.get("id")) not in facts["held_clusters"]]
    # Movement since the round started (R20261202.2): a queue signature other than the one the round recorded, which a tick since the start changes. A landing that ticks nothing and brings no new finding is not movement, and neither is `ticked`: the survey's tables can still list a box ticked before the round (a working-tree tick the survey agent read as IN-LEASE), which ordered four re-surveys of an unchanged queue on 2026-12-03 (rounds 2526d22e to 2e2a8ece). Read only when `assess` would read it: no free cluster, or REFRESH_TICKS table sigs ticked.
    if (not facts["free"] or facts["ticked"] >= REFRESH_TICKS) and last.get("sets"):
        facts["moved"], facts["moved_why"] = sets_moved(
            root, last["sets"], status, sets_now or (lambda: queue_sets(root))
        )
    elif not facts["free"] or facts["ticked"] >= REFRESH_TICKS:
        then = last.get("open_sig")
        try:
            now_sig = (sig_now or (lambda: current_queue_sig(root)))()
        except Exception as exc:
            # None makes `moved` true just below: an unreadable queue counts as movement, so a refresh is allowed and never skipped. The facts carry the reason beside `ready_error`.
            now_sig = None
            facts["sig_error"] = _say_read_failure(
                "capacity's queue signature read", exc, "the queue counts as moved"
            )
        facts["moved"] = not then or not now_sig or then != now_sig
    return facts


# ---- the steering (operator ruling ASKED:2026-12-09T13:53Z, item #98a26e6f) ---------------
# Keep writer pace, cut landing waste: a writer started on files the land will hold back, or on files an unlanded lease already changed, writes a lease that waits or conflicts at the land. Such a cluster leaves `free` (a median 38 ready clusters a round leaves others to offer), and an open red area gets its repair offered in its place.

# The cluster a red area's repair is staffed as: `REPAIR-` and the area's alphanumeric tokens (`pkg:packages/cli` is `REPAIR-pkg-packages-cli`).
REPAIR_CLUSTER_PREFIX = "REPAIR-"
# The item states that carry an area's repair: open, deferred to the operator, or leased.
REPAIR_ITEM_STATES = (" ", "?", ">")
PLAN_FILE_RE = re.compile(r"(?<![\w-])PLAN-[A-Za-z0-9._-]+?\.md(?![\w.-])")


def _claude_on_path():
    """Put `.claude` on sys.path through the canonical hop loaded by file, so `rediacc_hooks` imports (`wl_core._commit_policy` does the same)."""
    import importlib.util

    helper = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"
    spec = importlib.util.spec_from_file_location("_wl_writersnow_syspath", helper)
    if spec is None or spec.loader is None:
        raise ImportError("cannot load %s" % helper)
    hop = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(hop)
    hop.on_sys_path(hop.CLAUDE_DIR)


def _land_delta():
    """`rediacc_ci.dev.land_delta`, the module whose `blocked` holds a lease back at the land, through `wl_landqueue`'s scoped loader."""
    import wl_landqueue

    return wl_landqueue._land_queue().land_delta


def red_areas(root) -> dict:
    """The open red areas the land reads, through `land_queue`'s own readers: `open_delta` ({gate: area} of the green marker under the git common dir, `_marker_open_delta`), `repairs` (the areas a queued or running repair entry covers, `all` included, `queued_repairs`), `inputs` ({gate: predicate} true for a path the gate's lock row declares as an input, `_gate_input_predicates`) and `briefs` ({area: {"path", "files"}} of each area's repair brief, `land_delta.brief_targets`; an absent brief leaves both empty). Nothing past the marker is read while it holds nothing open. Raises when the git common dir or the land modules cannot be read."""
    import wl_landqueue

    lq = wl_landqueue._land_queue()
    common = lq.common_dir(pathlib.Path(root))
    open_delta = dict(lq._marker_open_delta(common))
    out: dict[str, Any] = {"open_delta": open_delta, "repairs": set(), "inputs": {}, "briefs": {}}
    if not open_delta:
        return out
    out["repairs"] = set(lq.queued_repairs(common))
    out["inputs"] = lq._gate_input_predicates(root, {g: [g] for g in open_delta})
    folder = common / lq.worktree_land_run.BRIEFS_DIR
    for area in sorted(set(open_delta.values())):
        path = folder / ("%s.md" % lq.worktree_land_run._slug(area))
        try:
            files = list(lq.land_delta.brief_targets(path.read_text(encoding="utf-8"))[0])
        except OSError:
            out["briefs"][area] = {"path": "", "files": []}
            continue
        out["briefs"][area] = {"path": str(path), "files": files}
    return out


# The folders whose files are numbered `NNNN_<name>.<ext>`, where two writers of one round took the same next number (2026-12-10: MA4 and MA11 both took account migration 0220).
MIGRATION_DIRS = ("private/account/drizzle", "private/account/control/migrations")
MIGRATION_NAME_RE = re.compile(r"^(\d{4})_")


def _touches_dir(paths, folder) -> bool:
    """True when one of `paths` (repo paths or globs) is the folder, sits under it, or is a glob that matches a file in it."""
    import fnmatch

    probe = folder + "/0000_x.sql"
    for raw in paths:
        p = str(raw).strip().removeprefix("./")
        if p.rstrip("/") == folder or p.startswith(folder + "/") or fnmatch.fnmatch(probe, p):
            return True
    return False


def lease_migration_numbers(root, now=None) -> dict[str, list[int]]:
    """{folder of MIGRATION_DIRS: the `NNNN_` numbers} of the files an unlanded lease changed or holds dirty, read from the lease snapshot the spawn guard reads (`block_writer_brief.read_snapshot`, which `lease_overlaps` reuses), so no lease tree is walked. Raises RuntimeError naming why the snapshot cannot be used."""
    import time

    _claude_on_path()
    from rediacc_hooks.guards import block_writer_brief as WB

    snap, why = WB.read_snapshot(root, time.time() if now is None else now)
    if snap is None:
        raise RuntimeError(why)
    leases = snap.get("leases") if isinstance(snap, dict) else None
    if not isinstance(leases, dict) or not all(isinstance(r, dict) for r in leases.values()):
        raise RuntimeError("the lease snapshot has no usable `leases` map")
    out: dict[str, list[int]] = {}
    for row in leases.values():
        for raw in [*(row.get("changed") or ()), *(row.get("dirty") or ())]:
            folder, _, name = str(raw).rpartition("/")
            m = MIGRATION_NAME_RE.match(name)
            if folder in MIGRATION_DIRS and m:
                out.setdefault(folder, []).append(int(m.group(1)))
    return out


def migration_pins(clusters, root, leases=None) -> dict[str, list[str]]:
    """{cluster id: [`<folder>/<NNNN>_*`, ...]}: for each folder of MIGRATION_DIRS, every cluster of `clusters` ({id: repo paths or globs}) whose paths touch it gets its own next number, above the highest `NNNN_` file under `root` and above every number an unlanded lease holds in that folder (`leases()` answers `lease_migration_numbers`' map; None reads the lease snapshot), distinct across the round, handed out in cluster-id order. A lease read that raises is named on stderr (`_say_read_failure`) and leaves the disk maximum alone. A cluster touching no such folder is absent, and a folder missing under `root` is skipped."""
    root = pathlib.Path(root)
    try:
        held = (leases or (lambda: lease_migration_numbers(root)))() or {}
    except Exception as exc:
        _say_read_failure(
            "the unlanded-lease migration numbers",
            exc,
            "the migration pins count the files on disk only",
        )
        held = {}
    out: dict[str, list[str]] = {}
    for folder in MIGRATION_DIRS:
        if not (root / folder).is_dir():
            continue
        touching = sorted(cid for cid, paths in clusters.items() if _touches_dir(paths, folder))
        if not touching:
            continue
        found = [
            int(m.group(1))
            for f in (root / folder).glob("*")
            if (m := MIGRATION_NAME_RE.match(f.name))
        ]
        nxt = max([*found, *(held.get(folder) or ())], default=-1) + 1
        for cid in touching:
            out.setdefault(cid, []).append("%s/%04d_*" % (folder, nxt))
            nxt += 1
    return out


BACKTICK_RE = re.compile(r"`([^`\n]+)`")
COMMAND_NAME_RE = re.compile(r"^(?:rdc|renet)(?: [a-z][a-z0-9-]*){1,3}")
ROUTE_NAME_RE = re.compile(r"^/[a-z][\w{}:-]*(?:/[\w{}:.-]+)*$")
TABLE_NAME_RE = re.compile(r"\btable\s+`([a-z][a-z0-9_]+)`|`([a-z][a-z0-9_]+)`\s+table\b")


def interface_names(text) -> set[str]:
    """The shared-name candidates a cluster's box text carries: a backticked `rdc ...` or `renet ...` command (its words up to the first flag, at most four), a backticked route that starts with `/`, and a backticked snake_case name beside the word `table`, each tagged `command:`, `route:` or `table:`."""
    out = set()
    for raw in BACKTICK_RE.findall(str(text or "")):
        tok = raw.strip()
        if m := COMMAND_NAME_RE.match(tok):
            out.add("command:" + m.group(0))
        elif ROUTE_NAME_RE.match(tok) and not tok.endswith((".ts", ".py", ".md", ".json")):
            out.add("route:" + tok)
    for m in TABLE_NAME_RE.finditer(str(text or "")):
        out.add("table:" + (m.group(1) or m.group(2)))
    return out


def shared_names(texts) -> dict[str, list[str]]:
    """{name: [cluster ids]} of the `interface_names` that two or more clusters of `texts` ({cluster id: box text}) carry: the names their writers meet on, so one of them cannot pick another spelling."""
    seen: dict[str, set[str]] = {}
    for cid, text in texts.items():
        for name in interface_names(text):
            seen.setdefault(name, set()).add(cid)
    return {n: sorted(c) for n, c in sorted(seen.items()) if len(c) > 1}


def round_pins(clusters, texts, root, leases=None) -> dict[str, dict[str, list[str]]]:
    """{cluster id: {"migrations": [...], "shared": [...]}} for the round, computed before any writer starts: `migration_pins` over `clusters` ({id: paths}) and the `shared_names` of `texts` ({id: box text}) each cluster takes part in. A cluster with neither is absent."""
    out: dict[str, dict[str, list[str]]] = {}
    for cid, pins in migration_pins(clusters, root, leases).items():
        out.setdefault(cid, {"migrations": [], "shared": []})["migrations"] = pins
    for name, cids in shared_names(texts).items():
        for cid in cids:
            out.setdefault(cid, {"migrations": [], "shared": []})["shared"].append(name)
    return out


def write_pins(path, pins) -> None:
    """The round's pins file: `round_pins`' map as sorted JSON, written at `path` before the writers start, for the lead to quote in every brief."""
    path = pathlib.Path(path)
    path.write_text(json.dumps(pins, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def pins_line(pins, shared=()) -> str:
    """The `Pins:` line of an armed brief: the cluster's migration numbers (`migration_pins`), then the names it shares with another cluster (`shared_names`), or `-` when none; the lead adds any it knows by hand."""
    return "Pins: %s; shared names (commands, routes, tables): %s" % (
        ", ".join("migration %s" % p for p in pins) if pins else "no migration number",
        ", ".join(shared) or "-",
    )


def cluster_paths(cl) -> list[str]:
    """The repo paths and globs a cluster's `files` text names, read as the spawn guard reads a survey Owns cell (`block_writer_brief.cell_globs`, then `wl_planconc.normalize_owns`); [] when it names none."""
    _claude_on_path()
    import wl_planconc as X
    from rediacc_hooks.guards import block_writer_brief as WB

    globs, _problems = X.normalize_owns(WB.cell_globs(cl.get("files") or ""), None)
    return globs


def cluster_plans(cl, classes) -> list[str]:
    """The plan file names a cluster works: the plan each of its sigs sits under in the survey's section 1 (`classes`, `survey_classes`), every `PLAN-<x>.md` its head names, and for a `READY-<stem>` cluster `PLAN-<stem>.md`."""
    sigs = set(cl.get("sigs") or ())
    out = {plan for plan, sig in classes or () if plan and sig in sigs}
    out.update(PLAN_FILE_RE.findall(str(cl.get("head") or "")))
    cid = str(cl.get("id") or "")
    if cid.startswith(READY_CLUSTER_PREFIX):
        out.add("PLAN-%s.md" % cid[len(READY_CLUSTER_PREFIX) :])
    return sorted(out)


def repair_cluster_id(area) -> str:
    """`REPAIR-` and the area's alphanumeric tokens joined by hyphens."""
    return REPAIR_CLUSTER_PREFIX + "-".join(re.findall(r"[A-Za-z0-9]+", str(area)))


def repair_carried(items, area, repairs) -> bool:
    """Whether an area's repair is already carried: a queued or running repair entry covers it (`repairs`, `all` included), or an open, deferred or leased item of any session names the area or its `REPAIR-` cluster id."""
    if area in repairs or "all" in repairs:
        return True
    cid = _id_re(repair_cluster_id(area))
    for rec in items or ():
        if rec.get("state") not in REPAIR_ITEM_STATES:
            continue
        text = " ".join(str(rec.get(k) or "") for k in ("text", "lastnote", "lease_note"))
        if area in text or cid.search(text):
            return True
    return False


def red_held(clusters, facts_red, classes) -> dict[str, str]:
    """{cluster id: area} of the `clusters` the land's red limit would hold back, judged by `land_delta.blocked` itself, one area at a time as the land judges a repair: each cluster read as a lease whose paths are its files (`cluster_paths`) and whose plans are its plans (`cluster_plans`), a gate selected when its declared inputs (`facts_red["inputs"]`) name one of those paths. A `REPAIR-` cluster is never held."""
    open_delta = dict(facts_red.get("open_delta") or {})
    if not open_delta:
        return {}
    ld = _land_delta()
    inputs = dict(facts_red.get("inputs") or {})

    def selects(paths):
        return [g for g, hit in inputs.items() if any(hit(p) for p in paths)]

    leases = [
        ld.Lease(
            id=str(cl["id"]),
            paths=tuple(cluster_paths(cl)),
            plans=tuple(cluster_plans(cl, classes)),
        )
        for cl in clusters
        if not str(cl.get("id") or "").startswith(REPAIR_CLUSTER_PREFIX)
    ]
    out: dict[str, str] = {}
    for area in sorted(set(open_delta.values())):
        rows = {g: a for g, a in open_delta.items() if a == area}
        for cid in ld.blocked([x for x in leases if x.id not in out], rows, selects):
            out[cid] = area
    return out


def repair_cluster(area, facts_red) -> dict:
    """The free cluster that staffs an open area's repair: its id (`repair_cluster_id`), no sigs, the brief's files, and a head naming the area's open gates, the `Land-Repair:` trailer its commits carry and the brief."""
    gates = sorted(g for g, a in (facts_red.get("open_delta") or {}).items() if a == area)
    brief = (facts_red.get("briefs") or {}).get(area) or {}
    head = (
        "repair the open red area %s (gate(s) %s); its commits carry `Land-Repair: %s`; brief %s"
        % (
            area,
            ", ".join(gates) or "none named",
            area,
            brief.get("path") or "none written",
        )
    )
    return {
        "id": repair_cluster_id(area),
        "sigs": [],
        "head": _clip_to(head, FILES_MAX),
        "files": _clip_to(", ".join(brief.get("files") or ()), FILES_MAX),
        "repair": area,
    }


def steer_red(facts, free, red, items, classes) -> list[dict]:
    """`free` without the clusters an open red area holds (`red_held`), each listed in `facts["red_steered"]` as {"id", "area"}, plus one `repair_cluster` per area that held one and whose repair nothing carries (`repair_carried`). `red()` returns the `red_areas` facts; a read that raises keeps `free` as it is and is named in `facts["steer_error"]`."""
    try:
        got = red() or {}
        held = red_held(free, got, classes)
    except Exception as exc:
        err = "red: %s: %s" % (type(exc).__name__, str(exc)[:120])
        facts["steer_error"] = "; ".join(filter(None, (facts.get("steer_error"), err)))
        return free
    facts["red_steered"] = [
        {"id": cl["id"], "area": held[cl["id"]]} for cl in free if cl["id"] in held
    ]
    out = [cl for cl in free if cl["id"] not in held]
    repairs = set(got.get("repairs") or ())
    areas = dict.fromkeys(held[cl["id"]] for cl in free if cl["id"] in held)
    out.extend(repair_cluster(a, got) for a in areas if not repair_carried(items, a, repairs))
    return out


def lease_overlaps(root, clusters, now=None) -> dict[str, str]:
    """{cluster id: "<lease> shares <paths>; ..."} of the `clusters` whose files (`cluster_paths`) an unlanded lease changed or holds dirty, read as the spawn guard reads them: `block_writer_brief.read_snapshot` (the lease snapshot `.ci/cache/leases-snapshot.json`, refused when missing or older than its window), `shared_globs` (the shared generated files no overlap counts) and `overlaps`, both its refusing rows (a lease still being written, or held) and its land-after rows (a finished or idle lease). A `REPAIR-` cluster and a cluster that names no file are not judged. Raises RuntimeError naming why the snapshot cannot be used."""
    import time

    _claude_on_path()
    import wl_planconc as X
    from rediacc_hooks.guards import block_writer_brief as WB

    snap, why = WB.read_snapshot(root, time.time() if now is None else now)
    if snap is None:
        raise RuntimeError(why)
    shared, _why = WB.shared_globs(root)
    out: dict[str, str] = {}
    for cl in clusters:
        if str(cl.get("id") or "").startswith(REPAIR_CLUSTER_PREFIX):
            continue
        globs = cluster_paths(cl)
        if not globs:
            continue
        hard, after = WB.overlaps(X, globs, snap, shared, set(), set())
        lines = hard + ["lease %s (unlanded) shares %s" % (lid, seen) for lid, seen in after]
        if lines:
            out[str(cl["id"])] = "; ".join(lines)
    return out


def steer_overlap(facts, free, overlap) -> list[dict]:
    """`free` without the clusters `overlap(free)` names, each listed in `facts["overlap_steered"]` as {"id", "leases"}; a `REPAIR-` cluster is kept whatever it names. A read that raises keeps `free` as it is and is named in `facts["steer_error"]`."""
    try:
        got = overlap(free) or {}
    except Exception as exc:
        err = "overlap: %s: %s" % (type(exc).__name__, str(exc)[:160])
        facts["steer_error"] = "; ".join(filter(None, (facts.get("steer_error"), err)))
        return free
    hit = {k: v for k, v in got.items() if not str(k).startswith(REPAIR_CLUSTER_PREFIX) and v}
    facts["overlap_steered"] = [
        {"id": cl["id"], "leases": hit[cl["id"]]} for cl in free if cl["id"] in hit
    ]
    return [cl for cl in free if cl["id"] not in hit]


# The `wl_planconc.spawn_verdict` kinds `block_plan_concurrency` refuses on files: a live exclusive plan's mutex, an exclusive plan that cannot start beside live ones, and an Owns overlap with a live plan. A plan header refusal (`no-owns`, `owns-none`) is not steered: the spawn guard names it at the start, and it wants a header fix, not a wait.
PLAN_STEER_KINDS = ("mutex", "mutex-own", "overlap")


def live_plan_map(root, session, items, now=None):
    """The live plans `block_plan_concurrency` judges a spawn against, read as it reads them: `wl_planconc.live_plans` over this session's live writers (one `wl_roster.pinned_estimate`) and every session's fresh plan-linked leases, plus the unexpired spawn claims of the worklist's `.spawnclaims` file whose agent has not appeared (`unconsumed`, `with_claims`). Raises RuntimeError when no live writer can be counted and no claim is visible, the case the guard fails open on."""
    import time
    import types

    import wl_planconc as X
    import wl_roster

    root = str(root)
    fold = types.SimpleNamespace(items=list(items or ()))
    with wl_roster.pinned_estimate(root, session) as (_rows, metas):
        live = X.live_plans(root, session, fold)
    path = C.worklist_for(C.project_start({"cwd": root})).with_suffix(X.CLAIMS_SUFFIX)
    pending = X.unconsumed(X.read_claims(path, time.time() if now is None else now), metas, session)
    if live is None and not pending:
        raise RuntimeError("no live writer could be counted and no spawn claim is visible")
    return X.with_claims(live, pending)


def plan_conflicts(root, clusters, classes, live) -> dict[str, str]:
    """{cluster id: the refusal's facts} of the `clusters` `block_plan_concurrency` would refuse on files (PLAN_STEER_KINDS), judged by its own `wl_planconc.spawn_verdict`: each cluster read as a spawn serving its plans (`cluster_plans`) and declaring its files (`cluster_paths`, None when it names none), against `live()` (a `live_plan_map` value) with the plan headers of `root` (`plan_x`). A `REPAIR-` cluster is not judged. `live()` raising is the caller's to name."""
    import wl_planconc as X

    judged = [
        cl for cl in clusters if not str(cl.get("id") or "").startswith(REPAIR_CLUSTER_PREFIX)
    ]
    if not judged:
        return {}
    plans = live()
    out: dict[str, str] = {}
    for cl in judged:
        verdict = X.spawn_verdict(
            set(cluster_plans(cl, classes)),
            plans,
            lambda base: X.plan_x(root, base),
            cluster_paths(cl) or None,
            root=root,
        )
        if not verdict.allow and verdict.kind in PLAN_STEER_KINDS:
            out[str(cl["id"])] = "%s: %s" % (verdict.kind, "; ".join(verdict.lines))
    return out


def steer_plans(facts, free, conflicts) -> list[dict]:
    """`free` without the clusters `conflicts(free)` names, each listed in `facts["plan_steered"]` as {"id", "plans"}; a `REPAIR-` cluster is kept whatever it names. A read that raises keeps `free` as it is and is named in `facts["steer_error"]`."""
    try:
        got = conflicts(free) or {}
    except Exception as exc:
        err = "plans: %s: %s" % (type(exc).__name__, str(exc)[:160])
        facts["steer_error"] = "; ".join(filter(None, (facts.get("steer_error"), err)))
        return free
    hit = {k: v for k, v in got.items() if not str(k).startswith(REPAIR_CLUSTER_PREFIX) and v}
    facts["plan_steered"] = [
        {"id": cl["id"], "plans": hit[cl["id"]]} for cl in free if cl["id"] in hit
    ]
    return [cl for cl in free if cl["id"] not in hit]


def steer_free(
    facts,
    free,
    root,
    session,
    items,
    classes,
    red=None,
    overlap=None,
    plans_live=None,
    setaside=None,
    verdict=None,
):
    """`free` after the five steerings, in order, each recording what it took in `facts` (`red_steered`, `overlap_steered`, `plan_steered`, `backpressure_steered`, `verdict_steered`, the `pipeline` verdict itself, `steer_error`): `capacity`'s and any other reader's one path, so a staffing order built outside `capacity` cannot offer what the hook would not. `red`, `overlap` and `plans_live` are `capacity`'s injected readers (None: the real ones of `root`)."""
    # THE RED-AREA STEERING: a cluster whose files or plan touch an area the land holds open red is no free work, and the area's repair joins the free work in its place until an item or a queued entry carries it.
    free = steer_red(facts, free, red or (lambda: red_areas(root)), items, classes)
    # THE FILE-OVERLAP STEERING: a cluster whose files an unlanded lease already changed would conflict at that lease's landing, so it waits for the landing and the other clusters are offered.
    free = steer_overlap(facts, free, overlap or (lambda clusters: lease_overlaps(root, clusters)))
    # THE PLAN-CONCURRENCY STEERING: a cluster the spawn guard would refuse on a live plan's Owns or mutex is refused here, in the survey, instead of at the start.
    live = plans_live or (lambda: live_plan_map(root, session, items))
    free = steer_plans(facts, free, lambda clusters: plan_conflicts(root, clusters, classes, live))
    # THE SET-ASIDE BACK-PRESSURE: while the session holds SETASIDE_BACKPRESSURE set-aside leases a step can move, no new code cluster is offered; the Stop hook's set-aside order names those leases.
    free = steer_backpressure(facts, free, setaside or (lambda: setaside_count(root, session)))
    # THE PIPELINE VERDICT (PLAN-lease-backlog.md LB3): under `repair` or `drain` no new code cluster is offered either, whatever this session's own set-aside count says.
    return steer_verdict(facts, free, verdict or (lambda: pipeline_verdict(root)))


# THE PIPELINE VERDICT STEERING (PLAN-lease-backlog.md LB3, operator in chat 2026-12-20). The set-aside back-pressure above counts only this session's movable leases; on 2026-12-20 the disk filled with 163 lease trees while checks stood red on the tip. `rediacc_ci.dev.land_backlog` reads the whole pipeline (open areas on the tip, the queue, free disk) and answers repair, drain, build or unknown; under repair or drain the refill offers only `REPAIR-` clusters. An unknown verdict steers nothing, as an unreadable set-aside count does.
VERDICT_HOLDS = ("repair", "drain")


def pipeline_verdict(root) -> dict:
    """`land_backlog.assess(root)`: {"verdict", "reasons", ...}, through the scoped `.ci` loader."""
    import wl_landqueue

    return wl_landqueue._syspath_ci("rediacc_ci.dev.land_backlog").assess(pathlib.Path(root))


def steer_verdict(facts, free, read) -> list[dict]:
    """`free` without its code clusters while `read()` answers a verdict in VERDICT_HOLDS, each listed in `facts["verdict_steered"]` as {"id", "verdict"}; a `REPAIR-` cluster is kept. `facts["pipeline"]` records the verdict and its reasons. A read that raises is named in `facts["steer_error"]` and holds the code clusters back, as a `repair` verdict does."""
    try:
        got = read()
    except Exception as exc:
        # A read that RAISES fails closed (review ec112409.1): `land_backlog.assess` already turns a failed read into `unknown`, so a raise means the verdict module itself is broken, and holding new code clusters until it is fixed costs little. The error is named.
        err = "verdict: %s: %s" % (type(exc).__name__, str(exc)[:160])
        facts["steer_error"] = "; ".join(filter(None, (facts.get("steer_error"), err)))
        got = {"verdict": "repair", "reasons": ["the pipeline verdict could not be read: %s" % err]}
    v = str((got or {}).get("verdict") or "unknown")
    facts["pipeline"] = {"verdict": v, "reasons": list((got or {}).get("reasons") or ())}
    if v not in VERDICT_HOLDS:
        return free
    facts["verdict_steered"] = [
        {"id": cl["id"], "verdict": v}
        for cl in free
        if not str(cl["id"]).startswith(REPAIR_CLUSTER_PREFIX)
    ]
    return [cl for cl in free if str(cl["id"]).startswith(REPAIR_CLUSTER_PREFIX)]


# THE SET-ASIDE BACK-PRESSURE (PLAN-land-queue-speed.md LS6, operator ruling ASKED:2026-12-19T06:07Z). Writers produced leases faster than the queue landed them: on 2026-12-19 about 50 leases held unlanded commits and 93 had been set aside, 45 of them three or more times, while each round staffed new code clusters. At this many set-aside leases a step can move, the refill offers only `REPAIR-` clusters and the set-aside order (`wl_landqueue.check_setaside`) is the work.
SETASIDE_BACKPRESSURE = 20


def setaside_count(root, session) -> int:
    """The set-aside leases of `session` a step can move (`wl_landqueue.setaside_total`), read from the land queue of the checkout at `root`."""
    import wl_landqueue

    return wl_landqueue.setaside_total(
        wl_landqueue._land_queue().common_dir(pathlib.Path(root)), str(session)[:8]
    )


def steer_backpressure(facts, free, count) -> list[dict]:
    """`free` without its code clusters while `count()` is at least SETASIDE_BACKPRESSURE, each listed in `facts["backpressure_steered"]` as {"id", "setaside"}; a `REPAIR-` cluster is kept. `facts["setaside"]` records the count. A read that raises keeps `free` whole and is named in `facts["steer_error"]`, as the other steerings do."""
    try:
        n = int(count())
    except Exception as exc:
        err = "setaside: %s: %s" % (type(exc).__name__, str(exc)[:160])
        facts["steer_error"] = "; ".join(filter(None, (facts.get("steer_error"), err)))
        return free
    facts["setaside"] = n
    if n < SETASIDE_BACKPRESSURE:
        return free
    facts["backpressure_steered"] = [
        {"id": cl["id"], "setaside": n}
        for cl in free
        if not str(cl["id"]).startswith(REPAIR_CLUSTER_PREFIX)
    ]
    return [cl for cl in free if str(cl["id"]).startswith(REPAIR_CLUSTER_PREFIX)]


def held_cluster_ids(status) -> dict[str, str]:
    """{cluster id: note} of the clusters a standing `runner-hold:<cluster-id>` item holds (`runner_status` state `held`). A released hold, and a prose hold past HOLD_MAX_MIN, are absent, so the cluster counts as free again."""
    return {
        name: note
        for name, (state, note) in (status or {}).items()
        if state == "held" and re.fullmatch(HOLD_CLUSTER_RE, name)
    }


def _staffing_read(facts, name, read) -> set[str]:
    """The set `read()` returns, or the empty set when it raises, with the error named under `staffing_error` in `facts` (one `<name>: <type>: <message>` per failed source)."""
    try:
        return set(read() or ())
    except Exception as exc:
        err = "%s: %s: %s" % (name, type(exc).__name__, str(exc)[:120])
        facts["staffing_error"] = "; ".join(filter(None, (facts.get("staffing_error"), err)))
        return set()


def in_scope(boxes, text) -> list:
    """The ready boxes whose plan the survey `text` names (as `PLAN-<stem>.md` or as the bare `<stem>`, whole words), so a filtered round's survey does not count the other plans' ready boxes as dropped (review 7d8f46bb.2). A survey that names none of the ready plans keeps them all: it is not a filtered survey but an unreadable one, and the machine's verdict stands."""
    boxes = list(boxes or ())
    keep = []
    for b in boxes:
        stem = pathlib.Path(b.rel).name.removesuffix(".md").removeprefix("PLAN-")
        if re.search(r"(?<![\w-])(?:PLAN-)?%s(?![\w-])" % re.escape(stem), text):
            keep.append(b)
    return keep or boxes


def assess(clock_fires, clock_facts, cap) -> tuple[str, str]:
    """(kind, why) of the writers-now check: ("staff", "") when live runners start from the current survey, ("due", why) when a new round is due, ("refill", "") when writers start from the current survey, ("", "") otherwise.

    STAFF RUNNERS decides first: a live target with startable boxes that no `runner:<target>` item staffs and no fresh `runner-hold:<target>` item holds (`unstaffed`) orders its runner instead of a new survey, the clock's included, because a survey cannot move a live box and rounds r77 to r81 re-surveyed five times over 230 unstaffed live boxes. A new round is therefore due only once every CODE cluster and every live target with startable boxes is staffed or held. The clock (`due`) decides next; its message carries the capacity shortfall (`short`) beside it. A survey at least REFRESH_GAP_MIN minutes old whose round is not still producing it (`producing`, which the Stop segment sets through `producing(cap, rows, live)`: the round's row passed to the segment's `_wn_live`, itself `survey_live` over the stop's live tasks and fold) is then due, once something `moved` since its round started, when it has no free cluster left or REFRESH_TICKS of its boxes read ticked. A refill fires when the roster counts fewer than CAPACITY_FLOOR live writers, the survey still holds a free cluster (open CODE work) and the host's free memory covers at least one more writer (`mem_room`), inside the clock's window or not. A stand-down or an empty Promoted queue (in `clock_facts`) silences all three.
    """
    if not clock_facts or clock_facts.get("why") or int(clock_facts.get("open") or 0) <= 0:
        return "", ""
    if unstaffed(cap):
        return "staff", ""
    if clock_fires:
        return "due", WHY_CLOCK
    if not cap or not cap.get("read"):
        return "", ""
    if (
        (cap.get("age") or 0) >= REFRESH_GAP_MIN
        and not cap.get("producing")
        and cap.get("moved", True)
    ):
        if not cap["free"]:
            return "due", WHY_EXHAUSTED % cap["round"]
        if cap["ticked"] >= REFRESH_TICKS:
            return "due", WHY_TICKED % (cap["ticked"], cap["round"], REFRESH_TICKS)
    if short(cap):
        return "refill", ""
    return "", ""


def short(cap) -> bool:
    """True when the roster counts fewer than CAPACITY_FLOOR live writers, the newest survey still holds a free startable cluster, and the host's free memory covers at least one more writer (`mem_room` above 0, or unknown). An uncountable roster (live None) or an unread survey is never short."""
    if not cap or not cap.get("read"):
        return False
    live = cap.get("live")
    room = cap.get("mem_room")
    return (
        live is not None
        and live < cap.get("floor", CAPACITY_FLOOR)
        and bool(cap["free"])
        and (room is None or room > 0)
    )


def demand(cap) -> int:
    """How many writers a refill asks for: every free cluster, capped by the host's memory room (`mem_room`) when it is known. The floor triggers the refill and never caps it; memory does."""
    n = len(cap["free"])
    room = cap.get("mem_room")
    return n if room is None else min(n, room)


def staff_fields(cap, me8) -> dict:
    """The fields of worklist_messages.V_WRITERS_NOW_STAFF: one row per unstaffed target (its startable count, the per-value split and the survey section to brief from), and one line naming each other target's staffing (the runner item or the hold and its reason) so the order reads whole."""
    rows = []
    for t in unstaffed(cap):
        split = ", ".join("%d needs %s" % (n, k) for k, n in sorted(t["needs"].items()))
        rows.append(
            "  - %s: %d startable box(es)%s; brief from the survey's section 5 `%s` list"
            % (
                t["target"],
                t["startable"],
                " (%s)" % split if split else "",
                TARGET_GROUP[t["target"]],
            )
        )
        if t.get("drill"):
            rows.append(DRILL_BRIEF % (t["drill"], t["target"]))
    others = [
        "%s %s (%d startable%s)"
        % (t["target"], t["state"], t["startable"], ", %s" % t["note"] if t["note"] else "")
        for t in cap.get("targets") or ()
        if t not in unstaffed(cap)
    ]
    return {
        "n": len(rows),
        "round": cap.get("round"),
        "survey": cap.get("survey"),
        "rows": "\n".join(rows),
        "others": "; ".join(others) or "none",
        "recent": RUNNER_RECENT_MIN,
        "hold": HOLD_MAX_MIN,
        "who": me8,
    }


LEASE_CMD = "./run.sh worktree lease"
PROOF_CYCLE_CMD = "./run.sh worktree proof cycle --me %s --targets %s"
RELEASED_NOTE_RE = re.compile(r"^#(\S+): (until .*, hold released)$")


# ---- the lanes (operator ruling 2026-12-18) -------------------------------------------------
# Ready work that is neither a code cluster nor a live target's proof-cycle queue, and that the `ready-unstaffed` floor did not count: the free hand-run checks (the survey's small-pieces bucket (g), HAND-DRILL boxes with a single-command accept, one lane per target) and the read-only lanes (bucket (e), the free lead steps an investigator reads and reports on, and the `## UNSURE` rows a judge answers). A lane takes one agent and no lease, since it edits no tracked file. Three bounds, on the lanes alone (clusters keep their memory room and no count cap, agent/plans/PLAN-unlimited-writers.md): no lane is ordered while the roster counts LANE_CAP live agents or more, while the 1-minute load average exceeds the CPU count, or while less than LANE_MEM_FREE_MIN of the memory is available.
LANE_CAP = 16
LANE_MEM_FREE_MIN = 0.15
# One lead-step lane per this many free lead steps, LANE_LEAD_MAX at most.
LANE_LEAD_PER = 16
LANE_LEAD_MAX = 3
# How many boxes a lane's line names.
LANE_SHOW = 3
DRILL_LANE = "drill-%s"
LEAD_LANE = "lead-steps-%d"
JUDGE_LANE = "judge"
LANE_IDS = (
    *(DRILL_LANE % t for t in LIVE_TARGETS),
    *(LEAD_LANE % n for n in range(1, LANE_LEAD_MAX + 1)),
    JUDGE_LANE,
)
# `lane:<id>` opening an open or leased item of this session staffs the lane while its worker is live or the item moved in the last RUNNER_RECENT_MIN minutes, the rule of `runner:<target>`; `runner-hold:<lane-id> until:<clause> -- <reason>` holds it (`runner_status` keys a named hold by its name).
LANE_TOKEN_RE = re.compile(
    TEXT_OPEN_RE
    + r"lane:(%s)(?![\w-])(?!\s+#[0-9a-f]{6,})" % "|".join(re.escape(i) for i in LANE_IDS)
)
# A small-pieces bucket head of the compiled survey (`wl_survey`, SMALL_BUCKETS): its letter and its count.
BUCKET_HEAD_RE = re.compile(r"^### \(([a-g])\)[^\n]*\((\d+)\)[ \t]*$", re.MULTILINE)
BUCKET_ROW_RE = re.compile(r"^- (\S+?)#([0-9a-f]{8})[ \t]+([^:\n]*):[ \t]*(.*)$", re.MULTILINE)
DRILL_ON_RE = re.compile(r"^on (%s):" % "|".join(LIVE_TARGETS))
NEXT_HEAD_RE = re.compile(r"^#{2,3} ", re.MULTILINE)
UNSURE_HEAD_RE = re.compile(r"^## UNSURE\b[^\n]*$", re.MULTILINE)
UNSURE_ROW_RE = re.compile(r"^\|[ \t]*PLAN-\S+\.md[ \t]+([0-9a-f]{8})\b", re.MULTILINE)
MEM_TOTAL_RE = re.compile(r"^MemTotal:\s+(\d+)\s+kB\s*$", re.MULTILINE)
WHY_LANE_LAYOUT = "the survey has no small-pieces bucket (e) or (g) and no `## UNSURE` table"


def _bucket(text, letter) -> tuple[int, list[tuple[str, str, str]]] | None:
    """(the count its head carries, the rows it lists as (`<plan>#<sig> <id>`, sig, the text after the colon)) of small-pieces bucket `letter`, or None when the survey has no such head. The survey lists the top rows only; the count is the whole bucket."""
    for head in BUCKET_HEAD_RE.finditer(text):
        if head.group(1) != letter:
            continue
        nxt = NEXT_HEAD_RE.search(text, head.end())
        body = text[head.end() : nxt.start() if nxt else len(text)]
        rows = [
            ("%s#%s %s" % (m.group(1), m.group(2), m.group(3).strip()), m.group(2), m.group(4))
            for m in BUCKET_ROW_RE.finditer(body)
        ]
        return int(head.group(2)), rows
    return None


def lane_work(text, done=()) -> dict:
    """The free lane work a compiled survey names, less the sigs ticked since (`done`): `drills` ({target: [box labels]}, the listed rows of bucket (g) by the target each is run on), `drill_more` (the bucket's rows the survey counts and does not list, whose targets are unknown here), `lead` (the free lead steps of bucket (e): its count less the listed rows ticked since) with `lead_rows` (the listed labels), `judge` (the `## UNSURE` rows) and `layout` (WHY_LANE_LAYOUT when the survey has none of the three, as a hand-written survey does; "" otherwise)."""
    done = set(done or ())
    out: dict[str, Any] = {
        "drills": {},
        "drill_more": 0,
        "lead": 0,
        "lead_rows": [],
        "judge": 0,
        "layout": "",
    }
    drills, lead = _bucket(text, "g"), _bucket(text, "e")
    unsure = UNSURE_HEAD_RE.search(text)
    if drills is None and lead is None and unsure is None:
        out["layout"] = WHY_LANE_LAYOUT
        return out
    if drills is not None:
        count, rows = drills
        out["drill_more"] = max(0, count - len(rows))
        for label, sig, why in rows:
            on = DRILL_ON_RE.match(why)
            if on and sig not in done:
                out["drills"].setdefault(on.group(1), []).append(label)
    if lead is not None:
        count, rows = lead
        out["lead_rows"] = [label for label, sig, _why in rows if sig not in done]
        out["lead"] = max(0, count - (len(rows) - len(out["lead_rows"])))
    if unsure is not None:
        nxt = NEXT_HEAD_RE.search(text, unsure.end())
        body = text[unsure.end() : nxt.start() if nxt else len(text)]
        out["judge"] = sum(1 for sig in UNSURE_ROW_RE.findall(body) if sig not in done)
    return out


def lane_staffed(items, session, now, live_ids=()) -> dict[str, str]:
    """{lane id: "#<item>"} of the lanes a `lane:<id>` item of this session staffs: open or leased, its worker live (`live_ids`) or moved in the last RUNNER_RECENT_MIN minutes. The token counts in the item's own text and in its last note, like `runner:<target>`."""
    live = set(live_ids or ())
    out: dict[str, str] = {}
    for rec in items or ():
        if not C.owned_by_me(rec.get("owner"), session) or rec.get("state") not in RUNNER_STATES:
            continue
        parts = (
            str(rec.get("basetext") or rec.get("text") or ""),
            "\n".join(str(rec.get(k) or "") for k in ("lastnote", "lease_note")),
        )
        found = [lane for part in parts for lane in LANE_TOKEN_RE.findall(part)]
        if not found:
            continue
        age = _upd_min(rec, now)
        if (age is not None and age < RUNNER_RECENT_MIN) or (
            rec.get("state") == ">" and rec.get("worker") in live
        ):
            for lane in found:
                out.setdefault(lane, "#%s" % rec.get("id"))
    return out


def lanes(text, done, items, session, now, live_ids=(), status=None) -> tuple[list[dict], str]:
    """(lane rows, layout) of a survey text. One row per lane with work, in LANE_IDS order: `id`, `n` (the boxes it holds; the lead-step lanes share one count), `what` (the line the order prints), `rows` (up to LANE_SHOW box labels), `state` (`staffed`, `held`, `released` or `unstaffed`) and `note`. `status` is `runner_status`'s answer over the same items (a named hold on a lane id), None for no hold; `layout` is `lane_work`'s."""
    work = lane_work(text, done)
    staffed = lane_staffed(items, session, now, live_ids)
    status = status or {}
    out: list[dict] = []

    def add(lane, n, what, rows):
        if lane in staffed:
            state, note = "staffed", staffed[lane]
        else:
            state, note = status.get(lane, ("unstaffed", ""))
        out.append(
            {
                "id": lane,
                "n": n,
                "what": what,
                "rows": list(rows[:LANE_SHOW]),
                "state": state,
                "note": note,
            }
        )

    for target in LIVE_TARGETS:
        rows = work["drills"].get(target) or []
        if rows:
            add(
                DRILL_LANE % target,
                len(rows),
                "%d free hand-run check(s) on %s; run each box's accept by hand on %s and record "
                "its evidence" % (len(rows), target, target),
                rows,
            )
    wanted = min(LANE_LEAD_MAX, -(-work["lead"] // LANE_LEAD_PER))
    for n in range(1, wanted + 1):
        add(
            LEAD_LANE % n,
            work["lead"],
            "%d free lead step(s) shared by %d lane(s) (the survey's bucket (e)); read-only: "
            "report each box's tick evidence or its blocker" % (work["lead"], wanted),
            work["lead_rows"],
        )
    if work["judge"]:
        add(
            JUDGE_LANE,
            work["judge"],
            "%d row(s) of the survey's `## UNSURE` table; read-only: answer each with one class"
            % work["judge"],
            [],
        )
    return out, work["layout"]


def host_load(path=MEMINFO_PATH) -> dict:
    """{"load1": the 1-minute load average, "cpus": the CPU count, "mem_free": MemAvailable / MemTotal of `path`}. Raises OSError when the load average or the file cannot be read and ValueError when the CPU count or a meminfo line is missing: the caller names the failure, since a guessed load would order or withhold lanes on nothing."""
    load1 = os.getloadavg()[0]
    cpus = os.cpu_count()
    if not cpus:
        raise ValueError("os.cpu_count() returned %r" % (cpus,))
    text = pathlib.Path(path).read_text(encoding="ascii", errors="replace")
    total, avail = MEM_TOTAL_RE.search(text), MEM_AVAILABLE_RE.search(text)
    if total is None or avail is None or int(total.group(1)) <= 0:
        raise ValueError("%s has no usable MemTotal and MemAvailable lines" % path)
    return {
        "load1": float(load1),
        "cpus": int(cpus),
        "mem_free": int(avail.group(1)) / int(total.group(1)),
    }


def lane_gate(load) -> str:
    """Why no lane is ordered now, "" when the host has room: the 1-minute load average exceeds the CPU count, or less than LANE_MEM_FREE_MIN of the memory is available. An unknown load (None) withholds nothing; `capacity` names the failed probe in `load_error`."""
    if not load:
        return ""
    if load["load1"] > load["cpus"]:
        return "the 1-minute load average %.1f exceeds the %d CPU(s)" % (
            load["load1"],
            load["cpus"],
        )
    if load["mem_free"] < LANE_MEM_FREE_MIN:
        return "%d%% of the memory is available, below %d%%" % (
            int(load["mem_free"] * 100),
            int(LANE_MEM_FREE_MIN * 100),
        )
    return ""


def lanes_free(cap) -> list[dict]:
    """The lanes of `cap` with work that nobody staffs or holds (state `unstaffed`, or `released`), before the three bounds."""
    return [
        ln
        for ln in (cap or {}).get("lanes") or ()
        if ln["n"] > 0 and ln["state"] in UNSTAFFED_STATES
    ]


def lanes_ready(cap) -> list[dict]:
    """The lanes the `ready-unstaffed` check orders staffed: `lanes_free(cap)`, none while `lane_gate` withholds them (`cap["lane_gate"]`) or the roster cannot count (`live` None), and no more than the room under LANE_CAP live agents."""
    cap = cap or {}
    live = cap.get("live")
    if live is None or cap.get("lane_gate"):
        return []
    return lanes_free(cap)[: max(0, LANE_CAP - int(live))]


def lane_withheld(cap) -> str:
    """One line naming the free lanes the bounds keep back and why (the load, the memory, or LANE_CAP), "" when none is kept back or the roster cannot count."""
    cap = cap or {}
    free, live = lanes_free(cap), cap.get("live")
    if not free or live is None:
        return ""
    if cap.get("lane_gate"):
        return "LANES WITHHELD: %d free lane(s) (%s) are not ordered while %s." % (
            len(free),
            ", ".join(ln["id"] for ln in free),
            cap["lane_gate"],
        )
    kept = free[max(0, LANE_CAP - int(live)) :]
    if kept:
        return (
            "LANES WITHHELD: %d free lane(s) (%s) wait: %d live agent(s), and the lanes stop at %d."
            % (
                len(kept),
                ", ".join(ln["id"] for ln in kept),
                int(live),
                LANE_CAP,
            )
        )
    return ""


def lane_order(cap, me8=None) -> str:
    """The lane half of the staffing order: "" when `lanes_ready(cap)` is empty, else a head line with the roster count and the host load, one line per lane (its id, its work and up to LANE_SHOW boxes), and the two exits. No trailing newline."""
    cap = cap or {}
    who = me8 or cap.get("who") or "<me>"
    ready = lanes_ready(cap)
    if not ready:
        return ""
    load = cap.get("load")
    host = (
        "load %.1f on %d CPU(s), %d%% of the memory available"
        % (load["load1"], load["cpus"], int(load["mem_free"] * 100))
        if load
        else "host load unknown: %s" % (cap.get("load_error") or "not probed")
    )
    out = [
        "STAFF LANES: %d lane(s) of round %s's survey %s have ready work with no agent on it and "
        "no hold (%d live agent(s), the lanes stop at %d; %s). One agent each, all started in one "
        "message, no lease: a lane edits no tracked file."
        % (len(ready), cap.get("round"), cap.get("survey"), int(cap["live"]), LANE_CAP, host)
    ]
    for ln in ready:
        out.append("  - %s: %s" % (ln["id"], ln["what"]))
        if ln["rows"]:
            more = ln["n"] - len(ln["rows"])
            out.append(
                "    boxes: %s%s"
                % ("; ".join(ln["rows"]), ", and %d more" % more if more > 0 else "")
            )
    out.append(
        "The two exits per lane: `worklist.py --add %s 'lane:<id> <what it runs>'` leased to the "
        "real agent id, or an item carrying `runner-hold:<lane-id> until:<clause> -- <reason>`."
        % who
    )
    return "\n".join(out)


def staffing_clusters(cap) -> list[dict]:
    """The free clusters `staffing_order` names: every free cluster of `cap`, in survey order, cut to the host's memory room when it is known (`mem_room`; 0 names none) and to REFILL_LIST_MAX. The live-writer floor plays no part: ready work with nobody on it is staffed whatever the roster counts."""
    free = list((cap or {}).get("free") or ())
    room = (cap or {}).get("mem_room")
    n = len(free) if room is None else min(len(free), max(0, int(room)))
    return free[: min(n, REFILL_LIST_MAX)]


def staffing_subject(cap) -> dict[str, list[str]]:
    """{"clusters": [ids], "targets": [names]} of what `staffing_order(cap)` orders staffed: the ids of `staffing_clusters(cap)` and the targets of `unstaffed(cap)`. Both empty exactly when `staffing_order(cap)` is "". The latch subject of the `ready-unstaffed` check."""
    return {
        "clusters": [str(cl["id"]) for cl in staffing_clusters(cap)],
        "targets": [t["target"] for t in unstaffed(cap)],
    }


def drills_owed(cap) -> list[str]:
    """The live targets, in LIVE_TARGETS order, whose hand-run checks nobody runs: a startable hand drill of the survey on a target neither staffed nor held, or a free `drill-<target>` lane of such a target. None while the roster cannot count (`live` None). What the hook still asks for at effort `proof` (operator order 2026-12-23): those checks prove landed work and start no writer."""
    if (cap or {}).get("live") is None:
        return []
    lanes = {ln["id"] for ln in lanes_ready(cap)}
    return [
        t["target"]
        for t in (cap or {}).get("targets") or ()
        if t["state"] in UNSTAFFED_STATES
        and (t.get("drill", 0) > 0 or DRILL_LANE % t["target"] in lanes)
    ]


def staffing_order(cap, me8=None) -> str:
    """The one staffing order, shared by the Stop hook's `ready-unstaffed` check and the survey verb (`wl_survey.staffing_order` renders a compiled model through it), so both print the same bytes for the same facts.

    `cap` is `capacity`'s facts, or any dict with `free` (cluster dicts: `id`, `sigs`, `head`, optional `files`), `targets` (`live_targets` rows) and optionally `round`, `survey`, `mem_room`, `mem_gb` and `who`. `me8` is the session prefix the printed commands carry (None: `cap["who"]`, else `<me>`).

    Returns "" when nothing is owed: no free cluster the memory room admits and no unstaffed target (`staffing_subject` is then empty). Otherwise one block with no trailing newline: a head line counting both; per cluster its id, sigs and head, a `files:` line and the lease command; per unstaffed target its startable count and the proof-cycle command, DRILL_BRIEF when hand drills are among them, and for a released hold its note and the ready `worklist.py --tick` line; then the two exits per target, a `runner:<target>` item or a `runner-hold:<target> until:<clause>[,<clause>] -- <reason>` item.
    """
    cap = cap or {}
    who = me8 or cap.get("who") or "<me>"
    shown = staffing_clusters(cap)
    free = list(cap.get("free") or ())
    targets = unstaffed(cap)
    if not shown and not targets:
        return ""
    out = [
        "STAFF READY WORK: %d cluster(s) and %d live target(s) of round %s's survey %s have ready "
        "work with no writer or runner on it and no hold."
        % (len(shown), len(targets), cap.get("round"), cap.get("survey"))
    ]
    if shown:
        out.append(
            "Clusters, one writer each in its own lease, all started in one message; then "
            "`worklist.py --add %s` with the cluster's sigs in the text and `--lease` to the real "
            "agent id:" % who
        )
    for cl in shown:
        sigs = " ".join(cl.get("sigs") or ())
        out.append("  - %s%s: %s" % (cl["id"], " " + sigs if sigs else "", cl.get("head") or ""))
        out.append("    files: %s" % (cl.get("files") or "the survey's section 4 row names them"))
        out.append("    lease: %s" % LEASE_CMD)
    if len(free) > len(shown):
        room = cap.get("mem_room")
        if room is not None and room < len(free):
            out.append(
                "  - host memory: %.1f GB available covers %d more writer(s) at %d GB each with "
                "%d GB spare; the other %d free cluster(s) start as writers finish"
                % (
                    cap.get("mem_gb") or 0.0,
                    room,
                    WRITER_MEM_GB,
                    MEM_SPARE_GB,
                    len(free) - len(shown),
                )
            )
        else:
            out.append("  - and %d more free cluster(s) in the survey" % (len(free) - len(shown)))
    if targets:
        out.append("Live targets, run from the proof tree by one proof cycle:")
    for t in targets:
        split = ", ".join("%d needs %s" % (n, k) for k, n in sorted(t["needs"].items()))
        out.append(
            "  - %s: %d startable box(es)%s; %s"
            % (
                t["target"],
                t["startable"],
                " (%s)" % split if split else "",
                PROOF_CYCLE_CMD % (who, t["target"]),
            )
        )
        if t.get("drill"):
            out.append(DRILL_BRIEF % (t["drill"], t["target"]))
        got = RELEASED_NOTE_RE.match(t.get("note") or "") if t["state"] == "released" else None
        if got:
            out.append("    %s" % t["note"])
            out.append(
                "    close the hold: worklist.py --tick %s %s '%s'"
                % (who, got.group(1), got.group(2))
            )
    if targets:
        out.append(
            "The two exits per target: an item carrying `runner:<target>`, leased to the real agent "
            "id; or an item carrying `runner-hold:<target> until:<clause>[,<clause>] -- <reason>`, "
            "each clause one of %s, which holds the target until every clause holds (%d hours at "
            "most) and is then released." % (UNTIL_GRAMMAR, HOLD_UNTIL_MAX_MIN // 60)
        )
    return "\n".join(out)


def refill_shown(cap) -> list[dict]:
    """The free clusters a refill names: every one the demand covers (`demand`), in survey order, up to REFILL_LIST_MAX. The floor triggers the refill and never caps it, so a free cluster beyond the floor is staffed in the same wave; the memory room does cap it."""
    return cap["free"][: min(demand(cap), REFILL_LIST_MAX)]


def refill_fields(cap, me8) -> dict:
    """The fields of worklist_messages.V_WRITERS_NOW_REFILL and V_WRITERS_NOW_SHORT: the free slots below the floor, and each named cluster as `CL-<id> <sigs>: <head>`, with a closing line counting the free clusters past REFILL_LIST_MAX."""
    shown = refill_shown(cap)
    live = int(cap["live"] or 0)
    floor = int(cap.get("floor", CAPACITY_FLOOR))
    slots = max(0, floor - live)
    room = cap.get("mem_room")
    rows = ["  - %s %s: %s" % (cl["id"], " ".join(cl["sigs"]), cl["head"]) for cl in shown]
    if len(cap["free"]) > len(shown):
        rows.append(
            "  - and %d more free cluster(s) in the survey" % (len(cap["free"]) - len(shown))
        )
    if room is not None and room < len(cap["free"]):
        slots = min(slots, room)
        rows.append(
            "  - host memory: %.1f GB available covers %d more writer(s) at %d GB each with %d GB "
            "spare, so start %d now and the rest as writers finish (docs/workstation-resources.md "
            "section 9)" % (cap.get("mem_gb") or 0.0, room, WRITER_MEM_GB, MEM_SPARE_GB, room)
        )
    return {
        "n": demand(cap),
        "live": live,
        "floor": floor,
        "slots": slots,
        "round": cap["round"],
        "survey": cap["survey"],
        "free": len(cap["free"]),
        "rows": "\n".join(rows),
        "who": me8,
    }


# ---- the seeds (WN3) --------------------------------------------------------------


def window_start(rows, session, now) -> datetime.datetime:
    """Where the seeds reach back to: the previous round of this session, else LOOKBACK_H hours before `now`."""
    last = last_round(rows, session)
    if last is not None:
        return C.parse_stamp(last["at"])
    return now - datetime.timedelta(hours=LOOKBACK_H)


def _at(stamp):
    """A datetime from an ISO8601Z stamp, with or without seconds or a fraction; None when unreadable."""
    s = str(stamp or "")
    got = C.parse_stamp(s)
    if got is None and len(s) >= 19:
        got = C.parse_stamp(s[:19] + "Z")
    return got


def _clip(text) -> str:
    one = " ".join(str(text or "").split())
    return one if len(one) <= SEED_TEXT_MAX else one[: SEED_TEXT_MAX - 3] + "..."


def item_seeds(items, session, since) -> list[dict]:
    """Seeds from this session's worklist items: an open item whose every BLOCKED_BY blocker is closed (at any age, kind `unblocked`), then an open item added or updated at or after `since` (kind `item`). One seed per item. The token grammar and the blocker lookup are wl_leasehelp's."""
    import wl_leasehelp as LH

    by_id = {str(r.get("id")): r for r in items}
    out = []
    seen = set()
    mine = [
        r
        for r in items
        if r.get("state") in SEED_ITEM_STATES and C.owned_by_me(r.get("owner"), session)
    ]
    for r in mine:
        refs = LH.blocked_by(r.get("text"))
        if not refs:
            continue
        resolved = [LH.resolve(ref, by_id) for ref in refs]
        if all(rid is not None and by_id[rid].get("state") in LH.CLOSED_STATES for rid in resolved):
            out.append(
                {
                    "kind": "unblocked",
                    "ref": "#%s" % r["id"],
                    "text": "blocker %s closed: %s"
                    % (", ".join("#%s" % x for x in resolved), _clip(r.get("text"))),
                }
            )
            seen.add(r["id"])
    for r in mine:
        if r["id"] in seen:
            continue
        stamps = [s for s in (_at(r.get("first")), _at(r.get("upd"))) if s is not None]
        if stamps and max(stamps) >= since:
            out.append({"kind": "item", "ref": "#%s" % r["id"], "text": _clip(r.get("text"))})
    return out


def armed_seeds(items, session, since) -> list[dict]:
    """Seeds from this session's armed actions that are due (latched, not started) and whose `fired_at` is later than `since`: the hold's event happened, so the prepared action is the first work of the round (kind `armed`). An arm fired at or before `since` was already offered to the previous round."""
    import wl_armed as A

    out = []
    for r in items:
        if not C.owned_by_me(r.get("owner"), session):
            continue
        arm = r.get("arm")
        if not isinstance(arm, dict) or not A.due(arm):
            continue
        fired = _at(arm.get("fired_at"))
        if fired is None or fired <= since:
            continue
        out.append(
            {
                "kind": "armed",
                "ref": "#%s" % r["id"],
                "text": _clip(
                    "%s on %s: %s"
                    % (arm.get("verdict"), " ".join(arm.get("when") or ()), r.get("text"))
                ),
            }
        )
    return out


def review_seeds(records, since) -> list[dict]:
    """Seeds from per-commit review records (`wl_review.dir_records` pairs): every finding still `open` on a review written at or after `since`."""
    out = []
    for _path, review in records:
        at = _at(getattr(review, "reviewed_at", ""))
        if at is None or at < since:
            continue
        for f in getattr(review, "findings", None) or ():
            if getattr(f, "resolution", OPEN_FINDING) != OPEN_FINDING:
                continue
            out.append(
                {
                    "kind": "review",
                    "ref": "%s %s" % (str(review.sha)[:8], f.id),
                    "text": _clip("%s %s:%s %s" % (f.severity, f.file, f.line, f.claim)),
                }
            )
    return out


def report_seeds(reports, session, since) -> list[dict]:
    """Seeds from captured sub-agent reports: `reports` is [(index entry, body text)]. A report of `session` captured at or after `since` gives each of its lines that REPORT_SEED_RE matches (a heading line with the block under it as one seed; a judge-answer JSON line never), at most REPORT_LINES_MAX per report."""
    out = []
    for entry, body in reports:
        if not C.same_session(str(entry.get("session") or ""), str(session)):
            continue
        at = _at(entry.get("at"))
        if at is None or at < since:
            continue
        if body is None:
            out.append(
                {
                    "kind": "report",
                    "ref": "%s (%s)" % (entry.get("agent") or "agent", entry.get("id")),
                    "text": _clip(
                        "body unreadable (%s); read it with worklist.py --reports --show %s"
                        % (entry.get("read_error") or "no body", entry.get("id"))
                    ),
                }
            )
            continue
        n = 0
        lines = str(body).splitlines()
        i = 0
        while i < len(lines) and n < REPORT_LINES_MAX:
            line = lines[i]
            i += 1
            if (
                not REPORT_SEED_RE.search(line)
                or REPORT_NIL_RE.search(line)
                or _is_judge_answer(line)
            ):
                continue
            text = line
            if REPORT_HEAD_RE.search(line):
                # A heading ("Two defects for the lead"), a wholly bold line or a line ending in a colon owns the block under it, bullets and paragraphs alike: that block is the content, so it rides the same seed (bounded by SEED_TEXT_MAX through _clip).
                block, i = _bullets_after(lines, i)
                text = " ".join([line.strip(), *block])
            out.append(
                {
                    "kind": "report",
                    "ref": "%s (%s)" % (entry.get("agent") or "agent", entry.get("id")),
                    "text": _clip(text),
                }
            )
            n += 1
    return out


def _is_judge_answer(line) -> bool:
    """True for a line that parses as a JSON object with the keys `plan`, `sig` and `class`: a survey judge's answer quoted in a report, which is never a seed."""
    try:
        got = json.loads(str(line).strip())
    except ValueError:
        return False
    return isinstance(got, dict) and {"plan", "sig", "class"} <= set(got)


def _bullets_after(lines, start) -> tuple[list[str], int]:
    """The lines of the block under the heading at `lines[start - 1]`, bullets and paragraph lines alike with blank lines skipped, and the index after the last one taken. The block ends at the next heading (not consumed), and a line REPORT_SEED_RE matches or a judge answer also ends it, since that line is a seed of its own and would be clipped away inside the heading's (c08df3b0.1). Nothing taken returns ([], start)."""
    out: list[str] = []
    i = start
    while i < len(lines):
        line = lines[i]
        if line.strip():
            if REPORT_HEAD_RE.search(line) or REPORT_SEED_RE.search(line) or _is_judge_answer(line):
                break
            out.append(line.strip())
        i += 1
    return (out, i) if out else ([], start)


def collect_seeds(items, review_records, reports, session, since) -> list[dict]:
    """Every seed, armed actions first (their event already happened), then reports (the source the survey cannot otherwise see), then items, then review findings. Each source gives at most KIND_MAX seeds, then one `more` seed counting the rest and naming where they are read (MORE_WHERE)."""
    out: list[dict] = []
    for group in (
        armed_seeds(items, session, since),
        report_seeds(reports, session, since),
        item_seeds(items, session, since),
        review_seeds(review_records, since),
    ):
        out.extend(group[:KIND_MAX])
        # item_seeds mixes `unblocked` and `item` kinds in one group, so the overflow is counted per kind.
        held: dict[str, int] = {}
        for seed in group[KIND_MAX:]:
            held[seed["kind"]] = held.get(seed["kind"], 0) + 1
        for kind, count in held.items():
            out.append(
                {
                    "kind": "more",
                    "ref": kind,
                    "text": "%d more %s seed(s) past the cap of %d; read them with %s"
                    % (count, kind, KIND_MAX, MORE_WHERE[kind]),
                }
            )
    return out


SEEDS_HEAD = (
    "# writers-now seeds: round %(round)s, session %(me)s, since %(since)s\n\n"
    "What this session's own records surfaced since its previous round, which the plan text "
    "alone does not show. The survey classifies EVERY seed below as CODE, LIVE (with its "
    "target), PRESENT or closed, in a `## Seeds` table beside the plan boxes "
    "(`seed | class | plan box or new item | evidence`), and a seed that is real work no "
    "box covers becomes a worklist item.\n\n"
)


def render_seeds(seeds, round_id, session, since) -> str:
    head = SEEDS_HEAD % {
        "round": round_id,
        "me": str(session)[:8],
        "since": since.strftime("%Y-%m-%dT%H:%MZ"),
    }
    if not seeds:
        return head + "(no seed: nothing in the records since the previous round)\n"
    lines = [
        "- [S%d] %s %s: %s\n" % (i, s["kind"], s["ref"], s["text"]) for i, s in enumerate(seeds, 1)
    ]
    return head + "".join(lines)


def gather_reports(start, session, since) -> list[tuple[dict, str]]:
    """[(index entry, body)] of this session's reports captured since `since`, read from the wl_report store. A body that cannot be read comes back as None with the error on the entry (`read_error`), never as an empty report."""
    import wl_report

    store = wl_report.store_root(start)
    out = []
    for entry in wl_report.read_index(store):
        if not C.same_session(str(entry.get("session") or ""), str(session)):
            continue
        at = _at(entry.get("at"))
        if at is None or at < since or not entry.get("body"):
            continue
        try:
            out.append((entry, (store / str(entry["body"])).read_text(encoding="utf-8")))
        except OSError as exc:
            # Named as its own seed by report_seeds, so a pruned or unreadable body is seen, never read as a report with nothing in it.
            out.append(({**entry, "read_error": "%s: %s" % (type(exc).__name__, exc)}, None))
    return out


def gather_reviews(root):
    """The review records of the current branch (`wl_review.dir_records`); [] on a detached HEAD, where no branch directory exists."""
    import wl_review

    branch = C.git_branch(root)
    if not branch:
        return []
    records, _malformed = wl_review.dir_records(wl_review.branch_dir(root, branch))
    return records


def _embeds(root, survey, compiled) -> bool:
    """True when the survey file embeds the state_sig a compiled round records (`compiled["state_sig"]`); False for a missing or unreadable file, a row with no state_sig, or another one."""
    want = (compiled or {}).get("state_sig")
    try:
        text = survey_file(root, survey).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return False
    return bool(want) and embedded_state_sig(text) == str(want)


def start_round(
    root,
    session,
    survey,
    now,
    items,
    review_records,
    reports_since,
    verdict=None,
    sig_now=None,
    compiled=None,
    seeds_since=None,
    sets_now=None,
) -> tuple[dict, str]:
    """WN1 + WN3: build the seeds since this session's previous round, write the seeds file beside the survey, write the mechanical ready verdict beside it (`<survey stem>-ready.md`, from `verdict()` or `promoted_ready(root, items)`, both returning the (ready, held) pair, unlike `capacity`'s `ready`, which returns the ready list alone: review 7d8f46bb.3), append the round row.
    `reports_since(since)` returns the [(index entry, body)] pairs (gather_reports in the verb).
    `seeds_since`, a (seeds, since) pair, replaces that read: the survey verb passes the seeds its survey was compiled from, so the seeds file and the row's `seed_count` are the survey's own on a rerun onto the same path, whose window starts before the first run (review dd8ff8db.3).
    The row records `open_sig`, the queue signature `capacity` compares (R20261202.2; `sig_now()` or `current_queue_sig(root, review_records)`, None when the queue cannot be read; a read that raises is named on stderr and recorded in the row as `sig_error`). A verdict read that raises still records the round: the ready file names the error and the row carries `ready_error` (review 7d8f46bb.1), the same tolerance `capacity` gives it.
    The row also names the round's sidecar as `sets` (`sets_path_for`, `<survey stem>.sigs`): the open sigs and the threshold findings (`sets_now()`, None: `queue_sets(root, review_records)`) and the standing holds of `items` (`standing_holds`), the sets `capacity` reads `moved` from (R20261209.5). A read that raises writes no sidecar and removes one a rerun left there, so the round reads as moved, and the row carries `sets_error`.
    `compiled` is the compiler's `round_fields` dict (`compiled`, `skip`, `state_sig`, `same_as`), recorded on the row; a compiled round's survey may hold the previous round's bytes, so the copy refusal applies only without it. Returns (row, seeds text)."""
    compiled = dict(compiled or {})
    is_compiled_round = compiled.get("compiled") is True
    rows = read_rounds(root)
    mine = _mine(rows, session)
    prev = mine[-1] if mine else None
    prev_digest = None if prev is None else survey_digest(survey_file(root, prev["survey"]))
    # A survey path that already holds a previous round's bytes is a copy: refused before anything is written.
    known = {str(r["prev_survey_digest"]) for r in mine if r.get("prev_survey_digest")}
    if prev_digest:
        known.add(prev_digest)
    here = survey_digest(survey_file(root, survey))
    # A compiled round may hold an earlier round's bytes (a skip round, the judged round after SKIP_CAP skips, a rerun onto the same path), but only as the compiler's own output: the survey must embed the state_sig the round records. `compiled: true` alone, over a file that embeds another state_sig or none, is a copy like any other (review c072dbab.1).
    if here and here in known and not (is_compiled_round and _embeds(root, survey, compiled)):
        raise CopiedSurveyError(
            COPIED_SURVEY_REFUSED
            % {"survey": survey, "prev": prev["survey"] if prev else "?", "digest": here[:12]}
        )
    if seeds_since is None:
        since = window_start(rows, session, now)
        seeds = collect_seeds(items, review_records, reports_since(since), session, since)
    else:
        seeds, since = seeds_since
    path = seeds_path_for(survey)
    round_id = new_round_id()
    text = render_seeds(seeds, round_id, session, since)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    ready_error = ""
    try:
        ready_list, held = verdict() if verdict is not None else promoted_ready(root, items)
    except Exception as exc:
        ready_error = "%s: %s" % (type(exc).__name__, str(exc)[:200])
        ready_list, held = [], []
    ready_file = ready_path_for(survey)
    ready_text = render_ready(ready_list, held, round_id)
    if ready_error:
        ready_text += (
            "\nREAD ERROR: the verdict could not be computed (%s); the survey sorts every box by the plan text alone this round.\n"
            % ready_error
        )
    ready_file.write_text(ready_text, encoding="utf-8")
    sig_error = ""
    try:
        open_sig = (sig_now or (lambda: current_queue_sig(root, review_records)))()
    except Exception as exc:
        # The round is still recorded, with a None `open_sig` the next round reads as moved, and the row carries the reason as `sig_error` beside `ready_error`.
        open_sig = None
        sig_error = _say_read_failure(
            "the round's queue signature read",
            exc,
            "the round is recorded with no open_sig, which the next round reads as moved",
        )
    extra: dict[str, Any] = {"ready_error": ready_error} if ready_error else {}
    if sig_error:
        extra["sig_error"] = sig_error
    sets_file = sets_path_for(survey)
    try:
        got = (sets_now or (lambda: queue_sets(root, review_records)))() or {}
        holds = standing_holds(
            runner_status(items, session, now, resolve=hold_resolver(root, items, session))
        )
        sets_file.write_text(
            json.dumps(
                {
                    "sigs": sorted(map(str, got["sigs"])),
                    "findings": sorted(map(str, got["findings"])),
                    "holds": holds,
                },
                sort_keys=True,
            )
            + "\n",
            encoding="utf-8",
        )
    except Exception as exc:
        # No sidecar is a sidecar `capacity` cannot read, which counts as moved: a blind round never skips the next one.
        sets_file.unlink(missing_ok=True)
        extra["sets_error"] = _say_read_failure(
            "the round's set read",
            exc,
            "no sidecar is written, so the next refresh reads the queue as moved",
        )
    if is_compiled_round:
        extra.update(
            compiled=True,
            skip=compiled.get("skip") is True,
            state_sig=compiled.get("state_sig"),
            same_as=compiled.get("same_as"),
        )
    row = append_round(
        root,
        session,
        survey,
        now,
        round_id,
        seeds=str(path),
        seed_count=len(seeds),
        ready=str(ready_file),
        ready_count=len(ready_list),
        started=now.timestamp(),
        prev_survey_digest=prev_digest,
        open_sig=open_sig,
        sets=str(sets_file),
        **extra,
    )
    return row, text
