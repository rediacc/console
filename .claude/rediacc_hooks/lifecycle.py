#!/usr/bin/env python3
"""One hook command per (event, matcher) pattern, and the table that says what it runs.

WHAT CHANGED AND WHY. `.claude/settings.json` used to register 30 command entries over 11 distinct (event, matcher) patterns: a jq check and a python3 check were copied into all three PreToolUse chains and into PostToolUse/Bash, and seven lifecycle hooks sat in groups of one under a null matcher. The harness forks a process per entry, so the cost was paid on every tool call.
`PATTERNS` below is that wiring, moved out of the settings file: the file now names ONE command per pattern and this module runs the rest, in the order the file declared them.

THE TABLE IS THE RECORD, so nothing about the old shape is lost. `flat_commands()` returns the exact command sequence a pattern ran before the collapse, which is what `.ci/scripts/quality/check_hooks_resolvable.py` resolves, what `tests/test_dispatch.py` derives guard positions from, and what `tests/test_settings_collapse.py` compares against the settings file. A member dropped
from the table is therefore a failure in four places rather than a guard that quietly stopped running.

WHY A BASH HEAD SITS IN FRONT OF FOUR OF THEM. One of the two checks is the check that python3 exists, so it may never be Python; `.claude/hooks/chain-head.sh` says so in its own header. A pattern that begins with it therefore cannot begin with this module, and that head is the minimum that can: the two checks inlined, then this runner. The seven patterns that never ran those two
checks are not given them here, because adding a refusal a pattern did not have is a behaviour change and this collapse is not one.

WHAT IT REPRODUCES, MEMBER FOR MEMBER. The harness runs the commands of a block in order, each with the event payload on stdin; exit 2 is a blocking refusal and stops the block, any other non-zero is a non-blocking error whose stderr is surfaced while the block continues. That is what `run_pattern` does. A member that raises, or that never returns inside its own timeout, is named
loudly and the rest still run, which is the argument `dispatch.run_chain` makes for guards applied with more force, because one process now carries a whole pattern.

STDOUT IS MERGED, NOT CONCATENATED. Several lifecycle hooks answer with a JSON document carrying `hookSpecificOutput.additionalContext`, and two such documents written back to back parse as neither. `merge_stdout` folds them into one document and joins the contexts; plain text passes through verbatim when no member spoke JSON, which is every guard pattern.
"""

import importlib.util
import io
import json
import os
import pathlib
import re
import runpy
import shlex
import signal
import subprocess
import sys
import traceback
import warnings

CHILD_ENV_FLOOR = {"GIT_NO_LAZY_FETCH": "1", "GIT_TERMINAL_PROMPT": "0"}

# The harness's own per-command default, in seconds. A collapsed entry's timeout in settings.json is the SUM of its members' budgets, so no member is cut shorter than it was when it had an entry of its own.
DEFAULT_TIMEOUT = 60

# `$CLAUDE_PROJECT_DIR` is spelled by the settings file, so the members keep spelling it: the table has to read back as the commands that file used to carry, and `argv_of` is what expands it.
_P = '"$CLAUDE_PROJECT_DIR/.claude/%s"'

# What `.claude/hooks/chain-head.sh` decides before this module runs, so the flattened view is complete. The two checks were scripts of their own until 2026-09-21; they are inlined in the head now, and `--check <tool>` keeps each addressable as one command. Two members rather than one is what keeps every guard's ORDER the position it always was.
HEAD = (
    {"command": "bash " + _P % "hooks/chain-head.sh" + " --check jq"},
    {"command": "bash " + _P % "hooks/chain-head.sh" + " --check python3"},
)


def head_checks():
    """The tools the head checks for, in order, as the members name them.

    ONE RECORD, read by both the gate and the collapse test. The head is bash and this table is Python, so nothing but a reader of both can say they still agree; a head that quietly stopped checking one tool would leave every reader of the flattened view wrong in the same direction.
    """
    return tuple(member["command"].rsplit(" ", 1)[-1] for member in HEAD)


HEAD_SCRIPT = ".claude/hooks/chain-head.sh"
RUNNER_SCRIPT = ".claude/rediacc_hooks/lifecycle.py"

# The seam every reader of the wiring shares, in the shape `TRAP_SETTINGS` and `HOOK_EXEC_COUNTER_DIR` already use. A wiring change cannot be checked by editing the live file first: a wrong second of `.claude/settings.json` is a wrong second for every concurrent session in a shared worktree, so the proposed file is driven through this and applied afterwards. Nothing on the hook
# path reads it.
SETTINGS_ENV = "REDIACC_HOOK_SETTINGS"


def _members(*commands):
    return [c if isinstance(c, dict) else {"command": c} for c in commands]


# Anything that makes a command line a SHELL PROGRAM rather than a program with arguments. A member carrying one of these is run through bash, because reproducing redirection, chaining or globbing by hand is how a runner starts to differ from the harness it replaces.
_SHELL_CHARS = ";&|<>()`*?[]{}!#~\n"


def argv_of(command, env):
    """A member's argv, or None when it needs a shell.

    WHY NOT ALWAYS A SHELL. The harness runs every hook command through one, and reproducing that literally costs an extra process per member: `bash -c 'python3 x.py'` forks a shell that immediately execs. Nine of the eleven patterns hold nothing but `<interpreter> "<path>" <flags>`, where the shell's only contribution is expanding `$CLAUDE_PROJECT_DIR` and removing the quotes, and
    both of those are done here instead. The fallback keeps the faithful path available for anything else, and the collapse differential compares the two.
    """
    if any(c in command for c in _SHELL_CHARS):
        return None
    expanded = command.replace("$CLAUDE_PROJECT_DIR", env.get("CLAUDE_PROJECT_DIR", ""))
    if "$" in expanded:
        return None  # another variable to expand, so the shell does it
    try:
        argv = shlex.split(expanded)
    except ValueError:
        return None
    return argv or None


# Every (event, matcher) pattern the settings file wires, in the order the file lists them.
#
# `head` is True where the pattern began with the two toolchain checks before the collapse, and only there. `collapsed` is False for the four patterns that already carried a single command: wrapping one command in a runner adds a process instead of removing one, so those keep their entry verbatim and appear here only so this table is the whole picture.
PATTERNS = {
    "pre-bash": {
        "event": "PreToolUse",
        "matcher": "Bash",
        "head": True,
        "collapsed": True,
        # THE DISPATCHER CARRIES TWO BUDGETS, and that is what keeps the entry's timeout unchanged across the W7 P6 port. `block-pathspecless-git-commit.sh` was the last bash member of this pattern and ran after the dispatcher; it is `guards/block_pathspecless_git_commit.py` now, so it runs INSIDE the dispatcher at the same position it always held. `entry_timeout` sums the
        # members, so folding a member in without folding in its 60 seconds would silently cut the pattern's budget from 240 to 180 for every session sharing this checkout.
        "members": _members(
            {
                "command": "python3 " + _P % "rediacc_hooks/dispatch.py" + " --chain pre-bash",
                "timeout": 2 * DEFAULT_TIMEOUT,
            },
        ),
    },
    "pre-edit": {
        "event": "PreToolUse",
        "matcher": "^(Edit|MultiEdit|Write|NotebookEdit)$",
        "head": True,
        "collapsed": True,
        "members": _members(
            "python3 " + _P % "hooks/why-on-edit.py",
            "python3 " + _P % "rediacc_hooks/dispatch.py" + " --chain pre-edit",
        ),
    },
    "pre-ask": {
        "event": "PreToolUse",
        "matcher": "AskUserQuestion",
        "head": True,
        "collapsed": True,
        "members": _members(
            "python3 " + _P % "rediacc_hooks/dispatch.py" + " --chain pre-ask",
        ),
    },
    # THE SPAWN GUARDS (agent/plans/PLAN-plan-priority-concurrency.md section 5a). A writer-class spawn is refused when it would break a live plan's mutex or claim files a live plan owns (block_plan_concurrency); Plan and Explore spawns never are, and no count of writers refuses one (agent/plans/PLAN-unlimited-writers.md). A SendMessage rides the same pattern so `block_isolated_resume` can refuse a resume that sends a worktree-isolated agent outside its own tree (#a53de37c); the spawn guards leave it at once. The Stop hook's `roster-concurrency` recounts from the authoritative event on every stop, so the guard is the primary and that block is the backstop. A head pattern like the other guard
    # chains, because a missing python3 would otherwise disarm it silently.
    "pre-agent": {
        "event": "PreToolUse",
        "matcher": "^(Agent|Task|SendMessage)$",
        "head": True,
        "collapsed": True,
        "members": _members(
            "python3 " + _P % "rediacc_hooks/dispatch.py" + " --chain pre-agent",
        ),
    },
    # THE WAIT GUARD (operator order 2026-12-06): a `Yield` inside a turn is refused while the session owes staffing (block_idle_with_ready_work), because the Stop hook that enforces `ready-unstaffed` never runs while one turn waits for hours. A head pattern like the other guard chains.
    "pre-yield": {
        "event": "PreToolUse",
        "matcher": "^Yield$",
        "head": True,
        "collapsed": True,
        "members": _members(
            "python3 " + _P % "rediacc_hooks/dispatch.py" + " --chain pre-yield",
        ),
    },
    "post-bash": {
        "event": "PostToolUse",
        "matcher": "Bash",
        "head": True,
        "collapsed": True,
        # IN-PROCESS (agent/plans/PLAN-tooling-speed.md D5): every member below only advises (none exits 2), and the three that start work (arm_ci_watch, review_commit, github_status_note) hand it to a detached child holding its own stdin, log file and session, so nothing the runner holds is shared. A member that must stay a process carries `"process": "<reason>"`.
        "inprocess": True,
        # PYTHON SINCE W7 P6, same order, same budgets, same stop-at-refusal semantics. Both were bash until the port; their originals were kept as `.claude/oracles/post-bash/*.sh` until PLAN-retire-bash-oracles A3 deleted them, and `tests/test_post_bash_differential.py` now runs each port against a golden frozen from that same shared set of `git` and `gh` stubs. Neither ever exits 2, so nothing behind them was ever stopped and nothing is now.
        "members": _members(
            "python3 " + _P % "hooks/post-bash/cancel_old_ci.py",
            "python3 " + _P % "hooks/post-bash/refresh_pr_body.py",
            # PLAN-ci-verdict box G: a push of the live branch arms one detached ci-trace watcher per head, so the verdict reaches the session with the Stop hook disabled. Spawns and returns; never exits 2.
            {"command": "python3 " + _P % "hooks/post-bash/arm_ci_watch.py", "timeout": 90},
            # agent/plans/PLAN-per-commit-review.md section 3.1: a commit starts a DETACHED haiku reviewer per uncovered commit (the child holds none of this runner's pipes), and every Bash call reports reviews that finished since the session last heard. A few git reads and a fork; never exits 2.
            {"command": "python3 " + _P % "hooks/post-bash/review_commit.py", "timeout": 90},
            # GitHub's own service status, beside the CI command it qualifies (operator ruling 2026-10-05: PostToolUse is the primary channel). Reads the machine-wide cache only and starts a detached refresh when it is old, so it never waits on githubstatus.com; silent unless GitHub is degraded, and never exits non-zero.
            {"command": "python3 " + _P % "hooks/post-bash/github_status_note.py", "timeout": 90},
            # agent/plans/PLAN-fast-loop.md Parts 3 and 4: one note when a pre-push receipt is built before a push is due, one when a `git push` lands while the cached PR run is in progress and not red. Informational; reads the cached CI state only, never the network; never exits non-zero.
            {"command": "python3 " + _P % "hooks/post-bash/loop_speed_note.py", "timeout": 90},
            # A due /writers-now round named inside a long turn (operator report 2026-11-25: rounds ran 63 to 107 min apart because `writers-now-due` fires only at a stop). Effort high only, once per 10 min per session.
            {"command": "python3 " + _P % "hooks/post-bash/writers_now_note.py", "timeout": 90},
            # A bench 403 is the bench IP allowlist, never a rate limit (2026-11-10: a session read it as one and idled bench work for hours). Names `bench_access add-current`, or `npm run login:bench` for the IP-changed login refusal, on every output that shows one from a bench command. Substring prefilter first; never exits non-zero.
            {"command": "python3 " + _P % "hooks/stop/wl_benchblock.py", "timeout": 90},
            "python3 " + _P % "hooks/trapguard/dispatch.py" + " --posttool",
        ),
    },
    "post-tool": {
        "event": "PostToolUse",
        "matcher": None,
        "head": False,
        "collapsed": True,
        # IN-PROCESS, same reasons as post-bash: five advisors. stop-hook-edit-check's import smoke of an edited module already runs in its own subprocess, so no half-written module is imported into this runner.
        "inprocess": True,
        "members": _members(
            {"command": "python3 " + _P % "hooks/context/band-notice.py", "timeout": 90},
            "python3 " + _P % "hooks/context/onboard.py",
            # PLAN-stop-hook-continuity P2.6: an edit to a Stop-hook module is linted and import-smoked in the writer's own turn. It warns and never exits 2, so nothing behind it is stopped. Two 8-second steps plus interpreter start fit in 20.
            {"command": "python3 " + _P % "hooks/context/stop-hook-edit-check.py", "timeout": 90},
            # agent/plans/PLAN-fast-loop.md Part 2: after an edit tool, a throttled reminder to commit the verified unit when this session holds uncommitted edits and no commit landed for `commit_remind_min` minutes. Advisory (additionalContext), exits 0, and leaves every other tool name before any import.
            {"command": "python3 " + _P % "hooks/post-tool/commit_remind.py", "timeout": 90},
            # Bookkeeping rails, rail 1: an Agent or Task spawn is added and leased to its agent id, and a SendMessage to a tracked agent renews that lease (`wl_spawntrack`). One store load and one append; leaves every other tool name before any import. Exits 1 with a named stderr line when a spawn payload carries no agentId.
            {"command": "python3 " + _P % "hooks/post-tool/agent_spawn.py", "timeout": 90},
        ),
    },
    "pre-compact": {
        "event": "PreCompact",
        "matcher": None,
        "head": False,
        "collapsed": False,
        "members": _members(
            {"command": "python3 " + _P % "hooks/context/precompact-floor.py", "timeout": 120},
        ),
    },
    "teammate-idle": {
        "event": "TeammateIdle",
        "matcher": None,
        "head": False,
        "collapsed": False,
        "members": _members("$CLAUDE_PROJECT_DIR/.claude/hooks/stop/worklist.py --teammate-idle"),
    },
    # Every route to a harness tree lands on the lease tool (agent/plans/PLAN-worktree-lease.md Design 5). The tree is seeded inside the hook, hence the budget. Neither is collapsed: stdout is the tree's path, and it must reach the harness unmerged.
    "worktree-create": {
        "event": "WorktreeCreate",
        "matcher": None,
        "head": False,
        "collapsed": False,
        "members": _members(
            {"command": '"$CLAUDE_PROJECT_DIR/run.sh" worktree lease-hook', "timeout": 600},
        ),
    },
    "worktree-remove": {
        "event": "WorktreeRemove",
        "matcher": None,
        "head": False,
        "collapsed": False,
        "members": _members(
            {"command": '"$CLAUDE_PROJECT_DIR/run.sh" worktree gc-hook', "timeout": 300},
        ),
    },
    "subagent-stop": {
        "event": "SubagentStop",
        "matcher": None,
        "head": False,
        "collapsed": False,
        "members": _members(
            "python3 " + _P % "hooks/stop/wl_report.py" + " --subagent-stop",
        ),
    },
    "stop": {
        "event": "Stop",
        "matcher": None,
        "head": False,
        "collapsed": False,
        "members": _members(
            {"command": "python3 " + _P % "hooks/stop/worklist.py", "timeout": 900},
        ),
    },
    "post-compact": {
        "event": "PostCompact",
        "matcher": None,
        "head": False,
        "collapsed": True,
        "members": _members(
            {
                "command": "python3 " + _P % "hooks/stop/worklist.py" + " --post-compact",
                "timeout": 180,
            },
            {
                "command": "python3 " + _P % "hooks/stop/wl_report.py" + " --post-compact",
                "timeout": 180,
            },
            {"command": "python3 " + _P % "hooks/context/epoch-reset.py", "timeout": 90},
            "python3 " + _P % "hooks/context/onboard.py" + " --arm",
        ),
    },
    "session-start": {
        "event": "SessionStart",
        "matcher": None,
        "head": False,
        "collapsed": True,
        "members": _members(
            {
                "command": "python3 " + _P % "hooks/stop/worklist.py" + " --session-start",
                "timeout": 180,
            },
            {
                "command": "python3 " + _P % "hooks/stop/wl_report.py" + " --session-start",
                "timeout": 180,
            },
            "python3 " + _P % "hooks/context/onboard.py" + " --arm",
            # The same GitHub status note at session start, cache-only like its post-bash twin: a session opening while GitHub is degraded learns it before its first CI read.
            {
                "command": "python3 "
                + _P % "hooks/post-bash/github_status_note.py"
                + " --session-start",
                "timeout": 90,
            },
        ),
    },
}


# The member keys that ARE wiring (what a settings entry carries). Anything else on a member (`process`) is this runner's own note and never reaches a reader of the flattened view.
WIRING_KEYS = ("command", "timeout")


def flat_commands(key):
    """The command sequence this pattern ran before the collapse, head included."""
    pattern = PATTERNS[key]
    head = [dict(h) for h in HEAD] if pattern["head"] else []
    return head + [{k: v for k, v in m.items() if k in WIRING_KEYS} for m in pattern["members"]]


def inprocess_script(key, member, env):
    """The script path of a member this runner may call in its own interpreter, or None when the member runs as a process.

    In-process only where the pattern says so (`inprocess`), the member carries no `process` reason, REDIACC_HOOK_INPROCESS is not `off`, and its command is exactly `python3 <script>.py [args]`: anything a shell or another interpreter would run keeps its process.
    """
    if not PATTERNS.get(key, {}).get("inprocess") or member.get("process"):
        return None
    if env.get(INPROCESS_ENV, os.environ.get(INPROCESS_ENV, "")) == "off":
        return None
    argv = argv_of(member["command"], env)
    if not argv or len(argv) < 2 or os.path.basename(argv[0]) not in ("python3", "python"):
        return None
    if not argv[1].endswith(".py") or not os.path.isfile(argv[1]):
        return None
    return argv


# REDIACC_HOOK_INPROCESS=off runs every member as its own process again: the control test_lifecycle_inprocess.py measures the old fan-out with, and the way back if an in-process member ever misbehaves.
INPROCESS_ENV = "REDIACC_HOOK_INPROCESS"


class _MemberTimeout(BaseException):
    """Raised by the alarm when an in-process member overruns its budget. A BaseException, so a member's own `except Exception` cannot swallow its deadline."""


def _syspath():
    """The canonical sys.path helper (`syspath.py`, stdlib-only), loaded by file because this module runs both as a script and as an import."""
    helper = pathlib.Path(__file__).resolve().with_name("syspath.py")
    spec = importlib.util.spec_from_file_location("_rediacc_syspath", helper)
    if spec is None or spec.loader is None:
        raise ImportError("cannot load %s" % helper)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def run_inprocess(argv, payload, env, cwd, budget):
    """(rc, stdout, stderr, raised) of one member called in this interpreter, as its own process would have given them.

    The member gets the payload on stdin, its own argv, the pattern's environment and working directory, and its script's directory at the front of sys.path; its stdout and stderr are captured (text and `.buffer` alike); SystemExit becomes the exit code. Everything it changed in this interpreter is put back afterwards: sys.argv, sys.path, the three streams, os.environ, the working directory, and every module it imported from its own directory, so a sibling named like another member's sibling cannot cross. An exception is named on stderr with its traceback and costs exit 1; an overrun past `budget` seconds raises _MemberTimeout to the caller.
    """
    script = argv[1]
    here = os.path.dirname(os.path.abspath(script))
    saved = (
        sys.argv,
        list(sys.path),
        sys.stdin,
        sys.stdout,
        sys.stderr,
        dict(os.environ),
        os.getcwd(),
    )
    before = set(sys.modules)
    out = io.TextIOWrapper(io.BytesIO(), encoding="utf-8", errors="replace")
    err = io.TextIOWrapper(io.BytesIO(), encoding="utf-8", errors="replace")
    rc, raised = 0, False

    def on_alarm(_signum, _frame):
        raise _MemberTimeout

    previous = signal.signal(signal.SIGALRM, on_alarm)
    try:
        sys.argv = argv[1:]
        # At the FRONT even when already present deeper: a sibling must not be shadowed by an earlier entry.
        if here in sys.path:
            sys.path.remove(here)
        _syspath().on_sys_path(here)
        sys.stdin = io.TextIOWrapper(io.BytesIO((payload or "").encode("utf-8")), encoding="utf-8")
        sys.stdout, sys.stderr = out, err
        member_env = dict(env)
        os.environ.clear()
        os.environ.update(member_env)
        if cwd:
            os.chdir(cwd)
        signal.setitimer(signal.ITIMER_REAL, float(budget))
        try:
            # A DETACHED CHILD OUTLIVES ITS SPAWNER BY DESIGN (arm_ci_watch, review_commit): in its own process the member exits and the child runs on; here the member's Popen object is collected while the child still runs, and that one ResourceWarning is the in-process shape of the same, intended event.
            with warnings.catch_warnings():
                warnings.filterwarnings(
                    "ignore", message=r"subprocess \d+ is still running", category=ResourceWarning
                )
                runpy.run_path(script, run_name="__main__")
        except SystemExit as exc:
            code = exc.code
            if code is None:
                rc = 0
            elif isinstance(code, int):
                rc = code
            else:
                err.write("%s\n" % code)
                rc = 1
        except BaseException as exc:
            # The member's deadline and the operator's interrupt end the member AND reach the caller; anything else the member raised is its own failure, named here, and the members behind it still run.
            if isinstance(exc, (_MemberTimeout, KeyboardInterrupt)):
                raise
            err.write(traceback.format_exc())
            rc, raised = 1, True
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous)
        sys.argv, sys.path[:], sys.stdin, sys.stdout, sys.stderr = (
            saved[0],
            saved[1],
            saved[2],
            saved[3],
            saved[4],
        )
        os.environ.clear()
        os.environ.update(saved[5])
        os.chdir(saved[6])
        for name in set(sys.modules) - before:
            path = getattr(sys.modules.get(name), "__file__", None) or ""
            if path and os.path.dirname(os.path.abspath(path)) == here:
                del sys.modules[name]
    out.flush()
    err.flush()
    return rc, _captured(out), _captured(err), raised


def _captured(stream):
    """The text a member wrote to one captured stream, newlines universal as `text=True` reads a child's."""
    raw = stream.buffer.getvalue().decode("utf-8", "replace")
    return raw.replace("\r\n", "\n").replace("\r", "\n")


def entry_command(key):
    """The single command string `.claude/settings.json` carries for this pattern."""
    pattern = PATTERNS[key]
    if not pattern["collapsed"]:
        return pattern["members"][0]["command"]
    if pattern["head"]:
        return "bash " + _P % "hooks/chain-head.sh" + " " + key
    return "python3 " + _P % "rediacc_hooks/lifecycle.py" + " " + key


def entry_timeout(key):
    """The collapsed entry's budget: every member's, so none is cut shorter than before."""
    budgets = [m.get("timeout", DEFAULT_TIMEOUT) for m in flat_commands(key)]
    if not PATTERNS[key]["collapsed"]:
        return budgets[0] if budgets[0] != DEFAULT_TIMEOUT else None
    return sum(budgets)


def hooks_block():
    """The whole `hooks` object of the collapsed settings file, derived from the table."""
    out = {}
    for key, pattern in PATTERNS.items():
        entry = {"type": "command", "command": entry_command(key)}
        timeout = entry_timeout(key)
        if timeout is not None:
            entry["timeout"] = timeout
        block = {"hooks": [entry]}
        if pattern["matcher"] is not None:
            block = {"matcher": pattern["matcher"], "hooks": [entry]}
        out.setdefault(pattern["event"], []).append(block)
    return out


def routed_key(command):
    """The pattern key a settings command delegates to, or None if it runs a hook itself."""
    for script in (HEAD_SCRIPT, RUNNER_SCRIPT):
        marker = script.rsplit("/", 1)[-1]
        if marker not in command:
            continue
        tail = command.rsplit(marker, 1)[1].strip().strip('"').split()
        if tail and tail[0] in PATTERNS:
            return tail[0]
    return None


def expand(command):
    """A settings command as the list of commands it really runs.

    A command that delegates to the head or to this runner expands to the pattern's flattened sequence; anything else is itself. This is what keeps every reader of the settings file (the resolvable gate, the wiring test, the guard-position test) looking at the same 30 commands after the collapse as before it.
    """
    key = routed_key(command)
    if key is None:
        return [{"command": command}]
    return flat_commands(key)


# A pattern key this module does not know is the failure the whole collapse risks: one command now carries a whole pattern, so an unrecognised key is every hook of that pattern silently not running while the tool call still looks clean. Refusing is the same fail-closed answer `dispatch.EMPTY_CHAIN` and the head's jq check give.
UNKNOWN_KEY = (
    "BLOCKED: %r is not a hook pattern this repo wires.\n"
    "\n"
    "One command in .claude/settings.json runs a whole (event, matcher) pattern now, so an\n"
    "unrecognised key is not a typo with a cosmetic cost: every hook that pattern carries is\n"
    "not running at all, and nothing else would say so.\n"
    "\n"
    "Known keys: %s\n"
)

EMPTY_PATTERN = (
    "BLOCKED: the %s hook pattern has ZERO members, so the command that replaced its entries\n"
    "runs nothing. Look at PATTERNS in .claude/rediacc_hooks/lifecycle.py.\n"
)


def merge_stdout(chunks):
    """One stdout for the whole pattern, out of one per member.

    Plain text passes through verbatim when no member answered with JSON, which is every guard pattern and is what keeps the collapse byte-faithful where the bytes are compared. Where members do answer with JSON objects they are merged into one document, because two documents written back to back parse as neither.
    """
    docs = []
    plain = []
    for chunk in chunks:
        if not chunk.strip():
            continue
        try:
            parsed = json.loads(chunk)
        except ValueError:
            parsed = None
        if isinstance(parsed, dict):
            docs.append(parsed)
        else:
            plain.append(chunk)
    if not docs:
        return "".join(chunks)
    merged = {}
    contexts = []
    messages = []
    event_name = None
    for doc in docs:
        specific = doc.get("hookSpecificOutput")
        if isinstance(specific, dict):
            event_name = event_name or specific.get("hookEventName")
            text = specific.get("additionalContext")
            if text:
                contexts.append(text)
            for key, value in specific.items():
                if key not in ("hookEventName", "additionalContext"):
                    merged.setdefault("hookSpecificOutput", {})[key] = value
        message = doc.get("systemMessage")
        if message:
            messages.append(message)
        merged.update(
            {k: v for k, v in doc.items() if k not in ("hookSpecificOutput", "systemMessage")}
        )
    # Plain text can only reach here beside a JSON answer, where there is no second stdout to put it on. Folding it into the context keeps it visible rather than dropping it, and the collapse test asserts that no live pattern mixes the two.
    contexts.extend(plain)
    if contexts or event_name:
        specific = merged.setdefault("hookSpecificOutput", {})
        if event_name:
            specific["hookEventName"] = event_name
        if contexts:
            specific["additionalContext"] = "\n\n".join(contexts)
    if messages:
        merged["systemMessage"] = "\n".join(messages)
    return json.dumps(merged) + "\n"


def run_pattern(key, payload, env=None, cwd=None, members=None):
    """Every member of one pattern, in order. Returns (rc, stdout, stderr).

    STOPPING IS THE HARNESS'S RULE, NOT A SHORTCUT. Exit 2 is a blocking refusal: the harness stops the block there and the entries behind it never speak, so this stops there too. Any other non-zero is a non-blocking error, which the harness surfaces WITHOUT stopping the block, so the rest still run and the pattern ends non-zero to keep the failure visible.

    A MEMBER THAT DIES DOES NOT TAKE THE PATTERN WITH IT. Before the collapse a member that crashed, or hung past its timeout, cost exactly itself; the entries behind it were separate commands and still ran. In one process an uncaught exception would end the interpreter and silently disarm every member behind it, which is a strictly larger blast radius than the arrangement this
    replaces.

    `members` is for the differential's controls, which drop one member and require the comparison to go red. Nothing in the live path passes it.
    """
    if key not in PATTERNS:
        return 2, "", UNKNOWN_KEY % (key, ", ".join(sorted(PATTERNS)))
    if members is None:
        members = flat_commands(key) if not PATTERNS[key]["head"] else PATTERNS[key]["members"]
    members = [dict(m) for m in members]
    if not members:
        return 2, "", EMPTY_PATTERN % key
    # A copy: run_inprocess clears os.environ, and a live alias would be emptied before it is restored from.
    environ = dict(os.environ) if env is None else env
    out = []
    err = []
    failed = False
    for member in members:
        command = member["command"]
        budget = member.get("timeout", DEFAULT_TIMEOUT)
        inproc = inprocess_script(key, member, environ)
        if inproc is not None:
            try:
                rc, stdout, stderr, raised = run_inprocess(inproc, payload, environ, cwd, budget)
            except _MemberTimeout:
                failed = True
                err.append(
                    "HOOK MEMBER TIMED OUT after %ss, so it decided nothing: %s\n"
                    "The rest of the %s pattern still ran.\n" % (budget, command, key)
                )
                continue
            out.append(stdout)
            err.append(stderr)
            if raised:
                err.append(
                    "HOOK MEMBER RAISED, so it decided nothing: %s\n"
                    "The rest of the %s pattern still ran.\n" % (command, key)
                )
            if rc == 2:
                return 2, merge_stdout(out), "".join(err)
            if rc != 0:
                failed = True
            continue
        argv = argv_of(command, environ)
        try:
            proc = subprocess.run(
                argv or ["bash", "-c", command],
                input=payload,
                capture_output=True,
                text=True,
                check=False,
                env=environ,
                cwd=cwd,
                timeout=budget,
            )
        except subprocess.TimeoutExpired:
            failed = True
            err.append(
                "HOOK MEMBER TIMED OUT after %ss, so it decided nothing: %s\n"
                "The rest of the %s pattern still ran.\n" % (budget, command, key)
            )
            continue
        except OSError as exc:
            failed = True
            err.append(
                "HOOK MEMBER COULD NOT START, so it decided nothing: %s (%s)\n"
                "The rest of the %s pattern still ran.\n" % (command, exc, key)
            )
            continue
        out.append(proc.stdout)
        err.append(proc.stderr)
        if proc.returncode == 2:
            return 2, merge_stdout(out), "".join(err)
        if proc.returncode != 0:
            failed = True
    return (1 if failed else 0), merge_stdout(out), "".join(err)


def settings_path():
    """The settings file a reader of the wiring should read: the live one, or the proposed one."""
    return pathlib.Path(os.environ.get(SETTINGS_ENV) or (repo_root() / ".claude/settings.json"))


def repo_root():
    """The tree holding both `.claude` and `.ci`, found by looking rather than by counting."""
    for candidate in pathlib.Path(__file__).resolve().parents:
        if (candidate / ".claude").is_dir() and (candidate / ".ci").is_dir():
            return candidate
    msg = "no repository root above %s (looked for a directory holding .claude and .ci)" % __file__
    raise RuntimeError(msg)


def _payload_of(payload):
    try:
        event = json.loads(payload or "{}")
    except ValueError:
        return {}
    return event if isinstance(event, dict) else {}


def route_compaction(key, payload):
    """(pattern key to run, event name to answer as, lead line) for one hook call.

    THE COMPACTION BRIEFING ANSWERS AS SessionStart. Claude Code fires both PostCompact and SessionStart with `source: compact` after a compaction, but it rejects `hookSpecificOutput` on a PostCompact answer ("Hook JSON output validation failed", seen on the compaction of 2026-12-20T07:50Z), so the STATE.md briefing the post-compact members build never reached the model and the operator had to ask for it by hand.
    The post-compact members therefore run under SessionStart(compact), whose `additionalContext` the harness accepts, and the PostCompact call itself runs nothing, since running the members twice would bump the context epoch twice.
    On a compaction the session-start members are replaced, not joined (review abc7e197.2): the two worklist and report members decline `source: compact` themselves, onboard.py --arm is a member of both patterns, and only the GitHub status note is skipped, which the first Bash call of the new context prints again.
    """
    event = _payload_of(payload)
    if key == "post-compact":
        return None, None, None
    if key == "session-start" and str(event.get("source") or "").strip().lower() == "compact":
        sid8 = str(event.get("session_id") or "")[:8]
        # With no session id the path cannot be spelled, so the lead names its shape rather than going silent (review abc7e197.4).
        where = (
            "agent/%s/STATE.md" % sid8
            if sid8
            else "agent/<the first 8 characters of this session id>/STATE.md"
        )
        lead = (
            "COMPACTION JUST HAPPENED. Before the first reply, read %s in full with the Read tool "
            "(the resume point and the next actions are there), then continue from its newest entry. "
            "The briefing below carries the same file; read the file anyway when the briefing is cut short."
            % where
        )
        return "post-compact", "SessionStart", lead
    return key, None, None


# Claude Code keeps a hook's additionalContext inline only up to 10,000 characters; past that it saves the text to a side file and shows the model a 2 KB preview (measured: every saved hook context under tool-results/ is 10,281 characters or more). The compaction of 2026-12-21T06:28Z sent 57,872 characters, so STATE.md never reached the model inline.
INLINE_LIMIT = 9500
HEADER_CAP = 240
_SECTION_RE = re.compile(r"^=== .* ===$", re.MULTILINE)


def fit_inline(text, limit=INLINE_LIMIT):
    """`text` cut to at most `limit` characters by whole `=== ... ===` sections: the STATE.md section first and whole, then the others in order while they fit; each dropped section is named by its header line (capped at HEADER_CAP), which says where to read it. A preamble too long to leave room for that is cut hard at `limit`."""
    if len(text) <= limit:
        return text
    starts = [m.start() for m in _SECTION_RE.finditer(text)]
    if not starts:
        return (
            text[: limit - 80] + "\n[briefing cut at the inline limit; read the file named above]"
        )
    head = text[: starts[0]]
    sections = [text[a:b] for a, b in zip(starts, [*starts[1:], len(text)], strict=True)]
    state = [s for s in sections if "STATE.md" in s.split("\n", 1)[0]]
    others = [s for s in sections if s not in state]
    # The note can name only sections other than STATE.md, so a note naming all of them (each header capped) is the exact room to hold back: no dropped section's name is ever cut (review 39f57830.1).
    header = {id(sec): sec.split("\n", 1)[0][:HEADER_CAP] for sec in others}
    note_intro = "\n[left out to stay under the hook inline limit; read each source when needed]\n"
    reserve = len(note_intro) + sum(len(h) + 1 for h in header.values()) if others else 0
    state_cut = "\n[STATE.md cut at the inline limit; read the whole file with the Read tool]\n"
    kept, dropped, used = [], [], len(head) + reserve
    for sec in state:
        if used + len(sec) <= limit:
            kept.append(sec)
            used += len(sec)
        else:
            room = max(limit - used - len(state_cut), 0)
            kept.append(sec[:room] + state_cut)
            used += room + len(state_cut)
    for sec in others:
        if used + len(sec) - len(header[id(sec)]) - 1 <= limit:
            kept.append(sec)
            used += len(sec) - len(header[id(sec)]) - 1
        else:
            dropped.append(header[id(sec)])
    note = note_intro + "".join(h + "\n" for h in dropped) if dropped else ""
    out = head + "".join(kept) + note
    # Only a preamble that alone eats the room (head plus the note's reserve past `limit`) gets here; the hard cut keeps the briefing inline, which matters more than the last names of the note (review c1696fe9.1).
    if len(out) <= limit:
        return out
    marker = "\n[briefing cut at the inline limit; read STATE.md with the Read tool]"
    return out[: limit - len(marker)] + marker


def retarget_event(out, event_name, lead):
    """The merged answer of the post-compact members, re-addressed to `event_name` with `lead` first in its context."""
    try:
        doc = json.loads(out) if out.strip() else {}
    except ValueError:
        doc = {"hookSpecificOutput": {"additionalContext": out}}
    if not isinstance(doc, dict):
        doc = {}
    specific = doc.get("hookSpecificOutput")
    if not isinstance(specific, dict):
        # A member answering a non-object here would raise below and cost the whole briefing (review abc7e197.3); its text is kept as context.
        specific = {"additionalContext": str(specific)} if specific else {}
        doc["hookSpecificOutput"] = specific
    specific["hookEventName"] = event_name
    if lead:
        text = specific.get("additionalContext") or ""
        text = fit_inline(text, INLINE_LIMIT - len(lead) - 2) if text else ""
        specific["additionalContext"] = lead + ("\n\n" + text if text else "")
    return json.dumps(doc) + "\n"


def main(argv):
    if not argv:
        print(__doc__.strip(), file=sys.stderr)
        return 64
    if argv[0] == "--flatten":
        print(json.dumps({key: flat_commands(key) for key in PATTERNS}, indent=2))
        return 0
    if argv[0] == "--hooks":
        print(json.dumps(hooks_block(), indent=2))
        return 0
    env = dict(os.environ)
    env.setdefault("CLAUDE_PROJECT_DIR", str(repo_root()))
    # No member may wait on git's lazy fetch from the promisor remote, or on a credential prompt nobody can answer (#1198cd5a); a caller that set either keeps its value. The literal mirrors `hookio.CHILD_ENV_FLOOR`, which this runner does not import because it must start without the guard package, and tests/test_dispatch_ledger.py pins the two equal.
    for key, value in CHILD_ENV_FLOOR.items():
        env.setdefault(key, value)
    rc, out, err = answer(argv[0], sys.stdin.read(), env)
    sys.stdout.write(out)
    sys.stderr.write(err)
    return rc


def answer(key, payload, env):
    """(rc, stdout, stderr) for one harness call of pattern `key`: the compaction routing, the pattern's members, and the re-addressed answer (review abc7e197.1 tests this seam)."""
    run_key, out_event, lead = route_compaction(key, payload)
    if run_key is None:
        return 0, "", ""
    rc, out, err = run_pattern(run_key, payload, env=env)
    if out_event:
        out = retarget_event(out, out_event, lead)
    return rc, out, err


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
