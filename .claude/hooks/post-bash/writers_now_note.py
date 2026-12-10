#!/usr/bin/env python3
"""PostToolUse(Bash): name a due /writers-now round inside a long turn, not only at the next stop.

WHY (operator report 2026-11-25: no writers-now rounds were visible at the then effort level, now `on`). `writers-now-due` is a Stop-hook check, so it can fire only when a turn ends. Measured on session d778be9d over 2026-11-24/25: rounds started 63 to 107 minutes apart against the then 60-minute window (cut to 30 and then to 20 minutes, `wl_writersnow.WINDOW_MIN`, by the operator requests of 2026-11-26), because the lead's turns (landings, merged-tree checks, gate repairs) ran 30 to 90 minutes and the due round waited for the turn to end. This note reads the same `wl_writersnow.due` verdict after every Bash call and, at effort `on`, adds one line of context naming the round as due, at most once per NOTE_EVERY_MIN minutes per session, so the round starts inside the turn.

The capacity refill rides the same note and the same throttle (operator asks 2026-11-25 and 2026-11-26): whatever the clock says, `wl_writersnow.capacity` and `assess` name every unstaffed startable cluster of the newest survey while the roster's estimate counts fewer than CAPACITY_FLOOR live writers, or name a new round as due once that survey is at least REFRESH_GAP_MIN minutes old and has no free cluster left or REFRESH_TICKS of its boxes were ticked; a clock-due note below the floor names the free slots and those clusters too.

Informational only: the tool call already ran, nothing is refused, and the exit status is 0 whatever happens.
"""

import importlib.util
import json
import os
import pathlib
import sys
import tempfile
import time

HOOKS = pathlib.Path(__file__).resolve().parents[1]
STOP = HOOKS / "stop"


def _load_syspath():
    """The canonical `.claude` hop, loaded BY PATH: this runs as a script, so `rediacc_hooks` is not importable by name until the hop has run."""
    hop_file = HOOKS.parent / "rediacc_hooks" / "syspath.py"
    spec = importlib.util.spec_from_file_location("rediacc_hooks_syspath", hop_file)
    if spec is None or spec.loader is None:
        raise ImportError("no loadable %s" % hop_file)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


# Minutes between two notes for one session: a due round is named again if the turn keeps running without starting it (was 10, halved with the cadence by the operator request of 2026-11-26).
NOTE_EVERY_MIN = 5


# A stamp dated in the future (a clock stepped back) has a negative age and holds nothing, for this throttle and the note throttle above alike.
# Seconds a quiet verdict (nothing due) is reused before the store, QUEUE.md and the roster are read again: the throttle above is set only when a note is emitted, so without this every Bash call of a quiet turn at effort on re-read all three (review 7d036d68.3). A round that falls due inside this gap is named at most this much later.
QUIET_EVERY_SEC = 60


def _stamp_path(me8, quiet=False):
    name = me8 + ".quiet" if quiet else me8
    return pathlib.Path(tempfile.gettempdir()) / "claude-worklist" / "writers-now-note" / name


def _recent_quiet(me8, now):
    try:
        return 0 <= now - _stamp_path(me8, quiet=True).stat().st_mtime < QUIET_EVERY_SEC
    except OSError:
        return False


def _touch_quiet(me8):
    path = _stamp_path(me8, quiet=True)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(str(int(time.time())))


def _recent(me8, now):
    try:
        return 0 <= now - _stamp_path(me8).stat().st_mtime < NOTE_EVERY_MIN * 60
    except OSError:
        return False


def _touch(me8):
    path = _stamp_path(me8)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(str(int(time.time())))


def _not_lead(doc):
    """True for a sub-agent call (the payload carries `agent_id`, the marker the Stop hook uses to block only the main session) or a cwd inside a lease tree: only the lead can start a round, so a writer gets no nudge (worklist #2f9e032d)."""
    if doc.get("agent_id"):
        return True
    cwd = str(doc.get("cwd") or "")
    return "/.claude/worktrees/" in cwd.rstrip("/") + "/"


def note_for(doc, now=None):
    """The note text for one PostToolUse payload, or "" when the call is a sub-agent's or comes from a lease tree (`_not_lead`), neither a round nor a refill is due, effort is `off`, or a note was given within NOTE_EVERY_MIN minutes."""
    now = time.time() if now is None else now
    if _not_lead(doc):
        return ""
    session = str(doc.get("session_id") or "")
    if len(session) < 8:
        return ""
    me8 = session[:8]
    if _recent(me8, now) or _recent_quiet(me8, now):
        return ""
    # Claim the quiet throttle BEFORE the reads below: the hook runner kills this member at 10 s, and a stamp written only after a verdict meant a read slower than that was never stamped, so every Bash call restarted it and timed out again (2026-12-05: 35 s per run, a timeout on each call).
    _touch_quiet(me8)
    _load_syspath().on_sys_path(STOP)
    import wl_worktrees

    # One run's reads share one memo: the lease world, the bindings, the vm:check verdict and the Promoted sigs are each read once (`wl_worktrees.run_memo`).
    with wl_worktrees.run_memo():
        return _note(doc, session, me8)


def _note(doc, session, me8):
    """`note_for`'s verdict once the throttles let it read."""
    import wl_boxready
    import wl_core as C
    import wl_planqueue
    import wl_writersnow

    root = C.project_root(C.project_start({"cwd": doc.get("cwd") or os.getcwd()}))
    if root is None:
        return ""
    root = pathlib.Path(root)
    got, _problems = wl_planqueue.settings_for(root)
    if got.effort != "on":
        return ""
    rows = wl_writersnow.read_rounds(root)
    fires, facts = wl_writersnow.due(
        rows,
        session,
        C.utcnow(),
        wl_writersnow.promoted_open(root),
        None,
        root=root,
    )
    if not facts or facts.get("why") or not facts.get("open"):
        _touch_quiet(me8)
        return ""
    # A survey or roster read that fails leaves the clock's verdict standing (the Stop segment does the same).
    items, live_ids = (), ()
    try:
        roster = _live_rows(doc, session)
        items = _items(doc)
        live_ids = _worker_ids(doc, session, roster)
        cap = wl_writersnow.capacity(
            rows,
            session,
            root,
            items,
            _live_writers(roster),
            lambda: wl_writersnow.promoted_done_sigs(root),
            live_ids=live_ids,
            open_sigs=lambda: wl_writersnow.promoted_open_sigs(root),
            vm_verified=lambda: wl_boxready.vmcheck_admits(root),
        )
    except Exception:
        cap = None
    kind, why = wl_writersnow.assess(fires, facts, cap)
    if kind == "staff":
        _touch(me8)
        f = wl_writersnow.staff_fields(cap, me8)
        return (
            "WRITERS-NOW STAFF (%d live target(s) unstaffed, effort on): start the runner(s) now "
            "from round %s's survey %s, no new survey, then record each with `runner:<target>`:\n%s%s"
            % (
                f["n"],
                f["round"],
                f["survey"],
                f["rows"],
                _stale_runner_lines(wl_writersnow, cap, items, session, live_ids, me8),
            )
        )
    if kind == "due" and why == wl_writersnow.WHY_CLOCK:
        _touch(me8)
        age = facts.get("age")
        since = "no round yet" if age is None else "last round %d min ago" % int(age)
        return (
            "WRITERS-NOW DUE (%s, %d open Promoted box(es), effort on): start the round now, "
            "inside this turn: `.claude/hooks/stop/worklist.py --writers-now-start %s <survey "
            "path>` and the survey agent (.claude/commands/writers-now.md steps 0 and 1). The Stop "
            "hook blocks on it at the next stop anyway; starting it here keeps the 20-minute "
            "cadence.%s" % (since, facts["open"], me8, _short_suffix(wl_writersnow, cap))
        )
    if kind == "due":
        _touch(me8)
        return (
            "WRITERS-NOW DUE (%s, %d open Promoted box(es), effort on): start the next round now, "
            "inside this turn: `.claude/hooks/stop/worklist.py --writers-now-start %s <survey "
            "path>` and the survey agent (.claude/commands/writers-now.md steps 0 and 1)."
            % (why, facts["open"], me8)
        )
    if kind == "refill":
        _touch(me8)
        f = wl_writersnow.refill_fields(cap, me8)
        return (
            "WRITERS-NOW REFILL (%d live writer(s) against a floor of %d, %d slot(s) free, effort "
            "on): start %d writer(s) now from round %s's survey %s, no new survey: %s. Each takes "
            "its cluster's section 4 line in a lease, every free cluster in one message (presumed "
            "independent unless the file lists overlap); the item text carries the cluster's sigs."
            % (
                f["live"],
                f["floor"],
                f["slots"],
                f["n"],
                f["round"],
                f["survey"],
                _cluster_list(wl_writersnow, cap),
            )
        )
    _touch_quiet(me8)
    return ""


def _stale_runner_lines(wn, cap, items, session, live_ids, me8):
    """One line per `[>]` runner item of this session that names an unstaffed target while its worker is not among `live_ids`, else "".

    WHY (worklist #c90d1d75, 2026-12-10T05:4xZ): the STAFF note ordered bench and hostinger runners started while the lead's proof cycle (shell byb5tjr8b) was running them. The runner items #2de45abd and #47598d9b were still leased to be93t0up0, the vm:check rerun shell that exited at 04:54Z before the cycle started, so by the store the targets were unstaffed and the note was right; but "start the runner(s)" invites a duplicate cycle. Naming the stale lease and its dead worker turns the order into the move that fits either case: re-lease the item to the runner that is really live, or start one."""
    import wl_core as C

    targets = {t["target"] for t in wn.unstaffed(cap)}
    live = set(live_ids or ())
    out = []
    for rec in items or ():
        if rec.get("state") != ">" or not C.owned_by_me(rec.get("owner"), session):
            continue
        worker = str(rec.get("worker") or "")
        if not worker or worker in live:
            continue
        text = str(rec.get("basetext") or rec.get("text") or "")
        named = sorted(set(wn.RUNNER_TOKEN_RE.findall(text)) & targets)
        if named:
            out.append(
                "  - #%s (%s) is leased to %s, which is not live: if a runner is already running, "
                "re-lease it with `.claude/hooks/stop/worklist.py --lease %s %s <+min> worker:<live id>`"
                % (rec.get("id"), ", ".join(named), worker, me8, rec.get("id"))
            )
    return "".join("\n" + line for line in out)


def _cluster_list(wn, cap):
    """The free clusters a refill names, `CL-<id> <sigs>` joined by `; `."""
    return "; ".join("%s %s" % (cl["id"], " ".join(cl["sigs"])) for cl in wn.refill_shown(cap))


def _short_suffix(wn, cap):
    """The shortfall a clock-due note carries below the floor (wl_writersnow.short), else ""."""
    if not wn.short(cap):
        return ""
    f = wn.refill_fields(cap, "")
    return (
        " Meanwhile %d slot(s) are free below the floor of %d; start writers now from round %s's "
        "survey: %s." % (f["slots"], f["floor"], f["round"], _cluster_list(wn, cap))
    )


def _items(doc):
    """The worklist fold items of this checkout, read through the store (read-only, no markdown sync); `capacity` keeps this session's own."""
    import wl_core as C
    import wl_store as S

    start = C.project_start({"cwd": doc.get("cwd") or os.getcwd()})
    return S.load(C.worklist_for(start), sync=False).items


def _live_rows(doc, session):
    """The live writer rows the roster estimates for this session (one scan per note), or None when it cannot count."""
    import wl_roster

    return wl_roster.live_writers_estimate(doc.get("cwd") or os.getcwd(), session)


def _live_writers(rows):
    """The live writer count of `rows`, or None when the roster could not count (which never refills)."""
    return None if rows is None else len(rows)


def _live_ids(rows):
    """The live writer agent ids of `rows` (a runner agent is a writer type, so the roster's writer rows carry it), or () when the roster could not count."""
    return (
        () if rows is None else tuple(str(r.get("id") or "") for r in rows if isinstance(r, dict))
    )


def _live_shells(doc, session):
    """The task ids of this session's background shells that are running now, or None when neither source can tell.

    A live process under the session's harness holds each running shell's `tasks/<id>.output` stream (`wl_stucksub.session_holders`, the proof the Stop hook's `wl_liveness.verify_background` reads), which also sees a shell started after the last stop. With the process table blind, the last Stop event's running shells stand, the event's word as the Stop hook takes it when it cannot verify."""
    import wl_roster
    import wl_stucksub

    try:
        return set(wl_stucksub.session_holders())
    except wl_stucksub.ProbeBlindError:
        pass
    try:
        event = json.loads(
            wl_roster.lastevent_path(doc.get("cwd") or os.getcwd(), session).read_text(
                encoding="utf-8"
            )
        )
    except (OSError, ValueError):
        return None
    if not isinstance(event, dict):
        return None
    return {
        str(b.get("id") or "") for b in wl_roster._running(event) if b.get("type") == "shell"
    } - {""}


def _worker_ids(doc, session, rows):
    """The live worker ids the Stop hook's `_live_worker_ids` holds, read with no Stop event: the roster's live writer agents (`_live_ids`), this session's running background shells (`_live_shells`), and `worker:lead` while any of them runs to wake the lead (`wl_leasehelp.lead_covered`). Before 2026-12-08 only the roster's writer agents counted, so a `runner:<target>` leased to the lead's proof-cycle shell or to `worker:lead` read as unstaffed and the note ordered runners the Stop hook saw staffed (#66c1dd1f). () when the roster could not count, so a blind roster still never refills; with no shell source readable the agents stand alone."""
    import wl_leasehelp

    if rows is None:
        return ()
    ids = set(_live_ids(rows))
    shells = _live_shells(doc, session) or set()
    ids |= shells
    if ids:
        ids.add(wl_leasehelp.LEAD_WORKER)
    ids.discard("")
    return tuple(sorted(ids))


def render(text):
    return (
        json.dumps(
            {"hookSpecificOutput": {"hookEventName": "PostToolUse", "additionalContext": text}}
        )
        + "\n"
    )


def main(stdin=None, stdout=None):
    if os.environ.get("COMMIT_REVIEW_CHILD") or os.environ.get("STOPHOOK_CHILD"):
        return 0
    stdin = stdin or sys.stdin
    stdout = stdout or sys.stdout
    try:
        doc = json.loads(stdin.read() or "{}")
        text = note_for(doc) if isinstance(doc, dict) else ""
        if text:
            stdout.write(render(text))
    except Exception:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
