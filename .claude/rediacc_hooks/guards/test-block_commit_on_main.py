#!/usr/bin/env python3
"""Control harness for block_commit_on_main (OWN_SUITE: never bash, so no golden).

REAL REPOSITORIES under a `rediacc_ci.runtmp` run directory: a checkout on `main`, a feature checkout on `0923-1`, a console on `0923-1` holding a nested repository on `main` at `private/account` (the `git -C private/account commit` case), and a repository on `main` outside every console (the `/tmp` exemption). Each case drives the live guard through the dispatcher.

THE DEFECT CONTROL plants the guard's own declared `DEFECT` in a copy and requires at least one fire case to flip to allowed. The CONFIG CONTROL holds `.ci/config/commit-policy.json` and `commit_policy.DEFAULTS` to one set of values, the promise `commit_policy`'s docstring makes: a guard that fell back to defaults must not quietly enforce a different policy from the file.
"""

import ast
import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _harness
from rediacc_hooks.tests.fixtures.guards.loader import load_table

HERE = pathlib.Path(__file__).resolve().parent
DISPATCH = str(HERE.parent / "dispatch.py")
STEM = "block_commit_on_main"
GUARD = HERE / ("%s.py" % STEM)
REPO = HERE.parents[2]

_RUNTMP = importlib.util.spec_from_file_location(
    "runtmp", REPO / ".ci" / "rediacc_ci" / "runtmp.py"
)
if _RUNTMP is None or _RUNTMP.loader is None:
    raise SystemExit("%s: .ci/rediacc_ci/runtmp.py is missing" % __file__)
runtmp = importlib.util.module_from_spec(_RUNTMP)
_RUNTMP.loader.exec_module(runtmp)
RUN_TMP = runtmp.run_dir("guard-commit-main-")

# `commit_message_text` imports `rediacc_hooks.shellscan` inside the function, so the package root has to be importable: the canonical hop, through rediacc_hooks/syspath.py loaded by file.
_SYSPATH = importlib.util.spec_from_file_location(
    "rediacc_hooks_syspath", HERE.parent / "syspath.py"
)
if _SYSPATH is None or _SYSPATH.loader is None:
    raise SystemExit("%s: rediacc_hooks/syspath.py is missing" % __file__)
_syspath = importlib.util.module_from_spec(_SYSPATH)
_SYSPATH.loader.exec_module(_syspath)
_syspath.on_sys_path(str(HERE.parents[1]))
_POLICY = importlib.util.spec_from_file_location("commit_policy", HERE.parent / "commit_policy.py")
if _POLICY is None or _POLICY.loader is None:
    raise SystemExit("%s: commit_policy.py is missing" % __file__)
commit_policy = importlib.util.module_from_spec(_POLICY)
_POLICY.loader.exec_module(commit_policy)

GIT_ENV = dict(
    os.environ,
    GIT_AUTHOR_NAME="Fixture",
    GIT_AUTHOR_EMAIL="fixture@example.invalid",
    GIT_COMMITTER_NAME="Fixture",
    GIT_COMMITTER_EMAIL="fixture@example.invalid",
    GIT_CONFIG_GLOBAL="/dev/null",
    GIT_CONFIG_SYSTEM="/dev/null",
)


def git(repo, *args):
    subprocess.run(["git", *args], cwd=str(repo), check=True, capture_output=True, env=GIT_ENV)


def make_repo(branch, at=None):
    path = pathlib.Path(at) if at else pathlib.Path(tempfile.mkdtemp(prefix="repo-", dir=RUN_TMP))
    path.mkdir(parents=True, exist_ok=True)
    git(path, "init", "-q", "--initial-branch=main")
    git(path, "commit", "-q", "--allow-empty", "-m", "seed")
    if branch != "main":
        git(path, "checkout", "-q", "-b", branch)
    return path


MAIN = make_repo("main")
FEATURE = make_repo("0923-1")
CONSOLE = make_repo("0923-1")
make_repo("main", at=CONSOLE / "private" / "account")
OUTSIDE = make_repo("main")

EVIDENCE = "\n\nHotfix-Evidence: 18012345678"
HOTFIX = 'git commit -m "fix(ci): x [hotfix]%s" -- a.ts' % EVIDENCE

CASES = [
    # (name, command, root, expect_blocked) ---- fire -----------------------------------------
    ("on main, no [hotfix]", 'git commit -m "feat: x" -- a.ts', MAIN, True),
    (
        "a [hotfix] with 6 files",
        'git commit -m "fix: x [hotfix]%s" -- a b c d e f' % EVIDENCE,
        MAIN,
        True,
    ),
    ("a [hotfix] with no Hotfix-Evidence", 'git commit -m "fix: x [hotfix]" -- a.ts', MAIN, True),
    ("a [hotfix] on a feature branch", HOTFIX, FEATURE, True),
    (
        "a submodule on its own main",
        'git -C private/account commit -m "feat: x" -- a.ts',
        CONSOLE,
        True,
    ),
    ("a heredoc message on main", "git commit -F - -- a <<'EOF'\nfeat: x\nEOF", MAIN, True),
    ("an unreadable message on main", "cat m | git commit -F - -- a", MAIN, True),
    ("a wrapper on main", "sh -c 'git commit -m \"feat: x\" -- a'", MAIN, True),
    # A `cd` bash cannot perform leaves git in this checkout, so the commit lands on main (#5810a9f3 class sweep: run_repo answered "" and the guard skipped it).
    (
        "a failed cd still commits on main",
        'cd /nonexistent-zz9; git commit -m "feat: x" -- a.ts',
        MAIN,
        True,
    ),
    # #64c3e990: only the heredoc feeding the commit's own stdin is its message.
    (
        "a hotfix-shaped python heredoc before a plain commit",
        "python3 - <<'EOF'\nfix: x [hotfix]%s\nEOF\ngit commit -F - -- a <<'EOF'\nfeat: x\nEOF"
        % EVIDENCE,
        MAIN,
        True,
    ),
    # ---- inverse -----------------------------------------------------------------------------
    ("the same commit on a feature branch", 'git commit -m "feat: x" -- a.ts', FEATURE, False),
    ("a valid hotfix", HOTFIX, MAIN, False),
    (
        "a valid -F - hotfix after an unrelated python heredoc",
        "python3 - <<'EOF'\nfeat: y\nEOF\ngit commit -F - -- a <<'EOF'\nfix: x [hotfix]%s\nEOF"
        % EVIDENCE,
        MAIN,
        False,
    ),
    (
        "a valid hotfix piped from a cat heredoc",
        "cat <<'EOF' | git commit -F - -- a\nfix: x [hotfix]%s\nEOF" % EVIDENCE,
        MAIN,
        False,
    ),
    (
        "a valid hotfix with ASKED evidence",
        'git commit -m "fix: x [hotfix]\n\nHotfix-Evidence: ASKED:2026-09-25T10:00Z" -- a',
        MAIN,
        False,
    ),
    (
        "a repository outside the checkout",
        'git -C %s commit -m "feat: x" -- a' % OUTSIDE,
        FEATURE,
        False,
    ),
    ("prose about committing on main", "echo 'git commit on main'", MAIN, False),
    ("git log", "git log -n 3", MAIN, False),
    ("an empty command", "", MAIN, False),
]

# #9888de00: a `-F <file>` that an earlier clause of the SAME command writes. The guard runs once, before that clause, so the file on disk is an earlier command's: a stale well-formed hotfix used to admit a plain commit onto `main`. Each fire case is REFUSED naming the write (`commit_policy.written_message_refusal`); each stale file is shaped so a guard that reads it anyway ALLOWS, which the MUTANT control below proves. The CONTROLs keep a `-F` file nothing in the command writes READ and judged. (name, command, root, expect_blocked, stderr needle)
(MAIN / "hf.txt").write_text("fix(ci): x [hotfix]%s\n" % EVIDENCE, encoding="utf-8")
(MAIN / "plain.txt").write_text("feat: x\n", encoding="utf-8")
(FEATURE / "m").write_text("feat: x\n", encoding="utf-8")
WRITTEN_NEEDLE = "nothing in this command ran, including"
WRITTEN = [
    (
        "on main, a plain message over a stale hotfix file",
        "printf 'feat: x' > hf.txt && git commit -F hf.txt -- a",
        MAIN,
        True,
        WRITTEN_NEEDLE,
    ),
    (
        "on main, written through tee",
        "printf 'feat: x' | tee hf.txt && git commit -F hf.txt -- a",
        MAIN,
        True,
        WRITTEN_NEEDLE,
    ),
    (
        "on main, written by absolute path, read relative",
        "printf 'feat: x' > %s/hf.txt; git commit --file=hf.txt -- a" % MAIN,
        MAIN,
        True,
        WRITTEN_NEEDLE,
    ),
    (
        "off main, printf 'x [hotfix]' > m && git commit -F m",
        "printf 'x [hotfix]' > m && git commit -F m",
        FEATURE,
        True,
        WRITTEN_NEEDLE,
    ),
    (
        "CONTROL: an unwritten -F hotfix file is read",
        "git commit -F hf.txt -- a",
        MAIN,
        False,
        "",
    ),
    (
        "CONTROL: another file written, the -F file still read",
        "printf 'x' > other.txt && git commit -F plain.txt -- a",
        MAIN,
        True,
        "it is not a `[hotfix]`",
    ),
]

# THE MUTANT bypasses the shared helper: `written_message_files` answers [] everywhere, so the guard reads the written file off disk again, as it did before #9888de00.
MUTANT_RUNNER = (
    "import sys; sys.path.insert(0, %r)\n"
    "from rediacc_hooks import commit_policy, hookio\n"
    "commit_policy.written_message_files = lambda *a, **k: []\n"
    "src = open(%r, encoding='utf-8').read()\n"
    "ns = {'__name__': 'mutant', '__file__': %r}\n"
    "exec(compile(src, 'mutant', 'exec'), ns)\n"
    "ev = hookio.Event(sys.stdin.read())\n"
    "rc = ns['run'](ev)\n"
    "sys.stderr.write(ev.result(rc)[2])\n"
    "sys.exit(rc)\n"
)

BROKEN_RUNNER = (
    "import sys; sys.path.insert(0, %r)\n"
    "from rediacc_hooks import hookio\n"
    "src = open(%r, encoding='utf-8').read()\n"
    "old, new = %r\n"
    "import ast\n"
    "cut = [n for n in ast.parse(src).body if isinstance(n, ast.Assign)"
    " and any(isinstance(t, ast.Name) and t.id in ('DEFECT', 'TWO_TREE_DEFECT') for t in n.targets)]\n"
    "outside = '\\n'.join(l for i, l in enumerate(src.split('\\n'), 1)"
    " if not any(n.lineno <= i <= (n.end_lineno or n.lineno) for n in cut))\n"
    "assert cut and old in outside, 'DEFECT no longer applies outside its own declaration'\n"
    "ns = {'__name__': 'broken', '__file__': %r}\n"
    "exec(compile(src.replace(old, new), 'broken', 'exec'), ns)\n"
    "ev = hookio.Event(sys.stdin.read())\n"
    "rc = ns['run'](ev)\n"
    "sys.stderr.write(ev.result(rc)[2])\n"
    "sys.exit(rc)\n"
)


def _declared_defect():
    namespace: dict[str, object] = {}
    for line in GUARD.read_text(encoding="utf-8").split("\n"):
        if line.startswith("DEFECT = "):
            exec(line, namespace)
    return namespace["DEFECT"]


DEFECT = _declared_defect()


def run(command, root, broken=False, mutant=False, agent=None, defect=None):
    env = dict(os.environ, CLAUDE_PROJECT_DIR=str(root))
    doc = {"tool_name": "Bash", "tool_input": {"command": command}}
    if agent:
        doc.update(agent_id="a0123456789abcdef", agent_type=agent)
    payload = json.dumps(doc)
    if broken:
        code = BROKEN_RUNNER % (str(HERE.parents[1]), str(GUARD), defect or DEFECT, str(GUARD))
        argv = [sys.executable, "-c", code]
    elif mutant:
        code = MUTANT_RUNNER % (str(HERE.parents[1]), str(GUARD), str(GUARD))
        argv = [sys.executable, "-c", code]
    else:
        argv = [sys.executable, DISPATCH, STEM]
    proc = _harness.run(argv, input=payload, capture_output=True, text=True, check=False, env=env)
    if (broken or mutant) and proc.returncode not in (0, 2):
        raise SystemExit("broken-copy runner crashed: %s" % proc.stderr[-800:])
    return proc.returncode != 0, proc.stderr


fails = 0
blocked = 0
for name, command, root, want in CASES:
    got, err = run(command, root)
    blocked += got
    ok = got == want
    fails += not ok
    print(
        "%-44s want=%-8s got=%-8s %s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok and err:
        print("    stderr: %s" % err.strip().splitlines()[:3])

print()
flipped = [n for n, c, r, want in CASES if want and not run(c, r, broken=True)[0]]
if flipped:
    print(
        "DEFECT control: planted %r; %d fire case(s) flipped, e.g. %r"
        % (DEFECT[0], len(flipped), flipped[0])
    )
else:
    print("*** FAIL *** DEFECT control: with %r planted, every fire case still refused" % (DEFECT,))
    fails += 1

print()
for name, command, root, want, needle in WRITTEN:
    got, err = run(command, root)
    mut, _ = run(command, root, mutant=True)
    # A fire case must flip under the mutant (it reads the stale file, which passes); a CONTROL must not move.
    control = name.startswith("CONTROL")
    ok = got == want and needle in err and (mut == got if control else mut != got)
    fails += not ok
    print(
        "%-56s want=%-8s got=%-8s mutant=%-8s %s"
        % (
            "written: " + name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "BLOCKED" if mut else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok and err:
        print("    stderr: %s" % err.strip().splitlines()[:3])

# WRITERS NEVER COMMIT (section 3.2): the same commands with a sub-agent payload. `agent_id` and `agent_type` arrive only on a sub-agent's call, so the main-loop CASES above are the inverse of every fire case here. (name, command, root, agent_type, expect_blocked)
AGENT_NEEDLE = "writers never commit"
AGENT_CASES = [
    (
        "a writer commits on the feature branch",
        'git commit -m "feat: x" -- a.ts',
        FEATURE,
        "general-purpose",
        True,
    ),
    ("a writer commits a valid hotfix on main", HOTFIX, MAIN, "sonnet-writer", True),
    ("a fork commits", 'git commit -m "feat: x" -- a.ts', FEATURE, "fork", True),
    (
        "a writer commits through a wrapper",
        "sh -c 'git commit -m \"feat: x\" -- a'",
        FEATURE,
        "general-purpose",
        True,
    ),
    (
        "the pr-babysitter loop commits (no exemption, operator 2026-10-04)",
        'git commit -m "feat: x" -- a.ts',
        FEATURE,
        "pr-babysitter",
        True,
    ),
    # #60454abe: every commit-creating verb, not only `commit` (tests/test_writer_commit_verbs.py drives the full verb by spelling table).
    (
        "a writer cherry-picks in the main checkout",
        "git cherry-pick -x 0123abc",
        FEATURE,
        "general-purpose",
        True,
    ),
    (
        "a writer cherry-picks in a nested repository",
        "git -C private/account cherry-pick -x 0123abc",
        CONSOLE,
        "general-purpose",
        True,
    ),
    ("a writer merges", "git merge --no-ff other", FEATURE, "general-purpose", True),
    # #6bb5e37a: the verb git runs after every alias, not the one typed (tests/test_writer_commit_verbs.py drives the alias table by spelling).
    (
        "a writer cherry-picks through an inline alias",
        "git -c alias.cp=cherry-pick cp -x 0123abc",
        FEATURE,
        "general-purpose",
        True,
    ),
    (
        "a writer cherry-picks through a configured alias",
        "git pick -x 0123abc",
        FEATURE,
        "general-purpose",
        True,
    ),
    ("a writer runs a shell alias", "git shpick 0123abc", FEATURE, "general-purpose", True),
    ("a writer reads the log through an alias", "git lg -n 3", FEATURE, "general-purpose", False),
    ("a writer aborts a cherry-pick", "git cherry-pick --abort", FEATURE, "general-purpose", False),
    ("a writer reads the log", "git log -n 3", FEATURE, "general-purpose", False),
    # Guard misfire 2026-12-10 (#d997f61d): a redirect into a pid-named file is no redefinition, and `patch-id` is a read; the alias defined earlier is the control that still fires.
    (
        "a writer pipes show into patch-id after a pid-named redirect",
        "head -1 a > /tmp/pid_$$.txt; git show HEAD | git patch-id --stable",
        FEATURE,
        "general-purpose",
        False,
    ),
    (
        "a writer defines an alias, then cherry-picks through it",
        "head -1 a > /tmp/pid_$$.txt; git config alias.zp cherry-pick && git zp -x 0123abc",
        FEATURE,
        "general-purpose",
        True,
    ),
    # Review 54d05483.1: a link to the config made earlier in the same command, then written through.
    (
        "a writer links the config, writes through it, then commits",
        "ln -s .git/config x; echo foo > x; git commit -m x -- a",
        FEATURE,
        "general-purpose",
        True,
    ),
    (
        "a writer commits outside the checkout",
        'git -C %s commit -m "feat: x" -- a' % OUTSIDE,
        FEATURE,
        "general-purpose",
        False,
    ),
]
for _name, _value in (("pick", "cherry-pick"), ("shpick", "!git cherry-pick"), ("lg", "log")):
    git(FEATURE, "config", "alias.%s" % _name, _value)
# The planted defect removes the arm; every fire case on the feature branch must then flip to allowed.
AGENT_DEFECT = ("if not commit_policy.lease_root(write_repo):", "if False:")
# A lease is the one place a writer commits. The same payload from a real linked tree under the lease root is allowed, and the plant below proves the row in the main checkout still fires.
LEASE_TREE = pathlib.Path(FEATURE) / ".claude" / "worktrees" / "lease-x"
subprocess.run(
    ["git", "-C", str(FEATURE), "worktree", "add", "-q", "--detach", str(LEASE_TREE)],
    check=True,
    env=GIT_ENV,
)
AGENT_CASES.append(
    (
        "a writer in a lease commits",
        "git -C %s commit -m 'feat: x' -- a.txt" % LEASE_TREE,
        FEATURE,
        "general-purpose",
        False,
    )
)
AGENT_CASES.append(
    (
        "a writer in a lease cherry-picks",
        "git -C %s cherry-pick -x 0123abc" % LEASE_TREE,
        FEATURE,
        "general-purpose",
        False,
    )
)
AGENT_CASES.append(
    (
        "a writer in a lease cherry-picks through an alias",
        "git -C %s pick -x 0123abc" % LEASE_TREE,
        FEATURE,
        "general-purpose",
        False,
    )
)
# An alias's own `-C` is a chdir(2) too (`_git_target.compose`, review 8c57cd96.1): `<link>/..` is the link target's parent, so a link into the main checkout's store climbs into the checkout, while read as text it named the run directory beside the link, no repository at all.
for _link, _target in (("link-feature", FEATURE), ("link-outside", OUTSIDE)):
    os.symlink(os.path.join(str(_target), ".git"), os.path.join(RUN_TMP, _link))
AGENT_CASES.append(
    (
        "a writer cherry-picks through an alias whose -C climbs a link into the checkout",
        "git -C %s -c 'alias.lp=-C %s/link-feature/.. cherry-pick' lp -x 0123abc"
        % (OUTSIDE, RUN_TMP),
        FEATURE,
        "general-purpose",
        True,
    )
)
AGENT_CASES.append(
    (
        "a writer's alias whose -C climbs a link out of the checkout",
        "git -c 'alias.lp=-C %s/link-outside/.. cherry-pick' lp -x 0123abc" % RUN_TMP,
        FEATURE,
        "general-purpose",
        False,
    )
)
print()
for name, command, root, agent, want in AGENT_CASES:
    got, err = run(command, root, agent=agent)
    ok = got == want and (AGENT_NEEDLE in err) == want
    fails += not ok
    print(
        "%-56s want=%-8s got=%-8s %s"
        % (
            "agent: " + name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok and err:
        print("    stderr: %s" % err.strip().splitlines()[:3])
agent_flipped = [
    n
    for n, c, r, a, want in AGENT_CASES
    if want and r == FEATURE and not run(c, r, broken=True, agent=a, defect=AGENT_DEFECT)[0]
]
agent_fire = [n for n, c, r, a, want in AGENT_CASES if want and r == FEATURE]
if agent_flipped != agent_fire:
    print(
        "*** FAIL *** agent DEFECT control: with %r planted, only %r flipped"
        % (AGENT_DEFECT, agent_flipped)
    )
    fails += 1
else:
    print(
        "agent DEFECT control: planted %r; %d fire case(s) flipped"
        % (AGENT_DEFECT[0], len(agent_flipped))
    )

# commit_message_text, driven directly (#64c3e990): a heredoc is a commit's message only when it feeds THAT commit's stdin -- attached to it, or on a `cat` piped into it -- and the commit reads stdin. Before the fix every heredoc in the command was read as the message, so a `python3 - <<EOF` edit chained first became part of it.
(MAIN / "msgfile").write_text("feat: from the file\n", encoding="utf-8")
MESSAGE_CASES = load_table("block_commit_on_main", "MESSAGE_CASES")
for name, command, expect in MESSAGE_CASES:
    text = commit_policy.commit_message_text(command, str(MAIN))
    ok = text == expect
    fails += not ok
    print(
        "%-72s %s"
        % ("message: " + name, "ok" if ok else "*** FAIL *** got %r want %r" % (text, expect))
    )
TWO = "git commit -F - <<'A'\none\nA\ngit commit -F - <<'B'\ntwo\nB"
per_run = [
    commit_policy.commit_message_text(TWO, str(MAIN), run=r)
    for r in commit_policy.git_runs(TWO, "commit")
]
if per_run != ["one", "two"]:
    print("*** FAIL *** two commits in one command read %r, want ['one', 'two']" % per_run)
    fails += 1
else:
    print("%-72s ok" % "message: two -F - commits each read their own heredoc")

on_disk = commit_policy.load_config(REPO)
if on_disk != commit_policy.DEFAULTS:
    print("*** FAIL *** .ci/config/commit-policy.json and commit_policy.DEFAULTS disagree:")
    for key in sorted(commit_policy.DEFAULTS):
        if on_disk.get(key) != commit_policy.DEFAULTS[key]:
            print(
                "    %s: file %r, defaults %r"
                % (key, on_disk.get(key), commit_policy.DEFAULTS[key])
            )
    fails += 1
else:
    print(
        "config control: .ci/config/commit-policy.json == commit_policy.DEFAULTS (%d keys)"
        % len(on_disk)
    )
raw = json.loads((REPO / ".ci" / "config" / "commit-policy.json").read_text(encoding="utf-8"))
unread = sorted(k for k in raw if not k.startswith("$") and k not in commit_policy.DEFAULTS)
if unread:
    print("*** FAIL *** config keys nothing reads: %s" % unread)
    fails += 1

# ---- two trees (box LT12 of agent/plans/PLAN-two-track-merge-dev.md) ----------------------
# A main checkout and a linked worktree, the landing tree, with the landing record in the common git dir. A commit typed in the other tree is judged like one in the root, where it used to pass as a scratch repository's; with no record it still passes.
LANDING_BRANCH, DEV_BRANCH = "1120-1", "1121-1"


def two_trees(main_on, landing_on, record=True):
    """`(main, landing)`: the main checkout on `main_on`, the landing worktree on `landing_on`."""
    base = pathlib.Path(os.path.realpath(tempfile.mkdtemp(prefix="world-", dir=RUN_TMP)))
    main, landing = base / "main", base / "landing"
    make_repo("main", at=main)
    for branch in {main_on, landing_on} - {"main"}:
        git(main, "branch", branch)
    if main_on != "main":
        git(main, "checkout", "-q", main_on)
    git(main, "worktree", "add", "-q", str(landing), landing_on)
    if record:
        (main / ".git" / "rediacc-landing.json").write_text(
            json.dumps({"path": str(landing), "branch": LANDING_BRANCH}), encoding="utf-8"
        )
    return main, landing


LANDING_ON_MAIN = two_trees(DEV_BRANCH, "main")
MAIN_ON_MAIN = two_trees("main", LANDING_BRANCH)
NO_RECORD = two_trees(DEV_BRANCH, "main", record=False)
_HOT = 'commit -m "fix(ci): x [hotfix]%s" -- a.ts' % EVIDENCE
TWO_TREE_CASES = [
    # (name, command, root, agent, want_blocked, flips under TWO_TREE_DEFECT)
    (
        "main root: a commit on main in the landing tree",
        "git -C %s commit -m x" % LANDING_ON_MAIN[1],
        LANDING_ON_MAIN[0],
        None,
        True,
        True,
    ),
    (
        "landing root: a commit on main in the main checkout",
        "git -C %s commit -m x" % MAIN_ON_MAIN[0],
        MAIN_ON_MAIN[1],
        None,
        True,
        True,
    ),
    (
        "main root: a hotfix off main in the landing tree",
        "git -C %s %s" % (MAIN_ON_MAIN[1], _HOT),
        MAIN_ON_MAIN[0],
        None,
        True,
        True,
    ),
    (
        "main root: a plain landing commit on its branch",
        "git -C %s commit -m 'fix: y'" % MAIN_ON_MAIN[1],
        MAIN_ON_MAIN[0],
        None,
        False,
        False,
    ),
    (
        "main root: a writer committing in the landing tree",
        "git -C %s commit -m 'fix: y'" % MAIN_ON_MAIN[1],
        MAIN_ON_MAIN[0],
        "general-purpose",
        True,
        True,
    ),
    (
        "no record: a commit on main in the sibling tree",
        "git -C %s commit -m x" % NO_RECORD[1],
        NO_RECORD[0],
        None,
        False,
        False,
    ),
]
TWO_TREE_DEFECT = next(
    ast.literal_eval(node.value)
    for node in ast.parse(GUARD.read_text(encoding="utf-8")).body
    if isinstance(node, ast.Assign)
    and any(isinstance(t, ast.Name) and t.id == "TWO_TREE_DEFECT" for t in node.targets)
)
for name, command, root, tt_agent, want, _flips in TWO_TREE_CASES:
    got, err = run(command, root, agent=tt_agent)
    ok = got == want
    fails += not ok
    print(
        "%-56s want=%-8s got=%-8s %s"
        % (
            "two trees: " + name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok:
        print("    stderr: %s" % err.strip().splitlines()[:3])
_flipping = [c for c in TWO_TREE_CASES if c[5]]
_moved = [
    c[0]
    for c in _flipping
    if run(c[1], c[2], broken=True, agent=c[3], defect=TWO_TREE_DEFECT)[0] != c[4]
]
if _flipping and len(_moved) == len(_flipping):
    print("TWO_TREE_DEFECT control: %d refusal(s) flipped to allowed" % len(_moved))
else:
    print("*** FAIL *** TWO_TREE_DEFECT control: %d of %d moved" % (len(_moved), len(_flipping)))
    fails += 1

if blocked == 0 or blocked == len(CASES):
    print("*** FAIL *** the guard answered the same way on every case")
    fails += 1
print("%d case(s), %d blocked, %d allowed" % (len(CASES), blocked, len(CASES) - blocked))
print("FAILURES: %d" % fails)
sys.exit(1 if fails else 0)
