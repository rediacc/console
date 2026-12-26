"""wl_master: which session the Stop hook drives, recorded rather than assumed (operator ruling R61, ASKED:2026-12-07T07:45Z).

THE RULING. The Stop hook (worklist.py and the modules it loads) blocks ONLY the main session; every other session's stop exits with no block. Every other hook (pre-bash, pre-edit, pre-agent, post-tool, SessionStart, SubagentStop) still runs for every session. The hook was designed for one master: its duties (the writers-now round, the live PR plan, the landing queue, STATE.md, the promote) are the development loop's, and the loop has one driver.

THE HARM IT ENDS. Session 5646b51c, scoped by the operator to one task in the main checkout while another session drove the PR plan, was blocked about 20 consecutive stops by `writers-now-due` and `plan-pr-open`, duties that belonged to the session driving the loop (hint proposals 900d90e4 and c0d40797, agent/ledgers/hint-proposals.jsonl).

THE ROLES, decided per stop by `decide`:

  landing   the session's own checkout is the landing tree its repository's landing record binds. It keeps its own role (the landing loop, `wl_checks.landing_next_text`) and runs the full battery; the marker below never touches it.
  master    the development master: the session the marker names, a proven compaction successor of it, or, in the development tree, the default master when no marker names a live one. Runs the full battery.
  peer      everyone else. The Stop hook writes the session's `.lastevent-<me8>.json` (the liveness and roster record every verb reads) and exits with one advisory line and no block.

THE MARKER is one JSON object in the COMMON git dir, `<common>/rediacc-master.json`, beside the landing record, so every tree of the repository reads the same file:

  {"session": <full session id>, "at": <UTC stamp>, "how": <how it was set>, "prev": <the session it replaced, or "">}

`how` is one of: `verb` (`worklist.py --master-set <me>`), `default` (no marker, the first development-tree session to stop), `lineage` (a compaction successor, proven from the store's `lineage` events or from the harness's transcript evidence by wl_lineage.resolve), `stale` (the named session's newest transcript write is MASTER_STALE_HOURS old), `defect` (a marker that could not be read was replaced by a development-tree session).

WHY EACH CLAIM PATH:

  * An explicit verb, because the operator (or a session the operator asked) must be able to say which session drives the loop, from any state, with one command.
  * The default, because the operator's ruling names it: with no marker the session running in the main checkout's development tree is the master. The create is exclusive (a hard link onto the final name), so two development-tree sessions stopping at once cannot both claim it: the loser re-reads and is a peer.
  * Lineage, because a compaction hands one conversation a new id (wl_lineage's history), and a master that compacts must not wake up as its own peer. Only a session whose transcript opens with a compact_boundary pays for the check, which is the one shape that can be a successor.
  * Staleness, because after a restart the old master is gone and no harness evidence links the new session to it. A live master writes its transcript at least every wake-timer period (wl_wake.WAKE_DEFAULT_MIN, 30 minutes) unless one tool call outlasts the window; MASTER_STALE_HOURS is four of those, the liveness ladder's top rung, so a master silent inside one call that long is judged gone and can take the role back with the verb. An unmeasurable age (no transcript found, no projects directory) is NEVER stale: the cost of a wrong takeover is a session blocked by duties it was not given, which is the harm this module exists to end, so only a measured age moves the role. A displaced master that comes back reads the new marker in its peer line and can take the role back with the verb.
  * A defective marker (unreadable, not an object, no session) is named in the line of every session that reads it, and a development-tree session replaces it, the direction that keeps the loop driven.

Nothing here is a heuristic about WHO is the same conversation: lineage keeps wl_lineage's proof rules. The staleness rule decides only who drives the loop, never who may resolve an item.
"""

from __future__ import annotations

import contextlib
import json
import os
import pathlib
import re

import wl_core as C

MARKER_NAME = "rediacc-master.json"
# A full session id (a 36-character uuid) or a `<me>` prefix of at least wl_core.ME_MIN_LEN characters. Not wl_core.PREFIX_RE: that caps a `<me>` at 32 characters, so a marker holding the Stop event's full uuid read as defective on every stop (caught by test-landing-wiring.py's loop-next world).
SESSION_RE = re.compile(r"\A[A-Za-z0-9][A-Za-z0-9._-]{7,63}\Z")
# The `--master-set <me>` argument: any prefix up to a full id, so the id `--master-status` prints is accepted back (wl_core.PREFIX_RE stops at 32 characters, shorter than a 36-character session uuid).
ME_RE = re.compile(r"\A[A-Za-z0-9][A-Za-z0-9._-]{0,63}\Z")
MASTER_STALE_HOURS = 2.0
HOWS = ("verb", "default", "lineage", "stale", "defect")

LANDING = "landing"
MASTER = "master"
PEER = "peer"

# Tree kinds (`tree_kind`).
DEVELOPMENT = "development"
LEASE = "lease"
LANDING_TREE = "landing"
OTHER = "other"
NO_REPO = "no-repo"


class Verdict:
    """One stop's role. `role` is LANDING, MASTER or PEER; `kind` the session's own tree kind; `marker` the record as read (None when absent or defective); `problem` a defect of the marker ("" when none); `wrote` the record this decision wrote ("" when none, else its `how`); `why` one line naming the evidence."""

    def __init__(self, role, kind, tree, marker, problem, why, wrote=""):
        self.role = role
        self.kind = kind
        self.tree = tree
        self.marker = marker
        self.problem = problem
        self.why = why
        self.wrote = wrote

    def __repr__(self):
        return "Verdict(%s, %s, %s)" % (self.role, self.kind, self.why)


def own_tree(start):
    """(kind, tree): the session's OWN checkout and what it is, WITHOUT the lease or landing redirects wl_core.project_root applies (those exist to share one store; this question is about where the session stands).

    development  the primary checkout (its `.git` is a directory, its git dir is the common dir)
    lease        `<main>/.claude/worktrees/<id>` (wl_core.lease_main)
    landing      the landing tree the landing record binds (wl_core.landing_main)
    other        any other linked tree: the proof tree, an operator's own worktree
    no-repo      no `.git` above `start`
    """
    p = pathlib.Path(start).resolve()
    for cand in [p, *p.parents]:
        if not (cand / ".git").exists():
            continue
        if C.lease_main(cand) is not None:
            return LEASE, cand
        if C.landing_main(cand) is not None:
            return LANDING_TREE, cand
        dirs = C._git_dirs(cand)
        if dirs is not None and dirs[0] == dirs[1] and (cand / ".git").is_dir():
            return DEVELOPMENT, cand
        return OTHER, cand
    return NO_REPO, p


def marker_path(tree):
    """`<common git dir>/rediacc-master.json` for the repository `tree` belongs to, or None when the git dirs cannot be read."""
    dirs = C._git_dirs(pathlib.Path(tree))
    return None if dirs is None else dirs[1] / MARKER_NAME


def read_marker(tree):
    """(record, problem): the marker as a dict and "", (None, "") when there is none, (None, <defect>) when one exists and names no session. A defect is always named, never read as absent."""
    where = marker_path(tree)
    if where is None:
        return None, "the git dirs of %s cannot be read, so no master marker can be found" % tree
    try:
        text = where.read_text(encoding="utf-8")
    except FileNotFoundError:
        return None, ""
    except OSError as exc:
        return None, "%s cannot be read: %s: %s" % (where, type(exc).__name__, exc)
    try:
        rec = json.loads(text)
    except ValueError as exc:
        return None, "%s is not JSON (%s)" % (where, exc)
    if not isinstance(rec, dict):
        return None, "%s holds a %s, not an object" % (where, type(rec).__name__)
    sid = rec.get("session")
    if not isinstance(sid, str) or not SESSION_RE.match(sid):
        return None, "%s names no session id (8 to 64 characters of [A-Za-z0-9._-]; session=%r)" % (
            where,
            sid,
        )
    return rec, ""


def write_marker(tree, session, how, prev="", exclusive=False):
    """Write the marker for `session`; True when written. `exclusive` creates it only when no marker exists (a hard link of a complete temp file onto the final name, so a reader never sees half a record and two claimants cannot both win); False then means another session claimed first. Any other failure raises with the path named."""
    if how not in HOWS:
        raise ValueError("unknown master marker how %r (known: %s)" % (how, ", ".join(HOWS)))
    where = marker_path(tree)
    if where is None:
        raise OSError("the git dirs of %s cannot be read, so the master marker has no home" % tree)
    rec = {"session": session, "at": C.stamp_now(), "how": how, "prev": prev or ""}
    tmp = where.with_name("%s.%d.tmp" % (MARKER_NAME, os.getpid()))
    try:
        tmp.write_text(json.dumps(rec) + "\n", encoding="utf-8")
        if exclusive:
            try:
                os.link(tmp, where)
            except FileExistsError:
                return False
            except OSError:
                # A filesystem that refuses hard links: O_EXCL still lets exactly one claimant create the name.
                try:
                    fd = os.open(where, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
                except FileExistsError:
                    return False
                with os.fdopen(fd, "w", encoding="utf-8") as handle:
                    handle.write(json.dumps(rec) + "\n")
        else:
            os.replace(tmp, where)
            return True
    finally:
        with contextlib.suppress(FileNotFoundError):
            tmp.unlink()
    return True


def _stale_hours(session, root):
    """Hours since `session`'s newest transcript write, or None when it cannot be measured (no projects directory, no transcript): None is never stale."""
    import wl_store

    dirs = C.projects_dirs(root)
    if not dirs:
        return None
    return wl_store.owner_age_hours(session[:8], dirs)


def _store_aliases(start, session):
    """The ids the store's `lineage` events prove to be `session`'s conversation (wl_store.Fold.aliases_of over the lineage edges alone, no item fold)."""
    import wl_store

    worklist = C.worklist_for(start)
    edges = [
        {"prev": str(ev["prev"]), "next": str(ev["next"])}
        for ev in wl_store._read_events(worklist, C.project_root(start))
        if ev.get("ev") == "lineage" and ev.get("prev") and ev.get("next")
    ]
    return wl_store.Fold([], "", edges).aliases_of(session)


def successor_of(session, named, start, transcript):
    """(True, evidence) when `session` is a proven compaction successor of `named`, else (False, why). A store read that raises counts as no recorded edge. Only a transcript that opens with a compact_boundary can be one (wl_lineage.boundary_of), so every other session pays nothing beyond one bounded head read."""
    import wl_lineage

    if not transcript or not os.path.isfile(transcript):
        return False, "no transcript to read compaction evidence from"
    if wl_lineage.boundary_of(transcript) is None:
        return False, "this transcript does not open with a compact_boundary"
    try:
        aliases = _store_aliases(start, session)
    except (OSError, ValueError):
        # An unreadable or unparsable store proves no lineage edge, and a peer's stop must never block on it (operator ruling R61): fall through to the harness evidence below, which can still prove the successor.
        aliases = []
    if any(C.same_session(a, named) for a in aliases):
        return True, "a recorded lineage edge (worklist.py --adopt)"
    resolved, ev = wl_lineage.resolve(
        session, transcript, os.path.dirname(transcript), claimed_prev=named[:8]
    )
    if resolved is None:
        return False, str(ev)
    return True, "the harness's %s evidence (%s)" % (ev["via"], ev["basis"])


def decide(session, start, transcript=None, write=True, stale_hours=MASTER_STALE_HOURS):
    """The Verdict for `session` standing at `start` (the Stop event's project start). With `write` the decision records what it claims (the default, a takeover, a lineage hand-on); without it, it only reads, which is what a verb with no Stop event uses."""
    kind, tree = own_tree(start)
    if kind == LANDING_TREE:
        return Verdict(LANDING, kind, tree, None, "", "the session stands in the landing tree")
    if kind == NO_REPO:
        # Undecidable, not a peer: with no repository there is no marker to read or write, so the role cannot be known, and an unknown role runs the full battery as before R61 rather than exiting unchecked (review 61ff0ae5.2).
        return Verdict(
            MASTER,
            kind,
            tree,
            None,
            "",
            "no git repository above %s, so no master can be recorded; the full battery runs"
            % start,
        )
    rec, problem = read_marker(tree)
    if rec is not None and C.same_session(rec["session"], session):
        return Verdict(MASTER, kind, tree, rec, "", "the marker names this session")
    if rec is not None:
        named = rec["session"]
        ok, evidence = successor_of(session, named, start, transcript)
        if ok:
            wrote = ""
            if write:
                write_marker(tree, session, "lineage", prev=named)
                wrote = "lineage"
            return Verdict(
                MASTER,
                kind,
                tree,
                rec,
                "",
                "compaction successor of %s by %s" % (named[:8], evidence),
                wrote,
            )
    if kind != DEVELOPMENT:
        where = {LEASE: "a lease tree", OTHER: "a tree that is neither development nor landing"}[
            kind
        ]
        return Verdict(
            PEER, kind, tree, rec, problem, "the session stands in %s (%s)" % (where, tree)
        )
    if rec is None and not problem:
        if not write:
            return Verdict(
                MASTER,
                kind,
                tree,
                None,
                "",
                "no marker: the development-tree session is the default master",
            )
        if write_marker(tree, session, "default", exclusive=True):
            return Verdict(
                MASTER, kind, tree, None, "", "no marker: claimed as the default master", "default"
            )
        rec, problem = read_marker(tree)
        if rec is not None and C.same_session(rec["session"], session):
            return Verdict(MASTER, kind, tree, rec, "", "the marker names this session")
        if rec is not None:
            return Verdict(
                PEER, kind, tree, rec, "", "another session claimed the default master first"
            )
    if rec is None:
        # A defect: named, and replaced by the development tree so the loop stays driven.
        wrote = ""
        if write:
            write_marker(tree, session, "defect", prev="")
            wrote = "defect"
        return Verdict(
            MASTER, kind, tree, None, problem, "the marker is defective (%s)" % problem, wrote
        )
    named = rec["session"]
    age = _stale_hours(named, C.project_root(start))
    if age is not None and age >= stale_hours:
        wrote = ""
        if write:
            write_marker(tree, session, "stale", prev=named)
            wrote = "stale"
        return Verdict(
            MASTER,
            kind,
            tree,
            rec,
            "",
            "%s has written no transcript for %.1f h (stale at %.1f h)"
            % (named[:8], age, stale_hours),
            wrote,
        )
    said = "unmeasured" if age is None else "%.1f h ago" % age
    return Verdict(
        PEER, kind, tree, rec, "", "%s is the master (last transcript write %s)" % (named[:8], said)
    )


def peer_line(verdict, me8):
    """The one advisory line a peer's stop prints. It names the master, the evidence and the one command that changes the role, and says no check ran, so an unchecked stop never reads as a clean one."""
    rec = verdict.marker
    if rec is not None:
        held = "development master %s (set %s by %s)" % (
            str(rec.get("session", ""))[:8],
            rec.get("at", "?"),
            rec.get("how", "?"),
        )
    else:
        held = "no development master recorded"
    fix = "worklist.py --master-set %s" % me8
    defect = "; marker defect: %s" % verdict.problem if verdict.problem else ""
    return (
        "Stop hook: %s is a peer, no check ran (operator ruling R61: the Stop hook drives only the master): %s; %s%s. To drive the development loop from this session: %s"
        % (
            me8,
            held,
            verdict.why,
            defect,
            fix,
        )
    )


def status_text(tree):
    """`--master-status`: the marker as read, one line, with its defect named."""
    rec, problem = read_marker(tree)
    where = marker_path(tree)
    if problem:
        return "master marker %s: DEFECTIVE: %s" % (where, problem)
    if rec is None:
        return (
            "master marker %s: none; the next development-tree session to stop claims it as the default"
            % where
        )
    return "master: %s (set %s by %s%s) at %s" % (
        rec["session"],
        rec.get("at", "?"),
        rec.get("how", "?"),
        ", replacing %s" % rec["prev"] if rec.get("prev") else "",
        where,
    )
