"""A quality gate module's `__main__` refuses an unknown flag with exit 2 before it does any work.

These ten read only `args[0] == "--selftest"` inside `main` and ignored everything else, so a typo of a real flag ran the plain gate (or skipped on a missing env var) and exited 0 or 1 as if the flag had been honoured. The shared parse in the `__main__` block, before `main`, is the fix (04df8d5365 did the same for the pid-wait gate).
"""

import os
import subprocess
import sys
from pathlib import Path

import pytest

CI_DIR = Path(__file__).resolve().parents[3]

MODULES = [
    "branch",
    "claude_attribution",
    "commit_identity",
    "no_otlp_creds",
    "pr_description",
    "python_lint",
    "release_state",
    "resolved_threads",
    "review_comments",
    "submodule_branches",
]


@pytest.mark.parametrize("module", MODULES)
def test_unknown_flag_is_refused_before_any_work(module):
    env = {k: v for k, v in os.environ.items() if k not in ("PR_NUMBER", "GITHUB_EVENT_NAME")}
    env["PYTHONPATH"] = str(CI_DIR)
    proc = subprocess.run(
        [sys.executable, "-m", "rediacc_ci.quality." + module, "--no-such-flag"],
        capture_output=True,
        text=True,
        env=env,
        timeout=60,
        stdin=subprocess.DEVNULL,
        check=False,
    )
    assert proc.returncode == 2, (proc.returncode, proc.stdout[-300:], proc.stderr[-300:])
    assert "unknown argument '--no-such-flag'" in proc.stderr
