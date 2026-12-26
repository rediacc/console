"""wl_bgsweep: a notify-only sweep for orphan background shells this session's own harness left behind.

WHY THIS EXISTS. The operator: "too many background shells in the background" accumulating over a very long session. Verified live on this machine: this session's own harness process had 10 leftover `bash -B -c source .../shell-snapshots/...` processes still alive as direct descendants, aged from 61.6 to 202.9 minutes, none of them killed. `wl_liveness.py` only ages tasks the harness's own event payload (`live_bg`) currently lists, or the output-file mtime for those same declared tasks.
Nothing walks the OS process tree independently to ask "is there a live shell under this session that nothing is currently bookkeeping?" That is the gap this module closes: a pure safety-net sweep, notify-only, that cannot be tricked (or trick itself) into looking at a different session's processes.

WHY A SEPARATE MODULE, not folded into `wl_liveness.py`. That module's own docstring frames its job as checking a claim the harness ITSELF already makes ("the event payload is authoritative for EXISTENCE"). This sweep is the opposite shape: an unconditional, bookkeeping-agnostic walk of every OS descendant, whether or not anything currently declares it. Folding the two together would blur that boundary. Mirrors the `wl_deflect.py`/`wl_admit.py` precedent of a small, testable sibling module.

THE ANCHOR IS A SINGLE PID, NOT `wl_liveness.harness_ancestors()`'s MULTI-HOP SET, and this is the one deliberate departure from a naive reading of the ask. That function's 8-hop walk reaches the terminal shell, the session leader, and eventually `init` -- nodes that CAN be legitimately shared with a sibling Claude session launched from the same terminal. Descending from the whole ancestor set would then pull in a sibling's entire subtree. Descending from only the harness's own single pid cannot: a process has exactly one parent, so two distinct `claude`-comm harness processes are structurally guaranteed to be in disjoint subtrees (subagents run in-process; background tasks spawn shells, not new harness processes). Verified live: 4 distinct `comm=claude` processes on the machine this was designed on shared no ancestor below `pid 2`.

ANCHOR RESOLUTION IS CROSS-VALIDATED, NEVER TRUSTED BLIND. `CLAUDE_PID` is harness-reported and not referenced anywhere else in this repo, so it is used only after agreeing with an independent comm-walk from this hook's own pid. Disagreement, or either one failing to resolve, refuses (reports nothing for that stop) rather than guessing -- an unresolved anchor is exactly the situation where a wrong guess could reach outside this session.

THE THRESHOLD IS A NEW, DISTINCT CONSTANT (`WORKLIST_BGSWEEP_AGE_MIN`, default 20), never a rename or reuse of `wl_liveness.BG_STALE_MIN` (15). They measure different things: `BG_STALE_MIN` is quiescence (has a DECLARED task stopped writing output, which can fire on a 2-minute-old process with no stdout yet or stay silent on an hours-old process streaming continuously); this constant is raw wall age since process start, independent of output activity and independent of whether the harness still declares the task at all.

DECLARED IS NOT THE SAME AS NEEDED (2026-10-24). The paragraph above once read "independent of whether the harness still declares the task at all", and since `bookkept()` (2026-09-24) that was false: a shell whose stdout is a declared task's `tasks/<id>.output` was dropped before the age test, so a declared shell could never be reported, however old or pointless. The operator's shell list showed 15 "running" shells; 12 were `until [ -s .../tasks/<id>.output ]; do sleep 15; done` waiters a sub-agent armed once per wake and never killed (ten of them polled the same 0-byte file, ages 3 min to 2h20m), and one was a finished writer's `node stub.mjs`. Every one was declared, so the sweep saw nothing.
`findings()` now reports three DECLARED shapes beside the undeclared orphan, each judged by command shape, never by declaration:

  wait-loop       a PURE wait loop (`until|while <probe>; do sleep N; done`, followed by nothing but reporting commands such as `cat`) at least BGSWEEP_AGE_MIN old. A loop does no work; the harness already notifies on task completion. The one exception (2026-12-07): the only waiter on its target while the file it polls still grows (`_target_growing`), which is how a session hears that a job it started detached (`setsid nohup`, never a harness task) has ended.
  duplicate-wait  a younger wait loop whose probe another, newer wait loop repeats: one waiter per target is enough.
  finished-agent  a shell a sub-agent launched (`"backgroundTaskId":"<id>"` in its transcript, the link `wl_roster.shell_waiters` reads) while that agent is not running, its transcript proves the turn ended, and it has been quiet BGSWEEP_AGE_MIN.

LIVE WORK IS NEVER A KILL ORDER (2026-11-26). An orphan or a finished agent's shell is judged by its DESCENDANTS too: pid 701267, a finished runner's shell, had the child `python3 -m rediacc_ci.housekeeping.cf_retire archive rediacc-www-media --to-bucket media` 27+ minutes into a sha256 verify of 8,422 objects, and the check ordered `kill -- -701267` on every stop. A descendant that is not a wait command (`sleep`, a poll probe such as `grep`/`test`/`ls`/`tail`, a shell layer, the wake timer) makes the finding `live-work`: reported once, age-free (`live_work_report`), as "unowned live work: <command>, adopt or let finish", with no kill command. A shell with no descendant keeps its old verdict, and the wait-loop and duplicate-wait kinds are never reclassified.

A SHELL THAT CAN NEVER FINISH, OR HAS STOPPED MOVING (operator ruling 2026-11-29T05:00Z). Harness task b6vztq9yn ran over 9 hours and no stop said so: its command held a stray `cat > /tmp/m/ephem.test.ts` with no heredoc, so the leaf `cat` (pid 214764) sat in `unix_stream_read_generic` on fd 0, the harness's own stdin socket, with utime=stime=0 for 10 hours and a 0-byte task output. It was declared and not a wait loop, so no shape judged it. Two shapes close that, for declared and undeclared shells alike:

  stdin-starved   a descendant blocked reading fd 0, where fd 0 is a socket or pipe the task inherited from the harness (the same object as the task's top row's fd 0, so a pipeline's own `producer | cat` never counts), with zero CPU and at least BGSWEEP_AGE_MIN old. Nobody will ever write to it, so it is a kill order (bg-orphan, blocking), and the move is TaskStop on the task when the output file names one (`_stdin_blocked`: `/proc/<pid>/syscall` when readable, else the wchan matched to fd 0's kind with no other readable fd of that kind).
  stalled         a declared task at least STALL_AGE_MIN old whose output file has not changed for STALL_QUIET_MIN and whose whole process tree used no CPU in that window (the last tree sample per task persists in `<TMP>/claude-worklist/bgsweep-cpu.json`; a tree first seen at zero CPU is dated from its start). It might still be waiting on something real, so it is advice (bg-live-work), never a kill order. LONG_WORK, wait loops and the wake timer are not judged.

EXEMPT BY COMMAND SHAPE (`LONG_WORK`): the session's wake timer (`wl_wake.py`, split out of the declared set by the hook, so it used to be reported as an orphan once 20 minutes old), `ci-trace --wait`, `wl_prreview --wait`, `wl_wait.py`, renders and test runs. None of those is a shell loop, so they never classify as a wait loop; the list keeps them out of `finished-agent`, and the wake timer out of every kind.

NOTIFICATION, NOT ACTION. No code here calls `os.kill`/`terminate()` against a discovered process. `worklist.py --reap` is the existing "retire a roster entry" verb and it only ever mutates bookkeeping; a future, separate `--reap-pid` verb is where a kill step would plug in, requiring an explicit operator invocation and a fresh re-resolution of the anchor at the moment of the kill (a TOCTOU guard, since the pid could have been reaped and reused between notify and act).
A FINISHED LEASE IS THE ONE EXCEPTION (operator ruling 2026-11-26, agent/plans/PLAN-host-temp-disposal.md D8): the detached `host_temp sweep` the Stop segment `host-temp` (wl_hosttemp) starts kills a lease's leftover processes 30 minutes after its agent finished; this module still kills nothing, and `sweep()` lists live-work shells too, so its rows are never kill targets (`is_kill_order` decides that).
"""

import contextlib
import json
import os
import platform
import re
import tempfile
import time
from typing import Any, NamedTuple

import wl_common
import wl_liveness
import wl_wake

#: Raw wall age since process start, independent of BG_STALE_MIN's output-quiescence question -- see this module's own docstring for why the two are not merged.
BGSWEEP_AGE_MIN = int(os.environ.get("WORKLIST_BGSWEEP_AGE_MIN", "20"))
#: A declared task this old (minutes) whose output and CPU stood still for STALL_QUIET_MIN is reported as stalled (advice only).
STALL_AGE_MIN = int(os.environ.get("WORKLIST_BGSWEEP_STALL_AGE_MIN", "120"))
STALL_QUIET_MIN = int(os.environ.get("WORKLIST_BGSWEEP_STALL_QUIET_MIN", "60"))


def _read_comm(pid):
    """The bare comm string for `pid`, or "" on any failure. Never raises."""
    try:
        with open("/proc/%d/comm" % pid, encoding="utf-8", errors="replace") as f:
            return f.read().strip()
    except OSError:
        return ""


def _clk_tck():
    try:
        return os.sysconf("SC_CLK_TCK")
    except (ValueError, OSError, AttributeError):
        return 100


def _proc_table_with_age_linux(uptime_s):
    """[(pid, ppid, cmdline, age_seconds_or_None)] -- the Linux path, one extra `/proc/<pid>/stat` field (starttime, field 22) beyond what `wl_liveness._proc_table_linux` reads, plus `/proc/uptime`.

    `st_mtime` is never used for age: it is not process start time. `uptime_s` is a parameter, not read internally, so the real end-to-end smoke test can inject an artificially large value and prove the age arithmetic on a REAL short-lived child without an actual 20-minute wait.
    """
    clk = _clk_tck()
    out: list[Any] = []
    try:
        entries = os.listdir("/proc")
    except OSError:
        return out
    for name in entries:
        if not name.isdigit():
            continue
        try:
            with open("/proc/%s/stat" % name, "rb") as f:
                stat = f.read().decode("utf-8", "replace")
            after = stat.rsplit(")", 1)[-1].split()
            ppid = int(after[1])
            starttime_ticks = int(after[19])
            with open("/proc/%s/cmdline" % name, "rb") as f:
                cmd = f.read().replace(b"\0", b" ").decode("utf-8", "replace")
        except (OSError, ValueError, IndexError):
            continue
        age = (uptime_s - starttime_ticks / clk) if uptime_s is not None else None
        out.append((int(name), ppid, cmd, age))
    return out


def _proc_table_with_age_ps():
    """[(pid, ppid, cmdline, age_seconds_or_None)] -- the no-/proc fallback (macOS), `etimes=` added to `wl_liveness._proc_table_ps`'s own invocation so age arrives with no uptime arithmetic needed on this path.

    A row whose `etimes` field fails to parse degrades to age=None ("OS-visible, age unknown"), never a crash and never a guessed zero -- older BSD `ps` builds report `etime=` as a `[[dd-]hh:]mm:ss` string instead, which this deliberately does not attempt to parse.
    """
    r = wl_common.run_quiet(["ps", "-axo", "pid=,ppid=,etimes=,args="])
    if r is None or r.returncode != 0:
        return []
    out = []
    for line in r.stdout.splitlines():
        parts = line.split(None, 3)
        if len(parts) < 3 or not parts[0].isdigit() or not parts[1].isdigit():
            continue
        age = int(parts[2]) if parts[2].isdigit() else None
        cmd = parts[3] if len(parts) > 3 else ""
        out.append((int(parts[0]), int(parts[1]), cmd, age))
    return out


def proc_table_with_age(uptime_s=None):
    """[(pid, ppid, cmdline, age_seconds_or_None)] for every readable process, Linux or the `ps` fallback."""
    if os.path.isdir("/proc"):
        if uptime_s is None:
            try:
                with open("/proc/uptime", encoding="utf-8") as f:
                    uptime_s = float(f.read().split()[0])
            except (OSError, ValueError, IndexError):
                uptime_s = None
        return _proc_table_with_age_linux(uptime_s)
    return _proc_table_with_age_ps()


def resolve_anchor(table=None):
    """The single pid this sweep may descend from, or None (refuse) -- never a guess.

    `WORKLIST_HARNESS_PID` overrides for tests, matching `wl_liveness.harness_ancestors`'s own convention. Otherwise `CLAUDE_PID` (harness-reported) must AGREE with an independent comm-walk from this hook's own pid before either is trusted; disagreement or either one failing to resolve refuses.
    """
    override = os.environ.get("WORKLIST_HARNESS_PID", "")
    if override.isdigit():
        return int(override)
    if table is None:
        table = wl_liveness.proc_table()
    if not table:
        return None
    parents = {pid: ppid for pid, ppid, _cmd in table}
    claude_pid_env = os.environ.get("CLAUDE_PID", "")
    env_pid = int(claude_pid_env) if claude_pid_env.isdigit() else None
    walk_pid = None
    cur: int | None = os.getpid()
    for _ in range(8):
        cur = parents.get(cur)
        if not cur or cur <= 1:
            break
        if _read_comm(cur) == "claude":
            walk_pid = cur
            break
    if env_pid is not None and walk_pid is not None and env_pid == walk_pid:
        return env_pid
    return None


def descendants(anchor_pid, table_with_age):
    """[(pid, ppid, cmdline, age)] for every transitive descendant of `anchor_pid`, BFS over the ppid->children map. `anchor_pid` itself is never included."""
    children: dict[Any, Any] = {}
    for pid, ppid, cmdline, age in table_with_age:
        children.setdefault(ppid, []).append((pid, ppid, cmdline, age))
    out, seen, queue = [], {anchor_pid}, [anchor_pid]
    while queue:
        cur = queue.pop()
        for row in children.get(cur, ()):
            pid = row[0]
            if pid in seen:
                continue
            seen.add(pid)
            out.append(row)
            queue.append(pid)
    return out


_TASK_OUTPUT = re.compile(r"/tasks/([A-Za-z0-9_-]+)\.output$")


def _stdout_task(pid):
    """The background task id whose `tasks/<id>.output` this pid writes to (fd 1 or 2), or None."""
    for fd in (1, 2):
        try:
            target = os.readlink("/proc/%d/fd/%d" % (pid, fd))
        except OSError:
            continue
        m = _TASK_OUTPUT.search(target)
        if m:
            return m.group(1)
    return None


def bookkept(rows, live_ids, stdout_task=_stdout_task):
    """The pids that belong to a task the harness lists as running: a process whose stdout (or an ancestor's, within `rows`) is that task's `tasks/<id>.output`.

    2026-09-24: the sweep reported 21 "orphans" that were the process trees of two LISTED tasks (an M-live run's `devbox exec -> run-legacy.sh -> docker exec` chain and a writer's `pytest -n 8`), and blocked every stop on them.
    """
    if not live_ids:
        return set()
    parent = {pid: ppid for pid, ppid, _c, _a in rows}
    owned: dict[Any, bool] = {}

    def is_owned(pid, depth=0):
        if pid in owned:
            return owned[pid]
        task = stdout_task(pid)
        if task is not None:
            owned[pid] = task in live_ids
            if owned[pid]:
                return True
        up = parent.get(pid)
        owned[pid] = bool(
            up is not None and up in parent and depth < 64 and is_owned(up, depth + 1)
        )
        return owned[pid]

    return {pid for pid, _pp, _c, _a in rows if is_owned(pid)}


ORPHAN, WAIT_LOOP, DUPLICATE_WAIT, FINISHED_AGENT, LIVE_WORK, STDIN_STARVED, STALLED = (
    "orphan",
    "wait-loop",
    "duplicate-wait",
    "finished-agent",
    "live-work",
    "stdin-starved",
    "stalled",
)

# The syscalls whose first argument is the fd being read, per machine, for `/proc/<pid>/syscall` (first field): read, readv, pread64, splice, copy_file_range (a `cat` from a pipe blocks in splice, measured 2026-11-29). An unknown machine skips that read and falls back to wchan.
_GENERIC_READS = frozenset({"63", "65", "67", "76", "285"})
_READ_NR = {
    "x86_64": frozenset({"0", "19", "17", "275", "326"}),
    "aarch64": _GENERIC_READS,
    "arm64": _GENERIC_READS,
    "riscv64": _GENERIC_READS,
}
# Kernel wait channels of a blocked read, per fd kind.
_READ_WCHAN = {
    "socket": frozenset({"unix_stream_read_generic", "unix_stream_data_wait", "sk_wait_data"}),
    "pipe": frozenset({"pipe_read", "pipe_wait", "pipe_wait_readable"}),
}


def _fd0(pid):
    """The link target of `pid`'s fd 0 (`socket:[N]`, `pipe:[N]`, `/dev/null`, a path), or None. Never raises."""
    try:
        return os.readlink("/proc/%d/fd/0" % pid)
    except OSError:
        return None


def _stdin_blocked(pid):
    """fd 0's target when `pid` is blocked reading fd 0 and fd 0 is a socket or pipe, else None. Linux /proc only; any failed read answers None.

    `/proc/<pid>/syscall` names the syscall and its fd exactly, but needs ptrace access (Yama's ptrace_scope refuses it for a non-child, measured 2026-11-29). Without it the wait channel must be a read on fd 0's kind, and no other fd open for reading may be of that kind, so the blocked read can only be fd 0's."""
    fd0 = _fd0(pid)
    if not fd0 or not fd0.startswith(("socket:", "pipe:")):
        return None
    kind = fd0.split(":", 1)[0]
    nr = _READ_NR.get(platform.machine())
    if nr is not None:
        try:
            with open("/proc/%d/syscall" % pid, encoding="ascii", errors="replace") as f:
                parts = f.read().split()
            if parts and parts[0] != "running":
                return fd0 if parts[0] in nr and int(parts[1], 16) == 0 else None
        except (OSError, ValueError, IndexError):
            pass
    try:
        with open("/proc/%d/wchan" % pid, encoding="ascii", errors="replace") as f:
            wchan = f.read().strip()
        if wchan not in _READ_WCHAN[kind]:
            return None
        for fd in os.listdir("/proc/%d/fd" % pid):
            if fd == "0":
                continue
            path = "/proc/%d/fd/%s" % (pid, fd)
            if os.readlink(path).startswith(kind + ":") and _fd_reads(pid, fd):
                return None
    except OSError:
        return None
    return fd0


def _fd_reads(pid, fd):
    """True unless `/proc/<pid>/fdinfo/<fd>` shows the descriptor was opened write-only. The link's own mode (`lstat` on `/proc/<pid>/fd/<n>`) says nothing about how the descriptor was opened, so the open flags are read; an unreadable fdinfo counts as readable, the side that reports nothing."""
    try:
        with open("/proc/%d/fdinfo/%s" % (pid, fd), encoding="ascii", errors="replace") as f:
            for line in f:
                if line.startswith("flags:"):
                    return int(line.split()[1], 8) & os.O_ACCMODE != os.O_WRONLY
    except (OSError, ValueError, IndexError):
        pass
    return True


def _cpu_ticks(pid):
    """utime+stime of `pid` in clock ticks, or None. Never raises."""
    try:
        with open("/proc/%d/stat" % pid, "rb") as f:
            after = f.read().decode("utf-8", "replace").rsplit(")", 1)[-1].split()
        return int(after[11]) + int(after[12])
    except (OSError, ValueError, IndexError):
        return None


def _out_mtime(pid):
    """The mtime of the `tasks/<id>.output` file `pid` writes (fd 1 or 2), or None."""
    for fd in (1, 2):
        try:
            target = os.readlink("/proc/%d/fd/%d" % (pid, fd))
        except OSError:
            continue
        if _TASK_OUTPUT.search(target):
            try:
                return os.stat(target).st_mtime
            except OSError:
                return None
    return None


def cpu_state_path():
    """`<TMP>/claude-worklist/bgsweep-cpu.json`: the last CPU sample per declared task tree, the temp root the worklist uses."""
    return os.path.join(
        os.environ.get("TMPDIR") or tempfile.gettempdir(), "claude-worklist", "bgsweep-cpu.json"
    )


def _sample_pid_alive(key):
    """False when the pid a `<task>:<pid>` sample key names has no `/proc` entry; True when it cannot be told."""
    try:
        pid = int(key.rsplit(":", 1)[-1])
    except ValueError:
        return False
    return os.path.isdir("/proc/%d" % pid) if os.path.isdir("/proc") else True


def _load_state(path):
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _save_state(path, data):
    """Write the samples atomically; a failed write loses one sample, never the stop."""
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        # mkstemp opens a fresh 0600 file with O_EXCL: a predictable name in the shared temp dir could be a symlink planted to redirect the write (review ba79b18f.6).
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=".bgsweep-cpu-", suffix=".tmp")
        try:
            try:
                f = os.fdopen(fd, "w", encoding="utf-8")
            except BaseException:
                os.close(fd)  # fdopen did not take the descriptor over (review 17b17fdb.2)
                raise
            with f:
                json.dump(data, f)
            os.replace(tmp, path)
        except BaseException:
            with contextlib.suppress(OSError):
                os.unlink(tmp)
            raise
    except OSError:
        pass


class Finding(NamedTuple):
    pid: int
    pgid: int | None
    age_min: float | None
    cmd: str  # the command as typed (the harness wrapper peeled off)
    kind: str  # ORPHAN, WAIT_LOOP, DUPLICATE_WAIT, FINISHED_AGENT, LIVE_WORK, STDIN_STARVED or STALLED
    target: str  # the polled probe for the two wait kinds, the owning agent id for FINISHED_AGENT, the live descendant's command for LIVE_WORK, what blocks for STDIN_STARVED
    note: str  # the target file's state, or the agent's quiet time; for LIVE_WORK, why the shell would otherwise have been reported; for STALLED, "" (the `target` text carries how long nothing moved); "" when nothing is known
    origin: str = ""  # for LIVE_WORK, the kind the shell alone would have had (ORPHAN or FINISHED_AGENT); "" otherwise
    task: str = ""  # the harness task id whose output the shell writes, when one maps ("" otherwise): the TaskStop target


class Findings(list):
    """findings()'s answer: the [Finding] list, plus `unread`, which names a read the sweep could not make ("" when every read answered). A list, so a caller that only iterates reads it as before; `unread` is not yet consumed by any caller; it is there for the stop to name in a check-read-failed advisory (agent/plans/PLAN-silent-failure-sweep.md SF7)."""

    def __init__(self, rows=(), unread: str = ""):
        super().__init__(rows)
        self.unread = unread


# Legitimately long work, by command shape. Each entry names its exemption; see the module docstring. A tool name counts only as a WORD (`_W`): never inside a path or a file name, so `until [ -s /tmp/ms-render-ar.log ]` or a probe under `/tmp/pytest-of-<user>/` stays a poll (the first draft matched both).
_W = r"(?<![\w/.-])%s(?![\w-])"
LONG_WORK = (
    ("wake timer", wl_wake.WAKER_RE),
    ("ci-trace --wait", re.compile(r"\bci-trace(?:\.py)?\b.*\s--wait\b")),
    ("wl_prreview --wait", re.compile(r"\bwl_prreview(?:\.py)?\b.*\s--wait\b")),
    ("wl_wait", re.compile(r"\bwl_wait\.py\b")),
    (
        "render",
        re.compile(
            "|".join(_W % w for w in ("render", "remotion", "ffmpeg")) + r"|\btutorials\s+video\b"
        ),
    ),
    (
        "test run",
        re.compile(
            "|".join(_W % w for w in ("pytest", "vitest", "playwright", r"vm:check"))
            + r"|\bnpm\s+(?:run\s+)?test\b|\bnpm\s+run\s+ci\b|\bgo\s+test\b"
        ),
    ),
)


def long_work(cmd):
    """The name of the LONG_WORK exemption `cmd` matches, or ""."""
    for name, rx in LONG_WORK:
        if rx.search(cmd or ""):
            return name
    return ""


# A descendant whose program is one of these is waiting, not working: the sleep of a wait loop, its probe, or a reporting command after it. A shell layer is a container, judged by its own descendants.
_WAIT_PROGS = frozenset(
    {
        "sleep",
        "grep",
        "egrep",
        "fgrep",
        "rg",
        "test",
        "[",
        "[[",
        "ls",
        "tail",
        "head",
        "cat",
        "wc",
        "stat",
        "true",
        "false",
        ":",
        "date",
        "echo",
        "printf",
        "inotifywait",
    }
)
_SHELL_PROGS = frozenset({"bash", "sh", "dash", "zsh"})
_ASSIGN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")


def _program(cmd):
    """The basename of the program `cmd` runs, past an `env` prefix and leading VAR=value assignments."""
    words = (cmd or "").split()
    while words and (words[0] == "env" or words[0].endswith("/env") or _ASSIGN.match(words[0])):
        words = words[1:]
    return os.path.basename(words[0]) if words else ""


def live_command(rows, pid):
    """The command of the first descendant of `pid` (within `rows`) that is real work, or "" when every descendant only waits.

    Waiting: a `_WAIT_PROGS` program, a shell layer (`bash`, `sh`, ...: its own descendants decide), and the wake timer. Anything else is work, LONG_WORK included: killing a test run throws work away as surely as killing an archive verify.
    """
    children: dict[Any, list[Any]] = {}
    for row in rows:
        children.setdefault(row[1], []).append(row)
    seen, queue = {pid}, [pid]
    while queue:
        cur = queue.pop(0)
        for row in children.get(cur, ()):
            if row[0] in seen:
                continue
            seen.add(row[0])
            queue.append(row[0])
            cmd = inner_command(row[2])
            prog = _program(cmd)
            if prog in _WAIT_PROGS or prog in _SHELL_PROGS or wl_wake.WAKER_RE.search(cmd):
                continue
            return cmd
    return ""


_EVAL = re.compile(r"\beval '")
_EVAL_END = "' < /dev/null"


def inner_command(cmdline):
    """The command as typed: the payload of the harness's `... && eval '<cmd>' < /dev/null && pwd -P ...` wrapper, its quoting undone; the cmdline itself when there is no wrapper."""
    m = _EVAL.search(cmdline or "")
    if not m:
        return (cmdline or "").strip()
    end = cmdline.rfind(_EVAL_END)
    if end <= m.end():
        return cmdline[m.end() :].strip()
    return cmdline[m.end() : end].replace("'\"'\"'", "'").replace("'\\''", "'").strip()


_LOOP = re.compile(
    r"^(?:cd\s+\S+\s*(?:&&|;)\s*)*(?:until|while)\s+(?P<cond>.+?)\s*(?:;|\n)\s*do\b(?P<body>.*?)"
    r"(?:;|\n)\s*done\b(?P<tail>.*)$",
    re.DOTALL,
)
_SPLIT = re.compile(r"\s*(?:;|&&|\|\||\n)\s*")
_BODY_OK = re.compile(
    r"^(?:sleep\s+\S+|:|true|break|fi|else|if\s+.+|then(?:\s+(?:break|:|true|exit\b.*))?"
    r"|echo\b[^>]*|printf\b[^>]*|\[\[?\s.*|test\s.*|)$",
    re.DOTALL,
)
_TAIL_OK = re.compile(
    r"^(?:cat|tail|head|echo|printf|ls|wc|grep|jq|true|date|stat|du|:|exit)\b.*$|^$", re.DOTALL
)
_PATH = re.compile(r"(/[^\s'\"\]\)]+)")


def wait_target(cmd):
    """The normalised probe of a PURE wait loop, or "" when `cmd` is anything else.

    Pure: the command is one `until|while` loop (an optional leading `cd`), its body only sleeps and tests, and what follows `done` only reports (`cat`, `tail`, `echo`, ...). A loop that gates real work after it, or does work inside it, is not pure; a loop whose probe is LONG_WORK is a retry around real work, not a poll.
    """
    m = _LOOP.match((cmd or "").strip())
    if not m:
        return ""
    cond, body, tail = m.group("cond"), m.group("body"), m.group("tail").strip()
    if long_work(cond):
        return ""
    stmts = [x for x in _SPLIT.split(body.strip()) if x]
    if not any(x.startswith("sleep") for x in stmts) or not all(_BODY_OK.match(x) for x in stmts):
        return ""
    if tail:
        if not re.match(r"^(?:;|&&|\|\||\n)", tail):
            return ""
        if not all(_TAIL_OK.match(x) for x in _SPLIT.split(tail) if x):
            return ""
    return re.sub(r"\s+", " ", cond).strip()


def _target_note(target, now=None):
    """`<path>: N bytes, unchanged M min` for the first absolute path in the probe, or ""."""
    m = _PATH.search(target or "")
    if not m:
        return ""
    try:
        st = os.stat(m.group(1))
    except OSError:
        return "%s: absent" % m.group(1)
    now = time.time() if now is None else now
    return "%s: %d bytes, unchanged %d min" % (
        m.group(1),
        st.st_size,
        max(0, int((now - st.st_mtime) / 60)),
    )


def _polled_file(target):
    """The file the probe `target` polls, as an existing path: its first absolute path, or when that is absent the path it extends by a suffix (`run.log` for `run.log.time`, which `/usr/bin/time -o` writes only at the end while the job streams into `run.log`). None when neither exists."""
    m = _PATH.search(target or "")
    if not m:
        return None
    path = m.group(1)
    while True:
        if os.path.isfile(path):
            return path
        head, sep, ext = path.rpartition(".")
        if not sep or not head or "/" in ext or head.endswith("/"):
            return None
        path = head


def _target_growing(target, now=None):
    """True when the file the probe polls (`_polled_file`) changed within BGSWEEP_AGE_MIN: the job it waits on is still writing."""
    path = _polled_file(target)
    if path is None:
        return False
    try:
        mtime = os.stat(path).st_mtime
    except OSError:
        return False
    now = time.time() if now is None else now
    return now - mtime < BGSWEEP_AGE_MIN * 60


def _pgid(pid):
    """The process group of `pid`, or None. Never raises."""
    try:
        with open("/proc/%d/stat" % pid, "rb") as f:
            return int(f.read().decode("utf-8", "replace").rsplit(")", 1)[-1].split()[2])
    except (OSError, ValueError, IndexError):
        try:
            return os.getpgid(pid)
        except (OSError, AttributeError):
            return None


def is_kill_order(f):
    """True when finding `f` is a shell to kill; False for live work, which is adopted or left to finish."""
    return f.kind not in (LIVE_WORK, STALLED)


def kill_command(f):
    """The exact command that ends finding `f`: TaskStop on the task for a stdin-starved shell whose output names one; else the whole group when the row leads its own group (a harness task is started with setsid, so the group is the task and nothing else), else the pid. "" for live work, which is never a kill order."""
    if not is_kill_order(f):
        return ""
    if f.kind == STDIN_STARVED and f.task:
        return "TaskStop %s" % f.task
    if f.pgid is not None and f.pgid == f.pid:
        return "kill -- -%d" % f.pid
    return "kill %d" % f.pid


def describe(f):
    """One phrase naming why finding `f` is reported."""
    if f.kind == WAIT_LOOP:
        why = "pure wait loop past %d min, polling %s" % (BGSWEEP_AGE_MIN, f.target)
    elif f.kind == DUPLICATE_WAIT:
        why = "duplicate wait loop: a newer one polls the same %s" % f.target
    elif f.kind == FINISHED_AGENT:
        why = "launched by sub-agent %s, which has finished" % f.target
    elif f.kind == LIVE_WORK:
        why = "unowned live work: %s, adopt or let finish" % f.target
    elif f.kind == STDIN_STARVED:
        why = "can never finish: %s" % f.target
    elif f.kind == STALLED:
        why = "stalled: task %s, %s" % (f.task or "?", f.target)
    else:
        why = "undeclared: no running task owns it"
    return "%s (%s)" % (why, f.note) if f.note else why


def live_work_report(found):
    """The once-only advisory body for the LIVE_WORK and STALLED findings in `found`, or "" when there is none. Age-free on purpose: an unchanged set renders the same text every stop, so the advisory queue shows it once (a stalled task's age is in whole hours, so it returns at most hourly)."""
    rows = [
        "    pid %d: %s\n        %s\n" % (f.pid, describe(f), f.cmd[:160])
        for f in sorted((f for f in found if f.kind == LIVE_WORK), key=lambda f: f.pid)
    ]
    stalled = [
        "    pid %d: %s\n        %s\n" % (f.pid, describe(f), f.cmd[:160])
        for f in sorted((f for f in found if f.kind == STALLED), key=lambda f: f.pid)
    ]
    body = ""
    if rows:
        body += (
            "%d UNOWNED LIVE WORK SHELL(S) UNDER THIS SESSION'S OWN HARNESS (no kill order):\n%s"
            "Each shell has a descendant doing real work, so it is not killed. Adopt it (read its "
            "output when it ends) or let it finish.\n" % (len(rows), "".join(rows))
        )
    if stalled:
        body += (
            "%d STALLED BACKGROUND TASK(S) UNDER THIS SESSION'S OWN HARNESS (no kill order):\n%s"
            "Each declared task is past %d min, its output has not changed for %d min and its whole "
            "process tree used no CPU in that time. Read what it waits on; stop it with TaskStop if "
            "nothing will ever answer.\n"
            % (len(stalled), "".join(stalled), STALL_AGE_MIN, STALL_QUIET_MIN)
        )
    return body


def findings(
    table_with_age=None,
    anchor_table=None,
    live_ids=None,
    stdout_task=_stdout_task,
    owners=None,
    pgid_of=_pgid,
    target_note=_target_note,
    stdin_blocked=_stdin_blocked,
    fd0_of=_fd0,
    cpu_of=_cpu_ticks,
    out_mtime=_out_mtime,
    cpu_state=None,
    now=None,
    target_growing=_target_growing,
):
    """Findings ([Finding]) for this session's harness: undeclared orphans, stdin-starved shells declared or not, and the declared shapes no declaration excuses (module docstring). The /proc readers (`stdin_blocked`, `fd0_of`, `cpu_of`, `out_mtime`) are injectable for the suite; `cpu_state` is the sample file's path (default `cpu_state_path()`). Empty when the anchor cannot be resolved (a refusal, by design); empty with `unread` set when the process table cannot be read, and `unread` names a failed owner read while the other findings stand.

    `owners` is a callable `owners({task id: age seconds}) -> ({task id: agent id}, {finished agent ids}, {agent id: quiet minutes})`, `owner_context` bound to the event in the hook. It is called only when a declared, non-loop, non-LONG_WORK task is old enough to matter, so a quiet stop reads no transcript. A row with age=None (unreadable start time) is an orphan "age unknown" when undeclared, never treated as 0 or as infinite; the declared kinds need a known age.
    """
    if table_with_age is None:
        table_with_age = proc_table_with_age()
    if not table_with_age:
        # This hook is itself a process, so an empty table is a failed read, never a clean one.
        return Findings(
            unread="the process table read came back empty, so no background shell was checked"
        )
    anchor_source = (
        anchor_table
        if anchor_table is not None
        else [(p, pp, c) for p, pp, c, _a in table_with_age]
    )
    anchor = resolve_anchor(anchor_source)
    if anchor is None:
        return []
    limit = BGSWEEP_AGE_MIN * 60
    rows = descendants(anchor, table_with_age)
    owned = bookkept(rows, set(live_ids or ()), stdout_task)
    out: list[Finding] = []
    now = time.time() if now is None else now

    def emit(pid, age, cmdline, kind, target="", note="", task=""):
        # An orphan or a finished agent's shell with a working descendant is live work: the reason it was reported rides the note, and no kill command is ordered. The note drops the agent's quiet time, which changes every stop, so the once-only advisory stays once-only.
        origin = ""
        if kind in (ORPHAN, FINISHED_AGENT):
            work = live_command(rows, pid)
            if work:
                note = describe(Finding(pid, None, None, "", kind, target, ""))
                origin, kind, target = kind, LIVE_WORK, work
        out.append(
            Finding(
                pid,
                pgid_of(pid),
                (age / 60.0) if age is not None else None,
                inner_command(cmdline),
                kind,
                target,
                note,
                origin,
                task or "",
            )
        )

    # STDIN-STARVED, declared or not: a descendant blocked reading the harness's own stdin (the task's top row's fd 0, so a pipe the command built itself never counts) with no CPU. Reported once per task, at the task's top row, naming the blocked process and its shell.
    parent = {pid: ppid for pid, ppid, _c, _a in rows}
    row_of = {r[0]: r for r in rows}
    task_memo: dict[int, Any] = {}

    def task_at(pid):
        if pid not in task_memo:
            task_memo[pid] = stdout_task(pid)
        return task_memo[pid]

    def chain(pid):
        cur = pid
        while cur in row_of:
            yield cur
            cur = parent[cur]

    starved_cover: set[int] = set()
    for pid, _pp, cmdline, age in rows:
        if age is None or age < limit or any(p in starved_cover for p in chain(pid)):
            continue
        fd0 = stdin_blocked(pid)
        if not fd0:
            continue
        top = list(chain(pid))[-1]
        if top == pid or fd0_of(top) != fd0 or cpu_of(pid) != 0:
            continue
        task = next((t for t in (task_at(p) for p in chain(pid)) if t), None)
        report = top
        if task:
            report = next(p for p in chain(pid) if task_at(p) == task)
            for p in chain(report):
                if task_at(p) == task:
                    report = p
        shell = next(
            (p for p in list(chain(pid))[1:] if _program(row_of[p][2]) in _SHELL_PROGS),
            None,
        )
        what = "`%s` (pid %d%s) blocks reading the harness stdin %s, no CPU in %d min" % (
            _program(inner_command(cmdline)) or "?",
            pid,
            (", under shell %d" % shell) if shell is not None else "",
            fd0,
            int(age / 60),
        )
        # LIVE WORK IS NEVER A KILL ORDER: TaskStop ends the whole task, so a busy sibling of the blocked process (everything under the report row except it and its own children) keeps the task alive and the finding is not made (review ba79b18f.1).
        blocked_tree = {pid, *(r[0] for r in descendants(pid, rows))}
        if live_command([r for r in rows if r[0] not in blocked_tree], report):
            continue
        starved_cover.add(report)
        starved_cover.update(r[0] for r in descendants(report, rows))
        emit(report, row_of[report][3], row_of[report][2], STDIN_STARVED, what, "", task or "")

    # UNDECLARED: every unowned row old enough, collapsed to the top of each flagged subtree (one kill ends the rest). The wake timer is split out of the declared set by the hook itself, so it is excused here by shape.
    # LONG_WORK is excused here as well, with its whole subtree: an undeclared `ci-trace --wait` or render is a long run by shape, and its `sleep` child must not be reported on its own.
    exempt = {
        pid
        for pid, _pp, cmd, _age in rows
        if wl_wake.WAKER_RE.search(cmd) or long_work(inner_command(cmd))
    }
    grew = True
    while grew:
        grew = False
        for pid, ppid, _cmd, _age in rows:
            if ppid in exempt and pid not in exempt:
                exempt.add(pid)
                grew = True
    flagged = {
        pid
        for pid, _pp, _cmd, age in rows
        if pid not in owned
        and (age is None or age >= limit)
        and pid not in exempt
        and pid not in starved_cover
    }
    for pid, ppid, cmd, age in rows:
        if pid in flagged and ppid not in flagged:
            emit(pid, age, cmd, ORPHAN)
    # DECLARED: one candidate per harness task, the topmost row writing that task's output (its parent writes elsewhere). Not "the anchor's direct child": a wrapper on PATH (a `bash` shim) can put a layer between, and the task is still the row that owns the output.
    live = set(live_ids or ())
    task_of = {pid: stdout_task(pid) for pid, _pp, _c, _a in rows if pid in owned}
    tops = [r for r in rows if task_of.get(r[0]) in live and task_of.get(r[1]) != task_of.get(r[0])]
    waits = []
    candidates = []
    for pid, _pp, cmdline, age in tops:
        cmd = inner_command(cmdline)
        if wl_wake.WAKER_RE.search(cmd) or pid in starved_cover:
            continue
        target = wait_target(cmd)
        if target:
            waits.append((pid, age, cmdline, target))
            continue
        task = task_of.get(pid)
        if task and age is not None and age >= limit and not long_work(cmd):
            candidates.append((pid, age, cmdline, task))
    judged: set[int] = set()
    unread = ""
    if candidates and owners is not None:
        try:
            owner_of, finished, quiet = owners({t: a for _p, a, _c, t in candidates})
        except Exception as exc:
            # The undeclared orphans and wait loops above stand on their own reads, so they are still reported; only the finished-agent judgement of these candidates is lost, and that loss is named.
            owner_of, finished, quiet = {}, set(), {}
            unread = (
                "the owner read failed (%s: %s), so %d declared shell(s) past %d min were not checked for a finished sub-agent"
                % (type(exc).__name__, exc, len(candidates), BGSWEEP_AGE_MIN)
            )
        for pid, age, cmdline, task in candidates:
            agent = (owner_of or {}).get(task)
            if agent and agent in (finished or ()):
                q = (quiet or {}).get(agent)
                judged.add(pid)
                emit(
                    pid,
                    age,
                    cmdline,
                    FINISHED_AGENT,
                    agent,
                    ("agent quiet %d min" % q) if q is not None else "",
                )
    # STALLED: a declared task past STALL_AGE_MIN whose output and whole tree stood still for STALL_QUIET_MIN. Advice only; the samples persist per task so the next stop can date a tree that stopped spending CPU.
    quiet_s = STALL_QUIET_MIN * 60
    state = None
    fresh: dict[str, Any] = {}
    for pid, age, cmdline, task in candidates:
        if pid in judged or age < STALL_AGE_MIN * 60:
            continue
        mt = out_mtime(pid)
        if mt is None or now - mt < quiet_s:
            continue
        ticks = [cpu_of(p) for p in [pid, *(r[0] for r in descendants(pid, rows))]]
        if ticks[0] is None:
            continue
        total = sum(t for t in ticks if t is not None)
        if state is None:
            state = _load_state(cpu_state or cpu_state_path())
        key = "%s:%d" % (task, pid)
        prev = state.get(key) if isinstance(state.get(key), dict) else None
        if prev is not None and prev.get("cpu") == total:
            since = float(prev.get("since") or now)
        elif prev is None and total == 0:
            since = now - age
        else:
            since = now
        fresh[key] = {"cpu": total, "since": since}
        if now - since >= quiet_s:
            emit(
                pid,
                age,
                cmdline,
                STALLED,
                "%d h old, output unchanged and no CPU for over %d h"
                % (int(age / 3600), int(min(now - mt, now - since) / 3600)),
                "",
                task,
            )
    if state is not None:
        # The file holds the last sample of every task tree, so a task this stop skipped (output recently written, under the threshold) keeps its sample for the next stop; only a tree whose pid is gone is dropped (review ba79b18f.2).
        kept = {
            k: v
            for k, v in state.items()
            if k not in fresh and isinstance(v, dict) and _sample_pid_alive(k)
        }
        _save_state(cpu_state or cpu_state_path(), {**kept, **fresh})
    newest: dict[str, float] = {}
    for _pid, age, _c, target in waits:
        if age is not None and (target not in newest or age < newest[target]):
            newest[target] = age
    count: dict[str, int] = {}
    for _pid, _age, _c, target in waits:
        count[target] = count.get(target, 0) + 1
    for pid, age, cmdline, target in waits:
        if age is not None and age >= limit:
            # THE ONLY WAITER ON A DETACHED JOB (2026-12-07). `until grep -q '^rc=' /tmp/wn-owed/proofcycle-1538.log.time; do sleep 60; done` waits on a job started with `setsid nohup`, which the harness does not own and never reports ending; the loop is the session's one notification. While it is the only waiter on its target and the polled file still grows, it is not a kill order.
            if count[target] == 1 and target_growing(target):
                continue
            emit(pid, age, cmdline, WAIT_LOOP, target, target_note(target))
        elif age is not None and newest.get(target, age) < age:
            emit(pid, age, cmdline, DUPLICATE_WAIT, target, target_note(target))
    return Findings(out, unread)


def sweep(table_with_age=None, anchor_table=None, live_ids=None, stdout_task=_stdout_task):
    """[(pid, age_min_or_None, cmdline)] -- the undeclared shells alone (orphans, and the undeclared ones reclassified as live work), the shape this module first shipped with. `findings()` is the full report."""
    return [
        (f.pid, f.age_min, f.cmd)
        for f in findings(
            table_with_age, anchor_table, live_ids, stdout_task, pgid_of=lambda _p: None
        )
        if ORPHAN in (f.kind, f.origin)
    ]


def owner_context(event, cwd, session_id, task_ages, now=None):
    """({task id: agent id}, {finished agent ids}, {agent id: quiet minutes}) for the shells in `task_ages` ({task id: age seconds}). Raises on a failed read (wl_roster, a transcript); findings() catches it, keeps every other finding and names the loss in `unread`.

    The link is the `"backgroundTaskId":"<id>"` an agent's transcript records when it launches a shell (wl_roster.shell_waiters reads the same). Only transcripts written since the oldest of these shells could have started are read. FINISHED: the event does not list the agent as running, `wl_roster.proven_finished` holds, and the transcript has been quiet BGSWEEP_AGE_MIN.
    """
    import wl_roster as R

    task_ids = {str(t) for t in task_ages or () if t}
    if not task_ids:
        return {}, set(), {}
    now = time.time() if now is None else now
    metas = R.load_metas(R.session_subagents_dir(cwd, session_id))
    running = {
        str(b.get("id") or "")
        for b in (event.get("background_tasks") or [])
        if isinstance(b, dict) and b.get("type") == "subagent" and b.get("status") == "running"
    }
    # A transcript last written before the oldest shell started cannot have launched it.
    since = now - max(float(a or 0) for a in task_ages.values()) - 60
    owners: dict[str, str] = {}
    finished: set[str] = set()
    quiet: dict[str, int] = {}
    for aid, m in metas.items():
        jsonl = m.get("jsonl")
        try:
            mtime = jsonl.stat().st_mtime
        except (OSError, AttributeError):
            continue
        if mtime < since:
            continue
        # No OSError guard: the stat above just answered, so a failed read is a real read failure, which findings() names (docstring) instead of dropping this agent's finished judgement without a word.
        data = jsonl.read_bytes()
        hit = False
        for mm in re.finditer(rb'"backgroundTaskId":"([A-Za-z0-9_-]+)"', data):
            sid = mm.group(1).decode()
            if sid in task_ids:
                owners[sid] = aid
                hit = True
        if not hit:
            continue
        quiet[aid] = int((now - mtime) / 60)
        if (
            aid not in running
            and now - mtime >= BGSWEEP_AGE_MIN * 60
            and R.proven_finished(jsonl, now, m.get("name", ""), cwd, session_id)
        ):
            finished.add(aid)
    return owners, finished, quiet
