"""Refuse a Bash command that writes an append-only agent store by hand: `agent/reggate/`, the worklist event log `agent/worklist/*.jsonl`, or a ledger under `agent/ledgers/` other than the live-proof ledger, which has its own guard.

WHY (review finding 896a95d5.3). These stores are event logs their readers fold without asking who wrote a line. `wl_reggate.retire()` checks a `retire` line's `ASKED:` minute against the transcript before it appends, but `paid_sigs` cannot when it reads, so a hand-typed `retire` with a well-formed stamp pays a debt; a hand-typed worklist event ticks an item no verb checked. This is the pre-bash half of the agent store row of `_write_rules.ROWS`; `block_guarded_path_edit` refuses the Edit/Write half from the same row.

THE SANCTIONED WRITERS ARE PROCESSES, so most pass without an exception list: `worklist.py --tick ...`, `python3 -m rediacc_ci.ops.dmarc_reports --log` and the Stop hook write through Python whose command words name no store path, and no reading below takes an interpreter's argv as a write. A script run BY PATH (`python3 .claude/hooks/stop/worklist.py`, `timeout 120 python3 scripts/dev/unblock_facts.py --mark-run`, or a script through its shebang) is read by the walk's one rule (`shellscan.interpreter_program`): a script git tracks whose working copy matches HEAD, links followed, is reviewed code and is not read at all, wherever it lives, so the verbs whose own source writes these stores run; a new, edited, staged or ignored script, or a tracked link to a file outside the checkout, is read like any other (#0d8da786: this guard once kept a second admission of its own for `.claude/hooks/` only, which the walk's rule already covered). A `mv` whose SOURCE is a store (`_write_rules.moved_store`) is refused too, since moving a log away empties it; `cp` of a store is a read. A redirect, `tee` or copy added to that same command is still refused, because those records are judged whatever the run is. Every prefix the walk strips is stripped by path too (`/usr/bin/time -f %e`, `/usr/bin/timeout 60`), so a wrapper hides no interpreter.

WHAT COUNTS AS A WRITE, read by the lexer and never by a regex over the raw text, so `cat`, `jq`, `grep`, `wc`, `git diff`, `git add` and `git commit -- <store>` all pass:
  - every record of the chain's one walk (`shellscan.event_write_records`): an output redirect, `tee`, an in-place `sed`/`perl`, a copier (`cp`, `mv`, `install`, `rsync`, `ln`) placed where the tool places it, an output option, an unlisted command's word (`touch`), `truncate`, `rm`, and a string target of a Python program's write call; each judged where it LANDS, symlinks followed and a glob expanded, so `cd agent/reggate && echo x >> main.jsonl` and a link to a store are both the store. A pathspec of a restoring git verb is the restore guards' to judge, not this one's;
  - a word the walk cannot expand (`echo x >> $(echo agent/reggate/main.jsonl)`) whose text names a store directory: refused with the advice to spell the path, since what it lands on cannot be read;
  - Python that parses, by the paths its write calls open (`_py_store_write`), so a store path written only as data is no write; interpreter code the walk does not read as Python (node, perl, ruby, a Python program that does not parse): a line naming a store directory beside write code; code this hook cannot read at all is refused when the command names a store.

RESIDUE, stated so nobody reads the green as more than it is: a path assembled from parts in non-Python code (`'agent/' + 'reggate'` in node) is not read, nor a Python write through a name bound in a scope the walk's interpreter reading does not follow (this guard's own reading binds a parameter only to its default and leaves what call sites hand it to the walk's records), nor a write by a tracked script edited to write a store and then run (that is not a direct write; its commit is reviewed). `rm -rf agent` removes every store and is not this guard's to judge.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_agent_store_shell_write.py` beside it and against its own DEFECT, never against a golden.
"""

import ast
import glob
import os
import re
from typing import Any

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


def _code_writes_store(code):
    return any(STORE_TEXT.search(line) and WRITE_CODE.search(line) for line in code.splitlines())


# PYTHON IS JUDGED BY THE PATH IT OPENS, NOT BY THE LINE (#a43284ad, operator ruling 2026-12-07). The line reading refused a heredoc editing tests/fixtures/guards/block_live_proof_ledger_shell_write.json because one line held a fixture row naming a ledger path beside `json.dump(d, open(p, "w"))`, where `p` is the fixture.
# Python that parses is read by its write calls instead: the path expression each one writes (an `open` with a writing mode, a Path's `.open`/`.write_text`/`.unlink`/`.rename`, `os.replace`, `shutil.copy`/`move`, `os.open`, `os.remove`), every name in it resolved through the assignments, loop targets and `with` bindings the program makes, and judged by STORE_TEXT. A store path in a literal the program only writes AS DATA is no store write. A literal handed to a command runner (`os.system`, `subprocess.*`, `os.popen`) is a shell command: it is refused when it holds write code beside a store path (`_code_writes_store`) or writes one by the walk's own reading of it as a command (`_shell_writes_store`).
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
# Where a temporary directory made with `dir=` stands in a folded path: the directory it names, then this marker for the fresh name. A NUL is no character of a real path.
_TEMP_MARK = "/\0tmp\0"
# A piece of a store path in the text a write's path reaches: the agent directory as a component, or a store directory name. An agent component that a literal non-store component follows is settled and no piece (`root / "agent" / "plans"`, `agent/plans/x.md`, #a43284ad: a long test script's `agent/plans` fixtures were refused once any name in it passed the fold's bounds). The follower must be literal and whole: after `agent`, an optional closing quote and whitespace, a slash, an optional whitespace-then-quote, the non-store name, an optional closing quote and whitespace, a second slash, an optional whitespace-then-quote, and a further name char. A name that ends the text may be cut short by an unread part (an unread part folds to nothing), so `"agent/plans" + x`, `"agent/plans/" + x`, `"agent/" + x`, `Path("agent") / x` and `f"agent/{x}"` stay pieces (review 62df89fc.1, .3).
# The non-store lookahead sits inline, not in a constant of its own: alone it is a piece of this pattern, which check:ci-guard-mention-anchoring probes whole (#a43284ad).
# A piece stands as a path component: any character but a name character, `.` or `-` before it (the text's start, a `/`, a quote, an f-string field, and a space, `=`, `(`, `,` or `>` too: a shell line `x >> agent/...` or a flag `--out=agent/...` holds a store path, review d6727520.1), and a `/`, a quote, an f-string field or the text's end after it. The FOLLOWING boundary is what excludes prose: a word inside prose (`"the agent has finished"`) or a Python name (`root / agent / x`, whose bindings are read on their own) is followed by a space or another non-separator and is no piece (#3e5fcc9d: a long test script's case table, reached through a name bound in two functions, was refused for the word "agent" in a case title).
_STORE_PIECE = re.compile(
    r"(?<![\w.-])agent(?=[/\"'{]|\Z)(?![\"']?\s*/(?:\s*[\"'])?"
    r"(?!(?:reggate|worklist|ledgers)(?![\w.-]))"
    r"[\w.-]+[\"']?\s*/(?:\s*[\"'])?[\w.-])"
    r"|(?<![\w.-])(?:reggate|worklist|ledgers)(?=[/\"'{]|\Z)"
)
# The `agent` component followed, across a literal separator only (`/`, or a closing quote, a `/` or `,` and an opening quote), by a literal component that names no store, is not `.` or `..`, and ends there (`agent/plans/`, `'agent' / 'plans' /`): whatever the cut fold dropped, that path lies under agent/plans, not under a store (#83e95e93: the HEAD test-block_plan_concurrency.py writes `proj / "agent" / "plans" / ...` and was refused).
_AGENT_ELSEWHERE = re.compile(
    r"""agent(?:/|["']\s*[/,]\s*["'])(?!(?:reggate|worklist|ledgers|\.\.?)(?![\w.-]))[\w.-]+(?:/|["']\s*[/,)])"""
)
# A directory naming the repo's agent/ directory or a path inside it.
_AGENT_DIR = re.compile(r"(?:\A|/)agent(?:/|\Z)")


def _store_piece(text):
    """Does `text`, a path a cut fold reaches, hold a store piece that could still spell a store: a store directory name, or an `agent` component not followed by a literal component naming something else?"""
    return any(
        m.group() != "agent" or not _AGENT_ELSEWHERE.match(text, m.start())
        for m in _STORE_PIECE.finditer(text)
    )


def _agent_temp_store(text):
    """Does the folded path `text` write a store-relative name under a temporary directory made inside agent/ (`tempfile.mkdtemp(dir='agent')`)? The fresh name is dropped and what is left is judged as a store path."""
    if _TEMP_MARK not in text:
        return False
    where, _, rest = text.partition(_TEMP_MARK)
    where = os.path.normpath(where) if where else ""
    return bool(where and _AGENT_DIR.search(where) and STORE_TEXT.search(where + rest))


def _py_targets_name(node):
    """The called name of the call `node`: an attribute's name, or the bare function name."""
    return node.func.attr if isinstance(node.func, ast.Attribute) else getattr(node.func, "id", "")


# A CALL IS READ BY THE NAME IT STANDS FOR, NOT THE NAME IT IS SPELLED WITH (review 692504d9.2). Every reading below matches a call by its name, so `from os import replace as r`, `o = open`, `import os as o; o.replace(...)` and `getattr(os, 'replace')(...)` each wrote a store unread. `_py_canonical` rewrites the program's calls before anything reads it: a called name bound by an import alias or a plain assignment of a name, an attribute, a literal `getattr` or a `partial`, through any chain of such names, becomes the call it stands for with the receiver and the bound arguments kept (`w = p.write_text; w('x')` is `p.write_text('x')`, review ff72dc20.1), `partial(f, *a)(*b)` and `methodcaller('n', *a)(o)` become `f(*a, *b)` and `o.n(*a)`, and an attribute call's receiver bound to a module the readings know becomes that module. Only names a reading knows are rewritten, so an unrelated alias changes nothing.
_PY_LINKS = frozenset(("symlink", "symlink_to", "hardlink_to", "link"))
# Calls that bring an entry made elsewhere (a link among them) under a directory: moved, extracted, or copied as a link.
_PY_MOVERS = frozenset(("rename", "renames", "replace", "move"))
_PY_EXTRACTORS = frozenset(("extract", "extractall", "unpack_archive", "makelink"))
_PY_COPIERS = frozenset(("copy", "copy2", "copyfile", "copymode", "copystat", "copytree"))
# Calls whose literal arguments name an error handler, `replace` among them.
_PY_ERROR_CALLS = frozenset(("decode", "encode", "open", "register_error", "lookup_error"))
_PY_KNOWN_MODULES = frozenset(
    ("os", "path", "shutil", "io", "codecs", "builtins", "pathlib", "subprocess", "tempfile")
)
# Program input a write path may reach: what the command line hands it there is the path (review 692504d9.1).
_PY_ARGV_READ = re.compile(r"\bargv\b|\bparse_(?:known_)?(?:intermixed_)?args\b|\bfileinput\b")
_PY_ENV_READ = re.compile(r"\benviron\b|\bgetenv(?:b)?\b")


def _py_known_names():
    return (
        _PY_RECEIVER_WRITES
        | _PY_MODULE_WRITES
        | _PY_FREE_WRITES
        | _PY_RUNNERS
        | _PY_PATH_BUILDERS
        | _PY_TEMP_MAKERS
        | _PY_LINKS
        | _PY_MOVERS
        | _PY_EXTRACTORS
        | _PY_COPIERS
        | {"open", "joinpath"}
    )


def _py_bound(expr):
    """`(name, receiver, args, keywords)` the bound expression `expr` calls: a name, an attribute or a literal `getattr(receiver, 'name')` keeps its receiver, and `partial(f, *args, **keywords)` adds its bound arguments to what `f` calls (review ff72dc20.1). None for anything else."""
    match expr:
        case ast.Name(id=name):
            return name, None, [], []
        case ast.Attribute(value=receiver, attr=name):
            return name, receiver, [], []
        case ast.Call(
            func=ast.Name(id="getattr"), args=[receiver, ast.Constant(value=str(name)), *_]
        ):
            return name, receiver, [], []
        case ast.Call(args=[first, *args], keywords=keywords) if (
            _py_targets_name(expr) == "partial"
        ):
            inner = _py_bound(first)
            return inner and (*inner[:2], inner[2] + args, inner[3] + keywords)
    return None


def _py_canonical(tree):
    """Rewrite, in place, each call of `tree` reached under another name to the call it stands for (the comment above)."""
    known = _py_known_names()
    stands: dict[str, list] = {}
    for node in ast.walk(tree):
        match node:
            case ast.Import(names=names) | ast.ImportFrom(names=names):
                for alias in (a for a in names if a.asname):
                    bound: Any = (alias.name.rsplit(".", 1)[-1], None, [], [])
                    stands.setdefault(str(alias.asname), []).append(bound)
            case ast.Assign(targets=[ast.Name(id=target)], value=value):
                bound = _py_bound(value)
                if bound and bound[0] != target:
                    stands.setdefault(target, []).append(bound)

    def resolve(name, wanted):
        """The bound call `name` stands for through aliases of aliases, with the arguments bound on the way."""
        seen = {name}
        todo: list[Any] = [(name, [], [])]
        while todo:
            name, args, keywords = todo.pop()
            for other, receiver, more, named in stands.get(name, ()):
                if other in wanted:
                    return other, receiver, more + args, named + keywords
                if other not in seen and len(seen) < 32:
                    seen.add(other)
                    todo.append((other, more + args, named + keywords))
        return None

    def call(node, bound):
        name, receiver, args, keywords = bound
        node.args, node.keywords = args + node.args, keywords + node.keywords
        func = ast.Attribute(receiver, name, ast.Load()) if receiver else ast.Name(name, ast.Load())
        node.func = ast.copy_location(func, node.func)

    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        # `partial(f, *a)(*b)` is `f(*a, *b)`, `methodcaller('n', *a)(o)` is `o.n(*a)`, and `w = p.write_text` makes `w(x)` `p.write_text(x)`.
        match node.func:
            case ast.Call(args=[ast.Constant(value=str(name)), *args], keywords=keywords) if (
                _py_targets_name(node.func) == "methodcaller" and node.args
            ):
                call(node, (name, node.args.pop(0), args, keywords))
            case ast.Call() if _py_bound(node.func):
                call(node, _py_bound(node.func))
        func = node.func
        if (
            isinstance(func, ast.Name)
            and func.id not in known
            and (found := resolve(func.id, known))
        ):
            call(node, found)
        # A receiver bound to a module the readings know (`import os as o`) becomes that module.
        receiver = getattr(node.func, "value", None)
        if isinstance(receiver, ast.Name) and receiver.id not in _PY_KNOWN_MODULES:
            found = resolve(receiver.id, _PY_KNOWN_MODULES)
            receiver.id = found[0] if found else receiver.id


def _py_temp_escapes(tree, temp):
    """Does the program bring an entry made elsewhere under a directory, or reach a link call this reading cannot check, so a path rooted at a fresh temporary directory may land outside it (review 692504d9.2)? `temp` is the temporary-root predicate the answer withdraws. Read after `_py_canonical`."""
    reached = _PY_LINKS | _PY_MOVERS | _PY_EXTRACTORS | {"copytree"}
    called = {id(n.func) for n in ast.walk(tree) if isinstance(n, ast.Call)}
    parents = {id(c): n for n in ast.walk(tree) for c in ast.iter_child_nodes(n)}

    def _py_error_word(node):
        """Is the literal an error handler name (`errors='replace'`, `.decode('utf-8', 'replace')`), not a call named as data?"""
        parent = parents.get(id(node))
        if isinstance(parent, ast.keyword):
            return parent.arg == "errors"
        return isinstance(parent, ast.Call) and _py_targets_name(parent) in _PY_ERROR_CALLS

    for node in ast.walk(tree):
        # A link or mover named as data (`methodcaller('symlink_to', ...)`) or handed on uncalled (`partial(os.symlink, ...)`) is a call no reading checks.
        if isinstance(node, ast.Constant) and node.value in reached and not _py_error_word(node):
            return True
        if (
            isinstance(node, (ast.Name, ast.Attribute))
            and id(node) not in called
            and getattr(node, "attr", getattr(node, "id", None)) in reached
            and isinstance(node.ctx, ast.Load)
        ):
            return True
        if not isinstance(node, ast.Call):
            continue
        name = _py_targets_name(node)
        func = node.func
        receiver = func.value if isinstance(func, ast.Attribute) else None
        module = getattr(receiver, "id", "")
        if name in _PY_EXTRACTORS:
            return True
        if name in _PY_MOVERS:
            if receiver is None or module in _PY_FILE_MODULES:
                source = node.args[0] if node.args else None
                source = source or next((k.value for k in node.keywords if k.arg == "src"), None)
            elif len(node.args) + len(node.keywords) == 1:
                source = receiver
            else:
                # `str.replace(old, new)`: no file moves.
                continue
            if source is None or not temp(source):
                return True
        if name in _PY_COPIERS:
            flags = [k for k in node.keywords if k.arg in ("symlinks", "follow_symlinks")]
            if name == "copytree" and len(node.args) > 2:
                return True
            for flag in flags:
                keeps = flag.arg == "symlinks"
                if not (isinstance(flag.value, ast.Constant) and flag.value.value is (not keeps)):
                    return True
    return False


class _PyScope:
    """One Python scope (the module, a function or lambda, a class body, a comprehension): the names local to it, the expressions bound to each, and its `global` and `nonlocal` declarations."""

    def __init__(self, parent, kind):
        self.parent, self.kind = parent, kind
        self.local: set[str] = set()
        self.values: dict[str, list[ast.AST]] = {}
        self.globals: set[str] = set()
        self.nonlocals: set[str] = set()

    def lookup(self, name):
        """The expressions `name` stands for when read in this scope, by Python's rule: the innermost scope binding it, a class body skipped from a scope nested in it, `global` jumping to the module. A parameter with no default is local with no value."""
        scope, first = self, True
        while scope is not None:
            if name in scope.globals:
                while scope.parent is not None:
                    scope = scope.parent
                return scope.values.get(name, [])
            if (
                (first or scope.kind != "class")
                and name not in scope.nonlocals
                and name in scope.local
            ):
                return scope.values.get(name, [])
            scope, first = scope.parent, False
        return []


class _PyBound:
    """The bindings visible from one scope, read like a dict of name to expressions."""

    def __init__(self, scope):
        self.scope = scope

    def get(self, name, default=()):
        return self.scope.lookup(name) or default

    def __getitem__(self, name):
        return self.get(name)


_PY_FUNCTIONS = (ast.FunctionDef, ast.AsyncFunctionDef, ast.Lambda)
_PY_COMPREHENSIONS = (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)


def _py_bindings(tree):
    """`{id(node): _PyBound}` for every node of the program: the names visible where the node runs, each mapped to the expressions bound to it (assignments, loop and comprehension targets to the iterable, `with ... as` names, a parameter to its default). Read per scope (#9bda79ff): one pool of every function's bindings handed a probe's parameter `path` the strings another function loops over, so a script whose rows name a store read as writing one."""
    module = _PyScope(None, "module")
    scope_of: dict[int, _PyScope] = {}
    pending: list[tuple[_PyScope, str, Any, bool]] = []

    def bind(scope, target, value, walrus=False):
        pending.extend(
            (scope, leaf.id, value, walrus)
            for leaf in ast.walk(target)
            if isinstance(leaf, ast.Name)
        )

    stack: list[tuple[ast.AST, _PyScope]] = [(tree, module)]
    while stack:
        node, scope = stack.pop()
        scope_of[id(node)] = scope
        outer_children = list(ast.iter_child_nodes(node))
        if isinstance(node, _PY_FUNCTIONS):
            # Decorators, defaults and annotations run in the enclosing scope; the body runs in the function's own.
            inner = _PyScope(scope, "function")
            a = node.args
            positional = [*a.posonlyargs, *a.args]
            defaults = dict(
                zip(positional[len(positional) - len(a.defaults) :], a.defaults, strict=True)
            )
            defaults.update(
                (p, d) for p, d in zip(a.kwonlyargs, a.kw_defaults, strict=True) if d is not None
            )
            for param in (*positional, *a.kwonlyargs, a.vararg, a.kwarg):
                if param is not None:
                    inner.local.add(param.arg)
                    if param in defaults:
                        inner.values.setdefault(param.arg, []).append(defaults[param])
            body = node.body if isinstance(node.body, list) else [node.body]
            outer_children = [c for c in outer_children if c not in body]
            stack.extend((c, inner) for c in body)
        elif isinstance(node, ast.ClassDef):
            inner = _PyScope(scope, "class")
            outer_children = [c for c in outer_children if c not in node.body]
            stack.extend((c, inner) for c in node.body)
        elif isinstance(node, _PY_COMPREHENSIONS):
            inner = _PyScope(scope, "comprehension")
            stack.extend((c, inner) for c in outer_children)
            outer_children = []
        stack.extend((c, scope) for c in outer_children)
        if isinstance(node, ast.Global):
            scope.globals.update(node.names)
        elif isinstance(node, ast.Nonlocal):
            scope.nonlocals.update(node.names)
        elif isinstance(node, ast.Assign):
            for target in node.targets:
                bind(scope, target, node.value)
        elif isinstance(node, (ast.AnnAssign, ast.AugAssign)) and node.value is not None:
            bind(scope, node.target, node.value)
        elif isinstance(node, ast.NamedExpr):
            bind(scope, node.target, node.value, walrus=True)
        elif isinstance(node, (ast.For, ast.AsyncFor, ast.comprehension)):
            bind(scope, node.target, node.iter)
        elif isinstance(node, ast.withitem) and node.optional_vars is not None:
            bind(scope, node.optional_vars, node.context_expr)

    for written, name, value, walrus in pending:
        # A walrus inside a comprehension binds in the enclosing function; `global` binds at module level, `nonlocal` in the nearest enclosing function.
        home = written
        while walrus and home.kind == "comprehension":
            home = home.parent
        if name in home.globals:
            home = module
        elif name in home.nonlocals:
            home = home.parent
            while home.parent is not None and home.kind != "function":
                home = home.parent
        home.local.add(name)
        home.values.setdefault(name, []).append(value)
    views: dict[int, _PyBound] = {}
    return {key: views.setdefault(id(s), _PyBound(s)) for key, s in scope_of.items()}


def _shell_writes_store(text, cwd):
    """Does `text`, a string a Python command runner takes, write a store when run as a shell command from `cwd`? Read by the walk's own records (`shellscan.write_records`), so a redirect, `tee` behind any prefix (`sudo -u root tee`, `timeout 5 tee`, `stdbuf -oL tee`) and a copy into a store write one, and `grep tee <store>` or `timeout 5 grep tee <store>` reads (#0d8da786: a regex with a hand list of seven launchers missed `timeout` and `stdbuf`, and read the second `tee` as a write)."""
    if not STORE_TEXT.search(text):
        return False
    return any(
        w.how in _HOW and not _opens_no_file(w) and _lands_on_store(w.path)
        for w in shellscan.write_records(text, cwd)
    )


def _py_store_write(code, env=None, cwd=".", argv="", cmd=""):
    """Does Python `code` write a store, judged by the paths its write calls open? None when it does not parse, which leaves the line reading to judge it. `env` is the run's command-line environment (`shellscan.python_temp_rooted` reads its TMPDIR, TEMP and TMP); `cwd` is where a command-runner string it hands to a shell starts; `argv` is the run's argument text and `cmd` the whole command, read for a write whose path reaches the program's argv or environment."""
    try:
        tree = ast.parse(code)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return None
    _py_canonical(tree)
    scopes = _py_bindings(tree)
    # The bindings visible where the call under judgment runs, reassigned per call below; `folded`, `texts` and `resolved` read it as a closure for a name node the parse did not place (one a rewrite made).
    bound = scopes[id(tree)]

    def values_of(leaf):
        """The expressions the name node `leaf` stands for, read in the scope where it runs: a name inside a bound value resolves where that value was written, not where the call is."""
        return scopes.get(id(leaf), bound).get(leaf.id, ())

    def folded(expr, depth):
        """The strings `expr` can evaluate to, folding `+`, f-strings, `/` and the path builders through the bindings, so a store path split across literals or names reads whole (review 2ee20b8c.1). An unreadable part folds to ""."""
        if isinstance(expr, ast.Constant):
            return [expr.value] if isinstance(expr.value, str) else [""]
        if isinstance(expr, ast.Name) and depth < _PY_RESOLVE_DEPTH:
            values = values_of(expr)
            cut[0] = cut[0] or len(values) > 4
            return [t for v in values[:4] for t in folded(v, depth + 1)] or [""]
        sep, parts = "", []
        if isinstance(expr, ast.BinOp) and isinstance(expr.op, (ast.Add, ast.Div)):
            sep, parts = ("/" if isinstance(expr.op, ast.Div) else ""), [expr.left, expr.right]
        elif isinstance(expr, ast.JoinedStr):
            parts = [getattr(v, "value", v) for v in expr.values]
        elif isinstance(expr, ast.Call) and _py_targets_name(expr) in _PY_PATH_BUILDERS:
            sep, parts = "/", expr.args
        elif isinstance(expr, ast.Call) and _py_targets_name(expr) in _PY_TEMP_MAKERS:
            # A temporary directory made with `dir=` (or a third positional argument) lies under that directory, so a store-relative name written under it is read with it (`_agent_temp_store`).
            where = next((k.value for k in expr.keywords if k.arg == "dir"), None)
            where = where if where is not None or len(expr.args) < 3 else expr.args[2]
            return [d + _TEMP_MARK for d in folded(where, depth)] if where is not None else [""]
        elif isinstance(expr, ast.Attribute) and expr.attr == "name":
            return folded(expr.value, depth)
        if not parts:
            return [""]
        out = [""]
        for i, part in enumerate(parts):
            out = [a + (sep if i else "") + b for a in out for b in folded(part, depth)]
            cut[0] = cut[0] or len(out) > 16
            out = out[:16]
        return out

    # Set when a fold dropped bindings or combinations past its bounds (review c322389f.2, .3): the strings it returned are not every string the path can be.
    cut = [False]

    def texts(expr, depth, seen):
        yield ast.get_source_segment(code, expr) or ""
        if depth == 0:
            yield from folded(expr, 0)
        if depth >= _PY_RESOLVE_DEPTH:
            return
        for leaf in ast.walk(expr):
            if isinstance(leaf, ast.Name) and leaf.id not in seen:
                seen.add(leaf.id)
                for value in values_of(leaf):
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
                if leaf.id in seen or depth >= _PY_RESOLVE_DEPTH or not values_of(leaf):
                    return False
                if not all(resolved(v, depth + 1, seen | {leaf.id}) for v in values_of(leaf)):
                    return False
                literal = True
            elif isinstance(leaf, (ast.Starred, ast.Subscript, ast.Lambda)):
                return False
        return literal

    temp = shellscan.python_temp_rooted(tree, env)
    if _py_temp_escapes(tree, temp):
        temp = _never_temp
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        bound = scopes.get(id(node), bound)
        func = node.func
        name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
        # A write rooted under a directory the program creates fresh is no repo store (a guard suite's scratch world); the predicate is the walk's, so this reading and the walk's records agree.
        targets = [t for t in _py_targets(node) if not temp(t)]
        for target in targets:
            cut[0] = False
            seen = list(texts(target, 0, set()))
            if any(STORE_TEXT.search(t) or _agent_temp_store(t) for t in seen):
                return True
            # A fold cut short may have dropped the combination that spells a store, so a store piece anywhere in what the path reaches refuses.
            if cut[0] and any(_store_piece(t) for t in seen):
                return True
        # A write whose path does not reduce to literal text is judged by the whole call: a store path anywhere in it refuses (review e8851dda.1), since what it opens cannot be read.
        writes = bool(targets) or (name == "open" and not node.args and node.keywords)
        opaque = writes and not all(resolved(t, 0, frozenset()) for t in targets or [node])
        if opaque and STORE_TEXT.search(ast.get_source_segment(code, node) or ""):
            return True
        # A path that reaches the program's argv or environment is what the command line hands it (review 692504d9.1): a store there is the write's own.
        if opaque:
            reach = "\n".join(t for target in targets for t in texts(target, 0, set()))
            handed = (argv if _PY_ARGV_READ.search(reach) else "") + "\n"
            handed += cmd if _PY_ENV_READ.search(reach) else ""
            if STORE_TEXT.search(handed):
                return True
        if name in _PY_RUNNERS:
            for arg in [*node.args, *(k.value for k in node.keywords)]:
                if any(
                    _code_writes_store(t) or _shell_writes_store(t, cwd)
                    for t in texts(arg, 0, set())
                ):
                    return True
    return False


def _never_temp(_expr):
    return False


def _offending(cmd, cwd, records):
    """A short description of the first hand write to a store in `cmd`, or ""."""
    for write in records:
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
        if not name.startswith(INTERPRETERS):
            continue
        text, kind = shellscan.interpreter_program(run, cmd, cwd)
        # A script run by path that git tracks unchanged from HEAD, links followed, is reviewed code, and its argv is data handed to it: `worklist.py --update <me> <id> "os.replace >> agent/ledgers/x.jsonl"` writes no store (#0d8da786). A script the walk left unread for any other reason (absent, or unreadable to the hook while `sudo` reads it) keeps its argv judged (review 3c7827d5.1).
        target = shellscan.script_target(run, cwd) if kind is None else None
        if target and os.path.isfile(target) and shellscan._tracked_unchanged(target):
            continue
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
            verdict = _py_store_write(text, run.env, cwd, argv, cmd)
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
