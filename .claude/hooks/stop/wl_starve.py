"""wl_starve: the Stop hook's `starving-hold` check, a hold this session placed that starves ready work (operator request 2026-12-08T05:52Z: "detect 'AI context hold' and enforce AI agent to call /r-unblock").

WHY. At 2026-12-07T20:59Z a session placed three `runner-hold:` items on the bench, hostinger and VM fleet targets, each `until item:53463464` ("the clean proof rerun follows the M0-M4 timing runs, per the consultant"). Nothing worked on that item: it had no live worker and stayed open. The holds stood about nine hours, inside their 24-hour `until:` cap, while about 313 startable live boxes and 191 code clusters stayed frozen behind them, and `ready-unstaffed` stood down because each target "had a hold". Every check was satisfied and nothing moved.

THE CHECK. A hold is STARVING when all three hold:
  1. this session placed it and it has stood at least AGE_MIN minutes: a `runner-hold:<target>` token on one of this session's open, deferred or leased items (target a live target or a cluster id, its age read the way `wl_writersnow.runner_status` reads it, and still inside that function's cap, so an expired hold is `ready-unstaffed`'s already), or a `./run.sh worktree hold` record whose `session` is this session (its age from `held_at`);
  2. its release condition is not moving: some clause it waits on is neither met nor being worked. An `item:<id>` clause moves while the item is leased (`[>]`) to a live worker; a `lease:<id>` clause while the lease has a pending or running land queue entry or its recorded agent is live (a lease the land queue lists as deferred is not moving, and the text names its entry and deferral reason, never "no land queue entry": on 2026-12-08 that wording read as three deferred leases, 1067, 1081 and 1093, gone from the queue, and they were queued again by hand; when the deferred listing does not read, the text says so instead of claiming no entry); a `box:<plan>#<sig8>` clause while a live `[>]` item names the sig or a queued or live lease records the box; a `commit:<sha>` clause while any land queue entry is pending or running; an `operator` clause never (only an answer releases it, and asking is /r-unblock's job).
  A `./run.sh worktree hold` on a lease moves, whatever its clauses say, while the lease took a commit past its cut point in the last ACTIVITY_MIN minutes or a `/r-side-start` claim with a live tmux window holds it (`lease_moving`): on 2026-12-13 lease 1566 was called starving `until item:974003bf` while a side session committed into it several times within the hour (worklist #30768519). A clause that does not read is not moving, and the text says why. A prose hold (no `until:`) has no checkable condition and is not moving. A lease hold the land tail marked `needs-decision` is not moving;
  3. the work it holds is startable: a live target's startable box count in the newest writers-now survey (`wl_writersnow.capacity` facts, `targets`), a held cluster's unticked sigs (`held_out`, the free clusters `capacity` set aside for a standing hold), or a held lease's recorded boxes (its commits past the cut point when it records none). An unread capacity model never stands the check down: the hold is reported with its work as unknown and the reason.
Production is judged like every target (operator ruling ASKED:2026-12-17T05:50Z: it has no held-by-default state, so a hold there holds startable work as any hold does). A `never` lease hold (a superseded copy) is never judged either.

A target held by several items starves only when every hold on it starves: one hold that moves keeps the target held.

THE ORDER. The text names each starving hold, its age, what it holds and why its condition is not moving, and orders `/r-unblock`: it analyzes each hold, asks the operator what only the operator can decide, and releases or re-routes the hold.

THE MARKER CONTRACT (for the /r-unblock command). The check stands down for UNBLOCK_WINDOW_MIN minutes after an /r-unblock run of this session. A run appends ONE JSON row per run to `agent/ledgers/unblock-runs.jsonl` (MARKER_REL):
    {"at": "<YYYY-MM-DDTHH:MM:SSZ, UTC>", "me": "<session id or its 8-character prefix>"}
Extra keys are allowed and ignored. A row whose `me` and the session agree on a prefix of at least 8 characters, stamped no more than UNBLOCK_WINDOW_MIN minutes ago, stands the check down. A ledger that cannot be read, or a row that does not parse, never stands it down: the text names the problem instead.

READY-UNSTAFFED. A starving hold no longer counts as staffing (`release_in_cap`): its target row reads `unstaffed` and its cluster rejoins `free`, so the FLOOR check `ready-unstaffed` orders the work staffed again beside this one.
"""

from __future__ import annotations

import json
import pathlib
import re
from typing import Any

import wl_core as C

# Minutes a hold stands before it can starve.
AGE_MIN = 60
# Minutes since a held lease's newest commit past its cut point within which the lease counts as moving, whoever committed it: the same hour a hold must stand before it can starve.
ACTIVITY_MIN = AGE_MIN
# Minutes an /r-unblock run of this session stands the check down.
UNBLOCK_WINDOW_MIN = 20
# The /r-unblock run ledger (THE MARKER CONTRACT above).
MARKER_REL = "agent/ledgers/unblock-runs.jsonl"
# The shortest prefix on which a marker row's `me` and the session must agree.
ME_PREFIX_MIN = 8
# The targets a starving hold is never judged on: none since production lost its held-by-default state (operator ruling ASKED:2026-12-17T05:50Z).
UNJUDGED_TARGETS: tuple[str, ...] = ()
OPERATOR_CLAUSE = "operator"
HOLD_KIND_RUNNER = "runner-hold"
HOLD_KIND_LEASE = "lease-hold"
# A lease hold's states that are not standing holds.
LEASE_HOLD_DONE = ("released",)
LEASE_HOLD_DECIDE = "needs-decision"
UNKNOWN = None


def _age_text(minutes) -> str:
    whole = int(minutes or 0)
    return "%dh%02dm" % (whole // 60, whole % 60) if whole >= 60 else "%dm" % whole


def _agrees(a, b) -> bool:
    a, b = str(a or ""), str(b or "")
    n = min(len(a), len(b))
    return n >= ME_PREFIX_MIN and a[:n] == b[:n]


def unblock_ran(root, session, now) -> tuple[bool, str]:
    """(True, "") when this session's /r-unblock run is at most UNBLOCK_WINDOW_MIN minutes old in MARKER_REL; (False, "") when none is; (False, problem) when the ledger or a row does not read, which never stands the check down."""
    path = pathlib.Path(root) / MARKER_REL
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return False, ""
    except OSError as exc:
        return False, "%s does not read (%s: %s)" % (MARKER_REL, type(exc).__name__, exc)
    bad = 0
    ran = False
    for line in text.splitlines():
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except ValueError:
            bad += 1
            continue
        if not isinstance(row, dict):
            bad += 1
            continue
        stamp = C.parse_stamp(row.get("at"))
        if stamp is None:
            bad += 1
            continue
        if _agrees(row.get("me"), session) and 0 <= (now - stamp).total_seconds() / 60.0 <= (
            UNBLOCK_WINDOW_MIN
        ):
            ran = True
    problem = '%d row(s) of %s do not parse as {"at", "me"}' % (bad, MARKER_REL) if bad else ""
    return ran, problem


def _item(items, ref):
    ref = str(ref or "").lstrip("#")
    hits = [r for r in items or () if str(r.get("id") or "") == ref]
    if not hits:
        hits = [r for r in items or () if ref and str(r.get("id") or "").startswith(ref)]
    return hits[0] if len(hits) == 1 else None


class World:
    """What a clause's movement is read from: the folded items, the live worker ids, the land queue's pending or running lease ids, its deferred leases and the lease records (each `{"agent", "boxes"}`). `queued` None means the land queue did not read; `deferred` None means its deferred listing did not read; `records` None means the lease records did not read."""

    def __init__(
        self, items, live_ids, queued, records, session, deferred=None, running=None, drainer=True
    ):
        self.items = list(items or ())
        self.live = set(live_ids or ())
        self.queued = queued
        # `{lease id: {"n", "why"}}` of the leases the land queue lists as deferred (`land_queue.deferred_leases`), so a lease clause names the deferral instead of calling the lease gone; None when the listing did not read, so the text never claims a lease has no entry it could not check.
        self.deferred = deferred
        # `{lease id: pid}` of the leases a live landing (a batch holding the land lock, or in its check phase) covers (`land_phase.running_leases`): a deferral entry of an earlier batch does not mean the lease is idle while a running batch lists it.
        self.running = running or {}
        self.records = records
        # Whether a land drainer lives (`wl_landqueue.live_entries_at`): a lease in a pending entry nothing drains is not moving.
        self.drainer = bool(drainer)
        self.session8 = str(session or "")[:8]

    def _lease_id(self, ref, writer=""):
        return ref if "-" in ref else "%s-%s" % (str(writer or self.session8)[:8], ref)

    def _lease_boxes(self, lease_id):
        rows = ((self.records or {}).get(lease_id) or {}).get("boxes") or ()
        return {str(r.get("sig") or "") for r in rows if isinstance(r, dict)}

    def moving(self, kind, ref, writer="") -> tuple[bool, str]:
        """(True, why) when something works on the clause; (False, why) when nothing does."""
        if kind == "item":
            rec = _item(self.items, ref)
            if rec is None:
                return False, "item #%s does not match exactly one item" % ref
            if rec.get("state") == ">" and rec.get("worker") in self.live:
                return True, "item #%s is leased to live worker %s" % (rec["id"], rec["worker"])
            if rec.get("state") == "?" and "DEFAULT:" in str(rec.get("text") or ""):
                # A deferral carrying a DEFAULT moves by itself: the operator answers it, or its window closes and the DEFAULT executes (CLAUDE.md, the `[?]` rule). A hold on it waits on that timer, not on nothing (worklist #b7c061b9 re-routed onto such a deferral and was called starving at once).
                return (
                    True,
                    "item #%s is an operator deferral whose DEFAULT executes when its window closes"
                    % rec["id"],
                )
            worker = rec.get("worker") if rec.get("state") == ">" else ""
            # A `worker:land:<lease>` item is worked by its land entry: its lease in a pending or running entry while a drainer lives is moving, the same reading as wl_judge.staffing (the class sweep of the STAFFING fix).
            if (
                worker
                and str(worker).startswith("land:")
                and self.drainer
                and str(worker)[len("land:") :] in (self.queued or ())
            ):
                return True, "item #%s waits in land queue entry for lease %s" % (
                    rec["id"],
                    str(worker)[len("land:") :],
                )
            return False, "item #%s is open with no live worker%s" % (
                rec["id"],
                " (its lease names %s, not live)" % worker if worker else "",
            )
        if kind == "lease":
            lease_id = self._lease_id(ref, writer)
            if self.queued is None:
                return False, "lease %s: the land queue does not read" % lease_id
            if lease_id in self.queued and self.drainer:
                return True, "lease %s has a land queue entry" % lease_id
            if lease_id in self.running:
                return True, "lease %s is in the running land batch of pid %s" % (
                    lease_id,
                    self.running[lease_id],
                )
            agent = ((self.records or {}).get(lease_id) or {}).get("agent")
            if agent and agent in self.live:
                return True, "lease %s has live writer %s" % (lease_id, agent)
            if self.deferred is None:
                return False, (
                    "lease %s has no pending or running land queue entry and no live writer, and "
                    "whether the land queue lists it as deferred does not read" % lease_id
                )
            held = self.deferred.get(lease_id)
            if held:
                return False, "lease %s is deferred in the land queue (entry %s): %s" % (
                    lease_id,
                    held.get("n"),
                    str(held.get("why") or "")[:160],
                )
            return False, "lease %s has no land queue entry and no live writer" % lease_id
        if kind == "box":
            sig = ref.rpartition("#")[2]
            for rec in self.items:
                if (
                    rec.get("state") == ">"
                    and rec.get("worker") in self.live
                    and sig in str(rec.get("text") or "")
                ):
                    return True, "box %s is named by item #%s on a live worker" % (sig, rec["id"])
            for lease_id in sorted(self.queued or ()):
                if sig in self._lease_boxes(lease_id):
                    return True, "box %s rides queued lease %s" % (sig, lease_id)
            for lease_id, rec in sorted((self.records or {}).items()):
                if rec.get("agent") in self.live and sig in self._lease_boxes(lease_id):
                    return True, "box %s rides lease %s of a live writer" % (sig, lease_id)
            return False, "box %s has no live writer and rides no queued lease" % sig
        if kind == "commit":
            if self.queued is None:
                return False, "commit %s: the land queue does not read" % ref
            if self.queued:
                return True, "a landing is queued (%d lease(s))" % len(self.queued)
            return False, "commit %s is not on the branch and no landing is queued" % ref
        if kind == OPERATOR_CLAUSE:
            return False, "it waits on an operator answer nobody asked for"
        return False, "%s is no clause any reader knows" % ref


def _clause_name(kind, ref) -> str:
    return ref if kind in ("?", OPERATOR_CLAUSE) else "%s:%s" % (kind, ref)


def judge_clauses(clauses, resolve, world, writer="", prose=None) -> tuple[bool, list[str]]:
    """(moving, reasons) of a hold's clauses [(kind, ref)]: met clauses are skipped, and the hold moves only while every unmet clause moves. `resolve(kind, ref)` is `wl_writersnow.hold_resolver`'s reader; an unreadable clause is unmet and not moving. A prose hold (`prose`, by default an empty list) is not moving; an empty list that is not prose is a hold whose clauses are all met already (an answered `operator` clause), which the land tail releases, so it counts as moving."""
    if not clauses:
        if prose is False:
            return True, ["every clause is met; the land tail releases it"]
        return False, ["a prose hold with no checkable condition"]
    stuck: list[Any] = []
    moves: list[Any] = []
    for kind, ref in clauses:
        name = _clause_name(kind, ref)
        if kind not in ("?", OPERATOR_CLAUSE):
            try:
                got = resolve(kind, ref) if resolve else (None, "no reader was handed in")
            except Exception as exc:
                got = (None, "%s: %s" % (type(exc).__name__, str(exc)[:80]))
            verdict, why = got if isinstance(got, tuple) else (got, "")
            if verdict is True:
                continue
            if verdict is None:
                stuck.append("%s does not read (%s)" % (name, why or "no reason given"))
                continue
        ok, why = world.moving(kind, ref, writer)
        (moves if ok else stuck).append("%s: %s" % (name, why))
    return (not stuck), (stuck or moves)


def runner_holds(items, session, now, resolve, world) -> list[dict]:
    """This session's standing `runner-hold:` holds, one dict per token: `kind`, `id`, `target`, `age` (minutes), `moving`, `why` ([str]), `until` (the clause names). A hold past its cap or released by its clauses is no standing hold and is left out, as `wl_writersnow.runner_status` leaves it out."""
    import wl_writersnow as W

    out = []
    for rec in items or ():
        if not C.owned_by_me(rec.get("owner"), session) or rec.get("state") not in W.HOLD_STATES:
            continue
        own = str(rec.get("basetext") or rec.get("text") or "")
        notes = "\n".join(str(rec.get(k) or "") for k in ("lastnote", "lease_note"))
        for in_own, part in ((True, own), (False, notes)):
            for target, clauses, reason in W.hold_tokens(part):
                if target in UNJUDGED_TARGETS:
                    continue
                stood = W._hold_age(rec, now, in_own, bool(clauses))
                limit = W.HOLD_UNTIL_MAX_MIN if clauses else W.HOLD_MAX_MIN
                if stood is None or stood >= limit:
                    continue
                if clauses and W.judge_until(clauses, resolve)[0] is True:
                    continue
                moving, why = judge_clauses(clauses, resolve, world)
                out.append(
                    {
                        "kind": HOLD_KIND_RUNNER,
                        "id": str(rec.get("id") or ""),
                        "target": target,
                        "age": stood,
                        "moving": moving,
                        "why": why,
                        "reason": reason,
                        "until": [_clause_name(k, r) for k, r in clauses],
                    }
                )
    return out


def _lease_clauses(hold) -> list[tuple[str, str]]:
    import wl_writersnow as W

    clauses: list[tuple[str, str]] = []
    for raw in [p.strip() for p in str(hold.get("until") or "").split(",") if p.strip()]:
        if raw == OPERATOR_CLAUSE:
            if not hold.get("answer"):
                clauses.append((OPERATOR_CLAUSE, OPERATOR_CLAUSE))
            continue
        kind, _sep, ref = raw.partition(":")
        if kind == "lease" and ref:
            clauses.append(("lease", ref))
        else:
            clauses.extend(W.parse_until(raw))
    item = str(hold.get("item") or "")
    if item and ("item", item) not in clauses:
        clauses.append(("item", item))
    return clauses


def lease_moving(lease_id, activity) -> str:
    """The words for a held lease that is worked whatever its clauses say, or "": a commit past its cut point under ACTIVITY_MIN minutes old (a side session or any other writer committing into the lease, worklist #30768519), or a side session's claim on it whose tmux window lives. `activity` is `lease_activity`'s dict."""
    row = (activity or {}).get(lease_id) or {}
    commit = row.get("commit")
    if commit and commit[1] is not None and commit[1] < ACTIVITY_MIN:
        return "lease %s received commit %s %s ago" % (
            lease_id,
            str(commit[0])[:10],
            _age_text(commit[1]),
        )
    if row.get("claim"):
        return "lease %s is claimed by live side session %s" % (lease_id, row["claim"])
    if row.get("session"):
        return "lease %s has a live session working in it (pid %s)" % (lease_id, row["session"])
    return ""


def lease_holds(holds, records, heads, session, now, resolve, world, activity=None) -> list[dict]:
    """This session's standing `./run.sh worktree hold` holds: `holds` is `wl_worktrees.read_holds`'s dict, `records` the lease records, `heads` {lease id: True when a repo of the lease moved past its cut point}, `activity` `lease_activity`'s dict (a held lease worked by a recent commit or a live side session's claim moves, `lease_moving`). Each dict as `runner_holds`', `target` the lease id and `boxes` its recorded box sigs. A `never`, broken or released hold, and one older than none of its stamps read, is left out."""
    out = []
    for lease_id, hold in sorted((holds or {}).items()):
        if hold.get("broken") or hold.get("never") or not _agrees(hold.get("session"), session):
            continue
        state = hold.get("state") or ""
        if state in LEASE_HOLD_DONE:
            continue
        stamp = C.parse_stamp(hold.get("held_at"))
        if stamp is None:
            continue
        age = (now - stamp).total_seconds() / 60.0
        clauses = _lease_clauses(hold)
        if state == LEASE_HOLD_DECIDE:
            moving, why = False, ["needs-decision: %s" % (hold.get("state_why") or "?")]
        else:
            moving, why = judge_clauses(
                clauses,
                resolve,
                world,
                hold.get("session") or "",
                prose=not (str(hold.get("until") or "").strip() or hold.get("item")),
            )
            worked = "" if moving else lease_moving(lease_id, activity)
            if worked:
                moving, why = True, [worked]
        rows = ((records or {}).get(lease_id) or {}).get("boxes") or ()
        boxes = sorted({str(r.get("sig") or "?") for r in rows if isinstance(r, dict)})
        out.append(
            {
                "kind": HOLD_KIND_LEASE,
                "id": lease_id,
                "target": lease_id,
                "age": age,
                "moving": moving,
                "why": why,
                "reason": str(hold.get("reason") or ""),
                "until": [_clause_name(k, r) for k, r in clauses],
                "boxes": boxes,
                "moved": bool((heads or {}).get(lease_id)),
            }
        )
    return out


def held_work(hold, cap, cap_problem="") -> tuple[int | None, str]:
    """(count, words) of the startable work `hold` holds; count None when it cannot be read, the words then saying why."""
    import wl_writersnow as W

    if hold["kind"] == HOLD_KIND_LEASE:
        if hold.get("boxes"):
            return len(hold["boxes"]), "lease box(es) %s" % " ".join(hold["boxes"])
        return (1, "its commits past the cut point") if hold.get("moved") else (0, "no commit")
    target = hold["target"]
    if not cap or not cap.get("targets"):
        why = cap_problem or "no writers-now survey of this session reads"
        return UNKNOWN, "work unknown: %s" % why
    if re.fullmatch(W.HOLD_CLUSTER_RE, target):
        for cl in cap.get("held_out") or ():
            if str(cl.get("id")) == target:
                sigs = list(cl.get("sigs") or ())
                return len(sigs), "cluster box(es) %s" % " ".join(sigs)
        return 0, "no unticked box of the survey"
    for row in cap.get("targets") or ():
        if row.get("target") == target:
            return int(row.get("startable") or 0), "%d startable %s box(es)" % (
                int(row.get("startable") or 0),
                target,
            )
    return 0, "no %s row in the survey" % target


def starving(holds, cap, cap_problem="") -> list[dict]:
    """The starving holds of `holds` (`runner_holds` + `lease_holds`): at least AGE_MIN minutes old, not moving, over startable work (a count above 0, or unknown), and, for a target or cluster, every standing hold on it starving. Each dict gains `work` (count or None) and `held` (words)."""
    by_target: dict[tuple[str, str], list[dict]] = {}
    for hold in holds:
        by_target.setdefault((hold["kind"], hold["target"]), []).append(hold)
    out = []
    for group in by_target.values():
        if any(h["moving"] or h["age"] < AGE_MIN for h in group):
            continue
        for hold in group:
            count, words = held_work(hold, cap, cap_problem)
            if count == 0:
                continue
            out.append({**hold, "work": count, "held": words})
    return out


def release_in_cap(cap, starved) -> list[str]:
    """Turn the starving runner holds of `starved` back into unstaffed work in `cap` (`wl_writersnow.capacity` facts), in place: a held target row reads `unstaffed` with a note naming the starving hold, and a held cluster rejoins `free`. Returns the targets and cluster ids released."""
    import wl_writersnow as W

    if not cap:
        return []
    released = []
    names = {h["target"]: h for h in starved if h["kind"] == HOLD_KIND_RUNNER}
    for row in cap.get("targets") or ():
        hold = names.get(row.get("target"))
        if hold and row.get("state") == "held":
            row["state"] = "unstaffed"
            row["note"] = "#%s: hold starving (%s)" % (hold["id"], "; ".join(hold["why"]))
            released.append(row["target"])
    keep = []
    for cl in cap.get("held_out") or ():
        name = str(cl.get("id"))
        if name in names and re.fullmatch(W.HOLD_CLUSTER_RE, name):
            cap.setdefault("free", []).append(cl)
            (cap.get("held_clusters") or {}).pop(name, None)
            released.append(name)
        else:
            keep.append(cl)
    if "held_out" in cap:
        cap["held_out"] = keep
    return released


def render(starved, me8, problems=()) -> str:
    """The `starving-hold` text."""
    out = [
        "STARVING HOLD (blocks at every effort level): %d hold(s) this session placed have stood "
        "%d minutes or more on a release condition nothing is moving, over startable work."
        % (len(starved), AGE_MIN)
    ]
    for h in starved:
        until = " until %s" % ",".join(h["until"]) if h["until"] else " (prose, no until:)"
        if h["kind"] == HOLD_KIND_RUNNER:
            head = "#%s runner-hold:%s%s" % (h["id"], h["target"], until)
        else:
            head = "lease %s worktree hold%s" % (h["id"], until)
        out.append("  - %s, %s old, holds %s" % (head, _age_text(h["age"]), h["held"]))
        out.append("    reason: %s" % (h.get("reason") or "(none)"))
        out.append("    not moving: %s" % "; ".join(h["why"]))
    out.extend("  ! %s" % p for p in problems)
    out.append(
        "Run /r-unblock now: it analyzes each hold, asks the operator what only the operator can "
        "decide, and releases or re-routes the hold. The check stands down for %d minutes after "
        'an /r-unblock run of session %s (one {"at", "me"} row in %s). A starving hold no longer '
        "counts as staffing, so ready-unstaffed names its work too."
        % (UNBLOCK_WINDOW_MIN, me8, MARKER_REL)
    )
    return "\n".join(out)


def lease_world(root) -> tuple[dict | None, dict | None, dict, str]:
    """(holds, records, heads, problem) from `wl_worktrees.read_world(root)`: holds and records None with the problem named when the world does not read; `heads` {lease id: True when a repo moved past its cut point}."""
    import wl_worktrees

    try:
        world = wl_worktrees.read_world(root)
    except Exception as exc:
        return (
            None,
            None,
            {},
            "the lease records do not read (%s: %s)"
            % (
                type(exc).__name__,
                str(exc)[:120],
            ),
        )
    heads = {}
    for lease_id, repos in (world.get("leases") or {}).items():
        base = ((world.get("records") or {}).get(lease_id) or {}).get("base") or {}
        heads[lease_id] = any(
            row.get("head") and base.get(repo) and row.get("head") != base.get(repo)
            for repo, row in (repos or {}).items()
        )
    return world.get("holds") or {}, world.get("records") or {}, heads, ""


NO_TMUX_SERVER = re.compile(
    r"no server running|error connecting to|no current client", re.IGNORECASE
)


def _side_claims(root) -> tuple[dict, set, str]:
    """(the `/r-side-start` claims `{name: record}`, the live tmux window ids, problem). No tmux server reads as no live window; a tmux that fails or does not run is a problem."""
    import subprocess

    import wl_landqueue

    try:
        claims = wl_landqueue._syspath_ci("rediacc_ci.dev.side_session").load_claims(root)
    except Exception as exc:
        return (
            {},
            set(),
            "the side-session claims do not read (%s: %s)"
            % (
                type(exc).__name__,
                str(exc)[:120],
            ),
        )
    if not claims:
        return {}, set(), ""
    try:
        got = subprocess.run(
            ["tmux", "list-windows", "-a", "-F", "#{window_id}"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if got.returncode == 0:
            windows = set(got.stdout.split())
        elif NO_TMUX_SERVER.search(got.stderr or ""):
            windows = set()
        else:
            return (
                claims,
                set(),
                "tmux list-windows failed (rc=%d: %s), so no side-session claim reads as live"
                % (got.returncode, (got.stderr or "").strip()[:120]),
            )
    except (OSError, subprocess.SubprocessError) as exc:
        return (
            claims,
            set(),
            "tmux does not run (%s: %s), so no side-session claim reads as live"
            % (type(exc).__name__, str(exc)[:120]),
        )
    return claims, windows, ""


def lease_activity(root, lease_ids, now) -> tuple[dict, str]:
    """({lease id: {"commit": (sha, minutes ago) or None, "claim": side session name or ""}}, problem) for `lease_ids`: the newest commit of any of the lease's repos whose head moved past its cut point (`wl_worktrees.read_world`, memoized per stop), and the `/r-side-start` claim on the lease whose tmux window lives."""
    import subprocess

    import wl_worktrees

    ids = list(lease_ids or ())
    if not ids:
        return {}, ""
    problems = []
    try:
        world = wl_worktrees.read_world(root)
    except Exception as exc:
        world = {}
        problems.append(
            "the lease commits do not read (%s: %s)" % (type(exc).__name__, str(exc)[:120])
        )
    claims, windows, cp = _side_claims(root)
    if cp:
        problems.append(cp)
    out = {}
    for lease_id in ids:
        base = ((world.get("records") or {}).get(lease_id) or {}).get("base") or {}
        newest = None
        for repo, row in ((world.get("leases") or {}).get(lease_id) or {}).items():
            head = row.get("head")
            if not head or not base.get(repo) or head == base.get(repo):
                continue
            try:
                got = subprocess.run(
                    ["git", "-C", row["path"], "log", "-1", "--format=%ct", head],
                    capture_output=True,
                    text=True,
                    timeout=10,
                    check=False,
                )
                stamp = int(got.stdout.strip()) if got.returncode == 0 else None
            except (OSError, ValueError, subprocess.SubprocessError):
                stamp = None
            if stamp is None:
                problems.append(
                    "the newest commit of %s (%s) does not read, so its activity is unknown"
                    % (lease_id, repo)
                )
                continue
            minutes = (now.timestamp() - stamp) / 60.0
            if newest is None or minutes < newest[1]:
                newest = (head, minutes)
        claim = ""
        for name in sorted(claims):
            rec = claims[name] or {}
            if rec.get("lease") == lease_id and rec.get("window") and rec["window"] in windows:
                claim = name
                break
        out[lease_id] = {
            "commit": newest,
            "claim": claim,
            "session": live_session_in(pathlib.Path(root) / ".claude" / "worktrees" / lease_id),
        }
    return out, "; ".join(problems)


def live_session_in(tree, proc=pathlib.Path("/proc")) -> str:
    """The pid of a live `claude` process whose working directory is `tree` or under it, or "". A peer session working inside a held lease (2026-12-15: the cyber session in lease d778be9d-1566, started without `/r-side-start`, so no claim names it) keeps that lease moving although it has not committed for an hour."""
    try:
        target = str(pathlib.Path(tree).resolve())
    except OSError:
        return ""
    try:
        entries = list(proc.iterdir())
    except OSError:
        return ""
    for entry in entries:
        if not entry.name.isdigit():
            continue
        try:
            if (entry / "comm").read_text(encoding="utf-8").strip() != "claude":
                continue
            cwd = str((entry / "cwd").resolve())
        except OSError:
            continue
        if cwd == target or cwd.startswith(target + "/"):
            return entry.name
    return ""


def queued_leases() -> tuple[set | None, str]:
    """(pending or running land queue lease ids, "") or (None, problem)."""
    import wl_landqueue

    try:
        return set(wl_landqueue.queue_view(wl_landqueue._common_dir())[0]), ""
    except Exception as exc:
        return None, "the land queue does not read (%s: %s)" % (type(exc).__name__, str(exc)[:120])


def land_drainer(root) -> bool:
    """True when a land drainer lives (`wl_landqueue.live_entries_at`, one queue fold per stop); an unreadable queue reads as no drainer."""
    import wl_landqueue

    # live_entries_at answers None (and names the failure on stderr) for a queue it cannot read, so no handler is needed here.
    got = wl_landqueue.live_entries_at(root)
    return bool(got and got[1])


def deferred_leases() -> tuple[dict | None, str]:
    """({deferred lease id: {"n", "why"}}, "") of the land queue's deferred listing, or (None, problem)."""
    import wl_landqueue

    try:
        return dict(wl_landqueue.queue_view(wl_landqueue._common_dir())[1]), ""
    except Exception as exc:
        return None, "the land queue's deferred listing does not read (%s: %s)" % (
            type(exc).__name__,
            str(exc)[:120],
        )


def running_leases() -> tuple[dict, str]:
    """({lease id: pid} of the leases a live landing covers, "") or ({}, problem)."""
    import wl_landqueue

    try:
        phase = wl_landqueue._syspath_ci("rediacc_ci.dev.land_phase")
        return phase.running_leases(wl_landqueue._common_dir()), ""
    except Exception as exc:
        return {}, "the running land batch does not read (%s: %s)" % (
            type(exc).__name__,
            str(exc)[:120],
        )


def assess(root, items, session, now, live_ids, cap, cap_problem="", readers=None) -> dict:
    """{"starved": [...], "text": str, "stood": str, "problems": [str]} for one stop. `readers` overrides `lease_world`, `queued_leases`, `deferred_leases`, `running_leases`, `lease_activity` and the clause resolver for tests (keys `lease_world`, `queued`, `deferred`, `running`, `activity`, `drainer`, `resolve`). `stood` names a stand-down (a recent /r-unblock run), and `text` is "" when nothing starves or the check stands down."""
    import wl_writersnow as W

    readers = readers or {}
    problems: list[str] = []
    holds_raw, records, heads, lp = (readers.get("lease_world") or lease_world)(root)
    if lp:
        problems.append(lp)
    queued, qp = (readers.get("queued") or queued_leases)()
    if qp:
        problems.append(qp)
    deferred, dp = (readers.get("deferred") or deferred_leases)()
    if dp:
        problems.append(dp)
    running, rp = (readers.get("running") or running_leases)()
    if rp:
        problems.append(rp)
    drainer = readers["drainer"]() if "drainer" in readers else land_drainer(root)
    world = World(items, live_ids, queued, records, session, deferred, running, drainer)
    resolve = readers.get("resolve") or W.hold_resolver(root, items, session)
    holds = runner_holds(items, session, now, resolve, world)
    if holds_raw:
        activity, ap = (readers.get("activity") or lease_activity)(root, sorted(holds_raw), now)
        if ap:
            problems.append(ap)
        holds += lease_holds(holds_raw, records, heads, session, now, resolve, world, activity)
    starved = starving(holds, cap, cap_problem)
    ran, mp = unblock_ran(root, session, now)
    if mp:
        problems.append(mp)
    if not starved:
        return {"starved": [], "text": "", "stood": "", "problems": problems}
    if ran:
        return {
            "starved": starved,
            "text": "",
            "stood": "an /r-unblock run in the last %d minutes" % UNBLOCK_WINDOW_MIN,
            "problems": problems,
        }
    return {
        "starved": starved,
        "text": render(starved, str(session or "")[:8], problems),
        "stood": "",
        "problems": problems,
    }
