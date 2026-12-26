"""Refuse a bench wipe run under `timeout`, with its output piped through `tail` or `head`, or with its output sent to /dev/null.

WHY (2026-11-27, PR-TASK a43284ad). A bench runner ran `PYTHONPATH=.ci timeout 100 python3 -m rediacc_ci.ops.reset_bench --yes 2>&1 | tail -4` to prove a refusal. The refusal it meant to prove was still fail-open, so the run wiped the bench D1 and began deleting configs-bench; at 100 s `timeout` killed it part way through the bucket, and `tail -4` kept four lines of a run whose every line mattered. The wrapper did both halves of the damage: it chose WHEN the wipe stopped, and it hid THAT it had stopped. A D1 Time Travel restore an hour later re-attached 585 rows to objects the killed loop had already deleted.

WHAT IS A WIPE. A run of a module in `WIPES` (`python3 -m rediacc_ci.ops.reset_bench`, or its file run by path), wherever `shellscan.every_run` finds it (behind `env`, `nice`, `sudo` and `timeout` itself, inside `bash -c`, under `lease_weight.py --heavy`), and the command a `rediacc_ci.core.bws_env exec ... --` hands its tail to. A run carrying `--help`, `-h` or `--dry-run` deletes nothing and passes. A command that only NAMES the module (a grep, an echo, a heredoc read by `cat`) runs nothing and passes.

WHAT IS REFUSED, for a wipe or a command that runs one:
  1. `timeout` among the prefixes in front of it: a deadline picks the moment the wipe stops.
  2. its output feeding a `tail` or `head` stage of the same pipeline, directly or through stages between (`| tee w.log | tail` too): only the last or first lines survive, and the `PARTIAL <n> of <m> deleted` line a stopped wipe prints is the line that gets cut.
  3. its output redirected to /dev/null.
WHAT PASSES: a plain run, a run with its output written to a file (`> wipe.log 2>&1`, and a `tail wipe.log` as a later command of its own), and `--dry-run` or `--help` under any wrapper.

RESIDUE. The Bash tool's own `timeout` parameter also kills a foreground run; since this change the wipe deletes in batches and records SIGTERM, so that kill leaves a PARTIAL line and the partial-wipe marker rather than a silent half-wipe, and the refusal says to background a long wipe. A wipe started from a script file this walk cannot read is not seen, and neither is a destructive bench command outside `WIPES`.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`); `test-block_wrapped_bench_wipe.py` beside it is its suite, and its DEFECT is planted by the differential.
"""

import re
import shlex

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import tables

__getattr__ = tables("block_wrapped_bench_wipe", "EDGE_CASES")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 80

# The incident's first half: with the deadline check gone, `timeout 100 ... reset_bench --yes` passes again.
DEFECT = ('        if "timeout" in run_.via:\n', "        if False:\n")

# The destructive bench entry points; a new one joins here.
WIPES = ("rediacc_ci.ops.reset_bench",)
WIPE_FILES = frozenset(w.rsplit(".", 1)[-1] + ".py" for w in WIPES)
NEEDLES = tuple(w.rsplit(".", 1)[-1] for w in WIPES)
SAFE_FLAGS = frozenset(("--help", "-h", "--dry-run"))
HIDERS = frozenset(("tail", "head"))
NULL = "/dev/null"
BWS_ENV = "rediacc_ci.core.bws_env"
_PYTHON = re.compile(r"^python(?:3(?:\.[0-9]+)?)?$")
_PY_VALUE_OPTS = frozenset(("-W", "-X", "-Q"))
_MAX_DEPTH = 4

MESSAGE = (
    "BLOCKED: this command runs a bench wipe (`%s`) in a way that can stop it part way unseen:\n"
    "%s"
    "\n"
    "On 2026-11-27 `PYTHONPATH=.ci timeout 100 python3 -m rediacc_ci.ops.reset_bench --yes 2>&1 | tail -4`\n"
    "wiped the bench D1, was killed by `timeout` part way through the config bucket, and `tail` threw the\n"
    "rest of its output away; a D1 restore later re-attached 585 rows to deleted objects.\n"
    "\n"
    "Run the wipe with no deadline and keep all of its output, in a file when it is long, and read the file\n"
    "as a command of its own:\n"
    "\n"
    "  PYTHONPATH=.ci python3 -m rediacc_ci.ops.reset_bench %s > reset-bench.log 2>&1; echo rc=$?\n"
    "\n"
    "A long wipe belongs in a background Bash call (run_in_background), whose timeout is not the foreground\n"
    "default. `--dry-run` and `--help` pass under any wrapper.\n"
)


def _base(name):
    return name.rsplit("/", 1)[-1]


def _is_wipe_file(word):
    return _base(word) in WIPE_FILES


def _python_split(argv):
    """`(target, rest)` for a python command line: the module (`-m X`, `-mX`) or script it runs and the words after it; None for `-c`, stdin or no target."""
    i = 0
    while i < len(argv):
        word = argv[i]
        if word == "-m":
            return (argv[i + 1], argv[i + 2 :]) if i + 1 < len(argv) else None
        if word.startswith("-m"):
            return word[2:], argv[i + 1 :]
        if word in ("-c", "-") or word.startswith("-c"):
            return None
        if word in _PY_VALUE_OPTS:
            i += 2
            continue
        if not word.startswith("-"):
            return word, argv[i + 1 :]
        i += 1
    return None


def _deletes(name, argv, depth=0):
    """Whether running NAME ARGV deletes through a bench wipe: the wipe itself without a safe flag, a `bws_env exec` whose tail is one, or a command (a `bash -c` payload, a launcher) whose own walk finds one."""
    argv = list(argv)
    if depth > _MAX_DEPTH:
        return True  # past the cap the walk cannot tell, and the text names a wipe: refuse
    args = None
    if _is_wipe_file(name):
        args = argv
    elif _PYTHON.match(_base(name)):
        split = _python_split(argv)
        if split is None:
            return False
        target, rest = split
        if target in WIPES or _is_wipe_file(target):
            args = rest
        elif target == BWS_ENV and "exec" in rest and "--" in rest:
            tail = rest[rest.index("--") + 1 :]
            return bool(tail) and _text_deletes(shlex.join(tail), depth + 1)
    if args is not None:
        return not SAFE_FLAGS.intersection(args)
    if not any(n in " ".join(argv) for n in NEEDLES):
        return False
    return any(
        _deletes(r.name, r.argv, depth + 1)
        for r in shellscan.every_run(shlex.join([name, *argv]))
        if (r.name, list(r.argv)) != (name, argv)
    )


def _text_deletes(text, depth=0):
    return any(_deletes(r.name, r.argv, depth) for r in shellscan.every_run(text))


def _wipe_args(run_):
    """The arguments a wipe run was given, or None when RUN_ only wraps one (a shell payload, `bws_env exec`)."""
    if _is_wipe_file(run_.name):
        return list(run_.argv)
    if _PYTHON.match(_base(run_.name)):
        split = _python_split(list(run_.argv))
        if split is not None and (split[0] in WIPES or _is_wipe_file(split[0])):
            return list(split[1])
    return None


def _label(run_):
    return " ".join([_base(run_.name), *run_.argv])[:90]


def run(ev):
    cmd = ev.raw("tool_input", "command")
    if not any(n in cmd for n in NEEDLES):
        return hookio.ALLOW
    problems = []
    wipe = None
    for run_ in shellscan.every_run(cmd):
        if _base(run_.name) in HIDERS:
            for stage in run_.feed_stages:
                if stage.kind == "stage" and _text_deletes(stage.text):
                    problems.append(
                        "its output feeds `%s`, which keeps only the %s lines; a stopped wipe's "
                        "`PARTIAL <n> of <m> deleted` line is the one that gets cut"
                        % (_label(run_), "last" if _base(run_.name) == "tail" else "first")
                    )
                    break
            continue
        if not _deletes(run_.name, run_.argv):
            continue
        wipe = wipe or run_
        if "timeout" in run_.via:
            problems.append(
                "it runs under `timeout`, which decides when the wipe stops: SIGTERM part way "
                "through a bucket leaves the D1 and the bucket out of step"
            )
        if NULL in run_.writes or NULL in run_.xwrites:
            problems.append("its output goes to /dev/null, so nothing says how far it got")
    if not problems:
        return hookio.ALLOW
    args = _wipe_args(wipe) if wipe is not None else None
    ev.warn_raw(
        MESSAGE
        % (
            _label(wipe) if wipe is not None else "reset_bench",
            "".join("  - %s\n" % p for p in dict.fromkeys(problems)),
            shlex.join(args) if args else "--region <r> --yes",
        )
    )
    return hookio.DENY
