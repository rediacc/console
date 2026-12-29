"""wl_wake: the session's wake-up timer, so a stop that waits on background work cannot wait forever.

THE DEADLOCK THIS CLOSES (operator 2026-10-03). The Stop hook lets a session stop while background work runs: a CI watch, a writer, a reviewer. The harness re-invokes the session only when a background task EXITS. If every task hangs (a watch wedged on a dead socket, a writer stuck in a loop), nothing exits, nothing re-invokes the session, and the session and the work it
waits on are both stuck with no one looking. The hook's own 15-minute check-in (wl_liveness.BG_REPORT_MIN) cannot help, because it only runs when the session is already at a stop.

THE TIMER IS ONE MORE BACKGROUND TASK, one that is guaranteed to exit. Run in the background, it sleeps (WAKE_DEFAULT_MIN by default), then prints where to look and exits, and the harness's exit notification is the wake-up. The Stop hook requires one whenever it allows a stop with other background work still running (`wl_checks`, key `wake-timer`).

ONE PER SESSION, enforced at the OS level and not by convention. The lock is `<tmp>/claude-worklist/wake/<me>.json`, linked into place whole (the link fails when one is there) and holding the timer's pid. A second start while a live timer holds it never postpones that timer: the earliest requested wake wins, so a shorter sleep brings the fire time forward and a longer one leaves it alone (2026-12-17: re-arming before each stop pushed the wake out by 30 minutes every time, so it never fired). The start then WAITS for the live timer and exits with it, printing one JOINED line, so the OS never carries two sleeping timers for one session. It must not exit at once: the harness wakes the session on ANY background exit, so an immediate ALREADY ARMED exit woke the session early on every re-arm (operator 2026-12-11). The wait is bounded by the lock's `until` plus JOIN_GRACE_S, so a holder whose pid lingers cannot hold the duplicate forever. A lock whose pid is gone, or is not a wl_wake process, is stale and replaced.

  python3 .claude/hooks/stop/wl_wake.py <me> [--minutes N] [--owed-ok '<reason>']     (always with run_in_background, and a timeout of harness_timeout_ms(N))

THE ARM REFUSES WHILE STAFFING IS OWED (operator order 2026-12-06). A lead in away mode stayed inside ONE turn for about nine hours: Bash work, then `Yield`, woken by this timer and re-armed every 30 minutes. The Stop hook, the only blocking home of `ready-unstaffed` (a FLOOR check) and `writers-now-due`, never ran, so 90 landed boxes went unticked and the Promoted queue moved two boxes overnight. So an arm reads the same staffing order (`staffing_owed`) and exits OWED_RC without arming while it is non-empty, printing the order and its exits; the pause, a peer session (operator ruling R61, wl_master) and the landing tree stand it down as they do the Stop hook. `--owed-ok '<reason>'` arms anyway and records the reason in the session's worklist store, so the escape is auditable, never silent; the Yield guard (`.claude/rediacc_hooks/guards/block_idle_with_ready_work.py`) honours that record for OWED_OK_MIN minutes. A read that fails arms (fail open) and prints why.

No environment reads: the session prefix is an argument, like every worklist verb, and the temp root comes from `tempfile`.
"""

from __future__ import annotations

import atexit
import contextlib
import fcntl
import json
import os
import pathlib
import re
import signal
import subprocess
import sys
import tempfile
import time

import wl_common

WAKE_DEFAULT_MIN = 30
# Inside the harness's own background-task ceiling (2 hours), so the harness never kills a timer before it fires.
WAKE_MAX_MIN = 110
# The harness kills a background task at its `timeout`, 30 minutes when the call passes none, which is exactly WAKE_DEFAULT_MIN: a timer armed without a timeout was killed before it fired (2026-10-04, task bsbrweq7v). So every arm passes a timeout this far above the sleep.
TIMEOUT_MARGIN_MIN = 10
HARNESS_MAX_MS = 7200000
# A duplicate start waits for the live timer to exit, never past the lock's `until` plus this grace (a stuck holder), polling every JOIN_POLL_S: one second, so a joined start exits within a second of the timer and the harness sees one wake, not two a poll apart (2026-12-17: a 5 s poll left the joined start 4.3 s behind the timer).
JOIN_GRACE_S = 90.0
JOIN_POLL_S = 1.0
# The sleeper re-reads its lock's `until` this often, so a re-arm that brings the wake forward takes effect within this many seconds (2026-12-17: a 30 s tick fired a wake brought forward to +6 s at +32 s).
WAKE_TICK_S = 5.0
# A background task whose command runs this file is the session's timer, whatever arguments it carries.
WAKER_RE = re.compile(r"\bwl_wake\.py\b")
SESSION_RE = re.compile(r"^[0-9a-f]{8}$")


def _live_shell_ids():
    """The task ids of this session's running background shells, read from the process table (`wl_stucksub.session_holders`, the oracle the Stop hook and the PostToolUse staffing note use), or () when the probe is blind: a runner item leased to a live proof-cycle shell staffs its target here too, not only one leased to an agent the roster counts."""
    import wl_stucksub

    try:
        return tuple(str(i) for i in wl_stucksub.session_holders())
    except wl_stucksub.ProbeBlindError:
        return ()


def lock_dir() -> pathlib.Path:
    d = pathlib.Path(tempfile.gettempdir()) / "claude-worklist" / "wake"
    d.mkdir(parents=True, exist_ok=True)
    return d


def lock_path(me: str) -> pathlib.Path:
    return lock_dir() / ("%s.json" % me)


def is_waker_pid(pid) -> bool:
    """True when `pid` is a live process running this file: the liveness test a lock is judged by."""
    try:
        pid = int(pid)
        os.kill(pid, 0)
    except (TypeError, ValueError, ProcessLookupError):
        return False
    except OSError as exc:
        wl_common.name_failure("wl_wake.is_waker_pid", exc, pid)
        return False
    try:
        return b"wl_wake" in pathlib.Path("/proc/%d/cmdline" % pid).read_bytes()
    except (FileNotFoundError, ProcessLookupError):
        return False
    except OSError as exc:
        wl_common.name_failure("wl_wake.is_waker_pid", exc, "cmdline %d" % pid)
        return False


def read_lock(me: str):
    try:
        doc = json.loads(lock_path(me).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        wl_common.name_failure("wl_wake.read_lock", exc, me)
        return None
    return doc if isinstance(doc, dict) else None


def acquire(me: str, minutes: float, pid: int | None = None, now: float | None = None):
    """Take the session's timer lock. Returns (True, doc) when taken, (False, holder) when a live timer holds it."""
    pid = os.getpid() if pid is None else pid
    now = time.time() if now is None else now
    doc = {"pid": pid, "start": now, "until": now + minutes * 60, "minutes": minutes}
    path = lock_path(me)
    # Written in full under a name of its own, then linked: the link fails when a lock is there, and nobody ever reads an empty or half-written one, which a second start would replace as dead.
    draft = path.with_name(path.name + ".%d.new.tmp" % os.getpid())
    try:
        draft.write_text(json.dumps(doc), encoding="utf-8")
        for _ in range(2):
            try:
                os.link(draft, path)
            except FileExistsError:
                holder = read_lock(me)
                if holder is not None and is_waker_pid(holder.get("pid")):
                    return False, bring_forward(me, holder, doc["until"])
                # Stale: its process is gone or is not a timer. Replaced once; a second collision means a live start raced this one.
                _drop_stale(me, path, holder)
                continue
            return True, doc
    finally:
        draft.unlink(missing_ok=True)
    holder = read_lock(me)
    return False, holder or {}


def _drop_stale(me: str, path: pathlib.Path, seen) -> None:
    """Remove the dead lock `seen`, and only that one: another start may have replaced it since it was read."""
    with open(path.with_name(path.name + ".guard"), "a", encoding="utf-8") as guard:
        fcntl.flock(guard, fcntl.LOCK_EX)
        if read_lock(me) == seen:
            path.unlink(missing_ok=True)


def bring_forward(me: str, holder: dict, requested_until: float) -> dict:
    """The lock a live timer holds, with `until` lowered to `requested_until` when that is earlier: the earliest requested wake wins, and a re-arm never postpones a live timer.
    Measured 2026-12-17: the earlier rule (R20261117.5, raise `until` to a later request) turned an arm at 10:48Z for 11:18Z into 11:43Z at the 11:13Z re-arm and 11:48Z at the 11:18Z one, so a session that re-arms before each stop was never woken. A shorter re-arm brings the wake forward, since the sleeper re-reads `until` on each tick.
    The read-compare-replace runs under an exclusive flock on a sidecar file and re-reads the lock inside it, so two concurrent arms cannot let a stale read overwrite an earlier time another arm wrote (review c717e55c.2).
    The lock is rewritten in place, atomically, from the lock as it stands then; the lock as it stands is returned unchanged when it holds a readable `until` that is earlier or equal (a lock with no readable `until` is rewritten with the requested time), and the holder as passed when the lock vanished meanwhile (a released lock is never recreated).
    A rewrite that fails returns the holder with `rearm_failed` set to the requested time, which `main` reports as an error (review c717e55c.3)."""
    path = lock_path(me)
    tmp = path.with_name(path.name + ".%d.tmp" % os.getpid())
    try:
        # The read-modify-write runs under a flock on a sidecar file and re-reads the lock inside it, so two arms cannot both start from the old `until` and let the later write undo the earlier one (review c717e55c.2).
        with open(path.with_name(path.name + ".guard"), "a", encoding="utf-8") as guard:
            fcntl.flock(guard, fcntl.LOCK_EX)
            current = read_lock(me)
            if current is None:
                # release() removed the lock after the caller's read: its timer has exited, so recreating the file would plant a dead pid, and the arm reports the failure rather than ALREADY ARMED (review 02b0dcdb.2).
                return dict(holder, rearm_failed=requested_until)
            try:
                held = float(current.get("until") or 0)
            except (TypeError, ValueError):
                held = 0.0
            if held and held <= requested_until:
                return current
            doc = dict(current, until=requested_until)
            tmp.write_text(json.dumps(doc), encoding="utf-8")
            os.replace(tmp, path)
            return doc
    except OSError:
        with contextlib.suppress(OSError):
            tmp.unlink(missing_ok=True)
        return dict(holder, rearm_failed=requested_until)


def join(me: str, holder: dict, limit: float | None = None) -> float:
    """Wait for the live timer `holder` to exit, so a duplicate start leaves when the timer does and not before (the harness wakes the session on any exit). Returns the epoch it stopped waiting.
    The wait ends when the timer's pid is gone, or the lock no longer names it (released or replaced), or the lock's current `until` plus JOIN_GRACE_S has passed, or the epoch `limit` has (main passes the duplicate's own harness deadline less a 60 s margin: the harness kills a start that outlives its Bash timeout, and that exit would wake the session just as an early return does, so the duplicate leaves on its own terms, a minute before it). `until` is re-read each poll, so a re-arm that brings the timer forward shortens the wait with it, and every joined start ends at the same deadline, each noticing it on its own JOIN_POLL_S poll, so two joined starts can exit up to JOIN_POLL_S apart."""
    pid = holder.get("pid")
    until = float(holder.get("until") or 0)
    while True:
        now = time.time()
        current = read_lock(me)
        if current is None or current.get("pid") != pid or not is_waker_pid(pid):
            return now
        with contextlib.suppress(TypeError, ValueError):
            until = float(current.get("until"))
        end = until + JOIN_GRACE_S if limit is None else min(until + JOIN_GRACE_S, limit)
        if now >= end:
            return now
        time.sleep(max(0.0, min(JOIN_POLL_S, end - now)))


def dead_lock(me: str, now: float | None = None):
    """The fire time (epoch) of a lock that no longer covers a wait, else None: a lock file whose process is gone or is not a timer, or whose `until` has passed. No lock file at all is None: a timer that has not written its lock yet, or never needed one, is judged by the harness task list alone (R20261117.5)."""
    now = time.time() if now is None else now
    doc = read_lock(me)
    if doc is None:
        return None
    try:
        until = float(doc.get("until") or 0)
    except (TypeError, ValueError):
        until = 0.0
    if not is_waker_pid(doc.get("pid")) or until <= now:
        # A timer that died before its time did not fire then: it is gone as of now, never at a time still ahead (review c717e55c.1).
        return min(until, now)
    return None


def release(me: str, pid: int | None = None) -> None:
    """Drop the lock, only when it is still this process's: a replaced lock belongs to the timer that replaced it."""
    pid = os.getpid() if pid is None else pid
    path = lock_path(me)
    try:
        # Under the same guard bring_forward() holds, so a release never lands between its re-read and its write.
        with open(path.with_name(path.name + ".guard"), "a", encoding="utf-8") as guard:
            fcntl.flock(guard, fcntl.LOCK_EX)
            holder = read_lock(me)
            if holder is not None and holder.get("pid") == pid:
                path.unlink(missing_ok=True)
    except OSError:
        holder = read_lock(me)
        if holder is not None and holder.get("pid") == pid:
            path.unlink(missing_ok=True)


def split_wakers(live_bg):
    """(the background tasks that are not timers, the timers). The Stop hook judges the wait on the first and the coverage on the second."""
    others: list = []
    wakers: list = []
    for task in live_bg or []:
        blob = "%s %s" % (task.get("command") or "", task.get("description") or "")
        (wakers if WAKER_RE.search(blob) else others).append(task)
    return others, wakers


def arm_command(me: str, minutes: int = WAKE_DEFAULT_MIN) -> str:
    return "python3 .claude/hooks/stop/wl_wake.py %s --minutes %d" % (me, minutes)


def harness_timeout_ms(minutes: float = WAKE_DEFAULT_MIN) -> int:
    """The Bash `timeout` an arm must pass, so the harness lets the timer fire instead of killing it."""
    return int(min((minutes + TIMEOUT_MARGIN_MIN) * 60000, HARNESS_MAX_MS))


def _hhmm(epoch: float) -> str:
    return time.strftime("%H:%MZ", time.gmtime(epoch))


def wake_report(me: str, minutes: float, root: pathlib.Path) -> str:
    """What the session reads when the timer fires: the open slice of its worklist, then the order to look and re-arm."""
    listing = ""
    try:
        out = subprocess.run(
            [sys.executable, str(root / ".claude/hooks/stop/worklist.py"), "--list", "--open", me],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
        listing = (out.stdout or out.stderr or "").strip()[:4000]
    except (OSError, subprocess.SubprocessError) as exc:
        listing = "(worklist listing failed: %s)" % exc
    head = (
        "WAKE-UP after %g min (session %s). The stop waited on background work; check that each task "
        "is still moving (its output file growing, its process alive) before stopping again, and "
        "re-arm this timer if the wait continues:\n    %s"
    ) % (minutes, me, arm_command(me))
    parts = [head]
    try:
        owed = staffing_owed(me, root)
    except Exception as exc:
        owed = {"order": "", "notes": ["staffing read raised %s: %s" % (type(exc).__name__, exc)]}
    if owed.get("order"):
        parts.append(
            "STAFF FIRST, before any wait (the re-arm refuses while this stands):\n"
            + owed_text(me, owed)
        )
    if owed.get("notes"):
        parts.append(notes_text(owed).rstrip("\n"))
    landed = landed_unticked_line(me, root)
    if landed:
        parts.append(landed)
    parts.append(listing)
    return "\n\n".join(parts)


# THE STAFFING GATE ------------------------------------------------------------------------------------

# The exit status of an arm refused because staffing is owed: not 1 (a lock that could not be extended) and not 2 (usage).
OWED_RC = 3
# Minutes an `--owed-ok` record admits a Yield over a non-empty order (the guard reads it); a fresh arm re-records it.
OWED_OK_MIN = 30
OWED_OK_REASON_MIN = 12

EXITS = (
    "EXITS, one per target or cluster named above:\n"
    "  - staff it now: the commands above, then `worklist.py --add %(me)s` and `--lease` to the real agent id;\n"
    "  - or hold what cannot start: `worklist.py --add %(me)s 'runner-hold:<target|cluster> until:<clause> -- <reason>'`"
    " (clause: lease:<id>, commit:<sha>, item:<id> or box:<plan>#<sig8>).\n"
    "Only a pause (`worklist.py --queue-set %(me)s effort=off -- pause: <why>`) stands this down. To wait anyway, say why in the record:\n"
    "    python3 .claude/hooks/stop/wl_wake.py %(me)s --owed-ok '<reason>'"
)


def _repo_root(root=None) -> pathlib.Path:
    return pathlib.Path(root) if root else pathlib.Path(__file__).resolve().parents[3]


def _seam_doc():
    """The WL_STAFFING_STATE document (a file, or a directory holding `staffing.json`), None when the seam is unset; raises when it is set and unreadable.

    The test seam, the WL_AWAY_STATE pattern: a JSON file standing in for the computed facts ({"order", "paused", "stood", "notes", "landed"}), so a suite never reads the live queue, survey or roster. Unset in normal use; read under its literal name, which the env registry measures."""
    seam = os.environ.get("WL_STAFFING_STATE")
    if not seam:
        return None
    path = pathlib.Path(seam)
    if path.is_dir():
        path = path / "staffing.json"
    doc = json.loads(path.read_text(encoding="utf-8"))
    return doc if isinstance(doc, dict) else {}


def staffing_owed(me: str, root=None, session: str | None = None) -> dict:
    """What this session owes in staffing right now, from the same readers the Stop hook uses.

    {"paused": bool, "stood": str, "order": str, "notes": [str]}: `order` is the `ready-unstaffed` text (worklist_messages.V_READY_UNSTAFFED over `wl_writersnow.staffing_order`, the bytes the Stop hook prints) and, when a round is due at the effort level, the `writers-now-due` text, joined by a blank line; "" when nothing is owed. `paused` is a pause (effort `off` with a `pause:` note), `stood` a peer session (wl_master, operator ruling R61), the landing tree or the merge phase (`wl_writersnow.stand_down`); either empties `order`. Every read that fails is named in `notes` and leaves its half of the order empty, so a caller arms (fails open) and prints why.

    The roster is `wl_roster.live_writers_estimate`, the reading a verb with no Stop event has; a roster that cannot count names that in `notes` and orders nothing, as the Stop hook's blind roster does."""
    try:
        doc = _seam_doc()
    except (OSError, ValueError) as exc:
        return {
            "paused": False,
            "stood": "",
            "order": "",
            "notes": [
                "staffing state %s unreadable: %s" % (os.environ.get("WL_STAFFING_STATE"), exc)
            ],
        }
    if doc is not None:
        return {
            "paused": bool(doc.get("paused")),
            "stood": str(doc.get("stood") or ""),
            "order": "" if doc.get("paused") or doc.get("stood") else str(doc.get("order") or ""),
            "notes": list(doc.get("notes") or ()),
        }
    out: dict = {"paused": False, "stood": "", "order": "", "notes": []}
    session = session or me
    root = _repo_root(root)
    try:
        import wl_core as C
        import wl_effort
        import wl_planqueue
        import wl_prscope
        import wl_roster
        import wl_store as S
        import wl_writersnow as W
        import worklist_messages as M
    except Exception as exc:
        out["notes"].append(
            "staffing readers could not be imported (%s: %s)" % (type(exc).__name__, exc)
        )
        return out
    try:
        cfg = wl_planqueue.settings_for(root)[0]
    except Exception as exc:
        out["notes"].append("QUEUE.md settings unreadable (%s: %s)" % (type(exc).__name__, exc))
        return out
    if wl_effort.starts_nothing(cfg.effort, (cfg.notes or {}).get("effort")):
        out["paused"] = True
        return out
    # THE MASTER STAND-DOWN (operator ruling R61): staffing is the development master's duty, so a peer owes none, exactly as its Stop hook blocks on none. Read-only (`write=False`): an arm or a Yield never claims the role, the next stop does.
    try:
        import wl_master

        verdict = wl_master.decide(session, C.project_start({"cwd": str(root)}), write=False)
    except Exception as exc:
        out["notes"].append(
            "master role unreadable (%s: %s); no master stand-down applied"
            % (type(exc).__name__, exc)
        )
    else:
        if verdict.role == wl_master.PEER:
            out["stood"] = "a peer session, not the development master (%s)" % verdict.why
            return out
    worklist = C.worklist_for(C.project_start({"cwd": str(root)}))
    loop = None
    try:
        loop = wl_prscope.loop_state(root, worklist, session, gh=False)
    except Exception as exc:
        out["notes"].append(
            "loop state unreadable (%s: %s); no stand-down applied" % (type(exc).__name__, exc)
        )
    out["stood"] = W.stand_down(loop)
    if out["stood"]:
        return out
    try:
        rows = W.read_rounds(root)
        fires, facts = W.due(rows, session, C.utcnow(), W.promoted_open(root), loop, root=root)
    except Exception as exc:
        out["notes"].append(
            "writers-now round ledger unreadable (%s: %s)" % (type(exc).__name__, exc)
        )
        return out
    if not facts or facts.get("why") or not facts.get("open"):
        return out
    cap = None
    try:
        roster = wl_roster.live_writers_estimate(str(root), session)
        if roster is None:
            out["notes"].append(
                "the roster cannot count this session's live writers, so no staffing order is read"
            )
        else:
            import wl_armed as WA

            items = S.load(worklist, sync=False).items
            cap = W.capacity(
                rows,
                session,
                root,
                items,
                len(roster),
                lambda: W.promoted_done_sigs(root),
                live_ids=tuple(str(r.get("id") or "") for r in roster if isinstance(r, dict))
                + _live_shell_ids(),
                open_sigs=lambda: W.promoted_open_sigs(root),
                vm_verified=lambda: WA.vmcheck_admits_push(root),
            )
    except Exception as exc:
        out["notes"].append("staffing capacity unreadable (%s: %s)" % (type(exc).__name__, exc))
    parts = []
    subject = W.staffing_subject(cap) if cap else {"targets": [], "clusters": []}
    if subject["targets"] or subject["clusters"]:
        parts.append(M.V_READY_UNSTAFFED % {"who": me, "order": W.staffing_order(cap, me)})
    try:
        kind, why = W.assess(fires, facts, cap)
        if kind == "due" and wl_effort.advises("writers-now-due", cfg.effort):
            if why == W.WHY_CLOCK:
                parts.append(M.V_WRITERS_NOW_DUE % W.due_fields(facts, me))
            else:
                parts.append(M.V_WRITERS_NOW_REFRESH % W.refresh_fields(facts, cap, why, me))
    except Exception as exc:
        out["notes"].append("writers-now verdict unreadable (%s: %s)" % (type(exc).__name__, exc))
    out["order"] = "\n\n".join(parts)
    return out


def owed_text(me: str, owed: dict) -> str:
    """The refusal: the order, then the exits."""
    return "%s\n\n%s" % (owed["order"], EXITS % {"me": me})


def notes_text(owed: dict) -> str:
    return "".join(
        "STAFFING READ FAILED: %s; not enforced this time.\n" % n for n in owed.get("notes") or ()
    )


def owed_ok_path(me: str) -> pathlib.Path:
    return lock_dir() / ("%s.owed-ok.json" % me)


def record_owed_ok(me: str, reason: str, root=None) -> tuple[bool, str]:
    """Record an `--owed-ok` reason: one worklist item added and ticked in the session's store (two events under the store lock, so it is auditable and blocks nothing), then the sidecar the Yield guard reads. (ok, what happened)."""
    root = _repo_root(root)
    text = "(%s) owed-ok: waited with staffing owed -- %s" % (me, reason)
    script = str(root / ".claude/hooks/stop/worklist.py")
    try:
        added = subprocess.run(
            [sys.executable, script, "--add", me, text],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return False, "worklist --add failed: %s" % exc
    m = re.search(r"added #([0-9a-f]+)", added.stdout or "")
    if added.returncode != 0 or not m:
        return False, "worklist --add rc=%d: %s" % (
            added.returncode,
            (added.stderr or added.stdout).strip()[:300],
        )
    rid = m.group(1)
    try:
        ticked = subprocess.run(
            [
                sys.executable,
                script,
                "--tick",
                me,
                rid,
                "rc=%d of the staffing gate, waited anyway with owed-ok: %s nocommit:research"
                % (OWED_RC, reason),
            ],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return False, "worklist --tick #%s failed: %s" % (rid, exc)
    if ticked.returncode != 0:
        return False, "worklist --tick #%s rc=%d: %s" % (
            rid,
            ticked.returncode,
            (ticked.stderr or ticked.stdout).strip()[:300],
        )
    try:
        owed_ok_path(me).write_text(
            json.dumps({"at": time.time(), "reason": reason, "item": rid}), encoding="utf-8"
        )
    except OSError as exc:
        return False, "recorded as #%s, but the owed-ok sidecar could not be written: %s" % (
            rid,
            exc,
        )
    return True, "#%s" % rid


def owed_ok_live(me: str, now: float | None = None) -> str:
    """The reason of an `--owed-ok` record younger than OWED_OK_MIN minutes, else ""."""
    now = time.time() if now is None else now
    try:
        doc = json.loads(owed_ok_path(me).read_text(encoding="utf-8"))
        if 0 <= now - float(doc.get("at") or 0) < OWED_OK_MIN * 60:
            return str(doc.get("reason") or "?")
    except (OSError, ValueError, TypeError, AttributeError):
        pass
    return ""


def landed_unticked_line(me: str, root=None) -> str:
    """`LANDED-UNTICKED: N box(es) ...` when the box audit finds tickable-now boxes (and names the live-owed ones beside), "" when none; a failed audit is named, never silent."""
    try:
        doc = _seam_doc()
        if doc is not None:
            landed = doc.get("landed") or {}
            tickable, live_owed = (
                int(landed.get("tickable") or 0),
                int(landed.get("live_owed") or 0),
            )
        else:
            import wl_boxaudit as BA

            rows, _head, _base = BA.audit(_repo_root(root), me[:8])
            tickable = sum(1 for a in rows if a.verdict == "tickable-now")
            live_owed = sum(1 for a in rows if a.verdict == "live-owed")
    except Exception as exc:
        return (
            "LANDED-UNTICKED: the box audit failed (%s: %s); run `worklist.py --box-audit %s`."
            % (
                type(exc).__name__,
                str(exc)[:160],
                me,
            )
        )
    if tickable <= 0:
        return ""
    more = " (%d more landed box(es) owe a live proof first)" % live_owed if live_owed else ""
    return (
        "LANDED-UNTICKED: %d box(es) whose code is on the branch; tick them in one batch "
        "(worklist.py --box-audit %s)%s" % (tickable, me, more)
    )


# Minutes a timer armed without --minutes sleeps while ready work has no writer or runner (the `ready-unstaffed` FLOOR check).
READY_WAKE_MIN = 5.0


def _ready_unstaffed(me: str, root, drills: bool = False) -> bool:
    """With `drills`, True when a hand-run check waits that nobody runs (`wl_writersnow.drills_owed`), the one demand at effort `proof`. Otherwise: True when this session's newest survey shows ready work nobody holds: a live target with startable boxes that is neither staffed nor held, or a free startable cluster the host's memory has room for. The `ready-unstaffed` check's own reading (wl_checks.ready_unstaffed) without the roster, which a timer cannot count: no worker is known live, so a runner item counts only while it moved recently, and the timer errs toward waking early. A read that fails is False, with the exception named on stderr."""
    try:
        import wl_core as C
        import wl_store as S
        import wl_writersnow as W

        items = S.load(C.worklist_for(C.project_start()), sync=False).items
        cap = W.capacity(
            W.read_rounds(root),
            me,
            root,
            items,
            0,
            lambda: W.promoted_done_sigs(root),
            open_sigs=lambda: W.promoted_open_sigs(root),
        )
        if drills:
            return bool(W.drills_owed(cap))
        subject = W.staffing_subject(cap)
        return bool(subject["targets"] or subject["clusters"])
    except Exception as exc:
        # False stays the answer: a read that fails every time would otherwise wake the session every READY_WAKE_MIN minutes on work it cannot see, and the `ready-unstaffed` check reads the same facts itself at the next stop. The failure is said on the timer's stderr, which the session reads when the timer exits, so a timer that slept long over ready work names why.
        print(
            "wl_wake: the ready-work read failed (%s: %s); the timer keeps its plain sleep instead of the %g-minute ready-work wake"
            % (type(exc).__name__, str(exc)[:200], READY_WAKE_MIN),
            file=sys.stderr,
        )
        return False


def _writers_now_due_in(me: str, root=None) -> float:
    """Minutes until this session's next /r-writers round is due (at least 1), or WAKE_DEFAULT_MIN when no round is due to be waited for or the round ledger cannot be read. A timer armed without --minutes wakes no later than that, so an idle wait does not overshoot the round's WINDOW_MIN cadence (20 minutes since 2026-11-26) by up to a whole sleep (operator report 2026-11-25: rounds 63 to 107 min apart).

    Only at an effort level where `writers-now-due` fires (wl_effort.advises): at `off` no round is asked for, so a session with no round row, or any other, keeps the plain sleep (review d09c81b0.1). READY WORK TIGHTENS IT AT EVERY LEVEL: while `ready-unstaffed` would fire (`_ready_unstaffed`), the timer wakes after READY_WAKE_MIN minutes, since that check blocks whatever the level; only a pause (effort `off` with a `pause:` note) keeps the plain sleep. `root` defaults to the repository this file sits in."""
    try:
        import wl_core as C
        import wl_effort
        import wl_planqueue
        import wl_writersnow

        root = pathlib.Path(root) if root else pathlib.Path(__file__).resolve().parents[3]
        cfg = wl_planqueue.settings_for(root)[0]
        level = cfg.effort
        if wl_effort.asks_for_drills(level):
            owed = _ready_unstaffed(me, root, drills=True)
            return READY_WAKE_MIN if owed else float(WAKE_DEFAULT_MIN)
        if wl_effort.starts_nothing(level, (cfg.notes or {}).get("effort")):
            return float(WAKE_DEFAULT_MIN)
        if _ready_unstaffed(me, root):
            return READY_WAKE_MIN
        if not wl_effort.advises("writers-now-due", level):
            return float(WAKE_DEFAULT_MIN)
        mine = [
            r for r in wl_writersnow.read_rounds(root) if str(r.get("session", "")).startswith(me)
        ]
        if not mine:
            return 1.0
        age = (C.utcnow() - C.parse_stamp(mine[-1]["at"])).total_seconds() / 60.0
        return max(1.0, wl_writersnow.WINDOW_MIN - age)
    except Exception:
        return float(WAKE_DEFAULT_MIN)


def main(argv) -> int:
    args = list(argv[1:])
    if not args or not SESSION_RE.match(args[0]):
        print("usage: wl_wake.py <session-prefix-8hex> [--minutes N]", file=sys.stderr)
        return 2
    me = args[0]
    minutes: float = WAKE_DEFAULT_MIN
    rest = args[1:]
    # AN UNKNOWN ARGUMENT IS REFUSED. `wl_wake.py <me> --status` once armed a 30-minute timer instead of reporting one (2026-10-04), and a typo that arms a timer is a sleeper under the harness default timeout nobody asked for.
    owed_ok = None
    if "--owed-ok" in rest:
        k = rest.index("--owed-ok")
        if k + 1 >= len(rest) or len(rest[k + 1].strip()) < OWED_OK_REASON_MIN:
            print(
                "--owed-ok needs a reason of at least %d characters: why waiting beats staffing now"
                % OWED_OK_REASON_MIN,
                file=sys.stderr,
            )
            return 2
        owed_ok = rest[k + 1].strip()
        rest = rest[:k] + rest[k + 2 :]
    explicit = bool(rest)
    if rest[:1] == ["--minutes"]:
        try:
            minutes = float(rest[1])
        except (IndexError, ValueError):
            print("--minutes needs a number", file=sys.stderr)
            return 2
        rest = rest[2:]
    if rest:
        print(
            "wl_wake.py: unknown argument %r; usage: wl_wake.py <session-prefix-8hex> [--minutes N] [--owed-ok '<reason>']"
            % rest[0],
            file=sys.stderr,
        )
        return 2
    if not explicit:
        minutes = min(minutes, _writers_now_due_in(me))
    if not 0 < minutes <= WAKE_MAX_MIN:
        print("--minutes must be in (0, %d]" % WAKE_MAX_MIN, file=sys.stderr)
        return 2
    try:
        owed = staffing_owed(me)
    except Exception as exc:
        owed = {"order": "", "notes": ["staffing read raised %s: %s" % (type(exc).__name__, exc)]}
    if owed.get("notes"):
        print(notes_text(owed), end="", file=sys.stderr)
    if owed.get("order"):
        if owed_ok is None:
            print(
                "NOT ARMED: session %s owes staffing, and a wait would hold it unstaffed until the timer fires.\n\n%s"
                % (me, owed_text(me, owed))
            )
            return OWED_RC
        ok, what = record_owed_ok(me, owed_ok)
        if not ok:
            print("NOT ARMED: --owed-ok could not be recorded (%s)." % what, file=sys.stderr)
            return OWED_RC
        print("OWED-OK recorded as %s: %s" % (what, owed_ok))
    taken, doc = acquire(me, minutes)
    if not taken and doc.get("rearm_failed"):
        print(
            "wl_wake.py: could not bring session %s's live timer (pid %s, fires at %s) forward to the requested %g min: its lock could not be rewritten."
            % (me, doc.get("pid"), _hhmm(float(doc.get("until") or 0)), minutes),
            file=sys.stderr,
        )
        return 1
    if not taken:
        print(
            "ALREADY ARMED: session %s's timer (pid %s) is live; this start joins it; it fires at %s, the earlier of the two times, and a re-arm never postpones it."
            % (me, doc.get("pid"), _hhmm(float(doc.get("until") or 0))),
            flush=True,
        )
        # Leave one minute inside the harness timeout this start was armed with, so the harness never kills a waiting duplicate.
        ended = join(me, doc, limit=time.time() + harness_timeout_ms(minutes) / 1000.0 - 60.0)
        print(
            "JOINED: session %s's timer (pid %s) ended at %s" % (me, doc.get("pid"), _hhmm(ended))
        )
        return 0
    atexit.register(release, me)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    print(
        "ARMED: session %s wakes at %s (%g min)." % (me, _hhmm(doc["until"]), minutes), flush=True
    )
    # `until` is re-read from the lock on every tick, so a later arm that brings the wake forward (bring_forward) wakes this sleeper earlier too.
    until = doc["until"]
    while time.time() < until:
        time.sleep(min(WAKE_TICK_S, max(0.0, until - time.time())))
        held = read_lock(me)
        if held is not None and held.get("pid") == os.getpid():
            with contextlib.suppress(TypeError, ValueError):
                until = float(held.get("until"))
    root = pathlib.Path(__file__).resolve().parents[3]
    print(wake_report(me, minutes, root), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
