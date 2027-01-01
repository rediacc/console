"""`shellscan.script_operand` and `shellscan.script_target`: the one answer to "what script file does this run execute", and every guard that asks it.

WHY ONE ANSWER (class sweep of item 29d3123a). Four guards worked out a run's script on their own: block_land_scripts split the raw text on separators and skipped a hand list of wrappers, block_agent_store_shell_write, block_review_file_shell_write and block_worktree_add each kept a `_script_of`/`_script_target`/`_script_operand` of their own over the walk's runs. A bypass fixed in one stayed open in the others: `nice -n 5 bash x`, `stdbuf -oL bash x`, `exec -a n bash x`, `bash -o pipefail x`, `env -C dir bash x` and `bash -c "bash x"` each ran a landing chain script block_land_scripts allowed (rc 0 before this change). The prefixes and the directory a literal `cd`/`pushd`/`env -C` leaves are the walk's (`_strip_prefixes`, `run.cwd`); which operand is the script is `script_operand`'s.

THE TABLE IS RUN AGAINST EVERY SWITCHED GUARD, both ways: each prefix and directory shape in front of a script that must be refused, and the same shapes in front of a harmless script, a read of the script, and a syntax check (`bash -n`) that runs nothing.
"""

import json
import os
import stat
import subprocess

import pytest

from rediacc_hooks import dispatch, shellscan, wellknown

CONSOLE = "%s/%s.git" % (wellknown.GH_ORIGIN, wellknown.GH_REPO)


def _runs(cmd):
    return shellscan.every_run(cmd)


def _last(cmd):
    return _runs(cmd)[-1]


# --------------------------------------------------------------------------- the helper itself ---------------------------------------------------------------------------

OPERANDS = [
    # (command, the operand of its LAST run, or None)
    ("bash x.sh", "x.sh"),
    ("sh -e x.sh a b", "x.sh"),
    ("bash -o pipefail x.sh", "x.sh"),
    ("bash -x -- x.sh arg", "x.sh"),
    ("bash --rcfile r x.sh", "x.sh"),
    ("bash -c 'echo hi'", None),
    ("bash", None),
    ("bash -s x.sh", None),
    ("bash -n x.sh", None),
    ("bash -o noexec x.sh", None),
    ("bash -n +n x.sh", "x.sh"),
    ("source d/x.sh", "d/x.sh"),
    (". ./x.sh", "./x.sh"),
    ("./x.sh a", "./x.sh"),
    ("x.sh", None),
    ("python3 p.py", "p.py"),
    ("python3 -c 'print(1)'", None),
    ("python3 -m mod", None),
    ("node -e 1", None),
    ("cat x.sh", None),
    # The prefixes are the walk's.
    ("timeout -k 5 600 bash x.sh", "x.sh"),
    ("timeout --kill-after=5 -s KILL 600 bash x.sh", "x.sh"),
    ("env -i FOO=1 bash x.sh", "x.sh"),
    ("env -u HOME -S 'bash x.sh'", "x.sh"),
    ("nice -n 5 bash x.sh", "x.sh"),
    ("nohup setsid stdbuf -oL ./x.sh", "./x.sh"),
    ("command exec -a name bash x.sh", "x.sh"),
    ("time -p bash x.sh", "x.sh"),
    ("sudo -u root bash x.sh", "x.sh"),
    ("FOO=1 nohup nice -n 5 python3 p.py", "p.py"),
]


@pytest.mark.parametrize(("cmd", "want"), OPERANDS, ids=[c for c, _ in OPERANDS])
def test_script_operand(cmd, want):
    assert shellscan.script_operand(_last(cmd)) == want


TARGETS = [
    # (command, cwd of the hook, the target of its LAST run)
    ("bash x.sh", "/r", "/r/x.sh"),
    ("cd a && bash x.sh", "/r", "/r/a/x.sh"),
    ("cd a; cd b && bash x.sh", "/r", "/r/a/b/x.sh"),
    ("pushd a >/dev/null; ./x.sh", "/r", "/r/a/x.sh"),
    ("env -C a bash x.sh", "/r", "/r/a/x.sh"),
    ("cd /abs && bash x.sh", "/r", "/abs/x.sh"),
    ("(cd a); bash x.sh", "/r", "/r/x.sh"),
    ("cd a && bash -c 'cd b && bash x.sh'", "/r", "/r/a/b/x.sh"),
    ("bash /abs/x.sh", "/r", "/abs/x.sh"),
]


@pytest.mark.parametrize(("cmd", "cwd", "want"), TARGETS, ids=[c for c, _, _ in TARGETS])
def test_script_target(cmd, cwd, want):
    assert shellscan.script_target(_last(cmd), cwd) == want


def test_script_target_expands_the_project_dir_and_home():
    run = _last('cd "$CLAUDE_PROJECT_DIR/a" && bash x.sh')
    assert shellscan.script_target(run, "/elsewhere", project_dir="/p") == "/p/a/x.sh"
    run = _last('bash "${CLAUDE_PROJECT_DIR}/b/x.sh"')
    assert shellscan.script_target(run, "/elsewhere", project_dir="/p") == "/p/b/x.sh"
    run = _last("cd ~/q && bash x.sh")
    assert shellscan.script_target(run, "/elsewhere", project_dir="/p") == os.path.expanduser(
        "~/q/x.sh"
    )
    # Without the project dir nothing is expanded: the text is not a path the hook can name.
    run = _last('bash "$CLAUDE_PROJECT_DIR/b/x.sh"')
    assert "$CLAUDE_PROJECT_DIR" in shellscan.script_target(run, "/elsewhere")


def test_no_operand_no_target():
    assert shellscan.script_target(_last("cat x.sh"), "/r") is None
    assert shellscan.script_target(_last("bash -n x.sh"), "/r") is None


# --------------------------------------------------------------------------- every switched guard, both ways ---------------------------------------------------------------------------

PREFIXES = [
    "",
    "timeout 600 ",
    "timeout -k 5 600 ",
    "timeout --kill-after=5 -s KILL 600 ",
    "env -i FOO=1 ",
    "env -u HOME ",
    "nice -n 5 ",
    "nohup ",
    "setsid ",
    "stdbuf -oL ",
    "command ",
    "exec -a name ",
    "time -p ",
    "FOO=1 nohup nice -n 5 ",
]

# What runs the script `{f}` in directory `{d}` (absolute, or relative to the hook's cwd), with `{p}` a prefix in front of the runner.
SHELL_SHAPES = [
    "{p}bash {d}/{f}",
    "{p}sh -e {d}/{f}",
    "{p}bash -o pipefail {d}/{f}",
    "{p}bash -x -- {d}/{f}",
    "cd {d} && {p}bash {f}",
    "cd {d}; {p}./{f}",
    "pushd {d} >/dev/null; {p}bash {f}",
    "{p}env -C {d} bash {f}",
    "{p}bash -c 'cd {d} && bash {f}'",
    "eval 'cd {d} && {p}bash {f}'",
    "cd {d} && source {f}",
    "cd {d} && . ./{f}",
]
SHELL_SILENT = [
    "cat {d}/{f}",
    "grep -n x {d}/{f}",
    "{p}bash -n {d}/{f}",
    "(cd {d}); {p}bash {f}",
    "cd {d} && cd /nowhere-{f} && {p}bash {f}",
]


def _make(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(text)
    os.chmod(path, os.stat(path).st_mode | stat.S_IXUSR)


@pytest.fixture(scope="module")
def world(tmp_path_factory):
    root = str(tmp_path_factory.mktemp("script-operand"))
    land = "#!/usr/bin/env bash\nREDIACC_LAND_LOCK_WAIT=7200 ./run.sh worktree land --batch d-1 --all --me d\n"
    queue = "#!/usr/bin/env bash\n./run.sh worktree land --queue d-1 --me d\n"
    _make(os.path.join(root, ".ci/cache/pause/d/land.sh"), land)
    _make(os.path.join(root, ".ci/cache/pause/d/queue.sh"), queue)
    # A chain script of the same name at the root: a `cd` the walk scopes away must not move the run into the cache.
    _make(os.path.join(root, "land.sh"), land)
    _make(os.path.join(root, "wt/add.sh"), "#!/usr/bin/env bash\ngit worktree add ../other\n")
    _make(os.path.join(root, "wt/list.sh"), "#!/usr/bin/env bash\ngit worktree list\n")
    _make(os.path.join(root, "oc/clone.sh"), "#!/bin/sh\ngit clone %s /tmp/x\n" % CONSOLE)
    _make(os.path.join(root, "oc/fetch.sh"), "#!/bin/sh\ngit fetch origin\n")
    _make(os.path.join(root, "cdp/sub/add.sh"), "#!/usr/bin/env bash\ngit worktree add ../other\n")
    _make(os.path.join(root, "cdp/sub/clone.sh"), "#!/bin/sh\ngit clone %s /tmp/x\n" % CONSOLE)
    _make(os.path.join(root, "cdp/sub/list.sh"), "#!/usr/bin/env bash\ngit worktree list\n")
    write = "open('agent/reggate/main.jsonl', 'a').write('x')\n"
    _make(os.path.join(root, "py/w.py"), write)
    _make(os.path.join(root, ".claude/hooks/stop/w.py"), write)
    _make(os.path.join(root, "cdp/sub/w.py"), write)
    _make(os.path.join(root, "cdp/sub/r.py"), "print(1)\n")
    # block_agent_store_shell_write admits a hook script only when git tracks it unchanged (7bfc567f4f), so the one under .claude/hooks/ is committed.
    git = ["git", "-C", root, "-c", "user.name=t", "-c", "user.email=t@t"]
    subprocess.run([*git, "init", "-q"], check=True)
    subprocess.run([*git, "add", "--", ".claude/hooks/stop/w.py"], check=True)
    subprocess.run([*git, "commit", "-q", "-m", "hook script", "--no-gpg-sign"], check=True)
    return root


def _verdict(stem, cmd, root):
    payload = {"tool_name": "Bash", "cwd": root, "tool_input": {"command": cmd}}
    env = dict(os.environ, CLAUDE_PROJECT_DIR=root)
    rc, _out, err = dispatch.run_one(stem, json.dumps(payload), cwd=root, env=env)
    return rc, err


def _rows(stem, refused, harmless, directory, shapes=SHELL_SHAPES, silent=SHELL_SILENT):
    rows = []
    for shape in shapes:
        for prefix in PREFIXES:
            rows.append((stem, shape.format(p=prefix, d=directory, f=refused), True))
            rows.append((stem, shape.format(p=prefix, d=directory, f=harmless), False))
    rows.extend(
        (stem, shape.format(p=prefix, d=directory, f=refused), False)
        for shape in silent
        for prefix in ("", "timeout -k 5 600 ", "nice -n 5 ")
    )
    return rows


GUARD_ROWS = (
    _rows("block_land_scripts", "land.sh", "queue.sh", ".ci/cache/pause/d")
    + _rows("block_worktree_add", "add.sh", "list.sh", "wt")
    + _rows(
        "block_origin_clone",
        "clone.sh",
        "fetch.sh",
        "oc",
        shapes=[s for s in SHELL_SHAPES if "source" not in s and ". ./" not in s],
    )
)

# The store guard's scripts are Python: a script that writes a store is refused behind every prefix and directory shape, and the same text run from under `.claude/hooks/` (a hook process, sanctioned by where its script lives) is not.
PY_SHAPES = [
    "{p}python3 {d}/w.py",
    "cd {d} && {p}python3 w.py",
    "{p}env -C {d} python3 w.py",
    "pushd {d} >/dev/null; {p}python3 w.py",
]
for _shape in PY_SHAPES:
    for _prefix in PREFIXES:
        GUARD_ROWS.append(
            (
                "block_agent_store_shell_write",
                _shape.format(p=_prefix, d="py"),
                True,
            )
        )
        GUARD_ROWS.append(
            (
                "block_agent_store_shell_write",
                _shape.format(p=_prefix, d=".claude/hooks/stop"),
                False,
            )
        )


# A `cd` through CDPATH lands in the first entry holding the directory, not in the fallback its text spells (`shellscan.write_directory`).
GUARD_ROWS += [
    ("block_land_scripts", "CDPATH=.ci/cache/pause; cd d && bash land.sh", True),
    ("block_land_scripts", "CDPATH=.ci/cache/pause; cd d && bash queue.sh", False),
    ("block_worktree_add", "CDPATH=cdp; cd sub && bash add.sh", True),
    ("block_worktree_add", "CDPATH=cdp; cd sub && bash list.sh", False),
    ("block_origin_clone", "CDPATH=cdp; cd sub && bash clone.sh", True),
    ("block_origin_clone", "CDPATH=cdp; cd sub && bash list.sh", False),
    # The program an interpreter reads by path is resolved the same way (`interpreter_program`).
    ("block_agent_store_shell_write", "CDPATH=cdp; cd sub && python3 w.py", True),
    ("block_agent_store_shell_write", "CDPATH=cdp; cd sub && python3 r.py", False),
    # What an earlier run of the same command wrote is matched where the run lands too.
    (
        "block_worktree_add",
        "CDPATH=cdp; cd sub && printf 'git worktree add ../o\\n' > new.sh && bash new.sh",
        True,
    ),
]


@pytest.mark.parametrize(
    ("stem", "cmd", "blocked"), GUARD_ROWS, ids=["%s|%s" % (s, c) for s, c, _ in GUARD_ROWS]
)
def test_guard_reads_the_script_the_run_executes(world, stem, cmd, blocked):
    rc, err = _verdict(stem, cmd, world)
    assert (rc != 0) == blocked, "%s: %r rc=%d\n%s" % (stem, cmd, rc, err)


def test_the_table_answers_both_ways():
    """A table of one verdict cannot tell a guard that reads from one that does not run."""
    for stem in {s for s, _, _ in GUARD_ROWS}:
        verdicts = {b for s, _, b in GUARD_ROWS if s == stem}
        assert verdicts == {True, False}, stem
