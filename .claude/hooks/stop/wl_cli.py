"""The worklist CLI verbs (agent/plans/PLAN-tooling-speed.md SP3, D4): everything `worklist.py <verb>` runs except `--help`, `--path` and the Stop hook itself.

WHY A SEPARATE MODULE. worklist.py was the Stop hook and every verb in one 4,000-line file, so reading the hook meant reading the CLI. worklist.py now holds the Stop path, the self-contained twins of the wl_core path helpers and the fail-closed wrapper; this module holds the verbs, and `worklist.py`'s main() delegates to `main()` here.

BOUND, NOT IMPORTED. The siblings are probed by worklist.py (a broken one becomes a shim whose every attribute access raises, so the first USE fails into worklist.py's crash handler), and `--brief`, `--loop` and `--reap` stay self-contained: they answer with every sibling broken. So this module imports only the standard library, and worklist.py calls `bind(globals())` at import, which hands over the same probed modules, the `_BROKEN` map and the stdlib-only twins (BOUND below). Importing `worklist` first is therefore how a direct caller (a test) reaches these functions.
"""

import contextlib
import datetime
import fcntl
import hashlib
import json
import os
import pathlib
import re
import select
import subprocess
import sys
import tempfile
import time
from collections.abc import Callable
from typing import Any, NoReturn

# What worklist.py hands over in bind(): its probed sibling aliases, the broken-module map and the stdlib-only twins of the wl_core path helpers. Declared here so a reader (and the linter) sees every name this module takes from its host.
BOUND = (
    "C",
    "S",
    "CK",
    "J",
    "M",
    "H",
    "RL",
    "DS",
    "LH",
    "PD",
    "PO",
    "RT",
    "_BROKEN",
    "_local_project_start",
    "_local_worklist_path",
    "_local_lease_main",
    "_local_landing_main",
    "_local_landing_record",
    "_read_event",
)
C: Any = None
S: Any = None
CK: Any = None
J: Any = None
M: Any = None
H: Any = None
RL: Any = None
DS: Any = None
LH: Any = None
PD: Any = None
PO: Any = None
RT: Any = None
_BROKEN: Any = None
_local_project_start: Any = None
_local_worklist_path: Any = None
_local_lease_main: Any = None
_local_landing_main: Any = None
_local_landing_record: Any = None
_read_event: Any = None


def bind(host):
    """Take every BOUND name from `host`, the worklist module's globals. A name the host lacks raises KeyError; worklist.py catches it at import and turns wl_cli into a broken-sibling shim, so the first verb blocks loudly."""
    for name in BOUND:
        globals()[name] = host[name]


def _plan_rel(root, given):
    """The repo-relative spelling of a plan path, the form every plan verb and the ledger key on. `root` of a lease is the main checkout (`_local_lease_main`), so a path inside the lease names the same plan as its twin in the main checkout, and a path resolved against `root` alone would come back carrying the lease's own folder ahead of `agent/plans/...`."""
    home = pathlib.Path(root).resolve()
    path = pathlib.Path(given).resolve()
    for tree in path.parents:
        if (tree / ".git").exists():
            if home in (_local_lease_main(tree), _local_landing_main(tree)):
                return str(path.relative_to(tree))
            break
    try:
        return str(path.relative_to(home))
    except ValueError:
        return given.lstrip("./")


def _die2(msg) -> NoReturn:
    """The `sys.exit(2)` misuse exit the top-level verbs use, as a callable, so _identity_or_die reports the same way whichever verb called it."""
    sys.stderr.write(msg.rstrip("\n") + "\n")
    sys.exit(2)


def _identity_or_die(me, die):
    """Refuse a `<me>` that this process cannot be. See wl_core.check_me for the incident that bought this.

    Applied at EVERY `<me>` parse site, and the completeness is the point: the defect's shape is "a rule applied to some call sites and not others", so a partial rollout reproduces the bug in whichever verbs were missed. The suite's anti-vacuity case derives the verb list from this source and fails when a verb it finds has no coverage, so verb 14 cannot silently reopen it.

    A BROKEN wl_core DEGRADES TO PASS rather than crashing. --brief and --loop are deliberately self-contained (a broken sibling must not take the roster or the loop channel down), and an unresolvable identity is already the documented "cannot verify, so say nothing" case. The Stop path still fails closed on the same broken module a few lines below.
    """
    if "wl_core" in _BROKEN:
        return
    ok, msg = C.check_me(me)
    if not ok:
        die(msg)


def _live_plans_here(fold, session_id):
    """`wl_planconc.live_plans` rooted at the project start (CLAUDE_PROJECT_DIR, then this hook file's repo, then cwd), never the bare process cwd: a hook started from a lease or a subdirectory would otherwise read that directory's writers."""
    import wl_planconc as X

    return X.live_plans(str(C.project_start()), session_id, fold)


def _plan_hold(fold, item_id, session_id):
    """([holder plan, ...], reason) when the plan-concurrency spawn guard would refuse a writer for this item right now (agent/plans/PLAN-plan-priority-concurrency.md section 5b); ([], "") when it would not, or when the live plans cannot be read (the queue lease is then refused, with the read failure on stderr)."""
    rec = fold.by_id.get(item_id)
    if rec is None:
        return [], ""
    try:
        import wl_planorder as PO

        root = C.project_root(C.project_start())
        live = _live_plans_here(fold, session_id)
        got = PO.hold(rec, live, PO.xinfo_for(root))
    except Exception as exc:
        print("plan-concurrency: not judged (%s: %s)" % (type(exc).__name__, exc), file=sys.stderr)
        return [], ""
    if got is None:
        return [], ""
    return PO.held_by(got) or ["a live plan"], PO.reason(got)


def _refresh_inflight(sid):
    """Re-render agent/plans/QUEUE.md's in-flight block after a verb changed a mode (`--queue-set`). The writers are the PreToolUse guard's estimate, since a verb has no Stop event. Runtime state only: a failure is one stderr line, never the verb's exit code."""
    try:
        import wl_planqueue as PQ
        import wl_roster

        start = C.project_start()
        root = C.project_root(start)
        rows = wl_roster.live_writers_estimate(str(root), sid)
        PQ.refresh_inflight(
            root,
            C.worklist_for(start),
            sid,
            writers=None if rows is None else [r["id"] for r in rows],
        )
    except Exception as exc:
        sys.stderr.write(
            "in-flight block of agent/plans/QUEUE.md not refreshed: %s: %s\n"
            % (type(exc).__name__, exc)
        )


def _handover_cli(argv):
    """`worklist.py --handover <me> stuck|churn|lesson <check> <evidence...>`: the landing session hands a failure to the development tree (agent/plans/PLAN-simple-two-tree-loop.md D5). Prints the handover id."""
    import wl_handover as H

    if len(argv) < 4 or not C.PREFIX_RE.match(argv[0]) or argv[1] not in H.KINDS:
        _die2(M.CLI_HANDOVER_USAGE)
    me = argv[0]
    _identity_or_die(me, _die2)
    wl = C.worklist_for(C.project_start())
    try:
        payload = H.open_event(me, argv[1], argv[2], " ".join(argv[3:]))
    except ValueError as exc:
        _die2("%s\n%s" % (exc, M.CLI_HANDOVER_USAGE))
    H.write(wl, payload)
    print(M.CLI_HANDOVER_DONE % (payload["id"], payload["kind"], payload["check"]))


def _handover_answer_cli(argv):
    """`worklist.py --handover-answer <me> <id> lease:<lease-id>|keep|change|undo|done`: the answer to a handover; `lease:<id>` moves the block to the landing tree, the rest close it."""
    import wl_handover as H

    if len(argv) != 3 or not C.PREFIX_RE.match(argv[0]) or not H.ID_RE.match(argv[1]):
        _die2(M.CLI_HANDOVER_ANSWER_USAGE)
    me, hid, answer = argv
    _identity_or_die(me, _die2)
    wl = C.worklist_for(C.project_start())
    if hid not in H.fold(wl):
        _die2("no handover #%s in the store\n%s" % (hid, M.CLI_HANDOVER_ANSWER_USAGE))
    try:
        payload = H.answer_event(me, hid, answer)
    except ValueError as exc:
        _die2("%s\n%s" % (exc, M.CLI_HANDOVER_ANSWER_USAGE))
    H.write(wl, payload)
    print(M.CLI_HANDOVER_ANSWERED % (hid, answer))


# The `--state` document's own budget. Larger than STDIN_WAIT_SECONDS because a caller genuinely typing or generating a 4 KB document is not a hook pipe, and smaller than any human's patience: the point is a bound, not a race.
STATE_STDIN_WAIT_SECONDS = 30.0


def _read_document(seconds: float = STATE_STDIN_WAIT_SECONDS):
    """Read a document from stdin to EOF, bounded on the FIRST byte. -> (text, ok).

    WHY THIS IS NOT `sys.stdin.read()`, which is what `--state` used to call. `isatty()` catches an interactive terminal and nothing else, and the case it misses is the one that actually happens: stdin inherited from a parent that holds the write end open and never writes. A backgrounded tool invocation hands over exactly that, and a bare read then blocks forever. Measured 2026-09-08 -- a `--state` call sat for 81 minutes, silent, its OS process alive, until it was killed by hand. `_read_event` above already carries this lesson in its own docstring: a process that hangs is worse than one that fails, because it stalls the session instead of failing it. The verb that writes the compaction-recovery document had the property the hook beside it was fixed for.

    THE DEADLINE IS ON THE FIRST BYTE, not on the whole document. A writer that has started is a writer that will finish, and bounding the total would refuse a legitimate slow producer halfway through and write nothing. Nothing arriving at all is the failure being bounded here.
    """
    try:
        fd = sys.stdin.fileno()
    except (OSError, ValueError, AttributeError):
        # No real fd (a StringIO harness, pytest capture): there is no pipe to block on, so the plain read cannot hang.
        try:
            return sys.stdin.read(), True
        except Exception:
            return "", False

    deadline = time.monotonic() + seconds
    while True:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return "", False
        try:
            ready, _, _ = select.select([fd], [], [], min(remaining, 0.25))
        except (OSError, ValueError):
            break
        if ready:
            break
    try:
        return sys.stdin.read(), True
    except Exception:
        return "", False


PLAN_SLUG_RE = re.compile(r"[^a-z0-9-]+")


def _store_status_cli(argv, worklist, die):
    """--status <me> [--since-last-stop]: the store-rendered status table and the change rows since the last stop (agent/plans/PLAN-stop-hook-store-status.md S2, D4).

    READ-ONLY: the fold loads with sync=False and the snapshot is only read, so repeated calls inside one turn share the last stop's baseline and the state file stays byte-identical. There is no Stop event inside a turn, so liveness comes from wl_roster.live_estimate: an agent it estimates running reads live, a known agent it does not reads gone, and any other worker (a shell, a teammate) reads `unverified (no stop event)`, never live."""
    import wl_roster
    import wl_storestatus as SS

    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    session_id = C.resolve_session_id() or me
    fold = S.load(worklist, sync=False)
    prev = S.load_state(worklist, session_id).get("store_snap")
    prev = prev if isinstance(prev, dict) else None
    live, metas = set(), {}
    with contextlib.suppress(Exception):
        est, metas = wl_roster.live_estimate(str(C.project_start()), session_id)
        live = {str(r.get("id") or "") for r in est or ()}
    unverified = {
        str(r.get("worker") or "")
        for r in fold.items
        if r.get("state") == ">"
        and r.get("worker")
        and r["worker"] not in live
        and r["worker"] not in (metas or {})
    }
    graph = None
    with contextlib.suppress(Exception):
        graph = PO.context(C.project_root(C.project_start()))[0].graph
    rows = SS.freshness(
        fold,
        session_id,
        prev,
        live,
        {},
        live,
        set((prev or {}).get("queued") or ()),
        {},
        time.time(),
        graph=graph,
        unverified=unverified,
    )
    print(
        SS.render_verb(
            rows,
            SS.changes(prev, fold, session_id),
            prev is None,
            me,
            since_last_stop=argv[2:] == ["--since-last-stop"],
        )
    )


def _triage_cli(argv, worklist, me, die):
    """--triage <me> [--id <id>] <finding...>: how does this finding get fixed?

    WHY (operator, 2026-07-31): the fix-in-session rule says a finding is fixed by the session that finds it, and the only excuse that ever beat that rule was "it is too big for right now". So the machinery answers the size question itself and hands back the exact next command: fix it inline, or write a plan file and implement it this session, or the one door that genuinely makes it someone else's.

    DELIBERATELY ASYMMETRIC with the stop judge, which fails CLOSED because it gates an exit. This is a decision aid on a CLI path, so a judge error DEGRADES to the self-assessment printout with the error named, exit 0,
    and WORKLIST_JUDGE=off degrades the same way silently. Degraded mode
    records NO triage event: the machinery must not claim a verdict it did not produce. The `add` event still lands either way, so the finding is tracked regardless of whether the judge could answer.
    """
    args = argv[2:]
    item_id = ""
    if args[:1] == ["--id"]:
        if len(args) < 2:
            die(M.CLI_ITEM_USAGE)
        item_id = args[1].lstrip("#")
        args = args[2:]
    text = " ".join(args).replace("\n", " ").strip()
    if not text:
        die("an empty finding triages nothing: state what you found, in a line")
    root = C.project_root(C.project_start())
    if item_id:
        fold = S.load(worklist, sync=True)
        rec = fold.by_id.get(item_id)
        if rec is None:
            die("no item #%s (worklist.py --list shows ids)" % item_id)
        # owned_by_me, NOT same_session: the latter is a PEER comparison and has no notion of lineage, so a compaction that renamed this session would make it refuse its own items -- which is the bug this branch exists to stop. The resolved id is passed rather than `me` because owned_by_me tests `session_id.startswith(owner)` (a tag is a short prefix of a full id), and `me` has already been identity-checked against the environment.
        if rec["owner"] is not None and not C.owned_by_me(
            rec["owner"], C.resolve_session_id() or me
        ):
            die(
                "#%s is owned by %s; never tick or edit another session's tracking"
                % (item_id, rec["owner"])
            )
    else:
        # Every triaged finding is TRACKED, before any verdict exists. A finding that reaches this verb and leaves no item behind is exactly the loss the worklist exists to prevent.
        item_id = S.add_item(worklist, me, text)
    print("triaging #%s: %s" % (item_id, text[:120]))
    context = CK.triage_context(root, worklist, me)
    degraded = ""
    verdict = None
    if not J.disabled(__import__("wl_planqueue").settings_for(root)[0]):
        verdict, err = J.run_triage(text, context)
        if err:
            degraded = "\n  THE TRIAGE JUDGE COULD NOT ANSWER: %s" % err
    if verdict is None:
        print(
            M.CLI_TRIAGE_SELF
            % {
                "id": item_id,
                "me": me,
                "why": degraded,
                "context": context,
            }
        )
        return
    kind = verdict.get("verdict", "")
    reason = str(verdict.get("reason", "")).strip() or "(the judge gave no reason)"
    if kind == "plan-subagent":
        slug = PLAN_SLUG_RE.sub("-", str(verdict.get("plan_slug", "")).lower()).strip("-")
        slug = slug[:60] or item_id
        plan = "agent/plans/PLAN-%s.md" % slug
        S.triage_item(worklist, me, item_id, kind, reason, plan)
        print(
            M.CLI_TRIAGE_PLAN
            % {
                "id": item_id,
                "me": me,
                "reason": reason,
                "plan": plan,
                "finding": text,
            }
        )
        return
    S.triage_item(worklist, me, item_id, kind, reason)
    if kind == "inline":
        print(M.CLI_TRIAGE_INLINE % {"id": item_id, "me": me, "reason": reason})
    else:
        print(M.CLI_TRIAGE_OPERATOR % {"id": item_id, "me": me, "reason": reason})


def _planrec_cli(argv):
    """--plan-compact / --plan-revive: the W12 record verbs.

    WHY THESE ARE VERBS AND NOT AN EDIT. A record's `Full-Text-Blob` is `git hash-object` of the plan's bytes, and the record then OVERWRITES those bytes. Get the order wrong by hand -- edit first, hash after -- and the pointer names content that exists nowhere, which loses the plan. So the ordering lives in one function, the path is refused when it is dirty, and the write is a tempfile plus `os.replace` (wl_planrec.write_atomic).

    A DRY RUN IS THE DEFAULT. `--write` is opt-in because compaction is the one operation here that replaces a document with a smaller one, and a session should read the record before it stands in for the plan.

    THE BLOB EXISTS BECAUSE THE PATH WAS COMMITTED, not because anything here stored it. `git hash-object` without `-w` computes an id and writes NOTHING, and `wl_planrec.derive` does not pass `-w`. What makes the pointer real is the dirty-path refusal: a committed file's blob is already in the object database and stays reachable through history. The two are one mechanism, so do not relax the refusal without giving the pointer another guarantee.

    NEVER COMMITS. Same rule as every other verb in this file, and it matters more here: the record and `.ci/config/plan-boxes.json` must land in the SAME commit or check:ci-plan-boxes reads the ledger's staleness as a vanished box. The success message says so rather than doing it.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    mode = argv[0]
    if len(argv) < 2:
        die(M.CLI_PLANREC_USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)

    import wl_planrec as R

    root = C.project_root(C.project_start())
    if len(argv) == 2:
        # NO PATH IS A LISTING, not a usage error. The 33-plan wave this exists
        # for is a READ before it is a write -- "which plans can be compacted, and what
        # would each one refuse" -- and answering that from the tool is cheaper and more honest than a session grepping statuses by hand. It is also the only mode of these verbs whose effect is a printed line rather than a file, which is what lets the identity suite drive them without planting a git repository per verb.
        recs = CK.plan_records(root)
        if mode == "--plan-revive":
            rows = R.records(root, recs)
            print(R.RECORDS_HEADER % (len(rows), len(recs)))
            for rel, status, blob, ok in rows:
                print(
                    "  %-52s %-9s %s %s"
                    % (rel, status, blob[:12], "" if ok else "<- BLOB DOES NOT RESOLVE")
                )
            return
        rows = R.candidates(root, recs)
        print(R.CANDIDATES_HEADER % (len(rows), len(recs) - len(rows)))
        for rel, status, n_open, n_done, verdict in rows:
            print("  %-52s %-12s %2d open %2d done  %s" % (rel, status, n_open, n_done, verdict))
        return

    rel = argv[2]
    flags = argv[3:]
    write = "--write" in flags
    park = "--park" in flags
    why = "author"
    if "--why" in flags:
        i = flags.index("--why")
        if i + 1 >= len(flags):
            die(M.CLI_PLANREC_USAGE)
        why = flags[i + 1]
    for f in flags:
        if f.startswith("-") and f not in ("--write", "--park", "--why"):
            die(_unknown_flag(f, M.CLI_PLANREC_USAGE))

    # Accept an absolute or a ./-prefixed path and normalise to the repo-relative form every consumer uses. The ledger is keyed on that spelling, so a path that differs only in prefix would silently find no `done_sigs` and every box would record `abandoned` -- a wrong record produced by a right command.
    rel = _plan_rel(root, rel)

    if mode == "--plan-revive":
        try:
            body, note = R.revive(root, rel)
        except R.RecordError as exc:
            die(M.CLI_PLANREC_REFUSED % exc)
            return
        if not write:
            sys.stdout.write(M.CLI_PLANREC_DRY % body)
            return
        R.write_atomic(pathlib.Path(root) / rel, body)
        R.refresh_index(root, CK.plan_records, CK.plan_box_census)
        print(
            M.CLI_PLANREC_REVIVED
            % {"rel": rel, "blob": note.split()[-1], "bytes": len(body.encode("utf-8"))}
        )
        return

    was = 0
    with contextlib.suppress(OSError):
        was = (pathlib.Path(root) / rel).stat().st_size
    try:
        text, notes = R.compact(root, rel, me, why=why, park=park)
    except R.BoundError as exc:
        die(M.CLI_PLANREC_BOUND % (exc, me, rel))
        return
    except R.RecordError as exc:
        die(M.CLI_PLANREC_REFUSED % exc)
        return
    for n in notes:
        print("NOTE: %s" % n, file=sys.stderr)
    if not write:
        sys.stdout.write(M.CLI_PLANREC_DRY % text)
        return
    R.write_atomic(pathlib.Path(root) / rel, text)
    R.refresh_index(root, CK.plan_records, CK.plan_box_census)
    rec = R.parse(text)
    print(
        M.CLI_PLANREC_WROTE
        % {
            "rel": rel,
            "status": rec["status"],
            "bytes": len(text.encode("utf-8")),
            "was": was,
            "blob": rec["blob"],
            "me": me,
        }
    )


def _planwhy_cli(argv):
    """--plan-why [<me>] <path>: what the compacted history says about one file.

    NO IDENTITY IS REQUIRED and that is deliberate: this verb writes nothing, and the sibling verbs take `<me>` only because a WRITE has to be attributable. A leading argument that looks like a session prefix is accepted and skipped anyway, because a session that has just typed `--plan-compact <me> ...` will
    type it here too, and refusing that would be a usage error over a habit.

    THE EMPTY ANSWER IS AFFIRMATIVE. "No record names this file" is a RESULT: the index was read, N records were searched, none of them cited this path. That is different from "there is no index", and both are different from printing nothing -- which is what a session reads as "the tool is broken" and then stops using. wl_planrec.why_lines returns which of the three it is, and each gets its own sentence.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    rest = argv[1:]
    if rest and C.PREFIX_RE.match(rest[0]) and len(rest) > 1:
        rest = rest[1:]
    if not rest:
        die(M.CLI_PLANWHY_USAGE)

    import wl_planrec as R

    root = C.project_root(C.project_start())
    target = rest[0]
    index = R.why_index(root)
    lines, state = R.why_lines(root, target, index=index)
    if state == R.WHY_EDGES:
        print(M.CLI_PLANWHY_HIT % {"path": target, "body": "\n".join("  " + x for x in lines)})
        return
    if state == R.WHY_NO_INDEX:
        print(M.CLI_PLANWHY_NO_INDEX % {"path": target, "index": R.INDEX_REL})
        return
    print(
        M.CLI_PLANWHY_NO_EDGE
        % {"path": target, "n": len({r for v in index.values() for r in v}), "index": R.INDEX_REL}
    )


def _hint_propose_cli(argv):
    """--hint-propose <me> <text...> [SOURCE: <pointer>].

    WRITES ONE ROW to agent/ledgers/hint-proposals.jsonl AND NOTHING ELSE. It never opens, never edits and never checks docs/agent-reference/HINTS.md: promotion is a reviewed hand edit to that file, by design, so a session cannot promote its own proposal by accident, by a bad parse, or by a future edit that flips a status field. See wl_hints.propose's own docstring for the full reasoning.

    An optional trailing `SOURCE: <pointer>` names where the lesson came from, for the human who later reviews the backlog; the CLI splits on the LAST occurrence of the literal token so a hint sentence that happens to contain the word "source" elsewhere is not mistaken for the marker.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    rest = argv[1:]
    if len(rest) < 2:
        die("usage: worklist.py --hint-propose <me> <text...> [SOURCE: <pointer>]")
    me = rest[0]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    body = " ".join(rest[1:]).replace("\n", " ").strip()
    text, source = body, ""
    marker = " SOURCE: "
    if marker in body:
        idx = body.rfind(marker)
        text, source = body[:idx].strip(), body[idx + len(marker) :].strip()
    if not text:
        die("an empty proposal names no lesson")
    root = C.project_root(C.project_start())
    row = H.propose(root, me, text, source)
    print("proposed: %s  (id %s)" % (text[:80], row["id"]))


def _hint_resolve_cli(argv):
    """--hint-resolve <me> <proposal-id> <kind>:<token>: record that a guard, gate, test, trapguard rule, trap or commit now carries a hint proposal (agent/plans/PLAN-experience-feedback.md P2).

    Refuses an id no proposal carries and a pointer that does not resolve in this tree (wl_lessons.pointer_problem), so a resolution row starts out live. It still counts only while its pointer resolves: wl_hints.pending_proposals re-checks every stop, and a deleted guard puts its proposal back in the pending count. Writes agent/ledgers/hint-resolutions.jsonl and nothing else.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    rest = argv[1:]
    if len(rest) != 3:
        die(M.CLI_HINT_RESOLVE_USAGE)
    me, pid, pointer = rest
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    root = C.project_root(C.project_start())
    known = {r["id"]: r for r in H.proposals(root)}
    if pid not in known:
        die(M.CLI_HINT_RESOLVE_UNKNOWN % {"id": pid, "n": len(known)})
    import wl_lessons as L

    why = L.pointer_problem(root, pointer)
    if why:
        die(M.CLI_HINT_RESOLVE_DEAD % {"pointer": pointer, "why": why})
    H.resolve_proposal(root, me, pid, pointer)
    print("resolved: %s -> %s  (%s)" % (pid, pointer, known[pid]["text"][:60]))


def _lessons_sweep_cli(argv):
    """--lessons-sweep <me> [--memory-dir <dir>] [--json]: classify every lesson entry (TRAPS, HINTS, hint proposals, memory notes) as retire-now, encode-as-guard, encode-as-CI-gate, fix-the-tool or keep-as-prose (agent/plans/PLAN-experience-feedback.md P7).

    READ-ONLY, memory notes included: retiring a note (moving its why into the enforcer's refusal text, then deleting it and its MEMORY.md line) is the lead's step. retire-now is the one mechanical verdict; every `basis: curator` row is provisional until the lesson-curator judges it. The memory directory defaults to the harness's one for this project root.
    """
    import json as _json

    import wl_lessons as L

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    rest = argv[1:]
    if not rest:
        die(M.CLI_LESSONS_SWEEP_USAGE)
    me, opts = rest[0], rest[1:]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    as_json, memdir = False, None
    while opts:
        flag = opts.pop(0)
        if flag == "--json":
            as_json = True
        elif flag == "--memory-dir" and opts:
            memdir = opts.pop(0)
        else:
            die(M.CLI_LESSONS_SWEEP_USAGE)
    root = C.project_root(C.project_start())
    memdir = memdir or str(L.default_memory_dir(root))
    rows = L.sweep(root, memdir)
    if as_json:
        print(_json.dumps(rows, indent=1))
    else:
        print(L.render_sweep(rows, memdir))


def _retro_brief_cli(argv):
    """--retro-brief <me> <band>: print the stop-hook retro brief for the read-only Plan agent (agent/plans/PLAN-stop-hook-retro-20260924.md R20260924.13).

    Creates the tracking item on first use, so the brief can carry its `#<id>` and the P2.2 auto-lease links the item to the agent it is dispatched to. A band with no `ordered` row yet (a retro run by hand) is ordered here first, which spends that band's one retro exactly as the automatic order would.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    rest = argv[1:]
    if len(rest) != 2:
        die(M.CLI_RETRO_BRIEF_USAGE)
    me, band = rest
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    cb = RT.ctx()
    if band not in cb.RETRO_BANDS:
        die(M.CLI_RETRO_BRIEF_USAGE)
    me8 = cb.session_slug(me)
    root = C.project_root(C.project_start())
    worklist = C.worklist_for(C.project_start())
    if cb.retro_ordered(cb.retro_rows(root), me8, band) is None:
        cb.retro_order_row(root, me8, band, _lead_transcript(me))
    item = RT.ensure_tracked(worklist, root, me8, band, S)
    print(RT.brief(worklist, root, me8, band, item))


def _prune_scratch_cli(argv):
    """--prune-scratch <me> [--write] [--older-than <min>]: list, or delete, the finished directories under this session's scratchpad (worklist #edd646a8). The rules are wl_scratch's; this arm checks `<me>` like every verb and hands it the store's folded items, from which it reads every live lease. Loaded here rather than in the sibling probe above: no other path needs it."""

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    scratch = __import__("wl_scratch")
    if len(argv) < 2:
        die(scratch.USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    start = C.project_start()
    fold = S.load(C.worklist_for(start), sync=False)
    rc, text = scratch.verb(C.project_root(start), me, C.resolve_session_id(), argv[2:], fold.items)
    print(text, file=sys.stdout if rc == 0 else sys.stderr)
    sys.exit(rc)


def _review_cli(argv):
    """--review-mark / --review-commit / --review-run / --prune-reviews <me> ...: the per-commit review verbs (agent/plans/PLAN-per-commit-review.md sections 5 and 6).

    The logic is wl_review's; this arm parses and checks `<me>` like every other verb and supplies the two things a `waived #<item> ASKED:<minute>Z` resolution is checked against (agent/plans/PLAN-deferred-findings-block-merge.md D3): the worklist fold with each item's latest triage verdict, and `asked_ok`, the `ASKED:` check against this session's own transcript (wl_checks._asked_in_transcript), so wl_review never imports wl_checks. A bare verb prints the usage and exits 2 rather than falling through to the Stop path.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    import wl_review as RV

    if len(argv) < 2:
        die(RV.VERB_USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    start = C.project_start()

    def items():
        fold = S.load(C.worklist_for(start), sync=False)
        return {
            r["id"]: (
                r.get("state", " "),
                r.get("text", ""),
                str((r.get("triage") or {}).get("v") or ""),
            )
            for r in fold.items
        }

    def asked_ok(text):
        return CK._asked_in_transcript(text, _lead_transcript(me))

    # The records' tree is the one the command was typed in (worklist #edb41f10): the landing tree's PR branch keeps its records there, while the store above still resolves to the main checkout.
    rc, text = RV.verb(
        argv[0], me, argv[2:], RV.review_root(C.project_root(start)), items, asked_ok=asked_ok
    )
    print(text, file=sys.stderr if rc else sys.stdout)
    sys.exit(rc)


def _plantick_present(planrec, root, rel, sig):
    """True when the box holds a non-retro `present` investigation row: the work was already in the tree."""
    row = planrec.investigation_for(root, rel, sig)
    return (
        row is not None
        and not row.get("retro")
        and str(row.get("verdict") or "").strip().lower() == "present"
    )


def _plantick_dep_gate(planrec, root, rel, selector, evidence, live=False):
    """REFUSE (exit 2) a box tick whose box waits on an unticked box of its own plan (its `Depends on:` refs or its "after/waits on/once <ids>" prose, read whatever the plan header says), or whose plan's header dependencies are unfinished, unless the box holds a `present` investigation row (the work was already in the tree, so recording it starts nothing; never for an `LP-` box or with `live`, whose proof is a run and whose prerequisites are worked, not waived: operator ruling ASKED:2026-12-22T04:37Z, after two LP-hostinger boxes were ticked past open ones on the `present` rows `--tick-proven` had written itself) or the evidence carries `DEPS-WAIVED: <reason>` (agent/plans/PLAN-plan-dependencies.md section 2c)."""
    graph = _dep_graph(root)
    if graph is None or rel not in graph.plans:
        return
    plan_level = bool(graph.roots(rel))
    reason, bad = PD.waiver(evidence)
    if reason:
        return
    sig = None
    with contextlib.suppress(OSError):
        text = (pathlib.Path(root) / rel).read_text(encoding="utf-8", errors="replace")
        try:
            box = planrec.select_box(planrec.open_boxes(text), selector)
            sig, live = box[3], live or box[2].startswith("LP-")
        except planrec.RecordError:
            # No open box matches (already ticked, or a bad selector): the tick path names that exactly, where a dependency refusal would send the reader after the wrong cause.
            return
    # The box's own `Depends on:` refs and its "after X" prose hold it whatever the header says: `graph.roots` names only UNFINISHED header edges, so a finished or `no-dep` header reaches here with plan_level False, and an unfinished one can still free a `[writer]` box through the KEEP rule below (review 42a90012.1).
    held = graph.box_wait_blockers(rel, sig) if sig is not None else []
    present = sig is not None and not live and _plantick_present(planrec, root, rel, sig)
    if held and not present:
        print(
            M.CLI_BOXDEPS_REFUSED
            % {
                "rel": rel,
                "refs": "\n".join("  waits on %s: %s" % (r, w or "open") for r, w in held),
            }
            + ("\n" + M.CLI_DEPS_WAIVER_BAD % bad if bad else ""),
            file=sys.stderr,
        )
        sys.exit(2)
    if not plan_level:
        return
    if sig is not None and graph.writer_box_free(rel, sig):
        # A ready `[writer]` box: its prerequisites hold only non-writer work (ruling KEEP), the verdict IDLE CAPACITY and --lease read.
        return
    if present:
        return
    deps = PD.ItemDeps(
        rel.rsplit("/", 1)[-1],
        rel,
        tuple(graph.roots(rel)),
        {},
        {r: tuple(graph.chain(rel, r)) for r in graph.roots(rel)},
        False,
    )
    _dep_refuse(root, deps, "a box of %s" % rel, "--plan-tick", bad)


def _unknown_flag(flag, usage):
    """The refusal for a `--flag` the verb does not take: the flag NAMED first, then only the synopsis (the usage up to its first blank line). The full usage ends with prose such as "Without --write nothing is written.", which read as the verb's verdict when the real fault was the flag (item #29f114ad)."""
    synopsis = usage.split("\n\n", 1)[0]
    hint = "; the evidence goes before --investigate" if flag == "--note" else ""
    return "unknown flag %s%s\n\n%s" % (flag, hint, synopsis)


def _plantick_cli(argv):
    """--plan-tick <me> <path> <box> <evidence...> [--write].

    ONE RUN, TWO FILES, and the pairing is the whole point. `.ci/config/plan-boxes.json` is a committed second reading of the same boxes and check:ci-plan-boxes's A0 compares them for equality, so a box ticked with the Edit tool and a ledger left alone is a red tree with a remedy nobody remembers. Both writes happen here or neither does.

    NEVER COMMITS, same as every verb in this file, and here it matters twice over: the two files must land in the SAME commit or the gate reads the ledger's staleness as a box that vanished. The success message says so.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    if len(argv) < 2:
        die(M.CLI_PLAN_ORDER + M.CLI_PLANTICK_USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)

    import wl_planrec as R

    root = C.project_root(C.project_start())
    if len(argv) == 2:
        # NO PATH IS A LISTING, the same shape --plan-compact and --plan-revive take and for the same two reasons. A caller needs a box SIGNATURE to tick unambiguously and this is where signatures come from, so the read is a genuine prerequisite of the write rather than a convenience. And it is the only mode of this verb whose effect is a printed line rather than two written files, which is what lets the identity suite drive it without planting a git repository and a committed box ledger per verb.
        n = 0
        print(R.TICKABLE_HEADER)
        for rel, boxes in R.tickable(root, CK.plan_records(root)):
            print("  %s" % rel)
            for _i, _line, body, sig in boxes:
                n += 1
                print("    %s  %s" % (sig, body[:88]))
        print("  %d open box(es) can be ticked in place." % n)
        return
    if len(argv) < 5:
        die(M.CLI_PLAN_ORDER + M.CLI_PLANTICK_USAGE)
    rel, selector = argv[2], argv[3]
    rest = [a for a in argv[4:] if a != "--write"]
    write = "--write" in argv[4:]
    # `--investigate present <kind>:<tok>...` (agent/plans/PLAN-plan-verbs.md T15): everything after the flag is the verdict and its pointers, and the tick evidence before it doubles as the investigation note. Only `present` licenses an immediate tick, so it is the only verdict this form takes.
    inv_tokens = None
    if "--investigate" in rest:
        k = rest.index("--investigate")
        tail, rest = rest[k + 1 :], rest[:k]
        if not tail:
            die("--investigate takes `present` and its pointers\n\n%s" % M.CLI_PLANTICK_USAGE)
        if tail[0].strip().lower() != "present":
            die(M.CLI_PLANTICK_INV_VERDICT % {"verdict": tail[0], "me": me, "rel": rel})
        inv_tokens = tail[1:]
        rest += [f for f in inv_tokens if f.startswith("--")]
    for f in rest:
        if f.startswith("--"):
            die(_unknown_flag(f, M.CLI_PLANTICK_USAGE))
    evidence = " ".join(rest)
    rel = _plan_rel(root, rel)

    if inv_tokens is None:
        # A `present` row exempts a tick from the dependency gate (_plantick_dep_gate), so the one-call form skips it for the same reason.
        _plantick_dep_gate(R, root, rel, selector, evidence)
    inv_row, resolved = None, []
    try:
        if inv_tokens is not None:
            inv_row, resolved = R.plan_investigate(
                root, rel, selector, "present", inv_tokens, evidence, me
            )
        text, doc, note = R.plan_tick(root, rel, selector, evidence, me, inv_row=inv_row)
        # The tick is accepted, so the plan exists and still holds its pre-tick text on disk.
        lessons = H.tick_resolution(
            root,
            rel,
            (pathlib.Path(root) / rel).read_text(encoding="utf-8", errors="replace"),
            selector,
            evidence,
        )
    except R.RecordError as exc:
        die(M.CLI_PLANREC_REFUSED % exc)
        return
    if not write:
        if inv_row is not None:
            sys.stdout.write(M.CLI_PLANTICK_INV_DRY % R.render_resolution(resolved))
        sys.stdout.write(M.CLI_PLANTICK_DRY % {"rel": rel, "note": note})
        return
    # THE INVESTIGATION ROW FIRST, when this call built it: both halves passed above, and a crash after it leaves a box with a `present` row and no tick, which a plain --plan-tick finishes.
    if inv_row is not None:
        R.append_investigation(root, inv_row)
    # THE PLAN FIRST, THEN THE LEDGER. The ledger is a reading OF the plan, so this order leaves the recoverable state at every instant: a crash between them leaves a ticked plan and a stale ledger, which check:ci-plan-boxes reports with the exact regenerate command. The other order leaves a ledger attesting a tick no file carries, which reads as a box that vanished.
    R.write_atomic(pathlib.Path(root) / rel, text)
    R.write_atomic(pathlib.Path(root) / R.LEDGER_REL, json.dumps(doc, indent=2) + "\n")
    R.refresh_index(root, CK.plan_records, CK.plan_box_census)
    print(
        M.CLI_PLANTICK_WROTE
        % {
            "rel": rel,
            "ledger": R.LEDGER_REL,
            "index": R.INDEX_REL,
            "investigation": "/".join(R.INVESTIGATION_REL),
            "note": note,
        }
    )
    _lessons_resolve(root, me, lessons)


def _plannew_cli(argv):
    """--plan-new <me> [<agent/plans/PLAN-x.md> [--write]] (agent/plans/PLAN-plan-verbs.md T14).

    Registers a new plan in one call: stages the file (`git add`, never a commit), writes its `.ci/config/plan-boxes.json` row through `ledger_row`, and refreshes agent/INDEX.md with the QUEUE generated section. The ledger row is computed from the file on disk; staging then comes before the ledger write and the index refresh, because the index and the QUEUE section read tracked plans only (#0b93d454). Every refusal is decided before the first write. With only `<me>` it lists the plans that have no ledger row.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    if len(argv) < 2:
        die(M.CLI_PLANNEW_USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)

    import wl_planrec as R

    root = C.project_root(C.project_start())
    rest = [a for a in argv[2:] if a != "--write"]
    write = "--write" in argv[2:]
    for f in rest:
        if f.startswith("--"):
            die(_unknown_flag(f, M.CLI_PLANNEW_USAGE))
    if not rest:
        rows = R.plan_new_candidates(root)
        print(R.PLAN_NEW_LIST_HEADER)
        for rel in rows:
            print("  %s" % rel)
        print("  %d plan(s) without a ledger row." % len(rows))
        return
    if len(rest) != 1:
        die(M.CLI_PLANNEW_USAGE)
    rel = _plan_rel(root, rest[0])
    try:
        doc, row = R.plan_new(root, rel)
    except R.RecordError as exc:
        die(M.CLI_PLANREC_REFUSED % exc)
        return
    payload = {
        "rel": rel,
        "ledger": R.LEDGER_REL,
        "index": R.INDEX_REL,
        "queue": "agent/plans/QUEUE.md",
        "open": row["open"],
        "done": row["done"],
    }
    if not write:
        sys.stdout.write(M.CLI_PLANNEW_DRY % payload)
        return
    staged = subprocess.run(
        ["git", "-C", str(root), "add", "--", rel],
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )
    if staged.returncode != 0:
        die(
            M.CLI_PLANREC_REFUSED
            % ("git add -- %s exited %d: %s" % (rel, staged.returncode, staged.stderr.strip()))
        )
    R.write_atomic(pathlib.Path(root) / R.LEDGER_REL, json.dumps(doc, indent=2) + "\n")
    R.refresh_index(root, CK.plan_records, CK.plan_box_census)
    sys.stdout.write(M.CLI_PLANNEW_WROTE % payload)


_CLOSE_PTR_RE = re.compile(
    r"(?<![\w-])(blob|tree|commit|ancestor|fileline|gate|plan|trap):([^\s,;'\"`()]+)"
)
_CLOSE_SHA_RE = re.compile(r"(?<![0-9a-zA-Z#@/.:-])([0-9a-f]{9,40})(?![0-9a-zA-Z])")
_NPM_RUN_RE = re.compile(r"\bnpm run\s+([A-Za-z0-9:_.-]+)")
_ACCEPT_GATE_RE = re.compile(r"(?<![\w-])(check:[A-Za-z0-9:_.-]+)")


def _box_accept(text, sig):
    """The `Accept:` text under the open box `sig` (its indented continuation lines), or ""."""
    import wl_planrec as R

    lines = text.splitlines()
    for i, _line, _body, s in R.open_boxes(text):
        if s != sig:
            continue
        out = []
        for raw in lines[i + 1 :]:
            if not raw.strip() or not raw[:1].isspace():
                break
            if "Accept:" in raw:
                out.append(raw.split("Accept:", 1)[1])
        return " ".join(out)
    return ""


def _first_changed(root, key, landed):
    """`fileline:<path>:1` for the first file `landed` adds or modifies in repo `key`, or ""."""
    repo = pathlib.Path(root) if key == "." else pathlib.Path(root) / key
    try:
        out = subprocess.run(
            [
                "git",
                "-C",
                str(repo),
                "diff-tree",
                "--no-commit-id",
                "--name-only",
                "--diff-filter=AM",
                "-r",
                landed,
            ],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        ).stdout
    except (OSError, subprocess.SubprocessError):
        return ""
    first = next((x for x in out.splitlines() if x), "")
    if not first:
        return ""
    return "fileline:%s:1" % (first if key == "." else "%s/%s" % (key, first))


def tick_pointers(root, rel, text, row, picks, extra=()):
    """The `<kind>:<token>` pointers an applied TICK row's investigation cites: the landed console commit and the first file each landed commit changed, every pointer the TICK close line names (`kind:token`, a bare `path:line`, `npm run <gate>`), the box's `Accept:` gates, and `plan:<rel>` only when fewer than two kinds resolve otherwise. Each one is resolved here first, so one dead token in a close line cannot sink the whole row; a row left with fewer than two kinds is the verb's own refusal."""
    import wl_planbox as PB

    cands = []
    for key, landed in picks:
        # A submodule's own sha is no citation: check:ci-plan-citations resolves objects in the console alone, so the console commit that moved the gitlink to it is cited instead (wl_planbox.gitlink_commit).
        cited = landed if key == "." else PB.gitlink_commit(root, key, landed)
        if cited:
            cands.append(("commit", cited[:12]))
        fl = _first_changed(root, key, landed)
        if fl:
            cands.append(tuple(fl.split(":", 1)))
    close = str(row.get("close") or "")
    cands.extend((m.group(1), m.group(2).rstrip(".")) for m in _CLOSE_PTR_RE.finditer(close))
    cands.extend(
        ("fileline", "%s:%s" % (m.group(1), m.group(2))) for m in CK.CITE_RE.finditer(close)
    )
    # A bare sha the close line names (`present at e60b367ffd, an ancestor of HEAD`) is a commit pointer once HEAD reaches it. A lease sha HEAD does not reach is dropped by the resolver below; an 8-hex `#sig`, a `kind:` token and an all-digit run never match.
    cands.extend(
        ("commit", m.group(1)) for m in _CLOSE_SHA_RE.finditer(close) if not m.group(1).isdigit()
    )
    accept = _box_accept(text, row.get("sig"))
    for src in (close, accept):
        cands += [("gate", g) for g in _NPM_RUN_RE.findall(src)]
    cands += [("gate", g) for g in _ACCEPT_GATE_RE.findall(accept)]
    # The judge's anchors (`fileline:<path>:<line>` of each met clause), when the row went through it.
    cands += [tuple(p.split(":", 1)) for p in extra]
    return keep_resolved(root, rel, cands)


def keep_resolved(root, rel, cands):
    """The `<kind>:<token>` strings of `cands` ([(kind, token)]) that `--plan-investigate` accepts, once each, plus `plan:<rel>` when fewer than two kinds resolve."""
    import wl_planrec as R

    out, kinds = [], set()
    for kind, tok in dict.fromkeys(cands):
        # The verb's own resolver, so a pointer kept here is one `--plan-investigate` accepts (a `gate:` must also be reachable from `npm run ci`, which `resolve` alone does not ask).
        try:
            ok = R.resolve_pointers(root, [(kind, tok)])[0][1]
            if ok:
                # And the plan-citations gate's own reading, which the verb runs on the note: a fileline it judges gitignored, or an object it cannot reach, is dropped here rather than sinking the row.
                R.refuse_unresolved_citations(root, "%s:%s" % (kind, tok), "the pointer")
        except (ValueError, OSError, R.RecordError):
            ok = False
        if ok:
            out.append("%s:%s" % (kind, tok))
            kinds.add(kind)
    if len(kinds) < 2:
        out.append("plan:%s" % rel)
    return out


def _applyticks_cli(argv):
    """--apply-ticks <me> [--write] (operator 2026-11-24): turn the TICK rows finished writers reported into ticks.

    The SubagentStop hook queues each `present`/`done` TICK row (wl_planbox pending-tick queue); this verb takes each READY row (every lease commit reachable from HEAD by ancestry or its `-x` line, or no commit named) and runs `--plan-tick`, with `--investigate present <pointers>` when the box has no investigation row, as a process, so the verb's own refusals and exit codes stand. A dry run runs the same call without `--write` and prints READY only when the verb accepted it, so READY means the write succeeds. `--write` runs it, prints OK or REFUSED with the reason per row, retires the OK rows (and rows whose box is already closed) with an `applied` event, keeps the refused ones, and exits 1 when any row was refused. NEVER COMMITS.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    if len(argv) < 2:
        die(M.CLI_APPLYTICKS_USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    flags = argv[2:]
    for f in flags:
        if f != "--write":
            die("unknown argument %r\n\n%s" % (f, M.CLI_APPLYTICKS_USAGE))
    write = "--write" in flags

    import shlex

    import wl_boxjudge as J
    import wl_planbox as PB
    import wl_planrec as R

    root = C.project_root(C.project_start())
    me8 = me[:8]
    rows = PB.pending_rows(root, me8)
    print(
        "apply-ticks: %d pending row(s) in %s%s"
        % (len(rows), PB.pending_path(root, me8), "" if write else " (dry run)")
    )
    tool = str(pathlib.Path(__file__).resolve().parent / "worklist.py")
    refused = counts = 0
    tally = {"ok": 0, "ready": 0, "wait": 0, "closed": 0, "refused": 0, "judged": 0}
    for row in rows:
        counts += 1
        label = "%s#%s %s (agent %s)" % (
            row.get("plan"),
            row.get("sig"),
            row.get("state"),
            str(row.get("agent") or "?")[-12:],
        )
        verdict, detail, picks = PB.readiness(root, row)
        if verdict == "waiting":
            tally["wait"] += 1
            print("  WAIT     %s: %s" % (label, detail))
            continue
        if verdict in ("refused", "owed"):
            tally["refused"] += 1
            refused += 1
            print("  REFUSED  %s: %s" % (label, detail))
            continue
        if verdict == "closed":
            tally["closed"] += 1
            print("  CLOSED   %s: %s%s" % (label, detail, "; retired" if write else ""))
            if write:
                PB.mark_applied(root, me8, row["key"], "closed", C.stamp_now())
            continue
        resolved = PB.resolve_plan(root, row["plan"])
        rel, text = resolved
        anchors = []
        if picks:
            # A row with landed commits goes through the landing judge (agent/plans/PLAN-box-lease-binding.md D4): a writer's TICK line alone never ticks.
            judged = judge_box(
                root,
                rel,
                row["sig"],
                picks,
                clause_sets=["all"]
                if row.get("landed") == "all"
                else [tuple(row.get("landed") or ())],
            )
            if judged is not None:
                print("  JUDGE    %s: %s" % (label, J.summary(judged)))
                if judged.outcome == "unjudged":
                    tally["wait"] += 1
                    print(
                        "  WAIT     %s: no verdict, row kept; the next run judges it again" % label
                    )
                    continue
                if judged.outcome != "tick":
                    if apply_judgement(root, me, rel, judged, console_cites(root, picks), write):
                        tally["refused"] += 1
                        refused += 1
                        print(
                            "  REFUSED  %s: the %s verdict's write was refused (row kept)"
                            % (label, judged.outcome)
                        )
                        continue
                    tally["judged"] += 1
                    if write:
                        PB.mark_applied(
                            root, me8, row["key"], "judged-" + judged.outcome, C.stamp_now()
                        )
                    continue
                anchors = [p for p in J.evidence_pointers(judged) if p.startswith("fileline:")]
        pointers = tick_pointers(root, rel, text, row, picks, extra=anchors)
        cites = " ".join(p.split(":", 1)[1] if p.startswith("fileline:") else p for p in pointers)
        # A submodule sha is written as 8 hex, below check:ci-plan-citations' object floor, so it is plain text there; the console commit that moved the gitlink to it is among the pointers and is what the plan cites.
        landed = " ".join(s[:12] if k == "." else "%s@%s" % (k, s[:8]) for k, s in picks)
        # Neither the agent id nor the raw close line is written into the plan: an agent id is a hex run a citation reader takes for a commit, and a close line may cite a lease sha that never lands under that name. The pointers carry what the close line held, each already resolved.
        evidence = "writer TICK %s: %s%s" % (
            row["state"],
            ("landed %s; " % landed) if landed else "",
            cites,
        )
        cmds = []
        latest = R.investigation_for(root, rel, row["sig"])
        # ONE CALL, and the dry run makes it too. `--plan-tick ... --investigate present <pointers>` vets the investigation row and the tick together, so a dry run without `--write` meets every refusal the write would (2026-12-02: a dry run printed 8 rows READY and the write refused all 8 on citations nothing had checked).
        cmd = ["--plan-tick", me, rel, row["sig"], evidence]
        if latest is None:
            cmd += ["--investigate", "present", *pointers]
        cmds.append(cmd)
        why = ""
        for cmd in cmds:
            done = subprocess.run(
                [sys.executable, tool, *cmd, *(["--write"] if write else [])],
                cwd=str(root),
                capture_output=True,
                text=True,
                errors="replace",
                check=False,
            )
            if done.returncode != 0:
                said = (done.stderr or done.stdout).split("Nothing was written", 1)[0]
                why = "%s rc=%d: %s" % (
                    cmd[0],
                    done.returncode,
                    " ".join(said.split())[:600] or "(no output)",
                )
                break
        if why:
            tally["refused"] += 1
            refused += 1
            print("  REFUSED  %s: %s (row kept)" % (label, why))
            continue
        if not write:
            tally["ready"] += 1
            print("  READY    %s" % label)
            for cmd in cmds:
                print("    worklist.py %s --write" % " ".join(shlex.quote(a) for a in cmd))
            continue
        PB.mark_applied(root, me8, row["key"], "ticked", C.stamp_now())
        tally["ok"] += 1
        print("  OK       %s ticked" % label)
    print(
        "apply-ticks: %d row(s): %d ticked, %d ready, %d waiting, %d closed, %d refused, %d judged short of a tick%s"
        % (
            counts,
            tally["ok"],
            tally["ready"],
            tally["wait"],
            tally["closed"],
            tally["refused"],
            tally["judged"],
            ". Commit each ticked plan with .ci/config/plan-boxes.json and the investigation ledger."
            if tally["ok"]
            else "",
        )
    )
    if write and refused:
        sys.exit(1)


# ---- the landing judge verb (agent/plans/PLAN-box-lease-binding.md D4, BB5) ------------------


def plain_note(root, text):
    """`text` with every citation check:ci-plan-citations would refuse made inert, so a judge's free text (a clause quoting `src/x.py:9`, a submodule sha) never sinks the row it is written into: a `path:line` becomes `path line N`, an object shortens to 8 characters, anything else is dropped."""
    import wl_planrec as R

    try:
        gate = R._citation_gate()
        found = list(gate.citations(text))
    except (R.RecordError, ImportError, OSError, ValueError):
        return text
    for kind, token in found:
        try:
            dead, _why = gate.unresolved(root, kind, token)
        except (OSError, ValueError):
            dead = True
        if not dead:
            continue
        if kind == "fileline" and ":" in token:
            path, _sep, line = token.rpartition(":")
            text = text.replace(token, "%s line %s" % (path, line))
        elif re.fullmatch(r"[0-9a-fA-F]{9,64}", token):
            text = text.replace(token, token[:8])
        else:
            text = text.replace(token, "(unresolved)")
    return text


def console_cites(root, picks):
    """The console sha (12 characters) each pick of `[(repo key, sha)]` is cited by, in order and once each: the sha itself for the console, the commit that moved the gitlink to it for a submodule (`wl_planbox.gitlink_commit`). A submodule pick no console commit reaches yet is left out."""
    import wl_planbox as PB

    out = []
    for key, sha in picks:
        cited = sha if key in (".", "") else PB.gitlink_commit(root, key, sha)
        if cited and cited[:12] not in out:
            out.append(cited[:12])
    return out


def judge_box(root, rel, sig, picks, *, given=None, clause_sets=(), log=None):
    """The `wl_boxjudge.Judgement` of open box `rel#sig` over its landed `picks` ([(repo key, sha)]), with the box's Accept commands taken from `given` ({command: (rc, output)}) or run here. None when the box is not open. `clause_sets` adds what a writer's TICK row claimed to what the trailers say."""
    import wl_boxjudge as J
    import wl_planbox as PB

    parts = J.box_parts(root, rel, sig)
    if parts is None:
        return None
    block, commands, plan_owns = parts
    landed, sets = J.landed_of(root, picks, rel, sig)
    accepts = J.run_accepts(root, commands, given)
    inp = J.build_input(
        plan=rel.rsplit("/", 1)[-1],
        sig=sig,
        block=block,
        plan_owns=plan_owns,
        commits=landed,
        accept=accepts,
        covered=J.covered(root, rel, sig, [*sets, *clause_sets]),
        clauses=PB.clause_map(root, rel, sig),
    )
    return J.judge(inp, log=log)


def _verb(tool, root, argv, write):
    """`(rc, said)` of one worklist.py verb run as a process, so its own refusals and exit codes stand."""
    done = subprocess.run(
        [sys.executable, tool, *argv, *(["--write"] if write else [])],
        cwd=str(root),
        capture_output=True,
        text=True,
        errors="replace",
        check=False,
    )
    said = (done.stderr or done.stdout) if done.returncode else done.stdout
    return done.returncode, " ".join(said.split("Nothing was written", 1)[0].split())[:600]


def cap_note(root, text, limit):
    """`text` made inert by `plain_note`, then cut to `limit` characters at a token boundary: a cap that falls inside a word (a gate id, a path) drops the cut word whole, and the result runs through `plain_note` again so no half citation reaches `check:ci-plan-citations`."""
    text = plain_note(root, text)
    if len(text) > limit:
        cut = text[:limit]
        if not text[limit].isspace() and not cut[-1].isspace():
            cut = cut.rpartition(" ")[0] or cut
        text = plain_note(root, cut.rstrip())
    return text


def judgement_commands(root, me, rel, j, cites, pointers=None):
    """The verb calls a verdict writes, through the existing verbs only (D4): a `tick` is ONE `--plan-tick ... --investigate present <pointers>` call, so the row and the tick are built under a `present` verdict and Clause 1 holds by construction; a `partial` is a `--box-progress` row per met clause of the clause map, then `--plan-investigate ... partial --owed <kind>`; a `not-done` is `--plan-investigate ... absent` and one `--add` item. `unjudged` writes nothing. `cites` are the console shas (12 characters) of the landed commits; `pointers` overrides the `<kind>:<token>` list the tick and the rows cite."""
    import wl_boxjudge as J
    import wl_planbox as PB

    if j.outcome == "unjudged":
        return []
    sig = j.sig
    if pointers is None:
        anchors = [
            tuple(p.split(":", 1)) for p in J.evidence_pointers(j) if p.startswith("fileline:")
        ]
        pointers = keep_resolved(root, rel, [("commit", c) for c in cites] + anchors)
    met = sum(1 for r in j.clauses if r["state"] == "met")
    landed = " ".join("commit:%s" % c for c in cites) or "no console commit"
    if j.outcome == "tick":
        accepts = "accept: %d command(s) rc 0" % len(j.accept) if j.accept else "accept: none"
        evidence = "box judge tick: landed %s; %d/%d clause(s) met; %s" % (
            landed,
            met,
            len(j.clauses),
            accepts,
        )
        return [["--plan-tick", me, rel, sig, evidence, "--investigate", "present", *pointers]]
    reasons = "; ".join(j.remaining) or j.note or "no reason given"
    if j.outcome == "partial":
        ids = {c["id"] for c in PB.clause_map(root, rel, sig) or []}
        ref = cites[-1] if cites else (j.shas[-1][:12] if j.shas else "")
        cmds = [
            ["--box-progress", me, rel, sig, row["clause"], "landed", ref]
            for row in j.clauses
            if row["state"] == "met" and row["clause"] in ids and ref
        ]
        note = cap_note(root, "box judge partial on %s: %s" % (landed, reasons), 560)
        cmds.append(
            [
                "--plan-investigate",
                me,
                rel,
                sig,
                "partial",
                "--owed",
                j.owed or "code",
                *pointers,
                "--",
                note,
            ]
        )
        return cmds
    note = cap_note(
        root,
        "box judge not-done on %s: the landed diff does not serve the box. %s" % (landed, reasons),
        560,
    )
    item = cap_note(
        root,
        "(%s) box judge: the Plan-Box trailer of %s names %s#%s, and its diff does not serve that box: %s"
        % (me[:8], landed, rel.rsplit("/", 1)[-1], sig, j.note or reasons),
        400,
    )
    return [
        ["--plan-investigate", me, rel, sig, "absent", *pointers, "--", note],
        ["--add", me, item],
    ]


def apply_judgement(root, me, rel, j, cites, write, pointers=None, out=print):
    """Run `judgement_commands` for one verdict. A dry run runs each record verb without `--write` (so a refusal shows now) and only prints the `--add`. Returns the exit code: 1 when a verb refused, else 0."""
    import shlex

    tool = str(pathlib.Path(__file__).resolve().parent / "worklist.py")
    for cmd in judgement_commands(root, me, rel, j, cites, pointers):
        line = "worklist.py %s%s" % (
            " ".join(shlex.quote(a) for a in cmd),
            " --write" if cmd[0] != "--add" else "",
        )
        if cmd[0] == "--add" and not write:
            out("    would run: %s" % line)
            continue
        rc, said = _verb(tool, root, cmd, write and cmd[0] != "--add")
        if rc:
            out("    REFUSED %s rc=%d: %s" % (cmd[0], rc, said or "(no output)"))
            return 1
        out("    %s %s" % ("ran" if write else "would run", line))
    return 0


def _boxjudge_targets(root, args):
    """[(rel, sig, picks)] the verb judges: one named box, every LANDED-AWAITING-TICK box (`--landed`), or every box a lease's landed commits name (`--lease <id>`). Raises ValueError with the refusal."""
    import wl_boxaudit as BA
    import wl_planbox as PB

    if args[:1] == ["--landed"]:
        rows = BA.bindings(root)
        return [
            (r["plan"], r["sig"], [(".", s) for s in r.get("landed") or ()])
            for _k, r in sorted(rows.items())
            if r.get("state") == BA.LANDED_AWAITING_TICK
        ]
    if args[:1] == ["--lease"]:
        if len(args) != 2:
            raise ValueError("--lease takes one lease id")
        lease = _worktree_lease()
        try:
            boxes = lease.landed_boxes(root, args[1])
        except lease.LeaseRefusedError as exc:
            raise ValueError(str(exc)) from exc
        out = []
        for box in boxes:
            resolved = PB.resolve_plan(root, box.plan)
            if not resolved or PB.box_open(root, box.plan, box.sig) is not True:
                continue
            out.append(
                (resolved[0], box.sig, [(key, landed) for key, _sha, landed, _c in box.picks])
            )
        return out
    if len(args) != 2:
        raise ValueError(
            "name one box: <agent/plans/PLAN-x.md> <sig>, or --landed, or --lease <id>"
        )
    rel, sig = _plan_rel(root, args[0]), args[1]
    if PB.box_open(root, rel.rsplit("/", 1)[-1], sig) is not True:
        raise ValueError("%s#%s is no open box" % (rel, sig))
    key = (rel.rsplit("/", 1)[-1], sig)
    base = BA.merge_base(root) or ""
    links = BA.trailer_links(root, base).get(key) or []
    links += BA.past_base_links(root, base, {key}).get(key) or []
    if not links:
        raise ValueError("no landed commit's Plan-Box trailer names %s#%s" % (rel, sig))
    return [(rel, sig, [(".", s) for s, _c in dict.fromkeys(links)])]


def _worktree_lease():
    """`rediacc_ci.dev.worktree_lease` through the canonical hop (`.claude/rediacc_hooks/syspath.py` `import_from_ci`)."""
    import importlib.util

    helper = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"
    spec = importlib.util.spec_from_file_location("_wl_cli_syspath", helper)
    if spec is None or spec.loader is None:
        raise ImportError("cannot load %s" % helper)
    syspath = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(syspath)
    return syspath.import_from_ci("rediacc_ci.dev.worktree_lease")


def _read_accepts(path):
    """{command: (rc, output)} from an `--accepts` file: a JSON list of {command, rc, output?} (a landing's check results); a file holding anything else gives {}, so every command runs here. Raises ValueError when the file cannot be read."""
    try:
        rows = json.loads(pathlib.Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ValueError("--accepts %s: %s" % (path, exc)) from exc
    out = {}
    for row in rows if isinstance(rows, list) else ():
        if isinstance(row, dict) and row.get("command") and isinstance(row.get("rc"), int):
            out[" ".join(str(row["command"]).split())] = (row["rc"], str(row.get("output") or ""))
    return out


def _boxtrigger_cli(argv):
    """--box-trigger <me> <plan> <sig> <fired|not-fired> <kind>:<token>... -- <note...> [--write] (agent/plans/PLAN-box-lease-binding.md D6): record whether a contingency box's trigger fired. The row is built by `wl_planbox.trigger_row`, so a box with no `Trigger:` sub-line, an unknown state, a pointer that does not resolve or an empty note exits 2 and writes nothing. A dry run prints the row. NEVER COMMITS."""
    import wl_planbox as PB

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    if len(argv) < 2:
        die(M.CLI_BOXTRIGGER_USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    rest = list(argv[2:])
    cut = rest.index("--") if "--" in rest else len(rest)
    head, note = rest[:cut], rest[cut + 1 :]
    # `--write` counts before the bare `--` or as the note's last word.
    write = "--write" in head or note[-1:] == ["--write"]
    head = [a for a in head if a != "--write"]
    if note[-1:] == ["--write"]:
        note = note[:-1]
    for f in head:
        if f.startswith("--"):
            die(_unknown_flag(f, M.CLI_BOXTRIGGER_USAGE))
    if len(head) < 4:
        die(M.CLI_BOXTRIGGER_USAGE)
    root = C.project_root(C.project_start())
    plan, selector, state = head[0], head[1], head[2]
    try:
        row = PB.trigger_row(
            root, _plan_rel(root, plan), selector, state, head[3:], " ".join(note), me
        )
    except PB.PlanBoxError as exc:
        die("box-trigger refused: %s\n\n%s" % (exc, M.CLI_BOXTRIGGER_USAGE))
        return
    if not write:
        print(M.CLI_BOXTRIGGER_DRY % row)
        return
    _row, written = PB.append_progress(root, row)
    print((M.CLI_BOXTRIGGER_OK if written else M.CLI_BOXTRIGGER_SAME) % row)


def _boxjudge_cli(argv):
    """--box-judge <me> [<plan> <sig> | --landed | --lease <id>] [--accepts <file>] [--write] (agent/plans/PLAN-box-lease-binding.md D4).

    Judges each landed box with `wl_boxjudge` (Sonnet, the landed diff limited to the box's Owns, the Accept results) and writes the verdict through the existing verbs (`judgement_commands`). With only `<me>` it lists the LANDED-AWAITING-TICK boxes and calls no model. A dry run judges (a cached answer costs nothing) and runs each record verb without `--write`. `unjudged` writes nothing and exits 0. Exits 1 when a verb refused a write or the tick commit failed.

    With `--write`, every tick lands committed (`commit_judge_ticks`): the ticked plans and the renders and ledgers the run moved, in one commit by path, as `--tick-proven --write` commits its own. An uncommitted tick made the census disagree with the committed renders, so the next plan commit was refused by `plan-renders` (worklist #37e52402, twice on 2026-12-10).
    """
    import wl_boxaudit as BA
    import wl_boxjudge as J

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    if len(argv) < 2:
        die(M.CLI_BOXJUDGE_USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    rest = list(argv[2:])
    write = "--write" in rest
    rest = [a for a in rest if a != "--write"]
    given = {}
    if "--accepts" in rest:
        k = rest.index("--accepts")
        if k + 1 >= len(rest):
            die("--accepts takes a file\n\n%s" % M.CLI_BOXJUDGE_USAGE)
        try:
            given = _read_accepts(rest[k + 1])
        except ValueError as exc:
            die(str(exc))
        rest = rest[:k] + rest[k + 2 :]
    for f in rest:
        if f.startswith("--") and f not in ("--landed", "--lease"):
            die(_unknown_flag(f, M.CLI_BOXJUDGE_USAGE))
    root = C.project_root(C.project_start())
    if not rest:
        try:
            rows = [
                r for r in BA.bindings(root).values() if r.get("state") == BA.LANDED_AWAITING_TICK
            ]
        except BA.BindingsUnreadableError as exc:
            die("box-judge: the bindings could not be read: %s" % exc)
        print(M.CLI_BOXJUDGE_LIST % {"n": len(rows)})
        for r in sorted(rows, key=lambda r: (r["plan"], r["sig"])):
            print(
                "  %s#%s landed %s"
                % (r["plan"], r["sig"], " ".join(s[:12] for s in r.get("landed") or ()))
            )
        if rows:
            print(M.CLI_BOXJUDGE_NEXT % {"me": me})
        return
    try:
        targets = _boxjudge_targets(root, rest)
    except BA.BindingsUnreadableError as exc:
        die("box-judge: the bindings could not be read: %s" % exc)
    except ValueError as exc:
        die("box-judge refused: %s\n\n%s" % (exc, M.CLI_BOXJUDGE_USAGE))
    print("box-judge: %d box(es)%s" % (len(targets), "" if write else " (dry run)"))
    tally = {"tick": 0, "partial": 0, "not-done": 0, "unjudged": 0, "refused": 0}
    candidates = judge_commit_candidates(rel for rel, _sig, _picks in targets)
    before = _snapshot_paths(root, candidates) if write else {}
    ticked = []
    for rel, sig, picks in targets:
        j = judge_box(root, rel, sig, picks, given=given)
        if j is None:
            print("  %s#%s: no open box, skipped" % (rel, sig))
            continue
        print("  " + J.summary(j))
        tally[j.outcome] += 1
        if j.outcome == "unjudged":
            print(M.CLI_BOXJUDGE_RETRY % {"me": me, "rel": rel, "sig": sig})
            continue
        if apply_judgement(root, me, rel, j, console_cites(root, picks), write):
            tally["refused"] += 1
        elif write and j.outcome == "tick":
            ticked.append("%s#%s" % (rel.rsplit("/", 1)[-1], sig))
    print(
        M.CLI_BOXJUDGE_SUMMARY % dict(tally, write="" if write else " (dry run: nothing written)")
    )
    commit_failed = False
    if ticked:
        sha, error, paths = commit_judge_ticks(root, candidates, before, ticked)
        if error:
            commit_failed = True
            print(
                "box-judge: ticks NOT COMMITTED (%s); written: %s" % (error, " ".join(paths)),
                file=sys.stderr,
            )
        elif sha:
            print("box-judge: committed %s (%s)" % (sha[:12], " ".join(paths)))
    if tally["refused"] or commit_failed:
        sys.exit(1)


def judge_commit_candidates(rels):
    """The paths a box-judge tick may move: each judged plan, and the same fixed renders and ledgers `wl_tickproven.tick_proven` commits (plan-boxes.json, the investigation ledger, agent/INDEX.md, QUEUE.md, the hint resolutions). Only the ones the run actually changed are committed."""
    import wl_planbox as PB
    import wl_planrec as R
    import wl_tickproven as TP

    return sorted(
        {rel if "/" in rel else PB.plan_rel_of(rel) for rel in rels}
        | {
            R.LEDGER_REL,
            "/".join(R.INVESTIGATION_REL),
            R.INDEX_REL,
            TP.QUEUE_REL,
            TP.HINT_RESOLUTIONS_REL,
        }
    )


def _snapshot_paths(root, rels):
    import wl_tickproven as TP

    return TP._snapshot(root, rels)


def commit_judge_ticks(root, candidates, before, ticked):
    """Refresh agent/INDEX.md once, then commit every one of `candidates` whose bytes moved since `before`, by path (`git commit -F <msg> -- <paths>`), with the newest `PR-TASK:` on HEAD. Nothing outside `candidates` is staged, so another session's dirty path stays out. Returns `(sha, error, paths)`."""
    import wl_checks as CK
    import wl_planrec as R
    import wl_tickproven as TP

    R.refresh_index(root, CK.plan_records, CK.plan_box_census)
    after = TP._snapshot(root, candidates)
    paths = [rel for rel in candidates if after.get(rel) != before.get(rel)]
    if not paths:
        return "", "", []
    task = TP._pr_task(root)
    lines = [
        "docs(plans): tick %d box(es) with the box judge" % len(ticked),
        "",
        "Each box below was judged against its landed diff by `worklist.py --box-judge --write`, which wrote the tick through --plan-tick ... --investigate present and commits it with the renders and ledgers it moved.",
        "",
        *("- %s" % label for label in ticked),
        "",
        TP.RELEASE_NOTE,
    ]
    if task:
        lines.append("PR-TASK: %s" % task)
    sha, error = TP._commit(root, paths, "\n".join(lines) + "\n")
    return sha, error, paths


def _lessons_resolve(root, me, lessons):
    """The closing act of a weekly lessons box (agent/plans/PLAN-weekly-lessons.md D3, W6): resolve each proposal its cluster-table row lists, through the same writer as `--hint-resolve`. `lessons` is `wl_hints.tick_resolution`'s (ids, pointer, problem). A pointer that did not resolve resolves nothing and the ids are named with the exact command."""
    ids, pointer, problem = lessons
    if not ids:
        return
    if not pointer:
        print(
            "hint proposals NOT resolved (%s). Resolve each once a commit carries the fix:\n%s"
            % (
                problem,
                "\n".join(
                    "  worklist.py --hint-resolve %s %s commit:<sha>" % (me, pid) for pid in ids
                ),
            )
        )
        return
    for pid in ids:
        H.resolve_proposal(root, me, pid, pointer)
    print(
        "resolved %d hint proposal(s) -> %s (agent/ledgers/hint-resolutions.jsonl; commit it with the plan): %s"
        % (len(ids), pointer, " ".join(ids))
    )


def _boxrow_cli(argv):
    """--box-clauses / --box-progress <me> [<plan> <box> ... [--write]] (agent/plans/PLAN-tick-tracking.md Design 3, box T8).

    The logic is wl_planbox's: `define_row` and `progress_row` resolve the box through `wl_planrec.open_boxes` and `select_box`, so a done or unknown sig is refused with exit 2 and nothing is written. A bare `<me>` is the listing. NEVER COMMITS, and no plan byte changes.
    """
    verb = argv[0]
    usage = M.CLI_BOXCLAUSES_USAGE if verb == "--box-clauses" else M.CLI_BOXPROGRESS_USAGE

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    if len(argv) < 2:
        die(usage)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)

    import wl_planbox as PB

    root = C.project_root(C.project_start())
    kind = "define" if verb == "--box-clauses" else "progress"
    if len(argv) == 2:
        sys.stdout.write(PB.listing(root, kind))
        return
    rest = [a for a in argv[2:] if a != "--write"]
    write = "--write" in argv[2:]
    for f in rest:
        if f.startswith("--"):
            die(_unknown_flag(f, usage))
    try:
        if kind == "define":
            if len(rest) < 3:
                die(usage)
            row = PB.define_row(root, _plan_rel(root, rest[0]), rest[1], rest[2:], me[:8])
        else:
            if len(rest) != 5:
                die(usage)
            row = PB.progress_row(
                root, _plan_rel(root, rest[0]), rest[1], rest[2], rest[3], rest[4], me[:8]
            )
    except PB.PlanBoxError as exc:
        die(M.CLI_PLANREC_REFUSED % exc)
        return
    ledger = "/".join(PB.PROGRESS_REL)
    if not write:
        sys.stdout.write(M.CLI_BOXROW_DRY % {"ledger": ledger, "row": json.dumps(row)})
        return
    stored, written = PB.append_progress(root, row)
    if not written:
        sys.stdout.write(M.CLI_BOXROW_KEPT % {"ledger": ledger, "at": stored.get("at", "?")})
        return
    sys.stdout.write(M.CLI_BOXROW_WROTE % {"ledger": ledger, "row": json.dumps(stored)})


def _boxnote_cli(argv):
    """`--box-note <me> <plan> <sig> <state> --reason '...' [--unblocker ...] [--next '...'] [--evidence '...'] [--retry-after ISO] [--dry-run]` (operator ruling 2026-12-08): append one `note` row for an OPEN box to agent/ledgers/plan-box-progress.jsonl through `wl_planbox.append_progress`, under its lock. The row is built by `wl_planbox.note_row`, so a done or unknown sig, an unknown state, an empty reason, a malformed unblocker or a free-text unblocker on `blocked` exits 2 and writes nothing. NEVER COMMITS."""
    import wl_planbox as PB

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    usage = "usage: " + PB.NOTE_GRAMMAR
    if len(argv) < 5:
        die(usage)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    opts = {"--reason": "", "--unblocker": "", "--next": "", "--evidence": "", "--retry-after": ""}
    pos, dry, rest = [], False, argv[2:]
    i = 0
    while i < len(rest):
        a = rest[i]
        if a == "--dry-run":
            dry = True
        elif a in opts:
            if i + 1 >= len(rest):
                die("%s needs a value\n\n%s" % (a, usage))
            opts[a] = rest[i + 1]
            i += 1
        elif a.startswith("--"):
            die("unknown flag %r\n\n%s" % (a, usage))
        else:
            pos.append(a)
        i += 1
    if len(pos) != 3:
        die(usage)
    root = C.project_root(C.project_start())
    try:
        row = PB.note_row(
            root,
            _plan_rel(root, pos[0]),
            pos[1],
            pos[2],
            opts["--reason"],
            me[:8],
            unblocker=opts["--unblocker"],
            next_step=opts["--next"],
            evidence=opts["--evidence"],
            retry_after=opts["--retry-after"],
        )
    except PB.PlanBoxError as exc:
        die(M.CLI_PLANREC_REFUSED % exc)
        return
    ledger = "/".join(PB.PROGRESS_REL)
    if dry:
        print("dry run (--dry-run): would append to %s:\n  %s" % (ledger, json.dumps(row)))
        return
    stored, _written = PB.append_progress(root, row, dedupe=False)
    print("note appended to %s:\n  %s" % (ledger, json.dumps(stored)))


def _boxnote_import_cli(argv):
    """`--box-note-import <me> <evidence file> [--dry-run]`: turn a runner evidence file's TICK lines and their `not run:`/`evidence:`/`close:` lines into `note` rows (`wl_planbox.import_notes`). A TICK naming a done or unknown box is skipped and named; a `blocked` one with a free-text unblocker is written as `not-run` and named. NEVER COMMITS."""
    import wl_planbox as PB

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    usage = "usage: worklist.py --box-note-import <me> <runner evidence file> [--dry-run]"
    args = [a for a in argv[1:] if a != "--dry-run"]
    dry = "--dry-run" in argv[1:]
    if len(args) != 2 or args[1].startswith("--"):
        die(usage)
    me = args[0]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    root = C.project_root(C.project_start())
    # A relative path is read from the cwd, else from the project root (a hook cwd is not always the checkout).
    path = pathlib.Path(args[1])
    if not path.is_absolute() and not path.exists():
        path = pathlib.Path(root, args[1])
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        die("cannot read %s: %s" % (args[1], exc))
        return
    rows, skipped, lowered = PB.import_notes(root, text, me[:8], write=not dry)
    ledger = "/".join(PB.PROGRESS_REL)
    verb = "would append" if dry else "appended"
    print(
        "%s %d note row(s) to %s, skipped %d TICK line(s)" % (verb, len(rows), ledger, len(skipped))
    )
    for r in rows:
        print(
            "  %s#%s %s: %s"
            % (r["plan"].rsplit("/", 1)[-1], r["sig"], r["state"], r["reason"][:100])
        )
    for line, box, text_ in lowered:
        print(
            "  line %d %s: blocked -> not-run, no reader can check the unblocker %r"
            % (line, box, text_)
        )
    for line, box, why in skipped:
        print("  skipped line %d %s: %s" % (line, box, why))


def _release_live_owed(root, text, me, rid):
    """Write and list the `live-owed` rows a release of item `rid` owes; returns 0, or 1 after naming the failure on stderr.

    THE LIVE-OWED STATE (agent/plans/PLAN-tick-tracking.md Design 7, box T11): an item naming a box whose code landed and whose live or operator half is unproved leaves a `live-owed` progress row per such clause, so writers-now step 7 schedules the half instead of forgetting it. Nothing is printed when nothing is owed, so the release message stays byte-identical. A failure of the audit or the ledger write is SAID (review 0e0808a5.1): swallowed, it left the half unscheduled behind a release that read as complete.
    """
    try:
        import wl_boxaudit as BA

        rows = BA.release_live_owed(root, text, me[:8], rid)
        for row in rows:
            print(
                "  live-owed %s#%s clause %s -> %s"
                % (
                    row["plan"].rsplit("/", 1)[-1],
                    row["sig"],
                    row["clause"],
                    "/".join(BA.PB.PROGRESS_REL),
                )
            )
    except Exception as exc:
        sys.stderr.write(
            "live-owed: NOT WRITTEN for #%s (%s: %s). The release itself is recorded; do not "
            "repeat it. Any live or operator half its boxes owe is unscheduled: list them with "
            "`worklist.py --box-audit %s --live-owed`.\n" % (rid, type(exc).__name__, exc, me)
        )
        return 1
    return 0


def _owed_for_state(root, prefix):
    """The owed boxes a `--state` write must name (`wl_boxaudit.owned_owed_cached`), or None when the audit cannot run.

    THE OWED-TICKS DEMAND (agent/plans/PLAN-tick-tracking.md T12): the audit is cached per HEAD, so a --state write pays it once per commit. An audit that cannot run demands nothing, so a broken audit never locks the one document built to survive compaction, but it says so on stderr rather than passing as "nothing owed" (review a94cd7a7.2).
    """
    try:
        import wl_boxaudit as BA

        return BA.owned_owed_cached(root, prefix)
    except Exception as exc:
        sys.stderr.write(
            "owed ticks: UNCHECKED, the box audit failed (%s: %s); the section was not demanded "
            "this write.\n" % (type(exc).__name__, exc)
        )
        return None


def _boxaudit_cli(argv):
    """--box-audit <me> [plan] [--sha <list>] [--live-owed] [--mixed-unsplit] [--all] (agent/plans/PLAN-tick-tracking.md Design 4, box T9).

    Read-only: one verdict per open box from the landed trailers, the captured reports' TICK lines, the live-proof ledger, the investigation rows and the progress ledger, all in wl_boxaudit. Exit 0, or 1 when `--mixed-unsplit` lists a box, so the clause-map migration has a gate.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    if len(argv) < 2:
        die(M.CLI_BOXAUDIT_USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)

    import wl_boxaudit as BA

    root = C.project_root(C.project_start())
    rest = [_plan_rel(root, a) if a.endswith(".md") else a for a in argv[2:]]
    try:
        sys.exit(BA.main(rest, me, root))
    except ValueError as exc:
        die("%s\n\n%s" % (exc, M.CLI_BOXAUDIT_USAGE))


def _retire_cli(argv):
    """--retire <me> --from <verdicts.jsonl> --batch <id> [--write] | --unretire <me> --batch <id>|<item id>... (agent/plans/PLAN-worklist-retirement.md WR1). The logic is wl_retire's."""

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    usage = (
        "usage: worklist.py --retire <me> --from <verdicts.jsonl> --batch <id> [--write]\n"
        "       worklist.py --unretire <me> --batch <id> | <item id>..."
    )
    if len(argv) < 3:
        die(usage)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    import wl_retire as WR

    try:
        sys.exit(WR.main(argv[0], argv[2:], me))
    except ValueError as exc:
        die("%s\n\n%s" % (exc, usage))


def _tickproven_cli(argv):
    """--tick-proven <me> [--plan <file>]... [--write] [--all] (operator ruling 2026-12-04).

    The logic is wl_tickproven's: every open box with complete evidence (a landed `clauses=all` commit with its Accept commands recorded rc 0, or a VERIFIED live-proof row on an ancestor of HEAD) is ticked through the `--plan-investigate` and `--plan-tick` paths, the index is refreshed once and the touched files ride ONE commit. Without --write it prints what would tick and why each other box is skipped, except the boxes with nothing landed, which stay out of the report unless --all is given.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    if len(argv) < 2:
        die(M.CLI_TICKPROVEN_USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)

    import wl_tickproven as TP

    root = C.project_root(C.project_start())
    try:
        sys.exit(TP.main(argv[2:], me, root))
    except ValueError as exc:
        die("%s\n\n%s" % (exc, M.CLI_TICKPROVEN_USAGE))


def _liveproof_cli(argv):
    """--live-proof <me> [<plan> <LP-box-sig> [--write] [--tick]] (agent/plans/PLAN-tested-on-bench.md, "Agent verb").

    The logic is wl_liveproof's. This arm parses and checks `<me>` like every other verb, lists the open LP boxes when no plan is given (the --plan-tick listing shape), and hands wl_liveproof a `tick` that IS `_plantick_cli`, so a live-proof tick runs the same dependency gate, `wl_planrec.plan_tick` and paired plan-plus-ledger write as `--plan-tick`, never a second copy of them. A run that passes anything after `<me>` (a plan, with or without a box and flags) is refused from a lease tree, as the recorder itself refuses one: `root` is the main checkout there, so the recorder would otherwise run from the main tree's code and ledger. Only the bare open-box listing stays allowed.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    import wl_liveproof as LP

    if len(argv) < 2:
        die(LP.USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    root = pathlib.Path(C.project_root(C.project_start()))
    if len(argv) > 2:
        refusal = LP.lease_refusal(C.project_start())
        if refusal:
            die("live-proof REFUSED: %s" % refusal)
    if len(argv) == 2:
        print(LP.listing(root, CK.plan_records(root)))
        return

    def tick(rel, sig, evidence):
        try:
            _plantick_cli(["--plan-tick", me, rel, sig, evidence, "--write"])
        except SystemExit as exc:
            return exc.code if isinstance(exc.code, int) else (0 if exc.code is None else 2)
        return 0

    sys.exit(LP.run(root, me, argv[2:], tick=tick))


PREFLIGHT_LIST_CAP = 40


def _preflight_report(pf, me, rel):
    """The five-part dry-run report of `--plan-preflight` (agent/plans/PLAN-plan-preflight.md, PF4), one string."""
    import wl_planpreflight as PP

    who = me[:8]
    out = ["PLAN PREFLIGHT %s @ %s" % (rel, (pf.base or "(merge base unresolvable)")[:12])]
    st = pf.state
    out.append("state: %s -- %s" % (st.state, st.detail))
    out.extend("  stale: %s" % c[:12] for c in st.commits[:5])
    if len(st.commits) > 5:
        out.append("  ... and %d more" % (len(st.commits) - 5))

    current = [b for b in pf.survey if b.current]
    present = [b for b in current if b.verdict == "present"]
    out.append("")
    out.append(
        "1. SURVEY: %d open box(es), %d with a current row, %d uncovered or taken before the "
        "merge base, %d present and still open"
        % (len(pf.survey), len(current), len(pf.survey) - len(current), len(present))
    )
    for b in pf.survey:
        tag = (b.verdict or "uncovered") if b.current else ("stale row" if b.row else "uncovered")
        out.append("  %s [%s] %s" % (b.sig, tag, b.body[:80]))
        if not b.current:
            out.append(
                "    worklist.py --plan-investigate %s %s %s <absent|present|partial> "
                "<kind>:<token> <kind>:<token> -- <note> --write" % (who, rel, b.sig)
            )
        elif b.verdict == "present":
            ptrs = " ".join("%s:%s" % (k, t) for k, t in (b.row or {}).get("pointers") or [])
            out.append(
                "    worklist.py --plan-tick %s %s %s '<evidence: %s>' --write"
                % (who, rel, b.sig, ptrs or "the row's pointers")
            )

    c = pf.citations
    out.append("")
    if c.error:
        out.append("2. CITATIONS: not judged -- %s" % c.error)
    else:
        unres = c.report.get("unresolved", [])
        drift = c.report.get("drifted", [])
        out.append(
            "2. CITATIONS: %d unresolved (%d blocking), %d drifted (%d blocking without a "
            "relocation, %d relocatable)"
            % (
                len(unres),
                len(c.blocking_unresolved),
                len(drift),
                len(c.blocking_drifted),
                len(c.relocations),
            )
        )
        rows = [
            "  line %d: unresolved %s `%s` -- %s [%s]"
            % (
                u["line"],
                u.get("kind", "?"),
                u["token"],
                u.get("why", ""),
                "blocking" if u.get("blocking") else "history",
            )
            for u in unres
        ]
        rows += [
            "  line %d: drifted `%s` -> %s [%s]"
            % (
                d["line"],
                d["token"],
                "line %s" % d["relocate_to"] if d.get("relocate_to") is not None else "nowhere",
                "blocking" if d.get("blocking") else "history",
            )
            for d in drift
        ]
        out.extend(rows[:PREFLIGHT_LIST_CAP])
        if len(rows) > PREFLIGHT_LIST_CAP:
            out.append("  ... and %d more" % (len(rows) - PREFLIGHT_LIST_CAP))

    ov = pf.overlap
    out.append("")
    shown = " (first %d shown)" % len(ov.commits) if ov.total > len(ov.commits) else ""
    out.append(
        "3. OVERLAP since %s: %d main commit(s) touched the watched paths%s"
        % ((ov.since or "(no starting point)")[:12], ov.total, shown)
    )
    for oc in ov.commits:
        out.append("  %s %s" % (oc.sha[:12], oc.subject[:100]))
        out.extend("    plan %s" % p for p in oc.plans)

    out.append("")
    out.append("4. DEPENDENCIES: %d finding(s)" % len(pf.deps))
    out.extend("  %s %s -- %s" % (d.level, d.edge, d.why) for d in pf.deps)

    out.append("")
    if pf.refusals:
        out.append("5. VERDICT: --write would be REFUSED (%d reason(s)):" % len(pf.refusals))
        out.extend("  - %s" % r for r in pf.refusals)
    else:
        out.append("5. VERDICT: clean; --write may stamp `Revalidated:`")
    if st.state != PP.FRESH and not pf.refusals:
        out.append("  (state %s turns fresh once --write stamps the header)" % st.state)
    return "\n".join(out) + "\n"


def _planpreflight_cli(argv):
    """--plan-preflight <me> <path> [--write] (agent/plans/PLAN-plan-preflight.md, box PF4).

    A DRY RUN BY DEFAULT, and it exits 0 whatever the verdict: the report IS the product, and a loop step that reads it must not be told the read failed. `--write` is the only refusal, and it refuses exactly what `wl_planpreflight.refusals` names.

    NEVER COMMITS, same as every verb in this file. The plan, the investigation rows and the renders land in one commit, and the success message says which.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    if len(argv) < 3:
        die(M.CLI_PLANPREFLIGHT_USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)
    rest = argv[2:]
    write = "--write" in rest
    rest = [a for a in rest if a != "--write"]
    for f in rest:
        if f.startswith("--"):
            die(_unknown_flag(f, M.CLI_PLANPREFLIGHT_USAGE))
    if len(rest) != 1:
        die(M.CLI_PLANPREFLIGHT_USAGE)

    import wl_planpreflight as PP
    import wl_planrec as R

    root = C.project_root(C.project_start())
    rel = rest[0]
    rel = _plan_rel(root, rel)
    path = pathlib.Path(root) / rel
    if not path.is_file():
        die("%s does not exist\n\n%s" % (rel, M.CLI_PLANPREFLIGHT_USAGE))
    text = path.read_text(encoding="utf-8", errors="replace")
    pf = PP.preflight(root, rel, text)
    sys.stdout.write(_preflight_report(pf, me, rel))
    if not write:
        sys.stdout.write(M.CLI_PLANPREFLIGHT_DRY)
        return
    if pf.refusals:
        die(
            M.CLI_PLANPREFLIGHT_REFUSED
            % {"rel": rel, "why": "\n".join("  - %s" % r for r in pf.refusals)}
        )
    today = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%d")
    try:
        result = PP.apply(
            root, rel, text, pf.base, pf.survey, pf.citations, pf.deps, pf.overlap, today
        )
    except PP.PreflightError as exc:
        die(M.CLI_PLANPREFLIGHT_REFUSED % {"rel": rel, "why": "  - %s" % exc})
        return
    R.write_atomic(path, result.text)
    R.refresh_index(root, CK.plan_records, CK.plan_box_census)
    print(
        M.CLI_PLANPREFLIGHT_WROTE
        % {
            "rel": rel,
            "base": (pf.base or "")[:12],
            "relocated": len(result.relocated),
            "investigation": "/".join(R.INVESTIGATION_REL),
            "ledger": R.LEDGER_REL,
            "index": R.INDEX_REL,
            "queue": PP.QUEUE_REL,
            "slug": rel.rsplit("/", 1)[-1].removeprefix("PLAN-").removesuffix(".md"),
        }
    )


def _planinvestigate_cli(argv):
    """--plan-investigate <me> <path> <box> <verdict> [--owed <kind>] <kind>:<tok>... -- <note...> [--write].

    THE VERB THE OPERATOR ASKED FOR: "we must investigate if they're implemented before implement". Everything it does is re-derivation and none of it is trust -- see wl_planrec.plan_investigate. Ordinary shell quoting is the interface and no new parser is introduced; a bare `--` separates the pointer list from the note, the same way a shell separates a command's flags from its operands.

    NEVER COMMITS, same as every verb in this file. The row rides the same commit as the tick it licenses, and the success message says so.
    """

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(2)

    usage = M.CLI_PLAN_ORDER + M.CLI_PLANINV_USAGE + M.CLI_PLANINV_RETRO_USAGE
    if len(argv) < 2:
        die(usage)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    _identity_or_die(me, die)

    import wl_planrec as R

    root = C.project_root(C.project_start())
    rest = list(argv[2:])
    write = "--write" in rest
    rest = [a for a in rest if a != "--write"]
    # `--retro` is a flag like `--write`, accepted anywhere BEFORE the bare `--` (after it, the word is note text).
    cut_at = rest.index("--") if "--" in rest else len(rest)
    retro = "--retro" in rest[:cut_at]
    rest = [a for i, a in enumerate(rest) if not (i < cut_at and a == "--retro")]
    if not retro and rest and rest[-1] == "--retro":
        # `--retro` after `--` is note text by grammar, but a trailing `-- <note> --retro --write` is the natural spelling, so the last word is read as the flag.
        retro = True
        rest = rest[:-1]
    # `--evidence <text>` is the `    (ticked) ` line (four leading spaces, wl_planrec's evidence indent) a --retro write inserts beneath a box that has none (default: the note). Like --retro it is read BEFORE the bare `--`.
    evidence = None
    cut_at = rest.index("--") if "--" in rest else len(rest)
    if "--evidence" in rest[:cut_at]:
        k = rest.index("--evidence")
        if k + 1 >= cut_at:
            die("--evidence takes the line to insert\n\n%s" % usage)
        if not retro:
            die(
                "--evidence belongs to --retro: a live investigation writes no plan line\n\n%s"
                % usage
            )
        evidence = rest[k + 1]
        rest = rest[:k] + rest[k + 2 :]
    # `--owed <kind>` is what a `partial` box still owes (wl_planrec.INV_OWED, required there on a live partial). Read BEFORE the bare `--`, like --evidence.
    owed = None
    cut_at = rest.index("--") if "--" in rest else len(rest)
    if "--owed" in rest[:cut_at]:
        k = rest.index("--owed")
        if k + 1 >= cut_at:
            die("--owed takes a kind (%s)\n\n%s" % ("|".join(R.INV_OWED), usage))
        owed = rest[k + 1]
        rest = rest[:k] + rest[k + 2 :]
    # THE NOTE IS EVERYTHING AFTER A BARE `--`, not "the last argument", because a note is a sentence and a sentence quoted as one argv entry is the shape nobody types correctly the first time.
    if "--" in rest:
        cut = rest.index("--")
        head_args, note = rest[:cut], " ".join(rest[cut + 1 :]).strip()
    else:
        head_args, note = rest, ""
    if len(head_args) < 4:
        die(usage)
    rel, selector, verdict = head_args[0], head_args[1], head_args[2]
    pointer_tokens = head_args[3:]
    for f in pointer_tokens:
        if f.startswith("--"):
            die(_unknown_flag(f, usage))
    rel = _plan_rel(root, rel)

    try:
        row, resolved = R.plan_investigate(
            root, rel, selector, verdict, pointer_tokens, note, me, retro=retro, owed=owed
        )
        # THE PLAN HALF of a late record, computed BEFORE anything is written so a refusal on it leaves the ledger untouched.
        retro_text = (
            R.retro_evidence_text(root, rel, selector, evidence, note, me) if retro else None
        )
    except R.RecordError as exc:
        die(M.CLI_PLANREC_REFUSED % exc)
        return
    payload = {
        "rel": rel,
        "sig": row["sig"],
        "verdict": row["verdict"],
        "head": (row["head"] or "(no HEAD)")[:12],
        "br": row["br"] or "(no branch)",
        "table": R.render_resolution(resolved),
        "ledger": "/".join(R.INVESTIGATION_REL),
        "next": (
            M.CLI_PLANINV_RETRO_NEXT % {"retro_commit": row["retro_commit"][:12]}
            if row.get("retro")
            else M.CLI_PLANINV_NEXT.get(row["verdict"], "")
        ),
    }
    if not write:
        sys.stdout.write(M.CLI_PLANINV_DRY % payload)
        if row.get("retro"):
            # A DRY RETRO MUST NOT LOOK LIKE A LIVE ONE: the paragraph saying it is a late record is printed here too, not only after --write.
            print("\n" + payload["next"])
        return
    if retro_text is not None:
        current = (pathlib.Path(root) / rel).read_text(encoding="utf-8", errors="replace")
        if retro_text == current:
            # The plan half was a no-op: a (ticked) line already sits under the box, and whatever --evidence said was dropped.
            print(M.CLI_PLANINV_EVIDENCE_KEPT)
        else:
            R.write_atomic(pathlib.Path(root) / rel, retro_text)
            R.refresh_index(root, CK.plan_records, CK.plan_box_census)
    R.append_investigation(root, row)
    print(M.CLI_PLANINV_WROTE % payload)


def _lead_transcript(me):
    """The lead session's own transcript path, or None: `<projects>/<munged root>/<session>.jsonl`, beside its `subagents/` directory. `ASKED:` tick evidence is checked against it (agent/plans/PLAN-stop-hook-retro-20260924.md R.8)."""
    import wl_report as RPT

    sid = C.resolve_session_id() or me
    if not sid:
        return None
    root = C.project_root(C.project_start())
    # Every transcript directory (C.projects_dirs): a landing session writes under the landing tree's name, not the main checkout's. The resolution is wl_roster.session_subagents_dir's, per directory: a session with a directory or a transcript there, then a full id in the first directory, then a prefix only when exactly one session carries it.
    projs = [p for p in C.projects_dirs(root, base=RPT._projects_dir()) if p.is_dir()]
    for proj in projs:
        if (proj / sid).is_dir() or (proj / (sid + ".jsonl")).is_file():
            return str(proj / (sid + ".jsonl"))
    if not projs:
        return None
    if len(sid) >= 36:
        return str(projs[0] / (sid + ".jsonl"))
    hits = [h for proj in projs for h in proj.glob(sid + "*") if h.is_dir()]
    return str(hits[0].with_suffix(".jsonl")) if len(hits) == 1 else None


def _log_tick_refusal(worklist, me, item_id, evidence, why, also=()):
    """One row per refused `--tick` in `.tick-refusals-<me8>.jsonl` (the ledger directory, wl_store.ledger_path), so the next retro counts refusals without grepping a transcript (agent/plans/PLAN-stop-hook-retro-20260924.md R.8). A log that cannot be written never changes the refusal."""
    row = {"at": C.stamp_now(), "id": item_id, "why": why, "evidence": (evidence or "")[:300]}
    if also:
        row["also"] = list(also)
    import wl_store

    log = wl_store.ledger_path(worklist.with_suffix(".tick-refusals-%s.jsonl" % me[:8]))
    with contextlib.suppress(OSError):
        log.parent.mkdir(parents=True, exist_ok=True)
        with log.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(row) + "\n")


# THE COMMIT REF ON A TICK (agent/plans/PLAN-commit-as-you-go.md section 3.4, box T6). Verified work is committed before its item is ticked (CLAUDE.md rule 1), so a tick names the commit or says why there is none. Shape-only beside the door gate: whether the commit holds the work is the judge's question. The two message strings belong in worklist_messages.py; they sit here while another writer owns that file.
COMMIT_REF_RE = re.compile(r"(?<![\w-])commit:([0-9a-fA-F]{7,40})(?![\w])")


NOCOMMIT_RE = re.compile(r"(?<![\w-])nocommit:([\w-]+)")


# `commit:` with no 7 to 40 hex sha after it (R20261202.4); `nocommit:` never matches, its `o` is a word character.
EMPTY_COMMIT_RE = re.compile(r"(?<![\w-])commit:(?![0-9a-fA-F]{7,40}(?![\w]))")


# A bare hex token in free evidence, tried when the text carries no `commit:` ref at all (R20261202.4).
#: Words of 7 or more letters, all in a-f, that a tick line may carry beside a landed sha; every other all-letter hex token is probed.
HEX_LETTER_WORDS = frozenset({"defaced", "effaced", "acceded", "facaded", "decaffed"})

BARE_SHA_RE = re.compile(r"(?<![\w-])[0-9a-fA-F]{7,40}(?![\w-])")


NOCOMMIT_REASONS = ("no-tracked-change", "research", "operator-deferred")


CLI_TICK_NO_COMMIT_REF = (
    "REFUSED: the tick of #%s names no commit. Verified work is committed before its item is "
    "ticked (CLAUDE.md rule 1), so the evidence carries `commit:<sha>` (a commit reachable from "
    "HEAD in the console or a submodule) or `nocommit:<reason>` with the reason one of "
    "no-tracked-change, research, operator-deferred (a named last-resort door, or an ASKED: "
    "the transcript confirms, also stands in).%s\n"
    "    .claude/hooks/stop/worklist.py --tick <me> %s %s"
)


# The last line of both tick refusals: the two forms, so a refusal read through `tail -1` still names them.
CLI_TICK_FORMS = (
    "'<evidence> commit:<sha>'  or  "
    "'<evidence> nocommit:no-tracked-change|research|operator-deferred'"
)


CLI_TICK_COMMIT_REF_DETAIL = {
    "unresolved": (
        " commit:%s is not a commit reachable from HEAD in the console or any submodule, nor from "
        "origin/main or the landing branch, and HEAD holds neither its patch nor a "
        "`(cherry picked from commit <sha>)` line naming it."
    ),
    "reason": " nocommit:%s is not one of the three reasons.",
    # A probe that failed is named, never read as `not landed` and never as a pass (R20261123.6).
    "probe": " commit:%s could not be checked, so the reference is not accepted.",
    # A landed sha written bare whose short form happens to hold digits only (about 1 in 69 of nine characters): named, so the refusal does not read as if no sha were there.
    "digits": (
        " %s names a landed commit, but digits alone read as a number: write it with `commit:` "
        "in front."
    ),
    # `commit:` typed with nothing after it (R20261202.4): named, so a retry supplies the sha and not another guess.
    "empty": " %s names no sha of 7 to 40 hex characters right after it.",
}


# The refs a `commit:<sha>` may be an ancestor of besides HEAD (R20261123.6): main, where an operator hotfix lands. The landing record's branch joins per call in `_commit_ref_tips`.
COMMIT_REF_EXTRA_REFS = ("refs/remotes/origin/main",)


COMMIT_REF_PICKED_LINE = "(cherry picked from commit %s)"


def commit_ref_problem(root, text, transcript=None, known_ids=()):
    """None when `text` carries a valid commit ref, else (kind, token): ("missing", "") for no ref at all, or a CLI_TICK_COMMIT_REF_DETAIL key and the offending token.

    `commit:<sha>` must name a commit of `root` or one of its submodules that `_commit_ref_landed` reads as landed: an ancestor of HEAD, `refs/remotes/origin/main` or the landing record's branch, a patch-equivalent of a commit on HEAD (`git cherry`), or a commit a `(cherry picked from commit <sha>)` line on HEAD names (R20261123.6: a rebase, the landing tree and an operator hotfix each moved a real commit off HEAD). A fabricated or foreign sha is still refused, and a probe that fails refuses as ("probe", "<sha>: <why>") rather than being read either way. `nocommit:<reason>` must use a reason from NOCOMMIT_REASONS, and a named door (`door:operator-only` and its siblings) stands in for one.
    Every ref in the text must pass: one real sha beside a fabricated one is still a fabricated claim.

    An `ASKED:<minute>Z` that `CK._asked_in_transcript` verifies against `transcript` (the lead's) also stands in, the way a door does (R20261101.2): an operator ruling has no commit, and the answer is stronger evidence than an unrelated sha. A malformed or unmatched ASKED stands for nothing, and a `nocommit:` word outside the three reasons is still refused."""
    import wl_git

    shas = [m.group(1).lower() for m in COMMIT_REF_RE.finditer(text or "")]
    reasons = [m.group(1) for m in NOCOMMIT_RE.finditer(text or "")]
    if not shas and not reasons:
        # A named last-resort door (CK.DOOR_RE) already says why nothing was committed: the work was handed to the operator or lies outside this session's write access, and CLAUDE.md rule 2 closes such an item with the door alone.
        if CK.DOOR_RE.search(text or "") or CK._asked_in_transcript(text, transcript):
            return None
        if EMPTY_COMMIT_RE.search(text or ""):
            return ("empty", "commit:")
        return _bare_sha_problem(root, text, known_ids)
    for reason in reasons:
        if reason not in NOCOMMIT_REASONS:
            return ("reason", reason)
    # A submodule path with no `.git` is not checked out and holds no commit to name; git run inside it would answer for the console instead.
    repos = [str(root)]
    repos += [
        os.path.join(str(root), p)
        for p, _b in wl_git.submodules(str(root))
        if os.path.exists(os.path.join(str(root), p, ".git"))
    ]
    landing = _local_landing_record(root)
    branch = landing["branch"] if landing else ""
    for sha in shas:
        found = False
        for repo in repos:
            landed, why = _commit_ref_landed(wl_git, repo, sha, branch)
            if why:
                return ("probe", "%s: %s" % (sha, why))
            if landed:
                found = True
                break
        if not found:
            return ("unresolved", sha)
    return None


def _plan_sig_named(root, before, tok):
    """True when `before` ends in `<plan>.md#` and the plan file of that name (under agent/plans, its `_done` or `_removed`) holds a box whose sig is `tok`, open or done."""
    import wl_planrec as PR

    m = re.search(r"([\w.-]+\.md)#$", before)
    if not m or "/" in m.group(1):
        return False
    for folder in PR.PLAN_FOLDERS:
        path = os.path.join(str(root), folder, m.group(1))
        try:
            with open(path, encoding="utf-8") as fh:
                plan = fh.read()
        except OSError:
            continue
        # The sig may live in any copy (a later folder holds the plan once it moved); an earlier same-named copy without it does not decide (review 397f3130.2).
        if any(b[3] == tok for b in (*PR.open_boxes(plan), *PR.done_boxes(plan))):
            return True
    return False


def _bare_sha_problem(root, text, known_ids=()):
    """None when EVERY bare 7 to 40 hex token of `text` is a landed commit (R20261202.4, review 8677b503.1), else ("probe", why) for a failed probe or ("unresolved", sha) for the first token that names no landed commit, real or fabricated.
    ("missing", "") when no token qualifies. A real plan box sig after `.md#`, a `#<id>` naming an item in `known_ids`, and an all-digit run are not sha candidates. A token that is neither is a claim, and one real sha beside a fabricated one is still a fabricated claim. Every distinct token costs one landed-probe per repository, uncapped on purpose (review 77dddc25.2): tick evidence is a line or two, and a cap would leave the tokens past it unread. A token that names no commit is refused, unless it is one of the English words in `HEX_LETTER_WORDS` (spelled in a-f only), which is skipped as a word."""
    import wl_git

    cands: list[str] = []
    numbers: list[str] = []
    for m in BARE_SHA_RE.finditer(text or ""):
        tok = m.group(0).lower()
        before = (text or "")[: m.start()]
        # Not a sha: an 8-hex plan box sig after `<plan>.md#` that the plan file holds (review 65c3c101.1), and `#<id>` exactly 8 or 12 hex that names an item of the store. Any other `#<hex>` is still probed (review 77dddc25.1).
        if len(tok) == 8 and _plan_sig_named(root, before, tok):
            continue
        if before.endswith("#") and len(tok) in (8, 12) and tok in known_ids:
            continue
        kind = numbers if tok.isdigit() else cands
        if tok not in kind:
            kind.append(tok)
    if not cands and not numbers:
        return ("missing", "")
    repos = [str(root)]
    repos += [
        os.path.join(str(root), p)
        for p, _b in wl_git.submodules(str(root))
        if os.path.exists(os.path.join(str(root), p, ".git"))
    ]
    branch = (_local_landing_record(root) or {}).get("branch", "")
    if not cands:
        # Refused either way; the probe only finds out whether a number is a landed sha, which the refusal then names.
        for tok in numbers:
            if any(_commit_ref_landed(wl_git, repo, tok, branch)[0] for repo in repos):
                return ("digits", tok)
        return ("missing", "")
    landed_any = False
    for sha in cands:
        probe = None
        found = False
        for repo in repos:
            landed, why = _commit_ref_landed(wl_git, repo, sha, branch)
            if landed:
                found = True
                break
            if why:
                probe = probe or ("probe", "%s: %s" % (sha, why))
        if found:
            landed_any = True
        elif probe:
            return probe
        elif sha in HEX_LETTER_WORDS:
            # An English word spelled in a-f only ("defaced", "effaced") is a word, not a claim: skipped beside a landed token, and still no commit ref on its own (review 77dddc25.3). Any other all-letter token (`deadbeef`, `cafebabe`) is a claim like a digit-bearing one (review 0b855d0b.2).
            continue
        else:
            return ("unresolved", sha)
    if not landed_any:
        return ("missing", "")
    return None


def _commit_ref_tips(wl_git, repo, branch):
    """([ref], "") naming every tip a commit of `repo` may be an ancestor of: HEAD, then `COMMIT_REF_EXTRA_REFS` and `refs/heads/<branch>` (the landing record's branch, "" for none) where `repo` holds them. A ref `show-ref` says is absent (exit 1) is skipped, since a repository with no origin/main or no landing branch holds nothing there; any other failing exit is ([], why)."""
    tips = ["HEAD"]
    wanted = [*COMMIT_REF_EXTRA_REFS, *(["refs/heads/%s" % branch] if branch else [])]
    for ref in wanted:
        rc, _out, err = wl_git.run_git(["show-ref", "--verify", "--quiet", ref], cwd=repo)
        if rc == 0:
            tips.append(ref)
        elif rc != 1:
            return [], "git show-ref %s in %s exited %d: %s" % (ref, repo, rc, err[:200])
    return tips, ""


def _commit_ref_landed(wl_git, repo, sha, branch):
    """(landed, why) for `sha` in `repo`, the R20261123.6 routes tried cheapest first. `why` is "" unless a probe failed, and then names the git call, where it ran, its exit code and its stderr; the caller refuses on it and never reads it as `not landed`.

    `rev-parse --verify --quiet` exits 1 for an object `repo` does not hold (the sha lives in another repository, or nowhere), which is an answer; every other failing exit is a failed probe."""
    rc, full, err = wl_git.run_git(
        ["rev-parse", "--verify", "--quiet", "%s^{commit}" % sha], cwd=repo
    )
    if rc == 1:
        return False, ""
    if rc != 0 or not full:
        return False, "git rev-parse %s in %s exited %d: %s" % (sha, repo, rc, err[:200])
    tips, why = _commit_ref_tips(wl_git, repo, branch)
    if why:
        return False, why
    for tip in tips:
        rc, _out, err = wl_git.run_git(["merge-base", "--is-ancestor", full, tip], cwd=repo)
        if rc == 0:
            return True, ""
        if rc != 1:
            return False, "git merge-base --is-ancestor %s %s in %s exited %d: %s" % (
                full[:12],
                tip,
                repo,
                rc,
                err[:200],
            )
    rc, out, err = wl_git.run_git(
        ["log", "-F", "--grep=" + COMMIT_REF_PICKED_LINE % full, "--format=%H", "-n", "1", "HEAD"],
        cwd=repo,
    )
    if rc != 0:
        return False, "git log --grep for its cherry-picked line in %s exited %d: %s" % (
            repo,
            rc,
            err[:200],
        )
    if out:
        return True, ""
    # `git cherry HEAD <sha> <parent>` judges this one commit: `- <sha>` when HEAD holds its patch, `+ <sha>` when it does not. A root commit has no parent to limit by, and its history is then itself alone.
    rc, parents, err = wl_git.run_git(["rev-list", "--parents", "-n", "1", full], cwd=repo)
    if rc != 0 or not parents:
        return False, "git rev-list --parents %s in %s exited %d: %s" % (
            full[:12],
            repo,
            rc,
            err[:200],
        )
    limit = parents.split()[1:2]
    rc, out, err = wl_git.run_git(["cherry", "HEAD", full, *limit], cwd=repo)
    if rc != 0:
        return False, "git cherry HEAD %s in %s exited %d: %s" % (full[:12], repo, rc, err[:200])
    return ("- %s" % full) in out.splitlines(), ""


def citable_tick_evidence(root, text):
    """`text` with every all-digit `commit:<sha>` lengthened until it carries a letter (#0241c97d), resolved in the same repositories `commit_ref_problem` accepts. About 1 in 69 nine-character abbreviations is all digits, and a reader that skips digit runs (`plan_lifecycle.unfenced_tokens`) would not see the evidence once it is quoted into a plan. Text with no all-digit ref is returned as is, without loading anything."""
    if not any(m.group(1).isdigit() for m in COMMIT_REF_RE.finditer(text or "")):
        return text
    import wl_git
    import wl_planrec as R

    repos = [str(root), *(os.path.join(str(root), p) for p, _b in wl_git.submodules(str(root)))]
    return R.citable_commit_refs(root, text, repos)


def _dep_graph(root):
    """The plan graph (`wl_plandeps.Graph`) the start-time gates judge against, or None when the plans cannot be read: the gates then do not apply, the way every plan read in this file fails soft. The graph is memoised by the plan files' stat signature (`wl_planorder.context`)."""
    try:
        ctx, _problem = PO.context(root)
    except RuntimeError:
        return None
    return ctx.graph if ctx is not None else None


def _dep_describe(root, deps):
    """[(root plan, chain text, 'Status: x', first open box text)] for each unfinished root of an `ItemDeps`: what a refusal or a NOTE names."""
    out = []
    graph = _dep_graph(root)
    for plan in deps.roots:
        target = graph.resolve(plan) if graph is not None else None
        status = (
            graph.plans[target.rel].header.status
            if graph is not None and target is not None and target.rel in graph.plans
            else "unresolved"
        )
        box = None
        if target is not None and target.rel:
            with contextlib.suppress(OSError, ValueError, RuntimeError):
                box = CK.wl_planenforce.first_box(root, target.rel)
            # A task edge names that one box (`Depends-On: PLAN-y.md#T3`).
            task = deps.tasks.get(plan)
            if task and graph is not None and target.rel in graph.plans:
                found = graph.task_verdict(target.rel, task).box
                if found is not None:
                    box = (found.sig, found.body)
        out.append(
            (
                plan,
                " -> ".join(deps.chains.get(plan) or (deps.plan, plan)),
                status,
                "%s %s" % (box[0], box[1][:100]) if box else "(no open box found)",
            )
        )
    return out


def _dep_gate(root, fold, rec, rest, verb):
    """REFUSE (exit 2) a start-time verb on an item whose linked plan has unfinished dependencies (agent/plans/PLAN-plan-dependencies.md section 2c). The exits are named in the text: finish the root, fix the edge in the header, or a `DEPS-WAIVED: <reason>` token (12+ chars) in the lease note or tick evidence, read from the item's own line too so a waiver given at lease time stands at tick time."""
    graph = _dep_graph(root)
    deps = PD.item_deps(graph, rec.get("text") or "", fold.items)
    if deps is None or not deps.roots:
        return
    reason, bad = PD.waiver("%s %s" % (rec.get("line") or "", rest))
    if reason:
        return
    _dep_refuse(root, deps, "#%s" % rec["id"], verb, bad)


def _dep_refuse(root, deps, what, verb, bad=""):
    rows = _dep_describe(root, deps)
    text = M.CLI_DEPS_REFUSED % {
        "what": what,
        "verb": verb,
        "plan": deps.plan,
        "roots": "\n".join(
            M.CLI_DEPS_ROOT % {"root": r, "chain": c, "status": st, "box": b}
            for r, c, st, b in rows
        ),
        "first": rows[0][0] if rows else "",
        "rel": deps.rel,
    }
    if bad:
        text += "\n" + M.CLI_DEPS_WAIVER_BAD % bad
    print(text, file=sys.stderr)
    sys.exit(2)


def _dep_note(root, text, fold, what):
    """A stderr NOTE naming the chain when `text` (a new item) or a plan (an adoption) implements a plan whose dependencies are unfinished: allowed, since adding or adopting is ownership and not implementation, but the item will classify as waiting or fail closed."""
    deps = PD.item_deps(_dep_graph(root), text, fold.items)
    if deps is None or not deps.roots:
        return
    for r, c, st, b in _dep_describe(root, deps):
        print(
            M.CLI_DEPS_NOTE % {"what": what, "chain": c, "root": r, "status": st, "box": b},
            file=sys.stderr,
        )


def _prepared_mine(fold, me):
    """This session's open items, tokenised once, for the near-duplicate warning of `--add` and `--add-many`. The matcher is the plan-box one, so "similar" means what a box-to-item match means."""
    import wl_planfile as PF

    return PF.prepare(
        [
            (r["id"], r["state"], r.get("text") or "")
            for r in fold.items
            if r["state"] not in PF.CLOSED_STATES
            and C.owned_by_me(r.get("owner"), C.resolve_session_id() or me)
        ]
    )


def _add_many_cli(argv, worklist, me):
    """`--add-many <me>` with one item per stdin line: every line judged by `--add`'s rules against one fold, then one append, so a refused line writes nothing and 34 items cost one process instead of 34 slow ones."""
    import wl_planfile as PF

    if len(argv) > 2:
        sys.stderr.write(M.CLI_ADD_MANY_USAGE)
        sys.exit(2)
    if sys.stdin.isatty():
        sys.stderr.write(M.CLI_ADD_MANY_NO_BODY % " (stdin is a terminal)")
        sys.exit(2)
    body, arrived = _read_document()
    if not arrived:
        sys.stderr.write(
            M.CLI_ADD_MANY_NO_BODY
            % (" (stdin stayed open and silent for %gs)" % STATE_STDIN_WAIT_SECONDS)
        )
        sys.exit(2)
    # One line per item on newlines alone: `splitlines` also breaks on form feeds and the like, which `--add` keeps.
    lines = body.rstrip("\n")
    texts = [line.strip() for line in lines.split("\n")] if lines else []
    if not texts:
        sys.stderr.write(M.CLI_ADD_MANY_NO_BODY % "")
        sys.exit(2)
    fold = S.load(worklist, sync=True)
    refused = []
    for number, text in enumerate(texts, 1):
        reason = "an empty item tracks nothing" if not text else ""
        if LH.blocked_by(text):
            reason = LH.blocker_error("", text, fold.by_id)
        if reason:
            refused.append((number, reason))
    if refused:
        for number, reason in refused:
            sys.stderr.write(M.CLI_ADD_MANY_REFUSED % (number, reason))
        sys.stderr.write(M.CLI_ADD_MANY_NOTHING_WRITTEN % len(texts))
        sys.exit(2)
    prepared = _prepared_mine(fold, me)
    hits = [PF.match_item(text, prepared) for text in texts]
    ids = S.add_items(worklist, me, texts)
    root = C.project_root(C.project_start())
    for rid, text, hit in zip(ids, texts, hits, strict=True):
        print("added #%s: %s" % (rid, text))
        _dep_note(root, text, fold, "#%s" % rid)
        if hit is not None:
            print(
                "WARNING: similar open item: %s -- tick one if they track the same work" % hit[0],
                file=sys.stderr,
            )


def _item_cli(argv, worklist):
    """--add / --add-many / --triage / --tick / --defer / --lease / --update / --list: the v10 item verbs. Exits non-zero on misuse, so a rejected write cannot be mistaken for a delivered one."""

    def die(msg):
        print(msg, file=sys.stderr)
        sys.exit(1)

    mode = argv[0]
    if mode == "--list":
        fold = S.load(worklist, sync=True)
        if argv[1:2] == ["--open"]:
            # The same actionable slice the Stop hook emits (v11), so a human and the hook are never looking at different views. An optional prefix scopes ownership and binds the printed verbs.
            #
            # full=True: the hook's GUIDE_MAX cap bounds a payload nobody
            # asked for; this command IS the ask, and it is the command GUIDE_TRUNCATED sends people to "for the full slice". Inheriting the cap here made that advice a loop.
            me = argv[2] if len(argv) > 2 else ""
            # Checked even though it is OPTIONAL and read-only. The incident's writes were wrong and its reads were right; the next one could be the other way round, and a session reading the wrong half's slice sees an empty, reassuring, false picture.
            if me:
                _identity_or_die(me, die)
            root = C.project_root(C.project_start())
            # The rows carry their plan rank inside each band (agent/plans/PLAN-plan-priority-concurrency.md T9), and an item a live plan holds says so. The live plans are the spawn guard's own estimate; a read that fails leaves the rows unannotated, never missing.
            _live = None
            with contextlib.suppress(Exception):
                _live = _live_plans_here(fold, C.resolve_session_id() or me or None)
            print(
                CK.guided_slice(
                    fold, me or None, None, me or None, root, full=True, live_plans=_live
                )
            )
            return
        for rec in fold.items:
            age = C.stamp_age_min(rec.get("first", ""))
            upd = C.stamp_age_min(rec.get("upd", ""))
            print(
                "%s   [#%s %s age:%s upd:%s]"
                % (
                    rec["line"],
                    rec["id"],
                    rec["origin"],
                    "?" if age is None else "%dm" % age,
                    "?" if upd is None else "%dm" % upd,
                )
            )
        return
    if mode == "--status" and (len(argv) == 2 or argv[2:] == ["--since-last-stop"]):
        # THE STORE STATUS (agent/plans/PLAN-stop-hook-store-status.md S2), before the arity guard: the bare form died there, so both shapes were free. `--status <me> all|<agent-id>` falls through to the roster read below.
        _store_status_cli(argv, worklist, die)
        return
    if len(argv) < (2 if mode == "--add-many" else 3):
        die(M.CLI_ITEM_USAGE)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        die("bad prefix %r: pass YOUR session-id prefix first" % me)
    # The defer-settle actor is reserved like `judge`: a session typing it would be indistinguishable from a machine settle in the append-only log (wl_defersettle hard limit 5). check_me alone cannot refuse it, since a terminal with no session id accepts any shape-valid <me>.
    if "wl_defersettle" not in _BROKEN and me == DS.ACTOR:
        die(M.CLI_RESERVED_ACTOR % me)
    _identity_or_die(me, die)
    if mode == "--add-many":
        _add_many_cli(argv, worklist, me)
        return
    if mode == "--add":
        # `--id-only` (PLAN-landing-all.md D6): print the bare id and nothing else on stdout, so a caller captures it with `$(...)`.
        id_only = argv[2:3] == ["--id-only"]
        text = " ".join(argv[3:] if id_only else argv[2:]).replace("\n", " ").strip()
        if not text:
            die("an empty item tracks nothing")
        # BLOCKED_BY (agent/plans/PLAN-stop-hook-continuity.md P2.4) is refused on an unknown or closed blocker: a wait on nothing would hide the item forever.
        if LH.blocked_by(text):
            _berr = LH.blocker_error("", text, S.load(worklist, sync=True).by_id)
            if _berr:
                print("REFUSED: %s" % _berr, file=sys.stderr)
                sys.exit(2)
        # A HOLD NAMES WHAT RELEASES IT (operator ruling ASKED:2026-12-04, item #57610e77): an `until:` clause naming a lease or an item nothing knows is refused, since that hold would never release; a hold with no `until:` warns and is tracked.
        import wl_writersnow as _WN

        _hold_refusal, _hold_warnings = hold_problems(
            text,
            _WN.hold_resolver(
                pathlib.Path(C.project_root(C.project_start()) or os.getcwd()),
                S.load(worklist, sync=True).items,
                me,
            ),
        )
        if _hold_refusal:
            print(_hold_refusal, file=sys.stderr)
            sys.exit(2)
        for _hold_warning in _hold_warnings:
            print(_hold_warning, file=sys.stderr)
        # A NEAR-DUPLICATE WARNS, and still adds (R20260925.7): on 2026-09-24 #48bc48b4 re-tracked #91224636's finding 49 seconds later.
        import wl_planfile as PF

        fold = S.load(worklist, sync=True)
        hit = PF.match_item(text, _prepared_mine(fold, me))
        rid = S.add_item(worklist, me, text)
        if id_only:
            print(rid)
        else:
            print("added #%s: %s" % (rid, text))
            _dep_note(C.project_root(C.project_start()), text, fold, "#%s" % rid)
        if hit is not None:
            print(
                "WARNING: similar open item: %s -- tick one if they track the same work" % hit[0],
                file=sys.stderr,
            )
        return
    if mode == "--triage":
        # BEFORE the item_id parse below, because like --add this verb takes free text: `--triage <me> <finding...>`, with an optional `--id <item>` to triage a finding that is already tracked.
        _triage_cli(argv, worklist, me, die)
        return
    if mode == "--status":
        # THE PARALLEL-WRITER ROSTER'S ANSWER TO ITS 20-MINUTE PING (wl_roster.status_verb). Before the item_id parse because it takes an AGENT id or `all`, never an item. It is hook code reading the worker's transcript, not the lead typing a claim, and a read that finds no growth and nothing in flight is recorded SILENT without resetting the clock.
        import wl_roster

        text, rc = wl_roster.status_verb(
            worklist, me, argv[2], session_id=C.resolve_session_id() or me
        )
        print(text, file=sys.stdout if rc == 0 else sys.stderr)
        sys.exit(rc)
    if mode == "--relay":
        _relay_cli(argv, worklist, me, die)
        return
    if mode == "--lease" and "," in argv[2]:
        # ONE CALL, SEVERAL ITEMS (P2.3): the same lease applied to each id in turn, each through the full single-item path below, so every check still runs per item.
        for one in [x.strip() for x in argv[2].split(",") if x.strip()]:
            _item_cli([mode, me, one, *argv[3:]], worklist)
        return
    item_id = argv[2].lstrip("#")
    fold = S.load(worklist, sync=True)
    rec = fold.by_id.get(item_id)
    if rec is None:
        die("no item #%s (worklist.py --list shows ids)" % item_id)
    # See the note at the sibling refusal above: owned_by_me is lineage-aware, same_session is deliberately not.
    if rec["owner"] is not None and not C.owned_by_me(rec["owner"], C.resolve_session_id() or me):
        die(
            "#%s is owned by %s; never tick or edit another session's tracking"
            % (item_id, rec["owner"])
        )
    # A DONE ITEM STAYS DONE. `--lease` (and its release), `--defer` and `--reopen` each moved an [x] to another state and erased the tick's standing; `--reopen` alone refused it. the push hook that arms a CI watcher reuses its CI item only when "a fresh `--lease` on it succeeds", so on 2026-10-04 a push re-leased the ticked #54ee0b51 to a new watcher instead of adding an item for the new head.
    if rec["state"] == "x" and mode in ("--lease", "--defer"):
        die(
            "#%s is done [x]; %s cannot reopen a ticked item. New work on it is a new item "
            "(--add), which keeps the tick's evidence standing" % (item_id, mode)
        )
    rest = " ".join(argv[3:]).replace("\n", " ").strip()
    root = C.project_root(C.project_start())
    if mode == "--tick":
        _dep_gate(root, fold, rec, rest, "--tick")
        transcript = _lead_transcript(me)
        # BOTH GATES ARE EVALUATED BEFORE EITHER REFUSES (R20261101.1): the evidence gate and the commit-reference gate used to answer one at a time, so a refusal named only the next requirement.
        evidence_ok = bool(rest) and CK.completion_evidence(root, rest, transcript)
        # v16 THE DOOR GATE. completion_evidence passes on ANY URL by shape, so a bare issue link closed a finding: filing WAS a resolution, in code, whatever the prose said. An issue now settles an item only when the tick names the last-resort door that made filing the right answer. Shape-only; whether the door is TRUE is the judge's question, and every tick already flows into that path.
        bad = commit_ref_problem(root, rest, transcript, fold.by_id)
        if evidence_ok and CK.issue_only_evidence(root, rest):
            _log_tick_refusal(
                worklist,
                me,
                item_id,
                rest,
                "issue-without-door",
                also=["no-commit-ref"] if bad else [],
            )
            text = M.CLI_TICK_ISSUE_DOOR % item_id
            if bad is not None:
                kind, token = bad
                text += (
                    "\nAlso unmet: the evidence names no commit.%s"
                    "\n    .claude/hooks/stop/worklist.py --tick <me> %s %s"
                    % (
                        CLI_TICK_COMMIT_REF_DETAIL[kind] % token if token else "",
                        item_id,
                        CLI_TICK_FORMS,
                    )
                )
            die(text)
        if not evidence_ok or bad is not None:
            kind, token = bad if bad is not None else ("", "")
            detail = CLI_TICK_COMMIT_REF_DETAIL[kind] % token if token else ""
            if not evidence_ok:
                _log_tick_refusal(
                    worklist,
                    me,
                    item_id,
                    rest,
                    "no-evidence",
                    also=["no-commit-ref"] if bad else [],
                )
                text = M.CLI_TICK_NO_EVIDENCE % (item_id, CK.tick_refusal_hint(transcript))
                if bad is not None:
                    text += "\nAlso unmet: the evidence names no commit.%s" % detail
                die(
                    text
                    + "\n    .claude/hooks/stop/worklist.py --tick <me> %s %s"
                    % (item_id, CLI_TICK_FORMS)
                )
            _log_tick_refusal(worklist, me, item_id, rest, "no-commit-ref")
            die(CLI_TICK_NO_COMMIT_REF % (item_id, detail, item_id, CLI_TICK_FORMS))
        # THE LANDED-CLAIM GUARD (operator rulings R1-R3 of 2026-12-08, worklist #634790e4): after every shape gate, an item bound to a lease closes only on the landing records, and a "landed <lease>" claim cites only that lease's commits (wl_landclaim).
        _claim = _landclaim_refusal(root, rec, rest, transcript, me)
        if _claim:
            _log_tick_refusal(worklist, me, item_id, rest, "landed-claim")
            die(
                "REFUSED: the tick of #%s is not admitted by the landing records.\n%s\n"
                "    .claude/hooks/stop/worklist.py --tick <me> %s %s"
                % (item_id, _claim, item_id, CLI_TICK_FORMS)
            )
        rest = citable_tick_evidence(root, rest)
        S.set_state(worklist, me, item_id, "x", rest)
        print("ticked #%s (%s)" % (item_id, rest[:80]))
        return
    if mode == "--defer":
        if not C.DEFAULT_TOKEN.search(rest):
            die(
                "a [?] without a DEFAULT: is a note, not a decision; append "
                "'DEFAULT: <what you will do if unanswered>'"
            )
        # A HOLD IS CHECKED AT WRITE TIME (#f2402dba). An over-cap or impossible NOT-BEFORE was accepted and then silently ignored, so the DEFAULT executed on the ordinary window while the author believed it held; the Stop hook named the problem only stops later. A `NOT-BEFORE:` that is not the `YYYY-MM-DDTHH:MM[:SS]Z` shape holds nothing either. The Stop hook's wording ends "and is ignored"; at write time nothing is ignored yet, it is refused.
        hold_problem = C.not_before_problem(rest).replace(" and is ignored", "")
        if not hold_problem and "NOT-BEFORE:" in rest and not C.NOT_BEFORE.search(rest):
            hold_problem = "NOT-BEFORE: is not followed by a YYYY-MM-DDTHH:MMZ instant"
        if hold_problem:
            die(
                "%s. A NOT-BEFORE: may hold a DEFAULT at most %d days past the deferral "
                "(the cap is wl_core.NOT_BEFORE_MAX_DAYS); give an instant within it, or defer "
                "again nearer the date" % (hold_problem, C.NOT_BEFORE_MAX_DAYS)
            )
        # v12: a deferral must EARN its seat at creation time, the same way --tick refuses evidence-free completion. The cheap shape gate lives here; whether the WHY is TRUE is the judge audit's question later.
        just = C.parse_justification(rest)
        why, how = just.get("why", ""), just.get("how", "")
        if not why or not how:
            die(M.CLI_DEFER_NO_JUSTIFICATION)
        vague = C.VAGUE_WHY_RE.search(why)
        if vague or len(why) < 12:
            die(M.CLI_DEFER_VAGUE_WHY % (vague.group(0) if vague else why))
        # IS THE PREMISE ALREADY FALSE (wl_defersettle). One classifier call, made only when Python found a checkable fact; it REFUSES only on a confident `settled` and never writes the store. Every failure falls through to the creation below, because a classifier error must never block a --defer.
        try:
            _ds, _ds_err = DS.classify_one(root, rest, just)
        except Exception:
            _ds, _ds_err = None, "classifier raised"
        if _ds and _ds.get("verdict") == "settled" and not _ds_err:
            die(M.CLI_DEFER_ALREADY_SETTLED % (_ds["fact_cite"], _ds["reason"]))
        S.set_state(worklist, me, item_id, "?", rest, extra={"j": just})
        if C.not_before_pending(rest):
            # The Stop hook demands the DEFAULT only once the window has closed AND the hold has passed (wl_checks `defer-expired`), so the hold is what the confirmation names.
            when = (
                "its DEFAULT cannot run before %s (NOT-BEFORE), and executes at the first stop after that instant once the %d min window has also closed"
                % (
                    C.NOT_BEFORE.findall(rest)[-1],
                    S.DEFER_WINDOW_MIN,
                )
            )
        else:
            when = "its DEFAULT executes after %d min" % S.DEFER_WINDOW_MIN
        print(
            "deferred #%s with its justification on record; it is reported "
            "every stop, its WHY faces the judge's audit after %d min, and %s"
            % (item_id, S.DEFER_AUDIT_MIN, when)
        )
        return
    if mode == "--reopen":
        # [?] -> [ ] ONLY (agent/plans/PLAN-stop-hook-one-plan-scope.md SC3). A deferral re-homed onto its owning plan's epic returns to the open list, where the PR scope queues it rather than blocking. Every other state is refused: a [x] reopened would erase a tick's evidence, a [>] has its own release (--lease <id> release), and a [ ] is already open.
        if rec["state"] != "?":
            die("#%s is [%s]; --reopen moves only a [?] back to [ ]" % (item_id, rec["state"]))
        if not rest:
            die("--reopen needs a note: why the deferral returns to the open list")
        S.set_state(worklist, me, item_id, " ", rest)
        print("reopened #%s (%s)" % (item_id, rest[:80]))
        return
    if mode == "--update":
        if not rest:
            die("an empty update updates nothing: one line of what moved")
        # v17 THE VANISHING DEFAULT. An --update on a `- [?]` silently dropped its DEFAULT:, because the rendered line carries only the MOST RECENT update (CK scans rec["line"]). So the deferral's default stopped being visible the instant any progress landed, and the next stop blocked on a [?] that demonstrably HAD a default when it was written. Hit live, by the session that wrote this.
        #
        # REFUSING was the first fix and it was WRONG, caught by case 141: a refresh is documented as "the exit is always available", and the aged-deferral rung tells a session to refresh. Blocking it removes the only exit the rung offers -- the same shape as the --lease release comment below. So the default is carried forward VERBATIM and the carry is announced. Silence was the defect; the exit is not.
        _cur = next((r for r in fold.items if r["id"] == item_id), None)
        if _cur is not None and _cur["state"] == "?" and not C.DEFAULT_TOKEN.search(rest):
            _src = _cur.get("text") or ""
            _m = C.DEFAULT_TOKEN.search(_src)
            if _m:
                _tail = C.JUST_TOKEN.search(_src, _m.end())
                _carried = _src[_m.start() : _tail.start() if _tail else len(_src)].strip()
                rest = "%s  %s" % (rest, _carried)
                print(
                    "NOTE: #%s is deferred and this update carried no DEFAULT:, so the "
                    "existing one was carried forward verbatim:\n    %s\n"
                    "Restate it yourself if the design moved -- a default that outlives "
                    "the change it was written under still EXECUTES." % (item_id, _carried),
                    file=sys.stderr,
                )
        if LH.blocked_by(rest):
            _berr = LH.blocker_error(item_id, rest, fold.by_id)
            if _berr:
                print("REFUSED: %s" % _berr, file=sys.stderr)
                sys.exit(2)
        S.update_item(worklist, me, item_id, rest)
        print("updated #%s" % item_id)
        return
    if mode == "--lease":
        if len(argv) < 4:
            die(M.CLI_ITEM_USAGE)
        # RELEASE, the missing third exit. The quiet-worker rung tells a session to "finish the item, re-delegate with a new worker id, or RECLASSIFY it" -- and until this existed the third option had no verb. --lease could only ever set [>]; nothing moved an item back to open. So a session whose worker had legitimately finished, with the item NOT done and no honest successor to lease, had exactly two false choices: tick work that was not finished, or lease a worker that was not measuring it. Both are the stale claim the rung exists to prevent, arrived at by following the rung's own instructions.
        if argv[3] in ("release", "none", "-"):
            # `item_id`, NOT a second read of argv[2]. Review finding on PR #551: this branch used the raw argument while every other verb in this
            # function goes through the `.lstrip("#")` at the top, so
            # `--lease #abc123 release` -- copied straight from this tool's OWN output, which prints ids as `#abc123` -- appended an unlease event
            # for an id matching nothing, printed "released ##abc123", and left
            # the item [>]. A verb that reports success while changing nothing is the defect this whole file exists to catch, and it shipped inside the fix for a different silent no-op.
            _rid = item_id
            S.append_events(
                worklist,
                [
                    {
                        "ev": "unlease",
                        "id": _rid,
                        "at": C.stamp_now(),
                        "by": me,
                        "t": " ".join(argv[4:]).strip()
                        or "worker finished; no successor rides this",
                    }
                ],
            )
            print(
                "released #%s back to open; it is ordinary open work again, "
                "claimed by no worker" % _rid
            )
            if _release_live_owed(root, str(rec.get("text") or ""), me, _rid):
                sys.exit(1)
            return
        _dep_gate(root, fold, rec, rest, "--lease")
        replace = "--replace" in argv[4:]
        argv = argv[:4] + [a for a in argv[4:] if a != "--replace"]
        until_arg = argv[3]
        if until_arg.startswith("+") and until_arg[1:].isdigit():
            minutes = min(int(until_arg[1:]), C.MAX_LEASE_MIN)
            until = (C.utcnow() + datetime.timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%MZ")
        else:
            until = until_arg.replace("until:", "")
        wm = next((a for a in argv[4:] if a.startswith("worker:")), "")
        if not wm:
            die(
                "a [>] lease must name its worker (worker:<background-task-id>); "
                "an in-flight claim with no worker to trace is the gap this "
                "program exists to catch"
            )
        # ONE worker per lease, spelled the way WORKER parses it. `worker:a1,a2` was accepted and stored whole, while the roster matches a single id, so both agents read as UNLEASED (2026-09-25). Two writers on one item get one item each.
        # The one admitted extra form is the report fold's own placeholder, `worker:land:<one lease id>` (wl_leasehelp.land_worker), so a lease that expired while its landing is pending can be renewed. The lease id after `land:` is held to the same single-id class as WORKER; a list or an empty id keeps the refusal.
        _land = (
            wm.startswith("worker:")
            and LH.is_land_worker(wm[len("worker:") :])
            and C.WORKER.fullmatch("worker:" + wm[len("worker:" + LH.LAND_WORKER_PREFIX) :])
        )
        if not (C.WORKER.fullmatch(wm) or _land):
            die(
                "%s is not one worker id; a lease names exactly one (worker:<id>, letters, digits, "
                "'.', '_' or '-'; or worker:land:<lease id> for an item waiting on a landing). "
                "Two writers on one piece of work need one item each." % wm
            )
        if _land:
            # A LAND PLACEHOLDER NAMES A LANDING THAT WAITS (operator ruling of 2026-12-08, worklist #634790e4): a lease this checkout does not know, or one with no unlanded commit, has no landing for the item to wait on.
            _lid = wm[len("worker:" + LH.LAND_WORKER_PREFIX) :]
            _why = _landworker_refusal(root, _lid)
            if _why:
                die("REFUSED: #%s is not leased to worker:land:%s: %s" % (item_id, _lid, _why))
        _held_by: list[str] = []
        if wm == "worker:queue":
            # QUEUED BEHIND A LIVE PLAN (agent/plans/PLAN-plan-priority-concurrency.md section 5b, T9; agent/plans/PLAN-unlimited-writers.md): the spawn guard refuses this item's writer while a live exclusive plan runs, or a live plan owns the same files, and its refusal text says to queue the work here. That hold is the only thing a queue lease waits on: the note is stamped HELD_BY:<plan>, and queue-slot names the item once the holder finishes. With nothing holding it the work starts now, so the lease is refused.
            _held_by, _held_why = _plan_hold(fold, item_id, C.resolve_session_id() or me)
            if not _held_by:
                die(
                    "#%s stays OPEN (not leased): worker:queue is only for writer work a live plan's "
                    "mutex or Owns refuses (block_plan_concurrency), and no live plan holds it: "
                    "start the work instead" % item_id
                )
            print(
                "queued behind a live plan: %s. queue-slot names #%s once %s finishes."
                % (_held_why, item_id, ", ".join(_held_by)),
                file=sys.stderr,
            )
        if wm == "worker:" + LH.LEAD_WORKER:
            # worker:lead (P2.1): the lead drives the item inline. Covered at stop time only while a background task of this session is live, and capped, so it cannot become a way to park work.
            _held = [
                r
                for r in fold.items
                if r["id"] != item_id
                and r["state"] == ">"
                and r.get("worker") == LH.LEAD_WORKER
                and C.owned_by_me(r.get("owner"), C.resolve_session_id() or me)
                and C.lease_state(r.get("line") or "") in ("fresh", "expired")
            ]
            if len(_held) >= LH.LEAD_MAX:
                die(
                    "worker:lead already holds %d item(s) (%s); the cap is %d. Finish or release "
                    "one first: an inline claim on more than that is a parking bay"
                    % (len(_held), ", ".join("#" + r["id"] for r in _held), LH.LEAD_MAX)
                )
        note = " ".join(a for a in argv[4:] if not a.startswith("worker:")).strip()
        _old = _live_holder_check(worklist, me, rec, wm.split(":", 1)[1], replace, die)
        if _old:
            note = (note + " replaced:" + _old).strip()
        if wm == "worker:queue" and _held_by:
            # The stamp says WHY the work is queued, for anyone reading the store.
            note = (note + " " + " ".join("HELD_BY:" + p for p in _held_by)).strip()
        if C.lease_state("until:%s" % until) != "fresh":
            die(
                "until:%s is not a valid fresh lease (ISO8601Z, at most %d min ahead)"
                % (until, C.MAX_LEASE_MIN)
            )
        wid = wm.split(":", 1)[1]
        # v14 gap 3: validate the worker id against the harness's last event AT LEASE TIME. The hook verifies leases against OS-visible task ids, and an Agent's NAME is not its task id: a lease on the name reads as unverifiable forever, which cost a false "worker is gone" round. A warning, not a refusal, because the sidecar can lag a just-started task; a genuinely wrong id still gets caught by the hook's verifier.
        verified = ""
        try:
            _ev = json.loads(
                worklist.with_suffix(".lastevent-%s.json" % me[:8]).read_text(encoding="utf-8")
            )
            _running = sorted(
                str(b.get("id") or "")
                for b in (_ev.get("background_tasks") or [])
                if b.get("status") == "running"
            )
        except (OSError, ValueError):
            _running = None
        was_verified = False
        if wid == LH.LEAD_WORKER:
            _running = None  # not a background task id; the stop verifies what covers it
        if _running is not None:
            if wid in _running:
                was_verified = True
                verified = " (worker verified against the harness's running tasks)"
            else:
                # Name BOTH causes, and annotate the ids. The message used to offer only "an Agent was named", which sends a caller hunting
                # for a task id that does not exist when the real cause is the
                # second one: the sidecar event is a SNAPSHOT, so a task started moments ago is legitimately absent from it.
                #
                # The ids are annotated with their output-file age because the bare list reads as "these are alive" and it is not: this list is the harness's last word, and a task whose process has died stays in it. A caller trusted that literally this session and nearly pointed a second writer at a dead worker's files.
                print(
                    "WARNING: worker:%s is not among the harness's running background "
                    "task ids. Two causes: you leased an Agent's NAME instead of its "
                    "task id, OR the task started after the last sidecar snapshot, "
                    "which is expected and harmless. Last known running (age = minutes "
                    "since its output last grew; a stale age means the entry may "
                    "already be dead): %s" % (wid, _annotated_running(_running, me) or "none")
                )
        # The verification bit is PERSISTED, not just printed. Liveness needs it to tell a worker that died from one that was never confirmable, and until now it was computed here and dropped on the floor.
        S.lease_item(worklist, me, item_id, until, wid, note, worker_verified=was_verified)
        print("leased #%s until %s on %s%s" % (item_id, until, wm, verified))
        return
    die("unknown item mode %s" % mode)


def _landclaim_refusal(root, rec, text, transcript, me):
    """`wl_landclaim.tick_refusal` for one tick, its ASKED: verified against the lead's transcript. A guard that raises (its import included) refuses an item bound to a lease or evidence claiming one landed, naming the error; any other tick is not its to judge. The binding is read here with the guard's own rule (`wl_landclaim.bound_leases`: a `land:<id>` worker, with or without a `worker:` prefix), inline, because the guard module may be what failed."""
    try:
        import wl_landclaim as LC

        return LC.tick_refusal(
            root, rec, text, asked=lambda t: CK._asked_in_transcript(t, transcript), me=me
        )
    except Exception as exc:
        workers = [*(rec.get("lease_workers") or []), rec.get("worker") or ""]
        bound = any(str(w or "").removeprefix("worker:").startswith("land:") for w in workers)
        if bound or "landed" in (text or "").lower():
            return (
                "the landed-claim guard raised %s: %s, so the landing is unread and the tick is not admitted"
                % (
                    type(exc).__name__,
                    exc,
                )
            )
        return ""


def _landworker_refusal(root, lease_id):
    """`wl_landclaim.lease_worker_refusal`, or the error that stopped it: an unread lease is no landing that waits."""
    try:
        import wl_landclaim as LC

        return LC.lease_worker_refusal(root, lease_id)
    except Exception as exc:
        return "the landed-claim guard raised %s: %s" % (type(exc).__name__, exc)


def _land_holder_landed(worklist, worker):
    """True only when the `land:<lease>` holder's lease reads LANDED (`wl_landclaim` state): its landing is over, so nothing waits on it. A lease that is gone, unreadable or still unlanded keeps the holder (refused, `--replace` to take it over)."""
    try:
        import wl_landclaim as LC
        import wl_leasehelp

        root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.realpath(str(worklist)))))
        lease_id = str(worker)[len(wl_leasehelp.LAND_WORKER_PREFIX) :]
        return LC.Reader(str(root)).count(lease_id)["state"] == LC.STATE_LANDED
    except (ImportError, OSError, ValueError, KeyError, RuntimeError):
        return False


def _roster_reads_dead(worklist, me, item_id, worker):
    """True when `wl_roster.roster`, the verdict behind the Stop hook's "LEASED TO A FINISHED WORKER", lists `item_id` under `worker` as `leased_dead`.

    The harness snapshot can still list a worker as running after its transcript proves the turn ended; the roster is the hook's reading of that, so `--lease` asks it instead of keeping a second rule. Any failure to read answers False, the refusing direction."""
    try:
        import wl_roster as RO
        import wl_store as S

        event = json.loads(
            worklist.with_suffix(".lastevent-%s.json" % me[:8]).read_text(encoding="utf-8")
        )
        sid = str(event.get("session_id") or me)
        fold = S.load(worklist, sync=False)
        v = RO.roster(
            event,
            fold,
            sid,
            state_doc={},
            cwd=event.get("cwd") or str(C.project_start()),
        )
        return any(i == item_id and w == worker for i, w, _c in v.get("leased_dead") or [])
    # swallowed-failure-ok: an unreadable roster answers False, which is the refusing direction for --lease (the docstring), so a failure never admits a lease to a dead worker.
    except Exception:
        return False


def _live_holder_check(worklist, me, rec, wid, replace, die):
    """The double-lease refusal (PLAN-landing-all.md D6): an item another worker holds fresh is not leased over silently.

    Returns the old worker's id when `--replace` admitted the lease over a holder (recorded as `replaced:<old>`), else "". A holder that is the same worker, `lead` or `queue` (neither is a background task a snapshot could judge), a lease that is not fresh, a holder absent from a readable snapshot, or one the Stop hook's roster reads as not live (`_roster_reads_dead`), is admitted (the last two with a stderr line). An unreadable snapshot cannot clear a holder, so it refuses like a live one."""
    if rec.get("state") != ">" or C.lease_state(rec.get("line") or "") != "fresh":
        return ""
    old = str(rec.get("worker") or "")
    if not old or old == wid or old in (LH.LEAD_WORKER, "queue"):
        return ""
    try:
        _ev = json.loads(
            worklist.with_suffix(".lastevent-%s.json" % me[:8]).read_text(encoding="utf-8")
        )
        running = {
            str(b.get("id") or "")
            for b in (_ev.get("background_tasks") or [])
            if b.get("status") == "running"
        }
    except (OSError, ValueError, AttributeError):
        running = None
    if running is not None:
        # Review 220995bf.1: a holder started by ANOTHER session on an untagged item is absent from this session's snapshot, so every sibling `.lastevent-*` snapshot is read too. An unreadable sibling stays out of the union (a stale one only widens it, the refusing direction).
        for _sib in worklist.parent.glob(worklist.stem + ".lastevent-*.json"):
            try:
                _sev = json.loads(_sib.read_text(encoding="utf-8"))
                running |= {
                    str(b.get("id") or "")
                    for b in (_sev.get("background_tasks") or [])
                    if b.get("status") == "running"
                }
            except (OSError, ValueError, AttributeError):
                continue
    # A `land:<lease>` holder is no background task, so its absence from the snapshot proves nothing (as for `lead` and `queue`) and the roster's dead reading is no oracle either: it is taken over only when its own lease reads LANDED (with a stderr line naming it), otherwise only by `--replace` below.
    land_holder = LH.is_land_worker(old)
    if land_holder and _land_holder_landed(worklist, old):
        print(
            "worker:%s held #%s fresh but its lease holds no unlanded commit any more (landed); "
            "taking the lease over" % (old, rec["id"]),
            file=sys.stderr,
        )
        return ""
    if running is not None and old not in running and not land_holder:
        print(
            "worker:%s held #%s fresh but is not among the harness's running tasks; "
            "taking the lease over" % (old, rec["id"]),
            file=sys.stderr,
        )
        return ""
    if running is not None and not land_holder and _roster_reads_dead(worklist, me, rec["id"], old):
        print(
            "worker:%s held #%s fresh and is listed as running, but the Stop hook's roster reads it "
            "as not live with no live descendant; taking the lease over" % (old, rec["id"]),
            file=sys.stderr,
        )
        return ""
    if replace:
        return old
    die(
        "#%s is held fresh by worker:%s, %s; a second lease would leave two writers on one item. "
        "Add --replace to take it over (recorded as replaced:%s), or leave it with its holder."
        % (
            rec["id"],
            old,
            "which cannot be checked (the harness snapshot is unreadable)"
            if running is None
            else "which is still running",
            old,
        )
    )
    return ""


def _plan_boxes_cli(argv):
    """`--plan-boxes <plan>` (PLAN-landing-all.md D7): read-only, per open box in file order `sig8  clause-ids|all  <first 88 characters>`, then the ready `Plan-Box:` trailer. An unknown plan, or one with no open box, exits 2."""
    import wl_planbox as PB
    import wl_planrec as R

    if len(argv) != 2:
        print("usage: --plan-boxes <PLAN-file>.md", file=sys.stderr)
        sys.exit(2)
    root = C.project_root(C.project_start())
    base = os.path.basename(argv[1])
    try:
        resolved = PB.resolve_plan(root, base)
    except PB.PlanBoxError as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(2)
    if resolved is None:
        print("no plan %s under agent/plans/" % base, file=sys.stderr)
        sys.exit(2)
    _rel, text = resolved
    boxes = R.open_boxes(text)
    if not boxes:
        print("%s has no open box" % base, file=sys.stderr)
        sys.exit(2)
    rows = PB.read_progress(root)
    notes = PB.newest_notes(rows)
    items = _plan_boxes_items() if notes else []
    now = C.utcnow()
    for _i, _raw, body, sig in boxes:
        cmap = PB.clause_map(root, base, sig, rows)
        ids = ",".join(c["id"] for c in cmap) if cmap else "all"
        print("%s  %s  %s" % (sig, ids, body[:88]))
        print("Plan-Box: %s#%s clauses=%s" % (base, sig, ids))
        note = notes.get((base, sig))
        if note:
            wait = PB.note_wait(root, note, now=now, items=items, rows=rows)
            print("  %s" % PB.note_line(note, now, wait))


def _plan_boxes_items():
    """The worklist records `--plan-boxes` ages an `item:` unblocker against, read from the store `C.worklist_for(C.project_start())` names. Its only caller, `_plan_boxes_cli`, reads its notes from `C.project_root(C.project_start())`, so both start from the same rung of the ladder; a caller with another root would get item ages from this store, not its own. A store that does not read is named on stderr and yields [] (the note then reads that item as moved, never as a hold)."""
    store = C.worklist_for(C.project_start())
    try:
        return list(S.load(store, sync=False).items)
    except (OSError, ValueError, KeyError, RuntimeError) as exc:
        print(
            "--plan-boxes: the worklist store %s does not read (%s: %s); item: waits show as moved"
            % (store, type(exc).__name__, exc),
            file=sys.stderr,
        )
        return []


def _relay_cli(argv, worklist, me, die):
    """`--relay <me> <old-worker> <new-worker>`: move every lease this session holds on one worker to another, in one call (agent/plans/PLAN-stop-hook-continuity.md P2.3).

    The case it exists for: a background shell was replaced by a new one carrying the same work, and every item it held needed its own `--lease` again. Each relayed item keeps its expiry when that is still fresh and gets AUTO_LEASE_MIN otherwise."""
    if len(argv) != 4:
        die(M.CLI_RELAY_USAGE)
    old = argv[2].split("worker:", 1)[-1]
    new = argv[3].split("worker:", 1)[-1]
    if not old or not new or old == new:
        die(M.CLI_RELAY_USAGE)
    fold = S.load(worklist, sync=True)
    who = C.resolve_session_id() or me
    moved = [
        r
        for r in fold.items
        if r["state"] == ">" and r.get("worker") == old and C.owned_by_me(r.get("owner"), who)
    ]
    if not moved:
        die("no [>] item of yours is leased to worker:%s; nothing relayed" % old)
    if new == LH.LEAD_WORKER:
        held = [
            r
            for r in fold.items
            if r["state"] == ">"
            and r.get("worker") == LH.LEAD_WORKER
            and C.owned_by_me(r.get("owner"), who)
        ]
        if len(held) + len(moved) > LH.LEAD_MAX:
            die(
                "worker:lead would hold %d item(s); the cap is %d"
                % (len(held) + len(moved), LH.LEAD_MAX)
            )
    for r in moved:
        until = (
            r.get("until")
            if C.lease_state(r.get("line") or "") == "fresh"
            else C.stamp_ahead(LH.AUTO_LEASE_MIN)[:16] + "Z"
        )
        # The note must not carry a `worker:` token: the rendered line only appends the live worker when the text has none, so a note naming the OLD worker would shadow the new one for every reader of the line.
        S.lease_item(worklist, me, r["id"], until, new, "relayed from task %s" % old)
    print(
        "relayed %d lease(s) from worker:%s to worker:%s: %s"
        % (len(moved), old, new, ", ".join("#" + r["id"] for r in moved))
    )


def _task_root_here():
    """The harness task directory of the project start: the munged project path under the per-user temp dir. Munging keeps only [A-Za-z0-9] and joins under one fixed parent, so no start can name a path outside it."""
    munged = re.sub(r"[^A-Za-z0-9]", "-", str(C.project_start()))
    return os.path.join(tempfile.gettempdir(), "claude-%d" % os.getuid(), munged)


def _annotated_running(ids, me):
    """Render harness-reported running task ids with their output-file age.

    The bare id list reads as a roster of LIVE workers, and it is not: it is the harness's last word, and an entry stays in it after its process dies. A caller in this session read that list literally, concluded a worker was alive, and came within one command of pointing a second writer at the files a dead worker had been given. The age is the cheapest available correction: it comes from the output stream's mtime, which no self-report can fake.

    Silent about what it cannot measure. A task with no output file yet (an agent that reports only at completion) is printed bare rather than accused,
    for the same reason the ladder reports an unverifiable worker instead of
    declaring it dead.
    """
    facts = {}
    try:
        # Resolve the task directory by SESSION PREFIX. The liveness module derives it from a full session id supplied by the harness event, and there is no event on this path -- a --lease is a plain CLI call. The first cut passed an empty id, found no files, and annotated nothing
        # while still printing a confident list: a check that silently could not
        # fire, which is worse than no check because the caller reads the bare ids as verified.
        root = _task_root_here()
        base = ""
        with contextlib.suppress(OSError):
            for d in sorted(os.listdir(root)):
                if d.startswith(me) and os.path.isdir(os.path.join(root, d, "tasks")):
                    base = os.path.join(root, d, "tasks")
                    break
        if not base:
            return ", ".join(ids[:10])
        for i in ids:
            with contextlib.suppress(OSError):
                st = os.stat(os.path.join(base, i + ".output"))
                facts[i] = int((time.time() - st.st_mtime) / 60.0)
    except Exception as exc:
        facts = {}
        sys.stderr.write("worklist: output ages unavailable (%s: %s)\n" % (type(exc).__name__, exc))

    out = []
    for i in ids[:10]:
        age = facts.get(i)
        out.append("%s (%dm)" % (i, age) if age is not None else i)

    return ", ".join(out)


def _migrate_cli(argv):
    """`--migrate <me> --candidates [--json]` and `--migrate <me> <prev>...`.

    THE VERB BEHIND /r-migrate. Its whole reason to exist is a machine switch: the event log now travels in git, so a session's remaining work arrives on the new machine, but it arrives OWNED BY A SESSION THAT IS NOT RUNNING THERE -- visible, and blocking nobody. This re-tags it to the session in front of the operator.

    RE-TAG, chosen by the operator over an alias, and the consequence is the point: after the move the items belong to the session that ran the verb, so the Stop hook blocks on them exactly as it would on work that session typed itself. The originals are ticked with a note naming the new id; nothing is deleted, and the log still says who did the work.

    NOTHING MOVES WITHOUT A NAMED PREDECESSOR OR `--all`. The manual /r-migrate path lists and asks, because "continue everything found" is the shape that would sweep up a colleague's session. `--all [--plans]` is that sweep on purpose (operator order 2026-12-01, run by /r-writers step 0a): invoking it is the consent, and the liveness check still excludes every session LIVE on this machine.
    """
    if len(argv) < 2:
        sys.stderr.write(M.CLI_MIGRATE_USAGE)
        sys.exit(2)
    me = argv[1]
    if not C.PREFIX_RE.match(me):
        sys.stderr.write(M.CLI_MIGRATE_USAGE)
        sys.exit(2)
    _identity_or_die(me, _die2)
    # C.worklist_for(C.project_start()), NOT worklist_for(project_root(...)). The doubled form resolves to the REPO root and ignores CLAUDE_PROJECT_DIR, so under the test harness this verb read its items from the fixture store (which the env var does redirect) while looking for `.lastevent-*` beside the OPERATOR'S REAL worklist -- found none, called a live session idle, and migrated it. Every other verb here uses the single form; so does this one.
    worklist = C.worklist_for(C.project_start())
    root = C.project_root(C.project_start())
    projects = C.projects_dir(root)
    fold = S.load(worklist, sync=True)
    rest = argv[2:]

    if not rest or rest[0] == "--candidates":
        as_json = "--json" in rest
        cands = S.migrate_candidates(worklist, fold, me, projects)
        if as_json:
            print(json.dumps(cands, separators=(",", ":")))
            return
        if not cands:
            print(
                "no session has un-migrated remaining work that is not live here.\n"
                "  (a LIVE session is excluded on purpose: its work is not yours to take)"
            )
            return
        print("SESSIONS WITH REMAINING WORK (nothing moves until you name one):")
        for c in cands:
            n = c["counts"]
            total = n["open"] + n["inflight"] + n["deferred"]
            # A candidate can carry ZERO worklist items and still belong here: every item ticked before the session died, with real unfinished work surviving only in its STATE.md "## Next action" section, or in a committed agent/PLAN-*.md this session never wrote a worklist item for at all.
            plans = c.get("plans") or []
            if total:
                item_desc = "%d item(s) [open %d, in-flight %d, deferred %d]" % (
                    total,
                    n["open"],
                    n["inflight"],
                    n["deferred"],
                )
            elif plans:
                item_desc = "0 worklist item(s), but %d committed plan(s) with %d open box(es)" % (
                    len(plans),
                    sum(p["open"] for p in plans),
                )
            else:
                item_desc = "0 worklist item(s), but a STATE.md Next action below"
            print(
                "  %s  %s  %s  %s%s"
                % (
                    c["prefix"],
                    item_desc,
                    c["host"],
                    ("branch %s  " % c["branch"]) if c["branch"] else "",
                    "  (already handed off)" if c["handed_off"] else "",
                )
            )
            print("      %s: %s" % (c["verdict"], c["evidence"]))
            for it in c["items"][:3]:
                print("      - [%s] #%s %s" % (it["state"], it["id"], it["text"][:110]))
            plans_show = int(os.environ.get("WORKLIST_MIGRATE_PLANS_SHOW", "3"))
            for p in plans[:plans_show]:
                print(
                    "      PLAN %s  [%s]  %d open / %d ticked"
                    % (p["rel"], p["status"], p["open"], p["ticked"])
                )
            if len(plans) > plans_show:
                print("      +%d more plan(s)" % (len(plans) - plans_show))
            if c.get("next_action"):
                print("      STATE.md Next action (agent/%s/STATE.md):" % c["prefix"])
                for line in c["next_action"][:400].splitlines()[:6]:
                    print("        %s" % line)
        print("\ncontinue one:  worklist.py --migrate %s <prefix> [<prefix>...]" % me)
        return

    if rest and rest[0] == "--plan":
        paths = rest[1:]
        if not paths:
            sys.stderr.write(M.CLI_MIGRATE_USAGE)
            sys.exit(2)
        _migrate_adopt_plans(root, me, paths)
        return

    if rest and rest[0] == "--all":
        # INVOKING IT IS THE CONSENT (operator order 2026-12-01: /r-writers owns every idle session's work as one session). The candidate listing is the same one --candidates prints, so a session LIVE on this machine is never in it, and S.migrate_items re-checks liveness at the move and refuses anyway.
        flags = rest[1:]
        if any(f != "--plans" for f in flags):
            sys.stderr.write(M.CLI_MIGRATE_USAGE)
            sys.exit(2)
        with_plans = "--plans" in flags
        cands = S.migrate_candidates(worklist, fold, me, projects)
        if not cands:
            print("migrate --all: no idle session has remaining work; nothing moved")
            return
        total_moved, adopted = 0, 0
        plan_paths: list[str] = []
        # Review ab0c340e.2: liveness is judged per machine, so a session recently active on ANOTHER host reads idle here. The sweep asks nobody, so it leaves such a session alone until its last event is older than the window; naming the prefix moves it at once.
        foreign_min = float(os.environ.get("WORKLIST_MIGRATE_ALL_FOREIGN_MIN", "360"))
        for c in cands:
            prev = c["prefix"]
            _when = C.parse_stamp(str(c.get("newest") or ""))
            _age = None if _when is None else (C.utcnow() - _when).total_seconds() / 60.0
            if c.get("host") == "another host" and (_age is None or _age < foreign_min):
                print(
                    "skipped %s: last event on another host %s; its liveness cannot be read here "
                    "(name it with --migrate %s %s to take it now)"
                    % (
                        prev,
                        "has no readable stamp" if _age is None else "%d min ago" % _age,
                        me,
                        prev,
                    )
                )
                continue
            try:
                total_moved += _migrate_move(
                    worklist, fold, me, prev, projects, root, plan_hint=not with_plans
                )
            except ValueError as exc:
                print("skipped %s: %s" % (prev, exc))
                continue
            if with_plans:
                plan_paths.extend(p["rel"] for p in (c.get("plans") or []))
            fold = S.load(worklist, sync=False)
        if plan_paths:
            print()
            adopted = _migrate_adopt_plans(root, me, plan_paths)
        print(
            "\nmigrate --all: %d item(s) moved from %d session(s)%s"
            % (
                total_moved,
                len(cands),
                (", %d plan(s) adopted" % adopted) if with_plans else "",
            )
        )
        if total_moved or adopted:
            print("now: commit agent/worklist/%s.jsonl and any adopted plan file by name." % me[:8])
        return

    # Every argument is checked BEFORE anything moves (review finding ab0c340e.1): /r-writers allows `--migrate * --all --plans` and `--migrate * --candidates`, and a wildcard spans spaces, so `--migrate <me> <prefix> --all --plans` matches that rule. Checked one by one, the named prefix moved before the trailing `--all` was refused.
    for prev in rest:
        if not C.PREFIX_RE.match(prev):
            sys.stderr.write("not a session prefix: %s\n" % prev)
            sys.exit(2)
    # The refusals `S.migrate_items` raises (self, a LIVE session, no events) are read for EVERY prefix before the first one moves (review 0c0aea13.1): `<me> A B` with B live would otherwise move A and then exit 2.
    for prev in rest:
        refusal = _migrate_refusal(worklist, fold, me, prev, projects)
        if refusal:
            sys.stderr.write("REFUSED (%s): %s\n" % (prev, refusal))
            sys.exit(2)
    total_moved = 0
    for prev in rest:
        try:
            total_moved += _migrate_move(worklist, fold, me, prev, projects, root)
        except ValueError as exc:
            sys.stderr.write("REFUSED (%s): %s\n" % (prev, exc))
            sys.exit(2)
        fold = S.load(worklist, sync=False)
    if total_moved:
        print(
            "\nnow: worklist.py --list --open %s, fold the handed-off next action into "
            "your own STATE.md, and commit agent/worklist/%s.jsonl by name." % (me, me[:8])
        )


def _migrate_refusal(worklist, fold, me, prev, projects):
    """The reason `S.migrate_items` would raise ValueError for `prev`, or "" when it would move: the same two reads (own lineage, then liveness) without the write."""
    me8, prev8 = str(me or "")[:8], str(prev or "")[:8]
    mine = {me8} | set(fold.aliases_of(me8) if hasattr(fold, "aliases_of") else [])
    if prev8 in mine:
        return (
            "%s is already yours (same session, or a proven lineage edge); there is nothing to migrate"
            % prev8
        )
    verdict, why = S.session_liveness(worklist, prev8, projects)
    if verdict == "live":
        return (
            "%s is LIVE here (%s). Migrating would move work out from under a running session."
            % (prev8, why)
        )
    if verdict == "unknown":
        return "no events by %s in the store (%s)" % (prev8, why)
    return ""


def _migrate_adopt_plans(root, me, paths):
    """Re-stamp each named plan's Owner: line to `me`; returns how many files were written.

    Shared by `--plan <path>...` and `--all --plans`, so both refuse a finished or box-free plan by the same code.
    """
    import wl_checks as WC
    import wl_planfile as PF

    updated_re = re.compile(r"^(\*{0,2}Updated\*{0,2}:\s*)\d{4}-\d{2}-\d{2}", re.MULTILINE)
    today = time.strftime("%Y-%m-%d", time.gmtime())
    written = 0
    for rel in paths:
        path = pathlib.Path(root) / rel
        try:
            text = path.read_text(encoding="utf-8")
        except OSError as exc:
            print("cannot read %s: %s" % (rel, exc))
            continue
        lines = text.splitlines()
        head = "\n".join(lines[: WC.PLAN_HEADER_LINES])
        sm = WC.PLAN_STATUS_RE.search(head) or WC.PLAN_STATUS_INLINE_RE.search(head)
        status = sm.group(1).lower() if sm else "UNKNOWN"
        if status in PF.FINISHED_STATES:
            print("refused: %s is Status: %s (finished); nothing to adopt" % (rel, status))
            continue
        open_n = len(re.findall(r"^- \[ \]", text, re.MULTILINE))
        if open_n == 0:
            print("refused: %s has no open boxes" % rel)
            continue
        owner = WC.plan_owner(root, rel)
        if owner == me:
            print("%s already belongs to %s; nothing changed" % (rel, me))
            continue
        om = WC.PLAN_OWNER_RE.search(head)
        if not om:
            print(
                "refused: %s has no Owner: line in its first %d header lines"
                % (rel, WC.PLAN_HEADER_LINES)
            )
            continue
        owner_idx = head.count("\n", 0, om.start())
        lines[owner_idx] = PF.ADOPTED_OWNER_FMT % (
            me[:8],
            (owner or "unowned")[:8],
            today,
        )
        new_head = "\n".join(lines[: WC.PLAN_HEADER_LINES])
        um = updated_re.search(new_head)
        if um:
            lines[new_head.count("\n", 0, um.start())] = updated_re.sub(
                r"\g<1>%s" % today, lines[new_head.count("\n", 0, um.start())]
            )
        path.write_text("\n".join(lines) + ("\n" if text.endswith("\n") else ""), encoding="utf-8")
        print("adopted %s (was %s, %d open box(es))" % (rel, owner or "unowned", open_n))
        _graph = _dep_graph(root)
        if _graph is not None and rel in _graph.plans and _graph.roots(rel):
            _roots = tuple(_graph.roots(rel))
            _deps = PD.ItemDeps(
                rel.rsplit("/", 1)[-1],
                rel,
                _roots,
                {},
                {r: tuple(_graph.chain(rel, r)) for r in _roots},
                False,
            )
            for _r, _c, _st, _b in _dep_describe(root, _deps):
                print(
                    M.CLI_DEPS_NOTE
                    % {"what": rel, "chain": _c, "root": _r, "status": _st, "box": _b},
                    file=sys.stderr,
                )
        written += 1
    if written:
        print("\nnow: npm run check:ci-plan-record -- --update")
    return written


def _migrate_move(worklist, fold, me, prev, projects, root, plan_hint=True):
    """Move one predecessor's remaining items to `me` and print the report; returns the moved count.

    Raises ValueError (from `S.migrate_items`) for a LIVE session, for `me` itself, or for a prefix with no events; the caller decides whether that ends the run (a named prefix) or skips one candidate (`--all`).
    `plan_hint=False` drops the "adopt one:" hint, for `--all --plans`, which adopts those plans itself.
    """
    moved, refused = S.migrate_items(worklist, fold, me, prev, projects)
    if not moved:
        print("nothing left to migrate from %s (%d already migrated)" % (prev, len(refused)))
    else:
        print("migrated %d item(s) from %s:" % (len(moved), prev))
        for old, new, st in moved:
            print("  [%s] #%s -> #%s" % (st, old, new))
        if refused:
            print("  skipped %d already-migrated item(s)" % len(refused))
    # THE PREDECESSOR'S NEXT ACTION, printed rather than merged: its STATE.md is a peer's document, which this session reads and never writes. The section is quoted whole -- the operator asked for the next action to come across, and a one-line lead is not that.
    #
    # This runs REGARDLESS of whether an item moved. A session that ticks every worklist item before dying has nothing for the branch above to move, but its STATE.md can still name the one thing that actually matters -- an earlier version of this function `continue`d past this block on exactly that "nothing moved" path, so naming a zero-item predecessor here printed nothing at all: the one case the whole verb exists for was also the one case it stayed silent on.
    section = S.agent_next_action(root, prev)
    if section:
        print("\n  HANDED OFF NEXT ACTION from %s (agent/%s/STATE.md):" % (prev, prev))
        for line in section.splitlines():
            print("    %s" % line)
    # A STORE MIGRATION MUST NOT SILENTLY REWRITE A COMMITTED DOCUMENT: the skill's own rule is that a predecessor's STATE.md is left alone as a peer's document, and a plan file is the same kind of document with a stronger claim to it (it is CI-gated). Print the exact command instead.
    prev_plans = (S.plan_candidates(root).get(prev) or []) if plan_hint else []
    if prev_plans:
        print(
            "\n  %s also owns %d open plan(s), not moved by this command:" % (prev, len(prev_plans))
        )
        for p in prev_plans:
            print(
                "    PLAN %s  [%s]  %d open / %d ticked"
                % (p["rel"], p["status"], p["open"], p["ticked"])
            )
        print(
            "  adopt one:  worklist.py --migrate %s --plan %s"
            % (me, " ".join(p["rel"] for p in prev_plans))
        )
    return len(moved)


def _adopt_cli(argv):
    """`--adopt <me> <prev>`: record that a compaction split one conversation.

    THE SIBLING OF --reassign, AND ITS OPPOSITE. --reassign repairs a FICTION and is proven by ABSENCE: an identity that wrote events and never stopped. --adopt joins two REAL identities and is proven by PRESENCE: harness-written evidence that both transcripts belong to one conversation. Merging them would mean one verb whose evidence test flips depending on its argument, so they stay apart.

    There is deliberately NO --force. The whole value of the edge is that it was proven; an unprovable one recorded anyway would let any session claim any other's items, which is precisely what the ownership rule exists to prevent. When the evidence is genuinely absent the operator's WORKLIST_SESSION_ID override remains, and that is recorded as a human's declaration rather than as a derived fact.
    """
    if len(argv) < 3:
        sys.stderr.write(M.CLI_ADOPT_USAGE)
        sys.exit(2)
    me, prev = argv[1], argv[2]
    if not C.PREFIX_RE.match(me) or not C.PREFIX_RE.match(prev):
        sys.stderr.write(M.CLI_ADOPT_USAGE)
        sys.exit(2)
    _identity_or_die(me, _die2)
    if C.same_session(me, prev):
        sys.stderr.write(M.CLI_ADOPT_SELF % prev)
        sys.exit(2)

    # Imported HERE, not at module scope, and deliberately: wl_lineage opens and mmaps transcripts, and every other verb in this CLI -- run ~880 times by the case suite alone -- has no use for it. One verb pays for it.
    import wl_lineage

    sid = C.resolve_session_id() or me
    # The directory holding this session's own transcript (C.projects_dirs: the main checkout's, or the landing tree's for a landing session), since a compaction successor and its predecessor write side by side.
    dirs = C.projects_dirs(C.project_root(C.project_start()))
    projects = dirs[0] if dirs else ""
    transcript = os.environ.get("CLAUDE_TRANSCRIPT_PATH")
    if transcript:
        projects = next((d for d in dirs if os.path.dirname(transcript) == d), projects)
    else:
        for d in dirs:
            transcript = wl_lineage.transcript_for(sid, d)
            if transcript:
                projects = d
                break
        else:
            transcript = wl_lineage.transcript_for(sid, projects)
    resolved, ev = wl_lineage.resolve(sid, transcript, projects, claimed_prev=prev)
    if resolved is None:
        sys.stderr.write(M.CLI_ADOPT_REFUSED % (me, prev, ev))
        sys.exit(2)

    worklist = C.worklist_for(C.project_start())
    stamp = C.stamp_now()
    S.append_events(
        worklist,
        [
            {
                "ev": "lineage",
                "at": stamp,
                "by": me,
                "prev": resolved,
                "next": sid,
                "via": ev["via"],
                "ev_id": ev["ev_id"],
                "shared": ev["shared"],
                "prev_tx": ev["prev_tx"],
                "next_tx": ev["next_tx"],
            }
        ],
    )
    fold = S.load(worklist, sync=True)
    mine = [
        r for r in fold.items if r["state"] in (" ", "?", ">") and C.owned_by_me(r["owner"], sid)
    ]
    sys.stdout.write(
        M.CLI_ADOPT_DONE
        % (me, prev, ev["via"], ev["basis"], (ev["ev_id"] or "n/a")[:8], len(mine), me)
    )


MASTER_SET_USAGE = (
    "usage: worklist.py --master-set <me>\n"
    "  record this session as the development master, the one session the Stop hook drives "
    "(operator ruling R61); every other session's stop exits with no block"
)


def _master_set_cli(argv):
    """`--master-set <me>`: record this session as the development master (operator ruling R61, wl_master).

    The explicit claim, from any state: no marker, a live master, a stale one, a defective one. It takes the role from a live master too, because the operator decides which session drives the loop and the displaced session reads the new marker in its next peer line. Refused from the landing tree (its session keeps its landing role), from a lease tree (a writer is never the master) and from a tree with no repository, since the marker lives in the common git dir. The session written is the full id the environment names when it names one, so the Stop event's id matches it exactly.
    """
    import wl_master

    if len(argv) != 2 or not wl_master.ME_RE.match(argv[1]):
        _die2(MASTER_SET_USAGE)
    me = argv[1]
    _identity_or_die(me, _die2)
    if len(me) < C.ME_MIN_LEN:
        _die2("bad prefix %r: a `<me>` is at least %d characters" % (me, C.ME_MIN_LEN))
    kind, tree = wl_master.own_tree(C.project_start())
    if kind == wl_master.NO_REPO:
        _die2("--master-set: no git repository above %s, so the master marker has no home" % tree)
    if kind == wl_master.LANDING_TREE:
        _die2(
            "--master-set: %s is the landing tree; its session keeps the landing role and the Stop hook "
            "already drives it. The development master is claimed from the main checkout." % tree
        )
    if kind == wl_master.LEASE:
        _die2(
            "--master-set: %s is a lease tree; a writer's session is never the master. "
            "The development master is claimed from the main checkout." % tree
        )
    sid = C.resolve_session_id()
    session = sid if sid and C.same_session(sid, me) else me
    rec, problem = wl_master.read_marker(tree)
    prev = rec["session"] if rec is not None else ""
    if rec is not None and C.same_session(prev, session):
        print("master: %s already (set %s by %s)" % (prev, rec.get("at", "?"), rec.get("how", "?")))
        return
    wl_master.write_marker(tree, session, "verb", prev=prev)
    print(
        "master: %s (was %s); the Stop hook now drives this session, and every other session's stop exits with no block"
        % (
            session,
            prev[:8] if prev else ("a defective marker: %s" % problem if problem else "none"),
        )
    )


def _reassign_cli(argv):
    """`--reassign <me> <phantom-prefix>`: take over a dead identity's work.

    THE REPAIR VERB for what the identity check cannot heal by refusing: items already written under a `<me>` that was never a session. The Stop hook's phantom backstop points here, and a backstop with no fix verb is a nag.

    THREE RULES, each one guarding a way this could become a weapon:

    * `<me>` faces the same identity check as every other verb, so work cannot be
      reassigned TO a fiction and make the problem worse.
    * `<phantom>` must have no `.lastevent-<prefix>.json` -- it must never have
      stopped. This is what stops --reassign becoming a way to steal a LIVE
      peer's items, which CLAUDE.md forbids in as many words (an item of another
      session is never ticked or removed).
    * OPEN items only. History is left exactly as it was:
      the phantom really did write those events, and a log that lies about that
      is worse than one that is untidy.

    Appends `reassign` events; nothing is ever rewritten. The log is append-only and fold-derived, which is what makes the lock-free design sound, and the fold arm that reads these events lives beside the events it interprets (wl_store._fold_events).
    """
    if len(argv) < 3:
        sys.stderr.write(M.CLI_REASSIGN_USAGE)
        sys.exit(2)
    me, phantom = argv[1], argv[2]
    if not C.PREFIX_RE.match(me) or not C.PREFIX_RE.match(phantom):
        sys.stderr.write(M.CLI_REASSIGN_USAGE)
        sys.exit(2)
    _identity_or_die(me, _die2)
    if C.same_session(me, phantom):
        _die2("%s is you; there is nothing to take over" % phantom)
    worklist = C.worklist_for(C.project_start())
    if worklist.with_suffix(".lastevent-%s.json" % phantom[:8]).exists():
        _die2(M.CLI_REASSIGN_ALIVE % (phantom, phantom))
    fold = S.load(worklist, sync=True)
    # AGE GATE, and without it the guarantee above is not delivered. The `.lastevent-` file is written exactly once, when the Stop hook first runs
    # for a session. A session that is mid-turn -- it has added items but has
    # not yet reached its first stop -- has no such file either, so the check above cannot tell it from a genuine phantom. Any session can read a peer's prefix out of `--list --open` output, and concurrent sessions in one tree are routine here, so without this a peer's OPEN items could be moved onto the caller WHILE that peer was actively working on them. The docstring and the refusal message both promise this cannot happen; this is the code that makes the promise true.
    #
    # Same threshold and same derivation as the advisory backstop (wl_checks.phantom_identities), deliberately: two different answers to "is this identity a phantom" is how the two drift apart. BOTH the writer and the owner, via the derivation shared with the backstop. Scanning `by` alone made this gate refuse every phantom in a store that had ever been compacted, because compact() rewrites the writer of the whole history to "compact" and keeps only the owner -- and the selection three statements below matches on `owner`. The two disagreed, so the repair verb reported "has written no events at all" about items it could see and would have moved.
    _first = ""
    for _who, (_n, _at0) in S.identity_activity(worklist).items():
        if _at0 and C.same_session(_who, phantom) and (not _first or _at0 < _first):
            _first = _at0
    _age = C.stamp_age_min(_first)
    if _age is None:
        # No events at all under that prefix: there is nothing to move, and saying "too young" would misdescribe it as a live peer.
        _die2(M.CLI_REASSIGN_EMPTY % (phantom, phantom))
    if _age < CK.PHANTOM_MIN:
        _die2(M.CLI_REASSIGN_YOUNG % (phantom, _age, CK.PHANTOM_MIN, phantom))
    stamp = C.stamp_now()
    moved_items = [
        rec["id"]
        for rec in fold.items
        if rec["state"] in (" ", "?", ">")
        and rec["owner"] is not None
        and C.same_session(rec["owner"], phantom)
    ]
    if moved_items:
        S.append_events(
            worklist,
            [
                {"ev": "reassign", "id": rid, "at": stamp, "by": me, "o": me, "from_o": phantom}
                for rid in moved_items
            ],
        )
    if not moved_items:
        print("nothing open under %s; the history stays as it is" % phantom)
        return
    print(M.CLI_REASSIGN_DONE % (phantom, me, ", ".join("#" + i for i in moved_items), me))


def _teammate_idle_cli():
    """Journal one TeammateIdle edge. Best effort, by design.

    The payload carries the COMMON hook fields (session_id, transcript_path, cwd, hook_event_name) plus agent_id/agent_type in subagent context. It does NOT carry the teammate's name, so the name is recovered from the sibling meta.json the harness wrote next to the transcript -- the same file `wl_liveness._teammate_meta` joins on, read from the other end.

    A record with NO name is still written, keyed by agent id. It costs one line and it is the only evidence available that this hook fires here AT ALL, which as of 2026-08-23 is unobserved for Agent-tool subagents. A feature that silently writes nothing when the event does not fire is indistinguishable from one that is working, which is the whole class of error this item exists to remove.
    """
    import wl_store as S

    raw = "" if sys.stdin.isatty() else sys.stdin.read()
    try:
        event = json.loads(raw) if raw.strip() else {}
    except ValueError:
        event = {}
    if not isinstance(event, dict):
        event = {}
    cwd = event.get("cwd") or os.getcwd()
    transcript = event.get("transcript_path") or ""
    # `teammate_name` FIRST, because that is what the event actually carries. Measured on a live probe 2026-08-23 rather than read off a doc page: the published hook reference documents no input schema for TeammateIdle at all, and the payload turned out to be cwd, hook_event_name, permission_mode, prompt_id, session_id, team_name, teammate_name, transcript_path -- no `agent_id`, and no `name`. The first cut of this function looked for `agent_id` and fell back to the transcript's sibling meta.json, so every
    # record landed with name=null and `idle_edge`, which joins on name, could
    # never match one. The journal fired correctly and was unusable, which is the failure mode that looks exactly like a hook that never fires.
    name = event.get("teammate_name") or None
    if name is None and transcript.endswith(".jsonl"):
        meta = pathlib.Path(transcript)
        meta = meta.with_name(meta.name[: -len(".jsonl")] + ".meta.json")
        try:
            info = json.loads(meta.read_text(encoding="utf-8", errors="replace"))
            name = info.get("name") if isinstance(info, dict) else None
        except (OSError, ValueError):
            name = None
    rec = {
        "at": time.time(),
        "name": name,
        "agent_id": event.get("agent_id"),
        "agent_type": event.get("agent_type"),
        "session": event.get("session_id"),
    }
    if name is None:
        # DIAGNOSTIC, and it earns its place. Measured 2026-08-23 on a live probe: TeammateIdle fires, but the payload arrived with no agent_id and no usable transcript_path, so the name could not be recovered and `idle_edge` -- which joins on name -- can never match the record. A record that cannot be joined is indistinguishable from a hook that never fired, which is the exact ambiguity this whole item exists to remove. Recording the payload's KEYS (never its values) makes the next occurrence self-diagnosing instead of another round of probing.
        rec["unjoinable_payload_keys"] = sorted(event)
    path = S.teammate_idle_path(C.worklist_for(C.project_start({"cwd": cwd})))
    path.parent.mkdir(parents=True, exist_ok=True)
    # One line, one write, O_APPEND. Atomic against concurrent teammates at this size, which is why this needs no lock -- unlike the event log, nothing here is read-modify-write.
    with path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(rec, sort_keys=True) + "\n")


RULE_USAGE = (
    "usage: --rule <me>\n"
    "       --rule <me> <check> <subject> <text...> [--until <ISO8601Z>]\n"
    "       --rule <me> --revoke <id> <reason...>\n"
)


def _vsuppressed_lines():
    """One line per (session, check key) the Stop hook SILENCED before appending a violation (agent/plans/PLAN-stop-hook-rulings-campaign.md section 3): a ruling or an unchanged subject. Silence needs a denominator, or a ruling could quietly mute a real signal and nothing would ever say so."""
    out = []
    try:
        wl = _local_worklist_path(_local_project_start())
        for path in sorted(wl.parent.glob(wl.stem + ".state-*.json")):
            try:
                doc = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            sup = doc.get("vsuppressed") if isinstance(doc, dict) else None
            if not isinstance(sup, dict):
                continue
            who = path.name.rsplit(".state-", 1)[-1][: -len(".json")]
            for key in sorted(sup):
                row = sup[key] if isinstance(sup[key], dict) else {}
                out.append(
                    "suppressed %s %s: %d by ruling, %d unchanged subject, last %s"
                    % (
                        who,
                        key,
                        int(row.get("ruled") or 0),
                        int(row.get("unchanged") or 0),
                        row.get("last") or "?",
                    )
                )
    except Exception as exc:
        out.append("suppression counts unreadable: %s" % exc)
    return out


def _rule_cli(argv):
    """`--rule`: record, revoke or list an operator ruling (agent/plans/PLAN-stop-hook-rulings-campaign.md section 2).

    The row goes to `agent/rulings/<me>.jsonl` and the `## Rulings (machine-checked)` block of RULES.md is re-rendered from the whole ledger under the same lock (wl_ruling.record). Every argument is validated before anything is written, so a refused call leaves both files as they were. The verb never commits; it prints the `git add` line.
    """
    import wl_ruling as RU

    if len(argv) < 2 or not C.PREFIX_RE.match(argv[1]):
        sys.stderr.write(RULE_USAGE)
        sys.exit(2)
    me = argv[1]
    _identity_or_die(me, _die2)
    root = C.project_root(C.project_start())
    rest = list(argv[2:])
    rows, problems = RU.read_ledger(RU.rulings_dir(root))
    if not rest:
        live = RU.live_rulings(rows)
        revoked = sum(1 for _r, rv in RU.fold(rows).values() if rv is not None)
        print(
            "operator rulings: %d live, %d revoked, %d malformed row(s)"
            % (len(live), revoked, len(problems))
        )
        for r in live:
            print(
                "  %s %s %s: %s (%s, %s%s)"
                % (
                    r["id"],
                    r["check"],
                    r["subject"],
                    r["text"],
                    r["by"],
                    r["at"],
                    ", until %s" % r["until"] if r.get("until") else "",
                )
            )
        for prob in problems:
            print("  MALFORMED %s" % prob)
        return
    if rest[0] == "--revoke":
        if len(rest) < 3:
            _die2(RULE_USAGE)
        target, reason = rest[1], " ".join(rest[2:])
        folded = RU.fold(rows)
        if target not in folded:
            _die2("--rule --revoke: no ruling with id %r in %s" % (target, RU.rulings_dir(root)))
        if folded[target][1] is not None:
            _die2("--rule --revoke: ruling %s is already revoked" % target)
        row = RU.revoke_row(me, target, reason)
    else:
        until = None
        if "--until" in rest:
            i = rest.index("--until")
            if i + 1 >= len(rest):
                _die2("--rule: --until needs an ISO8601Z instant")
            until = rest[i + 1]
            del rest[i : i + 2]
            if not RU.valid_until(until):
                _die2("--rule: --until %r is not a future ISO8601Z instant" % until)
        if len(rest) < 3:
            _die2(RULE_USAGE)
        check, subject, text = rest[0], rest[1], " ".join(rest[2:])
        if check not in RU.RULABLE_CHECKS:
            _die2(
                "--rule: %r is not a check that consults rulings; the ones that do: %s"
                % (check, ", ".join(sorted(RU.RULABLE_CHECKS)))
            )
        row = RU.rule_row(me, check, subject, text, until)
    why = RU.row_problem(row)
    if why:
        _die2("--rule: refused, the row would be malformed (%s)" % why)
    target_md = RU.record(root, me, row)
    ledger = RU.rulings_dir(root) / ("%s.jsonl" % RU.writer_slug(me))
    print(
        "%s #%s recorded in %s; %s re-rendered.\n  git add -- %s %s"
        % (
            "ruling" if row["ev"] == "rule" else "revocation",
            row["id"],
            ledger,
            target_md,
            ledger,
            target_md,
        )
    )


def _plan_record_gate():
    """`.ci/scripts/quality/check_plan_record.py` loaded as a module, for the RQ-DEPS repair the `--promote` verb shares with `check:ci-plan-record -- --update`. Resolved from THIS file's checkout, never from the project root, the stance the gate takes for its own library: a fixture root must not swap the repair out. Its directory goes on sys.path first, because the gate's `import _cipath` resolves from there."""
    import importlib.util

    folder = pathlib.Path(__file__).resolve().parents[3] / ".ci" / "scripts" / "quality"
    helper = pathlib.Path(__file__).resolve().parents[2] / "rediacc_hooks" / "syspath.py"
    hop_spec = importlib.util.spec_from_file_location("_rediacc_syspath", helper)
    if hop_spec is None or hop_spec.loader is None:
        raise ImportError("cannot load %s" % helper)
    syspath = importlib.util.module_from_spec(hop_spec)
    hop_spec.loader.exec_module(syspath)
    syspath.on_sys_path(folder)
    spec = importlib.util.spec_from_file_location(
        "_wl_check_plan_record", folder / "check_plan_record.py"
    )
    if spec is None or spec.loader is None:
        raise ImportError("cannot load %s" % (folder / "check_plan_record.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _promote_cli(argv):
    """`--promote <me> <plan> <note...>`: append a live, unfinished plan to `agent/plans/QUEUE.md` `## Promoted` (#dd9b7624, operator 2026-10-23).

    ONE WRITE, THE REPAIR'S PATH. The entry is appended last, then `check_plan_record.promoted_dep_order` (the RQ-DEPS repair `--update` runs) pulls every unfinished prerequisite in ahead of it, deepest first, and the progress block and the generated section are re-rendered, so the file that lands is one check:ci-plan-record accepts. The read is repeated just before the atomic write, as `retire_promoted` does, so a concurrent writer is never overwritten.

    Refused, with nothing written: a path that is not a live `agent/plans/PLAN-<slug>.md`, a moved stub, a finished plan (nothing left to order), a plan already Promoted, and an empty note (a Promoted entry carries who ordered it). The verb never commits; it ends with the `git add` line.
    """
    if len(argv) < 4 or not C.PREFIX_RE.match(argv[1]):
        sys.stderr.write(
            "usage: worklist.py --promote <me> <agent/plans/PLAN-<slug>.md | PLAN-<slug>.md> "
            "<note: who ordered it and why>\n"
        )
        sys.exit(2)
    me = argv[1]
    _identity_or_die(me, _die2)
    import wl_planqueue as PQ
    import wl_planrec as R

    arg = argv[2].strip().strip("`")
    rel = arg if "/" in arg else "agent/plans/%s" % arg
    note = " ".join(" ".join(argv[3:]).split())
    root = pathlib.Path(C.project_root(C.project_start()) or os.getcwd())

    def refuse(why):
        sys.stderr.write("--promote refused: %s; nothing was written\n" % why)
        sys.exit(1)

    if not re.fullmatch(r"agent/plans/PLAN-[A-Za-z0-9._-]+\.md", rel):
        refuse("%s is not a live agent/plans/PLAN-<slug>.md path" % rel)
    if not (root / rel).is_file():
        refuse("%s does not exist" % rel)
    if not note:
        refuse("a Promoted entry carries a note naming who ordered it")
    try:
        gate = _plan_record_gate()
        graph = gate.deps_graph(root)
    except Exception as exc:
        refuse("the plan dependency graph could not load (%s: %s)" % (type(exc).__name__, exc))
    info = graph.plans.get(rel)
    if info is None or info.stub:
        refuse("%s is a moved stub or not a tracked plan; promote the plan it moved to" % rel)
    if not gate.unfinished_why(root, graph, rel):
        refuse("%s is finished, so it has nothing left to order" % rel)
    path = root / PQ.QUEUE_REL
    for _attempt in range(2):
        try:
            got = path.read_text(encoding="utf-8")
        except OSError as exc:
            refuse("%s is unreadable: %s" % (PQ.QUEUE_REL, exc))
        have = {r: n for n, r in PQ.promoted_numbered(got)}
        if rel in have:
            refuse("%s is already Promoted entry %s" % (rel, have[rel]))
        try:
            new = PQ.with_promoted_entry(got, rel, note)
        except ValueError as exc:
            refuse(str(exc))
        new, said = gate.promoted_dep_order(root, new, graph)
        new = PQ.render(PQ.with_fresh_progress(root, new), PQ.live_plans(root))
        if path.read_text(encoding="utf-8") == got:
            R.write_atomic(path, new)
            num = {r: n for n, r in PQ.promoted_numbered(new)}.get(rel, "?")
            print("promoted %s as Promoted entry %s" % (rel, num))
            for line in said:
                print(line)
            print("  git add %s" % PQ.QUEUE_REL)
            return
    refuse("%s changed under both reads" % PQ.QUEUE_REL)


def hold_problems(text, resolve):
    """(refusal, warnings) for the `runner-hold:` tokens of a new item's text (operator ruling ASKED:2026-12-04, item #57610e77; the grammar is wl_writersnow.hold_tokens). A hold with no `until:` clause warns. A name one edit from a live target (`bnech`, wl_writersnow.near_target) is refused, since it would hold nothing. A clause the grammar does not know, or a `lease:` or `item:` clause the resolver cannot find (`resolve(kind, ref)` answering None, wl_writersnow.hold_resolver), is the refusal: that hold would never release. `commit:` and `box:` clauses are left to the stop, since a commit or a box may not exist yet."""
    import wl_writersnow as WN

    warnings: list[str] = []
    for target, clauses, _reason in WN.hold_tokens(text):
        meant = WN.near_target(target)
        if meant:
            return M.CLI_HOLD_NEAR_TARGET % (target, meant, meant), warnings
        if not clauses:
            warnings.append(M.CLI_HOLD_NO_UNTIL % target)
            continue
        for kind, ref in clauses:
            if kind == WN.UNTIL_UNKNOWN:
                return M.CLI_HOLD_UNKNOWN % (
                    ref,
                    "a clause the hold grammar does not know",
                ), warnings
            if kind in ("lease", "item"):
                verdict, why = resolve(kind, ref)
                if verdict is None:
                    return (
                        M.CLI_HOLD_UNKNOWN
                        % ("%s:%s" % (kind, ref), why or "a %s nothing knows" % kind),
                        warnings,
                    )
    return "", warnings


def _queue_set_cli(argv):
    """`--queue-set <me> [key=value ...] [--note "<text>" | -- <note...>]`: the one writer of `agent/plans/QUEUE.md` `## Settings`: `effort` (agent/plans/PLAN-simple-two-tree-loop.md B5) and `vm_legs` (`local|compare|github`, ruling R3 of agent/plans/PLAN-local-load-github-feed.md). `effort=off` is the pause level and is refused without a `pause: <why>` note, which is stored on the line (operator ruling ASKED:2026-12-04, item #57610e77).

    Every pair is validated BEFORE the file is touched, so one bad pair refuses the whole call and leaves the bytes as they were; the write is atomic; the verb never commits and ends by printing the `git add` line. With no pair it prints the effective settings, where each value came from, and the problems found.
    """
    if len(argv) < 2 or not C.PREFIX_RE.match(argv[1]):
        sys.stderr.write(M.CLI_QUEUE_SET_USAGE)
        sys.exit(2)
    me = argv[1]
    _identity_or_die(me, _die2)
    import wl_planqueue as PQ
    import wl_planrec as R

    pairs: dict[str, str] = {}
    note = None
    rest = list(argv[2:])
    while rest:
        arg = rest.pop(0)
        if arg == "--":
            # Everything after a bare `--` is the note: `effort=off -- pause: <why>`.
            if note is not None or not rest:
                sys.stderr.write(
                    M.CLI_QUEUE_SET_REFUSED % "`--` takes the note's text, once, and no --note"
                )
                sys.exit(2)
            note, rest = " ".join(rest), []
        elif arg == "--note":
            if not rest or note is not None:
                sys.stderr.write(M.CLI_QUEUE_SET_REFUSED % "--note needs its text, once")
                sys.exit(2)
            note = rest.pop(0)
        elif "=" in arg and not arg.startswith("-"):
            key, _eq, value = arg.partition("=")
            if key in pairs:
                sys.stderr.write(M.CLI_QUEUE_SET_REFUSED % ("%s is given twice" % key))
                sys.exit(2)
            pairs[key] = value
        else:
            sys.stderr.write(M.CLI_QUEUE_SET_REFUSED % ("%r is not key=value" % arg))
            sys.exit(2)
    root = pathlib.Path(C.project_root(C.project_start()) or os.getcwd())
    path = root / PQ.QUEUE_REL
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        text = None
        if pairs or path.exists():
            sys.stderr.write(
                M.CLI_QUEUE_SET_REFUSED % ("%s is unreadable: %s" % (PQ.QUEUE_REL, exc))
            )
            sys.exit(2)
    if not pairs and note is None:
        _print_resolved(PQ, root, text or "")
        return
    if not pairs:
        sys.stderr.write(M.CLI_QUEUE_SET_REFUSED % "--note needs at least one key=value")
        sys.exit(2)
    if pairs.get(PQ.EFFORT_KEY, "").strip() == PQ.wl_effort.OFF_LEVEL and not (
        PQ.wl_effort.pause_note(note)
    ):
        sys.stderr.write(M.CLI_QUEUE_SET_REFUSED % (M.CLI_QUEUE_SET_OFF_NEEDS_PAUSE % me))
        sys.exit(2)
    try:
        new = PQ.set_settings(text or "", pairs, note)
    except ValueError as exc:
        sys.stderr.write(M.CLI_QUEUE_SET_REFUSED % exc)
        sys.exit(2)
    # Found before QUEUE.md is touched, so a checkout whose common dir git cannot name refuses the call with the bytes as they were.
    marker = _stop_off_marker_path(root)
    if new != text:
        R.write_atomic(path, new)
        _refresh_inflight(C.resolve_session_id() or me)
    _stop_off_marker_sync(marker, new, me)
    _print_resolved(PQ, root, new)
    print("git add %s" % PQ.QUEUE_REL)


# The off line exactly as the Stop hook's `_effort_off` (worklist.py) reads it; the two must hash the same text.
_STOP_OFF_LINE = re.compile(r"(?m)^effort:\s*off\b[^\r\n]*")
STOP_OFF_MARKER = "rediacc-stop-off.json"


def _stop_off_marker_path(root):
    """`<git-common-dir>/rediacc-stop-off.json` for the checkout at `root`; exits 2 when git cannot name the common dir."""
    try:
        done = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "--path-format=absolute", "--git-common-dir"],
            capture_output=True,
            text=True,
            timeout=20,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        sys.stderr.write(
            M.CLI_QUEUE_SET_REFUSED % ("git rev-parse --git-common-dir did not run: %s" % exc)
        )
        sys.exit(2)
    common = done.stdout.strip()
    if done.returncode != 0 or not common:
        sys.stderr.write(
            M.CLI_QUEUE_SET_REFUSED
            % ("git rev-parse --git-common-dir failed in %s: %s" % (root, done.stderr.strip()))
        )
        sys.exit(2)
    return pathlib.Path(common) / STOP_OFF_MARKER


def _stop_off_marker_sync(marker, text, me):
    """Make the Stop hook's off marker agree with the QUEUE.md `text` this verb just wrote (operator ruling 2026-12-09 on review finding 631de287.1): an off line gets a marker holding its sha256, the UTC time and the writing session's prefix; any other level removes the marker. The hook's `_effort_off` honours an off line only when the marker matches it, so a line typed by hand runs every check. A marker that cannot be written or removed exits 1 with the reason, since QUEUE.md and the hook would then disagree."""
    line = _STOP_OFF_LINE.search(text)
    try:
        if line is None:
            marker.unlink(missing_ok=True)
            return
        body = {
            "line_sha256": hashlib.sha256(line.group(0).encode("utf-8")).hexdigest(),
            "written": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "session": me,
        }
        tmp = marker.with_name(".%s.%d.tmp" % (marker.name, os.getpid()))
        tmp.write_text(json.dumps(body, sort_keys=True) + "\n", encoding="utf-8")
        os.replace(tmp, marker)
    except OSError as exc:
        sys.stderr.write(
            "worklist.py --queue-set: QUEUE.md is written but the Stop hook's off marker %s "
            "could not be updated (%s); run the same --queue-set again.\n" % (marker, exc)
        )
        sys.exit(1)


def _writers_now_start_cli(argv):
    """`--writers-now-start <me> <survey-path>`: record the start of a /r-writers round (agent/plans/PLAN-writers-now-cadence.md WN1, WN3). Writes this session's self-review seeds since its previous round to `<survey stem>-seeds.md`, appends one row to agent/ledgers/writers-now-rounds.jsonl, and prints the round id and the seeds path. Never commits: the ledger is a record the lead commits with the round's tick batch."""
    if len(argv) != 3 or not C.PREFIX_RE.match(argv[1]):
        sys.stderr.write(M.CLI_WRITERS_NOW_USAGE)
        sys.exit(2)
    me, survey = argv[1], argv[2]
    _identity_or_die(me, _die2)
    import wl_writersnow as WN

    start = C.project_start()
    root = pathlib.Path(C.project_root(start) or os.getcwd())
    items = S.load(C.worklist_for(start), sync=False).items
    # Recorded absolute, so the Stop hook's survey check reads the same file whatever its working directory.
    survey = str(pathlib.Path(survey).absolute())
    try:
        row, _text = WN.start_round(
            root,
            me,
            survey,
            C.utcnow(),
            items,
            WN.gather_reviews(root),
            lambda since: WN.gather_reports(start, me, since),
        )
    except WN.CopiedSurveyError as exc:
        _die2(str(exc))
    print(M.CLI_WRITERS_NOW_STARTED % {"round": row["round"], "at": row["at"], "survey": survey})
    print(M.CLI_WRITERS_NOW_SEEDS % {"n": row["seed_count"], "path": row["seeds"]})
    print("ledger: %s" % WN.LEDGER_REL)


def _survey_live_ids(worklist, me) -> set[str]:
    """The ids of the background tasks the last Stop event of this session listed as running: the live workers a `runner:<target>` item is read against. An unreadable event gives none, and a runner item then staffs its target only while it moved in the last `wl_writersnow.RUNNER_RECENT_MIN` minutes."""
    try:
        ev = json.loads(
            worklist.with_suffix(".lastevent-%s.json" % me[:8]).read_text(encoding="utf-8")
        )
        return {
            str(b.get("id") or "")
            for b in (ev.get("background_tasks") or [])
            if isinstance(b, dict) and b.get("status") == "running"
        }
    except (OSError, ValueError, AttributeError):
        return set()


def _survey_plans(root, words):
    """The Promoted plan rels whose file name holds one of `words` (case-insensitive), or None for every Promoted plan when no word is given. A QUEUE.md that cannot be read raises OSError: an empty list would compile a round over no plan and record it, which clears `writers-now-due` for the window (review dd8ff8db.2); the verb's compile guard turns the error into exit 1 with no round."""
    if not words:
        return None
    import wl_planqueue as PQ

    text = (pathlib.Path(root) / PQ.QUEUE_REL).read_text(encoding="utf-8")
    low = [w.lower() for w in words]
    return [
        rel for rel in PQ.entries(text)[0] if any(w in rel.rsplit("/", 1)[-1].lower() for w in low)
    ]


def _survey_unsure_path(survey) -> pathlib.Path:
    """`<survey stem>-unsure.jsonl` beside the survey: the judge's input and `--survey-judge`'s key source."""
    p = pathlib.Path(survey)
    return p.with_name(p.stem + "-unsure.jsonl")


def _survey_unsure_rows(sv, model, rejudge=False) -> list[dict]:
    """One dict per row the judge is asked about: every unjudged UNSURE box and seed, and with `rejudge` (the skip cap) every box and seed a cached judgment answered. Each carries the ledger key, the box block, the candidate classes and the failing check."""
    out = []
    for r in model.rows:
        if r.cls != sv.UNSURE and not (rejudge and r.judged):
            continue
        plan, sig, block, binding = sv.judgment_key(r)
        out.append(
            {
                "plan": plan,
                "sig": sig,
                "block": block,
                "binding": binding,
                "id": r.id,
                "rule": r.rule,
                "candidates": list(r.candidates),
                "check": r.check,
                "judged": r.cls if r.judged else "",
                "text": r.block,
            }
        )
    for s in model.seeds:
        if s.cls != sv.UNSURE and not (rejudge and s.judged):
            continue
        plan, sig, block, binding = sv.judgment_key(s)
        out.append(
            {
                "plan": plan,
                "sig": sig,
                "block": block,
                "binding": binding,
                "id": s.id,
                "rule": "seed-%s" % s.kind,
                "candidates": [],
                "check": "a free-text %s seed (%s) that names no box" % (s.kind, s.ref),
                "judged": s.cls if s.judged else "",
                "text": s.text,
            }
        )
    return out


def _survey_round_pins(model, root) -> dict:
    """`wl_writersnow.round_pins` of every cluster of the round, held or free: the migration number each takes and the commands, routes and tables two clusters share, read from the clusters' files and their boxes' text."""
    import wl_writersnow as WN

    by_key = {(r.plan, r.sig): r for r in model.rows}
    every = (*model.clusters, *model.held)
    texts = {
        c.id: "\n".join(
            by_key[(plan, sig)].block for plan, sig, _id in c.boxes if (plan, sig) in by_key
        )
        for c in every
    }
    return WN.round_pins({c.id: c.files for c in every}, texts, root or ".")


def _survey_armed_drafts(sv, model, armed_dir, root=None, pins=None) -> int:
    """Write one brief draft per held cluster to `<armed_dir>/<first blocker sig>.md`, the path `render` names in the `## Armed` table and `--arm-from-survey` copies into the armed brief. Each draft carries a `Pins:` line (`wl_writersnow.pins_line`, from the round's pins `pins`, `_survey_round_pins` when None): the names two clusters share and the migration number the cluster alone takes in each numbered folder it touches, above any an unlanded lease holds and distinct across the round's clusters, and room for the shared names the lead adds. Returns how many were written."""
    held = list(model.held)
    if not held:
        return 0
    by_key = {(r.plan, r.sig): r for r in model.rows}
    armed_dir.mkdir(parents=True, exist_ok=True)
    import wl_writersnow as WN

    if pins is None:
        pins = _survey_round_pins(model, root)
    for c in held:
        lines = [
            "Held cluster %s of %s, compiled by wl_survey: start it once every blocker below has closed."
            % (c.id, ", ".join(c.plans)),
            WN.pins_line(
                (pins.get(c.id) or {}).get("migrations", ()),
                (pins.get(c.id) or {}).get("shared", ()),
            ),
            "",
            "Blockers:",
        ]
        lines += [
            "- %s (%s, %s)" % (sv.box_token(b.plan, b.sig), b.id or "box", b.cls or "open")
            for b in c.blockers
        ]
        lines += ["", "Boxes:"]
        for plan, sig, bid in c.boxes:
            row = by_key.get((plan, sig))
            lines.append("- %s#%s %s" % (plan, sig, bid))
            if row is not None:
                lines.append("")
                lines.extend("    " + ln for ln in row.block.splitlines())
                lines.append("")
        (armed_dir / ("%s.md" % c.blockers[0].sig)).write_text(
            "\n".join(lines).rstrip("\n") + "\n", encoding="utf-8"
        )
    return len(held)


def _writers_now_survey_cli(argv):
    """`--writers-now-survey <me> <survey-path> [--dry-run] [<plan word> ...]`: compile the round's survey (`wl_survey.compile_survey`, operator ruling ASKED:2026-12-04T05:47Z) and record the round. It subsumes `--writers-now-start`: the seeds and ready files are written beside the survey and one row is appended to agent/ledgers/writers-now-rounds.jsonl, carrying the compiler's `compiled`, `skip`, `state_sig` and `same_as` (`wl_writersnow.round_fields`). A round whose compiled state equals the previous counting round's, with nothing free to staff and no unjudged UNSURE row, is recorded as a skip round: no agent reads anything.

    The UNSURE rows (box block, candidate classes, failing check) go to `<survey stem>-unsure.jsonl` and are printed for the judge; `--survey-judge` appends the answers, and a second run onto the SAME survey path is the round's final write, reading the seeds of the same window. `--dry-run` writes the survey and the UNSURE file, no armed brief draft, and records nothing. Never commits."""
    args = list(argv[1:])
    dry = "--dry-run" in args
    args = [a for a in args if a != "--dry-run"]
    if len(args) < 2 or not C.PREFIX_RE.match(args[0]) or any(a.startswith("-") for a in args[1:]):
        sys.stderr.write(M.CLI_WRITERS_NOW_SURVEY_USAGE)
        sys.exit(2)
    me, survey, words = args[0], args[1], args[2:]
    _identity_or_die(me, _die2)
    import wl_survey as SV
    import wl_writersnow as WN

    start = C.project_start()
    root = pathlib.Path(C.project_root(start) or os.getcwd())
    worklist = C.worklist_for(start)
    items = S.load(worklist, sync=False).items
    # Recorded absolute, so the Stop hook's survey check reads the same file whatever its working directory.
    survey = str(pathlib.Path(survey).absolute())
    now = C.utcnow()
    rows = WN.read_rounds(root)
    # A RERUN ONTO THE SAME PATH IS THE SAME ROUND. The first run lists the UNSURE rows and the second, after the judgments, is the final write; read from the first run's start, the second would find no seed and the survey would lose the round's seeds table. So the seed window starts at the round before the trailing rows of this path.
    earlier = list(rows)
    while True:
        last = WN.last_round(earlier, me)
        if last is None or str(last.get("survey")) != survey:
            break
        earlier.remove(last)
    rerun = len(earlier) != len(rows)
    since = WN.window_start(earlier, me, now)
    reviews = WN.gather_reviews(root)
    try:
        seeds = WN.collect_seeds(items, reviews, WN.gather_reports(start, me, since), me, since)
        ready = WN.promoted_ready(root, items, me, _survey_live_ids(worklist, me))
        model = SV.compile_survey(
            root,
            session=me,
            items=items,
            ready=ready,
            seeds=seeds,
            now=now,
            live_ids=_survey_live_ids(worklist, me),
            plans=_survey_plans(root, words),
        )
    except Exception as exc:
        sys.stderr.write(
            M.CLI_WRITERS_NOW_SURVEY_FAILED % {"err": "%s: %s" % (type(exc).__name__, exc)}
        )
        sys.exit(1)
    fields = WN.round_fields(root, me, model.state_sig, now, quiet=model.quiet, rows=rows)
    # THE SKIP CAP (SKIP_CAP consecutive skips, about three hours): the state is still the previous round's and still quiet, yet `round_fields` refuses another skip, so this round is a normal one and every cached judgment is put to the judge once more.
    mine = [
        r
        for r in rows
        if C.same_session(str(r["session"]), me) or C.owned_by_me(str(r["session"]), me)
    ]
    capped = (
        not fields["skip"]
        and model.quiet
        and WN.skip_run(mine) >= WN.SKIP_CAP
        and mine[-1].get("state_sig") == model.state_sig
    )
    path = pathlib.Path(survey)
    armed_dir = path.with_name(path.stem + "-armed")
    path.parent.mkdir(parents=True, exist_ok=True)
    # The armed brief drafts belong to a recorded round: a dry run writes the survey and the UNSURE file and nothing else (review dd8ff8db.1).
    drafts = 0
    path.write_text(SV.render(model, armed_dir=str(armed_dir)), encoding="utf-8")
    SV.write_facts(model, path, dry, now)
    unsure = _survey_unsure_rows(SV, model, rejudge=capped)
    unsure_path = _survey_unsure_path(survey)
    unsure_path.write_text(
        "".join(json.dumps(u, sort_keys=True) + "\n" for u in unsure), encoding="utf-8"
    )
    if dry:
        print(M.CLI_WRITERS_NOW_SURVEY_DRY % {"survey": survey})
    else:
        try:
            row, _text = WN.start_round(
                root,
                me,
                survey,
                now,
                items,
                reviews,
                lambda since_: WN.gather_reports(start, me, since_),
                verdict=lambda: ready,
                compiled=fields,
                # A rerun's own window starts at the first run of this round; the seeds file and the row's seed_count take the seeds the survey was compiled from (review dd8ff8db.3).
                seeds_since=(seeds, since) if rerun else None,
            )
        except WN.CopiedSurveyError as exc:
            _die2(str(exc))
        # THE ROUND'S PINS are written before any writer starts: the file beside the survey names, per cluster, its migration number and the commands, routes and tables it shares, for every brief to quote.
        pins = _survey_round_pins(model, root)
        pins_path = path.with_name(path.stem + "-pins.json")
        WN.write_pins(pins_path, pins)
        print("pins: %d cluster(s) pinned in %s" % (len(pins), pins_path))
        drafts = _survey_armed_drafts(SV, model, armed_dir, root, pins)
        if fields["skip"]:
            print(
                M.CLI_WRITERS_NOW_SURVEY_SKIP
                % {
                    "round": row["round"],
                    "at": row["at"],
                    "same": fields["same_as"],
                    "survey": survey,
                }
            )
        else:
            print(
                M.CLI_WRITERS_NOW_STARTED
                % {"round": row["round"], "at": row["at"], "survey": survey}
            )
        print(
            M.CLI_WRITERS_NOW_SURVEY_FILES
            % {
                "n": len(seeds),
                "seeds": row["seeds"],
                "ready": row["ready"],
                "ledger": WN.LEDGER_REL,
            }
        )
    print("state_sig: %s" % model.state_sig)
    print(
        M.CLI_WRITERS_NOW_SURVEY_COUNTS
        % {
            "boxes": len(model.rows),
            "totals": ", ".join("%s %d" % kv for kv in model.totals.items()) or "none",
            "clusters": len(model.clusters),
            "free": " ".join(model.free) or "none",
            "held": len(model.held),
            "drafts": drafts,
            "unstaffed": " ".join(
                t for t, v in model.targets.items() if v["startable"] and v["state"] == "unstaffed"
            )
            or "none",
        }
    )
    if capped:
        print(M.CLI_WRITERS_NOW_SURVEY_CAPPED % {"cap": WN.SKIP_CAP})
    if not unsure:
        print(M.CLI_WRITERS_NOW_SURVEY_NO_UNSURE)
        return
    print(
        M.CLI_WRITERS_NOW_SURVEY_UNSURE
        % {
            "n": len(unsure),
            "path": unsure_path,
            "who": me[:8],
            "survey": survey,
            "classes": ", ".join(SV.JUDGED_CLASSES),
        }
    )
    for u in unsure[:CLI_SURVEY_UNSURE_SHOWN]:
        print(
            "  - %s %s %s [%s] candidates: %s; failing check: %s"
            % (
                u["plan"],
                u["sig"],
                u["id"] or "-",
                u["rule"] if not u["judged"] else "%s, judged %s" % (u["rule"], u["judged"]),
                ", ".join(u["candidates"]) or "any class",
                " ".join(str(u["check"]).split())[:160],
            )
        )
    if len(unsure) > CLI_SURVEY_UNSURE_SHOWN:
        print(
            M.CLI_WRITERS_NOW_SURVEY_MORE
            % {"n": len(unsure) - CLI_SURVEY_UNSURE_SHOWN, "path": unsure_path}
        )


# How many UNSURE rows `--writers-now-survey` prints; the rest are counted and all of them are in the UNSURE file.
CLI_SURVEY_UNSURE_SHOWN = 40


def _survey_judge_cli(argv):
    """`--survey-judge <me> <unsure-file> <plan> <sig> <class> <evidence...>` or `--survey-judge <me> <unsure-file> --from <answers.jsonl>`: append judgments to agent/ledgers/survey-judgments.jsonl (`wl_survey.append_judgment`). The key of each answer (plan, sig, block hash, binding state) is read from the UNSURE file `--writers-now-survey` wrote, so no answer is recorded for a row the compiler did not ask about, and a box that changed since has a new key and is asked again. Every answer is validated before any is written. The compiler replays the answers on its next run; rerunning `--writers-now-survey` onto the same survey path is the round's final write. Never commits."""
    if len(argv) < 5 or not C.PREFIX_RE.match(argv[1]):
        sys.stderr.write(M.CLI_SURVEY_JUDGE_USAGE)
        sys.exit(2)
    me, unsure_file = argv[1], argv[2]
    _identity_or_die(me, _die2)
    import wl_survey as SV

    root = pathlib.Path(C.project_root(C.project_start()) or os.getcwd())
    if argv[3] == "--from":
        if len(argv) != 5:
            sys.stderr.write(M.CLI_SURVEY_JUDGE_USAGE)
            sys.exit(2)
        answers = []
        try:
            lines = pathlib.Path(argv[4]).read_text(encoding="utf-8").splitlines()
        except OSError as exc:
            _die2("REFUSED: the answers file %s cannot be read (%s)" % (argv[4], exc))
        for n, line in enumerate(lines, 1):
            if not line.strip():
                continue
            try:
                got = json.loads(line)
            except ValueError:
                got = None
            if not isinstance(got, dict):
                _die2("REFUSED: %s line %d is not a JSON object" % (argv[4], n))
            answers.append(
                tuple(str(got.get(k) or "") for k in ("plan", "sig", "class", "evidence"))
            )
    else:
        if len(argv) < 7:
            sys.stderr.write(M.CLI_SURVEY_JUDGE_USAGE)
            sys.exit(2)
        answers = [(argv[3], argv[4], argv[5], " ".join(argv[6:]))]
    asked: dict[tuple[str, str], dict] = {}
    try:
        for line in pathlib.Path(unsure_file).read_text(encoding="utf-8").splitlines():
            got = json.loads(line)
            asked[(str(got["plan"]), str(got["sig"]))] = got
    except (OSError, ValueError, KeyError, TypeError) as exc:
        _die2(
            "REFUSED: the UNSURE file %s cannot be read (%s: %s); it is the `<survey stem>-unsure.jsonl` that --writers-now-survey writes"
            % (unsure_file, type(exc).__name__, exc)
        )
    at = C.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
    planned = []
    for plan, sig, cls, evidence in answers:
        ask = asked.get((plan.rsplit("/", 1)[-1], sig))
        if ask is None:
            _die2(
                "REFUSED: %s %s is not a row of %s; the compiler asks only about the rows it lists"
                % (plan, sig, unsure_file)
            )
        if cls not in SV.JUDGED_CLASSES:
            _die2(
                "REFUSED: %s %s: %r is not a judged class (UNSURE is the question, not an answer); one of: %s"
                % (plan, sig, cls, ", ".join(SV.JUDGED_CLASSES))
            )
        if len(evidence.strip()) < CLI_SURVEY_EVIDENCE_MIN:
            _die2(
                "REFUSED: %s %s: the evidence is under %d characters; name the file, line or command that decides the class"
                % (plan, sig, CLI_SURVEY_EVIDENCE_MIN)
            )
        planned.append(
            {
                "plan": ask["plan"],
                "sig": ask["sig"],
                "block": str(ask.get("block") or ""),
                "binding": str(ask.get("binding") or ""),
                "class": cls,
                "evidence": evidence.strip(),
                "by": me[:8],
                "at": at,
            }
        )
    for row in planned:
        SV.append_judgment(root, row)
    left = len(asked) - len({(r["plan"], r["sig"]) for r in planned})
    print(
        M.CLI_SURVEY_JUDGED
        % {
            "n": len(planned),
            "ledger": SV.LEDGER_REL,
            "left": left,
            "file": unsure_file,
            "who": me[:8],
        }
    )


# The shortest evidence `--survey-judge` records: a judgment is replayed until the box changes, so it names what decided it.
CLI_SURVEY_EVIDENCE_MIN = 12


CLI_ARMED_USAGE = """usage:
  worklist.py --arm <me> <id> --when <token> [--when <token> ...] (--run agent/<me8>/armed/<id>.md | --run-cmd "<line>") [--lease <lease-id>] [--expires +<hours>]
  worklist.py --disarm <me> <id> --why <text>
  worklist.py --armed-start <me> <id>
  worklist.py --armed-list <me>
  worklist.py --arm-from-survey <me> <survey.md>
tokens (AND-combined): NOT-BEFORE:<ISO8601Z> REPORTED:<agent-id>|#<item> EXIT:<task-id> CI-QUICK:done|verified VM-CHECK:done|verified BENCH:deployed PUSHED:head NEEDS:<value> DEFER-CLOSED:#<id> TICKED:#<id> BOX:<plan-path>#<sig8>
"""


def _armed_world(root, worklist, fold, me):
    """The arm-time view `wl_armed.parse_when` validates against: the store, the last Stop event's running task ids and this session's agent metas, each with the reason it could not be read."""
    import wl_armed as A

    world = A.ArmWorld(root=pathlib.Path(root), now=C.utcnow(), by_id=dict(fold.by_id))
    try:
        ev = json.loads(
            worklist.with_suffix(".lastevent-%s.json" % me[:8]).read_text(encoding="utf-8")
        )
        world.running = {
            str(b.get("id") or "")
            for b in (ev.get("background_tasks") or [])
            if isinstance(b, dict) and b.get("status") == "running"
        }
    except (OSError, ValueError, AttributeError) as exc:
        world.running_why = "%s: %s" % (type(exc).__name__, exc)
    try:
        import wl_roster

        sid = C.resolve_session_id() or me
        sub = wl_roster.session_subagents_dir(str(C.project_start()), sid)
        if sub is None:
            world.agents_why = "the subagents directory of session %s cannot be located" % sid[:8]
        else:
            world.agents = set(wl_roster.load_metas(sub))
    except Exception as exc:
        world.agents_why = "%s: %s" % (type(exc).__name__, exc)
    return world


def _armed_item(fold, item_id, me, die: Callable[[str], NoReturn]):
    """The record `item_id` names, refused when absent or another session's."""
    rec = fold.by_id.get(item_id)
    if rec is None:
        die("no item #%s (worklist.py --list shows ids)" % item_id)
    if rec.get("owner") is not None and not C.owned_by_me(
        rec["owner"], C.resolve_session_id() or me
    ):
        die("#%s is owned by %s; never arm another session's tracking" % (item_id, rec["owner"]))
    return rec


def _tracked(root, rel):
    """True when git tracks `rel` in the checkout at `root`."""
    import wl_armed as A

    rc, _out = A._git(root, "ls-files", "--error-unmatch", "--", rel)
    return rc == 0


def _arm_one(
    worklist, root, fold, me, rec, tokens, run, cmd, lease, expires, die: Callable[[str], NoReturn]
):
    """Validate one arm against Design 2 and 7, append its `arm` event and print what was armed. Every refusal goes through `die` before anything is written."""
    import wl_armed as A

    item_id = rec["id"]
    if rec.get("origin") != "cli":
        die(
            "#%s is a markdown-inbox item; an arm rides the store's `add` through compaction, so "
            "arm a CLI item (--add)" % item_id
        )
    if rec.get("state") not in (" ", "?", ">"):
        die(
            "#%s is [%s]; only an open, deferred or leased item can be armed"
            % (item_id, rec["state"])
        )
    if rec.get("state") == ">" and rec.get("worker") == "queue":
        die(
            "#%s is leased worker:queue, which already waits on a live plan; release it first:\n"
            "    .claude/hooks/stop/worklist.py --lease %s %s release" % (item_id, me, item_id)
        )
    cur = A.live_arm(rec)
    if cur is not None:
        die(
            "#%s already carries a live arm (aid %s, %s); one live arm per item. Disarm it first:\n"
            "    .claude/hooks/stop/worklist.py --disarm %s %s --why <text>"
            % (item_id, cur["aid"], cur.get("verdict") or "armed", me, item_id)
        )
    if bool(run) == bool(cmd):
        die("an arm needs exactly one of --run <brief> and --run-cmd <line>")
    world = _armed_world(root, worklist, fold, me)
    try:
        when = A.parse_when(tokens, world)
    except A.TokenError as exc:
        die("REFUSED: %s" % exc)
    me8 = S.agent_session_slug(me)
    sha = ""
    if run:
        want = A.brief_rel(me8, item_id)
        if run.lstrip("./") != want:
            die("--run must name the item's brief path %s, not %s" % (want, run))
        path = pathlib.Path(root) / want
        try:
            sha = A.brief_sha(path)
        except OSError as exc:
            die("--run %s cannot be read (%s); write the brief first" % (want, exc))
        run = want
    if lease:
        if not A.LEASE_ID_RE.match(lease):
            die("--lease %r is not a lease id" % lease)
        dirs = C._git_dirs(pathlib.Path(root))
        if dirs is None:
            # Fail closed: a hold cannot be ruled out when the git dirs do not resolve.
            die(
                "--lease %s cannot be checked for a `.hold` record: the git dirs do not resolve"
                % lease
            )
        import wl_worktrees as WT

        if lease in WT.read_holds(dirs[1]):
            die(
                "lease %s carries a `.hold` record; the arm replaces it, so lift the hold first:\n"
                "    ./run.sh worktree unhold %s" % (lease, lease)
            )
    now = world.now
    exp = A.default_expiry(now, when)
    if expires:
        m = re.fullmatch(r"\+(\d{1,3})", expires)
        if not m or not 1 <= int(m.group(1)) <= A.MAX_EXPIRY_H:
            die("--expires %r is not +<hours> between +1 and +%d" % (expires, A.MAX_EXPIRY_H))
        exp = now + datetime.timedelta(hours=int(m.group(1)))
        latest = max(
            (
                inst
                for inst in (
                    A.parse_instant(t.split(":", 1)[1]) for t in when if t.startswith("NOT-BEFORE:")
                )
                if inst is not None
            ),
            default=None,
        )
        if latest is not None and exp <= latest:
            die(
                "--expires %s ends at or before NOT-BEFORE %s; the arm could never fire"
                % (expires, A.stamp(latest))
            )
    aid = S.arm_item(
        worklist,
        me,
        item_id,
        when,
        run=run,
        cmd=cmd,
        sha=sha,
        lease=lease,
        exp=A.stamp(exp),
        at=A.stamp(now),
    )
    print(
        "armed #%s (aid %s) on %s; expires %s; runs %s"
        % (item_id, aid, " AND ".join(when), A.stamp(exp), run or repr(cmd))
    )
    if run and not _tracked(root, run):
        print(
            "the brief is untracked; commit it so the arm's sha is checkable at HEAD:\n"
            "    git add -- %s\n    git commit -F <msg> -- %s" % (run, run)
        )
    return aid


def _armed_cli(argv):
    """`--arm`, `--disarm`, `--armed-start`, `--armed-list`, `--arm-from-survey` (agent/plans/PLAN-armed-actions.md Design 7, 9). Every write goes through the store's append-only events; every refusal exits non-zero before anything is written."""
    import wl_armed as A

    def die(msg) -> NoReturn:
        print(msg, file=sys.stderr)
        sys.exit(1)

    verb = argv[0]
    if len(argv) < 2 or not C.PREFIX_RE.match(argv[1]):
        sys.stderr.write(CLI_ARMED_USAGE)
        sys.exit(2)
    me = argv[1]
    if "wl_defersettle" not in _BROKEN and me == DS.ACTOR:
        die(M.CLI_RESERVED_ACTOR % me)
    _identity_or_die(me, die)
    start = C.project_start()
    worklist = C.worklist_for(start)
    root = C.project_root(start)
    fold = S.load(worklist, sync=True)
    sid = C.resolve_session_id() or me

    if verb == "--armed-list":
        if len(argv) != 2:
            sys.stderr.write(CLI_ARMED_USAGE)
            sys.exit(2)
        rows = A.session_arms(fold.items, sid)
        if not rows:
            print("no live arms for %s" % me)
            return
        for held_rec, held_arm in rows:
            print(
                "#%s aid=%s %s when=%s %s exp=%s%s"
                % (
                    held_rec["id"],
                    held_arm["aid"],
                    held_arm.get("verdict") or A.ARMED,
                    " AND ".join(held_arm.get("when") or []),
                    ("run=%s" % held_arm["run"])
                    if held_arm.get("run")
                    else ("cmd=%r" % held_arm.get("cmd")),
                    held_arm.get("exp"),
                    (" lease=%s" % held_arm["lease"]) if held_arm.get("lease") else "",
                )
            )
        return

    if verb == "--arm-from-survey":
        if len(argv) != 3:
            sys.stderr.write(CLI_ARMED_USAGE)
            sys.exit(2)
        try:
            text = pathlib.Path(argv[2]).read_text(encoding="utf-8")
        except OSError as exc:
            die("the survey %s cannot be read (%s)" % (argv[2], exc))
        entries, problems = A.survey_rows(text)
        if problems:
            die("REFUSED: %s" % "; ".join(problems))
        # EVERY ROW IS PARSED AND ITS DRAFT READ BEFORE ANY IS WRITTEN, so a bad row there leaves nothing behind. A write failure partway through the loop below (disk, a refusal in _arm_one) leaves the earlier rows armed, and a re-run adds them again.
        world = _armed_world(root, worklist, fold, me)
        planned: list[tuple[dict, list[str], str]] = []
        for entry in entries:
            try:
                when = A.parse_when(A.trigger_tokens(entry["trigger"]), world)
            except A.TokenError as exc:
                die("REFUSED: row %r: %s" % (entry["blocker"], exc))
            draft = pathlib.Path(entry["draft"])
            # A draft is copied into a brief that is then committed, so it must sit beside the survey (where writers-now writes them) or inside the repo: an arbitrary path in a survey row is refused.
            real_draft = draft.resolve()
            if not any(
                real_draft.is_relative_to(base.resolve())
                for base in (pathlib.Path(argv[2]).resolve().parent, pathlib.Path(root))
            ):
                die(
                    "REFUSED: row %r: the brief draft %s is outside the survey's directory and the repo"
                    % (entry["blocker"], draft)
                )
            try:
                body = draft.read_text(encoding="utf-8")
            except OSError as exc:
                die(
                    "REFUSED: row %r: the brief draft %s cannot be read (%s)"
                    % (entry["blocker"], draft, exc)
                )
            planned.append((entry, when, body))
        me8 = S.agent_session_slug(me)
        written = []
        for entry, when, body in planned:
            rid = S.add_item(
                worklist,
                me,
                "Armed start behind %s: dependent boxes %s (%s)"
                % (entry["blocker"], entry["sigs"], me8),
            )
            rel = A.brief_rel(me8, rid)
            path = pathlib.Path(root) / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(
                "%s\n\n%s" % (A.start_line(me8, rid), body.lstrip("\n")), encoding="utf-8"
            )
            fold = S.load(worklist, sync=False)
            _arm_one(worklist, root, fold, me, fold.by_id[rid], when, rel, "", "", "", die)
            written.append(rel)
        print(
            "armed %d item(s) from %s; commit the briefs:\n    git add -- %s\n    git commit -F <msg> -- %s"
            % (len(written), argv[2], " ".join(written), " ".join(written))
        )
        return

    if len(argv) < 3:
        sys.stderr.write(CLI_ARMED_USAGE)
        sys.exit(2)
    item_id = argv[2].lstrip("#")
    rec = _armed_item(fold, item_id, me, die)
    rest = argv[3:]

    if verb == "--arm":
        tokens, run, cmd, lease, expires = [], "", "", "", ""
        i = 0
        while i < len(rest):
            flag = rest[i]
            if flag in ("--when", "--run", "--run-cmd", "--lease", "--expires") and i + 1 < len(
                rest
            ):
                val = rest[i + 1]
                if flag == "--when":
                    tokens.append(val)
                elif flag == "--run":
                    run = val
                elif flag == "--run-cmd":
                    cmd = val
                elif flag == "--lease":
                    lease = val
                else:
                    expires = val
                i += 2
                continue
            die("unexpected argument %r\n%s" % (flag, CLI_ARMED_USAGE))
        _arm_one(worklist, root, fold, me, rec, tokens, run, cmd, lease, expires, die)
        return

    arm = A.live_arm(rec)
    if verb == "--disarm":
        if len(rest) < 2 or rest[0] != "--why" or not " ".join(rest[1:]).strip():
            die("--disarm needs --why <text>: the reason the held start is dropped")
        if arm is None:
            die("#%s carries no live arm to disarm" % item_id)
        S.disarm_item(worklist, me, item_id, arm["aid"], " ".join(rest[1:]).strip())
        print("disarmed #%s (aid %s)" % (item_id, arm["aid"]))
        return

    if verb == "--armed-start":
        if rest:
            die("unexpected argument %r\n%s" % (rest[0], CLI_ARMED_USAGE))
        if arm is None:
            die("#%s carries no live arm" % item_id)
        verdict = arm.get("verdict") or ""
        if not verdict:
            die(
                "REFUSED: #%s's arm (aid %s) has not fired; its trigger %s still holds it. The Stop "
                "hook names it the moment it fires."
                % (item_id, arm["aid"], " AND ".join(arm.get("when") or []))
            )
        if verdict != A.FIRED:
            die(
                "REFUSED: #%s's arm (aid %s) is %s (%s); there is nothing to start. Disarm and re-arm:\n"
                "    .claude/hooks/stop/worklist.py --disarm %s %s --why <text>\n"
                "    .claude/hooks/stop/worklist.py --arm %s %s --when <token> ..."
                % (item_id, arm["aid"], verdict, arm.get("why", "")[:200], me, item_id, me, item_id)
            )
        S.armstart_item(worklist, me, item_id, arm["aid"])
        print(
            "started #%s (aid %s), fired on: %s" % (item_id, arm["aid"], arm.get("why", "")[:300])
        )
        if arm.get("run"):
            path = pathlib.Path(root) / arm["run"]
            try:
                now_sha = A.brief_sha(path)
            except OSError as exc:
                now_sha = ""
                print(
                    "WARNING: the brief %s cannot be read (%s)" % (arm["run"], exc), file=sys.stderr
                )
            if now_sha and arm.get("sha") and now_sha != arm["sha"]:
                print(
                    "WARNING: the brief %s changed since the arm (sha %s, now %s); read it before acting"
                    % (arm["run"], arm["sha"], now_sha),
                    file=sys.stderr,
                )
            print("next: cat %s" % arm["run"])
        else:
            print("next: %s" % arm.get("cmd"))
        return
    die("unknown armed verb %s" % verb)


def _print_resolved(pq, root, text):
    """The resolved settings, one `key: value (source)` line each in KNOWN_KEYS order, then what the level does to the checks (agent/plans/PLAN-stop-hook-effort.md) and any problem. `pq` is wl_planqueue, which carries wl_effort."""
    effort = pq.wl_effort
    got, problems = pq.settings_for(root)
    src = pq.sources(text)
    for key in pq.KNOWN_KEYS:
        shown = getattr(got, key)
        shown = ("on" if shown else "off") if isinstance(shown, bool) else shown
        extra = (" -- %s" % got.notes[key]) if key in got.notes else ""
        print("%s: %s (%s)%s" % (key, shown, src[key], extra))
    rows = effort.level_keys(effort.load()[0], got.effort)
    print(
        "checks at effort %s: %d block (%d of them the FLOOR, at every level), "
        "%d off; advisories: %d shown, %d hidden (%s)"
        % (
            got.effort,
            len(rows[effort.BLOCK]),
            len(effort.wl_floor.FLOOR),
            len(rows[effort.OFF]),
            len(rows["shown"]),
            len(rows["hidden"]),
            effort.TABLE_REL,
        )
    )
    for problem in problems:
        print("PROBLEM %s" % problem)


def main():
    """Run the verb named by sys.argv. True when argv named a verb this module handled (a verb that fails exits non-zero itself); False when argv names none, which is the Stop hook invocation worklist.py runs next."""
    if len(sys.argv) > 1 and sys.argv[1] == "--compact":
        S.compact(C.worklist_for(C.project_start()))
        return True
    if sys.argv[1:2] == ["--state"] and len(sys.argv) < 3:
        # BEFORE the real handler and matched on argv[1] ALONE, which is the whole point: the old guard required argv[2] to enter this branch at all, so a bare `--state` fell through to the hook path below and hung forever reading the event from stdin (report #7c1c2629).
        sys.stderr.write(M.CLI_STATE_USAGE)
        sys.exit(2)
    if len(sys.argv) > 2 and sys.argv[1] == "--state":
        # `... --state <prefix>` with THIS SESSION'S SECTION BODY on stdin.
        #
        # It used to be the whole document, and last-write-wins was called deliberate: "a document whose contract is rewrite-every-time has no merge semantics". On 2026-08-09 that contract met three live sessions in one checkout. The staleness gate nagged 99ccf057 about a document 2fd369e0 owned, 99ccf057 obeyed, and a peer's entire state document (a live canary campaign, attempt 6 in flight) was destroyed. It came back only because the single-slot .prev backup was read before the next write overwrote it.
        #
        # So the document has merge semantics now: one OWNED SECTION per session, replaced or appended in place under the existing flock, every other section byte-identical afterwards. flock + tempfile + os.replace still makes the write atomic. The success line names what was kept and what was reaped, because a session that cannot see the peers cannot be expected to respect them.
        wl = _local_worklist_path(_local_project_start())
        prefix = sys.argv[2]
        _identity_or_die(prefix, _die2)
        root = C.project_root(C.project_start())
        # NO BRANCH GUARD any more (2026-08-18): the document is keyed on the session alone, so a detached HEAD -- which this operator gets on every interactive rebase -- no longer makes the one artifact designed to survive compaction unwritable.
        if not S.agent_session_dir(root, prefix).is_dir():
            # NEVER auto-created (operator decision 2026-07-30): bootstrapping is a judgement call a tool must not make. THIS SESSION'S OWN directory since the split: a session joining a checkout a peer bootstrapped still has nowhere of its own to write, and creating it for them would make that decision on their behalf.
            sys.stderr.write(M.CLI_STATE_NO_DIR % (prefix, prefix))
            sys.exit(2)
        # isatty FIRST: reading an interactive terminal is the hang this verb was reported for, and refusing beats blocking even now that a bare `--state` no longer reaches the hook path.
        if sys.stdin.isatty():
            sys.stderr.write(M.CLI_STATE_NO_BODY % (" (stdin is a terminal)", prefix))
            sys.exit(2)
        body, arrived = _read_document()
        if not arrived:
            sys.stderr.write(
                M.CLI_STATE_NO_BODY
                % (
                    " (stdin stayed open and silent for %gs; the document is read from STDIN, "
                    "so redirect a file into it or use a heredoc -- an inherited stdin that "
                    "nobody writes to would otherwise block this command forever)"
                    % STATE_STDIN_WAIT_SECONDS,
                    prefix,
                )
            )
            sys.exit(2)
        # An EMPTY stdin is its own diagnosis, not a short document. The shape check would call it `thin: 0 chars`, which reads as "too short" when the truth is "never arrived" -- and the commonest cause is passing the body as argv, so say so when extra arguments are present.
        if not body.strip():
            extra = ""
            if len(sys.argv) > 3:
                extra = " (%d extra argument(s) were passed; the body does not go in argv)" % (
                    len(sys.argv) - 3
                )
            sys.stderr.write(M.CLI_STATE_NO_BODY % (extra, prefix))
            sys.exit(2)
        # A body carrying a '## SESSION' heading is a session pasting the WHOLE document, which is the pre-2026-08-09 habit. Refusing it is how the contract gets taught, and the refusal costs nothing: the previous document is untouched, so the worst case is one wasted command.
        if S.AGENT_STATE_HEAD_RE.search(body):
            sys.stderr.write(M.CLI_STATE_WHOLE_DOC % prefix)
            sys.exit(2)
        # Refuse a section the Stop check would reject, with the SAME rule. Accept-then-reject leaves the one artifact designed to survive compaction broken while the session believes it is fine; refusing leaves the previous good document untouched.
        owed = _owed_for_state(root, prefix)
        # THE ARMED DEMAND (agent/plans/PLAN-armed-actions.md Design 8): while this session holds live arms, the section must name each in `## Armed`, the same rule the Stop check reads with.
        armed = S.armed_item_ids(S.load(wl, sync=False), C.resolve_session_id() or prefix)
        problems = S.agent_state_problems(body, owed, armed)
        verdict, detail = problems[0] if problems else ("ok", "")
        if verdict == "waitled" and len(problems) == 1:
            # Its own message: the generic one talks about char limits, which says nothing about why leading with a watch is refused, and a refusal a session cannot act on is a refusal it routes around.
            _m = S.AGENT_NEXT_RE.search(body)
            _lead = S.agent_next_lead(body, _m.end())[1] if _m else ""
            sys.stderr.write(M.CLI_STATE_WAIT_LED % _lead[:120])
            sys.exit(2)
        if problems:
            # Every failing verdict at once (R20261101.3), so one attempt fixes them all.
            if len(problems) > 1:
                detail = "%d problems: %s" % (
                    len(problems),
                    "; ".join("%s: %s" % (v, d) for v, d in problems),
                )
                verdict = "+".join(v for v, _d in problems)
            sys.stderr.write(
                M.CLI_STATE_REFUSED
                % (verdict, detail, S.AGENT_STATE_MIN_CHARS, S.AGENT_STATE_MAX_CHARS)
            )
            if any(v == "waitled" for v, _d in problems):
                _m = S.AGENT_NEXT_RE.search(body)
                _lead = S.agent_next_lead(body, _m.end())[1] if _m else ""
                sys.stderr.write(M.CLI_STATE_WAIT_LED % _lead[:120])
            sys.exit(2)
        target = S.agent_state_path(root, prefix)
        # Session-scoped since the tree split: with one STATE.md per session a shared slot lets a PEER's write destroy the only copy of the replaced body. It used to carry the branch as well (findings 3688784930/3688787780, when the document itself was per branch); the branch left the document's path, so it left the slot's name with it.
        backup = S.agent_state_backup_path(wl, prefix)
        reaped_path = S.agent_state_reaped_path(wl, prefix)
        pdir = C.projects_dir(root)
        backed_up = had_prev = False
        replaced = ""
        kept_rows, reaped_rows = [], []
        lock = S.agent_state_lock_path(wl)
        with open(lock, "w", encoding="utf-8") as lf:
            fcntl.flock(lf, fcntl.LOCK_EX)
            # EVERYTHING between here and os.replace reads and writes under the lock. The old code read the outgoing document before taking it, which was harmless when the write was a whole-file replace and is not harmless now: a merge that parsed a pre-lock snapshot would drop a section a racing writer added in between.
            try:
                current = target.read_text(encoding="utf-8", errors="replace")
                mtime = target.stat().st_mtime
            except OSError:
                current, mtime = "", time.time()
            had_prev = bool(current.strip())
            outgoing_stamp = ""
            if had_prev:
                with contextlib.suppress(Exception):
                    import wl_planrec as _R

                    outgoing_stamp = _R.pointer_stamp(
                        root, str(target.relative_to(pathlib.Path(root)))
                    )[2]
                try:
                    backup.write_text(current, encoding="utf-8")
                    backed_up = True
                except OSError:
                    pass  # unwritable backup slot; confessed in the line below
            sections = S.agent_state_parse(current, mtime)
            kept, reaped = S.agent_state_dead(sections, prefix, pdir)
            if reaped:
                # ARCHIVE BEFORE DROP, append-only. Reaping is the one path that deletes content nobody chose to delete, so it is the one path that gets a guarantee stronger than the single .prev slot. A failed archive ABORTS the reap: keeping a dead section forever is a tidiness problem, losing it is the failure this file exists to prevent.
                try:
                    with open(reaped_path, "a", encoding="utf-8") as af:
                        af.write(
                            "\n".join(
                                "# reaped %s by %s\n%s\n"
                                % (
                                    S.agent_state_stamp(time.time()),
                                    prefix,
                                    S.agent_state_render([s]),
                                )
                                for s in reaped
                            )
                        )
                    reaped_rows = [
                        "%s (%d min old)" % (s["owner"], int((time.time() - s["ts"]) / 60.0))
                        for s in reaped
                    ]
                except OSError as exc:
                    sys.stderr.write(
                        "WARNING: could not archive %d dead section(s) to %s (%s), so they "
                        "were KEPT rather than dropped.\n" % (len(reaped), reaped_path, exc)
                    )
                    kept, reaped = sections, []
            mine = S.agent_state_mine(kept, prefix)
            stamp = S.agent_state_stamp(time.time())
            if mine is not None:
                replaced = ", replacing your %d-minute-old section" % int(
                    max(0.0, (time.time() - mine["ts"]) / 60.0)
                )
                mine["tail"] = stamp
                # AFTER `replaced` above, which deliberately reports the age of the section being replaced. Without this line the kept_rows confirmation below re-uses the OLD ts and tells the writer its freshly-written section is minutes old, which is exactly the kind of thing this whole change exists to stop a session believing. The on-disk document was always right; only the confirmation lied. Caught in review of PR #565.
                mine["ts"] = time.time()
                mine["body"] = body.strip()
            else:
                kept.append(
                    {
                        "owner": prefix,
                        "tail": stamp,
                        "ts": time.time(),
                        "stamped": True,
                        "body": body.strip(),
                    }
                )
            merged = S.agent_state_render(kept)
            kept_rows = [
                "%s%s (%d min old)"
                % (
                    s["owner"],
                    " <- you" if s["owner"] == prefix else "",
                    int(max(0.0, (time.time() - s["ts"]) / 60.0)),
                )
                for s in kept
            ]
            fd, tmp = tempfile.mkstemp(dir=str(target.parent), suffix=".tmp")
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write(merged)
            os.replace(tmp, target)
        # Name the backup ONLY when a previous document existed AND the copy actually landed (findings 3688770247/3688779150/3688787850: the old line advertised a recovery path that a failed write had never created, which is worse than no promise at all). The condition is "there was a document", not "the session replaced its own section": since the merge, a write that only APPENDS a section still rewrites the file, so the backup is real and worth naming either way.
        if had_prev:
            if backed_up:
                replaced += "; previous document saved to %s" % backup
            else:
                replaced += "; WARNING: the backup copy FAILED, the replaced body is gone"
            # W12 P2.6: the POINTER STAMP for the outgoing document. The .prev slot above lives under TMPDIR and does not survive a reboot; this file is tracked, so when its outgoing bytes were committed they are in the object database and stay reachable through history for as long as the repository exists. Computed BEFORE os.replace, above.
            #
            # It says which case holds rather than always printing a hash: `git hash-object` STORES NOTHING, so an id over uncommitted bytes is not a promise of recovery, and advertising `git show` for bytes git does not have is the same quiet lie the record gate refuses.
            if outgoing_stamp:
                replaced += ";\n  %s" % outgoing_stamp
        try:
            S.load(wl, sync=True)  # sync first, so the signature covers the synced world
            doc = S.load_state(wl, prefix)
            doc["state_sig"] = S.state_items_sig(S.load(wl, sync=False), prefix)
            S.save_state(wl, prefix, doc)
        except Exception as exc:
            sys.stderr.write(
                "worklist: STATE.md written, but its state_sig could not be refreshed (%s: %s)\n"
                % (type(exc).__name__, exc)
            )
        print(
            "STATE.md section written for %s (%d chars)%s\n"
            "  sections kept: %s" % (prefix, len(body), replaced, ", ".join(kept_rows))
        )
        if reaped_rows:
            print(
                "  sections REAPED as dead: %s; archived to %s"
                % (", ".join(reaped_rows), reaped_path)
            )
        return True
    if sys.argv[1:2] == ["--publish"] and len(sys.argv) < 3:
        # Bare-verb arity guard, same shape and same reason as --epic below.
        sys.stderr.write(M.CLI_PUBLISH_USAGE)
        sys.exit(2)
    if len(sys.argv) > 2 and sys.argv[1] == "--publish":
        import wl_epic as E

        me = sys.argv[2]
        _identity_or_die(me, _die2)
        # WORKLIST_PUBLISH_ROOT lets a test point the snapshot somewhere harmless. Without it the L1 harness ran --publish with the real repo as cwd and left agent/pr/l1probe.md in a TRACKED directory: a suite that dirties a shared working tree, which is the one thing this repo's sessions cannot tolerate from each other.
        root = pathlib.Path(
            os.environ.get("WORKLIST_PUBLISH_ROOT") or C.project_root(C.project_start())
        )
        # THE BRANCH DEFAULTS TO HEAD'S (R20260924.22). A `--publish <me>` with no branch used to print usage and write nothing, and on 2026-09-24 a session spent three calls finding that out after a commit guard judged the snapshot this call was meant to write. `symbolic-ref`, not `rev-parse --abbrev-ref`: a detached HEAD answers EMPTY here rather than the literal "HEAD", so it still asks for a branch instead of writing agent/pr/HEAD.md (the same reason wl_core.git_branch gives).
        branch = sys.argv[3] if len(sys.argv) > 3 else ""
        if branch == "":
            import subprocess

            try:
                head = subprocess.run(
                    ["git", "-C", str(root), "symbolic-ref", "--short", "-q", "HEAD"],
                    capture_output=True,
                    text=True,
                    timeout=5,
                    check=False,
                )
                branch = head.stdout.strip() if head.returncode == 0 else ""
            except (OSError, subprocess.SubprocessError):
                branch = ""
        if branch == "":
            sys.stderr.write(M.CLI_PUBLISH_USAGE)
            sys.exit(2)
        # project_start(), not getcwd(): its ladder ends AT cwd, so this only adds the CLAUDE_PROJECT_DIR rung every other verb already honours. Resolving from cwd alone walks into a nested repo (private/renet, private/growth) and reads the wrong store, which is the incident project_start was written for.
        wl = C.worklist_for(C.project_start())
        fold = S.load(wl, sync=False)
        # THE PR'S OWN EPICS (operator request 2026-10-07): the ids this branch's commits cite, plus the epics minted since it forked (wl_epic.pr_epic_ids says why), read from the checkout the snapshot is written into.
        epics = E.load_epics()
        cited, fork_at, problem = E.branch_epics(root, branch)
        own = E.pr_epic_ids(epics, cited, fork_at)
        # UNREAD IS UNKNOWN, NEVER "CITES NOTHING". The write still happens, because the backlog is worth publishing and the L1 identity table drives this verb with no repository at all, but the reason is printed on stderr, and check:ci-pr-epic-block refuses a snapshot declaring no PR-TASK id, so the gap cannot pass as green.
        if problem:
            sys.stderr.write(
                "worklist --publish: the commits of %s were NOT read (%s), so the snapshot carries"
                " only the epics minted since the fork; check:ci-pr-epic-block refuses one with none.\n"
                % (branch, problem)
            )
        for eid in E.unknown_cited(epics, cited):
            sys.stderr.write(
                "worklist --publish: a commit on %s cites PR-TASK %s, which agent/worklist/epics.jsonl"
                " does not record; it is not rendered (check:ci-pr-task-trailers names the commit).\n"
                % (branch, eid)
            )
        body = E.render(fold, own)
        backlog = len(E.backlog_items(fold, own, epics))
        out = root / "agent" / "pr" / ("%s.md" % branch.replace("/", "-"))
        out.parent.mkdir(parents=True, exist_ok=True)
        header = (
            "<!-- generated by worklist.py --publish; edit the worklist, not this file -->\n"
            "# Work in %s\n\n" % branch
        )
        out.write_text(header + body, encoding="utf-8")
        sys.stdout.write(
            M.CLI_PUBLISH_WROTE % (out.relative_to(root), len(header) + len(body), len(own))
        )
        # The SHAPE, so a collapse is visible: how many epics the commits cited, how many the ledger holds, and the backlog size.
        sys.stdout.write(
            "  %d PR epic(s) (%d cited by %s's commits%s) of %d in the ledger; %s: %d open item(s)\n"
            % (
                len(own),
                len(cited),
                branch,
                ", range UNREAD" if problem else "",
                len(epics),
                E.BACKLOG_TITLE,
                backlog,
            )
        )
        sys.exit(0)
    if sys.argv[1:2] == ["--epic"] and len(sys.argv) < 4:
        # Bare verb matched on argv[1] ALONE, the shape --state and --roundlog document three times over: a bare verb that falls through to the hook path hangs forever reading an event off stdin.
        sys.stderr.write(M.CLI_EPIC_USAGE)
        sys.exit(2)
    if len(sys.argv) > 3 and sys.argv[1] == "--epic":
        # Epics live in a SIDECAR, never the event log, because compact() folds the log to md/add/lease and would destroy a novel event kind.
        import wl_epic as E

        me = sys.argv[2]
        _identity_or_die(me, _die2)
        wl = C.worklist_for(C.project_start())  # see the note on --publish above
        sub = sys.argv[3]
        rest = sys.argv[4:]
        if sub == "new":
            # `--plan <rel>` names the plan whose PR this epic's items block (agent/plans/PLAN-stop-hook-one-plan-scope.md, Design 3). Validated BEFORE the mint, so a refused rel writes nothing.
            plan = None
            if rest[:1] == ["--plan"]:
                if len(rest) < 2:
                    sys.stderr.write(M.CLI_EPIC_REFUSED % "--plan needs an agent/plans/<name>.md")
                    sys.exit(2)
                plan, rest = rest[1], rest[2:]
                why = E.plan_rel_problem(plan)
                if why:
                    sys.stderr.write(M.CLI_EPIC_REFUSED % why)
                    sys.exit(2)
            if not rest:
                sys.stderr.write(M.CLI_EPIC_REFUSED % "an epic needs a title")
                sys.exit(2)
            title = " ".join(rest)
            eid = E.new_epic(me, title, plan=plan)
            sys.stdout.write(M.CLI_EPIC_MADE % (eid, title))
            sys.exit(0)
        if sub == "plan":
            if len(rest) != 2:
                sys.stderr.write(M.CLI_EPIC_REFUSED % "usage: --epic <me> plan <epic-id> <rel>")
                sys.exit(2)
            eid, plan = rest[0].lstrip("#"), rest[1]
            why = E.plan_rel_problem(plan)
            if why:
                sys.stderr.write(M.CLI_EPIC_REFUSED % why)
                sys.exit(2)
            if not E.set_plan(me, eid, plan):
                sys.stderr.write(M.CLI_EPIC_REFUSED % ("no epic %r; run --epic <me> list" % eid))
                sys.exit(2)
            sys.stdout.write("epic #%s plan: %s\n" % (eid, plan))
            sys.exit(0)
        if sub == "add":
            if len(rest) < 2:
                sys.stderr.write(
                    M.CLI_EPIC_REFUSED % "usage: --epic <me> add <epic-id> <item-id>..."
                )
                sys.exit(2)
            got = E.add_to_epic(me, rest[0], rest[1:])
            if not got:
                sys.stderr.write(
                    M.CLI_EPIC_REFUSED % ("no epic %r; run --epic <me> list" % rest[0])
                )
                sys.exit(2)
            total = len(E.load_epics()[got].get("covers") or [])
            sys.stdout.write(M.CLI_EPIC_ATTACHED % (got, total))
            sys.exit(0)
        if sub == "remove":
            if len(rest) < 2:
                sys.stderr.write(
                    M.CLI_EPIC_REFUSED % "usage: --epic <me> remove <epic-id> <item-id>..."
                )
                sys.exit(2)
            got, why = E.remove_from_epic(me, rest[0], rest[1:])
            if not got:
                sys.stderr.write(M.CLI_EPIC_REFUSED % why)
                sys.exit(2)
            total = len(E.load_epics()[got].get("covers") or [])
            sys.stdout.write(M.CLI_EPIC_ATTACHED % (got, total))
            sys.exit(0)
        if sub == "list":
            for eid, rec in E.load_epics().items():
                sys.stdout.write(
                    "#%s  %s  (%d item(s))  plan: %s\n"
                    % (
                        eid,
                        rec.get("title") or "(untitled)",
                        len(rec.get("covers") or []),
                        rec.get("plan") or "-",
                    )
                )
            sys.exit(0)
        sys.stderr.write(M.CLI_EPIC_REFUSED % ("unknown subcommand %r" % sub))
        sys.exit(2)
    if sys.argv[1:2] == ["--git"] and len(sys.argv) < 3:
        # Bare verb matched on argv[1] ALONE, the same shape as --state and --roundlog below and for the same measured reason: a bare verb that falls through to the hook path hangs forever reading stdin.
        from wl_git import USAGE as GIT_USAGE

        sys.stderr.write(GIT_USAGE)
        sys.exit(2)
    if len(sys.argv) > 2 and sys.argv[1] == "--git":
        # The mediated submodule / force-push capability, delegated whole the way --reports is, because it is far too large to inline here.
        #
        # It drives git through subprocess, which the pre-bash guards never see, so a raw leased force push typed on a command line stays blocked while this path works. That is deliberate: the guard stays strict and the safety lives in the module's own checks, not in permission.
        import wl_git

        sys.exit(wl_git.main(sys.argv[2:]))
    if sys.argv[1:2] == ["--roundlog"] and len(sys.argv) < 3:
        # Matched on argv[1] ALONE, the same shape as the `--state` guard above and for the same reason: a bare verb that falls through to the hook path hangs forever reading an event off stdin.
        sys.stderr.write(M.CLI_ROUNDLOG_USAGE)
        sys.exit(2)
    if len(sys.argv) > 2 and sys.argv[1] == "--roundlog":
        # `... --roundlog <branch> [round]` with the STATUS BODY on stdin.
        #
        # The round log is wave header, then STATUS overwritten in place, then the history appendix. On 2026-08-19 a heartbeat tick refreshed STATUS
        # with `text[:i] + new` and deleted the appendix, because that splice
        # replaces from the heading to END OF FILE. There was no backup of that file anywhere. This verb cannot express that: it replaces the middle part only, and REPORTS the bytes it kept on either side, so a truncation could never again look like a routine success.
        branch = sys.argv[2]
        explicit_round = None
        if len(sys.argv) > 3:
            try:
                explicit_round = int(sys.argv[3])
            except ValueError:
                sys.stderr.write(M.CLI_ROUNDLOG_REFUSED % ("bad-round", sys.argv[3]))
                sys.exit(2)
        body = "" if sys.stdin.isatty() else sys.stdin.read()
        verdict, detail = RL.shape(body)
        if verdict != "ok":
            sys.stderr.write(M.CLI_ROUNDLOG_REFUSED % (verdict, detail))
            sys.exit(2)
        root = C.project_root(C.project_start())
        target = RL.roundlog_path(C.projects_dir(root), branch)
        try:
            current = target.read_text(encoding="utf-8", errors="replace")
        except OSError:
            current = ""
        if not RL.WAVE_HEADER_RE.search(current):
            sys.stderr.write(M.CLI_ROUNDLOG_NO_LOG % target)
            sys.exit(2)
        # Same write discipline as --state: flock, a .prev slot, tempfile and os.replace. A delegated babysitter and its lead can both hold this path, so the lock is not ceremony.
        backup = target.with_suffix(".md.prev")
        lock_path = str(target) + ".lock"
        with open(lock_path, "w", encoding="utf-8") as lf:
            fcntl.flock(lf, fcntl.LOCK_EX)
            # Re-read UNDER the lock: a pre-lock snapshot would splice into a document a racing writer has already moved on from.
            try:
                current = target.read_text(encoding="utf-8", errors="replace")
            except OSError:
                current = ""
            backed_up = False
            try:
                backup.write_text(current, encoding="utf-8")
                backed_up = True
            except OSError:
                pass  # unwritable slot; confessed in the line below
            new, rep = RL.splice(current, body, round_no=explicit_round)
            fd, tmp = tempfile.mkstemp(dir=str(target.parent), suffix=".tmp")
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write(new)
            os.replace(tmp, target)
        print(
            "round log %s: STATUS is now round %d (%s)\n"
            "  wave header kept: %d bytes\n"
            "  STATUS replaced:  %d bytes -> %d bytes\n"
            "  appendix kept:    %d bytes%s"
            % (
                target.name,
                rep["round"],
                RL.stamp(),
                rep["head_bytes"],
                rep["replaced_bytes"],
                len(new) - rep["head_bytes"] - rep["tail_bytes"],
                rep["tail_bytes"],
                "" if rep["tail_bytes"] else "  <- nothing below STATUS yet",
            )
        )
        if not backed_up:
            print("  WARNING: the .prev backup copy FAILED")
        return True
    if sys.argv[1:2] == ["--session-start"]:
        ev, _ok = _read_event()
        CK.handle_session_start(ev)
        return True
    if sys.argv[1:2] == ["--post-compact"]:
        ev, _ok = _read_event()
        CK.handle_post_compact(ev)
        return True
    if sys.argv[1:2] == ["--loop"]:
        # ARITY VALIDATED INSIDE, matched on argv[1] ALONE. The old guard was
        # `len(sys.argv) > 3 and sys.argv[1] == "--loop"`, so `--loop x` did not
        # merely fail: it fell through to the Stop battery below, which ran every check against an empty event, returned a real "decision": "block" at exit 0, and wrote six `*-unknown` sidecars. Same shape and same fix as the `--state` guard above; verified by running it.
        if len(sys.argv) <= 3:
            sys.stderr.write(M.CLI_LOOP_USAGE)
            sys.exit(2)
        # `worklist.py --loop <prefix> <next-ISO8601Z> <count> <label...>` Self-contained append (works without siblings, like --brief).
        _identity_or_die(sys.argv[2], _die2)
        wl = _local_worklist_path(_local_project_start())
        with open(wl.with_suffix(".loop"), "a", encoding="utf-8") as fh:
            fh.write(
                "%s %s %s %s\n"
                % (
                    sys.argv[2],
                    sys.argv[3],
                    sys.argv[4] if len(sys.argv) > 4 else "1",
                    " ".join(sys.argv[5:]).replace("\n", " ")[:120],
                )
            )
        print("loop declared for %s, next fire %s" % (sys.argv[2], sys.argv[3]))
        return True
    if sys.argv[1:2] == ["--intent"]:
        # `worklist.py --intent <me> '<=240 chars>' [--covers <key|#id> ...] [--for <min>]`
        #
        # A statement of PLAN. It is NOT evidence of work, and the gating below is deliberately tiny because of that: it reprioritises the rotation and answers the two checks whose entire content is a status question. It can never satisfy tick evidence, and it never touches the integrity, judge or deferral tiers.
        argv = sys.argv[2:]
        me = argv[0] if argv else ""
        if not C.PREFIX_RE.match(me or ""):
            sys.stderr.write(M.CLI_INTENT_USAGE)
            sys.exit(2)
        _identity_or_die(me, _die2)
        covers, minutes, words = [], S.INTENT_DEFAULT_MIN, []
        i = 1
        while i < len(argv):
            if argv[i] == "--covers" and i + 1 < len(argv):
                covers.append(argv[i + 1].lstrip("#"))
                i += 2
            elif argv[i] == "--for" and i + 1 < len(argv):
                try:
                    minutes = int(argv[i + 1])
                except ValueError:
                    sys.stderr.write(M.CLI_INTENT_USAGE)
                    sys.exit(2)
                i += 2
            else:
                words.append(argv[i])
                i += 1
        text = " ".join(words).replace("\n", " ").strip()
        if not text:
            sys.stderr.write(M.CLI_INTENT_USAGE)
            sys.exit(2)
        wl = C.worklist_for(C.project_start())
        S.record_intent(wl, me, text, covers, minutes)
        print(
            "intent recorded for %s (%d chars, %d min horizon%s).\n"
            "  It reprioritises the rotation and answers `brief`/`agent-state`. It is NOT "
            "evidence: ticks still need it, and the integrity, judge and deferral tiers are "
            "untouched. If it expires while what it covers is still outstanding, that "
            "becomes its own violation."
            % (
                me,
                len(text),
                max(1, min(minutes, S.INTENT_MAX_MIN)),
                ", covering " + ", ".join(covers) if covers else "",
            )
        )
        return True
    if sys.argv[1:2] == ["--handover"]:
        _handover_cli(sys.argv[2:])
        return True
    if sys.argv[1:2] == ["--handover-answer"]:
        _handover_answer_cli(sys.argv[2:])
        return True
    if sys.argv[1:2] == ["--brief"]:
        # Same class as --loop above, same fix.
        if len(sys.argv) <= 2:
            sys.stderr.write(M.CLI_BRIEF_USAGE)
            sys.exit(2)
        # `worklist.py --brief <session-prefix> <text...>` -- append, never rewrite, for the same lost-update reason the store appends. Self-contained so a broken sibling cannot take the brief channel down.
        wl = _local_worklist_path(_local_project_start())
        prefix = sys.argv[2]
        # THE ROSTER. `.sessions` is the registry of who exists here -- it is what peer reporting reads and what the liveness ladder counts -- and until now an unvalidated command-line string populated it. A phantom identity that briefs itself looks exactly like a real session.
        _identity_or_die(prefix, _die2)
        text = " ".join(sys.argv[3:]).replace("\n", " ").strip()[:200]
        # A lone id is a MISREAD of this verb, not a short brief. The word reads both ways (publish a brief / a briefing on X) and the argument shape is `--tick <me> <id> <evidence>` minus the evidence, so the id lands where the sentence goes and the roster then advertises it as live activity. Shape only, no store read: this branch stays self-contained on purpose (see above), and a bare hex token is never a real brief either way.
        if (
            len(sys.argv) == 4
            and 6 <= len(text) <= 16
            and all(ch in "0123456789abcdefABCDEF" for ch in text)
        ):
            sys.stderr.write(M.CLI_BRIEF_LOOKS_LIKE_ID % text)
            sys.exit(2)
        stamp = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        with open(wl.with_suffix(".sessions"), "a", encoding="utf-8") as fh:
            fh.write("%s %s %s\n" % (prefix, stamp, text))
        print("brief recorded for %s (%d chars)" % (prefix, len(text)))
        return True
    # ONE CLI DOOR. Everything a session is told to run goes through this file, so the report inbox is reachable here too rather than by remembering another script name. It delegates; it does not reimplement.
    if sys.argv[1:2] == ["--reap"]:
        # `worklist.py --reap <me> <task-id>...` -- retire roster entries this session knows are finished. Validated against the LAST EVENT the hook saw, so a typo cannot silently suppress a live worker, and a compacted session (which remembers nothing) can still see the id list.
        me = sys.argv[2] if len(sys.argv) > 2 else ""
        ids = sys.argv[3:]
        if not C.PREFIX_RE.match(me or "") or not ids:
            sys.stderr.write(M.CLI_REAP_USAGE)
            sys.exit(2)
        _identity_or_die(me, _die2)
        wl = _local_worklist_path(_local_project_start())
        known = {}
        try:
            ev = json.loads(wl.with_suffix(".lastevent-%s.json" % me[:8]).read_text())
            known = {
                str(b.get("id")): b
                for b in (ev.get("background_tasks") or [])
                if isinstance(b, dict)
            }
        except (OSError, ValueError):
            known = {}
        if known:
            unknown = [i for i in ids if i not in known]
            if unknown:
                sys.stderr.write(
                    M.CLI_REAP_UNKNOWN % (", ".join(unknown), ", ".join(sorted(known)) or "(none)")
                )
                sys.exit(2)
        path = wl.with_suffix(".reaped-%s" % me[:8])
        with open(path, "a", encoding="utf-8") as fh:
            fh.writelines(i + "\n" for i in ids)
        print(
            "reaped %d task(s): %s\nThey no longer count as running for this "
            "session. Nothing was killed -- if one is in fact alive it will "
            "still run; only this session's supervision of it stops." % (len(ids), " ".join(ids))
        )
        return True
    if sys.argv[1:2] == ["--teammate-idle"]:
        # Fired by the `TeammateIdle` hook with the harness payload on stdin.
        #
        # ALWAYS EXITS 0, and never blocks. `TeammateIdle` supports blocking -- exit 2 prevents the teammate going idle and it keeps working -- and that power is deliberately unused here. Pinning a teammate the lead did not ask to keep working is a worse failure than the one this closes, and a crash in a journal writer must never become one.
        try:
            _teammate_idle_cli()
        except Exception as exc:
            sys.stderr.write("teammate-idle journal skipped: %s\n" % exc)
        return True
    if sys.argv[1:2] == ["--import-tmp"]:
        # IDENTITY-FREE, like --path and --compact: it moves no item and claims no ownership, it relocates bytes this machine already had.
        wl = C.worklist_for(C.project_start())
        tgt, msg = S.import_legacy(wl, again="--again" in sys.argv[2:])
        print(msg)
        if tgt is not None:
            print("commit it by name:  git add %s" % tgt)
        sys.exit(0 if tgt is not None else 1)
    if sys.argv[1:2] == ["--rule"]:
        _rule_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--doctor"]:
        probs, nfiles, nevents = S.doctor(C.project_root(C.project_start()))
        for msg in probs:
            print(msg)
        # FIRST, on every exit path: a suppression count is a fact about the Stop hook, not about the store, so an empty or broken store must not hide it.
        for line in _vsuppressed_lines():
            print(line)
        if probs:
            print("\n%d problem(s) in %d store file(s)" % (len(probs), nfiles))
            sys.exit(1)
        # ANTI-VACUITY, and its own control caught this: the first version printed "store OK: 0 file(s), 0 event(s)" and exited 0. A check that scanned NOTHING must not read as a pass -- that is the exact shape this repo keeps paying for, and a doctor is the worst place for it because its whole job is to be believed.
        if nfiles == 0 or nevents == 0:
            print(
                "store at %s holds %d file(s) and %d event(s): there was nothing to "
                "check, so this is NOT a pass" % (S.store_dir(), nfiles, nevents),
                file=sys.stderr,
            )
            sys.exit(1)
        print(
            "store OK: %d file(s), %d event(s), no conflict markers, nothing unparseable, no secret shapes"
            % (nfiles, nevents)
        )
        return True
    if sys.argv[1:2] == ["--store"]:
        print(S.store_dir(C.project_root(C.project_start())))
        return True
    if sys.argv[1:2] == ["--migrate"]:
        _migrate_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--adopt"]:
        _adopt_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--master-set"]:
        _master_set_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--master-status"]:
        import wl_master

        kind, tree = wl_master.own_tree(C.project_start())
        if kind == wl_master.NO_REPO:
            _die2(
                "--master-status: no git repository above %s, so there is no master marker" % tree
            )
        print(wl_master.status_text(tree))
        return True
    if sys.argv[1:2] == ["--reassign"]:
        _reassign_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--reports"]:
        import wl_report

        rest = sys.argv[2:]
        # `--reports --all` MUST work, and it did not: the dispatcher forwarded `--all` as if it were a MODE, and wl_report answered "unknown mode --all" (exit 2). It matters more than a papercut because that exact flag was in the announcement broadcast to other sessions, so the first thing a peer tried, on our instructions, failed. Anything that is not a mode is a modifier, and modifiers belong to --list.
        if not rest:
            rest = ["--list", "--unread"]
        elif rest[0] not in wl_report.MODES:
            rest = ["--list", *rest]
        sys.exit(wl_report.main(rest))
    if sys.argv[1:2] and sys.argv[1] in ("--plan-compact", "--plan-revive"):
        _planrec_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--plan-why"]:
        _planwhy_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--plan-new"]:
        _plannew_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--plan-tick"]:
        _plantick_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--plan-investigate"]:
        _planinvestigate_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--apply-ticks"]:
        _applyticks_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--box-trigger"]:
        _boxtrigger_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--box-judge"]:
        _boxjudge_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--live-proof"]:
        _liveproof_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] and sys.argv[1] in ("--box-clauses", "--box-progress"):
        _boxrow_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--box-note"]:
        _boxnote_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--box-note-import"]:
        _boxnote_import_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--box-audit"]:
        _boxaudit_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] in (["--retire"], ["--unretire"]):
        _retire_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--tick-proven"]:
        _tickproven_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--plan-preflight"]:
        _planpreflight_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--hint-propose"]:
        _hint_propose_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--hint-resolve"]:
        _hint_resolve_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--lessons-sweep"]:
        _lessons_sweep_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] and sys.argv[1] in (
        "--review-mark",
        "--review-commit",
        "--review-run",
        "--prune-reviews",
        "--drop-foreign-reviews",
    ):
        _review_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--retro-brief"]:
        _retro_brief_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] and sys.argv[1] in ("--effort-propose", "--effort-answer"):
        # agent/plans/PLAN-stop-hook-effort-tuning.md T2 and T5; wl_checks carries the tuner.
        root = C.project_root(C.project_start())
        sys.exit(CK.wl_effort_tune.cli(sys.argv[1:], root, _identity_or_die))
    if sys.argv[1:2] == ["--prune-scratch"]:
        _prune_scratch_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--plan-boxes"]:
        _plan_boxes_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--queue-set"]:
        _queue_set_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--promote"]:
        _promote_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--writers-now-start"]:
        _writers_now_start_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--writers-now-survey"]:
        _writers_now_survey_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] == ["--survey-judge"]:
        _survey_judge_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] and sys.argv[1] in (
        "--arm",
        "--disarm",
        "--armed-start",
        "--armed-list",
        "--arm-from-survey",
    ):
        _armed_cli(sys.argv[1:])
        return True
    if sys.argv[1:2] and sys.argv[1] in (
        "--add",
        "--add-many",
        "--triage",
        "--tick",
        "--defer",
        "--lease",
        "--relay",
        "--update",
        "--reopen",
        "--status",
        "--list",
    ):
        _item_cli(sys.argv[1:], C.worklist_for(C.project_start()))
        return True

    # THE CLASS FIX. Per-verb arity guards close the three verbs anyone has noticed; this closes the shape. ANY unrecognised flag reaching this point used to be handed to the Stop battery, which reads its event from stdin -- so `worklist.py --tpyo` emitted a genuine block verdict at exit 0 with stdin closed, and hung forever with stdin open. Both measured, not theorised. A bare invocation (no argv) is the real hook and passes through untouched, which is why this tests for a LEADING DASH and not for "unmatched".
    if sys.argv[1:2] and str(sys.argv[1]).startswith("-"):
        sys.stderr.write(M.CLI_UNKNOWN_VERB % sys.argv[1])
        sys.exit(2)

    return False
