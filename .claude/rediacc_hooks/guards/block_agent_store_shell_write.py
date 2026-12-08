"""Refuse a Bash command that writes an append-only agent store by hand: `agent/reggate/`, the worklist event log `agent/worklist/*.jsonl`, or a ledger under `agent/ledgers/` other than the live-proof ledger, which has its own guard.

WHY (review finding 896a95d5.3). These stores are event logs their readers fold without asking who wrote a line. `wl_reggate.retire()` checks a `retire` line's `ASKED:` minute against the transcript before it appends, but `paid_sigs` cannot when it reads, so a hand-typed `retire` with a well-formed stamp pays a debt; a hand-typed worklist event ticks an item no verb checked. This is the pre-bash half of the agent store row of `_write_rules.ROWS`; `block_guarded_path_edit` refuses the Edit/Write half from the same row.

THE SANCTIONED WRITERS ARE PROCESSES, so most pass without an exception list: `worklist.py --tick ...`, `python3 -m rediacc_ci.ops.dmarc_reports --log` and the Stop hook write through Python whose command words name no store path, and no reading below takes an interpreter's argv as a write. The one admission is for a hook script run BY PATH (`python3 .claude/hooks/stop/worklist.py`, or the script itself through its shebang): the script a run executes is `shellscan.script_target`'s answer (every prefix command and literal `cd` already applied), and the worklist verbs' own source writes these stores, so a run whose script lives under `.claude/hooks/` is not judged by its program text, but only when that script is tracked by git and identical to HEAD (`_write_rules.pristine`, failing closed on any git error): a new or edited script there is read like any other. A `mv` whose SOURCE is a store (`_write_rules.moved_store`) is refused too, since moving a log away empties it; `cp` of a store is a read. A redirect, `tee` or copy added to that same command is still refused, because those records are judged whatever the run is.

WHAT COUNTS AS A WRITE, read by the lexer and never by a regex over the raw text, so `cat`, `jq`, `grep`, `wc`, `git diff`, `git add` and `git commit -- <store>` all pass:
  - every record of the chain's one walk (`shellscan.event_write_records`): an output redirect, `tee`, an in-place `sed`/`perl`, a copier (`cp`, `mv`, `install`, `rsync`, `ln`) placed where the tool places it, an output option, an unlisted command's word (`touch`), `truncate`, `rm`, and a string target of a Python program's write call; each judged where it LANDS, symlinks followed and a glob expanded, so `cd agent/reggate && echo x >> main.jsonl` and a link to a store are both the store. A pathspec of a restoring git verb is the restore guards' to judge, not this one's;
  - a word the walk cannot expand (`echo x >> $(echo agent/reggate/main.jsonl)`) whose text names a store directory: refused with the advice to spell the path, since what it lands on cannot be read;
  - Python that parses, by the paths its write calls open (`_py_store_write`), so a store path written only as data is no write; interpreter code the walk does not read as Python (node, perl, ruby, a Python program that does not parse): a line naming a store directory beside write code; code this hook cannot read at all is refused when the command names a store.

RESIDUE, stated so nobody reads the green as more than it is: a path assembled from parts in non-Python code (`'agent/' + 'reggate'` in node) is not read, nor a Python write through a name bound in a scope the walk's interpreter reading does not follow, nor a write by a tracked script edited to write a store and then run (that is not a direct write; its commit is reviewed). `rm -rf agent` removes every store and is not this guard's to judge.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_agent_store_shell_write.py` beside it and against its own DEFECT, never against a golden.
"""

import ast
import glob
import os
import re
import tempfile

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import _write_rules, tables

__getattr__ = tables("block_agent_store_shell_write", "EDGE_CASES")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 73

# The landing test is the whole guard: with it gone no record ever lands on a store.
DEFECT = ("    if not path:\n        return False", "    if True:\n        return False")

# The path, the refusal and the sanctioned writers are one row of `_write_rules.ROWS`, shared with the edit half.
RULE = _write_rules.ROWS["agent_store"]
if RULE.path is None:
    raise RuntimeError("the agent_store row of _write_rules.ROWS names no path")
STORE_PATH = RULE.path
MESSAGE = RULE.message[1]

# A store directory named in text (an unexpanded word, a line of code). Looser than STORE_PATH on purpose: the text is not a path yet, so its boundary is any non-path character.
# The store directory names end at `/` or a non-name character, so a sibling such as agent/reggate-old is no store (review 9a1b346a.1).
STORE_TEXT = re.compile(r"(?<![\w.-])agent/(?:reggate|worklist|ledgers)(?:/|(?![\w.-]))")
# A hook script run by path: the worklist verbs and the hook processes, whose own source writes the stores.
SANCTIONED_SCRIPT = re.compile(r"(\A|/)\.claude/hooks/[^\0]+\.py\Z")
INTERPRETERS = shellscan.INTERPRETER_NAMES
_PATH_MAX = shellscan.PATH_MAX
_GLOB, _UNEXPANDED = frozenset("*?["), frozenset("$`")

# Code that opens a file for writing, appends to one, replaces or removes one (the ledger guard's reading).
WRITE_CODE = re.compile(
    r"open\([^)]*,\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]|\.open\(\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]|O_WRONLY|O_RDWR|O_APPEND|O_CREAT|O_TRUNC"
    r"|write_text|write_bytes|append_lines|os\.replace|os\.rename|shutil\.(copy|move)|unlink|writeFileSync|appendFileSync|createWriteStream|>>"
)

# How each `shellscan.write_records` reading is named in the refusal. "git" (a restoring verb's pathspec) is the restore guards'; "unknown" is judged by its text below.
_HOW = {
    "redirect": "redirect into %(path)s",
    "append": "append into %(path)s",
    "tee": "tee into %(path)s",
    "in-place": "in-place edit of %(path)s",
    "copy": "copy onto %(path)s",
    "option": "a command writing %(path)s through its own output option",
    "unread": "%(name)s naming %(path)s, which this guard does not read as a reader",
    "truncate": "truncate of %(path)s",
    "remove": "%(name)s of %(path)s",
    "interpreter": "%(name)s code writing %(path)s",
}
# The readings that open their target as a file. A target spelled with a trailing `/` opens nothing: the open fails with "Is a directory" whether or not the directory exists, so `echo ... > agent/reggate/ in this repo` in a sentence is no store write (check:ci-guard-mention-anchoring). A bare store DIRECTORY name opens nothing only while that directory exists (bash: "Is a directory"); where it is absent, `echo x > agent/reggate` creates a regular file at the store's own path, so it is refused then (review d5854946.1). A copy and a remove are not among them: `cp x agent/reggate/` lands inside the directory, and `rm -rf agent/reggate` empties every log in it.
_OPENS_AS_FILE = frozenset(("redirect", "append", "tee", "truncate", "in-place"))
_STORE_DIR = re.compile(r"(?:\A|/)agent/(?:reggate|worklist|ledgers)\Z")


def _opens_no_file(write):
    """Is `write` a file-opening reading of a word ending in `/`, or of a store directory name that is a directory on disk, which writes no store line?"""
    store_dir = _STORE_DIR.search(os.path.normpath(write.path)) and os.path.isdir(write.path)
    return write.how in _OPENS_AS_FILE and (write.word.endswith("/") or bool(store_dir))


def _lands_on_store(path):
    """Does `path`, as text or resolved on disk (symlinks followed, a glob expanded), land on a store?"""
    if not path:
        return False
    if len(path) > _PATH_MAX or "\n" in path or "\0" in path:
        return False
    if STORE_PATH.search(os.path.normpath(path.replace("\\", "/"))):
        return True
    try:
        candidates = glob.glob(path) if _GLOB & set(path) else [path]
        landed = [os.path.realpath(c) for c in candidates]
    except (OSError, ValueError, RecursionError):
        return False
    return any(STORE_PATH.search(p.replace("\\", "/")) for p in landed)


def _unexpanded_store(word):
    """A word the walk could not expand whose text still names a store directory."""
    if not word or not (_UNEXPANDED & set(word) or shellscan._UNRESOLVED in word):
        return False
    return bool(STORE_TEXT.search(word))


def _sanctioned(run, cwd):
    """Is the script `run` executes (`shellscan.script_target`, links followed) a hook script under `.claude/hooks/` that git tracks and that is identical to HEAD?"""
    target = shellscan.script_target(run, cwd)
    return bool(target) and _write_rules.pristine(os.path.realpath(target), SANCTIONED_SCRIPT)


def _code_writes_store(code):
    return any(STORE_TEXT.search(line) and WRITE_CODE.search(line) for line in code.splitlines())


# PYTHON IS JUDGED BY THE PATH IT OPENS, NOT BY THE LINE (#a43284ad, operator ruling 2026-12-07). The line reading refused a heredoc editing tests/fixtures/guards/block_live_proof_ledger_shell_write.json because one line held a fixture row naming a ledger path beside `json.dump(d, open(p, "w"))`, where `p` is the fixture.
# Python that parses is read by its write calls instead: the path expression each one writes (an `open` with a writing mode, a Path's `.open`/`.write_text`/`.unlink`/`.rename`, `os.replace`, `shutil.copy`/`move`, `os.open`, `os.remove`), every name in it resolved through the assignments, loop targets and `with` bindings the program makes, and judged by STORE_TEXT. A store path in a literal the program only writes AS DATA is no store write. A literal handed to a command runner (`os.system`, `subprocess.*`, `os.popen`) is a shell command: it is refused when it holds write code beside a store path (`_code_writes_store`) or redirects, tees or appends into a store (`_SHELL_STORE_WRITE`).
# The mode letters that write, and every letter a mode may hold, read as characters of a parsed mode string, never as a pattern over text.
_PY_WRITE_MODE = frozenset("wax+")
_PY_MODE_CHARS = frozenset("rwaxbtU+")


def _py_mode_text(value):
    """Could the literal `value` spell an open mode: one to five mode letters?"""
    return 1 <= len(value) <= 5 and _PY_MODE_CHARS.issuperset(value)


_PY_RECEIVER_WRITES = frozenset(
    (
        "write_text",
        "write_bytes",
        "unlink",
        "rename",
        "replace",
        "touch",
        "symlink_to",
        "hardlink_to",
    )
)
_PY_MODULE_WRITES = frozenset(
    (
        "replace",
        "rename",
        "renames",
        "remove",
        "unlink",
        "truncate",
        "copy",
        "copy2",
        "copyfile",
        "move",
    )
)
_PY_FREE_WRITES = frozenset(("append_lines",))
_PY_RUNNERS = frozenset(
    (
        "system",
        "popen",
        "run",
        "call",
        "check_call",
        "check_output",
        "Popen",
        "getoutput",
        "getstatusoutput",
    )
)
_PY_FILE_MODULES = frozenset(("os", "shutil"))
# Calls and modules a path expression may use and still reduce to literal text.
_PY_PATH_BUILDERS = frozenset(
    ("Path", "PurePath", "PosixPath", "join", "str", "fspath", "abspath", "normpath")
)
_PY_PATH_MODULES = frozenset(("os", "path", "pathlib"))
_PY_PATH_KEYWORDS = frozenset(("file", "path", "src", "dst", "target"))
# A shell redirect, `tee` or append in a string a command runner takes, aimed at a store (review e8851dda.4: a single `>` holds no WRITE_CODE token). `tee` counts only where a command starts (the string's start, a new line, `|`, `;`, `&`, `(` or a backtick) or anywhere after a launcher word and its options (`sudo -u root tee`, review 4c19d6ef.1), so the word in `grep tee <store>` is no write (review 9a1b346a.1).
_SHELL_STORE_WRITE = re.compile(
    r"(?:>>?|>\||(?:^|[\n|;&(`]|\b(?:sudo|xargs|env|command|exec|nohup|time)\b[^\n|;&]*?)\s*tee\b(?:\s+-\S+)*)"
    r"\s*['\"]?[^\s'\";|&]*(?<![\w.-])agent/(?:reggate|worklist|ledgers)(?:/|(?![\w.-]))"
)
_PY_RESOLVE_DEPTH = 4


def _py_mode_writes(node, position):
    """Does the call `node` pass a writing mode at `position` or as `mode=`? A mode that is not a literal counts as writing."""
    mode = next((k.value for k in node.keywords if k.arg == "mode"), None)
    if mode is None and len(node.args) > position:
        mode = node.args[position]
    if mode is None:
        return False
    if isinstance(mode, ast.Constant) and isinstance(mode.value, str):
        return not _PY_WRITE_MODE.isdisjoint(mode.value)
    return True


def _py_targets(node):
    """The path expressions the call `node` writes, or [] when it writes none. A path passed by keyword (`open(file=...)`, `shutil.move(src=..., dst=...)`) counts as one passed by position (review e8851dda.1)."""
    func = node.func
    name = _py_targets_name(node)
    receiver = func.value if isinstance(func, ast.Attribute) else None
    module = getattr(receiver, "id", "") if receiver is not None else ""
    named = [k.value for k in node.keywords if k.arg in _PY_PATH_KEYWORDS]
    if name == "open":
        if receiver is None or module in ("io", "codecs", "builtins"):
            return [*node.args[:1], *named] if _py_mode_writes(node, 1) else []
        if module == "os":
            return [] if _py_os_flags_read(node) else [*node.args[:1], *named]
        # `X.open(path, mode)` (gzip, bz2, lzma, tarfile, ...) writes its first argument; a Path's `.open(mode)` writes its receiver (review 2ee20b8c.1). A first argument that is a literal no mode spells, or a literal string second argument, marks the module form; otherwise both readings count.
        first = node.args[0] if node.args else None
        if (isinstance(first, ast.Constant) and not _py_mode_text(str(first.value))) or (
            len(node.args) > 1 and isinstance(getattr(node.args[1], "value", None), str)
        ):
            return [*node.args[:1], *named] if _py_mode_writes(node, 1) else []
        written = [receiver] if _py_mode_writes(node, 0) else []
        return written + ([*node.args[:1], *named] if _py_mode_writes(node, 1) else [])
    if receiver is None or module in _PY_FILE_MODULES:
        # A module function, or the same name imported bare (`from shutil import move`).
        return [*node.args[:2], *named] if name in _PY_MODULE_WRITES | _PY_FREE_WRITES else []
    if name in ("rename", "replace"):
        # A Path's rename/replace takes one target; `str.replace(old, new)` takes two (review e8851dda.6).
        return [receiver, *node.args[:1], *named] if len(node.args) + len(named) == 1 else []
    if name in _PY_RECEIVER_WRITES:
        return [receiver]
    if name in _PY_MODULE_WRITES:
        # A module bound under another name (`import shutil as sh; sh.move(...)`).
        return [*node.args[:2], *named]
    return []


_PY_OS_READ_FLAGS = frozenset(
    ("O_RDONLY", "O_CLOEXEC", "O_NOFOLLOW", "O_NONBLOCK", "O_DIRECTORY", "O_NOATIME", "O_BINARY")
)


def _py_os_flags_read(node):
    """Are the flags of the `os.open` call `node` read-only: only `|` of the read flags above or 0 (review 2ee20b8c.4)? Missing or unreadable flags count as writing."""
    flags = next((k.value for k in node.keywords if k.arg == "flags"), None)
    flags = flags if flags is not None or len(node.args) < 2 else node.args[1]
    stack = [flags] if flags is not None else []
    for leaf in stack:
        if isinstance(leaf, ast.BinOp) and isinstance(leaf.op, ast.BitOr):
            stack += [leaf.left, leaf.right]
        # A read flag counts only as `os.<FLAG>`: a bare name or another receiver may be bound to anything (`O_RDONLY = os.O_WRONLY`, review dd513d68.1).
        elif not (
            isinstance(leaf, ast.Attribute)
            and getattr(leaf.value, "id", None) == "os"
            and leaf.attr in _PY_OS_READ_FLAGS
        ) and not (isinstance(leaf, ast.Constant) and leaf.value == 0 and type(leaf.value) is int):
            return False
    return bool(stack)


_PY_TEMP_MAKERS = frozenset(("mkdtemp", "TemporaryDirectory"))
_TEMP_ROOTS = tuple(os.path.realpath(d) + "/" for d in ("/tmp", "/var/tmp", tempfile.gettempdir()))


def _py_targets_name(node):
    """The called name of the call `node`: an attribute's name, or the bare function name."""
    return node.func.attr if isinstance(node.func, ast.Attribute) else getattr(node.func, "id", "")


def _py_bindings(tree):
    """Each name the program binds, mapped to the expressions bound to it: assignments, loop and comprehension targets (the iterable), and `with ... as` names."""
    bound: dict[str, list[ast.AST]] = {}

    def bind(target, value):
        for leaf in ast.walk(target):
            if isinstance(leaf, ast.Name):
                bound.setdefault(leaf.id, []).append(value)

    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            for target in node.targets:
                bind(target, node.value)
        elif (
            isinstance(node, (ast.AnnAssign, ast.AugAssign, ast.NamedExpr))
            and node.value is not None
        ):
            bind(node.target, node.value)
        elif isinstance(node, (ast.For, ast.AsyncFor, ast.comprehension)):
            bind(node.target, node.iter)
        elif isinstance(node, ast.withitem) and node.optional_vars is not None:
            bind(node.optional_vars, node.context_expr)
    return bound


def _py_store_write(code, temp_words=None):
    """Does Python `code` write a store, judged by the paths its write calls open? None when it does not parse, which leaves the line reading to judge it. `temp_words` collects the literals of the write targets skipped as temp-rooted."""
    try:
        tree = ast.parse(code)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return None
    bound = _py_bindings(tree)

    def folded(expr, depth):
        """The strings `expr` can evaluate to, folding `+`, f-strings, `/` and the path builders through the bindings, so a store path split across literals or names reads whole (review 2ee20b8c.1). An unreadable part folds to ""."""
        if isinstance(expr, ast.Constant):
            return [expr.value] if isinstance(expr.value, str) else [""]
        if isinstance(expr, ast.Name) and depth < _PY_RESOLVE_DEPTH:
            return [t for v in bound.get(expr.id, ())[:4] for t in folded(v, depth + 1)] or [""]
        sep, parts = "", []
        if isinstance(expr, ast.BinOp) and isinstance(expr.op, (ast.Add, ast.Div)):
            sep, parts = ("/" if isinstance(expr.op, ast.Div) else ""), [expr.left, expr.right]
        elif isinstance(expr, ast.JoinedStr):
            parts = [getattr(v, "value", v) for v in expr.values]
        elif isinstance(expr, ast.Call) and _py_targets_name(expr) in _PY_PATH_BUILDERS:
            sep, parts = "/", expr.args
        if not parts:
            return [""]
        out = [""]
        for i, part in enumerate(parts):
            out = [a + (sep if i else "") + b for a in out for b in folded(part, depth)][:16]
        return out

    def texts(expr, depth, seen):
        yield ast.get_source_segment(code, expr) or ""
        if depth == 0:
            yield from folded(expr, 0)
        if depth >= _PY_RESOLVE_DEPTH:
            return
        for leaf in ast.walk(expr):
            if isinstance(leaf, ast.Name) and leaf.id not in seen:
                seen.add(leaf.id)
                for value in bound.get(leaf.id, ()):
                    yield from texts(value, depth + 1, seen)

    def resolved(expr, depth, seen):
        """Does `expr` reduce to literal text: every name bound to resolvable values, only path-building calls, at least one string literal?"""
        literal = False
        for leaf in ast.walk(expr):
            if isinstance(leaf, ast.Constant) and isinstance(leaf.value, str):
                literal = True
            elif isinstance(leaf, ast.Call):
                func = leaf.func
                called = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
                if called not in _PY_PATH_BUILDERS:
                    return False
            elif isinstance(leaf, ast.Name) and isinstance(leaf.ctx, ast.Load):
                if leaf.id in _PY_PATH_MODULES or leaf.id in _PY_PATH_BUILDERS:
                    continue
                if leaf.id in seen or depth >= _PY_RESOLVE_DEPTH or not bound.get(leaf.id):
                    return False
                if not all(resolved(v, depth + 1, seen | {leaf.id}) for v in bound[leaf.id]):
                    return False
                literal = True
            elif isinstance(leaf, (ast.Starred, ast.Subscript, ast.Lambda)):
                return False
        return literal

    def tame(expr, depth, seen):
        """Can no string `expr` reaches through its bindings move a path out of a directory: none absolute, none holding `..`?"""
        for leaf in ast.walk(expr):
            if isinstance(leaf, ast.Constant) and isinstance(leaf.value, str):
                if leaf.value.startswith("/") or ".." in leaf.value:
                    return False
            elif isinstance(leaf, ast.Name) and leaf.id not in seen and depth < _PY_RESOLVE_DEPTH:
                seen.add(leaf.id)
                if not all(tame(v, depth + 1, seen) for v in bound.get(leaf.id, ())):
                    return False
        return True

    def temp_rooted(expr, depth):
        """Is the path `expr` builds rooted at `tempfile.mkdtemp()`/`TemporaryDirectory()` (no `dir=`, no `/` in its affixes) or at an absolute literal whose real path is under the temp directory, every later part `tame`? Every binding of a name must be."""
        if depth >= _PY_RESOLVE_DEPTH:
            return False
        if isinstance(expr, ast.Name):
            values = bound.get(expr.id, ())
            return bool(values) and all(temp_rooted(v, depth + 1) for v in values)
        if isinstance(expr, ast.BinOp) and isinstance(expr.op, (ast.Div, ast.Add)):
            return temp_rooted(expr.left, depth) and tame(expr.right, depth, set())
        if isinstance(expr, ast.Attribute) and expr.attr == "name":
            return temp_rooted(expr.value, depth)
        if isinstance(expr, ast.Call):
            called = _py_targets_name(expr)
            if called in _PY_TEMP_MAKERS:
                affixes = [*expr.args, *(k.value for k in expr.keywords)]
                return not any(k.arg == "dir" for k in expr.keywords) and all(
                    isinstance(a, ast.Constant) and "/" not in str(a.value) for a in affixes
                )
            rest = [*expr.args[1:], *(k.value for k in expr.keywords)]
            return (
                called in _PY_PATH_BUILDERS
                and bool(expr.args)
                and temp_rooted(expr.args[0], depth)
                and all(tame(a, depth, set()) for a in rest)
            )
        literal = isinstance(expr, ast.Constant) and isinstance(expr.value, str)
        return (
            literal
            and expr.value.startswith("/")
            and ".." not in expr.value
            and os.path.realpath(expr.value).startswith(_TEMP_ROOTS)
        )

    def link_stays(n):
        """Do both ends of the link call `n` (os.symlink/link, or a Path's symlink_to/hardlink_to) stay under a temporary directory?"""
        own = _py_targets_name(n) in ("symlink_to", "hardlink_to") and isinstance(
            n.func, ast.Attribute
        )
        ends = [
            *n.args[: 1 if own else 2],
            *(k.value for k in n.keywords if k.arg in _PY_PATH_KEYWORDS),
        ]
        return all(temp_rooted(e, 0) for e in ends + ([n.func.value] if own else []))

    links_stay = all(
        link_stays(n)
        for n in ast.walk(tree)
        if isinstance(n, ast.Call)
        and _py_targets_name(n) in ("symlink", "symlink_to", "hardlink_to", "link")
    )
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        func = node.func
        name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
        # A write rooted under a fresh temporary directory is no repo store, as long as no link the program makes leaves it (a guard suite's scratch world).
        targets, rooted = [], []
        for t in _py_targets(node):
            (rooted if links_stay and temp_rooted(t, 0) else targets).append(t)
        for t in rooted if temp_words is not None else ():
            temp_words.update(c.value for c in ast.walk(t) if isinstance(c, ast.Constant))
        for target in targets:
            if any(STORE_TEXT.search(t) for t in texts(target, 0, set())):
                return True
        # A write whose path does not reduce to literal text is judged by the whole call: a store path anywhere in it refuses (review e8851dda.1), since what it opens cannot be read.
        writes = bool(targets) or (name == "open" and not node.args and node.keywords)
        opaque = writes and not all(resolved(t, 0, frozenset()) for t in targets or [node])
        if opaque and STORE_TEXT.search(ast.get_source_segment(code, node) or ""):
            return True
        if name in _PY_RUNNERS:
            for arg in [*node.args, *(k.value for k in node.keywords)]:
                if any(
                    _code_writes_store(t) or _SHELL_STORE_WRITE.search(t)
                    for t in texts(arg, 0, set())
                ):
                    return True
    return False


def _offending(cmd, cwd, records):
    """A short description of the first hand write to a store in `cmd`, or ""."""
    for write in records:
        if write.how == "interpreter" and _sanctioned(write.run, cwd):
            continue
        # The walk's literal reading joins a write's literal to the cwd; a literal this guard read inside a temp-rooted target of a program writing no store is no store write.
        if write.how == "interpreter" and write.run.name.rsplit("/", 1)[-1].startswith("python"):
            text, words = shellscan.interpreter_program(write.run, cmd, cwd)[0], set()
            if text and _py_store_write(text, words) is False and write.word in words:
                continue
        name = write.run.name.rsplit("/", 1)[-1] if write.run is not None else "a command"
        if write.how in _HOW and not _opens_no_file(write) and _lands_on_store(write.path):
            return _HOW[write.how] % {"path": write.path, "name": name}
        if (write.how in _HOW or write.how == "unknown") and _unexpanded_store(write.word):
            shown = write.word.replace(shellscan._UNRESOLVED, "?")
            return "%s writing through %s, a word this hook cannot expand; spell the path" % (
                name,
                shown,
            )
    for run in shellscan.every_run(cmd):
        name = run.name.rsplit("/", 1)[-1]
        shebang = shellscan.shebang_interpreter(run, cwd)
        if shebang and shebang.startswith(INTERPRETERS) and not name.startswith(INTERPRETERS):
            name = shebang
        if not name.startswith(INTERPRETERS) or _sanctioned(run, cwd):
            continue
        text, kind = shellscan.interpreter_program(run, cmd, cwd)
        argv = " ".join(run.argv)
        if kind == "unjudgeable":
            if STORE_TEXT.search(argv) or STORE_TEXT.search(cmd):
                return "%s code this hook cannot read (%s)" % (name, shellscan.UNJUDGEABLE_REASON)
            continue
        # Every language is read by its lines as well: the walk's Python reading follows bindings, this one catches the line that names a store beside write code in node, perl, ruby and Python the walk does not parse.
        code = argv + "\n" + (text or "") if kind in ("stdin", "file") else argv
        if kind == "inline" and text:
            code = text
        if name.startswith("python") and text and kind in ("stdin", "file", "inline"):
            verdict = _py_store_write(text)
            if verdict is not None:
                if verdict or (kind != "inline" and _code_writes_store(argv)):
                    return "%s code writing a store" % name
                continue
        if _code_writes_store(code):
            return "%s code writing a store" % name
    return ""


def run(ev):
    cmd = ev.field("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    try:
        cwd = ev.default(("cwd",), str(hookio.repo_root()))
    except RuntimeError:
        cwd = ev.cwd
    what = _offending(cmd, cwd, shellscan.event_write_records(ev))
    what = what or _write_rules.moved_store(cmd, cwd, _lands_on_store)
    if not what:
        return hookio.ALLOW
    ev.warn_raw(MESSAGE % what)
    return hookio.DENY
