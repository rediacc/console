"""Refuse a kill that can end the whole desktop session: a parent looked up in the same command, every process of the user, or a name that every session shares.

WHY (2026-12-26, docs/workstation-resources.md, the sixth incident). An agent stopped its own queued runs with `kill <parent>; L=$(ps -o ppid= -p <child>); kill $L`. A process whose parent has ended is adopted by the user's `systemd --user`, so the second kill most likely went there, and the desktop ended with every tmux window and every Claude session in it. The `kill` function in `~/.bashrc` refuses such a target at run time, but only for bash's own `kill` and only on a host that has it.

WHAT IS REFUSED, in every command bash would run (`shellscan.every_run`):
  - `kill` of 1, of -1 or of `$PPID`; `kill` (or `xargs kill`) of a substitution or a variable in a command that also asks `ps` for a parent and nothing else (`-o ppid=`). Whether that parent is still the expected one is seen only by looking at it, so the look and the kill are two calls;
  - `pkill` and `killall` of a name that other sessions run too (SHARED), or of a user with no name at all;
  - `loginctl` ending a user or a session, `systemctl --user` ending the manager, the desktop or tmux, `systemctl` stopping `user@<uid>`, and `tmux kill-server` on the default socket.

WHAT PASSES. A kill of numbers, of jobs, of `$!` and of a variable with no parent lookup beside it, signal 0, a `pkill -f` of an own path, a tmux server on its own socket (`-L`, `-S`), and a command for another host inside `ssh`.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`); `test-block_session_kill.py` beside it is its suite.
"""

import re
import signal
import subprocess
from fnmatch import fnmatchcase

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import tables

__getattr__ = tables("block_session_kill", "EDGE_CASES")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 80

# With the reason gone no kill is refused.
DEFECT = ("        reason = _reason(one, parent_asked)", '        reason = ""')

# Names that the desktop or other sessions run as well. A pattern that is only such a name matches theirs too.
SHARED = re.compile(
    r"^\^?(systemd|tmux(: server)?|gnome-(shell|session.*)|dbus(-daemon|-broker)?|claude|node|npm|npx|bash|sh|python3?|go|ssh|qemu.*|dockerd|containerd)\$?$"
)
# The options of pkill and killall that take a value in the next word.
VALUED = {
    "pkill": set("uUGgPstFO") | {"signal", "euid", "uid", "group", "pgroup", "parent", "session"},
    "killall": set("usnoyZ") | {"user", "signal", "ns", "older-than", "younger-than", "context"},
}
# What the processes of the session are called, and how their command lines read: pkill searches a pattern in them.
SESSION_NAMES = (
    "systemd",
    "tmux: server",
    "gnome-shell",
    "gnome-session-b",
    "dbus-daemon",
    "claude",
)
SESSION_LINES = (
    "/usr/lib/systemd/systemd --user",
    "tmux: server",
    "tmux new-session -A -s main",
    "/usr/bin/gnome-shell",
    "/usr/libexec/gnome-session-binary --session=ubuntu",
    "/usr/bin/dbus-daemon --session --address=systemd: --nofork --nopidfile",
    "claude --resume",
)
SESSION_UNIT = re.compile(
    r"^(tmux(\.service|-spawn-.*)|(default|exit|graphical-session.*|gnome-session.*)\.target|org\.gnome\.Shell.*)$"
)
# The same units as names, for a pattern that systemctl expands itself.
SESSION_UNITS = (
    "tmux.service",
    "tmux-spawn-1.scope",
    "default.target",
    "graphical-session.target",
    "gnome-session.target",
    "org.gnome.Shell@wayland.service",
)
USER_UNIT = re.compile(r"^user(@\d+\.service|-\d+\.slice)$")
USER_UNITS = ("user@1000.service", "user-1000.slice")
SIGNALS = {one.name for one in signal.Signals} | {one.name[3:] for one in signal.Signals}

MESSAGE = (
    "BLOCKED: `%s`: %s.\n"
    "\n"
    "On 2026-12-26 a kill of a looked-up parent ended the operator's desktop with every window\n"
    "(docs/workstation-resources.md, sixth incident). A process whose parent has ended belongs to\n"
    "`systemd --user`, so its parent is the whole session. Do it in two calls:\n"
    "\n"
    "  1. list the targets with their names BEFORE the first kill: ps -o pid,ppid,args -p <pid>,...\n"
    "  2. kill the numbers that are your own: kill <pid> <pid>\n"
    "\n"
    "For work that will need stopping, start it in a scope of its own and stop the scope.\n"
)


def _operands(argv, valued):
    """The words that are neither an option nor an option's value, and the options seen."""
    words, options, rest = [], [], list(argv)
    while rest:
        word = rest.pop(0)
        if word == "--":
            words += rest
            break
        if not word.startswith("-") or word == "-":
            words.append(word)
            continue
        name = word.lstrip("-")
        if word.startswith("--") or name in SIGNALS or name.isdigit():
            options.append(name.split("=")[0])
            if name in valued and rest:
                rest.pop(0)
            continue
        # Short options stand together (`-fu name`), and the value may stand in the same word (`-uname`).
        for at, letter in enumerate(name):
            options.append(letter)
            if letter in valued:
                if at == len(name) - 1 and rest:
                    rest.pop(0)
                break
    return words, options


def _kill_targets(argv):
    """What `kill` aims at, or [] for signal 0 and for the listing forms."""
    rest = list(argv)
    signal = ""
    if rest and rest[0] in ("-l", "-L", "--help", "--version"):
        return []
    if rest and rest[0] in ("-s", "-n", "--signal"):
        signal = rest[1] if len(rest) > 1 else ""
        rest = rest[2:]
    elif rest and rest[0] != "--" and rest[0].startswith("-"):
        signal = rest.pop(0)[1:]
    if signal == "0":
        return []
    return [word for word in rest if word != "--"]


def _asks_parent(one):
    """Is this a `ps` that prints a parent alone, ready to be killed?"""
    if one.name.rsplit("/", 1)[-1] != "ps":
        return False
    text = " ".join(one.argv)
    return re.search(r"(^|\s)(-?[A-Za-z]*o\s*|--format[= ])ppid=?(\s|$)", text) is not None


def _kill_reason(one, parent_asked):
    targets = _kill_targets(one.argv)
    if "1" in targets:
        return "process 1 is the system itself"
    if "-1" in targets:
        return "-1 means every process of this user"
    if any("PPID" in word for word in targets):
        return (
            "the parent of this shell is the agent session or, for an orphan, the desktop session"
        )
    if parent_asked and ("xargs" in one.via or any("$" in w or "`" in w for w in targets)):
        return "it can aim at a parent that was looked up in the same command, unseen"
    return ""


def _finds_session(pattern, whole_line):
    """Does a pattern of pkill find a process of the session? grep -E reads it as pkill does; one that it cannot read counts as found."""
    lines = SESSION_LINES if whole_line else SESSION_NAMES
    found = subprocess.run(
        ["grep", "-Eq", "-e", pattern],
        input="\n".join(lines),
        capture_output=True,
        text=True,
        check=False,
    )
    return found.returncode != 1


def _name_reason(one, base):
    words, options = _operands(one.argv, VALUED[base])
    if any(option in ("0", "l", "list", "V", "version", "h", "help") for option in options):
        return ""
    for word in words:
        whole_line = bool({"f", "full"} & set(options))
        if SHARED.match(word) or (base == "pkill" and _finds_session(word, whole_line)):
            return "`%s` is a name that the desktop or other sessions run too" % word
    by_user = {"u", "U", "user", "euid", "uid", "G", "group"} & set(options)
    if by_user and not words and not {"P", "parent", "g", "pgroup", "s", "session"} & set(options):
        return "it aims at every process of a user"
    return ""


def _is_unit(unit, form, names):
    """Is `unit` one that `form` describes? systemctl adds a missing `.service` and expands a pattern itself."""
    spelled = (unit, unit + ".service", unit + ".target")
    return any(form.match(one) for one in spelled) or any(
        fnmatchcase(name, one) for name in names for one in spelled
    )


def _manager_reason(one, base):
    words, options = _operands(one.argv, {"L", "S", "f", "s", "signal", "n", "o", "p", "property"})
    if base == "loginctl":
        ends = (
            "terminate-user",
            "terminate-session",
            "terminate-seat",
            "kill-user",
            "kill-session",
        )
        if words and words[0] in ends:
            return "it ends a login session with everything in it"
        return ""
    if base == "tmux":
        if "kill-server" in words and not {"L", "S"} & {option[:1] for option in options}:
            return "it ends the tmux server that holds every window"
        return ""
    if not words:
        return ""
    if "user" in options and words[0] == "exit":
        return "it ends the user manager and the desktop with it"
    if words[0] in ("stop", "kill", "restart", "isolate", "try-restart"):
        for unit in words[1:]:
            if _is_unit(unit, USER_UNIT, USER_UNITS):
                return "%s holds the whole desktop session" % unit
            if "user" in options and _is_unit(unit, SESSION_UNIT, SESSION_UNITS):
                return "%s holds the desktop or every tmux window" % unit
    return ""


def _reason(one, parent_asked):
    base = one.name.rsplit("/", 1)[-1]
    if base == "kill":
        return _kill_reason(one, parent_asked)
    if base in VALUED:
        return _name_reason(one, base)
    if base in ("loginctl", "systemctl", "tmux"):
        return _manager_reason(one, base)
    return ""


def run(ev):
    cmd = ev.raw("tool_input", "command")
    if not cmd or not re.search(r"kill|loginctl|systemctl", cmd):
        return hookio.ALLOW
    runs = list(shellscan.every_run(cmd))
    parent_asked = any(_asks_parent(one) for one in runs)
    for one in runs:
        reason = _reason(one, parent_asked)
        if reason:
            ev.warn(MESSAGE % (" ".join([one.name, *one.argv])[:160], reason))
            return hookio.DENY
    return hookio.ALLOW
