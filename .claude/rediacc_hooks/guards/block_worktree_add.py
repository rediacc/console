"""Block `git worktree add` from the assistant's own Bash tool, unconditionally.

WHY UNCONDITIONAL. A hook has no reliable, verified way to tell "a live operator just approved this" from "an autonomous/cron-fired continuation
with nobody watching" -- there is no session field this codebase's other
hooks rely on for that distinction, and inventing one on an unverified guess is worse than not trying. So the policy is enforced by WHO can get the command to run at all, not by the hook reading intent:
  - An operator who wants a worktree created can run the command
    themselves via the `!` prefix (CLAUDE.md's documented escape hatch),
    which never reaches this hook -- that IS "asked the operator, they
    said yes", made structural rather than inferred.
  - An autonomous/cron-fired session has no live operator to relay that
    to, so the practical effect is worktree creation never happens there,
    which is exactly the "non-interactive: not allowed" requirement.

THE SCOPE IS THIS REPOSITORY. "Unconditional" is about who asks, not about which repository: a typed `git worktree add` is refused when the repository it acts on has this checkout's git common dir (the main checkout, a lease, any linked tree) or one under it (a submodule's `.git/modules/*` store), and admitted for a scratch repository with a git common dir of its own, such as the `git init` under /tmp that `./run.sh backup-ref restore`'s printed recipe targets (#a8ae93bd, measured 2026-11-11: that recipe was refused in a throwaway repo). Every doubt refuses: no `cwd` on the event, a `-C` or `cd` directory the walk cannot know or that does not exist, any global option but `-C`/`-c`, a `GIT_*` variable on the run or in the hook's environment, an alias, a verb built at run time, git not answering, or a text match the walk did not account for. Only the direct shell form is scoped; a program or script that runs the phrase is refused as before (`_foreign_adds`).

THE TREES AN ASSISTANT MAY GET come from two verbs. `./run.sh worktree lease` makes a detached, locked tree under `.claude/worktrees` for a writer, and only GC removes it (agent/plans/PLAN-worktree-lease.md Design 6, the remove arm below). `./run.sh worktree landing` makes the one landing tree beside the main checkout (`<main>-landing`), which holds the open PR's branch (box LT3 of agent/plans/PLAN-two-track-merge-dev.md, the landing arm below). Neither verb's text holds the phrase, so nothing here matches either; they are admitted by name in this file's cases. A clone of this origin is `block_origin_clone`'s refusal.

Found live 2026-08-01: a session created a throwaway worktree+branch for a small doc edit mid-/pr-merge, then a second one for a NUL-byte gate fix, after the operator had already twice said to keep changes local instead. The operator then found six PRE-EXISTING worktrees holding real, unrelated work from other sessions sitting untouched in the same repo. Worktrees are cheap to
create and easy to forget, and each one is a place uncommitted work can silently strand outside the one tree everyone actually watches.
"""

import ast
import io
import itertools
import os
import re
import shlex
import shutil
import stat
import tempfile
import tokenize
import zipfile
from typing import Any

from rediacc_hooks import commit_policy, hookio, shellscan
from rediacc_hooks.guards import _git_target, _repo_scope, tables
from rediacc_hooks.lib.source_escape import SOURCE_ESCAPE
from rediacc_hooks.lib.source_escape import decode_escape as _decode_escape

__getattr__ = tables("block_worktree_add", "EDGE_CASES")

CHAIN = "pre-bash"
ORDER = 28

# THE WRAPPER SAILED STRAIGHT PAST THE FIRST CHECK, and removing the second one puts it back: `./run.sh worktree create` runs the banned command through a script whose text never contains it.
DEFECT = ("if hookio.grep_q(RUN_SH_CREATE, scan):", "if False:")

# Command position: line start (or wrapper-payload line start), or after ; & | ( $( or a backtick. `git -C <path> worktree add ...` still matches since -C is a flag between `git` and `worktree`, not a new command.
#
# PORT NOTE. The bash writes this pattern inside DOUBLE quotes, so `\\\$\\(` reaches grep as `\$\(` and the backtick is bare. Here the pattern is a raw Python string, so the same ERE is spelled once instead of twice.
GIT_AT_CMD = hookio.rx(
    r"(^|[;&|(]|\$\(|`)[{S}]*git([{S}]+-[A-Za-z-]+(=[^ ;&|]*|[{S}]+[^ ;&|]+)?)*[{S}]+"
)

WORKTREE_ADD = GIT_AT_CMD + hookio.rx(r"worktree[{S}]+add([{S}]|$)")

# THE WRAPPER SAILED STRAIGHT PAST THE CHECK ABOVE. `./run.sh worktree create` reaches `rediacc_ci.dev.worktree.cmd_create`, which runs `git worktree add -b ...` -- the exact command this hook exists to stop -- but the text the hook sees never contains "git worktree add", so it matched nothing. The block was literal, and the wrapper is not literal.
#
# This got more urgent, not less: `worktree create` now also brings a devbox up, so the bypass costs a multi-GB image pull and a held port block on top of the unwanted checkout.
#
# NO "is this an agent?" SNIFF, deliberately. The operator's `!`-prefixed command runs in the SAME session with the SAME environment, so any such test would block the sanctioned path too. The `!` prefix bypasses PreToolUse hooks entirely, which is the whole mechanism -- there is nothing here to detect. The `(bash|sh)[[:space:]]+` prefix is not decoration: `bash run.sh worktree create`
# puts the INTERPRETER in command position, not the script, so a command-position-anchored match misses it entirely. Caught by driving both forms through this hook rather than reading the regex.
#
# ANY PATH TO run.sh, not only `./`. Measured 2026-10-09 before this widening: `/home/developer/console/run.sh worktree create x` was ALLOWED (rc 0) while `./run.sh worktree create x` was refused, because the old pattern accepted `run.sh` only bare or after `./`. The directory part admits `$`, `{`, `}` and `~` so `$ROOT/run.sh` and `~/console/run.sh` are the same decision as `./run.sh`.
RUN_SH_CREATE = hookio.rx(
    r"(^|[;&|(]|\$\(|`)[{S}]*((bash|sh)[{S}]+)?([A-Za-z0-9_.${}~/-]*/)?run\.sh[{S}]+worktree[{S}]+create([{S}]|$)"
)

# THE PORT SAILED PAST THE WRAPPER ARM, the same way the wrapper once sailed past the literal one. scripts/dev/worktree.sh was ported to `.ci/rediacc_ci/dev/worktree.py` and deleted (PLAN-retire-bash-oracles B3), and `run.sh` only ever reached it through `python3 -m rediacc_ci worktree`, so every spelling that calls the Python package directly creates a worktree without naming `run.sh`. Measured 2026-10-09 through chain-head.sh, every one rc 0 before this arm existed:
#
#   PYTHONPATH=.ci python3 -m rediacc_ci worktree create x       the package entry run.sh itself execs
#   PYTHONPATH=.ci python3 -m rediacc_ci.dev.worktree create x   the port's own `__main__`
#   python3 .ci/rediacc_ci/dev/worktree.py create x              the port by path
#
# JUDGED BY RUN, NOT BY TEXT. The first cut of this arm was an unanchored regex over the token pair `<entry> create`, and it refused `echo the docs say never to run rediacc_ci.dev.worktree create`, which is a sentence about the command and exactly the mention-matching class check:ci-guard-mention-anchoring exists for (that gate passed it anyway: a `(^|[^A-Za-z0-9_])` buried in one alternative read to it as a command-position anchor). So the arm walks `shellscan._analyse(cmd).runs`, the commands bash would execute: the walk already unwraps `env`, `timeout`, `nohup`, `exec`, `sudo`, an assignment prefix, a quoted command word, `sh -c` payloads and `$(...)`, which is every interpreter prefix the regex had to tolerate, and leaves an `echo` argument as an argument.
PYTHON = re.compile(r"^python[0-9.]*$")
# Interpreter options that consume the next word as their value (`python3 -X dev -m ...`).
PYTHON_VALUE_OPTIONS = ("-W", "-X", "-Q")
# `-c`/`-m` closing a bundle of argument-less flags, with the value attached or in the next word.
PYTHON_BUNDLE = re.compile(r"^-[bBdEhiIOPqRsSuvx]*([cm])(.*)$")
# The package entry run.sh execs: `-m rediacc_ci`, `-m rediacc_ci.__main__`, or the package directory / its `__main__.py` by path. Its first argument is the verb.
PACKAGE_TARGETS = ("rediacc_ci", "rediacc_ci.__main__")
# The port itself: its first argument is the command.
PORT_TARGETS = ("rediacc_ci.dev.worktree",)


def _python_argv(run_):
    """The interpreter's own argument list when `run_` is a Python interpreter, else None. `uv run [opts] python ...` is the one launcher whose argv carries the interpreter."""
    name = run_.name.rsplit("/", 1)[-1]
    args = list(run_.argv)
    if PYTHON.match(name):
        return args
    if name == "uv" and args[:1] == ["run"]:
        for k, word in enumerate(args[1:], 1):
            if PYTHON.match(word.rsplit("/", 1)[-1]):
                return args[k + 1 :]
    return None


def _python_program(args):
    """What a Python command line names as its entry: `("c", code)`, `("stdin", None)`, or `("target", target, its own arguments)` for `-m <module>` or a script path. Read only by `_target`, which needs the module NAME and the arguments after it; the program TEXT a run executes is `shellscan.interpreter_program`'s reading (#78afdc0b, see `_program_of` and `_script_verdict`).

    `-c` and `-m` may close a bundle of argument-less flags (`-Ic code`, `-Im mod`) and may carry their value attached (`-cCODE`, `-mrediacc_ci`). No target at all, or `-`, is a program read from stdin.
    """
    i = 0
    while i < len(args):
        word = args[i]
        if word == "-":
            return ("stdin", None)
        if word == "--":
            return ("target", args[i + 1], args[i + 2 :]) if i + 1 < len(args) else ("stdin", None)
        m = PYTHON_BUNDLE.match(word)
        if m:
            value = m.group(2) or (args[i + 1] if i + 1 < len(args) else None)
            rest = args[i + 1 :] if m.group(2) else args[i + 2 :]
            if value is None:
                return ("stdin", None)
            return ("c", value) if m.group(1) == "c" else ("target", value, rest)
        if word in PYTHON_VALUE_OPTIONS:
            i += 2
            continue
        if not word.startswith("-"):
            return ("target", word, args[i + 1 :])
        i += 1
    return ("stdin", None)


def _target(args):
    """(target, the target's own arguments) for a python command line, or (None, []) for `-c`, `-` or no target."""
    program = _python_program(args)
    return (program[1], program[2]) if program[0] == "target" else (None, [])


def runs_port_create(cmd):
    """Does `cmd` run the worktree port's `create`, through any Python spelling? A Python that `npx` or `find -exec` starts runs it just the same (#503f0ba8), so the walk is `shellscan.every_run`."""
    for run_ in shellscan.every_run(cmd):
        args = _python_argv(run_)
        if args is None:
            continue
        target, rest = _target(args)
        if not target:
            continue
        path = target.rstrip("/")
        package = target in PACKAGE_TARGETS or path.endswith(
            ("/rediacc_ci", "rediacc_ci/__main__.py")
        )
        port = target in PORT_TARGETS or path.rsplit("/", 1)[-1] == "worktree.py"
        if (package and rest[:2] == ["worktree", "create"]) or (port and rest[:1] == ["create"]):
            return True
    return False


# A LEASE TREE LEAVES ONLY THROUGH GC (agent/plans/PLAN-worktree-lease.md Design 6). `./run.sh worktree lease` makes a locked, detached tree under `.claude/worktrees`, and a hand-typed `git worktree remove` can delete a commit nothing has landed. So `git worktree remove|move|prune|lock|unlock` is refused when it names such a tree; the same verbs on any other path stay allowed, and so does a bare `git worktree prune`, which names no tree and skips a locked one.
#
# THREE WAYS TO NAME ONE. A path holding the two segments, as typed or once joined to the directory the run executes in (`cd .claude/worktrees && git worktree remove x`, `git -C .claude worktree remove worktrees/x`). A directory under the lease root as the run's own directory (`git -C .claude/worktrees/x worktree remove .`). And a bare suffix, because git resolves a unique path suffix to a tree: measured on git 2.53.0 in this checkout, `git worktree lock w2-proof` answered `'w2-proof' is already locked` while `no-such-tree-xyz` answered `is not a working tree`. Text alone cannot see that spelling, so the suffix is compared with the trees on disk, and only a relative word can be one.
#
# OUT OF REACH, stated so a green is not read as more: a path held in a variable (`git worktree remove "$X"`), a glob that hides the segments, a program that joins the segments at run time (`os.path.join('.claude', 'worktrees', 'x')`), a git alias. The lock is the second wall for those, since `remove` refuses a locked tree without `-f -f`. The program-text arm reads no run structure, so it refuses a program holding both the verb's argv and the root anywhere in its text, the same over-refusal every text arm here accepts.
LEASE_DIR = ".claude/worktrees"
LEASE_VERBS = frozenset(("remove", "move", "prune", "lock", "unlock"))
LEASE_PATH = re.compile(r"(?:^|/)\.claude/worktrees(?:/|$)")
ARGV_LEASE_VERB = re.compile(
    r"""['"]worktree['"]\s*,\s*['"](?:remove|move|prune|lock|unlock)['"]"""
)


def _lease_names():
    """The trees on disk under this checkout's lease root; none when the directory is absent."""
    try:
        return sorted(os.listdir(hookio.repo_root() / LEASE_DIR))
    except OSError:
        return []


def names_lease(word, here, names):
    """Does the operand `word`, in a run executing in `here`, name a lease tree? `names` is `_lease_names()`, passed in so the suffix arm can be driven without a tree on disk."""
    if LEASE_PATH.search(os.path.normpath(os.path.join(here, word))):
        return True
    if word.startswith("/"):
        return False
    tail = os.path.normpath(word)
    return any(("/%s/%s" % (LEASE_DIR, name)).endswith("/" + tail) for name in names)


def _in_this_checkout(here):
    """Is the run's directory `here` this checkout? A relative one is, since it joins the directory the hook runs in."""
    if not os.path.isabs(here):
        return True
    root = str(hookio.repo_root())
    return os.path.normpath(here) == root or os.path.normpath(here).startswith(root + os.sep)


# A PROGRAM WHOSE FILE NAME IS LITERAL IS NOT GIT (#e262d96e). Measured 2026-12-09: with run.sh edited, every `./run.sh` call was refused as "git", `./run.sh worktree commit` included. The hook reads an edited run.sh as a shell script, and its `exec "$ROOT_DIR/.ci/media/media-entry.sh" "$@"` was judged as git, since the name holds `$ROOT_DIR`; `"$@"` is a verb the walk cannot know, and the whole file "could spell" the phrase from the `worktree` in one comment and the `move` in another, 50 lines apart. A name whose last `/` part holds no expansion, in front of a directory that stays one word, runs that file whatever the directory expands to, the same file a literal path runs, and a literal `/x/media-entry.sh` was never judged as git. A last part holding `$`, a backquote, a glob or brace mark (`$D/$G`, `$D/gi?`, `$D/{git,x}`) is still unknown, and one that is `git` is git.
NAME_PART_UNKNOWN = ("$", "`", "\0", "*", "?", "[", "{")
# THE DIRECTORY MUST NOT SPLIT EITHER (review 8be36133.1). The literal last part names the file run only when the directory in front of it stays one word: unquoted, `$D/x worktree add y` with D holding `git -C .` runs `git -C ./x worktree add y`, `$(cat d)/x` splits the same way, and a brace or glob can make several words of it (`{,a/}git` is `git a/git`). So the rule holds only when every unquoted piece of the directory, as typed, is plain text; a quoted one (`"$ROOT_DIR/.ci/x.sh"`, `"$D"/x`) cannot split and keeps it. The typed word is found by lexing the command line the run was walked from, a quoted payload (`bash -c '...'`) included; a name typed once with an unquoted expansion is read as splitting, and one typed nowhere (the walk resolved it from a known value) keeps the plain reading.
DIRECTORY_SPLITS = ("$", "`", "*", "?", "[", "{", "}")


def _name_words(src, name, depth=0):
    """Every word of the shell text `src` whose quote-removed text is `name`, inside a substitution or a quoted payload (`bash -c '...'`, 4 levels down) too. The name's own word is not lexed again: `"$D/x"` alone would read as unquoted."""
    found, stack = [], list(shellscan._Lexer(src).tokens())
    while stack:
        item = stack.pop()
        if isinstance(item, shellscan._Word):
            if shellscan._word_value(item) == name:
                found.append(item)
                continue
            stack.extend(item.parts)
        elif isinstance(item, shellscan._Part):
            stack.extend((item.sub if isinstance(item.sub, list) else []) + item.parts)
            if item.kind in ("sq", "dq") and depth < 4 and name in item.value:
                found.extend(_name_words(item.value, name, depth + 1))
    return found


def _directory_may_split(word):
    """Could the typed `word`'s text in front of its last `/` split or glob? Only an unquoted piece can: an expansion, or a mark in plain text."""
    cut, at = shellscan._word_value(word).rfind("/"), 0
    for part in word.parts:
        if at >= cut:
            break
        if part.kind not in ("lit", "sq", "dq", "esc", "ansi") or (
            part.kind == "lit" and any(m in part.raw[: cut - at] for m in DIRECTORY_SPLITS)
        ):
            return True
        at += len(part.value)
    return False


def _binds_dollar_zero(cmd):
    """Does a shell in `cmd` run a `-c` payload, which binds `$0` to the word after it (review f8f468d7.1)?"""

    # The run name resolves through the walk's assigned values as `_may_be_git` does (review 16813b0d.1); a name still holding an expansion (a variable read inside a function body) may be a shell, so it is judged as one.
    def is_shell(r):
        name = _with_assigned_values(r, r.name)
        return shellscan._base(name) in shellscan.SHELL_NAMES or _repo_scope.unknown_word(name)

    return any(
        is_shell(r) and shellscan._shell_payload(list(r.argv))[0] == "c"
        for r in shellscan.every_run(cmd)
    )


def _may_be_git(run_, cmd=None):
    """Is `run_` a git run, or one whose program name the walk cannot know? `W=$(echo git); $W worktree add x` and `"$G" worktree add x` ran with rc 0 while only a literal or resolved `git` was walked (#91fcb384), so a name holding an unresolved expansion is judged as git by every walk that reads git runs, unless its last path part is literal and not `git` and its directory cannot split (#e262d96e, review 8be36133.1). A name typed nowhere on the line (the walk resolved it from a known value) keeps the plain reading."""
    if run_.name.rsplit("/", 1)[-1] == "git":
        return True
    # A script re-running itself through the memory-cap wrapper (`"$0" "$@"`, run.sh) names its own path; only a `-c` payload binds `$0` to a word of its caller's choosing.
    lw = run_.name == "$0" and "lease_weight" in (run_.via or ())
    if lw and cmd is not None and not _binds_dollar_zero(cmd):
        return False
    name = _with_assigned_values(run_, run_.name)
    _head, slash, last = name.rpartition("/")
    if slash and last and not any(mark in last for mark in NAME_PART_UNKNOWN):
        words = _name_words(run_.command, run_.name) if run_.command else []
        if not words:
            return last == "git" or _repo_scope.unknown_word(name)
        if any(_directory_may_split(w) for w in words):
            return True
        return last == "git"
    return _repo_scope.unknown_word(name)


def runs_lease_verb(cmd):
    """Does `cmd` run a `git worktree` verb in LEASE_VERBS that names a lease tree? Judged by run, so an `echo` or a commit message naming the command is an argument and stays allowed."""
    names = None
    for run_ in shellscan.every_run(cmd):
        if not _may_be_git(run_, cmd):
            continue
        # A variable the walk knows a literal for is the word bash runs (#3dc774ff): `w=worktree; git $w remove .claude/worktrees/x` and `v=remove; git worktree $v ...` ran with rc 0 before.
        argv = [_with_assigned_values(run_, w) for w in run_.argv]
        at, _ = shellscan._git_verb_at(argv)
        if at is None or argv[at] != "worktree":
            continue
        args = argv[at + 1 :]
        if not args or args[0] not in LEASE_VERBS:
            continue
        # Each `-C` is a chdir(2), so a `<link>/..` lands where the kernel steps (`_git_target.place`).
        here = _git_target.place(run_.cwd or "", argv[:at])
        if LEASE_PATH.search(os.path.normpath(here or ".")):
            return True
        if names is None:
            names = _lease_names()
        # A run aimed at another checkout resolves a bare suffix against that checkout's trees, so this checkout's names say nothing about it.
        known = names if _in_this_checkout(here) else []
        if any(names_lease(w, here, known) for w in args[1:] if not w.startswith("-")):
            return True
    return False


# THE LANDING TREE LEAVES ONLY BY ITS VERB (box LT3 of agent/plans/PLAN-two-track-merge-dev.md, operator ruling ASKED:2026-11-20T17:47Z). `./run.sh worktree landing` makes it at the fixed sibling of the main checkout, `<main>-landing`, outside `.claude/worktrees`, so the lease arm above never names it, and a typed `git worktree remove|move|prune|lock|unlock` on it would drop the PR branch's tree and whatever it holds uncommitted. So those verbs are refused when an operand names the sibling path or the path the landing record (`commit_policy.landing_record`) binds: a path that resolves into it from the run's directory, or a relative word that any of those paths ends with (`git worktree remove console-landing`), read only for a run aimed at this checkout's own repository, since another repository resolves a bare word against its own trees. Unlike a lease, the landing tree is where a session works, so a run executing INSIDE it is judged by its operands alone: `git worktree prune` or a removal of another path typed there stays allowed, and `git worktree remove .` there names the tree and is refused.
#
# OUT OF REACH, as for the lease arm: a path held in a variable, a glob, a program that builds the path at run time, a git alias.
LANDING_SUFFIX = "-landing"


def landing_paths(project):
    """The landing tree's realpaths for the checkout `project` sits in: the fixed sibling of the main checkout, and the path a valid landing record binds. Empty when git cannot place `project`, and without the sibling when its store is not a `.git` directory beside the tree (a submodule)."""
    common = commit_policy.common_dir(project)
    if not common:
        return ()
    paths = set()
    if os.path.basename(common) == ".git":
        paths.add(os.path.dirname(common) + LANDING_SUFFIX)
    record = commit_policy.landing_record(project)
    if record is not None:
        paths.add(record["path"])
    return tuple(sorted(paths))


def names_landing(word, here, landings, bare=True):
    """Does the operand `word`, in a run executing in the absolute directory `here`, name one of the landing trees `landings`? Passed in, so the arm can be driven without a tree on disk. The bare-suffix reading (a relative word that a landing path ends with) applies only when `bare` is true, that is when the run is aimed at the repository `landings` belongs to."""
    target = os.path.realpath(os.path.join(here, word))
    if any(target == p or target.startswith(p + os.sep) for p in landings):
        return True
    if word.startswith("/") or not bare:
        return False
    tail = os.path.normpath(word)
    return tail not in (".", "..") and any(p.endswith("/" + tail) for p in landings)


_GIT_REPO_REDIRECT = re.compile(r"\bGIT_(?:DIR|COMMON_DIR|WORK_TREE)\b|--git-dir\b|--work-tree\b")


def runs_landing_verb(cmd, base, landings, same_store=None):
    """Does `cmd` run a `git worktree` verb in LEASE_VERBS with an operand naming a landing tree? `base` is the absolute directory the command starts in. `same_store(here)` says whether a run's directory belongs to the repository `landings` was computed for (default: every run does); a run aimed elsewhere is judged by path operands alone. Judged by run, like `runs_lease_verb`."""
    if not landings:
        return False
    for run_ in shellscan.every_run(cmd):
        if not _may_be_git(run_, cmd):
            continue
        argv = [_with_assigned_values(run_, w) for w in run_.argv]
        at, _ = shellscan._git_verb_at(argv)
        if at is None or argv[at] != "worktree":
            continue
        args = argv[at + 1 :]
        if not args or args[0] not in LEASE_VERBS:
            continue
        here = _git_target.place(_git_target.land(base, run_.cwd or ""), argv[:at])
        # git also takes its repository from GIT_DIR / GIT_COMMON_DIR / GIT_WORK_TREE and --git-dir / --work-tree (an assignment, an export earlier in the command, or an option), which `here` cannot see; a command naming any of them is not placed elsewhere, so the bare-name refusal applies (review c6f3f605.1).
        redirected = bool(_GIT_REPO_REDIRECT.search(cmd))
        bare = same_store is None or redirected or same_store(here)
        if any(names_landing(w, here, landings, bare) for w in args[1:] if not w.startswith("-")):
            return True
    return False


# THE REGEX ARM READS TEXT, AND A WORD BASH EXPANDS IS NOT TEXT (#3dc774ff). Measured 2026-11-06 through the dispatcher, each rc 0 before this arm: `w=worktree; git $w add x` (the verb in a variable), `git -c alias.wt=worktree wt add x` and its `GIT_CONFIG_KEY_0=alias.wt` twin (the verb behind an alias), and `f(){ git worktree "$@"; }; f add x` (the sub-verb from a function's arguments). The script arm already refused every one of them inside a file; typed at the prompt they ran.
# So the git runs bash executes are walked: a variable the walk knows a literal for is put back, an alias set on the run (`-c alias.X=V`, the GIT_CONFIG_KEY_n/VALUE_n env pair) is expanded, and `worktree add` is refused. A verb, or a sub-verb after `worktree`, whose value the walk cannot know (a `$(...)`, an unresolved `$x`, `"$@"`) is refused when the command names `worktree` and a judged verb anywhere (`_could_spell`, the broad reading, file names included), so a word built at run time from text the command holds stays refused. `read w; git $w add x` names neither and stays out of reach, as any value only known at run time is.
# The two word readers live in `_repo_scope`, which the scope resolver below shares with two other guards.
_unknown_word = _repo_scope.unknown_word
_git_aliases = _repo_scope.git_aliases


def runs_worktree_add(cmd, depth=0):
    """Does `cmd` run `git worktree add` through a word bash expands: a known variable, an alias the run sets, or a verb whose value the walk cannot know beside text that names the phrase?"""
    for run_ in shellscan.every_run(cmd):
        if not _may_be_git(run_, cmd):
            continue
        argv = [_with_assigned_values(run_, w) for w in run_.argv]
        at, _ = shellscan._git_verb_at(argv)
        if at is None:
            continue
        verb, rest = argv[at], argv[at + 1 :]
        alias = _git_aliases(run_, argv, at).get(verb)
        if alias is not None:
            if alias.startswith("!"):
                if depth < MAX_PROGRAM_DEPTH and shell_verdict(
                    "%s %s" % (alias[1:], shlex.join(rest)), depth + 1
                ):
                    return True
                continue
            words = alias.split()
            if words:
                verb, rest = words[0], words[1:] + rest
        if _unknown_word(verb):
            # The git arm doubts an unknown verb beside `add` or `create` anywhere. A lease verb (`move`, `lock`, ...) anywhere is evidence only for a run that forwards its caller's words (`exec "$TOOL" "$@"`), runs inside a lease, or whose own words name a lease tree the way the lease arm reads them (#5bf7c67f: an edited lease_weight.py was refused for its docstring, `move` in one sentence and `./run.sh worktree proof` in another, around a backtick substitution read as a git run).
            if _could_spell(cmd, lease=False) or (
                _could_spell(cmd) and _lease_evidence(run_, [*argv[:at], verb, *rest], at)
            ):
                return True
            continue
        if verb != "worktree" or not rest:
            continue
        if rest[0] == "add":
            return True
        if _unknown_word(rest[0]) and PHRASE_VERB.search(PHRASE_NOISE.sub("", cmd).lower()):
            return True
    return False


# A SCRATCH REPOSITORY IS NOT A SECOND CHECKOUT OF THIS ONE (#a8ae93bd). Measured 2026-11-11: `git -C /tmp/tmp.X/work worktree add --detach /tmp/tmp.X/restored refs/backup-restored/...`, in a `git init` under /tmp with a local bare remote, was refused, and that is the exact command `./run.sh backup-ref restore` prints. The rule is about the console and its submodules, so the git arm is
# scoped to the repository each `git worktree add` acts on: its git common dir, asked of git in the directory the run's `cd` and `-C` compose (`_repo_scope.git_targets`, which block_git_empty_commit and block_unlinked_commit_author share). That dir being this checkout's common dir, or under it (`modules/<path>` is a submodule's store), keeps the refusal. Everything the resolver cannot know keeps it too.
def _pick_add(operands):
    """`_repo_scope.git_targets`'s pick: judge `worktree add`, doubt a sub-verb the walk cannot know. The words after `add` are appended to `operands`, one list per judged run, in the order `git_targets` returns the targets."""

    def pick(verb, rest):
        if verb != "worktree" or not rest:
            return False
        if _unknown_word(rest[0]):
            return None
        if rest[0] != "add":
            return False
        operands.append(rest[1:])
        return True

    return pick


def _foreign_adds(cmd, scan, base):
    """Is every `git worktree add` the shell command `cmd` runs aimed at a repository that is neither this checkout nor one of its submodules, and creating its tree outside this checkout? `scan` is the text the regex arm read; `base` is the directory the command starts in, from the event. False whenever any part of the answer is unknown."""
    if not base or not os.path.isabs(base) or not os.path.isdir(base):
        return False
    # The regex reads text the walk may not have turned into a run; a match the walk did not account for is one the resolver never judged.
    matched = _repo_scope.text_matches(WORKTREE_ADD, scan)
    operands: list[list[str]] = []
    targets = _repo_scope.git_targets(cmd, base, _pick_add(operands), matched)
    if targets is None or len(targets) != len(operands):
        return False
    root = str(hookio.repo_root())
    ours = _repo_scope.common_dir(root)
    if not ours:
        return False
    for target, words in zip(targets, operands, strict=True):
        common = _repo_scope.common_dir(target)
        if not common or commit_policy.is_inside(common, ours):
            return False
        # The new tree's path is an operand of the add, and a scratch repository may place it inside this checkout (`.claude/worktrees`, a submodule path): a word of the add that resolves into this tree keeps the refusal, an option or a branch name included, since the walk does not tell the path from them.
        for word in words:
            if _unknown_word(word) or word.startswith("~"):
                return False
            if commit_policy.is_inside(os.path.normpath(os.path.join(target, word)), root):
                return False
    return True


# THE INTERPRETER SAILED PAST ALL THREE ARMS, the way the wrapper sailed past the literal one and the port past the wrapper. Measured 2026-10-09 through chain-head.sh before this arm existed, every one rc 0:
#
#   python3 -c "import subprocess; subprocess.run(['git','worktree','add','/tmp/x'])"
#   python3 -c 'from rediacc_ci.dev import worktree; worktree.main(["create"])'
#   python3 - <<'EOF' (a body running `git worktree add`) EOF
#   python3 - <<< 'import os; os.system("git worktree add /tmp/x")'
#
# `bash -c` / `sh -c` / `bash <<EOF` were already refused (rc 2): shellscan unwraps a SHELL's payload, because a shell payload is shell. A Python, node, perl or ruby program is not, so the walk leaves it as one opaque argument and every arm above saw only an interpreter with a string.
#
# THE BOUNDARY. A program text is refused when it RUNS the banned thing, judged by what the program does with its strings rather than by whether it names them:
#   - a string literal that, read as a shell command, is refused by the arms above (`os.system("git worktree add x")`, `"cd x && git worktree add y"`, `"python3 -m rediacc_ci worktree create"`); a literal in which `git` is not at a command position, such as a sentence, is not;
#   - an argument list (a list or tuple literal, or a call's positional arguments) that, joined into a command, is refused, or that holds `"worktree", "add"` back to back, the shape the port itself hands its git helper;
#   - an in-process call of the port: a program that imports `rediacc_ci.dev.worktree` (or names it for runpy) AND calls `cmd_create` or passes a literal `"create"`, or that reaches the `rediacc_ci` package entry with `"worktree", "create"` back to back.
# Reading the port (`open(".../worktree.py")`, `print(worktree.__doc__)`), `worktree list`, and a `print` of a sentence naming the command stay allowed. A Python body is read with `ast`; a non-Python body, or Python that does not parse, gets the same three questions asked of its quoted literals by regex.
#
# THE EDGE, the same one shellscan draws: a string BUILT at run time (`"work" + "tree"`, base64, a file read and exec'd) is outside a static scanner's reach and is not claimed here.
INTERPRETERS = ("node", "perl", "ruby", "deno", "bun", "tsx")
# The flags that hand each non-Python interpreter its program text as the next word. deno takes its program as the operand of the `eval` subcommand (and `repl --eval`), and bun and tsx read node's spellings; `shellscan.program_parse` holds the deno, bun and tsx grammar.
EVAL_FLAGS = {
    "node": ("-e", "--eval", "-p", "--print"),
    "perl": ("-e", "-E"),
    "ruby": ("-e",),
    "deno": ("eval", "--eval"),
    "bun": ("-e", "--eval", "-p", "--print"),
    "tsx": ("-e", "--eval", "-p", "--print"),
}
# How deep a program may hand another program a shell command (`os.system("python3 -c ...")`) before the rest is left unread. Real payloads nest once or twice; the cap only bounds a pathological input.
MAX_PROGRAM_DEPTH = 4
# The literals a program read by regex is searched for (fa5d11be.4). The three plain shapes, `'...'`, `"..."` and a backtick span, are common to all four languages; a node template literal's `${...}` is read as its raw text, never interpolated.
LITERAL = re.compile(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"|`((?:[^`\\]|\\.)*)`")
# Perl's `q`/`qq`/`qw` and ruby's `%q`/`%Q`/`%w`/`%W`/`%` with a BRACKET delimiter, unnested: `system qw(git worktree add x)` hands the same words as a list literal. A word list's words are joined with spaces, so it reads as the command it spells.
# OUT OF REACH, stated so a green is not read as more: these forms with any other delimiter (`q!...!`, `%w|...|`), nested brackets inside one, heredocs inside the program, and every string built at run time.
QUOTE_LIKE = re.compile(
    r"(?:\bq[qw]?|%[qQwWiI]?)\s*(?:\(([^()]*)\)|\[([^\[\]]*)\]|\{([^{}]*)\}|<([^<>]*)>)"
)
ARGV_WORKTREE_ADD = re.compile(r"""['"]worktree['"]\s*,\s*['"]add['"]""")
ARGV_WORKTREE_CREATE = re.compile(r"""['"]worktree['"]\s*,\s*['"]create['"]""")
TEXT_PORT = re.compile(
    r"rediacc_ci[./]dev[./]worktree|rediacc_ci\.dev\s+import\s+(\([^)]*)?\bworktree\b"
)
TEXT_PORT_CREATE = re.compile(r"""['"]create['"]|\bcmd_create\b""")


def _interpreter_name(name):
    """`python`, one of INTERPRETERS, or None, for a command word."""
    base = name.rsplit("/", 1)[-1]
    if PYTHON.match(base):
        return "python"
    return base if base in INTERPRETERS else None


# OPTION GRAMMAR (fa5d11be.1/.2). An option's VALUE is not the script: `perl -I lib -e '...'` runs the `-e` program, and stopping at `lib` hid it. Perl (measured, 5.40.1) and ruby (`ruby(1)`) bundle single letters (`-wle`); a letter in the first set takes a value, attached (`-Ilib`) or as the next word when it ends the bundle (`-I lib`); one in the second takes only an attached value; an eval letter takes the rest of the word as code (`-esystem(...)`) or the next word.
_NEXT_VALUE = {"perl": frozenset("IMm"), "ruby": frozenset("IrCE")}
_ATTACHED_VALUE = {"perl": frozenset("xidDFC0"), "ruby": frozenset("xFKTW0")}
_EVAL_LETTERS = {"perl": frozenset("eE"), "ruby": frozenset("e")}
# node options that take the next word as their value.
_NODE_VALUE = frozenset(
    (
        "-r",
        "--require",
        "--import",
        "-C",
        "--conditions",
        "--input-type",
        "--loader",
        "--experimental-loader",
        "--title",
    )
)


def _bundle(family, word, following):
    """`(codes, consumed_next)` for one perl/ruby option word: the program texts it carries and whether it took the next word as a value."""
    codes: list[str] = []
    letters = word[1:]
    k = 0
    while k < len(letters):
        letter = letters[k]
        rest = letters[k + 1 :]
        if letter in _EVAL_LETTERS[family]:
            if rest:
                return [*codes, rest], False
            return ([*codes, following] if following is not None else codes), following is not None
        if letter in _NEXT_VALUE[family]:
            return codes, not rest and following is not None
        if letter in _ATTACHED_VALUE[family]:
            return codes, False
        if letter == "l":
            k += 1
            while k < len(letters) and letters[k] in "01234567":
                k += 1
            continue
        k += 1
    return codes, False


# A SCRIPT OPERAND THAT IS THE PROCESS'S OWN STDIN IS A STDIN PROGRAM (review 0d227c80.2). `python3 /dev/stdin <<'EOF'` runs the heredoc exactly as `python3 - <<'EOF'` does, so it is judged by the program text the command line holds, not refused as a descriptor the hook cannot read. Only an absolute spelling counts: a relative word that resolves to /dev/stdin stays a descriptor `_unread_reason` refuses, so the two readers never disagree about which run reads stdin. /dev/fd/N for any other N is still a descriptor.
# The spelling is resolved as `shellscan._script_path` resolves a script (review c5f0fd12.3): a `..` after a directory symlink is the kernel's step, so `<link>/../../dev/stdin`, which `os.path.normpath` turned into /dev/stdin, names the file the kernel opens and is read as a script (rc 0 at 2f3430b60 with `git worktree add` in it).
# The procfs spelling is a RECOGNISED path, never read (the pid-wait-anchor precedent in .ci/rediacc_ci/quality/hook_cross_os.py): the root is named once, from REDIACC_WORKTREE_STDIN_PROCFS, and STDIN_PATHS and both stdin-touch patterns below are built from it, so a machine whose procfs is not at /proc moves all three together.
PROCFS_ENV = "REDIACC_WORKTREE_STDIN_PROCFS"
PROCFS_ROOT = (os.environ.get(PROCFS_ENV) or "/proc").rstrip("/") or "/proc"
PROC_STDIN = PROCFS_ROOT + "/self/fd/0"
STDIN_PATHS = ("/dev/stdin", "/dev/fd/0", PROC_STDIN)


def _stdin_path(word):
    return word.startswith("/") and shellscan._script_path(word, None, None) in STDIN_PATHS


def _eval_program(family, args):
    """`("c", code)`, `("stdin", None)` or `("file", None)` for a node/perl/ruby argv. Perl and ruby bundle `-e` (`-ne`, `-le`, `-esystem(...)`) and take several, which run as one program. A script operand naming the process's own stdin (`_stdin_path`) is "stdin"."""
    codes: list[str] = []
    i = 0
    while i < len(args):
        word = args[i]
        following = args[i + 1] if i + 1 < len(args) else None
        if word == "--":
            if codes or following is None:
                break
            return ("stdin", None) if _stdin_path(following) else ("file", None)
        if word == "-":
            break
        if not word.startswith("-"):
            if codes:
                return ("c", "\n".join(codes))
            return ("stdin", None) if _stdin_path(word) else ("file", None)
        if family == "node":
            if word in EVAL_FLAGS["node"]:
                if following is not None:
                    codes.append(following)
                i += 2
                continue
            if word.split("=", 1)[0] in ("--eval", "--print") and "=" in word:
                codes.append(word.split("=", 1)[1])
            i += 2 if word in _NODE_VALUE else 1
            continue
        if word.startswith("--"):
            i += 1
            continue
        found, consumed = _bundle(family, word, following)
        codes.extend(found)
        i += 2 if consumed else 1
    if codes:
        return ("c", "\n".join(codes))
    return ("stdin", None)


def _program_of(name, args):
    """`(family, mode, code)` for an interpreter command, or None when `name` is no interpreter. `mode` is "c" (the code is in argv), "stdin" (the code arrives on stdin) or anything else (a file or module, which the arms above judge). `bun exec` hands a shell command line, which is family "shell" in mode "c"."""
    family = _interpreter_name(name)
    if family is None:
        if name.rsplit("/", 1)[-1] == "uv" and args[:1] == ["run"]:
            for k, word in enumerate(args[1:], 1):
                if PYTHON.match(word.rsplit("/", 1)[-1]):
                    return _program_of(word, args[k + 1 :])
        return None
    if family in shellscan.RUNTIMES:
        # The walk every guard shares (`shellscan.program_parse`, #a2599946).
        kind, value = shellscan.program_parse(family, args)
        if kind == "shell":
            return ("shell", "c", value)
        if kind == "file" and _stdin_path(value):
            kind = "stdin"
        mode = {"inline": "c", "stdin": "stdin"}.get(kind, kind)
        return (family, mode, value if mode == "c" else None)
    if family == "python":
        # The option parse `shellscan.interpreter_program` reads with (#78afdc0b): the private one this replaced stepped over `--check-hash-based-pycs` alone, read its value as the script and never saw the `-c` after it.
        kind, code = shellscan.program_parse(name.rsplit("/", 1)[-1], args)
        if kind == "file" and _stdin_path(code):
            kind = "stdin"
        mode = {"inline": "c", "stdin": "stdin"}.get(kind, kind)
        return (family, mode, code if mode == "c" else None)
    mode, code = _eval_program(family, args)
    return (family, mode, code)


# A FILE ON STDIN IS A SCRIPT ON DISK (0d227c80 sibling). Reading only the text the command line holds let `python3 - < p.py`, `cat p.py | python3 -`, `{ python3 -; } < p.py` and `bash < x.sh` run a file holding `git worktree add` with rc 0 (2026-10-15) while `python3 p.py` was refused. Each file a stdin program is read from is named, and `_redirect_verdict` reads it under the rules a script run by path is read by.
STDIN_REDIRECTS = ("<", "<>")

# A STDIN THE HOOK CANNOT READ IS REFUSED, NOT PASSED (#faca6bd7). Two spellings ran a program holding `git worktree add` with rc 0 at 3f3e50a58: a duplicated descriptor (`python3 - <&3 3< p.py`, `exec 3<p.py; python3 - <&3`), and a pipe from a producer whose output the command line does not hold (`git show HEAD:p.py | python3 -`, `curl -s URL | python3 -`, `some_tool | bash`). A `<&N` is followed to whatever opens N in the same command line, and a stdin fed by anything but a heredoc, a here-string, a file, `echo`, `printf` or `cat` of one of those is an "unread" source naming its producer.
# A STDIN PROGRAM is judged this way, and so is the stdin of an inline program that can EVALUATE what it reads (13fdcda2.2): `git show HEAD:p.py | python3 -c 'import sys; exec(sys.stdin.read())'` ran the piped program with rc 0 at fddf91222. An inline program (`-c`, `-e`, `deno eval`, `bun -e`) whose text touches stdin (`_STDIN_TOUCH`) and names anything that could run text as code or as a command (`_EVALUATOR`) has its stdin read as a program: its text judged both in the program's language and as a command line, a file judged as a script, an unread producer refused.
# FAIL CLOSED BY BREADTH. No list of evaluators is complete (the reason a script naming the phrase is refused outright), so `_EVALUATOR` errs wide: dynamic reaches (`getattr`, `globals`, `Reflect`, `send`), process launchers and module loaders by a non-literal name all count. Perl and ruby read stdin implicitly (`-n`, `-p`, `gets`, `<>`), so for them any evaluator suffices. A program that reads stdin and evaluates nothing (`print(sys.stdin.read())`, `process.stdin.pipe(process.stdout)`, `perl -ne 'print'`) still takes the pipe as data, as `python3 script.py` and `-m` do.
# OUT OF REACH, stated: a child process that inherits the stdin and reads it as its program (`python3 -c 'import os; os.system("sh")'` behind a pipe), and an evaluator spelled from pieces this text does not hold.
STDIN_DEPTH = 16
DUP_TARGET = re.compile(r"^(\d+)-?$")
_PY_STRING_PARTS = tuple(
    getattr(tokenize, name)
    for name in ("FSTRING_MIDDLE", "TSTRING_MIDDLE")
    if hasattr(tokenize, name)
)
_JS_FAMILIES = ("node", "deno", "bun", "tsx")
# A DESCRIPTOR HELD IN A NAME IS STDIN UNTIL SHOWN OTHERWISE (review db1e9409.1). `const fd=0; eval(require("fs").readFileSync(fd,"utf8"))` read the pipe and ran it with rc 0 at 2f3430b60: the touch list held `fd` bound to 0 for python alone, and no list of names is complete. So a read that takes a descriptor or a path, called with a first argument that is not a literal (a name, an expression, `null` with `{fd: 0}`), counts as touching stdin, in both languages.
# That over-reads on purpose: such a program is only judged when it also names an evaluator and is fed something, and then its stdin is read as a program, which refuses an unreadable producer. A read given a literal path (`readFileSync("x.json")`, `open('x')`) is not a touch.
_STDIN_TOUCH = {
    "python": re.compile(
        r"stdin|/dev/(?:stdin|fd/0)|"
        + re.escape(PROC_STDIN)
        + r"|fileinput|\binput\s*\(|\(\s*(?:\w+\s*=\s*)?0\s*[,)]|\bfd\s*=\s*0\b"
        r"""|\b(?:os\s*\.\s*read|fdopen|FileIO|open)\s*\(\s*(?![)\s'"]|[rRbBuUfF]{1,2}['"])"""
    ),
    "js": re.compile(
        r"stdin|/dev/(?:stdin|fd/0)|"
        + re.escape(PROC_STDIN)
        + r"|readline|\(\s*0\s*[,)]|\bfd\s*:\s*0\b"
        r"""|\b(?:readFileSync|readFile|readSync|read|createReadStream|readTextFileSync|readTextFile|readAll|readAllSync|file|open|openSync)\s*\(\s*(?![)\s'"`])"""
    ),
}
_EVALUATOR = {
    "python": re.compile(
        r"\b(?:exec|eval|compile|execfile|runpy|run_path|run_module|exec_module|__import__|importlib|getattr|globals|locals|vars|builtins|__builtins__|__dict__|system|popen|spawn\w*|exec[lv]p?e?|subprocess|Popen|pty|code|Interactive\w*|pickle|marshal|types|ctypes|cffi|breakpoint|pdb|timeit|doctest|zipimport|operator|methodcaller|partial)\b"
    ),
    "js": re.compile(
        r"\b(?:eval|Function|vm|runIn\w*|compileFunction|SourceTextModule|Script|child_process|exec\w*|spawn\w*|fork|Command|Worker|Transpiler|globalThis|Reflect|constructor|WebAssembly)\b|\b(?:Deno|Bun)\s*\.\s*run\b|\bBun\s*\.\s*\$|\$\s*`|\b(?:require|import)\s*\(\s*[^'\"`\s)]"
    ),
    "perl": re.compile(
        r"\b(?:eval|system|exec|qx|open|fork|syscall)\b|`|\bdo\s*[\$\"'(]|\brequire\s*[\$(]|[/}|!#][msixpodualngcr]*e[msixpodualngcr]*\b"
    ),
    "ruby": re.compile(
        r"\b(?:eval|instance_eval|class_eval|module_eval|instance_exec|binding|send|__send__|public_send|method|system|exec|spawn|fork|syscall|load|Open3|popen\w*|Kernel|ObjectSpace|const_get|define_method|RubyVM|ERB|open)\b|`|%x|\brequire(?:_relative)?\s*\(?\s*[^'\"\s(]"
    ),
}


# A string literal that spells a module or a lookup able to run a child on the inherited stdin stays visible to the evaluator list: `sys.modules["subprocess"].run(["sh"])` names no evaluator outside its strings. `sys.modules` itself counts, the over-reading direction.
_PY_MODULE_REACH = re.compile(
    r"""\bmodules\b|['"](?:subprocess|pty|ctypes|cffi|pickle|marshal|builtins|importlib|runpy|zipimport|pdb|doctest|timeit)['"]"""
)


def _python_code_view(code):
    """`code` with its comments and string literals blanked, so the evaluator list reads names and calls and not the words in a JSON key or a message. A program that does not tokenize is returned whole (fail closed: every word counts)."""
    try:
        toks = list(tokenize.generate_tokens(io.StringIO(code).readline))
    except (tokenize.TokenError, SyntaxError, IndentationError):
        return code
    out = []
    for tok in toks:
        if tok.type == tokenize.COMMENT:
            continue
        if tok.type == tokenize.STRING:
            # An f-string carries code in its {...} parts, and before Python 3.12 it is ONE STRING token, so blanking it would hide `f"{eval(...)}"`. Keep any string whose prefix has an f, so every word in it counts (fail closed).
            prefix = tok.string[: len(tok.string) - len(tok.string.lstrip("rRbBuUfF"))]
            out.append(tok.string if "f" in prefix.lower() else '""')
        elif tok.type in _PY_STRING_PARTS:
            continue
        else:
            out.append(tok.string)
    return " ".join(out)


def _evaluates_stdin(family, code):
    """Can the inline program `code` read its stdin and run what it reads, as code or as a command line? Errs towards yes (see `_EVALUATOR`)."""
    key = "js" if family in _JS_FAMILIES else family
    evaluator = _EVALUATOR.get(key)
    if evaluator is None:
        return False
    # A WORD IN A STRING OR A COMMENT RUNS NOTHING (#14aadab3): `curl URL | python3 -c 'import json,sys; print(json.load(sys.stdin).get("code"))'` was refused because the key `"code"` is an evaluator word. The python evaluator list is read over the program with its comments and string literals blanked (`_python_code_view`); a string that names a module able to run a child on the inherited stdin stays visible.
    if key == "python":
        if not (evaluator.search(_python_code_view(code)) or _PY_MODULE_REACH.search(code)):
            return False
    elif not evaluator.search(code):
        return False
    touch = _STDIN_TOUCH.get(key)
    return touch is None or bool(touch.search(code))


def _stdin_ctx(redirs=(), upstream=None, outer=()):
    """What a command's stdin is when its own redirects leave it alone: `redirs`, the redirects of every group around it; `upstream`, `(stage, ctx)` for the pipeline stage feeding it; `outer`, the sources a shell running this command line as `-c` handed it (`_stdin_sources`)."""
    return (tuple(redirs), upstream, tuple(outer))


def interpreter_programs(cmd, depth=0, files=None, stdin=(), captured=None, consumed=False):
    """Every `(family, program text)` `cmd` hands an interpreter: `python3 -c`, `node -e`, `perl -e`, `ruby -e`, and each of them reading a heredoc, a here-string or a piped `cat`/`echo` as its program.

    It walks the same token structure `shellscan._analyse` walks (subshells, brace groups, pipelines, `$(...)`, the prefix commands `_strip_prefixes` drops), and descends into a shell's own payload (`sh -c`, `bash <<EOF`, `eval`), because `sh -c "python3 - <<EOF ..."` is the same program one level down. `_Run` records argv but not redirects, which is why this cannot read `_analyse(cmd).runs` alone: a heredoc is a redirect.

    A group's stdin (`{ ...; } < f`, `(...) <<EOF`, `cat f | { ...; }`) is the stdin of the first command of each pipeline inside it, and a shell's stdin (`git show | sh -c 'python3 -'`) is the stdin `stdin` hands the first commands of its payload. When `files` is a list, each `(family, kind, value)` a stdin program reads that is not text the command line holds is appended to it, `family` being "shell" for a shell reading its script on stdin: `("file", word)` for a file, read by `_redirect_verdict`, and `("unread", producer)` for a source the hook cannot read.

    When `captured` is a set, the text of every program whose output another command may read is added to it (`_output_read`): one inside a command substitution, one piped into a stage that is not a plain text filter (TEXT_FILTERS), and every program of a payload whose own output is read that way (`consumed`).
    """
    out: list[tuple[str, str]] = []
    if depth > MAX_PROGRAM_DEPTH or cmd == "":
        return out
    lexer = shellscan._Lexer(cmd)
    toks = lexer.tokens()
    tree = shellscan._parse(toks)

    def heredoc_text(hd):
        return lexer.src[hd.body_start : hd.body_end]

    # `exec 3< p.py` opens a descriptor for every later command of the same shell. The walk does not order commands, so every redirect-only `exec` in the command line counts, the over-reading direction.
    exec_redirs: list[Any] = []

    def collect_exec(items):
        for item in items:
            if item[0] == "sep":
                continue
            for stage in item[1]:
                if stage[0] in ("sub", "brace"):
                    collect_exec(stage[1])
                    continue
                raw = [t for t in stage[1] if isinstance(t, shellscan._Word)]
                words, _ = shellscan._strip_prefixes(raw)
                if not words and "exec" in (shellscan._word_value(w) for w in raw):
                    exec_redirs.extend(t for t in stage[1] if isinstance(t, shellscan._Redir))

    collect_exec(tree)

    def opened(redir, redirs, seen, level):
        """The sources a read of the descriptor `redir` opens carries."""
        hd = redir.heredoc
        if hd is not None:
            return [("text", heredoc_text(hd))] if hd.body_start is not None else []
        if redir.target is None:
            return [("unread", "descriptor %s, opened with no target" % redir.fd)]
        target = shellscan._word_value(redir.target)
        if redir.op == "<<<":
            return [("text", target)]
        if redir.op in STDIN_REDIRECTS:
            return [("inherit", None)] if _stdin_path(target) else [("file", target)]
        if redir.op == "<&":
            return duplicated(target, redirs, seen, level)
        return [("unread", "descriptor %s, opened for writing" % redir.fd)]

    def duplicated(target, redirs, seen, level):
        """The sources `<&target` reads: nothing for `<&-`, the command's own stdin ("inherit") for `<&0`, and otherwise what the command line opens on that descriptor. One it does not open is supplied by the shell, so it is "unread"."""
        if target == "-":
            return []
        found = DUP_TARGET.match(target)
        if not found:
            return [("unread", "a descriptor named by `%s`" % target)]
        fd = found.group(1)
        if fd == "0":
            return [("inherit", None)]
        if fd in seen or level > STDIN_DEPTH:
            return [("unread", "descriptor %s, duplicated in a cycle" % fd)]
        openers = [r for r in list(redirs) + exec_redirs if r.fd == fd]
        if not openers:
            return [("unread", "descriptor %s, which the command line does not open" % fd)]
        got: list[tuple[str, Any]] = []
        for redir in openers:
            got.extend(opened(redir, redirs, seen | {fd}, level + 1))
        return got

    def stdin_sources(own, ctx, level=0, piped=True):
        """`(kind, value)` for everything a command with redirects `own` reads on stdin under `ctx`: "text" the command line holds, a "file" word, or an "unread" producer. Every heredoc and here-string counts whatever its descriptor and every stdin redirect counts, the over-reading direction; the pipe or group stdin counts unless a redirect replaces it, so a pipe into `python3 - < f` is not read as the program."""
        if level > STDIN_DEPTH:
            return [("unread", "a pipeline nested deeper than the hook follows")]
        redirs = list(own) + list(ctx[0])
        got: list[tuple[str, Any]] = []
        replaced = False
        for redir in redirs:
            on_stdin = redir.fd in (None, "0")
            if redir.heredoc is not None or redir.op == "<<<":
                got.extend(opened(redir, redirs, frozenset(), level))
                replaced = replaced or on_stdin
            elif on_stdin and redir.op in STDIN_REDIRECTS and redir.target is not None:
                target = shellscan._word_value(redir.target)
                # `< /dev/stdin` reopens the stdin the command already has (13fdcda2.1): the pipe or group stdin still feeds it, so it is not replaced.
                if not _stdin_path(target):
                    got.append(("file", target))
                    replaced = True
            elif on_stdin and redir.op == "<&" and redir.target is not None:
                dup = duplicated(shellscan._word_value(redir.target), redirs, frozenset(), level)
                replaced = replaced or ("inherit", None) not in dup
                got.extend(s for s in dup if s[0] != "inherit")
        if piped and not replaced:
            got.extend(pipe_sources(ctx, level))
        return got

    def pipe_sources(ctx, level):
        """What the pipe, the group stdin or the shell's stdin hands a command whose own redirects leave stdin alone."""
        if ctx[1] is None:
            return list(ctx[2])
        stage, up = ctx[1]
        if stage[0] != "cmd":
            return [("unread", "a subshell or brace group")]
        own = [t for t in stage[1] if isinstance(t, shellscan._Redir)]
        all_words = [t for t in stage[1] if isinstance(t, shellscan._Word)]
        words, _ = shellscan._strip_prefixes(all_words)
        if not words:
            return []
        # An `env` in front may clear the environment the name is looked up in, which `_plain_name` reads off a run record the feeder lacks (review 926f23c4.2).
        env_prefixed = any(
            shellscan._word_value(w) == "env" for w in all_words[: len(all_words) - len(words)]
        )
        argv = [shellscan._word_value(w) for w in words]
        # A feeder is read by its name only when the name is plain (`_plain_name`): `./bin/echo x | python3` runs whatever that file prints (review d55f205c.1 sweep).
        feeder = argv[0] if not env_prefixed and _plain_name(argv[0], cmd) else ""
        if feeder in ("echo", "printf"):
            args = argv[1:]
            while args and feeder == "echo" and re.match(r"^-[neE]+$", args[0]):
                args = args[1:]
            return [("text", " ".join(args))]
        if feeder == "cat":
            names: list[str] = []
            reads_stdin = False
            operands = False
            for word in argv[1:]:
                if word == "--" and not operands:
                    operands = True
                elif word == "-" or _stdin_path(word):
                    # `cat /dev/stdin` passes its own stdin through as `cat -` does (13fdcda2.1).
                    reads_stdin = True
                elif operands or not word.startswith("-"):
                    names.append(word)
            got = [("file", name) for name in names]
            return got + stdin_sources(own, up, level + 1, piped=reads_stdin or not names)
        return [("unread", "`%s`" % _shorten(" ".join(argv)))]

    def found(family, code, used):
        out.append((family, code))
        if used and captured is not None:
            captured.add(code)

    def take(family, ctx_own, ctx, evaluated=False, used=True):
        """Read what a stdin program reads. `evaluated` is an inline program's stdin (`_evaluates_stdin`), whose text may be run as code or as a command line, so it is judged as both."""
        for kind, value in stdin_sources(ctx_own, ctx):
            if kind == "text":
                if family == "shell":
                    out.extend(interpreter_programs(value, depth + 1, files, (), captured, used))
                else:
                    found(family, value, used)
                    if evaluated:
                        out.append(("shell", value))
            elif files is not None:
                files.append((family, kind, value))

    def words_subs(parts):
        for part in parts:
            if part.sub is not None:
                walk(shellscan._parse(part.sub), _stdin_ctx(), True)
            if part.parts:
                words_subs(part.parts)

    def element(stage, ctx, used):
        if stage[0] in ("sub", "brace"):
            own = [
                t for t in (stage[2] if len(stage) > 2 else []) if isinstance(t, shellscan._Redir)
            ]
            walk(stage[1], _stdin_ctx(own + list(ctx[0]), ctx[1], ctx[2]), used)
            return
        words = [t for t in stage[1] if isinstance(t, shellscan._Word)]
        own = [t for t in stage[1] if isinstance(t, shellscan._Redir)]
        for word in words:
            words_subs(word.parts)
        words, _ = shellscan._strip_prefixes(words)
        if not words:
            return
        name = shellscan._word_value(words[0])
        argv = [shellscan._word_value(w) for w in words[1:]]
        base = name.rsplit("/", 1)[-1]
        program = _program_of(name, argv)
        if program is not None:
            family, mode, code = program
            if mode == "c" and code is not None:
                found(family, code, used)
                if family != "shell" and _evaluates_stdin(family, code):
                    take(family, own, ctx, evaluated=True, used=used)
            elif mode == "stdin":
                take(family, own, ctx, used=used)
        elif base in shellscan.SHELL_NAMES:
            mode, payload = shellscan._shell_payload(argv)
            if mode == "c" and payload is not None:
                out.extend(
                    interpreter_programs(
                        payload, depth + 1, files, stdin_sources(own, ctx), captured, used
                    )
                )
            elif mode == "stdin":
                take("shell", own, ctx, used=used)
        elif base == "eval":
            out.extend(
                interpreter_programs(
                    " ".join(argv), depth + 1, files, stdin_sources(own, ctx), captured, used
                )
            )
        else:
            # A LAUNCHER'S COMMAND (#503f0ba8): `find . -exec python3 -c '...' \;` and `npx -c '...'` hand an interpreter its program one level down, so the launched command is walked as a command line of its own, quoted back so its program text stays one word.
            for how, launched in shellscan._launched(base, argv):
                src = launched if how == "text" else shellscan._quote_argv(launched)
                out.extend(interpreter_programs(src, depth + 1, files, (), captured, used))

    def walk(items, ctx, used):
        for item in items:
            if item[0] == "sep":
                continue
            stages = item[1]
            prev = ctx
            for pos, stage in enumerate(stages):
                here = ctx if pos == 0 else _stdin_ctx((), (stages[pos - 1], prev))
                element(stage, here, used or _output_read(stages[pos + 1 :]))
                prev = here

    walk(tree, _stdin_ctx((), None, stdin), consumed)
    return out


# WHERE A PROGRAM'S OUTPUT GOES DECIDES WHETHER ITS STRINGS ARE COMMANDS (#97a7d5cc). A program's output a command substitution captures, or a pipe hands to a shell, `xargs`, `awk` or any stage that may run it, can be a command line, so `_program_verdict` reads such a program's strings as commands whatever it calls. Only a stage in TEXT_FILTERS, with no substitution in its words, passes text on as text; `sort` (`--compress-program`), `tee` (`>(...)`), `sed` (`e`) and `awk` (`system`) can each run it and are left out.
TEXT_FILTERS = frozenset(
    ("head", "tail", "wc", "cut", "uniq", "grep", "egrep", "fgrep", "tr", "column", "nl", "fold", "tac", "rev", "cat")
)  # fmt: skip


def _has_sub(parts):
    return any(part.sub is not None or _has_sub(part.parts) for part in parts)


def _output_read(later):
    """May a stage in `later`, the pipeline stages after a program, read its output as anything but text?"""
    for stage in later:
        if stage[0] != "cmd":
            return True
        words = [t for t in stage[1] if isinstance(t, shellscan._Word)]
        if any(_has_sub(word.parts) for word in words):
            return True
        words, _ = shellscan._strip_prefixes(words)
        if not words or shellscan._word_value(words[0]).rsplit("/", 1)[-1] not in TEXT_FILTERS:
            return True
    return False


def _shorten(text, limit=80):
    return text if len(text) <= limit else text[: limit - 3] + "..."


def _const_str(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, (str, bytes)):
        value = node.value
        return value.decode("utf-8", "replace") if isinstance(value, bytes) else value
    return None


def _sequences(tree):
    """Every argument list a Python program writes down: list, tuple and set literals, and each call's positional arguments. A non-literal element is `None`."""
    for node in ast.walk(tree):
        if isinstance(node, (ast.List, ast.Tuple, ast.Set)):
            yield [_const_str(e) for e in node.elts]
        elif isinstance(node, ast.Call) and node.args:
            yield [_const_str(a) for a in node.args]


def _adjacent(seq, first, second):
    return any(a == first and b == second for a, b in itertools.pairwise(seq))


def _joined(seq):
    """An argv list as the shell command it spells; a non-literal element stands in as one opaque word."""
    return " ".join(shlex.quote(e) if e is not None else "X" for e in seq)


# A SCRIPT RUN BY PATH THAT SPELLS THE PHRASE IS REFUSED, WHATEVER IT DOES WITH IT. A program the command line itself holds (`-c`, a heredoc, a here-string) is judged by every string it carries, because the command line IS the program. A script read from disk (`python3 x.py`, `node x.js`, `./x.py` by its shebang, `bash x.sh`, `source x.sh`, `./x.sh`) is refused when its text spells `worktree` BESIDE `add` or `create` (`_spells_invocation`, narrowed from two words anywhere by #a904d9f4), and otherwise judged as a `-c` program is.
#
# NO QUESTION OF WHETHER THE FILE CAN RUN ANYTHING. An earlier reading allowed a file that mentioned the phrase when a deny list of exec primitives, dynamic reaches and code-running modules found no way for it to run a command. Every round of review found a stdlib road the list missed (`operator.methodcaller("system", ...)(os)`, `timeit.timeit`, `doctest`, `zipimport`, `functools.partial`), so the list could not be completed and the guard failed open on whatever it lacked. A test that cannot be completed is not a guard.
#
# THE COST, stated: a script that only lists the phrase as data (a guard's own test table) is refused while it is untracked or differs from HEAD. A tracked script unchanged from HEAD is reviewed code and is not read at all (`shellscan._tracked_unchanged`), so the repository's own test files still run; an edited one is read again, and the operator's `!` prefix runs it. An edited Python test whose every worktree add runs in a temp repo it made is the one narrowing (#b3b88a0a, `_without_temp_repo_adds`). OUT OF REACH: a script that spells neither word, building `worktree`, `add` or `create` from pieces at run time.
PHRASE_VERB = re.compile(r"(?<![a-z])(?:add|create)(?![a-z])")
# Quotes and backslashes go before the search, so an adjacent-literal split (`'work''tree'`, `"a""dd"`, `work\tree`) reads as the word it spells.
PHRASE_NOISE = re.compile(r"[\"'`\\]")


def _names_phrase(text):
    """Does a script's text name `worktree` together with `add` or `create`, in any case, anywhere in the file? The cheap reading: it decides whether a script is READ (`_shell_script`), never whether it is refused (`_spells_invocation` decides that)."""
    bare = PHRASE_NOISE.sub("", text).lower()
    return "worktree" in bare and bool(PHRASE_VERB.search(bare))


# THE PHRASE MUST BE THE INVOCATION'S SHAPE, NOT TWO WORDS ANYWHERE (#a904d9f4). `_names_phrase` and `_could_spell` read `worktree` and a verb ANYWHERE in a text, and two refusals followed from that alone, both measured 2026-11-06: a lease writer's `python3 .ci/scripts/quality/check_commit_citations.py --selftest`, whose file held `g(root, "add", "-A")` and the word `worktree` in a comment, was refused as a script naming the phrase;
# and a lead's `./run.sh worktree gc --write --id X && python3 "$CLAUDE_PROJECT_DIR"/.claude/hooks/stop/worklist.py --add ...` was refused as unjudgeable, `worktree` coming from the sanctioned run.sh verb and `add` from `--add`. A refusal now needs `worktree` and a judged verb ADJACENT, in either order, with only non-alphanumerics between them once quotes and backslashes are gone:
# `git worktree add`, `['worktree', 'add']`, `"worktree" + " add"`, `printf "git %s add" worktree` (reversed), `block_worktree_add` all match, and `worktree gc ... --add` does not. The cost, stated: a script that keeps the two words apart (`W = "worktree"` and later `[git, W, "add"]`) is no longer refused on its text; it is still judged as a `-c` program is (`_code_verdict`), which folds a built string.
INVOCATION_VERBS = ("add", "create")
LEASE_INVOCATION_VERBS = ("add", "create", "remove", "move", "prune", "lock", "unlock")
# A NAME JOINED BY `_` IS EVIDENCE ONLY WHERE A NAME IS ALL THE HOOK HAS (#91fcb384). The default reading joins across `_`, so a script path the hook cannot resolve (`python3 $G/test-block_worktree_add.py`) and a script's own text keep a joined name as evidence. Over a whole command line beside a `$`-path script (`words=True`) an identifier is not an invocation: a name holding `_` is a program or script name far more often than the subcommand after `worktree` (the sanctioned verbs and the lease verbs hold none), so it is read as one word, and `worklist.py --review-mark ... 'the review read ... block_worktree_add ...'` behind a `$W` path, after an earlier write in the same command, was refused as unjudgeable on 2026-12-07 for the guard's own name in prose.
_SEP = r"[^a-z0-9]{0,16}"
_WORD_SEP = r"[^a-z0-9_]{0,16}"


def _invocation_rx(verbs, word="a-z0-9", sep=_SEP):
    verb = r"(?<![%s])(?:%s)(?![%s])" % (word, "|".join(verbs), word)
    return re.compile(
        r"(?<![%s])worktree%s%s|%s%sworktree(?![%s])" % (word, sep, verb, verb, sep, word)
    )


INVOCATION = _invocation_rx(INVOCATION_VERBS)
LEASE_INVOCATION = _invocation_rx(LEASE_INVOCATION_VERBS)
LEASE_INVOCATION_WORDS = _invocation_rx(LEASE_INVOCATION_VERBS, "a-z0-9_", _WORD_SEP)


def _spells_invocation(text, lease=False, words=False):
    """Does `text` hold `worktree` beside a judged verb (`add`/`create`, or with `lease` the lease verbs too), the shape an invocation has? The refusal test the script and unjudgeable arms apply. With `words` (the lease verbs implied) `_` is a word character, so an identifier holding both words is not the shape."""
    bare = PHRASE_NOISE.sub("", text).lower()
    if words:
        return bool(LEASE_INVOCATION_WORDS.search(bare))
    return bool((LEASE_INVOCATION if lease else INVOCATION).search(bare))


# A FILE NAME IS NOT AN INVOCATION (#3dc774ff). This guard's own test file is `test-block_worktree_add.py`, so every command or script that named it held `worktree` beside `add`, and three were refused on 2026-11-06 for nothing but the name: a `worklist.py --review-mark ... <that file>:257` behind a `"$CLAUDE_PROJECT_DIR"` path, a `worklist.py --add-many` heredoc whose item text spelled it, and an untracked /tmp script that printed the path.
# So the phrase readings the script arm and the `$`-path arm apply first replace each FILE-NAME token that names `worktree` with a neutral word: a run of path characters ending in a source or document extension, an optional `:line[:col]` after it. A bare `worktree` word, `alias.wt=worktree`, `"worktree", "add"` and `git worktree add ./x.py` are untouched: none of those words sits in a token that ends in such an extension. The fail-closed readings are NOT masked: a script whose content this hook cannot read (`cp <that file> b.py; python3 b.py`, a `$`-path operand that itself names the phrase) is still judged by every word the command holds, because there the name is the only evidence of what the file holds.
# OUT OF REACH, stated so a green is not read as more: a script that builds the verb at run time out of a file name it holds (`basename`, `tr`, a `.replace`), the edge every built string already sits on; and a run whose verb word is unknown is judged by `runs_worktree_add` on the unmasked text.
FILE_NAME = re.compile(
    r"(?<![\w.+@~/-])[\w.+@~/-]*\."
    r"(?:py|pyi|sh|bash|zsh|js|mjs|cjs|ts|mts|cts|tsx|jsx|json|jsonl|md|txt|toml|ya?ml|cfg|ini|lock|log|pl|rb|go|rs)"
    r"(?::\d+)*(?![\w.+@~/-])",
    re.IGNORECASE,
)


def _mask_file_names(text):
    """`text` with every file-name token that names `worktree` replaced by a neutral word, so the phrase readings see an invocation and not a path."""
    return FILE_NAME.sub(
        lambda m: " FILE " if "worktree" in m.group(0).lower() else m.group(0), text
    )


# A SCRIPT THE SAME COMMAND REWRITES IS NOT THE SCRIPT ON DISK (#30cffe10). The hook reads a script before the command runs, so an earlier clause that rewrites it ran whatever it wrote: measured at 74314c2fd9, `sed -i ... s.sh; bash s.sh`, `perl -pi`, `python3 -c 'open("s.sh","w")...'`, `node -e`, `awk ... > s.sh`, `tee s.sh < f`, `cp "$X" s.sh`, `x=$(printf 'git worktree %s x' add); echo "$x" > s.sh` and an unquoted heredoc holding a substitution were each rc 0 when the command did not itself spell the verb, and a lease writer got through the same way. So such a run is refused, naming the clause, whatever the command's words: the write and the run go in two Bash calls, and the second is judged on the file as written.
# A write whose bytes the walk knows exactly (`shellscan._written_scripts` holds its text: a quoted heredoc, a literal printf or echo, a copy of a readable file) is still judged on those bytes, the operator-ruled appended heredoc (#a43284ad) included; an append is judged on the disk text with the appended text after it, since `printf 'git $W add x' >> s.sh` completes a `W=worktree` the disk holds. Every other write the walk records (`shellscan.write_records`: in place, a tool's output option, `git checkout`, a Python write call, a truncate, a word it cannot expand) counts, as does an inline program (`-c`, `-e`) whose text names the script's file name and a program or script run with the script's path among its arguments. OUT OF REACH, stated: a program that writes the script without being told its name (`./gen.sh; bash out.sh`), and a script that rewrites itself.
_KNOWN_WRITES = frozenset(("redirect", "append", "tee", "copy"))
_NOT_REWRITES = frozenset(("unread", "remove"))

# AN INSTALLED TOOL RUN BY PATH IS NOT A SCRIPT A FILE-LIST FORMAT PRODUCES (2026-12-15). `F="a.py b.py"; .ci/cache/toolchain/uv-tools/bin/ruff format -- $F; .ci/cache/toolchain/uv-tools/bin/ruff check -- $F` was refused as a rewrite: `$F` is a word the walk cannot expand, its pattern matches every path, so the second run's program, the ruff binary, read as a file the formatter may have rewritten.
# THE EXEMPTION NAMES ITS WRITERS, IT DOES NOT NAME THE DANGEROUS ONES (review c3eb787c.1). The first form skipped a compiled program for any writer outside a list of byte placers, so `tee -- $F < payload`, `sed -i ... $F` or `truncate -s0 $F` could put text over the binary and its later run went unread: the bytes the hook reads are the disk's before the command runs. Now a compiled program on disk is skipped only for a write by one of SOURCE_FORMATTERS, handed the word as a plain argument (not a redirect target, not the value of an output option). A formatter rewrites a file only when it parses as its own language, which a compiled program never does, so it cannot put new bytes at that path. Every other writer of the word, a redirect, `tee`, an in-place edit, `truncate`, `dd`, a copy, keeps the refusal, and each earlier clause is judged on its own record, so one such clause anywhere before the run refuses it.
SOURCE_FORMATTERS = frozenset(
    (
        "ruff", "black", "isort", "yapf", "autopep8", "prettier", "biome", "gofmt",
        "goimports", "rustfmt", "shfmt", "clang-format",
    )
)  # fmt: skip
# Every spelling of an output option a formatter may take (review d55f205c.2): `-o FILE`, an attached `-oFILE` and any short cluster opening with `o`, `--output`/`--out` with `-file`/`-dir` or `file`/`dir` joined, each with or without `=FILE`. `--output-format` names a report shape, not a path.
OUTPUT_OPTION = re.compile(r"^(?:-o.*|--out(?:put)?(?:-?(?:file|dir))?(?:=.*)?)$")
# The value an option word carries attached: after the `=` of a long option, after the letter of a short one.
OPTION_VALUE = re.compile(r"^(?:--[\w-]+=|-[oOtT])(.+)$", re.DOTALL)


def _word_pattern(word):
    """A full-match pattern for `word`, each part the walk could not expand matching anything, and a relative word allowed to end a longer path (`shellscan.unknown_pattern`)."""
    return shellscan.unknown_pattern(word)


# THE FORMATTER IS THE PINNED ONE, NOT ANY PROGRAM OF THAT NAME (review d55f205c.1). The first form trusted the writer's basename, so `./tools/ruff format -- $F` or a `$HOME/bin/ruff` was read as a source formatter and a compiled program at `$F` went unread while that program could write any bytes over it. Now the writer is trusted only when it IS the repository's pinned toolchain binary: a typed path, resolved against the run's directory with every symlink followed, must equal `<root>/.ci/cache/toolchain/uv-tools/bin/<name>` resolved the same way, and a bare name must be the one PATH finds, resolved to that same file. FAILS CLOSED: a run whose directory the walk cannot read, a command that sets PATH (exported, a prefix, an `env` in front, or a plain shell variable, which bash's own lookup reads), clears the environment, or defines a function, alias or `hash -p` entry of the name. `<root>` is this guard's own checkout and the session's project directory, both outside the command's reach.
TOOLCHAIN_BIN = os.path.join(".ci", "cache", "toolchain", "uv-tools", "bin")
GUARD_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


def _pinned_tools(name):
    """The resolved files `<root>/TOOLCHAIN_BIN/<name>` names under this guard's checkout and the session's project directory, each an existing regular file."""
    out = set()
    for root in (GUARD_ROOT, _session_value("CLAUDE_PROJECT_DIR")):
        if not root:
            continue
        entry = os.path.join(root, TOOLCHAIN_BIN, name)
        path = os.path.realpath(entry)
        # The pinned build is the link `uv tool install` leaves in the bin directory, into a tool environment that carries `uv-receipt.toml`; a plain file put at the bin path is no installed tool (review 926f23c4.1). The cache is untracked, so git tracking cannot be asked.
        if (
            os.path.isfile(path)
            and path != os.path.abspath(entry)
            and os.path.isfile(
                os.path.join(os.path.dirname(os.path.dirname(path)), "uv-receipt.toml")
            )
        ):
            out.add(path)
    return out


def _pinned_formatter(run_, cmd, cwd):
    """Is `run_` a run of the repository's pinned build of one of SOURCE_FORMATTERS?"""
    name = run_.name
    base = name.rsplit("/", 1)[-1]
    if base not in SOURCE_FORMATTERS or "\0" in name:
        return False
    pinned = _pinned_tools(base)
    if not pinned:
        return False
    if "/" in name:
        directory = shellscan._run_directory(run_, cwd)
        if directory is None:
            return False
        return os.path.realpath(os.path.join(directory, os.path.expanduser(name))) in pinned
    if not _plain_name(name, cmd, run_):
        return False
    found = shutil.which(base)
    return bool(found) and os.path.realpath(found) in pinned


def _plain_name(name, cmd, run_=None):
    """Is `name` a bare command word whose lookup `cmd` leaves alone: no `/` in it, and no function, alias or `hash -p` entry of it, no PATH assignment and no cleared environment anywhere in the command? A trust that reads a command by its name holds only then (review d55f205c.1 and its sweep)."""
    if not name or "/" in name or "\0" in name:
        return False
    if run_ is not None and (
        shellscan._CLEARED in run_.env or "PATH" in run_.env or "PATH" in (run_.vars or {})
    ):
        return False
    return not re.search(
        r"(?:^|[\s;&|(){}])(?:function\s+%s\b|%s\s*\(\s*\)|alias\s|hash\s+-\w*p)|\bPATH\s*\+?="
        % (re.escape(name), re.escape(name)),
        cmd,
    )


def _installed_program(target, rec, cmd, cwd):
    """Whether `target` is a program on disk that the write `rec` leaves doing what it did: the word is a plain argument of a run of the pinned build of one of SOURCE_FORMATTERS (`_pinned_formatter`) that names no output option, and `target` is compiled, which no formatter can rewrite, or Python source under `ruff format` (`shellscan.reformats_python`)."""
    if rec.word_index is None or not _pinned_formatter(rec.run, cmd, cwd):
        return False
    if any(OUTPUT_OPTION.match(word) for word in (*rec.run.argv, *(rec.run.xargv or ()))):
        return False
    try:
        if not os.path.isfile(target):
            return False
        with open(target, "rb") as handle:
            return _binary(head := handle.read(512)) or shellscan.reformats_python(
                rec.run, target, head
            )
    except OSError:
        return False


def _clause(run_):
    return _shorten(shlex.join([run_.name, *run_.argv]), 60)


def _known_writer(run_, cmd):
    """Does `run_` put out bytes `shellscan.writer_text` reads exactly? An `echo` or `printf` prints its own words; a `cat` or `tee` prints its stdin, which is known only when every source of it is a heredoc or here-string. `writer_text` reads a `< file` stdin as empty and a pipeline producer by its words, so `tee s.sh < f` and `curl u | tee s.sh` were recorded as known text (#30cffe10). `shellscan.writer_text` names the writer by its basename, so a program typed by path (`./bin/printf`) or a name the command shadows is none of them (review d55f205c.1 sweep, `_plain_name`)."""
    if not _plain_name(run_.name, cmd, run_):
        return False
    base = shellscan._base(run_.name)
    if base in ("echo", "printf"):
        return True
    stages = run_.feed_stages
    return bool(stages) and all(stage.kind == "data" for stage in stages)


def _open_only(cmd):
    """The redirect targets of `cmd` opened only by `<>`, which opens a file without truncating it: a program read through such a descriptor (`python3 - 0<&3 3<>p.py`) is the disk's bytes, read as they are."""
    redirects = shellscan.analysis_redirects(shellscan._analyse(cmd))
    return {t for op, t in redirects if op == "<>"} - {t for op, t in redirects if op != "<>"}


LEASE_WEIGHT_TAIL = os.path.join(".ci", "rediacc_ci", "dev", "lease_weight.py")


def _repo_lease_weight(path):
    """Is `path` the repository's own memory-cap wrapper, tracked and unchanged (review f8f468d7.3)? A script that only shares its name is judged like any other."""
    try:
        return path.endswith(os.sep + LEASE_WEIGHT_TAIL) and shellscan._tracked_unchanged(path)
    except OSError:
        return False


def _earlier_rewrite(run_, targets, cmd, cwd, depth=0):
    """`(clause, appended)` for the script `run_` runs from one of `targets` (with `run_` None, a file some run of `cmd` reads on stdin, every run counted): `clause` names the first earlier run of `cmd` that may write it with bytes the walk does not know (None when none does), and `appended` says an earlier run appends to it, so the bytes that run are the disk's text followed by what `shellscan._written_scripts` recorded.

    Only the typed command (`depth` 0) is refused for a rewrite: inside a script the hook already read, a write and a run of another file are that script's own run-time work, the edge every built string sits on, and refusing them refused every edited script that stages a temp file (the edited-router rows)."""
    runs = list(shellscan.every_run(cmd))
    idx = len(runs) if run_ is None else next((i for i, r in enumerate(runs) if r is run_), None)
    if not idx:
        return None, False
    earlier = runs[:idx]
    targets = [t for t in dict.fromkeys(targets) if t]
    if not targets:
        return None, False
    written = shellscan._written_scripts(cmd, run_, cwd)
    names = {os.path.basename(t) for t in targets}
    appended = False
    clause = None
    # The base `shellscan._script_path` resolves the targets against when the event names no directory.
    records = shellscan.write_records(cmd, cwd or os.getcwd())
    # A word the walk cannot expand is a possible landing only where the run writes at all: a redirect target (`word_index` None) or a word of a run with a write the tables name. A word of a command they do not list (`[[ -z "${X:-}" ]]`) is not one, and a redirect writes its own target only (#a2b0b46a: `./rdc.sh repo down $c > $G/d-$c.log; ./rdc.sh ...` read `$c` as a landing for rdc.sh).
    writers = {
        id(rec.run)
        for rec in records
        if rec.how not in _NOT_REWRITES and rec.how != "unknown" and rec.word_index is not None
    }
    open_only = _open_only(cmd)
    for rec in records:
        if not any(rec.run is r for r in earlier) or rec.how in _NOT_REWRITES:
            continue
        if rec.how == "redirect" and rec.word in open_only:
            continue
        if rec.how == "unknown":
            if not rec.word or (rec.word_index is not None and id(rec.run) not in writers):
                continue
            # The pieces between the markers are the literal text, each marker any text (#a43284ad): `$D/other.txt` is `(?:.*/)?.*/other\.txt`, which no `run.sh` matches. A relative word may land under any directory, so the pattern may also end a longer path.
            pattern = _word_pattern(rec.word)
            if not any(
                (re.fullmatch(pattern, t) or re.fullmatch(pattern, os.path.basename(t)))
                and not _installed_program(t, rec, cmd, cwd or os.getcwd())
                for t in targets
            ):
                continue
            clause = clause or _clause(rec.run)
            continue
        if rec.path not in targets or _installed_program(rec.path, rec, cmd, cwd or os.getcwd()):
            continue
        if (
            rec.how in _KNOWN_WRITES
            and written.get(rec.path) is not None
            and (rec.how == "copy" or _known_writer(rec.run, cmd))
        ):
            appended = appended or rec.append or rec.how == "append"
            continue
        clause = clause or _clause(rec.run)
    # An option's attached value is a landing the records leave out (review d55f205c.2): `write_records` reads no `--outfile=$F` or `-o$F` word of a writing run, so a run of what that value names keeps the refusal.
    for prior in earlier:
        if clause or id(prior) not in writers:
            continue
        for word in prior.xargv or prior.argv:
            value = OPTION_VALUE.match(word)
            if value is None:
                continue
            pattern = _word_pattern(os.path.join(prior.cwd or "", value.group(1)))
            typed = _word_pattern(value.group(1))
            if any(re.fullmatch(pattern, t) or re.fullmatch(typed, t) for t in targets):
                clause = _clause(prior)
                break
    if depth:
        return None, appended
    if clause:
        return clause, False
    for prior in earlier:
        text, kind = shellscan.interpreter_program(prior, cmd, cwd)
        if kind == "inline" and text and any(n in text for n in names):
            return _clause(prior), False
        own = shellscan.script_target(prior, cwd, cmd)
        operand = shellscan.script_operand(prior, cmd, cwd)
        # The memory-cap wrapper names the command it launches in its own argv, which is that command's run to judge, not a rewrite of it; a `$L/...` path to it is read with the value the command gives L (#a2b0b46a).
        known = _with_session_values(cmd, _with_assigned_values(prior, operand or ""))
        if (
            own in (None, *targets)
            or _pinned_formatter(prior, cmd, cwd or os.getcwd())  # its writes are records, above
            or _repo_lease_weight(own)
            or _repo_lease_weight(shellscan._script_path(known, prior.cwd, cwd))
        ):
            continue
        # RUNNING A SCRIPT IS NOT WRITING IT (2026-12-17). The earlier run's own script operand is the program it runs, not a path it is handed, so it leaves `words`, once from the typed argv and once from the expanded one (`xargv` repeats it): `python3 .claude/hooks/stop/wl_wake.py X & python3 "$R"/.claude/hooks/stop/wl_wake.py Y` read the first run's operand as a path passed to a writer, since a spelling the hook cannot expand resolves apart from the literal one (`own` is the literal path, `targets` the unexpanded one; `$CLAUDE_PROJECT_DIR` does the same where the hook's environment lacks it). A second copy of the path among its arguments still counts, and the real writes (a redirect, `tee`, a copy, an in-place edit, an inline or stdin program naming the file) are refused above.
        # A WRAPPER BY A PATH THE HOOK CANNOT EXPAND STILL LAUNCHES (#a43284ad, 2026-12-21). With its root in a variable the command fills at run time (`L=$PWD; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L npx tsx t.test.ts > o.txt; grep x o.txt`), `_repo_lease_weight` cannot find the wrapper on disk, so the command it starts, `t.test.ts` included, read as paths handed to a writer and the run of that test as a rewrite of it. The walk already opens that launch by the wrapper's path suffix and judges the launched run on its own, so the launched words leave `words`; the wrapper's own options and root stay. A wrapper whose path the hook can resolve is judged as before: the repository's own is skipped above, and an untracked or edited file of that name keeps its whole argv.
        unknown_wrapper = "$" in known or shellscan._UNRESOLVED in known
        words = []
        for typed in (prior.argv, prior.xargv or ()):
            argv = list(typed)
            start = shellscan._lease_weight_start(prior.name, argv) if unknown_wrapper else None
            if start is not None:
                argv = argv[: start[0]]
            if operand in argv:
                argv.remove(operand)
            words += argv
        if any(os.path.basename(w) in names for w in words if "/" in w or w in names):
            if _reviewed_reader(own, words, names):
                continue
            return _clause(prior), False
    return None, appended


# A CHECKER HANDED A SCRIPT IS NOT ITS WRITER (#97a7d5cc). Every argument of an earlier script run counted as an output, so `python3 .ci/scripts/quality/check_prose_style.py check x.ts && npx tsx x.ts` was refused as a rewrite of x.ts (measured 2026-12-19). A script tracked and unchanged from HEAD is reviewed code, the trust this guard already gives it to run anything unread, so handed the path with no word that asks for a write (WRITE_WORD: an in-place, output or fix option, a write subcommand) it is read as a reader. An untracked or edited program, or one asked to write (`check_prose_style.py reflow --write x.ts`), is still a possible writer, and a redirect, `tee`, a copy or an in-place edit is refused above whatever runs it.
WRITE_WORD = re.compile(
    r"^(?:-[a-zA-Z]*[iwo][a-zA-Z]*|--(?:write|fix|in-?place|inplace|output|out|apply|update|overwrite|save|dest|target)\b.*"
    r"|fix|format|fmt|write|rewrite|reflow|apply|update|regen\w*|generate|gen|sync|bump|migrate|edit|patch|replace)$"
)


def _reviewed_reader(own, words, names):
    """Is the earlier run of the script `own`, handed `words`, a reader of the paths it names: a checker by its name (`check_x.py`, `check-x.ts`) or a script handed only its own path, tracked and unchanged from HEAD, with no word asking it to write? A tracked writer with a positional output is neither (review 4e17e921.1)."""
    name = os.path.basename(own)
    handed = {os.path.basename(w) for w in words} & set(names)
    if not re.match(r"check[-_]", name) and handed != {name}:
        return False
    if any(WRITE_WORD.match(word) for word in words):
        return False
    return _tracked_unchanged(own)


def _with_disk(target, text):
    """The disk's text of `target` with `text` after it: the bytes a script an earlier run appended `text` to holds when it runs. `text` alone for a file that does not exist yet, and None for one the hook cannot read in full (a pipe, a device, past the size cap), which is a rewrite of unknown bytes."""
    try:
        if not os.path.exists(target):
            return text
        if os.path.isfile(target) and os.path.getsize(target) <= shellscan._SCRIPT_MAX:
            with open(target, "rb") as handle:
                return handle.read().decode("utf-8", "replace") + "\n" + text
    except OSError:
        pass
    return None


def _shell_script(run_, cmd, cwd):
    """`(text, kind)` for a shell script run by path, read under the rules `shellscan.interpreter_program` reads an interpreter's script by: what an earlier run of the same command wrote into it, else the file on disk, a tracked and unchanged one exempt. A file that does not exist, and a compiled binary, are `(None, None)`. The phrase is searched before git is asked whether the file is tracked, so a script that does not name it costs no `git status`."""
    if not shellscan.shell_script_operand(run_, cmd, cwd):
        return None, None
    target = shellscan.script_target(run_, cwd, cmd)
    written = shellscan._written_scripts(cmd, run_, cwd)
    if target in written:
        return (written[target], "file") if written[target] is not None else (None, "unjudgeable")
    try:
        # A named pipe or device is not a script, and opening one could block the hook.
        if not os.path.isfile(target):
            return None, None
        with open(target, "rb") as handle:
            if handle.read(4) == b"\x7fELF":
                return None, None
            if os.path.getsize(target) > shellscan._SCRIPT_MAX:
                return (
                    (None, None) if shellscan._tracked_unchanged(target) else (None, "unjudgeable")
                )
            handle.seek(0)
            text = handle.read().decode("utf-8", "replace")
    except OSError:
        return None, None
    if not (_names_phrase(text) or _could_spell(text.lower())) or shellscan._tracked_unchanged(
        target
    ):
        return None, None
    return text, "file"


# A SCRIPT THE HOOK CANNOT READ IN FULL IS REFUSED, NOT PASSED. The readers above judge a script by its text and skip what they cannot open: a shell script or interpreter program larger than `shellscan._SCRIPT_MAX`, one the hook may not read, a directory an interpreter runs (`python3 pkg` runs `pkg/__main__.py`), a zip archive python runs, and a program the shell hands over as a descriptor (`python3 <(...)`, `bash /dev/fd/3 3<x`). Each was allowed (rc 0, 2026-10-15) with `git worktree add` inside. `_unread_reason` names why such a script cannot be read, and the run is refused unless the script is tracked and unchanged from HEAD. A path that does not exist still fails open (the interpreter fails on it), and a compiled program run directly or handed to a shell is not a script: bash refuses an ELF file and one whose first line holds a NUL, and a binary run directly is a program like any on PATH.
DESCRIPTOR_PATH = re.compile(r"^/dev/(?:stdin|fd/\d+)$|^/proc/[^/]+/fd/\d+$")


def _binary(head):
    return head.startswith(b"\x7fELF") or b"\0" in head.split(b"\n", 1)[0]


def _unread_reason(run_, cmd, cwd):
    """Why the script `run_` runs by path cannot be read in full, or None when it can, is a compiled program, does not exist, is what an earlier run of `cmd` writes (judged by that write), or is tracked and unchanged from HEAD."""
    path = shellscan.script_operand(run_, cmd, cwd)
    if not path:
        return None
    # A NUL IN THE PATH FAILS CLOSED (review 0d227c80.1). `os.stat` raises ValueError for it, which escaped this function; the dispatcher counts a crash as no decision, so the run was allowed. Failing open is wrong too: bash cuts a word at its first NUL (`printf '%s|' $'ab\0cd'` prints `ab|`, measured on bash 5.2), so `python3 $'p.py\0x'` runs p.py while the hook would stat a path that names no file. The hook cannot know which file runs, so the run is refused; no script path a person types holds a NUL.
    if "\0" in path:
        return "a path holding a NUL byte"
    if path.startswith(("<(", ">(")):
        return "a process substitution"
    base = run_.name.rsplit("/", 1)[-1]
    if (
        base.startswith(shellscan.INTERPRETER_NAMES)
        and shellscan.program_parse(base, run_.argv)[0] == "remote"
    ):
        # `deno run https://...` fetches its program at run time, so no text of it is here to read.
        return "a remote module"
    if _reads_stdin_operand(run_):
        return None
    target = shellscan.script_target(run_, cwd, cmd)
    if target in shellscan._written_scripts(cmd, run_, cwd):
        return None
    interpreter = run_.name.rsplit("/", 1)[-1].startswith(shellscan.INTERPRETER_NAMES)
    reason = None
    try:
        if DESCRIPTOR_PATH.match(target):
            return "a descriptor the shell supplies"
        mode = os.stat(target).st_mode
        if stat.S_ISDIR(mode):
            # A DIRECTORY PERL IS HANDED RUNS NOTHING (#faca6bd7). Python runs `pkg/__main__.py` and node runs `dir/index.js` (measured, node v24.21.0), but perl stops with `Can't open perl script "/tmp": Is a directory` and rc 25 (measured, perl 5.40.1), so `perl -x /tmp -e 'print 1'`, the pinned hookcases control, is not a script the hook failed to read. Ruby was not measurable here and stays refused.
            perl = run_.name.rsplit("/", 1)[-1].startswith("perl")
            reason = "a directory" if interpreter and not perl else None
        elif not stat.S_ISREG(mode):
            reason = None if os.path.realpath(target) == os.devnull else "not a regular file"
        else:
            with open(target, "rb") as handle:
                head = handle.read(80)
            if interpreter and zipfile.is_zipfile(target):
                reason = "a zip archive"
            elif not interpreter and _binary(head):
                reason = None
            elif os.path.getsize(target) > shellscan._SCRIPT_MAX:
                reason = "larger than the %d bytes the hook reads" % shellscan._SCRIPT_MAX
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        reason = "unreadable (%s)" % (getattr(exc, "strerror", None) or type(exc).__name__)
    if reason is None or _tracked_unchanged(target):
        return None
    return reason


def _tracked_unchanged(target):
    """`shellscan._tracked_unchanged`, False when the file cannot be asked about."""
    try:
        return shellscan._tracked_unchanged(target)
    except (OSError, ValueError):
        return False


def _reads_stdin_operand(run_):
    """Is `run_` an interpreter whose script operand is its own stdin (`_stdin_path`)? Its program is the text `interpreter_programs` hands `_program_verdict`, so the by-path readers skip it."""
    if not run_.name.rsplit("/", 1)[-1].startswith(shellscan.INTERPRETER_NAMES):
        return False
    kind, value = shellscan.program_parse(run_.name.rsplit("/", 1)[-1], run_.argv)
    if kind != "file" or not _stdin_path(value):
        return False
    # Both readers must agree: the operand is skipped only when `interpreter_programs` reads this run's stdin as its program.
    program = _program_of(run_.name, list(run_.argv))
    return program is not None and program[1] == "stdin"


def _stdin_file(target):
    """`(reason, text)` for a file a stdin program is read from: `reason` names why it cannot be read in full (as `_unread_reason` does), `text` is its content, and both are None for a file that does not exist, a directory (nothing is read from it), and /dev/null."""
    if DESCRIPTOR_PATH.match(target):
        return "a descriptor the shell supplies", None
    try:
        mode = os.stat(target).st_mode
        if stat.S_ISDIR(mode):
            return None, None
        if not stat.S_ISREG(mode):
            if os.path.realpath(target) == os.devnull:
                return None, None
            return "not a regular file", None
        if os.path.getsize(target) > shellscan._SCRIPT_MAX:
            return "larger than the %d bytes the hook reads" % shellscan._SCRIPT_MAX, None
        with open(target, "rb") as handle:
            return None, handle.read().decode("utf-8", "replace")
    except FileNotFoundError:
        return None, None
    except (OSError, ValueError) as exc:
        return "unreadable (%s)" % (getattr(exc, "strerror", None) or type(exc).__name__), None


def _redirect_verdict(family, word, cmd, cwd, depth):
    """The arm a file fed to a stdin program trips (a "file" source `interpreter_programs` hands back), read under the rules a script run by path is read by: what an earlier run of `cmd` writes into it, and the file on disk, are both judged as `_file_verdict` judges a script; one that cannot be read in full is "unread"; a tracked file unchanged from HEAD is reviewed code and passes; one that does not exist fails open. A relative word is resolved in every directory a run of `cmd` executes in, the over-reading direction, because the walk that finds the redirect does not follow `cd`."""
    if "\0" in word or word.startswith(("<(", ">(")):
        return "unread"
    if _stdin_path(word):
        # The shell's own stdin: no file the hook can name, the same as no redirect at all.
        return None
    written = shellscan._written_scripts(cmd, None, cwd)
    dirs = {None} | {run_.cwd for run_ in shellscan.every_run(cmd)}
    for run_cwd in sorted(dirs, key=lambda d: d or ""):
        target = shellscan._script_path(word, run_cwd, cwd)
        # A file the same command rewrites with bytes the walk cannot read is refused whatever the command's words (#30cffe10, `_earlier_rewrite`).
        clause, appended = _earlier_rewrite(None, [target], cmd, cwd, depth)
        if clause:
            return "rewritten:" + clause
        if target in written and word not in _open_only(cmd):
            text = written[target]
            if text is not None and appended:
                text = _with_disk(target, text)
            if text is None:
                if not depth:
                    return "rewritten:" + word
                if _spells_invocation(cmd, lease=True):
                    return "unjudgeable"
            else:
                verdict = _file_verdict(family, text, depth + 1)
                if verdict:
                    return verdict
        reason, text = _stdin_file(target)
        verdict = "unread" if reason else (_file_verdict(family, text, depth + 1) if text else None)
        if verdict and not _tracked_unchanged(target):
            return verdict
    return None


# A string handed to one of these is Python, judged as a program one level down.
EVALUATORS = ("eval", "exec", "compile")
# The words a string fills an unknown piece of a built string with: a concatenation, an f-string or a format whose known text names `worktree` is judged as if the unknown part completed the phrase.
FILLS = ("add", "worktree", "worktree add")
PLACEHOLDER = re.compile(r"%[-#0 +]*\d*(?:\.\d+)?[sdirfx]|\{[^{}]*\}|\$\{[^{}]*\}|#\{[^{}]*\}")
UNKNOWN = "\0"


def _callee(node):
    func = node.func
    if isinstance(func, ast.Attribute):
        return func.attr
    return func.id if isinstance(func, ast.Name) else ""


FOLDS = (ast.BinOp, ast.JoinedStr, ast.Call)


def _pieces(node):
    """A string expression as its pieces, a part the text does not hold read as None: a concatenation, an f-string, `%` and `.format` (whose placeholders `_filled` reads as unknown), and `sep.join([...])`."""
    value = _const_str(node)
    if value is not None:
        return [value]
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        return _pieces(node.left) + _pieces(node.right)
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Mod):
        return _pieces(node.left)
    if isinstance(node, ast.JoinedStr):
        out: list[str | None] = []
        for part in node.values:
            out.extend(_pieces(part.value if isinstance(part, ast.FormattedValue) else part))
        return out
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
        if node.func.attr == "format":
            return _pieces(node.func.value)
        sep = _const_str(node.func.value)
        if (
            node.func.attr == "join"
            and sep is not None
            and node.args
            and isinstance(node.args[0], (ast.List, ast.Tuple))
        ):
            out = []
            for pos, elt in enumerate(node.args[0].elts):
                if pos:
                    out.append(sep)
                out.extend(_pieces(elt))
            return out
    return [None]


def _lease_verb_slot(text):
    """Does a lease path in built `text` leave an unknown piece where a verb can stand? That licenses `_filled` though the file names `worktree` nowhere else.

    A piece standing as a word of its own outside the path, before or after it, is a command aimed at a lease whose verb is unknown (`'git -C .claude/worktrees/x ' + v + ' add'`, e59de231.1). So is a piece that ENDS the path glued to a character other than its separator (`'git -C .claude/worktrees/x' + v + ' add f'`, 8ca1d8ca.1): `v = " worktree"` closes the path and spells the verb, a hole the round-2 reading admitted as path text. A lease-name prefix is no exemption (`'.claude/worktrees/agent-' + name + ' add f'`, b66f5eee.1): `name = "x worktree"` spells the same verb. A piece after the separator (`'.claude/worktrees/' + name`) is the next component, and a piece followed by more of the path (`.claude/worktrees/agent-{x}/f`) is inside it; both are path text and license nothing (#7d3a5939). A piece after the separator can still carry a space at run time, as can `'git ' + v` with no lease path at all: no static reading tells those from the legitimate builders, and the guard admits them by design.
    """
    if UNKNOWN in LEASE_ROOT_TEXT.sub(" ", text):
        return True
    for m in LEASE_ROOT_TEXT.finditer(text):
        head = m.group(0).rstrip(UNKNOWN)
        if head != m.group(0) and not head.endswith("/"):
            return True
    return False


def _filled(text, mentions):
    """The commands a built string can spell: its known text, and with each unknown piece or placeholder filled from FILLS when the file names `worktree` anywhere (`mentions`)."""
    text = PLACEHOLDER.sub(UNKNOWN, text)
    if UNKNOWN not in text:
        return [text]
    if not mentions and LEASE_ROOT_TEXT.search(text):
        mentions = _lease_verb_slot(text)
    if not mentions:
        return [text.replace(UNKNOWN, " ")]
    return [text.replace(UNKNOWN, " %s " % fill) for fill in FILLS]


def _python_folds(tree, mentions):
    """Every outermost built string in the file, as the commands `_filled` reads it to spell. `mentions` is whether the file names `worktree` at all; a built string is filled only then."""
    inner: set[int] = set()
    out: list[str] = []
    for node in ast.walk(tree):
        if not isinstance(node, FOLDS) or id(node) in inner:
            continue
        pieces = _pieces(node)
        if pieces == [None]:
            continue
        for child in ast.walk(node):
            if child is not node and isinstance(child, FOLDS):
                inner.add(id(child))
        out.extend(_filled("".join(UNKNOWN if p is None else p for p in pieces), mentions))
    return out


def _filled_sequences(sequences, mentions):
    """An argv list with an element the text does not hold, filled from FILLS when the file names `worktree`: `["git", "worktree", verb]` with `verb` bound by a loop."""
    for seq in sequences:
        yield seq
        # An element that is a lease path licenses the fill for its own argv, as `_filled` does for a string (e59de231.1).
        leased = any(e is not None and LEASE_ROOT_TEXT.search(e) for e in seq)
        if (mentions or leased) and None in seq:
            for fill in FILLS:
                yield [fill if e is None else e for e in seq]


# A LEASE PATH IS NOT A MENTION OF THE VERB (#7d3a5939). `.claude/worktrees/agent-x/f` holds the substring `worktree`, and that alone licensed `_filled` to complete any unknown piece of the program with `add`/`worktree`: `subprocess.run(['git','-C',d,'add','f'])` plus a print of a lease path was refused as `git worktree add`, with no worktree verb anywhere. The lease root is dropped before the reading; a bare `worktree` word, `worktree.py` and `alias.wt=worktree` are untouched, and a path that is the verb's own operand (`git worktree add .claude/worktrees/x`) still names the word `worktree` outside the path.
LEASE_ROOT_TEXT = re.compile(r"\.claude/worktrees(?![\w-])(?:/[^\s'\"`]*)?")


# A FLAG, A CONFIG KEY OR A LONGER WORD IS NOT THE SUBCOMMAND (#e1f04bb8). Measured 2026-12-08: running a lease's test-block_destructive_git_restore.py was refused as `git worktree add`, with no worktree verb in the file. Its strings `"git restore --staged --worktree ."`, `"... -c core.worktree=%s ..."` and `"rediacc-worktrees"` each held the substring, and that licensed `_filled_sequences` to fill the unknown `*argv` of its helper `["git", "-C", cwd, *argv]` with `worktree add`. So a mention is `worktree` standing as a word git can read as its subcommand: not after a word character or a `.` (`core.worktree`, `x_worktree`), not as a flag (`--worktree`, `-worktree`), not followed by a word character or `-` (`worktrees`, `worktree-x`). A bare `worktree` word, `"worktree"`, `alias.wt=worktree` and `GIT_CONFIG_VALUE_0=worktree` still are. A source escape is DECODED to the character it spells first (`_decode_escape`, reviews a6d0a620.1 and 8611c2f1.1/.2), so `"git\tworktree\tadd"` and `"\x77orktree"` still name it while `"core\x2eworktree"` reads as the config key it spells; an escape reads exactly as the character it spells, so `"x\x2dworktree"` names it as `"x-worktree"` does. An escaped backslash is decoded as one, so `"\\x77orktree"` is a literal backslash before `x77orktree` and names nothing.
SUBCOMMAND_WORD = re.compile(r"(?<![\w.])(?<!--)(?<![\s'\"`]-)worktree(?![\w-])")
# ANOTHER TOOL'S SUBCOMMAND IS NOT GIT'S (#3e6de535). Measured 2026-12-08: an edited scripts/ci-runner/path-trace.ts refused `npx tsx scripts/ci-runner/path-trace.ts --selftest` (rc 2) with no worktree verb in the file. Its message template "re-trace in a lease (./run.sh worktree lease)" was its only `worktree` outside a comment, and it licensed `_filled` to fill the `${fx}` holes of its traced command `git init -q ${fx} && git -C ${fx} ...` with `worktree add`. So a `worktree` that `run.sh` precedes and a plain lowercase word follows in the same text (`./run.sh worktree lease`, `run.sh worktree gc`), a word that is not a git worktree subcommand, names the run.sh verb group, not git's, and is dropped from the mention reading. Nothing else is: `"worktree"`, `"git worktree " + verb`, `worktree ${verb}`, `run.sh worktree ${verb}`, an alias or config value, and a `worktree` no `run.sh` precedes still license the fill, unless the comment or prose reading drops it first.
GIT_WORKTREE_SUBCOMMANDS = (
    "add",
    "create",
    "list",
    "lock",
    "move",
    "prune",
    "remove",
    "repair",
    "unlock",
)
OTHER_TOOL_SUBCOMMAND = re.compile(
    r"(?<![\w.-])run\.sh[ \t]+worktree[ \t]+(?!(?:%s)(?![\w-]))[a-z][a-z0-9-]*(?![\w$])"
    % "|".join(GIT_WORKTREE_SUBCOMMANDS)
)


def _mentions_worktree(text):
    """Does `text` name `worktree` as a word that can be git's subcommand (`SUBCOMMAND_WORD`), outside a lease path (`.claude/worktrees[/...]`) and outside another tool's subcommand (`OTHER_TOOL_SUBCOMMAND`)?"""
    bare = " " + SOURCE_ESCAPE.sub(_decode_escape, LEASE_ROOT_TEXT.sub(" ", text))
    bare = OTHER_TOOL_SUBCOMMAND.sub(" ", bare)
    return bool(SUBCOMMAND_WORD.search(bare))


ESCAPED_SPACE = re.compile(r"\\[nrt]")


def _prose_mention(tok):
    """Is `tok` a whole string literal that reads as a sentence (`_prose_literal`) with no placeholder a format could fill? Such a literal runs nothing, so it licenses no argv fill (#29754962).

    An edited test-block_unverified_push.py was refused at rc 2 (measured 2026-11-17): its case labels ("an uncommitted worktree edit that DROPS an entry ...") were its only `worktree` outside a comment, and they licensed `_filled_sequences` to fill the unknown first argument of `g(work, "add", "-A")` with the verb. A literal that can be a piece of the command line still licenses it: a bare `"worktree"` argv word (one word), `"git worktree "` (git), one holding `add` or another judged verb, `=`, a shell mark, or a `%s`/`{}` hole. An f-string's text piece is not judged here: it sits beside a hole by construction. Nor is a literal of fewer than three words, whitespace-separated or joined by an escaped `\\n`, `\\r` or `\\t` (each counts as a break): `_prose_literal` counts alphanumeric runs, so a path (`.claude/worktrees/agent-x/f`, `/srv/worktree/x`) would read as a sentence. An escaped command (`"git\\tworktree\\tadd"`) reaches `_prose_literal` and is still no sentence, since it holds `git` and a judged verb.
    """
    if tok.type != tokenize.STRING or PLACEHOLDER.search(tok.string):
        return False
    # An escaped whitespace (`\n`, `\t`) spells a word break in source, so it counts as one (review be545676.2).
    text = ESCAPED_SPACE.sub(" ", tok.string)
    return len(text.split()) >= 3 and _prose_literal(text)


def _code_mentions(code):
    """Does Python `code` name `worktree` outside a comment and outside a prose string (a string that can be a command piece, a name, an attribute)? A comment runs nothing, so it does not license filling an unknown argv element with the verb (#a904d9f4: `# ... worktree ...` above `g(root, "add", "-A")` filled `["git", *args]` into `git worktree add`), and neither does a sentence in a string (`_prose_mention`, #29754962). Code that does not tokenize reads as naming it, the over-reading direction."""
    if not _mentions_worktree(code):
        return False
    # A file name is masked inside a string only: a Python NAME or attribute spelled like one (`worktree.lock(...)`, `worktree.log`) is still a mention of the module (review 599bc50b.2).
    try:
        return any(
            _mentions_worktree(
                tok.string if tok.type == tokenize.NAME else _mask_file_names(tok.string)
            )
            for tok in tokenize.generate_tokens(io.StringIO(code).readline)
            if tok.type != tokenize.COMMENT and not _prose_mention(tok)
        )
    except (tokenize.TokenError, SyntaxError, ValueError):
        return True


# A PROGRAM THAT CANNOT LAUNCH ANYTHING RUNS NO PATH IT NAMES (#97a7d5cc). Each string of a program is read as a command line, so a path string is a script run by path, and `python3 -c "import ast;ast.parse(open('<f>').read())"` and a heredoc rewriting `<f>` were refused while `<f>` was a dirty file whose name and text spell the phrase (measured 2026-12-19 on this guard's own suite). A string runs only through a launcher in the program or through the program's output, so a program typed at the prompt (`_program_verdict` depth 0) whose output no command reads (`_output_read`) and that names no launcher has its strings judged by `_direct_verdict` alone: a string spelling the verb is still refused, a path is not run.
# A LAUNCHER IS READ WIDE, as the stdin evaluator list is (`_EVALUATOR`): any of its words, the process starters it does not name (`posix_spawn`, `fork`, asyncio's `create_subprocess_*`, the `help` pager, `breakpointhook`), and any import outside PY_INERT_MODULES or JS_INERT_MODULES, since a module the hook does not read may run what it is handed. OUT OF REACH, stated: a launcher spelled from pieces this text does not hold, the edge every built string sits on.
PY_LAUNCHERS = re.compile(
    r"\b(?:posix_spawn\w*|create_subprocess_\w+|startfile|fork\w*|help|pydoc|breakpointhook)\b"
)
PY_INERT_MODULES = frozenset(
    ("ast", "json", "re", "pathlib", "os", "sys", "io", "textwrap", "collections", "itertools", "functools",
     "string", "math", "hashlib", "base64", "difflib", "tokenize", "token", "keyword", "datetime", "time",
     "glob", "fnmatch", "shlex", "tempfile", "shutil", "csv", "unicodedata", "pprint", "enum", "dataclasses",
     "typing", "statistics", "random", "struct", "binascii", "zlib", "gzip", "bz2", "lzma", "codecs", "html",
     "copy", "heapq", "bisect", "decimal", "fractions", "stat", "errno", "tomllib", "configparser", "linecache")
)  # fmt: skip
JS_LAUNCHERS = re.compile(
    r"\bprocess\s*(?:\[|\.\s*(?:binding|_linkedBinding|dlopen|mainModule)\b)|\bdlopen\b"
    r"|\bmodule\s*\.\s*(?:constructor|require)\b|\brequire\s*\.\s*(?:main|cache)\b"
)
JS_MODULE = re.compile(
    r"""\b(?:require|import)\s*\(\s*(['"`])([^'"`]*)\1|\bfrom\s*(['"])([^'"]*)\3|\bimport\s*(['"])([^'"]*)\5"""
)
JS_INERT_MODULES = frozenset(
    ("fs", "fs/promises", "path", "os", "util", "url", "assert", "buffer", "events", "string_decoder",
     "readline", "zlib", "crypto", "querystring")
)  # fmt: skip


def _python_launches(tree, code):
    """Can the Python program `code` (parsed as `tree`) start a process or run text as code? Errs towards yes."""
    view = _python_code_view(code)
    if (
        _EVALUATOR["python"].search(view)
        or PY_LAUNCHERS.search(view)
        or _PY_MODULE_REACH.search(code)
    ):
        return True
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            names = [alias.name for alias in node.names]
        elif isinstance(node, ast.ImportFrom):
            if node.level:
                return True
            names = [node.module or ""]
        else:
            continue
        if any(name.split(".")[0] not in PY_INERT_MODULES for name in names):
            return True
    return False


def _js_launches(code):
    """Can the JS-family program `code` start a process or run text as code? Errs towards yes."""
    if _EVALUATOR["js"].search(code) or JS_LAUNCHERS.search(code):
        return True
    for m in JS_MODULE.finditer(code):
        name = m.group(2) if m.group(2) is not None else (m.group(4) or m.group(6) or "")
        if name.removeprefix("node:") not in JS_INERT_MODULES:
            return True
    return False


def _python_verdict(code, depth, free=False):
    """The arm a Python program text trips, or None. Python that does not parse runs nothing, but this module's own reading of a shell word may differ from bash's, so it falls back to the regex reading rather than to an allow. `free`: no command reads the program's output, so with no launcher its strings run nothing (`_python_launches`)."""
    try:
        tree = ast.parse(code)
        mentions = _code_mentions(code)
        folds = _python_folds(tree, mentions)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        # fa5d11be.3: a program nested past the parser's recursion limit, or too large for it, is read like Python that does not parse: by the regex reading, which neither recurses nor allocates a tree. Not fail-open (its literals and argv shapes are still judged) and not a blanket refusal (a deep data structure is not a worktree add).
        return _text_verdict(code, depth)
    strings = []
    for node in ast.walk(tree):
        value = _const_str(node)
        if value is not None:
            strings.append(value)
    sequences = list(_sequences(tree))
    called = set()
    programs = not free or _python_launches(tree, code)
    for value in dict.fromkeys(strings + folds):
        verdict = shell_verdict(value, depth, programs)
        if verdict:
            return verdict
    # A string handed to eval, exec or compile is Python, not shell: judged as a program one level down.
    for node in ast.walk(tree):
        if isinstance(node, ast.Call) and _callee(node) in EVALUATORS and node.args:
            program = _const_str(node.args[0])
            if program is not None and depth < MAX_PROGRAM_DEPTH:
                verdict = _python_verdict(program, depth + 1)
                if verdict:
                    return verdict
    for seq in _filled_sequences(sequences, mentions):
        if _adjacent(seq, "worktree", "add"):
            return "git"
        if any(e is not None for e in seq) and len(seq) > 1:
            verdict = shell_verdict(_joined(seq), depth, programs)
            if verdict:
                return verdict
    modules = set(strings)
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            modules.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module:
            modules.add(node.module)
            modules.update("%s.%s" % (node.module, alias.name) for alias in node.names)
        elif isinstance(node, ast.Call):
            called.add(_callee(node))
    port = any(m == PORT_TARGETS[0] or m.startswith(PORT_TARGETS[0] + ".") for m in modules)
    if port and (
        "cmd_create" in called
        or "cmd_create" in strings
        or any("create" in seq for seq in sequences)
    ):
        return "port"
    package = any(m == "rediacc_ci" or m.startswith("rediacc_ci.") for m in modules)
    if package and any(_adjacent(seq, "worktree", "create") for seq in sequences):
        return "port"
    return None


# A literal that is one piece of a built string: a concatenation operator (`+`, perl `.`, `<<`, `.concat(`) beside it, or an interpolation inside it.
TEXT_JOIN_AFTER = re.compile(r"\s*(?:\+|\.(?![\w.])|<<|\.concat\b)")
TEXT_JOIN_BEFORE = re.compile(r"(?:\+|(?<![\w.])\.|<<)\s*$")
TEXT_INTERPOLATION = re.compile(r"\$\{[^{}]*\}|#\{[^{}]*\}|[$@]\w+")


def _text_literals(code, mentions=None):
    """Every literal the regex reading finds, a built one also as the commands `_filled` reads it to spell. `mentions` says whether the code names `worktree` outside a comment, the license to fill an unknown piece with the verb; None reads the raw text, comments included."""
    if mentions is None:
        mentions = _mentions_worktree(code)
    for m in itertools.chain(LITERAL.finditer(code), QUOTE_LIKE.finditer(code)):
        literal = " ".join(next(g for g in m.groups() if g is not None).split())
        yield literal
        built = TEXT_INTERPOLATION.sub(UNKNOWN, literal)
        if UNKNOWN in built:
            yield from _filled(built, mentions)
        # A literal holding a lease path, joined to a piece after it, is read with that piece as `_filled` reads a built string, so the regex reading licenses a verb slot beside a lease path as the `ast` reading does (8ca1d8ca.1).
        if (mentions or LEASE_ROOT_TEXT.search(built)) and TEXT_JOIN_AFTER.match(code, m.end()):
            yield from _filled(built + UNKNOWN, mentions)
        if mentions and TEXT_JOIN_BEFORE.search(code[max(0, m.start() - 16) : m.start()]):
            yield from _filled(UNKNOWN + built, mentions)


def _text_verdict(code, depth, mentions=None, programs=True):
    """The arm a program text trips, read by regex: for a node/perl/ruby program, and for Python that `ast` cannot parse. `mentions` is `_text_literals`'s; `programs` False judges each literal by `_direct_verdict` alone (a program that launches nothing, `_js_launches`)."""
    for literal in _text_literals(code, mentions):
        verdict = shell_verdict(literal, depth, programs)
        if verdict:
            return verdict
    if ARGV_WORKTREE_ADD.search(code):
        return "git"
    if TEXT_PORT.search(code) and TEXT_PORT_CREATE.search(code):
        return "port"
    if "rediacc_ci" in code and ARGV_WORKTREE_CREATE.search(code):
        return "port"
    if LEASE_DIR in code and ARGV_LEASE_VERB.search(code):
        return "lease"
    return None


def _direct_verdict(cmd, base=None):
    """The arm that refuses `cmd` as the shell reads it, before any program text is opened: "git", "run.sh", "port", "lease", or None. `base`, the event's `cwd`, is given only for the command typed at the prompt, so the git arm admits a scratch repository there (`_foreign_adds`) and nowhere inside a program."""
    scan = shellscan._command_substitution(shellscan.scan_target(cmd))
    if (hookio.grep_q(WORKTREE_ADD, scan) or runs_worktree_add(cmd)) and not (
        base and _foreign_adds(cmd, scan, base)
    ):
        return "git"
    if hookio.grep_q(RUN_SH_CREATE, scan):
        return "run.sh"
    if runs_port_create(cmd):
        return "port"
    if runs_lease_verb(cmd):
        return "lease"
    return None


def _code_verdict(family, code, depth, free=False):
    """The arm the program `code` of `family` trips. `free`: a program typed at the prompt whose output no command reads (#97a7d5cc, `_output_read`)."""
    if family == "python":
        return _python_verdict(code, depth, free)
    if family == "shell":
        # `bun exec "<command line>"` runs its operand through Bun's shell, and a program fed to an evaluator on stdin may be one too: either is read as a command line.
        return shell_verdict(code, depth)
    if family in SLASH_FAMILIES:
        # A comment does not license filling a built string's hole with the verb, as `_code_mentions` reads it for Python (#1ecd3fec: check-deps.ts's comment `worktree` filled a `${name}` hole into `worktree add`).
        return _text_verdict(
            code,
            depth,
            _mentions_worktree(_slash_code_text(_mask_file_names(code))),
            not free or _js_launches(code),
        )
    return _text_verdict(code, depth)


# A COMMENT RUNS NOTHING, AND IT IS ALL THE NARROWING DROPS (#a904d9f4, design review of dd6898eb0). Adjacency alone let a script keep the two words apart and still run the verb: a shell wrapper `wt(){ git worktree "$@"; }; wt add p`, an alias `git -c alias.wt=worktree wt add p`, the `GIT_CONFIG_KEY_0=alias.wt` form, a JS verb helper. So a script is still refused for naming the phrase ANYWHERE in its code, and only its comments are dropped first.
# A COMMENT MARKER INSIDE A STRING IS NOT A COMMENT (review ba934aef.1). A quote-blind strip of `#...` after whitespace turned `echo " #"; git -c alias.wt=worktree wt add /p` into `echo "`, and the script was admitted; the JS `//` and `/* */` strip and the perl/ruby `#` strip lost code inside a string literal the same way. So comments are found by a scanner that tracks the quoting, and ANY construct the scanner does not model exactly returns the raw text: a parse that loses its place inside a string can only over-read (refuse), never strip code.
# Python drops tokenize's COMMENT tokens (exact). A shell script (`_shell_code_text`) models `'...'`, `"..."`, backslash escapes and `#` at a word start after an unescaped space or tab; command and parameter substitution, backquotes, `$'...'`, arithmetic and heredocs keep the raw text. A JS-family script (`_slash_code_text`) models `'...'`, `"..."`, template literals with nested `${...}`, regex literals and the two comment forms; a `<` that may open JSX, a string or regex that meets a bare newline, and anything left open at the end keep the raw text. Perl and ruby (`q{}`, `qw()`, `%w[]`, `m#..#`, regex literals, heredocs) have no exact cheap reading, so their raw text is read, comments included: the over-reading direction, paid only by an untracked or edited script.
SLASH_FAMILIES = ("node", "deno", "bun", "tsx")
# ECMAScript LineTerminator: LF, CR, LINE SEPARATOR, PARAGRAPH SEPARATOR.
JS_LINE_TERMINATORS = "\n\r\u2028\u2029"


def _shell_code_text(text):
    """A shell script's text with its `#` comments removed, or the raw text when it holds a construct this scanner does not read exactly."""
    out: list[str] = []
    i, n = 0, len(text)
    boundary = True  # at a line start or after an unescaped space or tab, outside quotes
    while i < n:
        c = text[i]
        if c == "#" and boundary:
            while i < n and text[i] != "\n":
                i += 1
            continue
        if c == "\\":
            if i + 1 >= n:
                return text
            out.append(text[i : i + 2])
            i += 2
            boundary = False
            continue
        if c == "'":
            end = text.find("'", i + 1)
            if end < 0:
                return text
            out.append(text[i : end + 1])
            i = end + 1
            boundary = False
            continue
        if c == '"':
            j = i + 1
            while j < n and text[j] != '"':
                if text[j] == "\\":
                    j += 2
                    continue
                if text[j] == "`" or (text[j] == "$" and text[j + 1 : j + 2] in ("(", "{", "[")):
                    return text
                j += 1
            if j >= n:
                return text
            out.append(text[i : j + 1])
            i = j + 1
            boundary = False
            continue
        if c == "`" or text.startswith("<<", i) or text.startswith("((", i):
            return text
        if c == "$" and text[i + 1 : i + 2] in ("(", "{", "[", "'", '"'):
            return text
        out.append(c)
        boundary = c in " \t\n"
        i += 1
    return "".join(out)


# EVERY REAL TYPESCRIPT FILE KEPT ITS COMMENTS (#1ecd3fec). The first cut of the JS scanner returned the raw text at the first backtick or `/`, and a real script holds both (a template literal, a regex, a division), so for node/tsx the comment drop above never happened: an edited scripts/gates/check-deps.ts, whose only `worktree` is the prose "see CLAUDE.md's worktree warning" in a comment and whose code calls `.add(`, was refused as naming the phrase (measured 2026-11-07, `npx tsx scripts/gates/check-deps.ts --selftest`, rc 2; rc 0 with the file unedited). So the scanner now reads a template literal (its `${...}` holes as code, nested), and a regex literal by the token before it, and keeps both in the code it returns.
# A `/` WHOSE MEANING THE TOKEN BEFORE IT DOES NOT SETTLE (after `)`, `}`, `++` or `--`: `(a) / 2` is division, `if (a) /re/.test(s)` a regex) is read BOTH ways, and the code either reading leaves is kept, so a misread can only over-read. A `<` that may open JSX in an expression position, a string or regex meeting a bare newline, and anything left open at the end still return the raw text.
SLASH_REGEX_AFTER = frozenset("(,=:[!&|?{};+-*%<>~^")
SLASH_AMBIGUOUS_AFTER = frozenset((")", "}", "++", "--"))
SLASH_KEYWORDS = frozenset(
    (
        "return",
        "typeof",
        "case",
        "do",
        "else",
        "in",
        "of",
        "new",
        "delete",
        "void",
        "throw",
        "instanceof",
        "yield",
        "await",
    )
)
SLASH_WORD = re.compile(r"[A-Za-z0-9_$\x80-\U0010ffff]+")

# A SENTENCE IN A STRING RUNS NOTHING (#90988086). An edited scripts/gen/gen-docs.ts was refused until committed (measured 2026-11-10, `npx tsx` of an untracked copy, rc 2): its only `worktree` in code is the template text "in the index, absent from the worktree:", and `add` sits in unrelated code elsewhere in the file, so the comment-stripped phrase reading saw both. A string literal that reads as prose is dropped from that reading the way a comment is: it holds `worktree` (quotes and backslashes gone, as `_names_phrase` reads it), at least three words, no judged verb word, no `git` and no `alias`, and none of the marks in PROSE_MARKS.
# Every literal an invocation is assembled from keeps at least one of those: a lone `"worktree"` argv word (one word), `"git worktree "` (git), `"-c alias.wt=worktree wt"` (alias, `=`), a shell wrapper (braces, `$`). A literal that is part prose and part piece of a command built at run time (`"the worktree is " + ...` split later) is the built-string edge every reading here already sits on. Shell, perl and ruby scripts keep every literal: there a string is as often a command as a sentence.
PROSE_BAR = frozenset(("git", "alias", *LEASE_INVOCATION_VERBS))
PROSE_MARKS = frozenset("=$`{}();|&<>")


def _prose_literal(content):
    """Does a string literal's content read as a sentence that mentions `worktree` and could not be a piece of a git command line? Such a literal is dropped from the script arm's phrase reading (`_code_text`)."""
    # An escape is read as what it spells before the backslashes go (review a6d0a620.1): `\x61dd` is `add`, a judged verb, never the word `x61dd`.
    bare = PHRASE_NOISE.sub("", SOURCE_ESCAPE.sub(_decode_escape, content)).lower()
    if "worktree" not in bare or PROSE_MARKS & set(bare):
        return False
    words = re.findall(r"[a-z0-9]+", bare)
    return len(words) >= 3 and not PROSE_BAR & set(words)


def _kept_literal(literal, head, tail):
    """`literal` as the JS scanner keeps it: its delimiters alone when the text between them (`head` characters in, `tail` from the end) is prose (`_prose_literal`), else unchanged."""
    if _prose_literal(literal[head : len(literal) - tail]):
        return literal[:head] + literal[len(literal) - tail :]
    return literal


def _slash_scan(text, ambiguous_regex):
    """One reading of a JS-family text with its comments removed, an ambiguous `/` read as a regex when `ambiguous_regex`; None when the text holds a construct this reading does not place exactly."""
    out: list[str] = []
    i, n = 0, len(text)
    # One brace depth per open code frame: the top level, then each `${` hole of a template literal.
    frames = [0]
    prev = ""
    if text.startswith("#!"):
        i = text.find("\n")
        if i < 0:
            return ""

    def expression_start():
        """Does the token before the scan point leave an expression to begin, where `/` opens a regex and `<` may open JSX? An ambiguous token answers `ambiguous_regex`."""
        return (
            prev == ""
            or prev in SLASH_REGEX_AFTER
            or prev in SLASH_KEYWORDS
            or (prev in SLASH_AMBIGUOUS_AFTER and ambiguous_regex)
        )

    def template(at):
        """Read template text from `at`: (index after it, True) at a `${` hole, (index after the closing backtick, False) at its end, None when it never ends."""
        j = at
        while j < n:
            ch = text[j]
            if ch == "\\":
                j += 2
                continue
            if ch == "`":
                return j + 1, False
            if text.startswith("${", j):
                return j + 2, True
            j += 1
        return None

    while i < n:
        c = text[i]
        if c in " \t\r\n":
            out.append(c)
            i += 1
            continue
        if text.startswith("//", i):
            # A JS line comment ends at ANY line terminator, CR and U+2028/U+2029 included (review d4393918.1); stopping at LF alone dropped the code after a bare CR as comment.
            while i < n and text[i] not in JS_LINE_TERMINATORS:
                i += 1
            continue
        if text.startswith("/*", i):
            end = text.find("*/", i + 2)
            if end < 0:
                return None
            out.append(" ")
            i = end + 2
            continue
        if c in "'\"":
            j = i + 1
            while j < n and text[j] != c:
                if text[j] == "\\":
                    j += 2
                    continue
                if text[j] == "\n":
                    return None
                j += 1
            if j >= n:
                return None
            out.append(_kept_literal(text[i : j + 1], 1, 1))
            i = j + 1
            prev = "lit"
            continue
        if c == "`" or (c == "}" and frames[-1] == 0 and len(frames) > 1):
            if c == "}":
                frames.pop()
            read = template(i + 1)
            if read is None:
                return None
            j, hole = read
            out.append(_kept_literal(text[i:j], 1, 2 if hole else 1))
            i = j
            if hole:
                frames.append(0)
                prev = "{"
            else:
                prev = "lit"
            continue
        if c == "/":
            regex = expression_start()
            j, in_class = (i + 1, False) if regex else (n, False)
            while j < n:
                ch = text[j]
                if ch == "\\":
                    j += 2
                    continue
                if ch == "\n":
                    break
                if in_class:
                    in_class = ch != "]"
                elif ch == "[":
                    in_class = True
                elif ch == "/":
                    break
                j += 1
            if j >= n or text[j] != "/":
                # A regex literal cannot meet a newline: an ambiguous `/` with no close on its line is division, the only reading left; one the token before settled as a regex is a construct this reading does not place.
                if regex and prev not in SLASH_AMBIGUOUS_AFTER:
                    return None
                out.append(c)
                i += 1
                prev = c
                continue
            j += 1
            while j < n and text[j].isalpha():
                j += 1
            out.append(text[i:j])
            i = j
            prev = "lit"
            continue
        if c == "<" and re.match(r"[A-Za-z/>!]", text[i + 1 : i + 2]) and expression_start():
            return None
        word = SLASH_WORD.match(text, i)
        if word:
            out.append(word.group(0))
            after_dot = prev == "."
            i = word.end()
            prev = word.group(0) if word.group(0) in SLASH_KEYWORDS and not after_dot else "lit"
            continue
        if c in "+-" and text.startswith(c * 2, i):
            out.append(c * 2)
            i += 2
            prev = c * 2
            continue
        if c == "{":
            frames[-1] += 1
        elif c == "}":
            frames[-1] -= 1
        out.append(c)
        i += 1
        prev = c
    if len(frames) > 1:
        return None
    return "".join(out)


def _slash_code_text(text):
    """A JS-family script's text with its `//` and `/* */` comments removed, or the raw text when it holds a construct this scanner does not read exactly. An ambiguous `/` is read both ways and the code of both readings is kept."""
    as_division = _slash_scan(text, False)
    as_regex = _slash_scan(text, True)
    if as_division is None or as_regex is None:
        return text
    return as_division if as_division == as_regex else as_division + "\n" + as_regex


# The tokens a Python literal's text arrives in: a whole string, and the text pieces of an f-string or t-string (3.12+, 3.14+), whose `{...}` holes are tokens of their own.
PY_LITERAL_TOKENS = frozenset(
    t
    for t in (
        tokenize.STRING,
        getattr(tokenize, "FSTRING_MIDDLE", None),
        getattr(tokenize, "TSTRING_MIDDLE", None),
    )
    if t is not None
)


def _code_text(family, text):
    """`text` with the comments its `family` writes removed, and for Python and the JS family each prose string literal too (`_prose_literal`); the raw text for a family this does not read exactly or a text the family's scanner cannot place."""
    if family == "python":
        try:
            return " ".join(
                '""' if tok.type in PY_LITERAL_TOKENS and _prose_literal(tok.string) else tok.string
                for tok in tokenize.generate_tokens(io.StringIO(text).readline)
                if tok.type != tokenize.COMMENT
            )
        except (tokenize.TokenError, SyntaxError, ValueError):
            return text
    if family == "shell":
        return _shell_code_text(text)
    if family in SLASH_FAMILIES:
        return _slash_code_text(text)
    return text


# A SCRIPT IS REFUSED FOR A GIT INVOCATION, NOT FOR TWO WORDS IN ITS CODE (#3a42fe36). The comment-stripped reading refused a script whose code held `worktree` anywhere and `add` or `create` anywhere, and when a scanner cannot place a construct `_code_text` hands back the raw text, comments included. Measured 2026-12-07: an edited scripts/gen/gen-docs.ts gained a TypeScript generic arrow (`<H extends NamerHit>(hits: H[]) => ...`), the JS scanner gave up at its `<`, and the comment "in the index, gone from the worktree" beside the file's `Set.add` calls refused `npx tsx scripts/gen/gen-docs.ts --selftest` until the edit was committed. So the reading now needs what a run of the verb needs: a `worktree` word within GIT_WINDOW characters of a `git` word (either side, so `GIT_CONFIG_VALUE_0=worktree git wt add` counts), whose next word is not a subcommand that is not this arm's (`list`, `prune`, `repair`, and the lease verbs this arm does not judge). `"git worktree " + verb`, `git -c alias.wt=worktree wt add` and `wt(){ git worktree "$@"; }` all keep it; a sentence naming the tree with no `git` beside it, and `["git", "worktree", "list"]`, do not.
# OUT OF REACH, stated so a green is not read as more: the text arm no longer refuses a script that holds the `git` word more than GIT_WINDOW characters from `worktree` (`G = "git"` at the top, `[G, "-c", "alias.wt=worktree", "wt", "add"]` far below). Such a script is still judged as a `-c` program (`_code_verdict`, which folds a built string), and the adjacent spelling (`_spells_invocation`) is refused wherever it sits.
GIT_WINDOW = 80
GIT_WORD = re.compile(r"(?<![a-z0-9])git(?![a-z0-9])")
WORKTREE_WORD = re.compile(r"(?<![a-z0-9_])worktree(?![a-z0-9_])")
WORKTREE_NEXT = re.compile(r"[^a-z0-9]{0,16}([a-z0-9_]+)")
NOT_THIS_ARM = frozenset({"list", "prune", "repair", "remove", "move", "lock", "unlock"})


# A `worktree` USED AS A NAME IS NOT A GIT SUBCOMMAND (#b1bc0636). A script with `{ worktree: 1 }`, `const worktree = snap()` or `worktree.add(x)` beside a `git` call held both words within GIT_WINDOW and was refused. A word that a `=`, `.`, `(` or a `:` with a value after it (not prose's `worktree:${NC}`) follows, or a `.` after a name precedes (`snap.worktree`), is a property, a variable, a member or a call, never what follows `git` or an alias value (`["git", "worktree", verb]`, `alias.wt=worktree` and `git worktree add` are followed by a separator, a quote or a verb word, all kept).
NAME_USE = re.compile(r"\s*(?:[=.(]|:\s*[a-z0-9_\[{])")
MEMBER_OF = re.compile(r"[\w)\]]\.$")


def _runs_git_phrase(text):
    """Does a script's comment-stripped `text` name the phrase (`_names_phrase`) with a `worktree` word that sits in a git invocation: a `git` word within GIT_WINDOW characters, and no subcommand after it that this arm does not judge?"""
    if not _names_phrase(text):
        return False
    bare = PHRASE_NOISE.sub("", text).lower()
    for word in WORKTREE_WORD.finditer(bare):
        if (
            NAME_USE.match(bare, word.end())
            or MEMBER_OF.search(bare, max(0, word.start() - 2), word.start())
            or not GIT_WORD.search(bare, max(0, word.start() - GIT_WINDOW), word.end() + GIT_WINDOW)
        ):
            continue
        after = WORKTREE_NEXT.match(bare, word.end())
        if after and after.group(1) in NOT_THIS_ARM:
            continue
        return True
    return False


# A PROGRAM RUN BY TSX OR NODE IS NOT A SHELL SCRIPT (#5ab1e0bd). Its string and template literals are data until a process spawn takes them, so a ci-runner file holding the string `<main>/.git/rediacc-worktrees/<lease>.json` and a template quoting a backquoted `kill -TERM` command was refused as a git invocation. For the JS family the phrase reading therefore sees only what a spawn is handed: the argument text of each `exec`/`spawn`/`fork`-family call and each `$` tagged template (`_spawn_text`). A file with no spawn capability at all runs nothing, and its text is judged as empty. A call whose first argument is not a literal (`execSync(cmd)`), an aliased import (`execSync as run`), and a capability word held without a recognisable call (`child_process` read dynamically, `Bun`, `Deno`, `execa`, `zx`) keep the whole text in view, so each of those stays refused as before.
SPAWN_CALL = re.compile(
    r"(?<![\w$])(?:exec|execSync|execFile|execFileSync|spawn|spawnSync|fork|execa|execaSync)\s*\("
)
SPAWN_TAG = re.compile(r"(?<![\w$])\$\s*`")
SPAWN_ALIAS = re.compile(
    r"\b(?:exec|execSync|execFile|execFileSync|spawn|spawnSync|fork)\s*(?:\bas\b|:)\s*[\w$]"
)
SPAWN_CAPABLE = re.compile(
    r"child_process|execa|shelljs|\bzx\b|\bBun\b|\bDeno\b|\bsh\s*`|\bimport\s*\(|\brequire\s*\(\s*[^'\"\s]|\beval\b|\bFunction\s*\("
)
SPAWN_SPAN = 4000
SPAWN_LITERAL = re.compile(r"'(?:[^'\\]|\\.)*'|\"(?:[^\"\\]|\\.)*\"|`(?:[^`\\]|\\.)*`")


def _spawn_text(text):
    """The text a JS-family program hands a process spawn, "" when it holds no spawn capability, or None when the spawns cannot all be read (the whole text stays in view)."""
    if not (SPAWN_CAPABLE.search(text) or SPAWN_CALL.search(text) or SPAWN_TAG.search(text)):
        return ""
    if SPAWN_ALIAS.search(text):
        return None
    parts = []
    for call in SPAWN_CALL.finditer(text):
        start = call.end()
        if not re.match(r"\s*(?:\[|['\"`])", text[start:]):
            return None
        depth, end = 1, start
        while end < len(text) and depth and end - start < SPAWN_SPAN:
            # A parenthesis inside a literal is the literal's text, not the call's close (review ba252d36.1: `spawnSync("sh", ["-c", ") ; git ..."])` kept only the text before it in view).
            if text[end] in "'\"`":
                lit = SPAWN_LITERAL.match(text, end)
                if lit is None:
                    return None
                end = lit.end()
                continue
            depth += {"(": 1, ")": -1}.get(text[end], 0)
            end += 1
        if depth:
            return None
        region = text[start:end]
        # A bare name or a `${` hole in the arguments builds the command from something this reading cannot see (`execFileSync("git", [..., verb, ...])`).
        if "${" in region or re.search(r"[\w$]", SPAWN_LITERAL.sub("", region)):
            return None
        parts.append(region)
    for tag in SPAWN_TAG.finditer(text):
        end = text.find("`", tag.end())
        if end < 0:
            return None
        parts.append(text[tag.end() : end])
    if not parts:
        return None
    return "\n".join(parts)


def _file_verdict(family, text, depth):
    """The arm a script run by path trips: "script" when its text spells the invocation (`_spells_invocation`) or names the phrase in a git invocation outside a comment (`_runs_git_phrase` of `_code_text`), else what the same text trips as a `-c` program (a built string folded, an implicit concatenation `ast` joins, the port's `cmd_create`), or for a shell script as a command line."""
    if family in SLASH_FAMILIES:
        scoped = _spawn_text(_code_text(family, text))
        if scoped is not None:
            text = scoped
    masked = _mask_file_names(text)
    if _spells_invocation(masked) or _runs_git_phrase(_code_text(family, masked)):
        return "script"
    # A JS literal's escape spells its character (review a6d0a620.1): `execSync("git worktree \x61dd x")` runs the verb, so both readings are made again on the decoded text.
    if family in SLASH_FAMILIES and SOURCE_ESCAPE.search(masked):
        decoded = SOURCE_ESCAPE.sub(_decode_escape, _code_text(family, masked))
        if _spells_invocation(SOURCE_ESCAPE.sub(_decode_escape, masked)) or _runs_git_phrase(
            decoded
        ):
            return "script"
    if family == "shell":
        return shell_verdict(text, depth)
    return _code_verdict(family, text, depth)


def _program_verdict(cmd, depth, cwd=None):
    """The arm a program `cmd` hands an interpreter trips, to MAX_PROGRAM_DEPTH programs deep: the texts `interpreter_programs` finds in the command line, the files and unread producers a stdin program is read from, then every script it runs BY PATH (`_script_verdict`). An unread producer is the verdict "unread:<producer>", which `run` names in the refusal."""
    if depth >= MAX_PROGRAM_DEPTH:
        return None
    files: list[tuple[str, str, str]] = []
    captured: set[str] = set()
    for family, code in interpreter_programs(cmd, files=files, captured=captured):
        verdict = _code_verdict(family, code, depth + 1, not depth and code not in captured)
        if verdict:
            return verdict
    for family, kind, value in files:
        if kind == "unread":
            return "unread:" + value
        verdict = _redirect_verdict(family, value, cmd, cwd, depth)
        if verdict:
            return verdict
    return _script_verdict(cmd, depth, cwd)


# A SCRIPT RUN BY PATH IS A PROGRAM TOO (#78afdc0b). `interpreter_programs` reads only what the command line itself holds (`-c`, `-e`, a heredoc, a here-string, a pipe), so `python3 scratch/wt.py` whose file runs `git worktree add` was allowed (rc 0, 2026-10-14) while the same text as `python3 - <<EOF` was refused. `shellscan.interpreter_program` is the reading the shell-write guards share: what an earlier run of the same command wrote into the script, else the file on disk;
# a script tracked and unchanged from HEAD is reviewed code and is not read, and one that does not exist fails open. A shell script run by path (`bash x.sh`, `source x.sh`, `./x.sh`) is read by `_shell_script` under the same rules. A script on disk that cannot be read in full (`_unread_reason`: past its size cap, unreadable, a directory, a zip, a descriptor) is refused whatever the command line says, unless tracked and unchanged. An "unjudgeable" script written by the same command from a source the walk cannot read (`cp a.py b.py && python3 b.py`) is refused when the command itself could spell the banned verb, the pre-filter `shell_verdict` applies inside a program.
# `shellscan.PROGRAM_PREFILTER` admits an interpreter word or a path word; a shell reading a script named without a slash (`bash x.sh`, `source x.sh`) is neither.
SHELL_SCRIPT_PREFILTER = re.compile(r"\b(?:sh|bash|dash|zsh|ash|ksh|source)\b|(?:^|[\s;&|(`])\.\s")


def _with_assigned_values(run_, word):
    """`word` with each `$NAME` or `${NAME}` the walk knows a literal value for at this run put back. A value holding shellscan's NUL-marked sentinel is unknown, so its `$` stays."""

    def value(match):
        held = (run_.vars or {}).get(match.group(1))
        text = held[0] if isinstance(held, tuple) else None
        return text if isinstance(text, str) and "\0" not in text else match.group(0)

    return re.sub(r"\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?", value, word)


# The variables a session's command inherits from the environment the hook runs in, so their value is known here: the harness sets CLAUDE_PROJECT_DIR for both. Put back only when the command never assigns the name (every mention of it is a `$NAME` or `${NAME}` expansion), so `CLAUDE_PROJECT_DIR=/tmp/x python3 $CLAUDE_PROJECT_DIR/p.py` and `read CLAUDE_PROJECT_DIR` keep it unknown.
# Each name maps to its own reader, spelled out by name rather than `os.environ.get(name)` so the env registry sees which variable this module takes in; a name added without a reader is a syntax-level omission, not a silent None.
SESSION_VARIABLES = {
    "CLAUDE_PROJECT_DIR": lambda: os.environ.get("CLAUDE_PROJECT_DIR"),
}


def _session_value(name):
    """The hook's own value of a SESSION_VARIABLES name."""
    return SESSION_VARIABLES[name]()


def _with_session_values(cmd, word):
    """`word` with each SESSION_VARIABLES expansion the command does not reassign put back from the hook's own environment."""
    for name in SESSION_VARIABLES:
        held = _session_value(name)
        if not held or "$" in held or len(re.findall(r"\$\{?%s\b" % name, cmd)) != cmd.count(name):
            continue
        word = held.join(re.split(r"\$(?:\{%s\}|%s\b)" % (name, name), word))
    return word


# A TEST'S OWN TEMP REPO IS NOT THE CHECKOUT (#b3b88a0a). An edited .claude/hooks/stop/test-landclaim.py and test-landing-wiring.py were refused as scripts spelling `worktree add` (measured 2026-12-08, rc 2), though each runs `git worktree add` only inside a repository its fixture built under a temp dir, so a writer could not run an edited test before committing it. A Python test script (`test-*.py`, `test_*.py`) read from disk has each such call blanked before it is judged, when the call's repository is a temp path the script itself made (`_TempFlow`): a helper call `git(<repo>, "worktree", "add", ...)` whose every in-file definition hands its first argument to a `subprocess` spawn as `cwd` and its `*args` to a literal `git` argv, or a spawn `subprocess.run(["git", "-C", <repo>, "worktree", "add", ...])` or one with `cwd=<repo>`. Every other spelling in the file is judged as before, comments included, so one call against the checkout keeps the script refused.
# A temp path is a `tempfile.mkdtemp`/`TemporaryDirectory` result with no `dir`, its `.name`, a `with ... as` target of one, pytest's `tmp_path` in a `test_*` function, or `/`, `os.path.join`, `str`, `Path`, `realpath`, `.resolve()` of one; a name or attribute is one when every binding of it in the file is. Nothing is admitted when the file names a git redirect (TEMP_REDIRECT_WORDS) or a dynamic binding (TEMP_DYNAMIC), sets TMPDIR/TEMP/TMP to anything but a temp path, or when the command sets one or the hook's own temp dir sits inside the project.
# OUT OF REACH, stated so a green is not read as more: a run-time path segment (`TOP / name`) that is absolute or climbs out with `..`, and an attribute of a same-named object built in another module.
TEST_SCRIPT = re.compile(r"^test[-_][\w.-]*\.py$")
TEMP_MAKERS = ("mkdtemp", "TemporaryDirectory")
TEMP_WRAPPERS = frozenset(
    ("str", "os.fspath", "pathlib.Path", "Path", "os.path.realpath", "os.path.abspath")
)
TEMP_SPAWNERS = frozenset(
    "subprocess." + n for n in ("run", "check_output", "check_call", "call", "Popen")
)
TEMP_REDIRECT_WORDS = re.compile(
    r"GIT_DIR|GIT_WORK_TREE|GIT_COMMON_DIR|--git-dir|--work-tree|core\.worktree|tempfile\.tempdir"
)
TEMP_DYNAMIC = re.compile(
    r"(?<![\w.])(?:setattr|exec|eval|globals|locals|vars)\s*\(|__dict__|os\.(?:system|popen|spawn|exec|posix_spawn)"
)
TEMP_ENV = frozenset(("TMPDIR", "TEMP", "TMP"))
# Any spelling of TMPDIR, TEMP or TMP as a name the command may bind (`X=`, `export X`, `read X`, `local X=`) or a default assignment (`${X:=v}`, `${X=v}`, review 2b3fb942.1); a read (`$X`, `${X}`, `${X:-v}`) is none.
COMMAND_TEMP_ENV = re.compile(r"(?<![\w${])(?:TMPDIR|TEMP|TMP)\b|\$\{(?:TMPDIR|TEMP|TMP):?=")


def _dotted(node):
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        base = _dotted(node.value)
        return base and base + "." + node.attr
    return None


class _TempFlow:
    """Which expressions of a Python script are a temp path the script made (#b3b88a0a): bindings collected per name (`n:`) and per attribute name (`a:`), grown to a fixpoint where a key is temp when every binding of it is."""

    def __init__(self, tree):
        self.makers = {"tempfile." + m for m in TEMP_MAKERS}
        self.classes = set()
        self.binds: dict[str, list] = {}
        for node in ast.walk(tree):
            self._collect(node)
        self.temp: set[str] = set()
        grown = True
        while grown:
            grown = False
            for key, values in self.binds.items():
                if key not in self.temp and all(v == "TEMP" or self.is_temp(v) for v in values):
                    self.temp.add(key)
                    grown = True

    def _bind(self, target, value):
        if isinstance(target, ast.Name):
            self.binds.setdefault("n:" + target.id, []).append(value)
        elif isinstance(target, ast.Attribute):
            self.binds.setdefault("a:" + target.attr, []).append(value)
        elif isinstance(target, (ast.Tuple, ast.List)):
            for elt in target.elts:
                self._bind(elt, None)
        elif isinstance(target, ast.Starred):
            self._bind(target.value, None)

    def _collect(self, node):
        if isinstance(node, ast.Assign):
            for target in node.targets:
                self._bind(target, node.value)
        elif isinstance(node, (ast.AnnAssign, ast.NamedExpr)) and node.value is not None:
            self._bind(node.target, node.value)
        elif isinstance(node, (ast.AugAssign, ast.For, ast.AsyncFor, ast.comprehension)):
            self._bind(node.target, None)
        elif isinstance(node, ast.withitem) and node.optional_vars is not None:
            self._bind(node.optional_vars, ("with", node.context_expr))
        elif isinstance(node, ast.ExceptHandler) and node.name:
            self.binds.setdefault("n:" + node.name, []).append(None)
        elif isinstance(node, (ast.Import, ast.ImportFrom)):
            for alias in node.names:
                name = (alias.asname or alias.name).split(".")[0]
                self.binds.setdefault("n:" + name, []).append(None)
                if (
                    isinstance(node, ast.ImportFrom)
                    and node.module == "tempfile"
                    and alias.name in TEMP_MAKERS
                ):
                    self.makers.add(alias.asname or alias.name)
        elif isinstance(node, ast.ClassDef):
            self.classes.add(node.name)
            self.binds.setdefault("n:" + node.name, []).append(None)
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)):
            if not isinstance(node, ast.Lambda):
                self.binds.setdefault("n:" + node.name, []).append(None)
            test = not isinstance(node, ast.Lambda) and node.name.startswith("test_")
            params = node.args
            for arg in (*params.posonlyargs, *params.args, *params.kwonlyargs):
                temp = test and arg.arg == "tmp_path"
                self.binds.setdefault("n:" + arg.arg, []).append("TEMP" if temp else None)
            for star in (params.vararg, params.kwarg):
                if star is not None:
                    self.binds.setdefault("n:" + star.arg, []).append(None)

    def _maker(self, node):
        return (
            isinstance(node, ast.Call)
            and _dotted(node.func) in self.makers
            and len(node.args) < 3
            and all(k.arg not in ("dir", None) for k in node.keywords)
        )

    def _object(self, node):
        """Is `node` `self`, or a name every binding of which builds a class this file defines?"""
        if not isinstance(node, ast.Name):
            return False
        if node.id == "self":
            return True
        values = self.binds.get("n:" + node.id) or [None]
        return all(isinstance(v, ast.Call) and _dotted(v.func) in self.classes for v in values)

    def is_temp(self, node):
        if isinstance(node, tuple):
            return self._maker(node[1]) and _dotted(node[1].func).endswith("TemporaryDirectory")
        if self._maker(node):
            return True
        if isinstance(node, ast.Call):
            name = _dotted(node.func)
            if name in TEMP_WRAPPERS and len(node.args) == 1 and not node.keywords:
                return self.is_temp(node.args[0])
            if name == "os.path.join" and node.args and not node.keywords:
                return self.is_temp(node.args[0]) and all(map(_temp_segment, node.args[1:]))
            if (
                isinstance(node.func, ast.Attribute)
                and node.func.attr in ("resolve", "absolute")
                and not node.args
            ):
                return self.is_temp(node.func.value)
            return False
        if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div):
            return self.is_temp(node.left) and _temp_segment(node.right)
        if isinstance(node, ast.Attribute):
            if node.attr == "name" and self.is_temp(node.value):
                return True
            return self._object(node.value) and "a:" + node.attr in self.temp
        if isinstance(node, ast.Name):
            return "n:" + node.id in self.temp
        return False


def _temp_segment(node):
    """A path piece joined onto a temp path: a literal that is relative and never climbs, or a run-time value (OUT OF REACH above)."""
    if isinstance(node, ast.JoinedStr) and node.values:
        node = node.values[0]
    if isinstance(node, ast.Constant):
        return (
            isinstance(node.value, str)
            and not node.value.startswith(("/", "~"))
            and ".." not in node.value.split("/")
        )
    return isinstance(node, (ast.Name, ast.Attribute, ast.Subscript, ast.FormattedValue))


def _phrase_index(elts):
    for i in range(len(elts) - 1):
        a, b = elts[i], elts[i + 1]
        if (
            isinstance(a, ast.Constant)
            and a.value == "worktree"
            and isinstance(b, ast.Constant)
            and b.value in INVOCATION_VERBS
        ):
            return i
    return None


def _git_argv(node, keep):
    """Is `node` a literal argv list starting with `git` whose other elements are literal options or what `keep` admits?"""
    if not isinstance(node, ast.List) or not node.elts:
        return False
    first = node.elts[0]
    if not (isinstance(first, ast.Constant) and first.value == "git"):
        return False
    return all(
        (isinstance(e, ast.Constant) and isinstance(e.value, str) and e.value != "-C") or keep(e)
        for e in node.elts[1:]
    )


def _git_helper(fn):
    """Does `fn` run git in its first argument, every spawn it makes a literal `git` argv with its `*args` and `cwd=` that argument, and no other process?"""
    params = [*fn.args.posonlyargs, *fn.args.args]
    static = any(_dotted(d) == "staticmethod" for d in fn.decorator_list)
    if params and params[0].arg in ("self", "cls") and not static:
        params = params[1:]
    if not params or fn.args.vararg is None:
        return False
    repo, rest = params[0].arg, fn.args.vararg.arg

    def is_rest(e):
        if not isinstance(e, ast.Starred):
            return False
        v: ast.expr | None = e.value
        if isinstance(v, ast.Call) and _dotted(v.func) == "map" and len(v.args) == 2:
            v = v.args[1] if _dotted(v.args[0]) == "str" else None
        return isinstance(v, ast.Name) and v.id == rest

    def is_repo(v):
        if isinstance(v, ast.Call) and _dotted(v.func) == "str" and len(v.args) == 1:
            v = v.args[0]
        return isinstance(v, ast.Name) and v.id == repo

    spawns = 0
    for node in ast.walk(fn):
        if isinstance(node, (ast.Assign, ast.AugAssign, ast.AnnAssign, ast.NamedExpr)):
            targets = node.targets if isinstance(node, ast.Assign) else [node.target]
            if any(isinstance(t, ast.Name) and t.id == repo for t in targets):
                return False
        if isinstance(node, ast.Call) and (_dotted(node.func) or "").startswith("subprocess."):
            cwd = [k.value for k in node.keywords if k.arg == "cwd"]
            if not (
                _dotted(node.func) in TEMP_SPAWNERS
                and node.args
                and _git_argv(node.args[0], is_rest)
                and len(cwd) == 1
                and is_repo(cwd[0])
            ):
                return False
            spawns += 1
    return spawns > 0


def _temp_repo_call(node, flow, helpers):
    """Is the call `node` a worktree add whose repository is a temp path the script made?"""
    i = _phrase_index(node.args)
    if i is not None:
        func = node.func
        if isinstance(func, ast.Attribute) and (
            flow._object(func.value) or _dotted(func.value) in flow.classes
        ):
            name: str | None = func.attr
        else:
            name = func.id if isinstance(func, ast.Name) else None
        defs = helpers.get(name)
        return (
            i >= 1
            and bool(defs)
            and all(map(_git_helper, defs))
            and not any(isinstance(a, ast.Starred) for a in node.args[:i])
            and flow.is_temp(node.args[0])
        )
    if _dotted(node.func) not in TEMP_SPAWNERS or not node.args:
        return False
    argv = node.args[0]
    if not isinstance(argv, ast.List) or _phrase_index(argv.elts) is None:
        return False
    elts = argv.elts[: _phrase_index(argv.elts)]
    flags = [j for j, e in enumerate(elts) if isinstance(e, ast.Constant) and e.value == "-C"]
    if len(flags) > 1 or (flags and flags[0] + 1 >= len(elts)):
        return False
    repo = elts[flags[0] + 1] if flags else None
    head = [e for j, e in enumerate(elts) if not flags or j not in (flags[0], flags[0] + 1)]
    if not _git_argv(ast.List(elts=head), lambda _e: False):
        return False
    if repo is None:
        cwd = [k.value for k in node.keywords if k.arg == "cwd"]
        repo = cwd[0] if len(cwd) == 1 else None
    return repo is not None and flow.is_temp(repo)


def _temp_env_kept(tree, flow):
    """Does every TMPDIR/TEMP/TMP the script sets in its own environment either hold a temp path or run after every temp dir is made? The second holds when each maker call sits in a module-level statement (none in a def or class body) above the first such set: a function can run only after its definition, so a set inside one runs after every maker above it."""
    late: list[Any] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            late.extend(
                node.lineno
                for t in node.targets
                if isinstance(t, ast.Subscript)
                and _dotted(t.value) == "os.environ"
                and not (isinstance(t.slice, ast.Constant) and t.slice.value not in TEMP_ENV)
                and not flow.is_temp(node.value)
            )
        elif isinstance(node, ast.Call) and _dotted(node.func) in (
            "os.environ.update",
            "os.environ.setdefault",
            "os.putenv",
        ):
            args = node.args
            if args and isinstance(args[0], ast.Dict):
                pairs: list[tuple[Any, Any]] = list(zip(args[0].keys, args[0].values, strict=True))
            elif len(args) == 2:
                pairs = [(args[0], args[1])]
            else:
                pairs = [(None, a) for a in args]
            pairs += [(k.arg and ast.Constant(k.arg), k.value) for k in node.keywords]
            for key, value in pairs:
                literal = isinstance(key, ast.Constant) and key.value not in TEMP_ENV
                if not literal and not flow.is_temp(value):
                    late.append(node.lineno)
    if not late:
        return True
    makers = []
    for stmt in tree.body:
        for node in ast.walk(stmt):
            if isinstance(node, ast.Call) and flow._maker(node):
                if isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    return False
                makers.append(stmt.end_lineno)
    return max(makers, default=0) < min(late)


def _without_temp_repo_adds(text, run_, cmd, cwd):
    """`text` with each worktree add a Python test script runs in a temp repo it made replaced by `0` (#b3b88a0a), or `text` unchanged when the script is no such test or anything above withholds the admission."""
    target = shellscan.script_target(run_, cwd, cmd)
    if not target or not TEST_SCRIPT.match(os.path.basename(target)):
        return text
    if target in shellscan._written_scripts(cmd, run_, cwd) or COMMAND_TEMP_ENV.search(cmd):
        return text
    if TEMP_REDIRECT_WORDS.search(text) or TEMP_DYNAMIC.search(text):
        return text
    tmp = os.path.realpath(tempfile.gettempdir())
    for root in (cwd, _session_value("CLAUDE_PROJECT_DIR")):
        if root and (tmp + os.sep).startswith(os.path.realpath(root) + os.sep):
            return text
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return text
    flow = _TempFlow(tree)
    if not _temp_env_kept(tree, flow):
        return text
    helpers: dict[str, list] = {}
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            helpers.setdefault(node.name, []).append(node)
    raw = text.encode("utf-8")
    starts = [0]
    for line in raw.splitlines(keepends=True):
        starts.append(starts[-1] + len(line))
    spans = [
        (
            starts[node.lineno - 1] + node.col_offset,
            starts[(node.end_lineno or node.lineno) - 1] + (node.end_col_offset or 0),
        )
        for node in ast.walk(tree)
        if isinstance(node, ast.Call) and _temp_repo_call(node, flow, helpers)
    ]
    kept, end = [], len(raw)
    for start, stop in sorted(spans, reverse=True):
        if stop > end:
            continue
        kept.append(raw[stop:end])
        kept.append(b"0")
        end = start
    kept.append(raw[:end])
    return b"".join(reversed(kept)).decode("utf-8", "replace")


# A JS TEST'S OWN TEMP REPO IS NOT THE CHECKOUT EITHER (worklist #7d30de1f). An edited `*.test.ts` run by `tsx` or `node` that makes a repository under `os.tmpdir()` and runs `git worktree add` there through a helper (`const sh = (cwd, ...args) => spawnSync("git", ["-c", "k=v", ...args], { cwd })`) was refused as a script spelling the phrase (measured 2026-12-12, rc 2, scripts/ci-runner/__tests__/verify-changed.test.ts): the helper's `...args` is a bare name, so `_spawn_text` could not read the spawn and kept the whole text in view. Each call `sh(<repo>, "worktree", "add", ...)` is blanked before the file is judged when `_without_temp_js_adds` can prove three things: the helper is the one spawn in its body, a literal `git` argv of literals (no `-C`) and its rest parameter, with `cwd` the first parameter and that parameter never assigned; the file defines the helper once; and the call's first argument is a name bound once, to `fs.mkdtempSync(path.join(os.tmpdir(), ...))` or to `path.join(<such a name>, "literal", ...)` with no absolute or `..` segment. Every other spelling stays judged as before, so one direct `execFileSync("git", ["worktree", "add", ...])`, or a call whose repository is not provably temp, keeps the file refused. Nothing is admitted when the file names a git redirect (TEMP_REDIRECT_WORDS), a dynamic `eval`, `Function(`, computed `require` or `import(`, sets TMPDIR/TEMP/TMP on `process.env`, or the command sets one.
# OUT OF REACH, stated so a green is not read as more: a repository path built by a function, a template or a `..` segment, and a helper defined by a `function` declaration.
JS_TEST_SCRIPT = re.compile(r"^(?:test[-_.][\w.-]*|[\w.-]*\.(?:test|spec))\.(?:ts|tsx|js|mjs|cjs)$")
JS_DYNAMIC = re.compile(
    r"\beval\b|\bFunction\s*\(|\bimport\s*\(|\brequire\s*\(\s*[^'\"\s]|process\.env\s*(?:\.\s*(?:TMPDIR|TEMP|TMP)\b|\[)\s*[^=]*=(?!=)"
)
JS_TEMP_MAKER = re.compile(
    r"fs\.mkdtempSync\(\s*path\.join\(\s*os\.tmpdir\(\)\s*,\s*(?:\"[^\"\\]*\"|'[^'\\]*')\s*\)\s*\)"
)
JS_TEMP_JOIN = re.compile(r"path\.join\(\s*(\w+)((?:\s*,\s*(?:\"[^\"\\]*\"|'[^'\\]*'))+)\s*\)")
JS_HELPER = re.compile(
    r"(?:const|let|var)\s+(\w+)\s*=\s*\(\s*(\w+)\s*(?::\s*[\w\[\]<>| ]+)?,\s*\.\.\.(\w+)\s*(?::\s*[\w\[\]<>| ]+)?\)\s*(?::\s*[\w\[\]<>| ]+)?\s*=>\s*\{"
)


def _js_block(text, start):
    """The text from `start` (just past an opening brace) to its matching close brace, literals skipped, or None when it does not close."""
    depth, end = 1, start
    while end < len(text) and depth:
        if text[end] in "'\"`":
            lit = SPAWN_LITERAL.match(text, end)
            if lit is None:
                return None
            end = lit.end()
            continue
        depth += {"{": 1, "}": -1}.get(text[end], 0)
        end += 1
    return None if depth else text[start : end - 1]


def _js_git_helper(body, repo, rest):
    """Is `body` a helper whose one spawn is a literal `git` argv of literals (no `-C`) and `...rest`, run with `cwd` the parameter `repo`, which is never assigned?"""
    if SPAWN_TAG.search(body) or SPAWN_ALIAS.search(body) or JS_DYNAMIC.search(body):
        return False
    if len(SPAWN_CALL.findall(body)) != 1 or re.search(r"\b%s\s*=(?!=)" % re.escape(repo), body):
        return False
    call = re.search(
        r"(?<![\w$])(?:spawnSync|execFileSync)\(\s*\"git\"\s*,\s*\[((?:\s*\"[^\"\\]*\"\s*,)*)\s*\.\.\.%s\s*,?\s*\]\s*,\s*\{"
        % re.escape(rest),
        body,
    )
    if not call or re.search(r'"-C"', call.group(1)):
        return False
    opts = body[call.end() :]
    keys = re.findall(r"(?<![\w$.])cwd\b(?!\s*[-+*/(\[.])\s*(?::\s*([^,}\s]+))?\s*([,}])", opts)
    if len(keys) != 1:
        return False
    return (keys[0][0] or "cwd") == repo


def _js_temp_names(text):
    """The names the file binds exactly once to a temp directory it made: `fs.mkdtempSync(path.join(os.tmpdir(), "p"))`, or `path.join(<such a name>, "a", ...)` with only relative literal segments."""
    inits: dict[str, list[str]] = {}
    for m in re.finditer(r"\b(?:const|let|var)\s+(\w+)\s*(?::[^=;]+)?=\s*([^;]*);", text):
        inits.setdefault(m.group(1), []).append(m.group(2).strip())
    names: set[str] = set()
    changed = True
    while changed:
        changed = False
        for name, values in inits.items():
            if name in names or len(values) != 1:
                continue
            if (
                len(
                    re.findall(r"(?<![\w$.])%s\s*(?:[-+*/]?=(?!=)|\+\+|--)" % re.escape(name), text)
                )
                != 1
            ):
                continue
            value = values[0]
            join = JS_TEMP_JOIN.fullmatch(value)
            segments = re.findall(r"[\"']([^\"']*)[\"']", join.group(2)) if join else []
            if JS_TEMP_MAKER.fullmatch(value) or (
                join
                and join.group(1) in names
                and not any(seg.startswith(("/", "~")) or ".." in seg for seg in segments)
            ):
                names.add(name)
                changed = True
    return names


def _without_temp_js_adds(text, run_, cmd, cwd):
    """`text` with each `helper(<temp repo>, "worktree", "add", ...)` a JS test runs in a temp repo it made replaced by `helper(<temp repo>, 0`, or `text` unchanged when the script is no such test or anything above withholds the admission."""
    target = shellscan.script_target(run_, cwd, cmd)
    if not target or not JS_TEST_SCRIPT.match(os.path.basename(target)):
        return text
    if target in shellscan._written_scripts(cmd, run_, cwd) or COMMAND_TEMP_ENV.search(cmd):
        return text
    if TEMP_REDIRECT_WORDS.search(text) or JS_DYNAMIC.search(text):
        return text
    tmp = os.path.realpath(tempfile.gettempdir())
    for root in (cwd, _session_value("CLAUDE_PROJECT_DIR")):
        if root and (tmp + os.sep).startswith(os.path.realpath(root) + os.sep):
            return text
    temp = _js_temp_names(text)
    if not temp:
        return text
    helpers = []
    for m in JS_HELPER.finditer(text):
        body = _js_block(text, m.end())
        defs = len(
            re.findall(r"(?:\b(?:const|let|var|function)\s+%s\b)" % re.escape(m.group(1)), text)
        )
        if body is not None and defs == 1 and _js_git_helper(body, m.group(2), m.group(3)):
            helpers.append(re.escape(m.group(1)))
    if not helpers:
        return text
    call = re.compile(
        r"((?<![\w$.])(?:%s)\(\s*(\w+)\s*,\s*)\"worktree\"\s*,\s*\"add\"" % "|".join(helpers)
    )
    return call.sub(lambda m: m.group(1) + "0" if m.group(2) in temp else m.group(0), text)


def _script_verdict(cmd, depth, cwd):
    if not (shellscan.PROGRAM_PREFILTER.search(cmd) or SHELL_SCRIPT_PREFILTER.search(cmd)):
        return None
    for run_ in shellscan.every_run(cmd):
        # A SCRIPT PATH THE SHELL WILL EXPAND FAILED OPEN (measured 2026-11-04: `python3 $G/test-...` of a dirty file ran, where the literal path was refused), since the unexpanded path "does not exist". shellscan keeps the operand raw, so with no such words in the command's text, a value it assigns is put back and this one run judged again with the literal path, and a variable whose value is not known stays out of reach, as with any file named only at run time. A command whose text spells the words is unjudgeable whatever the value; the literal path is the way past that.
        operand = shellscan.script_operand(run_, cmd, cwd) or ""
        if "$" in operand:
            known = _with_session_values(cmd, _with_assigned_values(run_, operand))
            written = shellscan._written_scripts(cmd, run_, cwd)
            # Text spelling the words decides first: the rebuilt run below carries no earlier write of this command, so a script this command writes is only caught here (review 3a4cc6d0.1). Two narrowings (#3dc774ff): a file name the command holds is not the phrase (`_mask_file_names`), though the operand naming it still is, since that name is all the hook knows of the script; and an operand that resolves IN FULL, in a command that writes no file before this run, is the literal path the rebuilt run below judges, so the words in its arguments or heredoc are data to a script the hook reads (`python3 "$CLAUDE_PROJECT_DIR"/.claude/hooks/stop/worklist.py --add ... "<the phrase>"`).
            resolved = "$" not in known and not written
            if not resolved and (
                _spells_invocation(_mask_file_names(cmd), words=True)
                or _spells_invocation(operand, lease=True)
            ):
                return "unjudgeable"
            # What this same command WROTE to the operand is judged as the script it is (design review of dd6898eb0): `printf 'git %s add %s\n' worktree /p > $G/a.sh; bash $G/a.sh` keeps the two words apart on the command line, and the rebuilt run below carries no earlier write. A write whose content the walk cannot read is unjudgeable once the command could spell a verb at all (the broad `_could_spell`, since the content is unknown): with no such word, `cat f > $G/b.sh; bash $G/b.sh` stays allowed, and UNJUDGEABLE_MESSAGE, which says the command names a worktree verb, stays true.
            family = _interpreter_name(run_.name) or "shell"
            targets = [shellscan._script_path(w, run_.cwd, cwd) for w in (operand, known)]
            clause, appended = _earlier_rewrite(run_, targets, cmd, cwd, depth)
            if clause:
                return "rewritten:" + clause
            for target in dict.fromkeys(targets):
                if target in written:
                    text = written[target]
                    if text is not None and appended:
                        text = _with_disk(target, text)
                    if text is None:
                        if not depth:
                            return "rewritten:" + _clause(run_)
                        if _could_spell(cmd):
                            return "unjudgeable"
                        continue
                    verdict = _file_verdict(family, text, depth + 1)
                    if verdict:
                        return verdict
            if "$" not in known:
                words = [known if w == operand else w for w in (run_.name, *run_.argv)]
                typed = shlex.join(words)
                if run_.cwd:
                    typed = "cd %s && %s" % (shlex.quote(run_.cwd), typed)
                verdict = _script_verdict(typed, depth, cwd)
                if verdict:
                    return verdict
            continue
        target = shellscan.script_target(run_, cwd, cmd)
        clause, appended = _earlier_rewrite(run_, [target], cmd, cwd, depth)
        if clause:
            return "rewritten:" + clause
        if _unread_reason(run_, cmd, cwd):
            return "unread"
        if _reads_stdin_operand(run_):
            # Judged by its stdin program (`_program_verdict`); opening /dev/stdin here would read the hook's own input.
            continue
        text, kind = shellscan.interpreter_program(run_, cmd, cwd)
        family = _interpreter_name(run_.name) or _interpreter_name(
            shellscan.shebang_interpreter(run_, cwd) or ""
        )
        if kind not in ("file", "unjudgeable"):
            text, kind = _shell_script(run_, cmd, cwd)
            family = "shell"
        if kind == "file" and text and appended:
            text = _with_disk(target, text)
            if text is None:
                kind = "unjudgeable"
        if kind == "file" and text:
            if family == "python":
                text = _without_temp_repo_adds(text, run_, cmd, cwd)
            elif family in SLASH_FAMILIES:
                text = _without_temp_js_adds(text, run_, cmd, cwd)
            verdict = _file_verdict(family, text, depth + 1)
            if verdict:
                return verdict
        elif (
            kind == "unjudgeable"
            and not depth
            and target in shellscan._written_scripts(cmd, run_, cwd)
        ):
            # An earlier run wrote it with bytes the walk cannot read (#30cffe10).
            return "rewritten:" + _clause(run_)
        elif kind == "unjudgeable" and _spells_invocation(cmd, lease=True):
            return "unjudgeable"
    return None


# THE BROAD READING READS WORDS, NOT LETTERS (#91fcb384). `_could_spell` once asked for `worktree` and a verb as plain substrings, so `worklist.py --review-mark ... 'the review read ... block_worktree_add ...'`, `worktrees` beside `address`, and the `move` in `removed` all read as a verb (measured 2026-12-07, a lead's review mark refused as unjudgeable). It now asks for `worktree` and a judged verb (`add`, `create`, every LEASE_VERBS word) each as a whole word, bounded by anything but a letter, a digit or `_`: git never takes `worktree_add` or `worktrees` as one of its words, so the broad reading keeps every spelling a run can have (`git worktree add`, `--add`, `"work""tree"` once quotes go) and drops the identifiers and prose that only contain the letters. A file-name token (FILE_NAME) that spells the pair, joined by `_` or not, still counts, since a name is the evidence an unread script leaves.
SPELL_WORKTREE = re.compile(r"(?<![A-Za-z0-9_])worktree(?![A-Za-z0-9_])")
SPELL_VERB = re.compile(
    r"(?<![A-Za-z0-9_])(?:%s)(?![A-Za-z0-9_])" % "|".join(sorted({"add", "create"} | LEASE_VERBS))
)
SPELL_ADD_VERB = re.compile(r"(?<![A-Za-z0-9_])(?:add|create)(?![A-Za-z0-9_])")


def _could_spell(text, lease=True):
    """Does `text` hold `worktree` and a judged verb, each as a whole word, once quotes and backslashes are gone, or a file name that spells the pair? The broad reading: anywhere in the text, in either order. With `lease` False only `add` and `create` count as the verb."""
    bare = re.sub(r"[\"'\\]", "", text)
    if SPELL_WORKTREE.search(bare) and (SPELL_VERB if lease else SPELL_ADD_VERB).search(bare):
        return True
    # A file name keeps a joined spelling as evidence (a script copied from one whose content the hook cannot read): the name is all the hook knows of what the file holds.
    return any(_spells_invocation(m.group(0), lease=lease) for m in FILE_NAME.finditer(bare))


POSITIONAL = re.compile(r"\$\{?[@*1-9]")


def _lease_evidence(run_, argv, at, names=None):
    """Could the git run `argv`, whose verb at `at` the walk cannot know, act on a lease tree? Yes when its verb or a later word forwards the caller's words (a positional parameter, `$@`, `$1`, `${*}`), whose value the hook never sees, when its `-C` chain lands inside `.claude/worktrees`, or when a later word names a lease tree by path or by the suffix git resolves (`names_lease`, as `runs_lease_verb` reads it). `names` is `_lease_names()`, passed in so the suffix can be driven without a tree on disk."""
    rest = [w for w in argv[at + 1 :] if w and not w.startswith("-")]
    if any(POSITIONAL.search(w) for w in [argv[at], *rest]):
        return True
    here = _git_target.place(run_.cwd or "", argv[:at])
    if LEASE_PATH.search(os.path.normpath(here or ".")):
        return True
    if names is None:
        names = _lease_names() if _in_this_checkout(here) else []
    return any(names_lease(w, here, names) for w in rest)


def shell_verdict(cmd, depth=0, programs=True):
    """Which arm refuses the shell command `cmd`: "git", "run.sh", "port", "lease", or None, counting what any program inside it runs, unless `programs` is False (a string of a program that launches nothing, #97a7d5cc).

    Inside a program (depth > 0) a string that cannot spell `worktree` and one of the judged verbs (`add`, `create`, LEASE_VERBS) once quotes and backslashes are gone is skipped without a walk: every arm needs that word and one of those verbs, and a Python heredoc holds thousands of strings that are not commands (3,000 list literals naming `worktree list` took 2.9 s before the verb joined the filter).
    """
    if cmd == "":
        return None
    if depth > 0 and not _could_spell(cmd):
        return None
    return _direct_verdict(cmd) or (_program_verdict(cmd, depth) if programs else None)


GIT_MESSAGE = (
    "❌ BLOCKED: git worktree add is not run from here. A writer that needs its own tree gets "
    "a detached one from `./run.sh worktree lease`, and the lead stays in the current checkout. "
    "The open PR's branch is worked in the landing tree from `./run.sh worktree landing`. "
    "A real second checkout needs the operator to approve it explicitly THIS session, then run "
    "the command themselves via the `!` prefix (bypasses this hook): never ask through chat and "
    "then run it here, and never create one in an autonomous/cron-fired continuation with no "
    "live operator to ask. A clone of this origin is refused as well (`block_origin_clone`). "
    "With explicit sign-off already given, hand the exact command back to the operator to run "
    "with `!`."
)

RUN_SH_MESSAGE = (
    "❌ BLOCKED: `run.sh worktree create` creates a git worktree (and now a devbox "
    "container with it), so it is the same decision as `git worktree add` and carries the "
    "same rule: the operator approves it explicitly THIS session and runs it themselves "
    "via the `!` prefix, which bypasses this hook. Never ask through chat and then run it "
    "here, and never in an autonomous/cron-fired continuation with no live operator to "
    "ask. A writer's tree comes from `./run.sh worktree lease`; otherwise stay in the current "
    "checkout. `worktree list`, `switch`, `remove` and `prune` are unaffected."
)

PORT_MESSAGE = (
    "❌ BLOCKED: this runs the Python worktree port's `create` (`rediacc_ci.dev.worktree`), "
    "which is `./run.sh worktree create` without the router: it runs `git worktree add` and "
    "brings a devbox up, so it carries the same rule. The operator approves it explicitly THIS "
    "session and runs it themselves via the `!` prefix, which bypasses this hook. Never ask "
    "through chat and then run it here, and never in an autonomous/cron-fired continuation "
    "with no live operator to ask. A writer's tree comes from `./run.sh worktree lease`; "
    "otherwise stay in the current checkout. The port's `list`, `switch`, `remove` and `prune` "
    "are unaffected."
)

LEASE_MESSAGE = (
    "❌ BLOCKED: this runs `git worktree remove|move|prune|lock|unlock` on a lease tree under "
    "`.claude/worktrees`, by its path or by the name git resolves to it. A lease leaves only "
    "through `./run.sh worktree gc`, whose rules keep a commit nothing has landed, so a tree "
    "moved or unlocked by hand can lose that work. `./run.sh worktree land <id>` prints how "
    "its commits land first. The operator's `!` prefix bypasses this hook."
)

LANDING_MESSAGE = (
    "❌ BLOCKED: this runs `git worktree remove|move|prune|lock|unlock` on the landing tree "
    "beside the main checkout (`<main>-landing`, or the path the landing record binds), which "
    "holds the open PR's branch. `./run.sh worktree landing` makes it and refreshes it in "
    "place; a tree removed or moved by hand loses whatever it holds uncommitted and leaves the "
    "landing record pointing at nothing. The operator's `!` prefix bypasses this hook."
)

PROGRAM_NOTE = (
    "It was found inside the program text this command hands an interpreter (`python3 -c`, "
    "a heredoc or here-string on stdin, `node -e`, `perl -e`, `ruby -e`, or a script run by "
    "path): code an interpreter runs is the same decision as the command typed at the shell."
)

SCRIPT_MESSAGE = (
    "❌ BLOCKED: this runs a script, by path or read on stdin from a file, whose code "
    "spells `worktree add` or `worktree create`, or names `worktree` beside a `git` word "
    "with `add` or `create` in its code, and the script is untracked or differs from HEAD. "
    "Such a script is refused without a proof that it runs the verb, because no reading of "
    "what a file can execute is complete. A script whose file only QUOTES the words (a fixture table, a docstring, a "
    "selftest) has a safe path: commit it, then run it, because the hook does not read a tracked "
    "script unchanged from HEAD (`git status --porcelain -- <script>` must print nothing for "
    "it); a commit is not a review, so commit only a script whose text you have judged "
    "yourself. Otherwise hand the command to the operator to run with the `!` prefix, or "
    "drop the phrase from a script that does not need it."
)

UNJUDGEABLE_MESSAGE = (
    "❌ BLOCKED: this command names a worktree verb and runs a script this hook cannot read: "
    + shellscan.UNJUDGEABLE_REASON
    + "."
)

# The "rewritten:<clause>" verdict (#30cffe10): an earlier clause of the same command writes the script a later clause runs.
REWRITTEN_MESSAGE = (
    "❌ BLOCKED: an earlier clause of this command, `%s`, may write the script a later clause "
    "runs, and this hook reads the script before the command runs, so it cannot read the bytes "
    "that run or judge whether they call `git worktree add`. Run the write and the script as two "
    "separate Bash calls; the second is judged on the file as written."
)

UNREAD_MESSAGE = (
    "❌ BLOCKED: this runs a script, by path or read on stdin from a file, that this "
    "hook could not read in full (larger than the hook reads, unreadable, a directory or zip an "
    "interpreter runs, a path holding a NUL byte, a remote module deno fetches, or a descriptor "
    "such as `<(...)` or /dev/fd/N), "
    "and the script is untracked or differs from HEAD, so whether it runs "
    "`git worktree add` cannot be judged. Hand the command to the operator to run with the `!` "
    "prefix, which bypasses this hook, or run a script the hook can read."
)

# The "unread:<producer>" verdict: a program an interpreter or shell reads on stdin from a source the hook cannot read (#faca6bd7).
UNREAD_STDIN_MESSAGE = (
    "❌ BLOCKED: this runs a program an interpreter or shell reads on stdin from %s, which "
    "this hook could not read in full, so whether it runs `git worktree add` cannot be judged. "
    "Hand the command to the operator to run with the `!` prefix, which bypasses this hook, or "
    "hand the interpreter its program as `-c`, a heredoc or a file the hook can read."
)


# A WRAPPER'S COMMAND IS JUDGED TOO (#2271ce1b), by the walk itself: `shellscan` opens what `lease_weight.py [--heavy] <root> <command>`, `systemd-run` and `strace` launch, so the command they start is a run like any other. One launch is no program to doubt: a script re-running itself through the memory-cap wrapper (`exec python3 .../lease_weight.py "$ROOT" "$0" "$@"`, run.sh), whose command word is `$0`; `_may_be_git` reads it as no git run. Any other launched program is judged as typed.

# A LAUNCH THE WALK LEFT UNOPENED IS REFUSED (review f640f91f.1). Past `shellscan._MAX_DEPTH` the walk treats the rest as opaque, so fourteen nested `lease_weight.py` wrappers hid `git worktree add` (rc 0). A launcher run whose argv names a command (`shellscan._launches`) but whose walked launches hold no run was cut there, and is refused rather than passed unjudged.
UNOPENED_MESSAGE = (
    "❌ BLOCKED: wrappers, `sh -c` payloads, `eval`s or substitutions are nested deeper than the hook's "
    "walk reads, so the command behind them cannot be judged. Run it with less nesting."
)


def _refusal(ev, cmd, cwd):
    """The message refusing `cmd` run in `cwd`, or None."""
    messages = {
        "git": GIT_MESSAGE,
        "run.sh": RUN_SH_MESSAGE,
        "port": PORT_MESSAGE,
        "lease": LEASE_MESSAGE,
        "unjudgeable": UNJUDGEABLE_MESSAGE,
        "script": SCRIPT_MESSAGE,
        "unread": UNREAD_MESSAGE,
    }
    verdict = _direct_verdict(cmd, cwd)
    if verdict:
        return messages[verdict]
    project = ev.project_dir
    store = commit_policy.common_dir(project)
    landing = runs_landing_verb(
        cmd,
        cwd or project,
        landing_paths(project),
        lambda here: bool(store) and commit_policy.common_dir(here) == store,
    )
    if landing:
        return LANDING_MESSAGE
    verdict = _program_verdict(cmd, 0, cwd)
    if not verdict:
        return None
    key, _, producer = verdict.partition(":")
    if key == "unread" and producer:
        return UNREAD_STDIN_MESSAGE % producer
    if key == "rewritten":
        return REWRITTEN_MESSAGE % producer
    # An unjudgeable or unread script found nothing, and a script naming the phrase was refused for its text: the note says where a worktree verb was found, so it is for the other verdicts only.
    return messages[key] + (
        "" if key in ("unjudgeable", "unread", "script") else " " + PROGRAM_NOTE
    )


def run(ev):
    cmd = ev.field("tool_input", "command")
    if cmd == "":
        return hookio.ALLOW
    cwd = ev.field("cwd") or None
    message = UNOPENED_MESSAGE if shellscan.not_fully_read(cmd) else _refusal(ev, cmd, cwd)
    if message:
        ev.warn(message)
        return hookio.DENY
    return hookio.ALLOW
