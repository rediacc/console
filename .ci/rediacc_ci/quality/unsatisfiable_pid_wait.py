"""A committed wait loop whose liveness check falls back to a PID that is always alive.

WHY. Task b9fd3td29 wedged for over 24 hours on `until ... || ! [ -e /proc/$(cat out.pid 2>/dev/null || echo 1) ]; do sleep 5; done` (docs/agent-reference/TRAPS.md). The pidfile was never written, `cat` failed, `|| echo 1` substituted init's PID, `/proc/1` exists on every live Linux system, and the loop could never exit. `block_unsatisfiable_pid_wait.py` (chain `pre-bash`) refuses that command when an agent TYPES it. Nothing refused it in a COMMITTED script, which runs unattended in CI or on a machine where nobody is watching the loop: reggate debt 56191d885842.

THE SHAPE, the same one the guard anchors and one step wider:

  - a loop condition: `while` or `until` up to the `; do` that closes it (or the end of the logical line, for a `do` on the next line);
  - a liveness test on a command substitution: `-e`/`-d` on `/proc/$(...)`, `kill -0 $(...)` or `ps -p $(...)`. The guard leaves `kill -0` as a named v1 gap; a committed script has no such excuse, so this gate covers it, and `ps -p` is the third spelling of the same question;
  - the substitution is exactly `cat <one path> [2>/dev/null] || echo <fallback>`;
  - the fallback is provably alive for as long as the loop runs: `1` (init) or `$$` (the waiting shell itself);
  - the polarity makes the loop endless: the test is always true, so `while <alive>` and `until ! <alive>` never exit, while `while ! <alive>` and `until <alive>` exit at once and pass. A `!` is read when it stands directly before the test (`! [ -e /proc/...`, `[ ! -e /proc/...`, `! kill -0 ...`).

A fallback of `0` (never alive, so an honest "not started yet"), any other literal, a variable, a one-shot `if`, and a `cat || echo 1` outside a liveness test (the ordinary read-with-default idiom) all pass: each is either not provably wrong or not an unbounded wait.

THE CORPUS is every tracked shell script, Dockerfile and GitHub workflow or action, in the console and in each checked-out submodule (`git ls-files --recurse-submodules`). Comment lines are dropped before backslash continuations are joined, so a documented example of the trap is not a finding and a wrapped condition reads as one line.

CONTROL FIRST. Before the tree is read, a script carrying the planted trap (built at run time, so this file never holds a live instance of it) is scanned through the same file reader the tree goes through, and must yield one finding; the same script with a `0` fallback must yield none. A failed control refuses to report on the tree. `--root <dir>` reads another checkout, which is how the gate test drives the entry point over a scratch repository.

---- gate ----
step: Wait loops can exit
needs: submodules
lane: quality-code
why: a committed wait loop whose liveness check is `$(cat <pidfile> || echo 1)` or `echo $$` can never exit when the pidfile is missing (reggate debt 56191d885842, task b9fd3td29 wedged 24 hours); the pre-bash guard covers only typed commands.
---- end gate ----
"""

import os
import re
import subprocess
import sys
import tempfile

from rediacc_ci import controls
from rediacc_ci.quality import gate_args

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))

# The console alone held 163 such files (193 with the submodules) when this gate was written; below this the listing is broken, not the tree clean.
MIN_FILES = 100

PATHSPECS = (
    "*.sh",
    "*.bash",
    "*Dockerfile",
    "*Dockerfile.*",
    "*.dockerfile",
    ".github/*.yml",
    ".github/*.yaml",
)

# The PIDs alive for the whole time a loop could run. Any other literal, 0 above all, is not provably wrong.
ALWAYS_ALIVE = ("1", "$$")

LOOP_HEAD = re.compile(r"(?:^|[;&|(!{]|\bthen|\bdo|\belse)\s*(?:while|until)\b")
DO_CLOSE = re.compile(r";\s*do\b")
# Each liveness test, ending at the `(` of the substitution it tests.
LIVENESS = re.compile(
    r"(?:-[ed]\s+\"?/proc/|\bkill\s+-0\s+(?:--\s+)?\"?|\bps\s+(?:-\w+\s+)*-p\s*\"?)\$\("
)
# A `!` directly before a liveness test: `! [ -e /proc/...`, `[ ! -e /proc/...`, `! kill -0 ...`.
NEGATED_BEFORE = re.compile(r"!\s*(?:(?:\[\[?|test)\s+)?$")
LEFT_IS_BARE_CAT = re.compile(r"^\s*cat\s+[^|;&\s]+(?:\s*2>\s*/dev/null)?\s*$")
RIGHT_IS_ECHO = re.compile(r"^\s*echo\s+(?:-[A-Za-z]+\s+)?(\S+)\s*$")


def logical_lines(text):
    """[(first line number, logical line)]: comment lines dropped, backslash continuations joined."""
    out: list[tuple[int | None, str]] = []
    start = None
    buf = []
    for n, raw in enumerate(text.split("\n"), 1):
        if raw.lstrip().startswith("#"):
            continue
        if start is None:
            start = n
        if raw.rstrip().endswith("\\"):
            buf.append(raw.rstrip()[:-1])
            continue
        buf.append(raw)
        out.append((start, " ".join(buf)))
        start, buf = None, []
    if buf:
        out.append((start, " ".join(buf)))
    return out


def substitution(text, open_idx):
    """The body of the `$( ... )` whose `(` sits at open_idx, quotes respected; None when unbalanced."""
    depth = 0
    in_sq = in_dq = False
    for i in range(open_idx, len(text)):
        ch = text[i]
        if in_sq:
            in_sq = ch != "'"
        elif in_dq:
            in_dq = not (ch == '"' and text[i - 1] != "\\")
        elif ch == "'":
            in_sq = True
        elif ch == '"':
            in_dq = True
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                return text[open_idx + 1 : i]
    return None


def split_or(body):
    """(left, right) around the first `||` outside quotes, or None."""
    in_sq = in_dq = False
    for i in range(len(body) - 1):
        ch = body[i]
        if in_sq:
            in_sq = ch != "'"
        elif in_dq:
            in_dq = not (ch == '"' and body[i - 1] != "\\")
        elif ch == "'":
            in_sq = True
        elif ch == '"':
            in_dq = True
        elif ch == "|" and body[i + 1] == "|":
            return body[:i], body[i + 2 :]
    return None


def always_alive_fallback(body):
    """The fallback token when `body` is `cat <path> || echo <always-alive PID>`, else None."""
    halves = split_or(body)
    if halves is None or not LEFT_IS_BARE_CAT.match(halves[0]):
        return None
    m = RIGHT_IS_ECHO.match(halves[1])
    if not m:
        return None
    token = m.group(1)
    if len(token) >= 2 and token[0] == token[-1] and token[0] in "'\"":
        token = token[1:-1]
    return token if token in ALWAYS_ALIVE else None


def offences_in(text):
    """[(line number, fallback, logical line)] for every unsatisfiable liveness wait in one file."""
    out = []
    for lineno, line in logical_lines(text):
        if "$(" not in line:
            continue
        for head in LOOP_HEAD.finditer(line):
            close = DO_CLOSE.search(line, head.end())
            condition = line[head.end() : close.start() if close else len(line)]
            until = "until" in head.group()
            for test in LIVENESS.finditer(condition):
                # The test is always true (the fallback PID is alive), so `while` never exits on it and `until` never exits on its negation; the other two pairings exit at once.
                if until != bool(NEGATED_BEFORE.search(condition[: test.start()])):
                    continue
                body = substitution(condition, test.end() - 1)
                fallback = always_alive_fallback(body) if body is not None else None
                if fallback is not None:
                    out.append((lineno, fallback, " ".join(line.split())[:160]))
    return out


def tracked_files(root):
    """Every tracked file of the corpus, console and checked-out submodules; None when git fails."""
    proc = subprocess.run(
        ["git", "-C", root, "ls-files", "--recurse-submodules", "--", *PATHSPECS],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        sys.stderr.write(proc.stderr)
        return None
    return [p for p in proc.stdout.split("\n") if p.strip()]


def scan_file(path):
    with open(path, encoding="utf-8", errors="replace") as fh:
        return offences_in(fh.read())


def planted_script(fallback):
    """A wait loop carrying the trap, assembled at run time so no source file holds a live instance."""
    subst = "$(" + "cat out.pid 2>/dev/null || echo " + fallback + ")"
    return (
        "#!/bin/sh\nuntil grep -q done out.log || ! [ -e /proc/"
        + subst
        + " ]; do\n  sleep 5\ndone\n"
    )


def selftest():
    """Both directions for every rule: what must fire, and the near miss that must not."""
    ok = controls.Controls("unsatisfiable_pid_wait", 27)

    def n(text):
        return len(offences_in(text))

    ok.check("FIRE: the incident's own loop", n(planted_script("1")), 1)
    ok.check("FIRE: a `$$` fallback", n(planted_script("$$")), 1)
    ok.check("CONTROL: a `0` fallback is an honest not-started default", n(planted_script("0")), 0)
    ok.check("CONTROL: another literal is not provably alive", n(planted_script("4242")), 0)
    ok.check("CONTROL: a variable fallback cannot be judged", n(planted_script('"$FALLBACK"')), 0)
    ok.check("FIRE: a quoted fallback", n(planted_script("'1'")), 1)
    ok.check(
        "FIRE: `while` on an alive test, with `-d`",
        n("while [ -d /proc/$(cat x.pid || echo 1) ]; do sleep 1; done\n"),
        1,
    )
    ok.check(
        "FIRE: `until` on a negated `-d` test",
        n("until ! [ -d /proc/$(cat x.pid || echo 1) ]; do sleep 1; done\n"),
        1,
    )
    ok.check(
        "CONTROL: `while ! alive` exits at once on the always-alive fallback",
        n("while ! [ -d /proc/$(cat x.pid || echo 1) ]; do sleep 1; done\n"),
        0,
    )
    ok.check(
        "CONTROL: `until alive` exits at once on the always-alive fallback",
        n("until kill -0 $(cat x.pid 2>/dev/null || echo 1); do sleep 1; done\n"),
        0,
    )
    ok.check(
        "CONTROL: `while ! kill -0` exits at once",
        n("while ! kill -0 $(cat x.pid || echo $$); do sleep 1; done\n"),
        0,
    )
    ok.check(
        "FIRE: `until [ ! -e ... ]`, the negation inside the brackets",
        n("until [ ! -e /proc/$(cat x.pid || echo 1) ]; do sleep 1; done\n"),
        1,
    )
    ok.check(
        "FIRE: a quoted /proc path",
        n('until ! [ -e "/proc/$(cat x.pid 2>/dev/null || echo 1)" ]; do sleep 1; done\n'),
        1,
    )
    ok.check(
        "FIRE: kill -0, the guard's named gap",
        n("while kill -0 $(cat x.pid 2>/dev/null || echo $$) 2>/dev/null; do sleep 1; done\n"),
        1,
    )
    ok.check(
        "FIRE: ps -p",
        n('while ps -p "$(cat x.pid || echo 1)" >/dev/null; do sleep 1; done\n'),
        1,
    )
    ok.check(
        "FIRE: a `do` on the next line",
        n("while kill -0 $(cat x.pid || echo 1)\ndo\n  sleep 1\ndone\n"),
        1,
    )
    ok.check(
        "FIRE: a condition wrapped over a continuation",
        n(
            "until grep -q ok out.log || \\\n  ! [ -e /proc/$(cat x.pid || echo 1) ]; do sleep 1; done\n"
        ),
        1,
    )
    ok.check(
        "FIRE: a loop after another command on the line",
        n("cd /tmp && while kill -0 $(cat x.pid || echo 1); do sleep 1; done\n"),
        1,
    )
    ok.check(
        "FIRE: a loop indented inside a YAML run block",
        n("      run: |\n        until ! kill -0 $(cat x.pid || echo 1); do sleep 2; done\n"),
        1,
    )
    ok.check(
        "CONTROL: a one-shot check is not an unbounded wait",
        n("if [ -e /proc/$(cat x.pid || echo 1) ]; then echo up; fi\n"),
        0,
    )
    ok.check(
        "CONTROL: the read-with-default idiom outside a liveness test",
        n("while [ $(cat count 2>/dev/null || echo 1) -lt 5 ]; do sleep 1; done\n"),
        0,
    )
    ok.check(
        "CONTROL: a liveness test AFTER `; do` is the body, not the condition",
        n("while true; do kill -0 $(cat x.pid || echo 1) || break; done\n"),
        0,
    )
    ok.check(
        "CONTROL: a commented-out loop is documentation",
        n("# until ! [ -e /proc/$(cat x.pid || echo 1) ]; do sleep 5; done\n"),
        0,
    )
    ok.check(
        "CONTROL: a pipeline on the left is not a bare cat",
        n("until ! [ -e /proc/$(cat x.pid | head -1 || echo 1) ]; do sleep 1; done\n"),
        0,
    )
    ok.check(
        "CONTROL: a `;` join is not a fallback",
        n("until ! [ -e /proc/$(cat x.pid; echo 1) ]; do sleep 1; done\n"),
        0,
    )
    ok.check(
        "CONTROL: a plain kill -0 on a variable",
        n('while kill -0 "$pid" 2>/dev/null; do sleep 1; done\n'),
        0,
    )
    ok.check(
        "SANITY: the line number is the loop's first line",
        offences_in("set -e\n# note\nuntil \\\n ! kill -0 $(cat p || echo 1); do :; done\n")[0][0],
        3,
    )
    return ok.report()


def control_fired():
    """The planted trap read from a real file through `scan_file`, in both directions."""
    with tempfile.TemporaryDirectory() as d:
        fire = os.path.join(d, "planted.sh")
        quiet = os.path.join(d, "honest.sh")
        with open(fire, "w", encoding="utf-8") as fh:
            fh.write(planted_script("1"))
        with open(quiet, "w", encoding="utf-8") as fh:
            fh.write(planted_script("0"))
        return len(scan_file(fire)) == 1 and not scan_file(quiet)


def main(args):
    """`args` is the shared parse of the command line (`--selftest`, `--root <dir>`)."""
    root = os.path.abspath(args.values.get("--root", ROOT))
    if "--selftest" in args.switches:
        return 0 if selftest() else 1
    if not selftest():
        print("REFUSING to report on the tree: this gate's own controls failed.", file=sys.stderr)
        return 1
    if not control_fired():
        print(
            "CONTROL FAILED: the planted wait loop read from a file was not caught, or its honest twin was. "
            "The file reader is broken, so a clean tree would mean nothing.",
            file=sys.stderr,
        )
        return 1

    files = tracked_files(root)
    if files is None:
        print(
            "git ls-files failed; the corpus is unknown, so nothing was checked.", file=sys.stderr
        )
        return 1
    if len(files) < MIN_FILES:
        print(
            "listed %d file(s), floor %d. The listing is broken, not the tree."
            % (len(files), MIN_FILES),
            file=sys.stderr,
        )
        return 1

    findings = []
    unread = []
    per_repo: dict[str, int] = {}
    for rel in files:
        repo = rel.split("/", 2)[1] if rel.startswith("private/") else "console"
        try:
            hits = scan_file(os.path.join(root, rel))
        except OSError:
            unread.append(rel)
            continue
        per_repo[repo] = per_repo.get(repo, 0) + 1
        findings += [(rel, *hit) for hit in hits]

    if unread:
        print(
            "%d listed file(s) could not be read, so they were not checked:" % len(unread),
            file=sys.stderr,
        )
        for rel in unread:
            print("  " + rel, file=sys.stderr)
        return 1

    if findings:
        print("\n%d wait loop(s) that can never exit:\n" % len(findings), file=sys.stderr)
        for rel, lineno, fallback, line in findings:
            print("  %s:%d  fallback PID %s" % (rel, lineno, fallback), file=sys.stderr)
            print("    %s" % line, file=sys.stderr)
        print(
            "\n  `$(cat <pidfile> || echo N)` with N = 1 (init) or $$ (this shell) names a process\n"
            "  that is alive for as long as the loop runs, so a missing pidfile makes the exit\n"
            "  condition a constant. Write the pidfile before the loop and drop the fallback, or\n"
            "  treat a missing pidfile as its own case:\n"
            "    until [ -s out.pid ] && ! [ -e /proc/$(cat out.pid) ]; do sleep 5; done\n"
            "  A `0` fallback (never alive) is an honest not-started default and passes.",
            file=sys.stderr,
        )
        return 1

    shape = ", ".join("%s %d" % kv for kv in sorted(per_repo.items()))
    print(
        "wait loops can exit: control fired; %d file(s) scanned (%s); no liveness wait falls back to PID 1 or $$"
        % (len(files), shape)
    )
    return 0


if __name__ == "__main__":
    ARGS = gate_args.parse(
        "unsatisfiable_pid_wait.py", sys.argv[1:], switches=("--selftest",), valued=("--root",)
    )
    sys.exit(main(ARGS))
