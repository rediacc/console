#!/usr/bin/env python3
"""Controls for the tree map the onboarding hook prints once per context epoch (operator ruling #c5ade565 (c)).

Each case drives onboard.py as a subprocess with a synthetic event, a temp band-state directory and a throwaway session id. Red-first: the case that expects the map on the first tool call fails against an onboard.py without `with_map`, and the silent controls (same epoch, subagent, never armed, non-git cwd) fail if the map leaks where it must not.

Run: python3 .claude/hooks/context/test-onboard-treemap.py
"""

import atexit
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def _drop_private_tmp(path):
    """Remove the suite's private TMPDIR on exit, naming a failure on stderr rather than leaving it unsaid."""
    try:
        shutil.rmtree(path)
    except OSError as exc:
        print(
            "%s: could not remove its private TMPDIR %s: %s" % (__file__, path, exc),
            file=sys.stderr,
        )


# Every cache the code under test writes beneath TMPDIR (`wl_boxaudit.cache_path`'s `claude-worklist/`, reached through the bindings read) lands in one private directory this suite removes on exit, child processes included, so it leaves the TMPDIR it was given as it found it. Real runs keep their cache location.
_PRIVATE_TMP = tempfile.mkdtemp(prefix="onboard-treemap-")
atexit.register(_drop_private_tmp, _PRIVATE_TMP)
os.environ["TMPDIR"] = _PRIVATE_TMP
tempfile.tempdir = None
ONBOARD = HERE / "onboard.py"
SID = "cafe0000-1111-2222-3333-444444444444"
REPO = HERE.parents[1]
failures: list[str] = []


def run(state, event, *argv, cwd=REPO):
    env = dict(os.environ)
    env.update({"CTX_BAND_STATE_DIR": str(state), "CLAUDE_CODE_SESSION_ID": SID})
    env.pop("CLAUDE_AGENT_TYPE", None)
    env["WORKLIST_SESSION_ID"] = SID
    done = subprocess.run(
        [sys.executable, str(ONBOARD), *argv],
        input=json.dumps(event),
        capture_output=True,
        text=True,
        env=env,
        cwd=str(cwd),
        check=False,
    )
    if done.returncode != 0:
        raise RuntimeError(done.stderr)
    return done.stdout


def check(name, cond, detail=""):
    print(("ok   " if cond else "FAIL ") + name)
    if not cond:
        failures.append("%s %s" % (name, detail[:200]))


def main():
    bash = {"session_id": SID, "tool_name": "Bash"}
    with tempfile.TemporaryDirectory() as tmp:
        state = Path(tmp) / "state"
        state.mkdir()
        check("never armed: silent", run(state, bash) == "")
        run(state, bash, "--arm")
        first = run(state, bash)
        check("first tool call prints the map", first.count("TREE MAP") == 1, first)
        for label in ("dev ", "landing ", "proof ", "leases "):
            check(
                "map names %s" % label.strip(),
                label in json.loads(first)["hookSpecificOutput"]["additionalContext"],
            )
        lines = json.loads(first)["hookSpecificOutput"]["additionalContext"].splitlines()
        check("map is at most 8 lines under its header", len(lines) - 1 <= 8, str(len(lines)))
        check("second call, same epoch: silent", run(state, bash) == "")
        sub = dict(bash, parent_tool_use_id="toolu_x")
        check("subagent: silent", run(state, sub) == "")
        # a compaction re-arms: the next epoch prints the map again
        run(state, bash, "--arm")
        marker = state / next(p.name for p in state.glob("*onboard.json"))
        data = json.loads(marker.read_text())
        data = {"state": "armed", "epoch": None, "armed_at": 0}  # the shape arm() writes
        marker.write_text(json.dumps(data))
        again = run(state, bash)
        check("after a re-arm the map prints again", again.count("TREE MAP") == 1, again)
    with tempfile.TemporaryDirectory() as tmp:
        state = Path(tmp) / "state"
        state.mkdir()
        run(state, bash, "--arm")
        out = run(state, bash, cwd=tmp)
        check("a cwd that is no git checkout: silent", out == "", out)
    if failures:
        print("\n%d failure(s)" % len(failures))
        for row in failures:
            print(" -", row)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
