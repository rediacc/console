"""A Git Bash step hands renet the Windows process number, never `$$`.

Run 52009317304, job 160814830764: `renet process-ancestry --pid $$` in the Windows lane died on `open pid 102: The parameter is incorrect.`, because `$$` is Git Bash's own number and OpenProcess knows no such process. /proc/<pid>/winpid is where Git Bash keeps the Windows one.
"""

import pathlib
import re

import yaml

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "ci-windows.yml"
CALL = re.compile(r"renet\S*\s+process-ancestry\b[^\n]*?--pid[ =](\S+)")
WINDOWS_PID = re.compile(r'^\s*WINPID=\$\(cat "/proc/\$\$/winpid"\)\s*$', re.MULTILINE)


def _wrong(script: str) -> list[str]:
    """Every `--pid` value of a process-ancestry call that is not the Windows number read before it."""
    found = []
    for call in CALL.finditer(script):
        read = WINDOWS_PID.search(script[: call.start()])
        if call.group(1).strip("\"'") != "$WINPID" or read is None:
            found.append(call.group(1))
    return found


def _scripts() -> list[str]:
    jobs = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]
    return [str(step["run"]) for job in jobs.values() for step in job["steps"] if "run" in step]


def test_the_lane_asks_renet_about_a_windows_process_number() -> None:
    calls = [s for s in _scripts() if CALL.search(s)]
    assert calls, "the Windows lane no longer runs process-ancestry"
    assert [_wrong(s) for s in calls] == [[] for _ in calls]


def test_control_the_git_bash_number_is_found() -> None:
    assert _wrong("OUT=$(renet process-ancestry --pid $$ --keys PATH)") == ["$$"]
    assert _wrong('OUT=$(renet process-ancestry --pid "$WINPID" --keys PATH)') == ['"$WINPID"']
