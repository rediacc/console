#!/usr/bin/env python3
"""Control harness for block_gate_contract_shell_write, the shell half of block_gate_contract_edit (agent/plans/PLAN-ciquick-gate-contract.md C2).

The world and the rows are `test-block_gate_contract_edit.py`'s `SHELL`, imported so the two halves are judged against one scratch checkout; this file runs the shell rows alone, both directions with a floor of four each way, then plants the guard's DEFECT, which must turn at least one case.

SCRIPT ROWS (#f71672a0) run in a git checkout of their own: a tracked hook suite edited past HEAD that writes a scratch world through a base the Python walk cannot know, two copies of it the sanction does not cover, and a script that writes the manifest by hand, each run directly and through a loader (`runpy.run_path`, `exec(open(...).read())`). Before the fix the suite run was refused as a hand write of manifest.ts, and every loader form of the hand-writing script was allowed.

    test-block_gate_contract_shell_write.py
"""

import atexit
import importlib.util
import pathlib
import shutil
import subprocess
import sys
import tempfile
from unittest import mock

import _hookpath

from rediacc_hooks import shellscan
from rediacc_hooks.guards import _edit_suite
from rediacc_hooks.guards import block_gate_contract_shell_write as GUARD

_SPEC = importlib.util.spec_from_file_location(
    "gate_contract_edit_suite", pathlib.Path(__file__).with_name("test-block_gate_contract_edit.py")
)
if _SPEC is None or _SPEC.loader is None:
    raise ImportError("test-block_gate_contract_edit.py cannot be loaded beside this suite")
EDIT_SUITE = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(EDIT_SUITE)
_ = _hookpath

CHECKOUT = pathlib.Path(tempfile.mkdtemp(prefix="test-gate-contract-scripts-"))
atexit.register(shutil.rmtree, str(CHECKOUT), True)
SUITE = ".claude/rediacc_hooks/guards/test-block_scratch_world.py"
SUITE_TEXT = """import pathlib, tempfile
WORLD = pathlib.Path(tempfile.mkdtemp())
(WORLD / "scripts/ci-runner/manifest.ts").write_text("x")
(WORLD / "scripts/ci-runner/gates.lock.json").write_text("[]")
"""
OUTSIDE = "scratch/test-block_scratch_world.py"
UNTRACKED = ".claude/rediacc_hooks/guards/test-untracked.py"
HAND = "scripts/hand.py"
HAND_TEXT = "open('scripts/ci-runner/" + "manifest.ts', 'w').write('')\n"


ADDED = ".claude/rediacc_hooks/guards/test-block_scratch_added.py"
SCRATCH_NEW = ".claude/rediacc_hooks/guards/test-block_scratch_new.py"
# Review 85e5bda1.2: an edit adding a write the walk reads exactly like one HEAD already makes.
TWIN = ".claude/rediacc_hooks/guards/test-block_scratch_twin.py"
TWIN_WRITE = 'p = "scripts/ci-runner/' + 'manifest.ts"\nopen(p, "w").write("")\n'
QUIET = ".claude/rediacc_hooks/guards/test-block_scratch_quiet.py"
# Review 2ee20b8c.2/.3: the added lines are read with literals blanked, so a literal manifest write added beside an identical committed one must still refuse through its write code, and an added line only naming the path must not.
LITERAL = ".claude/rediacc_hooks/guards/test-block_scratch_literal.py"
NAMED = ".claude/rediacc_hooks/guards/test-block_scratch_named.py"
# Review 85e5bda1.4: a suite importing a sibling is judged from its own directory.
IMPORTER = ".claude/rediacc_hooks/tests/test_importer.py"
SIBLING = ".claude/rediacc_hooks/tests/hand_sibling.py"
TRACKED_SIBLING = ".claude/rediacc_hooks/tests/kept_sibling.py"
IMPORTER_OK = ".claude/rediacc_hooks/tests/test_importer_ok.py"
# #a43284ad: an import runs a module's top level only. The rows run from the checkout root, where scripts/ci-runner/ exists, so the directory rule of `_lands` (#0003ec58) does not decide them. LATENT writes gates.lock.json inside a function its `__main__` block calls; EAGER calls the same function at import time.
_LATENT_DEF = (
    'LOCK = "scripts/ci-runner/' + 'gates.lock.json"\n\n\n'
    'def regen():\n    open(LOCK, "w").write("[]")\n\n\n'
)
LATENT = "scripts/latent.py"
LATENT_TEXT = _LATENT_DEF + 'if __name__ == "__main__":\n    regen()\n'
# An `if __name__ != "__main__":` body runs at import, so it is no main guard.
IMPORT_ONLY = "scripts/import_only.py"
IMPORT_ONLY_TEXT = _LATENT_DEF + 'if __name__ != "__main__":\n    regen()\n'
EAGER = "scripts/eager.py"
EAGER_TEXT = _LATENT_DEF + "regen()\n"
# Review e8851dda.2: a method runs at import when the top level instantiates its class and calls it.
_CLASS_DEF = (
    'LOCK = "scripts/ci-runner/' + 'gates.lock.json"\n\n\n'
    'class Gate:\n    def write(self):\n        open(LOCK, "w").write("[]")\n\n\n'
)
CLASSY = "scripts/classy.py"
CLASSY_TEXT = _CLASS_DEF + "GATE = Gate()\nGATE.write()\n"
IDLE_CLASS = "scripts/idle_class.py"
IDLE_CLASS_TEXT = _CLASS_DEF
# Review e8851dda.2, the sibling shapes: a function the top level reaches by a string (`globals()["regen"]()`), and a module this reading cannot open, which a `chmod` earlier on the same line can open before Python imports it (e8851dda.5).
DYNAMIC = "scripts/dynamic.py"
DYNAMIC_TEXT = _LATENT_DEF + 'globals()["regen"]()\n'
SEALED = "scripts/sealed.py"
# Review 17bb5b3a.1: an imported module tracked and unchanged from HEAD is reviewed code and is not read; the same module edited past HEAD is.
TRACKED_EAGER = "scripts/tracked_eager.py"
EDITED_EAGER = "scripts/edited_eager.py"
# #8acde8c5: a script that only reads the lock (land_queue.py's shape) and writes an unrelated file through a common name.
LOCK_READER = "scripts/lock_reader.py"
LOCK_READER_TEXT = (
    "import json, pathlib\n\n\ndef gates(root):\n"
    "    rows = json.loads((pathlib.Path(root) / '%s').read_text())\n"
    "    path = rows[0]['path']\n    return path\n\n\n"
    "def append(path, line):\n    with open(path, 'a') as out:\n        out.write(line)\n\n\n"
    "append('/tmp/queue.jsonl', 'x')\n"
) % ("scripts/ci-runner/" + "gates.lock.json")


def _checkout():
    """A git checkout holding hook suites tracked at HEAD and then edited, two uncovered copies of one, and a hand-writing script.

    SUITE and ADDED hold the scratch-world text at HEAD, as the real suites do; SUITE's edit adds a comment, ADDED's adds a hand write of the manifest (review f690564a.1), and SCRATCH_NEW's edit adds the scratch-world writes to a suite that had none."""
    for rel, text in (
        (SUITE, SUITE_TEXT),
        (ADDED, SUITE_TEXT),
        (SCRATCH_NEW, "# at HEAD\n"),
        (TWIN, SUITE_TEXT),
        (QUIET, SUITE_TEXT),
        (LITERAL, SUITE_TEXT + HAND_TEXT),
        (NAMED, SUITE_TEXT + HAND_TEXT),
        (IMPORTER, "import hand_sibling\n"),
        (TRACKED_SIBLING, HAND_TEXT),
        (IMPORTER_OK, "import kept_sibling\n"),
        (HAND, HAND_TEXT),
        (READER, READER_TEXT),
        (WRITER, WRITER_TEXT),
        (TRACKED_EAGER, EAGER_TEXT),
        (EDITED_EAGER, EAGER_TEXT),
    ):
        (CHECKOUT / rel).parent.mkdir(parents=True, exist_ok=True)
        (CHECKOUT / rel).write_text(text, encoding="utf-8")
    (CHECKOUT / "scripts/ci-runner").mkdir(parents=True, exist_ok=True)
    git = ["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"]
    for argv in (
        ["git", "init", "-q", str(CHECKOUT)],
        [
            *git,
            "-C",
            str(CHECKOUT),
            "add",
            "--",
            SUITE,
            ADDED,
            SCRATCH_NEW,
            TWIN,
            QUIET,
            LITERAL,
            NAMED,
            IMPORTER,
            TRACKED_SIBLING,
            IMPORTER_OK,
            TRACKED_EAGER,
            EDITED_EAGER,
        ],
        [*git, "-C", str(CHECKOUT), "commit", "-q", "--no-verify", "-m", "seed"],
    ):
        subprocess.run(argv, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for rel, text in (
        (SUITE, SUITE_TEXT + "# edited past HEAD\n"),
        (ADDED, SUITE_TEXT + HAND_TEXT),
        (SCRATCH_NEW, SUITE_TEXT),
        (TWIN, SUITE_TEXT + TWIN_WRITE),
        (QUIET, SUITE_TEXT + "print(WORLD)\n"),
        (LITERAL, SUITE_TEXT + HAND_TEXT + HAND_TEXT),
        (NAMED, SUITE_TEXT + HAND_TEXT + "print('scripts/ci-runner/" + "manifest.ts')\n"),
        (IMPORTER, "import hand_sibling\n# edited past HEAD\n"),
        (SIBLING, HAND_TEXT),
        (IMPORTER_OK, "import kept_sibling\n# edited past HEAD\n"),
        (OUTSIDE, SUITE_TEXT),
        (UNTRACKED, SUITE_TEXT),
        (LATENT, LATENT_TEXT),
        (IMPORT_ONLY, IMPORT_ONLY_TEXT),
        (EAGER, EAGER_TEXT),
        (CLASSY, CLASSY_TEXT),
        (IDLE_CLASS, IDLE_CLASS_TEXT),
        (DYNAMIC, DYNAMIC_TEXT),
        (SEALED, EAGER_TEXT),
        (EDITED_EAGER, EAGER_TEXT + "# edited past HEAD\n"),
        (LOCK_READER, LOCK_READER_TEXT),
    ):
        (CHECKOUT / rel).parent.mkdir(parents=True, exist_ok=True)
        (CHECKOUT / rel).write_text(text, encoding="utf-8")
    (CHECKOUT / SEALED).chmod(0)


def here(cmd):
    return {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": str(CHECKOUT)}


def runpy_of(path):
    return "python3 -c \"import runpy; runpy.run_path('%s')\"" % path


SCRIPTS = [
    ("a tracked hook suite edited past HEAD", here("python3 " + SUITE), False),
    ("the same suite by absolute path", here("python3 %s/%s" % (CHECKOUT, SUITE)), False),
    ("the same suite through runpy", here(runpy_of(SUITE)), False),
    ("a tracked suite whose edit adds a hand write", here("python3 " + ADDED), True),
    ("that suite through runpy", here(runpy_of(ADDED)), True),
    ("that suite through a cd", here("cd .claude && python3 ../" + ADDED), True),
    ("a tracked suite whose edit adds scratch writes", here("python3 " + SCRATCH_NEW), True),
    ("an edit adding a write HEAD already reads as one", here("python3 " + TWIN), True),
    ("that edit through runpy", here(runpy_of(TWIN)), True),
    ("an edit adding no write to a writing suite", here("python3 " + QUIET), False),
    (
        "an edit adding a literal manifest write HEAD already makes",
        here("python3 " + LITERAL),
        True,
    ),
    (
        "an edit adding a line that only names the manifest (control)",
        here("python3 " + NAMED),
        False,
    ),
    ("an edited suite importing a hand writer", here("python3 " + IMPORTER), True),
    ("an edited suite importing a tracked module", here("python3 " + IMPORTER_OK), False),
    ("the suite text outside the hook suites", here("python3 " + OUTSIDE), True),
    ("an untracked suite beside the hook suites", here("python3 " + UNTRACKED), True),
    ("an untracked suite through runpy", here(runpy_of(UNTRACKED)), True),
    ("a script writing the manifest by hand", here("python3 " + HAND), True),
    ("that script through runpy", here(runpy_of(HAND)), True),
    ("that script through runpy, absolute", here(runpy_of("%s/%s" % (CHECKOUT, HAND))), True),
    (
        "that script through exec(open().read())",
        here("python3 -c \"exec(open('%s').read())\"" % HAND),
        True,
    ),
    (
        "that script through runpy from cd'd run",
        here("cd scripts && " + runpy_of("hand.py")),
        True,
    ),
    (
        "that script through runpy in a stdin program",
        here("python3 - <<'EOF'\nimport runpy\nrunpy.run_path('%s')\nEOF" % HAND),
        True,
    ),
    (
        "a hand write of the manifest (control)",
        here("python3 -c \"open('scripts/ci-runner/" + "manifest.ts','w').write('')\""),
        True,
    ),
    # Review f690564a.3: an import runs the module's file as a script run would.
    (
        "that script imported from its directory",
        here("cd scripts && python3 -c 'import hand'"),
        True,
    ),
    ("that script run as a module", here("cd scripts && python3 -m hand"), True),
    ("that script as a submodule import", here("python3 -c 'from scripts import hand'"), True),
    (
        "that script through importlib.import_module",
        here("cd scripts && python3 -c \"import importlib; importlib.import_module('hand')\""),
        True,
    ),
    (
        "that script through __import__",
        here("cd scripts && python3 -c \"__import__('hand')\""),
        True,
    ),
    ("stdlib imports beside it", here("cd scripts && python3 -c 'import os, json'"), False),
    ("a module run of the stdlib", here("cd scripts && python3 -m json.tool /dev/null"), False),
    ("runpy of a script that does not exist", here(runpy_of("scripts/none.py")), False),
    # Review 85e5bda1.1: the keyword spelling of run_path.
    (
        "that script through run_path(path_name=)",
        here("python3 -c \"import runpy; runpy.run_path(path_name='%s')\"" % HAND),
        True,
    ),
    (
        "run_path(path_name=) of a missing script",
        here("python3 -c \"import runpy; runpy.run_path(path_name='scripts/none.py')\""),
        False,
    ),
    ("a reader of the hand script", here("cat " + HAND), False),
    # Worklist #825d9a8d: a read of either file is not a write.
    (
        "an awk read of the manifest",
        here("awk 'NR<3679 && /gen-manifest: region/ {print}' scripts/ci-runner/" + "manifest.ts"),
        False,
    ),
    (
        "a python -c import of a quality module from .ci",
        here(
            'cd .ci && python3 -c "from rediacc_ci.quality import plant_proofs; print(plant_proofs)"'
        ),
        False,
    ),
    # The line scan of python -c text judges the RESOLVED path too (hook misfire, operator ruling 2026-12-07).
    (
        "a python -c writing the lock under a directory that is not there",
        here(
            "cd .claude && python3 -c \"import os; os.unlink('scripts/ci-runner/gates.lock.json')\""
        ),
        False,
    ),
    (
        "a python -c writing the lock from the checkout root (control)",
        here("python3 -c \"import os; os.unlink('scripts/ci-runner/" + "gates.lock.json')\""),
        True,
    ),
    (
        "a python -c writing the lock from a subdirectory by a relative path that resolves onto it",
        here(
            "cd .ci && python3 -c \"import os; os.unlink('../scripts/ci-runner/gates.lock.json')\""
        ),
        True,
    ),
    # Worklist #0003ec58: a path under a directory the checkout lacks is no registry.
    (
        "a redirect to the lock under a directory that is not there",
        here("cd .claude && echo x > scripts/ci-runner/" + "gates.lock.json"),
        False,
    ),
    (
        "a redirect to the lock under the real directory (control)",
        here("echo x > scripts/ci-runner/" + "gates.lock.json"),
        True,
    ),
    (
        "an awk program that writes the manifest (control)",
        here("awk '{print > \"scripts/ci-runner/" + "manifest.ts\"}' /dev/null"),
        True,
    ),
    (
        "an import of a module whose write sits in an uncalled function",
        here('python3 -c "import time; import scripts.latent; print(time.time())"'),
        False,
    ),
    ("that module as a submodule import", here("python3 -c 'from scripts import latent'"), False),
    ("that module run with -m", here("python3 -m scripts.latent"), True),
    ("that module through runpy", here(runpy_of(LATENT)), True),
    ("that module run by path", here("python3 " + LATENT), True),
    (
        "an import of a module calling the writer only when imported",
        here("python3 -c 'import scripts.import_only'"),
        True,
    ),
    (
        "an import of a module calling the writer at import",
        here("python3 -c 'import scripts.eager'"),
        True,
    ),
    (
        "an import of a module calling a method at import",
        here("python3 -c 'import scripts.classy'"),
        True,
    ),
    (
        "an import of a module whose class nothing instantiates",
        here("python3 -c 'import scripts.idle_class'"),
        False,
    ),
    # The importer calls what the module defines: a function or method the importing program names runs, so it is read (review e8851dda.2 sibling).
    (
        "an import calling the module's writer by name",
        here("python3 -c 'from scripts.latent import regen; regen()'"),
        True,
    ),
    (
        "an import calling the writer through the module",
        here("python3 -c 'import scripts.latent as m; m.regen()'"),
        True,
    ),
    (
        "an import reaching the writer by a string",
        here("python3 -c 'import scripts.latent as m; getattr(m, \"regen\")()'"),
        True,
    ),
    (
        "an import naming the class and calling its method",
        here("python3 -c 'from scripts.idle_class import Gate; Gate().write()'"),
        True,
    ),
    (
        "a module calling its writer through globals() at import",
        here("python3 -c 'import scripts.dynamic'"),
        True,
    ),
    (
        "an import of a module the reading cannot open",
        here("chmod 644 %s && python3 -c 'import scripts.sealed'" % SEALED),
        True,
    ),
    (
        "an import of a tracked module unchanged from HEAD",
        here("python3 -c 'import scripts.tracked_eager'"),
        False,
    ),
    (
        "an import of that module edited past HEAD (control)",
        here("python3 -c 'import scripts.edited_eager'"),
        True,
    ),
    (
        "an import naming only the module's constant (control)",
        here("python3 -c 'from scripts.latent import LOCK; print(LOCK)'"),
        False,
    ),
]

# #2909ba0e: a path handed to a function or a script is an argument, not a write.
READER = "scripts/m_reader.sh"
READER_TEXT = 'wc -c "$1"\n'
WRITER = "scripts/m_writer.sh"
WRITER_TEXT = 'echo x > "$1"\n'
LOCK = "scripts/ci-runner/" + "gates.lock.json"
ARGUMENTS = [
    (
        "a shell function handed the lock path",
        here('measure() { wc -c "$1"; }; measure ' + LOCK),
        False,
    ),
    (
        "a function handed the lock through a variable",
        here('measure() { wc -c "$1"; }; p=' + LOCK + "; measure $p"),
        False,
    ),
    # Review 9776d867.1: a defined function is judged by its body with the call's arguments bound.
    ("a function writing its argument", here('w() { echo x > "$1"; }; w ' + LOCK), True),
    (
        "a function writing its argument through function and $@",
        here('function w { cp /dev/null "$@"; }; w ' + LOCK),
        True,
    ),
    ("a function writing its second argument", here('w() { tee "${2}"; }; w a ' + LOCK), True),
    (
        "a function writing its argument through a variable",
        here('w() { echo x > "$1"; }; p=' + LOCK + "; w $p"),
        True,
    ),
    (
        "a function handing its argument to another that writes it",
        here('a() { echo x > "$1"; }; b() { a "$1"; }; b ' + LOCK),
        True,
    ),
    # Review 7f28c55c.1: each nested call is judged with its own arguments, not the outer call's.
    (
        "a function handing its second argument to one writing its first",
        here('a() { echo x > "$1"; }; b() { a "$2"; }; b /tmp/x ' + LOCK),
        True,
    ),
    (
        "a nested call whose argument the binding cannot model",
        here('a() { echo x > "$1"; }; b() { a "$q"; }; b /tmp/x ' + LOCK),
        True,
    ),
    (
        "a function handing its second argument to one writing a scratch path",
        here('a() { echo x > "$1"; }; b() { a "$2"; }; b /tmp/x /tmp/y'),
        False,
    ),
    (
        "a function shifting before it writes",
        here('w() { shift; echo > "$1"; }; w a ' + LOCK),
        True,
    ),
    (
        "a function writing its first argument, handed the lock second",
        here('w() { wc -c "$2"; echo x > "$1"; }; w /tmp/out ' + LOCK),
        False,
    ),
    (
        "a function writing beside its argument",
        here('w() { wc -c "$1" > /tmp/count; }; w ' + LOCK),
        False,
    ),
    ("a script that only reads its argument", here("bash %s %s" % (READER, LOCK)), False),
    ("that script run by path", here("sh %s %s" % (READER, LOCK)), False),
    ("a script that writes its argument (control)", here("bash %s %s" % (WRITER, LOCK)), True),
    ("sed -i on the lock (control)", here("sed -i s/a/b/ " + LOCK), True),
    (
        "a python program writing the lock (control)",
        here("python3 -c \"open('" + LOCK + "','w')\""),
        True,
    ),
    ("an unreadable command handed the lock", here("zzz-unknown " + LOCK), True),
    ("a script that only reads the lock", here("python3 " + LOCK_READER), False),
    # #a3948f56: strace runs the command after its options and writes only its -o file, so a reader traced under it reads the lock.
    (
        "strace tracing a reader handed the lock",
        here("strace -f -o /tmp/st.txt tsx scripts/lib/tree-write-sites.ts --lock " + LOCK),
        False,
    ),
    ("strace tracing cat of the lock", here("strace -e trace=openat cat " + LOCK), False),
    ("strace writing its trace into the lock", here("strace -o %s true" % LOCK), True),
    (
        "strace writing its trace into the lock by --output",
        here("strace --output=%s true" % LOCK),
        True,
    ),
    (
        "strace writing its trace into the lock by --out prefix",
        here("strace --out=%s true" % LOCK),
        True,
    ),
    ("strace --out prefix to a scratch file", here("strace --out=/tmp/st.txt true"), False),
    ("strace tracing sed -i on the lock", here("strace -f sed -i s/a/b/ " + LOCK), True),
    ("strace piping its trace to a command", here("strace -o '|sh' cat " + LOCK), True),
    ("strace with an option it does not know", here("strace -Q x cat " + LOCK), True),
]


def _sh_c(depth, inner):
    """`inner` nested in `depth` `sh -c` payloads, each double-quoted."""
    for _ in range(depth):
        esc = (
            inner.replace("\\", "\\\\").replace('"', '\\"').replace("$", "\\$").replace("`", "\\`")
        )
        inner = 'sh -c "%s"' % esc
    return inner


_LW = "python3 /r/.ci/rediacc_ci/dev/lease_weight.py /r "
# Text past the walk's nesting cap is left unread and recorded as a program the walk cannot read (shellscan.not_fully_read); before, a write behind it vanished (rc 0).
ARGUMENTS += [
    ("sh -c chain past the walk's cap writing the lock", here(_sh_c(13, "echo x > " + LOCK)), True),
    ("sh -c chain past the walk's cap", here(_sh_c(13, "echo hi")), True),
    ("sh -c chain inside the cap reading the lock", here(_sh_c(4, "cat " + LOCK)), False),
    (
        "wrappers past the walk's cap writing the lock",
        here(_LW * 14 + "sed -i s/a/b/ " + LOCK),
        True,
    ),
    ("three wrappers reading the lock", here(_LW * 3 + "cat " + LOCK), False),
]


# Item #d38c83ad: a heredoc body that only names the lock is no write, and a python run reads its own stdin, not every heredoc of the command.
_BODY = "see " + LOCK + " and write_text it"
_PY_WRITE = "python3 - <<'PY'\nopen('" + LOCK + "', 'w').write('x')\nPY\n"
ARGUMENTS += [
    (
        "a cat heredoc whose body names the lock",
        here("cat > /tmp/x <<'EOF'\n" + _BODY + "\nEOF\n"),
        False,
    ),
    (
        "a cat heredoc naming the lock beside a python stdin program that prints",
        here("cat > /tmp/x <<'EOF'\n" + _BODY + "\nEOF\npython3 - <<'PY'\nprint(1)\nPY\n"),
        False,
    ),
    ("an echo naming the lock to a scratch file", here("echo see " + LOCK + " > /tmp/x"), False),
    ("a redirect into the lock (control)", here("echo {} > " + LOCK), True),
    ("tee into the lock (control)", here("echo x | tee " + LOCK), True),
    ("sed -i on the lock (control)", here("sed -i s/a/b/ " + LOCK), True),
    ("a python stdin program opening the lock for writing (control)", here(_PY_WRITE), True),
    (
        "that program beside a cat heredoc (control)",
        here("cat > /tmp/x <<'EOF'\nhi\nEOF\n" + _PY_WRITE),
        True,
    ),
]


# R20261223.4: a run of a script the tables do not list hands over one "unread" record per word, and each one read and walked the whole script again: 71 walks for the command of 2026-12-23T19:23:54Z, past the 20 s budget, so the command went through unjudged.
WALKED = "scripts/walked.py"
WALKED_CALLS = 8


def walk_failures():
    """Judge one command of WALKED_CALLS calls of a script by path and count the walks of the script's own text: at least one, or the count proves nothing, and at most one per call. The number of failures."""
    text = "print('walked')\n"
    (CHECKOUT / WALKED).write_text(text, encoding="utf-8")
    call = "./%s --add me 'a note' --lease 0123abcd +60 worker:a1 note" % WALKED
    cmd = " && ".join([call] * WALKED_CALLS)
    records = shellscan.write_records(cmd, str(CHECKOUT))
    words = sum(1 for r in records if r.how == "unread")
    walks = []
    real = shellscan.write_records

    def counting(source, *args, **kwargs):
        if source == text:
            walks.append(source)
        return real(source, *args, **kwargs)

    with mock.patch.object(shellscan, "write_records", counting):
        found = list(GUARD._findings(cmd, str(CHECKOUT), records))
    ok = words > WALKED_CALLS and 1 <= len(walks) <= WALKED_CALLS and not found
    print(
        "%s one script walk per run: %d run(s), %d word(s), %d walk(s), %d finding(s)"
        % ("PASS" if ok else "FAIL", WALKED_CALLS, words, len(walks), len(found))
    )
    return 0 if ok else 1


def main():
    _checkout()
    style = _edit_suite.Style(says="BLOCKED", width=58, rc=True)
    return _edit_suite.finish(
        _edit_suite.judge(
            "block_gate_contract_shell_write", EDIT_SUITE.SHELL + SCRIPTS + ARGUMENTS, style
        )
        + walk_failures()
    )


if __name__ == "__main__":
    sys.exit(main())
