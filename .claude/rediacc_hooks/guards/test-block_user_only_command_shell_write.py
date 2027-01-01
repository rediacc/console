#!/usr/bin/env python3
"""Control harness for block_user_only_command_shell_write: the shell half of "no command or skill is user-only".

The cases and the runner live in `test-block_user_only_command.py` beside this file, so the two halves are judged by one set of rules; this file runs the shell cases through dispatch.py in both directions, then plants the guard's DEFECT and requires the run to fail.

The cases below are this guard's own, added to the shared shell cases: a redirect target is read as typed and as bash expands it (#7b3f34ae). Each MUTANT plants the defect that fix removed and must turn at least one row.

    test-block_user_only_command_shell_write.py
"""

import importlib.util
import json
import pathlib
import sys
import tempfile
import typing

SHARED = pathlib.Path(__file__).resolve().with_name("test-block_user_only_command.py")
STEM = "block_user_only_command_shell_write"


def _shared():
    spec = importlib.util.spec_from_file_location("user_only_harness", SHARED)
    if spec is None or spec.loader is None:
        raise SystemExit("cannot load %s" % SHARED)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _own_cases(shared):
    """Rows measured at e76fe1061: each refusal was allowed (rc 0), because the redirect target was read as typed (`$D/zz.md`, `$L`)."""
    key = shared.K
    return [
        (
            "append of the key through an assigned directory",
            'D=.claude/commands; echo "%s: true" >> $D/zz.md' % key,
            True,
        ),
        (
            "overwrite with the key through an assigned directory",
            'D=.claude/commands; echo "%s: true" > $D/zz.md' % key,
            True,
        ),
        (
            "append of the key through a name assigned in an if",
            'D=elsewhere; if true; then D=.claude/commands; fi; echo "%s: true" >> $D/zz.md' % key,
            True,
        ),
        (
            "append to the exception list through an assigned name",
            "L=%s; echo '{}' >> $L" % shared.LIST,
            True,
        ),
        (
            "append of the key to a listed command through an assigned directory",
            "D=.claude/commands; cat >> $D/listed.md <<'EOF'\n---\n%s: true\n---\nEOF" % key,
            True,
        ),
        (
            "an assigned directory holding no command (control)",
            'D=docs; echo "%s: true" >> $D/zz.md' % key,
            False,
        ),
        (
            "plain text into a command through an assigned directory (control)",
            "D=.claude/commands; echo plain >> $D/zz.md",
            False,
        ),
        (
            "the key through an unset variable (control)",
            'echo "%s: true" >> $UNSET_D/zz.md' % key,
            False,
        ),
        *_unjudgeable_cases(),
    ]


# Misfire #5e6cf87b (2026-12-08): a tsx program made unreadable by an earlier copy from a source the hook cannot read was refused as a key write while nothing in the command, the program's sources or its directory names a command or skill directory or the key. The pre-filter matched because a sibling run reads `tools/cards.ts` by path and its text says `commands`.
def _unjudgeable_cases():
    return [
        (
            "an unreadable tsx program whose sibling run only says commands",
            (
                "cp tools/cards.ts /tmp/cards.good.ts\n"
                "python3 - <<'EOF'\np='tools/cards.ts'\nopen(p,'a').write('//x')\nEOF\n"
                "npx tsx tools/cards.ts --selftest\ncp /tmp/nowhere.ts tools/cards.ts\n"
                "npx tsx tools/cards.ts --selftest"
            ),
            False,
        ),
        (
            "an unreadable tsx program whose command names a command directory (control)",
            "cp /tmp/nowhere.ts tools/cards.ts && npx tsx tools/cards.ts --out .claude/commands/x.md",
            True,
        ),
        (
            "an unreadable tsx program made from a source that writes the key (control)",
            'mkdir -p "$(echo n)" && cp tools/keycards.ts n && npx tsx n/keycards.ts',
            True,
        ),
        (
            "an unreadable tsx program made from a source naming nothing (control)",
            'mkdir -p "$(echo n)" && cp tools/cards.ts n && npx tsx n/cards.ts',
            False,
        ),
        # Reviews 847ee40b.1 and .2: a source that exists and cannot be read is no evidence the program names nothing, so it counts as naming the scope. The planted source is a directory (`_world`), which open refuses under root too.
        (
            "an unreadable tsx program made from a source that cannot be read (control)",
            'mkdir -p "$(echo n)" && cp tools/unread.ts n/cards.ts && npx tsx n/cards.ts',
            True,
        ),
        # Misfire #aad21e64 (2026-12-08): a guard test edited by `sed -i` and run in the same command was refused as a key write, because the `cd` into the tree named a directory and a directory counted as an unreadable source.
        (
            "a script edited in place and run after a cd, naming nothing",
            "cd tools && sed -i '1s/a/b/' plain.py && (python3 plain.py > /tmp/t2.out 2>&1; echo rc=$?)",
            False,
        ),
        (
            "a script edited in place and run whose text names a command path (control)",
            "cd tools && sed -i '1s/a/b/' cmdpath.py && python3 cmdpath.py",
            True,
        ),
        (
            "a script edited in place and run whose text writes a SKILL.md (control)",
            "cd tools && sed -i '1s/a/b/' skillwriter.py && python3 skillwriter.py",
            True,
        ),
        # The sibling of #aad21e64: the bare word `commands` in a later grep pattern named no path, yet made the edited script a scope write.
        (
            "a script edited in place and run beside a grep for the bare words",
            "sed -i '1s/a/b/' tools/plain.py && python3 tools/plain.py; grep -ciE 'commands|skills' tools/plain.py",
            False,
        ),
        (
            "a script edited in place and fed a variable-built command path (control)",
            "D=.claude; sed -i '1s/a/b/' tools/plain.py && python3 tools/plain.py $D/commands/x.md",
            True,
        ),
        (
            "a script edited in place beside a literal SKILL.md path in the line (control)",
            "sed -i '1s/a/b/' tools/plain.py && python3 tools/plain.py .claude/skills/x/SKILL.md",
            True,
        ),
    ]


def _world(shared):
    """The shared world with one source the guard cannot read: a directory where a script name points (reviews 847ee40b.1, .2)."""
    plain = shared.world

    def world(root):
        plain(root)
        (root / "tools" / "unread.ts").mkdir(parents=True, exist_ok=True)
        # Scripts a command edits in place and then runs (#aad21e64).
        for name, text in (
            ("plain.py", "a = 1\nprint(a)\n"),
            ("cmdpath.py", "a = 1\nopen('.claude/commands/x.md', 'a').write('x')\n"),
            ("skillwriter.py", "a = 1\nopen('.claude/skills/x/SKILL.md', 'w').write('x')\n"),
        ):
            (root / "tools" / name).write_text(text, encoding="utf-8")

    shared.world = world


# The expanded forms (#7b3f34ae) are `shellscan.write_records`' now (CR5): a record per typed and per expanded word, each with its own `append`. These plants put the typed-only reading back into the guard's use of the records.
MUTANTS = [
    (
        "a bare word in the line read as a scope path (#aad21e64 sibling)",
        [
            (
                "        _NAMED_PATH.search(cmd)\n        or model_invocation.MENTION.search(cmd)\n        or _names_list(cmd)\n",
                "        _PREFILTER.search(cmd)\n",
            )
        ],
    ),
    (
        "a directory read as a source to any run (#aad21e64)",
        [("dirs_read or not os.path.isdir(path)", "True")],
    ),
    (
        "every unjudgeable program refused (#5e6cf87b)",
        [
            (
                "                if _unjudgeable_names_scope(cmd, cwd, in_dir):\n",
                "                if True:\n",
            )
        ],
    ),
    (
        "no unjudgeable program refused (#5e6cf87b)",
        [
            (
                "                if _unjudgeable_names_scope(cmd, cwd, in_dir):\n",
                "                if False:\n",
            )
        ],
    ),
    (
        "an unreadable source read as naming nothing (847ee40b.1)",
        [
            (
                "    except (OSError, ValueError):\n        return True\n",
                "    except (OSError, ValueError):\n        return False\n",
            )
        ],
    ),
    (
        "the pre-filter blind to an unjudgeable program's sources (#5e6cf87b)",
        [
            (
                "        and not _unjudgeable_program_names_scope(cmd, cwd)\n",
                "",
            )
        ],
    ),
    (
        "a run's redirects read as typed (#7b3f34ae)",
        [
            (
                '            if write.run is run and write.how in ("redirect", "append", "tee"):\n',
                '            if write.run is run and write.how in ("redirect", "append", "tee") and write.word in [*run.writes, *run.argv]:\n',
            )
        ],
    ),
    (
        "the append flag read as typed (#7b3f34ae)",
        [
            (
                "                why = redirect_refusal(write.word, here, write.append, base)\n",
                "                why = redirect_refusal(write.word, here, write.append and write.word in run.writes, base)\n",
            )
        ],
    ),
    (
        "the exception list's redirects read as typed, both loops (#7b3f34ae)",
        [
            (
                "    for _op, target in _redirects(analysis):\n        if _is_list(target, base=_base(None, cwd)):",
                "    for _op, target in analysis.writes:\n        if _is_list(target, base=_base(None, cwd)):",
            ),
            (
                "            if write.run is not run or not _is_list(write.word, prefix, base):\n",
                "            if write.run is not run or not _is_list(write.word, prefix, base) or write.word not in [*run.writes, *run.argv]:\n",
            ),
        ],
    ),
]


def _planted(shared, scratch, pairs):
    """The guard with `old` replaced by `new`, imported in-process from `scratch`; None when `old` is not in the guard outside its DEFECT declaration."""
    hookio = importlib.import_module("rediacc_hooks.hookio")
    good = importlib.import_module("rediacc_hooks.guards.%s" % STEM)
    src = pathlib.Path(str(good.__file__)).read_text(encoding="utf-8")
    if any(old not in shared._outside_defect(src) for old, _new in pairs):
        return None
    for old, new in pairs:
        src = src.replace(old, new)
    mutant = scratch / "mutant_guard.py"
    mutant.write_text(src, encoding="utf-8")
    spec = importlib.util.spec_from_file_location("mutant_" + STEM, mutant)
    if spec is None or spec.loader is None:
        raise SystemExit("cannot load the planted copy of %s" % STEM)
    broken: typing.Any = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(broken)

    def run(_stem, payload):
        event = hookio.Event(json.dumps(payload))
        rc = broken.run(event)
        _rc, out, err = event.result(rc)
        return rc, out + err

    return run


def main():
    shared = _shared()
    _world(shared)
    own_rows = _own_cases(shared)
    shared.SHELL_CASES = [*shared.SHELL_CASES, *own_rows]
    total = shared.main((STEM,))
    own = [(n, {"tool_name": "Bash", "tool_input": {"command": c}}, r) for n, c, r in own_rows]
    fails = 0
    with tempfile.TemporaryDirectory(prefix="uo-guard-mutants-") as tmp:
        root = pathlib.Path(tmp) / "world"
        scratch = pathlib.Path(tmp) / "planted"
        scratch.mkdir()
        for label, pairs in MUTANTS:
            runner = _planted(shared, scratch, pairs)
            if runner is None:
                fails += 1
                print("plant %-52s *** FAIL *** it no longer applies to the guard" % label)
                continue
            turned = shared.run_cases(STEM, own, runner, root, quiet=True)
            fails += not turned
            print(
                "plant %-52s turns %d row(s) %s"
                % (label, turned, "ok" if turned else "*** FAIL *** the harness cannot see it")
            )
    print("MUTANT FAILURES: %d" % fails)
    return 1 if total or fails else 0


if __name__ == "__main__":
    sys.exit(main())
