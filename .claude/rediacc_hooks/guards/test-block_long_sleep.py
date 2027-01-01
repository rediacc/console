#!/usr/bin/env python3
"""Control harness for block_long_sleep.

Both directions, because a one-sided control is satisfiable by a broken hook: one that always blocks passes the positive cases, one that never blocks passes the negative ones. The prose cases are the 2026-10-01 defect (#8e5a6452): the word for a pause inside a QUOTED argument was read as a command.
"""

import atexit
import json
import pathlib
import shutil
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _harness

# Derived from THIS file, never hard-coded: the guard lives beside the harness, and the dispatcher is what actually runs it.
DISPATCH = str(pathlib.Path(__file__).resolve().parents[1] / "dispatch.py")
GUARD_ARGV = [sys.executable, DISPATCH, "block_long_sleep"]
S = "sle" + "ep"  # assembled so this file is not itself a tripwire for a text scan
# Scripts run BY PATH (#78afdc0b), untracked in the system temp directory: one runs a long pause, one a short one. Written before any case runs and removed at exit.
_SCRIPTS = pathlib.Path(tempfile.mkdtemp(prefix="test-long-sleep-scripts-"))
atexit.register(shutil.rmtree, str(_SCRIPTS), True)
LONG = _SCRIPTS / "long.py"
LONG.write_text("import os\nos.system(%r)\n" % (S + " 900"), encoding="utf-8")
# A script run DIRECTLY, by its shebang, with no interpreter word in the command (review 6623b83f.1).
DIRECT = _SCRIPTS / "direct.py"
DIRECT.write_text(
    "#!/usr/bin/env python3\nimport os\nos.system(%r)\n" % (S + " 900"), encoding="utf-8"
)
DIRECT.chmod(0o755)
# 2026-12-07: a fix script run by path that only BUILDS the words (and edits a file with them), and one that also starts a process.
BUILDS = _SCRIPTS / "builds.py"
BUILDS.write_text(
    "import sys\ntext = 'do %s 60; done'\nopen(sys.argv[1] + '/note.txt', 'w').write(text)\n" % S,
    encoding="utf-8",
)
SHORT = _SCRIPTS / "short.py"
SHORT.write_text("import os\nos.system(%r)\n" % (S + " 5"), encoding="utf-8")


def _script(name, body):
    """A Python script run BY PATH, written untracked beside the others."""
    path = _SCRIPTS / name
    path.write_text(body, encoding="utf-8")
    return path


# 2026-12-08 misfire: a script that WRITES a TypeScript file whose string holds a pause ran nothing long, yet the whole program text was read as a heredoc body.
# Review 7452d393.1: a script run by path that only prints a pause, beside a run of text the command wrote, is read whole.
PRINTS = _script("prints.py", "print(%r)\n" % (S + " 900"))
WRITES = _script(
    "writes.py",
    "import pathlib\npathlib.Path('t.ts').write_text(%r)\nopen('u.sh','w').write(%r)\n"
    % ("await exec('" + S + " 30')", S + " 30"),
)
TIME_SLEEP = _script("time_sleep.py", "import time\ntime." + S + "(30)\n")
FROM_TIME = _script("from_time.py", "from time import " + S + "\n" + S + "(30)\n")
ARGV_RUN = _script("argv_run.py", "import subprocess\nsubprocess.run(['" + S + "', '30'])\n")
VAR_RUN = _script("var_run.py", "import os\nc = '" + S + " 30'\nos.system(c)\n")
STDIN_RUN = _script(
    "stdin_run.py",
    "import subprocess\np = subprocess.Popen(['bash'], stdin=subprocess.PIPE)\n"
    "p.stdin.write(b'" + S + " 30\\n')\n",
)
WRITES_THEN_RUNS = _script(
    "writes_then_runs.py",
    "import subprocess\nopen('t.ts','w').write('"
    + S
    + " 30')\nsubprocess.run(['npx', 'tsx', 't.ts'])\n",
)
STDIN_EXEC = _script("stdin_exec.py", "import os, sys\nos.system(sys.stdin.read())\n")
# A tracked, unchanged script of the checkout, read as the repo's own code: what it does with its stdin is not modelled.
WORKLIST = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "stop" / "worklist.py"
DATA = "services:\n  db:\n    command: sh -c '" + S + " 600; exec db'\n"

CASES = [
    # --- a script run by path: only a pause the program itself executes counts (2026-12-08) ---
    ("script writing a pause into a file is admitted", "python3 %s" % WRITES, False, False),
    (
        "script writing a pause into a file, then npx tsx, is admitted",
        "python3 %s && npx tsx t.ts" % WRITES_THEN_RUNS,
        False,
        False,
    ),
    ("script calling the time pause is refused", "python3 %s" % TIME_SLEEP, False, True),
    (
        "script calling the pause imported from time is refused",
        "python3 %s" % FROM_TIME,
        False,
        True,
    ),
    ("script running a subprocess argv pause is refused", "python3 %s" % ARGV_RUN, False, True),
    ("script running a pause held in a variable is refused", "python3 %s" % VAR_RUN, False, True),
    ("script writing a pause to a shell's stdin is refused", "python3 %s" % STDIN_RUN, False, True),
    # --- #02299eba: a heredoc that is DATA (written to a file, or read by a script run by path) runs no pause ---
    (
        "heredoc written to a compose file by cat",
        "cat > c.yml <<'EOF'\n" + DATA + "EOF",
        False,
        False,
    ),
    ("heredoc written by tee", "tee -a c.yml >/dev/null <<'EOF'\n" + DATA + "EOF", False, False),
    ("printf into a compose file", "printf 'command: " + S + " 600\\n' > c.yml", False, False),
    (
        "worklist --add-many heredoc",
        "python3 %s --add-many me <<'EOF'\n- [ ] drop the %s 600 arm\nEOF" % (WORKLIST, S),
        False,
        False,
    ),
    (
        "tracked script heredoc piped to bash",
        "python3 %s x <<'EOF' | bash\n%s 600\nEOF" % (WORKLIST, S),
        False,
        True,
    ),
    (
        "tracked script heredoc piped to python's stdin program",
        "python3 %s x <<'EOF' | python3 -\nimport os; os.system('%s 600')\nEOF" % (WORKLIST, S),
        False,
        True,
    ),
    (
        "compose heredoc, then bash runs the file",
        "cat > x.sh <<'EOF'\n" + S + " 600\nEOF\nbash x.sh",
        False,
        True,
    ),
    (
        "compose heredoc, then ./ runs the file",
        "cat > x.sh <<'EOF'\n" + S + " 600\nEOF\nchmod +x x.sh; ./x.sh",
        False,
        True,
    ),
    (
        "compose heredoc, then source",
        "cat > x.sh <<'EOF'\n" + S + " 600\nEOF\n. ./x.sh",
        False,
        True,
    ),
    ("tee heredoc piped to sh", "tee c.yml <<'EOF' | sh\n" + S + " 600\nEOF", False, True),
    ("cat heredoc to stdout device", "cat > /dev/stdout <<'EOF'\n" + S + " 600\nEOF", False, True),
    (
        "python -c running its stdin",
        "python3 -c 'import os,sys; os.system(sys.stdin.read())' <<'EOF'\n" + S + " 600\nEOF",
        False,
        True,
    ),
    (
        "untracked script running its stdin",
        "python3 %s <<'EOF'\n%s 600\nEOF" % (STDIN_EXEC, S),
        False,
        True,
    ),
    (
        "written script running its stdin",
        "cat > r.py <<'A'\nimport os,sys; os.system(sys.stdin.read())\nA\npython3 r.py <<'B'\n"
        + S
        + " 600\nB",
        False,
        True,
    ),
    ("heredoc fed to xargs pause", "xargs " + S + " <<'EOF'\n600\nEOF", False, True),
    ("echo piped to xargs pause", "echo 600 | xargs " + S, False, True),
    ("unknown producer into xargs pause", "seq 600 600 | xargs -n1 " + S, False, True),
    ("short xargs pause", "echo 5 | xargs " + S, False, False),
    ("watch running a pause", "watch '" + S + " 600'", False, True),
    ("function body pause", "f() { " + S + " 600; }; f", False, True),
    (
        "commit message heredoc (2026-08-25 ruling)",
        "git commit -F - <<'M'\nquote " + S + " 600\nM",
        False,
        True,
    ),
    # (name, command, background, expect_blocked)
    # --- prose: the word sits inside a quoted argument, or in data, and runs nothing ---
    (
        "quoted commit prose written by printf",
        "printf '%s\\n' 'fix: the gate, which " + S + " 600 s (a full run) hid' > msg.txt",
        False,
        False,
    ),
    (
        "worklist --add text",
        '.claude/hooks/stop/worklist.py --add abc "drop the ' + S + ' 600 in the watch"',
        False,
        False,
    ),
    ("echo of a quoted sleep", 'echo "' + S + ' 600"', False, False),
    ("grep for the pattern", "grep -rn '" + S + " 300' docs/", False, False),
    ("commit -m prose", 'git commit -m "note: ' + S + ' 90 was the old cap"', False, False),
    # --- the commands that really run a long sleep ---
    ("bare", S + " 60", False, True),
    ("minute suffix", S + " 1m", False, True),
    ("summed operands", S + " 15 10", False, True),
    ("infinity", S + " infinity", False, True),
    ("after ; and before &&", "cmd; " + S + " 30 && x", False, True),
    ("in a subshell", "(" + S + " 45)", False, True),
    ("bash -c payload", "bash -c '" + S + " 90'", False, True),
    ("sh -c payload, double quotes", 'sh -c "' + S + ' 300"', False, True),
    ("eval", "eval '" + S + " 300'", False, True),
    ("in a while body", "while true; do " + S + " 25; done", False, True),
    ("after then", "if x; then " + S + " 30; fi", False, True),
    ("timeout prefix", "timeout 600 " + S + " 300", False, True),
    ("nohup prefix", "nohup " + S + " 300", False, True),
    ("command substitution", "x=$(" + S + " 30)", False, True),
    ("echo piped to bash runs it", 'echo "' + S + ' 600" | bash', False, True),
    ("heredoc fed to bash", "bash <<EOF\n" + S + " 300\nEOF", False, True),
    ("ssh remote operand", "ssh host '" + S + " 300'", False, True),
    ("docker exec operand", "docker exec c " + S + " 300", False, True),
    # --- the 2026-08-25 ruling: a heredoc body is scanned whatever reads it ---
    (
        "heredoc commit message (ruling kept)",
        "git commit -F - <<'MSG'\nits " + S + " 20 arm precedes its " + S + " 90 arm\nMSG",
        False,
        True,
    ),
    (
        "heredoc written to a doc is data (#02299eba)",
        "cat > d.md <<'EOF'\n" + S + " 600\nEOF",
        False,
        False,
    ),
    # --- a program's text is read like a heredoc body (#78afdc0b): each BLOCKED row was allowed at c72518af1 ---
    (
        "python -c running a long pause",
        "python3 -c 'import os; os.system(\"" + S + " 900\")'",
        False,
        True,
    ),
    ("a script by path running a long pause", "python3 %s" % LONG, False, True),
    ("the same script from a cd", "cd %s && python3 long.py" % _SCRIPTS, False, True),
    ("a script by path running a short pause", "python3 %s" % SHORT, False, False),
    ("a script run directly by its shebang", str(DIRECT), False, True),
    ("the same script directly from a cd", "cd %s && ./direct.py" % _SCRIPTS, False, True),
    # #7ab88f34: a script an earlier run of the same command WRITES, then runs directly by its shebang. The file does not exist when the hook runs, so its first line was read from the disk, named nothing, and the pause ran unread (rc 0, against rc 2 with `python3` in front).
    (
        "a script printed and run directly in one command",
        "printf '#!/usr/bin/env python3\\nimport os\\nos.system(\"%s 900\")\\n' > %s/later.py; chmod +x %s/later.py; %s/later.py"
        % (S, _SCRIPTS, _SCRIPTS, _SCRIPTS),
        False,
        True,
    ),
    (
        "a script printed and run directly with a short pause",
        "printf '#!/usr/bin/env python3\\nimport os\\nos.system(\"%s 5\")\\n' > %s/later_short.py; chmod +x %s/later_short.py; %s/later_short.py"
        % (S, _SCRIPTS, _SCRIPTS, _SCRIPTS),
        False,
        False,
    ),
    ("a direct script behind timeout (review 05c4df4d.3)", "timeout 5 %s" % DIRECT, False, True),
    ("a direct script behind nohup (review 05c4df4d.3)", "nohup %s" % DIRECT, False, True),
    # Review f445b5e0.1 / d2dfa9ec.1: an inert Python heredoc never drops a second heredoc from the scan; each body is judged on its own. The first body opens a triple-quoted string the second closes, so the joined stdin text parses as inert Python while the second heredoc runs the pause remotely.
    (
        "inert python heredoc beside an ssh heredoc pause",
        "python3 - <<'A'\nx = \"\"\"\nA\nssh host <<'B'\n" + S + ' 900\n"""\nB',
        False,
        True,
    ),
    (
        "inert python heredoc beside a docker exec heredoc pause",
        "python3 - <<'A'\nx = \"\"\"\nA\ndocker exec -i c sh <<'B'\n" + S + ' 900\n"""\nB',
        False,
        True,
    ),
    (
        "inert python heredoc beside a commit-message pause",
        "python3 - <<'A'\nx = \"\"\"\nA\ngit commit -F - <<'B'\n" + S + ' 900\n"""\nB',
        False,
        True,
    ),
    # 2026-11-29: a Python program that only PRINTS the words runs no pause, so it is admitted; a literal handed to anything that executes it (os.system, subprocess) is still read. A heredoc body stays scanned (operator ruling 2026-08-25).
    (
        "python -c only printing a long pause is admitted",
        "python3 -c 'print(\"" + S + " 900\")'",
        False,
        False,
    ),
    (
        "python -c printing a long pause with single quotes in double quotes",
        "python3 -c \"print('" + S + " 30')\"",
        False,
        False,
    ),
    (
        "python -c printing one pause and running another",
        "python3 -c 'import os; print(\"" + S + ' 5"); os.system("' + S + " 900\")'",
        False,
        True,
    ),
    (
        "python -c subprocess running a long pause",
        "python3 -c 'import subprocess; subprocess.run([\""
        + S
        + '", "900"]); subprocess.run("'
        + S
        + " 900\", shell=True)'",
        False,
        True,
    ),
    # Review c90f8612: a pause that runs inside a print argument, or written to a shell's stdin, must still refuse (.1, .2); the rows below are those bypasses and their siblings (.4).
    (
        "python -c pause run inside a print argument",
        "python3 -c \"import os; print(os.system('" + S + " 900'))\"",
        False,
        True,
    ),
    (
        "python -c pause written to a shell's stdin",
        "python3 -c \"import subprocess as s; s.Popen(['bash'], stdin=s.PIPE).stdin.write(b'"
        + S
        + " 900\\n')\"",
        False,
        True,
    ),
    (
        "python -c pause via from-import run in a print",
        "python3 -c \"from subprocess import run; print(run('" + S + " 900', shell=True))\"",
        False,
        True,
    ),
    (
        "python -c pause held in a variable then run",
        "python3 -c \"import os; c='" + S + " 900'; print('x'); os.system(c)\"",
        False,
        True,
    ),
    (
        "python -c pause nested in a print expression",
        "python3 -c \"print('a' + '" + S + " 900')\"",
        False,
        True,
    ),
    (
        "python -c sys.stderr.write of a pause literal is admitted",
        "python3 -c \"import sys; sys.stderr.write('" + S + " 900')\"",
        False,
        False,
    ),
    (
        "python -c logger call of a pause literal is admitted",
        "python3 -c \"import logging; logging.info('" + S + " 900')\"",
        False,
        False,
    ),
    (
        "python -c file write of a pause literal is refused",
        "python3 -c \"open('f','w').write('" + S + " 900')\"",
        False,
        True,
    ),
    # Review 1509f242.1: no pipe or redirect in the command, yet the program rebinds its own stdout to a file a later command runs.
    (
        "python -c printing a pause into a file it rebound stdout to, then run",
        "python3 -c \"import sys; sys.stdout=open('/tmp/x.sh','w'); print('"
        + S
        + " 900')\"; bash /tmp/x.sh",
        False,
        True,
    ),
    (
        "python -c printing a pause under redirect_stdout of a file",
        "python3 -c \"import contextlib; f=open('/tmp/x.sh','w')\nwith contextlib.redirect_stdout(f): print('"
        + S
        + " 900')\"; bash /tmp/x.sh",
        False,
        True,
    ),
    # Review 2b1a29af.1: the stream rule is an allowlist; a file= that is not sys.stdout/sys.stderr keeps the literal, and getattr/__builtins__/_io reach files by no named executor.
    (
        "python -c print into a file opened through getattr of builtins, then run",
        "python3 -c \"print('"
        + S
        + " 900', file=getattr(__builtins__,'open')('/tmp/x.sh','w'))\"; bash /tmp/x.sh",
        False,
        True,
    ),
    (
        "python -c print into a file opened through _io, then run",
        "python3 -c \"import _io; print('"
        + S
        + " 900', file=_io.open('/tmp/x.sh','w'))\"; bash /tmp/x.sh",
        False,
        True,
    ),
    (
        "python -c print to an unknown file object keeps the literal",
        "python3 -c \"print('" + S + " 900', file=f)\"",
        False,
        True,
    ),
    (
        "python -c print to sys.stderr by file= is admitted",
        "python3 -c \"import sys; print('" + S + " 900', file=sys.stderr)\"",
        False,
        False,
    ),
    (
        "python -c printing a pause piped into bash",
        "python3 -c \"print('" + S + " 900')\" | bash",
        False,
        True,
    ),
    (
        "python -c printing a pause piped into xargs",
        "python3 -c \"print('" + S + " 900')\" | xargs -I{} sh -c {}",
        False,
        True,
    ),
    (
        "python -c printing a pause into a command substitution",
        'bash -c "$(python3 -c "print(\'' + S + ' 900\')")"',
        False,
        True,
    ),
    (
        "python -c printing a pause into a process substitution",
        "bash <(python3 -c \"print('" + S + " 900')\")",
        False,
        True,
    ),
    (
        "python -c printing a pause into a file that is run",
        "python3 -c \"print('" + S + " 900')\" > /tmp/x.sh; bash /tmp/x.sh",
        False,
        True,
    ),
    (
        "python -c printing a pause as the last stage after a pipe",
        "echo a | python3 -c \"print('" + S + " 900')\"",
        False,
        True,
    ),
    (
        "python -c printing a pause, then an unrelated || fallback",
        "python3 -c \"print('" + S + " 900')\" || true",
        False,
        False,
    ),
    (
        "python -c sys.stdout.write of a pause literal is admitted",
        "python3 -c \"import sys; sys.stdout.write('" + S + " 900')\"",
        False,
        False,
    ),
    (
        "python -c self.logger call of a pause literal is admitted",
        "python3 -c \"import logging\nclass A:\n  logger = logging.getLogger()\n  def f(self): self.logger.info('"
        + S
        + " 900')\"",
        False,
        False,
    ),
    (
        "python -c running a short pause",
        "python3 -c 'import os; os.system(\"" + S + " 5\")'",
        False,
        False,
    ),
    ("a heredoc inside a sh -c payload", "sh -c 'cat <<E\n" + S + " 99\nE'", False, True),
    # --- the Monitor tool (#294a24a0): the harness runs the pre-bash chain for it with tool_name Monitor, and its command always runs in the background ---
    (
        "Monitor until-loop pausing 30s is admitted",
        "until [ -f /tmp/done ]; do " + S + " 30; done",
        "Monitor",
        False,
    ),
    (
        "Monitor over the background cap is refused",
        "while true; do " + S + " 300; done",
        "Monitor",
        True,
    ),
    ("foreground Bash pause of 30s is refused", S + " 30", False, True),
    (
        "bash reading a heredoc pause of 30s is refused",
        "bash <<'EOF'\n" + S + " 30\nEOF",
        False,
        True,
    ),
    # --- 2026-12-07: a program read from a heredoc or a file that only builds the words runs no pause ---
    (
        "python heredoc only building a string is admitted",
        "python3 - <<'EOF'\ns = 'do " + S + " 60; done'\nprint(len(s))\nEOF",
        False,
        False,
    ),
    (
        "a script by path only building a string is admitted",
        "python3 %s /tmp" % BUILDS,
        False,
        False,
    ),
    (
        "python heredoc running a long pause is refused",
        "python3 - <<'EOF'\nimport os\nos.system('" + S + " 60')\nEOF",
        False,
        True,
    ),
    (
        "python heredoc building a string and piped to bash is refused",
        "python3 - <<'EOF' | bash\nprint('" + S + " 60')\nEOF",
        False,
        True,
    ),
    (
        "python heredoc beside a prose heredoc keeps the ruling",
        "python3 - <<'A'\nx = 1\nA\ngit commit -F - <<'B'\nits " + S + " 60 arm\nB",
        False,
        True,
    ),
    (
        "inert python heredoc beside a heredoc that parses as Python keeps the ruling",
        "python3 - <<'A'\nx = 1\nA\ntee <<'B'\nx = \"" + S + ' 60"\nB',
        False,
        True,
    ),
    (
        "inert python heredoc alone is admitted",
        "python3 - <<'A'\nx = \"" + S + ' 60"\nA',
        False,
        False,
    ),
    ("a real long pause beside an inert script", S + " 60; python3 %s /tmp" % BUILDS, False, True),
    # --- 2026-12-09 misfire: an identifier ending in the word is not a pause ---
    (
        "a commit message naming block_long_" + S + " and a number is admitted",
        "git commit -F - <<'EOF'\nraise block_long_" + S + " 413 -> 421\nEOF",
        False,
        False,
    ),
    (
        "a heredoc running /bin/" + S + " 900 is refused",
        "bash <<'EOF'\n/bin/" + S + " 900\nEOF",
        False,
        True,
    ),
    (
        "a heredoc running a pause after ; is refused",
        "bash <<'EOF'\ntrue;" + S + " 900\nEOF",
        False,
        True,
    ),
    (
        "a heredoc running the Homebrew coreutils name g" + S + " 900 is refused",
        "bash <<'EOF'\ng" + S + " 900\nEOF",
        False,
        True,
    ),
    (
        "a commit message naming my_" + S + "_helper and a number is admitted",
        "git commit -F - <<'EOF'\nraise my_" + S + "_helper 413\nEOF",
        False,
        False,
    ),
    # --- review f445b5e0.3: an inert program that writes a pause, beside a run of what it wrote ---
    (
        "python heredoc writing a pause, then bash of the file, is refused",
        "python3 - <<'EOF'\nopen('/tmp/w.sh','w').write('" + S + " 900')\nEOF\nbash /tmp/w.sh",
        False,
        True,
    ),
    (
        "python heredoc writing a pause, then the file by path, is refused",
        "python3 - <<'EOF'\nopen('w.sh','w').write('" + S + " 900')\nEOF\n./w.sh",
        False,
        True,
    ),
    (
        "script writing a pause, then bash of the file, is refused",
        "python3 %s && bash u.sh" % WRITES,
        False,
        True,
    ),
    (
        "script printing a pause, then bash of a file, is read whole and refused",
        "python3 %s && bash u.sh" % PRINTS,
        False,
        True,
    ),
    (
        "script printing a pause and nothing run after is admitted",
        "python3 %s" % PRINTS,
        False,
        False,
    ),
    (
        "python heredoc writing a pause and nothing run after is admitted",
        "python3 - <<'EOF'\nopen('/tmp/w.sh','w').write('" + S + " 900')\nEOF",
        False,
        False,
    ),
    # --- caps ---
    ("at the cap", S + " 20", False, False),
    ("short", S + " 10", False, False),
    ("fractional over the cap", S + " 20.5", False, True),
    ("background under its cap", S + " 90", True, False),
    ("background over its cap", S + " 300", True, True),
    ("unexpanded operand is not judged", S + ' "$N"', False, False),
    ("no sleep at all", "gh run view 123", False, False),
]


def blocked(cmd, background):
    """`background` is True for a Bash run_in_background call, "Monitor" for a Monitor tool call, False for a foreground Bash call."""
    tool_input = {"command": cmd}
    event = {"tool_name": "Bash", "tool_input": tool_input}
    if background == "Monitor":
        event["tool_name"] = "Monitor"
    elif background:
        tool_input["run_in_background"] = True
    p = _harness.run(
        GUARD_ARGV,
        input=json.dumps(event),
        capture_output=True,
        text=True,
        check=False,
    )
    return p.returncode != 0


fails = 0
for name, cmd, background, want in CASES:
    got = blocked(cmd, background)
    ok = got == want
    fails += not ok
    print(
        "%-42s want=%-9s got=%-9s %s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )

print()
print("FAILURES: %d" % fails)
sys.exit(1 if fails else 0)
