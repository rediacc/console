#!/usr/bin/env python3
"""block_roundlog_truncate: a redirect onto a variable the command assigned is read as bash expands it (#7b3f34ae).

The guard's broad differential is `hookcases.py`; this file pins the redirect-target rows only, in both directions through dispatch.py, then plants the typed-only read in-process and requires it to turn a row. Rows measured at e76fe1061: each refusal was allowed (rc 0), because the redirect target was read as typed (`$L`).

    test-block_roundlog_truncate.py
"""

import importlib
import importlib.util
import json
import pathlib
import sys
import tempfile
import typing

import _hookpath

from rediacc_hooks.guards import _harness

HERE = pathlib.Path(__file__).resolve()
HOOKS = HERE.parents[1]
DISPATCH = str(HOOKS / "dispatch.py")
STEM = "block_roundlog_truncate"
LOG = "agent/pr-babysit-1008-1.md"
# A program that truncates every round-log glob match, held in a string for a code runner (ffbd9211.4 rows).
_HELD = "import glob\nfor p in glob.glob('agent/*.md'):\n    open(p, 'w').write('')"

CASES = [
    # #09d0791b: an f-string over a literal list is a finite set of names. The first row was refused (rc 2): the f-string hole made the path unknown. A set that holds a log, and a path from argv, stay refused.
    (
        "a checklist rewrite through an f-string over literal names",
        "python3 - <<'PY'\nimport pathlib\nfor name in ['alpha', 'beta']:\n    path = f'agent/programs/{name}/CHECKLIST.md'\n    text = open(path).read()\n    with open(path, 'w') as fh:\n        fh.write(text.replace('pr-babysit', 'babysit'))\nPY",
        False,
    ),
    (
        "an f-string over a literal list that holds a round log",
        "python3 - <<'PY'\nfor name in ['alpha', 'pr-babysit-1008-1']:\n    with open(f'agent/{name}.md', 'w') as fh:\n        fh.write('')\nPY",
        True,
    ),
    (
        "a path from argv",
        "python3 - <<'PY'\nimport sys\nwith open(f'{sys.argv[1]}/CHECKLIST.md', 'w') as fh:\n    fh.write('pr-babysit')\nPY",
        True,
    ),
    ("truncate through an assigned name", "L=%s; echo x > $L" % LOG, True),
    ("truncate through a braced name", "L=%s; echo x > ${L}" % LOG, True),
    ("truncate through a directory and a name", "D=agent; echo x > $D/pr-babysit-1008-1.md", True),
    (
        "truncate through a name assigned in an if",
        "L=/tmp/x.md; if true; then L=%s; fi; echo x > $L" % LOG,
        True,
    ),
    # Operator ruling 2026-12-07: a `for` variable is each word of its list (allowed, rc 0, before the fix).
    (
        "truncate through a for loop name",
        "for f in pr-babysit-1008-1.md; do echo x > agent/$f; done",
        True,
    ),
    ("truncate through a for loop path", "for f in %s /tmp/a.md; do : > $f; done" % LOG, True),
    (
        "truncate through a for loop over other files",
        "for f in a.md b.md; do echo x > agent/$f; done",
        False,
    ),
    (
        "append through a for loop name",
        "for f in pr-babysit-1008-1.md; do echo x >> agent/$f; done",
        False,
    ),
    ("append through an assigned name", "L=%s; echo x >> $L" % LOG, False),
    ("truncate through a name holding another file", "L=/tmp/notes.md; echo x > $L", False),
    ("truncate through an unset variable", "echo x > $UNSET_L", False),
    ("redirect bash refuses as ambiguous", 'L="%s %s"; echo x > $L' % (LOG, LOG), False),
    # #63109cf2: a glob literal puts a log in play only where it can reach a log directory. The first two were refused (rc 2) at 6ea3efd3a, a regex read as a glob meeting the log name while the program writes another file or none; the last three still reach `agent/` and stay refused.
    (
        "a regex in a program that slices an unrelated file",
        "python3 - <<'PY'\nimport pathlib, re, tempfile\np = pathlib.Path(tempfile.mkdtemp()) / 'out.txt'\ns = 'abc def'\nm = re.search(r'[A-Za-z_][A-Za-z0-9_]*', s)\np.write_text(s[:m.end()])\nPY",
        False,
    ),
    (
        "a program that imports the guard and prints",
        "python3 -c \"import sys; sys.path.insert(0, '.claude'); from rediacc_hooks.guards import block_roundlog_truncate as g; print(g._glob_meets_log('[a-z]*'))\"",
        False,
    ),
    (
        "a bare glob under cd agent",
        "cd agent && python3 - <<'PY'\nimport glob\nfor p in glob.glob('[a-z]*'):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    (
        "a bare glob after chdir into agent",
        "python3 - <<'PY'\nimport glob, os\nos.chdir('agent')\nfor p in glob.glob('[a-z]*'):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    (
        "a recursive glob",
        "python3 - <<'PY'\nimport glob\nfor p in glob.glob('**/[a-z]*', recursive=True):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    # #3df07b02: a `**` under a fixed directory that is not a log directory walks only that tree. The first was refused (rc 2) at b9674ed79 (the live heredoc, minimised: it imports a module the reader cannot follow and only prints); the rest reach `agent/` and stay refused.
    (
        "a recursive glob under a fixed non-log directory, printed",
        "python3 -I - <<'EOF2'\nimport sys; sys.path.insert(0,'.claude/hooks/stop')\nimport wl_planconc as X\nprint(X.spawn_verdict({'a.md'}, {}, None, declared=('workers/account/src/telemetry/**',)))\nEOF2",
        False,
    ),
    (
        "a recursive glob under a fixed non-log directory, written through",
        "python3 - <<'PY'\nimport glob\nfor p in glob.glob('workers/src/**', recursive=True):\n    open(p, 'w').write('')\nPY",
        False,
    ),
    (
        "a recursive glob under agent",
        "python3 - <<'PY'\nimport glob\nfor p in glob.glob('agent/**', recursive=True):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    (
        "a helper named fastglob given a double star (e14f4cd0.1)",
        "python3 - <<'PY'\nfor p in fastglob('**'):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    (
        "a helper named fileglob given a double star (e14f4cd0.1)",
        "python3 - <<'PY'\nfor p in fileglob('**', recursive=True):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    (
        "a global statement is not a glob (e14f4cd0.1)",
        "python3 - <<'PY'\nglobal X\nX = '**'\nopen('/tmp/x.txt', 'w').write(X)\nPY",
        False,
    ),
    (
        "a multi-line shell string handed to a shell still holds its glob words",
        "python3 - <<'PY'\nimport subprocess\nsubprocess.run('echo hi\\nrm agent/*.md', shell=True)\nPY",
        True,
    ),
    (
        "a multi-line shell string run by os.execl, a sink the list omitted (5e60680a.2)",
        "python3 - <<'PY'\nimport os\nos.execl('/bin/sh', 'sh', '-c', 'echo hi\\nrm agent/*.md')\nPY",
        True,
    ),
    (
        "a multi-line shell string only printed stays data (5e60680a.2)",
        "python3 - <<'PY'\nrun = print\nrun('echo hi\\nrm agent/*.md')\nPY",
        False,
    ),
    (
        "a multi-line python program held in a literal is data (5e60680a.2)",
        "python3 - <<'PY'\nprint('import glob\\nfor p in glob.glob(\"agent/*.md\"):\\n    pass')\nPY",
        False,
    ),
    (
        "a multi-line shell string run with shell=True keeps a bare ** (5e60680a.2)",
        "python3 - <<'PY'\nimport subprocess\nsubprocess.run('echo hi\\n: > **', shell=True)\nPY",
        True,
    ),
    (
        "a multi-line shell string run by os.execl keeps a bare ** (5e60680a.2)",
        "python3 - <<'PY'\nimport os\nos.execl('/bin/sh','sh','-c','echo hi\\n: > **')\nPY",
        True,
    ),
    (
        "a recursive glob under a parent directory",
        "python3 - <<'PY'\nimport glob\nfor p in glob.glob('workers/../**', recursive=True):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    (
        "a recursive glob that climbs out after the stars (3800cd21.1)",
        "python3 - <<'PY'\nimport glob\nfor p in glob.glob('workers/**/../../agent/pr-*.md', recursive=True):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    (
        "a recursive glob under a fixed directory after chdir",
        "python3 - <<'PY'\nimport glob, os\nos.chdir('/')\nfor p in glob.glob('home/u/console/**', recursive=True):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    (
        "a recursive glob from the root",
        "python3 - <<'PY'\nimport glob\nfor p in glob.glob('/home/u/console/**', recursive=True):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    # #d326d362: a glob literal that is only an operand of a comparison (`'**' not in i`) is a substring test, not a glob. The first was refused (rc 2) at 63e4b302d, a writer's biome.json filter writing a temp file; the rest keep the log in play and stay refused.
    (
        "a double star compared in a program writing a temp file",
        "python3 - <<'EOF'\nimport json, tempfile\nT = tempfile.mkdtemp()\nd = json.load(open('biome.json'))\nv = [i for i in d.get('files', {}).get('includes', []) if '**' not in i]\nopen(T+'/x','w').write(json.dumps(v))\nEOF",
        False,
    ),
    (
        "a double star compared in a program writing the round log",
        "python3 - <<'EOF'\nimport json, os\nT = os.path.expanduser('~/.claude/projects/p/reports/pr-babysit-1008-1.md')\nv = [i for i in ['a'] if '**' not in i]\nopen(T,'w').write(json.dumps(v))\nEOF",
        True,
    ),
    (
        "a double star compared and globbed",
        "python3 - <<'EOF'\nimport glob, tempfile\nT = tempfile.mkdtemp()\nfor p in glob.glob('**', recursive=True):\n    if '**' not in p:\n        open(p, 'w').write('')\nEOF",
        True,
    ),
    # A JSDoc line with a backtick in a text that is named before it is put in place (2026-12-25, an edit script over TypeScript files): the first was refused (rc 2) although the same text inline passed. A name that is also globbed, or handed over as a path, keeps the log in play.
    (
        "a named text with a JSDoc line, only replaced",
        "python3 - <<'E'\ndef sub(p, *prs):\n    s = open(p).read()\n    for a, b in prs:\n        s = s.replace(a, b)\n    open(p, 'w').write(s)\nT = '''x\n  /** `a` text */\n'''\nsub('a.ts', (T, ''))\nE",
        False,
    ),
    (
        "the same named text, also globbed",
        "python3 - <<'E'\nimport glob\ndef sub(p, *prs):\n    s = open(p).read()\n    for a, b in prs:\n        s = s.replace(a, b)\n    open(p, 'w').write(s)\nT = '''x\n  /** `a` text */\n'''\nsub('a.ts', (T, ''))\nfor p in glob.glob(T):\n    open(p, 'w').write('')\nE",
        True,
    ),
    (
        "a named text with a JSDoc line, also handed over as a path",
        "python3 - <<'E'\ndef sub(p, *prs):\n    s = open(p).read()\n    for a, b in prs:\n        s = s.replace(a, b)\n    open(p, 'w').write(s)\nT = '''x\n  /** `a` text */\n'''\nsub('a.ts', (T, ''))\nsub(T, ('a', 'b'))\nE",
        True,
    ),
    (
        "a named text with a JSDoc line, also opened through a sum",
        "python3 - <<'E'\ndef sub(p, *prs):\n    s = open(p).read()\n    for a, b in prs:\n        s = s.replace(a, b)\n    open(p, 'w').write(s)\nT = '''x\n  /** `a` text */\n'''\nsub('a.ts', (T, ''))\nopen(T + '', 'w')\nE",
        True,
    ),
    # #740cad3d: a run of `git show` beside a comparison against `'**'` is not a log in play (refused rc 2 on 2026-12-12 before the fix); the controls keep the glob call and the shell-out that is handed the glob itself refused.
    (
        "a double star compared beside a git show run",
        "python3 - <<'EOF'\nimport json, subprocess\nd = json.loads(subprocess.check_output(['git', 'show', 'HEAD:scripts/ci-runner/gates.lock.json']))\nprint([e['id'] for e in d if e.get('names') == ['**'] or e.get('names') == '**'])\nEOF",
        False,
    ),
    # #363f7089: a suffix or prefix test yields a bool as a comparison does (a read-only listing of glob entries was refused rc 2 on 2026-12-24); the glob call beside it stays refused.
    (
        "a double star asked for as a suffix beside a git show run",
        "python3 - <<'EOF'\nimport json, subprocess\ndef g(r):\n    return json.loads(subprocess.check_output(['git', 'show', r + ':scripts/ci-runner/gates.lock.json']))\nb = g('HEAD')\nfor k in b:\n    r = k.get('paths', [])\n    if r:\n        print([t for t in r if t.endswith('**') or t.startswith(('**', '*'))][:14])\nEOF",
        False,
    ),
    (
        "a double star asked for as a suffix beside a glob call",
        "python3 - <<'EOF'\nimport glob, subprocess\nsubprocess.run(['git', 'show', 'HEAD:x'])\nfor p in glob.glob('**', recursive=True):\n    if p.endswith('**'):\n        open(p, 'w').write('')\nEOF",
        True,
    ),
    (
        "a double star compared beside a shell-out that globs it",
        "python3 - <<'EOF'\nimport subprocess\nsubprocess.run('echo x > agent/**', shell=True)\nEOF",
        True,
    ),
    (
        "a double star compared beside a glob call",
        "python3 - <<'EOF'\nimport glob, subprocess\nsubprocess.run(['git', 'show', 'HEAD:x'])\nfor p in glob.glob('**', recursive=True):\n    if p == '**':\n        open(p, 'w').write('')\nEOF",
        True,
    ),
    (
        "a double star handed to a containment test that globs",
        "python3 - <<'EOF'\nimport glob\nclass G:\n    def __contains__(self, p):\n        return [open(f, 'w') for f in glob.glob(p, recursive=True)]\nprint('**' in G())\nEOF",
        True,
    ),
    # #6fdc7136: a program held as DATA in a string literal is not a write. The first control is the live probe (refused rc 2 on 2026-11-10: the quote regex read `'*.md'` out of the triple-quoted program as a literal of its own); the refusals make the same call for real.
    # Review f008bb20.2: a glob held as one word of a shell string is expanded by the shell it is handed to.
    (
        "a bare double star inside a shell string handed to os.system",
        "python3 - <<'PY'\nimport os\nos.system(': > **')\nPY",
        True,
    ),
    (
        "a bare double star inside a bash -c string",
        "python3 - <<'PY'\nimport re\nre.match('x', 'y')\nfrom os import system as run\nrun('bash -c \": > **\"')\nPY",
        True,
    ),
    (
        "a write call held in a triple-quoted literal",
        "cd .claude && python3 -c \"\nfrom rediacc_hooks.guards import block_review_file_shell_write as g\nprog='''from pathlib import Path\nfor p in Path('agent').rglob('*.md'):\n    p.write_text(p.read_text().replace('a', 'b'))'''\nprint(g._python_writes_review(prog))\n\"",
        False,
    ),
    (
        "a write call held in a literal and printed",
        "python3 - <<'PY'\nimport json\nprog = '''p = open('agent/*.md')\np.write_text(p.read_text().replace('a','b'))'''\nprint(json.dumps(prog))\nPY",
        False,
    ),
    (
        "a write call on a globbed listing under agent",
        "python3 -c \"\nfrom pathlib import Path\nfor p in Path('agent').rglob('*.md'):\n    p.write_text(p.read_text().replace('a', 'b'))\n\"",
        True,
    ),
    (
        "a write call on a round log",
        "python3 - <<'PY'\nimport pathlib\np = pathlib.Path('%s')\np.write_text(p.read_text().replace('a','b'))\nPY"
        % LOG,
        True,
    ),
    # 39b711fa.1: a program held in a literal and RUN is code. The six refusals were allowed (rc 0) at 39b711fa66, where the whole held program was one constant.
    (
        "a round-log glob write handed to exec",
        "python3 - <<'PY'\nexec('''import glob\nfor p in glob.glob('agent/*.md'):\n    open(p, 'w').write('')''')\nPY",
        True,
    ),
    (
        "a round-log glob write bound to a name and compiled",
        "python3 - <<'PY'\nprog = '''import glob\nfor p in glob.glob('agent/*.md'):\n    open(p, 'w').write('')'''\nexec(compile(prog, 'x', 'exec'))\nPY",
        True,
    ),
    (
        "a round-log glob write run through an alias of exec",
        "python3 - <<'PY'\nf = exec\nf('''import glob\nfor p in glob.glob('agent/*.md'):\n    open(p, 'w').write('')''')\nPY",
        True,
    ),
    (
        "a round-log glob write concatenated into exec",
        "python3 - <<'PY'\nhead = 'import glob\\n'\nexec(head + 'for p in glob.glob(\"agent/*.md\"):\\n    open(p, \"w\").write(\"\")')\nPY",
        True,
    ),
    (
        "a round-log glob write held two levels deep",
        "python3 - <<'PY'\nexec(\"exec('''import glob\\\\nfor p in glob.glob(\\\\'agent/*.md\\\\'):\\\\n    open(p, \\\\'w\\\\').write(\\\\'\\\\')''')\")\nPY",
        True,
    ),
    (
        "a held program that does not parse, run by exec",
        "python3 - <<'PY'\nexec('''print 'python 2'\nimport glob\nfor p in glob.glob('agent/*.md'):\n    open(p, 'w').write('')''')\nPY",
        True,
    ),
    (
        "exec of a held program that writes outside any log directory",
        "python3 - <<'PY'\nexec('''import glob\nfor p in glob.glob('workers/src/*.ts'):\n    open(p, 'w').write('')''')\nPY",
        False,
    ),
    # 39b711fa.3: python that does not parse is read by the quote regex, so its round-log glob stays in play (refused at 39b711fa66 too, but by no row; the two fallback mutants each turn the refusal).
    (
        "python that does not parse writing a round-log glob",
        "python3 - <<'PY'\nprint 'python 2'\nimport glob\nfor p in glob.glob('agent/*.md'):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    (
        "python that does not parse writing outside any log directory",
        "python3 - <<'PY'\nprint 'python 2'\nimport glob\nfor p in glob.glob('workers/src/*.ts'):\n    open(p, 'w').write('')\nPY",
        False,
    ),
    # ffbd9211.4: exec reached through the builtins module however it is named. The six refusals were allowed (rc 0) at ffbd92113d, which read only `builtins.` and `__builtins__.`.
    (
        "a round-log glob write run by exec of an aliased builtins",
        "python3 - <<'PY'\nimport builtins as b\nb.exec(%r)\nPY" % _HELD,
        True,
    ),
    (
        "a round-log glob write run by exec imported from builtins under a name",
        "python3 - <<'PY'\nfrom builtins import exec as run\nrun(%r)\nPY" % _HELD,
        True,
    ),
    (
        "a round-log glob write run by exec of __import__('builtins')",
        "python3 - <<'PY'\n__import__('builtins').exec(%r)\nPY" % _HELD,
        True,
    ),
    (
        "a round-log glob write run by exec of a name bound to import_module('builtins')",
        "python3 - <<'PY'\nimport importlib\nb = importlib.import_module('builtins')\nb.exec(%r)\nPY"
        % _HELD,
        True,
    ),
    (
        "a round-log glob write run by getattr of the builtins module",
        "python3 - <<'PY'\ngetattr(__import__('builtins'), 'exec')(%r)\nPY" % _HELD,
        True,
    ),
    (
        "a round-log glob write run by a literal subscript of vars(builtins)",
        "python3 - <<'PY'\nimport builtins as b\nvars(b)['exec'](%r)\nPY" % _HELD,
        True,
    ),
    (
        "a round-log glob write printed through an aliased builtins",
        "python3 - <<'PY'\nimport builtins as b\nb.print(%r)\nPY" % _HELD,
        False,
    ),
    (
        "a round-log glob write handed to exec of a module that is not builtins",
        "python3 - <<'PY'\nimport shelltools as b\nb.exec(%r)\nPY" % _HELD,
        False,
    ),
    # #089e4cf2: a read-only link counter (a `git ls-files '*.md'` subprocess, `open(f)` with no mode, `re.findall`) was refused (rc 2) as a round-log truncation: the `*.md` literal put a log in play and the subprocess call was not followed. A literal argv is now judged as the shell judges the same command; the controls write a log through `open(..., 'w')`, a `>` redirect, a shell, a copy, a `shell=True` string and an argv the reader cannot spell.
    (
        "a read-only link count over git ls-files with open and re.findall",
        "python3 - <<'PY'\nimport re, subprocess, os\nfiles = subprocess.run(['git', 'ls-files', '*.md'], capture_output=True, text=True).stdout.split()\nbad = 0\nfor f in files:\n    try:\n        t = open(f, encoding='utf8').read()\n    except OSError:\n        continue\n    for u in re.findall(r'\\]\\(([^)\\s]+)\\)', t):\n        if not os.path.exists(os.path.join(os.path.dirname(f), u.split('#')[0])):\n            bad += 1\nprint(len(files), bad)\nPY",
        False,
    ),
    (
        "a link count that also writes a round log through open w",
        "python3 - <<'PY'\nimport re\nt = open('%s').read()\nn = len(re.findall(r'\\]\\(([^)]+)\\)', t))\nopen('%s', 'w').write(str(n))\nPY"
        % (LOG, LOG),
        True,
    ),
    (
        "a read-only link count redirected onto a round log",
        "python3 - <<'PY' > %s\nimport re\nprint(len(re.findall(r'\\]\\(', open('README.md').read())))\nPY"
        % LOG,
        True,
    ),
    (
        "a subprocess shell that truncates a round log",
        "python3 - <<'PY'\nimport subprocess\nfiles = subprocess.run(['git', 'ls-files', '*.md'], capture_output=True, text=True).stdout.split()\nsubprocess.run(['sh', '-c', ': > agent/pr-babysit-1008-1.md'])\nPY",
        True,
    ),
    (
        "a subprocess copy onto a round log",
        "python3 - <<'PY'\nimport subprocess\nsubprocess.run(['git', 'ls-files', '*.md'])\nsubprocess.run(['cp', '/tmp/x.md', '%s'], check=True)\nPY"
        % LOG,
        True,
    ),
    (
        "a shell=True string that truncates a round log",
        "python3 - <<'PY'\nimport subprocess\nsubprocess.run(['git', 'ls-files', '*.md'])\nsubprocess.run('echo x > agent/pr-babysit-1008-1.md', shell=True)\nPY",
        True,
    ),
    (
        "a subprocess argv the reader cannot spell beside a glob",
        "python3 - <<'PY'\nimport subprocess, sys\nfiles = subprocess.run(['git', 'ls-files', '*.md'], capture_output=True, text=True).stdout.split()\nsubprocess.run(sys.argv[1:] + files)\nPY",
        True,
    ),
    # 2026-12-22, two writers: a helper rewriting files handed as literal paths was refused because a comment opener in the replaced text put a round log in play, and the walk lost the path. The first rebinds its parameter to a `Path`, the second writes through an f-string whose file name is fixed. Each was refused (rc 2) at 9a84f9ae2c.
    (
        "a helper that rebinds its path parameter to a Path",
        "python3 - <<'PY'\nimport pathlib\ndef edit(p, old, new):\n    p = pathlib.Path(p)\n    p.write_text(p.read_text().replace(old, new))\nedit('src/a.ts', 'x', '/**\\n * `note`\\n */')\nedit('src/b.ts', 'y', 'z')\nPY",
        False,
    ),
    (
        "a helper writing an f-string with a fixed file name",
        "python3 - <<'PY'\nimport json\ndef edit(p, text):\n    d = json.loads(open(p).read())\n    d['k'] = text\n    open(p, 'w').write(json.dumps(d))\nfor lang, text in {'de': '/**\\n * `a`', 'fr': 'b'}.items():\n    edit(f'src/i18n/locales/{lang}/orgSecurity.json', text)\nPY",
        False,
    ),
    (
        "the path-rebinding helper handed a round log",
        "python3 - <<'PY'\nimport pathlib\ndef edit(p):\n    p = pathlib.Path(p)\n    p.write_text('x')\nedit('src/a.ts')\nedit('%s')\nPY"
        % LOG,
        True,
    ),
    (
        "the path-rebinding helper fed by a glob over agent",
        "python3 - <<'PY'\nimport glob, pathlib\ndef edit(p):\n    p = pathlib.Path(p)\n    p.write_text('x')\nfor f in glob.glob('agent/*.md'):\n    edit(f)\nPY",
        True,
    ),
    (
        "an f-string whose file name is the unknown part",
        "python3 - <<'PY'\nnames = {'a': '/**\\n * `a`'}\nfor name, text in names.items():\n    open(f'agent/{name}', 'w').write(text)\nPY",
        True,
    ),
    (
        "an f-string with a fixed file name beside a named round log",
        "python3 - <<'PY'\nimport sys\nfor d in sys.argv:\n    open(f'{d}/CHECKLIST.md', 'w').write('/**\\n * pr-babysit')\nPY",
        True,
    ),
    (
        "a slice of an f-string path is no longer its file name",
        "python3 - <<'PY'\nnames = {'a': '/**\\n * `a`'}\nfor name, text in names.items():\n    open(f'{name}/x.json'[:-7], 'w').write(text)\nPY",
        True,
    ),
    # A JSDoc opener inside a block of source text an edit script replaces: `/**` was read as a glob of every file under `/`, and live edit scripts that named no round log were refused (rc 2, 2026-12-22).
    (
        "an edit script whose replacement text opens a JSDoc block",
        "python3 - <<'PY'\nimport os\np = os.environ['TARGET']\ns = open(p).read()\nopen(p, 'w').write(s.replace('/**\\n * Old doc.\\n */\\n', '/** New doc with a `name`. */\\n'))\nPY",
        False,
    ),
    (
        "the same edit beside a glob over a written-out pattern",
        "python3 - <<'PY'\nimport glob, os\np = os.environ['TARGET']\nopen(p, 'w').write(open(p).read().replace('/**\\n * Old `doc`.\\n */\\n', ''))\nfor q in glob.glob('packages/www/docs/*/a.md'):\n    print(q)\nPY",
        False,
    ),
    # A written-out git read takes no text of the program: an edit script with one in a folder held by a name was refused for the JSDoc text it lays (rc 2, 2026-12-31, #481915e4).
    (
        "an edit script with a JSDoc text beside a written-out git show",
        "python3 - <<'PY'\nimport subprocess\nR = open('r').read()\nh = subprocess.run(['git', 'show', 'HEAD:a.json'], capture_output=True, text=True, cwd=R).stdout\np = 'src/a.ts'\ns = open(p).read()\ns = s[:9] + '\\n/** What it `starts`. */\\n' + s[9:]\nopen(p, 'w').write(s)\nPY",
        False,
    ),
    (
        "the same beside a git show that writes a file (control)",
        "python3 - <<'PY'\nimport subprocess\nR = open('r').read()\nh = subprocess.run(['git', 'show', '--output=x', 'HEAD:a.json'], cwd=R).stdout\np = 'src/a.ts'\ns = open(p).read()\ns = s[:9] + '\\n/** What it `starts`. */\\n' + s[9:]\nopen(p, 'w').write(s)\nPY",
        True,
    ),
    (
        "the same beside a git checkout (control)",
        "python3 - <<'PY'\nimport subprocess\nR = open('r').read()\nh = subprocess.run(['git', 'checkout', 'a.json'], cwd=R).stdout\np = 'src/a.ts'\ns = open(p).read()\ns = s[:9] + '\\n/** What it `starts`. */\\n' + s[9:]\nopen(p, 'w').write(s)\nPY",
        True,
    ),
    (
        "the same beside a git read through a shell (control)",
        "python3 - <<'PY'\nimport subprocess\nR = open('r').read()\nh = subprocess.run(['git', 'show'], cwd=R, shell=True).stdout\np = 'src/a.ts'\ns = open(p).read()\ns = s[:9] + '\\n/** What it `starts`. */\\n' + s[9:]\nopen(p, 'w').write(s)\nPY",
        True,
    ),
    (
        "the same beside a git read of a value (control)",
        "python3 - <<'PY'\nimport subprocess\nR = open('r').read()\nh = subprocess.run(['git', 'show', open('x').read()], cwd=R).stdout\np = 'src/a.ts'\ns = open(p).read()\ns = s[:9] + '\\n/** What it `starts`. */\\n' + s[9:]\nopen(p, 'w').write(s)\nPY",
        True,
    ),
    # The picture library was no known module, so the text such a script searches for was read as a glob (rc 2, 2026-12-29).
    (
        "an edit script that cuts a picture too",
        "python3 - <<'PY'\nfrom PIL import Image\nImage.open('/tmp/a.png').crop((0, 0, 9, 9)).save('/tmp/b.png')\np = '/tmp/a.test.ts'\nt = open(p).read()\ni = t.index('/** Enter on a line')\nopen(p, 'w').write(t[:i])\nPY",
        False,
    ),
    (
        "a picture library beside a glob call over a round log (control)",
        "python3 - <<'PY'\nimport glob\nfrom PIL import Image\nfor p in glob.glob('agent/*.md'):\n    Image.new('RGB', (1, 1)).save(p, 'png')\nPY",
        True,
    ),
    (
        "a picture library and the slice of 2026-08-19 on a round log (control)",
        "python3 - <<'PY'\nfrom PIL import Image\np = '%s'\nt = open(p).read()\ni = t.index('/** x')\nopen(p, 'w').write(t[:i])\nPY"
        % LOG,
        True,
    ),
    (
        "a picture saved onto a round log (control)",
        "python3 - <<'PY'\nfrom PIL import Image\nd = 'agent/'\nImage.new('RGB', (1, 1)).save(d + 'pr-babysit-1008-1.md', 'png')\nPY",
        True,
    ),
    (
        "a glob handed the edited text (control)",
        "python3 - <<'PY'\nimport glob\nfor pat in ['/** x']:\n    for p in glob.glob(pat.split()[0], recursive=True):\n        open(p, 'w').write('')\nPY",
        True,
    ),
    (
        "a JSDoc literal beside a glob call over a round log (control)",
        "python3 - <<'PY'\nimport glob\ndoc = '/** Doc. */\\n'\nfor p in glob.glob('agent/*.md'):\n    open(p, 'w').write(doc)\nPY",
        True,
    ),
    (
        "an opener handed to a glob call inside the pattern (control)",
        "python3 - <<'PY'\nimport glob\nfor p in glob.glob('/** x'.split()[0], recursive=True):\n    open(p, 'w').write('')\nPY",
        True,
    ),
    (
        "a shell string that redirects onto a recursive glob (control)",
        "python3 - <<'PY'\nimport os\nos.system(': > /** ')\nPY",
        True,
    ),
    ("a redirect onto a round log (control)", "echo x > " + LOG, True),
    (
        "a python write onto a round log (control)",
        f"python3 -c \"open('{LOG}', 'w').write('')\"",
        True,
    ),
]

# The two readers overlap (each alone refuses the same rows), so the plant takes both.
MUTANTS = [
    (
        "a comment opener in edited text read as a glob (2026-12-22)",
        [('_COMMENT_MARKS.sub("", literal) if at in operands else literal', "literal")],
    ),
    (
        "comment openers dropped whatever the program globs (2026-12-22)",
        [
            (
                "    return found if _imports_inert(code, family) and not _EXPANDS.search(code) else frozenset()\n",
                "    return found\n",
            )
        ],
    ),
    (
        "a multi-line literal is never word-read (5e60680a.2)",
        [("                not _is_python_program(literal)\n", "                False\n")],
    ),
    (
        "a compared literal is text whatever the program runs (#d326d362)",
        [
            (
                "        and not (at in compared and not _NOT_TEXT_COMPARED.search(text))\n",
                "        and not (at in compared)\n",
            )
        ],
    ),
    (
        "both redirect readers take the typed target",
        [
            (
                "    words = [target for _op, target in _redirects(shellscan._analyse(cmd))]\n",
                "    words = [target for _op, target in shellscan._analyse(cmd).writes]\n",
            ),
            # The run's redirects are `shellscan.write_records`' (CR5), a record per typed and per expanded target; this plant reads only the typed one.
            (
                '    if write.how in ("redirect", "append"):\n',
                (
                    '    if write.how in ("redirect", "append") and write.word not in write.run.writes:\n'
                    "        return False\n"
                    '    if write.how in ("redirect", "append"):\n'
                ),
            ),
        ],
    ),
    (
        "any recursive glob reaches a log directory (#3df07b02)",
        [
            (
                "                if _recursive_reaches_log_dir(alt, context):\n",
                "                if True:\n",
            ),
        ],
    ),
    (
        "any glob literal puts a log in play (#63109cf2)",
        [
            (
                '        and _glob_reaches_log_dir(literal, code + "\\n" + (context or ""))\n',
                "",
            ),
        ],
    ),
    (
        "python literals read by the quote regex (#6fdc7136)",
        [
            (
                '    if family != "python":\n        return code, None\n',
                "    return code, None\n",
            ),
        ],
    ),
    (
        "a program run by exec read as one constant (39b711fa.1)",
        [
            (
                "    if _runs_code(tree):\n        for literal, at in held:\n            literals.extend(_held_literals(literal, at, 1))\n",
                "",
            ),
        ],
    ),
    (
        "a held program not read past one level (39b711fa.1)",
        [
            (
                "        for text in held:\n            literals.extend(_held_literals(text, at, depth + 1))\n",
                "        pass\n",
            ),
        ],
    ),
    (
        "python that does not parse yields no literal (39b711fa.3)",
        [
            (
                "    except (SyntaxError, ValueError, RecursionError):\n        return code, None\n    starts = [0",
                "    except (SyntaxError, ValueError, RecursionError):\n        return code, []\n    starts = [0",
            ),
        ],
    ),
    (
        "the quote regex fallback reads nothing (39b711fa.3)",
        [("        literals = _quoted_literals(code)\n", "        literals = []\n")],
    ),
    (
        "the builtins module read under its own names only (ffbd9211.4)",
        [
            (
                "    aliases = _builtins_aliases(tree)\n",
                '    aliases = {"builtins", "__builtins__"}\n',
            )
        ],
    ),
    (
        "a call returning builtins not read as the module (ffbd9211.4)",
        [
            (
                '    return name in ("__import__", "import_module")\n',
                "    return False\n",
            )
        ],
    ),
    (
        "a runner imported from builtins under a name not read (ffbd9211.4)",
        [
            (
                '            and node.module == "builtins"\n',
                '            and node.module == ""\n',
            )
        ],
    ),
    (
        "a runner named to getattr not read (ffbd9211.4)",
        [('            and node.func.id == "getattr"\n', '            and node.func.id == ""\n')],
    ),
    (
        "a subprocess from a literal argv never followed (#089e4cf2)",
        [("            if command is not None:\n", "            if False:\n")],
    ),
    (
        "a command a program runs from literals never judged (#089e4cf2)",
        [
            (
                "    return any(_command_truncates(c, cwd, depth=depth + 1) for c in commands)\n",
                "    return False\n",
            )
        ],
    ),
    (
        "a command a program runs judged only for truncation (#089e4cf2)",
        [
            (
                "    truncating = truncating or (depth > 0 and any(_run_record_destroys(w) for w in records))\n",
                "",
            )
        ],
    ),
    (
        "a runner named in a subscript not read (ffbd9211.4)",
        [
            (
                "            isinstance(node, ast.Subscript)\n            and isinstance(node.slice, ast.Constant)\n",
                "            False\n            and isinstance(node.slice, ast.Constant)\n",
            )
        ],
    ),
    (
        "a literal string rebound to a Path is unknown (2026-12-22)",
        [
            (
                '        if {a.kind, b.kind} == {"data", "path"}',
                '        if False and {a.kind, b.kind} == {"data", "path"}',
            )
        ],
    ),
    (
        "a Path of a parameter not yet bound pins it unknown (2026-12-22)",
        [
            (
                "                return None  # Unbound on the first walk",
                '                return _V("path", None)  # Unbound on the first walk',
            )
        ],
    ),
    (
        "a fixed file name read even where a round log is named",
        [("    unnamed = not handed and", "    unnamed = True or not handed and")],
    ),
    (
        "a slice of a partly known path keeps its file name",
        [("any(_UNKNOWN_DIR in text for text in value.lits or ())", "False")],
    ),
    (
        "a named text is never followed to its uses",
        [("    operands.extend(_bound_operands(tree, operands))\n", "")],
    ),
    (
        "a named text is excused wherever it is read",
        [("reads.get(node.id, True) and id(node) in places", "True")],
    ),
]


def via_dispatch(command, cwd):
    proc = _harness.run(
        [sys.executable, DISPATCH, STEM],
        input=json.dumps({"tool_name": "Bash", "tool_input": {"command": command}, "cwd": cwd}),
        capture_output=True,
        text=True,
        check=False,
    )
    return proc.returncode, proc.stdout + proc.stderr


def planted(scratch, pairs):
    """The guard with each `(old, new)` pair of `pairs` applied, imported in-process from a copy under `scratch`; None when an `old` is not in the guard."""
    src = HERE.with_name(STEM + ".py").read_text(encoding="utf-8")
    if any(old not in src for old, _new in pairs):
        return None
    for old, new in pairs:
        src = src.replace(old, new)
    # The canonical, idempotent hop (rediacc_hooks/syspath.py), as test-block_cli_bundle.py takes it; a bare insert run per mutant left one copy per call.
    syspath_spec = importlib.util.spec_from_file_location(
        "rediacc_hooks_syspath", HOOKS / "syspath.py"
    )
    if syspath_spec is None or syspath_spec.loader is None:
        raise SystemExit("%s: rediacc_hooks/syspath.py is missing" % __file__)
    syspath = importlib.util.module_from_spec(syspath_spec)
    syspath_spec.loader.exec_module(syspath)
    syspath.on_sys_path(str(HOOKS.parent))
    hookio = importlib.import_module("rediacc_hooks.hookio")
    copy = scratch / ("mutant_%s.py" % STEM)
    copy.write_text(src, encoding="utf-8")
    spec = importlib.util.spec_from_file_location("mutant_" + STEM, copy)
    if spec is None or spec.loader is None:
        raise SystemExit("cannot load the planted copy of %s" % STEM)
    broken: typing.Any = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(broken)

    def run(command, cwd):
        event = hookio.Event(
            json.dumps({"tool_name": "Bash", "tool_input": {"command": command}, "cwd": cwd})
        )
        rc = broken.run(event)
        _rc, out, err = event.result(rc)
        return rc, out + err

    return run


def main():
    cwd = str(HOOKS.parents[1])
    fails = 0
    for name, command, refused in CASES:
        rc, text = via_dispatch(command, cwd)
        ok = (rc != 0) == refused
        fails += not ok
        print(
            "%-48s want=%-8s %s"
            % (
                name,
                "BLOCKED" if refused else "allowed",
                "ok" if ok else "*** FAIL *** " + text[:200],
            )
        )
    refusals = sum(1 for c in CASES if c[2])
    if refusals < 3 or len(CASES) - refusals < 3:
        print("FLOOR: at least 3 cases of each direction")
        fails += 1
    print("FAILURES: %d" % fails)
    mutant_fails = 0
    with tempfile.TemporaryDirectory(prefix="roundlog-mutants-") as tmp:
        for label, pairs in MUTANTS:
            run = planted(pathlib.Path(tmp), pairs)
            if run is None:
                mutant_fails += 1
                print("plant %-52s *** FAIL *** it no longer applies to the guard" % label)
                continue
            turned = sum(1 for _n, c, refused in CASES if (run(c, cwd)[0] != 0) != refused)
            mutant_fails += not turned
            print(
                "plant %-52s turns %d row(s) %s"
                % (label, turned, "ok" if turned else "*** FAIL *** the harness cannot see it")
            )
    print("MUTANT FAILURES: %d" % mutant_fails)
    return 1 if fails or mutant_fails else 0


if __name__ == "__main__":
    sys.exit(main())
