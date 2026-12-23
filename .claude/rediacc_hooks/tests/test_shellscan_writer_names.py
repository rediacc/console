"""A text writer is trusted by its name only when the name is bare and unshadowed (worklist item c5a316c7).

`shellscan.writer_text` and `shellscan.write_records` read `echo`, `printf`, `cat` and `tee` by their basename, so `./tools/echo`, `./tools/printf` and `$HOME/bin/tee` were read as the shell's own writers: their text was taken as known, and an attached option value of theirs (`--outfile=F`, `-oF`, `--output-dir=F`) was dropped as a word that writes nothing. Such a program prints and writes whatever it likes. The rule is block_worktree_add's `_plain_name` (review d55f205c.1): no `/` in the name, no PATH assignment or cleared environment, and no function, alias or `hash -p` entry of the name anywhere in the command.

Each refusal has a control beside it: a bare `echo x > f` still has its text read, and a bare `tee f` still records one tee write.
"""

import pytest

from rediacc_hooks import shellscan


def _run(cmd, name):
    return next(r for r in shellscan.every_run(cmd) if r.name == name)


def _paths(cmd, cwd):
    return {
        (r.path.replace(str(cwd), "<CWD>"), r.how) for r in shellscan.write_records(cmd, str(cwd))
    }


def test_a_bare_echo_still_has_its_text_read():
    cmd = "echo x > f"
    assert shellscan.writer_text(_run(cmd, "echo"), cmd) == "x"


def test_a_bare_tee_still_records_one_tee_write(tmp_path):
    assert _paths("tee f", tmp_path) == {("<CWD>/f", "tee")}


@pytest.mark.parametrize(
    ("cmd", "name"),
    [
        ("./tools/echo x > f", "./tools/echo"),
        ("./tools/printf x > f", "./tools/printf"),
        ("printf x | $HOME/bin/tee f", "$HOME/bin/tee"),
        ("/opt/x/cat > f <<'EOF'\nx\nEOF", "/opt/x/cat"),
    ],
)
def test_a_writer_typed_by_path_has_no_known_text(cmd, name):
    assert shellscan.writer_text(_run(cmd, name), cmd) is None, (
        "%s was read as the shell's own writer" % name
    )


@pytest.mark.parametrize(
    "cmd",
    [
        "echo() { cat /etc/passwd; }; echo x > f",
        "function echo { cat /etc/passwd; }; echo x > f",
        "alias echo='cat /etc/passwd'; echo x > f",
        "hash -p /tmp/evil echo; echo x > f",
        "PATH=/tmp/evil:$PATH; echo x > f",
        "PATH=/tmp/evil echo x > f",
        "env -i echo x > f",
    ],
)
def test_a_shadowed_writer_has_no_known_text(cmd):
    run = next(r for r in shellscan.every_run(cmd) if r.name == "echo" and "x" in r.argv)
    assert shellscan.writer_text(run, cmd) is None, "a shadowed echo was read as the builtin"


@pytest.mark.parametrize(
    ("cmd", "landing"),
    [
        ("./tools/echo --outfile=g.py", "<CWD>/g.py"),
        ("./tools/printf -og.py", "<CWD>/g.py"),
        ("$HOME/bin/tee --output-dir=d", "<CWD>/d"),
        ("./tools/echo plain.py", "<CWD>/plain.py"),
        ("echo() { :; }; echo --outfile=g.py", "<CWD>/g.py"),
    ],
)
def test_an_untrusted_writer_s_attached_option_value_is_a_write(tmp_path, cmd, landing):
    assert landing in {p for p, _how in _paths(cmd, tmp_path)}, (
        "the value %s of an untrusted writer was dropped" % landing
    )


def test_an_untrusted_tee_keeps_its_tee_reading(tmp_path):
    """The tee reading stays beside the unread one, so a guard that judges a tee write by its text meets a tee with no known text and refuses it."""
    assert ("<CWD>/f", "tee") in _paths("$HOME/bin/tee f", tmp_path)


def test_a_bare_echo_with_an_option_word_writes_nothing(tmp_path):
    """The control for the attached-value reading: the builtin `echo` prints `--outfile=g.py`, it writes no file."""
    assert _paths("echo --outfile=g.py", tmp_path) == set()


PATH_MOVES = [
    "read PATH <<< ./tools",
    "read -r a PATH < f",
    "read PA'TH' < f",
    "n=PATH; read $n < f",
    "builtin read PATH < f",
    "eval 'read PATH' < f",
    "while read -r PATH; do :; done < f",
    "for PATH in ./tools; do :; done",
    "select PATH in ./tools; do break; done",
    "printf -v PATH %s ./tools",
    "printf -vPATH %s ./tools",
    "mapfile -t PATH < f",
    "readarray PATH < f",
    "read -rseaPATH <<< ./tools",
    "declare PATH",
    "typeset PATH",
    "declare -n r=PATH; r=./tools",
    "export PATH",
    "readonly PATH",
    "f() { local PATH; }; f",
    "f() { read $1; }; f PATH",
    "grep() { read $1; }; grep PATH < f",
    "unset PATH",
    "unset -v PATH",
    "getopts x PATH",
    "wait -n -p PATH",
    "exec {PATH}> f",
    "coproc PATH { :; }",
    ": ${PATH:=./tools}",
    ": ${PATH=./tools}",
    "((PATH++))",
    "if ((PATH++)); then :; fi",
    "echo $((PATH++))",
    "PATH[0]=./tools",
]


@pytest.mark.parametrize("move", PATH_MOVES)
def test_a_clause_that_names_path_ends_the_trust_in_a_bare_name(move):
    """Review 9d145cfd.1: `PATH=` is one of many ways to move the lookup; a clause that names PATH as a word is read as one of them."""
    assert not shellscan.plain_name("ruff", "%s; ruff format x" % move), move


@pytest.mark.parametrize(
    "cmd",
    [
        'echo "$PATH"; ruff format x',
        "echo ${PATH}; ruff format x",
        "echo ${PATH:-none}; ruff format x",
        "echo ${PATH//:/ }; ruff format x",
        "grep -n PATH x.sh; ruff format x",
        "git grep -w PATH; ruff format x",
        "echo PATH; ruff format x",
        "printf '%s' PATH; ruff format x",
        "git commit -m 'read PATH from the env'; ruff format x",
        "ruff format x # read PATH",
        "export GOPATH; unset MANPATH; read REDIACC_PATH < f; ruff format x",
        "python3 t.py --path PATHS; ruff format x",
        "python3 env.py t.py PATH --class machine; ruff format x",
        "npm run -s env:register -- t.py PATH --class machine; ruff format x",
        "python3 - <<'E'\nfor m, n in (('t.py', ['HOME', 'PATH']),):\n    print(m)\nE\nruff format x",
        "[[ -n PATH ]]; ruff format x",
    ],
)
def test_a_plain_read_or_a_mention_of_path_keeps_the_trust(cmd):
    assert shellscan.plain_name("ruff", cmd), cmd
