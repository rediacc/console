"""block_short_wake_timeout's suggested arm keeps the --minutes the call named (review 54be2d91.1).

An arm without --minutes sleeps only until the next /writers-now round is due (`wl_wake._writers_now_due_in`), so a suggestion that dropped `--minutes 30` because 30 equals WAKE_DEFAULT_MIN armed a timer that fired after 1 minute (2026-12-03, task bwvmr28s1). These rows drive the guard through dispatch.py and read the refusal text.
"""

import json
import os
import pathlib
import subprocess
import sys

import pytest

HOOKS = pathlib.Path(__file__).resolve().parents[1]
DISPATCH = str(HOOKS / "dispatch.py")
ROOT = HOOKS.parents[1]
ARM = "python3 .claude/hooks/stop/wl_wake.py d778be9d"


def _run(tool_input):
    payload = {"tool_name": "Bash", "tool_input": tool_input, "cwd": str(ROOT)}
    proc = subprocess.run(
        [sys.executable, DISPATCH, "block_short_wake_timeout"],
        input=json.dumps(payload),
        check=False,
        capture_output=True,
        text=True,
        cwd=str(ROOT),
        env=dict(os.environ, CLAUDE_PROJECT_DIR=str(ROOT)),
        timeout=60,
    )
    assert proc.returncode in (0, 2), proc.stderr
    return proc.returncode, proc.stderr


@pytest.mark.parametrize("minutes", ["30", "45"])
def test_the_suggested_arm_keeps_the_named_minutes(minutes):
    rc, err = _run({"command": "%s --minutes %s" % (ARM, minutes), "run_in_background": True})
    assert rc == 2, err
    assert "command:            %s --minutes %s\n" % (ARM, minutes) in err, err


def test_the_equals_spelling_is_suggested_in_the_spaced_form():
    """Review 5b587fdb.1: wl_wake.py refuses `--minutes=30`, so the suggestion carries `--minutes 30`."""
    rc, err = _run({"command": "%s --minutes=30" % ARM, "run_in_background": True})
    assert rc == 2, err
    assert "command:            %s --minutes 30\n" % ARM in err, err


def test_the_equals_spelling_is_refused_even_with_the_right_timeout():
    rc, err = _run(
        {"command": "%s --minutes=30" % ARM, "run_in_background": True, "timeout": 2400000}
    )
    assert rc == 2, err
    assert "wl_wake.py refuses as an unknown argument" in err, err


def test_control_the_spaced_form_with_the_right_timeout_is_allowed():
    rc, err = _run(
        {"command": "%s --minutes 30" % ARM, "run_in_background": True, "timeout": 2400000}
    )
    assert rc == 0, err


def test_control_a_bare_arm_is_suggested_bare():
    rc, err = _run({"command": ARM, "run_in_background": True})
    assert rc == 2, err
    assert "command:            %s\n" % ARM in err, err
    assert "--minutes" not in err.split("command:", 1)[1].split("\n", 1)[0], err


def test_owed_ok_followed_by_a_flag_suggests_the_placeholder_not_the_flag():
    """Review f8b8cab1.1: `--owed-ok --minutes 30` has no reason, so the suggested form carries the placeholder."""
    rc, err = _run({"command": "%s --owed-ok --minutes 30" % ARM, "run_in_background": True})
    assert rc == 2, err
    assert "--owed-ok '<reason>'" in err, err
    assert "--owed-ok --minutes" not in err, err
