"""Who has the ports of a dev stack: a lock per port, and the process that listens on it.

THE GAP THE LOCK CLOSES. `./run.sh account dev` chooses three free ports and binds the gateway's about 40 seconds later, when Astro and Vite are up. Two starts in that time, in two worktrees, chose the same ports, and the second gateway died of EADDRINUSE. `claim` locks the ports from the choice to the end of the process, so the second start takes the next three. Nobody waits, and a second stack started by hand on purpose still starts.

THE LOCK is a flock on one file per port, in the directory of the other resource locks (`resource_lock.lock_path`). The kernel drops it with the process, so a killed stack leaves nothing behind, and the descriptor is close-on-exec, so a server the stack starts does not keep it. Nothing is written into the file: the holder is read from the kernel's own list.

WHOSE PROCESS. A state file says which ports a stack had, not who has them now. Stopping by port alone killed the gateway of another worktree that had taken them over. `belongs_to` asks for the process's working directory.
"""

from __future__ import annotations

import datetime
import os
import pathlib
import subprocess
import sys

from rediacc_ci.core import resource_lock

if sys.platform != "win32":
    import fcntl

PROC = pathlib.Path("/proc")
CLOCK_TICKS = 100

# The descriptors of the ports this process has claimed. They live as long as it does.
_CLAIMED: dict[int, int] = {}


def claim(first: int, count: int) -> int | None:
    """Lock `count` ports from `first` on for the life of this process. Answers None, or the port somebody else has locked, with nothing taken."""
    if sys.platform == "win32":
        return None
    taken: dict[int, int] = {}
    for port in range(first, first + count):
        if port in _CLAIMED:
            continue
        name = "dev-port-%d" % port
        fd = resource_lock.open_lock_file(name, resource_lock.lock_path(name))
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            os.close(fd)
            for held in taken.values():
                os.close(held)
            return port
        taken[port] = fd
    _CLAIMED.update(taken)
    return None


def release() -> None:
    """Give back every port this process has claimed."""
    while _CLAIMED:
        os.close(_CLAIMED.popitem()[1])


def lock_holder(port: int) -> int | None:
    """The process that holds the lock of a port, from /proc/locks; None when the kernel names none."""
    path = resource_lock.lock_path("dev-port-%d" % port)
    try:
        inode = str(path.stat().st_ino)
        lines = (PROC / "locks").read_text(encoding="utf-8").splitlines()
    except OSError:
        return None
    for line in lines:
        # `2: FLOCK ADVISORY WRITE 813 08:02:1234 0 EOF`; a line with `->` is one that waits.
        fields = line.split()
        if len(fields) == 8 and fields[1] == "FLOCK" and fields[5].rpartition(":")[2] == inode:
            pid = int(fields[4])
            # The list gives an inode without its file system, so the process must have the file open.
            if pid > 0 and _has_open(pid, path):
                return pid
    return None


def _has_open(pid: int, path: pathlib.Path) -> bool:
    try:
        return any(os.path.samefile(fd, path) for fd in _existing(PROC / str(pid) / "fd"))
    except OSError:
        return False


def _existing(directory: pathlib.Path) -> list[pathlib.Path]:
    return [entry for entry in directory.iterdir() if entry.exists()]


def listener(port: int) -> int | None:
    """The process that listens on a port, not one that is merely connected to it."""
    try:
        found = subprocess.run(
            ["lsof", "-t", "-iTCP:%d" % port, "-sTCP:LISTEN"],
            capture_output=True,
            text=True,
            check=False,
        ).stdout.split()
    except FileNotFoundError:
        return None
    return int(found[0]) if found else None


def _cwd(pid: int) -> pathlib.Path | None:
    try:
        return pathlib.Path(os.readlink(PROC / str(pid) / "cwd"))
    except OSError:
        return None


def tree_of(pid: int) -> pathlib.Path | None:
    """The worktree a process runs in: the nearest directory above its working directory with a run.sh."""
    cwd = _cwd(pid)
    if cwd is None:
        return None
    return next((d for d in (cwd, *cwd.parents) if (d / "run.sh").is_file()), None)


def belongs_to(pid: int, root: str | os.PathLike[str]) -> bool:
    """Whether a process runs in the worktree `root`, and not in one that lies inside it. True as well when nobody can say (no /proc, a process that is gone or of another user): only one that is known to run elsewhere is spared."""
    cwd = _cwd(pid)
    if cwd is None:
        return True
    top = pathlib.Path(root).resolve()
    if cwd != top and top not in cwd.parents:
        return False
    inner = [d for d in (cwd, *cwd.parents) if top in d.parents]
    return not any((d / "run.sh").is_file() for d in inner)


def started_at(pid: int) -> str:
    """When a process started, as local time; "" when unknown."""
    try:
        ticks = int((PROC / str(pid) / "stat").read_text().rsplit(")", 1)[1].split()[19])
        boot = next(
            int(line.split()[1])
            for line in (PROC / "stat").read_text().splitlines()
            if line.startswith("btime ")
        )
    except (OSError, ValueError, IndexError, StopIteration):
        return ""
    moment = datetime.datetime.fromtimestamp(boot + ticks / CLOCK_TICKS, datetime.UTC)
    return moment.astimezone().strftime("%Y-%m-%d %H:%M")


def describe(port: int) -> str:
    """`port 4801 is taken by pid 813 of /path/to/tree since 2026-12-25 08:31`, as far as the system says it."""
    pid = lock_holder(port) or listener(port)
    if pid is None:
        return "port %d is taken" % port
    tree, since = tree_of(pid), started_at(pid)
    return "port %d is taken by pid %d%s%s" % (
        port,
        pid,
        " of %s" % tree if tree else "",
        " since %s" % since if since else "",
    )
