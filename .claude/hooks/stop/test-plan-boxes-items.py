#!/usr/bin/env python3
"""Control for `--plan-boxes` reading its item store (review 429a223f.2). `_plan_boxes_items` must read the worklist store that `C.worklist_for(C.project_start())` names, so CLAUDE_PROJECT_DIR wins over cwd, and a store that does not read must be named on stderr and yield [].

    python3 .claude/hooks/stop/test-plan-boxes-items.py

Auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py (glob over test-*.py under .claude/hooks/stop/).
"""

import atexit
import contextlib
import importlib.util
import io
import os
import pathlib
import shutil
import tempfile

import wl_core as C
import worklist

CLI = worklist.CLI

_CI = pathlib.Path(__file__).resolve().parents[3] / ".ci" / "rediacc_ci"
_spec = importlib.util.spec_from_file_location("controls", _CI / "controls.py")
if _spec is None or _spec.loader is None:
    raise SystemExit("%s: .ci/rediacc_ci/controls.py is missing" % __file__)
controls = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(controls)

T = controls.Controls("plan-boxes-items", floor=4)
check = T.check


class _Fold:
    def __init__(self, items):
        self.items = items


seen: list = []
real_load = CLI.S.load


def fake_load(store, sync=False):
    check("the reader asks for a load without sync", sync, False)
    seen.append(str(store))
    if "unreadable" in str(store):
        raise ValueError("bad line")
    return _Fold(["item-a"])


# ONE PRIVATE TMPDIR, removed at exit: the worklist store resolves to `$TMPDIR/claude-worklist` and is created on first use (read at call time), and test_hooks_delegates fails a standalone suite that leaves it behind.
_TMP = tempfile.mkdtemp(prefix="plan-boxes-items-")
atexit.register(shutil.rmtree, _TMP, True)
os.environ["TMPDIR"] = _TMP

saved_env = os.environ.get("CLAUDE_PROJECT_DIR")
saved_cwd = os.getcwd()
with tempfile.TemporaryDirectory() as project, tempfile.TemporaryDirectory() as elsewhere:
    try:
        CLI.S.load = fake_load
        os.environ["CLAUDE_PROJECT_DIR"] = project
        os.chdir(elsewhere)
        got = CLI._plan_boxes_items()
        want_store = str(C.worklist_for(C.project_start()))
        check("the items come from the store the loader read", got, ["item-a"])
        check("the store is the one project_start() names", seen[-1], want_store)
        check(
            "control: the cwd is not where the store is read", seen[-1].startswith(elsewhere), False
        )
        unreadable = os.path.join(project, "unreadable")
        os.makedirs(unreadable)
        os.environ["CLAUDE_PROJECT_DIR"] = unreadable
        err = io.StringIO()
        with contextlib.redirect_stderr(err):
            bad = CLI._plan_boxes_items()
        check("an unreadable store yields no items", bad, [])
        check("an unreadable store is named on stderr", "does not read" in err.getvalue(), True)
    finally:
        CLI.S.load = real_load
        os.chdir(saved_cwd)
        if saved_env is None:
            os.environ.pop("CLAUDE_PROJECT_DIR", None)
        else:
            os.environ["CLAUDE_PROJECT_DIR"] = saved_env

T.exit()
