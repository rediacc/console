"""The check phase of a landing, as a marker other tools read.

`worktree land <id> --all` holds `<git-common-dir>/rediacc-land.lock` for its writes and releases it while the check runs, so other lands pick meanwhile. With the lock gone nothing said a landing was still under way: `worktree refresh` would rebase the very lease whose picks are being checked, and the review hook would print its commit note in the middle of a landing that commits the records itself. The marker says it.

One file per landing process, `<git-common-dir>/rediacc-land.check.<pid>`, holding `<pid> <start> <label>`: the pid, its start time in clock ticks (`/proc/<pid>/stat` field 22, `0` where /proc cannot say) and the land's label (`<lease id>`, or `batch:<id>,<id>`). Several lands may check at once, hence a file each. A marker whose pid is gone, or whose pid now belongs to a process with another start time, is stale: readers skip it and the next writer removes it. This module's reader (`checks_live`, which `worktree refresh` waits on through `lease_in_check`) holds a marker that cannot be read, since its holder cannot be shown gone and a refresh that misread a live check as gone would rebase the lease under it.

`.claude/hooks/stop/wl_review.py` (`check_phase_state`) reads the same files without importing this module, by the opposite rule: a marker counts only when its pid is the landing tool of the checkout at the start ticks it recorded, and a marker that cannot be read, or that recorded no start ticks, relaxes nothing (review 62bba439.1). `.claude/rediacc_hooks/tests/test_review_commit_hook.py` drives that reader over a marker `enter_check` wrote (`test_the_review_hook_reads_the_marker_the_landing_writes`).
"""

from __future__ import annotations

import contextlib
import os
import pathlib

from rediacc_ci.dev import git_bounded, land_preflight

CHECK_PREFIX = "rediacc-land.check."
BATCH_PREFIX = "batch:"
# `worktree_land_run.LAND_LOCK`: the file a land holds for its picks, holding `<pid> <label>`.
LOCK_NAME = "rediacc-land.lock"
# Fields of /proc/<pid>/stat after the `(comm)` field: state is index 0, so starttime (field 22) is index 19.
STAT_STARTTIME = 19


def common_dir(live) -> pathlib.Path:
    """The git common directory of the checkout `live`, where the land lock and the markers sit. Raises OSError naming the command when git does not answer within its bound."""
    done = git_bounded.run(
        ["git", "-C", str(live), "rev-parse", "--git-common-dir"],
        capture_output=True,
        text=True,
    )
    if done.timed_out:
        raise OSError(git_bounded.stderr_text(done))
    path = pathlib.Path(done.stdout.strip() or ".git")
    return path if path.is_absolute() else pathlib.Path(live) / path


def start_ticks(pid: int, proc="/proc") -> int:
    """The start time of `pid` in clock ticks, or 0 when /proc cannot say."""
    try:
        text = pathlib.Path(proc, str(pid), "stat").read_text(encoding="utf-8", errors="replace")
        return int(text.rsplit(")", 1)[1].split()[STAT_STARTTIME])
    except (OSError, ValueError, IndexError):
        return 0


def _alive(pid: int, start: int) -> bool:
    """True unless `pid` is shown gone: `kill -0` reports no such process, or the process now under that pid started at another time. A pid of 0 or below is gone: `kill(0, 0)` signals our own group."""
    if pid <= 0:
        return False
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except OSError:
        return True
    now = start_ticks(pid)
    return not (start and now and now != start)


def lease_ids(label: str) -> list[str]:
    """The lease ids a land label names: `batch:a,b` is `[a, b]`, anything else is the one id."""
    if label.startswith(BATCH_PREFIX):
        return [part for part in label[len(BATCH_PREFIX) :].split(",") if part]
    return [label] if label else []


def _read(path):
    """`(pid, start, label)` of one marker, or None for a marker that cannot be read or parsed (held)."""
    try:
        words = path.read_text(encoding="utf-8").split(None, 2)
    except OSError:
        return None
    if len(words) < 2 or not words[0].isdigit() or not words[1].isdigit():
        return None
    return int(words[0]), int(words[1]), (words[2].strip() if len(words) > 2 else "")


def checks_live(common) -> list[tuple[int, str]]:
    """`[(pid, label)]` of every landing in its check phase under the common directory `common`. An unreadable marker counts, as `(0, "")`: every lease is treated as mid-land until it is gone."""
    found = []
    for path in sorted(pathlib.Path(common).glob(CHECK_PREFIX + "*")):
        row = _read(path)
        if row is None:
            # A marker removed between the listing and the read is gone, not unreadable.
            if path.exists():
                found.append((0, ""))
            continue
        pid, start, label = row
        if _alive(pid, start):
            found.append((pid, label))
    return found


def lease_in_check(common, lease_id) -> tuple[int, str] | None:
    """The `(pid, label)` of the landing whose check covers `lease_id`, or None. An unreadable marker covers every lease."""
    for pid, label in checks_live(common):
        if pid == 0 or lease_id in lease_ids(label):
            return pid, label
    return None


def running_leases(common) -> dict[str, int]:
    """`{lease id: pid}` of every lease a live landing covers right now: a batch (or single) land holding `rediacc-land.lock` for its picks (a pid that is a land, `land_preflight.land_holder_alive`), and every landing in its check phase (`checks_live`). A batch's lease deferred in an earlier batch reads as still moving here, since the running batch lists it and may yet land it (worklist #ce1c3987: a hand-run `land --batch-all` was read as not moving for a lease an older queue entry had deferred). An unreadable lock or marker names no lease."""
    found: dict[str, int] = {}
    try:
        words = (pathlib.Path(common) / LOCK_NAME).read_text(encoding="utf-8").split(None, 1)
    except OSError:
        words = []
    if len(words) == 2 and words[0].isdigit() and land_preflight.land_holder_alive(int(words[0])):
        for lease_id in lease_ids(words[1].strip()):
            found[lease_id] = int(words[0])
    for pid, label in checks_live(common):
        for lease_id in lease_ids(label):
            found.setdefault(lease_id, pid)
    return found


def enter_check(live, label, pid=None) -> pathlib.Path:
    """Write this landing's marker and return its path. Called while the land lock is still held, right before it is released for the check, so no instant has neither. Written whole through a rename; markers of gone landings are removed on the way. A second call by the same pid rewrites its one marker."""
    pid = os.getpid() if pid is None else pid
    common = common_dir(live)
    for other in common.glob(CHECK_PREFIX + "*"):
        row = _read(other)
        if row is not None and not _alive(row[0], row[1]):
            with contextlib.suppress(OSError):
                other.unlink()
    path = common / (CHECK_PREFIX + str(pid))
    # The scratch name carries no marker prefix, so a reader never lists a half-written file.
    scratch = common / ("rediacc-land-check-%d.tmp" % pid)
    scratch.write_text("%d %d %s\n" % (pid, start_ticks(pid), label), encoding="utf-8")
    os.replace(scratch, path)
    return path


def leave_check(path) -> None:
    """Remove the marker `enter_check` returned. Called once the land lock is held again for the tail, or when the landing ends. None and an absent file are fine."""
    if path is not None:
        with contextlib.suppress(OSError):
            pathlib.Path(path).unlink()


@contextlib.contextmanager
def check_phase(live, label):
    """The marker for the length of the block, removed on success and failure."""
    path = enter_check(live, label)
    try:
        yield path
    finally:
        leave_check(path)
