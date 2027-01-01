"""Block long FOREGROUND sleeps (catches the sleep+gh-run-view polling pattern).

Two corrections landed 2026-08-25, both found while landing console#574.

1. It read the FIRST sleep in the command (`head -1`), not the longest, so the sanctioned watch (`sleep 20` in its error arm, `sleep 90` in its stability arm) passed only on the order of its arms. It now takes the MAXIMUM.
2. A long sleep is only expensive in the FOREGROUND, where it stalls the session; in a harness background task it is how a terminal-state watch idles between polls, so run_in_background gets a higher cap. block_ci_polling.py still catches real foreground polling shapes.

COMMAND POSITION, NOT TEXT (2026-10-01, #8e5a6452). The guard used to grep the raw command, so the word inside a QUOTED argument was read as a pause: a `printf` writing commit-message prose that named a 600-second sleep, and a worklist `--add "<text naming one>"`, were refused although neither runs anything. It now asks `shellscan._analyse` for the commands bash would run.
A `sleep` is judged only where it is the command, after `do`, `then`, `!`, `timeout N`, `nohup`, `env`, `sudo` and the other prefixes the walk strips. The walk still descends into `sh -c` payloads, `eval`, substitutions, and a heredoc, here-string or `echo`/`cat` pipe fed to a shell, so every way of RUNNING a sleep is still seen.

Two places keep the old text match, because a narrowing there would fail silently. A HEREDOC BODY is still scanned under the operator's 2026-08-25 ruling pinned in tests/hookcases.py: a heredoc is where a genuine long sleep would hide, so a commit message passed as `-F - <<EOF` that quotes one is still refused (write the message with the Write tool and pass it by path). The one exception is a heredoc that is DATA (`_data_bodies`, #02299eba).
The operands of a command that runs them ELSEWHERE (`ssh`, `docker`, `podman`, `kubectl`, `watch`) are also scanned as text, since the walk does not follow a remote shell.

The duration is read the way `sleep` reads it: every operand is summed, each with an optional `s`/`m`/`h`/`d` suffix, so `sleep 1m` is sixty seconds and `sleep infinity` never ends. A LEADING ZERO IS DECIMAL: `024` is twenty-four seconds.
"""

import ast
import math
import re
from typing import Any

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import tables

__getattr__ = tables("block_long_sleep", "EDGE_CASES")

CHAIN = "pre-bash"
ORDER = 13

FG_MAX = 20
BG_MAX = 120

# Correction 1, undone: reading the FIRST sleep instead of the largest is exactly what let the sanctioned watch through on the accident of arm order.
DEFECT = ("ordered[-1]", "ordered[0]")

FG_MESSAGE = (
    "❌ BLOCKED: Do not use sleep > %ss in the foreground -- it stalls the session, and it is half of the sleep+gh-run-view polling pattern. To wait on CI, run .ci/scripts/ci/ci-trace.py --wait with run_in_background:true: it owns its own polling interval, so you never write a sleep at all. The CI watchdog auto-retries transient failures and attempt 2 lands on the SAME Console CI run; the script reads the head's rollup, so that rerun replaces the old attempt. Do NOT rely on gh run watch: it has dropped silently on terminal runs (observed 4/4); a process exit on terminal state is the reliable notification. Also: a PostToolUse hook auto-cancels old CI runs on every git push, so you never need to cancel manually."
    % FG_MAX
)


def _arith(value):
    """An operand's whole number, read in base ten: leading zeros are decimal, as `sleep` reads them."""
    return int(value, 10)


_UNIT = {"": 1, "s": 1, "m": 60, "h": 3600, "d": 86400}
_OPERAND = re.compile(r"^([0-9]+(?:\.[0-9]*)?|\.[0-9]+)([smhd]?)$")
# The text match kept for heredoc bodies and remote operands: a literal SPACE, as the original `grep -oE 'sleep +[0-9]+'` had it. The word itself (or its Homebrew `g` spelling), not the tail of an identifier: `block_long_sleep 413` in a commit message names the guard, not a pause (2026-12-09 misfire).
_TEXT_SLEEP = re.compile(r"(?<![\w-])g?sleep +([0-9]+)")
# Commands that run their operands somewhere the walk does not follow (a remote shell, a container, a repeated `sh -c`).
_ELSEWHERE = frozenset(("ssh", "docker", "podman", "kubectl", "watch"))


def _duration(argv):
    """What `sleep` itself waits for these operands: their sum, `infinity` as inf, None when no operand is a duration."""
    total = 0.0
    found = False
    for arg in argv:
        if arg.lower() in ("inf", "infinity"):
            return math.inf
        match = _OPERAND.match(arg)
        if match is None:
            continue
        number = match.group(1)
        value = _arith(number) if number.isdigit() else float(number)
        total += value * _UNIT[match.group(2)]
        found = True
    return total if found else None


def _program_texts(cmd, cwd, runs):
    """The program text of every interpreter run that the heredoc scan does not already cover: an inline `-c`/`-e` program and a script run BY PATH, as `shellscan.interpreter_program` reads them (#78afdc0b). A program read from stdin is a heredoc body, scanned below whatever reads it.
    A Python script run by path is reduced to what it executes (`_executed`), so a pause named in a string it only writes to a file is not read as one (2026-12-08), unless the same command also runs text it wrote (`_runs_text`: `bash f`, `./f`), where the script is read whole (reviews f445b5e0.3, 7452d393.1). An inline program drops only a literal handed directly to `print` or a logger (`_unprinted`), and only when the command's stdout does not escape (`_stdout_escapes`); every other literal is kept, as the rows pinned in the test file require.
    An "unjudgeable" script is not refused here, unlike the shell-write guards: this guard bounds a pause's COST, and a script the walk cannot read is no more likely to hold one than any other command."""
    if not shellscan.PROGRAM_PREFILTER.search(cmd):
        return []
    out = []
    # Beside a run that can execute text this command wrote (`bash f`, `./f`), a pause the script only writes may be the one that runs, so its whole text stays read (review f445b5e0.3).
    runs_text = _runs_text(cmd, cwd, runs)
    for run_ in runs:
        text, kind = shellscan.interpreter_program(run_, cmd, cwd)
        if kind not in ("inline", "file") or not text:
            continue
        if _is_python(run_):
            if kind == "file":
                text = text if runs_text else _executed(text)
            elif not _stdout_escapes(cmd):
                text = _unprinted(text)
        out.append(text)
    return out


# Calls that start a process or hand text to one. A string literal inside their arguments can be run; a literal anywhere else in a script is data.
_RUNNERS = frozenset(("system", "popen", "Popen", "run", "call", "check_call", "check_output", "getoutput", "getstatusoutput", "posix_spawn", "spawn", "create_subprocess_shell", "create_subprocess_exec", "communicate", "send", "sendline", "execv", "execve", "execvp", "execl", "execle", "execlp", "execlpe", "execvpe", "spawnl", "spawnv", "spawnlp", "spawnvp"))  # fmt: skip
# Names that run text built elsewhere, or reach a runner by no name this scan reads: such a script keeps every literal.
_OPAQUE = frozenset(
    ("eval", "exec", "compile", "__import__", "getattr", "importlib", "globals", "locals", "vars")
)


def _call_name(func):
    if isinstance(func, ast.Name):
        return func.id
    return func.attr if isinstance(func, ast.Attribute) else ""


def _is_runner(func):
    """A process-starting call, or a write to a child's stdin (`p.stdin.write(...)`)."""
    name = _call_name(func)
    if name in _RUNNERS or name.startswith(("exec", "spawn")):
        return True
    return (
        name in ("write", "writelines")
        and isinstance(func, ast.Attribute)
        and isinstance(func.value, ast.Attribute)
        and func.value.attr == "stdin"
    )


def _literal_text(node, assigned):
    """Every string a runner argument can carry: its constants (an argv list joined by spaces, as a shell would see it) and the constants a plain name in it was assigned."""
    parts = []
    for sub in ast.walk(node):
        if isinstance(sub, (ast.List, ast.Tuple)):
            items = [
                e.value
                for e in sub.elts
                if isinstance(e, ast.Constant) and isinstance(e.value, (str, bytes))
            ]
            if len(items) == len(sub.elts) and all(isinstance(i, (str, bytes)) for i in items):
                parts.append(" ".join(i.decode() if isinstance(i, bytes) else i for i in items))
        elif isinstance(sub, ast.Constant) and isinstance(sub.value, (str, bytes)):
            v = sub.value
            parts.append(v.decode(errors="replace") if isinstance(v, bytes) else v)
        elif isinstance(sub, ast.Name):
            parts.extend(assigned.get(sub.id, ()))
    return parts


def _executed(text):
    """What a Python script run by path itself executes: `time.sleep(N)` calls as the words `sleep N`, and the strings handed to a runner (`os.system`, `subprocess.*`, a child's stdin). A pause named in a string the script only stores or writes to a file is not one. Unparseable text, or a script that uses `eval`/`exec`/`getattr` and the like, keeps every literal: when in doubt, read it all."""
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError):
        return text
    if any(
        (isinstance(n, ast.Name) and n.id in _OPAQUE)
        or (isinstance(n, ast.Attribute) and n.attr in _OPAQUE)
        for n in ast.walk(tree)
    ):
        return text
    assigned: dict[Any, Any] = {}
    for n in ast.walk(tree):
        if (
            isinstance(n, ast.Assign)
            and isinstance(n.value, ast.Constant)
            and isinstance(n.value.value, (str, bytes))
        ):
            for t in n.targets:
                if isinstance(t, ast.Name):
                    assigned.setdefault(t.id, []).extend(_literal_text(n.value, {}))
    out = []
    for n in ast.walk(tree):
        if not isinstance(n, ast.Call):
            continue
        if _call_name(n.func) == "sleep":
            first = n.args[0] if n.args else None
            if isinstance(first, ast.Constant) and isinstance(first.value, (int, float)):
                seconds = first.value
                out.append("sleep %s" % (int(seconds) if float(seconds).is_integer() else seconds))
        elif _is_runner(n.func):
            for arg in list(n.args) + [kw.value for kw in n.keywords]:
                out.extend(_literal_text(arg, assigned))
    return "\n".join(out)


_STREAMS = frozenset(("stdout", "stderr", "__stdout__", "__stderr__"))
_LOGGER_METHODS = frozenset(("debug", "info", "warning", "error", "critical", "exception", "log"))
# Any mention of one of these means the program can start a process or a shell, so nothing in it is dropped (review c90f8612.1, .2).
_EXECUTORS = frozenset(("os", "subprocess", "system", "popen", "popen2", "popen3", "Popen", "pty", "spawn", "posix_spawn", "execv", "execve", "execvp", "execl", "execle", "execlp", "execlpe", "execvpe", "spawnl", "spawnv", "spawnlp", "spawnvp", "run", "call", "check_call", "check_output", "getoutput", "getstatusoutput", "exec", "eval", "compile", "__import__", "importlib", "asyncio", "create_subprocess_shell", "create_subprocess_exec", "ctypes", "multiprocessing", "pexpect", "sh", "plumbum", "fabric", "paramiko", "shlex", "open", "io", "pathlib", "Path", "tempfile", "redirect_stdout", "redirect_stderr", "getattr", "setattr", "__builtins__", "builtins", "_io", "globals", "locals", "vars"))  # fmt: skip


def _is_python(run_):
    """Whether the run's interpreter is Python (its program text can be parsed)."""
    return run_.name.rsplit("/", 1)[-1].startswith("python")


# The file-handling names `_EXECUTORS` keeps for the inline case. A script or heredoc program that only reads and writes files starts nothing: a file it writes is judged when a later command runs it, so these do not make its text a pause.
_FILE_IO = frozenset(("open", "io", "pathlib", "Path", "tempfile"))


def _inert_python(text, cmd):
    """Whether a Python program read from a heredoc or a script file starts no process and sends no stdout anywhere a shell reads: its text then only BUILDS strings, so a pause named in it runs nothing (2026-12-07: `python3 - <<'EOF'` assembling a string, and a fix script run by path holding the same words, were refused). Unparseable text, any executor name, a rebound stream and a piped, captured or redirected command all stay judged as text."""
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError):
        return False
    if _reaches_a_process(tree, _EXECUTORS - _FILE_IO):
        return False
    shell = cmd
    for body in shellscan.heredoc_bodies(cmd):
        shell = shell.replace(body, "")
    return not _stdout_escapes(shell)


def _reaches_a_process(tree, executors=None):
    """Whether any name, attribute, import or call in the program could start a process or shell, or send its stdout to a file or another stream a later command runs (`sys.stdout = open(...)`, `redirect_stdout`). When in doubt: yes."""
    executors = _EXECUTORS if executors is None else executors
    for node in ast.walk(tree):
        if (
            isinstance(node, ast.Attribute)
            and node.attr in _STREAMS
            and isinstance(node.ctx, ast.Store)
        ):
            return True
        if isinstance(node, ast.Name) and node.id in executors:
            return True
        if isinstance(node, ast.Attribute) and node.attr in executors:
            return True
        if isinstance(node, ast.Import) and any(
            a.name.split(".")[0] in executors for a in node.names
        ):
            return True
        if isinstance(node, ast.ImportFrom) and (node.module or "").split(".")[0] in executors:
            return True
    return False


def _is_printer(func):
    """`print(...)`, `sys.stdout.write(...)`, `sys.stderr.write(...)` or a `logging`/`logger`/`log` method: a call that only emits its argument."""
    if isinstance(func, ast.Name):
        return func.id == "print"
    if not isinstance(func, ast.Attribute):
        return False
    base = func.value
    if func.attr == "write":
        return (
            isinstance(base, ast.Attribute)
            and base.attr in ("stdout", "stderr")
            and isinstance(base.value, ast.Name)
            and base.value.id == "sys"
        )
    if func.attr not in _LOGGER_METHODS:
        return False
    # A logger receiver is a bare name (`logging`, `logger`, `log`, any case) or an attribute of that name (`self.logger`).
    name = base.id if isinstance(base, ast.Name) else getattr(base, "attr", "")
    return name.lower() in _LOGGER_NAMES


_LOGGER_NAMES = frozenset(("logging", "logger", "log"))
# Where a program's stdout can go and be RUN: a pipe (`| bash`, `| xargs`), a command or process substitution, or a file written for a later `bash f` (review 7eedcd63.1). A `||` is not a pipe. When in doubt the command counts as feeding something, so its printed literals are read.
_STDOUT_ESCAPES = re.compile(r"(?<!\|)\|(?!\|)|\$\(|`|<\(|>\(|>")


def _stdout_escapes(cmd):
    """Whether the command could hand a program's printed output to anything: a printed literal is dropped only from a command with no pipe, substitution or redirect at all, whatever stage the program is."""
    return _STDOUT_ESCAPES.search(cmd) is not None


def _file_is_std(call):
    """True when the call names no `file=`, or `file=sys.stdout` / `file=sys.stderr` exactly: any other target may be a file a later command runs, so its literals stay (review 2b1a29af.1)."""
    for kw in call.keywords:
        if kw.arg == "file" or kw.arg is None:
            v = kw.value
            if not (
                kw.arg == "file"
                and isinstance(v, ast.Attribute)
                and v.attr in ("stdout", "stderr")
                and isinstance(v.value, ast.Name)
                and v.value.id == "sys"
            ):
                return False
    return True


def _unprinted(text):
    """A Python program's text without the string literals handed DIRECTLY to `print`, `sys.stdout.write`, `sys.stderr.write` or a logger call (`logging.info`, `logger.info`, `self.logger.info`): such a literal names a pause, it does not run one (2026-11-29: `python3 -c "print('<pause> 30')"` was refused).
    Dropped only when nothing in the program can reach a process (`os`, `subprocess`, `exec*`, `eval`, a shell and the like): one such mention keeps every literal, so `print(os.system('<pause> 900'))` and a literal written to a shell's stdin are still read. A literal nested in an argument expression, a variable, and unparseable text all stay (review c90f8612.1-.3), and so does a literal handed to `print(..., file=X)` unless X is `sys.stdout` or `sys.stderr` (`_file_is_std`): any other file object can be a pipe a shell reads.
    The caller also keeps every literal when the command pipes, captures or redirects output (`_stdout_escapes`): what a program prints can be run by the shell that reads it."""
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError):
        return text
    if _reaches_a_process(tree):
        return text
    direct = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and _is_printer(node.func) and _file_is_std(node):
            for arg in list(node.args) + [kw.value for kw in node.keywords]:
                if isinstance(arg, ast.Constant):
                    direct.add(id(arg))
    kept = [
        n.value
        for n in ast.walk(tree)
        if isinstance(n, ast.Constant) and isinstance(n.value, str) and id(n) not in direct
    ]
    return "\n".join(kept)


def _inert_stdin_bodies(cmd, cwd):
    """The heredoc bodies that are the OWN stdin program of a Python run (`python3 - <<EOF`) and are inert Python (`_inert_python`), one entry per body. Every other heredoc (a commit message, a doc, a shell, one beside the Python run) is absent, so its body stays scanned under the 2026-08-25 ruling."""
    if not shellscan.PROGRAM_PREFILTER.search(cmd):
        return []
    inert = []
    for run_ in shellscan.every_run(cmd):
        text, kind = shellscan.interpreter_program(run_, cmd, cwd)
        if kind != "stdin" or not text or not _is_python(run_):
            continue
        own = [st.text for st in run_.feed_stages if st.kind == "data"]
        if own and _inert_python("\n".join(own), cmd):
            inert.extend(own)
    return inert


def _sleeps(cmd, cwd=None):
    """Every sleep in `cmd`, in seconds: the commands bash runs, then the text kept on purpose."""
    found = []
    runs = shellscan.every_run(cmd)
    # LAUNCHED COMMANDS COUNT (#503f0ba8): `find . -exec <pause> \;` and `npx <pause>` stall the session exactly as the bare pause does, so the walk includes what `npx` and `find -exec` start (`shellscan.every_run`).
    for run_ in runs:
        base = run_.name.rsplit("/", 1)[-1]
        if base == "sleep":
            # `xargs sleep` takes its operands from stdin: the exact words when known, else every fed word (over-reading).
            fed = (run_.feed_words or (run_.feed or "").split()) if run_.xargs is not None else []
            seconds = _duration(list(run_.argv) + list(fed))
            if seconds is not None:
                found.append(seconds)
        elif base in _ELSEWHERE:
            found.extend(_arith(m) for m in _TEXT_SLEEP.findall(" ".join(run_.argv)))
    # The 2026-08-25 ruling: every heredoc body, nested in a payload or not, except one that is only data (`_data_bodies`) or the program of an inert stdin Python run (`_inert_stdin_bodies`) in a command that runs no text it wrote (`_runs_text`).
    bodies = shellscan.heredoc_bodies(cmd)
    # Beside a run that can execute text this command wrote (`bash f`, `./f`, `source f`), an inert program may have written the pause it runs, so its body stays read (review f445b5e0.3).
    for own in _inert_stdin_bodies(cmd, cwd) if bodies and not _runs_text(cmd, cwd, runs) else ():
        for i, body in enumerate(bodies):
            if body.strip() == own.strip():
                del bodies[i]
                break
    data = _data_bodies(cmd, cwd, runs)
    for body in bodies:
        if body not in data:
            found.extend(_arith(m) for m in _TEXT_SLEEP.findall(body))
    # A PROGRAM'S TEXT IS READ THE WAY A HEREDOC BODY IS (#78afdc0b): `python3 -c 'os.system("<pause> 900")'` and the same line in a script run by path stall the session exactly as the heredoc form, which was the only one refused (rc 0 against rc 2 at c72518af1).
    for text in _program_texts(cmd, cwd, runs):
        found.extend(_arith(m) for m in _TEXT_SLEEP.findall(text))
    return found


# Runs that can execute text this command wrote or fed: beside one, no heredoc is read as data.
_RUNS_TEXT = {*shellscan.SHELL_NAMES, *shellscan.SOURCE_WORDS, "eval", "xargs", *_ELSEWHERE}


def _runs_text(cmd, cwd, runs):
    """Whether any run could execute text this command wrote or fed: a shell, `source`, `eval`, `xargs`, a remote runner, or a script run by its shell (`bash x.sh`, `./x.sh`)."""
    return any(
        r.name.rsplit("/", 1)[-1] in _RUNS_TEXT or shellscan.shell_script_operand(r, cmd, cwd)
        for r in runs
    )


def _data_bodies(cmd, cwd, runs):
    """The heredoc bodies that are DATA, not a pause of this shell (#02299eba): a compose file written with `cat > f <<EOF` and a `worklist.py --add-many <<EOF` naming a 600-second pause were refused on 2026-12-08.
    A body is data when exactly one run reads it and that run is `cat`/`tee` writing it to a file or a script an interpreter runs BY PATH (`_reads_as_data`). Nothing is data when any run could execute text: a shell, `source`, `eval`, `xargs`, a remote runner, or a script run by its shell (`bash x.sh`, `./x.sh`), so `cat > x.sh <<EOF` followed by `bash x.sh` is still read."""
    if _runs_text(cmd, cwd, runs):
        return set()
    readers: dict[Any, Any] = {}
    for r in runs:
        for stage in r.feed_stages:
            if stage.kind == "data":
                readers.setdefault(stage.text, []).append(r)
    return {b for b, rs in readers.items() if len(rs) == 1 and _reads_as_data(rs[0], cmd, cwd)}


def _reads_as_data(run_, cmd, cwd):
    """Whether the run only stores or reads its stdin. `cat` (no file operand) or `tee` whose every output is a file or /dev/null stores it (a stream it could print to is read by a second run, so the one-reader rule covers it). A tracked, unchanged script is the repo's own code and is taken as reading its stdin as data; an untracked or written one must be Python that reaches no process; anything unjudgeable is not data."""
    base, argv = run_.name.rsplit("/", 1)[-1], list(run_.argv)
    if base in ("cat", "tee"):
        files = [a for a in argv if not a.startswith("-")] if base == "tee" else []
        outs = list(run_.writes) + files
        ok = all(o == "/dev/null" or not o.startswith("/dev/") for o in outs)
        return ok and bool(run_.writes) and not (base == "cat" and any(a != "-" for a in argv))
    if (
        not base.startswith(shellscan.INTERPRETER_NAMES)
        or shellscan.program_parse(base, argv)[0] != "file"
    ):
        return False
    text, kind = shellscan.interpreter_program(run_, cmd, cwd)
    if kind is None:
        return True
    if kind != "file" or not _is_python(run_):
        return False
    try:
        return not _reaches_a_process(ast.parse(text))
    except (SyntaxError, ValueError):
        return False


def _label(seconds):
    if seconds == math.inf:
        return "infinity"
    return "%d" % seconds if seconds == int(seconds) else "%g" % seconds


def run(ev):
    cmd = ev.raw("tool_input", "command")
    bg = ev.flag("tool_input", "run_in_background")
    # The harness runs this chain for the Monitor tool too, with its own tool name (#294a24a0, measured 2026-12-08: an until-loop pausing 30 seconds was refused as a foreground pause). A Monitor command always runs in the background, so it takes the background cap.
    if ev.field("tool_name") == "Monitor":
        bg = "true"

    # The MAXIMUM sleep in the command, not the first one.
    ordered = sorted(_sleeps(cmd, ev.field("cwd") or None))
    value = ordered[-1] if ordered else None

    limit = BG_MAX if bg == "true" else FG_MAX

    sleep_val = _label(value) if value is not None else ""
    if value is not None and value > limit:
        if bg == "true":
            ev.warn(
                "❌ BLOCKED: sleep %ss exceeds %ss even for a background task. A watch that "
                "idles this long is not polling, it is asleep; tighten the interval."
                % (sleep_val, BG_MAX)
            )
        else:
            ev.warn(FG_MESSAGE)
        return hookio.DENY
    return hookio.ALLOW
