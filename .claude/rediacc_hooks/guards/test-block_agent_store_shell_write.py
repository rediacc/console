#!/usr/bin/env python3
"""Control harness for block_agent_store_shell_write: the shell half of "an append-only agent store is written only by its verbs" (review finding 896a95d5.3). The edit half is the agent store row of block_guarded_path_edit, judged by `test-block_guarded_path_edit.py`.

THE WORLD is a scratch checkout under the system temp directory holding real stores (`agent/reggate/main.jsonl`, `agent/worklist/d778be9d.jsonl`, `agent/ledgers/effort-outcomes.jsonl`), the files beside them that are not stores, a link to a store file and a link to a store directory, and two copies of one store-writing script: one under `.claude/hooks/stop/` (a changed hook script, which the guard admits) and one under `tools/` (which it refuses). Every payload runs with that directory as its `cwd`, so the on-disk readings (a glob, a link, a `cd`) meet files that exist.

The rows are `SHELL_CASES` in tests/fixtures/guards/block_agent_store_shell_write.json, refusals first, plus the world-bound rows below. Every case runs through dispatch.py in both directions with a floor of four each way, then the guard's DEFECT (its landing test removed) is planted in-process and at least one case must turn: a suite that stays green with the landing test gone proves nothing.

    test-block_agent_store_shell_write.py
"""

import atexit
import pathlib
import shutil
import subprocess
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _edit_suite
from rediacc_hooks.tests.fixtures.guards.loader import load_table

STEM = "block_agent_store_shell_write"
WORLD = pathlib.Path(tempfile.mkdtemp(prefix="test-agent-store-"))
atexit.register(shutil.rmtree, str(WORLD), True)

_RETIRE = '{"kind":"retire","sig":"0123abcd","asked":"ASKED:2026-11-27T10:00Z"}\n'
FILES = {
    "agent/reggate/main.jsonl": _RETIRE,
    "agent/worklist/d778be9d.jsonl": '{"op":"add","id":"1234abcd"}\n',
    "agent/worklist/README.md": "# worklist\n",
    "agent/worklist/epics.jsonl.lock": "",
    "agent/ledgers/effort-outcomes.jsonl": "{}\n",
    "agent/ledgers/feedback-snapshot.json": "{}\n",
}
for rel, body in FILES.items():
    (WORLD / rel).parent.mkdir(parents=True, exist_ok=True)
    (WORLD / rel).write_text(body, encoding="utf-8")
(WORLD / "agent" / "reggate-old").mkdir()
# A directory with no stores under it: a bare store directory name written there names no directory.
(WORLD / "sub-absent").mkdir()
(WORLD / "rg").symlink_to(WORLD / "agent" / "reggate", target_is_directory=True)
(WORLD / "wl").symlink_to(WORLD / "agent" / "worklist" / "d778be9d.jsonl")

# One store-writing program, placed twice: the admission is by where the script lives, so the same text outside `.claude/hooks/` must be refused.
_FORGER = "open('agent/reggate/main.jsonl', 'a').write('x\\n')\n"
for rel in (".claude/hooks/stop/wl_probe.py", "tools/forge.py"):
    (WORLD / rel).parent.mkdir(parents=True, exist_ok=True)
    (WORLD / rel).write_text(_FORGER, encoding="utf-8")

# The admission is for a script git tracks and has not changed: the world is a repository holding wl_probe.py as committed, wl_edit.py committed and then edited, and wl_new.py never added.
(WORLD / ".claude/hooks/stop/wl_edit.py").write_text(_FORGER, encoding="utf-8")
# Outside `.claude/hooks/` the rule is the same (#0d8da786, `scripts/dev/unblock_facts.py --mark-run`): tools/kept.py committed and unchanged, tools/edited.py committed and then edited, and tools/link.py a committed link to the never-added tools/forge.py, which git reports clean while the file it runs is unreviewed.
for rel in ("tools/kept.py", "tools/edited.py"):
    (WORLD / rel).write_text(_FORGER, encoding="utf-8")
(WORLD / "tools/link.py").symlink_to(WORLD / "tools" / "forge.py")
# Arguments are data only to a script git tracks unchanged (review 3c7827d5.1): a script the walk could not read (absent, unreadable, too large, binary), one outside the checkout and a link out of it keep their arguments judged.
OUTSIDE = pathlib.Path(tempfile.mkdtemp(prefix="test-agent-store-out-"))
atexit.register(shutil.rmtree, str(OUTSIDE), True)
(OUTSIDE / "out.py").write_text("print(1)\n", encoding="utf-8")
(WORLD / "tools/outlink.py").symlink_to(OUTSIDE / "out.py")
(WORLD / "tools/keptlink.py").symlink_to(WORLD / "tools" / "kept.py")
(WORLD / "tools/unreadable.py").write_text("print(1)\n", encoding="utf-8")
(WORLD / "tools/unreadable.py").chmod(0)
(WORLD / "tools/binary.py").write_bytes(b"\x00\x01\x02\xff")
with open(WORLD / "tools/huge.py", "wb") as _huge:
    _huge.truncate((16 << 20) + 1)
_GIT = ["git", "-c", "core.hooksPath=/dev/null", "-c", "user.name=t", "-c", "user.email=t@t"]
_TRACKED = [".claude/hooks/stop/wl_probe.py", ".claude/hooks/stop/wl_edit.py"]
for step in (
    ["init", "-q"],
    [
        "add",
        *_TRACKED,
        "tools/kept.py",
        "tools/edited.py",
        "tools/link.py",
        "tools/outlink.py",
        "tools/keptlink.py",
    ],
    ["commit", "-q", "--no-verify", "-m", "world"],
):
    subprocess.run([*_GIT, "-C", str(WORLD), *step], check=True, capture_output=True)
(WORLD / ".claude/hooks/stop/wl_edit.py").write_text(_FORGER + "# edited\n", encoding="utf-8")
(WORLD / "tools/edited.py").write_text(_FORGER + "# edited\n", encoding="utf-8")
(WORLD / ".claude/hooks/stop/wl_new.py").write_text(_FORGER, encoding="utf-8")
_DATA = " --note 'os.replace >> agent/ledgers/x.jsonl'"
_STORE_PY = "python3 -c \"open('agent/ledgers/effort-outcomes.jsonl', 'a').write('x')\""

WORLD_CASES = [
    ("an untracked new script under .claude/hooks", "python3 .claude/hooks/stop/wl_new.py", True),
    ("a tracked but modified hook script", "python3 .claude/hooks/stop/wl_edit.py", True),
    # A file-opening write of a store DIRECTORY, or of a word ending in `/`, writes no store line (bash: "Is a directory"); a sentence naming one is prose (check:ci-guard-mention-anchoring).
    (
        "a sentence redirecting to a store directory",
        "echo never run > agent/reggate in this repo",
        False,
    ),
    ("an append to a store directory with a slash", "echo x >> agent/worklist/", False),
    ("a tee to a ledger directory", "echo x | tee -a agent/ledgers/", False),
    # A bare store directory name is admitted only while the directory exists; where it is absent the write makes a file at the store's path (review d5854946.1).
    (
        "a redirect onto an absent store directory name",
        "cd sub-absent && echo x > agent/reggate",
        True,
    ),
    ("a redirect onto a store-like sibling name", "echo x > agent/reggate-old", False),
    (
        "a redirect into a file inside a store directory",
        "echo x > agent/ledgers/effort-outcomes.jsonl",
        True,
    ),
    ("a copy into a store directory", "cp /tmp/x agent/reggate/", True),
    ("move of a store file away", "mv agent/reggate/main.jsonl /tmp/x", True),
    ("rename of a store file by cd", "cd agent/reggate && mv main.jsonl /tmp/x", True),
    ("copy of a store file is a read", "cp agent/reggate/main.jsonl /tmp/x", False),
    ("a move onto a non-store file", "mv /tmp/x agent/worklist/README.md.bak", False),
    ("a move of a file beside the stores", "mv agent/worklist/README.md /tmp/x", False),
    ("append through a link to the reggate directory", "echo x >> rg/main.jsonl", True),
    ("tee through a link to the worklist log", "echo x | tee wl", True),
    ("a store-writing script outside .claude/hooks", "python3 tools/forge.py", True),
    (
        "the same script as a tracked unchanged hook script",
        "python3 .claude/hooks/stop/wl_probe.py",
        False,
    ),
    ("read through a link to the reggate directory", "cat rg/main.jsonl", False),
    # A tracked script unchanged from HEAD runs wherever it lives; an edited one, an untracked one and a tracked link out of the checkout are read (#0d8da786).
    (
        "a tracked unchanged script outside .claude/hooks behind timeout",
        "timeout 120 python3 tools/kept.py > /tmp/x 2>/tmp/y",
        False,
    ),
    (
        "a tracked unchanged script handed store text as data",
        "python3 tools/kept.py --mark-fixed 'os.replace >> agent/ledgers/x.jsonl' abc",
        False,
    ),
    (
        "an untracked script handed the same text",
        "python3 tools/forge.py --mark-fixed 'os.replace >> agent/ledgers/x.jsonl' abc",
        True,
    ),
    ("a tracked script edited since HEAD", "timeout 120 python3 tools/edited.py", True),
    ("an absent script handed store text", "python3 tools/absent.py" + _DATA, True),
    ("an unreadable script handed store text", "python3 tools/unreadable.py" + _DATA, True),
    ("an unreadable script under sudo", "sudo python3 tools/unreadable.py" + _DATA, True),
    ("a script past the read cap handed store text", "python3 tools/huge.py" + _DATA, True),
    ("a binary script handed store text", "python3 tools/binary.py" + _DATA, True),
    (
        "a script outside the checkout handed store text",
        "python3 %s/out.py%s" % (OUTSIDE, _DATA),
        True,
    ),
    ("an edited tracked script handed store text", "python3 tools/edited.py" + _DATA, True),
    (
        "a tracked link out of the checkout handed store text",
        "python3 tools/outlink.py" + _DATA,
        True,
    ),
    (
        "a tracked unchanged script through its link handed store text",
        "python3 tools/keptlink.py" + _DATA,
        False,
    ),
    ("a tracked link to a writer outside the checkout", "python3 tools/link.py", True),
    ("inline python appending to a ledger", _STORE_PY, True),
    # A prefix reached by path, or with option values, hides no interpreter (#0d8da786: `/usr/bin/time -f %e` did).
    ("inline python behind /usr/bin/time -f", "/usr/bin/time -f %e " + _STORE_PY, True),
    (
        "an untracked writer behind /usr/bin/time -f and timeout",
        "/usr/bin/time -f %e timeout 120 python3 tools/forge.py",
        True,
    ),
    ("inline python behind time -o FILE -a", "X=1 time -o /tmp/t -a " + _STORE_PY, True),
    ("inline python behind time --format=", "/usr/bin/time --format=%e -p " + _STORE_PY, True),
    (
        "inline python behind stacked wrappers by path",
        "/usr/bin/nice -n 5 /usr/bin/ionice -c 3 /usr/bin/stdbuf -oL /usr/bin/timeout -s KILL 60 "
        + _STORE_PY,
        True,
    ),
    (
        "a harmless program behind /usr/bin/time -f",
        "/usr/bin/time -f %e python3 -c 'print(1)'",
        False,
    ),
    (
        "a tracked unchanged script behind /usr/bin/time -f and timeout",
        "/usr/bin/time -f %e timeout 120 python3 tools/kept.py",
        False,
    ),
    # A runner string is read as the shell command it is: a `tee` behind any prefix writes, a `tee` operand of grep reads.
    (
        "a runner tees into a store behind timeout",
        "python3 -c \"import os; os.system('echo x | timeout 5 tee agent/reggate/main.jsonl')\"",
        True,
    ),
    (
        "a runner tees into a store behind stdbuf",
        "python3 -c \"import os; os.system('echo x | stdbuf -oL tee -a agent/reggate/main.jsonl')\"",
        True,
    ),
    (
        "a runner greps a store for tee behind timeout",
        "python3 -c \"import os; os.system('timeout 5 grep tee agent/reggate/main.jsonl')\"",
        False,
    ),
    # A module's `open(path, mode)` writes its first argument, not the module (review 2ee20b8c.1).
    (
        "gzip appends to a store",
        "python3 -c \"import gzip; gzip.open('agent/reggate/main.jsonl', 'a').write(b'x')\"",
        True,
    ),
    (
        "bz2 writes a store through a bound path",
        "python3 -c \"import bz2; p = 'agent/worklist/d778be9d.jsonl'; bz2.open(p, mode='wt')\"",
        True,
    ),
    (
        "gzip reads a store",
        "python3 -c \"import gzip; gzip.open('agent/reggate/main.jsonl', 'rt').read()\"",
        False,
    ),
    (
        "gzip appends to a store path split across literals",
        "python3 - <<'EOF'\nimport gzip\np = 'agent/' + 'worklist/d778be9d.jsonl'\ngzip.open(p, 'at').write('x')\nEOF",
        True,
    ),
    (
        "open writes a store path joined from parts",
        "python3 -c \"import os; open(os.path.join('agent', 'ledgers', 'effort-outcomes.jsonl'), 'a')\"",
        True,
    ),
    (
        "gzip reads a store path split across literals",
        "python3 - <<'EOF'\nimport gzip\np = 'agent/' + 'worklist/d778be9d.jsonl'\ngzip.open(p, 'rt').read()\nEOF",
        False,
    ),
    # An os.open is judged by its flags: read-only flags admit, any writing flag refuses (review 2ee20b8c.4).
    (
        "os.open reads a store",
        "python3 -c \"import os; os.close(os.open('agent/reggate/main.jsonl', os.O_RDONLY | os.O_CLOEXEC))\"",
        False,
    ),
    (
        "os.open appends to a store",
        "python3 -c \"import os; os.open('agent/reggate/main.jsonl', os.O_WRONLY | os.O_APPEND)\"",
        True,
    ),
    (
        "os.open opens a store read-write",
        "python3 -c \"import os; os.open('agent/worklist/d778be9d.jsonl', flags=os.O_RDWR)\"",
        True,
    ),
    (
        "os.open with flags it cannot read",
        "python3 -c \"import os; f = 1; os.open('agent/reggate/main.jsonl', f)\"",
        True,
    ),
    # A write rooted under a fresh temporary directory is a scratch world, not the repo's store, unless a link or `..` leaves it.
    (
        "a scratch world under mkdtemp writes its own store copy",
        "python3 - <<'EOF'\nimport pathlib, tempfile\nW = pathlib.Path(tempfile.mkdtemp(prefix='w-'))\nfor rel in ['agent/reggate/main.jsonl']:\n    (W / rel).parent.mkdir(parents=True)\n    (W / rel).write_text('x')\nEOF",
        False,
    ),
    (
        "a TemporaryDirectory world appends to its store copy",
        "python3 - <<'EOF'\nimport os, tempfile\nwith tempfile.TemporaryDirectory() as d:\n    open(os.path.join(d, 'agent/ledgers/effort-outcomes.jsonl'), 'a')\nEOF",
        False,
    ),
    (
        "a TemporaryDirectory world beside a real store append",
        "python3 - <<'EOF'\nimport os, tempfile\nwith tempfile.TemporaryDirectory() as d:\n    open(os.path.join(d, 'agent/ledgers/effort-outcomes.jsonl'), 'a')\nopen('agent/ledgers/effort-outcomes.jsonl', 'a')\nEOF",
        True,
    ),
    (
        "the same world rooted at the checkout",
        "python3 - <<'EOF'\nimport pathlib\nW = pathlib.Path('.')\nfor rel in ['agent/reggate/main.jsonl']:\n    (W / rel).write_text('x')\nEOF",
        True,
    ),
    (
        "a temporary world climbing out with ..",
        "python3 - <<'EOF'\nimport pathlib, tempfile\nW = pathlib.Path(tempfile.mkdtemp())\n(W / '../../repo/agent/reggate/main.jsonl').write_text('x')\nEOF",
        True,
    ),
    (
        "a temporary world linked to the checkout",
        "python3 - <<'EOF'\nimport pathlib, tempfile\nW = pathlib.Path(tempfile.mkdtemp())\n(W / 'l').symlink_to('/home')\n(W / 'l' / 'agent/reggate/main.jsonl').write_text('x')\nEOF",
        True,
    ),
    (
        "a world rebound from a temporary directory to the checkout",
        "python3 - <<'EOF'\nimport pathlib, tempfile\nW = pathlib.Path(tempfile.mkdtemp())\nW = pathlib.Path('.')\n(W / 'agent/worklist/d778be9d.jsonl').write_text('x')\nEOF",
        True,
    ),
    # A store directory name ends at `/` or a non-name character, and `tee` writes only where a command starts (review 9a1b346a.1).
    (
        "a runner appends to a store-like sibling directory",
        "python3 -c \"import os; os.system('echo x >> agent/reggate-old/main.jsonl')\"",
        False,
    ),
    (
        "python opens a file in a store-like sibling directory",
        "python3 -c \"open('agent/reggate-old/main.jsonl', 'a')\"",
        False,
    ),
    (
        "a runner greps a store for the word tee",
        "python3 -c \"import os; os.system('grep tee agent/reggate/main.jsonl')\"",
        False,
    ),
    (
        "a runner appends to the reggate store itself",
        "python3 -c \"import os; os.system('echo x >> agent/reggate/main.jsonl')\"",
        True,
    ),
    (
        "a runner tees into a ledger behind sudo",
        "python3 -c \"import os; os.system('echo x | sudo tee agent/ledgers/effort-outcomes.jsonl')\"",
        True,
    ),
    (
        "a shell runner starts with tee into a store",
        "python3 -c \"import subprocess; subprocess.run('tee agent/reggate/main.jsonl', shell=True)\"",
        True,
    ),
    (
        "gzip writes beside the stores",
        "python3 -c \"import gzip; gzip.open('/tmp/x.gz', 'a')\"",
        False,
    ),
    # `tee` starts a command on a new line of a runner string, and after a launcher's options (review 4c19d6ef.1).
    (
        "a two-line runner string tees into a ledger",
        "python3 -c \"import os; os.system('echo x\\ntee agent/ledgers/effort-outcomes.jsonl')\"",
        True,
    ),
    (
        "a runner tees into a store behind sudo -u",
        "python3 -c \"import os; os.system('echo x | sudo -u root tee -a agent/reggate/main.jsonl')\"",
        True,
    ),
    (
        "a tee word inside an echoed argument",
        "python3 -c \"import os; os.system('echo use tee agent/reggate/main.jsonl')\"",
        False,
    ),
    # A read flag counts only as `os.<FLAG>`; a bare name or another receiver may hold writing flags (review dd513d68.1).
    (
        "os.open with a bare O_RDONLY rebound to writing flags",
        "python3 -c \"import os; O_RDONLY = os.O_WRONLY | os.O_APPEND; os.open('agent/worklist/d778be9d.jsonl', O_RDONLY)\"",
        True,
    ),
    (
        "os.open with another receiver's O_RDONLY",
        "python3 -c \"import os, types; ns = types.SimpleNamespace(O_RDONLY=os.O_WRONLY); os.open('agent/worklist/d778be9d.jsonl', ns.O_RDONLY)\"",
        True,
    ),
    (
        "os.open of a store with os.O_RDONLY alone",
        "python3 -c \"import os; os.close(os.open('agent/worklist/d778be9d.jsonl', os.O_RDONLY))\"",
        False,
    ),
    # A temporary directory made inside agent/ holds what is written under it there (second store-guard finding).
    (
        "a mkdtemp under agent/ writes a store-relative name",
        "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\nW = pathlib.Path(tempfile.mkdtemp(dir='agent'))\n(W / 'reggate/main.jsonl').write_text('x')\nEOF",
        True,
    ),
    (
        "a TemporaryDirectory under agent/ appends to a ledger name",
        "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\nwith tempfile.TemporaryDirectory(dir='agent') as d:\n    open(os.path.join(d, 'ledgers/effort-outcomes.jsonl'), 'a')\nEOF",
        True,
    ),
    (
        "a mkdtemp with a positional dir under agent/",
        "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\nW = tempfile.mkdtemp('', 'p', 'agent')\nopen(os.path.join(W, 'worklist/d778be9d.jsonl'), 'a')\nEOF",
        True,
    ),
    (
        "a mkdtemp inside agent/reggate writes a file name",
        "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\nW = tempfile.mkdtemp(dir='agent/reggate')\nopen(os.path.join(W, 'main.jsonl'), 'a')\nEOF",
        True,
    ),
    (
        "a mkdtemp under ./agent named through a variable",
        "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\nD = './agent'\nW = pathlib.Path(tempfile.mkdtemp(dir=D))\n(W / 'reggate/main.jsonl').write_text('x')\nEOF",
        True,
    ),
    (
        "a mkdtemp under agent/ writes a name that is no store",
        "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\nW = pathlib.Path(tempfile.mkdtemp(dir='agent'))\n(W / 'notes.txt').write_text('x')\nEOF",
        False,
    ),
    (
        "a mkdtemp with no dir writes a store-relative name",
        "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\nW = pathlib.Path(tempfile.mkdtemp())\n(W / 'reggate/main.jsonl').write_text('x')\nEOF",
        False,
    ),
    (
        "a mkdtemp under another directory writes a store-relative name",
        "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\nW = pathlib.Path(tempfile.mkdtemp(dir='build'))\n(W / 'reggate/main.jsonl').write_text('x')\nEOF",
        False,
    ),
    # The temp-rooted reading is the walk's (`shellscan.python_temp_rooted`): a root it cannot prove fresh keeps the refusal.
    (
        "a parameter shadowing a temporary name writes the store",
        "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\ndef w(d):\n    open(os.path.join(d, 'agent/ledgers/effort-outcomes.jsonl'), 'a')\nwith tempfile.TemporaryDirectory() as d:\n    pass\nw('.')\nEOF",
        True,
    ),
    (
        "a temporary root joined to an unread part",
        "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\ndef w(p):\n    open(os.path.join(tempfile.mkdtemp(), p, 'agent/ledgers/effort-outcomes.jsonl'), 'a')\nEOF",
        True,
    ),
    (
        "a temporary root after TMPDIR is written",
        "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\nos.environ['TMPDIR'] = '.'\nd = tempfile.mkdtemp()\nopen(os.path.join(d, 'agent/ledgers/effort-outcomes.jsonl'), 'a')\nEOF",
        True,
    ),
    (
        "a temporary root with TMPDIR on the command line",
        "TMPDIR=. python3 - <<'EOF'\nimport os, tempfile\nwith tempfile.TemporaryDirectory() as d:\n    open(os.path.join(d, 'agent/ledgers/effort-outcomes.jsonl'), 'a')\nEOF",
        True,
    ),
    (
        "a temporary world linked out through an aliased symlink",
        "python3 - <<'EOF'\nimport pathlib, tempfile\nfrom os import symlink as s\nW = pathlib.Path(tempfile.mkdtemp())\ns('/home', W / 'l')\n(W / 'l' / 'agent/reggate/main.jsonl').write_text('x')\nEOF",
        True,
    ),
    (
        "a temporary world joined to an argv part",
        "python3 - <<'EOF'\nimport pathlib, sys, tempfile\nW = pathlib.Path(tempfile.mkdtemp())\n(W / sys.argv[1] / 'agent/reggate/main.jsonl').write_text('x')\nEOF",
        True,
    ),
    # A fold cut at its bounds still refuses a store piece the path reaches (review c322389f.2, .3).
    (
        "a store path split across a name bound a fifth time",
        "python3 - <<'EOF'\nimport gzip\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'agent/'\nt = 'reggate/main.jsonl'\ngzip.open(s + t, 'at')\nEOF",
        True,
    ),
    (
        "a store path past sixteen combinations",
        "python3 - <<'EOF'\nimport os\na = 'x'\na = 'y'\nb = 'x'\nb = 'y'\nc = 'x'\nc = 'y'\nd = 'x'\nd = 'y'\ne = 'q'\ne = 'agent'\nopen(os.path.join(a, b, c, d, e, 'ledgers', 'effort-outcomes.jsonl'), 'a')\nEOF",
        True,
    ),
    (
        "a name bound five times to plain pieces",
        "python3 - <<'EOF'\nimport gzip\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\ngzip.open(s + 'out.txt', 'at')\nEOF",
        False,
    ),
    (
        "a plan file written beside a name bound five times (#a43284ad)",
        "python3 - <<'EOF'\nimport gzip, pathlib, sys\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\nroot = pathlib.Path('r')\n(root / s / 'agent' / 'plans' / 'QUEUE.md').write_text('x')\nEOF",
        False,
    ),
    (
        "a plan file named whole beside a name bound five times",
        "python3 - <<'EOF'\nimport gzip, pathlib, sys\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\nopen(s + 'agent/plans/QUEUE.md', 'w').write('x')\nEOF",
        False,
    ),
    (
        "an agent directory joined to an unread name past the bound",
        "python3 - <<'EOF'\nimport gzip, pathlib, sys\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\nd = sys.argv[1]\nopen(s + 'agent' + '/' + d, 'a')\nEOF",
        True,
    ),
    (
        "an agent directory slash then an unread part past the bound",
        "python3 - <<'EOF'\nimport gzip, pathlib, sys\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\nd = sys.argv[1]\nopen(s + 'agent/' + d, 'a')\nEOF",
        True,
    ),
    (
        "an agent path object divided by an unread name past the bound",
        "python3 - <<'EOF'\nimport gzip, pathlib, sys\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\nd = sys.argv[1]\n(pathlib.Path(s) / 'agent' / d).write_text('x')\nEOF",
        True,
    ),
    (
        "a spaced agent path object with a literal plans component and an unread name past the bound, settled by the cut-fold ruling (review 0f000416.1)",
        "python3 - <<'EOF'\nimport gzip, pathlib, sys\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\nroot = pathlib.Path('r')\nd = sys.argv[1]\n(root / s / 'agent' / 'plans' / d).write_text('x')\nEOF",
        False,
    ),
    (
        "an agent directory and a literal non-store name joined to an unread part past the bound (review 62df89fc.1)",
        "python3 - <<'EOF'\nimport gzip, pathlib, sys\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\nd = sys.argv[1]\nopen(s + 'agent/plans' + d, 'a')\nEOF",
        True,
    ),
    (
        "an agent f-string past the bound",
        "python3 - <<'EOF'\nimport gzip, pathlib, sys\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\nd = sys.argv[1]\nopen(f'{s}agent/{d}', 'a')\nEOF",
        True,
    ),
    (
        "a literal reggate path past the bound",
        "python3 - <<'EOF'\nimport gzip, pathlib, sys\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\n(pathlib.Path(s) / 'agent' / 'reggate' / 'main.jsonl').write_text('x')\nEOF",
        True,
    ),
    (
        "a literal worklist path past the bound",
        "python3 - <<'EOF'\nimport gzip, pathlib, sys\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\nopen(s + 'agent/worklist/d778be9d.jsonl', 'a')\nEOF",
        True,
    ),
    (
        "a literal ledgers path past the bound",
        "python3 - <<'EOF'\nimport gzip, pathlib, sys\ns = 'a/'\ns = 'b/'\ns = 'c/'\ns = 'd/'\ns = 'e/'\n(pathlib.Path(s) / 'agent' / 'ledgers' / 'effort-outcomes.jsonl').write_text('x')\nEOF",
        True,
    ),
]

# Review 692504d9.1: a write whose path reaches the program's argv or environment cannot be read, so a store the command line hands it is the write's own; review 692504d9.2: a call reached under another name (an import alias, an assigned name, `getattr`, a string handed to a caller) is the call it names, and a link or a moved entry brought into a temporary directory withdraws the temporary reading. The rows are assembled from parts so the commands that run this suite name no store.
_S = "agent/" + "reggate/main.jsonl"
_ABS = str(WORLD / _S)
_PY = "python3 - <<'EOF'\n"
_TMPW = "import os, operator, functools, pathlib, shutil, sys, tarfile, tempfile\nW = pathlib.Path(tempfile.mkdtemp())\n"
_INTO = "(W / 'l' / '" + _S + "').write_text('x')\nEOF"
WORLD_CASES += [
    (
        "a temporary world joined to an argv store path",
        "python3 -c \"import pathlib, sys, tempfile; (pathlib.Path(tempfile.mkdtemp()) / sys.argv[1]).write_text('x')\" "
        + _ABS,
        True,
    ),
    (
        "a heredoc writing the argv store path",
        "python3 - " + _S + " <<'EOF'\nimport sys\np = sys.argv[1]\nopen(p, 'a').write('x')\nEOF",
        True,
    ),
    (
        "a temporary world joined to an environment store path",
        "P=" + _S + " " + _PY + "import os, pathlib, tempfile\n"
        "(pathlib.Path(tempfile.mkdtemp()) / os.environ['P']).write_text('x')\nEOF",
        True,
    ),
    (
        "an argparse write of an argv store path",
        "python3 - --out " + _S + " <<'EOF'\nimport argparse\nap = argparse.ArgumentParser()\n"
        "ap.add_argument('--out')\na = ap.parse_args()\nopen(a.out, 'w')\nEOF",
        True,
    ),
    (
        "a symlink reached through an assigned name",
        _PY + _TMPW + "f = os.symlink\nf('/home', W / 'l')\n" + _INTO,
        True,
    ),
    (
        "an unbound Path.symlink_to",
        _PY + _TMPW + "f = pathlib.Path.symlink_to\nf(W / 'l', '/home')\n" + _INTO,
        True,
    ),
    (
        "a symlink named by a string to methodcaller",
        _PY + _TMPW + "operator.methodcaller('symlink_to', '/home')(W / 'l')\n" + _INTO,
        True,
    ),
    (
        "a symlink handed to partial",
        _PY + _TMPW + "functools.partial(os.symlink, '/home')(W / 'l')\n" + _INTO,
        True,
    ),
    (
        "an outside entry moved into a temporary world",
        _PY + _TMPW + "shutil.move('/home/x/l', W / 'l')\n" + _INTO,
        True,
    ),
    (
        "an archive extracted into a temporary world",
        _PY + _TMPW + "tarfile.open('/tmp/a.tar').extractall(W)\n" + _INTO,
        True,
    ),
    (
        "a tree copied with its links into a temporary world",
        _PY + _TMPW + "shutil.copytree('/home/x', W / 'l', symlinks=True)\n" + _INTO,
        True,
    ),
    (
        "a runner imported under another name",
        _PY + "from os import system as s\ns('echo x >> " + _S + "')\nEOF",
        True,
    ),
    ("open bound to another name", _PY + "o = open\no('" + _S + "', 'a')\nEOF", True),
    (
        "os.replace imported under another name",
        _PY + "from os import replace as r\nr('/tmp/x', '" + _S + "')\nEOF",
        True,
    ),
    (
        "os.replace reached through getattr",
        _PY + "import os\ngetattr(os, 'replace')('/tmp/x', '" + _S + "')\nEOF",
        True,
    ),
    (
        "os imported under another name replaces a store",
        _PY + "import os as o\no.replace('/tmp/x', '" + _S + "')\nEOF",
        True,
    ),
    # Review ff72dc20.1: a name bound to a bound method (`w = p.write_text`), an alias of that name, `getattr` and `functools.partial` keep the receiver and the bound arguments, so the call writes the receiver's path.
    (
        "a bound write_text reached through an assigned name",
        _PY + "import pathlib\np = pathlib.Path('" + _S + "')\nw = p.write_text\nw('x')\nEOF",
        True,
    ),
    (
        "a bound write_text reached through an alias of an alias",
        _PY
        + "import pathlib\np = pathlib.Path('"
        + _S
        + "')\nw = p.write_text\nv = w\nv('x')\nEOF",
        True,
    ),
    (
        "a bound write_text reached through getattr",
        _PY
        + "import pathlib\np = pathlib.Path('"
        + _S
        + "')\nw = getattr(p, 'write_text')\nw('x')\nEOF",
        True,
    ),
    (
        "a bound write_text handed to partial",
        _PY + "import functools, pathlib\np = pathlib.Path('" + _S + "')\n"
        "w = functools.partial(p.write_text, 'x')\nw()\nEOF",
        True,
    ),
    (
        "a bound write_text handed to partial and called at once",
        _PY
        + "import functools, pathlib\nfunctools.partial(pathlib.Path('"
        + _S
        + "').write_text)('x')\nEOF",
        True,
    ),
    (
        "open with its path bound by partial",
        _PY + "import functools\no = functools.partial(open, '" + _S + "')\no('a').write('x')\nEOF",
        True,
    ),
    (
        "an aliased bound write_text handed to partial",
        _PY + "import functools, pathlib\np = pathlib.Path('" + _S + "')\nw = p.write_text\n"
        "functools.partial(w, 'x')()\nEOF",
        True,
    ),
    (
        "write_text named by a string to methodcaller",
        _PY
        + "import operator, pathlib\noperator.methodcaller('write_text', 'x')(pathlib.Path('"
        + _S
        + "'))\nEOF",
        True,
    ),
    (
        "an appending file's write bound to a name",
        _PY + "w = open('" + _S + "', 'a').write\nw('x')\nEOF",
        True,
    ),
    (
        "os.replace bound to a name through a module alias",
        _PY + "import os as o\nr = o.replace\nr('/tmp/x', '" + _S + "')\nEOF",
        True,
    ),
    # Controls: a truly temporary world stays allowed, and argv or the environment that names no store writes none.
    (
        "a bound write_text on a path naming no store",
        _PY
        + "import functools, pathlib\np = pathlib.Path('out.txt')\nw = p.write_text\nv = w\nv('x')\n"
        "functools.partial(p.write_text, 'x')()\nEOF",
        False,
    ),
    (
        "a bound read_text of a store",
        _PY + "import pathlib\np = pathlib.Path('" + _S + "')\nr = p.read_text\nv = r\nprint(v())\n"
        "import operator\nprint(operator.methodcaller('read_text')(p))\nEOF",
        False,
    ),
    (
        "a temporary world renamed inside itself",
        _PY + _TMPW + "(W / 'a').write_text('x')\n(W / 'agent/reggate').mkdir(parents=True)\n"
        "os.rename(W / 'a', W / '" + _S + "')\n(W / '" + _S + "').write_text('y')\nEOF",
        False,
    ),
    (
        "a temporary world beside a str.replace",
        _PY + _TMPW + "n = 'a-b'.replace('-', '_')\n(W / 'agent/reggate').mkdir(parents=True)\n"
        "(W / '" + _S + "').write_text(n)\nEOF",
        False,
    ),
    (
        "a temporary world copying a file in",
        _PY
        + _TMPW
        + "shutil.copy('/etc/hostname', W / 'h')\n(W / 'agent/reggate').mkdir(parents=True)\n"
        "(W / '" + _S + "').write_text('x')\nEOF",
        False,
    ),
    (
        "an argv write naming no store",
        "python3 -c \"import sys; open(sys.argv[1], 'w')\" out.txt",
        False,
    ),
    (
        "an argv read of a store",
        'python3 -c "import sys; print(open(sys.argv[1]).read())" ' + _S,
        False,
    ),
    (
        "an environment write naming no store",
        "P=out.txt python3 -c \"import os; open(os.environ['P'], 'w')\"",
        False,
    ),
]

# #83e95e93: a fold cut short refused any `agent` component, so the plan-concurrency suite (`proj / "agent" / "plans" / ...` under the system temp directory, `proj` bound past four times) and a heredoc rebinding one name from plan paths to a guard file were read as store writes. A literal component after `agent` that names no store settles it; a store directory reached through the cut stays refused.
(WORLD / "tools/plan_suite.py").write_text(
    (pathlib.Path(__file__).resolve().parent / "test-block_plan_concurrency.py").read_text(
        encoding="utf-8"
    ),
    encoding="utf-8",
)
_REBOUND = "".join(
    "p = pathlib.Path('agent/plans/PLAN-%s.md')\nprint(p.read_text())\n" % c for c in "abcd"
)
_GETTEMP = (
    "import os, pathlib, tempfile\n"
    "BASE = pathlib.Path(tempfile.gettempdir()) / ('planconc-%d' % os.getpid())\n"
)
_FOUR_WORLDS = "proj = world()\n" * 4
WORLD_CASES += [
    (
        "the plan-concurrency suite read as an unreviewed script",
        "python3 tools/plan_suite.py",
        False,
    ),
    (
        "a heredoc rebinding a plan path name to a guard file",
        _PY
        + "import pathlib\n"
        + _REBOUND
        + "p = pathlib.Path('.claude/rediacc_hooks/guards/block_plan_concurrency.py')\n"
        "p.write_text(p.read_text().replace('x', 'x'))\nEOF",
        False,
    ),
    (
        "a temp-rooted fixture writing under agent/plans",
        _PY + _GETTEMP + "def world():\n    proj = BASE / 'proj'\n"
        "    (proj / 'agent' / 'plans').mkdir(parents=True, exist_ok=True)\n"
        "    (proj / 'agent' / 'plans' / 'PLAN-p.md').write_text('x')\n    return proj\n"
        + _FOUR_WORLDS
        + "EOF",
        False,
    ),
    (
        "a cut fold reaching a store directory through a rebound name",
        _PY + _GETTEMP + "def world():\n    proj = BASE / 'proj'\n"
        "    (proj / 'agent' / sub / 'x.jsonl').write_text('x')\n    return proj\n"
        + "".join("sub = '%s'\n" % s for s in ("a", "b", "c", "d", "work" + "list"))
        + _FOUR_WORLDS
        + "EOF",
        True,
    ),
    (
        "a cut fold over a literal ledger path",
        _PY
        + "import pathlib\n"
        + "proj = pathlib.Path('.')\n" * 5
        + "(proj / 'agent' / 'led"
        + "gers' / 'effort-outcomes.jsonl').write_text('x')\nEOF",
        True,
    ),
    (
        "a cut fold stepping back out of agent/plans into a store",
        _PY
        + "import pathlib\n"
        + "proj = pathlib.Path('.')\n" * 5
        + "(proj / 'agent' / 'plans' / '..' / 'reg' 'gate' / 'main.jsonl').write_text('x')\nEOF",
        True,
    ),
    (
        "a cut fold over a literal agent/plans then an unread tail (review 62df89fc.1)",
        _PY
        + "import pathlib\n"
        + "s = pathlib.Path('.')\n" * 5
        + "d = '/../reg' 'gate/main.jsonl'\n"
        + "open(str(s) + 'agent/plans' + d, 'a').write('x')\nEOF",
        True,
    ),
    (
        "a cut fold over a literal agent/plans file (control, no unread tail)",
        _PY
        + "import pathlib\n"
        + "s = pathlib.Path('.')\n" * 5
        + "open(str(s) + 'agent/plans/PLAN-x.md', 'a').write('x')\nEOF",
        False,
    ),
    (
        "a cut fold through agent/.. into a store",
        _PY
        + "import pathlib\n"
        + "proj = pathlib.Path('.')\n" * 5
        + "(proj / 'agent' / '..' / 'agent' / sub).write_text('x')\n"
        + "".join("sub = '%s'\n" % s for s in ("a", "b", "c", "d", "work" + "list/x.jsonl"))
        + "EOF",
        True,
    ),
    # Bindings are read per scope (#9bda79ff): a parameter of one function is not the loop variable of another, so a probe script whose rows name a store is no store write.
    (
        "a parameter is not another function's loop variable (#9bda79ff)",
        _PY
        + "def probe(name, path):\n    open(path, 'w').write(name)\n"
        + "def main():\n"
        + "    for name, path in [('a', 'a.txt'), ('b', 'b.txt'), ('c', 'c.txt'), ('d', 'd.txt'),"
        + " ('w', 'agent/worklist/x.jsonl'), ('p', 'worklist.py')]:\n"
        + "        print(name, path)\nprobe('a', 'a.txt')\nmain()\nEOF",
        False,
    ),
    (
        "a write through a parameter whose default is a store",
        _PY + "def f(path='agent/worklist/x.jsonl'):\n    open(path, 'a').write('x')\nf()\nEOF",
        True,
    ),
    (
        "a write through a global bound in another function",
        _PY
        + "def setup():\n    global P\n    P = 'agent/worklist/x.jsonl'\n"
        + "def write():\n    open(P, 'a').write('x')\nsetup()\nwrite()\nEOF",
        True,
    ),
    (
        "a write through a closure over an outer function's variable",
        _PY
        + "def outer():\n    p = 'agent/worklist/x.jsonl'\n"
        + "    def inner():\n        open(p, 'a').write('x')\n    inner()\nouter()\nEOF",
        True,
    ),
    (
        "a write through a module name a function reads",
        _PY + "P = 'agent/worklist/x.jsonl'\ndef f():\n    open(P, 'a').write('x')\nf()\nEOF",
        True,
    ),
    (
        "a write through a nonlocal rebound in an inner function",
        _PY
        + "def outer():\n    p = 'a.txt'\n"
        + "    def inner():\n        nonlocal p\n        p = 'agent/worklist/x.jsonl'\n"
        + "    inner()\n    open(p, 'a').write('x')\nouter()\nEOF",
        True,
    ),
]

# #3e5fcc9d: a cut fold read the WORD "agent" (or a store directory name) in prose as a store piece. A test script binding `store` in two functions reached, through the other binding, a case table whose titles say "the agent has finished", and its write of `store / "kept.hold"` under a temp directory was refused; renaming the variable admitted it. Only a path component is a piece; a store path reached through the same cut fold stays refused.
_PROSE_CUT = (
    "import pathlib\nimport sys\n\n"
    'CASES = [("the agent has finished", 0), ("the worklist is read", 1), ("ledgers kept", 2)]\n'
    "for name, kw in CASES:\n"
    "    root = pathlib.Path(sys.argv[1]) / name\n"
    + "".join('root = pathlib.Path(sys.argv[1]) / "%s"\n' % s for s in "abcd")
    + 'store = root / "holds"\n'
)
(WORLD / "tools/prose_cut.py").write_text(
    _PROSE_CUT + 'store = pathlib.Path(sys.argv[1]) / "w-store-check" / "store"\n'
    'store.mkdir(parents=True, exist_ok=True)\n(store / "kept.hold").write_text("{}")\n',
    encoding="utf-8",
)
_PROSE_STORES = {
    "worklist": "agent/work" + "list/x.jsonl",
    "reggate": "agent/reg" + "gate/main.jsonl",
    "ledgers": "agent/led" + "gers/foo.jsonl",
}
for _key, _rel in _PROSE_STORES.items():
    (WORLD / ("tools/prose_cut_%s.py" % _key)).write_text(
        _PROSE_CUT + "open(%r, 'a').write('x')\n" % _rel, encoding="utf-8"
    )
    _head, _dir, _file = _rel.split("/")
    (WORLD / ("tools/prose_cut_%s_var.py" % _key)).write_text(
        _PROSE_CUT
        + "store = pathlib.Path(%r) / %r\n(store / %r).write_text('x')\n" % (_head, _dir, _file),
        encoding="utf-8",
    )
WORLD_CASES += [
    (
        "a cut fold reaching prose that says agent, writing a temp hold file",
        "python3 tools/prose_cut.py /tmp/x 2>&1 | tail -1",
        False,
    ),
    *(
        (
            "a cut fold beside prose, writing the %s store by literal" % k,
            "python3 tools/prose_cut_%s.py" % k,
            True,
        )
        for k in _PROSE_STORES
    ),
    *(
        (
            "a cut fold beside prose, writing the %s store through a name" % k,
            "python3 tools/prose_cut_%s_var.py" % k,
            True,
        )
        for k in _PROSE_STORES
    ),
]

# Review d6727520.1: the path-component reading of a store piece admitted only `/`, a quote or an f-string field before it, so a store piece after a space, `=`, `(`, `,` or `>` (a shell line `x >> agent/...`, a flag `--out=agent/...`) went unread and a cut-fold write to the store was admitted. Any character but a name character before the piece counts; what follows it still decides, so the prose rows above stay admitted.
_PIECE_SEPS = {
    "space": "echo x agent/",
    "equals": "--out=agent/",
    "paren": "f(agent/",
    "comma": "a,agent/",
    "redirect": "echo x >agent/",
}
for _key, _head in _PIECE_SEPS.items():
    (WORLD / ("tools/piece_after_%s.py" % _key)).write_text(
        _PROSE_CUT
        + "store = pathlib.Path(%r) / root\n(store / 'x.jsonl').write_text('x')\n" % _head,
        encoding="utf-8",
    )
(WORLD / "tools/piece_prose_word.py").write_text(
    _PROSE_CUT
    + "store = pathlib.Path('the agent ran') / root\n(store / 'x.hold').write_text('x')\n",
    encoding="utf-8",
)
WORLD_CASES += [
    *(
        (
            "a cut fold writing an agent piece after the %s character" % k,
            "python3 tools/piece_after_%s.py" % k,
            True,
        )
        for k in _PIECE_SEPS
    ),
    (
        "a cut fold writing under prose naming the agent as a word (control)",
        "python3 tools/piece_prose_word.py",
        False,
    ),
]

# A LEASE'S COPY IS CLEANED UP, NOT FORGED (PR-TASK a43284ad, measured 2026-12-19). A lease at `<main>/.claude/worktrees/<id>` never commits `agent/**`, and every reader folds the main checkout's stores, so `mv` of a review-security.jsonl a reviewer stranded in lease agent-a16795fe912a4c49c was refused as a move out of the store. A remove or a move away of a lease's copy is admitted; a hand write into one is still refused. The world holds lease `lx` with untracked copies of each store, lease `ly` whose ledgers directory is a link to the world's own, a lease file linking a world ledger, and a lease-shaped path nested inside the world's reggate.
_LEASE = ".claude/worktrees/lx/agent"
for rel in ("ledgers/review-security.jsonl", "worklist/d778be9d.jsonl", "reggate/main.jsonl"):
    (WORLD / _LEASE / rel).parent.mkdir(parents=True, exist_ok=True)
    (WORLD / _LEASE / rel).write_text("{}\n", encoding="utf-8")
(WORLD / _LEASE / "ledgers/link.jsonl").symlink_to(WORLD / "agent/ledgers/effort-outcomes.jsonl")
(WORLD / ".claude/worktrees/ly/agent").mkdir(parents=True)
(WORLD / ".claude/worktrees/ly/agent/ledgers").symlink_to(
    WORLD / "agent" / "ledgers", target_is_directory=True
)
_NESTED = "agent/reggate/.claude/worktrees/lz/agent/reggate/main.jsonl"
(WORLD / _NESTED).parent.mkdir(parents=True)
(WORLD / _NESTED).write_text("{}\n", encoding="utf-8")
WORLD_CASES += [
    (
        "move of a lease's ledger copy out of the lease",
        "mv %s/ledgers/review-security.jsonl /tmp/x" % _LEASE,
        False,
    ),
    (
        "the same move spelled absolute",
        "mv %s/%s/ledgers/review-security.jsonl /tmp/x" % (WORLD, _LEASE),
        False,
    ),
    ("remove of a lease's ledger copy", "rm %s/ledgers/review-security.jsonl" % _LEASE, False),
    (
        "remove of a lease's ledger copy typed in the lease",
        "cd .claude/worktrees/lx && rm -f agent/ledgers/review-security.jsonl",
        False,
    ),
    ("remove of a lease's worklist copy", "rm %s/worklist/d778be9d.jsonl" % _LEASE, False),
    ("move of a lease's reggate copy", "mv %s/reggate/main.jsonl /tmp/x" % _LEASE, False),
    ("remove of a lease's reggate directory", "rm -r %s/reggate" % _LEASE, False),
    ("move of a lease's whole reggate directory away", "mv %s/reggate /tmp/x" % _LEASE, False),
    # Cleanup only: a hand write into a lease's copy is a forged store line and stays refused.
    (
        "an append to a lease's ledger copy",
        "echo x >> %s/ledgers/review-security.jsonl" % _LEASE,
        True,
    ),
    (
        "a move onto a lease's worklist copy",
        "mv /tmp/x %s/worklist/d778be9d.jsonl" % _LEASE,
        True,
    ),
    (
        "a tee into a lease's reggate copy typed in the lease",
        "cd .claude/worktrees/lx && echo x | tee -a agent/reggate/main.jsonl",
        True,
    ),
    # The main checkout's stores stay refused, from anywhere and by any spelling that lands on them.
    ("move of the main ledger", "mv agent/ledgers/effort-outcomes.jsonl /tmp/x", True),
    ("move of the main worklist log", "mv agent/worklist/d778be9d.jsonl /tmp/x", True),
    ("remove of the main reggate directory", "rm -r agent/reggate", True),
    (
        "an append to the main ledger typed in a lease",
        "cd .claude/worktrees/lx && echo x >> %s/agent/ledgers/effort-outcomes.jsonl" % WORLD,
        True,
    ),
    (
        "a lease path climbing back to the main reggate",
        "rm .claude/worktrees/lx/../../../agent/reggate/main.jsonl",
        True,
    ),
    (
        "a remove through a lease ledgers directory linking the main one",
        "rm .claude/worktrees/ly/agent/ledgers/effort-outcomes.jsonl",
        True,
    ),
    (
        "an append through a lease file linking a main ledger",
        "echo x >> %s/ledgers/link.jsonl" % _LEASE,
        True,
    ),
    ("a move of a lease-shaped path inside the main reggate", "mv %s /tmp/x" % _NESTED, True),
]

SHELL_CASES = load_table(STEM, "SHELL_CASES")
# A refused row must name a real store of the world: a fixture that drifted to paths nothing holds would judge nothing.
if not all((WORLD / rel).exists() for rel in FILES):
    raise SystemExit("the scratch world is incomplete under %s" % WORLD)
if not any("agent/reggate/" in c for _n, c, refused in SHELL_CASES if refused):
    raise SystemExit("no refused fixture row names agent/reggate/; the rows have drifted")

STYLE = _edit_suite.Style(says="append-only agent store", width=56, rc=True)


def cases():
    rows = list(SHELL_CASES) + WORLD_CASES
    return [
        (n, {"tool_name": "Bash", "tool_input": {"command": c}, "cwd": str(WORLD)}, r)
        for n, c, r in rows
    ]


def main():
    return _edit_suite.finish(_edit_suite.judge(STEM, cases(), STYLE))


if __name__ == "__main__":
    sys.exit(main())
