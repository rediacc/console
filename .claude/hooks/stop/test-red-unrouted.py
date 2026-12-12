#!/usr/bin/env python3
"""Controls for the Stop-hook check `red-unrouted` (operator ruling #c5ade565 (c)): a repair brief that names writers blocks until the lead's transcript shows a SendMessage to one of them since the brief was written.

    python3 .claude/hooks/stop/test-red-unrouted.py
    PYTHONPATH=.claude/hooks/stop python3 -m pytest -q .claude/hooks/stop/test-red-unrouted.py

Every case builds its briefs and its transcript under a temporary directory. Runs under pytest (the `test_` functions) and as a script (the `__main__` block runs each of them).
"""

import atexit
import contextlib
import importlib
import importlib.util
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
_SYSPATH = importlib.util.spec_from_file_location(
    "syspath", HERE.parents[1] / "rediacc_hooks" / "syspath.py"
)
if _SYSPATH is None or _SYSPATH.loader is None:
    raise SystemExit("%s: rediacc_hooks/syspath.py is missing" % __file__)
syspath = importlib.util.module_from_spec(_SYSPATH)
_SYSPATH.loader.exec_module(syspath)
syspath.on_sys_path(HERE)

# The worklist keeps its legacy mirror under $TMPDIR/claude-worklist; a private TMPDIR, removed at exit, keeps the runner's own empty (the orphan-suite test counts anything left).
_PRIVATE_TMP = tempfile.mkdtemp(prefix="red-unrouted-")
os.environ["TMPDIR"] = _PRIVATE_TMP
tempfile.tempdir = None
atexit.register(shutil.rmtree, _PRIVATE_TMP, ignore_errors=True)

wl_checks = importlib.import_module("wl_checks")

# The judge caches and the worklist state of the hook code this suite drives land under `$TMPDIR/claude-worklist/`. A standalone suite deletes what it created, and removing that directory by name from the inherited TMPDIR would take a live session's state with it, so the suite works in a private TMPDIR of its own and removes that whole directory at exit.
_PRIVATE_TMP = tempfile.mkdtemp(prefix="suite-private-")
os.environ["TMPDIR"] = _PRIVATE_TMP
tempfile.tempdir = None
atexit.register(shutil.rmtree, _PRIVATE_TMP, ignore_errors=True)

WRITER = "a0123456789abcdef"
OTHER = "afedcba9876543210"
BRIEF_AT = 1_800_000_000.0


def _check(cond, what=""):
    """A failed control: raised, so it fails under pytest and the script alike."""
    if not cond:
        raise AssertionError(what)


def _stamp(epoch):
    import datetime

    return datetime.datetime.fromtimestamp(epoch, datetime.UTC).strftime("%Y-%m-%dT%H:%M:%S.000Z")


TIED = "findings check:test-cli: packages/cli/src/a.ts:12"
FILES = "files: packages/cli/src/a.ts"


def _brief(folder, name, writers_line, findings=TIED):
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / name
    path.write_text(
        "repair brief: area pkg:packages/cli\ngates: check:test-cli\nleases: d778-1\n%s\n%s\n%s\ncwd: .\n"
        % (findings, FILES, writers_line)
    )
    os.utime(path, (BRIEF_AT, BRIEF_AT))
    return path


def _transcript(path, sends):
    """A lead transcript holding one SendMessage tool call per `(to, epoch)`."""
    rows = []
    for to, when in sends:
        rows.append(
            {
                "type": "assistant",
                "timestamp": _stamp(when),
                "message": {
                    "content": [
                        {
                            "type": "tool_use",
                            "name": "SendMessage",
                            "input": {"to": to, "message": "fix it"},
                        }
                    ]
                },
            }
        )
    path.write_text("".join(json.dumps(r) + "\n" for r in rows))
    return str(path)


def _rows(tmp, writers_line, sends, own=(WRITER, OTHER), findings=TIED):
    folder = tmp / "briefs"
    _brief(folder, "pkg-packages-cli.md", writers_line, findings)
    transcript = _transcript(tmp / "lead.jsonl", sends)
    return wl_checks.red_unrouted_rows(folder, transcript, set(own))


def test_a_brief_naming_a_writer_nobody_messaged_blocks():
    with tempfile.TemporaryDirectory() as tmp:
        rows = _rows(pathlib.Path(tmp), "writers: %s" % WRITER, [])
        _check(len(rows) == 1, rows)
        path, owed = rows[0]
        _check(path.endswith("pkg-packages-cli.md") and owed == [WRITER], rows)
        text = wl_checks.red_unrouted_text(rows)
        _check("SendMessage to=%s" % WRITER in text, text)
        _check(path in text, text)


def test_a_send_before_the_brief_does_not_answer_it():
    with tempfile.TemporaryDirectory() as tmp:
        rows = _rows(pathlib.Path(tmp), "writers: %s" % WRITER, [(WRITER, BRIEF_AT - 600)])
        _check(len(rows) == 1, rows)


def test_control_a_brief_whose_findings_tie_none_of_its_files_does_not_block():
    with tempfile.TemporaryDirectory() as tmp:
        none = "findings check:test-cli: none read from the report"
        rows = _rows(pathlib.Path(tmp), "writers: %s" % WRITER, [], findings=none)
        _check(rows == [], rows)
        longer = "findings check:test-cli: packages/cli/src/a.tsx:3"
        rows = _rows(pathlib.Path(tmp), "writers: %s" % WRITER, [], findings=longer)
        _check(rows == [], rows)


def test_a_brief_whose_key_names_its_file_still_blocks():
    with tempfile.TemporaryDirectory() as tmp:
        key = "findings check:test-cli: x, packages/cli/src/a.ts:12"
        rows = _rows(pathlib.Path(tmp), "writers: %s" % WRITER, [], findings=key)
        _check(len(rows) == 1 and rows[0][1] == [WRITER], rows)


def test_control_a_brief_already_answered_does_not_block():
    with tempfile.TemporaryDirectory() as tmp:
        rows = _rows(pathlib.Path(tmp), "writers: %s" % WRITER, [(WRITER, BRIEF_AT + 60)])
        _check(rows == [], rows)


def test_control_one_answered_writer_of_two_routes_the_brief():
    with tempfile.TemporaryDirectory() as tmp:
        rows = _rows(
            pathlib.Path(tmp), "writers: %s, %s" % (WRITER, OTHER), [(OTHER, BRIEF_AT + 5)]
        )
        _check(rows == [], rows)


def test_control_a_brief_with_no_writers_does_not_block():
    with tempfile.TemporaryDirectory() as tmp:
        none_line = "writers: none named (the lead's own commits, or no agent on record)"
        _check(_rows(pathlib.Path(tmp), none_line, []) == [], "a none line")
        folder = pathlib.Path(tmp) / "bare"
        _brief(folder, "family-x.md", "files: x")
        transcript = _transcript(pathlib.Path(tmp) / "lead2.jsonl", [])
        _check(wl_checks.red_unrouted_rows(folder, transcript, {WRITER}) == [], "no writers line")


def test_control_a_writer_of_another_session_does_not_block():
    with tempfile.TemporaryDirectory() as tmp:
        rows = _rows(pathlib.Path(tmp), "writers: %s" % WRITER, [], own=(OTHER,))
        _check(rows == [], rows)


def test_a_short_id_on_either_side_matches_the_full_one():
    with tempfile.TemporaryDirectory() as tmp:
        rows = _rows(pathlib.Path(tmp), "writers: %s" % WRITER, [(WRITER[-8:], BRIEF_AT + 1)])
        _check(rows == [], rows)


def test_control_a_missing_briefs_folder_is_no_block():
    with tempfile.TemporaryDirectory() as tmp:
        transcript = _transcript(pathlib.Path(tmp) / "lead.jsonl", [])
        _check(
            wl_checks.red_unrouted_rows(pathlib.Path(tmp) / "absent", transcript, {WRITER}) == [],
            "absent folder",
        )


def test_the_stop_reader_finds_the_briefs_under_the_common_dir():
    """The Stop-side wrapper: the briefs of `<git-common-dir>/rediacc-land-briefs`, the session's own agents and the event's transcript."""
    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp) / "repo"
        root.mkdir()
        subprocess.run(["git", "init", "-q", str(root)], check=True)
        _brief(root / ".git" / "rediacc-land-briefs", "pkg-a.md", "writers: %s" % WRITER)
        transcript = _transcript(pathlib.Path(tmp) / "lead.jsonl", [])
        import wl_roster

        kept = (wl_roster.session_subagents_dir, wl_roster.load_metas)
        wl_roster.session_subagents_dir = lambda _cwd, _sid: pathlib.Path(tmp)
        wl_roster.load_metas = lambda _d: {WRITER: {"jsonl": ""}}
        try:
            rows = wl_checks.red_unrouted_stop_rows(
                {"cwd": str(root), "transcript_path": transcript}, "d778be9d", root
            )
        finally:
            wl_roster.session_subagents_dir, wl_roster.load_metas = kept
        _check(len(rows) == 1 and rows[0][1] == [WRITER], rows)


def _note(agent, when):
    """The lease event the PostToolUse hook writes on a resume (wl_spawntrack.resend_events)."""
    return {
        "ev": "lease",
        "id": "12e39d56",
        "at": _stamp(when)[:19] + "Z",
        "worker": agent,
        "note": "spawn-track: resumed agent %s" % agent,
    }


def _rows_with_notes(tmp, notes, own=(WRITER,)):
    folder = tmp / "briefs"
    _brief(folder, "pkg-packages-cli.md", "writers: %s" % WRITER)
    transcript = _transcript(tmp / "lead.jsonl", [])  # a post-compaction transcript: no sends
    return wl_checks.red_unrouted_rows(
        folder, transcript, set(own), wl_checks.red_resume_notes(notes)
    )


def test_a_resume_note_after_the_brief_survives_a_compaction():
    with tempfile.TemporaryDirectory() as tmp:
        rows = _rows_with_notes(pathlib.Path(tmp), [_note(WRITER, BRIEF_AT + 2400)])
        _check(rows == [], rows)


def test_control_no_resume_note_still_blocks():
    with tempfile.TemporaryDirectory() as tmp:
        rows = _rows_with_notes(pathlib.Path(tmp), [])
        _check(len(rows) == 1, rows)
        rows = _rows_with_notes(pathlib.Path(tmp), [_note(OTHER, BRIEF_AT + 60)])
        _check(len(rows) == 1, rows)


def test_control_a_resume_note_before_the_brief_still_blocks():
    with tempfile.TemporaryDirectory() as tmp:
        rows = _rows_with_notes(pathlib.Path(tmp), [_note(WRITER, BRIEF_AT - 600)])
        _check(len(rows) == 1, rows)


if __name__ == "__main__":
    failed = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn()
            except Exception as exc:  # report every failing case, then exit 1
                failed += 1
                print("FAIL %s: %r" % (name, exc))
            else:
                print("ok   %s" % name)
    with contextlib.suppress(BrokenPipeError):
        sys.stdout.flush()
    sys.exit(1 if failed else 0)
