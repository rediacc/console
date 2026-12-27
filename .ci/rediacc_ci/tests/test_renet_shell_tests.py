"""Runs renet's shell tests, `private/renet/tests/unit/bash/test_*.sh`, one case per file.

Each script prints `ok   <case>` per passed case and ends with exit code 0 when all passed. A script that exits 0 without one printed pass has tested nothing, so that is a failure too. `test_renet.bats` beside them needs `bats` and is not run here.
"""

from __future__ import annotations

import pathlib
import re
import subprocess

import pytest

REPO = pathlib.Path(__file__).resolve().parents[3]
SHELL_TESTS = REPO / "private" / "renet" / "tests" / "unit" / "bash"
SCRIPTS = sorted(SHELL_TESTS.glob("test_*.sh"))
PASSED = re.compile(r"^ok\s+\S", re.MULTILINE)
TIMEOUT_S = 300


def _verdict(script: pathlib.Path, limit_s: float = TIMEOUT_S) -> str:
    """Empty when the script ran and passed, else why it did not."""
    try:
        run = subprocess.run(
            ["bash", str(script)], capture_output=True, text=True, timeout=limit_s, check=False
        )
    except subprocess.TimeoutExpired:
        return f"not finished after {limit_s} s"
    output = run.stdout + run.stderr
    if run.returncode != 0:
        return f"exit code {run.returncode}\n{output}"
    if not PASSED.search(output):
        return f"no passed case was printed\n{output}"
    return ""


def test_there_are_shell_tests():
    assert SCRIPTS, f"no test_*.sh in {SHELL_TESTS}: moved, or private/renet is not checked out"


@pytest.mark.parametrize("script", SCRIPTS, ids=lambda p: p.name)
def test_shell_test_passes(script: pathlib.Path):
    verdict = _verdict(script)
    assert not verdict, f"{script.name}: {verdict}"


@pytest.mark.parametrize(
    ("body", "wants"),
    [
        ("echo 'ok   one case'\n", ""),
        ("echo 'ok   one case'\necho 'FAIL another'\nexit 1\n", "exit code 1"),
        ("exit 0\n", "no passed case"),
        ("echo 'FAIL one case'\n", "no passed case"),
    ],
    ids=["control-passes", "failing-script", "silent-script", "only-failures-printed"],
)
def test_the_verdict_can_fail(tmp_path: pathlib.Path, body: str, wants: str):
    script = tmp_path / "test_planted.sh"
    script.write_text(f"#!/usr/bin/env bash\n{body}", encoding="utf-8")
    verdict = _verdict(script)
    assert wants in verdict, verdict
    assert bool(verdict) == bool(wants), verdict


def test_a_script_that_does_not_end_gets_a_verdict(tmp_path: pathlib.Path):
    script = tmp_path / "test_planted.sh"
    script.write_text("echo 'ok   one case'\nexec sleep 30\n", encoding="utf-8")
    assert _verdict(script, limit_s=0.5) == "not finished after 0.5 s"
