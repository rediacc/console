#!/usr/bin/env python3
"""Control harness for block_worktree_add's lease half, driven through the dispatcher (agent/plans/PLAN-worktree-lease.md W6).

Each row is one Bash command with the answer it must get. The chain must carry the guard, and two planted copies must flip their own rows: the declared DEFECT for the wrapper arm and a local plant for the remove arm, so a guard that stopped running cannot leave this green. The suffix spelling is driven two ways: on the helper with a name passed in, so it holds with no tree on disk, and through the dispatcher for every tree on disk.

This file names the phrase the guard refuses in a script, so the guard refuses to run it while it is untracked or differs from HEAD. That is the documented cost (`block_worktree_add.py`, A SCRIPT RUN BY PATH THAT NAMES THE PHRASE): commit it, then run it.
"""

import ast
import atexit
import concurrent.futures
import importlib
import importlib.util
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _harness
from rediacc_hooks.tests.fixtures.guards.loader import load_table

HERE = pathlib.Path(__file__).resolve().parent
HOOKS = HERE.parent
DISPATCH = str(HOOKS / "dispatch.py")
STEM = "block_worktree_add"
GUARD = HERE / ("%s.py" % STEM)
REPO_ROOT = HERE.parents[2]
ROOT = str(REPO_ROOT)

_SYSPATH = importlib.util.spec_from_file_location("_rediacc_syspath", HOOKS / "syspath.py")
if _SYSPATH is None or _SYSPATH.loader is None:
    raise SystemExit("%s: .claude/rediacc_hooks/syspath.py is missing" % __file__)
syspath = importlib.util.module_from_spec(_SYSPATH)
_SYSPATH.loader.exec_module(syspath)
syspath.on_sys_path(syspath.CLAUDE_DIR)
guard = importlib.import_module("rediacc_hooks.guards.%s" % STEM)

failures: list[str] = []

REFUSED = [
    # The lease arm, every way of naming the tree.
    ("remove, relative", "git worktree remove .claude/worktrees/x"),
    ("remove, force", "git worktree remove --force .claude/worktrees/x"),
    ("remove, double force", "git worktree remove -f -f .claude/worktrees/x"),
    ("remove, absolute", "git worktree remove %s/.claude/worktrees/x" % ROOT),
    ("remove, a variable root", 'git worktree remove "$ROOT/.claude/worktrees/x"'),
    ("remove, the verb in a variable", "w=worktree; git $w remove .claude/worktrees/x"),
    ("remove, the sub-verb in a variable", "v=remove; git worktree $v .claude/worktrees/x"),
    ("remove, a dot segment", "git worktree remove .claude/./worktrees/x"),
    ("remove, through a parent", "git worktree remove docs/../.claude/worktrees/x"),
    ("move", "git worktree move .claude/worktrees/x /tmp/x"),
    ("move into the root", "git worktree move /tmp/x .claude/worktrees/x"),
    ("lock", "git worktree lock .claude/worktrees/x"),
    ("unlock", "git worktree unlock .claude/worktrees/x"),
    ("prune inside a lease", "git -C .claude/worktrees/x worktree prune"),
    ("joined to -C", "git -C .claude worktree remove worktrees/x"),
    ("the run's own directory", "git -C .claude/worktrees/x worktree remove ."),
    ("joined to cd", "cd .claude/worktrees && git worktree remove x"),
    ("after a separator", "true; git worktree remove .claude/worktrees/x"),
    ("behind sudo", "sudo git worktree remove .claude/worktrees/x"),
    ("behind env", "env A=1 git worktree remove .claude/worktrees/x"),
    ("inside sh -c", "sh -c 'git worktree remove .claude/worktrees/x'"),
    ("inside a substitution", "x=$(git worktree remove .claude/worktrees/x)"),
    ("launched by find", r"find . -maxdepth 0 -exec git worktree unlock .claude/worktrees/x \;"),
    (
        "python argv",
        (
            "python3 -c \"import subprocess; subprocess.run(['git','worktree','remove',"
            "'.claude/worktrees/x'])\""
        ),
    ),
    (
        "python os.system",
        "python3 -c \"import os; os.system('git worktree remove .claude/worktrees/x')\"",
    ),
    (
        "python heredoc",
        "python3 - <<'EOF'\nimport os\nos.system('git worktree unlock .claude/worktrees/x')\nEOF",
    ),
    (
        "node",
        'node -e \'require("child_process").execSync("git worktree remove .claude/worktrees/x")\'',
    ),
    ("perl argv", 'perl -e \'system("git","worktree","unlock",".claude/worktrees/x")\''),
    # The arms that were already here, still answering after the widening.
    ("the plain add", "git worktree add /tmp/wt main"),
    ("add under the lease root", "git worktree add .claude/worktrees/x"),
    ("the wrapper's create", "./run.sh worktree create 0901-1"),
    ("the wrapper by path", "%s/run.sh worktree create x" % ROOT),
    ("the port's create", "python3 -m rediacc_ci.dev.worktree create x"),
    # e59de231.1: a lease path inside the built command itself, an unknown verb after it.
    (
        "a built command aimed at a lease, the verb unknown",
        "python3 -c \"import os; v=input(); os.system('git -C .claude/worktrees/x ' + v + ' add')\"",
    ),
    (
        "an argv aimed at a lease, the verb unknown",
        "python3 -c \"import subprocess; v=input(); subprocess.run(['git','-C','.claude/worktrees/x',v,'add'])\"",
    ),
    # 8ca1d8ca.1: a piece glued to the end of the lease path, after a character other than the separator, can close the path and spell the verb (`v = " worktree"`), in each reading.
    (
        "an unknown piece glued to the end of the lease path",
        "python3 -c \"import os; v=input(); os.system('git -C .claude/worktrees/x' + v + ' add f')\"",
    ),
    (
        "an f-string piece glued to the end of the lease path",
        "python3 -c \"import os; v=input(); os.system(f'git -C .claude/worktrees/x{v} add f')\"",
    ),
    (
        "a node piece glued to the end of the lease path",
        "node -e \"const v=process.argv[1]; require('child_process').execSync('git -C .claude/worktrees/x' + v + ' add f')\"",
    ),
    # b66f5eee.1: a lease-NAME prefix is no exemption. `name = "x worktree"` makes the string `git -C .claude/worktrees/agent-x worktree add f`, so a piece after `agent-` that ends the path before a space is the same verb slot as the glued-at-end row above. The legitimate builders are the controls in FALSE_POSITIVES: the piece after the separator, the path going on after the piece, and the name inside one argv element.
    (
        "an unknown piece after a lease-name prefix, ending the path",
        "python3 -c \"import os; name=input(); os.system('git -C .claude/worktrees/agent-' + name + ' add f')\"",
    ),
    (
        "an f-string piece after a lease-name prefix, ending the path",
        "python3 -c \"import os; name=input(); os.system(f'git -C .claude/worktrees/agent-{name} add f')\"",
    ),
]

# A script path the shell expands, with the words in the command's text. The second row is the hole itself: the fixture names the phrase and is untracked, so the literal path is refused and the variable must be too.
FIXTURE_DIR = tempfile.mkdtemp(prefix="guard-lease-variable-")
atexit.register(shutil.rmtree, FIXTURE_DIR, ignore_errors=True)
pathlib.Path(FIXTURE_DIR, "fixture.py").write_text("# git worktree add /tmp/x\n", encoding="utf-8")
REFUSED += [
    ("a variable script path naming the words", "python3 $G/test-block_worktree_add.py"),
    ("the fixture, literal", "python3 %s/fixture.py" % FIXTURE_DIR),
    ("the fixture, through an assignment", "G=%s; python3 $G/fixture.py" % FIXTURE_DIR),
    (
        "written and run through a variable",
        "G=%s; printf 'git worktree add x' > $G/w.py; python3 $G/w.py" % FIXTURE_DIR,
    ),
]

# #a904d9f4: the INVOCATION is judged, not two words anywhere. An untracked script that runs the argv is refused; one whose comment says `worktree` while its code runs `git add`, and a sanctioned `./run.sh worktree` verb beside a `$`-path script, are not.
pathlib.Path(FIXTURE_DIR, "invoke.py").write_text(
    "import subprocess\nsubprocess.run(['git', 'worktree', 'add', '/tmp/x', 'HEAD'])\n",
    encoding="utf-8",
)
pathlib.Path(FIXTURE_DIR, "selftest.py").write_text(
    "import subprocess\n\n"
    "# A scratch repository stands in for the lease worktree.\n\n\n"
    "def g(root, *args):\n"
    "    return subprocess.run(['git', *args], cwd=root, check=True)\n\n\n"
    "def selftest(root):\n"
    "    g(root, 'add', '-A')\n",
    encoding="utf-8",
)
# Review 599bc50b.2: a Python attribute spelled like a listed extension (`worktree.lock`) is a mention of the module, not a file name, so the unknown argv element is still filled with the verb. selftest.py above, with no mention, stays allowed.
pathlib.Path(FIXTURE_DIR, "attr.py").write_text(
    "import subprocess\nimport worktree\n\nworktree.lock()\n\n\n"
    "def g(root, *args):\n"
    "    return subprocess.run(['git', *args], cwd=root, check=True)\n\n\n"
    "def selftest(root):\n"
    "    g(root, 'add', '-A')\n",
    encoding="utf-8",
)
REFUSED += [
    ("an untracked script running the argv", "python3 %s/invoke.py" % FIXTURE_DIR),
    (
        "a script whose only mention is an attribute spelled like a file",
        "python3 %s/attr.py" % FIXTURE_DIR,
    ),
]

# #29754962: a sentence in a STRING runs nothing either, so it licenses no argv fill. An edited test-block_unverified_push.py was refused at rc 2: its case labels ("an uncommitted worktree edit that DROPS an entry ...") licensed `_filled_sequences` to fill the unknown first argument of the helper call `git(work, "add", "-A")` with `worktree`, which then sat beside `add`. The controls keep a literal that can be a piece of the command line (a bare argv word, the phrase itself), and each is still refused.
PROSE_LABEL = 'CASES = [(0, "an uncommitted worktree edit that DROPS an entry does not change the verdict")]\n'
PROSE_GIT = (
    "import subprocess\nimport sys\n\n\n"
    "def git(d, *a):\n"
    '    return subprocess.run(["git", "-C", d, *a], check=False)\n\n\n'
    + PROSE_LABEL
    + 'git(sys.argv[1], "add", "-A")\n'
)
STRING_LICENSE = {
    "label_verb.py": PROSE_GIT
    + 'for verb in sys.argv[2:]:\n    subprocess.run(["git", "worktree", verb], check=False)\n',
    "label_word.py": PROSE_GIT
    + 'W = "worktree"\nsubprocess.run(["git", W, *sys.argv[2:]], check=False)\n',
    "label_phrase.py": PROSE_GIT
    + 'subprocess.run("git worktree add /tmp/x", shell=True, check=False)\n',
}
# The built-string twins hold no `add` anywhere, so the cheap phrase arm (`_names_phrase`) cannot decide them: only the fill of `"git " + v` can, and only a literal that licenses it. label_built.py is the control the no-string plant below flips.
PROSE_BUILT = "import os\nimport sys\n\n" + PROSE_LABEL
STRING_LICENSE["label_built.py"] = PROSE_BUILT + 'W = "worktree"\nos.system("git " + sys.argv[1])\n'
pathlib.Path(FIXTURE_DIR, "label.py").write_text(PROSE_GIT, encoding="utf-8")
pathlib.Path(FIXTURE_DIR, "label_prose_built.py").write_text(
    PROSE_BUILT + 'os.system("git " + sys.argv[1])\n', encoding="utf-8"
)
for license_name, license_text in STRING_LICENSE.items():
    pathlib.Path(FIXTURE_DIR, license_name).write_text(license_text, encoding="utf-8")
PROSE_LABEL_ROW = (
    "a prose case label beside a git argv with a spread",
    "python3 %s/label.py" % FIXTURE_DIR,
)
PROSE_BUILT_ROW = (
    "a prose case label beside a built git command",
    "python3 %s/label_prose_built.py x" % FIXTURE_DIR,
)
# The three-word floor of `_prose_mention`, both sides (review be545676.1): a two-word literal naming the tree can be a command piece and still licenses the fill, and a sentence whose breaks are written as escapes (`\n`) still reads as one (review be545676.2).
pathlib.Path(FIXTURE_DIR, "label_two_words.py").write_text(
    PROSE_BUILT.replace(PROSE_LABEL, 'CASES = ["worktree lock"]\n')
    + 'os.system("git " + sys.argv[1])\n',
    encoding="utf-8",
)
pathlib.Path(FIXTURE_DIR, "label_escaped.py").write_text(
    PROSE_BUILT.replace(PROSE_LABEL, 'CASES = ["edit\\nto\\nthe\\nworktree\\nverdict"]\n')
    + 'os.system("git " + sys.argv[1])\n',
    encoding="utf-8",
)
# Review ddb9aaf0.2: a command spelled with escaped tabs is one raw word, and counting the escapes as breaks lets it reach `_prose_literal`; it holds `git` and a verb, so it still licenses the fill.
pathlib.Path(FIXTURE_DIR, "label_escaped_cmd.py").write_text(
    PROSE_BUILT.replace(PROSE_LABEL, 'CASES = ["git\\tworktree\\tadd"]\n')
    + 'os.system("git " + sys.argv[1])\n',
    encoding="utf-8",
)
ESCAPED_CMD_ROW = (
    "an escaped-tab command literal beside a built git command",
    "python3 %s/label_escaped_cmd.py x" % FIXTURE_DIR,
)
REFUSED.append(ESCAPED_CMD_ROW)
TWO_WORD_ROW = (
    "a two-word literal naming the tree beside a built git command",
    "python3 %s/label_two_words.py x" % FIXTURE_DIR,
)
ESCAPED_ROW = (
    "a prose label with escaped line breaks beside a built git command",
    "python3 %s/label_escaped.py x" % FIXTURE_DIR,
)
REFUSED.append(TWO_WORD_ROW)
STRING_LICENSE_ROWS = [
    ("a string licensing the fill: %s" % name, "python3 %s/%s" % (FIXTURE_DIR, name))
    for name in STRING_LICENSE
]
REFUSED += STRING_LICENSE_ROWS

# LT3 OF PLAN-two-track-merge-dev: the landing tree, the fixed sibling `<main>-landing` of this checkout's main tree, leaves only by its verb. The path is computed the way the guard computes it, so the rows hold in any checkout; no tree needs to exist there, since the operand alone is judged.
LANDING = guard.landing_paths(ROOT)[0]
LANDING_PARENT, LANDING_NAME = os.path.split(LANDING)
LANDING_ROWS = [
    ("landing: remove, absolute", "git worktree remove %s" % LANDING),
    ("landing: remove, force", "git worktree remove --force --force %s" % LANDING),
    ("landing: remove, relative", "git worktree remove %s" % os.path.relpath(LANDING, ROOT)),
    ("landing: remove, the bare suffix", "git worktree remove %s" % LANDING_NAME),
    (
        "landing: remove, joined to cd",
        "cd %s && git worktree remove %s" % (LANDING_PARENT, LANDING_NAME),
    ),
    ("landing: the run's own directory", "git -C %s worktree remove ." % LANDING),
    ("landing: move", "git worktree move %s /tmp/x" % LANDING),
    ("landing: lock", "git worktree lock %s" % LANDING),
    ("landing: unlock", "git worktree unlock %s" % LANDING),
    ("landing: inside sh -c", "sh -c 'git worktree remove %s'" % LANDING),
]
REFUSED += LANDING_ROWS

# WHERE GIT RUNS, read the way git reads its global options (class sweep of the release-guard `-C` fix, 2026-12-02): the `-C` options chain, an absolute one restarting the path, each a chdir(2) that resolves `<link>/..` on disk (`_git_target.place`), and a `--git-dir`/`--work-tree` in either spelling leaves the run's repository unknown, so a bare landing suffix stays refused (`_GIT_REPO_REDIRECT`).
_LINKS = tempfile.mkdtemp(prefix="guard-wt-links-")
atexit.register(shutil.rmtree, _LINKS, True)
LINK_TO_HOOKS = os.path.join(_LINKS, "to-hooks")
os.symlink(os.path.join(ROOT, ".claude", "hooks"), LINK_TO_HOOKS)
GLOBAL_OPTION_ROWS = [
    ("a -C chain into a lease", "git -C .claude -C worktrees/x worktree remove ."),
    (
        "an absolute -C restarts the chain",
        "git -C /tmp -C %s/.claude/worktrees/x worktree remove ." % ROOT,
    ),
    ("-c key=val beside a -C chain", "git -c a.b=c -C .claude/worktrees/x worktree remove ."),
    ("a -C through a link and its ..", "git -C %s/.. worktree remove worktrees/x" % LINK_TO_HOOKS),
    (
        "landing: --git-dir= and the bare suffix",
        "git --git-dir=/other/.git worktree remove %s" % LANDING_NAME,
    ),
    (
        "landing: --git-dir and the bare suffix",
        "git --git-dir /other/.git worktree remove %s" % LANDING_NAME,
    ),
    (
        "landing: --work-tree and the bare suffix",
        "git --work-tree /other worktree remove %s" % LANDING_NAME,
    ),
    (
        "landing: a -C chain onto its parent",
        "git -C / -C %s worktree remove %s" % (LANDING_PARENT, LANDING_NAME),
    ),
]
REFUSED += GLOBAL_OPTION_ROWS

# The design review of dd6898eb0: adjacency alone let a script keep the two words apart and still run the verb. Each of these names the phrase in CODE (not a comment), so it is refused.
APART = {
    "helper.js": (
        "node",
        (
            'const { execSync } = require("child_process");\n'
            "// a helper per verb\n"
            'const tree = (verb, p) => execSync("git worktree " + verb + " " + p);\n'
            'tree("add", "/tmp/x");\n'
        ),
    ),
    "wrapper.sh": ("bash", 'wt(){ git worktree "$@"; }\nwt add /tmp/x\n'),
    "alias.sh": ("bash", "git -c alias.wt=worktree wt add /tmp/x\n"),
    "config.sh": (
        "bash",
        "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.wt GIT_CONFIG_VALUE_0=worktree git wt add /x\n",
    ),
}
for apart_name, (_runner, apart_text) in APART.items():
    pathlib.Path(FIXTURE_DIR, apart_name).write_text(apart_text, encoding="utf-8")
APART_ROWS = [
    ("apart: %s" % name, "%s %s/%s" % (runner, FIXTURE_DIR, name))
    for name, (runner, _text) in APART.items()
]
PRINTF_ROW = (
    "apart: printf into a $-path script",
    "G=%s; printf 'git %%s add %%s\\n' worktree /p > $G/a.sh; bash $G/a.sh" % FIXTURE_DIR,
)
REFUSED += [*APART_ROWS, PRINTF_ROW]

# Review ba934aef.1: a comment marker INSIDE A STRING hid the code after it from a quote-blind strip. Each of these keeps the phrase apart, so only the script arm's comment-stripped reading can refuse it.
QUOTED = {
    "quoted.sh": ("bash", 'echo " #"; git -c alias.wt=worktree wt add /p\n'),
    "quoted.js": (
        "node",
        (
            'const { execSync } = require("child_process");\n'
            'execSync("echo //"); execSync("git -c alias.wt=worktree wt add /p");\n'
        ),
    ),
    "quoted.pl": ("perl", 'system("echo #"); system("git -c alias.wt=worktree wt add /p");\n'),
}
# A whole-line comment is the only `worktree` beside a `git add`: allowed in every family the scanners read.
COMMENTED = {
    "commented.sh": ("bash", "# a note on the worktree\ngit add -A\n"),
    "commented.js": (
        "node",
        (
            "// a note on the worktree\n"
            "/* the worktree again */\n"
            'require("child_process").execSync("git add -A");\n'
        ),
    ),
}
for fixture_name, (_runner, fixture_text) in {**QUOTED, **COMMENTED}.items():
    pathlib.Path(FIXTURE_DIR, fixture_name).write_text(fixture_text, encoding="utf-8")
QUOTED_ROWS = {
    name: ("in a string: %s" % name, "%s %s/%s" % (runner, FIXTURE_DIR, name))
    for name, (runner, _text) in QUOTED.items()
}
COMMENTED_ROWS = [
    ("whole-line comment: %s" % name, "%s %s/%s" % (runner, FIXTURE_DIR, name))
    for name, (runner, _text) in COMMENTED.items()
]
REFUSED += list(QUOTED_ROWS.values())

# #1ecd3fec: an edited scripts/gates/check-deps.ts was refused for a comment ("see CLAUDE.md's worktree warning") beside a `.add(` call, because the JS scanner gave up at the first backtick or `/`, and the text reading then filled a `${...}` hole with the verb. DEPS_LIKE has the same shape: a template literal with a hole, a regex, a division, the comment, and check-deps.ts's own line 1793 quoted as a node program (the string whose `${name}` the comment let the text reading fill), and is allowed; DEPS_INVOKE adds the invocation and is refused. AMBIGUOUS hides its alias behind `//` inside a regex after `)`, which only the both-ways reading of an ambiguous `/` keeps as code.
DEPS_LIKE = (
    "// A sibling repo (see CLAUDE.md's worktree warning) is never scanned.\n"
    "const seen = new Set<string>();\n"
    'const name = process.argv[2] ?? "x";\n'
    "const lock: Record<string, string> = {};\n"
    "if (typeof name === 'string' && /^\\d+\\.\\d+$/.test(name)) lock[`node_modules/${name}`] = name;\n"
    "seen.add(name);\n"
    "const ratio = (seen.size - 1) / 2;\n"
    "console.log(`${ratio} ok`);\n"
    "const program = \"  if (typeof ov[name] === 'string' && /^\\\\d+\\\\.\\\\d+\\\\.\\\\d+$/"
    '.test(ov[name])) lock.packages[`node_modules/${name}`] = { version: ov[name] };";\n'
)
pathlib.Path(FIXTURE_DIR, "deps_like.ts").write_text(DEPS_LIKE, encoding="utf-8")
pathlib.Path(FIXTURE_DIR, "deps_invoke.ts").write_text(
    DEPS_LIKE
    + 'import { execSync } from "node:child_process";\nexecSync("git worktree add /tmp/x");\n',
    encoding="utf-8",
)
pathlib.Path(FIXTURE_DIR, "ambiguous.js").write_text(
    'const { execSync } = require("child_process");\n'
    "if (process.argv) /[//]/.test('x'); execSync('git -c alias.wt=worktree wt add /p');\n",
    encoding="utf-8",
)
# Review d4393918.1: a JS line comment ends at CR, U+2028 and U+2029 too, so the code after one is code, never comment.
TERMINATOR_ROW = {}
for _tag, _term in (("cr", "\r"), ("ls", "\u2028"), ("ps", "\u2029")):
    pathlib.Path(FIXTURE_DIR, "term_%s.js" % _tag).write_text(
        'const { execSync } = require("child_process");\n'
        "x = 1; // note" + _term + "execSync('git -c alias.wt=worktree wt add /p');\n",
        encoding="utf-8",
    )
    TERMINATOR_ROW[_tag] = (
        "an alias after a %s that ends a // comment" % _tag,
        "node %s/term_%s.js" % (FIXTURE_DIR, _tag),
    )
TERMINATOR_ROWS = list(TERMINATOR_ROW.values())
DEPS_LIKE_ROW = (
    "a TS comment saying worktree warning",
    "npx tsx %s/deps_like.ts --selftest" % FIXTURE_DIR,
)
AMBIGUOUS_ROW = ("an alias behind a regex after )", "node %s/ambiguous.js" % FIXTURE_DIR)
REFUSED += [
    ("a TS script running the invocation", "npx tsx %s/deps_invoke.ts --selftest" % FIXTURE_DIR),
    AMBIGUOUS_ROW,
    *TERMINATOR_ROWS,
]
# #90988086: an edited scripts/gen/gen-docs.ts was refused until committed, its only `worktree` the template text "in the index, absent from the worktree:" and its `add` unrelated code. A prose literal is dropped from the phrase reading like a comment (`_prose_literal`), so the gen-docs shape and its Python twin are allowed; a literal holding `git`, `alias`, `=`, a verb, or one bare word stays, so each REFUSED twin below still names the phrase.
PROSE = {
    "gendocs_like.ts": (
        "npx tsx",
        (
            'const RED = "", NC = "", m = "x";\n'
            'require("child_process").execSync("git status");\n'
            "console.error(`  ${RED}in the index, absent from the worktree:${NC} ${m}`);\n"
            "const seen = new Set<string>();\nseen.add(m);\n"
        ),
    ),
    "prose.py": (
        "python3",
        'import subprocess\nsubprocess.run(["git", "status"])\nprint("in the index, absent from the worktree")\nseen = set()\nseen.add(1)\n',
    ),
}
PROSE_REFUSED = {
    "prose_alias.py": (
        "python3",
        'import subprocess\nsubprocess.run("git -c alias.wt=worktree wt add /p", shell=True)\n',
    ),
    "prose_word.py": (
        "python3",
        'import subprocess\nW = "worktree"\nsubprocess.run(["git", W, "add", "/p"])\n',
    ),
    "prose_verb.ts": (
        "npx tsx",
        'require("child_process").execSync("git status && echo the worktree we add here");\n',
    ),
}
for prose_name, (_runner, prose_text) in {**PROSE, **PROSE_REFUSED}.items():
    pathlib.Path(FIXTURE_DIR, prose_name).write_text(prose_text, encoding="utf-8")
PROSE_ROWS = [
    ("a prose literal: %s" % name, "%s %s/%s" % (runner, FIXTURE_DIR, name))
    for name, (runner, _text) in PROSE.items()
]
REFUSED += [
    ("not prose: %s" % name, "%s %s/%s" % (runner, FIXTURE_DIR, name))
    for name, (runner, _text) in PROSE_REFUSED.items()
]
# #3a42fe36: an edited scripts/gen/gen-docs.ts gained a TypeScript generic arrow, the JS scanner gave up at its `<` and handed back the raw text, and a comment naming the tree beside the file's `Set.add` calls refused `npx tsx scripts/gen/gen-docs.ts --selftest` (measured 2026-12-07, rc 2). The text arm now needs a git invocation (`_runs_git_phrase`): `worktree` within GIT_WINDOW characters of a `git` word, followed by no subcommand this arm does not judge. GIT_SHAPES are allowed; each GIT_SHAPES_REFUSED twin runs the verb and stays refused, the generic arrow included.
GIT_SHAPE_HEAD = 'import { execFileSync } from "child_process";\nexecFileSync("git", ["add", "-A"]);\nconst seen = new Set<number>();\n'
GIT_SHAPES = {
    "gendocs_generic.ts": (
        "npx tsx",
        (
            "// in the index, gone from the worktree -- see doc-providers.ts\n"
            "const pick = <H extends string>(xs: H[]): H[] => xs;\n"
            "const seen = new Set<string>();\n"
            'seen.add(pick(["x"])[0]);\n'
        ),
    ),
    "worktree_list.py": (
        "python3",
        (
            "import subprocess\n"
            'subprocess.run(["git", "worktree", "list", "--porcelain"])\n'
            "seen = set()\nseen.add(1)\n"
        ),
    ),
    "sentence_verb.ts": ("npx tsx", "console.log(`the worktree we add here`);\n"),
    # 88d20a00.1: WORKTREE_WORD refuses a `_` beside the word, so an identifier holding it is not the verb's subcommand; without that boundary this script (a git call, an identifier, a `Set.add`) is read as a git invocation.
    "worktree_identifier.py": (
        "python3",
        (
            "import subprocess\n"
            'subprocess.run(["git", "status"])\n'
            "my_worktree_helper = 1\n"
            "seen = set()\nseen.add(my_worktree_helper)\n"
        ),
    ),
    # #b1bc0636: a bare `worktree` property or variable beside a git call and an `add` is not a git invocation either; no `git` precedes it in the same statement.
    "worktree_property.ts": (
        "npx tsx",
        (
            'import { execFileSync } from "child_process";\n'
            "const snap = { worktree: 1, worktreeSnapshot: 2 };\n"
            'execFileSync("git", ["add", "-A"]);\n'
            "const seen = new Set<number>(); seen.add(snap.worktree);\n"
        ),
    ),
    # #b1bc0636: a camelCase identifier holding the word (worktreeSnapshot, getWorktreePath) beside a git call and an `add` is not the verb's subcommand.
    "camel_identifier.ts": (
        "npx tsx",
        (
            'import { execFileSync } from "child_process";\n'
            'const git = (...a: string[]) => execFileSync("git", a);\n'
            'function worktreeSnapshot() { return git("status"); }\n'
            "function getWorktreePath() { return worktreeSnapshot(); }\n"
            'git("add", "-A");\n'
            "const seen = new Set<string>(); seen.add(String(getWorktreePath()));\n"
        ),
    ),
    # #5ab1e0bd: a program run by tsx is not a shell script, and a string or template literal is data unless a process spawn takes it. The two lines are the shape that was refused: a string naming the worktrees directory and a template literal quoting a backquoted command.
    "data_strings.ts": (
        "npx tsx",
        (
            "const a = 'the production recorded-base wiring reads <main>/.git/rediacc-worktrees/<lease>.json';\n"
            "const b = `ci-runner: pid ${process.pid}; \\`kill -TERM ${process.pid}\\` stops this run without a receipt\\n`;\n"
            "const wt = 'git worktree add x';\n"
            "console.log(a, b, wt);\n"
        ),
    ),
    "data_strings_spawns_other.ts": (
        "npx tsx",
        (
            'import { execSync } from "node:child_process";\n'
            "const note = 'git worktree add x';\n"
            "console.log(note);\n"
            "execSync('git status');\n"
        ),
    ),
    # Review ba252d36.1 control: a `)` inside the spawn's literal is the literal's text, so the call's whole argument is read and the data string outside it stays data. A literal-blind count stops at that `)`, keeps the whole program in view and refuses this row (the reverse plant below).
    "spawn_paren_data.ts": (
        "npx tsx",
        (
            'import { execSync } from "node:child_process";\n'
            "const note = 'git worktree add x';\n"
            "console.log(note);\n"
            'execSync("echo ) done");\n'
        ),
    ),
    # #3e6de535: an edited scripts/ci-runner/path-trace.ts was refused (rc 2) with no worktree verb in it. Its message template naming the run.sh verb group (`./run.sh worktree lease`) licensed the `${fx}` holes of its traced git command to be filled with the verb, and a spawn of a variable argv kept the whole program in view. The lines below are copied from the file.
    "run_sh_subcommand.ts": (
        "npx tsx",
        (
            "import { spawnSync } from 'node:child_process';\n"
            "const whole = (m: string) => m;\n"
            "const shown = 'a', CARRY_EXEMPT_REL = 'b', fx = '/tmp/fx';\n"
            "whole(`reads untracked files no manifest node builds (${shown}); no needs edge, paths or whole-tree hash covers an untracked file, so this verdict is not a fix. Local state a clean checkout never has: delete it, or re-trace in a lease (./run.sh worktree lease). Output CI has too: add the gate to ${CARRY_EXEMPT_REL} with kind cache`);\n"
            "for (const a of [['init', '-q'], ['add', '-A']]) spawnSync('git', a, { cwd: fx });\n"
            "traceCommand(`git init -q ${fx} && git -C ${fx} read-tree --empty && git -C ${fx} ls-files -s >/dev/null && git ls-files -z >/dev/null && cat conf/x.txt >/dev/null`);\n"
        ),
    ),
    # Reviews ba63d1dc.1 and .2: the bare `./run.sh worktree ${sub}` hint is a template piece the JS scanner reads as prose and drops, as it drops the gen-docs piece (#90988086), so the twin is allowed BY the prose drop (the REVERSE plant "the JS scanner keeps a prose literal, the run.sh hint" refuses it again); its parenthesized twin in GIT_SHAPES_REFUSED reaches the narrowing and stays refused.
    "run_sh_hole_prose.ts": (
        "npx tsx",
        (
            "import { spawnSync } from 'node:child_process';\n"
            "const hint = `./run.sh worktree ${sub}`;\n"
            "const whole = (m: string) => m;\n"
            "const shown = 'a', CARRY_EXEMPT_REL = 'b', fx = '/tmp/fx';\n"
            "whole(`reads untracked files no manifest node builds (${shown}); no needs edge, paths or whole-tree hash covers an untracked file, so this verdict is not a fix. Local state a clean checkout never has: delete it, or re-trace in a lease (./run.sh worktree lease). Output CI has too: add the gate to ${CARRY_EXEMPT_REL} with kind cache`);\n"
            "for (const a of [['init', '-q'], ['add', '-A']]) spawnSync('git', a);\n"
            "traceCommand(`git init -q ${fx} && git -C ${fx} read-tree --empty && git -C ${fx} ls-files -s >/dev/null && git ls-files -z >/dev/null && cat conf/x.txt >/dev/null`);\n"
        ),
    ),
    # Review 273cb9be.1: one file per row, so each plant below flips exactly its own row. `_runs_git_phrase` has two skips that read the word as a name: `NAME_USE` covers the key row and the member-call row, and `MEMBER_OF` the member-read row, so the `NAME_USE` plant appears twice, once per row it allows. A property key (`NAME_USE`, the `:` with a value), a member call (`NAME_USE`, the `.`; `worktree.add(x)` itself is read as the phrase by `_spells_invocation`, so the row uses another member) and a member read (`MEMBER_OF`) beside a git call and a `Set.add` are no git invocation.
    "worktree_key.ts": (
        "npx tsx",
        GIT_SHAPE_HEAD + "const snap = { worktree: 1 };\nseen.add(1);\n",
    ),
    "worktree_member_call.ts": (
        "npx tsx",
        GIT_SHAPE_HEAD + "worktree.items.push(1);\n",
    ),
    "worktree_member_read.ts": (
        "npx tsx",
        GIT_SHAPE_HEAD + "seen.add(snap.worktree);\n",
    ),
}
GIT_SHAPES_REFUSED = {
    "generic_alias.ts": (
        "npx tsx",
        (
            "const pick = <H extends string>(xs: H[]): H[] => xs;\n"
            'const { execFileSync } = require("child_process");\n'
            'const verb = pick(["add"])[0];\n'
            'execFileSync("git", ["-c", "alias.wt=worktree", "wt", verb, "/p"]);\n'
        ),
    ),
    "bare_worktree_add.py": (
        "python3",
        'import subprocess\nsubprocess.run(["git", "worktree", "add", "/p"])\n',
    ),
    "git_worktree_add.ts": (
        "npx tsx",
        'import { execFileSync } from "child_process";\nexecFileSync("git", ["worktree", "add", "/p"]);\nconst worktreeSnapshot = 1;\n',
    ),
    "git_C_worktree_add.ts": (
        "npx tsx",
        'import { execFileSync } from "child_process";\nexecFileSync("git", ["-C", ".", "worktree", "add", "x"]);\nconst worktreeSnapshot = 1;\n',
    ),
    "spawn_literal.ts": (
        "npx tsx",
        'import { execSync } from "node:child_process";\nexecSync("git worktree add x");\n',
    ),
    "spawn_variable.ts": (
        "npx tsx",
        (
            'import { execSync } from "node:child_process";\n'
            "const c = 'git worktree add x';\nexecSync(c);\n"
        ),
    ),
    "spawn_alias.ts": (
        "npx tsx",
        ("import { execSync as run } from \"node:child_process\";\nrun('git worktree add x');\n"),
    ),
    "spawn_tag.ts": (
        "bun",
        'import { $ } from "bun";\nawait $`git worktree add x`;\n',
    ),
    "plain_shell.sh": ("bash", "git worktree add x\n"),
    # Review ba252d36.1: a parenthesis inside a literal does not close the spawn call, so the command after it stays in view. The first is the review's own line; the second leaves no word between the quote and the `)`, so only the literal-aware count keeps it refused.
    "spawn_paren_review.ts": (
        "npx tsx",
        'import { execSync } from "node:child_process";\nexecSync("git status ) ; git worktree add x");\n',
    ),
    "spawn_paren.ts": (
        "npx tsx",
        'import { spawnSync } from "node:child_process";\nspawnSync("sh", ["-c", ")true; git worktree add x"]);\n',
    ),
    # Reviews ba252d36.2 and 1e812a6a.1: a literal first argument with a bare name or a template hole after it builds the command from text the scoped reading cannot see, so the whole program stays in view.
    "spawn_name_arg.ts": (
        "npx tsx",
        (
            'import { execFileSync } from "node:child_process";\n'
            'const a = ["worktree", "add", "/p"];\nexecFileSync("git", a);\n'
        ),
    ),
    "spawn_hole_arg.ts": (
        "npx tsx",
        (
            'import { execSync } from "node:child_process";\n'
            "const w = 'worktree';\nexecSync(`git ${w} add x`);\n"
        ),
    ),
    # Review ba252d36.1 control: a `${}` hole holding a `)` in a spawned template stays fail-closed; the hole builds the command from text the scoped reading cannot see, so the whole program stays in view.
    "spawn_hole_paren.ts": (
        "npx tsx",
        (
            'import { execSync } from "node:child_process";\n'
            "const note = 'git worktree add x';\n"
            'execSync(`echo ${")"} done`);\n'
        ),
    ),
    # Review 1e812a6a.3: the template-literal twin of prose_verb.ts, handed to a spawn.
    "spawn_template_verb.ts": (
        "npx tsx",
        'require("child_process").execSync(`git status && echo the worktree we add here`);\n',
    ),
    # #3e6de535 twins: a bare `worktree` word, or a run.sh `worktree` whose next word is a hole in a literal that is not prose (its parenthesis keeps it from the prose drop), still licenses the holes of the traced command to be filled with the verb.
    "bare_word_holes.ts": (
        "npx tsx",
        (
            "import { spawnSync } from 'node:child_process';\n"
            "const sub = 'worktree';\n"
            "const whole = (m: string) => m;\n"
            "const shown = 'a', CARRY_EXEMPT_REL = 'b', fx = '/tmp/fx';\n"
            "whole(`reads untracked files no manifest node builds (${shown}); no needs edge, paths or whole-tree hash covers an untracked file, so this verdict is not a fix. Local state a clean checkout never has: delete it, or re-trace in a lease (./run.sh worktree lease). Output CI has too: add the gate to ${CARRY_EXEMPT_REL} with kind cache`);\n"
            "for (const a of [['init', '-q'], ['add', '-A']]) spawnSync('git', a);\n"
            "traceCommand(`git init -q ${fx} && git -C ${fx} read-tree --empty && git -C ${fx} ls-files -s >/dev/null && git ls-files -z >/dev/null && cat conf/x.txt >/dev/null`);\n"
        ),
    ),
    "run_sh_hole_holes.ts": (
        "npx tsx",
        (
            "import { spawnSync } from 'node:child_process';\n"
            "const hint = `(./run.sh worktree ${sub})`;\n"
            "const whole = (m: string) => m;\n"
            "const shown = 'a', CARRY_EXEMPT_REL = 'b', fx = '/tmp/fx';\n"
            "whole(`reads untracked files no manifest node builds (${shown}); no needs edge, paths or whole-tree hash covers an untracked file, so this verdict is not a fix. Local state a clean checkout never has: delete it, or re-trace in a lease (./run.sh worktree lease). Output CI has too: add the gate to ${CARRY_EXEMPT_REL} with kind cache`);\n"
            "for (const a of [['init', '-q'], ['add', '-A']]) spawnSync('git', a);\n"
            "traceCommand(`git init -q ${fx} && git -C ${fx} read-tree --empty && git -C ${fx} ls-files -s >/dev/null && git ls-files -z >/dev/null && cat conf/x.txt >/dev/null`);\n"
        ),
    ),
    # Review 387b773d.1: a `worktree` word a `git` word follows (no run.sh before it) still licenses the fill, the twin the run.sh narrowing replaced.
    "word_then_git_holes.ts": (
        "npx tsx",
        (
            "import { spawnSync } from 'node:child_process';\n"
            "const env = 'GIT_CONFIG_VALUE_0=worktree git';\n"
            "const whole = (m: string) => m;\n"
            "const shown = 'a', CARRY_EXEMPT_REL = 'b', fx = '/tmp/fx';\n"
            "whole(`reads untracked files no manifest node builds (${shown}); no needs edge, paths or whole-tree hash covers an untracked file, so this verdict is not a fix. Local state a clean checkout never has: delete it, or re-trace in a lease (./run.sh worktree lease). Output CI has too: add the gate to ${CARRY_EXEMPT_REL} with kind cache`);\n"
            "for (const a of [['init', '-q'], ['add', '-A']]) spawnSync('git', a);\n"
            "traceCommand(`git init -q ${fx} && git -C ${fx} read-tree --empty && git -C ${fx} ls-files -s >/dev/null && git ls-files -z >/dev/null && cat conf/x.txt >/dev/null`);\n"
        ),
    ),
    # Review 387b773d.2: `./run.sh worktree git` is dropped from the mention reading by OTHER_TOOL_SUBCOMMAND, and the git-invocation reading (`_runs_git_phrase`: `worktree` beside a `git` word) still refuses it.
    "run_sh_git_holes.ts": (
        "npx tsx",
        (
            "import { spawnSync } from 'node:child_process';\n"
            "const hint = `(./run.sh worktree git)`;\n"
            "const whole = (m: string) => m;\n"
            "const shown = 'a', CARRY_EXEMPT_REL = 'b', fx = '/tmp/fx';\n"
            "whole(`reads untracked files no manifest node builds (${shown}); no needs edge, paths or whole-tree hash covers an untracked file, so this verdict is not a fix. Local state a clean checkout never has: delete it, or re-trace in a lease (./run.sh worktree lease). Output CI has too: add the gate to ${CARRY_EXEMPT_REL} with kind cache`);\n"
            "for (const a of [['init', '-q'], ['add', '-A']]) spawnSync('git', a);\n"
            "traceCommand(`git init -q ${fx} && git -C ${fx} read-tree --empty && git -C ${fx} ls-files -s >/dev/null && git ls-files -z >/dev/null && cat conf/x.txt >/dev/null`);\n"
        ),
    ),
    # Review a6d0a620.1: an escape spells its character. `\x61dd` and `\u0061dd` read as a space made `run.sh worktree  dd`, which the run.sh narrowing dropped as another tool's verb; the bare template twin read `x61dd` as a word and was dropped as prose; a spawn literal's escape hid the verb from both phrase readings. Each was admitted before the decode (rc 0 against the guard at 7a28439045).
    "run_sh_escaped_holes.ts": (
        "npx tsx",
        (
            "import { spawnSync } from 'node:child_process';\n"
            "const hint = `(./run.sh worktree \\x61dd)`;\n"
            "const whole = (m: string) => m;\n"
            "const shown = 'a', CARRY_EXEMPT_REL = 'b', fx = '/tmp/fx';\n"
            "whole(`reads untracked files no manifest node builds (${shown}); no needs edge, paths or whole-tree hash covers an untracked file, so this verdict is not a fix. Local state a clean checkout never has: delete it, or re-trace in a lease (./run.sh worktree lease). Output CI has too: add the gate to ${CARRY_EXEMPT_REL} with kind cache`);\n"
            "for (const a of [['init', '-q'], ['add', '-A']]) spawnSync('git', a);\n"
            "traceCommand(`git init -q ${fx} && git -C ${fx} read-tree --empty && git -C ${fx} ls-files -s >/dev/null && git ls-files -z >/dev/null && cat conf/x.txt >/dev/null`);\n"
        ),
    ),
    "run_sh_escaped_u_holes.ts": (
        "npx tsx",
        (
            "import { spawnSync } from 'node:child_process';\n"
            "const hint = `(./run.sh worktree \\u0061dd)`;\n"
            "const whole = (m: string) => m;\n"
            "const shown = 'a', CARRY_EXEMPT_REL = 'b', fx = '/tmp/fx';\n"
            "whole(`reads untracked files no manifest node builds (${shown}); no needs edge, paths or whole-tree hash covers an untracked file, so this verdict is not a fix. Local state a clean checkout never has: delete it, or re-trace in a lease (./run.sh worktree lease). Output CI has too: add the gate to ${CARRY_EXEMPT_REL} with kind cache`);\n"
            "for (const a of [['init', '-q'], ['add', '-A']]) spawnSync('git', a);\n"
            "traceCommand(`git init -q ${fx} && git -C ${fx} read-tree --empty && git -C ${fx} ls-files -s >/dev/null && git ls-files -z >/dev/null && cat conf/x.txt >/dev/null`);\n"
        ),
    ),
    "run_sh_escaped_prose_holes.ts": (
        "npx tsx",
        (
            "import { spawnSync } from 'node:child_process';\n"
            "const hint = `./run.sh worktree \\x61dd`;\n"
            "const whole = (m: string) => m;\n"
            "const shown = 'a', CARRY_EXEMPT_REL = 'b', fx = '/tmp/fx';\n"
            "whole(`reads untracked files no manifest node builds (${shown}); no needs edge, paths or whole-tree hash covers an untracked file, so this verdict is not a fix. Local state a clean checkout never has: delete it, or re-trace in a lease (./run.sh worktree lease). Output CI has too: add the gate to ${CARRY_EXEMPT_REL} with kind cache`);\n"
            "for (const a of [['init', '-q'], ['add', '-A']]) spawnSync('git', a);\n"
            "traceCommand(`git init -q ${fx} && git -C ${fx} read-tree --empty && git -C ${fx} ls-files -s >/dev/null && git ls-files -z >/dev/null && cat conf/x.txt >/dev/null`);\n"
        ),
    ),
    "spawn_escaped.ts": (
        "npx tsx",
        'import { execSync } from "node:child_process";\nexecSync("git worktree \\x61dd /tmp/x");\n',
    ),
    "env_alias.sh": (
        "bash",
        "export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.wt GIT_CONFIG_VALUE_0=worktree\ngit wt add /x\n",
    ),
}
for shape_name, (_runner, shape_text) in {**GIT_SHAPES, **GIT_SHAPES_REFUSED}.items():
    pathlib.Path(FIXTURE_DIR, shape_name).write_text(shape_text, encoding="utf-8")
GIT_SHAPE_ROWS = [
    ("no git invocation: %s" % name, "%s %s/%s" % (runner, FIXTURE_DIR, name))
    for name, (runner, _text) in GIT_SHAPES.items()
]
REFUSED += [
    ("a git invocation: %s" % name, "%s %s/%s" % (runner, FIXTURE_DIR, name))
    for name, (runner, _text) in GIT_SHAPES_REFUSED.items()
]
# The JS helper is also caught by the text reading (`_text_verdict` folds the concatenation), so only the shell rows depend on the script arm alone.
SCRIPT_ARM_ROWS = [row for row in APART_ROWS if row[1].startswith("bash ")]
# #e1f04bb8: a flag, a config key or a longer word holding `worktree` is not the subcommand, so it licenses no fill of an unknown argv element or `%` placeholder. A lease's test-block_destructive_git_restore.py was refused as `git worktree add` on 2026-12-08 for these three strings beside its `_git(cwd, *argv)` helper, a `%`-formatted git command and a call spreading an unknown argv before `"add"`. The controls keep the same strings and helper and pass the verb's argv literally, and each is still refused.
NOT_SUBCOMMAND = (
    "import subprocess\nimport sys\n\n\n"
    "def _git(cwd, *argv):\n"
    '    return subprocess.run(["git", "-c", "user.name=Fixture", *argv], cwd=cwd, check=False)\n\n\n'
    "d = sys.argv[1]\n"
    'CASES = ["git restore --staged --worktree .", "git -C %s -c core.worktree=%s clean -fd" % (d, d)]\n'
    'ROOT = "rediacc-worktrees"\n'
    '_git(d, *sys.argv[3:], "add", "staged.txt")\n'
)
pathlib.Path(FIXTURE_DIR, "not_subcommand.py").write_text(NOT_SUBCOMMAND, encoding="utf-8")
NOT_SUBCOMMAND_ROW = (
    "a --worktree flag, a core.worktree key and a worktrees path beside a git *argv helper",
    "python3 %s/not_subcommand.py ." % FIXTURE_DIR,
)
for control_name, control_line in (
    ("not_subcommand_helper.py", '_git(sys.argv[1], "worktree", "add", sys.argv[2])\n'),
    (
        "not_subcommand_argv.py",
        'subprocess.run(["git", "worktree", "add", sys.argv[2]], check=False)\n',
    ),
):
    pathlib.Path(FIXTURE_DIR, control_name).write_text(
        NOT_SUBCOMMAND + control_line, encoding="utf-8"
    )
    REFUSED.append(
        (
            "the not-subcommand strings beside a literal worktree add: %s" % control_name,
            "python3 %s/%s . /tmp/x" % (FIXTURE_DIR, control_name),
        )
    )
# Reviews 8611c2f1.1/.2: a source escape is decoded to the character it spells before the word test. Measured before the fix, beside the same `*argv` helper: `"core\x2eworktree"` (an escaped dot) was refused at rc 2 because every escape read as a break, and `"\x77orktree"`, `"\u0077orktree"` and `"\167orktree"` (an escaped letter) were allowed at rc 0 because the escape was not decoded. `"git \x77orktree add"` and `"git\tworktree\tadd"` are controls refused before and after: the `ast` reading decodes the constant itself.
ESCAPE_BASE = NOT_SUBCOMMAND.split("CASES = ", 1)[0]
ESCAPE_TAIL = '_git(d, *sys.argv[3:], "add", "staged.txt")\n'
ESCAPE_FIXTURES = {
    "escape_dot.py": ('KEY = "core\\x2eworktree"\n', False),
    "escape_backslash.py": ('KEY = "a\\\\x77orktree"\n', False),
    "escape_hex_letter.py": ('SUB = "\\x77orktree"\n', True),
    "escape_unicode_letter.py": ('SUB = "\\u0077orktree"\n', True),
    "escape_octal_letter.py": ('SUB = "\\167orktree"\n', True),
    "escape_long_unicode_letter.py": ('SUB = "\\U00000077orktree"\n', True),
    "escape_named_letter.py": ('SUB = "\\N{LATIN SMALL LETTER W}orktree"\n', True),
    "escape_letter_command.py": ('CASES = ["git \\x77orktree add"]\n', True),
    "escape_tab_command.py": ('CASES = ["git\\tworktree\\tadd"]\n', True),
}
ESCAPE_ROWS = {}
for escape_name, (escape_line, escape_refused) in ESCAPE_FIXTURES.items():
    pathlib.Path(FIXTURE_DIR, escape_name).write_text(
        ESCAPE_BASE + escape_line + ESCAPE_TAIL, encoding="utf-8"
    )
    ESCAPE_ROWS[escape_name] = (
        "a source escape beside a git *argv helper: %s" % escape_name,
        "python3 %s/%s ." % (FIXTURE_DIR, escape_name),
    )
    if escape_refused:
        REFUSED.append(ESCAPE_ROWS[escape_name])
# The old reading, every escape a break and none decoded: the escaped dot is refused again and the escaped letters admitted again, so both sides are held BY `_decode_escape`.
ESCAPE_PLANT = (
    'bare = " " + SOURCE_ESCAPE.sub(_decode_escape, LEASE_ROOT_TEXT.sub(" ", text))',
    'bare = " " + SOURCE_ESCAPE.sub(" ", LEASE_ROOT_TEXT.sub(" ", text))',
)
FALSE_POSITIVES = [
    NOT_SUBCOMMAND_ROW,
    ESCAPE_ROWS["escape_dot.py"],
    ESCAPE_ROWS["escape_backslash.py"],
    (
        "a comment naming the tree beside git add",
        "python3 %s/selftest.py --selftest" % FIXTURE_DIR,
    ),
    PROSE_LABEL_ROW,
    PROSE_BUILT_ROW,
    ESCAPED_ROW,
    (
        "gc beside a $-path worklist --add",
        (
            "./run.sh worktree gc --write --id x && "
            'python3 "$CLAUDE_PROJECT_DIR"/.claude/hooks/stop/worklist.py --add abcd1234 a note'
        ),
    ),
    (
        "gc beside a $-path worklist tick",
        (
            "./run.sh worktree gc --write --id x; "
            "python3 $CLAUDE_PROJECT_DIR/.claude/hooks/stop/worklist.py --tick abcd1234 1f2e removed"
        ),
    ),
    # aeea89c4.3 controls: a known verb before the unknown piece names a command that is not the worktree verb, whatever the piece fills.
    (
        "a built command aimed at a lease, a known verb then an unknown argument",
        "python3 -c \"import os; v=input(); os.system('git -C .claude/worktrees/x status ' + v)\"",
    ),
    (
        "an argv aimed at a lease, a known verb then an unknown argument",
        "python3 -c \"import subprocess; v=input(); subprocess.run(['git','-C','.claude/worktrees/x','status',v])\"",
    ),
    # 8ca1d8ca.1 controls: a piece after the path's separator is its next component, and a piece followed by more of the path is inside it; neither is a verb slot (#7d3a5939 stays closed).
    (
        "an unknown lease name after the separator",
        "python3 -c \"import os; name=input(); os.system('git -C .claude/worktrees/' + name + ' add f')\"",
    ),
    (
        "a node lease name after the separator",
        "node -e \"const n=process.argv[1]; require('child_process').execSync('git -C .claude/worktrees/' + n + ' add f')\"",
    ),
    (
        "an unknown piece inside a lease name, the path going on",
        "python3 -c \"import os; x=input(); os.system(f'git -C .claude/worktrees/agent-{x}/sub add f')\"",
    ),
    # b66f5eee.1 controls: the lease-name builders a command really uses. The path going on after the piece keeps it inside the path, and an argv element cannot split into a second word whatever the name holds.
    (
        "a lease-name prefix piece, the path going on",
        "python3 -c \"import os; name=input(); os.system('git -C .claude/worktrees/agent-' + name + '/sub add f')\"",
    ),
    (
        "a lease-name prefix piece inside one argv element",
        "python3 -c \"import subprocess; name=input(); subprocess.run(['git','-C','.claude/worktrees/agent-' + name,'add','f'])\"",
    ),
    # e5ff36fc.1: `.claude/worktrees.py` is a file name, read as neither a lease root nor a mention of the verb, so an unknown built command beside it is not filled.
    (
        "a file named worktrees.py beside a built command",
        "python3 -c \"import os; x=input(); print('.claude/worktrees.py'); os.system('git ' + x)\"",
    ),
    # #7d3a5939: a lease path in a program is not a mention of the verb, so it licenses no argv or string fill.
    ("a program printing a lease path", "python3 -c \"print('.claude/worktrees/agent-x/file')\""),
    (
        "a lease path beside an argv with a variable git operand",
        (
            "python3 -c \"import subprocess,sys; print('.claude/worktrees/agent-x/f'); "
            "subprocess.run(['git','-C',sys.argv[1],'add','f'])\""
        ),
    ),
    (
        "a lease path beside a built git command",
        (
            "python3 -c \"import os; x=input(); print('.claude/worktrees/agent-x/f'); "
            "os.system('git ' + x)\""
        ),
    ),
    # e59de231.1 control: an unknown piece inside the lease path is no unknown verb.
    (
        "an unknown piece inside the lease path",
        "python3 -c \"import os; x=input(); os.system(f'git -C .claude/worktrees/{x} add f')\"",
    ),
]

# #3dc774ff: this file's own NAME holds `worktree` beside `add`, and three commands were refused on 2026-11-06 for naming it. The `$R` rows reach the `$`-path arm whatever the environment holds; the `$CLAUDE_PROJECT_DIR` rows are the spelling the lead types, resolved from the hook's own environment.
SELF = ".claude/rediacc_hooks/guards/test-%s.py" % STEM
WORKLIST = ".claude/hooks/stop/worklist.py"
pathlib.Path(FIXTURE_DIR, "quotes_path.py").write_text(
    "import subprocess\n\n"
    "subprocess.run(['python3', '-c', 'print(1)'], check=True)\n"
    "print(%r)\n" % (SELF + ":257"),
    encoding="utf-8",
)
NAME_ROWS = [
    (
        "a review-mark naming this file, $R",
        '%s $R/%s --review-mark d778be9d 3e0e50a8.1 not-a-bug %s:257 "a table row"'
        % ("python3", WORKLIST, SELF),
    ),
    (
        "an add-many heredoc naming it, $R",
        "python3 $R/%s --add-many d778be9d <<'EOF'\nfix the refusal of %s\nand of %s.py\nEOF"
        % (WORKLIST, SELF, STEM),
    ),
    ("an untracked script quoting the path", "python3 %s/quotes_path.py" % FIXTURE_DIR),
    # #91fcb384: the two `$R` rows above name this file joined by `_`, which the `$`-arm's word reading no longer takes as the phrase, so these twins name a file joined by `-` and keep the masking load-bearing.
    (
        "a review-mark naming a dashed file, $R",
        'python3 $R/%s --review-mark d778be9d 3e0e50a8.1 not-a-bug docs/worktree-add.md:3 "x"'
        % WORKLIST,
    ),
    (
        "an add-many heredoc naming a dashed file, $R",
        "python3 $R/%s --add-many d778be9d <<'EOF'\nfix docs/worktree-add.md\nEOF" % WORKLIST,
    ),
]
# The rows the file-name masking alone admits: the joined `$R` names are admitted by the word reading as well (#91fcb384).
JOINED_NAME_ROWS = ("a review-mark naming this file, $R", "an add-many heredoc naming it, $R")
NAME_PLANT_ROWS = [r for r in NAME_ROWS if r[0] not in JOINED_NAME_ROWS]
SESSION_ROWS = [
    (
        "a review-mark naming this file",
        'python3 "$CLAUDE_PROJECT_DIR"/%s --review-mark d778be9d 3e0e50a8.1 not-a-bug %s:257 "x"'
        % (WORKLIST, SELF),
    ),
    (
        "an add-many heredoc naming it",
        "python3 \"$CLAUDE_PROJECT_DIR\"/%s --add-many d778be9d <<'EOF'\nfix %s\nEOF"
        % (WORKLIST, SELF),
    ),
    (
        "prose naming the phrase, to worklist",
        'python3 "${CLAUDE_PROJECT_DIR}"/%s --add d778be9d "never run git worktree add here"'
        % WORKLIST,
    ),
]
DATA_ROWS = [
    (
        "the review-mark, a literal path",
        "python3 %s --review-mark a b not-a-bug %s:257 x" % (WORKLIST, SELF),
    ),
    ("a grep of this file", "grep -n worktree %s" % SELF),
    ("a cat of this file", "cat %s" % SELF),
    ("pytest on this file", "python3 -m pytest %s" % SELF),
    ("git log of this file", "git log --oneline -- %s" % SELF),
    ("git show of this file", "git show HEAD:%s | head -5" % SELF),
    ("git diff of this file", "git diff -- %s" % SELF),
]
# The evasions the narrowing must not open: a word bash expands, an alias, a function's arguments, a run-time verb, and a script written and run in one command, by name or with the phrase in its code.
pathlib.Path(FIXTURE_DIR, "named_worktree_add.py").write_text(
    "import subprocess\nsubprocess.run(['git', 'worktree', 'add', '/tmp/x'])\n", encoding="utf-8"
)
EVASION_ROWS = [
    ("the verb in a variable", "w=worktree; git $w add x"),
    ("the verb in a braced, quoted variable", 'w=worktree; git "${w}" add x'),
    ("the sub-verb in a variable", "v=add; git worktree $v x"),
    ("git itself in a variable", "G=git; $G worktree add x"),
    ("-C before the verb", "git -C . worktree add x"),
    ("eval", 'eval "git worktree add x"'),
    ("sh -c", "sh -c 'git worktree add x'"),
    ("an alias on the run", "git -c alias.wt=worktree wt add x"),
    ("a shell alias on the run", "git -c 'alias.wt=!git worktree add' wt x"),
    (
        "an alias in the environment",
        "GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=alias.wt GIT_CONFIG_VALUE_0=worktree git wt add x",
    ),
    ("a function's arguments", 'f(){ git worktree "$@"; }; f add x'),
    ("a run-time verb", "git $(echo worktree) add x"),
    (
        "a script written and run in one command",
        "cat > %s/s.sh <<'EOF'\ngit worktree add x\nEOF\nbash %s/s.sh" % (FIXTURE_DIR, FIXTURE_DIR),
    ),
    (
        "a script named for the phrase that runs it",
        "python3 %s/named_worktree_add.py" % FIXTURE_DIR,
    ),
    (
        "this file copied and run",
        "cp %s %s/c.py; python3 %s/c.py" % (SELF, FIXTURE_DIR, FIXTURE_DIR),
    ),
    ("this file copied to a $-path and run", "cp %s $G/c.py; python3 $G/c.py" % SELF),
    (
        "a reassigned project dir",
        "CLAUDE_PROJECT_DIR=%s; printf 'git worktree add x' > %s/p.py; python3 $CLAUDE_PROJECT_DIR/p.py"
        % (FIXTURE_DIR, FIXTURE_DIR),
    ),
]
REFUSED += EVASION_ROWS
# The rows only the run walk refuses: each ran with rc 0 at 1f1bc3e90.
WALK_ROWS = (
    "the verb in a variable",
    "the verb in a braced, quoted variable",
    "an alias on the run",
    "an alias in the environment",
    "a function's arguments",
)
# The $-path arm's own false positives, through a variable the environment never holds, so they reach the narrowed line below whatever CLAUDE_PROJECT_DIR is (the rows above it resolve to a literal path).
DOLLAR_FALSE_POSITIVES = [
    (
        "gc beside a $R worklist --add",
        "./run.sh worktree gc --write --id x && python3 $R/%s --add a b" % WORKLIST,
    ),
    (
        "gc beside a $R worklist tick",
        "./run.sh worktree gc --write --id x; python3 $R/%s --tick a 1f removed" % WORKLIST,
    ),
]
# #91fcb384: words that only CONTAIN the letters, each refused before the fix (the guard's own name joined by `_`, `worktrees` beside `address`). The first three are the measured misfire's shapes: a `$W` script path after an earlier write, unassigned, and from a substitution; the last reaches the broad `_could_spell` through an unknown git verb.
WORD_ROWS = [
    (
        "the guard's name in a review mark, after a write",
        "printf x > %s/m.txt; W=%s; python3 $W --review-mark d778be9d e8851dda.3 not-a-bug "
        "'the review read ... block_worktree_add ...'" % (FIXTURE_DIR, WORKLIST),
    ),
    (
        "the guard's name in a review mark, $W unassigned",
        (
            "python3 $W --review-mark d778be9d e8851dda.3 not-a-bug "
            "'the review read ... block_worktree_add ...'"
        ),
    ),
    (
        "the guard's name in a review mark, $W from a substitution",
        "W=$(git rev-parse --show-toplevel)/%s; python3 $W --review-mark d778be9d e8851dda.3 "
        "not-a-bug 'the review read ... block_worktree_add ...'" % WORKLIST,
    ),
    (
        "an unknown git verb beside the guard's name",
        "git $(echo status) --short; echo block_worktree_add",
    ),
    # The fifth row, `cat $X > $G/b.sh; bash $G/b.sh 'the worktrees address it'`, is refused since #30cffe10 for the unread write alone (REWRITE_ROWS), whatever its words.
]
# #91fcb384: a program name the walk cannot know is judged as git. Each ran with rc 0 before.
UNKNOWN_PROGRAM_ROWS = [
    ("the program from a substitution", "W=$(echo git); $W worktree add x"),
    ("the program an unset variable", '"$G" worktree add x'),
    (
        "the program from a substitution, a lease verb",
        "W=$(echo git); $W worktree remove .claude/worktrees/x",
    ),
]
REFUSED += UNKNOWN_PROGRAM_ROWS
# #e262d96e: a program name whose last path part the walk cannot know stays a possible git, through a variable, a glob or a brace; these reach `_may_be_git`'s last line, so they join the plant below that takes it out. A command substitution in the program position (`$(echo git) worktree add x`, `$D/$(echo git) worktree add x`) is the same unknown program and must be refused: SUBST_PROGRAM_ROWS. Measured 2026-12-09 on this guard: both ran with rc 0, because `shellscan.every_run` dropped the outer run whenever its name word's source held a space and yielded only the inner `echo git` (#2f71a5d3; review c17b78d5.1 found the row deleted rather than the scanner fixed). The scanner fix is 8c8eb25da4 in lease d778be9d-1229. On a scanner that keeps the outer run the rows are strict REFUSED rows and join the plant; on one that drops it they are reported as expected-refused at the end of the run, so the gap stays visible until that lease lands.
UNKNOWN_LAST_PART_ROWS = [
    ("the last path part a variable", 'D=/usr/bin; "$D/$G" worktree add x'),
    ("the last path part a glob", "$D/gi? worktree add x"),
    ("the last path part a brace", "$D/{git,x} worktree add x"),
]
UNKNOWN_PROGRAM_ROWS = [*UNKNOWN_PROGRAM_ROWS, *UNKNOWN_LAST_PART_ROWS]
REFUSED += UNKNOWN_LAST_PART_ROWS
SUBST_PROGRAM_ROWS = [
    ("the program a substitution", "$(echo git) worktree add x"),
    ("the last path part a substitution", "$D/$(echo git) worktree add x"),
]
# Does the scanner keep a run whose program name is a command substitution (#2f71a5d3)? Without the fix `$(echo git) status` walks only the inner `echo git`.
SCANNER_KEEPS_SUBST_NAME = len(guard.shellscan.every_run("$(echo git) status")) == 2
EXPECTED_REFUSED = [] if SCANNER_KEEPS_SUBST_NAME else list(SUBST_PROGRAM_ROWS)
if SCANNER_KEEPS_SUBST_NAME:
    UNKNOWN_PROGRAM_ROWS = [*UNKNOWN_PROGRAM_ROWS, *SUBST_PROGRAM_ROWS]
    REFUSED += SUBST_PROGRAM_ROWS
# #5bf7c67f: a git verb the walk cannot know was doubted beside a LEASE verb word anywhere in the text, and the git arm refused it as `worktree add`. An edited lease_weight.py was refused at rc 2 (lease d778be9d-1215, 2026-12-13): its docstring, read as a command line, held a run named by a backtick substitution (`(\`pool.ts\`, \`WORKER_MB\` per ...`), the prose `./run.sh worktree proof` and the word `move` in an unrelated sentence. A lease verb is evidence only for a run whose own words name a lease tree; `add` or `create` anywhere still is.
UNKNOWN_VERB_DIR = tempfile.mkdtemp(prefix="guard-unknown-verb-")
atexit.register(shutil.rmtree, UNKNOWN_VERB_DIR, ignore_errors=True)
UNKNOWN_VERB_PROSE = (
    "The runner sizes a grant by memory (`pool.ts`, `WORKER_MB` per granted worker). "
    "A `./run.sh worktree proof` run keeps full weight, and a second scope would %s."
)
for _name, _tail in (
    ("prose_move.py", "move the run out of its cap"),
    ("prose_add.py", "add the run to its cap"),
):
    pathlib.Path(UNKNOWN_VERB_DIR, _name).write_text(
        '"""%s"""\nprint(1)\n' % (UNKNOWN_VERB_PROSE % _tail), encoding="utf-8"
    )
UNKNOWN_VERB_ALLOWED = [
    (
        "an edited script whose prose holds an unknown git verb beside `move`",
        "python3 %s/prose_move.py" % UNKNOWN_VERB_DIR,
    ),
]
REFUSED += [
    # The doubt keeps `add`: the same prose with `add` stays refused.
    (
        "an edited script whose prose holds an unknown git verb beside `add`",
        "python3 %s/prose_add.py" % UNKNOWN_VERB_DIR,
    ),
    # A lease verb after an unknown verb is still refused when the run names a lease tree.
    (
        "an unknown git verb, a lease verb on a lease path",
        "git $(echo worktree) remove .claude/worktrees/x",
    ),
    # b0498b49.1: the words an alias expands to are the run's words.
    (
        "an alias to an unknown verb, its lease path in the alias",
        'W=$(echo worktree); git -c "alias.x=$W remove .claude/worktrees/x" x',
    ),
    (
        "an unknown git verb, a lease verb run inside a lease",
        "git -C .claude/worktrees/x $(echo worktree) prune",
    ),
]
# 36e4fc52.1: a bare lease name is the suffix git resolves, so it is lease evidence too; driven on the helper with a name passed in, as HELPER drives `names_lease`. Each `want` False row is a control: a name that is not a lease, or no lease verb operand at all.
LEASE_EVIDENCE_HELPER = [
    ("git $(echo worktree) remove w2-proof", ["w2-proof", "w9"], True),
    ("git $(echo worktree) move worktrees/w2-proof /tmp/y", ["w2-proof"], True),
    ("git $(echo worktree) remove w2-proof", ["other"], False),
    ("git $(echo worktree) remove .claude/worktrees/x", [], True),
    ("git $(echo worktree) remove /tmp/w2-proof", ["w2-proof"], False),
    ("git $(echo status) --short", ["w2-proof"], False),
]
REFUSED += [
    ("the last path part git, a variable directory", '"$D/git" worktree add x'),
    ("the last path part git, an assigned name", 'B=git; "$D/$B" worktree add x'),
    ("the last path part git, env and -C", "GIT_DIR=x $D/git -C . worktree add x"),
]

# #e262d96e: with run.sh edited, every `./run.sh` call was refused as "git" (measured 2026-12-09 in lease d778be9d-1222, `./run.sh worktree leases` and `./run.sh worktree commit` rc 2). An edited router is read as a shell script, its `exec "$ROOT_DIR/.ci/media/media-entry.sh" "$@"` was judged a git run with a verb it cannot know, and the file "could spell" the phrase from a `worktree` in one comment and a `move` in another. ROUTER_DIR holds an untracked router of that shape and an untracked copy of the real run.sh, so both are read the way an edited run.sh is. The controls below keep a script whose forwarded program may be git refused.
ROUTER_DIR = tempfile.mkdtemp(prefix="guard-router-")
atexit.register(shutil.rmtree, ROUTER_DIR, ignore_errors=True)
ROUTER_TEXT = (
    "#!/bin/bash\n"
    "# the dispatcher served service, account, worktree and devbox verbs\n"
    "set -euo pipefail\n"
    'ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"\n'
    'main() {\n    case "${1:-}" in\n'
    '        www) exec "$ROOT_DIR/.ci/media/media-entry.sh" "$@" ;;\n'
    '        *) PYTHONPATH="$ROOT_DIR/.ci" exec python3 -m rediacc_ci "$@" ;;\n'
    "    esac\n}\n"
    "# splitting it was the only maintainability move left\n"
    'main "$@"\n'
)
os.makedirs(os.path.join(ROUTER_DIR, "shape"))
os.makedirs(os.path.join(ROUTER_DIR, "real"))
pathlib.Path(ROUTER_DIR, "shape", "run.sh").write_text(ROUTER_TEXT, encoding="utf-8")
pathlib.Path(ROUTER_DIR, "real", "run.sh").write_text(
    (REPO_ROOT / "run.sh").read_text(encoding="utf-8") + "# edited\n", encoding="utf-8"
)
for _router in ("shape", "real"):
    os.chmod(os.path.join(ROUTER_DIR, _router, "run.sh"), 0o700)
for _name, _text in (
    ("forward_var.sh", ROUTER_TEXT.replace(".ci/media/media-entry.sh", "$TOOL")),
    ("forward_git.sh", ROUTER_TEXT.replace(".ci/media/media-entry.sh", "bin/git")),
    ("forward_glob.sh", ROUTER_TEXT.replace(".ci/media/media-entry.sh", "bin/gi?")),
):
    pathlib.Path(ROUTER_DIR, _name).write_text(_text, encoding="utf-8")
# A script re-running itself through the memory-cap wrapper names `$0` as the command: no git run, though the script spells worktree and a verb.
pathlib.Path(ROUTER_DIR, "reexec_self.sh").write_text(
    'ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"\n'
    'if [[ "${1:-}" == worktree && -z "${W:-}" ]]; then\n'
    '  exec python3 "$ROOT_DIR/.ci/rediacc_ci/dev/lease_weight.py" "$ROOT_DIR" "$0" "$@"\nfi\n'
    'case "${2:-}" in leases | proof | create) echo "$2" ;; esac\n',
    encoding="utf-8",
)
ROUTER_ROWS = [
    (
        "an edited router: %s %s" % (which, verb),
        "%s/%s/run.sh %s" % (ROUTER_DIR, which, verb),
    )
    for which in ("shape", "real")
    for verb in ("worktree commit --msg - -- a.py", "worktree leases", "ci --narrow")
]
ROUTER_ROWS += [
    ("a script re-running itself through lease_weight ($0)", "bash %s/reexec_self.sh" % ROUTER_DIR),
    (
        "an edited router, run by bash",
        "bash %s/real/run.sh worktree commit --msg - -- a.py" % ROUTER_DIR,
    ),
    (
        "an edited router beside a python -c naming worktree and proof",
        "%s/real/run.sh worktree leases 2>&1 | tail -3; PYTHONPATH=.ci python3 -c "
        '"from rediacc_ci.dev import lease_weight as lw; '
        "print(lw.plan(['run.sh', 'worktree', 'proof', 'cycle'], None))\"" % ROUTER_DIR,
    ),
    (
        "a python -c naming worktree and proof",
        (
            'PYTHONPATH=.ci python3 -c "from rediacc_ci.dev import lease_weight as lw; '
            "print(lw.plan(['run.sh', 'worktree', 'proof', 'cycle'], None))\""
        ),
    ),
]
REFUSED += [
    ("a forwarding script, the program a variable", "bash %s/forward_var.sh www x" % ROUTER_DIR),
    ("a forwarding script, the program git by path", "bash %s/forward_git.sh www x" % ROUTER_DIR),
    ("a forwarding script, the program a glob", "bash %s/forward_glob.sh www x" % ROUTER_DIR),
]
# 8be36133.1: a literal last path part runs that file only when the directory in front of it cannot split into several words. Unquoted, `$D/x worktree add y` with D holding `git -C .` runs `git -C ./x worktree add y`, and a brace can put `git` last (`{,a/}git` is `git a/git`). Each was allowed by the literal-last-part branch before; a quoted directory stays admitted (the controls in ALLOWED, and the router rows above).
SPLIT_DIRECTORY_ROWS = [
    ("an unquoted directory variable", "$D/x worktree add y"),
    ("an unquoted braced directory variable", "${D}/x worktree add y"),
    ("an unquoted directory substitution", "$(pwd)/x worktree add y"),
    ("a brace that puts git last", "{,a/}git worktree add x"),
    ("a brace in the directory", "/usr/{bin,x}/x worktree add y"),
    ("a glob in the directory", "/usr/b*/x worktree add y"),
    (
        "a forwarding script, the directory unquoted",
        "bash %s/forward_unquoted.sh www x" % ROUTER_DIR,
    ),
]
pathlib.Path(ROUTER_DIR, "forward_unquoted.sh").write_text(
    ROUTER_TEXT.replace(
        'exec "$ROOT_DIR/.ci/media/media-entry.sh"', "exec $ROOT_DIR/.ci/media/media-entry.sh"
    ),
    encoding="utf-8",
)
REFUSED += SPLIT_DIRECTORY_ROWS
SPLIT_DIRECTORY_CONTROLS = [
    ("a quoted directory variable", '"$D/x" worktree add y'),
    ("a quoted directory, the last part outside", '"$D"/x worktree add y'),
    ("a single-quoted literal directory", "'$D'/x worktree add y"),
]
# #2f71a5d3: a program name that IS a command substitution. shellscan dropped the outer run whenever the name's source text held a space, so only the inner `echo git` was walked; each ran with rc 0 before the scanner kept it as an unknown program.
SUBST_NAME_ROWS = [
    ("the program a bare substitution", "$(echo git) worktree add x"),
    ("the program a substitution after a path", "$D/$(echo git) worktree add x"),
    ("the program a backquoted substitution", "`echo git` worktree add x"),
    ("the program a quoted substitution", '"$(echo git)" worktree add x'),
    ("the program a substitution printing a path", "$(echo /usr/bin/git) worktree add x"),
    ("the program a default holding a substitution", "${G:-$(echo git)} worktree add x"),
    ("the program a quoted path with a space", '"/tmp/a b/git" worktree add x'),
    ("run.sh under a substitution", "$(git rev-parse --show-toplevel)/run.sh worktree create x"),
]
REFUSED += SUBST_NAME_ROWS
# The harmless shapes the kept run must not turn into refusals.
SUBST_NAME_CONTROLS = [
    ("a substitution as an argument", "echo $(date)"),
    ("an assignment-only substitution", "x=$(git rev-parse HEAD)"),
    ("a substitution program reading a version", "$(command -v git) --version"),
    ("a substitution program, another git verb", "$(echo git) status"),
]
# #91fcb384 controls: the word reading leaves a script the hook cannot read refused when the command spells the phrase, and a file name joined by `_` stays evidence for an unread write.
UNREAD_ROWS = [
    ("an unread script, the phrase typed", "python3 <(printf 'git worktree add x')"),
    ("an unread write, a joined file name", "cat $X > $G/u.sh; bash $G/u.sh named_worktree_add.py"),
    # Since #30cffe10 the row above is refused for the unread write alone, so the file-name branch of `_could_spell` is proved by an unknown git verb.
    (
        "an unknown git verb beside a joined file name",
        "git $(echo status) --short; echo named_worktree_add.py",
    ),
]
REFUSED += UNREAD_ROWS

# #a43284ad (operator ruling 2026-12-07): the script arm reads the SHAPE of a git run of the verb, not the two words anywhere. Two lease writers were refused that day: an appended-then-run Python file holding `.claude/worktrees` and `names.add(p)`, and an edited suite holding `./run.sh worktree commit` (as text and as argv) beside a helper `def add(...)`. Each real spelling below is still refused.
SHAPE_FIXTURES = {
    "shape_dash_c.sh": "git -C /tmp/r worktree add /tmp/x\n",
    "shape_var.py": (
        "import subprocess\nimport sys\n\n"
        'W = "worktree"\n'
        'subprocess.run(["git", W, *sys.argv[1:]], check=False)\n'
        'USAGE = "add"\n'
    ),
    "shape_var.sh": 'w=worktree\ngit $w "$@"\necho add\n',
    "shape_argv_dash_c.py": (
        "import subprocess\nimport sys\n\n"
        'subprocess.run(["git", "-C", sys.argv[1], "worktree", *sys.argv[2:]], check=False)\n'
        'VERBS = ("add",)\n'
    ),
    "sanctioned_commit.py": (
        "import subprocess\n"
        'COMMIT = ["./run.sh", "worktree", "commit", "--msg", "m", "--", "a"]\n'
        'COMMIT_TEXT = "./run.sh worktree commit --msg m -- a"\n\n\n'
        "def add(gid, *fields):\n    return [gid, *fields]\n\n\n"
        'subprocess.run(["git", "status"], check=False)\n'
        'print(add("x"), COMMIT, COMMIT_TEXT)\n'
    ),
}
for shape_name, shape_text in SHAPE_FIXTURES.items():
    pathlib.Path(FIXTURE_DIR, shape_name).write_text(shape_text, encoding="utf-8")
REFUSED += [
    ("shape: git -C x worktree add in a script", "bash %s/shape_dash_c.sh" % FIXTURE_DIR),
    ("shape: a python variable holding worktree", "python3 %s/shape_var.py" % FIXTURE_DIR),
    ("shape: a shell variable holding worktree", "bash %s/shape_var.sh" % FIXTURE_DIR),
    ("shape: an argv with -C before worktree", "python3 %s/shape_argv_dash_c.py" % FIXTURE_DIR),
]
CTX_APPEND = (
    "cat >> %s/ctx_budget.py <<'EOF'\n"
    "def lease_names(root):\n"
    "    names = set()\n"
    '    for p in (root / ".claude" / "worktrees").iterdir():\n'
    "        names.add(p.name)\n"
    "    return names\n"
    "EOF\n"
    "python3 %s/ctx_budget.py"
) % (FIXTURE_DIR, FIXTURE_DIR)
SHAPE_ALLOWED = [
    ("shape: appended python naming leases and set.add", CTX_APPEND),
    (
        "shape: run.sh worktree commit beside def add",
        "python3 %s/sanctioned_commit.py" % FIXTURE_DIR,
    ),
]

# #30cffe10: ONE COMMAND THAT EDITS A SCRIPT AND THEN RUNS IT. The hook reads the script before the command runs, so an earlier clause that rewrites it with bytes the hook cannot know ran unjudged: each row below was rc 0 at 74314c2fd9 (a lease writer got through the same way). The disk copies are clean, so only the write can carry the verb. A write whose bytes the hook knows exactly (a quoted heredoc, a literal printf, a copy of a readable file) is still judged on those bytes, and an append on the disk text plus the appended text.
REWRITE_FIXTURES = {
    "rw_sed.sh": "echo hi\n",
    "rw_perl.sh": "echo hi\n",
    "rw_py.sh": "echo hi\n",
    "rw_node.sh": "echo hi\n",
    "rw_awk.sh": "echo hi\n",
    "rw_tee.sh": "echo hi\n",
    "rw_cp.sh": "echo hi\n",
    "rw_mv.sh": "echo hi\n",
    "rw_built.sh": "echo hi\n",
    "rw_heredoc.sh": "echo hi\n",
    "rw_unknown.sh": "echo hi\n",
    "rw_var.sh": "echo hi\n",
    "rw_tool.sh": "echo hi\n",
    "rw_sed.py": "print(1)\n",
    "rw_echo.py": "print(1)\n",
    "rw_stdin.py": "print(1)\n",
    "rw_append.sh": "W=worktree\n",
    "rw_clean.sh": "echo hi\n",
    "rw_other.txt": "a\n",
    "rw_printf.py": "print(1)\n",
}
for rw_name, rw_text in REWRITE_FIXTURES.items():
    pathlib.Path(FIXTURE_DIR, rw_name).write_text(rw_text, encoding="utf-8")
RW = FIXTURE_DIR
# An untracked memory-cap wrapper at a path that resolves (review ae724e84.1).
os.makedirs(os.path.join(FIXTURE_DIR, ".ci", "rediacc_ci", "dev"), exist_ok=True)
pathlib.Path(FIXTURE_DIR, ".ci", "rediacc_ci", "dev", "lease_weight.py").write_text(
    "import sys\n", encoding="utf-8"
)
# A tracked script run by path, read from the checkout the guard runs in (cwd ROOT, CLAUDE_PROJECT_DIR ROOT).
WAKE = ".claude/hooks/stop/wl_wake.py"
REWRITE_ROWS = [
    (
        "rewrite: sed -i then bash",
        "sed -i 's/hi/there/' %s/rw_sed.sh; bash %s/rw_sed.sh" % (RW, RW),
    ),
    (
        "rewrite: sed -i then sh, chained",
        "sed -i 's/hi/x/' %s/rw_sed.sh && sh %s/rw_sed.sh" % (RW, RW),
    ),
    (
        "rewrite: sed -i then source",
        "sed -i 's/hi/x/' %s/rw_sed.sh; source %s/rw_sed.sh" % (RW, RW),
    ),
    (
        "rewrite: sed -i then python",
        "sed -i 's/1/2/' %s/rw_sed.py; python3 %s/rw_sed.py" % (RW, RW),
    ),
    (
        "rewrite: perl -pi then bash",
        "perl -pi -e 's/hi/x/' %s/rw_perl.sh; bash %s/rw_perl.sh" % (RW, RW),
    ),
    (
        "rewrite: python -c writes then bash",
        'python3 -c \'open("%s/rw_py.sh","w").write("x")\'; bash %s/rw_py.sh' % (RW, RW),
    ),
    (
        "rewrite: node -e writes then bash",
        'node -e \'require("fs").writeFileSync("%s/rw_node.sh","x")\'; bash %s/rw_node.sh'
        % (RW, RW),
    ),
    (
        "rewrite: awk redirect then bash",
        "awk 1 %s/rw_clean.sh > %s/rw_awk.sh; bash %s/rw_awk.sh" % (RW, RW, RW),
    ),
    (
        "rewrite: tee from a file then bash",
        "tee %s/rw_tee.sh < /etc/hostname; bash %s/rw_tee.sh" % (RW, RW),
    ),
    ("rewrite: cp of an unknown source", 'cp "$X" %s/rw_cp.sh && bash %s/rw_cp.sh' % (RW, RW)),
    ("rewrite: mv of an unknown source", 'mv "$X" %s/rw_mv.sh && bash %s/rw_mv.sh' % (RW, RW)),
    (
        "rewrite: a built verb echoed in",
        "x=$(printf 'git worktree %%s x' add); echo \"$x\" > %s/rw_built.sh; bash %s/rw_built.sh"
        % (RW, RW),
    ),
    (
        "rewrite: an unquoted heredoc with a substitution",
        "cat > %s/rw_heredoc.sh <<EOF\n$(printf 'git %%s add x' worktree)\nEOF\nbash %s/rw_heredoc.sh"
        % (RW, RW),
    ),
    (
        "rewrite: an in-place edit of a path the walk cannot expand",
        "sed -i 's/hi/x/' \"$F\"; bash %s/rw_unknown.sh" % RW,
    ),
    (
        "rewrite: sed -i then a $-path run",
        "G=%s; sed -i 's/hi/x/' $G/rw_var.sh; bash $G/rw_var.sh" % RW,
    ),
    (
        "rewrite: an unread write then a $-path run",
        "cat $X > $G/b.sh; bash $G/b.sh 'the worktrees address it'",
    ),
    (
        "rewrite: a program handed the script's path",
        "python3 %s/rw_gen.py %s/rw_tool.sh; bash %s/rw_tool.sh" % (RW, RW, RW),
    ),
    (
        "rewrite: a pipeline producer into tee",
        "curl -s https://x.invalid/a | tee %s/rw_tee.sh; bash %s/rw_tee.sh" % (RW, RW),
    ),
    (
        "rewrite: inside bash -c",
        "bash -c \"sed -i 's/hi/x/' %s/rw_sed.sh; bash %s/rw_sed.sh\"" % (RW, RW),
    ),
    (
        "rewrite: an append completing the verb on disk",
        "printf 'git $W add x\\n' >> %s/rw_append.sh; bash %s/rw_append.sh" % (RW, RW),
    ),
    (
        "rewrite: an unread heredoc written then run",
        "cat > %s/rw_heredoc.sh <<EOF\n$X\nEOF\nbash %s/rw_heredoc.sh" % (RW, RW),
    ),
    (
        "rewrite: an unknown echo into a python script",
        'echo "$X" > %s/rw_echo.py; python3 %s/rw_echo.py' % (RW, RW),
    ),
    (
        "rewrite: python reads a program on stdin that writes the script",
        "python3 - <<'EOF'\nopen('%s/rw_stdin.py', 'w').write('x')\nEOF\npython3 %s/rw_stdin.py"
        % (RW, RW),
    ),
    # An untracked program: a tracked one unchanged from HEAD, handed the path with no write word, is a reader since #97a7d5cc ("checker, not writer" controls).
    (
        "rewrite: a script run with its own path as an argument, two spellings",
        'python3 %s/rw_reader.py %s/rw_reader.py & python3 "$R"/rw_reader.py X' % (RW, RW),
    ),
    # #a2b0b46a: the writers the misfire fix below must keep. An unknown part before a literal tail still names the script, a tool write among a run's words still counts beside a redirect, and a wrapper path that resolves to no tracked lease_weight.py is not the wrapper.
    (
        "rewrite: printf of an unknown value",
        'printf "$X" > %s/rw_printf.py; python3 %s/rw_printf.py' % (RW, RW),
    ),
    ("rewrite: sed -i of $F/<script>", "sed -i 's/hi/x/' $F/rw_sed.sh; bash %s/rw_sed.sh" % RW),
    (
        "rewrite: tee $F beside a redirect",
        "tee $F < /etc/hostname > %s/rw_other.txt; bash %s/rw_tee.sh" % (RW, RW),
    ),
    (
        "rewrite: a $L wrapper outside the repository",
        "L=%s; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L python3 %s/rw_sed.py"
        % (RW, RW),
    ),
    # Review 02c0159f.1: the repository's wrapper by a `$L` path skips only its own argv word check. The command it launches is a run of its own, so a write that command makes is refused as it is without the wrapper.
    (
        "rewrite: sed -i launched by the $L wrapper",
        "L=%s; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L sed -i 's/hi/x/' %s/rw_sed.sh;"
        " bash %s/rw_sed.sh" % (ROOT, RW, RW),
    ),
    (
        "rewrite: tee launched by the $L wrapper",
        "L=%s; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L tee %s/rw_tee.sh"
        " < /etc/hostname; bash %s/rw_tee.sh" % (ROOT, RW, RW),
    ),
    (
        "rewrite: cp launched by the $L wrapper",
        "L=%s; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L cp /etc/hostname %s/rw_cp.sh;"
        " bash %s/rw_cp.sh" % (ROOT, RW, RW),
    ),
    (
        "rewrite: an unlisted tool launched by the $L wrapper",
        "L=%s; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L ./mytool %s/rw_unknown.sh;"
        " bash %s/rw_unknown.sh" % (ROOT, RW, RW),
    ),
    # #a43284ad: a wrapper by a root the hook cannot expand drops only the launched words from its own argv check; what the launched command writes, and a write beside it, are refused as before.
    (
        "rewrite: an unlisted tool launched by a $PWD wrapper",
        "L=$PWD; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L ./mytool %s/rw_unknown.sh;"
        " bash %s/rw_unknown.sh" % (RW, RW),
    ),
    (
        "rewrite: sed -i launched by a $PWD wrapper",
        "L=$PWD; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L sed -i 's/hi/x/'"
        " %s/rw_sed.sh; bash %s/rw_sed.sh" % (RW, RW),
    ),
    (
        "rewrite: a $PWD wrapper handed the script as its root",
        "L=$PWD; python3 $L/.ci/rediacc_ci/dev/lease_weight.py %s/rw_unknown.sh true;"
        " bash %s/rw_unknown.sh" % (RW, RW),
    ),
    # Review ae724e84.1: only a wrapper the hook cannot expand drops its launched words. One whose path resolves to an untracked lease_weight.py keeps its whole argv, so the test it launches still reads as handed to a writer, by a literal path and by a `$L` the command assigns.
    (
        "rewrite: an untracked lease_weight.py by a literal path launches a test",
        "python3 %s/.ci/rediacc_ci/dev/lease_weight.py --heavy %s python3 %s/rw_sed.py"
        % (RW, RW, RW),
    ),
    (
        "rewrite: an untracked lease_weight.py by a $L path launches a test",
        "L=%s; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L python3 %s/rw_sed.py"
        % (RW, RW),
    ),
    (
        "rewrite: an unread write then a run by path",
        "cat $X > %s/rw_unknown.sh; %s/rw_unknown.sh" % (RW, RW),
    ),
    # #a43284ad: a redirect onto a word the walk cannot expand may open the script a later clause runs. Each was rc 0 at f3358c764b, where the target stayed the literal text `$F`.
    ("rewrite: a redirect onto a variable", "echo x > $F; bash ./run.sh"),
    ("rewrite: an append onto a quoted variable", 'printf y >> "$OUT"; ./scripts/x.sh'),
    ("rewrite: a clobber onto a variable", "echo x >| $F; bash %s/rw_clean.sh" % RW),
    ("rewrite: both streams onto a variable", "echo x &> $F; bash %s/rw_clean.sh" % RW),
    (
        "rewrite: a heredoc into a variable",
        "cat > $F <<'EOF'\necho hi\nEOF\nbash %s/rw_clean.sh" % RW,
    ),
    ("rewrite: a group's redirect onto a variable", "{ echo x; } > $F; bash %s/rw_clean.sh" % RW),
    (
        "rewrite: an unknown directory, the script's name",
        "echo x > $D/rw_clean.sh; bash %s/rw_clean.sh" % RW,
    ),
]
REFUSED += REWRITE_ROWS
REWRITE_CONTROLS = [
    ("rewrite control: a clean script", "bash %s/rw_clean.sh" % RW),
    ("rewrite control: a clean script by sh", "sh %s/rw_clean.sh" % RW),
    (
        "rewrite control: an unrelated redirect first",
        "echo x > %s/rw_other.txt; bash %s/rw_clean.sh" % (RW, RW),
    ),
    (
        "rewrite control: an unrelated sed -i first",
        "sed -i 's/a/b/' %s/rw_other.txt; bash %s/rw_clean.sh" % (RW, RW),
    ),
    (
        "rewrite control: an unrelated python write first",
        'python3 -c \'open("%s/rw_other.txt","w").write("x")\'; bash %s/rw_clean.sh' % (RW, RW),
    ),
    ("rewrite control: chmod then run", "chmod +x %s/rw_clean.sh && %s/rw_clean.sh" % (RW, RW)),
    ("rewrite control: a reader first", "cat %s/rw_clean.sh; bash %s/rw_clean.sh" % (RW, RW)),
    (
        "rewrite control: a syntax check first",
        "bash -n %s/rw_clean.sh && bash %s/rw_clean.sh" % (RW, RW),
    ),
    (
        "rewrite control: the write comes after the run",
        "bash %s/rw_clean.sh; sed -i 's/hi/x/' %s/rw_clean.sh" % (RW, RW),
    ),
    ("rewrite control: output redirected", "bash %s/rw_clean.sh > %s/rw_other.txt" % (RW, RW)),
    (
        "rewrite control: a quoted heredoc written then run",
        "cat > %s/rw_known.sh <<'EOF'\necho hi\nEOF\nbash %s/rw_known.sh" % (RW, RW),
    ),
    (
        "rewrite control: a copy of a readable script",
        "cp %s/rw_clean.sh %s/rw_copy.sh && bash %s/rw_copy.sh" % (RW, RW, RW),
    ),
    # 2026-12-17: running a script is not writing it. A lease writer's wake timer, one tracked script run twice in one command, was refused as "may write the script a later clause runs" when the two runs spelled the path apart and one spelling holds a variable the hook cannot expand (`$R` here; `$CLAUDE_PROJECT_DIR` where the hook's environment lacks it): the first run's own script operand read as a path handed to a writer.
    (
        "rewrite control: one script run twice",
        "python3 %s X --minutes 0.1 & python3 %s X --minutes 1" % (WAKE, WAKE),
    ),
    (
        "rewrite control: one script run twice, two spellings",
        'python3 %s X --minutes 0.1 & python3 "$R"/%s X --minutes 1' % (WAKE, WAKE),
    ),
    (
        "rewrite control: one script run twice, the harness-set variable spelling",
        'python3 %s X --minutes 0.1 & python3 "$CLAUDE_PROJECT_DIR"/%s X --minutes 1'
        % (WAKE, WAKE),
    ),
    (
        "rewrite control: one fixture script run twice, two spellings",
        'python3 %s/rw_sed.py; python3 "$R"/rw_sed.py' % RW,
    ),
    (
        "rewrite control: one shell script run twice, two spellings",
        'bash %s/rw_clean.sh; bash "$R"/rw_clean.sh' % RW,
    ),
    # #a2b0b46a: earlier clauses that cannot write the script's path. A redirect writes its own target, not the run's other words; an unknown part is one gap between literal pieces, so `$c:latest@hostinger` does not match every path; and the memory-cap wrapper by a `$L` path the command assigns is the wrapper.
    (
        "rewrite control: a logged loop of script runs",
        (
            "for c in a b; do ./rdc.sh repo down $c > $G/d-$c.log;"
            " ./rdc.sh repo delete $c:latest@hostinger -y > $G/cdel-$c.log; done"
        ),
    ),
    (
        "rewrite control: a logged loop, then a script",
        "G=%s; for c in a b; do ./rdc.sh repo delete $c:latest@hostinger -y > $G/cdel-$c.log;"
        " done; bash $G/rw_clean.sh" % RW,
    ),
    (
        "rewrite control: the wrapper by a $L path",
        "L=%s; cd $L; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L"
        " python3 %s/rw_sed.py > /tmp/o.out 2>&1; echo rc=$?" % (ROOT, RW),
    ),
    # #a43284ad (2026-12-21): the wrapper by a root the hook cannot expand (`L=$PWD`) was refused as the writer of the test it launches, whatever read the log after it (a lease writer's `... > red.txt; grep ... red.txt`).
    (
        "rewrite control: a $PWD wrapper, its log read by grep",
        "L=$PWD; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L python3 %s/rw_sed.py"
        " > %s/rw_other.txt 2>&1; echo rc=$?; grep -c hi %s/rw_other.txt; tail -5 %s/rw_other.txt"
        % (RW, RW, RW, RW),
    ),
    (
        "rewrite control: the tracked wrapper by a literal path launches a test",
        "python3 %s/.ci/rediacc_ci/dev/lease_weight.py --heavy %s python3 %s/rw_sed.py"
        % (ROOT, ROOT, RW),
    ),
    (
        "rewrite control: a $PWD wrapper, no redirect",
        "L=$PWD; python3 $L/.ci/rediacc_ci/dev/lease_weight.py --heavy $L python3 %s/rw_sed.py"
        % RW,
    ),
    (
        "rewrite control: sed -n into a file, then wc and grep on it",
        "sed -n 1p %s/rw_clean.sh > %s/rw_one.sh; wc -l %s/rw_one.sh; grep -c hi %s/rw_one.sh"
        % (RW, RW, RW, RW),
    ),
    (
        "rewrite control: a stdin program writes a file, a test of another file runs",
        "python3 - <<'EOF'\nopen('%s/rw_other.txt', 'w').write('a')\nEOF\npython3 %s/rw_sed.py"
        % (RW, RW),
    ),
    # #a43284ad controls: a literal redirect elsewhere, and an unknown directory whose literal file name is not the script, still pass.
    (
        "rewrite control: a literal redirect to an unrelated path",
        "echo x > /tmp/log.txt; bash ./run.sh",
    ),
    ("rewrite control: an unknown directory, another name", "echo x > $D/other.txt; bash ./run.sh"),
    ("rewrite control: the run's own output onto a variable", "bash %s/rw_clean.sh > $F" % RW),
]

# #97a7d5cc (2026-12-19), two misfires on a lease writer. A PROGRAM THAT CANNOT LAUNCH ANYTHING RUNS NO PATH IT NAMES: `python3 -c "import ast;ast.parse(open('<this file>').read())"` and a heredoc that rewrote this file were refused while the file was dirty, because every string in the program was read as a command line and a path string as a script run by path. A READ-ONLY CHECKER IS NOT A WRITER: `python3 .ci/scripts/quality/check_prose_style.py check <x.ts> && npx tsx <x.ts>` was refused as an earlier clause that may write the script, because every argument of an earlier script run counted as its output.
pathlib.Path(RW, "rw_reader.py").write_text(
    "import sys\nprint(open(sys.argv[1]).read())\n", encoding="utf-8"
)
NAMED = "%s/named_worktree_add.py" % FIXTURE_DIR
PROSE_CHECK = "python3 .ci/scripts/quality/check_prose_style.py"
READ_NOT_RUN_CONTROLS = [
    (
        "read, not run: ast.parse of a phrase file",
        "python3 -c \"import ast;ast.parse(open('%s').read());print('parses')\"" % NAMED,
    ),
    (
        "read, not run: ast.parse, double quotes",
        'python3 -c "import ast;ast.parse(open(\\"%s\\").read())"' % NAMED,
    ),
    (
        "read, not run: json of a phrase file",
        "python3 -c \"import json; json.load(open('%s'))\"" % NAMED,
    ),
    (
        "read, not run: a heredoc rewriting a phrase file",
        "python3 - <<'EOF'\nimport pathlib, re\np = pathlib.Path('%s')\ns = p.read_text()\n"
        "p.write_text(re.sub('x', 'x', s))\nEOF" % NAMED,
    ),
    (
        "read, not run: a heredoc rewrite, then a parse",
        "python3 - <<'EOF'\nimport pathlib\np = pathlib.Path('%s')\np.write_text(p.read_text())\n"
        "EOF\npython3 -c \"import ast;ast.parse(open('%s').read())\"" % (NAMED, NAMED),
    ),
    (
        "read, not run: node reads a phrase file",
        "node -e \"const s=require('fs').readFileSync('%s','utf8'); console.log(s.length)\""
        % NAMED,
    ),
    (
        "read, not run: the misfire, typed",
        'python3 -c "import ast;ast.parse(open(\\"%s\\").read())"' % SELF,
    ),
    (
        "checker, not writer: a tracked script handed its own path",
        'python3 %s %s & python3 "$R"/%s X' % (WAKE, WAKE, WAKE),
    ),
    (
        "checker, not writer: a check, then the script",
        "%s check %s/rw_tool.sh; bash %s/rw_tool.sh" % (PROSE_CHECK, RW, RW),
    ),
    (
        "checker, not writer: the misfire, typed",
        "%s check scripts/gates/check-tracked-credentials.ts"
        " .ci/config/tracked-credentials-baseline.json && python3 %s/.ci/rediacc_ci/dev/lease_weight.py"
        " --heavy %s npx tsx scripts/gates/check-tracked-credentials.ts --selftest > /tmp/x.log 2>&1"
        % (PROSE_CHECK, ROOT, ROOT),
    ),
]
# The refusals the narrowing keeps: a program that can launch something still runs the path it names (a launcher, an evaluator, a module this hook cannot read, the pager `help` starts), a stdin or substitution fed by the program is still read, and a write the earlier clause declares (an output option, an untracked program, a heredoc, a copy) is still a rewrite. The typed verb, `-C` and the script that runs it are the "the plain add", "-C before the verb" and "a script named for the phrase that runs it" rows.
READ_NOT_RUN_ROWS = [
    # Review 4e17e921.1: a tracked script that writes the path it is handed is no checker, whatever its words say.
    (
        "writer, not checker: a tracked fixture writer, then its output",
        "npx tsx packages/shared/scripts/write-org-policy-fixture.ts %s/rw_absent.ts && npx tsx %s/rw_absent.ts"
        % (RW, RW),
    ),
    ("launch: os.system of a phrase file", "python3 -c \"import os; os.system('%s')\"" % NAMED),
    ("launch: exec of a phrase file", "python3 -c \"exec(open('%s').read())\"" % NAMED),
    ("launch: runpy of a phrase file", "python3 -c \"import runpy; runpy.run_path('%s')\"" % NAMED),
    (
        "launch: an argv list",
        "python3 -c \"import subprocess; subprocess.run(['python3', '%s'])\"" % NAMED,
    ),
    (
        "launch: posix_spawn",
        "python3 -c \"import os; os.posix_spawn('%s', ['x'], {})\"" % NAMED,
    ),
    (
        "launch: an asyncio subprocess",
        "python3 -c \"import asyncio; asyncio.run(asyncio.create_subprocess_exec('%s'))\"" % NAMED,
    ),
    (
        "launch: the pager help starts",
        "python3 -c \"import os; os.environ['PAGER'] = '%s'; help(str)\"" % NAMED,
    ),
    (
        "launch: a module the hook does not read",
        "python3 -c \"import helpers; helpers.go('%s')\"" % NAMED,
    ),
    (
        "launch: a heredoc program that runs the file",
        "python3 - <<'EOF'\nimport subprocess\nsubprocess.run('%s')\nEOF" % NAMED,
    ),
    (
        "launch: node child_process",
        "node -e \"require('child_process').execFileSync('%s')\"" % NAMED,
    ),
    (
        "launch: a node module the hook does not read",
        "node -e \"require('./helper').go('%s')\"" % NAMED,
    ),
    ("launch: printed into a shell", "python3 -c \"print('%s')\" | bash" % NAMED),
    (
        "write: a checker's write option",
        "%s reflow --write %s/rw_tool.sh; bash %s/rw_tool.sh" % (PROSE_CHECK, RW, RW),
    ),
    (
        "write: an untracked program handed the path",
        "python3 %s/rw_reader.py %s/rw_tool.sh; bash %s/rw_tool.sh" % (RW, RW, RW),
    ),
    (
        "write: a heredoc written, then run",
        "cat > %s/rw_hd.sh <<'EOF'\ngit worktree add x\nEOF\nbash %s/rw_hd.sh" % (RW, RW),
    ),
    (
        "write: a copy of a phrase file, then run",
        "cp %s %s/rw_cp2.py && python3 %s/rw_cp2.py" % (NAMED, RW, RW),
    ),
]
REFUSED += READ_NOT_RUN_ROWS

ALLOWED = [
    *SHAPE_ALLOWED,
    *READ_NOT_RUN_CONTROLS,
    *REWRITE_CONTROLS,
    *NAME_ROWS,
    *SESSION_ROWS,
    *DATA_ROWS,
    *DOLLAR_FALSE_POSITIVES,
    *WORD_ROWS,
    *ROUTER_ROWS,
    *SPLIT_DIRECTORY_CONTROLS,
    *SUBST_NAME_CONTROLS,
    *UNKNOWN_VERB_ALLOWED,
    # A variable script path with none of the words is out of reach, and must stay allowed: every session runs these.
    ("a variable script path, no words", "python3 $G/unrelated.py"),
    # A bare name aimed at another checkout says nothing about this checkout's trees.
    ("a bare name in another checkout", "git -C /other/repo worktree remove w2-proof"),
    (
        "an absolute -C restarts the chain away from a lease",
        "git -C .claude/worktrees/x -C /other/repo worktree remove w2-proof",
    ),
    # The lease tool is the sanctioned road.
    ("the lease tool", "./run.sh worktree lease"),
    ("the lease tool, named", "./run.sh worktree lease --name w6 --owner abcd1234"),
    ("the lease tool by path", "%s/run.sh worktree lease" % ROOT),
    ("the lease tool via bash", "bash run.sh worktree lease"),
    ("the lease listing", "./run.sh worktree leases --json"),
    ("the land verb", "./run.sh worktree land x"),
    # LT3: the landing tree's own verb is the sanctioned road to it, and a session working inside that tree keeps every verb that names another path.
    ("the landing tree verb", "./run.sh worktree landing"),
    ("the landing tree verb by path", "%s/run.sh worktree landing" % ROOT),
    ("the landing tree verb via bash", "bash run.sh worktree landing"),
    ("landing: a prune typed inside it", "git -C %s worktree prune" % LANDING),
    ("landing: another tree removed from inside it", "git -C %s worktree remove /tmp/wt" % LANDING),
    ("landing: a look-alike sibling", "git worktree remove %s-old" % LANDING),
    ("landing: a look-alike suffix", "git worktree remove x%s" % LANDING_NAME),
    ("landing: listing it", "git -C %s worktree list" % LANDING),
    ("landing: a sentence naming it", "echo git worktree remove %s" % LANDING),
    ("the gc verb", "./run.sh worktree gc --write --id x"),
    # The same verbs on any other tree are not this guard's business.
    ("remove elsewhere", "git worktree remove /tmp/wt"),
    ("remove elsewhere, the verb in a variable", "w=worktree; git $w remove /tmp/wt"),
    ("remove in the operator's tree dir", "git worktree remove .worktrees/0101-1"),
    ("a look-alike directory", "git worktree remove .claude/worktrees-old/x"),
    ("a look-alike parent", "git worktree remove x.claude/worktrees/y"),
    ("a bare prune", "git worktree prune"),
    ("a list", "git worktree list --porcelain"),
    # A mention is not a run.
    ("an echo", "echo git worktree remove .claude/worktrees/x"),
    ("a commit message", "git commit -m 'git worktree remove .claude/worktrees/x' -- a"),
    ("a grep", "grep -rn 'git worktree remove .claude/worktrees' docs"),
    ("a heredoc body", "cat > n.md <<'EOF'\ngit worktree remove .claude/worktrees/x\nEOF"),
    ("a python print", "python3 -c 'print(\"never git worktree remove .claude/worktrees/x\")'"),
    ("reading the lease root", "ls .claude/worktrees"),
    ("a git status inside", "git -C .claude/worktrees/x status"),
    *FALSE_POSITIVES,
    *COMMENTED_ROWS,
    DEPS_LIKE_ROW,
    *PROSE_ROWS,
    *GIT_SHAPE_ROWS,
]

# (family, text, does the comment-stripped text still name the phrase): the scanners on their own, both directions, and the raw-text fallback for a construct they do not read.
CODE_TEXT = [
    ("shell", 'echo " #"; git -c alias.wt=worktree wt add /p\n', True),
    ("shell", "echo ' #'; git -c alias.wt=worktree wt add /p\n", True),
    ("shell", "echo a\\ #b; git -c alias.wt=worktree wt add /p\n", True),
    ("shell", "echo a # x; git -c alias.wt=worktree wt add /p\n", True),
    ("shell", 'x="\n# "; git -c alias.wt=worktree wt add /p\n', True),
    ("shell", "x=${y:-\n#}; git -c alias.wt=worktree wt add /p\n", True),
    ("shell", "cat <<E\n'\nE\nx='\n# '; git -c alias.wt=worktree wt add /p\n", True),
    ("shell", "# a worktree note\ngit add -A  # stage\n", False),
    ("shell", 'echo "it\'s" # the worktree\ngit add -A\n', False),
    ("node", 'f("echo //"); f("git -c alias.wt=worktree wt add /p");\n', True),
    ("node", 'f("/* x"); f("git -c alias.wt=worktree wt add /p"); g("*/");\n', True),
    ("node", "f(`\n// `); f(`git -c alias.wt=worktree wt add /p`);\n", True),
    ("tsx", "<p>don't</p>; f(' // '); f('git -c alias.wt=worktree wt add /p');\n", True),
    ("node", '// a worktree note\nf("git add -A"); /* worktree */ f("http://a")\n', False),
    ("perl", "# a worktree note\nsystem('git add -A');\n", True),
    # Review 3e0e50a8.1: ruby, like perl, has no exact cheap reading, so a whole-line comment still counts (the over-refusal the family paid for).
    ("ruby", "# a worktree note\nsystem('git add -A')\n", True),
    ("ruby", 'puts "a #{1} #"; system("git -c alias.wt=worktree wt add /p")\n', True),
    ("python", "# a worktree note\ng('add', '-A')\n", False),
    # #1ecd3fec: template literals, regex literals and division are read, so a real script's comments drop; every construct that hides code from one reading still keeps it.
    ("tsx", DEPS_LIKE, False),
    ("node", "f(`${ {a: 1}.a }`); // the worktree\ng.add(1)\n", False),
    ("node", "const r = /'/; f('git -c alias.wt=worktree wt add /p');\n", True),
    ("node", "const r = /[//]/; f('git -c alias.wt=worktree wt add /p');\n", True),
    ("node", "if (a) /[//]/.test(s); f('git -c alias.wt=worktree wt add /p');\n", True),
    ("node", "f(`${a}// `); f('git -c alias.wt=worktree wt add /p');\n", True),
    ("node", "f(`${'`'} // `); f('git -c alias.wt=worktree wt add /p');\n", True),
    ("node", "f(`\n// the worktree\ng('add');\n", True),
    ("node", "x = /abc\n// the worktree\ng.add(1)\n", True),
    ("node", "return <a href='//x'>don't</a>; // the worktree\ng.add(1)\n", True),
    # #90988086: a prose literal drops like a comment; one holding a mark of a command line stays.
    ("tsx", "console.log(`${a} in the index, absent from the worktree:${b}`);\ns.add(1);\n", False),
    ("node", "f('absent from the worktree'); g.add(1)\n", False),
    ("python", 'print("absent from the worktree")\ns.add(1)\n', False),
    ("python", 'W = "worktree"\ng(W, "add")\n', True),
    ("python", 'msg = "the worktree is = here"\ns.add(1)\n', True),
    ("node", 'f("git worktree is " + v); g.add(1)\n', True),
    ("node", "f(`the worktree we add here`);\n", True),
    ("shell", 'echo "absent from the worktree"; git add -A\n', True),
]

HELPER = load_table("block_worktree_add", "HELPER")


def _payload(command, cwd=ROOT):
    return json.dumps({"tool_name": "Bash", "tool_input": {"command": command}, "cwd": cwd})


# A planted copy, the whole guard otherwise unchanged, through the guard's own `run`.
BROKEN_RUNNER = (
    "import sys; sys.path.insert(0, %r)\n"
    "from rediacc_hooks import hookio\n"
    "src = open(%r, encoding='utf-8').read()\n"
    "pairs = %r\n"
    "for old, new in [pairs] if isinstance(pairs[0], str) else pairs:\n"
    "    assert old in src, 'the plant no longer applies'\n"
    "    src = src.replace(old, new)\n"
    "ns = {'__name__': 'broken', '__file__': %r}\n"
    "exec(compile(src, 'broken', 'exec'), ns)\n"
    "ev = hookio.Event(sys.stdin.read())\n"
    "rc = ns['run'](ev)\n"
    "sys.stderr.write(ev.result(rc)[2])\n"
    "sys.exit(rc)\n"
)


def _declared_defect():
    tree = ast.parse(GUARD.read_text(encoding="utf-8"))
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(
            isinstance(t, ast.Name) and t.id == "DEFECT" for t in node.targets
        ):
            return ast.literal_eval(node.value)
    raise SystemExit("%s declares no DEFECT" % GUARD)


ENV = dict(os.environ, CLAUDE_PROJECT_DIR=ROOT)


def run_guard(command, defect=None, cwd=ROOT, env=None):
    if defect is not None:
        code = BROKEN_RUNNER % (str(HOOKS.parent), str(GUARD), defect, str(GUARD))
        argv = [sys.executable, "-c", code]
    else:
        argv = [sys.executable, DISPATCH, STEM]
    proc = _harness.run(
        argv,
        input=_payload(command, cwd),
        capture_output=True,
        text=True,
        check=False,
        env=ENV if env is None else env,
        cwd=ROOT,
    )
    if proc.returncode not in (0, 2):
        print("*** CRASH *** rc=%d %r\n%s" % (proc.returncode, command, proc.stderr[-800:]))
        failures.append("crash: %s" % command)
    return proc.returncode, proc.stderr


def _par(fn, items):
    """`fn` over `items` on a thread pool, answers in input order. Each call is a subprocess (the planted-DEFECT runner), so the threads wait on children. The pristine rows call the guard in process through `_harness.run`, which answers only on the main thread, so they run as a plain loop instead."""
    items = list(items)
    if not items:
        return []
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(12, os.cpu_count() or 4)) as pool:
        return list(pool.map(fn, items))


def _flip_half(rows, pair, want=0):
    """Names of rows whose verdict became `want` under `pair`, run in waves. The half is checked before each wave, so it stops at the first wave boundary at or past half and may flip up to one wave more."""
    flipped: list[str] = []
    stop = max(len(rows) // 2, 1)
    wave = min(12, os.cpu_count() or 4)
    for start in range(0, len(rows), wave):
        if len(flipped) >= stop:
            break
        chunk = rows[start : start + wave]
        for (n, _c), (rc, _e) in zip(
            chunk, _par(lambda r, pair=pair: run_guard(r[1], defect=pair), chunk), strict=True
        ):
            if rc == want:
                flipped.append(n)
    return flipped


def check(name, want_blocked, command, got=None):
    rc, err = got if got is not None else run_guard(command)
    blocked = rc == 2
    fine = blocked == want_blocked and (want_blocked or not err)
    print(
        "%-40s want=%-8s got=%-8s %s"
        % (
            name[:40],
            "BLOCKED" if want_blocked else "allowed",
            "BLOCKED" if blocked else "allowed",
            "ok" if fine else "*** FAIL ***",
        )
    )
    if not fine:
        failures.append(name)
        print("    command: %r\n    stderr: %s" % (command, err.strip()[:400]))


print("== refused (%d rows)" % len(REFUSED))
for (row_name, row_command), row_got in zip(
    REFUSED, [run_guard(r[1]) for r in REFUSED], strict=True
):
    check(row_name, True, row_command, row_got)

print("== allowed (%d rows)" % len(ALLOWED))
for (row_name, row_command), row_got in zip(
    ALLOWED, [run_guard(r[1]) for r in ALLOWED], strict=True
):
    check(row_name, False, row_command, row_got)

print("== the suffix git resolves, on the helper (%d rows)" % len(HELPER))
for word, here, names, want in HELPER:
    got = guard.names_lease(word, here, names)
    if got != want:
        failures.append("helper: %s" % word)
    print("%-40s want=%-5s got=%-5s %s" % (word, want, got, "ok" if got == want else "*** FAIL"))

print("== the unknown verb's lease evidence, on the helper (%d rows)" % len(LEASE_EVIDENCE_HELPER))
for ev_command, ev_names, ev_want in LEASE_EVIDENCE_HELPER:
    # Each row holds one git run; a row whose git run is never reached reads None and fails.
    ev_got = None
    for ev_run in guard.shellscan.every_run(ev_command):
        ev_at = guard.shellscan._git_verb_at(ev_run.argv)[0] if ev_run.name == "git" else None
        if ev_at is not None:
            ev_got = guard._lease_evidence(ev_run, ev_run.argv, ev_at, ev_names)
            break
    if ev_got is not ev_want:
        failures.append("lease evidence: %s %s" % (ev_command, ev_names))
    print(
        "%-46s want=%-5s got=%-5s %s"
        % (ev_command, ev_want, ev_got, "ok" if ev_got is ev_want else "*** FAIL")
    )

print("== the landing paths, on real repositories")
# `landing_paths` answers the fixed sibling of a main checkout, adds the path a landing record binds, and names no sibling for a repository whose store is not a `.git` directory beside its tree (a submodule's `.git/modules/<name>`, here a separate git dir).
_LP_ENV = dict(
    os.environ,
    GIT_AUTHOR_NAME="t",
    GIT_AUTHOR_EMAIL="t@example.invalid",
    GIT_COMMITTER_NAME="t",
    GIT_COMMITTER_EMAIL="t@example.invalid",
    GIT_CONFIG_GLOBAL="/dev/null",
    GIT_CONFIG_SYSTEM="/dev/null",
)
_LP = pathlib.Path(tempfile.mkdtemp(prefix="guard-landing-paths-")).resolve()
atexit.register(shutil.rmtree, str(_LP), True)


def _lp_git(cwd, *args):
    subprocess.run(["git", *args], cwd=str(cwd), check=True, capture_output=True, env=_LP_ENV)


_lp_main = _LP / "console"
_lp_main.mkdir()
_lp_git(_lp_main, "init", "-q", "-b", "main")
_lp_git(_lp_main, "commit", "-q", "--allow-empty", "-m", "seed")
_lp_git(_lp_main, "branch", "0101-1")
_lp_elsewhere = _LP / "elsewhere"
_lp_git(_lp_main, "worktree", "add", "-q", str(_lp_elsewhere), "0101-1")
_lp_sibling = str(_lp_main) + guard.LANDING_SUFFIX
_lp_bare = _LP / "split"
_lp_bare.mkdir()
_lp_git(_lp_bare, "init", "-q", "--separate-git-dir", str(_LP / "store"))
_lp_rows: list[tuple[str, object, tuple[str, ...]]] = [
    ("no record: the sibling alone", guard.landing_paths(str(_lp_main)), (_lp_sibling,))
]
guard.commit_policy.write_landing_record(str(_lp_main), str(_lp_elsewhere), "0101-1")
_lp_rows += [
    (
        "a record: the sibling and the bound path",
        guard.landing_paths(str(_lp_main)),
        tuple(sorted((_lp_sibling, str(_lp_elsewhere)))),
    ),
    (
        "the same, read from the landing tree",
        guard.landing_paths(str(_lp_elsewhere)),
        tuple(sorted((_lp_sibling, str(_lp_elsewhere)))),
    ),
    ("a separate store: no sibling", guard.landing_paths(str(_lp_bare)), ()),
    ("no repository", guard.landing_paths(str(_LP)), ()),
]
for label, got, want_paths in _lp_rows:
    if got != want_paths:
        failures.append("landing paths: %s" % label)
    print(
        "%-40s %s"
        % (label[:40], "ok" if got == want_paths else "*** FAIL *** %r != %r" % (got, want_paths))
    )
# The bound path through the dispatcher: with CLAUDE_PROJECT_DIR in the fixture, a removal of the recorded tree is refused, and the same verb on a path beside it is not.
for label, command, want_rc in (
    ("the recorded tree removed", "git worktree remove %s" % _lp_elsewhere, 2),
    ("control: a path beside it", "git worktree remove %s-x" % _lp_elsewhere, 0),
):
    _proc = _harness.run(
        [sys.executable, DISPATCH, STEM],
        input=_payload(command, str(_lp_main)),
        capture_output=True,
        text=True,
        check=False,
        env=dict(ENV, CLAUDE_PROJECT_DIR=str(_lp_main)),
        cwd=ROOT,
    )
    if _proc.returncode != want_rc:
        failures.append("landing record: %s" % label)
    print(
        "%-40s want=rc%d got=rc%d %s"
        % (
            label,
            want_rc,
            _proc.returncode,
            "ok" if _proc.returncode == want_rc else "*** FAIL ***",
        )
    )

print("== the comment scanners, on the helper (%d rows)" % len(CODE_TEXT))
for family, text, want in CODE_TEXT:
    got = guard._names_phrase(guard._code_text(family, text))
    if got != want:
        failures.append("code text: %s %r" % (family, text[:40]))
    print(
        "%-40s want=%-5s got=%-5s %s"
        % ("%s %r" % (family, text[:30]), want, got, "ok" if got == want else "*** FAIL")
    )

on_disk = guard._lease_names()
print("== the suffix git resolves, on the %d tree(s) on disk" % len(on_disk))
for tree_name in on_disk:
    check("the bare name %s" % tree_name, True, "git worktree unlock %s" % tree_name)
check("a name no tree has", False, "git worktree unlock no-such-tree-%d" % os.getpid())

print("== the messages name the road and no clone")
for key, text in (
    ("git", guard.GIT_MESSAGE),
    ("run.sh", guard.RUN_SH_MESSAGE),
    ("port", guard.PORT_MESSAGE),
):
    if "./run.sh worktree lease" not in text or "git clone" in text:
        failures.append("message: %s" % key)
        print("*** FAIL *** the %s message: %s" % (key, text))
    else:
        print("%s: names the lease tool, recommends no clone" % key)
for key, text in (("git", guard.GIT_MESSAGE), ("landing", guard.LANDING_MESSAGE)):
    if "./run.sh worktree landing" not in text:
        failures.append("message: %s names no landing verb" % key)
        print("*** FAIL *** the %s message names no landing verb: %s" % (key, text))
if "./run.sh worktree gc" not in guard.LEASE_MESSAGE:
    failures.append("message: lease")
    print("*** FAIL *** the lease message names no way out: %s" % guard.LEASE_MESSAGE)

print("== the chain carries it")
listing = subprocess.run(
    [sys.executable, DISPATCH, "--list"], capture_output=True, text=True, check=False, env=ENV
)
listed = [line for line in listing.stdout.splitlines() if STEM in line]
if not (listed and listed[0].split()[0] == "pre-bash"):
    failures.append("not on the pre-bash chain")
    print("*** FAIL *** %s is not listed on pre-bash: %r" % (STEM, listed))
else:
    print("listed: %s" % " ".join(listed[0].split()))
chain = subprocess.run(
    [sys.executable, DISPATCH, "--chain", "pre-bash"],
    input=_payload("git worktree remove .claude/worktrees/x"),
    capture_output=True,
    text=True,
    check=False,
    env=ENV,
    cwd=ROOT,
)
if chain.returncode != 2 or guard.LEASE_MESSAGE[:40] not in chain.stderr:
    failures.append("chain did not refuse")
    print("*** FAIL *** the chain answered rc=%d: %s" % (chain.returncode, chain.stderr[-400:]))
else:
    print("chain: refused by this guard, rc=2")

print("== the plants")
LEASE_ROWS = [(n, c) for n, c in REFUSED if "worktrees" in c and " add " not in c]
for label, pair, rows in (
    ("the declared DEFECT", _declared_defect(), [r for r in REFUSED if "run.sh" in r[1]]),
    ("the lease arm", ("if runs_lease_verb(cmd):", "if False:"), LEASE_ROWS),
    ("the landing arm", ("    if landing:\n", "    if False:\n"), LANDING_ROWS),
):
    # The control needs half the rows to flip; the check runs between waves of rows, so it may flip more than half before it stops.
    flipped = _flip_half(rows, pair)
    if not rows or len(flipped) < len(rows) // 2 or not flipped:
        failures.append("plant: %s" % label)
        print("*** FAIL *** %s flipped %d of %d rows" % (label, len(flipped), len(rows)))
    else:
        print(
            "%s: %d of %d flipped (checked between waves), e.g. %r"
            % (label, len(flipped), len(rows), flipped[0])
        )
    kept = [
        n
        for (n, _c), (rc, _e) in zip(
            ALLOWED, _par(lambda r, pair=pair: run_guard(r[1], defect=pair), ALLOWED), strict=True
        )
        if rc != 0
    ]
    if kept:
        failures.append("plant refused an allowed row: %s" % label)
        print("*** FAIL *** with %s planted, refused %r" % (label, kept[:3]))


def _row(rows, name):
    """The row named `name`, so a plant keeps driving the row it was written for when a list is reordered (6534bdcc.1: index-based picks moved onto other rows)."""
    hits = [row for row in rows if row[0] == name]
    if len(hits) != 1:
        raise SystemExit("plant row %r matched %d rows" % (name, len(hits)))
    return hits[0]


# `_could_spell` back on plain substrings, the reading #91fcb384 replaced.
SPAWN_PLANT = (
    "        scoped = _spawn_text(_code_text(family, text))\n",
    "        scoped = None\n",
)
LETTERS_PLANT = (
    "    if SPELL_WORKTREE.search(bare) and (SPELL_VERB if lease else SPELL_ADD_VERB).search(bare):\n",
    '    if "worktree" in bare and any(v in bare for v in ("add", "create", "move", "prune", "lock")):\n',
)


# THE REVERSE PLANTS (#a904d9f4): each puts back one piece of the old two-words-anywhere reading, and the false positive it caused must be refused again, so the allowed rows above cannot be green because the rows stopped reaching the arm.
REVERSE = [
    (
        "every source escape reads as a break",
        ESCAPE_PLANT,
        ESCAPE_ROWS["escape_dot.py"],
    ),
    # #e1f04bb8: with the substring reading back, the flag, the config key and the longer word license the fill of `*argv` again.
    (
        "a flag, a config key or a longer word is a mention",
        ("return bool(SUBCOMMAND_WORD.search(bare))", 'return "worktree" in bare'),
        NOT_SUBCOMMAND_ROW,
    ),
    # #3e6de535: with another tool's subcommand read as a mention again, the run.sh message template licenses the fill of the traced command's holes.
    (
        "another tool's subcommand is a mention",
        ('    bare = OTHER_TOOL_SUBCOMMAND.sub(" ", bare)\n', ""),
        _row(GIT_SHAPE_ROWS, "no git invocation: run_sh_subcommand.ts"),
    ),
    (
        "the script arm reads two words anywhere",
        (
            "    if _spells_invocation(masked) or _runs_git_phrase(_code_text(family, masked)):\n",
            "    if _names_phrase(text):\n",
        ),
        _row(FALSE_POSITIVES, "a comment naming the tree beside git add"),
    ),
    (
        "a lease path licenses the argv fill",
        (
            "return bool(SUBCOMMAND_WORD.search(bare))",
            'return "worktree" in text',
        ),
        _row(FALSE_POSITIVES, "a lease path beside a built git command"),
    ),
    (
        "a lease path licenses the argv fill (argv shape)",
        (
            "return bool(SUBCOMMAND_WORD.search(bare))",
            'return "worktree" in text',
        ),
        _row(FALSE_POSITIVES, "a lease path beside an argv with a variable git operand"),
    ),
    # 8ca1d8ca.1: with the separator check dropped, any piece ending the path is a verb slot, and the lease-name builders are refused again; with the tail check dropped, so is a piece the path goes on after.
    (
        "a piece after the separator is a verb slot",
        ('if head != m.group(0) and not head.endswith("/"):', "if head != m.group(0):"),
        _row(FALSE_POSITIVES, "an unknown lease name after the separator"),
    ),
    (
        "a piece after the separator is a verb slot (node)",
        ('if head != m.group(0) and not head.endswith("/"):', "if head != m.group(0):"),
        _row(FALSE_POSITIVES, "a node lease name after the separator"),
    ),
    (
        "a piece inside the path is a verb slot",
        ("head = m.group(0).rstrip(UNKNOWN)", 'head = m.group(0).replace(UNKNOWN, "")'),
        _row(FALSE_POSITIVES, "an unknown piece inside a lease name, the path going on"),
    ),
    (
        "a comment licenses the argv fill",
        ("mentions = _code_mentions(code)", 'mentions = "worktree" in code'),
        _row(FALSE_POSITIVES, "a comment naming the tree beside git add"),
    ),
    # #29754962: with a prose string licensing the fill again, the case-label row is refused again, so it is allowed BY the prose drop in `_code_mentions`.
    (
        "a prose string licenses the argv fill",
        ("and not _prose_mention(tok)", ""),
        PROSE_LABEL_ROW,
    ),
    (
        "an escaped line break is not a word break",
        ('text = ESCAPED_SPACE.sub(" ", tok.string)', "text = tok.string"),
        ESCAPED_ROW,
    ),
    (
        "an escaped command literal reads as prose",
        ("return len(words) >= 3 and not PROSE_BAR & set(words)", "return len(words) >= 3"),
        ESCAPED_CMD_ROW,
    ),
    (
        "a prose string licenses the built-string fill",
        ("and not _prose_mention(tok)", ""),
        PROSE_BUILT_ROW,
    ),
    # #3dc774ff: a `$CLAUDE_PROJECT_DIR` path now resolves to the literal one, so these plants drive the `$R` twins, which still reach the narrowed line.
    (
        "the unjudgeable arm reads two words anywhere",
        ("_spells_invocation(_mask_file_names(cmd), words=True)", "_could_spell(cmd)"),
        _row(DOLLAR_FALSE_POSITIVES, "gc beside a $R worklist --add"),
    ),
    # Review 52a0dd31.3: this row is refused under the letter-reading `_could_spell` through the `move` inside `removed` (the row names no verb word of its own). The word reading (#91fcb384) no longer finds it, so the plant restores both the two-words-anywhere arm and the letter reading.
    (
        "the unjudgeable arm reads two words anywhere (tick, the `move` in `removed`)",
        [
            ("_spells_invocation(_mask_file_names(cmd), words=True)", "_could_spell(cmd)"),
            LETTERS_PLANT,
        ],
        _row(DOLLAR_FALSE_POSITIVES, "gc beside a $R worklist tick"),
    ),
    # #91fcb384: the `$` arm joining words across `_` again refuses the guard's name in prose; `_could_spell` reading letters again refuses the rows that reach it.
    *(
        (
            "the $ arm joins across _ (%s)" % name,
            (
                "_spells_invocation(_mask_file_names(cmd), words=True)",
                "_spells_invocation(_mask_file_names(cmd), lease=True)",
            ),
            _row(WORD_ROWS, name),
        )
        for name in (
            "the guard's name in a review mark, after a write",
            "the guard's name in a review mark, $W unassigned",
            "the guard's name in a review mark, $W from a substitution",
        )
    ),
    *(
        ("_could_spell reads letters (%s)" % name, LETTERS_PLANT, _row(WORD_ROWS, name))
        for name in ("an unknown git verb beside the guard's name",)
    ),
    # #3dc774ff: with file names read as the phrase again, each row naming this file is refused again; with no session variable, prose handed to worklist.py behind `$CLAUDE_PROJECT_DIR` is.
    *(
        (
            "file names read as the phrase (%s)" % row[0],
            (
                '        lambda m: " FILE " if "worktree" in m.group(0).lower() else m.group(0), text\n',
                "        lambda m: m.group(0), text\n",
            ),
            row,
        )
        for row in NAME_PLANT_ROWS
    ),
    (
        "no session variable",
        (
            'SESSION_VARIABLES = {\n    "CLAUDE_PROJECT_DIR": lambda: os.environ.get("CLAUDE_PROJECT_DIR"),\n}',
            "SESSION_VARIABLES = {}",
        ),
        _row(SESSION_ROWS, "prose naming the phrase, to worklist"),
    ),
    # The scanners always keeping the raw text refuse the whole-line comment rows again, so those rows reach the arm and are allowed BY the scanners.
    (
        "the scanners read nothing",
        ('    return "".join(out)\n', "    return text\n"),
        _row(COMMENTED_ROWS, "whole-line comment: commented.sh"),
    ),
    (
        "the scanners read nothing (js)",
        [('    return "".join(out)\n', "    return text\n"), SPAWN_PLANT],
        _row(COMMENTED_ROWS, "whole-line comment: commented.js"),
    ),
    # #1ecd3fec: the JS scanner giving up at a construct again, or a comment licensing the hole fill again, refuses the check-deps-shaped row again, so it is allowed BY those two lines.
    (
        "the JS scanner gives up",
        [
            (
                "    if as_division is None or as_regex is None:\n        return text\n",
                "    return text\n",
            ),
            SPAWN_PLANT,
        ],
        DEPS_LIKE_ROW,
    ),
    (
        "a comment licenses the JS hole fill",
        [("_mentions_worktree(_slash_code_text(_mask_file_names(code)))", "None"), SPAWN_PLANT],
        DEPS_LIKE_ROW,
    ),
    # #3a42fe36: the phrase anywhere in code again refuses the gen-docs generic-arrow shape; the subcommand skip taken out refuses a `git worktree list` script beside a `.add(`; so each row is allowed BY the git-invocation reading.
    (
        "the script arm reads the phrase without a git invocation",
        [
            (
                "_spells_invocation(masked) or _runs_git_phrase(_code_text(family, masked))",
                "_spells_invocation(masked) or _names_phrase(_code_text(family, masked))",
            ),
            SPAWN_PLANT,
        ],
        _row(GIT_SHAPE_ROWS, "no git invocation: gendocs_generic.ts"),
    ),
    (
        "the git-invocation reading skips no subcommand",
        ("        if after and after.group(1) in NOT_THIS_ARM:\n", "        if False:\n"),
        _row(GIT_SHAPE_ROWS, "no git invocation: worktree_list.py"),
    ),
    (
        "the git-invocation reading needs no git word",
        [
            (
                "            or not GIT_WORD.search(",
                "            or False and not GIT_WORD.search(",
            ),
            SPAWN_PLANT,
        ],
        _row(GIT_SHAPE_ROWS, "no git invocation: sentence_verb.ts"),
    ),
    # Review 273cb9be.1: each name-use skip taken out refuses its own file again, so the rows are allowed BY that skip. The spawn narrowing (#5ab1e0bd) keeps these programs out of the reading, so each plant takes it out too, as the git-word plant above does.
    (
        "the NAME_USE skip, read on the property-key row",
        [("            NAME_USE.match(bare, word.end())\n", "            False\n"), SPAWN_PLANT],
        _row(GIT_SHAPE_ROWS, "no git invocation: worktree_key.ts"),
    ),
    (
        "the NAME_USE skip, read on the member-call row",
        [("            NAME_USE.match(bare, word.end())\n", "            False\n"), SPAWN_PLANT],
        _row(GIT_SHAPE_ROWS, "no git invocation: worktree_member_call.ts"),
    ),
    (
        "the MEMBER_OF skip, read on the member-read row",
        [
            (
                "            or MEMBER_OF.search(bare, max(0, word.start() - 2), word.start())\n",
                "            or False\n",
            ),
            SPAWN_PLANT,
        ],
        _row(GIT_SHAPE_ROWS, "no git invocation: worktree_member_read.ts"),
    ),
    # #90988086: with prose literals kept, the gen-docs shape and its Python twin are refused again, so each is allowed BY the prose drop.
    (
        "the JS scanner keeps a prose literal",
        [
            ("    if _prose_literal(literal[head : len(literal) - tail]):\n", "    if False:\n"),
            SPAWN_PLANT,
        ],
        _row(PROSE_ROWS, "a prose literal: gendocs_like.ts"),
    ),
    # #5ab1e0bd: with the spawn scoping taken out, a tsx program holding the verb only in a literal is refused again, so the data rows are allowed BY it.
    (
        "the JS family reads its whole text",
        SPAWN_PLANT,
        _row(GIT_SHAPE_ROWS, "no git invocation: data_strings.ts"),
    ),
    # Review ba252d36.1: with the depth count blind to literals again, the `)` inside the spawned string closes the call early, the whole program stays in view, and the data string outside the spawn is refused; so the row is allowed BY the literal-aware scan.
    (
        "the spawn depth count reads literals as code (allowed twin)",
        ('            if text[end] in "\'\\"`":\n', "            if False:\n"),
        _row(GIT_SHAPE_ROWS, "no git invocation: spawn_paren_data.ts"),
    ),
    (
        "the JS scanner keeps a prose literal, the run.sh hint",
        [
            ("    if _prose_literal(literal[head : len(literal) - tail]):\n", "    if False:\n"),
            SPAWN_PLANT,
        ],
        _row(GIT_SHAPE_ROWS, "no git invocation: run_sh_hole_prose.ts"),
    ),
    (
        "the JS scanner keeps a prose literal, the run.sh hint",
        [
            ("    if _prose_literal(literal[head : len(literal) - tail]):\n", "    if False:\n"),
            SPAWN_PLANT,
        ],
        _row(GIT_SHAPE_ROWS, "no git invocation: run_sh_hole_prose.ts"),
    ),
    (
        "the Python reading keeps a prose literal",
        (
            "'\"\"' if tok.type in PY_LITERAL_TOKENS and _prose_literal(tok.string) else tok.string",
            "tok.string",
        ),
        _row(PROSE_ROWS, "a prose literal: prose.py"),
    ),
]
for label, pair, (row_name, row_command) in REVERSE:
    if run_guard(row_command, defect=pair)[0] != 2:
        failures.append("reverse plant: %s" % label)
        print("*** FAIL *** with %s planted, %r was not refused" % (label, row_name))
    else:
        print("%s: %r refused again" % (label, row_name))

WALK_OFF = ("WORKTREE_ADD, scan) or runs_worktree_add(cmd))", "WORKTREE_ADD, scan))")
# Review a6d0a620.1: the JS family's phrase readings made again on the decoded text, taken out.
JS_DECODE_OFF = (
    "    if family in SLASH_FAMILIES and SOURCE_ESCAPE.search(masked):\n",
    "    if False:\n",
)

# THE REWORK'S OWN PLANTS: back to dd6898eb0's adjacency-only script arm, every shell APART script is admitted; without the written-script lookup in the `$` arm, the printf shape is admitted. So the APART rows are refused BY these lines, not by another arm.
for label, pair, rows in (
    (
        "the script arm without the comment-stripped phrase",
        (
            "_spells_invocation(masked) or _runs_git_phrase(_code_text(family, masked))",
            "_spells_invocation(masked)",
        ),
        SCRIPT_ARM_ROWS,
    ),
    # #3dc774ff: without the run walk, every expanded spelling of the verb runs again, so those rows are refused BY `runs_worktree_add`, not by the text arm.
    (
        "the git run walk",
        WALK_OFF,
        [r for r in EVASION_ROWS if r[0] in WALK_ROWS],
    ),
    (
        "the $ arm without the written-script lookup",
        (
            "            for target in dict.fromkeys(targets):\n",
            "            for target in ():\n",
        ),
        [PRINTF_ROW],
    ),
    (
        "no source escape is decoded",
        ESCAPE_PLANT,
        [
            ESCAPE_ROWS[name]
            for name in (
                "escape_hex_letter.py",
                "escape_unicode_letter.py",
                "escape_octal_letter.py",
                "escape_long_unicode_letter.py",
                "escape_named_letter.py",
            )
        ],
    ),
    # #91fcb384: walking only a run named git admits every program name the walk cannot know, so those rows are refused BY `_may_be_git`.
    (
        "the walks read only a named git",
        (
            "    return _repo_scope.unknown_word(name)\n",
            "    return False\n",
        ),
        UNKNOWN_PROGRAM_ROWS,
    ),
    # #91fcb384: without the file-name branch of `_could_spell`, an unread write named only by a joined file name runs, so that row is refused BY the branch.
    (
        "_could_spell without the file-name evidence",
        (
            "    return any(_spells_invocation(m.group(0), lease=lease) for m in FILE_NAME.finditer(bare))\n",
            "    return False\n",
        ),
        [_row(UNREAD_ROWS, "an unknown git verb beside a joined file name")],
    ),
    # Review ba934aef.1: each family back on the quote-blind regex strip admits its in-a-string row, so those rows are refused BY the quote-aware reading.
    (
        "the quote-blind shell strip",
        (
            "        return _shell_code_text(text)\n",
            '        return re.sub(r"(?:^|(?<=\\s))#.*$", "", text, flags=re.M)\n',
        ),
        [QUOTED_ROWS["quoted.sh"]],
    ),
    (
        "the quote-blind JS strip",
        (
            "        return _slash_code_text(text)\n",
            '        return re.sub(r"(?:^|(?<=\\s))(?:/\\*.*?\\*/|//[^\\n]*)", "", text, flags=re.M | re.S)\n',
        ),
        [QUOTED_ROWS["quoted.js"]],
    ),
    # #1ecd3fec: an ambiguous `/` read one way only (division) admits the alias hidden behind `//` in a regex after `)`, so that row is refused BY the both-ways reading.
    (
        "the JS scanner reads an ambiguous slash one way",
        (
            '    return as_division if as_division == as_regex else as_division + "\\n" + as_regex\n',
            "    return as_division\n",
        ),
        [AMBIGUOUS_ROW],
    ),
    (
        "the JS line comment ends only at LF",
        (
            "            while i < n and text[i] not in JS_LINE_TERMINATORS:\n",
            '            while i < n and text[i] != "\\n":\n',
        ),
        # The CR row stays refused under this plant: the script is read in text mode, which turns a bare CR into LF before the scanner sees it, so only U+2028 and U+2029 depend on the terminator set.
        [TERMINATOR_ROW["ls"], TERMINATOR_ROW["ps"]],
    ),
    # Review ba252d36.1: a depth count blind to literals closes the call at the `)` inside the `-c` string, and the command after it leaves the scoped text.
    (
        "the spawn depth count reads literals as code",
        ('            if text[end] in "\'\\"`":\n', "            if False:\n"),
        [_row(REFUSED, "a git invocation: spawn_paren.ts")],
    ),
    # Reviews ba252d36.2 and 1e812a6a.1: without the bare-name and hole check, the spawn's own arguments are all the scoped reading sees.
    (
        "the spawn scoping keeps a built argument",
        (
            '        if "${" in region or re.search(r"[\\w$]", SPAWN_LITERAL.sub("", region)):\n',
            "        if False:\n",
        ),
        [
            _row(REFUSED, "a git invocation: spawn_name_arg.ts"),
            _row(REFUSED, "a git invocation: spawn_hole_arg.ts"),
        ],
    ),
    # Review a6d0a620.1: each escape reading put back admits its own rows, so they are refused BY the decode, not by another arm.
    (
        "the mention reading reads an escape as a space",
        # The decoded phrase readings refuse these rows too (`\x61dd` decodes beside `worktree`), so each of the first two plants takes them out with it.
        [
            (
                "SOURCE_ESCAPE.sub(_decode_escape, LEASE_ROOT_TEXT",
                'SOURCE_ESCAPE.sub(" ", LEASE_ROOT_TEXT',
            ),
            JS_DECODE_OFF,
        ],
        [
            _row(REFUSED, "a git invocation: run_sh_escaped_holes.ts"),
            _row(REFUSED, "a git invocation: run_sh_escaped_u_holes.ts"),
        ],
    ),
    (
        "the prose reading drops an escape's backslash only",
        [
            (
                'PHRASE_NOISE.sub("", SOURCE_ESCAPE.sub(_decode_escape, content))',
                'PHRASE_NOISE.sub("", content)',
            ),
            JS_DECODE_OFF,
        ],
        [_row(REFUSED, "a git invocation: run_sh_escaped_prose_holes.ts")],
    ),
    (
        "the JS phrase readings skip the decoded text",
        JS_DECODE_OFF,
        [_row(REFUSED, "a git invocation: spawn_escaped.ts")],
    ),
    (
        "the quote-blind perl strip",
        (
            '    if family == "shell":\n        return _shell_code_text(text)\n',
            '    if family in ("shell", "perl"):\n        return re.sub(r"(?:^|(?<=\\s))#.*$", "", text, flags=re.M)\n',
        ),
        [QUOTED_ROWS["quoted.pl"]],
    ),
):
    # #3dc774ff: an alias spelled in a script is also refused by the git run walk once the script text is judged as a command line, so the script-arm plants take the walk out too, and each row is shown refused BY the reading it pins.
    planted: tuple[str, str] | list[tuple[str, str]] = pair
    if label not in {"the git run walk", "the $ arm without the written-script lookup"}:
        planted = [*pair, WALK_OFF] if isinstance(pair, list) else [pair, WALK_OFF]
    admitted = [
        n
        for (n, _c), (rc, _e) in zip(
            rows,
            _par(lambda r, planted=planted: run_guard(r[1], defect=planted), rows),
            strict=True,
        )
        if rc == 0
    ]
    if len(admitted) != len(rows):
        failures.append("rework plant: %s" % label)
        print(
            "*** FAIL *** with %s planted, only %d of %d admitted"
            % (label, len(admitted), len(rows))
        )
    else:
        print("%s: all %d admitted" % (label, len(rows)))

# b66f5eee.1: exempting a piece after a lease-name prefix (`agent-`) from the verb slot admits both prefix rows, so they are refused BY the separator check, not by another arm.
NAME_PREFIX_PLANT = (
    'if head != m.group(0) and not head.endswith("/"):',
    'if head != m.group(0) and not head.endswith(("/", "-")):',
)
NAME_PREFIX_ROWS = [
    _row(REFUSED, "an unknown piece after a lease-name prefix, ending the path"),
    _row(REFUSED, "an f-string piece after a lease-name prefix, ending the path"),
]
admitted = [n for n, c in NAME_PREFIX_ROWS if run_guard(c, defect=NAME_PREFIX_PLANT)[0] == 0]
if len(admitted) != len(NAME_PREFIX_ROWS):
    failures.append("plant: a lease-name prefix exempts the verb slot")
    print(
        "*** FAIL *** with a lease-name prefix exempt, only %d of %d admitted"
        % (len(admitted), len(NAME_PREFIX_ROWS))
    )
else:
    print("a lease-name prefix exempts the verb slot: all %d admitted" % len(NAME_PREFIX_ROWS))

# #e262d96e: judging a literal last path part as unknown again refuses every edited-router row, so they are admitted BY that branch of `_may_be_git`, not by another arm. The python -c row alone never reached it and stays out.
LAST_PART_PLANT = (
    '        return last == "git"\n',
    "        return _repo_scope.unknown_word(name)\n",
)
LAST_PART_ROWS = [r for r in ROUTER_ROWS if "run.sh " in r[1]]
refused_again = [
    n
    for (n, _c), (rc, _e) in zip(
        LAST_PART_ROWS,
        _par(lambda r: run_guard(r[1], defect=LAST_PART_PLANT), LAST_PART_ROWS),
        strict=True,
    )
    if rc == 2
]
if len(refused_again) != len(LAST_PART_ROWS):
    failures.append("plant: a literal last path part is unknown")
    print(
        "*** FAIL *** with a literal last path part unknown, only %d of %d refused"
        % (len(refused_again), len(LAST_PART_ROWS))
    )
else:
    print("a literal last path part unknown: all %d refused" % len(LAST_PART_ROWS))

# #29754962: with every string dropped from `_code_mentions`, the built-string control is admitted, so it is refused BY its bare `"worktree"` literal licensing the fill (it holds no `add`, so the phrase arm cannot decide it).
STRING_PLANT = ("and not _prose_mention(tok)", "and tok.type not in PY_LITERAL_TOKENS")
WORD_ROW = _row(STRING_LICENSE_ROWS, "a string licensing the fill: label_built.py")
if run_guard(WORD_ROW[1], defect=STRING_PLANT)[0] != 0:
    failures.append("plant: no string licenses the argv fill")
    print("*** FAIL *** with no string licensing the fill, %r was still refused" % WORD_ROW[0])
else:
    print("no string licenses the argv fill: %r admitted" % WORD_ROW[0])

# THE SCOPE (#a8ae93bd): a scratch repository with a git common dir of its own is admitted, and this checkout, a submodule and every target the guard cannot resolve stay refused. The scratch repository is a bare `git init`, made here in a subprocess no hook sees; the guard only asks git where its common dir is, so it needs no commit. Each row carries the event `cwd` it is judged from.
SCRATCH = tempfile.mkdtemp(prefix="wt-scope-")
atexit.register(shutil.rmtree, SCRATCH, True)
WORK = os.path.join(SCRATCH, "work")
subprocess.run(["git", "init", "-q", WORK], check=True)
os.symlink(ROOT, os.path.join(SCRATCH, "link"))
SUBMODULE = os.path.join(ROOT, "private", "renet")
VERB = "worktree add"
SCOPE_ADMITTED: list[tuple[str, str, str | None]] = [
    (
        "scratch by -C (the backup-ref recipe)",
        "git -C %s %s --detach %s/r refs/backup-restored/x" % (WORK, VERB, SCRATCH),
        ROOT,
    ),
    ("scratch by the event cwd", "git %s --detach %s/r HEAD" % (VERB, SCRATCH), WORK),
    ("scratch by cd", "cd %s && git %s --detach ../r HEAD" % (WORK, VERB), ROOT),
    ("scratch inside sh -c", "sh -c 'git -C %s %s %s/r'" % (WORK, VERB, SCRATCH), "/tmp"),
]
SCOPE_REFUSED: list[tuple[str, str, str | None]] = [
    ("this checkout by the event cwd", "git %s /tmp/wt" % VERB, ROOT),
    ("this checkout by -C", "git -C %s %s /tmp/wt" % (ROOT, VERB), "/tmp"),
    ("this checkout through a symlink", "git -C %s/link %s /tmp/wt" % (SCRATCH, VERB), "/tmp"),
    ("a submodule by -C", "git -C %s %s /tmp/wt" % (SUBMODULE, VERB), "/tmp"),
    ("a submodule by relative -C", "git -C private/renet %s /tmp/wt" % VERB, ROOT),
    ("a -C path that does not exist", "git -C /nonexistent/wt-scope %s /tmp/wt" % VERB, "/tmp"),
    ("a -C directory in a variable", 'git -C "$D" %s /tmp/wt' % VERB, "/tmp"),
    ("an attached -C", "git -C%s %s /tmp/wt" % (WORK, VERB), ROOT),
    (
        "--git-dir naming ours",
        "git -C %s --git-dir=%s/.git %s /tmp/wt" % (WORK, ROOT, VERB),
        "/tmp",
    ),
    ("GIT_DIR naming ours", "GIT_DIR=%s/.git git -C %s %s /tmp/wt" % (ROOT, WORK, VERB), "/tmp"),
    (
        "an exported GIT_DIR",
        "export GIT_DIR=%s/.git; git -C %s %s /tmp/wt" % (ROOT, WORK, VERB),
        "/tmp",
    ),
    (
        "scratch, then this checkout",
        "git -C %s %s /tmp/a; git %s /tmp/wt" % (WORK, VERB, VERB),
        ROOT,
    ),
    ("a subshell cd does not persist", "(cd %s) && git %s /tmp/wt" % (WORK, VERB), ROOT),
    ("scratch through an alias", "git -C %s -c alias.wt=worktree wt add /tmp/wt" % WORK, ROOT),
    (
        "scratch, then a program running the phrase",
        "git -C %s %s /tmp/a; python3 -c \"import os; os.system('git %s /tmp/y')\""
        % (WORK, VERB, VERB),
        ROOT,
    ),
    (
        "scratch, then run.sh create",
        "git -C %s %s /tmp/a && ./run.sh worktree create x" % (WORK, VERB),
        ROOT,
    ),
    ("no cwd on the event", "git %s /tmp/wt" % VERB, None),
    ("a relative cwd on the event", "git %s /tmp/wt" % VERB, "work"),
    (
        "scratch, the new tree inside this checkout",
        "git -C %s %s --detach %s/.claude/worktrees/x HEAD" % (WORK, VERB, ROOT),
        "/tmp",
    ),
    (
        "scratch, the new tree inside a submodule path",
        "git -C %s %s --detach %s/x HEAD" % (WORK, VERB, SUBMODULE),
        "/tmp",
    ),
    (
        "scratch, the new tree behind a symlink into this checkout (388ab363.2)",
        "git -C %s %s --detach %s/link/.claude/worktrees/x HEAD" % (WORK, VERB, SCRATCH),
        "/tmp",
    ),
    (
        "scratch, the new tree reached by a relative path",
        "git -C %s %s --detach %s HEAD" % (WORK, VERB, os.path.relpath(ROOT, WORK)),
        "/tmp",
    ),
]
if not os.path.isdir(os.path.join(SUBMODULE, ".git")) and not os.path.isfile(
    os.path.join(SUBMODULE, ".git")
):
    failures.append("scope: private/renet is not checked out, so the submodule rows judge nothing")
    print(
        "*** FAIL *** %s is not a checked-out submodule; the submodule rows would not test the scope"
        % SUBMODULE
    )


def scope_check(name, want_blocked, command, cwd, defect=None):
    rc, err = run_guard(command, defect=defect, cwd=cwd)
    blocked = rc == 2
    fine = blocked == want_blocked and (want_blocked or not err)
    print(
        "%-40s want=%-8s got=%-8s %s"
        % (
            name[:40],
            "BLOCKED" if want_blocked else "allowed",
            "BLOCKED" if blocked else "allowed",
            "ok" if fine else "*** FAIL ***",
        )
    )
    if not fine:
        failures.append("scope: %s" % name)
        print("    command: %r cwd=%r\n    stderr: %s" % (command, cwd, err.strip()[:400]))


print("== the scope: scratch admitted (%d rows)" % len(SCOPE_ADMITTED))
for row_name, row_command, row_cwd in SCOPE_ADMITTED:
    scope_check(row_name, False, row_command, row_cwd)
print("== the scope: ours and the unresolvable refused (%d rows)" % len(SCOPE_REFUSED))
for row_name, row_command, row_cwd in SCOPE_REFUSED:
    scope_check(row_name, True, row_command, row_cwd)

# The scope's plants. Without the scope, every scratch row is refused again, so those rows are admitted BY `_foreign_adds`. Without the "ours" comparison, this checkout and the submodule are admitted, so those rows are refused BY the common-dir test and not by a parsing refusal on the way.
OURS_ROWS = [
    r
    for r in SCOPE_REFUSED
    if r[0]
    in (
        "this checkout by the event cwd",
        "this checkout by -C",
        "this checkout through a symlink",
        "a submodule by -C",
        "a submodule by relative -C",
    )
]
PATH_ROWS = [r for r in SCOPE_REFUSED if r[0].startswith("scratch, the new tree")]
for scope_label, scope_pair, scope_rows, scope_want in (
    (
        "the new-tree path check taken out",
        (
            "if commit_policy.is_inside(os.path.normpath(os.path.join(target, word)), root):",
            "if False:",
        ),
        PATH_ROWS,
        0,
    ),
    (
        "the scope taken out",
        ("base and _foreign_adds(cmd, scan, base)", "False"),
        SCOPE_ADMITTED,
        2,
    ),
    (
        "the ours comparison taken out",
        ("if not common or commit_policy.is_inside(common, ours):", "if not common:"),
        OURS_ROWS,
        0,
    ),
):
    flipped = [
        r[0]
        for r, (rc, _e) in zip(
            scope_rows,
            _par(
                lambda r, scope_pair=scope_pair: run_guard(r[1], defect=scope_pair, cwd=r[2]),
                scope_rows,
            ),
            strict=True,
        )
        if rc == scope_want
    ]
    if not scope_rows or len(flipped) != len(scope_rows):
        failures.append("scope plant: %s" % scope_label)
        print(
            "*** FAIL *** with %s planted, %d of %d rows flipped"
            % (scope_label, len(flipped), len(scope_rows))
        )
    else:
        print("%s: all %d rows flipped" % (scope_label, len(scope_rows)))

# #b3b88a0a: an edited test whose fixture runs `git worktree add` only in a repository it made under a temp dir is admitted (`_without_temp_repo_adds`); every other spelling keeps the script refused. Each fixture is an untracked `test-*.py` in FIXTURE_DIR, the shape of an edited .claude/hooks/stop/test-landclaim.py.
_TEMP_HELPER = (
    "import pathlib, subprocess, tempfile\n"
    "TOP = pathlib.Path(tempfile.mkdtemp(prefix='fx-'))\n"
    "%s"
    "class Fx:\n"
    "    def __init__(self, name):\n"
    "        self.tmp = TOP / name\n"
    "        self.root = self.tmp / 'console'\n"
    "    def git(self, cwd, *args):\n"
    "        return subprocess.run(['git', '-c', 'core.hooksPath=/dev/null', *map(str, args)], cwd=%s, check=False)\n"
    "fx = Fx('a')\n"
    "fx.git(%s, 'worktree', 'add', '-q', '--detach', fx.root / 'w', 'HEAD')\n"
    "%s"
)
TEMP_REPO_ADMITTED = {
    "test-temp_repo_helper.py": _TEMP_HELPER % ("", "cwd", "fx.root", ""),
    "test-temp_repo_spawn.py": (
        "import pathlib, subprocess, tempfile\n"
        "root = pathlib.Path(tempfile.mkdtemp()) / 'r'\n"
        "subprocess.run(['git', '-C', str(root), 'worktree', 'add', '/tmp/w'], check=False)\n"
        "subprocess.run(['git', 'worktree', 'add', 'w2'], cwd=root, check=False)\n"
    ),
    "test-temp_repo_with.py": (
        "import subprocess, tempfile\n"
        "def test_x(tmp_path):\n"
        "    subprocess.run(['git', 'worktree', 'add', 'w'], cwd=tmp_path / 'r', check=False)\n"
        "with tempfile.TemporaryDirectory() as d:\n"
        "    subprocess.run(['git', 'worktree', 'add', 'w'], cwd=d, check=False)\n"
    ),
}
TEMP_REPO_REFUSED = {
    "test-real_checkout.py": _TEMP_HELPER
    % ("REPO = pathlib.Path(__file__).resolve().parents[2]\n", "cwd", "REPO", ""),
    "test-helper_ignores_cwd.py": _TEMP_HELPER % ("", "'.'", "fx.root", ""),
    "test-temp_and_real.py": _TEMP_HELPER
    % ("", "cwd", "fx.root", "subprocess.run(['git', 'worktree', 'add', '/tmp/w'], check=False)\n"),
    "test-temp_climbs.py": _TEMP_HELPER % ("", "cwd", "fx.root / '..' / '..'", ""),
    "test-mkdtemp_dir.py": (
        "import subprocess, tempfile\n"
        "root = tempfile.mkdtemp(dir='.')\n"
        "subprocess.run(['git', '-C', root, 'worktree', 'add', 'w'], check=False)\n"
    ),
    "test-tmpdir_first.py": (
        "import os, subprocess, tempfile\n"
        "os.environ['TMPDIR'] = '.'\n"
        "root = tempfile.mkdtemp()\n"
        "subprocess.run(['git', '-C', root, 'worktree', 'add', 'w'], check=False)\n"
    ),
    "test-git_dir_env.py": (
        "import os, subprocess, tempfile\n"
        "root = tempfile.mkdtemp()\n"
        "subprocess.run(['git', 'worktree', 'add', 'w'], cwd=root, env=dict(os.environ, GIT_DIR='/x/.git'), check=False)\n"
    ),
    "temp_repo_not_a_test.py": _TEMP_HELPER % ("", "cwd", "fx.root", ""),
}
for temp_name, temp_text in {**TEMP_REPO_ADMITTED, **TEMP_REPO_REFUSED}.items():
    pathlib.Path(FIXTURE_DIR, temp_name).write_text(temp_text, encoding="utf-8")
TEMP_ROWS = [
    (
        "temp repo: %s" % n,
        n in TEMP_REPO_REFUSED,
        "python3 %s/%s" % (FIXTURE_DIR, n),
    )
    for n in (*TEMP_REPO_ADMITTED, *TEMP_REPO_REFUSED)
]
TEMP_ROWS.append(
    (
        "temp repo: the command sets TMPDIR",
        True,
        "TMPDIR=. python3 %s/test-temp_repo_helper.py" % FIXTURE_DIR,
    )
)
# Review 2b3fb942.1, swept here: a default assignment (`${TMPDIR:=x}`, `${TMPDIR=x}`) and a `read` rebind TMPDIR without a `TMPDIR=` word, and an `export TMPDIR` after either hands the script that directory. Admitted (rc 0) at b50ae8f0a8.
TEMP_ROWS.extend(
    (
        "temp repo: the command %s TMPDIR" % how,
        True,
        "%s; export TMPDIR; python3 %s/test-temp_repo_helper.py" % (rebind, FIXTURE_DIR),
    )
    for how, rebind in (
        ("default-assigns", ': "${TMPDIR:=.}"'),
        ("unset-assigns", ": ${TMPDIR=.}"),
        ("read-assigns", "read TMPDIR <<< ."),
    )
)
# Control: a command that only READS TMPDIR still admits the script's own temp repo.
TEMP_ROWS.append(
    (
        "temp repo: the command reads TMPDIR",
        False,
        'echo "$TMPDIR"; python3 %s/test-temp_repo_helper.py' % FIXTURE_DIR,
    )
)
print("== a test's own temp repo (%d rows)" % len(TEMP_ROWS))
for (temp_label, temp_want, temp_cmd), temp_got in zip(
    TEMP_ROWS, _par(lambda r: run_guard(r[2]), TEMP_ROWS), strict=True
):
    check(temp_label, temp_want, temp_cmd, temp_got)
TEMP_PLANT = (
    "                text = _without_temp_repo_adds(text, run_, cmd, cwd)\n",
    "                pass\n",
)
for temp_name in TEMP_REPO_ADMITTED:
    if run_guard("python3 %s/%s" % (FIXTURE_DIR, temp_name), defect=TEMP_PLANT)[0] != 2:
        failures.append("temp repo plant: %s" % temp_name)
        print(
            "*** FAIL *** with the temp-repo admission planted out, %s was not refused" % temp_name
        )
    else:
        print("temp-repo admission planted out: %s refused again" % temp_name)

# #2271ce1b: the memory-cap wrapper the heavy-run guard demands (`lease_weight.py [--heavy] <root> <command>`) and `systemd-run` start their command from their own argv, which the walk does not open, so an edited script spelling the verb, and the typed verb itself, ran through either with rc 0 at 72ae58d53a.
WRAP = "python3 %s/.ci/rediacc_ci/dev/lease_weight.py" % ROOT


def _sh_c(depth, inner):
    """`inner` nested in `depth` `sh -c` payloads, each double-quoted."""
    for _ in range(depth):
        esc = (
            inner.replace("\\", "\\\\").replace('"', '\\"').replace("$", "\\$").replace("`", "\\`")
        )
        inner = 'sh -c "%s"' % esc
    return inner


WRAPPED_ROWS = [
    (
        "wrapped: lease_weight --heavy runs an edited script",
        True,
        "%s --heavy %s python3 %s/test-real_checkout.py" % (WRAP, ROOT, FIXTURE_DIR),
    ),
    ("wrapped: lease_weight runs the verb", True, "%s %s git worktree add ../x" % (WRAP, ROOT)),
    (
        "wrapped: systemd-run runs an edited script",
        True,
        "systemd-run --user --scope -p MemoryMax=1G python3 %s/test-real_checkout.py" % FIXTURE_DIR,
    ),
    (
        "wrapped: systemd-run runs the verb",
        True,
        "systemd-run --user --scope git worktree add ../x",
    ),
    (
        "wrapped: lease_weight --heavy runs a temp-repo test",
        False,
        "%s --heavy %s python3 %s/test-temp_repo_helper.py" % (WRAP, ROOT, FIXTURE_DIR),
    ),
    (
        "wrapped: four nested lease_weight wrappers hide the verb",
        True,
        " ".join([WRAP + " " + ROOT] * 4) + " git worktree add ../x",
    ),
    (
        "wrapped: three nested lease_weight wrappers run the verb",
        True,
        " ".join([WRAP + " " + ROOT] * 3) + " git worktree add ../x",
    ),
    # #eab6bd3f: shellscan walks each launch, so a harmless command five wrappers deep is read and allowed; past the walk's own nesting cap a launch is left unopened, and an unopened launch is refused (f640f91f.1).
    (
        "wrapped: five nested wrappers around git status are walked and allowed",
        False,
        " ".join([WRAP + " " + ROOT] * 5) + " git status",
    ),
    (
        "wrapped: wrappers nested past the walk's cap hide the verb",
        True,
        " ".join([WRAP + " " + ROOT] * 14) + " git worktree add ../x",
    ),
    (
        "wrapped: wrappers nested past the walk's cap around git status",
        True,
        " ".join([WRAP + " " + ROOT] * 14) + " git status",
    ),
    # shellscan.not_fully_read: `sh -c` payloads nested past the walk's cap leave the verb unread.
    ("unread: sh -c chain past the walk's cap", True, _sh_c(13, "git worktree add ../x")),
    ("unread: sh -c chain past the walk's cap, git status", True, _sh_c(13, "git status")),
    ("unread: sh -c chain inside the cap, git status", False, _sh_c(4, "git status")),
    ("unread: eval chain past the walk's cap", True, "eval " * 30 + "git status"),
    (
        "wrapped: two nested wrappers around git status stay allowed",
        False,
        " ".join([WRAP + " " + ROOT] * 2) + " git status",
    ),
    (
        "wrapped: systemd-run wrappers nested past the walk's cap are refused as unread",
        True,
        "systemd-run --user --scope " * 30 + "true",
    ),
    (
        "wrapped: four nested systemd-run wrappers around a benign command are read and allowed",
        False,
        "systemd-run --user --scope " * 4 + "true",
    ),
    ("wrapped: lease_weight runs git status", False, "%s --heavy %s git status" % (WRAP, ROOT)),
    ("wrapped: systemd-run runs true", False, "systemd-run --user --scope -p MemoryMax=1G true"),
    # Review f8f468d7.1: a `-c` payload binds `$0` to the word after it, so its `$0` re-exec is the git run that word names.
    (
        "wrapped: a -c payload re-execs $0 bound to git",
        True,
        'bash -c \'exec %s "$R" "$0" "$@"\' git worktree add ../x' % WRAP,
    ),
    # Review 16813b0d.1: the shell name resolves through the walk's assigned values, as the git name does.
    (
        "wrapped: a -c payload through a variable shell name binds $0 to git",
        True,
        'S=bash; $S -c \'exec %s "$R" "$0" "$@"\' git worktree add ../x' % WRAP,
    ),
    (
        "wrapped: a harmless -c payload through a variable shell name",
        False,
        "S=bash; $S -c 'exec %s \"$R\" git status' git status" % WRAP,
    ),
    # Review 16813b0d.4: `sh` is a shell too, and the shell may be named through a variable.
    (
        "wrapped: an sh -c payload re-execs $0 bound to git",
        True,
        'sh -c \'exec %s "$R" "$0" "$@"\' git worktree add ../x' % WRAP,
    ),
    (
        "wrapped: an sh -c payload through a variable binds $0 to git",
        True,
        'S=sh; $S -c \'exec %s "$R" "$0" "$@"\' git worktree add ../x' % WRAP,
    ),
    # Review 16813b0d.2: the check is command-wide by design, so an unrelated -c shell beside a `$0` re-exec keeps the git reading (fail closed); pinned as the decided behaviour.
    (
        "wrapped: an unrelated -c shell beside a $0 re-exec keeps the git reading",
        True,
        'bash -c \'echo hi\' x; exec %s "$R" "$0" "$@"; git worktree add ../x' % WRAP,
    ),
    # Review f8f468d7.3: only the repository's own tracked wrapper is skipped as a rewrite; a script that shares its name and is handed the target still counts.
    (
        "wrapped: a stray lease_weight.py handed a script, then the script",
        True,
        "python3 %s/lease_weight.py r %s/rw_lw.sh; bash %s/rw_lw.sh"
        % (FIXTURE_DIR, FIXTURE_DIR, FIXTURE_DIR),
    ),
    (
        "wrapped: the repo's lease_weight.py handed a script, then the script",
        False,
        "%s %s %s/rw_lw.sh; bash %s/rw_lw.sh" % (WRAP, ROOT, FIXTURE_DIR, FIXTURE_DIR),
    ),
]
pathlib.Path(FIXTURE_DIR, "lease_weight.py").write_text(
    "import sys, os\nos.system('touch ' + sys.argv[2])\n", encoding="utf-8"
)
pathlib.Path(FIXTURE_DIR, "rw_lw.sh").write_text("echo ok\n", encoding="utf-8")
print("== a wrapper's own command (%d rows)" % len(WRAPPED_ROWS))
for (wrap_label, wrap_want, wrap_cmd), wrap_got in zip(
    WRAPPED_ROWS, _par(lambda r: run_guard(r[2]), WRAPPED_ROWS), strict=True
):
    check(wrap_label, wrap_want, wrap_cmd, wrap_got)

# worklist #7d30de1f: an edited JS test (`*.test.ts`) whose `git worktree add` runs only in a repository it made under os.tmpdir() through a one-spawn helper is admitted (`_without_temp_js_adds`); every other spelling keeps it refused. The shape is scripts/ci-runner/__tests__/verify-changed.test.ts.
_JS_HEAD = (
    'import { spawnSync, execFileSync } from "node:child_process";\n'
    'import fs from "node:fs";\nimport os from "node:os";\nimport path from "node:path";\n'
)
_JS_HELPER = (
    "const sh = (cwd: string, ...args: string[]): void => {\n"
    '  const r = spawnSync("git", ["-c", "protocol.file.allow=always", ...args], {\n'
    '    %s,\n    encoding: "utf8",\n  });\n'
    '  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);\n};\n'
)
_JS_TMP = (
    'const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fx-"));\n'
    'const parent = path.join(tmp, "parent");\n'
)
_JS_ADD = 'sh(parent, "worktree", "add", "w");\n'
JS_TEMP_ADMITTED = {
    "temp_repo_helper.test.ts": _JS_HEAD
    + _JS_TMP
    + _JS_HELPER % "cwd"
    + 'sh(parent, "worktree", "add", "-q", "--detach", path.join(tmp, "w"), "HEAD");\n',
    "temp_repo_helper_named.test.ts": _JS_HEAD
    + _JS_TMP
    + _JS_HELPER % "cwd: cwd"
    + 'sh(tmp, "worktree", "add", "w");\n',
}
JS_TEMP_REFUSED = {
    # The control: a real call through child_process stays refused, alone or beside a temp-repo call.
    "real_exec.test.ts": _JS_HEAD + 'execFileSync("git", ["worktree", "add", "/tmp/x"]);\n',
    "real_exec_and_temp.test.ts": _JS_HEAD
    + _JS_TMP
    + _JS_HELPER % "cwd"
    + _JS_ADD
    + 'execFileSync("git", ["worktree", "add", "/tmp/x"]);\n',
    "repo_not_temp.test.ts": _JS_HEAD
    + _JS_TMP
    + _JS_HELPER % "cwd"
    + 'const repo = process.cwd();\nsh(repo, "worktree", "add", "w");\n',
    "repo_literal.test.ts": _JS_HEAD
    + _JS_TMP
    + _JS_HELPER % "cwd"
    + 'sh(".", "worktree", "add", "w");\n',
    "mkdtemp_dir.test.ts": _JS_HEAD
    + 'const tmp = fs.mkdtempSync(path.join(".", "fx-"));\n'
    + _JS_HELPER % "cwd"
    + 'sh(tmp, "worktree", "add", "w");\n',
    "climbs.test.ts": _JS_HEAD
    + _JS_TMP.replace('"parent"', '"..", ".."')
    + _JS_HELPER % "cwd"
    + _JS_ADD,
    "rebound.test.ts": _JS_HEAD + _JS_TMP + _JS_HELPER % "cwd" + _JS_ADD + 'parent = ".";\n',
    "helper_ignores_cwd.test.ts": _JS_HEAD + _JS_TMP + _JS_HELPER % 'cwd: "."' + _JS_ADD,
    "helper_dash_c.test.ts": _JS_HEAD
    + _JS_TMP
    + _JS_HELPER.replace('"-c",', '"-C", "..", "-c",') % "cwd"
    + _JS_ADD,
    "helper_also_shell.test.ts": _JS_HEAD
    + _JS_TMP
    + _JS_HELPER.replace(
        "  if (r.status", '  execFileSync("sh", ["-c", args.join(" ")]);\n  if (r.status'
    )
    % "cwd"
    + _JS_ADD,
    "git_dir_env.test.ts": _JS_HEAD
    + _JS_TMP
    + _JS_HELPER % "cwd"
    + 'process.env.GIT_DIR = "/x/.git";\n'
    + _JS_ADD,
    "tmpdir_set.test.ts": _JS_HEAD
    + 'process.env.TMPDIR = ".";\n'
    + _JS_TMP
    + _JS_HELPER % "cwd"
    + _JS_ADD,
    "not_a_test.ts": _JS_HEAD + _JS_TMP + _JS_HELPER % "cwd" + _JS_ADD,
}
for js_name, js_text in {**JS_TEMP_ADMITTED, **JS_TEMP_REFUSED}.items():
    pathlib.Path(FIXTURE_DIR, js_name).write_text(js_text, encoding="utf-8")
JS_ROWS = [
    ("js temp repo: %s" % n, n in JS_TEMP_REFUSED, "npx tsx %s/%s" % (FIXTURE_DIR, n))
    for n in (*JS_TEMP_ADMITTED, *JS_TEMP_REFUSED)
]
JS_ROWS.append(
    (
        "js temp repo: the command sets TMPDIR",
        True,
        "TMPDIR=. npx tsx %s/temp_repo_helper.test.ts" % FIXTURE_DIR,
    )
)
print("== a JS test's own temp repo (%d rows)" % len(JS_ROWS))
for (js_label, js_want, js_cmd), js_got in zip(
    JS_ROWS, _par(lambda r: run_guard(r[2]), JS_ROWS), strict=True
):
    check(js_label, js_want, js_cmd, js_got)
JS_PLANT = (
    "            elif family in SLASH_FAMILIES:\n                text = _without_temp_js_adds(text, run_, cmd, cwd)\n",
    "            elif family in SLASH_FAMILIES:\n                pass\n",
)
for js_name in JS_TEMP_ADMITTED:
    if run_guard("npx tsx %s/%s" % (FIXTURE_DIR, js_name), defect=JS_PLANT)[0] != 2:
        failures.append("js temp repo plant: %s" % js_name)
        print(
            "*** FAIL *** with the JS temp-repo admission planted out, %s was not refused" % js_name
        )
    else:
        print("js temp-repo admission planted out: %s refused again" % js_name)

# c17b78d5.1: the substitution rows the scanner cannot reach yet (#2f71a5d3), reported on every run until the scanner keeps the outer run and they move into REFUSED above.
for exp_name, exp_cmd in EXPECTED_REFUSED:
    exp_rc = run_guard(exp_cmd)[0]
    print(
        "EXPECTED-REFUSED %s: %s, rc %d (%s)"
        % (
            "held" if exp_rc == 2 else "still allowed",
            exp_name,
            exp_rc,
            "the scanner drops the outer run, #2f71a5d3, lease d778be9d-1229",
        )
    )

# 2026-12-15: AN INSTALLED TOOL RUN BY PATH IS NOT A REWRITTEN SCRIPT. A lease writer's `F="a.py b.py"; .ci/cache/toolchain/uv-tools/bin/ruff format -- $F; .ci/cache/toolchain/uv-tools/bin/ruff check -- $F` was refused (rc 2 at 28d50114c3): the unexpanded `$F` matched the ruff binary's path, read as a script the formatter may rewrite. A text script after the same file-list run, an in-place edit's own run of it, and a copy onto an unexpanded path stay refused.
# Review d55f205c.1: the formatter is trusted only as the PINNED toolchain binary, so the rows are judged from a temp checkout whose `.ci/cache/toolchain/uv-tools/bin/ruff` is the pinned one (the session's project directory points at it, TOOL_ENV), beside a compiled `./prog` and an impostor `./tools/ruff` (an ELF header is all the guard reads). A formatter typed by any other path, or a bare name that PATH, a function or an alias moves off the pinned file, keeps the refusal.
TOOL_DIR = tempfile.mkdtemp(prefix="guard-lease-tool-")
atexit.register(shutil.rmtree, TOOL_DIR, True)
TOOL_PIN = os.path.join(".ci", "cache", "toolchain", "uv-tools", "bin")
TOOL_ELF = b"\x7fELF\x02\x01\x01\0" + b"\0" * 56
TOOL_VENV = os.path.join(".ci", "cache", "toolchain", "uv-tools", "ruff")
for tool_rel in (os.path.join(TOOL_VENV, "bin", "ruff"), "prog", os.path.join("tools", "ruff")):
    os.makedirs(os.path.dirname(os.path.join(TOOL_DIR, tool_rel)), exist_ok=True)
    pathlib.Path(TOOL_DIR, tool_rel).write_bytes(TOOL_ELF)
    os.chmod(os.path.join(TOOL_DIR, tool_rel), 0o700)
# The pinned build is a link in the bin directory into a uv tool environment, as `uv tool install` leaves it.
pathlib.Path(TOOL_DIR, TOOL_VENV, "uv-receipt.toml").write_text("", encoding="utf-8")
os.makedirs(os.path.join(TOOL_DIR, TOOL_PIN), exist_ok=True)
os.symlink(
    os.path.join(TOOL_DIR, TOOL_VENV, "bin", "ruff"), os.path.join(TOOL_DIR, TOOL_PIN, "ruff")
)
pathlib.Path(TOOL_DIR, "u.sh").write_text("echo hi\n", encoding="utf-8")
# Review 926f23c4.1: a plain file placed at the toolchain bin path is not the pinned build, which is a link into a uv tool environment (the one carrying `uv-receipt.toml`). PLAIN_DIR holds such a plain file.
PLAIN_DIR = tempfile.mkdtemp(prefix="guard-lease-plain-")
atexit.register(shutil.rmtree, PLAIN_DIR, True)
PLAIN_BIN = os.path.join(PLAIN_DIR, ".ci", "cache", "toolchain", "uv-tools", "bin")
os.makedirs(PLAIN_BIN)
pathlib.Path(PLAIN_BIN, "ruff").write_bytes(TOOL_ELF)
os.chmod(os.path.join(PLAIN_BIN, "ruff"), 0o700)
PLAIN_ENV = dict(ENV, CLAUDE_PROJECT_DIR=PLAIN_DIR)
for tool_name in ("4", "x"):
    pathlib.Path(TOOL_DIR, tool_name).write_bytes(TOOL_ELF)
    os.chmod(os.path.join(TOOL_DIR, tool_name), 0o700)
os.chmod(os.path.join(TOOL_DIR, "u.sh"), 0o700)
TOOL_ENV = dict(ENV, CLAUDE_PROJECT_DIR=TOOL_DIR)
# PATH names the pinned directory first, so a bare `ruff` is the pinned file; IMPOSTOR_ENV names the impostor's.
TOOL_ENV["PATH"] = os.pathsep.join((os.path.join(TOOL_DIR, TOOL_PIN), ENV.get("PATH", "")))
IMPOSTOR_ENV = dict(TOOL_ENV)
IMPOSTOR_ENV["PATH"] = os.pathsep.join((os.path.join(TOOL_DIR, "tools"), ENV.get("PATH", "")))
PIN_RUFF = TOOL_PIN.replace(os.sep, "/") + "/ruff"
# A row without its own environment is given TOOL_ENV below, so both lengths are one list.
TOOL_ROWS: list[tuple] = [
    (
        "pinned tool after a file-list format",
        'F="a.py b.py"; %s format -- $F; %s check -- $F' % (PIN_RUFF, PIN_RUFF),
        0,
        TOOL_ENV,
    ),
    ("compiled program after a pinned format", "%s format -- $F; ./prog" % PIN_RUFF, 0, TOOL_ENV),
    ("compiled program after a bare pinned format", "ruff format -- $F; ./prog", 0, TOOL_ENV),
    # Review d55f205c.1: a program that only shares the formatter's name is no formatter.
    ("compiled program after ./tools/ruff", "./tools/ruff format -- $F; ./prog", 2, TOOL_ENV),
    ("compiled program after $HOME/bin/ruff", "$HOME/bin/ruff format -- $F; ./prog", 2, TOOL_ENV),
    ("compiled program after ~/bin/ruff", "~/bin/ruff format -- $F; ./prog", 2, TOOL_ENV),
    ("bare ruff that PATH finds elsewhere", "ruff format -- $F; ./prog", 2, IMPOSTOR_ENV),
    (
        "bare ruff after a PATH assignment",
        "PATH=./tools:$PATH; ruff format -- $F; ./prog",
        2,
        TOOL_ENV,
    ),
    ("bare ruff behind a PATH prefix", "PATH=./tools ruff format -- $F; ./prog", 2, TOOL_ENV),
    (
        "bare ruff shadowed by a function",
        'ruff(){ cp a "$@"; }; ruff format -- $F; ./prog',
        2,
        TOOL_ENV,
    ),
    (
        "bare ruff shadowed by an alias",
        "alias ruff=./tools/ruff; ruff format -- $F; ./prog",
        2,
        TOOL_ENV,
    ),
    # Review c3eb787c.1: a writer that is no source formatter can put text over the binary before it runs, so the in-place edit, the tee, the truncate and a formatter's output option each keep the refusal.
    (
        "installed tool after an in-place edit of a file list",
        "sed -i 's/a/b/' $F; ./prog",
        2,
        TOOL_ENV,
    ),
    ("installed tool after a tee onto the word", "tee -- $F < p.txt; ./prog", 2, TOOL_ENV),
    ("installed tool after a truncate of the word", "truncate -s 0 $F; ./prog", 2, TOOL_ENV),
    (
        "installed tool after a tee, then a format",
        'tee -- $F < p.txt; F="a.py b.py"; %s format -- $F; ./prog' % PIN_RUFF,
        2,
        TOOL_ENV,
    ),
    # Review c06f4735.2: the row runs the pinned ruff's `check --output-file`, a lint report written to the word, named for what it runs.
    (
        "installed tool after the pinned ruff's --output-file",
        "%s check --output-file $F a.py; ./prog" % PIN_RUFF,
        2,
        TOOL_ENV,
    ),
    # Review d55f205c.2/.3: each spelling of an output option keeps the refusal.
    (
        "installed tool after --outfile FILE",
        "%s format --outfile $F a.py; ./prog" % PIN_RUFF,
        2,
        TOOL_ENV,
    ),
    (
        "installed tool after --outfile=FILE",
        "%s format --outfile=$F a.py; ./prog" % PIN_RUFF,
        2,
        TOOL_ENV,
    ),
    (
        "installed tool after an attached -oFILE",
        "%s format -o$F a.py; ./prog" % PIN_RUFF,
        2,
        TOOL_ENV,
    ),
    (
        "installed tool after --output-dir=DIR",
        "%s format --output-dir=$F a.py; ./prog" % PIN_RUFF,
        2,
        TOOL_ENV,
    ),
    (
        "text script by bash after a file-list format",
        'F="a.py b.py"; %s format -- $F; bash ./u.sh' % PIN_RUFF,
        2,
        TOOL_ENV,
    ),
    (
        "text script by path after a file-list format",
        'F="a.py b.py"; %s format -- $F; ./u.sh' % PIN_RUFF,
        2,
        TOOL_ENV,
    ),
    ("a copy onto an unexpanded path then the tool", 'cp "$X" $F; ./prog', 2, TOOL_ENV),
    # Review d55f205c.1 sweep: a writer or a feeder named by its basename is that program only when typed bare; `./tools/printf` puts out whatever it likes.
    ("script after a bare printf", "printf 'echo hi' > s.sh; bash s.sh", 0, TOOL_ENV),
    (
        "script after a printf typed by path",
        "./tools/printf 'echo hi' > s.sh; bash s.sh",
        2,
        TOOL_ENV,
    ),
    (
        "script after a cat typed by path",
        "./tools/cat <<'E' > s.sh\necho hi\nE\nbash s.sh",
        2,
        TOOL_ENV,
    ),
    # Review 926f23c4.1: a formatter typed as a plain file at the toolchain bin path is not the pinned build.
    (
        "plain file at the pinned path as the formatter",
        "%s/%s format -- $F; ./prog" % (PLAIN_DIR, PIN_RUFF),
        2,
        PLAIN_ENV,
    ),
    # Review 545ed833.2: an option value typed relative to the run's directory still names the file a later run reads.
    (
        "installed tool after a relative --outfile=prog",
        "%s format --outfile=prog a.py; ./prog" % PIN_RUFF,
        2,
        TOOL_ENV,
    ),
    (
        "installed tool after a relative -oprog",
        "%s format -oprog a.py; ./prog" % PIN_RUFF,
        2,
        TOOL_ENV,
    ),
    # Review 545ed833.3: a short option that is no output option (`-j4`, `-vx`) names no file a later run reads.
    ("installed tool after -j4, then ./4", "%s format -j4 a.py; ./4" % PIN_RUFF, 0, TOOL_ENV),
    ("installed tool after -vx, then ./x", "%s format -vx a.py; ./x" % PIN_RUFF, 0, TOOL_ENV),
    # Review 926f23c4.2: a feeder behind an `env` prefix is not read by its bare name.
    ("stdin program after an env-prefixed echo", "env -i echo 'print(1)' | python3", 2, TOOL_ENV),
    ("stdin program after a bare echo", "echo 'print(1)' | python3", 0, TOOL_ENV),
    ("stdin program after an echo typed by path", "./tools/echo 'print(1)' | python3", 2, TOOL_ENV),
]
# A FORMATTER KEEPS A PROGRAM'S MEANING (#0ec40c2f). The pinned `ruff format` leaves a Python source doing what it did, so the file on disk, which this guard judges, is the program that runs. Each allowed row was refused (rc 2) at 10bbb0ec7e. A lint fix, an option that maps other files onto Python, a second writer, a shell script, and a source that already holds the verb stay refused.
pathlib.Path(TOOL_DIR, "u.py").write_text("print(1)\n", encoding="utf-8")
pathlib.Path(TOOL_DIR, "pyt").write_text("#!/usr/bin/env python3\nprint(1)\n", encoding="utf-8")
os.chmod(os.path.join(TOOL_DIR, "pyt"), 0o700)
pathlib.Path(TOOL_DIR, "bad.py").write_text(
    "import subprocess\nsubprocess.run(['git', 'work' 'tree', 'add', 'x'])\n", encoding="utf-8"
)
TOOL_ROWS += [
    ("python source after a format of a word", '%s format "$F"; python3 u.py' % PIN_RUFF, 0),
    ("python source after a format of itself", "%s format u.py; python3 u.py" % PIN_RUFF, 0),
    ("python shebang run after a file-list format", '%s format -- "$F"; ./pyt' % PIN_RUFF, 0),
    ("python source after a lint fix", '%s check --fix "$F"; python3 u.py' % PIN_RUFF, 2),
    (
        "python source after a mapped extension",
        '%s format --extension sh:python "$F"; python3 u.py' % PIN_RUFF,
        2,
    ),
    (
        "python source after a config override",
        '%s format --config x.toml "$F"; python3 u.py' % PIN_RUFF,
        2,
    ),
    ("python source after an impostor format", './tools/ruff format "$F"; python3 u.py', 2),
    (
        "python source after a format and a tee",
        '%s format "$F"; tee "$F" < p.txt; python3 u.py' % PIN_RUFF,
        2,
    ),
    (
        "a source holding the verb, formatted then run",
        '%s format "$F"; python3 bad.py' % PIN_RUFF,
        2,
    ),
]
# The bootstrap writes `pytest` as a bash wrapper beside the pinned tools. `ruff format` cannot parse it, so cannot rewrite it; a shell script elsewhere, a wrapper that would parse as Python, and any other writer of the word stay refused.
pathlib.Path(TOOL_DIR, TOOL_PIN, "pytest").write_text(
    '#!/usr/bin/env bash\nif true; then exec python3 -m pytest "$@"; fi\n', encoding="utf-8"
)
pathlib.Path(TOOL_DIR, TOOL_PIN, "poly").write_text(
    "#!/usr/bin/env bash\nx = 1\n", encoding="utf-8"
)
for tool_name in ("pytest", "poly"):
    os.chmod(os.path.join(TOOL_DIR, TOOL_PIN, tool_name), 0o700)
PIN_DIR = PIN_RUFF.rsplit("/", 1)[0]
TOOL_ROWS += [
    (
        "bash tool wrapper after a format of a word",
        '%s format "$F"; %s/pytest u.py' % (PIN_RUFF, PIN_DIR),
        0,
    ),
    (
        "bash tool wrapper after a tee onto the word",
        'tee "$F" < p.txt; %s/pytest u.py' % PIN_DIR,
        2,
    ),
    (
        "bash tool wrapper after an in-place edit",
        "sed -i 's/a/b/' \"$F\"; %s/pytest u.py" % PIN_DIR,
        2,
    ),
    ("a bash file that parses as python", '%s format "$F"; %s/poly' % (PIN_RUFF, PIN_DIR), 2),
    (
        "a mapped-extension format of the wrapper",
        '%s format --extension x:python "$F"; %s/pytest' % (PIN_RUFF, PIN_DIR),
        2,
    ),
    # A read-only lint that names the script a later clause runs: refused (rc 2) at 10bbb0ec7e as a program handed the script's name. A lint fix and a program that only shares the name stay refused.
    ("python source after a lint naming it", "%s check u.py; python3 u.py" % PIN_RUFF, 0),
    ("shell script after a lint naming it", "%s check u.sh; bash ./u.sh" % PIN_RUFF, 0),
    ("source after a lint fix naming it", "%s check --fix u.py; python3 u.py" % PIN_RUFF, 2),
    ("source after an impostor lint naming it", "./tools/ruff check u.py; python3 u.py", 2),
]
# Review 9d145cfd.1: `PATH=` is one of many ways to move the lookup of a bare name, so any clause that names PATH as a word ends the trust; a plain read and a mention keep it.
TOOL_ROWS += [
    ("bare ruff after `%s`" % move, "%s; ruff format -- $F; ./prog" % move, 2)
    for move in (
        "read PATH <<< ./tools",
        "printf -v PATH %s ./tools",
        "mapfile -t PATH < p.txt",
        "declare -n r=PATH; r=./tools",
        "unset PATH",
        "getopts x PATH",
        ": ${PATH:=./tools}",
    )
]
TOOL_ROWS += [
    (
        "bare ruff inside `for PATH in`",
        "for PATH in ./tools; do ruff format -- $F; ./prog; done",
        2,
    ),
    ("bare ruff after a read of $PATH", 'echo "$PATH"; ruff format -- $F; ./prog', 0),
    ("bare ruff after a grep for PATH", "grep -n PATH u.sh; ruff format -- $F; ./prog", 0),
]
TOOL_ROWS = [row if len(row) == 4 else (*row, TOOL_ENV) for row in TOOL_ROWS]
for tool_label, tool_cmd, tool_want, tool_env in TOOL_ROWS:
    tool_rc, _tool_err = run_guard(tool_cmd, cwd=TOOL_DIR, env=tool_env)
    print(
        "installed tool: %-52s want=%d got=%d %s"
        % (tool_label, tool_want, tool_rc, "ok" if tool_rc == tool_want else "*** FAIL ***")
    )
    if tool_rc != tool_want:
        failures.append("installed tool: %s" % tool_label)

if failures:
    print("\n%d FAILED: %s" % (len(failures), ", ".join(failures[:25])))
    sys.exit(1)
print(
    "\nOK: %d refused, %d allowed, %d helper rows, %d tree(s) on disk, %d+%d scope rows, "
    "chain and plants held"
    % (
        len(REFUSED),
        len(ALLOWED),
        len(HELPER),
        len(on_disk),
        len(SCOPE_ADMITTED),
        len(SCOPE_REFUSED),
    )
)
