#!/usr/bin/env python3
"""The cases of both halves of "a review record is never edited by hand", and the runner they share.

The Edit cases are run by `test-block_guarded_path_edit.py` (the review record row of block_guarded_path_edit, which merged the three path-judged edit halves under CR5), and the shell cases by `test-block_review_file_shell_write.py`, each through dispatch.py in both directions, because a one-sided control is satisfiable by a broken hook: one that always refuses passes the refusal cases, one that never refuses passes the allowed ones. Each suite then plants its guard's declared plant in-process and the run MUST fail, which is the proof the cases can.

Not a suite itself: the leading underscore keeps it out of the guard glob and out of the per-guard `test-<stem>.py` credit.

A MUTANT IS JUDGED ON THE ROWS THAT RAN WHAT IT CHANGES (worklist ff48c0ff). The shell half plants dozens of mutants and each ran every own row, 14,868 guard runs that passed the gate's 600 s kill timer under load. `trace_rows` runs each row once against the unplanted guard and records the lines it executed, `rows_reaching` picks the rows that executed a changed statement (a row that never does runs exactly as before), and `turns_a_row` judges them cheapest first, stops at the first that turns (one is all a mutant needs), and goes on to every other row when the picked ones turn nothing, so no mutant is reported unseen on the strength of the selection.
"""

import ast
import atexit
import pathlib
import shutil
import subprocess
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _edit_suite
from rediacc_hooks.tests.fixtures.guards.loader import load_table

HERE = pathlib.Path(__file__).resolve()
R = "agent/reviews/1231-9/" + "a" * 40 + ".md"
# The clean ledger (PLAN-clean-review-ledger): a clean verdict is a line of this file, protected exactly as a `.md` record is.
L = "agent/reviews/1231-9/clean.jsonl"
# Scripts run BY PATH (#c4542b69), untracked in the system temp directory: one writes a review record, one only reads it. Written before any case runs and removed at exit.
_SCRIPTS = pathlib.Path(tempfile.mkdtemp(prefix="test-review-file-scripts-"))
atexit.register(shutil.rmtree, str(_SCRIPTS), True)
WRITER = _SCRIPTS / "writer.py"
WRITER.write_text("import pathlib\npathlib.Path(%r).write_text('x')\n" % R, encoding="utf-8")
# The same writer run DIRECTLY by its shebang (review 05c4df4d.2): no interpreter word in the command.
DIRECT_WRITER = _SCRIPTS / "direct_writer.py"
DIRECT_WRITER.write_text(
    "#!/usr/bin/env python3\n" + WRITER.read_text(encoding="utf-8"), encoding="utf-8"
)
DIRECT_WRITER.chmod(0o755)
READER = _SCRIPTS / "reader.py"
READER.write_text("import pathlib\nprint(pathlib.Path(%r).read_text())\n" % R, encoding="utf-8")
# A directory symlink whose target is a review directory (review 3f53e99e.1 sweep).
(_SCRIPTS / "agent" / "reviews" / "1231-9").mkdir(parents=True)
(_SCRIPTS / "rl").symlink_to(_SCRIPTS / "agent" / "reviews" / "1231-9", target_is_directory=True)
# A link then `..` (review 9c6817f3.1-.4 sweep): `out/l` points INTO the review directory, `esc` points OUT of it.
(_SCRIPTS / "agent" / "reviews" / "1231-9" / "sub").mkdir()
(_SCRIPTS / "out").mkdir()
(_SCRIPTS / "out" / "l").symlink_to(
    _SCRIPTS / "agent" / "reviews" / "1231-9" / "sub", target_is_directory=True
)
(_SCRIPTS / "agent" / "reviews" / "1231-9" / "esc").symlink_to(
    _SCRIPTS / "out", target_is_directory=True
)
# Review b922f15c.3: a TRACKED script is exempt only while it matches HEAD. Both scripts are committed writing a review file; one is then edited after the commit.
_REPO = _SCRIPTS / "repo"
_REPO.mkdir()
subprocess.run(["git", "init", "-q", str(_REPO)], check=True)
(_REPO / "unchanged.py").write_text(WRITER.read_text(), encoding="utf-8")
(_REPO / "edited.py").write_text("print('reviewed')\n", encoding="utf-8")
subprocess.run(["git", "-C", str(_REPO), "add", "."], check=True)
subprocess.run(
    ["git", "-C", str(_REPO), "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x"],
    check=True,
)
(_REPO / "edited.py").write_text(WRITER.read_text(), encoding="utf-8")
# Review b922f15c.4: size never switches the read off. Past the old 1 MiB cap it is read whole; past the budget it is unjudgeable.
PADDED = _SCRIPTS / "padded.py"
PADDED.write_text("#" * (2 << 20) + "\n" + WRITER.read_text(), encoding="utf-8")
HUGE = _SCRIPTS / "huge-agent-reviews.py"
HUGE.write_text("#" * (17 << 20) + "\n", encoding="utf-8")

# The rows that are data (CR5) are `(name, payload or command, refused?)` rows in tests/fixtures/guards/block_guarded_path_edit.json (REVIEW_FILE_EDIT_CASES) and block_review_file_shell_write.json (SHELL_CASES), read by that directory's one loader. The rows below them stay code: each names a path this file builds at import, a script, a link or a repository under `_SCRIPTS`.
EDIT_CASES = [
    *load_table("block_guarded_path_edit", "REVIEW_FILE_EDIT_CASES"),
    # Judged where the write LANDS (review 3f53e99e.1 sweep): each refusal was allowed (rc 0) before, and the control was refused.
    (
        "a symlink into the directory",
        {"tool_name": "Write", "tool_input": {"file_path": str(_SCRIPTS / "rl" / "a.md")}},
        True,
    ),
    (
        "a link into the directory, then ..",
        {
            "tool_name": "Write",
            "tool_input": {"file_path": str(_SCRIPTS / "out" / "l") + "/../a.md"},
        },
        True,
    ),
    (
        "a link out of the directory, then ..",
        {
            "tool_name": "Write",
            "tool_input": {
                "file_path": str(_SCRIPTS / "agent" / "reviews" / "1231-9" / "esc") + "/../a.md"
            },
        },
        False,
    ),
]

SHELL_CASES = [
    *load_table("block_review_file_shell_write", "SHELL_CASES"),
    # Every way Python fills a template (review 6dcf79c7.1-.2): each refusal was allowed (rc 0) before.
    ("a python script by path writing a review file", "python3 %s" % WRITER, True),
    (
        "a python script by path after a cd",
        "cd %s && python3 -u %s" % (WRITER.parent, WRITER.name),
        True,
    ),
    ("a python script by path that only reads", "python3 %s" % READER, False),
    ("a script run directly by its shebang writing a review file", str(DIRECT_WRITER), True),
    ("the same script behind timeout", "timeout 5 %s" % DIRECT_WRITER, True),
    # The interpreter's own options, parsed as it parses them (review 63ee61e3.1): each refusal was allowed (rc 0) before.
    ("python -E then the script", "python3 -E %s" % WRITER, True),
    ("python -W takes its own value", "python3 -W ignore %s" % WRITER, True),
    ("a -c after the script is the script's argument", "python3 %s -c x" % WRITER, True),
    (
        "a script that cannot be read fails open",
        "python3 %s" % (WRITER.parent / "absent-agent-reviews.py"),
        False,
    ),
    # Review b922f15c.1-.4: each refusal was allowed (rc 0) before.
    (
        "a script written and run in one command",
        "cat > %s/later.py <<'EOF'\n%sEOF\npython3 %s/later.py"
        % (_SCRIPTS, WRITER.read_text(), _SCRIPTS),
        True,
    ),
    # #7ab88f34: the same scripts run DIRECTLY by the shebang their writer put on the first line. The file does not exist when the hook runs, so its first line was read from the disk, named nothing, and the program ran unread (rc 0, against rc 2 for the interpreter-word form).
    (
        "a script written and run directly by its shebang in one command",
        "cat > %s/later_direct.py <<'EOF'\n#!/usr/bin/env python3\n%sEOF\nchmod +x %s/later_direct.py; %s/later_direct.py"
        % (_SCRIPTS, WRITER.read_text(), _SCRIPTS, _SCRIPTS),
        True,
    ),
    (
        "a script printed and run directly by its shebang in one command",
        'printf \'#!/usr/bin/env python3\\nopen("%s", "w").write("x")\\n\' > %s/printed.py; chmod +x %s/printed.py; %s/printed.py'
        % (L, _SCRIPTS, _SCRIPTS, _SCRIPTS),
        True,
    ),
    (
        "a script written and run directly by its shebang that only reads",
        "cat > %s/later_direct_reader.py <<'EOF'\n#!/usr/bin/env python3\n%sEOF\nchmod +x %s/later_direct_reader.py; %s/later_direct_reader.py"
        % (_SCRIPTS, READER.read_text(), _SCRIPTS, _SCRIPTS),
        False,
    ),
    (
        "a script written and run in one command that only reads",
        "cat > %s/later_reader.py <<'EOF'\n%sEOF\npython3 %s/later_reader.py"
        % (_SCRIPTS, READER.read_text(), _SCRIPTS),
        False,
    ),
    (
        "a script copied in and run, the command naming the directory",
        "cp /tmp/nowhere.py %s/agent-reviews-tool.py && python3 %s/agent-reviews-tool.py"
        % (_SCRIPTS, _SCRIPTS),
        True,
    ),
    (
        "a script copied in and run, the command naming nothing",
        "cp /tmp/nowhere.py %s/tool.py && python3 %s/tool.py" % (_SCRIPTS, _SCRIPTS),
        False,
    ),
    ("a tracked script edited after its commit", "python3 %s" % (_REPO / "edited.py"), True),
    ("a tracked script unchanged since its commit", "python3 %s" % (_REPO / "unchanged.py"), False),
    ("a script past the old 1 MiB cap is read whole", "python3 %s" % PADDED, True),
    ("a script past the read budget is unjudgeable", "python3 %s" % HUGE, True),
    # Review fc3f376a.2: a script written from a variable is judged by what bash expands it to. Each refusal was allowed (rc 0) before.
    (
        "a script echoed from a variable and run",
        "P=%s; echo \"import pathlib; pathlib.Path('$P').write_text('x')\" > %s/echoed && python3 %s/echoed"
        % (R, _SCRIPTS, _SCRIPTS),
        True,
    ),
    (
        "a script echoed from an unknown source and run",
        'echo "$(cat /tmp/nowhere)" > %s/agent-reviews-tool && python3 %s/agent-reviews-tool'
        % (_SCRIPTS, _SCRIPTS),
        True,
    ),
    (
        "a script echoed from a variable that only reads",
        "P=%s; echo \"import pathlib; print(pathlib.Path('$P').read_text())\" > %s/echoed_reader && python3 %s/echoed_reader"
        % (R, _SCRIPTS, _SCRIPTS),
        False,
    ),
]


# The runner is `_edit_suite`'s, shared by the four edit/shell twin suites (CR5); a refusal must name the verb that closes a finding.
STYLE = _edit_suite.Style(says="--review-mark", width=46)
via_dispatch = _edit_suite.via_dispatch
_outside_defect = _edit_suite.outside_defect


def run_cases(stem, cases, runner, quiet=False):
    return _edit_suite.run_cases(stem, cases, runner, STYLE, quiet)


def _code_objects(code):
    yield code
    for const in code.co_consts:
        if hasattr(const, "co_code"):
            yield from _code_objects(const)


def trace_rows(stem, cases, loaded):
    """For each case, the set of lines it executes in the guard `stem`, `loaded` being the `(namespace, runner)` of the unplanted guard; None where this interpreter cannot record them, which makes every mutant run every case.

    The guard's own caches are emptied before each case, or a case answered from one would not be seen to run the code behind it.
    """
    monitoring = getattr(sys, "monitoring", None)
    if monitoring is None:
        return None
    tool = next((i for i in (3, 4) if monitoring.get_tool(i) is None), None)
    if tool is None:
        return None
    ns, runner = loaded
    functions = [
        v
        for v in ns.values()
        if callable(getattr(v, "cache_clear", None)) and hasattr(v, "__wrapped__")
    ]
    plain = [v.__wrapped__ if v in functions else v for v in ns.values()]
    codes = [
        code
        for value in plain
        if getattr(getattr(value, "__code__", None), "co_filename", None) == ns["__file__"]
        for code in _code_objects(value.__code__)
    ]
    classes = [v for v in ns.values() if isinstance(v, type) and v.__module__ == ns["__name__"]]
    codes += [
        code
        for cls in classes
        for value in vars(cls).values()
        if hasattr(value, "__code__")
        for code in _code_objects(value.__code__)
    ]
    hit: set[int] = set()

    def on_line(_code, line):
        hit.add(line)
        return monitoring.DISABLE

    events = monitoring.events.LINE
    monitoring.use_tool_id(tool, "review-file-suite")
    try:
        monitoring.register_callback(tool, events, on_line)
        for code in codes:
            monitoring.set_local_events(tool, code, events)
        reached = []
        for case in cases:
            for cached in functions:
                cached.cache_clear()
            hit.clear()
            monitoring.restart_events()
            run_cases(stem, [case], runner, quiet=True)
            reached.append(set(hit))
    finally:
        for code in codes:
            monitoring.set_local_events(tool, code, 0)
        monitoring.register_callback(tool, events, None)
        monitoring.free_tool_id(tool)
    return reached


def rows_reaching(src, old, reached):
    """The indexes of the cases that executed a statement `old` occurs in, or None for "every case" when that cannot be told.

    A changed line inside a function body selects by the innermost statement around it. A module-level assignment selects by the statements that read its name, followed through further module-level assignments. Anything else (a `def` line, a decorator, a default, a name nothing reads) is every case.
    """
    if reached is None:
        return None
    tree = ast.parse(src)
    functions = [
        n for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))
    ]
    inner = [s for f in functions for b in f.body for s in ast.walk(b) if isinstance(s, ast.stmt)]
    assigns = [n for n in tree.body if isinstance(n, (ast.Assign, ast.AnnAssign))]
    reads = [n for n in ast.walk(tree) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Load)]

    def innermost(line):
        around = [s for s in inner if s.lineno <= line <= (s.end_lineno or s.lineno)]
        return min(around, key=lambda s: (s.end_lineno or s.lineno) - s.lineno, default=None)

    def module_assign(line):
        return next((a for a in assigns if a.lineno <= line <= (a.end_lineno or a.lineno)), None)

    pending: list[int] = []
    at = src.find(old)
    while at >= 0:
        first = src.count("\n", 0, at) + 1
        pending.extend(range(first, first + old.rstrip("\n").count("\n") + 1))
        at = src.find(old, at + len(old))
    if not pending:
        return None
    picked: set[int] = set()
    seen: set[str] = set()
    while pending:
        line = pending.pop()
        statement = innermost(line)
        if statement is not None:
            end = statement.end_lineno or statement.lineno
            picked |= {
                i
                for i, lines in enumerate(reached)
                if any(statement.lineno <= n <= end for n in lines)
            }
            continue
        assign = module_assign(line)
        if assign is None:
            return None
        targets = assign.targets if isinstance(assign, ast.Assign) else [assign.target]
        names = {t.id for t in targets if isinstance(t, ast.Name)}
        for name in names - seen:
            seen.add(name)
            used = [n.lineno for n in reads if n.id == name]
            if not used:
                return None
            pending.extend(used)
        if not names:
            return None
    return sorted(picked)


def turns_a_row(stem, cases, runner, src, old, reached):
    """Whether the plant behind `runner` turns any of `cases`, judged one at a time up to the first that turns.

    The cases that ran `old` go first, the one that executed the fewest lines of the guard before the rest, since it is the cheapest to judge. When none of them turns, or the selection cannot be told, every other case is judged too.
    """
    picked = rows_reaching(src, old, reached) or []
    if reached is not None:
        picked = sorted(picked, key=lambda i: len(reached[i]))
    chosen = set(picked)
    order = [*picked, *(i for i in range(len(cases)) if i not in chosen)]
    return any(run_cases(stem, [cases[i]], runner, quiet=True) for i in order)


def main(stems=("block_review_file_shell_write",)):
    shell = [(n, {"tool_name": "Bash", "tool_input": {"command": c}}, r) for n, c, r in SHELL_CASES]
    suites = {"block_review_file_shell_write": shell}
    return _edit_suite.finish(sum(_edit_suite.judge(stem, suites[stem], STYLE) for stem in stems))
