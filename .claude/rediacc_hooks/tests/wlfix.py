"""The fixture layer for the worklist Stop-hook control suite, ported from bash.

REPLACES `.claude/hooks/stop/worklist-cases/_harness.sh`, which was the ONE copy of every fixture helper for a 16,000-line bash suite whose whole subject is Python: `worklist.py` and the `wl_*` modules beside it. The suite drove that Python through `python3 "$HOOK"` and asserted on its stdout with `grep -qF`, so every helper below is the same subprocess call with the same
environment; what moves is the language the assertions are written in, not what is executed. Since PLAN-ciquick-cpu.md W18 that call is a fork of a parent that has the standard library imported already, rather than a fresh interpreter; the hook, its argv, stdin, environment, cwd and `sys.path` are the call's own (`_ForkParent` below says what is and is not shared).

WHY THE SANDBOX IS REBUILT PER TEST RATHER THAN SHARED. The bash suite carried one `$BASE` for all 802 cases and `setup()` began with `rm -rf "$BASE"`, so a case that forgot the call inherited its predecessor's world. pytest gives each test its own `tmp_path`, which makes that inheritance unrepresentable instead of merely discouraged, and the cases that DELIBERATELY chain (a second
stop on an unmoved world, a third that trips the stuck detector) chain inside one test function, where the sequence is visible in one place.

THE AMBIENT SCRUB IS STILL LOAD-BEARING and is done here rather than once at import. The hook reads ~65 `WORKLIST_*` knobs; a value exported in the shell that launched pytest silently retunes it, and `CLAUDE_CODE_SESSION_ID` is worse than that. Since v19 every `<me>` argument is checked against the real session id (`wl_core.check_me`), which resolves `WORKLIST_SESSION_ID` first and
`CLAUDE_CODE_SESSION_ID` second. Run from inside a Claude session with the ambient id live, every fixture prefix mismatches and the call sites refuse: mass breakage that looks like a broken feature. Run with it unset, `check_me` takes its silent-pass path and every identity case passes VACUOUSLY, a green proving nothing. The second is the dangerous one, because it is green.
`WORKLIST_SESSION_ID` is therefore pinned to the fixture id, and the identity module carries the meta-control that proves the scrub happened.
"""

from __future__ import annotations

import atexit
import importlib
import json
import os
import pathlib
import re
import shutil
import stat
import subprocess
import sys
import time
from typing import Any

from rediacc_ci import paths

# The hook under test, and the directory `wl_*` imports resolve against.
STOP_DIR = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "stop"
HOOK = STOP_DIR / "worklist.py"

# The suite's own session, and the prefix every `<me>` argument uses.
SID = "deadbeef-1111-2222-3333-444444444444"
ME = "deadbeef"
# The one fake GitHub origin the fixture repos are given, so a test that needs a remote names it from here instead of repeating the literal (check:ci-literal-sources R2b, 2026-10-03).
FAKE_ORIGIN = "https://github.com/fake/repo.git"

# THE WAKE-UP TIMER A COMPLIANT SESSION RUNS (wl_wake). Since the `wake-timer` invariant, a stop waiting on background work with no timer blocks, so every fixture that plants running tasks would otherwise measure that block instead of the behaviour under test. `with_waker` adds one, mirroring the world the hook now requires; a case about the timer itself sets `fix.waker = False`.
WAKER_TASK = {
    "id": "wake0001",
    "type": "shell",
    "status": "running",
    "description": "session wake-up timer",
    "command": "python3 .claude/hooks/stop/wl_wake.py deadbeef --minutes 30",
}


def with_waker(tasks, waker: bool = True) -> list:
    """`tasks` plus the session timer when any task is running and none is a timer yet."""
    tasks = list(tasks or [])
    running = [t for t in tasks if t.get("status") == "running"]
    has = any("wl_wake.py" in str(t.get("command") or "") for t in tasks)
    if waker and running and not has:
        tasks.append(dict(WAKER_TASK))
    return tasks


# A STATE.md fresh enough and well-shaped enough to satisfy the gate. Keeps the literal phrase "ci-overhaul session" (the PostCompact cases grep for it in the additionalContext) and carries the mandatory '## Next action' and '## Big pieces' sections.
STATE_BODY = """You are picking up the ci-overhaul session driving PR #543 to green on branch 0728-2. Round 23 went red on a dead-shell finding, now fixed by running the stop-gate suite from test-hooks.sh. The rediacc-autopilot App already exists and is validated, so never report it as blocked on the operator.

## Next action

Push and watch the run, then bump the submodule pointers to the squash commits before the merge chain.

## Big pieces

none: the fixture project carries no plan with an open box."""

# ONE live cron by default: the enforced shape is a single work loop, and a second cron fires `many-work-crons`.
DEFAULT_CRONS = [{"id": "w", "schedule": "17 * * * *"}]

# Reset by `setup()` for the reason the bash comment gave: a plain assignment in one case leaked into the next two and silently suppressed a check.
RESET_KNOBS = (
    "WORKLIST_OUTQ_MAX",
    "WORKLIST_BIGPIECES_LATCH_MIN",
    "WORKLIST_SUBMODULE_LATCH_MIN",
    "WORKLIST_BG_OUTPUT_DIR",
    "WORKLIST_HARNESS_PID",
    "WORKLIST_PROJECTS_DIR",
    "WORKLIST_DEAD_HOURS",
    "WORKLIST_ARCHIVE_HOURS",
    "WORKLIST_AGENT_HINT_MAX_PER_SESSION",
    "WORKLIST_AGENT_HINT_MIN_SCORE",
    "WORKLIST_AGENT_HINT_MIN_MARGIN",
    "WORKLIST_HINTS_FILE",
)

BIN_ONLY = ("python3", "sh", "bash", "cat", "date")


def scrubbed_environ() -> dict[str, str]:
    """`os.environ` with every knob the suite must not inherit removed."""
    out = {}
    for key, value in os.environ.items():
        if key.startswith("WORKLIST_"):
            continue
        # CLAUDE_PROJECT_DIR: `python()` pins the fixture root with `setdefault`, which an inherited value wins against, so a suite launched from a live session sent every CLI call to the REAL checkout (worklist #04a74a81; the root conftest drops it too, this keeps the fixture right on its own).
        if key in (
            "CLAUDE_CODE_SESSION_ID",
            "CLAUDE_SESSION_ID",
            "CLAUDE_PID",
            "CLAUDE_PROJECT_DIR",
        ):
            continue
        out[key] = value
    return out


def short(sha):
    """The shortest form of at least ten characters that holds a letter: a run of digits alone reads as a number, never as a commit, and about one id in a hundred begins with ten digits. For every cut sha a test types into a sentence."""
    return next(sha[:n] for n in range(10, 41) if not sha[:n].isdigit())


def peer_id(prefix: str) -> str:
    """The full session id a fixture PREFIX stands for."""
    return "%s-1111-2222-3333-444444444444" % prefix


def decision_of(raw: str) -> str:
    """The hook's verdict, defaulting to `allow` exactly as the bash reader did."""
    text = raw.strip()
    if not text:
        return "allow"
    try:
        return json.loads(text).get("decision", "allow")
    except (ValueError, AttributeError):
        return "allow"


def mk_section(owner: str, minutes_ago: float, body: str) -> str:
    """One stamped `## SESSION` section, backdated by `minutes_ago`."""
    stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - minutes_ago * 60))
    return "## SESSION %s %s\n\n%s\n" % (owner, stamp, body.strip())


def section_now(owner: str, body: str) -> str:
    """One section stamped now."""
    return mk_section(owner, 0, body)


def import_wl(name: str):
    """Import a `wl_*` module from the hook directory, as the bash `python3 -c` did."""
    paths.on_sys_path(STOP_DIR)
    return __import__(name)


# ONE PRE-IMPORTED PARENT PER PYTEST PROCESS, AND A FORK PER CASE (PLAN-ciquick-cpu.md W18). Every hook call used to be a fresh `python3 worklist.py`: an interpreter start plus about 800 ms of imports under load, of which about 310 ms is the standard library (measured 2026-11-23 with `-X importtime`), paid again by each of the suite's thousands of calls. The parent
# below imports that standard-library set ONCE and forks a child per call; the child applies the call's environment, cwd, argv, stdin and `sys.path` as a fresh interpreter would (the parent's own `-c` entry, '', is left out of BASE_PATH, so the caller's cwd is never on the path), then runs the hook as `__main__`. What only an interpreter start can set (START_ONLY_KNOBS, the hash seed) is the parent's, so a case that asks for another value runs fresh.
#
# THE HOOK'S OWN MODULES ARE NEVER PRE-IMPORTED, and that is the line that keeps this honest. 31 `wl_*` modules read a WORKLIST_* knob into a module constant at import (`BGSWEEP_AGE_MIN = int(os.environ.get(...))` and the like), and several register atexit or signal work at import. Imported in the parent, they would freeze the parent's environment into every child. So the
# child imports `worklist.py` and everything under `.claude` and `.ci` fresh, with the case's environment already in place; only modules from the interpreter's own library, which read no WORKLIST_* knob, come from the parent.
#
# EXIT IS A NORMAL EXIT. The child joins non-daemon threads and runs its atexit handlers (the resource recorder runs at the exit of every hook process) before `os._exit`, and an uncaught exception prints the traceback from the hook's own frame down, as a fresh interpreter would, with exit code 1.
_PRELOAD = (
    "ast base64 bisect bz2 calendar collections contextlib copy dataclasses datetime difflib dis "
    "enum fcntl fnmatch functools glob grp hashlib heapq hmac importlib inspect io ipaddress "
    "itertools json keyword locale lzma math operator pathlib pwd random re reprlib secrets select "
    "selectors shlex shutil signal socket struct subprocess tarfile tempfile threading tokenize "
    "tomllib traceback typing urllib.parse warnings weakref zlib"
)

_FORK_SERVER = r"""
import importlib, json, os, sys
for _name in %(preload)r.split():
    try:
        importlib.import_module(_name)
    except ImportError:
        pass
import atexit, io, runpy, tempfile, threading, time, traceback

_pp = set(p for p in os.environ.get("PYTHONPATH", "").split(os.pathsep) if p)
BASE_PATH = [p for p in sys.path if p and p not in _pp]
SCRATCH = tempfile.mkdtemp(prefix="wlfix-fork-")
reply = os.fdopen(os.dup(1), "w", encoding="utf-8")
devnull = os.open(os.devnull, os.O_RDWR)
os.dup2(devnull, 1)


def child(req, out_path, err_path, in_path):
    os.chdir(req["cwd"])
    os.environ.clear()
    os.environ.update(req["env"])
    time.tzset()
    tempfile.tempdir = None
    hook = req["argv"][0]
    extra = [os.path.abspath(p) for p in req["env"].get("PYTHONPATH", "").split(os.pathsep) if p]
    seen, path = set(), []
    for entry in [os.path.dirname(os.path.abspath(hook)), *extra, *BASE_PATH]:
        if entry not in seen:
            seen.add(entry)
            path.append(entry)
    sys.path[:] = path
    sys.dont_write_bytecode = bool(req["env"].get("PYTHONDONTWRITEBYTECODE"))
    sys.argv = list(req["argv"])
    for fd, name, flags in ((0, in_path, os.O_RDONLY), (1, out_path, os.O_WRONLY), (2, err_path, os.O_WRONLY)):
        handle = os.open(name, flags)
        os.dup2(handle, fd)
        os.close(handle)
    sys.stdin = open(0, "r", encoding="utf-8", closefd=False)
    sys.stdout = open(1, "w", encoding="utf-8", closefd=False)
    sys.stderr = open(2, "w", encoding="utf-8", errors="backslashreplace", closefd=False)
    sys.__stdin__, sys.__stdout__, sys.__stderr__ = sys.stdin, sys.stdout, sys.stderr
    code = 0
    try:
        runpy.run_path(hook, run_name="__main__")
    except SystemExit as exc:
        if exc.code is None:
            code = 0
        elif isinstance(exc.code, int):
            code = exc.code
        else:
            print(exc.code, file=sys.stderr)
            code = 1
    except BaseException as exc:
        tb = exc.__traceback__
        while tb is not None and os.path.abspath(tb.tb_frame.f_code.co_filename) != os.path.abspath(hook):
            tb = tb.tb_next
        traceback.print_exception(type(exc), exc, tb or exc.__traceback__)
        code = 1
    try:
        threading._shutdown()
        atexit._run_exitfuncs()
    finally:
        # A flush that fails is said on fd 2 and turns a clean exit into 1 (c0cc1b2d.4): a truncated output file must not read back under the hook's own exit code.
        for label, stream in (("stdout", sys.stdout), ("stderr", sys.stderr)):
            try:
                stream.flush()
            except Exception as exc:
                os.write(2, ("wlfix fork child: flushing %%s failed (%%s: %%s)\n" %% (label, type(exc).__name__, exc)).encode("utf-8", "replace"))
                code = code or 1
        os._exit(code & 0xFF)


for line in sys.stdin:
    req = json.loads(line)
    out_path = os.path.join(SCRATCH, "out")
    err_path = os.path.join(SCRATCH, "err")
    in_path = os.path.join(SCRATCH, "in")
    with open(in_path, "w", encoding="utf-8") as handle:
        handle.write(req["stdin"])
    for name in (out_path, err_path):
        open(name, "w").close()
    pid = os.fork()
    if pid == 0:
        try:
            child(req, out_path, err_path, in_path)
        except BaseException:
            # A failure before the hook runs (chdir, the environment, the fd setup) lands in the case's stderr file with its traceback, never as a bare rc 70 (c0cc1b2d.3).
            try:
                with open(err_path, "a", encoding="utf-8") as handle:
                    handle.write("wlfix fork child failed before the hook ran:\n")
                    traceback.print_exc(file=handle)
            finally:
                os._exit(70)
        finally:
            os._exit(70)
    _, status = os.waitpid(pid, 0)
    rc = os.waitstatus_to_exitcode(status)
    with open(out_path, encoding="utf-8", errors="surrogateescape") as handle:
        out = handle.read()
    with open(err_path, encoding="utf-8", errors="surrogateescape") as handle:
        err = handle.read()
    reply.write(json.dumps({"rc": rc, "out": out, "err": err}) + "\n")
    reply.flush()
import shutil
shutil.rmtree(SCRATCH, ignore_errors=True)
""" % {"preload": _PRELOAD}


# THE PARENT'S OWN ENVIRONMENT IS THE PYTEST PROCESS'S AS IMPORTED, never the case's that happens to start it. A case that monkeypatches the fixture's env into os.environ (test_wl_stop_speed_reads.py's `memo`, TMPDIR among it) and is the first to call a hook started the parent with that TMPDIR, so SCRATCH lived inside that case's fixture directory; once the directory went, the next case's request died writing `in` and read as "the wlfix fork parent died". Each child still gets its case's environment from the request.
_PARENT_ENV = dict(os.environ)

# THE KNOBS AN INTERPRETER READS ONLY AT START. A forked child keeps the parent's: its hash secret is fixed before any request arrives (c0cc1b2d.2). A case that sets one to a value the parent does not hold (a case omitting it keeps the parent's, whatever the pytest process holds, 5fb22d3c.1) runs as a fresh `python3 <hook>` instead, so it gets what a fresh interpreter gives. `random` and `tempfile` need no such route: `random` reseeds in a forked child (os.register_at_fork) and tempfile's name sequence rebuilds its generator when the pid changes.
START_ONLY_KNOBS = ("PYTHONHASHSEED",)


class _ForkParent:
    """The pre-imported parent of this pytest process, started on first use and stopped at exit."""

    proc: subprocess.Popen | None = None
    served = 0

    @classmethod
    def run(cls, argv: list[str], stdin: str, env: dict[str, str]) -> tuple[int, str, str]:
        if any(k in env and env[k] != _PARENT_ENV.get(k) for k in START_ONLY_KNOBS):
            fresh = subprocess.run(
                [sys.executable, *argv],
                input=stdin,
                env=env,
                cwd=os.getcwd(),
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="surrogateescape",
                check=False,
            )
            return fresh.returncode, fresh.stdout, fresh.stderr
        if cls.proc is None or cls.proc.poll() is not None:
            cls.proc = subprocess.Popen(
                [sys.executable, "-c", _FORK_SERVER],
                env=_PARENT_ENV,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                text=True,
                encoding="utf-8",
            )
            atexit.register(cls.stop)
        to_parent, from_parent = cls.proc.stdin, cls.proc.stdout
        if to_parent is None or from_parent is None:
            raise RuntimeError("the wlfix fork parent was started without its pipes")
        request = {"argv": argv, "stdin": stdin, "env": env, "cwd": os.getcwd()}
        to_parent.write(json.dumps(request) + "\n")
        to_parent.flush()
        line = from_parent.readline()
        if not line:
            raise RuntimeError(
                "the wlfix fork parent died (rc %r) while running %r; rerun the case to see "
                "whether the hook or the parent is at fault" % (cls.proc.poll(), argv)
            )
        reply = json.loads(line)
        cls.served += 1
        return reply["rc"], reply["out"], reply["err"]

    @classmethod
    def stop(cls) -> None:
        if cls.proc is not None and cls.proc.poll() is None:
            if cls.proc.stdin is not None:
                cls.proc.stdin.close()
            try:
                cls.proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                cls.proc.kill()


class Result:
    """One hook invocation: its stdout, its stderr and its exit code."""

    def __init__(self, stdout: str, stderr: str, rc: int):
        self.out = stdout
        self.err = stderr
        self.rc = rc
        # Set by Fixture.python on a Stop event: exit 0 AND this stop rewrote a `.lastevent-` file, i.e. the battery really ran.
        self.battery_ran = False

    @property
    def decision(self) -> str:
        return decision_of(self.out)

    def __contains__(self, needle: str) -> bool:
        return needle in self.out


class Fixture:
    """The sandbox `_harness.sh` built, with one method per bash helper."""

    def __init__(self, base: pathlib.Path):
        self.base = base
        self.hook = HOOK
        self.sid = SID
        # Exported suite-wide immediately after the scrub, for the reason the bash comment gave: every case passes `deadbeef` as its `<me>`, so one export arms the identity check for all of them.
        self.env: dict[str, str] = scrubbed_environ()
        self.env["WORKLIST_SESSION_ID"] = SID
        # The sandbox copies the hooks without a `.ci` beside them, and wl_proc (the judge's `claude -p` launch) imports rediacc_ci for its process-group runner, so the real `.ci` is put on the hook's path here instead of being inherited from whoever launched pytest (it was lost under check:ci-pytest and in the ci:quick clone).
        self.env["PYTHONPATH"] = os.pathsep.join(
            [str(paths.ci_dir())] + ([self.env["PYTHONPATH"]] if self.env.get("PYTHONPATH") else [])
        )
        self.bg = "[]"
        self.waker = True
        self.crons = json.dumps(DEFAULT_CRONS)
        self.judge_mode = "off"
        self.cadence = "off"
        self.gha = ""
        self.wl = base / "placeholder.md"

    @property
    def proj(self) -> pathlib.Path:
        return self.base / "proj"

    @property
    def transcript(self) -> pathlib.Path:
        return self.base / "t.jsonl"

    @property
    def events(self) -> pathlib.Path:
        """The legacy event log beside the worklist markdown."""
        return self.stem(".events.jsonl")

    @property
    def sessions(self) -> pathlib.Path:
        """The session-brief ledger beside the worklist markdown."""
        return self.stem(".sessions")

    @property
    def store_dir(self) -> pathlib.Path:
        return pathlib.Path(self.env.get("WORKLIST_STORE_DIR", str(self.base / "store")))

    def settings(self, note=None, **kw) -> None:
        """Write `kw` (`effort="on"`, the one key the fence takes; `note` its ` -- <note>`, which `effort="off"` carries as `pause: <why>`) into the fixture project's agent/plans/QUEUE.md settings block, through `wl_planqueue.set_settings`, the verb's own writer. A bool becomes on|off; anything else is stringified."""
        paths.on_sys_path(STOP_DIR)
        wl_planqueue = importlib.import_module("wl_planqueue")

        path = self.proj / wl_planqueue.QUEUE_REL
        path.parent.mkdir(parents=True, exist_ok=True)
        text = (
            path.read_text(encoding="utf-8") if path.is_file() else "# Plan queue\n\n## Promoted\n"
        )
        updates = {
            k: (("on" if v else "off") if isinstance(v, bool) else str(v)) for k, v in kw.items()
        }
        path.write_text(wl_planqueue.set_settings(text, updates, note), encoding="utf-8")

    @property
    def table(self) -> pathlib.Path:
        """The fixture project's own effort table, which the Stop hook reads before the one beside it."""
        return self.proj / ".claude" / "config" / "effort.json"

    def pin_table(self) -> None:
        """Write the fixture's effort table: the shipped one with every row outside the FLOOR turned `on`."""
        doc = json.loads((STOP_DIR.parent.parent / "config" / "effort.json").read_text("utf-8"))
        for row in doc["checks"].values():
            if row.get("block") != "floor":
                row["block"] = "on"
        doc.pop("tuned", None)
        self.table.parent.mkdir(parents=True, exist_ok=True)
        self._pinned = json.dumps(doc, indent=2) + "\n"
        self.table.write_text(self._pinned, encoding="utf-8")

    def _yield_table(self) -> None:
        """A case that points the fixture at a COPY of the hook with a table of its own (`<copy>/../../config/effort.json`, planted or mutated by the case) is about that table: the pinned one is removed before the run so the copy's answers. A table the case itself wrote into the project (`shipped_table`, or its own bytes) is left alone."""
        beside = pathlib.Path(self.hook).resolve().parents[2] / "config" / "effort.json"
        if pathlib.Path(self.hook) == HOOK or not beside.is_file() or not self.table.is_file():
            return
        if self.table.read_text(encoding="utf-8") == getattr(self, "_pinned", None):
            self.table.unlink()

    def shipped_table(self) -> None:
        """Replace the fixture's effort table with the shipped one, byte for byte, for a case about the shipped marks."""
        self.table.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(STOP_DIR.parent.parent / "config" / "effort.json", self.table)

    def stem(self, suffix: str) -> pathlib.Path:
        """A sibling of the worklist markdown, e.g. `.reggate-deadbeef`."""
        return pathlib.Path(str(self.wl)[: -len(".md")] + suffix)

    def state_file(self, owner: str = ME) -> pathlib.Path:
        return self.proj / "agent" / owner / "STATE.md"

    def owner_state_file(self, owner: str) -> pathlib.Path:
        """The file that OWNS `owner`'s section.

        A real session (deadbeef, cafe1234) writes its own agent/<owner>/STATE.md, while a PLANTED pseudo-owner exists only as a heading inside the default session's document, which is how those cases fabricate a peer without running one.
        """
        own = self.state_file(owner)
        return own if own.is_file() else self.state_file(ME)

    def wl_events(self) -> str:
        """The WHOLE store: every writer file plus the legacy log the reader unions."""
        parts: list[Any] = []
        store = self.store_dir
        if store.is_dir():
            parts.extend(path.read_text(encoding="utf-8") for path in sorted(store.glob("*.jsonl")))
        if self.events.is_file():
            parts.append(self.events.read_text(encoding="utf-8"))
        return "".join(parts)

    def setup(self) -> None:
        """Rebuild the fixture world and reset EVERY knob `run()` reads."""
        self.bg = "[]"
        self.waker = True
        self.crons = json.dumps(DEFAULT_CRONS)
        self.judge_mode = "off"
        self.cadence = "off"
        # PINNED, NOT INHERITED. The hook no-ops when GITHUB_ACTIONS=true, so a suite that inherits the ambient value passes locally and silently no-ops in CI, where the empty output reads as a failure.
        self.gha = ""
        for knob in RESET_KNOBS:
            self.env.pop(knob, None)
        # Same pin for every direct hook/CLI call (python()), not only stop_env().
        self.env["GITHUB_ACTIONS"] = self.gha

        if self.base.exists():
            shutil.rmtree(self.base)
        for rel in ("proj/.git", "tmp/claude-worklist", "tasks/session-deadbeef"):
            (self.base / rel).mkdir(parents=True, exist_ok=True)

        # PINNED: unset, every stop starts the real `rediacc_ci.dev.gitlab_backup --run` detached (`wl_checks.gitlab_backup_tick`). Its failure reaches `last.json` after a timing-dependent delay, so a later stop spoke `GITLAB BACKUP FAILED` in some runs only, wrote agent/ledgers/ into the fixture repo and put it in the judge's fix-set (the `test_wl_judge_fixset_scope` flap of 2026-12-17). A fresh passing last run keeps the tick from starting a child and keeps it silent.
        (self.base / "proj/.git/rediacc-gitlab-backup.last.json").write_text(
            json.dumps({"ok": True, "ts": "2026-01-01T00:00:00Z", "errors": []}), encoding="utf-8"
        )

        # THE STORE GOES OUTSIDE THE FIXTURE REPO, and AFTER the rmtree above: several cases build a real git repo at proj/ and assert on ITS state, and a store written inside it made those cases fail for a reason that had nothing to do with what they test.
        store = self.base / "store"
        store.mkdir(parents=True, exist_ok=True)
        self.env["WORKLIST_STORE_DIR"] = str(store)
        # EXPORTED BESIDE IT, and the pairing is the point: the store has two halves, the writer files under WORKLIST_STORE_DIR and everything still resolved from the worklist path under TMPDIR. One call that straddled the two wrote three fixture items into the operator's real worklist.
        self.env["TMPDIR"] = str(self.base / "tmp")
        # The fixture .git is a plain directory, so `git symbolic-ref` exits 128 and every branch-dependent check would be SKIPPED as no-branch.
        self.env["WORKLIST_AGENT_BRANCH"] = "agenttest"
        # PINNED INTO THE FIXTURE: unset, the unread-reports surface reads the OPERATOR'S REAL report store on every stop in this suite.
        self.env["WORKLIST_REPORTS_DIR"] = str(self.base / "reports")
        # PINNED for the same reason: unset, the specialist-agent matcher scores every case against the operator's real .claude/agents, so a verdict would change whenever somebody edited an agent description.
        (self.base / "agents").mkdir(parents=True, exist_ok=True)
        self.env["WORKLIST_AGENTS_DIR"] = str(self.base / "agents")
        # PINNED for the same reason: unset, the trapguard error and fire ledgers (wl_trapfires) are read from the operator's real ~/.claude/trapguard, so one live rule error would block every case in this suite.
        self.env["TRAPGUARD_DIR"] = str(self.base / "trapguard")

        (self.proj / "agent" / ME).mkdir(parents=True, exist_ok=True)
        (self.proj / ".agent").mkdir(parents=True, exist_ok=True)

        slug = re.sub(r"[^A-Za-z0-9._-]", "_", str(self.proj)).lstrip("_")
        self.wl = self.base / "tmp" / "claude-worklist" / ("%s.md" % slug)
        self.wl.write_text("", encoding="utf-8")
        # THE EFFORT TABLE IS PINNED INTO THE FIXTURE (`wl_effort.use` reads a project's own table first): every graded row of the shipped table reads `on` here, so a case about a mechanism (the cadence, the rotation, a lease, the guide) keeps its verdict when the operator or the tuner moves a row to `advise` or `none`. A case about the shipped table plants it with `shipped_table()`.
        self.pin_table()
        # The fixture QUEUE.md names the fail-safe level, so `--queue-set` finds a file and a block. CADENCE OFF BY DEFAULT rides `self.cadence` into WORKLIST_CADENCE (see `run`): the fence takes `effort` alone (agent/plans/PLAN-simple-two-tree-loop.md B5).
        self.settings(effort="on")

        self.transcript.write_text(
            json.dumps({"type": "user", "message": {"content": "go"}}) + "\n", encoding="utf-8"
        )

        binonly = self.base / "binonly"
        binonly.mkdir(parents=True, exist_ok=True)
        (self.base / "nohome").mkdir(parents=True, exist_ok=True)
        for name in BIN_ONLY:
            found = shutil.which(name)
            if found:
                link = binonly / name
                if link.is_symlink() or link.exists():
                    link.unlink()
                link.symlink_to(found)

    def say(self, text: str) -> None:
        """One assistant TEXT block.

        Does NOT imply a turn boundary, and must not: several cases depend on two `say` calls landing in ONE turn, which is exactly the shape that once hid a '## Remaining' section from this hook.
        """
        self.append_transcript(
            {"type": "assistant", "message": {"content": [{"type": "text", "text": text}]}}
        )

    def used_tool(self, name: str) -> None:
        """One assistant record whose only block is a tool_use.

        A gate whose subject is the difference between announcing a tool call and making one cannot be tested without it. Like `say`, this implies no turn boundary.
        """
        self.append_transcript(
            {
                "type": "assistant",
                "message": {
                    "content": [{"type": "tool_use", "id": "tu_1", "name": name, "input": {}}]
                },
            }
        )

    def operator_says(self, text: str) -> None:
        """A REAL operator turn carrying words.

        The shape is the one `wl_admit._is_operator_turn` recognises: type=user, content a STRING, and NO isMeta. Hook feedback carries isMeta:true and tool results carry an array, and neither is a person speaking.
        """
        self.append_transcript({"type": "user", "message": {"content": text}})

    def newturn(self) -> None:
        """A fresh user record; `transcript_tail` only reads back to the last one."""
        self.append_transcript({"type": "user", "message": {"content": "go"}})

    def append_transcript(self, record: dict) -> None:
        with self.transcript.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record) + "\n")

    def task(self, ident, status: str, subject: str, blocked_by: str = "") -> None:
        payload = {
            "id": str(ident),
            "status": status,
            "subject": subject,
            "blockedBy": blocked_by.split(",") if blocked_by else [],
        }
        path = self.base / "tasks" / "session-deadbeef" / ("%s.json" % ident)
        path.write_text(json.dumps(payload) + "\n", encoding="utf-8")

    def mk_agent(self, name: str, description: str) -> None:
        """One fixture agent in the corpus.

        INVENTED NOUNS ONLY in the cases: a fixture that borrows the real agents' vocabulary would pass or fail depending on prose nobody thinks of as test data, which is the coupling WORKLIST_AGENTS_DIR removes.
        """
        body = "---\nname: %s\ndescription: %s\ntools: Bash\nmodel: opus\n---\nbody text\n" % (
            name,
            description,
        )
        (self.base / "agents" / ("%s.md" % name)).write_text(body, encoding="utf-8")

    def add_item(self, line: str) -> None:
        """Append one raw markdown line to the fixture worklist."""
        with self.wl.open("a", encoding="utf-8") as handle:
            handle.write(line + "\n")

    def plant_state(self, body: str) -> None:
        """Plant a STATE.md DIRECTLY on disk, bypassing `--state`.

        The CLI refuses a badly-shaped body at write time, so piping one through it produces no file and the previous document survives. The Stop check's shape detection must still work regardless, because a document can reach that path without the CLI.
        """
        self.state_file().write_text(body, encoding="utf-8")

    def plant_doc(self, body: str) -> None:
        """The same raw plant, named for a whole multi-section DOCUMENT."""
        self.plant_state(body)

    def age_state(self, owner: str, minutes_ago: float) -> None:
        """Backdate that section's heading stamp.

        The heading stamp is the age source now, so touching the file's mtime no longer ages a section written by `--state`: it moves the FALLBACK. This RAISES when the owner's heading is not there rather than aging nothing and passing quietly.
        """
        path = self.owner_state_file(owner)
        stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - minutes_ago * 60))
        text = path.read_text(encoding="utf-8")
        new, count = re.subn(
            r"(?m)^(##[ \t]+SESSION[ \t]+%s\b)[ \t]*.*$" % re.escape(owner),
            lambda m: m.group(1) + " " + stamp,
            text,
        )
        if count != 1:
            raise AssertionError(
                "age_state: expected ONE '## SESSION %s' heading, found %d" % (owner, count)
            )
        path.write_text(new, encoding="utf-8")

    def section_of(self, owner: str) -> str:
        """That owner's section rendered, or the empty string."""
        store = import_wl("wl_store")
        path = self.owner_state_file(owner)
        try:
            text = path.read_text(encoding="utf-8")
            mtime = path.stat().st_mtime
        except OSError:
            return ""
        for section in store.agent_state_parse(text, mtime):
            if section["owner"] == owner:
                return store.agent_state_render([section])
        return ""

    def state_as(self, prefix: str, body: str) -> None:
        """Write STATE.md as ANOTHER session, LOUDLY on failure.

        The tool refuses to create a session folder, so the peer's directory is made first. And the refusal is raised rather than swallowed: a peer body two characters under the floor was once silently refused, and three cases then asserted the ABSENCE of a section that had never been written.
        """
        (self.proj / "agent" / prefix).mkdir(parents=True, exist_ok=True)
        env = dict(self.env)
        env["WORKLIST_SESSION_ID"] = peer_id(prefix)
        result = self.python(["--state", prefix], stdin=body, env=env)
        if result.rc != 0:
            raise AssertionError(
                "FIXTURE BROKEN: state_as %s was refused (rc=%d): %s"
                % (prefix, result.rc, (result.out + result.err)[:200])
            )

    def hand_now(self) -> None:
        """The canonical fresh handover document for the default session."""
        self.python(["--state", ME], stdin=STATE_BODY)

    def brief_now(self, who: str = ME, text: str = "doing the thing") -> None:
        self.brief_at(who, 0, text)

    def brief_at(self, who: str, minutes_ago: float, text: str = "old") -> None:
        stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - minutes_ago * 60))
        with self.sessions.open("a", encoding="utf-8") as handle:
            handle.write("%s %s %s\n" % (who, stamp, text))

    def brief_other(self, prefix: str) -> None:
        """A fresh brief for another live session."""
        self.brief_at(prefix, 0, "other session")

    def phantom_store(self, prefix: str, age_minutes: float) -> None:
        """Plant three events by `prefix` at that age, each owning one open item."""
        stamp = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - age_minutes * 60))
        with self.events.open("a", encoding="utf-8") as handle:
            for index in range(3):
                handle.write(
                    json.dumps(
                        {
                            "ev": "add",
                            "id": "ph%s%d" % (prefix[:4], index),
                            "at": stamp,
                            "by": prefix,
                            "s": " ",
                            "o": prefix,
                            "t": "phantom-owned item %d" % index,
                        }
                    )
                    + "\n"
                )

    def shim_judge(self, regression_gate: str = "") -> None:
        """A canned `claude` on the fixture PATH that always says stop."""
        payload: dict[str, Any] = {
            "is_error": False,
            "structured_output": {"verdict": "stop", "reason": "ok", "next_action": "none"},
        }
        if regression_gate:
            payload["structured_output"]["regression_gate"] = json.loads(regression_gate)
        script = self.base / "binonly" / "claude"
        script.write_text(
            "#!/bin/bash\necho %s\n" % json.dumps(json.dumps(payload)), encoding="utf-8"
        )
        script.chmod(script.stat().st_mode | stat.S_IEXEC)

    def git(self, *args: str):
        return subprocess.run(
            ["git", *args], cwd=str(self.proj), capture_output=True, text=True, check=False
        )

    def reg_repo(self) -> pathlib.Path:
        """A git repo with one base commit; the marker will init at this HEAD."""
        self.git("init", "-q")
        self.git("config", "user.email", "t@t")
        self.git("config", "user.name", "t")
        # The repo's own .gitignore carries `.ci/cache/`, where every stop's ops-health refresh (wl_opshealth) writes its log and lock; without it each stop leaves an untracked `.ci/` that the fix-set reads as the lead's work.
        info = self.proj / ".git" / "info"
        info.mkdir(parents=True, exist_ok=True)
        (info / "exclude").write_text(".ci/cache/\n", encoding="utf-8")
        (self.proj / "base.txt").write_text("base\n", encoding="utf-8")
        self.git("add", "-A")
        self.git("commit", "-qm", "chore: base")
        return self.marker()

    def marker(self) -> pathlib.Path:
        """The regression-gate marker for the default session."""
        return self.stem(".reggate-deadbeef")

    def fixcommit(self, relative: str, subject: str) -> None:
        target = self.proj / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("a", encoding="utf-8") as handle:
            handle.write("x\n")
        self.git("add", "-A")
        self.git("commit", "-qm", subject)

    def python(self, argv: list[str], stdin: str = "", env: dict | None = None) -> Result:
        base = dict(env or self.env)
        base.setdefault("CLAUDE_PROJECT_DIR", str(self.proj))
        base.setdefault("WORKLIST_TASKS_DIR", str(self.base / "tasks"))
        # A Stop event (no argv): snapshot the `.lastevent-` files so check_quiet can tell a battery that ran and had nothing to say from a hook that died before deciding.
        before = self._lastevents() if not argv else None
        self._yield_table()
        rc, out, err = _ForkParent.run([str(self.hook), *argv], stdin, base)
        got = Result(out, err, rc)
        if before is not None:
            got.battery_ran = rc == 0 and self._lastevents() != before
        return got

    def _lastevents(self) -> dict:
        out = {}
        for path in self.wl.parent.glob(self.wl.stem + ".lastevent-*.json"):
            try:
                out[path.name] = path.stat().st_mtime_ns
            except OSError:
                continue
        return out

    def cli(self, *argv: str, env: dict | None = None, stdin: str = "") -> Result:
        """Drive the worklist CLI against the fixture store."""
        return self.python(list(argv), stdin=stdin, env=env)

    def cli_as(self, prefix: str, *argv: str, stdin: str = "") -> Result:
        """Drive the CLI as ANOTHER session, without leaking that id onward."""
        env = dict(self.env)
        env["WORKLIST_SESSION_ID"] = peer_id(prefix)
        return self.python(list(argv), stdin=stdin, env=env)

    def event(self, session_id: str | None = None) -> str:
        return json.dumps(
            {
                "session_id": session_id or self.sid,
                "cwd": str(self.proj),
                "transcript_path": str(self.transcript),
                "session_crons": json.loads(self.crons),
                "background_tasks": with_waker(json.loads(self.bg), self.waker),
            }
        )

    def stop_env(self, extra: dict | None = None) -> dict[str, str]:
        env = dict(self.env)
        env["CLAUDE_PROJECT_DIR"] = str(self.proj)
        env["WORKLIST_TASKS_DIR"] = str(self.base / "tasks")
        env["WORKLIST_JUDGE"] = self.judge_mode
        env["WORKLIST_CADENCE"] = self.cadence
        env["GITHUB_ACTIONS"] = self.gha
        if extra:
            env.update(extra)
        return env

    def run(self, extra_env: dict | None = None, event: str | None = None) -> Result:
        """Feed the hook a Stop event and return its raw verdict.

        CADENCE OFF BY DEFAULT, deliberately (`self.cadence` is `off`, sent as WORKLIST_CADENCE, the wl_checks.cadence_on seam): the cadence stands the hook down for one turn after it demanded and the session answered, so any case shaped block, then a new say, then a block would see a pause instead of the second block. The dedicated cadence tests set it on explicitly.
        """
        return self.python([], stdin=event or self.event(), env=self.stop_env(extra_env))

    def run_as(self, prefix: str, extra_env: dict | None = None) -> Result:
        """Drive a Stop event as ANOTHER live session.

        Both the event's session_id and WORKLIST_SESSION_ID move together, exactly as they do for a real peer: the whole point of the per-session STATE.md rule is that two sessions on one branch get DIFFERENT verdicts.
        """
        sid = peer_id(prefix)
        extra = dict(extra_env or {})
        extra["WORKLIST_SESSION_ID"] = sid
        return self.python([], stdin=self.event(sid), env=self.stop_env(extra))

    def runj(self, extra_env: dict | None = None) -> Result:
        """Like `run` but with the shim `claude` on PATH and the judge ON."""
        extra = dict(extra_env or {})
        extra["PATH"] = "%s:%s" % (self.base / "binonly", self.env.get("PATH", ""))
        extra["WORKLIST_JUDGE"] = "on"
        return self.python([], stdin=self.event(), env=self.stop_env(extra))

    def post_compact(self, extra_env: dict | None = None) -> Result:
        payload = json.dumps({"session_id": self.sid, "cwd": str(self.proj)})
        env = dict(self.env)
        env["CLAUDE_PROJECT_DIR"] = str(self.proj)
        if extra_env:
            env.update(extra_env)
        return self.python(["--post-compact"], stdin=payload, env=env)

    def check(
        self, want: str, needle: str, label: str = "", result: Result | None = None
    ) -> Result:
        """`check <label> <expect-decision> <must-contain>` from the bash harness."""
        got = result if result is not None else self.run()
        if got.decision != want or needle not in got.out:
            raise AssertionError(self.why(label, want, got, needle))
        return got

    def check_as(self, prefix: str, want: str, needle: str, label: str = "") -> Result:
        return self.check(want, needle, label, result=self.run_as(prefix))

    def checkj(self, want: str, needle: str, label: str = "") -> Result:
        return self.check(want, needle, label, result=self.runj())

    def check_absent(
        self, want: str, needle: str, label: str = "", result: Result | None = None
    ) -> Result:
        got = result if result is not None else self.run()
        if got.decision != want or needle in got.out:
            raise AssertionError(self.why(label, want, got, needle))
        return got

    def check_quiet(self, needle: str, label: str = "", result: Result | None = None) -> Result:
        """DECISION-AGNOSTIC absence, which still refuses to pass on an UNPROVEN silence.

        A needle is trivially absent from nothing, so an empty stdout is accepted only with proof the battery RAN: exit 0, and a `.lastevent-*.json` written by this very stop (run_stop writes it on every full battery, before any verdict). A hook that died before deciding writes none, which is the vacuity this suite exists to catch.

        Since 2026-09-24 a clean stop with nothing to report is a legitimate zero-byte allow: the poll-backoff advisory that used to fill such stops is gone. Before, an empty stdout was refused outright.
        """
        got = result if result is not None else self.run()
        if not got.out.strip() and not got.battery_ran:
            raise AssertionError(
                "%s: the needle %r is absent, but the hook produced NO output and no proof the battery ran (rc=%d). err: %s"
                % (label or "check_quiet", needle, got.rc, got.err[:200])
            )
        if needle in got.out:
            raise AssertionError(self.why(label, got.decision, got, needle))
        return got

    def why(self, label: str, want: str, got: Result, needle: str) -> str:
        return "%s (want=%s got=%s, needle %r %s)\n  out: %s\n  err: %s" % (
            label or "check",
            want,
            got.decision,
            needle,
            "present" if needle in got.out else "MISSING",
            got.out[:400],
            got.err[:300],
        )


def quoted(out: str) -> str:
    """The part of a blocked stop's output that QUOTES checks in full, i.e. everything before the named rotating tail.

    Since 2026-09-24 ("One quoted + others named") every outstanding rotating check is NAMED on one line under `ALSO OUTSTANDING, NAMED`, so a case asserting which check a stop QUOTED must look above that heading, not at the whole output."""
    return out.split("ALSO OUTSTANDING, NAMED", 1)[0]
