"""wl_wake: the session's wake-up timer, so a stop that waits on background work cannot wait forever.

THE DEADLOCK THIS CLOSES (operator 2026-10-03). The Stop hook lets a session stop while background work runs: a CI watch, a writer, a reviewer. The harness re-invokes the session only when a background task EXITS. If every task hangs (a watch wedged on a dead socket, a writer stuck in a loop), nothing exits, nothing re-invokes the session, and the session and the work it
waits on are both stuck with no one looking. The hook's own 15-minute check-in (wl_liveness.BG_REPORT_MIN) cannot help, because it only runs when the session is already at a stop.

THE TIMER IS ONE MORE BACKGROUND TASK, one that is guaranteed to exit. Run in the background, it sleeps (WAKE_DEFAULT_MIN by default), then prints where to look and exits, and the harness's exit notification is the wake-up. The Stop hook requires one whenever it allows a stop with other background work still running (`wl_checks`, key `wake-timer`).

ONE PER SESSION, enforced at the OS level and not by convention. The lock is `<tmp>/claude-worklist/wake/<me>.json`, created with O_CREAT|O_EXCL and holding the timer's pid. A second start while a live timer holds it prints ALREADY ARMED and exits at once, so the OS never carries two sleeping timers for one session. A lock whose pid is gone, or is not a wl_wake process, is stale and replaced.

  python3 .claude/hooks/stop/wl_wake.py <me> [--minutes N]     (always with run_in_background, and a timeout of harness_timeout_ms(N))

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

WAKE_DEFAULT_MIN = 30
# Inside the harness's own background-task ceiling (2 hours), so the harness never kills a timer before it fires.
WAKE_MAX_MIN = 110
# The harness kills a background task at its `timeout`, 30 minutes when the call passes none, which is exactly WAKE_DEFAULT_MIN: a timer armed without a timeout was killed before it fired (2026-10-04, task bsbrweq7v). So every arm passes a timeout this far above the sleep.
TIMEOUT_MARGIN_MIN = 10
HARNESS_MAX_MS = 7200000
# A background task whose command runs this file is the session's timer, whatever arguments it carries.
WAKER_RE = re.compile(r"\bwl_wake\.py\b")
SESSION_RE = re.compile(r"^[0-9a-f]{8}$")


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
    except (TypeError, ValueError, OSError):
        return False
    try:
        return b"wl_wake" in pathlib.Path("/proc/%d/cmdline" % pid).read_bytes()
    except OSError:
        return False


def read_lock(me: str):
    try:
        doc = json.loads(lock_path(me).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return doc if isinstance(doc, dict) else None


def acquire(me: str, minutes: float, pid: int | None = None, now: float | None = None):
    """Take the session's timer lock. Returns (True, doc) when taken, (False, holder) when a live timer holds it."""
    pid = os.getpid() if pid is None else pid
    now = time.time() if now is None else now
    doc = {"pid": pid, "start": now, "until": now + minutes * 60, "minutes": minutes}
    path = lock_path(me)
    for _ in range(2):
        try:
            fd = os.open(str(path), os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o644)
        except FileExistsError:
            holder = read_lock(me)
            if holder is not None and is_waker_pid(holder.get("pid")):
                return False, extend(me, holder, doc["until"])
            # Stale: its process is gone or is not a timer. Replaced once; a second collision means a live start raced this one.
            path.unlink(missing_ok=True)
            continue
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(doc, handle)
        return True, doc
    holder = read_lock(me)
    return False, holder or {}


def extend(me: str, holder: dict, requested_until: float) -> dict:
    """The lock a live timer holds, with `until` raised to `requested_until` when that is later (R20261117.5): an arm whose sleep outlasts the holder's lengthens the live timer instead of being dropped, and the sleeper re-reads `until` on each tick. The read-compare-replace runs under an exclusive flock on a sidecar file and re-reads the lock inside it, so two concurrent arms cannot shorten a longer extension (review c717e55c.2). The lock is rewritten in place, atomically; the holder is returned unchanged when its own time is later. A rewrite that fails returns the holder with `extend_failed` set to the requested time, which `main` reports as an error (review c717e55c.3)."""
    path = lock_path(me)
    tmp = path.with_name(path.name + ".%d.tmp" % os.getpid())
    try:
        # The read-modify-write runs under a flock on a sidecar file and re-reads the lock inside it, so two arms cannot both start from the old `until` and let the later write shorten the earlier one (review c717e55c.2).
        with open(path.with_name(path.name + ".guard"), "a", encoding="utf-8") as guard:
            fcntl.flock(guard, fcntl.LOCK_EX)
            current = read_lock(me) or holder
            try:
                held = float(current.get("until") or 0)
            except (TypeError, ValueError):
                held = 0.0
            if requested_until <= held:
                return current
            doc = dict(current, until=requested_until)
            tmp.write_text(json.dumps(doc), encoding="utf-8")
            os.replace(tmp, path)
            return doc
    except OSError:
        with contextlib.suppress(OSError):
            tmp.unlink(missing_ok=True)
        return dict(holder, extend_failed=requested_until)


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
    holder = read_lock(me)
    if holder is not None and holder.get("pid") == pid:
        lock_path(me).unlink(missing_ok=True)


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


def harness_timeout_ms(minutes: int = WAKE_DEFAULT_MIN) -> int:
    """The Bash `timeout` an arm must pass, so the harness lets the timer fire instead of killing it."""
    return min((minutes + TIMEOUT_MARGIN_MIN) * 60000, HARNESS_MAX_MS)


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
    return (
        "WAKE-UP after %g min (session %s). The stop waited on background work; check that each task "
        "is still moving (its output file growing, its process alive) before stopping again, and "
        "re-arm this timer if the wait continues:\n    %s\n\n%s"
    ) % (minutes, me, arm_command(me), listing)


# Minutes a timer armed without --minutes sleeps while ready work has no writer or runner (the `ready-unstaffed` FLOOR check).
READY_WAKE_MIN = 5.0


def _ready_unstaffed(me: str, root) -> bool:
    """True when this session's newest survey shows ready work nobody holds: a live target with startable boxes that is neither staffed nor held, or a free startable cluster the host's memory has room for. The `ready-unstaffed` check's own reading (wl_checks.ready_unstaffed) without the roster, which a timer cannot count: no worker is known live, so a runner item counts only while it moved recently, and the timer errs toward waking early. A read that fails is False."""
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
        subject = W.staffing_subject(cap)
        return bool(subject["targets"] or subject["clusters"])
    except Exception:
        return False


def _writers_now_due_in(me: str, root=None) -> float:
    """Minutes until this session's next /writers-now round is due (at least 1), or WAKE_DEFAULT_MIN when no round is due to be waited for or the round ledger cannot be read. A timer armed without --minutes wakes no later than that, so an idle wait does not overshoot the round's WINDOW_MIN cadence (20 minutes since 2026-11-26) by up to a whole sleep (operator report 2026-11-25: rounds 63 to 107 min apart).

    Only at an effort level where `writers-now-due` fires (wl_effort.advises): at `off` no round is asked for, so a session with no round row, or any other, keeps the plain sleep (review d09c81b0.1). READY WORK TIGHTENS IT AT EVERY LEVEL: while `ready-unstaffed` would fire (`_ready_unstaffed`), the timer wakes after READY_WAKE_MIN minutes, since that check blocks whatever the level; only a pause (effort `off` with a `pause:` note) keeps the plain sleep. `root` defaults to the repository this file sits in."""
    try:
        import wl_core as C
        import wl_effort
        import wl_planqueue
        import wl_writersnow

        root = pathlib.Path(root) if root else pathlib.Path(__file__).resolve().parents[3]
        cfg = wl_planqueue.settings_for(root)[0]
        level = cfg.effort
        if wl_effort.paused(level, (cfg.notes or {}).get("effort")):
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
    if not rest:
        minutes = min(minutes, _writers_now_due_in(me))
    if rest[:1] == ["--minutes"]:
        try:
            minutes = float(rest[1])
        except (IndexError, ValueError):
            print("--minutes needs a number", file=sys.stderr)
            return 2
        rest = rest[2:]
    if rest:
        print(
            "wl_wake.py: unknown argument %r; usage: wl_wake.py <session-prefix-8hex> [--minutes N]"
            % rest[0],
            file=sys.stderr,
        )
        return 2
    if not 0 < minutes <= WAKE_MAX_MIN:
        print("--minutes must be in (0, %d]" % WAKE_MAX_MIN, file=sys.stderr)
        return 2
    taken, doc = acquire(me, minutes)
    if not taken and doc.get("extend_failed"):
        print(
            "wl_wake.py: could not extend session %s's live timer (pid %s, fires at %s) to the requested %g min: its lock could not be rewritten."
            % (me, doc.get("pid"), _hhmm(float(doc.get("until") or 0)), minutes),
            file=sys.stderr,
        )
        return 1
    if not taken:
        print(
            "ALREADY ARMED: session %s's timer (pid %s) fires at %s; not starting a second one."
            % (me, doc.get("pid"), _hhmm(float(doc.get("until") or 0)))
        )
        return 0
    atexit.register(release, me)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    print(
        "ARMED: session %s wakes at %s (%g min)." % (me, _hhmm(doc["until"]), minutes), flush=True
    )
    # `until` is re-read from the lock on every tick, so a later ARM that lengthens the wait (extend) lengthens this sleeper too.
    until = doc["until"]
    while time.time() < until:
        time.sleep(min(30.0, max(0.0, until - time.time())))
        held = read_lock(me)
        if held is not None and held.get("pid") == os.getpid():
            with contextlib.suppress(TypeError, ValueError):
                until = float(held.get("until"))
    root = pathlib.Path(__file__).resolve().parents[3]
    print(wake_report(me, minutes, root), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
