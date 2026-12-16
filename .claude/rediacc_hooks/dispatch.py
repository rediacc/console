#!/usr/bin/env python3
"""Run one ported guard, or a whole chain, over a hook event on stdin.

    python3 .claude/rediacc_hooks/dispatch.py block_git_amend      one guard
    python3 .claude/rediacc_hooks/dispatch.py --chain pre-bash     the chain
    python3 .claude/rediacc_hooks/dispatch.py --list               what exists

WHAT IT IS FOR TODAY. The differential in `tests/` drives the port through this entry point rather than through an import, because the bash twin it is compared against is a PROCESS: it has an exit code, a stdout and a stderr, and comparing a Python return value against those three would be comparing something else. One process per case is also what `.claude/settings.json` does
today, so the measurement is of the thing that will actually run.

WHAT `--chain` IS FOR, AND IT IS LIVE. `--chain` runs every guard of one chain IN ONE PROCESS, in the ORDER those guards declare, stopping at the first refusal. That is the fork saving this workstream is measured by, and since the P7 cutover on 2026-09-06 it is what `.claude/settings.json` actually runs:

    PreToolUse/Bash   40 command entries -> 4, and 442 execs -> 25
    PreToolUse/Edit   11 command entries -> 4, and  38 execs -> 12
    PreToolUse/Ask     3 command entries -> 3, and  13 execs -> 11

Positions were preserved rather than renumbered: the jq and python3 toolchain checks still lead every chain as their own commands. One pre-bash guard stayed bash and sat AFTER the dispatcher entry until W7 P6 ported it; `guards/block_pathspecless_git_commit.py` declares the position it always ran at and now runs there inside the dispatcher, so nothing ahead of or behind it
moved. `ORDER` in each guard module is that position, and `tests/test_dispatch.py` derives it from settings.json rather than trusting the number.

WHY `sys.path` IS MANIPULATED HERE AND NOWHERE ELSE. `.claude/settings.json` invokes hooks as plain scripts, so there is no package context and no `pythonpath` from `pyproject.toml` (pytest supplies that, the harness does not). One hop, in the one file that is an entry point, is the alternative to every guard module carrying its own -- which is the arrangement `.claude/hooks/stop`
has and the arrangement `rediacc_hooks/__init__.py` says this package exists to end.

THE FIRE AND COST LEDGER (agent/plans/PLAN-tooling-code-reduction.md CR7). Before it, a refusal returned without the refusing guard's name and nothing timed a guard, so "which guard never fires" and "which guard is slow" were questions only a transcript dig could answer. `run_chain` now times every guard and, when handed a ledger path, appends ONE line per chain run:

    {"chain", "refused_by", "rc", "ms", "slow": [[stem, ms], ...], "crashed": [stem, ...], "timed_out": [[stem, ms, "closed"|"open"], ...], "session", "ts"}

`refused_by` is the refusing guard's stem or null; `slow` lists the guards over SLOW_MS; `timed_out` lists the guards cut off at their budget (GUARD_BUDGET_S, #1198cd5a). The Stop hook appends its own row per stop through `record_stop`, under `"chain": "stop"`, with `checks` (per-check milliseconds) and `lead_key` (the blocking check) in place of guard fields; `wl_hookreport` keeps those rows out of every guard question. Only `main` hands a path (LEDGER_REL under the checkout holding this file), so the differential and every in-process test record nothing. The append is one O_APPEND `os.write` of one line, atomic below PIPE_BUF without a lock, and a failed append is named on stderr without changing the chain's answer: a cache directory that cannot be written must never refuse a tool call.
"""

import datetime
import importlib
import json
import os
import pathlib
import signal
import sys
import threading
import time
import traceback
from typing import Any

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))

from rediacc_hooks import _gitmemo, guards, hookio


def run_one(stem, payload, cwd=None, env=None):
    """One guard, as (rc, stdout, stderr). Pure enough for the differential."""
    module = guards.load(stem)
    event = hookio.Event(payload, cwd=cwd, env=env)
    # Inside the chain's own memo (see `run_chain`): a read-only git question is asked once per run, as it is in the real chain. The memo is dropped on leaving, so one case's fixture never answers the next.
    with _gitmemo.chain_memo():
        rc = module.run(event)
    return guard_result(event, rc)


def guard_result(event, rc):
    """`event.result(rc)`. The fail-closed guarantee for the unrun-writes preamble lives in `hookio.Event.result` (`_name_unrun_writes` catches any exception, names it on stderr and returns the guard's own text), so every caller shares it; this is the dispatcher's one call site for it."""
    return event.result(rc)


# A chain that loads NO guard is the failure this whole cutover risks, so it is refused in code rather than trusted to a reader. Before P7 a broken glob in `guards.stems()` cost nothing: settings.json named 38 bash files and they ran whatever this package thought. Now settings.json names ONE command per chain, so an empty chain is 37 guards silently not running while every Bash
# call still looks clean -- which is exactly what chain-head.sh's header calls "strictly worse than having no hooks at all, because no-hooks is at least visible".
EMPTY_CHAIN = (
    "BLOCKED: the %s guard chain loaded ZERO guards.\n"
    "\n"
    "One command in .claude/settings.json now runs the whole chain, so this is not a\n"
    "cosmetic error: every guard that chain carries (force push, blanket git add,\n"
    "destructive restore, worktree add, admin merge, amend, and the rest) is not\n"
    "protecting this session at all, and nothing else would say so.\n"
    "\n"
    "Look at .claude/rediacc_hooks/guards/: `stems()` matches block_*.py, warn_*.py\n"
    "and require_*.py, and `by_chain` keeps only the modules declaring CHAIN = %r.\n"
    "Refusing every call is the fail-closed answer, the same one the chain head gives\n"
    "for a missing toolchain.\n"
)


# Where `main` appends, relative to the checkout holding this file; `.ci/cache/` is gitignored local state. PLAN-tooling-code-reduction.md CR8 reads it and commits a snapshot as `.ci/config/hook-ledger.json`.
LEDGER_REL = (".ci", "cache", "hook-ledger", "chains.jsonl")
# A guard slower than this, in milliseconds, is listed under `slow` (D6 of the plan above).
SLOW_MS = 20

# THE PER-GUARD BUDGET (#1198cd5a). Before it, the only deadline was lifecycle's 120 s on the whole dispatcher process: one guard waiting on git's lazy fetch of 595 missing objects ate all of it, the process was killed with no ledger row, the harness read the kill as a non-blocking error, and every guard behind the slow one never ran. 49 chains failed open that way on 2026-12-01.
# Now each guard gets GUARD_BUDGET_S of its own (a module may declare a larger `TIMEOUT_S`), the whole chain gets CHAIN_BUDGET_S, kept under lifecycle's 120 s so the dispatcher always lives to write its row, and a guard that overruns is named, recorded under `timed_out`, and the chain goes on.
# What an overrun MEANS is the guard's own declaration: `ON_TIMEOUT = "closed"` (a guard whose whole job is to refuse, such as a push to main or a force push) refuses the call, because a refusal that never ran is not an allow; anything else fails open with a loud note, because a scale or advisory guard that could not answer is not a reason to stop every Bash call.
GUARD_BUDGET_S = 20.0
CHAIN_BUDGET_S = 100.0
# Seconds, read by `main`: a budget override for a measurement or a test, never needed in normal use.
BUDGET_ENV = "REDIACC_GUARD_BUDGET_S"

TIMED_OUT_CLOSED = (
    "BLOCKED: hook guard %s (chain %s) did not answer within its %.1fs budget, and it\n"
    'declares ON_TIMEOUT = "closed": its whole job is to refuse, so a refusal that never\n'
    "ran is not read as an allow.\n"
    "\n"
    "Re-run the command. If it times out again, the guard is waiting on something slow\n"
    "(the network, a lazy fetch, a stuck git): `python3 .claude/rediacc_hooks/dispatch.py %s`\n"
    "with the same payload on stdin reproduces it alone. Fix the guard; do not raise its\n"
    "budget to make this quiet.\n"
)

TIMED_OUT_OPEN = (
    "HOOK GUARD TIMED OUT: %s (chain %s) did not answer within its %.1fs budget, so it\n"
    "decided nothing. The rest of the chain still ran. It fails OPEN because it does not\n"
    'declare ON_TIMEOUT = "closed"; the ledger row lists it under `timed_out`. Find what\n'
    "it waits on (`python3 .claude/rediacc_hooks/dispatch.py %s` with the same payload).\n"
)


class GuardTimeout(BaseException):
    """Raised by the per-guard alarm. A BaseException, so a guard's own `except Exception` cannot swallow its deadline."""


def fails_closed(module):
    """True when the guard declares that an overrun must refuse (`ON_TIMEOUT = "closed"`)."""
    return getattr(module, "ON_TIMEOUT", "open") == "closed"


def guard_budget(module, default):
    """The guard's own budget in seconds: its `TIMEOUT_S` when it declares a larger one, else `default`."""
    own = getattr(module, "TIMEOUT_S", None)
    return float(own) if isinstance(own, (int, float)) and own > default else default


def _alarm_usable():
    return hasattr(signal, "setitimer") and threading.current_thread() is threading.main_thread()


def call_with_budget(fn, seconds):
    """`fn()` under a real-time alarm of `seconds`; raises GuardTimeout when it overruns.

    A deadline already armed by a caller (lifecycle's in-process runner) is honoured: when it falls first it is left in charge, and otherwise it is re-armed with what remains once `fn` returns. Off the main thread, where a signal cannot be delivered, `fn` runs unbounded, which is how it ran before.
    """
    if not _alarm_usable():
        return fn()
    outer_left, _interval = signal.getitimer(signal.ITIMER_REAL)
    if outer_left and outer_left <= seconds:
        return fn()
    armed = [True]

    def on_alarm(_signum, _frame):
        if armed[0]:
            raise GuardTimeout

    started = time.monotonic()
    previous = signal.signal(signal.SIGALRM, on_alarm)
    signal.setitimer(signal.ITIMER_REAL, max(float(seconds), 0.001))
    try:
        return fn()
    finally:
        armed[0] = False
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous)
        if outer_left:
            signal.setitimer(
                signal.ITIMER_REAL, max(outer_left - (time.monotonic() - started), 0.001)
            )


def ledger_path():
    """The ledger `main` appends to. `repo_root` looks for the tree holding `.claude` and `.ci` and forks nothing, which matters on a path every tool call takes."""
    return hookio.repo_root().joinpath(*LEDGER_REL)


def _stem(module):
    return module.__name__.rsplit(".", 1)[-1]


def _session(payload):
    try:
        doc = json.loads(payload)
    except (ValueError, TypeError):
        return None
    got = doc.get("session_id") if isinstance(doc, dict) else None
    return got if isinstance(got, str) and got else None


def append_ledger(path, record):
    """ONE `os.write` of ONE line on an O_APPEND handle, so concurrent sessions interleave whole lines. Raises OSError; the caller decides what a failure means."""
    line = (json.dumps(record, sort_keys=True, separators=(",", ":")) + "\n").encode("utf-8")
    path = pathlib.Path(path)
    flags = os.O_WRONLY | os.O_CREAT | os.O_APPEND | getattr(os, "O_BINARY", 0)
    try:
        fd = os.open(str(path), flags, 0o644)
    except FileNotFoundError:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(str(path), flags, 0o644)
    try:
        written = os.write(fd, line)
        if written != len(line):
            # A short write leaves a truncated JSON row for the reader; the caller names the OSError (review 158d0384.1).
            raise OSError("short write to %s: %d of %d bytes" % (path, written, len(line)))
    finally:
        os.close(fd)


def _record(chain, payload, rc, refused_by, timings, crashed, started, ledger, err, timed_out=()):
    """Build the chain's ledger line and append it; a failed append becomes one stderr line, never a different rc."""
    if ledger is None:
        return
    record = {
        "chain": chain,
        "refused_by": refused_by,
        "rc": rc,
        "ms": round((time.perf_counter() - started) * 1000, 2),
        "slow": [[stem, ms] for stem, ms in timings if ms > SLOW_MS],
        "crashed": crashed,
        "timed_out": [list(t) for t in timed_out],
        "session": _session(payload),
        "ts": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    try:
        append_ledger(ledger, record)
    except OSError as exc:
        err.append(
            "hook ledger: append to %s failed (%s); the chain's answer is unchanged\n"
            % (ledger, exc)
        )


# The `chain` of the Stop hook's own row (fable brief 1, hole 8): no guard runs under it, so `refused_by` stays null and the blocking check's key goes under `lead_key`.
STOP_CHAIN = "stop"


def record_stop(session, checks, blocked=False, lead_key="", ms=None, ledger=None):
    """Append the Stop hook's one row for one stop to the chain ledger: `{"chain": "stop", "refused_by": null, "lead_key", "rc", "ms", "checks": {check: ms}, "slow", "crashed", "timed_out", "session", "ts"}`.

    `checks` is the stop's per-check milliseconds (the Stop hook's segment durations), `ms` its whole time (the sum of `checks` when None), `rc` 2 for a blocked stop and 0 otherwise. `ledger` None appends to `ledger_path()`. Returns True once the line is written; a failed append is named on stderr and answers False, so the stop's decision never depends on it.
    """
    per = {
        str(k): v
        for k, v in (checks or {}).items()
        if isinstance(v, (int, float)) and not isinstance(v, bool)
    }
    record: dict[str, Any] = {
        "chain": STOP_CHAIN,
        "refused_by": None,
        "lead_key": lead_key or None,
        "rc": hookio.DENY if blocked else 0,
        "ms": round(float(sum(per.values()) if ms is None else ms), 2),
        "checks": per,
        "slow": [],
        "crashed": [],
        "timed_out": [],
        "session": session if isinstance(session, str) and session else None,
        "ts": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    path = ledger_path() if ledger is None else ledger
    try:
        append_ledger(path, record)
    except OSError as exc:
        sys.stderr.write("hook ledger: the stop row was not appended to %s (%s)\n" % (path, exc))
        return False
    return True


def run_chain(chain, payload, cwd=None, env=None, ledger=None, budget=None, chain_budget=None):
    """A chain in one process, stopping at the first refusal.

    STOPPING IS THE HARNESS'S BEHAVIOUR, NOT A SHORTCUT. Claude Code runs the commands of a block in order and a non-zero exit refuses the tool call; the guards behind it never get to speak, which is why the chain head's whole contract is about being FIRST. Reproducing that here means a chain run and 38 separate runs deny the same events for the same reasons.

    A CRASHING GUARD DOES NOT TAKE THE CHAIN WITH IT, and that is the one place this deliberately does NOT let an exception propagate. Before P7 a guard that died mid-run exited non-zero, the harness showed its stderr and did not block, and the 20-odd guards registered behind it still ran as their own commands. In one process an uncaught exception would end the interpreter, so
    those 20 would silently never run -- a bug in one guard quietly disarming the rest, which is a strictly larger blast radius than the arrangement it replaced. So a crash is caught, named loudly on stderr, and counted; the chain continues, and the process exits 1 rather than 0 so the failure is visible.

    Returns (rc, stdout, stderr). rc is 2 if any guard REFUSED (a refusal always wins, since that is a decision and a crash is not), 1 if any guard crashed and none refused, 0 otherwise.

    `ledger`, when given, receives one line for this run (see the module docstring); None records nothing.

    The guards run inside `_gitmemo.chain_memo()`, so a read-only git question (`rev-parse`, a reading `symbolic-ref`) is asked once per chain run however many guards ask it (68 forks to 8 on an `echo hi` payload, PR-TASK 79b7e92e).

    A GUARD THAT OVERRUNS ITS BUDGET (`budget`, default GUARD_BUDGET_S; the whole chain `chain_budget`, default CHAIN_BUDGET_S) is cut off and listed under `timed_out` as `[stem, ms, "closed"|"open"]`. A fail-closed guard's overrun refuses (rc 2) and stops the chain; a fail-open one is named on stderr, the chain goes on, and the run ends rc 1 unless something refused.
    """
    with _gitmemo.chain_memo():
        return _run_chain(
            chain,
            payload,
            cwd,
            env,
            ledger,
            GUARD_BUDGET_S if budget is None else float(budget),
            CHAIN_BUDGET_S if chain_budget is None else float(chain_budget),
        )


# TEXT THE WALK LEFT UNREAD IS REFUSED ONCE, AHEAD OF EVERY GUARD (worklist 8de81fed). shellscan stops at its nesting cap so a pathological input cannot exhaust the stack, and every pre-bash guard built on the walk saw only what lay above it: a `git commit --amend` behind thirty `eval`s was allowed by the amend guard (rc 0). Two guards learned to refuse `shellscan.not_fully_read`;
# the chain now asks it once for all of them, so no guard has to remember. `UNREAD_STEM` is the ledger's `refused_by` for it.
UNREAD_STEM = "dispatch_not_fully_read"

UNREAD = (
    "BLOCKED: this command nests past shellscan's nesting limit (%d levels of `sh -c`,\n"
    "`eval`, command substitution or wrapper launches), so the walk stopped there and\n"
    "left the rest unread. No pre-bash guard can judge text it never read, so the whole\n"
    "chain refuses it rather than letting every guard fail open.\n"
    "\n"
    "Flatten it: run the inner command directly, or put it in a script file.\n"
)


def _not_fully_read(cmd):
    """`shellscan.not_fully_read(cmd)`, behind a seam of this module so a test can break the chain's check without breaking the guards that call the same function."""
    return importlib.import_module("rediacc_hooks.shellscan").not_fully_read(cmd)


def _unread_refusal(payload, cwd, env, budget):
    """(refusal text or "", crash text or "", timed out ms or None) for a pre-bash payload: the UNREAD refusal when `shellscan.not_fully_read` holds for its command."""
    # Deferred: importing the lexer costs about 60 ms (`python3 -X importtime`, 2026-12-15), which the pre-edit and pre-ask chains never need.
    shellscan = importlib.import_module("rediacc_hooks.shellscan")
    cmd = hookio.Event(payload, cwd=cwd, env=env).field("tool_input", "command")
    if not cmd:
        return "", "", None
    t0 = time.perf_counter()
    try:
        cut = call_with_budget(lambda: _not_fully_read(cmd), budget)
    except GuardTimeout:
        return "", "", round((time.perf_counter() - t0) * 1000, 2)
    except Exception as exc:
        # The check is an addition to the guards, so a broken one fails safe: say so once and let the guards decide, never block every command.
        sys.stderr.write(
            "HOOK CHECK SKIPPED: %s could not run (%s: %s); the guards still run.\n"
            % (UNREAD_STEM, type(exc).__name__, exc)
        )
        return "", "", None
    return (UNREAD % shellscan._MAX_DEPTH if cut else ""), "", None


def _run_chain(chain, payload, cwd, env, ledger, budget, chain_budget):
    started = time.perf_counter()
    modules = guards.by_chain(chain)
    if not modules:
        err = [EMPTY_CHAIN % (chain, chain)]
        _record(chain, payload, hookio.DENY, None, [], [], started, ledger, err)
        return hookio.DENY, "", "".join(err)
    out: list[str] = []
    err = []
    crashed: list[str] = []
    timings = []
    timed_out = []
    if chain == "pre-bash":
        refusal, crash, late = _unread_refusal(payload, cwd, env, budget)
        if refusal:
            err.append(refusal)
            _record(chain, payload, hookio.DENY, UNREAD_STEM, [], [], started, ledger, err)
            return hookio.DENY, "", "".join(err)
        if crash:
            crashed.append(UNREAD_STEM)
            err.append(crash)
        if late is not None:
            timed_out.append((UNREAD_STEM, late, "open"))
            err.append(
                "HOOK CHECK TIMED OUT: %s did not answer within %.1fs; the guards still run.\n"
                % (UNREAD_STEM, budget)
            )
    for module in modules:
        event = hookio.Event(payload, cwd=cwd, env=env)
        t0 = time.perf_counter()
        # The chain's remainder caps the guard's own budget, so the dispatcher always outlives the guards and writes its row.
        allowed = min(guard_budget(module, budget), chain_budget - (t0 - started))
        try:
            if allowed <= 0:
                raise GuardTimeout
            rc = call_with_budget(lambda m=module, e=event: m.run(e), allowed)
        except GuardTimeout:
            ms = round((time.perf_counter() - t0) * 1000, 2)
            timings.append((_stem(module), ms))
            closed = fails_closed(module)
            timed_out.append((_stem(module), ms, "closed" if closed else "open"))
            # Its stderr is kept, since a half-written warning still names the guard's question; its stdout is not, since a half-written decision document is no decision.
            err.append(guard_result(event, 0)[2])
            shown = max(allowed, 0.0)
            if closed:
                err.append(TIMED_OUT_CLOSED % (module.__name__, chain, shown, _stem(module)))
                _record(
                    chain,
                    payload,
                    hookio.DENY,
                    _stem(module),
                    timings,
                    crashed,
                    started,
                    ledger,
                    err,
                    timed_out,
                )
                return hookio.DENY, "".join(out), "".join(err)
            err.append(TIMED_OUT_OPEN % (module.__name__, chain, shown, _stem(module)))
            continue
        except Exception:
            timings.append((_stem(module), round((time.perf_counter() - t0) * 1000, 2)))
            crashed.append(_stem(module))
            err.append(
                "HOOK GUARD CRASHED: %s (chain %s) raised, so it decided nothing.\n"
                "The rest of the chain still ran. Fix the module; do not delete the\n"
                "guard to make this quiet.\n%s" % (module.__name__, chain, traceback.format_exc())
            )
            continue
        timings.append((_stem(module), round((time.perf_counter() - t0) * 1000, 2)))
        _, one_out, one_err = guard_result(event, rc)
        out.append(one_out)
        err.append(one_err)
        if rc != 0:
            _record(
                chain, payload, rc, _stem(module), timings, crashed, started, ledger, err, timed_out
            )
            return rc, "".join(out), "".join(err)
    rc = 1 if crashed or timed_out else 0
    _record(chain, payload, rc, None, timings, crashed, started, ledger, err, timed_out)
    return rc, "".join(out), "".join(err)


def main(argv):
    # Asked-for help goes to stdout like `--list`, so `--help | less` reads it; a bare call is a usage error and says so on stderr.
    if argv and argv[0] in ("-h", "--help"):
        print(__doc__.strip())
        return 0
    if not argv:
        print(__doc__.strip(), file=sys.stderr)
        return 64
    # An unknown stem (or a misspelled flag) used to reach importlib and end in a traceback; name the real stems instead.
    if argv[0] == "--chain" and len(argv) < 2:
        print("dispatch.py: --chain needs a chain name", file=sys.stderr)
        return 64
    if not argv[0].startswith("--") and argv[0] not in guards.stems():
        print(
            "dispatch.py: no guard named %r; `dispatch.py --list` prints every guard" % argv[0],
            file=sys.stderr,
        )
        return 64
    if argv[0].startswith("--") and argv[0] not in ("--list", "--chain"):
        print("dispatch.py: unknown option %r" % argv[0], file=sys.stderr)
        return 64
    if argv[0] == "--list":
        for stem in guards.stems():
            module = guards.load(stem)
            evidence = "own-suite" if guards.has_own_suite(module) else "golden"
            print("%-10s %-40s %s" % (module.CHAIN, stem, evidence))
        return 0
    payload = sys.stdin.read()
    # The floor of hookio.CHILD_ENV_FLOOR for this process and everything it starts, however it was started (#1198cd5a).
    for key, value in hookio.CHILD_ENV_FLOOR.items():
        os.environ.setdefault(key, value)
    if argv[0] == "--chain":
        override = os.environ.get(BUDGET_ENV, "")
        try:
            budget = float(override) if override else None
        except ValueError:
            budget = None
        rc, out, err = run_chain(argv[1], payload, ledger=ledger_path(), budget=budget)
    else:
        rc, out, err = run_one(argv[0], payload)
    sys.stdout.write(out)
    sys.stderr.write(err)
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
