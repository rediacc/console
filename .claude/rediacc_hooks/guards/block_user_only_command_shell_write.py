"""Refuse a Bash command that puts `disable-model-invocation` into a slash command or skill file.

The shell half of `block_user_only_command` (operator ruling 2026-10-09: "no command or skill in this repo is user-only. Every slash command and skill must be invocable by the AI. This is enforced twice: a hook refuses the flag at write time, and a CI gate fails on it."). What counts as a command or skill file and as the key is `rediacc_hooks/model_invocation.py`, shared with the edit half and with `check:ci-model-invocable-commands`.

THE SHAPES, read by `shellscan`'s lexer rather than a regex over the text, so `echo` of the key to the terminal, `grep -rn` for it, and a commit message heredoc naming it all pass:

  1. A REDIRECT or `tee` into a command or skill file or directory. The text written (every heredoc body in the command and every `echo`/`printf`/`cat` argument) must not carry the key followed by a value.
  2. `sed -i` / `perl -i` on such a file. A substitution's REPLACEMENT and an `a`/`i`/`c` text command must not carry the key with a value; its PATTERN is what the edit removes, so `sed -i '/^disable-model-invocation:/d'` and `sed -i 's/^disable-model-invocation: true$//'` pass.
  3. `cp`/`mv`/`install`/`rsync`/`ln` ONTO such a path. The SOURCE is read from disk (a directory is walked for `.md` files) and judged by the shared frontmatter predicate exactly as the edit half judges a Write; a source the same command writes first is caught by shape 1's text.
  4. An INTERPRETER program (`python3 -c`, `python3 - <<EOF`, `node -e`, `perl -e`, `ruby -e`) that writes files, names a command or skill directory (or runs inside one), and whose source carries the key with a value.

SHAPES 1 AND 4 OVER-REFUSE, and say so. A heredoc or program that REMOVES the key names it too (`s.replace('disable-model-invocation: true\\n', '')`), and a static read cannot tell removal from insertion. The refusal points at the Edit tool, which `block_user_only_command` judges exactly (the whole resulting file), and at `sed -i '/^disable-model-invocation:/d'`, which passes here.

WHAT IT DOES NOT SEE: `git apply`/`patch`, a checkout of an old revision, a `sed -i` on a file that ALREADY carries the key (it judges what a command puts in, not what it leaves), and a key assembled at run time. `check:ci-model-invocable-commands` sees all of them, because it reads the tree rather than the command.

THE EXCEPTION LIST, from the operator's amendment of 2026-10-09, verbatim:

    it seems that we need an exceptionlist. I forgot about handoff command. let's include it into the exception list for CI & hook(s)

Read through `model_invocation.exceptions_for`, the one loader the edit half and the gate share. A LISTED file may carry the key exactly as listed: an overwrite of it (`>`, `tee`, a copy) is judged by `model_invocation.verdict` on the text written, while an append or interpreter write carrying the key is refused as for any other file, and an in-place `sed -i`/`perl -i` whose script names the key on a listed file is refused because the flag stays as the list says. ANY write to the list itself (a redirect, `tee`, `sed -i`, `truncate`, `dd of=`, a copy onto it, an interpreter program naming it) is refused: adding an exception is an operator decision, made with `!`. The list holds operator rulings only, never a BLOCKER entry.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`); it is judged by `test-block_user_only_command.py` (the shared harness for both halves) and against its own DEFECT.
"""

import functools
import os
import re

from rediacc_hooks import hookio, model_invocation, shellscan
from rediacc_hooks.guards import _write_rules, tables

__getattr__ = tables("block_user_only_command_shell_write", "EDGE_CASES", "_C", "_K")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 60

# The target test every shape goes through. With it answering no, every redirect, tee, sed -i, copy and interpreter write into a command directory passes.
DEFECT = ("    if not word:\n        return False", "    if True:\n        return False")

# A command naming neither the key nor a command or skill directory cannot write the key into one; most commands name neither, so the lexer is never started for them.
_PREFILTER = re.compile(
    r"%s|commands|skills|model-invocation-exceptions" % model_invocation.KEY_WORDS, re.IGNORECASE
)
WRITERS = ("echo", "printf", "cat")
INTERPRETERS = shellscan.INTERPRETER_NAMES
WRITE_CODE = re.compile(
    r"open\([^)]*,\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]|write_text|write_bytes|\.write\(|writeFileSync"
    r"|appendFileSync|os\.replace|os\.rename|shutil\.(copy|move)"
)
# The first command or skill path an interpreter program names, for the message.
# A match starts only at a word boundary: without the lookbehind every position of a long word was a start and the search was quadratic (2 MiB of `#` in a script read by path pinned the hook at 100% CPU, measured 3 s at 20,000 characters).
_NAMED_PATH = re.compile(
    r"(?<![^\s'\"])[^\s'\"]*\.claude/(?:commands|skills)[^\s'\"]*", re.IGNORECASE
)
_SED_SUB = re.compile(
    r"(?:^|[;\s{])s(?P<d>[^\w\s\\])(?P<pat>(?:\\.|(?!(?P=d)).)*)(?P=d)(?P<rep>(?:\\.|(?!(?P=d)).)*)(?P=d)"
)
_SED_TEXT = re.compile(r"(?:^|[;\s])(?:\d+|\$|/[^/]*/)?\s*[aic]\\?\s*(?P<text>[^;\n]*)")

MESSAGE = (
    "BLOCKED: this command breaks the model-invocation rule for a slash command or skill file (%s).\n"
    "\n"
    "The ruling: %s\n"
    "%s\n"
    "\n"
    "To REMOVE the key, use the Edit tool (block_user_only_command judges the whole resulting file),\n"
    "or `sed -i '/^disable-model-invocation:/d' <file>`. A shell program that merely names the key\n"
    "with a value is refused here, because a static read cannot tell removal from insertion.\n"
)

LIST_MESSAGE = (
    "BLOCKED: this command edits the model-invocation exception list (%s).\n"
    "\n"
    "Every entry is an operator ruling that lets one command or skill stay user-only.\n"
    "The ruling: %s\n"
    "%s\n"
)


def _is_target(word, cwd=None, base=None):
    if not word:
        return False
    if model_invocation.names_scope_dir(word):
        return True
    if (
        cwd
        and not os.path.isabs(word)
        and model_invocation.names_scope_dir(str(cwd).rstrip("/") + "/" + word)
    ):
        return True
    landed = _on_disk(word, base)
    return landed is not None and model_invocation.names_scope_dir(landed)


def _is_list(word, prefix="", base=None):
    """True for the exception list, as typed, under the run's directory text `prefix`, or where the disk resolves it from `base`."""
    if model_invocation.is_exception_list(word) or (
        prefix and model_invocation.is_exception_list(prefix + word)
    ):
        return True
    landed = _on_disk(word, base)
    return landed is not None and model_invocation.is_exception_list(landed)


# A WORD IS ALSO READ WHERE THE DISK PUTS IT (#816a7c93, as block_review_file_shell_write reads it). With `clink` a link to `.claude/commands/sub`, `cd clink && ... | tee x.md` and `echo ... > clink/x.md` wrote the key into a command file while no word, and no directory text the walk keeps, spells a command directory: the lexical reading allowed both (rc 0). `base` is the absolute directory the run executes in.
# Read only for a word short enough to be a path: a heredoc body is not one, and resolving it would only spend system calls.
_PATH_MAX = shellscan.PATH_MAX


_base = shellscan.run_base


def _on_disk(word, base):
    """The path `word` resolves to on disk from the absolute directory `base`, every symlink on the way followed, or None when there is no such path to read."""
    if not base or not word or len(word) > _PATH_MAX or "\n" in word or "\0" in word:
        return None
    try:
        return os.path.realpath(os.path.join(base, word)).replace("\\", "/")
    except (OSError, ValueError):
        return None


def _in_scope_on_disk(word, base):
    landed = _on_disk(word, base)
    return landed is not None and (
        model_invocation.names_scope_dir(landed) or model_invocation.is_exception_list(landed)
    )


def _reaches_scope(cmd, cwd):
    """The pre-filter's second question, for a command whose text names neither the key nor a command or skill directory nor the exception list: does any directory it runs in, or any word or redirect target it names, resolve on disk into one (#816a7c93)? A command that touches no such link stays on the cheap path.

    SOUND FOR THE FULL CHECK'S DISK READING: every word `_offending` resolves on disk is one of a run's words, redirects or fed words joined to that run's directory, so a command answered no here holds nothing the disk reading would refuse.
    """
    if not cwd or not os.path.isabs(str(cwd)):
        return False
    if any(_in_scope_on_disk(t, str(cwd)) for t in shellscan.write_targets(cmd)):
        return True
    for run in shellscan.every_run(cmd):
        base = _base(shellscan.write_directory(run.cwd, cwd), cwd)
        words = [".", *run.argv, *shellscan.redirect_targets(run), *(run.xargv or ())]
        words.extend(run.feed_words or ())
        if run.feed:
            words.extend(run.feed.split())
        if run.launch is not None:
            words.extend(run.launch.starts)
        # A program's code is one argv word, so a link it names (`python3 -c "open('clink/x.md','w')"`) is read as each string literal it holds (review 84fdeff8.2).
        words.extend(lit for w in run.argv for lit in _literals(w))
        if any(_in_scope_on_disk(w, base) for w in words):
            return True
    return False


_LITERAL = re.compile(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"|`([^`\n]*)`")


_literals = functools.partial(_write_rules.literals, pattern=_LITERAL)


def _names_scope_or_list(value):
    return model_invocation.names_scope_dir(value) or model_invocation.is_exception_list(value)


def _code_writes_through_disk(code, base, program=None):
    """Interpreter code that writes, through a link, into a command or skill directory or the exception list while its text spells none of them: `open('clink/x.md','w')` with `clink` a link into one (review 84fdeff8.2). The shared reading, `_write_rules.code_writes_through_disk`, with this guard's spelling and landing tests."""
    return _write_rules.code_writes_through_disk(
        code,
        spells=_names_scope_or_list,
        lands=lambda value: _in_scope_on_disk(value, base),
        write_code=WRITE_CODE,
        literal=_LITERAL,
        program=program,
    )


_operands = shellscan.plain_operands


def _run_operands(run, argv):
    """`_operands`, with a `find -exec` run's `{}` read as the starting points of the find that launched it (`shellscan.find_starts`)."""
    return shellscan.find_starts(run, _operands(argv))


def _lands(source, dest, into):
    """Where `source` lands under `dest`: inside it when the copy names a directory, else `dest` itself (a directory on disk is `_landing`'s to tell)."""
    return (
        dest.rstrip("/") + "/" + os.path.basename(source.rstrip("/"))
        if into or dest.endswith("/")
        else dest
    )


def _abs(path, run_cwd, cwd):
    """`path` made absolute against the run's directory, resolved where the disk puts it (#816a7c93): a link into a command directory lands on the file the exception list names."""
    base = cwd if run_cwd is None else os.path.join(cwd, run_cwd)
    joined = path if os.path.isabs(path) else os.path.join(base, path)
    try:
        return os.path.realpath(joined)
    except ValueError:
        # A NUL byte in the word (realpath's lstat refuses it) names no file on disk, so the lexical path stands.
        return os.path.normpath(joined)


def _landing(source, dest_abs, dest_word, into=False):
    """Where a copied source file lands: inside `dest` when it is a directory (or written as one, or named by a target-directory option), else `dest` itself."""
    if into or os.path.isdir(dest_abs) or dest_word.endswith("/"):
        return os.path.join(dest_abs, os.path.basename(source.rstrip("/")))
    return dest_abs


def _copy_problems(source_abs, landing):
    """(landing path, refusals) for each `.md` a copy would put into a command or skill directory, judged by the shared `verdict` exactly as the edit half judges a Write."""
    pairs = [(source_abs, landing)]
    if os.path.isdir(source_abs):
        pairs = [
            (
                os.path.join(d, f),
                os.path.join(landing, os.path.relpath(os.path.join(d, f), source_abs)),
            )
            for d, _dirs, files in os.walk(source_abs)
            for f in files
            if f.lower().endswith(".md")
        ]
    for src, dst in pairs:
        if not model_invocation.in_scope(dst):
            continue
        try:
            with open(src, encoding="utf-8", errors="replace") as handle:
                text = handle.read()
        except OSError:
            continue
        rel, exceptions = model_invocation.exceptions_for(dst)
        problems = model_invocation.verdict(rel, text, exceptions)
        if problems:
            return dst, problems
    return None, []


def _listed(target_abs):
    """(rel, list) when `target_abs` is a file on the operator's exception list, else None."""
    if not model_invocation.in_scope(target_abs):
        return None
    rel, exceptions = model_invocation.exceptions_for(target_abs)
    return (rel, exceptions) if rel in exceptions.entries else None


_redirects = shellscan.analysis_redirects


# The `shellscan.write_records` readings that write the exception list through a word of the run: a redirect, a `tee`, a `truncate`, an in-place `sed -i`/`perl -i` (their own option parse, review 3f53e99e.2) and `dd of=` (the output key of `dd`, the one "option" record this guard takes).
_LIST_WRITES = {
    "redirect": "a redirect into %(word)s",
    "append": "a redirect into %(word)s",
    "tee": "%(name)s on %(word)s",
    "truncate": "%(name)s on %(word)s",
    "in-place": "%(name)s on %(word)s",
}


def _list_write(runs, analysis, cmd, cwd, records):
    """A short description of the first write to the exception list itself, or "". `records` is the chain's one walk (`shellscan.write_records`); the copy and interpreter shapes keep their own readings, and a redirect is also tested here as typed, ahead of the records, which read it expanded."""
    for _op, target in _redirects(analysis):
        if _is_list(target, base=_base(None, cwd)):
            return "a redirect into %s" % target
    for run in runs:
        name = run.name.rsplit("/", 1)[-1]
        # A kept `<name>/..` pair is read where the disk resolves it (review 2925782e.1), as block_review_file_shell_write reads it.
        here = shellscan.write_directory(run.cwd, cwd)
        base = _base(here, cwd)
        prefix = str(here).rstrip("/") + "/" if here else ""
        for write in records:
            if write.run is not run or not _is_list(write.word, prefix, base):
                continue
            if write.how in _LIST_WRITES:
                return _LIST_WRITES[write.how] % {"name": name, "word": write.word}
            if write.how == "option" and name == "dd":
                return "dd of= the exception list"
        copies = shellscan.run_copies(run, None, cwd)
        if copies is not None:
            sources, dests, into = copies
            for dest in dests:
                for landed in [dest] + [_lands(src, dest, into) for src in sources]:
                    if _is_list(landed, prefix, base):
                        return "%s onto %s" % (name, landed)
        # A script run DIRECTLY by its shebang is the interpreter it names (#7ab88f34, as in block_review_file_shell_write): no interpreter word stands in the command, and the program would otherwise run unread.
        shebang = shellscan.shebang_interpreter(run, cwd)
        if shebang and shebang.startswith(INTERPRETERS) and not name.startswith(INTERPRETERS):
            name = shebang
        if name.startswith(INTERPRETERS):
            code, verdict, _kind = _program(run, cmd, cwd, _names_list)
            writes = WRITE_CODE.search(code) if verdict is None else verdict
            if "model-invocation-exceptions" in code and writes:
                return "a %s program writing the exception list" % name
    return ""


# A PYTHON PROGRAM IS JUDGED BY WHERE IT WRITES (coordinator finding 2026-10-11): `shellscan.python_writes_to` reads its write targets, so a program that reads the exception list, or names it beside a write to a scratch file, is not writing it. Node, perl, ruby and Python that does not parse keep the text reading, and so does a program run INSIDE a command directory, which writes there by any relative path.
def _names_list(value):
    return "model-invocation-exceptions" in value


def _names_dir(value):
    return model_invocation.names_scope_dir(value)


def _program(run, cmd, cwd, holds):
    """`(code, verdict)` for an interpreter run. `code` is its argv joined plus the program `shellscan.interpreter_program` reads from stdin or from a script passed BY PATH (#c4542b69: a script by path was not read at all, so one writing the key or the list passed where the same heredoc was refused); `verdict` is `shellscan.python_writes_to` over a python program, None for any other interpreter or a program that does not parse."""
    text, kind = shellscan.interpreter_program(run, cmd, cwd)
    code = " ".join(run.argv)
    if kind in ("stdin", "file"):
        code += "\n" + text
    if kind not in ("inline", "stdin", "file") or not re.match(
        r"^python[0-9.]*$", run.name.rsplit("/", 1)[-1]
    ):
        return code, None, kind
    # A path the command line hands the program is read off the command line (`shellscan.python_handed_words`, item #0462d302).
    return code, shellscan.python_writes_to(text, holds, run, cmd), kind


def _offending(cmd, cwd, records=None):
    """(kind, description) of the first refused write, kind "list" or "flag", or None. `records` is the chain's one walk (`shellscan.event_write_records(ev)`, the once-per-Event form of `shellscan.write_records`); without it the walk is made here by `write_records`."""
    if records is None:
        records = shellscan.write_records(cmd, cwd)
    analysis = shellscan._analyse(cmd)
    # A nested heredoc's offsets index its payload, not `cmd` (#78afdc0b): the body is read from its own text.
    bodies = shellscan.heredoc_bodies(cmd)
    runs = shellscan.every_run(cmd)
    listed_write = _list_write(runs, analysis, cmd, cwd, records)
    if listed_write:
        return "list", listed_write
    written = "\n".join(
        bodies + [a for r in runs if r.name.rsplit("/", 1)[-1] in WRITERS for a in r.argv]
    )
    flagged = model_invocation.flag_in_text(written)

    def redirect_refusal(target, run_cwd, appending, base=None):
        """A refusal for a write of `written` into `target`, or "". A LISTED file overwritten whole is judged by `verdict` on the text written; any other write carrying the key is refused."""
        if not _is_target(target, run_cwd, base):
            return ""
        listed = None if appending else _listed(_abs(target, run_cwd, cwd))
        if listed is not None:
            problems = model_invocation.verdict(listed[0], written, listed[1])
            return "a write of %s: %s" % (target, "; ".join(problems)) if problems else ""
        return "a write of the key into %s" % target if flagged else ""

    for run in runs:
        name = run.name.rsplit("/", 1)[-1]
        argv = list(run.argv)
        # A kept `<name>/..` pair is read where the disk resolves it (review 2925782e.1), as block_review_file_shell_write reads it.
        here = shellscan.write_directory(run.cwd, cwd)
        base = _base(here, cwd)
        operands = _run_operands(run, argv)
        # A redirect or a `tee` writes the command's text (`written`), each target as typed and as bash expands it, with its own append flag (`shellscan.write_records`, #7b3f34ae).
        for write in records:
            if write.run is run and write.how in ("redirect", "append", "tee"):
                why = redirect_refusal(write.word, here, write.append, base)
                if why:
                    return "flag", why
        # In place is sed's or perl's own option parse (review 3f53e99e.2): `sed -Ei`, `sed -ni` and `perl -pi -e` rewrote the key into a command file unrefused. Its scripts join the non-option words, so the scripts read can only grow.
        edit = shellscan.in_place_edit(run)
        hits = [a for a in operands if _is_target(a, here, base)]
        if edit is not None and hits:
            exprs = edit[0] + [
                a for a in argv if not a.startswith("-") and not _is_target(a, here, base)
            ]
            for expr in exprs:
                added = "\n".join(m.group("rep") for m in _SED_SUB.finditer(expr))
                if not _SED_SUB.search(expr):
                    added = "\n".join(m.group("text") for m in _SED_TEXT.finditer(expr))
                if model_invocation.flag_in_text(added):
                    return "flag", "%s -i adding the key to %s" % (name, hits[0])
            # A listed file keeps its key exactly as the list says, so an in-place edit whose script names the key is refused on it: that is a removal or a rewrite of the flag.
            listed = [h for h in hits if _listed(_abs(h, here, cwd)) is not None]
            if listed and any(model_invocation.MENTION.search(e) for e in exprs):
                return (
                    "flag",
                    "%s -i rewriting the key of %s, which the exception list says stays"
                    % (
                        name,
                        listed[0],
                    ),
                )
        # `cwd` places a relative fed glob in the run's own directory (#e5b0540a).
        copies = shellscan.run_copies(run, None, cwd)
        for dest in copies[1] if copies is not None else []:
            if not _is_target(dest, here, base):
                continue
            dest_abs = _abs(dest, here, cwd)
            for source in copies[0]:
                source_abs = _abs(source, here, cwd)
                landing, problems = _copy_problems(
                    source_abs, _landing(source_abs, dest_abs, dest, copies[2])
                )
                if problems:
                    return "flag", "%s of %s onto %s: %s" % (
                        name,
                        source,
                        landing,
                        "; ".join(problems),
                    )
        # A script run DIRECTLY by its shebang is the interpreter it names (#7ab88f34, as in block_review_file_shell_write): no interpreter word stands in the command, and the program would otherwise run unread.
        shebang = shellscan.shebang_interpreter(run, cwd)
        if shebang and shebang.startswith(INTERPRETERS) and not name.startswith(INTERPRETERS):
            name = shebang
        if name.startswith(INTERPRETERS):
            in_dir = _is_target(".", here, base)
            code, verdict, kind = _program(run, cmd, cwd, _names_dir)
            # A program this hook cannot read (review b922f15c.1, .4): the same command wrote the script from an unknown source, or it is too large to read. The pre-filter already matched, so it is refused rather than run unread.
            if kind == "unjudgeable":
                if _unjudgeable_names_scope(cmd, cwd, in_dir):
                    return "flag", "a %s program this hook cannot read (%s)" % (
                        name,
                        shellscan.UNJUDGEABLE_REASON,
                    )
                continue
            if in_dir:
                verdict = None
            # A write through a link spells no protected path, so neither the parsed program's verdict nor the named-path test sees it (review 84fdeff8.2).
            # Only a Python program is read by its write targets, so only it needs the program text (review b53a6fad.3).
            program = None
            if re.match(r"^python[0-9.]*$", run.name.rsplit("/", 1)[-1]):
                text, program_kind = shellscan.interpreter_program(run, cmd, cwd)
                if program_kind in ("inline", "stdin", "file"):
                    program = text
            if _code_writes_through_disk(code, base, program):
                verdict = True
            if verdict is None:
                names_dir = _NAMED_PATH.search(code) is not None or in_dir
                verdict = bool(names_dir and WRITE_CODE.search(code))
            if verdict and model_invocation.flag_in_text(code):
                named = _NAMED_PATH.search(code)
                return "flag", "a %s program writing the key into %s" % (
                    name,
                    named.group(0) if named else "a file under %s" % run.cwd,
                )
    return None


# Commands whose output is a download: a program written from one has no source on disk to read.
_FETCHERS = frozenset(("curl", "wget"))


def _source_names_scope(path):
    """True when the file at `path` is larger than a script read, cannot be read (a directory, a denied file: review 847ee40b.1, failing closed), or its text names the key, a command or skill path, or the exception list: a source an unjudgeable program may be made from. A path that does not exist is no source."""
    try:
        if not os.path.exists(path):
            return False
        if os.path.getsize(path) > shellscan._SCRIPT_MAX:
            return True
        with open(path, encoding="utf-8", errors="replace") as handle:
            text = handle.read()
    except (OSError, ValueError):
        return True
    return bool(
        model_invocation.MENTION.search(text) or _NAMED_PATH.search(text) or _names_list(text)
    )


def _sources_name_scope(runs, cwd):
    """Does a source an unjudgeable program of `runs` may be made from name the key, a command or skill directory or the exception list: a URL a fetcher downloads, an extracted archive, or a file a word of a run names (`_source_names_scope`)? The reading of block_review_file_shell_write's `_sources_write_review`, with this guard's names."""
    for run in runs:
        words, name = {*run.argv, *(run.xargv or ())}, run.name.rsplit("/", 1)[-1]
        if name in _FETCHERS and any("://" in w for w in words):
            return True
        if shellscan._tool_outputs(run)[1]:
            return True
        base = _base(shellscan.write_directory(run.cwd, cwd), cwd)
        # A directory is a source only to a copy or a program (847ee40b.1): `cd <tree> && sed -i ... t.py && python3 t.py` was refused (#aad21e64).
        dirs_read = name in shellscan.COPIERS or name.startswith(INTERPRETERS)
        for word in words:
            if base is None or not word or len(word) > _PATH_MAX or "\0" in word or "\n" in word:
                continue
            path = os.path.join(base, word)
            if (dirs_read or not os.path.isdir(path)) and _source_names_scope(path):
                return True
    return False


def _unjudgeable_names_scope(cmd, cwd, in_dir=False):
    """Does anything name a command or skill directory, the key or the exception list, for a program this hook cannot read: a path, the key or the list in the command's text (the bare word `commands` in a grep pattern names none, #aad21e64), the directory the program runs in, a link the command reaches, or a source the program may be made from (`_sources_name_scope`)?

    A READABLE PROGRAM THAT ONLY SAYS `commands` NAMES NOTHING (#5e6cf87b). The pre-filter sends a command to the full check when a script it runs by path has `commands` in its text, and `scripts/gates/check-ai-command-cards.ts` reads `contract.commands`, so `cp x.ts /tmp/good.ts; python3 - <<EOF (edits x.ts) ...; npx tsx x.ts --selftest; cp /tmp/good.ts x.ts; npx tsx x.ts --selftest` was refused as a key write (2026-12-08): the run after the restoring copy is unjudgeable, and nothing in the command, the program's sources or its directory names a command directory or the key. The same shape as block_review_file_shell_write's `_unjudgeable_names_store` (636a2c4b39).
    """
    return bool(
        _NAMED_PATH.search(cmd)
        or model_invocation.MENTION.search(cmd)
        or _names_list(cmd)
        or in_dir
        or _reaches_scope(cmd, cwd)
        or _sources_name_scope(list(shellscan.every_run(cmd)), cwd)
    )


def _unjudgeable_program_names_scope(cmd, cwd):
    """The pre-filter's question for an unjudgeable program (the sibling of #5e6cf87b): `mkdir -p "$(echo n)" && cp keycards.ts n && npx tsx n/keycards.ts` runs a program that writes the key while the line names nothing and the program reads as unjudgeable, so the text tests allowed it unread. Such a line goes to the full check when a source the program may be made from names the key or a command directory (`_sources_name_scope`)."""
    if not shellscan.PROGRAM_PREFILTER.search(cmd):
        return False
    runs = list(shellscan.every_run(cmd))
    if not any(shellscan.interpreter_program(r, cmd, cwd)[1] == "unjudgeable" for r in runs):
        return False
    return _sources_name_scope(runs, cwd)


def run(ev):
    cmd = ev.field("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    try:
        cwd = ev.default(("cwd",), str(hookio.repo_root()))
    except RuntimeError:
        cwd = ev.cwd
    # A script run by path names the key or the directory in its own text, not the command's (#c4542b69), so the pre-filter reads those scripts too. A link spells a command directory or the exception list without the word (#816a7c93), so a command the text test passes is read once more against the disk, and only one whose directories and words stay outside them takes the cheap path.
    if (
        not _PREFILTER.search(cmd)
        and not any(_PREFILTER.search(text) for text in shellscan.interpreter_scripts(cmd, cwd))
        and not _reaches_scope(cmd, cwd)
        and not _unjudgeable_program_names_scope(cmd, cwd)
    ):
        return hookio.ALLOW
    found = _offending(cmd, cwd, shellscan.event_write_records(ev))
    if found is None:
        return hookio.ALLOW
    kind, what = found
    template = LIST_MESSAGE if kind == "list" else MESSAGE
    ev.warn_raw(template % (what, model_invocation.RULING, model_invocation.OPERATOR_LINE))
    return hookio.DENY
