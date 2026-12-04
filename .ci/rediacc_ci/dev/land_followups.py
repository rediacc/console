"""The follow-ups a landing owes after its picks are on the branch (rail 4 of the bookkeeping rails).

`run(root, me, landed_shas, accepts_run)` runs, in order, one step each, every one printing `step <name> rc=<n>`:

1. investigation rows for each landed box with none (only with `investigate=True`; the rows are worded "recorded by land at <sha>, not read", since a tool cannot attest that a box text was read);
2. `wl_tickproven.tick_proven(root, me, write=True)` with the accepts the landing just ran;
3. a second generate pass over the paths the ticks changed (`agent/plans/QUEUE.md`, `agent/INDEX.md`, `.ci/config/plan-boxes.json`), the moved outputs committed by path;
4. one worklist item per review mark the landing refused.

A red step makes `report` return non-zero and print an `owed:` line naming it. Every effect is a keyword callable, so a test plants each one.
"""

from __future__ import annotations

import importlib
import os
import pathlib
import shlex
import subprocess
import sys
import tempfile
from typing import NamedTuple


class Step(NamedTuple):
    name: str
    rc: int
    detail: str


TAIL = 400
GEN_PATHS = ("agent/plans/QUEUE.md", "agent/INDEX.md", ".ci/config/plan-boxes.json")
GEN_CMD = ("npx", "tsx", "scripts/gen/gen-docs.ts", "--write")
READ_PHRASE = "the box text was read against that diff"


def _stop_module(root, name):
    """The hook module `name` (wl_boxaudit, wl_tickproven) of the tree `root`."""
    path = str(pathlib.Path(root) / ".claude" / "hooks" / "stop")
    if path not in sys.path:
        sys.path.insert(0, path)
    return importlib.import_module(name)


def _git(root, *args):
    return subprocess.run(
        ["git", *args], cwd=str(root), capture_output=True, text=True, check=False
    )


def _worklist(root, *args):
    script = pathlib.Path(root) / ".claude" / "hooks" / "stop" / "worklist.py"
    return subprocess.run(
        [sys.executable, str(script), *args],
        cwd=str(root),
        capture_output=True,
        text=True,
        check=False,
    )


def default_investigate(root, me, landed_shas):
    """Investigation rows for every landed box with none; `(rc, detail)`."""
    boxaudit = _stop_module(root, "wl_boxaudit")
    at = (landed_shas[-1] if landed_shas else "HEAD")[:12]
    rows = boxaudit.uninvestigated_cached(root, me)
    bad = []
    for key, _line, command in rows:
        text = command.replace(READ_PHRASE, "recorded by land at %s, not read" % at)
        argv = text.split(" ", 1)[1] if text.startswith("worklist.py ") else text
        done = _worklist(root, *shlex.split(argv))
        if done.returncode:
            bad.append("%s: %s" % (key, (done.stderr or done.stdout).strip()[-TAIL:]))
    return (1 if bad else 0), "; ".join(bad)


def default_tick(root, me, accepts_run):
    """`tick_proven(write=True)`; `(rc, detail)`."""
    tickproven = _stop_module(root, "wl_tickproven")
    result = tickproven.tick_proven(root, me, write=True, accepts=accepts_run)
    if result.commit_error:
        return 1, result.commit_error[-TAIL:]
    return 0, "%d ticked" % len(result.tickable)


def default_generate(root):
    done = subprocess.run(list(GEN_CMD), cwd=str(root), capture_output=True, text=True, check=False)
    return done.returncode, (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""


def _dirty(root, paths):
    out = _git(root, "status", "--porcelain", "--", *paths).stdout
    return [line[3:] for line in out.splitlines() if line[3:]]


def second_generate(root, generate=default_generate, paths=GEN_PATHS):
    """Run the generators once more and commit what they moved among `paths`; `(rc, detail)`."""
    before = set(_dirty(root, paths))
    rc, detail = generate(root)
    if rc:
        return rc, detail
    moved = sorted(set(_dirty(root, paths)) - before)
    if not moved:
        return 0, "nothing moved"
    body = (
        "chore(land): regenerate %s after the landing ticks\n\n"
        "The ticks changed the inputs of the generated outputs; the landing ran the generators again and commits what moved.\n\n"
        "Release-Note: none -- regenerated outputs of landed ticks\n" % ", ".join(moved)
    )
    fd, msg = tempfile.mkstemp(prefix="land-followups-", suffix=".msg")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(body)
        added = _git(root, "add", "--", *moved)
        done = _git(root, "commit", "-F", msg, "--", *moved) if not added.returncode else added
    finally:
        os.unlink(msg)
    return done.returncode, (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""


def default_add(root, me, text):
    done = _worklist(root, "--add", me, text)
    return done.returncode, (done.stderr or done.stdout).strip()[-TAIL:] if done.returncode else ""


def run(
    root,
    me,
    landed_shas,
    accepts_run,
    *,
    investigate=False,
    refused_marks=(),
    investigate_fn=None,
    tick_fn=None,
    generate_fn=None,
    add_fn=None,
    emit=print,
):
    """The follow-up steps of a landing, each emitted as `step <name> rc=<n>`. A step that raises is rc=1."""
    steps = []

    def step(name, call):
        try:
            rc, detail = call()
        except (
            OSError,
            ValueError,
            RuntimeError,
            ImportError,
            AttributeError,
            KeyError,
        ) as exc:  # a broken follow-up is a red step, never a crash of the landing
            rc, detail = 1, "%s: %s" % (type(exc).__name__, exc)
        steps.append(Step(name, rc, detail))
        emit("step %s rc=%d%s" % (name, rc, (" " + detail) if rc and detail else ""))

    if investigate:
        step(
            "followup investigate",
            lambda: (investigate_fn or default_investigate)(root, me, list(landed_shas)),
        )
    step("followup tick-proven", lambda: (tick_fn or default_tick)(root, me, accepts_run))
    step(
        "followup generate",
        lambda: second_generate(root, generate_fn or default_generate),
    )

    def file_marks():
        bad = []
        for note in refused_marks:
            rc, detail = (add_fn or default_add)(
                root, me, "(%s) review mark refused at landing: %s" % (me[:8], note)
            )
            if rc:
                bad.append(detail or note)
        return (1 if bad else 0), "; ".join(bad)

    if refused_marks:
        step("followup refused-marks", file_marks)
    return steps


def report(steps, emit=print):
    """The exit code of the follow-ups: 0 when every step is green, else 1 with an `owed:` line per red step."""
    red = [s for s in steps if s.rc]
    for s in red:
        emit("owed: %s (rc=%d) %s" % (s.name, s.rc, s.detail))
    return 1 if red else 0
